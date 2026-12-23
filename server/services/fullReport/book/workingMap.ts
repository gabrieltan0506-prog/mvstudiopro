import type { Report } from "../report";
import { escapeText as e, prose, type Page } from "./page";
type Route = [number, number, string, boolean, number];
export type Working = {
  conclusion: string;
  closing: string;
  rows: [string, string, string][];
  paths: Route[];
  captions: string[];
  routines: Record<string, string>;
  triggers?: Record<string, string>;
};
function standard(d: Report) {
  const a = d.analysis,
    steps = a.routes,
    cols = a.cards;
  const at = (s: string) =>
    cols.findIndex(c => c.name === s[0]) + (s[1] === "支" ? 4 : 0);
  const paths: Route[] = [];
  const connect = (i: number, j: number, way: string, index: number) => {
    if (
      (Math.floor(i / 4) === Math.floor(j / 4) || i % 4 === j % 4) &&
      !paths.some(([u, v]) => (u === i && v === j) || (v === i && u === j))
    )
      paths.push([i, j, way, way.includes("合"), index]);
  };
  const rows = steps.map((t, index) => {
    const i = at(t.by),
      j = at(t.to);
    connect(i, j, t.way, index);
    // 官生印後還要接回日干。多條路共用同一段時只畫一條線。
    const viaSeal = t.target === "officer" && t.way === "生";
    if (viaSeal) connect(j, 2, "生", index);
    // 十神已標在圖上，密集表格保留柱位、本字及藏干、庫位等額外資訊。
    const place = (v: string) =>
      steps.length > 5 && !v.includes("庫") ? v.replace(/（[^）]*）/g, "") : v;
    return [
      t.way,
      place(t.by) +
        " → " +
        place(t.to) +
        (viaSeal ? " → 日干" + cols[2].pillar[0] : ""),
      t.result +
        "。" +
        (t.target === "wealth"
          ? "核對交付、分成與到帳。"
          : "先確認誰能拍板、誰須到場。"),
    ];
  });
  for (const l of a.links) {
    if (!l.label.includes("合") || l.positions.length !== 2) continue;
    const [i, j] = l.positions.map(
      (p, k) =>
        cols.findIndex(c => c.name === p) +
        (cols.find(c => c.name === p)?.branch === l.chars[k] ? 4 : 0)
    );
    if (
      i < 0 ||
      j < 0 ||
      i === j ||
      Math.floor(i / 4) !== Math.floor(j / 4) ||
      paths.some(([u, v]) => (u === i && v === j) || (v === i && u === j))
    )
      continue;
    if (
      Math.abs(i - j) > 1 &&
      paths.some(
        ([u, v]) =>
          Math.floor(i / 4) === Math.floor(u / 4) &&
          Math.abs((u % 4) - (v % 4)) > 1
      )
    )
      continue;
    paths.push([i, j, l.label, true, rows.length]);
    const places = l.positions.map(
      (p, k) => p + (i < 4 ? "干" : "支") + l.chars[k]
    );
    rows.push([
      l.label,
      places.join(" 與 ") + (Math.abs(i - j) === 1 ? "相鄰。" : "隔柱。"),
      i % 4 < 2 !== j % 4 < 2
        ? "內外有牽連。把對外承諾與家裡能配合的時間對一次。"
        : "分開確認雙方能承擔的部分，別替他人先答應。",
    ]);
    if (rows.length >= 5) break;
  }
  if (!rows.length)
    rows.push([
      "分看",
      "未見單獨的取財或取官路線",
      "各筆款項、職務按實際約定確認。",
    ]);
  return {
    conclusion: steps.some(t => t.target === "wealth")
      ? "交付前談清驗收與分成，收入看實收，職務看你能決定的事。"
      : "接下職責前先核對權限與人手，對外做的承諾也要留出家裡能配合的時間。",
    closing:
      d.months[0].work.label +
      "。" +
      d.months[0].action.replace(/。$/, "") +
      "。",

    rows,
    paths,
    captions: [
      ...cols.map(c => c.name + "干 · " + c.god),
      ...cols.map(c => c.name + "支 · " + (c.hidden[0]?.god ?? "")),
    ],
  };
}
const number = (i: number) => "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯"[i] ?? String(i + 1);
function chart(d: Report, paths: Route[], captions: string[]) {
  const cards = d.analysis.cards,
    symbols = [...cards.map(c => c.pillar[0]), ...cards.map(c => c.branch)];
  if (captions.length !== 8 || symbols.length !== 8)
    throw Error("做功圖四柱不齊");
  const x = (i: number) => [109, 343, 577, 811][i % 4],
    y = (i: number) => (i < 4 ? 134 : 354);
  const text = (
    x: number,
    y: number,
    t: string,
    size: number,
    fill: string,
    bold = false
  ) =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" fill="' +
    fill +
    '" font-weight="' +
    (bold ? 600 : 400) +
    '" font-size="' +
    size +
    '" text-anchor="middle">' +
    e(t) +
    "</text>";
  const red = "#7c231e",
    ruby = "#b33928",
    teal = "#245946",
    gold = "#91682e",
    blue = "#354f5b",
    ink = "#3a302a";
  const nodes = symbols
    .map((s, i) => {
      const bg = i === 2 ? red : "#fffefb",
        fg = i === 2 ? "#fffaf0" : ink,
        stroke =
          i === 2 ? red : [3, 5, 7].includes(i) ? ruby : i > 3 ? gold : teal;
      return (
        '<rect rx="7" x="' +
        (x(i) - 67) +
        '" y="' +
        (y(i) - 40) +
        '" width="134" height="80" fill="' +
        bg +
        '" stroke="' +
        stroke +
        '" stroke-width="1.6"/>' +
        text(x(i), y(i) - 1, s, 32, fg, true) +
        text(x(i), y(i) + 26, captions[i], captions[i].length > 8 ? 15 : 17, fg)
      );
    })
    .join("");
  const palette = [teal, ruby, blue, gold];
  const markers = palette
    .map(
      (c, i) =>
        '<marker id="wm-tip-' +
        i +
        '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="' +
        c +
        '"/></marker>'
    )
    .join("");
  const lines = paths
    .map(([a, b, name, dashed, n]) => {
      if (!symbols[a] || !symbols[b] || a === b) throw Error("做功圖位置不符");
      const dx = Math.sign(x(b) - x(a)),
        dy = Math.sign(y(b) - y(a)),
        arch = Math.abs(x(b) - x(a)) > 240;
      if (dx && dy) throw Error("做功圖連線跨行");
      const v = a < 4 ? -1 : 1,
        mid = (x(a) + x(b)) / 2;
      const line = arch
        ? "M " +
          x(a) +
          " " +
          (y(a) + 42 * v) +
          " Q " +
          mid +
          " " +
          (y(a) + v * 126) +
          " " +
          x(b) +
          " " +
          (y(b) + 42 * v)
        : "M " +
          (x(a) + 69 * dx) +
          " " +
          (y(a) + 42 * dy) +
          " L " +
          (x(b) - 71 * dx) +
          " " +
          (y(b) - 44 * dy);
      const tone = dashed
          ? arch
            ? 1
            : name.includes("半")
              ? 3
              : 2
          : a === 2 || a === 3
            ? 1
            : 0,
        col = palette[tone];
      return (
        '<path d="' +
        line +
        '" fill="none" stroke="' +
        col +
        '" stroke-width="' +
        (dashed ? 2 : 2.7) +
        '" ' +
        (dashed
          ? 'stroke-dasharray="7 4"'
          : 'marker-end="url(#wm-tip-' + tone + ')"') +
        "/>" +
        text(
          mid + (dy ? 51 : 0),
          arch ? y(a) + (v === 1 ? 112 : -100) : dy ? 244 : y(a) - 17,
          number(n) + " " + name,
          18,
          col,
          true
        )
      );
    })
    .join("");
  return (
    '<svg class="wm-chart" viewBox="0 0 920 488"><defs>' +
    markers +
    '</defs><rect width="454" height="488" fill="#eaf1eb"/><rect x="466" width="454" height="488" fill="#f6e9df"/>' +
    text(90, 37, "家外 · 年 月", 20, teal, true) +
    // 月干與時干的弧線標註位於 x=577，標題應避開該位置。
    text(
      paths.some(([a, b]) => (a === 1 && b === 3) || (a === 3 && b === 1))
        ? 811
        : 558,
      37,
      "家裡 · 日 時",
      20,
      red,
      true
    ) +
    lines +
    nodes +
    "</svg>"
  );
}
export function workingMap(d: Report, custom?: Working): Page {
  const { rows, paths, captions, conclusion, closing } = custom ?? standard(d);
  if (!conclusion || !rows.length || paths.some(p => !rows[p[4]]))
    throw Error("做功圖缺結論或對應動作");
  const table = rows
    .map(([kind, what, why], i) => {
      const split = why.indexOf("。") + 1;
      return (
        '<div class="wm-row"><div>' +
        (paths.some(p => p[4] === i) ? number(i) + " " : "") +
        e(kind) +
        "</div><div>" +
        prose(what) +
        "</div><div><b>" +
        prose(why.slice(0, split)) +
        "</b>" +
        prose(why.slice(split)) +
        "</div></div>"
      );
    })
    .join("");
  return {
    id: "working-map",
    part: "Ⅱ",
    title: "做功　·　路線圖",
    body:
      '<div class="wm-lead">' +
      prose(conclusion) +
      "</div>" +
      chart(d, paths, captions) +
      (rows.length > 5 && !custom
        ? '<div class="wm-table wm-dense">'
        : '<div class="wm-table">') +
      '<div class="wm-row"><div>動作</div><div>你做什麼</div><div>得到什麼　／　難點在哪</div></div>' +
      table +
      "</div>" +
      '<div class="wm-closing"><b>' +
      (custom ? "兩條財路" : "本月安排") +
      "</b>" +
      prose(closing) +
      "</div>",
  };
}
export const workingStyle = `
.wm-lead{padding:2.6mm 3.2mm;margin-bottom:3.2mm;background:#f4e7df;border-left:.65mm solid #9b342a;font-size:11.2pt;line-height:1.55}
.wm-chart{width:100%;display:block;margin:0 auto 4mm}
.wm-row{display:grid;grid-template-columns:25mm 52mm 1fr;line-height:1.5;border-bottom:.2mm solid #ccba97;font-size:10.65pt;background:#fffefa}
.wm-row>div{padding:2.1mm 2mm;align-content:center}.wm-row:nth-child(odd){background:#f6f1e8}.wm-row>div+div{border-left:.17mm solid #d9ceba}
.wm-row>div:first-child{font-weight:600;color:#782720}.wm-row b{color:#215549;font-weight:600}
.wm-row:first-child{background:#79231e;color:white;font-weight:600}.wm-row:first-child>div{color:white;border-color:#a15647}
.wm-dense .wm-row>div{padding:1mm 1.5mm}.wm-dense .wm-row{line-height:1.4}
.map-tight .wm-chart{margin-bottom:2mm}
.map-tight .wm-row>div{padding-block:.7mm}
.wm-closing{border-left:.62mm solid #ab8654;background:#faf3e6;margin-top:3.5mm;padding:2.6mm 3mm;font-size:10.7pt;line-height:1.55}
.wm-closing b{color:#82612a;letter-spacing:1.3pt;margin-right:3mm}
`;
