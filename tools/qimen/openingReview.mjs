import { chart, relation, ring } from "./chart.mjs";
import { boardEvidence } from "./election.mjs";
import { locateAux } from "./relatives.mjs";

function question(c) {
  if (c?.manual) throw Error("开业年命复核不能使用自选局");
  if (c?.method !== "yinpan" || !c.time || typeof c.locate !== "function")
    throw Error("请使用问事时间起出的道家阴盘");
  // 只核原问盘。挡住去掉自选标记的复盘和改过宫位的试转盘。
  const original = chart(c.time);
  if (
    ["ju", "sum", "dun", "chief", "gate", "center", "head"].some(
      k => c[k] !== original[k]
    ) ||
    c.pillars?.join?.() !== original.pillars.join() ||
    ring.some(n =>
      Object.entries(original.cells[n]).some(
        ([k, v]) => c.cells?.[n]?.[k] !== v
      )
    )
  )
    throw Error("盘面与原问时间不符，请重新起局");
  return original;
}

function describe(a, b, link) {
  return {
    我生: a + "生" + b,
    我克: a + "克" + b,
    生我: b + "生" + a,
    克我: b + "克" + a,
    比和: a + "与" + b + "比和",
    同宫: a + "与" + b + "同宫",
  }[link];
}

// W27 ¶1855、1857–1860。只读本人问开业的原盘，婚例的取人顺序不套到合伙开业。
export function openingReview(c, year) {
  const original = question(c);
  if (typeof year !== "string" || year.length !== 2 || year.trim() !== year)
    throw Error("请填本人出生年完整干支，如戊午");
  const birth = locateAux(original, { kind: "year", value: year }).n;
  const { day, cells, doors, exclusions } = boardEvidence(original);
  const [rest, life, open] = doors.map(d => d.n);
  const links = {
    openBirth: relation(open, birth),
    openLife: relation(open, life),
    lifeBirth: relation(life, birth),
    restBirth: relation(rest, birth),
  };
  const chain = links.openLife === "我生" && links.lifeBirth === "我生";
  const marks = [
    [day, "日干" + original.pillars[2][0]],
    [birth, "年命" + year],
    [open, "开门"],
    [life, "生门"],
    [rest, "休门"],
  ];
  const notes = [];
  if (chain)
    notes.push("开门经生门连生年命，与开门直克年命两条并存，笔记未交代先后。");
  if (open === 8)
    notes.push(
      "开门在艮八宫。W27 第503、1859段在开店时另论开门入墓，单列对照，不改东北开门的取方。"
    );
  if (links.openBirth === "我克")
    notes.push("开门宫克年命宫，笔记另提休门可供复核，不能直接改取休门。");
  else
    notes.push("笔记另提没有吉时可看休门，本次未排候选日时，不能判断这一项。");
  const guidance = notes.slice();
  if (exclusions.length)
    notes.push("原问局另见" + exclusions.join("、") + "。");
  for (const n of new Set(marks.map(([n]) => n))) {
    const p = cells[n];
    const limits = [...p.labels, ...p.blocks];
    if (p.god === "腾蛇") limits.push("临腾蛇");
    if (limits.length) notes.push(p.name + "宫" + limits.join("、") + "。");
  }
  notes.push(
    "只读原问局。拟办日时与日柱、出生年干支的冲克尚未核对，不据此定开业时间或方位。"
  );
  return {
    year,
    day,
    birth,
    open,
    life,
    rest,
    links,
    chain,
    marks,
    exclusions,
    title: "开业年命 · 原问局",
    detail:
      "出生年" +
      year +
      "，" +
      (year[0] === "甲" ? "甲随值符" : year[0]) +
      "落" +
      cells[birth].name +
      "宫。" +
      [
        describe("开门宫", "年命宫", links.openBirth),
        describe("开门宫", "生门宫", links.openLife),
        describe("生门宫", "年命宫", links.lifeBirth),
        describe("休门宫", "年命宫", links.restBirth),
      ].join("，") +
      "。",
    guidance,
    notes,
  };
}
