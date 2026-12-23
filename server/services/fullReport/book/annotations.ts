import { businessLines } from "../engine/lines";
import { z } from "zod";
import type { Report } from "../report";
import type { Person } from "../dossier";

const value = z.string().trim().min(1);
const envelope = { subjectId: value, pillars: z.array(value).length(4) };
const business = z.strictObject({
  ...envelope,
  followUp: z
    .array(z.strictObject({ date: z.iso.date(), title: value, text: value }))
    .min(1)
    .optional(),
  lines: z.array(
    z.strictObject({
      id: value,
      pillar: value,
      role: value,
      delivery: value,
      receipt: value,
    })
  ),
});
const room = z.strictObject({ name: value, west: value, note: value });
const interval = z.strictObject({
  place: value,
  item: value,
  ranges: z
    .array(z.strictObject({ start: z.iso.date(), stop: z.iso.date() }))
    .min(1),
});
const almanac = z.strictObject({
  ...envelope,
  rooms: z.array(room).length(3),
  spans: z.array(interval).min(1),
  arrangement: z.array(value),
  ledger: z.array(value),
  notice: z.array(value),
  changes: z
    .array(z.strictObject({ date: z.iso.date(), area: value, action: value }))
    .min(1),
});
const depth = z.strictObject({
  ...envelope,
  entries: z.array(
    z.strictObject({
      id: value,
      title: value,
      body: value,
      sourcePage: z.int().positive(),
    })
  ),
});
export type Expansion = { id: string; title: string; body: string };
export type Extras = {
  followUp?: z.infer<typeof business>["followUp"];
  lines: z.infer<typeof business>["lines"];
  changes: z.infer<typeof almanac>["changes"];
  notice: string[];
  entries: Expansion[];
  custom?: Pick<
    z.infer<typeof almanac>,
    "rooms" | "spans" | "arrangement" | "ledger"
  >;
};
export function annotations(
  input: Person,
  d: Report,
  derived: Expansion[],
  local?: { business: unknown; almanac: unknown; depth: unknown }
): Extras {
  if (d.analysis.cards.map(c => c.pillar).join("/") !== input.pillars.join("/"))
    throw Error("命盤與附註不符");
  const b = local && business.parse(local.business);
  const c = local && almanac.parse(local.almanac);
  const v = local && depth.parse(local.depth);
  for (const raw of [b, c, v]) {
    if (
      raw &&
      (raw.subjectId !== input.subjectId ||
        raw.pillars.join("/") !== input.pillars.join("/"))
    )
      throw Error("命主與附註不符");
  }
  if (
    b &&
    (b.lines.length !== d.months.length ||
      d.months.some(
        (m, i) => m.id !== b.lines[i].id || m.pillar !== b.lines[i].pillar
      ))
  )
    throw Error("三線月表錯位");
  const entries = v
    ? v.entries.map(({ id, title, body }) => ({ id, title, body }))
    : derived;
  const ids = d.analysis.chapters.map(q => q.id);
  if (
    ids.some(id => entries.filter(row => row.id === id).length < 3) ||
    entries.some(e => !ids.includes(e.id))
  )
    throw Error("深化章節不全");
  const changes =
    c?.changes ??
    d.months
      .filter((m, i) => !i || m.remedy !== d.months[i - 1].remedy)
      .map(m => ({ date: m.start, area: m.pillar, action: m.remedy }));
  if (changes.some((item, i) => i > 0 && item.date < changes[i - 1].date))
    throw Error("調整順序不符");
  const notice = c?.notice ?? [
    "下表記載傳統取象及當月的實際安排。遇有連續相同的做法，從第一次列出的日期讀起，直到下一次變更。",
    "沒有確認方位或物件時，先採用能實際執行的安排，毋須按日分增加佩戴或擺放。",
  ];
  const lines = b?.lines ?? businessLines(d);
  if (c) {
    for (const item of c.spans) {
      for (const [i, r] of Array.from(item.ranges.entries())) {
        if (
          r.start >= r.stop ||
          (i && r.start < item.ranges[i - 1].stop) ||
          ![r.start, r.stop].every(t =>
            changes.some(change => change.date === t)
          )
        )
          throw Error("佩戴或撤換日期缺漏");
      }
    }
  }
  const followUp = b?.followUp;
  if (
    followUp?.some(
      (x, i) =>
        x.date < d.months.at(-1)!.endExclusive ||
        (i > 0 && x.date <= followUp[i - 1].date)
    )
  )
    throw Error("期後時間錯位");
  return {
    followUp,
    entries,
    lines,
    changes,
    notice,
    custom: c
      ? {
          rooms: c.rooms,
          spans: c.spans,
          arrangement: c.arrangement,
          ledger: c.ledger,
        }
      : undefined,
  };
}
