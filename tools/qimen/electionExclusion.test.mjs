import A from "node:assert/strict";
import test from "node:test";
import { chart } from "./chart.mjs";
import {
  electionMainPair,
  boardEvidence,
  electionCalendar,
  electionMonth,
  electionTopics,
} from "./election.mjs";
import { chosenDirections, verifySelection } from "./electionItems.mjs";
import { electionPatternIssue } from "./combinations.mjs";
import { guideTable } from "./guideTimes.mjs";
import { electionScroll } from "./electionScroll.mjs";

test("普通择吉按所往宫核天地盘、寄干。所往宫有吉格也不能覆盖禁项", () => {
  for (const [t, n, issue] of [
    ["2027-02-09T14:55", 7, "朱雀入狱"],
    ["2027-06-24T04:55", 7, "朱雀入狱"],
    ["2027-05-02T12:55", 1, "日奇入墓"],
    ["2027-04-03T10:55", 9, "火悖入刑"],
    ["2027-04-28T14:55", 7, "贵人入狱"],
    ["2027-07-18T06:55", 6, "火入勾陈"],
    ["2027-05-08T08:55", 9, "亭亭之格"],
    ["2027-06-10T20:55", 7, "游魂入墓"],
  ]) {
    const row = electionCalendar(t, 1).rows[0],
      p = row.periods[0],
      b = p.board,
      c = b.cells[n];
    A.ok(electionPatternIssue(c, b.pillars).includes(issue), t);
    const entry = b.cases.find(
      v => v.n === n && v.fit && (v.pattern || v.topic === "business")
    );
    A.ok(entry && !entry.pass, t);
    A.ok(entry.reason.includes(issue), t);
    if (issue === "贵人入狱") A.equal(entry.pattern, undefined);
    const stale = {
      ...entry,
      pattern: entry.pattern ?? "星门相生",
      pass: true,
    };
    p.check.push(stale);
    p.reviewed.push(stale);
    A.deepEqual(chosenDirections(p, entry.topic), []);
    A.throws(() => verifySelection(row, p, stale), /重新选择/);
    A.throws(() => electionScroll(row, p, stale), /重新选择/);
    A.throws(
      () =>
        guideTable([
          { date: row.date, times: [p.start + "–" + p.endExclusive] },
        ]),
      /重新查询/
    );
  }
});

test("白虎分天盘、地盘、时神，朱雀时另核。没有改写问事宫神", () => {
  for (const [t, n, source] of [
    ["2027-09-05T20:55", 7, "天盘临白虎"],
    ["2026-08-02T14:55", 9, "地盘临白虎"],
    ["2027-04-23T10:55", 9, "白虎"],
    ["2027-02-06T12:55", 1, "朱雀"],
    ["1984-06-21T12:55", 1, "朱雀"],
    ["1969-12-22T06:55", 7, "白虎"],
  ]) {
    const p = electionCalendar(t, 1).rows[0].periods[0],
      b = p.board;
    A.equal(b.cells[n].god, boardEvidence(chart(t)).cells[n].god);
    if (source.length === 2) A.deepEqual(b.exclusions, [source]);
    else {
      A.deepEqual(b.exclusions, []);
      A.equal(b.cells[n].status, "白虎不取");
    }
    A.ok(
      b.cases.some(
        v => v.n === n && v.fit && v.reason.includes(source) && !v.pass
      ),
      t
    );
    A.ok(!p.check.some(v => v.n === n));
  }
});

test("2027三类普通择吉，卯至亥逐月回查。丙加丁保留，戊加丁列青龙耀明", () => {
  const counts = [],
    bright = new Set();
  for (let m = 1; m <= 12; m++) {
    const entries = new Set();
    for (const row of electionMonth("2027-" + String(m).padStart(2, "0")).rows)
      for (const p of row.periods) {
        if (!"卯辰巳午未申酉戌亥".includes(p.hour[1])) continue;
        for (const topic of Object.keys(electionTopics))
          for (const item of chosenDirections(p, topic)) {
            verifySelection(row, p, item);
            const c = p.board.cells[item.n];
            A.ok(
              c.earthGod !== "白虎" &&
                [c.god, p.board.hourGod.name].every(
                  g => !["白虎", "朱雀", "腾蛇", "天刑"].includes(g)
                )
            );
            A.ok(
              [
                "丙丁",
                "丁丙",
                "戊丙",
                "戊丁",
                "丁戊",
                "丙乙",
                "丁乙",
                "丙戊",
              ].includes(c.sky[0] + c.ground[0])
            );
            A.deepEqual(c.harms, []);
            A.equal(electionPatternIssue(c, p.board.pillars), "");
            entries.add(p.window + item.n);
            if (c.sky + c.ground === "戊丁") {
              A.equal(item.pattern, "青龙耀明");
              A.ok(electionScroll(row, p, item).includes("青龙耀明"));
              bright.add(row.date.slice(5));
            }
            if (row.date === "2027-02-01")
              A.deepEqual(
                [c.sky, c.ground, item.pattern],
                ["丙", "丁", "休诈"]
              );
          }
      }
    counts.push(entries.size);
  }
  A.deepEqual(
    [...bright],
    "01-13 02-12 05-18 06-07 06-29 07-09 08-13 08-15 09-22 09-29 10-09 10-27 11-06 11-08 11-26 11-28 12-16".split(
      " "
    )
  );
  A.deepEqual(counts, [2, 6, 1, 3, 2, 6, 2, 4, 6, 4, 5, 3]);
});
test("主格乙丙遇同宫寄庚加丙，工作与签约启动均不得选印", () => {
  for (const [date, topic] of [
    ["2027-05-12", "work"],
    ["2027-05-02", "signing"],
    ["2027-05-02", "projectStart"],
  ]) {
    const project = topic === "work" ? undefined : topic;
    const row = electionCalendar(date + "T18:55", 1, project).rows[0],
      p = row.periods[0],
      c = p.board.cells[1];
    A.deepEqual([c.sky, c.ground, c.door], ["乙庚", "丙", "开"]);
    const item = p.board.cases.find(
      x => x.n === 1 && x.topic === topic && x.fit
    );
    A.deepEqual(
      [item.pattern, item.pass, item.reason],
      ["奇仪顺遂", false, "庚加丙，太白入荧不取"]
    );
    A.deepEqual(chosenDirections(p, topic), []);
    A.throws(() => electionScroll(row, p, item), /已入选/);
    A.throws(() => guideTable([{ date, times: ["18:55–20:55"] }]), /重新查询/);
  }
});
test("乙加丁与丁加乙分名，主干临吉门才论，入墓或门迫不补格", () => {
  for (const [sky, ground, name] of [
    ["乙", "丁", "奇仪相佐"],
    ["丁", "乙", "天运昌气"],
  ]) {
    const c = { door: "生", sky, ground, harms: [] };
    A.equal(electionMainPair(c).name, name);
    for (const restriction of [
      { door: "景" },
      { pressure: true },
      { harms: ["入墓"] },
      { sky: "辛" + sky },
    ])
      A.equal(electionMainPair({ ...c, ...restriction }), undefined);
  }
});
test("丁加庚的重诈不取，主寄交叉只核所选宫，庚加丁仍按原名", () => {
  for (const [time, n, sky, ground] of [
    ["2027-01-02T06:55", 2, "丁", "乙庚"],
    ["2027-01-13T00:00", 1, "辛丁", "庚"],
  ]) {
    const b = electionCalendar(time, 1).rows[0].periods[0].board;
    const c = b.cells[n];
    A.deepEqual([c.sky, c.ground], [sky, ground]);
    A.equal(electionPatternIssue(c, b.pillars), "丁加庚，文书阻隔不取");
    A.deepEqual(
      [chart(time).cells[n].sky, chart(time).cells[n].ground],
      [sky, ground]
    );
  }
  for (const date of ["2027-05-25", "2027-06-14"]) {
    for (const topic of ["work", "signing", "projectStart"]) {
      const row = electionCalendar(
        date + "T00:55",
        1,
        topic === "work" ? undefined : topic
      ).rows[0];
      const p = row.periods[0],
        c = p.board.cells[9];
      const blocked = p.board.cases.find(
        v => v.topic === topic && v.n === 9 && v.fit
      );
      A.deepEqual(
        [c.sky, c.ground, blocked.pattern, blocked.pass],
        ["丁", "庚", "重诈", false]
      );
      A.match(blocked.reason, /丁加庚，文书阻隔不取/);
      A.deepEqual(chosenDirections(p, topic), []);
      const stale = { ...blocked, pass: true };
      p.check.push(stale);
      A.throws(() => electionScroll(row, p, stale), /重新选择/);
    }
    A.throws(() => guideTable([{ date, times: ["00:55–02:55"] }]), /重新查询/);
  }
});

test("主干辛加丙，寄干戊加丙仅作兼格，不独立放行预约拜见", () => {
  for (const date of ["2027-07-22", "2027-10-15"]) {
    const p = electionCalendar(date + "T12:55", 1).rows[0].periods[0],
      c = p.board.cells[7];
    A.deepEqual([c.sky, c.ground, c.door], ["辛戊", "丙", "休"]);
    A.equal(electionMainPair(c), undefined);
    A.equal(electionMainPair({ ...c, sky: "戊" }).name, "青龙回首");
    const item = p.board.cases.find(
      x => x.n === 7 && x.name === "预约拜见领导"
    );
    A.deepEqual(
      [item.fit, item.pass, item.reason],
      [true, false, "缺少同宫好格局"]
    );
    A.deepEqual(chosenDirections(p, "work"), []);
  }
});
test("跨盘逐对核凶格、飞干和三奇受制，同盘干不互加", () => {
  const issue = (sky, ground) =>
    electionPatternIssue({ sky, ground, n: 3, name: "震" }, [
      "丙午",
      "戊戌",
      "乙酉",
      "辛巳",
    ]);
  A.match(issue("壬乙", "戊辛"), /青龙逃走/);
  A.match(issue("壬丁", "戊壬"), /火入水乡/);
  A.match(issue("壬乙", "戊庚"), /飞干格/);
  A.equal(issue("壬", "庚丙"), "");
});
