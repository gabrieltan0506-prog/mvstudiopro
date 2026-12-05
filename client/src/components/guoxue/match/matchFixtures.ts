/**
 * 合婚前台测试夹具：虚构生日与虚构盘面（不是任何真人的资料），只供单测渲染用。
 */
import type { BaziFolkItem, BaziFreeMatchResult, BaziMatchRelationship, BaziMatchReport, BaziMatchTiming } from "@shared/baziMatch";
import { BAZI_MATCH_TEXT_ZH } from "@shared/baziMatch";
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

/** 照服务端 assembleBaziMatchReport 的结构造一份虚构报告 */
export function fakeDeepReport(relationship: BaziMatchRelationship): BaziMatchReport {
  const charts = fakeFreeResult().charts;
  const detail: BaziMatchTiming =
    relationship === "married"
      ? { mode: "married", watchYears: [{ year: 2030, sides: ["b"] }, { year: 2028, sides: ["a", "b"] }] }
      : { mode: "dating", aYears: [2028, 2031], bYears: [2029], synced: [{ aYear: 2028, bYear: 2029 }], aOnly: [2031], bOnly: [] };
  return {
    relationship,
    startYear: 2027,
    charts: { titleZh: "两张盘", a: charts.a, b: charts.b, namesZh: { a: "阿明", b: "小禾" } },
    aura: {
      titleZh: "气场合不合",
      items: [
        { rule: "useGod", titleZh: "用神合婚", gradeZh: "上等婚", holds: true, textZh: "用神合婚这一条是上等婚。两人喜的都是火，往一处使劲。" },
        { rule: "complement", titleZh: "互补合婚", gradeZh: "需要努力经营", holds: false, textZh: "互补合婚这一条需要努力经营。旺弱没有对上，要多商量。" },
        { rule: "hardMatch", titleZh: "硬配", gradeZh: null, holds: false, textZh: "两人都没有克对方的结构，平常多让一步。" },
      ],
    },
    tenGods: {
      titleZh: "三观与个性",
      personalityZh: "一个稳重，一个直爽。",
      spendingZh: "",
      expressionZh: "一个话少，一个有话直说。",
      complementZh: "一个稳、一个敢，遇事能互相补位。",
      frictionZh: "",
    },
    timing: {
      titleZh: relationship === "married" ? "要留心的年份" : "婚期是否同步",
      mode: relationship,
      years: relationship === "married" ? [2028, 2030] : [2028, 2029, 2031],
      detail,
      textZh: relationship === "married" ? "这两年遇事先坐下来说清楚。" : "两边到位的年份挨得近。",
    },
    adjust: { titleZh: "要磨合的地方与怎么调", itemsZh: ["有分歧先停一停再谈。", "大笔开销两人一起定。"] },
    folk: { titleZh: "民间说法", noteZh: BAZI_MATCH_TEXT_ZH.folkAppendixNote, items: FAKE_FOLK_ITEMS },
  };
}
