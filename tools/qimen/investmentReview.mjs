import { paymentPanel } from "./paymentRecord.mjs";
import { relation } from "./chart.mjs";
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
const original = c =>
  c?.purpose === "question" && c.method === "yinpan" && !c.manual && c.time;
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

// W27 ¶1276 的“临玄蛇”看天乙所在宫的八神。单列此项，不改变五格口径。
const repaymentLinks = {
  我生: "天乙生值符",
  我克: "天乙克值符",
  生我: "值符生天乙",
  克我: "值符克天乙",
  同宫: "天乙与值符同宫",
  比和: "天乙与值符比和",
};
function repaymentLink(debtor, lender) {
  const link = relation(debtor.n, lender.n);
  const label = repaymentLinks[link];
  if (link !== "我生") return label + "。";
  const limit = ["玄武", "腾蛇"].includes(debtor.god)
    ? "天乙临" + debtor.god + "，催收可能受阻。"
    : "";
  return label + "。" + limit + "按 W27 ¶1276，还须核对天乙的天盘干旺衰。";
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
      repaymentLink(debtor, lender) +
      (limits.length ? limits.join("，") + "。" : "") +
      (risk || limits.length ? "本次不以吉论。" : "不能据此认定本金能收回。"),
  };
}

// W02 第223段单独读日、月、时，不借用值符、天乙的落宫或断语。
export function repaymentPillars(c) {
  if (!original(c) || c.purpose !== "question") return null;
  const [month, day, hour] = c.pillars.slice(1).map(p => c.locate(p[0]));
  const debtor = c.cells[month];
  const resistance = relation(month, day) === "我克" && debtor.god === "白虎";
  const rows = [
    ["日干", day],
    ["月干", month],
    ["时干", hour],
  ];
  const marks = [...new Set([day, month, hour])].flatMap(n => {
    const cell = c.cells[n],
      limits = palaceLabels(n, cell, c.chief);
    return limits.length ? [cell.name + "宫见" + limits.join("、")] : [];
  });
  return {
    rows,
    resistance,
    vacant: debtor.void,
    detail: [
      "日干看借出方，月干看欠款方，时干看还款事项。",
      marks.length ? marks.join("，") + "。" : "",
      debtor.void ? "月干落空，先核对是否已联系上对方。" : "",
      resistance ? "月干宫克日干宫且临白虎，留意对方回应是否强硬。" : "",
      "分别核对对方回复、约定还款日和实际到账记录。盘面不能确定对方去向、偿付能力或到账日期。",
    ].join(""),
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
  if (repayment)
    box.after(
      paymentPanel(
        r.c,
        "repayment",
        v.seats.map(([label, n]) => [n, label])
      )
    );
  const extra = r.data.repaymentPillars;
  if (!repayment || !extra) return;
  const panel = document.createElement("details"),
    heading = document.createElement("summary"),
    body = document.createElement("p");
  panel.id = "repaymentPillars";
  heading.textContent = "面测自问 · 另看日、月、时干";
  body.textContent = extra.detail;
  panel.append(
    heading,
    reviewBoard(
      r.c,
      "借出方、欠款方与还款事项",
      extra.rows.map(([label, n]) => [n, label])
    ),
    body
  );
  box.after(panel);
}
