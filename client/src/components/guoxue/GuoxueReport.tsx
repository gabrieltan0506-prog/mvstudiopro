/**
 * 结果视图：把 BaziDiagnosisView（或流式中途的拼装结果）排成一份「命理细断」报告。
 * 版式组件来自 ./report，分页规划在 ./guoxueReportPlan；本文件只管把每一页的内容放进去。
 * 打印 / 导出时只留报告本体（见 GUOXUE_PRINT_CSS）。
 */
import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import {
  BAZI_CONTACT_ANCHOR_ID,
  BAZI_FUTURE_CHILDREN_TITLE_ZH,
  BAZI_OUTLOOK_TITLE_ZH,
  BAZI_SPAN_LABEL_ZH,
  BAZI_TOPIC_LABEL_ZH,
  type BaziChartSummary,
  type BaziOutlookBlock,
  type BaziTopicSection,
} from "@shared/baziDiagnosis";
import {
  AdminOnlyBlock,
  BaziReportTheme,
  CrossMatrix,
  Highlight,
  ImageryCards,
  MonthStrip,
  MonthGridTable,
  MonthTable,
  NatalStructureTable,
  ReportCover,
  ReportPage,
  SectionHeader,
  TimingPoints,
  WarningBlock,
  WindowCards,
  InsideOutsideBody,
  MarkedText,
  NextHint,
  DistinctiveNote,
  BaziAdminViewContext,
  PointsBody,
  WorkingsBody,
  YearScoreBars,
  stripBaziMarks,
  yearZh,
} from "./report";
import { GUOXUE_DISCLAIMER, formatYearsZh } from "./guoxueForm";
import { GuoxueCustomService } from "./GuoxueCustomService";
import { planGuoxueReport, type GuoxuePagePlan, type GuoxueReportData } from "./guoxueReportPlan";

export type { GuoxueReportData } from "./guoxueReportPlan";

/** 打印 / 导出：隐藏站点外框与深色底，只留报告页 */
export const GUOXUE_PRINT_CSS = `@media print {
  html, body { background: #fff !important; }
  body * { visibility: hidden !important; }
  [data-guoxue-report], [data-guoxue-report] * { visibility: visible !important; }
  [data-guoxue-report] { position: absolute !important; left: 0; top: 0; width: 210mm; margin: 0 !important; }
  [data-guoxue-print-hide] { display: none !important; }
}`;

/** 盘面（frame 未到时先画这个；站点深色风格，不进打印） */
export function GuoxueChartPanel({ chart }: { chart: BaziChartSummary }) {
  const pillars: Array<[string, string]> = [
    ["年柱", chart.pillars.year],
    ["月柱", chart.pillars.month],
    ["日柱", chart.pillars.day],
    ["时柱", chart.pillars.hour],
  ];
  return (
    <section data-guoxue-chart data-guoxue-print-hide className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 sm:p-6">
      <div className="grid grid-cols-4 gap-2 sm:gap-3">
        {pillars.map(([label, gz]) => (
          <div key={label} className={`flex min-w-0 flex-col items-center rounded-xl border px-1 py-3 ${label === "日柱" ? "border-amber-300/50 bg-amber-400/10" : "border-white/10"}`}>
            <span className="text-[11px] text-white/50">{label}</span>
            <span className="mt-1 flex flex-col items-center text-2xl font-bold leading-tight text-white sm:text-3xl">
              {Array.from(gz).map((ch, i) => <span key={i}>{ch}</span>)}
            </span>
          </div>
        ))}
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-1.5 text-sm text-white/75 sm:grid-cols-2">
        <div className="flex gap-2"><dt className="shrink-0 text-white/45">日主</dt><dd>{chart.dayMaster}</dd></div>
        {chart.years.length > 0 && <div className="flex gap-2"><dt className="shrink-0 text-white/45">覆盖年份</dt><dd>{formatYearsZh(chart.years)}</dd></div>}
        {chart.luckGanzhi.length > 0 && <div className="flex gap-2"><dt className="shrink-0 text-white/45">所行大运</dt><dd className="break-words">{chart.luckGanzhi.join("、")}</dd></div>}
      </dl>
      {chart.conventionsZh.length > 0 && <p className="mt-3 text-xs leading-relaxed text-white/55">排盘约定：{chart.conventionsZh.join("；")}</p>}
    </section>
  );
}

function Pending({ labelZh }: { labelZh: string }) {
  return (
    <p className="bz-p" style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--bz-muted)" }}>
      <Loader2 className="h-4 w-4 animate-spin" />
      {labelZh}
    </p>
  );
}

/** 勾选项的后半：应期时间线 → 窗口卡（无逐月时）→ 警示 → 站长专属 */
function TopicTail({ section, showWindows }: { section: BaziTopicSection; showWindows: boolean }) {
  return (
    <>
      {section.timingPoints && section.timingPoints.length > 0 && <TimingPoints points={section.timingPoints} />}
      {showWindows && section.windows && section.windows.length > 0 && <WindowCards windows={section.windows} />}
      {section.warnings.map((w, i) => <WarningBlock key={`${w.areaZh}-${i}`} warning={w} />)}
      {section.adminOnlyZh && section.adminOnlyZh.length > 0 && <AdminOnlyBlock items={section.adminOnlyZh} />}
    </>
  );
}

function TopicMain({ section, showWindows, showTail }: { section: BaziTopicSection; showWindows: boolean; showTail: boolean }) {
  return (
    <div className="bz-stack">
      {section.verdictZh && (
        <p className="bz-p" data-guoxue-verdict>
          先说结论：<Highlight><MarkedText text={section.verdictZh} /></Highlight>
        </p>
      )}
      <p className="bz-p" style={{ whiteSpace: "pre-line" }}><MarkedText text={section.overviewZh} /></p>
      {section.singleGuide && section.singleGuide.length > 0 && (
        <div className="bz-stack" style={{ gap: 6 }} data-guoxue-single-guide>
          {section.singleGuide.map((g) => (
            <div key={g.titleZh}>
              <p className="bz-caption"><span>{g.titleZh}</span></p>
              <p className="bz-p"><MarkedText text={g.textZh} /></p>
            </div>
          ))}
        </div>
      )}
      {section.yearScores && section.yearScores.length > 0 && <YearScoreBars scores={section.yearScores} />}
      {section.years.length > 0 && (
        <div className="bz-stack" style={{ gap: 6 }}>
          {section.years.map((y) => (
            <p key={y.year} className="bz-p">
              <strong>{yearZh(y.year)} · {y.ganzhi}</strong>
              {"　"}
              <MarkedText text={y.textZh} />
            </p>
          ))}
        </div>
      )}
      {showTail && <TopicTail section={section} showWindows={showWindows} />}
    </div>
  );
}

/** 往后大势：每一段（一步大运的前 / 后五年）一张表，四行：感情、前途、钱、子女（单身、离异写「将来的孩子」） */
function OutlookBody({ outlook, futureChildren }: { outlook: BaziOutlookBlock; futureChildren: boolean }) {
  const rowsOf = (h: BaziOutlookBlock["halves"][number]): Array<[string, string]> => [
    ["感情", h.relationshipZh],
    ["前途", h.careerZh],
    ["钱", h.wealthZh],
    [futureChildren ? BAZI_FUTURE_CHILDREN_TITLE_ZH : "子女", h.childrenZh],
  ];
  return (
    <div className="bz-stack" data-guoxue-outlook>
      <p className="bz-p">{outlook.leadZh}</p>
      {outlook.halves.map((h) => (
        <div key={h.key}>
          <p className="bz-caption">
            <span>{h.luckGanzhi}运 · {h.labelZh}</span>
            <span className="bz-caption__note">{h.yearsZh}</span>
          </p>
          <div className="bz-scroll">
            <table className="bz-table">
              <colgroup>
                <col style={{ width: "16%" }} />
                <col />
              </colgroup>
              <tbody>
                {rowsOf(h).map(([k, v]) => (
                  <tr key={k}>
                    <th scope="row">{k}</th>
                    <td><MarkedText text={v} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      <p className="bz-p" style={{ fontSize: 12, color: "var(--bz-muted)" }}>{outlook.noteZh}</p>
    </div>
  );
}

function pageContent(page: GuoxuePagePlan, data: GuoxueReportData, yearsNote: string): { footerZh: string; body: ReactNode } {
  const { frame, chart } = data;
  switch (page.kind) {
    case "cover":
      return { footerZh: stripBaziMarks(frame!.cover.titleZh), body: <ReportCover cover={frame!.cover} chart={chart} /> };
    case "imagery":
      return {
        footerZh: "先看这个局",
        body: (
          <>
            <SectionHeader index={page.index} titleZh="先看这个局" />
            <div className="bz-stack">
              {data.introZh && <p className="bz-p" style={{ whiteSpace: "pre-line" }}><MarkedText text={data.introZh} /></p>}
              {frame && (
                <>
                  <p className="bz-p"><MarkedText text={frame.imagery.leadZh} /></p>
                  <ImageryCards cards={frame.imagery.cards} />
                  <p className="bz-p"><Highlight><MarkedText text={frame.imagery.keyLineZh} /></Highlight></p>
                  <DistinctiveNote />
                  <NextHint frame={frame} sectionKey="imagery" warnSource={frame.imagery} />
                </>
              )}
            </div>
          </>
        ),
      };
    case "structure":
      return {
        footerZh: "原局结构",
        body: (
          <>
            <SectionHeader index={page.index} titleZh="原局结构" noteZh="合 · 冲 · 刑 · 穿 · 破 · 暗合 · 自合 · 禄刃 · 墓库 · 空亡" />
            <div className="bz-stack">
              {chart && (
                <p className="bz-p">
                  {chart.pillars.year}　{chart.pillars.month}　{chart.pillars.day}　{chart.pillars.hour}　· 日主{chart.dayMaster}。日柱、时柱为家里，年柱、月柱为家外。
                </p>
              )}
              <NatalStructureTable structure={chart!.natalStructure!} />
              <NextHint frame={frame} sectionKey="structure" />
            </div>
          </>
        ),
      };
    case "monthGrid":
      return {
        footerZh: `${yearZh(page.year.year)} · 逐月三栏`,
        body: (
          <>
            <SectionHeader index={page.index} titleZh={`${yearZh(page.year.year)} · 逐月三栏`} noteZh={`${page.year.ganzhi}年 · 财 / 情 / 事业`} />
            <MonthGridTable year={page.year} columns={frame!.monthGrid!.columns} />
          </>
        ),
      };
    case "points":
      return {
        footerZh: "承载 · 旺点 · 贵点",
        body: (
          <>
            <SectionHeader index={page.index} titleZh="承载 · 旺点 · 贵点" distinctiveKey="points" />
            <PointsBody frame={frame!} chart={data.chart} />
          </>
        ),
      };
    case "topic": {
      const label = page.section?.futureChildren ? `${BAZI_TOPIC_LABEL_ZH[page.topic]} · ${BAZI_FUTURE_CHILDREN_TITLE_ZH}` : BAZI_TOPIC_LABEL_ZH[page.topic];
      return {
        footerZh: label,
        body: (
          <>
            <SectionHeader index={page.index} titleZh={page.topic === "health" ? <>{label}<small className="bz-sh__hint">（以正规医疗诊断为依据）</small></> : label} noteZh={page.section?.futureChildren ? "只讲底子，成家后续期再详析" : yearsNote} />
            <div data-guoxue-section={page.topic} data-state={page.section ? "done" : page.draft ? "writing" : "pending"}>
              {page.section ? (
                <>
                  <TopicMain section={page.section} showWindows={page.showWindows} showTail={page.showTail} />
                  <NextHint frame={frame} sectionKey={`topic-${page.topic}`} warnSource={page.section} />
                </>
              ) : page.draft ? (
                <p className="bz-p" style={{ whiteSpace: "pre-wrap" }}><MarkedText text={page.draft} /></p>
              ) : data.streaming ? (
                <Pending labelZh={`「${label}」正在推演，写完整节一起出来`} />
              ) : (
                <p className="bz-p" style={{ color: "var(--bz-muted)" }}>这一部分没有生成。</p>
              )}
            </div>
          </>
        ),
      };
    }
    case "topicTiming": {
      const label = BAZI_TOPIC_LABEL_ZH[page.topic];
      return {
        footerZh: `${label} · 可能事件应期`,
        body: (
          <>
            <SectionHeader index={page.index} titleZh={page.topic === "health" ? <>{label}<small className="bz-sh__hint">（以正规医疗诊断为依据）</small> · 可能事件应期</> : `${label} · 可能事件应期`} noteZh={yearsNote} />
            <div className="bz-stack" data-guoxue-timing={page.topic}>
              <TopicTail section={page.section} showWindows={page.showWindows} />
            </div>
          </>
        ),
      };
    }
    case "months": {
      const label = BAZI_TOPIC_LABEL_ZH[page.topic];
      return {
        footerZh: `${label} · ${yearZh(page.year)} · 逐月`,
        body: (
          <>
            <SectionHeader index={page.index} titleZh={`${yearZh(page.year)} · 逐月`} noteZh={label} />
            <div className="bz-stack" data-guoxue-months={`${page.topic}-${page.year}`}>
              <MonthStrip months={page.months} />
              <MonthTable months={page.months} />
              {page.windows && page.windows.length > 0 && <WindowCards windows={page.windows} />}
            </div>
          </>
        ),
      };
    }
    case "cross":
      return {
        footerZh: "多线合看",
        body: (
          <>
            <SectionHeader index={page.index} titleZh="多线合看" noteZh={yearsNote} />
            <CrossMatrix cross={frame!.cross!} />
            <NextHint frame={frame} sectionKey="cross" warnSource={frame!.cross} />
          </>
        ),
      };
    case "outlook":
      return {
        footerZh: BAZI_OUTLOOK_TITLE_ZH,
        body: (
          <>
            <SectionHeader index={page.index} titleZh={BAZI_OUTLOOK_TITLE_ZH} noteZh="感情 · 前途 · 钱 · 子女" />
            <OutlookBody outlook={frame!.outlook!} futureChildren={data.marital?.status === "single" || data.marital?.status === "divorced"} />
          </>
        ),
      };
    case "workings":
      return {
        footerZh: "做功：钱和名分怎么来，毛病在哪",
        body: (
          <>
            <SectionHeader index={page.index} titleZh="做功：钱和名分怎么来，毛病在哪" distinctiveKey="workings" />
            <WorkingsBody frame={frame!} chart={data.chart} />
          </>
        ),
      };
    case "insideOutside":
      return {
        footerZh: "家里 · 家外",
        body: (
          <>
            <SectionHeader index={page.index} titleZh="家里 · 家外" distinctiveKey="inside-outside" />
            <InsideOutsideBody frame={frame!} chart={data.chart} />
          </>
        ),
      };
    case "adminOther":
      return {
        footerZh: "站长专属 · 其他",
        body: (
          <>
            <SectionHeader titleZh="站长专属 · 其他" />
            <AdminOnlyBlock items={page.items} />
          </>
        ),
      };
  }
}

export function GuoxueReport({ data }: { data: GuoxueReportData }) {
  const yearsNote = data.chart ? formatYearsZh(data.chart.years) : "";
  const plan = planGuoxueReport(data);
  // 站长本人的视图（带站长专属内容）：不出化解指引
  const isAdminView = plan.some((p) => p.kind === "adminOther") || Object.values(data.sections ?? {}).some((s) => (s?.adminOnlyZh?.length ?? 0) > 0);

  return (
    <>
      <style>{GUOXUE_PRINT_CSS}</style>
      {!data.frame && data.chart && <GuoxueChartPanel chart={data.chart} />}
      {plan.length > 0 && (
        <BaziReportTheme palette={data.frame?.palette}>
          <BaziAdminViewContext.Provider value={isAdminView}>
          <div data-guoxue-report className="space-y-6">
            {plan.map((page, i) => {
              const { footerZh, body } = pageContent(page, data, yearsNote);
              const last = i === plan.length - 1;
              return (
                <ReportPage key={page.key} pageNo={i + 1} footerZh={footerZh}>
                  {body}
                  {last && (
                    <div style={{ marginTop: "auto", paddingTop: 24, display: "flex", flexDirection: "column", gap: 14 }}>
                      <div id={BAZI_CONTACT_ANCHOR_ID}><GuoxueCustomService variant="report" /></div>
                      <p data-guoxue-report-disclaimer className="bz-p" style={{ fontSize: 12, color: "var(--bz-muted)" }}>
                        {GUOXUE_DISCLAIMER}
                      </p>
                    </div>
                  )}
                </ReportPage>
              );
            })}
          </div>
          </BaziAdminViewContext.Provider>
        </BaziReportTheme>
      )}
      <footer data-guoxue-report-footer data-guoxue-print-hide className="space-y-1 px-1 text-xs leading-relaxed text-white/55 print:hidden">
        {data.chart && data.chart.conventionsZh.length > 0 && <p>排盘约定：{data.chart.conventionsZh.join("；")}</p>}
        <p>
          本次范围：{BAZI_SPAN_LABEL_ZH[data.span]}
          {yearsNote ? `（${yearsNote}）` : ""} · {data.topics.map((t) => BAZI_TOPIC_LABEL_ZH[t]).join("、")}
        </p>
      </footer>
    </>
  );
}
