import { route } from "./read.mjs";
import { projectYinPeriod } from "../../shared/bazi/yinBirth.ts";
import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { replayPan } from "../../shared/bazi/yinPan.ts";
import { manualChart, chart, ring } from "./chart.mjs";
import { outerStems } from "../../shared/bazi/yinHidden.ts";
import { pairedTrials, siteLayouts, shiftReview } from "./shift.mjs";
import { electionEvidence } from "./election.mjs";

// 同一自选局，单布、兼看生门、原位和按现场转向分别检查。
for (const minute of ["28", "48"]) {
  const time = "2026-10-01T09:" + minute,
    c = manualChart(time, 2);
  const original = JSON.stringify(c);
  const opts = { onSite: true, places: [7, 6], withLife: true };
  const choices = (places, withLife = true) =>
    siteLayouts(c, { ...opts, places, withLife }).options;
  A.equal(siteLayouts(c, { ...opts, onSite: false }), null);
  A.equal(siteLayouts(chart(time), opts), null);
  A.equal(siteLayouts(manualChart(time, 2, "chaibu"), opts), null);
  A.throws(() => choices([5]), /方位/);
  A.throws(() => choices(["7"]), /方位/);
  A.equal(shiftReview(c, { onSite: true, favorable: true }).choices.length, 0);
  A.deepEqual(
    choices([4], false).map(x => [x.delta, x.rest.n, x.second]),
    [[0, 4, null]]
  );
  A.deepEqual(
    choices([4, 9]).map(x => [x.delta, x.rest.n, x.second.n]),
    [[0, 4, 9]]
  );
  for (const places of [[], [4], [7], [6], [7, 7], [4, 6], [9, 7]])
    A.deepEqual(choices(places), []);
  A.deepEqual(
    choices([7, 6], false).map(x => x.delta),
    [3]
  );
  // 原休门地盘丙一起转入乾六会入墓，不能单布。
  A.equal(c.cells[4].ground, "丙");
  A.deepEqual(choices([6], false), []);
  const pairs = choices([6, 7]);
  A.equal(pairs.length, 1);
  const { board, rest, second, delta, caution } = pairs[0];
  A.equal(delta, 3);
  A.deepEqual(
    [
      board.day,
      board.hour,
      rest.from,
      rest.n,
      rest.sky,
      rest.ground,
      rest.god,
      rest.star,
      rest.door,
    ],
    [7, 7, 4, 7, "戊丁", "丙", "太阴", "芮", "休"]
  );
  A.deepEqual(
    [
      second.from,
      second.n,
      second.sky,
      second.ground,
      second.god,
      second.star,
      second.door,
    ],
    [9, 6, "壬", "庚", "腾蛇", "柱", "生"]
  );
  A.deepEqual([rest.harms, second.harms], [[], []]);
  A.match(caution, /腾蛇/);
  A.equal(second.pass, false);
  A.equal(board.pass, undefined);
  A.equal(rest.pass, true);
  A.throws(() => electionEvidence(board), /自选局/);
  A.throws(() => electionEvidence(choices([4], false)[0].board), /自选局/);
  A.deepEqual(
    outerStems(board).map(x => x.text),
    ["己", "辛", "乙", "丙", "庚", "戊丁", "壬", "癸"]
  );
  for (const n of ring) {
    const dest = board.cells[n];
    for (const key of ["door", "sky", "ground", "star", "god"])
      A.equal(dest[key], c.cells[dest.from][key]);
    for (const key of ["void", "horse"]) A.equal(dest[key], c.cells[n][key]);
  }
  A.equal(JSON.stringify(c), original);
}
console.log(
  "十月一日两时刻，原位单布、兼看生门、双位顺三、八方暗干及择吉隔离通过"
);

// 同一四柱可用于生时复盘，但没有本次现场问时，不能据此再试摆。
const natal = buildBaziChart({
  year: 2026,
  month: 10,
  day: 1,
  hour: 9,
  minute: 39,
  gender: "male",
  trueSolarTime: false,
  timezoneOffsetMinutes: 480,
  splitZiHour: true,
  autoChinaDst: false,
});
const { pan } = getBirthQimenYears(natal, { year: 2048 });
const onsite = manualChart("2026-10-01T09:39", 2);
A.deepEqual(onsite.pillars, pan.pillars);
const request = { onSite: true, places: [7, 6], withLife: true };
const option = siteLayouts(onsite, request).options[0];
A.equal(option.delta, 3);
for (const method of ["yinpan", "zhirun", "chaibu"]) {
  const birth = getBirthQimenYears(natal, { year: 2048 }, method).pan;
  const stamped = { ...birth, time: onsite.time };
  for (const v of [birth, stamped]) {
    A.throws(() => replayPan(v, 2), /生时原盘/);
    A.throws(() => route(v, 4, true), /生时原盘/);
    A.equal(siteLayouts({ ...v, manual: true }, request), null);
    if (method === "yinpan")
      A.throws(
        () => shiftReview(v, { onSite: true, favorable: true }),
        /不能直接用生时盘/
      );
  }
  A.equal(manualChart(onsite.time, 2, method).ju, 2);
}
A.throws(() => projectYinPeriod(onsite, "戊辰", "戊"), /自选局/);
A.equal(siteLayouts(option.board, request), null);
A.equal(siteLayouts({ ...onsite, time: " " }, request), null);

// 旧盘改问时、手动标记或局数后不能直接试转。现场三条路径都按当时时刻锁遁复排。
const confirm = { onSite: true, favorable: true };
const asked = chart("2027-01-28T14:00");
A.throws(
  () => shiftReview({ ...asked, time: "2027-01-28T16:00" }, confirm),
  /原问时间不符/
);
for (const stale of [
  { ...onsite, time: "2027-01-09T10:55" },
  { ...onsite, ju: 8 },
  { ...onsite, dun: "阳" },
  { ...chart(onsite.time), manual: true },
  {
    ...onsite,
    cells: {
      ...onsite.cells,
      4: { ...onsite.cells[4], horse: !onsite.cells[4].horse },
    },
  },
]) {
  A.throws(() => pairedTrials(stale), /原问时间不符/);
  A.throws(() => siteLayouts(stale, request), /原问时间不符/);
  A.throws(() => shiftReview(stale, confirm), /原问时间不符/);
}
