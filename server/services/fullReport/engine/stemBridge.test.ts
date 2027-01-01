import { expect, it } from "vitest";
import { STEMS, tenGod } from "../../../../shared/bazi";
import { natalOf } from "./structure";
import { observe } from "./indicators";
import { bridgeTable } from "./stemBridge";
import { stemBridgeReview } from "./remedies";

it("十个日主逐组查相生中介，与合化五行分开", () => {
  for (const dm of STEMS) {
    const table = bridgeTable(dm);
    expect(table.map(r => r.pair + r.via)).toEqual([
      "甲己火",
      "乙庚水",
      "丙辛土",
      "丁壬木",
      "戊癸金",
    ]);
    for (const row of table) {
      expect(row.by).toHaveLength(2);
      for (const g of row.by)
        expect(g.slice(1)).toBe(tenGod(dm, g[0] as typeof dm));
    }
  }
  expect(bridgeTable("丁").map(r => r.group)).toEqual([
    "比劫",
    "官杀",
    "食伤",
    "印",
    "财",
  ]);
});

const n = natalOf(["戊辰", "甲寅", "壬午", "戊申"]);
const luck = observe(n, "luck", "己酉", [], "己");
const year = observe(n, "annual", "丙午");
it("正官来合食神，原局近制年杀与隔柱时杀分开，保留财星合冲", () => {
  const hit = stemBridgeReview(n, luck, year).hits.find(
    h => h.kind === "officerFood"
  )!;
  expect(hit.title).toBe("运干己（正官）合月干甲（食神）");
  expect(hit.controlsKill).toEqual(["月干甲制年干戊（七杀）"]);
  expect(hit.row.by).toEqual(["丙偏财", "丁正财"]);
  expect(hit.branches).toContain("日支午");
  expect(hit.links).toContain("日干壬冲流年干丙");
  expect(hit.checks.map(d => d.branch)).toEqual(["巳", "午"]);
  expect(hit.action).toMatch(/带教.*不直接加火/);
});
it("换运前后分开，岁运同合保留来源，不借月或未分段的整柱", () => {
  const late = observe(n, "luck", "己酉", [], "酉");
  const repeat = observe(n, "annual", "己酉");
  const which = (l: typeof luck, a: typeof year) =>
    stemBridgeReview(n, l, a)
      .hits.filter(h => h.kind === "officerFood")
      .map(h => h.title.split("己")[0]);
  expect(which(late, year)).toEqual([]);
  expect(which(luck, repeat)).toEqual(["运干", "流年干"]);
  expect(which(late, repeat)).toEqual(["流年干"]);
  expect(() => which(luck, observe(n, "monthFlow", "己酉"))).toThrow();
  expect(() => which(observe(n, "luck", "己酉", [], "己酉"), year)).toThrow();
});
it("财来合印取官杀通关，换日主重算且不改评分", () => {
  const m = natalOf(["癸酉", "乙丑", "丁酉", "丙午"]);
  const l = observe(m, "luck", "庚辰", [], "庚");
  const a = observe(m, "annual", "丙午");
  const before = structuredClone([l, a]);
  const h = stemBridgeReview(m, l, a).hits.find(h => h.kind === "wealthSeal")!;
  expect(h.row.by).toEqual(["壬正官", "癸七杀"]);
  expect(h.action).toMatch(/合同.*比肩制财/);
  expect([l, a]).toEqual(before);
});
