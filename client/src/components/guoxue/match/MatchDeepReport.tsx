/**
 * 深度档报告：版式与配色沿用「命理细断」报告组件库（BaziReportTheme / ReportPage / SectionHeader）。
 * 结构照服务端组装的 BaziMatchReport（契约 shared/baziMatch.ts），章节标题、称呼、等级词都取报告里的：
 * 两张盘 → 气场合不合（三条；等级只会是「上等婚」或「需要努力经营」，硬配不评等级时不显示）→ 三观与个性
 * → 婚期是否同步 / 要留心的年份（按关系切换）→ 要磨合的地方与怎么调 → 民间说法（仅供参考，不计入结论）→ 联系卡。
 * 空栏（资料没讲或写不出）不显示。
 */
import type { CSSProperties } from "react";
import { BAZI_CONTACT_ANCHOR_ID } from "@shared/baziDiagnosis";
import { BAZI_FOLK_METHOD_LABEL_ZH, BAZI_MATCH_RELATIONSHIP_LABEL_ZH, type BaziMatchPillarsBrief, type BaziMatchReport } from "@shared/baziMatch";
import { BaziReportTheme, Callout, Highlight, ReportPage, SectionHeader } from "../report";
import { GUOXUE_PRINT_CSS } from "../GuoxueReport";
import { GuoxueCustomService } from "../GuoxueCustomService";
import { GUOXUE_DISCLAIMER } from "../guoxueForm";
import { MATCH_SIDES, gradeKeyOfLabel, orderFolkItems, planMatchTiming } from "./matchForm";

function GradeTag({ labelZh }: { labelZh: string | null }) {
  const grade = gradeKeyOfLabel(labelZh);
  if (!grade || !labelZh) return null;
  return (
    <span data-match-grade={grade} className="bz-chip" style={{ fontSize: 12, fontWeight: 600, color: grade === "top" ? "var(--bz-primary)" : "var(--bz-ink, inherit)" }}>
      {labelZh}
    </span>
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

const has = (s: string | undefined | null): s is string => typeof s === "string" && s.trim().length > 0;
const paragraphs = (s: string) => s.split(/\n+/).map((p) => p.trim()).filter(Boolean);

export function MatchDeepReport({ report }: { report: BaziMatchReport }) {
  const names = report.charts.namesZh;
  const timing = planMatchTiming(report, names);
  const folk = orderFolkItems(report.folk.items);
  const relationZh = BAZI_MATCH_RELATIONSHIP_LABEL_ZH[report.relationship];
  const tg = report.tenGods;
  const personaRows: Array<[string, string]> = [
    ["性格", tg.personalityZh],
    ["花钱", tg.spendingZh],
    ["表达方式", tg.expressionZh],
  ].filter((row): row is [string, string] => has(row[1]));

  return (
    <>
      <style>{GUOXUE_PRINT_CSS}</style>
      <BaziReportTheme>
        <div data-guoxue-report data-match-deep-report={report.relationship} className="space-y-6">
          <ReportPage pageNo={1} footerZh={`${report.charts.titleZh} · ${report.aura.titleZh}`}>
            <SectionHeader index={1} titleZh={report.charts.titleZh} noteZh={relationZh} />
            <div className="bz-cards">
              <div className="bz-cards__row" style={{ "--bz-cols": 2 } as CSSProperties}>
                {MATCH_SIDES.map((s) => <ChartCard key={s} side={s} pillars={report.charts[s]} nameZh={names[s]} />)}
              </div>
            </div>
            <SectionHeader index={2} titleZh={report.aura.titleZh} />
            <div className="bz-stack" data-match-aura>
              {report.aura.items.map((item) => (
                <div key={item.rule} className="bz-stack" style={{ gap: 4 }} data-match-aura-rule={item.rule}>
                  <p className="bz-p" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                    <strong>{item.titleZh}</strong>
                    <GradeTag labelZh={item.gradeZh} />
                  </p>
                  {paragraphs(item.textZh).map((p, i) => <p key={i} className="bz-p">{p}</p>)}
                </div>
              ))}
            </div>
          </ReportPage>

          <ReportPage pageNo={2} footerZh={tg.titleZh}>
            <SectionHeader index={3} titleZh={tg.titleZh} />
            {personaRows.length > 0 && (
              <div className="bz-stack" data-match-persona>
                {personaRows.map(([label, text]) => (
                  <div key={label} className="bz-stack" style={{ gap: 2 }} data-match-persona-row={label}>
                    <p className="bz-p"><strong>{label}</strong></p>
                    {paragraphs(text).map((p, i) => <p key={i} className="bz-p">{p}</p>)}
                  </div>
                ))}
              </div>
            )}
            {has(tg.complementZh) && (
              <Callout titleZh="互补的点">
                {paragraphs(tg.complementZh).map((p, i) => <p key={i} className="bz-p">{p}</p>)}
              </Callout>
            )}
            {has(tg.frictionZh) && (
              <Callout titleZh="会起摩擦的点">
                {paragraphs(tg.frictionZh).map((p, i) => <p key={i} className="bz-p">{p}</p>)}
              </Callout>
            )}
          </ReportPage>

          <ReportPage pageNo={3} footerZh={`${report.timing.titleZh} · ${report.adjust.titleZh}`}>
            <SectionHeader index={4} titleZh={report.timing.titleZh} noteZh={`${report.startYear}–${report.startYear + 9} 年`} />
            <div className="bz-stack" data-match-timing={timing.mode}>
              {timing.mode === "dating" ? (
                <>
                  <p className="bz-p">
                    <strong>同步的年份：</strong>
                    {timing.syncedZh.length ? <Highlight>{timing.syncedZh.join("；")}</Highlight> : "十年内两边没有对上的年份"}
                  </p>
                  <p className="bz-p"><strong>{names.a}到位的年份：</strong>{timing.aYearsZh}</p>
                  <p className="bz-p"><strong>{names.b}到位的年份：</strong>{timing.bYearsZh}</p>
                </>
              ) : (
                <p className="bz-p">
                  <strong>要留心的年份：</strong>
                  {timing.watchZh.length ? <Highlight>{timing.watchZh.join("；")}</Highlight> : "十年内没有特别要留心的年份"}
                </p>
              )}
              {paragraphs(report.timing.textZh).map((p, i) => <p key={i} className="bz-p">{p}</p>)}
            </div>
            <SectionHeader index={5} titleZh={report.adjust.titleZh} />
            <ol className="bz-stack" data-match-adjust style={{ paddingLeft: 20, listStyle: "decimal" }}>
              {report.adjust.itemsZh.filter(has).map((a, i) => (
                <li key={i} className="bz-p">{a}</li>
              ))}
            </ol>
          </ReportPage>

          <ReportPage pageNo={4} footerZh={report.folk.titleZh}>
            <SectionHeader titleZh={report.folk.titleZh} noteZh={report.folk.noteZh} />
            <div className="bz-stack" data-match-folk-appendix>
              <p className="bz-p" style={{ fontSize: 12, color: "var(--bz-muted)" }}>{report.folk.noteZh}</p>
              {folk.map((f) => (
                <p key={f.method} className="bz-p" style={{ fontSize: 13 }}>
                  <strong>{BAZI_FOLK_METHOD_LABEL_ZH[f.method]} · {f.verdict}</strong>　{f.reasonZh}
                </p>
              ))}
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
