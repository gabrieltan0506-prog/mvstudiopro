# 八字规则表上传探针

规则表数据不进仓库，只放私有存储（默认桶 `bazi-rules/current/rules.json`，服务端由 `server/services/baziDiagnosis/ruleTable.ts` 读取）。本探针在工作机（`FLY_PROCESS_GROUP=rig`）上把一份加密传入的规则表切换为线上版本，全程不在本机或 CI 接触生产凭证。

## 流程
1. 本地用工作机公钥加密规则表：`node scripts/knowledge-probe-transfer.mjs encrypt <rig.pub.pem> <rules.json> /tmp/out/<名称>`，把 `.enc`、`.key` 推到 `probe-transfer` 分支 `inputs/` 下。工作机公钥用探针 `keygen` 动作取得（工作机重部署后需重取）。
2. 在 `fix/knowledge-handbook-*` 分支写 `probes/knowledge-handbook/request.json`：
   ```json
   { "id": "<任务id>", "action": "start", "script": "probes/bazi-rules-upload/entry.mts",
     "machine": "<rig 机器 id>",
     "config": { "sha256": "<规则表 sha256>", "versionName": "rules-YYYY-MM-DD-vN.json" },
     "inputs": [{ "ref": "inputs/<名称>", "name": "rules.json" }],
     "collect": ["result.json"] }
   ```
3. 工作机上依次：核对 sha256 → 用服务端同款 `sanitizeBaziRuleTable(validateBaziRuleTable)` 校验，有任何规则被剔除即停 → 写版本对象 `bazi-rules/versions/<versionName>`（只建不覆写）→ 旧 current 先备份到 `bazi-rules/archive/current-<generation>.json`（只建不覆写）→ 以 generation 条件写 current → 回读比对 sha256。
4. `result.json`（只含计数、指纹与对象名）经 `probe-transfer` 加密取回。`config` 设 `launchMode=prepare` 时只做核对与校验、不写存储。

服务端缓存按对象 generation 判断，切换后在缓存期满时自动换用新表，无需重启。
