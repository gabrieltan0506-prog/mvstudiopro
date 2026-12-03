import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import {
  readCourseLectureSegment,
  runCourseLectureRead,
  resolveCourseLectureSettings,
  type CourseLectureCallDeps,
  type CourseLectureFetchResponse,
  type CourseLectureRunnerDeps,
  type CourseLectureSegmentTask,
} from "./courseLectureReadRunner";
import {
  courseLectureParsedObjectName,
  courseLectureReadConfigSchema,
  courseLectureSegmentKeyPrefix,
  parseCourseLectureSegmentName,
} from "../../shared/courseLectureRead";

const BUCKET = "test-bucket";
const P = "course-materials/bazi44/";

function sampleResult() {
  return {
    segmentSummaryZh: "讲做功。",
    transcript: [{ startSec: 0, endSec: 10, speaker: "老师", text: "这个叫做功。", unclear: false }],
    boards: [{ atSec: 2, endSec: 9, kind: "板书", text: "庚午 戊子 丙寅 甲午", note: "" }],
    charts: [{ atSec: 2, label: "例一", gender: "乾造", pillars: { year: "庚午", month: "戊子", day: "丙寅", hour: "甲午" }, dayun: [], liunian: [], source: "板书", note: "" }],
    rules: [{ atSec: 5, topic: "做功", kind: "规则", ruleText: "主制宾为做功", conditions: "", conclusion: "得财", verbatimQuote: "主制宾" }],
    cases: [],
    unclearSpans: [],
  };
}

/** 把回包拆成 SSE 流（正文分两片，第一片前有一段思考摘要）。 */
function sse(text: string, opts: { audio?: number; finishReason?: string } = {}): string {
  const half = Math.floor(text.length / 2);
  const chunks = [
    { candidates: [{ content: { parts: [{ text: "思考中…", thought: true }] } }] },
    { candidates: [{ content: { parts: [{ text: text.slice(0, half) }] } }] },
    {
      candidates: [{ content: { parts: [{ text: text.slice(half) }] }, finishReason: opts.finishReason ?? "STOP" }],
      usageMetadata: {
        promptTokenCount: 60000, candidatesTokenCount: 800, thoughtsTokenCount: 1200, totalTokenCount: 62000,
        promptTokensDetails: [{ modality: "VIDEO", tokenCount: 50000 }, { modality: "AUDIO", tokenCount: opts.audio ?? 9000 }, { modality: "TEXT", tokenCount: 1000 }],
      },
    },
  ];
  return chunks.map((c) => `data: ${JSON.stringify(c)}\r\n\r\n`).join("");
}

type Scripted = { status?: number; body?: string; breakAfterFirstChunk?: boolean; delayMs?: number; retryAfter?: string };

function response(script: Scripted): CourseLectureFetchResponse {
  const body = script.body ?? "";
  const encoder = new TextEncoder();
  const pieces = body ? [body.slice(0, Math.ceil(body.length / 2)), body.slice(Math.ceil(body.length / 2))] : [];
  let i = 0;
  return {
    status: script.status ?? 200,
    headers: { get: (name: string) => (name.toLowerCase() === "retry-after" ? script.retryAfter ?? null : null) },
    body: {
      getReader: () => ({
        read: async () => {
          if (script.breakAfterFirstChunk && i === 1) throw new Error("socket hang up");
          if (i >= pieces.length) return { done: true };
          return { done: false, value: encoder.encode(pieces[i++]!) };
        },
      }),
    },
    text: async () => body,
  };
}

type Harness = ReturnType<typeof harness>;
function harness(scripts: Scripted[] | ((url: string, body: string) => Scripted), options: { failSaveMatching?: RegExp; existing?: string[]; vertexConfigured?: boolean } = {}) {
  const store = new Map<string, string>();
  for (const name of options.existing ?? []) store.set(name, JSON.stringify({ placeholder: true }));
  const events: string[] = [];
  const requests: Array<{ url: string; body: any }> = [];
  const sleeps: number[] = [];
  const spools = { committed: 0, preserved: [] as string[] };
  let active = 0;
  let peak = 0;
  let index = 0;
  const call: CourseLectureCallDeps = {
    fetch: vi.fn(async (url: string, init) => {
      const body = JSON.parse(init.body);
      requests.push({ url, body });
      events.push(`fetch:${url.includes("aiplatform") ? "vertex" : "evolink"}`);
      const script = typeof scripts === "function" ? scripts(url, init.body) : scripts[index++]!;
      if (!script) throw new Error("脚本用完");
      active += 1; peak = Math.max(peak, active);
      try { if (script.delayMs) await new Promise((r) => setTimeout(r, script.delayMs)); }
      finally { active -= 1; }
      return response(script);
    }),
    vertexAuthHeaders: async () => ({ Authorization: "Bearer test-token" }),
    vertexProjectId: () => "test-project",
    vertexLocation: "global",
    evolinkBaseUrl: "https://evolink.test",
    evolinkApiKey: () => "test-key",
    vertexConfigured: () => options.vertexConfigured ?? true,
    signGsUri: (gsUri) => `https://signed.test/${gsUri.slice(5)}?sig=x`,
    sleep: async (ms) => { sleeps.push(ms); },
    now: () => Date.now(),
    openSpool: () => ({
      append: () => {},
      commit: async () => { spools.committed += 1; },
      preserve: async (reason) => { spools.preserved.push(reason); },
    }),
  };
  const progress: Array<{ name: string; value: any }> = [];
  const deps: CourseLectureRunnerDeps = {
    env: {},
    bucket: BUCKET,
    listObjectNames: async () => [],
    statObject: async () => ({ generation: "1700000000000001", byteLength: 1234, crc32c: "abc==" }),
    objectExists: async (name) => store.has(name),
    saveEvidence: async (objectName, value) => {
      const short = objectName.replace(/^.*\//, "").replace(/\.json$/, "");
      if (options.failSaveMatching?.test(objectName)) { events.push(`save-failed:${short}`); throw new Error("gcs_conditional_upload_failed:503"); }
      if (store.has(objectName)) throw new Error(`证据已存在，拒绝覆盖：${objectName}`);
      const text = JSON.stringify(value);
      store.set(objectName, text);
      events.push(`save:${short}`);
      return { objectName, bytes: Buffer.byteLength(text), sha256: createHash("sha256").update(text).digest("hex") };
    },
    readJson: async (name) => JSON.parse(store.get(name)!),
    writeProgress: async (name, value) => { progress.push({ name, value: JSON.parse(JSON.stringify(value)) }); },
    call,
    log: () => {},
  };
  return { store, events, requests, sleeps, spools, progress, deps, peak: () => peak };
}

function task(stem = "bazi44-L01-s000", fps = 3): CourseLectureSegmentTask {
  const segment = parseCourseLectureSegmentName("bazi44", `${P}${stem}.mp4`)!;
  return {
    segment, fps, gsUri: `gs://${BUCKET}/${segment.objectName}`,
    keyPrefix: courseLectureSegmentKeyPrefix({ course: "bazi44", stem, generation: "1700000000000001", model: "gemini-3.8-flash", fps }),
    source: { generation: "1700000000000001", byteLength: 1234, crc32c: "abc==", digest: "d" },
  };
}

const settings = () => resolveCourseLectureSettings(courseLectureReadConfigSchema.parse({ course: "bazi44", mode: "run" }), {});
const okBody = () => sse(JSON.stringify(sampleResult()));
const names = (h: Harness) => h.events.filter((e) => e.startsWith("save")).map((e) => e.replace(/^save:\d{3}-/, "save:"));

describe("单段读取：证据先于解析", () => {
  it("成功路径：request → raw（流原文）→ decoded → parsed.json；请求体为 gs:// + fps + 思考 HIGH + 流式端点", async () => {
    const h = harness([{ body: okBody() }]);
    const { record, parsedRef } = await readCourseLectureSegment(task(), settings(), h.deps);
    expect(names(h)).toEqual(["save:vertex-shot1-request", "save:vertex-shot1-raw", "save:vertex-shot1-decoded", "save:parsed"]);
    const req = h.requests[0]!;
    expect(req.url).toContain("/locations/global/publishers/google/models/gemini-3.8-flash:streamGenerateContent?alt=sse");
    expect(req.body.contents[0].parts[0]).toEqual({ fileData: { fileUri: `gs://${BUCKET}/${P}bazi44-L01-s000.mp4`, mimeType: "video/mp4" }, videoMetadata: { fps: 3 } });
    expect(req.body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: "HIGH", includeThoughts: true });
    expect(parsedRef.objectName).toBe(courseLectureParsedObjectName(task().keyPrefix));
    expect(record).toMatchObject({ route: "vertex", fpsHonored: true, model: "gemini-3.8-flash", counts: { transcript: 1, boards: 1, charts: 1, rules: 1, cases: 0, unclearSpans: 0 } });
    expect(record.usage).toEqual({ inputTokens: 60000, outputTokens: 800, thoughtsTokens: 1200, totalTokens: 62000 });
    expect(record.modalityTokens).toEqual({ VIDEO: 50000, AUDIO: 9000, TEXT: 1000 });
    // raw 证据存的是上游流原文（解析前），含思考摘要片段
    const rawName = Array.from(h.store.keys()).find((k) => k.endsWith("-raw.json"))!;
    expect(JSON.parse(h.store.get(rawName)!).rawStream).toBe(okBody());
    expect(record.rawEvidence.objectName).toBe(rawName);
    expect(h.spools.committed).toBe(1);
  });

  it("raw 证据写不进去：不解析、不写 parsed、流原文移入永久 spool，本段终止", async () => {
    const h = harness([{ body: okBody() }], { failSaveMatching: /-raw\.json$/ });
    await expect(readCourseLectureSegment(task(), settings(), h.deps)).rejects.toMatchObject({ terminal: true });
    expect(h.events.some((e) => /decoded|parsed/.test(e))).toBe(false);
    expect(h.spools.preserved).toHaveLength(1);
  });

  it("写坏：先落 raw 与拒收，再带拒因同通道修复一次", async () => {
    const h = harness([{ body: sse("{不是 JSON") }, { body: okBody() }]);
    const { record } = await readCourseLectureSegment(task(), settings(), h.deps);
    expect(names(h)).toEqual([
      "save:vertex-shot1-request", "save:vertex-shot1-raw", "save:vertex-shot1-rejected",
      "save:vertex-shot2-repair-request", "save:vertex-shot2-repair-raw", "save:vertex-shot2-repair-decoded", "save:parsed",
    ]);
    expect(h.requests[1]!.body.contents[0].parts[1].text).toContain("上一版输出未通过服务端校验：JSON 解析失败");
    expect(record.totalUsage.inputTokens).toBe(120000);
  });

  it("回执没有音轨 token 判废换下一通道", async () => {
    const h = harness([{ body: sse(JSON.stringify(sampleResult()), { audio: 0 }) }, { body: okBody() }]);
    const { record } = await readCourseLectureSegment(task(), settings(), h.deps);
    expect(record.route).toBe("evolink");
  });
});

describe("单段读取：重试与换通道", () => {
  it("429 同通道按 2s/5s 退避重试，Retry-After 更长时按它", async () => {
    const h = harness([{ status: 429, body: '{"error":{"code":429,"status":"RESOURCE_EXHAUSTED"}}' }, { status: 429, body: "{}", retryAfter: "8" }, { body: okBody() }]);
    const { record } = await readCourseLectureSegment(task(), settings(), h.deps);
    expect(h.sleeps).toEqual([2000, 8000]);
    expect(record.route).toBe("vertex");
    // 429 的原始回包同样先落 raw 再记拒收
    expect(names(h).slice(0, 3)).toEqual(["save:vertex-shot1-request", "save:vertex-shot1-raw", "save:vertex-shot1-rejected"]);
  });

  it("中途断流：部分原文落 error 证据，同通道重试 3 次后换 EvoLink（签名 https、标降级）", async () => {
    const h = harness([
      { body: okBody(), breakAfterFirstChunk: true }, { body: okBody(), breakAfterFirstChunk: true },
      { body: okBody(), breakAfterFirstChunk: true }, { body: okBody(), breakAfterFirstChunk: true },
      { body: okBody() },
    ]);
    const { record } = await readCourseLectureSegment(task(), settings(), h.deps);
    expect(h.sleeps).toEqual([2000, 5000, 10000]);
    expect(h.events.filter((e) => e.startsWith("fetch"))).toEqual(["fetch:vertex", "fetch:vertex", "fetch:vertex", "fetch:vertex", "fetch:evolink"]);
    const errorEvidence = Array.from(h.store.entries()).find(([k]) => k.endsWith("vertex-shot1-error.json"))!;
    expect(JSON.parse(errorEvidence[1]).partialRawStream.length).toBeGreaterThan(0);
    expect(h.requests[4]!.url).toBe("https://evolink.test/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse");
    expect(h.requests[4]!.body.contents[0].parts[0].fileData.fileUri).toMatch(/^https:\/\/signed\.test\//);
    expect(record).toMatchObject({ route: "evolink", fpsHonored: false, degraded: "evolink_ignores_fps" });
    // 请求证据只记 gs://，不记签名 URL
    const evolinkRequest = Array.from(h.store.entries()).find(([k]) => k.endsWith("evolink-shot1-request.json"))!;
    expect(evolinkRequest[1]).not.toContain("signed.test");
  });

  it("安全拦截：终止本段，不换通道", async () => {
    const h = harness([{ body: sse("{}", { finishReason: "SAFETY" }) }]);
    await expect(readCourseLectureSegment(task(), settings(), h.deps)).rejects.toMatchObject({ terminal: true });
    expect(h.requests).toHaveLength(1);
  });

  it("全部通道失败：写 exhausted 证据，不写 parsed", async () => {
    const h = harness([{ status: 400, body: '{"error":{"message":"bad"}}' }, { status: 400, body: '{"error":{"message":"bad"}}' }]);
    await expect(readCourseLectureSegment(task(), settings(), h.deps)).rejects.toThrow(/全部通道失败/);
    expect(names(h).at(-1)).toBe("save:exhausted");
    expect(Array.from(h.store.keys()).some((k) => k.endsWith("parsed.json"))).toBe(false);
  });
});

describe("编排：续跑、并发、进度、trial", () => {
  const listing = (count: number) => Array.from({ length: count }, (_, i) => `${P}bazi44-L${String(1 + Math.floor(i / 4)).padStart(2, "0")}-s${String(i % 4).padStart(3, "0")}.mp4`);

  it("已有 parsed 的段跳过不调用；并发不超过 5；进度含逐课次计数", async () => {
    const done = courseLectureParsedObjectName(courseLectureSegmentKeyPrefix({ course: "bazi44", stem: "bazi44-L01-s001", generation: "1700000000000001", model: "gemini-3.8-flash", fps: 3 }));
    const h = harness(() => ({ body: okBody(), delayMs: 15 }), { existing: [done] });
    h.deps.listObjectNames = async () => [...listing(12), `${P}handout.pdf`];
    const config = courseLectureReadConfigSchema.parse({ course: "bazi44", mode: "run", lessons: "L01-L03" });
    const outcome = await runCourseLectureRead(config, { runId: "t1", deps: h.deps });
    expect(h.requests).toHaveLength(11);
    expect(h.requests.some((r) => JSON.stringify(r.body).includes("bazi44-L01-s001.mp4"))).toBe(false);
    expect(h.peak()).toBe(5);
    expect(outcome.totals).toMatchObject({ total: 12, done: 11, skipped: 1, failed: 0, pending: 0 });
    const last = h.progress.at(-1)!;
    expect(last.name).toBe("course-lecture-read/bazi44/runs/t1/progress.json");
    expect(last.value.stage).toBe("finished");
    expect(last.value.lessons.L01).toMatchObject({ total: 4, done: 3, skipped: 1 });
    expect(last.value.ignoredObjects).toEqual([`${P}handout.pdf`]);
  });

  it("并发配置调低生效", async () => {
    const h = harness(() => ({ body: okBody(), delayMs: 15 }));
    h.deps.listObjectNames = async () => listing(6);
    await runCourseLectureRead(courseLectureReadConfigSchema.parse({ course: "bazi44", mode: "run", concurrency: 2 }), { runId: "t2", deps: h.deps });
    expect(h.peak()).toBe(2);
  });

  it("prepare 只列举与核对，不调用模型", async () => {
    const h = harness([]);
    h.deps.listObjectNames = async () => listing(4);
    const outcome = await runCourseLectureRead(courseLectureReadConfigSchema.parse({ course: "bazi44", mode: "run" }), { runId: "t3", deps: h.deps, prepareOnly: true });
    expect(h.requests).toHaveLength(0);
    expect(outcome.totals.pending).toBe(4);
    expect(h.store.has("course-lecture-read/bazi44/runs/t3/plan.json")).toBe(true);
  });

  it("trial：同一段两个 fps 各读一次，生成并排用量表并落 trial-summary.json", async () => {
    const h = harness(() => ({ body: okBody() }));
    h.deps.listObjectNames = async () => listing(4);
    const outcome = await runCourseLectureRead(
      courseLectureReadConfigSchema.parse({ course: "bazi44", mode: "trial", segment: "bazi44-L01-s002.mp4", fps: 3, compareFps: 2 }),
      { runId: "t4", deps: h.deps },
    );
    expect(h.requests.map((r) => r.body.contents[0].parts[0].videoMetadata.fps).sort()).toEqual([2, 3]);
    expect(outcome.trial?.map((r) => [r.fps, r.status, r.inputTokens])).toEqual([[3, "read", 60000], [2, "read", 60000]]);
    expect(h.store.has("course-lecture-read/bazi44/runs/t4/trial-summary.json")).toBe(true);
  });
});
