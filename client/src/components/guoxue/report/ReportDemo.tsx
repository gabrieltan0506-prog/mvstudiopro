/**
 * 仅开发用：把全部报告组件按报告顺序排一遍，可切换全部配色模板。
 * 不注册路由、不从 index.ts 导出；需要时由页面自行按需引入。
 */
import { useState } from "react";
import { BAZI_CUSTOM_SERVICE, BAZI_TOPIC_LABEL_ZH, type BaziTopicSection } from "@shared/baziDiagnosis";
import { BaziReportTheme } from "./BaziReportTheme";
import { ReportPage, SectionHeader } from "./ReportPage";
import { ReportCover } from "./ReportCover";
import { AdminOnlyBlock, Callout, Highlight, ImageryCards, InsideOutside, KeyLineBar, PaletteCard, ReportTable, WarningBlock, WindowCards } from "./blocks";
import { CrossMatrix, MonthStrip, MonthTable, YearScoreBars } from "./charts";
import { BAZI_PALETTE_ORDER, BAZI_PALETTES } from "./palettes";
import { toRoman, yearZh } from "./layout";
import { ContactCard, TimingPoints } from "./timing";
import { DEMO_CHART, DEMO_FRAME, DEMO_SECTIONS } from "./demo";

export interface ReportDemoProps {
  /** 初始模板（缺省用演示数据里的 palette） */
  initialTemplateId?: string;
  /** 显示模板切换条（静态截图时可关） */
  showSwitcher?: boolean;
  /** 只渲染这些页（1 起），不传全渲染 */
  pages?: number[];
}

function Verdict({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <p className="bz-p">
      先说结论：<Highlight>{text}</Highlight>
    </p>
  );
}

function YearNotes({ section }: { section: BaziTopicSection }) {
  return (
    <div className="bz-stack" style={{ gap: 6 }}>
      {section.years.map((y) => (
        <p key={y.year} className="bz-p">
          <strong style={{ fontFamily: "var(--bz-serif)", marginRight: 12 }}>
            {yearZh(y.year)} · {y.ganzhi}
          </strong>
          {y.textZh}
        </p>
      ))}
    </div>
  );
}

export default function ReportDemo({ initialTemplateId, showSwitcher = true, pages }: ReportDemoProps) {
  const [templateId, setTemplateId] = useState(initialTemplateId ?? DEMO_FRAME.palette.templateId);
  const frame = DEMO_FRAME;
  const [wealth, career, health] = DEMO_SECTIONS as [BaziTopicSection, BaziTopicSection, BaziTopicSection];
  const wealth2027 = wealth.months!.filter((m) => m.year === 2027);
  const wealth2028 = wealth.months!.filter((m) => m.year === 2028);
  let idx = 0;
  const nextIdx = () => toRoman(++idx);

  const all = [
    <ReportPage key="cover" pageNo={1} footerZh={frame.cover.titleZh}>
      <ReportCover cover={frame.cover} chart={DEMO_CHART} />
    </ReportPage>,

    <ReportPage key="imagery" pageNo={2} footerZh="先看这个局">
      <SectionHeader index={nextIdx()} titleZh="先看这个局" noteZh="The image" />
      <div className="bz-stack">
        <p className="bz-p">
          断事先看局。这一盘的画面可以记成五样：<Highlight>一座炉、一块金、一泓水、一片林、一方土。</Highlight>
        </p>
        <ImageryCards cards={frame.imagery.cards} />
        <p className="bz-p">
          金在炉里，靠火成器，也怕火太旺。所以这几年的功课只有一句：<Highlight>护住身子，再接名分。</Highlight>
        </p>
        <KeyLineBar noteZh="取象 · 炉 · 金 · 水 · 林">{frame.imagery.keyLineZh}</KeyLineBar>
      </div>
    </ReportPage>,

    <ReportPage key="points" pageNo={3} footerZh="承载 · 旺点 · 贵点">
      <SectionHeader index={nextIdx()} titleZh="承载 · 旺点 · 贵点" noteZh="What this chart runs on" />
      <div className="bz-stack">
        <p className="bz-p">不论强弱，只看这张盘靠什么承载财官：金被火炼，要靠水来生光、去生财。</p>
        <PaletteCard palette={{ ...frame.palette, templateId }} />
        <ReportTable captionZh="旺点" captionNoteZh="全局成势之物" columnsZh={["五行", "落在哪里", "说明"]} rows={frame.strongPoints} />
        <ReportTable captionZh="贵点" captionNoteZh="层次由此而定" columnsZh={["贵点", "组合", "说明"]} rows={frame.noblePoints} highlightRows={[0]} />
      </div>
    </ReportPage>,

    <ReportPage key="wealth" pageNo={4} footerZh="财运 · 年度">
      <SectionHeader index={nextIdx()} titleZh="财运" noteZh="Wealth 2027 — 2031" />
      <div className="bz-stack">
        <Verdict text={wealth.verdictZh} />
        <p className="bz-p">{wealth.overviewZh}</p>
        <YearScoreBars scores={wealth.yearScores!} captionZh="财运强度" />
        <Callout titleZh="眼前 · 二〇二六年十二月">年底先把账对清，进入二〇二七年前不添新债、不做新投入。</Callout>
        <YearNotes section={wealth} />
        <MonthStrip months={wealth.months!} captionZh="财运逐月" />
      </div>
    </ReportPage>,

    <ReportPage key="wealth-2027" pageNo={5} footerZh="财运 · 二〇二七逐月">
      <SectionHeader index={toRoman(idx)} titleZh="二〇二七 · 逐月" noteZh="Month by month" />
      <div className="bz-stack">
        <p className="bz-p">
          火土当头的一年，进项平、开销多。重点不是「赚」，是<Highlight>守住现金</Highlight>。
        </p>
        <MonthStrip months={wealth2027} />
        <MonthTable months={wealth2027} />
        <WindowCards windows={wealth.windows!} />
      </div>
    </ReportPage>,

    <ReportPage key="wealth-2028" pageNo={6} footerZh="财运 · 二〇二八逐月">
      <SectionHeader index={toRoman(idx)} titleZh="二〇二八 · 逐月" noteZh="Month by month" />
      <div className="bz-stack">
        <p className="bz-p">
          申金帮身，这一年<Highlight>能收的月份抓紧收</Highlight>，五月最不能动。
        </p>
        <MonthStrip months={wealth2028} />
        <MonthTable months={wealth2028} />
        {wealth.warnings.map((w, i) => (
          <WarningBlock key={i} warning={w} />
        ))}
      </div>
    </ReportPage>,

    <ReportPage key="career" pageNo={7} footerZh={BAZI_TOPIC_LABEL_ZH.career}>
      <SectionHeader index={nextIdx()} titleZh="事业" noteZh="Position 2027 — 2031" />
      <div className="bz-stack">
        <Verdict text={career.verdictZh} />
        <p className="bz-p">{career.overviewZh}</p>
        <YearScoreBars scores={career.yearScores!} captionZh="事业强度" />
        <TimingPoints points={career.timingPoints!} captionNoteZh="2027 — 2031" />
        {career.warnings.map((w, i) => (
          <WarningBlock key={i} warning={w} />
        ))}
      </div>
    </ReportPage>,

    <ReportPage key="health" pageNo={8} footerZh={BAZI_TOPIC_LABEL_ZH.health}>
      <SectionHeader index={nextIdx()} titleZh="健康" noteZh="Health 2027" />
      <div className="bz-stack">
        <Verdict text={health.verdictZh} />
        <p className="bz-p">{health.overviewZh}</p>
        <MonthStrip months={health.months!} captionZh="风险强度" captionNoteZh="二〇二七 逐月" levelLabelsZh={{ caution: "慎 提前查", weak: "弱 留意", steady: "平", strong: "旺 转好" }} />
        <YearNotes section={health} />
        {health.warnings.map((w, i) => (
          <WarningBlock key={i} warning={w} />
        ))}
        <AdminOnlyBlock items={health.adminOnlyZh ?? []} titleZh="站长补充" />
      </div>
    </ReportPage>,

    <ReportPage key="cross" pageNo={9} footerZh="多线合看 · 结语">
      <SectionHeader index={nextIdx()} titleZh="多线合看" noteZh="2027 — 2031" />
      <div className="bz-stack">
        <p className="bz-p">把财、位、身三条线叠在一张图上看，什么时候该进、什么时候该守，一目了然。</p>
        <CrossMatrix cross={frame.cross!} />
      </div>
    </ReportPage>,

    <ReportPage key="workings" pageNo={10} footerZh="做功 · 财官 · 印">
      <SectionHeader index={nextIdx()} titleZh="做功 · 财官 · 印" noteZh="Appendix" />
      <div className="bz-stack">
        <p className="bz-p">这一页只讲这一盘「怎么做功」：体与财官的力量对比、做功方式、宫位归属。</p>
        <ReportTable columnsZh={["项目", "组合", "说明"]} rows={frame.workings!.rows} highlightRows={[0, 3]} />
        <p className="bz-p">
          <strong>一句话总结这一盘的做功：</strong>
          <Highlight>{frame.workings!.summaryZh}</Highlight>
        </p>
        <Callout>本页只为说明「为什么这样断」，正文所述运势与应期，皆由此推出。</Callout>
      </div>
    </ReportPage>,

    <ReportPage key="io" pageNo={11} footerZh="家里家外 · 做功路径">
      <SectionHeader index={nextIdx()} titleZh="家里 · 家外" noteZh="Inside / Outside" />
      <div className="bz-stack">
        <p className="bz-p">
          日柱、时柱是<strong>家里</strong>，年柱、月柱是<strong>家外</strong>。做功，就是两边之间的一来一往。
        </p>
        <InsideOutside data={frame.insideOutside!} />
      </div>
      <div style={{ marginTop: "auto", paddingTop: 24 }}>
        <ContactCard service={BAZI_CUSTOM_SERVICE} />
      </div>
    </ReportPage>,
  ];

  const shown = pages ? all.filter((_, i) => pages.includes(i + 1)) : all;

  return (
    <div className="bz-demo" style={{ display: "flex", flexDirection: "column", gap: 24, padding: "24px 12px" }}>
      {/* 打印 / 导出时去掉预览用的间距与切换条，保证一页一张 */}
      <style>{"@media print{.bz-demo,.bz-demo-pages{padding:0!important;gap:0!important}.bz-demo nav{display:none!important}}"}</style>
      {showSwitcher && (
        <nav aria-label="配色模板" style={{ display: "flex", flexWrap: "wrap", gap: 6, maxWidth: 794, margin: "0 auto" }}>
          {BAZI_PALETTE_ORDER.map((id) => {
            const t = BAZI_PALETTES[id]!;
            const active = id === templateId;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTemplateId(id)}
                aria-pressed={active}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "4px 10px",
                  borderRadius: 999,
                  border: `1px solid ${active ? t.primary : "rgba(255,255,255,.2)"}`,
                  background: active ? t.primarySoft : "transparent",
                  color: active ? t.text : "inherit",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 999, background: t.primary, boxShadow: `4px 0 0 ${t.secondary}` }} />
                <span style={{ marginLeft: 4 }}>
                  {t.element ?? "中性"} · {t.nameZh}
                </span>
              </button>
            );
          })}
        </nav>
      )}
      <BaziReportTheme palette={frame.palette} templateId={templateId}>
        <div className="bz-demo-pages" style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          {shown}
        </div>
      </BaziReportTheme>
    </div>
  );
}
