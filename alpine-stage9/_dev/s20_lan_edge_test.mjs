
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SERVER = path.resolve('alpine-stage9', 'lan-server.mjs');
const HTML = path.resolve('alpine-stage9', '雪谷圣树-群峰之旅-Stage20-星光常驻.html');
const SHOTS = path.resolve('alpine-stage9/_shots');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const LAN_PORT = 8800;
const BASE = 'http://127.0.0.1:' + LAN_PORT + '/';
const srv = spawn(process.execPath, [SERVER, HTML, '--port', String(LAN_PORT), '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'] });
let srvOut = '';
srv.stdout.on('data', d => { srvOut += d.toString(); });
srv.stderr.on('data', d => { srvOut += '\n[ERR]' + d.toString(); });
let health = false;
for (let i = 0; i < 80 && !health; i++) { try { health = (await fetch(BASE + 'health')).ok; } catch (e) {} if (!health) await sleep(200); }
console.log('server health:', health);
async function getJson(u) { return await (await fetch(u)).json(); }
async function launch(port, name) {
  const prof = path.resolve('alpine-stage9/_dev/' + name);
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  const child = spawn(CHROME, ['--headless=new','--no-sandbox','--allow-file-access-from-files','--remote-debugging-port='+port,'--user-data-dir='+prof,'--no-first-run','--hide-scrollbars','--mute-audio','--window-size=1024,640','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','about:blank'], { stdio: 'ignore' });
  let ver = null; for (let i = 0; i < 100 && !ver; i++) { try { ver = await getJson('http://127.0.0.1:'+port+'/json/version'); } catch (e) {} if (!ver) await sleep(300); }
  const list = await getJson('http://127.0.0.1:'+port+'/json/list');
  const t = list.find(x => x.type === 'page');
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const page = { ws, id: 0, pend: new Map(), logs: [], child };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && page.pend.has(m.id)) { const p = page.pend.get(m.id); page.pend.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); return; }
    if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; page.logs.push('EXC: ' + String((d.exception && d.exception.description) || d.text).slice(0, 400)); }
    if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) page.logs.push('C(' + m.params.type + '): ' + m.params.args.map(a => a.value !== undefined ? a.value : (a.description || '')).join(' ').slice(0, 260));
  };
  page.send = (method, params) => { const i = ++page.id; return new Promise((resolve, reject) => { page.pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params: params || {} })); setTimeout(() => reject(new Error('timeout ' + method)), 90000); }); };
  page.ev = async (expr) => { const r = await page.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) return 'ERR ' + String((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text).slice(0, 400); return r.result.value; };
  page.wait = async (expr, ms, label) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await page.ev(expr); if (v === true) return true; await sleep(400); } console.log('TIMEOUT ' + label + ': ' + expr.slice(0, 90)); return false; };
  page.shot = async (nm) => { const r = await page.send('Page.captureScreenshot', { format: 'png' }); await fs.promises.writeFile(path.join(SHOTS, nm), Buffer.from(r.data, 'base64')); };
  await page.send('Page.enable'); await page.send('Runtime.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 640, deviceScaleFactor: 1, mobile: false });
  return page;
}
async function nav(page, url) { await page.send('Page.navigate', { url }); await page.wait('window.__RACE_READY__ === true', 60000, 'ready'); }

const A = await launch(9990, 'cdp-s20edgeA');
const B = await launch(9991, 'cdp-s20edgeB');
await nav(A, BASE); await nav(B, BASE);
async function enter(p, name, code) {
  await p.ev('document.getElementById("mpOpen").click()');
  await sleep(250);
  await p.ev('document.getElementById("mpName").value = "' + name + '";' + (code ? 'document.getElementById("mpRoomCode").value = "' + code + '";' : '') + 'document.getElementById("mpJoin").click()');
  await p.wait('window.__MP__.state.phase === "lobby"', 30000, 'lobby ' + name);
  await sleep(700);
}
await enter(A, '重连甲', '');
const room = await A.ev('window.__MP__.state.room');
console.log('room by host:', room);
await enter(B, '重连乙', room);
console.log('code join:', await B.ev('JSON.stringify({phase: window.__MP__.state.phase, room: window.__MP__.state.room, same: window.__MP__.state.room === "' + room + '"})'));
await A.wait('window.__MP__.state.roster.length === 2', 15000, 'A roster2');
await B.wait('window.__MP__.state.roster.length === 2', 15000, 'B roster2');
console.log('pre-kill chips:', await A.ev('document.getElementById("mpNetInfo").textContent'), '|', await B.ev('document.getElementById("mpNetInfo").textContent'));
const pidA = await A.ev('window.__MP__.state.pid');
// ---- server kill & reconnect ----
try { srv.kill(); } catch (e) {}
await sleep(800);
console.log('after server kill:', JSON.stringify({ A_lanOpen: await A.ev('window.__MP__.state.lanOpen'), A_chip: await A.ev('document.getElementById("mpNetInfo").textContent'), B_chip: await B.ev('document.getElementById("mpNetInfo").textContent') }));
const srv2 = spawn(process.execPath, [SERVER, HTML, '--port', String(LAN_PORT), '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'] });
let h2 = false; for (let i = 0; i < 80 && !h2; i++) { try { h2 = (await fetch(BASE + 'health')).ok; } catch (e) {} if (!h2) await sleep(200); }
console.log('server restarted:', h2);
const reA = await A.wait('window.__MP__.state.lanOpen === true && window.__MP__.state.roster.length === 2', 30000, 'A reconnected roster2');
const reB = await B.wait('window.__MP__.state.lanOpen === true && window.__MP__.state.roster.length === 2', 30000, 'B reconnected roster2');
console.log('reconnected:', reA, reB, 'chips:', await A.ev('document.getElementById("mpNetInfo").textContent'), '|', await B.ev('document.getElementById("mpNetInfo").textContent'));
console.log('reconnect roster:', await A.ev('JSON.stringify(window.__MP__.state.roster.map(function(r){return r.name + ":" + (r.team||"");}))'), '|', await B.ev('JSON.stringify(window.__MP__.state.roster.map(function(r){return r.name;}))'));
// movement after reconnect
await A.ev('Object.keys(window.__MP__.mp.net).forEach(function(k){window.__MP__.mp.net[k]=0;});');
await B.ev('Object.keys(window.__MP__.mp.net).forEach(function(k){window.__MP__.mp.net[k]=0;});');
await A.ev('document.body.dispatchEvent(new KeyboardEvent("keydown", {code:"KeyW", key:"w", bubbles:true}))');
await sleep(900);
await A.ev('document.body.dispatchEvent(new KeyboardEvent("keyup", {code:"KeyW", key:"w", bubbles:true}))');
await sleep(500);
console.log('post-reconnect move net:', await A.ev('JSON.stringify(window.__MP__.state.net)'), '|', await B.ev('JSON.stringify(window.__MP__.state.net)'));
console.log('B sees A:', await B.ev('JSON.stringify((function(){ var a=window.__MP__.lounge.avatars.get("' + pidA + '"); return a?{x:+a.x.toFixed(2), z:+a.z.toFixed(2), hist:a.hist?a.hist.length:0}:null; })())'));
// ---- exit to home, then re-enter (cleanup test) ----
await A.ev('document.getElementById("mpLeave").click()');
const idle = await A.wait('window.__MP__.state.phase === "idle"', 5000, 'A idle after leave');
console.log('A left:', idle, 'lanOpen:', await A.ev('window.__MP__.state.lanOpen'), 'channels:', await A.ev('JSON.stringify(window.__MP__.state.lanChannels)'));
const bSolo = await B.wait('window.__MP__.state.roster.length === 1', 12000, 'B roster1 after A leaves');
console.log('B roster after A leave:', bSolo, await B.ev('JSON.stringify(window.__MP__.state.roster.map(function(r){return r.name;}))'));
await enter(A, '重连甲', '');
console.log('A re-entered:', await A.ev('JSON.stringify({phase: window.__MP__.state.phase, room: window.__MP__.state.room, roster: window.__MP__.state.roster.map(function(r){return r.name;})})'));
console.log('B roster after A reenter:', await B.wait('window.__MP__.state.roster.length === 2', 15000, 'B roster2 again'), await B.ev('JSON.stringify(window.__MP__.state.roster.map(function(r){return r.name;}))'));
console.log('LOGS A:', JSON.stringify(A.logs.filter(function(l){return !l.includes('ReadPixels')}).slice(0, 12)));
console.log('LOGS B:', JSON.stringify(B.logs.filter(function(l){return !l.includes('ReadPixels')}).slice(0, 12)));
try { A.child.kill(); } catch (e) {}
try { B.child.kill(); } catch (e) {}
try { srv2.kill(); } catch (e) {}
process.exit(0);
