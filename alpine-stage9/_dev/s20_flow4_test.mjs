
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const PORT = 9973;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const FILE = path.resolve('alpine-stage9', '雪谷圣树-群峰之旅-Stage20-星光常驻.html');
const SHOTS = path.resolve('alpine-stage9/_shots');
const prof = path.resolve('alpine-stage9/_dev/cdp-s17flow');
try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
const child = spawn(CHROME, ['--headless=new','--no-sandbox','--allow-file-access-from-files','--remote-debugging-port='+PORT,'--user-data-dir='+prof,'--no-first-run','--hide-scrollbars','--mute-audio','--window-size=1280,800','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function getJson(url) { return await (await fetch(url)).json(); }
let ver = null;
for (let i = 0; i < 100 && !ver; i++) { try { ver = await getJson('http://127.0.0.1:'+PORT+'/json/version'); } catch (e) {} if (!ver) await sleep(300); }
if (!ver) { console.log('NO_BROWSER'); process.exit(1); }
const bws = new WebSocket(ver.webSocketDebuggerUrl);
await new Promise((res, rej) => { bws.onopen = res; bws.onerror = rej; });
let bid = 0; const bpend = new Map();
bws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && bpend.has(m.id)) { const p = bpend.get(m.id); bpend.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); } };
function bsend(method, params) { const i = ++bid; return new Promise((resolve, reject) => { bpend.set(i, { resolve, reject }); bws.send(JSON.stringify({ id: i, method, params: params || {} })); setTimeout(() => reject(new Error('browser timeout ' + method)), 30000); }); }
async function newPage() {
  const r = await bsend('Target.createTarget', { url: 'about:blank' });
  let t = null;
  for (let i = 0; i < 40 && !t; i++) { const l = await getJson('http://127.0.0.1:'+PORT+'/json/list'); t = l.find(x => x.id === r.targetId); if (!t) await sleep(200); }
  if (!t) throw new Error('no target');
  return await connect(t.webSocketDebuggerUrl, r.targetId);
}
async function connect(wsUrl, tid) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const page = { ws, tid, id: 0, pend: new Map(), logs: [] };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && page.pend.has(m.id)) { const p = page.pend.get(m.id); page.pend.delete(m.id); if (m.error) p.reject(new Error(JSON.stringify(m.error))); else p.resolve(m.result); return; }
    if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; page.logs.push('EXC: ' + String((d.exception && d.exception.description) || d.text).slice(0, 400)); }
    if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) page.logs.push('CONSOLE(' + m.params.type + '): ' + m.params.args.map(a => a.value !== undefined ? a.value : (a.description || '')).join(' ').slice(0, 240));
  };
  page.send = (method, params) => { const i = ++page.id; return new Promise((resolve, reject) => { page.pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params: params || {} })); setTimeout(() => reject(new Error('timeout ' + method)), 60000); }); };
  page.ev = async (expr) => { const r = await page.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) return 'ERR ' + String((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text).slice(0, 300); return r.result.value; };
  page.wait = async (expr, ms, label) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await page.ev(expr); if (v === true) return true; await sleep(250); } console.log('TIMEOUT ' + label + ': ' + expr.slice(0, 90)); return false; };
  page.shot = async (name) => { const r = await page.send('Page.captureScreenshot', { format: 'png' }); await fs.promises.writeFile(path.join(SHOTS, name), Buffer.from(r.data, 'base64')); };
  await page.send('Page.enable'); await page.send('Runtime.enable');
  return page;
}
const url = pathToFileURL(FILE).href;


const pages = [];
const initial = await getJson('http://127.0.0.1:'+PORT+'/json/list');
const first = initial.find(t => t.type === 'page');
pages.push(await connect(first.webSocketDebuggerUrl, first.id));
for (let i = 1; i < 4; i++) pages.push(await newPage());
const names = ['玩家甲','玩家乙','玩家丙','玩家丁'];
for (let i = 0; i < 4; i++) {
  const p = pages[i];
  await p.send('Page.navigate', { url });
  await p.wait('window.__RACE_READY__ === true', 40000, 'ready' + i);
  await p.ev('document.getElementById("mpOpen").click()');
  await sleep(250);
  await p.ev('document.getElementById("mpName").value = "' + names[i] + '"; document.getElementById("mpJoin").click()');
  await p.wait('window.__MP__.state.phase === "lobby"', 30000, 'lobby' + i);
  await sleep(1200);
  console.log('page', i, 'lobby:', await p.ev('JSON.stringify({room: window.__MP__.state.room, n: window.__MP__.state.roster.length, names: window.__MP__.state.roster.map(function(r){return r.name})})'));
}
await pages[0].wait('window.__MP__.state.roster.length === 4', 30000, 'host roster 4');
const rooms = await Promise.all(pages.map(p => p.ev('window.__MP__.state.room')));
console.log('rooms:', JSON.stringify(rooms), 'same:', rooms.every(r => r === rooms[0]));
const pids = await Promise.all(pages.map(p => p.ev('window.__MP__.state.pid')));
await bsend('Target.activateTarget', { targetId: pages[0].tid });
await sleep(900);
const hostPid = pids[0];
const hostRoster = JSON.parse(await pages[0].ev('JSON.stringify(window.__MP__.state.roster)'));
const guests = hostRoster.filter(r => r.pid !== hostPid);
console.log('host roster:', hostRoster.map(r => r.name).join(','), 'guests:', guests.length);
for (const g of guests) {
  const gi = pids.indexOf(g.pid), pg = pages[gi];
  await pages[0].ev('window.__MP__.clickPlayer("' + g.pid + '")');
  await pages[0].wait('!document.getElementById("mpConfirm").classList.contains("mp-hidden")', 5000, 'confirm ' + g.name);
  await sleep(200);
  await pages[0].ev('document.getElementById("mpConfirmYes").click()');
  await pg.wait('!document.getElementById("mpInvite").classList.contains("mp-hidden")', 10000, 'invite modal ' + g.name);
  await sleep(200);
  await pg.ev('document.getElementById("mpInviteYes").click()');
  await pages[0].wait('window.__MP__.state.roster.every(function(r){ return r.pid === "' + hostPid + '" || r.effTeam === "' + hostPid + '" || !window.__MP__.state.roster.some(function(q){ return q.pid === "' + g.pid + '" && q.effTeam === "' + hostPid + '"; }); })', 12000, 'team sync ' + g.name);
  await sleep(500);
  console.log('after', g.name, 'host team:', await pages[0].ev('JSON.stringify(window.__MP__.state.roster.map(function(r){return r.name+":"+(r.effTeam===r.pid?"host":"member")}))'), 'startEnabled:', await pages[0].ev('window.__MP__.state.startEnabled'), 'toast:', await pages[0].ev('document.getElementById("mpToast").textContent'));
}
await pages[0].shot('S17_final_team4.png');
await sleep(500);
await pages[0].ev('document.getElementById("mpStart").click()');
await pages[0].wait('!document.getElementById("mpMap").classList.contains("mp-hidden")', 5000, 'map');
await sleep(300);
await pages[0].shot('S17_final_map.png');
console.log('map buttons:', await pages[0].ev('document.querySelectorAll("#mpMapGrid .mp-map-btn").length'));
await pages[0].ev('document.querySelector("#mpMapGrid .mp-map-btn").click()');
await sleep(2500);
for (let i = 0; i < 4; i++) console.log('race phase p' + i + ':', await pages[i].ev('JSON.stringify({phase: window.__MP__.state.phase, count: window.__MP__.state.countVisible, n: window.__MP__.state.race ? window.__MP__.state.race.players.length : 0, ranks: window.__MP__.state.race ? window.__MP__.state.race.players.map(function(p){return p.name}) : []})'));
await pages[0].shot('S17_final_countdown.png');
console.log('LOGS:', JSON.stringify(pages.map(p => p.logs.filter(l => !l.includes('ReadPixels')).slice(0, 5))));
bws.close(); try { child.kill(); } catch (e) {}
process.exit(0);
