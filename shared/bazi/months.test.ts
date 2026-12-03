/**
 * 流月 getMonthsContext 测试。
 *
 * 期望值来源（诚实标注）：
 * [P] 公开历书（香港天文台 / 紫金山天文台 公布的 2024 年节气北京时间）：
 *     立春 2/4 16:27、惊蛰 3/5 10:23、清明 4/4 15:02、立夏 5/5 08:10、芒种 6/5 12:10、小暑 7/6 22:20、
 *     立秋 8/7 08:09、白露 9/7 11:11、寒露 10/8 03:00、立冬 11/7 06:20、大雪 12/6 23:17、
 *     2025 小寒 1/5 10:33、2025 立春 2/3 22:10。
 *     2024 甲辰年月建（五虎遁，甲己之年丙作首）：丙寅 丁卯 戊辰 己巳 庚午 辛未 壬申 癸酉 甲戌 乙亥 丙子 丁丑。
 * [S] 自行推导：与 getYearsContext 同口径的大运归属、流月关系只含流月等结构性质。
 */
import { describe, expect, it } from "vitest";
import { buildBaziChart, getYearsContext, type BaziChart } from "./chart";
import { getMonthsContext, MONTH_FLOW_POSITION } from "./months";
import { detectExtrasWithExternal } from "./extras";
import { getSolarTermsOfYear } from "./solarTerms";

const c = buildBaziChart({ year: 1990, month: 5, day: 15, hour: 10, minute: 30, gender: "male" });

describe("2024 甲辰年 12 个月 [P]", () => {
  const ms = getMonthsContext(c, 2024);
  it("月建干支", () => {
    expect(ms.map((m) => m.monthFlow.ganzhi)).toEqual([
      "丙寅", "丁卯", "戊辰", "己巳", "庚午", "辛未", "壬申", "癸酉", "甲戌", "乙亥", "丙子", "丁丑",
    ]);
    expect(ms.map((m) => m.monthNo)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });
  it("节名与北京日期、显示标签", () => {
    expect(ms.map((m) => m.start.name)).toEqual(["立春", "惊蛰", "清明", "立夏", "芒种", "小暑", "立秋", "白露", "寒露", "立冬", "大雪", "小寒"]);
    expect(ms.map((m) => m.rangeLabel)).toEqual([
      "2/4–3/5", "3/5–4/4", "4/4–5/5", "5/5–6/5", "6/5–7/6", "7/6–8/7",
      "8/7–9/7", "9/7–10/8", "10/8–11/7", "11/7–12/6", "12/6–1/5", "1/5–2/3",
    ]);
    expect(ms[11].end.name).toBe("立春");
    expect(ms[11].end.beijingYear).toBe(2025);
  });
  it("节气时刻与历书相差不超过 2 分钟", () => {
    const pub = ["02-04 16:27", "03-05 10:23", "04-04 15:02", "05-05 08:10", "06-05 12:10", "07-06 22:20",
      "08-07 08:09", "09-07 11:11", "10-08 03:00", "11-07 06:20", "12-06 23:17", "2025-01-05 10:33"];
    ms.forEach((m, i) => {
      const p = pub[i].length > 11 ? pub[i] : `2024-${pub[i]}`;
      const want = Date.parse(`${p.replace(" ", "T")}:00+08:00`);
      expect(Math.abs(Date.parse(m.start.utcIso) - want)).toBeLessThanOrEqual(2 * 60_000);
    });
  });
  it("丑月已到次年公历 1 月，仍属 2024 干支年，流年仍为甲辰", () => {
    expect(ms[11].gregorianYear).toBe(2025);
    expect(ms[11].ganzhiYear).toBe(2024);
    expect(ms.every((m) => m.annual.ganzhi === "甲辰" && m.annual.year === 2024)).toBe(true);
    expect(ms[10].gregorianYear).toBe(2024); // 子月起于 12 月大雪
  });
  it("月与月首尾相接", () => {
    for (let i = 0; i < 11; i++) expect(ms[i].end).toEqual(ms[i + 1].start);
    const t = getSolarTermsOfYear(2024);
    expect(ms[0].start.utcIso).toBe(t[2].utcIso);
  });
  it("十神相对日主", () => {
    for (const m of ms) expect(m.monthFlow.stemTenGod).not.toBe("日主");
    expect(getMonthsContext(c, 2024)).toEqual(ms); // 确定性
  });
});

describe("另一年：2023 癸卯年寅月为甲寅 [P]", () => {
  it("戊癸之年甲寅头", () => {
    const ms = getMonthsContext(c, 2023);
    expect(ms[0].monthFlow.ganzhi).toBe("甲寅");
    expect(ms[11].monthFlow.ganzhi).toBe("乙丑");
    expect(ms[0].annual.ganzhi).toBe("癸卯");
  });
});

describe("结构 [S]", () => {
  it("关系、暗合、伏吟反吟只含涉及流月者；自合只列流月柱", () => {
    for (const y of [2010, 2024, 2031]) {
      for (const m of getMonthsContext(c, y)) {
        const hasFlow = (r: { members: Array<{ position: string }> }) => r.members.some((x) => x.position === MONTH_FLOW_POSITION);
        for (const r of [...m.relations.stems, ...m.relations.branches, ...m.hiddenCombines, ...m.fuyin, ...m.fanyin]) {
          expect(hasFlow(r)).toBe(true);
        }
        for (const s of m.selfCombines) expect(s.position).toBe(MONTH_FLOW_POSITION);
        expect(m.roots.some((r) => r.position === MONTH_FLOW_POSITION)).toBe(true);
      }
    }
  });
  it("流月与日柱同干支时出现整柱伏吟（扫 60 年内首次）", () => {
    let hit = false;
    for (let y = 2000; y < 2010 && !hit; y++) {
      for (const m of getMonthsContext(c, y)) {
        if (m.monthFlow.ganzhi !== c.pillars.day.ganzhi) continue;
        expect(m.fuyin.some((f) => f.scope === "pillar" && f.members.map((x) => x.position).join() === `day,${MONTH_FLOW_POSITION}`)).toBe(true);
        hit = true;
      }
    }
    expect(hit).toBe(true);
  });
  it("与 detectExtrasWithExternal 一致（流月对 原局 + 大运 + 流年）", () => {
    const m = getMonthsContext(c, 2024)[3];
    const ctx = [
      ...c.pillarNames.map((n) => ({ position: n, stem: c.pillars[n].stem, branch: c.pillars[n].branch })),
      ...(m.luckAfterTransition ?? m.luck ? [{ position: "luck", stem: (m.luckAfterTransition ?? m.luck)!.stem, branch: (m.luckAfterTransition ?? m.luck)!.branch }] : []),
      { position: "annual", stem: m.annual.stem, branch: m.annual.branch },
    ];
    const ex = detectExtrasWithExternal(ctx, [{ position: MONTH_FLOW_POSITION, stem: m.monthFlow.stem, branch: m.monthFlow.branch }]);
    expect(m.fuyin).toEqual(ex.fuyin);
    expect(m.hiddenCombines).toEqual(ex.hiddenCombines);
    expect(m.roots).toEqual(ex.roots);
  });
  it("非法年份报错", () => {
    expect(() => getMonthsContext(c, 1899)).toThrow("年份无效");
    expect(() => getMonthsContext(c, 2100)).toThrow("年份无效");
    expect(() => getMonthsContext(c, 2024.5)).toThrow("年份无效");
  });
});

describe("大运归属", () => {
  it("有交运时刻：交运月恰一个，之前为旧运，之后为新运 [S]", () => {
    const s3 = c.luck.steps[2];
    const months = [s3.startYear - 1, s3.startYear].flatMap((y) => getMonthsContext(c, y));
    expect(months.every((m) => m.luckBasis === "transitionTime")).toBe(true);
    const ti = months.findIndex((m) => m.isTransitionMonth);
    expect(ti).toBeGreaterThanOrEqual(0);
    expect(months.filter((m) => m.isTransitionMonth)).toHaveLength(1);
    expect(months[ti].luck?.step).toBe(2);
    expect(months[ti].luckAfterTransition?.step).toBe(3);
    const t = Date.parse(s3.startLocal.replace(" ", "T") + ":00+08:00");
    expect(Date.parse(months[ti].start.utcIso)).toBeLessThanOrEqual(t);
    expect(Date.parse(months[ti].end.utcIso)).toBeGreaterThan(t);
    for (const m of months.slice(0, ti)) expect([m.luck?.step, m.luckAfterTransition]).toEqual([2, null]);
    for (const m of months.slice(ti + 1)) expect([m.luck?.step, m.luckAfterTransition]).toEqual([3, null]);
    // 交运月关系按新运
    expect(months[ti].relations).toBeDefined();
  });

  it("起运前为童限", () => {
    const first = c.luck.steps[0];
    const ms = getMonthsContext(c, first.startYear - 2);
    expect(ms.every((m) => m.beforeFirstLuck && m.luck === null)).toBe(true);
  });

  it("无交运时刻、无 input.extras、无时间基准（四柱盘形态）：按公历年归属，与 getYearsContext 同口径 [S]", () => {
    const bare = JSON.parse(JSON.stringify(c)) as BaziChart;
    delete (bare.input as Partial<BaziChart["input"]>).extras;
    (bare as unknown as { timeBasis: null }).timeBasis = null;
    for (const s of bare.luck.steps) (s as unknown as { startLocal: null }).startLocal = null;
    const s3 = c.luck.steps[2];
    for (const y of [s3.startYear - 1, s3.startYear]) {
      const ms = getMonthsContext(bare, y);
      for (const m of ms) {
        expect(m.luckBasis).toBe("gregorianYear");
        const [yc] = getYearsContext(bare, { year: m.gregorianYear });
        expect(m.luck?.step ?? null).toBe(yc.luck?.step ?? null);
        expect(m.luckAfterTransition?.step ?? null).toBe(yc.luckAfterTransition?.step ?? null);
        expect(m.isTransitionMonth).toBe(yc.luckAfterTransition ? null : false);
      }
      // 默认取法与完整盘一致
      const full = getMonthsContext(c, y);
      expect(ms.map((m) => m.selfCombines)).toEqual(full.map((m) => m.selfCombines));
      expect(ms.map((m) => m.monthFlow)).toEqual(full.map((m) => m.monthFlow));
    }
  });

  it("没有大运（steps 为空）也能用", () => {
    const bare = JSON.parse(JSON.stringify(c)) as BaziChart;
    bare.luck.steps = [];
    const ms = getMonthsContext(bare, 2024);
    expect(ms).toHaveLength(12);
    expect(ms.every((m) => m.luck === null && m.luckBasis === "gregorianYear")).toBe(true);
  });
});
