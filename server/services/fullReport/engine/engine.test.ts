import { denote } from "./denote";
import { bookRoot } from "./structure";
import { describe, it, expect } from "vitest";
import { buildBaziChart } from "../../../../shared/bazi";
import { verifyPeriod } from "../period";
import { buildCalendar } from "./calendar";
import { natalOf } from "./structure";
import { combine, observe, type Observation } from "./indicators";
import { auditEngine, buildEngine, type EngineInput } from "./index";

function synthetic(seed: number): EngineInput {
  const c = buildBaziChart({
    year: 1960 + (seed % 44),
    month: 1 + (seed % 12),
    day: 1 + ((seed * 11) % 28),
    hour: (seed * 7) % 24,
    minute: 45,
    gender: seed % 2 ? "female" : "male",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
  });
  return {
    subjectId: "example-" + seed,
    pillars: Object.values(c.pillars).map(p => p.ganzhi),
    luck: c.luck.steps.map(s => ({
      start: s.startLocal.slice(0, 10),
      pillar: s.ganzhi,
    })),
    startMonth: "2026-12",
    locale: "zh-Hant",
  };
}
const a = synthetic(2),
  b = synthetic(21);
const one = buildEngine(a);
describe("完整命書的通用曆法與資料邊界", () => {
  it("立春切年、閏日只列一次、逐日無漏，年末跨年以交節為界", () => {
    const months = one.months;
    expect(verifyPeriod(a.startMonth, months)).toHaveLength(73);
    expect(months[0].yearPillar).toBe(months[1].yearPillar);
    expect(months[2].yearPillar).not.toBe(months[1].yearPillar);
    const dates = months.flatMap(m => m.days.map(d => d.date));
    expect(new Set(dates).size).toBe(2221);
    expect(dates.filter(x => x.endsWith("-02-29"))).toEqual([
      "2028-02-29",
      "2032-02-29",
    ]);
    expect(
      dates.every(
        (x, i) => !i || Date.parse(x) - Date.parse(dates[i - 1]) === 86400000
      )
    ).toBe(true);
  });
  it("前一干支年只有運支相同也提前看運干。立春前的交運按上一干支年判斷", () => {
    const steps = [
      { start: "2007-07-01", pillar: "癸未" },
      { start: "2017-07-01", pillar: "甲申" },
    ];
    const months = buildCalendar({ startMonth: "2015-12", luck: steps });
    expect(months[1].phases[0]).toMatchObject({ early: false, active: "未" });
    expect(months[2].phases[0]).toMatchObject({ early: true, active: "甲" });
    expect(
      months.find(m => m.id === "2017-06")?.phases.map(p => p.early)
    ).toEqual([true, false]);
    const jan = buildCalendar({
      startMonth: "2015-12",
      luck: steps.map(s => ({
        ...s,
        start: +s.start.slice(0, 4) + 1 + "-01-12",
      })),
    });
    expect(jan[2].phases[0]).toMatchObject({ early: true, active: "甲" });
    expect(
      jan.find(m => m.id === "2018-01")?.phases.map(p => p.start)
    ).toContain("2018-01-12");
  });
  it("無效日期、錯運表與缺少交運範圍不得填補", () => {
    expect(() =>
      buildCalendar({ ...a, luck: [{ ...a.luck[0], start: "2021-02-29" }] })
    ).toThrow();
    expect(() => buildCalendar({ ...a, luck: a.luck.slice(0, 1) })).toThrow();
    expect(() =>
      buildCalendar({ ...a, luck: [a.luck[0], a.luck[2]] })
    ).toThrow();
    expect(() => buildEngine({ ...a, pillars: a.pillars.slice(1) })).toThrow();
  });
  it("流月不可和大運直接比較，年、月、日依據分開", () => {
    const chart = natalOf(a.pillars),
      m = one.months[0];
    const p = m.phases[0];
    const luck = observe(chart, "luck", p.luck, [], p.active);
    expect(() =>
      observe(chart, "monthFlow", m.pillar, [luck.external])
    ).toThrow();
    expect(() =>
      observe(chart, "daily", m.days[0].pillar, [luck.external])
    ).toThrow();
    expect(
      one.months.every(x =>
        x.basis.every(h => !/三會|半會|自刑|流月.*運|運.*流月/.test(h))
      )
    ).toBe(true);
  });
  it("有中性互動可以核算，無運年依據保留空值。運年優先，日層上限七分", () => {
    const audit = auditEngine(a);
    expect(audit.weights).toEqual({ luck: 17, annual: 17, month: 9, day: 7 });
    const calc = ({ hits }: Observation) => {
      const unique = new Set(
        hits.filter(h => h.sign && h.text.trim()).map(h => h.text)
      );
      const effects = Array.from(unique)
        .map(text => {
          const matched = hits.filter(h => h.text === text);
          return (
            Number(matched.some(h => h.sign === 1)) -
            Number(matched.some(h => h.sign === -1))
          );
        })
        .filter(Boolean);
      return effects.reduce((s, v) => s + v, 0) / (1 + effects.length);
    };
    const rows = one.months.flatMap(m => m.days);
    expect(
      audit.days.some(d =>
        [d.layers.annual, d.layers.luck].every(
          l => l.hits.length && l.hits.every(h => !h.sign)
        )
      )
    ).toBe(true);
    expect(
      audit.days.every(({ layers: l, score, date }, i) => {
        const base =
          50 + 17 * calc(l.luck) + 17 * calc(l.annual) + 9 * calc(l.month);
        return (
          score !== null &&
          date === rows[i].date &&
          score === rows[i].score &&
          score === Math.round(Number((base + 7 * calc(l.day)).toFixed(10))) &&
          Math.abs(base - score) <= 7.5
        );
      })
    ).toBe(true);
    const layer = audit.days[0].layers;
    const none = { ...layer.luck, hits: [] };
    expect(combine(none, none, layer.month, layer.day)).toBeNull();
  });
  it("同盤不按角色分層，異盤不互用補註，原始證據不進成書", () => {
    const source = {
      subjectId: a.subjectId!,
      pillars: a.pillars,
      luck: a.luck,
      months: one.months.map(m => ({ ...m, unknown: "test-private" })),
    };
    const withNotes = buildEngine({ ...a, editorial: source });
    expect(JSON.stringify(withNotes)).not.toMatch(
      /test-private|subjectId|conditionStatus|external|vector|audit/
    );
    expect(withNotes).toEqual(one);
    expect(() =>
      buildEngine({ ...a, subjectId: b.subjectId, editorial: source })
    ).toThrow();
    expect(() =>
      buildEngine({ ...a, pillars: b.pillars, editorial: source })
    ).toThrow();
    expect(() =>
      buildEngine({
        ...a,
        editorial: { ...source, months: source.months.slice(1) },
      })
    ).toThrow();
    const other = buildEngine({ ...b, locale: "zh-Hans" });
    expect(verifyPeriod(b.startMonth, other.months)).toHaveLength(73);
    expect(other.analysis.chapters).toHaveLength(10);
    expect(other.analysis.careerLines).toHaveLength(3);
    expect(other.analysis.cards).not.toEqual(withNotes.analysis.cards);
    expect(other.months.flatMap(m => m.days)).not.toEqual(
      withNotes.months.flatMap(m => m.days)
    );
  });
});
describe("三關、承載與十章細讀", () => {
  it("藏干不全是真根，辰丑對土列為末等根", () => {
    expect(bookRoot("丙", "寅")).toBeNull();
    expect(bookRoot("辛", "巳")).toBeNull();
    expect(bookRoot("壬", "申")).toBeNull();
    for (const z of ["戊", "己"] as const)
      for (const x of ["辰", "丑"] as const)
        expect(bookRoot(z, x)).toBeTruthy();
  });
  it("各年有三格依據，缺據不得插補，補註須綁定每個年月", () => {
    const rows = one.analysis.capacity.rows;
    expect(rows.length).toBeGreaterThanOrEqual(one.years.length);
    for (const r of rows) {
      expect(r.reasons).toHaveLength(3);
      expect(r.marks).toHaveLength(3);
      expect(r.reasons.every(t => t.trim())).toBe(true);
      if (r.total !== null)
        expect(r.total).toBe(r.marks.reduce<number>((a, m) => a + (m ?? 0), 0));
    }
    const source = {
      subjectId: a.subjectId!,
      pillars: a.pillars,
      luck: a.luck,
      months: one.months,
      capacity: rows.map(r => ({ ...r, untrusted: "discard-me", total: 3 })),
    };
    expect(buildEngine({ ...a, editorial: source })).toEqual(one);
    expect(() =>
      buildEngine({
        ...a,
        editorial: { ...source, capacity: rows.slice().reverse() },
      })
    ).toThrow();
    expect(() =>
      buildEngine({ ...a, editorial: { ...source, capacity: rows.slice(1) } })
    ).toThrow();
  });
  it("每章四個細讀位置，依各自的盤、日期和藏干說明", () => {
    const two = buildEngine({ ...b, locale: "zh-Hans" });
    const tr = denote(one),
      sc = denote(two);
    for (const r of [tr, sc]) {
      expect(new Set(r.map(x => x.body)).size).toBe(40);
      for (const c of one.analysis.chapters)
        expect(r.filter(x => x.id === c.id)).toHaveLength(4);
      expect(JSON.stringify(r)).not.toMatch(
        /undefined|NaN|subjectId|editorial|conditionStatus/
      );
    }
    expect(tr[0].body).toContain(one.analysis.cards[0].pillar);
    expect(sc[0].body).toContain(two.analysis.cards[0].pillar);
    expect(sc[1].body).not.toEqual(tr[1].body);
    expect(sc[2].body).toContain("时");
    expect(sc[3].body).toContain("时支");
  });
});

describe("精簡版分開處理逐月、逐年和審校範圍", () => {
  const short = buildEngine(a, "basic");
  const notes = {
    subjectId: a.subjectId!,
    pillars: a.pillars,
    luck: a.luck,
    months: one.months,
    years: one.years,
    capacity: one.analysis.capacity.rows,
  };
  it("兩年逐月含流日，按當年干支連排五年，保留舊版原分與交運", () => {
    expect(one.scope).toBe("extended");
    expect(short.scope).toBe("basic");
    expect(verifyPeriod(a.startMonth, short.months, 24)).toHaveLength(24);
    expect(short.months).toEqual(one.months.slice(0, 24));
    expect(short.years).toEqual(one.years.slice(0, 5));
    expect(short.annualPeriods).toEqual(one.annualPeriods.slice(0, 5));
    expect(short.annualPeriods.at(-1)?.endExclusive).toBe("2031-02-04");
    expect(
      short.analysis.capacity.rows.every(r => r.year <= 2030)
    ).toBeTruthy();
    const aud = auditEngine(a, "basic");
    expect(aud.days.length).toBe(730);
    expect(aud.days.map(d => [d.date, d.score])).toEqual(
      short.months.flatMap(m => m.days.map(d => [d.date, d.score]))
    );
    expect(aud.annualPeriods).toEqual(short.annualPeriods);
    expect(JSON.stringify(denote(short))).not.toMatch(/203[123]|undefined|NaN/);
    expect(() => buildEngine(a, "bad" as never)).toThrow();
  });
  it("首月在立春前歸前一年，逐年保留第 24 月之後的交運段，不越權補日數", () => {
    const input = {
      ...b,
      startMonth: "2027-01",
      luck: [{ start: "2024-05-17", pillar: "甲子" }],
    };
    const out = buildEngine(input, "basic");
    expect(out.years.map(y => y.year)).toEqual([2026, 2027, 2028, 2029, 2030]);
    expect(out.months.at(-1)?.id).toBe("2028-12");
    expect(out.annualPeriods[3].phases.map(p => [p.start, p.active])).toEqual([
      ["2029-02-03", "甲"],
      ["2029-05-17", "子"],
    ]);
    const covered = {
      ...input,
      luck: [{ start: "2021-02-04", pillar: "甲子" }],
    };
    expect(buildEngine(covered, "basic").years.length).toBe(5);
    expect(() => buildEngine(covered, "extended")).toThrow();
    expect(() =>
      buildEngine(
        { ...input, luck: [{ start: "2021-02-03", pillar: "甲子" }] },
        "basic"
      )
    ).toThrow();
  });
  it("長版補註先完整核對命主與尾段，短版來源不得混入期外敘述", () => {
    expect(buildEngine({ ...a, editorial: notes }, "basic")).toEqual(short);
    for (const field of ["months", "years", "capacity"] as const) {
      const bad = structuredClone(notes);
      bad[field].reverse();
      bad[field].pop();
      bad[field].reverse();
      expect(() => buildEngine({ ...a, editorial: bad }, "basic")).toThrow();
    }
    const bad = structuredClone(notes);
    bad.months[72].action = " ";
    expect(() => buildEngine({ ...a, editorial: bad }, "basic")).toThrow();
    const brief = {
      ...notes,
      months: structuredClone(short.months),
      years: short.years,
      capacity: structuredClone(short.analysis.capacity.rows),
    };
    brief.capacity[0].arrival = "2032 年外部補註";
    expect(buildEngine({ ...a, editorial: brief }, "basic")).toEqual(short);
    brief.months[0].action = "2032 年外部補註";
    expect(() => buildEngine({ ...a, editorial: brief }, "basic")).toThrow();
    expect(() =>
      buildEngine({ ...a, subjectId: b.subjectId, editorial: notes }, "basic")
    ).toThrow();
  });
});

it("排版底稿的體庫與收益減半保留繁體，原盤路線無簡體殘字", () => {
  const opened = natalOf(["庚午", "癸未", "己丑", "戊辰"]).details;
  const reduced = natalOf(["戊辰", "乙卯", "己卯", "丁卯"]).details;
  expect(opened.routes.find(r => r.way === "開庫")?.path).toBe(
    "日支丑（體庫）開庫月支未（木庫，官庫）"
  );
  expect(reduced.routes.find(r => r.way === "穿")?.result).toBe("收益減半");
  for (const { cards, routes, sources } of [opened, reduced]) {
    expect(JSON.stringify({ cards, routes, sources })).not.toMatch(
      /[时财伤杀开库体减禄虚气]/
    );
  }
});
