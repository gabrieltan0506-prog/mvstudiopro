import A from "node:assert/strict";
import { chart, manualChart } from "./chart.mjs";
import { familySequence } from "./familySequence.mjs";

const siblings = {
  kind: "siblings",
  count: 4,
  relation: "ordinary",
  present: true,
};
const partner = { ...siblings, kind: "partner", count: 3 };
const at = t => chart("2029-" + t + ":28");
function check(t, options, expected, stops = false) {
  const c = at(t),
    before = JSON.stringify(c);
  const { steps, stop } = familySequence(c, options);
  A.deepEqual(
    steps.map(s => s.stems + s.palace + (s.void ? "○" : "")),
    expected
  );
  A.equal(!!stop, stops);
  A.equal(JSON.stringify(c), before);
  for (let count = 1; count <= steps.length; count++) {
    A.deepEqual(familySequence(c, { ...options, count }), {
      steps: steps.slice(0, count),
      stop: "",
    });
  }
}
// W01 第21盘，逐人翻宫不按性别换干。空宫不先转，甲仍看值符。
check("01-07T04", siblings, ["乙7", "丁1", "戊3", "庚9"]);
check("01-01T00", siblings, ["甲2○", "戊辛6", "壬8", "丁4"]);
check("01-01T02", { ...siblings, present: false }, [
  "甲4",
  "己8",
  "癸6",
  "辛2○",
]);
check("01-01T04", siblings, ["甲6"], true);
check("01-02T10", siblings, ["甲7", "乙3○"], true);
// W09 ¶2796–2798，第一例复现丁合壬、丙、戊，不翻出第四位。
check("02-06T06", partner, ["壬1", "丙3", "戊9"]);
check("01-01T02", partner, ["丙7", "壬9○", "丁3"]);
check("01-01T06", partner, ["丙2○", "丁戊1", "癸4"]);
check("01-01T12", partner, ["丙6"], true);
check("01-01T18", partner, ["丙1", "乙9"], true);
check("01-01T20", partner, ["丙4○", "己7", "壬8"]);
check("01-01T20", { ...partner, present: false }, ["己7", "壬8", "癸9"]);
check("01-09T02", partner, ["甲1", "乙4", "庚7"]);
const c = at("01-01T00");
for (const options of [
  null,
  {},
  { ...partner, count: 4 },
  { ...siblings, count: 5 },
  { ...siblings, count: 0 },
  { ...siblings, count: 1.2 },
  { ...siblings, count: "2" },
  { ...siblings, kind: "friend" },
  { ...siblings, present: 1 },
  ...["solo", "peer", "junior", "senior"].map(relation => ({
    ...partner,
    relation,
  })),
])
  A.throws(() => familySequence(c, options));
for (const board of [
  manualChart(c.time, c.ju),
  chart(c.time, "zhirun"),
  chart(c.time, "chaibu"),
])
  A.throws(() => familySequence(board, siblings), /原问事盘/);
// 实盘中两干同到一宫。人为拆散、缺干和重复干时都不能选一条继续。
for (const [from, to] of [
  ["戊", "辛" + c.cells[8].sky],
  ["戊", c.cells[8].sky],
  ["戊辛", "辛" + c.cells[8].sky],
]) {
  const cells = {
    ...c.cells,
    6: { ...c.cells[6], sky: from },
    8: { ...c.cells[8], sky: to },
  };
  const { steps, stop } = familySequence({ ...c, cells }, siblings);
  A.deepEqual(steps, [{ stems: "甲", palace: 2, void: true }]);
  A.match(stop, /不同宫位|落宫不明/);
}
console.log("同辈与婚恋回查 12 组、前缀、非法输入、三法和分叉止点通过");
