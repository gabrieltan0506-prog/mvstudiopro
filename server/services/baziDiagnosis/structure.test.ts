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
const ALL_KEYS = ["hiddenCombine", "selfCombine", "stemCombine", "stemClash", "sixCombine", "tripleCombine", "arch", "punishment", "clash", "harm", "destruction", "luRen", "tomb", "echo"];

/*
 * 两张虚构盘（自编四柱，合五虎遁、五鼠遁；不取自任何真人或教学命例）：
 *   chartA 戊午 癸亥 庚寅 己卯（男）：戊癸合、己克癸；亥寅合、午寅半合、亥卯半合（寅卯同方相连，不列）；午亥暗合；卯午破；
 *          戊见午、癸见亥、己见午（禄 / 羊刃）；日空午未（年支午落空）；无辰戌丑未、无自合、无刑冲穿。
 *   chartB 丙戌 辛丑 壬午 丁未（男）：丙辛合、壬丁合、丙壬冲、丁克辛；戌丑未三刑、丑未冲、丑午穿、戌午半合、午未合（午未同方，不另列）；
 *          丙戌、壬午自合；丙见午、丁见午；戌丑（家外）、未（家里）三库。
 */
const LUCK_A = [{ ganzhi: "丙寅", startYear: 2022 }];

describe("原局结构表", () => {
  const chartA = chartOf(["戊午", "癸亥", "庚寅", "己卯"], "male", { luck: LUCK_A });
  const chartB = chartOf(["丙戌", "辛丑", "壬午", "丁未"]);

  it("类别一个不少，没有的类别 rows 为空（拱、自合、刑、冲、穿、墓库）", () => {
    const s = buildNatalStructure(chartA);
    expect(s.groups.map((g) => g.key)).toEqual(ALL_KEYS);
    for (const k of ["arch", "selfCombine", "punishment", "clash", "harm", "tomb"]) expect(groupOf(s, k).rows).toEqual([]);
    expect(groupOf(s, "tomb").emptyNoteZh).toBe("原局没有辰戌丑未");
    const lines = natalStructureLinesZh(s);
    expect(lines).toContain("自合：无");
    expect(lines).toContain("冲：无");
    expect(lines).toContain("穿：无");
    expect(lines).toContain("墓库及开闭：无（原局没有辰戌丑未）");
  });

  it("暗合写明哪两支、哪两个藏干；合写明哪两柱、家里家外、隔位与生效", () => {
    const s = buildNatalStructure(chartA);
    expect(groupOf(s, "hiddenCombine").rows).toEqual([
      expect.objectContaining({ labelZh: "午亥暗合（丁壬、己甲）", membersZh: "年支午 · 月支亥", sideZh: "家外", distanceZh: "相邻" }),
    ]);
    // 暗合写出什么合什么并带两字各自的五行与十神，不写五合化出的五行（站长 2026-12-06 晚）
    const hc = groupOf(s, "hiddenCombine").rows[0]!.noteZh!;
    expect(hc).toContain("午中丁（火，正官；本气）合亥中壬（水，食神；本气）");
    expect(hc).not.toMatch(/五合属|化[木火土金水]/);
    expect(groupOf(s, "sixCombine").rows).toEqual([
      expect.objectContaining({ labelZh: "亥寅合", membersZh: "月支亥 · 日支寅", sideZh: "家外—家里", distanceZh: "相邻", statusZh: "生效" }),
    ]);
    const half = groupOf(s, "tripleCombine").rows;
    expect(half.map((r) => r.labelZh).sort()).toEqual(["亥卯半合", "午寅半合"].sort());
    expect(half.find((r) => r.labelZh === "午寅半合")).toMatchObject({ membersZh: "年支午 · 日支寅", sideZh: "家外—家里", distanceZh: "隔一位", statusZh: "隔一柱，力弱" }); // 寅与相邻的亥另有合（站长 2026-12-04：相邻优先）
    expect(half.find((r) => r.labelZh === "亥卯半合")).toMatchObject({ membersZh: "月支亥 · 时支卯", distanceZh: "隔一位", statusZh: "隔一柱，不稳定的合" }); // 亥在月令仍有力：不稳定的合（站长 2026-12-05） // 寅与相邻的亥另有合（站长 2026-12-04：相邻优先）
    // 同方一类不进结构表（1.10.2 起口径调整）：寅卯相连不列，整张表也不出现这一类字样
    expect(s.groups.some((g) => g.key === "directional")).toBe(false);
    expect(JSON.stringify(s)).not.toMatch(/三会|半会|三會|半會/);
    expect(groupOf(s, "stemCombine").rows).toEqual([
      expect.objectContaining({ labelZh: "戊癸合", membersZh: "年干戊 · 月干癸", sideZh: "家外", distanceZh: "相邻", statusZh: "生效" }),
    ]);
    // 天干相克不单列（常有相生的字居中通过去），相冲才列
    expect(groupOf(s, "stemClash").rows).toEqual([]);
    // 午卯在年支、时支，隔两位原局不作用：不进结构表（类别照列，写「无」）
    expect(groupOf(s, "destruction").rows).toEqual([]);
    expect(natalStructureLinesZh(s)).toContain("破：无");
    // 空亡不列（1.11.0 起）：引擎内部照算（年支午在日柱的旬空里），结构表与成文输入里都不出现
    expect(chartA.natal.void.find((v) => v.basis === "day")!.hits.map((h) => h.position)).toEqual(["year"]);
    expect(s.groups.some((g) => g.key === "void")).toBe(false);
    expect(JSON.stringify(s)).not.toMatch(/空亡|落空|旬空|日空|年空/);
    expect(natalStructureLinesZh(s).join("\n")).not.toMatch(/空亡|落空/);
    // 禄 = 同五行地支（含刃），戊己随火；阴干刃按逆行（癸刃在亥）；不是通行十干禄的注明按主体系取法（站长 2026-12-04）
    expect(groupOf(s, "luRen").rows.map((r) => [r.labelZh, r.membersZh, r.sideZh])).toEqual([
      ["戊见午 · 禄（午是戊之羊刃，按课程口径论禄）", "年干戊 · 年支午", "家外"],
      ["戊见午 · 羊刃", "年干戊 · 年支午", "家外"],
      ["癸见亥 · 禄（亥是癸之羊刃，按课程口径论禄）", "月干癸 · 月支亥", "家外"],
      ["癸见亥 · 羊刃", "月干癸 · 月支亥", "家外"],
      ["己见午 · 禄", "时干己 · 年支午", "家外—家里"],
    ]);
  });

  it("虚构盘 B：自合、刑（丑戌未）、冲、穿、家里家外的库都列出；自合、天干五合不写化出的五行；空亡不列", () => {
    const s = buildNatalStructure(chartB);
    expect(groupOf(s, "selfCombine").rows.map((r) => r.labelZh)).toEqual(["丙戌自合（丙辛）", "壬午自合（壬丁）"]);
    expect(groupOf(s, "selfCombine").rows[0]).toMatchObject({ membersZh: "年柱丙戌：干丙（火，偏财）合支中辛（金，正印；中气）", sideZh: "家外", distanceZh: "同柱" });
    expect(groupOf(s, "selfCombine").rows[1]).toMatchObject({ membersZh: "日柱壬午：干壬（水，日主）合支中丁（火，正财；本气）", sideZh: "家里", distanceZh: "同柱" });
    // 合不论化：自合写出什么合什么并带两字各自的五行与十神；备注写情意（坐下藏财官的另注天干直接得到），不写五合化出的五行
    expect(groupOf(s, "selfCombine").rows.map((r) => r.noteZh)).toEqual(["财合印，合则有情", "身合财，合则有情；天干直接得到坐下的丁（财）、己（官），算轻松得财官"]);
    expect(JSON.stringify(groupOf(s, "selfCombine"))).not.toMatch(/五合属|化[木火土金水]/);
    const pun = groupOf(s, "punishment").rows.map((r) => r.labelZh);
    expect(pun).toContain("戌丑未三刑");
    expect(pun).toContain("戌丑刑");
    expect(groupOf(s, "punishment").rows.find((r) => r.labelZh === "戌丑刑")).toMatchObject({ membersZh: "年支戌 · 月支丑", sideZh: "家外", distanceZh: "相邻" });
    expect(groupOf(s, "clash").rows.map((r) => [r.labelZh, r.sideZh, r.distanceZh, r.statusZh])).toEqual([["丑未冲", "家外—家里", "隔一位", "生效"]]);
    expect(groupOf(s, "harm").rows.map((r) => [r.labelZh, r.distanceZh, r.statusZh])).toEqual([["丑午穿", "相邻", "生效"]]);
    expect(groupOf(s, "destruction").rows).toEqual([]);
    expect(groupOf(s, "hiddenCombine").rows).toEqual([]);
    // 六合、半合按主体系合而不化：名称不带五行（站长 2026-12-06 晚「六合、三合按主体系取法」）
    expect(groupOf(s, "tripleCombine").rows.map((r) => r.labelZh)).toEqual(["戌午半合"]);
    expect(groupOf(s, "sixCombine").rows.map((r) => [r.labelZh, r.sideZh])).toEqual([["午未合", "家里"]]);
    expect(s.groups.some((g) => g.key === "directional")).toBe(false);
    expect(groupOf(s, "stemCombine").rows.map((r) => [r.labelZh, r.sideZh])).toEqual([["丙辛合", "家外"], ["壬丁合", "家里"]]);
    const stemClash = groupOf(s, "stemClash").rows.map((r) => r.labelZh);
    expect(stemClash).toContain("丙壬冲");
    expect(stemClash).not.toContain("丁克辛");
    expect(groupOf(s, "luRen").rows.map((r) => r.labelZh)).toEqual(["丙见午 · 禄（午是丙之羊刃，按课程口径论禄）", "丙见午 · 羊刃", "丁见午 · 禄"]);
    // 墓库：家外戌（火）、丑（金），家里未（木）；原局刑冲即开
    const tomb = groupOf(s, "tomb").rows;
    expect(tomb.map((r) => [r.labelZh, r.membersZh, r.sideZh, r.statusZh])).toEqual([
      ["戌库（火之库）", "年支戌", "家外", "开"],
      ["丑库（金之库）", "月支丑", "家外", "开"],
      ["未库（木之库）", "时支未", "家里", "开"],
    ]);
    expect(tomb[0]!.noteZh).toContain("库中藏戊（七杀）、辛（正印）、丁（正财）");
    expect(tomb[1]!.noteZh).toContain("库中藏己（正官）、癸（劫财）、辛（正印）");
    expect(tomb[2]!.noteZh).toContain("库中藏己（正官）、丁（正财）、乙（伤官）");
    expect(s.groups.some((g) => g.key === "void")).toBe(false);
    expect(JSON.stringify(s)).not.toMatch(/空亡|落空|旬空/);
  });

  it("虚构盘：自合、冲、穿、墓库开闭、伏吟反吟都列出", () => {
    const c = chartOf(["壬午", "辛丑", "丙子", "甲午"]);
    const s = buildNatalStructure(c);
    expect(groupOf(s, "selfCombine").rows.map((r) => r.labelZh)).toEqual(["壬午自合（壬丁）", "甲午自合（甲己）"]);
    expect(groupOf(s, "selfCombine").rows[0]).toMatchObject({ membersZh: "年柱壬午：干壬（水，七杀）合支中丁（火，劫财；本气）", sideZh: "家外", distanceZh: "同柱" });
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
    const rows = flattenStructure(buildNatalStructure(chartA).groups);
    const self = rows.find((r) => r.groupZh === "自合")!;
    expect(self).toMatchObject({ labelZh: "无", groupStart: true, groupSize: 1 });
    const lr = rows.filter((r) => r.groupZh === "禄刃");
    expect(lr).toHaveLength(5);
    expect(lr[0]!.groupStart).toBe(true);
    expect(lr.slice(1).every((r) => !r.groupStart)).toBe(true);
    expect(rows.find((r) => r.labelZh === "亥寅合")!.stateZh).toBe("相邻 · 生效");
    expect(rows.find((r) => r.labelZh === "午寅半合")!.stateZh).toBe("隔一位 · 隔一柱，力弱");
  });
});

describe("逐月三栏：分栏", () => {
  const chartA = chartOf(["戊午", "癸亥", "庚寅", "己卯"], "male", { luck: LUCK_A });

  it("栏目按勾选项：财运 / 感情 / 事业中勾了哪几项出哪几栏，顺序固定", () => {
    expect(monthGridColumnsFor(["career", "health", "relationship"])).toEqual(["relationship", "career"]);
    expect(monthGridColumnsFor(["health"])).toEqual([]);
  });

  it("主题星宫：寅为财（财栏、感情栏男命叫妻星）；日支为夫妻宫；月支为事业宫；事业栏另看食伤", () => {
    const m = [{ position: "monthFlow", char: "辰", kind: "branch" as const }, { position: "day", char: "寅", kind: "branch" as const }];
    expect(columnReasons(chartA, "wealth", m)).toEqual(["财星寅"]);
    expect(columnReasons(chartA, "relationship", m)).toEqual(["妻星寅", "夫妻宫"]);
    expect(columnReasons(chartA, "career", m)).toEqual(["印星辰"]);
    expect(columnReasons(chartA, "career", [{ position: "month", char: "亥", kind: "branch" }, { position: "hour", char: "己", kind: "stem" }])).toEqual(["食伤亥", "事业宫", "印星己"]);
    const female = chartOf(["戊午", "癸亥", "庚寅", "己卯"], "female");
    expect(columnReasons(female, "relationship", [{ position: "monthFlow", char: "丁", kind: "stem" }])).toEqual(["夫星丁"]);
  });

  it("splitTriggersToColumns：一条引动可同时进几栏；动不到星宫的不进；流月命中按 topic 归栏", () => {
    const out = splitTriggersToColumns(chartA, [
      { labelZh: "申寅冲", members: [{ position: "monthFlow", char: "申", kind: "branch" }, { position: "day", char: "寅", kind: "branch" }] },
      { labelZh: "辛庚", members: [{ position: "monthFlow", char: "辛", kind: "stem" }, { position: "day", char: "庚", kind: "stem" }] },
      { labelZh: "戊癸合", members: [{ position: "monthFlow", char: "戊", kind: "stem" }, { position: "month", char: "癸", kind: "stem" }] },
      { labelZh: "另见：x", members: [], topic: "career" },
    ], ["wealth", "relationship", "career"]);
    expect(out.wealth).toEqual(["申寅冲 · 财星寅"]);
    expect(out.relationship).toEqual(["申寅冲 · 妻星寅、夫妻宫"]);
    expect(out.career).toEqual(["戊癸合 · 印星戊、食伤癸", "另见：x"]);
  });

  it("2027 戊申月：申寅冲进财、情两栏，月建干支与起止取引擎值；无引动的格写「平」；暗合提示列出合被冲、暗合被穿", () => {
    const facts = monthsOf(chartA, 2027).map(monthFactFromContext);
    const y = yearOf(chartA, 2027, "丙寅", "丁未");
    const g = buildMonthGridYear({ chart: chartA, year: y, facts, columns: ["wealth", "relationship", "career"] });
    expect(g.rows).toHaveLength(12);
    const shen = g.rows[6]!;
    expect(shen.ganzhi).toBe(facts[6]!.ganzhi);
    expect(shen.rangeZh).toBe(facts[6]!.rangeZh);
    expect(shen.ganzhi).toBe("戊申");
    // 流月不单断（站长 2026-12-04 定案）：这一年大运丙寅、流年丁未都没有冲穿刑破到寅或财星方向，流月申冲寅只记倾向
    expect(shen.cells.wealth!.triggersZh).toContain("申寅冲（流月支申—日支寅）（只看倾向：大运流年未同向引动） · 财星寅");
    expect(shen.cells.relationship!.triggersZh).toContain("申寅冲（流月支申—日支寅）（只看倾向：大运流年未同向引动） · 妻星寅、夫妻宫");
    expect(shen.hiddenNotesZh).toContain("原局亥寅合，本月流月申冲日支寅，合被冲动");
    expect(shen.hiddenNotesZh).toContain("原局午寅半合，本月流月申冲日支寅，合被冲动");
    // 同方一类不作「合被冲动」的提示（1.10.2 起口径调整）
    expect((shen.hiddenNotesZh ?? []).some((x) => /三会|半会/.test(x))).toBe(false);
    // 申亥穿（站长 2026-12-04 定案）：流月申与月支亥跨层，申一方力量不到位（亥在月令），不穿，不提示穿动暗合
    expect((shen.hiddenNotesZh ?? []).some((x) => x.indexOf("申穿") >= 0)).toBe(false);
    // 天干相克不进逐月（原局结构表里有）
    expect(g.rows.every((r) => Object.values(r.cells).every((c) => c!.triggersZh.every((t) => !/^.克/.test(t))))).toBe(true);
    // 丑月：丑午见面就穿，穿动原局午亥暗合
    expect(g.rows[11]!.ganzhi).toBe("癸丑");
    expect(hiddenCombineNotesOf(chartA, facts[11]!)).toContain("原局午亥暗合（丁壬、己甲），本月流月丑穿年支午，暗合被穿动");
    expect(monthGridCellLines(undefined)).toEqual({ triggers: [], textZh: "平", flat: true });
  });

  it("三合成局时不再重复列其中的半合、拱", () => {
    const facts = monthsOf(chartA, 2026).map(monthFactFromContext);
    const y = yearOf(chartA, 2026, "丙寅", "丙午");
    const g = buildMonthGridYear({ chart: chartA, year: y, facts, columns: ["wealth"] });
    const xu = g.rows[8]!;
    expect(xu.ganzhi).toBe("戊戌");
    expect(xu.cells.wealth!.triggersZh.some((t) => t.includes("三合") && t.endsWith("财星寅"))).toBe(true);
    expect(xu.cells.wealth!.triggersZh.some((t) => t.startsWith("戌午半合") || t.startsWith("戌寅拱"))).toBe(false);
  });
});

describe("逐月三栏：成文校验", () => {
  const chartA = chartOf(["戊午", "癸亥", "庚寅", "己卯"], "male", { luck: LUCK_A });
  const facts = monthsOf(chartA, 2027).map(monthFactFromContext);
  const y = yearOf(chartA, 2027, "丙寅", "丁未");
  const grid = buildMonthGridYear({ chart: chartA, year: y, facts, columns: ["wealth", "relationship"] });
  const idx = (mi: number) => monthRelationIndex(chartA, y, facts.find((f) => f.monthIndex === mi)!);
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

  it("说死的词只剔那一句（剔空该格只留引动），不连坐整年；有引动的格不写判写坏", () => {
    const v = acceptMonthGridOutput(out((mi) => (mi === 2 ? "这个月必定进财。留意开销。" : mi === 7 ? "这个月进财较多。" : "这个月钱上有进出，留意一下。"), "今年进财较多。钱路有动静。"), grid, idx);
    expect(v.headlineZh).toBe("钱路有动静。");
    expect(v.rows[1]!.cells.wealth!.textZh).toBe("留意开销。");
    expect(v.rows[6]!.cells.wealth!.textZh).toBe("");
    expect(v.rows[6]!.cells.wealth!.triggersZh.length).toBeGreaterThan(0);
    expect(v.rows[2]!.cells.wealth!.textZh).toBe("这个月钱上有进出，留意一下。");
    expect(() => acceptMonthGridOutput(out(() => undefined), grid, idx)).toThrow(/必须写一句意思/);
  });

  it("提到这一月没有的干支关系：那一句剔除，剔空只留引动", () => {
    const v = acceptMonthGridOutput(out((mi) => (mi === 7 ? "子卯刑，家里要吵。" : "申寅冲，夫妻宫动。留意沟通。")), grid, idx);
    expect(v.rows[6]!.cells.relationship!.triggersZh.length).toBeGreaterThan(0);
    expect(v.rows[6]!.cells.relationship!.textZh).toBe("");
    // 甲辰月：流月甲冲日干庚（财星甲）有引动；申寅冲不在该月关系里 → 剔掉那一句，留下后一句
    const jia = v.rows.find((r) => r.monthIndex === 3)!;
    expect(jia.ganzhi).toBe("甲辰");
    expect(jia.cells.wealth!.triggersZh.length).toBeGreaterThan(0);
    expect(jia.cells.wealth!.textZh).toBe("留意沟通。");
  });
});

describe("干支关系须有出处（validate）", () => {
  const chartA = chartOf(["戊午", "癸亥", "庚寅", "己卯"], "male", { luck: LUCK_A });
  const index = buildRelationIndex(chartA, []);

  it("认得几种写法：两三字 + 关系字、X 关系字 Y、干支自合", () => {
    expect(relationMentions("巳申合，卯冲酉，申子辰三合，壬午自合，子巳暗合").map((m) => [m.textZh, m.family])).toEqual([
      ["巳申合", "合"], ["申子辰三合", "三合"], ["子巳暗合", "暗合"], ["卯冲酉", "冲"], ["壬午自合", "自合"],
    ]);
    // 同为干、同为支才算；干支混写不算（「壬子」「辛酉合」）
    expect(relationMentions("壬子年柱，辛酉合伙")).toEqual([]);
  });

  it("原局有的关系能找到；三合之半可写成合；没有的找不到", () => {
    expect(unknownRelationMentions("亥寅合，午亥暗合，午寅合，戊癸合，午卯破", index)).toEqual([]);
    expect(unknownRelationMentions("子卯刑，寅申冲，午亥合，癸亥自合", index)).toEqual(["子卯刑", "寅申冲", "午亥合", "癸亥自合"]);
  });

  it("剔除提到无出处关系的句子；剔空判写坏；不给索引原样返回", () => {
    const r = stripUnknownRelationSentences("亥寅合，钱从家外来。子卯刑，家里不安。留意身体。", index);
    expect(r.textZh).toBe("亥寅合，钱从家外来。留意身体。");
    expect(r.removed).toEqual(["子卯刑，家里不安。"]);
    expect(() => cleanRelationText("x", "子卯刑。", index)).toThrow(/盘面上没有的干支关系/);
    expect(cleanRelationText("x", "子卯刑。", undefined)).toBe("子卯刑。");
  });

  it("全单索引含岁运：流年、大运与原局的关系也认", () => {
    const y = yearOf(chartA, 2027, "丙寅", "丁未");
    const withYear = buildRelationIndex(chartA, [y]);
    expect(unknownRelationMentions("丁癸冲", withYear)).toEqual([]);
    expect(unknownRelationMentions("午未合", withYear)).toEqual([]);
    expect(unknownRelationMentions("午未合", index)).toEqual(["午未合"]);
    expect(unknownRelationMentions("丁癸冲", index)).toEqual(["丁癸冲"]);
  });
});

describe("原局结构表：盲派口径（1.8.1）", () => {
  // 虚构盘：壬子 甲辰 丙午 乙未——年干壬与日干丙之间有月干甲（壬生甲、甲生丙），一路相生，不论壬丙冲
  const flow = chartOf(["壬子", "甲辰", "丙午", "乙未"]);
  // 虚构盘：丙子 庚寅 壬午 丙午——年干丙与日干壬之间是庚金，通不过去；日干壬与时干丙相邻；两条冲都列
  const noFlow = chartOf(["丙子", "庚寅", "壬午", "丙午"]);
  it("先列暗合、自合；天干有相生的字居中通过去时不论冲", () => {
    const s = buildNatalStructure(flow);
    expect(s.groups.slice(0, 2).map((g) => g.key)).toEqual(["hiddenCombine", "selfCombine"]);
    expect(groupOf(s, "stemClash").rows).toEqual([]);
    expect(groupOf(buildNatalStructure(noFlow), "stemClash").rows.map((r) => r.labelZh)).toEqual(["丙壬冲", "壬丙冲"]);
    for (const g of s.groups) for (const r of g.rows) expect(r.labelZh).not.toMatch(/克/);
  });
  it("隔两位的暗合、反吟不列；类别全列，没有的写「无」", () => {
    // 虚构盘：甲子 丁卯 丙辰 癸巳——年支子与时支巳暗合，隔两位，不列
    const s = buildNatalStructure(chartOf(["甲子", "丁卯", "丙辰", "癸巳"]));
    expect(groupOf(s, "hiddenCombine").rows).toEqual([]);
    const lines = natalStructureLinesZh(s);
    expect(lines).toContain("暗合：无");
    expect(s.groups).toHaveLength(ALL_KEYS.length);
  });
  it("库的引动照实写六合 / 半合 / 三合 / 拱 / 刑 / 冲", () => {
    // 虚构盘：丙戌 辛丑 壬午 丁未（午未六合挨着时支未库）
    const s = buildNatalStructure(chartOf(["丙戌", "辛丑", "壬午", "丁未"]));
    const notes = groupOf(s, "tomb").rows.map((r) => r.noteZh ?? "").join("|");
    expect(notes).toMatch(/六合/);
    expect(notes).not.toMatch(/[^六三半暗]合→/);
  });
});
