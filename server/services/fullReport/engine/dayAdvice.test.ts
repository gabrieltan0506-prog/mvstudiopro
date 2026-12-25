import { studyDays } from "./studyDays";
import type { Reading } from "../dossier";
import { describe, expect, it } from "vitest";
import { buildBaziChart } from "../../../../shared/bazi";
import { dayAdvice, dayPlans, type DayTrace } from "./dayAdvice";
import { impact } from "./indicators";
import { natalOf } from "./structure";
import { auditEngine, buildEngine, buildReaderEngine } from "./index";

function make(day: number) {
  const chart = buildBaziChart({
    year: 1991,
    month: 8,
    day,
    hour: 10,
    minute: 0,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
  });
  return {
    pillars: Object.values(chart.pillars).map(p => p.ganzhi),
    luck: chart.luck.steps.map(s => ({
      start: s.startLocal.slice(0, 10),
      pillar: s.ganzhi,
    })),
    startMonth: "2026-12",
    locale: "zh-Hant" as const,
  };
}

describe("流日分與條件式重點日", () => {
  it("同一作用不因跨領域而翻倍，反向證據相抵，中性和空白不加分", () => {
    const a = { area: "money", text: "作用甲", sign: 1 } as const;
    const b = { ...a, area: "home" } as const;
    expect(impact([a, b])).toBe(0.5);
    expect(impact([a, { ...b, sign: -1 }, a])).toBe(0);
    expect(impact([a, b, { ...a, text: "作用乙" }])).toBe(2 / 3);
    expect(
      impact([
        { ...a, text: " " },
        { ...a, sign: 0 },
      ])
    ).toBe(0);
  });
  it("運年沒有同向依據，不只憑孤立流日、空分或流月發出提醒", () => {
    const input = make(17);
    const chart = natalOf(input.pillars);
    const first = auditEngine(input, "basic").days[0];
    const row: DayTrace = structuredClone(first);
    const empty = { money: 0, work: 0, capacity: 0, home: 0 } as const;
    row.layers.luck.vector = empty;
    row.layers.annual.vector = empty;
    row.layers.day.vector = { ...empty, money: 1 };
    row.layers.month.vector = row.layers.day.vector;
    expect(dayAdvice(chart, [row], new Set())).toEqual([]);
    row.layers.luck.vector = { ...empty, money: 1 };
    row.layers.annual.vector = { ...empty, money: -1 };
    row.layers.month.vector = empty;
    expect(dayAdvice(chart, [row], new Set())).toEqual([]);
    expect(dayAdvice(chart, [{ ...first, score: null }], new Set())).toEqual(
      []
    );
  });
  it("兩盤分開重算，交節、閏日、跨年和同月換運各按當天判斷，不能套日期或披露稽核", () => {
    const outputs = [17, 19].map(day => {
      const input = {
        ...make(day),
        luck: [{ start: "2022-07-23", pillar: "甲申" }],
      };
      const result = buildEngine(input, "basic");
      const audit = auditEngine(input, "basic");
      expect(result.months).toHaveLength(24);
      expect(result.months.find(m => m.id === "2027-07")?.phases.length).toBe(
        2
      );
      expect(
        audit.days.find(d => d.date === "2027-07-22")?.layers.luck.external.only
      ).toBe("stem");
      expect(
        audit.days.find(d => d.date === "2027-07-23")?.layers.luck.external.only
      ).toBe("branch");
      expect(audit.days.map(d => d.date)).toContain("2028-02-29");
      const byDate = new Map(audit.days.map(d => [d.date, d]));
      const items = result.months.flatMap(m => m.attention);
      expect(items).toEqual(audit.advice.map(a => a.entry));
      expect(items.length).toBeGreaterThan(0);
      expect(buildReaderEngine(input).months.flatMap(m => m.attention)).toEqual(
        items
      );
      for (const [i, m] of Array.from(result.months.entries())) {
        expect(m.attention.length).toBeLessThanOrEqual(3);
        const recent = result.months
          .slice(Math.max(0, i - 3), i)
          .flatMap(m => m.attention.map(a => a.action));
        const dates = new Set<string>();
        for (const x of m.attention) {
          expect(Object.keys(x).sort()).toEqual([
            "action",
            "condition",
            "end",
            "start",
            "topic",
          ]);
          expect(
            x.start >= m.start && x.start <= x.end && x.end < m.endExclusive
          ).toBe(true);
          expect(recent).not.toContain(x.action);
          expect(x.condition.startsWith("若")).toBe(true);
          expect(x.condition.length + x.action.length).toBeLessThanOrEqual(45);
          expect(x.action + x.condition).not.toMatch(
            /必定|必有|患病|診斷|破財|生病|命中注定|流年|流日/
          );
          for (const d of m.days.filter(
            d => d.date >= x.start && d.date <= x.end
          )) {
            expect(dates.has(d.date)).toBe(false);
            dates.add(d.date);
            expect(byDate.get(d.date)?.score).toBe(d.score);
          }
        }
      }
      for (const { entry, basis } of audit.advice) {
        const { layers } = byDate.get(entry.start)!;
        const { area, sign } = basis;
        expect(sign).not.toBe(0);
        expect(layers.day.vector[area]).toBe(sign);
        expect([
          layers.annual.vector[area],
          layers.luck.vector[area],
        ]).toContain(sign);
        expect(basis.major.length && basis.day.length).toBeGreaterThan(0);
        expect(
          basis.day.every(text =>
            layers.day.hits.some(
              h => h.text === text && h.sign === sign && h.area === area
            )
          )
        ).toBe(true);
      }
      return { items, scores: audit.days.map(d => d.score) };
    });
    expect(outputs[0].items).not.toEqual(outputs[1].items);
    expect(outputs[0].scores).not.toEqual(outputs[1].scores);
  });
});

it("平移起月后重叠节月的重点日、逐日提示与分数相同", () => {
  const input = make(17);
  const first = buildReaderEngine(input).months.slice(2);
  const second = buildReaderEngine({
    ...input,
    startMonth: "2027-02",
  }).months.slice(0, 22);
  for (const [i, m] of Array.from(first.entries())) {
    expect(second[i].id).toEqual(m.id);
    expect(second[i].days).toEqual(m.days);
    expect(second[i].attention).toEqual(m.attention);
  }
});

it("学生异地通勤月不会因同分改成答题或校稿，重点与日格一致", () => {
  const m = buildReaderEngine(make(19)).months[2];
  const result = studyDays({
    ...m,
    tag: "异地见习预算",
    work: { ...m.work, label: "通勤与住宿" },
  } as unknown as Reading);
  expect(result.days.map(d => d.score)).toEqual(m.days.map(d => d.score));
  expect(result.attention.map(a => a.start)).toEqual(
    m.attention.map(a => a.start)
  );
  expect(result.attention.length).toBeGreaterThan(0);
  expect(result.days.map(d => d.plan.action).join("")).not.toMatch(
    /題|稿|學費|作業/
  );
  for (const a of result.attention) {
    const d = result.days.find(d => d.date === a.start)!;
    expect([a.topic, a.condition, a.action]).toEqual([
      d.plan.doLabel,
      d.plan.action,
      d.plan.caution,
    ]);
  }
});

it("普通日出现阻力时先核对风险，不直接照用推进动作", () => {
  const input = make(17);
  const chart = natalOf(input.pillars);
  const row = structuredClone(auditEngine(input, "basic").days[0]);
  for (const o of Object.values(row.layers))
    o.vector = { money: 0, work: 1, capacity: 0, home: 0 };
  const [positive] = dayPlans(chart, [row], []);
  row.layers.day.vector.work = -1;
  const [negative] = dayPlans(chart, [row], []);
  expect(negative.doLabel).toBe(positive.doLabel);
  expect(negative.action).toContain(positive.caution);
  expect(negative.watchLabel).not.toBe(positive.watchLabel);
});
