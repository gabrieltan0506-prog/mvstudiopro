/**
 * 引擎 1.8.1 接入成文：交运 / 干转支之年的关系行标当令时段；天干相克不下发；「较」只剔一句；通行说法禁用词。
 * 夹具为自编四柱（虚构）。
 */
import { describe, expect, it } from "vitest";
import { getMonthsContext, getYearsContext, type BaziChart } from "../../../shared/bazi";
import { chartOf } from "../../../shared/baziRules/testChart";
import { externalRelationLinesZh } from "./structure";
import { dropComparativeSentences, styleViolations } from "./validate";

// 原局 丙寅 丙午 甲辰 己巳；大运 甲戌 2062-06-10 交运，2067-06-10 干转支
const LUCK = [{ ganzhi: "癸酉", startYear: 2052 }, { ganzhi: "甲戌", startYear: 2062 }, { ganzhi: "乙亥", startYear: 2072 }];
const C = chartOf(["丙寅", "丙午", "甲辰", "己巳"], "male", { luck: LUCK }) as BaziChart;
(C.luck.steps as unknown as Array<{ startYear: number; startLocal?: string }>).forEach((s) => { s.startLocal = `${s.startYear}-06-10 08:00`; });

describe("交运 / 干转支之年：两段各看各的", () => {
  it("干转支之年：运干、运支两段都列，关系行标出当令起止", () => {
    const y = getYearsContext(C, { year: 2067 })[0];
    expect(y.luckSegments.map((g) => [g.half, g.from?.slice(0, 10) ?? null])).toEqual([["stem", y.luckSegments[0].from!.slice(0, 10)], ["branch", "2067-06-10"]]);
    // 午月（6/5 前后起）跨切换点，两段都含
    expect(y.luckSegments[0].monthNos).toContain(5);
    expect(y.luckSegments[1].monthNos[0]).toBe(5);
    const lines = externalRelationLinesZh(y);
    expect(lines.some((l) => l.startsWith("辰戌冲") && l.endsWith("（大运支戌当令：2067-06-10 起）"))).toBe(true);
    expect(lines.some((l) => l.startsWith("己甲合") && l.includes("大运干甲当令：至 2067-06-10"))).toBe(true);
  });
  it("前五年各月不出现任何含运支戌的关系、局或库；切换之后的月份才有", () => {
    const ms = getMonthsContext(C, 2067);
    const has戌 = (m: (typeof ms)[number]) => /"position":"luck","char":"戌"|"position":"luck","kind":"branch"|"branchPosition":"luck"/.test(JSON.stringify({
      relations: m.relations, hiddenCombines: m.hiddenCombines, fuyin: m.fuyin, fanyin: m.fanyin, tombs: m.tombs, luRen: m.luRen, roots: m.roots, revealed: m.revealed, tombStates: m.tombStates,
    }));
    expect(ms.slice(0, 4).some(has戌)).toBe(false);
    expect(ms[6].luckLayers.map((l) => l.only)).toEqual(["branch"]);
  });
  it("交运之年：旧运后五年的运支与新运前五年的运干各管一段，新运运支不出现", () => {
    const y = getYearsContext(C, { year: 2072 })[0];
    expect(y.luckLayers.map((l) => `${l.stem}${l.branch}:${l.only}`)).toEqual(["甲戌:branch", "乙亥:stem"]);
    expect(JSON.stringify(y.relations)).not.toMatch(/"position":"luck","char":"亥"/);
    expect(JSON.stringify(y.relations)).not.toMatch(/"position":"luck","char":"甲"/);
  });
});

describe("成文输入与校验", () => {
  it("天干相克不下发给模型（相冲照列）", () => {
    const y = getYearsContext(C, { year: 2064 })[0];
    expect(externalRelationLinesZh(y).some((l) => /克/.test(l.split("：")[0]))).toBe(false);
  });
  it("「较」只剔含它的那一句", () => {
    expect(dropComparativeSentences("这段时间进钱的机会较多。留意合作结算。")).toBe("留意合作结算。");
    expect(dropComparativeSentences("比较顺。")).toBe("");
    expect(dropComparativeSentences("留意口舌。")).toBe("留意口舌。");
  });
  it("通行（子平）一路的说法一律拦：身强身弱、用神喜忌、调候扶抑、某某格、五行缺", () => {
    for (const t of ["此命身强", "日主身弱", "取水为用神", "喜神在金", "忌神是火", "要调候", "扶抑为先", "成七杀格", "正官格清", "这是从格", "五行缺木"]) {
      expect(styleViolations(t).length, t).toBeGreaterThan(0);
    }
    expect(styleViolations("性格温和，风格稳当，财在家里")).toEqual([]);
  });
});
