import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { timingWindows, rankSchedule, loveSchedule } from "./timing.mjs";

// 代问父亲升迁。时干岗位逢空，仍用原宫核对时间，不拿转入宫替代。
const time = "2036-12-12T16:39";
const r = consult(time, "rank", {
  present: true,
  target: "father",
  clientSex: "male",
  readerSex: "male",
});
A.deepEqual(r.c.patterns, ["星反吟", "门反吟"]);
A.match(r.detail, /星门全反吟.*白忙一场.*不能单凭两宫关系判定晋升/);
const point = r.data.timing.find(p => p.kind === "post");
A.deepEqual([point.stem, point.n], ["庚", 8]);
A.ok(r.c.cells[8].void && r.c.cells[8].horse);
const rows = timingWindows(time, point, {
  unit: "month",
  direction: "future",
  count: 1,
});
A.deepEqual(
  [rows.fill[0].pillar, rows.opposite[0].pillar, rows.oppositeLabel],
  ["辛丑", "丁未", "对宫冲实"]
);
const notes = rows.analysis.join("");
A.match(
  notes,
  /岗位原宫受限，艮八宫见空亡、庚击刑.*不据此判定调任顺利或职级提高/
);
A.match(
  notes,
  /空亡有迟象.*马星主动、主快.*星门全反吟，事情进展偏快.*原宫与全局快慢并见.*不代表事情能办成/
);
for (const targetPresent of [false, true]) {
  const q = consult(time, "rank", {
    present: true,
    target: "father",
    clientSex: "male",
    targetPresent,
  });
  A.ok(
    q.detail.includes(
      "岗位由艮八宫转到" + (targetPresent ? "震三" : "乾六") + "宫参看"
    )
  );
  A.match(q.detail, /艮八宫空亡、庚击刑.*不计助力.*应期仍查各自原宫/);
  const self = q.data.timing.find(t => t.kind === "self");
  const own = timingWindows(time, self, {
    unit: "month",
    direction: "future",
    count: 1,
  });
  A.match(
    own.analysis.join(""),
    /本次看离九宫，午填实，子冲动.*子年填坎只指该例/
  );
}

// W09 ¶4138–4164。书中己加戊原例的两种墓表不混用。
const date = "2007-04-15T15:41";
const original = consult(date, "rank", { present: true });
const [self, post, boss, peer] = original.data.timing;
A.deepEqual(original.c.pillars, ["丁亥", "甲辰", "己卯", "壬申"]);
A.deepEqual(
  [self, post, boss, peer].map(p => p.n),
  [6, 8, 4, 1]
);
const options = { unit: "month", direction: "future", count: 2 };
const periods = rankSchedule(date, self, options);
A.equal(periods.length, 12);
A.equal(periods.flatMap(p => p.roles).length, 16);
A.deepEqual(
  periods
    .filter(p => p.roles.length > 1)
    .map(p => [p.pillar, ...p.roles.map(r => r.point.kind + r.action)]),
  [
    ["甲辰", "self冲实", "boss填实"],
    ["乙巳", "self冲实", "boss填实"],
    ["庚戌", "self填实", "boss冲动"],
    ["辛亥", "self填实", "boss冲动"],
  ]
);
const annual = timingWindows(date, self, options);
A.doesNotMatch(annual.analysis.join(""), /入墓/);
A.match(annual.variant, /第十讲不取戊墓.*没有后续任命记录/);
A.ok(annual.opposite.every(z => !z.trigger.includes("墓")));
const father = consult(date, "rank", {
  present: true,
  target: "father",
  clientSex: "male",
  targetPresent: false,
});
A.ok(
  rankSchedule(date, father.data.timing[0], options).every(x =>
    x.roles.every(v => father.data.timing.includes(v.point))
  )
);
A.deepEqual(rankSchedule(date, boss, options), periods);
A.throws(() => rankSchedule(time, boss, options), /本次升迁/);
A.throws(() => rankSchedule(date, { ...boss }, options), /本次升迁/);
A.throws(
  () =>
    rankSchedule(
      date,
      consult(date, "job", { present: true }).data.timing[0],
      options
    ),
  /本次升迁/
);
let same = 0,
  tomb = 0,
  other = 0;
for (let i = 0; i < 60; i++) {
  const when = new Date(Date.UTC(2020, 0, i + 1, i % 24, 17))
    .toISOString()
    .slice(0, 16);
  const x = consult(when, "rank", { present: true });
  const all = x.data.timing;
  const query = {
    unit: ["year", "month", "day", "hour"][Math.floor(i / 2) % 4],
    direction: i % 2 ? "past" : "future",
    count: 2,
  };
  const table = rankSchedule(when, all[0], query);
  A.equal(table.flatMap(t => t.roles).length, all.length * 4);
  A.equal(new Set(table.map(t => t.start)).size, table.length);
  A.ok(
    table.every(
      (v, j) =>
        !j ||
        (query.direction === "past"
          ? v.start < table[j - 1].start
          : v.start > table[j - 1].start)
    )
  );
  for (const p of all) {
    const v = timingWindows(when, p, query);
    for (const z of [...v.fill, ...v.opposite]) {
      const slot = table.find(t => t.start === z.start);
      A.equal(slot.endExclusive, z.endExclusive);
      A.equal(
        slot.roles.find(r => r.point === p).action,
        v.fill.includes(z) ? "填实" : x.c.cells[p.n].void ? "冲实" : "冲动"
      );
      if (slot.roles.filter(r => r.point.n === p.n).length > 1) same++;
      if (z.trigger.includes("可对照冲墓")) tomb++;
      if (z.trigger.includes("未冲墓支")) other++;
    }
  }
}
A.ok(same && tomb && other);
console.log("升迁合时段、同宫及冲墓支分列", { same, tomb, other });

// W09 ¶3152 两人原宫分列。另核配偶同宫和代问孩子双方相对，均不因转宫替换取期位置。
let pairs = 0;
for (const [when, opts, numbers] of [
  ["2005-11-18T09:10", {}, [9, 4]],
  ["2005-01-01T12:00", { target: "spouse" }, [1, 1]],
  ["2025-08-01T13:41", { target: "son", clientSex: "male" }, [7, 3]],
]) {
  const points = consult(when, "love", { present: true, ...opts }).data.timing;
  A.deepEqual(
    points.map(v => v.n),
    numbers
  );
  A.throws(() => rankSchedule(when, points[0], options), /本次升迁/);
  A.throws(() => loveSchedule(when, { ...points[0] }, options), /本次感情/);
  A.throws(
    () =>
      loveSchedule(
        when,
        consult(when, "rank", { present: true }).data.timing[0],
        options
      ),
    /本次感情/
  );
  for (const direction of ["past", "future"])
    for (const unit of ["year", "month", "day", "hour"]) {
      const query = { unit, direction, count: 2 };
      const list = loveSchedule(when, points[0], query);
      A.deepEqual(list, loveSchedule(when, points[1], query));
      A.equal(list.length, numbers[0] === 9 ? 8 : 4);
      A.equal(new Set(list.map(v => v.start)).size, list.length);
      for (const point of points) {
        const expected = timingWindows(when, point, query);
        for (const window of [...expected.fill, ...expected.opposite]) {
          const period = list.find(v => v.start === window.start);
          A.equal(period.endExclusive, window.endExclusive);
          const item = period.roles.find(v => v.point === point);
          A.ok(window.trigger.includes(item.action));
        }
      }
      pairs += list.length;
    }
}
console.log("双方分宫、同宫、相对，面问及代问", pairs, "段");
