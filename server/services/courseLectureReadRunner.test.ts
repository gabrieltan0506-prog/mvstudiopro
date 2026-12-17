import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

/** B3a 集成测试用：让合并「静默丢一条」（日志不记并入），验证跨步骤对账真能拦下。 */
const mergeHook = vi.hoisted(() => ({ dropOneBoard: false }));
vi.mock("../../shared/courseLectureRead", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../shared/courseLectureRead")>();
  return {
    ...actual,
    mergeCourseLectureFrameBatches: (batches: Parameters<typeof actual.mergeCourseLectureFrameBatches>[0]) => {
      const merged = actual.mergeCourseLectureFrameBatches(batches);
      if (mergeHook.dropOneBoard) merged.value.boards = merged.value.boards.slice(1);
      return merged;
    },
  };
});
import {
  courseLectureHttpErrorExcerpt,
  readCourseLectureSegment,
  runCourseLectureRead,
  resolveCourseLectureSettings,
  type CourseLectureCallDeps,
  type CourseLectureFetchResponse,
  type CourseLectureFramesMediaDeps,
  type CourseLectureRunnerDeps,
  type CourseLectureSegmentTask,
} from "./courseLectureReadRunner";
import {
  COURSE_LECTURE_READ_MAX_CONCURRENCY,
  COURSE_LECTURE_SAFETY_ESCALATION_MODEL_DEFAULT,
  courseLectureParsedObjectName,
  courseLectureReadConfigSchema,
  courseLectureSegmentKeyPrefix,
  parseCourseLectureSegmentName,
} from "../../shared/courseLectureRead";
import { GEMINI_DEFAULT_MODEL_FALLBACK } from "../../shared/geminiModelConfig";

const BUCKET = "test-bucket";
/**
 * 主读模型样本走显式 env（非缺省、非被取代型号）：2026-12-17 起全局缺省与 SAFETY 升级缺省同为 gemini-4-hydrogen，
 * 同模型即不升级；用与升级模型不同的样本才能覆盖「升级再试一次」路径。缺省口径见末尾「缺省模型」用例。
 */
const MAIN_MODEL = "gemini-3.9-flash";
const MAIN_MODEL_ENV = { COURSE_LECTURE_READ_MODEL: MAIN_MODEL };
const P = "course-materials/course01/";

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
function harness(scripts: Scripted[] | ((url: string, body: string) => Scripted), options: { failSaveMatching?: RegExp; existing?: string[]; vertexConfigured?: boolean; seed?: Record<string, unknown>; media?: boolean } = {}) {
  const store = new Map<string, string>();
  for (const name of options.existing ?? []) store.set(name, JSON.stringify({ placeholder: true }));
  for (const [name, value] of Object.entries(options.seed ?? {})) store.set(name, JSON.stringify(value));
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
  const logs: string[] = [];
  const deps: CourseLectureRunnerDeps = {
    env: { ...MAIN_MODEL_ENV },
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
    log: (line) => { logs.push(line); },
  };
  const media = { uploads: [] as string[], deleted: [] as string[], extracted: 0 };
  if (options.media !== false) {
    const framesMedia: CourseLectureFramesMediaDeps = {
      probeDurationSec: async () => 20,
      extractFrames: async ({ fps }) => { media.extracted += 1; return Array.from({ length: 10 }, (_, i) => ({ atSec: i / fps, buffer: Buffer.alloc(1000, i) })); },
      extractAudio: async () => Buffer.alloc(5000, 7),
      uploadTemp: async (objectName) => { media.uploads.push(objectName); events.push(`upload:${objectName.replace(/^.*\//, "")}`); },
      deleteTemp: async (names) => { media.deleted.push(...names); },
    };
    deps.framesMedia = framesMedia;
  }
  deps.listObjectNames = async (prefix) => Array.from(store.keys()).filter((k) => k.startsWith(prefix));
  return { store, events, requests, sleeps, spools, progress, deps, media, logs, peak: () => peak };
}

function task(stem = "course01-L01-s000", fps = 3): CourseLectureSegmentTask {
  const segment = parseCourseLectureSegmentName("course01", `${P}${stem}.mp4`)!;
  return {
    segment, fps, gsUri: `gs://${BUCKET}/${segment.objectName}`,
    keyPrefix: courseLectureSegmentKeyPrefix({ course: "course01", stem, generation: "1700000000000001", model: "gemini-3.9-flash", fps }),
    source: { generation: "1700000000000001", byteLength: 1234, crc32c: "abc==", digest: "d" },
  };
}

const settings = (extra: Record<string, unknown> = {}) => resolveCourseLectureSettings(courseLectureReadConfigSchema.parse({ course: "course01", mode: "run", ...extra }), MAIN_MODEL_ENV);
const bothRoutes = () => settings({ routes: ["vertex", "evolink"] });
const okBody = () => sse(JSON.stringify(sampleResult()));
const names = (h: Harness) => h.events.filter((e) => e.startsWith("save")).map((e) => e.replace(/^save:\d{3}-/, "save:"));

describe("单段读取：证据先于解析", () => {
  it("成功路径：request → raw（流原文）→ decoded → parsed.json；请求体为 gs:// + fps + 思考 HIGH + 流式端点", async () => {
    const h = harness([{ body: okBody() }]);
    const { record, parsedRef } = await readCourseLectureSegment(task(), settings(), h.deps);
    expect(names(h)).toEqual(["save:video-vertex-shot1-request", "save:video-vertex-shot1-raw", "save:video-vertex-shot1-decoded", "save:parsed"]);
    const req = h.requests[0]!;
    expect(req.url).toContain("/locations/global/publishers/google/models/gemini-3.9-flash:streamGenerateContent?alt=sse");
    expect(req.body.contents[0].parts[0]).toEqual({ fileData: { fileUri: `gs://${BUCKET}/${P}course01-L01-s000.mp4`, mimeType: "video/mp4" }, videoMetadata: { fps: 3 } });
    expect(req.body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: "HIGH", includeThoughts: true });
    expect(parsedRef.objectName).toBe(courseLectureParsedObjectName(task().keyPrefix));
    expect(record).toMatchObject({ readMode: "video", route: "vertex", fpsHonored: true, model: "gemini-3.9-flash", counts: { transcript: 1, boards: 1, charts: 1, rules: 1, cases: 0, unclearSpans: 0 } });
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
      "save:video-vertex-shot1-request", "save:video-vertex-shot1-raw", "save:video-vertex-shot1-rejected",
      "save:video-vertex-shot2-repair-request", "save:video-vertex-shot2-repair-raw", "save:video-vertex-shot2-repair-decoded", "save:parsed",
    ]);
    expect(h.requests[1]!.body.contents[0].parts[1].text).toContain("上一版输出未通过服务端校验：JSON 解析失败");
    expect(record.totalUsage.inputTokens).toBe(120000);
  });

  it("回执没有音轨 token 判废换下一通道（显式配置两通道时）", async () => {
    const h = harness([{ body: sse(JSON.stringify(sampleResult()), { audio: 0 }) }, { body: okBody() }]);
    const { record } = await readCourseLectureSegment(task(), bothRoutes(), h.deps);
    expect(record.route).toBe("evolink");
  });

  it("站长 2026-12-17 Q3：Hydrogen 回执不列 AUDIO 不据此判废（内容门禁照跑），decoded 证据记 audioTokensReported:false；非豁免模型仍判废", async () => {
    const hydrogen = resolveCourseLectureSettings(
      courseLectureReadConfigSchema.parse({ course: "course01", mode: "run", routes: ["vertex", "evolink"] }),
      { COURSE_LECTURE_READ_MODEL: "gemini-4-hydrogen" },
    );
    expect(hydrogen.model).toBe("gemini-4-hydrogen");
    const h = harness([{ body: sse(JSON.stringify(sampleResult()), { audio: 0 }) }]);
    const { record } = await readCourseLectureSegment(task(), hydrogen, h.deps);
    expect(record.route).toBe("vertex");
    expect(h.requests).toHaveLength(1);
    const decodedName = Array.from(h.store.keys()).find((k) => k.endsWith("-decoded.json"))!;
    expect(JSON.parse(h.store.get(decodedName)!)).toMatchObject({ model: "gemini-4-hydrogen", audioTokensReported: false });
    // 内容门禁不豁免：Hydrogen 写坏照样拒收修复
    const bad = harness([{ body: sse("{不是 JSON", { audio: 0 }) }, { body: sse(JSON.stringify(sampleResult()), { audio: 0 }) }]);
    await readCourseLectureSegment(task(), hydrogen, bad.deps);
    expect(names(bad)).toContain("save:video-vertex-shot1-rejected");
    // 非豁免模型（主读样本 gemini-3.9-flash）同样回执仍判废、换下一通道
    const strict = harness([{ body: sse(JSON.stringify(sampleResult()), { audio: 0 }) }, { body: okBody() }]);
    const strictRead = await readCourseLectureSegment(task(), bothRoutes(), strict.deps);
    expect(strictRead.record.route).toBe("evolink");
    const okDecoded = Array.from(strict.store.keys()).find((k) => k.endsWith("-decoded.json"))!;
    expect(JSON.parse(strict.store.get(okDecoded)!).audioTokensReported).toBe(true);
  });
});

describe("单段读取：重试与换通道", () => {
  it("429 同通道按 2s/5s 退避重试，Retry-After 更长时按它", async () => {
    const h = harness([{ status: 429, body: '{"error":{"code":429,"status":"RESOURCE_EXHAUSTED"}}' }, { status: 429, body: "{}", retryAfter: "8" }, { body: okBody() }]);
    const { record } = await readCourseLectureSegment(task(), settings(), h.deps);
    expect(h.sleeps).toEqual([2000, 8000]);
    expect(record.route).toBe("vertex");
    // 429 的原始回包同样先落 raw 再记拒收
    expect(names(h).slice(0, 3)).toEqual(["save:video-vertex-shot1-request", "save:video-vertex-shot1-raw", "save:video-vertex-shot1-rejected"]);
  });

  it("中途断流：部分原文落 error 证据，同通道重试 3 次后换 EvoLink（显式配置两通道；签名 https、标降级）", async () => {
    const h = harness([
      { body: okBody(), breakAfterFirstChunk: true }, { body: okBody(), breakAfterFirstChunk: true },
      { body: okBody(), breakAfterFirstChunk: true }, { body: okBody(), breakAfterFirstChunk: true },
      { body: okBody() },
    ]);
    const { record } = await readCourseLectureSegment(task(), bothRoutes(), h.deps);
    expect(h.sleeps).toEqual([2000, 5000, 10000]);
    expect(h.events.filter((e) => e.startsWith("fetch"))).toEqual(["fetch:vertex", "fetch:vertex", "fetch:vertex", "fetch:vertex", "fetch:evolink"]);
    const errorEvidence = Array.from(h.store.entries()).find(([k]) => k.endsWith("video-vertex-shot1-error.json"))!;
    expect(JSON.parse(errorEvidence[1]).partialRawStream.length).toBeGreaterThan(0);
    expect(h.requests[4]!.url).toBe("https://evolink.test/v1beta/models/gemini-3.9-flash:streamGenerateContent?alt=sse");
    expect(h.requests[4]!.body.contents[0].parts[0].fileData.fileUri).toMatch(/^https:\/\/signed\.test\//);
    expect(record).toMatchObject({ route: "evolink", fpsHonored: false, degraded: "evolink_ignores_fps" });
    // 请求证据只记 gs://，不记签名 URL
    const evolinkRequest = Array.from(h.store.entries()).find(([k]) => k.endsWith("video-evolink-shot1-request.json"))!;
    expect(evolinkRequest[1]).not.toContain("signed.test");
  });

  it("缺省只走 Vertex：失败不再多等 / 多记一次 EvoLink", async () => {
    const h = harness([{ status: 400, body: '{"error":{"message":"bad"}}' }]);
    await expect(readCourseLectureSegment(task(), settings(), h.deps)).rejects.toThrow(/全部通道失败：vertex（HTTP 400：bad）$/);
    expect(h.events.filter((e) => e.startsWith("fetch"))).toEqual(["fetch:vertex"]);
  });

  it("非 2xx：拒因带脱敏正文摘录，rejected 证据记 bodyExcerpt，不泄露签名地址", async () => {
    const body = JSON.stringify({ error: { status: "INVALID_ARGUMENT", message: "schema too complex https://storage.googleapis.com/b/o?X-Goog-Signature=abc" } });
    const h = harness([{ status: 400, body }]);
    const error = await readCourseLectureSegment(task(), settings(), h.deps).catch((e) => e);
    expect(error.reasonZh).toMatch(/vertex（HTTP 400：INVALID_ARGUMENT schema too complex <signed-url>）/);
    const rejected = Array.from(h.store.entries()).find(([k]) => k.endsWith("-rejected.json"))!;
    expect(JSON.parse(rejected[1]).bodyExcerpt).toBe("INVALID_ARGUMENT schema too complex <signed-url>");
    expect(rejected[1]).not.toContain("X-Goog-Signature");
    expect(h.logs.join("\n")).not.toContain("X-Goog-Signature");
  });

  it("courseLectureHttpErrorExcerpt：无 error 字段时取原文，压空白、截 300 字", () => {
    expect(courseLectureHttpErrorExcerpt(null, "  upstream\n  gateway   error ")).toBe("upstream gateway error");
    expect(courseLectureHttpErrorExcerpt({ error: { message: "bad" } }, "ignored")).toBe("bad");
    expect(courseLectureHttpErrorExcerpt(null, "x".repeat(500))).toHaveLength(300);
    expect(courseLectureHttpErrorExcerpt(null, "see https://a.example/p?X-Goog-Credential=k")).toBe("see <signed-url>");
  });

  it("SAFETY 拦截且未接入抽帧依赖：终止本段，不换通道", async () => {
    const h = harness([{ body: sse("{}", { finishReason: "SAFETY" }) }], { media: false });
    await expect(readCourseLectureSegment(task(), bothRoutes(), h.deps)).rejects.toMatchObject({ terminal: true });
    expect(h.requests).toHaveLength(1);
  });

  it("全部通道失败：写 exhausted 证据，不写 parsed", async () => {
    const h = harness([{ status: 400, body: '{"error":{"message":"bad"}}' }, { status: 400, body: '{"error":{"message":"bad"}}' }]);
    await expect(readCourseLectureSegment(task(), bothRoutes(), h.deps)).rejects.toThrow(/全部通道失败/);
    expect(names(h).at(-1)).toBe("save:video-exhausted");
    expect(Array.from(h.store.keys()).some((k) => k.endsWith("parsed.json"))).toBe(false);
  });
});

describe("编排：续跑、并发、进度、trial", () => {
  const listing = (count: number) => Array.from({ length: count }, (_, i) => `${P}course01-L${String(1 + Math.floor(i / 4)).padStart(2, "0")}-s${String(i % 4).padStart(3, "0")}.mp4`);

  it("已有 parsed 的段跳过不调用；并发不超过上限；进度含逐课次计数", async () => {
    const done = courseLectureParsedObjectName(courseLectureSegmentKeyPrefix({ course: "course01", stem: "course01-L01-s001", generation: "1700000000000001", model: "gemini-3.9-flash", fps: 3 }));
    const h = harness(() => ({ body: okBody(), delayMs: 15 }), { existing: [done] });
    h.deps.listObjectNames = async () => [...listing(12), `${P}handout.pdf`];
    const config = courseLectureReadConfigSchema.parse({ course: "course01", mode: "run", lessons: "L01-L03" });
    const outcome = await runCourseLectureRead(config, { runId: "t1", deps: h.deps });
    expect(h.requests).toHaveLength(11);
    expect(h.requests.some((r) => JSON.stringify(r.body).includes("course01-L01-s001.mp4"))).toBe(false);
    expect(h.peak()).toBe(Math.min(11, COURSE_LECTURE_READ_MAX_CONCURRENCY));
    expect(outcome.totals).toMatchObject({ total: 12, done: 11, skipped: 1, failed: 0, pending: 0, readModes: { video: 11, "frames-audio": 0 } });
    const last = h.progress.at(-1)!;
    expect(last.name).toBe("course-lecture-read/course01/runs/t1/progress.json");
    expect(last.value.stage).toBe("finished");
    expect(last.value.lessons.L01).toMatchObject({ total: 4, done: 3, skipped: 1 });
    expect(last.value.ignoredObjects).toEqual([`${P}handout.pdf`]);
  });

  it("并发配置调低生效", async () => {
    const h = harness(() => ({ body: okBody(), delayMs: 15 }));
    h.deps.listObjectNames = async () => listing(6);
    await runCourseLectureRead(courseLectureReadConfigSchema.parse({ course: "course01", mode: "run", concurrency: 2 }), { runId: "t2", deps: h.deps });
    expect(h.peak()).toBe(2);
  });

  it("prepare 只列举与核对，不调用模型", async () => {
    const h = harness([]);
    h.deps.listObjectNames = async () => listing(4);
    const outcome = await runCourseLectureRead(courseLectureReadConfigSchema.parse({ course: "course01", mode: "run" }), { runId: "t3", deps: h.deps, prepareOnly: true });
    expect(h.requests).toHaveLength(0);
    expect(outcome.totals.pending).toBe(4);
    expect(h.store.has("course-lecture-read/course01/runs/t3/plan.json")).toBe(true);
  });

  it("trial：同一段两个 fps 各读一次，生成并排用量表并落 trial-summary.json", async () => {
    const h = harness(() => ({ body: okBody() }));
    h.deps.listObjectNames = async () => listing(4);
    const outcome = await runCourseLectureRead(
      courseLectureReadConfigSchema.parse({ course: "course01", mode: "trial", segment: "course01-L01-s002.mp4", fps: 3, compareFps: 2 }),
      { runId: "t4", deps: h.deps },
    );
    expect(h.requests.map((r) => r.body.contents[0].parts[0].videoMetadata.fps).sort()).toEqual([2, 3]);
    expect(outcome.trial?.map((r) => [r.fps, r.status, r.inputTokens])).toEqual([[3, "read", 60000], [2, "read", 60000]]);
    expect(h.store.has("course-lecture-read/course01/runs/t4/trial-summary.json")).toBe(true);
  });
});

/* ────────────────── SAFETY 拦截后的抽帧 + 音轨读法 ────────────────── */

function transcriptBody() {
  return sse(JSON.stringify({ transcript: [{ startSec: 0, endSec: 8, speaker: "老师", text: "这一段讲伤灾应期。", unclear: false }, { startSec: 8, endSec: 19, speaker: "老师", text: "看流年冲。", unclear: false }] }));
}
/** 读帧回包：每批都报同一页幻灯片（跨批应去重为一条）与同一命盘。 */
function framesBody(firstSec: number, lastSec: number) {
  return sse(JSON.stringify({
    boards: [{ atSec: firstSec, endSec: lastSec, kind: "幻灯片", text: "伤灾  应期", note: "" }],
    charts: [{ atSec: firstSec, label: "例一", gender: "坤造", pillars: { year: "庚午", month: "戊子", day: "丙寅", hour: "甲午" }, dayun: [], liunian: [], source: "板书", note: "" }],
  }), { audio: 0 });
}
const blocked = () => ({ body: sse("{}", { finishReason: "SAFETY" }) });
type Kind = "video" | "audio" | "frames";
function kindOf(body: any): Kind {
  const parts = body.contents[0].parts as any[];
  if (parts.some((p) => p.videoMetadata)) return "video";
  if (parts.some((p) => p.fileData?.mimeType === "audio/mpeg")) return "audio";
  return "frames";
}
const modelOf = (url: string) => /models\/([^:]+):/.exec(url)![1]!;
/** 按「步骤 × 模型」脚本化回包；未写的组合默认成功。 */
function router(plan: Partial<Record<`${Kind}@${string}`, () => Scripted>> = {}) {
  return (url: string, raw: string): Scripted => {
    const body = JSON.parse(raw);
    const kind = kindOf(body);
    const scripted = plan[`${kind}@${modelOf(url)}`];
    if (scripted) return scripted();
    if (kind === "video") return { body: okBody() };
    if (kind === "audio") return { body: transcriptBody() };
    const times = (body.contents[0].parts as any[]).filter((p) => typeof p.text === "string" && p.text.startsWith("[静帧")).map((p) => Number(/([\d.]+) 秒/.exec(p.text)![1]));
    return { body: framesBody(Math.min(...times), Math.max(...times)) };
  };
}
const fetchKinds = (h: Harness) => h.requests.map((r) => `${kindOf(r.body)}@${modelOf(r.url)}`);

describe("SAFETY 拦截后：抽帧 + 音轨读法", () => {
  it("整段被 SAFETY 拦截 → 抽帧 + 音轨：音轨转写、静帧分批读画面、合并去重；rules / cases 置空；临时媒体读完即清", async () => {
    const h = harness(router({ "video@gemini-3.9-flash": blocked }));
    const { record } = await readCourseLectureSegment(task(), settings({ framesFallbackMaxFramesPerRequest: 4 }), h.deps);
    expect(fetchKinds(h)).toEqual(["video@gemini-3.9-flash", "audio@gemini-3.9-flash", "frames@gemini-3.9-flash", "frames@gemini-3.9-flash", "frames@gemini-3.9-flash"]);
    expect(names(h)).toEqual([
      "save:video-vertex-shot1-request", "save:video-vertex-shot1-raw", "save:video-vertex-shot1-rejected", "save:video-safety-blocked",
      "save:frames-audio-media",
      "save:audio-vertex-shot1-request", "save:audio-vertex-shot1-raw", "save:audio-vertex-shot1-decoded",
      "save:frames-b1of3-vertex-shot1-request", "save:frames-b1of3-vertex-shot1-raw", "save:frames-b1of3-vertex-shot1-decoded",
      "save:frames-b2of3-vertex-shot1-request", "save:frames-b2of3-vertex-shot1-raw", "save:frames-b2of3-vertex-shot1-decoded",
      "save:frames-b3of3-vertex-shot1-request", "save:frames-b3of3-vertex-shot1-raw", "save:frames-b3of3-vertex-shot1-decoded",
      "save:frames-merged", "save:parsed",
    ]);
    expect(record).toMatchObject({ readMode: "frames-audio", model: "gemini-3.9-flash", route: "vertex", counts: { transcript: 2, boards: 1, charts: 1, rules: 0, cases: 0, unclearSpans: 0 } });
    expect(record.degraded).toBeUndefined();
    const result = record.result as any;
    expect(result.segmentSummaryZh).toBe("");
    expect(result.boards).toEqual([{ atSec: 0, endSec: 18, kind: "幻灯片", text: "伤灾  应期", note: "" }]);
    expect(result.charts[0].note).toBe("另见 8 秒；另见 16 秒");
    expect(record.framesAudio).toMatchObject({ durationSec: 20, framesFps: 0.5, frameCount: 10, audio: { escalated: false }, frames: { status: "read", mergeLog: { boardsIn: 3, boardsOut: 1, chartsIn: 3, chartsOut: 1 } } });
    expect(record.framesAudio!.frames.batches.map((b) => [b.firstSec, b.lastSec, b.frameCount])).toEqual([[0, 6, 4], [8, 14, 4], [16, 18, 2]]);
    expect(record.safety?.video).toContain("被拦截（SAFETY）");
    // 请求体：音频与静帧都是 gs:// fileData（临时前缀），不内联 base64；每帧前一行时间标注；音轨请求要时间戳
    const audioReq = h.requests[1]!.body;
    expect(audioReq.contents[0].parts[0].fileData).toEqual({ fileUri: expect.stringMatching(/^gs:\/\/test-bucket\/course-lecture-read-tmp\/course01\/course01-L01-s000\/g1700000000000001\/.+\/audio\.mp3$/), mimeType: "audio/mpeg" });
    expect(audioReq.generationConfig.audioTimestamp).toBe(true);
    expect(Object.keys(audioReq.generationConfig.responseSchema.properties)).toEqual(["transcript"]);
    const framesReq = h.requests[2]!.body;
    expect(framesReq.contents[0].parts.slice(0, 2)).toEqual([{ text: "[静帧 0 秒]" }, { fileData: { fileUri: expect.stringMatching(/\/frames\/f00000\.jpg$/), mimeType: "image/jpeg" } }]);
    expect(Object.keys(framesReq.generationConfig.responseSchema.properties)).toEqual(["boards", "charts"]);
    expect(JSON.stringify(h.requests.map((r) => r.body))).not.toMatch(/inlineData|base64/);
    // 临时媒体：10 帧 + 1 音轨，全部在临时根目录下，读完全部清掉；证据 JSON 一个都不在清理名单里
    expect(h.media.uploads).toHaveLength(11);
    expect(h.media.deleted.slice().sort()).toEqual(h.media.uploads.slice().sort());
    expect(h.media.deleted.every((n) => n.startsWith("course-lecture-read-tmp/") && !n.endsWith(".json"))).toBe(true);
    expect(Array.from(h.store.keys()).every((k) => k.startsWith("course-lecture-read/"))).toBe(true);
    // 媒体清单证据：每个对象的字节与 SHA-256
    const manifest = JSON.parse(Array.from(h.store.entries()).find(([k]) => k.endsWith("-frames-audio-media.json"))![1]);
    expect(manifest.frames).toHaveLength(10);
    expect(manifest.frames[1]).toMatchObject({ atSec: 2, bytes: 1000, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
    // 日志不打正文
    expect(h.logs.join("\n")).not.toContain("伤灾");
  });

  it("音轨转写被 SAFETY 拦截 → 换升级模型再试一次成功；证据名带 -escalated", async () => {
    const h = harness(router({ "video@gemini-3.9-flash": blocked, "audio@gemini-3.9-flash": blocked }));
    const { record } = await readCourseLectureSegment(task(), settings(), h.deps);
    expect(fetchKinds(h)).toEqual(["video@gemini-3.9-flash", "audio@gemini-3.9-flash", "audio@gemini-4-hydrogen", "frames@gemini-3.9-flash"]);
    expect(names(h)).toContain("save:audio-safety-blocked");
    expect(names(h)).toContain("save:audio-escalated-vertex-shot1-decoded");
    expect(record).toMatchObject({ readMode: "frames-audio", framesAudio: { audio: { model: "gemini-4-hydrogen", escalated: true } } });
    expect(record.modelSource).toContain("safetyEscalation:gemini-4-hydrogen");
  });

  it("音轨两次都被拦 → 该片失败（写清每一步结果），不再读帧；临时媒体照清", async () => {
    const h = harness(router({ "video@gemini-3.9-flash": blocked, "audio@gemini-3.9-flash": blocked, "audio@gemini-4-hydrogen": blocked }));
    const error = await readCourseLectureSegment(task(), settings(), h.deps).catch((e) => e);
    expect(error).toMatchObject({ name: "CourseLectureSegmentFailed", terminal: true });
    expect(error.reasonZh).toMatch(/整段直读（gemini-3\.9-flash）被拦截（SAFETY）.*音轨转写仍被安全拦截：audio（gemini-3\.9-flash）被拦截（SAFETY）；audio-escalated（gemini-4-hydrogen）被拦截（SAFETY）；该片记失败/);
    expect(fetchKinds(h).some((k) => k.startsWith("frames"))).toBe(false);
    expect(Array.from(h.store.keys()).some((k) => k.endsWith("parsed.json"))).toBe(false);
    expect(names(h).at(-1)).toBe("save:frames-audio-failed");
    expect(h.media.deleted).toHaveLength(11);
  });

  it("静帧两次都被拦 → 保留逐字稿、boards / charts 置空、failuresZh 注明画面未读、degraded 而非 failed；不再发后续批", async () => {
    const h = harness(router({ "video@gemini-3.9-flash": blocked, "frames@gemini-3.9-flash": blocked, "frames@gemini-4-hydrogen": blocked }));
    const { record } = await readCourseLectureSegment(task(), settings({ framesFallbackMaxFramesPerRequest: 4 }), h.deps);
    expect(fetchKinds(h)).toEqual(["video@gemini-3.9-flash", "audio@gemini-3.9-flash", "frames@gemini-3.9-flash", "frames@gemini-4-hydrogen"]);
    expect(names(h)).toEqual(expect.arrayContaining(["save:frames-b1of3-safety-blocked", "save:frames-b1of3-escalated-safety-blocked", "save:frames-unread", "save:parsed"]));
    expect(record).toMatchObject({ readMode: "frames-audio", degraded: "frames_unread", counts: { transcript: 2, boards: 0, charts: 0 }, framesAudio: { frames: { status: "unread", unread: { fromBatch: 0, toBatch: 2, fromSec: 0, toSec: 18, frameCount: 10 } } } });
    expect(record.failuresZh.some((f) => f.startsWith("画面未读：第 1–3 批（0–18 秒）静帧仍被安全拦截") && f.endsWith("boards / charts 为空"))).toBe(true);
  });

  it("safetyEscalationModel 置空：被拦即按拦截处理，不发升级请求", async () => {
    const h = harness(router({ "video@gemini-3.9-flash": blocked, "audio@gemini-3.9-flash": blocked }));
    const error = await readCourseLectureSegment(task(), settings({ safetyEscalationModel: "" }), h.deps).catch((e) => e);
    expect(error.reasonZh).toContain("未配置升级模型");
    expect(fetchKinds(h)).toEqual(["video@gemini-3.9-flash", "audio@gemini-3.9-flash"]);
  });

  it("非 SAFETY 失败不触发抽帧读法：HTTP 400、写坏、其它拦截（PROHIBITED_CONTENT）", async () => {
    for (const script of [
      () => ({ status: 400, body: '{"error":{"message":"bad"}}' }),
      () => ({ body: sse("{坏") }),
      () => ({ body: sse("{}", { finishReason: "PROHIBITED_CONTENT" }) }),
    ]) {
      const h = harness(() => script());
      await expect(readCourseLectureSegment(task(), settings(), h.deps)).rejects.toThrow();
      expect(h.media.extracted).toBe(0);
      expect(fetchKinds(h).every((k) => k.startsWith("video"))).toBe(true);
      expect(names(h).some((n) => n.includes("safety-blocked"))).toBe(false);
    }
  });

  it("读法里的步骤遇到非 SAFETY 失败：照原口径记失败，不升级", async () => {
    const h = harness(router({ "video@gemini-3.9-flash": blocked, "audio@gemini-3.9-flash": () => ({ status: 400, body: '{"error":{"message":"bad"}}' }) }));
    const error = await readCourseLectureSegment(task(), settings(), h.deps).catch((e) => e);
    expect(error.reasonZh).toMatch(/音轨转写全部通道失败：vertex（HTTP 400：bad）/);
    expect(error.terminal).toBe(false);
    expect(fetchKinds(h)).toEqual(["video@gemini-3.9-flash", "audio@gemini-3.9-flash"]);
  });
});

describe("SAFETY 读法：续跑与进度", () => {
  const listing = [`${P}course01-L01-s000.mp4`, `${P}course01-L01-s001.mp4`, `${P}course01-L01-s002.mp4`];
  const keyOf = (stem: string) => courseLectureSegmentKeyPrefix({ course: "course01", stem, generation: "1700000000000001", model: "gemini-3.9-flash", fps: 3 });
  const withListing = (h: Harness) => {
    const fromStore = h.deps.listObjectNames;
    h.deps.listObjectNames = async (prefix) => (prefix === P ? listing : fromStore(prefix));
  };

  it("续跑：此前整段被 SAFETY 拦截的片（新旧两种证据）自动跳过整段直读走抽帧读法；progress 统计各读法", async () => {
    const h = harness(router(), {
      seed: {
        // 改版前的拦截证据（无步骤前缀）
        [`${keyOf("course01-L01-s000")}/attempts/20261202T000000-aaaa1111/003-vertex-shot1-rejected.json`]: { route: "vertex", model: "gemini-3.9-flash", reasonZh: "被拦截（SAFETY）" },
        // 改版后的拦截标记
        [`${keyOf("course01-L01-s001")}/attempts/20261203T000000-bbbb2222/004-video-safety-blocked.json`]: { step: "video", model: "gemini-3.9-flash", reasonZh: "被拦截（SAFETY）" },
      },
    });
    withListing(h);
    const outcome = await runCourseLectureRead(courseLectureReadConfigSchema.parse({ course: "course01", mode: "run" }), { runId: "s1", deps: h.deps });
    const videoReqs = h.requests.filter((r) => kindOf(r.body) === "video");
    expect(videoReqs).toHaveLength(1);
    expect(JSON.stringify(videoReqs[0]!.body)).toContain("course01-L01-s002.mp4");
    expect(outcome.totals).toMatchObject({ done: 3, failed: 0, readModes: { video: 1, "frames-audio": 2 } });
    expect(h.progress.at(-1)!.value.segments.map((r: any) => [r.stem, r.readMode])).toEqual([
      ["course01-L01-s000", "frames-audio"], ["course01-L01-s001", "frames-audio"], ["course01-L01-s002", "video"],
    ]);
    expect(Array.from(h.store.keys()).filter((k) => k.endsWith("-video-skipped-prior-safety.json"))).toHaveLength(2);
  });

  it("点名重读（segments）：从整段直读重新开始，再被拦才走抽帧读法", async () => {
    const h = harness(router({ "video@gemini-3.9-flash": blocked }), {
      seed: { [`${keyOf("course01-L01-s001")}/attempts/20261203T000000-bbbb2222/004-video-safety-blocked.json`]: { reasonZh: "被拦截（SAFETY）" } },
    });
    withListing(h);
    const outcome = await runCourseLectureRead(courseLectureReadConfigSchema.parse({ course: "course01", mode: "run", segments: ["course01-L01-s001"] }), { runId: "s2", deps: h.deps });
    expect(fetchKinds(h).slice(0, 2)).toEqual(["video@gemini-3.9-flash", "audio@gemini-3.9-flash"]);
    expect(outcome.totals.readModes).toEqual({ video: 0, "frames-audio": 1 });
  });

  it("degraded（画面未读）计入 done 与 degraded，不算 failed", async () => {
    const h = harness(router({ "video@gemini-3.9-flash": blocked, "frames@gemini-3.9-flash": blocked, "frames@gemini-4-hydrogen": blocked }));
    withListing(h);
    const outcome = await runCourseLectureRead(courseLectureReadConfigSchema.parse({ course: "course01", mode: "run", segments: ["course01-L01-s000"] }), { runId: "s3", deps: h.deps });
    expect(outcome.totals).toMatchObject({ done: 1, failed: 0, degraded: 1, readModes: { "frames-audio": 1 } });
  });
});

/* ────────────────── 审查补测（8409ec5 之后） ────────────────── */

const sseRaw = (chunk: unknown) => `data: ${JSON.stringify(chunk)}\r\n\r\n`;
const evidence = (h: Harness, suffix: string) => Array.from(h.store.entries()).filter(([k]) => k.endsWith(suffix)).map(([, v]) => JSON.parse(v));

describe("审查补测：触发条件", () => {
  it("promptFeedback.blockReason=SAFETY（无候选）也触发抽帧读法", async () => {
    const h = harness(router({ "video@gemini-3.9-flash": () => ({ body: sseRaw({ promptFeedback: { blockReason: "SAFETY" }, usageMetadata: { promptTokenCount: 100, totalTokenCount: 100 } }) }) }));
    const { record } = await readCourseLectureSegment(task(), settings(), h.deps);
    expect(record.readMode).toBe("frames-audio");
    expect(record.safety?.video).toContain("被拦截（SAFETY）");
  });

  it("小写 safety 触发；SAFETY 夹带 PROHIBITED_CONTENT 不触发且 terminal", async () => {
    const lower = harness(router({ "video@gemini-3.9-flash": () => ({ body: sse("{}", { finishReason: "safety" }) }) }));
    expect((await readCourseLectureSegment(task(), settings(), lower.deps)).record.readMode).toBe("frames-audio");
    const mixed = harness(() => ({ body: sseRaw({ candidates: [{ content: { parts: [{ text: "" }] }, finishReason: "SAFETY" }], promptFeedback: { blockReason: "PROHIBITED_CONTENT" } }) }));
    await expect(readCourseLectureSegment(task(), settings(), mixed.deps)).rejects.toMatchObject({ terminal: true });
    expect(mixed.media.extracted).toBe(0);
  });

  it("PROHIBITED_CONTENT：terminal，不抽帧", async () => {
    const h = harness(() => ({ body: sse("{}", { finishReason: "PROHIBITED_CONTENT" }) }));
    const error = await readCourseLectureSegment(task(), settings(), h.deps).catch((e) => e);
    expect(error).toMatchObject({ terminal: true });
    expect(error.reasonZh).toContain("不换通道绕审核");
    expect(h.media.extracted).toBe(0);
  });

  it("不同 keyPrefix（换了 fps / 模型）的拦截证据不生效：照常先整段直读", async () => {
    const otherFps = courseLectureSegmentKeyPrefix({ course: "course01", stem: "course01-L01-s000", generation: "1700000000000001", model: "gemini-3.9-flash", fps: 2 });
    const otherModel = courseLectureSegmentKeyPrefix({ course: "course01", stem: "course01-L01-s000", generation: "1700000000000001", model: "gemini-3.5-flash", fps: 3 });
    const h = harness(router(), {
      seed: {
        [`${otherFps}/attempts/20261203T000000-aaaa1111/004-video-safety-blocked.json`]: { reasonZh: "被拦截（SAFETY）" },
        [`${otherModel}/attempts/20261203T000000-bbbb2222/003-vertex-shot1-rejected.json`]: { reasonZh: "被拦截（SAFETY）" },
      },
    });
    const fromStore = Array.from(h.store.keys());
    h.deps.listObjectNames = async (prefix) => (prefix === P ? [`${P}course01-L01-s000.mp4`] : fromStore.filter((k) => k.startsWith(prefix)));
    const outcome = await runCourseLectureRead(courseLectureReadConfigSchema.parse({ course: "course01", mode: "run" }), { runId: "k1", deps: h.deps });
    expect(fetchKinds(h)).toEqual(["video@gemini-3.9-flash"]);
    expect(outcome.totals.readModes).toEqual({ video: 1, "frames-audio": 0 });
  });
});

describe("审查补测：证据与降级", () => {
  it("第 2 批才被拦：第 1 批条目保留、其 decoded 证据在；frames-unread 记 batchesReadBeforeBlock=1 与未读区间；parsed 写每批原始条数", async () => {
    let framesCalls = 0;
    const base = router();
    const h = harness((url, raw) => {
      const body = JSON.parse(raw);
      if (kindOf(body) === "video") return blocked();
      if (kindOf(body) === "frames") { framesCalls += 1; if (framesCalls >= 2) return blocked(); }
      return base(url, raw);
    });
    const { record } = await readCourseLectureSegment(task(), settings({ framesFallbackMaxFramesPerRequest: 4 }), h.deps);
    expect(fetchKinds(h)).toEqual(["video@gemini-3.9-flash", "audio@gemini-3.9-flash", "frames@gemini-3.9-flash", "frames@gemini-3.9-flash", "frames@gemini-4-hydrogen"]);
    expect(record).toMatchObject({ degraded: "frames_unread", counts: { transcript: 2, boards: 1, charts: 1 } });
    expect((record.result as any).boards).toEqual([{ atSec: 0, endSec: 6, kind: "幻灯片", text: "伤灾  应期", note: "" }]);
    expect(record.framesAudio!.frames).toMatchObject({ status: "partial", unread: { fromBatch: 1, toBatch: 2, fromSec: 8, toSec: 18, frameCount: 6 } });
    expect(record.framesAudio!.frames.batches.map((b) => b.decodedCounts)).toEqual([{ boards: 1, charts: 1 }]);
    expect(record.failuresZh.some((f) => /^画面未读：第 2–3 批（8–18 秒）.*已读第 1–1 批的板书与命盘保留$/.test(f))).toBe(true);
    expect(evidence(h, "-frames-b1of3-vertex-shot1-decoded.json")).toHaveLength(1);
    const unread = evidence(h, "-frames-unread.json")[0];
    expect(unread).toMatchObject({ batchesReadBeforeBlock: 1, unreadBatches: { from: 2, to: 3, total: 3, fromSec: 8, toSec: 18 }, readBatchDecodedCounts: [{ batch: 1, boards: 1, charts: 1 }] });
    // 升级记录累计不被覆盖
    expect(record.framesAudio!.frames.safetyZh).toHaveLength(2);
  });

  it("备用步骤写坏后同通道修复一次：两份 raw 都保留", async () => {
    let audioCalls = 0;
    const base = router();
    const h = harness((url, raw) => {
      const body = JSON.parse(raw);
      if (kindOf(body) === "video") return blocked();
      if (kindOf(body) === "audio" && (audioCalls += 1) === 1) return { body: sse("{坏") };
      return base(url, raw);
    });
    const { record } = await readCourseLectureSegment(task(), settings(), h.deps);
    expect(record.readMode).toBe("frames-audio");
    expect(names(h)).toEqual(expect.arrayContaining(["save:audio-vertex-shot1-raw", "save:audio-vertex-shot1-rejected", "save:audio-vertex-shot2-repair-raw", "save:audio-vertex-shot2-repair-decoded"]));
    // 写坏那一发的流原文（正文被拆在两个 SSE 片里）与修复那一发的流原文各自独立保留
    expect(evidence(h, "-audio-vertex-shot1-raw.json")[0].rawStream).toContain('"text":"坏"');
    expect(evidence(h, "-audio-vertex-shot2-repair-raw.json")[0].rawStream).toContain("伤灾应期");
  });

  it("音轨两次被拦：audio 与 audio-escalated 的 raw / rejected / safety-blocked 证据都在", async () => {
    const h = harness(router({ "video@gemini-3.9-flash": blocked, "audio@gemini-3.9-flash": blocked, "audio@gemini-4-hydrogen": blocked }));
    await expect(readCourseLectureSegment(task(), settings(), h.deps)).rejects.toMatchObject({ terminal: true });
    for (const step of ["audio", "audio-escalated"]) {
      expect(names(h)).toEqual(expect.arrayContaining([`save:${step}-vertex-shot1-raw`, `save:${step}-vertex-shot1-rejected`, `save:${step}-safety-blocked`]));
    }
    expect(evidence(h, "-audio-escalated-safety-blocked.json")[0]).toMatchObject({ model: "gemini-4-hydrogen", reasonZh: "被拦截（SAFETY）" });
  });

  it("抽帧 / 导出音轨失败：留 frames-audio-media-failed，reasonZh 带整段被拦前因，总用量含被拦那次直读", async () => {
    const h = harness(router({ "video@gemini-3.9-flash": blocked }));
    h.deps.framesMedia!.extractAudio = async () => { throw new Error("ffmpeg 退出码 1：媒体数据体损坏或不可解码"); };
    const error = await readCourseLectureSegment(task(), settings(), h.deps).catch((e) => e);
    expect(error).toMatchObject({ name: "CourseLectureSegmentFailed", terminal: false });
    expect(error.reasonZh).toBe("整段直读（gemini-3.9-flash）被拦截（SAFETY）；抽帧 / 导出音轨失败：ffmpeg 退出码 1：媒体数据体损坏或不可解码");
    expect(error.totalUsage.inputTokens).toBe(60000);
    expect(names(h).at(-1)).toBe("save:frames-audio-media-failed");
    expect(h.media.uploads).toHaveLength(0);
  });

  it("上传失败：留 frames-audio-upload-failed，已传的临时媒体照清", async () => {
    const h = harness(router({ "video@gemini-3.9-flash": blocked }));
    const uploads: string[] = [];
    h.deps.framesMedia!.uploadTemp = async (name) => { if (uploads.length === 3) throw new Error("gcs_upload_failed:503"); uploads.push(name); };
    const error = await readCourseLectureSegment(task(), settings(), h.deps).catch((e) => e);
    expect(error.reasonZh).toBe("整段直读（gemini-3.9-flash）被拦截（SAFETY）；临时媒体上传失败：gcs_upload_failed:503");
    expect(evidence(h, "-frames-audio-upload-failed.json")[0]).toMatchObject({ uploadedCount: 3, frameCount: 10 });
    expect(h.media.deleted.slice().sort()).toEqual(uploads.slice().sort());
  });

  it("分片时长超过 maxSegmentSec：立即报错留证据，不抽帧", async () => {
    const h = harness(router({ "video@gemini-3.9-flash": blocked }));
    h.deps.framesMedia!.probeDurationSec = async () => 400;
    const error = await readCourseLectureSegment(task(), settings(), h.deps).catch((e) => e);
    expect(error.reasonZh).toContain("分片时长 400 秒无效或超过本段上限 maxSegmentSec=330 秒，不抽帧");
    expect(h.media.extracted).toBe(0);
    expect(evidence(h, "-frames-audio-media-failed.json")[0]).toMatchObject({ durationSec: 400 });
  });

  it("签名 URL 不进证据、failuresZh、日志（ffmpeg 错误原文含 V4 签名时的第二道脱敏）", async () => {
    const signed = "https://storage.googleapis.com/test-bucket/course-materials/course01/course01-L01-s000.mp4?X-Goog-Algorithm=GOOG4-RSA-SHA256&X-Goog-Credential=svc%40p.iam.gserviceaccount.com%2F20261203&X-Goog-Signature=deadbeefcafe";
    const h = harness(router({ "video@gemini-3.9-flash": blocked }));
    h.deps.framesMedia!.extractFrames = async () => { throw new Error(`Command failed: ffmpeg -i ${signed} -vf fps=0.5\n[in#0] Error opening input file ${signed}. X-Goog-Signature=deadbeefcafe`); };
    const error = await readCourseLectureSegment(task(), settings(), h.deps).catch((e) => e);
    const leaks = /https?:\/\/|X-Goog-Credential|X-Goog-Signature|deadbeefcafe/;
    expect(error.reasonZh).toContain("<signed-url>");
    expect(error.reasonZh).not.toMatch(leaks);
    expect(error.failuresZh.join("\n")).not.toMatch(leaks);
    expect(Array.from(h.store.values()).join("\n")).not.toMatch(leaks);
    expect(h.logs.join("\n")).not.toMatch(leaks);
  });

  it("跨步骤对账真能拦下：合并静默丢一条 → frames-audio-count-mismatch 证据 + 失败，不写 parsed", async () => {
    mergeHook.dropOneBoard = true;
    try {
      const h = harness(router({ "video@gemini-3.9-flash": blocked }));
      const error = await readCourseLectureSegment(task(), settings({ framesFallbackMaxFramesPerRequest: 4 }), h.deps).catch((e) => e);
      expect(error.reasonZh).toContain("条数对账不一致：boards 应为 1 条（原始 decoded 推算），合成后 0 条");
      expect(evidence(h, "-frames-audio-count-mismatch.json")[0]).toMatchObject({ audioDecoded: 2, batchDecoded: [{ batch: 1, boards: 1, charts: 1 }, { batch: 2, boards: 1, charts: 1 }, { batch: 3, boards: 1, charts: 1 }] });
      expect(Array.from(h.store.keys()).some((k) => k.endsWith("parsed.json"))).toBe(false);
    } finally {
      mergeHook.dropOneBoard = false;
    }
  });
});

describe("缺省模型（2026-12-17 起 Hydrogen）", () => {
  it("未设 env / config.model：主读取全局缺省 Hydrogen，与升级缺省相同 → 不升级（设计如此）", () => {
    const resolved = resolveCourseLectureSettings(courseLectureReadConfigSchema.parse({ course: "course01", mode: "run" }), {});
    expect(resolved).toMatchObject({ model: GEMINI_DEFAULT_MODEL_FALLBACK, modelSource: "fallback", safetyEscalationModel: null });
    expect(GEMINI_DEFAULT_MODEL_FALLBACK).toBe(COURSE_LECTURE_SAFETY_ESCALATION_MODEL_DEFAULT);
  });
  it("升级模型写成被取代型号（3.8 Flash）→ 本次调用改送 Hydrogen 并告警（站长 2026-12-17）", () => {
    const warn = vi.fn();
    const resolved = resolveCourseLectureSettings(
      courseLectureReadConfigSchema.parse({ course: "course01", mode: "run", safetyEscalationModel: "gemini-3.8-flash" }), MAIN_MODEL_ENV, warn,
    );
    expect(resolved.safetyEscalationModel).toBe("gemini-4-hydrogen");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("已由新型号取代"));
  });
  it("显式主读样本与升级缺省不同 → 保留升级模型", () => {
    expect(settings()).toMatchObject({ model: MAIN_MODEL, modelSource: "COURSE_LECTURE_READ_MODEL", safetyEscalationModel: COURSE_LECTURE_SAFETY_ESCALATION_MODEL_DEFAULT });
  });
});
