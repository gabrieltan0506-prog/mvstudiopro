/**
 * 「命理细断」报告的配色模板。
 *
 * 服务端只给 BaziReportPalette（五行 + 模板号 + 理由），色值全在这里。
 * 组件不写死色值：<BaziReportTheme> 把 tokens 挂成 --bz-* CSS 变量，组件只读变量。
 *
 * 取色口径：木＝青绿 / 墨绿，火＝朱砂 / 胭脂，土＝赭 / 驼 / 暖灰，金＝月白 / 银灰 / 藕粉，水＝玄青 / 黛蓝；
 * 点缀统一用暖金。四档 level 的语义在每套里一致：
 *   strong 旺 = 偏冷的青绿；steady 平 = 主色系的浅调；weak 弱 = 赭金（与主色同为暖赭时改用石青灰）；caution 慎 = 深胭脂 / 深赭。
 * 每套都由单测检查：正文对底色、白字对深色表头、level 实色上的字都达 WCAG AA（4.5:1），四档互相可辨。
 */
import type { BaziElementZh, BaziLevel, BaziReportPalette } from "@shared/baziDiagnosis";

// ───────────────────────── 颜色工具（纯函数，单测覆盖） ─────────────────────────

/** "#abc" / "#aabbcc" → [r,g,b]（0–255） */
export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) throw new Error(`无效色值：${hex}`);
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: [number, number, number]): string {
  const c = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

function srgbToLinear(v: number): number {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.x 相对亮度 */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(srgbToLinear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x 对比度（1–21） */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** 线性混色：t=0 → a，t=1 → b */
export function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbToHex([0, 1, 2].map((i) => ca[i]! + (cb[i]! - ca[i]!) * t) as [number, number, number]);
}

/** sRGB → OKLab（L 0–1） */
export function hexToOklab(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map(srgbToLinear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** OKLab 欧氏距离 ×100（≥ 8 视为一眼可辨） */
export function deltaEOk(a: string, b: string): number {
  const pa = hexToOklab(a);
  const pb = hexToOklab(b);
  return Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]) * 100;
}

/** 两个候选里取与底色对比度更高的那个（实色格子上的字用） */
export function pickInk(bg: string, light: string, dark: string): string {
  return contrastRatio(bg, light) >= contrastRatio(bg, dark) ? light : dark;
}

/**
 * 把前景色朝 toward 逐步混，直到对每个底色都 ≥ min。用于「着色的重点句」：
 * 保留色相倾向，同时保证可读。混到底仍不够时返回 toward。
 */
export function ensureContrast(fg: string, bgs: readonly string[], min: number, toward: string): string {
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const c = t === 0 ? fg : mixHex(fg, toward, t);
    if (bgs.every((bg) => contrastRatio(c, bg) >= min)) return c;
  }
  return toward;
}

// ───────────────────────── tokens ─────────────────────────

export interface BaziLevelColor {
  /** 实色：年度条、色带格、矩阵格 */
  solid: string;
  /** 浅底：逐月表重点行、警示框底 */
  soft: string;
  /** 实色上的字（自动在白与正文色之间取对比度高者） */
  ink: string;
  /** 着色文字：在 soft / 卡片底上仍达 AA 的同色系深色 */
  fg: string;
}

export interface BaziPaletteTokens {
  templateId: string;
  /** 模板中文名（仅开发预览与站长后台用） */
  nameZh: string;
  /** 主色系五行；中性模板为 null */
  element: BaziElementZh | null;
  accentElement?: BaziElementZh;
  /** 页底渐变：上 → 下 */
  pageFrom: string;
  pageTo: string;
  /** 左缘竖色带：上（深） → 下（浅） */
  bandFrom: string;
  bandTo: string;
  /** 主色：标题、表头、总纲条 */
  primary: string;
  /** 主色上的字（表头、总纲条） */
  onPrimary: string;
  /** 主色浅底：中栏、重点行 */
  primarySoft: string;
  /** 次色：卡片顶线、副题 */
  secondary: string;
  /** 点缀金：细线、提示框左缘 */
  accent: string;
  /** 金色文字（罗马数字、横批）：达 AA 的深金 */
  accentInk: string;
  /** 正文 */
  text: string;
  /** 弱化文字（说明、页脚） */
  muted: string;
  /** 细线、边框 */
  rule: string;
  /** 卡片底 */
  card: string;
  /** 四档 */
  levels: Record<BaziLevel, BaziLevelColor>;
  /** 行内荧光底 */
  highlight: string;
  /** 提示框底 */
  calloutBg: string;
  /** 亮点句的字色（橙）：在页底、卡片、浅底上达 AA */
  markGood: string;
  /** 警告句的字色（红）：在页底、卡片、浅底上达 AA */
  markWarn: string;
  /** 深色条幅（表头、总纲条）上的亮点 / 警告字色（浅橙、浅红） */
  markGoodOnPrimary: string;
  markWarnOnPrimary: string;
}

type LevelSeed = Record<BaziLevel, string>;

interface PaletteSeed {
  templateId: string;
  nameZh: string;
  element: BaziElementZh | null;
  accentElement?: BaziElementZh;
  pageFrom: string;
  pageTo: string;
  bandFrom: string;
  bandTo: string;
  primary: string;
  primarySoft: string;
  secondary: string;
  accent?: string;
  accentInk?: string;
  text: string;
  muted: string;
  rule: string;
  card?: string;
  levels: LevelSeed;
  highlight: string;
  calloutBg?: string;
}

const WHITE = "#ffffff";
const GOLD = "#b08a4a";
const GOLD_INK = "#7f612c";
const CALLOUT = "#f8f4ea";
/** 亮点橙、警告红（各模板再按底色推到达标）；深色条幅上用浅橙、浅红 */
const MARK_GOOD = "#c2570c";
const MARK_WARN = "#c0271d";
const MARK_GOOD_LIGHT = "#ffd08a";
const MARK_WARN_LIGHT = "#ffb3a8";

function buildTokens(seed: PaletteSeed): BaziPaletteTokens {
  const card = seed.card ?? WHITE;
  const levels = {} as Record<BaziLevel, BaziLevelColor>;
  for (const lv of BAZI_LEVELS) {
    const solid = seed.levels[lv];
    const soft = mixHex(solid, card, lv === "steady" ? 0.55 : lv === "caution" ? 0.88 : 0.84);
    const ink = pickInk(solid, WHITE, seed.text);
    const fg = ensureContrast(solid, [soft, card, seed.pageTo], 4.5, seed.text);
    levels[lv] = { solid, soft, ink, fg };
  }
  return {
    templateId: seed.templateId,
    nameZh: seed.nameZh,
    element: seed.element,
    accentElement: seed.accentElement,
    pageFrom: seed.pageFrom,
    pageTo: seed.pageTo,
    bandFrom: seed.bandFrom,
    bandTo: seed.bandTo,
    primary: seed.primary,
    onPrimary: WHITE,
    primarySoft: seed.primarySoft,
    secondary: seed.secondary,
    accent: seed.accent ?? GOLD,
    accentInk: seed.accentInk ?? GOLD_INK,
    text: seed.text,
    muted: seed.muted,
    rule: seed.rule,
    card,
    levels,
    highlight: seed.highlight,
    calloutBg: seed.calloutBg ?? CALLOUT,
    ...markTokens(seed, card),
  };
}

function markTokens(seed: PaletteSeed, card: string): Pick<BaziPaletteTokens, "markGood" | "markWarn" | "markGoodOnPrimary" | "markWarnOnPrimary"> {
  const bgs = [seed.pageFrom, seed.pageTo, card, seed.primarySoft, seed.calloutBg ?? CALLOUT, seed.highlight];
  return {
    markGood: ensureContrast(MARK_GOOD, bgs, 4.5, "#7a3206"),
    markWarn: ensureContrast(MARK_WARN, bgs, 4.5, "#7d120c"),
    markGoodOnPrimary: ensureContrast(MARK_GOOD_LIGHT, [seed.primary], 4.5, WHITE),
    markWarnOnPrimary: ensureContrast(MARK_WARN_LIGHT, [seed.primary], 4.5, WHITE),
  };
}

export const BAZI_LEVELS: readonly BaziLevel[] = ["strong", "steady", "weak", "caution"];

/** 图例与格内的缺省字（组件可传入覆盖，如「顺 进账」） */
export const BAZI_LEVEL_LABEL_ZH: Record<BaziLevel, string> = {
  strong: "旺",
  steady: "平",
  weak: "弱",
  caution: "慎",
};

// ───────────────────────── 模板 ─────────────────────────

const SEEDS: PaletteSeed[] = [
  // ── 木 ──
  {
    templateId: "wood-default",
    nameZh: "墨绿 · 浅青白",
    element: "木",
    pageFrom: "#ffffff",
    pageTo: "#ecf3ee",
    bandFrom: "#2c5545",
    bandTo: "#9cc0a9",
    primary: "#2e5847",
    primarySoft: "#e8f1eb",
    secondary: "#5e8b75",
    text: "#1e2a24",
    muted: "#56635c",
    rule: "#d2ded6",
    levels: { strong: "#467f62", steady: "#c4dacb", weak: "#c19a5b", caution: "#9a4636" },
    highlight: "#efe0bd",
  },
  {
    templateId: "wood-fire-spring",
    nameZh: "青绿 · 胭脂",
    element: "木",
    accentElement: "火",
    pageFrom: "#fffdfc",
    pageTo: "#eef3f0",
    bandFrom: "#2b574f",
    bandTo: "#d7a7a5",
    primary: "#2b5a51",
    primarySoft: "#e6efec",
    secondary: "#b5605f",
    text: "#1f2826",
    muted: "#57625f",
    rule: "#d6e0dc",
    levels: { strong: "#3d7f62", steady: "#c8d7cf", weak: "#c19c5f", caution: "#943840" },
    highlight: "#f4d9d6",
  },
  // ── 火 ──
  {
    templateId: "fire-default",
    nameZh: "朱砂 · 胭脂",
    element: "火",
    pageFrom: "#fffdfb",
    pageTo: "#f7ebe5",
    bandFrom: "#7c2a24",
    bandTo: "#e3ac9e",
    primary: "#842f28",
    primarySoft: "#f8e9e4",
    secondary: "#bf6656",
    text: "#2c1f1b",
    muted: "#6a5650",
    rule: "#ecd6ce",
    levels: { strong: "#537b60", steady: "#edc6bb", weak: "#bf9658", caution: "#57201c" },
    highlight: "#f6d8cd",
  },
  {
    templateId: "fire-earth-ochre",
    nameZh: "朱砂 · 赭石",
    element: "火",
    accentElement: "土",
    pageFrom: "#fffcf8",
    pageTo: "#f4e9df",
    bandFrom: "#6f2e20",
    bandTo: "#d9b096",
    primary: "#7a3423",
    primarySoft: "#f6e8df",
    secondary: "#a57c56",
    text: "#2b211b",
    muted: "#66584e",
    rule: "#e8d9cc",
    levels: { strong: "#5c7c59", steady: "#e2c6b3", weak: "#8794a0", caution: "#4c1d18" },
    highlight: "#f2dcc8",
  },
  // ── 土 ──
  {
    templateId: "earth-default",
    nameZh: "赭 · 驼",
    element: "土",
    pageFrom: "#fffdf9",
    pageTo: "#f2ebe1",
    bandFrom: "#5c4029",
    bandTo: "#cfb898",
    primary: "#664630",
    primarySoft: "#f3ebe0",
    secondary: "#a0805c",
    text: "#2a231c",
    muted: "#665b50",
    rule: "#e3d7c6",
    levels: { strong: "#5b7b54", steady: "#ddc9b0", weak: "#8a96a0", caution: "#7c3627" },
    highlight: "#ecdcc0",
  },
  {
    templateId: "earth-metal-camel",
    nameZh: "驼 · 月白",
    element: "土",
    accentElement: "金",
    pageFrom: "#fefefc",
    pageTo: "#efece7",
    bandFrom: "#4f4033",
    bandTo: "#c9c0b4",
    primary: "#594838",
    primarySoft: "#f1ede6",
    secondary: "#9a9286",
    text: "#27231f",
    muted: "#625b53",
    rule: "#e0dad2",
    levels: { strong: "#597b66", steady: "#d5cdc2", weak: "#bb9a5e", caution: "#7a3832" },
    highlight: "#e9dfcb",
  },
  // ── 金 ──
  {
    templateId: "metal-default",
    nameZh: "月白 · 银灰",
    element: "金",
    pageFrom: "#fdfdfe",
    pageTo: "#edf0f3",
    bandFrom: "#3e4753",
    bandTo: "#b9c1cb",
    primary: "#434d5a",
    primarySoft: "#ebeef2",
    secondary: "#7f8b99",
    text: "#21262d",
    muted: "#5b6470",
    rule: "#d7dce2",
    levels: { strong: "#4b7c6f", steady: "#ccd3dc", weak: "#bd9b5f", caution: "#7b3443" },
    highlight: "#e8e0c9",
  },
  {
    templateId: "metal-water-lotus",
    nameZh: "藕粉 · 深紫红",
    element: "金",
    accentElement: "水",
    pageFrom: "#fdfafb",
    pageTo: "#f1e3e8",
    bandFrom: "#5a2840",
    bandTo: "#c9a1ae",
    primary: "#5f2b41",
    primarySoft: "#f5e8ed",
    secondary: "#a66f82",
    text: "#2d2127",
    muted: "#6a5a62",
    rule: "#e6d3da",
    levels: { strong: "#60795e", steady: "#dfbfc8", weak: "#b8985f", caution: "#5b2038" },
    highlight: "#f0d0da",
  },
  {
    templateId: "metal-water-silver",
    nameZh: "银灰 · 黛蓝",
    element: "金",
    accentElement: "水",
    pageFrom: "#fcfdfd",
    pageTo: "#e9edf1",
    bandFrom: "#2d3b4d",
    bandTo: "#b4c0cc",
    primary: "#354659",
    primarySoft: "#e8edf2",
    secondary: "#7a8b9e",
    text: "#1f252c",
    muted: "#59636e",
    rule: "#d5dce3",
    levels: { strong: "#4a7c6f", steady: "#c5cfdc", weak: "#bc9a60", caution: "#7f3142" },
    highlight: "#dfe4c9",
  },
  // ── 水 ──
  {
    templateId: "water-default",
    nameZh: "玄青 · 黛蓝",
    element: "水",
    pageFrom: "#fcfdfe",
    pageTo: "#e8edf4",
    bandFrom: "#1c2b41",
    bandTo: "#9fb3c9",
    primary: "#22354e",
    primarySoft: "#e5ebf3",
    secondary: "#56718f",
    text: "#1b232f",
    muted: "#566273",
    rule: "#d1dae5",
    levels: { strong: "#497c6f", steady: "#c3d1e1", weak: "#bf9c5f", caution: "#7c3340" },
    highlight: "#e4dcc3",
  },
  {
    templateId: "water-wood-indigo",
    nameZh: "黛蓝 · 青绿",
    element: "水",
    accentElement: "木",
    pageFrom: "#fbfdfd",
    pageTo: "#e7f0f0",
    bandFrom: "#1d3a4b",
    bandTo: "#a0c4c0",
    primary: "#23465a",
    primarySoft: "#e4eef1",
    secondary: "#5a8a80",
    text: "#1a2529",
    muted: "#53656a",
    rule: "#d0dfe1",
    levels: { strong: "#437e64", steady: "#bdd5d7", weak: "#c09d60", caution: "#883744" },
    highlight: "#e3e6c6",
  },
];

// ───────────────────────── 主色 × 辅色 组合模板（每个命主各有风格） ─────────────────────────

const ELEMENT_KEY: Record<BaziElementZh, string> = { 木: "wood", 火: "fire", 土: "earth", 金: "metal", 水: "water" };
export const BAZI_ELEMENTS_ZH: readonly BaziElementZh[] = ["木", "火", "土", "金", "水"];

/** 主色 × 辅色 的模板号：同五行（或没有辅色）就是该五行的缺省模板 */
export function baziPairTemplateId(element: BaziElementZh, accentElement?: BaziElementZh | null): string {
  if (!accentElement || accentElement === element) return `${ELEMENT_KEY[element]}-default`;
  return `pair-${ELEMENT_KEY[element]}-${ELEMENT_KEY[accentElement]}`;
}

/** 辅色一侧给什么：卡片顶线与副题（secondary）、左缘色带、细线与点缀、荧光底，外加往页底里掺的一点色 */
interface AccentSeed { nameZh: string; secondary: string; bandFrom: string; bandTo: string; accent: string; accentInk: string; highlight: string; tint: string }
const ACCENT_SEEDS: Record<BaziElementZh, AccentSeed> = {
  木: { nameZh: "青绿", secondary: "#5e8b75", bandFrom: "#2c5545", bandTo: "#9cc0a9", accent: "#5f9479", accentInk: "#2f6a4c", highlight: "#d9ead8", tint: "#d5e8dc" },
  火: { nameZh: "胭脂", secondary: "#b5605f", bandFrom: "#7c2a24", bandTo: "#e3ac9e", accent: "#c0564a", accentInk: "#8e3329", highlight: "#f6d8cd", tint: "#f3d6cc" },
  土: { nameZh: "暖金", secondary: "#a0805c", bandFrom: "#7a5a2e", bandTo: "#c9a45e", accent: "#b08a4a", accentInk: "#7f612c", highlight: "#ecdcc0", tint: "#ecdcc0" },
  金: { nameZh: "藕粉", secondary: "#a66f82", bandFrom: "#5a3a48", bandTo: "#d6bcc6", accent: "#b88a9b", accentInk: "#7a4f61", highlight: "#f0d6de", tint: "#ecd3da" },
  水: { nameZh: "黛蓝", secondary: "#56718f", bandFrom: "#1c2b41", bandTo: "#9fb3c9", accent: "#5c7ea6", accentInk: "#2f527c", highlight: "#d7e2ef", tint: "#cfdcec" },
};

/** 主色一侧取该五行缺省模板的底色、标题色、正文色与四档；这里只放主色的中文名 */
const MAIN_NAME_ZH: Record<BaziElementZh, string> = { 木: "墨绿", 火: "朱砂", 土: "赭驼", 金: "月白", 水: "玄青" };

const MAIN_TINT: Record<BaziElementZh, string> = { 木: "#cfe3d6", 火: "#f1d3c8", 土: "#e8d8bf", 金: "#dcdfe6", 水: "#cbd8ea" };
/** 组合模板里把木、金两套主色的色相再拉开一点（墨绿更绿、月白一系的标题色偏青紫），免得两位命主看着像一套 */
const PAIR_PRIMARY: Partial<Record<BaziElementZh, { primary: string; bandFrom: string }>> = {
  木: { primary: "#1f5a3d", bandFrom: "#1c5238" },
  金: { primary: "#464868", bandFrom: "#3f4163" },
};

/** 站长认可的样稿：土 × 金＝藕色底、金色条、绛紫标题、栗色字 */
const EARTH_METAL_LOTUS: PaletteSeed = {
  templateId: "pair-earth-metal",
  nameZh: "藕色 · 金 · 绛紫",
  element: "土",
  accentElement: "金",
  pageFrom: "#fcf7f3",
  pageTo: "#f1e1da",
  bandFrom: "#6b4a26",
  bandTo: "#c9a45e",
  primary: "#5b2a30",
  primarySoft: "#f6e9e3",
  secondary: "#a47a32",
  accent: "#b8904a",
  accentInk: "#7a5a1e",
  text: "#3d2428",
  muted: "#6b4f52",
  rule: "#e3cfc6",
  levels: { strong: "#5d7c5a", steady: "#dcc0b6", weak: "#8794a0", caution: "#7c2f33" },
  highlight: "#f1dccf",
};

function pairSeed(main: PaletteSeed, element: BaziElementZh, accentElement: BaziElementZh): PaletteSeed {
  if (element === "土" && accentElement === "金") return EARTH_METAL_LOTUS;
  const a = ACCENT_SEEDS[accentElement];
  // 页底：主色自己的浅调压实一点，再掺一点辅色；左缘色带上深下浅＝主色深 → 辅色浅
  const pageTo = mixHex(mixHex(main.pageTo, MAIN_TINT[element], 0.4), a.tint, 0.25);
  const card = main.card ?? WHITE;
  const bgs = [main.pageFrom, pageTo, card, main.primarySoft, main.calloutBg ?? CALLOUT];
  // 「平」这一档是主色浅调：页底掺了辅色之后要是糊进纸色，就往主色里压深一点
  let steady = main.levels.steady;
  for (let k = 0; k < 8 && deltaEOk(steady, pageTo) < 9; k++) steady = mixHex(steady, main.primary, 0.08);
  return {
    ...main,
    templateId: baziPairTemplateId(element, accentElement),
    nameZh: `${MAIN_NAME_ZH[element]} · ${a.nameZh}`,
    element,
    accentElement,
    pageTo,
    primary: PAIR_PRIMARY[element]?.primary ?? main.primary,
    bandFrom: PAIR_PRIMARY[element]?.bandFrom ?? main.bandFrom,
    bandTo: a.bandTo,
    secondary: a.secondary,
    accent: a.accent,
    accentInk: ensureContrast(a.accentInk, bgs, 4.5, main.text),
    muted: ensureContrast(main.muted, bgs, 4.5, main.text),
    highlight: a.highlight,
    levels: { ...main.levels, steady },
  };
}

const DEFAULT_SEED_BY_ELEMENT = (el: BaziElementZh) => SEEDS.find((x) => x.templateId === `${ELEMENT_KEY[el]}-default`)!;

const PAIR_SEEDS: PaletteSeed[] = BAZI_ELEMENTS_ZH.flatMap((m) =>
  BAZI_ELEMENTS_ZH.filter((a) => a !== m).map((a) => pairSeed(DEFAULT_SEED_BY_ELEMENT(m), m, a)),
);

/** 中性模板：五行与模板都不认识时用 */
export const BAZI_NEUTRAL_TEMPLATE_ID = "neutral-paper";

const NEUTRAL_SEED: PaletteSeed = {
  templateId: BAZI_NEUTRAL_TEMPLATE_ID,
  nameZh: "素纸 · 墨",
  element: null,
  pageFrom: "#fefefd",
  pageTo: "#f1efeb",
  bandFrom: "#3b3834",
  bandTo: "#c4bfb7",
  primary: "#3d3a36",
  primarySoft: "#efede9",
  secondary: "#857f76",
  text: "#24221f",
  muted: "#5f5a54",
  rule: "#dfdbd5",
  levels: { strong: "#577b68", steady: "#d5d0c8", weak: "#b8975c", caution: "#833f39" },
  highlight: "#ebe0c6",
};

export const BAZI_PALETTES: Readonly<Record<string, BaziPaletteTokens>> = Object.freeze(
  Object.fromEntries([...SEEDS, ...PAIR_SEEDS, NEUTRAL_SEED].map((s) => [s.templateId, buildTokens(s)])),
);

/** 固定顺序（按五行木火土金水分组，组内缺省在前），给预览与后台切换用 */
export const BAZI_PALETTE_ORDER: readonly string[] = [...SEEDS.map((s) => s.templateId), ...PAIR_SEEDS.map((s) => s.templateId), BAZI_NEUTRAL_TEMPLATE_ID];

/** 每个五行的缺省模板 */
export const BAZI_ELEMENT_DEFAULT_TEMPLATE: Record<BaziElementZh, string> = {
  木: "wood-default",
  火: "fire-default",
  土: "earth-default",
  金: "metal-default",
  水: "water-default",
};

/**
 * 按 templateId 取模板；缺省模板号（*-default）且带辅色时取「主色 × 辅色」组合模板；不认识的 templateId 退回该 element 的缺省；
 * element 也不认识（或 palette 缺省）时退回中性模板。
 */
export function resolveBaziPalette(palette: BaziReportPalette | undefined): BaziPaletteTokens {
  const neutral = BAZI_PALETTES[BAZI_NEUTRAL_TEMPLATE_ID]!;
  if (!palette) return neutral;
  const byId = palette.templateId ? BAZI_PALETTES[palette.templateId] : undefined;
  // 服务端缺省只给「某五行-default」：有辅色时取「主色 × 辅色」那一套，同承载的命主也各有风格；
  // 指名了别的模板（如 metal-water-lotus）就照指名的来。
  const isDefaultId = !palette.templateId || /-default$/.test(palette.templateId) || !byId;
  const hasElement = (BAZI_ELEMENTS_ZH as readonly string[]).indexOf(palette.element) >= 0;
  const accent = palette.accentElement;
  if (isDefaultId && hasElement && accent && accent !== palette.element && (BAZI_ELEMENTS_ZH as readonly string[]).indexOf(accent) >= 0) {
    const pair = BAZI_PALETTES[baziPairTemplateId(palette.element, accent)];
    if (pair) return pair;
  }
  if (byId) return byId;
  const fallbackId = (BAZI_ELEMENT_DEFAULT_TEMPLATE as Record<string, string | undefined>)[palette.element];
  return (fallbackId && BAZI_PALETTES[fallbackId]) || neutral;
}

/** tokens → CSS 变量（--bz-*） */
export function paletteCssVars(t: BaziPaletteTokens): Record<string, string> {
  const vars: Record<string, string> = {
    "--bz-page-from": t.pageFrom,
    "--bz-page-to": t.pageTo,
    "--bz-band-from": t.bandFrom,
    "--bz-band-to": t.bandTo,
    "--bz-primary": t.primary,
    "--bz-on-primary": t.onPrimary,
    "--bz-primary-soft": t.primarySoft,
    "--bz-secondary": t.secondary,
    "--bz-accent": t.accent,
    "--bz-accent-ink": t.accentInk,
    "--bz-text": t.text,
    "--bz-muted": t.muted,
    "--bz-rule": t.rule,
    "--bz-card": t.card,
    "--bz-highlight": t.highlight,
    "--bz-callout": t.calloutBg,
    "--bz-good": t.markGood,
    "--bz-warn": t.markWarn,
    "--bz-good-on": t.markGoodOnPrimary,
    "--bz-warn-on": t.markWarnOnPrimary,
  };
  for (const lv of BAZI_LEVELS) {
    const c = t.levels[lv];
    vars[`--bz-${lv}`] = c.solid;
    vars[`--bz-${lv}-soft`] = c.soft;
    vars[`--bz-${lv}-ink`] = c.ink;
    vars[`--bz-${lv}-fg`] = c.fg;
  }
  return vars;
}

// ───────────────────────── 报告图表配色（做功路线图、旺点、家外家里） ─────────────────────────

/**
 * 图表配色随报告模板（含命主手选色调）：左「家外」底取点缀金的浅调、右「家里」底取主色浅底，日主节点用主色反白。
 * 关系线的颜色固定（生蓝、合黄、暗合紫、六合绿、会棕、刑冲穿破红），不随模板变，免得换了色调就认不出线。
 */
export function reportChartThemeOf(t: BaziPaletteTokens): {
  outsideBg: string; insideBg: string; outsideInk: string; insideInk: string; nodeBg: string; nodeStroke: string;
  dayBg: string; dayInk: string; text: string; muted: string; labelBg: string;
} {
  return {
    outsideBg: mixHex(t.accent, WHITE, 0.82),
    insideBg: t.primarySoft,
    outsideInk: t.accentInk,
    insideInk: t.primary,
    nodeBg: t.card,
    nodeStroke: t.rule,
    dayBg: t.primary,
    dayInk: t.onPrimary,
    text: t.text,
    muted: t.muted,
    labelBg: t.card,
  };
}
