import { mainPair } from "./layoutPairs.mjs";
import { names } from "./patternBook.mjs";
import { adversePair, wonderControl } from "./combinations.mjs";

// W22 ¶1095–1100、1122–1123。值使随盘转，禄位按转入宫重核。
const guardHours = new Set(["庚午", "己卯", "戊子", "丁酉", "丙午", "乙卯"]);
export function jadeGuard(c, n) {
  return (
    c.gate === n &&
    c.cells[n].ground[0] === "丁" &&
    guardHours.has(c.pillars[3])
  );
}
export function fortuneSeat(sky, n) {
  return { 乙: 3, 丙: 4, 丁: 9 }[sky] === n;
}
// W35 ¶481–484、W27 ¶932。依现场口授先列丁戊再列戊丁，不给其他格打分。
const pairs = ["丁戊", "戊丁", "丙戊", "戊丙"];
export const layoutCatalog = [
  ...pairs.map(p => [names[p][0][0], p[0] + "加" + p[1]]),
  ["奇游禄位", "乙到震、丙到巽或丁到离"],
  ["玉女守门", "值使门临地盘主干丁，时柱为" + [...guardHours].join("、")],
];
export function favorableNames(board, n) {
  const { door, sky, ground } = board.cells[n];
  if (!["休", "生", "开"].includes(door)) return [];
  const pair = sky[0] + ground[0];
  const hits = pairs.includes(pair) ? [names[pair][0][0]] : [];
  if (fortuneSeat(sky[0], n)) hits.push("奇游禄位");
  if (jadeGuard(board, n)) hits.push("玉女守门");
  return hits;
}

// 只汇出日时两宫。实际方位、相克、整局和其他禁项不因四害待解而自动放行。
export function layoutHits(rows) {
  const hits = [];
  for (const { c, trials } of rows) {
    for (const v of trials) {
      if (!v.fits) continue;
      const b = v.board;
      const roles = [...new Set([b.day, b.hour])].map(n => {
        const x = b.cells[n];
        return {
          role: b.day === b.hour ? "日时" : n === b.day ? "日" : "时",
          direction: x.direction,
          door: x.door,
          patterns: favorableNames(b, n),
          harms: x.labels,
          control: [adversePair(x), wonderControl(x)?.name]
            .filter(Boolean)
            .join("、"),
        };
      });
      if (!roles.some(r => r.patterns.length)) continue;
      const full = roles.every(r => r.patterns.length);
      const validPair = [...new Set([b.day, b.hour])].every(n =>
        mainPair(b.cells[n])
      );
      const state = !full
        ? "仅一宫命中"
        : !validPair || v.otherLimits.length || roles.some(r => r.control)
          ? "另有限制"
          : v.clear && !v.opposite.pending
            ? "无四害待审"
            : "四害待解";
      hits.push({
        ju: c.ju,
        delta: v.delta,
        state,
        opposite: v.opposite,
        roles,
        limits: v.otherLimits,
      });
    }
  }
  return hits;
}
