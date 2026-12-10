/**
 * 规则层对引擎 1.9.0 新定取法的承接（站长 2026-12-04 定案）。夹具为自造盘（虚构）。
 */
import { describe, expect, it } from "vitest";
import { buildBaziChart, getYearsContext } from "../bazi";
import { BAZI_PREDICATES, BaziUndeterminedError, currentLuck } from "./predicates";
import { chartOf, yearOf } from "./testChart";
import type { BaziFactContext } from "./types";

function run(name: keyof typeof BAZI_PREDICATES, ctx: BaziFactContext, args: unknown) {
  const d = BAZI_PREDICATES[name] as { schema: { parse: (x: unknown) => unknown }; evaluate: (c: BaziFactContext, a: unknown) => { ok: boolean; evidenceZh: string[] } };
  return d.evaluate(ctx, d.schema.parse(args));
}

describe("子巳：暗合与子克巳不同时当确定事实", () => {
  const apart = chartOf(["甲子", "丙寅", "己巳", "丁卯"]);
  const near = chartOf(["甲子", "己巳", "丙寅", "丁卯"]);
  it("不相邻：暗合判不了，子克巳命中（标待定）", () => {
    expect(() => run("hiddenCombine", { chart: apart }, { a: { chars: ["子"] }, b: { chars: ["巳"] } })).toThrow(BaziUndeterminedError);
    const r = run("ziSiControl", { chart: apart }, {});
    expect(r.ok).toBe(true);
    expect(r.evidenceZh[0]).toContain("待定");
  });
  it("相邻：按暗合论，子克巳不出", () => {
    expect(run("hiddenCombine", { chart: near }, { a: { chars: ["子"] }, b: { chars: ["巳"] } }).ok).toBe(true);
    expect(run("ziSiControl", { chart: near }, {}).ok).toBe(false);
  });
});

describe("穿：寅巳平常论木生火，湿木或极燥才穿（站长裁定）", () => {
  it("relation 谓词：寅旁无水不认；寅旁有水且水在时支的认", () => {
    expect(run("relation", { chart: chartOf(["甲寅", "己巳", "丙午", "丁酉"]) }, { types: ["harm"] }).ok).toBe(false);
    expect(run("relation", { chart: chartOf(["壬寅", "己巳", "丙午", "庚子"]) }, { types: ["harm"], pairs: [["寅", "巳"]] }).ok).toBe(true);
  });
});

describe("起运之前 / 进气：规则层所行大运", () => {
  const c = buildBaziChart({ year: 1990, month: 5, day: 15, hour: 10, minute: 30, gender: "male" });
  it("起运之前取月柱当大运（step 0），进气之年取下步运", () => {
    const [pre, early] = [getYearsContext(c, { year: 1992 })[0], getYearsContext(c, { year: 2016 })[0]];
    expect(currentLuck(pre)?.ganzhi).toBe("辛巳");
    expect(currentLuck(pre)?.step).toBe(0);
    expect(currentLuck(early)?.ganzhi).toBe("甲申");
    expect(run("pillar", { chart: c, year: pre }, { positions: ["luck"], ganzhi: ["辛巳"] }).ok).toBe(true);
  });
  it("旧上下文（无新字段）照旧取 luck", () => {
    const A = chartOf(["甲子", "丙寅", "戊午", "癸亥"]);
    expect(currentLuck(yearOf(A, 2037, "甲戌", "丁巳"))?.ganzhi).toBe("甲戌");
  });
});
