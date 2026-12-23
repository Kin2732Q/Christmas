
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
const A = await launch(9978, 'cdp-s20lanA');
const B = await launch(9979, 'cdp-s20lanB');
await nav(A, BASE); await nav(B, BASE);
console.log('LAN env A:', await A.ev('JSON.stringify({lanMode: window.__LAN_MODE__, lanWs: window.__LAN_WS__, lanAuto: window.__MP__.mp.lanUrl || "", note: document.getElementById("mpEntryNote").textContent.slice(0, 40), lanRowHidden: document.getElementById("mpLanRow") ? getComputedStyle(document.getElementById("mpLanRow")).display : "?"})'));
await A.ev('document.getElementById("mpOpen").click()');
await sleep(300);
console.log('entry A:', await A.ev('JSON.stringify({join: document.getElementById("mpJoin").textContent, note: document.getElementById("mpEntryNote").textContent.slice(0, 50), lanRow: document.getElementById("mpLanRow") ? getComputedStyle(document.getElementById("mpLanRow")).display : "?"})'));
async function enter(p, name) {
  await p.ev('document.getElementById("mpOpen").click()');
  await sleep(250);
  await p.ev('document.getElementById("mpName").value = "' + name + '"; document.getElementById("mpJoin").click()');
  await p.wait('window.__MP__.state.phase === "lobby"', 30000, 'lobby ' + name);
  await sleep(900);
}
await A.ev('document.getElementById("mpEntryClose").click()');
await enter(A, '局域网甲');
await enter(B, '局域网乙');
await A.wait('window.__MP__.state.roster.length === 2', 20000, 'A roster2');
await B.wait('window.__MP__.state.roster.length === 2', 20000, 'B roster2');
const pidA = await A.ev('window.__MP__.state.pid'), pidB = await B.ev('window.__MP__.state.pid');
console.log('A state:', await A.ev('JSON.stringify({room: window.__MP__.state.room, chip: document.getElementById("mpNetInfo").textContent, lanUrl: window.__MP__.state.lanUrl, lanOpen: window.__MP__.state.lanOpen, channels: window.__MP__.state.lanChannels, peers: window.__MP__.state.peerList, roster: window.__MP__.state.roster.map(function(r){return r.name})})'));
await A.shot('S19_lan_lobby.png');
// lobby per-frame via LAN
await A.ev('Object.keys(window.__MP__.mp.net).forEach(function(k){window.__MP__.mp.net[k]=0;});');
await B.ev('Object.keys(window.__MP__.mp.net).forEach(function(k){window.__MP__.mp.net[k]=0;});');
await A.ev('document.body.dispatchEvent(new KeyboardEvent("keydown", {code:"KeyW", key:"w", bubbles:true}))');
await sleep(1400);
await A.ev('document.body.dispatchEvent(new KeyboardEvent("keyup", {code:"KeyW", key:"w", bubbles:true}))');
await sleep(500);
console.log('lobby net A:', await A.ev('JSON.stringify(window.__MP__.state.net)'), 'B:', await B.ev('JSON.stringify(window.__MP__.state.net)'));
console.log('A local:', await A.ev('JSON.stringify(window.__MP__.lounge.local)'), 'B sees A:', await B.ev('JSON.stringify((function(){ var a=window.__MP__.lounge.avatars.get("' + pidA + '"); return a?{x:+a.x.toFixed(2),z:+a.z.toFixed(2),hist:a.hist?a.hist.length:0,lastSq:a.lastSq}:null; })())'));
// invite + race
await A.ev('window.__MP__.clickPlayer("' + pidB + '")');
await A.wait('!document.getElementById("mpConfirm").classList.contains("mp-hidden")', 5000, 'confirm');
await A.ev('document.getElementById("mpConfirmYes").click()');
await B.wait('!document.getElementById("mpInvite").classList.contains("mp-hidden")', 10000, 'invite');
await B.ev('document.getElementById("mpInviteYes").click()');
await A.wait('window.__MP__.state.startEnabled === true', 15000, 'start enabled');
await A.ev('document.getElementById("mpStart").click()');
await A.wait('!document.getElementById("mpMap").classList.contains("mp-hidden")', 5000, 'map');
await sleep(300);
await A.ev('document.querySelector("#mpMapGrid .mp-map-btn").click()');
await A.wait('window.__MP__.state.phase === "race"', 30000, 'race A');
await B.wait('window.__MP__.state.phase === "race"', 30000, 'race B');
await sleep(800);
console.log('race A net:', await A.ev('JSON.stringify(window.__MP__.state.net)'), '| B net:', await B.ev('JSON.stringify(window.__MP__.state.net)'), '| allP2P:', await A.ev('window.__MP__.state.race.allP2P'));
const nA0 = JSON.parse(await A.ev('JSON.stringify(window.__MP__.state.net)')), nB0 = JSON.parse(await B.ev('JSON.stringify(window.__MP__.state.net)'));
await sleep(2000);
const nA1 = JSON.parse(await A.ev('JSON.stringify(window.__MP__.state.net)')), nB1 = JSON.parse(await B.ev('JSON.stringify(window.__MP__.state.net)'));
console.log('2s deltas A:', JSON.stringify({ sent: nA1.stateSent - nA0.stateSent, relaySent: nA1.relaySent - nA0.relaySent, recv: nA1.stateRecv - nA0.stateRecv, relayRecv: nA1.relayRecv - nA0.relayRecv, p2pSent: nA1.p2pSent - nA0.p2pSent }));
console.log('2s deltas B:', JSON.stringify({ sent: nB1.stateSent - nB0.stateSent, relaySent: nB1.relaySent - nB0.relaySent, recv: nB1.stateRecv - nB0.stateRecv, relayRecv: nB1.relayRecv - nB0.relayRecv }));
console.log('B packet from A:', await B.ev('JSON.stringify((function(){ var s=window.__MP__.race.states.get("' + pidA + '"); return s?{sq:s.sq,pt:s.pt,x:s.x,z:s.z,sp:s.sp,ed:s.ed,tk:s.tk,pp:s.pp,ly:s.ly}:null; })())'));
await A.ev('window.__MP__.teleport(window.__MB__.skier.x, -25)');
await sleep(900);
console.log('position sync:', JSON.stringify({ A: await A.ev('window.__MB__.skier.z.toFixed(2)'), B: await B.ev('(function(){ var s=window.__MP__.race.states.get("' + pidA + '"); return s?+s.z.toFixed(2):null; })()'), Bhist: await B.ev('(function(){ var h=window.__MP__.race.hist.get("' + pidA + '"); return h?h.length:0; })()') }));
await A.shot('S20_lan_race.png');
// (file:// 手动填局域网地址路径由 s20_stale_lanaddr_test.mjs 单独覆盖)
console.log('LOGS A:', JSON.stringify(A.logs.filter(l => !l.includes('ReadPixels')).slice(0, 8)));
console.log('LOGS B:', JSON.stringify(B.logs.filter(l => !l.includes('ReadPixels')).slice(0, 8)));
try { A.child.kill(); } catch (e) {}
try { B.child.kill(); } catch (e) {}
try { srv.kill(); } catch (e) {}
process.exit(0);
