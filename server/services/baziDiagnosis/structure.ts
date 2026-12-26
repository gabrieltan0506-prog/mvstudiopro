/**
 * 原局结构表（函数生成，不经模型）与「干支关系索引」（校验成文用）。
 *
 * 2026-12-05 补：报告须把原局的自合、暗合、刑冲等关系列出来。
 * 这里把引擎已算出的 chart.natal 关系按类列成表：先列暗合、自合，再列天干五合、相冲；地支六合、三合半合、拱；
 * 刑、冲、穿、破；禄刃；墓库及开闭；伏吟反吟。每条写哪几柱哪几字、在家里还是家外、是否隔位、是否生效；
 * 空亡不列（1.11.0 起：只作引擎内部字段）；自合、天干五合只写相合的字与情意，不写化出的五行（1.11.0 起合不论化）；
 * 同方两三字相连的一类（引擎内部识别）不进表、不进关系索引、不下发成文（1.10.2 起口径调整）；
 * 不列天干相克，有相生的字居中通过去的天干相冲也不列；隔两位（年与时）原局不作用的关系不列（不是标不生效，是不进表）。
 * 没有的类别 rows 为空（前端与 PDF 写「无」），不省略类别。
 *
 * 关系索引：原局 + 大运 + 流年 +（加购逐月时）流月的全部关系，按「关系类 + 字」登记；
 * 校验时正文提到的干支关系（如「巳申合」「卯酉冲」「子巳暗合」）必须能在这里找到（validate.ts stripUnknownRelationSentences）。
 */
import { falseGainsOf, gainToolsFactsOf, type FalseGain } from "./workingChecks";
import {
  BRANCH_TRIPLE_COMBINES,
  isDirectionalRelation,
  type BaziChart,
  type BranchRelation,
  type FuyinFanyin,
  type LuckSegmentInfo,
  type HiddenCombine,
  type LuRenHit,
  type RelationSet,
  type SelfCombine,
  type StemRelation,
  type Stem,
  type TombState,
  type YearContext,
  harmWordZh,
  selfCombineAffection,
  natalBalancedRelations,
  BALANCED_NOTE_ZH,
  YOU_XU_HIDDEN_FIRE_NOTE,
  YOU_XU_METAL_HIDDEN_FIRE,
  YOU_XU_WET_NOTE,
  STEM_ELEMENT,
  tenGod,
  yangRenOf,
} from "../../../shared/bazi";
import type { BaziNatalStructure, BaziStructureGroup, BaziStructureRow } from "../../../shared/baziDiagnosis";
import { BAZI_INSIDE_PILLARS, BAZI_OUTSIDE_PILLARS } from "./constants";
import type { BaziMonthFact } from "./months";

// ─── 位置与说法 ─────────────────────────────────────────

const NATAL_ORDER: Record<string, number> = { year: 0, month: 1, day: 2, hour: 3 };
const NATAL_ZH: Record<string, string> = { year: "年", month: "月", day: "日", hour: "时" };
const EXTERNAL_ZH: Record<string, string> = { luck: "大运", annual: "流年", monthFlow: "流月" };

/** 位置 + 干 / 支 / 柱 的说法：年干、日支、时柱、大运支、流月干…… */
export function positionZh(position: string, kind: "stem" | "branch" | "pillar"): string {
  const k = kind === "stem" ? "干" : kind === "branch" ? "支" : "柱";
  if (position in NATAL_ZH) return `${NATAL_ZH[position]}${k}`;
  if (position in EXTERNAL_ZH) return `${EXTERNAL_ZH[position]}${kind === "pillar" ? "" : k}`;
  return `${position}${k}`;
}

const isNatal = (p: string) => p in NATAL_ORDER;

/** 家里 / 家外：日时为家里、年月为家外；只看原局位置 */
export function sideZh(positions: readonly string[]): string {
  const inside = (BAZI_INSIDE_PILLARS as readonly string[]);
  const outside = (BAZI_OUTSIDE_PILLARS as readonly string[]);
  const natal = positions.filter(isNatal);
  const hasIn = natal.some((p) => inside.indexOf(p) >= 0);
  const hasOut = natal.some((p) => outside.indexOf(p) >= 0);
  if (hasIn && hasOut) return "家外—家里";
  if (hasIn) return "家里";
  if (hasOut) return "家外";
  return "—";
}

const DISTANCE_ZH: Record<string, string> = { samePillar: "同柱", adjacent: "相邻", gap1: "隔一位", gap2: "隔两位", crossLayer: "岁运与原局" };

/** 原局位置之间的距离（链式：相邻两成员间最大间隔） */
export function natalDistanceZh(positions: readonly string[]): string {
  const idx = Array.from(new Set(positions.filter(isNatal).map((p) => NATAL_ORDER[p]!))).sort((a, b) => a - b);
  if (!idx.length) return "—";
  if (idx.length === 1) return "同柱";
  let gap = 0;
  for (let i = 1; i < idx.length; i++) gap = Math.max(gap, idx[i]! - idx[i - 1]!);
  return gap === 1 ? "相邻" : gap === 2 ? "隔一位" : "隔两位";
}

function sortMembers<T extends { position: string }>(members: readonly T[]): T[] {
  const rank = (p: string) => (p in NATAL_ORDER ? NATAL_ORDER[p]! : p === "luck" ? 4 : p === "annual" ? 5 : 6);
  return members.slice().sort((a, b) => rank(a.position) - rank(b.position));
}

/**
 * 运岁之间不互相作用（luckAnnual）、大运自合不看（luckSelfCombine）、大运不当令的那一半（luckHalf：天干管前五年、地支管后五年）——
 * 这三类不生效的关系不下发给成文模型、不进出处索引（引擎内部照列，供审计）。
 */
const HIDDEN_FROM_WRITER = ["luckAnnual", "luckSelfCombine", "luckHalf"];
export function isHiddenFromWriter(r: { ineffectiveReason?: string }): boolean {
  return !!r.ineffectiveReason && HIDDEN_FROM_WRITER.indexOf(r.ineffectiveReason) >= 0;
}

/**
 * 交给成文模型的关系集：剔掉同方一类（1.10.2 起口径调整：报告与成文输入不出现这一类；引擎内部照识别，供防误判）；
 * 天干五合去掉名义五行（1.11.0 起合不论化：成文输入里不出现相合化出的五行）。
 */
export function relationSetForWriter(set: RelationSet): RelationSet {
  return {
    stems: set.stems.map((r) => {
      if (r.type !== "stemCombine" || r.element === undefined) return r;
      const { element: _el, ...rest } = r;
      return rest;
    }),
    // 地支的合（六合、半合、三合、拱）不论化的，去掉名义五行，只留论化的（actsAsElement）
    branches: set.branches.filter((r) => !isDirectionalRelation(r)).map((r) => {
      if (r.element === undefined || r.actsAsElement !== undefined) return r;
      const { element: _el, ...rest } = r;
      return rest;
    }),
  };
}

/** 暗合去掉名义五行（暗合比照天干五合，不论化） */
export function hiddenCombinesForWriter<T extends { stemPairs?: ReadonlyArray<{ element?: unknown }> }>(list: readonly T[] | undefined): T[] {
  return (list ?? []).map((h) => (h.stemPairs ? { ...h, stemPairs: h.stemPairs.map((p) => { const { element: _el, ...rest } = p; return rest; }) } : h));
}

/** 自合去掉名义五行（合不论化） */
export function selfCombinesForWriter<T extends { element?: unknown }>(list: readonly T[] | undefined): Array<Omit<T, "element">> {
  return (list ?? []).map((s) => {
    const { element: _el, ...rest } = s;
    return rest;
  });
}

/**
 * 交给成文模型的原局（chart.natal）：关系集剔掉同方一类；1.11.0 起另去掉——
 * 自合、天干五合的名义五行（合不论化），空亡（void 字段与「待」状态里的空亡：只作内部字段，不进成文输入）。
 */
export function natalForWriter<T extends { relations: RelationSet }>(natal: T): T {
  const src = natal as T & { void?: unknown; selfCombines?: ReadonlyArray<{ element?: unknown }>; hiddenCombines?: ReadonlyArray<{ stemPairs?: ReadonlyArray<{ element?: unknown }> }>; pending?: ReadonlyArray<{ kind?: string }> };
  const { void: _void, ...rest } = src;
  return {
    ...rest,
    relations: relationSetForWriter(natal.relations),
    ...(src.selfCombines ? { selfCombines: selfCombinesForWriter(src.selfCombines) } : {}),
    ...(src.hiddenCombines ? { hiddenCombines: hiddenCombinesForWriter(src.hiddenCombines) } : {}),
    ...(src.pending ? { pending: src.pending.filter((p) => p.kind !== "void") } : {}),
  } as unknown as T;
}

function statusOf(r: { effective?: boolean; conditionStatus?: string; conditionNote?: string; ineffectiveReason?: string; distance?: string; weak?: boolean; unstable?: boolean }): string {
  // 不稳定的合（站长 2026-12-05）：被相邻之合抢先、其中一字在月令——时合时散，不写成没有
  if (r.weak && r.unstable && r.effective !== false) return "隔一柱，不稳定的合";
  if (r.weak && r.effective !== false) return "隔一柱，力弱";
  if (r.conditionStatus === "notMet") return "条件不成立";
  if (r.conditionStatus === "pending") return "条件待判";
  if (r.effective === false) {
    // 隔柱的天干相克 / 相冲（站长 2026-12-05）：照列，只论象、不算做功
    if (r.ineffectiveReason === "stemGap") return "隔柱只论象";
    if (r.ineffectiveReason === "luckAnnual") return "运岁之间不作用";
    if (r.ineffectiveReason === "luckSelfCombine") return "大运自合不看";
    if (r.ineffectiveReason === "luckHalf") return "大运这一半此时不当令，不作用";
    // 距离一栏已写「隔两位」，这里不再重复
    if (r.distance === "gap2" || r.distance === undefined) return "原局不作用（待岁运引动）";
    return "不作用";
  }
  return "生效";
}

// ─── 关系 → 说法 ────────────────────────────────────────

/** 拱出的字：三合局里缺的那个（帝旺） */
function archedChar(a: string, b: string): string | null {
  for (const g of BRANCH_TRIPLE_COMBINES) {
    const trio = [g[0], g[1], g[2]] as string[];
    if (trio.indexOf(a) >= 0 && trio.indexOf(b) >= 0) return trio.filter((x) => x !== a && x !== b)[0] ?? null;
  }
  return null;
}

/** 一条地支关系的简称（如「巳申合」「卯酉冲」「申亥穿（害）」「寅巳穿」「丑戌刑」；只有子未、申亥写「穿（害）」） */
export function branchRelationLabelZh(r: BranchRelation): string {
  const chars = sortMembers(r.members).map((m) => m.char).join("");
  // 1.11.0 起六合、三合按主体系取法多数合而不化：只有论化的（actsAsElement）才在名称里带五行，免得读成化出某五行
  const el = r.actsAsElement ? `（${r.actsAsElement}）` : "";
  switch (r.type) {
    case "sixCombine": return `${chars}合${el}`;
    case "halfCombine": return `${chars}半合${el}`;
    case "tripleCombine": return `${chars}三合${r.actsAsElement ? `（${r.actsAsElement}局）` : ""}`;
    case "archCombine": {
      const ms = sortMembers(r.members);
      const x = ms.length === 2 ? archedChar(ms[0]!.char, ms[1]!.char) : null;
      return `${chars}拱${x ?? ""}${el}`;
    }
    // 同方一类不进报告（1.10.2 起口径调整）：调用方须先用 isDirectionalRelation 剔掉；万一漏到这里，只写字、不写名称
    case "directionalCombine":
    case "halfDirectional": return chars;
    case "sixClash": return `${chars}冲`;
    case "triplePunishment": return `${chars}三刑`;
    case "punishment": return `${chars}刑`;
    case "selfPunishment": return `${chars}自刑`;
    case "harm": { const ms = r.members; return `${chars}${ms.length === 2 ? harmWordZh(ms[0]!.char, ms[1]!.char) : "穿"}`; }
    case "destruction": return `${chars}破`;
    default: return `${chars}${r.name}`;
  }
}

/** 一条天干关系的简称（如「丁壬合」「乙辛冲」「戊克壬」）。天干五合只写相合的两个字，不带五行（合不论化） */
export function stemRelationLabelZh(r: StemRelation): string {
  const ms = sortMembers(r.members);
  if (r.type === "stemCombine") return `${ms.map((m) => m.char).join("")}合`;
  if (r.type === "stemClash") return `${ms.map((m) => m.char).join("")}冲`;
  const ctl = r.members.find((m) => m.position === r.controller);
  const ctd = r.members.find((m) => m.position === r.controlled);
  return ctl && ctd ? `${ctl.char}克${ctd.char}` : `${ms.map((m) => m.char).join("")}克`;
}

function membersZh(members: readonly { position: string; char: string }[], kind: "stem" | "branch"): string {
  return sortMembers(members).map((m) => `${positionZh(m.position, kind)}${m.char}`).join(" · ");
}

function branchNote(r: BranchRelation): string | undefined {
  const parts: string[] = [];
  if (r.subtype && r.type !== "archCombine") parts.push(r.subtype);
  if (r.actsAsElement) parts.push(`合后按${r.actsAsElement}论力量`);
  if (r.combineEffect === "fireBoost") parts.push("卯弱，给戌中之火添力");
  else if (r.combineEffect === "woodControlsEarth") parts.push("卯旺，按木克土论");
  else if (r.combineEffect === "pending") parts.push("卯的强弱比不出，添火与否待判");
  // 巳申、午未先比力量（依主体系口径）：化成灰、巳随金走、巳制申等照判定写
  else if (r.combineEffect && r.conditionNote && ["siControlsShen", "siBecomesMetal", "balancedCombine", "ashes", "weiHeatsWu", "wuFeedsWei"].indexOf(r.combineEffect) >= 0) {
    parts.push(r.combineEffect === "ashes" ? `${r.conditionNote}，这一路得不到` : r.conditionNote);
  }
  if (r.severity === "heavy") parts.push("破得重");
  if (r.conditionStatus && r.conditionStatus !== "holds" && r.conditionNote && parts.indexOf(r.conditionNote) < 0) parts.push(r.conditionNote);
  if (r.weak && r.weakNote) parts.push(r.weakNote);
  return parts.length ? parts.join("；") : undefined;
}

function stemNote(r: StemRelation): string | undefined {
  const parts: string[] = [];
  if (r.type === "stemControl") {
    if (r.isAlsoClash) parts.push("同时是天干相冲");
    parts.push(r.samePolarity ? "同性相克" : "异性相克");
  }
  return parts.length ? parts.join("；") : undefined;
}

function relationRow(r: StemRelation | BranchRelation, kind: "stem" | "branch"): BaziStructureRow {
  const positions = r.members.map((m) => m.position);
  const note = kind === "stem" ? stemNote(r as StemRelation) : branchNote(r as BranchRelation);
  return {
    labelZh: kind === "stem" ? stemRelationLabelZh(r as StemRelation) : branchRelationLabelZh(r as BranchRelation),
    membersZh: membersZh(r.members, kind),
    sideZh: sideZh(positions),
    distanceZh: r.distance ? (DISTANCE_ZH[r.distance] ?? natalDistanceZh(positions)) : natalDistanceZh(positions),
    statusZh: statusOf(r as BranchRelation),
    ...(note ? { noteZh: note } : {}),
  };
}

export function hiddenCombineLabelZh(h: HiddenCombine): string {
  const ms = sortMembers(h.members);
  const flip = ms[0]!.position !== h.members[0]!.position;
  const pairs = h.stemPairs.map((p) => (flip ? `${p.b.stem}${p.a.stem}` : `${p.a.stem}${p.b.stem}`));
  return `${ms.map((m) => m.char).join("")}暗合（${pairs.join("、")}）`;
}

/** 一个天干带五行与十神：「辛（金，伤官）」；日柱的柱干记「日主」 */
function stemWithElementZh(dm: Stem, stem: Stem, isDayMaster = false, extra?: string): string {
  const god = isDayMaster ? "日主" : tenGod(dm, stem);
  return `${stem}（${STEM_ELEMENT[stem]}，${god}${extra ? `；${extra}` : ""}）`;
}

/**
 * 暗合一行（1.11.0 起，站长 2026-12-06 晚：写出什么合什么并带五行）：备注写两边藏干各自的五行与十神，
 * 不写五合化出的五行（合不论化：化出的五行不算原局、不当源头）。
 */
function hiddenCombineRow(h: HiddenCombine, dm: Stem): BaziStructureRow {
  const positions = h.members.map((m) => m.position);
  const [m0, m1] = h.members;
  const note = `${h.stemPairs.map((p) => `${m0!.char}中${stemWithElementZh(dm, p.a.stem, false, p.a.role)}合${m1!.char}中${stemWithElementZh(dm, p.b.stem, false, p.b.role)}`).join("；")}，合则有情`;
  // 子巳不相邻（站长 2026-12-04 定案）：暗合不作确定事实，可能论子克巳
  const statusZh = h.conditionStatus === "pending" ? "不相邻，暗合待定（或论子克巳）" : "—";
  return { labelZh: hiddenCombineLabelZh(h), membersZh: membersZh(h.members, "branch"), sideZh: sideZh(positions), distanceZh: natalDistanceZh(positions), statusZh, noteZh: h.conditionStatus === "pending" ? `${note}；${h.tentativeControl?.noteZh ?? ""}` : note };
}

/**
 * 自合一行：写出什么合什么并带五行（站长 2026-12-06 晚）——柱干与支中藏干各自的五行、十神；
 * 备注写情意（「印合伤官，合则有情」），不写五合化出的五行（合不论化：化出的五行不算原局、不当源头）。
 */
function selfCombineRow(s: SelfCombine, dm: Stem): BaziStructureRow {
  const a = selfCombineAffection(dm, s);
  return {
    labelZh: `${s.ganzhi}自合（${s.stem}${s.hiddenStem}）`,
    membersZh: `${positionZh(String(s.position), "pillar")}${s.ganzhi}：干${stemWithElementZh(dm, s.stem, s.position === "day")}合支中${stemWithElementZh(dm, s.hiddenStem, false, s.role)}`,
    sideZh: sideZh([String(s.position)]),
    distanceZh: "同柱",
    statusZh: "生效",
    noteZh: `${a.pairZh}，合则有情${a.noteZh ? `；${a.noteZh}` : ""}`,
  };
}

/**
 * 禄刃行的说法（站长 2026-12-04：格局名称只用古书标准）：
 * - 日干正禄（通行十干禄）照写宫位名，时支为「归禄」；
 * - 只按课程口径才算的禄：写「巳（丁之羊刃，按课程口径论禄）」或「按课程口径论禄」，不叫归禄；
 * - 日干羊刃在时支：写「刃在时」。
 */
export function luRenLabelZh(h: LuRenHit): string {
  if (h.type === "yangRen") return `${h.stem}见${h.branch} · 羊刃${h.stemPosition === "day" && h.branchPosition === "hour" ? "（刃在时）" : ""}`;
  if (h.courseLu) {
    const ren = yangRenOf(h.stem) === h.branch;
    return `${h.stem}见${h.branch} · 禄（${ren ? `${h.branch}是${h.stem}之羊刃，` : ""}按课程口径论禄）`;
  }
  return `${h.stem}见${h.branch} · 禄${h.luPalace ? `（${h.luPalace}）` : ""}`;
}

function luRenRow(h: LuRenHit): BaziStructureRow {
  const sp = String(h.stemPosition);
  const bp = String(h.branchPosition);
  const what = h.type === "lu" ? "禄" : "羊刃";
  return {
    labelZh: luRenLabelZh(h),
    membersZh: `${positionZh(sp, "stem")}${h.stem} · ${positionZh(bp, "branch")}${h.branch}`,
    sideZh: sideZh([sp, bp]),
    distanceZh: natalDistanceZh([sp, bp]),
    statusZh: "—",
  };
}

const TOMB_STATE_ZH: Record<string, string> = { closed: "闭", opened: "开", stirred: "动", idle: "静（未开未闭）", clashCandidate: "冲墓待定" };
const CAUSE_ZH: Record<string, string> = {
  sixClash: "冲", punishment: "刑", selfPunishment: "自刑", sixCombine: "六合", tripleCombine: "三合", halfCombine: "半合",
  archCombine: "拱", stemClash: "天干冲", entrantClash: "入库者相冲", emerged: "出字",
};
const EFFECT_ZH: Record<string, string> = { open: "开", close: "闭", stir: "动", none: "不改状态", candidate: "待定" };

function tombRow(t: TombState): BaziStructureRow {
  const pos = String(t.position);
  const stored = t.hiddenStems.map((h) => `${h.stem}${h.tenGod ? `（${h.tenGod}）` : ""}`).join("、");
  const causes = t.causes
    .filter((c) => c.effective)
    .map((c) => `${c.by.map((b) => `${positionZh(String(b.position), "甲乙丙丁戊己庚辛壬癸".indexOf(b.char) >= 0 ? "stem" : "branch")}${b.char}`).join("、")}${CAUSE_ZH[c.relation] ?? c.relation}→${EFFECT_ZH[c.effect] ?? c.effect}`);
  const parts = [`库中藏${stored}`];
  if (causes.length) parts.push(causes.join("；"));
  if (t.kindNote) parts.push(t.kindNote);
  if (t.triplePunishment) parts.push("丑戌未三刑全");
  return {
    labelZh: `${t.branch}${t.kind === "ku" ? "库" : "墓"}（${t.tombOf.join("")}之库）`,
    membersZh: `${positionZh(pos, "branch")}${t.branch}`,
    sideZh: sideZh([pos]),
    distanceZh: "—",
    statusZh: TOMB_STATE_ZH[t.state] ?? t.state,
    noteZh: parts.join("；"),
  };
}

function echoRow(f: FuyinFanyin): BaziStructureRow {
  const positions = f.members.map((m) => String(m.position));
  return {
    labelZh: `${f.pillars[0]}、${f.pillars[1]} · ${f.scopeName}${f.name}`,
    membersZh: sortMembers(f.members.map((m) => ({ position: String(m.position), char: m.char })))
      .map((m) => `${positionZh(m.position, f.scope === "stem" ? "stem" : f.scope === "branch" ? "branch" : "pillar")}${m.char}`).join(" · "),
    sideZh: sideZh(positions),
    distanceZh: natalDistanceZh(positions),
    statusZh: "—",
  };
}

const NATAL_ONLY = <T extends { members: { position: string }[] }>(list: readonly T[]) => list.filter((r) => r.members.every((m) => isNatal(String(m.position))));

const STEM_EL: Record<string, string> = { 甲: "木", 乙: "木", 丙: "火", 丁: "火", 戊: "土", 己: "土", 庚: "金", 辛: "金", 壬: "水", 癸: "水" };
const GEN_NEXT: Record<string, string> = { 木: "火", 火: "土", 土: "金", 金: "水", 水: "木" };

/**
 * 天干相冲（相克）有相生的字居中通过去：两干在原局之间（按年月日时的柱序，不含两端）有一干，
 * 其五行正是克者所生、又生被克者（如壬克丙，中间有甲乙木：壬生木、木生丙），则一路相生，不论冲克。
 */
export function stemFlowThrough(chart: Pick<BaziChart, "pillars">, r: Pick<StemRelation, "members">): boolean {
  const ms = r.members.filter((m) => isNatal(String(m.position)));
  if (ms.length !== 2) return false;
  const a = NATAL_ORDER[String(ms[0]!.position)]!;
  const b = NATAL_ORDER[String(ms[1]!.position)]!;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const ea = STEM_EL[ms[0]!.char]!;
  const eb = STEM_EL[ms[1]!.char]!;
  const names = ["year", "month", "day", "hour"] as const;
  for (let i = lo + 1; i < hi; i++) {
    const x = STEM_EL[chart.pillars[names[i]].stem]!;
    // 哪一方克哪一方都看：甲克戊（木土）之间有丙丁火即通过去
    if ((GEN_NEXT[ea] === x && GEN_NEXT[x] === eb) || (GEN_NEXT[eb] === x && GEN_NEXT[x] === ea)) return true;
  }
  return false;
}

/** 原局结构表：全部类别都列出（没有的 rows 为空） */
export function buildNatalStructure(chart: BaziChart): BaziNatalStructure {
  const n = chart.natal;
  const stems = NATAL_ONLY(n.relations.stems);
  const branches = NATAL_ONLY(n.relations.branches);
  // 表里只列在原局起作用的关系：隔两位、原局不作用的（如年支与时支的半合）不列，免得把没有力量的合当成内容。
  // 隔柱的天干相克 / 相冲不删，标「隔柱只论象」（站长 2026-12-05：只论象、不算做功）
  const acting = (r: { effective?: boolean; ineffectiveReason?: string }) => r.effective !== false || r.ineffectiveReason === "stemGap";
  // 原局两边力量相当的冲、刑、穿（站长 2026-12-06：原局不是一成不变——原局写相当，逐年看岁运偏向哪一边）
  const balanced = natalBalancedRelations(chart);
  const isBalanced = (r: BranchRelation) => balanced.some((b) => b.type === r.type && r.members.length === 2
    && r.members.every((m) => m.position === b.a.position || m.position === b.b.position));
  // 原局酉戌「以水为先、火为隐患」：原局不穿（notMet），但要列出来写清隐患（站长定向）
  const hiddenFire = (r: BranchRelation) => r.type === "harm" && (r.conditionNote === YOU_XU_HIDDEN_FIRE_NOTE || r.conditionNote === YOU_XU_WET_NOTE);
  const br = (...types: BranchRelation["type"][]) => branches.filter((r) => types.indexOf(r.type) >= 0 && (acting(r) || hiddenFire(r))).map((r) => {
    if (hiddenFire(r)) {
      const row = relationRow(r, "branch");
      const dry = r.conditionNote === YOU_XU_HIDDEN_FIRE_NOTE;
      return { ...row, labelZh: "酉戌相见", statusZh: "原局戌生酉", noteZh: dry ? "以水为先，原局不穿；火为隐患：大运流年火土到之年，戌变燥，转戌克酉（伤在酉）" : "戌旁有水，原局不穿；大运流年火土到之年，戌变燥，转戌克酉（伤在酉）" };
    }
    const row = relationRow(r, "branch");
    // 酉戌金水悬殊、金为主、水不旺（站长 2026-12-10 裁定）：原局酉穿戌，写清火土年的隐患
    if (r.type === "harm" && r.conditionStatus === "holds" && r.conditionNote?.endsWith(YOU_XU_METAL_HIDDEN_FIRE)) {
      return { ...row, noteZh: "金为主、水不旺，原局酉穿戌；火为隐患：大运流年火土到之年，戌变燥，转戌克酉（伤在酉）" };
    }
    return isBalanced(r) ? { ...row, noteZh: row.noteZh ? `${row.noteZh}；${BALANCED_NOTE_ZH}` : BALANCED_NOTE_ZH } : row;
  });
  const st = (...types: StemRelation["type"][]) => stems.filter((r) => types.indexOf(r.type) >= 0 && acting(r) && !(r.type === "stemClash" && stemFlowThrough(chart, r))).map((r) => relationRow(r, "stem"));
  const notGap2 = (positions: readonly string[]) => natalDistanceZh(positions) !== "隔两位";
  const tombRows = (n.tombStates ?? []).filter((t) => isNatal(String(t.position))).map(tombRow);
  const fallbackTombs = !tombRows.length
    ? (n.tombs ?? []).filter((t) => isNatal(String(t.position))).map((t): BaziStructureRow => ({
        labelZh: `${t.branch}库（${t.tombOf.join("")}之库）`, membersZh: `${positionZh(String(t.position), "branch")}${t.branch}`,
        sideZh: sideZh([String(t.position)]), distanceZh: "—", statusZh: "—", noteZh: `库中藏${t.stored.join("、")}`,
      }))
    : [];
  const g = (key: string, familyZh: string, titleZh: string, rows: BaziStructureRow[], emptyNoteZh?: string): BaziStructureGroup => ({ key, familyZh, titleZh, rows, ...(emptyNoteZh && !rows.length ? { emptyNoteZh } : {}) });
  return {
    groups: [
      // 先列一般看不出来的（暗合、自合），再列明面上的合。天干相克不单列：
      // 天干之间常有相生的字居中通过去（如水生木、木生火），逐对罗列相克会把没有的事写成有；相冲（四冲）照列，
      // 但两干之间有相生的字通过去时（如壬、丙之间有甲乙）不论冲。隔两位（年与时）原局不作用的关系一律不列。
      g("hiddenCombine", "暗合", "暗合", NATAL_ONLY(n.hiddenCombines ?? []).filter((h) => notGap2(h.members.map((m) => String(m.position)))).map((h) => hiddenCombineRow(h, chart.dayMaster.stem as Stem))),
      g("selfCombine", "自合", "自合", (n.selfCombines ?? []).filter((s) => isNatal(String(s.position))).map((s) => selfCombineRow(s, chart.dayMaster.stem as Stem))),
      g("stemCombine", "天干", "天干五合", st("stemCombine")),
      g("stemClash", "天干", "天干相冲", st("stemClash")),
      g("sixCombine", "地支合", "六合", br("sixCombine")),
      g("tripleCombine", "地支合", "三合 / 半合", br("tripleCombine", "halfCombine")),
      g("arch", "地支合", "拱", br("archCombine")),
      g("punishment", "刑冲穿破", "刑", br("triplePunishment", "punishment", "selfPunishment")),
      g("clash", "刑冲穿破", "冲", br("sixClash")),
      g("harm", "刑冲穿破", "穿", br("harm")),
      g("destruction", "刑冲穿破", "破", br("destruction")),
      g("luRen", "禄刃", "禄刃", (n.luRen ?? []).filter((h) => isNatal(String(h.stemPosition)) && isNatal(String(h.branchPosition))).map(luRenRow)),
      g("tomb", "墓库", "墓库及开闭", tombRows.length ? tombRows : fallbackTombs, "原局没有辰戌丑未"),
      // 空亡不列（1.11.0 起）：只作引擎内部字段，不进结构表、成文输入与报告
      g("echo", "伏吟反吟", "伏吟 / 反吟", NATAL_ONLY((n.fuyin ?? []).concat((n.fanyin ?? []).filter((f) => notGap2(f.members.map((m) => String(m.position)))))).map(echoRow)),
    ],
  };
}

/** 结构表 → 成文 payload 用的紧凑行（每类至少一行；没有的写「无」） */
export function natalStructureLinesZh(s: BaziNatalStructure): string[] {
  const out: string[] = [];
  for (const g of s.groups) {
    // 旧单存的结构表里可能还有同方一类、空亡一组：不下发（1.10.2、1.11.0 起口径调整）
    if (g.key === "directional" || g.key === "void") continue;
    if (!g.rows.length) {
      out.push(`${g.titleZh}：无${g.emptyNoteZh ? `（${g.emptyNoteZh}）` : ""}`);
      continue;
    }
    for (const r of g.rows) {
      out.push(`${g.titleZh}：${r.labelZh}｜${r.membersZh}｜${r.sideZh}｜${r.distanceZh}｜${r.statusZh}${r.noteZh ? `｜${r.noteZh}` : ""}`);
    }
  }
  return out;
}

// ─── 干支关系索引（校验用） ──────────────────────────────

/** 关系类（正文里的说法） */
export type RelationFamily = "合" | "五合" | "六合" | "半合" | "三合" | "拱" | "会" | "三会" | "半会" | "暗合" | "冲" | "克" | "刑" | "穿" | "破";
// 注：「会」「三会」「半会」只用于识别正文里的这类写法；索引里不登记同方一类，写到就查不到出处（1.10.2 起口径调整）

export type RelationIndex = {
  /** 每条已知关系：所属的关系类与成员字 */
  entries: Array<{ families: RelationFamily[]; chars: string[] }>;
  /** 已知自合的干支 */
  selfCombines: string[];
  /** 原局四个天干（年、月、日、时）：查跳柱的天干生克用（站长 2026-12-05）；旧索引没有就不查 */
  natalStems?: string[];
  /** 引擎判为不成立的得财 / 得官途径：正文不得写成能得（站长 2026-12-05） */
  falseGains?: FalseGain[];
};

export function emptyRelationIndex(): RelationIndex {
  return { entries: [], selfCombines: [] };
}

const BRANCH_FAMILIES: Record<BranchRelation["type"], RelationFamily[]> = {
  sixCombine: ["合", "六合"], halfCombine: ["合", "半合"], tripleCombine: ["合", "三合"], archCombine: ["合", "拱"],
  // 同方一类不登记（addRelationsToIndex 先剔掉），这里留空只为类型完整
  directionalCombine: [], halfDirectional: [],
  sixClash: ["冲"], triplePunishment: ["刑"], punishment: ["刑"], selfPunishment: ["刑"], harm: ["穿"], destruction: ["破"],
};

function stemFamilies(r: StemRelation): RelationFamily[] {
  if (r.type === "stemCombine") return ["合", "五合"];
  if (r.type === "stemClash") return ["冲"];
  return r.isAlsoClash ? ["克", "冲"] : ["克"];
}

/** 把一组关系登记进索引（就地修改并返回） */
export function addRelationsToIndex(
  index: RelationIndex,
  src: { relations?: RelationSet; hiddenCombines?: readonly HiddenCombine[]; selfCombines?: readonly SelfCombine[] },
): RelationIndex {
  // 运岁之间、大运自合、大运不当令一半的关系不算出处（模型据此写断语也不放行）
  for (const r of src.relations?.stems ?? []) if (!isHiddenFromWriter(r)) index.entries.push({ families: stemFamilies(r), chars: r.members.map((m) => m.char) });
  for (const r of src.relations?.branches ?? []) if (!isHiddenFromWriter(r) && !isDirectionalRelation(r)) index.entries.push({ families: BRANCH_FAMILIES[r.type] ?? [], chars: r.members.map((m) => m.char) });
  // 子巳不相邻的暗合待定，不作出处（成文不得把它写成确定的暗合）
  for (const h of src.hiddenCombines ?? []) if (!isHiddenFromWriter(h) && h.conditionStatus !== "pending") index.entries.push({ families: ["暗合"], chars: h.members.map((m) => m.char) });
  for (const s of src.selfCombines ?? []) if (!isHiddenFromWriter(s) && index.selfCombines.indexOf(s.ganzhi) < 0) index.selfCombines.push(s.ganzhi);
  return index;
}

/** 逐月事实里的关系（BaziMonthFact.relations 是引擎值的松散对象） */
export function monthRelationsOf(f: Pick<BaziMonthFact, "relations">): { relations?: RelationSet; hiddenCombines?: HiddenCombine[]; selfCombines?: SelfCombine[]; fuyin?: FuyinFanyin[]; fanyin?: FuyinFanyin[] } {
  const r = (f.relations ?? {}) as Record<string, unknown>;
  return {
    relations: r.relations as RelationSet | undefined,
    hiddenCombines: r.hiddenCombines as HiddenCombine[] | undefined,
    selfCombines: r.selfCombines as SelfCombine[] | undefined,
    fuyin: r.fuyin as FuyinFanyin[] | undefined,
    fanyin: r.fanyin as FuyinFanyin[] | undefined,
  };
}

/**
 * 全单的关系索引：原局 + 各流年（含当年当令那一半大运对原局）+（有逐月事实时）各流月。
 * 不收各步大运整柱对原局的关系（chart.luck.steps[].relationsWithNatal）：那里不分前后五年，前五年也会把运支关系当出处。
 */
export function buildRelationIndex(chart: BaziChart, years: readonly YearContext[], monthFacts: readonly BaziMonthFact[] = []): RelationIndex {
  const index = emptyRelationIndex();
  index.natalStems = (["year", "month", "day", "hour"] as const).map((k) => chart.pillars[k].ganzhi[0]!);
  index.falseGains = falseGainsOf(gainToolsFactsOf(chart));
  addRelationsToIndex(index, chart.natal);
  for (const y of years) addRelationsToIndex(index, y);
  for (const f of monthFacts) addRelationsToIndex(index, monthRelationsOf(f));
  return index;
}

/**
 * 岁运（或流月）引动的关系 → 紧凑说法，如「巳申合（水）：月支巳 · 流年支申」。
 * 给成文 payload 用（只列涉及原局以外字的关系；原局内部的见结构表）。
 * 运岁之间不作用、大运自合、大运不当令那一半的关系一律不列（见 isHiddenFromWriter）；同方一类不列（1.10.2 起口径调整）。
 */
export function externalRelationLinesZh(src: { relations?: RelationSet; hiddenCombines?: readonly HiddenCombine[]; luckSegments?: readonly LuckSegmentInfo[] }): string[] {
  const out: string[] = [];
  const ext = (ms: readonly { position: string }[]) => ms.some((m) => !isNatal(String(m.position)));
  const when = (ms: readonly { position: string; char: string }[], kind: "stem" | "branch") => luckWhenZh(ms, kind, src.luckSegments);
  for (const r of src.relations?.stems ?? []) {
    // 天干相克不下发（常有相生的字通过去，写出来就成了没有的事）；相冲照列
    if (!ext(r.members) || isHiddenFromWriter(r) || r.type === "stemControl") continue;
    const st = statusOf(r);
    out.push(`${stemRelationLabelZh(r)}：${membersZh(r.members, "stem")}${st === "生效" ? "" : `（${st}）`}${when(r.members, "stem")}`);
  }
  for (const r of src.relations?.branches ?? []) {
    if (!ext(r.members) || isHiddenFromWriter(r) || isDirectionalRelation(r)) continue;
    const st = statusOf(r);
    const taiSui = (r.taiSui === "minor" ? `（${r.type === "harm" ? (r.members.length === 2 ? harmWordZh(r.members[0]!.char, r.members[1]!.char) : "穿") : "冲"}太岁：力量小，不作重大应事）` : "")
      + (r.type === "harm" && r.harmWeight === "light" ? "（穿得轻：被穿一方在盘中弱，只算小波动）" : "");
    out.push(`${branchRelationLabelZh(r)}：${membersZh(r.members, "branch")}${st === "生效" ? "" : `（${st}）`}${taiSui}${when(r.members, "branch")}`);
  }
  for (const h of src.hiddenCombines ?? []) {
    if (!ext(h.members) || isHiddenFromWriter(h)) continue;
    const st = statusOf(h);
    out.push(`${hiddenCombineLabelZh(h)}：${membersZh(h.members, "branch")}${st === "生效" ? "" : `（${st}）`}${when(h.members, "branch")}`);
  }
  return out;
}

/**
 * 含大运字的关系在交运 / 干转支所在年只在那一段当令（引擎 1.8.1：luckSegments）：标出适用的起止，如「（大运支戌当令：2027-06-10 起）」。
 * 本年只有一段时不标。
 */
function luckWhenZh(ms: readonly { position: string; char: string }[], kind: "stem" | "branch", segs: readonly LuckSegmentInfo[] | undefined): string {
  if (!segs || segs.length < 2) return "";
  const m = ms.find((x) => x.position === "luck");
  if (!m) return "";
  const seg = segs.find((g) => g.luck && (kind === "stem" ? g.luck.stem : g.luck.branch) === m.char && (g.half === kind || g.half === "whole"));
  if (!seg) return "";
  // 已进气的同一步运跨过实交时刻，两段同字当令，不把实交日写成关系的截止日。
  if (segs.length === 2 && seg === segs[0] && seg.earlyEntry && !segs[1].earlyEntry &&
      !seg.approximate && !segs[1].approximate && seg.to && seg.to === segs[1].from &&
      seg.luck && seg.luck.step === segs[1].luck?.step && seg.half === segs[1].half) return "";
  const day = (t: string | null) => (t ? t.slice(0, 10) : null);
  const range = seg.from && seg.to
    ? (segs[0] === seg ? `至 ${day(seg.to)}` : segs[segs.length - 1] === seg ? `${day(seg.from)} 起` : `${day(seg.from)} 至 ${day(seg.to)}`)
    : "本年内一段（先后不定）";
  return `（大运${kind === "stem" ? "干" : "支"}${m.char}当令：${range}）`;
}
