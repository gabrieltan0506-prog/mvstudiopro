import { basisInRange, datePhaseHits } from "./phaseBasis";
import { birthReader, type BirthInput } from "./birthReading";
import { dailyRating } from "./dailyRating";
import { ENGINE_VERSION } from "../../../../shared/bazi";
import { toSimplifiedChinese } from "../../simplifiedChinese";
import { TIME_ZONE } from "../period";
import {
  annualPeriodsOf,
  buildCalendar,
  type EngineScope,
  type CalendarInput,
  type CalendarMonth,
  type LuckStep,
} from "./calendar";
import { dayAdvice, dayPlans, type DayTrace } from "./dayAdvice";
import { capacityOf, type CapacityRow } from "./capacity";
import { natalOf } from "./structure";
import { chaptersOf, careerLinesOf, type CareerLine } from "./chapters";
import { combine, observe, scoreWeights, type Observation } from "./indicators";
import { marker } from "./markers";
import { monthReading, yearReading, type MonthlyText } from "./reading";

type YearReview = Omit<ReturnType<typeof yearReading>, "basis">;
export type EngineInput = CalendarInput & {
  pillars: readonly string[];
  subjectId?: string;
  birthPan?: BirthInput;
  editorial?: {
    // 仅供核对过命主、四柱、大运和逐月内容的编者稿。
    audience?: "student";
    capacity?: readonly CapacityRow[];
    subjectId: string;
    pillars: readonly string[];
    luck: readonly LuckStep[];
    months: readonly MonthlyText[];
    chapters?: Readonly<Record<string, string>>;
    years?: readonly YearReview[];
    careerLines?: readonly CareerLine[];
  };
};
export type { EngineScope } from "./calendar";
export type { Marker, Level } from "./indicators";
export type { MonthlyText } from "./reading";

function requireMatch(input: EngineInput, months: CalendarMonth[]) {
  const src = input.editorial;
  if (src === undefined) return;
  if (
    !input.subjectId?.trim() ||
    src.subjectId !== input.subjectId ||
    src.pillars.length !== 4 ||
    !src.pillars.every((p, i) => input.pillars[i] === p) ||
    src.luck.length !== input.luck.length ||
    !src.luck.every(
      (s, i) =>
        s.start === input.luck[i].start && s.pillar === input.luck[i].pillar
    ) ||
    src.months.length !== months.length
  )
    throw new Error("補註與命主或服務期間不符");
  for (const [i, m] of Array.from(months.entries())) {
    const r = src.months[i];
    if (
      !r ||
      r.id !== m.id ||
      r.pillar !== m.pillar ||
      ![r.money, r.work].every(v => v && [-1, 0, 1].includes(v.level)) ||
      ![
        r.money.label,
        r.work.label,
        r.tag,
        r.action,
        r.tendency,
        r.remedy,
      ].every(t => typeof t === "string" && t.trim())
    )
      throw new Error("補註內容不完整或月界不符");
  }
}

function build(
  input: EngineInput,
  review: boolean,
  scope: EngineScope,
  actionsOnly = false,
  issueDay?: string
) {
  if (scope !== "basic" && scope !== "extended") throw Error("不明命書範圍");
  const basic = scope === "basic";
  const longNotes = basic && input.editorial?.months.length === 73;
  const calendar = buildCalendar(input, longNotes ? "extended" : scope);
  // 既有长版补注先校验所有权、月份和运表，不能先截短再检查。
  const visible = basic ? calendar.slice(0, 24) : calendar;
  requireMatch(input, longNotes ? calendar : visible);
  const allPeriods = annualPeriodsOf(calendar);
  const annualPeriods = basic ? allPeriods.slice(0, 5) : allPeriods;
  const first = annualPeriods[0].year,
    last = annualPeriods.at(-1)!.year;
  const inScope = (s: string) =>
    !basic ||
    Array.from(
      s.matchAll(/(?<!\d)(?:19|20|21)\d{2}(?:-\d{2}-\d{2})?(?!\d)/g)
    ).every(([v]) =>
      v.length === 4
        ? Number(v) >= first && Number(v) <= last
        : v >= annualPeriods[0].start && v < annualPeriods.at(-1)!.endExclusive
    );
  const kept = (s: string) =>
    !basic
      ? s
      : s
          .split(new RegExp("(?<=[。！？])", "u"))
          .filter(inScope)
          .join("")
          .trim();
  const limited = calendar.filter(m => m.year <= last);
  const chart = natalOf(input.pillars);
  // 运年两层按本段取工作项，只约束合参，不更改年度总分。
  const workPressureStarts = new Set<string>();
  const years = new Map(
    annualPeriods.map(period => {
      const pillar = calendar.find(m => m.year === period.year)!.yearPillar;
      const annualBase = observe(chart, "annual", pillar);
      const observations = new Map<string, Observation>();
      for (const p of period.phases) {
        const luck = observe(
          chart,
          "luck",
          p.luck,
          [annualBase.external],
          p.active
        );
        const annual = observe(chart, "annual", pillar, [luck.external]);
        if (marker("work", [luck, annual]).level === -1)
          workPressureStarts.add(p.start);
        observations.set(p.active + "-luck", luck);
        observations.set(p.active + "-year", annual);
      }
      return [period.year, { pillar, observations, annualBase }] as const;
    })
  );
  // 年度判断和承载三关从交接当天起剔除旧运。完整节月仍供逐日计分和校验。
  const opening = visible[0];
  const cutoff =
    actionsOnly &&
    !input.editorial &&
    issueDay &&
    opening.phases.length > 1 &&
    opening.phases[1].start <= issueDay &&
    issueDay < opening.endExclusive
      ? issueDay
      : undefined;
  const capacity = capacityOf(
    chart,
    cutoff
      ? [
          {
            ...opening,
            phases: opening.phases.filter(p => p.endExclusive > cutoff),
          },
          ...calendar.slice(1),
        ]
      : calendar,
    input.editorial?.capacity
  );
  if (basic) {
    const applicable = capacity.rows.filter(r => r.year <= last);
    const base =
      input.editorial?.capacity || longNotes
        ? capacityOf(chart, limited)
        : capacity;
    capacity.risks = base.risks;
    capacity.rows = applicable.map((r, i) => {
      if (!base.rows[i] || r.key !== base.rows[i].key)
        throw Error("三關年表未對齊");
      const raw = base.rows[i];
      const arrival = inScope(r.arrival)
        ? r.arrival
        : r.arrival.split(new RegExp("[，。]", "u")).filter(inScope).join("，");
      const conclusion = kept(r.conclusion);
      const reasons = r.reasons.map(kept);
      // 若缺一项核对理由，整行恢复同一套推演，避免私注数值搭配另一组理由。
      if (!arrival || !conclusion || reasons.some(v => !v)) return raw;
      return { ...r, arrival, conclusion, reasons };
    });
  }
  const chapters = chaptersOf(chart);
  const extra = input.editorial?.chapters;
  if (extra) {
    if (Object.keys(extra).length !== chapters.length)
      throw Error("章節補註不完整");
    for (const c of chapters) {
      if (typeof extra[c.id] !== "string" || !extra[c.id].trim())
        throw Error("缺少章節補註");
      c.body = kept(extra[c.id]) || c.body;
    }
  }
  const careerLines = careerLinesOf(chart, input.editorial?.careerLines);
  if (!inScope(JSON.stringify(careerLines)))
    throw Error("事業三線補註超出所選期間");
  const readings = Array.from(years).map(([y, { pillar, observations }]) =>
    yearReading(
      y,
      pillar,
      chart,
      y === first && cutoff
        ? annualPeriods[0].phases
            .filter(p => p.endExclusive > cutoff)
            .flatMap(p => [
              observations.get(p.active + "-luck")!,
              observations.get(p.active + "-year")!,
            ])
        : Array.from(observations.values()),
      actionsOnly,
      input.editorial?.audience === "student"
    )
  );
  const scopeHits = actionsOnly && !input.editorial;
  if (scopeHits) {
    for (let i = 0; i < annualPeriods.length; i++) {
      const period = annualPeriods[i];
      if (period.phases.length < 2 || (i === 0 && cutoff)) continue;
      const { observations } = years.get(period.year)!;
      readings[i].basis = datePhaseHits(
        readings[i].basis,
        period.phases.map(phase => ({
          phase,
          sources: [observations.get(phase.active + "-year")!],
        }))
      );
    }
  }
  const notes = input.editorial?.years;
  if (notes) {
    if (notes.length !== allPeriods.length) throw Error("流年補註不完整");
    for (const [i, period] of Array.from(allPeriods.entries())) {
      const r = notes[i],
        y = readings[i];
      if (
        !r ||
        period.year !== r.year ||
        calendar.find(m => m.year === period.year)?.yearPillar !== r.pillar
      )
        throw Error("流年補註與命盤不符");
      for (const key of [
        "roots",
        "seal",
        "wealth",
        "officer",
        "summary",
        "remedy",
      ] as const) {
        if (typeof r[key] !== "string" || !r[key].trim())
          throw Error("流年補註有缺漏");
        if (y) y[key] = kept(r[key]) || y[key];
      }
      for (const key of ["money", "work", "home", "capacity"] as const) {
        const m = r[key];
        if (
          !m ||
          ![-1, 0, 1].includes(m.level) ||
          typeof m.label !== "string" ||
          !m.label.trim() ||
          (y && !inScope(m.label))
        )
          throw Error("流年圖示無效");
        if (y) y[key] = { label: m.label, level: m.level };
      }
    }
  }
  const daily = new Map<string, Observation>();
  for (const { pillar } of visible.flatMap(m => m.days).slice(0, 60)) {
    daily.set(pillar, observe(chart, "daily", pillar));
  }
  const cycle = Array.from(daily.values(), d => d.balance);
  const audit: DayTrace[] = [];
  const advice: ReturnType<typeof dayAdvice> = [];
  const compareBirth = birthReader(
    input,
    annualPeriods[0].phases[0],
    workPressureStarts
  );
  const months = visible.map((m, index) => {
    const { observations, annualBase } = years.get(m.year)!;
    const layers = m.phases.map(p => {
      const luck = observations.get(p.active + "-luck")!,
        annual = observations.get(p.active + "-year")!;
      const monthly = observe(
        chart,
        "monthFlow",
        m.pillar,
        [annualBase.external],
        undefined,
        luck.external
      );
      return { p, luck, annual, monthly };
    });
    let detail = monthReading(
      m,
      chart,
      layers,
      input.editorial?.months[index],
      actionsOnly,
      input.editorial?.audience === "student"
    );
    if (
      input.editorial &&
      ![
        detail.tag,
        detail.tendency,
        detail.action,
        detail.remedy,
        detail.money.label,
        detail.work.label,
      ].every(inScope)
    )
      throw Error("流月補註超出所選期間");
    for (const l of layers.slice(1)) {
      const before = layers[0].monthly.hits.map(h => h.text);
      for (const h of l.monthly.hits)
        if (!before.includes(h.text))
          detail.basis.push(scopeHits ? h.text : l.p.start + " 起" + h.text);
    }
    const traces: DayTrace[] = [];
    const days = m.days.map(d => {
      const segment = layers.find(
        l => l.p.start <= d.date && d.date < l.p.endExclusive
      );
      if (!segment) throw new Error("流日缺運段");
      const { luck, annual, monthly } = segment;
      let day = daily.get(d.pillar);
      if (!day) {
        day = observe(chart, "daily", d.pillar);
        daily.set(d.pillar, day);
      }
      const score = combine(luck, annual, monthly, day);
      traces.push({
        date: d.date,
        score,
        layers: { luck, annual, month: monthly, day },
      });
      return { ...d, score };
    });
    const chosen = dayAdvice(chart, traces, new Set(), detail);
    if (review) {
      audit.push(...traces);
      advice.push(...chosen);
    }
    const attention = chosen.map(c => c.entry);
    // 缺据日不参与同分选题，也不单靠六十日排名给星分。按日期还原，避免跨运后错位。
    const scored = traces.filter(t => t.score !== null);
    const plans = dayPlans(chart, scored, attention);
    let visibleLayers = layers;
    // 日程仍用完整节月。交接当天保留两段提示，之后开书只按剩余段写情境。
    // 本人审定的月稿不重写，也不把生时奇门提示带回逐日选题。
    if (index === 0 && cutoff && m.phases[1].start < cutoff) {
      visibleLayers = layers.filter(l => l.p.endExclusive > cutoff);
      const visible = monthReading(
        { ...m, phases: visibleLayers.map(l => l.p) },
        chart,
        visibleLayers,
        undefined,
        true
      );
      // 追问的依据按原先次序保留，稍后由 visibleBasis 剔除已过运位，避免挤掉流年。
      detail = { ...visible, basis: detail.basis };
    }
    if (scopeHits && layers.length > 1) {
      detail.basis = datePhaseHits(
        detail.basis,
        layers.map(l => ({
          phase: l.p,
          sources: [l.annual, l.monthly],
        }))
      );
      if (index === 0 && cutoff)
        detail.basis = basisInRange(
          detail.basis,
          visibleLayers.at(-1)!.p,
          true
        );
    }
    // 日分与提醒确定后，才附上同一生时盘的月度岗位和收支核对。
    detail.basis.push(...(compareBirth?.month(m, layers) ?? []));
    const byDate = new Map(scored.map((t, i) => [t.date, plans[i]]));
    return {
      ...m,
      ...detail,
      // 食衣与本月建议用同一组运年，不从已裁掉的运段取补色。
      needsSupport: visibleLayers.some(
        ({ luck, annual }) =>
          luck.vector.capacity < 0 || annual.vector.capacity < 0
      ),
      days: days.map((d, i) => ({
        ...d,
        plan: byDate.get(d.date) ?? null,
        rating:
          d.score === null
            ? null
            : dailyRating(
                cycle,
                traces[i].layers,
                input.editorial?.audience === "student"
              ),
      })),
      attention,
    };
  });
  const output = {
    version: ENGINE_VERSION + "/full-report-5",
    timezone: TIME_ZONE,
    analysis: {
      ...chart.details,
      capacity,
      chapters,
      careerLines,
    },
    scope,
    annualPeriods,
    years: readings.map((y, i) => ({
      ...y,
      ...(compareBirth
        ? { birthReading: compareBirth(y, annualPeriods[i].phases) }
        : {}),
    })),
    months,
  };
  return { output, audit, advice };
}

// 僅供已完成歸屬檢查的服務端呼叫，書內資料從白名單重建。
export function buildEngine(
  input: EngineInput,
  scope: EngineScope = "extended"
) {
  const { output } = build(input, false, scope);
  if (input.locale === "zh-Hant") return output;
  return JSON.parse(
    JSON.stringify(output, (_, v) =>
      typeof v === "string" && /[\u3400-\u9fff]/.test(v)
        ? toSimplifiedChinese(v)
        : v
    )
  ) as typeof output;
}
// 閱讀版單獨選擇精簡文案。原始引擎的長短版同一月份仍須完全一致，供核對與追問。
export function buildReaderEngine(input: EngineInput, issueDay?: string) {
  return build({ ...input, locale: "zh-Hant" }, false, "basic", true, issueDay)
    .output;
}
export function auditEngine(
  input: EngineInput,
  scope: EngineScope = "extended"
) {
  const { output, audit, advice } = build(input, true, scope);
  return {
    scope,
    annualPeriods: output.annualPeriods,
    version: output.version,
    weights: { ...scoreWeights },
    days: audit,
    advice,
  };
}
export type EngineOutput = ReturnType<typeof buildEngine>;
