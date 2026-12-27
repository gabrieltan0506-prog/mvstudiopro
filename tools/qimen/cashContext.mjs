import { getSolarTermsOfYear } from "../../shared/bazi/solarTerms.ts";
import { HIDDEN_STEMS, tenGod } from "../../shared/bazi/constants.ts";
import {
  detectRelationsWithExternal,
  BRANCH_HARMS_ADJACENT_OR_FORCE,
} from "../../shared/bazi/relations.ts";
import { position } from "../../server/services/fullReport/engine/structure.ts";

const marginDays = 3;
const civilDay = date => Date.parse(date + "T00:00:00Z") / 86400000;

// 第44课 26:21。按北京时间公历日对读，不以换日后的日柱代公历，不改交节瞬间。
export function nearTerm(date) {
  const day = civilDay(date);
  for (const term of getSolarTermsOfYear(Number(date.slice(0, 4)))) {
    const when = term.beijingTime.slice(0, 10);
    const delta = day - civilDay(when);
    if (Math.abs(delta) <= marginDays)
      return { date: when, name: term.name, isJie: term.isJie, delta };
  }
  return null;
}

// 北京公历日取交接当天和前后各三天，再与当前有效节月、运段求交。
// 区间端点沿用月表整秒，不以中气、子初或公历零点提前换月。
export function termSpans(from, to) {
  if (!from || !to || from >= to) return [];
  const years = new Set([from.slice(0, 4), to.slice(0, 4)]);
  const midnight = day =>
    new Date(day * 86400000).toISOString().slice(0, 10) + " 00:00:00";
  const spans = [];
  for (const year of years) {
    for (const term of getSolarTermsOfYear(Number(year))) {
      const date = term.beijingTime.slice(0, 10);
      const day = civilDay(date);
      const left = midnight(day - marginDays),
        right = midnight(day + marginDays + 1);
      const start = left < from ? from : left;
      const end = right > to ? to : right;
      if (start < end)
        spans.push({ name: term.name, isJie: term.isJie, date, start, end });
    }
  }
  return spans;
}

// 只复核与原局的冲根及须比较双方力量的穿。月带年作背景，日只对原局。
// 酉戌看燥湿、寅巳另判，不拿相邻或力量条件代替。
export function branchTrace(natal, external, context = []) {
  if (external.only === "stem") return [];
  const { branches } = detectRelationsWithExternal(
    [...natal.natal, ...context],
    [external],
    {
      profile: "mangpai",
      luckAnnualInteraction: false,
    }
  );
  const out = [];
  for (const r of branches) {
    const original = r.members.find(m =>
      natal.natal.some(p => p.position === m.position)
    );
    if (!original) continue;
    const root = position[original.position] + "支" + original.char;
    if (
      r.type === "sixClash" &&
      r.effective &&
      natal.details.roots.includes(root)
    ) {
      out.push({ kind: "root", root, branch: external.branch });
      continue;
    }
    if (r.type !== "harm") continue;
    const from = r.members.find(m => m.position === r.from);
    const to = r.members.find(m => m.position === r.to);
    if (
      !BRANCH_HARMS_ADJACENT_OR_FORCE.some(
        ([x, y]) => from?.char === x && to?.char === y
      )
    )
      continue;
    const holds = r.effective && r.conditionStatus === "holds";
    const stem = HIDDEN_STEMS[to.char][0];
    out.push({
      kind: "harm",
      original: root,
      branch: external.branch,
      from: from.char,
      to: to.char,
      holds,
      target: holds ? { stem, god: tenGod(natal.dm, stem) } : null,
      note: r.conditionNote,
    });
  }
  return out;
}
