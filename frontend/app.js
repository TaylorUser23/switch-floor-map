/* ============================================================
   app.js — Switch Floor Map application logic
   Depends on: config.js (loaded first via index.html)
   ============================================================ */

'use strict';

const MCP_URL = 'https://drivemcp.googleapis.com/mcp/v1';

let rooms        = DEFAULT_ROOMS.slice();
let status       = structuredClone(DEFAULT_STATUS);
let selectedRoom = null;
let ws           = null;
let mockTimer    = null;
let wsTimer      = null;
let sheetId      = DEFAULT_SHEET_ID;

/* ── SVG builder ────────────────────────────────────────────── */

function buildSVG() {
  const cols  = Math.max(...rooms.map(r => r.col)) + 1;
  const rows  = Math.max(...rooms.map(r => r.row)) + 1;
  const svgW  = ROOM_PAD * 2 + cols * ROOM_W + (cols - 1) * ROOM_GAP;
  const svgH  = ROOM_PAD * 2 + rows * ROOM_H + (rows - 1) * ROOM_GAP + 30;

  const svg = document.getElementById('floor-svg');
  svg.setAttribute('viewBox', `0 0 ${svgW} ${svgH}`);
  svg.innerHTML = '';

  const ns = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs = {}) => {
    const el = document.createElementNS(ns, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    return el;
  };

  /* Hallway divider between row 0 and row 1 */
  const hallY = ROOM_PAD + ROOM_H + ROOM_GAP / 2 - 14;
  svg.appendChild(mk('line', {
    x1: ROOM_PAD, y1: hallY + 16, x2: svgW - ROOM_PAD, y2: hallY + 16,
    stroke: '#444', 'stroke-width': '0.5', 'stroke-dasharray': '4,3'
  }));
  const hallTxt = mk('text', {
    x: svgW / 2, y: hallY + 28,
    'text-anchor': 'middle', 'font-size': '9',
    'font-family': 'monospace', fill: '#555', 'letter-spacing': '2'
  });
  hallTxt.textContent = 'HALLWAY';
  svg.appendChild(hallTxt);

  /* Room boxes */
  rooms.forEach(r => {
    const x = ROOM_PAD + r.col * (ROOM_W + ROOM_GAP);
    const y = ROOM_PAD + r.row * (ROOM_H + ROOM_GAP);
    const s = status[r.id] || { status: 'unknown', device: null };
    const c = STATUS_COLORS[s.status] || STATUS_COLORS.unknown;

    const g = mk('g', { id: 'rg-' + r.id, cursor: 'pointer' });
    g.addEventListener('click', () => selectRoom(r.id));

    g.appendChild(mk('rect', {
      id: 'rrect-' + r.id,
      x, y, width: ROOM_W, height: ROOM_H, rx: '4',
      fill: c.fill, stroke: c.stroke, 'stroke-width': c.sw
    }));

    const midX = x + ROOM_W / 2;
    const midY = y + ROOM_H / 2;

    /* Room number / label */
    const lblEl = mk('text', {
      x: midX, y: midY - 12,
      'text-anchor': 'middle', 'font-size': '16',
      'font-family': 'sans-serif', fill: c.lbl, 'font-weight': '500'
    });
    lblEl.textContent = r.label;
    g.appendChild(lblEl);

    /* Port label */
    const portEl = mk('text', {
      x: midX, y: midY + 4,
      'text-anchor': 'middle', 'font-size': '9',
      'font-family': 'monospace', fill: c.lbl, opacity: '0.8'
    });
    portEl.textContent = r.port;
    g.appendChild(portEl);

    /* Device name */
    const devEl = mk('text', {
      x: midX, y: midY + 18,
      'text-anchor': 'middle', 'font-size': '9',
      'font-family': 'sans-serif', fill: c.lbl
    });
    devEl.textContent = s.device || (s.status === 'offline' ? 'offline' : '—');
    g.appendChild(devEl);

    svg.appendChild(g);
  });
}

/* ── Status renderer ────────────────────────────────────────── */

function applyStatus() {
  let online = 0, offline = 0;

  rooms.forEach(r => {
    const s = status[r.id] || { status: 'unknown', device: null };
    const c = STATUS_COLORS[s.status] || STATUS_COLORS.unknown;
    const rect = document.getElementById('rrect-' + r.id);
    if (!rect) return;

    rect.setAttribute('fill', c.fill);
    rect.setAttribute('stroke', c.stroke);
    rect.setAttribute('stroke-width', selectedRoom === r.id ? '3' : c.sw);

    const g = document.getElementById('rg-' + r.id);
    if (g) {
      const texts = g.querySelectorAll('text');
      texts.forEach(t => t.setAttribute('fill', c.lbl));
      if (texts[1]) texts[1].setAttribute('opacity', '0.8');
      if (texts[2]) texts[2].textContent = r.port;
      if (texts[3]) texts[3].textContent = s.device || (s.status === 'offline' ? 'offline' : '—');
    }

    if (s.status === 'online')  online++;
    if (s.status === 'offline') offline++;
  });

  document.getElementById('cnt-on').textContent  = online;
  document.getElementById('cnt-off').textContent = offline;
  document.getElementById('last-poll').textContent =
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  buildDevList();
  if (selectedRoom) showDetail(selectedRoom);
}

/* ── Device list (sidebar) ──────────────────────────────────── */

function buildDevList() {
  const list = document.getElementById('dev-list');
  list.innerHTML = '';

  const ORDER = { online: 0, offline: 1, unknown: 2 };
  const sorted = rooms.slice().sort((a, b) =>
    (ORDER[(status[a.id] || {}).status] || 2) - (ORDER[(status[b.id] || {}).status] || 2)
  );

  sorted.forEach(r => {
    const s      = status[r.id] || { status: 'unknown', device: null };
    const dotCls = s.status === 'online' ? 'dot-on' : s.status === 'offline' ? 'dot-off' : 'dot-uk';

    const row = document.createElement('div');
    row.className = 'dev-row' + (r.id === selectedRoom ? ' sel' : '');
    row.id = 'drow-' + r.id;
    row.onclick = () => selectRoom(r.id);
    row.innerHTML = `
      <div class="dot ${dotCls}"></div>
      <div style="flex:1;min-width:0">
        <div class="dev-name">${s.device || r.label}</div>
        <div class="dev-sub">${r.label} · ${r.port}</div>
      </div>
    `;
    list.appendChild(row);
  });
}

/* ── Room selection ─────────────────────────────────────────── */

function selectRoom(id) {
  selectedRoom = id;
  document.querySelectorAll('.dev-row').forEach(r => r.classList.remove('sel'));
  document.getElementById('drow-' + id)?.classList.add('sel');

  rooms.forEach(r => {
    const rect = document.getElementById('rrect-' + r.id);
    if (!rect) return;
    const s = status[r.id] || { status: 'unknown' };
    const c = STATUS_COLORS[s.status] || STATUS_COLORS.unknown;
    rect.setAttribute('stroke-width', r.id === id ? '3' : c.sw);
  });

  showDetail(id);
}

function showDetail(id) {
  const r = rooms.find(x => x.id === id);
  if (!r) return;
  const s = status[id] || { status: 'unknown', device: null, mac: null, vlan: null, since: null };
  const sc =
    s.status === 'online'  ? '#5daa1e' :
    s.status === 'offline' ? '#e24b4a' : '#888780';

  document.getElementById('det-empty').style.display = 'none';
  const c = document.getElementById('det-content');
  c.style.display = 'block';
  c.innerHTML = [
    ['Room',   r.label],
    ['Status', `<span style="color:${sc};font-weight:500">${s.status}</span>`],
    ['Device', s.device || '—'],
    ['Port',   r.port || '—'],
    ['MAC',    s.mac   || '—'],
    ['VLAN',   s.vlan  ?? '—'],
    ['Since',  s.since || '—'],
  ].map(([k, v]) => `<div class="dr"><span class="dk">${k}</span><span class="dv">${v}</span></div>`).join('');
}

/* ── Refresh / mock cycling ─────────────────────────────────── */

function refreshNow() {
  const btn = document.getElementById('refresh-btn');
  btn.classList.add('spin');
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send('poll');
  } else {
    simulatePoll();
  }
  setTimeout(() => btn.classList.remove('spin'), 600);
}

function simulatePoll() {
  const ids  = Object.keys(status);
  const flip = ids[Math.floor(Math.random() * ids.length)];
  const cur  = status[flip].status;
  const opts = ['online', 'offline', 'unknown'].filter(s => s !== cur);
  status[flip] = {
    ...DEFAULT_STATUS[flip],
    status: opts[Math.floor(Math.random() * opts.length)]
  };
  applyStatus();
}

function startMockCycle() {
  if (mockTimer) clearInterval(mockTimer);
  mockTimer = setInterval(simulatePoll, MOCK_CYCLE_INTERVAL);
}

function stopMockCycle() {
  if (mockTimer) { clearInterval(mockTimer); mockTimer = null; }
}

/* ── WebSocket (live backend) ───────────────────────────────── */

function connectWS() {
  const url = document.getElementById('cfg-ws').value.trim();
  if (!url) return;
  if (ws) ws.close();

  const badge = document.getElementById('mode-badge');
  badge.className = 'badge badge-conn';
  badge.textContent = 'connecting…';

  ws = new WebSocket(url);

  ws.onopen = () => {
    badge.className = 'badge badge-live';
    badge.textContent = 'live';
    stopMockCycle();
    if (wsTimer) clearInterval(wsTimer);
    wsTimer = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) ws.send('poll');
    }, WS_POLL_INTERVAL);
  };

  ws.onmessage = e => {
    try {
      status = JSON.parse(e.data);
      applyStatus();
    } catch (err) {
      console.error('WS parse error:', err);
    }
  };

  ws.onclose = () => {
    badge.className = 'badge badge-mock';
    badge.textContent = 'disconnected';
    if (wsTimer) { clearInterval(wsTimer); wsTimer = null; }
    startMockCycle();
  };

  ws.onerror = () => {
    badge.className = 'badge badge-mock';
    badge.textContent = 'error';
  };
}

/* ── Google Sheets loader ───────────────────────────────────── */

async function loadSheet() {
  const inputVal = document.getElementById('sheet-id-in').value.trim();
  const id       = inputVal || DEFAULT_SHEET_ID;
  sheetId        = id;

  const statusEl = document.getElementById('sheet-status');
  statusEl.style.color = '#888';
  statusEl.textContent = 'Fetching from Google Sheets…';

  try {
    const prompt = `Use the Google Drive MCP tool to read the spreadsheet with file ID "${id}".
Return ONLY valid JSON (no markdown, no code fences, no preamble). The sheet has columns: tab, room_id, label, port, ap, x, y, width, height.
Return this structure:
{"rooms":[{"id":"room_id value","label":"label value","port":"port value","row":0,"col":0}]}
Rules:
- Only include rows where tab="rooms"
- Use room_id as id
- If port column is empty use ""
- Assign row by y value: y < 150 → row 0, otherwise row 1
- Assign col by sorting rooms within each row by x value (ascending), starting at 0
- Return nothing else — just the JSON object`;

    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 800,
        mcp_servers: [{ type: 'url', url: MCP_URL, name: 'gdrive' }],
        messages: [{ role: 'user', content: prompt }]
      })
    });

    if (!resp.ok) throw new Error('API returned ' + resp.status);

    const data   = await resp.json();
    const text   = data.content.filter(b => b.type === 'text').map(b => b.text).join('');
    const parsed = JSON.parse(text.replace(/```json|```/g, '').trim());

    if (!parsed.rooms || !parsed.rooms.length) throw new Error('No rooms found in sheet');

    rooms = parsed.rooms;

    /* Preserve existing status for rooms that already exist, init unknown for new ones */
    const newStatus = {};
    rooms.forEach(r => {
      newStatus[r.id] = status[r.id] || { status: 'unknown', device: null, mac: null, vlan: null, since: null };
    });
    status = newStatus;

    buildSVG();
    applyStatus();

    document.getElementById('floor-label').textContent = 'Loaded from Google Sheets — click a room for details';
    statusEl.style.color = '#5daa1e';
    statusEl.textContent = 'Loaded successfully ✓';
  } catch (e) {
    statusEl.style.color = '#e24b4a';
    statusEl.textContent = 'Failed: ' + e.message + ' — using built-in config.';
    console.error('Sheet load error:', e);
  }
}

/* ── Tab switcher ───────────────────────────────────────────── */

function switchTab(t) {
  ['dev', 'conn', 'sheet'].forEach(n => {
    document.getElementById('tab-' + n).className = 'tab' + (t === n ? ' active' : '');
    document.getElementById('pane-' + n).style.display = t === n ? '' : 'none';
  });
}

/* ── Init ───────────────────────────────────────────────────── */

document.addEventListener('DOMContentLoaded', () => {
  buildSVG();
  applyStatus();
  startMockCycle();
  loadSheet(); /* attempt sheet load on startup */
});
