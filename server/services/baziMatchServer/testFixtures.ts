/**
 * 合婚服务端测试夹具：虚构的两张盘与虚构资料档（不是任何真人命盘，文字为占位，不是资料档原文）。
 */
import type { BaziDeepMatchFacts, BaziFreeMatchResult, BaziMatchDeepInput, BaziMatchFreeInput, BaziMatchRulesData } from "../../../shared/baziMatch";

export const FAKE_PERSON_A = { gender: "male" as const, birth: { year: 1995, month: 3, day: 14, hour: 9, minute: 30 }, bornInMainlandChina: true };
export const FAKE_PERSON_B = { gender: "female" as const, birth: { year: 1996, month: 8, day: 21, hour: 16, minute: 0 }, bornInMainlandChina: true };

export function freeInput(requestId: string, over: Partial<BaziMatchFreeInput> = {}): BaziMatchFreeInput {
  return { requestId, a: FAKE_PERSON_A, b: FAKE_PERSON_B, ...over };
}
export function deepInput(requestId: string, relationship: "dating" | "married" = "dating"): BaziMatchDeepInput {
  return { requestId, a: FAKE_PERSON_A, b: FAKE_PERSON_B, relationship, startYear: 2027 };
}

const pillarsA = { year: "甲子", month: "丙寅", day: "戊辰", hour: "庚申", dayMaster: "戊" as const, gender: "male" as const };
const pillarsB = { year: "乙丑", month: "丁卯", day: "己巳", hour: "辛未", dayMaster: "己" as const, gender: "female" as const };

export const FAKE_FREE_RESULT: BaziFreeMatchResult = {
  kind: "free",
  charts: { a: pillarsA, b: pillarsB },
  items: [
    { method: "yearBranch", labelZh: "属相", verdict: "合", relation: "六合", basis: "common", aZh: "子", bZh: "丑", reasonZh: "子丑六合，属相相合" },
    { method: "dayStem", labelZh: "日主", verdict: "平", relation: "比和", basis: "common", aZh: "戊", bZh: "己", reasonZh: "戊己同属土" },
    { method: "dayBranch", labelZh: "夫妻宫", verdict: "平", relation: "相生", basis: "literal", aZh: "辰", bZh: "巳", reasonZh: "辰巳无冲合" },
    { method: "sameXun", labelZh: "同旬", verdict: "平", relation: "不同旬", basis: "common", aZh: "戊辰", bZh: "己巳", reasonZh: "两人日柱同在一旬" },
  ],
  disclaimerKey: "freeDisclaimer",
  disclaimerZh: "这一档只看表面，不分析三观、个性和两人的缘分",
};

function chart(side: "a" | "b", pillars: typeof pillarsA | typeof pillarsB): BaziDeepMatchFacts["charts"]["a"] {
  return {
    side,
    pillars,
    structure: { natal: { groups: [] }, relationsZh: side === "a" ? ["年支与时支子申半合"] : ["月支与日支无合冲"], spousePalace: { branch: side === "a" ? "辰" : "巳", tenGod: "比肩" }, spouseStars: [{ tenGod: side === "a" ? "正财" : "正官", positionZh: "时干", hidden: false }] },
    presence: [{ element: "土", state: "透", whereZh: ["日干"] }],
    likes: { elements: ["金"], reasons: [{ element: "金", basis: "gainTool", char: "庚", positionZh: "时干", gains: "wealth" }] },
    strong: { elements: ["土"], weights: { 木: 1, 火: 1, 土: 3, 金: 1, 水: 1 } },
    tenGods: {
      dayBranch: { tenGod: "比肩", source: "dayBranch", positionZh: "日支" },
      revealed: [{ tenGod: "食神", source: "revealed", positionZh: "时干" }],
      heaviest: [{ tenGod: "比肩", source: "heaviest", positionZh: "日支" }],
      list: ["比肩", "食神"],
    },
    spouseClash: null,
  };
}

export function fakeFacts(relationship: "dating" | "married" = "dating"): BaziDeepMatchFacts {
  return {
    kind: "deep",
    relationship,
    startYear: 2027,
    engineVersion: "test-engine-1",
    rulesVersion: "test-rules-1",
    charts: { a: chart("a", pillarsA), b: chart("b", pillarsB) },
    aura: [
      { rule: "useGod", grade: "top", holds: true, sharedElements: ["金"], hintKey: "useGod.top" },
      { rule: "complement", grade: "effort", holds: false, hintKey: "complement.effort" },
      { rule: "hardMatch", grade: null, holds: false, hintKey: "hardMatch.none" },
    ],
    contrast: { complementKeys: ["比肩|食神"], clashKeys: [] },
    timing: relationship === "dating"
      ? { mode: "dating", aYears: [2028, 2031], bYears: [2029], synced: [{ aYear: 2028, bYear: 2029 }], aOnly: [2031], bOnly: [] }
      : { mode: "married", watchYears: [{ year: 2029, sides: ["a"] }, { year: 2032, sides: ["a", "b"] }] },
    folk: { noteKey: "folkAppendixNote", items: FAKE_FREE_RESULT.items },
  };
}

export const FAKE_RULES: BaziMatchRulesData = {
  version: "test-rules-1",
  tenGods: {
    比肩: { personality: "占位：性格栏", spending: "占位：花钱栏", expression: "占位：表达栏" },
    // 资料档可只给部分十神；给了的十神也可留空某栏（如花钱方式），成文时跳过
    正官: { personality: "占位：性格栏三", spending: "" },
    七杀: { spending: "" },
    食神: { personality: "占位：性格栏二" },
  },
  aura: {
    "useGod.top": "占位：两人喜的五行一致",
    "useGod.effort": "占位：喜的不一致",
    "complement.top": "占位：互补成立",
    "complement.effort": "占位：互补不成立",
    "hardMatch.both": "占位：双方都带",
    "hardMatch.none": "占位：都不带",
  },
  contrast: { complement: { "比肩|食神": "占位：互补对照" }, clash: {} },
  timing: { synced: "占位：同步", oneSided: "占位：一方到", noneInHorizon: "占位：十年内没有", marriedWatch: "占位：留心年份" },
};

/** 合规的模型输出（单一结论版式；fakeFacts 三条里有一条不到上等，总等级为需要努力经营） */
export function goodOutput(relationship: "dating" | "married" = "dating") {
  return {
    conclusionZh: relationship === "dating"
      ? "两人合得来，底子好。两人需要的都是金，想法容易往一处使。要两人一起用心的地方在旺弱没有对上，得多商量。所以这一段的结论是需要努力经营：合适的地方多，要注意的几处是可以练出来的。适合定下来的年份在 2028 年和 2029 年，之前当磨合期，不急于早定。"
      : "两人合得来，底子好。两人需要的都是金，想法容易往一处使。要两人一起用心的地方在旺弱没有对上，得多商量。所以这一段的结论是需要努力经营：合适的地方多，要注意的几处是可以练出来的。2029 年和 2032 年要多留心。",
    fits: [
      { headZh: "需要的是同一样", textZh: "两人需要的都是金，想法容易往一处使。" },
      { headZh: "脾气接得住", textZh: "一个稳当，一个爱琢磨，脾气上互相能接住。" },
    ],
    complements: [{ headZh: "一个扛事一个想办法", textZh: "一个能扛事，一个会想办法，搭起来能把日子过顺。" }],
    cautions: [
      { headZh: "钱：一个计划一个随性", textZh: "花钱上一个计划着来，一个看心情。", doZh: "家里的钱定个大致的规矩，大笔开销两人一起定。" },
      { headZh: "都爱拿主意", textZh: "两人都爱拿主意，大事上容易各执一词。", doZh: "有分歧先说自己的想法，再听对方的。" },
    ],
    timingZh: relationship === "dating"
      ? "2028 年和 2029 年两边的信号挨得近，可以把定下来的事放在这两年商量。2031 年只有一方到，不要急。"
      : "2029 年和 2032 年要多留心，这两年遇事先坐下来说清楚，钱上的大事一起拿主意。",
  };
}
