/**
 * PDF 与结果页：原局结构、逐月三栏、做功两表（2026-12-05 补）。
 */
import { describe, expect, it } from "vitest";
import type { BaziMonthGrid } from "../../../shared/baziDiagnosis";
import { chartOf } from "../../../shared/baziRules/testChart";
import { planGuoxueReport } from "../../../client/src/components/guoxue/guoxueReportPlan";
import { buildNatalStructure } from "../baziDiagnosis/structure";
import { demoBaziView } from "./demoFixture";
import { buildBaziReportSections, renderBaziReportHtml } from "./reportHtml";

// 虚构盘（自编四柱）：午亥暗合、无自合、无辰戌丑未
const structure = buildNatalStructure(chartOf(["戊午", "癸亥", "庚寅", "己卯"]));
const grid: BaziMonthGrid = {
  columns: ["wealth", "relationship"],
  years: [{
    year: 2027, ganzhi: "丁未", headlineZh: "这一年钱路有动静。",
    rows: [
      { year: 2027, monthIndex: 7, ganzhi: "戊申", rangeZh: "8/8–9/8", cells: { wealth: { triggersZh: ["申寅冲（流月支申—日支寅） · 财星寅"], textZh: "钱上有进出。" }, relationship: { triggersZh: [], textZh: "平" } }, hiddenNotesZh: ["原局亥寅合（木），本月流月申冲日支寅，合被冲动"] },
      { year: 2027, monthIndex: 8, ganzhi: "己酉", rangeZh: "9/8–10/8", cells: { wealth: { triggersZh: [], textZh: "平" }, relationship: { triggersZh: ["酉卯冲（流月支酉—时支卯） · 妻星卯"], textZh: "" } } },
    ],
  }],
};

function view() {
  const base = demoBaziView();
  return {
    ...base,
    chart: { ...base.chart!, natalStructure: structure },
    frame: {
      ...base.frame!,
      pointsSummaryZh: "层次看财印两头。",
      workings: { rows: [], actions: [{ actionZh: "合", comboZh: "亥寅合", doZh: "食神合财", gainZh: "得财" }], details: [{ nameZh: "合财", comboZh: "亥寅合", gainLossZh: "得财，费心力", flawZh: "无明显病处" }], summaryZh: "靠合财做事。" },
      monthGrid: grid,
    },
  };
}

describe("PDF：原局结构、逐月三栏、做功", () => {
  const v = view();
  const html = renderBaziReportHtml(v);
  const kinds = buildBaziReportSections(v).map((s) => s.kind);

  it("原局结构排在盘面之后、旺点贵点之前；逐月三栏排在各项之后、合看之前", () => {
    expect(kinds.indexOf("structure")).toBeGreaterThan(kinds.indexOf("intro"));
    expect(kinds.indexOf("structure")).toBeLessThan(kinds.indexOf("points"));
    const firstTopic = kinds.findIndex((k) => k.startsWith("topic-"));
    expect(kinds.indexOf("structure")).toBeLessThan(firstTopic);
    expect(kinds.indexOf("grid-2027")).toBeGreaterThan(firstTopic);
    if (kinds.indexOf("cross") >= 0) expect(kinds.indexOf("grid-2027")).toBeLessThan(kinds.indexOf("cross"));
  });

  it("结构表：没有的类别写「无」；暗合写藏干", () => {
    const sec = html.slice(html.indexOf('data-bz-kind="structure"'), html.indexOf("</section>", html.indexOf('data-bz-kind="structure"')));
    expect(sec).toContain("午亥暗合（丁壬、己甲）");
    expect(sec).toContain("<td class=\"bz-td-strong\">自合</td><td>无</td>");
    expect(sec).toContain("原局没有辰戌丑未");
  });

  it("逐月三栏：年总纲、引动、意思、「平」、暗合提示", () => {
    const sec = html.slice(html.indexOf('data-bz-kind="grid-2027"'), html.indexOf("</section>", html.indexOf('data-bz-kind="grid-2027"')));
    expect(sec).toContain("年总纲：</b>这一年钱路有动静。");
    expect(sec).toContain("申寅冲（流月支申—日支寅） · 财星寅\n→ 钱上有进出。");
    expect(sec).toContain("<td>平</td>");
    expect(sec).toContain("合被冲动");
    expect(sec).toContain("<th>财</th><th>情</th>");
  });

  it("做功：动作一览与逐条细看；层次由何而定", () => {
    expect(html).toContain("动 作 一 览");
    expect(html).toContain("<td>食神合财</td>");
    expect(html).toContain("<td>无明显病处</td>");
    expect(html).toContain("层次由何而定：</b>层次看财印两头。");
  });

  it("旧单没有结构与三栏：照常出，不出这两节", () => {
    const old = buildBaziReportSections(demoBaziView()).map((s) => s.kind);
    expect(old).not.toContain("structure");
    expect(old.some((k) => k.startsWith("grid-"))).toBe(false);
  });
});

describe("结果页分页：原局结构、逐月三栏", () => {
  it("原局结构在先看这个局之后、旺点贵点之前；逐月三栏每年一页、同一节号", () => {
    const v = view();
    const plan = planGuoxueReport({ span: v.span, topics: v.topics, chart: v.chart, frame: v.frame, sections: Object.fromEntries(v.sections!.map((s) => [s.topic, s])), streaming: false });
    const ks = plan.map((p) => p.kind);
    expect(ks.indexOf("structure")).toBe(ks.indexOf("imagery") + 1);
    expect(ks.indexOf("points")).toBe(ks.indexOf("structure") + 1);
    const g = plan.filter((p) => p.kind === "monthGrid");
    expect(g).toHaveLength(1);
    expect(ks.indexOf("monthGrid")).toBeGreaterThan(ks.lastIndexOf("topic"));
  });

  it("盘面一到（frame 未到）就有原局结构页", () => {
    const v = view();
    const plan = planGuoxueReport({ span: v.span, topics: v.topics, chart: v.chart, sections: {}, streaming: true });
    expect(plan.map((p) => p.kind)).toContain("structure");
  });
});
