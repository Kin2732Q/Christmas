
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
  const child = spawn(CHROME, ['--headless=new','--no-sandbox','--allow-file-access-from-files','--remote-debugging-port='+port,'--user-data-dir='+prof,'--no-first-run','--hide-scrollbars','--mute-audio','--window-size=1024,640','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','about:blank'], { stdio: 'ignore' });
  let ver = null;
  for (let i = 0; i < 100 && !ver; i++) { try { ver = await getJson('http://127.0.0.1:'+port+'/json/version'); } catch (e) {} if (!ver) await sleep(300); }
  if (!ver) throw new Error('no browser ' + name);
  const list = await getJson('http://127.0.0.1:'+port+'/json/list');
  const t = list.find(x => x.type === 'page');
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const page = { ws, id: 0, pend: new Map(), logs: [], child, port };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && page.pend.has(m.id)) { const p = page.pend.get(m.id); page.pend.delete(m.id); if (m.error) p.reject(new Error(JSON.stringify(m.error))); else p.resolve(m.result); return; }
    if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; page.logs.push('EXC: ' + String((d.exception && d.exception.description) || d.text).slice(0, 500)); }
    if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) page.logs.push('C(' + m.params.type + '): ' + m.params.args.map(a => a.value !== undefined ? a.value : (a.description || '')).join(' ').slice(0, 240));
  };
  page.send = (method, params) => { const i = ++page.id; return new Promise((resolve, reject) => { page.pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params: params || {} })); setTimeout(() => reject(new Error('timeout ' + method)), 90000); }); };
  page.ev = async (expr) => { const r = await page.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) return 'ERR ' + String((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text).slice(0, 400); return r.result.value; };
  page.wait = async (expr, ms, label) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await page.ev(expr); if (v === true) return true; await sleep(400); } console.log('TIMEOUT ' + label + ': ' + expr.slice(0, 100)); return false; };
  page.shot = async (nm) => { const r = await page.send('Page.captureScreenshot', { format: 'png' }); await fs.promises.writeFile(path.join(SHOTS, nm), Buffer.from(r.data, 'base64')); };
  await page.send('Page.enable'); await page.send('Runtime.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 640, deviceScaleFactor: 1, mobile: false });
  await page.send('Page.navigate', { url });
  await page.wait('window.__RACE_READY__ === true', 60000, 'ready');
  return page;
}
const A = await launch(9986, 'cdp-race18A');
const B = await launch(9987, 'cdp-race18B');
async function enter(p, name) {
  await p.ev('document.getElementById("mpOpen").click()');
  await sleep(250);
  await p.ev('document.getElementById("mpName").value = "' + name + '"; document.getElementById("mpJoin").click()');
  await p.wait('window.__MP__.state.phase === "lobby"', 30000, 'lobby ' + name);
  await sleep(1200);
}
await enter(A, '赛手A');
await enter(B, '赛手B');
console.log('rooms:', await A.ev('window.__MP__.state.room'), await B.ev('window.__MP__.state.room'));
await A.wait('window.__MP__.state.roster.length === 2', 25000, 'A roster 2');
await B.wait('window.__MP__.state.roster.length === 2', 25000, 'B roster 2');
await sleep(300);
const pidA = await A.ev('window.__MP__.state.pid'), pidB = await B.ev('window.__MP__.state.pid');
console.log('roster A:', await A.ev('window.__MP__.state.roster.map(r=>r.name).join(",")'), 'B:', await B.ev('window.__MP__.state.roster.map(r=>r.name).join(",")'));
// invite
await A.ev('window.__MP__.clickPlayer("' + pidB + '")');
await sleep(300);
await A.ev('document.getElementById("mpConfirmYes").click()');
await B.wait('!document.getElementById("mpInvite").classList.contains("mp-hidden")', 10000, 'B invite modal');
console.log('invite text B:', await B.ev('document.getElementById("mpInviteText").textContent'));
await B.ev('document.getElementById("mpInviteYes").click()');
await A.wait('window.__MP__.state.startEnabled === true', 15000, 'A start enabled');
await sleep(400);
console.log('A start enabled:', await A.ev('window.__MP__.state.startEnabled'), 'A cls:', await A.ev('window.__MP__.state.startClass'), 'B display:', await B.ev('window.__MP__.state.startDisplay'));
await A.shot('S17_race_lobby2.png');
// start + map
await A.wait('window.__MP__.state.startEnabled === true', 8000, 'A start still enabled');
await A.ev('document.getElementById("mpStart").click()');
await A.wait('!document.getElementById("mpMap").classList.contains("mp-hidden")', 5000, 'map open');
await sleep(300);
await A.ev('document.querySelector("#mpMapGrid .mp-map-btn").click()');
await sleep(1200);
await A.shot('S17_countdown.png');
await A.wait('window.__MP__.state.phase === "race"', 30000, 'race A');
await B.wait('window.__MP__.state.phase === "race"', 30000, 'race B');
console.log('race started, phases:', await A.ev('window.__MP__.state.phase'), await B.ev('window.__MP__.state.phase'), 'rankVisible:', await A.ev('window.__MP__.state.rankVisible'));
await sleep(600);
await A.shot('S17_race_start.png');
console.log('rank rows:', await A.ev('document.querySelectorAll("#mpRankList .mp-rank-row").length'));
// ---- obstacle persistence (snowball) ----
const spd0 = await A.ev('Math.hypot(window.__MB__.skier.vx, window.__MB__.skier.vz)');
await A.ev('(function(){ var s = window.__MB__.skier; window.__RACE__.spawnBallAt(s.x, s.z); return 1; })()');
await sleep(1000);
console.log('snowball persists:', await A.ev('JSON.stringify({info: window.__RACE__.ballInfo(), speed: Math.hypot(window.__MB__.skier.vx, window.__MB__.skier.vz)})'), 'speed0', spd0);

// ---- gate star bonus: always granted, no 5s cooldown ----
const gA1 = await A.ev('JSON.stringify(window.__MP__.debugPassGate(0))');
console.log('A gate0 first:', gA1);
await sleep(400);
const gB1 = await B.ev('JSON.stringify(window.__MP__.debugPassGate(0))');
console.log('B gate0 right after A (expect energy gain too):', gB1);
await sleep(300);
const gA2 = await A.ev('JSON.stringify(window.__MP__.debugPassGate(1))');
console.log('A gate1:', gA2);
const gB2 = await B.ev('JSON.stringify(window.__MP__.debugPassGate(1))');
console.log('B gate1:', gB2);
console.log('feed A after gate:', await A.ev('document.getElementById("actionFeed").textContent'), '| feed B:', await B.ev('document.getElementById("actionFeed").textContent'));
console.log('gateAt maps (should stay empty):', await A.ev('JSON.stringify(window.__MP__.state.race.gateAt)'), await B.ev('JSON.stringify(window.__MP__.state.race.gateAt)'));
// ---- ranking order ----
await B.ev('window.__MB__.skier.z = -60; window.__MP__.teleport(window.__MB__.skier.x, -60)');
await A.ev('window.__MP__.teleport(window.__MB__.skier.x, -20)');
await sleep(1500);
console.log('order after B ahead:', await A.ev('JSON.stringify(window.__MP__.state.race.order.map(r=>r.name+":"+(r.finished?"F":"")+Math.round(r.z)))'));
console.log('rank rows text A:', await A.ev('JSON.stringify(Array.from(document.querySelectorAll("#mpRankList .mp-rank-row")).map(e=>e.textContent))'));
await A.ev('window.__MP__.teleport(window.__MB__.skier.x, -120)');
await sleep(1500);
console.log('order after A ahead:', await A.ev('JSON.stringify(window.__MP__.state.race.order.map(r=>r.name+":"+(r.finished?"F":"")+Math.round(r.z)))'));
// ---- remote skier visual ----
await B.ev('var s = window.__MB__.skier; var a = {x: s.x, z: s.z}; window.__MP__.race.visuals.clear(); s.x = 0; s.z = window.__MB__.skier.z;');
const az = await A.ev('window.__MB__.skier.z');
await B.ev('window.__MP__.teleport(' + (await A.ev('window.__MB__.skier.x')) + ' + 2.4, ' + az + ' + 0.8)');
await sleep(1500);
await A.shot('S17_race_remote.png');
await A.ev('window.__MP__.teleport(window.__MB__.skier.x, -140)');
await sleep(900);
// ---- finish: A first ----
const bonusF = await A.ev('JSON.stringify({t2: window.__MP__.bonusFor(2,1), t3: [window.__MP__.bonusFor(3,1),window.__MP__.bonusFor(3,2),window.__MP__.bonusFor(3,3)], t4: [window.__MP__.bonusFor(4,1),window.__MP__.bonusFor(4,2),window.__MP__.bonusFor(4,3),window.__MP__.bonusFor(4,4)]})');
console.log('bonus table:', bonusF);
const finInfo = JSON.parse(await A.ev('JSON.stringify({x: window.__MB__.FINISH_PROPS.x, z: window.__MB__.FINISH_PROPS.z})'));
const scoreBeforeA = await A.ev('window.__MB__.skier.trickScore');
await A.ev('window.__MP__.teleport(' + finInfo.x + ', ' + (finInfo.z - 1.5) + ')');
await A.wait('window.__MP__.state.phase === "result"', 15000, 'A finish');
console.log('A finish state, finishes:', await A.ev('JSON.stringify(window.__MP__.state.race.finishes)'));
const scoreAfterCrossA = await A.ev('window.__MB__.skier.trickScore');
await A.wait('!document.getElementById("finishBanner").classList.contains("hidden")', 40000, 'A banner');
await sleep(500);
console.log('A card:', await A.ev('JSON.stringify({block: (document.querySelector(".mp-result-block")||{}).textContent, title: document.getElementById("finishTitle").textContent, score: document.getElementById("fScore").textContent, scoreNow: window.__MB__.skier.trickScore, replay: document.getElementById("btnReplay").textContent, hiddenPick: document.getElementById("btnPickOther").style.display})'));
await A.shot('S17_finish_rank1.png');
// B finish second
await B.ev('window.__MP__.teleport(' + finInfo.x + ', ' + (finInfo.z - 1.5) + ')');
await B.wait('window.__MP__.state.phase === "result"', 15000, 'B finish');
await B.wait('!document.getElementById("finishBanner").classList.contains("hidden")', 40000, 'B banner');
await sleep(500);
console.log('B card:', await B.ev('JSON.stringify({block: (document.querySelector(".mp-result-block")||{}).textContent, title: document.getElementById("finishTitle").textContent, score: document.getElementById("fScore").textContent, scoreNow: window.__MB__.skier.trickScore, replay: document.getElementById("btnReplay").textContent})'));
console.log('A now finishes:', await A.ev('JSON.stringify(window.__MP__.state.race.finishes)'));
await B.shot('S17_finish_rank2.png');
await sleep(600);
console.log('A list after B finish:', await A.ev('(document.querySelector(".mp-res-list")||{}).textContent'));
// return to lobby
await A.ev('document.getElementById("btnReplay").click()');
await sleep(1200);
console.log('A back lobby:', await A.ev('JSON.stringify({phase: window.__MP__.state.phase, rosterVisible: window.__MP__.state.mpRosterVisible, lounge: window.__MP__.lounge.active, startEnabled: window.__MP__.state.startEnabled})'));
await A.shot('S17_back_lobby.png');
await B.ev('document.getElementById("btnReplay").click()');
await sleep(1200);
console.log('B back lobby:', await B.ev('JSON.stringify({phase: window.__MP__.state.phase, rosterVisible: window.__MP__.state.mpRosterVisible, lounge: window.__MP__.lounge.active})'));

// ---- second race: 4-seat table integration (inject two fake finishers) ----
await A.wait('window.__MP__.state.startEnabled === true', 10000, 'A enabled again');
await A.ev('document.getElementById("mpStart").click()');
await A.wait('!document.getElementById("mpMap").classList.contains("mp-hidden")', 5000, 'map2');
await sleep(300);
await A.ev('document.querySelector("#mpMapGrid .mp-map-btn").click()');
await A.wait('window.__MP__.state.phase === "race"', 30000, 'race2 A');
await B.wait('window.__MP__.state.phase === "race"', 30000, 'race2 B');
await sleep(800);
await A.ev('(function(){ var r = window.__MP__.race; r.players.push({pid:"fake1",name:"路人甲",outfit:0},{pid:"fake2",name:"路人乙",outfit:0}); r.seats = 4; r.finishes["fake1"] = {pid:"fake1",name:"路人甲",time:0.01}; r.finishes["fake2"] = {pid:"fake2",name:"路人乙",time:0.02}; return r.seats; })()');
await A.ev('window.__MP__.teleport(' + finInfo.x + ', ' + (finInfo.z - 1.5) + ')');
await A.wait('window.__MP__.state.phase === "result"', 15000, 'A finish2');
await A.wait('!document.getElementById("finishBanner").classList.contains("hidden")', 40000, 'A banner2');
await sleep(400);
console.log('A 4-seat card:', await A.ev('JSON.stringify({block: (document.querySelector(".mp-result-block")||{}).textContent, score: document.getElementById("fScore").textContent, scoreNow: window.__MB__.skier.trickScore})'));
await A.shot('S17_finish_rank3of4.png');
await B.ev('window.__MP__.teleport(' + finInfo.x + ', ' + (finInfo.z - 1.5) + ')');
await B.wait('window.__MP__.state.phase === "result"', 15000, 'B finish2');
await B.wait('!document.getElementById("finishBanner").classList.contains("hidden")', 40000, 'B banner2');
await sleep(400);
console.log('B 4-seat card:', await B.ev('JSON.stringify({block: (document.querySelector(".mp-result-block")||{}).textContent, score: document.getElementById("fScore").textContent})'));

console.log('LOGS A:', JSON.stringify(A.logs.filter(l => !l.includes('ReadPixels')).slice(0, 8)));
console.log('LOGS B:', JSON.stringify(B.logs.filter(l => !l.includes('ReadPixels')).slice(0, 8)));
try { A.child.kill(); } catch (e) {}
try { B.child.kill(); } catch (e) {}
process.exit(0);
