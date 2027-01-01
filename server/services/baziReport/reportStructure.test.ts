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
      { year: 2027, monthIndex: 7, ganzhi: "戊申", rangeZh: "8/8–9/8", cells: { wealth: { triggersZh: ["申寅冲（流月支申—日支寅） · 财星寅"], textZh: "钱上有进出。" }, relationship: { triggersZh: [], textZh: "平" } }, hiddenNotesZh: ["原局午亥暗合，暗合被穿动", "原局亥寅合（木），本月流月申冲日支寅，合被冲动"] },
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
    // 自合一组是本报告特有的看法：组名后带「特有」小标签
    expect(sec).toMatch(/<td class="bz-td-strong">自合<span class="bz-tf bz-sans" data-bz-tf="structure:selfCombine">特有<\/span><\/td><td>无<\/td>/);
    expect(sec).toContain("原局没有辰戌丑未");
  });

  it("逐月三栏：年总纲、引动、意思、「平」、合的变动", () => {
    const sec = html.slice(html.indexOf('data-bz-kind="grid-2027"'), html.indexOf("</section>", html.indexOf('data-bz-kind="grid-2027"')));
    expect(sec).toContain("年总纲：</b>这一年钱路有动静。");
    expect(sec).toContain("申寅冲（流月支申—日支寅） · 财星寅\n→ 钱上有进出。");
    expect(sec).toContain("<td>平</td>");
    expect(sec).toContain("合被冲动");
    expect(sec).toContain("合的变动");
    expect(sec).not.toContain("暗合");
    expect(sec).toContain("<th>财</th><th>情</th>");
  });

  it("做功：旧单没有四段时用逐条细看顶上；动作表；层次由何而定", () => {
    expect(html).toContain("动 作 表");
    expect(html).toContain("<td>食神合财</td>");
    expect(html).toContain("毛病：无明显病处");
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

describe("承载旺点贵点 · 家里家外 · 做功 三页（照样稿；网页与 PDF 共用图表）", () => {
  const base = view();
  const card = (t: string, k: string) => ({ titleZh: t, textZh: `${t}：${k}，其余照常。`, keyZh: k });
  const v = {
    ...base,
    frame: {
      ...base.frame!,
      pointCards: { carrier: card("根在时支卯", "本钱在家里"), strong: card("月支亥、时支卯", "两个旺点相合"), noble: card("亥寅合", "合来的财") },
      elementNotes: [{ element: "水" as const, textZh: "月支亥是本事。" }],
      insideOutside: { ...base.frame!.insideOutside!, leadZh: "一句话：钱在家里，本事在外面。", leadKeyZh: "钱在家里" },
      workings: {
        rows: [],
        insights: [card("亥寅合在做什么", "本事合来财"), card("压力在哪", "午被冲")],
        actions: [
          { actionZh: "生", comboZh: "己生庚", doZh: "靠山生你", gainZh: "得资历", flawZh: "己无根" },
          { actionZh: "合", comboZh: "亥寅合", doZh: "本事合财", gainZh: "得财", flawZh: "寅被申冲就散" },
        ],
        summaryZh: "靠本事合财。",
      },
    },
  };
  const html = renderBaziReportHtml(v);
  const sec = (kind: string) => html.slice(html.indexOf(`data-bz-kind="${kind}"`), html.indexOf("</section>", html.indexOf(`data-bz-kind="${kind}"`)));
  const kinds = buildBaziReportSections(v).map((s) => s.kind);

  it("三页连着：承载旺点贵点 → 家里家外 → 做功", () => {
    const i = kinds.indexOf("points");
    expect(kinds.slice(i, i + 3)).toEqual(["points", "inside-outside", "workings"]);
  });

  it("Ⅰ 三卡（关键句底色）→ 地支位置的力气 → 五行各落在哪", () => {
    const s = sec("points");
    expect(s).toContain("承 载 ： 你 的 本 钱");
    expect(s).toContain('<span class="bz-hl">本钱在家里</span>');
    expect(s).toContain('data-chart="branch-force"');
    expect(s).toContain("五 行 各 落 在 哪");
    expect(s).toContain("<td>月支亥是本事。</td>");
    expect(s.indexOf("bz-hl")).toBeLessThan(s.indexOf("branch-force"));
  });

  it("Ⅱ 家外在左、家里在右；各放了什么的十神计数；一句话", () => {
    const s = sec("inside-outside");
    expect(s.indexOf("bz-io-out")).toBeLessThan(s.indexOf("bz-io-in"));
    expect(s).toContain("年 戊午 · 月 癸亥".replace("戊午", base.chart!.pillars.year).replace("癸亥", base.chart!.pillars.month));
    expect(s).toContain('data-chart="house"');
    expect(s).toContain('<span class="bz-hl">钱在家里</span>');
    expect(s).toContain("一句话：");
  });

  it("Ⅲ 四段 → 路线图（8 个节点，关系线与结构表对得上）→ 动作表（得到什么 · 毛病在哪）→ 一句话", () => {
    const s = sec("workings");
    expect(s).toContain("一　亥寅合在做什么");
    expect(s).toContain('data-route-nodes="8"');
    expect(s.match(/data-node="/g)).toHaveLength(8);
    expect(s).toContain('data-day-master="1"');
    expect(s).toContain("得到什么 · 毛病在哪");
    expect(s).toContain("得财\n毛病：寅被申冲就散");
    expect(s.indexOf("亥寅合在做什么")).toBeLessThan(s.indexOf("data-route-nodes"));
    expect(s.indexOf("data-route-nodes")).toBeLessThan(s.indexOf("动 作 表"));
    expect(s).toContain("一句话：靠本事合财。");
  });

  it("配色跟模板：手选色调换了，路线图日主底色跟着换", () => {
    const pick = (el: "木" | "火") => renderBaziReportHtml({ ...v, frame: { ...v.frame, palette: { ...v.frame.palette, element: el, templateId: el === "木" ? "wood-default" : "fire-default" } } });
    const dayFill = (h: string) => /<g data-node="day-stem" data-day-master="1"><rect [^>]*fill="(#[0-9a-f]+)"/.exec(h)![1];
    expect(dayFill(pick("木"))).not.toBe(dayFill(pick("火")));
  });

  it("旧单（没有新字段、没有结构表）：三页照出，退回旧表，不报错", () => {
    const old = demoBaziView();
    const h = renderBaziReportHtml(old);
    const s = h.slice(h.indexOf('data-bz-kind="points"'), h.indexOf("</section>", h.indexOf('data-bz-kind="points"')));
    expect(s).toContain("旺 点");
    expect(s).toContain('data-chart="branch-force"');
    expect(h).toContain('data-route-nodes="8"');
  });
});

describe("结果页分页：三页连着", () => {
  it("承载旺点贵点 → 家里家外 → 做功，排在各勾选项之前", () => {
    const v = view();
    const plan = planGuoxueReport({ span: v.span, topics: v.topics, chart: v.chart, frame: v.frame, sections: Object.fromEntries(v.sections!.map((s) => [s.topic, s])), streaming: false });
    const ks = plan.map((p) => p.kind);
    const i = ks.indexOf("points");
    expect(ks.slice(i, i + 3)).toEqual(["points", "insideOutside", "workings"]);
    expect(ks.indexOf("workings")).toBeLessThan(ks.indexOf("topic"));
  });
});
