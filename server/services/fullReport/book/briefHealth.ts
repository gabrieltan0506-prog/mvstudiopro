import { bookLimits } from "./limits";
import type { Report } from "../report";
import { escapeText as e, label, type Page } from "./page";

const topics: Record<string, [string, string, string]> = {
  diet: [
    "飲食",
    "飲食有節制",
    "外食加一份蔬菜，醬汁另放。限鉀者勿自行改用含鉀代鹽。",
  ],
  sleep: [
    "作息",
    "固定起床時間",
    "輪班按主睡眠安排。若經常難入睡或睡足仍疲倦，帶紀錄求醫。",
  ],
  activity: [
    "運動",
    "量力散步",
    "能安全運動的成人，每週至少 150 分鐘中等強度有氧活動，另做至少兩天肌力訓練。",
  ],
  stress: [
    "情志",
    "留意情緒變化",
    "壓力持續影響生活時，找醫護或心理專業人員。",
  ],
  heat: ["炎熱", "—", "天熱先找休息處。已有醫囑限制飲水，先請醫護確認做法。"],
  cold: [
    "寒冷",
    "避寒保暖",
    "受寒後若說話含糊或意識混亂，立即呼叫急救，移至暖處。",
  ],
  foodSafety: [
    "食安",
    "—",
    "易腐食品離開冷藏或保溫後，兩小時內冷藏。環境超過攝氏 32 度時縮至一小時。",
  ],
  infection: [
    "感染",
    "—",
    "有呼吸道症狀便先留家休息。若呼吸困難，立即呼叫急救。",
  ],
  sun: [
    "防曬",
    "—",
    "紫外線指數達 3 即防曬。找樹蔭、穿遮蔽衣物，裸露處用防曬品。",
  ],
  screening: [
    "篩檢",
    "—",
    "大腸癌篩檢按所在地與病史個別評估。便血應儘快就醫，勿等篩檢。",
  ],
  vaccination: [
    "接種",
    "—",
    "流感疫苗按當季指引核實。曾嚴重過敏或病情達中度以上，先告知接種人員。",
  ],
};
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
  const medical = prevention.topics
    .map(t => {
      const u = topics[t.id];
      if (!u) throw Error("預防題名缺漏");
      if (limits.limited && t.id === "activity")
        return row(
          [e(u[0]), "—", "先記下活動需要協助的時段，有醫囑時依醫囑安排。"],
          "topic-activity"
        );
      if (limits.suppressed && t.id === "diet")
        return row(
          [e(u[0]), e(u[1]), "先核對可用食材。" + e(t.seekCare)],
          "topic-diet"
        );
      return row([e(u[0]), e(u[1]), e(u[2])], "topic-" + t.id);
    })
    .join("");
  const care = (id: string) => {
    const t = prevention.topics.find(s => s.id === id);
    if (!t) throw Error("求助資料缺漏");
    return e(t.seekCare);
  };
  pages.push({
    part: "Ⅴ",
    id: "medical",
    title: "日常調養與現代預防",
    body:
      lead(
        "身體不適請儘早到正規醫療機構就醫，由醫生評估。急症立即呼叫當地急救。"
      ) +
      label("中西醫對照", "如有不適，以醫護人員評估為準") +
      table("med", ["問題", "傳統調養", "成人預防與求助時機"], medical) +
      label("需要即時處理", "依當地急救指示行動") +
      '<div class="bh-alert">' +
      care("activity") +
      "<br>" +
      care("heat") +
      "</div>" +
      note(
        "「—」表示所選《素問》篇章未涵蓋該項指引。飲食如有過敏或醫囑限制，請按個人需要調整。食材分開處理，煮熟再吃。"
      ),
  });
  return pages;
}
export const briefHealthStyle = `
.fr .bh-table {margin-top:2mm; border-bottom:.3mm solid #b99770}
.fr .bh-row {display:grid; align-items:center; gap:2.2mm; line-height:1.42; font-size:10.5pt; padding:2.15mm 1.8mm; border-top:.2mm solid #dcc9b6}
.fr .bh-row>div:first-child{color:var(--ink);font-weight:600}
.fr .bh-row:nth-child(even){background:#f8eee6}
.fr .bh-table .bh-head{background:#e6eeeb;border-top:.6mm solid var(--dai);color:var(--dai);font-weight:600}
.fr .bh-med .bh-row{grid-template-columns:13mm 28mm 1fr}
.fr .bh-alert{border-left:.8mm solid var(--ink);background:#faeee4;line-height:1.5;padding:2mm 3mm}
.fr .bh-note{margin-top:3mm;font-size:10pt;line-height:1.55}
`;
