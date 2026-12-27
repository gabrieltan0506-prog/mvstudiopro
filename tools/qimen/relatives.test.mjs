import A from "node:assert/strict";
import { chart } from "./chart.mjs";
import { findPerson, locateAux, tracePalace } from "./relatives.mjs";

const male = { present: true, clientSex: "male", readerSex: "female" };
const female = { present: true, clientSex: "female", readerSex: "male" };
const person = (c, target, opts = male) => findPerson(c, { target, ...opts });
const at = (q, g, n) => A.deepEqual([q.stem, q.n], [g, n]);
// W09 ¶1972–1974 只列四干，不给公历。用真实同四干验证相对阴阳和换干，不声称是原书日期。
const c = chart("1945-05-09T10:00");
A.equal(c.pillars.map(x => x[0]).join(""), "乙辛戊丁");
for (const [target, m, f] of [
  ["father", "庚", "乙"],
  ["mother", "乙", "庚"],
  ["brother", "庚", "辛"],
  ["sister", "辛", "庚"],
  ["son", "丙", "丁"],
  ["daughter", "丁", "丙"],
]) {
  A.equal(person(c, target).stem, m);
  A.equal(person(c, target, female).stem, f);
}
at(person(chart("2005-03-10T12:28"), "brother"), "己", 8); // W09 ¶2028
const tel = chart("2005-06-15T10:35"),
  phone = { present: false, readerSex: "male", clientSex: "male" };
const sister = person(tel, "sister", phone);
at(sister, "癸", 2); // W09 ¶2068
A.match(sister.warnings.join(""), /月干/);
at(person(tel, "sister", { ...phone, readerSex: "female" }), "壬", 3);
A.match(person(tel, "brother", phone).warnings.join(""), /同宫/);
at(person(chart("2007-03-17T11:48"), "mother", female), "壬", 8); // W09 ¶2687
at(person(chart("2005-12-03T16:00"), "daughter", female), "丁", 4); // W21 ¶5、21 同四柱
at(person(chart("2009-04-18T10:01"), "son", female), "丙", 7); // W18 ¶717
A.equal(person(c, "son", { present: false, clientSex: "male" }).n, null);
for (const [relation, present, client, reader] of [
  ["ordinary", true, "戊", "辛"],
  ["ordinary", false, "辛", "戊"],
  ["peer", false, "辛", "戊"],
  ["junior", true, "戊", "乙"],
  ["junior", false, "丁", "乙"],
  ["senior", true, "戊", null],
  ["senior", false, "乙", null],
  ["solo", true, "戊", null],
  ["solo", false, "戊", null],
]) {
  const opts = { ...male, present, relation };
  A.equal(person(c, "self", opts).stem, client);
  A.equal(person(c, "reader", opts).stem, reader);
}
for (const bad of [
  { present: "yes" },
  { present: true, relation: "zzz" },
  { present: true, clientSex: "x" },
  { present: true, target: "__proto__" },
])
  A.throws(() => findPerson(c, bad));
// 同四干对照。已知辈分先定位来问者，取配偶仍从其原干出发。
for (const method of ["yinpan", "zhirun", "chaibu"]) {
  const q = chart("1945-05-09T10:00", method);
  for (const [relation, present, base, spouse] of [
    ["ordinary", false, "辛", "丙"],
    ["peer", false, "辛", "丙"],
    ["junior", false, "丁", "壬"],
    ["senior", false, "乙", "庚"],
    ["junior", true, "戊", "癸"],
    ["senior", true, "戊", "癸"],
    ["solo", true, "戊", "癸"],
  ]) {
    const r = person(q, "spouse", { relation, present });
    A.equal(r.base, base);
    at(r, spouse, q.locate(spouse));
    A.equal(
      r.warnings.join("").includes("规则的合用"),
      ["丁", "乙"].includes(base)
    );
  }
  const junior = person(q, "mother", { ...male, relation: "junior" });
  at(junior, "乙", q.locate("乙"));
  A.match(junior.warnings.join(""), /母亲与预测师同干/);
  // 自占时两种旧传参都可用，但不能把同一人解释成两个不同性别。
  for (const key of ["readerSex", "clientSex"]) {
    const r = person(q, "father", {
      relation: "solo",
      present: true,
      [key]: "male",
    });
    at(r, "庚", q.locate("庚"));
    A.doesNotMatch(r.warnings.join(""), /与预测师/);
  }
  A.throws(
    () => person(q, "father", { ...male, relation: "solo" }),
    /自占者只有一人/
  );
}
// 时干丁与月干辛同宫，人物仍分开。不把同宫写成同干。
const samePalace = person(chart("1945-05-09T10:00", "zhirun"), "daughter");
A.match(samePalace.warnings.join(""), /女儿与预测师同宫/);
A.doesNotMatch(samePalace.warnings.join(""), /女儿与预测师同干/);
const aux = (kind, value) => locateAux(c, { kind, value });
for (const [i, seat] of [
  "前",
  "右前",
  "右",
  "右后",
  "后",
  "左后",
  "左",
  "左前",
].entries())
  A.equal(aux("seat", seat).n, [9, 2, 7, 6, 1, 8, 3, 4][i]);
for (const [kind, value, n] of [
  ["number", 8, 8],
  ["number", "4", 4],
  ["number", "98", 8],
  ["number", 13, 4],
  ["index", 9, 9],
  ["number", 9, null],
  ["number", 18, null],
  ["number", 0, null],
  ["index", 10, null],
  ["number", 14, null],
  ["index", 5, null],
]) {
  A.equal(aux(kind, value).n, n);
  if (n === null) A(aux(kind, value).warnings.length);
}
at(aux("year", "甲子"), "甲", c.chief);
at(aux("year", "戊午"), "戊", c.locate("戊"));
at(aux("year", "戊"), "戊", c.locate("戊"));
for (const [k, v] of [
  ["year", "甲丑"],
  ["year", "丁卯年"],
  ["year", ""],
  ["year", "1984"],
  ["seat", "南"],
  ["seat", "__proto__"],
  ["index", 1.2],
  ["number", -1],
  ["number", ""],
  ["number", "100"],
  ["number", "甲"],
])
  A.throws(() => aux(k, v));
const cc = chart("2005-05-11T09:35"),
  r = tracePalace(cc, "乙");
A.deepEqual(cc.pillars, ["乙酉", "辛巳", "乙未", "辛巳"]);
A.deepEqual(
  [cc.ju, cc.cells[2].sky, cc.cells[2].ground, cc.cells[6].ground],
  [6, "戊", "癸乙", "戊"]
);
A.equal(r.n, 4);
A.deepEqual(r.paths.past[0].slice(0, 2), [
  { stem: "乙", n: 2 },
  { stem: "戊", n: 6 },
]);
A.deepEqual(r.paths.future[0].slice(0, 2), [
  { stem: "丙", n: 8 },
  { stem: "庚", n: 6 },
]);
A.notEqual(chart("2005-05-17T09:35").ju, 6); // W09 ¶2082 与 W24 ¶1951 日期异文
A.deepEqual(
  tracePalace(cc, "戊").paths.future.map(p => p[0]),
  [
    { stem: "癸", n: 4 },
    { stem: "乙", n: 4 },
  ]
);
const split = tracePalace(cc, "戊");
A.match(split.warnings.join(""), /地盘有癸乙两干/);
A.doesNotMatch(split.pastWarnings.join(""), /地盘有/);
A.equal(tracePalace(chart("2006-08-21T07:17"), "壬").paths.past[0].length, 1);
const land = tracePalace(chart("2005-12-26T16:53"), "癸"); // W09 ¶3676、3706
A.deepEqual(
  [land.n, ...land.paths.future[0].slice(0, 2).map(x => x.n)],
  [1, 3, 9]
);
A.throws(() => tracePalace(c, ""));
const seen = new Set();
for (let i = 0; i < 144; i++) {
  const a = chart(
      new Date(Date.UTC(2005, 0, 4, 6, i * 3631)).toISOString().slice(0, 16)
    ),
    snapshot = JSON.stringify(a);
  seen.add(a.dun + a.ju);
  for (const g of "甲乙丙丁戊己庚辛壬癸") {
    const t = tracePalace(a, g);
    for (const [dir, from, to] of [
      ["past", "sky", "ground"],
      ["future", "ground", "sky"],
    ]) {
      A(t.paths[dir].length > 0);
      A.equal(t.paths[dir].length, t[dir].length);
      for (const p of t.paths[dir]) {
        let n = t.n;
        A(p.length >= 1 && p.length <= 3);
        for (const x of p) {
          A(a.cells[n][from].includes(x.stem));
          A(a.cells[x.n][to].includes(x.stem));
          n = x.n;
        }
      }
    }
  }
  A.equal(JSON.stringify(a), snapshot);
}
A.equal(seen.size, 18);
console.log(
  "通过亲属、远程占位、熟识辈分、自占、年命、八方座位与报数，双向翻宫 144 盘 × 10 干，覆盖阴阳十八局，原盘未改动"
);
