
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const PORT = 9974;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const FILE = path.resolve('alpine-stage9', '雪谷圣树-群峰之旅-Stage20-星光常驻.html');
const SHOTS = path.resolve('alpine-stage9/_shots');
const prof = path.resolve('alpine-stage9/_dev/cdp-s17single');
try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
const child = spawn(CHROME, ['--headless=new','--no-sandbox','--allow-file-access-from-files','--remote-debugging-port='+PORT,'--user-data-dir='+prof,'--no-first-run','--hide-scrollbars','--mute-audio','--window-size=1280,800','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function getJson(u) { return await (await fetch(u)).json(); }
let ver = null;
for (let i = 0; i < 100 && !ver; i++) { try { ver = await getJson('http://127.0.0.1:'+PORT+'/json/version'); } catch (e) {} if (!ver) await sleep(300); }
const list = await getJson('http://127.0.0.1:'+PORT+'/json/list');
const target = list.find(t => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const logs = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); if (m.error) p.reject(new Error(JSON.stringify(m.error))); else p.resolve(m.result); return; }
  if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; logs.push('EXC: ' + String((d.exception && d.exception.description) || d.text).slice(0, 400)); }
  if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) logs.push('C(' + m.params.type + '): ' + m.params.args.map(a => a.value !== undefined ? a.value : (a.description || '')).join(' ').slice(0, 240));
};
const send = (method, params) => { const i = ++id; return new Promise((resolve, reject) => { pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params: params || {} })); setTimeout(() => reject(new Error('timeout ' + method)), 60000); }); };
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) return 'ERR ' + String((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text).slice(0, 300); return r.result.value; };
const wait = async (expr, ms, label) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(expr) === true) return true; await sleep(400); } console.log('TIMEOUT ' + label); return false; };
const shot = async (nm) => { const r = await send('Page.captureScreenshot', { format: 'png' }); await fs.promises.writeFile(path.join(SHOTS, nm), Buffer.from(r.data, 'base64')); };
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: pathToFileURL(FILE).href });
await wait('window.__RACE_READY__ === true', 60000, 'ready');
await sleep(600);
console.log('home visible:', await ev('JSON.stringify({lodge: !document.getElementById("lodge").hidden, mp: !!document.getElementById("mpOpen"), mpOpenText: document.getElementById("mpOpen").textContent.trim()})'));
await shot('S17_home2.png');
// enter MP then exit
await ev('document.getElementById("mpOpen").click()');
await sleep(300);
await ev('document.getElementById("mpName").value = "退场测试"; document.getElementById("mpJoin").click()');
await wait('window.__MP__.state.phase === "lobby"', 25000, 'lobby');
await sleep(900);
await ev('document.getElementById("mpLeave").click()');
await sleep(1200);
console.log('after leave:', await ev('JSON.stringify({phase: window.__MP__.state.phase, lodge: !document.getElementById("lodge").hidden, atHome: document.body.classList.contains("atHome"), mpLobbyHidden: document.getElementById("mpLobby").classList.contains("mp-hidden"), tags: document.getElementById("mpTags").innerHTML.length, lobbyActive: window.__MP__.lounge.active, diff: window.__RACE__.diff, overlayHidden: document.getElementById("overlay").hidden})'));
// start single-player
await ev('document.getElementById("drop").click()');
await wait('window.__MB__.skier.z < -3', 15000, 'ski moving');
await sleep(600);
console.log('single-player running:', await ev('JSON.stringify({z: window.__MB__.skier.z, atHome: document.body.classList.contains("atHome"), mpPhase: window.__MP__.state.phase, hudShown: getComputedStyle(document.querySelector(".hud-layer")).display})'));
await shot('S17_single_run.png');
// pause sheet
await ev('document.body.dispatchEvent(new KeyboardEvent("keydown", {code:"Escape", key:"Escape", bubbles:true}))');
await sleep(500);
console.log('pause sheet:', await ev('JSON.stringify({overlay: !document.getElementById("overlay").hidden, settings: !document.getElementById("settings").hidden, opts: document.getElementById("options").textContent, hasGear: !!document.querySelector("#options [data-opt=gear]"), hasQuit: !!document.querySelector("#options [data-opt=mpQuit]")})'));
await ev('document.getElementById("ok").click()');
await sleep(400);
// teleport to finish -> single player finish card
const fin = JSON.parse(await ev('JSON.stringify({x: window.__MB__.FINISH_PROPS.x, z: window.__MB__.FINISH_PROPS.z})'));
await ev('window.__MP__.teleport(' + fin.x + ', ' + (fin.z - 1.5) + ')');
await wait('window.__MB__.finished === true', 15000, 'finished');
await wait('!document.getElementById("finishBanner").classList.contains("hidden")', 40000, 'banner');
await sleep(400);
console.log('single finish card:', await ev('JSON.stringify({mpBlock: !!document.querySelector(".mp-result-block"), title: document.getElementById("finishTitle").textContent, replay: document.getElementById("btnReplay").textContent, pick: document.getElementById("btnPickOther").style.display, viewTree: document.getElementById("btnViewTree").style.display, home: document.getElementById("finishHome").textContent, score: document.getElementById("fScore").textContent})'));
await shot('S17_single_finish.png');
console.log('LOGS:', JSON.stringify(logs.filter(l => !l.includes('ReadPixels')).slice(0, 10)));
ws.close(); try { child.kill(); } catch (e) {}
process.exit(0);
