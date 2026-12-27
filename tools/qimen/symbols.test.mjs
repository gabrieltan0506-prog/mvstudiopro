import { tombReview } from "./tombReview.mjs";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { stemMark, faceLines } from "../../shared/qimenFace.ts";
import { normalHidden, outerStems } from "../../shared/bazi/yinHidden.ts";
import assert from "node:assert/strict";
import { chart, manualChart } from "./chart.mjs";
import { symbols, inspectPalace, branchReview } from "./symbols.mjs";

const ring = [1, 8, 3, 4, 9, 2, 7, 6];
const groups = { 天干: 10, 地支: 12, 八宫: 8, 八门: 8, 九星: 8, 八神: 8 };
assert.equal(symbols.length, 54);
assert.equal(new Set(symbols.map(x => x.name)).size, 54);
for (const [group, count] of Object.entries(groups))
  assert.equal(symbols.filter(x => x.group === group).length, count);
for (const item of symbols) {
  assert.match(item.ref, /^W09 ¶\d+(?:[、–]\d+)*$/);
  assert.ok(item.text.length > 9);
}

// W09 印刷图外围八宫按坎艮震巽离坤兑乾记录。传入时刻、书中起始段号和原图干字。
const examples = [
  ["2006-12-26T16:30", 2465, "壬 乙 丁 己 庚 丙 辛戊 癸"],
  ["2005-07-30T17:32", 2505, "丁 壬己 乙 戊 癸 丙 辛 庚"],
  ["2006-03-13T16:40", 2549, "乙 辛 壬 戊 庚癸 丙 丁 己"],
  ["2007-07-07T16:14", 2591, "丁 丙 辛 癸 己 戊 壬 乙庚"],
  ["2006-12-22T19:44", 2628, "壬 戊 庚癸 丙 丁 己 乙 辛"],
  ["2007-03-17T11:48", 2666, "丁 乙庚 壬 辛 丙 癸 戊 己"],
  ["2007-08-02T10:50", 2710, "戊 癸 壬 乙 丁辛 己 庚 丙"],
  ["2006-08-02T13:52", 2750, "丙 戊 癸 壬 乙 辛丁 己 庚"],
  ["2006-06-27T16:40", 2919, "丁 己 乙癸 辛 壬 戊 庚 丙"],
  ["2007-03-17T10:00", 2960, "辛戊 癸 壬 乙 丁 己 庚 丙"],
  ["2006-02-06T13:02", 3003, "丁 己 庚 丙 戊辛 癸 壬 乙"],
  ["2006-01-09T16:05", 3052, "癸 辛 丙 乙 壬 戊丁 庚 己"],
  ["2007-06-01T15:12", 3181, "丙 乙 壬 丁戊 庚 己 癸 辛"],
  ["2006-07-27T11:14", 3250, "壬 戊 庚 丙 丁 己 癸乙 辛"],
  ["2006-08-21T07:17", 3277, "乙 己 丁 癸 戊 丙 庚 辛"],
  ["2006-08-21T13:22", 3313, "丙壬 庚 辛 乙 己 丁 癸 戊"],
  ["2005-11-10T16:25", 3374, "己 辛 乙 丙 庚 丁戊 壬 癸"],
  ["2005-12-17T16:43", 3398, "丁 乙 壬 辛 丙 癸 戊 己"],
  ["2006-03-17T20:45", 3494, "丙 辛 癸乙 己 戊 壬 庚 丁"],
  ["2005-12-13T11:46", 3524, "丙 戊 癸 壬 乙 丁 己 庚"],
  ["2006-01-16T11:47", 3555, "壬己 丁 癸 戊 丙 庚 辛 乙"],
  ["2006-01-15T17:49", 3596, "辛 丙 癸 戊 己 丁 庚乙 壬"],
  ["2005-11-17T09:51", 3634, "丁 壬己 乙 戊 癸 丙 辛 庚"],
  ["2005-12-26T16:53", 3676, "壬 乙 丁 己 庚 丙 辛戊 癸"],
  ["2007-04-15T09:41", 3743, "戊 己 丁 乙庚 壬 辛 丙 癸"],
  ["2007-01-08T09:55", 3821, "丁 乙庚 壬 辛 丙 癸 戊 己"],
  ["2007-03-05T11:56", 3861, "己 乙 辛 壬 戊 癸庚 丙 丁"],
  ["2007-07-20T09:01", 3893, "戊 壬 庚乙 丁 丙 辛 癸 己"],
  ["2007-02-27T09:34", 3942, "己 庚 丙 戊辛 癸 壬 乙 丁"],
  ["2007-05-14T09:36", 3985, "辛 庚 丁 壬 乙 戊 癸 己丙"],
  ["2007-06-19T09:37", 4042, "丁 癸 戊 丙 庚 辛 乙 壬己"],
  ["2007-07-04T14:39", 4096, "丁 癸 戊 丙壬 庚 辛 乙 己"],
  ["2007-04-15T15:41", 4138, "丙 辛 癸乙 己 戊 壬 庚 丁"],
  ["2007-04-08T15:43", 4171, "癸 己 辛丁 乙 丙 庚 戊 壬"],
  ["2007-04-19T09:49", 4204, "癸乙 己 戊 壬 庚 丁 丙 辛"],
  ["2007-01-08T11:52", 4240, "丙己 辛 庚 丁 壬 乙 戊 癸"],
  ["2007-04-13T11:56", 4509, "庚 丙 戊辛 癸 壬 乙 丁 己"],
  ["2007-04-01T11:57", 4546, "戊 壬 癸 己 辛丁 乙 丙 庚"],
  ["2007-04-15T09:41", 4587, "戊 己 丁 乙庚 壬 辛 丙 癸"],
  ["2007-07-04T13:59", 4624, "丁 癸 戊 丙壬 庚 辛 乙 己"],
  ["2007-03-04T09:03", 5122, "壬丙 戊 乙 辛 己 癸 丁 庚"],
  // W09 ¶3121 的原图只列农历，¶3139 正文补明 11 月 18 日。
  ["2005-11-18T09:10", 3121, "戊 庚 丙 丁 己 乙 辛 壬"],
];
// 教材 W09 原图按其版本核，不以同宫盘当前主判代替原图。
const visible = (c, n, para) => {
  const text = inspectPalace(c, n).hidden;
  return text.match(
    [3121, 3277, 3398, 3524].includes(para)
      ? /此宫隐干为([甲乙丙丁戊己庚辛壬癸]+)/
      : /常排隐干([甲乙丙丁戊己庚辛壬癸]+)/
  )?.[1];
};
const notes = (c, n) => inspectPalace(c, n).notes.join(" ");
assert.equal(examples.length, 42);
for (const [date, para, expected] of examples) {
  const c = chart(date);
  assert.deepEqual(
    ring.map(n => visible(c, n, para)),
    expected.split(" "),
    "W09 ¶" + para
  );
}
// 第 43 图 W09 ¶3783–3802 只记戊午时。《移星换斗实战技术揭秘》第 262 页载 11:03。
// 按 W01 ¶120 另核首末分钟。
for (const minute of ["10:55", "11:03", "12:54"]) {
  const c = chart("2006-06-28T" + minute);
  assert.deepEqual(c.pillars, ["丙戌", "甲午", "戊子", "戊午"]);
  assert.deepEqual([c.dun, c.ju, c.chief, c.gate], ["阴", 9, 9, 9]);
  assert.deepEqual(
    ring.map(n => visible(c, n)),
    "乙 己 丁 癸 戊 壬丙 庚 辛".split(" ")
  );
  assert.equal(
    outerStems(c)
      .map(x => x.text)
      .join(" "),
    "戊 庚 丙 丁 己 乙 辛 壬"
  );
  // ¶3802 横读坤宫引干壬丙，右侧竖排时主干丙在上、寄干壬在下。
  assert.deepEqual(
    ring.map(n => normalHidden(c, n, true)),
    "乙 己 丁 癸 戊 丙壬 庚 辛".split(" ")
  );
}

// 阳遁全伏吟推算例。W21 ¶20 时干入中，W26 ¶387 时旬首入中，按宫数顺飞。
for (const [time, hour, head, expected] of [
  ["2026-01-01T16:00", "甲申", "庚", "丙 癸 戊 己 丁 乙 壬 辛"],
  ["2026-01-04T22:00", "癸亥", "癸", "己 乙 辛 壬 戊 庚 丙 丁"],
  ["2026-04-12T18:00", "丁酉", "辛", "乙 丁 己 庚 丙 戊 癸 壬"],
]) {
  const c = chart(time);
  assert.deepEqual([c.dun, c.pillars[3], c.head], ["阳", hour, head]);
  assert.deepEqual(c.patterns, ["星伏吟", "门伏吟"]);
  assert.deepEqual(
    outerStems(c).map(x => x.text),
    expected.split(" "),
    time
  );
}

// 用户给出的 14:14 盘。右下方应由上到下显示辛、丁，横读次序不同。
const sample = chart("2026-12-26T14:14");
assert.deepEqual(
  outerStems(sample).map(({ n, text }) => [n, text]),
  [
    [1, "乙"],
    [8, "丙"],
    [3, "庚"],
    [4, "戊"],
    [9, "壬"],
    [2, "癸"],
    [7, "己"],
    [6, "辛丁"],
  ]
);
assert.equal(
  outerStems(chart("2005-11-18T09:10"))
    .map(x => x.text)
    .join(" "),
  "丁 乙 壬 辛 丙 癸 戊 己"
);
for (const method of ["zhirun", "chaibu"])
  assert.deepEqual(outerStems(chart("2026-12-26T14:14", method)), []);
const faces = [4, 9, 2, 3, 7, 8, 1, 6].map(n => sample.cells[n]);
assert.equal(stemMark(sample.cells[4], "癸"), "刑");
assert.equal(stemMark(sample.cells[8], "丁"), "墓");
assert.equal(stemMark(sample.cells[8], "辛"), "");
assert.equal(stemMark(sample.cells[2], "甲"), "墓");
assert.equal(stemMark(sample.cells[2], "戊"), "");
assert.equal(sample.cells[8].door, "杜");
assert.equal(sample.cells[8].pressure, true);
for (const traditional of [false, true]) {
  const html = faceLines(sample.cells[8], false, x => x, { traditional });
  assert.ok(html.split('data-plane="ground"')[1].includes(">迫<"));
}
const draw = marks =>
  faces
    .map(c => faceLines(c, c.n === sample.chief, x => x, { marks }))
    .join("");
assert.deepEqual(
  Array.from(draw(true).matchAll(/class="qf-harm">([^<]*)/g), m => m[1]),
  ["刑", "墓", "墓", "迫", "墓"]
);
assert.equal(draw(true).match(/○/g).length, 1);
assert.doesNotMatch(
  draw(true).replace(/<[^>]+>/g, ""),
  /空亡|沐|冠|养|衰|长生|月|旺|囚|废|甲墓|入墓|击刑/
);
assert.doesNotMatch(draw(false), /qf-harm|qf-void|○|墓|刑|迫/);
const seven = chart("2006-05-23T19:45");
assert.deepEqual(
  ring.filter(n => notes(seven, n).includes("门迫：")),
  [3, 4, 9]
);
assert.deepEqual(
  ring.filter(n => notes(seven, n).includes("空亡：")),
  [8, 3]
);
assert.match(notes(seven, 8), /甲辰旬，寅卯空。寅在艮八宫/);
assert.match(notes(seven, 3), /惊门属金，克震三宫的木/);
assert.doesNotMatch(notes(seven, 8), /击刑：/);
assert.match(notes(seven, 9), /门反吟：休门由本位坎一宫转到对宫离九宫/);
assert.match(inspectPalace(seven, 5).notes[0], /中五为丙，寄在坤二/);
assert.deepEqual(
  inspectPalace(seven, 9)
    .symbols.map(x => x.name)
    .sort(),
  ["壬", "丙", "庚", "甲", "午", "离九", "休门", "天芮", "值符", "乙"].sort()
);
assert.deepEqual(
  [8, 3, 4, 9, 2, 7, 6, 1].map(n => visible(seven, n)[0]).join(""),
  "庚壬戊乙辛己癸丁"
);
const agree = chart("2006-08-21T07:17");
assert.match(notes(agree, 2), /击刑：天盘寄干己对应甲戌己/);
assert.match(inspectPalace(agree, 5).hidden, /壬入中后此宫隐干为壬/);
assert.match(notes(agree, 2), /星与门都在原位/);
const vary = chart("2005-11-18T09:10");
assert.match(inspectPalace(vary, 5).hidden, /时干癸入中.*旬首所遁的庚入中/);
assert.match(inspectPalace(vary, 2).hidden, /隐干为乙.*则为癸/);
const overlap = chart("2005-03-10T12:28");
assert.deepEqual(overlap.patterns, []);
assert.match(
  inspectPalace(overlap, 2).hidden,
  /暗干伏吟.*主判隐干.*W26.*常排隐干.*W21/
);
assert.doesNotMatch(notes(overlap, 2), /星伏吟|门伏吟/);
assert.match(
  inspectPalace(chart("2006-01-16T11:47"), 1).hidden,
  /常排隐干壬己/
);
assert.match(notes(chart("2006-01-16T11:47"), 1), /星伏吟/);

// 同一时刻的合成生时盘与问事盘。保留空亡、全伏和格名，仅问事可按在场参看转宫。
const born = buildBaziChart({
  year: 2034,
  month: 9,
  day: 3,
  hour: 8,
  minute: 17,
  gender: "female",
  timezoneOffsetMinutes: 480,
  trueSolarTime: false,
  autoChinaDst: false,
});
const { pan } = getBirthQimenYears(born, { year: 2034 }, "yinpan");
const question = chart("2034-09-03T08:17");
assert.equal(pan.purpose, "birth");
assert.deepEqual(pan.pillars, question.pillars);
assert.deepEqual(pan.patterns, ["星伏吟", "门伏吟"]);
const original = JSON.stringify(pan);
for (const n of ring) {
  const text = notes(pan, n);
  assert.equal(text.match(/生时原盘固定，不转宫、不自选局/g)?.length, 1);
  assert.doesNotMatch(text, /参看转宫|择吉与试转/);
  assert.match(notes(question, n), /也可参看转宫/);
}
assert.match(notes(pan, 3), /空亡：.*卯在震三宫.*星伏吟.*门伏吟/);
assert.match(notes(pan, 2), /本宫组合：悖格/);
assert.equal(JSON.stringify(pan), original);
assert.match(notes(question, 3), /是否在场参看转宫/);
assert.match(notes(question, 2), /择吉与试转不取：悖格/);

for (const method of ["chaibu", "zhirun"]) {
  const c = chart("2006-05-23T19:45", method);
  for (const n of [...ring, 5]) {
    const v = inspectPalace(c, n);
    assert.deepEqual(v.symbols, []);
    assert.doesNotMatch(JSON.stringify(v), /W09|W21|W24|W26|常排|星门全伏吟/);
  }
}
for (const n of [0, 10, -1, 1.2, "1", null])
  assert.throws(() => inspectPalace(seven, n));
assert.throws(() => inspectPalace({ ...seven, method: "unknown" }, 1));

const hit = new Set(),
  press = new Set(),
  tombs = new Set(),
  penalties = new Set(),
  patterns = new Set(),
  empty = new Set();
let exceptions = 0,
  alias = 0;
const offices = {
  坎: "休蓬",
  艮: "生任",
  震: "伤冲",
  巽: "杜辅",
  离: "景英",
  坤: "死芮",
  兑: "惊柱",
  乾: "开心",
};
for (let i = 0; i < 720; i++) {
  const time = new Date(Date.UTC(2026, 0, 1, 0, i * 731))
    .toISOString()
    .slice(0, 16);
  const c = chart(time);
  const before = JSON.stringify(c);
  for (const n of ring) {
    const x = c.cells[n],
      o = inspectPalace(c, n),
      text = o.notes.join(" ");
    const d = c.cells[6],
      xun = c.cells[4];
    const joint =
      [4, 6].includes(n) &&
      (d.sky + d.ground).includes("丙") &&
      (xun.sky + xun.ground).includes("壬") &&
      !(xun.sky + xun.ground).includes("癸") &&
      !d.void &&
      !d.pressure &&
      !xun.void &&
      !xun.pressure;
    assert.equal(text.includes("东南同摆"), joint);
    if (joint)
      assert.match(text, /鸡取酉象.*辰酉合.*龙取辰象.*辰戌冲.*仍标刑、墓/);
    const review = tombReview(c, n);
    const stems = x.sky + x.ground + (n === c.chief ? "甲" : "");
    const expected =
      (n === 2 && /[甲乙]/.test(stems)) ||
      (n === 6 && stems.includes("丙")) ||
      (n === 8 && stems.includes("丁"));
    assert.equal(!!review, expected);
    if (review) {
      assert.ok(o.notes.includes(review));
      assert.ok(review.includes(c.cells[10 - n].name + "宫"));
      assert.ok(review.includes({ 2: "丑冲未", 6: "辰冲戌", 8: "未冲丑" }[n]));
      assert.equal(review.includes("一尊龙"), n === 6);
      const opposite = c.cells[10 - n];
      const penalty = { 2: /己/, 4: /壬|癸/, 8: /庚/ }[10 - n].test(
        opposite.sky + opposite.ground
      );
      assert.equal(
        review.includes("暂不建议直接冲墓"),
        !joint && (opposite.pressure || penalty)
      );
      assert.equal(review.includes("空亡"), opposite.void);
    }
    const names = o.symbols.map(s => s.name);
    assert.equal(new Set(names).size, names.length);
    for (const name of names) hit.add(name);
    assert.doesNotMatch(JSON.stringify(o), /undefined|null|NaN/);
    for (const name of [
      ...x.sky,
      ...x.ground,
      x.name,
      x.door + "门",
      "天" + x.star,
      x.god,
    ])
      assert.ok(names.includes(name));
    assert.equal(names.includes("甲"), n === c.chief);
    const pressure = {
      休: [9],
      生: [1],
      伤: [2, 8],
      杜: [2, 8],
      景: [6, 7],
      死: [1],
      惊: [3, 4],
      开: [3, 4],
    }[x.door].includes(n);
    assert.equal(text.includes("门迫："), pressure);
    if (pressure) press.add(n + x.door);
    const isVoid = {
      戊: [6],
      己: [2, 7],
      庚: [9, 2],
      辛: [4],
      壬: [3, 8],
      癸: [1, 8],
    }[c.head].includes(n);
    assert.equal(text.includes("空亡："), isVoid);
    if (isVoid) empty.add(c.head + n);
    const gs = [...x.sky, ...(c.chief === n ? "甲" : "")];
    const matchTomb = gs.filter(g => ({ 甲: 2, 乙: 2, 丙: 6, 丁: 8 })[g] === n);
    const matchPenalty = gs.filter(
      g => ({ 戊: 3, 己: 2, 庚: 8, 辛: 9, 壬: 4, 癸: 4 })[g] === n
    );
    assert.equal(
      o.notes.filter(y => y.startsWith("入墓：")).length,
      matchTomb.length
    );
    assert.equal(
      o.notes.filter(y => y.startsWith("击刑：")).length,
      matchPenalty.length
    );
    matchTomb.forEach(g => tombs.add(g));
    matchPenalty.forEach(g => penalties.add(g));
    if (n === 2 && gs.includes("乙")) {
      assert.match(text, /异文：.*乙入坤/);
      exceptions++;
    }
    if (n === 3 && c.chief === n && gs.includes("戊")) {
      assert.match(text, /甲不随戊论刑/);
      alias++;
    }
    for (const [role, name, j] of [
      ["门", x.door, 0],
      ["星", x.star, 1],
    ]) {
      for (const [label, m] of [
        ["伏吟", n],
        ["反吟", 10 - n],
      ]) {
        const expected = offices[c.cells[m].name[0]][j] === name;
        assert.equal(text.includes(role + label + "："), expected);
        if (expected) patterns.add(role + label);
      }
    }
  }
  assert.equal(JSON.stringify(c), before);
}
assert.deepEqual(
  [hit.size, press.size, tombs.size, penalties.size, empty.size, patterns.size],
  [54, 13, 4, 6, 10, 4]
);
assert.ok(exceptions > 0 && alias > 0);
console.log(
  "王氏词典 54 项，43 张盘图、344 处隐干，720 盘逐宫复核通过。覆盖门迫 13、课堂入墓 4、击刑 6、旬空宫位 10、星门伏反吟 4 类。"
);

// 十二时支与时干落宫分开，W09 ¶524–525。核各旬的两个空支，不能把同宫另一支改为空。
for (const [i, branch] of [..."子丑寅卯辰巳午未申酉戌亥"].entries()) {
  const time = "2015-01-09T" + String(i * 2).padStart(2, "0") + ":16";
  const c = chart(time);
  const pair = branchReview(c, 8);
  assert.equal(pair.opposite, 2);
  assert.ok(pair.rows[1].includes("时支" + branch + "在"));
  assert.ok(
    pair.rows[1].includes(
      "午未申酉戌亥子丑寅卯辰巳"[i] +
        "冲" +
        branch +
        "，" +
        "丑子亥戌酉申未午巳辰卯寅"[i] +
        "合" +
        branch
    )
  );
  assert.ok(
    pair.rows[1].includes(c.cells[c.locate(c.pillars[3][0])].name + "宫")
  );
}
for (let i = 0; i < 60; i++) {
  const time = new Date(Date.UTC(2015, 0, 9, 0, 16) + 7200000 * i)
    .toISOString()
    .slice(0, 16);
  const c = chart(time);
  const slots = "子丑寅卯辰巳午未申酉戌亥";
  const h = slots.indexOf(c.pillars[3][1]);
  const stem = "甲乙丙丁戊己庚辛壬癸".indexOf(c.pillars[3][0]);
  const gaps = [slots[(h - stem + 22) % 12], slots[(h - stem + 23) % 12]];
  const text = [1, 8, 3, 4].map(n => branchReview(c, n).rows[0]).join("");
  assert.deepEqual(
    [...text.matchAll(/旬空落在([子丑寅卯辰巳午未申酉戌亥]+)/g)]
      .flatMap(m => [...m[1]])
      .sort(),
    gaps.sort()
  );
}
for (const other of [
  pan,
  manualChart(question.time, 3),
  chart(question.time, "chaibu"),
  chart(question.time, "zhirun"),
])
  assert.equal(branchReview(other, 8), null);
assert.equal(branchReview(question, 5), null);
console.log("十二时支、六十时柱旬空定位及三法、生时和自选隔离通过");
