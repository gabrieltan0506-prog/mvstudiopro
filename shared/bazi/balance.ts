/**
 * 原局不是一成不变的（1.11.0 起，站长 2026-12-06 裁定）：原局里两边力量相当的关系（冲、刑、穿），
 * 原局照「相当、互相磨」写；大运、流年要逐年代进去看——来的字给哪一边添了力，这一年就从相当偏向那一边，
 * 另一边受伤，要写出来并给提醒。大运的字与流年的字各自去碰原局，彼此不互相作用。
 *
 * 判法（只做确定性识别，不含断语）：
 * - 两边的力量：库（辰戌丑未）按库的本五行（strength.TOMB_MAIN_ELEMENT），其余地支按本身五行，
 *   用引擎力量口径（strength.branchPartyForce + compareForce，倍数 k 缺省 1.5）比；比不出明显强弱的为「相当」。
 * - 逐年：当令的大运干支（只看当令的一半）与流年干支，与某一边是同一个字，或五行与那一边相同、生它，即给那一边添力；
 *   来的地支与两边同一套五行口径（辰戌丑未取库的本五行，其余取本气）。只给一边添力的那一年为「偏向」那一边，另一边受伤；
 *   两边都添、都不添的，照旧相当。只看「同类或生它」，不看「克对方」（简化）。
 * - 起运之前以月柱当大运时（YearContext.monthAsLuck），大运层就是原局月柱本身，不再当作「来的字」重复添力。
 */
import { BRANCH_ELEMENT, STEM_ELEMENT, generates, type Branch, type Element, type Stem } from "./constants";
import { YOU_XU_HIDDEN_FIRE_NOTE, YOU_XU_METAL_HIDDEN_FIRE, YOU_XU_WET_NOTE, branchActive, harmWordZh, isNatalPosition, youXuCondition, type BranchRelation, type Position, type PositionedPillar, type RelationSet } from "./relations";
import { TOMB_MAIN_ELEMENT, branchPartyForce, compareForce } from "./strength";

type NatalPos = "year" | "month" | "day" | "hour";
const NATAL: readonly NatalPos[] = ["year", "month", "day", "hour"];
const POS_ZH: Record<string, string> = { year: "年", month: "月", day: "日", hour: "时", luck: "大运", annual: "流年" };
const BALANCE_TYPES: readonly BranchRelation["type"][] = ["sixClash", "punishment", "harm"];
const TYPE_ZH: Record<string, string> = { sixClash: "冲", punishment: "刑", harm: "穿" };

export interface BalancedSide {
  position: NatalPos;
  char: Branch;
  /** 这一边按什么五行论力量（库取库的本五行） */
  element: Element;
}

export interface BalancedRelation {
  type: "sixClash" | "punishment" | "harm";
  a: BalancedSide;
  b: BalancedSide;
  /** 「月支丑、时支戌相刑」 */
  labelZh: string;
}

function sideOf(p: PositionedPillar): BalancedSide {
  return { position: p.position as NatalPos, char: p.branch, element: TOMB_MAIN_ELEMENT[p.branch] ?? BRANCH_ELEMENT[p.branch] };
}

/** 原局里两边力量相当的冲、刑、穿（只看两字都在原局、在原局起作用的） */
export function natalBalancedRelations(
  chart: { pillars: Record<NatalPos, { stem: Stem; branch: Branch }>; natal: { relations: Pick<RelationSet, "branches"> } },
): BalancedRelation[] {
  const pillars: PositionedPillar[] = NATAL.map((p) => ({ position: p, stem: chart.pillars[p].stem, branch: chart.pillars[p].branch }));
  const out: BalancedRelation[] = [];
  for (const r of chart.natal.relations.branches) {
    if (BALANCE_TYPES.indexOf(r.type) < 0 || r.effective === false || r.conditionStatus === "notMet" || r.conditionStatus === "pending") continue;
    if (r.members.length !== 2 || !r.members.every((m) => isNatalPosition(m.position))) continue;
    const [pa, pb] = r.members.map((m) => pillars.find((p) => p.position === m.position)!);
    if (!pa || !pb) continue;
    const a = sideOf(pa);
    const b = sideOf(pb);
    const fa = branchPartyForce(pa, a.element, pillars, [pb.position]);
    const fb = branchPartyForce(pb, b.element, pillars, [pa.position]);
    if (compareForce(fa, fb) !== "undetermined") continue;
    const word = r.type === "harm" ? harmWordZh(a.char, b.char) : TYPE_ZH[r.type]!;
    out.push({ type: r.type as BalancedRelation["type"], a, b, labelZh: `${POS_ZH[a.position]}支${a.char}、${POS_ZH[b.position]}支${b.char}相${word}` });
  }
  return out;
}

/** 原局两边相当的说明（结构表、成文用） */
export const BALANCED_NOTE_ZH = "两边力量相当，原局互相磨；逐年看大运流年偏向哪一边";

/**
 * 起运之前以月柱当大运（站长 2026-12-04）：这时大运层就是原局月柱本身。原局月柱已在原局里算过，
 * 对原局的「来的字」判定（食伤生财、相合读法、相当关系的偏向）不再把它当作大运来的字重复算一次。
 */
export function isMonthAsLuckLayer(
  chart: { pillars: Record<"month", { stem: Stem; branch: Branch }> },
  y: { monthAsLuck?: unknown },
  l: { position: string; stem: string; branch: string },
): boolean {
  return !!y.monthAsLuck && l.position === "luck" && l.stem === chart.pillars.month.stem && l.branch === chart.pillars.month.branch;
}

export interface BalanceTilt {
  relation: BalancedRelation;
  /** 这一年偏向的一边（被添力的） */
  favored: BalancedSide;
  /** 受伤的一边 */
  hurt: BalancedSide;
  /** 添力的岁运字 */
  by: Array<{ layer: "luck" | "annual"; kind: "stem" | "branch"; char: string }>;
  /** 「原局月支丑、时支戌相刑，两边相当；流年支午到，给戌一方（火）添力——这一年偏向戌，丑一方受伤，要留意」 */
  lineZh: string;
}

/** 来的字给这一边添不添力：同一个字直接算；否则按同一套五行口径（库取库的本五行）看同类或生它 */
function helps(c: { kind: "stem" | "branch"; char: string }, side: BalancedSide): boolean {
  if (c.kind === "branch" && c.char === side.char) return true;
  const el = c.kind === "stem" ? STEM_ELEMENT[c.char as Stem] : (TOMB_MAIN_ELEMENT[c.char as Branch] ?? BRANCH_ELEMENT[c.char as Branch]);
  return el === side.element || generates(el, side.element);
}

/** 某一年岁运对原局「相当」的关系偏向哪一边（只看当令的大运干支与流年干支；luckOnly 只看大运，供「往后大势」按大运层讲） */
export function yearBalanceTilts(
  chart: Parameters<typeof natalBalancedRelations>[0],
  y: { annual: { stem: Stem; branch: Branch }; luckLayers?: readonly PositionedPillar[]; monthAsLuck?: unknown },
  balanced: readonly BalancedRelation[] = natalBalancedRelations(chart),
  opts: { luckOnly?: boolean } = {},
): BalanceTilt[] {
  if (!balanced.length) return [];
  const comers: BalanceTilt["by"] = opts.luckOnly ? [] : [
    { layer: "annual", kind: "stem", char: y.annual.stem },
    { layer: "annual", kind: "branch", char: y.annual.branch },
  ];
  for (const l of y.luckLayers ?? []) {
    if (l.position !== "luck" || isMonthAsLuckLayer(chart, y, l)) continue;
    if (l.only !== "branch") comers.push({ layer: "luck", kind: "stem", char: l.stem });
    if (l.only !== "stem") comers.push({ layer: "luck", kind: "branch", char: l.branch });
  }
  const out: BalanceTilt[] = [];
  for (const rel of balanced) {
    const forA = comers.filter((c) => helps(c, rel.a));
    const forB = comers.filter((c) => helps(c, rel.b));
    if (forA.length && forB.length) continue;
    if (!forA.length && !forB.length) continue;
    const [favored, hurt, by] = forA.length ? [rel.a, rel.b, forA] : [rel.b, rel.a, forB];
    const byZh = by.map((c) => `${POS_ZH[c.layer]}${c.kind === "stem" ? "干" : "支"}${c.char}`).join("、");
    out.push({
      relation: rel, favored, hurt, by,
      lineZh: `原局${rel.labelZh}，两边相当；${byZh}到，给${favored.char}一方（${favored.element}）添力——${opts.luckOnly ? "这一段" : "这一年"}偏向${favored.char}，${hurt.char}一方受伤，要留意`,
    });
  }
  return out;
}

/**
 * 原局酉戌戌旁有水（含「以水为先、火为隐患」，站长定向，按主体系）：原局戌生酉；这一年（这一段）大运流年火土一到、戌变燥，
 * 就转为戌克酉（伤在酉）。逐年代入当令的大运与流年重判，转了的那一年出一行；水年、没有火土的年份不出。
 * 站长 2026-12-10 裁定：原局金水悬殊而靠金、水不旺（平时酉穿戌）的，火土年同样转戌克酉，照这一套出行。
 */
export function yearYouXuShiftLines(
  chart: { pillars: Record<NatalPos, { stem: Stem; branch: Branch }>; natal: { relations: Pick<RelationSet, "branches"> } },
  y: { annual: { stem: Stem; branch: Branch }; luckLayers?: readonly PositionedPillar[]; monthAsLuck?: unknown },
  opts: { luckOnly?: boolean } = {},
): string[] {
  const natal: PositionedPillar[] = NATAL.map((p) => ({ position: p, stem: chart.pillars[p].stem, branch: chart.pillars[p].branch }));
  const ext: PositionedPillar[] = [
    ...(y.luckLayers ?? []).filter((l) => l.position === "luck" && !isMonthAsLuckLayer(chart, y, l)),
    ...(opts.luckOnly ? [] : [{ position: "annual", stem: y.annual.stem, branch: y.annual.branch } as PositionedPillar]),
  ];
  if (!ext.length) return [];
  const out: string[] = [];
  for (const r of chart.natal.relations.branches) {
    // 金水悬殊、金为主（站长 2026-12-10 裁定）：原局酉穿戌，火土年转戌克酉
    const metal = r.type === "harm" && r.conditionStatus === "holds" && !!r.conditionNote?.endsWith(YOU_XU_METAL_HIDDEN_FIRE);
    if (r.type !== "harm" || (!metal && r.conditionNote !== YOU_XU_HIDDEN_FIRE_NOTE && r.conditionNote !== YOU_XU_WET_NOTE) || r.members.length !== 2) continue;
    const you = natal.find((p) => r.members.some((m) => m.position === p.position && m.char === "酉" && p.branch === "酉"));
    const xu = natal.find((p) => r.members.some((m) => m.position === p.position && m.char === "戌" && p.branch === "戌"));
    if (!you || !xu) continue;
    // 与 detectBranchRelations 一致：只有天干当令的那一半（大运前五年）不参与地支酉戌判定
    const c = youXuCondition(you, xu, natal.concat(ext).filter(branchActive));
    if (c.status !== "holds" || !c.reverse) continue;
    out.push(`原局${POS_ZH[you.position]}支酉、${POS_ZH[xu.position]}支戌：${metal ? "金为主、水不旺，平时酉穿戌" : "平时戌旁有水，戌生酉"}；${opts.luckOnly ? "这一段" : "这一年"}火土到，戌变燥，转戌克酉，伤在酉，要留意`);
  }
  return out;
}
