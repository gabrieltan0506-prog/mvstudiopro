/**
 * 深度档报告：版式与配色沿用「命理细断」报告组件库（BaziReportTheme / ReportPage / SectionHeader）。
 * 顺序：两张盘 → 气场合不合（三条，等级只会是「上等婚」或「需要努力经营」）→ 十神看三观与个性
 * → 婚期是否同步 / 要留心的年份（按关系切换）→ 要磨合的地方与怎么调 → 民间四法（仅供参考，不计入结论）→ 联系卡。
 */
import type { CSSProperties } from "react";
import { BAZI_CONTACT_ANCHOR_ID } from "@shared/baziDiagnosis";
import { BAZI_FOLK_METHOD_LABEL_ZH, BAZI_MATCH_RELATIONSHIP_LABEL_ZH, BAZI_MATCH_TEXT_ZH, type BaziMatchChartFacts, type BaziMatchSide } from "@shared/baziMatch";
import { BaziReportTheme, Callout, Highlight, ReportPage, SectionHeader } from "../report";
import { GUOXUE_PRINT_CSS } from "../GuoxueReport";
import { GuoxueCustomService } from "../GuoxueCustomService";
import { GUOXUE_DISCLAIMER } from "../guoxueForm";
import type { BaziDeepMatchReport } from "./matchApi";
import { MATCH_AURA_ORDER, MATCH_AURA_TITLE_ZH, MATCH_SIDES, gradeLabelZh, matchNames, orderFolkItems, planMatchTiming } from "./matchForm";

function GradeTag({ grade }: { grade: unknown }) {
  const label = gradeLabelZh(grade);
  if (!label) return null;
  return (
    <span data-match-grade={grade as string} className="bz-chip" style={{ fontSize: 12, fontWeight: 600, color: grade === "top" ? "var(--bz-primary)" : "var(--bz-ink, inherit)" }}>
      {label}
    </span>
  );
}

function ChartCard({ chart, nameZh }: { chart: BaziMatchChartFacts; nameZh: string }) {
  const p = chart.pillars;
  const cols: Array<[string, string]> = [["年柱", p.year], ["月柱", p.month], ["日柱", p.day], ["时柱", p.hour]];
  return (
    <article className="bz-card" data-match-chart={chart.side}>
      <p className="bz-card__label">{nameZh} · {p.gender === "male" ? "男" : "女"} · 日主{p.dayMaster}</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6, textAlign: "center" }}>
        {cols.map(([label, gz]) => (
          <div key={label}>
            <p className="bz-p" style={{ fontSize: 11, color: "var(--bz-muted)" }}>{label}</p>
            <p className="bz-card__title" style={{ margin: 0 }}>{gz}</p>
          </div>
        ))}
      </div>
      <p className="bz-card__text">夫妻宫 {chart.structure.spousePalace.branch}（{chart.structure.spousePalace.tenGod}）</p>
    </article>
  );
}

export function MatchDeepReport({ report }: { report: BaziDeepMatchReport }) {
  const { facts, text } = report;
  const names = matchNames({ a: facts.charts.a.pillars, b: facts.charts.b.pillars });
  const timing = planMatchTiming(facts, names);
  const folk = orderFolkItems(facts.folk.items);
  const relationZh = BAZI_MATCH_RELATIONSHIP_LABEL_ZH[facts.relationship];
  const persona = (s: BaziMatchSide) => text.persona?.[s] ?? {};

  return (
    <>
      <style>{GUOXUE_PRINT_CSS}</style>
      <BaziReportTheme>
        <div data-guoxue-report data-match-deep-report={facts.relationship} className="space-y-6">
          <ReportPage pageNo={1} footerZh="两张盘 · 气场合不合">
            <SectionHeader index={1} titleZh="两张盘" noteZh={relationZh} />
            <div className="bz-cards">
              <div className="bz-cards__row" style={{ "--bz-cols": 2 } as CSSProperties}>
                {MATCH_SIDES.map((s) => <ChartCard key={s} chart={facts.charts[s]} nameZh={names[s]} />)}
              </div>
            </div>
            <SectionHeader index={2} titleZh="气场合不合" />
            <div className="bz-stack" data-match-aura>
              {MATCH_AURA_ORDER.map((rule) => {
                const item = facts.aura.find((a) => a.rule === rule);
                if (!item) return null;
                return (
                  <div key={rule} className="bz-stack" style={{ gap: 4 }} data-match-aura-rule={rule}>
                    <p className="bz-p" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                      <strong>{MATCH_AURA_TITLE_ZH[rule]}</strong>
                      <GradeTag grade={item.grade} />
                    </p>
                    {text.aura?.[rule] && <p className="bz-p">{text.aura[rule]}</p>}
                  </div>
                );
              })}
            </div>
          </ReportPage>

          <ReportPage pageNo={2} footerZh="十神看三观与个性">
            <SectionHeader index={3} titleZh="十神看三观与个性" />
            <div className="bz-scroll">
              <table className="bz-table" data-match-persona>
                <thead>
                  <tr>
                    <th scope="col" />
                    <th scope="col">性格</th>
                    <th scope="col">花钱</th>
                    <th scope="col">表达方式</th>
                  </tr>
                </thead>
                <tbody>
                  {MATCH_SIDES.map((s) => (
                    <tr key={s}>
                      <th scope="row" className="bz-table__name">
                        {names[s]}
                        <span className="bz-table__sub" style={{ display: "block", fontWeight: 400 }}>{facts.charts[s].tenGods.list.join("、")}</span>
                      </th>
                      <td>{persona(s).personalityZh ?? "—"}</td>
                      <td>{persona(s).spendingZh ?? "—"}</td>
                      <td>{persona(s).expressionZh ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {text.complementZh?.length > 0 && (
              <Callout titleZh="互补的点">
                {text.complementZh.map((t, i) => <p key={i} className="bz-p">{t}</p>)}
              </Callout>
            )}
            {text.clashZh?.length > 0 && (
              <Callout titleZh="会起摩擦的点">
                {text.clashZh.map((t, i) => <p key={i} className="bz-p">{t}</p>)}
              </Callout>
            )}
          </ReportPage>

          <ReportPage pageNo={3} footerZh={`${timing.titleZh} · 磨合`}>
            <SectionHeader index={4} titleZh={timing.titleZh} noteZh={`${facts.startYear}–${facts.startYear + 9} 年`} />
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
              {text.timingZh && <p className="bz-p">{text.timingZh}</p>}
            </div>
            <SectionHeader index={5} titleZh="要磨合的地方与怎么调" />
            <div className="bz-stack" data-match-adjust>
              {(text.adjust ?? []).map((a, i) => (
                <div key={i} className="bz-stack" style={{ gap: 2 }}>
                  <p className="bz-p"><strong>{a.pointZh}</strong></p>
                  <p className="bz-p">{a.howZh}</p>
                </div>
              ))}
            </div>
          </ReportPage>

          <ReportPage pageNo={4} footerZh={BAZI_MATCH_TEXT_ZH.folkAppendixTitle}>
            <SectionHeader titleZh={BAZI_MATCH_TEXT_ZH.folkAppendixTitle} noteZh={BAZI_MATCH_TEXT_ZH.folkAppendixNote} />
            <div className="bz-stack" data-match-folk-appendix>
              <p className="bz-p" style={{ fontSize: 12, color: "var(--bz-muted)" }}>{BAZI_MATCH_TEXT_ZH.folkAppendixNote}</p>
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
