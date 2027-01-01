import A from "node:assert/strict";
import { test } from "node:test";
import {
  companyCase,
  phoneCompanyCase,
  companyYear,
  companyPlatform,
  competitionSteps,
} from "./companyCase.mjs";
import { consult } from "./read.mjs";
import { chart } from "./chart.mjs";
import { outerStems } from "../../shared/bazi/yinHidden.ts";

const compare = (time, present, more) =>
  consult(time, "goods", { present, trade: "competition", ...more });

test("W09 电话企业另问对手，W06 反转日月，产品和对手各取原宫", () => {
  const t = "2007-04-13T11:56";
  const phone = compare(t, false);
  const face = compare(t, true); // 同刻换问法作反例，原书只有电话问事。
  A.deepEqual(phone.c.cells, phoneCompanyCase().cells);
  A.deepEqual(phone.data.competition, {
    own: "甲",
    rival: "丁",
    ours: "丙",
    theirs: "己",
    market: "丙",
  });
  A.ok(phone.c.cells[8].void);
  const market = { n: 8, labels: ["市场丙"], next: [{ n: 7, stems: ["丁"] }] };
  A.deepEqual(competitionSteps(phone, "ordinary"), [
    { n: 7, labels: ["对手丁"], next: [{ n: 4, stems: ["癸"] }] },
    market,
  ]);
  A.deepEqual(competitionSteps(face, "ordinary"), [
    { n: 9, labels: ["对手甲随值符"], next: [{ n: 8, stems: ["丙"] }] },
    market,
  ]);
  for (const mixed of [
    { ...phone, roles: face.roles },
    { ...phone, data: face.data },
    { ...phone, positions: compare("2007-04-13T11:57", false).positions },
    compare(t, true, { relation: "solo" }),
    compare(t, true, { target: "son", clientSex: "male" }),
    compare(t, true, { trade: "single" }),
    compare(t, true, { method: "chaibu" }),
    compare(t, true, { method: "zhirun" }),
    consult(t, "money", { present: true }),
  ])
    A.throws(() => competitionSteps(mixed, "ordinary"), /竞争|对应/);
  A.throws(() => competitionSteps(face, "peer"), /竞争/);
});

test("对手与市场同宫只翻一次，两寄干同到一宫合列，伏吟止在原宫", () => {
  const one = competitionSteps(compare("2026-04-05T10:03", false), "ordinary");
  A.deepEqual(one, [
    {
      n: 2,
      labels: ["对手己", "市场己"],
      next: [{ n: 9, stems: ["癸", "乙"] }],
    },
  ]);
  const all = competitionSteps(compare("2026-04-08T08:03", true), "ordinary");
  A.deepEqual(all, [
    {
      n: 3,
      labels: ["对手壬", "市场甲随值符"],
      next: [{ n: 3, stems: ["壬"] }],
    },
  ]);
});

test("W09 经营平台兑空近参坎，问下一步则由兑地丁翻到离", () => {
  const time = "2007-07-20T09:01";
  const local = consult(time, "money", { present: true });
  const c = local.c;
  A.deepEqual(c.pillars, ["丁亥", "丁未", "乙卯", "辛巳"]);
  A.deepEqual(
    [
      c.dun,
      c.ju,
      c.cells[7].sky,
      c.cells[7].ground,
      c.cells[9].sky,
      c.cells[1].god,
    ],
    ["阴", 4, "辛", "丁", "丁", "值符"]
  );
  const here = companyPlatform(local, "ordinary");
  const away = companyPlatform(
    consult(time, "money", { present: false }),
    "ordinary"
  );
  A.deepEqual([here.n, here.move.dest, away.move.dest], [7, 1, 4]);
  A.deepEqual(here.next, [{ n: 9, stems: ["丁"] }]);
  A.deepEqual(away.next, here.next);
  A.equal(companyYear(local, 2008, "ordinary").origin, 4);
  for (const method of ["chaibu", "zhirun"])
    A.throws(
      () =>
        companyPlatform(
          consult(time, "money", { method, present: true }),
          "ordinary"
        ),
      /本人经营/
    );
});

test("只翻原宫第一步，双干同宫两干并列，后一步寄干不重复", () => {
  const inspect = (t, present = true) =>
    companyPlatform(consult("2026-04-" + t, "money", { present }), "ordinary");
  A.deepEqual(inspect("02T10:03").next, [{ n: 8, stems: ["乙", "庚"] }]);
  A.deepEqual(inspect("03T10:03").next, [{ n: 9, stems: ["戊"] }]);
  const whole = inspect("01T16:03");
  A.deepEqual(
    [whole.hour, whole.move.method, whole.move.dest, whole.n, whole.next],
    ["甲", "伏吟近转", 1, 7, [{ n: 7, stems: ["庚"] }]]
  );
  const twice = inspect("08T08:03", false);
  A.deepEqual(
    [twice.same, twice.move.method, twice.move.dest, twice.n, twice.next],
    [true, "远空", 8, 3, [{ n: 3, stems: ["壬"] }]]
  );
  A.equal(chart("2026-04-08T08:03").cells[8].void, true);
});

const annual = (t, present, year, more = {}) =>
  companyYear(
    consult(t, "money", { present, moneyMode: "business", ...more }),
    year,
    more.relation ?? "ordinary"
  );

test("电话重组与面测经营同见子冲离，按实际来人核两盘，互换则不借例", () => {
  const c = phoneCompanyCase();
  A.deepEqual(c.pillars, ["丁亥", "甲辰", "丁丑", "丙午"]);
  A.deepEqual([c.dun, c.ju, c.head, c.chief, c.gate], ["阳", 2, "壬", 9, 8]);
  A.deepEqual(
    [4, 9, 2, 3, 7, 8, 1, 6].map(n => {
      const p = c.cells[n];
      return (
        p.sky +
        p.ground +
        p.god +
        p.star +
        p.door +
        (p.void ? "空" : "") +
        (p.horse ? "马" : "")
      );
    }),
    "癸庚九天柱生 壬丙值符心伤 乙戊辛腾蛇蓬杜马 戊辛己九地芮休空 丁癸太阴任景 丙丁玄武英开空 庚乙白虎辅惊 己壬六合冲死".split(
      " "
    )
  );
  A.deepEqual(
    ["yinpan", "chaibu", "zhirun"].map(method => chart(c.time, method).ju),
    [2, 7, 7]
  );
  for (const [at, here, stem, other] of [
    [c.time, false, "甲", 7],
    ["2007-07-04T14:39", true, "己", 1],
    ["2007-07-04T13:59", true, "己", 1],
  ]) {
    const record = annual(at, here, 2008);
    A.deepEqual(
      [
        record.pillar,
        record.stem,
        record.origin,
        record.n,
        record.trigger,
        record.gz,
      ],
      [here ? "日干" : "月干", stem, 9, 1, "冲动", "戊子"]
    );
    A.equal(record.start, companyCase().year.start);
    A.equal(record.end, companyCase().year.end);
    A.equal(annual(at, !here, 2008).origin, other);
  }
});

test("所选年只对原宫，近远空、再空、全伏均不取参看宫", () => {
  const far = "2026-04-06T17:36";
  const moved = annual(far, false, 2032);
  A.deepEqual(
    [moved.origin, moved.move.dest, moved.move.method, moved.trigger],
    [9, 3, "远空", "冲实"]
  );
  A.equal(annual(far, false, 2026).trigger, "填实");
  A.equal(annual(far, false, 2035).trigger, null);
  const twice = annual("2026-04-08T11:36", true, 2035);
  A.deepEqual(
    [twice.origin, twice.move.dest, twice.move.method, twice.trigger],
    [8, 3, "近空", null]
  );
  const full = annual("2026-04-02T11:36", false, 2036);
  A.deepEqual(
    [full.origin, full.move.dest, full.move.method, full.trigger],
    [7, 4, "伏吟远转", null]
  );
  A.equal(annual(far, false, 2099).end, null);
  for (const year of [1900, 2100, 2026.1, "2032", null])
    A.throws(() => annual(far, false, year), /立春年/);
  for (const options of [
    { moneyMode: "loan" },
    { target: "spouse" },
    { method: "zhirun" },
    { method: "chaibu" },
    { relation: "peer" },
    { relation: "junior" },
  ]) {
    A.throws(() => annual(far, false, 2032, options), /本人经营/);
  }
  const r = consult(far, "money", { present: false });
  const other = consult(far + ":01", "money", { present: false });
  A.throws(
    () => companyYear({ ...r, roles: other.roles }, 2032, "ordinary"),
    /面测/
  );
  A.throws(
    () => companyYear({ ...r, data: other.data }, 2032, "ordinary"),
    /本人经营/
  );
});

test("W09 两次记载同盘，离宫翻乾，冲填不取所翻宫", () => {
  const { board, other, day, next, opposite, marks } = companyCase();
  A.deepEqual(
    [board.time, other.time],
    ["2007-07-04T14:39", "2007-07-04T13:59"]
  );
  A.deepEqual(board.cells, other.cells);
  A.deepEqual(
    [board.center, board.head, day, next, opposite, marks],
    ["壬", "戊", 9, { stem: "戊", n: 6 }, 1, ["空亡"]]
  );
  A.deepEqual(
    [4, 9, 2, 3, 7, 8, 1, 6].map(n => {
      const p = board.cells[n];
      return p.sky + p.ground + p.god + p.star + p.door;
    }),
    "乙癸白虎蓬伤 己戊六合任杜 丁丙壬太阴冲景 辛丁玄武心生 癸庚腾蛇辅死 庚己九地柱休 丙壬乙九天芮开 戊辛值符英惊".split(
      " "
    )
  );
  A.equal(
    outerStems(board)
      .map(e => e.text)
      .join(" "),
    "丁 癸 戊 丙壬 庚 辛 乙 己"
  );
  for (const c of [board, other])
    A.deepEqual(
      ["yinpan", "chaibu", "zhirun"].map(method => chart(c.time, method).ju),
      [9, 3, 2]
    );
});

test("经营节月与人事流年分列，北京时间交节两侧回查四柱", () => {
  const { month, year } = companyCase();
  const around = (ms, i) =>
    [-1, 1].map(
      sign =>
        chart(new Date(ms + 28800000 + sign * 1000).toISOString().slice(0, 19))
          .pillars[i]
    );
  A.deepEqual(around(month.start, 1), ["辛亥", "壬子"]);
  A.deepEqual(around(month.end, 1), ["壬子", "癸丑"]);
  A.deepEqual(around(year.start, 0), ["丁亥", "戊子"]);
  A.deepEqual(around(year.end, 0), ["戊子", "己丑"]);
});

test("经营者年与平台同核原盘、排法，不借外部时干定位", () => {
  const ask = () => consult("2006-03-17T22:00", "money", { present: true });
  const year = r => companyYear(r, 2006, "ordinary");
  const platform = r => companyPlatform(r, "ordinary");
  for (const method of ["chaibu", "zhirun"]) {
    const r = { ...ask(), method };
    A.throws(() => year(r), /本人经营/);
    A.throws(() => platform(r), /本人经营/);
  }
  const r = ask();
  const locate = r.c.locate;
  const original = platform(r);
  A.deepEqual([original.hour, original.n], ["丁", 3]);
  r.c.locate = stem => (stem === "丁" ? 1 : locate(stem));
  A.deepEqual(platform(r), original);
  const cell = r.c.cells[r.roles.focus.n];
  cell.void = !cell.void;
  A.throws(() => year(r), /盘面与原问时间不符/);
  A.throws(() => platform(r), /盘面与原问时间不符/);
});
