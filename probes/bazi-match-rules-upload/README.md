# 合婚资料档上传探针

合婚深度档的资料档不进仓库，只放私有存储（默认桶 `bazi-rules/current/match.json`，即 `BAZI_MATCH_RULES_OBJECT_DEFAULT`，可由服务端 env `BAZI_MATCH_RULES_OBJECT` 覆盖；服务端由 `server/services/baziMatch/rulesData.ts` 读取）。本探针比照 `probes/bazi-rules-upload`，在工作机（`FLY_PROCESS_GROUP=rig`）上把加密传入的资料档切换为线上版本，全程不在本机或 CI 接触生产凭证。

## 流程
1. 工作机公钥用探针 `keygen` 动作取得（工作机重部署后需重取）；本地加密：`node scripts/knowledge-probe-transfer.mjs encrypt <rig.pub.pem> <match.json> /tmp/out/<名称>`，把 `.enc`、`.key` 推到 `probe-transfer` 分支 `inputs/` 下。
2. 在 `fix/knowledge-handbook-*` 分支写 `probes/knowledge-handbook/request.json`：
   ```json
   { "id": "<任务id>", "action": "prepare", "script": "probes/bazi-match-rules-upload/entry.mts",
     "machine": "<rig 机器 id>",
     "config": { "sha256": "<资料档 sha256>", "versionName": "match-rules-YYYY-MM-DD-vN.json" },
     "inputs": [{ "ref": "inputs/<名称>", "name": "match.json" }],
     "collect": ["result.json"] }
   ```
   先用 `prepare`（只核对 sha256 与校验、不写存储），结果无误再换新任务 id 用 `start` 正式写入。
3. 工作机上依次：核对 sha256 → 用服务端载入时同款 `validateBaziMatchRulesData` 校验，不过即停 → 写版本对象 `bazi-rules/versions/<versionName>`（只建不覆写）→ 旧 current 先备份到 `bazi-rules/archive/match-current-<generation>.json`（只建不覆写）→ 以 generation 条件写 current → 回读比对 sha256 并再校验。
4. `result.json`（只含计数、指纹、对象名与 generation）用请求方公钥 `recipient.pub.pem` 加密，经 `probe-transfer` 分支 `outputs/<任务id>/` 取回。

服务端缓存按对象 generation 判断，切换后在缓存期满（5 分钟）时自动换用新档，无需重启。
