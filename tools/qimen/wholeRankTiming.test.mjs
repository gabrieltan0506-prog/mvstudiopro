import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { timingWindows } from "./timing.mjs";

// 代问父亲升迁。时干岗位逢空，仍用原宫核对时间，不拿转入宫替代。
const time = "2036-12-12T16:39";
const r = consult(time, "rank", {
  present: true,
  target: "father",
  clientSex: "male",
  readerSex: "male",
});
A.deepEqual(r.c.patterns, ["星反吟", "门反吟"]);
A.match(r.detail, /星门全反吟.*白忙一场.*不能单凭两宫关系判定晋升/);
const point = r.data.timing.find(p => p.kind === "post");
A.deepEqual([point.stem, point.n], ["庚", 8]);
A.ok(r.c.cells[8].void && r.c.cells[8].horse);
const rows = timingWindows(time, point, {
  unit: "month",
  direction: "future",
  count: 1,
});
A.deepEqual(
  [rows.fill[0].pillar, rows.opposite[0].pillar, rows.oppositeLabel],
  ["辛丑", "丁未", "对宫冲实"]
);
const notes = rows.analysis.join("");
A.match(
  notes,
  /岗位原宫受限，艮八宫见空亡、庚击刑.*不据此判定调任顺利或职级提高/
);
A.match(
  notes,
  /空亡有迟象.*马星主动、主快.*星门全反吟，事情进展偏快.*原宫与全局快慢并见.*不代表事情能办成/
);
for (const targetPresent of [false, true]) {
  const q = consult(time, "rank", {
    present: true,
    target: "father",
    clientSex: "male",
    targetPresent,
  });
  A.ok(
    q.detail.includes(
      "岗位由艮八宫转到" + (targetPresent ? "震三" : "乾六") + "宫参看"
    )
  );
  A.match(q.detail, /艮八宫空亡、庚击刑.*不计助力.*应期仍查各自原宫/);
  const self = q.data.timing.find(t => t.kind === "self");
  const own = timingWindows(time, self, {
    unit: "month",
    direction: "future",
    count: 1,
  });
  A.match(
    own.analysis.join(""),
    /本次看离九宫，午填实，子冲动.*子年填坎只指该例/
  );
}
