import A from "node:assert/strict";
import { consult, topics } from "./read.mjs";
import { practiceSources } from "./practiceSources.mjs";

const seen = new Set();
function notes(key, stamp, opts = {}) {
  const r = consult("2026-01-" + stamp + ":00", key, {
    present: true,
    ...opts,
  });
  const snapshot = JSON.stringify(r);
  const refs = r.positions.map(v => v.base);
  const list = practiceSources(r, key);
  A.equal(JSON.stringify(r), snapshot);
  r.positions.forEach((p, i) => A.equal(p.base, refs[i]));
  A.ok(list.length <= 3);
  A.equal(new Set(list.map(x => x.id)).size, list.length);
  for (const { id, source, reference, text } of list) {
    seen.add(id);
    A.equal(source, id[0] + "氏");
    A.match(reference, /^(?:Z-V|W-R|M-V)\d\d \d\d:\d\d/);
    A.ok(text && !/undefined|null|Z-V34|W-V33|入墓/.test(text + reference));
  }
  return Object.fromEntries(list.map(x => [x.id, x.text]));
}
for (const method of ["zhirun", "chaibu"])
  for (const key of Object.keys(topics))
    A.deepEqual(notes(key, "01T03", { present: false, method }), {});
A.match(notes("job", "01T01", { present: false }).周1, /月干/);
A.match(
  notes("job", "01T01", { present: false, relation: "senior" }).周1,
  /年干/
);
A.ok(!notes("job", "01T01", { present: false, relation: "solo" }).周1);
const child = { target: "son", clientSex: "male" };
A.match(notes("health", "01T03", child).马1, /儿子/);
A.deepEqual(notes("health", "01T03"), {});
A.match(notes("job", "01T03").周2, /在场，兑七宫空亡/);
A.ok(!notes("job", "01T01").周2);
A.match(notes("love", "01T03").周3, /结果是否落实/);
A.match(notes("goods", "01T01", { trade: "competition" }).周5, /变电站/);
A.ok(!notes("goods", "01T01", { trade: "competition", ...child }).周5);
A.match(notes("goods", "01T01").周5, /种植/);
A.match(notes("rank", "01T05").马6, /天心/);
A.match(notes("rank", "01T15").马6, /值符/);
A.ok(!notes("job", "01T05").马6);
A.match(notes("space", "01T19").周6, /玄武/);
A.match(notes("space", "02T05").马3, /杜门/);
A.match(notes("space", "01T17").马3, /六合/);
A.match(notes("space", "02T01").马3, /采光/);
A.deepEqual(notes("space", "01T01"), {});
A.match(notes("money", "05T21").马2, /对方是否已主动/);
A.match(notes("money", "02T23").马2, /比和/);
A.match(notes("money", "01T09").马2, /花多少精力/);
for (const t of ["01T01", "01T03", "02T15", "02T19"])
  A.ok(!notes("money", t).马2);
for (const opts of [child, { present: false }])
  A.ok(!notes("money", "05T21", opts).马2);
A.deepEqual(
  [...seen].sort(),
  ["周1", "周2", "周3", "周5", "周6", "马1", "马2", "马3", "马6"].sort()
);
console.log("问事相容释义 9 项、三法边界、代问、原盘与应期不变通过");
