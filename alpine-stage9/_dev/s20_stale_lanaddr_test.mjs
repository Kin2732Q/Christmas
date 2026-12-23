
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

const A = await launch(9990, 'cdp-s20staleA');
await nav(A, pathToFileURL(HTML).href);
await A.ev('document.getElementById("mpOpen").click()'); await sleep(300);
await A.ev('document.getElementById("mpName").value="旧地址"; document.getElementById("mpLanAddr").value="127.0.0.1:8800"; document.getElementById("mpJoin").click()');
await A.wait('window.__MP__.state.phase === "lobby"', 30000, 'lobby via manual LAN');
console.log('entered LAN lobby:', await A.ev('JSON.stringify({lan: window.__MP__.state.lanUrl, chip: document.getElementById("mpNetInfo").textContent})'));
await A.ev('document.getElementById("mpLeave").click()');
await A.wait('window.__MP__.state.phase === "idle"', 5000, 'idle after leave');
await A.ev('document.getElementById("mpOpen").click()'); await sleep(300);
console.log('reopened prefilled:', await A.ev('JSON.stringify({v: document.getElementById("mpLanAddr").value, stored: localStorage.getItem("alpine_lan_url_v1")})'));
await A.ev('document.getElementById("mpLanAddr").value = ""; document.getElementById("mpJoin").click()');
await sleep(200);
console.log('after empty-join stored:', await A.ev('localStorage.getItem("alpine_lan_url_v1")'), 'phase:', await A.ev('window.__MP__.state.phase'));
await A.ev('document.getElementById("mpEntryClose").click()');
await sleep(500);
console.log('after cancel:', await A.ev('JSON.stringify({phase: window.__MP__.state.phase, hidden: document.getElementById("mpEntry").classList.contains("mp-hidden")})'));
await A.ev('document.getElementById("mpOpen").click()'); await sleep(200);
console.log('reopened lan field after clear:', await A.ev('JSON.stringify({v: document.getElementById("mpLanAddr").value, hidden: document.getElementById("mpEntry").classList.contains("mp-hidden")})'));
console.log('LOGS A:', JSON.stringify(A.logs.filter(function(l){return !l.includes('ReadPixels');}).slice(0, 8)));
try { A.child.kill(); } catch (e) {}
try { srv.kill(); } catch (e) {}
process.exit(0);
