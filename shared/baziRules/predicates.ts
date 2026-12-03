/**
 * 八字规则谓词登记表。
 *
 * 每个谓词：名字 + 参数校验（zod）+ 判定函数 `(ctx, args) => { ok, evidenceZh }`。
 * 判定只读 shared/bazi 的计算结果（BaziChart / YearContext），不含任何课程规则正文。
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
import { z } from "zod";
import {
  BRANCHES, BRANCH_ELEMENT, LU, STEMS, STEM_ELEMENT, controls, generates, tenGod as tenGodOf, tombBranchOf, yangRenOf,
  type BaziChart, type Branch, type Element, type PillarDetail, type RelationMember, type Stem, type TenGod, type YearContext,
} from "../bazi";
import type { BaziFactContext } from "./types";

// ---------------- 基础类型与参数 schema ----------------

export const NATAL_POSITIONS = ["year", "month", "day", "hour"] as const;
export const ALL_POSITIONS = ["year", "month", "day", "hour", "luck", "annual"] as const;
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

const POS_ZH: Record<BaziPos, string> = { year: "年", month: "月", day: "日", hour: "时", luck: "大运", annual: "流年" };

const posEnum = z.enum(ALL_POSITIONS);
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

const externalEnum = z.enum(["none", "any", "luck", "annual"]);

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

/** 当年所行大运（交运年取新运，与引擎的关系检测一致） */
export function currentLuck(y: YearContext) {
  return y.luckAfterTransition ?? y.luck;
}

function pillarAt(ctx: BaziFactContext, pos: BaziPos): PillarDetail | null {
  if (pos === "luck") return ctx.year ? currentLuck(ctx.year) : null;
  if (pos === "annual") return ctx.year ? ctx.year.annual : null;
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
  layer: BaziLayer;
  char: Stem | Branch;
  tenGod: TenGod | "日主";
  element: Element;
}

function occurrences(ctx: BaziFactContext, pos: readonly BaziPos[] | undefined, layersIn: readonly BaziLayer[] | undefined): Occ[] {
  const layers = new Set(layersIn ?? ["stem", "branch"]);
  if (layers.has("hidden")) layers.delete("branch");
  const out: Occ[] = [];
  for (const p of availablePositions(ctx, pos)) {
    const d = pillarAt(ctx, p)!;
    if (layers.has("stem")) out.push({ position: p, layer: "stem", char: d.stem, tenGod: stemGod(ctx, p), element: d.stemElement });
    if (layers.has("branch")) out.push({ position: p, layer: "branch", char: d.branch, tenGod: d.hiddenStems[0].tenGod, element: d.branchElement });
    if (layers.has("hidden")) for (const h of d.hiddenStems) out.push({ position: p, layer: "hidden", char: h.stem, tenGod: h.tenGod, element: h.element });
  }
  return out;
}

function occZh(o: Occ): string {
  const pos = POS_ZH[o.position];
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

/** 某支是否为某五行之墓库；土之墓库（辰 / 戌）课程未定，落在辰戌上返回 unknown */
function isTombOf(branch: Branch, el: Element): Tri {
  if (el === "土") return branch === "辰" || branch === "戌" ? "unknown" : false;
  return tombBranchOf(el) === branch;
}

function tombOfSels(ctx: BaziFactContext, branch: Branch, sel: readonly string[]): Tri {
  const els = Array.from(new Set(sel.map((s) => elementOfSel(ctx.chart.dayMaster.stem, s))));
  const rs = els.map((e) => isTombOf(branch, e));
  return rs.includes(true) ? true : rs.includes("unknown") ? "unknown" : false;
}

function yangRenBranch(ctx: BaziFactContext): Branch {
  const dm = ctx.chart.dayMaster.stem;
  if (ctx.chart.dayMaster.yinYang === "阴") throw new BaziUndeterminedError(`阴干（${dm}）羊刃取法未定（oq-09）`);
  return yangRenOf(dm, "forward")!;
}

function pillarMatches(ctx: BaziFactContext, pos: BaziPos, c: PillarConstraint | undefined): boolean {
  if (!c) return true;
  const d = pillarAt(ctx, pos);
  if (!d) return false;
  if (c.ganzhi && !c.ganzhi.includes(d.ganzhi)) return false;
  if (c.stems && !c.stems.includes(d.stem)) return false;
  if (c.branches && !c.branches.includes(d.branch)) return false;
  if (c.stemTenGods && !selMatches(c.stemTenGods, stemGod(ctx, pos))) return false;
  if (c.branchTenGods && !selMatches(c.branchTenGods, d.hiddenStems[0].tenGod)) return false;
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
  if (s.role === "dayLu") parts.push(d.branch === LU[ctx.chart.dayMaster.stem]);
  if (s.role === "yangRen") {
    if (ctx.chart.dayMaster.yinYang === "阴") parts.push("unknown");
    else parts.push(d.branch === yangRenBranch(ctx));
  }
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
}

function collectRelations(ctx: BaziFactContext, external: z.infer<typeof externalEnum> | undefined): AnyRel[] {
  const { chart, year } = ctx;
  const sets: Array<{ rels: BaziChart["natal"]["relations"]; fuyin: BaziChart["natal"]["fuyin"]; fanyin: BaziChart["natal"]["fanyin"] }> = [];
  if (external === undefined || external === "none") sets.push({ rels: chart.natal.relations, fuyin: chart.natal.fuyin, fanyin: chart.natal.fanyin });
  if (year && external !== "none") sets.push({ rels: year.relations, fuyin: year.fuyin, fanyin: year.fanyin });
  const out: AnyRel[] = [];
  const posOf = (m: RelationMember) => m.position as BaziPos;
  for (const s of sets) {
    for (const r of s.rels.stems) {
      const members = r.members.map((m) => [{ position: posOf(m), layer: "stem" as const, char: m.char }]);
      let dir: [number, number] | undefined;
      if (r.type === "stemControl") dir = r.controller === r.members[0].position ? [0, 1] : [1, 0];
      out.push({ type: r.type, name: r.name, element: r.element, members, dir });
    }
    for (const r of s.rels.branches) {
      const members = r.members.map((m) => [{ position: posOf(m), layer: "branch" as const, char: m.char }]);
      let dir: [number, number] | undefined;
      if (r.type === "punishment" && r.from !== undefined) dir = r.from === r.members[0].position ? [0, 1] : [1, 0];
      out.push({ type: r.type, name: r.name, subtype: r.subtype, element: r.element, members, dir });
    }
    if (s.fuyin === undefined || s.fanyin === undefined) continue;
    for (const r of [...s.fuyin, ...s.fanyin]) {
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
  if (external === "luck" || external === "annual") {
    return out.filter((r) => r.members.some((m) => m[0]?.position === external));
  }
  return out;
}

function relZh(ctx: BaziFactContext, r: AnyRel): string {
  const m = r.members.map((fs) => fs.map((f) => {
    const d = pillarAt(ctx, f.position)!;
    const g = f.layer === "stem" ? stemGod(ctx, f.position) : d.hiddenStems[0].tenGod;
    return `${POS_ZH[f.position]}${f.layer === "stem" ? "干" : "支"}${f.char}（${g}）`;
  }).join("")).join("、");
  return `${m}：${r.name}${r.subtype ? `（${r.subtype}）` : ""}`;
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
  if (a.branchHiddenAny && !d.hiddenStems.some((h) => selMatches(a.branchHiddenAny, h.tenGod))) return false;
  if (a.branchHiddenAll && !a.branchHiddenAll.every((s) => d.hiddenStems.some((h) => selMatches([s], h.tenGod)))) return false;
  const parts: Tri[] = [];
  if (a.branchRole === "dayLu") parts.push(d.branch === LU[ctx.chart.dayMaster.stem]);
  if (a.branchRole === "yangRen") parts.push(ctx.chart.dayMaster.yinYang === "阴" ? "unknown" : d.branch === yangRenBranch(ctx));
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
    let unknown = 0;
    const ev: string[] = [];
    for (const p of availablePositions(ctx, a.positions)) {
      const m = pillarSpecMatch(ctx, p, a);
      if (m === true) { known++; ev.push(pillarZh(ctx, p)); }
      else if (m === "unknown") unknown++;
    }
    const ok = decideCount(known, unknown, a.min, a.max, "柱条件中的墓库 / 羊刃归属未定");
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

function occPredicate(ctx: BaziFactContext, a: { positions?: BaziPos[]; layers?: BaziLayer[]; min?: number; max?: number }, keep: (o: Occ) => boolean, label: string): BaziPredicateResult {
  const hits = occurrences(ctx, a.positions, a.layers).filter(keep);
  const ok = countCheck(hits.length, a.min, a.max);
  const ev = hits.map(occZh);
  if (!ok || ev.length === 0) ev.push(countZh(label, hits.length, a.min, a.max));
  return { ok, evidenceZh: ev };
}

const tenGod = def({
  name: "tenGod",
  descriptionZh: "某十神（组）在指定位置 / 层出现的次数——有 / 无 / 两现 / 在某宫",
  argsZh: "tenGods: 十神[]；positions?（缺省原局）；layers?（缺省 stem+branch，hidden=含全部藏干）；min?、max?（缺省 min=1；只给 max 时 min=0；「无」写 max:0）",
  schema: occSchema("tenGods") as z.ZodType<{ tenGods: string[]; positions?: BaziPos[]; layers?: BaziLayer[]; min?: number; max?: number }>,
  evaluate: (ctx, a) => occPredicate(ctx, a, (o) => selMatches(a.tenGods, o.tenGod), `${a.tenGods.join("/")}`),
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
  descriptionZh: "某五行在指定位置 / 层出现的次数（天干按本干，地支按本气，hidden 按各藏干）",
  argsZh: "elements: 五行[]；positions?；layers?（缺省 stem+branch）；min?=1、max?",
  schema: occSchema("elements") as z.ZodType<{ elements: Element[]; positions?: BaziPos[]; layers?: BaziLayer[]; min?: number; max?: number }>,
  evaluate: (ctx, a) => occPredicate(ctx, a, (o) => a.elements.includes(o.element), `${a.elements.join("/")}`),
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
  /** none=只看原局内部；any=只看涉及大运或流年的；luck / annual=只看涉及该位置的；缺省=全部 */
  external: externalEnum.optional(),
  min: count.optional(),
}).refine((a) => !a.directed || a.types.every((t) => t === "stemControl" || t === "punishment"), "directed 只适用于 stemControl / punishment");

const relation = def({
  name: "relation",
  descriptionZh: "干支关系（五合 / 冲 / 克、六合 / 三合 / 半合 / 拱合 / 三会 / 半会、六冲、刑 / 三刑 / 自刑、害（穿）、破、伏吟、反吟）涉及哪些位置 / 十神 / 字",
  argsZh: "types: 关系类型[]；a? / b?: 成员约束 {positions, chars, tenGods, hiddenTenGods, role: dayLu|yangRen, tombOf, pillar}；directed?；pairs?: 字对[]；subtypes?；elements?；echoScopes?；external?: none|any|luck|annual；min?=1",
  schema: relationSchema,
  evaluate: (ctx, a) => {
    if (a.types.some((t) => t === "fuyin" || t === "fanyin")) needsEchoData(ctx);
    const rels = collectRelations(ctx, a.external).filter((r) =>
      a.types.includes(r.type)
      && (!a.subtypes || (r.subtype !== undefined && a.subtypes.includes(r.subtype)))
      && (!a.elements || (r.element !== undefined && a.elements.includes(r.element)))
      && (!a.echoScopes || (r.scope !== undefined && a.echoScopes.includes(r.scope))));
    let known = 0;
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
      if (best === true) { known++; ev.push(relZh(ctx, r)); }
      else if (best === "unknown") unknown++;
    }
    const ok = decideCount(known, unknown, a.min, undefined, "关系成员涉及的羊刃 / 墓库归属未定");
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
  descriptionZh: "暗合（两支藏干相合；取法按引擎设置，默认课件四组）涉及哪些位置 / 字 / 相合藏干的十神",
  argsZh: "a? / b?: {positions, chars, tenGods（相合藏干的十神）, role: dayLu|yangRen}；external?；min?=1",
  schema: z.strictObject({ a: hcSide.optional(), b: hcSide.optional(), external: externalEnum.optional(), min: count.optional() }),
  evaluate: (ctx, a) => {
    const { chart, year } = ctx;
    if (chart.natal.hiddenCombines === undefined || (year && year.hiddenCombines === undefined)) throw new BaziUndeterminedError("盘面缺暗合字段（引擎版本过旧）");
    let list = [
      ...(a.external === undefined || a.external === "none" ? chart.natal.hiddenCombines : []),
      ...(year && a.external !== "none" ? year.hiddenCombines : []),
    ];
    if (a.external === "luck" || a.external === "annual") list = list.filter((h) => h.members.some((m) => m.position === a.external));
    const dm = chart.dayMaster.stem;
    const side = (m: RelationMember, stem: Stem, s: z.infer<typeof hcSide> | undefined): Tri => {
      if (!s) return true;
      if (s.positions && !s.positions.includes(m.position as BaziPos)) return false;
      if (s.chars && !s.chars.includes(m.char as Branch)) return false;
      if (s.tenGods && !selMatches(s.tenGods, tenGodOf(dm, stem))) return false;
      if (s.role === "dayLu") return m.char === LU[dm];
      if (s.role === "yangRen") return chart.dayMaster.yinYang === "阴" ? "unknown" : m.char === yangRenBranch(ctx);
      return true;
    };
    let known = 0;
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
      if (best === true) {
        known++;
        const [m0, m1] = h.members;
        ev.push(`${POS_ZH[m0.position as BaziPos]}支${m0.char}、${POS_ZH[m1.position as BaziPos]}支${m1.char}：暗合（${h.stemPairs.map((p) => `${p.a.stem}${p.b.stem}`).join("、")}）`);
      } else if (best === "unknown") unknown++;
    }
    const ok = decideCount(known, unknown, a.min, undefined, "暗合成员的羊刃归属未定");
    return { ok, evidenceZh: ev.length ? ev : ["未见所要求的暗合"] };
  },
});

const selfCombine = def({
  name: "selfCombine",
  descriptionZh: "自合（一柱之内天干合本支藏干；取法按引擎设置，默认课件九柱）",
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
    const list = [...chart.natal.selfCombines, ...(year ? year.selfCombines : [])];
    const wanted = a.positions ?? NATAL;
    const hits = list.filter((s) => {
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
  argsZh: "a? / b?: 柱约束 {positions, ganzhi, stems, branches, stemTenGods, branchTenGods}；stemTypes?: 天干关系[]；branchTypes?: 地支关系[]（至少给一侧）",
  schema: z.strictObject({
    a: pillarSide.optional(),
    b: pillarSide.optional(),
    stemTypes: z.array(z.enum(STEM_RELATION_TYPES)).min(1).optional(),
    branchTypes: z.array(z.enum(BRANCH_RELATION_TYPES)).min(1).optional(),
  }).refine((a) => a.stemTypes || a.branchTypes, "stemTypes / branchTypes 至少给一项"),
  evaluate: (ctx, a) => {
    const rels = collectRelations(ctx, undefined);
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
  descriptionZh: "十神之间的生 / 克（按五行），并限定几何位置：天干之间、同柱上下、相邻（同柱或邻柱同层）",
  argsZh: "from: 十神[]；to: 十神[]；act: 生 | 克；via: (stems | pillar | adjacent)[]；fromPositions? / toPositions?（缺省原局）",
  schema: z.strictObject({
    from: sels,
    to: sels,
    act: z.enum(["生", "克"]),
    via: z.array(z.enum(["stems", "pillar", "adjacent"])).min(1),
    fromPositions: positions.optional(),
    toPositions: positions.optional(),
  }),
  evaluate: (ctx, a) => {
    const fs = occurrences(ctx, a.fromPositions, ["stem", "branch"]).filter((o) => selMatches(a.from, o.tenGod));
    const ts = occurrences(ctx, a.toPositions, ["stem", "branch"]).filter((o) => selMatches(a.to, o.tenGod));
    const idx = (p: BaziPos) => (NATAL_POSITIONS as readonly string[]).indexOf(p);
    const ev: string[] = [];
    for (const f of fs) for (const t of ts) {
      if (f.position === t.position && f.layer === t.layer) continue;
      const rel = a.act === "生" ? generates(f.element, t.element) : controls(f.element, t.element);
      if (!rel) continue;
      const geo =
        (a.via.includes("stems") && f.layer === "stem" && t.layer === "stem")
        || ((a.via.includes("pillar") || a.via.includes("adjacent")) && f.position === t.position)
        || (a.via.includes("adjacent") && f.layer === t.layer && idx(f.position) >= 0 && idx(t.position) >= 0 && Math.abs(idx(f.position) - idx(t.position)) === 1);
      if (geo) ev.push(`${occZh(f)} ${a.act} ${occZh(t)}`);
    }
    return { ok: ev.length > 0, evidenceZh: ev.length ? ev : [`未见${a.from.join("/")}${a.act}${a.to.join("/")}（${a.via.join("/")}）`] };
  },
});

const tomb = def({
  name: "tomb",
  descriptionZh: "墓库支（辰戌丑未）在指定位置，且为某十神 / 五行之墓库（五行墓：水辰 火戌 金丑 木未；土之墓库未定，落辰戌时无法判定）",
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
      if (!["辰", "戌", "丑", "未"].includes(d.branch)) continue;
      if (a.branches && !a.branches.includes(d.branch as "辰")) continue;
      if (a.stemTenGods && !selMatches(a.stemTenGods, stemGod(ctx, p))) continue;
      const parts: Tri[] = [];
      if (a.ofTenGods) parts.push(tombOfSels(ctx, d.branch, a.ofTenGods));
      if (a.ofElements) {
        const rs = a.ofElements.map((e) => isTombOf(d.branch, e));
        parts.push(rs.includes(true) ? true : rs.includes("unknown") ? "unknown" : false);
      }
      const m = and(...parts);
      if (m === true) { known++; ev.push(`${POS_ZH[p]}支${d.branch}（${a.ofTenGods ? a.ofTenGods.join("/") + "库" : "墓库"}）`); }
      else if (m === "unknown") unknown++;
    }
    const ok = decideCount(known, unknown, a.min, a.max, "土之墓库归属（辰 / 戌）未定");
    return { ok, evidenceZh: ev.length ? ev : [countZh("符合的墓库", known, a.min, a.max)] };
  },
});

const tombEntrant = def({
  name: "tombEntrant",
  descriptionZh: "天干入墓：某些天干（按五行墓）入指定墓库支。只认天干入墓——地支入墓（子午卯酉、寅申巳亥）课程未定（oq-06），不判",
  argsZh: "tomb: {positions?, branches?, ofTenGods?}；entrant: {tenGods?, chars?, positions?}；min?=1（同一墓库中满足的入墓天干数）",
  schema: z.strictObject({
    tomb: z.strictObject({ positions: positions.optional(), branches: z.array(z.enum(["辰", "戌", "丑", "未"])).min(1).optional(), ofTenGods: sels.optional() }),
    entrant: z.strictObject({ tenGods: sels.optional(), chars: z.array(stemEnum).min(1).optional(), positions: positions.optional() }),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const tombs = ctx.year ? ctx.year.tombs : ctx.chart.natal.tombs;
    const tombPos = a.tomb.positions ?? NATAL;
    const entPos = a.entrant.positions ?? NATAL;
    let anyUnknown = false;
    const ev: string[] = [];
    let ok = false;
    for (const t of tombs) {
      const tp = t.position as BaziPos;
      if (!tombPos.includes(tp) || !pillarAt(ctx, tp)) continue;
      if (a.tomb.branches && !a.tomb.branches.includes(t.branch as "辰")) continue;
      if (a.tomb.ofTenGods) {
        const m = tombOfSels(ctx, t.branch, a.tomb.ofTenGods);
        if (m === false) continue;
        if (m === "unknown") { anyUnknown = true; continue; }
      }
      let known = 0;
      let unk = 0;
      const names: string[] = [];
      for (const e of t.entrants) {
        if (e.kind !== "stem") continue;
        const ep = e.position as BaziPos;
        if (!entPos.includes(ep) || !pillarAt(ctx, ep)) continue;
        if (a.entrant.chars && !a.entrant.chars.includes(e.char as Stem)) continue;
        const g = stemGod(ctx, ep);
        if (a.entrant.tenGods && !selMatches(a.entrant.tenGods, g)) continue;
        if (e.element === "土") { unk++; continue; }
        known++;
        names.push(`${POS_ZH[ep]}干${e.char}（${g}）`);
      }
      try {
        if (decideCount(known, unk, a.min, undefined, "")) { ok = true; ev.push(`${names.join("、")} 入 ${POS_ZH[tp]}支${t.branch}`); }
      } catch { anyUnknown = true; }
    }
    if (!ok && anyUnknown) throw new BaziUndeterminedError("土之墓库归属（辰 / 戌）未定");
    return { ok, evidenceZh: ev.length ? ev : ["未见所要求的入墓"] };
  },
});

const lu = def({
  name: "lu",
  descriptionZh: "日主之禄（十干禄：甲寅 乙卯 丙戊巳 丁己午 庚申 辛酉 壬亥 癸子）落在指定位置的地支",
  argsZh: "positions?（缺省原局）；min?=1、max?",
  schema: z.strictObject({ positions: positions.optional(), min: count.optional(), max: count.optional() }),
  evaluate: (ctx, a) => {
    const b = LU[ctx.chart.dayMaster.stem];
    const hits = availablePositions(ctx, a.positions).filter((p) => pillarAt(ctx, p)!.branch === b);
    const ok = countCheck(hits.length, a.min, a.max);
    return { ok, evidenceZh: hits.length ? hits.map((p) => `${POS_ZH[p]}支${b}为日禄`) : [countZh(`日禄${b}`, 0, a.min, a.max)] };
  },
});

const yangRen = def({
  name: "yangRen",
  descriptionZh: "日主之羊刃落在指定位置的地支（只判阳干：甲卯 丙戊午 庚酉 壬子；阴干取法未定 oq-09，无法判定）",
  argsZh: "positions?（缺省原局）；min?=1、max?",
  schema: z.strictObject({ positions: positions.optional(), min: count.optional(), max: count.optional() }),
  evaluate: (ctx, a) => {
    const b = yangRenBranch(ctx);
    const hits = availablePositions(ctx, a.positions).filter((p) => pillarAt(ctx, p)!.branch === b);
    const ok = countCheck(hits.length, a.min, a.max);
    return { ok, evidenceZh: hits.length ? hits.map((p) => `${POS_ZH[p]}支${b}为日主羊刃`) : [countZh(`羊刃${b}`, 0, a.min, a.max)] };
  },
});

const voidPred = def({
  name: "void",
  descriptionZh: "空亡（旬空）：以日柱或年柱起旬，指定位置的地支落空",
  argsZh: "basis: day | year；positions?（缺省原局，可含 luck / annual）；tenGods?（落空地支的本气十神）；chars?；min?=1",
  schema: z.strictObject({
    basis: z.enum(["day", "year"]),
    positions: positions.optional(),
    tenGods: sels.optional(),
    chars: z.array(branchEnum).min(1).optional(),
    min: count.optional(),
  }),
  evaluate: (ctx, a) => {
    const v = (ctx.year ? ctx.year.void : ctx.chart.natal.void).find((x) => x.basis === a.basis)!;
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
  descriptionZh: "天干根基（通根，取法按引擎设置，默认课件根基表）：指定天干有根 / 无根，可限定根所在位置",
  argsZh: "stem: {positions?, chars?, tenGods?}；mode?: rooted（缺省）| rootless；branchPositions?（只认这些位置的根）；samePillar?: true=只认坐下 / false=不认坐下",
  schema: z.strictObject({
    stem: z.strictObject({ positions: positions.optional(), chars: z.array(stemEnum).min(1).optional(), tenGods: sels.optional() }),
    mode: z.enum(["rooted", "rootless"]).optional(),
    branchPositions: positions.optional(),
    samePillar: z.boolean().optional(),
  }),
  evaluate: (ctx, a) => {
    const roots = ctx.year ? ctx.year.roots : ctx.chart.natal.roots;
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
    const list = ctx.year ? ctx.year.revealed : ctx.chart.natal.revealed;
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
    const started = !y.beforeFirstLuck;
    const ok = (a.transitionYear === undefined || a.transitionYear === isT) && (a.started === undefined || a.started === started);
    return { ok, evidenceZh: [`${y.year} 年${isT ? "为交运年" : "非交运年"}，${started ? "已起运" : "未起运"}`] };
  },
});

/** 谓词登记表 */
export const BAZI_PREDICATES = {
  gender, dayMaster, pillar, tenGod, char, element,
  relation, hiddenCombine, selfCombine, pillarPair, tenGodActs,
  tomb, tombEntrant, lu, yangRen, void: voidPred, root, revealed, luckPhase,
} as const satisfies Record<string, BaziPredicateDef<z.ZodType>>;

export type BaziPredicateName = keyof typeof BAZI_PREDICATES;

/** 参数里是否引用了大运 / 流年（用于检查 natal 规则误用、逐年规则未涉及岁运） */
export function argsReferenceYear(pred: string, args: unknown): boolean {
  if (pred === "luckPhase") return true;
  const walk = (v: unknown, key: string): boolean => {
    if (Array.isArray(v)) return v.some((x) => walk(x, key));
    if (v && typeof v === "object") return Object.entries(v).some(([k, x]) => walk(x, k));
    if (key === "external") return v === "any" || v === "luck" || v === "annual";
    return v === "luck" || v === "annual";
  };
  return walk(args, "");
}
