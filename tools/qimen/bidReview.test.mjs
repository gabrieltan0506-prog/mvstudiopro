import A from "node:assert/strict";
import { test } from "node:test";
import { chart, manualChart } from "./chart.mjs";
import { consult } from "./read.mjs";
import { bidReview } from "./bidReview.mjs";

// W14 ¶986–988 只有巳时和当晚获讯，10:00 是巳时复排用点。以下分秒仅作边界测试。
const { c, data } = consult("2006-02-12T10:00", "sport", { present: true });
const blank = { date: "", time: "" };
const record = (time = "", date = "2006-02-12") => ({ date, time });
const now = Date.parse("2006-02-22T12:00:00+08:00");

test("当晚获讯不补开标，复排标事在震三，日支按子初分列", () => {
  const { stem, n, entries } = bidReview(c, [blank, record()], now);
  A.equal(data.timing, undefined);
  A.deepEqual([stem, n, c.ju, c.cells[n].void], ["乙", 3, 6, true]);
  A.deepEqual(entries, [
    {
      label: "获知结果",
      date: "2006-02-12",
      order: "与问时同日，先后待核",
      points: [
        { when: "22:55 前", pillar: "壬申", day: 2, match: "不同宫且不相对" },
        { when: "22:55 起", pillar: "癸酉", day: 7, match: "对宫" },
      ],
    },
  ]);
  const today = Date.parse("2006-02-12T22:55:00+08:00");
  for (const [at, count] of [
    [today - 1, 1],
    [today, 2],
  ])
    A.equal(
      bidReview(c, [record(), blank], at).entries[0].points.length,
      count
    );
});
test("同一项目的事件分核，坐标始终取原问时干，日支同宫也不推出结果", () => {
  const stages = records =>
    bidReview(c, records, now).entries.map(r => [
      r.label,
      r.order,
      r.points.map(p => [p.pillar, p.day, p.match]),
    ]);
  A.deepEqual(stages([record("22:54"), record("22:55")]), [
    ["实际开标", "问后", [["壬申", 2, "不同宫且不相对"]]],
    ["获知结果", "问后", [["癸酉", 7, "对宫"]]],
  ]);
  A.deepEqual(
    stages([record("09:59"), record("10:00")]).map(e => e[1]),
    ["问前", "与问时同分钟"]
  );
  A.deepEqual(stages([blank, record("10:00", "2006-02-19")]), [
    ["获知结果", "问后", [["己卯", 3, "同宫"]]],
  ]);
  A.deepEqual(stages([blank, blank]), []);
});
test("有时无日、无效日期、未来、先后矛盾及其他盘不归当前竞标", () => {
  for (const bad of [
    record("09:00", ""),
    record("24:00"),
    record("12:00", "2006-02-29"),
    record("", "1900-12-31"),
    record("", "2100-01-01"),
    record("12:01", "2006-02-22"),
  ])
    A.throws(() => bidReview(c, [blank, bad], now));
  A.throws(
    () => bidReview(c, [record("10:01"), record("10:00")], now),
    /获讯早于开标/
  );
  A.throws(
    () => bidReview(c, [record("", "2006-02-13"), record()], now),
    /早于/
  );
  A.throws(() => bidReview(c, [blank], now));
  for (const other of [
    chart(c.time, "chaibu"),
    chart(c.time, "zhirun"),
    manualChart(c.time, 6),
    { ...c, purpose: "birth" },
  ])
    A.throws(() => bidReview(other, [record(), blank], now), /原盘/);
});

test("开标与获讯只看原问局，不采自选局、转宫或替换的定位", () => {
  const verify = board =>
    bidReview(board, [record("22:54"), record("22:55")], now);
  const natural = verify(c);
  A.equal(natural.n, 3);
  A.deepEqual(verify({ ...c, locate: () => 8 }), natural);
  for (const board of [
    { ...manualChart(c.time, 7), manual: false },
    { ...c, cells: { ...c.cells, 3: { ...c.cells[3], shiftedOuter: "己" } } },
    { ...c, pillars: [...c.pillars.slice(0, 3), "丙午"] },
    { ...c, time: "2006-02-12T12:00" },
  ])
    A.throws(() => verify(board), /盘面与原问时间不符/);
});

test("同日有一项缺时，开标与获讯只排除先后不可能的部分", () => {
  const days = (first, last) =>
    bidReview(c, [record(first), record(last)], now).entries.map(e =>
      e.points.map(p => p.pillar)
    );
  A.deepEqual(days("22:55", ""), [["癸酉"], ["癸酉"]]);
  A.deepEqual(days("", "22:54"), [["壬申"], ["壬申"]]);
  A.deepEqual(days("", "22:55"), [["壬申", "癸酉"], ["癸酉"]]);
  A.deepEqual(days("22:54", ""), [["壬申"], ["壬申", "癸酉"]]);
  A.deepEqual(days("", ""), [
    ["壬申", "癸酉"],
    ["壬申", "癸酉"],
  ]);
});

test("缺时按记录交集显示，不把子初或已知的另一项当成记录时刻", () => {
  const ranges = (first, last, at = now) =>
    bidReview(c, [first, last], at).entries.map(e => e.points.map(p => p.when));
  A.deepEqual(ranges(record("23:20"), record()), [
    ["23:20"],
    ["23:20 起至次日 00:00 前"],
  ]);
  A.deepEqual(ranges(record(), record("09:07")), [
    ["00:00 起至09:08 前"],
    ["09:07"],
  ]);
  A.deepEqual(ranges(record(), record("22:55"))[0], [
    "22:55 前",
    "22:55 起至22:56 前",
  ]);
  A.deepEqual(ranges(record("22:55"), record("22:55")), [["22:55"], ["22:55"]]);
  const cut = Date.parse("2006-02-12T22:55:00+08:00");
  A.deepEqual(ranges(record("22:54"), record(), cut)[1], [
    "22:54 起至22:55 前",
    "22:55 起至录入时 22:55:00",
  ]);
  A.deepEqual(ranges(record("22:54"), record(), cut - 27000)[1], [
    "22:54 起至录入时 22:54:33",
  ]);
  A.deepEqual(ranges(record("23:59"), record("", "2006-02-13"))[1], [
    "22:55 前",
    "22:55 起",
  ]);
});

test("同分钟开标与获讯分秒核先后，缺秒一栏仅列仍可能的范围", () => {
  const ask = chart("2006-02-12T10:00:30");
  const check = (a, b, at = now) =>
    bidReview(ask, [record(a), record(b)], at).entries;
  const orders = (...values) => check(...values).map(e => e.order);
  const when = (...values) =>
    check(...values).map(e => e.points.map(p => p.when));
  A.deepEqual(orders("10:00:29", "10:00:31"), ["问前", "问后"]);
  A.deepEqual(orders("10:00:30", "10:00:30"), ["与问时同秒", "与问时同秒"]);
  A.deepEqual(orders("10:00:00", "10:00"), ["问前", "与问时同分钟"]);
  A.throws(() => check("10:00:31", "10:00:30"), /获讯早于开标/);
  A.deepEqual(orders("10:00", "10:00:29"), ["问前", "问前"]);
  A.deepEqual(orders("10:00:31", "10:00"), ["问后", "问后"]);
  A.deepEqual(when("10:00", "10:00:29"), [
    ["10:00（仅核 10:00:00 至 10:00:29）"],
    ["10:00:29"],
  ]);
  A.deepEqual(when("10:00:31", "10:00"), [
    ["10:00:31"],
    ["10:00（仅核 10:00:31 至 10:00:59）"],
  ]);
  A.deepEqual(when("", "22:55:00")[0], ["22:55 前", "22:55 起至22:55:01 前"]);
  A.deepEqual(when("22:54:59", "")[1], ["22:54:59 起至22:55 前", "22:55 起"]);
  A.deepEqual(when("23:59:59", "")[1], ["23:59:59 起至次日 00:00 前"]);
  const cut = Date.parse(ask.time + "+08:00");
  A.throws(() => check("10:00", "10:00:31", cut + 999), /尚未发生/);
  for (const b of ["10:00", ""])
    A.deepEqual(orders("10:00:30", b, cut), [
      "与问时同秒",
      "按记录范围仅余问时这一秒",
    ]);
  A.deepEqual(when("10:00:30", "10:00", cut)[1], ["10:00（仅核 10:00:30）"]);
  A.deepEqual(
    when("10:00:30", "10:00", cut + 999),
    when("10:00:30", "10:00", cut)
  );
  for (const bad of ["10:00:1", "10:00:60", "10:00:59.000"])
    A.throws(() => check("", bad));
});
