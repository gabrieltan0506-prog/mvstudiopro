/**
 * 报告组件用到的纯函数（不依赖 React / DOM，单测覆盖）。
 */
import type { BaziLevel, BaziMonthRow } from "@shared/baziDiagnosis";

const ROMAN: [number, string][] = [
  [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"],
  [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
];

/** 节号 → 罗马数字（1 → I）；非正整数原样转字符串 */
export function toRoman(n: number): string {
  if (!Number.isInteger(n) || n <= 0 || n >= 4000) return String(n);
  let out = "";
  let rest = n;
  for (const [v, s] of ROMAN) {
    while (rest >= v) {
      out += s;
      rest -= v;
    }
  }
  return out;
}

const ZH_DIGIT = ["〇", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

/** 2027 → 二〇二七 */
export function yearZh(year: number): string {
  return String(year)
    .split("")
    .map((c) => (/\d/.test(c) ? ZH_DIGIT[Number(c)] : c))
    .join("");
}

/** 页码补两位：3 → "03" */
export function padPageNumber(n: number | string | undefined): string {
  if (n === undefined || n === "") return "";
  if (typeof n === "string") return n;
  return n < 10 && n >= 0 ? `0${n}` : String(n);
}

/**
 * 年度分值 → 条宽百分比。分值先夹到 0–100；非零分值至少给 minPct，
 * 免得很低的年份只剩一条看不见的线（数值另有条尾文字，不影响读数）。
 */
export function scoreToWidthPct(score: number, minPct = 4): number {
  if (!Number.isFinite(score)) return 0;
  const s = Math.min(100, Math.max(0, score));
  if (s === 0) return 0;
  return Math.max(minPct, Math.round(s * 10) / 10);
}

/** 月建地支顺序：寅月（立春）起 */
export const MONTH_BRANCHES = ["寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥", "子", "丑"] as const;

/** 地支 → 所在公历月（寅 → 2 月 … 子 → 12 月，丑 → 1 月） */
export function branchToSolarMonth(branch: string): number | null {
  const i = MONTH_BRANCHES.indexOf(branch as (typeof MONTH_BRANCHES)[number]);
  if (i < 0) return null;
  return ((i + 1) % 12) + 1;
}

/** 从干支取地支（第二个字）；只有一个字时就当地支 */
export function branchOf(ganzhi: string): string {
  const g = ganzhi.trim();
  return g.length >= 2 ? g.charAt(1) : g;
}

/** 从起止「4/5–5/5」取起始月；取不到返回 null */
export function startMonthOf(rangeZh: string): number | null {
  const m = /^\s*(\d{1,2})\s*[\/月.]/.exec(rangeZh);
  if (!m) return null;
  const v = Number(m[1]);
  return v >= 1 && v <= 12 ? v : null;
}

export interface MonthStripCell {
  /** 0–11，寅月在 0 */
  slot: number;
  /** 该格的月建地支 */
  branch: string;
  /** 月份标签，如「4月」 */
  monthLabelZh: string;
  /** 没有数据的格为 null */
  row: BaziMonthRow | null;
}

/**
 * 一年的逐月色带排布：固定 12 格，寅月起到丑月止，按月建地支落格。
 * 同一地支出现两次（例如年初、年尾各有一个丑月）时只取第一次，表格里仍全部列出。
 * 地支认不出的行按出现顺序补进空格。
 */
export function monthStripLayout(rows: readonly BaziMonthRow[]): MonthStripCell[] {
  const cells: MonthStripCell[] = MONTH_BRANCHES.map((b, slot) => ({
    slot,
    branch: b,
    monthLabelZh: `${branchToSolarMonth(b)}月`,
    row: null,
  }));
  const orphans: BaziMonthRow[] = [];
  for (const r of rows) {
    const i = MONTH_BRANCHES.indexOf(branchOf(r.ganzhi) as (typeof MONTH_BRANCHES)[number]);
    if (i < 0) {
      orphans.push(r);
      continue;
    }
    if (!cells[i]!.row) cells[i]!.row = r;
  }
  for (const r of orphans) {
    const empty = cells.find((c) => !c.row);
    if (!empty) break;
    empty.row = r;
    const m = startMonthOf(r.rangeZh);
    if (m) empty.monthLabelZh = `${m}月`;
  }
  return cells;
}

/** 按年份分组（保持年份升序、组内原顺序） */
export function groupMonthsByYear(rows: readonly BaziMonthRow[]): { year: number; rows: BaziMonthRow[] }[] {
  const map = new Map<number, BaziMonthRow[]>();
  for (const r of rows) {
    const list = map.get(r.year);
    if (list) list.push(r);
    else map.set(r.year, [r]);
  }
  return Array.from(map.entries()).sort((a, b) => a[0] - b[0]).map(([year, list]) => ({ year, rows: list }));
}

/**
 * 卡片分行：不超过 max 张一行，尽量均匀，多的放前面。
 * 4 张且 max≥4 → 一行四张；5 → [3,2]；7 → [3,2,2]。
 */
export function cardRowSizes(n: number, max = 3): number[] {
  if (n <= 0) return [];
  if (n <= Math.max(max, 4) && n <= 4) return [n];
  const rows = Math.ceil(n / max);
  const base = Math.floor(n / rows);
  const extra = n % rows;
  return Array.from({ length: rows }, (_, i) => base + (i < extra ? 1 : 0));
}

/** 统计每档出现次数（图例只列出现过的档，避免空图例） */
export function levelsPresent(levels: readonly BaziLevel[]): BaziLevel[] {
  const order: BaziLevel[] = ["strong", "steady", "weak", "caution"];
  const set = new Set(levels);
  return order.filter((l) => set.has(l));
}

/**
 * 时间点的具体日期：最多列 max 个，用「 · 」连；多出来的以「等」收尾。空数组返回空串。
 */
export function formatTimingDates(dates: readonly string[], max = 6): string {
  const clean = dates.map((d) => d.trim()).filter((d) => d.length > 0);
  if (!clean.length) return "";
  const shown = clean.slice(0, Math.max(1, max)).join(" · ");
  return clean.length > max ? `${shown} 等` : shown;
}

/** 时间线排布：保持原顺序；同一年连续出现时只在第一条标年份 */
export function timingYearMarks<T extends { year: number }>(points: readonly T[]): { point: T; showYear: boolean }[] {
  return points.map((point, i) => ({ point, showYear: i === 0 || points[i - 1]!.year !== point.year }));
}

/** 原局结构表的一行（展平后；结果页与 PDF 共用） */
export interface StructureTableRow {
  /** 类别，如「地支合 · 六合」 */
  groupZh: string;
  /** 本类第一行（展示时类别只写一次） */
  /** 组的 key（如 hiddenCombine、selfCombine、tomb；查「特有」标签用；旧数据可能没有） */
  groupKey?: string;
  groupStart: boolean;
  /** 本类行数（合并单元格用） */
  groupSize: number;
  labelZh: string;
  membersZh: string;
  sideZh: string;
  /** 「相邻 · 生效」这样的合写 */
  stateZh: string;
  noteZh: string;
}

/**
 * 原局结构 → 表格行：每类至少一行，没有的类别写「无」（带补充说明），不省略类别。
 * 隔位与生效合成一栏：「相邻 · 生效」；「—」的部分不写。
 */
export function flattenStructure(groups: readonly { key?: string; familyZh: string; titleZh: string; rows: readonly { labelZh: string; membersZh: string; sideZh: string; distanceZh: string; statusZh: string; noteZh?: string }[]; emptyNoteZh?: string }[]): StructureTableRow[] {
  const out: StructureTableRow[] = [];
  for (const g of groups) {
    // 旧单存的结构表里可能还有同方一类（key = directional）：1.10.2 起口径调整，报告不列；
    // 空亡一组（key = void）：1.11.0 起只作内部字段，报告不列
    if (g.key === "directional" || g.key === "void") continue;
    const groupZh = g.familyZh === g.titleZh ? g.titleZh : `${g.familyZh} · ${g.titleZh}`;
    if (!g.rows.length) {
      out.push({ groupZh, groupKey: g.key, groupStart: true, groupSize: 1, labelZh: "无", membersZh: g.emptyNoteZh ?? "", sideZh: "", stateZh: "", noteZh: "" });
      continue;
    }
    g.rows.forEach((r, i) => {
      const state = [r.distanceZh, r.statusZh].filter((x) => x && x !== "—").join(" · ");
      out.push({ groupZh, groupKey: g.key, groupStart: i === 0, groupSize: g.rows.length, labelZh: r.labelZh, membersZh: r.membersZh, sideZh: r.sideZh === "—" ? "" : r.sideZh, stateZh: state, noteZh: r.noteZh ?? "" });
    });
  }
  return out;
}

/** 网页和打印版共用。恢复历史月表时只显示仍适用的引动。 */
const monthlyEntry = (text: string) => !/暗合|自合|遥合|遙合/.test(text);
export function monthGridRows<T extends { hiddenNotesZh?: string[] }>(rows: readonly T[]) {
  return rows.map(row => ({ ...row, hiddenNotesZh: row.hiddenNotesZh?.filter(monthlyEntry) }));
}

/** 逐月三栏的一格要显示的内容：引动关系逐条，接一句意思；没有引动写「平」 */
export function monthGridCellLines(cell: { triggersZh: readonly string[]; textZh: string } | undefined): { triggers: string[]; textZh: string; flat: boolean } {
  const triggers = cell?.triggersZh.filter(monthlyEntry) ?? [];
  if (!cell || !triggers.length) return { triggers, textZh: "平", flat: true };
  return { triggers, textZh: monthlyEntry(cell.textZh) ? cell.textZh : "", flat: false };
}
