import { describe, expect, it, vi } from "vitest";
import {
  COURSE_LECTURE_READ_MAX_CONCURRENCY,
  COURSE_LECTURE_RESPONSE_SCHEMA,
  courseLectureParsedObjectName,
  courseLectureReadConfigSchema,
  courseLectureSegmentKeyPrefix,
  countCourseLectureItems,
  findCourseLectureSegmentGaps,
  parseCourseLectureLessonRange,
  parseCourseLectureSegmentName,
  partitionCourseLectureForResume,
  planCourseLectureSegments,
  resolveCourseLectureReadModel,
  runCourseLectureWithConcurrency,
  selectCourseLectureSegments,
  summarizeCourseLectureProgress,
  validateCourseLectureSegmentResult,
  buildCourseLectureReadPrompt,
  buildCourseLectureFramesPrompt,
  buildCourseLectureTranscriptPrompt,
  isCourseLectureSafetyBlock,
  mergeCourseLectureFrameBatches,
  planCourseLectureFrameBatches,
  validateCourseLectureFramesResult,
  validateCourseLectureTranscriptResult,
  courseLectureFramesTempPrefix,
  reconcileCourseLectureFramesAudioCounts,
  COURSE_LECTURE_FRAMES_MAX_IMAGE_BYTES,
} from "./courseLectureRead";
import { createHash } from "node:crypto";
import { GEMINI_DEFAULT_MODEL_FALLBACK } from "./geminiModelConfig";

const P = "course-materials/course01/";

function sampleLectureResult() {
  return {
    segmentSummaryZh: "讲解年柱与日柱的做功关系，并举一女命为例。",
    transcript: [
      { startSec: 0, endSec: 12.5, speaker: "老师", text: "好，我们接着上一节讲，这个做功啊，就是……", unclear: false },
      { startSec: 12.5, endSec: 40, speaker: "老师", text: "你看这个盘，庚午年，[听不清]月。", unclear: true },
      { startSec: 41, endSec: 47, speaker: "学员", text: "老师，这个算不算墓库？", unclear: false },
    ],
    boards: [{ atSec: 15, endSec: 120, kind: "板书", text: "庚午 戊子 丙寅 甲午\n坤造", note: "" }],
    charts: [{
      atSec: 15, label: "例一", gender: "坤造",
      pillars: { year: "庚午", month: "戊子", day: "丙寅", hour: "甲午" },
      dayun: [{ ganzhi: "己丑", startAge: 3 }, { ganzhi: "庚寅", startAge: null }],
      liunian: [{ ganzhi: "甲子", year: 1984 }],
      source: "两者", note: "",
    }],
    rules: [{
      atSec: 60, topic: "做功", kind: "规则", ruleText: "主位制宾位为做功", conditions: "日主有力", conclusion: "能得财", verbatimQuote: "主位去制宾位，这就叫做功",
    }],
    cases: [{
      startSec: 15, endSec: 200, chartIndex: 0, chartNote: "", question: "婚姻如何", teacherJudgment: "婚姻不顺",
      reasoning: "夫星入墓", statedOutcome: "后来确实离婚了", outcomeStated: true,
    }],
    unclearSpans: [{ startSec: 20, endSec: 22, reason: "听不清", note: "月柱读音不清" }],
  };
}

describe("分片命名解析与排序", () => {
  it("解析课次与段序，大小写不敏感", () => {
    expect(parseCourseLectureSegmentName("course01", `${P}course01-L01-s000.mp4`)).toMatchObject({ lesson: 1, segment: 0, lessonLabel: "L01", stem: "course01-L01-s000" });
    expect(parseCourseLectureSegmentName("course01", `${P}COURSE01-l12-S007.MP4`)).toMatchObject({ lesson: 12, segment: 7, lessonLabel: "L12" });
  });
  it("非分片对象返回 null（别的课程、子目录、非 mp4、L0）", () => {
    for (const name of [`${P}notes.pdf`, `${P}bazi45-L01-s000.mp4`, `${P}sub/course01-L01-s000.mp4`, `${P}course01-L01-s000.mov`, `${P}course01-L00-s000.mp4`, "other/course01-L01-s000.mp4"]) {
      expect(parseCourseLectureSegmentName("course01", name)).toBeNull();
    }
  });
  it("按课次、段序数值排序（L2 在 L10 前，s002 在 s010 前），非分片全部列出", () => {
    const { segments, ignored } = planCourseLectureSegments("course01", [
      `${P}course01-L10-s000.mp4`, `${P}course01-L02-s010.mp4`, `${P}course01-L02-s002.mp4`, `${P}readme.txt`, `${P}course01-L01-s001.mp4`, `${P}course01-L01-s000.mp4`,
    ]);
    expect(segments.map((s) => s.stem)).toEqual(["course01-L01-s000", "course01-L01-s001", "course01-L02-s002", "course01-L02-s010", "course01-L10-s000"]);
    expect(ignored).toEqual([`${P}readme.txt`]);
  });
  it("同课次同段序重复直接报错", () => {
    expect(() => planCourseLectureSegments("course01", [`${P}course01-L1-s0.mp4`, `${P}course01-L01-s000.mp4`])).toThrow(/分片重复/);
  });
  it("列出缺段", () => {
    const { segments } = planCourseLectureSegments("course01", [`${P}course01-L01-s000.mp4`, `${P}course01-L01-s002.mp4`, `${P}course01-L03-s001.mp4`]);
    expect(findCourseLectureSegmentGaps(segments)).toEqual(["L01-s001", "L03-s000"]);
  });
  it("课次范围解析与筛选；指定不存在的分片报错", () => {
    expect(parseCourseLectureLessonRange("L01-L44")).toEqual({ from: 1, to: 44 });
    expect(parseCourseLectureLessonRange("7")).toEqual({ from: 7, to: 7 });
    expect(() => parseCourseLectureLessonRange("L44-L01")).toThrow();
    const { segments } = planCourseLectureSegments("course01", [`${P}course01-L01-s000.mp4`, `${P}course01-L02-s000.mp4`, `${P}course01-L03-s000.mp4`]);
    expect(selectCourseLectureSegments(segments, { lessons: { from: 2, to: 3 } }).map((s) => s.lesson)).toEqual([2, 3]);
    expect(selectCourseLectureSegments(segments, { stems: ["course01-L03-s000.mp4"] }).map((s) => s.lesson)).toEqual([3]);
    expect(() => selectCourseLectureSegments(segments, { lessons: { from: 1, to: 1 }, stems: ["course01-L03-s000"] })).toThrow(/不在范围内或不存在/);
  });
});

describe("回包 Schema 校验", () => {
  it("样例回包通过，条数与解码一致，额外字段保留", () => {
    const sample = { ...sampleLectureResult(), extraField: "保留" };
    const { value, counts } = validateCourseLectureSegmentResult(sample, { maxSegmentSec: 330 });
    expect(counts).toEqual({ transcript: 3, boards: 1, charts: 1, rules: 1, cases: 1, unclearSpans: 1 });
    expect(countCourseLectureItems(sample)).toEqual(counts);
    expect((value as Record<string, unknown>).extraField).toBe("保留");
  });
  it("Gemini 原生 Schema 的顶层必填字段与校验器一致", () => {
    expect([...COURSE_LECTURE_RESPONSE_SCHEMA.required].sort()).toEqual(Object.keys(sampleLectureResult()).sort());
  });
  it("非法干支、时间越界、倒序、命盘下标越界、结果标记矛盾都整份拒收", () => {
    const bad = (mutate: (r: ReturnType<typeof sampleLectureResult>) => void) => { const r = sampleLectureResult(); mutate(r); return r; };
    expect(() => validateCourseLectureSegmentResult(bad((r) => { r.charts[0]!.pillars.year = "庚X"; }), { maxSegmentSec: 330 })).toThrow(/干支/);
    expect(() => validateCourseLectureSegmentResult(bad((r) => { r.transcript[2]!.endSec = 400; }), { maxSegmentSec: 330 })).toThrow(/超过本段上限/);
    expect(() => validateCourseLectureSegmentResult(bad((r) => { r.transcript[2]!.startSec = 5; r.transcript[2]!.endSec = 6; }), { maxSegmentSec: 330 })).toThrow(/未按时间顺序/);
    expect(() => validateCourseLectureSegmentResult(bad((r) => { r.cases[0]!.chartIndex = 3; }), { maxSegmentSec: 330 })).toThrow(/不存在的命盘/);
    expect(() => validateCourseLectureSegmentResult(bad((r) => { r.cases[0]!.outcomeStated = false; }), { maxSegmentSec: 330 })).toThrow(/outcomeStated=false/);
    expect(() => validateCourseLectureSegmentResult(bad((r) => { (r.rules[0] as { topic: string }).topic = "风水"; }), { maxSegmentSec: 330 })).toThrow(/结构不合规/);
    expect(() => validateCourseLectureSegmentResult({ transcript: [] }, { maxSegmentSec: 330 })).toThrow(/结构不合规/);
  });
  it("空柱允许空字符串（不推算），大运干支不得为空", () => {
    const r = sampleLectureResult();
    r.charts[0]!.pillars.hour = "";
    expect(() => validateCourseLectureSegmentResult(r, { maxSegmentSec: 330 })).not.toThrow();
    r.charts[0]!.dayun[0]!.ganzhi = "";
    expect(() => validateCourseLectureSegmentResult(r, { maxSegmentSec: 330 })).toThrow(/干支不能为空/);
  });
});

describe("续跑分拣与证据路径", () => {
  it("已有 parsed.json 的跳过，其余保持顺序待读", () => {
    const key = (stem: string, fps = 3) => courseLectureSegmentKeyPrefix({ course: "course01", stem, generation: "1700000000000000", model: "gemini-3.8-flash", fps });
    const items = ["course01-L01-s000", "course01-L01-s001", "course01-L01-s002"].map((stem) => ({ stem, keyPrefix: key(stem) }));
    const { toRead, skipped } = partitionCourseLectureForResume(items, new Set([courseLectureParsedObjectName(key("course01-L01-s001"))]));
    expect(toRead.map((i) => i.stem)).toEqual(["course01-L01-s000", "course01-L01-s002"]);
    expect(skipped.map((i) => i.stem)).toEqual(["course01-L01-s001"]);
  });
  it("换来源版本 / 模型 / fps 落到不同目录，不会误判已完成", () => {
    const base = { course: "course01", stem: "course01-L01-s000", generation: "1", model: "gemini-3.8-flash", fps: 3 };
    const keys = new Set([
      courseLectureSegmentKeyPrefix(base),
      courseLectureSegmentKeyPrefix({ ...base, generation: "2" }),
      courseLectureSegmentKeyPrefix({ ...base, model: "gemini-4-carbon" }),
      courseLectureSegmentKeyPrefix({ ...base, fps: 2.5 }),
    ]);
    expect(keys.size).toBe(4);
    expect(courseLectureSegmentKeyPrefix(base)).toBe("course-lecture-read/course01/segments/course01-L01-s000/g1/gemini-3.8-flash-fps3-v1");
    expect(() => courseLectureSegmentKeyPrefix({ ...base, model: "gpt-x" })).toThrow();
  });
});

describe("并发上限", () => {
  const measure = async (limit: number, count: number) => {
    let active = 0;
    let peak = 0;
    const results = await runCourseLectureWithConcurrency(Array.from({ length: count }, (_, i) => i), limit, async (i) => {
      active += 1; peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active -= 1;
      if (i === 3) throw new Error("boom");
      return i * 2;
    });
    return { peak, results };
  };
  it("上限夹到 5，结果按输入顺序，单项失败不影响其余", async () => {
    const { peak, results } = await measure(50, 12);
    expect(peak).toBe(COURSE_LECTURE_READ_MAX_CONCURRENCY);
    expect(results[3]!.status).toBe("rejected");
    expect(results.filter((r) => r.status === "fulfilled").map((r) => (r as PromiseFulfilledResult<number>).value)).toEqual([0, 2, 4, 8, 10, 12, 14, 16, 18, 20, 22]);
  });
  it("调低生效", async () => {
    expect((await measure(2, 7)).peak).toBe(2);
  });
  it("配置里并发超过上限直接拒收；缺省只走 Vertex，SAFETY 后抽帧读法缺省每 2 秒 1 帧、升级模型 gemini-4-hydrogen", () => {
    expect(() => courseLectureReadConfigSchema.parse({ course: "course01", mode: "run", concurrency: COURSE_LECTURE_READ_MAX_CONCURRENCY + 1 })).toThrow();
    expect(courseLectureReadConfigSchema.parse({ course: "course01", mode: "run" })).toMatchObject({
      concurrency: COURSE_LECTURE_READ_MAX_CONCURRENCY, fps: 3, routes: ["vertex"], thinkingLevel: "HIGH",
      safetyEscalationModel: "gemini-4-hydrogen", framesFallbackFps: 0.5, framesFallbackMaxFramesPerRequest: 3000,
    });
    expect(courseLectureReadConfigSchema.parse({ course: "course01", mode: "run", safetyEscalationModel: "" }).safetyEscalationModel).toBe("");
    expect(() => courseLectureReadConfigSchema.parse({ course: "course01", mode: "run", safetyEscalationModel: "gpt-5" })).toThrow(/safetyEscalationModel/);
    expect(() => courseLectureReadConfigSchema.parse({ course: "course01", mode: "trial" })).toThrow(/segment/);
    expect(() => courseLectureReadConfigSchema.parse({ course: "course01", mode: "trial", segment: "x", fps: 3, compareFps: 3 })).toThrow(/A\/B/);
  });
});

describe("模型解析（不写死）", () => {
  it("config.model > modelDomain > COURSE_LECTURE_READ_MODEL > GEMINI_DEFAULT_MODEL > 缺省", () => {
    const warn = vi.fn();
    expect(resolveCourseLectureReadModel({ model: "gemini-4-carbon" }, { COURSE_LECTURE_READ_MODEL: "gemini-x" }, warn).model).toBe("gemini-4-carbon");
    expect(resolveCourseLectureReadModel({ modelDomain: "manhuaDeepReadUpgrade" }, {}, warn)).toEqual({ model: "gemini-4-carbon", source: "modelDomain:manhuaDeepReadUpgrade" });
    expect(resolveCourseLectureReadModel({}, { COURSE_LECTURE_READ_MODEL: " gemini-3.9-flash ", GEMINI_DEFAULT_MODEL: "gemini-y" }, warn).model).toBe("gemini-3.9-flash");
    expect(resolveCourseLectureReadModel({}, { COURSE_LECTURE_READ_MODEL: "Bad Model", GEMINI_DEFAULT_MODEL: "gemini-y" }, warn).model).toBe("gemini-y");
    expect(resolveCourseLectureReadModel({}, {}, warn)).toEqual({ model: GEMINI_DEFAULT_MODEL_FALLBACK, source: "fallback" });
    expect(GEMINI_DEFAULT_MODEL_FALLBACK).toBe("gemini-4-hydrogen");
    expect(() => resolveCourseLectureReadModel({ model: "gpt-5" }, {}, warn)).toThrow();
    resolveCourseLectureReadModel({ model: "gemini-3.1-pro-preview" }, {}, warn);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("Pro 级"));
  });
  it("2026-12-17 已被取代的型号（gemini-3.8-flash）：显式 config.model 或 env 都改用 Hydrogen 并告警，不送已被取代的型号", () => {
    const warn = vi.fn();
    expect(resolveCourseLectureReadModel({ model: " gemini-3.8-flash " }, {}, warn)).toEqual({ model: "gemini-4-hydrogen", source: "config.model" });
    expect(warn).toHaveBeenLastCalledWith(expect.stringContaining("已由新型号取代"));
    expect(resolveCourseLectureReadModel({}, { COURSE_LECTURE_READ_MODEL: "gemini-3.8-flash", GEMINI_DEFAULT_MODEL: "gemini-3.9-flash" }, warn))
      .toEqual({ model: "gemini-4-hydrogen", source: "COURSE_LECTURE_READ_MODEL" });
    expect(resolveCourseLectureReadModel({}, { GEMINI_DEFAULT_MODEL: "gemini-3.8-flash" }, warn)).toEqual({ model: "gemini-4-hydrogen", source: "GEMINI_DEFAULT_MODEL" });
    expect(warn).toHaveBeenCalledTimes(3);
    // 现行型号原样放行、不告警
    warn.mockClear();
    expect(resolveCourseLectureReadModel({ model: "gemini-3.9-flash" }, {}, warn)).toEqual({ model: "gemini-3.9-flash", source: "config.model" });
    expect(warn).not.toHaveBeenCalled();
    // 已落档证据的目录身份不改写：旧 3.8 证据路径照原样计算
    expect(courseLectureSegmentKeyPrefix({ course: "course01", stem: "course01-L01-s000", generation: "1", model: "gemini-3.8-flash", fps: 3 }))
      .toBe("course-lecture-read/course01/segments/course01-L01-s000/g1/gemini-3.8-flash-fps3-v1");
  });
});

describe("进度汇总", () => {
  it("总数与逐课次计数，失败清单全量", () => {
    const s = summarizeCourseLectureProgress([
      { stem: "a", lessonLabel: "L01", fps: 3, status: "done", readMode: "video" },
      { stem: "b", lessonLabel: "L01", fps: 3, status: "failed", reasonZh: "x" },
      { stem: "c", lessonLabel: "L02", fps: 3, status: "skipped" },
      { stem: "d", lessonLabel: "L02", fps: 3, status: "done", route: "vertex", readMode: "frames-audio", degraded: "frames_unread" },
      { stem: "e", lessonLabel: "L02", fps: 3, status: "pending" },
    ]);
    expect(s.totals).toEqual({ total: 5, pending: 1, running: 0, done: 2, skipped: 1, failed: 1, degraded: 1, readModes: { video: 1, "frames-audio": 1 } });
    expect(s.lessons.L02).toEqual({ total: 3, pending: 1, running: 0, done: 1, skipped: 1, failed: 0, degraded: 1, readModes: { video: 0, "frames-audio": 1 } });
    expect(s.failures).toEqual([{ stem: "b", fps: 3, reasonZh: "x" }]);
  });
});

describe("SAFETY 后的抽帧 + 音轨读法：纯逻辑", () => {
  const board = (atSec: number, endSec: number, text: string, kind: "板书" | "幻灯片" = "幻灯片", note = "") => ({ atSec, endSec, kind, text, note });
  const chart = (atSec: number, day: string, extra: Partial<{ dayun: Array<{ ganzhi: string; startAge: number | null }>; note: string }> = {}) => ({
    atSec, label: "例一", gender: "乾造" as const, pillars: { year: "庚午", month: "戊子", day, hour: "甲午" },
    dayun: extra.dayun ?? [], liunian: [], source: "板书" as const, note: extra.note ?? "",
  });

  it("直读提示词与 Schema 未因抽帧改版而改变（v1 续跑键不变）", () => {
    const sha = (v: string) => createHash("sha256").update(v).digest("hex");
    expect(sha(buildCourseLectureReadPrompt({ course: "course01", lessonLabel: "L01", segment: 0, maxSegmentSec: 330 }))).toBe("b7d8c5b7b1d2190ca726ced7ca73c2669f923f6db850b015af81ff4b8727fdd1");
    expect(sha(JSON.stringify(COURSE_LECTURE_RESPONSE_SCHEMA))).toBe("6fd184e742cf53cd9d9d310327c6a96b29bed1f361cae63284fc44b1096bf7ae");
  });

  it("只认 SAFETY；其它拦截不算", () => {
    expect(isCourseLectureSafetyBlock("SAFETY", undefined)).toBe(true);
    expect(isCourseLectureSafetyBlock(undefined, "SAFETY")).toBe(true);
    for (const r of ["PROHIBITED_CONTENT", "BLOCKLIST", "RECITATION", "SPII", "STOP", "OTHER"]) expect(isCourseLectureSafetyBlock(r, r === "OTHER" ? "OTHER" : undefined)).toBe(false);
  });

  it("大小写不敏感；混合原因（SAFETY 夹带其它拦截）不算；STOP / UNSPECIFIED 不计入", () => {
    expect(isCourseLectureSafetyBlock("safety", undefined)).toBe(true);
    expect(isCourseLectureSafetyBlock(" Safety ", "safety")).toBe(true);
    expect(isCourseLectureSafetyBlock("STOP", "SAFETY")).toBe(true);
    expect(isCourseLectureSafetyBlock("FINISH_REASON_UNSPECIFIED", "SAFETY")).toBe(true);
    expect(isCourseLectureSafetyBlock("SAFETY", "PROHIBITED_CONTENT")).toBe(false);
    expect(isCourseLectureSafetyBlock("PROHIBITED_CONTENT", "SAFETY")).toBe(false);
    expect(isCourseLectureSafetyBlock("SAFETY", "BLOCKLIST")).toBe(false);
    expect(isCourseLectureSafetyBlock(undefined, undefined)).toBe(false);
    expect(isCourseLectureSafetyBlock("", "")).toBe(false);
  });

  it("提示词：转写只要逐字稿；读帧说明静帧、时间标注、分批", () => {
    const t = buildCourseLectureTranscriptPrompt({ course: "course01", lessonLabel: "L01", segment: 2, maxSegmentSec: 330 });
    expect(t).toContain("只有 transcript 一项");
    expect(t).not.toContain("【rules");
    const f = buildCourseLectureFramesPrompt({ course: "course01", lessonLabel: "L01", segment: 2, maxSegmentSec: 330, frameCount: 4, fps: 0.5, firstSec: 8, lastSec: 14, batch: { index: 1, total: 3 } });
    expect(f).toContain("每 2 秒 1 帧");
    expect(f).toContain("分 3 批给你，这是第 2 批");
    expect(f).toContain("只有 boards、charts 两项");
  });

  it("分批：按张数 / 字节 / token 三个上限贪心装批，不丢帧；单张超 7MB 报错", () => {
    const frames = Array.from({ length: 10 }, (_, i) => ({ atSec: i * 2, bytes: 1000 }));
    const byCount = planCourseLectureFrameBatches({ frames, maxFrames: 4, maxBytes: 1e9, maxInputTokens: 900_000, promptTokens: 2000 });
    expect(byCount.map((b) => b.frameIndices)).toEqual([[0, 1, 2, 3], [4, 5, 6, 7], [8, 9]]);
    expect(byCount.map((b) => [b.index, b.total, b.firstSec, b.lastSec])).toEqual([[0, 3, 0, 6], [1, 3, 8, 14], [2, 3, 16, 18]]);
    expect(planCourseLectureFrameBatches({ frames, maxFrames: 3000, maxBytes: 2500, maxInputTokens: 900_000, promptTokens: 0 }).map((b) => b.frameIndices.length)).toEqual([2, 2, 2, 2, 2]);
    // token：(5000 − 1000) / 1120 = 3 张一批
    expect(planCourseLectureFrameBatches({ frames, maxFrames: 3000, maxBytes: 1e9, maxInputTokens: 5000, promptTokens: 1000 }).map((b) => b.frameIndices.length)).toEqual([3, 3, 3, 1]);
    expect(planCourseLectureFrameBatches({ frames, maxFrames: 3000, maxBytes: 1e9, maxInputTokens: 900_000, promptTokens: 0 })).toHaveLength(1);
    expect(() => planCourseLectureFrameBatches({ frames: [{ atSec: 0, bytes: 8 * 1024 * 1024 }], maxFrames: 10, maxBytes: 1e9, maxInputTokens: 900_000, promptTokens: 0 })).toThrow(/7340032/);
  });

  it("合并去重：同页幻灯片跨批连续出现只留一条并记起止；翻页或隔开的各自保留；同盘命盘只留首条", () => {
    const { value, log } = mergeCourseLectureFrameBatches([
      { boards: [board(0, 6, "第一页  甲乙"), board(6, 6, "第二页")], charts: [chart(2, "丙寅")] },
      { boards: [board(8, 12, "第二页", "幻灯片", "续")], charts: [chart(10, "丙寅", { dayun: [{ ganzhi: "己丑", startAge: 3 }] }), chart(12, "丁卯")] },
      { boards: [board(14, 16, "第一页 甲乙"), board(14, 14, "第一页 甲乙", "板书")], charts: [] },
    ]);
    expect(value.boards.map((b) => [b.text, b.kind, b.atSec, b.endSec, b.note])).toEqual([
      ["第一页  甲乙", "幻灯片", 0, 6, ""],
      ["第二页", "幻灯片", 6, 12, "续"],
      ["第一页 甲乙", "幻灯片", 14, 16, ""],
      ["第一页 甲乙", "板书", 14, 14, ""],
    ]);
    expect(value.charts.map((c) => [c.pillars.day, c.atSec, c.note, c.dayun.length])).toEqual([["丙寅", 2, "另见 10 秒", 1], ["丁卯", 12, "", 0]]);
    expect(log).toMatchObject({ boardsIn: 5, boardsOut: 4, chartsIn: 3, chartsOut: 2 });
    expect(log.merges).toEqual([{ kind: "boards", batch: 1, item: 0, into: 1 }, { kind: "charts", batch: 1, item: 0, into: 0 }]);
  });

  it("校验：转写时间倒序 / 越界拒收；读帧秒数须在本批区间内", () => {
    const row = (s: number, e: number) => ({ startSec: s, endSec: e, speaker: "老师", text: "x", unclear: false });
    expect(validateCourseLectureTranscriptResult({ transcript: [row(0, 5), row(5, 9)] }, { maxSegmentSec: 330 }).transcript).toHaveLength(2);
    expect(() => validateCourseLectureTranscriptResult({ transcript: [row(5, 9), row(0, 5)] }, { maxSegmentSec: 330 })).toThrow(/时间顺序/);
    expect(() => validateCourseLectureTranscriptResult({ transcript: [row(0, 400)] }, { maxSegmentSec: 330 })).toThrow(/上限/);
    expect(() => validateCourseLectureFramesResult({ boards: [board(20, 22, "x")], charts: [] }, { minSec: 0, maxSec: 10 })).toThrow(/区间/);
    expect(validateCourseLectureFramesResult({ boards: [board(2, 4, "x")], charts: [chart(3, "丙寅")] }, { minSec: 0, maxSec: 10 }).charts).toHaveLength(1);
  });

  it("分批报错：无帧、单帧超单批字节、token 上限连一张都装不下", () => {
    expect(() => planCourseLectureFrameBatches({ frames: [], maxFrames: 10, maxBytes: 1e9, maxInputTokens: 900_000, promptTokens: 0 })).toThrow(/没有抽到任何帧/);
    expect(() => planCourseLectureFrameBatches({ frames: [{ atSec: 0, bytes: 100 }, { atSec: 2, bytes: 3000 }], maxFrames: 10, maxBytes: 2000, maxInputTokens: 900_000, promptTokens: 0 })).toThrow(/第 1 帧 3000 字节，超过单批 2000 字节上限/);
    expect(() => planCourseLectureFrameBatches({ frames: [{ atSec: 0, bytes: 100 }], maxFrames: 10, maxBytes: 1e9, maxInputTokens: 2000, promptTokens: 1500 })).toThrow(/连一张静帧都装不下/);
  });

  it("校验拒收：转写 endSec<startSec、缺 transcript；读帧 endSec<atSec、charts 越界", () => {
    const row = (s0: number, e: number) => ({ startSec: s0, endSec: e, speaker: "老师", text: "x", unclear: false });
    expect(() => validateCourseLectureTranscriptResult({ transcript: [row(9, 5)] }, { maxSegmentSec: 330 })).toThrow(/结束秒 5 早于起始秒 9/);
    expect(() => validateCourseLectureTranscriptResult({}, { maxSegmentSec: 330 })).toThrow(/transcript/);
    expect(() => validateCourseLectureTranscriptResult({ transcript: [{ startSec: 0, endSec: 1, speaker: "老师", text: "", unclear: false }] }, { maxSegmentSec: 330 })).toThrow(/结构不合规/);
    expect(() => validateCourseLectureFramesResult({ boards: [board(6, 4, "x")], charts: [] }, { minSec: 0, maxSec: 10 })).toThrow(/boards\[0\] 结束秒 4 早于起始秒 6/);
    expect(() => validateCourseLectureFramesResult({ boards: [], charts: [chart(12, "丙寅")] }, { minSec: 0, maxSec: 10 })).toThrow(/charts\[0\] 秒数不在本批静帧区间/);
    expect(() => validateCourseLectureFramesResult({ boards: [], charts: [chart(-1, "丙寅")] }, { minSec: 0, maxSec: 10 })).toThrow(/结构不合规/);
    expect(() => validateCourseLectureFramesResult({ boards: [] }, { minSec: 0, maxSec: 10 })).toThrow(/charts/);
  });

  it("去重边界：四柱全空不去重；乾坤不同不合并；note 去重拼接；输入不被改写", () => {
    const empty = { ...chart(2, ""), pillars: { year: "", month: "", day: "", hour: "" } };
    const kun = { ...chart(6, "丙寅"), gender: "坤造" as const };
    const batches = [
      { boards: [board(0, 2, "甲", "板书", "续写")], charts: [empty, chart(4, "丙寅")] },
      { boards: [board(4, 6, "甲", "板书", "续写"), board(6, 8, "甲", "板书", "擦后重写")], charts: [{ ...empty, atSec: 8 }, kun] },
    ];
    const snapshot = JSON.stringify(batches);
    const { value, log } = mergeCourseLectureFrameBatches(batches);
    expect(JSON.stringify(batches)).toBe(snapshot);
    expect(value.boards).toEqual([{ atSec: 0, endSec: 8, kind: "板书", text: "甲", note: "续写；擦后重写" }]);
    expect(value.charts.map((c) => [c.atSec, c.gender, c.pillars.day, c.note])).toEqual([[2, "乾造", "", ""], [4, "乾造", "丙寅", ""], [6, "坤造", "丙寅", ""], [8, "乾造", "", ""]]);
    expect(log).toMatchObject({ boardsIn: 3, boardsOut: 1, chartsIn: 4, chartsOut: 4 });
    // 再合一次不会继续改写已合并的输出来源
    value.boards[0]!.note = "改";
    expect(JSON.stringify(batches)).toBe(snapshot);
  });

  it("跨步骤条数对账：与原始 decoded 推算不符就报不一致（B3a）", () => {
    const composed = { transcript: 2, boards: 1, charts: 1, rules: 0, cases: 0, unclearSpans: 0 };
    const merges = [{ kind: "boards" as const, batch: 1, item: 0, into: 0 }, { kind: "charts" as const, batch: 1, item: 0, into: 0 }];
    expect(reconcileCourseLectureFramesAudioCounts({ composed, audioDecoded: 2, batchDecoded: [{ boards: 1, charts: 1 }, { boards: 1, charts: 1 }], mergeLog: { merges } })).toEqual([]);
    expect(reconcileCourseLectureFramesAudioCounts({ composed, audioDecoded: 3, batchDecoded: [{ boards: 1, charts: 1 }, { boards: 1, charts: 1 }], mergeLog: { merges } }))
      .toEqual(["transcript 应为 3 条（原始 decoded 推算），合成后 2 条"]);
    // 合并静默丢了一条（日志没记并入）
    expect(reconcileCourseLectureFramesAudioCounts({ composed, audioDecoded: 2, batchDecoded: [{ boards: 1, charts: 1 }, { boards: 1, charts: 1 }], mergeLog: { merges: merges.slice(1) } }))
      .toEqual(["boards 应为 2 条（原始 decoded 推算），合成后 1 条"]);
    expect(reconcileCourseLectureFramesAudioCounts({ composed: { ...composed, rules: 1 }, audioDecoded: 2, batchDecoded: [{ boards: 1, charts: 1 }], mergeLog: { merges: [] } }))
      .toEqual(["rules 应为 0 条（原始 decoded 推算），合成后 1 条"]);
  });

  it("临时媒体前缀与证据根目录分开", () => {
    expect(courseLectureFramesTempPrefix({ course: "course01", stem: "course01-L01-s000", generation: "17", attemptId: "20261203T000000-abcd1234" }))
      .toBe("course-lecture-read-tmp/course01/course01-L01-s000/g17/20261203T000000-abcd1234");
  });
});

/* ────────────────── 审查补测二（缺口清单） ────────────────── */

describe("审查补测二：校验 / 分批 / 合并 / 对账边界", () => {
  const board = (atSec: number, endSec: number, text: string, kind = "幻灯片", note = "") => ({ atSec, endSec, kind, text, note });
  const chart = (atSec: number, day: string, extra: Record<string, unknown> = {}) => ({
    atSec, label: "例一", gender: "乾造", pillars: { year: "庚午", month: "戊子", day, hour: "甲午" }, dayun: [], liunian: [], source: "板书", note: "", ...extra,
  });
  const row = (s0: number, e: number, extra: Record<string, unknown> = {}) => ({ startSec: s0, endSec: e, speaker: "老师", text: "x", unclear: false, ...extra });

  it("转写：说话人非法、unclear 非布尔整份拒收；空逐字稿与额外字段原样通过；恰好等于上限通过", () => {
    expect(() => validateCourseLectureTranscriptResult({ transcript: [row(0, 1, { speaker: "主持人" })] }, { maxSegmentSec: 330 })).toThrow(/transcript\.0\.speaker/);
    expect(() => validateCourseLectureTranscriptResult({ transcript: [row(0, 1, { unclear: "否" })] }, { maxSegmentSec: 330 })).toThrow(/结构不合规/);
    expect(() => validateCourseLectureTranscriptResult({ transcript: "逐字稿" }, { maxSegmentSec: 330 })).toThrow(/结构不合规/);
    expect(() => validateCourseLectureTranscriptResult(null, { maxSegmentSec: 330 })).toThrow(/结构不合规/);
    expect(validateCourseLectureTranscriptResult({ transcript: [] }, { maxSegmentSec: 330 }).transcript).toEqual([]);
    const out = validateCourseLectureTranscriptResult({ transcript: [row(0, 330, { confidence: 0.9 })] }, { maxSegmentSec: 330 });
    expect(out.transcript).toEqual([row(0, 330, { confidence: 0.9 })]);
    // 同起始秒不算倒序
    expect(validateCourseLectureTranscriptResult({ transcript: [row(5, 6), row(5, 7)] }, { maxSegmentSec: 330 }).transcript).toHaveLength(2);
    // 多处问题一次写全（交修复提示用）
    expect(() => validateCourseLectureTranscriptResult({ transcript: [row(9, 5), row(0, 400)] }, { maxSegmentSec: 330 })).toThrow(/内容不合规（3 处）/);
  });

  it("读帧：区间两端含边界；越出一点点即拒；kind 非法、干支非法、大运干支为空整份拒收", () => {
    const ok = validateCourseLectureFramesResult({ boards: [board(8, 14, "x")], charts: [chart(8, "丙寅"), chart(14, "丙寅")] }, { minSec: 8, maxSec: 14 });
    expect(ok.boards).toHaveLength(1);
    expect(ok.charts).toHaveLength(2);
    expect(() => validateCourseLectureFramesResult({ boards: [board(7.9, 10, "x")], charts: [] }, { minSec: 8, maxSec: 14 })).toThrow(/boards\[0\] 秒数不在本批静帧区间 8–14 内/);
    expect(() => validateCourseLectureFramesResult({ boards: [board(8, 14.1, "x")], charts: [] }, { minSec: 8, maxSec: 14 })).toThrow(/区间/);
    expect(() => validateCourseLectureFramesResult({ boards: [board(8, 9, "x", "黑板")], charts: [] }, { minSec: 8, maxSec: 14 })).toThrow(/boards\.0\.kind/);
    expect(() => validateCourseLectureFramesResult({ boards: [], charts: [chart(8, "甲甲")] }, { minSec: 8, maxSec: 14 })).toThrow(/charts\.0\.pillars\.day/);
    expect(() => validateCourseLectureFramesResult({ boards: [], charts: [chart(8, "丙寅", { dayun: [{ ganzhi: "", startAge: 3 }] })] }, { minSec: 8, maxSec: 14 })).toThrow(/干支不能为空/);
    expect(() => validateCourseLectureFramesResult({ boards: [board(8, 9, "")], charts: [] }, { minSec: 8, maxSec: 14 })).toThrow(/结构不合规/);
  });

  it("分批：单张恰好 7MB 允许、多 1 字节报错；三个上限混合时每帧恰好出现一次且保持时间顺序", () => {
    expect(planCourseLectureFrameBatches({ frames: [{ atSec: 0, bytes: COURSE_LECTURE_FRAMES_MAX_IMAGE_BYTES }], maxFrames: 10, maxBytes: 1e9, maxInputTokens: 900_000, promptTokens: 0 })).toHaveLength(1);
    expect(() => planCourseLectureFrameBatches({ frames: [{ atSec: 0, bytes: COURSE_LECTURE_FRAMES_MAX_IMAGE_BYTES + 1 }], maxFrames: 10, maxBytes: 1e9, maxInputTokens: 900_000, promptTokens: 0 })).toThrow(/超过单张/);
    const sizes = [900, 100, 1500, 400, 400, 1200, 50, 50, 50, 1900, 10, 700, 800];
    const frames = sizes.map((bytes, i) => ({ atSec: i * 2, bytes }));
    const batches = planCourseLectureFrameBatches({ frames, maxFrames: 4, maxBytes: 2000, maxInputTokens: 1120 * 3 + 500, promptTokens: 500 });
    const flat = batches.reduce((all: number[], b) => all.concat(b.frameIndices), []);
    expect(flat).toEqual(Array.from({ length: sizes.length }, (_, i) => i));
    batches.forEach((b, i) => {
      expect(b.index).toBe(i);
      expect(b.total).toBe(batches.length);
      expect(b.frameIndices.length).toBeLessThanOrEqual(3);
      expect(b.frameIndices.reduce((n, k) => n + sizes[k]!, 0)).toBeLessThanOrEqual(2000);
      expect(b.firstSec).toBe(frames[b.frameIndices[0]!]!.atSec);
      expect(b.lastSec).toBe(frames[b.frameIndices[b.frameIndices.length - 1]!]!.atSec);
    });
  });

  it("合并：空输入得空结果与零日志；同盘命盘取更长的大运 / 流年；只有一批时原样保留", () => {
    expect(mergeCourseLectureFrameBatches([])).toEqual({ value: { boards: [], charts: [] }, log: { boardsIn: 0, boardsOut: 0, chartsIn: 0, chartsOut: 0, merges: [] } });
    const { value, log } = mergeCourseLectureFrameBatches([
      { boards: [], charts: [chart(2, "丙寅", { dayun: [{ ganzhi: "己丑", startAge: 3 }], liunian: [{ ganzhi: "甲子", year: 1984 }, { ganzhi: "乙丑", year: 1985 }] }) as any] },
      { boards: [], charts: [chart(10, "丙寅", { dayun: [{ ganzhi: "己丑", startAge: 3 }, { ganzhi: "庚寅", startAge: 13 }], liunian: [{ ganzhi: "甲子", year: 1984 }] }) as any] },
    ]);
    expect(value.charts).toHaveLength(1);
    expect(value.charts[0]!.dayun.map((d) => d.ganzhi)).toEqual(["己丑", "庚寅"]);
    expect(value.charts[0]!.liunian.map((d) => d.ganzhi)).toEqual(["甲子", "乙丑"]);
    expect(value.charts[0]!.note).toBe("另见 10 秒");
    expect(log).toMatchObject({ chartsIn: 2, chartsOut: 1 });
    const single = { boards: [board(0, 2, "甲"), board(2, 4, "乙")], charts: [chart(0, "丙寅")] } as any;
    expect(mergeCourseLectureFrameBatches([single]).value).toEqual(single);
  });

  it("跨步骤对账：partial（只合并已读批次）时按已读批次推算；无合并日志按 0 并入；多处不符全部列出", () => {
    const counts = (t: number, b: number, c: number) => ({ transcript: t, boards: b, charts: c, rules: 0, cases: 0, unclearSpans: 0 });
    expect(reconcileCourseLectureFramesAudioCounts({ composed: counts(2, 3, 1), audioDecoded: 2, batchDecoded: [{ boards: 3, charts: 1 }] })).toEqual([]);
    expect(reconcileCourseLectureFramesAudioCounts({ composed: counts(0, 0, 0), audioDecoded: 0, batchDecoded: [] })).toEqual([]);
    expect(reconcileCourseLectureFramesAudioCounts({ composed: counts(1, 0, 0), audioDecoded: 2, batchDecoded: [{ boards: 1, charts: 1 }] })).toEqual([
      "transcript 应为 2 条（原始 decoded 推算），合成后 1 条",
      "boards 应为 1 条（原始 decoded 推算），合成后 0 条",
      "charts 应为 1 条（原始 decoded 推算），合成后 0 条",
    ]);
  });

  it("临时前缀：generation 非数字、attemptId 含路径字符、课程名非法都报错", () => {
    const base = { course: "course01", stem: "course01-L01-s000", generation: "17", attemptId: "a-1" };
    expect(() => courseLectureFramesTempPrefix({ ...base, generation: "17x" })).toThrow(/generation/);
    expect(() => courseLectureFramesTempPrefix({ ...base, attemptId: "../evidence" })).toThrow(/attemptId/);
    expect(() => courseLectureFramesTempPrefix({ ...base, attemptId: "" })).toThrow(/attemptId/);
    expect(() => courseLectureFramesTempPrefix({ ...base, course: "../x" })).toThrow();
  });
});
