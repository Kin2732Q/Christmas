
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const PORT = 9972;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const FILE = path.resolve('alpine-stage9', '雪谷圣树-群峰之旅-Stage20-星光常驻.html');
const SHOTS = path.resolve('alpine-stage9/_shots');
const prof = path.resolve('alpine-stage9/_dev/cdp-s18ux');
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
pages.push(await newPage());
const A = pages[0], B = pages[1];
for (let i = 0; i < 2; i++) {
  await pages[i].send('Page.navigate', { url });
  await pages[i].wait('window.__RACE_READY__ === true', 40000, 'ready' + i);
  await pages[i].ev('document.getElementById("mpOpen").click()');
  await sleep(250);
  await pages[i].ev('document.getElementById("mpName").value = "' + (i ? '换装乙' : '换装甲') + '"; document.getElementById("mpJoin").click()');
  await pages[i].wait('window.__MP__.state.phase === "lobby"', 25000, 'lobby' + i);
  await sleep(1000);
}
await A.wait('window.__MP__.state.roster.length === 2', 20000, 'A roster2');
const pidA = await A.ev('window.__MP__.state.pid'), pidB = await B.ev('window.__MP__.state.pid');
await bsend('Target.activateTarget', { targetId: A.tid });
await sleep(1400);
await A.ev('var l = window.__MP__.lounge.local; l.x = -5.15; l.z = -1.8; l.yaw = -1.57; l.tx = null; l.tz = null;');
await A.wait('window.__MP__.lounge.nearWardrobe === true', 8000, 'near wardrobe');
await sleep(400);
console.log('near wardrobe:', await A.ev('JSON.stringify({near: window.__MP__.lounge.nearWardrobe, btnHidden: document.getElementById("mpWardrobeBtn").classList.contains("mp-hidden"), hint: document.getElementById("mpHint").textContent})'));
await A.shot('S17_wardrobe_near.png');
await A.ev('document.getElementById("mpWardrobeBtn").click()');
await sleep(600);
console.log('wardrobe modal:', await A.ev('JSON.stringify({show: !document.getElementById("mpWardrobe").classList.contains("mp-hidden"), outfits: document.querySelectorAll("#mpOutfits .mp-wchip").length, skis: document.querySelectorAll("#mpSkis .mp-wchip").length, gogg: document.querySelectorAll("#mpGogg .mp-wchip").length, traits: document.querySelectorAll("#mpScarfRow .mp-wchip").length})'));
await A.shot('S17_wardrobe_modal.png');
const gogBefore = await A.ev('document.querySelector("#mpGogg .mp-wchip.on") ? document.querySelector("#mpGogg .mp-wchip.on").dataset.gogg : null');
const clicked = await A.ev('(function(){ var b = Array.from(document.querySelectorAll("#mpGogg .mp-wchip")).find(function(x){ return !x.classList.contains("on"); }); if(!b) return "none"; b.click(); return b.dataset.gogg; })()');
await sleep(600);
console.log('goggle change:', gogBefore, '->', clicked, 'on now:', await A.ev('document.querySelector("#mpGogg .mp-wchip.on") ? document.querySelector("#mpGogg .mp-wchip.on").dataset.gogg : null'), 'outfits:', await A.ev('document.querySelectorAll("#mpOutfits .mp-wchip").length'), 'locked outfits:', await A.ev('document.querySelectorAll("#mpOutfits .mp-wchip.locked").length'));
await A.shot('S17_wardrobe_changed.png');
await A.ev('document.getElementById("mpWardrobeClose").click()');
await sleep(400);
console.log('closed:', await A.ev('document.getElementById("mpWardrobe").classList.contains("mp-hidden")'));
await A.ev('document.body.dispatchEvent(new KeyboardEvent("keydown", {code:"KeyE", key:"e", bubbles:true}))');
await sleep(500);
console.log('E opens wardrobe:', await A.ev('!document.getElementById("mpWardrobe").classList.contains("mp-hidden")'));
await A.ev('document.getElementById("mpWardrobeClose").click()');
await sleep(300);
console.log('roster pids:', await A.ev('JSON.stringify(window.__MP__.state.roster.map(function(r){return r.pid}))'), 'pidB', pidB);
console.log('tags:', await A.ev('JSON.stringify(Array.from(document.querySelectorAll("#mpTags .mpTag[data-pid]")).map(function(e){return e.dataset.pid}))'));
const tagRes = await A.ev('(function(){ var el = document.querySelector("#mpTags .mpTag[data-pid=\\"' + pidB + '\\"]"); if(!el) return "no-tag"; el.dispatchEvent(new PointerEvent("pointerdown", {bubbles:true, cancelable:true})); return "dispatched"; })()');
console.log('tag dispatch:', tagRes);
await sleep(500);
console.log('confirm after tag:', await A.ev('JSON.stringify({show: !document.getElementById("mpConfirm").classList.contains("mp-hidden"), text: document.getElementById("mpConfirmText").textContent})'));
const direct = await A.ev('window.__MP__.clickPlayer("' + pidB + '"); "direct-called"');
await sleep(300);
console.log('confirm after direct:', direct, await A.ev('JSON.stringify({show: !document.getElementById("mpConfirm").classList.contains("mp-hidden"), text: document.getElementById("mpConfirmText").textContent})'));
await A.ev('document.getElementById("mpConfirmNo").click()');

// 3D wardrobe click while near
const wb = JSON.parse(await A.ev('JSON.stringify(window.__MP__.lounge.screen.wardrobe)'));
console.log('wardrobe screen pos:', JSON.stringify(wb));
const wr = await A.ev('(function(){ var w = window.__MP__.lounge.screen.wardrobe; if(!w) return "no-wardrobe"; var c = document.getElementById("glCanvas"); c.dispatchEvent(new PointerEvent("pointerdown", {clientX: w.x, clientY: w.y, bubbles: true, cancelable: true, button: 0, pointerId: 2, pointerType: "mouse", isPrimary: true})); return "clicked"; })()');
await sleep(500);
console.log('wardrobe 3D click:', wr, 'opened:', await A.ev('!document.getElementById("mpWardrobe").classList.contains("mp-hidden")'));
await A.ev('document.getElementById("mpWardrobeClose").click()');
await sleep(300);
// click other player's avatar in 3D
const av = JSON.parse(await A.ev('JSON.stringify(window.__MP__.lounge.screen.avatars["' + pidB + '"])'));
console.log('avatar screen pos B:', JSON.stringify(av));
const avr = await A.ev('(function(){ var a = window.__MP__.lounge.screen.avatars["' + pidB + '"]; if(!a) return "no-avatar"; var c = document.getElementById("glCanvas"); c.dispatchEvent(new PointerEvent("pointerdown", {clientX: a.x, clientY: a.y, bubbles: true, cancelable: true, button: 0, pointerId: 3, pointerType: "mouse", isPrimary: true})); return "clicked"; })()');
await sleep(500);
console.log('avatar click:', avr, 'confirm:', await A.ev('JSON.stringify({show: !document.getElementById("mpConfirm").classList.contains("mp-hidden"), text: document.getElementById("mpConfirmText").textContent})'));
await A.ev('document.getElementById("mpConfirmNo").click()');
await sleep(200);

const beforePos = await A.ev('JSON.stringify(window.__MP__.lounge.local)');
await A.ev('(function(){ var c = document.getElementById("glCanvas"); c.dispatchEvent(new PointerEvent("pointerdown", {clientX: 700, clientY: 600, bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: "touch", isPrimary: true})); })()');
await sleep(1400);
const afterPos = await A.ev('JSON.stringify(window.__MP__.lounge.local)');
console.log('floor tap move:', beforePos, '->', afterPos);
await A.shot('S17_lobby_after_tap.png');
console.log('LOGS:', JSON.stringify(pages.map(p => p.logs.filter(l => !l.includes('ReadPixels')).slice(0, 6))));
bws.close(); try { child.kill(); } catch (e) {}
process.exit(0);
