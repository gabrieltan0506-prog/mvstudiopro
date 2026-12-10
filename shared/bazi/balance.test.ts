/**
 * 原局不是一成不变的（站长 2026-12-06）：原局两边力量相当的冲、刑、穿写「相当」，逐年看岁运偏向哪一边。
 * 夹具为自编四柱（虚构）。
 */
import { describe, expect, it } from "vitest";
import { chartOf, yearOf } from "../baziRules/testChart";
import { isMonthAsLuckLayer, natalBalancedRelations, yearBalanceTilts, yearYouXuShiftLines } from "./balance";
import { buildNatalStructure } from "../../server/services/baziDiagnosis/structure";

// 乙丑 丙戌 戊午 壬子：年支丑（金库）、日支午相穿，两边都只有本位 1，相当
const A = chartOf(["乙丑", "丙戌", "戊午", "壬子"], "male");

describe("原局两边相当的关系", () => {
  it("识别：力量比不出明显强弱的冲刑穿记为相当；库按库的本五行论", () => {
    expect(natalBalancedRelations(A)).toEqual([
      { type: "harm", a: { position: "year", char: "丑", element: "金" }, b: { position: "day", char: "午", element: "火" }, labelZh: "年支丑、日支午相穿" },
    ]);
  });

  it("结构表在这一条的备注里写「两边力量相当」", () => {
    const s = buildNatalStructure(A);
    const row = s.groups.find((g) => g.key === "harm")!.rows.find((r) => r.labelZh === "丑午穿")!;
    expect(row.noteZh).toContain("两边力量相当，原局互相磨");
  });

  it("逐年：只给一边添力的那一年偏向那一边，另一边受伤；两边都添或都不添的照旧相当", () => {
    // 流年丙午：火给午一方添力
    const fire = yearBalanceTilts(A, yearOf(A, 2026, null, "丙午"));
    expect(fire.map((t) => [t.favored.char, t.hurt.char])).toEqual([["午", "丑"]]);
    expect(fire[0]!.lineZh).toBe("原局年支丑、日支午相穿，两边相当；流年干丙、流年支午到，给午一方（火）添力——这一年偏向午，丑一方受伤，要留意");
    // 流年庚申：金给丑一方添力
    expect(yearBalanceTilts(A, yearOf(A, 2040, null, "庚申")).map((t) => t.favored.char)).toEqual(["丑"]);
    // 流年戊午：戊（土）生金，帮丑一方；午（火）帮午一方——两边都添，照旧相当
    expect(yearBalanceTilts(A, yearOf(A, 2038, null, "戊午"))).toEqual([]);
  });

  it("只看大运（往后大势按大运层讲）：说「这一段」", () => {
    const y = yearOf(A, 2030, "庚辰", "丙午");
    const t = yearBalanceTilts(A, y, undefined, { luckOnly: true });
    expect(t.map((x) => x.favored.char)).toEqual(["丑"]);
    expect(t[0]!.lineZh).toContain("这一段偏向丑");
  });
});

describe("相当关系：库字到来、冲类、起运前", () => {
  // 甲申 丁丑 癸卯 庚戌：月支丑、时支戌相刑，两边相当（库按库的本五行：丑金、戌火）
  const K = chartOf(["甲申", "丁丑", "癸卯", "庚戌"], "male");
  it("来的是库字：与哪一边同字就帮哪一边，同一套五行口径", () => {
    expect(natalBalancedRelations(K).map((b) => b.labelZh)).toEqual(["月支丑、时支戌相刑"]);
    // 甲戌年：甲（木）生火、戌就是戌——偏向戌
    expect(yearBalanceTilts(K, yearOf(K, 2034, null, "甲戌")).map((t) => [t.favored.char, t.hurt.char])).toEqual([["戌", "丑"]]);
    // 癸丑年：丑就是丑——偏向丑
    expect(yearBalanceTilts(K, yearOf(K, 2033, null, "癸丑")).map((t) => [t.favored.char, t.hurt.char])).toEqual([["丑", "戌"]]);
    // 庚戌年：庚（金）帮丑、戌帮戌——两边都添，照旧相当（不会把戌年判成压戌）
    expect(yearBalanceTilts(K, yearOf(K, 2030, null, "庚戌"))).toEqual([]);
  });
  it("冲：寅申两边相当，申年偏申、寅年偏寅", () => {
    const N = chartOf(["甲子", "丙寅", "戊辰", "庚申"], "male");
    expect(natalBalancedRelations(N).map((b) => b.labelZh)).toEqual(["月支寅、时支申相冲"]);
    expect(yearBalanceTilts(N, yearOf(N, 2030, null, "庚戌")).map((t) => t.favored.char)).toEqual(["申"]);
    expect(yearBalanceTilts(N, yearOf(N, 2034, null, "甲戌")).map((t) => t.favored.char)).toEqual(["寅"]);
  });
  it("起运之前以月柱当大运：大运层就是原局月柱，不当作来的字", () => {
    const month = { stem: "丁" as const, branch: "丑" as const };
    const chart = { pillars: { month } };
    expect(isMonthAsLuckLayer(chart, { monthAsLuck: { ganzhi: "丁丑" } }, { position: "luck", stem: "丁", branch: "丑" })).toBe(true);
    expect(isMonthAsLuckLayer(chart, { monthAsLuck: null }, { position: "luck", stem: "丁", branch: "丑" })).toBe(false);
    expect(isMonthAsLuckLayer(chart, { monthAsLuck: { ganzhi: "丁丑" } }, { position: "luck", stem: "戊", branch: "寅" })).toBe(false);
    const y = { ...yearOf(K, 2033, null, "癸丑"), monthAsLuck: { ganzhi: "丁丑" } as never, luckLayers: [{ position: "luck", stem: "丁" as const, branch: "丑" as const }] };
    // 流年丑照算一次（偏向丑）；月柱当大运的丑不再重复列为来的字
    const t = yearBalanceTilts(K, y);
    expect(t.map((x) => x.by.map((b) => `${b.layer}${b.char}`))).toEqual([["annual丑"]]);
  });
});

describe("原局酉戌以水为先、火为隐患：逐年代入", () => {
  // 壬子 庚戌 丙午 甲午：戌在月支、力大（燥），戌旁年支子；酉为岁运来的字时另判，这里用原局带酉的盘
  const Y = chartOf(["壬子", "庚戌", "丁酉", "甲午"], "male");
  it("结构表列出「原局戌生酉」并写清火为隐患", () => {
    const row = buildNatalStructure(Y).groups.find((g) => g.key === "harm")!.rows.find((r) => r.labelZh === "酉戌相见");
    expect(row).toMatchObject({ statusZh: "原局戌生酉" });
    expect(row!.noteZh).toContain("火为隐患");
  });
  it("火土到的年份转戌克酉；水年不转", () => {
    expect(yearYouXuShiftLines(Y, yearOf(Y, 2026, null, "丙午"))).toEqual(["原局日支酉、月支戌：平时以水为先，戌生酉；这一年火土到，戌变燥，转戌克酉，伤在酉，要留意"]);
    expect(yearYouXuShiftLines(Y, yearOf(Y, 2032, null, "壬子"))).toEqual([]);
  });
});
