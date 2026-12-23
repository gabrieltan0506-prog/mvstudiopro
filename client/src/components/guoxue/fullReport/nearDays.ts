import type { ReportReminder, ViewDay } from "@shared/fullReportView";

type CalendarData = {
  months: { days: ViewDay[] }[];
  reminders: ReportReminder[];
};

// 服务端提供北京民用日期。按日历日计数，不能把缺失的日期用第八天补齐。
export function nearDays(view: CalendarData, today: string) {
  const start = Date.parse(today + "T00:00:00Z");
  if (!Number.isFinite(start)) return [];
  const stop = new Date(start + 7 * 86400000).toISOString().slice(0, 10);
  const days = view.months.flatMap(m =>
    m.days.filter(d => d.date >= today && d.date < stop)
  );
  if (days[0]?.date !== today) return [];
  return days.map(day => ({
    ...day,
    reminders: view.reminders.filter(
      r =>
        r.kind !== "conditional" &&
        r.start <= day.date &&
        day.date < r.endExclusive
    ),
  }));
}
