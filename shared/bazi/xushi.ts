/**
 * 天干虚实（1.2.0 起）：每个天干是实还是虚透；岁运对虚透之干的填实、对唯一实根的冲（候选）。
 *
 * 只做确定性结构识别，不含断语，不调用模型。
 *
 * 根的取法沿用 extras.rootOf（默认 rootMode = course，即引擎现有「天干根基」表，负责人指定、保留为默认），
 * 再按主体系的定论给每个根分类：
 * - 生我的字不算根——根基表本来只收同五行，自然满足；
 * - 墓库藏干是实根（「有辰做根」）；
 * - 寅申巳亥的中气（寅中丙、巳中庚、申中壬、亥中甲）是气根，特别虚，可不作根
 *   ——只有 rootMode = hiddenStems 时才会出现，单列为 qi，不计实。
 * 实 = 至少有一个实根（禄、同五行本气、墓库藏干、根基表所列其余之根）；否则虚透。
 */
import { BRANCH_ELEMENT, HIDDEN_STEMS, STEM_ELEMENT, generates, tenGod, type Branch, type Element, type Stem } from "./constants";
import { ROOT_TABLE_COURSE, rootOf, type RootMode } from "./extras";
import {
  DEFAULT_YIN_REN_MODE,
  BRANCH_CLASHES, branchActive, isLopsided, isLuOf, isDistanceEffective, pillarDistance,
  type EarthTombBranch, type Position, type PositionedPillar, type RelationDistance, type YinRenMode,
} from "./relations";
import { branchPartyForce } from "./strength";

/**
 * 根的范围（待确认：主体系只说「乙用寅木的根」，未说明根的位置限制）：
 * - all（默认，最不轻易判虚）：盘中任一地支；
 * - reachable：按作用距离，原局隔两柱的地支不算（「隔两柱原局不作用」）；
 * - sitting：只看本柱坐支（外部做法「天干坐支有根」的字面读法）。
 */
export type RootScope = "all" | "reachable" | "sitting";

export interface XushiOptions {
  rootScope?: RootScope;
  /** 根基取法（默认 course，同 extras） */
  rootMode?: RootMode;
  /**
   * 同柱地支生它（坐印）是否也算实（外部做法，待确认）。默认 false：
   * 主体系「生我的字不算根」，此处不把坐印当作实。
   */
  sittingSupportReal?: boolean;
  yinRenMode?: YinRenMode;
  earthTomb?: EarthTombBranch;
}

export const DEFAULT_XUSHI_OPTIONS: Required<XushiOptions> = {
  rootScope: "all", rootMode: "course", sittingSupportReal: false, yinRenMode: DEFAULT_YIN_REN_MODE, earthTomb: "辰",
};

export function normalizeXushiOptions(o: XushiOptions = {}): Required<XushiOptions> {
  return { ...DEFAULT_XUSHI_OPTIONS, ...o };
}

/**
 * 根的分类：
 * - lu：禄；benqi：同五行本气；storage：墓库（辰戌丑未）所藏同五行之干；
 * - table：根基表所列的其余之根（戊己见午巳之类）——计实；
 * - qi：寅申巳亥中的非本气、且不在根基表里的根（气根）——不计实。
 */
export type RootClass = "lu" | "benqi" | "storage" | "table" | "qi";

const SI_YU: readonly Branch[] = ["寅", "申", "巳", "亥"];

/** 某天干在某地支的根及其分类；无根为 null */
export function classifyRoot(stem: Stem, branch: Branch, opts: XushiOptions = {}): { rootClass: RootClass; real: boolean; hiddenStem: Stem } | null {
  const o = normalizeXushiOptions(opts);
  const r = rootOf(stem, branch, { rootMode: o.rootMode, yinRenMode: o.yinRenMode, earthTomb: o.earthTomb });
  if (!r) return null;
  let rootClass: RootClass;
  if (r.isLu) rootClass = "lu";
  else if (r.role === "本气") rootClass = "benqi";
  else if (r.isStorage) rootClass = "storage";
  else if (SI_YU.includes(branch) && !ROOT_TABLE_COURSE[STEM_ELEMENT[stem]].includes(branch)) rootClass = "qi";
  else rootClass = "table";
  return { rootClass, real: rootClass !== "qi", hiddenStem: r.hiddenStem };
}

/** 一个根的落点 */
export interface XushiRoot {
  branchPosition: Position;
  branch: Branch;
  hiddenStem: Stem;
  rootClass: RootClass;
  /** 是否计实（qi 为 false） */
  real: boolean;
  distance: RelationDistance;
  /** 是否落在 rootScope 范围内（范围外的根列出但不计） */
  inScope: boolean;
}

/** 一个天干的虚实 */
export interface VirtualStemInfo {
  position: Position;
  stem: Stem;
  element: Element;
  /** real = 实；virtual = 虚透 */
  status: "real" | "virtual";
  roots: XushiRoot[];
  /** 范围内实根个数 */
  realRootCount: number;
  /** 范围内只有气根（有根而不实） */
  qiRootOnly: boolean;
  /** 本柱地支本气生它（坐印） */
  sittingSupport: boolean;
  /** 依据（中文，供展示/审计） */
  basis: string;
}

function inScope(stemPos: Position, branchPos: Position, scope: RootScope): boolean {
  if (scope === "sitting") return stemPos === branchPos;
  if (scope === "reachable") return isDistanceEffective(pillarDistance(stemPos, branchPos));
  return true;
}

const CLASS_NAME: Record<RootClass, string> = { lu: "禄", benqi: "本气", storage: "墓库藏干", table: "根基表", qi: "气根" };

/** 每个天干的虚实 */
export function detectVirtualStems(pillars: readonly PositionedPillar[], opts: XushiOptions = {}): VirtualStemInfo[] {
  const o = normalizeXushiOptions(opts);
  return pillars.map((s) => {
    const roots: XushiRoot[] = [];
    for (const b of pillars) {
      const c = classifyRoot(s.stem, b.branch, o);
      if (!c) continue;
      roots.push({
        branchPosition: b.position, branch: b.branch, hiddenStem: c.hiddenStem, rootClass: c.rootClass, real: c.real,
        distance: b.position === s.position ? "samePillar" : pillarDistance(s.position, b.position),
        inScope: inScope(s.position, b.position, o.rootScope),
      });
    }
    const scoped = roots.filter((r) => r.inScope);
    const realRoots = scoped.filter((r) => r.real);
    const sittingSupport = generates(BRANCH_ELEMENT[s.branch], STEM_ELEMENT[s.stem]);
    const real = realRoots.length > 0 || (o.sittingSupportReal && sittingSupport);
    const qiRootOnly = realRoots.length === 0 && scoped.length > 0;
    let basis: string;
    if (realRoots.length) basis = `实：${realRoots.map((r) => `${r.branchPosition}${r.branch}（${CLASS_NAME[r.rootClass]}）`).join("、")}`;
    else if (real) basis = "实：坐支生之（sittingSupportReal）";
    else if (qiRootOnly) basis = `虚透：只有气根 ${scoped.map((r) => `${r.branchPosition}${r.branch}`).join("、")}`;
    else basis = roots.length ? "虚透：根都在范围外" : "虚透：盘中无根";
    return {
      position: s.position, stem: s.stem, element: STEM_ELEMENT[s.stem],
      status: real ? "real" : "virtual",
      roots, realRootCount: realRoots.length, qiRootOnly, sittingSupport, basis,
    };
  });
}

/** 岁运对虚实的作用 */
export interface FillVirtualEvent {
  /**
   * fill：虚透之干在岁运得禄或得实根（填实）；
   * rootClashCandidate：实干的唯一实根被岁运地支六冲（实转虚候选，只标不判）。
   */
  type: "fill" | "rootClashCandidate";
  stemPosition: Position;
  stem: Stem;
  /** 起作用的岁运字（地支） */
  by: { position: Position; char: Branch };
  via: "lu" | "realRoot" | "sixClash";
  /** via = realRoot 时根的分类 */
  rootClass?: RootClass;
  /** rootClashCandidate：被冲的那个唯一实根 */
  clashedRoot?: { branchPosition: Position; branch: Branch };
}

function isClash(a: Branch, b: Branch): boolean {
  return BRANCH_CLASHES.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
}

/**
 * 原局天干（natal）在某一层岁运（layer：大运 / 流年 / 流月柱）下的填实与实根被冲。
 * 只看原局天干；layer 中每个柱分别判断，结果带上该柱位置。
 */
export function detectFillVirtual(
  natal: readonly PositionedPillar[],
  layer: readonly PositionedPillar[],
  opts: XushiOptions = {},
): FillVirtualEvent[] {
  const o = normalizeXushiOptions(opts);
  const out: FillVirtualEvent[] = [];
  const infos = detectVirtualStems(natal, o);
  for (const v of infos) {
    for (const e of layer) {
      if (!branchActive(e)) continue; // 不当令的运支（大运前五年）不填实、不冲根
      const by = { position: e.position, char: e.branch };
      if (v.status === "virtual") {
        if (isLuOf(v.stem, e.branch)) {
          out.push({ type: "fill", stemPosition: v.position, stem: v.stem, by, via: "lu", rootClass: "lu" });
          continue;
        }
        const c = classifyRoot(v.stem, e.branch, o);
        if (c && c.real) out.push({ type: "fill", stemPosition: v.position, stem: v.stem, by, via: "realRoot", rootClass: c.rootClass });
      } else if (v.realRootCount === 1) {
        const only = v.roots.find((r) => r.inScope && r.real)!;
        if (isClash(only.branch, e.branch)) {
          out.push({
            type: "rootClashCandidate", stemPosition: v.position, stem: v.stem, by, via: "sixClash",
            clashedRoot: { branchPosition: only.branchPosition, branch: only.branch },
          });
        }
      }
    }
  }
  return out;
}

const FILL_POS_ZH: Record<string, string> = { year: "年", month: "月", day: "日", hour: "时", luck: "大运", annual: "流年", monthFlow: "流月" };

/** 虚透旁注（站长 2026-12-07：讲到没有根、虚透时，旁边一律注明） */
export const VIRTUAL_FILL_NOTE_ZH = "等大运或流年填实";

/**
 * 填实要过三关（站长 2026-12-06）：①来的字会不会被原局打掉；②帮的是谁；③同年原有承载有没有被冲、穿、刑。
 * 这里判第一关：来的地支被原局地支六冲、相穿（成立）、相刑（丑未戌）、六合或暗合住的，填不实（返回原因）；
 * 第二关由「得禄 / 得实根」本身满足（帮的就是这个干）；第三关见 {@link fillCarrierHurtBy}。
 */
export function fillVirtualBlockedBy(
  f: FillVirtualEvent,
  y: { relations: { branches: ReadonlyArray<{ type: string; effective?: boolean; conditionStatus?: string; members: ReadonlyArray<{ position: Position; char: string }> }> }; hiddenCombines?: ReadonlyArray<{ effective?: boolean; members: ReadonlyArray<{ position: Position; char: string }> }> },
): string | null {
  const natalPos = ["year", "month", "day", "hour"];
  const hitsComer = (ms: ReadonlyArray<{ position: Position; char: string }>) => ms.length === 2 && ms.some((m) => m.position === f.by.position && m.char === f.by.char) && ms.some((m) => natalPos.indexOf(String(m.position)) >= 0);
  // 被原局打掉：冲、穿、刑（只论丑未戌）、六合或暗合住
  const NAME: Record<string, string> = { sixClash: "冲", harm: "穿", punishment: "刑", triplePunishment: "刑", sixCombine: "合住" };
  for (const r of y.relations.branches as ReadonlyArray<{ type: string; effective?: boolean; conditionStatus?: string; to?: Position; members: ReadonlyArray<{ position: Position; char: string }> }>) {
    if (!NAME[r.type] || r.effective === false || r.conditionStatus === "notMet" || r.conditionStatus === "pending" || !hitsComer(r.members)) continue;
    // 穿分方向：来的字是受伤的一方（to）才算被打掉
    if (r.type === "harm" && r.to !== undefined && r.to !== f.by.position) continue;
    const o = r.members.find((m) => natalPos.indexOf(String(m.position)) >= 0)!;
    return `被${FILL_POS_ZH[String(o.position)]}支${o.char}${NAME[r.type]}`;
  }
  for (const h of y.hiddenCombines ?? []) {
    if (h.effective === false || !hitsComer(h.members)) continue;
    const o = h.members.find((m) => natalPos.indexOf(String(m.position)) >= 0)!;
    return `被${FILL_POS_ZH[String(o.position)]}支${o.char}暗合住`;
  }
  return null;
}

type FillRelYear = Parameters<typeof fillVirtualBlockedBy>[1];

/**
 * 第三关：同年原有承载有没有被冲、穿、刑坏（站长 2026-12-06）。承载取家里的地支（日支、时支）里本气是比劫或印的字；
 * 这一年当令的大运或流年地支与它六冲、相穿（成立）、相刑（含三刑）的，承载受伤，返回说法（如「日支午被流年支子冲」）；否则 null。
 */
export function fillCarrierHurtBy(
  chart: { dayMaster: { stem: Stem }; pillars: Record<"year" | "month" | "day" | "hour", { stem: Stem; branch: Branch }> },
  y: FillRelYear & { annual?: { stem: Stem; branch: Branch }; luckLayers?: readonly PositionedPillar[]; monthAsLuck?: unknown },
): string | null {
  const dm = chart.dayMaster.stem;
  const carriers = (["day", "hour"] as const).filter((p) => {
    const g = tenGod(dm, HIDDEN_STEMS[chart.pillars[p].branch][0]!);
    return g === "比肩" || g === "劫财" || g === "正印" || g === "偏印";
  });
  if (!carriers.length) return null;
  // 力量比较用的全部柱（冲看力量，站长定案：悬殊时强的一方未必有损）
  const all: PositionedPillar[] = [
    ...(["year", "month", "day", "hour"] as const).map((p) => ({ position: p, stem: chart.pillars[p].stem, branch: chart.pillars[p].branch })),
    ...(y.luckLayers ?? []).filter((l) => l.position === "luck"),
    ...(y.annual ? [{ position: "annual", stem: y.annual.stem, branch: y.annual.branch } as PositionedPillar] : []),
  ];
  const NAME: Record<string, string> = { sixClash: "冲", harm: "穿", punishment: "刑", triplePunishment: "刑" };
  for (const r of y.relations.branches as ReadonlyArray<{ type: string; effective?: boolean; conditionStatus?: string; to?: Position; members: ReadonlyArray<{ position: Position; char: string }> }>) {
    if (!NAME[r.type] || r.effective === false || r.conditionStatus === "notMet" || r.conditionStatus === "pending") continue;
    const c = carriers.find((p) => r.members.some((m) => m.position === p));
    const ext = r.members.find((m) => m.position === "luck" || m.position === "annual");
    if (!c || !ext) continue;
    // 起运之前以月柱当大运：大运层就是原局月柱，不当作来的字
    if (ext.position === "luck" && y.monthAsLuck && ext.char === chart.pillars.month.branch) continue;
    // 穿分方向：承载是受伤的一方（to）才算受伤
    if (r.type === "harm" && r.to !== undefined && r.to !== c) continue;
    // 冲看力量：承载一方悬殊地强，不受伤
    if (r.type === "sixClash") {
      const cp = all.find((p) => p.position === c)!;
      const ep = all.find((p) => p.position === ext.position);
      // 岁运字本身不计分，所以「明显强」取悬殊口径：承载一方占旺点（下界 ≥ 48）、来的一方只有年日支（上界 ≤ 2）
      if (ep && isLopsided(branchPartyForce(cp, BRANCH_ELEMENT[cp.branch], all, [ep.position]), branchPartyForce(ep, BRANCH_ELEMENT[ep.branch], all, [cp.position]))) continue;
    }
    return `${FILL_POS_ZH[c]}支${chart.pillars[c].branch}被${FILL_POS_ZH[String(ext.position)]}支${ext.char}${NAME[r.type]}`;
  }
  return null;
}

/**
 * 一条填实事件的说法（过三关）：
 * - 第一关不过（来的字被原局冲、穿、合住）：不出说法，返回 null；
 * - 第三关不过（同年承载被冲穿刑坏，给了 chart 才判）：「流年支午到：时干丁原本虚透，这一年见根，但同年承载受伤（日支某被流年支某冲），填不实」；
 * - 都过：「流年支午到：时干丁原本虚透，这一年得禄填实」。实根被冲的候选不出说法。
 */
export function fillVirtualLineZh(
  f: FillVirtualEvent, y?: FillRelYear,
  chart?: Parameters<typeof fillCarrierHurtBy>[0],
): string | null {
  if (f.type !== "fill") return null;
  if (y && fillVirtualBlockedBy(f, y)) return null;
  const by = `${FILL_POS_ZH[f.by.position] ?? f.by.position}支${f.by.char}`;
  const at = `${FILL_POS_ZH[f.stemPosition] ?? f.stemPosition}干${f.stem}`;
  const hurt = y && chart ? fillCarrierHurtBy(chart, y) : null;
  if (hurt) return `${by}到：${at}原本虚透，这一年见根，但同年承载受伤（${hurt}），填不实`;
  return `${by}到：${at}原本虚透，这一年${f.via === "lu" ? "得禄" : "得实根"}填实`;
}
