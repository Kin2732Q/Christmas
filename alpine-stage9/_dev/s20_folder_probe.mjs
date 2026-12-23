
import { spawn } from 'node:child_process';
import path from 'node:path';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const folder = path.resolve('alpine-stage9');
const srv = spawn(process.execPath, ['lan-server.mjs', '--port', '8796', '--no-open'], { cwd: folder, stdio: ['ignore', 'pipe', 'pipe'] });
let out = '';
srv.stdout.on('data', d => { out += d.toString(); });
let health = false;
for (let i = 0; i < 80 && !health; i++) { try { health = (await fetch('http://127.0.0.1:8796/health')).ok; } catch (e) {} if (!health) await sleep(200); }
const html = await (await fetch('http://127.0.0.1:8796/')).text();
console.log('health:', health, '| served:', html.length, '| lanInject:', html.includes('__LAN_MODE__'), '| noCooldownText:', html.includes('没有冷却'), '| old5sTextGone:', !html.includes('5 秒内只结算') && !html.includes('5 秒内只会结算'), '| stage20name:', (out.match(/游戏文件：([^\n]+)/) || [])[1]);
try { srv.kill(); } catch (e) {}
process.exit(0);
