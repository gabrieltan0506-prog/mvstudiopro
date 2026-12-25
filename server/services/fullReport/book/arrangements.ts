import { block, escapeText as e, label, link, prose, type Page } from "./page";
import type { Report } from "../report";
import type { Extras } from "./annotations";

function spanBar(
  rows: { start: string; stop: string }[],
  start: string,
  end: string
) {
  const axis = (date: string) =>
    (100 * (Date.parse(date) - Date.parse(start))) /
    (Date.parse(end) - Date.parse(start));
  return (
    '<div class="fr-gantt">' +
    rows
      .map(
        r =>
          '<i style="left:' +
          axis(r.start) +
          "%;width:" +
          (axis(r.stop) - axis(r.start)) +
          '%"></i>'
      )
      .join("") +
    "</div>"
  );
}
export function arrangementPages(d: Report, x: Extras): Page[] {
  const custom = x.custom;
  const from = d.months[0].start,
    to = d.months.at(-1)!.endExclusive;
  const until = x.changes.at(-1)!.date > to ? x.changes.at(-1)!.date : to;
  const charts =
    custom?.spans ??
    d.years.map(y => ({
      place: String(y.year),
      item: y.capacity.label,
      ranges: d.months
        .filter(t => t.year === y.year)
        .map(t => ({ start: t.start, stop: t.endExclusive })),
    }));
  const bars = charts
    .map(
      a =>
        '<div class="fr-duration"><span><b>' +
        e(a.item) +
        "</b>　" +
        e(a.place) +
        "</span>" +
        spanBar(a.ranges, from, until) +
        "</div>"
    )
    .join("");
  const rooms =
    custom?.rooms ??
    d.analysis.careerLines.map(t => ({
      name: t.title.split("｜")[0],
      west: t.id === "role" ? "責任" : t.id === "delivery" ? "交付" : "結算",
      note: t.plan,
    }));
  const heading = custom ? "三個房間分開看" : "把安排落在三個位置";
  const tasks =
    custom?.arrangement ?? d.analysis.careerLines.map(t => t.review);
  const ledger = custom?.ledger ?? [
    "收到邀請、確定費用、交付成果與款項入帳是不同的時點。時間表以雙方核實的條件為準。",
    "每次收款記下日期和用途。代收、待退、應付給別人的部分先分開，再統計已經留下的數目。",
    "沒有帳單或交易紀錄，不能從盤面推算金額或收益。",
  ];
  return [
    {
      part: "Ⅴ",
      title: "一張圖看起止",
      id: "durations",
      body:
        '<div class="fr-lead">從 ' +
        from +
        " 到 " +
        until +
        "　｜　色條按實際日數比例排列</div>" +
        label("先看期間", "有條件的安排，以實際狀況為準") +
        '<div class="fr-axis"><span>起點　' +
        from +
        "</span><span>終點　" +
        until +
        "</span></div>" +
        bars +
        label("怎樣讀日期", "點日期表查每次改動") +
        block(
          "開始",
          "從左端標示的日期起讀。已經過去的日期供對照，沒有做過的安排不用補做。"
        ) +
        block(
          "結束",
          "色條到右端交界為止，當天按下一段處理。書中流日評分到 " +
            d.months.at(-1)!.days.at(-1)!.date +
            " 為止。"
        ) +
        '<div class="fr-axis">' +
        link("rooms", heading) +
        link("changes", "逐日核對撤換　→") +
        "</div>",
    },
    {
      part: "Ⅴ",
      title: heading,
      id: "rooms",
      body:
        '<div class="fr-lead">' +
        (custom
          ? "同在正西，三間房各有各的用途。先看房間，再看日期。"
          : "每一項分開核對。沒有實際約定的部分，先不列成日程。") +
        "</div>" +
        label(
          custom ? "各以房間中心為準" : "先看負責的環節",
          custom ? "示意圖　／　北在上方" : "三線分開記錄"
        ) +
        '<div class="fr-trio">' +
        rooms
          .map(
            item =>
              '<div class="fr-room"><b>' +
              e(item.name) +
              "</b>" +
              (custom
                ? '<div class="fr-compass"><span>北</span><i>西</i><strong>＋</strong><small>東</small><em>南</em></div>'
                : "") +
              "<div>" +
              e(item.west) +
              "</div></div>"
          )
          .join("") +
        "</div>" +
        rooms.map(r => block(r.name, r.note)).join("") +
        label("再核對一次", "以實際條件為準") +
        tasks.map(t => '<div class="fr-rule">' + e(t) + "</div>").join("") +
        '<div class="fr-note">' +
        link("durations", "看起止時間") +
        "　／　" +
        link("changes", "查日期表") +
        "</div>",
    },
    {
      part: "Ⅱ",
      title: custom ? "納指期貨　·　結算與留存" : "收支　·　結算與留存",
      id: "ledger",
      body:
        '<div class="fr-lead">' +
        e(ledger[0]) +
        "</div>" +
        label("兩筆帳分開看", "以實際憑據為準") +
        '<div class="fr-grid"><div class="fr-card"><h2>第一筆　·　結果</h2>日期與憑據<br>已實現金額<br>扣除直接費用<br>核對淨額</div><div class="fr-card"><h2>第二筆　·　留存</h2>期初餘額<br>核對實際增減<br>另列尚待支付的款項<br>再看可用結餘</div></div>' +
        block("核對", ledger[1]) +
        block("限度", ledger[2]) +
        label("逐年回看", "點年份檢查收支安排") +
        d.years
          .map(
            y =>
              '<div class="fr-time-row"><b>' +
              link("year-" + y.year, String(y.year)) +
              "</b><span>" +
              e(y.money.label) +
              "　·　" +
              prose(y.wealth) +
              "</span></div>"
          )
          .join("") +
        (custom
          ? '<div class="fr-note">風險說明　<a href="https://ifec.org.hk/web/tc/investment/investment-products/futures-and-options/index.page">香港投委會《期貨及期權投資》</a>。本冊沒有進場勝率模型。</div>'
          : ""),
    },
  ];
}
export const arrangementStyle = `
.fr-duration{display:grid;grid-template-columns:60mm 1fr;align-items:center;min-height:11mm;border-bottom:.3mm solid #e3cfc3;font-size:9.8pt}
.fr-gantt{position:relative;height:5mm;background:repeating-linear-gradient(to right,#e8dcd1 0,#e8dcd1 16.2%,#f9f0e6 16.2%,#f9f0e6 16.66%)}
.fr-gantt i{position:absolute;top:0;bottom:0;background:var(--ink)}.fr-duration:nth-child(even) i{background:var(--dai)}
.fr-room{text-align:center;background:var(--paper2);color:#3a312d;font-weight:600}
.fr-compass{position:relative;height:30mm;margin:2mm 1mm;border:.35mm solid #b69667;background:#fbf4eb;color:var(--dai)}
.fr-compass>*{position:absolute;transform:translate(-50%,-50%);left:50%;top:50%;font-style:normal}
.fr-compass span{top:16%}.fr-compass em{top:84%}.fr-compass i{left:13%;background:var(--ink);color:#fff4e1;padding:1.4mm}
.fr-compass small{left:86%;font-size:inherit}
`;
