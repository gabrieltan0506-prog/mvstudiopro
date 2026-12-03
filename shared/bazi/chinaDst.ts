/**
 * 中国大陆夏令时（1986–1991）自动换算。
 *
 * 只适用于中国大陆出生（北京时间 UTC+8 地区）。港澳台及海外出生地的夏令时规则不同，
 * 是否调用由调用方决定；本模块不判断出生地。
 *
 * 规则：每年夏令时开始时，北京时间 02:00 拨快 1 小时到 03:00（02:00–02:59 的钟表时间不存在）；
 * 结束时，夏令时 02:00 拨回 1 小时到 01:00（01:00–01:59 的钟表时间出现两次）。
 * 夏令时期间钟表时间 = 北京标准时间 + 1 小时，即 UTC+9（540 分钟）。
 *
 * 数据来源（逐年起止日期均一致，无分歧）：
 * 1. IANA tz 数据库 `asia` 文件（https://github.com/eggert/tz/blob/main/asia）：
 *      Rule PRC 1986 only  - May 4       2:00 1:00 D
 *      Rule PRC 1986 1991  - Sep Sun>=11 2:00 0    S
 *      Rule PRC 1987 1991  - Apr Sun>=11 2:00 1:00 D
 *    及其注释所引国务院通知原文：1986 年 5 月 4 日凌晨 2 时拨快、9 月 14 日凌晨 2 时拨回；
 *    1987 年 4 月 12 日至 9 月 13 日；1988 年起每年 4 月中旬第一个星期日凌晨 2 时至
 *    9 月中旬第一个星期日凌晨 2 时；1992 年起暂停。
 *    （本地 Python zoneinfo / zdump Asia/Shanghai 展开结果与下表逐条一致。）
 * 2. 澎湃新闻《夏令时》回顾文章（https://www.thepaper.cn/newsDetail_forward_7961174）：
 *    “除1986年因是实行夏时制的第一年，从5月4日开始到9月14日结束外，其它年份均按规定的时段施行”；
 *    规定时段为“每年4月中旬第一个星期日的凌晨2时整（北京时间）……到九月中旬第一个星期日的凌晨2时整（北京夏令时）”。
 * 3. 交叉核对：timeanddate.com 上海 1986–1989 逐年表；chineseastrologyonline.com
 *    “Daylight Saving Time” 页（1986 5/4–9/14 … 1991 4/14–9/15）。
 */

/** 一年的夏令时区间（钟表日期；拨表时刻均为凌晨 2 时） */
export interface ChinaDstPeriod {
  year: number;
  /** 开始日：北京时间 02:00 拨到 03:00 */
  start: { month: number; day: number };
  /** 结束日：夏令时 02:00 拨回 01:00 */
  end: { month: number; day: number };
}

/** 中国大陆夏令时表（IANA Rule PRC 展开） */
export const CHINA_DST_PERIODS: readonly ChinaDstPeriod[] = [
  { year: 1986, start: { month: 5, day: 4 }, end: { month: 9, day: 14 } },
  { year: 1987, start: { month: 4, day: 12 }, end: { month: 9, day: 13 } },
  { year: 1988, start: { month: 4, day: 17 }, end: { month: 9, day: 11 } },
  { year: 1989, start: { month: 4, day: 16 }, end: { month: 9, day: 17 } },
  { year: 1990, start: { month: 4, day: 15 }, end: { month: 9, day: 16 } },
  { year: 1991, start: { month: 4, day: 14 }, end: { month: 9, day: 15 } },
];

/** 拨表时刻（钟表小时） */
const SWITCH_HOUR = 2;

export interface ChinaDstWallTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export interface ChinaDstResolution {
  /** 该钟表时间是否按夏令时解释 */
  inDst: boolean;
  /** 应使用的时区偏移（分钟）：夏令时 540，否则 480 */
  offsetMinutes: 480 | 540;
  /** 结束日 01:00–01:59 出现两次；默认按夏令时（第一次）解释 */
  ambiguous?: boolean;
  /** 开始日 02:00–02:59 不存在；按拨表前的北京时间（UTC+8）解释 */
  nonexistent?: boolean;
  /** 命中的年度区间；不在 1986–1991 为 null */
  period: ChinaDstPeriod | null;
  /** 中文说明 */
  note: string;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** 钟表字段折算为可比较的分钟数（仅用于同年内比较） */
function key(month: number, day: number, hour: number, minute: number): number {
  return ((month * 32 + day) * 24 + hour) * 60 + minute;
}

/**
 * 判定中国大陆某钟表时间是否处于夏令时。纯函数，不读系统时区。
 * - 开始日 02:00–02:59：不存在的时间，flag nonexistent，按 UTC+8 解释（即视为未拨表的北京时间）。
 * - 结束日 01:00–01:59：重复的时间，flag ambiguous，默认按夏令时（UTC+9，拨回之前的那一次）解释。
 */
export function resolveChinaDst(t: ChinaDstWallTime): ChinaDstResolution {
  const period = CHINA_DST_PERIODS.find((p) => p.year === t.year) ?? null;
  if (!period) {
    return { inDst: false, offsetMinutes: 480, period: null, note: `${t.year}年中国大陆未实行夏令时，按北京时间（UTC+8）` };
  }
  const { start, end } = period;
  const range = `${period.year}年夏令时：${start.month}月${start.day}日 02:00 至 ${end.month}月${end.day}日 02:00（夏令时）`;
  const k = key(t.month, t.day, t.hour, t.minute);
  const wall = `${t.year}-${pad(t.month)}-${pad(t.day)} ${pad(t.hour)}:${pad(t.minute)}`;

  const gapStart = key(start.month, start.day, SWITCH_HOUR, 0);
  const gapEnd = key(start.month, start.day, SWITCH_HOUR + 1, 0);
  const foldStart = key(end.month, end.day, SWITCH_HOUR - 1, 0);
  const foldEnd = key(end.month, end.day, SWITCH_HOUR, 0);

  if (k < gapStart || k >= foldEnd) {
    return { inDst: false, offsetMinutes: 480, period, note: `${wall} 不在${range}内，按北京时间（UTC+8）` };
  }
  if (k < gapEnd) {
    return {
      inDst: false, offsetMinutes: 480, nonexistent: true, period,
      note: `${wall} 是夏令时开始日被跳过的钟表时间（02:00 直接拨到 03:00，实际不存在），按未拨表的北京时间（UTC+8）解释，请核对出生时间`,
    };
  }
  if (k >= foldStart) {
    return {
      inDst: true, offsetMinutes: 540, ambiguous: true, period,
      note: `${wall} 是夏令时结束日重复出现的钟表时间（02:00 拨回 01:00），默认按夏令时（UTC+9，即北京时间早 1 小时）解释；若为拨表后的第二次，则应按北京时间（UTC+8）排，时柱可能不同，请核对`,
    };
  }
  return { inDst: true, offsetMinutes: 540, period, note: `${wall} 处于${range}内，钟表时间比北京时间快 1 小时（UTC+9），已减 1 小时排盘` };
}
