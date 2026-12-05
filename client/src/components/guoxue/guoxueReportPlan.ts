/**
 * 报告分页规划（纯函数，单测覆盖）：决定有哪些页、什么顺序、页码与节号。
 * 顺序：封面 → 先看这个局 → 原局结构 → 承载·旺点·贵点 → 每个勾选项（主页 [+ 时间点页] + 每个逐月年份一页）→ 逐月三栏（每年一页）→ 多线合看 → 做功 → 家里家外 → 站长专属·其他。
 *
 * 勾选项拆页规则：有应期点且内容偏多（逐年条数 + 应期点数 + 2 × 警示数 > GUOXUE_TOPIC_SPLIT_UNITS）时，
 * 主页只放结论、总论、年度强度条、逐年；应期时间线连同警示、窗口卡（无逐月时）、站长专属移到下一页
 * 「某项 · 可能事件应期」。否则全部留在主页（时间线排在逐年之后、警示之前）。
 */
import type {
  BaziChartSummary,
  BaziDiagnosisView,
  BaziMonthGridYear,
  BaziMonthRow,
  BaziReportFrame,
  BaziSpan,
  BaziTopic,
  BaziTopicSection,
} from "@shared/baziDiagnosis";
import { orderBaziSectionTopics } from "@shared/baziDiagnosis";

export interface GuoxueReportData {
  span: BaziSpan;
  topics: BaziTopic[];
  chart?: BaziChartSummary;
  frame?: BaziReportFrame;
  introZh?: string;
  /** 已落定的节 */
  sections: Partial<Record<BaziTopic, BaziTopicSection>>;
  /** 正在写的节（服务端若有逐字增量时才会有） */
  drafts?: Partial<Record<BaziTopic, string>>;
  /** 站长专属 · 其他（字段不存在就没有这一页） */
  adminOnlyOtherZh?: string[];
  /** 是否还在生成（未落定的节显示占位） */
  streaming: boolean;
  /** 婚姻状况（旧单没有 = 未提供）：感情、子女两节按它取舍写法 */
  marital?: BaziDiagnosisView["marital"];
}

/** 主页内容量超过此值且有应期点时拆出时间点页（一页 A4 约容 8 条逐年/时间点/半个警示块的组合） */
export const GUOXUE_TOPIC_SPLIT_UNITS = 8;

export function shouldSplitTopicTiming(section: BaziTopicSection | undefined): boolean {
  const points = section?.timingPoints?.length ?? 0;
  if (!section || points === 0) return false;
  return section.years.length + points + 2 * section.warnings.length > GUOXUE_TOPIC_SPLIT_UNITS;
}

export type GuoxuePagePlan =
  | { kind: "cover"; key: string }
  | { kind: "imagery"; key: string; index: number }
  | { kind: "structure"; key: string; index: number }
  | { kind: "points"; key: string; index: number }
  | {
      kind: "topic";
      key: string;
      index: number;
      topic: BaziTopic;
      section?: BaziTopicSection;
      draft?: string;
      showWindows: boolean;
      /** false = 应期时间线、警示、窗口卡、站长专属移到 topicTiming 页 */
      showTail: boolean;
    }
  | { kind: "topicTiming"; key: string; index: number; topic: BaziTopic; section: BaziTopicSection; showWindows: boolean }
  | { kind: "months"; key: string; index: number; topic: BaziTopic; year: number; months: BaziMonthRow[]; windows?: BaziTopicSection["windows"] }
  | { kind: "monthGrid"; key: string; index: number; year: BaziMonthGridYear }
  | { kind: "cross"; key: string; index: number }
  | { kind: "outlook"; key: string; index: number }
  | { kind: "workings"; key: string; index: number }
  | { kind: "insideOutside"; key: string; index: number }
  | { kind: "adminOther"; key: string; items: string[] };

export function groupMonthRowsByYear(rows: readonly BaziMonthRow[]): { year: number; rows: BaziMonthRow[] }[] {
  const map = new Map<number, BaziMonthRow[]>();
  for (const r of rows) {
    const list = map.get(r.year);
    if (list) list.push(r);
    else map.set(r.year, [r]);
  }
  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, list]) => ({ year, rows: list }));
}

/** 页序；页码 = 下标 + 1（连续），节号 index 从 1 起（逐月页沿用所属勾选项的节号）。 */
export function planGuoxueReport(data: GuoxueReportData): GuoxuePagePlan[] {
  const pages: GuoxuePagePlan[] = [];
  const { frame } = data;
  let index = 0;

  if (frame) pages.push({ kind: "cover", key: "cover" });
  if (frame || data.introZh) pages.push({ kind: "imagery", key: "imagery", index: ++index });
  // 原局结构（函数生成，随盘面一起到）：盘面之后、分项之前
  if (data.chart?.natalStructure) pages.push({ kind: "structure", key: "structure", index: ++index });
  if (frame) pages.push({ kind: "points", key: "points", index: ++index });
  // 承载旺点贵点 → 家里家外 → 做功，三页连着（照站长认可的样稿）
  if (frame?.insideOutside) pages.push({ kind: "insideOutside", key: "inside-outside", index: ++index });
  if (frame?.workings) pages.push({ kind: "workings", key: "workings", index: ++index });

  for (const topic of orderBaziSectionTopics(data.topics)) {
    const section = data.sections[topic];
    const topicIndex = ++index;
    const monthGroups = section?.months?.length ? groupMonthRowsByYear(section.months) : [];
    const hasWindows = !!section?.windows?.length;
    // 有逐月页时窗口卡放在最后一张逐月页；没有逐月就留在勾选项自己的页里
    const windowsOnTopic = hasWindows && monthGroups.length === 0;
    const split = shouldSplitTopicTiming(section);
    pages.push({
      kind: "topic",
      key: `topic-${topic}`,
      index: topicIndex,
      topic,
      section,
      draft: section ? undefined : data.drafts?.[topic],
      showWindows: windowsOnTopic && !split,
      showTail: !split,
    });
    if (split && section) {
      pages.push({ kind: "topicTiming", key: `timing-${topic}`, index: topicIndex, topic, section, showWindows: windowsOnTopic });
    }
    monthGroups.forEach((g, i) => {
      pages.push({
        kind: "months",
        key: `months-${topic}-${g.year}`,
        index: topicIndex,
        topic,
        year: g.year,
        months: g.rows,
        windows: hasWindows && i === monthGroups.length - 1 ? section!.windows : undefined,
      });
    });
  }

  // 往后大势（加购或单身在学自动带）：接在各勾选项之后
  if (frame?.outlook?.halves.length) pages.push({ kind: "outlook", key: "outlook", index: ++index });
  if (frame?.monthGrid?.years.length) {
    const gridIndex = ++index;
    for (const y of frame.monthGrid.years) pages.push({ kind: "monthGrid", key: `grid-${y.year}`, index: gridIndex, year: y });
  }
  if (frame?.cross) pages.push({ kind: "cross", key: "cross", index: ++index });
  if (data.adminOnlyOtherZh && data.adminOnlyOtherZh.length > 0) pages.push({ kind: "adminOther", key: "admin-other", items: data.adminOnlyOtherZh });
  return pages;
}
