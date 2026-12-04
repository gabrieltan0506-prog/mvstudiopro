/**
 * 四柱、大运、农历、真太阳时、整体输出 测试。
 *
 * 期望值来源（诚实标注）：
 * [E] lunar-javascript@1.7.8 生成的 60 个参照盘（__fixtures__/lunarJavascriptReference.ts）：
 *     四柱（sect 1 = 不分早晚子时；sect 2 = 区分早晚子时）、起运、交运时刻、12 步大运、农历字符串。
 *     这是独立实现（寿星天文历），本引擎四柱/节气不调用它。
 * [P] 公开常识/通行万年历常引日柱：1900-01-01 甲戌日；1949-10-01 甲子日；2000-01-01 戊午日。
 * [S] 自行推导（按规则手算，非外部来源）：子时两种设置的具体干支、真太阳时修正量、
 *     立春/节 交界前后一分钟的期望（以本引擎节气时刻为锚，验证边界逻辑而非天文精度）。
 *
 * 已知与 [E] 的约定差异：起运分钟数 [E] 将节气时刻截到整分，本引擎用到秒，
 * 故起运分钟数允许 ±2 分钟（= 交运时刻 ±4 小时）；其余（顺逆、大运干支、起运年、虚岁）须完全一致。
 */
import { describe, expect, it } from "vitest";
import { buildBaziChart, getYearsContext, type BaziInput } from "./chart";
import { addMonthsClamped } from "./luck";
import { dayGanzhiIndex, fieldsToMs } from "./pillars";
import { formatLocal, lichunOfYear, getSolarTermsOfYear } from "./solarTerms";
import { ganzhiFromIndex } from "./constants";
import { gregorianToLunar, lunarToGregorian } from "./lunar";
import { CHARTS } from "./__fixtures__/lunarJavascriptReference";

const base = (over: Partial<BaziInput> = {}): BaziInput => ({
  year: 1990, month: 5, day: 15, hour: 10, minute: 30, gender: "male", ...over,
});
const four = (c: ReturnType<typeof buildBaziChart>) =>
  [c.pillars.year.ganzhi, c.pillars.month.ganzhi, c.pillars.day.ganzhi, c.pillars.hour.ganzhi];

describe("与 lunar-javascript 参照盘交叉验证 [E]", () => {
  it("样本量 60", () => expect(CHARTS.length).toBe(60));
  it.each(CHARTS.map((r) => [r.in.join("-"), r] as const))("%s", (_k, r) => {
    const [year, month, day, hour, minute] = r.in;
    const sameDay = buildBaziChart({ year, month, day, hour, minute, gender: "male", splitZiHour: false });
    expect(four(sameDay)).toEqual(r.s1);
    const split = buildBaziChart({ year, month, day, hour, minute, gender: "male", splitZiHour: true });
    expect(four(split)).toEqual(r.s2);
    expect(split.lunarDate.text).toBe(r.lunar);

    for (const g of ["male", "female"] as const) {
      const c = buildBaziChart({ year, month, day, hour, minute, gender: g });
      const ref = r[g];
      expect(c.luck.direction === "forward").toBe(ref.fwd);
      const refMinutes = ref.y * 4320 + ref.m * 360 + ref.d * 12 + ref.h / 2;
      expect(Math.abs(c.luck.offset.minutesToJie - refMinutes)).toBeLessThanOrEqual(2);
      // 用参照的 年月日时 偏移走本引擎的日历加法，应得到参照的交运时刻（验证日历加法约定一致）
      let ms = addMonthsClamped(fieldsToMs(year, month, day, hour, minute), ref.y * 12);
      ms = addMonthsClamped(ms, ref.m);
      ms += ref.d * 86_400_000 + ref.h * 3_600_000;
      expect(formatLocal(ms, 0, false)).toBe(ref.start.slice(0, 16));
      expect(c.luck.steps.map((s) => [s.ganzhi, s.startYear, s.startAgeNominal])).toEqual(ref.dayun);
    }
  });
});

describe("日柱基准 [P]", () => {
  it("1900-01-01 甲戌、1949-10-01 甲子、2000-01-01 戊午", () => {
    expect(ganzhiFromIndex(dayGanzhiIndex(1900, 1, 1))).toMatchObject({ stem: "甲", branch: "戌" });
    expect(ganzhiFromIndex(dayGanzhiIndex(1949, 10, 1))).toMatchObject({ stem: "甲", branch: "子" });
    expect(ganzhiFromIndex(dayGanzhiIndex(2000, 1, 1))).toMatchObject({ stem: "戊", branch: "午" });
  });
  it("闰日与相邻日连续（1904/2000/2024/2096 的 2-28 → 2-29 → 3-1；1900 的 2-28 → 3-1）", () => {
    for (const y of [1904, 2000, 2024, 2096]) {
      expect(dayGanzhiIndex(y, 2, 29)).toBe((dayGanzhiIndex(y, 2, 28) + 1) % 60);
      expect(dayGanzhiIndex(y, 3, 1)).toBe((dayGanzhiIndex(y, 2, 29) + 1) % 60);
    }
    expect(dayGanzhiIndex(1900, 3, 1)).toBe((dayGanzhiIndex(1900, 2, 28) + 1) % 60);
    expect(() => buildBaziChart(base({ year: 1900, month: 2, day: 29 }))).toThrow("1900年2月没有29日");
  });
  it("1900–2100 每天日柱序号逐日 +1（共约 73 000 天）", () => {
    let prev = dayGanzhiIndex(1900, 1, 1);
    for (let ms = fieldsToMs(1900, 1, 2); ms <= fieldsToMs(2100, 12, 31); ms += 86_400_000) {
      const d = new Date(ms);
      const cur = dayGanzhiIndex(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
      if (cur !== (prev + 1) % 60) throw new Error(`断档于 ${d.toISOString()}`);
      prev = cur;
    }
  });
});

describe("立春与节交界 [S]", () => {
  const atBeijing = (ms: number) => {
    const d = new Date(ms + 8 * 3600_000);
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes() };
  };
  it.each([1900, 1950, 1984, 2000, 2024, 2033, 2050, 2100])("%i 立春前一分钟仍属上一干支年，后一分钟属新年", (y) => {
    const lc = lichunOfYear(y);
    const before = buildBaziChart({ ...atBeijing(lc - 60_000), gender: "male" });
    const after = buildBaziChart({ ...atBeijing(lc + 60_000), gender: "male" });
    expect(before.ganzhiYear).toBe(y - 1);
    expect(after.ganzhiYear).toBe(y);
    expect(before.pillars.month.branch).toBe("丑");
    expect(after.pillars.month.branch).toBe("寅");
    expect(after.pillars.year.index).toBe(((y - 4) % 60 + 60) % 60);
    // 丑月月干属上一年的五虎遁，寅月月干属新年
    expect(after.jie.prev.name).toBe("立春");
  });
  it.each([1901, 1968, 2016, 2077, 2099])("%i 年全部 12 节前后一分钟月支切换", (y) => {
    for (const t of getSolarTermsOfYear(y).filter((x) => x.isJie)) {
      const before = buildBaziChart({ ...atBeijing(t.utcMs - 60_000), gender: "female" });
      const after = buildBaziChart({ ...atBeijing(t.utcMs + 60_000), gender: "female" });
      expect(after.pillars.month.branch).toBe(t.monthBranch);
      expect(before.pillars.month.branch).not.toBe(t.monthBranch);
      expect((after.pillars.month.index - before.pillars.month.index + 60) % 60).toBe(1);
    }
  });
  it("时区：同一 UTC 瞬间，东京（UTC+9）钟表时与北京钟表时得到相同年/月柱", () => {
    const lc = lichunOfYear(2024);
    const bj = atBeijing(lc + 30_000 * 2);
    const tokyo = (() => { const d = new Date(lc + 120_000 + 9 * 3600_000); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes() }; })();
    const a = buildBaziChart({ ...bj, gender: "male" });
    const b = buildBaziChart({ ...tokyo, gender: "male", timezoneOffsetMinutes: 540 });
    expect(a.pillars.year.ganzhi).toBe(b.pillars.year.ganzhi);
    expect(a.pillars.month.ganzhi).toBe(b.pillars.month.ganzhi);
  });
});

describe("子时 splitZiHour [S]（与 [E] sect1/sect2 一致）", () => {
  // 2024-01-01 为 甲子日，2024-01-02 为 乙丑日
  it("默认 true：23:30 日柱仍为当日（甲子），时柱按次日乙日起 → 丙子", () => {
    const c = buildBaziChart(base({ year: 2024, month: 1, day: 1, hour: 23, minute: 30 }));
    expect(c.input.splitZiHour).toBe(true);
    expect(c.pillars.day.ganzhi).toBe("甲子");
    expect(c.pillars.hour.ganzhi).toBe("丙子");
    expect(c.isLateZiHour).toBe(true);
    expect(c.dayPillarDate).toEqual({ year: 2024, month: 1, day: 1 });
  });
  it("false：23:30 即换日 → 乙丑日 丙子时", () => {
    const c = buildBaziChart(base({ year: 2024, month: 1, day: 1, hour: 23, minute: 30, splitZiHour: false }));
    expect(c.pillars.day.ganzhi).toBe("乙丑");
    expect(c.pillars.hour.ganzhi).toBe("丙子");
    expect(c.dayPillarDate).toEqual({ year: 2024, month: 1, day: 2 });
  });
  it("早子时 00:30 两种设置相同：乙丑日 丙子时", () => {
    for (const splitZiHour of [true, false]) {
      const c = buildBaziChart(base({ year: 2024, month: 1, day: 2, hour: 0, minute: 30, splitZiHour }));
      expect([c.pillars.day.ganzhi, c.pillars.hour.ganzhi]).toEqual(["乙丑", "丙子"]);
    }
  });
  it("22:59 为亥时，不受设置影响", () => {
    for (const splitZiHour of [true, false]) {
      const c = buildBaziChart(base({ year: 2024, month: 1, day: 1, hour: 22, minute: 59, splitZiHour }));
      expect([c.pillars.day.ganzhi, c.pillars.hour.branch]).toEqual(["甲子", "亥"]);
    }
  });
  it("跨月/跨年的 23 点（1999-12-31 23:59）", () => {
    const a = buildBaziChart(base({ year: 1999, month: 12, day: 31, hour: 23, minute: 59, splitZiHour: false }));
    expect(a.dayPillarDate).toEqual({ year: 2000, month: 1, day: 1 });
    expect(a.pillars.day.ganzhi).toBe("戊午");
    const b = buildBaziChart(base({ year: 1999, month: 12, day: 31, hour: 23, minute: 59 }));
    expect(b.pillars.day.ganzhi).toBe("丁巳");
    expect(b.pillars.hour.ganzhi).toBe(a.pillars.hour.ganzhi); // 时柱两者相同
  });
  it("十二时辰边界：奇数整点换时支", () => {
    const branches = "子丑丑寅寅卯卯辰辰巳巳午午未未申申酉酉戌戌亥亥子";
    for (let h = 0; h < 24; h++) {
      const c = buildBaziChart(base({ hour: h, minute: 0 }));
      expect(c.pillars.hour.branch).toBe(branches[h]);
    }
  });
});

describe("真太阳时 [S]", () => {
  it("不给经度：clock 模式，修正为 0", () => {
    const c = buildBaziChart(base());
    expect(c.timeBasis.mode).toBe("clock");
    expect(c.timeBasis.totalCorrectionMinutes).toBe(0);
    expect(c.timeBasis.timezoneDefaulted).toBe(true);
    expect(c.timeBasis.effectiveLocal.text).toBe("1990-05-15 10:30:00");
  });
  it("乌鲁木齐 87.6°E，2024-02-11 12:00：经度修正 −129.6 分，均时差约 −14.2 分 → 约 09:36，巳时", () => {
    const c = buildBaziChart(base({ year: 2024, month: 2, day: 11, hour: 12, minute: 0, longitude: 87.6 }));
    expect(c.timeBasis.mode).toBe("trueSolar");
    expect(c.timeBasis.longitudeCorrectionMinutes).toBeCloseTo(-129.6, 3);
    expect(c.timeBasis.equationOfTimeMinutes).toBeCloseTo(-14.2, 0);
    expect(c.timeBasis.effectiveLocal.hour).toBe(9);
    expect(c.pillars.hour.branch).toBe("巳");
  });
  it("给经度但 trueSolarTime=false：仍用钟表时", () => {
    const c = buildBaziChart(base({ longitude: 87.6, trueSolarTime: false }));
    expect(c.timeBasis.mode).toBe("clock");
    expect(c.pillars.hour.branch).toBe("巳");
  });
  it("trueSolarTime=true 但无经度：报错", () => {
    expect(() => buildBaziChart(base({ trueSolarTime: true }))).toThrow("经度");
  });
  it("真太阳时跨日：哈尔滨 126.6°E 23:40 → 真太阳时次日 00:1x，日柱为次日（早子时）", () => {
    const c = buildBaziChart(base({ year: 2024, month: 11, day: 3, hour: 23, minute: 40, longitude: 126.6 }));
    expect(c.timeBasis.effectiveLocal.day).toBe(4);
    expect(c.pillars.day.index).toBe(dayGanzhiIndex(2024, 11, 4));
  });
  it("年/月柱按绝对时刻：立春后 3 分钟出生于 87.6°E，真太阳时虽早约 2 小时，仍属新年", () => {
    const lc = lichunOfYear(2024);
    const d = new Date(lc + 3 * 60_000 + 8 * 3600_000);
    const c = buildBaziChart({ year: 2024, month: 2, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), gender: "male", longitude: 87.6 });
    expect(c.pillars.year.ganzhi).toBe("甲辰");
    expect(c.pillars.month.ganzhi).toBe("丙寅");
    expect(c.timeBasis.effectiveLocal.hour).toBeLessThan(d.getUTCHours());
  });
});

describe("农历", () => {
  it("2001-06-18 → 二〇〇一年闰四月廿七（产品参考 UI 示例 200106180759）", () => {
    const c = buildBaziChart(base({ year: 2001, month: 6, day: 18, hour: 7, minute: 59 }));
    expect(c.lunarDate).toMatchObject({ year: 2001, month: 4, day: 27, isLeapMonth: true, monthText: "闰四月", dayText: "廿七", text: "二〇〇一年闰四月廿七" });
  });
  it("农历输入：2001 闰四月廿七 07:59 与公历输入结果相同", () => {
    const a = buildBaziChart(base({ calendar: "lunar", year: 2001, month: 4, day: 27, isLeapMonth: true, hour: 7, minute: 59 }));
    const b = buildBaziChart(base({ year: 2001, month: 6, day: 18, hour: 7, minute: 59 }));
    expect(a.input.gregorian).toEqual({ year: 2001, month: 6, day: 18, hour: 7, minute: 59 });
    expect(a.pillars).toEqual(b.pillars);
    expect(a.input.lunarInput).toEqual({ year: 2001, month: 4, day: 27, isLeapMonth: true });
  });
  it("农历非闰四月廿七 ≠ 闰四月", () => {
    expect(lunarToGregorian(2001, 4, 27, false)).toEqual({ year: 2001, month: 5, day: 19 });
  });
  it("不存在的闰月、越界日：中文报错", () => {
    expect(() => lunarToGregorian(2001, 5, 1, true)).toThrow("不存在闰5月");
    expect(() => lunarToGregorian(2001, 4, 30, true)).toThrow("闰4月没有30日"); // 2001 闰四月小（29 天）
    expect(lunarToGregorian(2001, 4, 30, false)).toEqual({ year: 2001, month: 5, day: 22 }); // 四月大
  });
  it("公历 ↔ 农历往返（2000 年每月 1 日、15 日）", () => {
    for (let m = 1; m <= 12; m++) for (const d of [1, 15]) {
      const l = gregorianToLunar(2000, m, d);
      expect(lunarToGregorian(l.year, l.month, l.day, l.isLeapMonth)).toEqual({ year: 2000, month: m, day: d });
    }
  });
});

describe("大运", () => {
  it("默认 12 步，steps 选项生效", () => {
    expect(buildBaziChart(base()).luck.steps).toHaveLength(12);
    expect(buildBaziChart(base({ luckSteps: 8 })).luck.steps).toHaveLength(8);
    expect(() => buildBaziChart(base({ luckSteps: 0 }))).toThrow("大运步数");
  });
  it("顺逆：阳年男顺、阴年男逆、阳年女逆、阴年女顺", () => {
    // 1990 庚午（阳），1991 辛未（阴）
    expect(buildBaziChart(base({ year: 1990 })).luck.direction).toBe("forward");
    expect(buildBaziChart(base({ year: 1990, gender: "female" })).luck.direction).toBe("backward");
    expect(buildBaziChart(base({ year: 1991 })).luck.direction).toBe("backward");
    expect(buildBaziChart(base({ year: 1991, gender: "female" })).luck.direction).toBe("forward");
  });
  it("大运干支沿月柱连续顺/逆排，每步 10 年", () => {
    const c = buildBaziChart(base());
    let prev = c.pillars.month.index;
    let prevYear = c.luck.steps[0].startYear - 10;
    for (const s of c.luck.steps) {
      expect(s.index).toBe((prev + 1) % 60);
      expect(s.startYear - prevYear).toBe(10);
      expect(s.endYear).toBe(s.startYear + 9);
      prev = s.index;
      prevYear = s.startYear;
    }
  });
  it("折算：分钟 = 年×4320 + 月×360 + 日×12 + 时/2", () => {
    const o = buildBaziChart(base()).luck.offset;
    expect(o.years * 4320 + o.months * 360 + o.days * 12 + o.hours / 2).toBe(o.minutesToJie);
    expect(o.months).toBeLessThan(12);
    expect(o.days).toBeLessThan(30);
  });
  it("addMonthsClamped 月末截断", () => {
    expect(formatLocal(addMonthsClamped(fieldsToMs(2000, 2, 29, 23, 15), 12), 0, false)).toBe("2001-02-28 23:15");
    expect(formatLocal(addMonthsClamped(fieldsToMs(2023, 1, 31), 1), 0, false)).toBe("2023-02-28 00:00");
    expect(formatLocal(addMonthsClamped(fieldsToMs(2024, 1, 31), 1), 0, false)).toBe("2024-02-29 00:00");
    expect(formatLocal(addMonthsClamped(fieldsToMs(2024, 12, 15), 1), 0, false)).toBe("2025-01-15 00:00");
  });
});

describe("输出结构", () => {
  const c = buildBaziChart(base({ longitude: 116.4 }));
  it("可 JSON 往返", () => {
    expect(JSON.parse(JSON.stringify(c))).toEqual(c);
  });
  it("四柱按名称索引，含 label、十神、藏干、纳音", () => {
    expect(Object.keys(c.pillars).sort()).toEqual(["day", "hour", "month", "year"]);
    expect(c.pillars.day.stemTenGod).toBe("日主");
    expect(c.pillars.year.label).toBe("年柱");
    for (const n of c.pillarNames) {
      const p = c.pillars[n];
      expect(p.name).toBe(n);
      expect(p.hiddenStems.length).toBeGreaterThan(0);
      expect(p.nayin).toMatch(/^..[金木水火土]$/);
    }
  });
  it("确定性：两次调用完全相同", () => {
    expect(buildBaziChart(base({ longitude: 116.4 }))).toEqual(c);
  });
  it("输入校验（中文错误）", () => {
    expect(() => buildBaziChart({ ...base(), gender: "x" as never })).toThrow("性别必填");
    expect(() => buildBaziChart(base({ hour: 24 }))).toThrow("小时无效");
    expect(() => buildBaziChart(base({ minute: 60 }))).toThrow("分钟无效");
    expect(() => buildBaziChart(base({ year: 1899 }))).toThrow("年份无效");
    expect(() => buildBaziChart(base({ month: 4, day: 31 }))).toThrow("没有31日");
    expect(() => buildBaziChart(base({ longitude: 200 }))).toThrow("经度无效");
  });
});

describe("流年 getYearsContext", () => {
  const c = buildBaziChart(base());
  const first = c.luck.steps[0];
  it("单年", () => {
    const [y] = getYearsContext(c, { year: 2024 });
    expect(y.annual.ganzhi).toBe("甲辰");
    expect(y.annual.year).toBe(2024);
  });
  it("三年区间，流年连续", () => {
    const ys = getYearsContext(c, { fromYear: 2023, toYear: 2025 });
    expect(ys.map((y) => y.annual.ganzhi)).toEqual(["癸卯", "甲辰", "乙巳"]);
  });
  it("一步大运 10 年，均落在该步（交运年 luckAfterTransition 为该步）", () => {
    const ys = getYearsContext(c, { luckStep: 3 });
    const s3 = c.luck.steps[2];
    expect(ys).toHaveLength(10);
    expect(ys[0].year).toBe(s3.startYear);
    expect(ys[0].luckAfterTransition?.step).toBe(3);
    expect(ys[0].luck?.step).toBe(2);
    for (const y of ys.slice(1)) expect(y.luck?.step).toBe(3);
  });
  it("起运前为童限：luck 为 null；以月柱当大运（monthAsLuck），流年照常", () => {
    const [y] = getYearsContext(c, { year: first.startYear - 2 });
    expect(y.beforeFirstLuck).toBe(true);
    expect(y.luck).toBeNull();
    expect(y.monthAsLuck?.ganzhi).toBe(c.pillars.month.ganzhi);
    expect(y.monthAsLuck?.step).toBe(0);
    expect(y.luckLayers).toEqual([{ position: "luck", stem: c.pillars.month.stem, branch: c.pillars.month.branch }]);
    expect(y.relations.branches.every((r) => r.members.some((m) => m.position === "annual" || m.position === "luck"))).toBe(true);
    // 月柱当大运不与原局月柱自身作伏吟
    expect(y.fuyin.some((f) => f.members.some((m) => m.position === "luck") && f.members.some((m) => m.position === "month"))).toBe(false);
  });
  it("关系只保留涉及大运或流年者", () => {
    for (const y of getYearsContext(c, { luckStep: 2 })) {
      for (const r of [...y.relations.stems, ...y.relations.branches]) {
        expect(r.members.some((m) => m.position === "luck" || m.position === "annual")).toBe(true);
      }
    }
  });
  it("非法范围报错", () => {
    expect(() => getYearsContext(c, { fromYear: 2030, toYear: 2020 })).toThrow("年份范围无效");
    expect(() => getYearsContext(c, { luckStep: 99 })).toThrow("没有第 99 步大运");
  });
});
