/**
 * 地支相合相邻优先（站长 2026-12-04）。夹具为自编四柱（虚构）：
 * Q（男）甲子 辛未 壬戌 丙午：月支未与时支午隔一柱午未合；午与相邻日支戌半合（寅午戌）——相邻优先，午未合力弱；
 *   未在月令仍有力，所以是「不稳定的合」（站长 2026-12-05）。
 * S（男）庚午 戊寅 甲戌 甲子：年支午与日支戌隔一柱半合，午与相邻月支寅另有半合——午戌半合力弱；两字都不在月令，不算不稳定。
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
const S = chartOf(["庚午", "戊寅", "甲戌", "甲子"], "male");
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

  it("结构表：有一字在月令的标「隔一柱，不稳定的合」；规则判断不当作强合（includeIneffective 才认）", () => {
    const row = buildNatalStructure(Q).groups.find((g) => g.key === "sixCombine")!.rows.find((r) => r.labelZh.startsWith("未午"))!;
    expect(wuwei(Q).unstable).toBe(true);
    expect(row.statusZh).toBe("隔一柱，不稳定的合");
    expect(run({ chart: Q }, { types: ["sixCombine"], pairs: [["午", "未"]], external: "none" })).toBe(false);
    expect(run({ chart: Q }, { types: ["sixCombine"], pairs: [["午", "未"]], external: "none", includeIneffective: true })).toBe(true);
    expect(run({ chart: R }, { types: ["sixCombine"], pairs: [["午", "未"]], external: "none" })).toBe(true);
  });

  it("路线图：不稳定的合画红褐色点划线，标「不稳定」", () => {
    const p = { year: "甲子", month: "辛未", day: "壬戌", hour: "丙午" };
    const e = buildWorkingsRoute(p, buildNatalStructure(Q), null).edges.find((x) => x.kind === "unstable")!;
    expect(e.labelZh).toContain("不稳定");
    expect(buildWorkingsRouteSvg(p, buildNatalStructure(Q), null)).toContain('stroke="#a8553a" stroke-width="1.4" stroke-dasharray="6 3 2 3"');
  });
  it("路线图：两字都不在月令的力弱之合仍画细淡虚线，标「力弱」", () => {
    const p = { year: "庚午", month: "戊寅", day: "甲戌", hour: "甲子" };
    const wx = S.natal.relations.branches.find((r) => r.weak && r.members.some((m) => m.char === "午") && r.members.some((m) => m.char === "戌"))!;
    expect(wx.unstable).toBeUndefined();
    const e = buildWorkingsRoute(p, buildNatalStructure(S), null).edges.find((x) => x.kind === "weak")!;
    expect(e.labelZh).toContain("力弱");
    expect(buildWorkingsRouteSvg(p, buildNatalStructure(S), null)).toContain('stroke="#9fc29a" stroke-width="1" stroke-dasharray="3 4"');
  });

  it("路线图：隔柱的天干相克画灰色虚线标「只论象」，不当做功线", () => {
    // 年干庚克日干甲，隔一柱
    const p = { year: "庚午", month: "戊寅", day: "甲戌", hour: "甲子" };
    const edges = buildWorkingsRoute(p, buildNatalStructure(S), null).edges;
    const x = edges.find((e) => e.kind === "xiang");
    expect(x?.labelZh).toContain("只论象");
    expect(edges.some((e) => e.kind === "ke" && e.nodes.join() === x!.nodes.join())).toBe(false);
  });
});
