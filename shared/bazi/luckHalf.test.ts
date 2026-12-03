/**
 * 引擎 1.8.1：大运分前后五年（天干管前五年、地支管后五年）在流年 / 流月上下文、墓库分层、开库信号里一律生效；
 * 暗桃花入口只认流年 / 流月天干。夹具全部为自编四柱（虚构）。
 */
import { describe, expect, it } from "vitest";
import {
  detectExtrasWithExternal, detectHiddenStemCombines, getMonthsContext, getYearsContext, timingSignalsOf, tombStatesOf,
  type BaziChart, type PositionedPillar,
} from "./index";
import { chartOf } from "../baziRules/testChart";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as never, branch: gz[1] as never });
const natal = (y: string, m: string, d: string, h: string) => [P("year", y), P("month", m), P("day", d), P("hour", h)];
type Rel = { type: string; members: Array<{ position: string; char: string }>; effective?: boolean; ineffectiveReason?: string };
const sig = (r: Rel) => `${r.type}:${r.members.map((m) => m.position + m.char).join("")}`;
const find = (rs: readonly Rel[], s: string) => rs.find((r) => sig(r) === s);

// 原局 丙寅 丙午 甲辰 己巳：寅午 + 大运戌 成火局，日支辰为墓（原局无水）；大运 甲戌 2062 交运，2067 干转支
const LUCK = [{ ganzhi: "癸酉", startYear: 2052 }, { ganzhi: "甲戌", startYear: 2062 }, { ganzhi: "乙亥", startYear: 2072 }];
const C = chartOf(["丙寅", "丙午", "甲辰", "己巳"], "male", { luck: LUCK });

describe("流年上下文按分运（getYearsContext）", () => {
  it("前五年：运支不参与任何检测——冲合、凑成的三合与拱、禄根、从库出都不出现；运干与原局照常", () => {
    const y = getYearsContext(C, { year: 2063 })[0];
    expect(y.luckParts).toEqual(["stem"]);
    expect(y.luckLayers).toEqual([{ position: "luck", stem: "甲", branch: "戌", only: "stem" }]);
    for (const s of ["sixClash:day辰luck戌", "halfCombine:month午luck戌", "archCombine:year寅luck戌", "tripleCombine:year寅month午luck戌", "punishment:luck戌annual未"]) {
      expect(find(y.relations.branches, s), s).toBeUndefined();
    }
    expect(find(y.relations.stems, "stemCombine:hour己luck甲")!.effective).not.toBe(false);
    // 全部字段里都找不到运支戌
    expect(JSON.stringify({ ...y, luck: null, luckAfterTransition: null, luckLayers: null, luckSegments: null })).not.toMatch(/"luck","char":"戌"|"branchPosition":"luck"|"position":"luck","kind":"branch"/);
  });
  it("后五年：运干不参与，运支的关系与成局生效", () => {
    const y = getYearsContext(C, { year: 2069 })[0];
    expect(y.luckParts).toEqual(["branch"]);
    expect(find(y.relations.stems, "stemCombine:hour己luck甲")).toBeUndefined();
    expect(y.roots.some((r) => r.position === "luck")).toBe(false);
    expect(find(y.relations.branches, "tripleCombine:year寅month午luck戌")!.effective).toBe(true);
    expect(find(y.relations.branches, "sixClash:day辰luck戌")!.effective).toBe(true);
  });
  it("干转支之年两半都列，各管一段（luckSegments 标出各段）", () => {
    const y = getYearsContext(C, { year: 2067 })[0];
    expect(y.luckParts).toBeNull();
    expect(y.luckLayers.map((l) => l.only)).toEqual(["stem", "branch"]);
    expect(y.luckSegments.map((g) => g.half)).toEqual(["stem", "branch"]);
    expect(find(y.relations.branches, "sixClash:day辰luck戌")!.effective).toBe(true);
    expect(find(y.relations.stems, "stemCombine:hour己luck甲")!.effective).not.toBe(false);
  });
  it("墓库分层：前五年运支冲不开日支辰（大运层仍是墓），后五年冲开", () => {
    const dayAt = (year: number, layer: string) => getYearsContext(C, { year })[0].tombStates.find((l) => l.layer === layer)!.tombs.find((t) => t.position === "day")!;
    const early = dayAt(2064, "luck");
    expect([early.kind, early.state]).toEqual(["mu", "idle"]);
    expect(early.causes.find((c) => c.relation === "sixClash")).toBeUndefined();
    const late = dayAt(2069, "luck");
    expect([late.kind, late.state]).toEqual(["ku", "opened"]);
  });
  it("开库信号：前五年流年戌冲日支辰记「墓→库」而不是「库再开」", () => {
    const s = timingSignalsOf(C, { year: 2066 }).signals.filter((x) => x.id === "tombOpen");
    expect(s.map((x) => x.tombOpening!.transition)).toEqual(["muToKu"]);
    expect(s[0].evidenceZh).toContain("墓→库");
  });
});

describe("流月上下文按本月分运（getMonthsContext，交运时刻定前后）", () => {
  const D = chartOf(["丙寅", "丙午", "甲辰", "己巳"], "male", { luck: LUCK }) as BaziChart;
  (D.luck.steps as unknown as Array<{ startYear: number; startLocal?: string }>).forEach((s) => { s.startLocal = `${s.startYear}-06-10 08:00`; });
  const ms = getMonthsContext(D, 2067);
  it("干转支在 6 月 10 日：寅月只看运干，含运支的拱、三合与运支上的库都不生效", () => {
    const yin = ms[0];
    expect(yin.monthFlow.ganzhi).toBe("壬寅");
    expect(yin.luckParts).toEqual(["stem"]);
    expect(yin.luckLayers.map((l) => l.only)).toEqual(["stem"]);
    expect(find(yin.relations.branches, "archCombine:luck戌monthFlow寅")).toBeUndefined();
    expect(find(yin.relations.branches, "tripleCombine:monthFlow寅month午luck戌")).toBeUndefined();
    expect(yin.tombStates[yin.tombStates.length - 1].tombs.find((t) => t.position === "luck")).toBeUndefined();
  });
  it("交运当月（午月）两半都看；之后的月份只看运支", () => {
    expect(ms[4].luckParts).toBeNull();
    expect(find(ms[4].relations.branches, "tripleCombine:year寅monthFlow午luck戌")!.effective).toBe(true);
    expect(ms[6].luckParts).toEqual(["branch"]);
  });
});

describe("墓库：运岁拱、运支凑全局、流月对外面的库", () => {
  const n = natal("丁卯", "丁卯", "甲辰", "丁卯");
  it("大运申 + 流年辰拱出子，令日支辰由墓变库；运支不当令时不算", () => {
    const pillars = n.concat([P("luck", "庚申"), P("annual", "甲辰")]);
    const both = tombStatesOf(pillars).find((t) => t.position === "day")!;
    expect(both.kind).toBe("ku");
    expect(both.emerged.some((e) => e.kind === "arch" && e.char === "子" && e.via!.some((m) => m.position === "luck"))).toBe(true);
    const early = tombStatesOf(pillars, { luckParts: ["stem"] }).find((t) => t.position === "day")!;
    expect(early.kind).toBe("mu");
    expect(early.causes.filter((c) => c.relation === "emerged").every((c) => c.effective === false && c.ineffectiveReason === "luckHalf")).toBe(true);
  });
  it("三合第三字来自大运时不算原局已成全局，不锁库；原局三字俱全才锁", () => {
    const fromLuck = tombStatesOf(natal("丁卯", "甲辰", "丙子", "丁卯").concat([P("luck", "庚申"), P("annual", "甲戌")])).find((t) => t.position === "month")!;
    expect(fromLuck.causes.find((c) => c.relation === "sixClash")!.blocked).not.toBe("tripleLocked");
    const natalFull = tombStatesOf(natal("庚申", "甲辰", "丙子", "丁卯").concat([P("annual", "甲戌")])).find((t) => t.position === "month")!;
    expect(natalFull.causes.find((c) => c.relation === "sixClash")!.blocked).toBe("tripleLocked");
  });
  it("流月冲外面的库同样按位置比力量（byPosition）", () => {
    const t = tombStatesOf(natal("丁卯", "甲辰", "丁卯", "丁卯").concat([P("annual", "丁卯"), P("monthFlow", "丙戌")])).find((x) => x.position === "month")!;
    const c = t.causes.find((x) => x.relation === "sixClash" && x.by[0].position === "monthFlow")!;
    expect(c.forceResult).toBeDefined();
    if (c.forceResult === "fail") expect([c.effect, c.blocked]).toEqual(["none", "forceFail"]);
    else expect(c.effect).toBe("open");
  });
});

describe("暗合按分运", () => {
  it("运干当令时，大运支与原局的暗合标 luckHalf", () => {
    const ex = detectExtrasWithExternal(natal("丁卯", "丁丑", "丁卯", "丁卯"), [P("luck", "甲寅"), P("annual", "丙午")], { luckParts: ["stem"] });
    const h = ex.hiddenCombines.find((x) => x.members.some((m) => m.position === "luck"))!;
    expect([h.effective, h.ineffectiveReason]).toEqual([false, "luckHalf"]);
    const ex2 = detectExtrasWithExternal(natal("丁卯", "丁丑", "丁卯", "丁卯"), [P("luck", "甲寅"), P("annual", "丙午")], { luckParts: ["branch"] });
    expect(ex2.hiddenCombines.find((x) => x.members.some((m) => m.position === "luck"))!.effective).not.toBe(false);
  });
});

describe("暗桃花入口只认流年 / 流月天干", () => {
  const n = natal("丙子", "庚午", "戊子", "癸亥");
  it("大运柱、原局柱传进来一律不出；流月照常", () => {
    expect(detectHiddenStemCombines(n, P("luck", "戊午"), ["巳", "午"])).toEqual([]);
    expect(detectHiddenStemCombines(n, P("hour", "戊午"), ["巳", "午"])).toEqual([]);
    expect(detectHiddenStemCombines(n, P("monthFlow", "戊午"), ["巳", "午"]).map((h) => [h.branchPosition, h.hiddenStem])).toEqual([["day", "癸"]]);
  });
});

describe("逐年全字段扫描：不当令的那一半一处都不出现", () => {
  it("2052–2081 每年：只有运干当令的年份找不到运支，只有运支当令的年份找不到运干", () => {
    for (const y of getYearsContext(C, { fromYear: 2052, toYear: 2081 })) {
      const body = JSON.stringify({ ...y, luck: null, luckAfterTransition: null, luckLayers: null, luckSegments: null });
      const halves = y.luckLayers.map((l) => l.only);
      if (halves.length && halves.every((h) => h === "stem")) {
        for (const l of y.luckLayers) expect(body, `${y.year}`).not.toContain(`"position":"luck","char":"${l.branch}"`);
        expect(body).not.toMatch(/"branchPosition":"luck"|"position":"luck","kind":"branch"/);
      }
      if (halves.length && halves.every((h) => h === "branch")) {
        for (const l of y.luckLayers) expect(body, `${y.year}`).not.toContain(`"position":"luck","char":"${l.stem}"`);
        expect(body).not.toMatch(/"stemPosition":"luck"|"position":"luck","kind":"stem"/);
      }
    }
  });
});
