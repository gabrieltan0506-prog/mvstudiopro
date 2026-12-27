import type { BaziChart } from "./chart";
import { ganzhiFromIndex } from "./constants";
import {
  yearGanzhiIndex,
  computeFourPillars,
  computeTimeBasis,
  type TimeBasis,
} from "./pillars";
import { SOLAR_TERMS, getSolarTermsOfYear } from "./solarTerms";
import { atTerm, termRule, termNumbers, type TermRule } from "./qimenCalendar";
import { qimenMethods, type QimenMethod } from "../qimenMethod";
export { qimenLabels, qimenMethods } from "../qimenMethod";
import { gregorianToLunar } from "./lunar";
import {
  branchPalace,
  makeTermPan,
  makeYinPan,
  replayPan,
  relation,
  validPillar,
  type YinInput,
  type YinPan,
} from "./yinPan";
export { makeYinPan, relation, branchPalace, palace, ring } from "./yinPan";

export const YIN_METHOD = "daojia-yinpan-four-numbers-v1" as const;
export type BirthSeed = YinInput & {
  method: typeof YIN_METHOD | "zhirun" | "chaibu";
  rule?: TermRule;
  sourcePillars: readonly string[];
  leap: boolean;
  solar: boolean;
  dst: boolean;
  advanced: boolean;
  zi: boolean;
};
// 出生瞬间定至点与交节。仅时辰按原书提前五分钟，子初换日，不把交节时刻整体前移。
export function yinAt(
  basis: TimeBasis,
  method: QimenMethod = "yinpan"
): YinInput & Omit<BirthSeed, "sourcePillars"> {
  if (!qimenMethods.includes(method)) throw Error("请选择排法");
  const t = basis.utcMs;
  if (!Number.isFinite(t)) throw Error("缺少起局时刻");
  const year = new Date(t).getUTCFullYear();
  const terms = getSolarTermsOfYear(year);
  const summer = terms.find(term => term.name === "夏至")!.utcMs;
  const winter = terms.find(term => term.name === "冬至")!.utcMs;
  const local = basis.effectiveLocal;
  const advanced =
    method === "yinpan" && local.hour % 2 === 0 && local.minute >= 55;
  const fp = computeFourPillars(
    advanced
      ? {
          ...basis,
          effectiveLocal: {
            ...local,
            hour: local.hour + 1,
            minute: local.minute - 55,
          },
        }
      : basis,
    false
  );
  const date = fp.dayPillarDate;
  const lunar = gregorianToLunar(date.year, date.month, date.day);
  // 王氏第七讲 42:13–43:21，定局年数随春节变，不能直接取立春年柱。
  const lunarBranch = ganzhiFromIndex(yearGanzhiIndex(lunar.year)).branch;
  const pillars = [
    fp.pillars.year,
    fp.pillars.month,
    fp.pillars.day,
    fp.pillars.hour,
  ].map(x => x.stem + x.branch);
  const setup = method === "yinpan" ? undefined : termRule(method, t, date);
  const dun =
    method === "yinpan"
      ? t < summer || t >= winter
        ? "阳"
        : "阴"
      : termNumbers(method, setup!, pillars[2]).dun;
  return {
    method: method === "yinpan" ? YIN_METHOD : method,
    ...(setup ? { rule: setup } : {}),
    pillars,
    lunarBranch,
    lunarMonth: lunar.month,
    lunarDay: lunar.day,
    leap: lunar.isLeapMonth,
    dun,
    advanced,
    zi: local.hour === 23 || (advanced && local.hour === 22),
    solar: basis.mode === "trueSolar",
    dst:
      "chinaDst" in basis &&
      !!(basis as BaziChart["timeBasis"]).chinaDst?.applied,
  };
}

// 只保留复算需要的干支、月日数和规则标记，不另存出生时分、经度、地址。
export function birthYinSeed(
  chart: BaziChart,
  method: QimenMethod = "yinpan"
): BirthSeed {
  if (!chart.timeBasis) throw Error("生时奇门需要出生日期和时辰");
  if (
    chart.timeBasis.chinaDst?.ambiguous ||
    chart.timeBasis.chinaDst?.nonexistent
  )
    throw Error("出生时刻位于夏令时跳时或重复区间，请核对时差");
  const sourcePillars = chart.pillarNames.map(k => chart.pillars[k].ganzhi);
  return { ...yinAt(chart.timeBasis, method), sourcePillars };
}
// 仅允许同一出生时刻的两种日界与交时差异。不能靠伪造换日标记替换任意干支。
function next(g: string) {
  const a = "甲乙丙丁戊己庚辛壬癸",
    b = "子丑寅卯辰巳午未申酉戌亥";
  return a[(a.indexOf(g[0]) + 1) % 10] + b[(b.indexOf(g[1]) + 1) % 12];
}
export function restoreYinPan(seed: BirthSeed, pillars: readonly string[]) {
  if (
    !seed ||
    !Array.isArray(seed.sourcePillars) ||
    seed.sourcePillars.length !== 4 ||
    pillars.length !== 4 ||
    !Array.isArray(seed.pillars) ||
    seed.pillars.length !== 4 ||
    !pillars.every((v, i) => validPillar(v) && v === seed.sourcePillars[i]) ||
    ![seed.leap, seed.solar, seed.dst, seed.advanced, seed.zi].every(
      v => typeof v === "boolean"
    ) ||
    seed.pillars[0] !== pillars[0] ||
    seed.pillars[1] !== pillars[1] ||
    (seed.zi && seed.pillars[3]?.[1] !== "子") ||
    (seed.advanced && seed.pillars[3]?.[1] === "子" && !seed.zi) ||
    !(
      (seed.pillars[2] === pillars[2] && !(seed.zi && seed.advanced)) ||
      (seed.zi && seed.pillars[2] === next(pillars[2]))
    ) ||
    seed.pillars[3] !== (seed.advanced ? next(pillars[3]) : pillars[3])
  )
    throw Error("出生盘与原四柱不一致");
  // 春节和立春最多相隔一个年支。时家两法的实际节气须与月支一致。
  const order = "子丑寅卯辰巳午未申酉戌亥";
  const gap = Math.abs(
    order.indexOf(seed.lunarBranch) - order.indexOf(pillars[0][1])
  );
  if (gap !== 0 && gap !== 1 && gap !== 11) throw Error("农历年支与年柱不符");
  if (seed.rule) {
    const i = SOLAR_TERMS.findIndex(t => t.name === seed.rule?.current);
    const j = SOLAR_TERMS.findIndex(t => t.name === seed.rule?.chosen);
    if (
      i < 0 ||
      j < 0 ||
      order[(Math.floor(i / 2) + 1) % 12] !== pillars[1][1] ||
      ![0, 1, 23].includes((i - j + 24) % 24)
    )
      throw Error("用局节气与月柱不符");
  }
  return { ...panFromSeed(seed), purpose: "birth" as const };
}

function panFromSeed(seed: Omit<BirthSeed, "sourcePillars">) {
  if (seed.method === YIN_METHOD && !seed.rule) return makeYinPan(seed);
  if (
    (seed.method === "chaibu" || seed.method === "zhirun") &&
    seed.rule &&
    !seed.advanced
  )
    return makeTermPan(seed, seed.method, seed.rule);
  throw Error("排法与参数不一致");
}
// 逐笔复盘与问事共用北京时间校验。单独取八字流日时不另起问事盘。
export function beijingTimeBasis(time: string) {
  if (
    typeof time !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(time)
  )
    throw Error("请填完整的北京时间");
  const [year, month, day, hour, minute, second = 0] = time
    .split(/[-T:]/)
    .map(Number);
  if (
    year < 1901 ||
    year > 2099 ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > new Date(Date.UTC(year, month, 0)).getUTCDate()
  )
    throw Error("请核对日期与时间，支持 1901 至 2099 年");
  return computeTimeBasis({
    year,
    month,
    day,
    hour,
    minute,
    second,
    timezoneOffsetMinutes: 480,
    trueSolar: false,
  });
}
function questionTime(time: string, method: QimenMethod) {
  const basis = beijingTimeBasis(time);
  const seed = yinAt(basis, method);
  const term = atTerm(basis.utcMs);
  const flags: string[] = [];
  if (seed.advanced) flags.push("按原书提前五分钟交时");
  if (seed.zi) flags.push("子初换日");
  return { seed, term, flags };
}

export function questionChart(time: string, method: QimenMethod = "yinpan") {
  const { seed, term, flags } = questionTime(time, method);
  const pan = panFromSeed(seed);
  if (seed.leap && method === "yinpan") pan.flags.push("闰月按同名月份取数");
  return {
    ...pan,
    purpose: "question" as const,
    time,
    flags: [...pan.flags, ...flags],
    term,
  };
}

export function manualChart(
  time: string,
  ju: number,
  method: QimenMethod = "yinpan"
) {
  if (arguments.length > 3) throw Error("自选局不能指定阴阳遁");
  const { seed, term, flags } = questionTime(time, method);
  const pan = replayPan(
    { ...panFromSeed(seed), purpose: "question", time },
    ju
  );
  return Object.freeze({
    ...pan,
    pillars: Object.freeze(pan.pillars),
    time,
    flags: [...pan.flags, ...flags],
    term,
  });
}

// 岁运只投到同一生时盘。大运取八字已算好的当令字。对照层不回写八字权重。
export function projectYinPeriod(
  pan: YinPan,
  annual: string,
  active: string | null
) {
  if ("manual" in pan) throw Error("自选局不能代入生时岁运");
  if (!validPillar(annual)) throw Error("流年干支不完整");
  const self = pan.locate(pan.pillars[2][0]),
    platform = pan.locate(pan.pillars[3][0]);
  function at(symbol: string) {
    if (!/^[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]$/.test(symbol))
      throw Error("岁运取字不明");
    const stem = "甲乙丙丁戊己庚辛壬癸".includes(symbol);
    const n = stem ? pan.locate(symbol) : branchPalace(symbol);
    const cell = pan.cells[n];
    return {
      symbol,
      n,
      name: cell.name,
      door: cell.door,
      star: cell.star,
      god: cell.god,
      marks: pan.marks(n, pan.method === "yinpan" && stem ? symbol : undefined),
      toSelf: relation(self, n),
      toPlatform: relation(platform, n),
      opposesSelf: n + self === 10,
    };
  }
  return {
    self,
    platform,
    luck: active === null ? null : at(active),
    yearStem: at(annual[0]),
    yearBranch: at(annual[1]),
  };
}
