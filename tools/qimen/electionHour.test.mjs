import A from "node:assert/strict";
import { test } from "node:test";
import { chart, manualChart } from "./chart.mjs";
import { electionHour } from "./electionHour.mjs";
import {
  boardEvidence,
  electionCalendar,
  electionEvidence,
  electionTopics,
} from "./election.mjs";
import {
  chosenDirections,
  eligibleTarget,
  verifySelection,
} from "./electionItems.mjs";

const first = time => electionCalendar(time, 1).rows[0];
test("三月班与 W03 日支起青龙，十二日支各顺行十二时，六吉、慎用、剔除分开", () => {
  const names =
    "青龙 明堂 天刑 朱雀 金匮 天德 白虎 玉堂 天牢 玄武 司命 勾陈".split(" ");
  const starts = {
    寅: "子",
    申: "子",
    卯: "寅",
    酉: "寅",
    辰: "辰",
    戌: "辰",
    巳: "午",
    亥: "午",
    子: "申",
    午: "申",
    丑: "戌",
    未: "戌",
  };
  const kinds = [
    "good",
    "good",
    "exclude",
    "exclude",
    "good",
    "good",
    "exclude",
    "good",
    "neutral",
    "warning",
    "good",
    "neutral",
  ];
  const seen = new Set();
  for (const { periods } of electionCalendar("2026-12-19T00:00", 12).rows) {
    const index = periods.findIndex(
      p => p.hour[1] === starts[p.board.pillars[2][1]]
    );
    const ordered = new Map(
      [...periods.slice(index), ...periods.slice(0, index)].map(p => [
        p.hour[1],
        p.board.hourGod,
      ])
    );
    A.equal(ordered.size, 12);
    A.deepEqual(
      [...ordered.values()].map(o => o.name),
      names
    );
    A.deepEqual(
      [...ordered.values()].map(o => o.kind),
      kinds
    );
    for (const { board: b } of periods) {
      seen.add(b.pillars[2][1] + b.pillars[3][1]);
      for (const god of ["天刑", "朱雀", "白虎"])
        A.equal(b.exclusions.includes(god), b.hourGod.name === god);
    }
  }
  A.equal(seen.size, 144);
  A.throws(() => electionHour([]), /日支与时支/);
});

test("天刑保留复核盘，三个用途、逐盘审定和伪造旧选项都不能沿用", () => {
  for (const [time, topic, n] of [
    ["2025-01-30T14:55", "work", 7],
    ["2006-03-29T14:55", "business", 7],
    ["2027-01-13T10:55", "launch", 1],
  ]) {
    const row = first(time),
      p = row.periods[0],
      b = p.board;
    A.deepEqual(b.exclusions, ["天刑"]);
    A.deepEqual(b.hourGod, {
      name: "天刑",
      kind: "exclude",
      label: "天刑剔除",
    });
    const v = b.cases.find(x => x.topic === topic && x.n === n && x.fit);
    if (topic === "launch") {
      A.equal(b.cells[n].earthGod, "白虎");
      A.equal(v.pattern, undefined);
    } else if (topic === "business") A.equal(v.pattern, undefined);
    else A.ok(v.pattern);
    A.equal(v.pass, false);
    A.match(
      v.reason,
      topic === "launch"
        ? /天刑.*地盘临白虎/
        : topic === "business"
          ? /天刑.*贵人入狱/
          : /^天刑$/
    );
    for (const slot of ["candidates", "check", "reviewed"])
      A.deepEqual(p[slot], []);
    const raw = chart(time);
    for (const other of [raw, manualChart(time, raw.ju)]) {
      const board = boardEvidence(other);
      A.ok(!Object.hasOwn(board, "hourGod"));
      A.ok(!board.exclusions.includes("天刑"));
    }
    const stale = { ...v, pass: true };
    p.check.push(stale);
    p.reviewed.push(stale);
    b.exclusions.length = 0;
    b.hourGod = { name: "青龙", kind: "good", label: "六吉·青龙" };
    A.equal(eligibleTarget(b, stale), false);
    for (const key of Object.keys(electionTopics))
      A.deepEqual(chosenDirections(p, key), []);
    A.throws(() => verifySelection(row, p, stale), /重新选择/);
  }
});

test("问时天刑不封同日其他时辰。慎用不剔除，逐盘审定的宫神与时神分核", () => {
  const row = first("2006-04-02T06:55");
  A.equal(row.periods[0].board.hourGod.kind, "exclude");
  const later = row.periods.find(p => p.start === "12:55");
  A.equal(later.board.hourGod.label, "六吉·天德");
  for (const key of ["work", "launch"]) {
    A.deepEqual(chosenDirections(later, key), []);
    A.equal(
      chosenDirections(first("2027-02-04T00:55").periods[0], key).length,
      1
    );
  }
  for (const [time, topic, label] of [
    ["2027-01-25T00:55", "launch", "玄武慎用"],
    ["2027-01-25T00:55", "work", "玄武慎用"],
  ]) {
    const row = first(time),
      p = row.periods[0];
    A.equal(p.board.hourGod.label, label);
    const [item] = chosenDirections(p, topic);
    verifySelection(row, p, item);
    delete p.board.hourGod;
    A.deepEqual(chosenDirections(p, topic), []);
    A.throws(() => verifySelection(row, p, item), /重新选择/);
  }
  const approved = first("2026-12-28T12:55").periods[0];
  A.equal(approved.board.cells[8].god, "玄武");
  A.deepEqual(approved.board.hourGod, {
    name: "勾陈",
    kind: "neutral",
    label: "",
  });
  A.equal(chosenDirections(approved, "business")[0].source, "逐盘审定");
});
test("子初换日同时重取日支和时支，整段交节不换支", () => {
  const at = t => electionEvidence(chart(t)).hourGod;
  const before = at("2027-08-19T22:54:59");
  A.notEqual(before.name, "天刑");
  A.equal(at("2027-08-19T22:55").name, "天刑");
  A.deepEqual(at("2027-08-19T22:55"), at("2027-08-20T00:00"));
  A.equal(at("2027-08-20T00:55").name, "朱雀");
  const [a, b] = first("2029-03-20T16:01").periods;
  A.equal(a.endExclusive, b.start);
  A.equal(b.start, "16:02");
  A.notEqual(a.term, b.term);
  A.deepEqual(a.board.hourGod, b.board.hourGod);
});
