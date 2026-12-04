/**
 * 合解刑（站长 2026-12-04）。夹具为自编四柱（虚构）：
 * M（男）壬戌 丁未 甲午 庚午：未戌刑，但月支未与日支午相邻六合（午未合），被合住——平时不相刑。
 * N（男）甲戌 辛未 丙申 己亥：未戌刑，未、戌都没被合住——照常相刑。
 */
import { describe, expect, it } from "vitest";
import { chartOf } from "../baziRules/testChart";
import { BAZI_PREDICATES } from "../baziRules/predicates";
import type { BaziFactContext } from "../baziRules/types";
import { buildNatalStructure } from "../../server/services/baziDiagnosis/structure";
import { buildWorkingsRoute, buildWorkingsRouteSvg } from "../baziWorkingsRoute";

const M = chartOf(["壬戌", "丁未", "甲午", "庚午"], "male");
const N = chartOf(["甲戌", "辛未", "丙申", "己亥"], "male");
const punish = (c: typeof M) => c.natal.relations.branches.filter((r) => r.type === "punishment" && r.members.every((m) => m.char === "未" || m.char === "戌"));

function run(ctx: BaziFactContext, args: unknown) {
  const d = BAZI_PREDICATES.relation as unknown as { schema: { parse: (x: unknown) => unknown }; evaluate: (c: BaziFactContext, a: unknown) => { ok: boolean } };
  return d.evaluate(ctx, d.schema.parse(args)).ok;
}

describe("合解刑", () => {
  it("引擎：被合住的刑标不生效（combineResolved），附说明；没被合住的照常", () => {
    const m = punish(M)[0]!;
    expect(m.effective).toBe(false);
    expect(m.ineffectiveReason).toBe("combineResolved");
    expect(m.ineffectiveNote).toContain("被合住");
    const n = punish(N)[0]!;
    expect(n.effective).not.toBe(false);
  });

  it("结构表：照列不删，标「被合解 · 平时不论」", () => {
    const rows = buildNatalStructure(M).groups.find((g) => g.key === "punishment")!.rows;
    const r = rows.find((x) => x.labelZh.startsWith("未戌") || x.labelZh.startsWith("戌未"))!;
    expect(r.statusZh).toBe("被合解 · 平时不论");
    expect(r.noteZh).toContain("平时不相刑");
  });

  it("规则：原局层的刑类判断不再当作刑生效（includeIneffective 也不认）", () => {
    expect(run({ chart: M }, { types: ["punishment"], pairs: [["未", "戌"]], external: "none" })).toBe(false);
    expect(run({ chart: M }, { types: ["punishment"], pairs: [["未", "戌"]], external: "none", includeIneffective: true })).toBe(false);
    expect(run({ chart: N }, { types: ["punishment"], pairs: [["未", "戌"]], external: "none" })).toBe(true);
  });

  it("开库：原局两字相刑被合解，不刑开", () => {
    const tombs = buildNatalStructure(M).groups.find((g) => g.key === "tomb")!.rows;
    expect(tombs.some((t) => /未.*刑→开|戌.*刑→开/.test(t.noteZh ?? ""))).toBe(false);
    const nTombs = buildNatalStructure(N).groups.find((g) => g.key === "tomb")!.rows;
    expect(nTombs.some((t) => /刑→开/.test(t.noteZh ?? ""))).toBe(true);
  });

  it("路线图：灰色虚线，标「刑·被合解」", () => {
    const p = { year: "壬戌", month: "丁未", day: "甲午", hour: "庚午" };
    const e = buildWorkingsRoute(p, buildNatalStructure(M), null).edges.find((x) => x.kind === "resolved")!;
    expect(e.labelZh).toContain("刑·被合解");
    expect(buildWorkingsRouteSvg(p, buildNatalStructure(M), null)).toContain('stroke="#9a9a9a" stroke-width="1.5" stroke-dasharray="4 4"');
  });
});
