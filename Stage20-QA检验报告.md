# Stage20 · 二次检验报告（2026-12-23）

结论：**单人 / 互联网联机（WebRTC P2P + 中继回退）/ 局域网联机（WebSocket 中继）全部主链路回归通过，无控制台异常**；本轮找到并修掉 3 个可复现 bug + 1 处文案错误。

## 本轮修了什么

### 1. 「正在连接…」时点「取消」没反应（卡到 14 秒超时）
- 原因：`mpCloseEntry()` 在 `MP.phase === 'connecting'` 时直接 return，取消按钮与弹窗都没有反应。
- 修复：connecting 时点取消 → 调 `mpAbortConnect('已取消联机，可重新加入。')` → 关闭入口弹窗、按钮恢复可用；14 秒超时回调因 connId 变化自动失效。
- 验证脚本：`alpine-stage9/_dev/s20_cancel_probe.mjs`（测试用不可达的 127.0.0.1:65533 制造 connecting 状态）
  - 修复前：取消 点击 700ms 后仍是 `phase: "connecting"`，弹窗未关、进入按钮禁用。
  - 修复后：`phase: "idle"`、`hidden: true`、`joinDisabled: false`。
- 位置：HTML 内 `function mpCloseEntry()`。

### 2. 清空「局域网服务器」后，下次又自动填回旧地址
- 原因：手动填过的局域网地址存进 `localStorage['alpine_lan_url_v1']`；`mpOpenEntry()` 每次打开入口都会回填。用户清空输入想改用互联网后，下次打开又被填回旧地址，容易再连向已停掉/不见的局域网服务。
- 修复：在 `mpEnter()` 中，互联网模式入口（局域网地址为空）提交时执行 `localStorage.removeItem('alpine_lan_url_v1')`；填了地址的仍会记住。
- 验证脚本：`alpine-stage9/_dev/s20_stale_lanaddr_test.mjs`
  - 用 file:// 打开成品 → 局域网服务器填 127.0.0.1:8800 → 成功进局域网大厅 → 退出；
  - 重新打开入口：输入框预填旧地址（符合预期）；清空并点进入（走互联网）后 `localStorage` 该项为 `null`，phase 进入 connecting；
  - 点取消立即回到 idle；再打开入口，输入框为空。

### 3. 文案错误
- 联机入口说明里「可填**右侧**房主的局域网服务器地址」→「可填**下方**…」（输入框实际在下方）。

### 4. 工程目录里 `lan-server.mjs` 自动选错首页（把 santa-mailbox.html 当游戏）
- 现象：工程包在 `alpine-stage9/` 里同时放了成品 HTML 和 `santa-mailbox.html`（信箱独立源）。`findGameHtml()` 原来取目录里第一个 `.html`，从工程根运行 bat 时服务返回了 2,360,399 字节的「信箱」页，页面没有游戏、也没有 `__LAN_MODE__`。
- 修复：`findGameHtml()` 改为只认雪谷游戏页（包含 `id="glCanvas"` 且 `id="mpOpen"` 的 HTML；文件名含「雪谷圣树 / 群峰之旅 / Stage」优先），找不到才退回原逻辑。
- 验证：修好后从工程根运行 `s20_folder_probe.mjs` → 服务返回 7,368,339 字节的 Stage20 成品、`lanInject: true`、`noCooldownText: true`；此前返回 2,360,399 字节的 mailbox，`noCooldownText: false`。

## 回归清单（全部通过，控制台无异常）

| 脚本 | 覆盖 | 结果 |
| --- | --- | --- |
| `_dev/stage20_smoke.mjs` | 加载、开跑、结算卡、全服榜、信箱、返回首页 | ALL PASS |
| `_dev/s20_race_test.mjs` | 双进程互联网联机：邀请→开赛、实时排名、光门常驻星光、雪球不消失、完赛、名次奖励、4 人注入、返回大厅 | 通过；A/B 先后穿 0 号门各 +48 星能；1 号门后各 96；gateAt 空；feed 无「冷却」；卡分 5080 / 2080；4 人注入第 3 名 +1000 |
| `_dev/s20_lan_test.mjs` | 局域网服务启动、双浏览器自动匹配、大厅移动逐帧、邀请→组队→选图→开赛、逐帧状态/位置同步 | 通过；芯片「局域网 · 逐帧 2/4」；2 秒采样 stateSent=relaySent、对方 relayRecv 对等（本机低帧率时 3~4 帧）；B 端位置跟随（A -25.55 → B -25.0，插值约 1~3 帧） |
| `_dev/s20_lan_edge_test.mjs` | 房间码加入、房主停服→「局域网 · 重连中…」→重启恢复、退出后名单清理、再进入自动匹配回原房间 | 通过；重连后双方 roster 恢复 2 人、芯片回「局域网 · 逐帧 2/4」；A 退出后 B 名单剩 1；重进恢复 2 |
| `_dev/s20_p2p_test.mjs` | 互联网 P2P 逐帧、断 P2P 回退中继、恢复 P2P | 通过；allP2P=true；2s deltas A: sent4/p2p4/relay0；断 P2P 后 relaySent 3、对方 relayRecv 4；restore 后重连 |
| `_dev/s20_mesh_test.mjs` | 同浏览器 4 标签，4 人网状 P2P | 每页 3 个 peer 全部 connected；无异常 |
| `_dev/s20_lobby_ux_test.mjs` | 大厅衣柜、点名牌、点角色、点地移动、换装 | 通过 |
| `_dev/s20_flow4_test.mjs` | 4 人房间自动同房、逐一邀请入队、选图、倒计时 | 通过（4 页倒计时 phase=countdown, n=4） |
| `_dev/s20_mobile_test.mjs` | 390×844 竖屏 + 横屏触控、点地/衣柜 | 通过 |
| `_dev/s20_single_regression_test.mjs` | 单机进入/暂停/结算，无联机 UI 混入 | 通过 |
| `_dev/s20_entry_test.mjs` | 入口弹窗尺寸/字段（新增 LAN 字段后 1280×800 下 596.97px 高，不溢出） | 通过 |
| `_dev/lan_server_probe.mjs` | HTTP 服务 + WebSocket sub/pres/presence/bcast/离场 | 通过 |
| `_dev/s20_folder_probe.mjs` | 服务目录自动识别 Stage20 HTML（跳过同目录的 santa-mailbox.html），注入 __LAN_MODE__，含新规则文字 | 通过：served 7,368,339 字节 / 名字为 Stage20 |

说明：
- 测试环境：Windows / Node v26 / Chrome 159 headless（SwiftShader 软件渲染）。无头低帧率，所以“每帧同步”计数是 2 秒内 3~4 帧；真机按屏幕刷新率。测试脚本顶部 CHROME 路径为 `C:\Program Files\Google\Chrome\Application\chrome.exe`，换机器要改。
- 测试脚本 `s20_lan_test.mjs` 里原本还会启动第 3 个 Chrome 做 file:// 手动 LAN 地址加入；该测试机同时跑 3 个 SwiftShader 实例时第 3 个 30 秒内起不来（环境资源问题，界面/逻辑无报错）。已把这段拆出，由单浏览器的 `s20_stale_lanaddr_test.mjs` 完整覆盖（file:// 手动 LAN 地址能进大厅，芯片「局域网 · 逐帧 1/4」）。
- 未修/已知边界：互联网模式无 TURN（严格 NAT 会退化为 20Hz 中继）；LAN 是明文 ws:// 无认证；LAN 要房主电脑/服务窗口保持开着；AP 隔离会让局域网互访失败；单人/LAN 无互联网时云端功能（全服榜、刻名、信箱）不可用；雪球/落石仍是本地物理。
