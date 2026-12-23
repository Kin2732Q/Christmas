# Stage15 · 云榜与星光（交付说明）

> 2026-12-20　｜　输入：`../雪谷圣树-群峰之旅-Stage14.html`（6.88 MB）
> 输出：`../雪谷圣树-群峰之旅-Stage15-CloudRank.html`（6.89 MB）

## 1. 本次做了什么

| 改动 | 说明 |
| --- | --- |
| 彩球星光秒同步 | `enterTreeView()` 末尾追加 `ORNAMENTS.load()`，每次进入赏树都拉全服最新星星数；原子递增走 `rpc/inc_ornament_star`，没建 RPC 时兜底 `PATCH` |
| 全服速降榜 `LEADERBOARD` | 注入在 `showFinishBanner()` 之前；真实完赛时显示 Top 10、当前排名徽章、昵称输入 + 上传 |
| 结算卡样式 | `.finish-card` 改成 `max-width:480px; max-height:90vh; overflow-y:auto`，新增 `.route-lb / .lb-row` 等样式 |
| 榜单容器 | `#finishBanner` 里 `#raceExtra` 后加 `<div id="routeLeaderboard" class="route-lb" style="display:none">` |
| 跃迁不污染榜单 | `warpedToFinish` 分支里 `LEADERBOARD.hide()`，跃迁直达不会上传 00:00 成绩 |
| 防重复上传 | 同一局重复打开结算卡（查看圣诞树→返回结算）不会二次提交，靠 `autoSubmittedKey` 记录 |

## 2. 交付文件

| 文件 | 说明 |
| --- | --- |
| `雪谷圣树-群峰之旅-Stage15-CloudRank.html`（桌面） | 成品，双击即玩 |
| `supabase/cloudrank.sql` | 需在 Supabase SQL Editor 执行（星星列 + RPC + route_scores + RLS） |
| `_dev/cloudrank_module.js` | LEADERBOARD 模块源码（注入用） |
| `_dev/cloudrank_patch.mjs` | 补丁脚本：Stage14 → Stage15 |
| `_dev/verify_cloudrank.mjs` | 验证：信箱完整性 + `node --check` + 关键注入点 |
| `_dev/cloudrank_smoke.mjs` | 无头冒烟：真实完赛出榜、极光跃迁隐藏榜单 |
| `_dev/cloudrank_mock.mjs` | 用 mock fetch 测榜单渲染/上传/XSS 转义/防重复上传 |

## 3. 数据库（已执行，2026-12-20 完成）

Supabase 实测状态：

| 检查 | 结果 |
| --- | --- |
| `ornaments.stars` 列 | 已存在（默认 0） |
| `inc_ornament_star` RPC | 已生效（测试 slot=999 返回 0） |
| `route_scores` 表 | 已创建 |
| anon 权限 | 读 200；插入可通过（违规测试返回 check 违反而非 401） |
| 榜单同款查询 | 200，空表 |

> 需要额外跑过一小段授权（已合并进 `cloudrank.sql`）：
> `grant select, insert on public.route_scores to anon` 与 `grant usage, select on sequence public.route_scores_id_seq to anon`。

## 4. 验证结果

```text
verify_cloudrank.mjs:
  信箱 base64 一致 (3,124,688 chars)   true
  主脚本 node --check                   PASS
  10 个注入点检查                       全部 ✓

cloudrank_smoke.mjs: ALL PASS (9 项)
  页面就绪 / 结算卡出现 / 榜单容器显示 / 榜单含标题 / route_scores 探测 HTTP 404（待建表）
  跃迁后进入赏树视图 / 跃迁后榜单隐藏 / 跃迁后不弹结算卡 / 无页面异常

cloudrank_mock.mjs: ALL PASS (9 项)
  榜单渲染 3 行 / 排名徽章第 2 名 / XSS 名称被转义 / 上传后已同步 / 上传体字段正确
  自己那行高亮 / 再次打开不重复上传 / 再次打开仍有同步状态 / 无页面异常
```

## 5. 行为说明

- 真实完赛：结算卡出现 → 显示全服榜（有 `savedName` 自动上传，否则出现输入框和「上传成绩」）。
- 极光跃迁直达：进入赏树视图，不弹结算卡、不显示榜单、不上传成绩。
- 昵称保存在 `localStorage['alpine_player_name_v1']`（最多 12 字）。
- 榜单行显示：名次 / 昵称 / 用时 / 技巧分 / 奖牌，自己的成绩高亮。

## 6. 重新生成命令

```bash
node alpine-stage9/_dev/cloudrank_patch.mjs      # Stage14 → Stage15
node alpine-stage9/_dev/verify_cloudrank.mjs     # 语法 + 完整性
node alpine-stage9/_dev/cloudrank_smoke.mjs      # 真实完赛 + 跃迁
node alpine-stage9/_dev/cloudrank_mock.mjs       # 榜单逻辑 mock 测试
```

（需要 Node 和本机 Chrome；脚本里的 `CHROME` 路径按需修改。）
