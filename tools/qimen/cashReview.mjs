import { matchesBirthPeriods } from "./birthPeriods.mjs";
import { tombBranch } from "./tombReview.mjs";
import { matchesCashBirth, firstEntryTrial } from "./sameBirthPillars.mjs";
import { wealthConstraint } from "../../server/services/fullReport/engine/wealthConstraint.ts";
// 与命书共用纯计算函数。实绩只交给 compareOutcome，不参与任何一层的计算。
import { branchTrace, nearTerm } from "./cashContext.mjs";
import { observe } from "../../server/services/fullReport/engine/indicators.ts";
import { natalOf } from "../../server/services/fullReport/engine/structure.ts";
import { computeFourPillars } from "../../shared/bazi/pillars.ts";
import { getAnnualSpans } from "../../shared/bazi/timing.ts";
import { formatLocal } from "../../shared/bazi/solarTerms.ts";
import { capitalAndSales, branchMatch } from "../../shared/bazi/yinBusiness.ts";
import { beijingTimeBasis, branchPalace } from "../../shared/bazi/yinBirth.ts";

const pillar = p => p.stem + p.branch;
export const supported = s =>
  s.luck &&
  !s.approximate &&
  !s.monthAsLuck &&
  s.from &&
  s.to &&
  ["stem", "branch"].includes(s.half);
// 每个立春年只占一行。逐笔核对按年查首项，整月按年月记账，不能让两份同年运表互相遮蔽。
function orderedYears(years) {
  if (!Array.isArray(years)) return false;
  let last = -Infinity;
  for (const row of years) {
    if (
      !Number.isInteger(row?.year) ||
      row.year <= last ||
      !Array.isArray(row.segments) ||
      !row.segments.length
    )
      return false;
    for (const part of row.segments) if (!part) return false;
    last = row.year;
  }
  return true;
}
export function canReview(pan, years, b) {
  return (
    pan?.purpose === "birth" &&
    pan.method === "yinpan" &&
    !pan.manual &&
    orderedYears(years) &&
    years.some(y => y.segments.some(supported)) &&
    (b === undefined ||
      (matchesCashBirth(b, pan) &&
        years.every(y => matchesBirthPeriods(b, pan, y))))
  );
}
function moneyLayer(label, value, o) {
  const hits = o.hits.filter(h => h.area === "money");
  const signs = new Set(hits.map(h => h.sign));
  return {
    label,
    value,
    capacity: o.hits.filter(h => h.area === "capacity").map(h => h.text),
    level: o.vector.money,
    opposed: signs.has(-1) && signs.has(1),
    hits,
  };
}

export function cashLayers(b, s, yearName, monthName, dayName) {
  const natal = natalOf(b.pillarNames.map(k => b.pillars[k].ganzhi));
  const base = observe(natal, "annual", yearName);
  const active = s.luck[s.half];
  const firstTrial = firstEntryTrial(s);
  const luckLabel = firstTrial
    ? "首运前进气试算"
    : s.earlyEntry
      ? "提前进气"
      : "大运";
  const trace = [];
  function inspect(layer, value, context = [], activeStemOrBranch, climate) {
    const o = observe(
      natal,
      layer,
      value,
      context,
      activeStemOrBranch,
      climate
    );
    const label = {
      luck: luckLabel,
      annual: "流年",
      monthFlow: "流月",
      daily: "流日",
    }[layer];
    trace.push(
      ...branchTrace(natal, o.external, context).map(row => ({
        ...row,
        layer: label,
      }))
    );
    return o;
  }
  const luck = inspect("luck", s.luck.ganzhi, [base.external], active);
  const annual = inspect("annual", yearName, [luck.external]);
  const monthly = inspect(
    "monthFlow",
    monthName,
    [base.external],
    undefined,
    luck.external
  );
  const layers = [
    moneyLayer(luckLabel, s.luck.ganzhi + " · 看" + active, luck),
    moneyLayer("流年", yearName, annual),
    moneyLayer("流月", monthName, monthly),
  ];
  if (firstTrial) layers[0].firstTrial = true;
  // 这是当令运与原局之间的关系，不受后录的实际盈亏、房租或借款影响。
  if (wealthConstraint(natal, luck))
    layers[0].constraint =
      "日干制运庚为财，同一庚又合住原局的乙印。财路受牵制，不能由此推定有结余。";
  if (dayName)
    layers.push(moneyLayer("流日", dayName, inspect("daily", dayName)));
  return { layers, trace, luck, annual, monthly };
}

// 总则第 11、12、20、51、140 条。依命书的年运上下文复查流月，流日只对原局。
export function reviewCash(
  b,
  pan,
  years,
  date,
  time = "",
  reference = "12:00"
) {
  if (!canReview(pan, years, b))
    throw Error("请先选用有明确大运分段的阴盘生时盘");
  if (typeof date !== "string" || typeof time !== "string")
    throw Error("请核对日期与时间");
  const stamp = date + "T" + (time || reference);
  const basis = beijingTimeBasis(stamp);
  const year = basis.clockLocal.year;
  const { ganzhiYear, pillars, prevJie, nextJie } = computeFourPillars(
    basis,
    true
  );
  const y = years.find(v => v.year === ganzhiYear);
  if (!y) throw Error("记录不在所列流年内，请调整起始年");
  if (basis.utcMs < b.timeBasis.utcMs) throw Error("记录早于出生时刻");
  if (y.annual !== pillar(pillars.year))
    throw Error("年柱不一致，请核对出生资料");
  // 立春按实际交节毫秒划年，不能用格式化后的年首、年末秒数截掉边界。
  const local = formatLocal(basis.utcMs, 480);
  const s = y.segments.find(
    (v, i, a) =>
      v.from <= local &&
      (v.to > local ||
        (i === a.length - 1 &&
          v.to === local &&
          nextJie.name === "立春" &&
          nextJie.beijingTime === local))
  );
  if (!s || !supported(s))
    throw Error("本段尚未交运或当令字未确定，暂不核对收支");
  const { layers, trace } = cashLayers(
    b,
    s,
    y.annual,
    pillar(pillars.month),
    pillar(pillars.day)
  );
  const { capital, sales } = capitalAndSales(pan);
  const groups = [];
  for (const [label, value] of [
    ["年", y.annual],
    ["月", pillar(pillars.month)],
  ]) {
    const branch = value[1],
      n = branchPalace(branch);
    let g = groups.find(v => v.n === n);
    if (!g) {
      g = {
        n,
        labels: [],
        tombNotes: [],
        capital: branchMatch(n, capital.n),
        sales: branchMatch(n, sales.n),
      };
      groups.push(g);
    }
    g.labels.push(label + branch);
    for (const target of new Set([capital.n, sales.n])) {
      const note = tombBranch(pan, target, branch);
      if (note) g.tombNotes.push(label + branch + " · " + note);
    }
  }
  const terms = [prevJie, nextJie].filter(v => v.beijingTime.startsWith(date));
  const events = terms.map(v => {
    const time = formatLocal(Math.ceil(v.utcMs / 1000) * 1000, 480).slice(11);
    return { time, text: v.name + " " + time + " 起按新月柱" };
  });
  // 立春当天跨两个干支年，只补日内交运提示。核对资格与取字仍限上面选定的时段。
  const cuts = y.segments.slice(1).map(p => p.from);
  if (terms.some(v => v.name === "立春")) {
    const adjacent = ganzhiYear === year ? year - 1 : year;
    if (adjacent >= 1900 && adjacent <= 2099) {
      const [other] = getAnnualSpans(b, { year: adjacent });
      for (const part of other.segments.slice(1))
        cuts.push(part.from?.beijingTime);
    }
  }
  for (const cut of new Set(cuts)) {
    if (!cut?.startsWith(date)) continue;
    const unknownAtFirst =
      !time &&
      years.some(v => v.segments.some(p => firstEntryTrial(p) && p.to === cut));
    const clock = cut.slice(11);
    events.push({
      time: clock,
      text:
        clock +
        " 起换运段" +
        (unknownAtFirst ? "，交运前仅作首运前进气试算" : ""),
    });
  }
  const changes = events
    .sort((a, b) => a.time.localeCompare(b.time))
    .map(e => e.text);
  return {
    date,
    time,
    reference,
    layers,
    changes,
    groups,
    capital: capital.n,
    sales: sales.n,
    term: nearTerm(date),
    repeatedBranch:
      pillars.month.branch === pillars.day.branch ? pillars.day.branch : null,
    trace,
  };
}
// 事实与盈亏可以发生在同一分钟。只有已知盈亏才对照流日方向。
const facts = {
  family: ["家人支援", "单列家庭支持，不计入本人盈利。"],
  loan: ["借款到账", "借入款项单列，不计入本人盈利。"],
  promise: ["承诺未到账", "只记录承诺，不计入实收。"],
  rent: ["支付房租", "记录实际支出，不当作投资亏损。"],
  principal: ["收回本金", "本金与收益分开记录。"],
  receipt: ["经营回款", "收款不等于利润，另核成本。"],
};
export function cashFact(actual) {
  return Object.hasOwn(facts, actual) ? facts[actual][1] : "";
}
export const outcomes = {
  unknown: "未记录",
  gain: "盈利",
  loss: "亏损",
  liquidation: "爆仓",
  even: "持平",
  ...Object.fromEntries(
    Object.entries(facts).map(([k, [label]]) => [k, label])
  ),
};
export function outcomeDirection(daily, actual) {
  if (!Object.hasOwn(outcomes, actual)) throw Error("请核对实际结果");
  if (actual === "unknown" || cashFact(actual)) return "";
  const sign = actual === "gain" ? 1 : actual === "even" ? 0 : -1;
  return daily.opposed
    ? "正负并见"
    : daily.level === 0
      ? "没有明确方向"
      : daily.level === sign
        ? "方向相合"
        : "方向不符";
}
export function compareOutcome(daily, actual) {
  const reason = outcomeDirection(daily, actual);
  if (cashFact(actual)) return outcomes[actual] + "。" + cashFact(actual);
  if (!reason) return "";
  return (
    "实际" +
    outcomes[actual] +
    "。流日财项" +
    reason +
    "。" +
    (actual === "liquidation" ? "财项不判断爆仓或损失幅度。" : "")
  );
}
