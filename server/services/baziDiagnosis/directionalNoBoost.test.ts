/**
 * 三会、半会不增力（站长 2026-12-06 取法裁定：三会不增力）：结构表只列示、逐月不算引动、规则层不作依据、
 * 成文提示写明、成文校验拦下「三会 / 半会 + 增力说法」。三合照旧。
 * 盘全部为自编四柱（虚构），由 shared/baziRules/testChart 的 chartOf 构造。
 */
import { describe, expect, it } from "vitest";
import { detectRelationsWithExternal, type PositionedPillar } from "../../../shared/bazi";
import { BAZI_PREDICATES } from "../../../shared/baziRules/predicates";
import { chartOf, yearOf } from "../../../shared/baziRules/testChart";
import type { BaziFactContext } from "../../../shared/baziRules/types";
import { BAZI_WRITING_RULINGS_ZH } from "./constants";
import { monthTriggersOf } from "./monthGrid";
import type { BaziMonthFact } from "./months";
import type { TimingPointBrief } from "./prompts";
import { buildNatalStructure, buildRelationIndex } from "./structure";
import { acceptTimingPointTexts, assertKnownRelations, cleanRelationText } from "./validate";
import { sanhuiBoostMentions } from "./workingChecks";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as never, branch: gz[1] as never });
const natalOf = (gz: readonly string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]!));

function run(name: keyof typeof BAZI_PREDICATES, ctx: BaziFactContext, args: unknown) {
  const d = BAZI_PREDICATES[name] as { schema: { parse: (x: unknown) => unknown }; evaluate: (c: BaziFactContext, a: unknown) => { ok: boolean; evidenceZh: string[] } };
  return d.evaluate(ctx, d.schema.parse(args));
}

/** 自编盘：申酉戌在年月日，三会到齐 */
const HUI = ["甲申", "癸酉", "丙戌", "己亥"] as const;

describe("结构表：三会、半会只列示", () => {
  it("申酉戌三会照列，只写有哪几个字，备注不增力；不标合后论力量", () => {
    const s = buildNatalStructure(chartOf([...HUI], "male"));
    const rows = s.groups.find((g) => g.key === "directional")!.rows;
    const tri = rows.find((r) => r.labelZh === "申酉戌三会")!;
    expect(tri).toBeDefined();
    expect(tri.noteZh).toBe("同类的字碰面，只列示，不增力");
    for (const r of rows) {
      expect(r.labelZh).not.toMatch(/[（(][木火土金水]/);
      expect(r.noteZh ?? "").not.toMatch(/论力量|成势|旺/);
    }
  });

  it("三会到齐不挡其中两字原有的穿：酉戌照样列在穿里", () => {
    const s = buildNatalStructure(chartOf([...HUI], "male"));
    const harm = s.groups.find((g) => g.key === "harm")!.rows.map((r) => r.labelZh);
    expect(harm).toContain("酉戌穿");
  });

  it("三合照旧：申子辰三合照列、带局的五行", () => {
    const s = buildNatalStructure(chartOf(["甲申", "丙子", "戊辰", "庚午"], "male"));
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
  it("成文口径写明三会、半会不增力，不再说三会成势", () => {
    expect(BAZI_WRITING_RULINGS_ZH).toContain("三会、半会不增力");
    expect(BAZI_WRITING_RULINGS_ZH).toContain("凑齐三会也不挡其中两字原有的穿、冲、刑");
    expect(BAZI_WRITING_RULINGS_ZH).not.toContain("三合、三会成势");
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

  it("正文剔掉把三会写成增力的句子，剔空判写坏；依据栏直接判写坏", () => {
    const chart = chartOf([...HUI], "male");
    const index = buildRelationIndex(chart, []);
    expect(cleanRelationText("t", "钱要守。申酉戌三会，金成势，钱有地方存。", index)).toBe("钱要守。");
    expect(() => cleanRelationText("t", "申酉戌三会，金成势。", index)).toThrow(/三会、半会不增力/);
    expect(() => assertKnownRelations("basisZh", "申酉戌三会成势", index)).toThrow(/三会、半会不增力/);
    expect(cleanRelationText("t", "申酉戌三会，只是同类的字碰面，不增力。", index)).toBe("申酉戌三会，只是同类的字碰面，不增力。");
  });

  it("应期点改写把三会写成增力：整条退回草稿", () => {
    const brief: TimingPointBrief = {
      id: "tp-1", year: 2027, whenZh: "丁未年戊申月", monthRangeZh: "8/8–9/7", datesZh: [], likelihood: "possible", sensitivity: "none",
      eventPoints: [], reasonPoints: [], eventZh: "这段时间钱的事留意。", reasonZh: "流月申动了原局的字。",
    };
    const bad = { id: "tp-1", year: 2027, whenZh: brief.whenZh, eventZh: "这段时间进账顺。", reasonZh: "申酉戌三会到齐，金成势。" };
    const r = acceptTimingPointTexts([brief], [bad]);
    expect(r.rejected).toHaveLength(1);
    expect(r.rejected[0]!.reasonZh).toMatch(/三会、半会写成增力/);
    expect(r.points[0]!.eventZh).toBe(brief.eventZh);
  });
});
