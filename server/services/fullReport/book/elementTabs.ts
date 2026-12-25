import type { Report } from "../report";
import { elementOf } from "../engine/structure";
import type { Page } from "./page";

const wheel = ["木", "火", "土", "金", "水"] as const;
const inks = {
  木: ["205347", "e5efe8", "92b7a6", "376352"],
  火: ["682537", "f5eae6", "c49c94", "a33f32"],
  土: ["72502c", "f5edde", "c7ad80", "905a22"],
  金: ["414e5c", "ebeff1", "adb9c0", "52627a"],
  水: ["153850", "e6eef3", "8eaec0", "285574"],
};

// 只使用已经核定的四柱与藏干。没有对应字时只标五行，不补造命盘。
export function elementCycle(d: Report) {
  const { cards, noble, power } = d.analysis;
  const roots = cards.filter(c => c.root).sort((a, b) => b.weight - a.weight);
  const stems = cards.map(c => c.pillar[0]);
  const candidates = [
    ...noble,
    ...power,
    ...cards.filter(c => /印|官/.test(c.god)).map(c => c.pillar[0]),
    ...stems,
    ...cards.map(c => c.branch),
    ...cards.flatMap(c => c.hidden.map(h => h.stem)),
  ];
  const anchor = roots[0]?.branch ?? noble[0] ?? power[0] ?? stems[2];
  const start = wheel.indexOf(elementOf(anchor));
  return wheel.map((_, i) => {
    const el = wheel[(start + i) % 5];
    const mark = i === 0 ? anchor : candidates.find(c => elementOf(c) === el);
    const [tone, fade, edge, deep] = inks[el];
    return { el, mark: mark ?? "", tone, fade, edge, deep };
  });
}
export function elementTabs(d: Report, pages: Page[]) {
  const colors = elementCycle(d);
  // 以章節 ID 定位，不把紙本頁碼寫入鏈接。附加日程仍可回到正文。
  const chapters = [
    "index",
    "working-map",
    "annual",
    "m-" + d.months[0].id,
    "m-" + d.months[12].id,
  ];
  const pos = chapters.map(id => pages.findIndex(p => p.id === id));
  if (pos.some((n, i) => n < 0 || (i > 0 && n <= pos[i - 1])))
    throw Error("五行章節順序不完整");
  const end = pages.findIndex(p => p.id === "medical");
  return (index: number) => {
    const tail = index >= end;
    const active = tail ? 0 : pos.filter(n => n <= index).length - 1;
    const main = colors[active],
      next = colors[(active + 1) % 5];
    const attrs =
      ' data-stage="' +
      main.mark +
      main.el +
      '" style="--main:#' +
      main.tone +
      ";--wash:#" +
      main.fade +
      ";--rule:#" +
      main.edge +
      ";--deep:#" +
      main.deep +
      ";--after:#" +
      next.tone +
      ";--mist:#" +
      next.fade +
      '"';
    const rail =
      '<div class="rail">' +
      colors
        .map(
          (c, k) =>
            '<a class="' +
            (active === k ? "current" : "other") +
            '" href="#' +
            (tail && k === 0 ? "medical" : chapters[k]) +
            '" style="--tone:#' +
            c.tone +
            ";--edge:#" +
            c.edge +
            ";--fade:#" +
            c.fade +
            '"><span>' +
            c.mark +
            "</span><span>" +
            c.el +
            "</span></a>"
        )
        .join("") +
      "</div>";
    return { attrs, rail };
  };
}
export const elementStyle = `
.page.fr[data-stage]{background:linear-gradient(116deg,#fdfbf5 25%,var(--wash) 165%)!important;--ink:var(--main)!important;--dai:var(--after)!important;--zhu:var(--deep)!important;--paper2:var(--wash)!important}
.page.fr[data-stage] .band{width:2.7mm!important;background:linear-gradient(180deg,var(--main) 0 80%,var(--after) 100%)!important}
.page.fr[data-stage] .frame{border-color:var(--rule)!important;outline-color:var(--rule)!important}
.page.fr[data-stage] header{border-color:var(--rule)}
.page.fr[data-stage] header :is(.rn,h1,h2),.page.fr[data-stage] .sub,.page.fr[data-stage] footer>span:last-child,.page.fr[data-stage] .bc-heading,.page.fr[data-stage] .entry b,.page.fr[data-stage] .grid td:first-child{color:var(--main)!important}
.page.fr[data-stage] :is(.intro,.fr-lead:not(.onD),.bc-term .bc-dish,.entry:nth-child(even)){background:var(--wash)!important;color:var(--main)!important;border-color:var(--main)!important}
.page.fr[data-stage] :is(.take,.grid td:last-child,.bc-cue,.bc-term:nth-child(2) .bc-dish){background:var(--mist)!important;color:var(--after)!important;border-color:var(--after)!important}
.page.fr[data-stage] :is(.bc-range,.bc-season,.grid thead th,.yearbar span:not(.hit)){background:var(--main)!important;color:#fff!important}
.page.fr[data-stage] :is(.bc-term:nth-child(2) .bc-season,.grid thead th:last-child){background:var(--after)!important}
.page.fr[data-stage] .grid td:last-child{border-left:.8mm solid #faf9f4!important}
.page.fr[data-stage] .bc-term{border-color:var(--rule)}
.page.fr[data-stage] .fr-lead.onD{background:var(--wash)!important;color:var(--main)!important;border-color:var(--main)!important}
.rail{position:absolute;left:3.8mm;width:6.3mm;top:17mm;display:flex;flex-direction:column;gap:1.6mm;z-index:3}
.rail a{text-decoration:none;display:flex;flex-direction:column;align-items:center;justify-content:center;height:14mm;line-height:1.42;font-size:8pt;font-weight:600;color:var(--tone);border-top:.35mm solid var(--edge);background:var(--fade)}
.rail a.current{background:var(--tone);color:white;height:18mm;border-top:.6mm solid var(--edge)}
`;
