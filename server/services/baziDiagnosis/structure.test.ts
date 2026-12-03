/**
 * 原局结构表、逐月三栏分栏、干支关系校验（2026-12-05 补）。
 * 盘全部由 shared/baziRules/testChart 的 chartOf 从四柱构造（结构字段由引擎检测函数算出，不手填）。
 */
import { describe, expect, it } from "vitest";
import { chartOf, monthsOf, yearOf } from "../../../shared/baziRules/testChart";
import { flattenStructure, monthGridCellLines } from "../../../client/src/components/guoxue/report/layout";
import { monthFactFromContext } from "./months";
import {
  acceptMonthGridOutput,
  buildMonthGridYear,
  columnReasons,
  hiddenCombineNotesOf,
  monthGridColumnsFor,
  monthRelationIndex,
  splitTriggersToColumns,
} from "./monthGrid";
import { buildNatalStructure, buildRelationIndex, natalStructureLinesZh } from "./structure";
import { cleanRelationText, relationMentions, stripUnknownRelationSentences, unknownRelationMentions } from "./validate";

const groupOf = (s: ReturnType<typeof buildNatalStructure>, key: string) => s.groups.find((g) => g.key === key)!;
const ALL_KEYS = ["stemCombine", "stemClash", "sixCombine", "tripleCombine", "directional", "arch", "hiddenCombine", "selfCombine", "punishment", "clash", "harm", "destruction", "luRen", "tomb", "void", "echo"];

describe("原局结构表", () => {
  // 站长试算盘的四柱：壬子 乙巳 丁酉 戊申
  const owner = chartOf(["壬子", "乙巳", "丁酉", "戊申"], "male", { luck: [{ ganzhi: "庚戌", startYear: 2022 }] });

  it("类别一个不少，没有的类别 rows 为空（自合、刑、冲、穿、破、墓库）", () => {
    const s = buildNatalStructure(owner);
    expect(s.groups.map((g) => g.key)).toEqual(ALL_KEYS);
    for (const k of ["selfCombine", "punishment", "clash", "harm", "destruction", "tomb"]) expect(groupOf(s, k).rows).toEqual([]);
    expect(groupOf(s, "tomb").emptyNoteZh).toBe("原局没有辰戌丑未");
    const lines = natalStructureLinesZh(s);
    expect(lines).toContain("自合：无");
    expect(lines).toContain("冲：无");
  });

  it("暗合写明哪两支、哪两个藏干；合写明哪两柱、家里家外、隔位与生效", () => {
    const s = buildNatalStructure(owner);
    expect(groupOf(s, "hiddenCombine").rows).toEqual([
      expect.objectContaining({ labelZh: "子巳暗合（癸戊）", membersZh: "年支子 · 月支巳", sideZh: "家外", distanceZh: "相邻" }),
    ]);
    expect(groupOf(s, "sixCombine").rows[0]).toMatchObject({ labelZh: "巳申合（水）", membersZh: "月支巳 · 时支申", sideZh: "家外—家里", distanceZh: "隔一位", statusZh: "生效" });
    const half = groupOf(s, "tripleCombine").rows;
    expect(half.find((r) => r.labelZh === "子申半合（水）")).toMatchObject({ distanceZh: "隔两位", statusZh: "隔两位，原局不作用（待岁运引动）" });
    expect(half.find((r) => r.labelZh === "巳酉半合（金）")).toMatchObject({ distanceZh: "相邻", statusZh: "生效" });
    expect(groupOf(s, "directional").rows[0]).toMatchObject({ labelZh: "酉申半会（金）", sideZh: "家里" });
    expect(groupOf(s, "stemCombine").rows[0]).toMatchObject({ labelZh: "壬丁合（木）", membersZh: "年干壬 · 日干丁" });
    expect(groupOf(s, "void").rows[0]).toMatchObject({ labelZh: "日空（甲午旬）辰巳", membersZh: "月支巳落空", sideZh: "家外" });
  });

  it("虚构盘：自合、冲、穿、墓库开闭、伏吟反吟都列出", () => {
    const c = chartOf(["壬午", "辛丑", "丙子", "甲午"]);
    const s = buildNatalStructure(c);
    expect(groupOf(s, "selfCombine").rows.map((r) => r.labelZh)).toEqual(["壬午自合（壬丁）", "甲午自合（甲己）"]);
    expect(groupOf(s, "selfCombine").rows[0]).toMatchObject({ membersZh: "年柱壬午：干壬合支中丁（本气）", sideZh: "家外", distanceZh: "同柱" });
    expect(groupOf(s, "clash").rows.map((r) => [r.labelZh, r.sideZh, r.distanceZh])).toEqual([["午子冲", "家外—家里", "隔一位"], ["子午冲", "家里", "相邻"]]);
    expect(groupOf(s, "harm").rows.map((r) => r.labelZh)).toEqual(["午丑穿", "丑午穿"]);
    const tomb = groupOf(s, "tomb").rows;
    expect(tomb).toHaveLength(1);
    expect(tomb[0]!.labelZh).toBe("丑库（金之库）");
    expect(tomb[0]!.noteZh).toContain("库中藏己（伤官）、癸（正官）、辛（正财）");
    expect(groupOf(s, "stemClash").rows.map((r) => r.labelZh)).toContain("壬丙冲");
    expect(groupOf(s, "echo").rows.length).toBeGreaterThan(0);
    expect(groupOf(s, "hiddenCombine").rows).toEqual([]);
  });

  it("展平给表格：没有的类别一行「无」，类别只在首行", () => {
    const rows = flattenStructure(buildNatalStructure(owner).groups);
    const self = rows.find((r) => r.groupZh === "自合")!;
    expect(self).toMatchObject({ labelZh: "无", groupStart: true, groupSize: 1 });
    const lr = rows.filter((r) => r.groupZh === "禄刃");
    expect(lr[0]!.groupStart).toBe(true);
    expect(lr.slice(1).every((r) => !r.groupStart)).toBe(true);
    expect(rows.find((r) => r.labelZh === "巳申合（水）")!.stateZh).toBe("隔一位 · 生效");
  });
});

describe("逐月三栏：分栏", () => {
  const owner = chartOf(["壬子", "乙巳", "丁酉", "戊申"], "male", { luck: [{ ganzhi: "庚戌", startYear: 2022 }] });

  it("栏目按勾选项：财运 / 感情 / 事业中勾了哪几项出哪几栏，顺序固定", () => {
    expect(monthGridColumnsFor(["career", "health", "relationship"])).toEqual(["relationship", "career"]);
    expect(monthGridColumnsFor(["health"])).toEqual([]);
  });

  it("主题星宫：酉为财（财栏、感情栏男命叫妻星）；日支为夫妻宫；月支为事业宫；事业栏另看食伤", () => {
    const m = [{ position: "monthFlow", char: "卯", kind: "branch" as const }, { position: "day", char: "酉", kind: "branch" as const }];
    expect(columnReasons(owner, "wealth", m)).toEqual(["财星酉"]);
    expect(columnReasons(owner, "relationship", m)).toEqual(["妻星酉", "夫妻宫"]);
    expect(columnReasons(owner, "career", m)).toEqual(["印星卯"]);
    expect(columnReasons(owner, "career", [{ position: "month", char: "巳", kind: "branch" }, { position: "hour", char: "戊", kind: "stem" }])).toEqual(["事业宫", "食伤戊"]);
    const female = chartOf(["壬子", "乙巳", "丁酉", "戊申"], "female");
    expect(columnReasons(female, "relationship", [{ position: "monthFlow", char: "壬", kind: "stem" }])).toEqual(["夫星壬"]);
  });

  it("splitTriggersToColumns：一条引动可同时进几栏；动不到星宫的不进；流月命中按 topic 归栏", () => {
    const out = splitTriggersToColumns(owner, [
      { labelZh: "卯酉冲", members: [{ position: "monthFlow", char: "卯", kind: "branch" }, { position: "day", char: "酉", kind: "branch" }] },
      { labelZh: "丙丁", members: [{ position: "monthFlow", char: "丙", kind: "stem" }, { position: "day", char: "丁", kind: "stem" }] },
      { labelZh: "另见：x", members: [], topic: "career" },
    ], ["wealth", "relationship", "career"]);
    expect(out.wealth).toEqual(["卯酉冲 · 财星酉"]);
    expect(out.relationship).toEqual(["卯酉冲 · 妻星酉、夫妻宫"]);
    expect(out.career).toEqual(["卯酉冲 · 印星卯", "另见：x"]);
  });

  it("2027 癸卯月：卯酉冲进三栏，月建干支与起止取引擎值；无引动的格写「平」；暗合提示列出合被冲", () => {
    const facts = monthsOf(owner, 2027).map(monthFactFromContext);
    const y = yearOf(owner, 2027, "庚戌", "丁未");
    const g = buildMonthGridYear({ chart: owner, year: y, facts, columns: ["wealth", "relationship", "career"] });
    expect(g.rows).toHaveLength(12);
    const mao = g.rows[1]!;
    expect(mao.ganzhi).toBe(facts[1]!.ganzhi);
    expect(mao.rangeZh).toBe(facts[1]!.rangeZh);
    expect(mao.ganzhi).toBe("癸卯");
    expect(mao.cells.wealth!.triggersZh.some((t) => t.startsWith("卯酉冲") && t.endsWith("财星酉"))).toBe(true);
    expect(mao.cells.relationship!.triggersZh.some((t) => t.startsWith("卯酉冲") && t.includes("夫妻宫"))).toBe(true);
    expect(mao.hiddenNotesZh).toContain("原局巳酉半合（金），本月流月卯冲日支酉，合被冲动");
    // 天干相克不进逐月（原局结构表里有）
    expect(g.rows.every((r) => Object.values(r.cells).every((c) => c!.triggersZh.every((t) => !/^.克/.test(t))))).toBe(true);
    // 寅月：寅巳穿（条件待判）穿动原局子巳暗合
    expect(hiddenCombineNotesOf(owner, facts[0]!)).toContain("原局子巳暗合（癸戊），本月流月寅穿月支巳（穿的条件待判），暗合被穿动");
    expect(monthGridCellLines(undefined)).toEqual({ triggers: [], textZh: "平", flat: true });
  });

  it("三合成局时不再重复列其中的半合", () => {
    const facts = monthsOf(owner, 2026).map(monthFactFromContext);
    const y = yearOf(owner, 2026, "庚戌", "丙午");
    const g = buildMonthGridYear({ chart: owner, year: y, facts, columns: ["wealth"] });
    const chou = g.rows[11]!;
    expect(chou.ganzhi).toBe("辛丑");
    expect(chou.cells.wealth!.triggersZh.some((t) => t.includes("三合"))).toBe(true);
    expect(chou.cells.wealth!.triggersZh.some((t) => t.startsWith("丑酉半合"))).toBe(false);
  });
});

describe("逐月三栏：成文校验", () => {
  const owner = chartOf(["壬子", "乙巳", "丁酉", "戊申"], "male", { luck: [{ ganzhi: "庚戌", startYear: 2022 }] });
  const facts = monthsOf(owner, 2027).map(monthFactFromContext);
  const y = yearOf(owner, 2027, "庚戌", "丁未");
  const grid = buildMonthGridYear({ chart: owner, year: y, facts, columns: ["wealth", "relationship"] });
  const idx = (mi: number) => monthRelationIndex(owner, y, facts.find((f) => f.monthIndex === mi)!);
  const out = (cell: (mi: number, col: string) => string | undefined, headlineZh = "这一年钱路有动静，感情上多沟通。") => ({
    headlineZh,
    months: grid.rows.map((r) => ({ monthIndex: r.monthIndex, cells: Object.fromEntries(Object.entries(r.cells).filter(([, c]) => c!.triggersZh.length).map(([k]) => [k, cell(r.monthIndex, k)])) })),
  });

  it("合格：有引动的格回填意思句，无引动的格为「平」，干支起止不变", () => {
    const v = acceptMonthGridOutput(out(() => "这个月钱上有进出，留意一下。"), grid, idx);
    expect(v.headlineZh).toBe("这一年钱路有动静，感情上多沟通。");
    expect(v.rows[1]!.cells.wealth).toMatchObject({ textZh: "这个月钱上有进出，留意一下。" });
    expect(v.rows.map((r) => r.ganzhi)).toEqual(grid.rows.map((r) => r.ganzhi));
    for (const r of v.rows) for (const c of Object.values(r.cells)) if (!c!.triggersZh.length) expect(c!.textZh).toBe("平");
  });

  it("说死的词判写坏；有引动的格不写判写坏", () => {
    expect(() => acceptMonthGridOutput(out(() => "这个月必定进财。"), grid, idx)).toThrow(/必定/);
    expect(() => acceptMonthGridOutput(out(() => undefined), grid, idx)).toThrow(/必须写一句意思/);
  });

  it("提到这一月没有的干支关系：那一句剔除，剔空只留引动", () => {
    const v = acceptMonthGridOutput(out((mi) => (mi === 2 ? "子卯刑，家里要吵。" : "卯酉冲，夫妻宫动。留意沟通。")), grid, idx);
    expect(v.rows[1]!.cells.relationship!.textZh).toBe("");
    // 其他月：卯酉冲不在该月关系里 → 剔掉那一句，留下后一句
    const jia = v.rows.find((r) => r.monthIndex === 3)!;
    if (jia.cells.wealth!.triggersZh.length) expect(jia.cells.wealth!.textZh).toBe("留意沟通。");
  });
});

describe("干支关系须有出处（validate）", () => {
  const owner = chartOf(["壬子", "乙巳", "丁酉", "戊申"], "male", { luck: [{ ganzhi: "庚戌", startYear: 2022 }] });
  const index = buildRelationIndex(owner, []);

  it("认得几种写法：两三字 + 关系字、X 关系字 Y、干支自合", () => {
    expect(relationMentions("巳申合，卯冲酉，申子辰三合，壬午自合，子巳暗合").map((m) => [m.textZh, m.family])).toEqual([
      ["巳申合", "合"], ["申子辰三合", "三合"], ["子巳暗合", "暗合"], ["卯冲酉", "冲"], ["壬午自合", "自合"],
    ]);
    // 同为干、同为支才算；干支混写不算（「壬子」「辛酉合」）
    expect(relationMentions("壬子年柱，辛酉合伙")).toEqual([]);
  });

  it("原局有的关系能找到；三合之半可写成合；没有的找不到", () => {
    expect(unknownRelationMentions("巳申合，子巳暗合，巳酉合，丁壬合", index)).toEqual([]);
    expect(unknownRelationMentions("子卯刑，卯酉冲，子巳合，壬午自合", index)).toEqual(["子卯刑", "卯酉冲", "子巳合", "壬午自合"]);
  });

  it("剔除提到无出处关系的句子；剔空判写坏；不给索引原样返回", () => {
    const r = stripUnknownRelationSentences("巳申合，钱从家外来。子卯刑，家里不安。留意身体。", index);
    expect(r.textZh).toBe("巳申合，钱从家外来。留意身体。");
    expect(r.removed).toEqual(["子卯刑，家里不安。"]);
    expect(() => cleanRelationText("x", "子卯刑。", index)).toThrow(/盘面上没有的干支关系/);
    expect(cleanRelationText("x", "子卯刑。", undefined)).toBe("子卯刑。");
  });

  it("全单索引含岁运：流年、大运与原局的关系也认", () => {
    const y = yearOf(owner, 2027, "庚戌", "丁未");
    const withYear = buildRelationIndex(owner, [y]);
    expect(unknownRelationMentions("丁壬合", withYear)).toEqual([]);
    expect(unknownRelationMentions("子未穿", withYear)).toEqual([]);
    expect(unknownRelationMentions("子未穿", index)).toEqual(["子未穿"]);
  });
});
