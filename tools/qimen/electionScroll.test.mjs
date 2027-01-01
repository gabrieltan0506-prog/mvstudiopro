import A from "node:assert/strict";
import {
  chosenDirections,
  activities,
  departurePlan,
} from "./electionItems.mjs";
import { electionPatternIssue } from "./combinations.mjs";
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
    "2027-02-01T18:55",
    7,
    "水木",
    "远岫藏云留鹤宿",
    "大地无声纳百川",
    "云归远岫-大地安宁",
    "#ab7b00",
    "#154b91",
    ["#c22e22", "#14563e", "#c22e22"],
  ],
  [
    "2027-06-29T04:55",
    9,
    "土金",
    "天心布暖催春信",
    "紫气临庭发万枝",
    "天心布暖-紫气新生",
    "#c22e22",
    "#a45228",
    ["#a45228", "#926806", "#c22e22"],
  ],
]) {
  const row = electionCalendar(time, 1).rows[0],
    p = row.periods[0];
  const v = p.check[0] ?? p.reviewed[0];
  A.equal(v.n, target);
  const c = p.board.cells[target];
  for (const style of ["landscape", "red", "fan"]) {
    const output = electionScroll(row, p, v, style);
    const label = output.match(/aria-label="([^"]+)"/)[1];
    const words = output.replace(/<[^>]+>/g, "");
    A.ok(
      !label.includes("地盘" + c.earthGod) &&
        !words.includes("地盘" + c.earthGod)
    );
    for (const name of ["天盘" + c.god, v.pattern]) {
      A.ok(label.includes(name), style + " 图名缺少" + name);
      A.ok(words.includes(name), style + " 画面缺少" + name);
    }
    const changed = structuredClone(row);
    const next = changed.periods[0];
    next.board.cells[target].earthGod = c.god;
    A.throws(
      () => electionScroll(changed, next, next.check[0], style),
      /已入选/
    );
  }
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
  A.equal(electionScroll(row, p, v), svg);
  A.ok(svg.includes(`data-scroll-title="${title}"`));
  A.ok(
    svg.includes(
      `aria-label="${title.replace("-", " · ")}　${c.direction}${c.door}门，`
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
// 同局同方的工作、开店共享题联。读图时也要能分清用事。
const same = electionCalendar("2027-02-04T00:55", 1).rows[0];
for (const topic of ["work", "launch"]) {
  const [p] = same.periods;
  const [item] = chosenDirections(p, topic);
  for (const style of ["landscape", "red", "fan"]) {
    const image = electionScroll(same, p, item, style);
    const label = image.match(/aria-label="([^"]+)"/)[1].replace(/\s/g, "");
    A.match(label, /东北开门.*2027年2月4日.*00:55–02:55/);
    A.ok(label.includes(topic === "work" ? "宜安排下属工作" : "宜开店营业"));
    A.ok(!label.includes(topic === "work" ? "开店营业" : "安排下属工作"));
  }
}
// 离九地盘辛击刑时先拦四害，并独立复核原有的格局限制。
for (const [time, n, name, topic = "work"] of [
  ["2026-01-03T00:00", 9, "青龙折足", "business"],
  ["2026-02-22T00:00", 9, "青龙折足", "business"],
  ["2027-03-29T00:00", 9, "青龙折足", "business"],
  ["2027-04-18T00:00", 9, "青龙折足", "business"],
  ["2026-10-21T12:55", 7, "木入金乡"],
  ["2026-01-03T10:55", 7, "火入水乡"],
  ["2027-01-03T02:55", 7, "火入水乡"],
  ["2026-07-09T00:55", 9, "青龙逃走"],
  ["2026-02-22T10:55", 6, "青龙逃走"],
  ["2026-01-10T00:55", 8, "青龙逃走"],
  ["2026-03-22T20:55", 6, "白虎猖狂"],
  ["2026-05-23T00:00", 7, "螣蛇夭矫"],
  ["2026-09-04T18:55", 1, "飞宫格"],
]) {
  const cal = electionCalendar(time, 1);
  const row = cal.rows[0],
    period = row.periods[0],
    board = period.board;
  const item = board.cases.find(v => v.topic === topic && v.n === n && v.fit);
  const cell = board.cells[n];
  A.equal(item.pass, false);
  A.ok(electionPatternIssue(cell, board.pillars).includes(name));
  if (n === 9) {
    A.equal(cell.ground[0], "辛");
    A.deepEqual(cell.labels, ["辛击刑"]);
    A.equal(cell.pass, false);
    A.match(item.reason, /辛击刑/);
  } else if (time === "2027-01-03T02:55" || time === "2026-02-22T10:55") {
    A.equal(cell.earthGod, "腾蛇");
    A.equal(cell.pass, true);
    A.ok(item.reason.includes(name));
  } else if ([cell.god, cell.earthGod].includes("白虎")) {
    A.equal(cell.pass, false);
    A.match(item.reason, /临白虎/);
  } else {
    A.ok(cell.pass);
    A.ok(item.reason.includes(name));
  }
  A.ok(!cal.cycles[0].board.cases.some(v => v.pass && v.n === n));
  A.ok(!period.check.some(v => v.n === n));
  A.throws(() => electionScroll(row, period, undefined), /重新选择/);
  for (const channel of ["reviewed", "check"]) {
    const old = { ...item, pass: true };
    period[channel].push(old);
    A.ok(!chosenDirections(period, item.topic).includes(old));
    A.equal(activities(period, old), "");
    A.throws(() => electionScroll(row, period, old), /已入选/);
    period[channel].pop();
  }
}
const blocked = (sky, ground) =>
  electionPatternIssue({ sky, ground }, ["丙午", "戊戌", "乙酉", "辛巳"]);
A.match(blocked("丁", "癸"), /朱雀投江/);
A.match(blocked("丙", "庚"), /荧入太白/);
A.match(blocked("戊", "辛"), /青龙折足/);
A.equal(blocked("辛", "戊"), "");
A.match(blocked("戊", "丙辛"), /青龙折足/);
A.match(blocked("乙", "庚"), /飞干格/);
A.equal(blocked("癸", "庚"), "");
A.match(blocked("乙庚", "丙"), /太白入荧/);
A.match(blocked("庚", "乙丙"), /太白入荧/);
A.match(blocked("戊", "丙庚"), /飞宫格/);
// 正南生门日月并行只标修造慎用。
{
  const r = electionCalendar("2026-05-12T16:55", 1).rows[0],
    p = r.periods[0],
    item = chosenDirections(p, "work")[0];
  A.equal(item.pattern, "日月并行");
  A.match(electionScroll(r, p, item), /修造慎用/);
}
//旧正西休门地盘玄武，不可借天盘太阴取真诈。
for (const [time, n, reason] of [
  ["2027-01-17T04:55", 7, /朱雀.*火悖入刑/],
  ["2027-06-27T10:55", 7, /地盘临白虎/],
]) {
  const row = electionCalendar(time, 1).rows[0],
    p = row.periods[0];
  const old = p.board.cases.find(v => v.n === n && v.fit);
  A.ok(!old.pass);
  A.match(old.reason, reason);
  A.deepEqual(chosenDirections(p, old.topic), []);
  for (const style of ["landscape", "red", "fan"])
    A.throws(() => electionScroll(row, p, old, style), /已入选/);
}
// 原来用于验角纹的目标宫带地盘刑墓，不能再作为可导出的时方。
for (const [time, n, label] of [
  ["2026-07-04T14:55", 8, "丁入墓"],
  ["2027-01-13T12:55", 9, "辛击刑"],
]) {
  const row = electionCalendar(time, 1).rows[0],
    p = row.periods[0];
  A.deepEqual(p.board.cells[n].labels, [label]);
  A.equal(p.board.cells[n].pass, false);
  A.deepEqual(p.check, []);
  A.throws(() => electionScroll(row, p, undefined), /重新选择/);
}
// 实际入选时方可在其余宫显示地盘刑墓。角纹只标目标宫，仍应避让禽星。
for (const [time, n, other, mark] of [
  ["2027-08-15T18:55", 7, 6, "墓"],
  ["2027-01-17T12:55", 8, 2, "刑"],
  ["2027-06-29T04:55", 9, null, "禽"],
]) {
  const row = electionCalendar(time, 1).rows[0],
    p = row.periods[0];
  const item = p.check.find(v => v.n === n);
  const svg = electionScroll(row, p, item);
  const part = palace =>
    svg.split(`data-palace="${palace}">`)[1].split("</g>")[0];
  const target = part(n);
  if (other) {
    A.match(
      part(other),
      new RegExp(`<text x="170" y="188"[^>]*>${mark}</text>`)
    );
    A.doesNotMatch(target, />[刑墓]<\/text>/);
  } else A.ok(target.includes(">禽</text>"));
  for (const xy of ["8 8", "192 8", "8 192", "192 192"])
    A.equal(
      target.includes("translate(" + xy + ")"),
      other !== null || xy !== "8 8"
    );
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

for (const [n, direction, opposite, side] of [
  [7, "正西", "正东", "东侧"],
  [6, "西北", "东南", "东南侧"],
  [9, "正南", "正北", "北侧"],
  [1, "正北", "正南", "南侧"],
  [8, "东北", "西南", "西南侧"],
]) {
  for (const [start, ready] of [
    ["00:00", "前一日 23:30"],
    ["00:29", "前一日 23:59"],
    ["00:30", "00:00"],
    ["18:55", "18:25"],
  ]) {
    const v = departurePlan({ start }, { n, direction });
    A.equal(v.opposite, opposite);
    A.equal(v.ready, ready);
    A.ok(v.via.includes("目的地" + side));
    A.ok(v.short.includes(ready) && v.short.endsWith("往" + direction));
  }
}
const west = electionCalendar("2027-02-01T18:55", 1).rows[0],
  p = west.periods[0];
const [item] = chosenDirections(p, "work");
A.equal(item.n, 7);
for (const style of ["landscape", "fan", "red"]) {
  const svg = electionScroll(west, p, item, style);
  A.match(svg, /18:25 到目的地东侧，停约 30 分钟再往正西/);
  A.match(svg, /预约拜见领导/);
  A.doesNotMatch(svg, /本人|undefined|NaN/);
}

// 经营规划已退出实选。按格配版分别用真实入选的核资和开店验证。
for (const [time, topic, pattern, style] of [
  ["2027-01-17T12:55", "business", "青龙回首", "red"],
  ["2027-02-04T00:55", "launch", "重诈", "fan"],
]) {
  const row = electionCalendar(time, 1).rows[0];
  const p = row.periods[0];
  const [item] = chosenDirections(p, topic);
  A.equal(item.pattern, pattern);
  A.equal(
    electionScroll(row, p, item, "paired"),
    electionScroll(row, p, item, style)
  );
}

// 格名依据天、地盘主干，地盘八神核出的兼格只作小字。图名也须保留两层。
for (const [time, topic, headline, secondary] of [
  ["2027-02-01T18:55", "work", "星奇朱雀", "休诈"],
  ["2027-02-14T14:55", "work", "星随月转", "真诈"],
  ["2027-07-03T16:55", "work", "青龙转光", "三奇之灵（吉道清灵）"],
  ["2027-06-29T04:55", "business", "青龙耀明", ""],
  ["2027-01-17T12:55", "business", "青龙回首", ""],
]) {
  const row = electionCalendar(time, 1).rows[0];
  const period = row.periods[0];
  const [choice] = chosenDirections(period, topic);
  for (const style of ["landscape", "red", "fan"]) {
    const svg = electionScroll(row, period, choice, style);
    const label = svg.match(/aria-label="([^"]+)"/)[1];
    const section = svg.match(/<g data-pattern="true">([\s\S]+?)<\/g>/)[1];
    const parts = [
      ...section.matchAll(/font-size="(\d+)"[^>]*>(.*?)<\/text>/g),
    ];
    A.equal(parts.length, secondary ? 2 : 1);
    A.ok(parts[0][2].includes(headline));
    A.ok(label.includes([headline, secondary].filter(Boolean).join("，")));
    if (secondary) {
      A.equal(parts[1][2], secondary);
      A.ok(Number(parts[1][1]) < Number(parts[0][1]));
    }
    A.equal(choice.pattern, secondary || headline);
  }
}
