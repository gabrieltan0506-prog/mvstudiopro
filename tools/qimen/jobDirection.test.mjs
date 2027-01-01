import A from "node:assert/strict";
import { test } from "node:test";
import { consult } from "./read.mjs";
import { timingWindows } from "./timing.mjs";

function inspect(at, options = {}) {
  const r = consult(at, "job", { present: true, ...options });
  const [p] = r.data.timing;
  const rows = ["future", "past"].map(direction =>
    timingWindows(at, p, { direction, unit: "month", count: 2 })
  );
  const notes = rows.map(row =>
    row.analysis.filter(v => v.startsWith("求职地利 ·"))
  );
  A.deepEqual(notes[0], notes[1]);
  A.equal(notes[0].length, 1);
  A.match(notes[0][0], /W09 第 3467 段/);
  for (const row of rows)
    for (const x of [...row.fill, ...row.opposite])
      A.ok(x.trigger.includes(p.palace + "宫"));
  return { note: notes[0][0], position: r.positions[0], rows };
}

test("W09 求职核原宫，兑与乾均须先核本盘四害，刑墓不转给同宫的干", () => {
  A.match(inspect("2026-04-09T09:27").note, /兑七宫对应正西.*原宫未见四害/);
  A.match(inspect("2026-04-28T17:27").note, /乾六宫对应西北.*原宫未见四害/);
  A.match(
    inspect("2026-04-10T13:27").note,
    /兑七宫对应正西.*门迫.*（正北、东北、正东、东南、正南）/
  );
  const { note, position } = inspect("2026-04-03T17:27");
  A.equal(position.stem, "丁");
  A.match(note, /乾六宫对应西北.*丙入墓.*（正南、西南、正西）/);
  A.doesNotMatch(note, /丁入墓/);
});

test("面遥、代问换干、近远空与行业变化均按求职者原宫核方位和月份", () => {
  const t = "2007-07-07T16:14";
  const son = { target: "son", clientSex: "female", targetPresent: true };
  const here = inspect(t, son);
  const away = inspect(t, {
    ...son,
    targetPresent: false,
    industry: "finance",
  });
  A.deepEqual(
    [here.position.n, here.position.dest, away.position.dest],
    [8, 3, 6]
  );
  A.equal(here.note, away.note);
  A.deepEqual(here.rows, away.rows);
  A.match(here.note, /艮八宫对应东北.*空亡.*（正北、正南、正西）/);
  A.match(
    inspect(t, { ...son, target: "mother" }).note,
    /巽四宫对应东南.*壬击刑/
  );
  A.match(
    inspect("2026-04-10T13:27", { present: false }).note,
    /离九宫对应正南.*原宫未见四害/
  );
  A.match(
    inspect("2026-04-06T17:36", { present: false }).note,
    /离九宫对应正南.*空亡.*（正北、西北）/
  );
});
