import { symbolInk } from "../../../../shared/qimenInk";
import { yinPractice } from "../../../../shared/qimenPractice";
import type { Report } from "../report";
import { escapeText as e, glyphs, type Page } from "./page";
import { lastDay } from "./month";

const symbols = (s: string) =>
  e(s).replace(
    /[离兑阴阳冲辅开伤惊腾]/g,
    c => "離兌陰陽沖輔開傷驚騰"["离兑阴阳冲辅开伤惊腾".indexOf(c)]
  );

const colored = (name: string, star = false) =>
  `<span data-symbol="${e(name)}" style="color:${symbolInk(name)};font-weight:650">${star ? "天" : ""}${symbols(name)}${star ? "" : "門"}</span>`;
// 与会员阅读共用签发时的生时局和运段。年柱两个字分别标宫，不用问事盘覆盖原局。
export function birthPages(d: Report): Page[] {
  const birth = d.years[0]?.birthReading;
  if (!birth?.grid) return [];
  const g = birth.grid;
  function at(n: number) {
    const cell = g.cells.find(c => c.n === n);
    if (!cell) throw Error("生時盤缺宮");
    return symbols(cell.name);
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
      const marks = [c.void && "空", c.horse && "馬", c.pressure && "門迫"]
        .filter(Boolean)
        .join(" ");
      if (c.n === 5)
        return `<div class="bg-center"><b>${symbols(g.dun)}遁${g.ju}局</b><div>中五　${e(c.ground)}寄坤</div><div>上南　下北</div></div>`;
      return `<div class="bg-cell${flags ? " bg-focus" : ""}"><div><b>${at(c.n)}</b><span>${flags}</span></div><div>${symbols(c.god)}　${colored(c.star, true)}${g.method === "yinpan" && c.n === g.chief ? " " + colored("禽", true) : ""}　${colored(c.door)}</div><div><span>天 ${glyphs(c.sky)}　地 ${glyphs(c.ground)}</span><strong>${marks}</strong></div></div>`;
    })
    .join("");
  const rows = d.years.flatMap(y => {
    if (
      !y.birthReading ||
      y.birthReading.grid.method !== g.method ||
      y.birthReading.grid.ju !== g.ju ||
      y.birthReading.grid.dun !== g.dun ||
      y.birthReading.grid.pillars.join() !== g.pillars.join()
    )
      throw Error("歲運與生時盤不符");
    return y.birthReading.rows.map(r => {
      const p = r.palaces;
      const active = p.luck
        .map((n, i) => glyphs(r.active[i]) + "落" + at(n))
        .join("、");
      const step =
        r.active === r.luck
          ? "月柱代運"
          : glyphs(r.luck) + (r.early ? "進氣" : "運");
      return `<tr><td>${glyphs(y.pillar)}</td><td>${e(r.start)} 至 ${lastDay(r.endExclusive)}</td><td>${step} · ${active}</td><td>${glyphs(y.pillar[0])}落${at(p.yearStem)}　${glyphs(y.pillar[1])}落${at(p.yearBranch)}</td></tr>`;
    });
  });
  const natal = d.analysis.cards.map(c => c.pillar);
  const same = natal.join() === g.pillars.join();
  const guide =
    g.method === "yinpan"
      ? '<div class="bg-guide">' +
        yinPractice["zh-Hant"]
          .map(line => "<div>" + e(line) + "</div>")
          .join("") +
        "</div>"
      : "";
  const body = `<div class="birth-sheet">
  <div class="bg-head"><b>八字四柱　${natal.map(glyphs).join("　")}</b><span>${e(birth.name)}</span></div>
  <div>奇門四柱　${g.pillars.map(glyphs).join("　")}　${same ? "與八字同柱" : "交時或換日規則不同，兩組分列"}</div>
  <div>${e(birth.rules)}值符在${at(g.chief)}，值使在${at(g.gate)}。</div>
  <div class="bg-board">${board}</div>
  <div class="bg-key">天、地分列天盤干與地盤干。空為旬空，馬為驛馬。日干看本人，時干與日干分讀。</div>
  <table><thead><tr><th>流年</th><th>起訖日期</th><th>運段與當令字</th><th>流年干支落宮</th></tr></thead><tbody>${rows.join("")}</tbody></table>
  <div class="bg-key">固定出生局，按八字交運日期分段。流年按立春換年，同年兩行表示年內換段。落宮供對照，不改八字評分。</div>${guide}</div>`;
  return [
    { id: "birth-grid", part: "Ⅲ", title: "生時奇門九宮　·　八字與歲運", body },
  ];
}

export const birthStyle = `
.birth-sheet{font-size:10.4pt;line-height:1.52;color:var(--ink,#253631);font-variant-numeric:tabular-nums}
.bg-guide{margin-top:2mm;border-top:1px solid var(--main,#765232);padding:1.7mm 0 0;font-size:9.9pt;line-height:1.49}
.bg-guide div:first-child{color:var(--deep,#374d45);font-weight:600}
.bg-head,.bg-cell>div{display:flex;align-items:baseline;justify-content:space-between}
.bg-head{font-size:12.2pt;color:var(--deep,#374d45);border-bottom:1px solid var(--main,#806a42);margin-bottom:1.3mm;padding-bottom:1.4mm}
.bg-board{display:grid;grid-template-columns:repeat(3,1fr);gap:.5mm;background:var(--main,#796640);padding:.5mm;margin:3mm 0 1.5mm}
.bg-cell,.bg-center{background:#fffaf0;padding:2.2mm 3mm;font-size:10.6pt;line-height:1.56}
.bg-cell b,.bg-center b{font-size:13.5pt}
.bg-cell>div:first-child span,.bg-cell strong{color:var(--deep,#763b23);font-size:9.1pt;font-weight:600}
.bg-cell.bg-focus{background:var(--wash,#f4e9d0)}
.bg-center{background:var(--deep,#374d45);color:#fffaf0;text-align:center}
.bg-key{font-size:9.8pt;line-height:1.55}
.birth-sheet table{border-collapse:collapse;margin:2.6mm 0 1.8mm;width:100%;font-size:9.6pt;text-align:center}
.birth-sheet th{color:white;background:var(--deep,#374d45);font-weight:500}
.birth-sheet td,.birth-sheet th{padding:1.1mm .5mm}
.birth-sheet tr:nth-child(even){background:var(--wash,#f4e9d0)}
`;
