
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const PORT = 9984;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const FILE = path.resolve('alpine-stage9', '雪谷圣树-群峰之旅-Stage20-星光常驻.html');
const SHOTS = path.resolve('alpine-stage9/_shots');
const prof = path.resolve('alpine-stage9/_dev/cdp-s19entry');
try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
const child = spawn(CHROME, ['--headless=new','--no-sandbox','--allow-file-access-from-files','--remote-debugging-port='+PORT,'--user-data-dir='+prof,'--no-first-run','--hide-scrollbars','--mute-audio','--window-size=1280,800','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function getJson(u) { return await (await fetch(u)).json(); }
let ver = null; for (let i = 0; i < 100 && !ver; i++) { try { ver = await getJson('http://127.0.0.1:'+PORT+'/json/version'); } catch (e) {} if (!ver) await sleep(300); }
const list = await getJson('http://127.0.0.1:'+PORT+'/json/list');
const target = list.find(t => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const logs = [];
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); return; } if (m.method === 'Runtime.exceptionThrown') logs.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text).slice(0, 300)); };
const send = (method, params) => { const i = ++id; return new Promise((resolve, reject) => { pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params: params || {} })); setTimeout(() => reject(new Error('timeout ' + method)), 60000); }); };
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) return 'ERR ' + String(r.exceptionDetails.text); return r.result.value; };
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: pathToFileURL(FILE).href });
for (let i = 0; i < 60; i++) { if (await ev('window.__RACE_READY__ === true') === true) break; await sleep(500); }
await sleep(600);

await ev('document.getElementById("mpOpen").click()');
await sleep(400);
await ev('document.getElementById("mpName").value = "取消测试"; document.getElementById("mpLanAddr").value = "127.0.0.1:65533"; document.getElementById("mpJoin").click()');
await sleep(500);
console.log('after join click:', await ev('JSON.stringify({phase: window.__MP__.state.phase, msg: document.getElementById("mpEntryMsg").textContent, hidden: document.getElementById("mpEntry").classList.contains("mp-hidden"), joinDisabled: document.getElementById("mpJoin").disabled})'));
await ev('document.getElementById("mpEntryClose").click()');
await sleep(700);
console.log('after cancel click:', await ev('JSON.stringify({phase: window.__MP__.state.phase, msg: document.getElementById("mpEntryMsg").textContent, hidden: document.getElementById("mpEntry").classList.contains("mp-hidden"), joinDisabled: document.getElementById("mpJoin").disabled})'));
console.log('LOGS:', JSON.stringify(logs.slice(0, 5)));
ws.close(); try { child.kill(); } catch (e) {}
process.exit(0);
