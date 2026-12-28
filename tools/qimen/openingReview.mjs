import {
  controls,
  STEM_ELEMENT,
  stemYinYang,
} from "../../shared/bazi/constants.ts";
import {
  BRANCH_CLASHES,
  BRANCH_SIX_COMBINES,
  STEM_CLASHES,
} from "../../shared/bazi/relations.ts";
import { branchPalace, chart, palace, relation } from "./chart.mjs";
import { chosenDirections, verifyPeriod } from "./electionItems.mjs";
import {
  boardEvidence,
  boardExclusions,
  electionDateExclusion,
  electionEvidence,
  electionMonth,
  electionRoomLimit,
  originalElectionChart,
  periodEnd,
} from "./election.mjs";
import { electionPatternIssue } from "./combinations.mjs";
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
  return originalElectionChart(c);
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

// W27 第 1859 段只说伏吟选冲日、反吟选合日。按实务口授取原问时支，
// 据 W09 第 524–525 段查六冲、六合。星门同向只算一次，一伏一反时按口授先冲，合日只作对照。
function openingDay(original) {
  const hour = original.pillars[3][1];
  const days = [],
    reasons = [];
  for (const [pattern, name, pairs] of [
    ["伏吟", "六冲", BRANCH_CLASHES],
    ["反吟", "六合", BRANCH_SIX_COMBINES],
  ]) {
    if (!original.patterns.some(x => x.endsWith(pattern))) continue;
    const [a, b] = pairs.find(([a, b]) => hour === a || hour === b);
    const day = a === hour ? b : a;
    days.push(day);
    reasons.push(pattern + "取" + name + "，查" + day + "日");
  }
  if (!days.length) return null;
  const text =
    days.length === 2
      ? "星门一伏一反，先冲开伏吟，取" +
        days[0] +
        "日。反吟六合的" +
        days[1] +
        "日仅供对照。"
      : reasons[0] + "。";
  return { days, text: "按实务取原问" + hour + "时，" + text };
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
  const exclusions = boardExclusions(planned);
  // 手填可带秒，不能拿月表取整后的时段代替交节当下的开店盘。
  // 禁日、整局限制与天刑已有分项，另补开店方位、时干和格局的拒因。
  const ordinary = electionEvidence(planned);
  const launch = ordinary.cases.find(v => v.topic === "launch");
  const gate = ordinary.cells[launch.n];
  // 同宫临蛇、四害或门方不合时，仍需列明普通择吉已核出的主干限制。
  const reason = ordinary.exclusions.length
    ? electionRoomLimit(gate)
    : launch.reason;
  const launchLimit = !periodEnd(time)
    ? "当晚子时不另列"
    : launch.pass
      ? ""
      : [...new Set([reason, electionPatternIssue(gate, ordinary.pillars)])]
          .filter(Boolean)
          .join("，");
  const rule = openingDay(original);
  const dayFit = rule && {
    matches: day[1] === rule.days[0],
    text:
      "拟日" +
      day +
      (day[1] === rule.days[0]
        ? "，符合原问时支取日条件。"
        : day[1] === rule.days[1]
          ? "，仅合原问时支，未冲开伏吟。"
          : "，不符合原问时支取日条件。"),
  };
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
    ...(dayFit && { dayFit }),
    ...(genBranches && { genBranches }),
    dateExclusion: electionDateExclusion(time.slice(0, 10)),
    hourLabel: ordinary.hourGod.label,
    launchLimit,
    // 拟办盘只读开门本宫。被剔除的分项也可能有格名，不能当作实选。
    launch: {
      direction: launch.direction,
      skyGod: gate.god,
      earthGod: gate.earthGod,
      pattern: launch.pass && !launchLimit ? launch.pattern : null,
    },
    exclusions,
    five: exclusions.includes("五不遇时"),
    rows,
  };
}

function birthPalace(original, year) {
  if (typeof year !== "string" || year.length !== 2 || year.trim() !== year)
    throw Error("请填本人出生年完整干支，如戊午");
  return locateAux(original, { kind: "year", value: year }).n;
}

// W27 ¶631、1855–1860。拟日、拟时各查一次。年命与日干同宫也只取年命一次。
function openingSupport(birth, day, date, hour) {
  let birthCount = 0;
  const missing = [];
  const reasons = [];
  for (const [name, pillar] of [
    ["拟日", date],
    ["拟时", hour],
  ]) {
    const n = branchPalace(pillar[1]);
    const source = name + pillar + "落" + palace(n) + "宫";
    const helps = link => ["同宫", "比和", "我生"].includes(link);
    const toBirth = relation(n, birth);
    const toDay = relation(n, day);
    if (helps(toBirth)) {
      birthCount++;
      reasons.push(describe(source, "年命宫", toBirth));
    } else if (helps(toDay)) {
      reasons.push(describe(source, "日干宫", toDay));
    } else {
      missing.push(name);
      reasons.push(source + "，未能生扶或比和年命宫、日干宫");
    }
  }
  return { birthCount, missing, reason: reasons.join("，") + "。" };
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
  const palaceNotes = [];
  for (const n of new Set(marks.map(([n]) => n))) {
    const p = cells[n];
    const limits = [...p.labels, ...p.blocks];
    if (p.god === "腾蛇") limits.push("临腾蛇");
    if (limits.length) {
      const text = p.name + "宫" + limits.join("、") + "。";
      palaceNotes.push({ n, text });
      notes.push(text);
    }
  }
  notes.push(
    schedule
      ? "单次拟办核对不能替代整月开业选时。"
      : "只读原问局。选择拟办时间后再查干支冲克。"
  );
  return {
    ...(schedule && {
      schedule,
      support: openingSupport(birth, day, schedule.day, schedule.hour),
    }),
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
    dayRule: openingDay(original),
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
    palaceNotes,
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
      for (const { n, direction, pattern } of items) {
        const cell = period.board.cells[n];
        const at = schedule.launch;
        if (
          at.direction !== direction ||
          at.pattern !== pattern ||
          at.skyGod !== cell.god ||
          at.earthGod !== cell.earthGod
        )
          throw Error(
            "拟办开门与开店时段的方位、格局或八神不一致，请重新查询。"
          );
        results.push({
          time: schedule.time,
          hourLabel: period.board.hourGod.label,
          endExclusive: period.endExclusive,
          ...at,
          ...(schedule.genBranches && { genBranches: schedule.genBranches }),
          ...(schedule.dayFit && { dayFit: schedule.dayFit }),
          flags: [...flags],
        });
      }
    }
  }
  return results;
}

// W27 ¶631、1855–1860。日时地支各回原问宫，年命优先。
// 普通开店自然盘先筛过整局、取用方与时神。未入选者不得从手填或旧月表补入。
export function openingChoice(c, year, month) {
  const rows = openingMonth(c, year, month);
  const comparisons = [];
  const no = reason => ({ rows, pick: null, reason, comparisons });
  if (!rows.length) return no("该月问时之后没有普通开店候选。");
  const { open, links, birth, day, chain, dayRule } = openingReview(c, year);
  if (links.openBirth === "我克")
    return no(
      (chain
        ? "原问开门经生门连生年命，但也直克年命，先后未明。"
        : "原问开门宫克年命宫。") +
        describe("休门宫", "年命宫", links.restBirth) +
        "，休门另核，不借用拜访时段。"
    );
  if (links.openBirth !== "我生")
    return no(
      describe("原问开门宫", "年命宫", links.openBirth) + "，未见开门生年命。"
    );
  const dates = rows.filter(v => !v.dayFit || v.dayFit.matches);
  if (!dates.length)
    return no("本月候选没有符合取日条件的" + dayRule.days[0] + "日。");
  const clear = dates.filter(v => !v.flags.length);
  if (!clear.length)
    return no(
      (dayRule ? "符合原问时支取日条件的" : "") +
        "候选日时均与问事日或年命有冲克。"
    );
  const candidates = clear.filter(
    v => open !== 8 || v.genBranches?.some(Boolean)
  );
  if (!candidates.length)
    return no("原问开门入艮墓，无冲克的日时均不逢未、申。");
  let pick = null;
  for (const slot of candidates) {
    const [date, hour] = chart(slot.time).pillars.slice(2);
    const support = openingSupport(birth, day, date, hour);
    comparisons.push({ slot, ...support });
    const { birthCount, missing, reason } = support;
    // 同等条件沿用月表先后，保留同月其他时段供回查。
    if (!missing.length && (!pick || birthCount > pick.birthCount))
      pick = {
        slot,
        birthCount,
        reason:
          "原问开门落" +
          palace(open) +
          "宫，生年命所在的" +
          palace(birth) +
          "宫。" +
          reason,
      };
  }
  return pick
    ? { rows, pick, comparisons }
    : no("无冲克的候选中，未找到日、时都生扶或比和年命宫或日干宫的时段。");
}
