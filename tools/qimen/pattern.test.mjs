import A from "node:assert/strict";
import { chart, ring, manualChart } from "./chart.mjs";
import {
  findNames,
  locatePattern,
  palaceNames,
  palacePairs,
  stockPatternRows,
} from "./patternView.mjs";
import { patternConditions } from "./patternConditions.mjs";
import { additional, names } from "./patternBook.mjs";
import { electionEvidence } from "./election.mjs";

A.equal(findNames("").length, 130);
A.equal(findNames("", "extra").length, 49);
A.equal(findNames("", "pairs").length, 81);
A.equal(findNames("青龍回首")[0].pair, "戊丙");
A.equal(findNames("辛＋戊")[0].items[0][0], "困龙被伤");
A.equal(findNames("戊加辛")[0].items[0][0], "青龙折足");
A.deepEqual(
  findNames("庚丁")[0].items.map(v => v[0]),
  ["亭亭之格", "破格"]
);
A.equal(findNames("人遁", "extra").length, 1);
A.ok(findNames("刑格", "pairs").length > 1);
A.equal(findNames("虚构格名").length, 0);
// 讲义注语只反查原干对，不与奇格下的贼格混查。
for (const [pair, words, time, n] of [
  ["丙庚", ["贼必去", "賊必去"], "2036-02-01T12:00", 2],
  ["庚丙", ["贼必来", "賊必來"], "2036-02-03T20:00", 4],
]) {
  const c = chart(time);
  for (const word of words) {
    A.deepEqual(
      findNames(word).map(r => r.pair),
      [pair]
    );
    A.deepEqual(findNames(word, "pairs"), findNames(pair));
    A.deepEqual(findNames(word, "extra"), []);
    A.deepEqual(
      locatePattern(c, findNames(word)[0]).marks.map(([p]) => p),
      [n]
    );
  }
}
const stems = "乙丙丁戊己庚辛壬癸";
for (const sky of stems)
  for (const ground of stems) {
    const pair = sky + ground;
    A.ok(names[pair].every(([name, ref]) => name && ref));
    A.ok(findNames(sky + " 加 " + ground).some(v => v.pair === pair));
  }
const real = chart("2026-01-01T00:00");
A.deepEqual(
  palacePairs(real, 2).map(v => [v.pair, v.label]),
  [
    ["丙丙", "天盘 · 地盘"],
    ["丙己", "天盘 · 地寄"],
    ["己丙", "天寄 · 地盘"],
    ["己己", "天寄 · 地寄"],
  ]
);
A.deepEqual(palacePairs(real, 5), []);
for (const m of ["chaibu", "zhirun"]) {
  const c = chart(real.time, m);
  A.deepEqual(palacePairs(c, 2), []);
  A.deepEqual(patternConditions(c, 2), []);
}
A.deepEqual(patternConditions(manualChart(real.time, 3), 2), []);
const pairs = new Set(),
  hits = new Set();
for (let i = 0; i < 360; i++) {
  const c = chart(
    new Date(Date.UTC(2026, 0, 1, 2 * i)).toISOString().slice(0, 16)
  );
  for (const n of ring) {
    for (const v of palacePairs(c, n)) {
      A.ok(v.items.length);
      pairs.add(v.pair);
    }
    for (const { name, ref } of patternConditions(c, n)) {
      A.ok(ref && name);
      if (additional.some(v => v[0] === name)) hits.add(name);
    }
  }
}
A.equal(pairs.size, 81);
A.equal(hits.size, 25);
for (const [t, n, expected] of [
  ["2026-01-01T18:00", 1, /天遁/],
  ["2026-01-02T14:00", 1, /墓迫/],
  ["2026-01-02T22:00", 1, /云遁.*青龙逃走/],
  ["2026-01-04T12:00", 7, /虎遁/],
  ["2026-01-05T08:00", 9, /人遁/],
  ["2026-01-14T06:00", 3, /地遁/],
]) {
  const c = chart(t),
    before = electionEvidence(c);
  A.match(
    patternConditions(c, n)
      .map(v => v.name)
      .join(" "),
    expected
  );
  A.deepEqual(electionEvidence(c), before);
  A.equal(
    before.cases.some(v => v.pass && v.n === n),
    false
  );
}
console.log(
  "360 盘 2880 宫查齐 81 干对，49 项附格及状态可查，25 项同宫条件，异名、墓迫和择吉隔离通过"
);

// 同一问事盘双向干对落宫不同，主寄和异文不能混作同一类命中。
const reverse = chart("2033-01-02T16:22");
const mixed = chart("2033-01-12T02:22");
const full = chart("2033-01-07T04:22");
function locate(c, word, scope = "extra") {
  const rows = findNames(word, scope);
  A.equal(rows.length, 1, word);
  return locatePattern(c, rows[0]);
}
for (const [c, word, n, label] of [
  [reverse, "青龍回首", 4, "天盘 · 地盘"],
  [reverse, "丙戊", 6, "天盘 · 地盘"],
  [reverse, "庚乙", 2, "天盘 · 地寄"],
  [mixed, "辛戊", 9, "天盘 · 地盘"],
  [mixed, "庚丁", 6, "天盘 · 地盘"],
  [mixed, "癸丁", 6, "天寄 · 地盘"],
]) {
  A.deepEqual(locate(c, word, "pairs").marks, [[n, label, 5]]);
}
// 核对原宫，天地主寄同查，同干不重复，不借别宫的四害。
for (const [c, n, reasons] of [
  [real, 2, ["空亡", "己击刑", "甲入墓"]],
  [reverse, 1, ["空亡"]],
  [reverse, 4, ["门迫"]],
  [reverse, 6, ["丙入墓"]],
  [chart("2026-03-15T17:30"), 2, ["己击刑"]],
  [reverse, 2, ["乙入墓"]],
  [chart("2028-01-01T14:00"), 9, ["辛击刑"]],
  [chart("2028-01-02T12:00"), 9, ["辛击刑"]],
  [chart("2028-01-01T06:00"), 9, []],
  [reverse, 7, []],
]) {
  const html = palaceNames(c, n, s => s, "问事原盘");
  const title = html.split("</summary>")[0];
  A.equal((html.match(/不以吉论/g) ?? []).length, reasons.length ? 1 : 0);
  for (const reason of reasons) A.equal(title.split(reason).length, 2);
  for (const pair of palacePairs(c, n))
    A.ok(html.includes('data-pair="' + pair.pair + '"'));
}
A.deepEqual(locate(reverse, "伏干格").marks, [[2, "日格", 5]]);
// W27 股票段合列刑格、悖格，不能据这组六式改写常规悖格。
const stockOnly = chart("2030-01-05T16:00"),
  commonOnly = chart("2030-01-01T06:00"),
  both = chart("2030-01-01T16:00");
A.deepEqual(locate(commonOnly, "悖格").marks, [[9, "本宫", 5]]);
A.equal(stockPatternRows(commonOnly).filter(s => s.endsWith("未见")).length, 6);
A.deepEqual(locate(stockOnly, "悖格").marks, []);
A.deepEqual(locate(stockOnly, "背格").marks, []);
A.deepEqual(locate(both, "悖格").marks, [[2, "本宫", 5]]);
A.deepEqual(locate(both, "刑格悖格"), locate(both, "悖格"));
A.deepEqual(locate(both, "W27 ¶1956"), locate(both, "悖格"));
// 书号限定同卷的并列段及区间，不把第 195 段当成第 1956 段。
for (const [query, name] of [
  ["背格", "悖格"],
  ["背格（原字）", "悖格"],
  ["背格(原字)", "悖格"],
  ["貝格", "悖格"],
  ["贝格", "悖格"],
  ["刑格背格", "悖格"],
  ["W27 第 1267 段", "悖格"],
  ["W27 第1264至1268段", "背格"],
  ["W27 ¶1263–1264", "背格"],
  ["W27 ¶1955-1956", "悖格"],
  ["W21 第 27—30 段", "暗干伏吟"],
  ["ｗ２７ ¶１９５２", "背格"],
  ["W09 ¶1267", "空亡"],
  ["W27 第1956段", "悖格"],
  ["W15 ¶1956", "欢仪"],
  ["W26 第387段", "暗干伏吟"],
  ["W21 ¶29", "暗干伏吟"],
  ["W27 ¶1805", "庚格"],
  ["W27 ¶1035", "丙庚"],
  ["W22 ¶1110", "三诈"],
])
  A.deepEqual(findNames(query), findNames(name), query);
for (const query of [
  "W27 ¶195",
  "W27 ¶1263",
  "W27 ¶1269",
  "W21 ¶3052",
  "W27 ¶1264–126",
  "W27 ¶1264–",
  "W27 ¶1267、",
  "W27 ¶1267、1956–1952",
  "W27 ¶1267、W26 ¶387",
  "W27 ¶1269–1271、1953–1955",
])
  A.deepEqual(findNames(query), [], query);
// 整条复制的原注可能含其他卷号或书名，仍能反查原条目。
for (const row of findNames("")) {
  for (const [, source] of row.items) {
    A.ok(
      findNames(source).some(hit =>
        hit.items.some(([, ref]) => ref === source)
      ),
      source
    );
  }
}
// 同卷并查格名去重，校正出处与股票六式分列。
for (const query of [
  "W27 第1267、1952、1956段",
  "W27 第1267段、1952段、第1956段",
  "W27 ¶1267、¶1952、¶1956",
  "W27 ¶1264–1268、1952、1956",
  "ｗ２７ ¶１９５６， １２６７",
]) {
  A.deepEqual(findNames(query), findNames("悖格"));
  A.deepEqual(findNames(query, "pairs"), []);
}
A.deepEqual(
  findNames("W22 ¶1143–1146").map(row => row.items[0][0]),
  ["岁格（年格）", "月格", "日格（原记日干）", "时格", "伏干格"]
);
A.deepEqual(findNames("W27 ¶1267、1952、195"), findNames("背格"));
A.deepEqual(findNames("W27 ¶1267、1267"), findNames("背格"));
A.deepEqual(findNames("W09 ¶1267、1956"), [
  ...findNames("W09 ¶1267"),
  ...findNames("W09 ¶1956"),
]);
A.deepEqual(findNames("W27 ¶1035", "extra"), []);
A.deepEqual(findNames("W27 ¶1267", "pairs"), []);
A.doesNotMatch(findNames("悖格")[0].items[0][1], /W27/);
A.doesNotMatch(
  palaceNames(both, 2, s => s, "问事原盘"),
  /¶1956/
);
for (const [time, i, re] of [
  ["02T22", 0, /丙加符.*震三宫.*天盘.*地盘.*壬/],
  ["01T16", 1, /符加丙.*坤二宫.*天盘值符.*地盘丙/],
  ["03T00", 0, /丙加符.*坤二宫.*天寄.*地盘旬首壬/],
  ["03T00", 1, /符加丙.*坤二宫.*天盘值符.*地寄丙/],
  ["19T20", 0, /丙加符.*坤二宫.*天盘.*地寄旬首己/],
  ["01T04", 2, /丙加丙.*坤二宫.*天寄.*地寄/],
  ["05T16", 2, /丙加丙.*巽四宫.*天盘.*地盘/],
  ["01T16", 3, /丙加癸.*离九宫.*天盘.*地盘/],
  ["02T18", 4, /癸加丙.*巽四宫.*天盘.*地盘/],
  ["01T02", 5, /庚加己.*兑七宫.*天盘.*地盘/],
]) {
  const c = chart("2030-01-" + time + ":00");
  const before = electionEvidence(c);
  const places = new Set();
  const rows = stockPatternRows(c, places);
  A.deepEqual(
    [...places],
    [
      ...new Set(
        rows
          .filter(line => !line.endsWith("未见"))
          .map(line => ring.find(n => line.includes(c.cells[n].name + "宫")))
      ),
    ]
  );
  A.equal(rows.length, 6);
  A.match(rows[i], re);
  A.deepEqual(electionEvidence(c), before);
  A.deepEqual(locate(c, "背格"), locate(c, "悖格"));
}
for (const c of [
  manualChart(both.time, 3),
  chart(both.time, "chaibu"),
  chart(both.time, "zhirun"),
  { ...both, purpose: "birth" },
  null,
])
  A.deepEqual(stockPatternRows(c), []);

for (const [c, word, match] of [
  [reverse, "暗干伏吟", /^全盘 · 值符、值使同宫.*旬首癸入中/],
  [reverse, "星反、门反", /^全盘 · .*全反吟/],
  [mixed, "星伏、门伏", /^全盘 · 门伏吟。$/],
  [full, "星伏、门伏", /^全盘 · .*全伏吟/],
  [full, "天显时格", /^全盘 · 戊午日甲寅时/],
  [full, "五不遇时", /^全盘 · 时干甲克日干戊/],
]) {
  const hit = locate(c, word);
  A.deepEqual(hit.marks, []);
  A.equal(hit.notes.length, 1);
  A.match(hit.notes[0], match);
}
for (const c of [
  manualChart(reverse.time, 3),
  chart(reverse.time, "zhirun"),
  chart(reverse.time, "chaibu"),
  null,
])
  A.equal(locate(c, "戊丙", "pairs"), null);
console.log(
  "格名反查：主寄、双向干对、日格别名、全盘去重、异文及非原盘隔离通过"
);

for (const [time, n, message] of [
  ["2027-09-02T15:23", 2, /甲入墓/],
  ["2027-09-01T19:23", 3, /戊击刑/],
  ["2027-09-14T05:23", 9, /空亡/],
  ["2027-09-03T17:23", 4, /门迫/],
  ["2027-09-06T15:23", 6, /遇墓迫/],
  ["2027-09-06T11:23", 4, /仍需核实条件/],
]) {
  const html = palaceNames(chart(time), n, x => x, "问事原盘");
  A.match(html, /青龙回首/);
  A.match(html, message);
  if (html.includes("不以吉论") || html.includes("遇墓迫"))
    A.doesNotMatch(html, /仍需核实条件/);
}

for (const [time, n, expected] of [
  ["2027-09-02T15:23", 2, /本宫受阻不取/],
  ["2027-09-06T15:23", 6, /遇墓迫，投资例受限/],
  ["2027-09-06T11:23", 4, /仍需核实条件/],
  ["2027-09-02T03:23", 2, /寄干配对，不套用投资例/],
  ["2027-09-06T17:23", 7, /寄干配对，不套用投资例/],
]) {
  const c = chart(time);
  const summary = palaceNames(c, n, x => x, "问事原盘").split("</summary>")[0];
  A.match(summary, expected);
  for (const word of ["戊＋丙", "青龍回首", "青龙返首", "龍回首"]) {
    const hit = locate(c, word, "pairs");
    A.equal(hit.notes.length, 1);
    A.match(hit.notes[0], expected);
  }
  A.doesNotMatch(locate(c, "丙戊", "pairs").notes.join(""), /投资例/);
}

// 同名异体只变查询字形，不另加格名、条件或异文。
for (const [word, original] of [
  ["天顯時格", "天显时格"],
  ["吉道清靈", "吉道清灵"],
  ["歡儀", "欢仪"],
  ["休詐", "休诈"],
  ["雲遁", "云遁"],
  ["日奇入霧", "日奇入雾"],
  ["伏幹格", "伏干格"],
  ["暗幹伏吟", "暗干伏吟"],
]) {
  const rows = findNames(original);
  A.ok(rows.length);
  A.deepEqual(findNames(word), rows);
}

// 按附格子名反查时，只圈出所查一项。查合称仍展示原有分类。
for (const [time, present, absent] of [
  ["2027-04-01T11:31", "贼格", "破格"],
  ["2027-04-01T17:31", "合格", "贼格"],
  ["2027-04-01T21:31", "破格", "合格"],
]) {
  const c = chart(time);
  A.deepEqual(locate(c, present).marks, locate(c, "奇格").marks);
  A.equal(locate(c, present).marks.length, 1);
  A.deepEqual(locate(c, absent).marks, []);
  A.deepEqual(locate(c, absent).notes, []);
}
for (const [time, yes, no] of [
  ["2027-04-01T01:31", ["门伏", "門伏吟"], ["星伏", "全伏吟"]],
  ["2027-04-02T09:31", ["星反吟", "门伏"], ["门反", "星伏", "全伏", "全反"]],
  ["2027-04-01T15:31", ["全伏", "全伏吟", "星伏", "门伏"], ["全反"]],
  ["2027-04-17T17:31", ["全反", "全反吟", "门反"], ["全伏"]],
]) {
  const c = chart(time);
  for (const key of yes) A.equal(locate(c, key).notes.length, 1, key);
  for (const key of no) A.deepEqual(locate(c, key).notes, [], key);
}

// 王氏合称只展开已有条目。其他出处的同名干对仍归干对。
for (const [term, expected] of [
  ["三奇受刑", ["火入水乡", "木入金乡"]],
  ["三奇受制", ["火入水乡", "木入金乡"]],
  ["三詐", ["真诈", "休诈", "重诈"]],
  ["五假", ["天假", "地假", "人假", "神假", "鬼假"]],
  ["奇儀相合", ["奇合", "仪合"]],
  ["門宮和義", ["门宫和", "门宫义"]],
]) {
  A.deepEqual(
    findNames(term, "extra").map(row => row.items[0][0]),
    expected
  );
}
A.deepEqual(
  findNames("奇儀相合", "pairs").map(r => r.pair),
  ["丁壬"]
);
A.equal(findNames("奇儀相合").length, 3);
A.deepEqual(findNames("三奇受制", "pairs"), []);
A.deepEqual(
  findNames("三奇受制", "extra").map(row =>
    locatePattern(chart("2026-01-03T12:00", "yinpan"), row).marks.map(
      ([n]) => n
    )
  ),
  [[7], [6]]
);

// W22 ¶1084、1086–1087、1131、1156。乙辛主干遇三门才兼云遁。
// 别名反查同看两说。四害另列，不用兼格增加命中宫数。
const cloud = chart("2028-01-08T12:00");
for (const word of [
  "雲遁",
  "乙加辛",
  "青龍逃走",
  "龙逃走",
  "吉道清灵",
  "木入金乡",
]) {
  const hit = locate(cloud, word, "all");
  A.ok(hit.marks.some(([n]) => n === 6));
  A.equal(
    hit.notes.filter(v => /乾六.*云遁.*青龙逃走.*木入金乡/.test(v)).length,
    1
  );
}
A.match(
  locate(chart("2028-01-12T08:00"), "虎遁").notes.join(""),
  /云遁.*青龙逃走/
);
for (const [date, word] of [
  ["09T12:00", "虎遁"], // 兑七主庚开门
  ["01T08:00", "乙辛"], // 伤门
  ["01T14:00", "龙逃走"], // 天寄乙
  ["14T16:00", "青龙逃走"], // 地寄辛
  ["01T02:00", "辛乙"], // 反向
]) {
  const hit = locate(chart("2028-01-" + date), word, "all");
  A.equal(hit.marks.length, 1);
  A.doesNotMatch(hit.notes.join(""), /云遁/);
}
