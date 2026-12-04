/**
 * 规则表上传（站长 2026-12-04 同意）：密文输入在工作机解密为探针目录下的 rules.json，
 * 核对 sha256、跑服务端同款清洗校验（任何规则被剔除即停），写带日期的版本对象（只创建不覆写），
 * 旧 current 先备份（只创建不覆写），再以 generation 条件写 current，回读核对。只输出计数与指纹。
 */
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { assertWorkerProbeLease } from "../../server/services/workerProbeLease";
import { downloadGcsObjectVersioned, getGcsBucketName, statGcsObjectVersion, uploadBufferToGcs, uploadBufferToGcsIfAbsent } from "../../server/services/gcs";
import { validateBaziRuleTable } from "../../shared/baziRules";
import { sanitizeBaziRuleTable } from "../../server/services/baziDiagnosis/ruleTable";

if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
await assertWorkerProbeLease();
const [configPath, launchMode = "run"] = process.argv.slice(2);
if (!configPath) throw Error("缺少配置文件路径");
const probeDir = dirname(resolve(configPath));
const config = JSON.parse(await readFile(configPath, "utf8")) as { sha256?: string; versionName?: string };
const CURRENT = process.env.BAZI_RULE_TABLE_OBJECT?.trim() || "bazi-rules/current/rules.json";
const uri = (o: string) => `gs://${getGcsBucketName()}/${o}`;
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const out: Record<string, unknown> = { at: new Date().toISOString(), mode: launchMode };
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(probeDir, "live.json"), JSON.stringify({ at: new Date().toISOString(), runId: "bazi-rules-upload", stage, summary }));
const checked = (buf: Buffer) => {
  const san: any = sanitizeBaziRuleTable(validateBaziRuleTable, JSON.parse(buf.toString("utf8")));
  if (!san.ok) throw Error(`规则表校验不过：${JSON.stringify(san.issues || []).slice(0, 200)}`);
  if ((san.dropped || []).length) throw Error(`有 ${san.dropped.length} 条规则被剔除，停`);
  return { rules: san.table.rules.length as number, version: String(san.table.version || "") };
};
try {
  if (!/^[a-f0-9]{64}$/.test(String(config.sha256 || ""))) throw Error("缺少期望的 sha256");
  if (!/^rules-[0-9a-z-]{4,40}\.json$/.test(String(config.versionName || ""))) throw Error("版本文件名无效");
  const buf = await readFile(join(probeDir, "rules.json"));
  if (sha(buf) !== config.sha256) throw Error(`输入 sha256 不符：${sha(buf)}`);
  const info = checked(buf);
  Object.assign(out, { inputBytes: buf.length, inputSha256: sha(buf), rules: info.rules, tableVersion: info.version });
  if (launchMode !== "prepare") {
    const versionObject = `bazi-rules/versions/${config.versionName}`;
    const created = await uploadBufferToGcsIfAbsent({ objectName: versionObject, buffer: buf, contentType: "application/json" });
    if (!created.created) {
      const ex = await downloadGcsObjectVersioned({ gcsUri: uri(versionObject) });
      if (sha(ex.buffer) !== sha(buf)) throw Error("版本对象已存在且内容不同，换文件名再传");
    }
    out.versionObject = versionObject; out.versionCreated = !!created.created;
    let cur: { generation: string } | null = null;
    try { cur = (await statGcsObjectVersion({ gcsUri: uri(CURRENT) })) as any; } catch (e) { if (!(e instanceof Error && /gcs_stat_failed:404/.test(e.message))) throw e; }
    if (cur) {
      const old = await downloadGcsObjectVersioned({ gcsUri: uri(CURRENT) });
      const bak = `bazi-rules/archive/current-${old.generation}.json`;
      const r = await uploadBufferToGcsIfAbsent({ objectName: bak, buffer: old.buffer, contentType: "application/json" });
      Object.assign(out, { previousSha256: sha(old.buffer), previousBytes: old.buffer.length, backupObject: bak, backupCreated: !!r.created });
      await uploadBufferToGcs({ objectName: CURRENT, buffer: buf, contentType: "application/json", ifGenerationMatch: old.generation } as any);
    } else {
      const r = await uploadBufferToGcsIfAbsent({ objectName: CURRENT, buffer: buf, contentType: "application/json" });
      if (!r.created) throw Error("current 在检查后被别人创建，停");
      out.previousSha256 = null;
    }
    const after = await downloadGcsObjectVersioned({ gcsUri: uri(CURRENT) });
    if (sha(after.buffer) !== sha(buf)) throw Error("回读 current 字节不一致");
    const again = checked(after.buffer);
    Object.assign(out, { currentObject: CURRENT, currentGeneration: String(after.generation), currentSha256: sha(after.buffer), currentRules: again.rules });
  }
  out.ok = true;
  console.log(`[baziRulesUpload] 完成 rules=${out.rules} mode=${launchMode}`);
  await writeFile(join(probeDir, "result.json"), JSON.stringify(out, null, 1));
  await live(launchMode === "prepare" ? "prepared" : "diagnosed", { rules: out.rules });
} catch (error) {
  const message = String((error as Error)?.message || error).slice(0, 300);
  out.ok = false; out.error = message;
  console.log(`[baziRulesUpload] 失败：${message}`);
  await writeFile(join(probeDir, "result.json"), JSON.stringify(out, null, 1)).catch(() => {});
  await live("failed", { error: message }).catch(() => {});
  process.exitCode = 1;
}
