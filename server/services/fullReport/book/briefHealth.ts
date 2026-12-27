import { careNotes, consultation, screening } from "../personalCare";
import { bookLimits } from "./limits";
import type { Report } from "../report";
import { escapeText as e, label, link, type Page } from "./page";

import { annualCare } from "../engine/annualCare";

function bodyGuide(years: ReturnType<typeof annualCare>) {
  const rows = years.flatMap(a =>
    a.windows.map(
      w =>
        "<tr><th>" +
        link("year-" + a.year, a.year + " " + a.pillar) +
        "<br>" +
        e(w.start.replaceAll("-", "/")) +
        " 起</th><td>" +
        e(w.organ) +
        "<br><small>" +
        e(
          w.advance ||
            (w.active.length === 2 ? "月柱代運 " + w.active : w.active + "運段")
        ) +
        "</small></td><td><b>" +
        e(w.focus) +
        "</b>　" +
        e(w.action) +
        "</td><td>" +
        e(w.safety) +
        "</td></tr>"
    )
  );
  return (
    '<table class="bh-matrix"><thead><tr><th>流年與起日</th><th>臟腑取象</th><th>身體功能與觀察方法</th><th>意外防範</th></tr></thead><tbody>' +
    rows.join("") +
    "</tbody></table>"
  );
}

export function briefHealth(d: Report, limits = bookLimits()): Page[] {
  const { prevention } = d.reference;
  const personal = careNotes(d);
  const years = annualCare(d);
  const split = years.find(y => y.windows.length > 1)?.windows[1];
  const lead = split
    ? "從" +
      years[0].start.replaceAll("-", "/") +
      "起看，往後以立春換年。" +
      split.start.replaceAll("-", "/") +
      "換運段，表內分兩段列出當年提醒。"
    : "首年從出書日算起，往後以立春換年。每次交節，回看上月的睡眠、飲食與活動紀錄。";
  const line = (title: string, html: string) =>
    '<div class="bh-row"><b>' + e(title) + "</b><div>" + html + "</div></div>";
  const firstMonth = "m-" + d.months[0].id;
  // 香港食物安全中心《食物安全五要點備忘錄》《烹煮及翻熱》。
  const proteins = d.taste?.foods
    ? "肉、魚、蝦及蛋類食材"
    : [d.taste?.fish && "魚柳", d.taste?.beef && "牛肉片"]
        .filter(Boolean)
        .join("、");
  const prompts = screening(d.kitchen.age);
  const care = (id: string) => {
    const t = prevention.topics.find(s => s.id === id);
    if (!t) throw Error("求助資料缺漏");
    return e(t.seekCare);
  };
  return [
    {
      part: "Ⅴ",
      id: "medical",
      title: "個人調養　·　預防與化解",
      body:
        '<div class="fr-lead">' +
        e(lead) +
        "</div>" +
        label("本月食衣與起居", "依本月節氣安排") +
        line(
          "菜與湯",
          limits.suppressed
            ? "先核對可用食材。" + care("diet")
            : e(personal.food) +
                link(firstMonth, "第13頁") +
                "列出選材理由、一人份用量、做法與替換。"
        ) +
        (proteins && !limits.suppressed && d.menuStyle !== "plant"
          ? line(
              "備料與火候",
              "生熟食分用刀和砧板。湯再沸後保持沸騰至少 1 分鐘。用食物溫度計確認" +
                proteins +
                "最厚處中心達攝氏 75 度或以上，維持至少 30 秒。"
            )
          : "") +
        line("穿衣", e(personal.clothes)) +
        line(
          "起居",
          limits.limited
            ? "先記下活動需要協助的時段，有醫囑時依醫囑安排。"
            : "選熟悉的平路量力散步，累了就休息。睡前留些時間放下工作。"
        ) +
        label("逐年調養", "按起日查閱　·　同年換段另列") +
        '<div class="bh-caption">臟腑欄只列傳統取象。身體功能以平日狀態作比較，意外防範按實際行程選用。</div>' +
        bodyGuide(years) +
        label("例行檢查", "依年齡、病史與上次檢查日期安排") +
        prompts
          .map((v, i) =>
            line(
              i ? "大腸篩查" : prompts.length === 1 ? "核對資料" : "血壓",
              e(v)
            )
          )
          .join("") +
        '<div class="bh-alert">身體不適請儘早到正規醫療機構就醫。' +
        care("activity") +
        " " +
        care("heat") +
        "</div>" +
        line(
          "佩戴與擺放",
          link(firstMonth, "第13頁") +
            "看本月化解，" +
            link("annual-actions", "第11頁") +
            "查逐年安排，" +
            link("alerts", "第38頁") +
            "核對日期。"
        ) +
        '<div class="bh-note">' +
        e(consultation) +
        "</div>",
    },
  ];
}
export const briefHealthStyle = `
.fr .bh-row {display:grid;grid-template-columns:24mm 1fr;align-items:center;gap:2mm;line-height:1.42;font-size:10.5pt;padding:1.25mm 1.8mm;border-top:.2mm solid #dcc9b6}
.fr .bh-row b{color:var(--ink)}
.fr .bh-row a{color:var(--dai);font-weight:600}
.fr .bh-row:nth-child(even){background:#f4ebdf}
.fr .bh-matrix{border-collapse:collapse;width:100%;table-layout:fixed;font-size:10pt;line-height:1.38}
.fr .bh-matrix :is(th,td){padding:1.2mm 1.4mm;vertical-align:middle;text-align:left;border-bottom:.2mm solid #dacbb6}
.fr .bh-matrix :is(th,td):nth-child(1){width:19%}
.fr .bh-matrix :is(th,td):nth-child(2){width:16%}
.fr .bh-matrix :is(th,td):nth-child(3){width:34%;border-left:.7mm solid #fffcf6}
.fr .bh-matrix th a{color:inherit;font-size:11pt}
.fr .bh-matrix td b{color:var(--dai)}
.fr .bh-matrix thead th{background:#285e52;color:#fff}
.fr .bh-matrix thead th:nth-child(-n+2){background:#7d392b}
.fr .bh-matrix tbody tr:nth-child(even){background:#eaf1eb}
.fr .bh-matrix tbody td:nth-child(2){background:#f4e8dc}
.fr .bh-matrix tbody th{background:#243c4b;color:white;border-color:#526672}
.fr .bh-caption{font-size:9.8pt;line-height:1.45;margin-bottom:1.5mm}
.fr .bh-row>div,.fr .bh-alert{text-wrap:balance}
.fr .bh-alert{border-left:.8mm solid var(--ink);background:#f3e1d7;line-height:1.48;padding:2mm 3mm;margin:1.5mm 0 2.5mm}
.fr .bh-note{margin:1.4mm 0;color:var(--dai);font-weight:700;font-size:10.5pt;line-height:1.45}
`;
