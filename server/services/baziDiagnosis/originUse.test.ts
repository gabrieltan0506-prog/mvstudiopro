/**
 * 「出处怎么用：三件事」三张卡的生成、范围内流年动出处、「特有」登记表（站长 2026-12-05）。夹具为自编（虚构）。
 */
import { describe, expect, it } from "vitest";
import { sourceGuardOf, type Branch, type Stem } from "../../../shared/bazi";
import {
  BAZI_DISTINCTIVE, BAZI_DISTINCTIVE_KEYS, baziOriginSizeTier, buildBaziOriginUseCards, isBaziDistinctive,
  type BaziSourceGuardRow,
} from "../../../shared/baziDiagnosis";
import { originMovesOf, withOriginUse } from "./sourceGuard";

const side = { state: "缺" as const, charZh: "", whereZh: "", noteZh: "" };
const row = (key: BaziSourceGuardRow["key"], labelZh: string, char: string, origin: BaziSourceGuardRow["origin"]): BaziSourceGuardRow =>
  ({ key, labelZh, char, positionZh: "", tenGodZh: "", origin, source: side, guard: side, effective: "都缺" });
const rows: BaziSourceGuardRow[] = [
  row("self", "自身", "庚", { state: "有", whereZh: "日支申", side: "家里", noteZh: "", branches: [{ position: "day", branch: "申", weight: 1 }] }),
  row("wealth", "财", "甲", { state: "有", whereZh: "时支寅", side: "家里", noteZh: "", branches: [{ position: "hour", branch: "寅", weight: 48 }] }),
  row("officer", "官", "丁", { state: "有", whereZh: "年支午、月支巳", side: "外面", noteZh: "", branches: [{ position: "year", branch: "午", weight: 1 }, { position: "month", branch: "巳", weight: 50 }] }),
  row("seal", "印", "戊", { state: "虚", whereZh: "", side: "", noteZh: "", branches: [] }),
];

describe("出处怎么用：三件事", () => {
  it("分量三档：≥48 大；3–47 中；≤2 轻", () => {
    expect([0, 1, 2].map(baziOriginSizeTier)).toEqual(["轻", "轻", "轻"]);
    expect([3, 47].map(baziOriginSizeTier)).toEqual(["中", "中"]);
    expect([48, 51, 99].map(baziOriginSizeTier)).toEqual(["大", "大", "大"]);
  });

  it("三张卡：是谁的（家里 / 外面 / 虚透）、有多大（权重相加分档）、是真是虚", () => {
    const [owner, size, real] = buildBaziOriginUseCards(rows);
    expect([owner!.key, size!.key, real!.key]).toEqual(["owner", "size", "real"]);
    expect(owner!.linesZh[0]).toContain("自身（庚）：出自日支申——从家里出来，算自己的");
    expect(owner!.linesZh.join("")).toContain("官（丁）：出自年支午、月支巳——从外面出来，有别人的份");
    expect(owner!.linesZh.join("")).toContain("印（戊）：虚透，没有出处");
    expect(size!.linesZh.join("")).toContain("自身（庚）：日支申 1——贵而不重");
    expect(size!.linesZh.join("")).toContain("财（甲）：时支寅 48——盘子大");
    expect(size!.linesZh.join("")).toContain("官（丁）：年支午 1 + 月支巳 50 ＝ 51——盘子大");
    expect(real!.linesZh.join("")).toContain("有出处、是真的：自身（庚）、财（甲）、官（丁）");
    expect(real!.linesZh.join("")).toContain("虚透、要等运岁来填实：印（戊）");
    expect(real!.leadZh).toContain("先看它的出处那个地支有没有被冲、被穿");
    expect(real!.tailZh).toContain("没有流年去冲、穿");
  });

  it("两边都有：一半在外面、一半在自己手上；分量落在中档", () => {
    const both = [row("seal", "印", "丙", { state: "有", whereZh: "年支戌、日支戌", side: "两边", noteZh: "", branches: [{ position: "year", branch: "戌", weight: 1 }, { position: "day", branch: "戌", weight: 1 }] })];
    const [owner, size] = buildBaziOriginUseCards(both);
    expect(owner!.linesZh[0]).toContain("两边都有，一半在外面、一半在自己手上");
    expect(size!.linesZh[0]).toContain("＝ 2——贵而不重");
  });

  it("范围内流年冲、穿到出处地支：列出哪年动了谁的出处", () => {
    const moves = [
      { year: 2031, ganzhiZh: "辛亥", relationZh: "冲" as const, position: "month" as const, branch: "巳" },
      { year: 2028, ganzhiZh: "戊申", relationZh: "冲" as const, position: "hour" as const, branch: "寅" },
      { year: 2030, ganzhiZh: "庚戌", relationZh: "穿" as const, position: "year" as const, branch: "酉" }, // 不是任何一行的出处
    ];
    const real = buildBaziOriginUseCards(rows, moves)[2]!;
    expect(real.linesZh.join("")).toContain("2028 年（戊申）冲时支寅：动了财（甲）的出处");
    expect(real.linesZh.join("")).toContain("2031 年（辛亥）冲月支巳：动了官（丁）的出处");
    expect(real.linesZh.join("")).not.toContain("2030");
    expect(real.tailZh).toBeUndefined();
  });

  it("旧报告的行没有出处或没有 branches：不出卡", () => {
    expect(buildBaziOriginUseCards(rows.map(({ origin: _o, ...r }) => r))).toEqual([]);
    expect(buildBaziOriginUseCards(rows.map((r) => ({ ...r, origin: { state: "有" as const, whereZh: "x", side: "家里" as const, noteZh: "" } })))).toEqual([]);
  });

  it("引擎的出处带 branches 与本位权重（月 50、时 48、年 1、日 1）", () => {
    const P = (gz: string) => ({ stem: gz[0] as Stem, branch: gz[1] as Branch });
    const out = sourceGuardOf({ pillars: { year: P("戊申"), month: P("丁巳"), day: P("庚申"), hour: P("甲寅") }, dayMaster: { stem: "庚" as Stem } } as never);
    const wealth = out.find((r) => r.key === "wealth")!;
    expect(wealth.origin.branches).toEqual([{ position: "hour", branch: "寅", weight: 48 }]);
    const cards = buildBaziOriginUseCards(out);
    expect(cards.length).toBe(3);
  });

  it("originMovesOf：只取流年对原局地支生效的冲、穿；withOriginUse 把三张卡挂到这一节上", () => {
    const years = [
      { year: 2028, annual: { ganzhi: "戊申" }, relations: { branches: [
        { type: "sixClash", effective: true, members: [{ position: "annual", char: "申" }, { position: "hour", char: "寅" }] },
        { type: "sixCombine", effective: true, members: [{ position: "annual", char: "申" }, { position: "month", char: "巳" }] },
        { type: "harm", effective: false, members: [{ position: "annual", char: "申" }, { position: "year", char: "亥" }] },
        { type: "sixClash", effective: true, members: [{ position: "luck", char: "申" }, { position: "hour", char: "寅" }] },
      ] } },
    ] as never;
    expect(originMovesOf(years)).toEqual([{ year: 2028, ganzhiZh: "戊申", relationZh: "冲", position: "hour", branch: "寅" }]);
    expect(originMovesOf(undefined)).toEqual([]);
    const sec = withOriginUse({ leadZh: "x", rows }, years)!;
    expect(sec.originUse!.length).toBe(3);
    expect(sec.originUse![2]!.linesZh.join("")).toContain("2028 年（戊申）冲时支寅");
    expect(withOriginUse({ leadZh: "x", rows: rows.map(({ origin: _o, ...r }) => r) }, years)!.originUse).toBeUndefined();
  });
});

describe("特有登记表", () => {
  it("显示标签的项与只登记不显示的两项", () => {
    for (const k of ["source-guard", "points", "inside-outside", "workings", "structure:hiddenCombine", "structure:selfCombine", "structure:tomb", "figure:branch-force", "timing"]) expect(isBaziDistinctive(k)).toBe(true);
    for (const k of ["rule:unstable-combine", "rule:palette-cover"]) {
      expect(BAZI_DISTINCTIVE_KEYS).toContain(k);
      expect(BAZI_DISTINCTIVE.find((d) => d.key === k)!.show).toBe(false);
      expect(isBaziDistinctive(k)).toBe(false);
    }
    for (const k of ["imagery", "structure", "cross", "months", "contact", ""]) expect(isBaziDistinctive(k)).toBe(false);
  });
});
