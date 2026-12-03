/**
 * 原局「待」状态与岁运解除（1.2.0 起）。
 *
 * 只做确定性结构识别，不含断语，不调用模型。
 *
 * 原局状态（detectPendingStates）：
 * - combined：被合住的字（天干五合、地支六合），及被谁合；
 * - clashed：相冲的两字（天干四冲、地支六冲）；
 * - entombed：入墓之字（按 tombState 的入墓取法；所在库在原局已开的不列）；
 * - void：落空亡的原局地支（默认只以日柱起旬）；
 * - virtual：虚透之干（按 xushi）；
 * - jue：天干自坐「绝」（依赖十二长生，主体系未讲，disputed = true）。
 * 原局关系一律按作用距离过滤：隔两柱不作用（主体系「戊癸太远合不到」）。
 *
 * 岁运解除（detectPendingRelease）——外部通行做法（待确认）：
 * 待冲逢冲、待合逢合、墓逢冲刑、空逢填实或冲、虚逢填实（得禄 / 得实根）、绝逢生（生或扶）。
 * 流年、流月自身不论空亡：它们的地支等于空亡支时算「填实」，不算它本身落空。
 */
import { BRANCH_ELEMENT, STEM_ELEMENT, generates, type Branch, type Element, type Stem } from "./constants";
import type { BaziChart } from "./chart";
import { changshengStage, detectChangsheng, normalizeChangshengOptions, type ChangshengInfo, type ChangshengOptions } from "./changsheng";
import { normalizeExtrasOptions } from "./extras";
import {
  DEFAULT_ARCH_MODE, DEFAULT_LUCK_ANNUAL_INTERACTION, DEFAULT_RELATION_PROFILE, DEFAULT_YIN_REN_MODE, branchActive, stemActive,
  BRANCH_CLASHES, BRANCH_SIX_COMBINES, STEM_CLASHES, STEM_COMBINES, detectRelations, xunKongOf,
  type ArchMode, type EarthTombBranch, type Position, type PositionedPillar, type RelationDistance, type RelationOptions, type RelationProfile, type YinRenMode,
} from "./relations";
import {
  detectTombStates, normalizeTombStateOptions, tombOpenRelation, tombStatesOf,
  type NormalizedTombStateOptions, type TombLayerSnapshot, type TombState, type TombStateOptions, type TombStatus,
} from "./tombState";
import {
  detectFillVirtual, detectVirtualStems, normalizeXushiOptions,
  type FillVirtualEvent, type VirtualStemInfo, type XushiOptions,
} from "./xushi";

// ---------------- 选项 ----------------

/** 应期所需结构计算的选项（BaziInput.structure） */
export interface StructureOptions {
  /** 关系口径（1.4.0 起默认 mangpai，见 relations.RelationProfile） */
  relationProfile?: RelationProfile;
  /** 三合两字「拱」的位置条件（1.4.0 起；1.8.0 起默认 anyTwo，见 relations.ArchMode；同时用于墓库「拱出」与合化力量） */
  archMode?: ArchMode;
  /** 大运与流年（流月）之间干支是否互相作用（1.8.0 起默认 false = 不作用，站长 2026-12-04 定案；见 relations.DEFAULT_LUCK_ANNUAL_INTERACTION） */
  luckAnnualInteraction?: boolean;
  /** 墓库状态机（earthTomb 取自 BaziInput.earthTomb，dayMaster 取自盘，archMode、luckAnnualInteraction 取自上两项） */
  tomb?: Omit<TombStateOptions, "earthTomb" | "dayMaster">;
  /** 虚实（rootMode 取自 extras.rootMode，yinRenMode / earthTomb 取自 BaziInput） */
  xushi?: Pick<XushiOptions, "rootScope" | "sittingSupportReal">;
  /** 十二长生 */
  changsheng?: ChangshengOptions;
  /** 「待」状态中空亡以哪一柱起旬（默认只用日柱） */
  voidBasis?: Array<"day" | "year">;
}

/** 规范化后的结构选项 */
export interface NormalizedStructureOptions {
  relationProfile: RelationProfile;
  /** 1.4.0 起；更早的盘没有，读取时按默认补齐 */
  archMode?: ArchMode;
  /** 1.8.0 起；更早的盘没有，读取时按默认（false）补齐 */
  luckAnnualInteraction?: boolean;
  tomb: NormalizedTombStateOptions;
  xushi: Required<XushiOptions>;
  changsheng: Required<ChangshengOptions>;
  voidBasis: Array<"day" | "year">;
}

/** 规范化（ctx 为盘上已有的 土墓 / 阴刃 / 根基 取法） */
export function normalizeStructureOptions(
  o: StructureOptions = {},
  ctx: { earthTomb?: EarthTombBranch; yinRenMode?: YinRenMode; rootMode?: XushiOptions["rootMode"] } = {},
): NormalizedStructureOptions {
  const earthTomb = ctx.earthTomb ?? "辰";
  const archMode = o.archMode ?? o.tomb?.archMode ?? DEFAULT_ARCH_MODE;
  const luckAnnualInteraction = o.luckAnnualInteraction ?? o.tomb?.luckAnnualInteraction ?? DEFAULT_LUCK_ANNUAL_INTERACTION;
  const tomb = normalizeTombStateOptions({ ...(o.tomb ?? {}), earthTomb, archMode, luckAnnualInteraction });
  return {
    relationProfile: o.relationProfile ?? DEFAULT_RELATION_PROFILE,
    archMode,
    luckAnnualInteraction,
    tomb: { ...tomb, sixCombineNotClosing: tomb.sixCombineNotClosing.map(([a, b]) => [a, b] as const) },
    xushi: normalizeXushiOptions({ ...(o.xushi ?? {}), rootMode: ctx.rootMode ?? "course", yinRenMode: ctx.yinRenMode ?? DEFAULT_YIN_REN_MODE, earthTomb }),
    changsheng: normalizeChangshengOptions(o.changsheng),
    voidBasis: o.voidBasis && o.voidBasis.length ? [...o.voidBasis] : ["day"],
  };
}

/** 读取盘需要的最小字段（BaziChart 与四柱盘都满足） */
export type PendingChartLike = Pick<BaziChart, "pillarNames" | "pillars" | "dayMaster"> & {
  input?: Partial<Pick<BaziChart["input"], "earthTomb" | "yinRenMode" | "extras" | "structure">> | null;
};

/** 盘上的结构选项（缺省按默认；1.1.0 及以前的盘没有 input.structure） */
export function structureOptionsOf(chart: PendingChartLike, override?: StructureOptions): NormalizedStructureOptions {
  const input = chart.input ?? {};
  const ctx = { earthTomb: input.earthTomb ?? "辰", yinRenMode: input.yinRenMode ?? DEFAULT_YIN_REN_MODE, rootMode: normalizeExtrasOptions(input.extras).rootMode };
  if (override) return normalizeStructureOptions(override, ctx);
  const s = input.structure;
  if (s) return normalizeStructureOptions({ relationProfile: s.relationProfile, archMode: s.archMode, luckAnnualInteraction: s.luckAnnualInteraction, tomb: s.tomb, xushi: s.xushi, changsheng: s.changsheng, voidBasis: s.voidBasis }, ctx);
  return normalizeStructureOptions({}, ctx);
}

/** 关系检测选项（口径 + 拱的位置条件） */
export function relationOptionsOf(o: Pick<NormalizedStructureOptions, "relationProfile" | "archMode" | "luckAnnualInteraction">): RelationOptions {
  return { profile: o.relationProfile, archMode: o.archMode ?? DEFAULT_ARCH_MODE, luckAnnualInteraction: o.luckAnnualInteraction ?? DEFAULT_LUCK_ANNUAL_INTERACTION };
}

/** 盘的原局四柱（带位置） */
export function natalPillarsOf(chart: PendingChartLike): PositionedPillar[] {
  return chart.pillarNames.map((n) => ({ position: n, stem: chart.pillars[n].stem, branch: chart.pillars[n].branch }));
}

// ---------------- 原局「待」状态 ----------------

export type PendingKind = "combined" | "clashed" | "entombed" | "void" | "virtual" | "jue";

/** 盘中一个字 */
export interface CharRef {
  position: Position;
  kind: "stem" | "branch";
  char: string;
}

/** 原局的一条「待」状态 */
export interface PendingState {
  /** 稳定标识，如 combined:year.stem>month.stem */
  id: string;
  kind: PendingKind;
  /** 处于该状态的字 */
  target: CharRef;
  /** combined：合住它的字；clashed：另一方；entombed：所入之库 */
  partner?: CharRef;
  relation?: "stemCombine" | "sixCombine" | "stemClash" | "sixClash" | "entomb" | "void" | "virtual" | "jue";
  distance?: RelationDistance;
  /** void：起旬柱 */
  voidBasis?: "day" | "year";
  /** entombed：所入之库在原局的状态 */
  tombState?: TombStatus;
  /** 取法有争议（jue 恒为 true） */
  disputed: boolean;
}

const ref = (position: Position, kind: "stem" | "branch", char: string): CharRef => ({ position, kind, char });
const key = (r: CharRef) => `${r.position}.${r.kind}`;

/** 原局的「待」状态 */
export function detectPendingStates(chart: PendingChartLike, override?: StructureOptions): PendingState[] {
  // 同一盘、缺省取法时结果不变（纯函数），按盘对象缓存；返回副本，调用方改数组不影响缓存
  if (override === undefined && chart && typeof chart === "object") {
    const hit = PENDING_CACHE.get(chart);
    if (hit) return hit.slice();
    const v = computePendingStates(chart);
    PENDING_CACHE.set(chart, v);
    return v.slice();
  }
  return computePendingStates(chart, override);
}

const PENDING_CACHE = new WeakMap<object, PendingState[]>();

function computePendingStates(chart: PendingChartLike, override?: StructureOptions): PendingState[] {
  const o = structureOptionsOf(chart, override);
  const natal = natalPillarsOf(chart);
  const out: PendingState[] = [];
  const rel = detectRelations(natal, relationOptionsOf(o));

  for (const r of rel.stems) {
    if (r.effective === false) continue;
    const [a, b] = r.members;
    const A = ref(a.position, "stem", a.char);
    const B = ref(b.position, "stem", b.char);
    if (r.type === "stemCombine") {
      out.push({ id: `combined:${key(A)}>${key(B)}`, kind: "combined", target: A, partner: B, relation: "stemCombine", distance: r.distance, disputed: false });
      out.push({ id: `combined:${key(B)}>${key(A)}`, kind: "combined", target: B, partner: A, relation: "stemCombine", distance: r.distance, disputed: false });
    } else if (r.type === "stemClash") {
      out.push({ id: `clashed:${key(A)}~${key(B)}`, kind: "clashed", target: A, partner: B, relation: "stemClash", distance: r.distance, disputed: false });
    }
  }
  for (const r of rel.branches) {
    if (r.effective === false) continue;
    if (r.type !== "sixCombine" && r.type !== "sixClash") continue;
    const [a, b] = r.members;
    const A = ref(a.position, "branch", a.char);
    const B = ref(b.position, "branch", b.char);
    if (r.type === "sixCombine") {
      out.push({ id: `combined:${key(A)}>${key(B)}`, kind: "combined", target: A, partner: B, relation: "sixCombine", distance: r.distance, disputed: false });
      out.push({ id: `combined:${key(B)}>${key(A)}`, kind: "combined", target: B, partner: A, relation: "sixCombine", distance: r.distance, disputed: false });
    } else {
      out.push({ id: `clashed:${key(A)}~${key(B)}`, kind: "clashed", target: A, partner: B, relation: "sixClash", distance: r.distance, disputed: false });
    }
  }

  for (const t of tombStatesOf(natal, { ...o.tomb, dayMaster: chart.dayMaster.stem })) {
    if (t.state === "opened") continue;
    const T = ref(t.position, "branch", t.branch);
    for (const e of t.entrants) {
      if (!e.effective) continue;
      const E = ref(e.position, e.kind, e.char);
      out.push({ id: `entombed:${key(E)}@${key(T)}`, kind: "entombed", target: E, partner: T, relation: "entomb", distance: e.distance, tombState: t.state, disputed: false });
    }
  }

  for (const basis of o.voidBasis) {
    const { voidBranches } = xunKongOf(chart.pillars[basis].index);
    for (const p of natal) {
      if (!voidBranches.includes(p.branch)) continue;
      const T = ref(p.position, "branch", p.branch);
      out.push({ id: `void:${key(T)}#${basis}`, kind: "void", target: T, relation: "void", voidBasis: basis, disputed: false });
    }
  }

  for (const v of detectVirtualStems(natal, o.xushi)) {
    if (v.status !== "virtual") continue;
    const T = ref(v.position, "stem", v.stem);
    out.push({ id: `virtual:${key(T)}`, kind: "virtual", target: T, relation: "virtual", disputed: false });
  }

  for (const s of detectChangsheng(natal, chart.dayMaster.stem, o.changsheng).selfSeat) {
    if (s.stage !== "绝") continue;
    const T = ref(s.position, "stem", s.stem);
    out.push({ id: `jue:${key(T)}`, kind: "jue", target: T, relation: "jue", disputed: true });
  }
  return out;
}

// ---------------- 岁运解除 ----------------

/** 一条解除 */
export interface PendingRelease {
  pendingId: string;
  kind: PendingKind;
  target: CharRef;
  /** 起解除作用的岁运字 */
  by: CharRef;
  /**
   * 通过什么关系：
   * combined → stemClash / sixClash（冲合住的一方或它本身）；clashed → stemCombine / sixCombine；
   * entombed → sixClash / punishment / selfPunishment（冲刑其库）；void → fill（填实）/ sixClash（冲空）；
   * virtual → lu / realRoot（填实）；jue → generate（生）/ support（同五行扶）。
   */
  relation: "stemClash" | "sixClash" | "stemCombine" | "sixCombine" | "punishment" | "selfPunishment" | "fill" | "lu" | "realRoot" | "generate" | "support";
  /** combined / clashed：作用在 target 本身还是 partner 上 */
  hits?: "target" | "partner";
  disputed: boolean;
}

function pairIn<T>(a: T, b: T, list: ReadonlyArray<readonly [T, T, ...unknown[]]>): boolean {
  return list.some((x) => (x[0] === a && x[1] === b) || (x[0] === b && x[1] === a));
}

/**
 * 岁运（layer：大运 / 流年 / 流月柱，可多个）对原局「待」状态的解除。
 * 每条解除只对应一个岁运字，带上它的位置；同一状态被多个岁运字解除会分别列出。
 */
export function detectPendingRelease(chart: PendingChartLike, layer: readonly PositionedPillar[], override?: StructureOptions): PendingRelease[] {
  const o = structureOptionsOf(chart, override);
  const natal = natalPillarsOf(chart);
  const pend = detectPendingStates(chart, override);
  const out: PendingRelease[] = [];
  const charOf = (r: CharRef) => r.char;

  for (const e of layer) {
    const eS = ref(e.position, "stem", e.stem);
    const eB = ref(e.position, "branch", e.branch);
    const sOn = stemActive(e);
    const bOn = branchActive(e);
    for (const p of pend) {
      const base = { pendingId: p.id, kind: p.kind, target: p.target, disputed: p.disputed };
      const sides: Array<[CharRef, "target" | "partner"]> = [[p.target, "target"]];
      if (p.partner) sides.push([p.partner, "partner"]);
      switch (p.kind) {
        case "combined":
          for (const [s, hits] of sides) {
            if (s.kind === "stem" && pairIn(charOf(s) as Stem, e.stem, STEM_CLASHES) && sOn) out.push({ ...base, by: eS, relation: "stemClash", hits });
            if (s.kind === "branch" && pairIn(charOf(s) as Branch, e.branch, BRANCH_CLASHES) && bOn) out.push({ ...base, by: eB, relation: "sixClash", hits });
          }
          break;
        case "clashed":
          for (const [s, hits] of sides) {
            if (s.kind === "stem" && pairIn(charOf(s) as Stem, e.stem, STEM_COMBINES) && sOn) out.push({ ...base, by: eS, relation: "stemCombine", hits });
            if (s.kind === "branch" && pairIn(charOf(s) as Branch, e.branch, BRANCH_SIX_COMBINES) && bOn) out.push({ ...base, by: eB, relation: "sixCombine", hits });
          }
          break;
        case "entombed": {
          const r = tombOpenRelation(p.partner!.char as Branch, e.branch, o.tomb);
          if (r && bOn) out.push({ ...base, by: eB, relation: r });
          break;
        }
        case "void":
          if (e.branch === p.target.char && bOn) out.push({ ...base, by: eB, relation: "fill" });
          else if (pairIn(p.target.char as Branch, e.branch, BRANCH_CLASHES) && bOn) out.push({ ...base, by: eB, relation: "sixClash" });
          break;
        case "virtual":
          for (const f of detectFillVirtual(natal, [e], o.xushi)) {
            if (f.type !== "fill" || f.stemPosition !== p.target.position) continue;
            if (bOn) out.push({ ...base, by: eB, relation: f.via === "lu" ? "lu" : "realRoot" });
          }
          break;
        case "jue": {
          const el: Element = STEM_ELEMENT[p.target.char as Stem];
          const judge = (x: Element): "generate" | "support" | null => (generates(x, el) ? "generate" : x === el ? "support" : null);
          const rs = judge(STEM_ELEMENT[e.stem]);
          if (rs && sOn) out.push({ ...base, by: eS, relation: rs });
          const rb = judge(BRANCH_ELEMENT[e.branch]);
          if (rb && bOn) out.push({ ...base, by: eB, relation: rb });
          break;
        }
      }
    }
  }
  return out;
}

/** 便于测试：某干在某支是否「绝」 */
export function isJue(stem: Stem, branch: Branch, opts: ChangshengOptions = {}): boolean {
  return changshengStage(stem, branch, opts) === "绝";
}

// ---------------- 汇总（供 chart / months 接入） ----------------

/** 原局新增结构（BaziChart.natal 的 1.2.0 字段） */
export interface NatalStructure {
  tombStates: TombState[];
  virtualStems: VirtualStemInfo[];
  pending: PendingState[];
  changsheng: ChangshengInfo;
}

/** 原局：墓库状态、虚实、「待」状态、十二长生 */
export function detectNatalStructure(chart: PendingChartLike): NatalStructure {
  const o = structureOptionsOf(chart);
  const natal = natalPillarsOf(chart);
  const dm = chart.dayMaster.stem;
  return {
    tombStates: tombStatesOf(natal, { ...o.tomb, dayMaster: dm }),
    virtualStems: detectVirtualStems(natal, o.xushi),
    pending: detectPendingStates(chart),
    changsheng: detectChangsheng(natal, dm, o.changsheng),
  };
}

/** 岁运层新增结构（YearContext / MonthContext 的 1.2.0 字段） */
export interface LayerStructure {
  /** 分层墓库快照：原局 → 加大运 → 加流年（→ 加流月） */
  tombStates: TombLayerSnapshot[];
  /** 当层岁运字对原局虚实的作用 */
  fillVirtual: FillVirtualEvent[];
  /** 当层岁运字对原局「待」状态的解除 */
  pendingRelease: PendingRelease[];
}

/**
 * external：原局之外参与的全部柱（大运、流年、流月），用于分层墓库快照；
 * current：当层的岁运柱（年：大运 + 流年；月：流月），用于填实与解除。
 */
export function detectLayerStructure(
  chart: PendingChartLike,
  external: readonly PositionedPillar[],
  current: readonly PositionedPillar[],
  /** 大运当令的部分（1.8.1 起；墓库快照按分运，见 TombStateOptions.luckParts）；缺省两半都看 */
  luckParts?: ReadonlyArray<"stem" | "branch"> | null,
): LayerStructure {
  const o = structureOptionsOf(chart);
  const natal = natalPillarsOf(chart);
  return {
    tombStates: detectTombStates(natal.concat(external), { ...o.tomb, dayMaster: chart.dayMaster.stem, luckParts: luckParts ?? null }),
    fillVirtual: detectFillVirtual(natal, current, o.xushi),
    pendingRelease: detectPendingRelease(chart, current),
  };
}
