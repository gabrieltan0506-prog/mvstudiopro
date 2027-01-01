import A from "node:assert/strict";
import { chart } from "./chart.mjs";
import { read, topics, subjects } from "./read.mjs";
const example = "2006-05-23T19:45",
  c = chart(example);
for (const [date, dun, ju, head, star, door] of [
  [example, "阳", 7, "壬", "芮", "死"],
  ["2005-03-10T12:28", "阳", 2, "癸", "柱", "惊"],
  ["2005-06-15T10:35", "阳", 3, "己", "辅", "杜"],
  ["2002-02-16T08:00", "阳", 9],
  ["2005-12-03T08:00", "阴", 2],
]) {
  const a = chart(date);
  A.deepEqual([a.dun, a.ju], [dun, ju]);
  if (head)
    A.deepEqual(
      [a.head, a.cells[a.chief].star, a.cells[a.gate].door],
      [head, star, door]
    );
}
const ring = [1, 8, 3, 4, 9, 2, 7, 6];
for (const [k, v] of Object.entries({
  ground: "辛 己 癸 丁 庚 壬丙 戊 乙",
  sky: "己 癸 丁 庚 壬丙 戊 乙 辛",
  star: "任 冲 辅 英 芮 柱 心 蓬",
  door: "景 死 惊 开 休 生 伤 杜",
  god: "白虎 玄武 九地 九天 值符 腾蛇 太阴 六合",
}))
  A.equal(ring.map(n => c.cells[n][k]).join(" "), v);
for (const [k, v] of Object.entries({
  pressure: [3, 4, 9],
  void: [8, 3],
  horse: [2],
}))
  A.deepEqual(
    ring.filter(n => c.cells[n][k]),
    v
  );
A(!c.marks(8, "癸").includes("击刑"));
A(c.marks(2, "乙").includes("入墓"));
A(!c.marks(6, "乙").includes("入墓"));
A.equal(read(example, "love").positions[1].stem, "丁");
A.equal(read(example, "love", true).positions[1].stem, "戊");
A.equal(read(example, "rank", true).positions.length, 2);
A.equal(read(example, "rank").positions.length, 4);
for (const subj in subjects)
  A.equal(
    read(example, "study", false, subj).positions[1].stem,
    subjects[subj]
  );
for (const t of ["2026-02-29T08:00", "2026-01-01T24:00", ""])
  A.throws(() => chart(t));
let patterns = new Set(),
  seen = new Set();
for (let i = 0; i < 720; i++) {
  const t = new Date(Date.UTC(2026, 0, 1, 0, i * 731))
    .toISOString()
    .slice(0, 16);
  const out = read(t, Object.keys(topics)[i % 7], !!(i % 2)),
    a = out.c;
  A(!JSON.stringify(out).includes("undefined"));
  const rows = Object.values(a.cells);
  for (const k of ["star", "door", "god"])
    A.equal(new Set(rows.map(x => x[k])).size, 8);
  for (const k of ["ground", "sky"])
    A.deepEqual(
      rows.flatMap(x => Array.from(x[k])).sort(),
      Array.from("乙丙丁戊己庚辛壬癸").sort()
    );
  A.equal(a.cells[a.chief].god, "值符");
  A(
    a.cells[a.chief].ground.includes(
      a.pillars[3][0] === "甲" ? a.head : a.pillars[3][0]
    )
  );
  A.equal(a.locate(a.head), a.chief);
  a.patterns.forEach(x => patterns.add(x));
  seen.add(a.dun + a.ju);
}
A.equal(seen.size, 18);
A.equal(patterns.size, 4);
console.log(
  "通过：5 道定局、阳七逐宫、两种问法、" +
    Object.keys(subjects).length +
    " 个单干学科、日期校验、720 盘结构（18 局、4 类星门格局）"
);
import { consult, route } from "./read.mjs";
// W09 2029–2037、2069–2077，逐对按原书顺序列出。
for (const [a, b, d] of [
  [1, 2, 7],
  [3, 9, 8],
  [9, 6, 3],
  [7, 1, 4],
  [6, 8, 9],
  [8, 3, 6],
  [4, 7, 2],
  [2, 4, 1],
]) {
  const fixture = { cells: { [a]: { void: true } }, patterns: [] };
  A.equal(route(fixture, a, true).dest, b);
  A.equal(route(fixture, a, false).dest, d);
}
for (const k of Object.keys(topics)) {
  const front = consult(example, k, { present: true }),
    away = consult(example, k, { present: false });
  A.deepEqual(front.c.cells, away.c.cells);
  A.deepEqual(front.roles.client, away.roles.reader);
  A.deepEqual(front.roles.reader, away.roles.client);
  for (const out of [front, away]) {
    const { client, reader, present } = out.roles;
    A.equal(client.pillar, present ? "日干" : "月干");
    A.equal(reader.pillar, present ? "月干" : "日干");
    A.equal(client.stem, present ? "壬" : "癸");
    A.equal(reader.stem, present ? "癸" : "壬");
    A.equal(client.n, present ? 9 : 8);
    A.equal(reader.n, present ? 8 : 9);
    A.equal(out.positions[0].dest, present ? 9 : 6);
    A.equal(out.positions[0].stem, client.stem);
    A.equal(out.positions[0].method, present ? "留在原宫" : "远空");
    A.equal(out.positions.filter(p => p.role.includes("预测师")).length, 0);
    A.deepEqual(read(example, k, !present).positions, out.positions);
  }
}
const couple = partnerPresent =>
  consult(example, "love", { present: true, partnerPresent }).positions;
A.deepEqual(couple(true)[0], couple(false)[0]);
A.equal(couple(true)[1].dest, 9);
A.equal(couple(false)[1].dest, 8);
A.equal(couple(false)[1].cell.void, true);
A.equal(
  consult(example, "love", { present: false, partnerPresent: true })
    .positions[1].stem,
  "戊"
);
const same = "2026-01-04T02:24";
for (const present of [true, false]) {
  const {
    positions: [me],
    roles: { reader, client },
  } = consult(same, "job", { present });
  A.equal(reader.stem, client.stem);
  A.notEqual(reader.pillar, client.pillar);
  A.equal(me.n, 3);
  A.equal(me.dest, present ? 9 : 8);
}
const repeated = consult("2026-01-02T11:39", "job", { present: true })
  .positions[0];
A(!repeated.base.void);
A.equal(repeated.method, "伏吟近转");
for (const args of [
  {},
  { present: "false" },
  { present: false, partnerPresent: 1 },
])
  A.throws(() => consult(example, "love", args));
console.log(
  "通过：八宫近远空、七题角色互换、伴侣独立、同干同宫、伏吟与空亡区分、旧调用兼容"
);

// 板书同日异时另外取申时。第二例的公历日期据板书四柱、农历月日复原。
for (const [time, pillars, dun, ju, head, star, door] of [
  ["2006-06-27T16:40", "丙戌甲午丁亥戊申", "阴", 1, "壬", "心", "开"],
  ["2006-07-05T16:00", "丙戌甲午乙未甲申", "阴", 9, "庚", "柱", "惊"],
]) {
  const p = chart(time);
  A.deepEqual(
    [
      p.pillars.join(""),
      p.dun,
      p.ju,
      p.head,
      p.cells[p.chief].star,
      p.cells[p.gate].door,
    ],
    [pillars, dun, ju, head, star, door]
  );
}
