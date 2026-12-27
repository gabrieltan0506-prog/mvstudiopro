import A from "node:assert/strict";
import { test } from "node:test";
import { consult } from "./read.mjs";
import { projectTiming, projectObservation } from "./projectTiming.mjs";
import { shipmentMonths, timingWindows } from "./timing.mjs";
import { chart, branchPalace, manualChart } from "./chart.mjs";

const sample = "2006-03-17T22:00";
const read = (time = sample, opts = {}) =>
  consult(time, "money", { present: true, ...opts });
const get = (time, opts) => projectTiming(read(time, opts));

test("本人面测以当令月冲日宫和时丁合取签约候选，仅到下一节", () => {
  const { signing: s } = get();
  A.deepEqual([s.paper, s.month, s.day], [3, 3, 7]);
  A.equal(s.window.jie, "清明");
  A.equal(s.window.start, sample + ":00.000");
  A.match(s.window.endExclusive, /^2006-04-05T06:15:35\./);
  const other = get("2027-01-06T02:00:23").signing;
  A.deepEqual([other.day, other.month, other.paper], [2, 8, 4]);
  A.equal(other.window.start, "2027-01-06T02:00:23.000");
  A.equal(other.window.endExclusive, "2027-02-04T09:46:12.837");
  A.match(get("2027-01-01T02:00").signing.reason, /没有冲/);
  A.match(get("2006-03-17T20:54").signing.reason, /时干/);
  for (const opts of [
    { present: false },
    { relation: "solo" },
    { relation: "peer" },
    { target: "son", clientSex: "female", targetPresent: true },
    { householder: "wife", clientSex: "female" },
  ])
    A.equal(get(sample, opts).signing.window, null);
});

test("开工与戊分列原宫冲填，近远只看所问者，伏吟不连转", () => {
  for (const present of [true, false])
    for (const targetPresent of [true, false]) {
      const { opening, funds, signing } = get(sample, {
        present,
        targetPresent,
        target: "son",
        clientSex: "female",
        readerSex: "female",
      });
      A.equal(signing.window, null);
      for (const t of [opening, funds]) {
        A.equal(t.n, 2);
        A.equal(t.dest, targetPresent ? 4 : 1);
        A.equal(t.method, targetPresent ? "近空" : "远空");
        for (const [rows, n] of [
          [t.origin, t.n],
          [t.moved, t.dest],
        ]) {
          A.equal(rows.length, n === 1 ? 2 : 4);
          for (const m of rows) {
            const clock = m.start.slice(0, 19);
            const at = new Date(Date.parse(clock + "Z") + 1000)
              .toISOString()
              .slice(0, 19);
            A.equal(chart(at).pillars[1], m.pillar);
            A.equal(
              branchPalace(m.pillar[1]),
              m.action === "填实" ? n : 10 - n
            );
          }
        }
      }
      A.deepEqual(
        opening.origin.map(x => x.pillar[1]),
        ["未", "申", "丑", "寅"]
      );
      if (targetPresent)
        A.deepEqual(
          opening.moved.map(x => x.pillar[1]),
          ["辰", "巳", "戌", "亥"]
        );
    }
  A.equal(get("2027-01-02T18:00").opening.reason, "伏吟");
});

test("其他题目、其他排法及换盘不沿用本盘项目条件", () => {
  for (const opts of [
    { method: "zhirun" },
    { method: "chaibu" },
    ...["transfer", "repayment", "loan", "investment"].map(moneyMode => ({
      moneyMode,
    })),
  ])
    A.equal(get(sample, opts), null);
  for (const key of ["health", "goods", "job"])
    A.equal(projectTiming(consult(sample, key, { present: true })), null);
  A.equal(projectTiming({ ...read(), c: manualChart(sample, 7) }), null);
  A.equal(projectTiming({ ...read(), c: chart(sample) }), null);
  A.equal(get("2099-12-31T22:00").funds.origin.length, 0);
});

test("同一时刻本人面测与儿子代问不互借签约候选或近远空", () => {
  const self = read();
  const child = read(sample, {
    target: "son",
    clientSex: "female",
    targetPresent: false,
  });
  A.ok(projectTiming(self).signing.window);
  A.equal(projectTiming(child).signing.window, null);
  A.equal(projectTiming(self).opening.method, "近空");
  A.equal(projectTiming(child).opening.method, "远空");
  const reject = r => {
    A.equal(projectTiming(r), null);
    for (const stage of ["signing", "opening", "funds"])
      A.throws(() => projectObservation(r, stage, "2006-03-20"), /本次项目/);
  };
  for (const [r, other] of [
    [self, child],
    [child, self],
  ]) {
    reject({ ...r, roles: other.roles });
    reject({ ...r, positions: other.positions });
    reject({ ...r, roles: other.roles, positions: other.positions });
  }
  for (const change of [
    r => (r.data.target = "son"),
    r => (r.roles.focus.present = false),
    r => (r.roles.client.pillar = "月干"),
    r => (r.roles.household = { principal: "妻子", subject: "妻子" }),
    r => (r.positions[0].present = false),
  ]) {
    const r = read();
    change(r);
    reject(r);
  }
});

test("开门与戊同宫，仅给开工标出门象参照，保留原宫取期", () => {
  for (const [time, pattern, n, near, far] of [
    ["2033-03-27T06:19", "门伏吟", 6, 8, 9],
    ["2033-03-09T12:19", "门反吟", 4, 7, 2],
  ])
    for (const present of [true, false]) {
      const { opening, funds } = get(time, { present });
      A.deepEqual(opening.reference, { pattern, dest: present ? near : far });
      A.equal(opening.dest, n);
      A.equal(funds.dest, n);
      A.deepEqual(funds.origin, opening.origin);
      A.deepEqual(opening.moved, []);
      A.equal(funds.reference, undefined);
    }
  A.equal(get().opening.reference, null);
  A.equal(get("2027-01-02T18:00").opening.reference, null);
});

test("历法首月不完整仍占一段，项目与分批货物只取余下十一月", () => {
  const before = "1901-01-06T07:53:28";
  const after = "1901-01-06T07:53:29";
  const { opening, funds } = get(before);
  const pillars = rows => rows.map(row => row.pillar);
  A.deepEqual(pillars(opening.origin), ["甲午"]);
  A.deepEqual(pillars(funds.origin), ["壬辰", "癸巳", "戊戌", "己亥"]);
  A.deepEqual(pillars(funds.moved), ["己丑", "庚寅", "乙未", "丙申"]);
  A.deepEqual(pillars(get(after).opening.origin), ["甲午", "庚子"]);

  const goods = time =>
    consult(time, "goods", { present: true, trade: "single" }).data.timing[0];
  const point = goods(before);
  const { cycles } = shipmentMonths(before, point);
  const next = shipmentMonths(after, goods(after)).cycles;
  A.equal(cycles.length, 11);
  A.ok(cycles.every(row => !row.current));
  A.deepEqual(pillars(cycles), pillars(next.slice(0, 11)));
  A.equal(cycles[0].start, next[0].start);
  A.equal(cycles.at(-1).endExclusive, next[11].start);
  A.throws(
    () =>
      timingWindows(before, point, {
        unit: "month",
        direction: "future",
        count: 1,
      }),
    /跨出/
  );
});

test("W06 ¶140 开门近空与资金远空分别转入另一空宫，原宫冲实不重复套用", () => {
  const time = "2028-10-09T22:13:54";
  for (const present of [true, false]) {
    const { c, opening, funds } = get(time, { present });
    A.deepEqual(
      [opening.n, funds.n, c.cells[8].void, c.cells[3].void],
      [8, 3, true, true]
    );
    const [twice, once] = present ? [opening, funds] : [funds, opening];
    A.equal(twice.dest, once.n);
    A.ok(twice.origin.some(m => m.action === "冲实"));
    A.ok(once.moved.some(m => m.action === "冲动"));
    A.deepEqual(
      twice.moved.map(m => m.pillar),
      once.origin.map(m => m.pillar)
    );
    A.ok(once.origin.some(m => m.action === "冲实"));
    for (const m of twice.moved)
      A.equal(m.action, m.n === once.n ? "填实" : "对宫相冲");
  }
});

test("全伏吟原宫不空，转入空宫仍查填实与相冲，不改原宫冲填", () => {
  for (const [time, present, field, n, dest] of [
    ["2024-01-01T20:10:30", true, "funds", 1, 2],
    ["2024-01-01T20:10:30", false, "funds", 1, 7],
    ["2024-01-04T08:10:30", true, "opening", 6, 8],
    ["2024-01-07T16:10:30", false, "opening", 6, 9],
  ]) {
    const v = get(time, { present });
    const t = v[field];
    A.deepEqual([t.reason, t.n, t.dest], ["伏吟", n, dest]);
    A.equal(v.c.cells[n].void, false);
    A.equal(v.c.cells[dest].void, true);
    A.ok(t.origin.some(m => m.action === "冲动"));
    A.ok(t.moved.some(m => m.action === "对宫相冲"));
    for (const m of t.moved)
      A.equal(m.action, m.n === dest ? "填实" : "对宫相冲");
  }
});

test("实际签字只核对应面问盘，精确到秒或保留交节两侧", () => {
  const r = read();
  const check = (day, clock) => projectObservation(r, "signing", day, clock);
  A.match(check("2006-03-17", "21:59"), /早于/);
  A.match(check("2006-03-17"), /仅部分/);
  A.match(check("2006-03-17", "22:00"), /落在清明换月前/);
  A.match(check("2006-04-05"), /仅部分/);
  A.match(check("2006-04-05", "06:15"), /仅部分/);
  A.match(check("2006-04-05", "06:15:35"), /落在清明换月前/);
  A.match(check("2006-04-05", "06:15:36"), /不重合/);
  const before = Date.parse("2006-04-05T06:15:35+08:00");
  A.match(
    projectObservation(r, "signing", "2006-04-05", "06:15", before),
    /落在清明换月前/
  );
  A.throws(
    () => projectObservation(r, "signing", "2006-04-05", "06:15:36", before),
    /尚未到/
  );
  for (const [day, clock] of [
    ["2006-04-31", ""],
    ["2006-04-05", "06:15:60"],
    ["", "06:15"],
  ])
    A.throws(() => check(day, clock));
  A.throws(
    () =>
      projectObservation(
        { ...r, c: manualChart(sample, 7) },
        "funds",
        "2006-04-05"
      ),
    /本次项目/
  );
  A.throws(() => projectObservation(r, "business", "2006-04-05"), /所选事项/);
  A.match(
    projectObservation(
      read(sample, { present: false }),
      "signing",
      "2006-04-05"
    ),
    /没有可核对/
  );
});

test("开工与到账分核，近空巽与远空坎各自对读，不以参看替戊", () => {
  const local = read();
  const check = (stage, date, r = local) => projectObservation(r, stage, date);
  A.match(
    check("opening", "2006-04-06"),
    /^开门定时参看巽四宫，落在壬辰月填实。原位坤二宫，与所列时段不重合/
  );
  A.match(
    check("opening", "2006-05-05"),
    /跨壬辰月填实、癸巳月填实，具体节月待核/
  );
  A.match(
    check("funds", "2006-04-06"),
    /^原位坤二宫，与所列时段不重合。转宫参照巽四宫，落在壬辰月填实/
  );
  A.match(
    check("funds", "2006-07-10"),
    /^原位坤二宫，落在乙未月填实。转宫参照巽四宫，与所列时段不重合/
  );
  for (const present of [true, false]) {
    const r = read(sample, {
      present,
      target: "son",
      clientSex: "female",
      readerSex: "female",
      targetPresent: false,
    });
    A.match(
      check("opening", "2006-06-09", r),
      /^开门定时参看坎一宫，落在甲午月冲动/
    );
    A.doesNotMatch(check("funds", "2006-06-09", r), /巽四|定时参看|确认到账/);
  }
});

test("问时和交节在同一分钟，区分所填时段与问时起可核的部分", () => {
  const r = read("1917-05-06T10:45");
  const check = (stage, clock = "") =>
    projectObservation(r, stage, "1917-05-06", clock);
  A.match(check("signing"), /跨过本次问时.*仅部分时段.*立夏.*仍有时段不重合/);
  A.match(check("opening"), /跨过本次问时.*与所列时段不重合/);
  A.match(
    check("funds"),
    /跨过本次问时.*仅部分时段.*甲辰月冲动、乙巳月冲动.*可核部分全部重合.*跨两个节月/
  );
  A.match(check("funds", "10:45"), /跨甲辰月冲动、乙巳月冲动/);
  A.match(check("funds", "10:45:49"), /落在甲辰月冲动/);
  A.match(check("funds", "10:45:50"), /落在乙巳月冲动/);
});

test("芒种前只余八毫秒，问前不计，开门转入宫与资金原宫各核交节", () => {
  const r = read("1950-06-06T14:51:14");
  const at = Date.parse("1950-06-06T14:51:14+08:00");
  const check = (stage, delta) =>
    projectObservation(r, stage, "1950-06-06", "14:51", at + delta);
  for (const stage of ["signing", "opening", "funds"])
    A.match(check(stage, -1), /早于本次问时/);
  A.match(
    check("signing", 7),
    /跨过本次问时.*仅部分时段.*芒种.*可核部分全部重合/
  );
  A.match(check("signing", 8), /芒种.*仍有时段不重合/);
  A.doesNotMatch(check("opening", 7), /壬午月/);
  A.match(
    check("opening", 8),
    /开门定时参看离九宫.*壬午月填实.*仍有时段不重合.*原位震三宫，与所列时段不重合/
  );
  A.match(check("funds", 8), /原位坎一宫.*壬午月冲动.*仍有时段不重合/);
});

test("完整十二节月也有起止边界，只知日期或分钟时区分跨界和未重合", () => {
  const r = read("2020-01-17T14:32:35");
  const span = projectTiming(r).coverage;
  A.equal(span.count, 12);
  A.equal(span.endExclusive, "2021-01-05T11:23:26.311");
  for (const stage of ["opening", "funds"]) {
    const first = clock => projectObservation(r, stage, "2020-01-17", clock);
    const last = (clock, now) =>
      projectObservation(r, stage, "2021-01-05", clock, now);
    A.match(first("14:32:34"), /早于本次问时/);
    A.match(first("14:32"), /只比较范围内/);
    A.doesNotMatch(first("14:32:35"), /只比较范围内|早于/);
    A.match(last(""), /核对终点.*只比较范围内/);
    A.match(
      last("11:23"),
      stage === "opening"
        ? /只比较范围内.*仅部分时段.*戊子月填实/
        : /只比较范围内.*与所列时段不重合/
    );
    const end = Date.parse(span.endExclusive + "+08:00");
    A.doesNotMatch(last("11:23", end - 1), /只比较范围内/);
    A.match(last("11:23", end), /只比较范围内/);
    A.doesNotMatch(last("11:23:26"), /只比较范围内|超出/);
    A.match(last("11:23:27"), /超出本次/);
  }
});

test("首尾残月与宫位没有冲填分开说明，签约仍按原问局", () => {
  const first = read("1901-01-03T09:00");
  const begin = projectTiming(first).coverage;
  A.equal(begin.count, 11);
  A.equal(begin.start, "1901-01-06T07:53:28.822");
  A.match(
    projectObservation(first, "funds", "1901-01-06", "07:53:28"),
    /超出本次/
  );
  A.match(
    projectObservation(first, "opening", "1901-01-06", "07:53"),
    /核对起点.*只比较范围内/
  );
  A.doesNotMatch(
    projectObservation(first, "funds", "1901-01-06", "07:53:29"),
    /超出本次|只比较范围内/
  );
  const now = Date.parse("2100-01-01T00:00+08:00");
  const last = read("2099-11-15T10:10");
  A.equal(projectTiming(last).coverage.count, 1);
  const check = clock =>
    projectObservation(last, "funds", "2099-12-07", clock, now);
  A.match(check("04:02:47"), /没有该宫的冲填时段.*转宫参照.*落在乙亥月填实/);
  A.match(check("04:02:48"), /超出本次/);
  A.match(
    check("04:02"),
    /核对终点.*只比较范围内.*仅部分时段.*可核部分全部重合/
  );
  const empty = read("2099-12-31T22:00");
  A.equal(projectTiming(empty).coverage.count, 0);
  A.match(
    projectObservation(empty, "opening", "2099-12-31", "22:01", now),
    /没有完整节月/
  );
  A.match(
    projectObservation(empty, "signing", "2099-12-31", "22:01", now),
    /签约候选/
  );
});

test("外层排法不一致或开门宫已变，三件事不沿用阴盘记录", () => {
  for (const method of ["chaibu", "zhirun"]) {
    const r = { ...read(), method };
    A.equal(projectTiming(r), null);
    for (const stage of ["signing", "opening", "funds"])
      A.throws(() => projectObservation(r, stage, "2006-03-21"), /本次项目/);
  }
  const r = read();
  const gate = r.c.cells[projectTiming(r).opening.n];
  gate.void = !gate.void;
  A.throws(() => projectTiming(r), /盘面与原问时间不符/);
  for (const stage of ["signing", "opening", "funds"])
    A.throws(
      () => projectObservation(r, stage, "2006-03-21"),
      /盘面与原问时间不符/
    );
});
