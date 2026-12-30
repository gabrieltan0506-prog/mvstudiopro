import { youthReport } from "./youth";
import { studyDays } from "./engine/studyDays";
import { menuProfile } from "./menuTaste";
import { denote } from "./engine/denote";
import { reportLanguage, type BookOrder } from "./language";
import {
  buildEngine,
  buildReaderEngine,
  type EngineInput,
  type EngineScope,
} from "./engine";
import {
  compileMonths,
  privateContext,
  type Person,
  type ReaderKey,
  type Libraries,
} from "./dossier";
import { TIME_ZONE } from "./period";
import { scoreWeights } from "./engine/indicators";

import type { WeeklyPlan } from "../../../shared/fullReportWeekly";
type Cycle = NonNullable<NonNullable<WeeklyPlan["kitchen"]>["cycles"]>[number];
type Match = Pick<Cycle, "main" | "partner" | "use"> & { basis?: string };
export type ReportInput = EngineInput &
  Person & {
    ageAtIssue?: number;
    // 仅新签发的未成年基本版写入，旧单不按当前年龄换版。
    youth?: "parent" | "student";
    // 仅供已核对四柱和大运的编者稿，按流年、当令字和流月指定取用。
    foodNotes?: Record<string, Match>;
  };
function elements(c: string) {
  const k = [
    "甲乙寅卯",
    "丙丁巳午",
    "戊己辰戌丑未",
    "庚辛申酉",
    "壬癸亥子",
  ].findIndex(pair => !!c && pair.includes(c));
  if (k < 0) throw Error("歲運五行資料缺漏");
  return k;
}
export function foodCycles(
  input: ReportInput,
  months: ReturnType<typeof compileMonths>,
  needsSupport: readonly boolean[],
  issueDay?: string
): Cycle[] {
  const dm = elements(input.pillars[2][0]);
  return months.slice(0, 24).flatMap((m, i) =>
    m.terms.map((term, j): Cycle => {
      const start = term.at.slice(0, 10),
        end = m.terms[j + 1]?.at.slice(0, 10) ?? m.endExclusive;
      // 只截出书所在的节气。换段当天仍提示前后搭配，次日起只用新段。
      // 早于出书的完整节气仍参与全册菜名去重。
      const current =
        i === 0 && issueDay && start <= issueDay && issueDay < end;
      const phases = m.phases.filter(
        p =>
          p.start < end &&
          start < p.endExclusive &&
          (!current || p.endExclusive >= issueDay)
      );
      function choose(p: (typeof phases)[number]): Match {
        const reviewed =
          input.editorial &&
          input.foodNotes?.[
            [m.yearPillar, p.luck, p.active, m.pillar].join("/")
          ];
        if (reviewed) return reviewed;
        // 童限不强选干或支。两字五行不同时，沿用流月主色、流年辅色。
        const [first, second] = Array.from(p.active, elements);
        const luck =
            second !== undefined && second !== first ? undefined : first,
          year = elements(m.yearPillar[0]),
          month = elements(m.pillar[1]);
        const support = (dm + 4) % 5;
        // 大运和流年同向才加强。沿用原局月表已经选出的印色，流月只配辅色。
        if (needsSupport[i])
          return {
            main: support,
            partner: luck === year ? dm : month,
            use: "補",
          };
        if (luck === year) {
          if (luck === dm)
            return { main: (dm + 1) % 5, partner: month, use: "洩" };
          if ((luck + 2) % 5 === dm)
            return { main: support, partner: dm, use: "補" };
          if ((dm + 2) % 5 === luck)
            return { main: dm, partner: support, use: "制" };
        }
        return {
          main: month,
          partner: luck === undefined || luck === month ? year : luck,
          use: "平",
        };
      }
      const initial = choose(phases[0]);
      const next = phases[1] && choose(phases[1]);
      return {
        term: term.plan.name,
        year: i < 12 ? 0 : 1,
        ...initial,
        ...(next &&
        (next.main !== initial.main || next.partner !== initial.partner)
          ? {
              change: {
                date: phases[1].start,
                main: next.main,
                partner: next.partner,
              },
            }
          : {}),
      };
    })
  );
}
export function kitchenProfile(input: ReportInput) {
  const tone = Math.floor(
    "甲乙丙丁戊己庚辛壬癸".indexOf(input.pillars[2][0]) / 2
  );
  const accent = ["寅卯", "巳午", "辰戌丑未", "申酉", "亥子"].findIndex(pair =>
    pair.includes(input.pillars[1][1])
  );
  if (tone < 0 || accent < 0) throw Error("请核对日干与月支");
  const age = input.ageAtIssue;
  if (age !== undefined && (!Number.isInteger(age) || age < 0 || age > 130))
    throw Error("请核对年龄");
  return { tone, accent, age, ...(input.youth ? { youth: input.youth } : {}) };
}
function compileReport(
  reader: ReaderKey,
  input: ReportInput,
  lib: Libraries,
  answers?: unknown,
  notes?: unknown,
  privateBookOwner?: string,
  scope: EngineScope = "basic",
  order?: BookOrder & { issueDay?: string; keepPrintedMenu?: boolean }
) {
  const ctx = privateContext(reader, input, answers, notes);
  // 在統一語言下核對書內索引與引用。僅在最後排版時按本人與指定委託轉字。
  if (scope !== "basic" && scope !== "extended") throw Error("命書範圍無效");
  const engine =
    scope === "basic"
      ? buildReaderEngine(input, order?.issueDay)
      : buildEngine({ ...input, locale: "zh-Hant" }, scope);
  if (engine.timezone !== TIME_ZONE) throw Error("時區不符");
  const readings = compileMonths(
    input,
    engine.months,
    ctx,
    lib,
    scope === "basic" ? 24 : 73
  );
  const months =
    input.editorial?.audience === "student"
      ? readings.map(studyDays)
      : readings;
  const required = [
    "natal",
    "workings",
    "capacity",
    "strength",
    "wealth",
    "career",
    "relationship",
    "family",
    "travel",
    "remedy",
  ];
  if (
    required.some(
      id =>
        !engine.analysis.chapters.some(
          c => c.id === id && c.title.trim() && c.body.trim() && c.basis.length
        )
    )
  )
    throw Error("原局分析有缺漏");
  const periods = engine.annualPeriods;
  const years = periods.map(t => t.year);
  if (scope === "basic" && years.length !== 5)
    throw Error("基礎版須含五個流年");
  if (
    !periods.length ||
    periods[0].start !== months[0].start ||
    periods.some((p, i) => {
      const parts = p.phases;
      return (
        p.year !== months[0].year + i ||
        !parts.length ||
        p.start !== parts[0].start ||
        p.endExclusive !== parts.at(-1)!.endExclusive ||
        (i > 0 && periods[i - 1].endExclusive !== p.start) ||
        parts.some(
          (v, j) =>
            v.start >= v.endExclusive ||
            (j > 0 && parts[j - 1].endExclusive !== v.start)
        )
      );
    })
  )
    throw Error("大運年段未銜接");
  if (
    months.some(
      m =>
        !periods.some(
          p =>
            p.year === m.year &&
            m.start >= p.start &&
            m.endExclusive <= p.endExclusive
        )
    )
  )
    throw Error("逐月詳析未落在流年範圍");
  if (
    years.length !== engine.years.length ||
    years.some(
      (year, i) =>
        year !== engine.years[i].year ||
        months.some(
          m => m.year === year && m.yearPillar !== engine.years[i].pillar
        )
    )
  )
    throw Error("運年與月份不一致");
  const languages = reportLanguage(input.subjectId, privateBookOwner, order);
  return {
    scope,
    annualPeriods: periods,
    version: {
      scope,
      engine: engine.version,
      seasons: lib.seasons.version,
      prevention: lib.prevention.version,
      book: 3,
    },
    timezone: engine.timezone,
    languages,
    locale: languages.book,
    weights: { ...scoreWeights },
    kitchen: {
      ...kitchenProfile(input),
      cycles: foodCycles(
        input,
        months,
        engine.months.map(m => m.needsSupport),
        scope === "basic" && !input.editorial && !order?.keepPrintedMenu
          ? order?.issueDay
          : undefined
      ),
    },
    menuStyle: ctx.preferences.menuStyle,
    taste: menuProfile(ctx.preferences.supplement),
    analysis: engine.analysis,
    explanations: denote(engine),
    years: engine.years,
    months,
    note: ctx.note,
    appointmentsKnown: ctx.preferences.appointments !== undefined,
    appointmentsOutside: ctx.preferences.appointments?.filter(
      a =>
        a.date < months[0].start ||
        a.date >= months[months.length - 1].endExclusive
    ).length,
    reference: lib,
  };
}
export type Report = ReturnType<typeof compileReport>;
export function createFullReport(
  ...args: Parameters<typeof compileReport>
): Report {
  return youthReport(compileReport(...args));
}
