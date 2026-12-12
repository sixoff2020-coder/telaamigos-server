// Servidor de sinalização: só apresenta os amigos uns aos outros.
// O vídeo/áudio NÃO passa por aqui (vai direto de PC pra PC via WebRTC).
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const MAX_PEOPLE = 10; // conexão direta (mesh) aguenta bem poucos amigos
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.get('/', (_, res) => res.send('Servidor TelaAmigos rodando ✅'));

const rooms = new Map(); // codigo -> Map(socketId -> { name, sharing })

io.on('connection', (socket) => {
  let room = null;

  socket.on('join', (payload, ack) => {
    const code = String(payload?.room || '').trim().toUpperCase().slice(0, 32);
    const name = String(payload?.name || 'Anônimo').trim().slice(0, 24) || 'Anônimo';
    if (!code) return ack?.({ ok: false, error: 'Código de sala inválido.' });

    if (!rooms.has(code)) rooms.set(code, new Map());
    const members = rooms.get(code);
    if (members.size >= MAX_PEOPLE) return ack?.({ ok: false, error: 'Sala cheia.' });

    const peers = [...members].map(([id, m]) => ({ id, name: m.name, sharing: m.sharing }));
    members.set(socket.id, { name, sharing: false });
    room = code;
    socket.join(room);
    socket.to(room).emit('peer-joined', { id: socket.id, name });
    ack?.({ ok: true, id: socket.id, peers });
  });

  // Repassa mensagens WebRTC (offer/answer/ice) de um amigo pro outro
  socket.on('signal', ({ to, data }) => {
    if (room && rooms.get(room)?.has(to)) {
      io.to(to).emit('signal', { from: socket.id, data });
    }
  });

  socket.on('sharing', (on) => {
    const me = room && rooms.get(room)?.get(socket.id);
    if (!me) return;
    me.sharing = !!on;
    socket.to(room).emit('peer-sharing', { id: socket.id, sharing: me.sharing });
  });

  socket.on('disconnect', () => {
    if (!room) return;
    const members = rooms.get(room);
    members?.delete(socket.id);
    socket.to(room).emit('peer-left', socket.id);
    if (members && members.size === 0) rooms.delete(room);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`TelaAmigos server na porta ${PORT}`));
