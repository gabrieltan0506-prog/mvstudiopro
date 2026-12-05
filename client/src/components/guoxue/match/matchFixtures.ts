/**
 * 合婚前台测试夹具：虚构生日与虚构盘面（不是任何真人的资料），只供单测渲染用。
 */
import type { BaziDeepMatchFacts, BaziFolkItem, BaziFreeMatchResult, BaziMatchChartFacts, BaziMatchRelationship } from "@shared/baziMatch";
import { BAZI_MATCH_TEXT_ZH } from "@shared/baziMatch";
import type { BaziDeepMatchReport } from "./matchApi";
import { emptyMatchPerson, initialMatchForm, type MatchFormState, type MatchPersonForm } from "./matchForm";

export function fakePerson(over: Partial<MatchPersonForm> = {}): MatchPersonForm {
  return { ...emptyMatchPerson(), gender: "male", year: 1993, month: 3, day: 14, hour: 8, minute: 20, ...over };
}

export function fakeMatchForm(over: Partial<MatchFormState> = {}): MatchFormState {
  return {
    ...initialMatchForm(),
    a: fakePerson({ name: "阿明" }),
    b: fakePerson({ gender: "female", year: 1995, month: 11, day: 2, hour: 21, minute: 5, name: "小禾" }),
    ...over,
  };
}

export const FAKE_FOLK_ITEMS: BaziFolkItem[] = [
  { method: "yearBranch", labelZh: "属相", verdict: "合", relation: "六合", basis: "common", aZh: "酉", bZh: "辰", reasonZh: "属相六合，民间说法里算相合。" },
  { method: "dayStem", labelZh: "日主", verdict: "平", relation: "比和", basis: "common", aZh: "甲", bZh: "甲", reasonZh: "日主同为甲木，民间说法里算平。" },
  { method: "dayBranch", labelZh: "夫妻宫", verdict: "不和", relation: "六冲", basis: "common", aZh: "子", bZh: "午", reasonZh: "夫妻宫子午相冲，民间说法里算不和。" },
  { method: "sameXun", labelZh: "同旬", verdict: "平", relation: "不同旬", basis: "common", aZh: "甲子", bZh: "甲午", reasonZh: "日柱不在同一旬，民间说法里算平。" },
];

export function fakeFreeResult(): BaziFreeMatchResult {
  return {
    kind: "free",
    charts: {
      a: { year: "癸酉", month: "乙卯", day: "甲子", hour: "戊辰", dayMaster: "甲", gender: "male", name: "阿明" },
      b: { year: "乙亥", month: "丁亥", day: "甲午", hour: "乙亥", dayMaster: "甲", gender: "female", name: "小禾" },
    },
    // 故意打乱顺序，渲染时应按契约顺序排
    items: [FAKE_FOLK_ITEMS[2], FAKE_FOLK_ITEMS[0], FAKE_FOLK_ITEMS[3], FAKE_FOLK_ITEMS[1]],
    disclaimerKey: "freeDisclaimer",
    disclaimerZh: BAZI_MATCH_TEXT_ZH.freeDisclaimer,
  };
}

const weights = { 木: 2, 火: 1, 土: 1, 金: 0, 水: 2 };

function fakeChart(side: "a" | "b"): BaziMatchChartFacts {
  const male = side === "a";
  return {
    side,
    pillars: male
      ? { year: "癸酉", month: "乙卯", day: "甲子", hour: "戊辰", dayMaster: "甲", gender: "male", name: "阿明" }
      : { year: "乙亥", month: "丁亥", day: "甲午", hour: "乙亥", dayMaster: "甲", gender: "female", name: "小禾" },
    structure: {
      relationsZh: ["日支与时支半合"],
      spousePalace: male ? { branch: "子", tenGod: "正印" } : { branch: "午", tenGod: "伤官" },
      spouseStars: [{ tenGod: male ? "偏财" : "正官", positionZh: "时干" }],
    },
    presence: [{ element: "木", state: "透", whereZh: ["日干"] }],
    likes: { elements: ["火"], reasons: [{ element: "火", basis: "gainTool", char: "丁", positionZh: "月干", gains: "wealth" }] },
    strong: { elements: ["木"], weights },
    tenGods: {
      dayBranch: { tenGod: male ? "正印" : "伤官", source: "dayBranch", positionZh: "日支" },
      revealed: [{ tenGod: "劫财", source: "revealed", positionZh: "月干" }],
      heaviest: [{ tenGod: "比肩", source: "heaviest", positionZh: "全局" }],
      list: male ? ["正印", "劫财", "比肩"] : ["伤官", "劫财", "比肩"],
    },
    spouseClash: null,
  };
}

export function fakeDeepReport(relationship: BaziMatchRelationship): BaziDeepMatchReport {
  const facts: BaziDeepMatchFacts = {
    kind: "deep",
    relationship,
    startYear: 2027,
    engineVersion: "test",
    rulesVersion: "test",
    charts: { a: fakeChart("a"), b: fakeChart("b") },
    aura: [
      { rule: "useGod", grade: "top", holds: true, sharedElements: ["火"], hintKey: "useGod.top" },
      { rule: "complement", grade: "effort", holds: false, aStrongFeedsB: [], bStrongFeedsA: [], hintKey: "complement.effort" },
      { rule: "hardMatch", grade: "effort", holds: false, hintKey: "hardMatch.none" },
    ],
    contrast: { complementKeys: ["正印|伤官"], clashKeys: [] },
    timing:
      relationship === "married"
        ? { mode: "married", watchYears: [{ year: 2030, sides: ["b"] }, { year: 2028, sides: ["a", "b"] }] }
        : { mode: "dating", aYears: [2028, 2031], bYears: [2029], synced: [{ aYear: 2028, bYear: 2029 }], aOnly: [2031], bOnly: [] },
    folk: { noteKey: "folkAppendixNote", items: FAKE_FOLK_ITEMS },
  };
  return {
    facts,
    text: {
      aura: { useGod: "两人喜的都是火，往一处使劲。", complement: "旺弱没有对上，要多商量。" },
      persona: {
        a: { personalityZh: "稳重", spendingZh: "量入为出", expressionZh: "话少" },
        b: { personalityZh: "直爽", spendingZh: "舍得花", expressionZh: "有话直说" },
      },
      complementZh: ["一个稳、一个敢，遇事能互相补位。"],
      clashZh: [],
      timingZh: "两边到位的年份挨得近。",
      adjust: [{ pointZh: "说话方式", howZh: "有分歧先停一停再谈。" }],
    },
  };
}
