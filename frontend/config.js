/* ============================================================
   config.js — Edit this file to change room/port assignments
   without touching app logic. These are the defaults used
   when no Google Sheet is loaded.
   ============================================================ */

const DEFAULT_SHEET_ID = '1XgmXwnhrnKLJoUu_4kovRETqF4OMZuprpbw_zfsQJ3Q';

/* Room grid layout.
   row 0 = top row, row 1 = bottom row.
   col = left-to-right position (0-indexed).
   port = switch port label shown inside the room box.
   label = room number / name shown as the large text. */
const DEFAULT_ROOMS = [
  { id: '101', label: '101', port: 'Gi1/0/1',  row: 0, col: 0 },
  { id: '102', label: '102', port: 'Gi1/0/2',  row: 0, col: 1 },
  { id: '103', label: '103', port: 'Gi1/0/3',  row: 0, col: 2 },
  { id: '104', label: '104', port: 'Gi1/0/4',  row: 0, col: 3 },
  { id: '105', label: '105', port: 'Gi1/0/5',  row: 0, col: 4 },
  { id: '201', label: '201', port: 'Gi1/0/6',  row: 1, col: 0 },
  { id: '202', label: '202', port: 'Gi1/0/7',  row: 1, col: 1 },
  { id: '203', label: '203', port: 'Gi1/0/8',  row: 1, col: 2 },
  { id: '204', label: '204', port: 'Gi1/0/9',  row: 1, col: 3 },
  { id: '205', label: '205', port: 'Gi1/0/10', row: 1, col: 4 },
];

/* Mock device status used when no backend is connected.
   Keys must match room IDs above.
   status: 'online' | 'offline' | 'unknown'
   device: friendly name (null if no device expected) */
const DEFAULT_STATUS = {
  '101': { status: 'online',  device: 'Phone A', mac: '00:1a:2b:3c:4d:01', vlan: 10, since: '08:14' },
  '102': { status: 'online',  device: 'Phone B', mac: '00:1a:2b:3c:4d:02', vlan: 10, since: '08:17' },
  '103': { status: 'unknown', device: null,       mac: null,                vlan: null, since: null },
  '104': { status: 'offline', device: 'Phone D',  mac: '00:1a:2b:3c:4d:04', vlan: 10, since: null },
  '105': { status: 'online',  device: 'Phone C',  mac: '00:1a:2b:3c:4d:05', vlan: 10, since: '07:55' },
  '201': { status: 'online',  device: 'Phone D',  mac: '00:1a:2b:3c:4d:06', vlan: 10, since: '09:02' },
  '202': { status: 'unknown', device: null,       mac: null,                vlan: null, since: null },
  '203': { status: 'unknown', device: null,       mac: null,                vlan: null, since: null },
  '204': { status: 'offline', device: 'Phone H',  mac: '00:1a:2b:3c:4d:09', vlan: 10, since: null },
  '205': { status: 'online',  device: 'Phone E',  mac: '00:1a:2b:3c:4d:10', vlan: 10, since: '08:45' },
};

/* Room box dimensions and spacing (SVG units) */
const ROOM_W   = 100;
const ROOM_H   = 110;
const ROOM_GAP = 6;
const ROOM_PAD = 6;

/* Status color scheme */
const STATUS_COLORS = {
  online:  { fill: '#EAF3DE', stroke: '#3B6D11', sw: '1.5', lbl: '#27500A' },
  offline: { fill: '#FCEBEB', stroke: '#A32D2D', sw: '1.5', lbl: '#791F1F' },
  unknown: { fill: '#3a3a3a', stroke: '#555',    sw: '1',   lbl: '#888780' },
};

/* WebSocket poll interval in ms (used when live backend is connected) */
const WS_POLL_INTERVAL = 30000;

/* Mock data auto-cycle interval in ms (demo mode only) */
const MOCK_CYCLE_INTERVAL = 15000;
