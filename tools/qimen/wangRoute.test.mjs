import A from "node:assert/strict";
import { consult, route } from "./read.mjs";
import { tracePalace } from "./relatives.mjs";
import { shipmentReview } from "./shipmentReview.mjs";
import { wholePattern } from "./wholePattern.mjs";

// W06 ¶127–140、W09 ¶1998、2028–2038、2068–2079。合成盘，来问者与儿子分看。
// 原宫、在场参看、不在场参看、星门全伏时刻、空亡时刻、空亡盘前后翻宫首步。
const shared = "2034-09-03T08:17";
const cases = [
  [1, 2, 7, shared, "2034-09-04T06:17", 4, 2],
  [8, 3, 6, "2034-09-05T00:17", "2034-09-03T16:17", 3, 1],
  [3, 9, 8, "2034-09-01T16:17", "2034-09-03T12:17", 2, 6],
  [4, 7, 2, "2034-09-04T22:17", "2034-09-12T14:17", 9, 3],
  [9, 6, 3, "2034-09-05T20:17", "2034-09-06T18:17", 6, 8],
  [2, 4, 1, "2034-09-09T04:17", "2034-09-01T04:17", 4, 6],
  [7, 1, 4, "2034-09-02T12:17", "2034-09-11T08:17", 2, 6],
  [6, 8, 9, "2034-09-17T12:17", "2034-09-05T02:17", 9, 3],
];

function check(r, n, present, dest, { empty, repeat, past = n, future = n }) {
  const {
    c,
    roles: { focus },
    positions: [p],
    data: {
      timing: [when],
    },
  } = r;
  const { stem } = focus;
  const id = [c.time, n, present, stem].join(" ");
  A.equal(wholePattern(c) === "伏吟", repeat, id);
  A.equal(c.cells[n].void, empty, id);
  A.deepEqual(
    [focus.n, focus.present, p.stem, p.n, p.present],
    [n, present, stem, n, present],
    id
  );
  const reason = empty ? "空亡" : "伏吟";
  const turn = present ? "近" : "远";
  const method = empty ? turn + "空" : "伏吟" + turn + "转";
  A.deepEqual(route(c, n, present), { dest, reason, method, present }, id);
  A.equal(p.method, method, id);
  A.deepEqual(
    [p.reason, p.dest, p.base, p.cell],
    [reason, dest, c.cells[n], c.cells[dest]],
    id
  );
  A.deepEqual([when.kind, when.stem, when.n], ["self", stem, n], id);

  // W09 ¶2080–2081、2111。同干从原宫追，方向不因在场改变。甲以旬首所遁干对照。
  const { n: origin, paths } = tracePalace(c, stem);
  A.equal(origin, n, id);
  for (const [lines, stems, to] of [
    [paths.past, stem === "甲" ? c.head : stem, past],
    [paths.future, c.cells[n].ground, future],
  ]) {
    const starts = new Set(lines.map(([first]) => first.stem));
    A.deepEqual([...starts], [...stems], id);
    for (const line of lines) {
      A.equal(line[0].n, to, id);
      if (repeat) A.equal(line.length, 1, id);
    }
  }
  return paths;
}

for (const [n, near, far, full, empty, past, future] of cases) {
  const boards = [
    { time: full, empty: false, repeat: true },
    { time: empty, empty: true, repeat: false, past, future },
  ];
  // 离九全伏兼空，近参乾六、远参震三；前后均止在离九。
  if (n === 9)
    boards.push({ time: "2034-12-05T16:17", empty: true, repeat: true });
  for (const board of boards) {
    const { time } = board;
    let reference;
    for (const present of [true, false])
      for (const targetPresent of [true, false]) {
        const r = consult(time, "rank", {
          target: "son",
          present,
          targetPresent,
          clientSex: present ? "female" : undefined,
          readerSex: present ? undefined : "female",
        });
        const dest = targetPresent ? near : far;
        const paths = check(r, n, targetPresent, dest, board);
        if (time === shared) {
          const client = r.roles.clientRoute;
          A.deepEqual(
            [client.stem, client.n, client.dest],
            ["壬", 2, present ? 4 : 1],
            time
          );
        }
        reference ??= paths;
        A.deepEqual(paths, reference, time);
        A.equal(r.roles.clientRoute.present, present, time);
        if (
          time === empty &&
          ((n === 8 && targetPresent) || (n === 3 && !targetPresent))
        )
          A.equal(
            r.positions[0].cell.void,
            true,
            "寅卯空，艮近转震或震远转艮后再空即止"
          );
      }
  }
}

// 日月同壬在坤，面问与遥问可隔离在场条件。本人和代问者自身的取法须一致。
for (const present of [true, false]) {
  const r = consult(shared, "rank", { present });
  A.deepEqual(
    [r.roles.focus.pillar, r.roles.focus.stem],
    [present ? "日干" : "月干", "壬"]
  );
  const paths = check(r, 2, present, present ? 4 : 1, {
    empty: false,
    repeat: true,
  });
  A.deepEqual(paths.future, [[{ stem: "丙", n: 2 }], [{ stem: "壬", n: 2 }]]);
}
console.log("王氏八宫按当事人在场转一次，前后翻同干与应期保留原宫。");

// 用户实务：母问儿子经营的单项产品，看儿子在不在场。产品应期和分批从时干原宫起。
for (const [time, origin, near, away] of [
  ["2025-01-13T20:17", 3, 9, 8],
  [shared, 2, 4, 1],
]) {
  let expected;
  for (const present of [true, false])
    for (const targetPresent of [true, false]) {
      const r = consult(time, "goods", {
        trade: "single",
        target: "son",
        present,
        targetPresent,
        clientSex: present ? "female" : undefined,
        readerSex: present ? undefined : "female",
      });
      const product = r.positions.find(x => x.role === "单项产品（时干）");
      A.deepEqual(
        [product.present, product.n, product.dest],
        [targetPresent, origin, targetPresent ? near : away]
      );
      const [point] = r.data.timing;
      A.deepEqual(
        [point.kind, point.n, point.stem],
        ["goods", origin, r.c.pillars[3][0]]
      );
      const { routes } = shipmentReview(time, point);
      A.equal(routes[0][0].n, origin);
      expected ??= routes;
      A.deepEqual(routes, expected);
    }
}

// W06 ¶140 仅用于转入参看的宫再空，不重复算作第二个阻碍。原图空亡仍标。
for (const key of ["job", "rank", "study"]) {
  const read = (hour, present) =>
    consult("2028-10-04T" + hour + ":17", key, { present, subject: "地理" });
  const near = read(16, true);
  A.match(near.detail, /艮八宫空亡/);
  A.doesNotMatch(near.detail, /震三宫空亡/);
  A.ok(near.c.cells[3].void);
  if (key === "study") continue;
  const far = read(12, false);
  A.match(far.detail, /震三宫空亡，艮八宫丁入墓/);
  A.ok(far.c.cells[8].void);
  // 震三同时是岗位原宫，不能因当事人转入震三而略去岗位原宫空亡。
  A.match(read(14, true).detail, /艮八宫空亡、门迫、丁入墓，震三宫空亡/);
}

// W09 ¶2079、W21 ¶77。全伏原宫不空，参看宫才见空，不能另算原宫受阻。
for (const key of ["job", "rank", "study"]) {
  const read = (time, present) =>
    consult(time, key, { present, subject: "地理" });
  const near = read("2024-01-05T04:10:30", true);
  A.equal(near.positions[0].method, "伏吟近转");
  A.equal(near.positions[0].dest, 8);
  A.ok(near.c.cells[8].void);
  A.doesNotMatch(near.detail, /艮八宫空亡/);
  A.match(near.detail, /艮八宫庚击刑/);
  const far = read("2024-01-05T22:10:30", false);
  A.equal(far.positions[0].method, "伏吟远转");
  A.ok(far.c.cells[1].void);
  A.doesNotMatch(far.detail, /坎一宫空亡/);
}
// 参看宫同时是岗位原宫时，空亡按岗位原位保留。
A.match(
  consult("2024-02-12T04:10:30", "job", { present: true }).detail,
  /坤二宫空亡、乙入墓/
);
A.match(
  consult("2024-03-23T12:10:30", "job", { present: false }).detail,
  /巽四宫空亡/
);
