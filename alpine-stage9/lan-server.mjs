#!/usr/bin/env node
// 雪谷圣树 · 局域网联机服务（无第三方依赖）
// 用法：node lan-server.mjs [游戏HTML] [--port 8787] [--no-open]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
function argValue(name) { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; }
const noOpen = argv.includes('--no-open');
const startPort = parseInt(argValue('--port') || '8787', 10) || 8787;

function findGameHtml() {
  const explicit = argv.find(function (a) { return /\.html?$/i.test(a); });
  if (explicit) {
    const p = path.resolve(explicit);
    if (fs.existsSync(p)) return p;
  }
  const files = fs.readdirSync(__dirname).filter(function (f) { return /\.html?$/i.test(f); });
  // 只认雪谷圣树的游戏页（含 glCanvas 与联机入口）；避免同目录里的 santa-mailbox.html 等被误当首页。
  const isGameHtml = function (f) {
    let text = '';
    try { if (fs.statSync(path.join(__dirname, f)).size > 30 * 1024 * 1024) return false; text = fs.readFileSync(path.join(__dirname, f), 'utf8'); } catch (e) { return false; }
    return text.indexOf('id="glCanvas"') >= 0 && text.indexOf('id="mpOpen"') >= 0;
  };
  const named = files.filter(function (f) { return /雪谷圣树|群峰之旅|Stage/i.test(f) && isGameHtml(f); });
  if (named.length) return path.join(__dirname, named[0]);
  const anyGame = files.find(isGameHtml);
  if (anyGame) return path.join(__dirname, anyGame);
  if (files.length) return path.join(__dirname, files[0]);
  console.error('找不到游戏 HTML。请把游戏 HTML 放在本脚本同一文件夹，或运行：node lan-server.mjs 游戏.html');
  process.exit(1);
}
const GAME_HTML = findGameHtml();

const INJECT = "<script>window.__LAN_MODE__ = true; window.__LAN_WS__ = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';</script>";
let page = fs.readFileSync(GAME_HTML, 'utf8');
if (page.includes('</head>')) page = page.replace('</head>', INJECT + '\n</head>');
else page = INJECT + page;

const clients = new Map();
const subs = new Map();
const pres = new Map();
let connSeq = 0;
let port = startPort;

function channelSubs(ch) { let s = subs.get(ch); if (!s) { s = new Set(); subs.set(ch, s); } return s; }
function channelPres(ch) { let p = pres.get(ch); if (!p) { p = new Map(); pres.set(ch, p); } return p; }

function sendFrame(c, opcode, data) {
  if (!c || c.dead) return;
  const payload = Buffer.isBuffer(data) ? data : Buffer.from(String(data == null ? '' : data), 'utf8');
  const len = payload.length;
  let head;
  if (len < 126) { head = Buffer.alloc(2); head[0] = 0x80 | opcode; head[1] = len; }
  else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | opcode; head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x80 | opcode; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  try { c.socket.write(Buffer.concat([head, payload])); } catch (e) { killClient(c); }
}
function sendText(c, text) { sendFrame(c, 0x1, text); }
function sendJson(c, obj) { sendText(c, JSON.stringify(obj)); }
function sendPresence(ch) {
  const p = pres.get(ch);
  const list = p ? Array.from(p.values()) : [];
  const s = subs.get(ch);
  if (!s) return;
  const text = JSON.stringify({ op: 'presence', ch: ch, list: list });
  s.forEach(function (id) { const c = clients.get(id); if (c) sendText(c, text); });
}
function killClient(c) {
  if (!c || c.dead) return;
  c.dead = true;
  const chs = Array.from(c.subs);
  c.subs.clear();
  clients.delete(c.id);
  for (const ch of chs) {
    const s = subs.get(ch);
    if (s) { s.delete(c.id); if (!s.size) subs.delete(ch); }
    const p = pres.get(ch);
    if (p) { p.delete(c.id); if (!p.size) pres.delete(ch); }
    sendPresence(ch);
  }
  try { c.socket.destroy(); } catch (e) {}
}
function handleMessage(c, m) {
  if (!m || typeof m !== 'object') return;
  const ch = typeof m.ch === 'string' ? m.ch.slice(0, 100) : '';
  if (!ch) return;
  if (m.op === 'sub') {
    if (!c.subs.has(ch)) { c.subs.add(ch); channelSubs(ch).add(c.id); }
    sendJson(c, { op: 'ready', ch: ch });
    sendPresence(ch);
    return;
  }
  if (m.op === 'pres') {
    if (!c.subs.has(ch)) { c.subs.add(ch); channelSubs(ch).add(c.id); }
    const meta = (m.meta && typeof m.meta === 'object') ? m.meta : { pid: 'anon' };
    meta.pid = String(meta.pid || 'anon').slice(0, 80);
    channelPres(ch).set(c.id, meta);
    sendPresence(ch);
    return;
  }
  if (m.op === 'bcast') {
    if (!c.subs.has(ch)) return;
    const event = typeof m.event === 'string' ? m.event.slice(0, 60) : '';
    if (!event) return;
    let payload = m.payload;
    if (payload === undefined) payload = {};
    let text;
    try { text = JSON.stringify({ op: 'bcast', ch: ch, event: event, payload: payload }); } catch (e) { return; }
    if (text.length > 200000) return;
    const s = subs.get(ch);
    if (!s) return;
    s.forEach(function (id) { if (id === c.id) return; const t = clients.get(id); if (t) sendText(t, text); });
    return;
  }
  if (m.op === 'unsub') {
    c.subs.delete(ch);
    const s = subs.get(ch);
    if (s) { s.delete(c.id); if (!s.size) subs.delete(ch); }
    const p = pres.get(ch);
    if (p) { p.delete(c.id); if (!p.size) pres.delete(ch); }
    sendPresence(ch);
    return;
  }
}
function processFrames(c) {
  for (;;) {
    const buf = c.buffer;
    if (c.dead) return;
    if (buf.length < 2) return;
    if (buf.length > 1048576) { killClient(c); return; }
    const b0 = buf[0], b1 = buf[1];
    const fin = (b0 & 0x80) !== 0;
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f, off = 2;
    if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (buf.length < 10) return; const big = buf.readBigUInt64BE(2); if (big > 1048576n) { killClient(c); return; } len = Number(big); off = 10; }
    if (!masked) { killClient(c); return; }
    if (buf.length < off + 4 + len) return;
    const mask = buf.subarray(off, off + 4); off += 4;
    const payload = Buffer.from(buf.subarray(off, off + len));
    for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
    c.buffer = buf.subarray(off + len);
    if (opcode === 0x8) { try { sendFrame(c, 0x8, Buffer.alloc(0)); } catch (e) {} killClient(c); return; }
    if (opcode === 0x9) { sendFrame(c, 0xA, payload); continue; }
    if (opcode === 0xA) continue;
    if (opcode === 0x1 || opcode === 0x0) {
      if (!fin) { c.frags = Buffer.concat([c.frags || Buffer.alloc(0), payload]); if (c.frags.length > 1048576) killClient(c); return; }
      let data = payload;
      if (c.frags) { data = Buffer.concat([c.frags, payload]); c.frags = null; }
      let m;
      try { m = JSON.parse(data.toString('utf8')); } catch (e) { continue; }
      handleMessage(c, m);
      continue;
    }
  }
}
function attachClient(socket) {
  const c = { id: ++connSeq, socket: socket, buffer: Buffer.alloc(0), subs: new Set(), frags: null, dead: false };
  clients.set(c.id, c);
  try { socket.setNoDelay(true); } catch (e) {}
  socket.on('data', function (chunk) {
    if (c.dead) return;
    c.buffer = Buffer.concat([c.buffer, chunk]);
    processFrames(c);
  });
  socket.on('close', function () { killClient(c); });
  socket.on('error', function () { killClient(c); });
}
const server = http.createServer(function (req, res) {
  let pathname = '/';
  try { pathname = new URL(req.url, 'http://lan').pathname; } catch (e) {}
  if (pathname === '/' || pathname === '/index.html' || pathname === '/game.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(page);
    return;
  }
  if (pathname === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
  if (pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('404 Not Found');
});
server.on('upgrade', function (req, socket) {
  let ok = false;
  try { ok = new URL(req.url, 'http://lan').pathname === '/ws'; } catch (e) {}
  const key = req.headers['sec-websocket-key'];
  if (!ok || !key) { try { socket.destroy(); } catch (e) {} return; }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  attachClient(socket);
});
function lanAddresses() {
  const out = [];
  const ifs = os.networkInterfaces();
  for (const name in ifs) {
    const list = ifs[name] || [];
    for (const ni of list) {
      if (ni && ni.family === 'IPv4' && !ni.internal) out.push(ni.address);
    }
  }
  const priv = out.filter(function (ip) { return /^10\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(ip); });
  return (priv.length ? priv : out).sort(function (a, b) {
    const rank = function (ip) { return /^192\.168\./.test(ip) ? 0 : (/^10\./.test(ip) ? 1 : 2); };
    return rank(a) - rank(b);
  });
}
function openBrowser(url) {
  if (process.platform === 'win32') exec('start "" "' + url + '"', function () {});
  else if (process.platform === 'darwin') exec('open "' + url + '"', function () {});
  else exec('xdg-open "' + url + '"', function () {});
}
function listenOn(p, attempt) {
  const onErr = function (err) {
    if (err && err.code === 'EADDRINUSE' && attempt < 20) {
      console.log('端口 ' + p + ' 被占用，尝试 ' + (p + 1) + '…');
      setTimeout(function () { listenOn(p + 1, attempt + 1); }, 120);
      return;
    }
    console.error('启动失败：' + (err && err.message ? err.message : err));
    process.exit(1);
  };
  server.once('error', onErr);
  server.listen(p, '0.0.0.0', function () {
    server.removeListener('error', onErr);
    port = server.address().port;
    const ips = lanAddresses();
    console.log('');
    console.log('==================================================');
    console.log('  雪谷圣树 · 局域网联机服务已启动');
    console.log('  游戏文件：' + GAME_HTML);
    console.log('  本机（房主）打开：http://localhost:' + port + '/');
    ips.forEach(function (ip) { console.log('  同一 Wi-Fi 的朋友打开：http://' + ip + ':' + port + '/'); });
    console.log('  （把上面的地址发给朋友；他们用浏览器打开即可）');
    console.log('  第一次运行时如果弹出 Windows 防火墙提示，请允许“专用网络”访问。');
    console.log('  按 Ctrl+C 停止服务。');
    console.log('==================================================');
    console.log('');
    if (!noOpen) openBrowser('http://localhost:' + port + '/');
  });
}
listenOn(port, 0);
