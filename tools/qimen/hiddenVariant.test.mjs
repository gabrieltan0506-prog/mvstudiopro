import A from "node:assert/strict";
import { chart } from "./chart.mjs";
import { inspectPalace } from "./symbols.mjs";
import { patternReview } from "./patternReview.mjs";
import { outerStems } from "../../shared/bazi/yinHidden.ts";

// W21 ¶1089–1091 与 W09 ¶3052–3070 同一申时。另核 W21 ¶706–708 阴遁。
const a = chart("2006-01-09T15:17");
const b = chart("2006-01-09T16:05");
A.deepEqual(a.pillars, b.pillars);
A.deepEqual(a.cells, b.cells);
for (const [c, n, center, edges, hour, head] of [
  [a, 7, "戊", "癸 辛 丙 乙 壬 丁戊 庚 己", "壬", "丙"],
  [b, 7, "戊", "癸 辛 丙 乙 壬 丁戊 庚 己", "壬", "丙"],
  [chart("2005-12-05T15:25"), 6, "辛", "丙 戊 癸 壬 乙 丁辛 己 庚", "己", "壬"],
]) {
  const before = JSON.stringify(c);
  A.deepEqual([c.chief, c.gate, c.center], [n, n, center]);
  A.ok(!c.patterns.some(x => x.includes("伏吟")));
  const info = inspectPalace(c, n).hidden;
  A.match(
    info,
    new RegExp(
      "常排隐干庚.*时干庚入中.*为" + hour + ".*旬首所遁的癸入中.*为" + head
    )
  );
  const rows = patternReview(c, n).filter(v => v.name === "暗干伏吟");
  A.deepEqual(
    rows.map(v => v.scope),
    ["异文待核"]
  );
  A.equal(
    outerStems(c)
      .map(x => x.text)
      .join(" "),
    edges
  );
  A.equal(JSON.stringify(c), before);
}
console.log("同盘异文与非全伏例通过，原盘和外围隐干不变");
