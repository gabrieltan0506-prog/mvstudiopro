import A from "node:assert/strict";
import { currentLayouts } from "./layoutPlan.mjs";
import { currentAudit, layoutPrintTitle } from "./layoutAuditView.mjs";
import { monthTrials, verifyOpeningTime } from "./layoutMonth.mjs";
import {
  auditTrial,
  gateMatch,
  directReview,
  layoutSource,
  singleMatch,
  shortMatch,
  roleMatch,
  baseNames,
  extraNames,
  traditionalUses,
  bridges,
  starReason,
} from "./layoutAudit.mjs";
import { manualChart, chart, ring } from "./chart.mjs";
import { pairedTrials } from "./shift.mjs";
const places = [3, 4, 6, 7],
  all = [];
const basic = [...monthTrials("2027-01", places, x => all.push(x))].flatMap(
  d => d.hits
);
A.equal(basic.length, 12);
A.equal(new Set([...baseNames, ...extraNames]).size, 18);
A.equal(Object.keys(traditionalUses).length, 9);
for (const [name, count] of [
  ["玉女守门", 42],
  ["奇游禄位", 207],
  ["飞鸟跌穴", 32],
])
  A.equal(all.filter(x => x.fits && x.names.includes(name)).length, count);
const ready = all.filter(x =>
  ["组合待审", "通关待审", "四害待解"].includes(x.status)
);
A.equal(ready.length, 24);
A.equal(ready.filter(x => x.status === "组合待审").length, 12);
A.equal(ready.filter(x => !x.names.length).length, 3);
// 对照演艺行业，逐一核对多出的候选，仅天英生门可改变财星资格。
const arts = [];
const artsDays = Array.from(
  monthTrials(
    "2027-01",
    places,
    x => {
      if (["组合待审", "通关待审", "四害待解"].includes(x.status)) arts.push(x);
    },
    "performingArts"
  )
);
A.equal(artsDays.length, 31);
A.equal(arts.length, 33);
const id = r => [r.time, r.ju, r.delta].join("/");
const regular = new Set(ready.map(id));
const added = arts.filter(r => !regular.has(id(r)));
A.equal(added.length, 9);
A.equal(arts.filter(x => x.status === "组合待审").length, 15);
A.equal(arts.filter(x => !x.names.length).length, 9);
for (const r of added) {
  A.ok(
    r.roles.some(
      x =>
        x.star === "英" &&
        x.door === "生" &&
        !x.names.length &&
        x.reason === "天英生助生门"
    )
  );
}
A.equal(ready.filter(x => x.original === x.ju && !x.delta).length, 0);
const raw = arts.filter(x => x.original === x.ju && !x.delta);
A.equal(raw.length, 1);
A.equal(raw[0].time, "2027-01-17T04:55");
A.deepEqual(
  raw[0].opposite.flatMap(x => x.required),
  ["戊击刑", "壬击刑"]
);
A.ok(ready.some(x => x.roles.some(y => y.reason && y.door === "景")));
A.deepEqual(
  ready.find(x => x.time === "2027-01-08T12:55" && x.ju === 3 && x.delta === 4)
    .names,
  ["青龙转光", "三奇贵人升殿", "三奇之灵（吉道清灵）"]
);
A.equal(starReason({ star: "辅", door: "休" }), "");
A.equal(starReason({ star: "任", door: "生" }), "");
A.ok(starReason({ star: "柱", door: "生" }));
for (const x of ready) {
  const c = chart(x.time),
    m = manualChart(x.time, x.ju);
  A.equal(x.original, c.ju);
  A.equal(m.dun, c.dun);
  A.deepEqual(m.pillars, c.pillars);
  const t = pairedTrials(m, places).find(v => v.delta === x.delta);
  A.deepEqual({ ...auditTrial(m, t, places), endExclusive: x.endExclusive }, x);
  A.ok(
    x.roles.every(r => places.includes(r.n) && (r.reason || r.names.length))
  );
  A.equal(x.status === "四害待解", !t.clear || t.opposite.pending);
}
// 同时刻的直达主格和整月全格表相互校验。包含待解、单宫和另有限制的反例。
{
  const eligible = all.filter(r => gateMatch(r) && r.status === "组合待审");
  A.deepEqual(all.filter(directReview), eligible);
  A.ok(eligible.some(r => layoutSource(r) === "原局顺转"));
  A.ok(eligible.some(r => layoutSource(r) === "自选顺转"));
  const times = new Set(all.filter(gateMatch).map(r => r.time));
  for (const time of times) {
    const result = currentLayouts(chart(time), places);
    const main = result.ready.filter(x => !x.rest);
    const expected = eligible.filter(r => r.time === time);
    A.equal(main.length, expected.length);
    for (const { entry } of main) {
      const original = expected.find(
        r => r.ju === entry.ju && r.delta === entry.delta
      );
      A.ok(original);
      A.deepEqual({ ...entry, endExclusive: original.endExclusive }, original);
    }
  }
  const time = "2026-12-30T10:55:31",
    c = chart(time),
    m = manualChart(time, 8);
  const {
    raw,
    ready: [choice],
  } = currentLayouts(c, [7]);
  A.equal(raw.c.ju, c.ju);
  A.equal(raw.trial.delta, 0);
  A.equal(choice.trial.delta, -1);
  A.equal(choice.trial.board.day, 7);
  A.equal(choice.before.opposite.pending, true);
  A.equal(choice.trial.opposite.pending, false);
  A.equal(currentLayouts(c, [3]).ready.length, 0);
  for (const bad of [
    m,
    { ...c, purpose: "birth" },
    chart(time, "chaibu"),
    { ...c, chief: 0 },
  ])
    A.throws(() => currentLayouts(bad, []), /问事阴盘|盘面与原问时间不符/);
  const { entry } = choice;
  for (const bad of [
    c,
    manualChart("2026-12-30T10:55:32", 8),
    { ...m, purpose: "birth" },
    { ...m, chief: 0 },
  ])
    A.throws(
      () => currentAudit(bad, { entry, places: [7] }),
      /当前时间|盘面与原问时间不符/
    );
  A.throws(() => currentAudit(m, { entry, places: [3] }), /选盘条件有变/);
  A.throws(
    () => currentAudit(m, { entry: { ...entry, delta: 0 }, places: [7] }),
    /选盘条件有变/
  );
  for (const day of ["03", "13"]) {
    const original = chart("2027-01-" + day + "T02:55");
    const match = currentLayouts(original, [6]);
    A.equal(match.ready.length, 1);
    A.equal(match.ready[0].rest.n, 6);
    A.equal(match.ready[0] === match.raw, day === "13");
    A.ok(!directReview(match.ready[0].entry));
    A.equal(currentLayouts(original, [3]).ready.length, 0);
  }
  console.log(
    "整月与单时互核",
    times.size,
    "时段",
    eligible.length,
    "盘，休门单列、错秒错盘和方位变更拒绝通过"
  );
}
const b = pairedTrials(manualChart("2027-01-06T18:55", 4))[0].board;
const paths = new Set();
for (const day of ring)
  for (const hour of ring) {
    const rows = bridges({ ...b, day, hour }, []);
    for (const r of rows) {
      paths.add(r.path);
      A.ok(![day, hour, 10 - day, 10 - hour].includes(r.n));
      A.equal(r.opposite.rows[0].opposite, 10 - r.n);
    }
  }
A.equal(paths.size, 5);
for (const [date, ju, delta, field] of [
  ["02T00:00", 6, -3, "hurt"],
  ["06T18:55", 4, 3, "conflict"],
]) {
  const hit = all.find(
    x => x.time === "2027-01-" + date && x.ju === ju && x.delta === delta
  );
  A.ok(hit[field]);
  A.equal(hit.middle[0].n, 1);
  A.equal(hit.middle[0].state, "不取");
  A.ok(!ready.includes(hit));
}
console.log(
  "一月原局与自选局分列，一般行业24盘、演艺行业33盘，五行通关及受限旁列通过"
);

A.equal(ready.filter(x => x.names.length === 2).length, 6);
A.equal(ready.filter(x => x.names.length >= 3).length, 6);

A.deepEqual(
  extraNames.filter(n => traditionalUses[n]),
  ["天遁", "人遁"]
);
for (const x of all) {
  A.equal(
    x.total,
    new Set([...x.names, ...x.other.flatMap(o => o.names)]).size
  );
  for (const role of x.roles) A.equal(!!role.outside, !places.includes(role.n));
  A.equal(x.fits, !x.roles.some(r => r.outside));
  A.ok(x.other.every(o => x.roles.every(v => v.n !== o.n)));
  A.ok(x.names.every(n => !traditionalUses[n] || ["天遁", "人遁"].includes(n)));
}

import { meanings } from "./layoutMeanings.mjs";
A.deepEqual(
  new Set(Object.keys(meanings)),
  new Set([...baseNames, ...extraNames])
);
for (const values of Object.values(meanings)) {
  A.equal(values.length, 5);
  A.ok(values.every(x => x.trim()));
}

const selected = all.filter(gateMatch);
A.equal(selected.length, 48);
A.equal(selected.filter(x => x.roles.some(v => v.marks.length)).length, 21);
A.equal(
  all.filter(x => x.fits && x.roles.some(roleMatch) && !gateMatch(x)).length,
  424
);
const singles = all.filter(singleMatch);
A.equal(singles.length, 84);
A.equal(singles.filter(x => roleMatch(x.roles[0])).length, 44);
A.equal(all.filter(shortMatch).length, 6);
for (const x of singles) {
  A.ok(x.roles.every(v => ["休", "生", "开"].includes(v.door)));
  for (const pair of ["壬丙", "丙壬"]) {
    const roles = x.roles.map(v => (roleMatch(v) ? v : { ...v, pair }));
    A.ok(!singleMatch({ ...x, roles }));
  }
}
A.equal(selected.filter(x => x.names.length >= 3).length, 15);
for (const x of selected) {
  A.ok(x.roles.every(v => v.names.length && "休生开".includes(v.door)));
  A.equal(verifyOpeningTime(x, places, x.time.slice(11)).day, x.roles[0].n);
}
const pending = selected.find(x => x.status === "四害待解");
A.ok(verifyOpeningTime(pending, places, pending.time.slice(11)));
for (const r of [
  ready.find(x => !x.names.length),
  { ...pending, endExclusive: "23:59" },
  { ...pending, status: "组合待审" },
  { ...pending, compareOnly: true },
])
  A.throws(() => verifyOpeningTime(r, places, r.time.slice(11)));
console.log(
  "三吉门配吉格48盘，含本宫四害21盘，双吉门单宫84盘，精简6盘，逐盘开局复核通过"
);

import { pairUses, mainPair } from "./layoutPairs.mjs";
A.deepEqual(Object.keys(pairUses), [
  "丁戊",
  "戊丁",
  "丙戊",
  "戊丙",
  "乙丙",
  "丙乙",
  "乙丁",
  "丁乙",
  "丙丁",
]);
for (const pair of ["壬戊", "壬乙", "丙辛", "辛丁", "丁壬", "己乙"]) {
  for (const door of "休生开")
    A.equal(
      mainPair({ door, sky: pair[0] + "丁", ground: pair[1] + "戊" }),
      undefined
    );
}
A.ok(
  all.every(r =>
    [...r.names, ...r.other.flatMap(x => x.names)].every(
      n => !["重诈", "三奇得使"].includes(n)
    )
  )
);
A.equal(new Set(selected.map(r => r.time)).size, 9);
A.ok(selected.every(r => r.roles.length === 1));

// 开放全部方位复核，不把两个土方混成一处，也不按两方都有土就放行。
const timeBridge = "2027-01-06T00:55",
  bridgeChart = manualChart(timeBridge, 4);
const bothTrials = pairedTrials(bridgeChart);
const compareBridge = t => auditTrial(bridgeChart, t, []);
const rawBridge = compareBridge(bothTrials[0]);
A.ok(gateMatch(rawBridge));
A.deepEqual(
  rawBridge.middle.map(m => [m.path, m.n, m.state]),
  [["木生火、火生土", 9, "先解再核"]]
);
A.deepEqual(rawBridge.middle[0].issues, []);
A.ok(bothTrials[0].board.cells[9].labels.includes("门迫"));
A.equal(rawBridge.status, "另有限制");
A.ok(rawBridge.limits.some(s => s.includes("方位不合")));
A.equal(bridges(bothTrials[0].board, [2, 4])[0].state, "不取");
// 正北惊门未受制，虽不属普通择吉八门方，仍可独立待审。原局门反吟不能消除。
const separate = manualChart(timeBridge, 7);
const independent = auditTrial(
  separate,
  pairedTrials(separate).find(t => t.delta === -2),
  []
);
A.equal(independent.middle[0].n, 1);
A.equal(independent.middle[0].state, "通关待审");
A.ok(independent.limits.includes("原局门反吟"));
A.equal(independent.status, "另有限制");
A.equal(gateMatch(independent), false);
// 宫克门也适用于东北休门，不能只查西南。
const constrained = pairedTrials(manualChart(timeBridge, 9)).find(
  t => t.delta === -2
);
const northEast = bridges(constrained.board, []).find(m => m.n === 8);
A.equal(northEast.state, "不取");
A.ok(northEast.issues.includes("土克休门水，门受制，不取"));
const shiftedBridge = compareBridge(bothTrials.find(t => t.delta === 1));
A.ok(gateMatch(shiftedBridge));
A.deepEqual(
  shiftedBridge.middle.map(m => [
    m.path,
    m.n,
    m.state,
    m.opposite.rows[0].vacant,
    m.opposite.pending,
  ]),
  [
    ["火生土、土生金", 8, "不取", true, false],
    ["火生土、土生金", 2, "不取", false, true],
  ]
);
A.ok(shiftedBridge.middle[0].issues.some(s => s.includes("悖格")));
A.ok(shiftedBridge.middle[1].issues.some(s => s.includes("休门受制")));
console.log("五种通关路径无日时和对宫重叠，正南门迫待解、两土方的对宫分查通过");

// 全格单张和选印也必须在进入排版前重核结束时间，不能沿用上一时段的末点。
import { auditPage } from "./layoutAuditView.mjs";
for (const printOnly of [true, false])
  A.throws(
    () => auditPage({ ...pending, endExclusive: "23:59" }, places, printOnly),
    /时段已变/
  );

// 同一时局转向，只有印件中实际标出的方位限制才影响命名。
{
  const c = manualChart("2048-06-20T23:53:46", 2);
  const entry = (delta, allowed) =>
    auditTrial(
      c,
      pairedTrials(c, allowed).find(t => t.delta === delta),
      allowed
    );
  const title = (allowed, turns = [2]) =>
    layoutPrintTitle(
      "自选局-全格复核",
      turns.map(d => entry(d, allowed))
    );
  const plain = title([]);
  A.equal(title([6, 4, 1]), plain);
  A.equal(title([4, 1]), plain + "-方位外6宫");
  A.equal(title([6, 1]), plain + "-方位外4宫");
  A.equal(title([1]), plain + "-方位外4、6宫");
  const noNorth = ring.filter(n => n !== 1);
  A.equal(entry(2, []).middle[0].state, "通关待审");
  A.equal(entry(2, noNorth).middle[0].state, "不取");
  A.equal(title(noNorth), plain + "-方位外1宫");
  for (const delta of [0, 4])
    A.equal(title(noNorth, [delta]), title([], [delta]));
  A.notEqual(title(noNorth, [0, 2, 4]), title([], [0, 2, 4]));
}
