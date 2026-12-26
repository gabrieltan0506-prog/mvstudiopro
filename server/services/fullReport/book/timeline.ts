import { shortBirthNote } from "../engine/birthReading";
import type { Report } from "../report";
import type { Reading } from "../dossier";
import { themes, actionFor } from "../plans";
import {
  block,
  glyphs,
  escapeText as e,
  label,
  link,
  prose,
  type Page,
} from "./page";
import type { Extras } from "./annotations";
import { lastDay } from "./month";

export function chunks<T>(items: T[], limit: number) {
  const n = Math.ceil(items.length / limit);
  return Array.from({ length: n }, (_, i) =>
    items.slice(
      Math.floor((i * items.length) / n),
      Math.floor(((i + 1) * items.length) / n)
    )
  );
}
const row = (label: string, cells: string[]) =>
  '<div class="fr-line"><b>' + e(label) + "</b>" + cells.join("") + "</div>";
const grid = (m: Reading[], k: "work" | "money") =>
  row(
    k === "work" ? "工作" : "收支",
    m.map(
      t =>
        '<div data-level="' +
        t[k].level +
        '">' +
        link("m-" + t.id, t[k].label) +
        "</div>"
    )
  );
const legend =
  '<div class="fr-axis"><span>同色表示安排方向相近</span><span class="fr-key" data-level="-1">先解牽制</span><span class="fr-key" data-level="0">核對條件</span><span class="fr-key" data-level="1">可談落實</span></div>';
const mini = (m: Reading) =>
  link("m-" + m.id, m.id.replace("-", ".") + "　" + m.pillar);
const work = (d: Report, extra: Extras, m: Reading) => {
  const item = extra.lines.find(x => x.id === m.id)!;
  return (
    '<div class="fr-work"><div><b>' +
    mini(m) +
    "</b>　" +
    e(m.tag) +
    "</div>" +
    "<div>" +
    [item.role, item.delivery, item.receipt]
      .map(
        (s, i) =>
          "<span><b>" +
          e(d.analysis.careerLines[i].title.split("｜")[0]) +
          "</b>　" +
          prose(s) +
          "</span>"
      )
      .join("") +
    "</div></div>"
  );
};

function years(d: Report, extra: Extras) {
  return d.years.flatMap((y, i): Page[] => {
    const months = d.months.filter(m => m.year === y.year);
    const dates = months
      .flatMap(m => m.phases)
      .filter(
        (p, j, a) =>
          !j || p.active !== a[j - 1].active || p.early !== a[j - 1].early
      );
    const bands = dates
      .map(
        p =>
          '<div class="fr-card"><h2>' +
          p.start +
          " 起</h2>" +
          (p.active === p.luck
            ? "月柱代運 " + glyphs(p.luck)
            : glyphs(p.luck) +
              "　" +
              (p.early ? "提前看" : "看") +
              glyphs(p.active)) +
          "</div>"
      )
      .join("");
    const title = y.year + "　" + y.pillar + "年";
    const mid = chunks(months, 6);
    const groups = new Map<
      string,
      { links: Reading[]; v: Reading["events"][number] }
    >();
    for (const m of months)
      for (const v of m.events) {
        const key = JSON.stringify([
          v.theme,
          v.trigger,
          v.prepare,
          v.act,
          v.review,
        ]);
        const g = groups.get(key) ?? { links: [], v };
        if (!g.links.includes(m)) g.links.push(m);
        groups.set(key, g);
      }
    const notes = chunks(
      Array.from(groups.values()).sort(
        (a, b) => Number(!!b.v.basis) - Number(!!a.v.basis)
      ),
      4
    );
    const pages: Page[] = [
      {
        id: "year-" + y.year,
        part: "Ⅲ",
        title: title + "　·　" + y.work.label,
        body:
          '<div class="fr-lead onD">' +
          prose(y.summary + shortBirthNote(y.birthReading)) +
          "</div>" +
          label(
            "先看大運與流年",
            months[0].start + " 至 " + lastDay(months.at(-1)!.endExclusive)
          ) +
          '<div class="fr-grid" style="grid-template-columns:repeat(' +
          dates.length +
          ',1fr)">' +
          bands +
          "</div>" +
          block("根", y.roots) +
          block("印", y.seal) +
          block("財", y.wealth) +
          block("官殺", y.officer) +
          label("錢與工作的先後", "點月格進入該月，按節月排列") +
          mid
            .map(
              group =>
                '<div class="fr-track">' +
                row(
                  "節月",
                  group.map(
                    m =>
                      "<div>" +
                      link("m-" + m.id, m.id.slice(-2) + " · " + m.pillar) +
                      "</div>"
                  )
                ) +
                grid(group, "money") +
                grid(group, "work") +
                "</div>"
            )
            .join("") +
          legend +
          block("化解", y.remedy) +
          '<div class="fr-note">' +
          link("events-" + y.year, "這年的重要安排") +
          "　／　" +
          link("lines-" + y.year + "-0", "三線按月對照") +
          "　／　" +
          link("changes", "佩戴與擺放日曆") +
          "</div>",
      },
    ];
    for (const [j, g] of Array.from(mid.entries())) {
      const cells = g.map(m => work(d, extra, m)).join("");
      pages.push({
        id: "lines-" + y.year + "-" + j,
        part: "Ⅳ",
        title: title + "　·　三線對照" + (mid.length > 1 ? "　" + (j + 1) : ""),
        body:
          '<div class="fr-lead">' +
          g[0].start +
          " 至 " +
          lastDay(g.at(-1)!.endExclusive) +
          "　｜　" +
          e(y.summary) +
          "</div>" +
          label("同一段時間，三件不同的事", "按節月查閱") +
          cells +
          (g.length < 3
            ? d.analysis.careerLines
                .map(t => block(t.title.split("｜")[0], t.plan))
                .join("")
            : "") +
          '<div class="fr-note">' +
          link("year-" + y.year, "回看流年") +
          "　／　" +
          mid
            .map((r, k) => link("lines-" + y.year + "-" + k, r[0].id + " 起"))
            .join("　／　") +
          "　／　" +
          link("events-" + y.year, "重要安排") +
          "</div>",
      });
    }
    for (const [j, g] of Array.from(notes.entries())) {
      const cells = g
        .map(({ links, v }) => {
          const targets = links
            .map(m => link("m-" + m.id, m.id.slice(2).replace("-", ".")))
            .join("　");
          const reasons = Array.from(
            new Set(
              links.flatMap(m =>
                m.events
                  .filter(e => e.theme === v.theme && e.trigger === v.trigger)
                  .map(e => e.basis)
                  .filter(Boolean)
              )
            )
          );
          const anchors = links
            .map(
              m =>
                '<i id="event-' +
                m.id +
                "-" +
                m.events.findIndex(e => e.theme === v.theme) +
                '"></i>'
            )
            .join("");
          return (
            '<div class="fr-rule">' +
            anchors +
            "<b>" +
            e(v.theme) +
            "</b>　" +
            targets +
            "</div>" +
            (reasons.length
              ? '<div class="fr-note">' + prose(reasons.join(" ")) + "</div>"
              : "") +
            block("觸發", v.trigger) +
            block("預備", v.prepare) +
            block("當期", v.act) +
            block("復查", v.review)
          );
        })
        .join("");
      pages.push({
        id: "events-" + y.year + (j ? "-" + j : ""),
        part: "Ⅴ",
        title:
          title + "　·　時間與行動" + (notes.length > 1 ? "　" + (j + 1) : ""),
        body:
          '<div class="fr-lead">先看現實條件是否出現，再決定要不要行動。</div>' +
          label("本年節月", "可點選月份查個別做法") +
          '<div class="fr-eventstrip">' +
          months
            .map(m => "<span>" + mini(m) + "<br>" + e(m.tag) + "</span>")
            .join("") +
          "</div>" +
          cells +
          (g.length <= 2
            ? block("工作", y.work.label + "。" + y.summary) +
              block("家裡", y.home.label + "。" + y.remedy)
            : "") +
          '<div class="fr-note">' +
          notes
            .map((_, k) =>
              link("events-" + y.year + (k ? "-" + k : ""), "本年 " + (k + 1))
            )
            .join("　") +
          "　／　" +
          link("action-index", "六類日常安排") +
          "　／　" +
          link("year-" + y.year, "回看流年") +
          "</div>",
      });
    }
    return pages;
  });
}
export function timeline(d: Report, extra: Extras): Page[] {
  const pages: Page[] = [];
  pages.push({
    id: "action-index",
    part: "Ⅴ",
    title: "重要安排　·　先看哪些條件",
    body:
      '<div class="fr-lead">先核實人、時間和責任。下列是辦事的檢查表，不是已發生的事。</div>' +
      themes
        .map(t => {
          const a = actionFor(t);
          return (
            label(t, a.trigger) +
            '<div class="fr-trio">' +
            [a.prepare, a.act, a.review]
              .map(
                (f, i) =>
                  "<div><b>" +
                  ["事前", "當期", "事後"][i] +
                  "</b><br>" +
                  e(f) +
                  "</div>"
              )
              .join("") +
            "</div>"
          );
        })
        .join("") +
      '<div class="fr-note">只在已提供預約時，才在月頁另列醫療日程。' +
      link("medical", "查預防與就醫條件") +
      "</div>",
  });
  const lines = extra.changes.map(c => Math.ceil(c.action.length / 28) + 1);
  const batches: Extras["changes"][] = [];
  // 保留每項的日期與全文，長項換到新頁，再平衡末頁。
  let offset = 0;
  while (offset < lines.length) {
    let size = 0,
      count = 0;
    while (
      count < 10 &&
      offset + count < lines.length &&
      size + lines[offset + count] <= 31
    ) {
      size += lines[offset + count++];
    }
    if (!count) throw Error("單次調整過長，請分項編排");
    batches.push(extra.changes.slice(offset, offset + count));
    offset += count;
  }
  const last = batches.at(-1)!,
    before = batches.at(-2);
  if (before && last.length < before.length / 2) {
    const cost = (xs: typeof last) =>
      xs.reduce((n, c) => n + Math.ceil(c.action.length / 28) + 1, 0);
    while (
      last.length + 1 < before.length &&
      cost(last) + cost(before.slice(-1)) <= 31
    )
      last.unshift(before.pop()!);
  }
  for (const [i, group] of Array.from(batches.entries())) {
    pages.push({
      id: i ? "changes-" + i : "changes",
      part: "Ⅴ",
      title: "佩戴與擺放　·　日期表 " + (i + 1),
      body:
        '<div class="fr-lead">' +
        group[0].date +
        " 至 " +
        group.at(-1)!.date +
        "　｜　按日期核對已有的安排</div>" +
        label("當日先收後換", "同一物件已收起，毋須再做一次") +
        group
          .map(a => {
            const m = d.months.find(
              x => a.date >= x.start && a.date < x.endExclusive
            );
            return (
              '<div class="fr-timeline fr-change"><b>' +
              (m ? link("m-" + m.id, a.date) : a.date) +
              "</b><span>" +
              e(a.area) +
              "</span><span>" +
              prose(a.action) +
              "</span></div>"
            );
          })
          .join("") +
        label("讀表前先核對", "只作傳統文化記錄") +
        extra.notice
          .map(t => '<div class="fr-note">' + e(t) + "</div>")
          .join("") +
        '<div class="fr-axis">' +
        batches
          .map((_, k) =>
            link(k ? "changes-" + k : "changes", "日期表 " + (k + 1))
          )
          .join("") +
        '<a href="https://www.gov.uk/government/publications/fire-safety-when-celebrating/fire-safety-when-celebrating-accessible">裝飾燈安全參考</a></div>',
    });
  }
  const rest = years(d, extra);
  return [
    ...rest.filter(p => p.part === "Ⅲ"),
    ...rest.filter(p => p.part === "Ⅳ"),
    ...pages,
    ...rest.filter(p => p.part === "Ⅴ"),
  ];
}
export const timeStyle = `
.fr-track{margin:2mm 0}.fr-line{display:flex;gap:.65mm;margin:.65mm 0;align-items:stretch;font-size:9.2pt}
.fr-line>b{width:13mm;align-self:center}.fr-line>div{flex:1;text-align:center;padding:1.3mm 0;background:#e0e9ea}
.fr-work{padding:1.65mm 0;border-bottom:.25mm solid #d9c5b9}
.fr-work>div:first-child{padding:.7mm 1.6mm;background:#eddacf;font-size:10pt}
.fr-work>div+div,.fr-trio,.fr-eventstrip{display:grid;grid-template-columns:repeat(3,1fr);gap:2.5mm;line-height:1.5;font-size:9.8pt;margin-top:1.5mm}
.fr-work>div+div>span{padding:1mm 1.4mm}.fr-work>div+div>span:nth-child(2),.fr-trio div:nth-child(2){background:#e3ecee}
.fr-trio>div{padding:2mm;background:#f3e1d5}
.fr-eventstrip{grid-template-columns:repeat(6,1fr);gap:1mm;font-size:8.3pt;text-align:center}
.fr-eventstrip>span{padding:1mm;background:#e3ecee}
.fr .fr-change{grid-template-columns:25mm 25mm 1fr;font-size:10pt}
`;
