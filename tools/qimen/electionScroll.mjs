import { earthGodLabel } from "./electionGods.mjs";
import { periodEnd } from "./election.mjs";
import { portrait } from "./portrait.mjs";
import {
  electionPurpose,
  electionNames,
  renovationDay,
  departurePlan,
  verifySelection,
} from "./electionItems.mjs";
import { ELEMENTS, generates } from "../../shared/bazi/constants.ts";
import { outerStems } from "../../shared/bazi/yinHidden.ts";
import { compass, stemMark } from "../../shared/qimenFace.ts";
import {
  doorPhase,
  symbolStyle,
  godInk,
  phaseInk,
} from "../../shared/qimenInk.ts";

// 题签、联文取门及所生五行。九宫内部始终按各符号本身的五行着色。
const tones = {
  金: { ink: "#ab7b00", deep: "#926806", pale: "#fff1c0" },
  水: { ink: "#154b91", deep: "#163f78", pale: "#e8eff6" },
  木: { ink: "#167354", deep: "#14563e", pale: "#e0eee3" },
  土: { ink: "#a45228", deep: "#76351d", pale: "#f7e4cf" },
  火: { ink: "#c22e22" },
};
const printInk = Object.fromEntries(
  Object.entries(phaseInk).map(([phase, color]) => [color, tones[phase].ink])
);
const symbolInk = s => printInk[symbolStyle(s).color];

// 对联是本宫星神取象的题辞。用下联收平声，上联收仄声，不反过来参与择吉。
// 每项依次为开、休、生。天蓬取北斗，天柱取玉柱，天任取山，九地取厚土。
const starLines = {
  蓬: ["北斗垂光临玉户", "北斗垂光澄夜水", "北斗回春苏沃野"],
  任: ["重岭开屏迎远客", "远岫藏云留鹤宿", "青山凝露滋新笋"],
  冲: ["春雷破晓开新路", "雷收云散千山静", "春雷一动千畦绿"],
  辅: ["文星焕彩开书阁", "书窗听雨消尘虑", "文星化雨滋桃李"],
  英: ["朝霞铺锦迎宾客", "夕照归山浮暖玉", "朝阳入谷催新蕊"],
  芮: ["芳草铺阶迎贵客", "细雨初收芳草润", "沃野迎春苏百谷"],
  柱: ["玉柱擎天扶广厦", "玉柱涵云凝静气", "玉柱承梁安广厦"],
  心: ["天心朗照开新境", "月映天心尘虑尽", "天心布暖催春信"],
};
const deityLines = {
  值符: ["紫气盈庭纳众贤", "紫气绕庭安寸心", "紫气临庭发万枝"],
  太阴: ["明月临窗照客归", "明月临溪洗俗尘", "月华润物发新枝"],
  六合: ["和风满座结良朋", "和风过竹送清凉", "和风拂野长嘉禾"],
  白虎: ["白虎巡关护远行", "白虎归林卧翠微", "白虎守仓护岁丰"],
  玄武: ["玄武分波引客舟", "玄武潜渊养静神", "玄武引泉润良田"],
  九地: ["厚土承基筑华堂", "大地无声纳百川", "厚土含春育嘉禾"],
  九天: ["长风万里送云帆", "长天映水洗尘心", "甘霖遍野润桑麻"],
};
// 横批沿用题联的开、休、生次序。上题取本宫星象，下题取神意，不随预览时间改变。
const starTitles = {
  蓬: ["奇门开泰", "星河入梦", "北斗回春"],
  任: ["群山开道", "云归远岫", "山川毓秀"],
  冲: ["春雷启户", "雷收云静", "春雷动地"],
  辅: ["文星照户", "书窗听雨", "文星化雨"],
  英: ["朝霞映户", "晚照含山", "朝晖满谷"],
  芮: ["芳庭迎客", "芳庭雨霁", "沃野含春"],
  柱: ["玉柱承天", "玉柱凝辉", "栋梁挺秀"],
  心: ["天心开朗", "天心映月", "天心布暖"],
};
const deityTitles = {
  值符: ["紫气盈庭", "紫气凝香", "紫气新生"],
  太阴: ["明月临门", "清辉满院", "月露滋兰"],
  六合: ["和气致祥", "和风入怀", "百谷丰登"],
  白虎: ["雄关迎瑞", "清风护院", "五谷盈仓"],
  玄武: ["万象呈祥", "静水流深", "甘泉润物"],
  九地: ["厚土承福", "大地安宁", "万物丰成"],
  九天: ["长风送帆", "碧空如洗", "甘霖遍野"],
};
const dragonLines = ["青龙回首启金门", "青龙回首卧清波", "青龙回首布甘霖"];
export function scrollTheme(cell) {
  const { door, star, god, sky, ground } = cell;
  if (
    !["开", "休", "生"].includes(door) ||
    !Object.hasOwn(starLines, star) ||
    !Object.hasOwn(deityLines, god)
  )
    throw Error("横卷需要三吉门及完整的本宫星神");
  const primary = doorPhase[door],
    secondary = ELEMENTS.find(e => generates(primary, e));
  // 只认本宫主干。讲义中亦写作“青龙返首”，卷面依本次选题用“回首”。
  const dragon = sky[0] === "戊" && ground[0] === "丙";
  const index = "开休生".indexOf(door);
  const upper = starLines[star][index];
  const lower = (dragon ? dragonLines : deityLines[god])[index];
  const title = [starTitles[star][index], deityTitles[god][index]];
  return { primary, secondary, upper, lower, dragon, title };
}

const clean = s =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const brush = "STXingkai,Xingkai SC,KaiTi";
const kai = "KaiTi,STKaiti,Kaiti SC";
const song = "Songti SC,SimSun,Noto Serif CJK SC";
function text(x, y, value, size, ink, font = kai, spacing = 0, weight = 0) {
  const stroke = weight
    ? ` stroke="${ink}" stroke-width="${(size * weight).toFixed(3)}" stroke-linejoin="round"`
    : "";
  const content = Array.isArray(value)
    ? value
        .map(([part, color]) => `<tspan fill="${color}">${clean(part)}</tspan>`)
        .join("")
    : clean(value);
  return `<text x="${x}" y="${y}" fill="${ink}" text-anchor="middle" font-family="Times New Roman,${font},${song},serif" font-size="${size}" letter-spacing="${spacing}"${stroke}>${content}</text>`;
}
const column = (x, y, word, size, color, gap, font) =>
  Array.from(word, (ch, i) => text(x, y + i * gap, ch, size, color, font)).join(
    ""
  );
function corners(x, y, w, h, color, k = 1, occupied = []) {
  return [
    [x, y, 1, 1],
    [x + w, y, -1, 1],
    [x, y + h, 1, -1],
    [x + w, y + h, -1, -1],
  ]
    .filter((_, i) => !occupied[i])
    .map(
      ([a, b, s, t]) =>
        `<path transform="translate(${a} ${b}) scale(${s * k} ${t * k})" stroke="${color}" stroke-width="2.4" fill="none" d="M0 82V0H82 M10 55V10H55 V21H34V34H21V55Z M0 34H22V22H0 M34 0V21H22V0 M64 0v10h17"/>`
    )
    .join("");
}
const rim = {
  1: [300, 629],
  8: [-22, 508],
  3: [-22, 308],
  4: [-22, 108],
  9: [300, -12],
  2: [622, 108],
  7: [622, 308],
  6: [622, 508],
};
const order = [4, 9, 2, 3, 5, 7, 8, 1, 6];

function palaceContent(board, n, selected, primary) {
  if (n === 5) return text(149, 168, board.center, 30, symbolInk(board.center));
  const c = board.cells[n],
    chief = n === board.chief;
  // 四角依次为左上禽、右上空、左下寄干与右下主干的刑墓。角纹让位给盘面文字。
  const occupied = selected
    ? [
        chief,
        c.void,
        c.ground[1] && stemMark(c, c.ground[1]),
        stemMark(c, c.ground[0]),
      ]
    : [];
  let content = selected
    ? `<rect x="2" y="2" width="196" height="196" fill="${primary.pale}" stroke="${primary.deep}" stroke-width="4"/>${corners(8, 8, 184, 184, primary.deep, 0.39, occupied)}<rect x="55" y="129" width="90" height="48" rx="5" fill="#fffdf5" stroke="${primary.deep}" stroke-width="1.5"/>`
    : "";
  const mark = (x, y, glyph) =>
    glyph ? "\n" + text(x, y, glyph, 21, "#bd2526") : "";
  content += text(100, 45, c.god, 30, printInk[godInk[c.god]]);
  if (chief)
    content +=
      text(28, 43, "禽", 24, symbolInk("禽")) +
      mark(100, 65, stemMark(c, "甲") ? "墓" : "");
  if (c.void)
    content +=
      '<circle cx="161" cy="34" r="10" fill="none" stroke="#4c5659" stroke-width="1.9"/>';
  for (const [pair, symbol, word, y] of [
    [c.sky, c.star, "天" + c.star, 101],
    [c.ground, c.door, c.door + "门", 165],
  ]) {
    content += text(
      100,
      y,
      word,
      selected && y === 165 ? 35 : 32,
      symbolInk(symbol)
    );
    if (y === 165 && c.pressure) content += mark(100, 188, "迫");
    Array.from(pair).forEach((stem, i) => {
      const x = i === 0 ? 170 : 29;
      content +=
        text(x, y, stem, 32, symbolInk(stem)) +
        mark(x, y + 23, stemMark(c, stem));
    });
  }
  return content;
}

function boardArt(
  board,
  target,
  primary,
  transform = "translate(161 308) scale(1.10666667)"
) {
  const inner = order
    .map(
      (n, i) =>
        `<g transform="translate(${(i % 3) * 200} ${Math.floor(i / 3) * 200})" data-palace="${n}">${palaceContent(board, n, n === target, primary)}</g>`
    )
    .join("");
  const hidden = outerStems(board)
    .map(({ n, text: word }) => {
      const [x, y] = rim[n];
      const vertical = n !== 1 && n !== 9;
      return `<g data-rim="${n}">${vertical ? column(x, y - (word.length - 1) * 12, word, 24, "#574f41", 25) : text(x, y, word, 24, "#574f41")}</g>`;
    })
    .join("");
  const horse = Object.values(board.cells).find(x => x.horse);
  const corner = { 4: [-22, -12], 2: [622, -12], 8: [-22, 629], 6: [622, 629] }[
    horse?.n
  ];
  return `<g transform="${transform}" data-target="${target}">
  <g stroke="#ab976c" fill="#fffdf5"><rect x="-49" y="-49" height="698" width="698" stroke-width="1.55"/>
  <rect x="-43" y="-43" height="686" width="686" stroke-width=".7"/><rect width="600" height="600" stroke-width="1.7"/>
  <path d="M200 0v600M400 0v600M0 200h600M0 400h600"/></g>
  ${inner}${hidden}${corner ? text(...corner, "马", 25, "#ba392c") : ""}</g>`;
}

// 保留青绿横卷山形。曲线按固定坐标生成，打印与屏幕共用同一份矢量图。
function landscape() {
  const ridges = [
    ["#d1dacb", 4.4763, 3.0031, 5.0701],
    ["#a5b99e", 3.6165, 1.3543, 6.8756],
    ["#789788", 3.9045, 0.4601, 4.5163],
    ["#4e746d", 6.4719, 4.3493, 4.593],
    ["#214c4d", 4.4077, 1.897, 0.5808],
  ];
  return ridges
    .map(([fill, a, b, c], i) => {
      const points = [];
      for (let x = -6; x < 1707; x += 4) {
        const y =
          950 +
          (250 * i) / 5.2 +
          250 *
            (1 - 0.11 * i) *
            (0.254 +
              0.137 * Math.sin(x / 105 + a) +
              0.062 * Math.sin(x / 43 + b) +
              0.028 * Math.sin(x / 16 + c) +
              0.013 * Math.sin(x / 6 + b));
        // 右侧宜事最多三行。山形从九宫右缘起平滑降低，保留左侧原景。
        const t = Math.min(1, Math.max(0, (x - 840) / 220));
        const scale = 1 - 0.45 * t * t * (3 - 2 * t);
        points.push([x, 1200 - (1200 - y) * scale]);
      }
      const path = d =>
        points
          .map(
            ([x, y]) => x + "," + Math.round(y + d * (2 + Math.sin(x / 55 + b)))
          )
          .join(" ");
      return `<polygon points="${path(0)} 1697,1200 0,1200" fill="${fill}" stroke="#ebe6ba"/>${[1, 3, 5, 7, 9].map(k => `<polyline points="${path(k)}" fill="none" stroke="#ebe6ba" stroke-width=".6" opacity=".39"/>`).join("")}`;
    })
    .join("");
}
const mountains = landscape();
function cloud(x, y, k) {
  return `<path transform="translate(${x} ${y}) scale(${k})" stroke="#b78b29" stroke-width="1.7" stroke-linecap="round" fill="none" d="M-140 6H8c31 0 32-35 8-35C2-29-5-10 9-9C21-7 21-20 14-20 M-193 16H72c22 0 23-29 6-29C67-13 63 1 74 1 M-93-6H-43c-13-23 22-41 32-20 5 13-10 18-14 8 M-55 27H152 M-70 40H58 M-106 40H-87 M111 16H156"/>`;
}

// 同一方可能有几项用途。只从顿号后断开，优先少行，再尽量平衡每行。
function purposeLines(value, limit, maxRows) {
  const cuts = Array.from(value.matchAll(/、/g), m => m.index + 1);
  for (let count = 1; count <= maxRows; count++) {
    function fit(start, left) {
      if (value.length - start > limit * left) return null;
      if (left === 1) return [value.slice(start)];
      const ideal = start + (value.length - start) / left;
      const choices = cuts
        .filter(n => n > start && n - start <= limit)
        .sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal));
      for (const n of choices) {
        const rest = fit(n, left - 1);
        if (rest) return [value.slice(start, n), ...rest];
      }
      return null;
    }
    const lines = fit(0, count);
    if (lines) return lines;
  }
  throw Error("适用事项超出版面，请核对用途");
}

export function pairedStyle(item) {
  if (item.pattern === "青龙回首") return "red";
  if (item.pattern === "重诈") return "fan";
}

export function electionScroll(
  row,
  period,
  item,
  style = "landscape",
  fromTime
) {
  if (style === "paired") style = pairedStyle(item);
  if (!["landscape", "red", "fan"].includes(style))
    throw Error("请重新选择版式");
  verifySelection(row, period, item);
  if (item.topic === "renovation" && item.askedAt !== fromTime)
    throw Error("装修开工须按本次问时重选");
  const board = period.board;
  const c = board.cells[item.n];
  const theme = scrollTheme(c);
  const { primary, secondary, upper, lower, title } = theme;
  const main = tones[primary],
    next = tones[secondary],
    ink = next.deep;
  const [year, month, day] = row.date.split("-");
  const date = year + " 年 " + Number(month) + " 月 " + Number(day) + " 日";
  const stamp =
    date +
    " · 北京时间 " +
    period.start +
    " – " +
    periodEnd(row.date + "T" + period.start) +
    "（不含结束时刻）";
  const four = board.pillars.map((p, i) => p + "年月日时"[i]).join("　");
  const { label: hourNote } = board.hourGod;
  const pillars = hourNote ? four + "　" + hourNote : four;
  const direction = compass[c.n];
  const pair = [
    [c.sky[0], symbolInk(c.sky[0])],
    ["加", ink],
    [c.ground[0], symbolInk(c.ground[0])],
  ];
  const { headline: pattern, secondary: subpattern } = electionNames(c, item);
  // 九宫和题联保留原局天盘神。地盘神仅用于内部判格，卷面只保留修造提醒。
  const gods = ["天盘" + c.god, earthGodLabel(c.earthGod)].filter(Boolean);
  const key = [["天" + c.star + "　", ink], ...pair];
  const route = departurePlan(period, item, row.date, fromTime).short;
  const purpose = electionPurpose(period, item);
  const limit = renovationDay(period, item);
  const lines = limit
    ? [purpose, limit]
    : style === "landscape"
      ? purposeLines(purpose, 19, 3)
      : purposeLines(purpose, 25, 2);
  // 单张和合印都会把图名写入带标签 PDF，同方同题联也须读得出本张时段和宜事。
  const label = clean(
    [
      direction + c.door + "门",
      stamp,
      purpose,
      limit,
      hourNote,
      ...gods,
      pattern,
      subpattern,
      route,
    ]
      .filter(Boolean)
      .join("，")
  ).replaceAll('"', "&quot;");
  if (style !== "landscape")
    return portrait({
      style,
      cell: c,
      theme,
      main,
      next,
      day: stamp,
      label,
      pillars,
      hourNote,
      direction,
      dirColor: tones[c.phase].ink,
      gods,
      pattern,
      subpattern,
      purposes: lines,
      route,
      stems: pair,
      drawBoard: (x, y, width) =>
        boardArt(
          board,
          item.n,
          main,
          `translate(${x} ${y}) scale(${width / 698}) translate(-300 -300)`
        ),
      text,
      column,
      corners,
      kai,
      song,
      brush,
    });
  const baseline = lines.length === 1 ? 1015 : lines.length === 2 ? 976 : 959;
  const size = Math.min(
    29,
    Math.floor(505 / Math.max(...lines.map(s => s.length))) - 1
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1697 1200" width="1697" height="1200" role="img" aria-label="${title.join(" · ")}　${label}" data-scroll-title="${title.join("-")}" data-theme="${primary}${secondary}" lang="zh-CN">
 <rect width="1697" height="1200" fill="#f2f1e6"/>${mountains}
 <g fill="none" stroke="#ad842b"><rect x="36" y="36" width="1625" height="1128" stroke-width="2"/><rect x="45" y="45" width="1607" height="1110"/></g>
 ${corners(47, 47, 1603, 1106, "#ad842b")}
 ${text(493, 143, stamp, 29, ink, song)}
 ${text(493, 203, pillars, 30, main.deep, kai, 3)}
 ${boardArt(board, item.n, main)}
 <path d="M1033 123h71m382 0h71" stroke="#bf942e" stroke-width="2"/><path d="M1105 123l7 -5 7 5 -7 5zm366 0l7 -5 7 5 -7 5z" fill="#bf942e"/>
 ${text(1302, 147, title[0], 68, main.ink, brush, 14, 0.014)}
 ${text(1303.5, 284, title[1], 115, next.ink, brush, 17, 0.014)}
 <rect x="1562" y="191" width="42" height="76" fill="#ad392e" rx="6"/><rect x="1566" y="195" width="34" height="68" fill="none" stroke="#fdf3d3" stroke-width="1.6" rx="4"/>
 ${column(1583, 224, c.name[0] + "吉", 26, "#fff7de", 31, "STLiti,LiSu,SimSun")}
 ${cloud(1078, 350, 0.47)}${cloud(1513, 914, 0.49)}
 <g data-line="upper">${column(1600, 461, upper, 52, ink, 74)}</g><g data-line="lower">${column(1001, 461, lower, 52, ink, 74)}</g>
 <circle cx="1325" cy="628" r="250" fill="${next.pale}"/>
 <circle cx="1325" cy="628" r="241" stroke="#b9913b" stroke-width="2.2" fill="none"/>
 ${text(1325, 495, direction.split("").join(" ") + " 方", 32, tones[c.phase].ink, song, 7)}
 ${text(1325, 655, c.door + "门", 164, main.ink, brush, 0, 0.018)}
 ${text(1325, 710, gods.join("　·　"), 29, ink, song, 1)}
 ${text(1325, 751, key, 30, ink)}
 <g data-pattern="true">${text(1325, 797, pattern, 37, main.deep, brush, 2)}
 ${subpattern ? text(1325, 834, subpattern, 24, ink, kai, 1) : ""}</g>
 <g data-purpose="true">${lines.map((s, i) => text(1325, baseline + 37 * i, s, size, ink, song, 1)).join("")}</g>
 <rect x="316" y="1060" width="1068" height="66" rx="6" fill="#fffaf0" stroke="#ba9a5e"/>
 <g data-departure="true">${text(850, 1104, route, 29, ink, song, 1)}</g>
 </svg>`;
}
