import { describe, expect, it } from "vitest";
import { BAZI_CITIES, BAZI_CITY_PROVINCES, baziCityLabel, findBaziCity } from "@shared/baziCities";
import type { BaziTopicSection } from "@shared/baziDiagnosis";
import { EMPTY_BAZI_LIVE, beginBaziConnection, reduceBaziEvent } from "./baziLiveState";
import { parseBaziSseFrame } from "./baziStream";
import { planGuoxueReport, shouldSplitTopicTiming } from "./guoxueReportPlan";
import {
  buildGuoxueInput,
  clampDay,
  daysInMonth,
  formatUtcOffset,
  formatYearsZh,
  friendlyGuoxueError,
  guoxueProgressPercent,
  initialGuoxueForm,
  isLateZiHour,
  needsChinaDstHint,
  resolvePlace,
  resolveMonthlyPrice,
  localGuoxueCredits,
  guoxueOutlookFields,
  guoxueOutlookState,
  monthlyPriceNoteZh,
  guoxueLiveProgress,
  type GuoxueFormState,
} from "./guoxueForm";

const filled = (over: Partial<GuoxueFormState> = {}): GuoxueFormState => ({
  ...initialGuoxueForm(2026),
  gender: "female",
  year: 1988,
  month: 6,
  day: 15,
  hour: 10,
  minute: 30,
  topics: ["career", "wealth"],
  maritalStatus: "married",
  ...over,
});

describe("日期上限", () => {
  it("闰年与平年二月", () => {
    expect(daysInMonth(2000, 2)).toBe(29);
    expect(daysInMonth(1900, 2)).toBe(28);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2023, 2)).toBe(28);
    expect(daysInMonth(null, 2)).toBe(29);
    expect(daysInMonth(2023, 4)).toBe(30);
    expect(daysInMonth(2023, null)).toBe(31);
  });
  it("改月后日收到上限", () => {
    expect(clampDay(31, 2023, 2)).toBe(28);
    expect(clampDay(30, 2024, 2)).toBe(29);
    expect(clampDay(15, 2023, 2)).toBe(15);
    expect(clampDay(null, 2023, 2)).toBeNull();
  });
});

describe("提示", () => {
  it("夏令时只对 1986–1991 大陆出生", () => {
    expect(needsChinaDstHint(1986, true)).toBe(true);
    expect(needsChinaDstHint(1991, true)).toBe(true);
    expect(needsChinaDstHint(1985, true)).toBe(false);
    expect(needsChinaDstHint(1988, false)).toBe(false);
  });
  it("晚子时", () => {
    expect(isLateZiHour(23)).toBe(true);
    expect(isLateZiHour(0)).toBe(false);
  });
});

describe("出生地", () => {
  it("城市表：经度两位小数、无重复、港澳台带 480", () => {
    const keys = new Set<string>();
    for (const c of BAZI_CITIES) {
      expect(Math.round(c.longitude * 100) / 100).toBe(c.longitude);
      expect(c.longitude).toBeGreaterThan(73);
      expect(c.longitude).toBeLessThan(135.1);
      const key = `${c.province}/${c.city}`;
      expect(keys.has(key)).toBe(false);
      keys.add(key);
      if (["香港", "澳门", "台湾"].includes(c.province)) expect(c.timezoneOffsetMinutes).toBe(480);
      else expect(c.timezoneOffsetMinutes).toBeUndefined();
      expect(baziCityLabel(c).length).toBeLessThanOrEqual(40);
    }
    expect(BAZI_CITY_PROVINCES.length).toBe(34);
  });
  it("直辖市与港澳展示名只写一级", () => {
    expect(baziCityLabel(findBaziCity("北京", "北京市")!)).toBe("北京");
    expect(baziCityLabel(findBaziCity("香港", "香港")!)).toBe("香港");
    expect(baziCityLabel(findBaziCity("广东", "广州市")!)).toBe("广东 广州市");
  });
  it("大陆城市不带时区、港澳台不按大陆", () => {
    const gz = resolvePlace({ kind: "city", province: "广东", city: "广州市" });
    expect(gz.bornInMainlandChina).toBe(true);
    expect(gz.birthplace).toEqual({ label: "广东 广州市", longitude: 113.26 });
    const tp = resolvePlace({ kind: "city", province: "台湾", city: "台北市" });
    expect(tp.bornInMainlandChina).toBe(false);
    expect(tp.birthplace?.timezoneOffsetMinutes).toBe(480);
  });
  it("其他地区", () => {
    const ok = resolvePlace({ kind: "other", longitude: "-73.94", offsetMinutes: "-300" });
    expect(ok).toEqual({ bornInMainlandChina: false, birthplace: { label: "其他地区（西经 73.94°）", longitude: -73.94, timezoneOffsetMinutes: -300 } });
    expect(resolvePlace({ kind: "other", longitude: "200", offsetMinutes: "0" }).invalidZh).toBeTruthy();
    expect(resolvePlace({ kind: "other", longitude: "10", offsetMinutes: "" }).invalidZh).toBeTruthy();
    expect(formatUtcOffset(330)).toBe("UTC+5:30");
    expect(formatUtcOffset(-210)).toBe("UTC−3:30");
  });
});

describe("表单 → 契约输入", () => {
  it("封面色调：自动匹配不带字段（同旧请求），手选五行才带上", () => {
    expect(initialGuoxueForm(2026).coverPalette).toBe("auto");
    const auto = buildGuoxueInput(filled(), { currentYear: 2026, canIncludeAdminOnly: false });
    expect(auto.ok && "coverPalette" in auto.input).toBe(false);
    const picked = buildGuoxueInput(filled({ coverPalette: "金" }), { currentYear: 2026, canIncludeAdminOnly: false });
    expect(picked.ok && picked.input.coverPalette).toBe("金");
  });
  it("勾选项按界面顺序、不带站长开关", () => {
    const r = buildGuoxueInput(filled({ includeAdminOnly: true }), { currentYear: 2026, canIncludeAdminOnly: false });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.input.topics).toEqual(["wealth", "career"]);
    expect(r.input.includeAdminOnly).toBeUndefined();
    expect(r.input.bornInMainlandChina).toBe(true);
    expect(r.input.birthplace).toBeUndefined();
    expect(r.input.startYear).toBe(2026);
  });
  it("站长可带", () => {
    const r = buildGuoxueInput(filled({ includeAdminOnly: true }), { currentYear: 2026, canIncludeAdminOnly: true });
    expect(r.ok && r.input.includeAdminOnly).toBe(true);
  });
  it("缺项给出中文提示", () => {
    const r = buildGuoxueInput(initialGuoxueForm(2026), { currentYear: 2026, canIncludeAdminOnly: false });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problemsZh).toContain("请选择性别");
    expect(r.problemsZh).toContain("请至少勾选一项");
    expect(r.problemsZh).toContain("请选择婚姻状况");
  });
  it("婚姻状况必填；单身还要选在学 / 已工作；其余状况不带在学字段", () => {
    const opts = { currentYear: 2026, canIncludeAdminOnly: false };
    const none = buildGuoxueInput(filled({ maritalStatus: "" }), opts);
    expect(none.ok).toBe(false);
    const single = buildGuoxueInput(filled({ maritalStatus: "single" }), opts);
    expect(!single.ok && single.problemsZh).toContain("请选择在学或已工作");
    const student = buildGuoxueInput(filled({ maritalStatus: "single", singleStage: "student" }), opts);
    expect(student.ok && student.input.maritalStatus).toBe("single");
    expect(student.ok && student.input.singleStage).toBe("student");
    const married = buildGuoxueInput(filled({ maritalStatus: "married", singleStage: "student" }), opts);
    expect(married.ok && "singleStage" in married.input).toBe(false);
    expect(married.ok && "outlookSpan" in married.input).toBe(false);
  });
  it("起算年份范围", () => {
    expect(buildGuoxueInput(filled({ startYear: "1980" }), { currentYear: 2026, canIncludeAdminOnly: false }).ok).toBe(false);
    expect(buildGuoxueInput(filled({ startYear: "2046" }), { currentYear: 2026, canIncludeAdminOnly: false }).ok).toBe(true);
    expect(buildGuoxueInput(filled({ startYear: "2047" }), { currentYear: 2026, canIncludeAdminOnly: false }).ok).toBe(false);
  });
});

describe("文案与进度", () => {
  it("错误句过滤", () => {
    expect(friendlyGuoxueError(new Error("积分不足，请先充值"), "兜底")).toBe("积分不足，请先充值");
    expect(friendlyGuoxueError(new Error("Gemini 通道超时了"), "兜底")).toBe("兜底");
    expect(friendlyGuoxueError(new Error("fetch failed"), "兜底")).toBe("兜底");
  });
  it("进度按节数", () => {
    expect(guoxueProgressPercent(0, 3)).toBe(0);
    expect(guoxueProgressPercent(2, 3)).toBe(67);
    expect(guoxueProgressPercent(1, 0)).toBe(0);
  });
  it("年份", () => {
    expect(formatYearsZh([2028, 2026, 2027])).toBe("2026–2028 年");
    expect(formatYearsZh([2026])).toBe("2026 年");
  });
});

describe("流式拼装", () => {
  const section: BaziTopicSection = { topic: "wealth", overviewZh: "总论", years: [], warnings: [] };
  it("SSE 帧解析", () => {
    expect(parseBaziSseFrame('event: stage\ndata: {"labelZh":"排盘中"}')).toEqual({ event: "stage", data: { labelZh: "排盘中" } });
    expect(parseBaziSseFrame(": ping")).toBeNull();
    expect(parseBaziSseFrame('event: unknown\ndata: {}')).toBeNull();
  });
  it("delta 追加、section 落定、重连后不重复", () => {
    let s = reduceBaziEvent(EMPTY_BAZI_LIVE, { event: "delta", data: { topic: "wealth", text: "财" } });
    s = reduceBaziEvent(s, { event: "delta", data: { topic: "wealth", text: "运" } });
    expect(s.drafts.wealth).toBe("财运");
    s = beginBaziConnection(s);
    s = reduceBaziEvent(s, { event: "delta", data: { topic: "wealth", text: "财" } });
    expect(s.drafts.wealth).toBe("财");
    s = reduceBaziEvent(s, { event: "section", data: section });
    expect(s.drafts.wealth).toBeUndefined();
    expect(s.sections.wealth).toBe(section);
    s = reduceBaziEvent(s, { event: "delta", data: { topic: "wealth", text: "迟到" } });
    expect(s.drafts.wealth).toBeUndefined();
  });
  it("封面图先于 frame 到达也能补上", () => {
    let s = reduceBaziEvent(EMPTY_BAZI_LIVE, { event: "cover_image", data: { imageUrl: "/img/a.png" } });
    expect(s.pendingCoverImage).toBe("/img/a.png");
    const frame = {
      cover: { kickerZh: "", titleZh: "", subtitleZh: "", taglineZh: "", couplet: { upperZh: "", lowerZh: "", horizontalZh: "" }, metaLines: [] },
      palette: { element: "金" as const, templateId: "x", reasonZh: "" },
      imagery: { leadZh: "", cards: [], keyLineZh: "" },
      strongPoints: [],
      noblePoints: [],
    };
    s = reduceBaziEvent(s, { event: "frame", data: frame });
    expect(s.frame?.cover.imageUrl).toBe("/img/a.png");
    s = reduceBaziEvent(s, { event: "error", data: { messageZh: "没有完成", refunded: true } });
    expect(s.failure).toEqual({ messageZh: "没有完成", refunded: true });
  });
});

describe("报告分页与实际事件序列", () => {
  const frame = {
    cover: { kickerZh: "k", titleZh: "t", subtitleZh: "", taglineZh: "", couplet: { upperZh: "", lowerZh: "", horizontalZh: "" }, metaLines: [] },
    palette: { element: "金" as const, templateId: "x", reasonZh: "" },
    imagery: { leadZh: "", cards: [], keyLineZh: "" },
    strongPoints: [],
    noblePoints: [],
  };
  const month = (year: number, gz: string) => ({ year, ganzhi: gz, rangeZh: "", level: "steady" as const, textZh: "" });
  const wealth: BaziTopicSection = {
    topic: "wealth", overviewZh: "总论", years: [], warnings: [],
    months: [month(2027, "壬寅"), month(2028, "甲寅"), month(2027, "癸卯")],
    windows: [{ labelZh: "可收的口", whenZh: "四月", textZh: "" }],
  };
  const career: BaziTopicSection = { topic: "career", overviewZh: "总论", years: [], warnings: [], windows: [{ labelZh: "w", whenZh: "", textZh: "" }] };

  it("chart → frame → intro 整段 → 逐节 section → done（cross 只在 done 里）", () => {
    let s = reduceBaziEvent(EMPTY_BAZI_LIVE, { event: "chart", data: { pillars: { year: "甲子", month: "乙丑", day: "丙寅", hour: "丁卯" }, dayMaster: "丙", conventionsZh: [], years: [2027, 2028], luckGanzhi: [] } });
    s = reduceBaziEvent(s, { event: "frame", data: frame });
    s = reduceBaziEvent(s, { event: "delta", data: { topic: "intro", text: "开篇整段" } });
    expect(s.introDraft).toBe("开篇整段");
    const topics = ["wealth", "career"] as const;
    const progress = () => guoxueProgressPercent(topics.filter((t) => s.sections[t]).length, topics.length);
    expect(progress()).toBe(0);
    s = reduceBaziEvent(s, { event: "section", data: wealth });
    expect(progress()).toBe(50);
    s = reduceBaziEvent(s, { event: "section", data: career });
    expect(progress()).toBe(100);
    const cross = { years: [2027, 2028], rows: [], highlights: [], closingZh: "" };
    const view = { jobId: "j", status: "done" as const, span: "year3" as const, topics: [...topics], chargedCredits: 0, frame: { ...frame, cross }, sections: [wealth, career] };
    s = reduceBaziEvent(s, { event: "done", data: view });
    const before = planGuoxueReport({ span: "year3", topics: [...topics], frame: s.frame, sections: s.sections, streaming: true });
    expect(before.some((p) => p.kind === "cross")).toBe(false);
    const after = planGuoxueReport({ span: "year3", topics: [...topics], frame: s.final!.frame, sections: s.sections, introZh: s.introDraft, streaming: false });
    expect(after.map((p) => p.kind)).toEqual(["cover", "imagery", "points", "topic", "months", "months", "topic", "cross"]);
    const m = after.filter((p) => p.kind === "months");
    expect(m.map((p) => p.kind === "months" && p.year)).toEqual([2027, 2028]);
    expect(m[0].kind === "months" && m[0].months.length).toBe(2);
    expect(m[0].kind === "months" && m[0].windows).toBeUndefined();
    expect(m[1].kind === "months" && m[1].windows?.length).toBe(1);
    const topicPages = after.filter((p) => p.kind === "topic");
    expect(topicPages[0].kind === "topic" && topicPages[0].showWindows).toBe(false);
    expect(topicPages[1].kind === "topic" && topicPages[1].showWindows).toBe(true);
    // 逐月页沿用所属勾选项的节号
    expect(m[0].kind === "months" && topicPages[0].kind === "topic" && m[0].index === topicPages[0].index).toBe(true);
  });

  it("站长专属 · 其他：字段存在才有这一页", () => {
    const base = { span: "year1" as const, topics: ["wealth" as const], sections: {}, streaming: false, frame };
    expect(planGuoxueReport(base).some((p) => p.kind === "adminOther")).toBe(false);
    expect(planGuoxueReport({ ...base, adminOnlyOtherZh: [] }).some((p) => p.kind === "adminOther")).toBe(false);
    const withOther = planGuoxueReport({ ...base, adminOnlyOtherZh: ["一句"] });
    expect(withOther[withOther.length - 1].kind).toBe("adminOther");
  });
});

describe("逐月加购", () => {
  it("按时段取价，报价优先", () => {
    expect(resolveMonthlyPrice("year1")).toBe(240);
    expect(resolveMonthlyPrice("year3")).toBe(720);
    expect(resolveMonthlyPrice("luck10")).toBe(2400);
    expect(resolveMonthlyPrice("year1", 200)).toBe(200);
    expect(resolveMonthlyPrice("year3", null)).toBe(720);
    expect(monthlyPriceNoteZh("year1", 240)).toBe("+240 积分（12 个月 × 20）");
    expect(monthlyPriceNoteZh("luck10", 2400)).toBe("+2400 积分（120 个月 × 20）");
  });
  it("合计含逐月", () => {
    expect(localGuoxueCredits("year1", 1, true)).toBe(100 + 10 + 240);
    expect(localGuoxueCredits("year3", 2, true)).toBe(240 + 20 + 720);
    expect(localGuoxueCredits("luck10", 6, true)).toBe(450 + 60 + 2400);
    expect(localGuoxueCredits("luck10", 3, false)).toBe(450 + 30);
  });
  it("勾了才带 includeMonthly", () => {
    const on = buildGuoxueInput(filled({ includeMonthly: true }), { currentYear: 2026, canIncludeAdminOnly: false });
    expect(on.ok && on.input.includeMonthly).toBe(true);
    const off = buildGuoxueInput(filled({ includeMonthly: false }), { currentYear: 2026, canIncludeAdminOnly: false });
    expect(off.ok && off.input.includeMonthly).toBeUndefined();
  });
  it("进度：stage 带 done/total 时按它，否则按节数", () => {
    let s = reduceBaziEvent(EMPTY_BAZI_LIVE, { event: "stage", data: { labelZh: "撰写中", done: 3, total: 12 } });
    expect(guoxueLiveProgress(s.stageProgress, 0, 2)).toBe(25);
    s = reduceBaziEvent(s, { event: "stage", data: { labelZh: "下一步" } });
    expect(s.stageProgress).toEqual({ done: 3, total: 12 });
    expect(guoxueLiveProgress(undefined, 1, 2)).toBe(50);
    expect(guoxueLiveProgress({ done: 1, total: 0 }, 1, 4)).toBe(25);
  });
  it("大运档加购逐月：每个勾选项 × 十个逐月年份，页码连续", () => {
    const years = Array.from({ length: 10 }, (_, i) => 2026 + i);
    const mk = (topic: "wealth" | "career" | "health"): BaziTopicSection => ({
      topic, overviewZh: "", years: [], warnings: [],
      months: years.flatMap((y) => Array.from({ length: 12 }, (_, m) => ({ year: y, ganzhi: "甲子", rangeZh: `${m + 1}`, level: "steady" as const, textZh: "" }))),
      windows: [{ labelZh: "w", whenZh: "", textZh: "" }],
    });
    const topics = ["wealth", "career", "health"] as const;
    const plan = planGuoxueReport({ span: "luck10", topics: [...topics], sections: { wealth: mk("wealth"), career: mk("career"), health: mk("health") }, streaming: false });
    expect(plan.length).toBe(topics.length * 11);
    for (const t of topics) {
      const pages = plan.filter((p) => p.kind === "months" && p.topic === t);
      expect(pages.map((p) => p.kind === "months" && p.year)).toEqual(years);
      expect(pages.every((p) => p.kind === "months" && p.months.length === 12)).toBe(true);
      expect(pages.filter((p) => p.kind === "months" && p.windows).length).toBe(1);
    }
    // 页码 = 下标 + 1，键唯一
    expect(new Set(plan.map((p) => p.key)).size).toBe(plan.length);
  });
  it("没有逐月数据：不出逐月页，窗口卡留在主页", () => {
    const section: BaziTopicSection = { topic: "career", overviewZh: "", years: [], warnings: [], windows: [{ labelZh: "w", whenZh: "", textZh: "" }] };
    const plan = planGuoxueReport({ span: "year3", topics: ["career"], sections: { career: section }, streaming: false });
    expect(plan.some((p) => p.kind === "months")).toBe(false);
    const main = plan.find((p) => p.kind === "topic");
    expect(main?.kind === "topic" && main.showWindows).toBe(true);
    const empty = planGuoxueReport({ span: "year3", topics: ["career"], sections: { career: { ...section, months: [] } }, streaming: false });
    expect(empty.some((p) => p.kind === "months")).toBe(false);
  });
});

describe("应期点", () => {
  const tp = (i: number) => ({ year: 2027, whenZh: "甲辰月", monthRangeZh: "4/5–5/4", datesZh: [], eventZh: `事${i}`, reasonZh: "因", likelihood: "most" as const });
  const warn = { topic: "career" as const, areaZh: "a", periodZh: "p", textZh: "t", preventionZh: "f" };
  const base = (over: Partial<BaziTopicSection>): BaziTopicSection => ({ topic: "career", overviewZh: "", years: [], warnings: [], ...over });

  it("section 事件原样透传 timingPoints", () => {
    const sec = base({ timingPoints: [tp(1), tp(2)] });
    const s = reduceBaziEvent(EMPTY_BAZI_LIVE, { event: "section", data: sec });
    expect(s.sections.career?.timingPoints).toEqual([tp(1), tp(2)]);
  });

  it("内容少：时间线留在主页", () => {
    const sec = base({ timingPoints: [tp(1)], years: [{ year: 2027, ganzhi: "丁未", textZh: "" }], warnings: [warn] });
    expect(shouldSplitTopicTiming(sec)).toBe(false);
    const plan = planGuoxueReport({ span: "year1", topics: ["career"], sections: { career: sec }, streaming: false });
    expect(plan.map((p) => p.kind)).toEqual(["topic"]);
    expect(plan[0].kind === "topic" && plan[0].showTail).toBe(true);
  });

  it("内容多：时间线、警示、窗口卡移到「可能事件应期」页，页码连续", () => {
    const years = Array.from({ length: 3 }, (_, i) => ({ year: 2027 + i, ganzhi: "甲子", textZh: "" }));
    const sec = base({ years, timingPoints: [tp(1), tp(2), tp(3), tp(4)], warnings: [warn], windows: [{ labelZh: "w", whenZh: "", textZh: "" }] });
    expect(shouldSplitTopicTiming(sec)).toBe(true);
    const plan = planGuoxueReport({ span: "year3", topics: ["career", "health"], sections: { career: sec, health: base({ topic: "health" }) }, streaming: false });
    expect(plan.map((p) => p.kind)).toEqual(["topic", "topicTiming", "topic"]);
    const main = plan[0];
    const timing = plan[1];
    expect(main.kind === "topic" && main.showTail).toBe(false);
    expect(main.kind === "topic" && main.showWindows).toBe(false);
    expect(timing.kind === "topicTiming" && timing.showWindows).toBe(true);
    expect(main.kind === "topic" && timing.kind === "topicTiming" && main.index === timing.index).toBe(true);
    expect(new Set(plan.map((p) => p.key)).size).toBe(plan.length);
  });

  it("分项先后：子女紧接在感情之后，不论勾选顺序", () => {
    const plan = planGuoxueReport({ span: "year3", topics: ["relationship", "wealth", "career", "children"], sections: {}, streaming: false });
    expect(plan.filter((p) => p.kind === "topic").map((p) => (p.kind === "topic" ? p.topic : ""))).toEqual(["relationship", "children", "wealth", "career"]);
  });

  it("拆页且有逐月：窗口卡仍在最后一张逐月页", () => {
    const months = [2027, 2028].map((y) => ({ year: y, ganzhi: "甲子", rangeZh: "", level: "steady" as const, textZh: "" }));
    const sec = base({ timingPoints: [tp(1), tp(2), tp(3), tp(4), tp(5)], warnings: [warn, warn], months, windows: [{ labelZh: "w", whenZh: "", textZh: "" }] });
    const plan = planGuoxueReport({ span: "year3", topics: ["career"], sections: { career: sec }, streaming: false });
    expect(plan.map((p) => p.kind)).toEqual(["topic", "topicTiming", "months", "months"]);
    expect(plan[1].kind === "topicTiming" && plan[1].showWindows).toBe(false);
    expect(plan[3].kind === "months" && plan[3].windows?.length).toBe(1);
  });

  it("没有应期点：不拆页", () => {
    expect(shouldSplitTopicTiming(base({ timingPoints: [] , warnings: [warn, warn, warn, warn, warn] }))).toBe(false);
    expect(shouldSplitTopicTiming(undefined)).toBe(false);
  });
});

describe("婚姻状况与往后大势（前台价与服务端同源）", () => {
  it("本地价走契约 baziDiagnosisPrice：在学单身不加价、已婚勾一步加 900、不勾不加价", () => {
    const base = localGuoxueCredits("year1", 2, false);
    expect(base).toBe(120);
    expect(localGuoxueCredits("year1", 2, false, guoxueOutlookFields(filled({ maritalStatus: "single", singleStage: "student" })))).toBe(120);
    expect(localGuoxueCredits("year1", 2, false, guoxueOutlookFields(filled({ maritalStatus: "single", singleStage: "student", includeOutlook: true, outlookSpan: "step2" })))).toBe(120 + 900);
    expect(localGuoxueCredits("year1", 2, false, guoxueOutlookFields(filled({ maritalStatus: "married", includeOutlook: true, outlookSpan: "step1" })))).toBe(120 + 900);
    expect(localGuoxueCredits("year1", 2, false, guoxueOutlookFields(filled({ maritalStatus: "married", includeOutlook: false, outlookSpan: "step3" })))).toBe(120);
    expect(localGuoxueCredits("year1", 2, false, guoxueOutlookFields(filled({ maritalStatus: "divorced", includeOutlook: true, outlookSpan: "half" })))).toBe(120 + 500);
    expect(guoxueOutlookState(filled({ maritalStatus: "single", singleStage: "student" }))).toEqual({ span: "step1", credits: 0, included: "step1" });
    // 单身还没选在学 / 已工作：不带婚姻字段（按未提供报价）
    expect(guoxueOutlookFields(filled({ maritalStatus: "single", singleStage: "", includeOutlook: true }))).toEqual({});
  });
  it("报告有往后大势才出这一页，排在各勾选项之后", () => {
    const outlook = { span: "step1" as const, leadZh: "引", noteZh: "注", halves: [{ key: "甲子-stem", luckGanzhi: "甲子", half: "stem" as const, labelZh: "前五年", yearsZh: "2026–2030 年", relationshipZh: "a", careerZh: "b", wealthZh: "c", childrenZh: "d" }] };
    const sec: BaziTopicSection = { topic: "wealth", overviewZh: "总论", years: [], warnings: [] };
    const frame0 = { cover: { titleZh: "t" } } as never;
    const without = planGuoxueReport({ span: "year1", topics: ["wealth"], sections: { wealth: sec }, streaming: false, frame: frame0 });
    expect(without.some((p) => p.kind === "outlook")).toBe(false);
    const withOutlook = planGuoxueReport({ span: "year1", topics: ["wealth"], sections: { wealth: sec }, streaming: false, frame: { ...(frame0 as object), outlook } as never });
    const kinds = withOutlook.map((p) => p.kind);
    expect(kinds.indexOf("outlook")).toBe(kinds.lastIndexOf("topic") + 1);
  });
});
