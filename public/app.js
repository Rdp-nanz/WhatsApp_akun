const socket = io();

let activeAccountId = null;
let accountsCache = [];

const accountListEl = document.getElementById('accountList');
const emptyStateEl = document.getElementById('emptyState');
const activeAccountEl = document.getElementById('activeAccount');
const activeNameEl = document.getElementById('activeName');
const activeStatusEl = document.getElementById('activeStatus');
const messageFeedEl = document.getElementById('messageFeed');
const sendFormEl = document.getElementById('sendForm');
const qrModalEl = document.getElementById('qrModal');
const qrImageEl = document.getElementById('qrImage');
const qrWaitingEl = document.getElementById('qrWaiting');

function statusLabel(status) {
  return { connected: 'terhubung', connecting: 'menghubungkan…', qr: 'menunggu pindai QR', disconnected: 'terputus' }[status] || status;
}

function renderAccounts() {
  accountListEl.innerHTML = '';
  accountsCache.forEach((acc) => {
    const item = document.createElement('div');
    item.className = 'account-item' + (acc.id === activeAccountId ? ' active' : '');
    item.innerHTML = `
      <span class="account-name">${acc.name}</span>
      <span class="status-dot ${acc.status}"></span>
    `;
    item.addEventListener('click', () => selectAccount(acc.id));
    accountListEl.appendChild(item);
  });
}

async function fetchAccounts() {
  const res = await fetch('/api/accounts');
  accountsCache = await res.json();
  renderAccounts();
  if (activeAccountId) updateActiveHeader();
}

function updateActiveHeader() {
  const acc = accountsCache.find((a) => a.id === activeAccountId);
  if (!acc) return;
  activeNameEl.textContent = acc.name;
  activeStatusEl.textContent = statusLabel(acc.status);
}

async function selectAccount(id) {
  activeAccountId = id;
  emptyStateEl.classList.add('hidden');
  activeAccountEl.classList.remove('hidden');
  renderAccounts();
  updateActiveHeader();

  const res = await fetch(`/api/accounts/${id}/messages`);
  const messages = await res.json();
  messageFeedEl.innerHTML = '';
  messages.forEach(renderMessage);
  messageFeedEl.scrollTop = messageFeedEl.scrollHeight;
}

function renderMessage(msg) {
  const el = document.createElement('div');
  el.className = 'msg' + (msg.fromMe ? ' fromMe' : '');
  const who = msg.fromMe ? 'Anda' : (msg.pushName || msg.from);
  const time = new Date(msg.timestamp).toLocaleString('id-ID');
  el.innerHTML = `<div class="msg-meta">${who} · ${time}</div>${escapeHtml(msg.text)}`;
  messageFeedEl.appendChild(el);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

document.getElementById('btnAdd').addEventListener('click', async () => {
  const name = prompt('Nama/label untuk akun ini (contoh: "WA Toko A"):');
  if (name === null) return;
  qrModalEl.classList.remove('hidden');
  qrImageEl.style.display = 'none';
  qrWaitingEl.style.display = 'block';
  qrWaitingEl.textContent = 'Menyiapkan kode QR…';

  const res = await fetch('/api/accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) {
    qrWaitingEl.textContent = 'Gagal membuat sesi, coba lagi.';
  }
});

document.getElementById('btnCloseModal').addEventListener('click', () => {
  qrModalEl.classList.add('hidden');
});

document.getElementById('btnLogout').addEventListener('click', async () => {
  if (!activeAccountId) return;
  if (!confirm('Putuskan tautan akun ini? Anda perlu memindai QR lagi untuk menautkan ulang.')) return;
  await fetch(`/api/accounts/${activeAccountId}/logout`, { method: 'POST' });
  activeAccountEl.classList.add('hidden');
  emptyStateEl.classList.remove('hidden');
  activeAccountId = null;
});

sendFormEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!activeAccountId) return;
  const to = document.getElementById('sendTo').value.trim();
  const text = document.getElementById('sendText').value.trim();
  const res = await fetch(`/api/accounts/${activeAccountId}/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to, text }),
  });
  if (res.ok) {
    document.getElementById('sendText').value = '';
  } else {
    const err = await res.json();
    alert('Gagal mengirim: ' + err.error);
  }
});

socket.on('qr', ({ qr }) => {
  qrImageEl.src = qr;
  qrImageEl.style.display = 'block';
  qrWaitingEl.style.display = 'none';
});

socket.on('status', ({ status }) => {
  if (status === 'connected') {
    setTimeout(() => qrModalEl.classList.add('hidden'), 800);
  }
});

socket.on('accounts', (list) => {
  accountsCache = list;
  renderAccounts();
  if (activeAccountId) updateActiveHeader();
});

socket.on('message', ({ accountId, message }) => {
  if (accountId === activeAccountId) {
    renderMessage(message);
    messageFeedEl.scrollTop = messageFeedEl.scrollHeight;
  }
});

fetchAccounts();
setInterval(fetchAccounts, 5000);
