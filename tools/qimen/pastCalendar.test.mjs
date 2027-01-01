import A from "node:assert/strict";
import { test } from "node:test";
import { consult, healthHour, route } from "./read.mjs";
import { manualChart } from "./chart.mjs";
import { pastCalendar } from "./pastCalendar.mjs";
import { lichunOfYear } from "../../shared/bazi/solarTerms.ts";
import { monthSpanOf } from "../../shared/bazi/timing.ts";

const time = "2007-03-17T11:48";
const ask = (opts = {}, when = time) =>
  consult(when, "health", {
    target: "mother",
    present: true,
    clientSex: "female",
    ...opts,
  });
test("W09 ¶2591–2611 时戊震空近转离。异问法按所问人在场分近远，年月不移", () => {
  const t = "2007-07-07T16:14";
  for (const [options, origin, dest] of [
    [{ present: true }, 4, 9],
    [{ present: false }, 7, 8],
    [
      {
        present: true,
        target: "mother",
        clientSex: "female",
        targetPresent: false,
      },
      4,
      8,
    ],
    [
      {
        present: false,
        target: "mother",
        readerSex: "female",
        targetPresent: true,
      },
      4,
      9,
    ],
  ]) {
    const r = consult(t, "health", options);
    const focus = r.roles.focus;
    const h = healthHour(r.c, focus);
    const turn = route(r.c, h.n, focus.present);
    A.deepEqual(
      [focus.n, h.n, h.label, turn.dest],
      [origin, 3, "时干戊", dest]
    );
    A.equal(turn.reason, "空亡");
    A.equal(r.c.cells[dest].void, dest === 8);
    const [year] = pastCalendar(r, "year", dest === 8 ? "1997" : "2002");
    A.deepEqual(
      year.places.map(p => [p.n, p.relation]),
      [[dest, "在别宫"]]
    );
  }
});

test("W09 ¶2666–2693 问母，壬在艮，未申在坤。历法定位不对照病情", () => {
  const r = ask(),
    {
      c,
      roles: { focus },
    } = r;
  A.deepEqual(c.pillars, ["丁亥", "癸卯", "庚戌", "壬午"]);
  A.deepEqual([c.ju, c.dun, c.chief, c.gate], [3, "阳", 7, 3]);
  // W09 ¶2670–2684 南上北下，按原图逐宫读主寄、星门、神和旬空。
  A.deepEqual(
    [4, 9, 2, 3, 7, 8, 1, 6].map(n => {
      const x = c.cells[n];
      return x.god + x.star + x.sky + x.door + x.ground + (x.void ? "空" : "");
    }),
    [
      "玄武蓬丙景己",
      "九地任癸死丁",
      "九天冲戊惊乙庚空",
      "白虎心辛杜戊",
      "值符辅己开壬空",
      "六合柱壬伤癸",
      "太阴芮乙庚生丙",
      "腾蛇英丁休辛",
    ]
  );
  A.deepEqual(
    [
      focus.stem,
      focus.n,
      c.locate("壬"),
      c.cells[8].door,
      c.cells[8].star,
      c.cells[8].pressure,
    ],
    ["壬", 8, 8, "伤", "柱", true]
  );
  A.equal(r.data.timing, undefined);
  for (const [year, stem] of [
    ["2003", "癸未"],
    ["2004", "甲申"],
  ]) {
    const [v] = pastCalendar(r, "year", year);
    A.equal(v.pillar, stem);
    A.deepEqual(v.places, [
      { n: 2, labels: ["年支" + stem[1]], relation: "对宫相冲" },
    ]);
  }
  A.equal(
    pastCalendar(ask({ target: "father" }), "year", "2004")[0].places[0]
      .relation,
    "在别宫"
  );
  // 下例仅测年月同宫，不把两条原文拼成日期。
  const [before, after] = pastCalendar(r, "month", "2004-07");
  A.equal(before.end, after.start);
  A.deepEqual([before.month, after.month], ["庚午", "辛未"]);
  A.deepEqual(after.places, [
    { n: 2, labels: ["年支申", "月支未"], relation: "对宫相冲" },
  ]);
  const [a, b] = pastCalendar(r, "month", "2005-02");
  A.equal(a.end, b.start);
  A.equal(a.end, Math.ceil(lichunOfYear(2005) / 1000) * 1000);
  A.deepEqual([a.pillar, b.pillar], ["甲申", "乙酉"]);
});
test("代问按实取干分同干、寄干同宫和分宫，不拿转入宫代替原宫", () => {
  for (const method of ["yinpan", "chaibu", "zhirun"]) {
    const son = ask({ target: "son", method });
    const orig = son.positions[0],
      h = son.c.locate("壬");
    A.equal(orig.stem, "癸");
    A.ok(
      son.detail.includes("儿子由时干壬换取癸，原在" + orig.base.name + "宫。")
    );
    A.ok(
      son.detail.includes(
        orig.n === h
          ? "与时干壬异干同宫"
          : "时干壬在" + son.c.cells[h].name + "宫"
      )
    );
    A.equal(son.data.timing, undefined);
  }
  A.match(ask().detail, /母亲由年干丁换取壬，原在艮八宫。与时干壬同宫/);
  A.match(
    ask({ target: "brother" }, "2026-02-01T08:00").detail,
    /己，原在坎一宫。与时干壬异干同宫/
  );
  const r = ask(
    { target: "daughter", targetPresent: false },
    "2026-02-11T14:00"
  );
  A.deepEqual(
    [r.positions[0].n, r.positions[0].dest, r.c.locate("乙")],
    [4, 2, 2]
  );
  A.match(r.detail, /甲随值符，原在巽四宫。时干乙在坤二宫/);
  A.equal(pastCalendar(r, "year", "2004")[0].places[0].relation, "在别宫");
  const mixed = { ...ask(), positions: ask({ target: "son" }).positions };
  A.throws(() => pastCalendar(mixed, "year", "2004"), /问事原盘/);
});
test("只查问时与当前时刻以前的完整时段，校验越界、方法与题型", t => {
  const r = ask();
  for (const [unit, value] of [
    ["year", "2007"],
    ["year", "2008"],
    ["year", "1900"],
    ["month", "2007-03"],
    ["month", "2007-13"],
    ["year", "2003.5"],
    ["year", 2003],
    ["time", "2004"],
  ])
    A.throws(() => pastCalendar(r, unit, value));
  A.equal(pastCalendar(r, "month", "2007-02").length, 2);
  for (const x of [
    ask({ method: "chaibu" }),
    ask({ method: "zhirun" }),
    consult(time, "study", { present: true }),
    { ...r, c: manualChart(time, 2) },
    { ...r, c: { ...r.c, purpose: "birth" } },
  ])
    A.throws(() => pastCalendar(x, "year", "2004"), /问事原盘/);
  t.mock.method(Date, "now", () => Date.parse("2004-08-01T00:00:00+08:00"));
  A.throws(() => pastCalendar(r, "month", "2004-08"), /已经结束/);
  A.throws(() => pastCalendar(r, "year", "2004"), /已经结束/);
  A.equal(pastCalendar(r, "month", "2004-07").length, 2);
});
test("八身份面遥测，原宫不跟近远空或转宫变化，十二宫支逐年核对", () => {
  let shifted = 0,
    count = 0;
  for (const target of [
    "self",
    "son",
    "daughter",
    "father",
    "mother",
    "brother",
    "sister",
    "spouse",
  ])
    for (const present of [true, false])
      for (const sex of ["male", "female"])
        for (const targetPresent of [true, false]) {
          const r = ask({
            target,
            present,
            clientSex: present ? sex : undefined,
            readerSex: present ? undefined : sex,
            targetPresent,
          });
          const orig = r.positions[0],
            snapshot = JSON.stringify(r);
          if (orig.n !== orig.dest) shifted++;
          for (let y = 1994; y <= 2005; y++) {
            const [point] = pastCalendar(r, "year", String(y));
            const n = [1, 8, 8, 3, 4, 4, 9, 2, 2, 7, 6, 6][(y - 4) % 12];
            A.equal(point.places[0].n, n);
            A.equal(
              point.places[0].relation,
              n === orig.n
                ? "本宫填实"
                : n + orig.n === 10
                  ? "对宫相冲"
                  : "在别宫"
            );
            count++;
          }
          A.equal(JSON.stringify(r), snapshot);
        }
  A.ok(shifted > 0);
  A.equal(count, 768);
});
test("W14 与 W21 问母异时同盘。已知丁丑年只作地盘对读，天盘关系仍在别宫", () => {
  for (const minute of ["34", "39"]) {
    const t = "2005-12-28T19:" + minute;
    const r = ask({}, t);
    A.deepEqual(r.c.pillars, ["乙酉", "戊子", "丙戌", "戊戌"]);
    A.deepEqual([r.c.dun, r.c.ju, r.c.chief, r.c.gate], ["阳", 6, 6, 4]);
    A.deepEqual(
      [r.roles.focus.stem, r.roles.focus.n, r.c.cells[8].ground],
      ["庚", 9, "庚"]
    );
    const [v] = pastCalendar(r, "year", "1997");
    A.equal(v.pillar, "丁丑");
    A.deepEqual(v.places, [{ n: 8, labels: ["年支丑"], relation: "在别宫" }]);
    A.equal(r.data.timing, undefined);
  }
});
test("同干同宫也不混用他人、别盘和别法。只核问前的年月", () => {
  const r = ask();
  const other = ask({ target: "daughter" });
  A.deepEqual([other.roles.focus.stem, other.roles.focus.n], ["壬", 8]);
  for (const k of ["c", "roles", "positions", "data"])
    A.throws(
      () => pastCalendar({ ...r, [k]: other[k] }, "year", "2004"),
      /问事原盘/
    );
  A.throws(
    () => pastCalendar({ ...r, method: "chaibu" }, "year", "2004"),
    /问事原盘/
  );
  const a = ask({}, "2005-12-28T19:34"),
    b = ask({}, "2005-12-28T19:39");
  A.throws(() => pastCalendar({ ...a, c: b.c }, "year", "1997"), /问事原盘/);
  for (const month of ["2007-04", "2007-07"])
    A.throws(() => pastCalendar(r, "month", month), /已经结束/);
});
test("既往记录只用原问时排盘，不能把自选局去标或移用来人与预测师", () => {
  const r = ask(),
    other = ask();
  const c = { ...manualChart(time, 4), manual: false };
  const move = p => {
    const n = c.locate(p.stem);
    return { ...p, n, base: c.cells[n] };
  };
  const focus = move(r.roles.focus);
  // 原阳三壬在艮，换到阳四会在坤，把2004申年的对宫误记为同宫。
  A.deepEqual([r.c.ju, r.roles.focus.n, focus.n], [3, 8, 2]);
  const rebound = {
    ...r,
    c,
    roles: {
      ...r.roles,
      focus,
      client: move(r.roles.client),
      reader: move(r.roles.reader),
    },
    positions: [move(r.positions[0])],
  };
  for (const x of [
    rebound,
    { ...r, c: { ...r.c, time: "2008-03-17T11:48" } },
    { ...r, c: { ...r.c, ju: 4 } },
    {
      ...r,
      c: {
        ...r.c,
        cells: {
          ...r.c.cells,
          4: { ...r.c.cells[4], void: !r.c.cells[4].void },
        },
      },
    },
  ])
    A.throws(() => pastCalendar(x, "year", "2004"), /盘面与原问时间不符/);
  for (const key of ["reader", "client"]) {
    const roles = { ...r.roles, [key]: other.roles[key] };
    A.throws(() => pastCalendar({ ...r, roles }, "jie", "2004-申"), /问事原盘/);
  }
  const fake = { ...r.c, locate: () => A.fail("不能调用外部定位") };
  A.deepEqual(
    pastCalendar({ ...r, c: fake }, "month", "2004-08"),
    pastCalendar(r, "month", "2004-08")
  );
  for (const relation of ["solo", "senior"]) {
    const valid = ask({ relation, target: "self" });
    A.equal(valid.roles.reader.n, null);
    A.equal(pastCalendar(valid, "ago", "3")[0].pillar, "甲申");
  }
});

test("父母同取年干时，不接受在原记录内调换所问人的干与原宫", () => {
  const parent = target =>
    ask(
      { relation: "senior", target, targetPresent: false },
      "2009-05-04T09:08"
    );
  const father = parent("father"),
    mother = parent("mother");
  const yearly = r => pastCalendar(r, "year", "1991")[0].places[0].relation;
  A.equal(yearly(father), "本宫填实");
  A.equal(yearly(mother), "在别宫");
  const { stem, n } = mother.roles.focus;
  A.deepEqual(
    [father.roles.focus.stem, father.roles.focus.n, stem, n],
    ["甲", 2, "己", 6]
  );
  for (const p of [father.roles.focus, father.positions[0]])
    Object.assign(p, { stem, n, base: father.c.cells[n] });
  for (const [unit, value] of [
    ["year", "1991"],
    ["ago", "18"],
    ["month", "1991-07"],
    ["jie", "1991-未"],
  ])
    A.throws(() => pastCalendar(father, unit, value), /问事原盘/);
  A.equal(yearly(mother), "在别宫");
});

test("既往原例不借同宫异干、其他柱或另一问法的取人结果", () => {
  const r = ask({ target: "brother" }, "2026-02-01T08:00");
  const hour = r.c.pillars[3][0];
  A.equal(r.roles.focus.n, r.c.locate(hour));
  A.notEqual(r.roles.focus.stem, hour);
  r.roles.focus.stem = r.positions[0].stem = hour;
  A.throws(() => pastCalendar(r, "year", "2004"), /问事原盘/);
  for (const change of [
    roles => (roles.focus.pillar = "月干"),
    roles => (roles.client.pillar = "时干"),
    roles => (roles.reader.pillar = "日干"),
    roles => (roles.mode = "遥测"),
    roles => Object.assign(roles.reader, roles.client),
    roles => Object.assign(roles.client, roles.reader),
  ]) {
    const sample = ask();
    change(sample.roles);
    A.throws(() => pastCalendar(sample, "year", "2004"), /问事原盘/);
  }
});

test("月末同盘只认本次问时，不能改动一秒提前查完整公历月", () => {
  const last = ask({}, "2007-03-31T23:59:59");
  const next = ask({}, "2007-04-01T00:00:00");
  const march = r => pastCalendar(r, "month", "2007-03");
  A.deepEqual(last.c.pillars, next.c.pillars);
  A.deepEqual(last.c.cells, next.c.cells);
  A.throws(() => march(last), /已经结束/);
  A.equal(march(next).length, 2);
  A.throws(() => march({ ...next, data: last.data }), /问事原盘/);
  last.c.time = next.c.time;
  A.throws(() => march(last), /问事原盘/);
  A.equal(march(next).length, 2);
});

test("夫妻均在场，核实主事者本人或配偶，不混用另一人的选项", () => {
  for (const householder of ["husband", "wife"])
    for (const target of ["self", "spouse"]) {
      const r = ask({
        target,
        targetPresent: true,
        householder,
        clientSex: undefined,
      });
      A.equal(pastCalendar(r, "year", "2004")[0].pillar, "甲申");
      const data = { ...r.data, target: target === "self" ? "spouse" : "self" };
      A.throws(() => pastCalendar({ ...r, data }, "year", "2004"), /问事原盘/);
    }
});

test("W14 ¶701–722 本人面问，已知往事若按公历月份复核，跨节两段均保留", () => {
  // 《奇门实战案例精选》第5–6页只记癸未时，纸图中格空、兑外乙。
  // W14 表头记14:33，中格己、兑外辛。原文未明所述月份的历法与取期步骤。
  const at = "2006-06-05T14:33";
  const self = method => consult(at, "health", { present: true, method });
  const r = self("yinpan");
  A.deepEqual(r.c.pillars, ["丙戌", "癸巳", "乙丑", "癸未"]);
  A.deepEqual(
    [r.c.ju, r.roles.focus.stem, r.roles.focus.n, r.c.locate("癸")],
    [7, "乙", 1, 4]
  );
  A.equal(r.data.timing, undefined);
  const original = JSON.stringify(r.c);
  for (const [value, year, first, second, locations] of [
    ["2002-06", "壬午", "乙巳", "丙午", [[9, 4], [9]]],
    [
      "2005-06",
      "乙酉",
      "辛巳",
      "壬午",
      [
        [7, 4],
        [7, 9],
      ],
    ],
    [
      "2005-11",
      "乙酉",
      "丙戌",
      "丁亥",
      [
        [7, 6],
        [7, 6],
      ],
    ],
  ]) {
    const parts = pastCalendar(r, "month", value);
    A.deepEqual(
      parts.map(v => [v.pillar, v.month]),
      [
        [year, first],
        [year, second],
      ]
    );
    A.equal(parts[0].end, parts[1].start);
    A.deepEqual(
      parts.map(v => v.places.map(p => p.n)),
      locations
    );
    for (const part of parts) {
      A.deepEqual(
        part.places.flatMap(p => p.labels),
        ["年支" + year[1], "月支" + part.month[1]]
      );
      for (const p of part.places)
        A.equal(p.relation, p.n === 9 ? "对宫相冲" : "在别宫");
    }
  }
  A.equal(JSON.stringify(r.c), original);
  for (const [method, ju] of [
    ["chaibu", 5],
    ["zhirun", 6],
  ]) {
    const other = self(method);
    A.equal(other.c.ju, ju);
    A.throws(() => pastCalendar(other, "month", "2005-06"), /问事原盘/);
  }
});

test("W09 ¶1970–1974、2397 单问平辈朋友，按月干辨人，近远不改既往原宫", () => {
  // 原例下排末字作己，只比四干。以下为另排的对照盘。
  const time = "1945-05-09T10:00";
  const call = (target, extra = {}, at = time) =>
    ask({ target, clientSex: "male", ...extra }, at);
  const woman = call("friendFemale");
  A.equal(woman.c.pillars.map(p => p[0]).join(""), "乙辛戊丁");
  A.match(woman.ref, /1970–1974.*2397/);
  for (const [result, stem, n, dest] of [
    [woman, "辛", 1, 2],
    [call("friendFemale", { targetPresent: false }), "辛", 1, 7],
    [call("friendMale"), "庚", 7, 7],
    [call("friendFemale", { clientSex: "female" }), "庚", 7, 7],
    [call("friendMale", {}, "2005-05-24T10:00"), "庚", 8, 3],
    [
      call("friendMale", { targetPresent: false }, "2005-05-24T10:00"),
      "庚",
      8,
      6,
    ],
  ]) {
    const p = result.positions[0];
    A.deepEqual([p.stem, p.n, p.dest], [stem, n, dest]);
    A.equal(result.roles.focus.pillar, "月干");
    A.equal(result.data.timing, undefined);
    A.equal(result.roles.client.stem, "戊");
  }
  const back = r => pastCalendar(r, "year", "1936");
  A.equal(back(woman)[0].places[0].relation, "本宫填实");
  A.deepEqual(
    back(woman),
    back(call("friendFemale", { targetPresent: false }))
  );
  A.throws(
    () => back({ ...woman, data: { ...woman.data, target: "sister" } }),
    /原盘/
  );
  A.throws(() => pastCalendar(woman, "year", "1945"), /已经结束/);
  const remote = call("friendFemale", { present: false, readerSex: "male" });
  A.deepEqual(
    [
      remote.roles.client.stem,
      remote.roles.reader.stem,
      remote.roles.focus.stem,
    ],
    ["辛", "戊", "辛"]
  );
  A.match(remote.warnings.join(""), /年命/);
  A.throws(() => call("friendFemale", { relation: "solo" }));
  A.throws(() => call("friendMale", { clientSex: undefined }));
  A.throws(() =>
    consult(time, "money", {
      target: "friendMale",
      present: true,
      clientSex: "male",
    })
  );
});

test("已知节月保留完整两端，公历月份、子丑跨年与同宫标记分开", () => {
  const r = ask();
  const [part] = pastCalendar(r, "jie", "2004-未");
  const [a, b] = pastCalendar(r, "month", "2004-07");
  A.deepEqual(
    [part.pillar, part.month, part.startJie, part.endJie],
    ["甲申", "辛未", "小暑", "立秋"]
  );
  A.equal(part.start, monthSpanOf(2004, 6).start);
  A.equal(part.end, monthSpanOf(2004, 7).start);
  A.ok(a.start < part.start && b.end < part.end);
  A.deepEqual(part.places, [
    { n: 2, labels: ["年支申", "月支未"], relation: "对宫相冲" },
  ]);
  const [zi] = pastCalendar(r, "jie", "2004-子");
  const [chou] = pastCalendar(r, "jie", "2004-丑");
  A.deepEqual(
    [zi.pillar, zi.month, chou.pillar, chou.month],
    ["甲申", "丙子", "甲申", "丁丑"]
  );
  A.equal(zi.end, chou.start);
  A.equal(chou.end, lichunOfYear(2005));
  for (const malformed of [
    "",
    null,
    "2004-",
    "2004-午月",
    "2004-07",
    "2004-闰",
    "1900-午",
    "2100-卯",
  ])
    A.throws(() => pastCalendar(r, "jie", malformed));
});

test("已知节月须在问时及当前时刻均已结束，两重边界独立", t => {
  const end = monthSpanOf(2007, 1).end;
  const before = ask({}, "2007-03-06T07:17:59"),
    after = ask({}, "2007-03-06T07:18:00");
  A.throws(() => pastCalendar(before, "jie", "2007-寅"), /已经结束/);
  A.equal(pastCalendar(after, "jie", "2007-寅")[0].end, end);
  A.throws(() => pastCalendar(after, "jie", "2007-卯"), /已经结束/);
  A.throws(() => pastCalendar(after, "year", "2007"), /已经结束/);
  const past = ask({ targetPresent: false }, "2007-07-07T16:14");
  const other = ask({ targetPresent: true }, "2007-07-07T16:14");
  A.deepEqual(
    pastCalendar(past, "jie", "2007-寅"),
    pastCalendar(other, "jie", "2007-寅")
  );
  A.throws(
    () => pastCalendar({ ...other, roles: past.roles }, "jie", "2007-寅"),
    /问事原盘/
  );
  let now = end - 1;
  t.mock.method(Date, "now", () => now);
  A.throws(() => pastCalendar(after, "jie", "2007-寅"), /已经结束/);
  now = end;
  A.equal(pastCalendar(after, "jie", "2007-寅")[0].end, end);
  A.throws(() => pastCalendar(before, "jie", "2007-寅"), /已经结束/);
});

test("相隔立春年区分问时和回溯年份越界，首个完整年仍可核对", () => {
  const at = (year, sec) => {
    const spring = Math.ceil(lichunOfYear(year) / 1000) * 1000;
    const bj = new Date(spring + sec * 1000 + 28800000);
    return ask({}, bj.toISOString().slice(0, 19));
  };
  const earlier = /回溯年份早于 1901 年立春/;
  A.throws(
    () => pastCalendar(at(1901, -1), "ago", "1"),
    /问时早于 1901 年立春/
  );
  A.throws(() => pastCalendar(at(1901, 0), "ago", "1"), earlier);
  A.throws(() => pastCalendar(at(1902, -1), "ago", "1"), earlier);
  const first = at(1902, 0);
  A.deepEqual(
    pastCalendar(first, "ago", "1"),
    pastCalendar(first, "year", "1901")
  );
  A.throws(() => pastCalendar(first, "ago", "2"), earlier);
  A.throws(() => pastCalendar(first, "year", "1900"), /1901 至 2099/);
});

test("相隔立春年按原问秒位换年，只核已结束的年份", t => {
  const spring = Math.ceil(lichunOfYear(2006) / 1000) * 1000;
  for (const [offset, expected] of [
    [-1000, "1999"],
    [0, "2000"],
  ]) {
    const r = ask(
      {},
      new Date(spring + offset + 28800000).toISOString().slice(0, 19)
    );
    A.deepEqual(pastCalendar(r, "ago", "6"), pastCalendar(r, "year", expected));
  }
  const r = ask({ target: "son", clientSex: "male" }, "2006-05-14T14:08");
  A.equal(pastCalendar(r, "ago", "6")[0].places[0].relation, "在别宫");
  A.equal(pastCalendar(r, "ago", "7")[0].places[0].relation, "对宫相冲");
  for (const value of ["0", "-6", "6.5", "06", "2006", "106", "", 6])
    A.throws(() => pastCalendar(r, "ago", value));
  t.mock.method(Date, "now", () => Date.parse("2000-07-01T00:00:00+08:00"));
  A.throws(() => pastCalendar(r, "ago", "6"), /已经结束/);
});

test("女面问母，同在艮宫时只并列给定范围内已结束的未、申年", () => {
  for (const t of [
    time,
    "2018-01-08T12:00",
    "2018-01-16T20:00",
    "2018-01-18T00:00",
  ]) {
    for (const targetPresent of [true, false]) {
      const r = ask({ targetPresent }, t);
      A.equal(r.roles.focus.n, 8);
      A.equal(healthHour(r.c, r.roles.focus).n, 8);
      if (t === "2018-01-18T00:00")
        A.notEqual(r.roles.focus.stem, r.c.pillars[3][0]);
      if (t === "2018-01-16T20:00") A.ok(r.c.cells[8].void);
      const list = pastCalendar(r, "range", "2002-2005");
      A.deepEqual(
        list.map(v => v.pillar),
        ["癸未", "甲申"]
      );
      for (const [i, entry] of list.entries()) {
        A.deepEqual(entry, pastCalendar(r, "year", String(2003 + i))[0]);
        A.equal(entry.month, undefined);
        A.equal(entry.places[0].relation, "对宫相冲");
      }
      A.equal(r.data.timing, undefined);
    }
  }
  const r = ask();
  const years = value => pastCalendar(r, "range", value).map(v => v.pillar);
  A.deepEqual(years("1991-2004"), ["辛未", "壬申", "癸未", "甲申"]);
  A.deepEqual(years("2003-2003"), ["癸未"]);
  A.deepEqual(years("2004-2006"), ["甲申"]);
  A.deepEqual(years("2005-2006"), []);
  for (const v of [
    "2005-2002",
    "2002-200",
    "2002-",
    "2002-2e03",
    "1900-2005",
    "2100-2100",
    2003,
    null,
  ])
    A.throws(() => years(v), /立春年/);
  // 非候选年也须已结束，不能先过滤再校验。
  A.throws(() => years("2002-2007"), /已经结束/);
});

test("母亲和时干不能互代，男面问、遥测、自占及错人错盘不借既往区间", () => {
  const check = r => pastCalendar(r, "range", "2002-2005");
  const male = ask({ clientSex: "male" }, "2018-01-04T20:00");
  A.equal(male.roles.focus.n, 8);
  A.equal(healthHour(male.c, male.roles.focus).n, 8);
  for (const r of [
    male,
    ask({ target: "daughter" }),
    ask({ target: "father", clientSex: "male" }),
    ask({ relation: "solo" }),
    ask({ present: false, readerSex: "female" }),
    ask({}, "2018-01-01T04:00"),
    ask({}, "2018-01-03T00:00"),
    ask({}, "2005-12-28T19:39"),
  ]) {
    A.throws(() => check(r), /女.*面问母亲/);
  }
  const r = ask();
  A.throws(
    () => check({ ...r, roles: ask({ target: "daughter" }).roles }),
    /问事原盘/
  );
  A.throws(() => check({ ...r, method: "chaibu" }), /问事原盘/);
  r.c.time = "2007-03-17T11:48:01";
  A.throws(() => check(r), /问事原盘/);
});

test("已结束年区间在问时和实际立春双截止，交节前一毫秒不开放", t => {
  const r = ask({}, "2005-02-04T01:43:01");
  const check = () => pastCalendar(r, "range", "2002-2004");
  const edge = lichunOfYear(2005);
  A.equal(Math.ceil(edge / 1000) * 1000, Date.parse(r.c.time + "+08:00"));
  let now = edge - 1;
  t.mock.method(Date, "now", () => now);
  A.throws(check, /已经结束/);
  now = edge;
  A.deepEqual(
    check().map(v => v.pillar),
    ["癸未", "甲申"]
  );
  now = lichunOfYear(2007);
  A.throws(() => pastCalendar(r, "range", "2002-2005"), /已经结束/);
  A.throws(
    () => pastCalendar(ask({}, "2005-02-04T01:43:00"), "range", "2002-2004"),
    /女.*面问母亲/
  );
});
