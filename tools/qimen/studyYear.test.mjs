import A from "node:assert/strict";
import { chart, manualChart, branchPalace } from "./chart.mjs";
import { consult } from "./read.mjs";
import {
  studyTransition,
  checkStudyDate,
  checkStudyYear,
  studyYearContext,
} from "./studyYear.mjs";
import { studyYears, checkStudyTime } from "./calendarReview.mjs";
import { ganzhiFromIndex } from "../../shared/bazi/constants.ts";
import { lichunOfYear } from "../../shared/bazi/solarTerms.ts";

const pan = chart("2006-05-14T14:00"),
  original = JSON.stringify(pan);
const review = input => checkStudyYear(pan, input);
const first = review({ lichunYear: 2002 });
A.deepEqual(first, {
  year: 2002,
  pillar: "壬午",
  n: 9,
  start: lichunOfYear(2002),
  end: lichunOfYear(2003),
});
A.deepEqual(
  [pan.cells[first.n].god, pan.cells[first.n].star, pan.cells[first.n].door],
  ["九天", "辅", "杜"]
);
A.deepEqual(studyYears(pan)[0], {
  year: 2002,
  pillar: "壬午",
  n: 9,
  offset: -4,
});
// W14 ¶694 只报高考年。2008属表外，既不杜撰月日，也不把2008年初全部归为戊子。
const mother = chart("2006-06-29T18:46");
A.equal(
  studyYears(mother).some(x => x.year === 2008),
  false
);
const exam = checkStudyYear(mother, { lichunYear: 2008 });
A.equal(exam.pillar, "戊子");
A.equal(exam.n, 1);
A.deepEqual(checkStudyTime(mother, "2008-01-01T00:00"), {
  pillar: "丁亥",
  n: 6,
});
A.deepEqual(review({ pillar: "壬午" }), {
  pillar: "壬午",
  n: 9,
  year: null,
  start: null,
  end: null,
});
A.equal(review({ lichunYear: 2062 }).pillar, first.pillar);
A.notEqual(review({ lichunYear: 2062 }).start, first.start);
A.equal(review({ lichunYear: 1901 }).pillar, "辛丑");
A.equal(review({ lichunYear: 2099 }).end, null);
const valid = new Set();
for (let i = 0; i < 60; i++) {
  const { stem, branch } = ganzhiFromIndex(i);
  valid.add(stem + branch);
}
for (const g of "甲乙丙丁戊己庚辛壬癸")
  for (const b of "子丑寅卯辰巳午未申酉戌亥") {
    const pillar = g + b;
    if (valid.has(pillar))
      A.equal(
        review({ pillar }).n,
        [1, 8, 8, 3, 4, 4, 9, 2, 2, 7, 6, 6][
          "子丑寅卯辰巳午未申酉戌亥".indexOf(b)
        ]
      );
    else A.throws(() => review({ pillar }), /干支年/);
  }
for (const bad of [
  null,
  undefined,
  {},
  2008,
  "2008",
  { year: 2008 },
  { pillar: "午" },
  { pillar: "甲午年" },
  { pillar: "甲子", lichunYear: 1984 },
  { pillar: "甲丑" },
  { pillar: "甲 子" },
  { pillar: "??" },
  { lichunYear: 1900 },
  { lichunYear: 2100 },
  { lichunYear: 2008.5 },
  { lichunYear: "2008" },
])
  A.throws(() => review(bad));
for (const method of ["chaibu", "zhirun"])
  A.throws(
    () => checkStudyYear(chart(pan.time, method), { pillar: "壬午" }),
    /原盘/
  );
const manual = manualChart(pan.time, 2);
A.throws(() => checkStudyYear(manual, { pillar: "壬午" }), /原盘/);

const daughter = time =>
  consult(time, "study", {
    present: true,
    clientSex: "female",
    target: "daughter",
    targetPresent: false,
    subject: "数学",
  });
const {
  c,
  positions: [girl],
  data,
} = daughter("2024-05-27T12:55");
const compare = pillar =>
  studyYearContext(c, girl, checkStudyYear(c, { pillar }));
A.equal(
  data.studyYears.some(v => v.n === 6),
  false
);
A.equal(compare("庚戌").variant, true);
A.equal(compare("辛亥").variant, true);
A.deepEqual(compare("庚戌").annual.marks, []);
A.deepEqual(compare("甲辰").student.marks, ["门迫", "乙入墓", "己击刑"]);
A.deepEqual(compare("甲辰").annual.marks, ["空亡"]);
const same = compare("丁未");
A.equal(same.same, true);
A.equal(same.student, same.annual);
const {
  c: away,
  positions: [child],
} = daughter("2024-05-06T14:55");
A.deepEqual([child.n, child.dest], [2, 1]);
const split = studyYearContext(
  away,
  child,
  checkStudyYear(away, { lichunYear: 2024 })
);
A.equal(split.student.n, 2);
A.deepEqual(split.student.marks, ["空亡", "甲入墓"]);
A.deepEqual(split.annual.marks, ["壬击刑"]);
A.throws(
  () =>
    studyYearContext(
      away,
      { ...child, n: child.dest },
      { pillar: "甲辰", n: 4 }
    ),
  /原宫/
);
A.throws(() => studyYearContext(c, girl, { pillar: "甲辰", n: 2 }), /原宫/);
A.throws(
  () => studyYearContext(manual, girl, { pillar: "甲辰", n: 4 }),
  /原盘/
);
A.equal(JSON.stringify(pan), original);
console.log(
  "通过：W09年支落宫、W14表外年、立春年与公历日期分离、六十干支及60组无效组合、同柱跨轮、边界与排法隔离"
);

// 只知道考试日时按公历日期查，不能按正午或当日零时替用户选择流年。
const springDay = checkStudyDate(pan, "2008-02-04");
const boundary = Date.parse("2008-02-04T19:00:27+08:00");
A.deepEqual(springDay, [
  {
    pillar: "丁亥",
    n: 6,
    start: Date.parse("2008-02-04T00:00:00+08:00"),
    endExclusive: boundary,
  },
  {
    pillar: "戊子",
    n: 1,
    start: boundary,
    endExclusive: Date.parse("2008-02-05T00:00:00+08:00"),
  },
]);
for (const [date, g] of [
  ["1901-01-01", "庚子"],
  ["2008-02-29", "戊子"],
  ["2099-12-31", "己未"],
]) {
  const periods = checkStudyDate(pan, date);
  A.equal(periods.length, 1);
  A.equal(periods[0].pillar, g);
  A.equal(periods[0].endExclusive - periods[0].start, 86400000);
}
for (const bad of [
  null,
  "1900-12-31",
  "2100-01-01",
  "2007-02-29",
  "2008-02-04T12:00",
  "2024-5-1",
  "2008-02-04 ",
])
  A.throws(() => checkStudyDate(pan, bad), /日期/);
for (const invalid of [
  manual,
  chart(pan.time, "zhirun"),
  chart(pan.time, "chaibu"),
  { ...pan, time: undefined },
]) {
  A.throws(() => checkStudyDate(invalid, "2008-02-04"), /原盘/);
  A.throws(() => checkStudyTime(invalid, "2008-02-04T12:00"), /原盘/);
  A.throws(() => checkStudyYear(invalid, { lichunYear: 2008 }), /原盘/);
  A.deepEqual(studyYears(invalid), []);
}
for (const present of [true, false]) {
  const self = consult(pan.time, "study", { studyMode: "exam", present });
  A.deepEqual(self.data.studyYears, studyYears(pan));
  A.equal(self.data.timing, undefined);
  A.equal(consult(pan.time, "study", { present }).data.studyYears, undefined);
}
A.equal(JSON.stringify(pan), original);

// 仅核年支和换宫时刻，这些抽样时间不冒充书中实际问时。
for (let year = 1901; year <= 2099; year++) {
  const time = year + "-06-01T12:00";
  const r = consult(time, "study", { present: true, studyMode: "exam" });
  const student = r.positions[0],
    snapshot = JSON.stringify(r.c);
  const transition = studyTransition(r.c, student);
  const { current, span, next, before, after } = transition;
  A.equal(current.year, year);
  A.equal(current.pillar, r.c.pillars[0]);
  const palaceAt = y => branchPalace(chart(y + "-06-01T12:00").pillars[0][1]);
  const all = [year - 1, year, year + 1].filter(
    y => y >= 1901 && y <= 2099 && palaceAt(y) === current.n
  );
  A.deepEqual(
    span.map(v => v.year),
    all
  );
  A.equal(before.student.n, student.n);
  const firstDifferent = all.at(-1) + 1;
  if (firstDifferent <= 2099) {
    A.equal(next.year, firstDifferent);
    A.equal(next.n, palaceAt(firstDifferent));
    A.equal(next.start, lichunOfYear(firstDifferent));
    A.equal(after.student.n, before.student.n);
    A.notEqual(after.annual.n, before.annual.n);
  } else A.equal(next, null);
  A.equal(JSON.stringify(r.c), snapshot);
}
for (const [time, expected] of [
  ["2008-02-04T19:00:26", 2007],
  ["2008-02-04T19:00:27", 2008],
]) {
  const q = chart(time);
  A.equal(
    studyTransition(q, { stem: "乙", n: q.locate("乙") }).current.year,
    expected
  );
}
for (const q of [
  manualChart("2007-04-27T12:55", 2),
  chart("2007-04-27T12:55", "chaibu"),
  { ...pan, purpose: "birth" },
])
  A.throws(() => studyTransition(q, {}), /原盘/);
console.log("199个立春年、换宫前后整秒、原宫固定与历法边界通过");

import {
  studyFamilyReview,
  studyHistory,
  studyPalaceLine,
} from "./studyYear.mjs";
const askStudy = (time, opts = {}) =>
  consult(time, "study", {
    readerSex: "male",
    target: "son",
    present: true,
    targetPresent: false,
    clientSex: "female",
    ...opts,
  });
// 《移星换斗实战技术揭秘》第 404–406 页记 17:21，弟子整理《阴盘奇门高级研讨》
// 第 36–37 页记 18:19。三月班笔记第 11 页仅记辛酉。两种问时与酉时两端分别复核。
for (const clock of ["16:55", "17:21", "18:19", "18:54"]) {
  const r = askStudy("2007-03-20T" + clock);
  const family = studyFamilyReview(r);
  A.deepEqual(r.c.pillars, ["丁亥", "癸卯", "癸丑", "辛酉"]);
  A.deepEqual([r.c.dun, r.c.ju, r.positions[0].stem], ["阳", 8, "庚"]);
  A.equal(r.data.timing, undefined);
  A.deepEqual(
    r.data.studyYears
      .filter(v => v.offset < 0)
      .map(v => [v.year, v.pillar, v.n]),
    [
      [2003, "癸未", 2],
      [2004, "甲申", 2],
      [2005, "乙酉", 7],
      [2006, "丙戌", 6],
    ]
  );
  A.deepEqual([family.child, family.parent, family.link], [3, 2, "我克"]);
  A.deepEqual(
    family.recent.map(v => [v.year, v.pillar, v.n]),
    [
      [2006, "丙戌", 6],
      [2007, "丁亥", 6],
    ]
  );
  A.match(
    studyPalaceLine(r.c, 6),
    /太阴、天芮、死门.*辛丁加丙.*临马星.*丙入墓/
  );
  A.match(studyPalaceLine(r.c, 3), /玄武、天蓬、休门.*庚加壬/);
  A.match(studyPalaceLine(r.c, 7), /腾蛇、天英、景门.*己加乙/);
  A.match(studyPalaceLine(r.c, 2), /值符、天辅、杜门.*癸加辛丁/);
  A.match(family.text, /孩子宫克来问者宫.*门迫/);
  r.data.studyYears.at(-2).n = 3;
  A.throws(() => studyFamilyReview(r));
}
for (const opts of [
  { present: false },
  { target: "self", studyMode: "exam" },
  { method: "chaibu" },
  { method: "zhirun" },
])
  A.equal(studyFamilyReview(askStudy("2007-03-20T16:55", opts)), null);
let familySame = 0;
for (let i = 0; i < 120; i++) {
  const t = new Date(Date.UTC(2008, 1, 1, i * 2)).toISOString().slice(0, 16);
  const r = askStudy(t),
    v = studyFamilyReview(r);
  A.equal(
    v.recent[1].year,
    Date.parse(t + "+08:00") < lichunOfYear(2008) ? 2007 : 2008
  );
  if (v.child === v.parent) {
    familySame++;
    A.match(v.text, /同宫，不能以宫位分辨双方/);
  }
}
A.ok(familySame);
console.log("原例酉时首末、120盘跨立春，亲子同宫", familySame);

A.throws(() =>
  checkStudyYear({ ...pan, purpose: "birth" }, { lichunYear: 2006 })
);

// 同时、同宫也不能把另一位考生或另一问的近两年资料拼进来。
{
  const t = "2007-03-20T17:21";
  const son = askStudy(t),
    daughter = askStudy(t, { target: "daughter" });
  A.equal(studyFamilyReview(son).link, "我克");
  A.equal(studyFamilyReview(daughter).link, "生我");
  const reject = r =>
    A.throws(() => studyFamilyReview(r), /原盘|原问|重新起局/);
  reject({ ...son, positions: daughter.positions, roles: daughter.roles });
  reject({ ...son, data: { ...son.data, target: "daughter" } });
  reject({ ...askStudy(t + ":01"), data: son.data });
  const self = askStudy(t, { target: "self", studyMode: "exam" });
  A.deepEqual(studyHistory(self).years, self.data.studyYears);
  for (const key of ["classTeacher", "schoolPeer"]) {
    const r = askStudy(t, { studyMode: "exam" });
    r.data[key] = self.data[key];
    reject(r);
  }
  self.data.classTeacher.n = 5;
  reject(self);
  for (const alter of [
    r => (r.data.studyYears[0].year += 60),
    r => (r.data.studyYears[3] = { ...r.data.studyYears[4] }),
    r => r.data.studyYears.reverse(),
    r => r.data.studyYears.pop(),
    r => (r.data.target = "daughter"),
    r => (r.roles.focus.present = true),
    r => (r.c.time = t + ":01"),
    r => (r.c.cells[3].shiftedOuter = "庚"),
    r => (r.data.studyMode = "exam"),
    r => (r.data.studyFu = 2),
    r => (r.method = "chaibu"),
    r => (r.c.locate = () => 5),
  ]) {
    const r = askStudy(t);
    alter(r);
    reject(r);
  }
}
