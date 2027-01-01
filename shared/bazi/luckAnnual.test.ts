/**
 * 引擎 1.8.0（站长 2026-12-04 定案）：运岁之间不互相作用、拱放宽、开库分位置、暗桃花。夹具全部为自编四柱（虚构）。
 */
import { describe, expect, it } from "vitest";
import {
  buildBaziChart, detectBranchRelations, detectExtrasWithExternal, detectHiddenStemCombines, detectRelationsWithExternal, detectStemRelations,
  detectTimingSignals, detectTombOpenings, detectTombStates, getYearsContext, tombStatesOf,
  type BranchRelation, type PositionedPillar,
} from "./index";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as never, branch: gz[1] as never });
const natal = (y: string, m: string, d: string, h: string) => [P("year", y), P("month", m), P("day", d), P("hour", h)];
const has = (rs: BranchRelation[], type: string, chars: string) => rs.find((r) => r.type === type && r.members.map((m) => m.char).join("") === chars);

describe("大运与流年之间干支不互相作用", () => {
  const n = natal("丁卯", "丁卯", "丁卯", "丁卯");
  it("运岁两两冲合标不生效、注明原因；与原局的作用不变", () => {
    const rs = detectRelationsWithExternal(n, [P("luck", "甲子"), P("annual", "庚午")]);
    const clash = rs.branches.find((r) => r.type === "sixClash" && r.members.some((m) => m.position === "luck") && r.members.some((m) => m.position === "annual"))!;
    expect([clash.effective, clash.ineffectiveReason]).toEqual([false, "luckAnnual"]);
    expect(clash.ineffectiveNote).toContain("不互相作用");
    const sc = rs.stems.find((r) => r.type === "stemClash")!;
    expect([sc.effective, sc.ineffectiveReason]).toEqual([false, "luckAnnual"]);
    const ctl = rs.stems.filter((r) => r.type === "stemControl" && r.members.some((m) => m.position === "luck") && r.members.some((m) => m.position === "annual"));
    expect(ctl.every((r) => r.effective === false)).toBe(true);
    // 流年午与原局卯：破，照常生效
    const po = rs.branches.find((r) => r.type === "destruction" && r.members.some((m) => m.position === "annual"))!;
    expect(po.effective).toBe(true);
    expect(po.ineffectiveReason).toBeUndefined();
    // 大运子与原局卯：穿，照常列出，不受运岁规则影响
    expect(rs.branches.find((r) => r.type === "harm" && r.members.some((m) => m.position === "luck"))!.effective).toBe(true);
  });
  it("luckAnnualInteraction = true 为旧行为", () => {
    const rs = detectRelationsWithExternal(n, [P("luck", "甲子"), P("annual", "庚午")], { luckAnnualInteraction: true });
    expect(rs.branches.find((r) => r.type === "sixClash")!.effective).toBe(true);
    expect(rs.stems.find((r) => r.type === "stemClash")!.effective).toBe(true);
  });
  it("大运与流月之间同样不作用；流年与流月之间照常", () => {
    const ctx = [P("year", "丁卯"), P("month", "丁卯"), P("day", "丁卯"), P("hour", "丁卯"), P("luck", "甲子"), P("annual", "甲子")];
    const rs = detectRelationsWithExternal(ctx, [P("monthFlow", "庚午")]);
    const clashes = rs.branches.filter((r) => r.type === "sixClash");
    expect(clashes.find((r) => r.members.some((m) => m.position === "luck"))!.effective).toBe(false);
    expect(clashes.find((r) => r.members.some((m) => m.position === "annual"))!.effective).toBe(true);
  });
  it("运岁之间的六合不按合化论（不标 actsAsElement）", () => {
    const rs = detectBranchRelations(n.concat([P("luck", "甲子"), P("annual", "乙丑")]));
    const r = has(rs, "sixCombine", "子丑")!;
    expect([r.effective, r.actsAsElement]).toEqual([false, undefined]);
  });
  it("边界：拱照算（大运申 + 流年辰 拱子）；三合成局照算（大运申 + 流年子 + 原局辰），只是运岁两字的半合不算", () => {
    const arch = detectBranchRelations(n.concat([P("luck", "庚申"), P("annual", "甲辰")]));
    const a = has(arch, "archCombine", "申辰")!;
    expect([a.conditionStatus, a.effective, a.ineffectiveReason]).toEqual(["holds", true, undefined]);
    const tri = detectBranchRelations(natal("丁卯", "丁卯", "甲辰", "丁卯").concat([P("luck", "庚申"), P("annual", "壬子")]));
    expect(has(tri, "tripleCombine", "申子辰")!.effective).toBe(true);
    // 中神子是流年来的，不在原局月支、时支：照列三合，合而不化（1.11.0 起按主体系取法）
    expect(has(tri, "tripleCombine", "申子辰")!.actsAsElement).toBeUndefined();
    const half = has(tri, "halfCombine", "申子")!;
    expect([half.effective, half.ineffectiveReason]).toEqual([false, "luckAnnual"]);
    // 原局辰 + 流年子（旺墓半合）照常
    expect(has(tri, "halfCombine", "辰子")!.effective).toBe(true);
  });
  it("detectStemRelations 单独调用同口径", () => {
    const rs = detectStemRelations([P("luck", "甲子"), P("annual", "己丑")]);
    expect(rs.find((r) => r.type === "stemCombine")!.effective).toBe(false);
  });
});

describe("补充结构：大运自合不看，运岁之间暗合 / 反吟不作用", () => {
  const n = natal("丁卯", "丁卯", "丁卯", "丁卯");
  it("大运自合仅留无效审计项，流年不列自合", () => {
    const ex = detectExtrasWithExternal(n, [P("luck", "壬午"), P("annual", "戊子")]);
    const luck = ex.selfCombines.find((s) => s.position === "luck")!;
    expect([luck.effective, luck.ineffectiveReason]).toEqual([false, "luckSelfCombine"]);
    expect(ex.selfCombines.some((s) => s.position === "annual")).toBe(false);
    const old = detectExtrasWithExternal(n, [P("luck", "壬午"), P("annual", "戊子")], { luckAnnualInteraction: true });
    expect(old.selfCombines.find((s) => s.position === "luck")!.effective).toBeUndefined();
  });
  it("逐月逐日不取自合暗合，运年对原局的暗合仍保留", () => {
    const chart = natal("甲午", "辛巳", "丁卯", "甲寅");
    for (const pos of ["monthFlow", "daily"]) {
      const facts = detectExtrasWithExternal(chart, [P(pos, "戊子")]);
      expect(facts.selfCombines).toEqual([]);
      expect(facts.hiddenCombines).toEqual([]);
    }
    for (const pos of ["annual", "luck"]) {
      expect(detectExtrasWithExternal(chart, [P(pos, "戊子")]).hiddenCombines).toHaveLength(1);
    }
  });
  it("暗合（午亥）、反吟（甲子 / 庚午）在运岁之间不作用；伏吟照列", () => {
    const ex = detectExtrasWithExternal(n, [P("luck", "甲午"), P("annual", "辛亥")], { hiddenCombineMode: "course" });
    expect(ex.hiddenCombines.find((h) => h.members.some((m) => m.position === "luck"))!.effective).toBe(false);
    const fy = detectExtrasWithExternal(n, [P("luck", "甲子"), P("annual", "庚午")]);
    expect(fy.fanyin.filter((f) => f.members.some((m) => m.position === "luck")).every((f) => f.effective === false)).toBe(true);
    const fu = detectExtrasWithExternal(n, [P("luck", "甲子"), P("annual", "甲子")]);
    expect(fu.fuyin.find((f) => f.scope === "pillar")!.effective).toBeUndefined();
  });
});

describe("墓库：运岁之间的冲刑合不生效", () => {
  it("大运辰被流年戌冲：cause 照列，不生效；原局库被流年冲照常", () => {
    const pillars = natal("丁卯", "丁卯", "丁卯", "丁卯").concat([P("luck", "甲辰"), P("annual", "庚戌")]);
    const t = tombStatesOf(pillars).find((x) => x.position === "luck")!;
    const c = t.causes.find((x) => x.relation === "sixClash")!;
    expect([c.effective, c.ineffectiveReason]).toEqual([false, "luckAnnual"]);
    const old = tombStatesOf(pillars, { luckAnnualInteraction: true }).find((x) => x.position === "luck")!;
    expect(old.causes.find((x) => x.relation === "sixClash")!.effective).toBe(true);
  });
});

describe("开库分位置（byPosition）", () => {
  it("外面（月支）的辰被流年戌冲、戌一方力量不够：开不了、反被对方开，不出开库信号；downgrade 档照旧降权开", () => {
    const F2 = [P("year", "丁卯"), P("month", "甲辰"), P("day", "丙午"), P("hour", "丁酉"), P("annual", "庚戌")];
    const o = detectTombOpenings(F2).find((x) => x.tomb.branch === "辰")!;
    expect(o).toMatchObject({ side: "outside", counted: false, blocked: "forceFail", reverseOpened: true });
    expect(o.force!.result).toBe("fail");
    expect(o.evidenceZh).toContain("反被");
    // 墓库快照：月支辰仍是墓（没开）
    const snaps = detectTombStates(F2);
    expect(snaps[snaps.length - 1].tombs.find((t) => t.position === "month")!.kind).toBe("mu");
    const sig = detectTimingSignals({ natal: F2.slice(0, 4), annual: F2[4], dayMaster: "丙" });
    expect(sig.some((s) => s.id === "tombOpen" && s.targets[0].position === "month")).toBe(false);
    const old = detectTombOpenings(F2, { openRequiresForce: "downgrade" }).find((x) => x.tomb.branch === "辰")!;
    expect(old).toMatchObject({ counted: true, downgraded: true });
  });
  it("外面的库力量比不出来：照开、降权", () => {
    // 时支用午（火 48）：戌一方 49 对 辰 50。原夹具时支未与午只是半会，三会不增力后不再计入戌一方（站长 2026-12-06）
    const F = [P("year", "丁卯"), P("month", "甲辰"), P("day", "丙午"), P("hour", "甲午"), P("annual", "庚戌")];
    const o = detectTombOpenings(F).find((x) => x.tomb.branch === "辰")!;
    expect(o).toMatchObject({ side: "outside", counted: true, downgraded: true });
    expect(o.force!.result).toBe("undetermined");
  });
  it("家里（时支）的未被流年丑冲：力量不占优也照开、不降权", () => {
    const F = [P("year", "丁卯"), P("month", "甲辰"), P("day", "丙午"), P("hour", "乙未"), P("annual", "癸丑")];
    const o = detectTombOpenings(F).find((x) => x.tomb.branch === "未" && x.via === "clash")!;
    expect(o).toMatchObject({ side: "inside", counted: true, downgraded: false });
    expect(o.force!.result).toBe("fail");
    expect(o.evidenceZh).toContain("家里的库不看力量");
  });
  it("原局已成该库五行的三合全局：岁运冲也开不了（家里的库也一样）", () => {
    const N = natal("庚申", "壬子", "甲辰", "丙寅");
    const o = detectTombOpenings(N.concat([P("annual", "甲戌")])).find((x) => x.tomb.branch === "辰" && x.via === "clash")!;
    expect(o).toMatchObject({ side: "inside", counted: false, blocked: "tripleLocked" });
    expect(o.evidenceZh).toContain("三合全局");
    // downgrade 档不拦
    expect(detectTombOpenings(N.concat([P("annual", "甲戌")]), { openRequiresForce: "downgrade" }).find((x) => x.tomb.branch === "辰" && x.via === "clash")!.counted).toBe(true);
  });
  it("原局内部的刑冲不受位置口径影响", () => {
    const t = tombStatesOf(natal("丁卯", "甲辰", "丙午", "庚戌")).find((x) => x.position === "month")!;
    expect(t.causes.find((c) => c.relation === "sixClash")).toMatchObject({ effect: "open", effective: true });
  });
});

describe("暗桃花（禄或夫妻宫的本气藏干合流年天干）", () => {
  it("日支午（丙之禄、夫妻宫）藏丁合流年壬；年支卯藏乙合流年庚不取（非禄非夫妻宫）", () => {
    const n = natal("丁卯", "甲辰", "丙午", "乙未");
    const hs = detectHiddenStemCombines(n, P("annual", "壬子"), ["巳", "午"]);
    expect(hs).toHaveLength(1);
    expect(hs[0]).toMatchObject({ type: "hiddenStemCombine", branchPosition: "day", branch: "午", hiddenStem: "丁", flowStem: "壬", isLu: true, isSpousePalace: true, side: "inside", element: "木" });
    expect(detectHiddenStemCombines(n, P("annual", "庚子"), ["巳", "午"])).toEqual([]);
  });
  it("禄在外面（月支巳藏丙见流年辛）：isLu、外面；只认本气", () => {
    const n = natal("丁卯", "乙巳", "丙子", "乙未");
    const hs = detectHiddenStemCombines(n, P("annual", "辛丑"), ["巳", "午"]);
    expect(hs.map((h) => [h.branchPosition, h.hiddenStem, h.isLu, h.isSpousePalace, h.side])).toEqual([["month", "丙", true, false, "outside"]]);
    // 巳中余气戊、中气庚不取：流年癸（合戊）不算
    expect(detectHiddenStemCombines(n, P("annual", "癸丑"), ["巳", "午"])).toEqual([]);
  });
});

describe("盘与流年上下文（1.8.0）", () => {
  const c = buildBaziChart({ year: 1990, month: 5, day: 15, hour: 10, minute: 30, gender: "male" });
  it("input.structure 记下新缺省", () => {
    expect(c.input.structure).toMatchObject({ archMode: "anyTwo", luckAnnualInteraction: false });
    expect(c.input.structure!.tomb).toMatchObject({ openRequiresForce: "byPosition", luckAnnualInteraction: false, archMode: "anyTwo" });
  });
  it("流年上下文里运岁之间的关系都标不生效", () => {
    for (const y of getYearsContext(c, { fromYear: 2000, toYear: 2060 })) {
      const all = (y.relations.stems as Array<{ members: Array<{ position: string }>; effective?: boolean; type: string }>).concat(y.relations.branches);
      for (const r of all) {
        const ps = r.members.map((m) => m.position);
        if (r.members.length === 2 && ps.indexOf("luck") >= 0 && ps.indexOf("annual") >= 0 && r.type !== "archCombine") expect(r.effective).toBe(false);
      }
      for (const s of y.selfCombines) if (s.position === "luck") expect(s.effective).toBe(false);
    }
  });
});
