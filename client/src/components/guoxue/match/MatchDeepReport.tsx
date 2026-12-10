/**
 * 深度档报告（单一结论版式，站长 2026-12-10 定）：版式与配色沿用「命理细断」报告组件库（BaziReportTheme / ReportPage / SectionHeader）。
 * 结构照服务端组装的 BaziMatchReport（契约 shared/baziMatch.ts，layout = "single"）：
 * 结论（全篇唯一等级词 + 三栏速览）→ 两张盘（附带盘面，不算章节）→ 合适的点 → 互补的点
 * → 要注意的（每条附怎么做）→ 什么时候定下来（已婚为「哪几年要多留心」）→ 联系卡。
 * 章节标题读契约常数；正文、标题、图表标签都不写方法名称；不附民间说法。空块不显示。
 */
import type { CSSProperties } from "react";
import { BAZI_CONTACT_ANCHOR_ID } from "@shared/baziDiagnosis";
import {
  BAZI_MATCH_CHARTS_TITLE_ZH,
  BAZI_MATCH_RELATIONSHIP_LABEL_ZH,
  BAZI_MATCH_REPORT_SECTION_TITLE_ZH,
  type BaziMatchPillarsBrief,
  type BaziMatchReport,
  type BaziMatchReportCaution,
  type BaziMatchReportPoint,
} from "@shared/baziMatch";
import { BaziReportTheme, Callout, Highlight, ReportPage, SectionHeader } from "../report";
import { GUOXUE_PRINT_CSS } from "../GuoxueReport";
import { GuoxueCustomService } from "../GuoxueCustomService";
import { GUOXUE_DISCLAIMER } from "../guoxueForm";
import { MATCH_SIDES, gradeLabelZh, planMatchTimeline, planMatchTiming, splitGradeInText } from "./matchForm";

const has = (s: string | undefined | null): s is string => typeof s === "string" && s.trim().length > 0;
const paragraphs = (s: string) => s.split(/\n+/).map((p) => p.trim()).filter(Boolean);
const keepPoints = <T extends BaziMatchReportPoint>(points: readonly T[] | undefined): T[] => (points ?? []).filter((p) => has(p.headZh) || has(p.textZh));

function GradeMark({ grade, labelZh }: { grade: string; labelZh: string }) {
  return (
    <strong data-match-grade={grade} style={{ color: grade === "top" ? "var(--bz-primary)" : "var(--bz-ink, inherit)" }}>
      <Highlight>{labelZh}</Highlight>
    </strong>
  );
}

/** 结论正文：等级词若已写在正文里，就地标亮；没写就在段首补一句。全篇只出现这一次。 */
function ConclusionBody({ report }: { report: BaziMatchReport }) {
  const labelZh = gradeLabelZh(report.grade);
  const paras = paragraphs(report.conclusion.textZh ?? "");
  const hitIndex = labelZh ? paras.findIndex((p) => p.includes(labelZh)) : -1;
  return (
    <div className="bz-stack" data-match-conclusion>
      {labelZh && hitIndex < 0 && (
        <p className="bz-p">
          两人合在一起看，结论是：<GradeMark grade={report.grade} labelZh={labelZh} />。
        </p>
      )}
      {paras.map((p, i) => {
        const split = i === hitIndex ? splitGradeInText(p, labelZh) : null;
        if (!split || !labelZh) return <p key={i} className="bz-p">{p}</p>;
        return (
          <p key={i} className="bz-p">
            {split.before}
            <GradeMark grade={report.grade} labelZh={labelZh} />
            {split.after}
          </p>
        );
      })}
    </div>
  );
}

/** 结论下的三栏速览：合适的点 / 互补的点 / 要注意的，只列短标题 */
function OverviewColumns({ report }: { report: BaziMatchReport }) {
  const cols: Array<[string, string, string[]]> = [
    ["fits", BAZI_MATCH_REPORT_SECTION_TITLE_ZH.fits, keepPoints(report.fits?.points).map((p) => p.headZh).filter(has)],
    ["complements", BAZI_MATCH_REPORT_SECTION_TITLE_ZH.complements, keepPoints(report.complements?.points).map((p) => p.headZh).filter(has)],
    ["cautions", BAZI_MATCH_REPORT_SECTION_TITLE_ZH.cautions, keepPoints(report.cautions?.points).map((p) => p.headZh).filter(has)],
  ];
  const shown = cols.filter(([, , heads]) => heads.length > 0);
  if (!shown.length) return null;
  return (
    <div className="bz-cards" data-match-overview>
      <div className="bz-cards__row" style={{ "--bz-cols": shown.length } as CSSProperties}>
        {shown.map(([key, title, heads]) => (
          <article key={key} className="bz-card" data-match-overview-col={key}>
            <p className="bz-card__label">{title}</p>
            <ul className="bz-stack" style={{ gap: 4, margin: "8px 0 0", paddingLeft: 0, listStyle: "none" }}>
              {heads.map((h, i) => <li key={i} className="bz-p" style={{ fontSize: 12.5 }}>· {h}</li>)}
            </ul>
          </article>
        ))}
      </div>
    </div>
  );
}

function ChartCard({ pillars, nameZh, side }: { pillars: BaziMatchPillarsBrief; nameZh: string; side: string }) {
  const cols: Array<[string, string]> = [["年柱", pillars.year], ["月柱", pillars.month], ["日柱", pillars.day], ["时柱", pillars.hour]];
  return (
    <article className="bz-card" data-match-chart={side}>
      <p className="bz-card__label">{nameZh} · {pillars.gender === "male" ? "男" : "女"} · 日主{pillars.dayMaster}</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6, textAlign: "center" }}>
        {cols.map(([label, gz]) => (
          <div key={label}>
            <p className="bz-p" style={{ fontSize: 11, color: "var(--bz-muted)" }}>{label}</p>
            <p className="bz-card__title" style={{ margin: 0 }}>{gz}</p>
          </div>
        ))}
      </div>
    </article>
  );
}

/** 合适的点 / 互补的点：每条一张卡（短标题 + 白话） */
function PointCards({ section, points }: { section: "fits" | "complements"; points: BaziMatchReportPoint[] }) {
  const cols = Math.min(3, Math.max(1, points.length));
  return (
    <div className="bz-cards" data-match-points={section}>
      <div className="bz-cards__row" style={{ "--bz-cols": cols } as CSSProperties}>
        {points.map((p, i) => (
          <article key={i} className="bz-card" data-match-point={section}>
            {has(p.headZh) && <p className="bz-card__title" style={{ marginTop: 0 }}>{p.headZh}</p>}
            {has(p.textZh) && paragraphs(p.textZh).map((t, j) => <p key={j} className="bz-p" style={{ fontSize: 12.5 }}>{t}</p>)}
          </article>
        ))}
      </div>
    </div>
  );
}

/** 要注意的：每条 = 短标题 + 为什么 +「怎么做」 */
function CautionList({ points }: { points: BaziMatchReportCaution[] }) {
  return (
    <ol className="bz-stack" data-match-cautions style={{ paddingLeft: 0, listStyle: "none", gap: 14 }}>
      {points.map((p, i) => (
        <li key={i} className="bz-stack" style={{ gap: 6 }} data-match-caution={i + 1}>
          {has(p.headZh) && (
            <p className="bz-p">
              <strong>{i + 1}. {p.headZh}</strong>
            </p>
          )}
          {has(p.textZh) && paragraphs(p.textZh).map((t, j) => <p key={j} className="bz-p">{t}</p>)}
          {has(p.doZh) && (
            <div data-match-caution-do>
              <Callout titleZh="怎么做">
                {paragraphs(p.doZh).map((t, j) => <p key={j} className="bz-p">{t}</p>)}
              </Callout>
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

/** 十年年份条：每人一行，到位（已婚：要留心）的年份打实心点；两人对上的年份整列标亮 */
function TimingStrip({ report, names }: { report: BaziMatchReport; names: Record<"a" | "b", string> }) {
  const plan = planMatchTimeline(report, names);
  const markZh = report.relationship === "married" ? "要留心" : "到位";
  return (
    <div style={{ overflowX: "auto" }} data-match-timeline>
      <table className="bz-table bz-table--dense" style={{ textAlign: "center" }}>
        <thead>
          <tr>
            <th style={{ textAlign: "left" }}>年份</th>
            {plan.years.map((y) => <th key={y} style={{ textAlign: "center" }}>{y}</th>)}
          </tr>
        </thead>
        <tbody>
          {plan.rows.map((row) => (
            <tr key={row.side} data-match-timeline-row={row.side}>
              <th className="bz-table__name" style={{ textAlign: "left", whiteSpace: "nowrap" }}>{row.nameZh}</th>
              {row.marks.map((on, i) => (
                <td key={plan.years[i]} style={plan.both[i] ? { background: "var(--bz-primary-soft)", textAlign: "center" } : { textAlign: "center" }} aria-label={on ? `${plan.years[i]} 年${markZh}` : undefined}>
                  {on ? "●" : ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="bz-p" style={{ fontSize: 11, color: "var(--bz-muted)", marginTop: 6 }}>
        ●＝这一年{markZh}；底色标亮的年份＝{plan.bothLabelZh}。
      </p>
    </div>
  );
}

export function MatchDeepReport({ report }: { report: BaziMatchReport }) {
  const names = report.charts.namesZh;
  const timing = planMatchTiming(report, names);
  const relationZh = BAZI_MATCH_RELATIONSHIP_LABEL_ZH[report.relationship];
  const T = BAZI_MATCH_REPORT_SECTION_TITLE_ZH;
  const fits = keepPoints(report.fits?.points);
  const complements = keepPoints(report.complements?.points);
  const cautions = keepPoints(report.cautions?.points);
  let n = 0;
  const next = () => ++n;
  const hasPointsPage = fits.length > 0 || complements.length > 0;
  const pageOf = { points: 2, cautions: hasPointsPage ? 3 : 2, timing: 2 + (hasPointsPage ? 1 : 0) + (cautions.length > 0 ? 1 : 0) };

  return (
    <>
      <style>{GUOXUE_PRINT_CSS}</style>
      <BaziReportTheme>
        <div data-guoxue-report data-match-deep-report={report.relationship} data-match-layout="single" className="space-y-6">
          <ReportPage pageNo={1} footerZh={`${T.conclusion} · ${BAZI_MATCH_CHARTS_TITLE_ZH}`}>
            <SectionHeader index={next()} titleZh={T.conclusion} noteZh={relationZh} />
            <ConclusionBody report={report} />
            <OverviewColumns report={report} />
            <SectionHeader titleZh={BAZI_MATCH_CHARTS_TITLE_ZH} />
            <div className="bz-cards" data-match-charts>
              <div className="bz-cards__row" style={{ "--bz-cols": 2 } as CSSProperties}>
                {MATCH_SIDES.map((s) => <ChartCard key={s} side={s} pillars={report.charts[s]} nameZh={names[s]} />)}
              </div>
            </div>
          </ReportPage>

          {hasPointsPage && (
            <ReportPage pageNo={pageOf.points} footerZh={[fits.length > 0 ? T.fits : "", complements.length > 0 ? T.complements : ""].filter(Boolean).join(" · ")}>
              {fits.length > 0 && (
                <>
                  <SectionHeader index={next()} titleZh={T.fits} />
                  <PointCards section="fits" points={fits} />
                </>
              )}
              {complements.length > 0 && (
                <>
                  <SectionHeader index={next()} titleZh={T.complements} />
                  <PointCards section="complements" points={complements} />
                </>
              )}
            </ReportPage>
          )}

          {cautions.length > 0 && (
            <ReportPage pageNo={pageOf.cautions} footerZh={T.cautions}>
              <SectionHeader index={next()} titleZh={T.cautions} noteZh="每条附怎么做" />
              <CautionList points={cautions} />
            </ReportPage>
          )}

          <ReportPage pageNo={pageOf.timing} footerZh={timing.titleZh}>
            <SectionHeader index={next()} titleZh={timing.titleZh} noteZh={`${report.startYear}–${report.startYear + 9} 年`} />
            <div className="bz-stack" data-match-timing={timing.mode}>
              {timing.mode === "dating" ? (
                <>
                  <p className="bz-p">
                    <strong>两人都到位的年份：</strong>
                    {timing.syncedZh.length ? <Highlight>{timing.syncedZh.join("；")}</Highlight> : "十年内两人没有同时到位的年份"}
                  </p>
                  <p className="bz-p"><strong>{names.a}到位的年份：</strong>{timing.aYearsZh}</p>
                  <p className="bz-p"><strong>{names.b}到位的年份：</strong>{timing.bYearsZh}</p>
                </>
              ) : (
                <p className="bz-p">
                  <strong>要多留心的年份：</strong>
                  {timing.watchZh.length ? <Highlight>{timing.watchZh.join("；")}</Highlight> : "十年内没有特别要留心的年份"}
                </p>
              )}
              <TimingStrip report={report} names={names} />
              {has(report.timing.textZh) && paragraphs(report.timing.textZh).map((p, i) => <p key={i} className="bz-p">{p}</p>)}
            </div>
            <div style={{ marginTop: "auto", paddingTop: 24, display: "flex", flexDirection: "column", gap: 14 }}>
              <div id={BAZI_CONTACT_ANCHOR_ID}><GuoxueCustomService variant="report" /></div>
              <p className="bz-p" style={{ fontSize: 12, color: "var(--bz-muted)" }}>{GUOXUE_DISCLAIMER}</p>
            </div>
          </ReportPage>
        </div>
      </BaziReportTheme>
    </>
  );
}
