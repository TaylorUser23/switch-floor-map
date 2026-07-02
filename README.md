# Switch Floor Map

A live network visualization tool that shows which phones or devices are plugged into which rooms, pulled directly from a **Cisco IOS-XE switch via RESTCONF**. Room labels and port assignments are stored in a **Google Sheet** — no code changes needed to update the layout.

![demo](docs/demo.png)

---

## Features

- Live floor map with color-coded room status (online / offline / unknown)
- Room labels and switch port assignments driven by Google Sheets
- WebSocket push from a Python backend polling the switch every 30 seconds
- On-demand refresh button
- Click any room for MAC address, VLAN, port, and uptime details
- Runs in mock/demo mode with no backend required
- Dark-themed, works in any modern browser

---

## Project Structure

```
switch-floor-map/
├── frontend/
│   ├── index.html    # Main UI
│   ├── style.css     # Dark theme styles
│   ├── config.js     # Room layout, port map, mock data — edit this
│   └── app.js        # Application logic
├── backend/
│   ├── server.py     # FastAPI + WebSocket backend
│   ├── requirements.txt
│   └── .env.example  # Copy to .env and fill in credentials
├── docs/
│   └── demo.png
├── .gitignore
└── README.md
```

---

## Quick Start (Frontend Only)

No backend required. Just open `frontend/index.html` in a browser and it runs on mock data.

To update room labels or port assignments without touching code, enter your **Google Sheet ID** in the Sheet tab and click Load.

---

## Google Sheet Setup

The sheet drives room labels and port assignments. Structure:

| tab   | room_id | label | port      | ap       | x   | y  | width | height |
|-------|---------|-------|-----------|----------|-----|----|-------|--------|
| rooms | 101     | 101   | Gi1/0/1   | AP-Front | 30  | 20 | 100   | 110    |
| rooms | 102     | 102   | Gi1/0/2   | AP-Front | 140 | 20 | 100   | 110    |

1. Create a new Google Sheet with the columns above
2. Share it with your Google account that's connected to Claude
3. Copy the Sheet ID from the URL (`/spreadsheets/d/YOUR_ID_HERE/edit`)
4. Paste it in the **Sheet** tab of the map and click Load

---

## Backend Setup (Live Switch Data)

### 1. Prerequisites — enable RESTCONF on the switch

```
ip http secure-server
aaa new-model
aaa authentication login default local
aaa authorization exec default local
username api-readonly privilege 1 secret YourPassword
restconf

! Lock HTTP server to management subnet only
ip http access-class 10
access-list 10 permit 10.0.0.0 0.0.0.255
access-list 10 deny any
```

Requires IOS-XE **16.3.1 or later**. Tested on 16.9+.

Verify with:
```
show restconf capabilities
```

### 2. Install Python dependencies

```bash
cd backend
python3 -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

### 3. Configure credentials

```bash
cp .env.example .env
```

Edit `.env`:
```
SWITCH_IP=192.168.1.1
SWITCH_USER=api-readonly
SWITCH_PASS=yourpassword
POLL_INTERVAL=30
VERIFY_SSL=false
```

### 4. Update port and MAC maps in `server.py`

```python
# Maps switch ports to room IDs
PORT_MAP = {
    "GigabitEthernet1/0/1": "101",
    "GigabitEthernet1/0/2": "102",
    ...
}

# Maps device MACs to friendly names
MAC_MAP = {
    "aa:bb:cc:dd:ee:ff": "Phone - Room 101",
    ...
}
```

### 5. Run the backend

```bash
uvicorn server:app --host 0.0.0.0 --port 8000
```

### 6. Connect the frontend

1. Open `frontend/index.html` in your browser
2. Click the **Connect** tab in the sidebar
3. Enter `ws://your-server-ip:8000/ws`
4. Click **Connect to backend**

The status badge will flip from `mock data` → `live`.

---

## Security Notes

| Risk | Mitigation |
|---|---|
| Cleartext credentials | Use HTTPS only (`ip http secure-server`) |
| Hardcoded creds in scripts | Use `.env` file, never commit it |
| API exposed to wrong hosts | Lock with `ip http access-class` ACL |
| Over-privileged API user | Use `privilege 1` read-only account |
| No rate limiting on switch | Add `login block-for 60 attempts 5 within 30` |

---

## Status Colors

| Color | Meaning |
|---|---|
| Green | Known device MAC found on this port |
| Red | Device expected but not seen in MAC table |
| Gray | No known device on this port |

---

## Health Check

```bash
curl http://localhost:8000/health
```

```json
{
  "status": "ok",
  "switch": "192.168.1.1",
  "clients": 1,
  "cached_rooms": 10,
  "poll_interval": 30
}
```

---

## License

MIT
