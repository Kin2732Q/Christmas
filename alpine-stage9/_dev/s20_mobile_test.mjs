
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const PORT = 9976;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const FILE = path.resolve('alpine-stage9', '雪谷圣树-群峰之旅-Stage20-星光常驻.html');
const SHOTS = path.resolve('alpine-stage9/_shots');
const prof = path.resolve('alpine-stage9/_dev/cdp-s17mob');
try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
const child = spawn(CHROME, ['--headless=new','--no-sandbox','--allow-file-access-from-files','--remote-debugging-port='+PORT,'--user-data-dir='+prof,'--no-first-run','--hide-scrollbars','--mute-audio','--window-size=390,844','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','about:blank'], { stdio: 'ignore' });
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
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
await send('Page.navigate', { url: pathToFileURL(FILE).href });
await wait('window.__RACE_READY__ === true', 60000, 'ready');
await sleep(800);
await shot('S17_mobile_home.png');
await ev('document.getElementById("mpOpen").click()');
await sleep(400);
await ev('document.getElementById("mpName").value = "手机玩家"; document.getElementById("mpJoin").click()');
await wait('window.__MP__.state.phase === "lobby"', 30000, 'lobby');
await sleep(2500);
console.log('mobile state:', await ev('JSON.stringify({touch: window.__MP__.lounge.touch, hint: document.getElementById("mpHint").textContent, hintTouch: (window.matchMedia && matchMedia("(pointer: coarse)").matches), start: document.getElementById("mpStart").getBoundingClientRect().toJSON(), roster: document.getElementById("mpRoster").getBoundingClientRect().toJSON()})'));
await shot('S17_mobile_lobby.png');
// tap floor via real touch events at center-bottom
const before = await ev('JSON.stringify(window.__MP__.lounge.local)');
await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 600, id: 1 }] });
await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await sleep(1600);
const after = await ev('JSON.stringify(window.__MP__.lounge.local)');
console.log('mobile tap move:', before, '->', after);
await shot('S17_mobile_lobby_moved.png');
// near wardrobe via debug set then open via button
await ev('var l = window.__MP__.lounge.local; l.x = -5.15; l.z = -1.8; l.tx = null; l.tz = null;');
await wait('window.__MP__.lounge.nearWardrobe === true', 8000, 'near');
await sleep(400);
console.log('near:', await ev('JSON.stringify({btn: !document.getElementById("mpWardrobeBtn").classList.contains("mp-hidden"), hint: document.getElementById("mpHint").textContent})'));
await shot('S17_mobile_near_wardrobe.png');
await ev('document.getElementById("mpWardrobeBtn").click()');
await sleep(700);
console.log('wardrobe:', await ev('JSON.stringify({show: !document.getElementById("mpWardrobe").classList.contains("mp-hidden"), cards: document.querySelectorAll(".mp-wchip").length, card: document.querySelector(".mp-card").getBoundingClientRect().toJSON()})'));
await shot('S17_mobile_wardrobe.png');
await ev('document.getElementById("mpWardrobeClose").click()');
await sleep(300);
// landscape
await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true, screenWidth: 844, screenHeight: 390 });
await sleep(1800);
await shot('S17_landscape_lobby.png');
console.log('landscape:', await ev('JSON.stringify({w: innerWidth, h: innerHeight, roster: document.getElementById("mpRoster").getBoundingClientRect().toJSON(), start: document.getElementById("mpStart").getBoundingClientRect().toJSON()})'));
console.log('LOGS:', JSON.stringify(logs.filter(l => !l.includes('ReadPixels')).slice(0, 10)));
ws.close(); try { child.kill(); } catch (e) {}
process.exit(0);
