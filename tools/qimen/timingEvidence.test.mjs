import A from "node:assert/strict";
import { branchPalace, chart, relation } from "./chart.mjs";
import { loveSchedule, timingWindows } from "./timing.mjs";
import { consult } from "./read.mjs";
import { tracePalace } from "./relatives.mjs";

// 只核盘上可复算的条件。W02 ¶42、149 需先定人或事，W03 ¶19–21
// 未解决过去和将来的区分。不能以到场与否决定年月或日时。
const front = { present: true, method: "yinpan" };
const byRole = (result, name) => {
  const matches = result.positions.filter(p => p.role.startsWith(name));
  A.equal(matches.length, 1, name);
  return matches[0];
};

// W09 ¶3494–3519。动象在时干岗位宫。原书所说的七八月仅属本例，
// 定位坤宫时保留未申两支，不凭公历月序把数字月份硬换成干支。
{
  const rank = consult("2006-03-17T20:45", "rank", front);
  const { c } = rank;
  A.deepEqual(c.pillars, ["丙戌", "辛卯", "乙巳", "丙戌"]);
  A.deepEqual([c.dun, c.ju], ["阳", 6]);
  const self = byRole(rank, "求测人");
  const post = byRole(rank, "岗位");
  const boss = byRole(rank, "上级");
  A.deepEqual([self.stem, self.n, self.base.horse], ["乙", 6, false]);
  A.deepEqual([post.stem, post.n, post.base.horse], ["丙", 2, true]);
  A.deepEqual([post.reason, post.dest, c.chief], ["空亡", 4, 4]);
  A.deepEqual([boss.stem, boss.n], [post.stem, post.n]);
  A.equal(relation(post.n, self.n), "我生");
  A.equal(branchPalace("未"), post.n);
  A.equal(branchPalace("申"), post.n);
  A.notEqual(relation(post.dest, self.n), "我生");
}

// W09 ¶3121–3123、3139–3141、3152、3163、3174。题头 09:10 和
// 叙述 09:45 同巳时。原宫离九应午、对宫坎一应子，不能改取转入的乾六。
// 2008 年年中仅用来确认年支，书中对未来的推断没有在此做结果验真。
{
  const yearBranch = chart("2008-06-01T12:00").pillars[0][1];
  A.equal(yearBranch, "子");
  for (const clock of ["09:10", "09:45"]) {
    const love = consult("2005-11-18T" + clock, "love", front);
    A.deepEqual(love.c.pillars, ["乙酉", "丁亥", "丙午", "癸巳"]);
    const self = byRole(love, "求测人");
    const partner = byRole(love, "伴侣");
    A.deepEqual(
      [self.stem, self.n, self.reason, self.dest],
      ["丙", 9, "空亡", 6]
    );
    A.deepEqual([partner.stem, partner.n], ["辛", 4]);
    A.equal(branchPalace("午"), self.n);
    A.equal(branchPalace(yearBranch) + self.n, 10);
    A.notEqual(branchPalace(yearBranch) + self.dest, 10);
  }

  for (const clock of [
    "09:10",
    "09:45:00",
    "09:50",
    "09:50:01",
    "10:54:59",
    "10:55",
    "10:56",
  ]) {
    const stamp = "2005-11-18T" + clock;
    const original = ["09:10", "09:45:00", "09:50"].includes(clock);
    for (const present of [true, false]) {
      const { c, data } = consult(stamp, "love", { ...front, present });
      const late = clock >= "10:55";
      A.equal(c.ju, late ? 8 : 7);
      A.equal(c.pillars[3], late ? "甲午" : "癸巳");
      for (const p of data.timing) {
        for (const direction of ["future", "past"]) {
          const query = { unit: "year", direction, count: 3 };
          const r = timingWindows(stamp, p, query);
          const show = original && present && direction === "future";
          A.equal(r.analysis.join("").includes("未见后续婚讯"), show);
          const schedule = loveSchedule(stamp, p, query);
          for (const row of [...r.fill, ...r.opposite, ...schedule]) {
            if (!show) A.equal(row.source, undefined);
            else if (row.start.startsWith("2008-"))
              A.match(row.source, /^原断.*未见成婚回访/);
            else if (/^200[67]-/.test(row.start))
              A.match(row.source, /^原断.*难成/);
            else A.match(row.source, /^历法推算/);
          }
          if (!show) {
            A.ok(!r.contrast?.some(row => row.source));
            continue;
          }
          A.deepEqual(
            r.contrast
              .filter(row => row.source.startsWith("原断"))
              .map(row => row.start.slice(0, 4)),
            ["2006", "2007", "2008"]
          );
          A.ok(
            r.contrast
              .filter(row => row.start >= "2009")
              .every(row => row.source.startsWith("历法推算"))
          );
        }
      }
    }
  }

  // W09 ¶4587–4608。另一局同看子年，原书针对北方选址的坎宫，
  // 年干所在坤宫克坎。不能将填实一律视为好转，也不能只看空亡宫。
  const site = chart("2007-04-15T09:41");
  A.deepEqual(site.pillars, ["丁亥", "甲辰", "己卯", "己巳"]);
  const north = branchPalace(yearBranch);
  A.equal(north, 1);
  A.equal(site.cells[north].void, false);
  A.equal(site.cells[north].pressure, true);
  A.equal(site.locate("丁"), 2);
  A.equal(relation(site.locate("丁"), north), "我克");
}

// W09 ¶3634–3669。问货物取时干，不是问夫妻哪一方。第一批有回报，
// 其余三批仅核后续翻宫路径，不把三次翻宫当作三个时间单位。
{
  const shipping = consult("2005-11-17T09:51", "goods", {
    ...front,
    trade: "single",
  });
  const { c } = shipping;
  A.deepEqual(c.pillars, ["乙酉", "丁亥", "乙巳", "辛巳"]);
  const goods = byRole(shipping, "单项产品");
  A.deepEqual(
    [goods.stem, goods.n, goods.base.void, goods.base.horse],
    ["辛", 6, false, true]
  );
  A.equal(byRole(shipping, "求测人").n, 4);
  // 原文 12 月 6 日来电称前一天启运，用正午核日支，不推定启运时辰。
  const [, month, day] = chart("2005-12-05T12:00").pillars;
  A.deepEqual([month[1], day[1]], ["亥", "亥"]);
  A.equal(branchPalace(day[1]), goods.n);
  const { future } = tracePalace(c, goods.stem).paths;
  A.deepEqual(
    future.map(path => path.map(move => move.n)),
    [[9, 8, 7]]
  );
  A.equal(branchPalace("子") + future[0][0].n, 10);
}
// W09 ¶3942–3961。此例的子年填实看本人，岗位虽空却不是本句的取期对象。
// 同为坎宫门迫，不能照搬另一例的北方选址结论。
{
  const rank = consult("2007-02-27T09:34", "rank", front);
  A.deepEqual(rank.c.pillars, ["丁亥", "壬寅", "壬辰", "乙巳"]);
  const self = byRole(rank, "求测人");
  const post = byRole(rank, "岗位");
  A.deepEqual(
    [self.stem, self.n, self.base.pressure, self.base.void],
    ["壬", 1, true, false]
  );
  A.deepEqual([post.stem, post.n, post.base.void], ["乙", 8, true]);
  A.equal(branchPalace("子"), self.n);
}

// W09 ¶3985–4014。原书另问接替者，按月干乙所在兑宫对照酉月。
// 只核月干落点，不把所有同级人员一律当作竞争者。
{
  const rank = consult("2007-05-14T09:36", "rank", front);
  A.deepEqual(rank.c.pillars, ["丁亥", "乙巳", "戊申", "丁巳"]);
  const peer = byRole(rank, "同级");
  A.deepEqual([peer.stem, peer.n], ["乙", 7]);
  A.equal(branchPalace("酉"), peer.n);
  A.notEqual(peer.n, byRole(rank, "求测人").n);
  A.notEqual(peer.n, byRole(rank, "岗位").n);
}

// W09 ¶4138–4158。与选址例同一天，不同时间和局。原文明列辰巳冲、戌亥填。
// 个案另称己落乾入墓，与第十讲现行口径不一致，不据此增设入墓规则。
{
  const rank = consult("2007-04-15T15:41", "rank", front);
  A.deepEqual(rank.c.pillars, ["丁亥", "甲辰", "己卯", "壬申"]);
  const self = byRole(rank, "求测人");
  A.deepEqual([self.stem, self.n, self.base.void], ["己", 6, true]);
  A(!self.marks.includes("入墓"));
  for (const b of ["辰", "巳"]) A.equal(branchPalace(b) + self.n, 10);
  for (const b of ["戌", "亥"]) A.equal(branchPalace(b), self.n);
}
// 角色来自本次问事登记，不从展示用的角色名猜身份。
{
  const evidence = (t, key, kind, unit = "month", extra = {}) => {
    const ps = consult(t, key, { ...front, ...extra }).data.timing;
    const p = ps.find(v => v.kind === kind);
    A.equal(p.topic, key);
    const result = timingWindows(t, p, { unit, direction: "future", count: 2 });
    return { ...result, notes: result.analysis.join(" ") };
  };
  const rankTime = "2006-03-17T20:45";
  const post = evidence(rankTime, "rank", "post");
  const boss = evidence(rankTime, "rank", "boss");
  A.deepEqual(post.fill, boss.fill);
  A.match(post.notes, /岗位.*同宫.*空亡.*马星/);
  A.match(boss.notes, /年干代表上级/);
  A.notEqual(post.notes, boss.notes);
  const self = evidence(rankTime, "rank", "self");
  A.doesNotMatch(self.notes, /岗位与平台|多个角色同宫|空亡|马星/);
  A.match(self.opposite[0].trigger, /冲动乾六宫/);
  const vacancy = evidence("2007-04-15T15:41", "rank", "self");
  A.deepEqual(
    vacancy.opposite.map(o => o.trigger),
    ["辰临巽四，冲实乾六宫", "巳临巽四，冲实乾六宫"]
  );
  A.deepEqual(
    vacancy.fill.map(o => o.trigger),
    ["戌填实乾六宫", "亥填实乾六宫"]
  );
  A.match(vacancy.notes, /原宫空亡/);
  A.doesNotMatch(vacancy.notes, /入墓/);
  const peer = evidence("2007-05-14T09:36", "rank", "peer");
  A.match(peer.notes, /接替者/);
  A.equal(peer.fill[0].trigger, "酉填实兑七宫");
  const loveTime = "2005-11-18T09:10";
  A.equal(
    evidence(loveTime, "love", "self", "year").opposite[0].trigger,
    "子临坎一，冲实离九宫"
  );
  A.match(evidence(loveTime, "love", "partner").notes, /另一方原宫/);
  const product = evidence("2005-11-17T09:51", "goods", "goods");
  A.match(product.notes, /原宫临马星.*亥月亥日/);
  A.doesNotMatch(product.notes, /空亡/);
  A.equal(
    consult(rankTime, "rank", { present: false }).data.timing.some(p =>
      ["peer", "boss"].includes(p.kind)
    ),
    false
  );
}
// W09 ¶1970–1974 的末支原文作“己”。此处仅找四干相符的实盘，
// 不认定为原例日期。男来问者、女预测师，面测与普通遥测的性别基准相反。
// 遥测和伴侣列依 ¶2794–2798、5094–5095 复算，非原例的直接回报。
{
  const time = "1945-05-09T09:10";
  const options = { unit: "year", direction: "future", count: 1 };
  A.equal(
    chart(time)
      .pillars.map(p => p[0])
      .join(""),
    "乙辛戊丁"
  );
  for (const [target, name, local, remote] of [
    ["father", "父亲", "庚乙", "乙庚"],
    ["mother", "母亲", "乙庚", "庚乙"],
    ["brother", "兄弟", "庚乙", "辛丙"],
    ["sister", "姐妹", "辛丙", "庚乙"],
    ["son", "儿子", "丙辛", "丁壬"],
    ["daughter", "女儿", "丁壬", "丙辛"],
    ["spouse", "配偶", "癸戊", "丙辛"],
  ])
    for (const present of [true, false])
      for (const targetPresent of [true, false]) {
        const {
          c,
          data: { timing },
          roles,
        } = consult(time, "love", {
          target,
          present,
          targetPresent,
          clientSex: "male",
          readerSex: "female",
        });
        A.deepEqual(
          timing.map(p => p.kind),
          ["self", "partner"]
        );
        A(timing[0].role.startsWith(name));
        A.equal(timing.map(p => p.stem).join(""), present ? local : remote);
        A.equal(timing[0].n, roles.focus.n);
        if (target === "spouse") A.equal(timing[1].stem, roles.client.stem);
        for (const p of timing) {
          const { fill, opposite } = timingWindows(time, p, options);
          A.equal(branchPalace(fill[0].branch), c.locate(p.stem));
          A.equal(branchPalace(opposite[0].branch), 10 - c.locate(p.stem));
        }
      }
  // 与 ¶3152 本人例同样满足原宫受生、空亡转宫与对方对冲。
  // 配偶代问仍以日干为取合起点，普通遥测本人仍为月干，两者均不套用。
  for (const [t, target, pillar] of [
    ["2005-02-07T09:10", "spouse", "日干"],
    ["2005-03-31T09:10", "sister", "月干"],
    ["2005-03-31T09:10", "daughter", "时干"],
    ["2005-07-25T09:10", "self", "月干"],
  ]) {
    const x = consult(t, "love", {
      target,
      present: target !== "self",
      targetPresent: true,
      clientSex: "male",
      readerSex: "male",
    });
    const [me, partner] = x.positions;
    A.equal(x.roles.focus.pillar, pillar);
    A.equal(me.reason, "空亡");
    A.equal(partner.base.void, false);
    A.equal(relation(me.n, partner.n), "生我");
    A.equal(me.dest + partner.n, 10);
    for (const p of x.data.timing) {
      const result = timingWindows(t, p, options);
      A.equal(p.loveContrast, undefined);
      A.equal(result.contrast, null);
      A.doesNotMatch(result.analysis.join(" "), /¶3152|¶3163/);
      A.doesNotMatch(result.opposite[0].trigger, /转宫后/);
    }
  }
}
console.log("六亲与配偶面遥测、到场组合28组，感情同形异人反例4组通过。");
console.log(
  "王氏应期七例盘面通过，含升迁多对象、感情、北方选址和外贸。仅核取用与冲填条件。"
);

// 原宫空马并见时，取期说明与候选都看冲实。同宫角色不重复计证。
for (const [key, time] of [
  ["rank", "2025-05-01T03:44"],
  ["love", "2025-05-01T03:44"],
  ["goods", "2025-05-02T03:44"],
  ["space", "2025-05-05T01:44"],
  ["job", "2025-05-01T03:44"],
]) {
  const { c, data } = consult(time, key, {
    ...front,
    seat: key === "space" ? "右后" : "",
  });
  const [p] = data.timing;
  A.ok(c.cells[p.n].void && c.cells[p.n].horse);
  const r = timingWindows(time, p, {
    unit: key === "job" ? "month" : "hour",
    direction: "past",
    count: 2,
  });
  A.doesNotMatch(r.analysis.join(""), /冲动/);
  A.match(r.analysis.join(""), /冲实/);
  A.ok(r.opposite.every(row => row.trigger.includes("冲实" + p.palace)));
  if (key === "rank") A.match(r.analysis.join(""), /多个角色同宫/);
}

// 面测座位另取原宫，冲填强弱、迟快仍看该宫，不借日干或转入宫。
for (const [time, seat, n, empty, horse] of [
  ["2025-05-05T01:44", "右后", 6, true, true],
  ["2028-04-04T11:30", "右后", 6, true, false],
  ["2028-04-04T11:30", "右前", 2, false, true],
  ["2028-04-04T11:30", "前", 9, false, false],
]) {
  const { c, data } = consult(time, "space", { ...front, seat });
  const [point] = data.timing;
  A.deepEqual([point.n, c.cells[n].void, c.cells[n].horse], [n, empty, horse]);
  const result = timingWindows(time, point, {
    unit: "hour",
    direction: "future",
    count: 2,
  });
  const text = result.analysis.join("");
  A.match(text, /填实的提示较强，对宫冲[实动]的提示较弱/);
  A.equal(text.includes("迟象"), empty);
  A.equal(text.includes("马星"), horse);
  A.equal(text.includes("冲实"), empty);
  A.equal(text.includes("冲动"), !empty);
  A.doesNotMatch(text, /undefined|null|会议实方为/);
  A.ok(
    result.opposite.every(x =>
      x.trigger.endsWith((empty ? "冲实" : "冲动") + point.palace + "宫")
    )
  );
}

// W22 ¶1168–1169、W15 ¶2000–2001。全局快慢与原宫空马并列，不换原宫或尺度。
for (const [key, time, pace, signal] of [
  ["rank", "2029-12-30T20:00", "全伏吟，事情进展偏慢", "马星"],
  ["love", "2030-05-28T16:00", "全反吟，事情进展偏快", "空亡"],
  ["goods", "2030-03-29T16:00", "全反吟，事情进展偏快", "空亡"],
  ["job", "2029-12-30T20:00", "全伏吟，事情进展偏慢", "马星"],
  ["money", "2030-02-03T06:00", "全反吟，事情进展偏快", "资金"],
  ["space", "2030-01-06T18:00", "全伏吟，事情进展偏慢", "马星"],
]) {
  const { data } = consult(time, key, {
    ...front,
    moneyMode: "business",
    seat: "右后",
    trade: "single",
  });
  const [p] = data.timing;
  for (const direction of ["past", "future"]) {
    const unit = key === "job" ? "month" : "year";
    const z = timingWindows(time, p, { unit, direction, count: 1 });
    const notes = z.analysis.join("");
    A.equal(notes.split(pace).length, 2);
    A.ok(notes.includes(signal));
    A.equal(z.unit, unit);
    A.equal(branchPalace(z.fill[0].branch), p.n);
    A.equal(branchPalace(z.opposite[0].branch), 10 - p.n);
  }
}
// 单星、单门及星门相反时不套用整局判断。
for (const time of [
  "2029-12-27T04:00",
  "2029-12-27T10:00",
  "2029-12-28T20:00",
  "2029-12-31T22:00",
  "2029-12-31T14:00",
  "2030-01-09T06:00",
]) {
  const p = consult(time, "rank", front).data.timing[0];
  const z = timingWindows(time, p, {
    unit: "year",
    direction: "future",
    count: 1,
  });
  A.doesNotMatch(z.analysis.join(""), /全[伏反]吟/);
}

// W09 ¶3477、3485。职级问的是当事人，不能借来问者、上级或岗位的空亡替代。
for (const [time, clientEmpty, childEmpty] of [
  ["2033-01-01T10:00", false, true],
  ["2033-01-02T00:00", true, false],
]) {
  for (const target of ["self", "daughter"])
    for (const targetPresent of [true, false]) {
      const opts = { ...front, target, clientSex: "male", targetPresent };
      const { data, roles } = consult(time, "rank", opts);
      A.equal(roles.client.base.void, clientEmpty);
      A.equal(
        roles.focus.base.void,
        target === "self" ? clientEmpty : childEmpty
      );
      for (const p of data.timing) {
        const v = timingWindows(time, p, {
          unit: "year",
          direction: "future",
          count: 2,
        });
        const active = p.kind === "self" && roles.focus.base.void;
        A.equal(v.analysis.join("").includes("在职状态"), active);
        if (active) {
          A.equal(p.n, roles.focus.n);
          A.match(v.analysis.join(""), /不能.*升职/);
        }
      }
      const job = consult(time, "job", opts).data.timing[0];
      A.doesNotMatch(
        timingWindows(time, job, {
          unit: "month",
          direction: "future",
          count: 2,
        }).analysis.join(""),
        /在职状态/
      );
    }
}

// W09 ¶4546–4571，问当年，另提次年职权。原例未指明哪次冲，也没有升职回访。
{
  const time = "2007-04-01T11:57";
  const q = { unit: "year", direction: "future", count: 2 };
  const hit = (t, opts = {}, key = "rank") =>
    consult(t, key, { ...front, ...opts });
  const { c, data } = hit(time);
  A.deepEqual(c.pillars, ["丁亥", "癸卯", "乙丑", "壬午"]);
  A.deepEqual(
    [c.cells[9].god, data.timing[0].n, data.timing[1].n],
    ["太阴", 9, 1]
  );
  const [self, ...others] = data.timing;
  const y = timingWindows(time, self, q);
  A.deepEqual(
    y.opposite.map(p => p.pillar),
    ["戊子", "庚子"]
  );
  A.match(y.analysis.join(""), /太阴被冲.*2007.*2008.*未指明/);
  // 主事者与本人亲问同取日干，保留离九的冲填，不套用职级书例。
  for (const householder of ["wife", "husband"]) {
    const [owner] = hit(time, { householder }).data.timing;
    const home = timingWindows(time, owner, q);
    A.equal(owner.n, self.n);
    A.equal(owner.stem, self.stem);
    A.deepEqual(home.fill, y.fill);
    A.deepEqual(home.opposite, y.opposite);
    A.deepEqual(home.hourClash, y.hourClash);
    A.doesNotMatch(home.analysis.join(""), /太阴被冲/);
  }
  A.doesNotMatch(JSON.stringify(y.opposite), /提职|升职|权力/);
  for (const p of others)
    A.doesNotMatch(timingWindows(time, p, q).analysis.join(""), /太阴被冲/);
  for (const unit of ["month", "day", "hour"])
    A.doesNotMatch(
      timingWindows(time, self, { ...q, unit }).analysis.join(""),
      /太阴被冲/
    );
  for (const [t, opts] of [
    [time, { relation: "solo" }],
    [time, { present: false }],
    ["2033-01-24T16:00", {}],
    ["2033-01-08T12:00", { target: "daughter", clientSex: "male" }],
    ["2033-01-04T20:00", {}],
  ]) {
    const p = hit(t, opts).data.timing[0];
    A.doesNotMatch(timingWindows(t, p, q).analysis.join(""), /太阴被冲/);
  }
}

// 同盘两原宫相对，一边的填与另一边的冲是同一段，角色与回查位置仍分开。
for (const [time, key, a, b] of [
  ["2007-04-01T11:57", "rank", "self", "post"],
  ["2035-01-01T18:00", "rank", "post", "peer"],
  ["2035-01-01T16:00", "love", "self", "partner"],
]) {
  const pts = consult(time, key, front).data.timing;
  const [first, second] = [a, b].map(k => pts.find(p => p.kind === k));
  A.equal(first.n + second.n, 10);
  for (const unit of ["year", "month", "day", "hour"]) {
    const q = { unit, direction: "future", count: 2 };
    const [r, s] = [first, second].map(p => timingWindows(time, p, q));
    const spans = rows => rows.map(z => [z.start, z.endExclusive, z.current]);
    A.deepEqual(spans(r.fill), spans(s.opposite));
    A.deepEqual(spans(r.opposite), spans(s.fill));
    for (const z of [r, s]) A.match(z.analysis.join(""), /对宫另有.*同一时段/);
  }
}
{
  const t = "2005-11-18T09:10";
  for (const p of consult(t, "love", front).data.timing) {
    const v = timingWindows(t, p, {
      unit: "year",
      direction: "future",
      count: 2,
    });
    A.ok(v.opposite.every(x => v.contrast.some(y => x.start === y.start)));
    A.match(v.analysis.join(""), /两人流年对照.*重复/);
    A.doesNotMatch(v.analysis.join(""), /对宫另有/);
  }
}
// 岗位宫受限只提示该角色，天地主寄与值符甲同查。乾六地丙入墓，天地壬不入墓。
for (const [time, expected, layers] of [
  ["2035-01-01T00:00", "庚击刑"],
  ["2035-01-01T02:00", "甲入墓"],
  ["2035-01-02T18:00", "辛击刑"],
  ["2035-01-02T12:00", "丙入墓", ["戊", "丙"]],
  ["2035-01-02T00:00", "", ["壬", "壬"]],
]) {
  const { c, data } = consult(time, "rank", front);
  const pts = data.timing;
  const p = pts.find(x => x.kind === "post");
  if (layers) {
    A.equal(p.n, 6);
    A.deepEqual([c.cells[p.n].sky, c.cells[p.n].ground], layers);
  }
  const read = x =>
    timingWindows(time, x, {
      unit: "month",
      direction: "past",
      count: 1,
    }).analysis.join("");
  A.equal(read(p).includes("岗位原宫受限"), !!expected);
  if (expected) A.ok(read(p).includes(expected));
  else A.doesNotMatch(read(p), /丙入墓/);
  for (const q of pts.filter(x => x !== p))
    A.doesNotMatch(read(q), /岗位原宫受限/);
}

// W21 ¶1285–1306（W12 ¶908 同文）。子月只确认当时的状况，丑寅月未见回访记录。
// 双方原宫冲填不含这三支。不可从选定结果反推取期对象，或另加三个月。
{
  const t = "2005-12-27T09:17";
  const r = consult(t, "love", front);
  A.deepEqual(
    r.positions.map(p => [p.n, p.dest]),
    [
      [4, 4],
      [6, 6],
    ]
  );
  for (const p of r.data.timing) {
    const options = { direction: "future", count: 2 };
    const z = timingWindows(t, p, { unit: "month", ...options });
    A.equal(z.current.pillar, "戊子");
    A.deepEqual(
      z.fill.map(v => v.branch),
      p.n === 4 ? ["辰", "巳"] : ["戌", "亥"]
    );
    A.deepEqual(
      z.opposite.map(v => v.branch),
      p.n === 4 ? ["戌", "亥"] : ["辰", "巳"]
    );
    A.match(z.analysis.join(""), /不能排除其他月份/);
    A.doesNotMatch(
      timingWindows(t, p, { unit: "year", ...options }).analysis.join(""),
      /不能排除其他月份/
    );
  }
}
