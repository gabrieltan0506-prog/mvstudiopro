import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { timingWindows } from "./timing.mjs";

// 从同一问事结果取应期对象，不手改星门、马星或四害。
function check(time, present, n, fill, opposite) {
  const { c, detail, data } = consult(time, "money", { present });
  A.equal(data.timing.length, 1);
  const [point] = data.timing;
  A.equal(point.kind, "money");
  A.equal(point.n, n);
  A.equal(c.locate("戊"), n);
  A.equal(c.cells[n].door, "生");
  const rows = timingWindows(time, point, {
    unit: "month",
    direction: "future",
    count: 1,
  });
  A.equal(rows.fill[0].pillar, fill);
  A.equal(rows.opposite[0].pillar, opposite);
  const notes = rows.analysis.join("");
  A.match(notes, /不能据此认定哪一段收款/);
  return { c, detail, notes, label: rows.oppositeLabel };
}

// 遥测。全伏吟与资金宫马星快慢并见，兼天显时也不能断成败。
const slow = check("2036-10-29T00:39", false, 8, "辛丑", "丁未");
A.equal(slow.c.cells[8].horse, true);
A.match(slow.detail, /星门全伏吟.*白忙一场.*天显时.*不据此断成败/);
A.match(
  slow.notes,
  /资金宫临马星.*星门全伏吟，事情进展偏慢.*快慢并见.*不代表事情能办成/
);

// 面测。全反吟只提示进展偏快，值符甲入墓不能误标成资金戊入墓。
const fast = check("2034-08-06T06:10", true, 2, "辛未", "丁丑");
A.match(fast.detail, /星门全反吟.*白忙一场/);
for (const text of [fast.detail, fast.notes]) {
  A.match(text, /共用宫见甲入墓，受阻不计助力/);
  A.doesNotMatch(text, /戊入墓/);
}
A.match(fast.notes, /星门全反吟，事情进展偏快.*不代表事情能办成/);
A.equal(fast.label, "对宫冲动");

// 单门反吟而空亡，仍从原宫看冲实，不套用全反吟快象。
const vacant = check("2029-01-05T08:17", true, 2, "辛未", "乙丑");
A.deepEqual(vacant.c.patterns, ["门反吟"]);
A.match(vacant.notes, /共用宫见空亡.*空亡有迟象.*乙丑月冲实/);
A.equal(vacant.label, "对宫冲实");
const single = check("2029-01-10T14:17", true, 8, "乙丑", "辛未");
A.deepEqual(single.c.patterns, ["门伏吟"]);
for (const r of [vacant, single])
  A.doesNotMatch(r.detail + r.notes, /白忙一场|星门全|事情进展偏[快慢]/);
