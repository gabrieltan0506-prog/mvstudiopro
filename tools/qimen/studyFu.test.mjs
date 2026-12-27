import { peerHours, peerHourMatches } from "./peerHour.mjs";
import { outerStems } from "../../shared/bazi/yinHidden.ts";
import { chart } from "./chart.mjs";
import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { checkStudyYear } from "./studyYear.mjs";
// 《实战技术揭秘》纸382–384按盘头核问时，叙事和相对年份另列。
const ask = (time, changes = {}) =>
  consult(time, "study", {
    present: true,
    clientSex: "male",
    target: "son",
    targetPresent: false,
    subject: "数学",
    studyMode: "exam",
    ...changes,
  });
const t = "2006-05-14T14:08";
const r = ask(t);
A.deepEqual(
  [r.positions[0].stem, r.positions[0].n, r.data.studyFu],
  ["己", 7, 9]
);
A.equal(checkStudyYear(r.c, { lichunYear: 2002 }).n, r.data.studyFu);
A.deepEqual(
  r.data.studyYears
    .filter(x => x.offset === -4 || x.offset === -3)
    .map(x => [x.year, x.pillar, x.n]),
  [
    [2002, "壬午", 9],
    [2003, "癸未", 2],
  ]
);
for (const [c, ju, center, cells] of [
  [
    r.c,
    4,
    "己",
    "乙戊冲伤 戊癸辅杜 癸丙己英景 壬乙任生 丙己辛芮死 丁壬蓬休 庚丁心开 辛庚柱惊",
  ],
  // 同书纸393，问转学。纸本两图中格均留白，复排另查寄干。
  [
    ask("2007-04-27T14:16", { clientSex: "female", target: "daughter" }).c,
    7,
    "丙",
    "庚丁英惊 壬丙庚芮开 戊壬丙柱休 丁癸辅死 乙戊心生 癸己冲景 己辛任杜 辛乙蓬伤",
  ],
]) {
  A.deepEqual([c.dun, c.ju, c.center], ["阳", ju, center]);
  A.deepEqual(
    [4, 9, 2, 3, 7, 8, 1, 6].map(n => {
      const v = c.cells[n];
      return v.sky + v.ground + v.star + v.door;
    }),
    cells.split(" ")
  );
}
A.match(r.detail, /考生原宫兑七，天辅在离九宫，只作参考/);
A.match(ask(t, { clientSex: "female" }).detail, /同宫只看一次/);
for (const change of [
  { method: "zhirun" },
  { method: "chaibu" },
  { studyMode: "subject" },
])
  A.equal(ask(t, change).data.studyFu, undefined);
for (const changes of [
  { target: "self" },
  { target: "self", present: false, readerSex: "male" },
  {},
]) {
  const d = ask("2024-05-06T14:55", changes);
  A.equal(d.data.studyFu, 4);
  A.match(d.detail, /天辅所在宫见壬击刑/);
  A.doesNotMatch(d.detail, /天辅击刑|会录取|考上/);
  A.equal(d.data.timing, undefined);
}
console.log("升学天辅与原宫、指定流年分层及六亲、面遥、三法隔离通过");
// 《实战技术揭秘》纸389–391，问时、考期和回访分列。
const sample = "2007-02-08T11:14";
const face = ask(sample, { target: "self" });
A.equal(face.positions[0].n, 6);
A.equal(face.data.classTeacher.n, 9);
A.match(face.data.classTeacher.text, /年干丁.*离九宫火克乾六宫金.*辛击刑/);
A.doesNotMatch(face.data.classTeacher.text, /丁击刑|不喜欢|考上/);
for (const change of [
  {},
  { target: "self", present: false, readerSex: "male" },
  { target: "self", relation: "solo" },
  { target: "self", studyMode: "subject" },
  { target: "self", method: "zhirun" },
  { target: "self", method: "chaibu" },
]) {
  const { data } = ask(sample, change);
  A.equal(data.classTeacher, undefined);
  A.equal(data.schoolPeer, undefined);
}
const jia = ask("2024-05-06T14:55", { target: "self" });
A.equal(jia.data.classTeacher.n, jia.c.chief);
A.match(jia.data.classTeacher.text, /年干甲随值符/);
for (const [time, pattern] of [
  ["2027-01-01T14:00", /九天，有利于临场发挥/],
  ["2027-01-01T18:00", /值符，有利于临场发挥/],
  ["2027-01-01T16:00", /值符，宫内见庚击刑，不以吉论/],
  ["2027-01-06T06:00", /九天，宫内见空亡、乙入墓，不以吉论/],
  ["2027-01-08T00:00", /玄武，宫内见门迫、戊击刑.*思路中断/],
  ["2027-02-06T04:00", /九地，宫内见空亡、门迫、己击刑.*先查卡在/],
]) {
  const out = ask(time, { target: "self" });
  A.match(out.detail, pattern);
  if (!pattern.source.includes("有利"))
    A.doesNotMatch(out.detail, /有利于临场发挥/);
  A.doesNotMatch(out.detail, /必定|落榜|金榜题名/);
  A.equal(out.data.timing, undefined);
}
for (const opts of [
  {},
  { target: "self", present: false, readerSex: "male" },
]) {
  const out = ask("2027-01-08T00:00", opts);
  const pos = out.positions[0];
  A.equal(out.c.cells[pos.n].god, "值符");
  A.doesNotMatch(out.detail, /资金与信用/);
  A.match(out.detail, /考生原宫临值符，宫内见门迫、乙入墓、甲入墓/);
}
for (const opts of [
  { method: "chaibu" },
  { method: "zhirun" },
  { studyMode: "subject" },
])
  A.doesNotMatch(
    ask("2027-01-08T00:00", { target: "self", ...opts }).detail,
    /考生原宫临/
  );

// W09 ¶5256–5259 有日期无问时，按《实战技术揭秘》纸386核问时。月干只比较原宫，不替换师位。
const peerCase = ask("2006-04-20T10:11", { target: "self" });
const shown = peerCase.c;
A.deepEqual([shown.chief, shown.gate, shown.center], [8, 3, "丙"]);
A.deepEqual(
  [4, 9, 2, 3, 7, 8, 1, 6].map(n => {
    const v = shown.cells[n];
    return v.sky + v.ground + v.star + v.door;
  }),
  [
    "辛丁蓬开",
    "己庚任休",
    "癸壬丙冲生",
    "乙癸心惊",
    "丁戊辅伤",
    "戊己柱死",
    "壬丙辛芮景",
    "庚乙英杜",
  ]
);
A.equal(outerStems(shown).find(e => e.n === 7).text, "壬丙");
A.deepEqual(
  [
    peerCase.roles.client.stem,
    peerCase.roles.client.n,
    peerCase.data.schoolPeer.stem,
    peerCase.data.schoolPeer.n,
  ],
  ["己", 9, "壬", 1]
);
A.match(
  peerCase.data.schoolPeer.text,
  /问时月干壬.*坎一宫水克离九宫火.*竞争压力/
);
A.equal(peerCase.roles.reader.pillar, "月干");
A.equal(peerCase.roles.reader.n, 1);
A.equal(peerCase.data.schoolPeer.n, peerCase.data.classTeacher.n);
A.match(
  ask("2006-04-20T16:00", { target: "self" }).data.schoolPeer.text,
  /与考生同宫，只看一次/
);
const matrix = new Set();
for (const date of [
  "2026-01-01",
  "2027-02-19",
  "2027-04-15",
  "2027-07-23",
  "2027-11-10",
  "2028-06-13",
  "2029-03-08",
  "2030-10-20",
]) {
  for (let h = 0; h < 24; h += 2) {
    const t = date + "T" + String(h).padStart(2, "0") + ":00";
    const { c, data, positions } = ask(t, { target: "self" });
    const peer = data.schoolPeer;
    A.equal(peer.n, c.locate(c.pillars[1][0]));
    A.equal(peer.stem, c.pillars[1][0]);
    A.equal(peer.text.includes("同宫，只看一次"), peer.n === positions[0].n);
    A.doesNotMatch(peer.text, /会录取|高分|考上|机会大|强于|一定/);
    if (c.cells[peer.n].void) {
      A.match(peer.text, /空亡.*不以吉论/);
      matrix.add("空亡");
    }
    if (peer.stem === "甲") {
      A.equal(peer.n, c.chief);
      A.match(peer.text, /月干甲随值符/);
      matrix.add("甲");
    }
    if (positions[0].n !== positions[0].dest) matrix.add("转宫");
    A.equal(data.timing, undefined);
  }
}
A.deepEqual(matrix, new Set(["甲", "空亡", "转宫"]));
console.log("同校竞争者日月原宫96盘，角色重叠、甲月隐遁与师位隔离通过");

const hours = peerHours();
A.equal(hours.length, 13);
A.deepEqual(
  hours.filter(h => h.match).map(h => [h.start, h.end, ...h.c.pillars]),
  [["08:55", "10:55", "丙戌", "壬辰", "己卯", "己巳"]]
);
A.equal(hours[0].start, "00:00");
A.equal(hours.at(-1).end, "24:00");
A.equal(hours.at(-1).c.pillars[2], "庚辰");
for (const [i, h] of hours.entries()) {
  if (i) A.equal(h.start, hours[i - 1].end);
  const last = new Date(Date.parse("2006-04-20T" + h.end + ":00Z") - 1000)
    .toISOString()
    .slice(0, 19);
  const end = chart(last);
  A.deepEqual(end.pillars, h.c.pillars);
  A.equal(peerHourMatches(end), h.match);
}
const peer = peerCase.c;
A.ok(peerHourMatches(peer));
A.ok(peer.cells[9].pressure);
A.ok(peer.patterns.includes("门反吟"));
for (const change of [
  { star: "辅" },
  { god: "值符" },
  { sky: "壬己" },
  { ground: "乙庚" },
]) {
  A.equal(
    peerHourMatches({
      ...peer,
      cells: { ...peer.cells, 9: { ...peer.cells[9], ...change } },
    }),
    false
  );
}
for (const change of [
  { purpose: "birth" },
  { manual: true },
  { method: "chaibu" },
  { method: "zhirun" },
  { time: "2006-04-21T10:00" },
  { cells: { ...peer.cells, 1: { ...peer.cells[1], shiftedOuter: "壬" } } },
])
  A.equal(peerHourMatches({ ...peer, ...change }), false);
console.log("W09 同校例核13段首末秒，巳时六项相合，休门迫和门反吟仍在");
