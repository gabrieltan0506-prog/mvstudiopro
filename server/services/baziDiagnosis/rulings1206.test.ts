/**
 * 成文层对引擎 1.11.0 取法的承接：合不论化、岁运相合按十神写、食伤生财的判定、空亡不进成文输入与报告。
 * 夹具全部为自编四柱（虚构）：A（男）乙丑 丙戌 戊午 壬子；B（男）戊午 癸亥 庚寅 己卯；C（男）丙寅 庚子 甲午 乙亥。
 */
import { describe, expect, it } from "vitest";
import { chartOf, monthsOf, yearOf } from "../../../shared/baziRules/testChart";
import { flattenStructure } from "../../../client/src/components/guoxue/report/layout";
import { BAZI_WRITING_RULINGS_ZH, BAZI_YINYANG_JARGON_RE } from "./constants";
import { buildFrameInstructions, buildFramePayload, loneCharZh, virtualStemsPayload } from "./frame";
import { luckFactsOf } from "./outlook";
import type { BaziChartSummary } from "../../../shared/baziDiagnosis";
import { monthFactFromContext, monthRelationsForWriter } from "./months";
import { buildMonthInstructions, buildTopicInstructions, buildTopicPayload, flowFactsOf } from "./prompts";
import { buildNatalStructure, buildRelationIndex, externalRelationLinesZh, natalForWriter, natalStructureLinesZh } from "./structure";
import { assertCleanText, cleanRelationText } from "./validate";
import { fillCarrierHurtBy, fillVirtualBlockedBy } from "../../../shared/bazi";
import { stemTransformMentions, stripWorkingSentences, voidMentions, workingMentions } from "./workingChecks";

const A = chartOf(["乙丑", "丙戌", "戊午", "壬子"], "male", { birthYear: 1985, luck: [{ ganzhi: "乙酉", startYear: 2022 }] });
const B = chartOf(["戊午", "癸亥", "庚寅", "己卯"], "male");
const C = chartOf(["丙寅", "庚子", "甲午", "乙亥"], "male");
const VOID_RE = /空亡|旬空|落空|日空|年空/;
/** 最小摘要（只填成文输入会读的字段） */
const summaryFor = (chart: typeof A): BaziChartSummary => ({
  pillars: [], dayMaster: `${chart.dayMaster.stem}${chart.dayMaster.element}`, luckGanzhi: [], years: [], natalStructure: buildNatalStructure(chart),
} as unknown as BaziChartSummary);

describe("成文口径：新增三条写进每一类撰稿指令", () => {
  it("食伤生财的判定改为：未被穿坏、未被印合住才算；合官也算，一格两用", () => {
    expect(BAZI_WRITING_RULINGS_ZH).toContain("没有被原局的字穿坏、冲坏、刑坏，也没有被印合住，才算食伤生财");
    // 站长 2026-12-06 晚：轻的照写并提醒，重的写「受伤重」，不写「不算」
    expect(BAZI_WRITING_RULINGS_ZH).toContain("轻的照写这一路生财并提醒留意小波动，重的写「受伤重」");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("来合官杀也算，而且一格两用");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("被印合住的不去生财");
    // 旧说法「把官、印合走了就不算得财」已拿掉
    expect(BAZI_WRITING_RULINGS_ZH).not.toContain("把官、印合走了");
  });
  it("合不论化；岁运相合看十神；伤官合印两面都写；不写空亡", () => {
    expect(BAZI_WRITING_RULINGS_ZH).toContain("10. 合不论化");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("不写化出什么五行");
    // 自合得库（站长 2026-12-07）：坐下藏财官的照写轻松得财官；只有坐下不是财官的（如印与食伤）才不写「自合得财」
    expect(BAZI_WRITING_RULINGS_ZH).toContain("坐下所藏的是财、官的，天干直接得到，算轻松得财官");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("坐下所藏的不是财官的（如印与食伤同柱自合），只讲贵气");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("把相合的两个字各自的五行与十神写出来");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("食伤合官杀，有得");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("不等于职务提拔");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("财来合印，不利");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("官杀来合比劫，不利");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("岁运的印来合原局的食伤，两面都写、好的一面为主");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("两面都写");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("不写「印被合走」");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("12. 不写空亡");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("13. 虚透要写");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("等大运或流年填实");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("14. 穿、冲、刑照实写轻重");
    for (const text of [buildFrameInstructions(), buildTopicInstructions({ includeAdminOnly: false, includeMonthly: false }), buildMonthInstructions()]) {
      expect(text).toContain(BAZI_WRITING_RULINGS_ZH);
    }
  });
  it("报告框架指令：不再教模型把相合写成化出某五行、不再把合化当贵点", () => {
    const text = buildFrameInstructions();
    expect(text).not.toMatch(/丙辛化水|合化出来的财官印|化出某五行，如/);
    expect(text).not.toContain("chart.combinedElements");
    expect(text).not.toContain("chart.stemCombineElements");
    expect(text).toContain("chart.combineAffections");
    expect(text).toContain("不当作财路");
    expect(text).not.toContain("、空亡逐条列好");
  });
});

describe("原局结构表与成文输入：不带化出的五行、不带空亡", () => {
  it("自合一行写情意；天干五合只写两个字；没有空亡一组", () => {
    const s = buildNatalStructure(A);
    const self = s.groups.find((g) => g.key === "selfCombine")!.rows;
    expect(self.map((r) => [r.labelZh, r.noteZh])).toEqual([["丙戌自合（丙辛）", "印合伤官，合则有情；只讲贵气（学问、谈吐、名声），不作财路"]]);
    const sc = buildNatalStructure(C).groups.find((g) => g.key === "stemCombine")!.rows;
    expect(sc.map((r) => r.labelZh)).toEqual(["庚乙合"]);
    for (const c of [A, B, C]) {
      const st = buildNatalStructure(c);
      expect(st.groups.some((g) => g.key === "void")).toBe(false);
      const text = JSON.stringify(st.groups.filter((g) => g.key === "selfCombine" || g.key === "stemCombine")) + natalStructureLinesZh(st).filter((l) => /^(自合|天干五合)：/.test(l)).join("\n");
      expect(text).not.toMatch(/五合属|化[木火土金水]|[甲乙丙丁戊己庚辛壬癸]{2}合（[木火土金水]）/);
      expect(natalStructureLinesZh(st).join("\n")).not.toMatch(VOID_RE);
    }
  });

  it("旧单存的结构表里的空亡一组：成文输入不下发，报告表格不列", () => {
    const st = buildNatalStructure(B);
    const old = { groups: [...st.groups, { key: "void", familyZh: "空亡", titleZh: "空亡", rows: [{ labelZh: "日空（甲申旬）午未", membersZh: "年支午落空", sideZh: "家外", distanceZh: "—", statusZh: "落空" }] }] };
    expect(natalStructureLinesZh(old).join("\n")).not.toMatch(VOID_RE);
    expect(JSON.stringify(flattenStructure(old.groups))).not.toMatch(VOID_RE);
    expect(flattenStructure(old.groups).length).toBe(flattenStructure(st.groups).length);
  });

  it("交给模型的原局：没有 void、「待」里没有空亡、自合与天干五合没有五行字段；引擎内部字段照旧", () => {
    expect(B.natal.void.some((v) => v.hits.length > 0)).toBe(true);
    expect(B.natal.pending.some((p) => p.kind === "void")).toBe(true);
    const w = natalForWriter(B.natal) as unknown as Record<string, unknown>;
    expect("void" in w).toBe(false);
    expect((w.pending as Array<{ kind: string }>).some((p) => p.kind === "void")).toBe(false);
    expect(JSON.stringify(w)).not.toMatch(/"kind":"void"|"relation":"void"|voidBranches/);
    const wa = natalForWriter(A.natal) as unknown as { selfCombines: Array<Record<string, unknown>> };
    expect(wa.selfCombines).toHaveLength(1);
    expect("element" in wa.selfCombines[0]!).toBe(false);
    expect(A.natal.selfCombines[0]!.element).toBe("水"); // 内部字段不动
    const wc = natalForWriter(C.natal);
    expect(wc.relations.stems.filter((r) => r.type === "stemCombine").every((r) => !("element" in r))).toBe(true);
    expect(C.natal.relations.stems.find((r) => r.type === "stemCombine")!.element).toBe("金");
  });

  it("报告框架输入：给情意描述，不给化出的五行；缺的五行按字面算", () => {
    const years = [yearOf(A, 2030, "乙酉", "庚戌")];
    const fp = buildFramePayload({ gender: "male", span: "year3", topics: ["wealth"], chart: A, summary: summaryFor(A), years, background: [], byTopic: new Map() });
    expect(fp.chart.combineAffections).toEqual(["丙戌自合：印合伤官，合则有情；只讲贵气（学问、谈吐、名声），不作财路"]);
    expect("guardians" in fp.chart).toBe(false);
    const json = JSON.stringify(fp);
    expect(json).not.toMatch(/化水|合化|五合属|combinedElements|stemCombineElements|combinedZh/);
    expect(json).not.toMatch(VOID_RE);
    expect(json).not.toMatch(/voidBranches|"void"/);
    // D 盘字面没有水：照写缺（不因丙戌自合而「不缺」）
    const D = chartOf(["丙午", "甲午", "丙戌", "甲午"], "male", { birthYear: 1966 });
    const yd = [yearOf(D, 2030, null, "庚戌")];
    const fd = buildFramePayload({ gender: "male", span: "year3", topics: ["wealth"], chart: D, summary: summaryFor(D), years: yd, background: [], byTopic: new Map() });
    expect(fd.chart.missingElements).toContain("水");
  });

  it("岁运关系行：天干五合只写两个字", () => {
    const lines = externalRelationLinesZh(yearOf(A, 2030, null, "庚子"));
    expect(lines.some((l) => l.startsWith("乙庚合："))).toBe(true);
    expect(lines.join("\n")).not.toMatch(/[甲乙丙丁戊己庚辛壬癸]{2}合（[木火土金水]）/);
  });

  it("逐月事实下发前去掉空亡与相合的五行", () => {
    const f = monthFactFromContext(monthsOf(chartOf(["戊午", "癸亥", "庚寅", "己卯"], "male", { luck: [{ ganzhi: "丙寅", startYear: 2022 }] }), 2027)[0]!);
    const w = monthRelationsForWriter(f.relations) as Record<string, unknown>;
    expect("void" in w).toBe(false);
    expect(JSON.stringify(w)).not.toMatch(/voidBranches/);
    const withSelf = monthRelationsForWriter({ ...(f.relations as Record<string, unknown>), selfCombines: [{ ganzhi: "丙戌", element: "水" }], relations: { stems: [{ type: "stemCombine", members: [], element: "金" }], branches: [] } }) as { selfCombines: Array<Record<string, unknown>>; relations: { stems: Array<Record<string, unknown>> } };
    expect(withSelf.selfCombines).toEqual([]);
    expect("element" in withSelf.relations.stems[0]!).toBe(false);
  });
});

describe("各年的岁运判定行（财运、事业两项）", () => {
  const summaryOf = (_years: ReturnType<typeof yearOf>[]) => summaryFor(A);
  it("庚来：食神合官（有得）＋ 算食伤生财（一格两用）；辛来：两面都写 ＋ 不算；酉来：不算", () => {
    expect(flowFactsOf(A, "wealth", yearOf(A, 2030, null, "庚子")).flowFactsZh!.slice(0, 2)).toEqual([
      "流年干庚合年干乙：食神合官——有得：进大单位、被认可、管事增多、有进账；不等于职务提拔，提拔要另看印到的年份",
      "流年干庚（食神）到：合年干乙（正官），食伤合官，同时生财，一格两用——算食伤生财",
    ]);
    const xin = flowFactsOf(A, "career", yearOf(A, 2031, null, "辛亥")).flowFactsZh!;
    expect(xin[0]).toContain("伤官合印——好的一面：才华被文凭、规矩管着，用在正路上；要留意的一面：才华被压一下，说话留余地");
    expect(xin[1]).toContain("这一年这一路不去生财");
    expect(xin.join("")).not.toContain("不算");
    expect(xin.join("")).not.toMatch(/印被合走(?!」)/);
    // 重的写「受伤重」，不写「不算」
    const you = flowFactsOf(A, "wealth", yearOf(A, 2029, null, "己酉")).flowFactsZh!;
    expect(you[0]).toBe("流年支酉（伤官）到：被戌克（火土燥，论穿），受伤重——这一路生财受伤重，留意破财");
    expect(you.join("")).not.toContain("不算");
  });
  it("相合读法、食伤生财只附在财运、事业；原局两边相当的偏向各项都附；只写原局时不给", () => {
    const y = yearOf(A, 2030, null, "庚子");
    const health = flowFactsOf(A, "health", y).flowFactsZh!;
    expect(health.some((l) => /食伤|合年干/.test(l))).toBe(false);
    // 原局丑午（年、日）两边相当：庚（金）给丑一方添力
    expect(health).toEqual(["原局年支丑、日支午相穿，两边相当；流年干庚到，给丑一方（金）添力——这一年偏向丑，午一方受伤，要留意"]);
    expect(flowFactsOf(undefined, "wealth", y)).toEqual({});
    expect(flowFactsOf(A, "wealth", y, true)).toEqual({});
    // 地支的食伤来冲原局：不再待定不下发，力量不占上风的写「受伤重」
    const F = chartOf(["甲寅", "丙寅", "戊午", "壬子"], "male");
    expect(flowFactsOf(F, "wealth", yearOf(F, 2028, null, "戊申")).flowFactsZh![0]).toBe("流年支申（食神）到：与年支寅相冲，受伤重——这一路生财受伤重，留意破财");
  });
  it("进勾选项输入的 yearHits；指令里说明照它写、不单独当依据", () => {
    const years = [yearOf(A, 2030, null, "庚子"), yearOf(A, 2031, null, "辛亥")];
    const p = buildTopicPayload({ topic: "wealth", gender: "male", span: "year3", summary: summaryOf(years), years, hits: [], includeAdminOnly: false, chart: A });
    expect(p.yearHits[0]!.flowFactsZh).toHaveLength(3);
    expect(p.yearHits[1]!.flowFactsZh!.some((l) => l.includes("不去生财"))).toBe(true);
    const none = buildTopicPayload({ topic: "wealth", gender: "male", span: "year3", summary: summaryOf(years), years, hits: [], includeAdminOnly: false });
    expect("flowFactsZh" in none.yearHits[0]!).toBe(false);
    expect(JSON.stringify(p)).not.toMatch(VOID_RE);
    const text = buildTopicInstructions({ includeAdminOnly: false, includeMonthly: false });
    expect(text).toContain("flowFactsZh");
    expect(text).toContain("不单独当作这一年有事的依据");
  });
});

describe("成文校验：把相合写成化、写了空亡的句子按句剔掉", () => {
  it("识别自合、天干五合论化的写法；地支的合不查", () => {
    expect(stemTransformMentions("丙辛合化水，是这张盘的财。")).toEqual(["丙辛合化水"]);
    expect(stemTransformMentions("丙戌自合，丙辛化出水来。").length).toBeGreaterThan(0);
    expect(stemTransformMentions("丁壬相合，日子久了化成木。").length).toBeGreaterThan(0);
    expect(stemTransformMentions("丙戌自合化出财，轻松稳定。").length).toBeGreaterThan(0);
    expect(stemTransformMentions("丙戌自合，印合伤官，合则有情。")).toEqual([]);
    expect(stemTransformMentions("巳申合化水。")).toEqual([]);
    expect(stemTransformMentions("这两年变化大，化解法另详析。")).toEqual([]);
  });
  it("识别空亡一类的说法；平常话里的「落空」不算", () => {
    expect(voidMentions("未支落空，早年虚。")).toEqual(["未支落空", "早年虚"]);
    expect(voidMentions("早年虚，后来才稳。")).toEqual(["早年虚"]);
    // 「未」是否定词时不算地支：「计划未落空」是平常话
    expect(voidMentions("这笔钱未落空，计划也未落空。")).toEqual([]);
    expect(voidMentions("年干乙虚透（等大运或流年填实）。")).toEqual([]);
    expect(voidMentions("时支未落空亡，要等运来填实。").length).toBeGreaterThan(0);
    expect(voidMentions("年支午逢旬空。")).toEqual(["旬空"]);
    expect(voidMentions("这一年计划容易落空，合同多看一遍。")).toEqual([]);
    expect(voidMentions("虚透，没有出处，等运岁来填实。")).toEqual([]);
  });
  it("按句剔：只剔出问题的那一句，别的留着；整段都是就判写坏", () => {
    const text = "丙戌自合，印合伤官，谈吐好。丙辛合化水，财就有了。未支落空，早年虚。钱上要自己守。";
    expect(workingMentions(text, {}).length).toBe(3);
    expect(stripWorkingSentences(text, {}).textZh).toBe("丙戌自合，印合伤官，谈吐好。钱上要自己守。");
    const index = buildRelationIndex(A, []);
    expect(cleanRelationText("做功", text, index)).toBe("丙戌自合，印合伤官，谈吐好。钱上要自己守。");
    expect(() => cleanRelationText("做功", "乙庚合化金。", buildRelationIndex(C, []))).toThrow(/合不论化/);
  });
});

describe("贵点只取孤字（站长裁定）", () => {
  it("框架输入下发孤字；没有孤字写无；提示词不再把自合、相合、伤官配印当贵点", () => {
    // 客户版按五行白话说（站长 2026-12-10），不写独阴、唯一的阴这类说法
    const lone = loneCharZh(chartOf(["甲寅", "丙寅", "甲午", "丙子"], "male"));
    expect(lone).toBe("时支子：不计日主，只有子一个水，其余六字都是木、火");
    expect(lone).not.toMatch(BAZI_YINYANG_JARGON_RE);
    expect(() => assertCleanText("贵点", "按五行看只有申是金，是唯一的阴。")).toThrow(/阴阳术语/);
    expect(() => assertCleanText("贵点", "这张盘独阳，层次高。")).toThrow(/阴阳术语/);
    expect(() => assertCleanText("贵点", "时支子是这张盘的孤字。")).toThrow(/阴阳术语/);
    expect(() => assertCleanText("贵点", "整张盘木火一片，只有申一个金，这个字决定能走多高。")).not.toThrow();
    expect(loneCharZh(chartOf(["丁未", "丙午", "甲午", "丙寅"], "male"))).toBe("无（不计日主，七个字都是木、火、燥土，没有金水；层次不靠单独一个字定）");
    const fp = buildFramePayload({ gender: "male", span: "year3", topics: ["wealth"], chart: A, summary: summaryFor(A), years: [yearOf(A, 2030, null, "庚戌")], background: [], byTopic: new Map() });
    expect(typeof fp.chart.loneChar).toBe("string");
    const text = buildFrameInstructions();
    expect(text).toContain("nameZh 写「决定能走多高的那个关键」（对客户不写「孤字」）");
    expect(text).toContain("贵点只取阴阳失衡、我家独有的孤字");
    expect(text).not.toMatch(/贵点是自合、相合时|伤官配印优先列为贵点/);
  });
});

describe("虚透要写何时填实；往后大势附大运层的判定", () => {
  it("报告框架输入：原局虚透的天干带「等大运或流年填实」，列出本报告年份里的填实之年", () => {
    // V 盘年干乙虚透：2022 壬寅（寅是乙的禄）照算填实
    const V = chartOf(["乙巳", "丙午", "戊午", "丁巳"], "male");
    const vy = [yearOf(V, 2022, null, "壬寅"), yearOf(V, 2026, null, "丙午")];
    expect(virtualStemsPayload(V, vy)).toEqual({ virtualStems: ["年干乙：虚透（等大运或流年填实）；本报告年份里填实：2022年壬寅（流年支寅，得禄）"] });
    expect(virtualStemsPayload(V, [vy[1]!])).toEqual({ virtualStems: ["年干乙：虚透（等大运或流年填实）；本报告年份里没有填实的年份"] });
    // A 盘年干乙虚透：寅、卯、辰、未到都被原局暗合、合住、冲（第一关不过），一年都不算填实
    const years = [yearOf(A, 2022, null, "壬寅"), yearOf(A, 2023, null, "癸卯"), yearOf(A, 2024, null, "甲辰"), yearOf(A, 2027, null, "丁未")];
    expect(virtualStemsPayload(A, years)).toEqual({ virtualStems: ["年干乙：虚透（等大运或流年填实）；本报告年份里没有填实的年份"] });
  });
  it("各年 flowFactsZh 带填实一行", () => {
    const V = chartOf(["乙巳", "丙午", "戊午", "丁巳"], "male");
    expect(flowFactsOf(V, "relationship", yearOf(V, 2022, null, "壬寅")).flowFactsZh).toContain("流年支寅到：年干乙原本虚透，这一年得禄填实");
    // 第一关：来的字被原局冲、穿、合住的不算填实
    expect((flowFactsOf(A, "relationship", yearOf(A, 2027, null, "丁未")).flowFactsZh ?? []).some((l) => l.includes("填实"))).toBe(false);
    expect(fillVirtualBlockedBy({ type: "fill", stemPosition: "year", stem: "乙", by: { position: "annual", char: "未" }, via: "realRoot" }, yearOf(A, 2027, null, "丁未"))).toBe("被年支丑冲");
    const W = chartOf(["乙酉", "丙子", "戊午", "壬申"], "male");
    expect(fillVirtualBlockedBy({ type: "fill", stemPosition: "year", stem: "乙", by: { position: "annual", char: "未" }, via: "realRoot" }, yearOf(W, 2027, null, "丁未"))).toBe("被月支子穿");
  });
  it("第三关：填实那一年同年承载（家里的比、印）被岁运冲穿刑坏的，写见根但填不实；承载悬殊强、穿错方向、起运前月柱都不算", () => {
    // 先前的夹具在第二关就遇子卯穿，另取无子原局单独覆盖第三关。
    const withZi = chartOf(["乙亥", "庚子", "戊午", "壬子"], "male");
    expect(fillVirtualBlockedBy({ type: "fill", stemPosition: "year", stem: "乙", by: { position: "annual", char: "卯" }, via: "realRoot" }, yearOf(withZi, 2023, "甲子", "癸卯"))).toBe("被月支子穿");
    // 乙亥 辛亥 戊午 癸亥：日支午（正印）是承载、火只有它一个。2023 癸卯卯（乙之禄）到；同年大运子冲日支午——承载受伤，填不实
    const H = chartOf(["乙亥", "辛亥", "戊午", "癸亥"], "male");
    const hurt = yearOf(H, 2023, "甲子", "癸卯");
    expect(fillCarrierHurtBy(H, hurt)).toBe("日支午被大运支子冲");
    const lines = flowFactsOf(H, "relationship", hurt).flowFactsZh!;
    expect(lines).toContain("流年支卯到：年干乙原本虚透，这一年见根，但同年承载受伤（日支午被大运支子冲），填不实");
    expect(lines.join("")).not.toMatch(/不算|得禄填实/);
    expect(virtualStemsPayload(H, [hurt]).virtualStems![0]).toBe("年干乙：虚透（等大运或流年填实）；本报告年份里没有填实的年份；见根但同年承载受伤、填不实：2023年癸卯（流年支卯见根，但日支午被大运支子冲）");
    expect(fillCarrierHurtBy(H, yearOf(H, 2023, null, "癸卯"))).toBe(null);
    // 承载一方悬殊地强（日支午之外月午、时巳都是火）：大运子冲午，承载不受伤
    const V = chartOf(["乙巳", "丙午", "戊午", "丁巳"], "male");
    expect(fillCarrierHurtBy(V, yearOf(V, 2022, "甲子", "壬寅"))).toBe(null);
    // 穿分方向：承载是穿的一方（to 不是承载）不算受伤
    const harmOut = { relations: { branches: [{ type: "harm", effective: true, conditionStatus: "holds", to: "annual", members: [{ position: "day", char: "午" }, { position: "annual", char: "丑" }] }] } };
    expect(fillCarrierHurtBy(H, harmOut as never)).toBe(null);
    const harmIn = { relations: { branches: [{ type: "harm", effective: true, conditionStatus: "holds", to: "day", members: [{ position: "day", char: "午" }, { position: "annual", char: "丑" }] }] } };
    expect(fillCarrierHurtBy(H, harmIn as never)).toBe("日支午被流年支丑穿");
    // 起运之前月柱当大运：大运层的子就是原局月支，不当作来的字
    const pre = { monthAsLuck: { ganzhi: "庚子" }, relations: { branches: [{ type: "sixClash", effective: true, members: [{ position: "day", char: "午" }, { position: "luck", char: "子" }] }] } };
    expect(fillCarrierHurtBy(withZi, pre as never)).toBe(null);
  });

  it("往后大势：每段只附大运那一层的判定，不带年份", () => {
    const y = yearOf(A, 2030, "庚辰", "丙午");
    const f = luckFactsOf(A, [y], { fromYear: 2030, toYear: 2030, luckGanzhi: "庚辰" }).luckFactsZh!;
    expect(f[0]).toBe("大运干庚合年干乙：食神合官——有得：进大单位、被认可、管事增多、有进账；不等于职务提拔，提拔要另看印到的年份");
    expect(f.join("")).not.toMatch(/流年|20\d\d/);
    expect(luckFactsOf(undefined, [y], { fromYear: 2030, toYear: 2030, luckGanzhi: "庚辰" })).toEqual({});
  });
});
