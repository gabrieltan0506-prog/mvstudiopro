/**
 * 「命理细断」报告 → 自包含 HTML（交给现有 pdf-worker 出 A4 PDF）。
 *
 * 为什么不是服务端渲染前端组件：client/src/components/guoxue/report/** 是 Tailwind 类名 + Vite 构建的 .tsx，
 * 服务端（tsx 直跑，tsconfig jsx=preserve）既不转 JSX 也没有 Tailwind 产物；因此这里写一份与组件库同契约
 * （shared/baziDiagnosis.ts）、同配色（shared/baziReportPalettes.ts）的服务端模板，版式照站长认可的样稿：
 * 封面一页，之后按节分页；每页左侧色条、细框、半透明水印，页脚左节名右页码。
 *
 * 分页：HTML 里先放「源」（每节一个 section，节内是不可拆的块 / 可按行拆的表 / 可按句拆的段），内联脚本在最终字体下
 * 把块逐个装进 A4 页框，装不下就换页（表格按行拆、续页重复表头）。脚本挂在 [data-booklet-root] 的 __layoutBooklet 上——
 * pdf-worker 在切到打印媒体、字体就绪之后会再调一次（与知识书册同一钩子），本地无头浏览器则在 load 时自行排一次；
 * 两次都从「源」重排，幂等。脚本未运行时，各节仍按 CSS 分页、内容不丢（只是没有逐页页脚）。
 *
 * 前台零技术泄漏：模板里不出现任何模型名、供应商名；所有文本一律转义。
 */
import {
  BAZI_CUSTOM_SERVICE,
  BAZI_TOPIC_LABEL_ZH,
  type BaziChartSummary,
  type BaziDiagnosisView,
  type BaziKeyCard,
  type BaziLevel,
  type BaziMonthGrid,
  type BaziMonthGridYear,
  type BaziMonthRow,
  type BaziNatalStructure,
  BAZI_GRID_COLUMN_LABEL_ZH,
  BAZI_CONTACT_ANCHOR_ID,
  BAZI_REMEDY_HINT_ZH,
  type BaziReportFrame,
  type BaziReportTableRow,
  type BaziTimingPoint,
  type BaziTopic,
  type BaziTopicSection,
  type BaziYearScore,
  BAZI_DISTINCTIVE_LABEL_ZH,
  BAZI_DISTINCTIVE_NOTE_ZH,
  BAZI_SOURCE_GUARD_TITLE_EN,
  BAZI_SOURCE_GUARD_TITLE_ZH,
  buildBaziOriginUseCards,
  isBaziDistinctive,
  BAZI_FUTURE_CHILDREN_TITLE_ZH,
  BAZI_OUTLOOK_TITLE_ZH,
} from "../../../shared/baziDiagnosis";
// 配色与版式小工具直接取组件库的纯 .ts（不含 React / CSS），与结果页同一真源
import { BAZI_LEVEL_LABEL_ZH, paletteCssVars, reportChartThemeOf, resolveBaziPalette, type BaziPaletteTokens } from "../../../client/src/components/guoxue/report/palettes";
import { buildWorkingsRouteSvg } from "../../../shared/baziWorkingsRoute";
import { buildBranchForceSvg, buildHouseSvg, combinedFromStructure, elementPlacements, placementCellZh } from "../../../shared/baziReportCharts";
import { GUOXUE_DISCLAIMER } from "../../../client/src/components/guoxue/guoxueForm";
import { flattenStructure, groupMonthsByYear, levelsPresent, monthGridCellLines, monthGridRows, monthStripLayout, scoreToWidthPct, toRoman, yearZh } from "../../../client/src/components/guoxue/report/layout";
import { hasBaziMarks, markedSegments, markedSentences, stripBaziMarks, type BaziMarkSegment } from "../../../client/src/components/guoxue/report/marks";
import { SOURCE_GUARD_INTRO_NO_ORIGIN_ZH, SOURCE_GUARD_INTRO_ZH, buildSourceGuardSvg, sourceGuardCellZh, sourceGuardEffectKind, sourceGuardHasOrigin, sourceGuardOriginCellZh } from "../../../client/src/components/guoxue/report/sourceGuardSvg";
import { ELEMENT_FORCE_HEAD_ZH, ELEMENT_FORCE_NOTE_ZH, elementBranchForce, elementForceCellZh } from "../../../client/src/components/guoxue/report/elementForce";

/** 模板版本：改版式时 +1，已缓存的 PDF 随之失效重出 */
export const BAZI_REPORT_TEMPLATE_VERSION = 5;

export type BaziReportHtmlOptions = {
  /** 封面象意图的可访问地址（https 或 data:image）；无则封面不放图 */
  coverImageUrl?: string | null;
  /** 「订制化解析与化解」卡上的微信二维码（服务端读站内静态文件内嵌的 data URI）；无则只显示邮箱 */
  wechatQrDataUri?: string | null;
};

/** 时间线每个时间点最多列出的公历日期数，其余写「等」 */
export const BAZI_TIMING_MAX_DATES = 6;

// ─── 小工具 ───────────────────────────────────────────

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
/** 不该出现记号的地方（标题、标签、属性、meta）：先去记号再转义 */
const e = (value: unknown): string => escapeHtml(typeof value === "string" ? stripBaziMarks(value) : value);

/** 亮点 / 警告分段 → HTML（亮点 bz-gd、警告 bz-wn；hl 段加荧光底） */
function segmentsHtml(segs: readonly BaziMarkSegment[]): string {
  return segs
    .map((x) => {
      const inner = x.kind ? `<b class="bz-mk ${x.kind === "good" ? "bz-gd" : "bz-wn"}">${escapeHtml(x.text)}</b>` : escapeHtml(x.text);
      return x.hl ? `<span class="bz-hl">${inner}</span>` : inner;
    })
    .join("");
}

/** 正文：把〔亮〕〔警〕记号渲染成样式；keyZh 那一句加荧光底。没有记号、没有 keyZh 时与原来的转义输出一致。 */
export function markedHtml(text: unknown, keyZh?: string): string {
  return segmentsHtml(markedSegments(String(text ?? ""), keyZh));
}
const m = markedHtml;

const COUNT_ZH = ["零", "一", "两", "三", "四", "五", "六", "七", "八", "九", "十"];
const roman = toRoman;
export { yearZh };

/** 字间加空（小标签的「命 理 细 断」写法） */
const spaced = (s: string) => Array.from(String(s || "")).join(" ");

export const BAZI_TOPIC_LABEL_EN: Record<BaziTopic, string> = {
  relationship: "RELATIONSHIP",
  wealth: "WEALTH",
  career: "CAREER",
  health: "HEALTH",
  elders: "ELDERS",
  children: "CHILDREN",
};

function safeImageUrl(url: string | null | undefined): string | null {
  const u = String(url || "").trim();
  if (/^https:\/\/[^\s"'<>]+$/i.test(u)) return u;
  if (/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(u)) return u;
  return null;
}

function paragraphs(text: string | undefined, cls = "bz-p"): string {
  return String(text || "")
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) =>
      hasBaziMarks(p)
        ? // 带记号的段落按句切成 span，分页脚本逐句装页（纯文本段仍走按句拆的老路）
          `<p class="${cls}" data-bz-split="sent">${markedSentences(p).map((sent) => `<span class="bz-s">${segmentsHtml(sent)}</span>`).join("")}</p>`
        : `<p class="${cls}" data-bz-split="text">${e(p)}</p>`,
    )
    .join("");
}

function yearRange(years: number[]): string {
  if (!years.length) return "";
  const lo = Math.min(...years);
  const hi = Math.max(...years);
  return lo === hi ? String(lo) : `${lo} — ${hi}`;
}

// ─── 块 ───────────────────────────────────────────────

type Section = { kind: string; label: string; num?: string; titleZh: string; en: string; blocks: string[] };

/** 「特有」小标签：key 在 BAZI_DISTINCTIVE_KEYS 里才出（节的 kind、structure:<组>、figure:<名>、timing） */
function distinctiveTag(key: string | null | undefined): string {
  return key && isBaziDistinctive(key) ? `<span class="bz-tf bz-sans" data-bz-tf="${e(key)}">${e(BAZI_DISTINCTIVE_LABEL_ZH)}</span>` : "";
}

function head(s: Section): string {
  return `<header class="bz-head"><span class="bz-num bz-sans">${e(s.num || "")}</span><h2 class="bz-title${Array.from(stripBaziMarks(s.titleZh)).length > 11 ? " bz-title-long" : ""}">${e(s.titleZh)}${distinctiveTag(s.kind)}</h2><span class="bz-en bz-sans">${e(s.en)}</span></header>`;
}

function card(label: string, title: string, text: string, extraClass = ""): string {
  return `<div class="bz-card ${extraClass}"><div class="bz-card-label bz-sans">${e(spaced(label))}</div>${title ? `<div class="bz-card-title">${e(title)}</div>` : ""}<div class="bz-card-text">${m(text)}</div></div>`;
}

function cards(items: string[], cols?: number): string {
  if (!items.length) return "";
  const c = cols ?? (items.length % 3 === 0 || items.length > 4 ? 3 : items.length === 4 ? 4 : items.length === 1 ? 1 : 2);
  return `<div class="bz-block bz-cards" style="grid-template-columns:repeat(${c},minmax(0,1fr))">${items.join("")}</div>`;
}

function banner(text: string, tag?: string): string {
  if (!String(text || "").trim()) return "";
  return `<div class="bz-block bz-banner"><span class="bz-banner-text">${m(text)}</span>${tag ? `<span class="bz-banner-tag bz-sans">${e(spaced(tag))}</span>` : ""}</div>`;
}

function table(headers: string[], rows: { cells: string[]; highlight?: boolean; strongFirst?: boolean; firstTagHtml?: string }[], caption?: { label: string; sub?: string }, widths?: string[], extraClass = ""): string {
  if (!rows.length) return "";
  const colgroup = widths ? `<colgroup>${widths.map((w) => `<col style="width:${w}">`).join("")}</colgroup>` : "";
  const cap = caption ? `<caption class="bz-caption bz-sans"><b>${e(spaced(caption.label))}</b>${caption.sub ? `<span>${e(caption.sub)}</span>` : ""}</caption>` : "";
  return `<table class="bz-block bz-table bz-sans${extraClass ? ` ${extraClass}` : ""}" data-bz-split="rows">${cap}${colgroup}<thead><tr>${headers.map((h) => `<th>${e(h)}</th>`).join("")}</tr></thead><tbody>${rows
    .map((r) => `<tr${r.highlight ? ' class="bz-row-hl"' : ""}>${r.cells.map((c, i) => `<td${i === 0 && r.strongFirst ? ' class="bz-td-strong"' : ""}>${i === 0 && r.strongFirst ? e(c) + (c ? r.firstTagHtml ?? "" : "") : m(c)}</td>`).join("")}</tr>`)
    .join("")}</tbody></table>`;
}

function threeColTable(headers: [string, string, string], rows: BaziReportTableRow[], caption?: { label: string; sub?: string }): string {
  return table(headers, rows.map((r) => ({ cells: [r.nameZh, r.basisZh, r.textZh], strongFirst: true })), caption, ["16%", "25%", "59%"]);
}

function legend(levels: BaziLevel[], t: BaziPaletteTokens): string {
  const uniq = levelsPresent(levels);
  if (!uniq.length) return "";
  return `<div class="bz-legend bz-sans">${uniq.map((l) => `<span><i style="background:${t.levels[l].solid}"></i>${e(BAZI_LEVEL_LABEL_ZH[l])}</span>`).join("")}</div>`;
}

function yearBars(label: string, scores: BaziYearScore[], t: BaziPaletteTokens): string {
  if (!scores.length) return "";
  const rows = scores
    .map((s) => {
      const w = scoreToWidthPct(Number(s.score));
      const shown = Math.max(0, Math.min(100, Math.round(Number(s.score) || 0)));
      return `<div class="bz-bar-row"><span class="bz-bar-year">${e(s.year)}</span><span class="bz-bar-track"><span class="bz-bar-fill" style="width:${w}%;background:${(t.levels[s.level] ?? t.levels.steady).solid}"></span></span><span class="bz-bar-tag">${e(`${shown}${s.tagZh ? ` ${s.tagZh}` : ""}`)}</span></div>`;
    })
    .join("");
  return `<div class="bz-block bz-bars bz-sans" data-bz-kind="year-bars"><div class="bz-caption"><b>${e(spaced(label))}</b><span>${e(yearRange(scores.map((s) => s.year)))}　年度相对值</span></div>${rows}${legend(scores.map((s) => s.level), t)}</div>`;
}

function monthStrip(rows: BaziMonthRow[], t: BaziPaletteTokens): string {
  if (!rows.length) return "";
  // 与结果页同一排布：固定 12 格，寅月起丑月止，按月建地支落格
  const cells = monthStripLayout(rows);
  const cols = `repeat(${cells.length},minmax(0,1fr))`;
  return `<div class="bz-block bz-strip bz-sans" data-bz-kind="month-strip"><div class="bz-strip-grid"><span class="bz-strip-k">月　建</span><div class="bz-strip-row" style="grid-template-columns:${cols}">${cells
    .map((c) => `<span class="bz-strip-m">${e(c.monthLabelZh)}</span>`)
    .join("")}</div><span class="bz-strip-k">干　支</span><div class="bz-strip-row" style="grid-template-columns:${cols}">${cells
    .map((c) =>
      c.row
        ? `<span class="bz-strip-cell" style="background:${(t.levels[c.row.level] ?? t.levels.steady).solid};color:${(t.levels[c.row.level] ?? t.levels.steady).ink}">${e(c.row.ganzhi)}</span>`
        : `<span class="bz-strip-cell bz-strip-empty">${e(c.branch)}</span>`,
    )
    .join("")}</div></div>${legend(rows.map((r) => r.level), t)}</div>`;
}

function monthTable(rows: BaziMonthRow[]): string {
  return table(
    ["月份", "月建", "提示"],
    rows.map((r) => ({ cells: [r.rangeZh, r.ganzhi, r.textZh], highlight: !!r.highlight })),
    undefined,
    ["17%", "12%", "71%"],
  );
}

function warningsBlock(section: BaziTopicSection): string[] {
  return (section.warnings || []).map(
    (w) =>
      `<div class="bz-block bz-note"><div class="bz-note-label bz-sans">${e(spaced("提醒"))}　·　${e(w.areaZh)}　·　${e(w.periodZh)}</div><div class="bz-note-text">${m(w.textZh)}</div>${
        w.preventionZh ? `<div class="bz-note-text"><b>怎么防：</b>${m(w.preventionZh)}</div>` : ""
      }</div>`,
  );
}

// ─── 各节 ─────────────────────────────────────────────

function coverPage(view: BaziDiagnosisView, frame: BaziReportFrame | undefined, imageUrl: string | null): string {
  const cover = frame?.cover;
  const title = cover?.titleZh || "命理细断";
  const meta = cover?.metaLines?.length
    ? cover.metaLines
    : view.chart
      ? [{ labelZh: "命造", textZh: [view.chart.pillars.year, view.chart.pillars.month, view.chart.pillars.day, view.chart.pillars.hour].join(" · ") }]
      : [];
  const couplet = cover?.couplet;
  return `<section class="bz-section bz-cover-section" data-bz-kind="cover" data-bz-label="${e(title)}">
<div class="bz-cover">
  <div class="bz-kicker bz-sans">${e(spaced(cover?.kickerZh || "命理细断"))}</div>
  <h1 class="bz-cover-title">${e(title)}</h1>
  ${cover?.subtitleZh ? `<div class="bz-cover-sub">${e(spaced(cover.subtitleZh))}</div>` : ""}
  ${cover?.taglineZh ? `<div class="bz-cover-tagline bz-sans">${e(spaced(cover.taglineZh))}</div>` : ""}
  ${
    couplet
      ? `<div class="bz-couplet"><div><span class="bz-couplet-k">上联</span>${e(couplet.upperZh)}</div><div class="bz-couplet-lower"><span class="bz-couplet-k">下联</span>${e(couplet.lowerZh)}</div><div class="bz-couplet-h"><span class="bz-couplet-k">横批</span>${e(spaced(couplet.horizontalZh))}</div></div>`
      : ""
  }
  <div class="bz-cover-art">${
    imageUrl
      ? `<div class="bz-cover-frame"><img class="bz-cover-img" src="${e(imageUrl)}" alt="" data-pdf-max-dim="2048" data-pdf-quality="0.92"></div>`
      : ""
  }</div>
  ${
    meta.length
      ? `<div class="bz-cover-meta">${meta.map((m) => `<div><span class="bz-meta-k bz-sans">${e(spaced(m.labelZh))}</span><span>${e(m.textZh)}</span></div>`).join("")}</div>`
      : ""
  }
</div>
</section>`;
}

function chartCard(chart: BaziChartSummary): string {
  const p = chart.pillars;
  const cells = [
    ["年柱", p.year],
    ["月柱", p.month],
    ["日柱", p.day],
    ["时柱", p.hour],
  ];
  const conv = (chart.conventionsZh || []).filter(Boolean);
  return `<div class="bz-block bz-chart"><div class="bz-chart-pillars">${cells
    .map(([k, v]) => `<div class="bz-pillar"><span class="bz-sans">${e(k)}</span><b>${e(v)}</b></div>`)
    .join("")}</div><div class="bz-chart-meta bz-sans"><span>日主　${e(chart.dayMaster)}</span>${chart.luckGanzhi?.length ? `<span>大运　${e(chart.luckGanzhi.join(" · "))}</span>` : ""}${
    chart.years?.length ? `<span>范围　${e(yearRange(chart.years))}</span>` : ""
  }</div>${conv.length ? `<ul class="bz-chart-conv bz-sans">${conv.map((c) => `<li>${e(c)}</li>`).join("")}</ul>` : ""}</div>`;
}

function introSection(view: BaziDiagnosisView): Section | null {
  const blocks: string[] = [];
  if (view.chart) blocks.push(chartCard(view.chart));
  const intro = paragraphs(view.introZh);
  if (intro) blocks.push(intro);
  if (!blocks.length) return null;
  return { kind: "intro", label: "总述", titleZh: "总　述", en: "OVERVIEW", blocks };
}

function imagerySection(frame: BaziReportFrame): Section | null {
  const im = frame.imagery;
  if (!im || (!im.cards?.length && !im.leadZh)) return null;
  const blocks: string[] = [];
  if (im.leadZh) blocks.push(paragraphs(im.leadZh));
  const cs = (im.cards || []).map((c) => card(c.nameZh, c.basisZh, c.textZh));
  if (cs.length) blocks.push(cards(cs, cs.length === 4 ? 2 : cs.length >= 3 ? 3 : cs.length));
  if (im.keyLineZh) blocks.push(banner(im.keyLineZh, "取象"));
  blocks.push(`<p class="bz-block bz-tf-note bz-sans" data-bz-kind="distinctive-note" data-bz-split="none"><span class="bz-tf">${e(BAZI_DISTINCTIVE_LABEL_ZH)}</span>${e(BAZI_DISTINCTIVE_NOTE_ZH)}</p>`);
  return { kind: "imagery", label: "先看这个局", titleZh: "先看这个局", en: "THE IMAGE", blocks };
}

/** 正文里 keyZh 那一句加底色标注（keyZh 须是原文的一段，对不上就不标） */
function hlText(text: string, key?: string): string {
  return markedHtml(text, key);
}

/** 页首一句「这一页说：……」（深色细条） */
function what(text: string): string {
  return `<div class="bz-block bz-what">${m(text)}</div>`;
}

function keyCard(label: string, c: BaziKeyCard, cls = ""): string {
  return `<div class="bz-card ${cls}"><div class="bz-card-label bz-sans">${e(spaced(label))}</div><div class="bz-card-title">${e(c.titleZh)}</div><div class="bz-card-text">${hlText(c.textZh, c.keyZh)}</div></div>`;
}

function figure(title: string, svg: string, distinctiveKey?: string): string {
  return `<div class="bz-block bz-fig"><div class="bz-fig-title">${e(title)}${distinctiveTag(distinctiveKey)}</div>${svg}</div>`;
}

type ChartPillars = { year: string; month: string; day: string; hour: string };
function chartPillars(view: BaziDiagnosisView): ChartPillars | null {
  const p = view.chart?.pillars;
  return p && p.year && p.month && p.day && p.hour ? p : null;
}

/** Ⅰ 承载 · 旺点 · 贵点：三卡 → 地支位置的力气 → 五行各落在哪（旧单没有三卡时退回旺点、贵点两表） */
function pointsSection(frame: BaziReportFrame, view: BaziDiagnosisView, t: BaziPaletteTokens): Section | null {
  const blocks: string[] = [];
  const pc = frame.pointCards;
  const pillars = chartPillars(view);
  const theme = reportChartThemeOf(t);
  blocks.push(what("这一页说：你的本钱放在哪（承载）、盘里力气最大的位置（旺点）、决定你能走多高的那个字（贵点）。"));
  if (pc) blocks.push(`<div class="bz-block bz-cards" style="grid-template-columns:repeat(3,minmax(0,1fr))">${keyCard("承载：你的本钱", pc.carrier)}${keyCard("旺点：力气最大的位置", pc.strong)}${keyCard("贵点：决定能走多高", pc.noble)}</div>`);
  if (pillars) {
    blocks.push(figure("旺点：地支位置的力气", buildBranchForceSvg(pillars, view.chart?.natalStructure, theme), "figure:branch-force"));
    const notes = new Map((frame.elementNotes ?? []).map((x) => [x.element, x.textZh]));
    // 力量按引擎口径：只算地支本位（月 50、时 48、年 1、日 1），天干与藏干不计分
    const force = elementBranchForce(pillars);
    const rows = elementPlacements(pillars, combinedFromStructure(view.chart?.natalStructure)).map((x) => ({
      cells: [x.labelZh, placementCellZh(x), elementForceCellZh(force.find((f) => f.element === x.element), x.count > 0), notes.get(x.element) ?? (x.count || x.combinedZh.length ? "" : "原局缺这一行")],
      strongFirst: true,
      highlight: x.count === 0,
    }));
    blocks.push(table(["五行", "落在哪", ELEMENT_FORCE_HEAD_ZH, "在你盘上做什么"], rows, { label: "五行各落在哪", sub: ELEMENT_FORCE_NOTE_ZH }, ["14%", "27%", "21%", "38%"]));
  }
  if (!pc) {
    if (frame.strongPoints?.length) blocks.push(threeColTable(["五行", "落在哪里", "说明"], frame.strongPoints, { label: "旺点", sub: "全局成势之物" }));
    if (frame.noblePoints?.length) blocks.push(threeColTable(["贵点", "组合", "说明"], frame.noblePoints, { label: "贵点", sub: "层次由此而定" }));
  }
  const pal = frame.palette;
  if (pal?.reasonZh) {
    const title = `${pal.element}${pal.accentElement && pal.accentElement !== pal.element ? pal.accentElement : ""}为主`;
    blocks.push(cards([card(pal.chosenBy === "user" ? "封面色调" : "承载色", title, pal.reasonZh, "bz-card-palette")], 1));
  }
  if (frame.pointsSummaryZh) blocks.push(`<p class="bz-p" data-bz-split="none"><b>层次由何而定：</b>${m(frame.pointsSummaryZh)}</p>`);
  if (blocks.length <= 1) return null;
  return { kind: "points", label: "承载 · 旺点 · 贵点", titleZh: "承载 · 旺点 · 贵点", en: "WHAT THIS CHART RUNS ON", blocks };
}

/**
 * 源头 · 护卫（紧跟「承载 · 旺点 · 贵点」）：上面一张图（左源头、中本字、右护卫；有＝实色、藏＝浅色虚线、缺＝灰色虚框），
 * 下面一张表。frame.sourceGuard 没有或没有行时不出这一节。
 */
function sourceGuardSection(frame: BaziReportFrame, t: BaziPaletteTokens): Section | null {
  const sg = frame.sourceGuard;
  const rows = (sg?.rows ?? []).filter((r) => r && String(r.char || "").trim());
  if (!sg || !rows.length) return null;
  // 出处（新报告才有）：有就三样都列——出处、源头、护卫；旧报告没有 origin 字段时不显示出处
  const hasOrigin = sourceGuardHasOrigin(rows);
  const blocks: string[] = [what(hasOrigin ? SOURCE_GUARD_INTRO_ZH : SOURCE_GUARD_INTRO_NO_ORIGIN_ZH)];
  if (sg.leadZh) blocks.push(`<p class="bz-p" data-bz-split="none">${m(sg.leadZh)}</p>`);
  blocks.push(`<div class="bz-block bz-fig bz-sg-fig" data-bz-kind="source-guard-chart">${buildSourceGuardSvg({ ...sg, rows }, t)}</div>`);
  // 出处怎么用：三件事（存档里有就用存档的，没有就按行里的出处事实现算；旧报告没有出处事实时不出）
  const ou = Array.isArray(sg.originUse) && sg.originUse.length ? sg.originUse : buildBaziOriginUseCards(rows);
  if (ou.length) {
    // 小标题与三张卡同一块，免得标题孤悬页尾
    blocks.push(
      `<div class="bz-block bz-ou-wrap" data-bz-kind="origin-use"><div class="bz-fig-title">${e("出处怎么用：三件事")}</div><div class="bz-cards bz-ou" style="grid-template-columns:repeat(3,minmax(0,1fr))">${ou
        .map((c) => `<div class="bz-card" data-bz-ou="${e(c.key)}"><div class="bz-card-label bz-sans">${e(c.kZh)}</div><div class="bz-card-title">${e(c.titleZh)}</div><div class="bz-card-text">${e(c.leadZh)}</div><ul class="bz-ou-list">${c.linesZh.map((l) => `<li>${e(l)}</li>`).join("")}</ul>${c.tailZh ? `<div class="bz-card-text bz-ou-tail">${e(c.tailZh)}</div>` : ""}</div>`)
        .join("")}</div></div>`,
    );
  }
  const cell = (side: (typeof rows)[number]["source"]) => `<td${side.state === "缺" ? ' class="bz-td-miss"' : ""}>${escapeHtml(sourceGuardCellZh(side))}</td>`;
  const body = rows
    .map((r) => {
      const kind = sourceGuardEffectKind(r.effective);
      const eff = kind ? `<b class="bz-mk ${kind === "good" ? "bz-gd" : "bz-wn"}">${escapeHtml(r.effective)}</b>` : escapeHtml(r.effective);
      return `<tr data-bz-sg="${e(r.key)}"><td class="bz-td-strong">${e(r.labelZh)} · ${e(r.char)}</td>${hasOrigin ? `<td data-bz-sg-origin="${e(r.origin?.state ?? "")}"${r.origin?.state === "虚" ? ' class="bz-td-miss"' : ""}>${escapeHtml(sourceGuardOriginCellZh(r.origin))}${r.origin?.noteZh ? `<br><span class="bz-td-note">${escapeHtml(r.origin.noteZh)}</span>` : ""}</td>` : ""}${cell(r.source)}${cell(r.guard)}<td>${eff}</td><td>${m(r.meaningZh ?? "")}</td><td>${m(r.yearsZh ?? "")}</td></tr>`;
    })
    .join("");
  blocks.push(
    `<table class="bz-block bz-table bz-sans bz-table-dense" data-bz-split="rows" data-bz-kind="source-guard-table"><colgroup>${(hasOrigin ? ["10%", "18%", "11%", "11%", "10%", "24%", "16%"] : ["11%", "13%", "13%", "12%", "31%", "20%"]).map((w) => `<col style="width:${w}">`).join("")}</colgroup><thead><tr>${(hasOrigin ? ["对象", "出处", "源头", "护卫", "是否有效", "对你意味着什么", "哪年受影响"] : ["对象", "源头", "护卫", "是否有效", "对你意味着什么", "哪年受影响"]).map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>`,
  );
  if (sg.closingZh) blocks.push(`<p class="bz-p" data-bz-split="none"><b>怎么用这一页：</b>${m(sg.closingZh)}</p>`);
  return { kind: "source-guard", label: "出处 · 源头 · 护卫", titleZh: BAZI_SOURCE_GUARD_TITLE_ZH, en: BAZI_SOURCE_GUARD_TITLE_EN, blocks };
}

/** 化解指引：解法不进报告，只指到文末「订制化解析与化解」联系卡（内部链接） */
function remedyHintBlock(): string {
  return `<div class="bz-block bz-remedy" data-bz-kind="remedy-hint"><a href="#${BAZI_CONTACT_ANCHOR_ID}">${e(BAZI_REMEDY_HINT_ZH)}</a></div>`;
}

/** 节末「下一页」预告：frame.nextHints 里有这一节的 key 才出（逐月页、逐月三栏页不出） */
function nextHintBlock(frame: BaziReportFrame | undefined, key: string): string {
  const h = frame?.nextHints?.[key];
  const title = String(h?.titleZh || "").trim();
  const text = String(h?.textZh || "").trim();
  if (!title && !text) return "";
  return `<div class="bz-block bz-nxt" data-bz-kind="next-hint" data-bz-next="${e(key)}"><div class="bz-nxt-head"><span class="bz-nxt-k bz-sans">${e(spaced("下一页"))}</span>${title ? `<b>${m(title)}</b>` : ""}</div>${text ? `<div class="bz-nxt-text">${m(text)}</div>` : ""}</div>`;
}

/** 日期列表：最多 BAZI_TIMING_MAX_DATES 个，其余写「等」 */
export function timingDatesZh(dates: readonly string[] | undefined): string {
  const list = (dates || []).map((d) => String(d || "").trim()).filter(Boolean);
  if (!list.length) return "";
  const shown = list.slice(0, BAZI_TIMING_MAX_DATES).join("、");
  return list.length > BAZI_TIMING_MAX_DATES ? `${shown} 等` : shown;
}

function timingItem(p: BaziTimingPoint): string {
  const dates = timingDatesZh(p.datesZh);
  const sub = [p.monthRangeZh, dates].map((x) => String(x || "").trim()).filter(Boolean).join("　");
  return `<div class="bz-tl-item${p.likelihood === "most" ? " bz-tl-most" : " bz-tl-possible"}" data-bz-likelihood="${e(p.likelihood)}"><div class="bz-tl-when"><b>${e(p.year)} · ${e(p.whenZh)}</b>${
    sub ? `<span class="bz-tl-dates">${e(sub)}</span>` : ""
  }</div><div class="bz-tl-node"><i></i></div><div class="bz-tl-what"><div class="bz-tl-event"><span class="bz-tl-k">事</span>${m(p.eventZh)}</div><div class="bz-tl-reason"><span class="bz-tl-k">因</span>${m(p.reasonZh)}</div></div></div>`;
}

/**
 * 「可能事件应期」竖向时间线：每个时间点一块（不跨页拆开）；标题与图例和第一个点同块，避免标题孤悬页尾。
 * 字段缺省或为空不出。
 */
function timingBlocks(points: BaziTimingPoint[] | undefined): string[] {
  const list = (points || []).filter((p) => p && String(p.whenZh || "").trim());
  if (!list.length) return [];
  const sorted = list.slice().sort((a, b) => a.year - b.year);
  const head = `<div class="bz-caption bz-sans"><b>${e(spaced("可能事件应期"))}</b>${distinctiveTag("timing")}</div>`;
  return sorted.map(
    (p, i) => `<div class="bz-block bz-tl${i === 0 ? " bz-tl-first" : ""}${i === sorted.length - 1 ? " bz-tl-last" : ""}" data-bz-kind="timing-point">${i === 0 ? head : ""}${timingItem(p)}</div>`,
  );
}

function topicSections(section: BaziTopicSection, t: BaziPaletteTokens): Section[] {
  const baseLabel = BAZI_TOPIC_LABEL_ZH[section.topic] ?? section.topic;
  // 单身、离异的子女一节按「将来的孩子」写，只讲底子、不列年份
  const label = section.futureChildren ? `${baseLabel} · ${BAZI_FUTURE_CHILDREN_TITLE_ZH}` : baseLabel;
  const years = section.years?.map((y) => y.year) ?? [];
  const blocks: string[] = [];
  if (section.verdictZh) blocks.push(`<p class="bz-p bz-verdict">先说结论：<span class="bz-hl">${m(section.verdictZh)}</span></p>`);
  if (section.overviewZh) blocks.push(paragraphs(section.overviewZh));
  // 单身命主感情一节的四段
  for (const g of section.singleGuide || []) {
    blocks.push(`<div class="bz-block" data-bz-kind="single-guide"><div class="bz-caption bz-sans"><b>${e(spaced(g.titleZh))}</b></div></div>`);
    blocks.push(paragraphs(g.textZh));
  }
  if (section.yearScores?.length) blocks.push(yearBars(`${label}强度`, section.yearScores, t));
  for (const y of section.years || []) {
    blocks.push(`<p class="bz-p bz-year"><b>${e(yearZh(y.year))} · ${e(y.ganzhi)}</b>　${m(y.textZh)}</p>`);
  }
  blocks.push(...timingBlocks(section.timingPoints));
  if (section.windows?.length) blocks.push(cards(section.windows.map((w) => card(w.labelZh, w.whenZh, w.textZh))));
  blocks.push(...warningsBlock(section));
  if (section.adminOnlyZh?.length) {
    blocks.push(
      `<div class="bz-block bz-admin"><div class="bz-note-label bz-sans">${e(spaced("站长专属"))}</div>${section.adminOnlyZh.map((a) => `<p class="bz-note-text">${m(a)}</p>`).join("")}</div>`,
    );
  }
  const main: Section = { kind: `topic-${section.topic}`, label, titleZh: Array.from(label).join(label.length <= 2 ? "　" : ""), en: `${BAZI_TOPIC_LABEL_EN[section.topic] ?? ""} ${section.futureChildren ? "" : yearRange(years)}`.trim(), blocks };
  const out: Section[] = [main];
  // 逐月：按年分页（与样稿一致：每年一页「二〇二七 · 逐月」）
  for (const { year, rows } of groupMonthsByYear(section.months || [])) {
    out.push({
      kind: `months-${section.topic}-${year}`,
      label: `${label} · ${yearZh(year)} · 逐月`,
      titleZh: `${yearZh(year)} · 逐月`,
      en: `${BAZI_TOPIC_LABEL_EN[section.topic] ?? ""} · MONTH BY MONTH`,
      blocks: [monthStrip(rows, t), monthTable(rows)],
    });
  }
  return out;
}

/** 往后大势：每一段（一步大运的前 / 后五年）一张两列表，四行：感情、前途、钱、子女（单身、离异写「将来的孩子」） */
function outlookSection(frame: BaziReportFrame, view: BaziDiagnosisView): Section | null {
  const o = frame.outlook;
  if (!o?.halves?.length) return null;
  const future = view.marital?.status === "single" || view.marital?.status === "divorced";
  const blocks: string[] = [paragraphs(o.leadZh)];
  for (const h of o.halves) {
    const rows = [
      ["感情", h.relationshipZh],
      ["前途", h.careerZh],
      ["钱", h.wealthZh],
      [future ? BAZI_FUTURE_CHILDREN_TITLE_ZH : "子女", h.childrenZh],
    ].map(([k, v]) => ({ cells: [k!, v!], strongFirst: true }));
    blocks.push(table(["方面", "大势"], rows, { label: `${h.luckGanzhi}运 · ${h.labelZh}`, sub: h.yearsZh }, ["16%", "84%"]));
  }
  blocks.push(`<p class="bz-p bz-sans" data-bz-split="none" style="font-size:12px">${e(o.noteZh)}</p>`);
  return { kind: "outlook", label: BAZI_OUTLOOK_TITLE_ZH, titleZh: BAZI_OUTLOOK_TITLE_ZH, en: "THE YEARS AHEAD", blocks };
}

function crossSection(frame: BaziReportFrame, t: BaziPaletteTokens): Section | null {
  const cross = frame.cross;
  if (!cross || !cross.rows?.length) return null;
  const n = cross.rows.length;
  const title = `${COUNT_ZH[n] ?? n}线合看`;
  const cols = `5em repeat(${cross.years.length},minmax(0,1fr))`;
  const headerRow = `<span></span>${cross.years.map((y) => `<span class="bz-matrix-y">${e(yearZh(y))}</span>`).join("")}`;
  const bodyRows = cross.rows
    .map((r) => {
      const cells = cross.years
        .map((y) => {
          const c = r.cells.find((x) => x.year === y);
          return c
            ? `<span class="bz-matrix-cell" style="background:${(t.levels[c.level] ?? t.levels.steady).solid};color:${(t.levels[c.level] ?? t.levels.steady).ink}">${e(c.tagZh)}</span>`
            : `<span class="bz-matrix-cell bz-matrix-empty">—</span>`;
        })
        .join("");
      return `<span class="bz-matrix-k">${e(BAZI_TOPIC_LABEL_ZH[r.topic] ?? r.topic)}</span>${cells}`;
    })
    .join("");
  const allLevels = cross.rows.flatMap((r) => r.cells.map((c) => c.level));
  const blocks = [
    `<div class="bz-block bz-matrix bz-sans" data-bz-kind="cross-matrix"><div class="bz-matrix-grid" style="grid-template-columns:${cols}">${headerRow}${bodyRows}</div>${legend(allLevels, t)}</div>`,
  ];
  if (cross.highlights?.length) blocks.push(cards(cross.highlights.map((h) => card(h.labelZh, h.titleZh, h.textZh))));
  if (cross.closingZh) blocks.push(banner(cross.closingZh, yearRange(cross.years)));
  return { kind: "cross", label: `${title} · 结语`, titleZh: title, en: yearRange(cross.years), blocks };
}

/** 原局结构：全部类别逐行列出，没有的写「无」（盘面之后、分项之前） */
function structureSection(structure: BaziNatalStructure | undefined, chart: BaziChartSummary | undefined): Section | null {
  if (!structure?.groups?.length) return null;
  const rows = flattenStructure(structure.groups).map((r) => ({ cells: [r.groupStart ? r.groupZh : "", r.labelZh, r.membersZh, r.sideZh, r.stateZh, r.noteZh], strongFirst: true, firstTagHtml: distinctiveTag(r.groupKey ? `structure:${r.groupKey}` : null) }));
  const blocks: string[] = [];
  if (chart) blocks.push(`<p class="bz-p" data-bz-split="none">${e([chart.pillars.year, chart.pillars.month, chart.pillars.day, chart.pillars.hour].join("　"))}　· 日主${e(chart.dayMaster)}。日柱、时柱为家里，年柱、月柱为家外。</p>`);
  blocks.push(table(["类别", "关系", "哪几柱哪几字", "家里 / 家外", "隔位 · 生效", "说明"], rows, undefined, ["15%", "17%", "19%", "10%", "15%", "24%"], "bz-table-dense"));
  return { kind: "structure", label: "原局结构", titleZh: "原局结构", en: "NATAL STRUCTURE", blocks };
}

/** 逐月三栏：每年一页，每格先列引动关系再一句意思，没有引动写「平」；页尾合的变动 */
function monthGridSections(grid: BaziMonthGrid | undefined): Section[] {
  if (!grid?.years?.length) return [];
  return grid.years.map((y: BaziMonthGridYear) => {
    const blocks: string[] = [];
    if (y.headlineZh) blocks.push(`<p class="bz-p" data-bz-split="none"><b>年总纲：</b>${m(y.headlineZh)}</p>`);
    const visible = monthGridRows(y.rows);
    const rows = visible.map((r) => ({
      cells: [
        `${r.ganzhi}\n${r.rangeZh}${r.hiddenNotesZh?.length ? "\n合的变动" : ""}`,
        ...grid.columns.map((c) => {
          const cell = monthGridCellLines(r.cells[c]);
          return cell.flat ? "平" : [...cell.triggers, ...(cell.textZh ? [`→ ${cell.textZh}`] : [])].join("\n");
        }),
      ],
      highlight: !!r.hiddenNotesZh?.length,
      strongFirst: true,
    }));
    const restW = `${Math.floor(88 / grid.columns.length)}%`;
    blocks.push(table(["月", ...grid.columns.map((c) => BAZI_GRID_COLUMN_LABEL_ZH[c])], rows, undefined, ["12%", ...grid.columns.map(() => restW)], "bz-table-dense bz-table-pre"));
    const notes = visible.filter((r) => r.hiddenNotesZh?.length);
    if (notes.length) {
      blocks.push(`<div class="bz-block bz-note"><div class="bz-note-label bz-sans">${e(spaced("合的变动"))}</div>${notes.map((r) => `<div class="bz-note-text"><b>${e(r.ganzhi)}月</b>　${m(r.hiddenNotesZh!.join("；"))}</div>`).join("")}</div>`);
    }
    return { kind: `grid-${y.year}`, label: `${yearZh(y.year)} · 逐月三栏`, titleZh: `${yearZh(y.year)} · 逐月三栏`, en: `${y.ganzhi} · WEALTH / BONDS / CAREER`, blocks };
  });
}

/** Ⅲ 做功：四段 → 路线图 → 动作表 → 一句话（旧单没有四段时用逐条细看顶上；没有动作时退回旧三列表） */
function workingsSection(frame: BaziReportFrame, view: BaziDiagnosisView, t: BaziPaletteTokens): Section | null {
  const w = frame.workings;
  if (!w || (!w.rows?.length && !w.actions?.length && !w.details?.length && !w.insights?.length && !w.summaryZh)) return null;
  const blocks: string[] = [what("这一页说：一般人看不出来的几件事，再画一张路线图。")];
  const four: BaziKeyCard[] = w.insights?.length
    ? w.insights
    : (w.details ?? []).slice(0, 4).map((d) => ({ titleZh: `${d.nameZh} · ${d.comboZh}`, textZh: `${d.gainLossZh}${/[。！？]$/.test(d.gainLossZh) ? "" : "。"}毛病：${d.flawZh}` }));
  const NUM = ["一", "二", "三", "四"];
  if (four.length) blocks.push(`<div class="bz-block bz-four">${four.slice(0, 4).map((c, i) => `<div class="bz-four-item"><div class="bz-four-t">${NUM[i]}　${e(c.titleZh)}</div><p>${hlText(c.textZh, c.keyZh)}</p></div>`).join("")}</div>`);
  const pillars = chartPillars(view);
  if (pillars) blocks.push(figure("路线图", buildWorkingsRouteSvg(pillars, view.chart?.natalStructure, w, reportChartThemeOf(t))));
  if (w.actions?.length) {
    blocks.push(table(
      ["动作", "你做什么", "得到什么 · 毛病在哪"],
      w.actions.map((a) => ({ cells: [`${a.actionZh}\n${a.comboZh}`, a.doZh, `${a.gainZh}${a.flawZh ? `\n毛病：${a.flawZh}` : ""}`], strongFirst: true })),
      { label: "动作表" },
      ["16%", "36%", "48%"],
      "bz-table-pre",
    ));
  } else if (w.rows?.length) blocks.push(threeColTable(["项目", "组合", "说明"], w.rows));
  if (w.summaryZh) blocks.push(banner(`一句话：${w.summaryZh}`));
  return { kind: "workings", label: "做功：钱和名分怎么来，毛病在哪", titleZh: "做功：钱和名分怎么来，毛病在哪", en: "HOW IT WORKS", blocks };
}

/** Ⅱ 家里 · 家外：引子 → 家外 | 怎么牵在一起 | 家里 → 各放了什么（十神计数）→ 一句话 */
function insideOutsideSection(frame: BaziReportFrame, view: BaziDiagnosisView, t: BaziPaletteTokens): Section | null {
  const io = frame.insideOutside;
  if (!io) return null;
  const pillars = chartPillars(view);
  const gz = (a: string, pa: string | undefined, b: string, pb: string | undefined) => (pa && pb ? `${a} ${pa} · ${b} ${pb}` : "");
  const side = (label: string, head: string, x: { basisZh: string; textZh: string }, cls: string) =>
    `<div class="bz-io-side ${cls}"><div class="bz-card-label bz-sans">${e(spaced(label))}</div><div class="bz-io-title">${e(head || x.basisZh)}</div>${head && x.basisZh !== head ? `<div class="bz-io-basis bz-sans">${e(x.basisZh)}</div>` : ""}<div class="bz-card-text">${m(x.textZh)}</div></div>`;
  const flows = (io.flows || [])
    .map((f) => `<div class="bz-io-flow"><b>${e(f.nameZh)} · ${e(f.basisZh)}</b><div>${m(f.textZh)}</div></div>`)
    .join("");
  const blocks = [what("这一页说：哪些东西在你自己手上，哪些在外面别人那里，两边怎么牵在一起。")];
  if (io.leadZh) blocks.push(`<p class="bz-p" data-bz-split="none">${hlText(io.leadZh, io.leadKeyZh)}</p>`);
  blocks.push(`<div class="bz-block bz-io">${side("家外", gz("年", pillars?.year, "月", pillars?.month), io.outsideZh, "bz-io-out")}<div class="bz-io-mid">${flows}</div>${side("家里", gz("日", pillars?.day, "时", pillars?.hour), io.insideZh, "bz-io-in")}</div>`);
  if (pillars) blocks.push(figure("家外和家里各放了什么", buildHouseSvg(pillars, reportChartThemeOf(t), combinedFromStructure(view.chart?.natalStructure))));
  if (io.summaryZh) blocks.push(banner(`一句话：${io.summaryZh}`));
  return { kind: "inside-outside", label: "家里 · 家外", titleZh: "家里 · 家外", en: "INSIDE / OUTSIDE", blocks };
}

function adminOtherSection(view: BaziDiagnosisView): Section | null {
  const list = (view.adminOnlyOtherZh || []).map((x) => String(x || "").trim()).filter(Boolean);
  if (!list.length) return null;
  return {
    kind: "admin-other",
    label: "站长专属 · 其他",
    titleZh: "站长专属 · 其他",
    en: "ADMIN ONLY",
    blocks: list.map((x) => `<div class="bz-block bz-admin"><p class="bz-note-text">${m(x)}</p></div>`),
  };
}

/** 报告最后：「订制化解析与化解」联系卡 + 免责声明（同一块，不拆开、始终在全文最末） */
function closingBlock(qrDataUri: string | null): string {
  const svc = BAZI_CUSTOM_SERVICE;
  const qr = qrDataUri && svc.wechatQrUrl
    ? `<div class="bz-contact-qr"><img class="bz-qr-img" src="${e(qrDataUri)}" alt="" data-pdf-original="1"><span class="bz-sans">微信扫码</span></div>`
    : "";
  return `<div class="bz-block bz-closing" data-bz-kind="closing" id="${BAZI_CONTACT_ANCHOR_ID}"><div class="bz-contact"><div class="bz-contact-body"><div class="bz-card-title">${e(svc.titleZh)}</div><div class="bz-card-text">${e(svc.textZh)}</div><div class="bz-contact-mail"><span class="bz-sans">邮箱</span>${e(svc.email)}</div></div>${qr}</div><p class="bz-disclaimer bz-sans">${e(GUOXUE_DISCLAIMER)}</p></div>`;
}

/** 本报告的节序（封面之后）：总述 → 先看这个局 →（原局结构）→ 承载旺点贵点 →（源头护卫）→ 家里家外 → 做功 → 各勾选项（含逐月页）→ 多线合看 → 站长专属 · 其他 */
export function buildBaziReportSections(view: BaziDiagnosisView): Section[] {
  const frame = view.frame;
  const t = resolveBaziPalette(frame?.palette);
  const list: (Section | null)[] = [introSection(view)];
  if (frame) list.push(imagerySection(frame));
  list.push(structureSection(view.chart?.natalStructure, view.chart));
  // 承载旺点贵点 → 家里家外 → 做功，三页连着（照站长认可的样稿）
  // 源头 · 护卫紧跟在承载旺点贵点之后（新版才有）
  if (frame) list.push(pointsSection(frame, view, t), sourceGuardSection(frame, t), insideOutsideSection(frame, view, t), workingsSection(frame, view, t));
  const order = new Map((view.topics || []).map((topic, i) => [topic, i]));
  const sections = [...(view.sections || [])].sort((a, b) => (order.get(a.topic) ?? 99) - (order.get(b.topic) ?? 99));
  const topicParts: Section[] = sections.flatMap((s) => topicSections(s, t));
  const tail: (Section | null)[] = frame ? [outlookSection(frame, view), ...monthGridSections(frame.monthGrid), crossSection(frame, t)] : [];
  tail.push(adminOtherSection(view));
  const all = [...list, ...topicParts, ...tail].filter((s): s is Section => !!s);
  // 化解指引（站长 2026-12-05）：这一节正文里有警告记号，节末（预告之前）出一行小字，链接到文末联系卡；站长本人的视图不出
  const adminView = (view.adminOnlyOtherZh || []).some((x) => String(x || "").trim()) || (view.sections || []).some((x) => (x.adminOnlyZh?.length ?? 0) > 0);
  if (!adminView) {
    for (const s of all) {
      if (s.kind.startsWith("admin") || s.kind.startsWith("months-") || s.kind.startsWith("grid-")) continue;
      if (s.blocks.some((b) => b.includes('class="bz-mk bz-wn"'))) s.blocks.push(remedyHintBlock());
    }
  }
  // 节末「下一页」预告（frame.nextHints 按节 kind 取；没有就不出）
  for (const s of all) {
    const hint = nextHintBlock(frame, s.kind);
    if (hint) s.blocks.push(hint);
  }
  // 节号：逐月页沿用所属勾选项的节号
  let n = 0;
  let prevGrid = false;
  for (const s of all) {
    if (s.kind.startsWith("months-") || (s.kind.startsWith("grid-") && prevGrid)) s.num = roman(n);
    else s.num = roman(++n);
    prevGrid = s.kind.startsWith("grid-");
  }
  return all;
}

/** 报告题名（文件名与 <title> 用） */
export function baziReportTitle(view: BaziDiagnosisView): string {
  return stripBaziMarks(String(view.frame?.cover?.titleZh || "")).trim() || "命理细断";
}

// ─── 样式与分页脚本 ───────────────────────────────────

function css(t: BaziPaletteTokens): string {
  // 色值变量与结果页同名（组件库 paletteCssVars）：--bz-primary / --bz-secondary / --bz-band-from …
  const vars = Object.entries(paletteCssVars(t)).map(([k, v]) => `${k}:${v};`).join(" ");
  return `
@page { size: A4; margin: 0; }
:root { ${vars}
  --bz-serif:"Noto Serif CJK SC","Noto Serif SC","Source Han Serif SC","Songti SC","STSong","SimSun",serif;
  --bz-sans:var(--bz-serif);
}
html, body { margin:0; padding:0; background:#fff; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
/* 用带 id 的选择器压过排版服务的统一字体，保留宋体标题与正文 */
#bz-report, #bz-report *:not(img) { font-family:var(--bz-serif) !important; -webkit-print-color-adjust:exact !important; print-color-adjust:exact !important; }
#bz-report .bz-sans, #bz-report .bz-sans *:not(img) { font-family:var(--bz-sans) !important; }
#bz-report { color:var(--bz-text); font-size:10.5pt; line-height:1.85; }
#bz-report.bz-paged > .bz-source { display:none; }
.bz-source > section { break-before:page; page-break-before:always; }
.bz-source > section:first-child { break-before:auto; page-break-before:auto; }

.bz-page { position:relative; width:210mm; height:297mm; overflow:hidden; box-sizing:border-box;
  background:linear-gradient(180deg,var(--bz-page-from) 0%,var(--bz-page-to) 100%);
  break-after:page; page-break-after:always; break-inside:avoid; }
.bz-page:last-child { break-after:auto; page-break-after:auto; }
.bz-stripe { position:absolute; left:0; top:0; bottom:0; width:5mm; background:linear-gradient(180deg,var(--bz-band-from),var(--bz-band-to)); }
.bz-frame { position:absolute; left:7.5mm; right:7.5mm; top:7mm; bottom:7mm; border:0.25mm solid var(--bz-rule); pointer-events:none; }
.bz-wm { position:absolute; left:50%; top:46%; width:118mm; height:118mm; transform:translate(-50%,-50%); color:var(--bz-primary); opacity:0.05; pointer-events:none; z-index:0; }
.bz-wm svg { width:100%; height:100%; display:block; }
.bz-body { position:absolute; left:18mm; right:18mm; top:20mm; bottom:22mm; overflow:hidden; z-index:1; }
.bz-foot { position:absolute; left:18mm; right:18mm; bottom:11mm; display:flex; justify-content:space-between; font-size:7.5pt; letter-spacing:0.18em; color:var(--bz-muted); }

.bz-head { display:flex; align-items:baseline; gap:5mm; border-bottom:0.25mm solid var(--bz-rule); padding-bottom:4mm; margin-bottom:6mm; }
.bz-num { color:var(--bz-accent-ink); font-size:8.5pt; min-width:6mm; }
.bz-title { margin:0; font-size:21pt; font-weight:600; letter-spacing:0.12em; color:var(--bz-primary); line-height:1.3; }
.bz-en { margin-left:auto; font-size:7pt; letter-spacing:0.28em; color:var(--bz-muted); }
.bz-cont { font-size:8pt; letter-spacing:0.2em; color:var(--bz-muted); border-bottom:0.25mm solid var(--bz-rule); padding-bottom:2mm; margin-bottom:5mm; }

.bz-p { margin:0 0 3.2mm; text-align:justify; }
.bz-year b { color:var(--bz-primary); font-weight:600; }
.bz-verdict { font-size:11pt; }
.bz-hl { background:linear-gradient(transparent 76%, var(--bz-highlight) 76%, var(--bz-highlight) 96%, transparent 96%); font-weight:600; -webkit-box-decoration-break:clone; box-decoration-break:clone; }

/* 亮点橙色、警告红色：粗体加底线；深色条幅与表头上换浅橙、浅红 */
.bz-mk { font-weight:700; text-decoration:underline; text-decoration-thickness:0.25mm; text-underline-offset:0.7mm; }
.bz-remedy { margin-top:2mm; font-size:8pt; line-height:1.7; color:var(--bz-muted); }
.bz-remedy a { color:inherit; text-decoration:underline; text-underline-offset:1.5pt; }
.bz-gd { color:var(--bz-good); }
.bz-wn { color:var(--bz-warn); }
.bz-banner .bz-gd, .bz-what .bz-gd, .bz-table th .bz-gd { color:var(--bz-good-on); }
.bz-banner .bz-wn, .bz-what .bz-wn, .bz-table th .bz-wn { color:var(--bz-warn-on); }
.bz-td-miss { color:var(--bz-muted) !important; }
.bz-td-note { color:var(--bz-muted); font-size:0.92em; }
.bz-sg-fig svg { width:100%; height:auto; display:block; }
.bz-title-long { font-size:17pt; letter-spacing:0.04em; }
.bz-head .bz-en { white-space:nowrap; flex-shrink:0; }
.bz-ou-wrap { break-inside:avoid; margin:2mm 0 5mm; }
.bz-ou-wrap .bz-cards { margin:0; }
.bz-tf { display:inline-block; margin-left:2mm; padding:0 1.2mm; border:0.2mm solid var(--bz-accent); border-radius:0.5mm; color:var(--bz-accent); font-size:6.6pt; font-weight:500; line-height:3.6mm; letter-spacing:0.08em; vertical-align:middle; white-space:nowrap; }
.bz-tf-note { margin:2mm 0 0; font-size:8pt; line-height:1.7; color:var(--bz-muted); }
.bz-tf-note .bz-tf { margin:0 1.6mm 0 0; }
.bz-ou .bz-card { border-top-color:var(--bz-accent); }
.bz-ou-list { margin:1.5mm 0 0; padding-left:1.1em; font-size:8.4pt; line-height:1.7; color:inherit; }
.bz-ou-tail { margin-top:1.5mm; }
.bz-nxt { margin:4mm 0 2mm; padding:2.6mm 4mm; background:var(--bz-primary-soft); border-left:0.8mm solid var(--bz-accent); break-inside:avoid; }
.bz-nxt-head { font-size:10pt; color:var(--bz-primary); }
.bz-nxt-head b { font-weight:600; }
.bz-nxt-k { font-size:7pt; color:var(--bz-accent-ink); margin-right:3mm; }
.bz-nxt-text { margin-top:1mm; font-size:8.6pt; line-height:1.75; color:var(--bz-text); }

.bz-cards { display:grid; gap:3.5mm; margin:2mm 0 5mm; }
.bz-card { background:var(--bz-card); border-top:0.6mm solid var(--bz-secondary); padding:3.5mm 4mm 4mm; }
.bz-card-label { font-size:7pt; letter-spacing:0.15em; color:var(--bz-secondary); margin-bottom:1.5mm; }
.bz-card-title { font-size:12.5pt; font-weight:600; color:var(--bz-primary); margin-bottom:1.5mm; line-height:1.5; }
.bz-card-text { font-size:8.8pt; line-height:1.75; color:var(--bz-muted); }

.bz-banner { background:var(--bz-primary); color:var(--bz-on-primary); padding:4mm 5mm; margin:3mm 0 5mm; display:flex; align-items:baseline; gap:5mm; flex-wrap:wrap; }
.bz-banner-text { font-size:12pt; line-height:1.7; letter-spacing:0.03em; }
.bz-banner-tag { font-size:7.5pt; letter-spacing:0.12em; opacity:0.78; }

.bz-table { width:100%; border-collapse:collapse; margin:1mm 0 5mm; font-size:8.8pt; line-height:1.6; table-layout:fixed; }
.bz-table caption { caption-side:top; text-align:left; padding:0 0 2mm; font-size:8pt; color:var(--bz-muted); }
.bz-caption b { color:var(--bz-primary); font-weight:600; margin-right:3mm; }
.bz-table th { background:var(--bz-primary); color:var(--bz-on-primary); text-align:left; font-weight:600; font-size:8pt; letter-spacing:0.1em; padding:2.6mm 3mm; }
.bz-table td { background:var(--bz-card); padding:2mm 3mm; border-bottom:0.2mm solid var(--bz-rule); vertical-align:top; color:var(--bz-text); }
.bz-table tr.bz-row-hl td { background:var(--bz-primary-soft); }
.bz-td-strong { color:var(--bz-primary) !important; font-weight:600; }
.bz-table tr { break-inside:avoid; }
.bz-table-dense { font-size:7.8pt; line-height:1.5; }
.bz-table-dense td { padding:1.6mm 2mm; }
.bz-table-pre td { white-space:pre-line; }

.bz-bars, .bz-strip, .bz-matrix { margin:2mm 0 5mm; font-size:8pt; }
.bz-bars .bz-caption, .bz-strip .bz-caption { margin-bottom:2mm; color:var(--bz-muted); }
.bz-bar-row { display:grid; grid-template-columns:12mm 1fr 18mm; align-items:center; gap:3mm; height:6.2mm; }
.bz-bar-year { color:var(--bz-text); font-weight:600; }
.bz-bar-track { height:3.6mm; background:var(--bz-primary-soft); position:relative; display:block; }
.bz-bar-fill { position:absolute; left:0; top:0; bottom:0; display:block; }
.bz-bar-tag { text-align:right; color:var(--bz-muted); font-size:7.5pt; }
.bz-legend { display:flex; gap:4mm; margin-top:2mm; color:var(--bz-muted); font-size:7pt; }
.bz-legend i { display:inline-block; width:3mm; height:2.2mm; margin-right:1.2mm; vertical-align:middle; }

.bz-strip-grid { display:grid; grid-template-columns:12mm 1fr; row-gap:1mm; align-items:center; }
.bz-strip-k { font-size:7.5pt; color:var(--bz-text); }
.bz-strip-row { display:grid; gap:0.8mm; }
.bz-strip-m { text-align:center; font-size:6.5pt; color:var(--bz-muted); }
.bz-strip-cell { text-align:center; font-size:7.5pt; padding:1.6mm 0; }

.bz-matrix-grid { display:grid; gap:1mm; }
.bz-matrix-y { text-align:center; font-size:7pt; color:var(--bz-muted); }
.bz-matrix-k { align-self:center; font-size:8.5pt; color:var(--bz-text); }
.bz-matrix-cell { text-align:center; padding:4.2mm 1mm; font-size:8.2pt; }
.bz-matrix-empty, .bz-strip-empty { background:var(--bz-primary-soft); color:var(--bz-muted); opacity:0.7; }

.bz-note, .bz-admin { background:var(--bz-callout); border-left:0.7mm solid var(--bz-accent); padding:3mm 4.5mm; margin:2mm 0 4mm; }
.bz-admin { border-left-style:dashed; }
.bz-note-label { font-size:7.2pt; letter-spacing:0.08em; color:var(--bz-accent-ink); margin-bottom:1mm; }
.bz-note-text { font-size:8.8pt; line-height:1.75; color:var(--bz-text); margin:0; }

.bz-chart { background:var(--bz-card); border-top:0.6mm solid var(--bz-secondary); padding:4mm 5mm; margin:0 0 5mm; }
.bz-chart-pillars { display:grid; grid-template-columns:repeat(4,1fr); text-align:center; gap:3mm; }
.bz-pillar span { display:block; font-size:7.2pt; letter-spacing:0.2em; color:var(--bz-muted); }
.bz-pillar b { display:block; font-size:17pt; font-weight:600; color:var(--bz-primary); letter-spacing:0.1em; }
.bz-chart-meta { display:flex; flex-wrap:wrap; gap:6mm; justify-content:center; margin-top:3mm; font-size:8pt; color:var(--bz-text); }
.bz-chart-conv { margin:3mm 0 0; padding-left:4mm; font-size:7.5pt; color:var(--bz-muted); line-height:1.7; }

.bz-io { display:grid; grid-template-columns:1fr 1.5fr 1fr; gap:3.5mm; margin:2mm 0 5mm; }
.bz-io-side { background:var(--bz-card); border-top:0.6mm solid var(--bz-secondary); padding:4mm; }
.bz-io-side.bz-io-out { border-top-color:var(--bz-accent); }
.bz-io-title { font-size:13pt; font-weight:600; color:var(--bz-primary); letter-spacing:0.06em; margin:1mm 0 2mm; line-height:1.5; }
.bz-io-basis { font-size:7.5pt; color:var(--bz-muted); margin:-1mm 0 2mm; }
.bz-io-mid { background:var(--bz-card); border-top:0.6mm solid var(--bz-accent); padding:2mm 4mm; }
.bz-io-flow { padding:2.5mm 0; border-bottom:0.2mm dotted var(--bz-rule); font-size:8.6pt; line-height:1.7; }
.bz-io-flow:last-child { border-bottom:none; }
.bz-io-flow b { display:block; color:var(--bz-accent-ink); margin-bottom:0.8mm; }
.bz-what { background:var(--bz-primary); color:var(--bz-on-primary); font-size:8.8pt; letter-spacing:0.04em; padding:2.6mm 4.5mm; margin:0 0 4mm; }
.bz-fig { margin:1mm 0 5mm; }
.bz-fig-title { font-size:10.5pt; font-weight:600; color:var(--bz-primary); border-left:1mm solid var(--bz-accent); padding-left:2.5mm; margin:0 0 2.5mm; line-height:1.4; }
.bz-fig svg { width:100%; height:auto; display:block; }
.bz-four { display:grid; grid-template-columns:1fr 1fr; gap:3.5mm; margin:0 0 5mm; }
.bz-four-item { background:var(--bz-card); border-left:0.8mm solid var(--bz-accent); padding:3mm 4mm; }
.bz-four-t { font-size:10pt; font-weight:600; color:var(--bz-primary); margin-bottom:1.2mm; }
.bz-four-item p { margin:0; font-size:8.6pt; line-height:1.75; color:var(--bz-text); text-align:justify; }

.bz-tl { margin:0; }
.bz-tl-first { margin-top:3mm; }
.bz-tl-last { margin-bottom:5mm; }
.bz-tl .bz-caption { margin-bottom:2mm; color:var(--bz-muted); font-size:8pt; display:flex; align-items:center; }
.bz-tl-legend { display:inline-flex; gap:4mm; margin-left:auto; font-size:7pt; }
.bz-tl-dot { display:inline-block; width:2.6mm; height:2.6mm; border-radius:50%; margin-right:1.2mm; vertical-align:-0.3mm; box-sizing:border-box; border:0.45mm solid var(--bz-primary); }
.bz-tl-dot-most { background:var(--bz-primary); }
.bz-tl-dot-possible { background:var(--bz-card); }
.bz-tl-item { display:grid; grid-template-columns:42mm 6mm 1fr; column-gap:2mm; break-inside:avoid; }
.bz-tl-when { padding:1.6mm 0 3mm; text-align:right; }
.bz-tl-when b { display:block; color:var(--bz-primary); font-weight:600; font-size:10pt; line-height:1.5; }
.bz-tl-dates { display:block; font-size:7.3pt; line-height:1.6; color:var(--bz-muted); }
.bz-tl-node { position:relative; }
.bz-tl-node::before { content:""; position:absolute; left:50%; top:0; bottom:0; width:0.35mm; margin-left:-0.175mm; background:var(--bz-rule); }
.bz-tl-first .bz-tl-node::before { top:2.8mm; }
.bz-tl-last .bz-tl-node::before { bottom:auto; height:2.8mm; }
.bz-tl-node i { position:absolute; left:50%; top:2.6mm; width:3.2mm; height:3.2mm; margin-left:-1.6mm; border-radius:50%; box-sizing:border-box; border:0.5mm solid var(--bz-primary); background:var(--bz-card); }
.bz-tl-most .bz-tl-node i { background:var(--bz-primary); }
.bz-tl-what { padding:1.6mm 0 3mm; font-size:9pt; line-height:1.75; }
.bz-tl-event { font-weight:600; color:var(--bz-text); }
.bz-tl-reason { color:var(--bz-muted); }
.bz-tl-k { display:inline-block; font-size:7.5pt; color:var(--bz-accent-ink); margin-right:2mm; font-weight:400; }

.bz-closing { margin-top:6mm; break-inside:avoid; }
.bz-contact { display:flex; gap:6mm; align-items:center; background:var(--bz-card); border-top:0.6mm solid var(--bz-accent); padding:4.5mm 5mm; }
.bz-contact-body { flex:1 1 auto; min-width:0; }
.bz-contact-mail { margin-top:2mm; font-size:10pt; color:var(--bz-primary); }
.bz-contact-mail span { font-size:7.5pt; color:var(--bz-muted); margin-right:3mm; letter-spacing:0.1em; }
.bz-contact-qr { flex:0 0 28mm; text-align:center; font-size:7pt; color:var(--bz-muted); }
#bz-report .bz-contact-qr img.bz-qr-img { display:block !important; width:28mm !important; height:28mm !important; max-width:none !important; max-height:none !important; object-fit:contain !important; margin:0 auto 1mm; }
.bz-disclaimer { margin:4mm 0 0; font-size:7.5pt; line-height:1.7; color:var(--bz-muted); text-align:center; }

.bz-cover { position:absolute; inset:0; display:flex; flex-direction:column; }
.bz-page.bz-cover-page .bz-body { top:26mm; bottom:22mm; }
.bz-kicker { font-size:8pt; letter-spacing:0.2em; color:var(--bz-muted); margin-top:6mm; }
.bz-cover-title { margin:8mm 0 0; font-size:46pt; font-weight:600; letter-spacing:0.14em; color:var(--bz-primary); line-height:1.2; }
.bz-cover-sub { margin-top:6mm; font-size:19pt; letter-spacing:0.3em; color:var(--bz-secondary); }
.bz-cover-tagline { margin-top:3mm; font-size:8.5pt; letter-spacing:0.25em; color:var(--bz-muted); }
.bz-couplet { margin-top:6mm; font-size:11pt; line-height:2; color:var(--bz-primary); }
.bz-couplet-lower { padding-left:11mm; }
.bz-couplet-h { color:var(--bz-accent-ink); font-size:9.5pt; letter-spacing:0.1em; }
.bz-couplet-k { font-size:9.5pt; margin-right:3mm; letter-spacing:0.05em; }
.bz-cover-art { flex:1 1 auto; min-height:0; display:flex; align-items:center; justify-content:center; padding:5mm 0; }
.bz-cover-frame { height:100%; max-height:118mm; aspect-ratio:2/3; overflow:hidden; background:var(--bz-primary-soft); box-shadow:0 0.6mm 2.4mm rgba(0,0,0,0.08); }
#bz-report .bz-cover-frame img.bz-cover-img { display:block !important; width:100% !important; height:100% !important; max-width:none !important; max-height:none !important; object-fit:cover !important; object-position:center !important; }
.bz-cover-meta { border-top:0.25mm solid var(--bz-rule); padding-top:4mm; font-size:8.6pt; line-height:2; color:var(--bz-text); }
.bz-meta-k { display:inline-block; min-width:12mm; margin-right:3mm; color:var(--bz-primary); font-size:8pt; }
`;
}

/** 半透明水印：双框 + 菱形 + 短线（不含文字） */
const WATERMARK_SVG = `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor"><rect x="10" y="10" width="180" height="180" rx="6" stroke-width="5"/><rect x="22" y="22" width="156" height="156" rx="3" stroke-width="1.6"/><path d="M100 46 L124 78 L100 110 L76 78 Z" stroke-width="2.2"/><path d="M38 60 H70 M130 60 H162" stroke-width="2"/><path d="M46 110 v40 M80 104 v46 M120 104 v46 M154 110 v40" stroke-width="2.4" stroke-dasharray="6 5"/></svg>`;

/** 浏览器端分页脚本（字符串，内联进 HTML）。块类型：data-bz-split="rows" 表格按行拆；"text" 纯文本段按句拆；其余整块。 */
const PAGINATE_SCRIPT = `(function(){
  var root = document.getElementById('bz-report');
  if (!root) return;
  var src = root.querySelector('.bz-source');
  var shellTpl = document.getElementById('bz-page-shell');
  var pagesEl, pages, body, fresh, label, title, table;
  function pad(n){ return n < 10 ? '0' + n : String(n); }
  function over(){ return body.scrollHeight > body.clientHeight + 1; }
  function newPage(extraClass){
    var p = shellTpl.content.firstElementChild.cloneNode(true);
    if (extraClass) p.classList.add(extraClass);
    p.querySelector('.bz-foot-label').textContent = label;
    pagesEl.appendChild(p);
    pages.push(p);
    body = p.querySelector('.bz-body');
    fresh = true;
    return body;
  }
  function nextPage(){
    newPage();
    var c = document.createElement('div');
    c.className = 'bz-cont bz-sans';
    c.textContent = title + ' · 续';
    body.appendChild(c);
  }
  function freshTable(b){
    table = b.cloneNode(false);
    if (b.caption) table.appendChild(b.caption.cloneNode(true));
    var cg = b.querySelector('colgroup');
    if (cg) table.appendChild(cg.cloneNode(true));
    if (b.tHead) table.appendChild(b.tHead.cloneNode(true));
    table.appendChild(document.createElement('tbody'));
    body.appendChild(table);
  }
  function placeRows(b){
    var rows = b.tBodies[0].rows;
    freshTable(b);
    for (var ri = 0; ri < rows.length; ri++) {
      var r = rows[ri].cloneNode(true);
      table.tBodies[0].appendChild(r);
      if (over()) {
        table.tBodies[0].removeChild(r);
        var empty = !table.tBodies[0].rows.length;
        if (empty && fresh) { table.tBodies[0].appendChild(r); fresh = false; continue; }
        if (empty) body.removeChild(table);
        nextPage();
        freshTable(b);
        table.tBodies[0].appendChild(r);
      }
      fresh = false;
    }
  }
  function placeText(b){
    var text = b.textContent || '';
    var parts = text.match(/[^。！？；]+[。！？；」』”）]*/g) || [text];
    var p = b.cloneNode(false);
    p.textContent = '';
    body.appendChild(p);
    for (var pi = 0; pi < parts.length; pi++) {
      var before = p.textContent;
      p.textContent = before + parts[pi];
      if (over() && !(fresh && !before)) {
        p.textContent = before;
        if (!before) body.removeChild(p);
        nextPage();
        p = b.cloneNode(false);
        p.textContent = parts[pi];
        body.appendChild(p);
      }
      fresh = false;
    }
  }
  function placeSent(b){
    var kids = b.children;
    var p = b.cloneNode(false);
    body.appendChild(p);
    for (var ki = 0; ki < kids.length; ki++) {
      var k = kids[ki].cloneNode(true);
      var had = p.childNodes.length > 0;
      p.appendChild(k);
      if (over() && !(fresh && !had)) {
        p.removeChild(k);
        if (!had) body.removeChild(p);
        nextPage();
        p = b.cloneNode(false);
        p.appendChild(k);
        body.appendChild(p);
      }
      fresh = false;
    }
  }
  function layout(){
    var old = root.querySelector('.bz-pages');
    if (old) old.parentNode.removeChild(old);
    root.classList.remove('bz-paged');
    pagesEl = document.createElement('div');
    pagesEl.className = 'bz-pages';
    root.appendChild(pagesEl);
    pages = [];
    var sections = src.children;
    for (var si = 0; si < sections.length; si++) {
      var sec = sections[si];
      label = sec.getAttribute('data-bz-label') || '';
      title = sec.getAttribute('data-bz-title') || label;
      if (sec.getAttribute('data-bz-kind') === 'cover') {
        newPage('bz-cover-page');
        body.appendChild(sec.firstElementChild.cloneNode(true));
        continue;
      }
      newPage();
      var blocks = sec.children;
      for (var bi = 0; bi < blocks.length; bi++) {
        var b = blocks[bi];
        if (b.classList.contains('bz-head')) { body.appendChild(b.cloneNode(true)); continue; }
        var c = b.cloneNode(true);
        body.appendChild(c);
        if (!over()) { fresh = false; continue; }
        body.removeChild(c);
        var split = b.getAttribute('data-bz-split');
        if (split === 'rows' && b.tBodies && b.tBodies[0] && b.tBodies[0].rows.length > 1) { placeRows(b); continue; }
        if (split === 'text' && b.children.length === 0) { placeText(b); continue; }
        if (split === 'sent' && b.children.length > 1) { placeSent(b); continue; }
        if (!fresh) nextPage();
        body.appendChild(c);
        fresh = false;
      }
    }
    for (var i = 0; i < pages.length; i++) {
      pages[i].querySelector('.bz-foot-num').textContent = pad(i + 1);
      pages[i].setAttribute('data-bz-page', String(i + 1));
    }
    root.classList.add('bz-paged');
    root.setAttribute('data-bz-pages', String(pages.length));
    root.dataset.ready = 'true';
    return pages.length;
  }
  root.__layoutBooklet = function(){
    var fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    return fonts.then(function(){ return layout(); });
  };
  window.addEventListener('load', function(){ root.__layoutBooklet(); });
})();`;

/** 纯函数：结果视图 → 自包含 HTML（内联样式与分页脚本；图片用可访问地址）。 */
export function renderBaziReportHtml(view: BaziDiagnosisView, options: BaziReportHtmlOptions = {}): string {
  const t = resolveBaziPalette(view.frame?.palette);
  const imageUrl = safeImageUrl(options.coverImageUrl ?? view.frame?.cover?.imageUrl);
  const sections = buildBaziReportSections(view);
  const title = baziReportTitle(view);
  const qr = safeImageUrl(options.wechatQrDataUri);
  const sectionHtml = sections
    .map(
      (s, i) =>
        `<section class="bz-section" data-bz-kind="${e(s.kind)}" data-bz-label="${e(s.label)}" data-bz-title="${e(s.titleZh.replace(/　/g, ""))}">${head(s)}${s.blocks.filter(Boolean).join("")}${
          i === sections.length - 1 ? closingBlock(qr && qr.startsWith("data:") ? qr : null) : ""
        }</section>`,
    )
    .join("\n");
  const shell = `<template id="bz-page-shell"><div class="bz-page"><div class="bz-stripe"></div><div class="bz-frame"></div><div class="bz-wm">${WATERMARK_SVG}</div><div class="bz-body"></div><footer class="bz-foot bz-sans"><span class="bz-foot-label"></span><span class="bz-foot-num"></span></footer></div></template>`;
  return stripLeftoverMarks(`<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(`命理细断-${title}`)}</title>
<style>${css(t)}</style>
</head>
<body>
${shell}
<div id="bz-report" data-booklet-root data-bz-template="${BAZI_REPORT_TEMPLATE_VERSION}" data-bz-palette="${e(t.templateId)}">
<div class="bz-source">
${coverPage(view, view.frame, imageUrl)}
${sectionHtml}
</div>
</div>
<script>${PAGINATE_SCRIPT}</script>
</body>
</html>`);
}

/** 兜底：任何位置漏掉的记号都不原样露给读者（记号里没有需要转义的字符，直接从成品里去掉） */
function stripLeftoverMarks(html: string): string {
  return html.indexOf("〔") < 0 ? html : html.replace(/〔\s*[/／]?\s*(?:亮|警)\s*〕/g, "");
}
