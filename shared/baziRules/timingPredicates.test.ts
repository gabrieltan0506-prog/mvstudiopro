/**
 * 应期谓词测试。夹具全部为自编四柱（虚构），见 predicates.test.ts 的 A：
 * A（男）甲子 丙寅 戊午 癸亥，日主戊；戊癸合（日时）、子午冲（年日）、寅亥合（月时）、年支子落空；子亥半会在年时（隔两柱）。
 */
import { describe, expect, it } from "vitest";
import { BAZI_PREDICATES, BaziUndeterminedError, analyzeYinYang, selectNatalChars, yinYangPlainZh } from "./predicates";
import { chartOf, monthsOf, yearOf } from "./testChart";
import type { BaziFactContext } from "./types";

function run(name: keyof typeof BAZI_PREDICATES, ctx: BaziFactContext, args: unknown) {
  const d = BAZI_PREDICATES[name] as { schema: { parse: (x: unknown) => unknown }; evaluate: (c: BaziFactContext, a: unknown) => { ok: boolean; evidenceZh: string[] } };
  return d.evaluate(ctx, d.schema.parse(args));
}
const ok = (name: keyof typeof BAZI_PREDICATES, ctx: BaziFactContext, args: unknown) => run(name, ctx, args).ok;

const A = chartOf(["甲子", "丙寅", "戊午", "癸亥"], "male", { luck: [{ ganzhi: "丁卯", startYear: 2030 }, { ganzhi: "戊辰", startYear: 2040 }], birthYear: 2000 });
const ctxA: BaziFactContext = { chart: A };
const yA = yearOf(A, 2037, "甲戌", "丁巳");
const ctxAY: BaziFactContext = { chart: A, year: yA };

describe("作用距离（原局隔两柱不作用）", () => {
  it("relation 缺省不认隔两柱，includeIneffective 放开，distances 过滤", () => {
    // 子（年）午（时）相冲，隔两柱（自编盘）
    const Z = { chart: chartOf(["甲子", "丙寅", "戊辰", "庚午"], "male") };
    expect(ok("relation", Z, { types: ["sixClash"] })).toBe(false);
    expect(ok("relation", Z, { types: ["sixClash"], includeIneffective: true })).toBe(true);
    // 子（年）亥（时）半会：三会、半会只列示、不作规则依据（站长 2026-12-06 取法裁定：三会不增力），放开距离也不认
    expect(ok("relation", ctxA, { types: ["halfDirectional"] })).toBe(false);
    expect(ok("relation", ctxA, { types: ["halfDirectional"], includeIneffective: true })).toBe(false);
    expect(ok("relation", ctxA, { types: ["stemCombine"], distances: ["adjacent"] })).toBe(true); // 戊癸 日时
    expect(ok("relation", ctxA, { types: ["stemCombine"], distances: ["gap1"] })).toBe(false);
    expect(ok("relation", ctxAY, { types: ["sixClash"], distances: ["crossLayer"] })).toBe(true); // 流年巳冲时支亥
  });
  it("暗合同样按距离", () => {
    const C = chartOf(["甲午", "丙寅", "戊辰", "癸亥"], "male");
    expect(ok("hiddenCombine", { chart: C }, {})).toBe(false); // 午（年）亥（时）
    expect(ok("hiddenCombine", { chart: C }, { includeIneffective: true })).toBe(true);
  });
  it("tenGodActs：隔一柱、指定上下层", () => {
    expect(ok("tenGodActs", ctxA, { from: ["七杀"], to: ["日主"], act: "克", via: ["gap1"] })).toBe(true); // 甲（年）克戊（日）
    expect(ok("tenGodActs", ctxA, { from: ["七杀"], to: ["日主"], act: "克", via: ["adjacent"] })).toBe(false);
    const y = { chart: A, year: yearOf(A, 2030, "丁卯", "庚寅") };
    const all = ["比劫", "食伤", "财", "官杀", "印"];
    expect(ok("tenGodActs", y, { from: all, to: all, act: "克", via: ["pillar"], fromPositions: ["annual"], toPositions: ["annual"], fromLayers: ["stem"], toLayers: ["branch"] })).toBe(true);
    expect(ok("tenGodActs", y, { from: all, to: all, act: "克", via: ["pillar"], fromPositions: ["annual"], toPositions: ["annual"], fromLayers: ["branch"], toLayers: ["stem"] })).toBe(false);
  });
  it("root：只认某些地支上的根", () => {
    expect(ok("root", ctxA, { stem: { chars: ["癸"] }, branches: ["子"] })).toBe(true);
    expect(ok("root", ctxA, { stem: { chars: ["癸"] }, branches: ["辰"] })).toBe(false);
  });
});

describe("yinYang（实际阴阳）", () => {
  const L = chartOf(["庚申", "戊子", "壬子", "丙子"], "male"); // 七字中只有时干丙为阳
  it("独阳：孤字、位置、被岁运所生 / 所克", () => {
    expect(ok("yinYang", { chart: L }, { state: "lone", side: "阳", loneAt: ["hour"] })).toBe(true);
    expect(ok("yinYang", { chart: L }, { state: "lone", loneAt: ["year", "month"] })).toBe(false);
    expect(ok("yinYang", { chart: L }, { state: "pure" })).toBe(false);
    expect(ok("yinYang", { chart: L, year: yearOf(L, 2034, null, "甲寅") }, { state: "lone", loneGeneratedBy: ["annual"] })).toBe(true);
    expect(ok("yinYang", { chart: L, year: yearOf(L, 2040, null, "庚申") }, { state: "lone", loneGeneratedBy: ["annual"] })).toBe(false);
    expect(ok("yinYang", { chart: L, year: yearOf(L, 2032, null, "壬子") }, { state: "lone", loneControlledBy: ["annual"] })).toBe(true);
    expect(selectNatalChars(L, { role: "yinYangLone" }).map((c) => `${c.position}${c.char}`)).toEqual(["hour丙"]);
  });
  it("全阴", () => {
    expect(ok("yinYang", { chart: chartOf(["壬子", "癸亥", "丙子", "辛亥"]) }, { state: "pure", side: "阴" })).toBe(true);
  });
  it("辰戌月不论独阴独阳；单独那个字落在月令（月令占一半）也不论", () => {
    expect(ok("yinYang", { chart: chartOf(["壬子", "壬辰", "丙子", "丁亥"]) }, { state: "lone" })).toBe(false);
    // 未月，其余全是金水：基本平衡
    const w = chartOf(["壬子", "癸未", "壬子", "辛亥"]);
    expect(analyzeYinYang(w).state).toBe("other");
    expect(ok("yinYang", { chart: w }, { state: "lone" })).toBe(false);
    expect(selectNatalChars(w, { role: "yinYangLone" })).toEqual([]);
    // 丑月，其余全是木火燥土（己坐丑，地支全火土、无水，己为阳）：只剩月支丑一个阴，也不论独阴
    const c = chartOf(["乙未", "己丑", "丙午", "甲午"]);
    const a = analyzeYinYang(c);
    expect(a.chars.find((x) => x.position === "month" && x.kind === "stem")?.side).toBe("阳");
    expect([a.state, a.yin]).toEqual(["other", 1]);
    expect(a.notesZh.join("；")).toContain("落在月令");
    expect(ok("yinYang", { chart: c }, { state: "lone" })).toBe(false);
  });
  // 以下自编四柱，阴阳一律照主体系口径（站长 2026-12-10）
  const sideOf = (c: ReturnType<typeof chartOf>, pos: string, kind: "stem" | "branch") =>
    analyzeYinYang(c).chars.find((x) => x.position === pos && x.kind === kind)?.side;
  it("戊坐寅为阳：七字只剩日支子一个阴", () => {
    const c = chartOf(["戊寅", "甲寅", "甲子", "丙寅"]);
    expect(sideOf(c, "year", "stem")).toBe("阳");
    const a = analyzeYinYang(c);
    expect([a.state, a.side, a.lone?.position, a.lone?.char]).toEqual(["lone", "阴", "day", "子"]);
    expect(yinYangPlainZh(a)).toBe("只有子一个水，其余六字都是木、火、燥土");
  });
  it("己坐亥为阴：七字只剩月干丙一个阳", () => {
    const c = chartOf(["己亥", "丙子", "壬子", "庚子"]);
    expect(sideOf(c, "year", "stem")).toBe("阴");
    const a = analyzeYinYang(c);
    expect([a.state, a.side, a.lone?.position, a.lone?.kind]).toEqual(["lone", "阳", "month", "stem"]);
    expect(yinYangPlainZh(a)).toBe("只有丙一个火，其余六字都是湿土、金、水");
    expect(ok("yinYang", { chart: c }, { state: "lone", side: "阳", loneAt: ["month"] })).toBe(true);
  });
  it("地支全是火土、水极弱：戊坐辰也为阳；天干只有一点水（一个壬癸，含日主）仍为阳；水多则该字未定", () => {
    const c = chartOf(["戊辰", "丁巳", "丙午", "甲午"]);
    expect(sideOf(c, "year", "stem")).toBe("阳");
    const a = analyzeYinYang(c);
    expect([a.state, a.side, a.lone?.position, a.lone?.char]).toEqual(["lone", "阴", "year", "辰"]);
    expect(yinYangPlainZh(a)).toBe("只有辰一个湿土，其余六字都是木、火、燥土");
    // 只有日主壬一点水：仍为阳，七字只剩年支辰一个阴
    const w = chartOf(["戊辰", "丁巳", "壬午", "丙午"]);
    expect(sideOf(w, "year", "stem")).toBe("阳");
    expect([analyzeYinYang(w).state, analyzeYinYang(w).lone?.char]).toEqual(["lone", "辰"]);
    // 天干壬癸两个（日主癸、时干壬）：水多，年干己坐丑阴阳未定；坐巳的月干己照坐支为阳
    const m = chartOf(["己丑", "己巳", "癸未", "壬戌"]);
    expect(sideOf(m, "year", "stem")).toBeNull();
    expect(sideOf(m, "month", "stem")).toBe("阳");
    // 水多时阴的一方已有三个以上，这个字未定也不影响结论：不是独阴独阳
    expect(analyzeYinYang(m).state).toBe("other");
  });
  it("地支：未阳、丑阴、辰阴、戌阳（辰丑两个以上算水多，己坐丑未定；戊坐戌为阳）", () => {
    const c = chartOf(["乙未", "己丑", "丙辰", "戊戌"]);
    expect([sideOf(c, "year", "branch"), sideOf(c, "month", "branch"), sideOf(c, "day", "branch"), sideOf(c, "hour", "branch")]).toEqual(["阳", "阴", "阴", "阳"]);
    expect(sideOf(c, "month", "stem")).toBeNull();
    expect(sideOf(c, "hour", "stem")).toBe("阳");
  });
  it("不计日主：日主丙为阳，其余七字全是金水 → 全阴", () => {
    const c = chartOf(["壬子", "癸亥", "丙子", "辛亥"]);
    const a = analyzeYinYang(c);
    expect(a.chars).toHaveLength(7);
    expect(a.chars.some((x) => x.position === "day" && x.kind === "stem")).toBe(false);
    expect([a.state, a.side]).toEqual(["pure", "阴"]);
    expect(yinYangPlainZh(a)).toBe("七个字都是金、水，没有木火");
    expect(run("yinYang", { chart: c }, { state: "pure" }).evidenceZh.join("；")).not.toMatch(/独阴|独阳|全阴|全阳|唯一/);
  });
});

describe("arrive / luckHalf", () => {
  it("流年禄到日主、大运同字到位", () => {
    expect(ok("arrive", ctxAY, { by: ["annual"], target: { positions: ["day"], kind: "stem" }, kinds: ["lu"] })).toBe(true); // 巳为戊禄
    expect(ok("arrive", ctxAY, { by: ["luck"], target: { tenGods: ["七杀"], kind: "stem" }, kinds: ["sameChar"] })).toBe(true); // 大运甲
    expect(ok("arrive", ctxAY, { by: ["luck"], target: { positions: ["day"], kind: "stem" }, kinds: ["lu"] })).toBe(false);
    expect(ok("arrive", ctxA, { by: ["annual"] })).toBe(false); // 无流年上下文
  });
  it("流月到位", () => {
    const m = monthsOf(A, 2033).find((x) => x.monthFlow.ganzhi === "丁巳")!;
    const ctx: BaziFactContext = { chart: A, year: yearOf(A, 2033, "丁卯", "癸丑"), month: m };
    expect(ok("arrive", ctx, { by: ["monthFlow"], target: { positions: ["day"], kind: "stem" }, kinds: ["lu"], hardOnly: true })).toBe(true);
    expect(ok("tenGod", ctx, { tenGods: ["正印"], positions: ["monthFlow"], layers: ["stem"] })).toBe(true);
  });
  it("分运：缺省前五年运干、后五年运支（主体系）；whole 为选项；无交运时刻的切换年判不了", () => {
    const at = (y: number) => ({ chart: A, year: yearOf(A, y, "丁卯", "甲寅") });
    expect(ok("luckHalf", at(2033), { half: ["whole"] })).toBe(false);
    expect(ok("luckHalf", at(2033), { half: ["stem"] })).toBe(true);
    expect(ok("luckHalf", at(2037), { half: ["branch"] })).toBe(true);
    expect(() => run("luckHalf", at(2035), { half: ["stem"] })).toThrow(BaziUndeterminedError);
    expect(ok("luckHalf", { ...at(2033), timing: { luckSplitMode: "whole" } }, { half: ["whole"] })).toBe(true);
    expect(ok("luckHalf", at(2033), { half: ["stem"], basis: "positional" })).toBe(true);
    expect(ok("luckHalf", at(2037), { half: ["branch"], basis: "positional" })).toBe(true);
    expect(() => run("luckHalf", at(2035), { half: ["stem"], basis: "positional" })).toThrow(BaziUndeterminedError);
    expect(ok("luckHalf", { chart: A, year: yearOf(A, 2020, null, "庚子") }, { half: ["whole", "stem", "branch"] })).toBe(false); // 未起运
  });
});

describe("pending / pendingRelease", () => {
  it("原局「待」", () => {
    expect(ok("pending", ctxA, { kinds: ["combined"], target: { positions: ["day"], kind: "stem" }, partner: { positions: ["hour"] } })).toBe(true);
    expect(ok("pending", ctxA, { kinds: ["clashed"], target: { chars: ["子"] } })).toBe(true);
    // 空亡不作依据（1.11.0 起）：原局「待」里照旧算出这一条，谓词不认，证据里也不出现
    expect(ctxA.chart.natal.pending.some((p) => p.kind === "void" && p.target.position === "year")).toBe(true);
    const v = run("pending", ctxA, { kinds: ["void"], target: { positions: ["year"] } });
    expect(v.ok).toBe(false);
    expect(v.evidenceZh.join("|")).not.toContain("空亡");
    expect(ok("pending", ctxA, { kinds: ["entombed"] })).toBe(false);
  });
  it("临绝依赖十二长生：须显式允许", () => {
    const J = chartOf(["甲申", "丙寅", "戊午", "癸亥"], "male");
    expect(() => run("pending", { chart: J }, { kinds: ["jue"] })).toThrow(BaziUndeterminedError);
    expect(ok("pending", { chart: J }, { kinds: ["jue"], allowDisputed: true })).toBe(true);
  });
  it("流年解除：丁冲癸，解戊癸之合", () => {
    expect(ok("pendingRelease", ctxAY, { by: ["annual"], kinds: ["combined"], relations: ["stemClash"], target: { positions: ["day"] } })).toBe(true);
    expect(ok("pendingRelease", ctxAY, { by: ["luck"], kinds: ["combined"] })).toBe(false);
  });
});

describe("虚实 / 填实", () => {
  const V = chartOf(["庚寅", "戊寅", "甲午", "丙寅"], "male");
  it("虚透与填实", () => {
    expect(ok("virtual", { chart: V }, { status: "virtual", stem: { chars: ["庚"] } })).toBe(true);
    expect(ok("virtual", ctxA, { status: "virtual" })).toBe(false);
    expect(ok("fillVirtual", { chart: V, year: yearOf(V, 2030, null, "庚申") }, { by: ["annual"], via: ["lu"] })).toBe(true);
    expect(ok("fillVirtual", { chart: V, year: yearOf(V, 2031, null, "辛卯") }, { by: ["annual"] })).toBe(false);
  });
});

describe("tombState", () => {
  // 1.4.0：字出来即开库（主体系）——原局有子、癸、亥，日支辰在原局已开
  const X = chartOf(["甲子", "丙寅", "戊辰", "癸亥"], "male");
  // 原局无水：日支辰为墓
  const M = chartOf(["甲午", "丙寅", "戊辰", "戊午"], "male");
  it("原局有水字出来：辰库原局已开", () => {
    expect(ok("tombState", { chart: X }, { states: ["opened"], layer: "natal", tomb: { positions: ["day"] } })).toBe(true);
  });
  it("流年戌冲开日支辰墓：由流年造成、较原局变化、藏正官", () => {
    const ctx = { chart: M, year: yearOf(M, 2030, null, "甲戌") };
    expect(ok("tombState", ctx, { states: ["opened"], causedBy: ["annual"], changedFrom: "natal", tomb: { positions: ["day"], hiddenTenGods: ["正官"] } })).toBe(true);
    expect(ok("tombState", ctx, { states: ["opened"], layer: "natal" })).toBe(false);
    expect(ok("tombState", { chart: M }, { states: ["idle"], tomb: { positions: ["day"] } })).toBe(true);
    expect(ok("tombState", ctx, { states: ["opened"], causedBy: ["luck"] })).toBe(false);
  });
});

describe("daxian / formationAcrossLayers / changsheng", () => {
  it("大限：表落点一致才判；分界岁、各表不一致判不了；出生年未知判不了", () => {
    expect(ok("daxian", { chart: A, year: yearOf(A, 2037, null, "丁巳") }, { pillars: ["day"] })).toBe(true); // 虚岁 38
    expect(ok("daxian", { chart: A, year: yearOf(A, 2020, null, "庚子") }, { pillars: ["month"] })).toBe(true); // 虚岁 21
    expect(() => run("daxian", { chart: A, year: yearOf(A, 2017, null, "丁酉") }, { pillars: ["year"] })).toThrow(BaziUndeterminedError); // 18 分界
    expect(() => run("daxian", { chart: A, year: yearOf(A, 2015, null, "乙未") }, { pillars: ["year"] })).toThrow(BaziUndeterminedError); // 16：两表不一致
    expect(ok("daxian", { chart: A, year: yearOf(A, 2015, null, "乙未") }, { pillars: ["year"], requireTablesAgree: false })).toBe(true);
    expect(() => run("daxian", { chart: chartOf(["甲子", "丙寅", "戊午", "癸亥"]), year: yA }, { pillars: ["day"] })).toThrow(BaziUndeterminedError);
  });
  it("跨层成局：寅午 + 大运戌", () => {
    expect(ok("formationAcrossLayers", ctxAY, { types: ["tripleCombine"], elements: ["火"], completedAt: ["luck"] })).toBe(true);
    expect(ok("formationAcrossLayers", ctxAY, { types: ["tripleCombine"], completedAt: ["annual"] })).toBe(false);
  });
  it("十二长生：默认判不了，显式允许才判", () => {
    expect(() => run("changsheng", ctxA, { subject: "starLuck", stages: ["帝旺"] })).toThrow(BaziUndeterminedError);
    expect(ok("changsheng", ctxA, { subject: "starLuck", positions: ["day"], stages: ["帝旺"], allowDisputed: true })).toBe(true);
  });
});

describe("1.5.0：timingSignal / tombOpening", () => {
  // 自编盘 F（男）丁卯 甲辰 丙午 乙未，日主丙；原局无水 → 月支辰为墓
  const F = chartOf(["丁卯", "甲辰", "丙午", "乙未"], "male", { luck: [{ ganzhi: "乙巳", startYear: 2030 }, { ganzhi: "丙午", startYear: 2040 }], birthYear: 2020 });
  const y2030 = { chart: F, year: yearOf(F, 2030, "乙巳", "庚戌", { transition: true }) };
  // F2：时支换甲午（火 48）。F 的时支未与午只是半会，三会不增力（站长 2026-12-06）后不计入戌一方，辰的开库比较改用 F2
  const F2 = chartOf(["丁卯", "甲辰", "丙午", "甲午"], "male", { luck: [{ ganzhi: "乙巳", startYear: 2030 }, { ganzhi: "丙午", startYear: 2040 }], birthYear: 2020 });
  const f2030 = { chart: F2, year: yearOf(F2, 2030, "乙巳", "庚戌", { transition: true }) };
  it("timingSignal：冲月支、两两刑、反吟、交运当年；按被作用柱与十神过滤", () => {
    expect(ok("timingSignal", y2030, { ids: ["clashMonth"] })).toBe(true);
    expect(ok("timingSignal", y2030, { ids: ["clashDay"] })).toBe(false);
    expect(ok("timingSignal", y2030, { ids: ["pairPunish"], targetPositions: ["hour"] })).toBe(true);
    expect(ok("timingSignal", y2030, { ids: ["fanyin"], targetPositions: ["month"] })).toBe(true);
    expect(ok("timingSignal", y2030, { ids: ["luckTransition"] })).toBe(true);
    expect(ok("timingSignal", f2030, { ids: ["tombOpen"], targetTenGods: ["官杀"] })).toBe(true); // 辰藏癸（正官）
    expect(ok("timingSignal", f2030, { ids: ["tombOpen"], targetTenGods: ["官杀"], excludeDowngraded: true })).toBe(false);
    // F：戌一方只有日支午 1 对 辰 50，外面的库开不了，不出开库信号
    expect(ok("timingSignal", y2030, { ids: ["tombOpen"], targetTenGods: ["官杀"] })).toBe(false);
    expect(() => run("timingSignal", y2030, { ids: ["clashDay"], layer: "monthFlow" })).toThrow(BaziUndeterminedError);
  });
  it("tombOpening：墓→库、力量、方向、劫财归属", () => {
    // F2：日支午 1 + 时支午 48 对 辰 50，比不出来
    expect(ok("tombOpening", f2030, { tomb: { branches: ["辰"] }, transitions: ["muToKu"], polarity: ["做功"], force: ["undetermined"] })).toBe(true);
    expect(ok("tombOpening", f2030, { tomb: { branches: ["辰"] }, force: ["pass"] })).toBe(false);
    expect(ok("tombOpening", f2030, { tomb: { branches: ["辰"] }, force: ["fail"] })).toBe(false);
    expect(ok("tombOpening", f2030, { tomb: { branches: ["辰"] }, strict: true })).toBe(true);
    // F：时支未与午半会不增力，戌一方只有 1 → 开不了
    expect(ok("tombOpening", y2030, { tomb: { branches: ["辰"] } })).toBe(false);
    // 去掉未（时支换丁酉）：戌一方只剩日支午 → 明显弱，strict 下不计为开
    const G = chartOf(["丁卯", "甲辰", "丙午", "丁酉"], "male", { luck: [{ ganzhi: "乙巳", startYear: 2030 }], birthYear: 2020 });
    const g2030 = { chart: G, year: yearOf(G, 2030, "乙巳", "庚戌", { transition: true }) };
    // 站长 2026-12-04 定案：月支辰是外面的库，流年戌一方力量不够 → 开不了（反被对方开），缺省不计为开
    expect(ok("tombOpening", g2030, { tomb: { branches: ["辰"] }, force: ["fail"] })).toBe(false);
    expect(ok("tombOpening", g2030, { tomb: { branches: ["辰"] } })).toBe(false);
    expect(ok("tombOpening", g2030, { tomb: { branches: ["辰"] }, strict: true })).toBe(false);
    expect(ok("tombOpening", f2030, { robWealthOutside: true, via: ["clash"] })).toBe(true);
    // 站长 2026-12-04：库平时已开（已是库），再被刑只算动、不算开 → 不计为开
    expect(ok("tombOpening", y2030, { tomb: { branches: ["未"] }, transitions: ["reopen"], via: ["punish"] })).toBe(false);
  });
  it("交运判不了 → 抛判不了", () => {
    const U = chartOf(["丁卯", "甲辰", "丙午", "乙未"], "male", { luck: [{ ganzhi: "乙巳", startYear: 2030 }], birthYear: 2020 });
    (U.luck.steps[0] as unknown as { startYearUncertain: boolean }).startYearUncertain = true;
    expect(() => run("timingSignal", { chart: U, year: yearOf(U, 2031, "乙巳", "辛亥") }, { ids: ["luckTransition"] })).toThrow(BaziUndeterminedError);
  });
});

describe("relation.combineEffects：卯戌合（1.6.0，主体系，负责人确认）", () => {
  it("卯弱 → fireBoost；卯旺 → woodControlsEarth；比不出来 → 判不了", () => {
    const weak = { chart: chartOf(["癸卯", "壬戌", "丙辰", "甲午"], "male") };
    expect(ok("relation", weak, { types: ["sixCombine"], combineEffects: ["fireBoost"] })).toBe(true);
    expect(ok("relation", weak, { types: ["sixCombine"], combineEffects: ["woodControlsEarth"] })).toBe(false);
    const strong = { chart: chartOf(["甲子", "丁卯", "丙戌", "庚寅"], "male") };
    expect(ok("relation", strong, { types: ["sixCombine"], combineEffects: ["fireBoost"] })).toBe(false);
    expect(ok("relation", strong, { types: ["sixCombine"], combineEffects: ["woodControlsEarth"] })).toBe(true);
    const even = { chart: chartOf(["甲子", "丁卯", "丙辰", "戊戌"], "male") };
    // 此盘卯戌隔一柱；卯与相邻的辰只是同方两字相连——没有力量，不算「另有合」，不把卯戌合压成力弱（1.11.0 起），所以照常比力量
    expect(() => run("relation", even, { types: ["sixCombine"], combineEffects: ["fireBoost"] })).toThrow(BaziUndeterminedError);
    expect(() => run("relation", even, { types: ["sixCombine"], combineEffects: ["fireBoost"], includeIneffective: true })).toThrow(BaziUndeterminedError);
    // 不给 combineEffects 时卯戌合照常算六合（合照列，不论化）
    expect(ok("relation", even, { types: ["sixCombine"], includeIneffective: true })).toBe(true);
    // 别的六合没有 combineEffect，给了 combineEffects 就不认
    expect(ok("relation", { chart: chartOf(["甲子", "乙丑", "丙辰", "戊戌"], "male") }, { types: ["sixCombine"], combineEffects: ["fireBoost"] })).toBe(false);
  });
});
