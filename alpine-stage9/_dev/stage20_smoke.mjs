// Stage16 冒烟：游戏内打开信箱，验证嵌入的是新版信箱，且一键开信/收信在游戏里也生效
// 用法：node alpine-stage9/_dev/stage16_smoke.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
const PORT = 9984;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const FILE = path.resolve('alpine-stage9', '雪谷圣树-群峰之旅-Stage20-星光常驻.html');
const SHOTS = path.resolve('alpine-stage9/_shots');
const prof = path.resolve('alpine-stage9/_dev/cdp-s17smoke');
try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
const child = spawn(CHROME, ['--headless=new','--no-sandbox','--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required','--remote-debugging-port='+PORT,'--user-data-dir='+prof,'--no-first-run','--hide-scrollbars','--mute-audio','--window-size=1280,860','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let target = null;
for (let i = 0; i < 80 && !target; i++) { try { const l = await (await fetch('http://127.0.0.1:'+PORT+'/json/list')).json(); target = l.find(t => t.type === 'page'); } catch (e) {} if (!target) await sleep(300); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const errs = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); return; }
  if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; errs.push(String((d.exception && d.exception.description) || d.text).slice(0, 200)); }
};
function send(method, params) { const i = ++id; return new Promise((resolve, reject) => { pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params: params || {} })); setTimeout(() => reject(new Error('timeout ' + method)), 90000); }); }
async function ev(expr) { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) return 'ERR ' + String((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result.value; }
async function shot(n) { const r = await send('Page.captureScreenshot', { format: 'png' }); await fsp.writeFile(path.join(SHOTS, n + '.png'), Buffer.from(r.data, 'base64')); console.log('shot ' + n); }
const FAIL = [];
const check = (name, pass) => { console.log((pass ? 'PASS ' : 'FAIL ') + name); if (!pass) FAIL.push(name); };
const click = async (x, y) => {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1, buttons: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
};
async function waitFor(expr, timeoutMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) { if ((await ev(expr)) === true) return true; await sleep(800); }
  return false;
}
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
const url = 'file:///' + FILE.replace(/\\/g, '/').split('/').map((s,i)=> i===0?s:encodeURIComponent(s)).join('/');
await send('Page.navigate', { url });
await sleep(12000);
await waitFor('!!window.__RACE_READY__', 30000);
check('页面就绪', (await ev('!!window.__RACE_READY__')) === true);
await ev('document.getElementById("drop").click()');
await sleep(2500);
await ev('(function(){var M=window.__MB__; M.skier.z = M.FINISH_PROPS.z - 0.5; M.skier.vz = -25; return 1;})()');
check('结算卡出现', await waitFor('!document.getElementById("finishBanner").classList.contains("hidden")', 40000));
check('全服榜单容器显示', (await ev('getComputedStyle(document.getElementById("routeLeaderboard")).display')) !== 'none');
await ev('document.getElementById("btnPickOther").click()');
check('信箱遮罩出现', await waitFor('!!document.querySelector("#mailboxOverlay iframe")', 30000));
await sleep(2500);
check('嵌入的是新版信箱', (await ev('document.querySelector("#mailboxOverlay iframe").srcdoc')).includes('packEnvelopeIntoMailbox'));
await sleep(9000);
const hasSanta = await ev('(function(){ var f=document.querySelector("#mailboxOverlay iframe"); try { return !!(f.contentWindow && f.contentWindow.__santa); } catch(e) { return "blocked"; } })()');
console.log('iframe __santa:', hasSanta);
check('信箱已初始化', hasSanta === true);
await shot('S20_smoke_mailbox');
check('信箱随机排布已生效', (await ev('(function(){ var f=document.querySelector("#mailboxOverlay iframe"); try { var p=f.contentWindow.__RACK_LAYOUT__; return Array.isArray(p) && p.length===3 && p.indexOf(0)>=0 && p.indexOf(1)>=0 && p.indexOf(2)>=0; } catch(e) { return false; } })()')) === true);

await ev('document.querySelector("#mailboxOverlay > button").click()');
check('关闭信箱回到首页', await waitFor('!document.getElementById("mailboxOverlay") && document.getElementById("lodge").hidden === false', 20000));
await sleep(2500);
await shot('S20_smoke_home');
check('无页面异常', errs.length === 0);
if (errs.length) console.log('ERRS=' + JSON.stringify(errs.slice(0, 5)));
console.log(FAIL.length ? ('FAILED: ' + FAIL.join(', ')) : 'ALL PASS');
ws.close(); try { child.kill(); } catch (e) {}
process.exit(FAIL.length ? 1 : 0);