import { wholePattern } from "./wholePattern.mjs";
import { chart } from "./chart.mjs";
import { findPerson, locateAux } from "./relatives.mjs";
import { reviewBoard } from "./reviewBoard.mjs";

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
  const board = (c, marks) =>
    details.append(reviewBoard(c, c.pillars.join("　"), marks));
  if (
    first.pillars.join("") !== "乙酉丁亥乙卯甲申" ||
    single.stem !== "丙" ||
    single.n !== 3 ||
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
  board(first, [
    [first.locate("乙"), "本人乙"],
    [first.locate(single.base), "月干丁"],
    [single.n, "姐姐丙"],
    [8, "另看"],
  ]);
  add("small", "W21 ¶1498–1522，取用对照 W09 ¶1970–1974、5094–5095。");
  add("h4", "多人同局问姐姐 · 2005 年 12 月 3 日未时");
  add(
    "p",
    "男子坐在预测师左后方，按艮八宫天盘乙定位。原案取甲代表姐姐，甲随值符落乾六宫。乾六宫刚用来问过婚姻，才另看离九宫。"
  );
  board(second, [
    [left, "来问者乙"],
    [elder, "姐姐甲"],
    [9, "另看"],
  ]);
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
  board(third, [
    [right, "来问者癸"],
    [friend, "朋友壬"],
    [3, "先看"],
    [8, "再看"],
  ]);
  add(
    "small",
    "W26 ¶389 记离九和震三都用过，从离九转震三，再转艮八。¶446 另述从震三转离九，再转乾六。两处从震三转出的方向不同，取舍待核。图中按本例标记。"
  );
  add("small", "W26 ¶357–389。原文未记分秒，16:00 仅为申时试排。");
  box.append(details);
}
