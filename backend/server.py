"""
Switch Floor Map — WebSocket Backend
=====================================
Polls a Cisco IOS-XE switch via RESTCONF and pushes MAC table
status to connected browser clients over WebSocket.

Usage:
    uvicorn server:app --host 0.0.0.0 --port 8000 --reload
"""

import asyncio
import json
import logging
import os
from datetime import datetime

import requests
import urllib3
from dotenv import load_dotenv
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

load_dotenv()
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    datefmt="%H:%M:%S",
)
log = logging.getLogger(__name__)

app = FastAPI(title="Switch Floor Map", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Config ────────────────────────────────────────────────────
SWITCH_IP     = os.getenv("SWITCH_IP",     "192.168.1.1")
SWITCH_USER   = os.getenv("SWITCH_USER",   "api-readonly")
SWITCH_PASS   = os.getenv("SWITCH_PASS",   "changeme")
POLL_INTERVAL = int(os.getenv("POLL_INTERVAL", "30"))
VERIFY_SSL    = os.getenv("VERIFY_SSL", "false").lower() == "true"

# ── Port → Room map ───────────────────────────────────────────
# Maps GigabitEthernet interface names to room IDs.
# Room IDs must match what's in your Google Sheet / config.js.
PORT_MAP: dict[str, str] = {
    "GigabitEthernet1/0/1":  "101",
    "GigabitEthernet1/0/2":  "102",
    "GigabitEthernet1/0/3":  "103",
    "GigabitEthernet1/0/4":  "104",
    "GigabitEthernet1/0/5":  "105",
    "GigabitEthernet1/0/6":  "201",
    "GigabitEthernet1/0/7":  "202",
    "GigabitEthernet1/0/8":  "203",
    "GigabitEthernet1/0/9":  "204",
    "GigabitEthernet1/0/10": "205",
}

# ── MAC → Device map ──────────────────────────────────────────
# Maps lowercase colon-separated MAC addresses to friendly names.
# Add your actual phone MACs here.
MAC_MAP: dict[str, str] = {
    "00:1a:2b:3c:4d:01": "Phone A",
    "00:1a:2b:3c:4d:02": "Phone B",
    "00:1a:2b:3c:4d:05": "Phone C",
    "00:1a:2b:3c:4d:06": "Phone D",
    "00:1a:2b:3c:4d:10": "Phone E",
}

# Rooms that have an expected phone but it might go offline.
# Used to show 'offline' instead of 'unknown' when the MAC isn't seen.
EXPECTED: dict[str, str] = {
    "104": "Phone D",
    "204": "Phone H",
}


# ── RESTCONF helpers ──────────────────────────────────────────

def normalize_mac(raw: str) -> str:
    """Normalize any MAC format to lowercase colon-separated."""
    clean = raw.lower().replace("-", "").replace(".", "").replace(":", "")
    return ":".join(clean[i : i + 2] for i in range(0, 12, 2))


def fetch_mac_table() -> list[dict]:
    """Pull the MAC address table from the switch via RESTCONF."""
    url = (
        f"https://{SWITCH_IP}/restconf/data/"
        "Cisco-IOS-XE-matm-oper:matm-oper-data/matm-table"
    )
    headers = {"Accept": "application/yang-data+json"}
    try:
        r = requests.get(
            url,
            headers=headers,
            auth=(SWITCH_USER, SWITCH_PASS),
            verify=VERIFY_SSL,
            timeout=10,
        )
        r.raise_for_status()
        data    = r.json()
        entries = data.get(
            "Cisco-IOS-XE-matm-oper:matm-table",
            data.get("matm-table", []),
        )
        results = []
        for entry in entries:
            mac  = normalize_mac(entry.get("mac-address", ""))
            port = entry.get("interface", "")
            vlan = entry.get("vlan-id")
            if mac:
                results.append({"mac": mac, "interface": port, "vlan": vlan})
        log.info(f"Fetched {len(results)} MAC entries from {SWITCH_IP}")
        return results
    except requests.exceptions.RequestException as e:
        log.error(f"RESTCONF fetch failed: {e}")
        return []


def build_status(mac_entries: list[dict]) -> dict:
    """Cross-reference MAC table against PORT_MAP and MAC_MAP."""
    now    = datetime.now().strftime("%H:%M")
    result = {}

    # Init all tracked rooms as unknown
    for room in PORT_MAP.values():
        result[room] = {"status": "unknown", "device": None, "mac": None, "vlan": None, "since": None}

    # Mark expected-but-absent phones as offline
    for room, device in EXPECTED.items():
        if room in result:
            result[room] = {"status": "offline", "device": device, "mac": None, "vlan": None, "since": None}

    # Walk the live MAC table
    for entry in mac_entries:
        mac  = entry["mac"]
        port = entry["interface"]
        vlan = entry["vlan"]

        if port not in PORT_MAP:
            continue

        room   = PORT_MAP[port]
        device = MAC_MAP.get(mac)

        if device:
            result[room] = {"status": "online", "device": device, "mac": mac, "vlan": vlan, "since": now}
        else:
            # Unknown MAC on a known port — flag it
            result[room] = {"status": "online", "device": f"Unknown ({mac})", "mac": mac, "vlan": vlan, "since": now}
            log.warning(f"Unknown MAC {mac} on port {port} (room {room})")

    return result


# ── WebSocket manager ─────────────────────────────────────────

class ConnectionManager:
    def __init__(self):
        self.active: list[WebSocket] = []

    async def connect(self, ws: WebSocket):
        await ws.accept()
        self.active.append(ws)
        log.info(f"Client connected  ({len(self.active)} total)")

    def disconnect(self, ws: WebSocket):
        if ws in self.active:
            self.active.remove(ws)
        log.info(f"Client disconnected  ({len(self.active)} total)")

    async def broadcast(self, payload: str):
        dead = []
        for ws in self.active:
            try:
                await ws.send_text(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.active.remove(ws)


manager      = ConnectionManager()
cached_status: dict = {}


# ── Background poll loop ──────────────────────────────────────

async def poll_loop():
    global cached_status
    while True:
        try:
            entries       = await asyncio.get_event_loop().run_in_executor(None, fetch_mac_table)
            cached_status = build_status(entries)
            if manager.active:
                await manager.broadcast(json.dumps(cached_status))
        except Exception as e:
            log.error(f"Poll loop error: {e}")
        await asyncio.sleep(POLL_INTERVAL)


@app.on_event("startup")
async def startup():
    asyncio.create_task(poll_loop())


# ── WebSocket endpoint ────────────────────────────────────────

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    # Send current cached state immediately on connect
    if cached_status:
        await websocket.send_text(json.dumps(cached_status))
    try:
        while True:
            msg = await websocket.receive_text()
            if msg.strip() == "poll":
                entries = await asyncio.get_event_loop().run_in_executor(None, fetch_mac_table)
                result  = build_status(entries)
                await websocket.send_text(json.dumps(result))
    except WebSocketDisconnect:
        manager.disconnect(websocket)


# ── Health check ──────────────────────────────────────────────

@app.get("/health")
def health():
    return {
        "status":       "ok",
        "switch":       SWITCH_IP,
        "clients":      len(manager.active),
        "cached_rooms": len(cached_status),
        "poll_interval": POLL_INTERVAL,
    }
