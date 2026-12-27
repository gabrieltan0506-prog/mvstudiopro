/**
 * 干支关系检测（只做结构识别，不做吉凶解释）。
 *
 * 输入为一组带位置标签的柱（原局 年/月/日/时，或加上 大运、流年），
 * 输出结构化的关系列表：哪几个位置、何种关系。
 *
 * 约定：
 * - 两两关系对所有位置对逐一检测；同一字重复出现（如两个子）会分别成对列出。
 * - 三合/三会/三刑对所有三元组检测；半合/拱合/半会等两字关系同时列出，
 *   即使已构成完整三合，也不剔除（交由上层规则取舍）。
 */
import {
  BRANCHES, BRANCH_ELEMENT, HIDDEN_STEMS, STEMS, STEM_ELEMENT, controls, generates, stemYinYang,
  type Branch, type Element, type Stem,
} from "./constants";
import { youXuTerms } from "./youXuTerms";
import { DEFAULT_FORCE_RATIO, branchPartyForce, compareForce, tombPartyForce } from "./strength";

/** 关系检测中的位置标签：原局四柱，或 大运、流年（及测试中可用任意字符串） */
export type Position = "year" | "month" | "day" | "hour" | "luck" | "annual" | (string & {});

/** 带位置的柱 */
export interface PositionedPillar {
  position: Position;
  stem: Stem;
  branch: Branch;
  /**
   * 只此一半当令（1.8.1 起，大运分前后五年）：stem = 只有天干生效（前五年的大运），branch = 只有地支生效（后五年的大运）。
   * 缺省 = 干支都生效。不当令的那一半不参与任何关系、成局、墓库开闭、禄刃、根、透干等检测（取法总则第 11 条）。
   */
  only?: PillarHalf;
}

/** 柱的一半：天干或地支 */
export type PillarHalf = "stem" | "branch";

/** 该柱天干是否生效（大运后五年的运干不生效） */
export function stemActive(p: Pick<PositionedPillar, "only">): boolean {
  return p.only !== "branch";
}

/** 该柱地支是否生效（大运前五年的运支不生效） */
export function branchActive(p: Pick<PositionedPillar, "only">): boolean {
  return p.only !== "stem";
}

/**
 * 作用距离（1.2.0 起）：
 * - samePillar：同柱干支；adjacent：相邻柱；gap1：隔一柱；gap2：隔两柱（年与时）；
 * - crossLayer：成员中有原局以外的位置（大运、流年、流月等）。
 * 原局以 年 月 日 时 的柱序计算。三元组关系按成员排序后相邻两成员间的最大间隔计（链式相连），
 * 例如 年 月 时 三合 = 月与时隔一柱 → gap1。
 */
export type RelationDistance = "samePillar" | "adjacent" | "gap1" | "gap2" | "crossLayer";

/**
 * 关系口径（1.2.0 起；1.4.0 起默认 mangpai）：
 * - mangpai（默认，1.4.0 起按主体系核对）：
 *   · 三刑只论丑未戌（主体系）：三字俱全（原局任意位置，不需相邻）列「三刑」（命占三刑），不论距离；
 *     只见两字：丑未按冲（不另列刑），未戌、丑戌按刑；
 *   · 寅巳申拆开各论（主体系）：寅巳按穿、巳申按合、寅申按冲；不列寅巳申三刑；
 *   · 子卯只论破不论刑；没有自刑（主体系）；
 *   · 相破只有子卯、卯午两组（主体系）：子卯有条件，见 {@link BranchRelation.conditionStatus}；卯午 1.7.0 起相见即破；
 *   · 六穿：子未、丑午见面就穿；卯辰、申亥两字相邻（原局相邻柱）或运岁来字与原局字力量到位才穿，否则标条件不成立
 *     （notMet，effective = false）并写明原因（1.9.0 起，站长 2026-12-04 定案）；寅巳平常论木生火、寅为湿木才穿，
 *     酉戌分金水旺 / 火土燥 / 戌旁有水三种情况（1.11.0 起，站长 2026-12-06 按主体系，见 {@link yinSiCondition}、{@link youXuCondition}）；
 *   · 三合两字之「拱」按 {@link ArchMode} 判位置条件（1.8.0 起缺省 anyTwo：三合局中任意两字即成拱，含运岁来的字；
 *     站长 2026-12-04 定案。旧的「相邻或都在旺点」保留为 adjacentOrWang 选项）。
 *   · 大运与流年（流月）之间干支不互相作用（1.8.0 起，站长 2026-12-04 定案），见 {@link RelationOptions.luckAnnualInteraction}。
 *   · 卯戌六合不论化、不改两字五行，只给出 {@link BranchRelation.combineEffect}（1.6.0 起，主体系，负责人确认）。
 *   · 合化按化出的五行看（1.7.0 起，站长 2026-12-04 定案）：带合化五行的合标 {@link BranchRelation.actsAsElement}，
 *     力量计入该五行一方；十神不改、原字不换。1.11.0 起只有化成的才标（三合化成、卯戌卯弱），见 {@link combineTransforms}。
 *   · 卯午相见即破（1.7.0 起，站长 2026-12-04 定案），太寒、太多时破得重，见 {@link BranchRelation.severity}。
 * - common：引擎原有的通行口径（六破、子卯刑、辰午酉亥自刑、寅巳申 / 丑戌未 两两即刑、六害无条件），
 *   1.3.0 及以前的默认，显式传入仍可用。
 * 暗合组数另见 extras 的 hiddenCombineMode，不在此处。
 */
export type RelationProfile = "common" | "mangpai";

/** 关系口径默认值（1.4.0 起 mangpai，依据主体系） */
export const DEFAULT_RELATION_PROFILE: RelationProfile = "mangpai";

/**
 * 三合两字「拱」（申辰拱子、寅戌拱午、巳丑拱酉、亥未拱卯）的位置条件（1.4.0 起；1.8.0 起缺省 anyTwo）：
 * - anyTwo（缺省，1.8.0 起，站长 2026-12-04 定案）：三合局中任意两字（生、墓两端）即成拱，不要求相邻、不要求同在月支时支，
 *   原局隔两柱也起作用；含运岁来的字——原局 + 流年、原局 + 大运、大运 + 流年（流月同）都算。
 *   大运 + 流年这一对是「大运与流年干支不互相作用」的唯一例外（见 {@link RelationOptions.luckAnnualInteraction}）。
 *   拱出之字参与做功与合化力量的规则沿用现有实现；寅戌拱火、巳丑拱酉的旺衰条件（待判）不变。
 * - adjacentOrWang（1.4.0–1.7.0 缺省，保留可选）：两字须相邻，或都在旺点（月支、时支）；亥未见面就拱。
 *   原局字与岁运字之间（跨层）的拱在此档标「条件待判」。
 * - anyPosition：旧名，与 anyTwo 同义（保留兼容旧盘的 input.structure）。
 * 只作用于 mangpai 口径。
 */
export type ArchMode = "anyTwo" | "adjacentOrWang" | "anyPosition";
export const DEFAULT_ARCH_MODE: ArchMode = "anyTwo";

/**
 * 大运与流年（流月）之间干支是否互相作用（1.8.0 起缺省 false，站长 2026-12-04 定案）。
 *
 * false（缺省）= 不作用：
 * - 只由「大运一字 + 流年（或流月）一字」构成的两两关系——天干五合 / 相冲 / 相克，地支六合 / 半合 / 半会 / 六冲 / 刑 / 穿 / 破——
 *   照常算出、照常列出，但标 effective = false、ineffectiveReason = "luckAnnual" 并注明原因；不作为关系生效，也不计应期信号分；
 *   规则层即使 includeIneffective 也不认。
 * - 例外：拱（archCombine）——按「拱放宽」（{@link ArchMode} anyTwo），大运 + 流年两字照样成拱。
 * - 成局照算：三合 / 三会全局（含「原局两字 + 运或岁一字」，以及「大运一字 + 流年一字 + 原局一字」这类要运岁配合的）照常成立；
 *   三会须至少一字是原局的（1.10.1 起；运、岁、流月三字凑成、原局一字不占的不列），且三会只列示、不增力。
 *   不算的只是运岁两字之间的两两冲刑合穿破。三刑（丑戌未三字俱全）同理照算。
 * - 大运干支自身的自合不看（extras.detectExtrasWithExternal 标 effective = false），流年、流月的自合照看。
 * - 大运与流年（流月）之间的暗合、反吟同样标不作用；伏吟（运岁同字，岁运并临）不在此列，照常列出。
 * - 大运、流年各自与原局的作用不变；流年与流月之间不受影响。
 * true = 旧行为（1.7.0 及以前）：运岁之间照常作用。
 */
export const DEFAULT_LUCK_ANNUAL_INTERACTION = false;

/** 运岁之间不作用的原因标记 */
export type IneffectiveReason = "luckAnnual" | "luckSelfCombine" | "luckHalf" | "stemGap";

/** 隔柱天干不论做功的说明（1.10.0 起） */
export const STEM_GAP_NOTE = "隔柱只论象，不论做功（站长 2026-12-05 定案：天干做功只看相连的两柱；隔柱相合照算，相克、相冲不论做功）";

/** 大运的一半：stem = 运干、branch = 运支 */
export type LuckPart = "stem" | "branch";

/**
 * 某成员是否为大运不当令的那一半（1.8.1 起）：分运时前五年只看运干、后五年只看运支（天干管前五年、地支管后五年）。
 * parts 为当令的部分（timing.luckPartsInEffect 的 parts）；不给 parts 视为两半都看。
 */
export function isInactiveLuckMember(m: { position: Position | string; char: string }, parts?: readonly LuckPart[] | null): boolean {
  if (!parts || m.position !== "luck") return false;
  const kind: LuckPart = (STEMS as readonly string[]).indexOf(m.char) >= 0 ? "stem" : "branch";
  return parts.indexOf(kind) < 0;
}

/** 大运不当令一半不作用的说明 */
export const LUCK_HALF_NOTE = "大运分前后五年：天干管前五年、地支管后五年，此时这一半不当令，此关系列出但不生效";

/** 含大运不当令一半的关系标不生效（ineffectiveReason = luckHalf）；已因别的特别原因不生效的不改 */
export function markLuckHalf<T extends { members: RelationMember[]; effective?: boolean; ineffectiveReason?: IneffectiveReason; ineffectiveNote?: string }>(
  r: T, parts?: readonly LuckPart[] | null,
): boolean {
  if (!parts || r.ineffectiveReason) return false;
  if (!r.members.some((m) => isInactiveLuckMember(m, parts))) return false;
  r.effective = false;
  r.ineffectiveReason = "luckHalf";
  r.ineffectiveNote = LUCK_HALF_NOTE;
  return true;
}

/** 是否为「大运一字 + 流年 / 流月一字」的两两成员（运岁之间） */
export function isLuckFlowPair(members: readonly RelationMember[]): boolean {
  if (members.length !== 2) return false;
  const a = members[0].position;
  const b = members[1].position;
  const flow = (p: Position) => p === "annual" || p === "monthFlow";
  return (a === "luck" && flow(b)) || (b === "luck" && flow(a));
}

/** 冲太岁的说明（1.9.0 起） */
export const TAI_SUI_NOTE = "流年冲或穿年支（冲太岁 / 穿太岁）：力量小，不作重大应事；冲到日支或做功的字照常论（站长 2026-12-04 定案）";

/** 是否为流年支冲原局年支（冲太岁）：六冲，成员恰为 流年 与 原局年 两位 */
export function isTaiSuiClash(r: { type: string; members: readonly { position: Position | string }[] }): boolean {
  if (r.type !== "sixClash" || r.members.length !== 2) return false;
  const ps = r.members.map((m) => m.position);
  return ps.indexOf("annual") >= 0 && ps.indexOf("year") >= 0;
}

/** 是否为流年支穿（害）原局年支（穿太岁，1.9.0 起与冲太岁同样处理，站长 2026-12-04 定案） */
export function isTaiSuiHarm(r: { type: string; members: readonly { position: Position | string }[] }): boolean {
  if (r.type !== "harm" || r.members.length !== 2) return false;
  const ps = r.members.map((m) => m.position);
  return ps.indexOf("annual") >= 0 && ps.indexOf("year") >= 0;
}

/** 冲 / 穿太岁：力量小、不作重大应事（1.9.0 起） */
export function isTaiSuiMinor(r: { type: string; members: readonly { position: Position | string }[] }): boolean {
  return isTaiSuiClash(r) || isTaiSuiHarm(r);
}

/** 「穿」另称「害」的两组（产品文字写「穿（害）」，读文字时「穿」「害」「穿（害）」都认；站长 2026-12-04 定案）：子未、申亥 */
export const HARM_ALSO_HAI: ReadonlyArray<readonly [Branch, Branch]> = [["子", "未"], ["申", "亥"]];

/** 两支是否为「穿」也可称「害」的组（子未、申亥） */
export function harmAlsoHai(a: string, b: string): boolean {
  return HARM_ALSO_HAI.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
}

/** 产品文字里地支相穿的说法：子未、申亥写「穿（害）」，其余（丑午、酉戌、卯辰、寅巳）只写「穿」 */
export function harmWordZh(a: string, b: string): "穿（害）" | "穿" {
  return harmAlsoHai(a, b) ? "穿（害）" : "穿";
}

/** 穿得轻的说明 */
export const HARM_LIGHT_NOTE = "穿的轻重看力量（站长 2026-12-04 定案）：被穿一方所属五行在盘中很弱，穿只是名称，只算小波动";

/**
 * 穿的轻重（1.9.0 起，站长 2026-12-04 定案：穿的轻重看力量）。引擎没有整盘五行旺衰口径（strength 只做两方区间比较），
 * 按最简可算口径判「被穿一方所属五行在盘中很弱」：原局月令既不是该五行、也不生该五行，且原局八字（天干 + 地支本气）
 * 除被穿之字本身外该五行至多一个 → light（只算小波动）；否则 normal。
 */
export function harmWeightOf(harmed: PositionedPillar, pillars: readonly PositionedPillar[]): { weight: "light" | "normal"; note: string } {
  const el = BRANCH_ELEMENT[harmed.branch];
  const natal = pillars.filter((p) => isNatalPosition(p.position));
  const month = natal.find((p) => p.position === "month");
  const monthEl = month ? BRANCH_ELEMENT[month.branch] : null;
  const monthHelps = monthEl === el || (monthEl !== null && GENERATES_OF[monthEl] === el);
  let n = 0;
  for (const p of natal) {
    if (STEM_ELEMENT[p.stem] === el) n++;
    if (p.position !== harmed.position && BRANCH_ELEMENT[p.branch] === el) n++;
  }
  if (!monthHelps && n <= 1) return { weight: "light", note: `被穿的${harmed.branch}（${el}）在盘中弱（月令${month?.branch ?? "未知"}不帮${el}，原局另有${el}字${n}个），穿得轻，只算小波动` };
  return { weight: "normal", note: `被穿的${harmed.branch}（${el}）在盘中不弱` };
}

/** 五行相生：键生值 */
const GENERATES_OF: Readonly<Record<Element, Element>> = { 木: "火", 火: "土", 土: "金", 金: "水", 水: "木" };

/** 运岁之间不作用的说明 */
export const LUCK_ANNUAL_NOTE = "大运与流年（流月）之间干支不互相作用，此关系列出但不生效（站长 2026-12-04 定案）";

/** 关系检测选项 */
export interface RelationOptions {
  /** 关系口径（默认 mangpai，见 {@link RelationProfile}） */
  profile?: RelationProfile;
  /** 拱的位置条件（默认 anyTwo，见 {@link ArchMode}） */
  archMode?: ArchMode;
  /** 大运与流年（流月）之间干支是否互相作用（默认 false = 不作用，见 {@link DEFAULT_LUCK_ANNUAL_INTERACTION}） */
  luckAnnualInteraction?: boolean;
  /**
   * 大运当令的部分（1.8.1 起；timing.luckPartsInEffect 的 parts）。给了就把含不当令一半（运干或运支）的关系
   * 标 effective = false、ineffectiveReason = "luckHalf"（含运支参与凑成的三合 / 三会 / 三刑 / 拱）。缺省两半都看。
   */
  luckParts?: readonly LuckPart[] | null;
}

/**
 * 有条件关系的判定结果（1.4.0 起，只在 mangpai 口径的 相破 / 六穿 / 拱 上给出）：
 * - holds：成立（见面即成，或可算的条件已满足）；
 * - pending：条件待判（条件涉及力量、寒暖等引擎现有能力算不了的因素），不当作已成立；
 * - notMet：按可算的条件判不成立（此时 effective = false，关系仍列出供审计）。
 */
export type RelationConditionStatus = "holds" | "pending" | "notMet";

/** 关系成员 */
export interface RelationMember {
  position: Position;
  /** 该成员的字（天干或地支） */
  char: string;
}

/** 天干关系类型 */
export type StemRelationType = "stemCombine" | "stemClash" | "stemControl";
/** 地支关系类型 */
export type BranchRelationType =
  | "sixCombine" | "tripleCombine" | "halfCombine" | "archCombine"
  | "directionalCombine" | "halfDirectional"
  | "sixClash" | "triplePunishment" | "punishment" | "selfPunishment"
  | "harm" | "destruction";

/** 天干关系 */
export interface StemRelation {
  type: StemRelationType;
  /** 中文名：天干五合 / 天干相冲 / 天干相克 */
  name: string;
  members: RelationMember[];
  /** 五合所化五行（合化与否由上层判断） */
  element?: Element;
  /** 相克：克者位置与被克者位置 */
  controller?: Position;
  controlled?: Position;
  /** 相克双方是否同阴阳（同性相克，七杀式；异性为正官式） */
  samePolarity?: boolean;
  /** 相克同时也是天干四冲之一 */
  isAlsoClash?: boolean;
  /** 作用距离（1.2.0 起） */
  distance?: RelationDistance;
  /**
   * 是否在原局起作用（1.2.0 起）：原局内隔两柱为 false（按主体系取法：
   * 隔两柱原局不作用，要大运流年来才作用）；其余为 true。只是标注，关系照常列出。
   * 1.8.0 起：大运与流年（流月）之间的两两关系为 false（见 ineffectiveReason）。
   */
  effective?: boolean;
  /**
   * 不生效的特别原因（1.8.0 起）：luckAnnual = 大运与流年（流月）之间不互相作用；
   * stemGap（1.10.0 起）= 原局隔柱（隔一柱、隔两柱）的天干相克 / 相冲只论象、不论做功，五合不在此列
   */
  ineffectiveReason?: IneffectiveReason;
  /** 不生效原因的说明 */
  ineffectiveNote?: string;
}

/** 地支关系 */
export interface BranchRelation {
  type: BranchRelationType;
  /** 中文名 */
  name: string;
  /** 别名（如 六害 = 相穿） */
  aliases: string[];
  members: RelationMember[];
  /** 合局 / 会局五行 */
  element?: Element;
  /** 相刑方向：施刑者 → 受刑者（子卯互刑时两者皆可，记为 子 → 卯） */
  from?: Position;
  to?: Position;
  /** 细分名，如 无恩之刑 / 恃势之刑 / 无礼之刑、生旺半合 / 旺墓半合 */
  subtype?: string;
  /** 作用距离（1.2.0 起，见 {@link RelationDistance}） */
  distance?: RelationDistance;
  /**
   * 是否起作用（1.2.0 起，见 StemRelation.effective）。1.4.0 起另有两处例外：
   * conditionStatus = notMet 时为 false；mangpai 三刑全、anyTwo / anyPosition 档的拱不受隔两柱限制。
   * 1.8.0 起：大运与流年（流月）之间的两两关系（拱除外）为 false，见 ineffectiveReason。
   */
  effective?: boolean;
  /** 不生效的特别原因（1.8.0 起）：luckAnnual = 大运与流年（流月）之间不互相作用 */
  ineffectiveReason?: IneffectiveReason;
  /** 不生效原因的说明 */
  ineffectiveNote?: string;
  /** 有条件关系的判定（1.4.0 起，mangpai 口径的 相破 / 六穿 / 拱；其余关系不给） */
  conditionStatus?: RelationConditionStatus;
  /** 条件说明（成立 / 待判 / 不成立的理由） */
  conditionNote?: string;
  /** 取法依据（中性说明，不写出处） */
  basis?: string;
  /**
   * 六合的作用（1.6.0 起，只在 mangpai 口径的卯戌六合上给出；按主体系取法，负责人确认）。合照列、不论化，两字五行不变：
   * - fireBoost：卯弱——戌是火炉、卯是柴，卯戌合给戌中之火添力（与寅戌拱出午火同效）；
   * - woodControlsEarth：卯旺——按木克土论，不添火；
   * - pending：卯的强弱比不出来，按判不了处理。
   * 卯的强弱：引擎力量区间（strength.ts）比较卯（连同原局木支）与戌（库的力量由火定义），见 combineForce。
   */
  combineEffect?: CombineEffect;
  /**
   * 合化按化出的五行看（1.7.0 起，站长 2026-12-04 定案）：带合化五行（element）的合——六合、三合 / 半合 / 拱——
   * 合后当作该五行算力量（strength.branchPartyForce 把它计入该五行一方），值为该五行。
   * 三会、半会不给（1.10.1 起，站长 2026-12-06 取法裁定：三会不增力——同类的字碰面，原局是什么力量就是什么力量）。
   * 卯戌合 combineEffect = woodControlsEarth（卯旺，按木克土论）时不给；拱的位置条件不成立（notMet）时不给。
   * 十神不改、原字不换；「合为闭库、开库靠刑冲」不变。
   */
  actsAsElement?: Element;
  /**
   * 卯午破的轻重（1.7.0 起，只在 mangpai 口径的卯午相破上给出；站长 2026-12-04 定案）：卯午相见即破（conditionStatus = holds），
   * 太寒或某方太多时 heavy（破得重），否则 normal。判定见 {@link maoWuDestructionSeverity}。
   */
  severity?: DestructionSeverity;
  /**
   * 冲太岁（1.9.0 起，站长 2026-12-04 定案）：流年支冲或穿（害）原局年支时为 "minor"——力量小，不作重大应事；
   * 冲日支（自身）或做功的字照常论（由上层按字判，见 {@link TAI_SUI_NOTE}）。只是标注，关系照常列出、照常生效。
   */
  taiSui?: "minor";
  /**
   * 穿的轻重（1.9.0 起，只在 mangpai 口径、成立或待判的穿上给出；见 {@link harmWeightOf}）：light = 被穿一方所属五行在盘中很弱，
   * 只算小波动；normal = 一般。
   */
  harmWeight?: "light" | "normal";
  harmWeightNote?: string;
  /**
   * 隔一柱的合力弱（站长 2026-12-04：地支相合相邻优先）：原局隔一柱的六合 / 半合，其中一字与相邻地支另有合（六合 / 半合 / 三合；同方两字相连不算）时，
   * 相邻的优先，这一合只作轻微倾向——规则判断不当作强合用，结构表标「隔一柱，力弱」
   */
  weak?: boolean;
  weakNote?: string;
  /**
   * 不稳定的合（1.10.0 起，站长 2026-12-05 定案）：被相邻之合抢先的隔柱合（weak）里有一个字在月支（月令）时，
   * 这个字仍有力量——这一合时合时散，不写成没有；相邻的那一合才稳。只在 weak = true 时给。
   */
  unstable?: boolean;
  /** combineEffect 所据的力量比较：卯一方、戌一方的区间与倍数 k（A = 卯强，B = 戌强） */
  combineForce?: { mao: { lo: number; hi: number }; xu: { lo: number; hi: number }; k: number; result: "A" | "B" | "undetermined" };
}

/** 卯午破的轻重（见 {@link BranchRelation.severity}） */
export type DestructionSeverity = "heavy" | "normal";

/** 卯戌六合的作用（见 {@link BranchRelation.combineEffect}） */
export type CombineEffect =
  | "fireBoost" | "woodControlsEarth" | "pending"
  /** 巳申：巳火悬殊旺，制申（制不绝） / 申金悬殊旺，巳随金走（化金） / 相当，合则得到 */
  | "siControlsShen" | "siBecomesMetal" | "balancedCombine"
  /** 午未：午火悬殊旺，化成灰（两边都没了） / 未悬殊大，未让午火更热 / 相当，午生未 */
  | "ashes" | "weiHeatsWu" | "wuFeedsWei";

const BASIS_MAO_XU = "卯戌合不论化：卯弱时给戌中之火添力（戌为火炉、卯为柴，与寅戌拱出午火同效），卯旺时按木克土论；卯戌合基本不论闭库（按主体系取法，负责人确认）";

/**
 * 卯戌六合的作用（主体系，负责人确认）：比较卯一方（卯 + 原局木支，不含戌）与戌一方（库的力量，不含卯）的力量区间。
 * 卯一方明显强 → woodControlsEarth；戌一方明显强（卯弱）→ fireBoost；比不出来 → pending。
 */
export function maoXuCombineEffect(
  mao: PositionedPillar, xu: PositionedPillar, pillars: readonly PositionedPillar[], k: number = DEFAULT_FORCE_RATIO,
): { effect: CombineEffect; force: NonNullable<BranchRelation["combineForce"]>; noteZh: string } {
  // 卯戌合自身作用按 1.6.0 判法比较（不把合化的字再计入本方，免得循环）
  const fm = branchPartyForce(mao, "木", pillars, [xu.position], { combineTransform: false });
  const fx = tombPartyForce(xu, pillars, [mao.position], { combineTransform: false });
  const r = compareForce(fm, fx, k);
  const effect: CombineEffect = r === "A" ? "woodControlsEarth" : r === "B" ? "fireBoost" : "pending";
  const range = `卯一方 ${fm.lo}–${fm.hi} 对 戌一方 ${fx.lo}–${fx.hi}`;
  const noteZh = effect === "fireBoost" ? `卯弱（${range}），卯戌合给戌中之火添力`
    : effect === "woodControlsEarth" ? `卯旺（${range}），按木克土论，不添火`
      : `卯的强弱比不出来（${range}），添火与否判不了`;
  return { effect, force: { mao: { lo: fm.lo, hi: fm.hi }, xu: { lo: fx.lo, hi: fx.hi }, k, result: r }, noteZh };
}


/**
 * 巳申、午未六合（1.11.0 起，依主体系口径）：先比两边力量（地支本位口径，{@link isLopsided} 判悬殊）。
 * - 巳申：巳一方悬殊 → 巳以火制申，制不绝（申中壬护申）；申一方悬殊 → 巳随金走（化金，只此一种论化）；相当 → 合则得到，不化不制。
 * - 午未：午一方悬殊 → 化成灰，午、未两边都没了（未若是财，这一路得不到）；未一方悬殊 → 未让午火更热；相当 → 午生未。
 */
export function siShenWuWeiEffect(a: PositionedPillar, b: PositionedPillar, pillars: readonly PositionedPillar[]): { effect: CombineEffect; noteZh: string } {
  const isSiShen = (a.branch === "巳" || b.branch === "巳");
  const [x, y] = isSiShen ? (a.branch === "巳" ? [a, b] : [b, a]) : (a.branch === "午" ? [a, b] : [b, a]);
  // 比力量时一方不把对方同类的字当「生我」算进上界：午未比时未一方排除其余午、巳（火生土）；巳申比时申一方排除其余辰、戌、丑、未
  const othersOf = (bs: readonly string[], keep: PositionedPillar) => pillars.filter((p) => p.position !== keep.position && bs.indexOf(p.branch) >= 0).map((p) => p.position);
  const exX = [y.position];
  const exY = isSiShen ? [x.position, ...othersOf(["辰", "戌", "丑", "未"], y)] : [x.position, ...othersOf(["午", "巳"], y)];
  const fx = branchPartyForce(x, BRANCH_ELEMENT[x.branch], pillars, exX, { combineTransform: false });
  const fy = branchPartyForce(y, BRANCH_ELEMENT[y.branch], pillars, exY, { combineTransform: false });
  const range = `${x.branch}一方 ${fx.lo}–${fx.hi} 对 ${y.branch}一方 ${fy.lo}–${fy.hi}`;
  if (isSiShen) {
    if (isLopsided(fx, fy)) return { effect: "siControlsShen", noteZh: `巳火旺（${range}），制申（制不绝）` };
    if (isLopsided(fy, fx)) return { effect: "siBecomesMetal", noteZh: `申旺（${range}），巳随金走` };
    return { effect: "balancedCombine", noteZh: `两边相当（${range}），合则得到，不化不制` };
  }
  if (isLopsided(fx, fy)) return { effect: "ashes", noteZh: `午火太旺（${range}），午未合化成灰，两边都没了` };
  if (isLopsided(fy, fx)) return { effect: "weiHeatsWu", noteZh: `未大（${range}），未让午火更热` };
  return { effect: "wuFeedsWei", noteZh: `两边相当（${range}），午生未` };
}

/** 全部关系 */
export interface RelationSet {
  stems: StemRelation[];
  branches: BranchRelation[];
}

// ---------------- 关系表（导出供测试穷举） ----------------

/** 天干五合 */
export const STEM_COMBINES: ReadonlyArray<readonly [Stem, Stem, Element]> = [
  ["甲", "己", "土"], ["乙", "庚", "金"], ["丙", "辛", "水"], ["丁", "壬", "木"], ["戊", "癸", "火"],
];
/** 天干四冲（甲庚、乙辛、丙壬、丁癸；戊己居中无冲） */
export const STEM_CLASHES: ReadonlyArray<readonly [Stem, Stem]> = [
  ["甲", "庚"], ["乙", "辛"], ["丙", "壬"], ["丁", "癸"],
];
/**
 * 地支六合。午未合：多数书作“合土”（亦有作“合火”或“日月合”），此处取 土。
 */
export const BRANCH_SIX_COMBINES: ReadonlyArray<readonly [Branch, Branch, Element]> = [
  ["子", "丑", "土"], ["寅", "亥", "木"], ["卯", "戌", "火"],
  ["辰", "酉", "金"], ["巳", "申", "水"], ["午", "未", "土"],
];
/** 地支三合局：[长生, 帝旺, 墓库, 五行] */
export const BRANCH_TRIPLE_COMBINES: ReadonlyArray<readonly [Branch, Branch, Branch, Element]> = [
  ["申", "子", "辰", "水"], ["亥", "卯", "未", "木"], ["寅", "午", "戌", "火"], ["巳", "酉", "丑", "金"],
];
/** 地支三会方 */
export const BRANCH_DIRECTIONAL: ReadonlyArray<readonly [Branch, Branch, Branch, Element]> = [
  ["寅", "卯", "辰", "木"], ["巳", "午", "未", "火"], ["申", "酉", "戌", "金"], ["亥", "子", "丑", "水"],
];
/** 地支六冲 */
export const BRANCH_CLASHES: ReadonlyArray<readonly [Branch, Branch]> = [
  ["子", "午"], ["丑", "未"], ["寅", "申"], ["卯", "酉"], ["辰", "戌"], ["巳", "亥"],
];
/** 三刑组：[字1, 字2, 字3, 名]；组内 a 刑 b、b 刑 c、c 刑 a */
export const BRANCH_TRIPLE_PUNISHMENTS: ReadonlyArray<readonly [Branch, Branch, Branch, string]> = [
  ["寅", "巳", "申", "无恩之刑"],
  ["丑", "戌", "未", "恃势之刑"],
];
/** 子卯相刑（无礼之刑） */
export const BRANCH_ZI_MAO_PUNISHMENT: readonly [Branch, Branch] = ["子", "卯"];
/** 自刑：辰辰、午午、酉酉、亥亥 */
export const BRANCH_SELF_PUNISHMENT: readonly Branch[] = ["辰", "午", "酉", "亥"];
/** 六害（盲派称“穿”） */
export const BRANCH_HARMS: ReadonlyArray<readonly [Branch, Branch]> = [
  ["子", "未"], ["丑", "午"], ["寅", "巳"], ["卯", "辰"], ["申", "亥"], ["酉", "戌"],
];
/** 六破 */
export const BRANCH_DESTRUCTIONS: ReadonlyArray<readonly [Branch, Branch]> = [
  ["子", "酉"], ["卯", "午"], ["辰", "丑"], ["未", "戌"], ["寅", "亥"], ["巳", "申"],
];
/** mangpai 口径的相破（不分方向）：只有子卯、卯午两组（主体系明说只有两组） */
export const BRANCH_DESTRUCTIONS_MANGPAI: ReadonlyArray<readonly [Branch, Branch]> = [
  ["子", "卯"], ["卯", "午"],
];
/** mangpai 口径下两字即刑的组：丑戌、未戌（丑未按冲，主体系） */
export const BRANCH_PAIR_PUNISHMENTS_MANGPAI: ReadonlyArray<readonly [Branch, Branch]> = [
  ["丑", "戌"], ["戌", "未"],
];
/** mangpai 口径见面就穿的两组（主体系：无条件相穿） */
export const BRANCH_HARMS_UNCONDITIONAL: ReadonlyArray<readonly [Branch, Branch]> = [["子", "未"], ["丑", "午"]];
/**
 * mangpai 口径有条件相穿（主体系）：[可穿者, 被穿者, 条件说明]。
 * 方向按主体系：巳永不穿寅、亥永不穿申；酉戌视燥湿而定。
 * 1.9.0 起（站长 2026-12-04 定案）：卯辰、申亥按 {@link BRANCH_HARMS_ADJACENT_OR_FORCE} 判（两字相邻或力量到位才穿）；
 * 1.11.0 起（站长 2026-12-06 按主体系）：寅巳见 {@link yinSiCondition}；酉戌见 {@link youXuCondition}（1.10.0 的「水有分量照穿」作废）。
 */
export const BRANCH_HARMS_CONDITIONAL: ReadonlyArray<readonly [Branch, Branch, string]> = [
  ["寅", "巳", "平常论木生火、不穿；寅为湿木（旁有水）或木火极旺极燥才穿，巳不穿寅"],
  ["卯", "辰", "须卯极旺、辰极弱才穿，基本不穿"],
  ["申", "亥", "须申极旺、亥弱才穿，亥不穿申，基本不穿"],
  ["酉", "戌", "燥则戌克酉、戌旁有水则戌生酉、金水旺才酉穿戌"],
];
/**
 * 两字相邻或力量到位才穿的三组（1.9.0 起，站长 2026-12-04 定案）：[可穿者, 被穿者]。
 * - 原局两字：相邻柱即穿（conditionStatus = holds）；隔柱不穿（notMet，effective = false）。
 * - 运岁来的字与原局字（跨层）：按引擎力量口径（strength.branchPartyForce + compareForce，倍数 k 缺省 1.5）比，
 *   可穿者一方明显强为力量到位（holds）；被穿者一方强或比不出来为不穿（notMet）。
 */
export const BRANCH_HARMS_ADJACENT_OR_FORCE: ReadonlyArray<readonly [Branch, Branch]> = [["卯", "辰"], ["申", "亥"]];

/**
 * 寅巳、卯辰、申亥相穿的条件（1.9.0 起，站长 2026-12-04 定案：两字相邻，或力量到位）。
 * x 为可穿者、y 为被穿者；pillars 为参与检测的全部柱（力量只计原局字，岁运字本身不计分）。
 */
export function harmAdjacentOrForce(
  x: PositionedPillar, y: PositionedPillar, pillars: readonly PositionedPillar[], k: number = DEFAULT_FORCE_RATIO,
): { status: RelationConditionStatus; note: string } {
  const d = pillarDistance(x.position, y.position);
  if (d !== "crossLayer") {
    return d === "adjacent"
      ? { status: "holds", note: `${x.branch}${y.branch}相邻，按穿论` }
      : { status: "notMet", note: `${x.branch}${y.branch}在原局不相邻，不穿` };
  }
  const fx = branchPartyForce(x, BRANCH_ELEMENT[x.branch], pillars, [y.position]);
  const fy = branchPartyForce(y, BRANCH_ELEMENT[y.branch], pillars, [x.position]);
  const r = compareForce(fx, fy, k);
  const range = `${x.branch}一方 ${fx.lo}–${fx.hi} 对 ${y.branch}一方 ${fy.lo}–${fy.hi}`;
  if (r === "A") return { status: "holds", note: `运岁来字与原局字力量到位（${range}），${x.branch}穿${y.branch}` };
  return { status: "notMet", note: r === "B" ? `${y.branch}一方力量更强（${range}），不穿` : `力量比不出来（${range}），不论力量到位，不穿` };
}
/**
 * 原局水方的力量下界（1.10.0 起）：以原局的水支（亥、子）为锚，按 {@link branchPartyForce} 算（含合化为水的原局地支）；
 * 没有水支时，以能与别的原局地支合化为水的字为锚。取各锚下界的最大值；没有水、也没有合化为水的字为 0。
 */
export function natalWaterForceLo(pillars: readonly PositionedPillar[]): number {
  const natal = pillars.filter((p) => isNatalPosition(p.position) && branchActive(p));
  let best = 0;
  for (const p of natal) {
    if (BRANCH_ELEMENT[p.branch] === "水") best = Math.max(best, branchPartyForce(p, "水", pillars).lo);
  }
  if (best > 0) return best;
  for (const p of natal) {
    const f = branchPartyForce(p, "水", pillars);
    if (f.members.some((m) => m.via === "combine" && m.bound === "lo")) best = Math.max(best, f.lo);
  }
  return best;
}

/**
 * 力量悬殊（特别旺 / 特别弱；依主体系口径，地支本位权重：月 50、时 48、年 1、日 1）：
 * 强的一方下界含旺点（≥ {@link LOPSIDED_STRONG_MIN}），弱的一方上界只有年、日支（≤ {@link LOPSIDED_WEAK_MAX}）。其余都算相当。
 */
export const LOPSIDED_STRONG_MIN = 48;
export const LOPSIDED_WEAK_MAX = 2;
export function isLopsided(strong: { lo: number }, weak: { hi: number }): boolean {
  return strong.lo >= LOPSIDED_STRONG_MIN && weak.hi <= LOPSIDED_WEAK_MAX;
}

/** 两党合计（同一个锚字只算一次） */
function sumParty(anchor: PositionedPillar, a: { lo: number; hi: number }, b: { lo: number; hi: number }, pillars: readonly PositionedPillar[]): { lo: number; hi: number } {
  void pillars;
  const self = isNatalPosition(anchor.position) ? (BRANCH_POSITION_WEIGHT_LOCAL[anchor.position as string] ?? 0) : 0;
  return { lo: a.lo + b.lo - self, hi: a.hi + b.hi - self };
}
const BRANCH_POSITION_WEIGHT_LOCAL: Record<string, number> = { year: 1, month: 50, day: 1, hour: 48 };

const isWaterBranch = (b: string) => b === "亥" || b === "子" || b === "辰";
const isWaterStem = (s: string) => s === "壬" || s === "癸";
const isFireBranch = (b: string) => b === "巳" || b === "午";
const isFireStem = (s: string) => s === "丙" || s === "丁";

/** 某柱「旁边」的字：本柱天干，相邻柱（原局）的天干与地支；岁运来的字只看本柱天干 */
function besideChars(p: PositionedPillar, pillars: readonly PositionedPillar[]): { stems: string[]; branches: string[] } {
  const stems = [p.stem as string];
  const branches: string[] = [];
  if (isNatalPosition(p.position)) {
    for (const q of pillars) {
      if (!isNatalPosition(q.position) || q.position === p.position || pillarDistance(p.position, q.position) !== "adjacent") continue;
      stems.push(q.stem);
      branches.push(q.branch);
    }
  }
  return { stems, branches };
}

/**
 * 岁运的水（依主体系口径：亥子丑为水运——走亥子丑这几年即水变旺）：当令的大运或流年地支是亥、子、丑，或当令的大运天干是壬癸（壬癸运）；
 * 流年天干壬癸单独不算水年。大运与流年各自只看当令的一半。
 */
function externalWater(pillars: readonly PositionedPillar[]): boolean {
  return pillars.some((q) => !isNatalPosition(q.position) && (
    (branchActive(q) && (q.branch === "亥" || q.branch === "子" || q.branch === "丑"))
    || (q.position === "luck" && stemActive(q) && isWaterStem(q.stem))));
}

/**
 * 岁运带火土（戌变燥）：除正在判的那一柱之外，当令的大运或流年地支是巳午未戌，或天干是丙丁；大运不当令的那一半不算；
 * 同年岁运有水（见 externalWater）时不算——水旺的年份仍是戌生酉。
 */
function externalFireEarth(pillars: readonly PositionedPillar[], self: PositionedPillar): boolean {
  if (externalWater(pillars)) return false;
  return pillars.some((q) => !isNatalPosition(q.position) && q.position !== self.position && (
    (branchActive(q) && (isFireBranch(q.branch) || q.branch === "未" || q.branch === "戌")) || (stemActive(q) && isFireStem(q.stem))));
}

/**
 * 岁运火土、而且不带湿气（酉戌金水悬殊、金为主时用；依主体系口径）：在 {@link externalFireEarth} 的基础上，
 * 岁运来的戌、未本柱天干是壬癸的（湿土，如壬戌）不当火土；
 * 正在判的戌若是岁运来的（站长 2026-12-10 裁定）：本柱天干不是壬癸（甲戌、庚戌、戊戌、丙戌等）就是火土到，
 * 与原局的戌这一年转戌克酉方向一致（同一年两个戌不出现相反方向）。
 * 岁运有水（{@link externalWater}）的年份不论火土。
 */
function externalDryFireEarth(pillars: readonly PositionedPillar[], self: PositionedPillar): boolean {
  if (externalWater(pillars)) return false;
  if (!isNatalPosition(self.position)) return !(stemActive(self) && isWaterStem(self.stem));
  return pillars.some((q) => !isNatalPosition(q.position) && q.position !== self.position && (
    (branchActive(q) && (isFireBranch(q.branch) || ((q.branch === "未" || q.branch === "戌") && !(stemActive(q) && isWaterStem(q.stem)))))
    || (stemActive(q) && isFireStem(q.stem))));
}

/**
 * 金水悬殊靠的是不是水（站长 2026-12-10 裁定，依主体系口径）：原局月支或时支是亥、子（水在旺点），
 * 或戌旁挨水（戌本柱天干壬癸，或相邻柱有子、亥、辰、壬、癸；岁运来的戌只看本柱天干）→ 靠水；否则靠金。
 */
function lopsidedByWater(xu: PositionedPillar, pillars: readonly PositionedPillar[]): string | null {
  const waterWang = pillars.some((p) => isNatalPosition(p.position) && (p.position === "month" || p.position === "hour")
    && branchActive(p) && (p.branch === "亥" || p.branch === "子"));
  if (waterWang) return "水在旺点";
  const near = besideChars(xu, pillars);
  return near.stems.some(isWaterStem) || near.branches.some(isWaterBranch) ? "戌旁有水" : null;
}

/** 金水悬殊、金为主、原局水不旺时的隐患说法（原局酉穿戌；岁运火土到之年转戌克酉） */
export const YOU_XU_METAL_HIDDEN_FIRE = "火为隐患：大运流年火土一到，戌变燥，转戌克酉（伤在酉）";

/** 原局既燥、戌旁又有水（以水为先）时的说明：原局戌生酉，燥火是隐患 */
export const YOU_XU_HIDDEN_FIRE_NOTE = "原局以水为先，戌生酉，不论穿；火为隐患：大运流年火土一到，戌变燥，转戌克酉（伤在酉）";
/** 戌旁有水、不燥：戌生酉 */
export const YOU_XU_WET_NOTE = "戌旁有水，戌生酉，相生不论穿";

/**
 * 酉戌相见（1.11.0 起，依主体系口径；1.10.0 的「盘里水有分量照穿」与水方门槛作废），由上往下判：
 * ① 金水悬殊：酉一方（金与原局的水）对戌一方（戌中之火与土）力量悬殊（{@link isLopsided}）→ 酉穿戌，灭戌中之火（伤在戌）；
 *    站长 2026-12-10 裁定（依主体系口径）分开看：靠水（{@link lopsidedByWater}：水在月支或时支，或戌旁挨水）照旧酉穿戌；
 *    靠金、原局水不旺的，岁运火土到（{@link externalDryFireEarth}）→ 戌变燥，转戌克酉（holds，reverse，伤在酉），
 *    原局的戌本柱或相邻柱天干带丙丁（旁边挨火）的，原局就戌克酉（伤在酉）；其余原局的戌平时照酉穿戌，说明里带隐患（{@link YOU_XU_METAL_HIDDEN_FIRE}）；
 * ② 戌旁有水：本柱天干壬癸，或相邻柱有子、亥、辰、壬、癸（岁运来的戌只看本柱天干），或岁运有水（{@link externalWater}）
 *    → 以水为先，戌生酉，不论穿（notMet）；戌旁又挨火、或戌一方悬殊（原局既燥又有水）的，燥火写成隐患（{@link YOU_XU_HIDDEN_FIRE_NOTE}）；
 *    这一年（这一段）岁运带火土（{@link externalFireEarth}，不算正在判的戌自己）→ 戌变燥，转戌克酉（holds，reverse，伤在酉）；
 * ③ 火土燥：戌旁挨火（本柱天干丙丁，或相邻柱有巳、午、丙、丁；岁运来的戌只看本柱天干），或戌一方对酉一方悬殊，
 *    或岁运带火土 → 戌克酉，按穿论、伤在酉（reverse）；
 * ④ 力量相当、旁无水也无火 → 论相生，不穿（notMet）。
 */
export function youXuCondition(
  you: PositionedPillar, xu: PositionedPillar, pillars: readonly PositionedPillar[],
): { status: RelationConditionStatus; note: string; reverse?: boolean } {
  // 比悬殊时：湿土辰、丑两边都不计（辰算「戌旁有水」的一种，辰戌冲还降戌中火性）；燥土未归戌一方，不进酉一方上界
  const others = (bs: readonly string[]) => pillars.filter((p) => p.position !== you.position && p.position !== xu.position && bs.indexOf(p.branch) >= 0).map((p) => p.position);
  const wetEarth = others(["辰", "丑"]);
  const youSide = sumParty(you, branchPartyForce(you, "金", pillars, [xu.position, ...wetEarth, ...others(["未"])]), branchPartyForce(you, "水", pillars, [xu.position, ...wetEarth, ...others(["未"])]), pillars);
  // 戌一方只计火（戌中之火的一党）与燥土未、戌
  const xuSide = sumParty(xu, tombPartyForce(xu, pillars, [you.position, ...wetEarth]), branchPartyForce(xu, "土", pillars, [you.position, ...wetEarth]), pillars);
  const range = `酉一方 ${youSide.lo}–${youSide.hi} 对 戌一方 ${xuSide.lo}–${xuSide.hi}`;
  if (isLopsided(youSide, xuSide)) {
    // 站长 2026-12-10 裁定（依主体系口径）：金水悬殊要分开看靠水还是靠金
    // 靠水（水在月支或时支，或戌旁挨水）：岁运火土年也照旧酉穿戌
    const byWater = lopsidedByWater(xu, pillars);
    if (byWater) return { status: "holds", note: `金水旺、酉强戌弱（${range}），水为主（${byWater}），酉穿戌，灭戌中之火` };
    // 靠金、原局水不旺，原局的戌本柱或相邻柱天干带丙丁（旁边挨火）：戌克酉（论穿），伤在酉
    if (isNatalPosition(xu.position) && besideChars(xu, pillars).stems.some(isFireStem)) {
      return { status: "holds", reverse: true, note: `金水旺、酉强戌弱（${range}），金为主、水不旺；戌旁挨火，戌克酉（论穿），伤在酉` };
    }
    // 靠金、原局水不旺：岁运火土到（不带湿气），戌变燥，转戌克酉，伤在酉——与原局戌生酉「火为隐患」同一套写法
    if (externalDryFireEarth(pillars, xu)) {
      return { status: "holds", reverse: true, note: `金水旺、酉强戌弱（${range}），金为主、水不旺；岁运火土到，戌变燥，转戌克酉（论穿），伤在酉` };
    }
    // 原局的戌：平时酉穿戌，火土年是隐患；岁运来的戌走到这里只剩水年（本柱壬癸已按靠水），照酉穿戌
    return isNatalPosition(xu.position)
      ? { status: "holds", note: `金水旺、酉强戌弱（${range}），金为主、水不旺，酉穿戌，灭戌中之火；${YOU_XU_METAL_HIDDEN_FIRE}` }
      : { status: "holds", note: `金水旺、酉强戌弱（${range}），金为主、水不旺，酉穿戌，灭戌中之火` };
  }
  const near = besideChars(xu, pillars);
  const wetBeside = near.stems.some(isWaterStem) || near.branches.some(isWaterBranch);
  const dry = near.stems.some(isFireStem) || near.branches.some(isFireBranch) || isLopsided(xuSide, youSide);
  const extWet = externalWater(pillars);
  const fire = externalFireEarth(pillars, xu);
  if (wetBeside || extWet) {
    if (fire) return { status: "holds", reverse: true, note: `戌旁有水，平时戌生酉；岁运火土到，戌变燥，转戌克酉（论穿），伤在酉（${range}）` };
    if (!wetBeside) return { status: "notMet", note: "岁运走水，戌生酉，相生不论穿" };
    // 「原局以水为先、火为隐患」只说原局的戌；岁运来的戌本柱有水，照戌生酉写
    if (!isNatalPosition(xu.position)) return { status: "notMet", note: "戌本柱有水，戌生酉，相生不论穿" };
    return dry ? { status: "notMet", note: YOU_XU_HIDDEN_FIRE_NOTE } : { status: "notMet", note: YOU_XU_WET_NOTE };
  }
  if (dry || fire) return { status: "holds", reverse: true, note: `火土燥（${range}${fire ? "，岁运带火土" : ""}），戌克酉（论穿），伤在酉` };
  return { status: "notMet", note: `力量相当、旁边无水也无火（${range}），论相生，不穿` };
}

/**
 * 寅巳相见（1.11.0 起，依主体系口径与站长裁定）：平常论寅木生巳火，不穿；巳永远不穿寅。只有两种情形论寅穿巳（伤在巳）：
 * - 湿木：寅旁有水（本柱天干或相邻柱有壬、癸、子、亥；岁运来的寅只看本柱天干），且原局的水在月支或时支；
 * - 极燥：原局的木、火两方都占月支或时支，且原局没有水（天干壬癸、地支亥子都没有）。
 * 其余论木生火，不穿（notMet）。
 */
export function yinSiCondition(yin: PositionedPillar, si: PositionedPillar, pillars: readonly PositionedPillar[]): { status: RelationConditionStatus; note: string } {
  void si;
  const natal = pillars.filter((q) => isNatalPosition(q.position));
  const near = besideChars(yin, pillars);
  const wetNear = near.stems.some(isWaterStem) || near.branches.some((b) => b === "亥" || b === "子");
  const wang = natal.filter((q) => q.position === "month" || q.position === "hour");
  const waterWang = wang.some((q) => BRANCH_ELEMENT[q.branch] === "水");
  const hasWater = natal.some((q) => q.branch === "亥" || q.branch === "子" || isWaterStem(q.stem));
  const veryDry = !hasWater && wang.some((q) => BRANCH_ELEMENT[q.branch] === "木") && wang.some((q) => BRANCH_ELEMENT[q.branch] === "火");
  if (wetNear && waterWang) return { status: "holds", note: "寅旁有水、水在旺点，寅为湿木，寅穿巳（伤在巳）" };
  if (veryDry) return { status: "holds", note: "木火都占旺点、原局无水，极燥，寅穿巳（伤在巳）" };
  return { status: "notMet", note: "寅木生巳火，不穿" };
}

/** 拱：三合两端拱中神 [字1, 字2, 拱出之中神, 五行]（主体系） */
export const BRANCH_ARCHES: ReadonlyArray<readonly [Branch, Branch, Branch, Element]> = [
  ["申", "辰", "子", "水"], ["亥", "未", "卯", "木"], ["寅", "戌", "午", "火"], ["巳", "丑", "酉", "金"],
];
/** 旺点：月支、时支（主体系） */
const WANG_POSITIONS: readonly string[] = ["month", "hour"];

const BASIS_PUNISH = "按主体系取法：三刑只论丑未戌；丑未按冲，未戌、丑戌按刑；三字俱全为命占三刑，不需相邻";
const BASIS_PO = "按主体系取法：相破只有子卯、卯午两组；子卯平时论相生，太寒、太多才成破；卯午相见即破，太寒、太多时破得重（站长 2026-12-04 定案）";
const BASIS_HARM = "按主体系取法：子未、丑午见面就穿；卯辰、申亥两字相邻或力量到位才穿（站长 2026-12-04 定案）；寅巳平常论木生火，寅为湿木或木火极燥才穿；酉戌分情况：金水旺酉穿戌，火土燥戌克酉，戌旁有水戌生酉（站长 2026-12-06 定案）";
const BASIS_ARCH = "三合局中任意两字即成拱，不要求相邻或同在月支时支，含运岁来的字（站长 2026-12-04 定案，缺省 anyTwo）；旧口径「两字相邻或都在旺点、亥未见面就拱」保留为 adjacentOrWang 选项";

/** 冬令（局寒的月令）：亥子丑 */
const WINTER_MONTHS: readonly Branch[] = ["亥", "子", "丑"];

/**
 * 卯午破的轻重（1.7.0 起，站长 2026-12-04 定案：卯午相见即破；太寒或某方太多时破得重）。
 * 寒 / 多沿用原有「太寒、太多才成破」的两项，引擎按以下可算口径判（工程口径，待站长确认）：
 * - 太多：参与检测的各柱（原局 + 岁运）里卯或午出现两个及以上；
 * - 太寒：原局月令在亥子丑，且原局火字（丙丁巳午）合计不超过一个。
 */
export function maoWuDestructionSeverity(all: readonly PositionedPillar[]): { severity: DestructionSeverity; note: string } {
  const pillars = all.filter(branchActive);
  const count = (b: Branch) => pillars.filter((p) => p.branch === b).length;
  const reasons: string[] = [];
  const many = [count("卯") >= 2 ? `卯有${count("卯")}个` : "", count("午") >= 2 ? `午有${count("午")}个` : ""].filter(Boolean);
  if (many.length) reasons.push(`太多（${many.join("、")}）`);
  const natal = pillars.filter((p) => isNatalPosition(p.position));
  const month = natal.find((p) => p.position === "month")?.branch;
  if (month && WINTER_MONTHS.indexOf(month) >= 0) {
    let fire = 0;
    for (const p of natal) {
      if (p.stem === "丙" || p.stem === "丁") fire++;
      if (p.branch === "巳" || p.branch === "午") fire++;
    }
    if (fire <= 1) reasons.push(`局寒（生在${month}月，原局火字仅${fire}个）`);
  }
  return reasons.length
    ? { severity: "heavy", note: `卯午相见即破；${reasons.join("、")}，破得重` }
    : { severity: "normal", note: "卯午相见即破；不太寒、两方不多，按一般论" };
}

/** mangpai 相破的条件判定（pillars 中位置为 month 的柱视为原局月令） */
function destructionCondition(
  pillars: readonly PositionedPillar[], A: Branch, B: Branch,
): { status: RelationConditionStatus; note: string; severity?: DestructionSeverity } {
  const monthBranch = pillars.find((p) => p.position === "month")?.branch;
  if (samePair(A, B, "子", "卯")) {
    if (monthBranch === "卯") return { status: "notMet", note: "生在卯月，子卯基本不破（论子生卯）" };
    return { status: "pending", note: "子卯平时论子生卯；水太多、太寒才成破，寒暖多寡待判" };
  }
  const sv = maoWuDestructionSeverity(pillars);
  return { status: "holds", note: sv.note, severity: sv.severity };
}

/** 拱的条件判定 */
function archCondition(
  a: PositionedPillar, b: PositionedPillar, mid: Branch, mode: ArchMode, monthBranch: Branch | undefined,
): { status: RelationConditionStatus; note: string; anyPos: boolean } {
  const pair = [a.branch, b.branch];
  const isHaiWei = pair.includes("亥") && pair.includes("未");
  const natalPair = isNatalPosition(a.position) && isNatalPosition(b.position);
  if (mode === "adjacentOrWang" && !isHaiWei) {
    if (!natalPair) return { status: "pending", note: "原局字与岁运字之间的拱，保守档下位置条件待判", anyPos: false };
    const adjacent = pillarDistance(a.position, b.position) === "adjacent";
    const bothWang = WANG_POSITIONS.includes(a.position) && WANG_POSITIONS.includes(b.position);
    if (!adjacent && !bothWang) return { status: "notMet", note: "两字既不相邻、也不都在旺点（月支、时支），保守档不拱", anyPos: false };
  }
  const anyPos = mode !== "adjacentOrWang" || isHaiWei;
  if (mid === "午") return { status: "pending", note: "寅戌拱火须原局火较旺、不湿不寒，否则只取象，待判", anyPos };
  if (mid === "酉") {
    const chouPos = a.branch === "丑" ? a.position : b.position;
    const siPos = a.branch === "巳" ? a.position : b.position;
    if (chouPos === "month" && siPos !== "month" && monthBranch === "丑") return { status: "holds", note: "丑在月令、巳不在令，巳丑拱酉成立", anyPos };
    return { status: "pending", note: "巳丑拱酉须丑旺巳弱（最好丑在月令、巳不在令），力量待判", anyPos };
  }
  return { status: "holds", note: mode !== "adjacentOrWang" ? "三合任意两字即成拱" : isHaiWei ? "亥未见面就拱" : "位置条件满足", anyPos };
}

/** 原局柱序（年 0、月 1、日 2、时 3） */
const NATAL_ORDER: Record<string, number> = { year: 0, month: 1, day: 2, hour: 3 };

/** 是否原局四柱的位置 */
export function isNatalPosition(p: Position): boolean {
  return Object.prototype.hasOwnProperty.call(NATAL_ORDER, p);
}

const GAP_NAME: RelationDistance[] = ["samePillar", "adjacent", "gap1", "gap2"];

/** 两个位置之间的作用距离 */
export function pillarDistance(a: Position, b: Position): RelationDistance {
  if (!isNatalPosition(a) || !isNatalPosition(b)) return "crossLayer";
  return GAP_NAME[Math.abs(NATAL_ORDER[a] - NATAL_ORDER[b])];
}

/** 一组成员的作用距离（三元组按链式相连的最大间隔） */
export function relationDistance(members: readonly RelationMember[]): RelationDistance {
  if (members.some((m) => !isNatalPosition(m.position))) return "crossLayer";
  const idx = members.map((m) => NATAL_ORDER[m.position]).sort((x, y) => x - y);
  let gap = 0;
  for (let i = 1; i < idx.length; i++) gap = Math.max(gap, idx[i] - idx[i - 1]);
  return GAP_NAME[gap];
}

/** 某距离在原局是否起作用：隔两柱不作用（主体系定论），其余起作用 */
export function isDistanceEffective(d: RelationDistance): boolean {
  return d !== "gap2";
}

function withDistance<T extends { members: RelationMember[]; distance?: RelationDistance; effective?: boolean }>(r: T): T {
  const distance = relationDistance(r.members);
  r.distance = distance;
  r.effective = isDistanceEffective(distance);
  return r;
}

function samePair<T>(a: T, b: T, x: T, y: T): boolean {
  return (a === x && b === y) || (a === y && b === x);
}

// ---------------- 检测 ----------------

/** 天干两两关系 */
export function detectStemRelations(all: readonly PositionedPillar[], opts: RelationOptions = {}): StemRelation[] {
  const pillars = all.filter(stemActive);
  const out: StemRelation[] = [];
  for (let i = 0; i < pillars.length; i++) {
    for (let j = i + 1; j < pillars.length; j++) {
      const a = pillars[i];
      const b = pillars[j];
      const members = [
        { position: a.position, char: a.stem },
        { position: b.position, char: b.stem },
      ];
      for (const [x, y, el] of STEM_COMBINES) {
        if (samePair(a.stem, b.stem, x, y)) out.push({ type: "stemCombine", name: "天干五合", members, element: el });
      }
      let isClash = false;
      for (const [x, y] of STEM_CLASHES) {
        if (samePair(a.stem, b.stem, x, y)) {
          isClash = true;
          out.push({ type: "stemClash", name: "天干相冲", members });
        }
      }
      const ea = STEM_ELEMENT[a.stem];
      const eb = STEM_ELEMENT[b.stem];
      const samePolarity = stemYinYang(a.stem) === stemYinYang(b.stem);
      if (controls(ea, eb)) {
        out.push({ type: "stemControl", name: "天干相克", members, controller: a.position, controlled: b.position, samePolarity, isAlsoClash: isClash });
      } else if (controls(eb, ea)) {
        out.push({ type: "stemControl", name: "天干相克", members, controller: b.position, controlled: a.position, samePolarity, isAlsoClash: isClash });
      }
    }
  }
  const luckAnnual = opts.luckAnnualInteraction ?? DEFAULT_LUCK_ANNUAL_INTERACTION;
  const mangpai = (opts.profile ?? DEFAULT_RELATION_PROFILE) === "mangpai";
  return out.map((r) => {
    withDistance(r);
    // 隔柱的天干（站长 2026-12-05 定案）：原局隔一柱、隔两柱的相克 / 相冲只论象，不论做功；五合照旧
    if (mangpai && r.type !== "stemCombine" && (r.distance === "gap1" || r.distance === "gap2")) {
      r.effective = false;
      r.ineffectiveReason = "stemGap";
      r.ineffectiveNote = STEM_GAP_NOTE;
    }
    if (!luckAnnual) markLuckFlow(r);
    markLuckHalf(r, opts.luckParts);
    return r;
  });
}

/** 运岁之间（大运一字 + 流年 / 流月一字）的两两关系标不生效（拱除外，见 DEFAULT_LUCK_ANNUAL_INTERACTION） */
function markLuckFlow(r: { type: string; members: RelationMember[]; effective?: boolean; ineffectiveReason?: IneffectiveReason; ineffectiveNote?: string }): boolean {
  if (r.type === "archCombine" || !isLuckFlowPair(r.members)) return false;
  r.effective = false;
  r.ineffectiveReason = "luckAnnual";
  r.ineffectiveNote = LUCK_ANNUAL_NOTE;
  return true;
}

// 第05课 13:46。未戌相刑两边都有耗，施力方向另比库力，不能照抄关系表的顺序。
// 岁运重见原支时只引动已有力量，不额外给流年、流月分量。多柱结论相反时保留相刑，不画单向箭头。
export function weiXuDirection(a: PositionedPillar, b: PositionedPillar, pillars: readonly PositionedPillar[]) {
  const natal = pillars.filter(p => isNatalPosition(p.position));
  const anchors = (p: PositionedPillar) => isNatalPosition(p.position)
    ? [p] : natal.filter(q => q.branch === p.branch);
  const results = new Set<string>();
  for (const x of anchors(a)) {
    for (const y of anchors(b)) {
      results.add(compareForce(tombPartyForce(x, natal, [y.position]), tombPartyForce(y, natal, [x.position])));
    }
  }
  if (results.size === 1) {
    if (results.has("A")) return { from: a.position, to: b.position };
    if (results.has("B")) return { from: b.position, to: a.position };
  }
  return {};
}

/** 地支关系（两两 + 三元组）；opts.profile 见 {@link RelationProfile}（默认 mangpai），opts.archMode 见 {@link ArchMode} */
export function detectBranchRelations(all: readonly PositionedPillar[], opts: RelationOptions = {}): BranchRelation[] {
  const pillars = all.filter(branchActive);
  const mangpai = (opts.profile ?? DEFAULT_RELATION_PROFILE) === "mangpai";
  const archMode = opts.archMode ?? DEFAULT_ARCH_MODE;
  const luckAnnual = opts.luckAnnualInteraction ?? DEFAULT_LUCK_ANNUAL_INTERACTION;
  const monthBranch = pillars.find((p) => p.position === "month")?.branch;
  const out: BranchRelation[] = [];
  /** 距离之外另行决定 effective 的关系（mangpai 三刑全、anyTwo / anyPosition 档的拱） */
  const forceEffective = new Set<BranchRelation>();
  const n = pillars.length;
  const mem = (p: PositionedPillar): RelationMember => ({ position: p.position, char: p.branch });

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = pillars[i];
      const b = pillars[j];
      const A = a.branch;
      const B = b.branch;
      const members = [mem(a), mem(b)];

      for (const [x, y, el] of BRANCH_SIX_COMBINES) {
        if (!samePair(A, B, x, y)) continue;
        const r: BranchRelation = { type: "sixCombine", name: "六合", aliases: ["地支六合"], members, element: el };
        if (mangpai && (samePair(A, B, "巳", "申") || samePair(A, B, "午", "未"))) {
          const e = siShenWuWeiEffect(a, b, pillars);
          r.combineEffect = e.effect;
          r.conditionNote = e.noteZh;
        }
        if (mangpai && samePair(A, B, "卯", "戌")) {
          const e = maoXuCombineEffect(A === "卯" ? a : b, A === "卯" ? b : a, pillars);
          r.combineEffect = e.effect;
          r.combineForce = e.force;
          r.conditionNote = e.noteZh;
          r.basis = BASIS_MAO_XU;
        }
        out.push(r);
      }
      for (const [s, w, m, el] of BRANCH_TRIPLE_COMBINES) {
        if (samePair(A, B, s, w)) out.push({ type: "halfCombine", name: "半合", aliases: ["生旺半合"], subtype: "生旺半合", members, element: el });
        if (samePair(A, B, w, m)) out.push({ type: "halfCombine", name: "半合", aliases: ["旺墓半合"], subtype: "旺墓半合", members, element: el });
        if (samePair(A, B, s, m)) {
          const r: BranchRelation = { type: "archCombine", name: "拱合", aliases: ["生墓拱合", "半合（缺旺神）", "拱"], subtype: "生墓拱合", members, element: el };
          if (mangpai) {
            const mid = BRANCH_ARCHES.find(([x, y]) => samePair(A, B, x, y))![2];
            const c = archCondition(a, b, mid, archMode, monthBranch);
            r.conditionStatus = c.status;
            r.conditionNote = `拱出${mid}：${c.note}`;
            r.basis = BASIS_ARCH;
            if (c.anyPos && c.status !== "notMet") forceEffective.add(r);
          }
          out.push(r);
        }
      }
      for (const [p, q, r, el] of BRANCH_DIRECTIONAL) {
        if (samePair(A, B, p, q) || samePair(A, B, q, r) || samePair(A, B, p, r)) {
          out.push({ type: "halfDirectional", name: "半会", aliases: ["三会缺一"], members, element: el });
        }
      }
      for (const [x, y] of BRANCH_CLASHES) {
        if (samePair(A, B, x, y)) out.push({ type: "sixClash", name: "六冲", aliases: ["相冲"], members });
      }
      // 相刑（两两）
      if (mangpai) {
        for (const [x, y] of BRANCH_PAIR_PUNISHMENTS_MANGPAI) {
          const base = { type: "punishment" as const, name: "相刑", aliases: ["刑"], subtype: "恃势之刑", members, basis: BASIS_PUNISH };
          if (x === "戌" && y === "未" && samePair(A, B, x, y)) {
            out.push({ ...base, ...weiXuDirection(a, b, pillars) });
          } else if (A === x && B === y) out.push({ ...base, from: a.position, to: b.position });
          else if (B === x && A === y) out.push({ ...base, from: b.position, to: a.position });
        }
      } else {
        for (const [p, q, r, sub] of BRANCH_TRIPLE_PUNISHMENTS) {
          const cyc: Array<[Branch, Branch]> = [[p, q], [q, r], [r, p]];
          for (const [from, to] of cyc) {
            if (A === from && B === to) out.push({ type: "punishment", name: "相刑", aliases: ["刑"], subtype: sub, members, from: a.position, to: b.position });
            else if (B === from && A === to) out.push({ type: "punishment", name: "相刑", aliases: ["刑"], subtype: sub, members, from: b.position, to: a.position });
          }
        }
        const [z, m] = BRANCH_ZI_MAO_PUNISHMENT;
        if (samePair(A, B, z, m)) {
          const zFirst = A === z;
          out.push({
            type: "punishment", name: "相刑", aliases: ["子卯刑", "刑"], subtype: "无礼之刑", members,
            from: zFirst ? a.position : b.position, to: zFirst ? b.position : a.position,
          });
        }
        if (A === B && BRANCH_SELF_PUNISHMENT.includes(A)) {
          out.push({ type: "selfPunishment", name: "自刑", aliases: ["刑"], members });
        }
      }
      // 穿（害）
      if (mangpai) {
        if (BRANCH_HARMS_UNCONDITIONAL.some(([x, y]) => samePair(A, B, x, y))) {
          out.push({
            type: "harm", name: "六害", aliases: ["相害", "相穿", "穿"], members,
            conditionStatus: "holds", conditionNote: "见面就穿", basis: BASIS_HARM,
          });
        }
        for (const [x, y, note] of BRANCH_HARMS_CONDITIONAL) {
          if (!samePair(A, B, x, y)) continue;
          const xFirst = A === x;
          const adjOrForce = BRANCH_HARMS_ADJACENT_OR_FORCE.some(([p, q]) => p === x && q === y);
          const px = xFirst ? a : b;
          const py = xFirst ? b : a;
          // 酉戌（站长 2026-12-06 按主体系分情况，取代 1.10.0 的「水有分量照穿」）、寅巳（站长 2026-12-06 按主体系）另判
          const c: { status: RelationConditionStatus; note: string; reverse?: boolean } = x === "酉" && y === "戌" ? youXuCondition(px, py, pillars)
            : x === "寅" && y === "巳" ? yinSiCondition(px, py, pillars)
              : adjOrForce ? harmAdjacentOrForce(px, py, pillars) : { status: "pending" as const, note: `条件待判：${note}` };
          // 戌克酉（火土燥、戌力大）：伤的是酉，方向反过来
          const [from, to] = c.reverse ? [py.position, px.position] : [px.position, py.position];
          out.push({
            type: "harm", members,
            ...(x === "酉" && y === "戌" ? youXuTerms(c.status) : { name: "六害", aliases: ["相害", "相穿", "穿", "有条件相穿"] }),
            from, to, conditionStatus: c.status, conditionNote: c.note, basis: BASIS_HARM,
          });
        }
      } else {
        for (const [x, y] of BRANCH_HARMS) {
          if (samePair(A, B, x, y)) out.push({ type: "harm", name: "六害", aliases: ["相害", "相穿", "穿"], members });
        }
      }
      // 破
      if (mangpai) {
        for (const [x, y] of BRANCH_DESTRUCTIONS_MANGPAI) {
          if (!samePair(A, B, x, y)) continue;
          const c = destructionCondition(pillars, A, B);
          out.push({
            type: "destruction", name: "相破", aliases: ["破"], members, conditionStatus: c.status, conditionNote: c.note, basis: BASIS_PO,
            ...(c.severity ? { severity: c.severity } : {}),
          });
        }
      } else {
        for (const [x, y] of BRANCH_DESTRUCTIONS) {
          if (samePair(A, B, x, y)) out.push({ type: "destruction", name: "相破", aliases: ["破"], members });
        }
      }
    }
  }

  // 三元组
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        const tri = [pillars[i], pillars[j], pillars[k]];
        const set = tri.map((p) => p.branch);
        const isSet = (x: Branch, y: Branch, z: Branch) =>
          set.includes(x) && set.includes(y) && set.includes(z) && new Set(set).size === 3;
        for (const [x, y, z, el] of BRANCH_TRIPLE_COMBINES) {
          if (isSet(x, y, z)) out.push({ type: "tripleCombine", name: "三合", aliases: ["三合局"], members: orderBy(tri, [x, y, z]).map(mem), element: el });
        }
        // 三会须至少一字是原局的（1.10.1 起）：三字全由岁运（大运、流年、流月、流日）凑成的不列
        const allFlow = tri.every((p) => FLOW_POSITIONS.indexOf(String(p.position)) >= 0);
        for (const [x, y, z, el] of BRANCH_DIRECTIONAL) {
          if (!allFlow && isSet(x, y, z)) out.push({ type: "directionalCombine", name: "三会", aliases: ["三会方", "会方"], members: orderBy(tri, [x, y, z]).map(mem), element: el });
        }
        for (const [x, y, z, sub] of BRANCH_TRIPLE_PUNISHMENTS) {
          if (!isSet(x, y, z)) continue;
          if (mangpai && sub !== "恃势之刑") continue; // 盲派无寅巳申三刑（主体系）
          const r: BranchRelation = { type: "triplePunishment", name: "三刑", aliases: mangpai ? ["三刑全", "命占三刑"] : ["三刑全"], subtype: sub, members: orderBy(tri, [x, y, z]).map(mem) };
          if (mangpai) {
            r.basis = BASIS_PUNISH;
            forceEffective.add(r);
          }
          out.push(r);
        }
      }
    }
  }
  const mapped = out.map((r) => {
    withDistance(r);
    if (forceEffective.has(r)) r.effective = true;
    if (r.conditionStatus === "notMet") r.effective = false;
    if (mangpai && isTaiSuiMinor(r)) r.taiSui = "minor";
    if (mangpai && r.type === "harm" && r.conditionStatus !== "notMet") {
      // 被穿一方：有方向的取 to，见面就穿（子未、丑午）两字都看，取较弱的一方
      const cands = r.to !== undefined ? r.members.filter((m) => m.position === r.to) : r.members;
      const ws = cands.map((m) => harmWeightOf(pillars.find((p) => p.position === m.position && p.branch === m.char)!, pillars));
      const w = ws.find((x) => x.weight === "light") ?? ws[0];
      if (w) { r.harmWeight = w.weight; r.harmWeightNote = w.note; }
    }
    // 运岁之间不互相作用（站长 2026-12-04 定案）：两两关系标不生效、不按合化论；拱与成局（三合 / 三会 / 三刑）不受影响
    if (!luckAnnual && markLuckFlow(r)) return r;
    if (markLuckHalf(r, opts.luckParts)) return r;
    if (r.element && COMBINE_TYPES.indexOf(r.type) >= 0 && r.conditionStatus !== "notMet" && combineTransforms(r, pillars)) {
      r.actsAsElement = r.combineEffect === "siBecomesMetal" ? "金" : r.element;
    }
    return r;
  });
  if (mangpai) markGap1CombinesPreempted(mapped);
  return mapped;
}

const PAIR_COMBINE_TYPES: readonly BranchRelationType[] = ["sixCombine", "halfCombine"];

/**
 * 地支相合相邻优先（站长 2026-12-04）：隔一柱的两字合，其中一字与相邻原局地支另有合（六合 / 半合 / 三合）时标力弱。
 * 1.11.0 起：三会、半会没有力量，只有合有力量——同方两字相连不算「另有合」，不抢先、不把别的合压成力弱；它自己也不标强弱。
 */
function markGap1CombinesPreempted(list: BranchRelation[]): void {
  const natalOnly = (r: BranchRelation) => r.members.every((m) => isNatalPosition(m.position));
  for (const r of list) {
    if (PAIR_COMBINE_TYPES.indexOf(r.type) < 0 || r.distance !== "gap1" || !natalOnly(r) || r.effective === false) continue;
    for (const m of r.members) {
      const rival = list.find((x) => x !== r && natalOnly(x) && (PAIR_COMBINE_TYPES.indexOf(x.type) >= 0 || x.type === "tripleCombine") && x.distance === "adjacent" && x.effective !== false
        && x.members.some((y) => y.position === m.position));
      if (!rival) continue;
      const other = rival.members.filter((y) => y.position !== m.position).map((y) => y.char).join("");
      const rivalZh = `另有${rival.name}`;
      r.weak = true;
      // 其中一字在月令：仍有力量，这一合不稳定（时合时散），不写成没有（站长 2026-12-05 定案）
      if (r.members.some((y) => y.position === "month")) {
        r.unstable = true;
        r.weakNote = `隔一柱，不稳定的合：时合时散；相邻的那一合才稳（${m.char}与相邻的${other}${rivalZh}，相邻优先；月令的字仍有力量）`;
      } else {
        r.weakNote = `隔一柱，力弱：${m.char}与相邻的${other}${rivalZh}，相邻优先，这一合只作轻微倾向`;
      }
      break;
    }
  }
}

const FLOW_ZH: Record<string, string> = { luck: "大运", annual: "流年", monthFlow: "流月" };

/** 岁运位置（大运、流年、流月、流日） */
const FLOW_POSITIONS: readonly string[] = ["luck", "annual", "monthFlow", "dayFlow"];

const ELEMENT_CYCLE: readonly Element[] = ["木", "火", "土", "金", "水"];

/**
 * 护卫（站长 2026-12-04）：某天干生出来的五行（它的食伤）能制克它的字（丙生戊己，土制水，丙的护卫是戊己）。
 * 原局天干透出护卫（有力）——岁运来克这个天干时就被挡住，伤害降一级（轻微）。
 * 只看原局天干，不算它自己；exclude 里的位置也不算（如源头的护卫不算它护住的那个贵点天干本身）。
 * 返回护卫的说法（如「年干戊」），没有返回 null。
 */
export function guardOfStem(pillars: readonly PositionedPillar[], at: { position: Position; stem: Stem }, exclude: readonly Position[] = []): string | null {
  const zh: Record<string, string> = { year: "年", month: "月", day: "日", hour: "时" };
  const child = ELEMENT_CYCLE[(ELEMENT_CYCLE.indexOf(STEM_ELEMENT[at.stem]) + 1) % 5]!;
  const st = pillars.find((p) => isNatalPosition(p.position) && p.position !== at.position && exclude.indexOf(p.position) < 0 && STEM_ELEMENT[p.stem] === child);
  return st ? `${zh[st.position]}干${st.stem}` : null;
}



/**
 * 三合论化的条件（1.11.0 起，按主体系）：三字俱全；中神（子午卯酉）在原局月支（月令即旺），或在原局时支且月令旺相它
 * （月支五行与中神同、或生中神）——化神旺；三字里的原局字没有被局外的原局地支六冲或见面就穿——无干扰。
 * members：三合的三个字（可含运岁来的字）；pillars：参与检测的全部柱。
 */
export function tripleTransforms(members: ReadonlyArray<{ position: Position; char: string }>, pillars: readonly PositionedPillar[]): boolean {
  const tri = BRANCH_TRIPLE_COMBINES.find(([x, y, z]) => [x, y, z].every((b) => members.some((m) => m.char === b)));
  if (!tri) return false;
  const [, midChar, , el] = tri;
  const natal = pillars.filter((p) => isNatalPosition(p.position));
  const mid = members.find((m) => m.char === midChar && (m.position === "month" || m.position === "hour"));
  if (!mid) return false;
  if (mid.position === "hour") {
    const month = natal.find((p) => p.position === "month");
    const me = month ? BRANCH_ELEMENT[month.branch] : null;
    if (!me || !(me === el || GENERATES_OF[me] === el)) return false;
  }
  const inTri = (p: PositionedPillar) => members.some((m) => m.position === p.position);
  for (const m of members) {
    if (!isNatalPosition(m.position)) continue;
    for (const o of natal) {
      if (inTri(o)) continue;
      const hit = BRANCH_CLASHES.some(([x, y]) => samePair(m.char as Branch, o.branch, x, y))
        || BRANCH_HARMS_UNCONDITIONAL.some(([x, y]) => samePair(m.char as Branch, o.branch, x, y));
      if (hit) return false;
    }
  }
  return true;
}

/**
 * 合化的条件（1.11.0 起，站长 2026-12-06 晚裁定「六合、三合按主体系取法」；按主体系取法）：
 * - 三合：见 {@link tripleTransforms}（中神在月支、或在时支且月令旺相，三字不受冲穿干扰），化了按中神五行算力量；其余合而不化。
 * - 六合：一般合而不化（圆满、完整的得到，看力量对比）；只有卯戌合卯弱（fireBoost）论化火。
 *   巳申（申特旺、巳特弱时巳化金）、午未（午极旺、未极弱时化成灰）两种悬殊情形门槛未定，先不论化。
 * - 半合：不是合，不论化（寅午木生火等照生克论）。
 * - 拱：不论化，照生克论（拱出中神另看拱的条件）。
 */
export function combineTransforms(r: Pick<BranchRelation, "type" | "members" | "combineEffect">, pillars: readonly PositionedPillar[] = []): boolean {
  if (r.type === "sixCombine") return r.combineEffect === "fireBoost" || r.combineEffect === "siBecomesMetal";
  if (r.type === "tripleCombine") return tripleTransforms(r.members, pillars);
  return false;
}

/**
 * 合化按化出的五行看的合类关系（站长 2026-12-04 定案；1.11.0 起另受 {@link combineTransforms} 限制）。
 * 三会、半会不在此列（1.10.1 起，站长 2026-12-06 取法裁定：三会不增力）：只列示，不标 actsAsElement。
 */
const COMBINE_TYPES: readonly BranchRelationType[] = ["sixCombine", "tripleCombine", "halfCombine", "archCombine"];

/**
 * 三会、半会（1.10.1 起不增力：不按会方五行算力量，不作应期、位势与断语的依据；
 * 1.10.2 起报告一律不列：结构表、图表、逐月表与成文输入都不出现，引擎内部照识别，供防误判）
 */
export const DIRECTIONAL_RELATION_TYPES: readonly BranchRelationType[] = ["directionalCombine", "halfDirectional"];

/** 三会、半会的说明（引擎内部审计用；1.10.2 起不进报告） */
export const DIRECTIONAL_NOTE = "同类的字碰面，不增力";

/** 是否三会、半会（报告与成文输入一律剔掉这一类） */
export function isDirectionalRelation(r: { type: string }): boolean {
  return (DIRECTIONAL_RELATION_TYPES as readonly string[]).indexOf(r.type) >= 0;
}

function orderBy(tri: PositionedPillar[], order: Branch[]): PositionedPillar[] {
  return order.map((b) => tri.find((p) => p.branch === b)!);
}

/** 检测全部天干、地支关系 */
export function detectRelations(pillars: readonly PositionedPillar[], opts: RelationOptions = {}): RelationSet {
  return { stems: detectStemRelations(pillars, opts), branches: detectBranchRelations(pillars, opts) };
}

/**
 * 原局与外来柱（大运/流年）的关系：在 原局 ∪ 外来 上检测，
 * 只保留至少含一个外来位置的关系（原局内部关系另见 natal）。
 */
export function detectRelationsWithExternal(
  natal: readonly PositionedPillar[],
  external: readonly PositionedPillar[],
  opts: RelationOptions = {},
): RelationSet {
  const ext = new Set(external.map((p) => p.position));
  const all = detectRelations(natal.concat(external), opts);
  const keep = (r: { members: RelationMember[] }) => r.members.some((m) => ext.has(m.position));
  return { stems: all.stems.filter(keep), branches: all.branches.filter(keep) };
}

// ---------------- 墓库 ----------------

/** 土墓归属：辰（土随水，默认）或 戌（土随火） */
export type EarthTombBranch = "辰" | "戌";

/** 墓库：辰 水库、戌 火库、丑 金库、未 木库（五行墓，阴阳同墓） */
export function tombBranchOf(element: Element, earthTomb: EarthTombBranch = "辰"): Branch {
  switch (element) {
    case "水": return "辰";
    case "火": return "戌";
    case "金": return "丑";
    case "木": return "未";
    case "土": return earthTomb;
  }
}

/** 拱出的中神（两字为 申辰 / 亥未 / 寅戌 / 巳丑 之一时），否则 null */
export function archMiddleOf(a: Branch, b: Branch): Branch | null {
  const hit = BRANCH_ARCHES.find(([x, y]) => samePair(a, b, x, y));
  return hit ? hit[2] : null;
}

/**
 * 出处之库（五行归库，主体系）：水（壬癸亥子）出自辰、木（甲乙寅卯）出自未、
 * 火（丙丁巳午）出自戌、金（庚辛申酉）出自丑。即寅归未、申归丑、亥归辰、巳归戌——按五行，不是三合库。
 * 土字（戊己辰戌丑未）没有出处库，返回 null。
 */
export function originTombOf(char: Stem | Branch): Branch | null {
  const el: Element | undefined = (STEM_ELEMENT as Record<string, Element>)[char] ?? (BRANCH_ELEMENT as Record<string, Element>)[char];
  if (!el || el === "土") return null;
  return tombBranchOf(el);
}

/** 墓库信息 */
export interface TombInfo {
  /** 墓库地支所在位置 */
  position: Position;
  branch: Branch;
  /** 库中所藏之干 */
  stored: Stem[];
  /** 该支为何五行之墓库（土墓按设置可多一项） */
  tombOf: Element[];
  /** 入墓者：原盘（或含大运流年）中五行墓于此支的天干、地支（本气） */
  entrants: Array<{ position: Position; kind: "stem" | "branch"; char: string; element: Element }>;
}

/**
 * 墓库检测：列出所有 辰戌丑未 及其所藏、何物入墓。
 * 入墓判定采用五行墓（阴阳同墓）：木墓未、火墓戌、金墓丑、水墓辰、土墓辰（可设为戌）。
 * 天干与地支（按本气五行）都参与判定；墓库地支本身不算入自身之墓。
 */
export function detectTombs(pillars: readonly PositionedPillar[], earthTomb: EarthTombBranch = "辰"): TombInfo[] {
  const out: TombInfo[] = [];
  for (const p of pillars) {
    if (!branchActive(p) || !["辰", "戌", "丑", "未"].includes(p.branch)) continue;
    const tombOf = (["木", "火", "土", "金", "水"] as Element[]).filter((e) => tombBranchOf(e, earthTomb) === p.branch);
    const entrants: TombInfo["entrants"] = [];
    for (const q of pillars) {
      const se = STEM_ELEMENT[q.stem];
      if (stemActive(q) && tombOf.includes(se)) entrants.push({ position: q.position, kind: "stem", char: q.stem, element: se });
      if (q.position === p.position || !branchActive(q)) continue;
      const be = BRANCH_ELEMENT[q.branch];
      if (tombOf.includes(be)) entrants.push({ position: q.position, kind: "branch", char: q.branch, element: be });
    }
    out.push({ position: p.position, branch: p.branch, stored: [...HIDDEN_STEMS[p.branch]], tombOf, entrants });
  }
  return out;
}

// ---------------- 禄、羊刃 ----------------

/** 十干禄（通行表；luMode = standard / course 所用） */
export const LU: Record<Stem, Branch> = {
  甲: "寅", 乙: "卯", 丙: "巳", 丁: "午", 戊: "巳", 己: "午", 庚: "申", 辛: "酉", 壬: "亥", 癸: "子",
};

/**
 * 禄的取法（1.7.0 起默认 sameElement，站长 2026-12-04 定案）：
 * - sameElement（默认）：禄 = 与该天干同五行的地支，羊刃也算在内；火土同宫（戊己按火的地支取）。
 *   即 甲乙见寅卯、丙丁戊己见巳午、庚辛见申酉、壬癸见亥子都称禄（如 癸见亥、己见巳、辛见申、甲见卯、戊见午）；
 *   乙见亥不称禄（亥不是木）。两个地支都是禄，不再分「半禄」降权；羊刃另照 yangRenOf 标注，供「羊刃」规则使用。
 * - course（1.6.0 默认，保留可选）：通行十干禄；原局四支没有该干之禄时，以其羊刃作半禄（soft）。
 * - standard：只取通行十干禄，刃永不算禄。
 */
export type LuMode = "sameElement" | "standard" | "course";

/** 禄取法默认值（1.7.0 起 sameElement，站长 2026-12-04 定案） */
export const DEFAULT_LU_MODE: LuMode = "sameElement";

/** 各五行的同五行地支（土随火：火土同宫） */
export const SAME_ELEMENT_LU_BRANCHES: Readonly<Record<Element, readonly [Branch, Branch]>> = {
  木: ["寅", "卯"], 火: ["巳", "午"], 土: ["巳", "午"], 金: ["申", "酉"], 水: ["亥", "子"],
};

/**
 * 某干的禄支（不看盘）：sameElement 为同五行两支（通行禄在前），standard / course 只返回通行禄
 * （course 的半禄取决于原局四支，见 timing.luBranchesInChart）。
 */
export function luBranchesOfStem(stem: Stem, mode: LuMode = DEFAULT_LU_MODE): Branch[] {
  if (mode !== "sameElement") return [LU[stem]];
  const pair = SAME_ELEMENT_LU_BRANCHES[STEM_ELEMENT[stem]];
  const lu = LU[stem];
  return [lu, pair[0] === lu ? pair[1] : pair[0]];
}

/** 某地支是否为某干之禄（不看盘；course 的半禄不在此列） */
export function isLuOf(stem: Stem, branch: Branch, mode: LuMode = DEFAULT_LU_MODE): boolean {
  return luBranchesOfStem(stem, mode).indexOf(branch) >= 0;
}

/**
 * 阴干羊刃取法：
 * - backward（默认）：按阴干逆行帝旺，乙寅、丁巳、己巳、辛申、癸亥；
 * - forward：禄前一位，乙辰、丁未、己未、辛戌、癸丑；
 * - none：阴干无刃。
 * 阳干一律禄前一位：甲卯、丙午、戊午、庚酉、壬子。
 */
export type YinRenMode = "forward" | "backward" | "none";

/**
 * 阴干羊刃默认取法：backward。
 * 依据主体系：羊刃表 甲卯 乙寅 丙午 丁巳 戊午 己巳 庚酉 辛申 壬子 癸亥；
 * 阴干也论刃（力度较小），丙丁之刃为午巳而非未；火土共禄共刃。显式传 forward / none 仍可用。
 */
export const DEFAULT_YIN_REN_MODE: YinRenMode = "backward";

/** 某天干的羊刃地支；阴干且 mode=none 时为 null */
export function yangRenOf(stem: Stem, mode: YinRenMode = DEFAULT_YIN_REN_MODE): Branch | null {
  const lu = BRANCHES.indexOf(LU[stem]);
  if (stemYinYang(stem) === "阳" || mode === "forward") return BRANCHES[(lu + 1) % 12];
  if (mode === "backward") return BRANCHES[(lu + 11) % 12];
  return null;
}

/** 禄、刃命中记录 */
export interface LuRenHit {
  type: "lu" | "yangRen";
  name: "禄" | "羊刃";
  /** 天干所在位置 */
  stemPosition: Position;
  stem: Stem;
  /** 命中地支所在位置 */
  branchPosition: Position;
  branch: Branch;
  /** 宫位名：仅日干之正禄（通行十干禄）落原局四支时给出（年支岁禄、月支建禄、日支专禄、时支归禄） */
  luPalace?: LuPalaceName;
  /** 只按课程口径才算的禄（同五行另一支，如丁见巳、戊见午）：不是通行十干禄，不给宫位名、不叫归禄（站长 2026-12-04） */
  courseLu?: boolean;
}

/** 禄的宫位名 */
export type LuPalaceName = "岁禄" | "建禄" | "专禄" | "归禄";

/** 日干之禄落原局各支的宫位名：年支岁禄、月支建禄、日支专禄、时支归禄（日落归时） */
export const LU_PALACE_NAME: Readonly<Record<"year" | "month" | "day" | "hour", LuPalaceName>> = {
  year: "岁禄", month: "建禄", day: "专禄", hour: "归禄",
};

/**
 * 对每个天干，找出其禄、羊刃落在哪些地支位置；日干之禄落原局四支时附宫位名 luPalace。
 * 禄按 luMode（默认 sameElement：同五行两支都记禄）；羊刃照旧另记一条 yangRen（同一地支可同时为禄与刃）。
 */
export function detectLuRen(
  pillars: readonly PositionedPillar[], mode: YinRenMode = DEFAULT_YIN_REN_MODE, luMode: LuMode = DEFAULT_LU_MODE,
): LuRenHit[] {
  const out: LuRenHit[] = [];
  for (const s of pillars) {
    if (!stemActive(s)) continue;
    const lus = luBranchesOfStem(s.stem, luMode);
    const ren = yangRenOf(s.stem, mode);
    for (const b of pillars) {
      if (!branchActive(b)) continue;
      if (lus.indexOf(b.branch) >= 0) {
        // 格局名称只用古书标准（站长 2026-12-04）：宫位名（归禄等）只给通行十干禄；课程口径才算的禄标 courseLu
        const standard = LU[s.stem] === b.branch;
        const palace = standard && s.position === "day" ? (LU_PALACE_NAME as Partial<Record<string, LuPalaceName>>)[b.position] : undefined;
        out.push({ type: "lu", name: "禄", stemPosition: s.position, stem: s.stem, branchPosition: b.position, branch: b.branch, ...(palace ? { luPalace: palace } : {}), ...(standard ? {} : { courseLu: true }) });
      }
      if (ren && b.branch === ren) out.push({ type: "yangRen", name: "羊刃", stemPosition: s.position, stem: s.stem, branchPosition: b.position, branch: b.branch });
    }
  }
  return out;
}

// ---------------- 暗桃花（原局藏干合流年天干） ----------------

/**
 * 暗桃花（1.8.0 起新立一类关系，站长 2026-12-04 定案）：原局地支的本气藏干与流年（或流月）天干五合，
 * 如原局巳藏丙、见流年辛（丙辛合）。只取两种地支：日主之禄所在的地支、夫妻宫（日支）。
 * 只是结构识别，供感情类规则当作关系 / 谓词条件使用（规则层谓词 hiddenStemCombine）；不直接出应期信号。
 */
export interface HiddenStemCombine {
  type: "hiddenStemCombine";
  name: "暗桃花";
  /** [原局地支（char 为地支）, 流年 / 流月（char 为天干）] */
  members: [RelationMember, RelationMember];
  /** 哪一支（原局位置与字） */
  branchPosition: Position;
  branch: Branch;
  /** 合的是哪个藏干（本气） */
  hiddenStem: Stem;
  /** 来合的流年 / 流月天干 */
  flowPosition: Position;
  flowStem: Stem;
  /** 五合所化五行（合化与否由上层判断） */
  element: Element;
  /** 该支是否日主之禄 */
  isLu: boolean;
  /** 该支是否夫妻宫（日支） */
  isSpousePalace: boolean;
  /** 家里（日支、时支）还是外面（年支、月支） */
  side: "inside" | "outside";
}

/**
 * 暗桃花检测：natal 为原局四柱；flow 为流年（或流月）柱；luBranches 为日主之禄支（按盘的禄取法，如 timing.luBranchesInChart）。
 * 只看原局四支的本气藏干；该支须是禄支或日支（夫妻宫）。
 * 只看流年（或流月）天干：flow 为大运柱（position = luck）或原局柱时一律不出（1.8.1 起挡在入口）。
 */
export function detectHiddenStemCombines(
  natal: readonly PositionedPillar[], flow: PositionedPillar, luBranches: readonly Branch[],
): HiddenStemCombine[] {
  const out: HiddenStemCombine[] = [];
  if (flow.position === "luck" || isNatalPosition(flow.position) || !stemActive(flow)) return out;
  for (const p of natal) {
    if (!isNatalPosition(p.position)) continue;
    const isLu = luBranches.indexOf(p.branch) >= 0;
    const isSpousePalace = p.position === "day";
    if (!isLu && !isSpousePalace) continue;
    const main = HIDDEN_STEMS[p.branch][0];
    const hit = STEM_COMBINES.find(([x, y]) => samePair(main, flow.stem, x, y));
    if (!hit) continue;
    out.push({
      type: "hiddenStemCombine", name: "暗桃花",
      members: [{ position: p.position, char: p.branch }, { position: flow.position, char: flow.stem }],
      branchPosition: p.position, branch: p.branch, hiddenStem: main, flowPosition: flow.position, flowStem: flow.stem, element: hit[2],
      isLu, isSpousePalace, side: p.position === "day" || p.position === "hour" ? "inside" : "outside",
    });
  }
  return out;
}

// ---------------- 空亡 ----------------

/** 某干支（六十甲子序号）所在旬的旬首与空亡二支 */
export function xunKongOf(ganzhiIdx: number): { xunHead: string; voidBranches: [Branch, Branch] } {
  const i = ((ganzhiIdx % 60) + 60) % 60;
  const head = i - (i % 10);
  return {
    xunHead: STEMS[0] + BRANCHES[head % 12],
    voidBranches: [BRANCHES[(head + 10) % 12], BRANCHES[(head + 11) % 12]],
  };
}

/** 空亡结果 */
export interface VoidInfo {
  /** 以哪一柱起旬（day = 日空，year = 年空） */
  basis: "day" | "year";
  xunHead: string;
  voidBranches: [Branch, Branch];
  /** 落空亡的位置 */
  hits: Array<{ position: Position; branch: Branch }>;
}

/**
 * 空亡（旬空）：以日柱（及年柱）所在旬查空，列出所有落空的地支位置。
 * 起旬柱本身不判其自身是否落空（其地支必不在本旬空亡中）。
 */
export function detectVoid(
  pillars: readonly PositionedPillar[],
  basisIndex: { day: number; year: number },
): VoidInfo[] {
  return (["day", "year"] as const).map((basis) => {
    const { xunHead, voidBranches } = xunKongOf(basisIndex[basis]);
    const hits = pillars
      .filter((p) => branchActive(p) && voidBranches.includes(p.branch))
      .map((p) => ({ position: p.position, branch: p.branch }));
    return { basis, xunHead, voidBranches, hits };
  });
}

export { HIDDEN_STEMS };
