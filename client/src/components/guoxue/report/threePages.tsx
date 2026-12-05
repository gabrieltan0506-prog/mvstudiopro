/**
 * 结果页「承载 · 旺点 · 贵点」「家里 · 家外」「做功：钱和名分怎么来，毛病在哪」三页的正文（照站长认可的样稿）。
 * 图表（地支位置的力气、五行落点、家外家里十神计数、做功路线图）与 PDF 共用 shared/ 下的同一份 SVG 字串；
 * 文字段落取报告框架（frame）。旧单缺新字段时退回旧表，不报错。
 */
import type { ReactNode } from "react";
import { BAZI_SOURCE_GUARD_TITLE_ZH, type BaziChartSummary, type BaziKeyCard, type BaziReportFrame } from "@shared/baziDiagnosis";
import { buildWorkingsRouteSvg } from "@shared/baziWorkingsRoute";
import { buildBranchForceSvg, buildHouseSvg, combinedFromStructure, elementPlacements, placementCellZh } from "@shared/baziReportCharts";
import { reportChartThemeOf, resolveBaziPalette } from "./palettes";
import { KeyLineBar, PaletteCard, ReportTable } from "./blocks";
import { DistinctiveTag, MarkedText, NextHint, SourceGuardBody } from "./marked";
import { ELEMENT_FORCE_HEAD_ZH, ELEMENT_FORCE_NOTE_ZH, elementBranchForce, elementForceCellZh } from "./elementForce";

/** 正文里 keyZh 那一句加底色标注；亮点 / 警告记号一并渲染 */
export function KeyText({ text, keyZh }: { text: string; keyZh?: string }) {
  return <MarkedText text={text} keyZh={keyZh} />;
}

function What({ children }: { children: ReactNode }) {
  return <p className="bz-what">{children}</p>;
}

/** SVG 由 shared 的纯函数生成，所有文字已转义 */
function Figure({ titleZh, svg, name }: { titleZh: string; svg: string; name: string }) {
  return (
    <figure className="bz-fig" data-guoxue-figure={name}>
      <figcaption className="bz-fig__title">{titleZh}<DistinctiveTag k={`figure:${name}`} /></figcaption>
      <div className="bz-fig__svg" dangerouslySetInnerHTML={{ __html: svg }} />
    </figure>
  );
}

function KeyCardView({ labelZh, card }: { labelZh: string; card: BaziKeyCard }) {
  return (
    <div className="bz-card">
      <p className="bz-card__label">{labelZh}</p>
      <h3 className="bz-card__title">{card.titleZh}</h3>
      <p className="bz-card__text"><KeyText text={card.textZh} keyZh={card.keyZh} /></p>
    </div>
  );
}

const pillarsOf = (chart?: BaziChartSummary) => {
  const p = chart?.pillars;
  return p && p.year && p.month && p.day && p.hour ? p : null;
};

/** hideSourceGuard：调用方把「源头 · 护卫」单独排成一页时传 true，这里就不再接在后面 */
export function PointsBody({ frame, chart, hideSourceGuard }: { frame: BaziReportFrame; chart?: BaziChartSummary; hideSourceGuard?: boolean }) {
  const theme = reportChartThemeOf(resolveBaziPalette(frame.palette));
  const pillars = pillarsOf(chart);
  const pc = frame.pointCards;
  const notes = new Map((frame.elementNotes ?? []).map((x) => [x.element, x.textZh]));
  const force = pillars ? elementBranchForce(pillars) : [];
  return (
    <div className="bz-stack" data-guoxue-points>
      <What>这一页说：你的本钱放在哪（承载）、盘里力气最大的位置（旺点）、决定你能走多高的那个字（贵点）。</What>
      {pc && (
        <div className="bz-cards__row" style={{ ["--bz-cols" as string]: 3 }}>
          <KeyCardView labelZh="承载：你的本钱" card={pc.carrier} />
          <KeyCardView labelZh="旺点：力气最大的位置" card={pc.strong} />
          <KeyCardView labelZh="贵点：决定能走多高" card={pc.noble} />
        </div>
      )}
      {pillars && <Figure name="branch-force" titleZh="旺点：地支位置的力气" svg={buildBranchForceSvg(pillars, chart?.natalStructure, theme)} />}
      {pillars && (
        <div>
          <p className="bz-caption"><span>五行各落在哪</span><span className="bz-caption__note">{ELEMENT_FORCE_NOTE_ZH}</span></p>
          <div className="bz-scroll">
            <table className="bz-table">
              <colgroup><col style={{ width: "14%" }} /><col style={{ width: "27%" }} /><col style={{ width: "21%" }} /><col /></colgroup>
              <thead><tr><th scope="col">五行</th><th scope="col">落在哪</th><th scope="col">{ELEMENT_FORCE_HEAD_ZH}</th><th scope="col">在你盘上做什么</th></tr></thead>
              <tbody>
                {elementPlacements(pillars, combinedFromStructure(chart?.natalStructure)).map((x) => (
                  <tr key={x.element} data-empty={x.count ? undefined : "1"}>
                    <th scope="row" className="bz-table__name">{x.labelZh}</th>
                    <td className="bz-table__basis">{placementCellZh(x)}</td>
                    <td data-bz-force={x.element}>{elementForceCellZh(force.find((f) => f.element === x.element), x.count > 0)}</td>
                    <td><MarkedText text={notes.get(x.element) ?? (x.count || x.combinedZh.length ? "" : "原局缺这一行")} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {!pc && frame.strongPoints.length > 0 && <ReportTable captionZh="旺点" captionNoteZh="全局成势之物" columnsZh={["五行", "落在哪里", "说明"]} rows={frame.strongPoints} />}
      {!pc && frame.noblePoints.length > 0 && <ReportTable captionZh="贵点" captionNoteZh="层次由此而定" columnsZh={["贵点", "组合", "说明"]} rows={frame.noblePoints} />}
      <PaletteCard palette={frame.palette} />
      {frame.pointsSummaryZh && <p className="bz-p"><strong>层次由何而定：</strong><MarkedText text={frame.pointsSummaryZh} /></p>}
      <NextHint frame={frame} sectionKey="points" warnSource={[frame.strongPoints, frame.noblePoints, frame.pointsSummaryZh, frame.elementNotes]} />
      {!hideSourceGuard && frame.sourceGuard?.rows?.length ? (
        <section className="bz-stack bz-sg" aria-label={BAZI_SOURCE_GUARD_TITLE_ZH}>
          <h3 className="bz-sg__title">{BAZI_SOURCE_GUARD_TITLE_ZH}<DistinctiveTag k="source-guard" /></h3>
          <SourceGuardBody block={frame.sourceGuard} />
          <NextHint frame={frame} sectionKey="source-guard" warnSource={frame.sourceGuard} />
        </section>
      ) : null}
    </div>
  );
}

export function InsideOutsideBody({ frame, chart }: { frame: BaziReportFrame; chart?: BaziChartSummary }) {
  const io = frame.insideOutside!;
  const theme = reportChartThemeOf(resolveBaziPalette(frame.palette));
  const pillars = pillarsOf(chart);
  const side = (labelZh: string, head: string, x: { basisZh: string; textZh: string }, cls: string) => (
    <section className={`bz-io__side ${cls}`} aria-label={labelZh}>
      <p className="bz-card__label">{labelZh}</p>
      <h3 className="bz-io__basis">{head || x.basisZh}</h3>
      {head && x.basisZh !== head && <p className="bz-io__sub">{x.basisZh}</p>}
      <p className="bz-io__text"><MarkedText text={x.textZh} /></p>
    </section>
  );
  return (
    <div className="bz-stack" data-guoxue-inside-outside>
      <What>这一页说：哪些东西在你自己手上，哪些在外面别人那里，两边怎么牵在一起。</What>
      {io.leadZh && <p className="bz-p"><KeyText text={io.leadZh} keyZh={io.leadKeyZh} /></p>}
      <div className="bz-io">
        {side("家外", pillars ? `年 ${pillars.year} · 月 ${pillars.month}` : "", io.outsideZh, "bz-io__side--out")}
        <dl className="bz-io__mid bz-io__mid--links" aria-label="两边怎么牵在一起">
          {io.flows.map((f, i) => (
            <div key={`${f.nameZh}-${i}`} className="bz-io__link">
              <dt>{f.nameZh}{f.basisZh ? ` · ${f.basisZh}` : ""}</dt>
              <dd><MarkedText text={f.textZh} /></dd>
            </div>
          ))}
        </dl>
        {side("家里", pillars ? `日 ${pillars.day} · 时 ${pillars.hour}` : "", io.insideZh, "bz-io__side--in")}
      </div>
      {pillars && <Figure name="house" titleZh="家外和家里各放了什么" svg={buildHouseSvg(pillars, theme, combinedFromStructure(chart?.natalStructure))} />}
      {io.summaryZh && <KeyLineBar>一句话：<MarkedText text={io.summaryZh} /></KeyLineBar>}
      <NextHint frame={frame} sectionKey="inside-outside" warnSource={frame.insideOutside} />
    </div>
  );
}

const NUM = ["一", "二", "三", "四"];

export function WorkingsBody({ frame, chart }: { frame: BaziReportFrame; chart?: BaziChartSummary }) {
  const w = frame.workings!;
  const theme = reportChartThemeOf(resolveBaziPalette(frame.palette));
  const pillars = pillarsOf(chart);
  const four: BaziKeyCard[] = w.insights?.length
    ? w.insights
    : (w.details ?? []).slice(0, 4).map((d) => ({ titleZh: `${d.nameZh} · ${d.comboZh}`, textZh: `${d.gainLossZh}${/[。！？]$/.test(d.gainLossZh) ? "" : "。"}毛病：${d.flawZh}` }));
  return (
    <div className="bz-stack" data-guoxue-workings>
      <What>这一页说：一般人看不出来的几件事，再画一张路线图。</What>
      {four.length > 0 && (
        <div className="bz-four">
          {four.slice(0, 4).map((c, i) => (
            <div key={`${c.titleZh}-${i}`} className="bz-four__item">
              <h3 className="bz-four__title">{NUM[i]}　{c.titleZh}</h3>
              <p className="bz-four__text"><KeyText text={c.textZh} keyZh={c.keyZh} /></p>
            </div>
          ))}
        </div>
      )}
      {pillars && <Figure name="route" titleZh="路线图" svg={buildWorkingsRouteSvg(pillars, chart?.natalStructure, w, theme)} />}
      {w.actions && w.actions.length > 0 ? (
        <div>
          <p className="bz-caption"><span>动作表</span><span className="bz-caption__note">动作 → 你做什么 → 得到什么 · 毛病在哪</span></p>
          <div className="bz-scroll">
            <table className="bz-table">
              <colgroup><col style={{ width: "16%" }} /><col style={{ width: "36%" }} /><col /></colgroup>
              <thead><tr><th scope="col">动作</th><th scope="col">你做什么</th><th scope="col">得到什么 · 毛病在哪</th></tr></thead>
              <tbody>
                {w.actions.map((a, i) => (
                  <tr key={`${a.comboZh}-${i}`}>
                    <th scope="row" className="bz-table__name">{a.actionZh}<small className="bz-table__sub">{a.comboZh}</small></th>
                    <td><MarkedText text={a.doZh} /></td>
                    <td><MarkedText text={a.gainZh} />{a.flawZh && <><br /><span className="bz-flaw">毛病：<MarkedText text={a.flawZh} /></span></>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <ReportTable columnsZh={["项目", "组合", "说明"]} rows={w.rows} />
      )}
      {w.summaryZh && <KeyLineBar>一句话：<MarkedText text={w.summaryZh} /></KeyLineBar>}
      <NextHint frame={frame} sectionKey="workings" warnSource={frame.workings} />
    </div>
  );
}
