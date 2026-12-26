import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { timingWindows } from "./timing.mjs";
import { practiceSources } from "./practiceSources.mjs";
import { siteNotes } from "./siteNotes.mjs";
import { patternReview } from "./patternReview.mjs";

const at = (stamp, key = "rank", present = true) =>
  consult("2024-05-" + stamp + ":00", key, { present });
for (const [stamp, n, stem, tomb] of [
  ["01T19", 6, "乙", false],
  ["02T13", 6, "戊", false],
  ["01T11", 2, "乙", true],
]) {
  const { c } = at(stamp);
  A.ok(c.cells[n].sky.includes(stem));
  A.equal(c.marks(n, stem).includes("入墓"), tomb);
  if (!tomb)
    A.ok(
      !patternReview(c, n).some(
        x => x.scope === "本宫" && x.name === "三奇入墓"
      )
    );
}
const roleHint = r => practiceSources(r, "rank").find(x => x.id === "周3").text;
const one = at("01T01"),
  two = at("01T07");
A.match(roleHint(one), /岗位与平台.*兑七宫/);
A.doesNotMatch(roleHint(one), /求测人/);
A.match(roleHint(two), /求测人.*兑七宫.*上级.*坤二宫/);
const detail = point =>
  timingWindows(one.c.time, point, {
    unit: "day",
    direction: "past",
    count: 1,
  }).analysis.join("");
A.doesNotMatch(detail(one.data.timing[0]), /Z-V34/);
A.match(detail(one.data.timing[1]), /王氏收课，Z-V34 27:03/);
const room = at("01T17", "space");
A.ok(
  practiceSources(room, "space").some(
    v => v.source === "周氏" && v.reference.startsWith("W-R09 20:37")
  )
);
const away = at("01T01", "job", false);
A.equal(away.roles.client.pillar, "月干");
A.match(practiceSources(away, "job").find(x => x.id === "周1").text, /月干/);
A.deepEqual(
  siteNotes(["庚"]).map(x => x.id),
  ["马5"]
);
A.deepEqual(
  siteNotes(["辛"]).map(x => x.id),
  ["马5", "马4"]
);
console.log("取用原宫、共讲分段、墓位及核物提示隔离通过");

// 六亲、来问者和应期各核原宫。同宫分项核物，各留出处。
function remote(stamp, key, target = "son") {
  const r = consult("2027-07-" + stamp + ":29", key, {
    present: false,
    readerSex: "female",
    target,
  });
  const notes = practiceSources(r, key);
  A.equal(new Set(notes.map(x => x.id)).size, notes.length);
  return Object.fromEntries(notes.map(x => [x.id, x]));
}
const rank = remote("01T05", "rank");
A.deepEqual(
  Object.keys(rank).sort(),
  ["马1", "马6", "周1", "周2", "周3"].sort()
);
A.match(rank.马6.text, /值符.*天心/);
A.match(rank.周3.text, /儿子在坤二宫落空/);
A.match(
  remote("01T07", "rank", "self").周3.text,
  /求测人、岗位与平台在离九宫落空/
);
A.match(remote("01T03", "goods", "self").周3.text, /单项产品在坤二宫落空/);
A.match(remote("03T15", "space").马3.text, /杜门/);
const windowNote = remote("17T11", "space").马3;
A.match(windowNote.text, /杜门.*六合.*采光/);
for (const id of ["M-V19", "M-V21", "M-V18"])
  A.ok(windowNote.reference.includes(id));
