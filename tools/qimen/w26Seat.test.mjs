import { friendCaseRoute } from "./seatCases.mjs";
import A from "node:assert/strict";
import { chart } from "./chart.mjs";
import { consult, recordedTurn, route } from "./read.mjs";
import { locateAux } from "./relatives.mjs";
import { directionTiming } from "./directionTiming.mjs";

// W26 ¶319–355、357–389，W21 ¶144–167、5–22。只有未、申时，分秒未记。
// 以下整点是时辰内的测试输入。两案无回访日期，不检验成败或应期命中。
// W26 ¶347 年份与题头冲突，按两版题头、农历及原列四柱对照。
// 顺序为巽离坤震兑艮坎乾，主干先、寄干后。按 W26 九宫纵列读。
const cells = [4, 9, 2, 3, 7, 8, 1, 6];
function verify(hour, pillar, ju, chief, expected) {
  const time = "2005-12-03T" + hour + ":00";
  const c = chart(time);
  A.deepEqual(c.pillars, ["乙酉", "丁亥", "辛酉", pillar]);
  A.deepEqual(
    [c.dun, c.ju, c.head, c.chief, c.gate],
    ["阴", ju, "辛", chief, 1]
  );
  A.deepEqual(
    cells.map(n => {
      const x = c.cells[n];
      return [x.sky, x.ground, x.god, x.star, x.door].join("/");
    }),
    expected
  );
  return c;
}
const a = verify(14, "乙未", 5, 6, [
  "丁/己/白虎/任/休",
  "庚/癸/六合/冲/生",
  "己/辛戊/太阴/辅/伤",
  "壬/庚/玄武/蓬/开",
  "癸/丙/腾蛇/英/杜",
  "乙/丁/九地/心/惊",
  "丙/壬/九天/柱/死",
  "辛戊/乙/值符/芮/景",
]);
const b = verify(16, "丙申", 6, 8, [
  "丁/庚/九地/英/死",
  "壬己/丁/玄武/芮/惊",
  "乙/壬己/白虎/柱/开",
  "庚/辛/九天/辅/景",
  "戊/乙/六合/心/休",
  "辛/丙/值符/冲/杜",
  "丙/癸/腾蛇/任/伤",
  "癸/戊/太阴/蓬/生",
]);
// 将原文东北、西北按室内预测师坐标换成左后、右后，不能当作地理方向。
// W26 ¶355 原例指定甲随值符，同宫有寄戊，不把旬首所遁改为戊。
A.equal(locateAux(a, { kind: "seat", value: "左后" }).n, 8);
A.equal(a.cells[8].sky, "乙");
A.equal(a.locate("甲"), 6);
A.equal(a.cells[a.chief].sky, "辛戊");
// 月干代问只作对照，原例另依座位起用。不能取来人的座位给姐妹查冲填。
const sister = {
  target: "sister",
  present: true,
  clientSex: "male",
  seat: "左后",
};
A.equal(directionTiming(a, sister), null);
const r = consult(a.time, "space", sister);
A.equal(r.data.timing, undefined);
A.deepEqual([r.roles.focus.stem, r.roles.focus.n], ["丙", 1]);
// W26 ¶389 友取壬来自原例，不自动按亲属代问。不借来人的座位给朋友取期。
A.equal(locateAux(b, { kind: "seat", value: "右后" }).n, 6);
A.equal(b.cells[6].sky, "癸");
A.equal(b.locate("壬"), 9);
A.equal(
  directionTiming(b, { present: true, seat: "右后", target: "friend" }),
  null
);
A.throws(
  () =>
    consult(b.time, "space", { present: true, target: "friend", seat: "右后" }),
  /请核对问事选项/
);
// 6→9、9→3→8 是原例已用宫再看别宫，当前只核这些宫位的实值。
// 不能谎称已自动重建问答先后，也不能用空亡或伏吟触发来代替。
for (const [c, n] of [
  [a, 6],
  [b, 9],
  [b, 3],
]) {
  for (const here of [true, false]) A.equal(route(c, n, here).dest, n);
}
// 用户实务按题意取在场，王氏课文另列。全伏吟才有近远之别。
const sameYear = chart("2005-11-27T15:34");
for (const [wording, present, dest] of [
  ["about", true, 3],
  ["absent", false, 6],
  ["proxy", false, 6],
]) {
  const r = friendCaseRoute(sameYear, sameYear.locate("甲"), wording);
  A.deepEqual([r.present, r.reason, r.dest], [present, "伏吟", dest]);
  const t = friendCaseRoute(b, b.locate("壬"), wording);
  A.deepEqual([t.present, t.reason, t.dest], [present, "", 9]);
}
A.throws(() => friendCaseRoute(b, 9, "unknown"), /题意/);
// 已用宫只核原文方向。
for (const [from, to, label] of [
  [6, 9, "远表"],
  [9, 3, "远表"],
  [3, 8, "远表"],
  [3, 9, "近表"],
  [9, 6, "近表"],
  [8, 6, "远表"],
  [3, 2, null],
])
  A.equal(recordedTurn(from, to).match, label);
for (const bad of [0, 5, 10, "3", null]) {
  A.throws(() => recordedTurn(bad, 3), /课例/);
  A.throws(() => recordedTurn(3, bad), /课例/);
}
A.equal(a.cells[9].sky, "庚");
A.equal(b.cells[3].sky, "庚");
A.equal(b.cells[8].sky + "+" + b.cells[8].ground, "辛+丙");
console.log(
  "W26 两盘八宫、座位及原指定干定位核对通过。未推断问时分秒、已用宫顺序或反馈。"
);
