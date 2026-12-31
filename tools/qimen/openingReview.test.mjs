import A from "node:assert/strict";
import { chart, manualChart, ring } from "./chart.mjs";
import { openingReview } from "./openingReview.mjs";

const time = "2026-01-02T20:00",
  c = chart(time);
const check = year => openingReview(c, year);
const linked = check("戊午");
A.deepEqual(linked.links, {
  openBirth: "我克",
  openLife: "我生",
  lifeBirth: "我生",
  restBirth: "我克",
});
A.equal(linked.chain, true);
A.deepEqual(
  linked.marks.map(([n]) => n),
  [7, 3, 7, 1, 6]
);
A.match(linked.notes.join(""), /两条并存/);
A.match(linked.notes.join(""), /戊击刑/);
A.equal(check("戊子").birth, linked.birth);
A.equal(check("戊子").year, "戊子");
A.equal(check("乙亥").links.openBirth, "我生");
A.equal(check("乙亥").links.lifeBirth, "同宫");
const reverse = check("庚辰");
A.equal(reverse.links.openBirth, "克我");
A.match(reverse.detail, /年命宫克开门宫/);
A.doesNotMatch(reverse.notes.join(""), /开门宫克年命宫/);
const rest = openingReview(chart("2026-01-03T12:00"), "甲子");
A.deepEqual([rest.day, rest.open, rest.birth, rest.rest], [7, 2, 1, 7]);
A.equal(rest.links.restBirth, "我生");
A.match(rest.detail, /甲随值符/);
const stopped = openingReview(chart("2026-01-07T14:00"), "甲子");
A.deepEqual(
  [stopped.day, stopped.open, stopped.birth, stopped.rest],
  [7, 9, 7, 2]
);
A.match(stopped.notes.join(""), /坤二宫.*己击刑/);
const restrictions = new Set(),
  links = new Set();
for (let i = 0; i < 96; i++) {
  const t = new Date(Date.UTC(2026, 0, 1, i * 2, 55))
    .toISOString()
    .slice(0, 16);
  const b = chart(t),
    row = openingReview(b, "甲子");
  A.equal(row.birth, b.chief);
  A.equal(row.day, b.locate(b.pillars[2][0]));
  A.equal(
    [row.rest, row.life, row.open].map(n => b.cells[n].door).join(""),
    "休生开"
  );
  A.ok(!("pass" in row) && !("candidates" in row));
  const notes = row.notes.join("");
  A.equal(notes.includes("另论开门入墓"), row.open === 8);
  for (const [n] of row.marks) {
    const p = b.cells[n];
    if (p.god === "腾蛇")
      A.ok(
        row.notes.some(x => x.startsWith(p.name + "宫") && x.includes("临腾蛇"))
      );
    for (const g of new Set(p.sky + p.ground + (n === b.chief ? "甲" : "")))
      for (const mark of b.marks(n, g)) {
        restrictions.add(mark);
        const name = ["击刑", "入墓"].includes(mark) ? g + mark : mark;
        A.ok(
          row.notes.some(x => x.startsWith(p.name + "宫") && x.includes(name)),
          t + name
        );
      }
  }
  for (const e of row.exclusions) A.ok(notes.includes(e));
  links.add(row.links.openBirth);
}
A.deepEqual(restrictions, new Set(["空亡", "击刑", "门迫", "入墓"]));
A.equal(links.size, 6);
for (const bad of [
  null,
  undefined,
  false,
  "",
  1,
  "甲",
  "午",
  "甲丑",
  " 戊",
  "丁未 ",
  "1993",
  "甲甲",
  ["甲", "午"],
])
  A.throws(() => check(bad));
for (const bad of [
  null,
  {},
  chart(time, "zhirun"),
  chart(time, "chaibu"),
  manualChart(time, c.ju),
  { ...manualChart(time, 1), manual: false },
  { ...c, time: undefined },
  { ...c, time: "2026-01-02T22:55" },
  {
    ...c,
    cells: { ...c.cells, [ring[0]]: { ...c.cells[ring[0]], sky: "甲" } },
  },
])
  A.throws(() => openingReview(bad, "甲子"));
console.log(
  "开业年命原问局 96 盘，六类关系、四害、连生兼克、休门反例及非法输入通过"
);

// W09 ¶5452–5460，巳时中段仅用于复核原宫。原例未载具体分钟或年命。
const original = chart("2006-06-20T10:00");
const checkPlan = t => openingReview(original, "甲子", "2006-06-26T" + t);
const plan = checkPlan("11:00");
A.deepEqual(plan.marks.slice(-2), [
  [6, "拟日丙戌", 6],
  [9, "拟时甲午", 7],
]);
A.equal(original.cells[6].door, "生");
A.equal(original.cells[9].star, "任");
A.equal(plan.schedule.rows.length, 4);
A.ok(!("pass" in plan) && !("candidates" in plan));
for (const [clock, ids] of [
  ["10:54", [6, 4]],
  ["10:55", [6, 9]],
  ["12:54", [6, 9]],
  ["12:55", [6, 2]],
  ["22:54", [6, 6]],
  ["22:55", [6, 1]],
])
  A.deepEqual(
    checkPlan(clock)
      .marks.slice(-2)
      .map(([n]) => n),
    ids
  );
const ask = chart("2026-02-19T00:00");
const when = stamp => openingReview(ask, "戊午", stamp).schedule;
// 手填按当下秒刻核对开店格局。节气前后的两秒同属六吉，开店取舍却相反。
const early = chart("1939-12-01T12:10");
for (const [stamp, reason] of [
  ["1939-12-23T02:05:50", "震三开门天盘临腾蛇、门迫、戊击刑"],
  ["1939-12-23T02:05:51", ""],
  ["1974-06-22T02:37:42", ""],
  ["1974-06-22T02:37:43", "时干未临开门"],
]) {
  const schedule = openingReview(early, "甲戌", stamp).schedule;
  A.equal(schedule.hourLabel, "六吉·天德");
  A.equal(schedule.launchLimit, reason);
}
// 临蛇不抵消同宫四害或格局，仍不发开业首选。
for (const [time, reason] of [
  // 整局不取、时神或审定禁日不遮挡拟办开门的分盘限制。
  ["2027-01-01T00:00", "兑七开门天盘临腾蛇、空亡"],
  ["2027-01-01T12:55", "目标宫天盘主干为庚，暂不推荐"],
  ["2027-01-02T00:55", "目标宫天盘主干为庚，暂不推荐"],
  [
    "2027-01-02T14:55",
    "艮八开门天盘临白虎、地盘临腾蛇、庚击刑，目标宫天盘主干为庚，暂不推荐",
  ],
  ["2027-01-03T20:55", "巽四开门地盘临白虎、门迫，戊加庚，飞宫格不取"],
  ["2027-01-06T02:55", "坎一开门地盘临腾蛇，三奇受制，火入水乡不取"],
  ["2027-05-07T18:55", "离九开门地盘临白虎，戊加庚，飞宫格不取"],
  ["2027-01-02T18:55", "巽四开门地盘临腾蛇、空亡、门迫、壬击刑"],
  ["2027-01-05T06:55:31", "坎一开门天地盘临腾蛇"],
  [
    "2027-01-01T00:55",
    "坤二开门地盘临腾蛇、空亡、己击刑、甲入墓，己加辛，游魂入墓不取",
  ],
  ["2027-01-04T18:55", "坎一开门天盘临腾蛇、空亡"],
  ["2027-02-02T00:00", "离九开门地盘临腾蛇、己加乙"],
  ["2027-02-09T08:55", "兑七开门天盘临腾蛇、悖格（丙加年干丁）"],
]) {
  const schedule = when(time);
  A.equal(schedule.launchLimit, reason);
  A.equal(schedule.launch.pattern, null);
}
// 整局限制存在时，同样检查普通开店的时干、门方和格局。只有禁日时不另补限制。
for (const [stamp, reason] of [
  ["2027-01-01T02:55:17", "离九开门地盘临白虎"],
  ["2027-01-04T08:55", "开门不取西北"],
  ["2027-01-08T00:55", "缺少同宫好格局"],
  ["2027-01-05T00:55", ""],
]) {
  const v = when(stamp);
  A.ok(v.exclusions.length || v.dateExclusion);
  A.equal(v.launchLimit, reason, stamp);
  A.equal(v.launch.pattern, null);
}
A.equal(when("2027-01-25T00:55:13").launchLimit, "");
A.equal(when("2028-01-10T14:55:15").launchLimit, "己加辛，游魂入墓不取");
A.equal(when("2028-01-10T22:55").launchLimit, "当晚子时不另列");
A.equal(when("2028-01-10T23:59:59").launchLimit, "当晚子时不另列");
A.notEqual(when("2028-01-11T00:00").launchLimit, "当晚子时不另列");
// 整日审定按拟办的公历日查。时神、五不遇与四组冲克均为分项，不能据此改判。
const excluded = openingReview(
  chart("2026-12-27T12:31:24"),
  "甲子",
  "2027-01-05T06:55:31"
).schedule;
A.equal(excluded.dateExclusion, "此日已审定不取");
A.equal(excluded.hourLabel, "六吉·金匮");
A.equal(excluded.five, false);
A.equal(excluded.rows.length, 4);
A.ok(
  excluded.rows.every(r => !r.stemClash && !r.controlsTarget && !r.branchClash)
);
for (const stamp of ["2027-01-05T00:00", "2027-01-05T23:59:59"])
  A.equal(when(stamp).dateExclusion, excluded.dateExclusion);
for (const stamp of [
  "2026-12-28T13:11:29",
  "2027-01-04T23:59:59",
  "2027-01-06T00:00",
  "2028-01-05T06:55:31",
])
  A.ok(!when(stamp).dateExclusion);
// 即使同为六吉，拟办时的整局限制也要单独列出，不套原问局。
for (const [stamp, reasons] of [
  ["2027-01-04T04:24:17", ["星伏吟", "门伏吟"]],
  ["2027-01-04T06:24:17", ["门反吟"]],
  ["2027-01-18T04:24:17", ["星反吟"]],
  ["2027-01-07T08:24:17", ["门反吟", "五不遇时"]],
  ["2027-01-10T22:24:17", ["五不遇时"]],
]) {
  const s = when(stamp);
  A.deepEqual(s.exclusions, reasons);
  A.equal(s.five, reasons.includes("五不遇时"));
  A.match(s.hourLabel, /^六吉/);
  A.equal(s.rows.length, 4);
}
A.deepEqual(when("2027-01-25T00:55").exclusions, []);
const first = when("2026-02-20T08:00");
A.deepEqual(
  first.rows.map(x => [
    x.source,
    x.target,
    x.stemClash,
    x.controlsTarget,
    x.samePolarity,
  ]),
  [
    ["乙丑", "甲子", false, false, false],
    ["乙丑", "戊午", false, true, false],
    ["庚辰", "甲子", true, true, true],
    ["庚辰", "戊午", false, false, true],
  ]
);
A.equal(first.five, false);
const second = when("2026-02-25T00:00");
A.equal(second.five, true);
A.deepEqual(
  second.rows.map(x => x.branchClash),
  [true, false, false, true]
);
A.equal(second.rows[0].stemClash, true);
A.equal(second.rows[0].controlsTarget, true);
A.equal(
  openingReview(ask, "庚申", "2026-02-20T08:00").schedule.rows[1].branchClash,
  false
);
A.throws(() => openingReview(manualChart(time, c.ju), "甲子", time));
A.throws(() => when("2026-02-18T23:59"), /早于/);
A.equal(when(ask.time).time, ask.time);
for (const bad of [
  null,
  "",
  "2026-02-31T12:00",
  "2100-01-01T00:00",
  "2026-02-23",
])
  A.throws(() => when(bad));
console.log("开业拟办日时原宫、六个交界、干冲与阴阳克、支冲、五不遇和越界通过");

// 独立对照 W09 第 524–525 段十二支，按原问盘取用，不能读成拟办时辰。
const animals = "子丑寅卯辰巳午未申酉戌亥";
const coverage = new Set();
for (let i = 0; i < 1200 && coverage.size < 24; i++) {
  const t = new Date(Date.UTC(2027, 0, 1, 2 * i, 12))
    .toISOString()
    .slice(0, 16);
  const pan = chart(t);
  const h = pan.pillars[3][1];
  const target = [];
  for (const [kind, table] of [
    ["伏吟", "午未申酉戌亥子丑寅卯辰巳"],
    ["反吟", "丑子亥戌酉申未午巳辰卯寅"],
  ]) {
    if (!pan.patterns.some(s => s.endsWith(kind))) continue;
    target.push(table[animals.indexOf(h)]);
    coverage.add(kind + h);
  }
  A.deepEqual(openingReview(pan, "甲子").dayRule?.days ?? [], target, t);
}
A.equal(coverage.size, 24);
console.log("伏吟六冲、反吟六合各十二时支复排通过");
