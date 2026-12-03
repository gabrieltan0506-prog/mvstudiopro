import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildCourseLectureChartFfmpegArgs,
  runCourseLectureCharts,
  type CourseLectureChartItemRecord,
  type CourseLectureChartsMediaDeps,
  type CourseLectureChartsRunnerDeps,
} from "./courseLectureChartsRunner";
import type { CourseLectureCallDeps, CourseLectureFetchResponse } from "./courseLectureReadRunner";
import {
  COURSE_LECTURE_CHARTS_THUMB_HEIGHT,
  COURSE_LECTURE_CHARTS_THUMB_WIDTH,
  courseLectureChartsConfigSchema,
  groupCourseLectureChartFrames,
  splitCourseLectureThumbs,
  type CourseLectureChartReading,
} from "../../shared/courseLectureCharts";

/* 全部为虚构数据：命例 id、命盘均为测试编造。 */
const BUCKET = "test-bucket";
const STEM = "bazi44-L09-s005";
const gz = (s: string) => ({ stem: s[0]!, branch: s[1]! });
const chart = (p: [string, string, string, string]): CourseLectureChartReading => ({
  position: "全屏", label: "例", gender: "乾造", pillars: { year: gz(p[0]), month: gz(p[1]), day: gz(p[2]), hour: gz(p[3]) },
  dayun: [], liunian: [], birthText: "", ageText: "", verbatimText: p.join(" "), note: "",
});
const CHART_A = chart(["甲子", "丙寅", "戊辰", "壬子"]);
const CHART_B = chart(["乙丑", "戊寅", "庚午", "丙子"]);

function sse(text: string, finishReason = "STOP"): string {
  const chunks = [
    { candidates: [{ content: { parts: [{ text: "思考…", thought: true }] } }] },
    { candidates: [{ content: { parts: [{ text }] }, finishReason }], usageMetadata: { promptTokenCount: 1500, candidatesTokenCount: 200, thoughtsTokenCount: 300, totalTokenCount: 2000, promptTokensDetails: [{ modality: "IMAGE", tokenCount: 1120 }, { modality: "TEXT", tokenCount: 380 }] } },
  ];
  return chunks.map((c) => `data: ${JSON.stringify(c)}\r\n\r\n`).join("");
}
function response(body: string): CourseLectureFetchResponse {
  const bytes = new TextEncoder().encode(body);
  let done = false;
  return {
    status: 200, headers: { get: () => null }, text: async () => body,
    body: { getReader: () => ({ read: async () => { if (done) return { done: true }; done = true; return { done: false, value: bytes }; } }) },
  };
}

/** 窗口内 8 帧：0–1 无盘封面、2–5 命盘 A、6–7 命盘 B（缩略图用不同灰度表示画面）。 */
const DEFAULT_SCENE: ReadonlyArray<string> = ["cover", "cover", "A", "A", "A", "A", "B", "B"];
const FILL: Record<string, number> = { cover: 10, A: 120, B: 220 };

type Opts = {
  scene?: ReadonlyArray<string>;
  read400?: boolean;
  screenBad?: boolean;
  safetyFrame?: number;
  existing?: Map<string, string>;
};
function harness(opts: Opts = {}) {
  const SCENE = opts.scene ?? DEFAULT_SCENE;
  const store = opts.existing ?? new Map<string, string>();
  const requests: Array<{ url: string; body: any }> = [];
  const events: string[] = [];
  const uploads: string[] = [];
  const deleted: string[] = [];
  let disposed = 0;
  const frameOf = (uri: string) => Number(/f(\d{5})\.png$/.exec(uri)![1]);
  const call: CourseLectureCallDeps = {
    fetch: vi.fn(async (url: string, init) => {
      const body = JSON.parse(init.body);
      requests.push({ url, body });
      const parts = body.contents[0].parts as Array<Record<string, any>>;
      if (body.generationConfig.responseSchema.properties.frames) {
        const ids = parts.filter((p) => typeof p.text === "string" && p.text.startsWith("[F")).map((p) => /\[(F\d{4})/.exec(p.text)![1]!);
        let prevScene = "";
        const frames = ids.map((id) => {
          const scene = SCENE[Number(id.slice(1))]!;
          const hasChart = scene !== "cover";
          const row = { frameId: id, hasChart, chartCount: hasChart ? 1 : 0, sameChartsAsPrevious: hasChart && prevScene === scene };
          if (hasChart) prevScene = scene;
          return row;
        });
        return response(sse(JSON.stringify({ frames: opts.screenBad ? frames.slice(1) : frames })));
      }
      if (opts.read400) {
        const err = { error: { code: 400, message: "Request contains an invalid argument. ref https://storage.test/x?X-Goog-Signature=SECRET", status: "INVALID_ARGUMENT" } };
        const text = JSON.stringify(err);
        const bytes = new TextEncoder().encode(text);
        let sent = false;
        return { status: 400, headers: { get: () => null }, text: async () => text, body: { getReader: () => ({ read: async () => { if (sent) return { done: true }; sent = true; return { done: false, value: bytes }; } }) } };
      }
      const frame = frameOf(parts[0]!.fileData.fileUri);
      const model = /models\/([^:]+):/.exec(url)![1];
      if (frame === opts.safetyFrame && model === "gemini-3.8-flash") return response(sse("", "SAFETY"));
      return response(sse(JSON.stringify({ charts: [SCENE[frame] === "B" ? CHART_B : CHART_A] })));
    }),
    vertexAuthHeaders: async () => ({ Authorization: "Bearer test" }),
    vertexProjectId: () => "test-project",
    vertexLocation: "global",
    evolinkBaseUrl: "https://evolink.test",
    evolinkApiKey: () => "",
    vertexConfigured: () => true,
    signGsUri: (g) => `https://signed.test/${g.slice(5)}?X-Goog-Signature=abc`,
    sleep: async () => {},
    now: () => Date.now(),
  };
  const chartsMedia: CourseLectureChartsMediaDeps = {
    probeDurationSec: async () => 300.4,
    extractWindowFrames: async ({ fps, windowSec, format, thumbWidth, thumbHeight }) => {
      expect(format).toBe("png");
      const n = Math.ceil(windowSec * fps);
      expect(n).toBe(SCENE.length);
      const frames = SCENE.map((scene, i) => {
        const buffer = Buffer.from(`png-${scene}-${i}`);
        return { bytes: buffer.length, sha256: createHash("sha256").update(buffer).digest("hex"), read: async () => buffer };
      });
      const thumbs = Buffer.concat(SCENE.map((scene) => Buffer.alloc(thumbWidth * thumbHeight, FILL[scene]!)));
      return { frames, thumbs, dispose: async () => { disposed += 1; } };
    },
    uploadTemp: async (name) => { uploads.push(name); },
    deleteTemp: async (names) => { deleted.push(...names); },
  };
  const logs: string[] = [];
  const deps: CourseLectureChartsRunnerDeps = {
    env: {},
    bucket: BUCKET,
    listObjectNames: async (prefix) => (prefix === "course-materials/bazi44/" ? [`course-materials/bazi44/${STEM}.mp4`] : Array.from(store.keys()).filter((k) => k.startsWith(prefix))),
    statObject: async () => ({ generation: "1700000000000009", byteLength: 99 }),
    objectExists: async (name) => store.has(name),
    saveEvidence: async (objectName, value) => {
      if (store.has(objectName)) throw new Error(`证据已存在，拒绝覆盖：${objectName}`);
      const text = JSON.stringify(value);
      store.set(objectName, text);
      events.push(objectName.replace(/^.*\//, "").replace(/^\d{3}-/, "").replace(/\.json$/, ""));
      return { objectName, bytes: Buffer.byteLength(text), sha256: createHash("sha256").update(text).digest("hex") };
    },
    readJson: async (name) => JSON.parse(store.get(name)!),
    writeProgress: async () => {},
    call,
    chartsMedia,
    log: (line) => logs.push(line),
  };
  return { store, requests, events, uploads, deleted, deps, logs, disposed: () => disposed };
}

const config = (extra: Record<string, unknown> = {}) => courseLectureChartsConfigSchema.parse({
  course: "bazi44", mode: "charts", tasks: [{ stem: STEM, startSec: 12, endSec: 20, caseId: "demo-c1" }], ...extra,
});

describe("命盘细读：单项全流程", () => {
  it("抽帧 → 去重 → 预筛（LOW）→ 每段同盘取帧细读（HIGH）→ item.json → 命例 verified；证据只增、临时媒体清理", async () => {
    const h = harness();
    const outcome = await runCourseLectureCharts(config(), { runId: "t1", deps: h.deps });
    expect(outcome.totals).toMatchObject({ total: 1, done: 1, failed: 0 });
    expect(outcome.verdicts).toEqual({ verified: 1, partial: 0, unresolved: 0 });
    // 证据顺序：媒体清单 → 预筛 request/raw/decoded → 计划 → 每帧细读 request/raw/decoded → item → 命例结论 → 汇总
    expect(h.events.slice(0, 5)).toEqual(["charts-media", "screen-b1of1-vertex-shot1-request", "screen-b1of1-vertex-shot1-raw", "screen-b1of1-vertex-shot1-decoded", "charts-plan"]);
    expect(h.events.filter((e) => /^read-f\d{5}-vertex-shot1-raw$/.test(e))).toEqual(["read-f00002-vertex-shot1-raw", "read-f00004-vertex-shot1-raw", "read-f00005-vertex-shot1-raw", "read-f00006-vertex-shot1-raw", "read-f00007-vertex-shot1-raw"]);
    expect(h.events.slice(-3)).toEqual(["item", "demo-c1", "charts-summary"]);
    // 预筛只送 3 组代表帧；细读每次单张原图（gs:// PNG），只走 Vertex
    const screen = h.requests[0]!;
    expect(screen.url).toContain("aiplatform.googleapis.com");
    expect(screen.body.generationConfig.thinkingConfig.thinkingLevel).toBe("LOW");
    expect(screen.body.contents[0].parts.filter((p: any) => p.fileData).map((p: any) => p.fileData.mimeType)).toEqual(["image/png", "image/png", "image/png"]);
    expect(screen.body.contents[0].parts[0].text).toBe("[F0000 · 12 秒]");
    const read = h.requests[1]!;
    expect(read.body.generationConfig.thinkingConfig.thinkingLevel).toBe("HIGH");
    expect(read.body.contents[0].parts).toHaveLength(2);
    expect(read.body.contents[0].parts[0].fileData.fileUri).toMatch(/^gs:\/\/test-bucket\/course-lecture-read-tmp\/bazi44\/bazi44-L09-s005\/g1700000000000009\/.+\/charts\/f00002\.png$/);
    expect(h.requests).toHaveLength(6);
    // item.json：条数对账字段
    const itemName = Array.from(h.store.keys()).find((k) => k.endsWith("/item.json"))!;
    expect(itemName).toContain("course-lecture-read/bazi44/chart-reread/demo-c1/bazi44-L09-s005-12-20/g1700000000000009/gemini-3.8-flash-fps1-png-c2/");
    const item = JSON.parse(h.store.get(itemName)!) as CourseLectureChartItemRecord;
    expect(item.counts).toEqual({ framesExtracted: 8, thumbs: 8, groups: 3, screenedGroups: 3, unscreenedGroups: 0, chartGroups: 2, runs: 2, detailPlanned: 5, detailRead: 5, detailSafety: 0, chartsRead: 5 });
    expect(item.reads.map((r) => r.atSec)).toEqual([14, 16, 17, 18, 19]);
    // 命例结论：主盘 A（3 帧），另一张盘 B 单列
    const verdict = JSON.parse(h.store.get("course-lecture-read/bazi44/runs/t1/charts/demo-c1.json")!);
    expect(verdict).toMatchObject({ verdict: "verified", counts: { readings: 5, primary: 3, others: 2, unassigned: 0, framesRead: 3 + 2 } });
    expect(verdict.primary.positions["month.stem"].distribution["丙"].frames).toEqual([`${STEM}@14s`, `${STEM}@16s`, `${STEM}@17s`]);
    // 临时媒体：上传的全部删掉；本机抽帧目录 dispose；证据 JSON 从不在删除列表
    expect(h.deleted.slice().sort()).toEqual(h.uploads.slice().sort());
    expect(h.uploads).toHaveLength(7); // 代表帧 0、3、6 + 细读帧 2、4、5、7
    expect(h.deleted.every((n) => n.startsWith("course-lecture-read-tmp/") && !n.endsWith(".json"))).toBe(true);
    expect(h.disposed()).toBe(1);
    // 日志不写命盘内容
    expect(h.logs.join("\n")).not.toContain("丙寅");
  });

  it("某帧细读被 SAFETY 拦截：换升级模型再读一次，记 escalated", async () => {
    const h = harness({ safetyFrame: 4 });
    const outcome = await runCourseLectureCharts(config(), { runId: "t2", deps: h.deps });
    expect(outcome.verdicts.verified).toBe(1);
    const item = JSON.parse(Array.from(h.store.entries()).find(([k]) => k.endsWith("/item.json"))![1]) as CourseLectureChartItemRecord;
    const r = item.reads.find((x) => x.frameIndex === 4)!;
    expect(r).toMatchObject({ status: "read", step: { model: "gemini-4-hydrogen", escalated: true } });
    expect(h.events).toContain("read-f00004-safety-blocked");
  });

  it("预筛回条数不对：修复一次仍不对 → 该项失败、不写 item.json；命例记 unresolved 并注明未读成", async () => {
    const h = harness({ screenBad: true });
    const outcome = await runCourseLectureCharts(config(), { runId: "t3", deps: h.deps });
    expect(outcome.totals).toMatchObject({ failed: 1, done: 0 });
    expect(Array.from(h.store.keys()).some((k) => k.endsWith("/item.json"))).toBe(false);
    expect(h.events).toContain("screen-b1of1-vertex-shot2-repair-rejected");
    expect(h.events).toContain("charts-screen-failed");
    const verdict = JSON.parse(h.store.get("course-lecture-read/bazi44/runs/t3/charts/demo-c1.json")!);
    expect(verdict).toMatchObject({ verdict: "unresolved", incompleteItems: 1 });
    expect(h.deleted.slice().sort()).toEqual(h.uploads.slice().sort());
  });

  it("续跑：item.json 已在 → 不再抽帧、不调模型，直接用已有读数出结论（新 runId 另存结论）", async () => {
    const first = harness();
    await runCourseLectureCharts(config(), { runId: "t4a", deps: first.deps });
    const again = harness({ existing: first.store });
    const outcome = await runCourseLectureCharts(config(), { runId: "t4b", deps: again.deps });
    expect(outcome.totals).toMatchObject({ skipped: 1 });
    expect(again.requests).toHaveLength(0);
    expect(again.uploads).toHaveLength(0);
    expect(outcome.verdicts.verified).toBe(1);
    expect(again.store.has("course-lecture-read/bazi44/runs/t4b/charts/demo-c1.json")).toBe(true);
  });

  it("细读 HTTP 400：失败原因与日志带脱敏后的上游正文；rejected 证据记 bodyExcerpt；该项不写 item.json", async () => {
    const h = harness({ read400: true });
    const outcome = await runCourseLectureCharts(config(), { runId: "t7", deps: h.deps });
    expect(outcome.totals).toMatchObject({ failed: 1, done: 0 });
    expect(outcome.failures[0]!.reasonZh).toContain("vertex（HTTP 400：INVALID_ARGUMENT Request contains an invalid argument. ref <signed-url>）");
    expect(outcome.failures[0]!.reasonZh).not.toContain("SECRET");
    expect(h.logs.some((l) => l.includes("HTTP 400：INVALID_ARGUMENT Request contains an invalid argument"))).toBe(true);
    expect(h.logs.join("\n")).not.toContain("SECRET");
    const rejected = Array.from(h.store.entries()).find(([k]) => /read-f00002-vertex-shot1-rejected\.json$/.test(k))!;
    expect(JSON.parse(rejected[1]).bodyExcerpt).toBe("INVALID_ARGUMENT Request contains an invalid argument. ref <signed-url>");
    // raw 证据仍是上游原文（只增存证，不改写）
    const raw = Array.from(h.store.entries()).find(([k]) => /read-f00002-vertex-shot1-raw\.json$/.test(k))!;
    expect(JSON.parse(raw[1]).status).toBe(400);
    expect(Array.from(h.store.keys()).some((k) => k.endsWith("/item.json"))).toBe(false);
    expect(h.events).toContain("charts-read-failed");
  });

  it("预筛判定全部画面无命盘：不发细读、该项 done，命例标「时间窗内未见命盘」（unresolved，不当读成）", async () => {
    const h = harness({ scene: ["cover", "cover", "cover", "cover", "cover", "cover", "cover", "cover"] });
    const outcome = await runCourseLectureCharts(config(), { runId: "t8", deps: h.deps });
    expect(outcome.totals).toMatchObject({ done: 1, failed: 0 });
    expect(h.requests).toHaveLength(1);
    expect(outcome.cases).toEqual([expect.objectContaining({ caseId: "demo-c1", verdict: "unresolved", noChartInWindow: true })]);
    const verdict = JSON.parse(h.store.get("course-lecture-read/bazi44/runs/t8/charts/demo-c1.json")!);
    expect(verdict.reasonsZh[0]).toContain("时间窗内未见命盘");
    expect(verdict.items[0].noChartInWindow).toBe(true);
  });

  it("prepare：只核对分片与已有结果，写 plan.json，不抽帧不调模型", async () => {
    const h = harness();
    await runCourseLectureCharts(config(), { runId: "t5", deps: h.deps, prepareOnly: true });
    expect(h.requests).toHaveLength(0);
    expect(h.events).toEqual(["plan"]);
  });

  it("任务清单里的分片不存在：直接报错", async () => {
    const h = harness();
    await expect(runCourseLectureCharts(config({ tasks: [{ stem: "bazi44-L09-s099", startSec: 0, endSec: 5, caseId: "demo-c9" }] }), { runId: "t6", deps: h.deps })).rejects.toThrow("bazi44-l09-s099");
  });
});

/* ── 本机 ffmpeg 实测（有 ffmpeg 才跑）：同一套参数抽时间窗帧 + 缩略图，去重分组符合画面切换 ── */
const hasFfmpeg = (() => { try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); return true; } catch { return false; } })();

describe.skipIf(!hasFfmpeg)("本机 ffmpeg：时间窗抽帧与去重", () => {
  it("1–11 秒窗口每秒 1 帧：10 张原分辨率 PNG + 10 张缩略图；画面 4–8 秒出现方块 → 分成 3 组", () => {
    const dir = mkdtempSync(join(tmpdir(), "chart-ffmpeg-test-"));
    try {
      const src = join(dir, "src.mp4");
      execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x303030:s=320x180:r=25:d=12",
        "-vf", "drawbox=x=40:y=40:w=80:h=40:color=white:t=fill:enable='between(t,4,8)'", "-c:v", "libx264", "-pix_fmt", "yuv420p", src]);
      const out = join(dir, "out");
      execFileSync("mkdir", [out]);
      execFileSync("ffmpeg", buildCourseLectureChartFfmpegArgs({ inputUrl: src, startSec: 1, windowSec: 10, fps: 1, format: "png", outDir: out, thumbWidth: COURSE_LECTURE_CHARTS_THUMB_WIDTH, thumbHeight: COURSE_LECTURE_CHARTS_THUMB_HEIGHT }));
      const pngs = readdirSync(out).filter((n) => n.endsWith(".png")).sort();
      expect(pngs).toHaveLength(10);
      const head = readFileSync(join(out, pngs[0]!));
      expect([head.readUInt32BE(16), head.readUInt32BE(20)]).toEqual([320, 180]);
      const thumbs = splitCourseLectureThumbs(new Uint8Array(readFileSync(join(out, "thumbs.gray"))), COURSE_LECTURE_CHARTS_THUMB_WIDTH, COURSE_LECTURE_CHARTS_THUMB_HEIGHT);
      expect(thumbs).toHaveLength(10);
      const { groups } = groupCourseLectureChartFrames(thumbs, { pixelDelta: 32, changeFraction: 0.002 });
      // 第 k 帧 = 1 + k 秒：1–3 秒无方块，4–8 秒有方块（between 含 8），9–10 秒无方块
      expect(groups.map((g) => g.frameIndices)).toEqual([[0, 1, 2], [3, 4, 5, 6, 7], [8, 9]]);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
