// 印本不展示内部复核。候选支只做冲穿等复查，不按颜色或方位自动推荐。
function short(s) {
  return s
    .replaceAll("穿（害）", "穿")
    .replaceAll("須看條件", "（须看条件）")
    .replaceAll("與", "与")
    .replaceAll("沖", "冲")
    .replaceAll("時", "时")
    .replaceAll("運", "运");
}
export function bridgeView({ table, hits }, escape) {
  const line = (name, values) =>
    values.length
      ? "<p><b>" + name + "</b>　" + escape(values.join("、")) + "</p>"
      : "";
  const route = row =>
    row.path + " · " + row.group + "（" + row.by.join("、") + "）";
  const body = hits
    .map(h => {
      const checks = h.checks
        .flatMap(d => [...d.reasons, ...d.connections])
        .map(short);
      return (
        '<section class="joint-topic"><h4>' +
        escape(h.title) +
        "</h4>" +
        line("通关路径", [route(h.row)]) +
        line("原局做功", h.controlsKill) +
        line("原局同气地支", h.branches) +
        line("同气透干", h.visible) +
        line("另见合冲", h.links) +
        line("候选支复核", checks) +
        line("实务参考", [h.action]) +
        "</section>"
      );
    })
    .join("");
  return (
    '<details class="stem-bridges"><summary>八字五合 · 通关复核　' +
    escape([...new Set(hits.map(h => h.row.pair))].join("、")) +
    "</summary>" +
    "<p>先看合的作用。相生路径不作合化，也不抵消原有的冲、穿、克。同一字被运年同合只核一次实际结果。</p>" +
    body +
    "<details><summary>按日主查五组路径</summary>" +
    table.map(row => line(row.pair, [route(row)])).join("") +
    "</details></details>"
  );
}
