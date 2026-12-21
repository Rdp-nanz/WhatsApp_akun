const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const pino = require('pino');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
} = require('@whiskeysockets/baileys');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const SESSIONS_DIR = path.join(__dirname, 'sessions');
const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(SESSIONS_DIR)) fs.mkdirSync(SESSIONS_DIR, { recursive: true });
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// Registry di memori: accountId -> { sock, status, qr, name }
const accounts = {};

function accountsFile() {
  return path.join(DATA_DIR, 'accounts.json');
}

function loadAccountIds() {
  if (!fs.existsSync(accountsFile())) return [];
  try {
    return JSON.parse(fs.readFileSync(accountsFile()));
  } catch {
    return [];
  }
}

function saveAccountIds(ids) {
  fs.writeFileSync(accountsFile(), JSON.stringify(ids, null, 2));
}

function messagesFile(accountId) {
  return path.join(DATA_DIR, `${accountId}.json`);
}

function appendMessage(accountId, msg) {
  let arr = [];
  if (fs.existsSync(messagesFile(accountId))) {
    try {
      arr = JSON.parse(fs.readFileSync(messagesFile(accountId)));
    } catch {}
  }
  arr.push(msg);
  if (arr.length > 3000) arr = arr.slice(-3000); // batasi riwayat tersimpan
  fs.writeFileSync(messagesFile(accountId), JSON.stringify(arr, null, 2));
}

function getMessages(accountId) {
  if (!fs.existsSync(messagesFile(accountId))) return [];
  try {
    return JSON.parse(fs.readFileSync(messagesFile(accountId)));
  } catch {
    return [];
  }
}

function publicAccountsList() {
  return loadAccountIds().map((id) => ({
    id,
    name: accounts[id]?.name || id,
    status: accounts[id]?.status || 'disconnected',
  }));
}

async function startSession(accountId, name) {
  const { state, saveCreds } = await useMultiFileAuthState(
    path.join(SESSIONS_DIR, accountId)
  );
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false,
  });

  accounts[accountId] = accounts[accountId] || {};
  accounts[accountId].sock = sock;
  accounts[accountId].name = name || accounts[accountId].name || accountId;
  accounts[accountId].status = 'connecting';

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      const qrDataUrl = await QRCode.toDataURL(qr);
      accounts[accountId].status = 'qr';
      accounts[accountId].qr = qrDataUrl;
      io.emit('qr', { accountId, qr: qrDataUrl });
      io.emit('accounts', publicAccountsList());
    }

    if (connection === 'open') {
      accounts[accountId].status = 'connected';
      accounts[accountId].qr = null;
      io.emit('accounts', publicAccountsList());
      io.emit('status', { accountId, status: 'connected' });
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const loggedOut = statusCode === DisconnectReason.loggedOut;
      accounts[accountId].status = 'disconnected';
      io.emit('accounts', publicAccountsList());
      io.emit('status', { accountId, status: 'disconnected', loggedOut });

      if (!loggedOut) {
        // Reconnect otomatis kecuali memang logout manual
        setTimeout(() => startSession(accountId, accounts[accountId].name), 3000);
      }
    }
  });

  sock.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) {
      if (!m.message) continue;
      const text =
        m.message.conversation ||
        m.message.extendedTextMessage?.text ||
        m.message.imageMessage?.caption ||
        m.message.videoMessage?.caption ||
        '[pesan non-teks]';

      const entry = {
        id: m.key.id,
        from: m.key.remoteJid,
        fromMe: !!m.key.fromMe,
        pushName: m.pushName || '',
        text,
        timestamp: Number(m.messageTimestamp) * 1000,
      };

      appendMessage(accountId, entry);
      io.emit('message', { accountId, message: entry });
    }
  });

  return sock;
}

// ---------- REST API ----------

app.get('/api/accounts', (req, res) => {
  res.json(publicAccountsList());
});

app.post('/api/accounts', async (req, res) => {
  const { name } = req.body;
  const accountId = 'acc_' + Date.now();
  const ids = loadAccountIds();
  ids.push(accountId);
  saveAccountIds(ids);
  try {
    await startSession(accountId, name);
    res.json({ accountId });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/accounts/:id/logout', async (req, res) => {
  const { id } = req.params;
  const acc = accounts[id];
  try {
    if (acc?.sock) await acc.sock.logout();
  } catch (e) {
    // abaikan error logout, tetap bersihkan data lokal
  }
  const ids = loadAccountIds().filter((x) => x !== id);
  saveAccountIds(ids);
  fs.rmSync(path.join(SESSIONS_DIR, id), { recursive: true, force: true });
  delete accounts[id];
  res.json({ ok: true });
  io.emit('accounts', publicAccountsList());
});

app.get('/api/accounts/:id/messages', (req, res) => {
  res.json(getMessages(req.params.id));
});

app.post('/api/accounts/:id/send', async (req, res) => {
  const { id } = req.params;
  const { to, text } = req.body;
  const acc = accounts[id];
  if (!acc?.sock) return res.status(404).json({ error: 'Akun tidak ditemukan / belum terhubung' });
  try {
    const jid = to.includes('@') ? to : `${to}@s.whatsapp.net`;
    await acc.sock.sendMessage(jid, { text });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Nyalakan ulang sesi yang sudah pernah ditautkan saat server start
(async () => {
  const ids = loadAccountIds();
  for (const id of ids) {
    try {
      await startSession(id);
    } catch (e) {
      console.error('Gagal memulai sesi', id, e.message);
    }
  }
})();

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`WA Monitor Dashboard berjalan di http://localhost:${PORT}`);
});
