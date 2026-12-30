import { annualBirthAction, fundingAction } from "./readingNotes";
import { checkedBirthPalaces } from "./engine/birthReading";
import { monthCashNote, monthWorkNote } from "./engine/birthMonth";
import { z } from "zod";
import { qimenLabels, qimenMethods } from "../../../shared/qimenMethod";
import { matchesBirthLayout, validPillar } from "../../../shared/bazi/yinPan";
import type {
  BirthGrid,
  FullReportView,
  ReportPoint,
  ReportReminder,
  ReportPhase,
  ViewAnalysis,
  ViewMonth,
  WellnessIndex,
  WellnessGuide,
  ReadingCitation,
} from "../../../shared/fullReportView";
import { checkLibraries } from "./dossier";
import { seasonKitchen } from "./book/seasonKitchen";
import { practicalCheck, displayedEvents } from "./book/month";
import { elementCycle } from "./book/elementTabs";
import { readingFromIssueDay } from "./issueRange";
import { relationshipWindows } from "./engine/relationshipAdvice";
import { interfaceText } from "./language";
import { periodFrom, TIME_ZONE } from "./period";
import type { Report } from "./report";
import { bookSequence } from "./book/sequence";

function readingPages(d: Report) {
  const order = bookSequence(d);
  const position = (id: string) => {
    const index = order.indexOf(id);
    return index < 0 ? invalid() : index + 1;
  };
  return {
    natal: position("natal"),
    strength: position("strength"),
    themes: position("themes"),
    annual: position("annual"),
    actions: position("annual-actions"),
    alerts: position("alerts"),
    months: Object.fromEntries(
      d.months.map(m => [m.id, position("m-" + m.id)])
    ),
  };
}

const invalid = (): never => {
  throw Error("命书内容或阅读范围不完整");
};
const cn = (s: string) =>
  typeof s === "string" && s.trim() ? interfaceText(s) : invalid();
const words = (ss: readonly string[]) => ss.map(cn);

// 只投影已核定的公開資料。時令引文與本期實際安排的主題未必相同，分別定位。
function wellnessGuide(d: Report) {
  const { seasons, prevention } = checkLibraries(
    d.reference.seasons,
    d.reference.prevention
  );
  if (
    d.version.seasons !== seasons.version ||
    d.version.prevention !== prevention.version
  )
    return invalid();
  const citation = (v: ReadingCitation): ReadingCitation => ({
    title: cn(v.title),
    publisher: cn(v.publisher),
    region: cn(v.region),
    version: cn(v.version),
    checkedAt: v.checkedAt,
    url: v.url,
    locator: cn(v.locator),
  });
  const seasonal = (id: string) => {
    const source = seasons.sources[id] ?? invalid();
    return citation({ ...source, locator: source.scope });
  };
  const guide: WellnessGuide = {
    scope: cn(seasons.scope),
    safety: cn(seasons.safety),
    calendar: seasonal("hko"),
    excerpts: [],
    comparisons: [],
  };
  const excerpts = new Map<string, number>();
  for (const [id, p] of Object.entries(seasons.passages)) {
    excerpts.set(id, guide.excerpts.length);
    guide.excerpts.push({
      chapter: cn(p.chapter),
      quote: cn(p.quote),
      plain: cn(p.plain),
      context: cn(p.context),
      citations: [seasonal(p.sourceId), seasonal(p.corroborationId)],
    });
  }
  const topics = new Map<string, number>();
  function locate(
    longitude: number,
    name: string,
    plan: Report["months"][number]["terms"][number]["plan"]
  ) {
    const { focus, climateFocus } = plan;
    const term =
      seasons.terms.find(v => v.longitude === longitude && v.nameCN === name) ??
      invalid();
    const excerpt = excerpts.get(term.passageId) ?? invalid();
    if (
      !seasons.sources[focus] ||
      !(
        focus === term.focus ||
        ["diet", "stress", "sleep", "activity"].includes(focus) ||
        (focus === climateFocus &&
          ((focus === "heat" && term.focus === "cold") ||
            (focus === "cold" && term.focus === "heat")))
      )
    )
      return invalid();
    if (
      climateFocus !== undefined &&
      climateFocus !== "heat" &&
      climateFocus !== "cold"
    )
      return invalid();
    const climate = climateFocus
      ? (prevention.topics.find(t => t.id === climateFocus) ?? invalid())
      : undefined;
    if (
      plan.extraCaution !==
      (climate && climate.id !== focus ? climate.exceptions : undefined)
    )
      return invalid();

    if (d.kitchen.youth) {
      if (!guide.comparisons.length) {
        guide.scope = "家长和学生按实际需要安排作息，节气按北京时间列出。";
        guide.safety = "饮食由家长核对，已有饮食或活动限制时优先遵守。";
        const citations = [guide.calendar];
        if (d.kitchen.age === 0)
          for (const [slug, title, locator] of [
            [
              "when-what-and-how-to-introduce-solid-foods",
              "开始辅食",
              "准备信号与质地",
            ],
            ["choking-hazards", "防范进食噎呛", "食物处理与进食看护"],
          ])
            citations.push({
              title,
              publisher: "美国疾病控制与预防中心",
              region: "美国",
              version: "网页",
              checkedAt: "2026-12-30",
              locator,
              url:
                "https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/" +
                slug +
                ".html",
            });
        guide.comparisons.push({
          title: "家庭日程",
          audience: "家长和学生",
          readings: [],
          traditional: "节气标记时序。",
          modern: "按当地环境和孩子的实际需要安排。",
          evidence: "节气按北京时间标注。",
          agreement: "按季节调整日常安排。",
          difference: "节气和当地的天气可能不一致。",
          uncertainty: "不能用日分判断身体情况。",
          exceptions: guide.safety,
          seekCare: "成长和饮食有疑问时由家长咨询儿科医生。",
          citations,
        });
      }
      return { excerpt, comparison: 0 };
    }
    // 相同主題可重用現代預防對照，當期的冷熱、限水及急救來源則須逐節選取。
    const ids = new Set([focus]);
    if (climateFocus) ids.add(climateFocus);
    if (focus === "activity") ids.add("moveSafe");
    if (plan.exception === term.exception)
      for (const id of term.sourceIds)
        if (id === "fluidLimit" || id === "heatAid") ids.add(id);
    const position = (comparison: number) => {
      // 同一網頁可能分別引用不同段落。兩份資料經 citation 統一欄位順序後才比對。
      const seen = new Set(
        guide.comparisons[comparison].citations.map(c => JSON.stringify(c))
      );
      const citations = Array.from(ids, seasonal).filter(c => {
        const key = JSON.stringify(c);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return {
        excerpt,
        comparison,
        ...(citations.length ? { citations } : {}),
      };
    };
    const found = topics.get(focus);
    if (found !== undefined) return position(found);
    const topic = prevention.topics.find(t => t.id === focus) ?? invalid();
    const comparison = guide.comparisons.length;
    topics.set(focus, comparison);
    guide.comparisons.push({
      title: cn(topic.title),
      traditional: cn(topic.traditional),
      readings: topic.traditionRefs.map(id => excerpts.get(id) ?? invalid()),
      modern: cn(topic.modern),
      evidence: cn(topic.evidence),
      agreement: cn(topic.agreement),
      difference: cn(topic.difference),
      uncertainty: cn(topic.uncertainty),
      audience: cn(topic.audience),
      exceptions: cn(topic.exceptions),
      seekCare: cn(topic.seekCare),
      citations: topic.sourceIds.map(id => {
        const source = prevention.sources.find(v => v.id === id) ?? invalid();
        return citation({ ...source, publisher: source.issuer });
      }),
    });
    return position(comparison);
  }
  return { guide, locate };
}
function point(m: { level: number; label: string }): ReportPoint {
  const { level, label } = m;
  if (level !== -1 && level !== 0 && level !== 1) return invalid();
  return { level, label: cn(label) };
}
const phases = (rows: ReportPhase[]) =>
  rows.map(({ start, endExclusive, luck, active, early }) => ({
    start,
    endExclusive,
    luck,
    active,
    early,
  }));

// 颜色与纸本使用相同的根、贵点和印星。只传结果，不下发取色规则。
function palette(d: Report): FullReportView["palette"] {
  const cycle = elementCycle(d).map(c => ({
    element: c.el,
    ink: "#" + c.tone,
    paper: "#" + c.fade,
  }));
  return {
    cycle,
    mainElement: cycle[0].element,
    accentElement: cycle[1].element,
    main: cycle[0].ink,
    accent: cycle[1].ink,
    paper: cycle[0].paper,
  };
}
function timing(
  period: Report["years"][number] | Report["months"][number],
  steps: ReportPhase[]
) {
  return relationshipWindows(period, steps).map(t => ({
    ...t,
    weight: cn(t.weight),
    detail: cn(t.detail),
  }));
}
// 逐项取出书内图表和可执行结论。分析原文、推导和问卷均不出服务端。
function analysisOf({ analysis: a }: Report): ViewAnalysis {
  if (a.cards.length !== 4 || a.strengths.length !== 5) return invalid();
  return {
    cards: a.cards.map(v => ({
      name: cn(v.name),
      pillar: v.pillar,
      area: cn(v.area),
      god: cn(v.god),
      weight: v.weight,
      branch: v.branch,
      hidden: v.hidden.map(h => ({ stem: h.stem, god: cn(h.god) })),
    })),
    strengths: a.strengths.map(s => ({
      element: s.element,
      weight: s.weight,
      available: s.available,
      constrained: s.constrained,
    })),
    power: words(a.power),
    noble: words(a.noble),
    careerLines: a.careerLines.map(l => ({
      title: cn(l.title),
      plan: cn(l.plan),
      review: cn(l.review),
    })),
    gates: a.capacity.rows.map(({ year, title, marks, total }) => {
      if (marks.length !== 3 || marks.some(x => ![null, 0, 0.5, 1].includes(x)))
        return invalid();
      const complete = marks.every(x => x !== null);
      if (
        complete &&
        total !== null &&
        marks.reduce<number>((n, x) => n + (x ?? 0), 0) !== total
      )
        return invalid();
      return {
        year,
        title: cn(title),
        marks: marks.slice(),
        total: complete ? total : null,
      };
    }),
  };
}

// 服务端只投影可读宫位，显式过滤以后可能附带的私库字段。
const outer = z
  .number()
  .int()
  .min(1)
  .max(9)
  .refine(n => n !== 5);
const gridSchema = z.object({
  method: z.enum(qimenMethods),
  pillars: z.array(z.string().refine(validPillar)).length(4),
  dun: z.enum(["阴", "阳"]),
  ju: z.number().int().min(1).max(9),
  chief: outer,
  gate: outer,
  day: outer,
  hour: outer,
  cells: z
    .array(
      z.object({
        n: z.number().int(),
        name: z.string(),
        sky: z.string().regex(/^[乙丙丁戊己庚辛壬癸]{0,2}$/),
        ground: z.string().regex(/^[乙丙丁戊己庚辛壬癸]{1,2}$/),
        star: z.string().regex(/^[蓬任冲辅英芮柱心]?$/),
        door: z.string().regex(/^[休生伤杜景死惊开]?$/),
        god: z.enum([
          "",
          "值符",
          "腾蛇",
          "太阴",
          "六合",
          "白虎",
          "玄武",
          "九地",
          "九天",
        ]),
        void: z.boolean(),
        horse: z.boolean(),
        pressure: z.boolean(),
      })
    )
    .length(9),
});

function readGrid(value: unknown, name: string): BirthGrid {
  const parsed = gridSchema.safeParse(value);
  if (!parsed.success) return invalid();
  const g = parsed.data;
  if (qimenLabels[g.method] !== cn(name) || !matchesBirthLayout(g))
    return invalid();
  return g;
}

// 只能接收服务端完成归属校验后生成的报告。长版授权由调用端从已核实的权益提供。
export function interactiveView(
  d: Report & { legacyPages?: boolean },
  options?: { extendedAuthorized?: boolean; issueDay?: string }
): FullReportView {
  if (d.scope === "extended" && options?.extendedAuthorized !== true)
    throw Error("需要长版权益");
  if (
    (d.scope !== "extended" && d.scope !== "basic") ||
    d.version.scope !== d.scope ||
    d.version.book !== 3 ||
    d.timezone !== TIME_ZONE ||
    d.months.length !== (d.scope === "basic" ? 24 : 73)
  )
    return invalid();
  // 先按完整节月验算，再取本单的可见范围。旧版原书的首月仍按原件显示。
  const visible =
    options?.issueDay !== undefined && !d.legacyPages && d.scope === "basic"
      ? readingFromIssueDay(d, options.issueDay)
      : d;
  const { guide, locate } = wellnessGuide(d);
  const youth = d.kitchen.youth;
  const periods = periodFrom(d.months[0].id);
  const annual = periods.filter(
    m => d.scope === "extended" || m.year < periods[0].year + 5
  );
  const yearIds = Array.from(new Set(annual.map(m => m.year)));
  if (
    d.years.length !== yearIds.length ||
    d.annualPeriods.length !== yearIds.length ||
    d.analysis.capacity.rows.some(r => !yearIds.includes(r.year))
  )
    return invalid();
  // 出生盘固定，旧书允许整册未排，新书不得缺年或在不同年份混入别的排法。
  const firstBirth = d.years[0]?.birthReading;
  if (
    d.years.some(({ birthReading: b }) =>
      firstBirth === undefined
        ? b !== undefined
        : !b ||
          !firstBirth ||
          !Array.isArray(b.rows) ||
          !b.rows.length ||
          !b.name ||
          b.name !== firstBirth.name ||
          b.natal !== firstBirth.natal ||
          !b.natal.startsWith(b.name) ||
          b.rules !== firstBirth.rules
    )
  )
    return invalid();
  const grid =
    firstBirth?.grid === undefined
      ? undefined
      : readGrid(firstBirth.grid, firstBirth.name);
  const years = d.years.map((y, i) => {
    const t = d.annualPeriods[i],
      calendar = annual.filter(m => m.year === y.year);
    if (
      y.year !== yearIds[i] ||
      y.year !== t.year ||
      y.pillar !== calendar[0].yearPillar ||
      t.start !== calendar[0].start ||
      t.endExclusive !== calendar.at(-1)!.endExclusive
    )
      return invalid();
    const issued = visible.annualPeriods[i];
    const birth = visible.years[i].birthReading;
    if (birth) {
      if (grid) {
        if (
          i &&
          JSON.stringify(readGrid(birth.grid, birth.name)) !==
            JSON.stringify(grid)
        )
          return invalid();
      } else if (
        birth.grid !== undefined ||
        birth.rows.some(r => r.palaces !== undefined)
      )
        return invalid();
    }
    if (
      birth &&
      (birth.rows.length !== issued.phases.length ||
        birth.rows.some((r, j) => {
          const phase = issued.phases[j];
          return (
            r.start !== phase.start ||
            r.endExclusive !== phase.endExclusive ||
            r.luck !== phase.luck ||
            r.active !== phase.active ||
            r.early !== phase.early
          );
        }))
    )
      return invalid();
    return {
      year: y.year,
      pillar: y.pillar,
      start: issued.start,
      endExclusive: t.endExclusive,
      phases: phases(issued.phases),
      timing: youth ? [] : timing(y, issued.phases),
      ...(birth
        ? {
            birthReading: {
              ...(grid ? { grid } : {}),
              natal: cn(birth.natal),
              rules: cn(birth.rules),
              rows: birth.rows.map(row => {
                const {
                  start,
                  endExclusive,
                  luck,
                  active,
                  early,
                  evidence,
                  detail,
                  palaces,
                } = row;
                return {
                  start,
                  endExclusive,
                  luck,
                  active,
                  early,
                  ...(grid
                    ? {
                        palaces:
                          checkedBirthPalaces(
                            grid,
                            y.pillar,
                            active,
                            palaces
                          ) ?? invalid(),
                      }
                    : {}),
                  evidence: cn(evidence),
                  detail: cn(youth ? detail : detail + fundingAction(row)),
                };
              }),
            },
          }
        : {}),
      money: point(y.money),
      work: point(y.work),
      home: point(y.home),
      capacity: point(y.capacity),
      // 旧长版正文混有推导，网页只取结构化结论。
      summary:
        d.scope === "basic"
          ? cn(y.summary)
          : [y.work, y.money, y.home].map(x => cn(x.label)).join("，") + "。",
      remedy:
        d.scope === "basic"
          ? cn(
              youth
                ? y.remedy
                : y.remedy + annualBirthAction(birth, d.kitchen?.age)
            )
          : cn(y.capacity.label),
    };
  });
  const reminders: ReportReminder[] = [];
  const months = d.months.map((m, i): ViewMonth => {
    const p = periods[i];
    const issued = visible.months[i];
    if (
      m.id !== p.id ||
      m.start !== p.start ||
      m.endExclusive !== p.endExclusive ||
      m.pillar !== p.pillar ||
      m.year !== p.year ||
      m.yearPillar !== p.yearPillar ||
      m.terms.length !== 2 ||
      !m.events.length ||
      m.days.length !== p.days.length
    )
      return invalid();
    const days = m.days.map(({ date, score, signals, plan }, j) => {
      if (
        date !== p.days[j].date ||
        !Number.isInteger(score * 10) ||
        score < 1 ||
        score > 5
      )
        return invalid();
      return {
        date,
        score,
        signals: signals.map(s => cn(s)),
        plan: plan
          ? {
              doLabel: cn(plan.doLabel),
              watchLabel: cn(plan.watchLabel),
              action: cn(plan.action),
              caution: cn(plan.caution),
            }
          : undefined,
      };
    });
    // 与精简本的行动表相同，补注优先；无补注时只给当前情境对应的条件。
    const notes = displayedEvents(m);
    const practical = practicalCheck(m);
    const selected = notes.length ? notes : [practical.event];
    const events = selected.map(e => ({
      theme: cn(e.theme),
      trigger: cn(e.trigger),
      prepare: cn(e.prepare),
      act: cn(e.act),
      review: cn(e.review),
    }));
    for (const e of events)
      reminders.push({
        kind: "conditional",
        month: m.id,
        start: issued.start,
        endExclusive: m.endExclusive,
        title: e.theme,
        detail: e.trigger,
      });
    for (const item of issued.attention) {
      if (
        !days.some(d => d.date === item.start) ||
        !days.some(d => d.date === item.end) ||
        item.end < item.start
      )
        return invalid();
      reminders.push({
        kind: "focus",
        month: m.id,
        start: item.start,
        endExclusive: new Date(Date.parse(item.end) + 86400000)
          .toISOString()
          .slice(0, 10),
        title: cn(item.topic),
        detail: cn(item.condition) + "，" + cn(item.action),
      });
    }
    for (const a of issued.appointments ?? []) {
      if (
        !days.some(v => v.date === a.date) ||
        !["已约体检", "已约复诊", "已约接种"].includes(cn(a.title))
      )
        return invalid();
      reminders.push({
        kind: "appointment",
        month: m.id,
        start: a.date,
        endExclusive: new Date(Date.parse(a.date) + 86400000)
          .toISOString()
          .slice(0, 10),
        title: cn(a.title),
        detail: "以实际预约为准，不按日分调整。",
      });
    }
    // 仅索引已入书的两项时序，不将个人问卷或另行授权的每周方案带进图表。
    const terms = m.terms.map((v, j): WellnessIndex => {
      const t = p.terms[j];
      if (
        t.at !== v.at ||
        t.longitude !== v.longitude ||
        t.name !== cn(v.plan.name)
      )
        return invalid();
      const plan = v.plan;
      const meal =
        d.scope === "basic"
          ? seasonKitchen(
              plan.name,
              i < 12 ? 0 : 1,
              d.kitchen,
              d.menuStyle,
              d.taste
            )
          : undefined;
      return {
        ...locate(t.longitude, t.name, plan),
        alternative: cn(plan.alternative),
        track: cn(plan.week),
        advice: cn(plan.routine + plan.habit + plan.frequency + plan.climate),
        caution: cn(plan.exception + (plan.extraCaution ?? "")),
        ...(youth && meal
          ? {
              advice: cn(meal.routine),
              track: cn(issued.remedy),
              alternative: cn(issued.events[0].act),
              caution: "请家人按实际需要调整安排。饮食限制优先。",
            }
          : {}),
        ...(meal ? { clothing: cn(meal.clothing) } : {}),
        ...(meal && plan.suppressMenu === false
          ? {
              menu: {
                dish: cn(meal.dish),
                ingredients: cn(meal.ingredients),
                method: cn(meal.method + "　選菜理由　" + meal.reason),
                alternative: cn(meal.alternative),
              },
            }
          : {}),
        month: m.id,
        start:
          t.at.slice(0, 10) < issued.start ? issued.start : t.at.slice(0, 10),
        endExclusive: p.terms[j + 1]?.at.slice(0, 10) ?? p.endExclusive,
        at: t.at,
        longitude: t.longitude,
        name: t.name,
        label: youth ? t.name + " · 日常安排" : cn(v.plan.label),
      };
    });
    const position = monthWorkNote(issued.basis);
    const cash = monthCashNote(issued.basis);
    return {
      id: m.id,
      year: m.year,
      yearPillar: m.yearPillar,
      pillar: m.pillar,
      start: issued.start,
      endExclusive: m.endExclusive,
      phases: phases(issued.phases),
      timing: youth ? [] : timing(issued, issued.phases),
      money: point(m.money),
      work: point(m.work),
      tag: cn(m.tag),
      tendency:
        (d.scope === "basic" ? cn(m.tendency) : events[0].trigger) +
        (position ? " " + cn(position) + "。" : ""),
      action: d.scope === "basic" ? cn(issued.action) : events[0].act,
      remedy:
        (d.scope === "basic" ? cn(m.remedy) : events[0].review) +
        (cash ? " " + cn(cash) + "。" : ""),
      check: notes.length
        ? events.map(e => e.trigger + "，" + e.act).join(" ")
        : cn(practical.copy),
      events,
      terms: terms.filter(t => t.endExclusive > issued.start),
      days: days.filter(day => day.date >= issued.start),
    };
  });
  return {
    scope: d.scope,
    ...(d.scope === "basic" ? { pages: readingPages(d) } : {}),
    locale: "zh-Hans",
    timezone: TIME_ZONE,
    palette: palette(d),
    axes: [
      {
        id: "year",
        label: "流年",
        modes: ["chart", "table"],
        series: ["work", "money", "home", "capacity"],
      },
      {
        id: "month",
        label: "节月",
        modes: ["chart", "table"],
        series: ["work", "money"],
      },
      {
        id: "day",
        label: "流日",
        modes: ["chart", "table"],
        series: ["score"],
      },
    ],
    analysis: analysisOf(d),
    years,
    months,
    ...(youth
      ? {
          youth,
          learningLabel:
            d.kitchen.age! < 6 ? ("陪伴" as const) : ("学习" as const),
        }
      : {}),
    guide,
    wellness: months.flatMap(m => m.terms),
    reminders,
  };
}
