import A from "node:assert/strict";
import test from "node:test";
import { chart } from "./chart.mjs";
import {
  dayPeriods,
  layoutEnd,
  layoutWindow,
  layoutTrialWindow,
  periodEnd,
} from "./election.mjs";
import { gateMatch } from "./layoutAudit.mjs";
import { monthTrials, verifyOpeningTime } from "./layoutMonth.mjs";

function plans(date) {
  const audit = [];
  for (const row of monthTrials(date.slice(0, 7), [], entry => {
    if (entry.time.startsWith(date) && gateMatch(entry)) audit.push(entry);
  })) {
    if (row.date === date)
      return {
        audit,
        six: row.hits.filter(h => h.state === "无四害待审"),
      };
  }
  A.fail("未排到交节日");
}

test("大雪前仅一分钟，同局同转同方也须在交节后重新选择", () => {
  const day = "2072-12-06";
  const { six } = plans(day);
  const before = six.find(h => h.time === day + "T14:55");
  const after = six.find(h => h.time === day + "T14:56");
  for (const e of [before, after]) {
    A.deepEqual([e.ju, e.delta, e.roles[0].direction], [2, 1, "正西"]);
    A.equal(verifyOpeningTime(e, [], e.time.slice(11)).day, 7);
  }
  A.deepEqual([before.endExclusive, after.endExclusive], ["14:56", "16:55"]);
  A.equal(periodEnd(before.time), "14:55:57");
  A.deepEqual([before.pillars[1], after.pillars[1]], ["辛亥", "壬子"]);
  A.equal(verifyOpeningTime(before, [], "14:55:56").day, 7);
  A.throws(() => verifyOpeningTime(before, [], "14:55:57"), /已交节/);
  A.throws(() => verifyOpeningTime(before, [], "14:55:60"), /不含结束/);
  A.equal(verifyOpeningTime(after, [], "14:56:01").day, 7);
  A.throws(() => verifyOpeningTime(before, [], "14:56"), /不含结束/);
  A.throws(() => verifyOpeningTime(after, [], "14:55"), /不含结束/);
  A.throws(
    () =>
      verifyOpeningTime(
        { ...before, endExclusive: after.endExclusive },
        [],
        "14:55"
      ),
    /重新筛选/
  );
  A.throws(
    () => verifyOpeningTime({ ...after, pillars: before.pillars }, [], "14:56"),
    /重新筛选/
  );
  A.throws(() => verifyOpeningTime(before, [3], "14:55"), /重新筛选/);
});

test("冬至后仅一分钟，全格保留限制，换遁前和换时后均拒绝", () => {
  const day = "1991-12-22";
  const { audit } = plans(day);
  const e = audit.find(h => h.time === day + "T16:54" && h.delta === 0);
  A.deepEqual(
    [chart(day + "T16:53").dun, e.dun, e.ju, e.endExclusive, e.status],
    ["阴", "阳", 6, "16:55", "另有限制"]
  );
  for (const t of ["16:53", "16:55"])
    A.throws(() => verifyOpeningTime(e, [], t), /不含结束/);
  A.throws(
    () => verifyOpeningTime({ ...e, dun: "阴" }, [], "16:54"),
    /重新筛选/
  );
  A.throws(
    () => verifyOpeningTime({ ...e, status: "组合待审" }, [], "16:54"),
    /重新筛选/
  );
  A.equal(verifyOpeningTime(e, [], "16:54").day, 3);
  A.equal(verifyOpeningTime(e, [], "16:54:59").day, 3);
  A.throws(() => verifyOpeningTime(e, [], "16:55:00"), /不含结束/);
});

test("天刑剔除仅限普通择吉，冬至前后自选局分别锁遁", () => {
  const day = "2060-12-21";
  const { six } = plans(day);
  const periods = [...dayPeriods(day, 0)];
  const before = six.find(h => h.time === day + "T10:55");
  A.ok(verifyOpeningTime(before, [], "11:01:07"));
  A.throws(() => verifyOpeningTime(before, [], "11:01:08"), /已交节.*11:01:08/);
  for (const [start, end, dun, ju] of [
    ["10:55", "11:02", "阴", 1],
    ["11:02", "12:55", "阳", 8],
  ]) {
    const p = periods.find(p => p.start === start);
    A.ok(p.board.exclusions.includes("天刑"));
    A.deepEqual(p.check, []);
    const e = six.find(h => h.time === day + "T" + start);
    A.deepEqual([e.endExclusive, e.dun, e.ju], [end, dun, ju]);
    A.equal(verifyOpeningTime(e, [], start).hour, 7);
    A.throws(() => verifyOpeningTime(e, [], end), /不含结束/);
  }
});

test("中气不换四柱和遁，过交节秒也不能沿用原选项", () => {
  const date = "1964-10-23";
  const { audit } = plans(date);
  const early = audit.find(
    e => e.ju === 9 && e.delta === 0 && e.time.endsWith("T16:55")
  );
  const a = chart(date + "T17:20:30"),
    b = chart(date + "T17:20:31");
  A.deepEqual(a.pillars, b.pillars);
  A.equal(a.dun, b.dun);
  A.notEqual(a.term, b.term);
  A.equal(periodEnd(early.time), "17:20:31");
  A.equal(verifyOpeningTime(early, [], "17:20:30").day, 3);
  A.throws(() => verifyOpeningTime(early, [], "17:20:31"), /已交节/);
});

test("实刻布局晚子时止于交节、换时或历表末端，普通择吉不跟排", () => {
  for (const [time, end] of [
    ["2027-11-07T23:38:24", "23:38:25"],
    ["2027-11-07T23:38:25", "次日00:55"],
    ["2031-05-05T22:55", "次日00:35:04"],
    ["2026-12-31T23:59:59", "次日00:55"],
    ["2048-06-20T23:53:46", "23:53:47"],
    ["2058-12-21T23:24:44", "23:24:45"],
    ["2099-12-31T22:55", "次日00:00"],
  ]) {
    A.equal(
      layoutWindow(time),
      time.replace("T", " ") + "–" + end + "（不含结束时刻）"
    );
    A.equal(layoutEnd(time), end.replace("次日", ""));
    A.equal(periodEnd(time), undefined);
  }
  A.equal(layoutEnd("2072-12-06T14:55"), "14:56");
  A.equal(
    layoutWindow("2072-12-06T14:55"),
    "2072-12-06 14:55–14:55:57（不含结束时刻）"
  );
});

test("逐时休门可改填同段内更早的秒数，交节与历表首尾仍分段", () => {
  for (const [time, expected] of [
    ["2037-10-23T09:49:37", "2037-10-23 08:55–09:49:38"],
    ["2037-10-23T09:49:38", "2037-10-23 09:49:38–10:55"],
    ["2031-05-06T00:35:03", "2031-05-05 22:55–次日00:35:04"],
    ["2031-05-06T00:35:04", "2031-05-06 00:35:04–00:55"],
    ["2027-01-01T00:21", "2026-12-31 22:55–次日00:55"],
    ["1901-01-01T00:23", "1901-01-01 00:00–00:55"],
    ["2099-12-31T23:59:59", "2099-12-31 22:55–次日00:00"],
  ])
    A.equal(layoutTrialWindow(time), expected + "（不含结束时刻）");
});
