# deploy-verify · 部署与验收事实

## 部署形态
- 当前 `vercel.json` 用 Vite 构建前台；`/api/*` rewrite 到 Fly `mvstudiopro.fly.dev`。
- Fly：**单机双核** performance-2x，/data 独占卷。禁 `fly scale count 2`（卷分裂）；禁密集 `fly ssh console`（压垮健康检查）。`fly.toml [env]` 会被同名 secret 静默接管。
- DB = Neon Postgres（拍板保留，勿再提迁移）。后端部署与正式前台是两条验证通道，须分别核对；Vercel Preview 或评论检查成功不等于后端编译、正式前台或用户全链通过。

## 构建堆内存（2026-12-01）
- Docker 构建阶段的 `pnpm build`（= `tsc`）在 main 05b2717 实测 Memory used 4,216,505K（7,075 个文件、81.3 万行）。原上限 `--max-old-space-size=4096` 在 #1821 合并后堆内存用尽，Fly Deploy 46646570730 在「Build image once into runner Docker」失败，正式机未换版。
- 构建上限改为 6144；仓库为公开仓库，`ubuntu-latest` 构建机内存 16 GB。代码量继续增长时先看 `tsc --extendedDiagnostics` 的 Memory used。

## 合并与部署前检查

2026-09-12 用户最新明确授权审查 PR #1451/#1452，发现问题直接修正并合并；包含为合并修正所需的原分支提交推送。此授权仅限两张现有 PR，不包含新增付费生成、恢复扣退验收或额外删除。每次合并紧邻执行以下检查；上一张的自动部署结束后才合并下一张。
1. `gh run list --branch main` 无 in_progress Fly Deploy。
2. 同时核对真实任务列表的 queued/running 与相关日志；不能仅凭日志没有输出判空闲。单机换版存在中断风险，恢复与退款按具体任务链分别验证，不笼统声称全站无退款。
3. 存在在途学习、运行中生成或冲突部署时不执行合并/部署；状态无法确认也不执行，不取消用户任务腾窗口。

## 合并前问探针（2026-11-09）
- 每张 PR 合并前先问用户「要不要跑隔离探针」，拿到跑/不跑的明确答复才能合并；规则正文见 `.cursor/rules/ship-always.mdc` 第四节。
- 问法模板：「PR #N（改了什么，一句话）。建议：跑/不跑（理由一句）。要跑探针吗？」

## 部署间隔（2026-11-08）
- 相邻两次触发部署（合并 main / 直推 main / rerun Fly Deploy / Vercel Redeploy / 手动 fly deploy）至少隔 30 分钟，从上一次触发时刻起算。规则正文见 `.cursor/rules/ship-always.mdc` 第四节。
- 核对命令：`gh api repos/<r>/commits/main --jq .commit.committer.date`；`gh api "repos/<r>/actions/runs?branch=main&per_page=1" --jq '.workflow_runs[0].created_at'`；`gh api "repos/<r>/deployments?environment=Production&per_page=1" --jq '.[0].created_at'`。
- 事实：Fly Deploy 工作流按并发组运行，1 分钟内两次合并会取消前一次；Vercel 自动部署对每次分支推送都建 Preview（含 probe-transfer 孤儿分支），当日可达 100+。

## 验证口径
- `pnpm check > file 2>&1; echo $?` —— 管道会吞退出码（`| tail` 假绿实锤 #1173）；grep 无命中会毒 pipefail。
- 没跑验证只能说「已实现，未验证」；本地绿不冒充线上验收；疑点未闭环禁止肯定陈述（work-rules 3/23）。
- 浏览器使用用户指定的原窗口/标签页；每次写操作前读取最新状态。超时后停止写操作、做有界只读确认，不猜目标，不以重启或替代窗口规避。
- 历史验收曾观察到 Vercel challenge；本轮不把它外推成所有 HTTP 请求恒为403。按具体入口回执判定，已鉴权只读API可作证据；付费/删除仍需明确授权。不得为了验收降低防火墙保护。

## Fly one-shot 脚本模式
脚本 → base64 → `fly ssh console -C "sh -c 'echo $B64 | base64 -d > /tmp/x.mts && cd /app && npx tsx /tmp/x.mts'"`。base64 仅作脚本传输（见 channels.md 铁律），用即说明。

## 历史记录：PR1328 隔离调优例外范围（2026-08-31，不构成本轮授权）

用户授权的调优仅在无业务services的隔离机2870151a097278执行，正式机d892541f602228不得跟随换版。build-only/push镜像后，以已推PR提交和1028源码证明验明身份，再运行同源生产CLI；凭证留Fly。前轮v24退出0但原帧质量失败，不等于可合并。当时首发0.65、旧版后两档0.65/0.6候选仍须实测；1.0候选取消未运行。每轮至多三次尝试，保存全部原稿/用量及失败原因，质量不合格时继续证据驱动调优，不以测试轮次结束代替用户要求达标。
