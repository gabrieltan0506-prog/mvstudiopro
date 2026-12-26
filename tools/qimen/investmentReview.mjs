import { capitalAndSales } from "../../shared/bazi/yinBusiness.ts";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { names } from "./patternBook.mjs";
import { patternConditions } from "./patternConditions.mjs";
import { reviewBoard } from "./reviewBoard.mjs";

// W22 ¶960–965 取资本和利润。破财提醒来自实务口授，不能反推为原书投资结论。
// 天盘戊可以寄宫。格局另按同宫天地盘主干，不能由寄干拼出。
const caution = {
  乙辛: "留意钱款流失。",
  丙庚: "留意已投入的钱款难以收回。",
  庚戊: "本金可能被占住，难以收回。",
  戊庚: "钱已付出，周转可能受阻。",
  戊辛: "留意资金接续受阻。",
};
const original = c => c?.method === "yinpan" && !c.manual && c.time;
function readSeats(c, seats) {
  return [...new Set(seats.map(([, n]) => n))].map(n => {
    const cell = c.cells[n];
    const pair = cell.sky[0] + cell.ground[0];
    const role = seats
      .filter(([, n]) => n === cell.n)
      .map(([label]) => label)
      .join("、");
    const pattern = names[pair][0][0];
    const cloud =
      pair === "乙辛" &&
      patternConditions(c, cell.n).some(v => v.name === "云遁");
    const risk = Object.hasOwn(caution, pair);
    const description =
      role +
      "在" +
      cell.name +
      "宫，" +
      (role.includes("资金") && cell.sky[0] !== "戊" ? "天盘戊为寄干，" : "") +
      pair[0] +
      "加" +
      pair[1] +
      "，格名「" +
      pattern +
      "」" +
      (cloud ? "，兼见云遁" : "") +
      "。" +
      (risk ? caution[pair] : "");
    return { n: cell.n, pair, pattern, risk, description };
  });
}

export function investmentReview(c) {
  if (!original(c)) return null;
  const { capital, sales, limitation } = capitalAndSales(c);
  const seats = [
    ["资金", capital.n],
    ["生门", sales.n],
  ];
  const rows = readSeats(c, seats);
  const risk = rows.some(r => r.risk);
  return {
    seats,
    rows,
    risk,
    title: risk ? "投资复盘 · 留意破财之象" : "投资复盘 · 资金与利润",
    detail:
      rows.map(r => r.description).join("") +
      limitation +
      (risk
        ? "按本次取法，破财风险偏高，不以吉论。"
        : "未见所查五格，不能据此推定盈利。"),
  };
}

// W22 ¶1028–1031、W27 ¶1271–1273。天乙取值符现宫本位星转到的宫。
// 星与原宫地盘主干同转，含寄坤时也只追原宫主干，不用值使代替天乙。
export function repaymentReview(c) {
  if (!original(c)) return null;
  const lender = c.cells[c.chief];
  const debtor = c.cells[c.locate(lender.ground[0])];
  const seats = [
    ["债主", lender.n],
    ["欠款人", debtor.n],
  ];
  const rows = readSeats(c, seats);
  const risk = rows.some(row => row.risk);
  const limits = rows.flatMap(({ n }) => {
    const cell = c.cells[n];
    const marks = palaceLabels(n, cell, c.chief);
    return marks.length ? [cell.name + "宫见" + marks.join("、")] : [];
  });
  return {
    seats,
    rows,
    risk,
    title: "借出款回收 · 债主与欠款人",
    detail:
      "债主取值符，欠款人取天乙（" +
      lender.name +
      "宫本位星天" +
      debtor.star +
      "）。" +
      rows.map(r => r.description).join("") +
      (limits.length ? limits.join("，") + "。" : "") +
      (risk || limits.length ? "本次不以吉论。" : "不能据此认定本金能收回。"),
  };
}

export function bindInvestmentReview(root, r, focus) {
  const repayment = r.data.repayment;
  const v = repayment ?? r.data.investment;
  if (!v) return;
  const lead = root.querySelector(".lead");
  const box = document.createElement("div");
  box.id = repayment ? "repaymentReview" : "investmentReview";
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
      repayment ? "借出款回收 · 原问事盘" : "投资复盘 · 原问事盘",
      v.seats.map(([label, n]) => [n, label])
    )
  );
  lead.querySelector(".act").before(box);
}
