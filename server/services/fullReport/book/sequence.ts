import type { Report } from "../report";
import type { Reading } from "../dossier";

// 一處決定日程的增頁與分組，排印、核發和按頁問答共用。
export function agendaGroups(m: Reading) {
  const rows = m.appointments ?? [];
  if (rows.length <= 3) return [];
  const count = Math.ceil(rows.length / 16);
  return Array.from({ length: count }, (_, i) => ({
    id: "agenda-" + m.id + "-" + i,
    rows: rows.slice(
      Math.floor((i * rows.length) / count),
      Math.floor(((i + 1) * rows.length) / count)
    ),
  }));
}
export function bookSequence(
  d: Report & { legacyPages?: boolean; printedBirthPage?: boolean }
) {
  if (d.scope !== "basic" || d.months.length !== 24)
    throw Error("精簡命書範圍不符");
  return [
    "cover",
    "index",
    "natal",
    ...(d.legacyPages ? [] : ["pattern"]),
    "working-map",
    "guard-map",
    "workings",
    "strength",
    "themes",
    "annual",
    "annual-actions",
    "months",
    ...d.months.map(m => "m-" + m.id),
    "medical",
    "alerts",
    ...(!d.legacyPages &&
    d.printedBirthPage !== false &&
    d.years[0]?.birthReading?.grid
      ? ["birth-grid"]
      : []),
    ...d.months.flatMap(m => agendaGroups(m).map(group => group.id)),
  ];
}
export function checkOrder(d: Report, order: readonly string[]) {
  const expected = bookSequence(d);
  return (
    order.length === expected.length &&
    expected.every((id, i) => id === order[i])
  );
}
