import { paymentChart, paymentPanel } from "./paymentRecord.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { relation, ring } from "./chart.mjs";
import { gengParts, patternReview, w27Comparison } from "./patternReview.mjs";
import { compass } from "../../shared/qimenFace.ts";
import { starPhase } from "../../shared/qimenInk.ts";
import {
  STEM_ELEMENT,
  generates,
  controls,
} from "../../shared/bazi/constants.ts";

// W22 ¶1027 仅写地生天。原有主干法与 W12 ¶362、W36 ¶935、1025 的星法分读。
// 所往实方由本人指定，不从座位推算，不遍历推荐。
function vertical(ground, sky) {
  if (ground === sky) return "比和";
  if (generates(ground, sky)) return "地生天";
  if (generates(sky, ground)) return "天生地";
  return controls(ground, sky) ? "地克天" : "天克地";
}

export function loanDirection(c, n) {
  c = paymentChart(c);
  if (!c || !ring.includes(n)) return null;
  const cell = c.cells[n],
    { sky, ground } = cell;
  const stems = vertical(STEM_ELEMENT[ground[0]], STEM_ELEMENT[sky[0]]);
  const feeds = stems === "地生天";
  // 从地盘主干查本位星，天禽仍随值符，不取代转盘主星。
  const home = c.cells[c.locate(ground[0])].star;
  const stars = vertical(starPhase[home], starPhase[cell.star]);
  const harms = palaceLabels(n, cell, c.chief);
  return {
    feeds,
    stems,
    stars,
    harms,
    detail:
      compass[n] +
      " · 地盘" +
      ground[0] +
      "为主，天盘" +
      sky[0] +
      "为客。" +
      "主干" +
      stems +
      "。这是项目按主干复核的结果，W22 第1027段未明指干或星。" +
      (sky.length + ground.length > 2
        ? "同宫有寄干，讲义未明主寄取舍，此处只核主干。"
        : "") +
      "另按星法（W12 第362段、W36 第1025段同类文字），本位天" +
      home +
      starPhase[home] +
      "，天盘天" +
      cell.star +
      starPhase[cell.star] +
      "，" +
      stars +
      "。" +
      (stars === stems ? "两法同象，不重复计算。" : "两法不同，分列待核。") +
      (harms.length ? harms.join("、") + "，不以吉论。" : "") +
      "方位另看，不据此断到账。",
  };
}

// W21 ¶634–639、W22 ¶1022–1027 为同一段讲义。回看原问事盘，不把到款与否转成财项。
const pairs = {
  我生: "符生使",
  克我: "使克符",
  生我: "使生符",
  我克: "符克使",
  同宫: "符使同宫",
  比和: "符使比和",
};
export function loanReview(c) {
  c = paymentChart(c);
  if (!c) return null;
  const a = c.cells[c.chief],
    b = c.cells[c.gate];
  const label = pairs[relation(a.n, b.n)];
  const vacant = [a.void && "值符", b.void && "值使"].filter(Boolean);
  // 原宫同位只列一次。四害限制与两份材料的关系判断分开，保留分歧。
  const harms = [];
  for (const cell of new Set([a, b])) {
    const labels = palaceLabels(cell.n, cell, c.chief);
    if (labels.length) harms.push(cell.name + "宫" + labels.join("、"));
  }
  const limit = harms.length ? harms.join("；") + "，本盘不以吉论。" : "";
  const first = vacant.length
    ? vacant.join("、") + "落空，按受阻看。"
    : label.startsWith("符使")
      ? "本段没有给出这种关系的结论。"
      : ["符生使", "使克符"].includes(label)
        ? harms.length
          ? "本段取" + label + "，本盘另有受阻条件。"
          : "本段列为顺象。"
        : "本段列为受阻。";
  // W27 ¶1262–1268。按用户校正核悖格，股票六式只作对照。
  const dead = a.door === "死";
  const review = patternReview(c, c.chief);
  const geng = gengParts(review);
  const bei = review.find(hit => hit.scope === "本宫" && hit.name === "悖格");
  const second = [
    label === "符生使"
      ? "本段只取符生使，仍要核对符使两宫是否旺。"
      : label === "符使比和"
        ? "本段明确排除比和。"
        : "本段只取符生使，本盘不符合。",
    vacant.length ? "有空亡须另看出空。" : "",
    dead ? "值符临死门，本段另列为受阻。" : "",
    geng.length
      ? "值符宫主干庚加" +
        a.ground[0] +
        "，对应" +
        geng.join("、") +
        "，合看一处庚格候选。值符临庚格是本段限制，口头答应不能当作到账。"
      : "",
    bei
      ? "值符临悖格，" + bei.why + "本段另列为受阻，口头答应不能当作到账。"
      : "",
  ].join("");
  const conflict =
    !vacant.length &&
    (label === "使克符" ||
      (label === "符生使" && (dead || geng.length > 0 || !!bei)));
  return {
    lender: a.n,
    comparison: w27Comparison(c, true),
    borrower: b.n,
    label,
    vacant,
    conflict,
    geng,
    dead,
    title: "借款复盘 · " + label,
    detail:
      "值符在" +
      a.name +
      "宫，代表出借方。值使" +
      b.door +
      "门在" +
      b.name +
      "宫，代表借款方。" +
      limit +
      (conflict ? "两份材料取舍不同，待审定。" : "") +
      "W21、W22 同文，" +
      first +
      "W27 第九期笔记，" +
      second,
  };
}

// 个人空亡依所问人是否在场参看另一宫，借贷仍以符使原宫取用。
export function loanRoles({ roles, positions, data }) {
  const { focus, mode } = roles;
  const me = positions[0];
  const { vacant, lender, borrower } = data.loan;
  const personal =
    mode +
    "问事，" +
    focus.label +
    (focus.present ? "在场" : "不在场") +
    "，取" +
    focus.stem +
    (focus.stem === "甲" ? "随值符" : "") +
    "落" +
    me.base.name +
    (me.base.void ? "宫逢空" : "宫不空") +
    (me.n === me.dest
      ? "。"
      : "，" + me.method + "参看" + me.cell.name + "宫。");
  const parties =
    vacant.length === 2
      ? "值符和值使均空"
      : vacant.length === 1
        ? "仅" + vacant[0] + "落空"
        : "值符和值使均不空";
  const link =
    lender === borrower
      ? "符使同宫，不能当作符生使。"
      : me.n !== me.dest && [lender, borrower].includes(me.dest)
        ? "即使个人转入" +
          (me.dest === lender ? "值符" : "值使") +
          "所在宫，也不改变双方原位。"
        : "";
  return (
    personal +
    "借入另查出借方值符、借款方值使的原宫，本盘" +
    parties +
    "。" +
    link
  );
}

export function bindLoanReview(root, r, focus) {
  const v = r.data.loan;
  if (!v) return;
  root.querySelector("#loanRoles").textContent = loanRoles(r);
  const box = document.createElement("div");
  box.className = "when-pick";
  box.id = "loanReview";
  for (const [label, n] of [
    ["出借方 · 值符", v.lender],
    ["借款方 · 值使", v.borrower],
  ]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label + " · " + r.c.cells[n].name + "宫";
    button.setAttribute("aria-controls", "palaceInfo");
    button.onclick = () => focus(n);
    box.append(button);
  }
  const lead = root.querySelector(".lead");
  const board = n =>
    reviewBoard(r.c, "借款复盘 · 原问事盘", [
      [v.lender, "出借方"],
      [v.borrower, "借款方"],
      ...(n ? [[n, "实方"]] : []),
    ]);
  let figure = board();
  lead.querySelector("p").before(figure);
  const label = document.createElement("label"),
    select = document.createElement("select"),
    detail = document.createElement("p");
  label.textContent = "已去的实际方位（选填） ";
  select.id = "loanDirection";
  select.add(new Option("未记录", ""));
  for (const n of ring) select.add(new Option(compass[n], String(n)));
  detail.setAttribute("aria-live", "polite");
  detail.hidden = true;
  select.onchange = () => {
    if (!select.isConnected) return;
    const n = Number(select.value),
      check = loanDirection(r.c, n);
    detail.textContent = check?.detail ?? "";
    detail.hidden = !check;
    const next = board(check ? n : null);
    figure.replaceWith(next);
    figure = next;
    focus(check ? n : v.lender);
  };
  label.append(select);
  const comparison = document.createElement("details");
  comparison.id = "loanComparison";
  const title = document.createElement("summary");
  const matches = v.comparison.filter(row => row.detail).map(row => row.name);
  title.textContent =
    "值符" +
    r.c.cells[v.lender].name +
    "宫 · 六式对照 · " +
    (matches.length ? matches.join("、") : "均未见");
  const explanation = document.createElement("small");
  explanation.textContent =
    "用户实务 · 借用 W27 第 1956 段股票课的“刑格悖格”六式，只查值符原宫。借贷课第 1267 段按悖格校读，依 W22 第 1170 段、W15 第 2002 段另核。六式仅供对照，不据此判断能否获批或到账。";
  const list = document.createElement("ul");
  for (const row of v.comparison) {
    const item = document.createElement("li");
    item.textContent = row.name + "　" + (row.detail ?? "未见");
    list.append(item);
  }
  comparison.append(title, explanation, list);
  lead.querySelector(".act").before(
    box,
    comparison,
    label,
    detail,
    paymentPanel(r.c, "loan", [
      [v.lender, "出借方"],
      [v.borrower, "借款方"],
    ])
  );
}
