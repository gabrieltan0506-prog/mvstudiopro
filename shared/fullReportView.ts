// 网站与纸本共用节月日期和分值。浏览器只接收当前已授权的阅读内容。
export const basicScoreBands = [1, 1.5, 2.5, 3.5, 4.5] as const;
export const extendedScoreBands = basicScoreBands;
export const ratingLabels = ["緩行", "留意", "普通", "順利", "把握"] as const;
export const ratingColors = [
  "#85464a",
  "#e7c9ad",
  "#f2efe7",
  "#bcdcd1",
  "#26645c",
] as const;
export function ratingBand(score: number) {
  if (!Number.isInteger(score * 10) || score < 1 || score > 5)
    throw Error("日程分數異常");
  return Math.round(score) - 1;
}
// 趋势柱沿用日格五档，普通档加深以便在白底辨认。
export function ratingTrendColor(score: number) {
  const band = ratingBand(score);
  return band === 2 ? "#919e9e" : ratingColors[band];
}
export function ratingMean(scores: number[]) {
  if (!scores.length) throw Error("日程分數缺漏");
  return (
    Math.round(
      scores.reduce((sum, n) => sum + Math.round(n * 10), 0) / scores.length
    ) / 10
  );
}
export function ratingRange(i: number) {
  return (
    basicScoreBands[i].toFixed(1) +
    "–" +
    ((basicScoreBands[i + 1] ?? 5.1) - 0.1).toFixed(1)
  );
}
export type ReportAxis = "year" | "month" | "day";
export type ReportPoint = { level: -1 | 0 | 1; label: string };
export type ReportPhase = {
  start: string;
  endExclusive: string;
  luck: string;
  active: string;
  early: boolean;
};
// 童限同一段使用月干、月支两字，普通运段只用一个当令字。
export function phaseLabel(
  p: Pick<ReportPhase, "luck" | "active" | "early">,
  separator = ""
) {
  return p.active === p.luck
    ? "月柱代运 " + p.luck
    : p.early
      ? "尚未交运" + (separator || "，") + "提前看" + p.luck + "运的" + p.active
      : p.luck + "运" + separator + "看" + p.active;
}
type PhaseStart = Pick<ReportPhase, "start">;
export function monthlyHandoff(
  changes: readonly PhaseStart[],
  simplified = false
) {
  if (!changes.length) return "";
  const dates = changes.map(
    p => Number(p.start.slice(5, 7)) + " 月 " + Number(p.start.slice(8)) + " 日"
  );
  return (
    dates.join("、") +
    (simplified ? "换段时，重排还没做完的事。" : "換段時，重排還沒做完的事。")
  );
}

// 出书、日历和逐日问答共用。只裁掉已过的换段日期，保留当日及其后的提醒。
export function relevantAction(
  { phases, action }: { phases: readonly PhaseStart[]; action: string },
  date: string
) {
  const simplified = action.includes("换段时");
  if (!simplified && !action.includes("換段時")) return action;
  // 若恰在换段日开书，原来的换段日已成为首个可见运段的起点。
  const phrase = (rows: readonly PhaseStart[]) =>
    monthlyHandoff(rows, simplified);
  const changes = action.includes(phrase(phases)) ? phases : phases.slice(1);
  if (!changes.some(p => p.start < date)) return action;
  return action.replace(
    phrase(changes),
    phrase(changes.filter(p => p.start >= date))
  );
}

type Range = { start: string; endExclusive: string };
export type TimingAdvice = Range & { weight: string; detail: string };
// 年、月的同一提醒只读一次。若轻重不同，仍保留两层的判断。
export function dayTiming(
  date: string,
  annual?: readonly TimingAdvice[],
  monthly?: readonly TimingAdvice[]
) {
  const active = (t: TimingAdvice) => t.start <= date && date < t.endExclusive;
  const year = annual?.find(active);
  const month = monthly?.find(active);
  const same = !!year && !!month && year.detail === month.detail;
  const yearLabel =
    same && year.weight !== month.weight ? "流年" + year.weight : "";
  return { year, month, same, yearLabel };
}

type Period = Range & {
  timing?: TimingAdvice[];
  year: number;
  pillar: string;
  phases: ReportPhase[];
  money: ReportPoint;
  work: ReportPoint;
  remedy: string;
};
// 只含盘面。奇门的子初与提前交时可能使日、时柱不同于八字原柱。
export type BirthGridCell = {
  n: number;
  name: string;
  sky: string;
  ground: string;
  star: string;
  door: string;
  god: string;
  void: boolean;
  horse: boolean;
  pressure: boolean;
};
export type BirthGrid = {
  method: import("./qimenMethod").QimenMethod;
  pillars: string[];
  dun: "阴" | "阳";
  ju: number;
  chief: number;
  gate: number;
  day: number;
  hour: number;
  cells: BirthGridCell[];
};
export type BirthPalaces = {
  // 按 active 逐字对应。童限干支合看，不能把两字挤成一个宫。
  luck: number[];
  yearStem: number;
  yearBranch: number;
};

export type ViewYear = Period & {
  birthReading?: {
    grid?: BirthGrid;
    natal: string;
    rules: string;
    rows: (Range & {
      palaces?: BirthPalaces;
      luck: string;
      active: string;
      early: boolean;
      evidence: string;
      detail: string;
    })[];
  };
  home: ReportPoint;
  capacity: ReportPoint;
  summary: string;
};
export type ViewDay = {
  date: string;
  score: number;
  signals: string[];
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
// 只比较同一份签发记录的两个盘。旧档缺盘时不推算。
export function birthPillarDifferences(
  cards: readonly { pillar: string }[] | undefined,
  pillars: readonly string[] | undefined
) {
  if (cards?.length !== 4 || pillars?.length !== 4) return [];
  return ["年柱", "月柱", "日柱", "时柱"].flatMap((name, i) =>
    cards[i].pillar === pillars[i] ? [] : [{ name, index: i }]
  );
}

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
  youth?: "parent" | "student";
  learningLabel?: "陪伴" | "学习";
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
