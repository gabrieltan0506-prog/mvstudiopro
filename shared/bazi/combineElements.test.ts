/**
 * 合化出的五行算原局有（站长 2026-12-04）。夹具为自编四柱（虚构）：
 * C（男）庚申 壬午 庚戌 壬午，日主庚：字面没有木（申藏庚壬戊、午藏丁己、戌藏戊辛丁），月柱、时柱壬午自合（丁壬）化木 → 财。
 * D（男）丙午 甲午 丙戌 甲午，日主丙：字面没有水，日柱丙戌自合（丙辛）化水 → 官杀。
 */
import { describe, expect, it } from "vitest";
import { BAZI_PREDICATES } from "../baziRules/predicates";
import { chartOf } from "../baziRules/testChart";
import type { BaziFactContext } from "../baziRules/types";
import { natalCombinedElements, tenGodsOfElement } from "./combineElements";

const C = chartOf(["庚申", "壬午", "庚戌", "壬午"], "male");
const D = chartOf(["丙午", "甲午", "丙戌", "甲午"], "male");

function run(name: keyof typeof BAZI_PREDICATES, ctx: BaziFactContext, args: unknown) {
  const d = BAZI_PREDICATES[name] as { schema: { parse: (x: unknown) => unknown }; evaluate: (c: BaziFactContext, a: unknown) => { ok: boolean; evidenceZh: string[] } };
  return d.evaluate(ctx, d.schema.parse(args));
}

describe("合化出的五行", () => {
  it("自合化出的五行逐条列出，标 source=combine 与出处", () => {
    const list = natalCombinedElements(C.natal);
    const wood = list.filter((x) => x.element === "木");
    expect(wood.length).toBeGreaterThanOrEqual(2);
    expect(wood.every((x) => x.source === "combine")).toBe(true);
    expect(wood.map((x) => x.labelZh)).toContain("壬午自合（壬合午中丁）化木");
    const water = natalCombinedElements(D.natal).find((x) => x.element === "水");
    expect(water?.labelZh).toBe("丙戌自合（丙合戌中辛）化水");
    expect(water?.positions).toEqual(["day"]);
  });

  it("十神按化出的五行对日主取，阴阳两种都列", () => {
    expect(tenGodsOfElement("庚", "木").sort()).toEqual(["偏财", "正财"].sort());
  });

  it("字面没有财、柱干与本支藏干自合化出财：有财判为「有（合化）」", () => {
    const r = run("tenGod", { chart: C }, { tenGods: ["财"] });
    expect(r.ok).toBe(true);
    expect(r.evidenceZh.join("；")).toContain("合化");
    // 「无财」不再成立
    expect(run("tenGod", { chart: C }, { tenGods: ["财"], max: 0 }).ok).toBe(false);
    // 具体十神（正财 / 偏财）任一都认
    expect(run("tenGod", { chart: C }, { tenGods: ["正财"] }).ok).toBe(true);
    // 只问天干透不透：合化出来的不是透出的字
    expect(run("tenGod", { chart: C }, { tenGods: ["财"], layers: ["stem"] }).ok).toBe(false);
    // 五行计数同口径
    expect(run("element", { chart: C }, { elements: ["木"] }).ok).toBe(true);
    expect(run("element", { chart: D }, { elements: ["水"] }).ok).toBe(true);
    expect(run("element", { chart: D }, { elements: ["水"], layers: ["branch"] }).ok).toBe(false);
  });

  it("字面没有、合化也没有的五行照旧判无", () => {
    // D 天干地支本气都没有金、也没有合化出金：照旧判无
    expect(run("element", { chart: D }, { elements: ["金"], max: 0 }).ok).toBe(true);
    expect(natalCombinedElements(D.natal).some((x) => x.element === "金")).toBe(false);
  });

  it("开关：天干五合不算原局合化（站长 2026-12-04 裁定，缺省只认同柱自合；开关打开才算）", () => {
    const E = chartOf(["丙寅", "庚子", "甲午", "乙亥"], "male"); // 甲午自合化土、庚乙合（金）
    expect(natalCombinedElements(E.natal).map((x) => x.via)).toEqual(["selfCombine"]);
    expect(natalCombinedElements(E.natal, { stemCombines: true }).map((x) => x.via).sort()).toEqual(["selfCombine", "stemCombine"]);
  });
});
