import A from "node:assert/strict";
import { chart, manualChart } from "./chart.mjs";
import { checkStudyYear } from "./studyYear.mjs";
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
A.equal(JSON.stringify(pan), original);
console.log(
  "通过：W09年支落宫、W14表外年、立春年与公历日期分离、六十干支及60组无效组合、同柱跨轮、边界与排法隔离"
);
