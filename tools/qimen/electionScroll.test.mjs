import A from "node:assert/strict";
import { electionCalendar } from "./election.mjs";
import { electionScroll, scrollTheme } from "./electionScroll.mjs";

for (const [time, target, colors, up, down, title, direction, ink, pair] of [
  [
    "2026-12-28T12:55",
    8,
    "金水",
    "北斗垂光临玉户",
    "青龙回首启金门",
    "奇门开泰-万象呈祥",
    "#a45228",
    "#ab7b00",
    ["#a45228", "#163f78", "#c22e22"],
  ],
  [
    "2026-05-04T06:55",
    7,
    "水木",
    "北斗垂光澄夜水",
    "和风过竹送清凉",
    "星河入梦-和风入怀",
    "#ab7b00",
    "#154b91",
    ["#154b91", "#14563e", "#a45228"],
  ],
  [
    "2026-02-13T14:55",
    7,
    "土金",
    "青山凝露滋新笋",
    "厚土含春育嘉禾",
    "山川毓秀-万物丰成",
    "#ab7b00",
    "#a45228",
    ["#a45228", "#926806", "#167354"],
  ],
]) {
  const row = electionCalendar(time, 1).rows[0],
    p = row.periods[0];
  const v = p.check[0] ?? p.reviewed[0];
  A.equal(v.n, target);
  A.throws(() => electionScroll(row, p, v, "old"), /重新选择版式/);
  for (const style of ["red", "fan"]) {
    const poster = electionScroll(row, p, v, style);
    A.ok(poster.includes(`data-format="${style}"`));
    A.ok(poster.includes(`data-theme="${colors}"`));
    A.ok(poster.includes(`data-target="${target}"`));
    A.equal(poster.match(/data-palace=/g).length, 9);
    A.equal(poster.match(/data-rim=/g).length, 8);
    A.throws(() => electionScroll(row, p, { ...v }, style), /已入选/);
  }
  const svg = electionScroll(row, p, v);
  A.ok(svg.includes(`data-theme="${colors}"`));
  A.ok(svg.includes(`data-target="${target}"`));
  A.equal(svg.match(/data-palace=/g).length, 9);
  A.equal(svg.match(/data-rim=/g).length, 8);
  const c = p.board.cells[target];
  A.equal(electionScroll(row, p, v), svg);
  A.ok(svg.includes(`data-scroll-title="${title}"`));
  A.ok(
    svg.includes(
      `aria-label="${title.replace("-", " · ")}　${c.direction}${c.door}门"`
    )
  );
  A.ok(svg.includes(`y="495" fill="${direction}"`));
  A.equal(svg.match(/stroke-linejoin="round"/g).length, 3);
  A.ok(
    svg.includes(
      `stroke="${ink}" stroke-width="2.952" stroke-linejoin="round">${c.door}门`
    )
  );
  A.ok(
    svg.includes(
      [c.sky[0], "加", c.ground[0]]
        .map((ch, i) => `<tspan fill="${pair[i]}">${ch}</tspan>`)
        .join("")
    )
  );
  const words = svg.replace(/<[^>]+>/g, "");
  for (const value of [
    up,
    down,
    p.start,
    p.endExclusive,
    ...title.split("-"),
    c.sky[0] + "加" + c.ground[0],
    ...(v.pattern ? [v.pattern] : []),
  ])
    A.ok(words.includes(value), value);
  A.doesNotMatch(words, /旺衰|击刑|入墓|空亡|门迫|奇門|萬象|阳遁|阴遁|青龍/);
  A.doesNotMatch(svg, /<image|href=|<script|undefined|NaN/);
  A.throws(() => electionScroll(row, p, { ...v }), /重新选择/);
  A.throws(() => electionScroll({ ...row, periods: [] }, p, v), /重新选择/);
  p.board.exclusions.push("反吟");
  A.throws(() => electionScroll(row, p, v), /重新选择/);
}
// 从实际入选时段复核地盘主干标记、值符禽星及其同宫。
for (const [start, day, time, n, occupied, mark] of [
  ["2026-07-01T00:00", 9, "00:55", 9, ["192 192"], "刑"],
  ["2026-05-01T00:00", 4, "10:55", 6, ["192 192"], "墓"],
  ["2026-06-01T00:00", 29, "04:55", 7, ["8 8"], "禽"],
  ["2026-09-01T00:00", 7, "12:55", 9, ["8 8", "192 192"], "刑"],
]) {
  const r = electionCalendar(start, day).rows[day - 1];
  const p = r.periods.find(x => x.start === time);
  const item = p.check.find(x => x.n === n);
  const target = electionScroll(r, p, item)
    .split(`data-palace="${n}">`)[1]
    .split("</g>")[0];
  A.ok(target.includes(`>${mark}</text>`));
  for (const xy of ["8 8", "192 8", "8 192", "192 192"])
    A.equal(target.includes("translate(" + xy + ")"), !occupied.includes(xy));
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
const titles = new Set();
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
      const { upper, lower, title } = scrollTheme({
        door,
        star,
        god,
        sky: "乙",
        ground: "丙",
      });
      A.equal(upper.length, 7);
      A.equal(lower.length, 7);
      A.match(title.join("-"), /^[一-龥]{4}-[一-龥]{4}$/u);
      titles.add(title.join(""));
      uppers.add(upper);
      lowers.add(lower);
    }
  A.equal(uppers.size, 8);
  A.equal(lowers.size, 7);
}
A.equal(titles.size, 168);
console.log(
  "三门实盘、168 组八字横批与星神题联、主干与寄干、非入选及过期结果拦截通过"
);
