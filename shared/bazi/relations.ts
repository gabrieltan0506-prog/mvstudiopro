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
  BRANCHES, BRANCH_ELEMENT, HIDDEN_STEMS, STEMS, STEM_ELEMENT, controls, stemYinYang,
  type Branch, type Element, type Stem,
} from "./constants";

/** 关系检测中的位置标签：原局四柱，或 大运、流年（及测试中可用任意字符串） */
export type Position = "year" | "month" | "day" | "hour" | "luck" | "annual" | (string & {});

/** 带位置的柱 */
export interface PositionedPillar {
  position: Position;
  stem: Stem;
  branch: Branch;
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
 * 关系口径（1.2.0 起）：
 * - common（默认）：引擎原有的通行口径——六破、子卯刑、辰午酉亥自刑、寅巳申 / 丑戌未 两两即刑。
 * - mangpai：外部公开实现中的「盲派口径」（待视频确认，非课程定论）：
 *   破只有 子卯、卯午；子卯算破不算刑；不计自刑；三刑不全时 寅巳按穿、寅申按冲、巳申按合、丑未按冲
 *   （即这几对不再另列相刑），丑戌、未戌 两两仍按刑；三字齐全才列三刑。
 *   注：课程视频第 3 课只举过子卯、卯午两组相破（原话是「比如说」，未说只有这两组）。
 * 暗合组数另见 extras 的 hiddenCombineMode，不在此处。
 */
export type RelationProfile = "common" | "mangpai";

/** 关系检测选项 */
export interface RelationOptions {
  /** 关系口径（默认 common，结果与 1.1.0 完全一致，只多出 distance / effective 两个字段） */
  profile?: RelationProfile;
}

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
   * 是否在原局起作用（1.2.0 起）：原局内隔两柱为 false（课程视频第 1 课 43:09、第 2 课 38:40：
   * 隔两柱原局不作用，要大运流年来才作用）；其余为 true。只是标注，关系照常列出。
   */
  effective?: boolean;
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
  /** 是否在原局起作用（1.2.0 起，见 StemRelation.effective） */
  effective?: boolean;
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
/** mangpai 口径的相破（不分方向）：子卯、卯午（待视频确认） */
export const BRANCH_DESTRUCTIONS_MANGPAI: ReadonlyArray<readonly [Branch, Branch]> = [
  ["子", "卯"], ["卯", "午"],
];
/** mangpai 口径下两字即刑的组（其余三刑成员两两不另列刑）：丑戌、未戌（待视频确认） */
export const BRANCH_PAIR_PUNISHMENTS_MANGPAI: ReadonlyArray<readonly [Branch, Branch]> = [
  ["丑", "戌"], ["戌", "未"],
];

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

/** 某距离在原局是否起作用：隔两柱不作用（课程视频第 1、2 课定论），其余起作用 */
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
export function detectStemRelations(pillars: readonly PositionedPillar[], _opts: RelationOptions = {}): StemRelation[] {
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
  return out.map(withDistance);
}

/** 地支关系（两两 + 三元组）；opts.profile 见 {@link RelationProfile} */
export function detectBranchRelations(pillars: readonly PositionedPillar[], opts: RelationOptions = {}): BranchRelation[] {
  const mangpai = opts.profile === "mangpai";
  const out: BranchRelation[] = [];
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
        if (samePair(A, B, x, y)) out.push({ type: "sixCombine", name: "六合", aliases: ["地支六合"], members, element: el });
      }
      for (const [s, w, m, el] of BRANCH_TRIPLE_COMBINES) {
        if (samePair(A, B, s, w)) out.push({ type: "halfCombine", name: "半合", aliases: ["生旺半合"], subtype: "生旺半合", members, element: el });
        if (samePair(A, B, w, m)) out.push({ type: "halfCombine", name: "半合", aliases: ["旺墓半合"], subtype: "旺墓半合", members, element: el });
        if (samePair(A, B, s, m)) out.push({ type: "archCombine", name: "拱合", aliases: ["生墓拱合", "半合（缺旺神）"], subtype: "生墓拱合", members, element: el });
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
      for (const [p, q, r, sub] of BRANCH_TRIPLE_PUNISHMENTS) {
        if (mangpai) {
          if (sub !== "恃势之刑") continue;
          for (const [x, y] of BRANCH_PAIR_PUNISHMENTS_MANGPAI) {
            if (A === x && B === y) out.push({ type: "punishment", name: "相刑", aliases: ["刑"], subtype: sub, members, from: a.position, to: b.position });
            else if (B === x && A === y) out.push({ type: "punishment", name: "相刑", aliases: ["刑"], subtype: sub, members, from: b.position, to: a.position });
          }
          continue;
        }
        const cyc: Array<[Branch, Branch]> = [[p, q], [q, r], [r, p]];
        for (const [from, to] of cyc) {
          if (A === from && B === to) out.push({ type: "punishment", name: "相刑", aliases: ["刑"], subtype: sub, members, from: a.position, to: b.position });
          else if (B === from && A === to) out.push({ type: "punishment", name: "相刑", aliases: ["刑"], subtype: sub, members, from: b.position, to: a.position });
        }
      }
      {
        const [z, m] = BRANCH_ZI_MAO_PUNISHMENT;
        if (!mangpai && samePair(A, B, z, m)) {
          const zFirst = A === z;
          out.push({
            type: "punishment", name: "相刑", aliases: ["子卯刑", "刑"], subtype: "无礼之刑", members,
            from: zFirst ? a.position : b.position, to: zFirst ? b.position : a.position,
          });
        }
      }
      if (!mangpai && A === B && BRANCH_SELF_PUNISHMENT.includes(A)) {
        out.push({ type: "selfPunishment", name: "自刑", aliases: ["刑"], members });
      }
      for (const [x, y] of BRANCH_HARMS) {
        if (samePair(A, B, x, y)) out.push({ type: "harm", name: "六害", aliases: ["相害", "相穿", "穿"], members });
      }
      for (const [x, y] of mangpai ? BRANCH_DESTRUCTIONS_MANGPAI : BRANCH_DESTRUCTIONS) {
        if (samePair(A, B, x, y)) out.push({ type: "destruction", name: "相破", aliases: ["破"], members });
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
        for (const [x, y, z, el] of BRANCH_DIRECTIONAL) {
          if (isSet(x, y, z)) out.push({ type: "directionalCombine", name: "三会", aliases: ["三会方", "会方"], members: orderBy(tri, [x, y, z]).map(mem), element: el });
        }
        for (const [x, y, z, sub] of BRANCH_TRIPLE_PUNISHMENTS) {
          if (isSet(x, y, z)) out.push({ type: "triplePunishment", name: "三刑", aliases: ["三刑全"], subtype: sub, members: orderBy(tri, [x, y, z]).map(mem) });
        }
      }
    }
  }
  return out.map(withDistance);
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
  const all = detectRelations([...natal, ...external], opts);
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
    if (!["辰", "戌", "丑", "未"].includes(p.branch)) continue;
    const tombOf = (["木", "火", "土", "金", "水"] as Element[]).filter((e) => tombBranchOf(e, earthTomb) === p.branch);
    const entrants: TombInfo["entrants"] = [];
    for (const q of pillars) {
      const se = STEM_ELEMENT[q.stem];
      if (tombOf.includes(se)) entrants.push({ position: q.position, kind: "stem", char: q.stem, element: se });
      if (q.position === p.position) continue;
      const be = BRANCH_ELEMENT[q.branch];
      if (tombOf.includes(be)) entrants.push({ position: q.position, kind: "branch", char: q.branch, element: be });
    }
    out.push({ position: p.position, branch: p.branch, stored: [...HIDDEN_STEMS[p.branch]], tombOf, entrants });
  }
  return out;
}

// ---------------- 禄、羊刃 ----------------

/** 十干禄 */
export const LU: Record<Stem, Branch> = {
  甲: "寅", 乙: "卯", 丙: "巳", 丁: "午", 戊: "巳", 己: "午", 庚: "申", 辛: "酉", 壬: "亥", 癸: "子",
};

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
 * 依据课程视频第 9 课（10:00–11:10、13:00）：羊刃表 甲卯 乙寅 丙午 丁巳 戊午 己巳 庚酉 辛申 壬子 癸亥；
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
  /** 宫位名：仅日干之禄落原局四支时给出（年支岁禄、月支建禄、日支专禄、时支归禄；课程视频第 9 课） */
  luPalace?: LuPalaceName;
}

/** 禄的宫位名 */
export type LuPalaceName = "岁禄" | "建禄" | "专禄" | "归禄";

/** 日干之禄落原局各支的宫位名：年支岁禄、月支建禄、日支专禄、时支归禄（日落归时） */
export const LU_PALACE_NAME: Readonly<Record<"year" | "month" | "day" | "hour", LuPalaceName>> = {
  year: "岁禄", month: "建禄", day: "专禄", hour: "归禄",
};

/** 对每个天干，找出其禄、羊刃落在哪些地支位置；日干之禄落原局四支时附宫位名 luPalace */
export function detectLuRen(pillars: readonly PositionedPillar[], mode: YinRenMode = DEFAULT_YIN_REN_MODE): LuRenHit[] {
  const out: LuRenHit[] = [];
  for (const s of pillars) {
    const lu = LU[s.stem];
    const ren = yangRenOf(s.stem, mode);
    for (const b of pillars) {
      if (b.branch === lu) {
        const palace = s.position === "day" ? (LU_PALACE_NAME as Partial<Record<string, LuPalaceName>>)[b.position] : undefined;
        out.push({ type: "lu", name: "禄", stemPosition: s.position, stem: s.stem, branchPosition: b.position, branch: b.branch, ...(palace ? { luPalace: palace } : {}) });
      }
      if (ren && b.branch === ren) out.push({ type: "yangRen", name: "羊刃", stemPosition: s.position, stem: s.stem, branchPosition: b.position, branch: b.branch });
    }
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
      .filter((p) => voidBranches.includes(p.branch))
      .map((p) => ({ position: p.position, branch: p.branch }));
    return { basis, xunHead, voidBranches, hits };
  });
}

export { HIDDEN_STEMS };
