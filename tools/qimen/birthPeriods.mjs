import { getAnnualSpans } from "../../shared/bazi/timing.ts";
import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { sameRecord } from "./electionTarget.mjs";

// 同一套四柱和宫位也可能因顺逆行、出生分钟不同而交运有别。
// 按原生日与运表复排，允许只传原年表中连续的一段。缺失部分不能外推。
export function matchesBirthPeriods(b, pan, year, selected) {
  if (
    pan?.purpose !== "birth" ||
    pan.manual ||
    !["yinpan", "chaibu", "zhirun"].includes(pan.method) ||
    !Number.isInteger(year?.year) ||
    !Array.isArray(year.segments) ||
    !year.segments.length
  )
    return false;
  const {
    pan: original,
    years: [source],
  } = getBirthQimenYears(b, { year: year.year }, pan.method);
  if (
    source.annual !== year.annual ||
    ![
      "dun",
      "ju",
      "center",
      "chief",
      "gate",
      "head",
      "four",
      "pillars",
      "cells",
    ].every(key => sameRecord(original[key], pan[key]))
  )
    return false;
  const first = source.segments.findIndex(s => sameRecord(s, year.segments[0]));
  if (
    first < 0 ||
    !year.segments.every((s, i) => sameRecord(source.segments[first + i], s))
  )
    return false;
  if (selected === undefined) return true;
  if (!selected) return false;
  // 原段允许降为近似、缺起止或不列节月。其余字段仍须与同一段一致。
  return year.segments.some(s => {
    if (s === selected) return true;
    const reduced = { ...s };
    if (selected.approximate === true) reduced.approximate = true;
    for (const key of ["from", "to"]) {
      if (selected[key] === null) reduced[key] = null;
      else if (!Object.hasOwn(selected, key)) delete reduced[key];
    }
    if (Array.isArray(selected.monthNos) && !selected.monthNos.length)
      reduced.monthNos = [];
    return sameRecord(reduced, selected);
  });
}

// 仅用于已核对的原运段。年界四舍五入后可能与交运显示为同一秒，
// 用原表两端一起匹配，缺段时不能把剩下的首尾段延至立春。
export function birthInterval(chart, year, segment) {
  if (segment.approximate || !segment.from || !segment.to) return;
  const [annual] = getAnnualSpans(chart, { year: year.year });
  const source = annual.segments.find(
    s =>
      s.from?.beijingTime === segment.from && s.to?.beijingTime === segment.to
  );
  if (!source) throw Error("请核对原运段起止时刻");
  // 只在原表交运时刻与本段起点一致时对照。换令、提前进气均不能借用交运日。
  const start = source.from.utcMs;
  const t = annual.transition;
  const localStart =
    t?.at?.utcMs === start && t.to.step === segment.luck?.step
      ? t.atLocal
      : null;
  return { start, end: source.to.utcMs, localStart };
}

export function birthSegmentAt(chart, year, ms) {
  return year.segments.find(segment => {
    const span = birthInterval(chart, year, segment);
    return span && span.start <= ms && ms < span.end;
  });
}
