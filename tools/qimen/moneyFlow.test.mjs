import {
  capitalAndSales,
  businessYear,
} from "../../shared/bazi/yinBusiness.ts";
import { chart, manualChart } from "./chart.mjs";
import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { timingWindows } from "./timing.mjs";

const time = "2005-08-03T15:34";
const values = [
  ["year", ["乙未", "丙申"], ["己丑", "庚寅"]],
  ["month", ["癸未", "甲申"], ["己丑", "庚寅"]],
  ["day", ["己未", "庚申"], ["乙丑", "丙寅"]],
  ["hour", ["壬申", "癸未"], ["丁丑", "戊寅"]],
];
for (const present of [true, false]) {
  const { data } = consult(time, "money", { present });
  A.equal(data.timing.length, 1);
  const [p] = data.timing;
  A.deepEqual([p.n, p.stem, p.fill, p.opposite], [2, "戊", "未、申", "丑、寅"]);
  for (const [unit, fill, opp] of values) {
    const opts = { unit, direction: "future", count: 2 };
    const r = timingWindows(time, p, opts);
    A.deepEqual(
      r.fill.map(x => x.pillar),
      fill
    );
    A.deepEqual(
      r.opposite.map(x => x.pillar),
      opp
    );
    A.match(r.analysis.join(""), /戊加丙.*未记录实际到账日期/);
    const before = timingWindows(time, p, { ...opts, direction: "past" });
    A.ok(
      [...before.fill, ...before.opposite].every(
        x => x.start.slice(0, 16) <= time
      )
    );
    A.throws(() => timingWindows(time, { ...p }, opts), /重新选择/);
    A.throws(() => timingWindows("2005-08-03T15:35", p, opts), /重新选择/);
  }
}
for (const method of ["zhirun", "chaibu"])
  A.equal(
    consult(time, "money", { present: true, method }).data.timing,
    undefined
  );
const split = consult("2027-01-03T10:00", "money", { present: true });
A.equal(split.data.timing, undefined);
A.match(split.detail, /分宫.*不合推/);
for (const [date, n] of [
  ["2027-01-02T16:00", 4],
  ["2027-01-05T06:00", 2],
]) {
  const [p] = consult(date, "money", { present: true }).data.timing;
  A.equal(p.n, n);
  const r = timingWindows(date, p, {
    unit: "day",
    direction: "future",
    count: 2,
  });
  if (n === 4) A.match(r.analysis.join(""), /逢空/);
  else A.doesNotMatch(r.analysis.join(""), /戊加丙/);
}
console.log(
  "财运问事实盘通过，面遥测双向四尺度、分宫、空亡、寄干、他法隔离和过期拦截"
);

// 同一批原宫分别核天盘戊对生门的方向和生门对同宫星的方向，不能互换。
for (const [when, n, target, link, star] of [
  ["01T00:00", 4, 4, "同宫", "天英属火，星生门"],
  ["01T02:00", 4, 1, "生我", "天芮属土，与生门同属土"],
  ["01T04:00", 2, 7, "我生", "天柱属金，门生星"],
  ["01T06:00", 9, 7, "我克", "天英属火，星生门"],
  ["01T16:00", 4, 6, "克我", "天芮属土，与生门同属土"],
  ["01T20:00", 2, 6, "我生", "天冲属木，星克门"],
  ["02T00:00", 6, 7, "比和", "天心属金，门生星"],
  ["02T04:00", 8, 6, "我生", "天蓬属水，门克星"],
]) {
  const t = "2028-02-" + when;
  const c = capitalAndSales(chart(t));
  A.deepEqual(
    [c.capital.n, c.sales.n, c.link, c.starLink],
    [n, target, link, star]
  );
  for (const present of [true, false]) {
    const { detail, data } = consult(t, "money", { present });
    A.ok(detail.includes(star) && detail.includes(c.flow));
    A.equal(!!data.timing, n === target);
    if (link === "克我") A.match(detail, /不能断亏本/);
  }
  const year = businessYear(c, n);
  if (n === target) A.match(year, /共用.*成交和入账/);
  else if (n + target === 10) A.match(year, /资金宫同宫、与生门对宫/);
  else {
    A.doesNotMatch(year, /与生门/);
    A.match(businessYear(c, target), /与生门同宫/);
    A.doesNotMatch(businessYear(c, target), /资金宫/);
  }
}
for (const m of ["chaibu", "zhirun"]) {
  A.equal(capitalAndSales(chart(time, m)), null);
  A.doesNotMatch(
    consult(time, "money", { method: m, present: true }).detail,
    /星生门|门生星/
  );
}
A.equal(capitalAndSales(manualChart(time, 2)), null);
A.equal(capitalAndSales(chart("2027-01-05T06:00")).capital.sky, "丁戊");
A.equal(capitalAndSales(chart("2027-01-03T10:00")).capital.n, 9);
console.log(
  "资金与生门六种宫位关系、五类星门关系、年支分别对照和非阴盘隔离通过"
);
