/**
 * 相合的读法（1.11.0 起）：合不论化，只看相合的两个字各是什么十神。
 *
 * 一、原局的自合、天干五合：只给情意描述「X 合 Y，合则有情」，不给化神五行，不作财路。
 *     自合只论天干得到、合住坐下的那个字；印与食伤同柱自合只讲贵气（学问、谈吐、名声）。
 * 二、岁运天干来合原局天干：看原局被合的那个字是什么十神、来的字是什么十神——
 *     - 原局的官杀被岁运的食伤合（食伤合官）：有得。进大单位、被认可、管事增多、有进账；不等于职务提拔，提拔另看印到的年份。
 *     - 原局的印被岁运的食伤合（食伤合印）：两面都写。好的一面，才华用在正路上；留意的一面，才华被压一下、说话留余地。不写「印被合走」。
 *     - 原局的印被岁运的财合（财合印）：不利。财坏印，项目不真或受牵连。
 *     - 原局的比劫被合（来的是财或官杀）：不利。项目、好处被别人合走。
 *     其余组合不出读法：与日主相合、原局的财或食伤被合、方向反过来的（如岁运的官杀来合原局的食伤）都不在此列。
 *
 * 只做确定性识别与固定句式，不含年份断语；合不合、当不当令以关系表的 effective 为准。
 */
import { tenGod, type Stem, type TenGod } from "./constants";
import { STEM_COMBINES, isNatalPosition, type Position, type RelationSet } from "./relations";
import type { SelfCombine } from "./extras";

type NatalPos = "year" | "month" | "day" | "hour";
const POS_ZH: Record<string, string> = { year: "年", month: "月", day: "日", hour: "时", luck: "大运", annual: "流年", monthFlow: "流月" };

/** 十神大类 */
export type CombineGodGroup = "身" | "比劫" | "食伤" | "财" | "官杀" | "印";

export function combineGodGroup(g: TenGod | "日主"): CombineGodGroup {
  if (g === "日主") return "身";
  if (g === "比肩" || g === "劫财") return "比劫";
  if (g === "食神" || g === "伤官") return "食伤";
  if (g === "正财" || g === "偏财") return "财";
  if (g === "正官" || g === "七杀") return "官杀";
  return "印";
}

/** 十神简称（相合标签用）：身、比劫、食神、伤官、财、官、杀、印 */
export function combineGodShortZh(g: TenGod | "日主"): string {
  if (g === "日主") return "身";
  if (g === "正官") return "官";
  if (g === "七杀") return "杀";
  if (g === "食神" || g === "伤官") return g;
  return combineGodGroup(g);
}

const isCombinePair = (a: Stem, b: Stem) => STEM_COMBINES.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

// ─── 一、原局相合的情意描述 ─────────────────────────────

export interface NatalCombineAffection {
  via: "selfCombine" | "stemCombine";
  positions: Position[];
  /** 自合：[柱干, 支中藏干]；五合：两干（与 positions 同序） */
  stems: [Stem, Stem];
  gods: [TenGod | "日主", TenGod | "日主"];
  /** 「印合伤官」 */
  pairZh: string;
  /** 「丙戌自合：印合伤官，合则有情」「丁壬合：身合官，合则有情」 */
  labelZh: string;
  /** 印与食伤同柱自合：只讲贵气，不作财路 */
  noteZh?: string;
}

/** 印与食伤同柱自合的补充说明 */
export const SEAL_FOOD_SELF_COMBINE_NOTE_ZH = "只讲贵气（学问、谈吐、名声），不作财路";

function pairZhOf(a: TenGod | "日主", b: TenGod | "日主"): string {
  return `${combineGodShortZh(a)}合${combineGodShortZh(b)}`;
}

/** 某一柱自合的情意描述（日柱的柱干按日主「身」称呼） */
export function selfCombineAffection(dm: Stem, s: Pick<SelfCombine, "position" | "ganzhi" | "stem" | "hiddenStem">): NatalCombineAffection {
  const ga: TenGod | "日主" = s.position === "day" ? "日主" : tenGod(dm, s.stem);
  const gb = tenGod(dm, s.hiddenStem);
  const groups = [combineGodGroup(ga), combineGodGroup(gb)];
  const sealFood = groups.indexOf("印") >= 0 && groups.indexOf("食伤") >= 0;
  const pairZh = pairZhOf(ga, gb);
  return {
    via: "selfCombine", positions: [s.position], stems: [s.stem, s.hiddenStem], gods: [ga, gb], pairZh,
    labelZh: `${s.ganzhi}自合：${pairZh}，合则有情`,
    ...(sealFood ? { noteZh: SEAL_FOOD_SELF_COMBINE_NOTE_ZH } : {}),
  };
}

/** 原局生效的自合与天干五合 → 情意描述（不含化神） */
export function natalCombineAffections(chart: {
  dayMaster: { stem: Stem };
  natal: { relations?: Pick<RelationSet, "stems">; selfCombines?: readonly SelfCombine[] };
}): NatalCombineAffection[] {
  const dm = chart.dayMaster.stem;
  const out: NatalCombineAffection[] = [];
  for (const s of chart.natal.selfCombines ?? []) {
    if (!isNatalPosition(s.position) || s.effective === false) continue;
    out.push(selfCombineAffection(dm, s));
  }
  for (const r of chart.natal.relations?.stems ?? []) {
    if (r.type !== "stemCombine" || r.effective === false) continue;
    const [a, b] = r.members;
    if (!a || !b || !isNatalPosition(a.position) || !isNatalPosition(b.position)) continue;
    const ga: TenGod | "日主" = a.position === "day" ? "日主" : tenGod(dm, a.char as Stem);
    const gb: TenGod | "日主" = b.position === "day" ? "日主" : tenGod(dm, b.char as Stem);
    const pairZh = pairZhOf(ga, gb);
    out.push({
      via: "stemCombine", positions: [a.position, b.position], stems: [a.char as Stem, b.char as Stem], gods: [ga, gb], pairZh,
      labelZh: `${a.char}${b.char}合：${pairZh}，合则有情`,
    });
  }
  return out;
}

// ─── 二、岁运天干与原局天干相合 ─────────────────────────

export type StemCombineReadingKind = "foodOfficer" | "foodSeal" | "wealthSeal" | "peerTaken";

export interface StemCombineReading {
  kind: StemCombineReadingKind;
  /** gain = 有得；mixed = 好坏两面都写；adverse = 不利 */
  tone: "gain" | "mixed" | "adverse";
  /** 「食神合官」「伤官合印」「财合印」「杀合比劫」 */
  pairZh: string;
  /** 好的一面（gain、mixed 时有） */
  goodZh?: string;
  /** 要留意的一面（mixed、adverse 时有） */
  cautionZh?: string;
  /** 不得出现的写法（成文层照此避开） */
  avoidZh?: string;
}

const READING_TEXT: Record<StemCombineReadingKind, Omit<StemCombineReading, "kind" | "pairZh">> = {
  foodOfficer: {
    tone: "gain",
    goodZh: "有得：进大单位、被认可、管事增多、有进账",
    cautionZh: "不等于职务提拔，提拔要另看印到的年份",
  },
  foodSeal: {
    tone: "mixed",
    goodZh: "好的一面：才华被文凭、规矩管着，用在正路上",
    cautionZh: "要留意的一面：才华被压一下，说话留余地",
    avoidZh: "不写「印被合走」",
  },
  wealthSeal: {
    tone: "adverse",
    cautionZh: "不利：财来坏印，项目不真或受牵连",
  },
  peerTaken: {
    tone: "adverse",
    cautionZh: "不利：项目、好处容易被别人合走",
  },
};

/**
 * 岁运的天干 comer 来合原局的天干 natal：按原局被合的字与来的字的十神出读法。
 * 不是五合、原局那个字是日主本身（natalIsDayMaster）、或不在上列四类的返回 null。
 */
export function stemCombineReading(dm: Stem, comer: Stem, natal: Stem, opts: { natalIsDayMaster?: boolean } = {}): StemCombineReading | null {
  if (!isCombinePair(comer, natal) || opts.natalIsDayMaster) return null;
  const gc = tenGod(dm, comer);
  const gn = tenGod(dm, natal);
  const C = combineGodGroup(gc);
  const N = combineGodGroup(gn);
  let kind: StemCombineReadingKind | null = null;
  if (N === "官杀" && C === "食伤") kind = "foodOfficer";
  else if (N === "印" && C === "食伤") kind = "foodSeal";
  else if (N === "印" && C === "财") kind = "wealthSeal";
  else if (N === "比劫") kind = "peerTaken";
  if (!kind) return null;
  // 标签：来的字在前，被合的字在后（「食神合官」「伤官合印」「财合印」「杀合比劫」）
  return { kind, pairZh: pairZhOf(gc, gn), ...READING_TEXT[kind] };
}

export interface YearStemCombineReading extends StemCombineReading {
  /** 岁运来的字 */
  comer: { position: Position; stem: Stem };
  /** 原局被合的字 */
  natal: { position: NatalPos; stem: Stem };
  /** 「流年干庚合年干乙：食神合官——有得：……；不等于职务提拔，……」 */
  lineZh: string;
}

/** 读法 → 一行说法（给成文层照写） */
export function stemCombineReadingLineZh(r: StemCombineReading, headZh: string): string {
  const parts = [r.goodZh, r.cautionZh].filter(Boolean).join("；");
  return `${headZh}：${r.pairZh}——${parts}${r.avoidZh ? `（${r.avoidZh}）` : ""}`;
}

/**
 * 某年岁运天干（流年干、当令的大运干）与原局天干的相合读法。
 * 只取关系表里生效的天干五合（大运不当令的一半、运岁之间的相合不算）；与日主相合的不出读法。
 */
export function yearStemCombineReadings(
  chart: { dayMaster: { stem: Stem } },
  y: { relations: Pick<RelationSet, "stems"> },
): YearStemCombineReading[] {
  const dm = chart.dayMaster.stem;
  const out: YearStemCombineReading[] = [];
  for (const r of y.relations.stems) {
    if (r.type !== "stemCombine" || r.effective === false || r.members.length !== 2) continue;
    const n = r.members.find((m) => isNatalPosition(m.position));
    const c = r.members.find((m) => !isNatalPosition(m.position));
    if (!n || !c || (c.position !== "luck" && c.position !== "annual")) continue;
    const reading = stemCombineReading(dm, c.char as Stem, n.char as Stem, { natalIsDayMaster: n.position === "day" });
    if (!reading) continue;
    const head = `${POS_ZH[c.position] ?? c.position}干${c.char}合${POS_ZH[n.position]}干${n.char}`;
    if (out.some((x) => x.comer.position === c.position && x.natal.position === n.position)) continue;
    out.push({ ...reading, comer: { position: c.position, stem: c.char as Stem }, natal: { position: n.position as NatalPos, stem: n.char as Stem }, lineZh: stemCombineReadingLineZh(reading, head) });
  }
  return out;
}
