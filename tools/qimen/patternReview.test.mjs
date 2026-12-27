import A from "node:assert/strict";
import { chart, manualChart, ring } from "./chart.mjs";
import { patternReview } from "./patternReview.mjs";
import { patternConditions } from "./patternConditions.mjs";
import { additional } from "./patternBook.mjs";
import { findNames, locatePattern } from "./patternView.mjs";
import { boardExclusions, electionEvidence } from "./election.mjs";

const base = "2026-01-01T00:00";
for (const c of [
  chart(base, "zhirun"),
  chart(base, "chaibu"),
  manualChart(base, 3),
])
  A.deepEqual(patternReview(c, 2), []);
A.deepEqual(patternReview(chart(base), 5), []);
const hit = new Set(),
  variants = new Set(),
  refs = new Map(additional),
  press = new Set();
const restraining = {
  甲: "庚",
  乙: "辛",
  丙: "壬",
  丁: "癸",
  戊: "甲",
  己: "乙",
  庚: "丙",
  辛: "丁",
  壬: "戊",
  癸: "己",
};
for (let i = 0; i < 4320; i++) {
  const time = new Date(Date.UTC(2026, 0, 1, 2 * i)).toISOString().slice(0, 16);
  const c = chart(time),
    before = i % 60 === 0 ? electionEvidence(c) : null;
  let seen;
  for (const n of ring) {
    const rows = patternReview(c, n),
      cell = c.cells[n];
    const board = rows.filter(v => v.scope === "全盘");
    if (!seen) seen = board;
    else A.deepEqual(board, seen);
    for (const { name, ref, why, scope } of rows) {
      A.ok(why && refs.has(name) && ref.startsWith(refs.get(name)));
      A.notEqual(scope, "地盘对照");
      if (scope === "异文待核") variants.add(name);
      else hit.add(name);
    }
    for (const { name } of patternConditions(c, n))
      if (refs.has(name)) hit.add(name);
    const has = name =>
      rows.some(v => v.name === name && v.scope !== "异文待核");
    A.equal(has("暗干伏吟"), c.chief === c.gate);
    A.equal(has("门迫"), cell.pressure);
    A.equal(has("空亡"), cell.void);
    if (cell.door === "杜" && has("门迫")) press.add(n);
    A.ok(!(has("门迫") && has("门制")));
    A.equal(has("五不遇时"), restraining[c.pillars[2][0]] === c.pillars[3][0]);
    A.equal(
      has("伏吟（星伏、门伏、全伏）"),
      c.patterns.some(s => s.includes("伏吟"))
    );
    A.equal(
      has("反吟（星反、门反、全反）"),
      c.patterns.some(s => s.includes("反吟"))
    );
    if (has("三奇得使") || has("玉女守门")) A.equal(c.gate, n);
    if (has("玉女守门")) A.equal(cell.ground[0], "丁");
    if (has("时干入墓")) A.ok(["丙戌", "丁丑"].includes(c.pillars[3]));
    if (has("日格（原记日干）")) A.equal(cell.ground[0], c.pillars[2][0]);
  }
  if (before) A.deepEqual(electionEvidence(c), before);
}
A.deepEqual(press, new Set([2, 8]));
A.deepEqual(
  [...refs.keys()].filter(v => !hit.has(v)),
  ["庚格", "伏干格", "背格（原字）"]
);
A.deepEqual(
  variants,
  new Set(["三奇得使", "玉女守门", "时干入墓", "三奇入墓"])
);
for (const [time, n, scope, expected] of [
  ["2006-01-09T15:17", 7, "全盘", /暗干伏吟.*旬首癸入中.*兑七宫暗干丙/s],
  [
    "2006-03-04T09:34",
    7,
    "全盘",
    /暗干伏吟.*寄后才同宫.*旬首壬入中.*坤二宫暗干己/s,
  ],
  [base, 2, "本宫", /天寄己、地寄己.*丙加地盘值符/s],
  ["2026-01-01T18:00", 3, "本宫", /合格.*岁格.*日格.*伏干格.*时格/s],
  ["2026-01-01T16:00", 1, "全盘", /天显时格.*全伏吟/s],
  ["2026-01-08T12:00", 2, "异文待核", /丁为地盘寄干/],
  ["2026-01-01T02:00", 8, "异文待核", /值使门在别宫/],
  ["2026-01-07T02:00", 8, "异文待核", /不加墓/],
  ["2026-05-01T20:00", 6, "本宫", /丙戌时.*乾六宫入墓/],
]) {
  const rows = patternReview(chart(time), n);
  A.match(
    rows
      .filter(v => v.scope === scope)
      .map(v => v.name + v.why)
      .join(" "),
    expected
  );
}
// 暗干伏吟不改星门判式，不独立阻断普通择吉。
for (const [time, excluded] of [
  ["2006-01-09T15:17", []],
  ["2005-11-18T09:50", ["星伏吟", "门伏吟"]],
  ["2033-01-02T16:22", ["星反吟", "门反吟"]],
]) {
  const c = chart(time);
  A.ok(
    patternReview(c, 1).some(x => x.name === "暗干伏吟" && x.scope === "全盘")
  );
  A.deepEqual(c.patterns, excluded);
  A.deepEqual(boardExclusions(c), excluded);
}
console.log(
  "4320 盘 34560 宫，47 项独立对照，四种异文、日格别名、两处杜门迫、择吉隔离通过"
);

// 一宫实盘可同时是岁、日、时格，合称只标一次。不能把另一宫的庚或寄干算进来。
const title = name => findNames(name, "extra")[0];
// W18 ¶825、W20 ¶1108 的原盘只合 W35 所述条件。异文留在原宫，不另标格。
for (const [time, gate, name, source] of [
  ["2009-04-10T11:26", 9, "三奇得使", "W35 ¶584–585"],
  ["2007-03-20T11:15", 2, "玉女守门", "W35 ¶586–587"],
]) {
  const c = chart(time);
  A.equal(c.gate, gate);
  const rows = patternReview(c, gate).filter(r => r.name === name);
  A.deepEqual(
    rows.map(r => r.scope),
    ["异文待核"]
  );
  A.ok(rows[0].ref.includes(source));
  const hit = locatePattern(c, title(name));
  A.deepEqual(hit.marks, []);
  A.equal(hit.notes.length, 1);
  for (const method of ["zhirun", "chaibu"])
    A.equal(locatePattern(chart(time, method), title(name)), null);
}
// W09 ¶3893 旬首己，值使宫地盘庚寄乙，只取丙加庚一次。
const mainGate = chart("2007-07-20T09:01");
A.equal(mainGate.head, "己");
A.equal(mainGate.cells[2].ground, "庚乙");
A.deepEqual(locatePattern(mainGate, title("三奇得使")).marks, [[2, "本宫", 5]]);
const same = chart("2026-01-01T18:00");
const markers = name => locatePattern(same, title(name)).marks;
A.deepEqual(markers("庚格"), [[3, "岁格、日格、时格", 5]]);
A.deepEqual(markers("伏干格"), [[3, "日格", 5]]);
A.deepEqual(markers("背格"), []);
A.deepEqual(markers("暗干伏吟"), []);
const guest = chart("2026-01-01T16:00");
A.equal(guest.cells[2].sky, "乙庚");
A.deepEqual(locatePattern(guest, title("庚格")).marks, []);
A.deepEqual(locatePattern(guest, title("暗干伏吟")).marks, []);
A.equal(locatePattern(guest, title("暗干伏吟")).notes.length, 1);
for (const [time, n, name, side] of [
  ["2026-01-01T04:00", 9, "六仪击刑", "地盘辛"],
  ["2028-01-02T12:00", 9, "六仪击刑", "天盘辛、地盘辛"],
  ["2026-01-01T14:00", 8, "三奇入墓", "地盘丁"],
  ["2026-01-02T20:00", 2, "三奇入墓", "地寄乙"],
  ["2026-01-03T14:00", 2, "六仪击刑", "地寄己"],
]) {
  const pan = chart(time);
  const result = locatePattern(pan, title(name));
  A.deepEqual(
    result.marks.filter(([palace]) => palace === n),
    [[n, "本宫", 5]]
  );
  A.ok(
    result.notes.some(note =>
      note.includes(side + "在" + pan.cells[n].name + "宫")
    )
  );
}
const dry = chart("2026-01-01T06:00");
A.equal(dry.cells[6].sky, "乙");
A.ok(!dry.marks(6, "乙").includes("入墓"));
A.deepEqual(
  patternReview(dry, 6)
    .filter(x => x.name === "三奇入墓")
    .map(x => x.scope),
  ["异文待核"]
);

// 穷举四个干位可组成的双干排列，主、寄不得相同。只测试局部搭配，不把合成宫当作实盘。
const stems = Array.from("乙丙丁戊己庚辛壬癸");
const pairs = stems.flatMap(a => stems.filter(b => b !== a).map(b => a + b));
const wonder = new Set(["乙己", "乙辛", "丙戊", "丙庚", "丁壬", "丁癸"]);
const synthetic = chart("2026-01-01T08:00");
synthetic.pillars = ["乙巳", "戊子", "辛未", "庚午"];
synthetic.head = "戊";
synthetic.chief = 6;
let count = 0;
for (const sky of pairs)
  for (const ground of pairs)
    for (const gate of [6, 8]) {
      synthetic.gate = gate;
      const cell = synthetic.cells[6];
      cell.sky = sky;
      cell.ground = ground;
      const rows = patternReview(synthetic, 6);
      const has = (name, scope = "本宫") =>
        rows.some(x => x.scope === scope && x.name === name);
      const official = sky[0] + ground[0];
      A.equal(has("三奇得使"), gate === 6 && wonder.has(official));
      A.equal(
        has("三奇得使", "异文待核"),
        gate === 6
          ? "乙丙丁".includes(sky[0]) && !wonder.has(official)
          : wonder.has(official)
      );
      A.equal(has("玉女守门"), gate === 6 && ground[0] === "丁");
      A.equal(has("玉女守门", "异文待核"), gate === 6 && ground[1] === "丁");
      A.equal(has("飞干格"), official === "辛庚");
      for (const [i, name] of [
        "岁格（年格）",
        "月格",
        "日格（原记日干）",
        "时格",
      ].entries())
        A.equal(has(name), official === "庚" + "乙戊辛庚"[i]);
      const tombs = rows.filter(
        x => x.scope === "本宫" && x.name === "三奇入墓"
      );
      A.equal(tombs.length, Number((sky + ground).includes("丙")));
      A.equal(has("三奇入墓", "地盘对照"), false);
      for (const [g, side] of [
        [sky[0], "天盘"],
        [sky[1], "天寄"],
        [ground[0], "地盘"],
        [ground[1], "地寄"],
      ])
        A.equal((tombs[0]?.why ?? "").includes(side + "丙"), g === "丙");
      A.equal(has("三奇入墓", "异文待核"), sky.includes("乙"));
      A.equal(
        has("悖格"),
        ground.includes("丙") ||
          (sky.includes("丙") && /[乙戊辛庚]/.test(ground))
      );
      A.ok(
        !rows.some(x => ["庚格", "背格（原字）", "伏干格"].includes(x.name))
      );
      const hits = patternConditions(synthetic, 6).map(x => x.name);
      A.equal(
        hits.includes("奇合"),
        ["乙庚", "丙辛", "丁壬"].includes(official)
      );
      A.equal(hits.includes("仪合"), official === "戊癸");
      count++;
    }
A.equal(count, 10368);
console.log("10368 组合，主寄干与值使同异宫、庚格合称、乙乾异文和主寄悖格通过");
