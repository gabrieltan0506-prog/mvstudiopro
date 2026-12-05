/**
 * 各节末尾的「下一页」预告（站长 2026-12-05）：由代码按章节顺序生成，不调模型。
 * 每一节的预告取下一节的标题与它的第一句结论，截到 60 字内；下一节没有可取的结论就不出这一条。
 * 键与版式层约定一致（shared/baziDiagnosis 的 BAZI_NEXT_HINT_KEYS）：imagery、structure、points、source-guard、
 * inside-outside、workings、topic-<勾选项>、cross。
 */
import { BAZI_TOPIC_LABEL_ZH, type BaziReportFrame, type BaziTopicSection } from "../../../shared/baziDiagnosis";
import { stripMarks } from "./marks";

export type BaziNextHint = { titleZh: string; textZh: string };
export const BAZI_NEXT_HINT_MAX = 60;

/** 第一句结论：去掉记号，取到第一个句号 / 分号 / 换行为止，超过上限截断加省略号 */
export function firstConclusion(text: string | undefined, max: number = BAZI_NEXT_HINT_MAX): string {
  const plain = stripMarks(String(text ?? "")).replace(/\s+/g, " ").trim();
  if (!plain) return "";
  const m = /^[^。；！？\n]+[。；！？]?/.exec(plain);
  const first = (m ? m[0] : plain).trim();
  const chars = Array.from(first);
  return chars.length <= max ? first : `${chars.slice(0, max - 1).join("")}…`;
}

type Chapter = { key: string; titleZh: string; textZh: string };

/** 报告里实际会出的章节（按版式顺序），连同各自的第一句结论 */
export function chaptersOf(frame: BaziReportFrame, sections: readonly BaziTopicSection[], opts: { hasStructure?: boolean } = {}): Chapter[] {
  const sg = (frame as BaziReportFrame & { sourceGuard?: { leadZh?: string } }).sourceGuard;
  const list: Array<Chapter | null> = [
    frame.imagery ? { key: "imagery", titleZh: "先看这个局", textZh: frame.imagery.keyLineZh || frame.imagery.leadZh } : null,
    opts.hasStructure === false ? null : { key: "structure", titleZh: "原局结构", textZh: "把盘里的合、刑、冲、穿、库一条条列出来，各自对你意味着什么。" },
    frame.strongPoints?.length || frame.noblePoints?.length || frame.pointCards
      ? { key: "points", titleZh: "承载 · 旺点 · 贵点", textZh: frame.pointsSummaryZh || frame.pointCards?.noble.textZh || "这张盘靠什么撑着，哪里有力，哪里值钱。" }
      : null,
    sg ? { key: "source-guard", titleZh: "出处 · 源头 · 护卫", textZh: sg.leadZh || "自身、财、官、印各有没有源头和护卫，缺的就写缺。" } : null,
    frame.insideOutside ? { key: "inside-outside", titleZh: "家里 · 家外", textZh: frame.insideOutside.leadZh || frame.insideOutside.summaryZh } : null,
    frame.workings ? { key: "workings", titleZh: "做功", textZh: frame.workings.summaryZh } : null,
    ...sections.map((s): Chapter => ({ key: `topic-${s.topic}`, titleZh: BAZI_TOPIC_LABEL_ZH[s.topic], textZh: s.verdictZh || s.overviewZh })),
    frame.cross ? { key: "cross", titleZh: "多线合看", textZh: frame.cross.closingZh } : null,
  ];
  return list.filter((c): c is Chapter => !!c);
}

/** 每一节 → 下一节的标题与第一句结论；最后一节没有预告 */
export function buildNextHints(frame: BaziReportFrame, sections: readonly BaziTopicSection[], opts: { hasStructure?: boolean } = {}): Record<string, BaziNextHint> {
  const chapters = chaptersOf(frame, sections, opts);
  const out: Record<string, BaziNextHint> = {};
  for (let i = 0; i + 1 < chapters.length; i++) {
    const next = chapters[i + 1]!;
    const textZh = firstConclusion(next.textZh);
    if (textZh) out[chapters[i]!.key] = { titleZh: next.titleZh, textZh };
  }
  return out;
}

/** 回填进 frame（没有可出的预告就原样返回） */
export function withNextHints<F extends BaziReportFrame>(frame: F, sections: readonly BaziTopicSection[], opts: { hasStructure?: boolean } = {}): F {
  const nextHints = buildNextHints(frame, sections, opts);
  return Object.keys(nextHints).length ? Object.assign({}, frame, { nextHints }) : frame;
}
