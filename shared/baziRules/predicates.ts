/**
 * 八字规则谓词登记表。
 *
 * 每个谓词：名字 + 参数校验（zod）+ 判定函数 `(ctx, args) => { ok, evidenceZh }`。
 * 判定只读 shared/bazi 的计算结果（BaziChart / YearContext），不含任何规则正文。
 *
 * 取不到确定答案时（例如阴干羊刃取法未定、土之墓库归属未定、旧版引擎盘缺字段），
 * 判定函数抛出 {@link BaziUndeterminedError}；匹配器把它当作「无法判定」（三值逻辑的 unknown），
 * 该规则进 unevaluable，而不是当作「不成立」——否则放在 not 里会被翻成「成立」。
 *
 * 通用约定（各谓词参数里的缺省值）：
 * - 位置 Pos：year / month / day / hour（原局）、luck（当年所行大运，交运年取新运，与引擎关系检测一致）、annual（流年）。
 *   缺省 positions = 原局四柱；luck / annual 只有逐年判定（ctx.year 存在）时才有。
 * - 层 Layer：stem = 天干；branch = 地支（按本气论十神）；hidden = 地支全部藏干（含本气）。
 *   同时选 branch 与 hidden 时按 hidden 计（本气不重复计数）。缺省 layers = ["stem", "branch"]。
 * - 十神选择 TenGodSel：十神名，或组名 比劫 / 食伤 / 财 / 官杀 / 印，或「日主」（只对日干）。
 *   除非显式写「日主」，日干不算任何十神。
 * - 地支关系成员的十神按本气；天干关系成员按天干十神。
 */
import { crossYearTransitionZh } from "../bazi/transitionText";
import { z } from "zod";
import {
  BRANCHES, BRANCH_ELEMENT, CHANGSHENG_STAGES, HIDDEN_STEMS, LU, STEMS, STEM_ELEMENT, changshengStage, controls, daxianOf,
  detectArrivals, detectFillVirtual, detectFromTomb, detectHiddenStemCombines, detectTimingSignals, detectTombOpenings, luckTransitionWindow, luckTransitionZh, type TimingSignal, type TimingSignalId, detectFormationsAcrossLayers, detectPendingRelease, detectPendingStates, detectVirtualStems,
  DEFAULT_YIN_REN_MODE, DIRECTIONAL_RELATION_TYPES, generates, harmWordZh, isDistanceEffective, luBranchesInChart, luckHalfOf, natalPillarsOf, relationDistance, structureOptionsOf, tenGod as tenGodOf,
  tombBranchOf, tombStatesOf, yangRenOf,
  type BaziChart, type Branch, type EarthTombBranch, type Element, type FillVirtualEvent, type FromTombHit, type PendingRelease, type PendingState, type PillarDetail,
  type PositionedPillar, type RelationDistance, type RelationMember, type Stem, type TenGod, type TombLayerSnapshot,
  type TimingOptions, type TombOpenForceMode, type TombState, type YearContext,
} from "../bazi";
import { natalCombinedElements, tenGodsOfElement, type CombinedElement } from "../bazi/combineElements";
import { yearStemCombineReadings } from "../bazi/combineReading";
import { foodWealthArrivals } from "../bazi/foodWealth";
import type { BaziCharSelector, BaziFactContext } from "./types";
import type { CombineEffect } from "../bazi/relations";

// ---------------- 基础类型与参数 schema ----------------

export const NATAL_POSITIONS = ["year", "month", "day", "hour"] as const;
export const ALL_POSITIONS = ["year", "month", "day", "hour", "luck", "annual", "monthFlow"] as const;
/** 外来（岁运）位置：大运、流年、流月 */
export const EXTERNAL_POSITIONS = ["luck", "annual", "monthFlow"] as const;
export type BaziExtPos = (typeof EXTERNAL_POSITIONS)[number];
export type BaziPos = (typeof ALL_POSITIONS)[number];
const NATAL: readonly BaziPos[] = NATAL_POSITIONS;
export type BaziLayer = "stem" | "branch" | "hidden";

export const TEN_GODS: readonly TenGod[] = ["比肩", "劫财", "食神", "伤官", "偏财", "正财", "七杀", "正官", "偏印", "正印"];
/** 十神组 */
export const TEN_GOD_GROUPS = {
  比劫: ["比肩", "劫财"],
  食伤: ["食神", "伤官"],
  财: ["偏财", "正财"],
  官杀: ["七杀", "正官"],
  印: ["偏印", "正印"],
} as const satisfies Record<string, readonly TenGod[]>;
export type TenGodGroup = keyof typeof TEN_GOD_GROUPS;
export type TenGodSel = TenGod | TenGodGroup | "日主";

const POS_ZH: Record<BaziPos, string> = { year: "年", month: "月", day: "日", hour: "时", luck: "大运", annual: "流年", monthFlow: "流月" };

const posEnum = z.enum(ALL_POSITIONS);
const extPosEnum = z.enum(EXTERNAL_POSITIONS);
const natalPosEnum = z.enum(NATAL_POSITIONS);
const layerEnum = z.enum(["stem", "branch", "hidden"]);
const stemEnum = z.enum(STEMS);
const branchEnum = z.enum(BRANCHES);
const charEnum = z.union([stemEnum, branchEnum]);
const elementEnum = z.enum(["木", "火", "土", "金", "水"]);
const tenGodSel = z.enum([...TEN_GODS, ...(Object.keys(TEN_GOD_GROUPS) as TenGodGroup[]), "日主"] as unknown as [TenGodSel, ...TenGodSel[]]);
const ganzhiStr = z.string().refine((s) => {
  if (Array.from(s).length !== 2) return false;
  const st = STEMS.indexOf(s[0] as Stem);
  const br = BRANCHES.indexOf(s[1] as Branch);
  return st >= 0 && br >= 0 && st % 2 === br % 2;
}, "干支无效");
const positions = z.array(posEnum).min(1);
const sels = z.array(tenGodSel).min(1);
const count = z.number().int().min(0);

export const STEM_RELATION_TYPES = ["stemCombine", "stemClash", "stemControl"] as const;
export const BRANCH_RELATION_TYPES = [
  "sixCombine", "tripleCombine", "halfCombine", "archCombine", "directionalCombine", "halfDirectional",
  "sixClash", "triplePunishment", "punishment", "selfPunishment", "harm", "destruction",
] as const;
export const ECHO_RELATION_TYPES = ["fuyin", "fanyin"] as const;
const relTypeEnum = z.enum([...STEM_RELATION_TYPES, ...BRANCH_RELATION_TYPES, ...ECHO_RELATION_TYPES]);
export type BaziRelType = z.infer<typeof relTypeEnum>;

/** 同柱约束（用于「某字所在之柱」） */
const pillarConstraint = z.strictObject({
  ganzhi: z.array(ganzhiStr).min(1).optional(),
  stems: z.array(stemEnum).min(1).optional(),
  branches: z.array(branchEnum).min(1).optional(),
  stemTenGods: sels.optional(),
  branchTenGods: sels.optional(),
});
type PillarConstraint = z.infer<typeof pillarConstraint>;

/** 关系成员约束 */
const memberSpec = z.strictObject({
  positions: positions.optional(),
  chars: z.array(charEnum).min(1).optional(),
  /** 天干成员按天干十神，地支成员按本气十神 */
  tenGods: sels.optional(),
  /** 地支成员：藏干中含其一 */
  hiddenTenGods: sels.optional(),
  /** 地支成员：为日主之禄 / 日主之羊刃 */
  role: z.enum(["dayLu", "yangRen"]).optional(),
  /** 地支成员：为这些十神（五行）之墓库 */
  tombOf: sels.optional(),
  /** 成员所在之柱另须满足 */
  pillar: pillarConstraint.optional(),
});
type MemberSpec = z.infer<typeof memberSpec>;

const externalEnum = z.enum(["none", "any", "luck", "annual", "monthFlow"]);
const distanceEnum = z.enum(["samePillar", "adjacent", "gap1", "gap2", "crossLayer"]);

// ---------------- 判定结果、无法判定 ----------------

export interface BaziPredicateResult {
  ok: boolean;
  evidenceZh: string[];
}

/** 谓词取不到确定答案（三值逻辑的 unknown） */
export class BaziUndeterminedError extends Error {
  constructor(readonly reasonZh: string) {
    super(reasonZh);
    this.name = "BaziUndeterminedError";
  }
}

type Tri = boolean | "unknown";
const and = (...xs: Tri[]): Tri => (xs.includes(false) ? false : xs.includes("unknown") ? "unknown" : true);

// ---------------- 盘面访问 ----------------

/**
 * 当年（当月）所行大运（交运年 / 交运月取新运，与引擎的关系检测一致）。1.9.0 起：进气之年取下步运（luckEarlyEntry），
 * 起运之前取当大运用的月柱（monthAsLuck，step = 0；站长 2026-12-04 定案）。
 */
export function currentLuck(y: Pick<YearContext, "luck" | "luckAfterTransition"> & Partial<Pick<YearContext, "luckEarlyEntry" | "monthAsLuck">>) {
  return y.luckAfterTransition ?? y.luckEarlyEntry ?? y.luck ?? y.monthAsLuck ?? null;
}

/**
 * 当年（当月）实际参与检测的大运柱（引擎 1.8.1 起 luckLayers：只带当令那一半，交运 / 干转支所在时段两段各一根）；
 * 旧上下文没有该字段时退回整柱。
 */
export function luckLayersAt(ctx: Pick<BaziFactContext, "month" | "year">): PositionedPillar[] {
  const lc = ctx.month ?? ctx.year;
  if (!lc) return [];
  const ls = (lc as { luckLayers?: PositionedPillar[] }).luckLayers;
  if (ls) return ls.slice();
  const l = currentLuck(lc);
  return l ? [{ position: "luck", stem: l.stem, branch: l.branch }] : [];
}

/**
 * 某位置的天干 / 地支在当年（当月）是否生效：原局、流年、流月恒生效；大运按分运只认当令的那一半
 * （pillarAt 给出的那步运，其运干 / 运支在 luckLayers 里当令才算；1.8.1 起，取法总则第 11 条）。
 */
function partOn(ctx: BaziFactContext, pos: BaziPos, kind: "stem" | "branch"): boolean {
  if (pos !== "luck") return true;
  const d = pillarAt(ctx, pos);
  if (!d) return false;
  return luckLayersAt(ctx).some((l) => l.stem === d.stem && l.branch === d.branch && l.only !== (kind === "stem" ? "branch" : "stem"));
}

/** 逐月判定时取当月上下文，否则取当年上下文（两者的 roots / revealed / void / tombs 等字段同口径） */
function layerCtx(ctx: BaziFactContext) {
  return ctx.month ?? ctx.year;
}

/**
 * 日主之禄支：取自引擎 luBranchesInChart，luMode 按计算层选项。
 * 默认 sameElement（站长 2026-12-04 定案）：与日主同五行的两个地支都是禄（羊刃在内、火土同宫），不分半禄；
 * course 档：通行禄，原局无禄时以刃作「半个禄」（extension = true，软命中）。
 */
export function dayLuInfo(ctx: Pick<BaziFactContext, "chart" | "timing">): Array<{ branch: Branch; extension: boolean }> {
  return luBranchesInChart(ctx.chart, ctx.chart.dayMaster.stem, ctx.timing?.luMode);
}
function dayLuBranches(ctx: Pick<BaziFactContext, "chart" | "timing">): Branch[] {
  return dayLuInfo(ctx).map((x) => x.branch);
}
/** 命中里用到半禄时的标注（软命中） */
function halfLuNote(ctx: Pick<BaziFactContext, "chart" | "timing">, branches: readonly string[]): string[] {
  const ext = dayLuInfo(ctx).filter((x) => x.extension && branches.includes(x.branch));
  return ext.length ? [`软命中（半禄）：原局无日禄${LU[ctx.chart.dayMaster.stem]}，以刃${ext.map((x) => x.branch).join("")}作半个禄`] : [];
}

function pillarAt(ctx: BaziFactContext, pos: BaziPos): PillarDetail | null {
  if (pos === "luck") return ctx.month ? currentLuck(ctx.month) : ctx.year ? currentLuck(ctx.year) : null;
  if (pos === "annual") return ctx.month ? ctx.month.annual : ctx.year ? ctx.year.annual : null;
  if (pos === "monthFlow") return ctx.month ? ctx.month.monthFlow : null;
  return ctx.chart.pillars[pos];
}

function availablePositions(ctx: BaziFactContext, wanted?: readonly BaziPos[]): BaziPos[] {
  return (wanted ?? NATAL).filter((p) => pillarAt(ctx, p) !== null);
}

function stemGod(ctx: BaziFactContext, pos: BaziPos): TenGod | "日主" {
  if (pos === "day") return "日主";
  return tenGodOf(ctx.chart.dayMaster.stem, pillarAt(ctx, pos)!.stem);
}

export function selMatches(selsIn: readonly string[] | undefined, god: TenGod | "日主"): boolean {
  if (!selsIn) return true;
  return selsIn.some((s) => s === god || (s in TEN_GOD_GROUPS && (TEN_GOD_GROUPS[s as TenGodGroup] as readonly string[]).includes(god)));
}

/** 十神（组）对应的五行（相对日主） */
export function elementOfSel(dm: Stem, sel: string): Element {
  const me = STEM_ELEMENT[dm];
  const els = ["木", "火", "土", "金", "水"] as Element[];
  const i = els.indexOf(me);
  const god = sel in TEN_GOD_GROUPS ? TEN_GOD_GROUPS[sel as TenGodGroup][0] : sel;
  switch (god) {
    case "日主": case "比肩": case "劫财": return me;
    case "食神": case "伤官": return els[(i + 1) % 5];
    case "偏财": case "正财": return els[(i + 2) % 5];
    case "七杀": case "正官": return els[(i + 3) % 5];
    default: return els[(i + 4) % 5];
  }
}

interface Occ {
  position: BaziPos;
  /** combine = 相合化出的五行（1.11.0 起合不论化，不再产生这一层；类型保留） */
  layer: BaziLayer | "combine";
  char: Stem | Branch;
  tenGod: TenGod | "日主";
  element: Element;
  /** combine 层：阴阳两种十神都认（tenGod 为其一） */
  alsoTenGod?: TenGod;
  combine?: CombinedElement;
}

/**
 * 相合化出的五行（1.11.0 起合不论化：natalCombinedElements 恒为空，这里恒返回空数组——
 * 自合、天干五合不把字面没有的五行或十神算成「原局有」）。
 */
function combineOccurrences(ctx: BaziFactContext, pos: readonly BaziPos[] | undefined, layersIn: readonly BaziLayer[] | undefined): Occ[] {
  if (layersIn && !layersIn.includes("hidden")) return [];
  const want = new Set(availablePositions(ctx, pos));
  const dm = ctx.chart.dayMaster.stem;
  const out: Occ[] = [];
  for (const c of natalCombinedElements(ctx.chart.natal)) {
    const at = c.positions.find((p) => want.has(p as BaziPos)) as BaziPos | undefined;
    if (!at) continue;
    const [g1, g2] = tenGodsOfElement(dm, c.element);
    out.push({ position: at, layer: "combine", char: c.stems[0], tenGod: g1, alsoTenGod: g2, element: c.element, combine: c });
  }
  return out;
}

function occurrences(ctx: BaziFactContext, pos: readonly BaziPos[] | undefined, layersIn: readonly BaziLayer[] | undefined): Occ[] {
  const layers = new Set(layersIn ?? ["stem", "branch"]);
  if (layers.has("hidden")) layers.delete("branch");
  const out: Occ[] = [];
  for (const p of availablePositions(ctx, pos)) {
    const d = pillarAt(ctx, p)!;
    const sOn = partOn(ctx, p, "stem");
    const bOn = partOn(ctx, p, "branch");
    if (layers.has("stem") && sOn) out.push({ position: p, layer: "stem", char: d.stem, tenGod: stemGod(ctx, p), element: d.stemElement });
    if (layers.has("branch") && bOn) out.push({ position: p, layer: "branch", char: d.branch, tenGod: d.hiddenStems[0].tenGod, element: d.branchElement });
    if (layers.has("hidden") && bOn) for (const h of d.hiddenStems) out.push({ position: p, layer: "hidden", char: h.stem, tenGod: h.tenGod, element: h.element });
  }
  return out;
}

function occZh(o: Occ): string {
  const pos = POS_ZH[o.position];
  if (o.layer === "combine" && o.combine) return `${o.combine.labelZh}（合化，${o.tenGod === o.alsoTenGod ? o.tenGod : `${o.tenGod}/${o.alsoTenGod}`}）`;
  if (o.layer === "stem") return `${pos}干${o.char}（${o.tenGod}）`;
  if (o.layer === "branch") return `${pos}支${o.char}（本气${o.tenGod}）`;
  return `${pos}支藏${o.char}（${o.tenGod}）`;
}

/** 缺省 min：给了 max 时为 0，否则为 1 */
function minOf(min: number | undefined, max: number | undefined): number {
  return min ?? (max === undefined ? 1 : 0);
}

function countCheck(n: number, min: number | undefined, max: number | undefined): boolean {
  return n >= minOf(min, max) && (max === undefined || n <= max);
}

function countZh(label: string, n: number, min: number | undefined, max: number | undefined): string {
  const lo = minOf(min, max);
  const want = max === undefined ? `≥${lo}` : lo === 0 ? `≤${max}` : `${lo}–${max}`;
  return `${label}：${n} 处（要求 ${want}）`;
}

/** 盘上的土之墓库（与引擎同口径：BaziInput.earthTomb，缺省辰） */
function earthTombOf(ctx: Pick<BaziFactContext, "chart">): EarthTombBranch {
  return ctx.chart.input?.earthTomb ?? "辰";
}

/** 某支是否为某五行之墓库（水辰 火戌 金丑 木未；土按盘上 earthTomb，与引擎 tombBranchOf 一致） */
function isTombOf(branch: Branch, el: Element, earthTomb: EarthTombBranch): boolean {
  return tombBranchOf(el, earthTomb) === branch;
}

function tombOfSels(ctx: BaziFactContext, branch: Branch, sel: readonly string[]): Tri {
  const els = Array.from(new Set(sel.map((s) => elementOfSel(ctx.chart.dayMaster.stem, s))));
  const et = earthTombOf(ctx);
  return els.some((e) => isTombOf(branch, e, et));
}

/** 日主之羊刃：一律按盘上 yinRenMode（引擎默认将为 backward：乙寅 丁巳 己巳 辛申 癸亥，主体系）；阴干且 none 为 null（无刃） */
function yangRenBranch(ctx: BaziFactContext): Branch | null {
  return yangRenOf(ctx.chart.dayMaster.stem, ctx.chart.input?.yinRenMode ?? DEFAULT_YIN_REN_MODE);
}

function pillarMatches(ctx: BaziFactContext, pos: BaziPos, c: PillarConstraint | undefined): boolean {
  if (!c) return true;
  const d = pillarAt(ctx, pos);
  if (!d) return false;
  if (c.ganzhi && !c.ganzhi.includes(d.ganzhi)) return false;
  // 大运分前后五年：按运干 / 运支设的条件只在那一半当令时成立（整柱干支 ganzhi 指这步运本身，不受此限）
  const sOn = partOn(ctx, pos, "stem");
  const bOn = partOn(ctx, pos, "branch");
  if (c.stems && !(sOn && c.stems.includes(d.stem))) return false;
  if (c.branches && !(bOn && c.branches.includes(d.branch))) return false;
  if (c.stemTenGods && !(sOn && selMatches(c.stemTenGods, stemGod(ctx, pos)))) return false;
  if (c.branchTenGods && !(bOn && selMatches(c.branchTenGods, d.hiddenStems[0].tenGod))) return false;
  return true;
}

// ---------------- 关系成员匹配 ----------------

interface Facet { position: BaziPos; layer: "stem" | "branch"; char: string }

function facetMatches(ctx: BaziFactContext, f: Facet, s: MemberSpec): Tri {
  const d = pillarAt(ctx, f.position);
  if (!d) return false;
  if (s.chars && !s.chars.includes(f.char as Stem)) return false;
  if (s.tenGods) {
    const g = f.layer === "stem" ? stemGod(ctx, f.position) : d.hiddenStems[0].tenGod;
    if (!selMatches(s.tenGods, g)) return false;
  }
  const needBranch = s.hiddenTenGods || s.role || s.tombOf;
  if (needBranch && f.layer !== "branch") return false;
  if (s.hiddenTenGods && !d.hiddenStems.some((h) => selMatches(s.hiddenTenGods, h.tenGod))) return false;
  const parts: Tri[] = [];
  if (s.role === "dayLu") parts.push(dayLuBranches(ctx).includes(d.branch));
  if (s.role === "yangRen") parts.push(d.branch === yangRenBranch(ctx));
  if (s.tombOf) parts.push(tombOfSels(ctx, d.branch, s.tombOf));
  return and(...parts);
}

function memberMatches(ctx: BaziFactContext, facets: Facet[], s: MemberSpec | undefined): Tri {
  if (!s) return true;
  const pos = facets[0].position;
  if (s.positions && !s.positions.includes(pos)) return false;
  if (!pillarMatches(ctx, pos, s.pillar)) return false;
  const rs = facets.map((f) => facetMatches(ctx, f, s));
  return rs.includes(true) ? true : rs.includes("unknown") ? "unknown" : false;
}

/** 统一后的关系（天干、地支、伏吟反吟） */
interface AnyRel {
  type: BaziRelType;
  name: string;
  subtype?: string;
  element?: Element;
  members: Facet[][];
  /** 有向关系：from / to 成员下标 */
  dir?: [number, number];
  scope?: "pillar" | "stem" | "branch";
  /** 作用距离与原局是否起作用（伏吟 / 反吟不计距离） */
  distance?: RelationDistance;
  effective?: boolean;
  /** 不生效的特别原因（引擎 1.8.0 起：luckAnnual = 大运与流年（流月）之间不互相作用，includeIneffective 也不认） */
  ineffectiveReason?: string;
  /** 隔一柱、被相邻的合抢先的合（力弱，站长 2026-12-04） */
  weak?: boolean;
  /** 有条件关系（引擎 1.4.0 起：相破 / 有条件相穿 / 拱）的判定；pending 按「判不了」计 */
  conditionStatus?: "holds" | "pending" | "notMet";
  /** 卯戌六合的作用（引擎 1.6.0 起） */
  combineEffect?: CombineEffect;
  /** 合化按化出的五行看（引擎 1.7.0 起） */
  actsAsElement?: Element;
  /** 卯午破的轻重（引擎 1.7.0 起） */
  severity?: "heavy" | "normal";
  /** 穿的轻重（引擎 1.9.0 起） */
  harmWeight?: "light" | "normal";
  /** 冲 / 穿太岁（引擎 1.9.0 起） */
  taiSui?: "minor";
}

function collectRelations(ctx: BaziFactContext, external: z.infer<typeof externalEnum> | undefined): AnyRel[] {
  const { chart, year } = ctx;
  const sets: Array<{ rels: BaziChart["natal"]["relations"]; fuyin: BaziChart["natal"]["fuyin"]; fanyin: BaziChart["natal"]["fanyin"] }> = [];
  if (external === undefined || external === "none") sets.push({ rels: chart.natal.relations, fuyin: chart.natal.fuyin, fanyin: chart.natal.fanyin });
  if (year && external !== "none" && external !== "monthFlow") sets.push({ rels: year.relations, fuyin: year.fuyin, fanyin: year.fanyin });
  if (ctx.month && external !== "none") sets.push({ rels: ctx.month.relations, fuyin: ctx.month.fuyin, fanyin: ctx.month.fanyin });
  const out: AnyRel[] = [];
  const posOf = (m: RelationMember) => m.position as BaziPos;
  for (const s of sets) {
    for (const r of s.rels.stems) {
      const members = r.members.map((m) => [{ position: posOf(m), layer: "stem" as const, char: m.char }]);
      let dir: [number, number] | undefined;
      if (r.type === "stemControl") dir = r.controller === r.members[0].position ? [0, 1] : [1, 0];
      out.push({ type: r.type, name: r.name, element: r.element, members, dir, ...distanceOf(r) });
    }
    for (const r of s.rels.branches) {
      const members = r.members.map((m) => [{ position: posOf(m), layer: "branch" as const, char: m.char }]);
      let dir: [number, number] | undefined;
      if (r.type === "punishment" && r.from !== undefined) dir = r.from === r.members[0].position ? [0, 1] : [1, 0];
      out.push({ type: r.type, name: r.name, subtype: r.subtype, element: r.element, members, dir, ...distanceOf(r), conditionStatus: r.conditionStatus, combineEffect: r.combineEffect,
        ...(r.actsAsElement ? { actsAsElement: r.actsAsElement } : {}), ...(r.severity ? { severity: r.severity } : {}),
        ...(r.harmWeight ? { harmWeight: r.harmWeight } : {}), ...(r.taiSui ? { taiSui: r.taiSui } : {}) });
    }
    if (s.fuyin === undefined || s.fanyin === undefined) continue;
    for (const r of s.fuyin.concat(s.fanyin)) {
      // 运岁之间的反吟不作用（引擎 1.8.0 起，站长 2026-12-04 定案）
      if (r.effective === false) continue;
      const members = r.members.map((m) => {
        const p = posOf(m);
        const d = pillarAt(ctx, p);
        const fs: Facet[] = [];
        if (d && r.scope !== "branch") fs.push({ position: p, layer: "stem", char: d.stem });
        if (d && r.scope !== "stem") fs.push({ position: p, layer: "branch", char: d.branch });
        return fs;
      });
      out.push({ type: r.type, name: `${r.scopeName}${r.name}`, members, scope: r.scope });
    }
  }
  // 只要涉及指定外来位置的
  if (external === "luck" || external === "annual" || external === "monthFlow") {
    return out.filter((r) => r.members.some((m) => m[0]?.position === external));
  }
  return out;
}

/** 关系的作用距离（旧版引擎盘没有 distance 字段时按成员位置补算） */
function distanceOf(r: { members: RelationMember[]; distance?: RelationDistance; effective?: boolean; ineffectiveReason?: string; weak?: boolean }): { distance: RelationDistance; effective: boolean; ineffectiveReason?: string; weak?: boolean } {
  const distance = r.distance ?? relationDistance(r.members);
  return { distance, effective: r.effective ?? isDistanceEffective(distance), ...(r.ineffectiveReason ? { ineffectiveReason: r.ineffectiveReason } : {}), ...(r.weak ? { weak: true } : {}) };
}

/**
 * 作用距离过滤：缺省只认原局内起作用的关系（隔两柱在原局不作用，主体系定论；跨层不受限）。
 * 大运与流年（流月）之间不互相作用的关系（ineffectiveReason = luckAnnual，引擎 1.8.0 起）一律不认，includeIneffective 也不放行；
 * 大运不当令那一半参与的关系（ineffectiveReason = luckHalf，引擎 1.8.1 起：天干管前五年、地支管后五年）同样不认。
 */
function distanceOk(r: { distance?: RelationDistance; effective?: boolean; ineffectiveReason?: string; weak?: boolean }, a: { distances?: RelationDistance[]; includeIneffective?: boolean }): boolean {
  if (r.distance === undefined) return true; // 伏吟 / 反吟
  if (r.ineffectiveReason === "luckAnnual" || r.ineffectiveReason === "luckHalf") return false;
  // 原局隔柱的天干相克 / 相冲只论象、不算做功（站长 2026-12-05；引擎 1.10.0 起标 stemGap）：不当作做功证据，includeIneffective 也不认
  if (r.ineffectiveReason === "stemGap") return false;
  // 地支相合相邻优先（站长 2026-12-04）：隔一柱、被相邻的合抢先的合力弱，不当作强合用（includeIneffective 时才认）
  if (r.weak && !a.includeIneffective) return false;
  if (!a.includeIneffective && r.effective === false) return false;
  return !a.distances || a.distances.includes(r.distance);
}

function relZh(ctx: BaziFactContext, r: AnyRel): string {
  const m = r.members.map((fs) => fs.map((f) => {
    const d = pillarAt(ctx, f.position)!;
    const g = f.layer === "stem" ? stemGod(ctx, f.position) : d.hiddenStems[0].tenGod;
    return `${POS_ZH[f.position]}${f.layer === "stem" ? "干" : "支"}${f.char}（${g}）`;
  }).join("")).join("、");
  const tags = [
    r.subtype, r.actsAsElement ? `合化按${r.actsAsElement}看` : "", r.severity === "heavy" ? "破得重" : "",
    r.harmWeight === "light" ? "穿得轻，只算小波动" : "", r.taiSui === "minor" ? "太岁，力量小" : "",
  ].filter(Boolean);
  return `${m}：${r.type === "harm" ? (r.members.length === 2 ? harmWordZh(r.members[0][0].char, r.members[1][0].char) : "穿") : r.name}${tags.length ? `（${tags.join("；")}）` : ""}`;
}

function needsEchoData(ctx: BaziFactContext) {
  if (ctx.chart.natal.fuyin === undefined || (ctx.year && ctx.year.fuyin === undefined)) {
    throw new BaziUndeterminedError("盘面缺伏吟 / 反吟字段（引擎版本过旧）");
  }
}

// ---------------- 谓词定义 ----------------

export interface BaziPredicateDef<S extends z.ZodType = z.ZodType> {
  name: string;
  /** 一句话含义 */
  descriptionZh: string;
  /** 参数说明 */
  argsZh: string;
  schema: S;
  /** 判定；无法判定时抛 BaziUndeterminedError */
  evaluate: (ctx: BaziFactContext, args: z.infer<S>) => BaziPredicateResult;
}

function def<S extends z.ZodType>(d: BaziPredicateDef<S>): BaziPredicateDef<S> {
  return d;
}

const gender = def({
  name: "gender",
  descriptionZh: "命主性别",
  argsZh: "is: male | female",
  schema: z.strictObject({ is: z.enum(["male", "female"]) }),
  evaluate: (ctx, a) => ({ ok: ctx.chart.input.gender === a.is, evidenceZh: [`${ctx.chart.input.gender === "male" ? "男" : "女"}命`] }),
});

const dayMaster = def({
  name: "dayMaster",
  descriptionZh: "日主为某干 / 某五行 / 某阴阳（所给条件同时满足）",
  argsZh: "stems?: 天干[]；elements?: 五行[]；yinYang?: 阳 | 阴（至少给一项）",
  schema: z.strictObject({
    stems: z.array(stemEnum).min(1).optional(),
    elements: z.array(elementEnum).min(1).optional(),
    yinYang: z.enum(["阳", "阴"]).optional(),
  }).refine((a) => a.stems || a.elements || a.yinYang, "至少给 stems / elements / yinYang 之一"),
  evaluate: (ctx, a) => {
    const dm = ctx.chart.dayMaster;
    const ok = (!a.stems || a.stems.includes(dm.stem)) && (!a.elements || a.elements.includes(dm.element)) && (!a.yinYang || a.yinYang === dm.yinYang);
    return { ok, evidenceZh: [`日主${dm.stem}（${dm.yinYang}${dm.element}）`] };
  },
});

const pillarSchema = z.strictObject({
  positions: positions.optional(),
  ganzhi: z.array(ganzhiStr).min(1).optional(),
  stems: z.array(stemEnum).min(1).optional(),
  branches: z.array(branchEnum).min(1).optional(),
  stemTenGods: sels.optional(),
  branchTenGods: sels.optional(),
  /** 地支藏干中含其一 */
  branchHiddenAny: sels.optional(),
  /** 地支藏干须同时含每一项（每项各由某一藏干满足） */
  branchHiddenAll: sels.optional(),
  branchRole: z.enum(["dayLu", "yangRen"]).optional(),
  branchTombOf: sels.optional(),
  min: count.optional(),
  max: count.optional(),
});

function pillarSpecMatch(ctx: BaziFactContext, p: BaziPos, a: z.infer<typeof pillarSchema>): Tri {
  const d = pillarAt(ctx, p)!;
  if (!pillarMatches(ctx, p, a)) return false;
  const needBranch = a.branchHiddenAny || a.branchHiddenAll || a.branchRole || a.branchTombOf;
  if (needBranch && !partOn(ctx, p, "branch")) return false;
  if (a.branchHiddenAny && !d.hiddenStems.some((h) => selMatches(a.branchHiddenAny, h.tenGod))) return false;
  if (a.branchHiddenAll && !a.branchHiddenAll.every((s) => d.hiddenStems.some((h) => selMatches([s], h.tenGod)))) return false;
  const parts: Tri[] = [];
  if (a.branchRole === "dayLu") parts.push(dayLuBranches(ctx).includes(d.branch));
  if (a.branchRole === "yangRen") parts.push(d.branch === yangRenBranch(ctx));
  if (a.branchTombOf) parts.push(tombOfSels(ctx, d.branch, a.branchTombOf));
  return and(...parts);
}

function pillarZh(ctx: BaziFactContext, p: BaziPos): string {
  const d = pillarAt(ctx, p)!;
  return `${POS_ZH[p]}柱${d.ganzhi}（干${stemGod(ctx, p)}、支本气${d.hiddenStems[0].tenGod}）`;
}

/** 按「确定命中 / 未定」计数，决定结果或抛未定 */
function decideCount(known: number, unknown: number, min: number | undefined, max: number | undefined, why: string): boolean {
  const lo = countCheck(known, min, max);
  const hi = countCheck(known + unknown, min, max);
  if (lo === hi) return lo;
  // 结论取决于未定的那几处
  for (let k = known; k <= known + unknown; k++) if (countCheck(k, min, max) !== lo) throw new BaziUndeterminedError(why);
  return lo;
}

const pillar = def({
  name: "pillar",
  descriptionZh: "某柱整体满足条件（干支、天干十神、地支本气十神、藏干、禄刃、墓库）——如「柱为甲辰」「比劫头戴官」「财带杀帽」",
  argsZh: "positions?（缺省原局四柱）；ganzhi? / stems? / branches?；stemTenGods?；branchTenGods?（本气）；branchHiddenAny? / branchHiddenAll?；branchRole?: dayLu | yangRen；branchTombOf?: 十神[]（地支为其墓库）；min?=1、max?（满足的柱数）",
  schema: pillarSchema,
  evaluate: (ctx, a) => {
    let known = 0;
    const matched: string[] = [];
    let unknown = 0;
    const ev: string[] = [];
    for (const p of availablePositions(ctx, a.positions)) {
      const m = pillarSpecMatch(ctx, p, a);
      if (m === true) { known++; ev.push(pillarZh(ctx, p)); matched.push(pillarAt(ctx, p)!.branch); }
      else if (m === "unknown") unknown++;
    }
    const ok = decideCount(known, unknown, a.min, a.max, "柱条件中的墓库 / 羊刃归属未定");
    if (ok && a.branchRole === "dayLu") ev.push(...halfLuNote(ctx, matched));
    return { ok, evidenceZh: ev.length ? ev : [countZh("满足条件的柱", known, a.min, a.max)] };
  },
});

const occSchema = (key: "tenGods" | "chars" | "elements") => z.strictObject({
  ...(key === "tenGods" ? { tenGods: sels } : key === "chars" ? { chars: z.array(charEnum).min(1) } : { elements: z.array(elementEnum).min(1) }),
  positions: positions.optional(),
  layers: z.array(layerEnum).min(1).optional(),
  min: count.optional(),
  max: count.optional(),
});

function occPredicate(ctx: BaziFactContext, a: { positions?: BaziPos[]; layers?: BaziLayer[]; min?: number; max?: number }, keep: (o: Occ) => boolean, label: string, withCombine = false): BaziPredicateResult {
  const all = withCombine ? [...occurrences(ctx, a.positions, a.layers), ...combineOccurrences(ctx, a.positions, a.layers)] : occurrences(ctx, a.positions, a.layers);
  const hits = all.filter(keep);
  const ok = countCheck(hits.length, a.min, a.max);
  const ev = hits.map(occZh);
  if (!ok || ev.length === 0) ev.push(countZh(label, hits.length, a.min, a.max));
  return { ok, evidenceZh: ev };
}

const tenGod = def({
  name: "tenGod",
  descriptionZh: "某十神（组）在指定位置 / 层出现的次数——有 / 无 / 两现 / 在某宫（只按字面的字；合不论化，自合、天干五合不另计）",
  argsZh: "tenGods: 十神[]；positions?（缺省原局）；layers?（缺省 stem+branch，hidden=含全部藏干）；min?、max?（缺省 min=1；只给 max 时 min=0；「无」写 max:0）",
  schema: occSchema("tenGods") as z.ZodType<{ tenGods: string[]; positions?: BaziPos[]; layers?: BaziLayer[]; min?: number; max?: number }>,
  evaluate: (ctx, a) => occPredicate(ctx, a, (o) => selMatches(a.tenGods, o.tenGod) || (!!o.alsoTenGod && selMatches(a.tenGods, o.alsoTenGod)), `${a.tenGods.join("/")}`, true),
});

const char = def({
  name: "char",
  descriptionZh: "某个干 / 支字在指定位置出现的次数（地支字只看地支；天干字看天干，选 hidden 时也看藏干）",
  argsZh: "chars: 干支字[]；positions?；layers?（缺省 stem+branch）；min?=1、max?",
  schema: occSchema("chars") as z.ZodType<{ chars: string[]; positions?: BaziPos[]; layers?: BaziLayer[]; min?: number; max?: number }>,
  evaluate: (ctx, a) => occPredicate(ctx, a, (o) => a.chars.includes(o.char), `${a.chars.join("/")}`),
});

const element = def({
  name: "element",
  descriptionZh: "某五行在指定位置 / 层出现的次数（天干按本干，地支按本气，hidden 按各藏干；只按字面的字，合不论化，自合、天干五合不另计）",
  argsZh: "elements: 五行[]；positions?；layers?（缺省 stem+branch）；min?=1、max?",
  schema: occSchema("elements") as z.ZodType<{ elements: Element[]; positions?: BaziPos[]; layers?: BaziLayer[]; min?: number; max?: number }>,
  evaluate: (ctx, a) => occPredicate(ctx, a, (o) => a.elements.includes(o.element), `${a.elements.join("/")}`, true),
});

const relationSchema = z.strictObject({
  types: z.array(relTypeEnum).min(1),
  a: memberSpec.optional(),
  b: memberSpec.optional(),
  /** a = 克者 / 施刑者，b = 被克者 / 受刑者（仅 stemControl、punishment） */
  directed: z.boolean().optional(),
  /** 只认这些字对（无序），如 [["卯","午"],["子","卯"]] */
  pairs: z.array(z.tuple([charEnum, charEnum])).min(1).optional(),
  subtypes: z.array(z.string().min(1)).min(1).optional(),
  elements: z.array(elementEnum).min(1).optional(),
  /** 伏吟 / 反吟的范围 */
  echoScopes: z.array(z.enum(["pillar", "stem", "branch"])).min(1).optional(),
  /** none=只看原局内部；any=只看涉及大运 / 流年 / 流月的；luck / annual / monthFlow=只看涉及该位置的；缺省=全部 */
  external: externalEnum.optional(),
  /** 只认这些作用距离（samePillar / adjacent / gap1 / gap2 / crossLayer） */
  distances: z.array(distanceEnum).min(1).optional(),
  /** 也认原局内不起作用的关系（隔两柱）；缺省 false */
  includeIneffective: z.boolean().optional(),
  /** 只认带这些作用的六合（现只有卯戌合：fireBoost = 卯弱、给戌中之火添力；woodControlsEarth = 卯旺、按木克土论）；作用待判的按判不了 */
  combineEffects: z.array(z.enum(["fireBoost", "woodControlsEarth"])).min(1).optional(),
  /** 只认合化后按这些五行看的合（引擎 actsAsElement，1.7.0 起；站长 2026-12-04 定案：合化按化出的五行看） */
  actsAsElements: z.array(elementEnum).min(1).optional(),
  /** 只认这些轻重的相破（现只有卯午破给出：heavy = 太寒 / 太多破得重，normal = 一般；1.7.0 起） */
  severities: z.array(z.enum(["heavy", "normal"])).min(1).optional(),
  min: count.optional(),
}).refine((a) => !a.directed || a.types.every((t) => t === "stemControl" || t === "punishment"), "directed 只适用于 stemControl / punishment");

const relation = def({
  name: "relation",
  descriptionZh: "干支关系（五合 / 冲 / 克、六合 / 三合 / 半合 / 拱合、六冲、刑 / 三刑 / 自刑、害（穿）、破、伏吟、反吟）涉及哪些位置 / 十神 / 字；三会 / 半会不作依据（报告也不列），写了也不认",
  argsZh: "types: 关系类型[]；a? / b?: 成员约束 {positions, chars, tenGods, hiddenTenGods, role: dayLu|yangRen, tombOf, pillar}；directed?；pairs?: 字对[]；subtypes?；elements?；echoScopes?；external?: none|any|luck|annual|monthFlow；distances?: 作用距离[]；includeIneffective?（缺省 false：原局隔两柱的关系不认，跨层不受限）；combineEffects?: (fireBoost | woodControlsEarth)[]（卯戌合：卯弱给戌中之火添力 / 卯旺按木克土论；卯强弱比不出来按判不了）；actsAsElements?: 五行[]（合化后按该五行看的合；卯戌合卯旺、拱位置不成立的不算）；severities?: (heavy | normal)[]（卯午破轻重：太寒 / 太多为 heavy）；min?=1",
  schema: relationSchema,
  evaluate: (ctx, a) => {
    if (a.types.some((t) => t === "fuyin" || t === "fanyin")) needsEchoData(ctx);
    // 三会、半会只列示、不增力（站长 2026-12-06 取法裁定：三会不增力）：不作任何规则的依据
    const rels = collectRelations(ctx, a.external).filter((r) =>
      a.types.includes(r.type) && !(DIRECTIONAL_RELATION_TYPES as readonly string[]).includes(r.type)
      && (!a.subtypes || (r.subtype !== undefined && a.subtypes.includes(r.subtype)))
      && (!a.elements || (r.element !== undefined && a.elements.includes(r.element)))
      && (!a.echoScopes || (r.scope !== undefined && a.echoScopes.includes(r.scope)))
      && (!a.combineEffects || r.combineEffect !== undefined)
      && (!a.actsAsElements || (r.actsAsElement !== undefined && a.actsAsElements.includes(r.actsAsElement)))
      && (!a.severities || (r.severity !== undefined && a.severities.includes(r.severity)))
      && distanceOk(r, a));
    let known = 0;
    const matched: string[] = [];
    let unknown = 0;
    const ev: string[] = [];
    for (const r of rels) {
      if (a.pairs) {
        if (r.members.length !== 2) continue;
        const cs = r.members.map((m) => m.map((f) => f.char));
        const hit = a.pairs.some(([x, y]) => (cs[0].includes(x) && cs[1].includes(y)) || (cs[0].includes(y) && cs[1].includes(x)));
        if (!hit) continue;
      }
      let best: Tri = false;
      const n = r.members.length;
      for (let i = 0; i < n && best !== true; i++) {
        for (let j = 0; j < n && best !== true; j++) {
          if (i === j) continue;
          if (a.directed && (!r.dir || r.dir[0] !== i || r.dir[1] !== j)) continue;
          const m = and(memberMatches(ctx, r.members[i], a.a), memberMatches(ctx, r.members[j], a.b));
          if (m === true) best = true;
          else if (m === "unknown") best = "unknown";
        }
      }
      if (best === true && r.conditionStatus === "notMet") continue;
      if (best === true && r.conditionStatus === "pending") best = "unknown"; // 条件待判的关系不当作已成立
      if (best === true && a.combineEffects) {
        if (r.combineEffect === "pending") best = "unknown"; // 卯的强弱比不出来：判不了
        else if (!a.combineEffects.includes(r.combineEffect as "fireBoost" | "woodControlsEarth")) continue;
      }
      if (best === true) { known++; ev.push(relZh(ctx, r)); for (const m of r.members) for (const f of m) matched.push(f.char); }
      else if (best === "unknown") unknown++;
    }
    const ok = decideCount(known, unknown, a.min, undefined, "关系成员涉及的羊刃 / 墓库归属未定，或关系条件待判（含卯戌合卯的强弱比不出来）");
    if (ok && (a.a?.role === "dayLu" || a.b?.role === "dayLu")) ev.push(...halfLuNote(ctx, matched));
    return { ok, evidenceZh: ev.length ? ev : [`未见所要求的关系（${a.types.join("/")}）`] };
  },
});

const hcSide = z.strictObject({
  positions: positions.optional(),
  chars: z.array(branchEnum).min(1).optional(),
  /** 参与相合的那个藏干的十神 */
  tenGods: sels.optional(),
  role: z.enum(["dayLu", "yangRen"]).optional(),
});

const hiddenCombine = def({
  name: "hiddenCombine",
  descriptionZh: "暗合（两支藏干相合；取法按引擎设置，默认主体系资料四组）涉及哪些位置 / 字 / 相合藏干的十神",
  argsZh: "a? / b?: {positions, chars, tenGods（相合藏干的十神）, role: dayLu|yangRen}；external?；distances?；includeIneffective?（缺省 false：原局隔两柱不认）；min?=1",
  schema: z.strictObject({
    a: hcSide.optional(), b: hcSide.optional(), external: externalEnum.optional(),
    distances: z.array(distanceEnum).min(1).optional(), includeIneffective: z.boolean().optional(), min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const { chart, year } = ctx;
    if (chart.natal.hiddenCombines === undefined || (year && year.hiddenCombines === undefined)) throw new BaziUndeterminedError("盘面缺暗合字段（引擎版本过旧）");
    let list = [
      ...(a.external === undefined || a.external === "none" ? chart.natal.hiddenCombines : []),
      ...(year && a.external !== "none" && a.external !== "monthFlow" ? year.hiddenCombines : []),
      ...(ctx.month && a.external !== "none" ? ctx.month.hiddenCombines : []),
    ];
    if (a.external === "luck" || a.external === "annual" || a.external === "monthFlow") list = list.filter((h) => h.members.some((m) => m.position === a.external));
    list = list.filter((h) => distanceOk(distanceOf(h), a));
    const dm = chart.dayMaster.stem;
    const side = (m: RelationMember, stem: Stem, s: z.infer<typeof hcSide> | undefined): Tri => {
      if (!s) return true;
      if (s.positions && !s.positions.includes(m.position as BaziPos)) return false;
      if (s.chars && !s.chars.includes(m.char as Branch)) return false;
      if (s.tenGods && !selMatches(s.tenGods, tenGodOf(dm, stem))) return false;
      if (s.role === "dayLu") return dayLuBranches(ctx).includes(m.char as Branch);
      if (s.role === "yangRen") return m.char === yangRenBranch(ctx);
      return true;
    };
    let known = 0;
    const matched: string[] = [];
    let unknown = 0;
    const ev: string[] = [];
    for (const h of list) {
      let best: Tri = false;
      for (const p of h.stemPairs) {
        const r1 = and(side(h.members[0], p.a.stem, a.a), side(h.members[1], p.b.stem, a.b));
        const r2 = and(side(h.members[1], p.b.stem, a.a), side(h.members[0], p.a.stem, a.b));
        if (r1 === true || r2 === true) { best = true; break; }
        if (r1 === "unknown" || r2 === "unknown") best = "unknown";
      }
      // 子巳不相邻（站长 2026-12-04 定案）：暗合不作确定事实，按判不了计（另见谓词 ziSiControl：子克巳，待定）
      if (best === true && h.conditionStatus === "pending") best = "unknown";
      if (best === true) {
        known++;
        const [m0, m1] = h.members;
        matched.push(m0.char, m1.char);
        ev.push(`${POS_ZH[m0.position as BaziPos]}支${m0.char}、${POS_ZH[m1.position as BaziPos]}支${m1.char}：暗合（${h.stemPairs.map((p) => `${p.a.stem}${p.b.stem}`).join("、")}）`);
      } else if (best === "unknown") unknown++;
    }
    const ok = decideCount(known, unknown, a.min, undefined, "暗合成员的羊刃归属未定，或子巳不相邻、暗合待定");
    if (ok && (a.a?.role === "dayLu" || a.b?.role === "dayLu")) ev.push(...halfLuNote(ctx, matched));
    return { ok, evidenceZh: ev.length ? ev : ["未见所要求的暗合"] };
  },
});

const selfCombine = def({
  name: "selfCombine",
  descriptionZh: "自合（一柱之内天干合本支藏干；取法按引擎设置，默认主体系资料九柱）",
  argsZh: "positions?；ganzhi?；stemTenGods?（天干十神，日柱为「日主」）；hiddenTenGods?（相合藏干的十神）；min?=1",
  schema: z.strictObject({
    positions: positions.optional(),
    ganzhi: z.array(ganzhiStr).min(1).optional(),
    stemTenGods: sels.optional(),
    hiddenTenGods: sels.optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const { chart, year } = ctx;
    if (chart.natal.selfCombines === undefined || (year && year.selfCombines === undefined)) throw new BaziUndeterminedError("盘面缺自合字段（引擎版本过旧）");
    const list = [...chart.natal.selfCombines, ...(year ? year.selfCombines : []), ...(ctx.month?.selfCombines ?? [])];
    const wanted = a.positions ?? NATAL;
    const hits = list.filter((s) => {
      if (s.effective === false) return false; // 大运自合不看（引擎 1.8.0 起，站长 2026-12-04 定案）
      const p = s.position as BaziPos;
      if (!wanted.includes(p) || !pillarAt(ctx, p)) return false;
      if (a.ganzhi && !a.ganzhi.includes(s.ganzhi)) return false;
      if (a.stemTenGods && !selMatches(a.stemTenGods, stemGod(ctx, p))) return false;
      if (a.hiddenTenGods && !selMatches(a.hiddenTenGods, tenGodOf(chart.dayMaster.stem, s.hiddenStem))) return false;
      return true;
    });
    const ok = countCheck(hits.length, a.min, undefined);
    return {
      ok,
      evidenceZh: hits.length
        ? hits.map((s) => `${POS_ZH[s.position as BaziPos]}柱${s.ganzhi}自合（${s.stem}合${s.hiddenStem}，${stemGod(ctx, s.position as BaziPos)}合${tenGodOf(chart.dayMaster.stem, s.hiddenStem)}）`)
        : ["未见所要求的自合"],
    };
  },
});

const pillarSide = z.strictObject({
  positions: positions.optional(),
  ganzhi: z.array(ganzhiStr).min(1).optional(),
  stems: z.array(stemEnum).min(1).optional(),
  branches: z.array(branchEnum).min(1).optional(),
  stemTenGods: sels.optional(),
  branchTenGods: sels.optional(),
});

const pillarPair = def({
  name: "pillarPair",
  descriptionZh: "两柱之间天干、地支同时有指定关系（如天地合、天合地穿〔反局〕、天克地冲）",
  argsZh: "a? / b?: 柱约束 {positions, ganzhi, stems, branches, stemTenGods, branchTenGods}；stemTypes?: 天干关系[]；branchTypes?: 地支关系[]（至少给一侧）；includeIneffective?（缺省 false：原局隔两柱不认）",
  schema: z.strictObject({
    a: pillarSide.optional(),
    b: pillarSide.optional(),
    stemTypes: z.array(z.enum(STEM_RELATION_TYPES)).min(1).optional(),
    branchTypes: z.array(z.enum(BRANCH_RELATION_TYPES)).min(1).optional(),
    /** 也认原局内不起作用（隔两柱）的关系；缺省 false */
    includeIneffective: z.boolean().optional(),
  }).refine((a) => a.stemTypes || a.branchTypes, "stemTypes / branchTypes 至少给一项"),
  evaluate: (ctx, a) => {
    const rels = collectRelations(ctx, undefined).filter((r) => distanceOk(r, a));
    const has = (types: readonly string[] | undefined, p: BaziPos, q: BaziPos, layer: "stem" | "branch") => !types || rels.some((r) =>
      types.includes(r.type) && r.members.length === 2 && r.members.every((m) => m[0].layer === layer)
      && ((r.members[0][0].position === p && r.members[1][0].position === q) || (r.members[0][0].position === q && r.members[1][0].position === p)));
    const ev: string[] = [];
    const ps = availablePositions(ctx, ALL_POSITIONS);
    const seen = new Set<string>();
    for (const p of ps) {
      if (a.a && !pillarMatches(ctx, p, a.a)) continue;
      for (const q of ps) {
        if (q === p) continue;
        // 缺省 positions 只看原局
        if (!(a.b?.positions ?? NATAL).includes(q)) continue;
        if (!(a.a?.positions ?? NATAL).includes(p)) continue;
        if (a.b && !pillarMatches(ctx, q, a.b)) continue;
        const key = [p, q].sort().join("|");
        if (seen.has(key)) continue;
        if (has(a.stemTypes, p, q, "stem") && has(a.branchTypes, p, q, "branch")) {
          seen.add(key);
          ev.push(`${pillarZh(ctx, p)} 与 ${pillarZh(ctx, q)}：天干${a.stemTypes ? a.stemTypes.join("/") : "—"}、地支${a.branchTypes ? a.branchTypes.join("/") : "—"}`);
        }
      }
    }
    return { ok: ev.length > 0, evidenceZh: ev.length ? ev : ["未见所要求的两柱关系"] };
  },
});

const tenGodActs = def({
  name: "tenGodActs",
  descriptionZh: "十神之间的生 / 克（按五行），并限定几何位置：天干之间、同柱上下、相邻（同柱或邻柱同层）、隔一柱同层",
  argsZh: "from: 十神[]；to: 十神[]；act: 生 | 克；via: (stems | pillar | adjacent | gap1)[]（gap1 = 原局隔一柱同层，主体系：可作用但减力）；fromPositions? / toPositions?（缺省原局）；fromLayers? / toLayers?: (stem | branch)[]（缺省两层）",
  schema: z.strictObject({
    from: sels,
    to: sels,
    act: z.enum(["生", "克"]),
    via: z.array(z.enum(["stems", "pillar", "adjacent", "gap1"])).min(1),
    fromPositions: positions.optional(),
    toPositions: positions.optional(),
    fromLayers: z.array(z.enum(["stem", "branch"])).min(1).optional(),
    toLayers: z.array(z.enum(["stem", "branch"])).min(1).optional(),
  }),
  evaluate: (ctx, a) => {
    const fs = occurrences(ctx, a.fromPositions, a.fromLayers ?? ["stem", "branch"]).filter((o) => selMatches(a.from, o.tenGod));
    const ts = occurrences(ctx, a.toPositions, a.toLayers ?? ["stem", "branch"]).filter((o) => selMatches(a.to, o.tenGod));
    const idx = (p: BaziPos) => (NATAL_POSITIONS as readonly string[]).indexOf(p);
    const ev: string[] = [];
    for (const f of fs) for (const t of ts) {
      if (f.position === t.position && f.layer === t.layer) continue;
      const rel = a.act === "生" ? generates(f.element, t.element) : controls(f.element, t.element);
      if (!rel) continue;
      const geo =
        (a.via.includes("stems") && f.layer === "stem" && t.layer === "stem")
        || ((a.via.includes("pillar") || a.via.includes("adjacent")) && f.position === t.position)
        || (a.via.includes("adjacent") && f.layer === t.layer && idx(f.position) >= 0 && idx(t.position) >= 0 && Math.abs(idx(f.position) - idx(t.position)) === 1)
        || (a.via.includes("gap1") && f.layer === t.layer && idx(f.position) >= 0 && idx(t.position) >= 0 && Math.abs(idx(f.position) - idx(t.position)) === 2);
      if (geo) ev.push(`${occZh(f)} ${a.act} ${occZh(t)}`);
    }
    return { ok: ev.length > 0, evidenceZh: ev.length ? ev : [`未见${a.from.join("/")}${a.act}${a.to.join("/")}（${a.via.join("/")}）`] };
  },
});

const tomb = def({
  name: "tomb",
  descriptionZh: "墓库支（辰戌丑未）在指定位置，且为某十神 / 五行之墓库（五行墓：水辰 火戌 金丑 木未；土之墓库按盘上 earthTomb，缺省辰，与引擎一致）",
  argsZh: "positions?；branches?；ofTenGods?: 十神[]；ofElements?: 五行[]；stemTenGods?（同柱天干十神）；min?=1、max?",
  schema: z.strictObject({
    positions: positions.optional(),
    branches: z.array(z.enum(["辰", "戌", "丑", "未"])).min(1).optional(),
    ofTenGods: sels.optional(),
    ofElements: z.array(elementEnum).min(1).optional(),
    stemTenGods: sels.optional(),
    min: count.optional(),
    max: count.optional(),
  }),
  evaluate: (ctx, a) => {
    let known = 0;
    let unknown = 0;
    const ev: string[] = [];
    for (const p of availablePositions(ctx, a.positions)) {
      const d = pillarAt(ctx, p)!;
      if (!partOn(ctx, p, "branch") || !["辰", "戌", "丑", "未"].includes(d.branch)) continue;
      if (a.branches && !a.branches.includes(d.branch as "辰")) continue;
      if (a.stemTenGods && !selMatches(a.stemTenGods, stemGod(ctx, p))) continue;
      const parts: Tri[] = [];
      if (a.ofTenGods) parts.push(tombOfSels(ctx, d.branch, a.ofTenGods));
      if (a.ofElements) {
        const et = earthTombOf(ctx);
        parts.push(a.ofElements.some((e) => isTombOf(d.branch, e, et)));
      }
      const m = and(...parts);
      if (m === true) { known++; ev.push(`${POS_ZH[p]}支${d.branch}（${a.ofTenGods ? a.ofTenGods.join("/") + "库" : "墓库"}）`); }
      else if (m === "unknown") unknown++;
    }
    const ok = decideCount(known, unknown, a.min, a.max, "墓库归属未定");
    return { ok, evidenceZh: ev.length ? ev : [countZh("符合的墓库", known, a.min, a.max)] };
  },
});

const tombEntrant = def({
  name: "tombEntrant",
  descriptionZh: "天干入墓：某些天干（按五行墓；土按盘上 earthTomb，与引擎一致）入指定墓库支。只认天干入墓——地支入墓（子午卯酉、寅申巳亥）主体系未定，不判",
  argsZh: "tomb: {positions?, branches?, ofTenGods?}；entrant: {tenGods?, chars?, positions?}；min?=1（同一墓库中满足的入墓天干数）",
  schema: z.strictObject({
    tomb: z.strictObject({ positions: positions.optional(), branches: z.array(z.enum(["辰", "戌", "丑", "未"])).min(1).optional(), ofTenGods: sels.optional() }),
    entrant: z.strictObject({ tenGods: sels.optional(), chars: z.array(stemEnum).min(1).optional(), positions: positions.optional() }),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const lc = layerCtx(ctx);
    const tombs = lc ? lc.tombs : ctx.chart.natal.tombs;
    const tombPos = a.tomb.positions ?? NATAL;
    const entPos = a.entrant.positions ?? NATAL;
    const ev: string[] = [];
    let ok = false;
    for (const t of tombs) {
      const tp = t.position as BaziPos;
      if (!tombPos.includes(tp) || !pillarAt(ctx, tp)) continue;
      if (a.tomb.branches && !a.tomb.branches.includes(t.branch as "辰")) continue;
      if (a.tomb.ofTenGods && tombOfSels(ctx, t.branch, a.tomb.ofTenGods) !== true) continue;
      let known = 0;
      const names: string[] = [];
      for (const e of t.entrants) {
        if (e.kind !== "stem") continue;
        const ep = e.position as BaziPos;
        if (!entPos.includes(ep) || !pillarAt(ctx, ep)) continue;
        if (a.entrant.chars && !a.entrant.chars.includes(e.char as Stem)) continue;
        const g = stemGod(ctx, ep);
        if (a.entrant.tenGods && !selMatches(a.entrant.tenGods, g)) continue;
        known++;
        names.push(`${POS_ZH[ep]}干${e.char}（${g}）`);
      }
      if (countCheck(known, a.min, undefined)) { ok = true; ev.push(`${names.join("、")} 入 ${POS_ZH[tp]}支${t.branch}`); }
    }
    return { ok, evidenceZh: ev.length ? ev : ["未见所要求的入墓"] };
  },
});

const lu = def({
  name: "lu",
  descriptionZh: "日主之禄落在指定位置的地支。禄 = 与日主同五行的地支，羊刃也算在内，火土同宫（甲乙寅卯、丙丁戊己巳午、庚辛申酉、壬癸亥子；站长定案）；计算层 luMode = course 时为通行十干禄、原局无禄支时以刃作半个禄（软命中，证据里标「半禄」）",
  argsZh: "positions?（缺省原局）；min?=1、max?",
  schema: z.strictObject({ positions: positions.optional(), min: count.optional(), max: count.optional() }),
  evaluate: (ctx, a) => {
    const bs = dayLuBranches(ctx);
    const hits = availablePositions(ctx, a.positions).filter((p) => partOn(ctx, p, "branch") && bs.includes(pillarAt(ctx, p)!.branch));
    const ok = countCheck(hits.length, a.min, a.max);
    const hb = hits.map((p) => pillarAt(ctx, p)!.branch);
    return {
      ok,
      evidenceZh: hits.length
        ? hits.map((p) => `${POS_ZH[p]}支${pillarAt(ctx, p)!.branch}为日禄`).concat(halfLuNote(ctx, hb))
        : [countZh(`日禄${bs.join("/")}`, 0, a.min, a.max)],
    };
  },
});

const yangRen = def({
  name: "yangRen",
  descriptionZh: "日主之羊刃落在指定位置的地支（按盘上 yinRenMode：阳干甲卯 丙戊午 庚酉 壬子；阴干 backward 为乙寅 丁巳 己巳 辛申 癸亥；none 为阴干无刃）",
  argsZh: "positions?（缺省原局）；min?=1、max?",
  schema: z.strictObject({ positions: positions.optional(), min: count.optional(), max: count.optional() }),
  evaluate: (ctx, a) => {
    const b = yangRenBranch(ctx);
    if (!b) return { ok: countCheck(0, a.min, a.max), evidenceZh: ["阴干无刃（yinRenMode = none）"] };
    const hits = availablePositions(ctx, a.positions).filter((p) => partOn(ctx, p, "branch") && pillarAt(ctx, p)!.branch === b);
    const ok = countCheck(hits.length, a.min, a.max);
    return { ok, evidenceZh: hits.length ? hits.map((p) => `${POS_ZH[p]}支${b}为日主羊刃`) : [countZh(`羊刃${b}`, 0, a.min, a.max)] };
  },
});

const voidPred = def({
  name: "void",
  descriptionZh: "空亡（旬空）：1.11.0 起不作任何规则的依据（引擎内部照算，写了也不认）",
  argsZh: "basis: day | year；positions?（缺省原局，可含 luck / annual）；tenGods?（落空地支的本气十神）；chars?；min?=1",
  schema: z.strictObject({
    basis: z.enum(["day", "year"]),
    positions: positions.optional(),
    tenGods: sels.optional(),
    chars: z.array(branchEnum).min(1).optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    // 空亡不进断语（1.11.0 起）：不作规则依据，证据里也不出现落空的字
    if (!VOID_AS_RULE_BASIS) return { ok: false, evidenceZh: ["这一类不作依据"] };
    const lc = layerCtx(ctx);
    const v = (lc ? lc.void : ctx.chart.natal.void).find((x) => x.basis === a.basis)!;
    const wanted = a.positions ?? NATAL;
    const hits = v.hits.filter((h) => {
      const p = h.position as BaziPos;
      const d = pillarAt(ctx, p);
      if (!d || !wanted.includes(p)) return false;
      if (a.chars && !a.chars.includes(h.branch)) return false;
      return !a.tenGods || selMatches(a.tenGods, d.hiddenStems[0].tenGod);
    });
    const ok = countCheck(hits.length, a.min, undefined);
    return {
      ok,
      evidenceZh: [`${a.basis === "day" ? "日" : "年"}柱${v.xunHead}旬空${v.voidBranches.join("")}`, ...hits.map((h) => `${POS_ZH[h.position as BaziPos]}支${h.branch}落空亡`)],
    };
  },
});

const root = def({
  name: "root",
  descriptionZh: "天干根基（通根，取法按引擎设置，默认主体系资料根基表）：指定天干有根 / 无根，可限定根所在位置",
  argsZh: "stem: {positions?, chars?, tenGods?}；mode?: rooted（缺省）| rootless；branchPositions?（只认这些位置的根）；branches?（只认这些地支上的根）；samePillar?: true=只认坐下 / false=不认坐下",
  schema: z.strictObject({
    stem: z.strictObject({ positions: positions.optional(), chars: z.array(stemEnum).min(1).optional(), tenGods: sels.optional() }),
    mode: z.enum(["rooted", "rootless"]).optional(),
    branchPositions: positions.optional(),
    branches: z.array(branchEnum).min(1).optional(),
    samePillar: z.boolean().optional(),
  }),
  evaluate: (ctx, a) => {
    const lc = layerCtx(ctx);
    const roots = lc ? lc.roots : ctx.chart.natal.roots;
    if (roots === undefined) throw new BaziUndeterminedError("盘面缺天干根基字段（引擎版本过旧）");
    const sp = a.stem.positions ?? NATAL;
    const bp = a.branchPositions ?? NATAL;
    const ev: string[] = [];
    for (const s of roots) {
      const p = s.position as BaziPos;
      if (!sp.includes(p) || !pillarAt(ctx, p)) continue;
      if (a.stem.chars && !a.stem.chars.includes(s.stem)) continue;
      if (a.stem.tenGods && !selMatches(a.stem.tenGods, stemGod(ctx, p))) continue;
      const rs = s.roots.filter((r) => bp.includes(r.branchPosition as BaziPos) && pillarAt(ctx, r.branchPosition as BaziPos)
        && (!a.branches || a.branches.includes(r.branch))
        && (a.samePillar === undefined || r.samePillar === a.samePillar));
      const label = `${POS_ZH[p]}干${s.stem}（${stemGod(ctx, p)}）`;
      if ((a.mode ?? "rooted") === "rooted" && rs.length > 0) ev.push(`${label}根在${rs.map((r) => `${POS_ZH[r.branchPosition as BaziPos]}支${r.branch}`).join("、")}`);
      if (a.mode === "rootless" && rs.length === 0) ev.push(`${label}在所指位置无根`);
    }
    return { ok: ev.length > 0, evidenceZh: ev.length ? ev : ["未见符合的天干根基情形"] };
  },
});

const revealed = def({
  name: "revealed",
  descriptionZh: "透干：地支藏干透出于天干（取法按引擎设置，默认同一干）",
  argsZh: "branchPositions?；branchChars?；stemPositions?；tenGods?（透出之干的十神，日干为「日主」）；samePillar?；min?=1、max?",
  schema: z.strictObject({
    branchPositions: positions.optional(),
    branchChars: z.array(branchEnum).min(1).optional(),
    stemPositions: positions.optional(),
    tenGods: sels.optional(),
    samePillar: z.boolean().optional(),
    min: count.optional(),
    max: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const lc = layerCtx(ctx);
    const list = lc ? lc.revealed : ctx.chart.natal.revealed;
    if (list === undefined) throw new BaziUndeterminedError("盘面缺透干字段（引擎版本过旧）");
    const bp = a.branchPositions ?? NATAL;
    const sp = a.stemPositions ?? NATAL;
    const hits = list.filter((r) => {
      const b = r.branchPosition as BaziPos;
      const s = r.stemPosition as BaziPos;
      if (!bp.includes(b) || !sp.includes(s) || !pillarAt(ctx, b) || !pillarAt(ctx, s)) return false;
      if (a.branchChars && !a.branchChars.includes(r.branch)) return false;
      if (a.samePillar !== undefined && r.samePillar !== a.samePillar) return false;
      return !a.tenGods || selMatches(a.tenGods, stemGod(ctx, s));
    });
    const ok = countCheck(hits.length, a.min, a.max);
    const ev = hits.map((r) => `${POS_ZH[r.branchPosition as BaziPos]}支${r.branch}藏${r.hiddenStem}透于${POS_ZH[r.stemPosition as BaziPos]}干${r.stem}（${stemGod(ctx, r.stemPosition as BaziPos)}）`);
    return { ok, evidenceZh: ev.length ? ev : [countZh("透干", 0, a.min, a.max)] };
  },
});

const luckPhase = def({
  name: "luckPhase",
  descriptionZh: "当年的大运阶段：是否交运年、是否已起运（只用于逐年规则）",
  argsZh: "transitionYear?: boolean；started?: boolean（至少给一项）",
  schema: z.strictObject({ transitionYear: z.boolean().optional(), started: z.boolean().optional() })
    .refine((a) => a.transitionYear !== undefined || a.started !== undefined, "至少给 transitionYear / started 之一"),
  evaluate: (ctx, a) => {
    const y = ctx.year;
    if (!y) throw new BaziUndeterminedError("luckPhase 需要流年上下文");
    const isT = y.luckAfterTransition !== null;
    const period = ctx.month ?? y;
    if (!period.beforeFirstLuck && !period.luck && !period.luckAfterTransition)
      throw new BaziUndeterminedError("大运表未覆盖本段，不能确定是否已起运");
    const started = !period.beforeFirstLuck;
    const ok = (a.transitionYear === undefined || a.transitionYear === isT) && (a.started === undefined || a.started === started);
    return { ok, evidenceZh: [`${y.year} 年${isT ? "为交运年" : "非交运年"}，${started ? "已起运" : "未起运"}`] };
  },
});

// ---------------- 应期：原局字选择器 ----------------

/** 原局的一个字 */
export interface BaziNatalChar {
  position: (typeof NATAL_POSITIONS)[number];
  kind: "stem" | "branch";
  char: Stem | Branch;
  /** 天干按天干十神（日干为「日主」），地支按本气十神 */
  tenGod: TenGod | "日主";
  element: Element;
}

/** 原局八字 */
export function natalCharsOf(chart: BaziChart): BaziNatalChar[] {
  const out: BaziNatalChar[] = [];
  for (const p of NATAL_POSITIONS) {
    const d = chart.pillars[p];
    out.push({ position: p, kind: "stem", char: d.stem, tenGod: p === "day" ? "日主" : tenGodOf(chart.dayMaster.stem, d.stem), element: d.stemElement });
    out.push({ position: p, kind: "branch", char: d.branch, tenGod: tenGodOf(chart.dayMaster.stem, HIDDEN_STEMS[d.branch][0]), element: d.branchElement });
  }
  return out;
}

/** 原局字选择器的参数校验（与 types.ts 的 BaziCharSelector 同形） */
export const charSelectorSchema = z.strictObject({
  positions: z.array(natalPosEnum).min(1).optional(),
  kind: z.enum(["stem", "branch"]).optional(),
  chars: z.array(charEnum).min(1).optional(),
  tenGods: sels.optional(),
  role: z.enum(["yinYangLone", "dayLu"]).optional(),
});

/** 原局某位置某层的字是否被选择器选中（不看 role） */
function charRefMatches(chart: BaziChart, ref: { position: string; kind: "stem" | "branch"; char: string }, sel: BaziCharSelector | undefined): boolean {
  if (!sel) return true;
  if (!(NATAL_POSITIONS as readonly string[]).includes(ref.position)) return false;
  if (sel.positions && !sel.positions.includes(ref.position as "year")) return false;
  if (sel.kind && sel.kind !== ref.kind) return false;
  if (sel.chars && !sel.chars.includes(ref.char)) return false;
  if (sel.tenGods) {
    const g = ref.kind === "stem"
      ? (ref.position === "day" ? "日主" : tenGodOf(chart.dayMaster.stem, ref.char as Stem))
      : tenGodOf(chart.dayMaster.stem, HIDDEN_STEMS[ref.char as Branch][0]);
    if (!selMatches(sel.tenGods, g)) return false;
  }
  return true;
}

/**
 * 按选择器选出原局的字。role = yinYangLone 时只选独阴 / 独阳命局的孤字；
 * 实际阴阳判不了（有字阴阳未定且左右结论；戌月无金气等）时抛 BaziUndeterminedError；单独那个字落在月令的不论独阴独阳，选不出。
 */
export function selectNatalChars(chart: BaziChart, sel: BaziCharSelector | undefined, timing?: TimingOptions): BaziNatalChar[] {
  let list = natalCharsOf(chart).filter((c) => charRefMatches(chart, c, sel));
  if (sel?.role === "dayLu") {
    const lus = dayLuBranches({ chart, timing });
    list = list.filter((c) => c.kind === "branch" && lus.includes(c.char as Branch));
  }
  if (sel?.role === "yinYangLone") {
    const yy = analyzeYinYang(chart);
    if (yy.state === "unknown") throw new BaziUndeterminedError(`实际阴阳无法判定：${yy.notesZh.join("；")}`);
    const lone = yy.state === "lone" ? yy.lone : null;
    list = lone ? list.filter((c) => c.position === lone.position && c.kind === lone.kind) : [];
  }
  return list;
}

function natalCharZh(c: { position: string; kind: "stem" | "branch"; char: string }, god?: string): string {
  return `${POS_ZH[c.position as BaziPos] ?? c.position}${c.kind === "stem" ? "干" : "支"}${c.char}${god ? `（${god}）` : ""}`;
}

function externalLayers(ctx: BaziFactContext, by: readonly BaziExtPos[]): PositionedPillar[] {
  const out: PositionedPillar[] = [];
  for (const p of by) {
    if (p === "luck") {
      out.push(...luckLayersAt(ctx)); // 只放当令的一半（1.8.1 起）
      continue;
    }
    const d = pillarAt(ctx, p);
    if (d) out.push({ position: p, stem: d.stem, branch: d.branch });
  }
  return out;
}

function natalPillars(chart: BaziChart): PositionedPillar[] {
  return NATAL_POSITIONS.map((n) => ({ position: n, stem: chart.pillars[n].stem, branch: chart.pillars[n].branch }));
}

// ---------------- 实际阴阳（主体系） ----------------

/** 实际阴阳分析的结果 */
export interface YinYangAnalysis {
  /** 不计日主的七个字及其实际阴阳（null = 判不了） */
  chars: Array<{ position: (typeof NATAL_POSITIONS)[number]; kind: "stem" | "branch"; char: string; element: Element; side: "阴" | "阳" | null }>;
  yang: number;
  yin: number;
  /**
   * lone = 独阴 / 独阳（少数一方只剩一字）；pure = 全阴 / 全阳；other = 其余；
   * unknown = 判不了（有字阴阳不定且影响结论，或主体系的月令例外无法判定）
   */
  state: "lone" | "pure" | "other" | "unknown";
  /** lone：孤字所在的一方；pure：全盘所在的一方 */
  side: "阴" | "阳" | null;
  lone: { position: (typeof NATAL_POSITIONS)[number]; kind: "stem" | "branch"; char: string; element: Element } | null;
  notesZh: string[];
}

const YANG_BRANCH: readonly Branch[] = ["寅", "卯", "巳", "午", "未", "戌"];
/** 火土之支（辰丑为藏水的湿土，也是土） */
const FIRE_EARTH: readonly Branch[] = ["巳", "午", "未", "戌", "辰", "丑"];

/**
 * 实际阴阳（断事用，主体系口径）：
 * - 木火为阳，金水为阴；地支 未戌为阳、辰丑为阴（不论原局环境）；
 * - 戊己看坐支：坐水、坐金为阴，坐火、坐木为阳；坐土按该土支（辰丑阴、未戌阳）；
 * - 地支全是火土、水极弱时，戊己为阳（不看坐支）：原局只有一点水、地支全是火土把土焦灭了，戊土也为阳。
 *   「水极弱」按可算口径：地支全是火土且藏水的湿土（辰丑）至多一个，天干至多一个壬或癸（含日主）；
 *   水多（天干壬癸两个以上，或辰丑两个以上）而戊己又恰坐辰丑的，判不了（地支有亥子就不是全火土，戊己照坐支论）；
 * - 抛开日主，其余七字按字数分两方：一方只剩一字 = 独阴 / 独阳；一方无字 = 全阴 / 全阳；
 * - 主体系：生于辰月、戌月一般不论独阴独阳（月令兼含阴阳）；戌月满盘是火、一点金气都没有才算——「满盘是火」无量化，戌月无金时判不了；
 * - 主体系：月令自己就占 50%，单独那一个字落在月令时（如未月余皆水）基本平衡，不论独阴独阳（state = other）；
 *   「阴在月令就不是独阴独阳」为通则。
 */
export function analyzeYinYang(chart: BaziChart): YinYangAnalysis {
  const branches = NATAL_POSITIONS.map((p) => chart.pillars[p].branch);
  const fireEarth = branches.every((b) => FIRE_EARTH.includes(b));
  const waterStems = NATAL_POSITIONS.filter((p) => chart.pillars[p].stemElement === "水").length;
  const wetEarth = branches.filter((b) => b === "辰" || b === "丑").length;
  const waterFaint = fireEarth && waterStems <= 1 && wetEarth <= 1;
  const notesZh: string[] = [];
  const branchSide = (b: Branch): "阴" | "阳" => (YANG_BRANCH.includes(b) ? "阳" : "阴");
  const chars: YinYangAnalysis["chars"] = [];
  for (const p of NATAL_POSITIONS) {
    const d = chart.pillars[p];
    if (p !== "day") {
      let side: "阴" | "阳" | null;
      if (d.stemElement === "木" || d.stemElement === "火") side = "阳";
      else if (d.stemElement === "金" || d.stemElement === "水") side = "阴";
      else if (waterFaint) side = "阳";
      else if (fireEarth && (d.branch === "辰" || d.branch === "丑")) {
        side = null;
        notesZh.push(`${POS_ZH[p]}干${d.stem}坐${d.branch}，地支全是火土，但${waterStems > 1 ? "天干壬癸不止一个" : "辰丑不止一个"}，水多，戊己阴阳未定`);
      } else side = branchSide(d.branch);
      chars.push({ position: p, kind: "stem", char: d.stem, element: d.stemElement, side });
    }
    chars.push({ position: p, kind: "branch", char: d.branch, element: d.branchElement, side: branchSide(d.branch) });
  }
  const yang = chars.filter((c) => c.side === "阳").length;
  const yin = chars.filter((c) => c.side === "阴").length;
  const unk = chars.length - yang - yin;
  const classify = (ya: number, yi: number): "lone" | "pure" | "other" => (ya === 0 || yi === 0 ? "pure" : ya === 1 || yi === 1 ? "lone" : "other");
  const states = new Set<string>();
  for (let k = 0; k <= unk; k++) states.add(classify(yang + k, yin + unk - k));
  const base: YinYangAnalysis = { chars, yang, yin, state: "other", side: null, lone: null, notesZh };
  if (states.size > 1) return { ...base, state: "unknown" };
  let state = classify(yang, yin) as YinYangAnalysis["state"];
  if (unk > 0 && state !== "other") return { ...base, state: "unknown" };
  const monthBranch = chart.pillars.month.branch;
  if (state !== "other" && (monthBranch === "辰" || monthBranch === "戌")) {
    const hasMetal = NATAL_POSITIONS.some((p) => chart.pillars[p].stemElement === "金" || chart.pillars[p].hiddenStems.some((h) => h.element === "金"));
    if (monthBranch === "戌" && !hasMetal) {
      notesZh.push("戌月无金气：「满盘全是火」才算独阳（主体系），未量化");
      return { ...base, state: "unknown" };
    }
    notesZh.push(`生于${monthBranch}月，月令兼含阴阳，不论独阴独阳 / 全阴全阳（主体系）`);
    return { ...base, state: "other" };
  }
  let side: "阴" | "阳" | null = null;
  let lone: YinYangAnalysis["lone"] = null;
  if (state === "pure") side = yang === 0 ? "阴" : "阳";
  if (state === "lone") {
    side = yang === 1 ? "阳" : "阴";
    const c = chars.find((x) => x.side === side)!;
    lone = { position: c.position, kind: c.kind, char: c.char, element: c.element };
    if (c.position === "month" && c.kind === "branch") {
      notesZh.push(`单独一个${c.char}落在月令：月令自己就占一半，与其余各字基本平衡，不论独阴独阳（主体系）`);
      return { ...base, state: "other" };
    }
  }
  return { ...base, state, side, lone };
}

/** 字的五行白话：土按实际阴阳分燥土（阳）/ 湿土（阴），其余照五行 */
function yinYangElementZh(c: { element: Element; side: "阴" | "阳" | null }): string {
  return c.element === "土" ? (c.side === "阴" ? "湿土" : "燥土") : c.element;
}
const YY_ELEMENT_ORDER = ["木", "火", "燥土", "湿土", "金", "水"];

/**
 * 阴阳失衡的客户版白话：按五行说，不用「独阴 / 独阳 / 唯一的阴」这类说法（站长 2026-12-10）。
 * lone →「只有申一个金，其余六字都是木、火」；pure →「七个字都是金、水、湿土，没有木火」；其余（含判不了）→ null。
 * 不含「不计日主」，调用方按语境自己加。
 */
export function yinYangPlainZh(a: YinYangAnalysis): string | null {
  const list = (cs: YinYangAnalysis["chars"]) =>
    Array.from(new Set(cs.map(yinYangElementZh))).sort((x, y) => YY_ELEMENT_ORDER.indexOf(x) - YY_ELEMENT_ORDER.indexOf(y)).join("、");
  if (a.state === "pure" && a.side) return `七个字都是${list(a.chars)}，没有${a.side === "阳" ? "金水" : "木火"}`;
  if (a.state === "lone" && a.lone) {
    const lone = a.lone;
    const self = a.chars.find((c) => c.position === lone.position && c.kind === lone.kind)!;
    const rest = a.chars.filter((c) => c !== self);
    return `只有${lone.char}一个${yinYangElementZh(self)}，其余${rest.length === 6 ? "六" : rest.length}字都是${list(rest)}`;
  }
  return null;
}

const yinYang = def({
  name: "yinYang",
  descriptionZh: "实际阴阳（木火阳、金水阴、辰丑阴、未戌阳、戊己看坐支；不计日主的七字按字数）：独阴 / 独阳（孤字）或全阴 / 全阳；可限定孤字位置、孤字被岁运所生 / 所克",
  argsZh: "state: lone | pure；side?: 阴 | 阳（lone 为孤字一方，pure 为全盘一方）；loneAt?: 原局位置[]；loneGeneratedBy? / loneControlledBy?: (luck | annual | monthFlow)[]（这些岁运柱的干或支五行生 / 克孤字）；byLayers?: (stem | branch)[]（缺省两层）",
  schema: z.strictObject({
    state: z.enum(["lone", "pure"]),
    side: z.enum(["阴", "阳"]).optional(),
    loneAt: z.array(natalPosEnum).min(1).optional(),
    loneGeneratedBy: z.array(extPosEnum).min(1).optional(),
    loneControlledBy: z.array(extPosEnum).min(1).optional(),
    byLayers: z.array(z.enum(["stem", "branch"])).min(1).optional(),
  }).refine((a) => a.state === "lone" || (!a.loneAt && !a.loneGeneratedBy && !a.loneControlledBy), "loneAt / loneGeneratedBy / loneControlledBy 只用于 state = lone"),
  evaluate: (ctx, a) => {
    const yy = analyzeYinYang(ctx.chart);
    if (yy.state === "unknown") throw new BaziUndeterminedError(`实际阴阳无法判定：${yy.notesZh.join("；") || "有字阴阳未定"}`);
    const head = `不计日主七字：阳（木火、燥土）${yy.yang} 字，阴（金水、湿土）${yy.yin} 字${yy.notesZh.length ? `（${yy.notesZh.join("；")}）` : ""}`;
    if (yy.state !== a.state || (a.side && yy.side !== a.side)) return { ok: false, evidenceZh: [head] };
    const ev = [head];
    if (yy.state === "pure") return { ok: true, evidenceZh: [...ev, `不计日主，${yinYangPlainZh(yy)}`] };
    const lone = yy.lone!;
    ev.push(`阴阳偏到一边，${natalCharZh(lone)}：${yinYangPlainZh(yy)}`);
    if (a.loneAt && !a.loneAt.includes(lone.position)) return { ok: false, evidenceZh: ev };
    const layers = a.byLayers ?? ["stem", "branch"];
    const acting = (by: readonly BaziExtPos[] | undefined, rel: (x: Element, y: Element) => boolean, verb: string): boolean => {
      if (!by) return true;
      let hit = false;
      for (const p of by) {
        const d = pillarAt(ctx, p);
        if (!d) continue;
        if (layers.includes("stem") && partOn(ctx, p, "stem") && rel(d.stemElement, lone.element)) { hit = true; ev.push(`${POS_ZH[p]}干${d.stem}（${d.stemElement}）${verb}${lone.char}`); }
        if (layers.includes("branch") && partOn(ctx, p, "branch") && rel(d.branchElement, lone.element)) { hit = true; ev.push(`${POS_ZH[p]}支${d.branch}（${d.branchElement}）${verb}${lone.char}`); }
      }
      return hit;
    };
    const ok = acting(a.loneGeneratedBy, generates, "生") && acting(a.loneControlledBy, controls, "克");
    return { ok, evidenceZh: ev };
  },
});

// ---------------- 应期：到位 / 分运 / 待 / 解除 / 虚实 / 墓库 / 大限 / 成局 / 长生 ----------------

const ARRIVAL_KINDS = ["sameChar", "lu", "yuanshen", "halfLu", "hiddenReveal", "rootLand"] as const;
const ARRIVAL_ZH: Record<(typeof ARRIVAL_KINDS)[number], string> = {
  sameChar: "同字到位", lu: "禄到", yuanshen: "原身到位", halfLu: "半禄", hiddenReveal: "藏干透出", rootLand: "根落地",
};

const arrive = def({
  name: "arrive",
  descriptionZh: "岁运 / 流月到位：大运、流年、流月的干支对原局某字构成 同字 / 禄 / 原身 / 半禄 / 藏干透出 / 根落地（引擎 detectArrivals）",
  argsZh: "by: (luck | annual | monthFlow)[]（必给）；target?: 原局字选择器 {positions, kind, chars, tenGods, role}；kinds?: 到位类型[]（缺省全部；半禄须引擎选项 includeHalfLu）；hardOnly?（缺省 false）；min?=1",
  schema: z.strictObject({
    by: z.array(extPosEnum).min(1),
    target: charSelectorSchema.optional(),
    kinds: z.array(z.enum(ARRIVAL_KINDS)).min(1).optional(),
    hardOnly: z.boolean().optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const layers = externalLayers(ctx, a.by);
    if (!layers.length) return { ok: false, evidenceZh: [`无${a.by.map((p) => POS_ZH[p]).join("/")}`] };
    const targets = selectNatalChars(ctx.chart, a.target, ctx.timing);
    const hits = detectArrivals(ctx.chart, layers, ctx.timing).filter((x) =>
      (!a.kinds || a.kinds.includes(x.kind)) && (!a.hardOnly || x.grade === "hard")
      && targets.some((t) => t.position === x.target.position && t.kind === x.target.kind));
    const ev = hits.map((x) => `${POS_ZH[x.by.position as BaziPos]}${x.by.kind === "stem" ? "干" : "支"}${x.by.char} → ${natalCharZh(x.target, x.target.tenGod)}：${ARRIVAL_ZH[x.kind]}（${x.grade}）`);
    const ok = countCheck(hits.length, a.min, undefined);
    return { ok, evidenceZh: ev.length ? ev : ["未见所要求的到位"] };
  },
});

const luckHalf = def({
  name: "luckHalf",
  descriptionZh: "大运分运：当年（当月）当令的是运干、运支还是统看（引擎 luckHalfOf；默认分运：天干管前五年、地支管后五年，主体系，负责人确认）",
  argsZh: "half: (stem | branch | whole)[]；basis?: effective（缺省，当令）| positional（按位置的前后五年，不看统看条件）",
  schema: z.strictObject({ half: z.array(z.enum(["stem", "branch", "whole"])).min(1), basis: z.enum(["effective", "positional"]).optional() }),
  evaluate: (ctx, a) => {
    const at = ctx.month ? { ganzhiYear: ctx.month.ganzhiYear, monthNo: ctx.month.monthNo } : ctx.year ? { ganzhiYear: ctx.year.year } : null;
    if (!at) throw new BaziUndeterminedError("luckHalf 需要流年 / 流月上下文");
    const r = luckHalfOf(ctx.chart, at, ctx.timing);
    // 当令一半所属的运须与规则层当年 / 当月所行大运（交运年取新运）同一步，否则判不了
    const lc = ctx.month ?? ctx.year;
    const cur = lc ? currentLuck(lc) : null;
    if (r.luck && cur && cur.step !== r.luck.step && (a.basis ?? "effective") === "effective" && r.effective !== "whole") {
      throw new BaziUndeterminedError(`交运之年：当年覆盖较长的是大运${r.luck.ganzhi}，规则层所行大运为${cur.ganzhi}，当令一半判不了`);
    }
    if (r.status !== "ok" || !r.luck) return { ok: false, evidenceZh: [r.status === "beforeFirstLuck" ? "尚未起运" : "无大运"] };
    const v = (a.basis ?? "effective") === "positional" ? r.positionalHalf : r.effective;
    const zh = v === "stem" ? "运干当令" : v === "branch" ? "运支当令" : "统看";
    // 无交运时刻时按公历年近似：交运后第 5 年（前后半段切换年）判不了
    if (v !== "whole" && r.basis.time !== "transitionTime" && at.ganzhiYear - r.luck.startYear === 5) {
      throw new BaziUndeterminedError(`无交运时刻，${at.ganzhiYear} 年为大运${r.luck.ganzhi}前后半段切换之年，当令一半判不了`);
    }
    return { ok: v !== null && a.half.includes(v), evidenceZh: [`大运${r.luck.ganzhi}：${zh}（${r.basis.noteZh}）`] };
  },
});

/**
 * 空亡是否作规则依据（1.11.0 起为 false）：空亡不进断语——void 谓词不认，「待」状态里的空亡与「空逢填实 / 冲空」的解除都不计。
 * 引擎照旧计算（chart.natal.void、pending 里的 void），只作内部字段。
 */
export const VOID_AS_RULE_BASIS = false;

const PENDING_KINDS = ["combined", "clashed", "entombed", "void", "virtual", "jue"] as const;
const PENDING_ZH: Record<(typeof PENDING_KINDS)[number], string> = { combined: "被合住", clashed: "相冲", entombed: "入墓", void: "空亡", virtual: "虚透", jue: "临绝" };

function pendingList(chart: BaziChart): PendingState[] {
  const list = chart.natal.pending ?? detectPendingStates(chart);
  return VOID_AS_RULE_BASIS ? list : list.filter((p) => p.kind !== "void");
}

const pending = def({
  name: "pending",
  descriptionZh: "原局「待」状态：被合住（待冲）、相冲（待合）、入墓（待冲开）、虚透（待填实）、临绝（待生，十二长生取法有争议）；void 一类不作依据，写了也不认",
  argsZh: "kinds: (combined | clashed | entombed | void | virtual | jue)[]；target? / partner?: 原局字选择器；allowDisputed?（jue 须显式允许，否则判不了）；min?=1",
  schema: z.strictObject({
    kinds: z.array(z.enum(PENDING_KINDS)).min(1),
    target: charSelectorSchema.optional(),
    partner: charSelectorSchema.optional(),
    allowDisputed: z.boolean().optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const chart = ctx.chart;
    const tset = a.target?.role ? selectNatalChars(chart, a.target, ctx.timing) : null;
    const pset = a.partner?.role ? selectNatalChars(chart, a.partner, ctx.timing) : null;
    const inSel = (r: { position: string; kind: "stem" | "branch"; char: string }, sel: BaziCharSelector | undefined, set: BaziNatalChar[] | null) =>
      set ? set.some((c) => c.position === r.position && c.kind === r.kind) : charRefMatches(chart, r, sel);
    let known = 0;
    let unknown = 0;
    const ev: string[] = [];
    for (const p of pendingList(chart)) {
      if (!a.kinds.includes(p.kind)) continue;
      if (!inSel(p.target, a.target, tset)) continue;
      if (a.partner && (!p.partner || !inSel(p.partner, a.partner, pset))) continue;
      if (p.disputed && !a.allowDisputed) { unknown++; continue; }
      known++;
      ev.push(`${natalCharZh(p.target)}${PENDING_ZH[p.kind]}${p.partner ? `（${natalCharZh(p.partner)}）` : ""}`);
    }
    const ok = decideCount(known, unknown, a.min, undefined, "临绝依赖十二长生，主体系未讲（disputed）");
    return { ok, evidenceZh: ev.length ? ev : ["未见所要求的「待」状态"] };
  },
});

const RELEASE_RELATIONS = ["stemClash", "sixClash", "stemCombine", "sixCombine", "punishment", "selfPunishment", "fill", "lu", "realRoot", "generate", "support"] as const;

/** 某些岁运柱对原局「待」的解除（优先取上下文里已算好的） */
function releasesOf(ctx: BaziFactContext, by: readonly BaziExtPos[]): PendingRelease[] {
  const out: PendingRelease[] = [];
  for (const p of by) {
    let pre: PendingRelease[] | undefined;
    if (p === "monthFlow") pre = ctx.month?.pendingRelease;
    else if (!ctx.month) pre = ctx.year?.pendingRelease;
    if (pre) { for (const r of pre) if (r.by.position === p) out.push(r); continue; }
    const layer = externalLayers(ctx, [p]);
    if (layer.length) for (const r of detectPendingRelease(ctx.chart, layer)) out.push(r);
  }
  return VOID_AS_RULE_BASIS ? out : out.filter((r) => r.kind !== "void");
}

const pendingRelease = def({
  name: "pendingRelease",
  descriptionZh: "岁运 / 流月解除原局「待」状态：待冲逢冲、待合逢合、墓逢冲刑、虚逢填实、绝逢生（外部通行做法，待确认）；void 一类不作依据",
  argsZh: "by: (luck | annual | monthFlow)[]；kinds?: 待状态[]；relations?: 解除方式[]；target?: 原局字选择器（处于「待」的字）；hits?: target | partner；allowDisputed?；min?=1",
  schema: z.strictObject({
    by: z.array(extPosEnum).min(1),
    kinds: z.array(z.enum(PENDING_KINDS)).min(1).optional(),
    relations: z.array(z.enum(RELEASE_RELATIONS)).min(1).optional(),
    target: charSelectorSchema.optional(),
    hits: z.enum(["target", "partner"]).optional(),
    allowDisputed: z.boolean().optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const tset = a.target?.role ? selectNatalChars(ctx.chart, a.target, ctx.timing) : null;
    let known = 0;
    let unknown = 0;
    const ev: string[] = [];
    for (const r of releasesOf(ctx, a.by)) {
      if (a.kinds && !a.kinds.includes(r.kind)) continue;
      if (a.relations && !a.relations.includes(r.relation)) continue;
      if (a.hits && r.hits !== a.hits) continue;
      if (a.target && !(tset ? tset.some((c) => c.position === r.target.position && c.kind === r.target.kind) : charRefMatches(ctx.chart, r.target, a.target))) continue;
      if (r.disputed && !a.allowDisputed) { unknown++; continue; }
      known++;
      ev.push(`${POS_ZH[r.by.position as BaziPos]}${r.by.kind === "stem" ? "干" : "支"}${r.by.char} 解除 ${natalCharZh(r.target)}${PENDING_ZH[r.kind]}（${r.relation}${r.hits ? `，作用于${r.hits === "target" ? "本字" : "对方"}` : ""}）`);
    }
    const ok = decideCount(known, unknown, a.min, undefined, "临绝逢生依赖十二长生，主体系未讲（disputed）");
    return { ok, evidenceZh: ev.length ? ev : ["未见所要求的解除"] };
  },
});

/** 某些岁运柱对原局各库的「从库中出」判定（优先取上下文里已算好的；旧上下文没有该字段时现算） */
function fromTombOf(ctx: BaziFactContext, by: readonly BaziExtPos[]): FromTombHit[] {
  const out: FromTombHit[] = [];
  for (const p of by) {
    let pre: FromTombHit[] | undefined;
    if (p === "monthFlow") pre = ctx.month?.fromTomb;
    else if (!ctx.month) pre = ctx.year?.fromTomb;
    if (pre) { for (const h of pre) if (h.by.position === p) out.push(h); continue; }
    const layer = externalLayers(ctx, [p]);
    if (layer.length) for (const h of detectFromTomb(natalPillarsOf(ctx.chart), layer)) out.push(h);
  }
  return out;
}

const fromTomb = def({
  name: "fromTomb",
  descriptionZh: "从库中出（站长定案）：岁运 / 流月来的字与原局墓库所藏出处之干（辰癸、未乙、戌丁、丑辛）同五行——阴阳一致为必出（certain）；阴阳不同为有关系（related，降一档），原局已有与来字同五行同阴阳之字时按必出",
  argsZh: "by: (luck | annual | monthFlow)[]；levels?: (certain | related)[]（缺省两档都认）；tomb?: {positions?, branches?}（原局库）；kinds?: (stem | branch)[]（来字是干还是支）；min?=1",
  schema: z.strictObject({
    by: z.array(extPosEnum).min(1),
    levels: z.array(z.enum(["certain", "related"])).min(1).optional(),
    tomb: z.strictObject({
      positions: z.array(natalPosEnum).min(1).optional(),
      branches: z.array(z.enum(["辰", "戌", "丑", "未"])).min(1).optional(),
    }).optional(),
    kinds: z.array(z.enum(["stem", "branch"])).min(1).optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const ev: string[] = [];
    let n = 0;
    for (const h of fromTombOf(ctx, a.by)) {
      if (a.levels && !a.levels.includes(h.level)) continue;
      if (a.kinds && !a.kinds.includes(h.by.kind)) continue;
      if (a.tomb?.positions && !a.tomb.positions.includes(h.tomb.position as "year")) continue;
      if (a.tomb?.branches && !a.tomb.branches.includes(h.tomb.branch as "辰")) continue;
      n++;
      ev.push(`${POS_ZH[h.by.position as BaziPos]}${h.by.kind === "stem" ? "干" : "支"}${h.by.char} 对${POS_ZH[h.tomb.position as BaziPos]}支${h.tomb.branch}库：${h.level === "certain" ? "必出" : "有关系"}（${h.noteZh}）`);
    }
    const ok = countCheck(n, a.min, undefined);
    return { ok, evidenceZh: ev.length ? ev : ["未见所要求的从库中出"] };
  },
});

function fillsOf(ctx: BaziFactContext, by: readonly BaziExtPos[]): FillVirtualEvent[] {
  const out: FillVirtualEvent[] = [];
  for (const p of by) {
    let pre: FillVirtualEvent[] | undefined;
    if (p === "monthFlow") pre = ctx.month?.fillVirtual;
    else if (!ctx.month) pre = ctx.year?.fillVirtual;
    if (pre) { for (const f of pre) if (f.by.position === p) out.push(f); continue; }
    const layer = externalLayers(ctx, [p]);
    if (layer.length) for (const f of detectFillVirtual(natalPillarsOf(ctx.chart), layer, structureOptionsOf(ctx.chart).xushi)) out.push(f);
  }
  return out;
}

const fillVirtual = def({
  name: "fillVirtual",
  descriptionZh: "岁运 / 流月对原局虚实的作用：虚透之干得禄或得实根（填实）；实干唯一实根被冲（实转虚候选）",
  argsZh: "by: (luck | annual | monthFlow)[]；types?: (fill | rootClashCandidate)[]（缺省 fill）；stem?: {positions?, chars?, tenGods?}（原局天干）；via?: (lu | realRoot | sixClash)[]；min?=1",
  schema: z.strictObject({
    by: z.array(extPosEnum).min(1),
    types: z.array(z.enum(["fill", "rootClashCandidate"])).min(1).optional(),
    stem: z.strictObject({ positions: z.array(natalPosEnum).min(1).optional(), chars: z.array(stemEnum).min(1).optional(), tenGods: sels.optional() }).optional(),
    via: z.array(z.enum(["lu", "realRoot", "sixClash"])).min(1).optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const types = a.types ?? ["fill"];
    const hits = fillsOf(ctx, a.by).filter((f) => types.includes(f.type) && (!a.via || a.via.includes(f.via))
      && charRefMatches(ctx.chart, { position: f.stemPosition, kind: "stem", char: f.stem }, a.stem ? { ...a.stem, kind: "stem" } : { kind: "stem" }));
    const ev = hits.map((f) => `${POS_ZH[f.by.position as BaziPos]}支${f.by.char} ${f.type === "fill" ? "填实" : "冲其唯一实根"} ${POS_ZH[f.stemPosition as BaziPos]}干${f.stem}（${f.via}）`);
    return { ok: countCheck(hits.length, a.min, undefined), evidenceZh: ev.length ? ev : ["未见所要求的填实 / 实根被冲"] };
  },
});

const virtual = def({
  name: "virtual",
  descriptionZh: "原局天干虚实：实（有实根：禄、同五行本气、墓库藏干、根基表）/ 虚透（无实根；寅申巳亥中气为气根不计实）",
  argsZh: "status: virtual | real；stem?: {positions?, chars?, tenGods?}；qiRootOnly?（只有气根）；min?=1、max?",
  schema: z.strictObject({
    status: z.enum(["virtual", "real"]),
    stem: z.strictObject({ positions: z.array(natalPosEnum).min(1).optional(), chars: z.array(stemEnum).min(1).optional(), tenGods: sels.optional() }).optional(),
    qiRootOnly: z.boolean().optional(),
    min: count.optional(),
    max: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const list = ctx.chart.natal.virtualStems ?? detectVirtualStems(natalPillarsOf(ctx.chart), structureOptionsOf(ctx.chart).xushi);
    const hits = list.filter((v) => v.status === a.status && (a.qiRootOnly === undefined || v.qiRootOnly === a.qiRootOnly)
      && charRefMatches(ctx.chart, { position: v.position, kind: "stem", char: v.stem }, a.stem ? { ...a.stem, kind: "stem" } : { kind: "stem" }));
    const ev = hits.map((v) => `${POS_ZH[v.position as BaziPos]}干${v.stem}：${v.basis}`);
    const ok = countCheck(hits.length, a.min, a.max);
    return { ok, evidenceZh: ev.length ? ev : [countZh(a.status === "virtual" ? "虚透之干" : "实干", 0, a.min, a.max)] };
  },
});

/** clashCandidate 引擎已不再产生，只为兼容旧规则表保留在枚举里；用了它的规则在表校验时告警（见 baziRuleTableWarnings） */
export const TOMB_STATUSES = ["closed", "opened", "stirred", "idle", "clashCandidate"] as const;
const TOMB_KINDS = ["mu", "ku"] as const;
const TOMB_KIND_ZH: Record<(typeof TOMB_KINDS)[number], string> = { mu: "墓", ku: "库" };
const CLOSE_WEIGHTS = ["heavy", "light", "negligible"] as const;
const TOMB_STATUS_ZH: Record<(typeof TOMB_STATUSES)[number], string> = { closed: "闭", opened: "开", stirred: "引动", idle: "无事", clashCandidate: "冲墓待定" };
const TIME_LAYERS = ["natal", "luck", "annual", "monthFlow"] as const;

function tombSnapshots(ctx: BaziFactContext): TombLayerSnapshot[] {
  const lc = layerCtx(ctx);
  if (lc?.tombStates) return lc.tombStates;
  const chart = ctx.chart;
  const natal = chart.natal.tombStates ?? tombStatesOf(natalPillarsOf(chart), { ...structureOptionsOf(chart).tomb, dayMaster: chart.dayMaster.stem });
  return [{ layer: "natal", tombs: natal }];
}

const tombState = def({
  name: "tombState",
  descriptionZh: "墓库状态机：某库在某一时间层（原局 / 加大运 / 加流年 / 加流月）的墓 / 库之分、状态（闭 / 开 / 引动 / 无事；冲墓待定引擎已不再产生）、所藏十神、收了谁、由谁造成、闭库轻重、开库是否待比力量、是否较原局变化（开库 = 冲刑，闭库 = 六合，负责人确认）",
  argsZh: "states: 状态[]；layer?: natal | luck | annual | monthFlow（缺省当前上下文最深一层）；kinds?: (mu | ku)[]（墓 / 库）；tomb?: {positions?, branches?: 辰戌丑未[], hiddenTenGods?: 十神[]（库中所藏之干的十神含其一）}；entrant?: {positions?, kind?, chars?, tenGods?}（收了谁，只认起作用的入墓）；causedBy?: 位置[]（造成该状态的关系有这些位置参与）；closeWeights?: (heavy | light | negligible)[]（有起作用的六合、其闭库轻重为其一）；strengthPending?: boolean（造成本状态的开库刑冲是否待比力量）；changedFrom?: natal | previous（状态较原局 / 上一层不同）；min?=1",
  schema: z.strictObject({
    states: z.array(z.enum(TOMB_STATUSES)).min(1),
    layer: z.enum(TIME_LAYERS).optional(),
    kinds: z.array(z.enum(TOMB_KINDS)).min(1).optional(),
    closeWeights: z.array(z.enum(CLOSE_WEIGHTS)).min(1).optional(),
    strengthPending: z.boolean().optional(),
    tomb: z.strictObject({
      positions: positions.optional(),
      branches: z.array(z.enum(["辰", "戌", "丑", "未"])).min(1).optional(),
      hiddenTenGods: sels.optional(),
    }).optional(),
    entrant: z.strictObject({ positions: positions.optional(), kind: z.enum(["stem", "branch"]).optional(), chars: z.array(charEnum).min(1).optional(), tenGods: sels.optional() }).optional(),
    causedBy: positions.optional(),
    changedFrom: z.enum(["natal", "previous"]).optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const snaps = tombSnapshots(ctx);
    const li = a.layer ? snaps.findIndex((s) => s.layer === a.layer) : snaps.length - 1;
    if (li < 0) return { ok: false, evidenceZh: [`无${a.layer}层`] };
    const snap = snaps[li];
    const dm = ctx.chart.dayMaster.stem;
    const cmp = a.changedFrom === "natal" ? snaps[0] : a.changedFrom === "previous" ? snaps[Math.max(0, li - 1)] : null;
    const godOf = (pos: string, kind: "stem" | "branch", ch: string): TenGod | "日主" =>
      kind === "stem" ? (pos === "day" ? "日主" : tenGodOf(dm, ch as Stem)) : tenGodOf(dm, HIDDEN_STEMS[ch as Branch][0]);
    const ev: string[] = [];
    let n = 0;
    for (const t of snap.tombs) {
      if (!a.states.includes(t.state)) continue;
      if (a.kinds) {
        if (t.kind === undefined) throw new BaziUndeterminedError("盘面缺墓 / 库之分字段（引擎版本过旧）");
        if (!a.kinds.includes(t.kind)) continue;
      }
      if (a.tomb?.positions && !a.tomb.positions.includes(t.position as BaziPos)) continue;
      if (a.tomb?.branches && !a.tomb.branches.includes(t.branch as "辰")) continue;
      if (a.tomb?.hiddenTenGods && !t.hiddenStems.some((h) => h.tenGod && selMatches(a.tomb!.hiddenTenGods, h.tenGod))) continue;
      const ents = t.entrants.filter((e) => e.effective
        && (!a.entrant?.positions || a.entrant.positions.includes(e.position as BaziPos))
        && (!a.entrant?.kind || a.entrant.kind === e.kind)
        && (!a.entrant?.chars || a.entrant.chars.includes(e.char as Stem))
        && (!a.entrant?.tenGods || selMatches(a.entrant.tenGods, godOf(e.position, e.kind, e.char))));
      if (a.entrant && !ents.length) continue;
      const wantEffect = t.state === "opened" ? "open" : t.state === "closed" ? "close" : t.state === "stirred" ? "stir" : t.state === "clashCandidate" ? "candidate" : null;
      const causes = t.causes.filter((c) => c.effective && c.effect === wantEffect);
      if (a.causedBy && !causes.some((c) => c.by.some((m) => a.causedBy!.includes(m.position as BaziPos)))) continue;
      if (a.closeWeights && !t.causes.some((c) => c.effective && c.relation === "sixCombine" && c.closeWeight !== undefined && a.closeWeights!.includes(c.closeWeight))) continue;
      if (a.strengthPending !== undefined && causes.some((c) => c.strengthPending === true) !== a.strengthPending) continue;
      if (cmp) {
        const prev: TombState | undefined = cmp.tombs.find((x) => x.position === t.position && x.branch === t.branch);
        if ((prev?.state ?? "idle") === t.state) continue;
      }
      n++;
      const posZh = (q: string) => POS_ZH[q as BaziPos] ?? q;
      const causeZh = causes.map((c) => c.by.map((m) => posZh(m.position) + m.char).join("") + c.relation).join("、");
      const entZh = ents.map((e) => posZh(e.position) + e.char).join("、");
      const hidZh = t.hiddenStems.map((h) => h.stem + (h.tenGod ? `（${h.tenGod}）` : "")).join("");
      ev.push(`${posZh(t.position)}支${t.branch}${t.kind ? `（${TOMB_KIND_ZH[t.kind]}）` : "库"}（${snap.layer}层）：${TOMB_STATUS_ZH[t.state]}`
        + (causeZh ? `，由${causeZh}` : "") + (entZh ? `；收${entZh}` : "") + `；藏${hidZh}`);
    }
    return { ok: countCheck(n, a.min, undefined), evidenceZh: ev.length ? ev : ["未见所要求的墓库状态"] };
  },
});

const daxian = def({
  name: "daxian",
  descriptionZh: "四柱大限：当年虚岁落在哪一柱的年龄段（年龄段表可配置，外部说法待确认）",
  argsZh: "pillars: 原局位置[]；requireTablesAgree?（缺省 true：两张内置表落点不一致、或落在分界岁而两段归属不同时判不了）",
  schema: z.strictObject({ pillars: z.array(natalPosEnum).min(1), requireTablesAgree: z.boolean().optional() }),
  evaluate: (ctx, a) => {
    const year = ctx.month?.ganzhiYear ?? ctx.year?.year;
    if (year === undefined) throw new BaziUndeterminedError("daxian 需要流年上下文");
    // 只有「早于出生年」按不成立；其余错误照常抛出（由匹配器记进 unevaluable），不吞掉——否则放在 not 里会被翻成成立
    const by = birthYearOf(ctx.chart);
    if (by !== null && year - by + 1 < 1) return { ok: false, evidenceZh: [`${year} 年早于出生年`] };
    const r = daxianOf(ctx.chart, { year }, ctx.timing);
    if (!r) throw new BaziUndeterminedError("出生年未知，大限判不了");
    const inSet = (p: string | null) => p !== null && (a.pillars as readonly string[]).includes(p);
    const ok = inSet(r.pillar);
    if (r.overlapWith && inSet(r.overlapWith) !== ok) throw new BaziUndeterminedError(`虚岁 ${r.ageNominal} 落在大限分界岁（${r.pillar} / ${r.overlapWith}）`);
    if ((a.requireTablesAgree ?? true) && r.alternatives.some((x) => inSet(x.pillar) !== ok)) {
      throw new BaziUndeterminedError(`虚岁 ${r.ageNominal}：各大限表落点不一致（${r.basis.noteZh}）`);
    }
    return { ok, evidenceZh: [`虚岁 ${r.ageNominal} 行${POS_ZH[r.pillar]}柱大限（${r.table} 表）`] };
  },
});

/** 出生公历年（与引擎 daxianOf 同口径：input.gregorian，或四柱反推选定的出生年）；未知为 null */
function birthYearOf(chart: BaziChart): number | null {
  const g = (chart.input as { gregorian?: { year: number } | null }).gregorian;
  if (g && Number.isInteger(g.year)) return g.year;
  const bi = (chart as { birthInference?: { chosen: { date: { year: number } } | null } }).birthInference;
  return bi?.chosen?.date.year ?? null;
}

const formationAcrossLayers = def({
  name: "formationAcrossLayers",
  descriptionZh: "跨时间层成局：原局 + 大运 + 流年（+ 流月）补齐三合 / 三刑（只记成局，不判化）；三会不作依据（报告也不列），写了也不认",
  argsZh: "types?: (tripleCombine | directionalCombine | triplePunishment)[]；elements?；includesChars?: 地支[]；completedAt?: (luck | annual | monthFlow)[]（到哪一层才凑齐）；min?=1",
  schema: z.strictObject({
    types: z.array(z.enum(["tripleCombine", "directionalCombine", "triplePunishment"])).min(1).optional(),
    elements: z.array(elementEnum).min(1).optional(),
    includesChars: z.array(branchEnum).min(1).optional(),
    completedAt: z.array(extPosEnum).min(1).optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const layers = externalLayers(ctx, EXTERNAL_POSITIONS);
    if (!layers.length) return { ok: false, evidenceZh: ["无岁运层"] };
    // 三会只列示、不增力（站长 2026-12-06 取法裁定：三会不增力）：跨层补齐三会不作规则依据
    const hits = detectFormationsAcrossLayers(ctx.chart, layers, ctx.timing).filter((f) => f.type !== "directionalCombine" &&
      (!a.types || a.types.includes(f.type)) && (!a.elements || (f.element !== undefined && a.elements.includes(f.element)))
      && (!a.includesChars || a.includesChars.some((c) => f.chars.includes(c)))
      && (!a.completedAt || a.completedAt.includes(f.completedAt as BaziExtPos)));
    const ev = hits.map((f) => `${f.chars.join("")}${f.name}${f.element ? `（${f.element}）` : ""}：原局有${f.natalChars.join("") || "—"}，${f.supplied.map((s) => `${s.char}由${s.by.map((b) => POS_ZH[b as BaziPos] ?? b).join("/")}补`).join("、")}，至${POS_ZH[f.completedAt as BaziPos] ?? f.completedAt}凑齐`);
    return { ok: countCheck(hits.length, a.min, undefined), evidenceZh: ev.length ? ev : ["未见跨层成局"] };
  },
});

const changsheng = def({
  name: "changsheng",
  descriptionZh: "十二长生（disputed：主体系未给取法）：日主在各支（星运）或各柱天干在本支（自坐）的阶段。默认判不了，规则须显式 allowDisputed",
  argsZh: "subject: starLuck | selfSeat；stages: 长生阶段[]；positions?（缺省原局）；allowDisputed?（缺省 false = 判不了）；min?=1",
  schema: z.strictObject({
    subject: z.enum(["starLuck", "selfSeat"]),
    stages: z.array(z.enum(CHANGSHENG_STAGES)).min(1),
    positions: positions.optional(),
    allowDisputed: z.boolean().optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    if (!a.allowDisputed) throw new BaziUndeterminedError("十二长生取法主体系未讲（disputed），规则未显式允许");
    const opts = structureOptionsOf(ctx.chart).changsheng;
    const ev: string[] = [];
    for (const p of availablePositions(ctx, a.positions)) {
      const d = pillarAt(ctx, p)!;
      const stem = a.subject === "starLuck" ? ctx.chart.dayMaster.stem : d.stem;
      const st = changshengStage(stem, d.branch, opts);
      if (a.stages.includes(st)) ev.push(`${stem}在${POS_ZH[p]}支${d.branch}为${st}`);
    }
    return { ok: countCheck(ev.length, a.min, undefined), evidenceZh: ev.length ? ev : ["未见所要求的长生阶段"] };
  },
});

// ---------------- 应期信号（1.5.0） ----------------

const SIGNAL_IDS = ["tombOpen", "clashDay", "clashMonth", "pairPunish", "fanyin", "luckTransition"] as const satisfies readonly TimingSignalId[];
const SIGNAL_FLOW = ["annual", "monthFlow"] as const;

/** 某岁运层的信号（不含交运）：annual 层用当年（逐月时取当月所属年）的流年；monthFlow 层须有流月上下文 */
function flowSignalsAt(ctx: BaziFactContext, layer: "annual" | "monthFlow", fanyinStemMode?: "clash" | "control", openRequiresForce?: TombOpenForceMode): TimingSignal[] {
  const lc = ctx.month ?? ctx.year;
  if (!lc) throw new BaziUndeterminedError("应期信号需要流年上下文");
  if (layer === "monthFlow" && !ctx.month) throw new BaziUndeterminedError("流月信号需要流月上下文");
  return detectTimingSignals({
    natal: natalPillarsOf(ctx.chart),
    luck: luckLayersAt(ctx),
    annual: { position: "annual", stem: lc.annual.stem, branch: lc.annual.branch },
    monthFlow: layer === "monthFlow" ? { position: "monthFlow", stem: ctx.month!.monthFlow.stem, branch: ctx.month!.monthFlow.branch } : null,
    dayMaster: ctx.chart.dayMaster.stem,
    tomb: structureOptionsOf(ctx.chart).tomb,
  }, { fanyinStemMode, openRequiresForce });
}

const timingSignal = def({
  name: "timingSignal",
  descriptionZh: "应期信号（外部来源，待确认）：流年 / 流月冲刑开原局墓库（tombOpen）、冲日支（clashDay）、冲月支（clashMonth）、盲派两两刑（pairPunish，丑戌 未戌）、反吟（fanyin，天冲地冲）、交运前后（luckTransition：交运前一年〔下一步运将到〕、当年、次年）。大运整十年到位不算信号（只作阶段门）",
  argsZh: "ids: 信号[]；layer?: annual | monthFlow（缺省：逐月判定为 monthFlow，否则 annual；交运只看年）；targetPositions?: 原局位置[]（被作用的柱）；targetTenGods?: 十神[]（被作用之支本气十神 / 被开之库所藏）；excludeDowngraded?（缺省 false：开库力量不占优也算）；fanyinStemMode?: clash | control（缺省 clash）；min?=1",
  schema: z.strictObject({
    ids: z.array(z.enum(SIGNAL_IDS)).min(1),
    layer: z.enum(SIGNAL_FLOW).optional(),
    targetPositions: z.array(natalPosEnum).min(1).optional(),
    targetTenGods: sels.optional(),
    excludeDowngraded: z.boolean().optional(),
    fanyinStemMode: z.enum(["clash", "control"]).optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const layer = a.layer ?? (ctx.month ? "monthFlow" : "annual");
    const dm = ctx.chart.dayMaster.stem;
    const ev: string[] = [];
    let n = 0;
    let unknown = 0;
    const flowIds = a.ids.filter((x) => x !== "luckTransition");
    if (flowIds.length) {
      for (const sg of flowSignalsAt(ctx, layer, a.fanyinStemMode)) {
        if ((flowIds as string[]).indexOf(sg.id) < 0) continue;
        if (a.excludeDowngraded && sg.downgraded) continue;
        if (a.targetPositions && !sg.targets.some((t) => a.targetPositions!.includes(t.position))) continue;
        if (a.targetTenGods) {
          const gods: TenGod[] = sg.tombOpening
            ? sg.tombOpening.contents.map((h) => h.tenGod)
            : sg.targets.map((t) => tenGodOf(dm, HIDDEN_STEMS[ctx.chart.pillars[t.position].branch][0]));
          if (!gods.some((g) => selMatches(a.targetTenGods, g))) continue;
        }
        n++;
        ev.push(sg.evidenceZh + (sg.downgraded ? "（降权）" : ""));
      }
    }
    if (a.ids.includes("luckTransition")) {
      const year = ctx.month?.ganzhiYear ?? ctx.year?.year;
      if (year === undefined) throw new BaziUndeterminedError("交运信号需要流年上下文");
      const w = luckTransitionWindow(ctx.chart, year);
      if (w.state === true) {
        const c = w.checks.find((x) => x.state === true)!;
        n++;
        ev.push(crossYearTransitionZh(ctx.chart, c, ctx.timing) ?? luckTransitionZh(c));
      } else if (w.state === "undetermined") unknown++;
    }
    const ok = decideCount(n, unknown, a.min, undefined, "交运年判不了：起运年可能差一年");
    return { ok, evidenceZh: ev.length ? ev : ["未见所要求的应期信号"] };
  },
});

const tombOpening = def({
  name: "tombOpening",
  descriptionZh: "岁运开原局墓库（开库 = 冲刑、字出来，主体系与负责人确认）及开库三条判定：力量（区间比较；家里的库不看力量，外面的库力量不够不开、比不出来降权，原局已成三合全局的库岁运冲刑开不了，站长 2026-12-04 定案）、方向（体库开用库为做功、用库开体库为破，主体系）、开库之字是否藏劫财且劫财按出处归家外",
  argsZh: "layer?: luck | annual | monthFlow（缺省：逐月为 monthFlow，否则 annual）；via?: (clash | punish | emerge)[]；transitions?: (muToKu | closedToOpen | reopen)[]；tomb?: {positions?, branches?, hiddenTenGods?}；force?: (pass | fail | undetermined)[]（只对冲刑；emerge 无力量比较、给了 force 即不选）；polarity?: (做功 | 破 | none)[]；robWealthOutside?: boolean（开库之字藏劫财且在家外；归属判不了时为判不了）；strict?（缺省 false：按位置定开不开；true = 旧 strict 口径）；min?=1",
  schema: z.strictObject({
    layer: z.enum(["luck", "annual", "monthFlow"]).optional(),
    via: z.array(z.enum(["clash", "punish", "emerge"])).min(1).optional(),
    transitions: z.array(z.enum(["muToKu", "closedToOpen", "reopen"])).min(1).optional(),
    tomb: z.strictObject({
      positions: z.array(natalPosEnum).min(1).optional(),
      branches: z.array(z.enum(["辰", "戌", "丑", "未"])).min(1).optional(),
      hiddenTenGods: sels.optional(),
    }).optional(),
    force: z.array(z.enum(["pass", "fail", "undetermined"])).min(1).optional(),
    polarity: z.array(z.enum(["做功", "破", "none"])).min(1).optional(),
    robWealthOutside: z.boolean().optional(),
    strict: z.boolean().optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const layer = a.layer ?? (ctx.month ? "monthFlow" : "annual");
    const sigs = flowSignalsAt(ctx, layer === "monthFlow" ? "monthFlow" : "annual", undefined, a.strict ? "strict" : undefined);
    // luck 层：在 annual 的快照里同样算了大运层的开库，但信号只给本层；luck 层另行取
    let openings = sigs.filter((x) => x.tombOpening).map((x) => x.tombOpening!);
    if (layer === "luck") {
      const lc = ctx.month ?? ctx.year;
      const layers = luckLayersAt(ctx);
      if (!lc || !layers.length) return { ok: false, evidenceZh: ["无大运"] };
      const all = natalPillarsOf(ctx.chart).concat(layers);
      const tombOpts = structureOptionsOf(ctx.chart).tomb;
      openings = detectTombOpenings(all, { ...tombOpts, dayMaster: ctx.chart.dayMaster.stem, openRequiresForce: a.strict ? "strict" : tombOpts.openRequiresForce })
        .filter((o) => o.layer === "luck" && o.counted);
    }
    const ev: string[] = [];
    let n = 0;
    let unknown = 0;
    for (const o of openings) {
      if (a.via && !a.via.includes(o.via)) continue;
      if (a.transitions && !a.transitions.includes(o.transition)) continue;
      if (a.tomb?.positions && !a.tomb.positions.includes(o.tomb.position)) continue;
      if (a.tomb?.branches && !a.tomb.branches.includes(o.tomb.branch as "辰")) continue;
      if (a.tomb?.hiddenTenGods && !o.contents.some((h) => selMatches(a.tomb!.hiddenTenGods, h.tenGod))) continue;
      if (a.force && (!o.force || !a.force.includes(o.force.result))) continue;
      if (a.polarity && !a.polarity.includes(o.direction?.polarity ?? "none")) continue;
      if (a.robWealthOutside !== undefined) {
        if (o.robWealth.outside === null) { unknown++; continue; }
        if (o.robWealth.outside !== a.robWealthOutside) continue;
      }
      n++;
      ev.push(o.evidenceZh);
    }
    const ok = decideCount(n, unknown, a.min, undefined, "开库之字所藏劫财的归属（家里 / 家外）判不了");
    return { ok, evidenceZh: ev.length ? ev : ["未见所要求的开库"] };
  },
});

const hiddenStemCombine = def({
  name: "hiddenStemCombine",
  descriptionZh: "暗桃花（站长 2026-12-04 定案，只供感情类规则）：原局地支的本气藏干与流年天干五合（如藏丙见流年辛），只取日主之禄所在地支或夫妻宫（日支）；不直接出应期信号",
  argsZh: "via?: (lu | spousePalace)[]（缺省两种都认：该支是禄或是夫妻宫）；sides?: (inside | outside)[]（家里 = 日、时支，外面 = 年、月支）；positions?: 原局位置[]；hiddenTenGods?: 十神[]（相合藏干的十神）；flowTenGods?: 十神[]（流年天干的十神）；layer?: annual | monthFlow（缺省 annual：看流年天干；monthFlow 须逐月）；min?=1",
  schema: z.strictObject({
    via: z.array(z.enum(["lu", "spousePalace"])).min(1).optional(),
    sides: z.array(z.enum(["inside", "outside"])).min(1).optional(),
    positions: z.array(natalPosEnum).min(1).optional(),
    hiddenTenGods: sels.optional(),
    flowTenGods: sels.optional(),
    layer: z.enum(["annual", "monthFlow"]).optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const lc = ctx.month ?? ctx.year;
    if (!lc) throw new BaziUndeterminedError("暗桃花需要流年上下文");
    const layer = a.layer ?? "annual";
    if (layer === "monthFlow" && !ctx.month) throw new BaziUndeterminedError("流月的暗桃花需要流月上下文");
    const fp = layer === "monthFlow" ? ctx.month!.monthFlow : lc.annual;
    const dm = ctx.chart.dayMaster.stem;
    const hits = detectHiddenStemCombines(natalPillarsOf(ctx.chart), { position: layer, stem: fp.stem, branch: fp.branch }, dayLuBranches(ctx)).filter((h) => {
      const via = a.via ?? ["lu", "spousePalace"];
      if (!((via.includes("lu") && h.isLu) || (via.includes("spousePalace") && h.isSpousePalace))) return false;
      if (a.sides && !a.sides.includes(h.side)) return false;
      if (a.positions && !a.positions.includes(h.branchPosition as (typeof NATAL_POSITIONS)[number])) return false;
      if (a.hiddenTenGods && !selMatches(a.hiddenTenGods, tenGodOf(dm, h.hiddenStem))) return false;
      if (a.flowTenGods && !selMatches(a.flowTenGods, tenGodOf(dm, h.flowStem))) return false;
      return true;
    });
    const label = layer === "monthFlow" ? "流月" : "流年";
    return {
      ok: countCheck(hits.length, a.min, undefined),
      evidenceZh: hits.length
        ? hits.map((h) => `${POS_ZH[h.branchPosition as BaziPos]}支${h.branch}本气藏干${h.hiddenStem}（${tenGodOf(dm, h.hiddenStem)}）合${label}干${h.flowStem}：暗桃花（${[h.isLu ? "禄" : "", h.isSpousePalace ? "夫妻宫" : ""].filter(Boolean).join("、")}；${h.side === "inside" ? "家里" : "外面"}）`)
        : ["未见暗桃花（禄或夫妻宫的本气藏干合流年天干）"],
    };
  },
});

const ziSiControl = def({
  name: "ziSiControl",
  descriptionZh: "子克巳（待定读法，站长 2026-12-04 定案）：原局子、巳不相邻时不作确定的暗合，看情况可能论子克巳；命中时证据标「待定」，不与子巳暗合同时当确定事实（相邻的子巳只按暗合论，不出本谓词）",
  argsZh: "ziPositions?: 子所在原局位置[]；siPositions?: 巳所在原局位置[]；includeGap2?（缺省 false：隔两柱原局不作用，不认）；min?=1",
  schema: z.strictObject({
    ziPositions: z.array(natalPosEnum).min(1).optional(),
    siPositions: z.array(natalPosEnum).min(1).optional(),
    includeGap2: z.boolean().optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const list = ctx.chart.natal.hiddenCombines;
    if (list === undefined) throw new BaziUndeterminedError("盘面缺暗合字段（引擎版本过旧）");
    const ev: string[] = [];
    for (const h of list) {
      const t = h.tentativeControl;
      if (!t) continue;
      if (!a.includeGap2 && distanceOf(h).distance === "gap2") continue;
      if (a.ziPositions && !a.ziPositions.includes(t.controller.position as (typeof NATAL_POSITIONS)[number])) continue;
      if (a.siPositions && !a.siPositions.includes(t.controlled.position as (typeof NATAL_POSITIONS)[number])) continue;
      ev.push(`${POS_ZH[t.controller.position as BaziPos]}支子、${POS_ZH[t.controlled.position as BaziPos]}支巳不相邻：可能论子克巳（待定）`);
    }
    return { ok: countCheck(ev.length, a.min, undefined), evidenceZh: ev.length ? ev : ["未见不相邻的子巳"] };
  },
});

const foodWealthArrival = def({
  name: "foodWealthArrival",
  descriptionZh: "岁运食伤来生财的判定（逐年）：流年、当令大运里的食伤逐字判——未被原局穿坏、未被印合住才算（counts）；合官杀也算且一格两用（dualUse）；与原局穿、冲、刑得轻的照算并提醒（counts，reason = hurtLight）；穿冲刑受伤重（harmed / clashed / punished）、被印合住（combinedBySeal）为 blocked；与原局六合或穿的条件待判的不下结论（undetermined）。三会、半会不作依据。原局无财不出判定",
  argsZh: "status: (counts | blocked | undetermined)[]；layers?: (luck | annual)[]；kinds?: (stem | branch)[]；reasons?: (clear | combinesOfficer | combinedBySeal | harmed | clashed | punished | hurtLight | harmPending | otherRelation)[]；dualUse?: boolean；min?=1",
  schema: z.strictObject({
    status: z.array(z.enum(["counts", "blocked", "undetermined"])).min(1),
    layers: z.array(z.enum(["luck", "annual"])).min(1).optional(),
    kinds: z.array(z.enum(["stem", "branch"])).min(1).optional(),
    reasons: z.array(z.enum(["clear", "combinesOfficer", "combinedBySeal", "harmed", "clashed", "punished", "hurtLight", "harmPending", "otherRelation"])).min(1).optional(),
    dualUse: z.boolean().optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    if (!ctx.year) throw new BaziUndeterminedError("食伤生财的判定需要流年上下文");
    const hits = foodWealthArrivals(ctx.chart, { annual: ctx.year.annual, luckLayers: luckLayersAt({ year: ctx.year }), relations: ctx.year.relations, hiddenCombines: ctx.year.hiddenCombines, monthAsLuck: ctx.year.monthAsLuck }).filter((x) =>
      a.status.includes(x.status) && (!a.layers || a.layers.includes(x.layer)) && (!a.kinds || a.kinds.includes(x.kind))
      && (!a.reasons || a.reasons.includes(x.reason)) && (a.dualUse === undefined || a.dualUse === x.dualUse));
    return { ok: countCheck(hits.length, a.min, undefined), evidenceZh: hits.length ? hits.map((x) => x.lineZh) : ["未见所要求的食伤到位"] };
  },
});

const stemCombineReadingPred = def({
  name: "stemCombineReading",
  descriptionZh: "岁运天干来合原局天干的读法（逐年；合不论化，只看原局被合的字与来的字的十神）：foodOfficer 原局官杀被食伤合（有得，不等于提拔）；foodSeal 原局的印被食伤合（好坏两面都写，不写印被合走）；sealFood 原局的食伤被印合（好的一面为主，两面都写）；wealthSeal 原局的印被财合（不利）；peerTaken 原局比劫被官杀合（不利）；sealWealth 原局的财被印合（合作求财）；peerWealth 原局的财被比劫合（别人来分）；peerOfficer 原局官杀被比劫合（得官的机会）；wealthSelf / officerSelf 财、官杀来合日主；officerFood 原局食伤被官杀合（以得为主）。其余组合不出",
  argsZh: "kinds: (foodOfficer | foodSeal | sealFood | wealthSeal | peerTaken | sealWealth | peerWealth | peerOfficer | wealthSelf | officerSelf | officerFood)[]；layers?: (luck | annual)[]（来的字在哪一层）；natalPositions?: 原局位置[]（被合的原局天干）；min?=1",
  schema: z.strictObject({
    kinds: z.array(z.enum(["foodOfficer", "foodSeal", "sealFood", "wealthSeal", "peerTaken", "sealWealth", "peerWealth", "peerOfficer", "wealthSelf", "officerSelf", "officerFood"])).min(1),
    layers: z.array(z.enum(["luck", "annual"])).min(1).optional(),
    natalPositions: z.array(natalPosEnum).min(1).optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    if (!ctx.year) throw new BaziUndeterminedError("岁运相合的读法需要流年上下文");
    const hits = yearStemCombineReadings(ctx.chart, ctx.year).filter((x) =>
      a.kinds.includes(x.kind) && (!a.layers || a.layers.includes(x.comer.position as "luck" | "annual")) && (!a.natalPositions || a.natalPositions.includes(x.natal.position)));
    return { ok: countCheck(hits.length, a.min, undefined), evidenceZh: hits.length ? hits.map((x) => x.lineZh) : ["未见所要求的岁运相合"] };
  },
});

/** 谓词登记表 */
export const BAZI_PREDICATES = {
  gender, dayMaster, pillar, tenGod, char, element,
  relation, hiddenCombine, selfCombine, pillarPair, tenGodActs,
  tomb, tombEntrant, lu, yangRen, void: voidPred, root, revealed, luckPhase,
  yinYang, arrive, luckHalf, pending, pendingRelease, fromTomb, fillVirtual, virtual, tombState, daxian, formationAcrossLayers, changsheng,
  timingSignal, tombOpening, hiddenStemCombine, ziSiControl,
  foodWealthArrival, stemCombineReading: stemCombineReadingPred,
} as const satisfies Record<string, BaziPredicateDef<z.ZodType>>;

/** 本身就逐年 / 逐月（不靠参数里的位置）的谓词 */
const TIME_BOUND_PREDICATES = ["luckPhase", "luckHalf", "daxian", "formationAcrossLayers", "timingSignal", "tombOpening", "hiddenStemCombine", "foodWealthArrival", "stemCombineReading"];

/** 只供感情类规则（topic 或 eventTopic 为 relationship）使用的谓词（站长 2026-12-04 定案：暗桃花） */
export const RELATIONSHIP_ONLY_PREDICATES: readonly string[] = ["hiddenStemCombine"];

export type BaziPredicateName = keyof typeof BAZI_PREDICATES;

/** 参数里是否引用了大运 / 流年（用于检查 natal 规则误用、逐年规则未涉及岁运） */
export function argsReferenceYear(pred: string, args: unknown): boolean {
  if (TIME_BOUND_PREDICATES.includes(pred)) return true;
  const walk = (v: unknown, key: string): boolean => {
    if (Array.isArray(v)) return v.some((x) => walk(x, key));
    if (v && typeof v === "object") return Object.entries(v).some(([k, x]) => walk(x, k));
    if (key === "external") return v === "any" || v === "luck" || v === "annual" || v === "monthFlow";
    return v === "luck" || v === "annual" || v === "monthFlow";
  };
  return walk(args, "");
}

/**
 * 参数里是否引用了流月。宽口径（缺省）：external any 也算（逐月判定时 any 含流月的关系），用于检查 month 规则是否逐月重复；
 * 严口径（strict）：只认明写 monthFlow，用于检查非 month 规则误用流月。formationAcrossLayers 在逐月时自带流月层，宽口径下算引用。
 */
export function argsReferenceMonth(pred: string, args: unknown, strict = false): boolean {
  const walk = (v: unknown, key: string): boolean => {
    if (Array.isArray(v)) return v.some((x) => walk(x, key));
    if (v && typeof v === "object") return Object.entries(v).some(([k, x]) => walk(x, k));
    if (key === "external") return (!strict && v === "any") || v === "monthFlow";
    return v === "monthFlow";
  };
  if ((pred === "formationAcrossLayers" || pred === "timingSignal" || pred === "tombOpening") && !strict) return true;
  return walk(args, "");
}
