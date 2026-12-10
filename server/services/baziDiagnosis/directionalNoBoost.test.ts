/**
 * 三会、半会：1.10.1 起不增力（逐月不算引动、规则层不作依据）；1.10.2 起报告一律不列（口径调整）——
 * 结构表、图表、逐月表与成文输入都不出现，成文提示写明不得写，成文校验拦下「三会」「半会」字样。三合照旧。
 * 盘全部为自编四柱（虚构），由 shared/baziRules/testChart 的 chartOf 构造。
 */
import { describe, expect, it } from "vitest";
import { detectRelationsWithExternal, type PositionedPillar } from "../../../shared/bazi";
import { BAZI_PREDICATES } from "../../../shared/baziRules/predicates";
import { chartOf, monthsOf, yearOf } from "../../../shared/baziRules/testChart";
import type { BaziFactContext } from "../../../shared/baziRules/types";
import { buildBranchForceSvg, buildHouseSvg, combinedFromStructure, strongPairRelations } from "../../../shared/baziReportCharts";
import { buildWorkingsRoute, buildWorkingsRouteSvg } from "../../../shared/baziWorkingsRoute";
import { flattenStructure } from "../../../client/src/components/guoxue/report/layout";
import { BAZI_STYLE_GUIDE_ZH, BAZI_WRITING_RULINGS_ZH } from "./constants";
import { buildMonthGridYear, hiddenCombineNotesOf, monthTriggersOf } from "./monthGrid";
import { monthFactFromContext, type BaziMonthFact } from "./months";
import type { TimingPointBrief } from "./prompts";
import { buildNatalStructure, buildRelationIndex, externalRelationLinesZh, natalForWriter, natalStructureLinesZh } from "./structure";
import { acceptTimingPointTexts, assertCleanText, assertKnownRelations, cleanRelationText } from "./validate";
import { sanhuiBoostMentions, sanhuiWordMentions } from "./workingChecks";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as never, branch: gz[1] as never });
const natalOf = (gz: readonly string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]!));

function run(name: keyof typeof BAZI_PREDICATES, ctx: BaziFactContext, args: unknown) {
  const d = BAZI_PREDICATES[name] as { schema: { parse: (x: unknown) => unknown }; evaluate: (c: BaziFactContext, a: unknown) => { ok: boolean; evidenceZh: string[] } };
  return d.evaluate(ctx, d.schema.parse(args));
}

/** 报告一律不得出现的字样 */
const BANNED = /三会|半会|三會|半會/;

/** 自编盘：申酉戌在年月日，三会到齐 */
const HUI = ["甲申", "癸酉", "丙戌", "己亥"] as const;

describe("结构表：不列三会、半会", () => {
  it("申酉戌到齐：结构表没有这一类，整张表不出现三会、半会字样", () => {
    const s = buildNatalStructure(chartOf([...HUI], "male"));
    expect(s.groups.some((g) => g.key === "directional")).toBe(false);
    expect(JSON.stringify(s)).not.toMatch(BANNED);
    expect(natalStructureLinesZh(s).join("\n")).not.toMatch(BANNED);
  });

  it("三会到齐不挡其中两字原有的穿：酉戌照样列在穿里", () => {
    const s = buildNatalStructure(chartOf([...HUI], "male"));
    const harm = s.groups.find((g) => g.key === "harm")!.rows.map((r) => r.labelZh);
    expect(harm).toContain("酉戌穿");
  });

  it("三合照旧：申子辰三合照列、带局的五行", () => {
    const s = buildNatalStructure(chartOf(["甲申", "丙子", "戊辰", "庚辰"], "male"));
    expect(s.groups.find((g) => g.key === "tripleCombine")!.rows.map((r) => r.labelZh)).toContain("申子辰三合（水局）");
  });
});

describe("逐月三栏：只有三会、半会的格为平", () => {
  const natal = natalOf(["甲寅", "庚午", "甲寅", "庚午"]);
  const factOf = (flow: string): BaziMonthFact => ({ relations: { relations: detectRelationsWithExternal(natal, [P("monthFlow", flow)]) } } as unknown as BaziMonthFact);

  it("流月辰与原局寅只有半会：不算引动", () => {
    const f = factOf("戊辰");
    const types = (f.relations as unknown as { relations: { branches: { type: string }[] } }).relations.branches.map((r) => r.type);
    expect(types).toContain("halfDirectional");
    expect(monthTriggersOf(f)).toEqual([]);
  });

  it("三合照旧：流月戌与原局寅午凑成三合，照列引动", () => {
    const labels = monthTriggersOf(factOf("戊戌")).map((t) => t.labelZh);
    expect(labels.some((l) => l.indexOf("三合") >= 0)).toBe(true);
  });
});

describe("规则层：三会、半会不作依据", () => {
  it("relation 写三会、半会一律不认；三合照认", () => {
    const ctx = { chart: chartOf([...HUI], "male") };
    expect(run("relation", ctx, { types: ["directionalCombine"] }).ok).toBe(false);
    expect(run("relation", ctx, { types: ["halfDirectional"], includeIneffective: true }).ok).toBe(false);
    expect(run("relation", ctx, { types: ["harm"], pairs: [["酉", "戌"]] }).ok).toBe(true);
    const san = { chart: chartOf(["甲申", "丙子", "戊辰", "庚午"], "male") };
    expect(run("relation", san, { types: ["tripleCombine"] }).ok).toBe(true);
  });

  it("formationAcrossLayers：岁运补齐三会不认，补齐三合照认", () => {
    // 原局寅午，大运戌补齐寅午戌三合；原局寅、大运卯、流年辰补齐寅卯辰三会
    const c = chartOf(["甲寅", "庚午", "甲寅", "庚午"], "male", { luck: [{ ganzhi: "丙戌", startYear: 2030 }], birthYear: 2000 });
    const y = { chart: c, year: yearOf(c, 2030, "丙戌", "庚辰") };
    expect(run("formationAcrossLayers", y, { types: ["tripleCombine"] }).ok).toBe(true);
    const c2 = chartOf(["甲寅", "庚午", "甲寅", "庚午"], "male", { luck: [{ ganzhi: "丁卯", startYear: 2030 }], birthYear: 2000 });
    const y2 = { chart: c2, year: yearOf(c2, 2030, "丁卯", "庚辰") };
    expect(run("formationAcrossLayers", y2, { types: ["directionalCombine"] }).ok).toBe(false);
    expect(run("formationAcrossLayers", y2, {}).ok).toBe(false);
  });
});

describe("成文提示与校验", () => {
  it("成文口径明确要求不得写三会、半会；不再说三会成势", () => {
    expect(BAZI_WRITING_RULINGS_ZH).toContain("不得写三会、半会");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("不挡其中两字原有的穿、冲、刑");
    expect(BAZI_WRITING_RULINGS_ZH).not.toContain("三合、三会成势");
    expect(BAZI_WRITING_RULINGS_ZH).not.toContain("只照列");
    expect(BAZI_STYLE_GUIDE_ZH).toContain("不得写三会、半会");
  });

  it("sanhuiWordMentions：三会、半会（简繁）一律查出；三合、半合不查", () => {
    expect(sanhuiWordMentions("申酉戌三会，只是同类的字碰面。")).toEqual(["三会"]);
    expect(sanhuiWordMentions("寅卯半会；巳午未三會；子丑半會。")).toEqual(["半会", "三會", "半會"]);
    expect(sanhuiWordMentions("寅午戌三合火局，午戌半合。")).toEqual([]);
    expect(() => assertCleanText("t", "这里有寅卯半会。")).toThrow(/报告不写三会、半会/);
  });

  it("sanhuiBoostMentions：三会 / 半会 + 成势、旺、有地方存、开销大、责任重等拦下；否定说法与三合不拦", () => {
    for (const t of [
      "申酉戌三会，金成势，钱有地方存。",
      "寅卯半会，木连成一片。",
      "亥子丑会成水局，进账有固定来路。",
      "巳午未三会，同类的人旺，开销大，要防破财。",
      "申酉戌三会到齐，这几年责任重、压力加重。",
    ]) expect(sanhuiBoostMentions(t).length).toBeGreaterThan(0);
    for (const t of [
      "申酉戌三会，只是同类的字碰面，不增力。",
      "寅卯半会照列，原局是什么力量就是什么力量，不因此成势。",
      "寅午戌三合火局成势，钱进得顺。",
      "酉戌穿，钱上有破耗。",
    ]) expect(sanhuiBoostMentions(t)).toEqual([]);
  });

  it("正文提到三会、半会的句子一律剔掉（不论写不写增力），剔空判写坏；依据栏直接判写坏", () => {
    const chart = chartOf([...HUI], "male");
    const index = buildRelationIndex(chart, []);
    // 关系索引不登记这一类
    expect(index.entries.some((e) => e.families.some((f) => f === "会" || f === "三会" || f === "半会"))).toBe(false);
    expect(cleanRelationText("t", "钱要守。申酉戌三会，金成势，钱有地方存。", index)).toBe("钱要守。");
    expect(cleanRelationText("t", "钱要守。申酉戌三会，只是同类的字碰面，不增力。", index)).toBe("钱要守。");
    expect(cleanRelationText("t", "钱要守。这里还有个半会。", index)).toBe("钱要守。");
    expect(() => cleanRelationText("t", "申酉戌三会，金成势。", index)).toThrow(/三会/);
    expect(() => cleanRelationText("t", "这里还有个半会。", index)).toThrow(/报告不写三会、半会/);
    expect(() => assertKnownRelations("basisZh", "申酉戌三会", index)).toThrow(/三会/);
  });

  it("应期点改写写到三会：整条退回草稿", () => {
    const brief: TimingPointBrief = {
      id: "tp-1", year: 2027, whenZh: "丁未年戊申月", monthRangeZh: "8/8–9/7", datesZh: [], likelihood: "possible", sensitivity: "none",
      eventPoints: [], reasonPoints: [], eventZh: "这段时间钱的事留意。", reasonZh: "流月申动了原局的字。",
    };
    const bad = { id: "tp-1", year: 2027, whenZh: brief.whenZh, eventZh: "这段时间进账顺。", reasonZh: "申酉戌三会到齐，金成势。" };
    const r = acceptTimingPointTexts([brief], [bad]);
    expect(r.rejected).toHaveLength(1);
    expect(r.rejected[0]!.reasonZh).toMatch(/写了三会、半会/);
    const plain = acceptTimingPointTexts([brief], [{ ...bad, eventZh: "这段时间钱的事留意。", reasonZh: "原局申酉戌三会。" }]);
    expect(plain.rejected).toHaveLength(1);
    expect(r.points[0]!.eventZh).toBe(brief.eventZh);
  });
});

describe("输出层：原局含同方两三字的盘，结构表、图表、逐月输出都不出现三会、半会", () => {
  // 自编盘（虚构）：申酉戌三字到齐、另有寅卯相连（日支寅、时支卯）
  const charts = [
    { nameZh: "申酉戌到齐", gz: ["甲申", "癸酉", "丙戌", "己亥"] },
    { nameZh: "寅卯相连＋辰", gz: ["戊辰", "甲寅", "甲寅", "丁卯"] },
    { nameZh: "申酉两字", gz: ["庚申", "乙酉", "壬子", "庚子"] },
  ] as const;
  for (const c of charts) {
    it(c.nameZh, () => {
      const chart = chartOf([...c.gz], "male", { luck: [{ ganzhi: "丁卯", startYear: 2025 }], birthYear: 1990 });
      // 引擎内部照识别（供防误判）
      expect(chart.natal.relations.branches.some((r) => r.type === "directionalCombine" || r.type === "halfDirectional")).toBe(true);
      const s = buildNatalStructure(chart);
      const pillars = { year: c.gz[0], month: c.gz[1], day: c.gz[2], hour: c.gz[3] };
      const out: string[] = [
        JSON.stringify(s),
        natalStructureLinesZh(s).join("\n"),
        JSON.stringify(flattenStructure(s.groups)),
        JSON.stringify(flattenStructure([...s.groups, { key: "directional", familyZh: "地支合", titleZh: "三会 / 半会", rows: [{ labelZh: "寅卯半会", membersZh: "日支寅 · 时支卯", sideZh: "家里", distanceZh: "相邻", statusZh: "生效" }] }])),
        JSON.stringify(natalForWriter(chart.natal)),
        buildWorkingsRouteSvg(pillars, s, null),
        JSON.stringify(buildWorkingsRoute(pillars, s, null)),
        buildBranchForceSvg(pillars, s),
        buildHouseSvg(pillars, {}, combinedFromStructure(s)),
        strongPairRelations(s).join("\n"),
      ];
      for (const year of [2025, 2026]) {
        const y = yearOf(chart, year, "丁卯", year === 2025 ? "乙巳" : "丙午");
        out.push(externalRelationLinesZh(y).join("\n"));
        const facts = monthsOf(chart, year).map(monthFactFromContext);
        out.push(JSON.stringify(facts));
        for (const f of facts) {
          out.push(JSON.stringify(monthTriggersOf(f)));
          out.push(hiddenCombineNotesOf(chart, f).join("\n"));
        }
        out.push(JSON.stringify(buildMonthGridYear({ chart, year: y, facts, columns: ["wealth", "relationship", "career"] })));
      }
      for (const text of out) expect(text).not.toMatch(BANNED);
    });
  }
});
