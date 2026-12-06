/**
 * 合不论化（引擎 1.11.0）：自合、天干五合不把字面没有的五行算成原局有。夹具为自编四柱（虚构）：
 * C（男）庚申 壬午 庚戌 壬午，日主庚：字面没有木（申藏庚壬戊、午藏丁己、戌藏戊辛丁），月柱、时柱壬午自合（壬合午中丁）。
 * D（男）丙午 甲午 丙戌 甲午，日主丙：字面没有水，日柱丙戌自合（丙合戌中辛）。
 * E（男）丙寅 庚子 甲午 乙亥：日柱甲午自合，月干庚与时干乙相合。
 */
import { describe, expect, it } from "vitest";
import { BAZI_PREDICATES } from "../baziRules/predicates";
import { chartOf } from "../baziRules/testChart";
import type { BaziFactContext } from "../baziRules/types";
import { SELF_COMBINE_COUNTS_AS_TRANSFORM, STEM_COMBINE_COUNTS_AS_TRANSFORM, natalCombinedElements, tenGodsOfElement } from "./combineElements";

const C = chartOf(["庚申", "壬午", "庚戌", "壬午"], "male");
const D = chartOf(["丙午", "甲午", "丙戌", "甲午"], "male");
const E = chartOf(["丙寅", "庚子", "甲午", "乙亥"], "male");

function run(name: keyof typeof BAZI_PREDICATES, ctx: BaziFactContext, args: unknown) {
  const d = BAZI_PREDICATES[name] as { schema: { parse: (x: unknown) => unknown }; evaluate: (c: BaziFactContext, a: unknown) => { ok: boolean; evidenceZh: string[] } };
  return d.evaluate(ctx, d.schema.parse(args));
}

describe("合不论化：相合不产出化神五行", () => {
  it("两个开关都关着；盘里有自合、有天干五合，也不给出任何化出的五行", () => {
    expect(SELF_COMBINE_COUNTS_AS_TRANSFORM).toBe(false);
    expect(STEM_COMBINE_COUNTS_AS_TRANSFORM).toBe(false);
    expect(C.natal.selfCombines.length).toBeGreaterThanOrEqual(2);
    expect(E.natal.relations.stems.some((r) => r.type === "stemCombine")).toBe(true);
    for (const c of [C, D, E]) expect(natalCombinedElements(c.natal)).toEqual([]);
  });

  it("某五行对日主的十神（阴阳两种）照旧可查", () => {
    expect(tenGodsOfElement("庚", "木").sort()).toEqual(["偏财", "正财"].sort());
  });

  it("字面没有财，盘里有自合也判无财：十神、五行计数都只按字面的字", () => {
    expect(run("tenGod", { chart: C }, { tenGods: ["财"] }).ok).toBe(false);
    expect(run("tenGod", { chart: C }, { tenGods: ["财"], max: 0 }).ok).toBe(true);
    expect(run("tenGod", { chart: C }, { tenGods: ["财"], layers: ["stem", "hidden"] }).ok).toBe(false);
    expect(run("element", { chart: C }, { elements: ["木"] }).ok).toBe(false);
    expect(run("element", { chart: C }, { elements: ["木"], layers: ["stem", "hidden"], max: 0 }).ok).toBe(true);
    expect(run("element", { chart: D }, { elements: ["水"] }).ok).toBe(false);
    expect(run("element", { chart: D }, { elements: ["水"], layers: ["stem", "hidden"], max: 0 }).ok).toBe(true);
    // 证据里不出现「合化」
    expect(run("tenGod", { chart: C }, { tenGods: ["财"] }).evidenceZh.join("；")).not.toContain("合化");
  });

  it("字面有的照旧算：藏干里的字仍计入", () => {
    // D 的戌藏辛（金）：含藏干时有金，只看天干与本气时没有
    expect(run("element", { chart: D }, { elements: ["金"], layers: ["stem", "hidden"] }).ok).toBe(true);
    expect(run("element", { chart: D }, { elements: ["金"], max: 0 }).ok).toBe(true);
  });
});
