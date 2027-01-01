import { canUseFinanceStar } from "../../shared/bazi/yinBusiness.ts";
import { mainPair, pairUses } from "./layoutPairs.mjs";
import { starPhase, doorPhase } from "../../shared/qimenInk.ts";
import { generates, controls } from "../../shared/bazi/constants.ts";
import { localCombinations } from "./patternConditions.mjs";
import { favorableNames, layoutCatalog } from "./favorableLayout.mjs";
import { adversePair, wonderControl } from "./combinations.mjs";
import { electionDirection, restRestriction } from "./doorDirections.mjs";
import { oppositeReview } from "./opposite.mjs";
import { layoutOptions } from "./shift.mjs";
import { ring, chart } from "./chart.mjs";

// W22 1080–1125。扩展格供审阅，未核定的格不能绕过六格选印。
export const baseNames = [
  ...new Set([
    ...Object.values(pairUses).map(row => row[0]),
    ...layoutCatalog.map(([name]) => name),
  ]),
];
export const extraNames = [
  "天遁",
  "人遁",
  "三奇贵人升殿",
  "真诈",
  "休诈",
  "三奇之灵（吉道清灵）",
  "欢仪",
];
export function combinations(b, n) {
  const cell = b.cells[n];
  if (!["休", "生", "开"].includes(cell.door)) return [];
  const names = favorableNames(b, n);
  const match = mainPair(cell);
  if (match && !names.includes(match)) names.unshift(match);
  for (const { name } of localCombinations(cell, n))
    if (extraNames.includes(name)) names.push(name);
  if (b.chief === n && "乙丙丁".includes(cell.sky[0])) names.push("欢仪");
  return names;
}
function conflicts(x) {
  return [adversePair(x), wonderControl(x)?.name].filter(Boolean);
}
// 自选布局另审第三宫，不套普通择吉八门方。宫克门为受制，门克宫仍按门迫待解。
function bridgeDoor(x) {
  if (!controls(x.phase, doorPhase[x.door])) return "";
  return (
    restRestriction(x) ||
    x.phase + "克" + x.door + "门" + doorPhase[x.door] + "，门受制，不取"
  );
}
// 相克只试查两段相生的第三宫，不移动日时、不消除原盘标记。
export function bridges(b, places) {
  const a = b.cells[b.day],
    d = b.cells[b.hour];
  const [from, to] = controls(a.phase, d.phase) ? [a, d] : [d, a];
  if (!controls(from.phase, to.phase)) return [];
  return ring.flatMap(n => {
    const x = b.cells[n];
    if (!generates(from.phase, x.phase) || !generates(x.phase, to.phase))
      return [];
    const outside = places.length > 0 && !places.includes(n);
    const issues = [
      outside && "不在可摆方位",
      bridgeDoor(x),
      ["腾蛇", "螣蛇", "騰蛇"].includes(x.god) && "腾蛇",
      x.sky.startsWith("庚") && "庚居首",
      ...x.blocks,
      ...conflicts(x),
    ].filter(Boolean);
    const opposite = oppositeReview(b, [n]);
    const state = issues.length
      ? "不取"
      : x.labels.length || opposite.pending
        ? "先解再核"
        : "通关待审";
    return [
      {
        n,
        ...(outside ? { outside } : {}),
        path: from.phase + "生" + x.phase + "、" + x.phase + "生" + to.phase,
        issues,
        state,
        opposite,
        patterns: combinations(b, n),
      },
    ];
  });
}
export function wealth(b, sector) {
  const n = ring.find(n => b.cells[n].door === "生"),
    x = b.cells[n];
  const star = x.star;
  const used = [b.day, b.hour].includes(n);
  const eligible = canUseFinanceStar(star, sector);
  return {
    n,
    star,
    used,
    text:
      (eligible ? "生门财星 · " : "生门 · ") +
      x.direction +
      "天" +
      star +
      (!eligible
        ? "（仅演艺行业可取财，本盘不取）"
        : star === "心"
          ? "（实务优先）"
          : star === "英"
            ? "（仅演艺行业取财，非上选）"
            : star === "辅"
              ? "（求财非上选）"
              : "") +
      (used ? " · 在日时取用宫" : " · 在日时宫外"),
  };
}
// W09 ¶3446 为用神天心。W21 ¶504、564–566 限生门星门相生，不推广到其他门。
export function starReason(x, sector) {
  const reasons = [];
  if (x.star === "心") reasons.push("天心临用神");
  if (x.door === "生" && canUseFinanceStar(x.star, sector)) {
    const a = starPhase[x.star],
      b = doorPhase[x.door];
    if (generates(a, b)) reasons.push("天" + x.star + "生助生门");
    if (generates(b, a)) reasons.push("生门生天" + x.star);
  }
  return reasons.join("、");
}
// 同宫只算一次，四害与其他限制供复核，不删盘。
export const roleMatch = x =>
  ["休", "生", "开"].includes(x.door) &&
  x.names.includes(pairUses[x.pair]?.[0]);
export const gateMatch = r =>
  !r.compareOnly && r.fits && r.roles.length > 0 && r.roles.every(roleMatch);
// 同时用于当下和整月。主表包含受限盘，不能只按吉格或门名推送到场。
export const directReview = r => !!r && gateMatch(r) && r.status === "组合待审";
// 开局与整月共用原位单布条件。没有星格的盘仍须查冲克，成主格的不重复列。
export function restAtOrigin(c, trial, places, entry) {
  const b = trial.board;
  if (
    trial.delta ||
    trial.issues.length ||
    trial.opposite.pending ||
    b.day !== b.hour ||
    b.cells[b.day].door !== "休" ||
    directReview(entry)
  )
    return;
  const checked = entry ?? auditTrial(c, trial, places, undefined, true);
  if (checked.limits.length) return;
  return layoutOptions(c, {
    places: places.length ? places : ring,
    withLife: false,
  })?.options.find(o => !o.delta && !o.opposite.pending)?.rest;
}
export const layoutSource = r =>
  (r.original === r.ju ? "原局" : "自选") + (r.delta ? "顺转" : "原位");
// 单宫对照只放宽成格宫数，日时均须吉门。壬丙双向排除，四害另标。
export const singleMatch = r =>
  !r.compareOnly &&
  r.fits &&
  r.roles.length === 2 &&
  r.roles.every(
    x =>
      ["休", "生", "开"].includes(x.door) && !["壬丙", "丙壬"].includes(x.pair)
  ) &&
  r.roles.filter(roleMatch).length === 1;
export const shortMatch = r =>
  singleMatch(r) &&
  roleMatch(r.roles[0]) &&
  r.roles.every(electionDirection) &&
  !r.limits.length;
export function auditTrial(
  c,
  t,
  places,
  original = chart(c.time).ju,
  compareOnly = false,
  sector
) {
  const b = t.board,
    ns = [...new Set([b.day, b.hour])];
  const roles = ns.map(n => ({
    n,
    // 日时分宫时，总项 fits 不能区分是哪一方超界。复排和选印均按转后宫号核对。
    ...(places.length && !places.includes(n) ? { outside: true } : {}),
    names: combinations(b, n),
    star: b.cells[n].star,
    direction: b.cells[n].direction,
    door: b.cells[n].door,
    pair: b.cells[n].sky[0] + b.cells[n].ground[0],
    marks: b.cells[n].labels,
    reason: starReason(b.cells[n], sector),
  }));
  const names = [...new Set(roles.flatMap(r => r.names))];
  if (!compareOnly && !names.length && !roles.some(r => r.reason)) return null;
  // 兼格只列不同格名，其他宫不借给日时。四害、受制等仍须逐宫另核。
  const middle = t.supports ? [] : bridges(b, places);
  const other = ring
    .filter(n => !ns.includes(n))
    .flatMap(n => {
      const x = b.cells[n],
        matches = combinations(b, n);
      if (!matches.length) return [];
      const doorLimit = middle.some(m => m.n === n)
        ? bridgeDoor(x)
        : electionDirection(x)
          ? ""
          : "门向不合";
      return [
        {
          n,
          direction: x.direction,
          door: x.door,
          names: matches,
          limits: [
            ...x.labels,
            ...x.blocks,
            ...conflicts(x),
            ...(doorLimit ? [doorLimit] : []),
            ...(x.god === "腾蛇" ? ["腾蛇"] : []),
            ...(x.sky.startsWith("庚") ? ["庚居首"] : []),
            ...(places.length && !places.includes(n) ? ["方位外"] : []),
          ],
        },
      ];
    });
  const total = new Set([...names, ...other.flatMap(o => o.names)]).size;
  const missing = roles
    .filter(r => !r.names.length && !r.reason)
    .map(r => (r.n === b.day ? "日" : "时") + "宫未见星格依据");
  const limits = [
    ...t.otherLimits.filter(s => s !== "两宫相克"),
    ...ns.flatMap(n =>
      conflicts(b.cells[n]).map(v => b.cells[n].direction + v)
    ),
  ];
  const way =
    middle.find(x => x.state === "通关待审") ??
    middle.find(x => x.state === "先解再核");
  const pending = !t.clear || t.opposite.pending || way?.state === "先解再核";
  const status = compareOnly
    ? "单盘对照"
    : !t.fits
      ? "方位外"
      : missing.length
        ? "仅一宫命中"
        : limits.length
          ? "另有限制"
          : !t.supports && !way
            ? "无合适通关宫"
            : pending
              ? "四害待解"
              : way
                ? "通关待审"
                : "组合待审";
  const money = wealth(b, sector);
  const checked = [...ns, ...middle.map(m => m.n)].map(n => b.cells[n]);
  const hurt = checked.some(x => x.door === "伤"),
    conflict = checked.some(x => x.blocks.some(y => y.includes("悖格")));
  return {
    compareOnly,
    original,
    other,
    total,
    hurt,
    conflict,
    opposite: t.opposite.rows,
    time: c.time,
    ju: c.ju,
    dun: c.dun,
    delta: t.delta,
    names,
    roles,
    missing,
    limits,
    middle,
    money,
    status,
    paired: !missing.length,
    fits: t.fits,
  };
}

// W22 只取成格条件。用途单列 W36，不回写自动选用资格。
export const traditionalUses = {
  天遁: "上书、求官、经商、婚姻及行军",
  地遁: "建造、修缮、安营",
  人遁: "和谈、求贤、婚姻、交易及探察",
  风遁: "古代用兵时察风向，讲究顺风",
  云遁: "求雨、设营、造军械。乙加辛兼青龙逃走，投资不取",
  龙遁: "水上事务、修桥、凿井",
  虎遁: "安营、修建。乙辛或庚居首另有限制",
  神遁: "开路、治河、造像、教习",
  "鬼遁（原记鬼盾）": "古代隐蔽行动。此处只核开门一式",
};
