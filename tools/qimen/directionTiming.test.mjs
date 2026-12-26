import A from "node:assert/strict";
import { chart, manualChart } from "./chart.mjs";
import { directionTiming } from "./directionTiming.mjs";
import { consult, subjectName } from "./read.mjs";
import { timingWindows } from "./timing.mjs";

const time = "2026-03-15T17:30";
const ask = options =>
  consult(time, "space", { present: true, seat: "前", ...options });
for (const [seat, n, fill, opposite] of [
  ["前", 9, "午", "子"],
  ["后", 1, "子", "午"],
  ["左", 3, "卯", "酉"],
  ["右", 7, "酉", "卯"],
  ["左前", 4, "辰、巳", "戌、亥"],
  ["右后", 6, "戌、亥", "辰、巳"],
  ["右前", 2, "未、申", "丑、寅"],
  ["左后", 8, "丑、寅", "未、申"],
]) {
  const { c, data } = ask({ seat });
  A.equal(data.seat, n);
  A.equal(data.timing.length, 1);
  const [p] = data.timing;
  A.deepEqual(
    [p.kind, p.stem, p.n, p.fill, p.opposite],
    ["seat", null, n, fill, opposite]
  );
  A.equal(p.role, "现场来问者（预测师" + seat + "方）");
  for (const unit of ["year", "month", "day", "hour"]) {
    for (const direction of ["past", "future"]) {
      const options = { unit, direction, count: 2 };
      const v = timingWindows(time, p, options);
      A.equal(v.fill.length, 2);
      A.equal(v.opposite.length, 2);
      A.equal(v.oppositeLabel, c.cells[n].void ? "对宫冲实" : "对宫冲动");
      A.ok(v.fill.every(r => fill.includes(r.branch)));
      A.ok(v.opposite.every(r => opposite.includes(r.branch)));
      A.match(v.analysis.join(""), /预测师.*原宫.*W02 ¶119.*W03 ¶20/s);
      A.match(v.analysis.join(""), /远事看流年、节月，近事看日、时辰/);
      A.ok(
        v.analysis
          .join("")
          .includes(
            "当前按" +
              { year: "流年", month: "节月", day: "日", hour: "时辰" }[unit] +
              "查看"
          )
      );
      A.doesNotMatch(v.analysis.join(""), /undefined|null/);
    }
  }
}
for (const relation of ["peer", "junior", "senior"])
  A.equal(ask({ relation }).data.timing[0].n, 9);
for (const options of [
  { seat: "" },
  { present: false },
  { relation: "solo" },

  { method: "chaibu" },
  { method: "zhirun" },
])
  A.equal(ask(options).data.timing, undefined);
for (const target of Object.keys(subjectName).filter(k => k !== "self"))
  for (const present of [true, false])
    for (const targetPresent of [true, false]) {
      const { data } = ask({
        target,
        present,
        targetPresent,
        clientSex: "male",
        readerSex: "female",
      });
      A.equal(data.timing, undefined);
      A.equal(data.meeting, true);
    }
// 自占者在相对坐标中心，不能用自己的前后左右定位自己。
for (const method of ["yinpan", "zhirun", "chaibu"]) {
  const solo = { relation: "solo", method, readerSex: "female" };
  for (const seat of ["前", "右前", "右", "右后", "后", "左后", "左", "左前"]) {
    const r = ask({ ...solo, seat });
    A.equal(r.data.seat, undefined);
    A.equal(r.data.timing, undefined);
    A.match(r.detail, /自占本人.*参照/);
    A.doesNotMatch(r.detail, /方看.*宫/);
    A.equal(!!r.data.meeting, method === "yinpan");
  }
  for (const target of Object.keys(subjectName).filter(k => k !== "self")) {
    for (const targetPresent of [true, false]) {
      const r = ask({ ...solo, target, targetPresent });
      A.equal(r.data.seat, targetPresent ? 9 : undefined);
      A.equal(r.data.timing, undefined);
    }
  }
}
const direct = { present: true, seat: "前" };
A.equal(directionTiming({ ...chart(time), time: undefined }, direct), null);
A.equal(directionTiming(chart(time), { ...direct, seat: "fixed" }), null);
for (const person of [
  {},
  { target: "mother", targetPresent: true, clientSex: "female" },
]) {
  const r = ask({ ...person, seat: "fixed" });
  A.equal(r.data.seat, undefined);
  A.equal(r.data.timing, undefined);
  A.equal(r.data.meeting, true);
  A.match(r.detail, /固定座位.*不按座位定位或取期/);
  A.doesNotMatch(r.detail, /方看.*宫|转身后会改变/);
  A.match(r.ref, /W27 ¶2049–2050/);
}
A.doesNotMatch(ask({ present: false, seat: "fixed" }).detail, /固定座位/);
A.equal(directionTiming(manualChart(time, 3), direct), null);
A.throws(
  () => directionTiming(chart(time), { ...direct, seat: "正南" }),
  /可见座位/
);
const point = ask().data.timing[0];
const options = { unit: "day", direction: "future", count: 1 };
A.throws(() => timingWindows(time, { ...point }, options), /本次阴盘/);
A.throws(() => timingWindows("2026-03-15T17:31", point, options), /本次阴盘/);
console.log(
  "可见座位八方、四种尺度双向冲填、空亡原宫与代问遥测自占他法隔离通过"
);

A.equal(
  directionTiming(
    { ...chart(time), purpose: "birth" },
    { present: true, seat: "前" }
  ),
  null
);
