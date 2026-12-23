import { careNotes, consultation, screening } from "../personalCare";
import { bookLimits } from "./limits";
import type { Report } from "../report";
import { escapeText as e, label, type Page } from "./page";

const lead = (body: string) => '<div class="fr-lead">' + body + "</div>";
const note = (body: string) =>
  '<div class="fr-note bh-note">' + body + "</div>";
const row = (cells: string[], id = "", head = false) =>
  '<div class="bh-row' +
  (head ? " bh-head" : "") +
  '"' +
  (id ? ' id="' + e(id) + '"' : "") +
  ">" +
  cells.map(v => "<div>" + v + "</div>").join("") +
  "</div>";
const table = (kind: string, names: string[], cells: string) =>
  '<div class="bh-table bh-' +
  kind +
  '">' +
  row(names, "", true) +
  cells +
  "</div>";

export function briefHealth(d: Report, limits = bookLimits()): Page[] {
  const { prevention } = d.reference;
  const pages: Page[] = [];
  const personal = careNotes(d);
  const age = d.kitchen.age;
  const line = (title: string, body: string) => row([e(title), e(body)]);
  const prompts = screening(age);
  const care = (id: string) => {
    const t = prevention.topics.find(s => s.id === id);
    if (!t) throw Error("求助資料缺漏");
    return t.seekCare;
  };
  pages.push({
    part: "Ⅴ",
    id: "medical",
    title: "個人調養　·　預防與化解",
    body:
      lead(e(personal.intro)) +
      label(
        "第一個月怎麼安排",
        "子平看月令 · 《滴天髓》重調和 · 《黃帝內經》重起居"
      ) +
      table(
        "med",
        ["項目", "可以自己做的事"],
        line(
          "菜與湯",
          limits.suppressed ? "先核對可用食材。" + care("diet") : personal.food
        ) +
          line("穿衣", personal.clothes) +
          line(
            "起居",
            limits.limited
              ? "先記下活動需要協助的時段，有醫囑時依醫囑安排。"
              : "若能量力散步，挑一段熟悉的平路，疲累就休息。晚上先定收工時間，未完的事留到明早。"
          )
      ) +
      label(
        age === undefined ? "預防提醒" : "出書時 " + age + " 歲",
        "參考美國 USPSTF，依所在地、病史及醫囑調整"
      ) +
      prompts
        .map((v, i) =>
          line(i ? "大腸篩查" : prompts.length === 1 ? "核對資料" : "血壓", v)
        )
        .join("") +
      label("佩戴與擺放", "民俗參考，可自行選擇，不保證結果") +
      '<div class="bh-path">' +
      personal.change.map(([year, body]) => line(year + " 年", body)).join("") +
      "</div>" +
      note(e(consultation)) +
      '<div class="bh-alert">身體不適請儘早到正規醫療機構就醫。' +
      e(care("activity")) +
      " " +
      e(care("heat")) +
      "</div>",
  });
  return pages;
}
export const briefHealthStyle = `
.fr .bh-table {margin-top:2mm; border-bottom:.3mm solid #b99770}
.fr .bh-row {display:grid; align-items:center; gap:2.2mm; line-height:1.42; font-size:10.5pt; padding:2.15mm 1.8mm; border-top:.2mm solid #dcc9b6}
.fr .bh-row>div:first-child{color:var(--ink);font-weight:600}
.fr .bh-row:nth-child(even){background:#eff6ff}
.fr .bh-table .bh-head{background:#dcfaf3;border-top:.6mm solid var(--dai);color:var(--dai);font-weight:600}
.fr .bh-row{grid-template-columns:27mm 1fr}
.fr .bh-path{margin-left:2mm;border-left:.45mm solid #86dcd4}
.fr .bh-path .bh-row{position:relative;border:none;padding-left:4mm;background:#f3faff}
.fr .bh-path .bh-row:nth-child(even){background:#e3f9f4}
.fr .bh-path .bh-row:before{content:"";position:absolute;left:-1.65mm;top:50%;transform:translateY(-50%);width:3mm;height:3mm;border-radius:50%;background:#087f79}
.fr .bh-path .bh-row>div:first-child{color:#1457cc}
.fr .bh-alert{border-left:.8mm solid var(--ink);background:#ffede7;line-height:1.5;padding:2mm 3mm}
.fr .bh-note{margin:2mm 0;color:var(--dai);font-weight:700;font-size:11pt;line-height:1.55}
`;
