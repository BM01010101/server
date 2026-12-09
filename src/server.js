'use strict';

const http = require('http');
const WebSocket = require('ws');
const app = require('./app');

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = Number(process.env.PORT || 3000);

// Map<roomId, Map<clientId, WebSocket>>
const rooms = new Map();

wss.on('connection', (ws) => {
  let currentRoom = null;
  const clientId = Math.random().toString(36).substring(2, 9);

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (msg.type === 'join') {
      currentRoom = (msg.room || 'lobby').toString().slice(0, 64);
      if (!rooms.has(currentRoom)) rooms.set(currentRoom, new Map());
      const room = rooms.get(currentRoom);

      const existingPeers = Array.from(room.keys());
      ws.send(JSON.stringify({ type: 'peers', peers: existingPeers, yourId: clientId }));

      room.forEach((peerWs) => {
        if (peerWs.readyState === WebSocket.OPEN) {
          peerWs.send(JSON.stringify({ type: 'peer-joined', peerId: clientId }));
        }
      });

      room.set(clientId, ws);
    }

    if (['offer', 'answer', 'ice-candidate'].includes(msg.type) && currentRoom) {
      const targetWs = rooms.get(currentRoom)?.get(msg.target);
      if (targetWs && targetWs.readyState === WebSocket.OPEN) {
        targetWs.send(JSON.stringify({ ...msg, sender: clientId }));
      }
    }
  });

  ws.on('close', () => {
    if (currentRoom && rooms.has(currentRoom)) {
      const room = rooms.get(currentRoom);
      room.delete(clientId);
      room.forEach((peerWs) => {
        if (peerWs.readyState === WebSocket.OPEN) {
          peerWs.send(JSON.stringify({ type: 'peer-left', peerId: clientId }));
        }
      });
      if (room.size === 0) rooms.delete(currentRoom);
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Watch Party server running on http://localhost:${PORT}`);
});
