
import { spawn } from 'node:child_process';
import path from 'node:path';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const PORT = 8799;
const serverPath = path.resolve('alpine-stage9', 'lan-server.mjs');
const htmlPath = path.resolve('alpine-stage9', '雪谷圣树-群峰之旅-Stage20-星光常驻.html');
const srv = spawn(process.execPath, [serverPath, htmlPath, '--port', String(PORT), '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'] });
let out = '', err = '';
srv.stdout.on('data', d => { out += d.toString(); });
srv.stderr.on('data', d => { err += d.toString(); });
let health = false;
for (let i = 0; i < 80 && !health; i++) { try { const r = await fetch('http://127.0.0.1:' + PORT + '/health'); health = r.ok; } catch (e) {} if (!health) await sleep(200); }
console.log('health:', health, '| server out lines:', out.split('\n').filter(Boolean).slice(0, 6).join(' / '), '| err:', err.slice(0, 200));
const html = await (await fetch('http://127.0.0.1:' + PORT + '/')).text();
console.log('page served bytes:', html.length, '| injected:', html.includes('__LAN_MODE__'), '| has mpOpen:', html.includes('id="mpOpen"'));
function client(name) {
  const ws = new WebSocket('ws://127.0.0.1:' + PORT + '/ws');
  const c = { name, ws, msgs: [], presence: null, ready: false, opened: new Promise((res, rej) => { ws.onopen = () => res(1); ws.onerror = () => rej(new Error('ws err')); setTimeout(() => rej(new Error('open timeout')), 5000); }) };
  ws.onmessage = (e) => { const m = JSON.parse(e.data); c.msgs.push(m); if (m.op === 'ready') c.ready = true; if (m.op === 'presence') c.presence = m.list; };
  c.send = (o) => ws.send(JSON.stringify(o));
  return c;
}
const a = client('a'), b = client('b');
await Promise.all([a.opened, b.opened]);
a.send({ op: 'sub', ch: 'snow-room-TEST', key: 'pa' });
b.send({ op: 'sub', ch: 'snow-room-TEST', key: 'pb' });
await sleep(300);
console.log('both ready:', a.ready, b.ready);
a.send({ op: 'pres', ch: 'snow-room-TEST', key: 'pa', meta: { pid: 'pa', name: '甲', team: 'pa', outfit: 0 } });
b.send({ op: 'pres', ch: 'snow-room-TEST', key: 'pb', meta: { pid: 'pb', name: '乙', team: 'pb', outfit: 1 } });
await sleep(400);
console.log('A presence:', JSON.stringify(a.presence && a.presence.map(m => m.name + ':' + m.pid)), '| B presence:', JSON.stringify(b.presence && b.presence.map(m => m.name + ':' + m.pid)));
a.send({ op: 'bcast', ch: 'snow-room-TEST', event: 'mp-state', payload: { pid: 'pa', sq: 1, x: 1, z: -2 } });
b.send({ op: 'bcast', ch: 'snow-room-TEST', event: 'mp-pos', payload: { pid: 'pb', x: 3 } });
await sleep(300);
console.log('A bcasts recv:', JSON.stringify(a.msgs.filter(m => m.op === 'bcast').map(m => m.event + ':' + m.payload.pid)), '| B bcasts recv:', JSON.stringify(b.msgs.filter(m => m.op === 'bcast').map(m => m.event + ':' + m.payload.pid)));
// disconnect B -> A presence should drop to 1
b.ws.close();
await sleep(500);
console.log('A presence after B leaves:', JSON.stringify(a.presence && a.presence.map(m => m.name)));
try { a.ws.close(); } catch (e) {}
try { srv.kill(); } catch (e) {}
await sleep(200);
process.exit(0);
