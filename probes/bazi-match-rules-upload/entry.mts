/**
 * 合婚资料档上传（站长同意）：比照 probes/bazi-rules-upload。密文输入在工作机解密为探针目录下的 match.json，
 * 核对 sha256、跑服务端载入时同款校验 validateBaziMatchRulesData（不过即停），写带日期的版本对象（只创建不覆写），
 * 旧 current 先备份（只创建不覆写），再以 generation 条件写 current，回读核对 sha256 并再校验。只输出计数与指纹。
 */
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { assertWorkerProbeLease } from "../../server/services/workerProbeLease";
import { downloadGcsObjectVersioned, getGcsBucketName, statGcsObjectVersion, uploadBufferToGcs, uploadBufferToGcsIfAbsent } from "../../server/services/gcs";
import { baziMatchRulesObjectName, validateBaziMatchRulesData } from "../../server/services/baziMatch/rulesData";

if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
await assertWorkerProbeLease();
const [configPath, launchMode = "run"] = process.argv.slice(2);
if (!configPath) throw Error("缺少配置文件路径");
const probeDir = dirname(resolve(configPath));
const config = JSON.parse(await readFile(configPath, "utf8")) as { sha256?: string; versionName?: string };
// 与服务端读取时同一写法：env BAZI_MATCH_RULES_OBJECT 覆盖，缺省 BAZI_MATCH_RULES_OBJECT_DEFAULT
const CURRENT = baziMatchRulesObjectName(process.env);
const uri = (o: string) => `gs://${getGcsBucketName()}/${o}`;
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const out: Record<string, unknown> = { at: new Date().toISOString(), mode: launchMode };
const live = (stage: string, summary: Record<string, unknown> = {}) =>
  writeFile(join(probeDir, "live.json"), JSON.stringify({ at: new Date().toISOString(), runId: "bazi-match-rules-upload", stage, summary }));
const checked = (buf: Buffer) => {
  const v = validateBaziMatchRulesData(JSON.parse(buf.toString("utf8")));
  if (!v.ok) {
    const issues = (v as { issues: string[] }).issues;
    throw Error(`资料档校验不过：${issues.length} 项，${JSON.stringify(issues.slice(0, 3)).slice(0, 200)}`);
  }
  const d = v.data;
  return {
    dataVersion: d.version,
    tenGods: Object.keys(d.tenGods).length,
    aura: Object.keys(d.aura).length,
    complement: Object.keys(d.contrast.complement).length,
    clash: Object.keys(d.contrast.clash).length,
    timing: Object.keys(d.timing).length,
  };
};
try {
  if (!/^[a-f0-9]{64}$/.test(String(config.sha256 || ""))) throw Error("缺少期望的 sha256");
  if (!/^match-rules-\d{4}-\d{2}-\d{2}-v\d{1,3}\.json$/.test(String(config.versionName || ""))) throw Error("版本文件名无效");
  const buf = await readFile(join(probeDir, "match.json"));
  if (sha(buf) !== config.sha256) throw Error(`输入 sha256 不符：${sha(buf)}`);
  const info = checked(buf);
  Object.assign(out, { inputBytes: buf.length, inputSha256: sha(buf), ...info, currentObject: CURRENT });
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
      const bak = `bazi-rules/archive/match-current-${old.generation}.json`;
      const r = await uploadBufferToGcsIfAbsent({ objectName: bak, buffer: old.buffer, contentType: "application/json" });
      Object.assign(out, { previousSha256: sha(old.buffer), previousBytes: old.buffer.length, previousGeneration: String(old.generation), backupObject: bak, backupCreated: !!r.created });
      await uploadBufferToGcs({ objectName: CURRENT, buffer: buf, contentType: "application/json", ifGenerationMatch: old.generation } as any);
    } else {
      const r = await uploadBufferToGcsIfAbsent({ objectName: CURRENT, buffer: buf, contentType: "application/json" });
      if (!r.created) throw Error("current 在检查后被别人创建，停");
      out.previousSha256 = null;
    }
    const after = await downloadGcsObjectVersioned({ gcsUri: uri(CURRENT) });
    if (sha(after.buffer) !== sha(buf)) throw Error("回读 current 字节不一致");
    const again = checked(after.buffer);
    Object.assign(out, { currentGeneration: String(after.generation), currentSha256: sha(after.buffer), currentBytes: after.buffer.length, currentRecheck: again });
  }
  out.ok = true;
  console.log(`[baziMatchRulesUpload] 完成 tenGods=${out.tenGods} mode=${launchMode}`);
  await writeFile(join(probeDir, "result.json"), JSON.stringify(out, null, 1));
  await live(launchMode === "prepare" ? "prepared" : "diagnosed", { tenGods: out.tenGods });
} catch (error) {
  const message = String((error as Error)?.message || error).slice(0, 300);
  out.ok = false; out.error = message;
  console.log(`[baziMatchRulesUpload] 失败：${message}`);
  await writeFile(join(probeDir, "result.json"), JSON.stringify(out, null, 1)).catch(() => {});
  await live("failed", { error: message }).catch(() => {});
  process.exitCode = 1;
}
