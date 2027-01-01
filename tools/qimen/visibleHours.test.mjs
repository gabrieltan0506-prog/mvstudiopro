import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { electionEvidence } from "./election.mjs";
import { findNames, locatePattern } from "./patternView.mjs";
import { isVisibleHour } from "./wholePattern.mjs";

// W22 ¶1104–1108 行首甲至戊为 Word 自动编号。W15 ¶1936–1940 直接记全。
// W21 ¶1243–1245 为己未日甲戌时。其余仅为查历样本，不是反馈。
const [entry] = findNames("天顯時格", "extra");
for (const [days, clock, hour] of [
  ["甲己", "00:17", "甲子"],
  ["甲己", "19:17", "甲戌"],
  ["乙庚", "15:17", "甲申"],
  ["丙辛", "11:17", "甲午"],
  ["丁壬", "07:17", "甲辰"],
  ["戊癸", "03:17", "甲寅"],
]) {
  for (const day of days) {
    const date =
      "2005-10-" +
      String(2 + "己庚辛壬癸甲乙丙丁戊".indexOf(day)).padStart(2, "0");
    const { c, detail } = consult(date + "T" + clock, "job", { present: true });
    A.deepEqual([c.pillars[2][0], c.pillars[3]], [day, hour]);
    A.ok(isVisibleHour(c));
    const { marks, notes } = locatePattern(c, entry);
    A.deepEqual(marks, []);
    A.equal(notes.length, 1);
    A.ok(notes[0].startsWith("全盘 · " + c.pillars[2] + "日" + hour + "时"));
    A.match(detail, /星门全伏吟.*白忙一场.*天显时.*不据此断成败/);
    const e = electionEvidence(c);
    A.ok(e.exclusions.includes("星伏吟") && e.exclusions.includes("门伏吟"));
    A.ok(e.cases.length > 0);
    for (const row of e.cases) {
      A.equal(row.pass, false);
      A.match(row.reason, /星伏吟、门伏吟/);
    }
    const other = consult(
      date +
        "T" +
        String(Number(clock.slice(0, 2)) + 2).padStart(2, "0") +
        ":17",
      "job",
      { present: true }
    );
    A.equal(other.c.pillars[2][0], day);
    A.equal(isVisibleHour(other.c), false);
    A.doesNotMatch(other.detail, /天显时/);
    A.deepEqual(locatePattern(other.c, entry).notes, []);
  }
}
console.log("五组天显时，甲己日兼核甲子与甲戌，十二正、十二反通过");
