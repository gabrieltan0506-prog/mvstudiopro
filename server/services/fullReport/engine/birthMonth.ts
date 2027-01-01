import { monthPlatformEvidence } from "../../../../shared/bazi/yinPlatform";
import type { YinPan } from "../../../../shared/bazi/yinPan";
import {
  branchPalace,
  projectYinPeriod,
} from "../../../../shared/bazi/yinBirth";
import {
  branchMatch,
  type capitalAndSales,
  fundingSources,
  fundingNote,
} from "../../../../shared/bazi/yinBusiness";
import type { CalendarMonth } from "./calendar";
import type { MonthLayer } from "./monthContrast";

// 只把四种审过范围的月度结论带到读本。日格、原始推导和临时复盘记录不参与。
const notes = {
  support: "本月八字與奇門均見崗位支持，先確認誰能調配人手",
  pressure: "本月八字與奇門均見崗位阻力，先確認交接權限和期限",
  singleSupport: "本月奇門單看崗位有助力，先核實誰能協調資源",
  singlePressure: "本月奇門單看崗位有阻力，先核實由誰審批或代辦",
};
const dated = /^(\d{4}-\d{2}-\d{2}) 至 (\d{4}-\d{2}-\d{2})，/;
export function isWorkNote(line: string) {
  return Object.values(notes).includes(line.replace(dated, "本月"));
}
export function monthWorkNote(basis: readonly string[]) {
  return basis.filter(isWorkNote).join("。");
}

// 各段相同才写整月。异段只列有依据的起止日，右端按日历的开区间折回一天。
function phaseNotes(m: CalendarMonth, values: string[]) {
  if (values.every(t => t === values[0]))
    return values.slice(0, 1).filter(Boolean);
  return m.phases.flatMap((p, i) => {
    if (!values[i]) return [];
    const end = new Date(Date.parse(p.endExclusive) - 86400000)
      .toISOString()
      .slice(0, 10);
    return [p.start + " 至 " + end + "，" + values[i].replace(/^本月/, "")];
  });
}

export function monthWorkEvidence(
  pan: YinPan,
  m: CalendarMonth,
  layers: readonly MonthLayer[]
) {
  const { direction } = monthPlatformEvidence(pan, m.pillar[1]);
  if (!direction || m.phases.length !== layers.length) return [];
  // 运年只排除反向，不能替代流月加入合断。
  return phaseNotes(
    m,
    layers.map(({ luck, annual, monthly }) => {
      if (
        (luck.vector.work + annual.vector.work) * direction < 0 ||
        monthly.hits.some(h => h.area === "work" && h.sign * direction < 0)
      )
        return "";
      if (monthly.vector.work === direction)
        return direction > 0 ? notes.support : notes.pressure;
      if (!monthly.vector.work)
        return direction > 0 ? notes.singleSupport : notes.singlePressure;
      return "";
    })
  );
}

// 资金和交易分开核实。接触原宫或对宫仅提示核账，不推断盈亏、金额或到账日。
const checks = {
  capital: "先查周轉款的可用餘額，未到帳的款項另列",
  sales: "逐單核對交付、驗收和實收，成交不等於到帳",
  both: "分開核對可用餘額、已驗收訂單與實收款",
  limited: "臨時支援只作應急，借款與營業實收分列",
  pending: "口頭承諾不計入帳，支援與借款另列",
  support: "支援與借款分列，營業收入只計實收",
};
export function isCashNote(line: string) {
  return Object.values(checks).includes(line.replace(dated, ""));
}
export function monthCashNote(basis: readonly string[]) {
  return basis.filter(isCashNote).join("。");
}
// 出书日可能在换运当日或之后。整月提示不变，分段提示只保留可见日期。
export function clipMonthNotes(basis: string[], start: string) {
  return basis.flatMap(line => {
    const dates = dated.exec(line);
    if (!dates || (!isCashNote(line) && !isWorkNote(line)) || start <= dates[1])
      return [line];
    return start > dates[2] ? [] : [start + line.slice(10)];
  });
}
export function monthCashEvidence(
  pan: YinPan,
  m: CalendarMonth,
  cash: ReturnType<typeof capitalAndSales>
) {
  if (!cash) return [];
  const n = branchPalace(m.pillar[1]);
  const contact = branchMatch(n, cash.capital.n);
  const capital = contact && cash.capitalMarks.length;
  const sales = branchMatch(n, cash.sales.n) && cash.salesMarks.length;
  const result: string[] = [];
  if (capital || sales)
    result.push(
      capital && sales ? checks.both : capital ? checks.capital : checks.sales
    );
  if (!contact) return result;
  const support = m.phases.map(p => {
    const sources = fundingSources(pan, [
      projectYinPeriod(pan, m.yearPillar, p.active),
    ]);
    if (!sources.length) return "";
    if (sources.some(s => s.limited)) return checks.limited;
    return fundingNote(cash.capital) ? checks.pending : checks.support;
  });
  return [...result, ...phaseNotes(m, support)];
}
