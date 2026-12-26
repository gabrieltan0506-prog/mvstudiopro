import A from "node:assert/strict";
import { chart } from "./chart.mjs";
import { consult } from "./read.mjs";
import { timingWindows } from "./timing.mjs";
import { getSolarTermsOfYear } from "../../shared/bazi/solarTerms.ts";

const points = (time, key = "rank", extra = {}) =>
  consult(time, key, { present: true, ...extra }).data.timing;
const fromTime = (time, unit, direction = "future", count = 1) =>
  timingWindows(time, points(time)[0], { unit, direction, count });
const ms = time => Date.parse(time + "+08:00");
const local = millis =>
  new Date(millis + 8 * 3600000).toISOString().slice(0, 16);

// W09 ¶3152、3163。原离九冲子，转入乾六不能替代原宫。原书读年，
// 不从来问者是否在场推定时间尺度，也不把书中说法当成已兑现的事件。
const love = "2005-11-18T09:10";
const [self] = points(love, "love");
const options = { unit: "year", direction: "future", count: 2 };
const years = timingWindows(love, self, options);
A.equal(self.n, 9);
A.equal(years.current.pillar, "乙酉");
A.equal(years.opposite[0].pillar, "戊子");
A.equal(ms(years.opposite[0].start), getSolarTermsOfYear(2008)[2].utcMs);
A.equal(ms(years.opposite[0].endExclusive), getSolarTermsOfYear(2009)[2].utcMs);
A.equal(years.fill[0].pillar, "甲午");

// W09 ¶3514–3519。本例岗位坤二未申，在小暑、立秋、白露的实际时刻切换。
const rank = "2006-03-17T20:45";
const post = points(rank).find(p => p.role.startsWith("岗位"));
const months = timingWindows(rank, post, { ...options, unit: "month" });
const terms = getSolarTermsOfYear(2006);
A.deepEqual(
  months.fill.map(w => w.branch),
  ["未", "申"]
);
A.equal(ms(months.fill[0].start), terms[12].utcMs);
A.equal(months.fill[0].endExclusive, months.fill[1].start);
A.equal(ms(months.fill[1].start), terms[14].utcMs);
A.equal(ms(months.fill[1].endExclusive), terms[16].utcMs);

// W09 ¶3634–3669。回报日落在亥月亥日内，不能算法自动认定为第一候选。
const shipment = "2005-11-17T09:51";
const [goods] = points(shipment, "goods", { trade: "single" });
const shippingMonth = timingWindows(shipment, goods, {
  ...options,
  unit: "month",
});
A.equal(shippingMonth.fill[0].current, true);
A.equal(shippingMonth.fill[0].branch, "亥");
const receipt = "2005-12-05T12:00";
A(
  shippingMonth.current.start < receipt &&
    receipt < shippingMonth.current.endExclusive
);
const shippingDays = timingWindows(shipment, goods, {
  ...options,
  unit: "day",
  count: 4,
});
const reported = shippingDays.fill.find(
  w => w.start < receipt && receipt < w.endExclusive
);
A.equal(reported.pillar, "癸亥");
A.equal(reported.start, "2005-12-04T22:55:00.000");
A.equal(reported.endExclusive, "2005-12-05T22:55:00.000");
A.notDeepEqual(reported, shippingDays.fill[0]);

// W09 ¶3668，亥月内同一支仍有多日。原书回报是其中一天，不能只取头一个。
const shipmentWindows = (time, unit, direction, count) =>
  timingWindows(time, points(time, "goods")[0], { unit, direction, count })
    .overlaps;
const same = shipmentWindows(shipment, "month", "future", 1);
A.deepEqual(
  same.map(w => w.day),
  ["辛亥", "癸亥"]
);
A.deepEqual(same, shippingDays.overlaps);
A.equal(same[1].month, "丁亥");
A.equal(same[1].start, reported.start);
A.equal(same[1].endExclusive, reported.endExclusive);
A.deepEqual(
  shipmentWindows(shipment, "month", "past", 1).map(w => w.day),
  ["己亥"]
);
for (const unit of ["hour", "year"])
  A.deepEqual(shipmentWindows(shipment, unit, "future", 2), []);
for (const direction of ["past", "future"])
  for (const unit of ["day", "month"]) {
    const overlapping = shipmentWindows("2026-01-15T10:00", unit, direction, 1);
    A.deepEqual(overlapping[0], {
      month: "己丑",
      day: "己丑",
      start: "2026-01-14T22:55:00.000",
      endExclusive: "2026-01-15T22:55:00.000",
      current: true,
    });
  }

// 交节会切开阴盘日。惊蛰前一段仍属寅月，大雪后一段才属子月。
const split = shipmentWindows("2026-01-30T02:00", "month", "future", 2);
A.deepEqual(split, shipmentWindows("2026-01-30T02:00", "day", "future", 6));
A.equal(split.length, 3);
A.equal(ms(split[2].endExclusive), getSolarTermsOfYear(2026)[4].utcMs);
A.equal(split[2].start, "2026-03-04T22:55:00.000");
const snow = shipmentWindows("2026-01-01T04:00", "month", "future", 6).find(w =>
  w.start.startsWith("2030-12-07")
);
A.equal(ms(snow.start), getSolarTermsOfYear(2030)[22].utcMs);
A.equal(snow.endExclusive, "2030-12-07T22:55:00.000");
A.deepEqual(shipmentWindows(shipment, "day", "future", 1), []);
A.deepEqual(months.overlaps, []);
A.deepEqual(years.overlaps, []);

// 立春前后同一分钟不可提前交节，含春节错位、闰日和子初。
for (const unit of ["year", "month"]) {
  const spring = getSolarTermsOfYear(2024)[2].utcMs;
  const before = fromTime("2024-02-04T16:27", unit);
  const after = fromTime("2024-02-04T16:28", unit);
  A.equal(ms(before.current.endExclusive), spring);
  A.equal(ms(after.current.start), spring);
  A.equal(before.current.branch, unit === "month" ? "丑" : "卯");
  A.equal(after.current.branch, unit === "month" ? "寅" : "辰");
}
const early = fromTime("2024-02-29T22:54", "day");
const late = fromTime("2024-02-29T22:55", "day");
A.equal(early.current.pillar, "癸亥");
A.equal(late.current.pillar, "甲子");
A.equal(early.current.endExclusive, late.current.start);
A.equal(late.current.endExclusive, "2024-03-01T22:55:00.000");

// 时支换日与交时分别检查，避免把子正或立春瞬间当成时辰起点。
const midnight = fromTime("2024-03-01T00:54", "hour").current;
A.equal(midnight.start, "2024-02-29T22:55:00.000");
A.equal(midnight.endExclusive, "2024-03-01T00:55:00.000");
A.equal(midnight.pillar, "甲子");
A.equal(fromTime("2024-03-01T00:55", "hour").current.pillar, "乙丑");
A.equal(fromTime("2024-02-29T22:54", "hour").current.branch, "亥");
for (const t of ["2024-02-04T16:27", "2024-02-04T16:28"]) {
  const atSpring = fromTime(t, "hour").current;
  A.equal(atSpring.start, "2024-02-04T14:55:00.000");
  A.equal(atSpring.endExclusive, "2024-02-04T16:55:00.000");
}
// 正反检验全部八宫。分别用独立排盘检查每个区间内的第一分钟和最后一分钟。
const samples = new Map();
for (const time of [
  rank,
  love,
  shipment,
  "2024-02-29T22:55",
  "2007-04-15T15:41",
  "2005-01-03T10:00",
])
  for (const point of points(time)) samples.set(point.n, { time, point });
A.equal(samples.size, 8);
let checked = 0;
for (const { time, point } of samples.values()) {
  for (const [i, unit] of ["year", "month", "day", "hour"].entries()) {
    for (const direction of ["future", "past"]) {
      const result = timingWindows(time, point, { unit, direction, count: 6 });
      A.equal(result.warning, "");
      A.equal(result.current.pillar, chart(time).pillars[i]);
      for (const key of ["fill", "opposite"]) {
        const rows = result[key];
        A.equal(rows.length, 6);
        A.equal(
          rows[0].current,
          point[key].split("、").includes(result.current.branch)
        );
        for (const [j, row] of rows.entries()) {
          A(point[key].split("、").includes(row.branch));
          A.equal(
            row.current,
            ms(row.start) <= ms(time) && ms(time) < ms(row.endExclusive)
          );
          if (j > 0)
            A(
              direction === "future"
                ? rows[j - 1].endExclusive <= row.start
                : row.endExclusive <= rows[j - 1].start
            );
          const start = Math.ceil(ms(row.start) / 60000) * 60000;
          const end = Math.ceil(ms(row.endExclusive) / 60000) * 60000;
          A.equal(chart(local(start)).pillars[i], row.pillar);
          A.equal(chart(local(end - 60000)).pillars[i], row.pillar);
          A.notEqual(chart(local(start - 60000)).pillars[i], row.pillar);
          A.notEqual(chart(local(end)).pillars[i], row.pillar);
          checked++;
        }
      }
    }
  }
}

for (const [time, direction] of [
  ["1901-07-01T12:00", "past"],
  ["2098-07-01T12:00", "future"],
]) {
  const partial = fromTime(time, "year", direction, 6);
  A.match(partial.warning, /边界/);
  A(partial.fill.length < 6 && partial.opposite.length < 6);
}
for (const time of ["1901-01-01T00:00", "2099-12-31T23:00"])
  for (const unit of ["year", "month", "day", "hour"])
    A.throws(() => fromTime(time, unit), /跨出/);
for (const values of [
  { count: 0 },
  { count: 7 },
  { count: 1.5 },
  { count: "1" },
  { direction: "auto" },
  { unit: "minute" },
])
  A.throws(() => timingWindows(love, self, { ...options, ...values }));
for (const point of [
  null,
  {},
  { ...self },
  { ...self, n: 4 },
  { ...self, fill: "辰" },
  post,
])
  A.throws(() => timingWindows(love, point, options), /应期对象/);
for (const time of [
  love + "Z",
  "2005-11-18T09:11",
  "2005-02-29T12:00",
  "2100-01-01T00:00",
])
  A.throws(() => timingWindows(time, self, options));
A(Object.isFrozen(self));
for (const method of ["zhirun", "chaibu"])
  A.equal(points(love, "love", { method }), undefined);
console.log(
  "王氏应期通过：三组原例、八宫双向年节月日时共" +
    checked +
    "段，边界、当期、对象校验。"
);
