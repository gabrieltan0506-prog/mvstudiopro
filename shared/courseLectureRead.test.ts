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
} from "./courseLectureRead";

const P = "course-materials/bazi44/";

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
    expect(parseCourseLectureSegmentName("bazi44", `${P}bazi44-L01-s000.mp4`)).toMatchObject({ lesson: 1, segment: 0, lessonLabel: "L01", stem: "bazi44-L01-s000" });
    expect(parseCourseLectureSegmentName("bazi44", `${P}BAZI44-l12-S007.MP4`)).toMatchObject({ lesson: 12, segment: 7, lessonLabel: "L12" });
  });
  it("非分片对象返回 null（别的课程、子目录、非 mp4、L0）", () => {
    for (const name of [`${P}notes.pdf`, `${P}bazi45-L01-s000.mp4`, `${P}sub/bazi44-L01-s000.mp4`, `${P}bazi44-L01-s000.mov`, `${P}bazi44-L00-s000.mp4`, "other/bazi44-L01-s000.mp4"]) {
      expect(parseCourseLectureSegmentName("bazi44", name)).toBeNull();
    }
  });
  it("按课次、段序数值排序（L2 在 L10 前，s002 在 s010 前），非分片全部列出", () => {
    const { segments, ignored } = planCourseLectureSegments("bazi44", [
      `${P}bazi44-L10-s000.mp4`, `${P}bazi44-L02-s010.mp4`, `${P}bazi44-L02-s002.mp4`, `${P}readme.txt`, `${P}bazi44-L01-s001.mp4`, `${P}bazi44-L01-s000.mp4`,
    ]);
    expect(segments.map((s) => s.stem)).toEqual(["bazi44-L01-s000", "bazi44-L01-s001", "bazi44-L02-s002", "bazi44-L02-s010", "bazi44-L10-s000"]);
    expect(ignored).toEqual([`${P}readme.txt`]);
  });
  it("同课次同段序重复直接报错", () => {
    expect(() => planCourseLectureSegments("bazi44", [`${P}bazi44-L1-s0.mp4`, `${P}bazi44-L01-s000.mp4`])).toThrow(/分片重复/);
  });
  it("列出缺段", () => {
    const { segments } = planCourseLectureSegments("bazi44", [`${P}bazi44-L01-s000.mp4`, `${P}bazi44-L01-s002.mp4`, `${P}bazi44-L03-s001.mp4`]);
    expect(findCourseLectureSegmentGaps(segments)).toEqual(["L01-s001", "L03-s000"]);
  });
  it("课次范围解析与筛选；指定不存在的分片报错", () => {
    expect(parseCourseLectureLessonRange("L01-L44")).toEqual({ from: 1, to: 44 });
    expect(parseCourseLectureLessonRange("7")).toEqual({ from: 7, to: 7 });
    expect(() => parseCourseLectureLessonRange("L44-L01")).toThrow();
    const { segments } = planCourseLectureSegments("bazi44", [`${P}bazi44-L01-s000.mp4`, `${P}bazi44-L02-s000.mp4`, `${P}bazi44-L03-s000.mp4`]);
    expect(selectCourseLectureSegments(segments, { lessons: { from: 2, to: 3 } }).map((s) => s.lesson)).toEqual([2, 3]);
    expect(selectCourseLectureSegments(segments, { stems: ["bazi44-L03-s000.mp4"] }).map((s) => s.lesson)).toEqual([3]);
    expect(() => selectCourseLectureSegments(segments, { lessons: { from: 1, to: 1 }, stems: ["bazi44-L03-s000"] })).toThrow(/不在范围内或不存在/);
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
    const key = (stem: string, fps = 3) => courseLectureSegmentKeyPrefix({ course: "bazi44", stem, generation: "1700000000000000", model: "gemini-3.8-flash", fps });
    const items = ["bazi44-L01-s000", "bazi44-L01-s001", "bazi44-L01-s002"].map((stem) => ({ stem, keyPrefix: key(stem) }));
    const { toRead, skipped } = partitionCourseLectureForResume(items, new Set([courseLectureParsedObjectName(key("bazi44-L01-s001"))]));
    expect(toRead.map((i) => i.stem)).toEqual(["bazi44-L01-s000", "bazi44-L01-s002"]);
    expect(skipped.map((i) => i.stem)).toEqual(["bazi44-L01-s001"]);
  });
  it("换来源版本 / 模型 / fps 落到不同目录，不会误判已完成", () => {
    const base = { course: "bazi44", stem: "bazi44-L01-s000", generation: "1", model: "gemini-3.8-flash", fps: 3 };
    const keys = new Set([
      courseLectureSegmentKeyPrefix(base),
      courseLectureSegmentKeyPrefix({ ...base, generation: "2" }),
      courseLectureSegmentKeyPrefix({ ...base, model: "gemini-4-carbon" }),
      courseLectureSegmentKeyPrefix({ ...base, fps: 2.5 }),
    ]);
    expect(keys.size).toBe(4);
    expect(courseLectureSegmentKeyPrefix(base)).toBe("course-lecture-read/bazi44/segments/bazi44-L01-s000/g1/gemini-3.8-flash-fps3-v1");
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
  it("配置里并发超过 5 直接拒收", () => {
    expect(() => courseLectureReadConfigSchema.parse({ course: "bazi44", mode: "run", concurrency: 6 })).toThrow();
    expect(courseLectureReadConfigSchema.parse({ course: "bazi44", mode: "run" })).toMatchObject({ concurrency: 5, fps: 3, routes: ["vertex", "evolink"], thinkingLevel: "HIGH" });
    expect(() => courseLectureReadConfigSchema.parse({ course: "bazi44", mode: "trial" })).toThrow(/segment/);
    expect(() => courseLectureReadConfigSchema.parse({ course: "bazi44", mode: "trial", segment: "x", fps: 3, compareFps: 3 })).toThrow(/A\/B/);
  });
});

describe("模型解析（不写死）", () => {
  it("config.model > modelDomain > COURSE_LECTURE_READ_MODEL > GEMINI_DEFAULT_MODEL > 缺省", () => {
    const warn = vi.fn();
    expect(resolveCourseLectureReadModel({ model: "gemini-4-carbon" }, { COURSE_LECTURE_READ_MODEL: "gemini-x" }, warn).model).toBe("gemini-4-carbon");
    expect(resolveCourseLectureReadModel({ modelDomain: "manhuaDeepReadUpgrade" }, {}, warn)).toEqual({ model: "gemini-4-carbon", source: "modelDomain:manhuaDeepReadUpgrade" });
    expect(resolveCourseLectureReadModel({}, { COURSE_LECTURE_READ_MODEL: " gemini-3.9-flash ", GEMINI_DEFAULT_MODEL: "gemini-y" }, warn).model).toBe("gemini-3.9-flash");
    expect(resolveCourseLectureReadModel({}, { COURSE_LECTURE_READ_MODEL: "Bad Model", GEMINI_DEFAULT_MODEL: "gemini-y" }, warn).model).toBe("gemini-y");
    expect(resolveCourseLectureReadModel({}, {}, warn)).toEqual({ model: "gemini-3.8-flash", source: "fallback" });
    expect(() => resolveCourseLectureReadModel({ model: "gpt-5" }, {}, warn)).toThrow();
    resolveCourseLectureReadModel({ model: "gemini-3.1-pro-preview" }, {}, warn);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("Pro 级"));
  });
});

describe("进度汇总", () => {
  it("总数与逐课次计数，失败清单全量", () => {
    const s = summarizeCourseLectureProgress([
      { stem: "a", lessonLabel: "L01", fps: 3, status: "done" },
      { stem: "b", lessonLabel: "L01", fps: 3, status: "failed", reasonZh: "x" },
      { stem: "c", lessonLabel: "L02", fps: 3, status: "skipped" },
      { stem: "d", lessonLabel: "L02", fps: 3, status: "done", route: "evolink", degraded: "evolink_ignores_fps" },
      { stem: "e", lessonLabel: "L02", fps: 3, status: "pending" },
    ]);
    expect(s.totals).toEqual({ total: 5, pending: 1, running: 0, done: 2, skipped: 1, failed: 1, degraded: 1 });
    expect(s.lessons.L02).toEqual({ total: 3, pending: 1, running: 0, done: 1, skipped: 1, failed: 0, degraded: 1 });
    expect(s.failures).toEqual([{ stem: "b", fps: 3, reasonZh: "x" }]);
  });
});
