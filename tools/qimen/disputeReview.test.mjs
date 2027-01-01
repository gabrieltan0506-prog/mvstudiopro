import A from "node:assert/strict";
import { test } from "node:test";
import { disputeReview } from "./disputeReview.mjs";
import { chart, branchPalace } from "./chart.mjs";
import { disputeMovements, kunFillWindows } from "./timing.mjs";
const ask = (time, otherHere = false, role = "原告") =>
  disputeReview(time, { otherHere, role, method: "yinpan" });
test("近空转看后重比双方，裁判取用独立", () => {
  const r = ask("2011-10-17T00:00");
  A.deepEqual(
    [r.me.n, r.me.dest, r.me.method, r.other.n, r.other.dest, r.c.chief],
    [7, 1, "近空", 4, 4, 1]
  );
  A.deepEqual(
    [r.origin.primary, r.current.primary, r.current.chief],
    ["我克", "我生", "同宫"]
  );
  A.match(r.chiefNote, /原告与值符同宫/);
  A.equal(r.year, r.c.locate(r.c.pillars[0][0]));
  A.equal(r.hour, r.c.locate(r.c.pillars[3][0]));
  const swapped = ask(r.c.time, false, "被告");
  A.equal(swapped.other.label, "原告");
  A.match(swapped.chiefNote, /被告与值符同宫/);
  A.match(ask("2015-06-04T14:00").chiefNote, /双方同临/);
});
test("同一原宫，双方分别判在场。伏吟与空亡分开", () => {
  const far = ask("2011-01-03T00:00"),
    near = ask(far.c.time, true);
  A.deepEqual(
    [far.me.n, far.other.n, far.me.dest, far.other.dest, near.other.dest],
    [8, 8, 3, 6, 3]
  );
  A.equal(far.other.method, "远空");
  A.equal(near.other.method, "近空");
  A.equal(near.current.primary, "同宫");
  A.equal(ask("2011-01-01T12:00").me.method, "伏吟近转");
});
test("格名不改四害，主干与寄干分列", () => {
  const r = ask("2011-01-10T22:00");
  const room = r.rooms.find(p => p.n === 1);
  A.equal(room.name, "游魂入墓");
  A.deepEqual(room.marks, []);
  A.ok(r.rooms.some(x => x.lodged));
});
test("原宫填实保留未申两支，按年与月分别取当期或下一期", () => {
  const run = ask("2011-07-08T20:00");
  A.deepEqual(run.voidBranches, ["申", "酉"]);
  A.equal(run.windows[0].month.current, true);
  A.equal(run.windows[0].overlap, false);
  for (const group of run.windows)
    for (const v of [group.year, group.month]) {
      A.equal(branchPalace(v.branch), 2);
      A.equal(v.pillar[1], group.branch);
      const get = (s, delta) =>
        chart(
          new Date(Math.floor(Date.parse(s + "Z") / 1000) * 1000 + delta)
            .toISOString()
            .slice(0, 19)
        ).pillars[v.unit === "year" ? 0 : 1];
      A.notEqual(get(v.start, -1000), v.pillar);
      A.equal(get(v.start, 1000), v.pillar);
      A.equal(get(v.endExclusive, -1000), v.pillar);
      A.notEqual(get(v.endExclusive, 1000), v.pillar);
    }
});
test("跨年交集、非坤空、历法边界与无效输入", () => {
  let count = 0;
  for (const y of [1901, 2014, 2015, 2025, 2099])
    for (let i = 1; i <= 16; i++) {
      const time = y + "-01-" + String(i).padStart(2, "0") + "T10:00";
      const r = ask(time);
      A.equal(!!r.windows, r.c.cells[2].void);
      if (r.windows)
        for (const z of r.windows) {
          if (z.overlap) {
            A.equal(z.year.branch, z.month.branch);
            A.ok(
              z.year.start <= z.month.start &&
                z.year.endExclusive >= z.month.endExclusive
            );
            count++;
          }
          if (y === 2099) A.equal(z.year, undefined);
        }
    }
  A.ok(count);
  A.throws(() => kunFillWindows("wrong"), /北京时间/);
  for (const patch of [
    { method: "zhirun" },
    { method: "chaibu" },
    { role: "代问" },
    { otherHere: "false" },
  ])
    A.throws(() =>
      disputeReview("2011-01-03T00:00", {
        role: "原告",
        otherHere: true,
        method: "yinpan",
        ...patch,
      })
    );
});

test("双方原宫冲填不借近空转看宫，不把两方并成两次进展", () => {
  for (const unit of ["month", "year"]) {
    const a = disputeMovements("2011-10-17T00:00", unit);
    A.equal(a.length, 6);
    A.deepEqual(
      a
        .flatMap(x =>
          x.hits
            .filter(y => y.side === 0)
            .map(y => [y.base, x.pillar[1], y.kind])
        )
        .sort(),
      [
        [7, "卯", "冲实"],
        [7, "酉", "填实"],
      ].sort()
    );
    const b = disputeMovements("2011-01-03T00:00", unit);
    A.equal(b.length, 4);
    A.equal(new Set(b.map(x => x.start)).size, 4);
    A.ok(b.every(x => x.hits.length === 2 && x.hits.every(h => h.base === 8)));
  }
  A.throws(() => disputeMovements("2011-01-03T00:00", "day"), /节月/);
});
