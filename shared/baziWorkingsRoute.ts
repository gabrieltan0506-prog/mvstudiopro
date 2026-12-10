/**
 * 做功路线图（SVG）：按每个命主的盘自动生成，网页结果页与 PDF 共用同一份 SVG 字串。
 *
 * 版式：左右两块底色——左「家外 · 年 月」、右「家里 · 日 时」；四柱八字各一个节点框（天干上排、地支下排，位置固定），
 * 节点写字、位置、十神（地支另写所藏），日主深底反白；禄、刃、库、墓标在节点上。
 *
 * 连线只取两处，不自行推关系：
 * 1. 原局结构表（natalStructure，函数生成）：暗合、自合、天干五合、天干相冲、六合、三合半合、拱、刑冲穿破。
 *    同方一类不画（1.10.2 起口径调整；旧单存的表里若还有 directional 一组，GROUP_KIND 不收，照样不画）。
 *    结构表已按取法总则筛过（隔两位原局不作用的不列、天干一路相生的不论冲）；「条件不成立」的不画，「条件待判 / 待定」的照画并标出。
 * 2. 做功动作（frame.workings 的 actions / details）：「生」画蓝色实线箭头、按做功顺序编号①②③；「克」画红色虚线箭头。
 *    只画五行上确实相生 / 相克的那一对字（取天干五行与地支本气），对不上的不画。模型一条「生」也没写时，按原局相邻天干的相生补画。
 *
 * 同一对字有多种关系时错开（弧度或平移不同），标签逐个放、避开节点与已放的标签。
 */
import { BRANCH_ELEMENT, HIDDEN_STEMS, STEM_ELEMENT, controls, generates, tenGod, type Branch, type Element, type Stem } from "./bazi/constants";
import type { BaziNatalStructure, BaziWorkings } from "./baziDiagnosis";
import { STEM_COMBINE_COUNTS_AS_TRANSFORM } from "./bazi/combineElements";
import { judgeYinFood, type YinFoodCombineInput } from "./bazi/yinFood";
import { selfCombineOf } from "./bazi/extras";

// ─── 类型 ───────────────────────────────────────────────

export type RoutePillar = "year" | "month" | "day" | "hour";
export type RouteLayer = "stem" | "branch";
export type RouteNodeId = `${RoutePillar}-${RouteLayer}`;

/** 连线类别（决定颜色与线型） */
export type RouteEdgeKind = "sheng" | "ke" | "he" | "anhe" | "liuhe" | "xing" | "weak" | "unstable" | "xiang";

export interface RouteNode {
  id: RouteNodeId;
  pillar: RoutePillar;
  layer: RouteLayer;
  char: string;
  /** 「年干 · 正官」「日主」 */
  roleZh: string;
  /** 地支所藏（两个以上才写），如「藏丙戊庚」；禄 / 刃 / 库标记 */
  noteZh?: string;
  isDayMaster: boolean;
}

export interface RouteEdge {
  kind: RouteEdgeKind;
  /** 按顺序相连的节点（三合、三刑等三个字时为三个） */
  nodes: RouteNodeId[];
  labelZh: string;
  /** 有方向（生、克） */
  directed: boolean;
  /** 来源：原局结构表的哪一类，或做功动作 */
  source: string;
}

export interface WorkingsRoute {
  nodes: RouteNode[];
  edges: RouteEdge[];
}

/** 配色：底色块用报告模板的浅色，日主用主色反白 */
export interface WorkingsRouteTheme {
  outsideBg: string;
  insideBg: string;
  outsideInk: string;
  insideInk: string;
  nodeBg: string;
  nodeStroke: string;
  dayBg: string;
  dayInk: string;
  text: string;
  muted: string;
  /** 标签底（半透明，压在线上仍看得清） */
  labelBg: string;
}

export const DEFAULT_ROUTE_THEME: WorkingsRouteTheme = {
  outsideBg: "#f4efe4",
  insideBg: "#eef3f1",
  outsideInk: "#8a6a36",
  insideInk: "#3d6b62",
  nodeBg: "#ffffff",
  nodeStroke: "#b9ad97",
  dayBg: "#1f3b35",
  dayInk: "#f3e3bd",
  text: "#2a2a2a",
  muted: "#666666",
  labelBg: "#ffffff",
};

/** 各类连线的颜色、线型与图例名 */
export const ROUTE_EDGE_STYLE: Record<RouteEdgeKind, { stroke: string; ink: string; dash?: string; width: number; legendZh: string }> = {
  sheng: { stroke: "#4e79a7", ink: "#36618f", width: 2, legendZh: "生（按做功顺序编号）" },
  he: { stroke: "#e6a23c", ink: "#9a6a12", dash: "6 3", width: 1.8, legendZh: "合 / 自合" },
  anhe: { stroke: "#7f6fb0", ink: "#5f4f98", dash: "2 3", width: 2.2, legendZh: "暗合" },
  liuhe: { stroke: "#59a14f", ink: "#3a7a32", width: 1.8, legendZh: "六合 / 三合半合 / 拱" },
  xing: { stroke: "#d84a4c", ink: "#b1302f", width: 1.8, legendZh: "刑 / 冲 / 穿 / 破" },
  ke: { stroke: "#d84a4c", ink: "#b1302f", dash: "5 4", width: 1.8, legendZh: "克" },
  weak: { stroke: "#9fc29a", ink: "#6f8f6a", dash: "3 4", width: 1, legendZh: "隔一柱的合·力弱" },
  // 不稳定的合（站长 2026-12-05）：被相邻之合抢先、其中一字在月令——时合时散
  unstable: { stroke: "#a8553a", ink: "#8a3f28", dash: "6 3 2 3", width: 1.4, legendZh: "隔一柱的合·不稳定（时合时散）" },
  // 隔柱只论象（站长 2026-12-05）：隔柱的天干相克、相生不算做功
  xiang: { stroke: "#9a9a9a", ink: "#6f6f6f", dash: "4 4", width: 1.2, legendZh: "隔柱·只论象（不算做功）" },
};

// ─── 盘面 ───────────────────────────────────────────────

const PILLARS: RoutePillar[] = ["year", "month", "day", "hour"];
const PILLAR_ZH: Record<RoutePillar, string> = { year: "年", month: "月", day: "日", hour: "时" };
const ZH_PILLAR: Record<string, RoutePillar> = { 年: "year", 月: "month", 日: "day", 时: "hour", 時: "hour" };
const STEM_SET = "甲乙丙丁戊己庚辛壬癸";
const BRANCH_SET = "子丑寅卯辰巳午未申酉戌亥";

const nodeId = (p: RoutePillar, l: RouteLayer): RouteNodeId => `${p}-${l}`;

/** 十神简称（连线标签用）：财、官、杀、印、伤官、食神、比劫；日主为「身」 */
function tenGodShort(dm: Stem, n: RouteNode): string {
  if (n.isDayMaster) return "身";
  const other = (n.layer === "stem" ? n.char : HIDDEN_STEMS[n.char as Branch]?.[0]) as Stem | undefined;
  if (!other) return n.char;
  return tenGodShortOf(dm, other);
}

function tenGodShortOf(dm: Stem, other: Stem): string {
  const g = tenGod(dm, other);
  if (g === "正财" || g === "偏财") return "财";
  if (g === "正官") return "官";
  if (g === "七杀") return "杀";
  if (g === "正印" || g === "偏印") return "印";
  if (g === "比肩" || g === "劫财") return "比劫";
  return g; // 食神、伤官
}

function elementOf(n: RouteNode): Element | undefined {
  return n.layer === "stem" ? STEM_ELEMENT[n.char as Stem] : BRANCH_ELEMENT[n.char as Branch];
}

/** 四柱干支（「壬子」这样的两字串）→ 八个节点 */
export function buildRouteNodes(pillars: Record<RoutePillar, string>, structure?: BaziNatalStructure | null): RouteNode[] {
  const dm = Array.from(pillars.day || "")[0] as Stem;
  const tags = nodeTags(structure);
  const out: RouteNode[] = [];
  for (const layer of ["stem", "branch"] as RouteLayer[]) {
    for (const p of PILLARS) {
      const ch = Array.from(pillars[p] || "")[layer === "stem" ? 0 : 1] ?? "";
      const isDm = p === "day" && layer === "stem";
      const pos = `${PILLAR_ZH[p]}${layer === "stem" ? "干" : "支"}`;
      let roleZh = isDm ? "日主" : pos;
      let noteZh: string | undefined;
      if (!isDm && dm && STEM_SET.includes(dm)) {
        if (layer === "stem" && STEM_SET.includes(ch)) roleZh = `${pos} · ${tenGod(dm, ch as Stem)}`;
        if (layer === "branch" && BRANCH_SET.includes(ch)) {
          const hidden = HIDDEN_STEMS[ch as Branch];
          roleZh = `${pos} · ${tenGod(dm, hidden[0]!)}`;
          if (hidden.length > 1) noteZh = `藏${hidden.join("")}`;
        }
      }
      const t = tags.get(nodeId(p, layer));
      if (t?.length) noteZh = [t.join(" "), noteZh].filter(Boolean).join(" · ");
      out.push({ id: nodeId(p, layer), pillar: p, layer, char: ch, roleZh, ...(noteZh ? { noteZh } : {}), isDayMaster: isDm });
    }
  }
  return out;
}

/** 「月支巳」「日干丁」→ 节点 */
function parseMember(s: string): RouteNodeId | null {
  const m = /([年月日时時])(干|支)/.exec(s);
  if (!m) return null;
  return nodeId(ZH_PILLAR[m[1]!]!, m[2] === "干" ? "stem" : "branch");
}

/** 禄、刃、库、墓：标在节点上（不画线） */
function nodeTags(structure?: BaziNatalStructure | null): Map<RouteNodeId, string[]> {
  const out = new Map<RouteNodeId, string[]>();
  const add = (id: RouteNodeId | null, t: string) => {
    if (!id) return;
    const list = out.get(id) ?? [];
    if (list.indexOf(t) < 0) list.push(t);
    out.set(id, list);
  };
  for (const g of structure?.groups ?? []) {
    for (const r of g.rows) {
      if (g.key === "luRen") {
        // 只标日主的禄刃（别的天干的禄不进图，免得节点挤）；同一支既是禄又是刃写「禄刃」
        const ms = r.membersZh.split("·").map((x) => x.trim());
        if (parseMember(ms[0] ?? "") !== "day-stem") continue;
        const br = parseMember(ms[1] ?? "");
        // 格局名称只用古书标准（站长 2026-12-04）：正禄在时支标「归禄」；课程口径才算的禄标「刃」或「禄（课程）」；刃在时支标「刃在时」
        const atHour = br === "hour-branch";
        const what = r.labelZh.includes("· 羊刃") ? (atHour ? "刃在时" : "刃")
          : r.labelZh.includes("按课程口径论禄") ? (r.labelZh.includes("之羊刃") ? "刃" : "禄（课程）")
          : r.labelZh.includes("（归禄）") ? "归禄" : "禄";
        add(br, what);
      } else if (g.key === "tomb") {
        add(parseMember(r.membersZh), r.labelZh.includes("墓") && !r.labelZh.includes("库（") ? "墓" : "库");
      }
      // 空亡不标（1.11.0 起：只作引擎内部字段；旧单存的结构表里若还有这一组，也不标）
    }
  }
  for (const [id, list] of Array.from(out.entries())) {
    let l = list.slice();
    if (l.indexOf("刃在时") >= 0) l = l.filter((x) => x !== "刃");
    if (l.indexOf("禄") >= 0 && l.indexOf("刃") >= 0) l = l.filter((x) => x !== "刃").map((x) => (x === "禄" ? "禄刃" : x));
    out.set(id, l);
  }
  return out;
}

// ─── 关系 → 连线 ────────────────────────────────────────

const GROUP_KIND: Record<string, RouteEdgeKind | undefined> = {
  hiddenCombine: "anhe",
  selfCombine: "he",
  stemCombine: "he",
  stemClash: "xing",
  sixCombine: "liuhe",
  tripleCombine: "liuhe",
  arch: "liuhe",
  punishment: "xing",
  clash: "xing",
  harm: "xing",
  destruction: "xing",
};

/** 原局结构表里会画成连线的那几类的行（条件不成立的不算） */
export function routeStructureEdges(structure: BaziNatalStructure | null | undefined, nodes: readonly RouteNode[]): RouteEdge[] {
  const out: RouteEdge[] = [];
  const byId = new Map(nodes.map((n) => [n.id, n] as const));
  const dm = nodes.find((n) => n.isDayMaster)?.char as Stem | undefined;
  for (const g of structure?.groups ?? []) {
    const kind = GROUP_KIND[g.key];
    if (!kind) continue;
    for (const r of g.rows) {
      if (r.statusZh.includes("条件不成立")) continue;
      let ids: RouteNodeId[];
      if (g.key === "selfCombine") {
        const p = parseMember(r.membersZh.replace("柱", "干"));
        if (!p) continue;
        ids = [p, p.replace("-stem", "-branch") as RouteNodeId];
      } else {
        ids = r.membersZh.split("·").map((x) => parseMember(x)).filter((x): x is RouteNodeId => !!x);
      }
      ids = ids.filter((id, i) => ids.indexOf(id) === i);
      if (ids.length < 2 || ids.some((id) => !byId.has(id))) continue;
      // 地支相合相邻优先（站长 2026-12-04）：隔一柱、被相邻的合抢先的合画细淡虚线，标「力弱」
      if (r.statusZh.includes("不稳定")) {
        out.push({ kind: "unstable", nodes: ids, labelZh: `${r.labelZh} · 不稳定`, directed: false, source: g.key });
        continue;
      }
      // 隔柱只论象（站长 2026-12-05）：隔柱的天干相克 / 相冲画灰色虚线，不当做功线
      if (r.statusZh.includes("隔柱只论象")) {
        out.push({ kind: "xiang", nodes: ids, labelZh: `${r.labelZh} · 只论象`, directed: false, source: g.key });
        continue;
      }
      if (r.statusZh.includes("力弱")) {
        out.push({ kind: "weak", nodes: ids, labelZh: `${r.labelZh} · 力弱`, directed: false, source: g.key });
        continue;
      }
      const pending = /待判|待定/.test(r.statusZh) ? "（待定）" : "";
      let label = `${r.labelZh}${pending}`;
      // 合不论化（1.11.0 起）：自合的线上只写相合的字与十神说法，如「丙戌自合 · 印合伤官」，不写化出的五行。
      // 旧单存的结构表（自合备注里带「五合属某」）照原样画，旧报告的图不变。
      if (g.key === "selfCombine") {
        const m = /^(..)自合（(.)(.)）/.exec(r.labelZh);
        const legacyEl = /五合属([木火土金水])/.exec(r.noteZh ?? "")?.[1];
        if (m && legacyEl) label = `${m[1]}自合 · ${m[2]}${m[3]}化${legacyEl}`;
        else if (m) {
          const a = !dm ? "" : ids[0]?.startsWith("day-") ? "身" : tenGodShortOf(dm, m[2] as Stem);
          const b = dm ? tenGodShortOf(dm, m[3] as Stem) : "";
          label = a && b ? `${m[1]}自合 · ${a}合${b}` : `${m[1]}自合`;
        }
      }
      // 两个字的关系补一句十神说法，如「丁壬合 · 身合官」「子巳暗合（癸戊）· 杀合伤官」
      if (dm && ids.length === 2) {
        const verb = kind === "anhe" || kind === "he" || kind === "liuhe" ? "合" : null;
        if (verb && g.key !== "selfCombine") {
          const pair = /（([甲乙丙丁戊己庚辛壬癸])([甲乙丙丁戊己庚辛壬癸])）/.exec(r.labelZh);
          const a = kind === "anhe" && pair ? tenGodShortOf(dm, pair[1] as Stem) : tenGodShort(dm, byId.get(ids[0]!)!);
          const b = kind === "anhe" && pair ? tenGodShortOf(dm, pair[2] as Stem) : tenGodShort(dm, byId.get(ids[1]!)!);
          if (a !== b) label += ` · ${a}${verb}${b}`;
        }
      }
      out.push({ kind, nodes: ids, labelZh: label, directed: false, source: g.key });
    }
  }
  return out;
}

/** 文中按顺序出现的盘面字 → 候选节点（「时支申」这类带位置的只取那一个） */
function mentionedNodes(text: string, nodes: readonly RouteNode[]): RouteNodeId[][] {
  const out: RouteNodeId[][] = [];
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!;
    const cands = nodes.filter((n) => n.char === ch);
    if (!cands.length) continue;
    const pre = chars.slice(Math.max(0, i - 2), i).join("");
    const pos = /([年月日时時])(干|支)$/.exec(pre);
    const pinned = pos ? cands.filter((n) => n.id === nodeId(ZH_PILLAR[pos[1]!]!, pos[2] === "干" ? "stem" : "branch")) : [];
    out.push((pinned.length ? pinned : cands).map((n) => n.id));
  }
  return out;
}

const COL: Record<RoutePillar, number> = { year: 0, month: 1, day: 2, hour: 3 };

/** 一条「生 / 克」：从文字里取出前后两个字，五行对得上才算 */
function directedPair(text: string, nodes: readonly RouteNode[], ok: (a: Element, b: Element) => boolean): [RouteNodeId, RouteNodeId] | null {
  const byId = new Map(nodes.map((n) => [n.id, n] as const));
  const seq = mentionedNodes(text, nodes);
  for (let i = 0; i < seq.length; i++) {
    for (let j = i + 1; j < seq.length; j++) {
      let best: [RouteNodeId, RouteNodeId] | null = null;
      let bestD = Infinity;
      for (const a of seq[i]!) {
        for (const b of seq[j]!) {
          if (a === b) continue;
          const na = byId.get(a)!;
          const nb = byId.get(b)!;
          const ea = elementOf(na);
          const eb = elementOf(nb);
          if (!ea || !eb || !ok(ea, eb)) continue;
          const d = Math.abs(COL[na.pillar] - COL[nb.pillar]) + (na.layer === nb.layer ? 0 : 0.5);
          if (d < bestD) { bestD = d; best = [a, b]; }
        }
      }
      if (best) return best;
    }
  }
  return null;
}

function shengLabel(dm: Stem | undefined, a: RouteNode, b: RouteNode): string {
  if (!dm) return `${a.char}生${b.char}`;
  const x = tenGodShort(dm, a);
  const y = tenGodShort(dm, b);
  return x === y ? `${a.char}生${b.char}` : `${x}生${y}`;
}

const CIRCLED = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩"];

/** 做功动作里的「生」「克」→ 连线（生按出现顺序编号；一条生也没有时按原局相邻天干的相生补画） */
export function routeWorkingEdges(workings: Pick<BaziWorkings, "actions" | "details"> | null | undefined, nodes: readonly RouteNode[]): RouteEdge[] {
  const byId = new Map(nodes.map((n) => [n.id, n] as const));
  const dm = nodes.find((n) => n.isDayMaster)?.char as Stem | undefined;
  const items: Array<{ act: string; text: string; tail: string }> = [
    ...(workings?.actions ?? []).map((a) => ({ act: a.actionZh, text: a.comboZh, tail: `${a.gainZh}${a.flawZh ?? ""}` })),
    ...(workings?.details ?? []).map((d) => ({ act: /生/.test(d.comboZh) ? "生" : /克/.test(d.comboZh) ? "克" : "", text: d.comboZh, tail: `${d.gainLossZh}${d.flawZh}` })),
  ];
  const seen = new Set<string>();
  const sheng: Array<[RouteNodeId, RouteNodeId]> = [];
  const ke: Array<{ pair: [RouteNodeId, RouteNodeId]; blocked: boolean }> = [];
  for (const it of items) {
    if (it.act.includes("生")) {
      const p = directedPair(it.text, nodes, generates);
      if (p && !seen.has(`s${p.join()}`)) { seen.add(`s${p.join()}`); sheng.push(p); }
    } else if (it.act.includes("克")) {
      const p = directedPair(it.text, nodes, controls);
      if (p && !seen.has(`k${p.join()}`)) { seen.add(`k${p.join()}`); ke.push({ pair: p, blocked: /不得|得不到|拿不到|难得|不成/.test(it.tail) }); }
    }
  }
  if (!sheng.length) {
    // 补画：原局相邻天干五行相生（盘面事实）
    for (let i = 0; i < 3; i++) {
      const a = byId.get(nodeId(PILLARS[i]!, "stem"))!;
      const b = byId.get(nodeId(PILLARS[i + 1]!, "stem"))!;
      const ea = elementOf(a);
      const eb = elementOf(b);
      if (!ea || !eb) continue;
      if (generates(ea, eb)) sheng.push([a.id, b.id]);
      else if (generates(eb, ea)) sheng.push([b.id, a.id]);
    }
  }
  // 隔柱的天干（站长 2026-12-05）：相生、相克只论象，不算做功——画灰色虚线、不编号
  const stemGap = (x: RouteNodeId, y: RouteNodeId) => {
    if (!x.endsWith("-stem") || !y.endsWith("-stem")) return false;
    const ix = PILLARS.findIndex((p) => nodeId(p, "stem") === x);
    const iy = PILLARS.findIndex((p) => nodeId(p, "stem") === y);
    return ix >= 0 && iy >= 0 && Math.abs(ix - iy) > 1;
  };
  const out: RouteEdge[] = [];
  let n = 0;
  for (const [a, b] of sheng) {
    if (stemGap(a, b)) {
      out.push({ kind: "xiang", nodes: [a, b], labelZh: `${byId.get(a)!.char}生${byId.get(b)!.char} · 隔柱只论象`, directed: false, source: "workings" });
      continue;
    }
    if (n >= CIRCLED.length) continue;
    out.push({ kind: "sheng", nodes: [a, b], labelZh: `${CIRCLED[n++]} ${shengLabel(dm, byId.get(a)!, byId.get(b)!)}`, directed: true, source: "workings" });
  }
  for (const k of ke) {
    const a = byId.get(k.pair[0])!;
    const b = byId.get(k.pair[1])!;
    if (stemGap(k.pair[0], k.pair[1])) {
      out.push({ kind: "xiang", nodes: k.pair, labelZh: `${a.char}克${b.char} · 隔柱只论象`, directed: false, source: "workings" });
      continue;
    }
    out.push({ kind: "ke", nodes: k.pair, labelZh: `${a.char}克${b.char}${k.blocked ? " · 此路不得" : ""}`, directed: true, source: "workings" });
  }
  return out;
}

/**
 * 护神（站长 2026-12-04）：贵点组里的天干，原局相邻柱有天干生它，那个字就是护神。
 * 与引擎 shared/bazi/guardian.ts findNobleGuardians 同口径（这里只凭结构表与四柱）。
 * 1.11.0 起贵点组取「自合得库」：新单结构表的自合备注带「天干直接得到坐下的……」即为贵点组（坐下藏财官、天干是自己这一边）。
 * 旧单存的结构表（自合备注里带「五合属某」，按化出的五行是财官判）照旧能读出，旧报告的路线图不变。
 */
export function routeGuardians(pillars: Record<RoutePillar, string>, structure: BaziNatalStructure | null | undefined): Array<{ guardian: RouteNodeId; protected: RouteNodeId }> {
  const dm = Array.from(pillars.day || "")[0] as Stem;
  if (!dm || !STEM_SET.includes(dm)) return [];
  const out: Array<{ guardian: RouteNodeId; protected: RouteNodeId }> = [];
  const stemAt = (p: RoutePillar) => Array.from(pillars[p] || "")[0] as Stem;
  for (const g of structure?.groups ?? []) {
    if (g.key !== "selfCombine" && !(g.key === "stemCombine" && STEM_COMBINE_COUNTS_AS_TRANSFORM)) continue;
    for (const r of g.rows) {
      // 新单：自合得库（备注写明天干直接得到坐下的财官）
      const gainNew = g.key === "selfCombine" && (r.noteZh ?? "").includes("天干直接得到坐下的");
      if (!gainNew) {
        const el = (g.key === "selfCombine" ? /五合属([木火土金水])/.exec(r.noteZh ?? "")?.[1] : /合（([木火土金水])）/.exec(r.labelZh)?.[1]) as Element | undefined;
        if (!el) continue;
        const cat = tenGod(dm, ({ 木: "甲", 火: "丙", 土: "戊", 金: "庚", 水: "壬" } as const)[el]);
        if (!["正财", "偏财", "正官", "七杀"].includes(cat)) continue;
      }
      const own = g.key === "selfCombine"
        ? [parseMember(r.membersZh.replace("柱", "干"))].filter((x): x is RouteNodeId => !!x)
        : r.membersZh.split("·").map((x) => parseMember(x)).filter((x): x is RouteNodeId => !!x);
      const ownPillars = own.map((id) => id.split("-")[0] as RoutePillar);
      for (const id of own) {
        const p = id.split("-")[0] as RoutePillar;
        const i = PILLARS.indexOf(p);
        for (const j of [i - 1, i + 1]) {
          const q = PILLARS[j];
          if (!q || ownPillars.indexOf(q) >= 0) continue;
          const a = stemAt(q);
          const b = stemAt(p);
          if (a && b && STEM_ELEMENT[a] && STEM_ELEMENT[b] && generates(STEM_ELEMENT[a], STEM_ELEMENT[b]) && !out.some((x) => x.guardian === nodeId(q, "stem") && x.protected === id)) {
            out.push({ guardian: nodeId(q, "stem"), protected: id });
          }
        }
      }
    }
  }
  return out;
}

/** 路线图的数据（节点 + 连线）：结构表的关系 + 做功的生克；护神 → 贵点那条「生」标成「X护住Y」 */
export function buildWorkingsRoute(pillars: Record<RoutePillar, string>, structure: BaziNatalStructure | null | undefined, workings: Pick<BaziWorkings, "actions" | "details"> | null | undefined): WorkingsRoute {
  const nodes = buildRouteNodes(pillars, structure);
  const byId = new Map(nodes.map((n) => [n.id, n] as const));
  const edges = routeWorkingEdges(workings, nodes);
  for (const g of routeGuardians(pillars, structure)) {
    const a = byId.get(g.guardian)!;
    const b = byId.get(g.protected)!;
    const text = `${a.char}护住${b.char}（源头）`;
    const hit = edges.find((e) => e.kind === "sheng" && e.nodes[0] === g.guardian && e.nodes[1] === g.protected);
    if (hit) hit.labelZh = `${hit.labelZh.split(" ")[0]} ${text}`;
    else edges.push({ kind: "sheng", nodes: [g.guardian, g.protected], labelZh: text, directed: true, source: "guardian" });
  }
  const structural = routeStructureEdges(structure, nodes);
  // 印合 / 印制食伤：合线标「伤官配印」或「枭神夺食」；相邻天干的制另画一条克线（待判的不标）
  const combines: YinFoodCombineInput[] = [];
  for (const e of structural) {
    if (e.source === "selfCombine") {
      // 相合的两个字按盘面取（柱干 + 本支里与它相合的藏干），不靠线上的文字
      const st = byId.get(e.nodes[0]!)!;
      const br = byId.get(e.nodes[1]!);
      const sc = br ? selfCombineOf(st.char as Stem, br.char as Branch) : null;
      if (sc) combines.push({ via: "selfCombine", positions: [st.pillar], stems: [st.char as Stem, sc.hiddenStem] });
    } else if (e.source === "stemCombine") {
      const a = byId.get(e.nodes[0]!)!;
      const b = byId.get(e.nodes[1]!)!;
      combines.push({ via: "stemCombine", positions: [a.pillar, b.pillar], stems: [a.char as Stem, b.char as Stem] });
    }
  }
  for (const c of judgeYinFood(pillars, combines)) {
    if (c.verdict === "待判") continue;
    if (c.how === "合") {
      const ids: RouteNodeId[] = c.via === "selfCombine" ? [nodeId(c.yin.position, "stem"), nodeId(c.yin.position, "branch")] : [nodeId(c.yin.position, "stem"), nodeId(c.food.position, "stem")];
      const e = structural.find((x) => x.source === c.via && ids.every((id) => x.nodes.indexOf(id) >= 0));
      if (e && e.labelZh.indexOf(c.verdict) < 0) e.labelZh += ` · ${c.verdict}`;
    } else {
      edges.push({ kind: "ke", nodes: [nodeId(c.yin.position, "stem"), nodeId(c.food.position, "stem")], labelZh: `${c.yin.stem}制${c.food.stem} · ${c.verdict}`, directed: true, source: "yinFood" });
    }
  }
  return { nodes, edges: [...edges, ...structural] };
}

// ─── 画图 ───────────────────────────────────────────────

const W = 760;
const H = 372;
const NODE_W = 104;
const NODE_H = 62;
const CX: Record<RoutePillar, number> = { year: 82, month: 272, day: 488, hour: 678 };
const ROW_TOP: Record<RouteLayer, number> = { stem: 66, branch: 218 };
const SPLIT = 380;

type Pt = { x: number; y: number };
type Rect = { x: number; y: number; w: number; h: number };

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const f1 = (n: number) => (Math.round(n * 10) / 10).toString();

function nodeRect(n: Pick<RouteNode, "pillar" | "layer">): Rect {
  return { x: CX[n.pillar] - NODE_W / 2, y: ROW_TOP[n.layer], w: NODE_W, h: NODE_H };
}

/** 文字宽度估算（汉字 1em，数字字母 0.6em） */
function textWidth(s: string, size: number): number {
  let w = 0;
  for (const ch of Array.from(s)) w += /[\x20-\x7e]/.test(ch) ? size * 0.6 : size;
  return w;
}

const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * 两点之间的一段：同排相邻走直线（多条时上下错开成弧），同排隔位向外拱（干排往上、支排往下），
 * 同柱上下走竖线（多条时左右错开），斜向走微弯的线（多条时弯向两侧）。返回路径与标签锚点。
 */
function segment(a: RouteNode, b: RouteNode, k: number, n: number): { d: string; mid: Pt } {
  const ra = nodeRect(a);
  const rb = nodeRect(b);
  const off = k - (n - 1) / 2;
  const ca = COL[a.pillar];
  const cb = COL[b.pillar];
  if (a.layer === b.layer) {
    const dir = a.layer === "stem" ? -1 : 1;
    if (Math.abs(ca - cb) === 1) {
      const left = ca < cb ? ra : rb;
      const right = ca < cb ? rb : ra;
      const y = left.y + NODE_H / 2 + off * 14;
      const x0 = ca < cb ? left.x + left.w : right.x;
      const x1 = ca < cb ? right.x : left.x + left.w;
      const bow = n > 1 ? off * 10 : 0;
      const c: Pt = { x: (x0 + x1) / 2, y: y + bow };
      return { d: `M${f1(x0)} ${f1(y)} Q${f1(c.x)} ${f1(c.y)} ${f1(x1)} ${f1(y)}`, mid: { x: c.x, y: (y + y + 2 * c.y) / 4 + (y - c.y) * 0 } };
    }
    // 隔位：从节点上沿（下沿）出去，向外拱
    const ya = a.layer === "stem" ? ra.y : ra.y + NODE_H;
    const spread = (k + 1) * 6;
    const xa = CX[a.pillar] + (ca < cb ? spread : -spread);
    const xb = CX[b.pillar] + (ca < cb ? -spread : spread);
    const h = 26 + 16 * k + 8 * (Math.abs(ca - cb) - 2);
    const c: Pt = { x: (xa + xb) / 2, y: ya + dir * 2 * h };
    return { d: `M${f1(xa)} ${f1(ya)} Q${f1(c.x)} ${f1(c.y)} ${f1(xb)} ${f1(ya)}`, mid: { x: c.x, y: ya + dir * h } };
  }
  // 干—支
  const s = a.layer === "stem" ? a : b;
  const t = a.layer === "stem" ? b : a;
  const rs = nodeRect(s);
  const rt = nodeRect(t);
  const cs = COL[s.pillar];
  const ct = COL[t.pillar];
  if (cs === ct) {
    const x = CX[s.pillar] + off * 18;
    const p0: Pt = { x, y: rs.y + NODE_H };
    const p1: Pt = { x, y: rt.y };
    const [from, to] = a.layer === "stem" ? [p0, p1] : [p1, p0];
    return { d: `M${f1(from.x)} ${f1(from.y)} L${f1(to.x)} ${f1(to.y)}`, mid: { x, y: (p0.y + p1.y) / 2 } };
  }
  const side = ct > cs ? 1 : -1;
  const p0: Pt = { x: CX[s.pillar] + side * 22, y: rs.y + NODE_H };
  const p1: Pt = { x: CX[t.pillar] - side * 22, y: rt.y };
  const [from, to] = a.layer === "stem" ? [p0, p1] : [p1, p0];
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;
  // 法向错开
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const bend = off * 34 + (n === 1 ? 0 : 0);
  const c: Pt = { x: mx + (-dy / len) * bend, y: my + (dx / len) * bend };
  return { d: `M${f1(from.x)} ${f1(from.y)} Q${f1(c.x)} ${f1(c.y)} ${f1(to.x)} ${f1(to.y)}`, mid: { x: (from.x + 2 * c.x + to.x) / 4, y: (from.y + 2 * c.y + to.y) / 4 } };
}

/** 标签避让：从锚点起按上下左右逐步试，避开节点、已放标签与画布边 */
function placeLabel(anchor: Pt, w: number, h: number, taken: Rect[]): Rect {
  const tries: Pt[] = [];
  for (const dy of [0, -14, 14, -28, 28, -42, 42, -56, 56]) for (const dx of [0, -36, 36, -72, 72]) tries.push({ x: dx, y: dy });
  for (const t of tries) {
    const r: Rect = { x: anchor.x - w / 2 + t.x, y: anchor.y - h / 2 + t.y, w, h };
    if (r.x < 2 || r.x + r.w > W - 2 || r.y < 30 || r.y + r.h > H - 26) continue;
    if (!taken.some((o) => overlap(r, o))) return r;
  }
  return { x: Math.min(Math.max(anchor.x - w / 2, 2), W - w - 2), y: anchor.y - h / 2, w, h };
}

/** 做功路线图 SVG（自包含字串；所有文字已转义） */
export function buildWorkingsRouteSvg(
  pillars: Record<RoutePillar, string>,
  structure: BaziNatalStructure | null | undefined,
  workings: Pick<BaziWorkings, "actions" | "details"> | null | undefined,
  theme: Partial<WorkingsRouteTheme> = {},
): string {
  return renderWorkingsRouteSvg(buildWorkingsRoute(pillars, structure, workings), theme);
}

export function renderWorkingsRouteSvg(route: WorkingsRoute, themeIn: Partial<WorkingsRouteTheme> = {}): string {
  const th = { ...DEFAULT_ROUTE_THEME, ...themeIn };
  const byId = new Map(route.nodes.map((n) => [n.id, n] as const));
  const o: string[] = [];
  o.push(`<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" class="bz-route" role="img" aria-label="做功路线图" font-family="'Noto Serif SC','Songti SC','SimSun',serif" data-route-nodes="${route.nodes.length}" data-route-edges="${route.edges.length}">`);
  o.push("<defs>");
  for (const kind of ["sheng", "ke"] as RouteEdgeKind[]) {
    o.push(`<marker id="bz-route-ar-${kind}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="${ROUTE_EDGE_STYLE[kind].stroke}"/></marker>`);
  }
  o.push("</defs>");
  o.push(`<rect x="0" y="0" width="${SPLIT - 5}" height="${H}" fill="${esc(th.outsideBg)}"/><rect x="${SPLIT + 5}" y="0" width="${W - SPLIT - 5}" height="${H}" fill="${esc(th.insideBg)}"/>`);
  o.push(`<text x="16" y="22" font-size="13" fill="${esc(th.outsideInk)}" letter-spacing="3">家外 · 年 月</text><text x="${SPLIT + 21}" y="22" font-size="13" fill="${esc(th.insideInk)}" letter-spacing="3">家里 · 日 时</text>`);

  // 连线：同一对节点的多条关系错开
  const pairKey = (a: RouteNodeId, b: RouteNodeId) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const pairCount = new Map<string, number>();
  for (const e of route.edges) for (let i = 1; i < e.nodes.length; i++) { const k = pairKey(e.nodes[i - 1]!, e.nodes[i]!); pairCount.set(k, (pairCount.get(k) ?? 0) + 1); }
  const pairUsed = new Map<string, number>();
  const anchors: Array<{ edge: RouteEdge; at: Pt }> = [];
  o.push('<g fill="none" class="bz-route-edges">');
  for (const e of route.edges) {
    const st = ROUTE_EDGE_STYLE[e.kind];
    const mids: Pt[] = [];
    const ds: string[] = [];
    for (let i = 1; i < e.nodes.length; i++) {
      const a = byId.get(e.nodes[i - 1]!)!;
      const b = byId.get(e.nodes[i]!)!;
      const key = pairKey(a.id, b.id);
      const k = pairUsed.get(key) ?? 0;
      pairUsed.set(key, k + 1);
      const s = segment(a, b, k, pairCount.get(key) ?? 1);
      ds.push(s.d);
      mids.push(s.mid);
    }
    const marker = e.directed ? ` marker-end="url(#bz-route-ar-${e.kind})"` : "";
    o.push(`<path d="${ds.join(" ")}" stroke="${st.stroke}" stroke-width="${st.width}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ""}${marker} data-rel="${e.kind}" data-nodes="${e.nodes.join(" ")}"/>`);
    anchors.push({ edge: e, at: mids[Math.floor((mids.length - 1) / 2)]! });
  }
  o.push("</g>");

  // 节点
  o.push('<g class="bz-route-nodes">');
  for (const n of route.nodes) {
    const r = nodeRect(n);
    const cx = r.x + r.w / 2;
    const fill = n.isDayMaster ? th.dayBg : th.nodeBg;
    const ink = n.isDayMaster ? th.dayInk : th.text;
    const sub = n.isDayMaster ? th.dayInk : th.muted;
    o.push(`<g data-node="${n.id}"${n.isDayMaster ? ' data-day-master="1"' : ""}><rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="6" fill="${esc(fill)}" stroke="${esc(n.isDayMaster ? th.dayBg : th.nodeStroke)}"/>`
      + `<text x="${cx}" y="${r.y + 23}" text-anchor="middle" font-size="18" fill="${esc(ink)}">${esc(n.char)}</text>`
      + `<text x="${cx}" y="${r.y + 41}" text-anchor="middle" font-size="10.5" fill="${esc(sub)}"${textWidth(n.roleZh, 10.5) > r.w - 8 ? ` textLength="${r.w - 8}" lengthAdjust="spacingAndGlyphs"` : ""}>${esc(n.roleZh)}</text>`
      + (n.noteZh ? `<text x="${cx}" y="${r.y + 55}" text-anchor="middle" font-size="9.5" fill="${esc(sub)}"${textWidth(n.noteZh, 9.5) > r.w - 8 ? ` textLength="${r.w - 8}" lengthAdjust="spacingAndGlyphs"` : ""}>${esc(n.noteZh)}</text>` : "")
      + "</g>");
  }
  o.push("</g>");

  // 标签（压在最上层，带半透明底）
  const taken: Rect[] = route.nodes.map((n) => { const r = nodeRect(n); return { x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4 }; });
  o.push('<g class="bz-route-labels">');
  const size = 10.5;
  for (const { edge, at } of anchors) {
    const w = textWidth(edge.labelZh, size) + 8;
    const h = size + 6;
    const r = placeLabel(at, w, h, taken);
    taken.push(r);
    const st = ROUTE_EDGE_STYLE[edge.kind];
    o.push(`<g data-label="${edge.kind}"><rect x="${f1(r.x)}" y="${f1(r.y)}" width="${f1(r.w)}" height="${f1(r.h)}" rx="3" fill="${esc(th.labelBg)}" fill-opacity="0.82"/><text x="${f1(r.x + r.w / 2)}" y="${f1(r.y + r.h - 4.5)}" text-anchor="middle" font-size="${size}" fill="${st.ink}">${esc(edge.labelZh)}</text></g>`);
  }
  o.push("</g>");

  // 图例（只列出现了的类别）
  const kinds = (Object.keys(ROUTE_EDGE_STYLE) as RouteEdgeKind[]).filter((k) => route.edges.some((e) => e.kind === k));
  let x = 14;
  const ly = H - 12;
  o.push('<g class="bz-route-legend" font-size="10">');
  for (const k of kinds) {
    const st = ROUTE_EDGE_STYLE[k];
    o.push(`<path d="M${x} ${ly - 4} L${x + 22} ${ly - 4}" stroke="${st.stroke}" stroke-width="${st.width}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ""} fill="none"/><text x="${x + 27}" y="${ly}" fill="${esc(th.muted)}">${esc(st.legendZh)}</text>`);
    x += 27 + textWidth(st.legendZh, 10) + 14;
  }
  o.push("</g></svg>");
  return o.join("");
}
