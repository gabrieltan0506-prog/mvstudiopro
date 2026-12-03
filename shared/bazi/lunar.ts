/**
 * 农历 ↔ 公历转换（委托 lunar-typescript，其农历数据基于寿星天文历算法，覆盖 1900–2100）。
 * 仅用于：农历输入转换、显示农历日期。四柱与节气时刻不依赖本模块。
 */
import { Lunar, LunarMonth, Solar } from "lunar-typescript";

/** 农历日期 */
export interface LunarDateInfo {
  /** 农历年（数字，按正月初一换年） */
  year: number;
  /** 农历月（1–12） */
  month: number;
  day: number;
  isLeapMonth: boolean;
  /** 月份中文，如 “闰四月”、“正月”、“冬月” */
  monthText: string;
  /** 日中文，如 “廿七” */
  dayText: string;
  /** 完整中文，如 “二〇〇一年闰四月廿七” */
  text: string;
}

/** 公历日期 → 农历日期 */
export function gregorianToLunar(year: number, month: number, day: number): LunarDateInfo {
  const l = Solar.fromYmd(year, month, day).getLunar();
  const m = l.getMonth();
  const monthText = `${l.getMonthInChinese()}月`;
  return {
    year: l.getYear(),
    month: Math.abs(m),
    day: l.getDay(),
    isLeapMonth: m < 0,
    monthText,
    dayText: l.getDayInChinese(),
    text: `${l.getYearInChinese()}年${monthText}${l.getDayInChinese()}`,
  };
}

/**
 * 农历日期 → 公历日期。闰月不存在或日数越界时抛出中文错误。
 * @param isLeapMonth 是否闰月
 */
export function lunarToGregorian(
  year: number, month: number, day: number, isLeapMonth = false,
): { year: number; month: number; day: number } {
  if (!Number.isInteger(month) || month < 1 || month > 12) throw new Error(`农历月份无效：${month}`);
  if (!Number.isInteger(day) || day < 1 || day > 30) throw new Error(`农历日无效：${day}`);
  const lm = LunarMonth.fromYm(year, isLeapMonth ? -month : month);
  if (!lm) throw new Error(`农历${year}年不存在${isLeapMonth ? "闰" : ""}${month}月`);
  if (day > lm.getDayCount()) throw new Error(`农历${year}年${isLeapMonth ? "闰" : ""}${month}月没有${day}日（该月 ${lm.getDayCount()} 天）`);
  let solar: Solar;
  try {
    solar = Lunar.fromYmd(year, isLeapMonth ? -month : month, day).getSolar();
  } catch {
    throw new Error(`农历${year}年不存在${isLeapMonth ? "闰" : ""}${month}月`);
  }
  // 往返校验：防止日数越界被库顺延到下个月
  const back = Solar.fromYmd(solar.getYear(), solar.getMonth(), solar.getDay()).getLunar();
  if (back.getYear() !== year || back.getMonth() !== (isLeapMonth ? -month : month) || back.getDay() !== day) {
    throw new Error(`农历${year}年${isLeapMonth ? "闰" : ""}${month}月没有${day}日`);
  }
  return { year: solar.getYear(), month: solar.getMonth(), day: solar.getDay() };
}
