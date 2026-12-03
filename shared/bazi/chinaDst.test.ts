/**
 * 中国大陆夏令时（1986–1991）换算测试。
 *
 * 期望值来源：
 * [I] IANA tz Asia/Shanghai（Rule PRC）；本地 zdump / Python zoneinfo 展开：
 *     每年开始日 01:59:59 CST(+8) → 03:00:00 CDT(+9)，结束日 01:59:59 CDT(+9) → 01:00:00 CST(+8)。
 * [S] 自行推导（时辰按 2 小时一支）。
 */
import { describe, expect, it } from "vitest";
import { buildBaziChart, type BaziInput } from "./chart";
import { CHINA_DST_PERIODS, resolveChinaDst } from "./chinaDst";
import { getSolarTermsOfYear } from "./solarTerms";
import { fieldsToMs } from "./pillars";

const at = (year: number, month: number, day: number, hour: number, minute: number) => ({ year, month, day, hour, minute });
/** 某日 00:00 起偏移 deltaMin 分钟后的钟表字段 */
const shift = (year: number, month: number, day: number, deltaMin: number) => {
  const d = new Date(fieldsToMs(year, month, day) + deltaMin * 60_000);
  return at(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes());
};

describe("夏令时表 [I]", () => {
  it("1986–1991 共 6 段，与 IANA 展开一致", () => {
    expect(CHINA_DST_PERIODS.map((p) => `${p.year} ${p.start.month}/${p.start.day}-${p.end.month}/${p.end.day}`)).toEqual([
      "1986 5/4-9/14", "1987 4/12-9/13", "1988 4/17-9/11", "1989 4/16-9/17", "1990 4/15-9/16", "1991 4/14-9/15",
    ]);
  });
  it("所有开始/结束日均为星期日；1987 起均为 Sun>=11", () => {
    for (const p of CHINA_DST_PERIODS) {
      expect(new Date(Date.UTC(p.year, p.start.month - 1, p.start.day)).getUTCDay()).toBe(0);
      expect(new Date(Date.UTC(p.year, p.end.month - 1, p.end.day)).getUTCDay()).toBe(0);
      expect(p.end.day).toBeGreaterThanOrEqual(11);
      expect(p.end.day).toBeLessThanOrEqual(17);
      if (p.year >= 1987) {
        expect(p.start.day).toBeGreaterThanOrEqual(11);
        expect(p.start.day).toBeLessThanOrEqual(17);
      }
    }
  });
});

describe.each(CHINA_DST_PERIODS.map((p) => [p.year, p] as const))("%s 年边界 [I]", (_y, p) => {
  const { year } = p;
  const S = (h: number, m: number) => resolveChinaDst(at(year, p.start.month, p.start.day, h, m));
  const E = (h: number, m: number) => resolveChinaDst(at(year, p.end.month, p.end.day, h, m));

  it("开始：01:59 未进入；02:00、02:59 不存在（按 UTC+8）；03:00 进入", () => {
    expect(S(1, 59)).toMatchObject({ inDst: false, offsetMinutes: 480 });
    expect(S(1, 59).nonexistent).toBeUndefined();
    expect(S(2, 0)).toMatchObject({ inDst: false, offsetMinutes: 480, nonexistent: true });
    expect(S(2, 59)).toMatchObject({ inDst: false, offsetMinutes: 480, nonexistent: true });
    expect(S(3, 0)).toMatchObject({ inDst: true, offsetMinutes: 540 });
    expect(S(3, 0).ambiguous).toBeUndefined();
    expect(S(3, 0).nonexistent).toBeUndefined();
  });
  it("开始前一日 23:59 不在夏令时", () => {
    expect(resolveChinaDst(shift(year, p.start.month, p.start.day, -1))).toMatchObject({ inDst: false, offsetMinutes: 480 });
  });
  it("结束：00:59 夏令时；01:00、01:59 重复（默认夏令时 + ambiguous）；02:00 退出", () => {
    expect(E(0, 59)).toMatchObject({ inDst: true, offsetMinutes: 540 });
    expect(E(0, 59).ambiguous).toBeUndefined();
    expect(E(1, 0)).toMatchObject({ inDst: true, offsetMinutes: 540, ambiguous: true });
    expect(E(1, 59)).toMatchObject({ inDst: true, offsetMinutes: 540, ambiguous: true });
    expect(E(2, 0)).toMatchObject({ inDst: false, offsetMinutes: 480 });
    expect(E(2, 0).ambiguous).toBeUndefined();
  });
  it("结束前一日 23:59 仍为夏令时，结束次日 00:00 不是", () => {
    expect(resolveChinaDst(shift(year, p.end.month, p.end.day, -1))).toMatchObject({ inDst: true, offsetMinutes: 540 });
    expect(resolveChinaDst(shift(year, p.end.month, p.end.day, 24 * 60))).toMatchObject({ inDst: false, offsetMinutes: 480 });
  });
  it("UTC 瞬间与 zdump 一致：开始日 03:00 CDT = 前一日 18:00Z；结束日 01:59 CDT = 前一日 16:59Z；结束日 02:00 CST = 18:00Z", () => {
    const utc = (h: number, m: number, d: number, month: number) =>
      buildBaziChart({ year, month, day: d, hour: h, minute: m, gender: "male", autoChinaDst: true }).timeBasis.utcIso;
    const iso = (deltaMin: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day) + deltaMin * 60_000).toISOString();
    expect(utc(3, 0, p.start.day, p.start.month)).toBe(iso(-6 * 60, p.start.month, p.start.day));
    expect(utc(1, 59, p.end.day, p.end.month)).toBe(iso(-7 * 60 - 1, p.end.month, p.end.day));
    expect(utc(2, 0, p.end.day, p.end.month)).toBe(iso(-6 * 60, p.end.month, p.end.day));
    expect(utc(1, 59, p.start.day, p.start.month)).toBe(iso(-6 * 60 - 1, p.start.month, p.start.day));
  });
});

describe("区间外年份", () => {
  it.each([1985, 1992, 2000, 1949])("%s 年 7 月 1 日 12:00 不受影响", (y) => {
    const r = resolveChinaDst(at(y, 7, 1, 12, 0));
    expect(r).toMatchObject({ inDst: false, offsetMinutes: 480, period: null });
    const base: BaziInput = { year: y, month: 7, day: 1, hour: 12, minute: 0, gender: "female" };
    const off = buildBaziChart(base);
    const on = buildBaziChart({ ...base, autoChinaDst: true });
    expect(on.pillars).toEqual(off.pillars);
    expect(on.luck).toEqual(off.luck);
    expect(on.timeBasis.utcIso).toBe(off.timeBasis.utcIso);
    expect(on.timeBasis.effectiveLocal).toEqual(off.timeBasis.effectiveLocal);
    expect(on.timeBasis.timezoneOffsetMinutes).toBe(480);
    expect(on.timeBasis.chinaDst?.applied).toBe(false);
    expect(on.conventions.daylightSaving).toContain("不在夏令时内");
  });
  it("1988 年 1 月（同年但区间外）不受影响", () => {
    expect(resolveChinaDst(at(1988, 1, 15, 9, 30))).toMatchObject({ inDst: false, offsetMinutes: 480 });
  });
});

describe("buildBaziChart + autoChinaDst [S]", () => {
  const base: BaziInput = { year: 1988, month: 6, day: 15, hour: 9, minute: 30, gender: "male" };

  it("默认不启用：输出与以前一致（无 chinaDst / daylightSaving 字段）", () => {
    const c = buildBaziChart(base);
    expect(c.timeBasis.timezoneOffsetMinutes).toBe(480);
    expect("chinaDst" in c.timeBasis).toBe(false);
    expect("daylightSaving" in c.conventions).toBe(false);
    expect(c.pillars.hour.branch).toBe("巳");
  });

  it("1988-06-15 09:30 钟表时（夏令时内）→ 北京时间 08:30，时柱由巳变辰", () => {
    const off = buildBaziChart(base);
    const on = buildBaziChart({ ...base, autoChinaDst: true });
    expect(off.pillars.hour.branch).toBe("巳");
    expect(on.pillars.hour.branch).toBe("辰");
    expect(on.pillars.hour.ganzhi).not.toBe(off.pillars.hour.ganzhi);
    expect(on.pillars.day.ganzhi).toBe(off.pillars.day.ganzhi);
    expect(on.timeBasis.timezoneOffsetMinutes).toBe(540);
    expect(on.timeBasis.timezoneDefaulted).toBe(true);
    expect(on.timeBasis.clockLocal.text).toBe("1988-06-15 09:30:00");
    expect(on.timeBasis.effectiveLocal.text).toBe("1988-06-15 08:30:00");
    expect(on.timeBasis.totalCorrectionMinutes).toBe(-60);
    expect(on.timeBasis.utcIso).toBe("1988-06-15T00:30:00.000Z");
    expect(on.timeBasis.chinaDst).toMatchObject({ applied: true, inDst: true, offsetMinutes: 540, ambiguous: false, nonexistent: false, correctionMinutes: -60 });
    expect(on.conventions.daylightSaving).toContain("已按中国大陆夏令时换算");
    expect(on.input.gregorian).toEqual({ year: 1988, month: 6, day: 15, hour: 9, minute: 30 });
  });

  it("等价于手动给 timezoneOffsetMinutes=540 + 钟表时减 1 小时（与 08:30 标准时同盘）", () => {
    const on = buildBaziChart({ ...base, autoChinaDst: true });
    const std = buildBaziChart({ ...base, hour: 8 });
    expect(on.pillars).toEqual(std.pillars);
    expect(on.timeBasis.utcIso).toBe(std.timeBasis.utcIso);
    expect(on.luck.offset).toEqual(std.luck.offset);
  });

  it("夏令时 00:30 钟表时 → 前一日 23:30 标准时：日柱回到前一日（晚子时）", () => {
    const b: BaziInput = { year: 1990, month: 7, day: 1, hour: 0, minute: 30, gender: "female" };
    const on = buildBaziChart({ ...b, autoChinaDst: true });
    const std = buildBaziChart({ ...b, day: 30, month: 6, hour: 23 });
    expect(on.timeBasis.effectiveLocal.text).toBe("1990-06-30 23:30:00");
    expect(on.pillars).toEqual(std.pillars);
    expect(on.isLateZiHour).toBe(true);
    expect(on.lunarDate).toEqual(buildBaziChart(b).lunarDate); // 农历按钟表日期标注，不变
  });

  it("真太阳时模式：夏令时只修正一次（与手动 UTC+9 同结果）", () => {
    const b: BaziInput = { ...base, longitude: 116.4 };
    const on = buildBaziChart({ ...b, autoChinaDst: true });
    const manual = buildBaziChart({ ...b, timezoneOffsetMinutes: 540 });
    expect(on.timeBasis.mode).toBe("trueSolar");
    expect(on.timeBasis.effectiveLocal).toEqual(manual.timeBasis.effectiveLocal);
    expect(on.pillars).toEqual(manual.pillars);
    expect(on.timeBasis.effectiveLocal.hour).toBe(8);
  });

  it("显式 timezoneOffsetMinutes 时不自动换算，并记录跳过", () => {
    const c = buildBaziChart({ ...base, autoChinaDst: true, timezoneOffsetMinutes: 480 });
    expect(c.timeBasis.timezoneOffsetMinutes).toBe(480);
    expect(c.pillars.hour.branch).toBe("巳");
    expect(c.timeBasis.chinaDst).toMatchObject({ applied: false, skippedExplicitOffset: true });
    expect(c.conventions.daylightSaving).toContain("显式提供了时区偏移");
  });

  it("结束日重复时刻：1989-09-17 01:30 默认按夏令时 → 00:30 标准时（子时），并标 ambiguous", () => {
    const c = buildBaziChart({ year: 1989, month: 9, day: 17, hour: 1, minute: 30, gender: "male", autoChinaDst: true });
    expect(c.timeBasis.chinaDst).toMatchObject({ applied: true, ambiguous: true, nonexistent: false });
    expect(c.timeBasis.effectiveLocal.text).toBe("1989-09-17 00:30:00");
    expect(c.pillars.hour.branch).toBe("子");
    expect(c.conventions.daylightSaving).toContain("重复出现");
    expect(buildBaziChart({ year: 1989, month: 9, day: 17, hour: 1, minute: 30, gender: "male" }).pillars.hour.branch).toBe("丑");
  });

  it("开始日跳过时刻：1990-04-15 02:30 不存在，按 UTC+8 解释并标 nonexistent", () => {
    const b: BaziInput = { year: 1990, month: 4, day: 15, hour: 2, minute: 30, gender: "male" };
    const c = buildBaziChart({ ...b, autoChinaDst: true });
    expect(c.timeBasis.chinaDst).toMatchObject({ applied: false, nonexistent: true, ambiguous: false, offsetMinutes: 480 });
    expect(c.timeBasis.timezoneOffsetMinutes).toBe(480);
    expect(c.pillars).toEqual(buildBaziChart(b).pillars);
    expect(c.conventions.daylightSaving).toContain("不存在");
  });

  it("交节附近：夏令时使出生瞬间早 1 小时，可改变月柱（1988 立夏）", () => {
    const lixia = getSolarTermsOfYear(1988).find((t) => t.name === "立夏")!;
    // 立夏在 1988-05-05，属夏令时内。钟表时 = 立夏北京时间 + 30 分钟：
    // 不换算时视为交节后；换算后实为交节前 30 分钟。
    const wall = new Date(lixia.utcMs + (8 * 60 + 30) * 60_000);
    const b: BaziInput = {
      year: wall.getUTCFullYear(), month: wall.getUTCMonth() + 1, day: wall.getUTCDate(),
      hour: wall.getUTCHours(), minute: wall.getUTCMinutes(), gender: "male",
    };
    expect(resolveChinaDst(b).inDst).toBe(true);
    const off = buildBaziChart(b);
    const on = buildBaziChart({ ...b, autoChinaDst: true });
    expect(off.pillars.month.branch).toBe("巳");
    expect(on.pillars.month.branch).toBe("辰");
  });

  it("农历输入：换算到公历后再判定夏令时", () => {
    const solar = buildBaziChart({ ...base, autoChinaDst: true });
    const l = solar.lunarDate;
    const lunar = buildBaziChart({
      calendar: "lunar", year: l.year, month: l.month, day: l.day, isLeapMonth: l.isLeapMonth,
      hour: 9, minute: 30, gender: "male", autoChinaDst: true,
    });
    expect(lunar.pillars).toEqual(solar.pillars);
    expect(lunar.timeBasis.chinaDst?.applied).toBe(true);
  });
});
