/**
 * 岁运食伤来生财的判定（1.11.0 起）。
 *
 * 通则：岁运来的字，先看它对原局的合、穿、冲，再论它生什么。食伤的字到位，且没有被穿坏、没有被合住，才算食伤生财。
 * 逐字判（流年干、流年支、当令的大运干或支，各看各的）：
 * - 地支的食伤（如土日主见申、酉）：与原局地支相穿成立 → 不算（穿坏了）；穿的条件待判 → 待定；没有穿 → 算。
 * - 天干的食伤（如土日主见庚、辛）：与原局天干相合时看被合的是什么——
 *     合的是官杀 → 算，而且一格两用（食伤合官，同时生财）；
 *     合的是印 → 不算（食伤被印合住，不去生财）；
 *   没有相合 → 算。
 * - 三会、半会不作依据：凑齐同方三字既不让它算，也不替它挡穿；每个字只按自己与原局的关系判。
 * - 与原局地支相冲、相刑、六合的，这里不下结论（status = undetermined），只把关系列出来，留给上层或人工看。
 * 前提：原局有财（天干或地支藏干里有财星）；原局无财的不出判定。
 *
 * 只做确定性识别，不含断语、不给年份吉凶。「算」只表示这一年有食伤生财这一路，得多少由上层另看。
 */
import { BRANCH_ELEMENT, HIDDEN_STEMS, STEM_ELEMENT, generates, tenGod, type Branch, type Stem, type TenGod } from "./constants";
import { isDirectionalRelation, isNatalPosition, type Position, type PositionedPillar, type RelationSet } from "./relations";

type NatalPos = "year" | "month" | "day" | "hour";
const NATAL: readonly NatalPos[] = ["year", "month", "day", "hour"];
const POS_ZH: Record<string, string> = { year: "年", month: "月", day: "日", hour: "时", luck: "大运", annual: "流年" };

export type FoodWealthStatus = "counts" | "blocked" | "undetermined";
export type FoodWealthReason =
  /** 到位，未被穿、未被合住 */
  | "clear"
  /** 食伤合官杀：算，一格两用 */
  | "combinesOfficer"
  /** 被印合住：不算 */
  | "combinedBySeal"
  /** 与原局地支相穿：不算 */
  | "harmed"
  /** 穿的条件待判 */
  | "harmPending"
  /** 与原局地支相冲 / 相刑 / 六合：不下结论 */
  | "otherRelation";

export interface FoodWealthArrival {
  /** 来的字在哪一层 */
  layer: "luck" | "annual";
  kind: "stem" | "branch";
  char: Stem | Branch;
  /** 来的字的十神（地支取本气） */
  tenGod: TenGod;
  status: FoodWealthStatus;
  reason: FoodWealthReason;
  /** 一格两用：食伤合官，同时生财 */
  dualUse: boolean;
  /** 起决定作用的那条关系的另一方（原局的字） */
  partner?: { position: NatalPos; char: string; tenGod: TenGod | "日主" };
  /** 「流年干庚（食神）到：合年干乙（正官），食神合官，同时生财，一格两用——算食伤生财」 */
  lineZh: string;
}

const isFood = (g: TenGod) => g === "食神" || g === "伤官";
const isWealth = (g: TenGod) => g === "正财" || g === "偏财";
const isOfficer = (g: TenGod) => g === "正官" || g === "七杀";
const isSeal = (g: TenGod) => g === "正印" || g === "偏印";

/** 原局有没有财（天干、地支藏干；日主不计） */
export function natalHasWealth(chart: { dayMaster: { stem: Stem }; pillars: Record<NatalPos, { stem: Stem; branch: Branch }> }): boolean {
  const dm = chart.dayMaster.stem;
  return NATAL.some((p) => {
    const d = chart.pillars[p];
    if (p !== "day" && isWealth(tenGod(dm, d.stem))) return true;
    return HIDDEN_STEMS[d.branch].some((h) => isWealth(tenGod(dm, h)));
  });
}

/**
 * 某年岁运里的食伤逐字判「算不算食伤生财」。
 * y.relations 须是该年「原局 + 当令的大运 + 流年」的关系表（getYearsContext 的结果可直接传）；
 * luckLayers 是当令的大运柱（带 only 的只看那一半）。原局无财返回空数组。
 */
export function foodWealthArrivals(
  chart: { dayMaster: { stem: Stem }; pillars: Record<NatalPos, { stem: Stem; branch: Branch }> },
  y: { annual: { stem: Stem; branch: Branch }; luckLayers?: readonly PositionedPillar[]; relations: RelationSet },
): FoodWealthArrival[] {
  if (!natalHasWealth(chart)) return [];
  const dm = chart.dayMaster.stem;
  const me = STEM_ELEMENT[dm];
  const comers: Array<{ layer: "luck" | "annual"; kind: "stem" | "branch"; char: Stem | Branch }> = [
    { layer: "annual", kind: "stem", char: y.annual.stem },
    { layer: "annual", kind: "branch", char: y.annual.branch },
  ];
  for (const l of y.luckLayers ?? []) {
    if (l.position !== "luck") continue;
    if (l.only !== "branch" && !comers.some((c) => c.layer === "luck" && c.kind === "stem" && c.char === l.stem)) comers.push({ layer: "luck", kind: "stem", char: l.stem });
    if (l.only !== "stem" && !comers.some((c) => c.layer === "luck" && c.kind === "branch" && c.char === l.branch)) comers.push({ layer: "luck", kind: "branch", char: l.branch });
  }
  const godOfNatal = (pos: Position, char: string, kind: "stem" | "branch"): TenGod | "日主" =>
    kind === "stem" ? (pos === "day" ? "日主" : tenGod(dm, char as Stem)) : tenGod(dm, HIDDEN_STEMS[char as Branch][0]!);
  const out: FoodWealthArrival[] = [];
  for (const c of comers) {
    const el = c.kind === "stem" ? STEM_ELEMENT[c.char as Stem] : BRANCH_ELEMENT[c.char as Branch];
    if (!generates(me, el)) continue;
    const god = c.kind === "stem" ? tenGod(dm, c.char as Stem) : tenGod(dm, HIDDEN_STEMS[c.char as Branch][0]!);
    if (!isFood(god)) continue;
    const who = `${POS_ZH[c.layer]}${c.kind === "stem" ? "干" : "支"}${c.char}（${god}）`;
    const at = (p: Position, ch: string, k: "stem" | "branch") => `${POS_ZH[p] ?? p}${k === "stem" ? "干" : "支"}${ch}`;
    const base = { layer: c.layer, kind: c.kind, char: c.char, tenGod: god };
    if (c.kind === "stem") {
      // 天干：看它合了原局的谁（生效的五合；大运不当令的一半、运岁之间的不算）
      const partners = y.relations.stems
        .filter((r) => r.type === "stemCombine" && r.effective !== false && r.members.length === 2
          && r.members.some((m) => m.position === c.layer && m.char === c.char) && r.members.some((m) => isNatalPosition(m.position)))
        .map((r) => r.members.find((m) => isNatalPosition(m.position))!)
        .map((m) => ({ position: m.position as NatalPos, char: m.char, tenGod: godOfNatal(m.position, m.char, "stem") }));
      const seal = partners.find((p) => p.tenGod !== "日主" && isSeal(p.tenGod));
      const officer = partners.find((p) => p.tenGod !== "日主" && isOfficer(p.tenGod));
      if (seal) {
        out.push({ ...base, status: "blocked", reason: "combinedBySeal", dualUse: false, partner: seal,
          lineZh: `${who}到：被${at(seal.position, seal.char, "stem")}（${seal.tenGod}）合住，食伤被印合住就不去生财——不算食伤生财` });
      } else if (officer) {
        out.push({ ...base, status: "counts", reason: "combinesOfficer", dualUse: true, partner: officer,
          lineZh: `${who}到：合${at(officer.position, officer.char, "stem")}（${officer.tenGod}），食伤合官，同时生财，一格两用——算食伤生财` });
      } else {
        out.push({ ...base, status: "counts", reason: "clear", dualUse: false, lineZh: `${who}到：没有被原局的字合住——算食伤生财` });
      }
      continue;
    }
    // 地支：先看穿，再看冲、刑、六合；三会、半会不作依据（既不让它算，也不替它挡穿）
    const rels = y.relations.branches.filter((r) => !isDirectionalRelation(r) && r.effective !== false
      && r.members.some((m) => m.position === c.layer && m.char === c.char) && r.members.some((m) => isNatalPosition(m.position)));
    const partnerOf = (r: (typeof rels)[number]) => {
      const m = r.members.find((x) => isNatalPosition(x.position))!;
      return { position: m.position as NatalPos, char: m.char, tenGod: godOfNatal(m.position, m.char, "branch") };
    };
    const harm = rels.find((r) => r.type === "harm" && r.conditionStatus !== "notMet" && r.conditionStatus !== "pending");
    const harmPending = rels.find((r) => r.type === "harm" && r.conditionStatus === "pending");
    const other = rels.find((r) => (r.type === "sixClash" || r.type === "punishment" || r.type === "triplePunishment" || r.type === "sixCombine") && r.members.length === 2 && r.conditionStatus !== "notMet");
    if (harm) {
      const p = partnerOf(harm);
      out.push({ ...base, status: "blocked", reason: "harmed", dualUse: false, partner: p,
        lineZh: `${who}到：与${at(p.position, p.char, "branch")}相穿，穿坏了——不算食伤生财` });
    } else if (harmPending) {
      const p = partnerOf(harmPending);
      out.push({ ...base, status: "undetermined", reason: "harmPending", dualUse: false, partner: p,
        lineZh: `${who}到：与${at(p.position, p.char, "branch")}相穿的条件待判——算不算食伤生财待定` });
    } else if (other) {
      const p = partnerOf(other);
      out.push({ ...base, status: "undetermined", reason: "otherRelation", dualUse: false, partner: p,
        lineZh: `${who}到：与${at(p.position, p.char, "branch")}${other.name}——算不算食伤生财待定` });
    } else {
      out.push({ ...base, status: "counts", reason: "clear", dualUse: false, lineZh: `${who}到：没有被原局的字穿坏——算食伤生财` });
    }
  }
  return out;
}

/** 给成文层的行：只下发判定清楚的（算 / 不算），待定的不下发 */
export function foodWealthLinesZh(list: readonly FoodWealthArrival[]): string[] {
  return list.filter((x) => x.status !== "undetermined").map((x) => x.lineZh);
}
