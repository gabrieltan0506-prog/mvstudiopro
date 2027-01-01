import { outlines } from "./dragonLines.mjs";
const gold = "#e4bc68",
  light = "#ffe5a6";
const n = x => Math.round(x * 100) / 100,
  rad = Math.PI / 180,
  pol = (x, y, r, ang) => [
    n(x + r * Math.cos(ang * rad)),
    n(y + r * Math.sin(ang * rad)),
  ],
  rep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
const tr = (arg, s, att = "") =>
    '<g transform="' + arg + '" ' + att + ">" + s + "</g>",
  at = (x, y, s, a = 1, b = a, angle = 0) =>
    tr(
      "translate(" +
        x +
        " " +
        y +
        ") rotate(" +
        angle +
        ") scale(" +
        a +
        " " +
        b +
        ")",
      s
    );
const attr = (fill, c, sw, op) =>
  ' fill="' +
  fill +
  '" stroke="' +
  c +
  '" stroke-width="' +
  sw +
  '" opacity="' +
  op +
  '"';
const path = (d, f = "none", c = "none", sw = 1, o = 1) =>
  '<path d="' +
  d +
  '" ' +
  attr(f, c, sw, o) +
  ' stroke-linejoin="round" stroke-linecap="round"/>';
const rect = (x, y, w, h, f = "none", c = "none", sw = 1, r = 0, o = 1) =>
  '<rect x="' +
  x +
  '" y="' +
  y +
  '" width="' +
  w +
  '" height="' +
  h +
  '" rx="' +
  r +
  '" ' +
  attr(f, c, sw, o) +
  "/>";
const circ = (x, y, r, f = "none", c = "none", sw = 1, o = 1) =>
  '<circle cx="' +
  x +
  '" cy="' +
  y +
  '" r="' +
  r +
  '" ' +
  attr(f, c, sw, o) +
  "/>";
const line = (x, y, u, v, c, sw = 1, alpha = 1) =>
  path("M" + [x, y] + " L" + [u, v], "none", c, sw, alpha);
const diamond = (x, y, w, c) =>
  path(
    "M" + [x - w, y] + "l" + [w, -w] + " " + [w, w] + " " + [-w, w] + "z",
    c
  );
const cloud = (x, y, scale, c, flip = false) =>
  at(
    x,
    y,
    rep(3, i =>
      path(
        "M-166 " +
          (7 + i * 8) +
          "h" +
          (178 - i * 15) +
          "c54 0 60 -67 21 -67c-31 0 -40 46 -16 46c17 0 22 -20 7 -22",
        "none",
        c,
        1.5
      )
    ) +
      path(
        "M-211 7h66m65 -12h-50c-17 0 -21 -27 -4 -27s15 17 6 17M-91 -13c-2 -40 49 -43 49 -9M-107 37h229c31 0 35 -31 14 -31s-21 22 -8 21M-46 48h107M86 48h25M56 24h34c-6 -35 35 -47 54 -24M54 13q-13 -32 27 -44",
        "none",
        c,
        1.6
      ),
    flip ? -scale : scale,
    scale
  );
function crest(x, y, r, c, N = 8, f = "none") {
  const leaf = path(
    "M0 -38 C14 -27 16 -15 0 -6C-16 -15 -14 -27 0 -38Z M0 -29 Q7 -18 0 -11Q-7 -18 0 -29",
    f,
    c,
    1.05
  );
  return at(
    x,
    y,
    circ(0, 0, 46, "none", c, 1.35) +
      circ(0, 0, 43, "none", c, 0.8) +
      rep(N, i => tr("rotate(" + (360 * i) / N + ")", leaf)) +
      circ(0, 0, 4, c),
    r / 46
  );
}
function frame(w, h, d, c, stroke = 1) {
  return rect(d, d, w - 2 * d, h - 2 * d, "none", c, stroke);
}

const dragon = (cx, cy, w, c, mirror = false, width = 1.18) => {
  const scale = w / 638;
  return (
    '<g data-dragon="c2" stroke="' +
    c +
    '" fill="none" stroke-linejoin="round" stroke-linecap="round" transform="translate(' +
    cx +
    " " +
    cy +
    ") scale(" +
    (mirror ? -scale : scale) +
    " " +
    scale +
    ') translate(-330 -281)">' +
    outlines
      .map(
        ([d, sw, alpha]) =>
          '<path d="' +
          d +
          '" stroke-width="' +
          n(sw * width) +
          '" opacity="' +
          alpha +
          '"/>'
      )
      .join("") +
    "</g>"
  );
};
function foldingFan(theme) {
  const B = theme.deep,
    C = theme.ink,
    k = "#927137",
    p = "#fbf9ef";
  let b = rect(0, 0, 1200, 1697, "#f2f7f7");
  const lotus = (x, y, s = 1) =>
    at(
      x,
      y,
      rep(9, i =>
        tr(
          "rotate(" + (i - 4) * 20 + ")",
          path("M0 0Q-21 -32 0 -67Q23 -32 0 0", p, B, 1.7) +
            path("M0 -7Q-13 -35 0 -58Q11 -37 0 -7", C, B, 1) +
            line(0, -9, 0, -49, p, 1)
        )
      ) + crest(0, 0, 18, B, 8, p),
      s
    );
  const edge = bottom =>
    rep(11, i => {
      if (bottom && i > 1 && i < 9) return "";
      let x = 85 + i * 103;
      return (
        path(
          "M" +
            [x - 48, 0] +
            "q24 -39 48 0t48 0M" +
            [x - 48, 4] +
            "q24 39 48 0t48 0",
          "none",
          B,
          1
        ) + crest(x, 2, 16, B, 7, p)
      );
    });
  b +=
    at(0, 47, edge(false)) +
    at(0, 1646, edge(true)) +
    frame(1200, 1697, 19, B, 3) +
    frame(1200, 1697, 26, C, 1);
  for (const x of [34, 1166]) b += line(x, 84, x, 1613, C, 1.1);
  const pivot = [600, 724],
    point = (r, u) => pol(...pivot, r, u - 90);
  function wedge(r, R, u, v, fc, c, sw, op = 1) {
    return path(
      "M" +
        point(r, u) +
        "L" +
        point(R, u) +
        "A" +
        [R, R] +
        " 0 0 1 " +
        point(R, v) +
        "L" +
        point(r, v) +
        "A" +
        [r, r] +
        " 0 0 0 " +
        point(r, u) +
        "Z",
      fc,
      c,
      sw,
      op
    );
  }
  const arc = (r, c, sz = 1) =>
    path(
      "M" + point(r, -55) + "A" + [r, r] + " 0 0 1 " + point(r, 55),
      "none",
      c,
      sz
    );
  b += wedge(311, 629, -55, 55, B, B, 3);
  for (let i = 0; i < 23; i++) {
    let ang = -55 + i * 5;
    b +=
      line(...point(85, ang), ...point(316, ang), k, 8) +
      line(
        ...point(85, ang),
        ...point(316, ang),
        i % 2 ? "#dbc69c" : "#f4ddaa",
        5
      );
    if (i < 22)
      b += wedge(
        311,
        628,
        ang,
        ang + 5,
        i % 2 ? B : "#b6dbf8",
        gold,
        0.7,
        i % 2 ? 0.24 : 0.12
      );
  }
  for (const r of [315, 321, 594, 600, 620, 626])
    b += arc(r, gold, r === 620 ? 2 : 1);
  b += rep(43, i => diamond(...point(610, -52.5 + 2.5 * i), 3.1, light));
  b += path("M525 672Q600 736 675 672L652 659Q600 691 548 659Z", B, k, 1);
  b += crest(600, 651, 32, B, 9, p);
  b +=
    dragon(301, 356, 201, light, true, 1.36) +
    dragon(899, 356, 201, light, false, 1.36);

  b += cloud(194, 544, 0.6, C) + cloud(1006, 544, 0.6, C, true);
  for (const x of [145, 1055]) {
    b += lotus(x, 950, 0.88) + at(x, 1555, lotus(0, 0, 0.88), 1, -1);
    b +=
      line(x - 53, 1021, x - 53, 1475, C, 1) +
      line(x + 53, 1021, x + 53, 1475, C, 1);
  }
  return b;
}
export function portrait({
  style,
  cell,
  theme,
  main,
  next,
  day,
  label,
  pillars,
  hourNote,
  direction,
  dirColor,
  gods,
  pattern,
  subpattern,
  purposes,
  route,
  stems,
  drawBoard,
  text,
  column,
  corners,
  kai,
  song,
  brush,
}) {
  const fan = style === "fan";
  const multi = purposes.length > 1;
  const { upper, lower, primary, secondary } = theme;
  const title =
    fan && cell.door === "开" ? ["一扇春光", "万里前程"] : theme.title;
  const red = "#983022",
    dark = "#782416",
    goldInk = "#926806";
  const ink = fan ? next.deep : dark;
  const heading = y =>
    text(402, y, title[0], 83, ink, brush, 5, 0.014) +
    circ(600, y - 30, 5, goldInk) +
    text(798, y, title[1], 83, ink, brush, 5, 0.014);
  const couplets = (x, y, size, gap, color) =>
    '<g data-line="upper">' +
    column(1200 - x, y, upper, size, color, gap, kai) +
    '</g><g data-line="lower">' +
    column(x, y, lower, size, color, gap, kai) +
    "</g>";
  const gate = (y, size, color) =>
    text(600, y, cell.door + "门", size, color, brush, 4, 0.018);
  const info = [["天" + cell.star + "　", next.deep], ...stems];
  let b;
  if (fan) {
    const fanTone =
      primary === "金" ? { deep: "#143f74", ink: "#436f9c" } : main;
    b =
      foldingFan(fanTone) +
      gate(314, 144, primary === "金" ? "#ffe093" : main.pale) +
      text(600, 380, direction + "方", 37, "#fff3ce", song, 7);
    b +=
      heading(788) +
      text(600, 852, day, 28, ink, song) +
      text(600, 900, pillars, 29, goldInk, kai, hourNote ? 1 : 3);
    b +=
      rect(
        multi ? 282 : 270,
        927,
        multi ? 636 : 660,
        multi ? 636 : 660,
        "#fffdf5",
        ink,
        2
      ) +
      drawBoard(600, multi ? 1245 : 1257, multi ? 621 : 645) +
      couplets(145, 1030, 54, 77, ink);
    b +=
      text(226, 610, gods[0], 29, ink, song, 1) +
      (gods[1] ? text(976, 610, gods[1], 29, ink, song, 1) : "") +
      text(226, 658, info, 31, ink, kai, 1) +
      '<g data-pattern="true">' +
      text(976, 658, pattern, 34, main.deep, brush, 1) +
      (subpattern ? text(976, 693, subpattern, 24, ink, kai, 1) : "") +
      "</g>";
  } else {
    b =
      rect(0, 0, 1200, 1697, "#fbf3de") +
      frame(1200, 1697, 36, red, 2) +
      frame(1200, 1697, 45, red, 2) +
      corners(47, 47, 1106, 1603, red);
    for (const x of [138, 1062]) {
      b +=
        rect(x - 60, 124, 120, 1448, red, goldInk, 2) +
        rect(x - 52, 132, 104, 1432, "none", light);
      for (const y of [211, 1486]) b += crest(x, y, 33, light);
    }
    b +=
      couplets(138, 385, 72, 161, "#fff7df") +
      heading(222) +
      text(600, 310, day, 26, ink, song) +
      text(600, 384, pillars, 30, ink, kai, hourNote ? 1 : 3);
    b +=
      drawBoard(600, 795, 707) +
      text(600, 1191, gods.join("　·　"), 29, ink, song, 1) +
      text(600, 1246, direction + "方", 35, dirColor, song, 5) +
      cloud(359, 1252, 0.63, goldInk) +
      cloud(841, 1252, 0.63, goldInk, true);
    b +=
      dragon(313, 1370, 156, "#ac7c1b", true, 1.24) +
      dragon(887, 1370, 156, "#ac7c1b", false, 1.24) +
      gate(1440, 168, main.ink);
    b +=
      '<g data-pattern="true">' +
      text(
        600,
        subpattern ? 1497 : 1535,
        [...info, ["　·　" + pattern, main.deep]],
        32,
        ink,
        kai,
        1
      ) +
      (subpattern ? text(600, 1531, subpattern, 24, ink, kai, 1) : "") +
      "</g>";
  }
  const start = fan ? (multi ? 1593 : 1615) : multi ? 1570 : 1583;
  const routeY = fan ? 1657 : multi ? 1636 : 1628;
  b +=
    '<g data-purpose="true">' +
    purposes
      .map((s, i) =>
        text(600, start + 32 * i, s, multi ? 25 : 27, ink, song, 1)
      )
      .join("") +
    '</g><g data-departure="true">' +
    text(600, routeY, route, 23, ink, song, 0) +
    "</g>";
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1697" width="1200" height="1697" data-format="' +
    style +
    '" data-orientation="portrait" role="img" aria-label="' +
    title.join(" · ") +
    "　" +
    label +
    '" data-scroll-title="' +
    title.join("-") +
    '" data-theme="' +
    primary +
    secondary +
    '" lang="zh-CN">' +
    b +
    "</svg>"
  );
}
