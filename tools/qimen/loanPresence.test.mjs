import A from "node:assert/strict";
import { consult } from "./read.mjs";
import { loanRoles } from "./loanReview.mjs";

// 合成问时。W06 ¶116、W09 ¶2028–2038、2068–2077 先按人在场与否取个人。
// W21 ¶634–639、W27 ¶1262–1268 另按原盘符使，不能用个人转入宫代替借款方。
const cases = [
  // 问时、面测日干路径、遥测月干路径、值符宫、值使宫、原宫空亡
  [
    "2021-01-23T06:08",
    ["辛", 9, "近空", 6],
    ["己", 7, "留在原宫", 7],
    4,
    1,
    [],
  ],
  [
    "2021-01-02T10:08",
    ["庚", 1, "留在原宫", 1],
    ["戊", 7, "远空", 4],
    4,
    9,
    [],
  ],
  ["2021-01-08T04:08", ["丙", 2, "近空", 4], ["己", 2, "远空", 1], 6, 3, []],
  ["2021-01-13T04:08", ["辛", 2, "近空", 4], ["己", 9, "远空", 3], 1, 7, []],
  [
    "2021-01-01T22:08",
    ["己", 2, "近空", 4],
    ["戊", 7, "远空", 4],
    2,
    8,
    ["值符"],
  ],
  [
    "2021-01-03T02:08",
    ["辛", 2, "近空", 4],
    ["戊", 4, "留在原宫", 4],
    8,
    2,
    ["值使"],
  ],
  [
    "2021-01-01T20:08",
    ["己", 6, "伏吟近转", 8],
    ["戊", 2, "远空", 1],
    6,
    6,
    [],
  ],
  [
    "2021-01-06T20:08",
    ["甲", 2, "近空", 4],
    ["己", 2, "远空", 1],
    2,
    2,
    ["值符", "值使"],
  ],
  [
    "2021-01-02T08:08",
    ["庚", 3, "留在原宫", 3],
    ["戊", 8, "留在原宫", 8],
    2,
    7,
    ["值符", "值使"],
  ],
];
for (const [time, day, month, lender, borrower, vacant] of cases) {
  const ask = present =>
    consult(time, "money", {
      moneyMode: "loan",
      present,
      relation: "ordinary",
      target: "self",
    });
  const face = ask(true),
    remote = ask(false);
  for (const r of [face, remote]) {
    const here = r === face;
    const { client, reader, focus } = r.roles;
    const [me] = r.positions;
    const personal = here ? day : month;
    const teacher = here ? month : day;
    A.equal(r.roles.mode, here ? "面测" : "遥测", time);
    A.equal(client.pillar, here ? "日干" : "月干", time);
    A.equal(reader.pillar, here ? "月干" : "日干", time);
    A.deepEqual([reader.stem, reader.n], teacher.slice(0, 2), time);
    A.deepEqual([client.stem, client.n], personal.slice(0, 2), time);
    A.deepEqual(
      [focus.stem, focus.n, focus.present],
      [client.stem, client.n, here],
      time
    );
    A.deepEqual([me.stem, me.n, me.method, me.dest], personal, time);
    A.equal(me.base.void, ["近空", "远空"].includes(personal[2]), time);
    const { loan } = r.data;
    A.deepEqual(
      [loan.lender, loan.borrower, loan.vacant],
      [lender, borrower, vacant],
      time
    );
    A.equal(r.detail.includes("落空，按受阻看"), vacant.length > 0, time);
    A.equal(r.detail.includes("有空亡须另看出空"), vacant.length > 0, time);
    A.equal(r.data.timing, undefined, time);
    const line = loanRoles(r);
    A.equal(line.includes("宫逢空"), me.base.void, time);
    A.equal(line.includes("符使同宫"), lender === borrower, time);
    A.equal(line.includes("值符和值使均不空"), !vacant.length, time);
    A.equal(line.includes("值符和值使均空"), vacant.length === 2, time);
    if (vacant.length === 1)
      A.ok(line.includes("仅" + vacant[0] + "落空"), time);
    if (me.dest !== me.n)
      A.ok(line.includes(me.method + "参看" + me.cell.name + "宫"), time);
    A.doesNotMatch(r.ref, /。，/, time);
  }
  A.deepEqual(face.data.loan, remote.data.loan, time);
  A.equal(face.detail, remote.detail, time);
}
// 个人空转后恰到值符或值使，个人入墓或门迫不移给符使两宫。
for (const [time, present, side, mark, conflict] of [
  ["2022-03-23T06:08", true, "lender", "入墓", false],
  ["2022-02-20T02:08", false, "borrower", "门迫", true],
]) {
  const r = consult(time, "money", { moneyMode: "loan", present });
  const [me] = r.positions;
  const { loan } = r.data;
  A.equal(me.reason, "空亡", time);
  A.ok(me.marks.includes(mark), time);
  A.equal(me.dest, loan[side], time);
  A.match(
    loanRoles(r),
    present ? /个人转入值符所在宫/ : /个人转入值使所在宫/,
    time
  );
  A.deepEqual(loan.vacant, [], time);
  A.equal(loan.conflict, conflict, time);
  A.match(r.detail, /W21、W22 同文，本段列为顺象。W27/, time);
  A.equal(r.detail.includes("待审定"), conflict, time);
}
console.log(
  cases.length,
  "组借入面遥对照及2例转入符使宫，个人与符使的空亡分读通过"
);
