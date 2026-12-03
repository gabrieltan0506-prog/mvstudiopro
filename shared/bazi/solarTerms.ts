/**
 * 二十四节气时刻表（基于 astro.ts 的天文算法，非查表）。
 */
import { BRANCHES, type Branch } from "./constants";
import { solveSolarLongitude } from "./astro";

/** 二十四节气，按公历年内顺序（从 小寒 起），附太阳视黄经 */
export const SOLAR_TERMS = [
  { name: "小寒", longitude: 285, isJie: true },
  { name: "大寒", longitude: 300, isJie: false },
  { name: "立春", longitude: 315, isJie: true },
  { name: "雨水", longitude: 330, isJie: false },
  { name: "惊蛰", longitude: 345, isJie: true },
  { name: "春分", longitude: 0, isJie: false },
  { name: "清明", longitude: 15, isJie: true },
  { name: "谷雨", longitude: 30, isJie: false },
  { name: "立夏", longitude: 45, isJie: true },
  { name: "小满", longitude: 60, isJie: false },
  { name: "芒种", longitude: 75, isJie: true },
  { name: "夏至", longitude: 90, isJie: false },
  { name: "小暑", longitude: 105, isJie: true },
  { name: "大暑", longitude: 120, isJie: false },
  { name: "立秋", longitude: 135, isJie: true },
  { name: "处暑", longitude: 150, isJie: false },
  { name: "白露", longitude: 165, isJie: true },
  { name: "秋分", longitude: 180, isJie: false },
  { name: "寒露", longitude: 195, isJie: true },
  { name: "霜降", longitude: 210, isJie: false },
  { name: "立冬", longitude: 225, isJie: true },
  { name: "小雪", longitude: 240, isJie: false },
  { name: "大雪", longitude: 255, isJie: true },
  { name: "冬至", longitude: 270, isJie: false },
] as const;

export type SolarTermName = (typeof SOLAR_TERMS)[number]["name"];

/** 某一节气的精确时刻 */
export interface SolarTermInstant {
  /** 节气名 */
  name: SolarTermName;
  /** 太阳视黄经（度） */
  longitude: number;
  /** 是否为“节”（月令分界）；否则为“中气” */
  isJie: boolean;
  /** 若为“节”，其所起的月支（如 立春 → 寅） */
  monthBranch: Branch | null;
  /** 时刻，Unix 毫秒（UTC） */
  utcMs: number;
  /** 时刻，ISO 8601 UTC 字符串（精确到秒） */
  utcIso: string;
  /** 北京时间（UTC+8）字符串 YYYY-MM-DD HH:mm:ss */
  beijingTime: string;
}

const cache = new Map<number, SolarTermInstant[]>();

/** 毫秒 → “YYYY-MM-DD HH:mm:ss”（按给定偏移分钟） */
export function formatLocal(ms: number, offsetMinutes: number, withSeconds = true): string {
  const d = new Date(Math.round(ms / 1000) * 1000 + offsetMinutes * 60_000);
  const s = d.toISOString().replace("T", " ");
  return withSeconds ? s.slice(0, 19) : s.slice(0, 16);
}

/**
 * 求某公历年的全部 24 个节气时刻（按时间顺序，小寒 → 冬至）。
 * 结果按年缓存（纯函数记忆化，不影响确定性）。
 * @param year 公历年（建议 1900–2100）
 */
export function getSolarTermsOfYear(year: number): SolarTermInstant[] {
  const hit = cache.get(year);
  if (hit) return hit;
  const jan6 = Date.UTC(year, 0, 6);
  const list = SOLAR_TERMS.map((t, i) => {
    const utcMs = Math.round(solveSolarLongitude(t.longitude, jan6 + i * 15.2184 * 86_400_000));
    return {
      name: t.name,
      longitude: t.longitude,
      isJie: t.isJie,
      monthBranch: t.isJie ? BRANCHES[(i / 2 + 1) % 12] : null,
      utcMs,
      utcIso: new Date(Math.round(utcMs / 1000) * 1000).toISOString().replace(".000Z", "Z"),
      beijingTime: formatLocal(utcMs, 480),
    } satisfies SolarTermInstant;
  });
  cache.set(year, list);
  return list;
}

/**
 * 取 instant 前后最近的“节”：prev 为 ≤ instant 的最后一个节，next 为 > instant 的第一个节。
 * 恰好落在节气时刻上（同一毫秒）视为已交节。
 */
export function findSurroundingJie(utcMs: number): { prev: SolarTermInstant; next: SolarTermInstant } {
  const year = new Date(utcMs).getUTCFullYear();
  const all = [year - 1, year, year + 1].flatMap((y) => getSolarTermsOfYear(y)).filter((t) => t.isJie);
  let prev = all[0];
  let next = all[all.length - 1];
  for (let i = 0; i < all.length; i++) {
    if (all[i].utcMs <= utcMs) prev = all[i];
    else {
      next = all[i];
      break;
    }
  }
  return { prev, next };
}

/** 某公历年 立春 时刻（Unix 毫秒 UTC） */
export function lichunOfYear(year: number): number {
  return getSolarTermsOfYear(year)[2].utcMs;
}
