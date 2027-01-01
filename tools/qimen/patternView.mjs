import { showHiddenTables } from "./hiddenTables.mjs";
import { hiddenFlight } from "./hiddenFlight.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import {
  hiddenVariants,
  isHiddenRepeat,
  normalHidden,
} from "../../shared/bazi/yinHidden.ts";
import { chart, qimenLabels, qimenMethods, ring } from "./chart.mjs";
import { palaceHarms } from "../../shared/bazi/yinMarks.ts";
import { compass } from "../../shared/qimenFace.ts";
import { gengParts, patternReview, w27Comparison } from "./patternReview.mjs";
import {
  investmentCondition,
  patternConditions,
} from "./patternConditions.mjs";
import { names, additional } from "./patternBook.mjs";
import { stemPairs } from "./combinations.mjs";
import { coloredStems } from "../../shared/qimenInk.ts";

const sources =
  "W35《开悟之门》、W36《神奇之门》为他书。秘指《奇门遁甲秘笈大全》卷二，旨四、旨五指《奇门旨归》卷四、卷五。W15 与 W22 同文，W27 含课堂讨论。";
const stockSource = "W27 ¶1956";
const correctedSource = "W27 ¶1264–1268、1952";
const context = {
  戊丙: "卷面采用“青龙回首”。原讲义在投资语境下谈此组合，仍须另核事项、门方与全盘。W22 ¶1077、W15 ¶1909。",
  丙戊: "天盘丙、地盘戊。与戊加丙分向，参照 W27 ¶932。W15 ¶1911 与 W22 ¶1079 次序有异。",
  庚丁: "“金屋藏娇”是 W35 ¶530 的拟名。择吉另查取用宫天盘主干庚，寄干与主干分开。",
  庚庚: "干对同字。星伏吟、门伏吟另按全盘核对，本次择吉任一伏吟均不取。",
  辛戊: "戊加辛才叫青龙折足。W21 ¶214、W26 ¶532 是同一安葬例，不能据此选沟通吉时。",
  己乙: "本次择吉不取，天盘寄己与地盘乙也要查。",
  壬癸: "另有一条异名仅留校勘稿。",
};
// 只在选中该条时展开来源，不把合称、别名或异文计作另一格。
const readingNotes = new Map([
  [
    "三奇得使",
    [
      "W22 ¶1091–1094 与 W15 ¶1923–1926 同列六组干对。W36 ¶721–725 另提出须与值使门同宫，原作者注明待验。",
      "W35《开悟之门》¶584–585 只看天盘三奇与值使门同宫，不限地盘六仪。本页仍须主干符合六组且值使同宫。只合一项列为异文，不解除四害。",
    ],
  ],
  [
    "玉女守门",
    [
      "W22 ¶1095–1100 与 W15 ¶1927–1932 同列六个时柱，庚午、己卯、戊子、丁酉、丙午、乙卯。",
      "W35《开悟之门》¶586–587 只述值使门遇地盘丁，未列时柱。W36 ¶727 并列六时。本页须值使门临地盘主干丁且时柱相符。仅见地盘寄丁时，保留作对照。",
    ],
  ],
  [
    "天显时格",
    [
      "W22 ¶1103–1108 的日干只见己庚辛壬癸。W15 ¶1935–1940 另列甲乙丙丁戊，与前五干逐一配对，本页按十干核对。",
      "W22 ¶1168 另述伏吟逢天显时的取舍。奇门催运纳吉仍排除伏吟。",
    ],
  ],
  [
    "三奇入墓",
    [
      "W09 ¶1024 记乙在乾，W24 ¶750 记乙在坤，W22 ¶1154 并列乾、坤两说。盘面依第十讲，乙只在坤二论墓。",
      "丙在乾六、丁在艮八。按实务分查天地盘主干与寄干，同宫其他干不随之入墓。",
    ],
  ],
  [
    "时干入墓",
    [
      "W22 ¶1157–1163 载六例。本页与第十讲的入墓表对照，丙戌时丙临乾、丁丑时丁临艮相符。壬辰、癸未、戊戌、己丑四例仅作异文。",
      "戊的墓位另有分歧。W09 ¶1024、W24 ¶750 记乾宫，W21 ¶562 与 W22 ¶950 的求财段记未宫。第十讲六仪论刑，以上异文不改盘面，也不据此判断到账。",
    ],
  ],
  [
    "庚格",
    [
      "合称 · 只合看本宫已有的岁、月、日、时格。同宫多项只标一次，不另计一格。",
      "W22 ¶1143–1146、W15 ¶1975–1978 同文，分别列天盘庚加地盘年、月、日、时干。",
      "W12 ¶408–409 弟子整理，以庚临年月日时为庚格。W36 ¶950 为他书对照。",
      "W27 ¶2360 提醒单用庚不一定准。此处只查主干，不推应期。",
    ],
  ],
  [
    "伏干格",
    [
      "别名 · 与日格同一条件，天盘主干庚加地盘主干日干，不重复计格。",
      "W22 ¶1145、W15 ¶1977 原记日干。W36 ¶782–783 为他书，明列伏干格为日格别名。",
    ],
  ],
  [
    "暗干伏吟",
    [
      "按用户实务，值符、值使盘面同宫就记暗干伏吟，包含寄坤后才同宫。星门全伏另查，奇门催运纳吉不因暗干伏吟单独排除。",
      "主判用 W26 ¶387 旬首入中。W21 ¶20、27–30 时干入中及 W09 ¶3052–3070 常排只作对照。中宫地盘干不变。",
    ],
  ],
  [
    "悖格",
    [
      "W22 ¶1170、W15 ¶2002 记丙加地盘值符、天盘值符加丙，或丙加年、月、日、时干。原盘标记按这条核对。",
      "按用户校正，W27 ¶1267 借贷、¶1952 股票的「背格」均为悖格之误。借入只核值符原宫。",
      "W27 ¶1956 在股票一节合列「刑格悖格」。六式不逐一归作悖格，只在问事阴盘对照。",
    ],
  ],
]);
// 错字只在格名检索中兼容，原课和其他词中的“背”不改。
const forms = new Map(
  "並并 來来 傷伤 儀仪 兇凶 動动 勢势 嬌娇 宮宫 師师 幹干 張张 復复 戰战 戶户 擊击 時时 書书 會会 歡欢 歲岁 熒荧 獄狱 矯矫 祿禄 網网 纏缠 羅罗 義义 華华 蓋盖 蕩荡 見见 記记 詐诈 貴贵 賊贼 轉转 遊游 鄉乡 門门 陰阴 陳陈 陽阳 隨随 雲云 霧雾 靈灵 順顺 顯显 風风 飛飞 騰腾 鳥鸟 龍龙 頭头 鳳凤 臨临"
    .split(" ")
    .map(([from, to]) => [from, to])
);
const normalize = s =>
  s.replace(/[加+＋\s]/g, "").replace(/[一-鿿]/g, ch => forms.get(ch) ?? ch);
// W22 ¶1109–1119、1126–1129、1155–1156，W15 ¶1941–1951、1958–1961、1987–1988。
// 合称只展开子项，不另立判式。干对按原出处独立检索。
const controlled = ["火入水乡", "木入金乡"];
const groups = new Map([
  ["三奇受刑", controlled],
  ["三奇受制", controlled],
  ["三诈", ["真诈", "休诈", "重诈"]],
  ["五假", ["天假", "地假", "人假", "神假", "鬼假"]],
  ["奇仪相合", ["奇合", "仪合"]],
  ["门宫和义", ["门宫和", "门宫义"]],
]);
// 原注供整词反查，仍按天盘、地盘顺序回到原干对，不增格名。
const pairNotes = {
  丙庚: { word: "贼必去", source: "W22 ¶1135、W15 ¶1967、W27 ¶1035" },
  庚丙: { word: "贼必来", source: "W22 ¶1136、W15 ¶1968、W27 ¶1034" },
};
// 同一书号下可以并列单段和段落范围，遇下一书号就重新计。
function cites(source, book, ranges) {
  for (const [, id, list] of source.matchAll(
    /(W\d{2})\s*¶(\d+(?:–\d+)?(?:、\d+(?:–\d+)?)*)/g
  )) {
    if (id !== book) continue;
    for (const part of list.split("、")) {
      const [start, end = start] = part.split("–").map(Number);
      if (ranges.some(([from, to]) => from <= end && start <= to)) return true;
    }
  }
  return false;
}
export function findNames(query, scope = "all") {
  // 只纠正检索输入，口述误字不进格名目录和原课引文。
  const q = normalize(query).replace(
    /[背貝贝]格(?:（原字）|\(原字\))?/g,
    "悖格"
  );
  // 跨卷及含书名的整条出处仍按原文检索，只有同卷段号表达式才拆分。
  const citation = query
    .normalize("NFKC")
    .trim()
    .toUpperCase()
    .match(/^(W\d{2})(?=\s|¶|第)\s*([¶第\d][¶第\d\s、,–—至段-]*)$/);
  const group = groups.get(q);
  // 单查合称中的一项时，仍显示原书条目，落宫只按所查子项。
  const part = /^(合格|贼格|破格|[星门全][伏反]吟?)$/.test(q)
    ? q.replace(/吟$/, "")
    : "";
  const pairs =
    scope === "extra"
      ? []
      : Object.entries(names).map(([pair, items]) => ({ pair, items }));
  const extra =
    scope === "pairs"
      ? []
      : additional.map(item => ({
          pair: "",
          items: [item],
          ...(part && item[0].includes(part) && { part }),
        }));
  const rows = [...pairs, ...extra];
  if (citation) {
    // 查同卷段号或范围。残缺、倒序的范围不能退回格名子串匹配。
    const ranges = [];
    for (const part of citation[2].split(/[、,]/)) {
      const match = part
        .trim()
        .match(/^[¶第]?\s*(\d+)(?:\s*[-–—至]\s*(\d+))?\s*段?$/);
      if (!match) return [];
      const from = Number(match[1]),
        to = Number(match[2] ?? match[1]);
      if (!from || from > to || !Number.isSafeInteger(to)) return [];
      ranges.push([from, to]);
    }
    const matches = source => cites(source, citation[1], ranges);
    // 只查目录卡所列出处，不把校读说明引用的对照段当作该格出处。
    return rows.filter(
      ({ pair, items }) =>
        items.some(([, ref]) => matches(ref)) ||
        (pair &&
          (matches(pairNotes[pair]?.source ?? "") ||
            matches(context[pair] ?? ""))) ||
        (!pair &&
          items[0][0] === "悖格" &&
          (matches(correctedSource) || matches(stockSource)))
    );
  }
  return rows.filter(
    ({ pair, items }) =>
      pairNotes[pair]?.word === q ||
      (!pair &&
        items[0][0] === "悖格" &&
        (q === "刑格悖格" ||
          normalize(stockSource).includes(q) ||
          normalize(correctedSource).includes(q))) ||
      (!pair && group?.includes(items[0][0])) ||
      normalize([pair, ...items.flat()].join("｜")).includes(
        pair ? q : part || q
      )
  );
}
export function palacePairs(c, n) {
  if (c.method !== "yinpan" || c.manual || !c.cells[n] || n === 5) return [];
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
// W27 ¶1956 将六式合列。只按原次序校读，不添入常规落宫或择吉条件。
export function stockPatternRows(c, places) {
  return w27Comparison(c).map(row => {
    if (row.n) places?.add(row.n);
    return row.name + "　" + (row.detail ?? "未见");
  });
}

function entry({ pair, items, label }, text) {
  const [primary, ...other] = items;
  const note = pairNotes[pair];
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
    (!pair && primary[0] === "悖格"
      ? "<br>校正出处 " +
        correctedSource +
        "<br>另查" +
        stockSource +
        " 股票原文「刑格悖格」"
      : "") +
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
    (note
      ? "<p>原注「" +
        text(note.word) +
        "」<br><small>" +
        text(note.source) +
        "</small></p>"
      : "") +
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
// 只对命中的原宫作提示。空亡、门迫属于宫位，主寄干并见时也只写一次。
function patternWarning(c, n) {
  const harms = palaceHarms(n, c.cells[n], c.chief);
  if (!harms.length) return "";
  const reasons = new Set(
    harms.map(({ mark, stem }) =>
      mark === "空亡" || mark === "门迫" ? mark : stem + mark
    )
  );
  return c.cells[n].name + "宫 · 不以吉论（" + [...reasons].join("、") + "）";
}

function investmentNote(c, n) {
  return investmentCondition(c, n)?.name ?? "戊丙为寄干配对，不套用投资例";
}

export function palaceNames(c, n, text, basis) {
  const rows = palacePairs(c, n);
  if (!rows.length) return "";
  const warning = patternWarning(c, n);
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
    '<details class="palace-names"><summary>' +
    basis +
    " · 天地盘格名 · " +
    rows.length +
    " 组" +
    (warning ? '<br><strong class="warn">' + text(warning) + "</strong>" : "") +
    (rows.some(r => r.pair === "戊丙")
      ? "<br><small>" + text(investmentNote(c, n)) + "</small>"
      : "") +
    "</summary>" +
    compared +
    reviewRows(c, n, text) +
    rows.map(row => entry(row, text)).join("") +
    "<small>天盘在前，地盘在后。暗干不配对。" +
    sources +
    "按王氏 W09 ¶189–190，不能单凭格名断吉凶。</small></details>"
  );
}

// 从格名反查同一张主盘，不按暗干配对。全盘状态与版本异文只各列一次。
export function locatePattern(c, row) {
  if (c?.method !== "yinpan" || c.manual || !row) return null;
  const marks = [],
    notes = new Set();
  const group = row.pair ? row.pair[0] + "加" + row.pair[1] : row.items[0][0];
  const title = row.part || group;
  const name = group === "伏干格" ? "日格（原记日干）" : group;
  for (const n of ring) {
    if (row.pair) {
      for (const v of palacePairs(c, n))
        if (v.pair === row.pair) {
          marks.push([n, v.label, 5]);
          if (row.pair === "戊丙")
            notes.add(compass[n] + " · " + investmentNote(c, n));
        }
      continue;
    }
    if (patternConditions(c, n).some(hit => hit.name === name))
      marks.push([n, "主干同宫", 5]);
    const review = patternReview(c, n);
    if (name === "庚格") {
      const grouped = gengParts(review);
      if (grouped.length) {
        const label = grouped.join("、");
        marks.push([n, label, 5]);
        notes.add(
          compass[n] +
            " · 天盘庚加地盘" +
            c.cells[n].ground[0] +
            "，对应" +
            label +
            "。"
        );
      }
      continue;
    }
    for (const v of review) {
      if (v.name !== name || (row.part && !v.parts?.includes(row.part)))
        continue;
      if (v.scope === "本宫") {
        marks.push([n, title === "伏干格" ? "日格" : "本宫", 5]);
        notes.add(compass[n] + " · " + v.why);
      } else {
        const place =
          v.scope === "全盘" || name === "暗干伏吟" ? "" : compass[n] + " · ";
        notes.add(v.scope + " · " + place + v.why);
      }
    }
  }
  // 反查命中宫与点宫一致。兼格仅看原宫主干，其他寄干配对不套用。
  if (!row.pair || row.pair === "乙辛") {
    for (const n of new Set(marks.map(([n]) => n))) {
      if (!patternConditions(c, n).some(hit => hit.name === "云遁")) continue;
      notes.add(
        compass[n] +
          " · " +
          c.cells[n].name +
          "宫主干乙加辛，临" +
          c.cells[n].door +
          "门，兼见云遁与青龙逃走，又见木入金乡（W22 ¶1084、1131、1156）。奇门催运纳吉不取此宫。"
      );
    }
  }
  return { title, marks, notes: [...notes] };
}

// 异文仅供格名校读。只改对照图的外沿和中宫注记，不回写原盘。
export function hiddenComparisons(c) {
  if (
    c.method !== "yinpan" ||
    c.manual ||
    c.cells[1].shiftedOuter !== undefined ||
    !isHiddenRepeat(c)
  )
    return [];
  const { first } = hiddenVariants(c, 5, c.head);
  const same = c.pillars[3][0] === "甲" ? "甲时取旬首" : "时干与旬首同排";
  const versions = [
    {
      title:
        "主判 · W26 旬首入中" +
        (first === c.head ? "（W21 " + same + "）" : ""),
      center: c.head,
      outer: ring.map(n => ({ n, stem: hiddenVariants(c, n, c.head).b })),
    },
  ];
  if (first !== c.head)
    versions.push({
      title: "对照 · W21 时干入中",
      center: first,
      outer: ring.map(n => ({ n, stem: hiddenVariants(c, n, c.head).a })),
    });
  versions.push({
    title: "对照 · W09 常排",
    center: "",
    outer: ring.map(n => ({ n, stem: normalHidden(c, n, true) })),
  });
  return versions;
}

// 两图同一巳时，八宫相同。中格照录，不能把地盘中干补到纸本空格。
export function hiddenEditions() {
  const c = chart("2005-11-18T09:45");
  const [head, hour] = hiddenComparisons(c);
  const normal = ring.map(n => normalHidden(c, n, true));
  const body = ring.map(n => {
    const x = c.cells[n];
    return (
      x.god +
      x.star +
      x.sky +
      x.door +
      x.ground +
      (x.void ? "空" : "") +
      (x.horse ? "马" : "")
    );
  });
  if (
    c.pillars.join("") !== "乙酉丁亥丙午癸巳" ||
    c.dun !== "阴" ||
    c.ju !== 7 ||
    c.chief !== 2 ||
    c.center !== "庚" ||
    hiddenFlight(c)?.gate !== 5 ||
    body.join("/") !==
      "玄武蓬丁休丁/白虎任乙生乙/六合冲壬伤壬/太阴辅辛杜辛/腾蛇英丙景丙空/值符芮癸庚死癸庚空/九天柱戊惊戊/九地心己开己马" ||
    hour?.center !== "癸" ||
    hour.outer.map(x => x.stem).join("") !== "戊庚丙丁己乙辛壬" ||
    head?.center !== "庚" ||
    head.outer.map(x => x.stem).join("") !== "丁乙壬辛丙癸戊己" ||
    normal.join(" ") !== "丁 乙 壬 辛 丙 癸庚 戊 己"
  )
    throw Error("纸图与复排有变");
  const plate = (center, rim) => ({
    chief: c.chief,
    center,
    originalBlankCenter: center === "",
    cells: Object.fromEntries(
      ring.map((n, i) => [n, { ...c.cells[n], shiftedOuter: rim[i] }])
    ),
  });
  return [
    plate(
      "癸",
      hour.outer.map(x => x.stem)
    ),
    plate("", normal),
  ];
}

function showHiddenEditions(result) {
  const panel = document.createElement("details");
  panel.className = "flight-review hidden-sources";
  const title = document.createElement("summary");
  title.textContent = "教材对读 · 2005 年 11 月 18 日癸巳时 · 阴七局";
  panel.append(title);
  function note(text) {
    const p = document.createElement("p");
    p.textContent = text;
    panel.append(p);
  }
  panel.ontoggle = () => {
    if (!panel.open || !panel.isConnected || panel.children.length > 1) return;
    try {
      const [technical, imperial] = hiddenEditions();
      const first = reviewBoard(
        technical,
        "《移星换斗实战技术揭秘》第 210 页",
        []
      );
      const second = reviewBoard(imperial, "《帝王之术》第 188 页", []);
      note(
        "两图同为癸巳时，八宫星门相同。值符在坤二，值使原在中五，寄坤后才同宫。中格照书保留。仅本例复排的地盘中干为庚，不改当前盘。"
      );
      panel.append(first);
      note(
        "书题天禽值符，中格癸，外圈符合 W21 第 20 段的时干入中法。W09 第 3121–3141 段农历栏写 09:10，正文和纸本写 09:45。W21 第 1018–1034 段图标 09:50，中格庚，缺完整外圈，不能单凭庚字判为旬首入中。"
      );
      panel.append(second);
      note(
        "书题天芮值符，只记时辰。中格留白，坤外癸庚双干合常排。依 W26 第 387 段以旬首庚入中，坤外只得癸。两图均按本法标禽随值符，保留书图原排，不改变当前主判。"
      );
      note(
        "W24 第 3277 段、W32 第 3170 段写 10:56 仍列癸巳。按本法 10:55 已换甲午、阴八局，两张书图均不按 10:56 复排。"
      );
    } catch {
      note("纸图与复排未核合，暂停显示对照图。");
    }
  };
  result.append(panel);
}

// 单独门伏吟的图例有两种外圈。这里只对照，不给暗干伏吟新增判式。
export function doorHiddenComparison(c) {
  if (
    c?.method !== "yinpan" ||
    c.purpose !== "question" ||
    c.manual ||
    c.cells[1].shiftedOuter !== undefined ||
    isHiddenRepeat(c) ||
    c.patterns.length !== 1 ||
    c.patterns[0] !== "门伏吟"
  )
    return null;
  return {
    title: "门伏吟对照 · 旬首入中",
    center: c.head,
    outer: ring.map(n => ({ n, stem: hiddenVariants(c, n, c.head).b })),
  };
}

function showFlight(c, result) {
  const check = hiddenFlight(c);
  if (!check) return;
  const panel = document.createElement("details");
  panel.className = "flight-review";
  const title = document.createElement("summary");
  title.textContent = "另法对照 · " + check.note;
  const legend = document.createElement("small");
  legend.textContent =
    "按原方位排列，每宫依次列地盘、初飞" +
    (check.after ? "、入中后" : "") +
    "。只核本法，不改主盘。";
  const grid = document.createElement("div");
  for (const n of [4, 9, 2, 3, 5, 7, 8, 1, 6]) {
    const tag = document.createElement("span");
    const r = check.rows[n - 1];
    tag.dataset.flight = n;
    const values = [r.ground, r.before];
    if (check.after) values.push(check.after[n - 1]);
    tag.innerHTML = values.map(g => coloredStems(g)).join(" · ");
    grid.append(tag);
  }
  panel.append(title, legend, grid);
  result.append(panel);
}

function compareHidden(c, result, versions) {
  const group = document.createElement("div");
  group.className = "hidden-comparison";
  for (const { title, center, outer } of versions) {
    const figure = reviewBoard(c, title, []);
    for (const { n, stem } of outer) {
      const edge = figure.querySelector('[data-outer="' + n + '"]');
      edge.textContent = stem;
      edge.setAttribute("aria-label", "暗干" + stem);
    }
    const marker = document.createElement("small");
    marker.className = "hidden-center";
    marker.textContent = center ? "暗干 " + center : "不入中";
    figure.querySelector('[data-slot="5"]').append(marker);
    group.append(figure);
  }
  if (group.childElementCount) result.append(group);
}

// 汇编两例另起课盘。只展示原时刻的干位，不用异派寄干改写本盘的主干判式。
function gengCases() {
  const box = document.createElement("details");
  box.className = "rank-term";
  box.dataset.gengCases = "";
  const title = document.createElement("summary");
  title.textContent = "同是庚加壬，为什么一例看月、一例看时？";
  box.append(title);
  box.ontoggle = () => {
    if (!box.open || !box.isConnected || box.childElementCount > 1) return;
    const line = value => {
      const p = document.createElement("p");
      p.textContent = value;
      box.append(p);
      return p;
    };
    const stem = value => value[0] + (value[1] ? "（寄" + value[1] + "）" : "");
    line(
      "《第一届奇门遁甲预测培训班资料汇编》两例。下列三法各按书中时刻重排，只对照天盘庚所在宫，不改变当前问盘。"
    );
    for (const [time, pillars, source] of [
      [
        "2009-09-05T09:55:29",
        "己丑 壬申 癸丑 丁巳",
        "找存折 · 文件第 488 页。原图阴一局，乾六宫庚加壬。壬是月干。",
      ],
      [
        "2009-09-18T08:53:46",
        "己丑 癸酉 丙寅 壬辰",
        "寻车 · 文件第 499–500 页。壬是时干。原图阴九局，坤二宫天庚地丙，中五为壬。原解另取庚加壬为时格，涉及寄干。",
      ],
    ]) {
      line(source);
      line(time.replace("T", " ") + " · " + pillars);
      for (const method of qimenMethods) {
        const c = chart(time, method);
        const cell = Object.values(c.cells).find(x => x.sky.includes("庚"));
        if (!cell || c.pillars.join(" ") !== pillars) {
          line(qimenLabels[method] + "与原例未核合，暂不列干位。");
          continue;
        }
        line(
          qimenLabels[method] +
            " · " +
            c.dun +
            c.ju +
            "局 · " +
            cell.name +
            "宫 · 天" +
            stem(cell.sky) +
            "，地" +
            stem(cell.ground)
        ).dataset.replay = method;
      }
    }
    line(
      "这里按主干查庚格，寄干另列。存折找到的时间来自事后回访，寻车只知回访时已找回。两例不另定应期。"
    );
  };
  return box;
}

// 目录沿用逐宫主判。异文及同格别名不增加原盘见格的数量。
function extraDirectory(c, rows, pick) {
  const groups = new Map(
    ["原盘已见", "仅见异文", "原盘未见", "合称和别名"].map(label => {
      const group = document.createElement("optgroup");
      group.label = label;
      return [label, group];
    })
  );
  const seen = new Set(),
    variants = new Set();
  for (const n of ring) {
    for (const hit of patternConditions(c, n)) seen.add(hit.name);
    for (const hit of patternReview(c, n))
      (hit.scope === "异文待核" ? variants : seen).add(hit.name);
  }
  rows.forEach(({ items }, i) => {
    const title = items[0][0];
    const label = ["庚格", "伏干格"].includes(title)
      ? "合称和别名"
      : seen.has(title)
        ? "原盘已见"
        : variants.has(title)
          ? "仅见异文"
          : "原盘未见";
    groups.get(label).append(new Option(title, String(i)));
  });
  for (const group of groups.values())
    if (group.childElementCount) pick.append(group);
  return groups.get("原盘已见").childElementCount;
}

export function bindPatternBook(root, text, current) {
  const input = root.querySelector("input"),
    scope = root.querySelector("select");
  const info = root.querySelector("[role=status]"),
    list = root.querySelector("#patternItems");
  const view = document.createElement("div");
  view.id = "patternLocate";
  list.before(view);
  function show() {
    view.replaceChildren();
    if (!root.open) return;
    const rows = findNames(input.value, scope.value);
    info.textContent = rows.length
      ? rows.length + " 条"
      : "未找到，请换一个干对、格名或出处";
    list.innerHTML = rows.map(row => entry(row, text)).join("");
    const directory = scope.value === "extra" && !normalize(input.value);
    if ((!directory && !normalize(input.value)) || !rows.length) return;
    const { c, basis, loanComparison, focus } = current();
    if (!c) {
      view.textContent = "当前只查格名和出处。请在问事或生时阴盘查看原宫。";
      return;
    }
    const result = document.createElement("div");
    function draw(row) {
      result.replaceChildren();
      const hit = locatePattern(c, row);
      if (!hit) return;
      const caption =
        basis +
        " · " +
        hit.title +
        (hit.title === "悖格" ? "（W22、W15）" : "");
      if (
        hit.marks.length ||
        (hit.title !== "暗干伏吟" &&
          hit.notes.some(line => line.startsWith("全盘 · ")))
      )
        result.append(
          reviewBoard(c, caption, hit.marks, {
            // 展开择吉或布局时，旧图可能仍在等待 toggle 事件撤下。
            focus:
              focus &&
              (n => {
                if (current().c === c) focus(n);
              }),
          })
        );
      else
        result.textContent = caption + (hit.notes.length ? "" : " · 原盘未见");
      if (hit.title === "门伏" || hit.title === "伏吟（星伏、门伏、全伏）") {
        const alternate = doorHiddenComparison(c);
        if (alternate) {
          const note = document.createElement("p");
          note.textContent =
            "上图用常排暗干，下图以旬首入中。只对照外圈，中格地盘干不变。";
          result.append(note);
          compareHidden(c, result, [alternate]);
          const sources = document.createElement("small");
          sources.textContent =
            "同为门伏吟，值符与值使分宫。W14 第 165、674、701 段原图符合旬首入中，W18 第 919、1346、1545、1668、2335 段符合常排。两种排法并存，不据此定暗干伏吟。";
          result.append(sources);
        }
      }
      if (hit.title === "悖格" && loanComparison) {
        const line = document.createElement("p");
        const seen = hit.marks.some(([n]) => n === c.chief);
        line.textContent =
          "本次借入只核值符所在的" +
          c.cells[c.chief].name +
          "宫，" +
          (seen ? "该宫见悖格。" : "该宫未见悖格。") +
          (!seen && hit.marks.length ? "其他宫的悖格不计入借入判断。" : "");
        result.append(line);
      }
      for (const n of new Set(hit.marks.map(([n]) => n))) {
        const warning = patternWarning(c, n);
        if (!warning) continue;
        const line = document.createElement("p");
        line.className = "warn";
        const strong = document.createElement("strong");
        strong.textContent = warning;
        line.append(strong);
        result.append(line);
      }
      for (const note of [
        ...hit.notes,
        ...(readingNotes.get(hit.title) ?? []),
      ]) {
        const line = document.createElement("p");
        line.textContent = note;
        result.append(line);
      }
      if (hit.title === "暗干伏吟" && hit.notes.length) {
        const versions = hiddenComparisons(c);
        compareHidden(c, result, versions);
        showFlight(c, result);
        if (c.purpose === "question" && versions.length) {
          showHiddenEditions(result);
          showHiddenTables(result);
        }
      }
      if (hit.title === "庚格" && c.purpose === "question")
        result.append(gengCases());
      if (hit.title === "悖格" && loanComparison) {
        const jump = document.createElement("button");
        jump.type = "button";
        jump.setAttribute("aria-controls", loanComparison.id);
        jump.textContent =
          "查看借入盘 · 值符" + c.cells[c.chief].name + "宫六式对照";
        jump.onclick = () => {
          if (!jump.isConnected || current().loanComparison !== loanComparison)
            return;
          loanComparison.open = true;
          loanComparison.querySelector("summary").focus();
          loanComparison.scrollIntoView({ block: "center" });
        };
        result.append(jump);
      }
      if (hit.title === "悖格" && c.purpose === "question") {
        const panel = document.createElement("div");
        panel.className = "row";
        panel.dataset.stockPatterns = "";
        const title = document.createElement("b");
        title.textContent = stockSource + " · 股票原文「刑格悖格」";
        panel.append(title);
        const note = document.createElement("small");
        note.textContent =
          "前两式的「符」参照 W27 ¶45、W22 ¶1170，地盘查旬首，天盘查值符。主干、寄干分列。六式不全是悖格，不据此判断买卖。";
        panel.append(document.createElement("br"), note);
        const places = new Set();
        for (const row of stockPatternRows(c, places)) {
          const line = document.createElement("p");
          line.textContent = row;
          panel.append(line);
        }
        for (const n of places) {
          if (!focus) break;
          const jump = document.createElement("button");
          jump.type = "button";
          jump.setAttribute("aria-controls", "palaceInfo");
          jump.textContent = "核对" + c.cells[n].name + "宫干对";
          jump.onclick = () => {
            if (jump.isConnected && current().c === c) focus(n);
          };
          panel.append(jump);
        }
        result.append(panel);
      }
    }
    if (rows.length === 1) draw(rows[0]);
    else {
      const pick = document.createElement("select");
      pick.setAttribute("aria-label", "选择要在原盘核对的格名");
      pick.add(new Option("选择格名，查看" + basis, ""));
      if (directory) {
        const count = extraDirectory(c, rows, pick);
        info.textContent =
          rows.length +
          " 条 · " +
          basis +
          "已见 " +
          count +
          " 项，合称和别名另列";
      } else
        rows.forEach(({ pair, items }, i) =>
          pick.add(
            new Option(
              (pair ? pair[0] + "加" + pair[1] + " · " : "") + items[0][0],
              String(i)
            )
          )
        );
      pick.oninput = e => {
        e.stopPropagation();
        draw(rows[pick.value]);
      };
      view.append(pick);
    }
    view.append(result);
  }
  root.querySelector(".books").textContent = sources;
  root.ontoggle = show;
  root.oninput = show;
  return show;
}
