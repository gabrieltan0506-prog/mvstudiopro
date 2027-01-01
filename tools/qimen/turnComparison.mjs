import { stemPairs, wonderControl } from "./combinations.mjs";
import { names } from "./patternBook.mjs";
import { restRestriction } from "./doorDirections.mjs";

function conditions(cell, opposite) {
  return [
    cell.direction + cell.name,
    cell.labels.join("、") || "无四害",
    cell.horse && "马星",
    ...cell.blocks,
    wonderControl(cell)?.name,
    restRestriction(cell),
    "对宫" +
      opposite.direction +
      "（" +
      (opposite.labels.join("、") || "无四害") +
      "）",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function compareRoles(before, after) {
  const same = before.day === before.hour;
  return (same ? ["day"] : ["day", "hour"]).map(key => {
    const a = before.cells[before[key]],
      b = after.cells[after[key]];
    if (
      b.from !== a.n ||
      ["door", "god", "star", "sky", "ground"].some(k => a[k] !== b[k]) ||
      (a.shiftedOuter !== undefined && a.shiftedOuter !== b.shiftedOuter)
    )
      throw Error("转前后宫内符号不一致，请重新试排。");
    const pairs = stemPairs(b).map((pair, i) => {
      const top = i >= b.ground.length,
        bottom = i % b.ground.length !== 0;
      const label = top ? (bottom ? "双寄" : "天寄") : bottom ? "地寄" : "主格";
      return label + pair[0] + "加" + pair[1] + "（" + names[pair][0][0] + "）";
    });
    return {
      role: same ? "日时同宫" : key === "day" ? "日干" : "时干",
      symbols: [
        b.door + "门",
        b.god,
        "天" + b.star,
        ...pairs,
        "暗干" + b.shiftedOuter,
      ].join(" · "),
      from: conditions(a, before.cells[10 - a.n]),
      to: conditions(b, after.cells[10 - b.n]),
    };
  });
}

export function turnComparison(before, after) {
  const detail = document.createElement("details");
  detail.className = "turn-compare";
  function line(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    detail.append(node);
  }
  line("summary", "转前与转后 · 主格、寄格与四害");
  for (const row of compareRoles(before, after)) {
    line("strong", row.role + " · " + row.symbols);
    line("p", "转前　" + row.from);
    line("p", "转后　" + row.to);
  }
  return detail;
}
