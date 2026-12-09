/**
 * 隔离探针：云端账单与通道连通性自检（只在工作机执行）。
 * 1) GCS 写入一个极小对象；2) Vertex 上 Gemini 4 Hydrogen / Neon 各一次极短文字请求；
 * 3) Hydrogen 带 Google 搜索接地一次。每步独立记录状态，互不影响。
 * 原始回包与解析结果分别保存（GCS 检查点 + 加密回传的 result.json），不删除。
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
if (process.env.FLY_PROCESS_GROUP !== "rig") throw Error("只能在工作机执行");
const configPath = process.argv[2];
const dir = dirname(configPath);
const live = async (value: Record<string, unknown>) => writeFile(join(dir, "live.json"), JSON.stringify({ at: new Date().toISOString(), ...value }));
const clean = (e: unknown) => String((e as Error)?.message || e).replace(/(https?|gs):\/\/\S+/g, "[地址]").slice(0, 500);
try {
  const { uploadBufferToGcs } = await import("../../server/services/gcs");
  const { getVertexAuthHeaders } = await import("../../server/services/vertexMedia");
  const { assertWorkerProbeLease } = await import("../../server/services/workerProbeLease");
  await assertWorkerProbeLease();
  const config = JSON.parse(await readFile(configPath, "utf8")) as { runId: string; models?: string[] };
  if (!/^[a-z0-9-]{6,60}$/.test(config.runId)) throw Error("探针配置无效");
  const prefix = `probes/billing-ping/${config.runId}`;
  const startedAt = Date.now();
  const steps: Record<string, unknown>[] = [];
  const raws: Record<string, unknown> = {};
  await live({ stage: "running", done: 0, total: 4 });

  // 1) GCS 写入
  let gcsOk = false;
  try {
    const { gcsUri } = await uploadBufferToGcs({ objectName: `${prefix}/ping-${startedAt}.json`, buffer: Buffer.from(JSON.stringify({ at: new Date().toISOString() })), contentType: "application/json" });
    gcsOk = Boolean(gcsUri);
    steps.push({ step: "gcs_write", ok: true });
  } catch (error) { steps.push({ step: "gcs_write", ok: false, error: clean(error) }); }
  await live({ stage: "running", done: 1, total: 4 });

  // 2) 3) Vertex
  const projectId = String(process.env.VERTEX_PROJECT_ID || "").trim();
  const call = async (step: string, model: string, grounded: boolean) => {
    const t0 = Date.now();
    try {
      if (!projectId) throw Error("未配置 Vertex 项目");
      const url = `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/locations/global/publishers/google/models/${encodeURIComponent(model)}:generateContent`;
      const body = {
        contents: [{ role: "user", parts: [{ text: grounded ? "今天的日期是几月几日？用一句话回答，并以检索结果为准。" : "只回复两个字：正常" }] }],
        generationConfig: { maxOutputTokens: 512, thinkingConfig: { thinkingLevel: "LOW" } },
        ...(grounded ? { tools: [{ googleSearch: {} }] } : {}),
      };
      const response = await fetch(url, { method: "POST", headers: { ...(await getVertexAuthHeaders() as Record<string, string>), "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(120_000) });
      const text = await response.text();
      let parsed: any = null; try { parsed = JSON.parse(text); } catch { /* 原文照存 */ }
      raws[step] = { status: response.status, raw: text.slice(0, 20_000) };
      const answer = String(parsed?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || "").join("") || "").slice(0, 200);
      const grounding = parsed?.candidates?.[0]?.groundingMetadata;
      steps.push({
        step, model, ok: response.ok, status: response.status, ms: Date.now() - t0,
        ...(response.ok ? { answer, usage: parsed?.usageMetadata, modelVersion: parsed?.modelVersion,
          ...(grounded ? { searchQueries: grounding?.webSearchQueries?.length ?? 0, sources: grounding?.groundingChunks?.length ?? 0 } : {}) }
          : { error: clean(parsed?.error?.message || text), errorStatus: parsed?.error?.status }),
      });
    } catch (error) { steps.push({ step, model, ok: false, ms: Date.now() - t0, error: clean(error) }); }
  };
  await call("vertex_hydrogen", "gemini-4-hydrogen", false);
  await live({ stage: "running", done: 2, total: 4 });
  await call("vertex_neon", "gemini-4-neon", false);
  await live({ stage: "running", done: 3, total: 4 });
  await call("vertex_hydrogen_search", "gemini-4-hydrogen", true);

  const failed = steps.filter((s) => !s.ok).length;
  const body = Buffer.from(JSON.stringify({ runId: config.runId, at: new Date().toISOString(), steps, raws }));
  await writeFile(join(dir, "result.json"), body);
  if (gcsOk) {
    try {
      await uploadBufferToGcs({ objectName: `${prefix}/checkpoints/raw-${startedAt}.json`, buffer: Buffer.from(JSON.stringify(raws)), contentType: "application/json" });
      await uploadBufferToGcs({ objectName: `${prefix}/checkpoints/parsed-${startedAt}.json`, buffer: Buffer.from(JSON.stringify(steps)), contentType: "application/json" });
    } catch { /* 检查点失败不改变自检结论；result.json 已加密回传 */ }
  }
  await live({ stage: "diagnosed", done: 4, failed, total: 4, ms: Date.now() - startedAt });
  console.log(JSON.stringify({ status: failed ? "partial" : "succeeded", failed, total: 4 }));
} catch (error) {
  await live({ stage: "failed", error: clean(error) });
  console.log(JSON.stringify({ status: "failed", error: clean(error) }));
  process.exitCode = 1;
}
