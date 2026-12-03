/**
 * 八字基础常量：天干、地支、五行、阴阳、藏干、纳音、十神。
 * 纯数据，无副作用。
 */

/** 十天干（甲=0 … 癸=9） */
export const STEMS = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"] as const;
/** 十二地支（子=0 … 亥=11） */
export const BRANCHES = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"] as const;

export type Stem = (typeof STEMS)[number];
export type Branch = (typeof BRANCHES)[number];
export type Element = "木" | "火" | "土" | "金" | "水";
export type YinYang = "阳" | "阴";

/** 五行相生顺序：木→火→土→金→水→木 */
export const ELEMENTS: readonly Element[] = ["木", "火", "土", "金", "水"];

/** 天干五行 */
export const STEM_ELEMENT: Record<Stem, Element> = {
  甲: "木", 乙: "木", 丙: "火", 丁: "火", 戊: "土",
  己: "土", 庚: "金", 辛: "金", 壬: "水", 癸: "水",
};

/** 地支五行（按本气） */
export const BRANCH_ELEMENT: Record<Branch, Element> = {
  子: "水", 丑: "土", 寅: "木", 卯: "木", 辰: "土", 巳: "火",
  午: "火", 未: "土", 申: "金", 酉: "金", 戌: "土", 亥: "水",
};

/** 天干阴阳：甲丙戊庚壬为阳 */
export function stemYinYang(stem: Stem): YinYang {
  return STEMS.indexOf(stem) % 2 === 0 ? "阳" : "阴";
}

/** 地支阴阳：子寅辰午申戌为阳 */
export function branchYinYang(branch: Branch): YinYang {
  return BRANCHES.indexOf(branch) % 2 === 0 ? "阳" : "阴";
}

/** 藏干角色：本气 / 中气 / 余气 */
export type HiddenStemRole = "本气" | "中气" | "余气";

/**
 * 地支藏干（通行《渊海子平》/《三命通会》表，按 本气、中气、余气 排列）。
 * 注：各派对寅、申、巳等的中余气略有出入，此处采用最通行版本。
 */
export const HIDDEN_STEMS: Record<Branch, readonly Stem[]> = {
  子: ["癸"],
  丑: ["己", "癸", "辛"],
  寅: ["甲", "丙", "戊"],
  卯: ["乙"],
  辰: ["戊", "乙", "癸"],
  巳: ["丙", "戊", "庚"],
  午: ["丁", "己"],
  未: ["己", "丁", "乙"],
  申: ["庚", "壬", "戊"],
  酉: ["辛"],
  戌: ["戊", "辛", "丁"],
  亥: ["壬", "甲"],
};

/** 藏干的角色名（按位置） */
export function hiddenStemRole(index: number): HiddenStemRole {
  return index === 0 ? "本气" : index === 1 ? "中气" : "余气";
}

/** 十神名称 */
export type TenGod =
  | "比肩" | "劫财" | "食神" | "伤官" | "偏财"
  | "正财" | "七杀" | "正官" | "偏印" | "正印";

/** 五行生克：a 生 b */
export function generates(a: Element, b: Element): boolean {
  return ELEMENTS[(ELEMENTS.indexOf(a) + 1) % 5] === b;
}
/** 五行生克：a 克 b（木克土、土克水、水克火、火克金、金克木） */
export function controls(a: Element, b: Element): boolean {
  return ELEMENTS[(ELEMENTS.indexOf(a) + 2) % 5] === b;
}

/**
 * 十神：以日主（日干）为“我”，求 other 天干对我的十神。
 * 同性（同阴阳）为偏，异性为正；同我者比肩/劫财。
 */
export function tenGod(dayMaster: Stem, other: Stem): TenGod {
  const me = STEM_ELEMENT[dayMaster];
  const it = STEM_ELEMENT[other];
  const same = stemYinYang(dayMaster) === stemYinYang(other);
  if (me === it) return same ? "比肩" : "劫财";
  if (generates(me, it)) return same ? "食神" : "伤官";
  if (controls(me, it)) return same ? "偏财" : "正财";
  if (controls(it, me)) return same ? "七杀" : "正官";
  return same ? "偏印" : "正印"; // 生我
}

/** 六十甲子序号 → 干支（0=甲子） */
export function ganzhiFromIndex(index: number): { stem: Stem; branch: Branch; index: number } {
  const i = ((index % 60) + 60) % 60;
  return { stem: STEMS[i % 10], branch: BRANCHES[i % 12], index: i };
}

/** 干支 → 六十甲子序号；阴阳不配（如 甲丑）返回 -1 */
export function ganzhiIndex(stem: Stem, branch: Branch): number {
  const s = STEMS.indexOf(stem);
  const b = BRANCHES.indexOf(branch);
  if (s < 0 || b < 0 || s % 2 !== b % 2) return -1;
  for (let i = 0; i < 60; i++) if (i % 10 === s && i % 12 === b) return i;
  return -1;
}

/**
 * 六十甲子纳音（每两柱一纳音，按 甲子乙丑 起）。
 */
export const NAYIN: readonly string[] = [
  "海中金", "炉中火", "大林木", "路旁土", "剑锋金", "山头火",
  "涧下水", "城头土", "白蜡金", "杨柳木", "泉中水", "屋上土",
  "霹雳火", "松柏木", "长流水", "沙中金", "山下火", "平地木",
  "壁上土", "金箔金", "覆灯火", "天河水", "大驿土", "钗钏金",
  "桑柘木", "大溪水", "沙中土", "天上火", "石榴木", "大海水",
];

/** 某干支的纳音 */
export function nayinOf(ganzhiIdx: number): string {
  return NAYIN[Math.floor((((ganzhiIdx % 60) + 60) % 60) / 2)];
}
