import A from "node:assert/strict";
import { manualChart, ring } from "./chart.mjs";
import { outerStems } from "../../shared/bazi/yinHidden.ts";
import { bidCase } from "./bidCases.mjs";
import { bidNoticeMatch, checkBidReceipt } from "./bidNotice.mjs";
import { consult, route } from "./read.mjs";

const ask = (time, options = {}) =>
  consult(time, "sport", { present: false, ...options });
const [text, auto, paper] = bidCase(3).comparison;
const fields = [
  "sky",
  "ground",
  "door",
  "star",
  "god",
  "horse",
  "void",
  "pressure",
];
const outerBoard = c => ring.map(n => fields.map(k => c.cells[n][k]));
const rim = c => outerStems(c).map(x => x.text);
const source = bidNoticeMatch(ask(auto.board.time));
A.deepEqual(
  [source.matter, source.dest, source.clash, source.candidate],
  [3, 8, false, null]
);
A.equal(paper.board.center, "");
A.equal(text.board.center, "己");
A.equal(auto.board.ju, 6);

// 与纸本同盘。按遥测换角色后远转至对手，不能照搬书中的“今天”。
for (const date of ["2026-02-27", "2030-04-07"]) {
  const result = ask(date + "T09:08");
  const c = result.c;
  A.deepEqual(outerBoard(c), outerBoard(paper.board));
  A.deepEqual(outerBoard(c), outerBoard(text.board));
  A.equal(c.center, "丙");
  A.deepEqual(rim(c), rim(paper.board));
  A.notDeepEqual(rim(c), rim(text.board));
  const v = bidNoticeMatch(result);
  A.deepEqual(
    [v.self, v.rival, v.clash, v.dest, v.contact, v.candidate],
    [7, 6, true, 6, "对手", null]
  );
}

const examples = [
  "1916-06-04",
  "1933-01-06",
  "1998-01-25",
  "2008-02-02",
  "2011-05-17",
  "2013-01-06",
  "2022-03-20",
];
for (const date of examples) {
  for (const clock of ["08:55", "09:08", "10:54"]) {
    const result = ask(date + "T" + clock);
    const { roles, data, c } = result;
    A.deepEqual(
      [roles.client.stem, roles.client.n, roles.reader.stem, roles.reader.n],
      ["癸", 6, "壬", 1]
    );
    A.deepEqual([c.ju, c.chief, c.cells[6].door], [2, 1, "休"]);
    A.equal(data.contest, undefined);
    A.equal(data.timing, undefined);
    const v = bidNoticeMatch(result);
    A.deepEqual(
      [v.self, v.rival, v.matter, v.branch, v.clash, v.move, v.dest, v.contact],
      [6, 1, 8, 2, true, "远空", 6, "我方"]
    );
    A.deepEqual(v.candidate, {
      after: date + " " + clock,
      endExclusive: date + " 22:55",
    });
  }
  for (const clock of ["08:54", "10:55"])
    A.equal(bidNoticeMatch(ask(date + "T" + clock)).candidate, null);
}
// 戊申乙卯的旬空也到艮。按真实取用和远空，不把书例乙巳时、阳七局或伤门当条件。
for (const [date, ju, rival, client] of [
  ["2039-05-26", 3, 7, "己"],
  ["2000-04-20", 1, 2, "庚"],
  ["1985-03-10", 8, 9, "己"],
]) {
  const time = date + "T05:08";
  const result = ask(time);
  const face = ask(time, { present: true });
  A.deepEqual(result.c.pillars.slice(2), ["戊申", "乙卯"]);
  A.deepEqual(
    [result.c.ju, result.roles.client.stem, face.roles.client.stem],
    [ju, client, "戊"]
  );
  const v = bidNoticeMatch(result);
  A.deepEqual(
    [v.self, v.rival, v.matter, v.clash, v.dest],
    [6, rival, 8, true, 6]
  );
  A.deepEqual(v.candidate, {
    after: date + " 05:08",
    endExclusive: date + " 22:55",
  });
  A.equal(route(face.c, 8, true).dest, 3);
  A.equal(bidNoticeMatch(face), null);
}
const same = bidNoticeMatch(ask("2027-04-23T09:08"));
A.deepEqual(
  [same.self, same.rival, same.contact, same.candidate],
  [6, 6, "双方", null]
);
A.equal(bidNoticeMatch(ask("2026-01-08T09:08")).candidate, null);

const time = "2022-03-20T09:08";
for (const opts of [
  { present: true },
  { relation: "solo" },
  { relation: "senior" },
  { relation: "junior" },
  { relation: "peer" },
  { target: "spouse" },
  { method: "chaibu" },
  { method: "zhirun" },
]) {
  const r = ask(time, opts);
  A.equal(r.data.bidNotice, undefined);
  A.equal(bidNoticeMatch(r), null);
}
const result = ask(time);
for (const c of [
  manualChart(time, 2),
  { ...result.c, purpose: "birth" },
  paper.board,
  text.board,
])
  A.equal(bidNoticeMatch({ ...result, c }), null);
A.throws(
  () => bidNoticeMatch({ ...result, roles: ask("2026-02-27T09:08").roles }),
  /来问者与遥测/
);
// 同干同宫也不能借另一问的本人或所问人重算获讯时段。
A.ok(bidNoticeMatch({ ...result }).candidate);
for (const other of [
  ask(time),
  ask("2008-02-02T09:08"),
  ask("2022-03-20T10:54"),
  ask(time + ":01"),
]) {
  A.throws(() => bidNoticeMatch({ ...result, c: other.c }), /来问者与遥测/);
  A.equal(
    bidNoticeMatch(other).candidate.after,
    other.c.time.replace("T", " ")
  );
  for (const key of ["client", "focus"]) {
    const roles = { ...result.roles, [key]: other.roles[key] };
    A.throws(() => bidNoticeMatch({ ...result, roles }), /来问者与遥测/);
  }
}
// 只核已发生的获讯。未知秒数不擅取整分；明确的零秒可与问时比较。
const secondAsk = ask("2022-03-20T09:08:01");
const receipt = (stamp, now) =>
  checkBidReceipt(secondAsk, "2022-03-20T" + stamp, now);
A.match(receipt("09:07"), /早于提问/);
A.match(receipt("09:08"), /无法确认先后/);
A.match(receipt("09:08:00"), /早于提问/);
A.match(receipt("09:08:01"), /同秒/);
A.match(receipt("09:08:02"), /候选内/);
A.match(receipt("09:09"), /候选内/);
A.match(receipt("22:54:59"), /候选内/);
A.match(receipt("22:55:00"), /候选之外/);
A.match(receipt("23:59"), /候选之外/);
A.match(checkBidReceipt(secondAsk, "2022-03-21T00:00"), /候选之外/);
A.match(
  checkBidReceipt(ask("1998-01-25T09:08"), "1998-02-01T00:00"),
  /候选之外/
);
const now = Date.parse("2022-03-20T09:08:02+08:00");
A.match(receipt("09:08", now - 2000), /早于提问/);
// 分钟内只核已经过的整秒，不把问时当作问后。
A.match(receipt("09:08", now - 1000), /最迟与提问同秒.*不计入问后/);
A.match(receipt("09:08", now - 1), /最迟与提问同秒/);
A.match(receipt("09:08", now), /无法确认先后/);
A.match(
  checkBidReceipt(ask(time), time, now - 1001),
  /只剩提问这一秒.*不计入问后/
);
A.match(checkBidReceipt(ask(time), time, now - 1000), /无法确认先后/);
A.match(checkBidReceipt(ask(time + ":58"), time), /无法确认先后/);
A.throws(() => receipt("09:08", now - 2001), /尚未到/);
A.throws(() => receipt("09:08:02", now - 1), /尚未到/);
A.match(receipt("09:08:02", now), /候选内/);
for (const stamp of ["", "09:", "09:08:0", "09:08:60", "24:00"])
  A.throws(() => receipt(stamp), /时间/);
for (const wrong of [
  ask(time, { present: true }),
  ask(time, { target: "spouse" }),
  ask("2022-03-20T10:55"),
])
  A.throws(() => checkBidReceipt(wrong, "2022-03-20T10:30"), /获讯候选/);
A.throws(
  () =>
    checkBidReceipt({ ...secondAsk, roles: result.roles }, "2022-03-20T10:30"),
  /遥测问标原盘/
);

// 同一分钟内两次来电同盘，30秒获讯只在第一问之后。
{
  const late = ask(time + ":59");
  const message = time + ":30";
  A.match(checkBidReceipt(secondAsk, message), /候选内/);
  A.match(checkBidReceipt(late, message), /早于提问/);
  A.match(checkBidReceipt(late, time), /最迟与提问同秒.*不计入问后/);
  for (const mixed of [
    { ...late, c: { ...late.c, time: secondAsk.c.time } },
    { ...late, c: secondAsk.c, roles: secondAsk.roles },
    { ...secondAsk, data: { ...secondAsk.data } },
  ]) {
    A.throws(() => bidNoticeMatch(mixed), /遥测问标原盘/);
    A.throws(() => checkBidReceipt(mixed, message), /遥测问标原盘/);
  }
  const swapped = ask(time + ":59");
  swapped.roles.focus.pillar = "日干";
  A.throws(() => checkBidReceipt(swapped, message), /遥测问标原盘/);
  late.c.time = secondAsk.c.time;
  A.throws(() => checkBidReceipt(late, message), /遥测问标原盘/);
}

// 男预测师接电话，来问者与其姐妹都取月癸在乾。只有原问本人可核获讯。
{
  const t = time + ":39",
    message = time + ":40";
  const phone = target =>
    ask(t, { target, readerSex: "male", targetPresent: false });
  const sister = phone("sister");
  A.equal(bidNoticeMatch(sister), null);
  for (const r of [sister, phone("self")]) {
    A.deepEqual([r.roles.focus.stem, r.roles.focus.n], ["癸", 6]);
  }
  const original = phone("self");
  A.match(checkBidReceipt(original, message), /候选内/);
  for (const alter of [
    r => (r.roles.focus.label = sister.roles.focus.label),
    r => (r.positions = sister.positions),
    r => (r.roles.mode = "面测"),
    r => (r.roles.reader = ask(t, { present: true }).roles.reader),
    r => (r.method = "chaibu"),
    r => (r.positions = []),
  ]) {
    const r = phone("self");
    alter(r);
    A.throws(() => bidNoticeMatch(r), /遥测问标原盘/);
    A.throws(() => checkBidReceipt(r, message), /遥测问标原盘/);
  }
}

result.c.cells[8].void = false;
A.throws(() => bidNoticeMatch(result), /盘面与原问时间不符/);
console.log(
  "竞标本人遥测7盘21段、另3盘近远空、临界14组、同盘异角、两方同宫、三法和代问隔离通过"
);
