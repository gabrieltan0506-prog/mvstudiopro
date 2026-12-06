/**
 * 「命理细断」报告里按盘算出来的图表（网页结果页与 PDF 共用同一份 SVG 字串）：
 * - 旺点：地支位置的力气（年支、月支、日支、时支各一条；数值取引擎地支本位权重 BRANCH_POSITION_WEIGHT）
 * - 五行各落在哪（天干、地支本气、地支所藏逐字列）
 * - 家外和家里各放了什么（按十神类别逐字计数：天干 + 地支藏干，日主不计）
 *
 * 只做盘面计数与排版，不写断语；文字说明由报告框架（frame）给。
 */
import { BRANCH_ELEMENT, ELEMENTS, HIDDEN_STEMS, STEM_ELEMENT, tenGod, type Branch, type Element, type Stem } from "./bazi/constants";
import { BRANCH_POSITION_WEIGHT } from "./bazi/strength";
import { STEM_COMBINE_COUNTS_AS_TRANSFORM } from "./bazi/combineElements";
import type { BaziNatalStructure } from "./baziDiagnosis";
import { DEFAULT_ROUTE_THEME, type RoutePillar, type WorkingsRouteTheme } from "./baziWorkingsRoute";

const PILLARS: RoutePillar[] = ["year", "month", "day", "hour"];
const PILLAR_ZH: Record<RoutePillar, string> = { year: "年", month: "月", day: "日", hour: "时" };
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const f1 = (n: number) => (Math.round(n * 10) / 10).toString();
const FONT = "'Noto Serif SC','Songti SC','SimSun',serif";

const stemOf = (gz: string) => Array.from(gz || "")[0] as Stem | undefined;
const branchOf = (gz: string) => Array.from(gz || "")[1] as Branch | undefined;

/** 五行图色（与做功路线图同一套） */
export const ELEMENT_CHART_COLOR: Record<Element, string> = { 木: "#59a14f", 火: "#e15759", 土: "#9c755f", 金: "#b08d57", 水: "#6f93b5" };

/** 十神类别 */
export type TenGodCategory = "官杀" | "印" | "比劫" | "食伤" | "财";
export const TEN_GOD_CATEGORIES: TenGodCategory[] = ["官杀", "印", "比劫", "食伤", "财"];
export const TEN_GOD_CATEGORY_COLOR: Record<TenGodCategory, string> = { 官杀: "#4e79a7", 印: "#59a14f", 比劫: "#d84a4c", 食伤: "#e8812a", 财: "#a88350" };
/** 类别的白话（五行表「金（钱）」那一格用） */
export const TEN_GOD_CATEGORY_PLAIN_ZH: Record<TenGodCategory, string> = { 官杀: "名分、压力", 印: "靠山", 比劫: "你自己、同辈", 食伤: "本事", 财: "钱" };

export function tenGodCategory(dm: Stem, other: Stem): TenGodCategory {
  const g = tenGod(dm, other);
  if (g === "正官" || g === "七杀") return "官杀";
  if (g === "正印" || g === "偏印") return "印";
  if (g === "比肩" || g === "劫财") return "比劫";
  if (g === "食神" || g === "伤官") return "食伤";
  return "财";
}

// ─── 相合化出的五行（只为旧报告保留） ───────────────────
// 引擎 1.11.0 起合不论化：新生成的结构表里自合、天干五合不再带化出的五行，combinedFromStructure 对新单恒返回空数组，
// 五行表、旺点图、家里家外图都只按字面的字算，字面没有就写缺。旧单存的结构表（自合备注带「五合属某」）照旧读出，旧报告不变。

export interface CombinedElementNote {
  element: Element;
  /** 「甲午自合 · 甲己化土」「丁壬合化木」 */
  labelZh: string;
  /** 家里 / 家外 / 家外—家里 */
  sideZh: string;
  via: "selfCombine" | "stemCombine";
}

/** 从旧单存的结构表取相合化出的五行；新单（1.11.0 起）恒为空 */
export function combinedFromStructure(structure: BaziNatalStructure | null | undefined): CombinedElementNote[] {
  const out: CombinedElementNote[] = [];
  for (const g of structure?.groups ?? []) {
    for (const r of g.rows) {
      if (g.key === "selfCombine") {
        const el = /五合属([木火土金水])/.exec(r.noteZh ?? "")?.[1] as Element | undefined;
        const m = /^(..)自合（(.)(.)）/.exec(r.labelZh);
        if (el && m) out.push({ element: el, labelZh: `${m[1]}自合 · ${m[2]}${m[3]}化${el}`, sideZh: r.sideZh, via: "selfCombine" });
      } else if (g.key === "stemCombine" && STEM_COMBINE_COUNTS_AS_TRANSFORM && !r.statusZh.includes("不作用")) {
        const m = /^(.)(.)合（([木火土金水])）/.exec(r.labelZh);
        if (m) out.push({ element: m[3] as Element, labelZh: `${m[1]}${m[2]}合化${m[3]}`, sideZh: r.sideZh, via: "stemCombine" });
      }
    }
  }
  return out;
}

// ─── 五行各落在哪 ───────────────────────────────────────

export interface ElementPlacement {
  element: Element;
  /** 「金（钱）」 */
  labelZh: string;
  /** 天干、地支本气、地支所藏逐字：「日支酉、时支申、巳里的庚」 */
  placesZh: string[];
  /** 含藏干的个数（字面） */
  count: number;
  /** 合化出这一行的合（如「甲午自合 · 甲己化土（家里）」）；字面为 0 但这里不空时不算缺 */
  combinedZh: string[];
}

/** 五行各落在哪（含藏干）；某五行一个都没有时 count 为 0、placesZh 为空 */
export function elementPlacements(pillars: Record<RoutePillar, string>, combined: readonly CombinedElementNote[] = []): ElementPlacement[] {
  const dm = stemOf(pillars.day);
  const places: Record<Element, string[]> = { 木: [], 火: [], 土: [], 金: [], 水: [] };
  for (const p of PILLARS) {
    const s = stemOf(pillars[p]);
    if (s && STEM_ELEMENT[s]) places[STEM_ELEMENT[s]].push(`${PILLAR_ZH[p]}干${s}`);
  }
  for (const p of PILLARS) {
    const b = branchOf(pillars[p]);
    if (!b || !HIDDEN_STEMS[b]) continue;
    places[BRANCH_ELEMENT[b]].push(`${PILLAR_ZH[p]}支${b}`);
    HIDDEN_STEMS[b].forEach((h, i) => {
      if (i === 0 && STEM_ELEMENT[h] === BRANCH_ELEMENT[b]) return;
      places[STEM_ELEMENT[h]].push(`${b}里的${h}`);
    });
  }
  return ELEMENTS.map((el) => {
    const sample = (["甲", "丙", "戊", "庚", "壬"] as Stem[])[ELEMENTS.indexOf(el)]!;
    const cat = dm && STEM_ELEMENT[dm] ? tenGodCategory(dm, sample) : null;
    const combinedZh = combined.filter((c) => c.element === el).map((c) => `${c.labelZh}（${c.sideZh}）`);
    return { element: el, labelZh: cat ? `${el}（${TEN_GOD_CATEGORY_PLAIN_ZH[cat]}）` : el, placesZh: places[el], count: places[el].length, combinedZh };
  });
}

/** 「落在哪」一格：字面的字，加合化出的；字面为 0 时写「字面 0 · 甲己合化出土」 */
export function placementCellZh(p: ElementPlacement): string {
  const lit = p.count ? p.placesZh.join("、") : "";
  const comb = p.combinedZh.length ? `合化出：${p.combinedZh.join("、")}` : "";
  if (p.count) return comb ? `${lit}；${comb}` : lit;
  return comb ? `字面 0 · ${comb}` : "无（含藏干也没有）";
}

/** 原局缺的五行（天干、地支、藏干都没有，合化也没有化出） */
export function missingElements(pillars: Record<RoutePillar, string>, combined: readonly CombinedElementNote[] = []): Element[] {
  return elementPlacements(pillars, combined).filter((p) => p.count === 0 && p.combinedZh.length === 0).map((p) => p.element);
}

// ─── 旺点：地支位置的力气 ───────────────────────────────

export interface BranchForceBar {
  pillar: RoutePillar;
  branch: string;
  weight: number;
  /** 「月支 巳」 */
  labelZh: string;
}

export function branchForceBars(pillars: Record<RoutePillar, string>): BranchForceBar[] {
  return PILLARS.map((p) => ({ pillar: p, branch: branchOf(pillars[p]) ?? "", weight: BRANCH_POSITION_WEIGHT[p], labelZh: `${PILLAR_ZH[p]}支 ${branchOf(pillars[p]) ?? ""}` }));
}

/**
 * 月支与时支（两大旺位）之间在结构表里的关系，如「巳申合（水）」。
 * 同方一类不算、不写（1.10.2 起结构表已不列；旧单存的表里若还有 directional 一组，这里照样跳过）。
 */
export function strongPairRelations(structure: BaziNatalStructure | null | undefined): string[] {
  const out: string[] = [];
  for (const g of structure?.groups ?? []) {
    if (["luRen", "tomb", "void", "echo", "directional"].indexOf(g.key) >= 0) continue;
    for (const r of g.rows) if (/月支/.test(r.membersZh) && /时支/.test(r.membersZh) && !r.statusZh.includes("条件不成立")) out.push(r.labelZh);
  }
  return out;
}

export function buildBranchForceSvg(pillars: Record<RoutePillar, string>, structure?: BaziNatalStructure | null, themeIn: Partial<WorkingsRouteTheme> = {}): string {
  const combined = combinedFromStructure(structure);
  const th = { ...DEFAULT_ROUTE_THEME, ...themeIn };
  const bars = branchForceBars(pillars);
  const W = 760;
  const max = Math.max(...bars.map((b) => b.weight), 1);
  const o: string[] = [`<svg viewBox="0 0 ${W} ${combined.length ? 170 : 156}" xmlns="http://www.w3.org/2000/svg" class="bz-chart-svg" role="img" aria-label="地支位置的力气" font-family="${FONT}" data-chart="branch-force">`];
  bars.forEach((b, i) => {
    const y = 12 + i * 30;
    const w = Math.max((b.weight / max) * 520, 3);
    const col = BRANCH_ELEMENT[b.branch as Branch] ? ELEMENT_CHART_COLOR[BRANCH_ELEMENT[b.branch as Branch]] : th.muted;
    o.push(`<text x="80" y="${y + 15}" font-size="11" text-anchor="end" fill="${esc(th.text)}">${esc(b.labelZh)}</text>`);
    o.push(`<rect x="90" y="${y}" width="${f1(w)}" height="20" fill="${col}" data-bar="${b.pillar}" data-weight="${b.weight}"/>`);
    o.push(`<path d="M${f1(90 + w)} ${y} l6 -5 v20 l-6 5 z" fill="${col}" opacity=".55"/>`);
    o.push(`<text x="${f1(102 + w)}" y="${y + 15}" font-size="10.5" fill="${esc(th.text)}">约 ${b.weight}</text>`);
  });
  const rel = strongPairRelations(structure);
  const month = bars[1]!.branch;
  const hour = bars[3]!.branch;
  const note = `地支位置的力量（月支、时支为两大旺位，年支、日支各约 1）${rel.length ? `：月支${month}与时支${hour}有${rel.map((x) => `「${x}」`).join("")}，两个旺点连在一起。` : "。"}`;
  o.push(`<text x="90" y="146" font-size="9.5" fill="${esc(th.muted)}">${esc(note)}</text>`);
  if (combined.length) o.push(`<text x="90" y="162" font-size="9.5" fill="${esc(th.insideInk)}" data-combine="1">${esc(`合化出的五行：${combined.map((c) => `${c.labelZh}（${c.sideZh}）`).join("、")}`)}</text>`);
  o.push("</svg>");
  return o.join("");
}

// ─── 家外和家里各放了什么 ───────────────────────────────

export interface HouseSide {
  key: "outside" | "inside";
  labelZh: string;
  counts: Record<TenGodCategory, number>;
  /** 各字：「壬」「子中癸」「时干戊」…… */
  itemsZh: string[];
}

/** 按十神类别逐字计数：天干 + 地支藏干，日主不计 */
export function houseCounts(pillars: Record<RoutePillar, string>): HouseSide[] {
  const dm = stemOf(pillars.day);
  const side = (key: "outside" | "inside", labelZh: string, ps: RoutePillar[]): HouseSide => {
    const counts = Object.fromEntries(TEN_GOD_CATEGORIES.map((c) => [c, 0])) as Record<TenGodCategory, number>;
    const itemsZh: string[] = [];
    if (!dm || !STEM_ELEMENT[dm]) return { key, labelZh, counts, itemsZh };
    for (const p of ps) {
      const s = stemOf(pillars[p]);
      if (s && STEM_ELEMENT[s] && !(p === "day")) { counts[tenGodCategory(dm, s)] += 1; itemsZh.push(`${PILLAR_ZH[p]}干${s}`); }
      const b = branchOf(pillars[p]);
      for (const h of (b && HIDDEN_STEMS[b]) || []) { counts[tenGodCategory(dm, h)] += 1; itemsZh.push(`${b}中${h}`); }
    }
    return { key, labelZh, counts, itemsZh };
  };
  return [side("outside", "家外 · 年月", ["year", "month"]), side("inside", "家里 · 日时", ["day", "hour"])];
}

export function buildHouseSvg(pillars: Record<RoutePillar, string>, themeIn: Partial<WorkingsRouteTheme> = {}, combined: readonly CombinedElementNote[] = []): string {
  const th = { ...DEFAULT_ROUTE_THEME, ...themeIn };
  const sides = houseCounts(pillars);
  const dm = stemOf(pillars.day) ?? "";
  const W = 760;
  const o: string[] = [`<svg viewBox="0 0 ${W} ${combined.length ? 152 : 138}" xmlns="http://www.w3.org/2000/svg" class="bz-chart-svg" role="img" aria-label="家外和家里各放了什么" font-family="${FONT}" data-chart="house">`];
  sides.forEach((s, i) => {
    const y = 10 + i * 38;
    const tot = TEN_GOD_CATEGORIES.reduce((a, c) => a + s.counts[c], 0) || 1;
    let x = 100;
    o.push(`<text x="92" y="${y + 17}" font-size="11" text-anchor="end" fill="${esc(th.text)}">${esc(s.labelZh)}</text>`);
    for (const c of TEN_GOD_CATEGORIES) {
      const n = s.counts[c];
      if (!n) continue;
      const w = (n / tot) * 600;
      const lab = w >= 44 ? `${c} ${n}` : w >= 16 ? String(n) : "";
      o.push(`<rect x="${f1(x)}" y="${y}" width="${f1(Math.max(w - 1, 1))}" height="24" fill="${TEN_GOD_CATEGORY_COLOR[c]}" data-side="${s.key}" data-cat="${c}" data-n="${n}"/>`);
      if (lab) o.push(`<text x="${f1(x + w / 2)}" y="${y + 16}" font-size="10" text-anchor="middle" fill="#ffffff">${esc(lab)}</text>`);
      x += w;
    }
  });
  // 图例
  let lx = 100;
  for (const c of TEN_GOD_CATEGORIES) {
    o.push(`<rect x="${lx}" y="88" width="10" height="10" fill="${TEN_GOD_CATEGORY_COLOR[c]}"/><text x="${lx + 14}" y="97" font-size="9.5" fill="${esc(th.muted)}">${c}</text>`);
    lx += 14 + c.length * 9.5 + 18;
  }
  o.push(`<text x="${lx + 6}" y="97" font-size="9.5" fill="${esc(th.muted)}">按天干与地支藏干逐字计（日主${esc(dm)}不计）</text>`);
  sides.forEach((s, i) => o.push(`<text x="100" y="${116 + i * 14}" font-size="9" fill="${esc(th.muted)}">${esc(`${s.labelZh.split(" · ")[0]}：${s.itemsZh.join("、") || "—"}`)}</text>`));
  if (combined.length && dm && STEM_ELEMENT[dm as Stem]) {
    const sample = (el: Element) => (["甲", "丙", "戊", "庚", "壬"] as Stem[])[ELEMENTS.indexOf(el)]!;
    const txt = `合化（不计入上面的条）：${combined.map((c) => `${c.labelZh}（${c.sideZh}，${tenGodCategory(dm as Stem, sample(c.element))}）`).join("、")}`;
    o.push(`<text x="100" y="144" font-size="9" fill="${esc(th.insideInk)}" data-combine="1">${esc(txt)}</text>`);
  }
  o.push("</svg>");
  return o.join("");
}
