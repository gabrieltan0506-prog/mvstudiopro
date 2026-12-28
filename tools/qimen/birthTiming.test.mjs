import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { cashTimingView } from "./cashTiming.mjs";
import { relationshipTimingView } from "./relationshipTiming.mjs";
import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { monthSpanOf } from "../../shared/bazi/timing.ts";
import { formatLocal } from "../../shared/bazi/solarTerms.ts";
import { workText, checkWorkMonth } from "./workTiming.mjs";
import { birthTiming, birthTimingView } from "./birthTiming.mjs";

import {
  fundingNote,
  agreement,
  periodJoint,
  jointHeading,
  jointView,
} from "./periodJoint.mjs";
for (const a of [-1, 0, 1])
  for (const b of [-1, 0, 1]) {
    A.equal(agreement(a, b) === "分歧", a * b < 0);
    A.equal(Boolean(agreement(a, b)), Boolean(a || b));
  }
const separateTopics = [
  { topic: "工作交付", bz: "甲" },
  { topic: "经营受限", qm: "乙" },
];
A.equal(jointHeading(separateTopics, true, {}), "岁运分看 · 各项依据不同");
A.equal(
  jointHeading([{ bridges: {}, bz: "甲" }, separateTopics[1]], true, {}),
  "岁运分看 · 奇门单项"
);
A.equal(
  jointHeading(
    [
      ...separateTopics,
      { topic: "岗位压力", bz: "甲", qm: "乙" },
      { topic: "感情沟通", bz: "甲", qm: "乙" },
    ],
    true,
    {}
  ),
  "岁运合参 · 岗位压力、感情沟通"
);
const seenJoint = new Set();
const flags = new Set();
let seed = 177,
  segments = 0,
  withMonth = 0,
  repeated = 0,
  clipped = 0;
const pick = n =>
  ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) % n;
// 原120盘的合参正例因地盘己击刑转为反例，另加一盘无害的运年同字正例。
const size = 121;
const counts = { same: [], month: [], work: [], relationship: [], cash: [] };
const linked = new Set();
let hasPeach = 0,
  linkedPeach = 0,
  peachOnly = 0;
const cashStates = new Set();
let cashJoint = 0;

for (let i = 0; i < size; i++) {
  const control = i === 120;
  const year = control ? 1998 : 1960 + pick(45);
  const b = buildBaziChart({
    gender: i % 2 ? "female" : "male",
    year,
    month: control ? 11 : 1 + pick(12),
    day: control ? 2 : 1 + pick(28),
    hour: control ? 15 : pick(24),
    minute: control ? 32 : pick(60),
    trueSolarTime: false,
    autoChinaDst: false,
    splitZiHour: true,
  });
  const start = control ? 2044 : year + (i % 4 === 0 ? 0 : 18 + pick(32));
  const query = { fromYear: start, toYear: start + 7 };
  const { pan, years } = getBirthQimenYears(b, query);
  const same = b.pillarNames.every(
    (k, i) => b.pillars[k].ganzhi === pan.pillars[i]
  );
  const saved = JSON.stringify(years);
  const seenLayers = new Map();
  const matches = {
    same: new Set(),
    month: new Set(),
    work: new Set(),
    relationship: new Set(),
    cash: new Set(),
  };
  for (const y of years)
    for (const s of y.segments) {
      const t = birthTiming(b, y, s, pan);
      const rows = periodJoint(b, pan, s, t);
      const shared = rows.filter(r => r.bz && r.qm);
      const heading = jointHeading(rows, same, s);
      if (shared.length) {
        A.equal(heading, "岁运合参 · " + shared.map(r => r.topic).join("、"));
        for (const extra of [
          { purpose: "question" },
          { manual: true },
          { method: "chaibu" },
        ])
          A.deepEqual(periodJoint(b, { ...pan, ...extra }, s, t), []);
      } else A.doesNotMatch(heading, /合参/);
      A.doesNotMatch(
        jointView(rows, x => x),
        /undefined|NaN|必然/
      );
      if (
        !same ||
        s.monthAsLuck ||
        s.approximate ||
        (s.earlyEntry && s.luck?.step === 1)
      )
        A.deepEqual(rows, []);
      const job = rows.find(r => r.topic.startsWith("岗位"));
      if (t.work?.paired.length && t.work.board.state === "help")
        A.equal(job, undefined);
      for (const r of rows) {
        A.ok(r.action && (r.bz || r.qm));
        seenJoint.add(r.bz ? (r.qm ? "both" : "bz") : "qm");
        if (r.site) A.ok(r.qm);
        if (r.action.includes("家人支援")) {
          A.equal(s.readings[0].platform, pan.locate("戊"));
          A.ok(r.qm.includes("来源待核"));
          A.ok(r.qm.includes(pan.cells[s.readings[0].platform].god));
        }
      }
      segments++;
      flags.add(s.monthAsLuck ? "代运" : s.half);
      if (s.earlyEntry) flags.add("进气");
      const cash = t.cash;
      if (control && y.year === 2047) {
        A.ok(cash.joint && cash.repeated);
        A.equal(cash.verdict, "运年同字，合看一次");
      }
      if (cash) {
        A.equal(cash.together, pan.cells[pan.locate("戊")].door === "生");
        A.equal(cash.capital, pan.cells[pan.locate("戊")].name);
        A.doesNotMatch(
          cashTimingView(cash, x => x),
          /undefined|NaN|必得|一定|定会/
        );
        const sale = Object.values(pan.cells).find(cell => cell.door === "生");
        A.deepEqual(cash.salesMarks, palaceLabels(sale.n, sale, pan.chief));
        const blocked = cash.marks.length || cash.salesMarks.length;
        const text = cashTimingView(cash, x => x);
        A.doesNotMatch(text, /生助/);
        A.equal(text.includes("受阻不计助力"), !!blocked);
        if (blocked) {
          A.equal(cash.joint, false);
          A.equal(text.split(cash.limitation).length, 2);
          if (cash.together) A.match(cash.limitation, /^共用宫见/);
          else if (cash.salesMarks.length)
            A.ok(
              cash.limitation.includes("生门宫见" + cash.salesMarks.join("、"))
            );
        }
        cashStates.add(cash.together ? "同宫" : "分宫");
        for (const row of cash.rows) {
          cashStates.add(row.status);
          if (row.layer === "luck") {
            A.ok(s.readings.some(r => r.luck?.symbol === row.char));
          } else A.ok(y.annual.includes(row.char));
        }
        for (const layer of ["luck", "annual"]) {
          // 同字同条件必须一致。只有酉戌的穿、生与方向可因另一层燥湿改变。
          const climate = t.youXu
            .filter(r => r.layer === layer)
            .map(r => [r.position, r.ruling]);
          const key = JSON.stringify([
            layer,
            layer === "luck" ? s.luck.ganzhi + s.half : y.annual,
            climate,
          ]);
          for (const r of t.youXu.filter(r => r.layer === layer)) {
            if (r.ruling.includes("不论穿")) {
              A.ok(
                !t[layer].some(
                  h => h.type === "harm" && h.position === r.position
                )
              );
              A.ok(
                !cash.rows.some(
                  h =>
                    h.layer === layer &&
                    h.reason === "harmed" &&
                    h.partner?.position === r.position
                )
              );
            }
          }
          const list = cash.rows.filter(r => r.layer === layer);
          if (seenLayers.has(key)) A.deepEqual(list, seenLayers.get(key));
          seenLayers.set(key, list);
        }
        if (cash.joint) {
          A.ok(same);
          cashJoint++;
          matches.cash.add(y.year);
          A.ok(cash.together && cash.link && !cash.marks.length);
          A.deepEqual(
            new Set(cash.rows.map(r => r.layer)),
            new Set(["annual", "luck"])
          );
          A.ok(cash.rows.every(r => r.status === "counts"));
        }
      } else
        A.ok(s.monthAsLuck || !s.luck || s.approximate || !s.from || !s.to);
      const love = t.relationship;
      A.doesNotMatch(
        relationshipTimingView(love, x => x),
        /undefined|NaN|必然|一定|分手|离婚|月份/
      );

      if (!love)
        A.ok(
          s.approximate ||
            s.monthAsLuck ||
            !s.luck ||
            !s.from ||
            !s.to ||
            y.year - year <= 22
        );
      else {
        A.ok(y.year - year >= 22);
        const { board, luck, annual } = love;
        A.equal(board.self.n, pan.locate(pan.pillars[2][0]));
        A.equal(board.other.n, pan.locate(board.other.stem));
        if (board.self.empty) linked.add("原宫空");
        if (board.shared) linked.add("同宫");
        for (const point of [board.self, board.other]) {
          A.equal(
            !!point.link,
            [point.n, 10 - point.n].includes(board.yearBranch.n)
          );
          if (point.link) linked.add(point.link);
        }
        for (const section of [luck, annual]) {
          for (const effect of section.links) {
            A.doesNotMatch(effect, /穿|破|刑/);
            linked.add(
              effect.includes("暗合")
                ? "暗合"
                : effect.includes("冲")
                  ? "冲"
                  : "合"
            );
          }
          for (const star of section.stars) {
            A.ok(star.effects.length);
            A.ok(!star.effects.some(e => e.startsWith("穿日支")));
          }
        }
        // 年支触及只核位置，原宫受限不抹掉同段线索。
        A.equal(
          love.joint,
          !!(same && love.original.length && love.result.length && board.linked)
        );
        const text = relationshipTimingView(love, x => x);
        if (love.peach) {
          hasPeach++;
          if (love.joint) linkedPeach++;
          const { symbol, effects } = love.peach;
          A.ok(love.original.length);
          A.equal(s.half, "branch");
          A.equal(s.luck.branch, symbol);
          A.match(symbol, /^[子午卯酉]$/);
          A.ok(effects.length);
          A.ok(text.includes(symbol + "为桃花支"));
          A.ok(
            effects.every(
              e => /^(暗合|合|冲)[年月日时]支/.test(e) && text.includes(e)
            )
          );
          A.doesNotMatch(text, /当令运<\/b>　本项未见/);
          if (!annual.stars.length) {
            peachOnly++;
            A.equal(love.joint, false);
            A.deepEqual(love.result, []);
          }
        } else A.doesNotMatch(text, /为桃花支/);
        const combined = rows.find(v => v.topic.startsWith("感情"));
        if (combined) {
          A.doesNotMatch(combined.qm, /宫同宫/);
          if (board.shared && board.linked)
            A.equal(combined.qm.split("双方").length, 2);
        }
        const points = board.shared ? [board.self] : [board.self, board.other];
        let limited = 0;
        for (const p of points) {
          const marks = palaceLabels(p.n, pan.cells[p.n], pan.chief);
          if (marks.length) {
            limited++;
            const where = board.shared ? "双方共用宫" : p.who + "宫";
            A.ok(text.includes(where + "受限：" + marks.join("、")));
          }
          if (p.link === "冲实" || p.link === "填实")
            A.ok(text.includes(p.link));
        }
        const n = board.yearBranch.n;
        const extra =
          !points.some(p => p.n + n === 10) || points.some(p => p.n === n)
            ? []
            : palaceLabels(n, pan.cells[n], pan.chief);
        if (extra.length) {
          limited++;
          A.ok(text.includes("年支原宫受限：" + extra.join("、")));
        } else A.doesNotMatch(text, /年支原宫受限/);
        if (love.joint) A.equal(love.verdict.includes("不以吉论"), !!limited);
        A.equal(text.split("受限：").length - 1, limited);
        A.equal(text.includes("不据此断感情吉凶"), !!limited);
        if (love.joint) {
          linked.add(b.input.gender);
          A.ok(love.original.length && love.result.length && board.linked);
          matches.relationship.add(y.year);
        }
      }
      const w = t.work;
      if (w.comparable) A.ok(same);
      flags.add(w.board.state);
      A.equal(w.board.place, pan.cells[pan.locate(pan.pillars[3][0])].name);
      const platform = s.readings[0].platform;
      const limits = palaceLabels(platform, pan.cells[platform], pan.chief);
      if (limits.length) {
        A.ok(!["help", "mixed"].includes(w.board.state));
        A.ok(workText(w).qm.includes("岗位宫受限：" + limits.join("、")));
        A.doesNotMatch(workText(w).qm, /，生平台宫/);
        const month = checkWorkMonth(pan, { pillar: "丙午" });
        A.match(month, /岗位宫受限/);
        A.doesNotMatch(month, /，生平台宫/);
      } else A.notEqual(w.board.state, "limited");
      if (w.repeat) repeated++;
      if (w.comparable && w.paired.length && w.board.state === "pressure")
        matches.work.add(y.year);
      if (t.overlap.length) matches.same.add(y.year);
      if (s.monthAsLuck) A.ok(t.luck.every(h => h.position !== "month"));
      for (const h of t.luck) {
        if (s.half === "stem" || s.half === "branch") A.equal(h.kind, s.half);
        A.ok(s.readings.some(r => r.luck?.symbol === h.by));
      }
      for (const h of t.annual)
        A.equal(y.annual[h.kind === "stem" ? 0 : 1], h.by);
      for (const hit of t.overlap) {
        A.equal(hit.annual.key, hit.luck.key);
        A.equal(hit.annual.type, hit.luck.type);
        for (const m of hit.months) {
          A.ok(!s.approximate && !s.monthAsLuck);
          const span = monthSpanOf(y.year, m.no);
          const from = formatLocal(Math.ceil(span.start / 1000) * 1000, 480),
            to = formatLocal(Math.ceil(span.end / 1000) * 1000, 480);
          A.equal(m.start, from > s.from ? from : s.from);
          A.equal(m.end, s === y.segments.at(-1) || to < s.to ? to : s.to);
          A.ok(m.start < m.end);
          if (m.start !== from || m.end !== to) clipped++;
          if (m.work) A.ok(w.paired.some(x => x.key === hit.annual.key));
          matches.month.add(y.year);
          withMonth++;
        }
      }
      if (
        t.overlap.length &&
        t.overlap.some(h => h.months.length) &&
        !flags.has("近似")
      ) {
        const approx = birthTiming(b, y, { ...s, approximate: true }, pan);
        A.ok(approx.overlap.every(h => !h.months.length));
        A.ok(!approx.work.comparable);
        A.equal(approx.relationship, null);
        A.equal(approx.cash, null);
        flags.add("近似");
      }
    }
  A.equal(JSON.stringify(years), saved);
  for (const key in counts)
    if (matches[key].size) counts[key].push(matches[key].size);
  if (i === 0)
    for (const method of ["chaibu", "zhirun"]) {
      const other = getBirthQimenYears(b, query, method);
      A.equal(
        birthTiming(b, other.years[0], other.years[0].segments[0], other.pan)
          .work,
        null
      );
    }
}
console.log(linked, cashStates, cashJoint);
A.ok(cashJoint > 0);
for (const cat of ["同宫", "分宫", "counts", "blocked", "undetermined"])
  A.ok(cashStates.has(cat), cat);

console.log({ size, segments, flags, withMonth, repeated, clipped });
for (const [key, rows] of Object.entries(counts)) {
  const avg = rows.reduce((n, x) => n + x, 0) / rows.length;
  console.log(key, rows.length, avg);
  A.ok(rows.length);
  A.ok(rows.length / size <= 0.4 || avg <= 3);
}
A.ok(clipped && repeated);
for (const flag of [
  "help",
  "mixed",
  "limited",
  "pressure",
  "shared",
  "silent",
  "代运",
  "进气",
  "近似",
  "stem",
  "branch",
])
  A.ok(flags.has(flag), flag);

for (const name of [
  "合",
  "冲",
  "暗合",
  "填实",
  "冲实",
  "同宫",
  "原宫空",
  "对宫",
  "male",
  "female",
])
  A.ok(linked.has(name), name);

function reviewCashYear(year, month, day, hour, minute, target) {
  const b = buildBaziChart({
    year,
    month,
    day,
    hour,
    minute,
    gender: "female",
    trueSolarTime: false,
    timezoneOffsetMinutes: 480,
  });
  const {
    pan,
    years: [y],
  } = getBirthQimenYears(b, { year: target });
  const c = birthTiming(b, y, y.segments.at(-1), pan).cash;
  return { ...c, text: cashTimingView(c, x => x) };
}

// 年支申、天盘戊与生门同在坤二，地盘己击刑，不因本宫填实而作相合。
{
  const c = reviewCashYear(1980, 8, 23, 6, 41, 2016);
  A.ok(c.both && c.together && !c.joint);
  A.equal(c.link, "同宫");
  A.deepEqual(c.marks, ["己击刑"]);
  A.match(c.text, /共用宫见己击刑，受阻不计助力/);
}
// 年支空，资金和生门共用宫不空。八字有线索，不能漏掉年支的限制。
{
  const c = reviewCashYear(1963, 6, 8, 21, 19, 2023);
  A.ok(c.both && !c.marks.length);
  A.equal(c.link, "对宫");
  A.equal(c.joint, false);
  A.match(c.text, /年支原宫见空亡，不以吉论/);
  A.match(c.text, /对宫冲动/);
  A.doesNotMatch(c.text, /冲实|两边同段有线索/);
}
// 目标空才称冲实。同宫填实只标一次空亡，均不当成到账日。
{
  const opposite = reviewCashYear(1980, 3, 8, 7, 22, 2021);
  A.equal(opposite.joint, false);
  A.match(opposite.text, /共用宫见空亡/);
  A.match(opposite.text, /对宫冲实/);
  A.doesNotMatch(opposite.text, /年支原宫见/);
  const same = reviewCashYear(1980, 3, 8, 7, 22, 2027);
  A.equal(same.link, "同宫");
  A.equal(same.text.match(/空亡/g)?.length, 1);
  A.match(same.text, /本宫填实/);
  A.doesNotMatch(same.text, /对宫冲/);
}
// 两端受限分别写全。无害、同段两边都有依据时保留原判。
{
  const both = reviewCashYear(1980, 3, 7, 6, 22, 2021);
  A.match(both.text, /共用宫见甲入墓.*年支原宫见丁入墓/);
  A.equal(both.joint, false);
  const clear = reviewCashYear(1995, 4, 19, 1, 46, 2022);
  A.ok(clear.joint);
  A.equal(clear.verdict, "两边同段有线索");
  A.equal(clear.limitation, "");
}
console.log("年支与目标分别受限、同宫不重复、填实冲实冲动和无阻正例通过");

// 晚子换日、提前换时均能保留双方位置和八字各层线索，不列为合判或岗位合参月份。
for (const [year, month, day, hour, minute, gender, target, topic] of [
  [1986, 6, 21, 23, 0, "female", 2021, "work"],
  [1988, 12, 7, 20, 55, "female", 2020, "work"],
  [1986, 1, 16, 12, 55, "female", 2022, "cash"],
  [1998, 10, 5, 14, 55, "female", 2046, "cash"],
  [1988, 4, 19, 2, 55, "male", 2018, "relationship"],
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
    timezoneOffsetMinutes: 480,
  });
  const {
    pan,
    years: [y],
  } = getBirthQimenYears(b, { year: target });
  A.notDeepEqual(
    pan.pillars,
    b.pillarNames.map(k => b.pillars[k].ganzhi)
  );
  const t = birthTiming(
    b,
    y,
    topic === "cash" ? y.segments.at(-1) : y.segments[0],
    pan
  );
  A.ok(!t.work.comparable);
  A.equal(t.cash.joint, false);
  A.equal(t.relationship.joint, false);
  for (const row of [t.work, t.cash, t.relationship])
    A.match(row.verdict, /四柱有别.*分看/);
  A.ok(t.overlap.every(r => r.months.every(m => !m.work)));
  if (topic === "work")
    A.ok(t.work.paired.length && t.work.board.state === "pressure");
  if (topic === "cash") {
    A.ok(t.cash.both && t.cash.together);
    A.equal(t.cash.link, "同宫");
    A.deepEqual(t.cash.marks, year === 1986 ? ["丁入墓"] : []);
  }
  if (topic === "relationship") A.match(t.relationship.verdict, /受限不以吉论/);
  if (topic === "relationship")
    A.ok(
      t.relationship.original.length &&
        t.relationship.result.length &&
        t.relationship.board.linked
    );
}

// 首步提前进气与跨立春续用均只分看。保留同层证据，实际交运后恢复原规则。
for (const [year, month, day, hour, minute, gender, target, topic] of [
  [1977, 2, 10, 13, 47, "female", 1983, "work"],
  [1970, 9, 19, 13, 50, "male", 1977, "work"],
  [1986, 9, 10, 20, 46, "male", 1994, "cash"],
  [2010, 11, 12, 7, 25, "male", 2019, "cash"],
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
    timezoneOffsetMinutes: 480,
  });
  const { pan, years } = getBirthQimenYears(b, {
    fromYear: target,
    toYear: target + 1,
  });
  const s = years[0].segments[0];
  A.ok(s.earlyEntry && s.luck.step === 1);
  A.deepEqual(
    pan.pillars,
    b.pillarNames.map(k => b.pillars[k].ganzhi)
  );
  const t = birthTiming(b, years[0], s, pan);
  A.equal(t.relationship, null);
  A.ok(!t.work.comparable && !t.cash.joint);
  A.match(t.work.verdict, /首运未交.*只分看/);
  A.match(t.cash.verdict, /首运未交.*只分看/);
  A.ok(t.overlap.every(r => r.months.every(m => !m.work)));
  if (topic === "work")
    A.ok(t.work.paired.length && t.work.board.state === "pressure");
  else
    A.ok(t.cash.both && t.cash.together && t.cash.link && !t.cash.marks.length);
  const y = years.find(y =>
    y.segments.some(v => v.luck?.step === 1 && !v.earlyEntry)
  );
  const after = y.segments.find(v => !v.earlyEntry && v.luck?.step === 1);
  const actual = birthTiming(b, y, after, pan);
  A.ok(actual.work.comparable);
  A.doesNotMatch(actual.cash.verdict, /首运未交/);
}
// 第二步及以后已有正式前运，仍按同柱且有双方依据的进气段核对。
{
  const b = buildBaziChart({
    year: 1986,
    month: 6,
    day: 21,
    hour: 22,
    minute: 54,
    gender: "female",
    trueSolarTime: false,
    autoChinaDst: false,
    splitZiHour: true,
    timezoneOffsetMinutes: 480,
  });
  const {
    pan,
    years: [y],
  } = getBirthQimenYears(b, { year: 2021 });
  const s = y.segments[0];
  A.ok(s.earlyEntry && s.luck.step > 1);
  A.ok(birthTiming(b, y, s, pan).work.comparable);
}

A.deepEqual(seenJoint, new Set(["both", "bz", "qm"]));

A.equal(fundingNote({ god: "六合", star: "任" }), "");
A.doesNotMatch(fundingNote({ god: "腾蛇", star: "任" }), /天英/);
A.doesNotMatch(fundingNote({ god: "六合", star: "英" }), /腾蛇/);
A.match(fundingNote({ god: "腾蛇", star: "英" }), /腾蛇.*落空.*天英.*实际可用/);

A.ok(hasPeach > linkedPeach && linkedPeach > 0 && peachOnly > 0);
console.log({ hasPeach, linkedPeach, peachOnly });

// 合成盘。同一原局在不同岁运分别论穿与相生，不能串用同一结论。
function checkYouXu(year, month, day, hour, gender, target) {
  const b = buildBaziChart({
    year,
    month,
    day,
    hour,
    gender,
    minute: 12,
    trueSolarTime: false,
    autoChinaDst: false,
  });
  const {
    pan,
    years: [y],
  } = getBirthQimenYears(b, { year: target });
  return y.segments.map(s => birthTiming(b, y, s, pan));
}
const warm = checkYouXu(1981, 2, 1, 7, "female", 2027);
A.ok(warm.some(t => t.youXu.some(r => r.ruling === "酉戌相穿，戌土克酉金")));
const wet = checkYouXu(1981, 2, 1, 7, "female", 2029);
A.ok(
  wet.some(t =>
    t.youXu.some(r => r.text === "流年酉与日支戌，戌土生酉金，不论穿")
  )
);
A.ok(
  wet.every(t => !t.annual.some(h => h.type === "harm" && h.position === "day"))
);
for (const [month, day, hour, year, word, pillar] of [
  [7, 7, 18, 2030, "克", "丙戌"],
  [1, 11, 0, 2029, "穿", "癸酉"],
]) {
  const rows = checkYouXu(1992, month, day, hour, "male", year)
    .flatMap(v => v.overlap)
    .filter(v => v.annual.type === "harm");
  A.equal(rows.length, 1);
  A.equal(rows[0].annual.verb, word);
  A.equal(rows[0].luck.verb, word);
  A.deepEqual(
    rows[0].months.map(m => m.pillar),
    [pillar]
  );
}

// 同一原局的单看与月柱代运有时相反。两种方向均不据此新增应期。
for (const [year, month, day, gender, target, position, alone, book] of [
  [1981, 6, 19, "female", 1982, "year", "戌土生酉金", "戌土克酉金"],
  [1985, 8, 2, "male", 1994, "day", "戌土克酉金", "戌土生酉金"],
]) {
  const b = buildBaziChart({
    year,
    month,
    day,
    hour: 10,
    minute: 0,
    gender,
    trueSolarTime: false,
  });
  for (const method of ["yinpan", "chaibu", "zhirun"]) {
    const {
      pan,
      years: [y],
    } = getBirthQimenYears(b, { year: target }, method);
    A.equal(pan.method, method);
    const s = y.segments.find(p => p.monthAsLuck);
    const t = birthTiming(b, y, s, pan);
    const row = t.youXu.find(
      r => r.position === position && r.layer === "annual"
    );
    A.ok(row.ruling.includes(book), row.text);
    A.ok(row.standalone.ruling.includes(alone));
    A.ok(!t.annual.some(h => h.position === position && h.type === "harm"));
    A.ok(
      !t.overlap.some(
        o => o.annual.position === position && o.annual.type === "harm"
      )
    );
    const html = birthTimingView(b, y, s, pan, v => v, t);
    A.ok(
      html.includes("单看流年") &&
        html.includes("计入月柱代运") &&
        html.includes("分歧待核")
    );
    A.ok(html.includes(book) && html.includes(alone));
    A.doesNotMatch(html, /data-(work|cash)-month|undefined|NaN/);
  }
}
