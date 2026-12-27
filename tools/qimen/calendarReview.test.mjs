import A from "node:assert/strict";
import { yinpanDaySpan } from "./timing.mjs";
import { chart } from "./chart.mjs";
import { consult, route } from "./read.mjs";
import {
  checkMeetingDay,
  meetingCycle,
  checkStudyTime,
  studyYears,
  studySpans,
  contestRoles,
  contestLabels,
  contestPair,
} from "./calendarReview.mjs";
import { manualChart } from "./chart.mjs";
const mother = {
  present: true,
  clientSex: "female",
  targetPresent: false,
  studyMode: "exam",
};
for (const [target, time, stem, n, years] of [
  [
    "son",
    "2007-03-20T16:55",
    "庚",
    3,
    [
      [2003, "癸未", 2],
      [2004, "甲申", 2],
      [2005, "乙酉", 7],
      [2006, "丙戌", 6],
    ],
  ],
  [
    "daughter",
    "2007-04-27T12:55",
    "乙",
    7,
    [
      [2006, "丙戌", 6],
      [2007, "丁亥", 6],
      [2008, "戊子", 1],
    ],
  ],
]) {
  const r = consult(time, "study", { ...mother, target });
  A.deepEqual([r.positions[0].stem, r.positions[0].n], [stem, n]);
  A.deepEqual(
    r.data.studyYears
      .filter(v => years.some(([y]) => y === v.year))
      .map(v => [v.year, v.pillar, v.n]),
    years
  );
  A.equal(r.data.timing, undefined);
  A.equal(
    consult(time, "study", { ...mother, target, method: "chaibu" }).data
      .studyYears,
    undefined
  );
}
for (const [t, y] of [
  ["2027-01-01T00:00", 2026],
  ["2027-02-03T18:55", 2026],
  ["2027-02-05T00:00", 2027],
  ["2099-12-31T23:59", 2099],
]) {
  const rows = studyYears(chart(t));
  A.equal(rows.find(v => !v.offset).year, y);
  for (const v of rows)
    A.equal(chart(v.year + "-06-01T12:00").pillars[0], v.pillar);
}
A.ok(studyYears(chart("1901-01-01T00:00")).every(v => v.year >= 1901));
// 按北京时间核对每个跨度首尾两个整秒和相邻宫。覆盖末段无结束时刻。
const local = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 19);
let boundaries = 0;
for (let year = 1901; year <= 2099; year++) {
  const pan = chart(year + "-06-01T12:00");
  const rows = studyYears(pan),
    groups = studySpans(rows);
  A.deepEqual(
    groups.flatMap(g => g.rows),
    rows
  );
  for (const [i, g] of groups.entries()) {
    A.ok(g.rows.length === 1 || g.rows.length === 2);
    A.ok(g.rows.every(v => v.n === g.n));
    if (i) {
      A.equal(groups[i - 1].end, g.start);
      A.notEqual(groups[i - 1].n, g.n);
    }
    if (!g.end) A.equal(g.rows.at(-1).year, 2099);
    if (!g.rows.some(r => r.year === year)) continue;
    const start = Math.ceil(g.start / 1000) * 1000;
    const clock = ms => checkStudyTime(pan, local(ms));
    A.equal(clock(start).n, g.n);
    A.equal(clock(start).pillar, g.rows[0].pillar);
    if (g.end) {
      const next = Math.ceil(g.end / 1000) * 1000;
      A.equal(clock(next - 1000).pillar, g.rows.at(-1).pillar);
      A.notEqual(clock(next).n, g.n);
    }
    boundaries++;
  }
}
A.equal(boundaries, 199);
const pair = studySpans(studyYears(chart("2007-04-27T12:55")));
A.deepEqual(
  pair.map(g => [g.n, g.rows.map(v => v.year)]),
  [
    [2, [2003, 2004]],
    [7, [2005]],
    [6, [2006, 2007]],
    [1, [2008]],
  ]
);
A.deepEqual(studySpans([]), []);
const date = "2007-04-24T19:10";
const r = consult(date, "space", { present: true, seat: "左前" });
A.equal(r.data.meeting, true);
A.deepEqual([r.c.cells[7].sky, r.c.cells[7].ground], ["丁", "戊"]);
// W09 未记分钟。两册分别记苏总19:04、邢总19:10，核对八宫及戌时两端。
for (const clock of ["18:55", "19:04", "19:10", "20:54"]) {
  const c = chart("2007-04-24T" + clock);
  A.deepEqual([c.dun, c.center, c.locate("壬")], ["阳", "丙", 1]);
  A.deepEqual(
    [c.ju, c.chief, c.gate, c.head, c.pillars.join("")],
    [7, 2, 2, "癸", "丁亥甲辰戊子壬戌"]
  );
  A.deepEqual(
    [4, 9, 2, 3, 7, 8, 1, 6].map(n => {
      const v = c.cells[n];
      return [v.god, v.star, v.sky, v.door, v.ground].join("");
    }),
    [
      "九地蓬辛休丁",
      "九天任己生庚",
      "值符冲癸伤壬丙",
      "玄武心乙开癸",
      "腾蛇辅丁杜戊",
      "白虎柱戊惊己",
      "六合芮壬丙死辛",
      "太阴英庚景乙",
    ]
  );
}
A.equal(chart("2007-04-24T20:55").pillars[3], "癸亥");
const span = t => yinpanDaySpan(Date.parse(t + "+08:00"));
A.deepEqual(span("2007-05-14T22:55"), {
  start: "2007-05-14 22:55",
  endExclusive: "2007-05-15 22:55",
});
A.deepEqual(span("2007-05-15T22:54"), span("2007-05-14T22:55"));
A.equal(span("2007-05-15T22:55").start, "2007-05-15 22:55");
A.equal(span("2008-02-29T22:55").endExclusive, "2008-03-01 22:55");
A.equal(span("1901-01-01T00:00").start, null);
A.equal(span("2099-12-31T23:59").endExclusive, null);
for (const t of ["1900-12-31T23:59", "2100-01-01T00:00", ""])
  A.throws(() => span(t));
for (const [day, pillar, n] of [
  ["12", "丙午", 9],
  ["15", "己酉", 7],
]) {
  const t = "2007-05-" + day;
  A.deepEqual(checkMeetingDay(r.c, t, n), {
    pillar,
    n,
    target: n,
    match: true,
  });
  A.equal(checkMeetingDay(r.c, t, r.data.seat).match, false);
}
// 2008 立春在北京时间 19:00:26，交时提前五分钟不影响年柱。
const original = JSON.stringify(r.c);
for (const [time, pillar, n] of [
  ["19:00", "丁亥", 6],
  ["19:01", "戊子", 1],
])
  A.deepEqual(checkStudyTime(r.c, "2008-02-04T" + time), { pillar, n });
for (const time of ["2008-02-30T10:00", "2008-02-04", "2100-01-01T01:00"])
  A.throws(() => checkStudyTime(r.c, time));
for (const [clock, pillar, n] of [
  ["22:54", "己酉", 7],
  ["22:55", "庚戌", 6],
  ["23:59", "庚戌", 6],
]) {
  A.deepEqual(checkMeetingDay(r.c, "2007-05-15", 7, clock), {
    pillar,
    n,
    target: 7,
    match: n === 7,
  });
}
for (const clock of ["25:00", "12:60", "5:30", "", null])
  A.throws(() => checkMeetingDay(r.c, "2007-05-15", 7, clock));
A.equal(JSON.stringify(r.c), original);
for (const [t, n] of [
  ["2007-02-29", 7],
  ["2007-05-12", 5],
  ["2007-05-12", null],
  ["2007-05-12T18:00", 9],
])
  A.throws(() => checkMeetingDay(r.c, t, n));
for (const other of [
  manualChart(date, 7),
  { ...r.c, time: undefined },
  { ...r.c, purpose: "birth" },
  chart(date, "chaibu"),
  chart(date, "zhirun"),
]) {
  A.throws(() => meetingCycle(other, "2007-05-12", 9));
  A.throws(() => checkMeetingDay(other, "2007-05-12", 9));
  A.deepEqual(studyYears(other), []);
  A.throws(() => checkStudyTime(other, "2008-02-04T19:01"));
  A.equal(contestRoles(other, true), undefined);
}
for (const start of ["2007-05-12", "2024-02-24", "2026-12-26"]) {
  for (const clock of ["12:00", "22:54", "22:55"]) {
    const days = Array.from({ length: 12 }, (_, i) =>
      new Date(Date.parse(start) + i * 86400000).toISOString().slice(0, 10)
    );
    for (const n of [1, 2, 3, 4, 6, 7, 8, 9]) {
      const v = meetingCycle(r.c, start, n, clock);
      A.deepEqual(v.first, checkMeetingDay(r.c, start, n, clock));
      A.equal(v.last, days.at(-1));
      A.equal(v.matches.length, n % 2 ? 1 : 2);
      A.deepEqual(
        v.matches,
        days.flatMap(date => {
          const d = checkMeetingDay(r.c, date, n, clock);
          return d.match ? [{ date, pillar: d.pillar }] : [];
        })
      );
    }
  }
}
A.deepEqual(meetingCycle(r.c, "2007-05-12", 7).matches, [
  { date: "2007-05-15", pillar: "己酉" },
]);
A.deepEqual(meetingCycle(r.c, "2007-05-12", 7, "22:55").matches, [
  { date: "2007-05-14", pillar: "己酉" },
]);
A.deepEqual(meetingCycle(r.c, "2007-05-12", 6).matches, [
  { date: "2007-05-16", pillar: "庚戌" },
  { date: "2007-05-17", pillar: "辛亥" },
]);
for (const n of [1, 3, 7, 9]) {
  const x = meetingCycle(r.c, "2099-12-31", n, "22:55");
  A.equal(x.last, "2099-12-31");
  A.equal(x.matches.length, Number(x.first.match));
}
A.throws(() => meetingCycle(r.c, "2007-02-29", 9));
A.throws(() => meetingCycle(r.c, "2007-05-15", 5));
A.throws(() => meetingCycle(r.c, "2007-05-15", 7, "24:07"));
A.equal(JSON.stringify(r.c), original);
const time = "2005-10-02T19:17";
const sport = consult(time, "sport", { present: true, relation: "solo" });
const { a, b, crowd, interaction } = sport.data.contest;
A.deepEqual(
  [a.n, a.stem, b.n, b.stem, crowd.n, crowd.stem, interaction],
  [3, "己", 2, "乙", 3, "甲", "我克"]
);
A.equal(route(sport.c, b.n, false).dest, 1);
A.equal(route(sport.c, a.n, false).dest, 8);
A.equal(sport.data.timing, undefined);
A.equal(contestLabels(sport.data.contest), null);
A.equal(contestLabels(sport.data.contest, "equal"), null);
A.throws(() => contestLabels(sport.data.contest, "home"));
A.equal(sport.data.contest.comparison, "震三宫木克坤二宫土");
A.equal(contestPair(sport.c, 3, 1), "坎一宫水生震三宫木");
const sampleTime = "2031-09-13T18:02";
const restricted = consult(sampleTime, "sport", { present: true });
A.deepEqual(restricted.data.contest.limits, ["乾六宫丙入墓", "艮八宫丁入墓"]);
A.match(restricted.detail, /原宫受限/);
A.match(consult(sampleTime, "sport", { present: false }).detail, /远程来问/);
A.match(
  consult(sampleTime, "sport", { ...mother, target: "daughter" }).detail,
  /代问亲属/
);
const face = consult(time, "sport", { present: true });
A.deepEqual(contestLabels(face.data.contest), ["来问一方", "对手"]);
A.deepEqual(
  face.positions.map(x => [x.n, x.dest]),
  [
    [3, 9],
    [2, 1],
  ]
);
A.match(face.detail, /震三宫木克坤二宫土/);
A.doesNotMatch(face.detail, /离九|坎一|对方带来压力/);
const states = new Set();
for (let i = 0; i < 180; i++) {
  const d =
    new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10) + "T13:45";
  const { c, detail, data } = consult(d, "sport", { present: true });
  const now = data.contest;
  states.add(now.interaction);
  A.ok(detail.includes(now.comparison));
  A.equal(
    now.comparison,
    contestPair(c, now.b.n, now.a.n).replace(/^(.+?)与(.+?)比和$/, "$2与$1比和")
  );
  if (now.a.n === now.b.n) A.match(detail, /不能据此断平局/);
  A.equal(data.timing, undefined);
}
A.equal(states.size, 6);
A.equal(
  consult(time, "sport", { present: true }).data.contest.a.label,
  "来问一方"
);
for (const opts of [{ present: false }, { ...mother, target: "daughter" }])
  A.equal(consult(time, "sport", opts).data.contest, undefined);
console.log(
  "两组母问原盘、立春换年、日期上下限、两个会议日与座位隔离、主客及观众原宫、他法隔离通过"
);
