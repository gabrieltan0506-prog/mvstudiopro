import { bookLimits, type BookLimits } from "./limits";
import type { Report } from "../report";
import { lastDay, swatch, practicalCheck } from "./month";
import { escapeText as e, link, prose, type Page } from "./page";
import { seasonKitchen } from "./seasonKitchen";
type Month = Report["months"][number];
import { basicScoreBands as bands } from "../../../../shared/fullReportView";
const day = 86400000;
const short = (d: string) => d.slice(5, 10).replace("-", "/");
const weekday = Array.from("一二三四五六日")
  .map(c => "<span>" + c + "</span>")
  .join("");
const key = bands
  .map(
    (min, i) =>
      '<span style="' +
      swatch(i) +
      '">' +
      min +
      "–" +
      ((bands[i + 1] ?? 101) - 1) +
      "</span>"
  )
  .join("");
export function displayedEvents(m: Month) {
  const notes = m.events.filter(v => v.basis);
  return notes.length || !m.tendency.startsWith("若")
    ? notes
    : m.events
        .filter(v => ["家庭", "感情", "出行"].includes(v.theme))
        .slice(0, 1);
}
function context(m: Month, reviewed?: string) {
  const events = displayedEvents(m);
  const trigger = events.length
    ? events
        .map(
          t =>
            t.theme +
            "　" +
            (t.basis ? t.trigger : "若" + t.trigger.replace(/^若/, "")) +
            "，" +
            t.act
        )
        .join(" ")
    : practicalCheck(m).copy;
  return [
    ["情境", m.tendency],
    [
      "觸發",
      reviewed && events.length
        ? reviewed + " " + trigger
        : (reviewed ?? trigger),
    ],
    ["做法", m.action],
    ["化解", m.remedy],
  ]
    .map(
      ([k, v]) =>
        '<div class="br-row" style="grid-template-columns:15mm 1fr"><div>' +
        k +
        "</div><div>" +
        prose(/[。！？]$/.test(v) ? v : v + "。") +
        "</div></div>"
    )
    .join("");
}
// 导航始终取实际节月顺序，立春前的公历一月仍指向上一流年。
function monthBand(m: Month, months: Month[], index: number) {
  const prev = months[index - 1],
    next = months[index + 1];
  const phases = m.phases
    .map(
      (p, i) =>
        (i ? short(p.start) + " 起 " : "") +
        (!i || p.luck !== m.phases[i - 1].luck ? p.luck + " " : "") +
        (p.early ? "提前看" : "看") +
        p.active
    )
    .join("、");
  return (
    '<div class="bc-period">' +
    "<span>大運　" +
    e(phases) +
    "</span>" +
    link("year-" + m.year, "流年　" + m.year + " " + m.yearPillar) +
    "<span>工作　" +
    e(m.work.label) +
    "</span><span>收支　" +
    e(m.money.label) +
    "</span></div>" +
    '<div class="bc-range"><b>' +
    m.start +
    "　至　" +
    lastDay(m.endExclusive) +
    "</b><span>" +
    m.terms
      .map(t => link("term-" + m.id + "-" + t.longitude, t.plan.name))
      .join("　") +
    "</span><span>" +
    (prev ? link("m-" + prev.id, "上月") : "") +
    link("months", String(index + 1).padStart(2, "0") + " / 24") +
    (next ? link("m-" + next.id, "下月") : "") +
    "</span></div>"
  );
}
function panel(m: Month) {
  const start = Date.parse(m.start),
    shift = (new Date(start).getUTCDay() + 6) % 7;
  if (
    !/^\d{4}-\d{2}$/.test(m.id) ||
    m.id !== m.start.slice(0, 7) ||
    m.days.length < 29 ||
    m.days.length > 32 ||
    start + day * m.days.length !== Date.parse(m.endExclusive)
  )
    throw Error("節月日期範圍錯誤");
  const cells = m.days
    .map(({ date, score }, i) => {
      if (
        date !== new Date(start + day * i).toISOString().slice(0, 10) ||
        !Number.isInteger(score) ||
        score < 0 ||
        score > 100
      )
        throw Error("日格日期或總分異常");
      const stamp = !i || date.endsWith("-01") ? short(date) : date.slice(-2);
      const focused = m.attention.some(a => a.start <= date && date <= a.end);
      return (
        '<div data-date="' +
        date +
        '" id="day-' +
        date +
        '" class="' +
        (focused ? "bc-on" : "") +
        '" style="' +
        swatch(bands.filter(n => score >= n).length - 1) +
        '"><small>' +
        stamp +
        "</small><strong>" +
        score +
        "</strong></div>"
      );
    })
    .join("");
  const notes = m.attention
    .map(
      a =>
        '<div class="bc-note"><b>' +
        link(
          "day-" + a.start,
          short(a.start) + (a.end !== a.start ? "–" + short(a.end) : "")
        ) +
        "　" +
        e(a.topic) +
        "</b><div>" +
        prose(a.condition + "，" + a.action.replace(/。$/, "") + "。") +
        "</div></div>"
    )
    .join("");
  const follow = m.events.find(t => t.basis) ?? practicalCheck(m).event;
  const review =
    m.attention.length < 3 &&
    follow &&
    !m.action.includes(follow.review) &&
    !notes.includes(e(follow.review))
      ? '<div class="bc-note bc-extra"><b>事後核對　·　' +
        e(follow.theme) +
        "</b><div>" +
        prose(follow.review) +
        "</div></div>"
      : "";
  const visits =
    (m.appointments?.length ?? 0) > 3
      ? link(
          "agenda-" + m.id + "-0",
          "已約 " + m.appointments!.length + " 項　·　按日期查日程 →"
        )
      : (m.appointments
          ?.map(a => "<b>" + a.date + "　" + e(a.title) + "</b>")
          .join("") ?? "");
  return (
    '<div class="bc-wrap" id="days-' +
    m.id +
    '"><div><div class="bc-heading">每日總分<small>上為日期，下為分數</small></div><div class="bc-grid">' +
    weekday +
    "<i></i>".repeat(shift) +
    cells +
    '</div><div class="bc-key">' +
    key +
    '</div></div><div><div class="bc-heading">重點日<small>框線標記　·　文化提醒</small></div><div class="bc-notes">' +
    (notes || "本月沒有另列的重點日。") +
    review +
    "</div></div></div>" +
    (visits ? '<div class="bc-visits">' + visits + "</div>" : "")
  );
}
const measure = (v: string) =>
  prose(v).replace(
    /\d+(?:毫升|公克|克|分鐘|小時|人份|顆|個|片|隻|條)/g,
    '<span style="white-space:nowrap">$&</span>'
  );
function meals(
  m: Month,
  i: number,
  { limited, suppressed }: BookLimits,
  d: Report,
  personal?: string,
  note?: string
) {
  const plan = m.terms[0].plan;

  const cue =
    (limited || suppressed
      ? plan.context +
        (limited ? "先記下活動需要協助的時段，有醫囑時依醫囑安排。" : "") +
        (suppressed ? "先核對用餐時間與可用食材，按已確認的飲食要求安排。" : "")
      : personal || plan.routine + plan.habit) + (note ?? "");
  return (
    '<div class="bc-cue"><b>本月起居</b>　' +
    prose(cue) +
    '</div><div class="bc-kitchen">' +
    m.terms
      .map(t => {
        const p = t.plan,
          k = seasonKitchen(p.name, i < 12 ? 0 : 1, d.kitchen, d.menuStyle);
        // 保留當期作息，只有和選答衝突的安排改用已核對的班表。
        const adjust =
          (limited && /走|步|跑|活動|運動|鍛鍊|伸展|家務/.test(k.routine)) ||
          (suppressed && /食|餐|飯|吃|喝|飲|備菜/.test(k.routine));
        const entry = (title: string, v: string) =>
          '<div class="bc-entry"><b>' +
          title +
          "</b>　" +
          measure(v) +
          "</div>";
        return (
          '<div id="term-' +
          m.id +
          "-" +
          t.longitude +
          '" class="bc-term"><div class="bc-season">' +
          link("day-" + t.at.slice(0, 10), p.name) +
          "<span>" +
          e(t.at.slice(0, 16).replace("T", "　")) +
          "</span></div>" +
          entry("作息", adjust ? p.routine : k.routine) +
          entry("穿衣", k.clothing) +
          (suppressed
            ? ""
            : '<div class="bc-dish">' +
              e(k.dish) +
              '</div><div class="bc-ingredients">' +
              measure(k.ingredients) +
              "</div>" +
              entry("做法", k.method) +
              entry("替換", k.alternative)) +
          "</div>"
        );
      })
      .join("") +
    "</div>"
  );
}
export function briefCalendar(
  d: Report,
  custom?: Record<string, string>,
  limits = bookLimits(),
  triggers?: Record<string, string>
): Page[] {
  const months = d.months;
  if (
    months.length !== 24 ||
    months.some(
      (m, i) =>
        m.terms.length !== 2 || (i && months[i - 1].endExclusive !== m.start)
    ) ||
    new Set(months.map(m => m.id)).size !== 24
  )
    throw Error("精簡日曆需要連續二十四個節月");
  return months.map((m, i) => ({
    id: "m-" + m.id,
    part: "Ⅳ",
    title: m.id.replace("-", ".") + "　" + m.pillar + "　·　" + m.tag,
    body:
      monthBand(m, months, i) +
      '<div class="br-month">' +
      context(m, triggers?.[m.id]) +
      "</div>" +
      panel(m) +
      meals(m, i, limits, d, custom?.[m.id], i ? undefined : d.note),
  }));
}
export const briefCalendarStyle = `
.bc-range,.bc-heading,.bc-season,.bc-key{display:flex;align-items:center;justify-content:space-between}
.bc-period{display:flex;justify-content:space-between;align-items:center;color:var(--dai);font-size:9.7pt;font-weight:600;line-height:1.3;padding:0 1mm 1.5mm;gap:2mm}
.bc-period a{color:inherit;border-bottom:.2mm solid currentColor}
.bc-range{background:var(--ink);color:#fff9ef;padding:1.2mm 2.4mm;font-size:10.4pt}
.bc-range span:last-child{display:flex;gap:3.5mm;align-items:center}
.bc-range span:last-child a{color:inherit;font-weight:600}
.bc-range span:last-child a:not(:first-child){border-left:.2mm solid #fff7;padding-left:3.5mm}
.bc-wrap,.bc-kitchen{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5mm}
.bc-heading{color:var(--dai);font-size:11.2pt;font-weight:700;border-bottom:.45mm solid var(--dai);padding-bottom:1mm}
.bc-heading small{font-size:9pt;color:#594b45;font-weight:400}
.bc-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));grid-template-rows:5mm;grid-auto-rows:8.75mm;gap:.45mm;line-height:1;text-align:center}
.bc-grid span{font-size:9pt;font-weight:600;color:#5f504c;align-self:center}
.bc-grid div{display:grid;grid-template-rows:3.3mm 4.5mm;place-content:center;align-items:center;font-family:"Times New Roman",serif}
.bc-grid small{font-size:8.7pt;line-height:1}.bc-grid strong{font-size:11.6pt;line-height:1;font-weight:700}
.bc-grid .bc-on{outline:.58mm solid #163440;outline-offset:-.4mm}
.bc-key{gap:.55mm;margin-top:1.3mm}.bc-key span{flex:1;font-size:9pt;text-align:center;line-height:1.4}
.bc-notes{display:grid;line-height:1.42;gap:1.3mm;margin-top:1.2mm;font-size:10.4pt}
.bc-note:not(.bc-extra) b a{display:inline-block;background:var(--dai);color:white;padding:0 1.5mm;font-weight:600;font-size:10pt;line-height:1.35}
.bc-note:not(.bc-extra) b{margin-bottom:.45mm}
.bc-extra{background:#f6ecdf;padding:1mm 2mm}.bc-note b{color:var(--ink);display:block}.bc-note+.bc-note{border-top:.22mm solid #d2c4ac;padding-top:1mm}
.bc-visits{display:flex;gap:2mm;flex-wrap:wrap;color:var(--dai)}
.bc-cue{padding:1.15mm 2mm;background:#efe6d7;border-left:.85mm solid var(--dai);margin:2.2mm 0 1.9mm;font-size:10.5pt;line-height:1.4}
.bc-cue b{color:var(--dai)}
.bc-entry{padding-left:2.85em;text-indent:-2.85em}
.bc-entry b{font-weight:700}
.bc-ingredients{font-size:10.2pt;line-height:1.42;color:#4d413a}
.bc-term{line-height:1.44;font-size:10.5pt;display:grid;align-content:start;gap:1mm}
.bc-season{border-top:.6mm solid currentColor;font-weight:700;font-size:13.5pt;line-height:1.5}
.bc-season span{font-size:10.4pt;font-weight:400}
.bc-dish{font-weight:700;font-size:11.5pt;background:#f0e4dc;padding:.55mm 1.6mm;line-height:1.28}
.bc-term:nth-child(2) .bc-dish{background:#e5ece7}
.bc-term :is(.bc-dish,.bc-season,b){color:var(--ink)}
.bc-term:nth-child(2) :is(.bc-dish,.bc-season,b){color:var(--dai)}
`;
