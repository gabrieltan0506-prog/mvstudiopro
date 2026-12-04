/**
 * 护神受伤 → 可能事件应期（站长 2026-12-04 裁定，引擎通用规则）。
 *
 * 引擎（shared/bazi/guardian.ts）找出「贵点组 + 护神」与各年大运（当令天干那一半）/ 流年天干对护神的克、合；
 * 这里按贵点所主的事落到勾选项：贵点为财 → 财运；男命财为妻 → 感情。贵点为官杀 → 事业；女命官杀为夫 → 感情。
 * 克护神 = 受伤；合护神 = 可能受伤（力量轻）。同一项同一年已有应期点时，把原因并进那一点，不另出；
 * 没有时补一个只到年的点（每项总数不超过 BAZI_TIMING_POINTS_MAX，满了就不补）。流月不看。
 */
import { findNobleGuardians, getYearsContext, guardianHurtsInYear, type BaziChart, type GuardianHurt, type TimingOptions } from "../../../shared/bazi";
import type { BaziTopic } from "../../../shared/baziDiagnosis";
import { BAZI_TIMING_POINTS_MAX, gregorianDatesZh, isBeforeTimingMonth, softenTimingText, type ComposedTimingPoints, type TimingMonthRef, type TimingPointDraft } from "./timingPoints";

const EVENT_ZH: Record<"wealth" | "relationship" | "career", { hurt: string; maybe: string; mild: string }> = {
  wealth: { hurt: "钱上容易破财，投资、借贷、合伙要多留一手", maybe: "钱上可能有些损耗，力量轻，留意大额支出", mild: "钱上有轻微损耗，有人挡着，留意大额支出就好" },
  relationship: { hurt: "感情上容易出问题，与伴侣多沟通、多体谅", maybe: "感情上可能有些摩擦，力量轻，多沟通就过得去", mild: "感情上有轻微摩擦，有人缓着，多沟通就过得去" },
  career: { hurt: "工作、名分上容易出问题，变动前多想一步", maybe: "工作上可能有些波动，力量轻，稳住手上的事", mild: "工作上有轻微波动，有人挡着，稳住手上的事" },
};

/** 贵点所主的事 → 勾选项 */
export function guardianTopicsOf(kind: "财" | "官杀", gender: "male" | "female"): BaziTopic[] {
  if (kind === "财") return gender === "male" ? ["wealth", "relationship"] : ["wealth"];
  return gender === "female" ? ["career", "relationship"] : ["career"];
}

export function guardianHurtsOf(chart: BaziChart, years: readonly number[], timing: TimingOptions = {}): GuardianHurt[] {
  const gs = findNobleGuardians(chart);
  if (!gs.length) return [];
  return years.flatMap((y) => guardianHurtsInYear(chart, gs, y, timing));
}

const sentence = (pts: readonly string[]) => pts.map((p) => p.replace(/[。；;，,\s]+$/, "")).filter(Boolean).join("；") + (pts.length ? "。" : "");

/** 把护神受伤并进各项应期点（就地返回新对象，不改入参） */
export function mergeGuardianPoints(byTopic: ComposedTimingPoints, args: {
  chart: BaziChart;
  years: readonly number[];
  topics: readonly BaziTopic[];
  timing?: TimingOptions;
  notBefore?: TimingMonthRef | null;
  maxPerTopic?: number;
}): ComposedTimingPoints {
  const hurts = guardianHurtsOf(args.chart, args.years, args.timing ?? {});
  if (!hurts.length) return byTopic;
  const max = args.maxPerTopic ?? BAZI_TIMING_POINTS_MAX;
  const out: ComposedTimingPoints = { ...byTopic };
  const gender = args.chart.input.gender;
  const yearGz = new Map(getYearsContext(args.chart, { fromYear: Math.min(...args.years), toYear: Math.max(...args.years) }).map((y) => [y.year, y.annual.ganzhi]));
  for (const topic of args.topics) {
    if (topic !== "wealth" && topic !== "relationship" && topic !== "career") continue;
    const mine = hurts.filter((h) => guardianTopicsOf(h.guardian.nobleKind, gender).indexOf(topic) >= 0);
    if (!mine.length) continue;
    const list = (out[topic] ?? []).slice();
    const byYear = new Map<number, GuardianHurt[]>();
    for (const h of mine) {
      if (isBeforeTimingMonth(args.notBefore ?? null, h.year, 0)) continue;
      byYear.set(h.year, [...(byYear.get(h.year) ?? []), h]);
    }
    for (const [year, hs] of Array.from(byYear.entries()).sort((a, b) => a[0] - b[0])) {
      const hurt = hs.some((h) => h.severity === "hurt");
      const level: "hurt" | "mild" | "maybe" = hurt ? "hurt" : hs.some((h) => h.severity === "mild") ? "mild" : "maybe";
      const reasons = hs.map((h) => softenTimingText(h.reasonZh));
      const existing = list.find((d) => d.year === year);
      if (existing) {
        const reasonPoints = existing.reasonPoints.concat(reasons.filter((r) => existing.reasonPoints.indexOf(r) < 0)).slice(0, 8);
        const i = list.indexOf(existing);
        list[i] = { ...existing, reasonPoints, reasonZh: sentence(reasonPoints), sourceIds: existing.sourceIds.concat(["guardian"]) };
        continue;
      }
      if (list.length >= max) continue;
      const eventZh = softenTimingText(EVENT_ZH[topic][level]);
      const g = gregorianDatesZh(year, null, null, []);
      const draft: TimingPointDraft = {
        id: `tp-${topic}-${year}-0-guardian`,
        topic,
        year,
        monthNo: 0,
        whenZh: `${yearGz.get(year) ?? ""}年`,
        monthRangeZh: g.monthRangeZh,
        datesZh: g.datesZh,
        eventZh: `${eventZh}。`,
        reasonZh: sentence(reasons),
        likelihood: "possible",
        score: level === "hurt" ? 3 : level === "mild" ? 2 : 1,
        sensitivity: "none",
        eventPoints: [eventZh],
        reasonPoints: reasons,
        sourceIds: ["guardian"],
        source: "guardian",
        gregorian: g.gregorian,
      };
      list.push(draft);
    }
    list.sort((a, b) => a.year - b.year || a.monthNo - b.monthNo);
    out[topic] = list;
  }
  return out;
}
