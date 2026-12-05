/**
 * 应期信号与开库三条判定（1.5.0）。夹具全部为自编四柱（虚构）：
 * F（男）丁卯 甲辰 丙午 乙未，日主丙；原局无水 → 月支辰为墓；未有木出来 → 时支未为库。
 * F2（男）丁卯 甲辰 丙午 甲午：时支换成午（火 48），流年戌冲辰时戌一方 49 对 辰 50，比不出来。
 */
import { describe, expect, it } from "vitest";
import {
  compareForce, detectTimingSignals, detectTombOpenings, luckTransitionInYear, luckTransitionWindow, luckTransitionZh, tombPartyForce, timingSignalsOf,
  type PositionedPillar,
} from "./index";
import { chartOf } from "../baziRules/testChart";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as never, branch: gz[1] as never });
const F = [P("year", "丁卯"), P("month", "甲辰"), P("day", "丙午"), P("hour", "乙未")];
const F2 = [P("year", "丁卯"), P("month", "甲辰"), P("day", "丙午"), P("hour", "甲午")];

describe("力量区间（三值比较）", () => {
  it("卯 50 对 酉 48 + 申 1 → 判不了（主体系校准点）；悬殊则分得出", () => {
    expect(compareForce({ lo: 50, hi: 50 }, { lo: 49, hi: 49 })).toBe("undetermined");
    expect(compareForce({ lo: 50, hi: 50 }, { lo: 1, hi: 1 })).toBe("A");
    expect(compareForce({ lo: 0, hi: 2 }, { lo: 48, hi: 48 })).toBe("B");
    expect(compareForce({ lo: 0, hi: 0 }, { lo: 0, hi: 0 })).toBe("undetermined");
  });
  it("库的力量：库本身按本位权重 + 本五行地支；岁运之库本身不计分", () => {
    const f = tombPartyForce(P("month", "甲辰"), F);
    expect([f.lo, f.hi]).toEqual([50, 50]);
    const g = tombPartyForce(P("annual", "庚戌"), F.concat([P("annual", "庚戌")]));
    // 站长 2026-12-06 取法裁定：三会不增力——时支未与午只是半会，不计入戌（火）一方，只有日支午 1
    expect([g.lo, g.hi]).toEqual([1, 1]);
    expect(g.members.filter((m) => m.via === "combine")).toEqual([]);
    const g0 = tombPartyForce(P("annual", "庚戌"), F.concat([P("annual", "庚戌")]), [], { combineTransform: false });
    expect([g0.lo, g0.hi]).toEqual([1, 1]);
    // 时支本身是火（午 48）：日支午 1 + 时支午 48
    const h = tombPartyForce(P("annual", "庚戌"), F2.concat([P("annual", "庚戌")]));
    expect([h.lo, h.hi]).toEqual([49, 49]);
  });
});

describe("岁运开原局墓库与三条判定", () => {
  const all = F.concat([P("annual", "庚戌")]);
  const ops = detectTombOpenings(all);
  it("流年戌冲月支辰墓：未与午半会不增力，戌一方只有日支午 1 对 辰 50 → 外面的库力量不够，开不了", () => {
    const o = ops.find((x) => x.tomb.branch === "辰")!;
    expect(o).toMatchObject({ layer: "annual", via: "clash", counted: false, blocked: "forceFail" });
    expect(o.force!.result).toBe("fail");
  });
  it("F2 流年戌冲开月支辰墓（墓→库）：力量比不出来 → 降权不否决；体库（火，比劫）开用库（水，官杀）= 做功；戌藏丁为劫财、出处在岁运 → 家外", () => {
    const o = detectTombOpenings(F2.concat([P("annual", "庚戌")])).find((x) => x.tomb.branch === "辰")!;
    expect(o).toMatchObject({ layer: "annual", via: "clash", transition: "muToKu", downgraded: true, counted: true });
    expect(o.tomb.before.kind).toBe("mu");
    expect(o.tomb.after.kind).toBe("ku");
    expect(o.force!.result).toBe("undetermined"); // 戌一方 49 对 辰 50
    expect(o.direction).toEqual({ opener: "体库", opened: "用库", polarity: "做功" });
    expect(o.robWealth).toEqual({ stems: ["丁"], side: "家外", sideBasis: "originFlow", outside: true });
  });
  it("流年戌刑时支未（已是库）→ 库再开；体库开体库，方向不论", () => {
    const o = ops.find((x) => x.tomb.branch === "未")!;
    expect(o).toMatchObject({ via: "punish", transition: "reopen" });
    expect(o.direction!.polarity).toBeNull();
  });
  it("strict：力量明显弱的不计为开", () => {
    // 时支换丁酉：戌一方只剩日支午 1 对 辰 50
    const F3 = [P("year", "丁卯"), P("month", "甲辰"), P("day", "丙午"), P("hour", "丁酉"), P("annual", "庚戌")];
    const s = detectTombOpenings(F3, { openRequiresForce: "strict" });
    expect(s.find((x) => x.tomb.branch === "辰")!.force!.result).toBe("fail");
    expect(s.find((x) => x.tomb.branch === "辰")!.counted).toBe(false);
    // F2：比不出来，strict 下仍计
    expect(detectTombOpenings(F2.concat([P("annual", "庚戌")]), { openRequiresForce: "strict" }).find((x) => x.tomb.branch === "辰")!.counted).toBe(true);
  });
  it("运岁之字出来使墓变库（墓→库，不论力量）；已是库再见同五行字不算开", () => {
    const e = detectTombOpenings(F.concat([P("annual", "壬子")])).filter((x) => x.via === "emerge");
    expect(e.map((x) => [x.tomb.branch, x.by.char, x.transition, x.force])).toEqual([["辰", "壬", "muToKu", null], ["辰", "子", "muToKu", null]]);
    expect(detectTombOpenings(F.concat([P("annual", "甲寅")])).filter((x) => x.tomb.branch === "未")).toEqual([]);
  });
  it("劫财出处之库在原局：按库所在柱定家里 / 家外", () => {
    // 日主丙；原局时支戌（火库，家里）；流年丁未刑戌——开库之字未藏丁（劫财），出处戌在时柱 → 家里
    const G = [P("year", "壬子"), P("month", "壬子"), P("day", "丙子"), P("hour", "戊戌")];
    const o = detectTombOpenings(G.concat([P("annual", "丁未")])).find((x) => x.tomb.branch === "戌" && x.via === "punish")!;
    expect(o.robWealth).toMatchObject({ side: "家里", sideBasis: "originNatal", outside: false });
  });
});

describe("流年信号", () => {
  it("冲日支、反吟（天冲地冲）、两两刑", () => {
    const s = detectTimingSignals({ natal: F, annual: P("annual", "壬子"), dayMaster: "丙" });
    expect(s.map((x) => x.id).sort()).toEqual(["clashDay", "fanyin", "tombOpen", "tombOpen"].sort());
    expect(s.find((x) => x.id === "fanyin")!.targets[0]).toMatchObject({ position: "day", kind: "pillar" });
    const t = detectTimingSignals({ natal: F, annual: P("annual", "庚戌"), dayMaster: "丙" });
    expect(t.filter((x) => x.id === "pairPunish").map((x) => x.targets[0].char)).toEqual(["未"]);
    expect(t.find((x) => x.id === "clashMonth")!.targets[0].char).toBe("辰");
    expect(t.find((x) => x.id === "fanyin")!.targets[0]).toMatchObject({ position: "month", char: "甲辰" }); // 甲庚冲、辰戌冲
    // 戊戌对甲辰：天干只相克不相冲 → 缺省不算反吟；control 档算
    const u = (mode?: "clash" | "control") => detectTimingSignals({ natal: F, annual: P("annual", "戊戌"), dayMaster: "丙" }, { fanyinStemMode: mode });
    expect(u().some((x) => x.id === "fanyin")).toBe(false);
    expect(u("control").some((x) => x.id === "fanyin")).toBe(true);
  });
  it("流月层：信号只取流月之字", () => {
    const s = detectTimingSignals({ natal: F, annual: P("annual", "甲寅"), monthFlow: P("monthFlow", "壬子"), dayMaster: "丙" });
    expect(s.every((x) => x.flowLayer === "monthFlow")).toBe(true);
    expect(s.some((x) => x.id === "clashDay")).toBe(true);
  });
});

describe("交运前后（交运前一年、当年、次年）", () => {
  const C = chartOf(["丁卯", "甲辰", "丙午", "乙未"], "male", { luck: [{ ganzhi: "乙巳", startYear: 2030 }, { ganzhi: "丙午", startYear: 2040 }], birthYear: 2020 });
  it("无交运时刻：按公历年近似；前一年、当年、次年成立，再前、再后一年不成立", () => {
    expect(luckTransitionInYear(C, 2040)).toMatchObject({ state: true, basis: "gregorianYear", step: 2, ganzhi: "丙午" });
    expect(luckTransitionWindow(C, 2040).state).toBe(true);
    expect(luckTransitionWindow(C, 2041).checks.map((c) => [c.which, c.state])).toEqual([["prev", false], ["current", false], ["next", true]]);
    expect(luckTransitionWindow(C, 2042).state).toBe(false);
    expect(luckTransitionInYear(C, 2030, { includeFirstStart: false }).state).toBe(false);
  });
  it("交运前一年也算（站长 2026-12-04 定案）：2039 年下一步运将到；只看当年 / 次年的旧窗口不算；2038 不算", () => {
    const w = luckTransitionWindow(C, 2039);
    expect(w.state).toBe(true);
    expect(w.checks.find((c) => c.state === true)).toMatchObject({ which: "prev", year: 2040, ganzhi: "丙午" });
    expect(luckTransitionWindow(C, 2039, ["current", "next"]).state).toBe(false);
    expect(luckTransitionWindow(C, 2038).state).toBe(false);
    const sg = timingSignalsOf(C, { year: 2039 }).signals.find((x) => x.id === "luckTransition")!;
    expect(sg).toMatchObject({ category: "luckShift", approximate: true });
    expect(sg.evidenceZh).toContain("下一步运将到");
    expect(sg.evidenceZh).toContain("交运前一年");
    expect(timingSignalsOf(C, { year: 2039 }, { transitionYears: ["current", "next"] }).signals.some((x) => x.id === "luckTransition")).toBe(false);
    expect(luckTransitionZh({ which: "current", year: 2040, ganzhi: "丙午", basis: "precise" })).toBe("交运当年（2040 年交入丙午运）");
  });
  it("起运年可能差一年 → 判不了", () => {
    const U = chartOf(["丁卯", "甲辰", "丙午", "乙未"], "male", { luck: [{ ganzhi: "乙巳", startYear: 2030 }], birthYear: 2020 });
    (U.luck.steps[0] as unknown as { startYearUncertain: boolean }).startYearUncertain = true;
    expect(luckTransitionInYear(U, 2031).state).toBe("undetermined");
    expect(luckTransitionInYear(U, 2035).state).toBe(false);
  });
  it("timingSignalsOf：年级含交运信号，月级不含", () => {
    const y = timingSignalsOf(C, { year: 2041 });
    expect(y.signals.find((x) => x.id === "luckTransition")).toMatchObject({ category: "luckShift", approximate: true });
    expect(timingSignalsOf(C, { year: 2041, month: 3 }).signals.some((x) => x.id === "luckTransition")).toBe(false);
  });
});
