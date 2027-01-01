import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { tracePalace } from "./relatives.mjs";

// 合成盘。W09 ¶1971–1974、2790–2798、3477。升迁说明、追溯、取期以同一人原宫为准。
const ask = (time, target, present, sex) =>
  consult(time, "rank", {
    target,
    present,
    targetPresent: !present,
    clientSex: present ? sex : undefined,
    readerSex: present ? undefined : sex,
  });
const spouse = "2021-01-13T04:08",
  family = "2023-01-02T04:08";
for (const [time, target, here, sex, source, stem, n] of [
  [spouse, "spouse", true, undefined, "配偶由日干辛取合干丙", "丙", 6],
  [spouse, "spouse", false, undefined, "配偶由月干己取合干甲随值符", "甲", 1],
  [family, "father", true, "female", "父亲由年干壬换取丁", "丁", 9],
  [family, "mother", true, "female", "母亲取年干壬", "壬", 3],
  [family, "sister", true, "male", "姐妹由月干壬换取癸", "癸", 8],
  ["2023-01-02T20:08", "son", false, "female", "儿子由时干丙换取丁", "丁", 2],
]) {
  const r = ask(time, target, here, sex);
  const { focus } = r.roles;
  A.deepEqual([focus.stem, focus.n], [stem, n], source);
  const line = source + "，原在" + r.c.cells[n].name + "宫。";
  A.equal(r.detail.split(line).length, 2, source);
  A.match(r.detail, /亲属代问，不能套用日干/);
  A.doesNotMatch(r.detail, /已用于确定当事人/);
  A.equal(tracePalace(r.c, focus.stem).n, n);
  const [self, ...others] = r.data.timing;
  A.deepEqual([self.kind, self.stem, self.n], ["self", stem, n]);
  A.ok(others.every(p => p.kind === "post" && p.stem === r.c.pillars[3][0]));
}
const remote = ask(spouse, "self", false);
A.match(remote.detail, /月干已用于确定当事人/);
A.doesNotMatch(remote.detail, /亲属代问/);
A.deepEqual(
  remote.data.timing.map(p => p.n),
  [9, 1]
);
console.log("升迁面遥、配偶合干、父母与同辈晚辈换干及原宫回查通过");
