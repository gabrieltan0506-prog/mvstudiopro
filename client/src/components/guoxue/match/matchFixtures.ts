/**
 * 合婚前台测试夹具：虚构生日与虚构盘面（不是任何真人的资料），只供单测渲染用。
 */
import type { BaziFolkItem, BaziFreeMatchResult, BaziMatchRelationship, BaziMatchReport, BaziMatchTiming } from "@shared/baziMatch";
import {
  BAZI_MATCH_CHARTS_TITLE_ZH,
  BAZI_MATCH_GRADE_LABEL_ZH,
  BAZI_MATCH_REPORT_SECTION_TITLE_ZH,
  BAZI_MATCH_SHARED_EFFORT_ZH,
  BAZI_MATCH_TEXT_ZH,
  BAZI_MATCH_TIMING_MARRIED_TITLE_ZH,
} from "@shared/baziMatch";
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

/** 照服务端 assembleBaziMatchReport 的单一结论版式造一份虚构报告 */
export function fakeDeepReport(relationship: BaziMatchRelationship): BaziMatchReport {
  const charts = fakeFreeResult().charts;
  const detail: BaziMatchTiming =
    relationship === "married"
      ? { mode: "married", watchYears: [{ year: 2030, sides: ["b"] }, { year: 2028, sides: ["a", "b"] }] }
      : { mode: "dating", aYears: [2028, 2031], bYears: [2029], synced: [{ aYear: 2028, bYear: 2029 }], aOnly: [2031], bOnly: [] };
  return {
    layout: "single",
    relationship,
    startYear: 2027,
    grade: "effort",
    gradeZh: BAZI_MATCH_GRADE_LABEL_ZH.effort,
    conclusion: {
      titleZh: BAZI_MATCH_REPORT_SECTION_TITLE_ZH.conclusion,
      textZh: "两人底子好，喜的都是火，在一起舒服。\n要一起用心的地方在钱和安排上，所以这一段的结论是需要努力经营：练熟了就是长久的好伴侣。",
    },
    charts: { titleZh: BAZI_MATCH_CHARTS_TITLE_ZH, a: charts.a, b: charts.b, namesZh: { a: "阿明", b: "小禾" } },
    fits: {
      titleZh: BAZI_MATCH_REPORT_SECTION_TITLE_ZH.fits,
      points: [
        { headZh: "都需要火", textZh: "火是两人都需要的，好事一起好，难事一起扛。" },
        { headZh: "节奏相近", textZh: "两张盘的底色差不多，喜欢什么、讨厌什么多半想得到一块去。" },
      ],
    },
    complements: {
      titleZh: BAZI_MATCH_REPORT_SECTION_TITLE_ZH.complements,
      points: [
        { headZh: "一个稳、一个敢", textZh: "遇事能互相补位。" },
        { headZh: "", textZh: "" },
      ],
    },
    cautions: {
      titleZh: BAZI_MATCH_REPORT_SECTION_TITLE_ZH.cautions,
      points: [
        { headZh: "钱：一个谨慎，一个大方", textZh: "两人最先吵的往往是钱。", doZh: "共同开支先说好各出多少，写下来。" },
        { headZh: BAZI_MATCH_SHARED_EFFORT_ZH, textZh: "阿明盘上另一半的位置被压着，2028 年最明显。", doZh: "大事挪到平稳的月份再定；吵起来先停一停，第二天再谈。" },
      ],
    },
    timing: {
      titleZh: relationship === "married" ? BAZI_MATCH_TIMING_MARRIED_TITLE_ZH : BAZI_MATCH_REPORT_SECTION_TITLE_ZH.timing,
      mode: relationship,
      years: relationship === "married" ? [2028, 2030] : [2028, 2029, 2031],
      detail,
      textZh: relationship === "married" ? "这两年遇事先坐下来说清楚。" : "两边到位的年份挨得近。",
    },
  };
}
