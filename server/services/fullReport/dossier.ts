import { z } from "zod";
import { interfaceText } from "./language";
import {
  preferences,
  scheduleNote,
  eventsFor,
  planFor,
  appointmentsFor,
  themes,
} from "./plans";
import { verifySeasons } from "./seasons/verify";
import { verifyPrevention } from "./prevention/verify";
import { verifyPeriod } from "./period";

const text = z.string().trim().min(1);
const subject = z.string().trim().min(1).max(128);
const windowSchema = z.strictObject({
  id: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  theme: z.enum(themes),
  basis: text,
  trigger: text,
  prepare: text,
  act: text,
  review: text,
  sourcePage: z.int().positive(),
});
const notes = z.strictObject({
  subjectId: subject,
  pillars: z.array(text).length(4),
  windows: z.array(windowSchema),
});
export type ReaderKey = { subjectId: string; role: "admin" | "user" };
export type Person = {
  subjectId: string;
  pillars: readonly string[];
  startMonth: string;
  locale?: "zh-Hant" | "zh-Hans";
};
const selection = z.strictObject({ subjectId: subject, values: preferences });

// 讀者身分由呼叫端提供，報告不接受由受眾決定的章節。審稿附註須同一人、同一盤。
export function privateContext(
  reader: ReaderKey,
  person: Person,
  answers?: unknown,
  annotations?: unknown
) {
  const owner = subject.parse(person.subjectId);
  if (
    owner !== person.subjectId ||
    reader.subjectId !== owner ||
    !["user", "admin"].includes(reader.role)
  )
    throw Error("找不到這份命書");
  const input = answers === undefined ? undefined : selection.parse(answers);
  const supplied =
    annotations === undefined ? undefined : notes.parse(annotations);
  if (
    (input && input.subjectId !== owner) ||
    (supplied &&
      (supplied.subjectId !== owner ||
        supplied.pillars.join("/") !== person.pillars.join("/")))
  )
    throw Error("資料歸屬不相符");
  const calendar = supplied?.windows ?? [];
  if (new Set(calendar.map(e => e.id + "/" + e.theme)).size !== calendar.length)
    throw Error("同月情境重覆");
  const a = input?.values ?? {};
  const appointmentIds = a.appointments?.map(v => v.date + "|" + v.kind) ?? [];
  if (new Set(appointmentIds).size !== appointmentIds.length)
    throw Error("健康日程重覆");
  return { calendar, preferences: a, note: scheduleNote(a.supplement) };
}
export function checkLibraries(seasons: unknown, prevention: unknown) {
  const s = verifySeasons(seasons);
  return { seasons: s, prevention: verifyPrevention(prevention, s) };
}
export type Libraries = ReturnType<typeof checkLibraries>;

type Marker = { label: string; level: number };
type CalendarMonth = Parameters<typeof verifyPeriod>[1][number];
type Month = Omit<CalendarMonth, "phases" | "days"> & {
  days: (CalendarMonth["days"][number] & {
    rating: ReturnType<
      typeof import("./engine/dailyRating").dailyRating
    > | null;
    plan:
      | ReturnType<typeof import("./engine/dayAdvice").dayPlans>[number]
      | null;
  })[];
  attention: import("./engine/dayAdvice").Attention[];
  tag: string;
  tendency: string;
  action: string;
  remedy: string;
  basis: readonly string[];
  topics: readonly string[];
  money: Marker;
  work: Marker;
  phases: (CalendarMonth["phases"][number] & {
    luck: string;
    active: string;
    early: boolean;
  })[];
};
function chartPoint(m: Marker) {
  if (![-1, 0, 1].includes(m.level)) throw Error("圖表缺少方向");
  return { label: text.parse(m.label), level: m.level };
}
export function compileMonths(
  person: Person,
  months: Month[],
  ctx: ReturnType<typeof privateContext>,
  lib: Libraries,
  count: 24 | 73 = 73
) {
  const expected = verifyPeriod(person.startMonth, months, count);
  const terms = new Map(lib.seasons.terms.map(s => [s.longitude, s]));
  if (ctx.calendar.some(e => !expected.some(p => p.id === e.id)))
    throw Error("情境不在本次期間");
  const ans = ctx.preferences;
  return months.map((m, i) => {
    const p = expected[i];
    const readings = p.terms.map(t => {
      const data = terms.get(t.longitude);
      if (!data || data.nameCN !== t.name) throw Error(p.id + " 無節氣對照");
      return {
        at: t.at,
        longitude: t.longitude,
        plan: planFor(m, data, lib.prevention.topics, ans),
      };
    });
    const core = eventsFor(m);
    const details = ctx.calendar.filter(e => e.id === m.id);
    const events = [
      ...core
        .filter(e => !details.some(c => c.theme === e.theme))
        .map(({ theme, trigger, prepare, act, review }) => ({
          theme,
          trigger,
          prepare,
          act,
          review,
          basis: "",
        })),
      ...details.map(({ theme, trigger, prepare, act, review, basis }) => ({
        theme,
        trigger,
        prepare,
        act,
        review,
        basis,
      })),
    ];
    const phases = m.phases.map(
      ({ start, endExclusive, luck, active, early }) => ({
        start,
        endExclusive,
        luck,
        active,
        early,
      })
    );
    // 公開的日格只有日期和綜合分。分項、原始健康答案、所有者編號、註記頁碼都不進成書資料。
    return {
      id: p.id,
      start: p.start,
      endExclusive: p.endExclusive,
      year: p.year,
      pillar: p.pillar,
      yearPillar: p.yearPillar,
      phases,
      tag: text.parse(m.tag),
      tendency: text.parse(m.tendency),
      action: text.parse(m.action),
      remedy: text.parse(m.remedy),
      basis: z.array(text).min(1).parse(m.basis),
      money: chartPoint(m.money),
      work: chartPoint(m.work),
      events,
      terms: readings,
      attention: z
        .array(
          z
            .object({
              start: text,
              end: text,
              topic: text,
              condition: text,
              action: text,
            })
            .refine(
              a =>
                m.days.some(day => day.date === a.start) &&
                m.days.some(day => day.date === a.end) &&
                a.start <= a.end,
              "重點日超出節月"
            )
        )
        .max(3)
        .refine(
          entries =>
            new Set(entries.map(a => a.start)).size === entries.length &&
            new Set(entries.map(a => a.topic)).size === entries.length,
          "同日或同主題重覆"
        )
        .parse(m.attention),
      appointments: appointmentsFor(m, ans),
      days: m.days.map(({ date, rating, plan }) => {
        // 缺总分已由 verifyPeriod 单独处理。已计分日缺明细不允许回退为旧单。
        if (!rating || !plan) throw Error(date + " 缺少日程或星級");
        return { date, ...rating, plan };
      }),
    };
  });
}
export type Reading = ReturnType<typeof compileMonths>[number];
export function language(locale?: Person["locale"]) {
  return locale === "zh-Hant" ? (s: string) => s : interfaceText;
}
