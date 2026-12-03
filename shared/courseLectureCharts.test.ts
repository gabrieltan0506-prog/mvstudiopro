import { describe, expect, it } from "vitest";
import {
  COURSE_LECTURE_CHART_READ_RESPONSE_SCHEMA,
  COURSE_LECTURE_CHART_SCREEN_RESPONSE_SCHEMA,
  CHART_UNCLEAR,
  checkCourseLectureChart,
  courseLectureChartItemKeyPrefix,
  courseLectureChartsConfigSchema,
  decideCourseLectureChartCase,
  expectedHourStem,
  expectedMonthStem,
  extractYears,
  ganzhiFromIndex,
  ganzhiIndex,
  groupCourseLectureChartFrames,
  pickCourseLectureChartDetailFrames,
  planCourseLectureChartRuns,
  planCourseLectureChartWindow,
  spreadIndices,
  splitCourseLectureThumbs,
  validateCourseLectureChartRead,
  validateCourseLectureChartScreen,
  voteCourseLectureChartValues,
  type CourseLectureChartConsensus,
  type CourseLectureChartObservation,
  type CourseLectureChartReading,
} from "./courseLectureCharts";

/* 全部为虚构命盘（按规则排出的示例，不对应任何课程内容）。 */
const gz = (s: string) => ({ stem: s[0] ?? "", branch: s[1] ?? "" });
function reading(pillars: [string, string, string, string], extra: Partial<CourseLectureChartReading> = {}): CourseLectureChartReading {
  return {
    position: "全屏", label: "", gender: "乾造",
    pillars: { year: gz(pillars[0]), month: gz(pillars[1]), day: gz(pillars[2]), hour: gz(pillars[3]) },
    dayun: [], liunian: [], birthText: "", ageText: "", verbatimText: "", note: "",
    ...extra,
  };
}
function consensus(pillars: [string, string, string, string], extra: Partial<CourseLectureChartConsensus> = {}): CourseLectureChartConsensus {
  return { gender: "乾造", pillars: { year: gz(pillars[0]), month: gz(pillars[1]), day: gz(pillars[2]), hour: gz(pillars[3]) }, dayun: [], liunian: [], birthText: "", ...extra };
}
const VALID: [string, string, string, string] = ["甲子", "丙寅", "戊辰", "壬子"];
const dayunForward = ["丁卯", "戊辰", "己巳", "庚午"].map((g, i) => ({ ...gz(g), ageText: String(3 + i * 10) }));

describe("干支基础", () => {
  it("60 甲子序号与反查一一对应；阴阳不配判非法", () => {
    expect(ganzhiIndex("甲", "子")).toBe(0);
    expect(ganzhiIndex("甲", "戌")).toBe(10);
    expect(ganzhiIndex("癸", "亥")).toBe(59);
    expect(ganzhiIndex("甲", "丑")).toBe(-1);
    expect(ganzhiIndex(CHART_UNCLEAR, "子")).toBe(-1);
    const all = Array.from({ length: 60 }, (_, i) => ganzhiFromIndex(i));
    expect(new Set(all).size).toBe(60);
    all.forEach((g, i) => expect(ganzhiIndex(g[0]!, g[1]!)).toBe(i));
  });

  it("五虎遁与五鼠遁", () => {
    expect(expectedMonthStem("甲", "寅")).toBe("丙");
    expect(expectedMonthStem("乙", "寅")).toBe("戊");
    expect(expectedMonthStem("戊", "子")).toBe("甲");
    expect(expectedMonthStem("癸", "丑")).toBe("乙");
    expect(expectedHourStem("甲", "子")).toBe("甲");
    expect(expectedHourStem("乙", "子")).toBe("丙");
    expect(expectedHourStem("丁", "子")).toBe("庚");
    expect(expectedHourStem("戊", "子")).toBe("壬");
    expect(expectedHourStem("己", "亥")).toBe("乙");
  });

  it("从文字里取公历年份", () => {
    expect(extractYears("出生公历1984年2月20日")).toEqual([1984]);
    expect(extractYears("2024 甲辰")).toEqual([2024]);
    expect(extractYears("12345 年")).toEqual([]);
  });
});

describe("命盘校验（纯代码）", () => {
  const byName = (checks: ReturnType<typeof checkCourseLectureChart>) => Object.fromEntries(checks.map((c) => [c.name, c.status]));

  it("合规命盘：四柱合法、五虎遁、五鼠遁、大运阳男顺排、流年与出生年都过", () => {
    const checks = checkCourseLectureChart(consensus(VALID, {
      dayun: dayunForward, liunian: [{ ...gz("甲辰"), yearText: "2024" }], birthText: "出生公历1984年2月20日",
    }), ["戊辰", "壬", "甲辰"]);
    expect(checks.filter((c) => c.status !== "pass")).toEqual([]);
    expect(checks).toHaveLength(10);
  });

  it("月干不合五虎遁、时干不合五鼠遁、干支阴阳不配：各自判 fail，说明应为何字", () => {
    const checks = checkCourseLectureChart(consensus(["甲子", "戊寅", "戊辰", "丁丑"]));
    const named = byName(checks);
    expect(named["五虎遁（月干合年干）"]).toBe("fail");
    expect(checks.find((c) => c.name === "五虎遁（月干合年干）")!.detailZh).toContain("应为 丙寅");
    expect(named["五鼠遁（时干合日干）"]).toBe("fail");
    expect(byName(checkCourseLectureChart(consensus(["甲丑", "丙寅", "戊辰", "壬子"])))["年柱合法"]).toBe("fail");
  });

  it("有字未定（unclear）的项一律 skip，不推算", () => {
    const named = byName(checkCourseLectureChart(consensus(["甲子", `${CHART_UNCLEAR[0]}`, "戊辰", "壬子"], { pillars: { year: gz("甲子"), month: { stem: CHART_UNCLEAR, branch: "寅" }, day: gz("戊辰"), hour: gz("壬子") } })));
    expect(named["月柱合法"]).toBe("skip");
    expect(named["五虎遁（月干合年干）"]).toBe("skip");
    expect(named["五鼠遁（时干合日干）"]).toBe("pass");
  });

  it("大运：方向与乾坤阴阳不合、首步不与月柱相邻、中途断开都判 fail", () => {
    const backward = ["乙丑", "甲子"].map((g) => ({ ...gz(g), ageText: "" }));
    expect(byName(checkCourseLectureChart(consensus(VALID, { dayun: backward })))["大运与月柱顺逆相接"]).toBe("fail");
    expect(byName(checkCourseLectureChart(consensus(VALID, { gender: "坤造", dayun: backward })))["大运与月柱顺逆相接"]).toBe("pass");
    expect(byName(checkCourseLectureChart(consensus(VALID, { dayun: [{ ...gz("庚午"), ageText: "" }] })))["大运与月柱顺逆相接"]).toBe("fail");
    const broken = ["丁卯", "己巳"].map((g) => ({ ...gz(g), ageText: "" }));
    expect(byName(checkCourseLectureChart(consensus(VALID, { dayun: broken })))["大运与月柱顺逆相接"]).toBe("fail");
    expect(byName(checkCourseLectureChart(consensus(VALID, { gender: "未标明", dayun: dayunForward })))["大运与月柱顺逆相接"]).toBe("pass");
  });

  it("流年与公历年份不符、年柱与出生年份不符、讲解关键词不在盘上：fail", () => {
    const named = byName(checkCourseLectureChart(consensus(VALID, { liunian: [{ ...gz("乙巳"), yearText: "2024年" }], birthText: "公历1990年" }), ["辛酉"]));
    expect(named["流年与公历年份"]).toBe("fail");
    expect(named["年柱与出生年份"]).toBe("fail");
    expect(named["与讲解提到的干支相容"]).toBe("fail");
    // 立春前生：年柱为上一年干支，相容
    expect(byName(checkCourseLectureChart(consensus(VALID, { birthText: "公历1985年1月20日" })))["年柱与出生年份"]).toBe("pass");
  });
});

describe("表决与命例结论", () => {
  const obs = (i: number, chart: CourseLectureChartReading, extra: Partial<CourseLectureChartObservation> = {}): CourseLectureChartObservation => ({
    stem: "bazi44-L01-s001", atSec: 10 + i, frameIndex: i, groupKey: `g${Math.floor(i / 2)}`, chartIndex: 0, chart, ...extra,
  });

  it("逐字表决：agreed / majority / contested / unclear 与一致率、证据帧", () => {
    const v = voteCourseLectureChartValues([{ value: "己", frame: "a@1s" }, { value: "己", frame: "a@2s" }, { value: CHART_UNCLEAR, frame: "a@3s" }]);
    expect(v).toMatchObject({ status: "agreed", top: "己", topCount: 2, known: 2, total: 3, rate: 0.667 });
    expect(v.distribution["己"]!.frames).toEqual(["a@1s", "a@2s"]);
    expect(voteCourseLectureChartValues([{ value: "己", frame: "" }, { value: "己", frame: "" }, { value: "巳", frame: "" }]).status).toBe("majority");
    expect(voteCourseLectureChartValues([{ value: "己", frame: "" }, { value: "巳", frame: "" }]).status).toBe("contested");
    expect(voteCourseLectureChartValues([{ value: CHART_UNCLEAR, frame: "" }]).status).toBe("unclear");
    expect(voteCourseLectureChartValues([{ value: "己", frame: "" }]).status).toBe("single");
  });

  it("多帧一致且校验全过 → verified；读数条数对账", () => {
    const r = decideCourseLectureChartCase("demo-c1", [0, 1, 2].map((i) => obs(i, reading(VALID, { dayun: dayunForward }))), { framesRead: 3 });
    expect(r.verdict).toBe("verified");
    expect(r.counts).toEqual({ readings: 3, primary: 3, others: 0, unassigned: 0, framesRead: 3 });
    expect(r.primary!.positions["month.stem"]).toMatchObject({ top: "丙", status: "agreed", rate: 1 });
    expect(r.primary!.consensus.pillars.hour).toEqual(gz("壬子"));
  });

  it("一字有分歧 → partial（列出未一致的字）；只有一帧 → unresolved（无从对照）；全不认识 → unresolved", () => {
    const split = decideCourseLectureChartCase("demo-c2", [
      obs(0, reading(VALID)), obs(1, reading(VALID)), obs(2, reading(["甲子", "丙寅", "戊戌", "壬子"])),
    ], { framesRead: 3 });
    expect(split.verdict).toBe("partial");
    expect(split.primary!.positions["day.branch"]!.status).toBe("majority");
    expect(split.reasonsZh.join("")).toContain("日支（majority）");
    const single = decideCourseLectureChartCase("demo-c3", [obs(0, reading(VALID))], { framesRead: 1 });
    expect(single.verdict).toBe("unresolved");
    expect(single.primary!.positions["year.stem"]!.status).toBe("single");
    expect(single.reasonsZh.join("")).toContain("只读到 1 帧");
    const blank = reading(["", "", "", ""], { pillars: { year: { stem: CHART_UNCLEAR, branch: CHART_UNCLEAR }, month: gz(""), day: gz(""), hour: gz("") } });
    const none = decideCourseLectureChartCase("demo-c4", [obs(0, blank)], { framesRead: 1 });
    expect(none).toMatchObject({ verdict: "unresolved", counts: { readings: 1, unassigned: 1, primary: 0 } });
    expect(decideCourseLectureChartCase("demo-c5", [], { framesRead: 2 }).verdict).toBe("unresolved");
  });

  it("多帧一致但校验不过（五虎遁）→ 不给 verified", () => {
    const bad: [string, string, string, string] = ["甲子", "戊寅", "戊辰", "壬子"];
    const r = decideCourseLectureChartCase("demo-c6", [0, 1].map((i) => obs(i, reading(bad))), { framesRead: 2 });
    expect(r.verdict).toBe("partial");
    expect(r.reasonsZh.join("")).toContain("五虎遁");
  });

  it("同屏另一张盘单独成簇，不参与结论；主盘取来自最多帧的簇", () => {
    const other = reading(["乙丑", "戊寅", "庚午", "丙子"]);
    const r = decideCourseLectureChartCase("demo-c7", [
      obs(0, reading(VALID)), obs(0, other, { chartIndex: 1 }), obs(1, reading(VALID)), obs(2, reading(VALID)),
    ], { framesRead: 3 });
    expect(r.counts).toEqual({ readings: 4, primary: 3, others: 1, unassigned: 0, framesRead: 3 });
    expect(r.others).toHaveLength(1);
    expect(r.verdict).toBe("verified");
  });
});

describe("帧差分组", () => {
  const W = 16;
  const H = 9;
  const frame = (fill: number, patch?: { x: number; y: number; v: number; w?: number }) => {
    const t = new Uint8Array(W * H).fill(fill);
    if (patch) for (let y = patch.y; y < patch.y + 2; y += 1) for (let x = patch.x; x < patch.x + (patch.w ?? 2); x += 1) t[y * W + x] = patch.v;
    return t;
  };

  it("同一画面合成一组；换画面开新组；与锚点比较（渐进圈画也能分出）", () => {
    const thumbs = [frame(10), frame(10), frame(200), frame(200), frame(200, { x: 2, y: 2, v: 0, w: 6 }), frame(200, { x: 2, y: 2, v: 0, w: 6 })];
    const { groups } = groupCourseLectureChartFrames(thumbs, { pixelDelta: 32, changeFraction: 0.05 });
    expect(groups.map((g) => g.frameIndices)).toEqual([[0, 1], [2, 3], [4, 5]]);
    expect(groups.map((g) => g.representative)).toEqual([0, 2, 4]);
  });

  it("动态区域（每帧都在变的摄像头小窗）被屏蔽，不把每帧切成一组", () => {
    const thumbs = Array.from({ length: 8 }, (_, i) => frame(100, { x: 12, y: 6, v: i % 2 ? 0 : 255 }));
    const res = groupCourseLectureChartFrames(thumbs, { pixelDelta: 32, changeFraction: 0.01, width: W, dilate: 1 });
    expect(res.dynamicPixels).toBe(16); // 2×2 小窗向外扩 1 像素：4×4
    expect(res.maskDisabled).toBe(false);
    expect(res.groups).toHaveLength(1);
    // 两页来回切 3 次（每个字像素只变 3 次 < 6）：不当动态，照常分组
    const flip = [0, 0, 1, 1, 0, 0, 1, 1].map((k) => frame(100, k ? { x: 2, y: 2, v: 0, w: 4 } : undefined));
    expect(groupCourseLectureChartFrames(flip, { pixelDelta: 32, changeFraction: 0.01, width: W }).groups).toHaveLength(4);
    // 动态区域过大（整屏在变）：不屏蔽
    const busy = Array.from({ length: 8 }, (_, i) => new Uint8Array(W * H).fill(i % 2 ? 0 : 255));
    const all = groupCourseLectureChartFrames(busy, { pixelDelta: 32, changeFraction: 0.01, width: W });
    expect(all.maskDisabled).toBe(true);
    expect(all.groups).toHaveLength(8);
    const noMask = groupCourseLectureChartFrames(thumbs.slice(0, 2), { pixelDelta: 32, changeFraction: 0.01 });
    expect(noMask.groups).toHaveLength(2);
  });

  it("缩略图流切分与尺寸核对", () => {
    expect(splitCourseLectureThumbs(new Uint8Array(W * H * 3), W, H)).toHaveLength(3);
    expect(() => splitCourseLectureThumbs(new Uint8Array(W * H + 1), W, H)).toThrow("整数倍");
    expect(() => groupCourseLectureChartFrames([new Uint8Array(4), new Uint8Array(5)], { pixelDelta: 1, changeFraction: 0 })).toThrow("不一致");
  });
});

describe("时间窗、预筛、同盘画面段与细读取帧", () => {
  it("时间窗按分片时长截断；超上限均匀降采样", () => {
    expect(planCourseLectureChartWindow({ startSec: 280, endSec: 320, durationSec: 301.5, fps: 1, maxFrames: 3000 }))
      .toMatchObject({ startSec: 280, endSec: 301.5, clipped: true, fps: 1, downsampled: false, expectedFrames: 22 });
    expect(planCourseLectureChartWindow({ startSec: 0, endSec: 300, durationSec: 300, fps: 10, maxFrames: 600 })).toMatchObject({ fps: 2, downsampled: true, expectedFrames: 600 });
    expect(() => planCourseLectureChartWindow({ startSec: 400, endSec: 420, durationSec: 300, fps: 1, maxFrames: 10 })).toThrow("不在分片时长");
  });

  it("均匀取下标", () => {
    expect(spreadIndices(10, 3)).toEqual([0, 5, 9]);
    expect(spreadIndices(2, 3)).toEqual([0, 1]);
    expect(spreadIndices(7, 1)).toEqual([3]);
    expect(spreadIndices(0, 3)).toEqual([]);
  });

  it("预筛回包：条数、帧号、标记自洽，任一不合整份拒", () => {
    const ok = { frames: [{ frameId: "F0000", hasChart: false, chartCount: 0, sameChartsAsPrevious: false }, { frameId: "F0003", hasChart: true, chartCount: 1, sameChartsAsPrevious: false }] };
    expect(validateCourseLectureChartScreen(ok, ["F0000", "F0003"]).frames).toHaveLength(2);
    expect(() => validateCourseLectureChartScreen({ frames: ok.frames.slice(0, 1) }, ["F0000", "F0003"])).toThrow("条数对账不一致");
    expect(() => validateCourseLectureChartScreen({ frames: [ok.frames[0], { ...ok.frames[1], frameId: "F0009" }] }, ["F0000", "F0003"])).toThrow("不是送出的帧");
    expect(() => validateCourseLectureChartScreen({ frames: [ok.frames[0], { ...ok.frames[1], chartCount: 0 }] }, ["F0000", "F0003"])).toThrow("chartCount=0");
  });

  it("同盘画面段：同盘并入（隔着无盘画面也并入），换盘开新段；每段均匀取帧、可设上限", () => {
    const groups = [
      { id: 0, frameIndices: [0, 1], representative: 0 },
      { id: 1, frameIndices: [2, 3, 4, 5], representative: 3 },
      { id: 2, frameIndices: [6], representative: 6 },
      { id: 3, frameIndices: [7, 8], representative: 7 },
      { id: 4, frameIndices: [9, 10, 11], representative: 10 },
    ];
    const screen = new Map([
      [0, { hasChart: false, sameChartsAsPrevious: false }], [1, { hasChart: true, sameChartsAsPrevious: false }],
      [2, { hasChart: false, sameChartsAsPrevious: false }], [3, { hasChart: true, sameChartsAsPrevious: true }],
      [4, { hasChart: true, sameChartsAsPrevious: false }],
    ]);
    const runs = planCourseLectureChartRuns(groups, screen);
    expect(runs.map((r) => r.frameIndices)).toEqual([[2, 3, 4, 5, 7, 8], [9, 10, 11]]);
    expect(pickCourseLectureChartDetailFrames(runs, { samplesPerRun: 3 })).toEqual([
      { frameIndex: 2, runId: 0 }, { frameIndex: 5, runId: 0 }, { frameIndex: 8, runId: 0 },
      { frameIndex: 9, runId: 1 }, { frameIndex: 10, runId: 1 }, { frameIndex: 11, runId: 1 },
    ]);
    expect(pickCourseLectureChartDetailFrames(runs, { samplesPerRun: 3, maxDetailFrames: 2 }).map((p) => p.frameIndex)).toEqual([2, 11]);
  });

  it("细读回包：只许单字干支 / unclear / 空；条数照实", () => {
    const value = { charts: [reading(VALID, { dayun: dayunForward })] };
    expect(validateCourseLectureChartRead(value).counts).toEqual({ charts: 1, dayun: 4, liunian: 0 });
    const bad = { charts: [reading(VALID, { pillars: { ...reading(VALID).pillars, year: { stem: "甲子", branch: "子" } } })] };
    expect(() => validateCourseLectureChartRead(bad)).toThrow("结构不合规");
    expect(() => validateCourseLectureChartRead({ charts: [{ ...reading(VALID), gender: "男" }] })).toThrow("结构不合规");
  });
});

describe("配置与证据路径", () => {
  const base = { course: "bazi44", mode: "charts", tasks: [{ stem: "bazi44-L09-s005", startSec: 12, endSec: 300, caseId: "demo-c1" }] };

  it("缺省：每秒 1 帧、PNG、每段同盘 3 帧、预筛 LOW / 细读 HIGH、只走 Vertex", () => {
    expect(courseLectureChartsConfigSchema.parse(base)).toMatchObject({
      fps: 1, frameFormat: "png", samplesPerRun: 3, screenThinkingLevel: "LOW", thinkingLevel: "HIGH", routes: ["vertex"], maxFramesPerItem: 3000,
    });
  });

  it("拒收：分片名不合、窗口超过单段上限、起止颠倒、重复项、命例 id 含非法字符、关键词不是干支", () => {
    const bad = (task: Record<string, unknown>) => courseLectureChartsConfigSchema.safeParse({ ...base, tasks: [{ ...base.tasks[0], ...task }] }).success;
    expect(bad({ stem: "other-L09-s005" })).toBe(false);
    expect(bad({ startSec: 0, endSec: 400 })).toBe(false);
    expect(bad({ startSec: 30, endSec: 20 })).toBe(false);
    expect(bad({ caseId: "命例一" })).toBe(false);
    expect(bad({ spokenGanzhi: ["甲丑子"] })).toBe(false);
    expect(bad({ spokenGanzhi: ["甲子", "壬"] })).toBe(true);
    expect(courseLectureChartsConfigSchema.safeParse({ ...base, tasks: [base.tasks[0], base.tasks[0]] }).success).toBe(false);
  });

  it("证据路径含命例、分片、时间窗、来源版本、模型、fps、帧格式、提示词版本", () => {
    expect(courseLectureChartItemKeyPrefix({ course: "bazi44", task: { caseId: "demo-c1", stem: "bazi44-L09-s005", startSec: 12, endSec: 300.25 }, generation: "17", model: "gemini-3.8-flash", fps: 1, frameFormat: "png" }))
      .toBe("course-lecture-read/bazi44/chart-reread/demo-c1/bazi44-L09-s005-12-300_3/g17/gemini-3.8-flash-fps1-png-c2");
  });
});

describe("Vertex responseSchema 保守口径（细读曾因 Schema 过于复杂一律 HTTP 400）", () => {
  const enums = (node: unknown, out: unknown[][] = []): unknown[][] => {
    if (Array.isArray(node)) node.forEach((n) => enums(n, out));
    else if (node && typeof node === "object") {
      const rec = node as Record<string, unknown>;
      if (Array.isArray(rec.enum)) out.push(rec.enum);
      Object.keys(rec).forEach((k) => { if (k !== "enum") enums(rec[k], out); });
    }
    return out;
  };
  it("细读与预筛 Schema：枚举值总数很少、没有空字符串枚举；只用文档列出的关键字", () => {
    for (const schema of [COURSE_LECTURE_CHART_READ_RESPONSE_SCHEMA, COURSE_LECTURE_CHART_SCREEN_RESPONSE_SCHEMA]) {
      const all = enums(schema);
      expect(all.reduce((n, e) => n + e.length, 0)).toBeLessThanOrEqual(4);
      expect(all.every((e) => e.every((v) => typeof v === "string" && v !== ""))).toBe(true);
      const keys = new Set<string>();
      const walk = (node: unknown) => {
        if (Array.isArray(node)) { node.forEach(walk); return; }
        if (!node || typeof node !== "object") return;
        const rec = node as Record<string, unknown>;
        Object.keys(rec).forEach((k) => keys.add(k));
        if (rec.properties) Object.keys(rec.properties as object).forEach((k) => walk((rec.properties as Record<string, unknown>)[k]));
        if (rec.items) walk(rec.items);
      };
      walk(schema);
      expect(Array.from(keys).sort()).toEqual(expect.arrayContaining(["type"]));
      expect(Array.from(keys).filter((k) => !["type", "description", "properties", "required", "propertyOrdering", "items", "enum", "nullable"].includes(k))).toEqual([]);
    }
  });
});
