import A from "node:assert/strict";
import { gregorianToLunar } from "../../shared/bazi/lunar.ts";
import { chart } from "./chart.mjs";
import { openingCase } from "./electionOpeningCase.mjs";

const { board, marks, license, days } = openingCase();
const { permit, clash, month, start, endExclusive, limit } = license;
A.equal(board.time, "2007-06-06T11:26");
A.deepEqual([permit, clash], [1, 9]);
A.equal(board.cells[permit].god, "六合");
A.deepEqual(marks.slice(-2), [
  [1, "六合"],
  [9, "午月"],
]);
A.equal(month.stem + month.branch, "丙午");
A.equal(month.start, Date.parse("2007-06-06T09:27:07.037+08:00"));
A.equal(month.end, Date.parse("2007-07-07T19:41:40.323+08:00"));
A.equal(chart("2007-07-07T19:41").pillars[1], "丙午");
A.equal(chart("2007-07-07T19:42").pillars[1], "丁未");
A.deepEqual(start, { year: 2007, month: 6, day: 15 });
A.deepEqual(endExclusive, { year: 2007, month: 7, day: 14 });
A.equal(gregorianToLunar(2007, 6, 14).month, 4);
A.equal(gregorianToLunar(2007, 7, 13).month, 5);
A.equal(limit.monthText + limit.dayText, "六月初六");
A.equal(days.find(d => d.note === "首选").date, "2007-07-19");
A.equal(days.length, 5);
A.ok(days.every(d => !d.count));
console.log("经营证原限、阴历五月与午月交节三项分立，开业五寅日筛选不变");
