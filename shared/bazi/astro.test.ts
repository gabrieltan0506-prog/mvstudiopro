/**
 * 天文层与节气时刻交叉验证。
 *
 * 参照来源（期望值来自独立来源，非本引擎推导）：
 * [A] Jean Meeus《Astronomical Algorithms》2nd ed.
 *     例 25.b：1992-10-13 0h TD 太阳视黄经 199°54′21.818″；
 *     例 28.b：同一时刻均时差 E = +13m42.6s。
 * [B] 香港天文台《2016 年二十四節氣的日期及時間資料》
 *     https://www.hko.gov.hk/tc/gts/astron2016/Solar_Term_2016.htm（香港时间 UTC+8，精确到分）。
 * [C] 香港天文台 2023、2024 年历 “二十四節氣” PDF（只列 12 中气，UTC+8，精确到分）
 *     https://my.weather.gov.hk/en/gts/astron2023/files/2023SolarTerms24.pdf
 *     https://www.hko.gov.hk/tc/gts/astron2024/files/2024SolarTerms24.pdf
 * [D] Wikipedia “Solstice” 条目中 2016–2036 年春分/夏至/秋分/冬至 UT 时刻表（该表引自 USNO），
 *     经 WebFetch 转录，2026-12-03 取得。
 * [E] lunar-javascript@1.7.8（寿星天文历算法）生成的 23 个年份 × 24 节气 = 552 个时刻，
 *     见 __fixtures__/lunarJavascriptReference.ts。
 *
 * 容差：[B][C][D] 公布值精确到分钟（截断或四舍五入不明），容差 ±2 分钟；
 * [E] 精确到秒，容差 ±60 秒（实测最大偏差约 35 秒，出现在 ΔT 外推的远期年份）。
 */
import { describe, expect, it } from "vitest";
import { apparentSolarLongitude, deltaTSeconds, equationOfTimeMinutes, msToJd } from "./astro";
import { findSurroundingJie, getSolarTermsOfYear, lichunOfYear } from "./solarTerms";
import { TERMS } from "./__fixtures__/lunarJavascriptReference";

const MIN = 60_000;
const hk = (y: number, mo: number, d: number, h: number, mi: number) => Date.UTC(y, mo - 1, d, h - 8, mi);

describe("天文基础 [A]", () => {
  it("Meeus 例 25.b 太阳视黄经", () => {
    const lon = apparentSolarLongitude(2448908.5);
    const expected = 199 + 54 / 60 + 21.818 / 3600;
    expect(Math.abs(lon - expected) * 3600).toBeLessThan(2); // < 2 角秒
  });
  it("Meeus 例 28.b 均时差 +13m42.6s", () => {
    const tdMs = Date.UTC(1992, 9, 13, 0, 0, 0);
    const ut = tdMs - deltaTSeconds(1992.78) * 1000;
    expect(equationOfTimeMinutes(ut)).toBeCloseTo(13 + 42.6 / 60, 1);
  });
  it("ΔT 量级合理（1900 ≈ −3s，2000 ≈ 64s）", () => {
    expect(deltaTSeconds(1900)).toBeCloseTo(-2.79, 1);
    expect(deltaTSeconds(2000)).toBeCloseTo(63.86, 1);
  });
  it("msToJd：J2000.0 = 2000-01-01T12:00Z", () => {
    expect(msToJd(Date.UTC(2000, 0, 1, 12))).toBe(2451545);
  });
});

describe("香港天文台 2016 全部 24 节气 [B]", () => {
  const hko2016: Array<[string, number, number, number, number]> = [
    ["小寒", 1, 6, 6, 8], ["大寒", 1, 20, 23, 27], ["立春", 2, 4, 17, 46], ["雨水", 2, 19, 13, 34],
    ["惊蛰", 3, 5, 11, 44], ["春分", 3, 20, 12, 30], ["清明", 4, 4, 16, 28], ["谷雨", 4, 19, 23, 29],
    ["立夏", 5, 5, 9, 42], ["小满", 5, 20, 22, 36], ["芒种", 6, 5, 13, 49], ["夏至", 6, 21, 6, 34],
    ["小暑", 7, 7, 0, 3], ["大暑", 7, 22, 17, 30], ["立秋", 8, 7, 9, 53], ["处暑", 8, 23, 0, 38],
    ["白露", 9, 7, 12, 51], ["秋分", 9, 22, 22, 21], ["寒露", 10, 8, 4, 33], ["霜降", 10, 23, 7, 46],
    ["立冬", 11, 7, 7, 48], ["小雪", 11, 22, 5, 22], ["大雪", 12, 7, 0, 41], ["冬至", 12, 21, 18, 44],
  ];
  const mine = getSolarTermsOfYear(2016);
  it.each(hko2016.map((r, i) => [r[0], i, r] as const))("%s", (_n, i, r) => {
    expect(mine[i].name).toBe(r[0]);
    expect(Math.abs(mine[i].utcMs - hk(2016, r[1], r[2], r[3], r[4]))).toBeLessThanOrEqual(2 * MIN);
  });
});

describe("香港天文台 2023/2024 中气 [C]", () => {
  // [年, 黄经, 月, 日, 时, 分]（香港时间）
  const rows: Array<[number, number, number, number, number, number]> = [
    [2023, 300, 1, 20, 16, 30], [2023, 330, 2, 19, 6, 34], [2023, 0, 3, 21, 5, 24], [2023, 30, 4, 20, 16, 14],
    [2023, 60, 5, 21, 15, 9], [2023, 90, 6, 21, 22, 58], [2023, 120, 7, 23, 9, 50], [2023, 150, 8, 23, 17, 1],
    [2023, 180, 9, 23, 14, 50], [2023, 210, 10, 24, 0, 21], [2023, 240, 11, 22, 22, 3], [2023, 270, 12, 22, 11, 27],
    [2024, 300, 1, 20, 22, 7], [2024, 330, 2, 19, 12, 13], [2024, 0, 3, 20, 11, 6], [2024, 30, 4, 19, 22, 0],
    [2024, 60, 5, 20, 21, 0], [2024, 90, 6, 21, 4, 51], [2024, 120, 7, 22, 15, 44], [2024, 150, 8, 22, 22, 55],
    [2024, 180, 9, 22, 20, 44], [2024, 210, 10, 23, 6, 15], [2024, 240, 11, 22, 3, 56], [2024, 270, 12, 21, 17, 21],
  ];
  it.each(rows)("%i 年 黄经 %i°", (y, lon, mo, d, h, mi) => {
    const t = getSolarTermsOfYear(y).find((x) => x.longitude === lon)!;
    expect(Math.abs(t.utcMs - hk(y, mo, d, h, mi))).toBeLessThanOrEqual(2 * MIN);
  });
});

describe("Wikipedia/USNO 2016–2036 分至点 UT [D]", () => {
  // [年, 3月日, 时, 分, 6月日, 时, 分, 9月日, 时, 分, 12月日, 时, 分]
  const table: number[][] = [
    [2016, 20, 4, 31, 20, 22, 35, 22, 14, 21, 21, 10, 45],
    [2017, 20, 10, 29, 21, 4, 25, 22, 20, 2, 21, 16, 29],
    [2018, 20, 16, 15, 21, 10, 7, 23, 1, 54, 21, 22, 22],
    [2019, 20, 21, 58, 21, 15, 54, 23, 7, 50, 22, 4, 19],
    [2020, 20, 3, 50, 20, 21, 43, 22, 13, 31, 21, 10, 3],
    [2021, 20, 9, 37, 21, 3, 32, 22, 19, 21, 21, 15, 59],
    [2022, 20, 15, 33, 21, 9, 14, 23, 1, 4, 21, 21, 48],
    [2023, 20, 21, 25, 21, 14, 58, 23, 6, 50, 22, 3, 28],
    [2024, 20, 3, 7, 20, 20, 51, 22, 12, 44, 21, 9, 20],
    [2025, 20, 9, 1, 21, 2, 42, 22, 18, 19, 21, 15, 3],
    [2026, 20, 14, 46, 21, 8, 25, 23, 0, 6, 21, 20, 50],
    [2027, 20, 20, 25, 21, 14, 11, 23, 6, 2, 22, 2, 43],
    [2028, 20, 2, 17, 20, 20, 2, 22, 11, 45, 21, 8, 20],
    [2029, 20, 8, 1, 21, 1, 48, 22, 17, 37, 21, 14, 14],
    [2030, 20, 13, 51, 21, 7, 31, 22, 23, 27, 21, 20, 9],
    [2031, 20, 19, 41, 21, 13, 17, 23, 5, 15, 22, 1, 56],
    [2032, 20, 1, 23, 20, 19, 9, 22, 11, 11, 21, 7, 57],
    [2033, 20, 7, 23, 21, 1, 1, 22, 16, 52, 21, 13, 45],
    [2034, 20, 13, 18, 21, 6, 45, 22, 22, 41, 21, 19, 35],
    [2035, 20, 19, 3, 21, 12, 33, 23, 4, 39, 22, 1, 31],
    [2036, 20, 1, 2, 20, 18, 31, 22, 10, 23, 21, 7, 12],
  ];
  const cases = table.flatMap((r) =>
    ([[0, 3], [90, 6], [180, 9], [270, 12]] as const).map(([lon, mo], k) => [r[0], lon, Date.UTC(r[0], mo - 1, r[1 + 3 * k], r[2 + 3 * k], r[3 + 3 * k])] as const),
  );
  it("共 84 个分至点", () => expect(cases.length).toBe(84));
  it.each(cases)("%i 年 黄经 %i°", (y, lon, ref) => {
    const t = getSolarTermsOfYear(y).find((x) => x.longitude === lon)!;
    expect(Math.abs(t.utcMs - ref)).toBeLessThanOrEqual(2 * MIN);
  });
});

describe("lunar-javascript 1900–2100 共 552 节气 [E]", () => {
  const cases = Object.entries(TERMS).flatMap(([y, arr]) => arr.map((s, i) => [Number(y), i, s] as const));
  it("样本量", () => expect(cases.length).toBe(552));
  it.each(cases)("%i 年第 %i 个节气 %s", (y, i, s) => {
    const ref = Date.parse(`${s.replace(" ", "T")}+08:00`);
    expect(Math.abs(getSolarTermsOfYear(y)[i].utcMs - ref)).toBeLessThanOrEqual(60_000);
  });
});

describe("节气表结构", () => {
  it("每年 24 个，时间严格递增，12 节对应月支", () => {
    for (const y of [1900, 1950, 2000, 2050, 2100]) {
      const list = getSolarTermsOfYear(y);
      expect(list).toHaveLength(24);
      for (let i = 1; i < 24; i++) expect(list[i].utcMs).toBeGreaterThan(list[i - 1].utcMs);
      for (const t of list) expect(new Date(t.utcMs + 8 * 3600_000).getUTCFullYear()).toBe(y);
      expect(list.filter((t) => t.isJie).map((t) => t.monthBranch).join("")).toBe("丑寅卯辰巳午未申酉戌亥子");
    }
  });
  it("findSurroundingJie：恰在交节时刻算已交节", () => {
    const lc = lichunOfYear(2024);
    expect(findSurroundingJie(lc).prev.name).toBe("立春");
    expect(findSurroundingJie(lc - 1).prev.name).toBe("小寒");
    expect(findSurroundingJie(lc - 1).next.name).toBe("立春");
  });
});
