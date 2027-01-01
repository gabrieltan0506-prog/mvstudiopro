import A from "node:assert/strict";
import {
  consult,
  topics,
  industries,
  subjects,
  studySubjects,
} from "./read.mjs";

const time = "2006-05-23T19:45";
const front = { present: true, clientSex: "male", readerSex: "male" };
const ask = (key, options = {}, when = time) =>
  consult(when, key, { ...front, ...options });
const seen = (out, ...words) => {
  const text = [out.title, out.detail, out.action].join(" ");
  for (const w of words) A(text.includes(w), w + " 应出现于 " + text);
};
// 两个比较对象的取用干都无独立标记，同宫另一干入墓仍不能判助力。
for (const [key, when, mark] of [
  ["job", "2027-01-07T20:00", "艮八宫丁入墓"],
  ["rank", "2027-04-03T10:00", "乾六宫丙入墓"],
]) {
  const result = ask(key, {}, when);
  seen(result, mark, "不计助力");
  A.doesNotMatch(
    result.title + result.detail,
    /岗位有助力|上级有支持之象|对方支持当事人/
  );
  A.deepEqual(result.positions[0].marks, []);
  A.equal(result.data.timing[0].n, result.positions[0].n);
}
const index = (r, i = 0) => [
  r.positions[i].stem,
  r.positions[i].n,
  r.positions[i].dest,
];
// W09 ¶2028、2068。来问者与代问者独立转宫。
const brother = ask(
  "job",
  { target: "brother", targetPresent: true },
  "2005-03-10T12:28"
);
A.deepEqual(index(brother), ["己", 8, 3]);
A.equal(brother.roles.client.stem, "癸");
const sister = ask(
  "job",
  { target: "sister", present: false, targetPresent: false },
  "2005-06-15T10:35"
);
A.deepEqual(index(sister), ["癸", 2, 1]);
A.match(sister.warnings.join(""), /月干/);
A.deepEqual(
  index(
    ask(
      "job",
      { target: "sister", targetPresent: true, present: false },
      "2005-06-15T10:35"
    )
  ),
  ["癸", 2, 4]
);
A.equal(ask("job", { relation: "solo", present: false }).roles.reader.n, null);
A.equal(
  ask("job", { relation: "senior", present: false }).roles.client.pillar,
  "年干"
);
A.equal(
  ask("job", { relation: "junior", present: false }).roles.client.pillar,
  "时干"
);
A.equal(
  ask("job", { relation: "junior", present: true }).roles.reader.pillar,
  "年干"
);
// W09 ¶3370、3479–3486
for (const industry of Object.keys(industries)) {
  const r = ask("job", { industry });
  seen(r, "岗位");
  if (industry === "finance")
    A.deepEqual(r.data.industryPalaces, ["庚", "辛", "戊"].map(r.c.locate));
  else if (industry !== "general") {
    const sector = r.c.cells[r.data.industryPalaces[0]];
    A(industry === "property" ? sector.door === "死" : sector.star === "芮");
  }
}
const rank = ask("rank");
A(rank.data.movement.includes("壬"));
seen(rank, "调岗不等于升职", "职级");
A(!rank.detail.includes("录用"));
seen(ask("rank", { present: false }), "暂不判断上下级关系");
// W09 ¶3201、2942。原干相合与转宫分开，不能把隐干同干当统一结论。
const love = ask("love", {}, "2007-06-01T15:12");
A.deepEqual(index(love), ["丙", 4, 7]);
A.deepEqual(index(love, 1), ["辛", 3, 3]);
A.deepEqual(love.data.shared, ["丙"]);
seen(love, "共见丙", "平时相处", "争执", "不重新选伴侣");
const impeded = ask("love", { present: false }, "1994-03-02T18:27");
seen(impeded, "艮八宫空亡", "离九宫辛击刑", "平时相处", "发生争执时");
A.doesNotMatch(impeded.detail, /较常付出|可能先让步/);
A.equal(impeded.data.timing.length, 2);
const hidden = ask("love", {}, "2006-06-27T16:40");
A.deepEqual(hidden.data.shared, []);
seen(hidden, "隐干", "口径不一");
A.match(hidden.data.clues[0], /离九宫.*隐干壬.*天辅星、惊门/);
A.match(hidden.data.clues[1], /坎一宫.*隐干丁.*天心星、伤门/);
A.match(
  ask("love", {}, "2006-06-27T10:00").data.clues[0],
  /乾六宫.*隐干辛.*天蓬星、景门/
);
// W-V31 巳时与 W09 ¶2942 申时分盘。引干只对照原宫，不入天地同干或取期。
A.match(hidden.data.clues[0], /隐干壬与坎一宫天盘同字/);
A.match(hidden.data.clues[1], /隐干丁与离九宫天盘同字/);
A.match(hidden.detail, /不据隐干判定关系或应期/);
A.deepEqual(hidden.data.shared, []);
A.deepEqual(
  hidden.data.timing.map(p => p.n),
  [9, 1]
);
const reversed = ask("love", { target: "spouse" }, "2006-06-27T16:40");
A.deepEqual(reversed.data.clues, [...hidden.data.clues].reverse());
A.deepEqual(
  reversed.data.timing.map(p => p.n),
  [1, 9]
);
const morning = ask("love", {}, "2006-06-27T10:00");
A.match(morning.data.clues[1], /艮八宫.*天冲星、惊门/);
A.doesNotMatch(morning.detail, /同字/);
A.deepEqual(
  morning.data.timing.map(p => p.n),
  [6, 8]
);
A.deepEqual(
  morning.positions.map(p => p.dest),
  [6, 6]
);
const guestPair = ask("love", {}, "2006-06-01T04:00");
A.match(guestPair.detail, /隐干丙与坤二宫天盘、地盘同字/);
A.deepEqual(guestPair.data.shared, []);
A.deepEqual(ask("love", {}, "2007-06-03T08:00").data.shared, ["癸"]);
for (const t of ["2007-06-04T20:00", "2008-06-22T16:00"])
  A.doesNotMatch(ask("love", {}, t).detail, /同字/);
for (const method of ["chaibu", "zhirun"])
  A.doesNotMatch(
    ask("love", { method }, "2006-06-27T16:40").detail,
    /隐干|同字/
  );
A(!ask("love", { method: "chaibu" }).data.clues?.some(s => s.includes("隐干")));
A.deepEqual(
  index(
    ask(
      "love",
      { target: "sister", present: false, targetPresent: false },
      "2005-06-15T10:35"
    ),
    1
  ).slice(0, 2),
  ["戊", 7]
);
// W09 ¶4311–4316、4410–4413、4451。¶4121 例中己的食神辛与时干辛同宫。
const sale = "2007-07-04T14:39";
const money = ask("money", {}, sale);
seen(money, "周转资金", "库存", "利润", "成本");
A(!/[0-9]+(%|％|元|万)/.test(money.detail));
const single = ask("goods", {}, sale);
A.equal(single.positions[1].stem, "辛");
A.equal(single.data.competition, undefined);
const dual = ask("goods", { trade: "competition" }, sale);
A.deepEqual(dual.data.competition, {
  own: "己",
  rival: "丙",
  ours: "辛",
  theirs: "戊",
  market: "辛",
});
A.deepEqual(index(dual, 1), ["辛", 3, 3]);
A.deepEqual(
  ask("goods", { trade: "competition", present: false }, sale).data.competition,
  { own: "丙", rival: "己", ours: "戊", theirs: "辛", market: "辛" }
);
seen(
  ask("goods", { trade: "competition", target: "son" }),
  "无法把日干、月干直接分给两家企业"
);
// W09 ¶2687，核身份，不复制病名与断病
const mother = ask(
  "health",
  { clientSex: "female", target: "mother" },
  "2007-03-17T11:48"
);
A.equal(mother.positions[0].stem, "壬");
A.equal(mother.positions[0].n, 8);
seen(mother, "母亲", "不能用来诊断或排除疾病", "尽早就医", "经同意");
A(!/癌|手术|处方|肺部|体检项目|没病/.test(JSON.stringify(mother)));
// W18 ¶717–719、958。时干丁以丙看儿子，日癸另看学习环境。
const student = ask(
  "study",
  { target: "son", clientSex: "female", studyMode: "exam" },
  "2009-04-18T10:01"
);
A.deepEqual(index(student), ["丙", 7, 7]);
A.deepEqual(index(student, 2).slice(0, 2), ["癸", 4]);
seen(student, "时干已用于定位孩子", "日干癸", "数学", "限时", "录取概率");
A(!student.positions.some(x => x.role.startsWith("考试任务")));
const drills = new Set();
for (const [subject, g] of Object.entries(subjects)) {
  const r = ask("study", { subject });
  A.equal(r.positions[1].stem, g);
  drills.add(r.action);
}
for (const subject of ["政治", "英语", "体育"]) {
  const r = ask("study", { subject });
  A.ok(r.data.studyTracks.length);
  drills.add(r.action);
}
A.equal(Object.keys(studySubjects).length, 12);
A.equal(drills.size, 12);
seen(ask("space", { seat: "左前" }), "巽四宫", "相对座位", "实际方位");
seen(ask("space", { present: false }), "不在现场");
seen(ask("sport"), "比赛环境");
seen(ask("sport", { relation: "solo" }), "离赛场近");
for (const x of [
  { method: "bad" },
  { target: "reader" },
  { subject: "__proto__" },
  { industry: "bad" },
  { studyMode: "bad" },
  { trade: "bad" },
  { target: "daughter", clientSex: undefined },
  { target: "son", readerSex: undefined, present: false },
  { targetPresent: "false" },
])
  A.throws(() => ask("job", x));
// 三法从询问入口重算盘面，真实差异不能只检查名称。检查防止空词、空宫与非法角色。
const tested = new Set();
for (const method of ["yinpan", "zhirun", "chaibu"]) {
  for (const key of Object.keys(topics))
    for (const present of [true, false])
      for (const target of [
        "self",
        "father",
        "mother",
        "brother",
        "sister",
        "son",
        "daughter",
        "spouse",
      ]) {
        const r = ask(key, { method, present, target }, "2005-12-26T16:53");
        A.equal(r.c.method, method);
        A.equal(r.c.ju, method === "yinpan" ? 2 : 7);
        A.equal(r.roles.focus.n, r.positions[0].n);
        A.equal(r.roles.focus.present, r.positions[0].present);
        A.equal(r.roles.focus.present, target === "self" ? present : true);
        A(!/undefined|NaN|\[object Object\]/.test(JSON.stringify(r)));
        A(r.title && r.detail && r.action && r.ref);
        A.match(r.ref, /^W09 ¶\d/);
        if (target === "spouse") A.match(r.ref, /问事取法 W09 ¶\d/);
        if (method !== "yinpan")
          A.match(r.warnings.join(""), /原书盘例仅供阴盘核对/);
        tested.add([method, key, present, target].join("/"));
      }
}
A.equal(tested.size, 432);
console.log(
  "通过问事案例与边界，含时干占位、两方产品互换、隐干争议、三法 × 九题 × 面遥测 × 八身份，共 " +
    tested.size +
    " 种组合"
);

// 王氏录像板书 08:10，巳时内取 10:00 作复盘，女方未到场。
{
  const { c, positions } = consult("2006-06-27T10:00", "love", {
    present: true,
    partnerPresent: false,
  });
  A.deepEqual(c.four, [11, 6, 2, 6]);
  A.deepEqual(
    [c.dun, c.ju, c.head, c.cells[c.chief].star, c.cells[c.gate].door],
    ["阴", 7, "壬", "冲", "伤"]
  );
  const x = c.cells[6];
  A.deepEqual(
    [x.sky, x.ground, x.god, x.star, x.door],
    ["丁", "己", "太阴", "蓬", "景"]
  );
  A.deepEqual([positions[0].n, positions[1].n, positions[1].dest], [6, 8, 6]);
}

// 用户实务：代问未说明缺席时按在场，独立于来问者的面测、遥测。
for (const method of ["yinpan", "zhirun", "chaibu"])
  for (const present of [true, false])
    for (const key of Object.keys(topics)) {
      const options = { method, present, target: "son" };
      const r = ask(key, options);
      A.equal(r.roles.focus.present, true);
      A.equal(r.roles.present, present);
      A.deepEqual(
        r.positions,
        ask(key, { ...options, targetPresent: true }).positions
      );
      A.equal(
        ask(key, { ...options, targetPresent: false }).roles.focus.present,
        false
      );
    }

// 交接双盘。来问者与配偶独立定位，感情题不能再取第三个人。
for (const [date, present, client, partner] of [
  ["03", true, ["辛", 8, 8], ["丙", 1, 1]],
  ["03", false, ["丁", 4, 2], ["壬", 9, 9]],
  ["08", true, ["丙", 2, 2], ["辛", 4, 2]],
  ["08", false, ["戊", 6, 6], ["癸", 8, 8]],
]) {
  for (const key of Object.keys(topics)) {
    const r = consult("2005-12-" + date + "T16:00", key, {
      present,
      target: "spouse",
      targetPresent: false,
      partnerPresent: !present,
    });
    A.deepEqual(index(r), partner);
    A.deepEqual(index(r, r.positions.length - 1), client);
    A.equal(r.roles.reader.pillar, present ? "月干" : "日干");
    A.equal(r.roles.clientRoute.present, present);
    A.equal(r.positions.at(-1), r.roles.clientRoute);
    if (key === "love") A.equal(r.positions.length, 2);
    if (key === "job" && date === "03" && present)
      A.match(r.warnings.join(""), /时干同干/);
  }
}
A.deepEqual(
  index(
    ask("job", { target: "spouse", targetPresent: true }, "2005-12-08T16:00")
  ),
  ["辛", 4, 7]
);
A.notEqual(ask("job", { target: "father" }).roles.focus.pillar, "日干");
const doubleVoid = ask(
  "job",
  { target: "spouse", targetPresent: false },
  "2005-01-03T10:00"
);
A.deepEqual(
  doubleVoid.positions
    .filter(p => p.reason === "空亡" && /配偶|来问者/.test(p.role))
    .map(p => [p.n, p.dest, p.method]),
  [
    [3, 8, "远空"],
    [8, 3, "近空"],
  ]
);
const samePalace = ask("love", { target: "spouse" }, "2005-01-01T12:00");
A.equal(samePalace.positions.length, 2);
A.match(samePalace.warnings.join(""), /配偶与来问者同宫/);
const roleConflict = ask("job", { target: "spouse" }, "2005-12-03T16:00");
A.equal(roleConflict.positions[1].stem, roleConflict.positions[0].stem);
A.match(roleConflict.positions[1].role, /岗位/);

// 换成孩子问自己的父亲，不能沿用母亲的配偶位置；遥测辨亲属以预测师为准。
const remoteFather = consult("2005-12-03T16:00", "job", {
  target: "father",
  present: false,
  readerSex: "male",
});
A.equal(remoteFather.roles.focus.pillar, "年干");
A.equal(remoteFather.roles.focus.stem, "乙");
A.equal(
  consult("2005-12-03T16:00", "job", {
    target: "father",
    present: false,
    readerSex: "female",
  }).roles.focus.stem,
  "庚"
);
const ten = new Set();
for (let i = 1; i <= 10; i++) {
  const t = "2005-12-" + String(i).padStart(2, "0") + "T16:00";
  const { roles } = consult(t, "money", { present: true, target: "spouse" });
  ten.add(roles.client.stem);
  A.equal(
    roles.focus.stem,
    "己庚辛壬癸甲乙丙丁戊"["甲乙丙丁戊己庚辛壬癸".indexOf(roles.client.stem)]
  );
}
A.equal(ten.size, 10);

const postCase = ask("rank", {}, "2006-03-17T20:45");
A(postCase.data.postMovement.includes("马星"));
A(!postCase.data.movement.includes("马星"));
A.deepEqual(
  postCase.data.timing.map(t => t.n),
  [6, 2, 2, 7]
);
A.equal(postCase.data.timing[1].fill, "未、申");
A.equal(postCase.data.timing[1].opposite, "丑、寅");
for (const method of ["zhirun", "chaibu"])
  A.equal(ask("rank", { method }).data.timing, undefined);
A.equal(ask("health").data.timing, undefined);
A.equal(ask("space").data.seat, undefined);

// W09 ¶1971–1974、2038、3466–3472。时干起换干不等于人岗同宫。
for (const key of ["job", "rank"]) {
  const t = "2031-01-01T00:00";
  const child = ask(key, { target: "son" }, t);
  seen(
    child,
    "儿子由时干戊换取己",
    "兑七宫",
    "岗位看时干戊",
    "离九宫",
    "原宫不同"
  );
  A.deepEqual(
    child.data.timing.map(p => [p.kind, p.n]),
    [["self", 7]]
  );
  seen(ask(key, { target: "daughter" }, t), "女儿取时干戊", "人岗同干");
  seen(
    ask(key, {}, "2031-01-01T06:00"),
    "求测人取日干辛",
    "岗位看时干辛",
    "人岗同干"
  );
  for (const [targetPresent, dest] of [
    [true, 4],
    [false, 1],
  ]) {
    const same = ask(
      key,
      { target: "daughter", targetPresent },
      "2031-01-30T16:00"
    );
    A.deepEqual(
      [same.positions[0].n, same.positions[0].dest, same.c.cells[2].sky],
      [2, dest, "乙庚"]
    );
    seen(same, "女儿由时干甲换取乙", "岗位看时干甲随值符", "异干同宫");
    A.deepEqual(
      same.data.timing.map(p => [p.kind, p.n]),
      [["self", 2]]
    );
  }
}

// W09 ¶1971–1974、2790–2798、4438。人物换干不挪动商品或资金原宫。
{
  const t = "2031-01-01T00:00";
  const item = ask("goods", { target: "son" }, t);
  seen(item, "儿子由时干戊换取己", "兑七宫", "原宫不同");
  A.deepEqual(
    item.data.timing.map(p => [p.kind, p.n]),
    [["goods", 9]]
  );
  const love = ask("love", { target: "son" }, t);
  seen(love, "儿子由时干戊换取己", "取合干甲看伴侣");
  A.deepEqual(
    love.data.timing.map(p => [p.kind, p.stem]),
    [
      ["self", "己"],
      ["partner", "甲"],
    ]
  );
  for (const relation of ["ordinary", "solo"]) {
    const own = ask("goods", { relation }, "2031-01-01T06:00");
    seen(own, "求测人取日干辛", "人物和产品同干");
    A.doesNotMatch(own.detail, /都用到了时干|null|undefined/);
  }
  const same = ask("goods", { target: "daughter" }, "2031-01-30T16:00");
  seen(same, "女儿由时干甲换取乙", "异干同宫");
  for (const [time, options, n, words] of [
    ["2031-01-01T14:00", { present: false }, 1, "求测人取月干戊"],
    ["2031-01-03T10:00", { target: "spouse" }, 2, "配偶由日干癸取合干戊"],
    ["2031-01-09T02:00", { target: "daughter" }, 4, "女儿由时干乙换取甲随值符"],
  ]) {
    const funds = ask("money", options, time);
    seen(funds, words, "资金归属");
    A.deepEqual(
      funds.data.timing.map(p => [p.kind, p.n]),
      [["money", n]]
    );
  }
}

// W02 ¶27 只说明上门以主事者为日干。以下是交接盘换身份核对，不是原讲时刻。
const atHome = {
  present: true,
  householder: "wife",
  target: "spouse",
  targetPresent: true,
  partnerPresent: true,
};
for (const [date, client, partner] of [
  ["03", ["辛", 8, 8], ["丙", 1, 1]],
  ["08", ["丙", 2, 2], ["辛", 4, 7]],
]) {
  for (const key of Object.keys(topics))
    for (const [householder, principal, other] of [
      ["husband", "丈夫", "妻子"],
      ["wife", "妻子", "丈夫"],
    ])
      for (const target of ["self", "spouse"]) {
        const r = consult("2005-12-" + date + "T16:00", key, {
          ...atHome,
          target,
          householder,
        });
        A.deepEqual(r.roles.household, {
          speaker: "姐姐",
          principal,
          subject: target === "self" ? principal : other,
        });
        A.deepEqual(index(r), target === "self" ? client : partner);
        A.equal(r.roles.client.stem, client[0]);
        A.equal(r.roles.reader.pillar, "月干");
        A.equal(r.roles.focus.label, r.roles.household.subject);
        A.ok(r.positions.every(p => !p.role.includes("姐姐")));
        if (key === "love") {
          A.equal(r.positions.length, 2);
          A.deepEqual(index(r, 1), target === "self" ? partner : client);
        }
        if (target === "spouse") {
          A.deepEqual(index(r, r.positions.length - 1), client);
          if (key === "job" && date === "03") {
            A.equal(r.positions[1].stem, r.positions[0].stem);
            A.match(r.positions[1].role, /岗位/);
          }
        }
      }
}
for (const change of [
  { present: false },
  { targetPresent: false },
  { target: "mother" },
  { target: "self", partnerPresent: false },
  { householder: "sister" },
  { clientSex: "male" },
  { method: "chaibu" },
  { method: "zhirun" },
  { relation: "solo" },
  { relation: "junior" },
])
  A.throws(() => consult(time, "love", { ...atHome, ...change }), /主事者/);
const emptyHome = consult("2005-01-03T10:00", "love", atHome);
A.deepEqual(
  emptyHome.positions.map(p => [p.n, p.dest, p.method]),
  [
    [3, 9, "近空"],
    [8, 3, "近空"],
  ]
);
A.equal(consult("2005-01-01T12:00", "love", atHome).positions.length, 2);
console.log("上门代开口双盘九题72组，双空、同宫、同干与十类越界输入通过");

// 主事者取日干不表示该人亲口问事。两种身份仍可查主盘和已知记录。
for (const householder of ["wife", "husband"]) {
  for (const target of ["self", "spouse"]) {
    const home = { ...atHome, householder, target };
    const debt = consult("2032-02-08T10:17", "money", {
      ...home,
      moneyMode: "repayment",
    });
    A.ok(debt.data.repayment);
    A.equal(debt.data.repaymentPillars, undefined);
    A.doesNotMatch(debt.ref, /W02 ¶223/);
    const hotel = consult(time, "money", { ...home, moneyMode: "transfer" });
    A.equal(hotel.data.transfer, null);
    const exam = consult(time, "study", { ...home, studyMode: "exam" });
    A.ok(exam.data.studyFu);
    A.equal(exam.data.classTeacher, undefined);
    A.equal(exam.data.schoolPeer, undefined);
    if (target === "self") A.ok(exam.data.studyYears.length);
    const room = consult(time, "space", { ...home, seat: "右后" });
    A.equal(room.data.seat, 6);
    A.equal(room.data.timing, undefined);
    A.equal(room.data.meeting, true);
  }
}
