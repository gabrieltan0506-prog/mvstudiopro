/**
 * 墓库状态机（1.2.0 起；1.4.0 起按主体系改为墓 / 库二分）：每个辰戌丑未在「原局 / 加大运 / 加流年 / 加流月」各层的
 * 墓库之分、状态、造成状态的字与关系、出来的字、库里收了谁、所藏十神。
 *
 * 只做确定性结构识别，不含断语，不调用模型。与 relations.detectTombs 并存（后者不变）。
 *
 * 取法依据：
 * - 四库与出处（主体系）：按五行归库——水出辰、木出未、火出戌、金出丑（寅归未、申归丑、亥归辰），不是三合库。
 * - 墓与库（主体系）：该五行的字一个都没有出来、也没有刑冲 → 墓（kind = mu）；
 *   有「出来的字」（同一快照内任一位置的同五行之干或支，拱出的也算）或被刑冲 → 库（kind = ku）。
 * - 开库（按主体系取法，负责人确认：开库即刑冲）：字从库中出来，或刑冲 → opened。
 *   刑冲对照：辰←戌；戌←辰、未、丑；未←丑、戌；丑←未、戌。主体系另说须力量大的库开力量小的库，
 *   刑冲照判 opened，cause 上标 strengthPending；力量比较在 timingSignals.detectTombOpenings（1.5.0 起）。
 * - 开库分位置（1.8.0 起缺省 openRequiresForce = byPosition，站长 2026-12-04 定案），只管岁运（大运 / 流年 / 流月）来的刑冲：
 *   · 家里（日支、时支）的墓库：刑冲即开，不看力量；
 *   · 外面（年支、月支）的墓库：冲刑一方力量不够（strength.compareForce 判被开方占优）就不开（cause.effect = none，
 *     blocked = forceFail），来开的若本身是库，标 reverseOpened（反被对方开）；力量比不出来的照开、降权（见 detectTombOpenings）；
 *   · 原局已成该库五行的三合全局（如原局申子辰俱全时的辰）：岁运来冲刑也开不了（blocked = tripleLocked，家里外面都一样）。
 *   原局内部的刑冲不受此影响（照旧刑冲即开）。旧口径 downgrade（不占优只降权）、strict（明显弱不计开）保留可选，此两档不在这里拦。
 * - 大运与流年（流月）之间不互相作用（1.8.0 起，站长 2026-12-04 定案；relations.DEFAULT_LUCK_ANNUAL_INTERACTION）：
 *   大运的库被流年 / 流月冲刑合、流年的库被大运冲刑合等，cause 照列但 effective = false；拱、三合引动、字出来不受影响。
 *   「合来开库」主体系没讲，不实现。没有自刑（主体系），辰辰不再论。
 * - 闭库（按主体系取法，负责人确认：六合一般作闭库）：六合（午未、子丑、辰酉、卯戌）只闭「墓」；
 *   已是库或有冲就闭不了（cause 记 none）。轻重：午未、子丑 heavy，辰酉 light，卯戌基本不论闭库（记 none；卯戌合不论化，卯弱时只给戌中之火添力，见 relations.combineEffect）。
 * - 合不能解冲（主体系）：冲与六合同时出现时按 opened。
 * - 作用距离（主体系）：刑冲、六合在原局隔两柱不作用；「出来的字」不论距离（主体系：原局任一位置）。
 * - 1.3.0 的「冲墓待定」（clashCandidate：冲到库里所收之字）与「冲即开库」的取法冲突，1.4.0 起不再产生；
 *   被冲之字本身同五行，按「字出来」已是库、已开。
 * 以下仍为外部通行做法，「待确认」，默认取保守档：
 * - 三合 / 半合 / 拱、天干冲 = 引动（stirred），不判开（主体系只列地支刑冲开库）；
 * - 谁入墓（entrants）：默认白名单（亥→辰、寅→未、巳→戌、申→丑），子午卯酉默认不入，
 *   「多而墓之」、丑未入辰默认关；天干入墓沿用现有实现（同五行之干见其库）。主体系没讲「旺论入库、衰论入墓」。
 */
import {
  HIDDEN_STEMS, BRANCH_ELEMENT, STEM_ELEMENT, hiddenStemRole, tenGod,
  type Branch, type Element, type HiddenStemRole, type Stem, type TenGod,
} from "./constants";
import {
  BRANCH_TRIPLE_COMBINES, branchActive, combineBreakerOf, combineResolvedInfo, stemActive, DEFAULT_ARCH_MODE, DEFAULT_LUCK_ANNUAL_INTERACTION, LUCK_ANNUAL_NOTE, STEM_CLASHES, archMiddleOf, detectBranchRelations,
  isDistanceEffective, isInactiveLuckMember, isLuckFlowPair, isNatalPosition, LUCK_HALF_NOTE, pillarDistance, relationDistance, tombBranchOf,
  type ArchMode, type EarthTombBranch, type LuckPart, type Position, type PositionedPillar, type RelationDistance, type RelationMember,
} from "./relations";
import { DEFAULT_FORCE_RATIO, compareForce, tombPartyForce } from "./strength";

/** 时间层 */
export type TimeLayer = "natal" | "luck" | "annual" | "monthFlow";
const LAYER_ORDER: TimeLayer[] = ["natal", "luck", "annual", "monthFlow"];

/** 位置所属时间层：luck / annual / monthFlow 各自成层，其余（年月日时及测试用的任意位置）归原局 */
export function layerOfPosition(p: Position): TimeLayer {
  if (p === "luck" || p === "annual" || p === "monthFlow") return p as TimeLayer;
  return "natal";
}

/** 入墓取法（待确认） */
export type TombEntryRule =
  /** 白名单（默认）：亥→辰、寅→未、巳→戌、申→丑；子午卯酉见 manyThreshold */
  | "whitelist"
  /** 五行见墓（与 detectTombs 相同）：本气五行墓于此支的地支皆入 */
  | "fiveElement";

export interface TombStateOptions {
  /** 土之墓库（同 BaziInput.earthTomb，默认 辰） */
  earthTomb?: EarthTombBranch;
  /** 入墓取法（默认 whitelist，待确认） */
  entryRule?: TombEntryRule;
  /** 「多而墓之」：子午卯酉所属五行的字（天干 + 地支本气）达到此数即入墓；null = 不论（默认，待确认） */
  manyThreshold?: number | null;
  /** 丑、未入辰（默认 false，待确认） */
  chouWeiIntoChen?: boolean;
  /** 天干入墓：同五行之干见其库（默认 true，沿用现有实现，待确认） */
  stemEntry?: boolean;
  /** 「合不闭」的例外（负责人确认：六合一般作闭库）。默认空；已是库、卯戌 两种不闭已内置（主体系） */
  sixCombineNotClosing?: ReadonlyArray<readonly [Branch, Branch]>;
  /** 天干冲（库所在柱之干，或入此库之干被冲）算开（默认 false = 只算引动，待确认） */
  stemClashOpens?: boolean;
  /** @deprecated 1.4.0 起不再生效：主体系没有自刑，辰辰不论。保留字段只为兼容旧盘的 input.structure */
  selfPunishment?: "stir" | "open";
  /** @deprecated 1.4.0 起不再生效：「冲墓待定」已按负责人确认取消。保留字段只为兼容旧盘的 input.structure */
  entrantClash?: boolean;
  /** 拱出之字算「出来」时，拱的位置条件（1.8.0 起默认 anyTwo，见 relations.ArchMode；站长 2026-12-04 定案） */
  archMode?: ArchMode;
  /**
   * 岁运刑冲开原局墓库要不要看力量（1.8.0 起默认 byPosition，站长 2026-12-04 定案）：
   * - byPosition：家里（日、时支）刑冲即开不看力量；外面（年、月支）力量不够不开、标反被对方开，比不出来降权开；
   *   原局已成该库五行三合全局时岁运冲刑开不了；
   * - downgrade（1.5.0–1.7.0 默认）：刑冲照开，力量不占优或比不出来只降权；
   * - strict：开库方力量明显弱时不计为开（只在 detectTombOpenings 里拦）。
   */
  openRequiresForce?: TombOpenForceMode;
  /** 力量比较倍数（缺省 1.5，engineering） */
  forceRatio?: number;
  /** 大运与流年（流月）之间是否互相作用（默认 false，见 relations.DEFAULT_LUCK_ANNUAL_INTERACTION） */
  luckAnnualInteraction?: boolean;
  /** 原局按作用距离过滤（默认 true，主体系定论）：隔两柱、斜向在原局不作用 */
  respectDistance?: boolean;
  /**
   * 大运当令的部分（1.8.1 起；timing.luckPartsInEffect 的 parts）。给了就按分运看：不当令那一半（运干或运支）参与的
   * 开 / 闭 / 动、字出来、入墓一律不生效（ineffectiveReason = luckHalf），大运支本身是库而运支不当令时，这个库的开闭也不算。
   * 缺省（null）两半都看。
   */
  luckParts?: readonly LuckPart[] | null;
  /** 日主（求所藏十神）；缺省取位置为 day 的柱之天干 */
  dayMaster?: Stem;
}

/** 开库看不看力量的口径（见 {@link TombStateOptions.openRequiresForce}） */
export type TombOpenForceMode = "byPosition" | "downgrade" | "strict";
export const DEFAULT_TOMB_OPEN_FORCE: TombOpenForceMode = "byPosition";

/** 墓库在家里（日支、时支）还是外面（年支、月支）；岁运库为 null */
export function tombSideOf(p: Position): "inside" | "outside" | null {
  if (p === "day" || p === "hour") return "inside";
  if (p === "year" || p === "month") return "outside";
  return null;
}

export const DEFAULT_TOMB_STATE_OPTIONS: Required<Omit<TombStateOptions, "dayMaster" | "luckParts">> = {
  earthTomb: "辰",
  entryRule: "whitelist",
  manyThreshold: null,
  chouWeiIntoChen: false,
  stemEntry: true,
  sixCombineNotClosing: [],
  stemClashOpens: false,
  selfPunishment: "stir",
  entrantClash: true,
  archMode: DEFAULT_ARCH_MODE,
  respectDistance: true,
  openRequiresForce: DEFAULT_TOMB_OPEN_FORCE,
  forceRatio: DEFAULT_FORCE_RATIO,
  luckAnnualInteraction: DEFAULT_LUCK_ANNUAL_INTERACTION,
};

export type NormalizedTombStateOptions = Required<Omit<TombStateOptions, "dayMaster" | "luckParts">> & { dayMaster?: Stem; luckParts?: readonly LuckPart[] | null };

export function normalizeTombStateOptions(o: TombStateOptions = {}): NormalizedTombStateOptions {
  const out = { ...DEFAULT_TOMB_STATE_OPTIONS, ...o };
  // 显式传 undefined 的项按缺省补齐（调用方常把可选项原样展开进来）
  const keys = Object.keys(DEFAULT_TOMB_STATE_OPTIONS) as Array<keyof typeof DEFAULT_TOMB_STATE_OPTIONS>;
  for (let i = 0; i < keys.length; i++) {
    if ((out as Record<string, unknown>)[keys[i]] === undefined) (out as Record<string, unknown>)[keys[i]] = DEFAULT_TOMB_STATE_OPTIONS[keys[i]];
  }
  return out;
}

/**
 * 墓库状态。clashCandidate（冲墓待定）1.4.0 起不再产生（负责人确认冲即开库），只为兼容旧盘与规则表保留在类型里。
 */
export type TombStatus = "closed" | "opened" | "stirred" | "idle" | "clashCandidate";

/** 墓 / 库之分（主体系）：mu = 墓（该五行无字出来、无刑冲，当土看）；ku = 库 */
export type TombKind = "mu" | "ku";

/** 六合闭库的轻重（主体系）：午未、子丑 heavy；辰酉 light；卯戌 negligible（基本不论） */
export type CloseWeight = "heavy" | "light" | "negligible";

/** 造成状态的一条关系 */
export interface TombCause {
  /** none：列出但不改变状态（如已是库的六合、卯戌合、条件待判的拱出字）；candidate 1.4.0 起不再产生 */
  effect: "open" | "close" | "stir" | "none" | "candidate";
  relation:
    | "sixClash" | "punishment" | "selfPunishment" | "sixCombine"
    | "tripleCombine" | "halfCombine" | "archCombine" | "stemClash" | "entrantClash" | "emerged";
  /** 造成该关系的其他字（不含库本身；emerged 为出来的那个字，拱出时为拱的两字） */
  by: RelationMember[];
  distance: RelationDistance;
  /** 按作用距离是否起作用（不起作用的列出但不计入状态） */
  effective: boolean;
  /** 该关系在哪一层出现（参与者中最晚的一层） */
  layer: TimeLayer;
  /** 六合闭库的轻重（只在 sixCombine 上给出） */
  closeWeight?: CloseWeight;
  /** 刑冲开库须力量大的开力量小的，引擎没有力量比较 → true（待判） */
  strengthPending?: boolean;
  /** 说明（为何不改变状态、待判什么） */
  note?: string;
  /**
   * 岁运刑冲开原局墓库被拦下的原因（1.8.0 起，openRequiresForce = byPosition；此时 effect = none）：
   * forceFail = 外面的库、冲刑一方力量不够；tripleLocked = 原局已成该库五行的三合全局
   */
  blocked?: "forceFail" | "tripleLocked";
  /** 力量不够没开，且来开的本身是库：反被对方开（1.8.0 起） */
  reverseOpened?: boolean;
  /** 合解刑恢复（站长 2026-12-04）：岁运打开了合住刑字的那一合，原局的刑这一层起作用；值为说明 */
  reactivated?: string;
  /** 岁运刑冲外面的库时的力量比较（1.8.0 起，byPosition 才给；pass = 开库方占优，fail = 被开方占优） */
  forceResult?: "pass" | "fail" | "undetermined";
  /** 不生效的特别原因：luckAnnual = 大运与流年（流月）之间不互相作用（1.8.0 起） */
  ineffectiveReason?: "luckAnnual" | "luckHalf";
}

/** 出来的字（主体系：原局任一位置的同五行之干或支，拱出的也算） */
export interface TombEmerged {
  /** 拱出时为拱的两字中较前的位置 */
  position: Position;
  kind: "stem" | "branch" | "arch";
  char: string;
  /** 拱出：拱的两字 */
  via?: RelationMember[];
  /** 拱的条件待判（不计入墓库之分） */
  conditional: boolean;
  layer: TimeLayer;
}

/** 入墓者 */
export interface TombEntrant {
  position: Position;
  kind: "stem" | "branch";
  char: string;
  element: Element;
  /** 依据：whitelist / many（多而墓之）/ chouWei（丑未入辰）/ stem（天干同五行）/ fiveElement */
  basis: "whitelist" | "many" | "chouWei" | "stem" | "fiveElement";
  distance: RelationDistance;
  /** 按作用距离是否成立（原局隔两柱、或异柱天干斜向为 false） */
  effective: boolean;
  layer: TimeLayer;
}

/** 一个库在一层的状态 */
export interface TombState {
  position: Position;
  branch: Branch;
  /** 库字本身所在层 */
  layer: TimeLayer;
  /** 为何五行之库（土按 earthTomb） */
  tombOf: Element[];
  /** 墓 / 库（1.4.0 起，主体系） */
  kind: TombKind;
  /** 墓库之分的补充说明（如：只有条件待判的拱出字） */
  kindNote?: string;
  /** 出来的字（1.4.0 起） */
  emerged: TombEmerged[];
  state: TombStatus;
  causes: TombCause[];
  entrants: TombEntrant[];
  /** 所藏之干及十神（相对日主；无日主为 null） */
  hiddenStems: Array<{ stem: Stem; role: HiddenStemRole; element: Element; tenGod: TenGod | null }>;
  /** 所藏之干透出于哪些天干位置 */
  revealed: Array<{ stem: Stem; position: Position }>;
  /** 丑戌未三字俱全（三刑全） */
  triplePunishment: boolean;
}

/** 一层快照 */
export interface TombLayerSnapshot {
  layer: TimeLayer;
  tombs: TombState[];
}

const TOMBS: readonly Branch[] = ["辰", "戌", "丑", "未"];
/** 开库：冲 */
const OPEN_CLASH: ReadonlyArray<readonly [Branch, Branch]> = [["辰", "戌"], ["丑", "未"]];
/** 开库：刑（两两） */
const OPEN_PUNISH: ReadonlyArray<readonly [Branch, Branch]> = [["丑", "戌"], ["戌", "未"]];
/** 闭库：六合 */
const CLOSE_COMBINE: Partial<Record<Branch, Branch>> = { 辰: "酉", 戌: "卯", 丑: "子", 未: "午" };
/** 闭库轻重（主体系） */
const CLOSE_WEIGHT: Partial<Record<Branch, CloseWeight>> = { 未: "heavy", 丑: "heavy", 辰: "light", 戌: "negligible" };
/** 库的本五行（出处五行，主体系） */
const MAIN_ELEMENT: Partial<Record<Branch, Element>> = { 辰: "水", 未: "木", 戌: "火", 丑: "金" };
const STRENGTH_NOTE = "须力量大的库开力量小的库（主体系）；岁运刑冲：家里的库即开不看力量，外面的库力量不够不开、比不出来降权（站长 2026-12-04 定案），比较见 detectTombOpenings";
/** 白名单：四隅神入五行库 */
const WHITELIST: Partial<Record<Branch, Branch>> = { 亥: "辰", 寅: "未", 巳: "戌", 申: "丑" };
/** 中神对应之库（多而墓之） */
const ZHONG_SHEN: Partial<Record<Branch, Branch>> = { 子: "辰", 午: "戌", 卯: "未", 酉: "丑" };

function samePair<T>(a: T, b: T, x: T, y: T): boolean {
  return (a === x && b === y) || (a === y && b === x);
}

function laterLayer(...ps: Position[]): TimeLayer {
  let k = 0;
  for (const p of ps) k = Math.max(k, LAYER_ORDER.indexOf(layerOfPosition(p)));
  return LAYER_ORDER[k];
}

/** 干与支之间的距离：同柱为 samePillar；原局异柱为斜向（distance 记柱距，effective 另判） */
function stemBranchDistance(stemPos: Position, branchPos: Position): { distance: RelationDistance; diagonal: boolean } {
  if (stemPos === branchPos) return { distance: "samePillar", diagonal: false };
  const d = pillarDistance(stemPos, branchPos);
  return { distance: d, diagonal: d !== "crossLayer" };
}

const STATUS_RANK: TombStatus[] = ["idle", "stirred", "closed", "clashCandidate", "opened"];
const EFFECT_STATUS: Record<TombCause["effect"], TombStatus | null> = { open: "opened", candidate: "clashCandidate", close: "closed", stir: "stirred", none: null };

/**
 * 某地支对某库是否构成开库关系（冲 / 刑，主体系对照表）；否则 null。
 * 供 pending 判断「墓逢冲刑」用。1.4.0 起不论自刑，返回值不再有 selfPunishment（类型保留兼容）。
 */
export function tombOpenRelation(tomb: Branch, b: Branch, _opts: TombStateOptions = {}): "sixClash" | "punishment" | "selfPunishment" | null {
  if (!TOMBS.includes(tomb)) return null;
  if (OPEN_CLASH.some(([x, y]) => samePair(tomb, b, x, y))) return "sixClash";
  if (OPEN_PUNISH.some(([x, y]) => samePair(tomb, b, x, y))) return "punishment";
  return null;
}

/** 在一组柱上算出全部库的状态（单层快照，不分层） */
export function tombStatesOf(pillars: readonly PositionedPillar[], opts: TombStateOptions = {}): TombState[] {
  const o = normalizeTombStateOptions(opts);
  const dm = o.dayMaster ?? pillars.find((p) => p.position === "day")?.stem ?? null;
  const eff = (d: RelationDistance) => !o.respectDistance || isDistanceEffective(d);
  const out: TombState[] = [];
  // 拱（mangpai 口径，按 archMode 判位置条件；notMet 的不算拱出）
  const arches = detectBranchRelations(pillars, { profile: "mangpai", archMode: o.archMode })
    .filter((r) => r.type === "archCombine" && r.conditionStatus !== "notMet");

  for (const t of pillars) {
    if (!branchActive(t) || !TOMBS.includes(t.branch)) continue;
    const T = t.branch;
    const main = MAIN_ELEMENT[T]!;
    const tombOf = (["木", "火", "土", "金", "水"] as Element[]).filter((e) => tombBranchOf(e, o.earthTomb) === T);
    const causes: TombCause[] = [];
    const entrants: TombEntrant[] = [];
    const emerged: TombEmerged[] = [];
    const tm: RelationMember = { position: t.position, char: T };
    const emergedInactive = (e: TombEmerged) => isInactiveLuckMember(tm, o.luckParts)
      || (e.via ?? [{ position: e.position, char: e.char }]).some((m) => isInactiveLuckMember(m, o.luckParts));
    // 只当令一半的大运柱（前后五年，PositionedPillar.only）：不当令的运支不参与刑冲合、成局
    const others = pillars.filter((q) => q.position !== t.position && branchActive(q));

    const pushCause = (
      effect: TombCause["effect"], relation: TombCause["relation"], by: RelationMember[], distance: RelationDistance, layerPositions: Position[],
      extra: Partial<Pick<TombCause, "closeWeight" | "strengthPending" | "note" | "effective" | "blocked" | "reverseOpened" | "forceResult" | "reactivated">> = {},
    ) => {
      const c: TombCause = { effect, relation, by, distance, effective: eff(distance), layer: laterLayer(...layerPositions), ...extra };
      // 运岁之间不互相作用：只由大运一字与流年（流月）一字构成的冲刑合、天干冲等，照列但不生效（拱、三合、字出来不在此列）
      if (!o.luckAnnualInteraction && relation !== "archCombine" && relation !== "tripleCombine" && relation !== "emerged") {
        const ms: RelationMember[] = relation === "stemClash" ? by : [tm].concat(by);
        if (isLuckFlowPair(ms)) {
          c.effective = false;
          c.ineffectiveReason = "luckAnnual";
          c.note = c.note ? `${c.note}；${LUCK_ANNUAL_NOTE}` : LUCK_ANNUAL_NOTE;
        }
      }
      // 大运分前后五年：不当令那一半参与的（含库本身在运支上）不生效
      if (!c.ineffectiveReason && o.luckParts && [tm].concat(by).some((m) => isInactiveLuckMember(m, o.luckParts))) {
        c.effective = false;
        c.ineffectiveReason = "luckHalf";
        c.note = c.note ? `${c.note}；${LUCK_HALF_NOTE}` : LUCK_HALF_NOTE;
      }
      causes.push(c);
    };

    // 出来的字：同一快照内任一位置的同五行之干、支（不论距离，主体系）
    for (const q of pillars) {
      if (stemActive(q) && STEM_ELEMENT[q.stem] === main) {
        emerged.push({ position: q.position, kind: "stem", char: q.stem, conditional: false, layer: laterLayer(q.position, t.position) });
      }
      if (q.position !== t.position && branchActive(q) && BRANCH_ELEMENT[q.branch] === main) {
        emerged.push({ position: q.position, kind: "branch", char: q.branch, conditional: false, layer: laterLayer(q.position, t.position) });
      }
    }
    for (const r of arches) {
      const [m1, m2] = r.members;
      const mid = archMiddleOf(m1.char as Branch, m2.char as Branch);
      if (!mid || BRANCH_ELEMENT[mid] !== main) continue;
      emerged.push({
        position: m1.position, kind: "arch", char: mid, via: [m1, m2], conditional: r.conditionStatus === "pending",
        layer: laterLayer(m1.position, m2.position, t.position),
      });
    }
    for (const e of emerged) {
      const by = e.via ?? [{ position: e.position, char: e.char }];
      const distance = e.kind === "arch" ? relationDistance(by) : e.position === t.position ? "samePillar" as const : pillarDistance(e.position, t.position);
      if (e.conditional) {
        pushCause("none", "emerged", by, distance, [t.position, ...by.map((m) => m.position)], { effective: true, note: `拱出${e.char}的条件待判，不计入墓库之分` });
      } else {
        pushCause("open", "emerged", by, distance, [t.position, ...by.map((m) => m.position)], { effective: true, note: `${e.char}从${T}库出来（主体系：字出来即开库）` });
      }
    }

    // 刑冲开库（主体系对照表）；岁运来刑冲原局库按位置定开不开（byPosition，站长 2026-12-04 定案）
    const side = tombSideOf(t.position);
    const locked = o.openRequiresForce === "byPosition" && side !== null && tripleLockedIn(pillars, t, main, o.respectDistance);
    for (const q of others) {
      const B = q.branch;
      const by = [{ position: q.position, char: B }];
      const d = pillarDistance(t.position, q.position);
      const lp = [t.position, q.position];
      const relation = OPEN_CLASH.some(([x, y]) => samePair(T, B, x, y)) ? "sixClash" as const
        : OPEN_PUNISH.some(([x, y]) => samePair(T, B, x, y)) ? "punishment" as const : null;
      if (!relation) continue;
      // 合解刑（站长 2026-12-04）：原局两字相刑，其中一字已被合住，平时不刑开（照列、不生效）
      // 岁运冲开 / 破掉那一合、或克合里的天干及其护神时，刑恢复起作用（站长 2026-12-04），这一层按刑开论
      if (relation === "punishment" && isNatalPosition(t.position) && isNatalPosition(q.position)) {
        const info = combineResolvedInfo(pillars, [tm, by[0]!]);
        if (info) {
          const breaker = combineBreakerOf(info, pillars.filter((p) => !isNatalPosition(p.position)), pillars.filter((p) => isNatalPosition(p.position)));
          if (breaker) {
            pushCause("open", relation, [by[0]!, { position: breaker.position, char: breaker.char }], d, [t.position, q.position, breaker.position], {
              reactivated: breaker.zh, note: `合解刑恢复：${breaker.zh}，原局${q.branch}${T}刑起作用`,
            });
          } else {
            pushCause("none", relation, by, d, lp, { effective: false, note: `刑被合解：${info.note}` });
          }
          continue;
        }
      }
      const fromFlow = side !== null && !isNatalPosition(q.position);
      if (fromFlow && locked) {
        pushCause("none", relation, by, d, lp, { blocked: "tripleLocked", note: `原局已成${main}的三合全局，岁运来${relation === "sixClash" ? "冲" : "刑"}也开不了（站长 2026-12-04 定案）` });
        continue;
      }
      if (fromFlow && side === "outside" && o.openRequiresForce === "byPosition") {
        const fo = tombPartyForce(q, pillars, [t.position], { archMode: o.archMode });
        const fd = tombPartyForce(t, pillars, [q.position], { archMode: o.archMode });
        const r = compareForce(fo, fd, o.forceRatio);
        const forceResult = r === "A" ? "pass" as const : r === "B" ? "fail" as const : "undetermined" as const;
        if (forceResult === "fail") {
          const reverseOpened = MAIN_ELEMENT[B] !== undefined;
          pushCause("none", relation, by, d, lp, {
            blocked: "forceFail", reverseOpened, forceResult,
            note: `外面（年、月支）的库，来${relation === "sixClash" ? "冲" : "刑"}的一方力量不够，开不了${reverseOpened ? `，反被对方开（${B}本身是库）` : ""}（站长 2026-12-04 定案）`,
          });
          continue;
        }
        pushCause("open", relation, by, d, lp, { strengthPending: true, forceResult, note: STRENGTH_NOTE });
        continue;
      }
      pushCause("open", relation, by, d, lp, { strengthPending: true, note: STRENGTH_NOTE });
    }

    const firmEmerged = emerged.some((e) => !e.conditional && !emergedInactive(e));
    const clashed = causes.some((c) => (c.relation === "sixClash" || c.relation === "punishment") && c.effective && c.effect === "open");
    const kind: TombKind = firmEmerged || clashed ? "ku" : "mu";
    const kindNote = kind === "mu" && emerged.some((e) => e.conditional) ? "只有条件待判的拱出字；若拱成立则为库" : undefined;

    // 六合闭库（只闭墓）、半合 / 拱 / 三合引动
    for (const q of others) {
      const B = q.branch;
      const by = [{ position: q.position, char: B }];
      const d = pillarDistance(t.position, q.position);
      const lp = [t.position, q.position];
      if (CLOSE_COMBINE[T] === B) {
        const exempt = o.sixCombineNotClosing.some(([x, y]) => samePair(T, B, x, y));
        const closeWeight = CLOSE_WEIGHT[T]!;
        if (exempt) pushCause("stir", "sixCombine", by, d, lp, { closeWeight, note: "选项 sixCombineNotClosing：此合不闭" });
        else if (closeWeight === "negligible") pushCause("none", "sixCombine", by, d, lp, { closeWeight, note: "卯戌基本不论闭库（不论化；卯弱时给戌中之火添力，主体系）" });
        else if (kind === "ku") pushCause("none", "sixCombine", by, d, lp, { closeWeight, note: "已是库（有字出来或被刑冲），闭不了，只取减少之象（主体系）" });
        else pushCause("close", "sixCombine", by, d, lp, { closeWeight });
      }
      for (const [s, w, m] of BRANCH_TRIPLE_COMBINES) {
        if (m !== T) continue;
        if (B === w) pushCause("stir", "halfCombine", by, d, lp);
        if (B === s) pushCause("stir", "archCombine", by, d, lp);
      }
    }
    for (const [s, w, m] of BRANCH_TRIPLE_COMBINES) {
      if (m !== T) continue;
      const S = others.filter((q) => q.branch === s);
      const W = others.filter((q) => q.branch === w);
      for (const a of S) for (const b of W) {
        const mem: RelationMember[] = [{ position: a.position, char: s }, { position: b.position, char: w }];
        pushCause("stir", "tripleCombine", mem, relationDistance(mem.concat([tm])), [t.position, a.position, b.position]);
      }
    }

    // 入墓
    const count = (el: Element) => pillars.reduce((n, p) => n + (stemActive(p) && STEM_ELEMENT[p.stem] === el ? 1 : 0) + (branchActive(p) && BRANCH_ELEMENT[p.branch] === el ? 1 : 0), 0);
    for (const q of pillars) {
      if (o.stemEntry && stemActive(q) && tombOf.includes(STEM_ELEMENT[q.stem])) {
        const { distance, diagonal } = stemBranchDistance(q.position, t.position);
        entrants.push({
          position: q.position, kind: "stem", char: q.stem, element: STEM_ELEMENT[q.stem], basis: "stem", distance,
          effective: (!o.respectDistance || !diagonal) && !isInactiveLuckMember({ position: q.position, char: q.stem }, o.luckParts)
            && !isInactiveLuckMember(tm, o.luckParts),
          layer: laterLayer(q.position, t.position),
        });
      }
      if (q.position === t.position || !branchActive(q)) continue;
      const B = q.branch;
      let basis: TombEntrant["basis"] | null = null;
      if (o.entryRule === "fiveElement") {
        if (tombOf.includes(BRANCH_ELEMENT[B])) basis = "fiveElement";
      } else if (WHITELIST[B] === T) basis = "whitelist";
      else if (o.chouWeiIntoChen && T === "辰" && (B === "丑" || B === "未")) basis = "chouWei";
      else if (o.manyThreshold !== null && ZHONG_SHEN[B] === T && count(BRANCH_ELEMENT[B]) >= o.manyThreshold) basis = "many";
      if (basis) {
        const distance = pillarDistance(q.position, t.position);
        entrants.push({
          position: q.position, kind: "branch", char: B, element: BRANCH_ELEMENT[B], basis, distance,
          effective: eff(distance) && !isInactiveLuckMember({ position: q.position, char: B }, o.luckParts) && !isInactiveLuckMember(tm, o.luckParts),
          layer: laterLayer(q.position, t.position),
        });
      }
    }

    // 天干冲：库所在柱之干，或入此库之干（有效者）——引动，主体系未讲天干冲开库
    const stemTargets: PositionedPillar[] = [];
    for (const q of pillars) {
      if (!stemActive(q)) continue;
      const isOwn = q === t;
      const isEntrant = entrants.some((e) => e.kind === "stem" && e.position === q.position && e.effective);
      if (isOwn || isEntrant) stemTargets.push(q);
    }
    for (const a of stemTargets) {
      for (const q of pillars) {
        if (q.position === a.position || !stemActive(q)) continue;
        if (!STEM_CLASHES.some(([x, y]) => samePair(a.stem, q.stem, x, y))) continue;
        pushCause(o.stemClashOpens ? "open" : "stir", "stemClash",
          [{ position: a.position, char: a.stem }, { position: q.position, char: q.stem }],
          pillarDistance(a.position, q.position), [t.position, a.position, q.position]);
      }
    }

    let state: TombStatus = "idle";
    for (const c of causes) {
      if (!c.effective) continue;
      const s = EFFECT_STATUS[c.effect];
      if (s && STATUS_RANK.indexOf(s) > STATUS_RANK.indexOf(state)) state = s;
    }

    const hidden = HIDDEN_STEMS[T];
    const present = (b: Branch) => pillars.some((p) => branchActive(p) && p.branch === b);
    out.push({
      position: t.position, branch: T, layer: layerOfPosition(t.position), tombOf, kind, ...(kindNote ? { kindNote } : {}), emerged,
      state, causes, entrants,
      hiddenStems: hidden.map((s, i) => ({ stem: s, role: hiddenStemRole(i), element: STEM_ELEMENT[s], tenGod: dm ? tenGod(dm, s) : null })),
      revealed: pillars.filter((p) => stemActive(p) && hidden.includes(p.stem)).map((p) => ({ stem: p.stem, position: p.position })),
      triplePunishment: (T === "丑" || T === "戌" || T === "未") && present("丑") && present("戌") && present("未"),
    });
  }
  return out;
}

/**
 * 原局是否已成该库五行的三合全局（库本身是三合的墓位：申子辰之辰、亥卯未之未、寅午戌之戌、巳酉丑之丑），
 * 只看原局四柱；respectDistance 时三字须链式相连在作用距离内。
 */
function tripleLockedIn(pillars: readonly PositionedPillar[], t: PositionedPillar, main: Element, respectDistance: boolean): boolean {
  if (!isNatalPosition(t.position)) return false;
  const natal = pillars.filter((p) => isNatalPosition(p.position) && p.position !== t.position);
  for (const [s, w, m, el] of BRANCH_TRIPLE_COMBINES) {
    if (m !== t.branch || el !== main) continue;
    for (const a of natal) {
      if (a.branch !== s) continue;
      for (const b of natal) {
        if (b.branch !== w) continue;
        const mem: RelationMember[] = [{ position: a.position, char: s }, { position: b.position, char: w }, { position: t.position, char: m }];
        if (!respectDistance || isDistanceEffective(relationDistance(mem))) return true;
      }
    }
  }
  return false;
}

/**
 * 墓库分层状态：按柱的位置分层（原局 → 加大运 → 加流年 → 加流月），对出现的每一层重算一份快照。
 * 只有原局的柱时只返回原局一层；没有大运时跳过大运层。
 */
export function detectTombStates(pillars: readonly PositionedPillar[], opts: TombStateOptions = {}): TombLayerSnapshot[] {
  const o = { ...opts };
  if (!o.dayMaster) {
    const d = pillars.find((p) => p.position === "day");
    if (d) o.dayMaster = d.stem;
  }
  const out: TombLayerSnapshot[] = [];
  for (let k = 0; k < LAYER_ORDER.length; k++) {
    const layer = LAYER_ORDER[k];
    if (k > 0 && !pillars.some((p) => layerOfPosition(p.position) === layer)) continue;
    const upto = pillars.filter((p) => LAYER_ORDER.indexOf(layerOfPosition(p.position)) <= k);
    out.push({ layer, tombs: tombStatesOf(upto, o) });
  }
  return out;
}
