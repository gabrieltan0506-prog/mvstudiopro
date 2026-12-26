import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { checkStudyYear } from "./studyYear.mjs";
// 取已验证的排盘时间。W09 ¶5240 的相对年份与时段有异，不据它推问时。
const ask = (time, changes = {}) =>
  consult(time, "study", {
    present: true,
    clientSex: "male",
    target: "son",
    targetPresent: false,
    subject: "数学",
    studyMode: "exam",
    ...changes,
  });
const t = "2006-05-14T14:00";
const r = ask(t);
A.deepEqual(
  [r.positions[0].stem, r.positions[0].n, r.data.studyFu],
  ["己", 7, 9]
);
A.equal(checkStudyYear(r.c, { lichunYear: 2002 }).n, r.data.studyFu);
A.notEqual(checkStudyYear(r.c, { lichunYear: 2003 }).n, r.data.studyFu);
A.match(r.detail, /考生原宫兑七，天辅在离九宫，只作参考/);
A.match(ask(t, { clientSex: "female" }).detail, /同宫只看一次/);
for (const change of [
  { method: "zhirun" },
  { method: "chaibu" },
  { studyMode: "subject" },
])
  A.equal(ask(t, change).data.studyFu, undefined);
for (const changes of [
  { target: "self" },
  { target: "self", present: false, readerSex: "male" },
  {},
]) {
  const d = ask("2024-05-06T14:55", changes);
  A.equal(d.data.studyFu, 4);
  A.match(d.detail, /天辅所在宫见壬击刑/);
  A.doesNotMatch(d.detail, /天辅击刑|会录取|考上/);
  A.equal(d.data.timing, undefined);
}
console.log("升学天辅与原宫、指定流年分层及六亲、面遥、三法隔离通过");
