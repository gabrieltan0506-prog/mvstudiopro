/**
 * 引擎 1.9.0 新定取法（站长 2026-12-04 定案）：穿的相邻 / 力量条件、起运之前以月柱当大运、进气、冲太岁、子巳。
 * 夹具全为自造盘（虚构），不对应任何真人。
 */
import { describe, expect, it } from "vitest";
import {
  buildBaziChart, detectHiddenCombines, detectRelationsWithExternal, detectTimingSignals, getMonthsContext, getTimingContext, getYearsContext,
  isTaiSuiClash, luckEarlyEntryOf, luckHalfOf, luckLayersOf, timingSignalsOf,
  type Branch, type PositionedPillar, type Stem,
} from "./index";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as Stem, branch: gz[1] as Branch });
const natal = (...gz: string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]));
// 虚构盘：庚午 辛巳 庚辰 辛巳（男），大运 壬午(1997) 癸未(2007) 甲申(2017) 乙酉(2027) 丙戌(2037)
const c = buildBaziChart({ year: 1990, month: 5, day: 15, hour: 10, minute: 30, gender: "male" });

describe("进气：交运前一年的流年带来下步运的字，按提前进运", () => {
  it("2016 丙申带来下步运甲申的申：提前进入甲申运前五年；2026 丙午不带乙酉的字：照旧", () => {
    expect(c.luck.steps.map((s) => s.ganzhi).slice(1, 4)).toEqual(["癸未", "甲申", "乙酉"]);
    expect(luckEarlyEntryOf(c, 2016)).toMatchObject({ by: "branch", char: "申", ganzhi: "甲申" });
    expect(luckEarlyEntryOf(c, 2026)).toBeNull();
    expect(luckEarlyEntryOf(c, 2015)).toBeNull(); // 只看交运前一年
    const r = luckHalfOf(c, { ganzhiYear: 2016 });
    expect([r.luck?.ganzhi, r.effective]).toEqual(["甲申", "stem"]);
    expect(r.segments[0].earlyEntry).toEqual({ by: "branch", char: "申" });
    expect(luckHalfOf(c, { ganzhiYear: 2026 }).luck?.ganzhi).toBe("甲申");
  });
  it("流年上下文：luckEarlyEntry = 下步运，大运层只放下步运的运干；流月同口径", () => {
    const [y] = getYearsContext(c, { year: 2016 });
    expect(y.luck?.ganzhi).toBe("癸未");
    expect(y.luckEarlyEntry?.ganzhi).toBe("甲申");
    expect(y.luckLayers).toEqual([{ position: "luck", stem: "甲", branch: "申", only: "stem" }]);
    expect(y.luckParts).toEqual(["stem"]);
    expect(luckLayersOf(c, { ganzhiYear: 2016, monthNo: 6 }).layers).toEqual([{ position: "luck", stem: "甲", branch: "申", only: "stem" }]);
    const m = getMonthsContext(c, 2016)[3];
    expect(m.luckEarlyEntry?.ganzhi).toBe("甲申");
    const [y26] = getYearsContext(c, { year: 2026 });
    expect(y26.luckEarlyEntry).toBeNull();
  });
  it("与「交运前一年」合并：交运前后信号只出一个，证据注明提前进运", () => {
    const s = timingSignalsOf(c, { year: 2016 }).signals.filter((x) => x.id === "luckTransition");
    expect(s).toHaveLength(1);
    expect(s[0].evidenceZh).toContain("按提前进运");
    expect(s[0].earlyEntry).toEqual({ by: "branch", char: "申" });
    const s26 = timingSignalsOf(c, { year: 2026 }).signals.filter((x) => x.id === "luckTransition");
    expect(s26).toHaveLength(1);
    expect(s26[0].evidenceZh).not.toContain("提前进运");
  });
});

describe("起运之前：以月柱当大运，流年照常", () => {
  it("流年上下文：monthAsLuck = 月柱（step 0），大运层取月柱整柱", () => {
    const [y] = getYearsContext(c, { year: 1992 });
    expect(y.beforeFirstLuck).toBe(true);
    expect(y.monthAsLuck?.ganzhi).toBe("辛巳");
    expect(y.luckLayers).toEqual([{ position: "luck", stem: "辛", branch: "巳" }]);
    // 流年照常：流年与原局的关系都在
    expect(y.relations.branches.some((r) => r.members.some((m) => m.position === "annual"))).toBe(true);
    const [after] = getYearsContext(c, { year: 2000 });
    expect(after.monthAsLuck).toBeNull();
  });
  it("应期汇总：lucks 里有月柱当大运一层（两半都看），到位不含月柱对自己", () => {
    const t = getTimingContext(c, { year: 1992 });
    expect(t.lucks).toHaveLength(1);
    expect(t.lucks[0]).toMatchObject({ monthAsLuck: true, isPrimary: true, activeParts: ["stem", "branch"] });
    expect(t.lucks[0].luck.ganzhi).toBe("辛巳");
    expect(t.lucks[0].arrivals.some((a) => a.target.position === "month")).toBe(false);
    expect(t.lucks[0].arrivals.length).toBeGreaterThan(0); // 辛巳对时柱辛巳同字
    expect(t.formationsWithoutLuck).not.toBeNull();
  });
});

describe("冲太岁：流年冲年支力量小", () => {
  it("流年支冲原局年支标 taiSui = minor；冲日支不标", () => {
    const base = natal("甲子", "丙寅", "戊辰", "癸亥");
    const rs = detectRelationsWithExternal(base, [P("annual", "庚午")]).branches;
    const year = rs.find((r) => r.type === "sixClash" && r.members.some((m) => m.position === "year"))!;
    expect(year.taiSui).toBe("minor");
    expect(isTaiSuiClash(year)).toBe(true);
    const rs2 = detectRelationsWithExternal(natal("甲寅", "丙寅", "戊子", "癸亥"), [P("annual", "庚午")]).branches;
    const day = rs2.find((r) => r.type === "sixClash" && r.members.some((m) => m.position === "day"))!;
    expect(day.taiSui).toBeUndefined();
  });
  it("流年与年柱天克地冲（反吟）的信号标 taiSui；流月不算冲太岁", () => {
    const base = natal("甲子", "丙寅", "戊辰", "癸亥");
    const sig = detectTimingSignals({ natal: base, annual: P("annual", "庚午"), dayMaster: "戊" }).find((s) => s.id === "fanyin")!;
    expect(sig.taiSui).toBe("minor");
    expect(sig.evidenceZh).toContain("冲太岁");
    const ms = detectTimingSignals({ natal: base, annual: P("annual", "乙巳"), monthFlow: P("monthFlow", "庚午"), dayMaster: "戊" }).find((s) => s.id === "fanyin")!;
    expect(ms.taiSui).toBeUndefined();
  });
});

describe("穿太岁与穿的轻重", () => {
  it("流年穿年支（子未）标 taiSui = minor；流年穿日支不标", () => {
    const rs = detectRelationsWithExternal(natal("甲子", "丙寅", "戊辰", "癸亥"), [P("annual", "乙未")]).branches;
    const h = rs.find((r) => r.type === "harm")!;
    expect(h.taiSui).toBe("minor");
    const rs2 = detectRelationsWithExternal(natal("甲寅", "丙寅", "戊子", "癸亥"), [P("annual", "乙未")]).branches;
    expect(rs2.find((r) => r.type === "harm")!.taiSui).toBeUndefined();
  });
  it("木火旺的盘里，运来亥被时支申穿：亥水弱，穿得轻；水旺的盘里不轻", () => {
    // 木火旺：丙寅 甲午 丁卯 戊申（月令午火，原局无水）；运岁来亥对时支申
    const hot = detectRelationsWithExternal(natal("丙寅", "甲午", "丁卯", "戊申"), [P("annual", "辛亥")]).branches.find((r) => r.type === "harm")!;
    expect(hot.conditionStatus).toBe("holds");
    expect(hot.harmWeight).toBe("light");
    expect(hot.harmWeightNote).toContain("小波动");
    // 金水旺：壬子 戊申 壬子 庚戌（月令申金生水，原局水多）；申在月令力量到位，穿成立但不轻
    const wet = detectRelationsWithExternal(natal("壬子", "戊申", "壬子", "庚戌"), [P("annual", "辛亥")]).branches.find((r) => r.type === "harm")!;
    expect(wet.conditionStatus).toBe("holds");
    expect(wet.harmWeight).toBe("normal");
  });
});

describe("子巳：相邻按暗合，不相邻暗合待定、可能论子克巳", () => {
  it("原局相邻：holds；隔一柱：pending + 子克巳待定读法；岁运来字：照现行（不给条件）", () => {
    const near = detectHiddenCombines(natal("甲子", "己巳", "丙寅", "丁酉"));
    expect(near.find((h) => h.members.some((m) => m.char === "子"))?.conditionStatus).toBe("holds");
    const apart = detectHiddenCombines(natal("甲子", "丙寅", "己巳", "丁酉")).find((h) => h.members.some((m) => m.char === "子"))!;
    expect(apart.conditionStatus).toBe("pending");
    expect(apart.tentativeControl).toMatchObject({ controller: { position: "year", char: "子" }, controlled: { position: "day", char: "巳" } });
    const cross = detectHiddenCombines([...natal("甲子", "丙寅", "戊辰", "丁酉"), P("annual", "己巳")]).find((h) => h.members.some((m) => m.position === "annual"))!;
    expect(cross.conditionStatus).toBeUndefined();
    expect(cross.tentativeControl).toBeUndefined();
  });
});
