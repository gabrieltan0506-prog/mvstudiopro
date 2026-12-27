import {
  controls,
  STEM_ELEMENT,
  stemYinYang,
} from "../../shared/bazi/constants.ts";
import { BRANCH_CLASHES, STEM_CLASHES } from "../../shared/bazi/relations.ts";
import { branchPalace, chart, relation, ring } from "./chart.mjs";
import { chosenDirections, verifyPeriod } from "./electionItems.mjs";
import { boardEvidence, boardExclusions, electionMonth } from "./election.mjs";
import { locateAux } from "./relatives.mjs";

function question(c) {
  if (c?.manual) throw Error("开业年命复核不能使用自选局");
  if (
    c?.method !== "yinpan" ||
    c.purpose !== "question" ||
    c.cells?.[1]?.shiftedOuter !== undefined ||
    !c.time ||
    typeof c.locate !== "function"
  )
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

// W09 ¶499、524。四冲和六冲不分方向，干克只看拟办日时对原问日或年命。
function clash(pairs, a, b) {
  return pairs.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
}

function compare(source, target, from, to) {
  const [a, b] = source,
    [x, y] = target;
  return {
    source,
    target,
    from,
    to,
    stemClash: clash(STEM_CLASHES, a, x),
    branchClash: clash(BRANCH_CLASHES, b, y),
    controlsTarget: controls(STEM_ELEMENT[a], STEM_ELEMENT[x]),
    samePolarity: stemYinYang(a) === stemYinYang(x),
  };
}

// W27 ¶1857–1859。把原问日与年命分开列事实，不替“生帮”选定层次或判吉。
function checkTime(original, year, time) {
  const planned = chart(time);
  if (Date.parse(time + "+08:00") < Date.parse(original.time + "+08:00"))
    throw Error("拟办时间早于问事时间，请核对两个时间。");
  const [day, hour] = planned.pillars.slice(2);
  // W27 ¶503、517、1859。看原问开门，拟办盘的开门方向不参与本项。
  const genBranches =
    original.cells[8].door === "开"
      ? [day, hour].map(p => ("未申".includes(p[1]) ? p[1] : null))
      : undefined;
  const rows = [day, hour].flatMap((pillar, i) => {
    const from = i ? "拟时" : "拟日";
    return [
      compare(pillar, original.pillars[2], from, "问事日"),
      compare(pillar, year, from, "年命"),
    ];
  });
  return {
    time,
    day,
    hour,
    ...(genBranches && { genBranches }),
    five: boardExclusions(planned).includes("五不遇时"),
    rows,
  };
}

function birthPalace(original, year) {
  if (typeof year !== "string" || year.length !== 2 || year.trim() !== year)
    throw Error("请填本人出生年完整干支，如戊午");
  return locateAux(original, { kind: "year", value: year }).n;
}

// W27 ¶1855、1857–1860。只读本人问开业的原盘，婚例的取人顺序不套到合伙开业。
export function openingReview(c, year, time) {
  const original = question(c);
  const birth = birthPalace(original, year);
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
  const schedule =
    time === undefined ? undefined : checkTime(original, year, time);
  if (schedule) {
    // W09 ¶5459–5460 原例按日支、时支查原盘，未用该例选吉时。
    marks.push(
      [branchPalace(schedule.day[1]), "拟日" + schedule.day, 6],
      [branchPalace(schedule.hour[1]), "拟时" + schedule.hour, 7]
    );
  }
  const notes = [];
  if (chain)
    notes.push("开门经生门连生年命，与开门直克年命两条并存，笔记未交代先后。");
  if (open === 8)
    notes.push(
      "原问开门在东北，开业另论开门入墓。拟日、拟时分别查未、申，逢支不直接判出墓，仍须核冲克。"
    );
  if (links.openBirth === "我克")
    notes.push("开门宫克年命宫，笔记另提休门可供复核，不能直接改取休门。");
  else notes.push("笔记另提没有吉时可看休门，单看原盘不能定取舍。");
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
    schedule
      ? "拟办日时只核干支与五不遇时，不据此定开业时间或方位。"
      : "只读原问局。选择拟办时间后再查干支冲克。"
  );
  return {
    ...(schedule && { schedule }),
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

// W27 ¶1855、1857–1860。普通开店时段只提供待核日时，年命与日干始终取最初问事盘。
// 返回所有待核项，不把“未见冲克”当作通过，也不往普通择吉表回写。
export function openingMonth(c, year, month) {
  const origin = question(c);
  birthPalace(origin, year);
  const calendar = electionMonth(month);
  if (month < origin.time.slice(0, 7)) throw Error("所选月份早于问事时间");
  // 逐时表只列整分钟。带秒的问时向上取整，不补已过时间。
  const first = new Date(
    Math.ceil(Date.parse(origin.time + "Z") / 60000) * 60000
  )
    .toISOString()
    .slice(0, 16);
  const results = [];
  for (const row of calendar.rows) {
    for (const period of row.periods) {
      const end = row.date + "T" + period.endExclusive;
      if (end <= first) continue;
      const items = chosenDirections(period, "launch");
      if (!items.length) continue;
      verifyPeriod(row, period);
      const start = row.date + "T" + period.start;
      const schedule = checkTime(origin, year, first > start ? first : start);
      if (schedule.day !== row.pillar || schedule.hour !== period.hour)
        throw Error("拟办日时与开店时段不一致，请重新查询。");
      const flags = new Set();
      if (schedule.five) flags.add("五不遇时");
      for (const pair of schedule.rows) {
        const kinds = [];
        if (pair.stemClash) kinds.push("干冲");
        if (pair.controlsTarget) kinds.push("干克");
        if (pair.branchClash) kinds.push("支冲");
        if (kinds.length)
          flags.add(pair.from + "对" + pair.to + " " + kinds.join("、"));
      }
      for (const { direction, pattern } of items)
        results.push({
          time: schedule.time,
          endExclusive: period.endExclusive,
          direction,
          pattern,
          ...(schedule.genBranches && { genBranches: schedule.genBranches }),
          flags: [...flags],
        });
    }
  }
  return results;
}
