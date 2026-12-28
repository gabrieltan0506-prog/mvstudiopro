import A from "node:assert/strict";
import { test } from "node:test";
import { chart } from "./chart.mjs";
import { electionCalendar, electionEvidence, layoutEnd } from "./election.mjs";
import { chosenDirections, departurePlan } from "./electionItems.mjs";
import { electionSummary, electionView } from "./electionView.mjs";
import { guideTable, guideTimes } from "./guideTimes.mjs";

// W09 ¶1039–1040 冬夏至换遁。以下各时刻按本历表复排，不是书中指定的吉时。
for (const [date, start, minute, last, end, topic] of [
  ["1969-12-22", "06:55", "08:44", "08:43:44", "08:43:45", "work"],
  ["1984-06-21", "12:55", "13:03", "13:02:19", "13:02:20", "launch"],
]) {
  test(date + " 普通分段键不变，打印及出发在换遁首秒前截止", () => {
    const at = clock => date + "T" + clock;
    const [row] = electionCalendar(at(start), 1).rows;
    const [p] = row.periods;
    const [item] = chosenDirections(p, topic);
    A.equal(p.window, at(start) + "/" + minute);
    A.equal(layoutEnd(at(start)), minute);
    A.ok(
      electionEvidence(chart(at(last))).cases.some(
        v => v.pass && v.topic === topic && v.n === item.n
      )
    );
    A.ok(!electionEvidence(chart(at(end))).cases.some(v => v.pass));
    const slot = start + "–" + end;
    const days = guideTimes({ rows: [row] });
    A.ok(days[0].times.includes(slot));
    A.ok(guideTable(days).includes(slot));
    for (const stale of [minute, last]) {
      A.throws(
        () => guideTable([{ date, times: [start + "–" + stale] }]),
        /重新查询/
      );
    }
    A.ok(electionSummary(row, p, item).includes(slot));
    for (const style of ["landscape", "red", "fan"]) {
      const html = electionView(row, p, item, style, at(last));
      A.ok(html.includes(slot));
      const stamp = start + " – " + end + "（不含结束时刻）";
      A.ok(html.match(/aria-label="([^"]+)"/)[1].includes(stamp));
      A.ok(
        html
          .match(/<svg .*?<\/svg>/s)[0]
          .replace(/<[^>]+>/g, "")
          .includes(stamp)
      );
      A.ok(html.includes("须在 " + end + " 前"));
      A.throws(() => electionView(row, p, item, style, at(end)), /未结束/);
    }
  });
}
test("转向需预留半小时，恰好赶上交节也不可再用前段", () => {
  const date = "1969-12-22";
  const [p] = electionCalendar(date + "T06:55", 1).rows[0].periods;
  const [item] = chosenDirections(p, "work");
  const plan = start => departurePlan(p, item, date, date + "T" + start);
  A.match(plan("08:13:44").via, /至 08:43:45 之间/);
  A.match(plan("08:13:45").via, /已提前到/);
});
