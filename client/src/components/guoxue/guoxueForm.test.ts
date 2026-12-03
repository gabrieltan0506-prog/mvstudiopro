import { describe, expect, it } from "vitest";
import { BAZI_CITIES, BAZI_CITY_PROVINCES, baziCityLabel, findBaziCity } from "@shared/baziCities";
import type { BaziTopicSection } from "@shared/baziDiagnosis";
import { EMPTY_BAZI_LIVE, beginBaziConnection, reduceBaziEvent } from "./baziLiveState";
import { parseBaziSseFrame } from "./baziStream";
import { planGuoxueReport } from "./guoxueReportPlan";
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
