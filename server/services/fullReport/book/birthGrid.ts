import { matchesBirthLayout } from "../../../../shared/bazi/yinPan";
import { birthHiddenNote, checkedBirthPalaces } from "../engine/birthReading";
import {
  edgeLabels,
  faceCss,
  faceLines,
  horseLabel,
  compass,
} from "../../../../shared/qimenFace";
import { coloredStems } from "../../../../shared/qimenInk";
import type { Report } from "../report";
import { escapeText as e, glyphs, type Page } from "./page";
import { lastDay } from "./month";

const symbols = (s: string) =>
  e(s).replace(
    /[离兑阴阳冲辅开伤惊腾]/g,
    c => "離兌陰陽沖輔開傷驚騰"["离兑阴阳冲辅开伤惊腾".indexOf(c)]
  );

// 与会员阅读共用签发时的生时局和运段。年柱两个字分别标宫，不用问事盘覆盖原局。
export function birthPages(d: Report): Page[] {
  const birth = d.years[0]?.birthReading;
  if (!birth?.grid) {
    if (
      d.years.some(
        ({ birthReading: b }) =>
          b?.grid !== undefined || b?.rows.some(r => r.palaces !== undefined)
      )
    )
      throw Error("生時盤缺年");
    return [];
  }
  const g = birth.grid;
  if (!matchesBirthLayout(g)) throw Error("生時盤與原局不符");
  function at(n: number) {
    const cell = g.cells.find(c => c.n === n);
    if (!cell) throw Error("生時盤缺宮");
    return symbols(compass[n].replace("东", "東"));
  }
  const board = g.cells
    .map(c => {
      const flags = [
        c.n === g.day && "日干",
        c.n === g.hour && "時干",
        c.n === g.gate && "值使",
      ]
        .filter(Boolean)
        .join(" · ");
      if (c.n === 5)
        return `<div data-slot="5" class="bg-center">${coloredStems(c.ground)}</div>`;
      const note = flags;
      return `<div data-slot="${c.n}" class="bg-cell${flags ? " bg-focus" : ""}">${faceLines(c, g.method === "yinpan" && c.n === g.chief, symbols, { traditional: true, yin: g.method === "yinpan" })}${note ? `<span class="qf-note">${note}</span>` : ""}</div>`;
    })
    .join("");
  const rows = d.years.flatMap(y => {
    if (
      !y.birthReading ||
      !y.birthReading.grid ||
      (y.birthReading.grid !== g && !matchesBirthLayout(y.birthReading.grid)) ||
      y.birthReading.grid.method !== g.method ||
      y.birthReading.grid.ju !== g.ju ||
      y.birthReading.grid.dun !== g.dun ||
      y.birthReading.grid.pillars.join() !== g.pillars.join()
    )
      throw Error("歲運與生時盤不符");
    return y.birthReading.rows.map(r => {
      const p = checkedBirthPalaces(g, y.pillar, r.active, r.palaces);
      if (!p) throw Error("歲運落宮與生時盤不符");
      const active = p.luck
        .map((n, i) => glyphs(r.active[i]) + "落" + at(n))
        .join("、");
      const step =
        r.active === r.luck
          ? "月柱代運"
          : (r.early ? "未交，先看" : "") + glyphs(r.luck) + "運";
      return `<tr><td>${glyphs(y.pillar)}</td><td>${e(r.start)} 至 ${lastDay(r.endExclusive)}</td><td>${step} · ${active}</td><td>${glyphs(y.pillar[0])}落${at(p.yearStem)}　${glyphs(y.pillar[1])}落${at(p.yearBranch)}</td></tr>`;
    });
  });
  const natal = d.analysis.cards.map(c => c.pillar);
  const same = natal.join() === g.pillars.join();
  // 第一段的四柱与符使已画在盘中。余段沿用签发文字，勿按裁切后的运段重算。
  const trade = birth.natal.split("\n").slice(1).join(" ");
  const body = `<div class="birth-sheet">
  <div class="bg-head"><b>八字四柱　${natal.map(glyphs).join("　")}</b><span>${e(birth.name)}</span></div>
  <div>奇門四柱　${g.pillars.map(glyphs).join("　")}　${same ? "與八字同柱" : "交時或換日規則不同，兩組分列"}</div>
  <div>${e(birth.rules)}</div>
  <div class="bg-board" data-face="${g.method === "yinpan" ? "yinpan" : "plain"}">${board}${g.method === "yinpan" ? edgeLabels(g) : ""}${horseLabel(g.cells, "馬")}</div>
  <div class="bg-key">星旁為天盤干，門旁為地盤干，左側為寄干。${g.method === "yinpan" ? "外沿為暗干。" + e(birthHiddenNote(g)) : ""}</div>
  <table><thead><tr><th>流年</th><th>起訖日期</th><th>運段與當令字</th><th>流年干支落宮</th></tr></thead><tbody>${rows.join("")}</tbody></table>
  <div class="bg-key">固定出生局，按八字交運日期分段。流年按立春換年，同年兩行表示年內換段。落宮供對照，不改八字評分。</div>${trade ? '<div class="bg-key">' + e(trade) + "</div>" : ""}</div>`;
  return [
    { id: "birth-grid", part: "Ⅲ", title: "生時奇門九宮　·　八字與歲運", body },
  ];
}

export const birthStyle = `
.birth-sheet{font-size:10.4pt;line-height:1.52;color:var(--ink,#253631);font-variant-numeric:tabular-nums}
.bg-head{display:flex;align-items:baseline;justify-content:space-between}
.bg-head{font-size:12.2pt;color:var(--deep,#374d45);border-bottom:1px solid var(--main,#806a42);margin-bottom:1.3mm;padding-bottom:1.4mm}
${faceCss}
.bg-board{margin:1mm auto;font-size:11pt;width:96mm}
.bg-cell,.bg-center{background:#fffaf0}
.bg-cell.bg-focus{background:var(--wash,#f4e9d0)}
.bg-center{background:#f4efdf;color:#1c3547;text-align:center}
.bg-key{font-size:9.8pt;line-height:1.55}
.birth-sheet table{font-family:"Times New Roman","Songti SC","Songti TC","Source Han Serif SC","Noto Serif CJK SC",serif;border-collapse:collapse;margin:2.6mm 0 1.8mm;width:100%;font-size:9.6pt;text-align:center}
.birth-sheet th{color:white;background:var(--deep,#374d45);font-weight:500}
.birth-sheet td,.birth-sheet th{padding:1.1mm .5mm}
.birth-sheet tr:nth-child(even){background:var(--wash,#f4e9d0)}
`;
