/**
 * 地支相合相邻优先（站长 2026-12-04）。夹具为自编四柱（虚构）：
 * Q（男）甲子 辛未 壬戌 丙午：月支未与时支午隔一柱午未合；午与相邻日支戌半合（寅午戌）——相邻优先，午未合力弱。
 * R（男）甲子 辛未 壬子 丙午：同样隔一柱午未合，但午与相邻日支子不合——午未合照常。
 */
import { describe, expect, it } from "vitest";
import { chartOf } from "../baziRules/testChart";
import { BAZI_PREDICATES } from "../baziRules/predicates";
import type { BaziFactContext } from "../baziRules/types";
import { buildNatalStructure } from "../../server/services/baziDiagnosis/structure";
import { buildWorkingsRoute, buildWorkingsRouteSvg } from "../baziWorkingsRoute";

const Q = chartOf(["甲子", "辛未", "壬戌", "丙午"], "male");
const R = chartOf(["甲子", "辛未", "壬子", "丙午"], "male");
const wuwei = (c: typeof Q) => c.natal.relations.branches.find((r) => r.type === "sixCombine" && r.members.some((m) => m.char === "午") && r.members.some((m) => m.char === "未"))!;
function run(ctx: BaziFactContext, args: unknown) {
  const d = BAZI_PREDICATES.relation as unknown as { schema: { parse: (x: unknown) => unknown }; evaluate: (c: BaziFactContext, a: unknown) => { ok: boolean } };
  return d.evaluate(ctx, d.schema.parse(args)).ok;
}

describe("地支相合相邻优先", () => {
  it("引擎：隔一柱的午未合被相邻的午戌半合抢先，标力弱；没有相邻对手的照常", () => {
    expect(wuwei(Q).distance).toBe("gap1");
    expect(wuwei(Q).weak).toBe(true);
    expect(wuwei(Q).weakNote).toContain("相邻优先");
    expect(wuwei(R).weak).toBeUndefined();
  });

  it("结构表标「隔一柱，力弱」；规则判断不当作强合（includeIneffective 才认）", () => {
    const row = buildNatalStructure(Q).groups.find((g) => g.key === "sixCombine")!.rows.find((r) => r.labelZh.startsWith("未午"))!;
    expect(row.statusZh).toBe("隔一柱，力弱");
    expect(run({ chart: Q }, { types: ["sixCombine"], pairs: [["午", "未"]], external: "none" })).toBe(false);
    expect(run({ chart: Q }, { types: ["sixCombine"], pairs: [["午", "未"]], external: "none", includeIneffective: true })).toBe(true);
    expect(run({ chart: R }, { types: ["sixCombine"], pairs: [["午", "未"]], external: "none" })).toBe(true);
  });

  it("路线图：细淡虚线，标「力弱」", () => {
    const p = { year: "甲子", month: "辛未", day: "壬戌", hour: "丙午" };
    const e = buildWorkingsRoute(p, buildNatalStructure(Q), null).edges.find((x) => x.kind === "weak")!;
    expect(e.labelZh).toContain("力弱");
    expect(buildWorkingsRouteSvg(p, buildNatalStructure(Q), null)).toContain('stroke="#9fc29a" stroke-width="1" stroke-dasharray="3 4"');
  });
});
