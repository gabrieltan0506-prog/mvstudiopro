import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { birthTimingView, periodHeading } from "./birthTiming.mjs";
const escape = x => x;
for (const method of ["yinpan", "zhirun", "chaibu"]) {
  for (const minute of [11, 12]) {
    const chart = buildBaziChart({
      year: 2004,
      month: 11,
      day: 12,
      hour: 10,
      minute,
      gender: "male",
      trueSolarTime: false,
      autoChinaDst: true,
      splitZiHour: true,
    });
    const { pan, years } = getBirthQimenYears(
      chart,
      { fromYear: 2021, toYear: 2023 },
      method
    );
    const saved = JSON.stringify(years);
    const y = years[minute === 12 ? 1 : 2];
    const [a, b] = y.segments;
    const first = periodHeading(y, a, escape, chart),
      last = periodHeading(y, b, escape, chart);
    A.equal(y.segments.length, 2);
    A.equal(a.to, b.from);
    A.match(minute === 12 ? last : first, /2023-02-04 10:42:33/);
    A.equal(minute === 12 ? b.to : a.from, "2023-02-04 10:42:32");
    A.equal(
      a.to,
      minute === 12 ? "2023-02-04 10:12:00" : "2023-02-04 12:11:00"
    );
    A.ok(first.includes(a.to) && last.includes(a.to));
    if (minute === 12) {
      A.match(first, /丁丑大运 · 提前进气/);
      A.match(last, /丁丑大运 · 正式交运/);
      const view = birthTimingView(chart, y, a, pan, escape);
      A.match(view, /提前进气/);
      A.doesNotMatch(view, /正式行运|当令大运/);
      A.doesNotMatch(birthTimingView(chart, y, b, pan, escape), /提前进气/);
    } else {
      A.match(first, /丙子大运/);
      A.match(last, /丁丑大运 · 正式交运/);
      A.doesNotMatch(first + last, /提前进气/);
    }
    const later = getBirthQimenYears(
      chart,
      { fromYear: 2027, toYear: 2028 },
      method
    ).years;
    const [change, next] = later;
    const [stem, branch] = change.segments;
    A.equal(stem.half, "stem");
    A.equal(branch.half, "branch");
    A.doesNotMatch(periodHeading(change, stem, escape, chart), /换令|正式交运/);
    const label = periodHeading(change, branch, escape, chart);
    A.match(label, /丁丑大运 · 换令（运干丁转运支丑）/);
    A.doesNotMatch(label, /正式交运|提前进气/);
    A.doesNotMatch(
      periodHeading(next, next.segments[0], escape, chart),
      /换令|正式交运/
    );
    for (const segments of [[branch], [{ ...stem, approximate: true }, branch]])
      A.doesNotMatch(
        periodHeading({ ...change, segments }, branch, escape, chart),
        /换令|正式交运/
      );
    const unknown = { ...a, approximate: true };
    A.doesNotMatch(
      periodHeading({ ...y, segments: [unknown, b] }, b, escape, chart),
      /正式交运/
    );
    const clone = { ...a, approximate: true };
    A.ok(
      periodHeading({ ...y, segments: [clone] }, clone, escape, chart).includes(
        a.from
      )
    );
    A.equal(JSON.stringify(years), saved);
  }
}
console.log("三法同日交运前后、原始切点与近似段通过");

// 提前段的专题标题与主段一致，双方同宫只标一次原宫限制。
for (const [year, month, day, hour, minute, fromYear] of [
  [1989, 1, 5, 5, 16, 2019],
  [1983, 4, 27, 22, 2, 2009],
]) {
  const chart = buildBaziChart({
    year,
    month,
    day,
    hour,
    minute,
    gender: "male",
    trueSolarTime: false,
    autoChinaDst: true,
    splitZiHour: true,
  });
  const {
    pan,
    years: [y],
  } = getBirthQimenYears(chart, { fromYear, toYear: fromYear });
  const [a, b] = y.segments;
  A.ok(a.earlyEntry);
  const h = birthTimingView(chart, y, a, pan, escape);
  A.doesNotMatch(h, /当令运/);
  A.match(h, /cash-check[^]*食伤生财[^]*提前进气/);
  A.match(h, /relationship-check[^]*<b>提前进气<\/b>/);
  if (b) {
    A.ok(!b.earlyEntry);
    A.equal(a.to, b.from);
    A.equal(h.split("双方共用宫受限：空亡、乙入墓").length, 2);
    const later = birthTimingView(chart, y, b, pan, escape);
    A.doesNotMatch(later, /提前进气/);
    A.match(later, /relationship-check[^]*<b>当令运<\/b>/);
  }
}

// 缺交运时刻的旧表按交接前后对照，不将上一年的进气延续成第二个全年段。
const base = buildBaziChart({
  year: 1961,
  month: 6,
  day: 28,
  hour: 16,
  minute: 17,
  gender: "male",
  trueSolarTime: false,
  timezoneOffsetMinutes: 480,
  splitZiHour: true,
  autoChinaDst: false,
});
for (const change of [{ startLocal: null }, { startYearUncertain: true }]) {
  const chart = {
    ...base,
    luck: {
      ...base.luck,
      steps: base.luck.steps.map(s => (s.step === 7 ? { ...s, ...change } : s)),
    },
  };
  const query = { fromYear: 2027, toYear: 2029 };
  const { years, pan } = getBirthQimenYears(chart, query);
  const [, y, next] = years;
  A.deepEqual(
    y.segments.map(s => s.luck.step),
    [6, 7]
  );
  A.ok(y.segments.every(s => s.approximate && !s.earlyEntry));
  for (const year of [y, next])
    for (const s of year.segments) {
      const label = periodHeading(year, s, escape, chart);
      A.match(label, /估算/);
      A.doesNotMatch(label, /年初 至 年末|正式交运/);
      A.doesNotMatch(
        birthTimingView(chart, year, s, pan, escape),
        /cash-check|relationship-check|岗位压力有同源线索/
      );
    }
  A.match(periodHeading(y, y.segments[0], escape, chart), /交运前/);
  A.match(periodHeading(y, y.segments[1], escape, chart), /交运后/);
}
console.log("估算交运保留两步，交接前后均不当作完整年度");

// 首步进气还未正式交运，保留节月名称和运段边界，不给该月应期时刻。
for (const method of ["yinpan", "chaibu", "zhirun"]) {
  const b = buildBaziChart({
    year: 2021,
    month: 10,
    day: 13,
    hour: 8,
    minute: 42,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
  });
  const {
    pan,
    years: [y],
  } = getBirthQimenYears(b, { year: 2029 }, method);
  const s = y.segments[0];
  A.ok(s.earlyEntry && s.luck.step === 1);
  const trial = birthTimingView(b, y, s, pan, escape);
  A.match(trial, /首运前进气试算.*只核节月，不定应期/);
  A.match(trial, /己巳月 · 节月试算/);
  A.doesNotMatch(trial, /岁运同向|可能事件应期|\d\d:\d\d:\d\d/);
  A.match(periodHeading(y, s, escape, b), /2029-02-03 21:20:38/);
  const adult = buildBaziChart({
    year: 1974,
    month: 12,
    day: 19,
    hour: 22,
    minute: 55,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
  });
  const other = getBirthQimenYears(adult, { year: 2027 }, method);
  A.ok(
    other.years[0].segments.some(z =>
      /月 · 2027-/.test(
        birthTimingView(adult, other.years[0], z, other.pan, escape)
      )
    )
  );
}
console.log("三法首运进气保留节月不列应期，已交运保留节月时刻通过");

// 同一明印，分别列出八字取的月干和奇门核对的月支。运年同字只记一次。
{
  const at = (month, day, hour) =>
    buildBaziChart({
      year: 1961,
      month,
      day,
      hour,
      minute: 12,
      gender: "female",
      trueSolarTime: false,
      timezoneOffsetMinutes: 480,
      autoChinaDst: false,
      splitZiHour: true,
    });
  const chart = at(3, 1, 18);
  // 对照同一个丙申月，无刑墓门迫空亡时仍按相生读。
  const clear = at(2, 18, 5);
  const {
    pan: other,
    years: [year],
  } = getBirthQimenYears(clear, { year: 2026 });
  A.match(
    year.segments
      .map(s => birthTimingView(clear, year, s, other, escape))
      .join(""),
    /流月干丙克原局月干庚。<\/small><small>奇门 · 丙申月，月支申落坤二，生平台宫。/
  );
  for (const method of ["yinpan", "chaibu", "zhirun"]) {
    const { pan, years } = getBirthQimenYears(
      chart,
      { fromYear: 2026, toYear: 2027 },
      method
    );
    const [a, b] = years.map(y =>
      y.segments.map(s => birthTimingView(chart, y, s, pan, escape)).join("")
    );
    A.match(a, /运丁、年丙均克此字/);
    A.match(a, /丙申月 · [^<]+<small>八字 · 流月干丙克原局月干庚。/);
    A.match(b, /运、年同为丁，克此字，只记一条线索/);
    if (method === "yinpan") {
      A.match(
        a,
        /流月干丙克原局月干庚。<\/small><small>奇门 · 丙申月，月支申落坤二，虽相生，不作助力，月支原宫见己击刑，不据此定落实时间/
      );
      A.doesNotMatch(a, /月支申落坤二，生平台宫/);
      A.match(
        b,
        /奇门 · 丙午月，月支午落离九，克平台宫，月支原宫见门迫，不据此定落实时间/
      );
    } else A.doesNotMatch(a + b, /<small>奇门 · /);
  }
}

// 异柱仅列八字原局作用，不能附上岗位月宫或布局操作。
{
  const b = buildBaziChart({
    year: 1974,
    month: 3,
    day: 19,
    hour: 22,
    minute: 55,
    gender: "male",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
    splitZiHour: true,
  });
  const {
    pan,
    years: [y],
  } = getBirthQimenYears(b, { year: 2028 });
  A.notEqual(pan.pillars[2], b.pillars.day.ganzhi);
  const html = y.segments
    .map(s => birthTimingView(b, y, s, pan, escape))
    .join("");
  A.match(html, /四柱有别，本段只分看/);
  A.match(html, /庚申月 · [^<]+<small>八字 · 流月支申冲原局年支寅。/);
  A.doesNotMatch(html, /<small>奇门 · |试转|核物|才考虑拆|才考虑补/);
}

// 童限的流年线索与经营分开。同年一字受限不得覆盖另一字，也不倒推得失。
function childView(
  [year, month, day, hour, minute, gender],
  target,
  method = "yinpan"
) {
  const chart = buildBaziChart({
    year,
    month,
    day,
    hour,
    minute,
    gender,
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
    splitZiHour: true,
  });
  const {
    pan,
    years: [y],
  } = getBirthQimenYears(chart, { year: target }, method);
  const s = y.segments[0];
  A.ok(s.monthAsLuck);
  const view = z => birthTimingView(chart, y, z, pan, escape);
  const h = view(s);
  A.doesNotMatch(h, /cash-check|经营|回款|收入|生财|破财/);
  A.doesNotMatch(view({ ...s, approximate: true }), /流年食伤单看/);
  return h;
}
for (const method of ["yinpan", "chaibu", "zhirun"]) {
  const basic = childView([2011, 4, 16, 6, 45, "male"], 2012, method);
  A.match(basic, /八字 · 流年食伤单看.*日干辛生年干壬（伤官），保留线索/);
  A.equal(basic.split("日干辛生年干壬").length, 2);
  const both = childView([2026, 10, 7, 21, 12, "female"], 2026, method);
  A.match(
    both,
    /年干丙（食神），保留线索。日干甲生年支午本气丁（伤官），涉及原局时支亥，被印合住，本项受限/
  );
}
A.doesNotMatch(childView([2014, 3, 9, 2, 36, "male"], 2015), /流年食伤单看/);
A.match(
  childView([2016, 6, 15, 4, 16, "female"], 2017),
  /日支辰，另有合制，尚待核实/
);
// 同一食伤按两种背景取到的柱位不同，保留两条依据，不把某柱的分歧推到其他柱。
for (const method of ["yinpan", "chaibu", "zhirun"]) {
  const different = childView([1973, 5, 2, 20, 14, "male"], 1981, method);
  A.match(different, /年干辛（伤官），涉及原局月干丙，被印合住，本项受限/);
  A.match(
    different,
    /年支酉本气辛（伤官），单看流年.*原局月支辰，另有合制.*计入月柱代运丙辰.*原局日支戌，相穿，本项受限.*分歧.*尚待核实/
  );
  A.equal(different.split("日干戊生年支酉").length, 2);
  const separate = childView([1975, 10, 19, 20, 14, "female"], 1981, method);
  A.match(separate, /年支酉本气辛（伤官），涉及原局月支戌，相穿，本项受限/);
  A.doesNotMatch(separate, /年支酉本气辛（伤官），单看流年/);
  A.equal(separate.match(/分歧待核，不据此定应期/g)?.length, 2);
  A.match(
    childView([2010, 12, 14, 14, 27, "male"], 2017, method),
    /年支酉本气辛（伤官），单看流年.*原局日支戌，相穿，本项受限.*计入月柱代运..后，保留线索.*分歧.*尚待核实/
  );
}

// 经营仅限段首已满18岁。逐段判，保留已有的岗位和流月对照。
{
  const segments = ([year, month, day, hour, minute, gender], fromYear) => {
    const b = buildBaziChart({
      year,
      month,
      day,
      hour,
      minute,
      gender,
      trueSolarTime: false,
      timezoneOffsetMinutes: 480,
      autoChinaDst: false,
      splitZiHour: true,
    });
    const { pan, years } = getBirthQimenYears(b, {
      fromYear,
      toYear: fromYear + 1,
    });
    return years.flatMap(y =>
      y.segments.map(s => ({ s, h: birthTimingView(b, y, s, pan, escape) }))
    );
  };
  const first = segments([2021, 10, 13, 8, 42, "female"], 2029);
  A.ok(
    first.some(r => r.s.earlyEntry) &&
      first.some(r => !r.s.earlyEntry && r.s.luck?.step === 1)
  );
  for (const { h } of first) {
    A.doesNotMatch(h, /cash-check|经营与回款|relationship-check/);
    A.match(h, /work-check.*八字节月复核/);
  }
  for (const day of [4, 5]) {
    const rows = segments([2010, 2, day, 19, 23, "male"], 2028);
    A.equal(rows[0].s.from.slice(0, 10), "2028-02-04");
    A.equal(rows[0].h.includes("cash-check"), day === 4);
    A.match(rows.at(-1).h, /cash-check/);
    A.doesNotMatch(rows.at(-1).h, /relationship-check/);
  }
}

// 月柱代运保留原局与流年，不借首运岗位提示。正式换字后只读本段。
for (const [year, month, day, hour, minute, gender, fromYear] of [
  [1978, 1, 2, 0, 8, "female", 1979],
  [1982, 3, 3, 4, 30, "male", 2038],
]) {
  const b = buildBaziChart({
    year,
    month,
    day,
    hour,
    minute,
    gender,
    trueSolarTime: false,
    autoChinaDst: false,
    splitZiHour: true,
  });
  const {
    pan,
    years: [y],
  } = getBirthQimenYears(b, { fromYear, toYear: fromYear });
  const [left, right] = y.segments.map(s =>
    birthTimingView(b, y, s, pan, escape)
  );
  if (y.segments[0].monthAsLuck) {
    A.equal(year, 1978);
    A.match(left, /流年财星己克月干壬.*月柱代运.*年支/);
    A.doesNotMatch(left, /当令运|汇报对象|运年同字，仅作/);
    A.match(right, /当令运未见财星冲克同一明印/);
  } else {
    A.equal(year, 1982);
    A.match(left, /<summary>.*岗位压力有同源线索.*运年同字，仅作一条线索/);
    A.match(right, /<summary>.*大运未见同一明印受制.*当令运未见财星/);
    A.doesNotMatch(right, /岗位压力有同源线索/);
  }
}
