/**
 * 补充结构识别：暗合、自合、伏吟 / 反吟、天干根基（通根）、透干。
 *
 * 与 relations.ts 一样只做确定性的结构识别，不含任何断语，不调用模型。
 *
 * 表的来源（主体系资料）：
 * - 暗合四组、自合九柱：主体系资料。
 * - 天干根基表：主体系资料「天干根基」页（按五行列地支）。
 * - 伏吟、反吟：主体系资料未给定义，按通行说法实现，分歧处做成选项（见各函数注释）。
 * - 透干：主体系资料未给定义，按通行说法（藏干之同一干透出天干）实现，可切换为同五行。
 * 主体系资料未写之处一律以选项暴露，默认值依据写在类型注释中。
 */
import {
  BRANCHES, HIDDEN_STEMS, STEM_ELEMENT, controls, hiddenStemRole,
  type Branch, type Element, type HiddenStemRole, type Stem,
} from "./constants";
import {
  DEFAULT_YIN_REN_MODE, branchActive, stemActive,
  BRANCH_CLASHES, STEM_CLASHES, STEM_COMBINES, tombBranchOf, yangRenOf, DEFAULT_LU_MODE, isLuOf, type LuMode,
  isDistanceEffective, maoXuCombineEffect, pillarDistance, DEFAULT_LUCK_ANNUAL_INTERACTION, LUCK_ANNUAL_NOTE, isLuckFlowPair, markLuckHalf,
  type IneffectiveReason, type LuckPart, type EarthTombBranch, type Position, type PositionedPillar, type RelationMember, type YinRenMode,
} from "./relations";

// ---------------- 选项 ----------------

/** 暗合取法 */
export type HiddenCombineMode =
  /** 只认主体系资料所列四组：午亥、子巳、寅丑、卯申（默认） */
  | "course"
  /** 通行推法：凡两支藏干之间有天干五合者皆列（主体系资料四组为其子集） */
  | "hiddenStems";

/** 自合取法 */
export type SelfCombineMode =
  /** 只认主体系资料所列九柱：甲午 丙戌 丁亥 戊子 己亥 辛巳 壬午 壬戌 癸巳（默认） */
  | "course"
  /** 按藏干推：天干与本柱地支任一藏干五合即算（比主体系资料多 乙巳、戊辰、庚辰 三柱） */
  | "hiddenStems";

/** 反吟“整柱”时天干的判定 */
export type FanyinStemMode =
  /** 天克地冲：天干相克（任一方向，含四冲）且地支六冲（默认，通行最常见的说法） */
  | "control"
  /** 天冲地冲：天干四冲（甲庚 乙辛 丙壬 丁癸）且地支六冲（较严格的说法） */
  | "clash";

/** 天干根基取法 */
export type RootMode =
  /** 主体系资料「天干根基」表（默认）：木 寅卯辰未；火 巳午未戌；土 未戌辰巳午（1.7.0 起丑不做戊己的根）；金 申酉丑戌；水 亥子辰丑 */
  | "course"
  /** 通行按藏干推：地支任一藏干与天干同五行即为根（比主体系资料多 寅之火土、申之水土、亥之木、巳之金） */
  | "hiddenStems";

/** 透干取法 */
export type RevealMode =
  /** 藏干之同一干出现在天干（默认，通行说法） */
  | "sameStem"
  /** 藏干同五行之干出现在天干即算（宽松说法） */
  | "sameElement";

/** 补充结构的全部选项 */
export interface ExtrasOptions {
  hiddenCombineMode?: HiddenCombineMode;
  selfCombineMode?: SelfCombineMode;
  fanyinStemMode?: FanyinStemMode;
  rootMode?: RootMode;
  revealMode?: RevealMode;
}

/** 选项默认值 */
export const DEFAULT_EXTRAS_OPTIONS: Required<ExtrasOptions> = {
  hiddenCombineMode: "course",
  selfCombineMode: "course",
  fanyinStemMode: "control",
  rootMode: "course",
  revealMode: "sameStem",
};

/** 规范化选项（缺省项取默认值） */
export function normalizeExtrasOptions(o: ExtrasOptions = {}): Required<ExtrasOptions> {
  return { ...DEFAULT_EXTRAS_OPTIONS, ...o };
}

function samePair<T>(a: T, b: T, x: T, y: T): boolean {
  return (a === x && b === y) || (a === y && b === x);
}

/** 两干是否五合；合则返回所化五行 */
function stemCombineElement(a: Stem, b: Stem): Element | null {
  for (const [x, y, el] of STEM_COMBINES) if (samePair(a, b, x, y)) return el;
  return null;
}

/** 藏干及其角色（本气 / 中气 / 余气，按 constants.HIDDEN_STEMS 的排列） */
function hiddenWithRole(b: Branch): Array<{ stem: Stem; role: HiddenStemRole }> {
  return HIDDEN_STEMS[b].map((stem, i) => ({ stem, role: hiddenStemRole(i) }));
}

// ---------------- 暗合 ----------------

/**
 * 主体系资料暗合四组：午亥、子巳、寅丑、卯申（按资料文字取四组）。
 */
export const HIDDEN_COMBINES_COURSE: ReadonlyArray<readonly [Branch, Branch]> = [
  ["午", "亥"], ["子", "巳"], ["寅", "丑"], ["卯", "申"],
];

/** 两支藏干之间的一对五合 */
export interface HiddenStemCombinePair {
  /** 第一支（members[0]）中的藏干 */
  a: { stem: Stem; role: HiddenStemRole };
  /** 第二支（members[1]）中的藏干 */
  b: { stem: Stem; role: HiddenStemRole };
  /** 五合所化五行（合化与否由上层判断） */
  element: Element;
}

/** 暗合 */
export interface HiddenCombine {
  type: "hiddenCombine";
  name: "暗合";
  /** 两个地支成员（char 为地支） */
  members: RelationMember[];
  /** 两支藏干之间所有的五合对 */
  stemPairs: HiddenStemCombinePair[];
  /** 是否为主体系资料所列四组之一 */
  inCourseTable: boolean;
  /** 1.8.0 起：大运与流年（流月）之间的暗合为 false（运岁不互相作用，站长 2026-12-04 定案）；缺省按作用距离 */
  effective?: boolean;
  ineffectiveReason?: IneffectiveReason;
  ineffectiveNote?: string;
  /**
   * 子巳的取法（1.9.0 起，站长 2026-12-04 定案；只在原局两字的子巳上给出）：
   * holds = 相邻，按暗合论；pending = 不相邻，暗合不作确定事实（另见 tentativeControl：可能论子克巳）。
   * 岁运来字与原局字的子巳照现行按暗合论，不给此字段。
   */
  conditionStatus?: "holds" | "pending";
  conditionNote?: string;
  /** 原局子巳不相邻时的另一种读法：子克巳（tentative，不当确定事实；与暗合二者只取其一看） */
  tentativeControl?: { controller: RelationMember; controlled: RelationMember; noteZh: string };
}

/** 子巳不相邻时的说明 */
export const ZI_SI_APART_NOTE = "子巳不相邻：暗合不作确定事实，看情况可能论子克巳（待定，站长 2026-12-04 定案）";

/** 两支藏干之间的全部五合对（顺序：a 来自第一支，b 来自第二支） */
export function hiddenStemCombinesBetween(x: Branch, y: Branch): HiddenStemCombinePair[] {
  const out: HiddenStemCombinePair[] = [];
  for (const a of hiddenWithRole(x)) {
    for (const b of hiddenWithRole(y)) {
      const el = stemCombineElement(a.stem, b.stem);
      if (el) out.push({ a, b, element: el });
    }
  }
  return out;
}

/** 是否主体系资料所列暗合 */
export function isCourseHiddenCombine(x: Branch, y: Branch): boolean {
  return HIDDEN_COMBINES_COURSE.some(([p, q]) => samePair(x, y, p, q));
}

/** 暗合检测（两两位置逐一检测；同一字重复出现会分别成对列出） */
export function detectHiddenCombines(
  all: readonly PositionedPillar[],
  mode: HiddenCombineMode = "course",
): HiddenCombine[] {
  const pillars = all.filter(branchActive);
  const out: HiddenCombine[] = [];
  for (let i = 0; i < pillars.length; i++) {
    for (let j = i + 1; j < pillars.length; j++) {
      const a = pillars[i];
      const b = pillars[j];
      const listed = isCourseHiddenCombine(a.branch, b.branch);
      if (mode === "course" && !listed) continue;
      const stemPairs = hiddenStemCombinesBetween(a.branch, b.branch);
      if (stemPairs.length === 0) continue;
      const members: RelationMember[] = [{ position: a.position, char: a.branch }, { position: b.position, char: b.branch }];
      const h: HiddenCombine = { type: "hiddenCombine", name: "暗合", members, stemPairs, inCourseTable: listed };
      // 子巳（站长 2026-12-04 定案）：原局相邻按暗合论；不相邻不作确定的暗合，另给「子克巳」的待定读法
      const d = pillarDistance(a.position, b.position);
      if (samePair(a.branch, b.branch, "子", "巳") && d !== "crossLayer") {
        if (d === "adjacent") {
          h.conditionStatus = "holds";
          h.conditionNote = "子巳相邻，按暗合论";
        } else {
          const zi = a.branch === "子" ? members[0] : members[1];
          const si = a.branch === "子" ? members[1] : members[0];
          h.conditionStatus = "pending";
          h.conditionNote = ZI_SI_APART_NOTE;
          h.tentativeControl = { controller: zi, controlled: si, noteZh: "子巳不相邻，可能论子克巳（水克火），待定，不作确定事实" };
        }
      }
      out.push(h);
    }
  }
  return out;
}

// ---------------- 自合 ----------------

/** 主体系资料自合九柱 */
export const SELF_COMBINES_COURSE: readonly string[] = [
  "甲午", "丙戌", "丁亥", "戊子", "己亥", "辛巳", "壬午", "壬戌", "癸巳",
];

/** 自合（一柱之内天干与本支藏干相合） */
export interface SelfCombine {
  type: "selfCombine";
  name: "自合";
  position: Position;
  ganzhi: string;
  stem: Stem;
  branch: Branch;
  /** 与天干相合的藏干及其角色 */
  hiddenStem: Stem;
  role: HiddenStemRole;
  /** 五合所化五行（合化与否由上层判断） */
  element: Element;
  /** 是否为主体系资料所列九柱之一 */
  inCourseTable: boolean;
  /** 1.8.0 起：大运柱自身的自合为 false（大运自合不看，流年、流月照看；站长 2026-12-04 定案）；缺省视为 true */
  effective?: boolean;
  ineffectiveReason?: IneffectiveReason;
  ineffectiveNote?: string;
}

/** 某干支按藏干推是否自合；不合返回 null */
export function selfCombineOf(stem: Stem, branch: Branch): { hiddenStem: Stem; role: HiddenStemRole; element: Element } | null {
  for (const h of hiddenWithRole(branch)) {
    const el = stemCombineElement(stem, h.stem);
    if (el) return { hiddenStem: h.stem, role: h.role, element: el };
  }
  return null;
}

/** 自合检测：逐柱检查 */
export function detectSelfCombines(
  pillars: readonly PositionedPillar[],
  mode: SelfCombineMode = "course",
): SelfCombine[] {
  const out: SelfCombine[] = [];
  for (const p of pillars) {
    if (p.only) continue; // 自合要干支同时生效；只当令一半的大运柱不论
    const ganzhi = p.stem + p.branch;
    const listed = SELF_COMBINES_COURSE.includes(ganzhi);
    if (mode === "course" && !listed) continue;
    const hit = selfCombineOf(p.stem, p.branch);
    if (!hit) continue;
    out.push({
      type: "selfCombine", name: "自合", position: p.position, ganzhi, stem: p.stem, branch: p.branch,
      ...hit, inCourseTable: listed,
    });
  }
  return out;
}

// ---------------- 伏吟、反吟 ----------------

/** 伏吟 / 反吟的范围：整柱、仅天干、仅地支 */
export type EchoScope = "pillar" | "stem" | "branch";

/** 伏吟 / 反吟 */
export interface FuyinFanyin {
  type: "fuyin" | "fanyin";
  name: "伏吟" | "反吟";
  scope: EchoScope;
  /** 整柱 / 天干 / 地支 */
  scopeName: "整柱" | "天干" | "地支";
  /** 两个成员；char 为整柱干支（scope = pillar）或所涉的单干 / 单支 */
  members: RelationMember[];
  /** 两柱完整干支（便于展示） */
  pillars: [string, string];
  /** 反吟整柱时天干的关系：相冲（四冲）或仅相克 */
  stemRelation?: "clash" | "control";
  /** 1.8.0 起：大运与流年（流月）之间的反吟为 false（运岁不互相作用，站长 2026-12-04 定案）；伏吟不受影响。缺省视为 true */
  effective?: boolean;
  ineffectiveReason?: IneffectiveReason;
  ineffectiveNote?: string;
}

const SCOPE_NAME = { pillar: "整柱", stem: "天干", branch: "地支" } as const;

function echo(
  type: FuyinFanyin["type"], scope: EchoScope, a: PositionedPillar, b: PositionedPillar,
  stemRelation?: FuyinFanyin["stemRelation"],
): FuyinFanyin {
  const ch = (p: PositionedPillar) => (scope === "pillar" ? p.stem + p.branch : scope === "stem" ? p.stem : p.branch);
  return {
    type, name: type === "fuyin" ? "伏吟" : "反吟", scope, scopeName: SCOPE_NAME[scope],
    members: [{ position: a.position, char: ch(a) }, { position: b.position, char: ch(b) }],
    pillars: [a.stem + a.branch, b.stem + b.branch],
    ...(stemRelation ? { stemRelation } : {}),
  };
}

/**
 * 伏吟：两柱干支完全相同为整柱伏吟；只天干相同为天干伏吟；只地支相同为地支伏吟。
 * 主体系资料未给伏吟定义；此取法与补充体系（「干或支有相同两字即伏吟」）及通行
 * 「岁运与命柱干支相同」一致。整柱伏吟不再重复列出单干 / 单支。
 * 原局内部与 大运 / 流年 之间同样适用（见 {@link detectExtrasWithExternal}）。
 */
export function detectFuyin(pillars: readonly PositionedPillar[]): FuyinFanyin[] {
  const out: FuyinFanyin[] = [];
  for (let i = 0; i < pillars.length; i++) {
    for (let j = i + 1; j < pillars.length; j++) {
      const a = pillars[i];
      const b = pillars[j];
      const s = stemActive(a) && stemActive(b) && a.stem === b.stem;
      const br = branchActive(a) && branchActive(b) && a.branch === b.branch;
      if (s && br) out.push(echo("fuyin", "pillar", a, b));
      else if (s) out.push(echo("fuyin", "stem", a, b));
      else if (br) out.push(echo("fuyin", "branch", a, b));
    }
  }
  return out;
}

/**
 * 反吟：
 * - 整柱反吟：地支六冲，且天干满足 stemMode（默认 control = 天克地冲；clash = 天冲地冲）；
 * - 天干反吟：天干四冲（甲庚 乙辛 丙壬 丁癸）而不成整柱；
 * - 地支反吟：地支六冲而不成整柱。
 * 主体系资料未给反吟定义，以上为通行说法；单干相克（非四冲）不单列为反吟。
 * 地支反吟与 relations 中的六冲重合，此处另列只为标明“反吟”及其范围。
 */
export function detectFanyin(
  pillars: readonly PositionedPillar[],
  stemMode: FanyinStemMode = "control",
): FuyinFanyin[] {
  const out: FuyinFanyin[] = [];
  for (let i = 0; i < pillars.length; i++) {
    for (let j = i + 1; j < pillars.length; j++) {
      const a = pillars[i];
      const b = pillars[j];
      const bOk = branchActive(a) && branchActive(b);
      const sOk = stemActive(a) && stemActive(b);
      const branchClash = bOk && BRANCH_CLASHES.some(([x, y]) => samePair(a.branch, b.branch, x, y));
      const stemClash = sOk && STEM_CLASHES.some(([x, y]) => samePair(a.stem, b.stem, x, y));
      const ea = STEM_ELEMENT[a.stem];
      const eb = STEM_ELEMENT[b.stem];
      const stemControl = sOk && (controls(ea, eb) || controls(eb, ea));
      const stemOk = stemMode === "clash" ? stemClash : stemControl;
      if (branchClash && stemOk) out.push(echo("fanyin", "pillar", a, b, stemClash ? "clash" : "control"));
      else if (stemClash) out.push(echo("fanyin", "stem", a, b));
      else if (branchClash) out.push(echo("fanyin", "branch", a, b));
    }
  }
  return out;
}

// ---------------- 天干根基（通根） ----------------

/**
 * 主体系资料「天干根基」表（按五行，阴阳同用）：
 * 甲乙木：寅卯辰未；丙丁火：巳午未戌；戊己土：未戌辰丑巳午（1.7.0 起去掉丑，见下）；庚辛金：申酉丑戌；壬癸水：亥子辰丑。
 * 主体系资料说明其依据为：地支本气同五行，或墓库（辰戌丑未）中藏有同五行之干；戊己另取巳午。
 * 注意：主体系资料表不含 寅中丙戊、申中壬戊、亥中甲、巳中庚 这类长生 / 余气之根。
 * 1.7.0 起丑不做戊己的根（站长 2026-12-04 定案）：戊己土 = 未戌辰巳午；其余不变。
 */
export const ROOT_TABLE_COURSE: Record<Element, readonly Branch[]> = {
  木: ["寅", "卯", "辰", "未"],
  火: ["巳", "午", "未", "戌"],
  土: ["未", "戌", "辰", "巳", "午"],
  金: ["申", "酉", "丑", "戌"],
  水: ["亥", "子", "辰", "丑"],
};

/** 根的类型标签 */
export type RootKind = HiddenStemRole | "禄" | "刃" | "墓库";

/** 一个天干在一个地支上的根 */
export interface RootInfo {
  stem: Stem;
  branch: Branch;
  /** 该支中与天干同五行的藏干（同干或同五行异干） */
  hiddenStem: Stem;
  /** 该藏干的角色（按 constants.HIDDEN_STEMS 排列） */
  role: HiddenStemRole;
  /** 藏干与天干是否同一干 */
  sameStem: boolean;
  /** 是否为该干之禄（按 RootOptions.luMode，默认 sameElement：同五行两支都算禄） */
  isLu: boolean;
  /** 是否为该干之羊刃（阴干按 yinRenMode） */
  isRen: boolean;
  /** 是否为库中所藏之根：支为辰戌丑未且根来自非本气藏干（主体系资料“墓库里的藏干”） */
  isStorage: boolean;
  /** 该支是否为此天干五行之墓库（按 earthTomb 定土墓） */
  isTombOfElement: boolean;
  /** 汇总标签：藏干角色，以及 禄 / 刃 / 墓库（= isStorage） */
  kinds: RootKind[];
}

/** 根基判定所需选项 */
export interface RootOptions {
  rootMode?: RootMode;
  /** 禄的取法（1.7.0 起默认 sameElement，见 relations.LuMode）；只影响 isLu / kinds 里的「禄」 */
  luMode?: LuMode;
  yinRenMode?: YinRenMode;
  earthTomb?: EarthTombBranch;
}

/** 某天干在某地支是否有根；无根返回 null */
export function rootOf(stem: Stem, branch: Branch, opts: RootOptions = {}): RootInfo | null {
  const mode = opts.rootMode ?? "course";
  const el = STEM_ELEMENT[stem];
  if (mode === "course" && !ROOT_TABLE_COURSE[el].includes(branch)) return null;
  const h = hiddenWithRole(branch).find((x) => STEM_ELEMENT[x.stem] === el);
  if (!h) return null; // 主体系资料表中每一项都有同五行藏干，此分支只对 hiddenStems 以外的意外情况兜底
  const isLu = isLuOf(stem, branch, opts.luMode ?? DEFAULT_LU_MODE);
  const isRen = yangRenOf(stem, opts.yinRenMode ?? DEFAULT_YIN_REN_MODE) === branch;
  const isStorage = ["辰", "戌", "丑", "未"].includes(branch) && h.role !== "本气";
  const isTombOfElement = tombBranchOf(el, opts.earthTomb ?? "辰") === branch;
  const kinds: RootKind[] = [h.role];
  if (isLu) kinds.push("禄");
  if (isRen) kinds.push("刃");
  if (isStorage) kinds.push("墓库");
  return { stem, branch, hiddenStem: h.stem, role: h.role, sameStem: h.stem === stem, isLu, isRen, isStorage, isTombOfElement, kinds };
}

/** 某天干的全部根（按 子丑寅… 顺序） */
export function rootBranchesOf(stem: Stem, opts: RootOptions = {}): RootInfo[] {
  return BRANCHES.map((b) => rootOf(stem, b, opts)).filter((r): r is RootInfo => r !== null);
}

/** 盘中一个天干的根落点 */
export interface StemRoots {
  /** 天干所在位置 */
  position: Position;
  stem: Stem;
  element: Element;
  hasRoot: boolean;
  /** 根落在哪些位置的地支（含本柱坐下） */
  roots: Array<RootInfo & { branchPosition: Position; samePillar: boolean; combineBoost?: RootCombineBoost[] }>;
}

/**
 * 火根在戌上的卯戌合加成标记（1.6.0 起，主体系，负责人确认）：戌与起作用距离内的卯六合、且卯弱（relations.combineEffect = fireBoost）时，
 * 戌中之火得添力；卯的强弱比不出来记 pending（按判不了处理，不当作已添力）。卯旺（按木克土论）不标。
 * 只是标记：不改根的类型、不改两字五行、不改力量分值。
 */
export interface RootCombineBoost {
  relation: "卯戌合";
  /** 卯所在位置 */
  by: Position;
  effect: "fireBoost" | "pending";
}

/** 戌上各卯戌合的添火标记（按戌所在位置） */
function maoXuBoostsOf(all: readonly PositionedPillar[]): Map<Position, RootCombineBoost[]> {
  const pillars = all.filter(branchActive);
  const out = new Map<Position, RootCombineBoost[]>();
  for (let i = 0; i < pillars.length; i++) {
    const xu = pillars[i];
    if (xu.branch !== "戌") continue;
    for (let j = 0; j < pillars.length; j++) {
      const mao = pillars[j];
      if (j === i || mao.branch !== "卯") continue;
      if (!isDistanceEffective(pillarDistance(mao.position, xu.position))) continue;
      const e = maoXuCombineEffect(mao, xu, pillars).effect as "fireBoost" | "woodControlsEarth" | "pending";
      if (e === "woodControlsEarth") continue;
      const list = out.get(xu.position) ?? [];
      list.push({ relation: "卯戌合", by: mao.position, effect: e });
      out.set(xu.position, list);
    }
  }
  return out;
}

/** 对盘中每个天干，列出其根落在哪些位置 */
export function detectRoots(pillars: readonly PositionedPillar[], opts: RootOptions = {}): StemRoots[] {
  const boosts = maoXuBoostsOf(pillars);
  return pillars.filter(stemActive).map((s) => {
    const roots: StemRoots["roots"] = [];
    for (const b of pillars) {
      if (!branchActive(b)) continue;
      const r = rootOf(s.stem, b.branch, opts);
      if (!r) continue;
      const boost = STEM_ELEMENT[s.stem] === "火" ? boosts.get(b.position) : undefined;
      roots.push({ ...r, branchPosition: b.position, samePillar: b.position === s.position, ...(boost ? { combineBoost: boost.slice() } : {}) });
    }
    return { position: s.position, stem: s.stem, element: STEM_ELEMENT[s.stem], hasRoot: roots.length > 0, roots };
  });
}

// ---------------- 透干 ----------------

/** 透干：某地支的藏干出现在某柱天干 */
export interface Revealed {
  branchPosition: Position;
  branch: Branch;
  hiddenStem: Stem;
  role: HiddenStemRole;
  /** 透出之天干所在位置 */
  stemPosition: Position;
  stem: Stem;
  /** 透出的天干与藏干是否同一干（revealMode = sameStem 时恒为 true） */
  sameStem: boolean;
  /** 是否本柱透出（坐下藏干透于本柱天干） */
  samePillar: boolean;
}

/** 某支某藏干是否透出（单查） */
export function isRevealed(hidden: Stem, stem: Stem, mode: RevealMode = "sameStem"): boolean {
  return mode === "sameStem" ? hidden === stem : STEM_ELEMENT[hidden] === STEM_ELEMENT[stem];
}

/** 透干检测：逐支逐藏干，列出在哪些天干位置透出 */
export function detectRevealed(pillars: readonly PositionedPillar[], mode: RevealMode = "sameStem"): Revealed[] {
  const out: Revealed[] = [];
  for (const b of pillars) {
    if (!branchActive(b)) continue;
    for (const h of hiddenWithRole(b.branch)) {
      for (const s of pillars) {
        if (!stemActive(s) || !isRevealed(h.stem, s.stem, mode)) continue;
        out.push({
          branchPosition: b.position, branch: b.branch, hiddenStem: h.stem, role: h.role,
          stemPosition: s.position, stem: s.stem, sameStem: h.stem === s.stem, samePillar: b.position === s.position,
        });
      }
    }
  }
  return out;
}

// ---------------- 汇总 ----------------

/** 补充结构汇总 */
export interface BaziExtras {
  hiddenCombines: HiddenCombine[];
  selfCombines: SelfCombine[];
  fuyin: FuyinFanyin[];
  fanyin: FuyinFanyin[];
  roots: StemRoots[];
  revealed: Revealed[];
}

/** 汇总所需选项（含 禄刃 / 土墓 设置，用于根的类型标注；luckAnnualInteraction 见 relations.DEFAULT_LUCK_ANNUAL_INTERACTION） */
export type ExtrasDetectOptions = ExtrasOptions & {
  yinRenMode?: YinRenMode; earthTomb?: EarthTombBranch; luckAnnualInteraction?: boolean;
  /** 大运当令的部分（1.8.1 起，见 relations.RelationOptions.luckParts）：含运支而运支不当令的暗合标 luckHalf 不生效 */
  luckParts?: readonly LuckPart[] | null;
};

/** 对一组柱检测全部补充结构 */
export function detectExtras(pillars: readonly PositionedPillar[], opts: ExtrasDetectOptions = {}): BaziExtras {
  const o = normalizeExtrasOptions(opts);
  return {
    hiddenCombines: detectHiddenCombines(pillars, o.hiddenCombineMode),
    selfCombines: detectSelfCombines(pillars, o.selfCombineMode),
    fuyin: detectFuyin(pillars),
    fanyin: detectFanyin(pillars, o.fanyinStemMode),
    roots: detectRoots(pillars, { rootMode: o.rootMode, yinRenMode: opts.yinRenMode, earthTomb: opts.earthTomb }),
    revealed: detectRevealed(pillars, o.revealMode),
  };
}

/**
 * 原局与外来柱（大运 / 流年）：
 * - 暗合、伏吟、反吟：只保留至少含一个外来位置的（与 detectRelationsWithExternal 一致；大运与流年之间也算）；
 * - 自合：只列外来柱本身（原局自合见 natal）；
 * - 根基、透干：在 原局 ∪ 外来 上全量计算（与 YearContext 的 禄刃、墓库 一致）。
 * 运岁不互相作用（1.8.0 起缺省，站长 2026-12-04 定案；opts.luckAnnualInteraction = true 为旧行为）：
 * 大运与流年（流月）之间的暗合、反吟，以及大运柱自身的自合，照列但标 effective = false；流年、流月自合照看，伏吟不受影响。
 */
export function detectExtrasWithExternal(
  natal: readonly PositionedPillar[],
  external: readonly PositionedPillar[],
  opts: ExtrasDetectOptions = {},
): BaziExtras {
  const ext = new Set(external.map((p) => p.position));
  const all = detectExtras(natal.concat(external), opts);
  const keep = (r: { members: RelationMember[] }) => r.members.some((m) => ext.has(m.position));
  const luckAnnual = opts.luckAnnualInteraction ?? DEFAULT_LUCK_ANNUAL_INTERACTION;
  const mark = <T extends { effective?: boolean; ineffectiveReason?: IneffectiveReason; ineffectiveNote?: string }>(r: T, reason: IneffectiveReason, note: string): T => {
    r.effective = false;
    r.ineffectiveReason = reason;
    r.ineffectiveNote = note;
    return r;
  };
  const pairMark = <T extends { members: RelationMember[]; effective?: boolean; ineffectiveReason?: IneffectiveReason; ineffectiveNote?: string }>(r: T): T =>
    !luckAnnual && isLuckFlowPair(r.members) ? mark(r, "luckAnnual", LUCK_ANNUAL_NOTE) : r;
  return {
    hiddenCombines: all.hiddenCombines.filter(keep).map(pairMark).map((h) => (markLuckHalf(h, opts.luckParts), h)),
    selfCombines: all.selfCombines.filter((s) => ext.has(s.position))
      .map((s) => (!luckAnnual && s.position === "luck" ? mark(s, "luckSelfCombine", "大运干支自身的自合不看（站长 2026-12-04 定案）") : s)),
    fuyin: all.fuyin.filter(keep),
    fanyin: all.fanyin.filter(keep).map(pairMark),
    roots: all.roots,
    revealed: all.revealed,
  };
}

