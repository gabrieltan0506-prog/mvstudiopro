/**
 * 墓库状态机（1.2.0 起）：每个辰戌丑未在「原局 / 加大运 / 加流年 / 加流月」各层的状态、
 * 造成状态的字与关系、库里收了谁、所藏十神。
 *
 * 只做确定性结构识别，不含断语，不调用模型。与 relations.detectTombs 并存（后者不变）。
 *
 * 取法依据：
 * - 四库：辰水库、戌火库、丑金库、未木库（课程视频第 1 课 49:15、第 3 课 51:06–53:56）。
 * - 开闭（站长 2026-12-03 裁定）：开库就是刑和冲；合基本上大多是闭库。
 *   → 冲（辰戌、丑未）、刑（丑戌、未戌）= opened；六合（辰酉、卯戌、子丑、午未）= closed；
 *   「个别合不闭」的例外留一个选项位 sixCombineNotClosing，默认空，等视频讲到具体例外再填。
 * - 合不能解冲（第 3 课 71:46）：冲与六合同时出现时按 opened。
 * - 作用距离（第 1 课 43:09、第 2 课 38:40）：原局隔两柱不作用；斜向（异柱的干与支）在原局不作用。
 * 以下为外部通行做法，全部「待视频确认」，默认取保守档：
 * - 三合 / 半合 / 拱、天干冲 = 引动（stirred），不判开；
 * - 辰辰自刑默认只算引动；
 * - 冲到「库里收的字」而不是库本身：clashCandidate（分不清冲的是库里的字还是库本身，不自动判开）；
 * - 谁入墓：默认白名单（寅申巳亥入五行库：亥→辰、寅→未、巳→戌、申→丑），子午卯酉默认不入，
 *   「多而墓之」、丑未入辰默认关；天干入墓沿用现有实现（同五行之干见其库）。
 */
import {
  HIDDEN_STEMS, BRANCH_ELEMENT, STEM_ELEMENT, hiddenStemRole, tenGod,
  type Branch, type Element, type HiddenStemRole, type Stem, type TenGod,
} from "./constants";
import {
  BRANCH_CLASHES, BRANCH_TRIPLE_COMBINES, STEM_CLASHES, isDistanceEffective, pillarDistance,
  relationDistance, tombBranchOf,
  type EarthTombBranch, type Position, type PositionedPillar, type RelationDistance, type RelationMember,
} from "./relations";

/** 时间层 */
export type TimeLayer = "natal" | "luck" | "annual" | "monthFlow";
const LAYER_ORDER: TimeLayer[] = ["natal", "luck", "annual", "monthFlow"];

/** 位置所属时间层：luck / annual / monthFlow 各自成层，其余（年月日时及测试用的任意位置）归原局 */
export function layerOfPosition(p: Position): TimeLayer {
  if (p === "luck" || p === "annual" || p === "monthFlow") return p as TimeLayer;
  return "natal";
}

/** 入墓取法（待视频确认） */
export type TombEntryRule =
  /** 白名单（默认）：亥→辰、寅→未、巳→戌、申→丑；子午卯酉见 manyThreshold */
  | "whitelist"
  /** 五行见墓（与 detectTombs 相同）：本气五行墓于此支的地支皆入 */
  | "fiveElement";

export interface TombStateOptions {
  /** 土之墓库（同 BaziInput.earthTomb，默认 辰） */
  earthTomb?: EarthTombBranch;
  /** 入墓取法（默认 whitelist，待视频确认） */
  entryRule?: TombEntryRule;
  /** 「多而墓之」：子午卯酉所属五行的字（天干 + 地支本气）达到此数即入墓；null = 不论（默认，待视频确认） */
  manyThreshold?: number | null;
  /** 丑、未入辰（默认 false，待视频确认） */
  chouWeiIntoChen?: boolean;
  /** 天干入墓：同五行之干见其库（默认 true，沿用现有实现，待视频确认） */
  stemEntry?: boolean;
  /** 「合不闭」的例外（站长 2026-12-03：合基本上大多是闭库；例外等视频讲到再填）。默认空 */
  sixCombineNotClosing?: ReadonlyArray<readonly [Branch, Branch]>;
  /** 天干冲（库所在柱之干，或入此库之干被冲）算开（默认 false = 只算引动，待视频确认） */
  stemClashOpens?: boolean;
  /** 辰辰自刑：stir（默认，待视频确认）/ open */
  selfPunishment?: "stir" | "open";
  /** 冲到库里所收之字（地支）标 clashCandidate（默认 true）；false 则不列 */
  entrantClash?: boolean;
  /** 原局按作用距离过滤（默认 true，课程视频定论）：隔两柱、斜向在原局不作用 */
  respectDistance?: boolean;
  /** 日主（求所藏十神）；缺省取位置为 day 的柱之天干 */
  dayMaster?: Stem;
}

export const DEFAULT_TOMB_STATE_OPTIONS: Required<Omit<TombStateOptions, "dayMaster">> = {
  earthTomb: "辰",
  entryRule: "whitelist",
  manyThreshold: null,
  chouWeiIntoChen: false,
  stemEntry: true,
  sixCombineNotClosing: [],
  stemClashOpens: false,
  selfPunishment: "stir",
  entrantClash: true,
  respectDistance: true,
};

export type NormalizedTombStateOptions = Required<Omit<TombStateOptions, "dayMaster">> & { dayMaster?: Stem };

export function normalizeTombStateOptions(o: TombStateOptions = {}): NormalizedTombStateOptions {
  return { ...DEFAULT_TOMB_STATE_OPTIONS, ...o };
}

/** 墓库状态 */
export type TombStatus = "closed" | "opened" | "stirred" | "idle" | "clashCandidate";

/** 造成状态的一条关系 */
export interface TombCause {
  effect: "open" | "close" | "stir" | "candidate";
  relation:
    | "sixClash" | "punishment" | "selfPunishment" | "sixCombine"
    | "tripleCombine" | "halfCombine" | "archCombine" | "stemClash" | "entrantClash";
  /** 造成该关系的其他字（不含库本身；entrantClash 为 [被冲的库中之字, 冲它的字]） */
  by: RelationMember[];
  distance: RelationDistance;
  /** 按作用距离是否起作用（不起作用的列出但不计入状态） */
  effective: boolean;
  /** 该关系在哪一层出现（参与者中最晚的一层） */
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
const EFFECT_STATUS: Record<TombCause["effect"], TombStatus> = { open: "opened", candidate: "clashCandidate", close: "closed", stir: "stirred" };

/**
 * 某地支对某库是否构成开库关系（冲 / 刑；辰辰自刑按 selfPunishment 选项）；否则 null。
 * 供 pending 判断「墓逢冲刑」用。
 */
export function tombOpenRelation(tomb: Branch, b: Branch, opts: TombStateOptions = {}): "sixClash" | "punishment" | "selfPunishment" | null {
  if (!TOMBS.includes(tomb)) return null;
  if (OPEN_CLASH.some(([x, y]) => samePair(tomb, b, x, y))) return "sixClash";
  if (OPEN_PUNISH.some(([x, y]) => samePair(tomb, b, x, y))) return "punishment";
  if (tomb === "辰" && b === "辰" && opts.selfPunishment === "open") return "selfPunishment";
  return null;
}

/** 在一组柱上算出全部库的状态（单层快照，不分层） */
export function tombStatesOf(pillars: readonly PositionedPillar[], opts: TombStateOptions = {}): TombState[] {
  const o = normalizeTombStateOptions(opts);
  const dm = o.dayMaster ?? pillars.find((p) => p.position === "day")?.stem ?? null;
  const eff = (d: RelationDistance) => !o.respectDistance || isDistanceEffective(d);
  const out: TombState[] = [];

  for (const t of pillars) {
    if (!TOMBS.includes(t.branch)) continue;
    const T = t.branch;
    const tombOf = (["木", "火", "土", "金", "水"] as Element[]).filter((e) => tombBranchOf(e, o.earthTomb) === T);
    const causes: TombCause[] = [];
    const entrants: TombEntrant[] = [];
    const tm: RelationMember = { position: t.position, char: T };
    const others = pillars.filter((q) => q.position !== t.position);

    const pushCause = (effect: TombCause["effect"], relation: TombCause["relation"], by: RelationMember[], distance: RelationDistance, layerPositions: Position[]) => {
      causes.push({ effect, relation, by, distance, effective: eff(distance), layer: laterLayer(...layerPositions) });
    };

    // 地支两两：冲、刑、自刑、六合、半合、拱
    for (const q of others) {
      const B = q.branch;
      const by = [{ position: q.position, char: B }];
      const d = pillarDistance(t.position, q.position);
      const lp = [t.position, q.position];
      if (OPEN_CLASH.some(([x, y]) => samePair(T, B, x, y))) pushCause("open", "sixClash", by, d, lp);
      else if (OPEN_PUNISH.some(([x, y]) => samePair(T, B, x, y))) pushCause("open", "punishment", by, d, lp);
      if (T === "辰" && B === "辰") pushCause(o.selfPunishment === "open" ? "open" : "stir", "selfPunishment", by, d, lp);
      if (CLOSE_COMBINE[T] === B) {
        const exempt = o.sixCombineNotClosing.some(([x, y]) => samePair(T, B, x, y));
        pushCause(exempt ? "stir" : "close", "sixCombine", by, d, lp);
      }
      for (const [s, w, m] of BRANCH_TRIPLE_COMBINES) {
        if (m !== T) continue;
        if (B === w) pushCause("stir", "halfCombine", by, d, lp);
        if (B === s) pushCause("stir", "archCombine", by, d, lp);
      }
    }
    // 三合全
    for (const [s, w, m] of BRANCH_TRIPLE_COMBINES) {
      if (m !== T) continue;
      const S = others.filter((q) => q.branch === s);
      const W = others.filter((q) => q.branch === w);
      for (const a of S) for (const b of W) {
        const mem = [{ position: a.position, char: s }, { position: b.position, char: w }];
        pushCause("stir", "tripleCombine", mem, relationDistance([...mem, tm]), [t.position, a.position, b.position]);
      }
    }

    // 入墓
    const count = (el: Element) => pillars.reduce((n, p) => n + (STEM_ELEMENT[p.stem] === el ? 1 : 0) + (BRANCH_ELEMENT[p.branch] === el ? 1 : 0), 0);
    for (const q of pillars) {
      if (o.stemEntry && tombOf.includes(STEM_ELEMENT[q.stem])) {
        const { distance, diagonal } = stemBranchDistance(q.position, t.position);
        entrants.push({
          position: q.position, kind: "stem", char: q.stem, element: STEM_ELEMENT[q.stem], basis: "stem", distance,
          effective: !o.respectDistance || !diagonal, layer: laterLayer(q.position, t.position),
        });
      }
      if (q.position === t.position) continue;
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
          effective: eff(distance), layer: laterLayer(q.position, t.position),
        });
      }
    }

    // 天干冲：库所在柱之干，或入此库之干（有效者）
    const stemTargets: PositionedPillar[] = [];
    for (const q of pillars) {
      const isOwn = q.position === t.position;
      const isEntrant = entrants.some((e) => e.kind === "stem" && e.position === q.position && e.effective);
      if (isOwn || isEntrant) stemTargets.push(q);
    }
    for (const a of stemTargets) {
      for (const q of pillars) {
        if (q.position === a.position) continue;
        if (!STEM_CLASHES.some(([x, y]) => samePair(a.stem, q.stem, x, y))) continue;
        pushCause(o.stemClashOpens ? "open" : "stir", "stemClash",
          [{ position: a.position, char: a.stem }, { position: q.position, char: q.stem }],
          pillarDistance(a.position, q.position), [t.position, a.position, q.position]);
      }
    }

    // 冲到库里所收之字
    if (o.entrantClash) {
      for (const e of entrants) {
        if (e.kind !== "branch" || !e.effective) continue;
        for (const q of pillars) {
          if (q.position === e.position || q.position === t.position) continue;
          if (!BRANCH_CLASHES.some(([x, y]) => samePair(e.char as Branch, q.branch, x, y))) continue;
          pushCause("candidate", "entrantClash",
            [{ position: e.position, char: e.char }, { position: q.position, char: q.branch }],
            pillarDistance(e.position, q.position), [t.position, e.position, q.position]);
        }
      }
    }

    let state: TombStatus = "idle";
    for (const c of causes) {
      if (!c.effective) continue;
      const s = EFFECT_STATUS[c.effect];
      if (STATUS_RANK.indexOf(s) > STATUS_RANK.indexOf(state)) state = s;
    }

    const hidden = HIDDEN_STEMS[T];
    const present = (b: Branch) => pillars.some((p) => p.branch === b);
    out.push({
      position: t.position, branch: T, layer: layerOfPosition(t.position), tombOf, state, causes, entrants,
      hiddenStems: hidden.map((s, i) => ({ stem: s, role: hiddenStemRole(i), element: STEM_ELEMENT[s], tenGod: dm ? tenGod(dm, s) : null })),
      revealed: pillars.filter((p) => hidden.includes(p.stem)).map((p) => ({ stem: p.stem, position: p.position })),
      triplePunishment: (T === "丑" || T === "戌" || T === "未") && present("丑") && present("戌") && present("未"),
    });
  }
  return out;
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
