import { patternReview } from "./patternReview.mjs";
import { patternConditions } from "./patternConditions.mjs";
import { names, additional } from "./patternBook.mjs";
import { stemPairs } from "./combinations.mjs";
import { coloredStems } from "../../shared/qimenInk.ts";

const sources =
  "W35《开悟之门》、W36《神奇之门》为他书。秘指《奇门遁甲秘笈大全》卷二，旨四、旨五指《奇门旨归》卷四、卷五。W15 与 W22 同文，W27 含课堂讨论。";
const context = {
  戊丙: "卷面采用“青龙回首”。原讲义在投资语境下谈此组合，仍须另核事项、门方与全盘。W22 ¶1077、W15 ¶1909。",
  丙戊: "天盘丙、地盘戊。与戊加丙分向，参照 W27 ¶932。W15 ¶1911 与 W22 ¶1079 次序有异。",
  庚丁: "“金屋藏娇”是 W35 ¶530 的拟名。择吉另查取用宫天盘主干庚，寄干与主干分开。",
  庚庚: "干对同字。星伏吟、门伏吟另按全盘核对，本次择吉任一伏吟均不取。",
  辛戊: "戊加辛才叫青龙折足。W21 ¶214、W26 ¶532 是同一安葬例，不能据此选沟通吉时。",
  己乙: "本次择吉不取，天盘寄己与地盘乙也要查。",
  壬癸: "另有一条异名仅留校勘稿。",
};
const normalize = s =>
  s
    .replace(/[加+＋\s]/g, "")
    .replaceAll("龍", "龙")
    .replaceAll("頭", "头")
    .replaceAll("門", "门")
    .replaceAll("傷", "伤")
    .replaceAll("飛", "飞")
    .replaceAll("鳥", "鸟")
    .replaceAll("時", "时")
    .replaceAll("轉", "转")
    .replaceAll("隨", "随")
    .replaceAll("鳳", "凤")
    .replaceAll("臨", "临");
export function findNames(query, scope = "all") {
  const q = normalize(query);
  const pairs =
    scope === "extra"
      ? []
      : Object.entries(names).map(([pair, items]) => ({ pair, items }));
  const extra =
    scope === "pairs"
      ? []
      : additional.map(item => ({ pair: "", items: [item] }));
  return [...pairs, ...extra].filter(({ pair, items }) =>
    normalize([pair, ...items.flat()].join("｜")).includes(q)
  );
}
export function palacePairs(c, n) {
  if (c.method !== "yinpan" || !c.cells[n] || n === 5) return [];
  const cell = c.cells[n];
  return stemPairs(cell).map((pair, i) => {
    const a = Math.floor(i / cell.ground.length),
      b = i % cell.ground.length;
    return {
      pair,
      items: names[pair],
      label: (a ? "天寄" : "天盘") + " · " + (b ? "地寄" : "地盘"),
    };
  });
}
function entry({ pair, items, label }, text) {
  const [primary, ...other] = items;
  return (
    '<div class="row pattern-item" data-pair="' +
    pair +
    '">' +
    (label ? "<small>" + label + "</small><br>" : "") +
    "<b>" +
    (pair ? coloredStems(pair[0]) + "加" + coloredStems(pair[1]) + "　" : "") +
    text(primary[0]) +
    "</b><br><small>" +
    text(primary[1]) +
    "</small>" +
    other
      .map(
        ([alias, ref]) =>
          "<div>又名 " +
          text(alias) +
          "<br><small>" +
          text(ref) +
          "</small></div>"
      )
      .join("") +
    (context[pair] ? "<p>" + text(context[pair]) + "</p>" : "") +
    "</div>"
  );
}
function reviewRows(c, n, text) {
  const review = patternReview(c, n);
  return ["本宫", "全盘", "异文待核"]
    .map(scope => {
      const rows = review.filter(v => v.scope === scope);
      if (!rows.length) return "";
      return (
        '<div class="row" data-review="' +
        scope +
        '"><b>' +
        scope +
        "</b>" +
        rows
          .map(
            v =>
              "<p><strong>" +
              text(v.name) +
              "</strong><br>" +
              text(v.why) +
              "<br><small>" +
              text(v.ref) +
              "</small></p>"
          )
          .join("") +
        "</div>"
      );
    })
    .join("");
}
export function palaceNames(c, n, text) {
  const rows = palacePairs(c, n);
  if (!rows.length) return "";
  const hits = patternConditions(c, n);
  const cell = c.cells[n];
  const compared = hits.length
    ? '<div class="row"><b>同宫对照 · 主干</b><p>' +
      text(
        cell.sky[0] +
          "加" +
          cell.ground[0] +
          " · " +
          cell.door +
          "门 · " +
          cell.god +
          " · " +
          cell.name +
          "宫"
      ) +
      "</p>" +
      hits
        .map(
          v =>
            '<div data-condition="' +
            text(v.name) +
            '">' +
            text(v.name) +
            "　<small>" +
            text(v.ref) +
            "</small></div>"
        )
        .join("") +
      "<small>按讲义逐项比对，只列吻合条件，不替代问事判断。</small></div>"
    : "";
  return (
    '<details class="palace-names"><summary>天地盘格名 · ' +
    rows.length +
    " 组</summary>" +
    compared +
    reviewRows(c, n, text) +
    rows.map(row => entry(row, text)).join("") +
    "<small>天盘在前，地盘在后。暗干不配对。" +
    sources +
    "按王氏 W09 ¶189–190，不能单凭格名断吉凶。</small></details>"
  );
}
export function bindPatternBook(root, text) {
  const input = root.querySelector("input"),
    scope = root.querySelector("select");
  const info = root.querySelector("[role=status]"),
    list = root.querySelector("#patternItems");
  function show() {
    if (!root.open) return;
    const rows = findNames(input.value, scope.value);
    info.textContent = rows.length
      ? rows.length + " 条"
      : "未找到，请换一个干对或格名";
    list.innerHTML = rows.map(row => entry(row, text)).join("");
  }
  root.querySelector(".books").textContent = sources;
  root.ontoggle = show;
  root.oninput = show;
}
