/**
 * 报告分页规划（纯函数，单测覆盖）：决定有哪些页、什么顺序、页码与节号。
 * 顺序：封面 → 先看这个局 → 喜用·旺点·贵点 → 每个勾选项（主页 + 每个逐月年份一页）→ 多线合看 → 做功 → 家里家外 → 站长专属·其他。
 */
import type {
  BaziChartSummary,
  BaziMonthRow,
  BaziReportFrame,
  BaziSpan,
  BaziTopic,
  BaziTopicSection,
} from "@shared/baziDiagnosis";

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
}

export type GuoxuePagePlan =
  | { kind: "cover"; key: string }
  | { kind: "imagery"; key: string; index: number }
  | { kind: "points"; key: string; index: number }
  | { kind: "topic"; key: string; index: number; topic: BaziTopic; section?: BaziTopicSection; draft?: string; showWindows: boolean }
  | { kind: "months"; key: string; index: number; topic: BaziTopic; year: number; months: BaziMonthRow[]; windows?: BaziTopicSection["windows"] }
  | { kind: "cross"; key: string; index: number }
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
  if (frame) pages.push({ kind: "points", key: "points", index: ++index });

  for (const topic of data.topics) {
    const section = data.sections[topic];
    const topicIndex = ++index;
    const monthGroups = section?.months?.length ? groupMonthRowsByYear(section.months) : [];
    const hasWindows = !!section?.windows?.length;
    pages.push({
      kind: "topic",
      key: `topic-${topic}`,
      index: topicIndex,
      topic,
      section,
      draft: section ? undefined : data.drafts?.[topic],
      // 有逐月页时窗口卡放在最后一张逐月页；没有逐月就留在主页
      showWindows: hasWindows && monthGroups.length === 0,
    });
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

  if (frame?.cross) pages.push({ kind: "cross", key: "cross", index: ++index });
  if (frame?.workings) pages.push({ kind: "workings", key: "workings", index: ++index });
  if (frame?.insideOutside) pages.push({ kind: "insideOutside", key: "inside-outside", index: ++index });
  if (data.adminOnlyOtherZh && data.adminOnlyOtherZh.length > 0) pages.push({ kind: "adminOther", key: "admin-other", items: data.adminOnlyOtherZh });
  return pages;
}
