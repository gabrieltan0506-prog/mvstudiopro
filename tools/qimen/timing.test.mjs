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

// 问时可精确到秒。立春同一分钟的前后两秒，年、节月与原盘必须一起切换。
for (const [i, unit] of ["year", "month"].entries()) {
  const a = "2026-02-04T04:02:01",
    b = "2026-02-04T04:02:02";
  const before = fromTime(a, unit).current,
    after = fromTime(b, unit, "past").current;
  A.equal(before.pillar, chart(a).pillars[i]);
  A.equal(after.pillar, chart(b).pillars[i]);
  A.notEqual(before.pillar, after.pillar);
  A.equal(before.endExclusive, after.start);
  A.throws(
    () =>
      timingWindows(b, points(a)[0], { unit, direction: "future", count: 1 }),
    /应期对象/
  );
}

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

// W09 ¶3152、3163。问关系时，先看两原宫，再分本人空亡转宫后的对冲
// 与本人原宫的冲实。对方因伏吟另转，不把转入宫当作对方原宫。
{
  const [, partner] = points(love, "love");
  A.deepEqual(partner.loveContrast, { self: 9, moved: 6, partner: 4 });
  A(Object.isFrozen(partner.loveContrast));
  A.match(
    years.analysis.join(" "),
    /巽四宫，生本人离九宫.*转入乾六宫.*年支冲实本人原宫.*主动冲对方/
  );
  const pair = timingWindows(love, partner, options);
  A.deepEqual(
    pair.opposite.map(w => w.pillar),
    ["丙戌", "丁亥"]
  );
  A.equal(ms(pair.opposite[0].start), getSolarTermsOfYear(2006)[2].utcMs);
  A.equal(pair.opposite[0].endExclusive, pair.opposite[1].start);
  A.equal(pair.opposite[1].endExclusive, years.opposite[0].start);
  for (const row of pair.opposite)
    A.match(row.trigger, /临乾六，冲动巽四宫.*本人因空亡转宫后/);
  A.match(pair.analysis.join(" "), /年支冲实本人原宫/);
  A.doesNotMatch(pair.analysis.join(" "), /主动冲对方/);
  A.equal(pair.oppositeLabel, "对宫冲动");
  A.equal(years.oppositeLabel, "对宫冲实");
  A.deepEqual(pair.contrast, years.contrast);
  A.deepEqual(
    years.contrast.map(x => x.pillar),
    ["丙戌", "丁亥", "戊子", "庚子"]
  );
  for (const [i, v] of years.contrast.entries()) {
    const actual = i < 2 ? pair.opposite[i] : years.opposite[i - 2];
    A.deepEqual(
      [v.current, v.start, v.endExclusive],
      [actual.current, actual.start, actual.endExclusive]
    );
    A.match(
      v.trigger,
      i < 2 ? /临转入宫乾六.*伴侣原宫巽四相对/ : /冲实本人原宫离九/
    );
  }
  const back = timingWindows(love, self, { ...options, direction: "past" });
  A.ok(
    back.contrast.every((r, i) => !i || r.start < back.contrast[i - 1].start)
  );
  for (const unit of ["month", "day", "hour"]) {
    const result = timingWindows(love, partner, { ...options, unit });
    A.doesNotMatch(result.analysis.join(" "), /¶3152|¶3163/);
    A.doesNotMatch(result.opposite[0].trigger, /转宫后/);
    A.equal(result.contrast, null);
  }
  // 丙戌年内同类实盘，前查与后查均保留当期。另一方到场也不换原宫。
  const t = "2006-03-28T09:10";
  for (const direction of ["past", "future"]) {
    const [, p] = points(t, "love", { partnerPresent: true });
    const result = timingWindows(t, p, { ...options, direction, count: 1 });
    // 同一丙戌年可以对照时段，原例出处只属于原问。
    const { source, ...period } = pair.opposite[0];
    A.match(source, /原断.*难成/);
    A.deepEqual(result.opposite, [{ ...period, current: true }]);
    A.deepEqual(result.current, result.opposite[0]);
    A.equal(result.contrast.length, 2);
    A.equal(result.contrast[0].current, true);
  }
  for (const [t, direction, size] of [
    ["1901-03-10T10:00", "past", 0],
    ["2098-03-16T10:00", "future", 1],
  ]) {
    const [person, other] = points(t, "love");
    const result = timingWindows(t, person, { ...options, direction });
    A.equal(result.contrast.length, size);
    A.deepEqual(
      result.contrast,
      timingWindows(t, other, { ...options, direction }).contrast
    );
    A.match(result.warning, /历法边界/);
  }
  // W09 ¶3201。同样是本人逢空转宫与对方相冲，但巽震比和。
  const other = consult("2007-06-01T15:12", "love", { present: true });
  A.deepEqual(
    other.positions.map(p => [p.n, p.dest]),
    [
      [4, 7],
      [3, 3],
    ]
  );
  for (const ps of [
    other.data.timing,
    points(love, "love", { present: false }),
    points(love, "love", { relation: "solo" }),
    points(love, "love", { householder: "wife", partnerPresent: true }),
    points(love, "love", { target: "spouse", clientSex: "female" }),
    points(love, "rank"),
  ])
    for (const p of ps) A.equal(p.loveContrast, undefined);
  for (const method of ["zhirun", "chaibu"])
    A.equal(points(love, "love", { method }), undefined);
}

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

// W09 ¶3466、3472、4240–4264。问求职只查当事人原宫的节月。
// 坤二的值符甲、地盘己不能当作天盘壬的墓刑，¶4266 年支异文不取。
{
  const t = "2007-01-08T11:52";
  const query = { ...options, unit: "month" };
  const job = (extra = {}) => {
    const ps = points(t, "job", extra);
    A.equal(ps.length, 1);
    const [p] = ps;
    A.deepEqual([p.kind, p.topic], ["self", "job"]);
    return p;
  };
  const p = job();
  A.deepEqual([p.stem, p.n, p.fill, p.opposite], ["壬", 2, "未、申", "丑、寅"]);
  const forward = timingWindows(t, p, query);
  const past = timingWindows(t, p, { ...query, direction: "past" });
  A.deepEqual(
    past.fill.map(x => x.branch),
    ["申", "未"]
  );
  A.deepEqual(
    forward.opposite.map(x => x.branch),
    ["丑", "寅"]
  );
  A.deepEqual(past.opposite[0], forward.opposite[0]);
  A.equal(forward.opposite[0].current, true);
  A.equal(forward.opposite[0].trigger, "丑临艮八，冲动坤二宫");
  const jie = getSolarTermsOfYear(2007);
  for (const [period, yearTerms, index] of [
    [past.fill[1], terms, 12],
    [past.fill[0], terms, 14],
    [forward.opposite[0], jie, 0],
    [forward.opposite[1], jie, 2],
  ]) {
    A.equal(ms(period.start), yearTerms[index].utcMs);
    A.equal(ms(period.endExclusive), yearTerms[index + 2].utcMs);
  }
  A.match(forward.analysis.join(" "), /面测.*求职者原宫.*离职.*求职.*马星/);
  A.match(forward.analysis.join(" "), /己主策划，在坤二宫击刑/);
  const geography = forward.analysis.filter(s => s.startsWith("求职地利 ·"));
  A.equal(geography.length, 1);
  A.match(geography[0], /坤二宫对应西南.*己击刑、甲入墓.*未见四害的方位/);
  A.doesNotMatch(geography[0], /职级|壬入墓|壬击刑|年月或日时|合用/);
  A.doesNotMatch(
    forward.analysis.filter(s => s !== geography[0]).join(" "),
    /职级|入墓|壬击刑|年月或日时|合用/
  );
  for (const unit of ["year", "day", "hour"])
    A.throws(() => timingWindows(t, p, { ...query, unit }), /求职应期只按节月/);
  A.throws(
    () => timingWindows(t, { ...p, topic: "rank" }, options),
    /应期对象/
  );

  // 同一时间改普通遥测，月干辛震三逢空转艮八，仍取原宫卯酉。
  const remote = consult(t, "job", { present: false });
  A.equal(remote.positions[0].dest, 8);
  const [caller] = remote.data.timing;
  A.deepEqual([caller.stem, caller.n], ["辛", 3]);
  const result = timingWindows(t, caller, query);
  A.equal(result.fill[0].trigger, "卯填实震三宫");
  A.equal(result.opposite[0].trigger, "酉临兑七，冲实震三宫");
  A.match(result.analysis.join(" "), /遥测.*合用/);

  const solo = job({ present: false, relation: "solo" });
  A.equal(solo.n, p.n);
  A.match(timingWindows(t, solo, query).analysis.join(" "), /自占.*合用/);
  // 母亲问儿子，时干丙换丁，不能改取母亲、时干丙或行业宫。
  for (const targetPresent of [true, false]) {
    const son = job({
      target: "son",
      clientSex: "female",
      targetPresent,
      industry: "finance",
    });
    A.deepEqual(
      [son.stem, son.n, son.fill, son.opposite],
      ["丁", 9, "午", "子"]
    );
    A.match(timingWindows(t, son, query).analysis.join(" "), /六亲代问.*合用/);
  }
  for (const method of ["zhirun", "chaibu"])
    A.equal(points(t, "job", { method }), undefined);
}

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

// 按日查货物时，首末节月虽不完整，界内的同支交集仍要列出。
// 直接按月查同一时刻仍须拒绝，不能截短主查询的区间。
for (const [time, direction, count, month, day, start, end] of [
  ["1901-01-02T00:36", "future", 2, "己丑", "己丑", "1901-01-10", "1901-01-11"],
  ["2099-12-09T00:36", "past", 6, "癸酉", "癸酉", "2099-10-02", "2099-10-03"],
  ["2099-12-28T00:36", "past", 2, "丙子", "戊子", "2099-12-16", "2099-12-17"],
]) {
  A.deepEqual(shipmentWindows(time, "day", direction, count), [
    {
      month,
      day,
      start: start + "T22:55:00.000",
      endExclusive: end + "T22:55:00.000",
      current: false,
    },
  ]);
  A.throws(() => shipmentWindows(time, "month", direction, count), /跨出/);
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
  "王氏应期通过：四组原例（含求职节月）、八宫双向年节月日时共" +
    checked +
    "段，边界、当期、对象校验。"
);

// 指定原问时支。切换取期对象、方向或尺度都不能把别的地支当成原时支。
for (const [i, hour] of [..."子丑寅卯辰巳午未申酉戌亥"].entries()) {
  const time = "2026-01-02T" + String(i * 2).padStart(2, "0") + ":00";
  const branch = "午未申酉戌亥子丑寅卯辰巳"[i];
  for (const p of points(time)) {
    for (const unit of ["year", "month", "day", "hour"]) {
      const query = { unit, direction: "future", count: 2 };
      const res = timingWindows(time, p, query);
      A.equal(res.hourClash.hour, hour);
      A.equal(res.hourClash.branch, branch);
      A.equal(
        res.hourClash.note.includes(p.fill + "填实"),
        chart(time).cells[p.n].void
      );
      A.ok(res.fill.every(row => p.fill.includes(row.branch)));
      A.ok(res.opposite.every(row => p.opposite.includes(row.branch)));
      A.equal(
        timingWindows(time, p, { ...query, direction: "past" }).hourClash,
        undefined
      );
    }
  }
}

// 申酉空与午未空都能见坤宫空，不能把未申都判成这一旬的空支。
for (const [time, role, vacant] of [
  ["2026-01-01T00:00", 1, "申"],
  ["2026-12-28T00:00", 0, "未"],
]) {
  const point = points(time)[role];
  A.equal(point.fill, "未、申");
  const result = timingWindows(time, point, {
    unit: "day",
    direction: "future",
    count: 2,
  });
  A.equal(result.hourClash.vacant, vacant);
  A.ok(result.hourClash.note.includes("本宫旬空为" + vacant + "。"));
}
