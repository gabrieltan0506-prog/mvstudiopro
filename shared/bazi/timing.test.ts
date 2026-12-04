/**
 * 应期时间层 timing.ts 测试。
 *
 * 夹具全部为自编出生时间排出的盘（不用外部命例）：
 * - c：1990-05-15 10:30 男（庚午 辛巳 庚辰 辛巳；大运 壬午 1997-08-26 18:30 交运，顺排，每十年一步）。
 * 期望值来源（诚实标注）：
 * [R] 独立参照：__fixtures__/lunarJavascriptReference.ts（lunar-javascript 生成）的节气时刻与日柱；
 * [S] 自行推导：交运 + 60 个月为运支起点、立春 / 冬至 / 元旦三档归属、表驱动的到位与成局。
 */
import { describe, expect, it } from "vitest";
import { buildBaziChart } from "./chart";
import { buildBaziChartFromPillars } from "./fromPillars";
import { fieldsToMs } from "./pillars";
import { DEFAULT_YIN_REN_MODE, detectLuRen, isLuOf, luBranchesOfStem, yangRenOf } from "./relations";
import { CHARTS, TERMS } from "./__fixtures__/lunarJavascriptReference";
import {
  DAY_FLOW_POSITION, DEFAULT_TIMING_OPTIONS, annualPillarAt, daxianOf, detectArrivals, detectFormationsAcrossLayers,
  findTriggerDays, ganzhiYearSpan, getAnnualSpans, getDaysOfMonth, getTimingContext, luBranchesInChart, luBranchesOf, luckHalfOf, luckPartsInEffect,
  type Arrival,
} from "./timing";

const c = buildBaziChart({ year: 1990, month: 5, day: 15, hour: 10, minute: 30, gender: "male" });
/** 北京时间 → UTC 毫秒 */
const bj = (y: number, m: number, d: number, h = 0, mi = 0) => fieldsToMs(y, m, d, h, mi) - 480 * 60_000;
const find = (xs: Arrival[], kind: string, pos: string, tk: "stem" | "branch") =>
  xs.filter((a) => a.kind === kind && a.target.position === pos && a.target.kind === tk);

describe("夹具自检", () => {
  it("四柱与大运", () => {
    expect(["year", "month", "day", "hour"].map((n) => c.pillars[n as "year"].ganzhi)).toEqual(["庚午", "辛巳", "庚辰", "辛巳"]);
    expect(c.luck.steps.slice(0, 3).map((s) => [s.ganzhi, s.startLocal])).toEqual([
      ["壬午", "1997-08-26 18:30"], ["癸未", "2007-08-26 18:30"], ["甲申", "2017-08-26 18:30"],
    ]);
  });
});

describe("流年边界 [S]", () => {
  it("立春前后：2024-02-04 16:27 立春 [R]", () => {
    expect(TERMS["2024"][2].slice(0, 16)).toBe("2024-02-04 16:27");
    expect(annualPillarAt(bj(2024, 2, 4, 16, 0)).ganzhi).toBe("癸卯");
    expect(annualPillarAt(bj(2024, 2, 4, 16, 30)).ganzhi).toBe("甲辰");
  });
  it("1 月与 2 月上旬：立春前仍属上一干支年，并标三档有争议", () => {
    const jan = annualPillarAt(bj(2024, 1, 10, 12));
    expect(jan.ganzhiYear).toBe(2023);
    expect(jan.byBoundary).toEqual({ lichun: 2023, dongzhi: 2024, gregorian: 2024 });
    expect(jan.contested).toBe(true);
    expect(jan.basis.source).toBe("external");
    const feb2 = annualPillarAt(bj(2024, 2, 2, 12));
    expect(feb2.ganzhiYear).toBe(2023);
    const mid = annualPillarAt(bj(2024, 6, 1));
    expect(mid.contested).toBe(false);
    // 冬至后、元旦前：冬至档已进下一年
    const dec = annualPillarAt(bj(2023, 12, 28));
    expect(dec.byBoundary).toEqual({ lichun: 2023, dongzhi: 2024, gregorian: 2023 });
    expect(annualPillarAt(bj(2023, 12, 28), { yearBoundary: "dongzhi" }).ganzhi).toBe("甲辰");
  });
  it("1 月出生的盘：出生时刻的流年 = 盘的干支年（立春为界）", () => {
    const j = buildBaziChart({ year: 1990, month: 1, day: 20, hour: 8, minute: 0, gender: "female" });
    const a = annualPillarAt(j.timeBasis.utcMs);
    expect(a.ganzhiYear).toBe(j.ganzhiYear);
    expect(a.ganzhiYear).toBe(1989);
    expect(a.ganzhi).toBe(j.pillars.year.ganzhi);
  });
  it("干支年起止", () => {
    const s = ganzhiYearSpan(2024);
    expect(s.start.beijingTime.slice(0, 16)).toBe("2024-02-04 16:27");
    expect(s.end.beijingTime.slice(0, 16)).toBe(TERMS["2025"][2].slice(0, 16));
    expect(ganzhiYearSpan(2024, { yearBoundary: "gregorian" }).start.beijingTime).toBe("2024-01-01 00:00:00");
  });
});

describe("交运年与前后五年 [S]", () => {
  it("交运年前后分属两运", () => {
    const [y] = getAnnualSpans(c, { year: 2007 });
    expect(y.hasTransition).toBe(true);
    expect(y.transition?.atLocal).toBe("2007-08-26 18:30");
    expect(y.transition?.from?.ganzhi).toBe("壬午");
    expect(y.transition?.to.ganzhi).toBe("癸未");
    expect(y.segments.map((s) => [s.luck?.ganzhi, s.positionalHalf])).toEqual([["壬午", "branch"], ["癸未", "stem"]]);
    expect(y.segments[1].from?.beijingTime).toBe("2007-08-26 18:30:00");
    expect(y.luckBasis).toBe("transitionTime");
    expect(getAnnualSpans(c, { year: 2008 })[0].hasTransition).toBe(false);
  });
  it("交运后 60 个月由运干切到运支", () => {
    const [y] = getAnnualSpans(c, { year: 2012 });
    expect(y.segments.map((s) => [s.luck?.ganzhi, s.positionalHalf, s.from?.beijingTime])).toEqual([
      ["癸未", "stem", y.start.beijingTime],
      ["癸未", "branch", "2012-08-26 18:30:00"],
    ]);
    const before = luckHalfOf(c, { local: { year: 2012, month: 8, day: 1 } }, { luckSplitMode: "halves" });
    const after = luckHalfOf(c, { local: { year: 2012, month: 9, day: 1 } }, { luckSplitMode: "halves" });
    expect([before.positionalHalf, before.effective]).toEqual(["stem", "stem"]);
    expect([after.positionalHalf, after.effective]).toEqual(["branch", "branch"]);
    expect(after.halfRange).toEqual({ from: expect.objectContaining({ beijingTime: "2012-08-26 18:30:00" }), to: expect.objectContaining({ beijingTime: "2017-08-26 18:30:00" }) });
  });
  it("默认分运（主体系，负责人确认）：天干管前五年、地支管后五年；统看条件、提前引动默认不用", () => {
    expect(DEFAULT_TIMING_OPTIONS.luckSplitMode).toBe("halves");
    expect(DEFAULT_TIMING_OPTIONS.luckWholeViewConditions).toBe(false);
    expect(DEFAULT_TIMING_OPTIONS.luckEarlyTriggers).toBe(false);
    const r = luckHalfOf(c, { local: { year: 2012, month: 9, day: 1 } });
    expect(r.effective).toBe("branch");
    expect(r.activeParts).toEqual(["branch"]);
    expect(r.wholeView).toMatchObject({ applies: false, byMode: false, conditionsApplied: false });
    expect(r.basis).toMatchObject({ time: "transitionTime", split: "halves", splitSource: "video" });
    expect(r.earlyTriggers).toEqual([]);
  });
  it("whole 保留为选项：effective 恒为 whole，但仍给出 positionalHalf", () => {
    const r = luckHalfOf(c, { local: { year: 2012, month: 9, day: 1 } }, { luckSplitMode: "whole" });
    expect(r.effective).toBe("whole");
    expect(r.positionalHalf).toBe("branch");
    expect(r.activeParts).toEqual(["stem", "branch"]);
    expect(r.wholeView.byMode).toBe(true);
    expect(r.basis).toMatchObject({ split: "whole", splitSource: "video" });
  });
  it("干转支之年（按精确交运时刻）：两半各管一段，activeParts 两半都列；月级按月定", () => {
    // 癸未运 2007-08-26 交运，2012-08-26 起运支：2012 干支年内含切换点
    const y = luckHalfOf(c, { ganzhiYear: 2012 });
    expect(y.halfSwitchInSpan).toBe(true);
    expect(y.activeParts).toEqual(["stem", "branch"]);
    expect(y.effective).toBe("stem"); // 覆盖较长的一半（立春到 8-26 长于 8-26 到次年立春）
    expect(luckPartsInEffect(c, { ganzhiYear: 2012 })).toMatchObject({ parts: ["stem", "branch"], mode: "halves", halfSwitchInSpan: true, uncertain: false });
    expect(luckPartsInEffect(c, { ganzhiYear: 2012, monthNo: 3 }).parts).toEqual(["stem"]); // 辰月
    expect(luckPartsInEffect(c, { ganzhiYear: 2012, monthNo: 8 }).parts).toEqual(["branch"]); // 酉月（9 月起）
    expect(luckPartsInEffect(c, { ganzhiYear: 2011 }).parts).toEqual(["stem"]);
    expect(luckPartsInEffect(c, { ganzhiYear: 2013 }).parts).toEqual(["branch"]);
    expect(luckPartsInEffect(c, { ganzhiYear: 2013 }, null, { luckSplitMode: "whole" })).toMatchObject({ parts: ["stem", "branch"], mode: "whole" });
  });
  it("交运之年：指定哪步运就看哪步运在本年的那一半", () => {
    // 2007：壬午运后五年（立春到 8-26）、癸未运前五年（8-26 起）
    expect(luckPartsInEffect(c, { ganzhiYear: 2007 }, 1).parts).toEqual(["branch"]);
    expect(luckPartsInEffect(c, { ganzhiYear: 2007 }, 2).parts).toEqual(["stem"]);
    const t = getTimingContext(c, { year: 2007 });
    expect(t.lucks.map((l) => [l.luck.ganzhi, l.activeParts])).toEqual([["壬午", ["branch"]], ["癸未", ["stem"]]]);
  });
  it("童限：首步交运前", () => {
    const r = luckHalfOf(c, { ganzhiYear: 1992 });
    expect(r.status).toBe("beforeFirstLuck");
    expect(r.effective).toBeNull();
  });
});

describe("统看三条件（外部做法，选项开启时） [S]", () => {
  const h = { luckSplitMode: "halves" as const, luckWholeViewConditions: true, luckEarlyTriggers: true };
  it("默认不开：条件照列，当令不变", () => {
    const r = luckHalfOf(c, { ganzhiYear: 2008 });
    expect(r.wholeView.conditions.find((x) => x.key === "annualStemCombinesLuckStem")?.hit).toBe(true);
    expect(r.effective).toBe("stem");
    expect(luckPartsInEffect(c, { ganzhiYear: 2008 }).parts).toEqual(["stem"]);
    expect(luckPartsInEffect(c, { ganzhiYear: 2008 }, null, h)).toMatchObject({ parts: ["stem", "branch"], mode: "wholeView" });
  });
  it("流年干与运干五合（2008 戊子 × 癸未）", () => {
    const r = luckHalfOf(c, { ganzhiYear: 2008 }, h);
    expect(r.luck?.ganzhi).toBe("癸未");
    expect(r.wholeView.conditions.map((x) => [x.key, x.hit])).toEqual([
      ["annualStemCombinesLuckStem", true], ["annualBranchClashesLuckBranch", false], ["luckSameElement", false],
    ]);
    expect(r.effective).toBe("whole");
  });
  it("流年支与运支六冲（2009 己丑 × 未）", () => {
    const r = luckHalfOf(c, { ganzhiYear: 2009 }, h);
    expect(r.wholeView.conditions.find((x) => x.key === "annualBranchClashesLuckBranch")?.hit).toBe(true);
    expect(r.wholeView.conditions.find((x) => x.key === "annualStemCombinesLuckStem")?.hit).toBe(false);
    expect(r.effective).toBe("whole");
  });
  it("运本身干支一气（己丑运）", () => {
    const s = c.luck.steps.find((x) => x.ganzhi === "己丑")!;
    const r = luckHalfOf(c, { ganzhiYear: s.startYear + 1 }, h);
    expect(r.luck?.ganzhi).toBe("己丑");
    expect(r.wholeView.conditions.find((x) => x.key === "luckSameElement")?.hit).toBe(true);
    expect(r.effective).toBe("whole");
  });
  it("三条件皆不中：按半段；非当令一半被流年提前引动只标记", () => {
    // 2010 庚寅：癸未运前五年（运干当令）；庚寅不合癸、寅不冲未、癸未不同五行
    const r = luckHalfOf(c, { ganzhiYear: 2010 }, h);
    expect(r.effective).toBe("stem");
    expect(r.earlyTriggers).toEqual([]);
    // 2014 甲午：运支当令，非当令的运干癸——甲不同不合不冲癸、午不是癸禄 → 无引动
    const r2 = luckHalfOf(c, { ganzhiYear: 2014 }, h);
    expect(r2.positionalHalf).toBe("branch");
    expect(r2.effective).toBe("branch");
    expect(r2.earlyTriggers).toEqual([]);
    // 2015 年子月（戊子）：运支当令；流月支子为运干癸之禄 → 标记运干被提前引动
    const r3 = luckHalfOf(c, { ganzhiYear: 2015, monthNo: 11 }, h);
    expect(r3.positionalHalf).toBe("branch");
    expect(r3.earlyTriggers).toContainEqual({ luckPart: "stem", luckChar: "癸", by: { position: "monthFlow", char: "子" }, kind: "lu" });
    // 默认不标提前引动
    expect(luckHalfOf(c, { ganzhiYear: 2015, monthNo: 11 }).earlyTriggers).toEqual([]);
  });
});

describe("岁运到位 [S]", () => {
  it("同字：只认同一字，不因同五行代表全部（庚 不到 辛）", () => {
    const a = detectArrivals(c, { position: "annual", stem: "庚", branch: "子" });
    expect(a.filter((x) => x.kind === "sameChar").map((x) => [x.target.position, x.target.char])).toEqual([["year", "庚"], ["day", "庚"]]);
    expect(find(a, "sameChar", "month", "stem")).toEqual([]);
    expect(a[0].target.tenGod).toBe("比肩");
    expect(find(a, "sameChar", "day", "stem")[0].target.tenGod).toBe("日主");
  });
  it("禄：通行表下申为庚禄、酉为辛禄，一支只对一禄；默认 course 下原局无禄的干以刃作半禄", () => {
    const a = detectArrivals(c, { position: "luck", stem: "甲", branch: "申" }, { luMode: "standard" });
    expect(a.filter((x) => x.kind === "lu").map((x) => x.target.position)).toEqual(["year", "day"]);
    expect(a.filter((x) => x.kind === "lu").every((x) => x.grade === "hard" && x.by.char === "申")).toBe(true);
    const b = detectArrivals(c, { position: "luck", stem: "乙", branch: "酉" }, { luMode: "standard" });
    expect(b.filter((x) => x.kind === "lu").map((x) => x.target.position)).toEqual(["month", "hour"]);
    // 默认 sameElement（站长 2026-12-04 定案）：申酉同为金，庚辛见申都是禄（hard，不分半禄）
    expect(DEFAULT_TIMING_OPTIONS.luMode).toBe("sameElement");
    const s0 = detectArrivals(c, { position: "luck", stem: "甲", branch: "申" }).filter((x) => x.kind === "lu");
    expect(s0.map((x) => `${x.target.char}${x.grade}${x.luExtension ? "+" : ""}`)).toEqual(["庚hard", "辛hard", "庚hard", "辛hard"]);
    // course 档（可选）：此盘四支 午巳辰巳 无申无酉，辛以刃（申，backward）作半禄：申为庚之禄（hard）、辛之半禄（soft）
    const d = detectArrivals(c, { position: "luck", stem: "甲", branch: "申" }, { luMode: "course" });
    const dl = d.filter((x) => x.kind === "lu");
    expect(dl.map((x) => x.target.position)).toEqual(["year", "month", "day", "hour"]);
    expect(dl.map((x) => `${x.target.char}${x.grade}${x.luExtension ? "+" : ""}`)).toEqual(["庚hard", "辛soft+", "庚hard", "辛soft+"]);
    // 不带盘的版本只给通行禄，course 下也不含半禄
    expect(luBranchesOf("丁")).toEqual([{ branch: "午", extension: false }]);
    expect(luBranchesOf("丁", "course")).toEqual([{ branch: "午", extension: false }]);
    expect(luBranchesOf("丁", "sameElement").map((x) => x.branch)).toEqual(["午", "巳"]);
  });
  it("原身：丙到巳、丁到午", () => {
    const a = detectArrivals(c, { position: "annual", stem: "丙", branch: "寅" });
    expect(a.filter((x) => x.kind === "yuanshen").map((x) => [x.target.position, x.target.char])).toEqual([["month", "巳"], ["hour", "巳"]]);
    const b = detectArrivals(c, { position: "annual", stem: "丁", branch: "卯" });
    expect(b.filter((x) => x.kind === "yuanshen").map((x) => x.target.char)).toEqual(["午"]);
  });
  it("辰戌丑未无原身：戊到辰只算透出（hiddenReveal），不算原身", () => {
    const a = detectArrivals(c, { position: "annual", stem: "戊", branch: "戌" });
    expect(a.filter((x) => x.kind === "yuanshen")).toEqual([]);
    const d = find(a, "hiddenReveal", "day", "branch");
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ grade: "hard", hidden: { stem: "戊", role: "本气" } });
    // 巳中戊为隅神中气：透出记 soft
    expect(find(a, "hiddenReveal", "month", "branch")[0]).toMatchObject({ grade: "soft", hidden: { stem: "戊", role: "中气" } });
  });
  it("落地（rootLand）：丑为金根（墓库藏干，hard），沿用盘上根基表", () => {
    const a = detectArrivals(c, { position: "luck", stem: "己", branch: "丑" });
    const r = a.filter((x) => x.kind === "rootLand");
    expect(r.map((x) => x.target.position)).toEqual(["year", "month", "day", "hour"]);
    expect(r.every((x) => x.grade === "hard")).toBe(true);
    // 主体系资料根基表下 寅 不是金根；按藏干推（hiddenStems）也不是
    expect(detectArrivals(c, { position: "luck", stem: "甲", branch: "寅" }).filter((x) => x.kind === "rootLand")).toEqual([]);
  });
  it("半禄：默认不输出；开启后为 soft（丁见未）", () => {
    const d = buildBaziChartFromPillars({ pillars: { year: "甲子", month: "丙寅", day: "丁卯", hour: "庚子" }, gender: "male" });
    const layer = { position: "annual", stem: "辛" as const, branch: "未" as const };
    expect(detectArrivals(d, layer).filter((x) => x.kind === "halfLu")).toEqual([]);
    const on = detectArrivals(d, layer, { includeHalfLu: true }).filter((x) => x.kind === "halfLu");
    expect(on.map((x) => [x.target.position, x.target.char, x.grade])).toEqual([["day", "丁", "soft"]]);
  });
  it("流日层：position = dayFlow", () => {
    const a = detectArrivals(c, { position: DAY_FLOW_POSITION, stem: "庚", branch: "申" });
    expect(a.every((x) => x.by.position === "dayFlow")).toBe(true);
    expect(a.some((x) => x.kind === "lu")).toBe(true);
  });
});

describe("禄：原局无禄以刃作半禄（luMode = course）[S]", () => {
  // 虚构四柱，仅作取法检验
  const dingNoWu = buildBaziChartFromPillars({ pillars: { year: "甲子", month: "丙寅", day: "丁卯", hour: "庚子" }, gender: "male" });
  const dingWithWu = buildBaziChartFromPillars({ pillars: { year: "甲午", month: "丙寅", day: "丁卯", hour: "庚子" }, gender: "male" });
  const yiNoMao = buildBaziChartFromPillars({ pillars: { year: "壬子", month: "癸丑", day: "乙酉", hour: "丙子" }, gender: "male" });
  const jiNoWu = buildBaziChartFromPillars({ pillars: { year: "庚申", month: "戊子", day: "己亥", hour: "甲子" }, gender: "male" });
  const luOf = (a: Arrival[], pos: string) => a.filter((x) => x.kind === "lu" && x.target.position === pos && x.target.kind === "stem");

  it("默认阴刃取法为 backward：丁刃巳、乙刃寅、己刃巳；排盘默认写入 backward", () => {
    expect(DEFAULT_YIN_REN_MODE).toBe("backward");
    expect([yangRenOf("丁"), yangRenOf("乙"), yangRenOf("己"), yangRenOf("辛"), yangRenOf("癸")]).toEqual(["巳", "寅", "巳", "申", "亥"]);
    expect(c.input.yinRenMode).toBe("backward");
    expect(dingNoWu.input.yinRenMode).toBe("backward");
    // 显式传 forward / none 仍可用
    expect([yangRenOf("丁", "forward"), yangRenOf("丁", "none")]).toEqual(["未", null]);
    const f = buildBaziChart({ year: 1990, month: 5, day: 15, hour: 10, minute: 30, gender: "male", yinRenMode: "forward" });
    expect(f.input.yinRenMode).toBe("forward");
  });

  it("丁日原局无午、见巳 → 半禄（soft、luExtension）；同盘丙见巳为正禄（火土共禄）", () => {
    expect(luBranchesInChart(dingNoWu, "丁", "course")).toEqual([{ branch: "午", extension: false }, { branch: "巳", extension: true }]);
    const a = detectArrivals(dingNoWu, { position: "annual", stem: "癸", branch: "巳" }, { luMode: "course" });
    expect(luOf(a, "day").map((x) => [x.grade, x.luExtension])).toEqual([["soft", true]]);
    expect(luOf(a, "month").map((x) => [x.target.char, x.grade, x.luExtension])).toEqual([["丙", "hard", undefined]]);
    // 已记半禄的同一对不再记 rootLand
    expect(a.some((x) => x.kind === "rootLand" && x.target.position === "day" && x.target.kind === "stem")).toBe(false);
  });

  it("丁日原局有午、见巳 → 不算禄", () => {
    expect(luBranchesInChart(dingWithWu, "丁", "course")).toEqual([{ branch: "午", extension: false }]);
    const a = detectArrivals(dingWithWu, { position: "annual", stem: "癸", branch: "巳" }, { luMode: "course" });
    expect(luOf(a, "day")).toEqual([]);
  });

  it("乙日原局无卯、见寅 → 半禄", () => {
    expect(luBranchesInChart(yiNoMao, "乙", "course").map((x) => `${x.branch}${x.extension ? "+" : ""}`)).toEqual(["卯", "寅+"]);
    const a = detectArrivals(yiNoMao, { position: "luck", stem: "庚", branch: "寅" }, { luMode: "course" });
    expect(luOf(a, "day").map((x) => [x.target.char, x.grade, x.luExtension])).toEqual([["乙", "soft", true]]);
  });

  it("己日原局无午、见巳 → 半禄；同盘戊见巳为正禄", () => {
    expect(luBranchesInChart(jiNoWu, "己", "course").map((x) => `${x.branch}${x.extension ? "+" : ""}`)).toEqual(["午", "巳+"]);
    const a = detectArrivals(jiNoWu, { position: "annual", stem: "癸", branch: "巳" }, { luMode: "course" });
    expect(luOf(a, "day").map((x) => [x.target.char, x.grade, x.luExtension])).toEqual([["己", "soft", true]]);
    expect(luOf(a, "month").map((x) => [x.target.char, x.grade, x.luExtension])).toEqual([["戊", "hard", undefined]]);
  });

  it("standard 模式不含半禄", () => {
    expect(luBranchesInChart(dingNoWu, "丁", "standard")).toEqual([{ branch: "午", extension: false }]);
    expect(luBranchesInChart(yiNoMao, "乙", "standard")).toEqual([{ branch: "卯", extension: false }]);
    const a = detectArrivals(dingNoWu, { position: "annual", stem: "癸", branch: "巳" }, { luMode: "standard" });
    expect(luOf(a, "day")).toEqual([]);
    expect(a.some((x) => x.luExtension)).toBe(false);
    const b = detectArrivals(jiNoWu, { position: "annual", stem: "癸", branch: "巳" }, { luMode: "standard" });
    expect(luOf(b, "day")).toEqual([]);
  });

  it("半禄的刃按盘上 yinRenMode：forward 盘丁以未作半禄，none 盘阴干无半禄", () => {
    const base = { pillarNames: dingNoWu.pillarNames, pillars: dingNoWu.pillars };
    expect(luBranchesInChart({ ...base, input: { yinRenMode: "forward" } }, "丁", "course").map((x) => x.branch)).toEqual(["午", "未"]);
    expect(luBranchesInChart({ ...base, input: { yinRenMode: "none" } }, "丁", "course").map((x) => x.branch)).toEqual(["午"]);
    expect(luBranchesInChart({ ...base, input: { yinRenMode: "none" } }, "丙", "course").map((x) => x.branch)).toEqual(["巳", "午"]); // 阳干之刃不受 yinRenMode 影响
  });

  it("流日：丁日原局无午，巳日记为半禄日（luExtension）", () => {
    const g = findTriggerDays(dingNoWu, 2024, 4, { position: "day", kind: "stem" }, { luMode: "course" });
    const lu = g.filter((x) => x.kind === "lu");
    expect(lu.map((x) => [x.by.char, x.luExtension ?? false]).sort()).toEqual([["午", false], ["巳", true]].sort());
    const gs = findTriggerDays(dingNoWu, 2024, 4, { position: "day", kind: "stem" }, { luMode: "standard" });
    expect(gs.filter((x) => x.kind === "lu").map((x) => x.by.char)).toEqual(["午"]);
  });

  it("禄的宫位名：日干之禄在年支岁禄、月支建禄、日支专禄、时支归禄", () => {
    const P = (position: string, gz: string) => ({ position, stem: gz[0], branch: gz[1] }) as Parameters<typeof detectLuRen>[0][number];
    const hits = detectLuRen([P("year", "丙寅"), P("month", "丙寅"), P("day", "甲寅"), P("hour", "丙寅")]);
    const fromDay = hits.filter((h) => h.type === "lu" && h.stemPosition === "day").map((h) => `${h.branchPosition}${h.luPalace}`);
    expect(fromDay).toEqual(["year岁禄", "month建禄", "day专禄", "hour归禄"]);
    // 格局名称只用古书标准（站长 2026-12-04）：时支只是课程口径的禄（丙见午）不叫归禄，标 courseLu
    const course = detectLuRen([P("year", "丙寅"), P("month", "丙寅"), P("day", "丙寅"), P("hour", "甲午")]).filter((h) => h.type === "lu" && h.stemPosition === "day" && h.branchPosition === "hour");
    expect(course.map((h) => [h.luPalace, h.courseLu])).toEqual([[undefined, true]]);
    // 非日干之禄、外来柱不标
    const ext = detectLuRen([P("year", "庚申"), P("day", "庚子"), P("annual", "甲申")]);
    expect(ext.filter((h) => h.stemPosition !== "day" || h.branchPosition === "annual").every((h) => h.luPalace === undefined)).toBe(true);
  });
});

describe("禄：同五行地支都算禄（默认 sameElement，站长 2026-12-04 定案）[S]", () => {
  // 虚构四柱，仅作取法检验
  const dingNoWu = buildBaziChartFromPillars({ pillars: { year: "甲子", month: "丙寅", day: "丁卯", hour: "庚子" }, gender: "male" });
  const dingWithWu = buildBaziChartFromPillars({ pillars: { year: "甲午", month: "丙寅", day: "丁卯", hour: "庚子" }, gender: "male" });

  it("定案例：癸见亥、己见巳、辛见申、甲见卯、戊见午为禄；乙见亥不称禄", () => {
    expect(isLuOf("癸", "亥")).toBe(true);
    expect(isLuOf("己", "巳")).toBe(true);
    expect(isLuOf("辛", "申")).toBe(true);
    expect(isLuOf("甲", "卯")).toBe(true);
    expect(isLuOf("戊", "午")).toBe(true);
    expect(isLuOf("乙", "亥")).toBe(false);
    // 通行禄仍在、排在前面；火土同宫
    expect(luBranchesOfStem("戊")).toEqual(["巳", "午"]);
    expect(luBranchesOfStem("己")).toEqual(["午", "巳"]);
    expect(luBranchesOfStem("壬")).toEqual(["亥", "子"]);
    // 旧档保留可选
    expect(isLuOf("甲", "卯", "course")).toBe(false);
    expect(isLuOf("甲", "卯", "standard")).toBe(false);
  });

  it("带盘：不看原局有无通行禄，两支都算禄、都不是半禄", () => {
    expect(luBranchesInChart(dingNoWu, "丁")).toEqual([{ branch: "午", extension: false }, { branch: "巳", extension: false }]);
    expect(luBranchesInChart(dingWithWu, "丁")).toEqual([{ branch: "午", extension: false }, { branch: "巳", extension: false }]);
    const a = detectArrivals(dingWithWu, { position: "annual", stem: "癸", branch: "巳" });
    const day = a.filter((x) => x.kind === "lu" && x.target.position === "day" && x.target.kind === "stem");
    expect(day.map((x) => [x.grade, x.luExtension])).toEqual([["hard", undefined]]);
    expect(a.some((x) => x.luExtension)).toBe(false);
  });

  it("流日：丁日巳日、午日都记为禄日，都不带 luExtension", () => {
    const g = findTriggerDays(dingNoWu, 2024, 4, { position: "day", kind: "stem" });
    const lu = g.filter((x) => x.kind === "lu");
    expect(Array.from(new Set(lu.map((x) => x.by.char))).sort()).toEqual(["午", "巳"].sort());
    expect(lu.some((x) => x.luExtension)).toBe(false);
  });

  it("禄刃检测：甲见寅卯都记禄；卯另记羊刃（羊刃标注保留）", () => {
    const P = (position: string, gz: string) => ({ position, stem: gz[0], branch: gz[1] }) as Parameters<typeof detectLuRen>[0][number];
    const hits = detectLuRen([P("year", "丙寅"), P("day", "甲子"), P("hour", "丁卯")]);
    const jia = hits.filter((h) => h.stemPosition === "day").map((h) => `${h.name}@${h.branchPosition}`);
    expect(jia).toEqual(["禄@year", "禄@hour", "羊刃@hour"]);
    // course 档只记通行禄
    expect(detectLuRen([P("day", "甲子"), P("hour", "丁卯")], "backward", "course").filter((h) => h.stemPosition === "day").map((h) => h.name)).toEqual(["羊刃"]);
  });
});

describe("四柱大限 [S]", () => {
  it("默认 18 表：虚岁 17 年柱、18 月柱（分界岁标 overlap）", () => {
    expect(daxianOf(c, { year: 2006 })).toMatchObject({ ageNominal: 17, pillar: "year", overlapWith: null });
    const r = daxianOf(c, { year: 2007 })!;
    expect(r).toMatchObject({ ageNominal: 18, pillar: "month", overlapWith: "year", table: "eighteen" });
    expect(r.alternatives).toEqual([{ table: "fifteen", pillar: "month" }]);
    expect(r.tablesAgree).toBe(true);
    expect(r.basis.source).toBe("external");
  });
  it("两表不一致时标出", () => {
    const r = daxianOf(c, { age: 46 })!;
    expect(r.pillar).toBe("day");
    expect(r.alternatives).toEqual([{ table: "fifteen", pillar: "hour" }]);
    expect(r.tablesAgree).toBe(false);
    expect(daxianOf(c, { age: 60 }, { daxianTable: "fifteen" })?.pillar).toBe("hour");
    expect(daxianOf(c, { age: 2 }, { daxianTable: [{ pillar: "hour", fromAge: 1, toAge: null }] })).toMatchObject({ pillar: "hour", table: "custom" });
  });
  it("出生年未知（四柱盘）：按年份查返回 null，按岁数仍可查", () => {
    const p = buildBaziChartFromPillars({ pillars: { year: "庚午", month: "辛巳", day: "庚辰", hour: "辛巳" }, gender: "male" });
    expect(daxianOf(p, { year: 2010 })).toBeNull();
    expect(daxianOf(p, { age: 20 })?.pillar).toBe("month");
  });
});

describe("跨时间层成局 [S]", () => {
  it("三会：原局巳午 + 大运未", () => {
    const f = detectFormationsAcrossLayers(c, [{ position: "luck", stem: "癸", branch: "未" }, { position: "annual", stem: "甲", branch: "子" }]);
    const x = f.find((v) => v.name === "三会")!;
    expect(x.chars).toEqual(["巳", "午", "未"]);
    expect(x.natalChars).toEqual(["巳", "午"]);
    expect(x.supplied).toEqual([{ char: "未", by: ["luck"] }]);
    expect(x.completedAt).toBe("luck");
    expect(x.members[0]).toEqual({ char: "巳", positions: ["month", "hour"] });
    expect(x.kind).toBe("formation");
  });
  it("三合：原局午 + 大运寅 + 流年戌，到流年才凑齐", () => {
    const f = detectFormationsAcrossLayers(c, [{ position: "luck", stem: "丙", branch: "寅" }, { position: "annual", stem: "甲", branch: "戌" }]);
    const x = f.find((v) => v.name === "三合")!;
    expect(x.element).toBe("火");
    expect(x.supplied).toEqual([{ char: "寅", by: ["luck"] }, { char: "戌", by: ["annual"] }]);
    expect(x.completedAt).toBe("annual");
  });
  it("三刑：原局巳 + 流年寅 + 流月申", () => {
    const f = detectFormationsAcrossLayers(c, [
      { position: "luck", stem: "癸", branch: "未" }, { position: "annual", stem: "壬", branch: "寅" }, { position: "monthFlow", stem: "戊", branch: "申" },
    ]);
    const x = f.find((v) => v.name === "三刑")!;
    expect(x.subtype).toBe("无恩之刑");
    expect(x.completedAt).toBe("monthFlow");
    expect(x.supplied.map((s) => s.char)).toEqual(["寅", "申"]);
  });
  it("外来层没补字则不列；全由外来层构成默认不列", () => {
    expect(detectFormationsAcrossLayers(c, [{ position: "luck", stem: "甲", branch: "子" }])).toEqual([]);
    const only = [{ position: "luck", stem: "甲" as const, branch: "亥" as const }, { position: "annual", stem: "乙" as const, branch: "卯" as const }, { position: "monthFlow", stem: "己" as const, branch: "未" as const }];
    expect(detectFormationsAcrossLayers(c, only).filter((v) => v.name === "三合")).toEqual([]);
    expect(detectFormationsAcrossLayers(c, only, { formationRequireNatal: false }).filter((v) => v.name === "三合")).toHaveLength(1);
  });
});

describe("流日 [R][S]", () => {
  it("每日日柱与独立参照一致：2024-01-01 甲子、01-02 乙丑（子月）[R]", () => {
    const ref = CHARTS.find((x) => x.in.join(",") === "2024,1,2,0,30")!;
    expect(ref.s2[2]).toBe("乙丑");
    const days = getDaysOfMonth(c, 2023, 11);
    const d1 = days.find((d) => d.label === "1/1")!;
    const d2 = days.find((d) => d.label === "1/2")!;
    expect([d1.ganzhi, d2.ganzhi]).toEqual(["甲子", "乙丑"]);
    // 连续六十甲子
    for (let i = 1; i < days.length; i++) expect((days[i].index - days[i - 1].index + 60) % 60).toBe(1);
  });
  it("2024 立春当天（2/4 戊戌日）为寅月首日，丑月末日为 2/3 [R]", () => {
    const ref = CHARTS.find((x) => x.in.join(",") === "2024,2,4,16,28")!;
    const yin = getDaysOfMonth(c, 2024, 1);
    expect(yin[0]).toMatchObject({ label: "2/4", ganzhi: ref.s2[2], boundaryDay: true, boundaryJie: { name: "立春" } });
    expect(yin[0].boundaryJie?.beijingTime.slice(0, 16)).toBe(TERMS["2024"][2].slice(0, 16));
    expect(yin[yin.length - 1].label).toBe("3/4"); // 惊蛰 3/5 当天归卯月
    expect(yin.filter((d) => d.boundaryDay)).toHaveLength(1);
    const chou = getDaysOfMonth(c, 2023, 12);
    expect(chou[0].label).toBe("1/6");
    expect(chou[chou.length - 1].label).toBe("2/3");
    expect(getDaysOfMonth(c, 2024, 2)[0].label).toBe("3/5");
  });
  it("触发日：日干 / 日支与目标构成同字、禄、原身、冲、合", () => {
    const g = findTriggerDays(c, 2024, 3, { position: "day", kind: "stem" }); // 戊辰月（4/4–5/4），目标日主庚
    expect(g.map((x) => [x.kind, x.whenZh, x.datesZh])).toEqual([
      ["sameChar", "戊辰月庚日", ["4/6", "4/16", "4/26"]],
      ["lu", "戊辰月申日", ["4/14", "4/26"]],
      ["lu", "戊辰月酉日", ["4/15", "4/27"]],
      ["clash", "戊辰月甲日", ["4/10", "4/20", "4/30"]],
      ["combine", "戊辰月乙日", ["4/11", "4/21", "5/1"]],
    ]);
    const b = findTriggerDays(c, 2024, 3, { position: "year", kind: "branch" }); // 年支午
    expect(b.map((x) => [x.kind, x.by.kind, x.whenZh])).toEqual([
      ["sameChar", "branch", "戊辰月午日"], ["yuanshen", "stem", "戊辰月丁日"], ["clash", "branch", "戊辰月子日"], ["combine", "branch", "戊辰月未日"],
    ]);
    // 每组日期的日柱确实含该字
    const days = getDaysOfMonth(c, 2024, 3);
    for (const grp of g.concat(b)) {
      for (const lab of grp.datesZh) {
        const d = days.find((x) => x.label === lab)!;
        expect(grp.by.kind === "stem" ? d.stem : d.branch).toBe(grp.by.char);
      }
    }
  });
  it("触发字组与辰戌丑未无原身；月界日单列", () => {
    const g = findTriggerDays(c, 2024, 3, { chars: ["辰"] });
    expect(g.map((x) => x.kind)).toEqual(["sameChar", "clash", "combine"]);
    const y = findTriggerDays(c, 2024, 1, { chars: ["戌"] });
    expect(y.find((x) => x.kind === "sameChar")?.boundaryDatesZh).toEqual(["2/4"]);
    expect(() => findTriggerDays(c, 2024, 1, { chars: ["X"] })).toThrow();
  });
});

describe("四柱盘降级 [S]", () => {
  const none = buildBaziChartFromPillars({ pillars: { year: "庚午", month: "辛巳", day: "庚辰", hour: "辛巳" }, gender: "male" });
  const given = buildBaziChartFromPillars({
    pillars: { year: "庚午", month: "辛巳", day: "庚辰", hour: "辛巳" }, gender: "male",
    luck: [{ startYear: 1997, ganzhi: "壬午" }, { startYear: 2007, ganzhi: "癸未" }, { startYear: 2017, ganzhi: "甲申" }],
  });
  it("无大运：noLuck，不给假值", () => {
    const r = luckHalfOf(none, { ganzhiYear: 2010 });
    expect(r.status).toBe("noLuck");
    expect([r.luck, r.effective, r.positionalHalf]).toEqual([null, null, null]);
    expect(r.basis.time).toBe("none");
    expect(getAnnualSpans(none, { year: 2010 })[0].luckBasis).toBe("none");
  });
  it("已知大运表（无交运时刻）：按公历年近似，交运年无法定到立春前后", () => {
    const [y] = getAnnualSpans(given, { year: 2007 });
    expect(y.luckBasis).toBe("gregorianYear");
    expect(y.hasTransition).toBeNull();
    expect(y.transition).toMatchObject({ at: null, from: { ganzhi: "壬午" }, to: { ganzhi: "癸未" } });
    expect(y.segments.map((s) => [s.luck?.ganzhi, s.positionalHalf, s.from])).toEqual([["壬午", "branch", null], ["癸未", "stem", null]]);
    expect(y.uncertain).toBe(true);
    const r = luckHalfOf(given, { ganzhiYear: 2012 }, { luckSplitMode: "halves" });
    expect(r).toMatchObject({ status: "ok", positionalHalf: "branch", halfRange: { fromYear: 2012, toYear: 2016 }, uncertain: true });
    expect(r.basis.time).toBe("gregorianYear");
    // 交运后第 5 年（切换之年）：只知同年、不知先后 → 两半都列，标不确定；与交运年先旧运后新运同一处理
    expect(getAnnualSpans(given, { year: 2012 })[0].segments.map((s) => [s.luck?.ganzhi, s.positionalHalf])).toEqual([["癸未", "stem"], ["癸未", "branch"]]);
    expect(r.halfSwitchInSpan).toBe(true);
    expect(luckPartsInEffect(given, { ganzhiYear: 2012 })).toMatchObject({ parts: ["stem", "branch"], halfSwitchInSpan: true, uncertain: true });
    expect(luckPartsInEffect(given, { ganzhiYear: 2011 }).parts).toEqual(["stem"]);
    expect(luckPartsInEffect(given, { ganzhiYear: 2013 }).parts).toEqual(["branch"]);
  });
  it("汇总入口可用：大限为 null，到位与成局照常", () => {
    const t = getTimingContext(given, { year: 2012, month: 3 });
    expect(t.daxian).toBeNull();
    expect(t.lucks.map((l) => l.luck.ganzhi)).toEqual(["癸未"]);
    expect(t.arrivals.annual.length).toBeGreaterThan(0);
    expect(getTimingContext(none, { year: 2012 }).formationsWithoutLuck).not.toBeNull();
  });
});

describe("汇总入口 getTimingContext [S]", () => {
  it("年 + 月：交运年两步大运、流日概要、确定性", () => {
    const t = getTimingContext(c, { year: 2007 });
    expect(t.lucks.map((l) => [l.luck.ganzhi, l.isPrimary])).toEqual([["壬午", true], ["癸未", false]]);
    expect(t.month).toBeNull();
    expect(t.daxian?.pillar).toBe("month");
    const m = getTimingContext(c, { year: 2024, month: 3 });
    expect(m.month?.monthFlow.ganzhi).toBe("戊辰");
    expect(m.month?.days[0]).toEqual({ label: "4/4", ganzhi: "戊戌", boundaryDay: true });
    expect(m.month?.days).toHaveLength(31);
    expect(m.luckHalfOfMonth?.span.from.beijingTime.slice(0, 16)).toBe("2024-04-04 15:02");
    expect(m.arrivals.monthFlow).not.toBeNull();
    expect(m.options).toEqual(DEFAULT_TIMING_OPTIONS);
    expect(getTimingContext(c, { year: 2024, month: 3 })).toEqual(m);
    expect(JSON.parse(JSON.stringify(m))).toEqual(m);
  });
  it("分运：大运到位只含当令部分所致的，非当令的另列；运支不当令时不参与跨层成局", () => {
    const t = getTimingContext(c, { year: 2010 }); // 癸未运前五年
    const l = t.lucks[0];
    expect(l.activeParts).toEqual(["stem"]);
    expect(l.arrivals.every((a) => a.by.kind === "stem")).toBe(true);
    expect(l.inactiveArrivals.every((a) => a.by.kind === "branch")).toBe(true);
    expect(l.formations.every((f) => f.supplied.every((x) => x.by.indexOf("luck") < 0))).toBe(true);
    const w = getTimingContext(c, { year: 2010 }, { luckSplitMode: "whole" }).lucks[0];
    expect(w.activeParts).toEqual(["stem", "branch"]);
    expect(w.inactiveArrivals).toEqual([]);
    expect(w.arrivals.length).toBe(l.arrivals.length + l.inactiveArrivals.length);
  });
  it("参数校验", () => {
    expect(() => getTimingContext(c, { year: 2024, month: 13 })).toThrow();
    expect(() => getTimingContext(c, { year: 1800 })).toThrow();
  });
});
