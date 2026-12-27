import A from "node:assert/strict";
import { boardEvidence, electionEvidence } from "./election.mjs";
import { shiftReview } from "./shift.mjs";
import { chart, manualChart, qimenMethods, ring } from "./chart.mjs";
import { getSolarTermsOfYear } from "../../shared/bazi/solarTerms.ts";

// W09 ¶1050。地盘戊起局，循数顺逆布列，中五另寄坤二。
const earth = (c, n) => (n === 5 ? c.center : c.cells[n].ground[0]);
const letters = "戊己庚辛壬癸丁丙乙";
function sameBoard(auto, replay) {
  for (const k of [
    "cells",
    "center",
    "head",
    "chief",
    "gate",
    "patterns",
    "ju",
    "dun",
    "time",
    "method",
    "pillars",
    "term",
  ])
    A.deepEqual(replay[k], auto[k], k);
  for (const stem of "甲乙丙丁戊己庚辛壬癸") {
    const n = auto.locate(stem);
    A.equal(replay.locate(stem), n);
    A.deepEqual(replay.marks(n, stem), auto.marks(n, stem));
  }
}
let checked = 0;
for (const method of qimenMethods) {
  for (const [time, dun] of [
    ["2026-01-15T09:30", "阳"],
    ["2026-07-15T09:30", "阴"],
  ]) {
    const auto = chart(time, method);
    A.equal(auto.dun, dun);
    const snapshots = new Set();
    for (let ju = 1; ju <= 9; ju++) {
      const c = manualChart(time, ju, method);
      A.equal(c.manual, true);
      A.equal(c.method, method);
      A.equal(c.time, time);
      A.equal(c.ju, ju);
      A.equal(c.dun, auto.dun);
      A.deepEqual(c.pillars, auto.pillars);
      A.equal(c.term, auto.term);
      A.deepEqual(c.four, []);
      A.equal(c.sum, null);
      A.equal(c.timing, undefined);
      A.equal(c.cells[2].ground[1], c.center);
      for (let i = 0; i < 9; i++)
        A.equal(
          earth(c, 1 + ((ju - 1 + (dun === "阳" ? i : -i) + 9) % 9)),
          letters[i]
        );
      for (const n of ring) {
        A.equal(c.cells[n].void, auto.cells[n].void);
        A.equal(c.cells[n].horse, auto.cells[n].horse);
      }
      A.equal(c.cells[c.chief].god, "值符");
      A.equal(c.locate("甲"), c.chief);
      snapshots.add(JSON.stringify(c.cells));
      if (ju === auto.ju) sameBoard(auto, c);
      checked++;
    }
    A.equal(snapshots.size, 9);
    sameBoard(auto, chart(time, method));
    A.equal(auto.manual, undefined);
  }
  for (const [minute, late] of [
    ["22:54", false],
    ["22:55", method === "yinpan"],
    ["23:00", true],
  ]) {
    const time = "2026-01-15T" + minute;
    const c = manualChart(time, 5, method);
    A.deepEqual(c.pillars.slice(2), late ? ["庚寅", "丙子"] : ["己丑", "乙亥"]);
    A.equal(c.flags.includes("子初换日"), late);
    A.equal(
      c.flags.includes("按原书提前五分钟交时"),
      minute === "22:55" && late
    );
  }
  for (const name of ["夏至", "冬至"]) {
    const ms = getSolarTermsOfYear(2026).find(t => t.name === name).utcMs;
    for (const side of [-1000, 1000]) {
      const time = new Date(ms + side + 28800000).toISOString().slice(0, 19);
      const c = manualChart(time, 1, method);
      A.equal(c.dun, chart(time, method).dun);
      if (method !== "zhirun")
        A.equal(c.dun, (name === "夏至") === side < 0 ? "阳" : "阴");
    }
  }
}
// 交至前置闰法可能已经换遁，不能把阴盘的遁别硬套给它。
A.deepEqual(
  qimenMethods.map(m => manualChart("2026-06-21T15:00", 5, m).dun),
  ["阳", "阴", "阳"]
);
for (const [time, ju, chief, gate] of [
  ["2006-03-09T18:00", 6, 7, 6],
  ["2006-03-10T13:00", 5, 6, 6],
]) {
  const c = manualChart(time, ju);
  A.deepEqual([c.chief, c.gate], [chief, gate]);
  sameBoard(chart(time), c);
}
const t = "2023-02-04T11:45";
for (const ju of [
  0,
  -1,
  10,
  2.5,
  NaN,
  Infinity,
  null,
  undefined,
  "2",
  "阳",
  true,
  [1],
  { ju: 1, dun: "阴" },
])
  A.throws(() => manualChart(t, ju), /局数/);
for (const args of [
  [t, "阳", 2],
  [t, "阴", 4, "yinpan"],
  [t, 2, "yinpan", "阳"],
  [t, 3, "阴"],
  [t, 1, "manual"],
  ["2026-02-29T12:00", 1],
  ["2100-01-01T00:00", 1],
  [[t], 1],
])
  A.throws(() => manualChart(...args));
const frozen = manualChart(t, 3);
A.throws(() => {
  frozen.dun = "阴";
}, TypeError);
A.throws(() => {
  frozen.pillars[0] = "甲子";
}, TypeError);
A.doesNotMatch(frozen.flags.join(""), /四数|同名月份/);
console.log(
  "自选局通过：三法冬夏各九局，共" +
    checked +
    "盘。原局复现、两例符使、子初、冬夏至、锁遁与非法值通过。"
);

// 自选只允许现场布局。即便选回原局数，也不能将自选盘作为择吉来源。
{
  const time = "2027-01-01T18:00";
  const yes = { onSite: true, favorable: true };
  const automatic = chart(time);
  A.equal(automatic.ju, 7);
  const evidence = electionEvidence(automatic);
  A.equal(evidence.cases.length, 8);
  // 现场布局保留原盘字段，不继承普通择吉的推荐与逐日否决。
  const common = boardEvidence(automatic);
  A.equal(evidence.hourGod.name, "天德");
  A.equal(evidence.cells[2].earthGod, "腾蛇");
  A.equal(evidence.cells[2].status, "腾蛇不取");
  A.equal(common.cells[2].status, "有四害");
  A.equal(Object.hasOwn(common.cells[2], "earthGod"), false);
  A.equal(Object.hasOwn(common, "hourGod"), false);
  A.deepEqual(shiftReview(automatic, yes).original, { ...common, host: 2 });
  const excluded = chart("2027-01-05T22:46");
  A.ok(electionEvidence(excluded).exclusions.includes("此日已审定不取"));
  A.ok(
    !shiftReview(excluded, yes).original.exclusions.includes("此日已审定不取")
  );
  for (const method of qimenMethods) {
    const c = manualChart(time, 8, method);
    A.throws(() => electionEvidence(c), { message: "择吉不能使用自选局" });
    if (method !== "yinpan") A.throws(() => shiftReview(c, yes), /道家阴盘/);
  }
  const same = manualChart(time, automatic.ju);
  A.throws(() => electionEvidence(same), /择吉不能使用自选局/);
  A.deepEqual(shiftReview(same, yes).original, {
    ...common,
    host: 2,
    manual: true,
  });

  const c = manualChart(time, 8);
  A.throws(() => shiftReview(c, { favorable: true }), /实际使用的场所/);
  const pending = shiftReview(c, { onSite: true });
  A(pending.awaitingReview);
  A.deepEqual(pending.trials, []);
  const result = shiftReview(c, yes);
  A.equal(result.original.manual, true);
  A.equal(Object.hasOwn(result.original, "cases"), false);
  A.equal(result.trials.length, 7);
  A.deepEqual(
    result.choices.map(v => [v.delta, v.day, v.hour]),
    [[4, 3, 1]]
  );
  A(
    result.choices.every(v => v.clear && v.supports && v.inRange && !v.repeated)
  );
  const joined = shiftReview(manualChart("2027-01-06T18:00", 8), yes);
  A.deepEqual(
    joined.choices.map(v => [v.delta, v.day, v.hour]),
    [
      [-3, 8, 8],
      [4, 1, 1],
    ]
  );
  for (const [t, j, block] of [
    [time, 3, "星伏吟"],
    [time, 6, "星反吟"],
    [time, 7, "门反吟"],
    ["2027-01-01T00:00", 8, "五不遇时"],
  ]) {
    const r = shiftReview(manualChart(t, j), yes);
    A(r.original.exclusions.includes(block));
    A.deepEqual(r.trials, []);
  }
  A.match(shiftReview(manualChart("2027-01-01T02:00", 8), yes).reason, /腾蛇/);
  A.match(shiftReview(manualChart(time, 1), yes).reason, /休、生、开/);
  A.deepEqual(electionEvidence(chart(time)), evidence);
}
console.log(
  "自选局与择吉隔离通过：三法拒绝、自选回原局数、现场与格局确认、整局禁项、门方和两组联转。"
);

// 同一问时两张校对盘。每一格依次记录神、星、天干、门、地干、外沿暗干。
// 寄干排在主干之后，空亡和马星不因手选局数移动。
{
  const { outerStems } = await import("../../shared/bazi/yinHidden.ts");
  const time = "2026-12-26T14:47";
  const order = [4, 9, 2, 3, 7, 8, 1, 6];
  for (const [c, ju, chief, gate, center, rooms] of [
    [
      chart(time),
      8,
      "任",
      "生",
      "丁",
      [
        "九地心丙死癸戊",
        "九天蓬庚惊己壬",
        "值符任戊开辛丁癸",
        "玄武柱乙景壬庚",
        "腾蛇冲壬休乙己",
        "白虎芮辛丁杜戊丙",
        "六合英己伤庚乙",
        "太阴辅癸生丙辛丁",
      ],
    ],
    [
      manualChart(time, 1),
      1,
      "蓬",
      "休",
      "壬",
      [
        "值符蓬戊伤辛己壬",
        "腾蛇任丙杜乙丁",
        "太阴冲庚景己壬癸",
        "九天心癸生庚乙",
        "六合辅辛死丁戊",
        "九地柱丁休丙辛",
        "玄武芮己壬开戊庚",
        "白虎英乙惊癸丙",
      ],
    ],
  ]) {
    A.deepEqual(c.pillars, ["丙午", "庚子", "甲戌", "辛未"]);
    A.deepEqual(
      [c.dun, c.ju, c.center, c.cells[c.chief].star, c.cells[c.gate].door],
      ["阳", ju, center, chief, gate]
    );
    const hidden = outerStems(c);
    A.deepEqual(
      order.map(n => {
        const x = c.cells[n];
        return (
          x.god +
          x.star +
          x.sky +
          x.door +
          x.ground +
          hidden.find(v => v.n === n).text
        );
      }),
      rooms
    );
    A.deepEqual(
      order.filter(n => c.cells[n].void),
      [6]
    );
    A.deepEqual(
      order.filter(n => c.cells[n].horse),
      [4]
    );
  }
  console.log("14:47 阳八至阳一，两盘门星神、天地盘主寄干、暗干、马空逐格通过");
}
