
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const FILE = path.resolve('alpine-stage9', '雪谷圣树-群峰之旅-Stage20-星光常驻.html');
const SHOTS = path.resolve('alpine-stage9/_shots');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const url = pathToFileURL(FILE).href;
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
  await page.send('Page.navigate', { url });
  await page.wait('window.__RACE_READY__ === true', 60000, 'ready');
  return page;
}
const A = await launch(9970, 'cdp-s18p2pA');
const B = await launch(9971, 'cdp-s18p2pB');
async function enter(p, name) {
  await p.ev('document.getElementById("mpOpen").click()');
  await sleep(250);
  await p.ev('document.getElementById("mpName").value = "' + name + '"; document.getElementById("mpJoin").click()');
  await p.wait('window.__MP__.state.phase === "lobby"', 30000, 'lobby ' + name);
  await sleep(1000);
}
await enter(A, '赛手A');
await enter(B, '赛手B');
await A.wait('window.__MP__.state.roster.length === 2', 25000, 'A roster 2');
await B.wait('window.__MP__.state.roster.length === 2', 25000, 'B roster 2');
const pidA = await A.ev('window.__MP__.state.pid'), pidB = await B.ev('window.__MP__.state.pid');
console.log('pids', pidA, pidB);
const pA = await A.wait('window.__MP__.state.peerList.some(function(p){return p.ready})', 25000, 'A peer ready');
const pB = await B.wait('window.__MP__.state.peerList.some(function(p){return p.ready})', 25000, 'B peer ready');
console.log('net chip A:', await A.ev('document.getElementById("mpNetInfo").textContent'), 'B:', await B.ev('document.getElementById("mpNetInfo").textContent'));
console.log('p2p ready:', pA, pB, 'A peers:', await A.ev('JSON.stringify(window.__MP__.state.peerList)'), 'B peers:', await B.ev('JSON.stringify(window.__MP__.state.peerList)'));
// ---- lobby per-frame sync ----
await A.ev('window.__MP__.mp.net.posSent=0; window.__MP__.mp.net.posP2PSent=0; window.__MP__.mp.net.posRelaySent=0; window.__MP__.mp.net.posRecv=0; window.__MP__.mp.net.posP2PRecv=0; window.__MP__.mp.net.posRelayRecv=0;');
await B.ev('window.__MP__.mp.net.posSent=0; window.__MP__.mp.net.posP2PSent=0; window.__MP__.mp.net.posRelaySent=0; window.__MP__.mp.net.posRecv=0; window.__MP__.mp.net.posP2PRecv=0; window.__MP__.mp.net.posRelayRecv=0;');
await A.ev('document.body.dispatchEvent(new KeyboardEvent("keydown", {code:"KeyW", key:"w", bubbles:true}))');
await sleep(1500);
await A.ev('document.body.dispatchEvent(new KeyboardEvent("keyup", {code:"KeyW", key:"w", bubbles:true}))');
await sleep(500);
console.log('lobby A net:', await A.ev('JSON.stringify(window.__MP__.state.net)'));
console.log('lobby B net:', await B.ev('JSON.stringify(window.__MP__.state.net)'));
console.log('A local:', await A.ev('JSON.stringify(window.__MP__.lounge.local)'));
console.log('B sees A avatar:', await B.ev('JSON.stringify((function(){ var a = window.__MP__.lounge.avatars.get("' + pidA + '"); return a ? {x:+a.x.toFixed(2), z:+a.z.toFixed(2), hist:a.hist?a.hist.length:0, lastSq:a.lastSq, gaps:a.gaps?a.gaps.length:0} : null; })())'));
await A.shot('S18_lobby_p2p.png');
// ---- invite + race ----
await A.ev('window.__MP__.clickPlayer("' + pidB + '")');
await A.wait('!document.getElementById("mpConfirm").classList.contains("mp-hidden")', 6000, 'confirm');
await A.ev('document.getElementById("mpConfirmYes").click()');
await B.wait('!document.getElementById("mpInvite").classList.contains("mp-hidden")', 12000, 'invite');
await B.ev('document.getElementById("mpInviteYes").click()');
await A.wait('window.__MP__.state.startEnabled === true', 15000, 'start enabled');
await A.ev('document.getElementById("mpStart").click()');
await A.wait('!document.getElementById("mpMap").classList.contains("mp-hidden")', 5000, 'map');
await sleep(300);
await A.ev('document.querySelector("#mpMapGrid .mp-map-btn").click()');
await A.wait('window.__MP__.state.phase === "race"', 30000, 'race A');
await B.wait('window.__MP__.state.phase === "race"', 30000, 'race B');
await sleep(1500);
const all2 = await A.wait('window.__MP__.state.race.allP2P === true', 15000, 'allP2P A');
console.log('race allP2P:', all2, 'A net:', await A.ev('JSON.stringify(window.__MP__.state.net)'), 'B net:', await B.ev('JSON.stringify(window.__MP__.state.net)'));
// sample over 2s
const nA0 = JSON.parse(await A.ev('JSON.stringify(window.__MP__.state.net)'));
const nB0 = JSON.parse(await B.ev('JSON.stringify(window.__MP__.state.net)'));
await sleep(2000);
const nA1 = JSON.parse(await A.ev('JSON.stringify(window.__MP__.state.net)'));
const nB1 = JSON.parse(await B.ev('JSON.stringify(window.__MP__.state.net)'));
console.log('2s deltas A:', JSON.stringify({ sent: nA1.stateSent - nA0.stateSent, p2pSent: nA1.p2pSent - nA0.p2pSent, relaySent: nA1.relaySent - nA0.relaySent, recv: nA1.stateRecv - nA0.stateRecv, p2pRecv: nA1.p2pRecv - nA0.p2pRecv, relayRecv: nA1.relayRecv - nA0.relayRecv }));
console.log('2s deltas B:', JSON.stringify({ sent: nB1.stateSent - nB0.stateSent, p2pSent: nB1.p2pSent - nB0.p2pSent, relaySent: nB1.relaySent - nB0.relaySent, recv: nB1.stateRecv - nB0.stateRecv, p2pRecv: nB1.p2pRecv - nB0.p2pRecv, relayRecv: nB1.relayRecv - nB0.relayRecv }));
console.log('B state packet from A:', await B.ev('JSON.stringify((function(){ var s = window.__MP__.race.states.get("' + pidA + '" ); return s ? { sq:s.sq, pt:s.pt, x:s.x, z:s.z, yaw:s.yaw, ed:s.ed, tk:s.tk, gr:s.gr, cr:s.cr, air:s.air, gb:s.gb, jc:s.jc, ap:s.ap, sus:s.sus, sp:s.sp, pp:s.pp, pps:s.pps, gt:s.gt, ch:s.ch, sr:s.sr, sf:s.sf, sl:s.sl, bk:s.bk, ly:s.ly, ry:s.ry } : null; })())'));
// position sync check: teleport A, compare with B's received state soon after
const tz = -25;
await A.ev('window.__MP__.teleport(window.__MB__.skier.x, ' + tz + ')');
await sleep(700);
console.log('position sync:', JSON.stringify({ A: await A.ev('window.__MB__.skier.z.toFixed(2)'), B_state: await B.ev('(function(){ var s=window.__MP__.race.states.get("' + pidA + '"); return s ? s.z : null; })()'), B_hist: await B.ev('(function(){ var h=window.__MP__.race.hist.get("' + pidA + '"); return h ? h.length : 0; })()') }));
await A.shot('S18_race_p2p.png');
// ---- fallback test ----
await A.ev('window.__MP__.debugBreakP2P()');
await sleep(800);
const fA0 = JSON.parse(await A.ev('JSON.stringify(window.__MP__.state.net)'));
const fB0 = JSON.parse(await B.ev('JSON.stringify(window.__MP__.state.net)'));
await sleep(1600);
const fA1 = JSON.parse(await A.ev('JSON.stringify(window.__MP__.state.net)'));
const fB1 = JSON.parse(await B.ev('JSON.stringify(window.__MP__.state.net)'));
console.log('fallback deltas A:', JSON.stringify({ relaySent: fA1.relaySent - fA0.relaySent, p2pSent: fA1.p2pSent - fA0.p2pSent }), 'B:', JSON.stringify({ relayRecv: fB1.relayRecv - fB0.relayRecv, p2pRecv: fB1.p2pRecv - fB0.p2pRecv, recv: fB1.stateRecv - fB0.stateRecv }));
const zA = await A.ev('window.__MB__.skier.z'); const zB = await B.ev('(function(){ var s=window.__MP__.race.states.get("' + pidA + '"); return s ? s.z : null; })()');
console.log('fallback still syncing:', JSON.stringify({ A_z: await A.ev('window.__MB__.skier.z.toFixed(2)'), B_state_z: await B.ev('(function(){ var s=window.__MP__.race.states.get("' + pidA + '"); return s ? +s.z.toFixed(2) : null; })()') }));
await A.ev('window.__MP__.debugRestoreP2P()');
const restored = await A.wait('window.__MP__.state.peerList.some(function(p){return p.ready})', 25000, 'p2p restored A');
console.log('p2p restored:', restored, 'A peers:', await A.ev('JSON.stringify(window.__MP__.state.peerList)'));
console.log('LOGS A:', JSON.stringify(A.logs.filter(l => !l.includes('ReadPixels')).slice(0, 10)));
console.log('LOGS B:', JSON.stringify(B.logs.filter(l => !l.includes('ReadPixels')).slice(0, 10)));
try { A.child.kill(); } catch (e) {}
try { B.child.kill(); } catch (e) {}
process.exit(0);
