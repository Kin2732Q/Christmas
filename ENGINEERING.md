# 雪谷圣树 · 群峰之旅 — 工程包（Stage20）

> 最后更新：2026-12-23（二次检验修订：修复取消连接、旧局域网地址回填等小 bug）
> 一个手写 WebGL2 的单文件滑雪游戏（7.03 MB）+ 互联网逐帧联机 + 局域网逐帧联机 + 完整测试脚本。

## 马上玩

| 想做什么 | 怎么做 |
| --- | --- |
| 单机 | 双击 `alpine-stage9/雪谷圣树-群峰之旅-Stage20-星光常驻.html`，选道、模式、天光 →「开始滑降」 |
| 互联网联机（异地朋友） | 双方都打开成品 →「联机模式」→ 昵称 →「局域网服务器」**留空** → 进入大厅 → 把顶部房间码发给朋友，朋友填「房间码」进同一个房间 |
| 局域网联机（同一 Wi-Fi，不联网） | 双击 `alpine-stage9/启动局域网联机.bat`（房主电脑，需 Node.js）→ 把黑色窗口里「同一 Wi-Fi 的朋友打开」的地址发给朋友 → 朋友用浏览器打开 |
| 跨网络但想要局域网级体验 | 双方装 Tailscale / ZeroTier 组虚拟局域网 → 房主开 bat → 朋友打开 `http://100.x.y.z:8787/`，或在自己成品入口的「局域网服务器」填这个地址 |

- 房主第一次运行 bat 时，Windows 防火墙要选「允许访问（专用网络）」；黑窗口保持开着。
- 详细玩家说明：`Stage20-星光常驻说明.md`（同 LAN 文件夹里的 `局域网联机说明.md`）。
- 本轮检验与 bug 修复：`Stage20-QA检验报告.md`。

![`alpine-stage9/_shots/S19_lan_lobby.png`](alpine-stage9/_shots/S19_lan_lobby.png)

## 目录结构

```
雪谷圣树-群峰之旅-工程/
  README.md                      ← 本文件
  Stage20-星光常驻说明.md        ← 玩家/房主使用说明 + 实现说明
  Stage20-QA检验报告.md          ← 2026-12-23 二次检验：问题、修复、回归结果
  alpine-stage9/                 ← 沿用原工程目录名（测试脚本的相对路径依赖它）
    雪谷圣树-群峰之旅-Stage20-星光常驻.html   ← 唯一成品（单文件，可读的 HTML/JS/CSS）
    lan-server.mjs               ← 局域网 WebSocket 服务（Node，无第三方依赖）
    启动局域网联机.bat            ← 房主双击
    局域网联机说明.md / Stage17..20*.md
    santa-mailbox.html           ← 信箱 iframe 的独立源（已 base64 内嵌在成品里）
    supabase/                    ← 云端榜单 SQL + santa-reply Edge Function 源
    _dev/                        ← 当前测试脚本 + 测试说明.md
    _shots/                      ← 关键截图
```

未包含：Stage17~19 的历史单文件成品、`_backup`/`_build*` 等历史构建目录、旧版测试截图。原开发工作区在 `C:\Users\27710\Desktop\淇\alpine-stage9`。

## Stage20 玩法要点

- 6 条赛道 · 3 种天光 · 正午/夕阳/极光等；键盘 `A/D` 立刃、`W` 伏身、`S` 刹车、`空格` 跳跃、`Q/E` 抓板/点杖、`Esc/P` 暂停、`C` 视角；手机左下摇杆 + 右侧按钮。
- 金色光门：**现在每次通过都获得星能充能（+48 精准 / +32 普通）+ 穿门加分 + 星光邮票**。没有 5 秒冷却，没有次数限制，也不会被别的玩家拿走（Stage20 删除了旧联机 5 秒冷却规则；单机原本如此）。
- 联机比赛（最多 4 人）：大厅休息室里走动、衣柜换装、点玩家邀请；房主选图 → 全队 5 秒倒计时 → 实时排名 → 冲线结算。名次奖励：4 人 6000/3000/1000/500，3 人 6000/3600/1225，2 人 4000/1000。
- 雪球/落石碰撞只减速、不消失、不影响别人；玩家之间不碰撞。

## 联机原理

- **互联网模式**：Supabase Realtime Broadcast 做目录/房间/在线名单/邀请/选图/冲线等控制消息；每一帧位置+完整姿态通过 **WebRTC DataChannel** 点对点发送（含发送端时间戳+序号），接收端做 20~240ms 自适应快照插值；对端 P2P 未通时以 20Hz 走 Supabase 中继回退。没有 TURN。
- **局域网模式**：`lan-server.mjs` 用 Node `http` 托管成品并在返回的 HTML 里注入 `__LAN_MODE__`；同端口 WebSocket `/ws` 实现频道 `sub / pres / ready / presence / bcast`。游戏内 `mpLANClient` 与 Realtime 客户端同接口，插入 `mpMakeRT()`；比赛状态改为**每帧走 WebSocket 广播**（`mp-state`），大厅移动每帧发 `mp-pos`。无 WebRTC、无 Supabase；断线自动重连。
- 入口：通过 bat 打开的页面自动是局域网模式；file:// 成品也能在「局域网服务器」填 `IP:端口` 走局域网（已实测）。
- 关键代码入口：`mpEnter / mpConnectDirectory / mpConnectRoom / mpStateTick / mpOnRaceState / mpInterpHist / mpDrawRaceSkiers / mpRTC* / mpLANClient / mpLANEnsureSocket / passGate`。

## 开发与测试

- **无构建步骤**：成品本身是一份自包含的 HTML（内嵌 CSS/JS/WebGL2 + base64 信箱 iframe），改功能直接编辑 `alpine-stage9/雪谷圣树-群峰之旅-Stage20-星光常驻.html`。
- 需要 Node.js 18+、Google Chrome。测试脚本里 CHROME 路径目前写的是 `C:\Program Files\Google\Chrome\Application\chrome.exe`。
- 从本文件所在目录运行（相对路径依赖 `alpine-stage9`）。完整命令见 `alpine-stage9/_dev/测试说明.md`；常用：
  ```powershell
  node alpine-stage9/_dev/stage20_smoke.mjs
  node alpine-stage9/_dev/s20_race_test.mjs
  node alpine-stage9/_dev/s20_lan_test.mjs
  node alpine-stage9/_dev/s20_lan_edge_test.mjs
  node alpine-stage9/_dev/s20_p2p_test.mjs
  ```
- 互联网模式依赖 Supabase 项目（anon key 已嵌在 HTML）。`supabase/` 里有全服榜 SQL 和 santa-reply Edge Function 源；LAN 与单人模式不依赖 Supabase。
- 本轮检验脚本会生成 `_dev/cdp-*` Chrome 用户目录（可删）；截图写到 `_shots/`。

## 本轮（2026-12-23）二次检验结论

全部主链路回归通过（单人/互联网 P2P/回退/局域网/房间码/断重连/4 人/手机/衣柜），无控制台异常。修了 3 个可复现的 bug + 1 个文案错误：

1. 「正在连接…」时点取消没有反应（卡 14 秒）→ 现在取消会中止连接、关弹窗、按钮恢复。
2. 清空「局域网服务器」后旧地址下次仍被回填 → 现在清空并用互联网加入时会忘掉旧地址。
3. 工程目录中 lan-server 自动把同目录的 `santa-mailbox.html` 当首页的问题 → 现在按游戏标记识别 Stage20 HTML。
4. 入口说明「可填右侧…」→「可填下方…」。

复现数据、回归清单、未修边界见 `Stage20-QA检验报告.md`。

## 已知限制

- 互联网模式无 TURN：严格 NAT/公司网可能 P2P 不通 → 自动回退 20Hz 中继 + 插值（能玩，延迟更高，不是严格逐帧）。
- 局域网服务是明文 ws://，没有认证/加密；同一局域网知道地址的人可加入（每房最多 4 人），不要映射到公网。
- LAN 要房主电脑/服务窗口一直开着；Wi-Fi 开了“AP 隔离”会连不上；房主电脑需要 Node。
- 没有互联网时：全服速降榜、刻名/读祝福、信箱等 Supabase 云功能不可用；单人、LAN 联机照常。
- 玩家状态是各端自报（无中心权威）；雪球/落石仍是各端本地物理，不同步。
- 支持 WebGL2 的现代 Chrome/Edge/Firefox/Safari；无 WebGL2 会有提示。
