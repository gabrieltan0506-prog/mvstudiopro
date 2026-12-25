// 网站与纸本共用节月日期和分值。浏览器只接收当前已授权的阅读内容。
export const basicScoreBands = [0, 45, 50, 55, 60] as const;
export const extendedScoreBands = [0, 35, 45, 55, 65] as const;
export type ReportAxis = "year" | "month" | "day";
export type ReportPoint = { level: -1 | 0 | 1; label: string };
export type ReportPhase = {
  start: string;
  endExclusive: string;
  luck: string;
  active: string;
  early: boolean;
};
type Range = { start: string; endExclusive: string };
export type TimingAdvice = Range & { weight: string; detail: string };
type Period = Range & {
  timing?: TimingAdvice[];
  year: number;
  pillar: string;
  phases: ReportPhase[];
  money: ReportPoint;
  work: ReportPoint;
  remedy: string;
};
export type ViewYear = Period & {
  home: ReportPoint;
  capacity: ReportPoint;
  summary: string;
};
export type ViewDay = {
  date: string;
  score: number;
  plan?: {
    doLabel: string;
    watchLabel: string;
    action: string;
    caution: string;
  };
};
export type ViewEvent = {
  theme: string;
  trigger: string;
  prepare: string;
  act: string;
  review: string;
};
export type ReadingCitation = {
  title: string;
  publisher: string;
  region: string;
  version: string;
  checkedAt: string;
  url: string;
  locator: string;
};
export type WellnessGuide = {
  scope: string;
  safety: string;
  calendar: ReadingCitation;
  excerpts: {
    chapter: string;
    quote: string;
    plain: string;
    context: string;
    citations: ReadingCitation[];
  }[];
  comparisons: {
    title: string;
    traditional: string;
    readings: number[];
    modern: string;
    evidence: string;
    agreement: string;
    difference: string;
    uncertainty: string;
    audience: string;
    exceptions: string;
    seekCare: string;
    citations: ReadingCitation[];
  }[];
};
export type WellnessIndex = Range & {
  citations?: ReadingCitation[];
  excerpt: number;
  comparison: number;
  alternative: string;
  track: string;
  month: string;
  at: string;
  longitude: number;
  advice: string;
  caution: string;
  clothing?: string;
  menu?: {
    dish: string;
    ingredients: string;
    method: string;
    alternative: string;
  };
  name: string;
  label: string;
};
export type ViewMonth = Period & {
  id: string;
  yearPillar: string;
  days: ViewDay[];
  tag: string;
  tendency: string;
  action: string;
  check: string;
  events: ViewEvent[];
  terms: WellnessIndex[];
};
export type ReportReminder = Range & {
  kind: "appointment" | "conditional" | "focus";
  month: string;
  title: string;
  detail: string;
};
export type ViewAnalysis = {
  cards: {
    name: string;
    pillar: string;
    area: string;
    god: string;
    weight: number;
    hidden: { stem: string; god: string }[];
    branch: string;
  }[];
  strengths: {
    element: string;
    weight: number;
    constrained: number;
    available: number;
  }[];
  power: string[];
  noble: string[];
  careerLines: { title: string; plan: string; review: string }[];
  gates: {
    year: number;
    title: string;
    marks: (number | null)[];
    total: number | null;
  }[];
};
export type FullReportView = {
  scope: "basic" | "extended";
  // 只索引原稿中可對照的頁，後填問卷與預約不增補原稿頁碼。
  pages?: {
    natal: number;
    strength: number;
    themes: number;
    annual: number;
    actions: number;
    alerts: number;
    months: Record<string, number>;
  };
  locale: "zh-Hans";
  timezone: "Asia/Shanghai";
  palette: {
    main: string;
    accent: string;
    paper: string;
    cycle?: { element: string; ink: string; paper: string }[];
    mainElement: string;
    accentElement: string;
  };
  axes: {
    id: ReportAxis;
    label: string;
    modes: ("chart" | "table")[];
    series: ("work" | "money" | "home" | "capacity" | "score")[];
  }[];
  analysis: ViewAnalysis;
  years: ViewYear[];
  months: ViewMonth[];
  wellness: WellnessIndex[];
  guide: WellnessGuide;
  reminders: ReportReminder[];
};
export type ReportDatum = {
  id: string;
  label: string;
  year: number;
  month?: string;
  work?: ReportPoint;
  money?: ReportPoint;
  home?: ReportPoint;
  capacity?: ReportPoint;
  score?: number;
};

// 年份用干支年，月用节月 id，日用公历日。不能按日期前缀推断所属年、月。
export function reportSeries(
  view: FullReportView,
  axis: ReportAxis,
  within?: string | number
): ReportDatum[] {
  const key = within === undefined ? undefined : String(within);
  if (axis === "year")
    return view.years.map(({ year, pillar, work, money, home, capacity }) => ({
      id: String(year),
      label: year + " " + pillar,
      year,
      work,
      money,
      home,
      capacity,
    }));
  if (axis === "month")
    return view.months
      .filter(m => key === undefined || key === String(m.year))
      .map(({ id, year, pillar, work, money }) => ({
        id,
        label: id + " " + pillar,
        year,
        month: id,
        work,
        money,
      }));
  if (axis === "day")
    return view.months
      .filter(m => key === undefined || m.id === key)
      .flatMap(m =>
        m.days.map(({ date, score }) => ({
          id: date,
          label: date,
          year: m.year,
          month: m.id,
          score,
        }))
      );
  throw Error("时间范围无效");
}

export function selectReportAxis(
  view: FullReportView,
  axis: ReportAxis,
  key?: string | number
) {
  const id = key === undefined ? reportSeries(view, axis)[0]?.id : String(key);
  const month =
    axis === "month"
      ? view.months.find(m => m.id === id)
      : axis === "day"
        ? view.months.find(m => m.start <= id && id < m.endExclusive)
        : undefined;
  const day = axis === "day" ? month?.days.find(d => d.date === id) : undefined;
  const year = view.years.find(y =>
    axis === "year" ? String(y.year) === id : y.year === month?.year
  );
  if (!year || (axis === "day" && !day))
    throw Error("所选日期不在本次阅读范围");
  const intersects = (r: Range) =>
    day
      ? r.start <= day.date && day.date < r.endExclusive
      : r.start < (month ?? year).endExclusive &&
        r.endExclusive > (month ?? year).start;
  const page = month ? view.pages?.months[month.id] : view.pages?.actions;
  return {
    reference: {
      year: year.year,
      ...(month ? { month: month.id } : {}),
      ...(day ? { date: day.date } : {}),
      ...(page ? { page } : {}),
    },
    year,
    month,
    day,
    wellness: view.wellness.filter(intersects),
    reminders: view.reminders.filter(intersects),
  };
}
