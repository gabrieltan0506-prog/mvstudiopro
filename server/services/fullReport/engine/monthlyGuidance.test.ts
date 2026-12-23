import { travelCheck } from "./monthlyGuidance";
import { describe, it, expect } from "vitest";
import { buildBaziChart, tenGod } from "../../../../shared/bazi";
import { parseGanzhi } from "../../../../shared/bazi/fromPillars";
import { monthlySteps } from "./actions";
import { buildEngine, type EngineInput } from "./index";
import { natalOf } from "./structure";
import { observe } from "./indicators";

function example(seed: number): EngineInput {
  const c = buildBaziChart({
    year: 1970 + seed,
    month: seed,
    day: seed + 8,
    hour: seed + 4,
    minute: 30,
    gender: seed % 2 ? "female" : "male",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
  });
  return {
    subjectId: "fictional-month-" + seed,
    pillars: Object.values(c.pillars).map(p => p.ganzhi),
    luck: c.luck.steps.map(s => ({
      start: s.startLocal.slice(0, 10),
      pillar: s.ganzhi,
    })),
    startMonth: "2026-12",
    locale: "zh-Hant",
  };
}
const questions = {
  食神: ["試用你的成果", "獨立試一次"],
  伤官: ["改做法", "改前與改後"],
  比肩: ["同時接手", "兩邊重做"],
  劫财: ["邀你合辦", "工時各算一次"],
  正财: ["按期收費的工作", "實際入帳日"],
  偏财: ["付費加項", "扣除臨時加項"],
  正官: ["承擔新職責", "誰可簽字"],
  七杀: ["提前交件", "通知受影響的人"],
  正印: ["代辦手續", "回條和原清單"],
  偏印: ["只憑轉述", "把原話"],
};
const first = example(3),
  second = example(8);
const a = buildEngine(first).months,
  b = buildEngine(second).months;
describe("流月依據、行動和化解", () => {
  it("逐月依月干與日主取情境，做法和回看對應同一件事，提到的依據可查", () => {
    for (const [input, months] of [
      [first, a],
      [second, b],
    ] as const) {
      const chart = natalOf(input.pillars);
      const roles = new Set<string>();
      expect(months).toHaveLength(73);
      for (const m of months) {
        const role = tenGod(chart.dm, parseGanzhi(m.pillar).stem);
        roles.add(role);
        const steps = monthlySteps(chart, m.pillar);
        expect(m.basis).toContain(m.tendency.split("。")[0]);
        expect(m.basis).toContain(steps.reason);
        expect(m.tendency).toContain(questions[role][0]);
        expect(m.action).toContain(steps.primary);
        expect(m.remedy).toContain(questions[role][1]);
        expect(m.action.includes("換段時")).toBe(m.phases.length > 1);
        expect(m.tendency + m.action + m.remedy).not.toMatch(
          /undefined|NaN|。。/
        );
      }
      expect(roles.size).toBe(10);
    }
  });
  it("同月異盤的依據與行動不同，文案覆核不改計分", () => {
    expect(first.pillars[2][0]).not.toEqual(second.pillars[2][0]);
    expect(
      a.every(
        (m, i) =>
          m.pillar === b[i].pillar &&
          m.action !== b[i].action &&
          m.remedy !== b[i].remedy
      )
    ).toBe(true);
    const months = a.map(m => ({
      ...m,
      tendency: "若有共同邀約，先問清時間。",
      action: "先問兩個日期。",
      remedy: "隔天核對兩人選定的時間。",
    }));
    const revised = buildEngine({
      ...first,
      editorial: {
        subjectId: first.subjectId!,
        pillars: first.pillars,
        luck: first.luck,
        months,
      },
    }).months;
    expect(
      revised.every(
        (m, i) =>
          m.tendency === months[i].tendency &&
          m.action === months[i].action &&
          m.remedy === months[i].remedy
      )
    ).toBe(true);
    expect(revised.flatMap(m => m.days)).toEqual(a.flatMap(m => m.days));
  });
  it("兩人接手共同工作本身不產生家庭和感情事件", () => {
    let tested = 0;
    for (const [input, months] of [
      [first, a],
      [second, b],
    ] as const) {
      const chart = natalOf(input.pillars);
      for (const m of months) {
        if (!/兩人|共同負責人/.test(m.action)) continue;
        const annual = observe(chart, "annual", m.yearPillar);
        const minor = observe(chart, "monthFlow", m.pillar, [annual.external]);
        if (
          minor.hits.some(h => h.area === "home") ||
          chart.details.links.some(
            l => l.positions.includes("日") && l.chars.includes(m.pillar[1])
          )
        )
          continue;
        if (/家人|家事|共同生活/.test(m.tendency + m.action)) continue;
        expect(m.topics).not.toContain("家庭");
        expect(m.topics).not.toContain("感情");
        tested++;
      }
    }
    expect(tested).toBeGreaterThan(0);
  });
  it("日主祿根同受歲運與月支沖動才提示核對行程，不從單一外出字樣推斷", () => {
    const c = natalOf(example(6).pillars),
      other = natalOf(example(7).pillars);
    const year = observe(c, "annual", "乙亥");
    const month = observe(c, "monthFlow", "丁亥", [year.external]);
    expect(travelCheck(c, [year], month)).toContain("巳為日主祿根");
    expect(travelCheck(c, [year], month)).toContain("若工作地點有變");
    expect(
      travelCheck(c, [observe(c, "luck", "乙亥", [], "亥")], month)
    ).toContain("再約往返");
    expect(travelCheck(c, [observe(c, "luck", "乙亥", [], "乙")], month)).toBe(
      ""
    );
    expect(travelCheck(c, [observe(c, "annual", "甲戌")], month)).toBe("");
    expect(travelCheck(c, [year], observe(c, "monthFlow", "丙戌"))).toBe("");
    expect(travelCheck(c, [year], { ...month, hits: [] })).toBe("");
    expect(
      travelCheck(
        other,
        [observe(other, "annual", "乙亥")],
        observe(other, "monthFlow", "丁亥")
      )
    ).toBe("");
  });
});
