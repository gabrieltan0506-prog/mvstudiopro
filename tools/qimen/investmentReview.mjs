import { capitalAndSales } from "../../shared/bazi/yinBusiness.ts";
import { names } from "./patternBook.mjs";
import { patternConditions } from "./patternConditions.mjs";
import { reviewBoard } from "./reviewBoard.mjs";

// W22 ¶960–965 取资本和利润。破财提醒来自实务口授，不能反推为原书投资结论。
// 天盘戊可以寄宫。格局另按同宫天地盘主干，不能由寄干拼出。
const caution = new Set(["乙辛", "丙庚"]);
export function investmentReview(c) {
  if (c?.method !== "yinpan" || c.manual || !c.time) return null;
  const { capital, sales, limitation } = capitalAndSales(c);
  const seats = [
    ["资金", capital.n],
    ["生门", sales.n],
  ];
  const rows = [...new Set([capital, sales])].map(cell => {
    const pair = cell.sky[0] + cell.ground[0];
    const role = seats
      .filter(([, n]) => n === cell.n)
      .map(([label]) => label)
      .join("、");
    const pattern = names[pair][0][0];
    const cloud =
      pair === "乙辛" &&
      patternConditions(c, cell.n).some(v => v.name === "云遁");
    const risk = caution.has(pair);
    const description =
      role +
      "在" +
      cell.name +
      "宫，" +
      (cell === capital && cell.sky[0] !== "戊" ? "天盘戊为寄干，" : "") +
      pair[0] +
      "加" +
      pair[1] +
      "，格名「" +
      pattern +
      "」" +
      (cloud ? "，兼见云遁" : "") +
      (risk ? "。按本次取法，破财风险偏高。" : "。");
    return { n: cell.n, pair, pattern, risk, description };
  });
  const risk = rows.some(r => r.risk);
  return {
    seats,
    rows,
    risk,
    title: risk ? "投资复盘 · 留意破财之象" : "投资复盘 · 资金与利润",
    detail:
      rows.map(r => r.description).join("") +
      limitation +
      (risk ? "" : "所取宫位主干未见乙加辛或丙加庚，不能据此推定盈利。"),
  };
}

export function bindInvestmentReview(root, r, focus) {
  const v = r.data.investment;
  if (!v) return;
  const lead = root.querySelector(".lead");
  const box = document.createElement("div");
  box.id = "investmentReview";
  box.className = "when-pick";
  for (const [label, n] of v.seats) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label + " · " + r.c.cells[n].name + "宫";
    button.setAttribute("aria-controls", "palaceInfo");
    button.onclick = () => focus(n);
    box.append(button);
  }
  lead.querySelector("p").before(
    reviewBoard(
      r.c,
      "投资复盘 · 原问事盘",
      v.seats.map(([label, n]) => [n, label])
    )
  );
  lead.querySelector(".act").before(box);
}
