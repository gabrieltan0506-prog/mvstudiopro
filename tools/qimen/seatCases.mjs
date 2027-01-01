import { wholePattern } from "./wholePattern.mjs";
import { recordedTurn, route } from "./read.mjs";
import { chart, palace } from "./chart.mjs";
import { findPerson, locateAux, seatLabels } from "./relatives.mjs";
import { reviewBoard } from "./reviewBoard.mjs";

// 用户实务，以问法判断朋友是否在场。来问者的座位与朋友是否在场分开。
export function friendPresent(wording) {
  if (!["about", "absent", "proxy"].includes(wording))
    throw Error("请核对问朋友的题意");
  return wording === "about";
}

export function friendCaseRoute(c, n, wording) {
  return route(c, n, friendPresent(wording));
}

export function friendWording(example) {
  const select = document.createElement("select");
  for (const [value, title] of [
    ["about", "问朋友的事"],
    ["absent", "明说朋友不在场"],
    ["proxy", "替朋友来问"],
  ])
    select.add(
      new Option(
        (example ? (value === "about" ? "原题 · " : "对照 · ") : "") + title,
        value
      )
    );
  return select;
}

// 同局另问朋友，只按明确给出的年干定位。不同人同年不推定已用宫。
export function friendReview(c) {
  const panel = document.createElement("details");
  panel.id = "friendReview";
  panel.innerHTML =
    "<summary>本盘另问朋友 · 年命定位</summary>" +
    '<div class="when-pick"><label>问法</label><label>朋友出生年干<select><option value="">年干不详</option></select></label></div>' +
    '<p aria-live="polite"></p>' +
    "<small>年命定位见 W09 ¶1991–1992、W21 ¶1526–1529。在场按实务口授。只核这位朋友，不借来问人的座位或应期，不自动推定已用宫。</small>";
  const stem = panel.querySelector("select");
  for (const g of "甲乙丙丁戊己庚辛壬癸") stem.add(new Option(g, g));
  const wording = friendWording(false);
  panel.querySelector("label").append(wording);
  const result = panel.querySelector("p");
  function render() {
    panel.querySelector("figure")?.remove();
    const presence = friendPresent(wording.value)
      ? "朋友按在场看。"
      : "朋友按不在场看。";
    if (!stem.value) {
      result.textContent = presence + "未给出生年干，暂不定宫。";
      return;
    }
    const source = locateAux(c, { kind: "year", value: stem.value });
    const r = friendCaseRoute(c, source.n, wording.value);
    result.textContent =
      presence +
      source.explanation +
      (r.reason
        ? "按" +
          r.method +
          "参看" +
          palace(r.dest) +
          "宫。" +
          (c.cells[r.dest].void ? "参看宫也空，到此为止。" : "")
        : "原宫不空，也不是全伏吟，仍看原宫。");
    // 只标本次年干和一次参看。不使用课例中已经看过的宫位。
    const marks = [[source.n, "年干" + source.stem]];
    if (r.reason) marks.push([r.dest, r.method]);
    result.after(
      reviewBoard(c, c.time.replace("T", " ") + " · 朋友年命", marks)
    );
  }
  panel.oninput = render;
  render();
  return panel;
}

function showFriendCase(figure, c, n) {
  const label = document.createElement("label");
  label.textContent = "按题意看朋友是否在场";
  const select = friendWording(true);
  select.dataset.friendCase = "";
  const result = document.createElement("p");
  result.setAttribute("aria-live", "polite");
  select.onchange = () => {
    const r = friendCaseRoute(c, n, select.value);
    result.textContent =
      (r.present ? "原题按朋友在场。" : "假设朋友不在场。") +
      (r.reason
        ? palace(n) + r.method + "，参看" + palace(r.dest) + "。"
        : palace(n) + "不空，全局也非伏吟，仍看" + palace(r.dest) + "。") +
      "下面按原文逐步看，不随对照选项改变。";
  };
  label.append(select);
  figure.append(label, result);
  select.onchange();
}

function compare(from, to) {
  const step = recordedTurn(from, to);
  return (
    "从" +
    palace(from) +
    "出发，近表到" +
    palace(step.near) +
    "，远表到" +
    palace(step.far) +
    "。原文到" +
    palace(to) +
    (step.match ? "，与" + step.match + "一致。" : "，与两表都不符。")
  );
}

// 只在这张课堂盘上标出原文的落点，不把用过的宫送进空亡转宫或同干翻宫。
function replay(figure, label, path) {
  const group = document.createElement("div");
  group.className = "when-pick";
  const line = document.createElement("p");
  line.setAttribute("aria-live", "polite");
  for (const [i, to] of path.slice(1).entries()) {
    const from = path[i];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.seatStep = from + "-" + to;
    btn.textContent = palace(from) + " → " + palace(to);
    btn.setAttribute("aria-pressed", "false");
    btn.onclick = () => {
      for (const b of group.children)
        b.setAttribute("aria-pressed", String(b === btn));
      for (const cell of figure.querySelectorAll("[data-slot]"))
        cell.toggleAttribute("data-playing", Number(cell.dataset.slot) === to);
      line.textContent = compare(from, to);
    };
    group.append(btn);
  }
  const title = document.createElement("p");
  title.textContent = label;
  figure.append(title, group, line);
  line.textContent = compare(path[0], path[1]);
}

// W21 ¶1498–1522 记有分，W26 两例只记时辰。另看哪一宫按各案记录，
// 不据此改动当前问事人的原宫，也不推断哪一宫已被用过。
export function bindSeatCases(box) {
  if (box.querySelector("#seatCases")) return;
  const details = document.createElement("details");
  details.id = "seatCases";
  const add = (tag, words) => {
    const node = document.createElement(tag);
    node.textContent = words;
    details.append(node);
  };
  add("summary", "课堂三例 · 何时看月干，何时看座位");
  add(
    "p",
    "单人问亲属，先按四柱辨关系。多人同用一局时，可按来问者的座位定位。图上方是预测师正前方，座位须可见且有选择。三例只供对照，不替当前问事取期。"
  );
  add(
    "p",
    "实务口授：问朋友的事，没说朋友不在场，就按在场看。明说不在场或替朋友来问，才按朋友不在场看。来问者仍坐在现场。"
  );
  const first = chart("2005-11-27T15:34");
  const second = chart("2005-12-03T14:00");
  const third = chart("2005-12-03T16:00");
  const sister = c =>
    findPerson(c, { present: true, clientSex: "male", target: "sister" });
  const single = sister(first),
    standard = sister(second);
  const left = locateAux(second, { kind: "seat", value: "左后" }).n;
  const right = locateAux(third, { kind: "seat", value: "右后" }).n;
  const elder = second.locate("甲"),
    friend = third.locate("壬");
  const board = (c, marks, label, path, askFriend = false) => {
    // 多人例仅来问者用相对座位，亲属和已用宫只标宫名。
    const seat = c === second ? left : c === third ? right : null;
    const directions =
      seat &&
      Object.fromEntries(
        marks.map(([n]) => [n, n === seat ? seatLabels[n] : palace(n) + "宫"])
      );
    const figure = reviewBoard(
      c,
      c.pillars.join("　"),
      marks,
      seat ? { directions } : undefined
    );
    details.append(figure);
    if (askFriend) showFriendCase(figure, c, path[0]);
    replay(figure, label, path);
  };
  if (
    first.pillars.join("") !== "乙酉丁亥乙卯甲申" ||
    single.stem !== "丙" ||
    single.n !== 3 ||
    first.locate("甲") !== 8 ||
    wholePattern(first) !== "伏吟" ||
    second.pillars.join("") !== "乙酉丁亥辛酉乙未" ||
    left !== 8 ||
    second.cells[left].sky !== "乙" ||
    elder !== 6 ||
    second.cells[elder].sky !== "辛戊" ||
    standard.stem !== "丙" ||
    standard.n !== 1 ||
    third.pillars.join("") !== "乙酉丁亥辛酉丙申" ||
    right !== 6 ||
    third.cells[right].sky !== "癸" ||
    friend !== 9
  ) {
    add("p", "课堂盘与原记录未能对应，暂不展示。");
    box.append(details);
    return;
  }
  add("h4", "单人问姐姐 · 2005 年 11 月 27 日 15:34");
  add(
    "p",
    "日干乙代表来问的男子。月干丁与乙同属阴，问姐姐改取同为火的阳干丙，落震三宫。本局星门全伏吟，原案另看艮八宫。"
  );
  add(
    "p",
    "同盘接着问两位朋友的职业。两人同年出生，都取年干甲，随值符落艮八。"
  );
  board(
    first,
    [
      [first.locate("乙"), "本人乙"],
      [first.locate(single.base), "月干丁"],
      [single.n, "姐姐丙"],
      [8, "另看"],
    ],
    "王氏原文第一位从艮八看乾六。第二位仍取甲，因乾六用过才另看离九。点箭头核对原文落点（W21 ¶1526–1529）。",
    [first.locate("甲"), 6, 9],
    true
  );
  add("small", "W21 ¶1498–1522，取用对照 W09 ¶1970–1974、5094–5095。");
  add("h4", "多人同局问姐姐 · 2005 年 12 月 3 日未时");
  add(
    "p",
    "男子坐在预测师左后方，按艮八宫天盘乙定位。原案取甲代表姐姐，甲随值符落乾六宫。乾六宫刚用来问过婚姻，才另看离九宫。"
  );
  board(
    second,
    [
      [left, "来问者乙"],
      [elder, "姐姐甲"],
      [9, "另看"],
    ],
    "问姐姐时，乾六已用。按课例核方向（W26 ¶355）。",
    [elder, 9]
  );
  add(
    "p",
    "W21 ¶145–146 盘头写甲午辛，¶157 乾六宫列戊辛。¶167 与同案 W26 ¶355 的正文写「值符戊」落六宫。复排仍是主干辛、寄干戊。两处都指乾六宫，干名差异待核。"
  );
  add("p", "若按单人月干法，姐姐会取丙落坎一宫。两种取法分开看。");
  add(
    "small",
    "W26 ¶319–355、W21 ¶144–167。年份按盘头和四柱核对，W26 ¶347 年份另有异文。原文未记分秒，14:00 仅为未时试排。"
  );
  add("h4", "多人同局问朋友 · 2005 年 12 月 3 日申时");
  add(
    "p",
    "来问者坐在预测师右后方，取乾六宫天盘癸。原案取壬代表朋友，落离九宫。"
  );
  board(
    third,
    [
      [right, "来问者癸"],
      [friend, "朋友壬"],
      [3, "先看"],
      [8, "再看"],
    ],
    "来问者的座位在乾六。朋友壬从离九起，离九和震三都用过，才接着看艮八（W26 ¶389）。",
    [friend, 3, 8],
    true
  );
  add("small", "W26 ¶357–389。原文未记分秒，16:00 仅为申时试排。");
  add("h4", "本人亲问 · 同样从震三出发");
  add(
    "p",
    "W26 ¶446 说震三已经用过，改看离九。离九也用过，再看乾六。这里只核方向，不另排盘。"
  );
  add("p", compare(3, 9) + compare(9, 6));
  add(
    "small",
    "近表、远表只对照原文的方向，不能从转向倒推朋友是否在场。宫位已用、遇空参看和同干追后续是三件事。W21 ¶73 另记翻到空宫就停。"
  );

  box.append(details);
}
