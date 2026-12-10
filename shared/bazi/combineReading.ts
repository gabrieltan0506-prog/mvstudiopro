/**
 * 相合的读法（1.11.0 起）：合不论化，只看相合的两个字各是什么十神。
 *
 * 一、原局的自合、天干五合：只给情意描述「X 合 Y，合则有情」，不给化神五行。
 *     自合只论天干得到、合住坐下的那个字：坐下藏的是财、官的，天干直接得到，算轻松得财官（站长 2026-12-07「自合得库」，
 *     得财官的途径见 gainTools.ts）；坐下藏的不是财官的（如印与食伤同柱自合），只讲贵气（学问、谈吐、名声），不作财路。
 * 二、岁运天干来合原局天干：看原局被合的那个字是什么十神、来的字是什么十神——
 *     - 原局的官杀被岁运的食伤合（食伤合官）：有得。进大单位、被认可、管事增多、有进账；不等于职务提拔，提拔另看印到的年份。
 *     - 原局的印被岁运的食伤合（食伤合印）：两面都写。好的一面，才华用在正路上；留意的一面，才华被压一下、说话留余地。不写「印被合走」。
 *     - 原局的印被岁运的财合（财合印）：不利。财坏印，项目不真或受牵连。
 *     - 原局的比劫被岁运的官杀合：不利。项目、好处被别人合走（站长 2026-12-06 只讲了官杀合比劫，来的是财的不外推）。
 *     - 原局的食伤被岁运的印合（印来合食伤，站长 2026-12-06 按主体系，比照食伤合印两面都写）：好的一面为主——
 *       进单位、本事被平台收去用，资质位子有着落；留意的一面——做事要按规矩、发挥受约束。合制比克制轻，不写「回款慢、坏帐」。
 *     - 原局的财被岁运的印合：与人合作、共事求财；原局的财被岁运的比劫合：别人来分，不算自己得财；
 *       原局的官杀被岁运的比劫合：得官的机会（比劫只能用合得官）。
 *     - 与日主相合：财来合身，得财的机会，得多少看承载；官杀来合身，得官的机会（女命兼看夫星）。
 *     - 原局的食伤被岁运的官杀合（站长裁定）：以得为主——差事找上门、有进账，不等于提拔；本事被差事占住，这一路财来得慢。
 *     其余组合不出读法：食伤来合原局的财等。
 *
 * 只做确定性识别与固定句式，不含年份断语；合不合、当不当令以关系表的 effective 为准。
 */
import { BRANCH_ELEMENT, HIDDEN_STEMS, STEM_ELEMENT, controls, generates, tenGod, type Branch, type Element, type Stem, type TenGod } from "./constants";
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

/** 印与食伤同柱自合的补充说明（坐下藏的不是财官） */
export const SEAL_FOOD_SELF_COMBINE_NOTE_ZH = "只讲贵气（学问、谈吐、名声），不作财路";

function pairZhOf(a: TenGod | "日主", b: TenGod | "日主"): string {
  return `${combineGodShortZh(a)}合${combineGodShortZh(b)}`;
}

/**
 * 自合得库（站长 2026-12-07）：天干是自己这一边（日主、印、食伤）时，天干直接得到坐下地支**所藏的全部**财官
 * （如甲日主见壬戌：壬合戌，戌里的戊（财）、辛（官）由壬拿到）——看坐下地支的全部藏干，不只看被合住的那一个。
 * 天干是财、官杀、比劫一方的，或坐下不藏财官的，返回空数组。
 */
export function selfCombineGainStems(dm: Stem, s: Pick<SelfCombine, "position" | "stem"> & { branch: Branch }): Array<{ stem: Stem; tenGod: TenGod; kind: "财" | "官杀" }> {
  const ga: TenGod | "日主" = s.position === "day" ? "日主" : tenGod(dm, s.stem);
  const ownSide = ga === "日主" || combineGodGroup(ga) === "印" || combineGodGroup(ga) === "食伤";
  if (!ownSide) return [];
  const out: Array<{ stem: Stem; tenGod: TenGod; kind: "财" | "官杀" }> = [];
  for (const h of HIDDEN_STEMS[s.branch]) {
    const g = tenGod(dm, h);
    const grp = combineGodGroup(g);
    if (grp === "财" || grp === "官杀") out.push({ stem: h, tenGod: g, kind: grp });
  }
  return out;
}

/** 坐下藏财官的自合的说明：「天干直接得到坐下的戊（财）、辛（官），算轻松得财官」 */
export function selfCombineGainNoteZh(gains: ReadonlyArray<{ stem: Stem; kind: "财" | "官杀" }>): string {
  return `天干直接得到坐下的${gains.map((g) => `${g.stem}（${g.kind === "财" ? "财" : "官"}）`).join("、")}，算轻松得财官`;
}

/** 某一柱自合的情意描述（日柱的柱干按日主「身」称呼） */
export function selfCombineAffection(dm: Stem, s: Pick<SelfCombine, "position" | "ganzhi" | "stem" | "hiddenStem">): NatalCombineAffection {
  const ga: TenGod | "日主" = s.position === "day" ? "日主" : tenGod(dm, s.stem);
  const gb = tenGod(dm, s.hiddenStem);
  const groups = [combineGodGroup(ga), combineGodGroup(gb)];
  // 坐下藏财官（看全部藏干）、天干是自己这一边：天干直接得到（与 gainTools 的自合得财官同一口径）
  const gains = selfCombineGainStems(dm, { position: s.position, stem: s.stem, branch: s.ganzhi[1] as Branch });
  // 印与食伤同柱自合、坐下又不藏财官：只讲贵气，不作财路
  const sealFood = !gains.length && groups.indexOf("印") >= 0 && groups.indexOf("食伤") >= 0;
  const pairZh = pairZhOf(ga, gb);
  return {
    via: "selfCombine", positions: [s.position], stems: [s.stem, s.hiddenStem], gods: [ga, gb], pairZh,
    labelZh: `${s.ganzhi}自合：${pairZh}，合则有情`,
    ...(gains.length ? { noteZh: selfCombineGainNoteZh(gains) } : sealFood ? { noteZh: SEAL_FOOD_SELF_COMBINE_NOTE_ZH } : {}),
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

export type StemCombineReadingKind =
  | "foodOfficer" | "foodSeal" | "sealFood" | "wealthSeal" | "peerTaken"
  | "sealWealth" | "peerWealth" | "peerOfficer" | "wealthSelf" | "officerSelf" | "officerFood";

export interface StemCombineReading {
  kind: StemCombineReadingKind;
  /** gain = 有得；mixed = 好坏两面都写；adverse = 不利 */
  tone: "gain" | "mixed" | "adverse";
  /** 「食神合官」「伤官合印」「印合食神」「财合印」「杀合比劫」 */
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
  sealFood: {
    tone: "mixed",
    goodZh: "好的一面（为主）：进单位、本事被平台收去用，资质、位子有着落",
    cautionZh: "要留意的一面：做事要按规矩，发挥受约束",
    avoidZh: "合制比克制轻，不写「回款慢」「坏帐」",
  },
  sealWealth: {
    tone: "gain",
    goodZh: "与人合作、共事求财",
  },
  peerWealth: {
    tone: "adverse",
    cautionZh: "别人来分：财由同辈合去，不是自己得财",
  },
  peerOfficer: {
    tone: "gain",
    goodZh: "得官的机会：比劫只能用合得官",
  },
  officerFood: {
    tone: "gain",
    goodZh: "以得为主：差事找上门、有进账，不等于提拔",
    cautionZh: "要留意的一面：本事被差事占住，这一路财来得慢",
  },
  wealthSelf: {
    tone: "gain",
    goodZh: "财来合身，有得财的机会",
    cautionZh: "得多少看承载，力量不够只得一部分",
  },
  officerSelf: {
    tone: "gain",
    goodZh: "官来合身，有得官、被任用的机会（女命兼看夫星到）",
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
  if (!isCombinePair(comer, natal)) return null;
  const gc = tenGod(dm, comer);
  const gn: TenGod | "日主" = opts.natalIsDayMaster ? "日主" : tenGod(dm, natal);
  const C = combineGodGroup(gc);
  const N = combineGodGroup(gn);
  let kind: StemCombineReadingKind | null = null;
  if (N === "身") {
    // 与日主相合：财来合身 → 得财看承载；官杀来合身 → 得官
    kind = C === "财" ? "wealthSelf" : C === "官杀" ? "officerSelf" : null;
    return kind ? { kind, pairZh: pairZhOf(gc, gn), ...READING_TEXT[kind] } : null;
  }
  if (N === "官杀" && C === "食伤") kind = "foodOfficer";
  else if (N === "印" && C === "食伤") kind = "foodSeal";
  else if (N === "食伤" && C === "印") kind = "sealFood";
  else if (N === "食伤" && C === "官杀") kind = "officerFood";
  else if (N === "印" && C === "财") kind = "wealthSeal";
  else if (N === "比劫" && C === "官杀") kind = "peerTaken";
  else if (N === "财" && C === "印") kind = "sealWealth";
  else if (N === "财" && C === "比劫") kind = "peerWealth";
  else if (N === "官杀" && C === "比劫") kind = "peerOfficer";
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
 * 只取关系表里生效的天干五合（大运不当令的一半、运岁之间的相合不算）。
 */
export function yearStemCombineReadings(
  chart: { dayMaster: { stem: Stem }; pillars?: Record<"month", { stem: Stem; branch: Branch }> },
  y: { relations: Pick<RelationSet, "stems">; monthAsLuck?: unknown },
): YearStemCombineReading[] {
  const dm = chart.dayMaster.stem;
  const out: YearStemCombineReading[] = [];
  for (const r of y.relations.stems) {
    if (r.type !== "stemCombine" || r.effective === false || r.members.length !== 2) continue;
    const n = r.members.find((m) => isNatalPosition(m.position));
    const c = r.members.find((m) => !isNatalPosition(m.position));
    if (!n || !c || (c.position !== "luck" && c.position !== "annual")) continue;
    // 起运之前月柱当大运：大运层的天干就是原局月干，不当作来的字再读一次
    if (c.position === "luck" && y.monthAsLuck && chart.pillars && c.char === chart.pillars.month.stem) continue;
    const reading = stemCombineReading(dm, c.char as Stem, n.char as Stem, { natalIsDayMaster: n.position === "day" });
    if (!reading) continue;
    // 印来合食伤只讲到年月的食伤（站长定案）；时干的食伤被印合未定，不出
    if (reading.kind === "sealFood" && n.position !== "year" && n.position !== "month") continue;
    const head = `${POS_ZH[c.position] ?? c.position}干${c.char}合${POS_ZH[n.position]}干${n.char}`;
    if (out.some((x) => x.comer.position === c.position && x.natal.position === n.position)) continue;
    out.push({ ...reading, comer: { position: c.position, stem: c.char as Stem }, natal: { position: n.position as NatalPos, stem: n.char as Stem }, lineZh: stemCombineReadingLineZh(reading, head) });
  }
  return out;
}

// ─── 三、岁运天干食伤去冲原局天干（食伤是克的一方） ─────────────

export interface YearStemClashReading {
  comer: { position: Position; stem: Stem; tenGod: TenGod };
  natal: { position: NatalPos; stem: Stem; tenGod: TenGod };
  /** 被冲那个字有没有护卫：有乙合住庚、或甲所生的丙丁去制庚（八字中有即算） */
  guardedBy: string[];
  /** 「流年干庚（食神）冲年干甲（七杀）：食神制杀，做功；年干甲受伤轻（月干丙制庚）」 */
  lineZh: string;
}

/**
 * 岁运天干的食伤去冲原局天干（站长定向，按主体系：天干四冲就是克）：食伤是克的一方，本身不写受伤；
 * 按被冲那个字的十神出读法——七杀：食伤制杀，做功；正官：和上司、伴侣的想法与相处需要磨合，食伤后续生财、生官的另有转圜。
 * 被冲那个字的受伤程度：原局有字合住来的食伤（如乙合庚：庚被合住、冲力被牵走；乙庚合本身照岁运相合的读法另出），或有被冲之字所生、能制来者的天干（护卫，如甲所生的丙丁制庚；
 * 只认天干，藏干与地支只护自己的地支）→「受伤轻」；都没有 →「受伤重」。
 * 被冲的是日主或不是官杀的不出（食伤所克只会是官杀）。
 */
export function yearStemClashReadings(
  chart: { dayMaster: { stem: Stem }; pillars: Record<NatalPos, { stem: Stem; branch: Branch }> },
  y: { relations: Pick<RelationSet, "stems">; monthAsLuck?: unknown },
): YearStemClashReading[] {
  const dm = chart.dayMaster.stem;
  const out: YearStemClashReading[] = [];
  const NATAL: NatalPos[] = ["year", "month", "day", "hour"];
  for (const r of y.relations.stems) {
    if (r.type !== "stemClash" || r.effective === false || r.members.length !== 2) continue;
    const n = r.members.find((m) => isNatalPosition(m.position));
    const c = r.members.find((m) => m.position === "luck" || m.position === "annual");
    if (!n || !c || n.position === "day") continue;
    if (c.position === "luck" && y.monthAsLuck && c.char === chart.pillars.month.stem) continue;
    const gc = tenGod(dm, c.char as Stem);
    const gn = tenGod(dm, n.char as Stem);
    if (combineGodGroup(gc) !== "食伤" || combineGodGroup(gn) !== "官杀") continue;
    const comerEl = STEM_ELEMENT[c.char as Stem];
    const natalEl = STEM_ELEMENT[n.char as Stem];
    const guards: string[] = [];
    for (const p of NATAL) {
      const st = chart.pillars[p].stem;
      if (p !== n.position && isCombinePair(st, c.char as Stem)) guards.push(`${POS_ZH[p]}干${st}合住${c.char}`);
      // 护卫：被冲之字所生、又能制来者的天干（站长定向：甲所生的丙丁；藏干、地支只护自己的地支，不护天干）
      if (generates(natalEl, STEM_ELEMENT[st]) && controls(STEM_ELEMENT[st], comerEl)) guards.push(`${POS_ZH[p]}干${st}制${c.char}`);
    }
    const head = `${POS_ZH[c.position]}干${c.char}（${gc}）冲${POS_ZH[n.position]}干${n.char}（${gn}）`;
    const read = gn === "七杀" ? `${gc}制杀，做功`
      : `和上司、伴侣的想法与相处需要磨合；${gc}后续去生财、生官的，磨合之后另有转圜`;
    const hurt = guards.length ? `${POS_ZH[n.position]}干${n.char}受伤轻（${guards.join("、")}）` : `${POS_ZH[n.position]}干${n.char}没有合住来者、也没有护卫，受伤重`;
    out.push({
      comer: { position: c.position, stem: c.char as Stem, tenGod: gc },
      natal: { position: n.position as NatalPos, stem: n.char as Stem, tenGod: gn },
      guardedBy: guards,
      lineZh: `${head}：${read}；${hurt}`,
    });
  }
  return out;
}
