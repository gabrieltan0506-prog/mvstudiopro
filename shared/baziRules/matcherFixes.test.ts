/**
 * 规则层修正（1.5.1）的回归测试：原局反证降级、anchor 命中口径、宫动、月级上限、公历年、取日口径、unless 先判、
 * 运行错误隔离、逐月大运一致、禄的取法选项、校验与告警。四柱与规则全部为虚构示例。
 */
import { afterEach, describe, expect, it } from "vitest";
import { getYearsContext, type YearContext } from "../bazi";
import {
  BAZI_PREDICATES, baziRuleTableWarnings, collectTimingCandidates, matchBaziRules, prepareBaziRuleTable, selectNatalChars, validateBaziRuleTable,
} from "./index";
import { chartOf, monthsOf } from "./testChart";
import { z } from "zod";
import type { BaziCond, BaziMatchResult, BaziRule, BaziRuleTable } from "./types";

let n = 0;
function rule(p: Partial<BaziRule> & Pick<BaziRule, "when">): BaziRule {
  n++;
  return {
    id: `f-${n}`, topic: "other", lineage: "supplementary", sensitivity: "none", scope: "natal",
    conclusionZh: `虚构结论${n}`, ruleZh: `虚构规则${n}`, sourceIds: [`src-${n}`], ...p,
  };
}
const table = (rules: BaziRule[]): BaziRuleTable => ({ version: "fix-1", builtAt: "2026-12-03", rules });
/** 必定判不了的条件（十二长生未显式允许） */
const UNKNOWN: BaziCond = { pred: "changsheng", args: { subject: "starLuck", stages: ["长生"] } };

// 虚构盘：男，甲日，日支辰（偏财）；大运 甲午（2026 起）、丁酉（2036 起），按公历年交运
const M = chartOf(["庚午", "戊子", "甲辰", "丙寅"], "male", { luck: [{ ganzhi: "甲午", startYear: 2026 }, { ganzhi: "丁酉", startYear: 2036 }], birthYear: 1990 });
const YEARS = getYearsContext(M, { fromYear: 2029, toYear: 2041 });
const natalWife = (p: Partial<BaziRule> = {}) => rule({ topic: "relationship", lineage: "main", when: { pred: "tenGod", args: { tenGods: ["财"], positions: ["day"], layers: ["branch"] } }, ...p });
const COMBINE_WIFE: BaziCond = { pred: "relation", args: { types: ["sixCombine"], external: "annual", a: { tenGods: ["财"], positions: ["year", "month", "day", "hour"] }, b: { positions: ["annual"] } } };
const timedOn = (natalId: string | undefined, p: Partial<BaziRule> = {}) => rule({
  topic: "timing", eventTopic: "relationship", lineage: "main", scope: "annual", when: COMBINE_WIFE,
  anchor: { ...(natalId ? { ruleId: natalId } : {}), target: { tenGods: ["财"], kind: "branch" } }, trigger: { via: ["combine"] }, ...p,
});

describe("原局反证判不了 → 降级", () => {
  it("原局命中打降级标，挂在它上面的逐年命中只记线索、不出应期", () => {
    const nat = natalWife({ counter: UNKNOWN });
    const t = timedOn(nat.id);
    const res = matchBaziRules(table([nat, t]), M, YEARS, ["relationship", "timing"]);
    const nh = res.hits.find((h) => h.ruleId === nat.id)!;
    expect(nh.downgraded).toBe(true);
    expect(nh.gradeNoteZh!.join()).toContain("反证条件无法判定");
    const th = res.hits.filter((h) => h.ruleId === t.id);
    expect(th.map((h) => h.year)).toEqual([2029, 2041]);
    expect(th.every((h) => h.grade === "clue")).toBe(true);
    expect(th[1].gradeNoteZh!.join()).toContain("已降级");
    expect(res.timingCandidates).toEqual([]);
  });
});

describe("anchor 命中口径：阶段门与应期候选一致", () => {
  it("anchor 规则主题未勾选：候选仍含 natal 层；只来自本候选自己的 anchor 时不另计", () => {
    const nat = natalWife();
    const t = timedOn(nat.id);
    const targetOnly = timedOn(undefined);
    const res = matchBaziRules(table([nat, t, targetOnly]), M, YEARS, ["timing"]);
    expect(res.hits.some((h) => h.ruleId === nat.id)).toBe(false); // 主题未勾选，不进 hits
    const c = res.timingCandidates!.find((x) => x.ruleId === t.id)!;
    expect(c.layers).toContain("natal");
    expect(c.independentLayerCount).toBe(c.layers.length - 1);
    expect(c.evidenceZh.join("|")).toContain("不另计一层");
    // 同组另一条候选（只给目标字的 anchor）：原局结构响应来自别的规则，算独立一层
    const c2 = res.timingCandidates!.find((x) => x.ruleId === targetOnly.id)!;
    expect(c2.layers).toContain("natal");
    expect(c2.independentLayerCount).toBe(c2.layers.length);
  });
  it("collectTimingCandidates 不给 natalHitIds 时退回 hits（未降级的原局命中）", () => {
    const nat = natalWife();
    const t = timedOn(nat.id);
    const res = matchBaziRules(table([nat, t]), M, YEARS, ["relationship", "timing"], { candidates: false });
    const cs = collectTimingCandidates(table([nat, t]), res, M, { years: YEARS });
    expect(cs[0].layers).toContain("natal");
    const noNatal: BaziMatchResult = { ...res, hits: res.hits.filter((h) => h.year !== null) };
    expect(collectTimingCandidates(table([nat, t]), noNatal, M, { years: YEARS })[0].layers).not.toContain("natal");
  });
  it("被 overrides 剔掉的原局命中不再作 anchor", () => {
    const sup = natalWife({ lineage: "supplementary" });
    const main = natalWife({ overrides: [sup.id] });
    const t = timedOn(sup.id);
    const res = matchBaziRules(table([sup, main, t]), M, YEARS, ["relationship", "timing"]);
    expect(res.hits.filter((h) => h.year === null).map((h) => h.ruleId)).toEqual([main.id]);
    const th = res.hits.filter((h) => h.ruleId === t.id);
    expect(th.length).toBeGreaterThan(0);
    expect(th.every((h) => h.grade === "clue" && h.gradeNoteZh!.join().includes("未命中"))).toBe(true);
    expect(res.timingCandidates).toEqual([]);
  });
});

describe("宫动只认成立的关系", () => {
  /** 2042 壬戌：流年戌冲日支辰（夫妻宫） */
  const Y = getYearsContext(M, { fromYear: 2042, toYear: 2042 })[0];
  const withStatus = (status: "holds" | "pending" | "notMet" | undefined): YearContext => ({
    ...Y,
    relations: {
      ...Y.relations,
      branches: Y.relations.branches.map((r) => (r.members.some((m) => m.position === "annual") && r.members.some((m) => m.position === "day")
        ? { ...r, conditionStatus: status } : r)),
    },
  });
  const t = rule({ topic: "timing", eventTopic: "relationship", lineage: "main", scope: "annual", when: { pred: "char", args: { chars: ["戌"], positions: ["annual"] } }, anchor: { target: { positions: ["day"], kind: "branch" } } });
  const res: BaziMatchResult = {
    tableVersion: "x", unevaluable: [],
    hits: [{ ruleId: t.id, topic: "timing", lineage: "main", sensitivity: "none", scope: "annual", year: 2042, conclusionZh: "x", ruleZh: "x", evidenceZh: [], grade: "timing" }],
  };
  const opts = { topicStars: { relationship: { male: [], female: [] } }, signalLayers: { tomb: false, luckShift: false } };
  const layersWith = (s: "holds" | "pending" | "notMet" | undefined) => collectTimingCandidates(table([t]), res, M, { ...opts, years: [withStatus(s)] })[0].layers;
  it("成立（或无条件）→ 宫动；notMet、pending → 不计", () => {
    expect(layersWith(undefined)).toContain("palace");
    expect(layersWith("holds")).toContain("palace");
    expect(layersWith("pending")).not.toContain("palace");
    expect(layersWith("notMet")).not.toContain("palace");
  });
});

describe("跨公历年的月：公历年与带年的日期", () => {
  it("子月、丑月候选带下一公历年；旧字段保留", () => {
    const nat = natalWife();
    const t = timedOn(nat.id, { trigger: { chars: ["子", "丑"] } });
    const res = matchBaziRules(table([nat, t]), M, YEARS, ["relationship", "timing"]);
    const zi = res.timingCandidates!.find((c) => c.monthNo === 11)!;
    const chou = res.timingCandidates!.find((c) => c.monthNo === 12)!;
    expect(zi.year).toBe(2041);
    expect(zi.monthGregorian).toMatchObject({ startYear: 2041, endYear: 2042 });
    expect(chou.monthGregorian).toMatchObject({ startYear: 2042, endYear: 2042 });
    expect(chou.monthGregorian!.startIso).toMatch(/^2042-01-0\d$/);
    expect(chou.monthRangeZh).toMatch(/^1\/\d+–2\/\d+$/);
    expect(chou.datesIso!.length).toBe(chou.datesZh!.length);
    expect(chou.datesIso!.every((d) => d.startsWith("2042-"))).toBe(true);
    expect(chou.datesIso!.map((d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`)).toEqual(chou.datesZh);
  });
  it("逐月命中的 month 带 startIso / endIso", () => {
    const tm = rule({ topic: "timing", scope: "month", when: { pred: "char", args: { chars: ["丑"], positions: ["monthFlow"] } } });
    const res = matchBaziRules(table([tm]), M, YEARS, ["timing"], { monthYears: [2041] });
    expect(res.hits[0].month).toMatchObject({ monthNo: 12, startIso: expect.stringMatching(/^2042-01-/), endIso: expect.stringMatching(/^2042-02-0/) });
  });
});

describe("月级「最可能」上限", () => {
  const nat = natalWife();
  const a = timedOn(nat.id, { trigger: { chars: ["寅", "卯", "辰"] } });
  const b = timedOn(nat.id, { trigger: { chars: ["巳", "午", "申"] } });
  const key = (r: BaziMatchResult) => r.timingCandidates!.map((c) => `${c.ruleId}@${c.year}.${c.monthNo ?? 0}:${c.likelihood}`).sort();
  it("每主题「最可能」月份不超过上限，结果与输入顺序无关", () => {
    const opt = { candidates: { maxMostMonthsPerTopic: 2 } };
    const r1 = matchBaziRules(table([nat, a, b]), M, YEARS, ["relationship", "timing"], opt);
    const r2 = matchBaziRules(table([b, a, nat]), M, YEARS.slice().reverse(), ["relationship", "timing"], opt);
    const mostMonths = new Set(r1.timingCandidates!.filter((c) => c.likelihood === "most" && c.monthNo).map((c) => `${c.year}.${c.monthNo}`));
    expect(r1.timingCandidates!.filter((c) => c.monthNo).length).toBeGreaterThan(2);
    expect(mostMonths.size).toBe(2);
    expect(key(r2)).toEqual(key(r1));
    expect(r1.timingCandidates!.some((c) => c.evidenceZh.some((e) => e.includes("月份上限")))).toBe(true);
  });
});

describe("取日与取月同口径", () => {
  it("arrivalKinds 只给 yuanshen：取甲月，取日取甲日（不取同字寅日）", () => {
    const nat = natalWife();
    const t = timedOn(nat.id, { trigger: { target: { positions: ["hour"], kind: "branch" }, via: ["arrive"], arrivalKinds: ["yuanshen"] } });
    const res = matchBaziRules(table([nat, t]), M, YEARS, ["relationship", "timing"]);
    const cs = res.timingCandidates!.filter((c) => c.ruleId === t.id);
    expect(cs.map((c) => c.monthGanzhi)).toEqual(["甲午"]);
    expect(cs[0].dayWhenZh).toBe("甲午月甲日");
  });
  it("trigger.tenGods 的日子单独成组，不并进 chars 那一组", () => {
    const nat = natalWife();
    const t = timedOn(nat.id, { trigger: { chars: ["甲"], tenGods: ["比肩"] } });
    const res = matchBaziRules(table([nat, t]), M, YEARS, ["relationship", "timing"]);
    for (const c of res.timingCandidates!) {
      if (!c.datesIso) continue;
      expect(new Set(c.datesIso).size).toBe(c.datesIso.length);
    }
  });
});

describe("unless 先判", () => {
  it("when 判不了而 unless 成立 → 不成立，不进 unevaluable", () => {
    const r = rule({ when: UNKNOWN, unless: { pred: "gender", args: { is: "male" } } });
    const res = matchBaziRules(table([r]), M, [], ["other"]);
    expect(res.hits).toEqual([]);
    expect(res.unevaluable).toEqual([]);
  });
  it("when 判不了而 unless 不成立 → unevaluable", () => {
    const r = rule({ when: UNKNOWN, unless: { pred: "gender", args: { is: "female" } } });
    expect(matchBaziRules(table([r]), M, [], ["other"]).unevaluable[0].reasonZh).toContain("条件无法判定");
  });
});

describe("运行错误只影响单条规则", () => {
  const preds = BAZI_PREDICATES as unknown as Record<string, unknown>;
  afterEach(() => { delete preds.testBoom; });
  it("谓词抛普通错误：该规则进 unevaluable，其他规则照常", () => {
    preds.testBoom = { name: "testBoom", descriptionZh: "测试用", argsZh: "无", schema: z.object({}), evaluate: () => { throw new Error("虚构故障"); } };
    const bad = rule({ when: { pred: "testBoom", args: {} } });
    const good = rule({ when: { pred: "gender", args: { is: "male" } } });
    const res = matchBaziRules(table([bad, good]), M, [], ["other"]);
    expect(res.hits.map((h) => h.ruleId)).toEqual([good.id]);
    expect(res.unevaluable).toEqual([{ ruleId: bad.id, reasonZh: expect.stringContaining("虚构故障") }]);
  });
  it("daxian 只把「早于出生年」当不成立；其他错误不吞，放在 not 里也不会变成立", () => {
    const early = rule({ scope: "annual", when: { not: { pred: "daxian", args: { pillars: ["year"] } } } });
    const ys = getYearsContext(M, { fromYear: 1985, toYear: 1985 });
    expect(matchBaziRules(table([early]), M, ys, ["other"]).hits.map((h) => h.year)).toEqual([1985]);
    // 自定义大限表不覆盖 40 岁：daxianOf 报错 → 进 unevaluable，not 不翻成成立
    const r = rule({ scope: "annual", when: { not: { pred: "daxian", args: { pillars: ["year"], requireTablesAgree: false } } } });
    const res = matchBaziRules(table([r]), M, getYearsContext(M, { fromYear: 2029, toYear: 2029 }), ["other"], { timing: { daxianTable: [{ pillar: "year", fromAge: 1, toAge: 20 }] } });
    expect(res.hits).toEqual([]);
    expect(res.unevaluable[0].reasonZh).toMatch(/2029 年.*daxian 运行出错/);
  });
});

describe("逐月：流年层关系与 pillarAt(luck) 同一步大运", () => {
  it("干支年 2035 的丑月（公历 2036 年 1 月）已交丁酉运：relation 与 char 都按丁酉", () => {
    const chou = monthsOf(M, 2035).find((m) => m.monthNo === 12)!;
    expect((chou.luckAfterTransition ?? chou.luck)!.ganzhi).toBe("丁酉");
    const y2035 = getYearsContext(M, { fromYear: 2035, toYear: 2035 })[0];
    expect((y2035.luckAfterTransition ?? y2035.luck)!.ganzhi).toBe("甲午");
    // 1.8.1 起分运：丁酉运刚交，前五年只看运干丁（丁克年干庚）；运支酉（辰酉合）不当令，不得命中
    const tm = rule({
      topic: "timing", scope: "month",
      when: { all: [
        { pred: "char", args: { chars: ["丑"], positions: ["monthFlow"] } },
        { pred: "char", args: { chars: ["丁"], positions: ["luck"] } },
        { pred: "relation", args: { types: ["stemControl"], external: "luck", a: { positions: ["luck"] }, b: { positions: ["year"] } } },
      ] },
    });
    const res = matchBaziRules(table([tm]), M, [y2035], ["timing"], { monthYears: [2035] });
    expect(res.hits.map((h) => [h.year, h.month!.monthNo, h.luckGanzhi])).toEqual([[2035, 12, "丁酉"]]);
    expect(res.unevaluable).toEqual([]);
    const branchRule = rule({
      topic: "timing", scope: "month",
      when: { all: [
        { pred: "char", args: { chars: ["丑"], positions: ["monthFlow"] } },
        { pred: "relation", args: { types: ["sixCombine"], external: "luck", a: { positions: ["luck"] }, b: { positions: ["day"] } } },
      ] },
    });
    expect(matchBaziRules(table([branchRule]), M, [y2035], ["timing"], { monthYears: [2035] }).hits).toEqual([]);
  });
});

describe("禄的取法选项", () => {
  it("luMode standard 时 dayLu 选择器不把刃当禄", () => {
    const C = chartOf(["甲子", "丙寅", "丁巳", "庚子"]); // 丁禄午不在原局，course 档以刃巳作半禄
    expect(selectNatalChars(C, { role: "dayLu" }).map((c) => c.char)).toEqual(["巳"]);
    expect(selectNatalChars(C, { role: "dayLu" }, { luMode: "standard" })).toEqual([]);
    const r = rule({ scope: "annual", when: { pred: "arrive", args: { by: ["annual"], target: { role: "dayLu" } } } });
    const C2 = chartOf(["甲子", "丙寅", "丁巳", "庚子"], "male", { luck: [{ ganzhi: "甲辰", startYear: 2020 }], birthYear: 1990 });
    const Cy = getYearsContext(C2, { fromYear: 2025, toYear: 2025 }); // 乙巳年：流年巳与日支巳同字
    expect(matchBaziRules(table([r]), C2, Cy, ["other"]).hits).toHaveLength(1);
    expect(matchBaziRules(table([r]), C2, Cy, ["other"], { timing: { luMode: "standard" } }).hits).toEqual([]);
  });
});

describe("阶段门：条件待判的关系不算引动；天干相克不算", () => {
  it("大运干只克 anchor 目标干 → clue", () => {
    // 虚构盘：日干甲；大运辛酉起于 2030（辛克甲，无合无冲；酉不藏甲、非甲之禄）；目标只取日干
    const G = chartOf(["壬子", "壬子", "甲子", "壬子"], "male", { luck: [{ ganzhi: "辛酉", startYear: 2030 }], birthYear: 1990 });
    const ys = getYearsContext(G, { fromYear: 2031, toYear: 2031 });
    const t = rule({ topic: "timing", scope: "annual", when: { pred: "tenGod", args: { tenGods: ["日主", "比劫", "食伤", "财", "官杀", "印"], positions: ["annual"], layers: ["stem"] } }, anchor: { target: { positions: ["day"], kind: "stem" } } });
    const h = matchBaziRules(table([t]), G, ys, ["timing"]).hits[0];
    expect(h.grade).toBe("clue");
    expect(h.gradeNoteZh!.join()).toContain("无到位、无明确关系");
  });
});

describe("校验与告警", () => {
  it("counter / unless 也做作用层检查；空 trigger 不过", () => {
    const natalCounter = rule({ when: { pred: "gender", args: { is: "male" } }, counter: { pred: "char", args: { chars: ["子"], positions: ["annual"] } } });
    const annualUnlessMonth = rule({ scope: "annual", when: COMBINE_WIFE, unless: { pred: "char", args: { chars: ["子"], positions: ["monthFlow"] } } });
    const emptyTrig = rule({ scope: "annual", when: COMBINE_WIFE, anchor: { ruleId: natalCounter.id }, trigger: {} });
    const issues = validateBaziRuleTable(table([natalCounter, annualUnlessMonth, emptyTrig]));
    const txt = (id: string) => issues.filter((i) => i.ruleId === id).map((i) => i.issuesZh.join("|")).join("");
    expect(txt(natalCounter.id)).toContain("counter 引用了大运");
    expect(txt(annualUnlessMonth.id)).toContain("unless 引用了流月");
    expect(txt(emptyTrig.id)).toContain("trigger 无从触发");
  });
  it("告警：clashCandidate、anchor 只有 ruleId；告警不影响匹配", () => {
    const nat = natalWife();
    const cand = rule({ scope: "annual", when: { pred: "tombState", args: { states: ["opened", "clashCandidate"], layer: "annual" } } });
    const idOnly = rule({ scope: "annual", when: COMBINE_WIFE, anchor: { ruleId: nat.id } });
    const tb = table([nat, cand, idOnly]);
    expect(validateBaziRuleTable(tb)).toEqual([]);
    const w = baziRuleTableWarnings(tb);
    expect(w.map((x) => x.ruleId)).toEqual([cand.id, idOnly.id]);
    expect(w[0].warningsZh[0]).toContain("clashCandidate");
    expect(w[1].warningsZh[0]).toContain("到不了应期");
    expect(prepareBaziRuleTable(tb)).toEqual(w);
  });
  it("yearBoundary 只支持 lichun", () => {
    const r = rule({ when: { pred: "gender", args: { is: "male" } } });
    expect(() => matchBaziRules(table([r]), M, [], ["other"], { timing: { yearBoundary: "dongzhi" } })).toThrow(/yearBoundary/);
    expect(matchBaziRules(table([r]), M, [], ["other"], { timing: { yearBoundary: "lichun" } }).hits).toHaveLength(1);
  });
});

describe("墓库：按引擎的墓 / 库二分过滤", () => {
  it("tombState kinds / strengthPending", () => {
    // 2042 壬戌：流年戌冲开日支辰库（冲刑开库待比力量）
    const ys = getYearsContext(M, { fromYear: 2042, toYear: 2042 });
    const mk = (args: Record<string, unknown>) => rule({ scope: "annual", when: { pred: "tombState", args: { states: ["opened"], layer: "annual", tomb: { positions: ["day"] }, ...args } } });
    const ku = mk({ kinds: ["ku"] });
    const mu = mk({ kinds: ["mu"] });
    const sp = mk({ strengthPending: true });
    const res = matchBaziRules(table([ku, mu, sp]), M, ys, ["other"]);
    expect(res.hits.map((h) => h.ruleId)).toEqual([ku.id, sp.id]);
  });
});

describe("规则级年龄把关 ageRange（周岁近似 = 年份 − 出生年）", () => {
  // M 出生年 1990：2029 年 39 岁，2041 年 51 岁
  it("流年层命中按当年年龄过滤；不给 ageRange 行为不变", () => {
    const nat = natalWife();
    const plain = timedOn(nat.id);
    const young = timedOn(nat.id, { ageRange: { max: 45 } });
    const old = timedOn(nat.id, { ageRange: { min: 45 } });
    const edge = timedOn(nat.id, { ageRange: { min: 39, max: 39 } });
    const res = matchBaziRules(table([nat, plain, young, old, edge]), M, YEARS, ["relationship", "timing"]);
    const yearsOf = (id: string) => res.hits.filter((h) => h.ruleId === id).map((h) => h.year);
    expect(yearsOf(plain.id)).toEqual([2029, 2041]);
    expect(yearsOf(young.id)).toEqual([2029]);
    expect(yearsOf(old.id)).toEqual([2041]);
    expect(yearsOf(edge.id)).toEqual([2029]);
    // 被年龄挡掉的年也不进应期候选
    // 被年龄挡掉的年也不进应期候选（本盘 2029 只到线索级，2041 才出候选）
    const cy = (id: string) => res.timingCandidates!.filter((c) => c.ruleId === id).map((c) => c.year);
    expect(cy(plain.id)).toEqual([2041]);
    expect(cy(old.id)).toEqual([2041]);
    expect(cy(young.id)).toEqual([]);
  });
  it("原局层不过滤；流月层按该月所属干支年的年龄过滤", () => {
    const nat = natalWife({ ageRange: { max: 1 } });
    const res = matchBaziRules(table([nat]), M, YEARS, ["relationship"]);
    expect(res.hits.some((h) => h.ruleId === nat.id && h.year === null)).toBe(true);
    const mk = (ageRange?: BaziRule["ageRange"]) => rule({ topic: "timing", scope: "month", ...(ageRange ? { ageRange } : {}), when: { pred: "char", args: { chars: ["丑"], positions: ["monthFlow"] } } });
    const a = mk(), b = mk({ max: 45 }), c = mk({ min: 45 });
    const rm = matchBaziRules(table([a, b, c]), M, YEARS, ["timing"], { monthYears: [2029, 2041] });
    const ys = (id: string) => rm.hits.filter((h) => h.ruleId === id).map((h) => h.year);
    expect(ys(a.id)).toEqual([2029, 2041]);
    expect(ys(b.id)).toEqual([2029]);
    expect(ys(c.id)).toEqual([2041]);
  });
  it("validateBaziRuleTable 校验 ageRange；没有该字段的旧表无新增问题", () => {
    const ok = timedOn(undefined, { ageRange: { min: 18, max: 60 } });
    const bad = [
      timedOn(undefined, { ageRange: {} }),
      timedOn(undefined, { ageRange: { min: 60, max: 18 } }),
      timedOn(undefined, { ageRange: { min: -1 } }),
      timedOn(undefined, { ageRange: { max: 1.5 } }),
      timedOn(undefined, { ageRange: { min: 1, upto: 3 } as unknown as BaziRule["ageRange"] }),
      timedOn(undefined, { ageRange: "18-60" as unknown as BaziRule["ageRange"] }),
    ];
    const issues = validateBaziRuleTable(table([ok, ...bad]));
    expect(issues.find((x) => x.ruleId === ok.id)).toBeUndefined();
    for (const b of bad) expect(issues.find((x) => x.ruleId === b.id)?.issuesZh.join()).toContain("ageRange");
    expect(validateBaziRuleTable(table([timedOn(undefined)]))).toEqual([]);
  });
});
