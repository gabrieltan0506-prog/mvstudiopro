import A from "node:assert/strict";
import { electionCalendar } from "./election.mjs";
import { electionScroll, scrollTheme } from "./electionScroll.mjs";

for (const [time, target, colors, up, down] of [
  ["2026-12-28T12:55", 8, "金水", "北斗垂光临玉户", "青龙回首启金门"],
  ["2026-04-09T08:55", 2, "水木", "玉柱涵云凝静气", "长天映水洗尘心"],
  ["2026-02-13T14:55", 7, "土金", "青山凝露滋新笋", "厚土含春育嘉禾"],
]) {
  const row = electionCalendar(time, 1).rows[0],
    p = row.periods[0];
  const v = p.check[0] ?? p.reviewed[0];
  A.equal(v.n, target);
  const svg = electionScroll(row, p, v);
  A.ok(svg.includes(`data-theme="${colors}"`));
  A.ok(svg.includes(`data-target="${target}"`));
  A.equal(svg.match(/data-palace=/g).length, 9);
  A.equal(svg.match(/data-rim=/g).length, 8);
  const words = svg.replace(/<[^>]+>/g, "");
  for (const value of [
    up,
    down,
    p.start,
    p.endExclusive,
    "奇门开泰",
    "万象呈祥",
  ])
    A.ok(words.includes(value), value);
  A.doesNotMatch(words, /旺衰|击刑|入墓|空亡|门迫|奇門|萬象|阳遁|阴遁|青龍/);
  A.doesNotMatch(svg, /<image|href=|<script|undefined|NaN/);
  A.throws(() => electionScroll(row, p, { ...v }), /重新选择/);
  A.throws(() => electionScroll({ ...row, periods: [] }, p, v), /重新选择/);
  p.board.exclusions.push("反吟");
  A.throws(() => electionScroll(row, p, v), /重新选择/);
}
const sample = { door: "开", star: "蓬", god: "玄武", sky: "戊", ground: "丙" };
for (const [sky, ground, dragon] of [
  ["戊", "丙", true],
  ["丙", "戊", false],
  ["乙戊", "丙", false],
  ["戊", "庚丙", false],
]) {
  const theme = scrollTheme({ ...sample, sky, ground });
  A.equal(theme.dragon, dragon);
  A.equal(theme.lower.includes("青龙回首"), dragon);
}
for (const door of "伤杜景死惊")
  A.throws(() => scrollTheme({ ...sample, door }), /三吉门/);
A.throws(() => scrollTheme({ ...sample, god: "腾蛇" }), /星神/);
for (const door of "开休生") {
  const uppers = new Set(),
    lowers = new Set();
  for (const star of "蓬任冲辅英芮柱心")
    for (const god of [
      "值符",
      "九天",
      "九地",
      "六合",
      "白虎",
      "玄武",
      "太阴",
    ]) {
      const { upper, lower } = scrollTheme({
        door,
        star,
        god,
        sky: "乙",
        ground: "丙",
      });
      A.equal(upper.length, 7);
      A.equal(lower.length, 7);
      uppers.add(upper);
      lowers.add(lower);
    }
  A.equal(uppers.size, 8);
  A.equal(lowers.size, 7);
}
console.log("三门实盘、168 组星神题联、主干与寄干、非入选及过期结果拦截通过");
