import A from "node:assert/strict";
import { electionMonth } from "./election.mjs";

for (const value of [
  undefined,
  null,
  202802,
  "",
  "2028-2",
  "2028-02-01",
  "2028-02 ",
  "2028-00",
  "2028-13",
  "1900-12",
  "2100-01",
])
  A.throws(() => electionMonth(value), /有效月份/);

for (const [month, days] of [
  ["1901-01", 31],
  ["2027-02", 28],
  ["2028-02", 29],
  ["2028-04", 30],
  ["2099-12", 31],
]) {
  const { time, cycles, rows } = electionMonth(month);
  const date = day => month + "-" + String(day).padStart(2, "0");
  A.equal(time, date(1) + "T00:00");
  A.equal(rows.length, days);
  A.deepEqual(
    cycles.map(c => [c.time, c.preview]),
    [1, 10, 19, 28].map(day => [date(day) + "T00:00", day !== 1])
  );
  rows.forEach(({ date: actual, cycle, dayInCycle, periods }, i) => {
    A.equal(actual, date(i + 1));
    A.equal(cycle, Math.floor(i / 9));
    A.equal(dayInCycle, (i % 9) + 1);
    A.equal(periods[0].start, "00:00");
    A.equal(periods.at(-1).endExclusive, "22:55");
    if (dayInCycle === 1) A.deepEqual(periods[0].board, cycles[cycle].board);
  });
  if (month === "2028-02") {
    // 立春在申时中间，分段换年月柱，日时柱不变。
    const parts = rows[3].periods.filter(p => p.hour === "壬申");
    A.deepEqual(
      parts.map(p => [p.start, p.endExclusive, p.term, ...p.board.pillars]),
      [
        ["14:55", "15:32", "大寒", "丁未", "癸丑", "己未", "壬申"],
        ["15:32", "16:55", "立春", "戊申", "甲寅", "己未", "壬申"],
      ]
    );
  }
}
console.log("自然月择吉通过：平闰月、大小月、日期上下限、九日轮与立春分段");

// 不因日月比和就把有争议的辛加戊列为适合同事沟通。
// 所选版式与人工审定是两件事，不能据此增加自动命中或逐盘审定。
const january = electionMonth("2027-01");
const periods = january.rows.flatMap(r => r.periods);
A.equal(periods.length, 374);
const dawn = january.rows[16].periods.find(p => p.start === "04:55");
const peer = dawn.board.cases.find(c => c.name === "与直属主管或同事沟通");
A.equal(peer.interaction, "比和");
A.equal(peer.fit, true);
A.equal(peer.pass, false);
A.match(peer.reason, /辛加戊.+待核/);
A.equal(dawn.board.cells[peer.n].pass, true);
A.ok(!dawn.check.includes(peer));
A.ok(periods.every(p => !p.reviewed.length));
for (const [day, start] of [
  [17, "12:55"],
  [28, "20:55"],
]) {
  const p = january.rows[day - 1].periods.find(p => p.start === start);
  A.ok(!p.check.some(v => v.name === "开店营业"));
}
console.log("一月374段，沟通争议暂缓，两个样张不作开业依据");
