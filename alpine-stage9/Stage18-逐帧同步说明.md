# Stage18 · 逐帧实时同步（P2P）

成品：`雪谷圣树-群峰之旅-Stage18-逐帧同步.html`（桌面与 `alpine-stage9/` 各一份，单文件，玩法同 Stage17 + 逐帧同步）

## 为什么改
Stage17 的玩家状态走 Supabase Realtime Broadcast，约 90ms 发一次。实测（浏览器与 Node 两种方式）发现 Realtime 的 Broadcast 会把消息**成批下发**：60Hz 发送时，到达间隔中位数 0ms、p95 约 150–290ms、最大 300–480ms，并伴随约 5%~25% 的丢包。靠它做“逐帧”只会看到一顿一顿的远端角色。

Stage18 改成：**每一帧通过 WebRTC DataChannel 点对点发送完整姿态**，Supabase Realtime 只负责信令、控制消息和 P2P 失败时的回退。

## 每帧同步的内容
- 比赛（约每一帧一条，约 300 字节 JSON）：
  `pid, sq(递增序号), pt(发送端时间戳), x, y, z, yaw` 以及完整姿态：
  `ed 立刃, tk 伏身, gr 着地, cr 摔倒计时, air 腾空, gb 抓板, jc 蓄力, ap 空中俯仰, sus 悬挂, sp 板头俯仰, pp 点杖计时, pps 点杖侧, gt 抓板类型, ch 板刃抖动, sr/sf 板身滚转/弯曲, sl 侧滑, bk 刹车, ly/ry 左右板高度`。
- 大厅移动（移动时每一帧一条）：`x, z, yaw, mv` + 序号/时间戳；静止时约 320ms 一条保持。
- 名次/结算仍用最新状态；光门占点、完赛、邀请、选图等可靠事件仍走原 Realtime 通道。

## 传输与连接
- 进大厅后，对房间内每个其他玩家建立一条 **WebRTC DataChannel** 网状连接（最多 4 人 = 每人 3 条）。
- 信令（offer/answer/ICE）通过房间的 Supabase Realtime 频道交换；STUN 使用 Google 与 Cloudflare 的公共服务器；**没有 TURN 中继**。
- 为避免同时发 offer，**pid 较小的一方发起**；连不上时每 4 秒重试；DataChannel 断开后 1.5 秒自动重建。
- DataChannel 使用 `ordered:false, maxRetransmits:0`（不可靠、无序）：丢一帧不会排队卡住后续帧；接收端按 `sq` 丢弃旧包/重复包。
- 任一同场玩家还没有 P2P 连接时，发送端同时用 Realtime 以 20Hz 广播同一包（同一 `sq`，连上后自动停止中继；接收端去重）。所以 P2P 握手慢或失败时游戏仍能继续，不会卡死。

## 接收端渲染（快照插值）
- 每个远端保留最近 32 个带**发送端时间戳**的快照；渲染时取 `目标时间 = 最新快照.pt − 延迟`，在前后两个快照之间插值（位置/角度/姿态线性，角度走最短路，gr/pps/gt/bk 等离散量取较近者）。
- 延迟按该对端到达间隔动态估算：`20~240ms`（同机 P2P 实测约 35~50ms，恰好 1~3 帧缓冲），既保持“每帧更新”，又吸收网络抖动；P2P 不通走中继时会自动增大缓冲，避免一顿一顿。
- 大厅远端同样用快照插值（指针/摇杆移动每帧可见）。
- 大厅顶部状态芯片会显示：`已连接 · P2P 逐帧 n/m` 或 `已连接 · 中继回退 n/m`。

## 实测结果（无头 Chrome + SwiftShader，帧率很低，所以测试的“每帧”约几帧/秒；真机按屏幕刷新率 60/120/144 帧）
- 双进程：大厅内 P2P 建立成功（`initiator`/应答两端都 connected，状态芯片显示“P2P 逐帧 1/1”）。
- 比赛：`allP2P=true` 时 2 秒内 `stateSent = p2pSent = 3`、`relaySent = 0`；对方 `p2pRecv` 对等。收到的包包含全部姿态字段（`sp/sr/sf/ly/ry/...`）。
- 位置：A 传送到 z=-25.55 时，B 端最新状态 z=-25.0（约 1~3 帧插值延迟），持续跟随。
- 回退：调用 `window.__MP__.debugBreakP2P()` 断掉 P2P 后，A 的 `relaySent` 增长、B 的 `relayRecv` 增长，位置仍同步（`debugRestoreP2P()` 后自动恢复 P2P）。
- 4 客户端（同浏览器 4 标签）：每人 3 条 P2P 全部 connected，约 2.6 秒完成组网。
- 回归（全部通过、无控制台异常）：`s18_race_test.mjs`（冷却5秒/光门分/雪球不消失/实时排名/结算名次2人+4人注入奖励/返回大厅）、`s18_flow4_test.mjs`（4人自动同房/邀请/组队/选图/倒计时）、`s18_lobby_ux_test.mjs`（衣柜/点击玩家/点衣柜/点地移动/换装）、`s18_mobile_test.mjs`（竖横屏、触控）、`s18_single_regression_test.mjs`、`stage18_smoke.mjs`（单人+信箱+全服榜）、`s18_mesh_test.mjs`、`s18_p2p_test.mjs`。

## 边界
- **没有 TURN 服务器**：部分严格/对称 NAT 网络下 UDP 打洞会失败，此时会自动退回 Realtime 20Hz 中继 + 插值（能玩、仍同步，但延迟比 P2P 高约 100~300ms，且不是严格逐帧）。同局域网、普通家庭网络多数可直接 P2P。
- 仍是各端自报状态（没有中心权威、无防作弊）；P2P 仅作用于状态同步，不改变这一模型。
- 雪球/落石仍是各端本地物理（不同步，碰撞不消失、只减速自己）——与 Stage17 相同。
- 接受端刻意保留约 1~3 帧插值缓冲以避免网络抖动；如果完全不要缓冲会更容易看到抖动；需要“零缓冲直接应用最新包”可调小 `mpDelayFor()` 的下限。
- 依赖 WebRTC；浏览器不支持时会自动走 Realtime 回退。

## 文件
- 成品：`雪谷圣树-群峰之旅-Stage18-逐帧同步.html`（桌面同名副本）
- 相关函数：`mpRTCSyncPeers / mpRTCOffer / mpRTCHandleOffer / mpRTCHandleAnswer / mpRTCHandleIce / mpRTCOnData / mpPeerSend / mpRTCCloseAll`（连接）；`mpStatePacket / mpStateTick / mpOnRaceState / mpOnLobbyPos`（每帧收发）；`mpDelayFor / mpInterpHist / mpDrawRaceSkiers / mpDrawSkierState`（插值与姿态还原）；`mpUpdateNetChip`（状态芯片）。
- 调试：`window.__MP__.state.peerList`、`window.__MP__.state.net`、`window.__MP__.peersMap`、`debugBreakP2P()`、`debugRestoreP2P()`。
- 测试脚本：`alpine-stage9/_dev/s18_p2p_test.mjs`、`s18_mesh_test.mjs`、`s18_race_test.mjs`、`s18_flow4_test.mjs`、`s18_lobby_ux_test.mjs`、`s18_mobile_test.mjs`、`s18_single_regression_test.mjs`、`stage18_smoke.mjs`。
