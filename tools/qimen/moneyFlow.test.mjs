import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { birthTiming } from "./birthTiming.mjs";
import {
  capitalAndSales,
  birthBusiness,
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
    if (c.sales.star === "英") {
      A.match(detail, /天英仅限表演、唱歌等演艺行业取财，本盘不取/);
      A.doesNotMatch(detail, /本盘取天英为财星/);
    } else A.ok(detail.includes("本盘取天" + c.sales.star + "为财星"));
    A.equal(c.financeStar.includes("居首"), c.sales.star === "心");
    if (c.salesMarks.length) A.match(c.financeStar, /受限.*不能/);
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

// 天地盘主干、寄干、值符甲均按原宫核查。同一宫的阻碍只列一次。
for (const [t, restriction] of [
  ["1993-01-01T16:15", "生门宫见门迫"],
  ["1993-01-02T14:15", "生门宫见癸击刑"],
  ["1993-01-02T20:15", "资金宫见门迫、戊击刑，生门宫见辛击刑"],
  ["1993-01-03T04:15", "资金宫见空亡、丙入墓，生门宫见门迫"],
  ["1993-01-04T22:15", "生门宫见丁入墓"],
  ["2027-01-05T06:00", "共用宫见甲入墓"],
  ["2028-02-01T00:00", "共用宫见壬击刑"],
  ["2028-02-01T10:00", ""],
]) {
  const pan = chart(t);
  const c = capitalAndSales(pan);
  A.equal(c.limitation, restriction ? restriction + "，受阻不计助力。" : "");
  const note = birthBusiness({
    ...pan,
    hour: pan.locate(pan.pillars[3][0]),
    cells: Object.values(pan.cells),
  });
  for (const label of new Set([...c.capitalMarks, ...c.salesMarks]))
    A.equal(
      note.split(label).length - 1,
      c.link !== "同宫" &&
        c.capitalMarks.includes(label) &&
        c.salesMarks.includes(label)
        ? 2
        : 1
    );
  A.equal(note.includes("受阻不计助力"), !!restriction);
  if (restriction) {
    A.match(note, /若有经营.*资金戊.*生门.*核对商品利润.*食神.*时干/);
    if (c.link === "同宫")
      A.match(
        note,
        t === "2028-02-01T00:00"
          ? /资金戊与生门同在巽四宫（壬击刑），受阻不计助力/
          : /资金戊与生门同在坤二宫（甲入墓），受阻不计助力/
      );
  } else {
    A.equal(
      note,
      c.link === "同宫"
        ? "若有经营，周转看戊在巽四宫，交易看生门在巽四宫。核对商品利润时，食神戊落巽四宫，时干戊落巽四宫。两者同宫，另看实际订单和复购。"
        : "若有经营，周转看戊在乾六宫，交易看生门在艮八宫。核对商品利润时，食神戊落乾六宫，时干癸落震三宫。需要主动推广，核算获客成本。"
    );
  }
  for (const present of [true, false]) {
    const r = consult(t, "money", { present });
    A.doesNotMatch(r.detail, /生助/);
    A.equal(r.detail.includes("受阻不计助力"), !!restriction);
    if (restriction) A.equal(r.detail.split(c.limitation).length, 2);
    A.equal(!!r.data.timing, c.link === "同宫");
    if (restriction.startsWith("生门宫")) A.match(r.title, /先查订单/);
  }
}

// 同一市场生两家产品。艮八无阻，坤二门迫，面测与遥测只交换企业身份。
for (const present of [true, false]) {
  const r = consult("1994-03-02T04:27", "goods", {
    present,
    trade: "competition",
  });
  A.ok(
    r.detail.includes(
      (present ? "我方" : "对方") + "己在艮八宫，需求可能走在供货前面"
    )
  );
  A.ok(
    r.detail.includes(
      (present ? "对方" : "我方") + "戊在坤二宫，原宫有阻，先核实订单和交付"
    )
  );
}
for (const time of ["1994-03-01T08:27", "1994-03-02T00:27"]) {
  const r = consult(time, "money", { present: true });
  A.match(r.detail, /库存看经营者.*原宫有阻，先比对现货/);
  A.doesNotMatch(r.detail, /畅销/);
}
// 遥测月干取经营者。经营者原宫地己击刑，市场原宫空亡兼癸击刑，各自核查。
const remote = "1994-03-02T06:27";
const report = consult(remote, "money", { present: false });
A.match(report.detail, /经营者丙与产品戊，原宫有阻.*市场癸，原宫有阻/);
for (const method of ["zhirun", "chaibu"])
  A.match(
    consult(remote, "money", { present: false, method }).detail,
    /市场癸，需求可能走在供货前面/
  );
const hosted = consult("1994-03-04T04:27", "money", { present: false });
A.equal(hosted.c.cells[9].sky, "戊辛");
A.match(hosted.detail, /产品戊.*市场丙，原宫有阻/);

// 生时盘资金与产品分开。产品与资金分别查阻力，巽四地壬击刑不归食神己。
const owner = buildBaziChart({
  year: 1994,
  month: 3,
  day: 2,
  hour: 22,
  minute: 27,
  gender: "female",
  trueSolarTime: false,
  autoChinaDst: false,
  timezoneOffsetMinutes: 480,
});
const { pan, years } = getBirthQimenYears(owner, { year: 2029 });
const cash = birthTiming(owner, years[0], years[0].segments[0], pan).cash;
A.equal(cash.limitation, "共用宫见壬击刑，受阻不计助力。");
A.equal(pan.cells[8].void, true);
A.match(cash.goods, /食神己在乾六，时干辛在艮八，原宫有阻/);
const note = birthBusiness({
  ...pan,
  hour: pan.locate("辛"),
  cells: Object.values(pan.cells),
});
A.match(
  note,
  /资金戊与生门同在巽四宫（壬击刑），受阻不计助力.*食神己在乾六，时干辛在艮八。原宫有阻/
);
A.doesNotMatch(note, /需求可能走在供货前面/);
console.log("产品分宫、市场空刑、寄辛击刑、库存隔离与生时对照通过");

for (const [date, stem, hit, miss] of [
  ["2027-01-05T04:00", "甲", "丑", "寅"],
  ["2027-03-30T10:00", "乙", "丑", "寅"],
  ["2027-02-03T12:00", "丙", "辰", "巳"],
  ["2027-01-09T02:00", "丁", "未", "申"],
]) {
  const [point] = consult(date, "money", { present: true }).data.timing;
  for (const unit of ["year", "month", "day", "hour"])
    for (const direction of ["past", "future"]) {
      const r = timingWindows(date, point, { unit, direction, count: 2 });
      A.equal(r.opposite.length, 2);
      A.ok(
        r.opposite.find(x => x.branch === hit).trigger.includes(stem + "入墓")
      );
      A.ok(
        r.opposite.find(x => x.branch === hit).trigger.includes("可对照冲墓")
      );
      A.ok(
        r.opposite.find(x => x.branch === miss).trigger.includes("未冲墓支")
      );
      A.ok(r.fill.every(x => !x.trigger.includes("冲墓")));
      A.match(r.analysis.join(""), /神奇之门.*不增收款时段/);
    }
}
