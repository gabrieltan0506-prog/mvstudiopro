import { Fragment, type CSSProperties } from "react";
import { BAZI_TOPIC_LABEL_ZH, type BaziCrossMatrix, type BaziLevel, type BaziMonthRow, type BaziYearScore } from "@shared/baziDiagnosis";
import { BAZI_LEVEL_LABEL_ZH } from "./palettes";
import { KeyLineBar, LevelLegend } from "./blocks";
import { branchOf, groupMonthsByYear, levelsPresent, monthStripLayout, scoreToWidthPct, yearZh, MONTH_BRANCHES, branchToSolarMonth } from "./layout";
import { MarkedText } from "./marked";
import { stripBaziMarks } from "./marks";

type LevelLabels = Partial<Record<BaziLevel, string>>;
const label = (lv: BaziLevel, labels?: LevelLabels) => labels?.[lv] ?? BAZI_LEVEL_LABEL_ZH[lv];
const solid = (lv: BaziLevel) => ({ background: `var(--bz-${lv})`, color: `var(--bz-${lv}-ink)` });

function Caption({ titleZh, noteZh }: { titleZh?: string; noteZh?: string }) {
  if (!titleZh && !noteZh) return null;
  return (
    <figcaption className="bz-caption">
      {titleZh && <span>{titleZh}</span>}
      {noteZh && <span className="bz-caption__note">{noteZh}</span>}
    </figcaption>
  );
}

// ───────────── 年度强度横条 ─────────────

export interface YearScoreBarsProps {
  scores: BaziYearScore[];
  /** 小标题，默认「年度强度」 */
  captionZh?: string;
  /** 小标题旁说明，默认「首年 — 末年　年度相对值」 */
  captionNoteZh?: string;
  /** 图例文字，默认 旺 / 平 / 弱 / 慎 */
  levelLabelsZh?: LevelLabels;
}

/** 年度强度横条：年份 · 底轨 · 按档着色 · 条尾数值与标签 · 图例。数据另有隐藏表格给读屏。 */
export function YearScoreBars({ scores, captionZh = "年度强度", captionNoteZh, levelLabelsZh }: YearScoreBarsProps) {
  if (!scores.length) return null;
  const years = scores.map((s) => s.year);
  const note = captionNoteZh ?? `${Math.min(...years)} — ${Math.max(...years)}　年度相对值`;
  return (
    <figure className="bz-bars">
      <Caption titleZh={captionZh} noteZh={note} />
      <div className="bz-bars__rows" aria-hidden="true">
        {scores.map((s) => (
          <div key={s.year} className="bz-bars__row" title={`${s.year} ${s.ganzhi}：${s.score}（${label(s.level, levelLabelsZh)}）${s.tagZh ? ` ${s.tagZh}` : ""}`}>
            <span className="bz-bars__year">{s.year}</span>
            <span className="bz-bars__track">
              <span className="bz-bars__fill" style={{ width: `${scoreToWidthPct(s.score)}%`, background: `var(--bz-${s.level})` }} />
            </span>
            <span className="bz-bars__tail">
              {Math.round(s.score)} {s.tagZh ?? label(s.level, levelLabelsZh)}
            </span>
          </div>
        ))}
      </div>
      <LevelLegend levels={levelsPresent(scores.map((s) => s.level))} labelsZh={levelLabelsZh} />
      <table className="bz-sr">
        <caption>{captionZh}（{note}）</caption>
        <thead>
          <tr>
            <th scope="col">年份</th>
            <th scope="col">干支</th>
            <th scope="col">相对值</th>
            <th scope="col">档位</th>
            <th scope="col">标签</th>
          </tr>
        </thead>
        <tbody>
          {scores.map((s) => (
            <tr key={s.year}>
              <th scope="row">{s.year}</th>
              <td>{s.ganzhi}</td>
              <td>{Math.round(s.score)}</td>
              <td>{label(s.level, levelLabelsZh)}</td>
              <td>{s.tagZh ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

// ───────────── 逐月色带 ─────────────

export interface MonthStripProps {
  months: BaziMonthRow[];
  /** 小标题；默认单年「二〇二七 逐月」，多年「逐月强度」 */
  captionZh?: string;
  captionNoteZh?: string;
  levelLabelsZh?: LevelLabels;
}

/**
 * 逐月色带：一年 12 格（寅月起），按档着色，上方月份、格内干支。
 * 传入多个年份时每年一行叠起来（格内只写地支），如「风险强度 2027–2030 逐月」。
 */
export function MonthStrip({ months, captionZh, captionNoteZh, levelLabelsZh }: MonthStripProps) {
  if (!months.length) return null;
  const groups = groupMonthsByYear(months);
  const multi = groups.length > 1;
  const first = groups[0]!.year;
  const last = groups[groups.length - 1]!.year;
  const title = captionZh ?? (multi ? "逐月强度" : `${yearZh(first)} 逐月`);
  const note = captionNoteZh ?? (multi ? `${first} — ${last}` : undefined);
  const headLabels = MONTH_BRANCHES.map((b) => `${branchToSolarMonth(b)}月`);
  return (
    <figure className="bz-strip">
      <Caption titleZh={title} noteZh={note} />
      <div className="bz-scroll">
        <div className="bz-strip__grid" aria-hidden="true">
          <span className="bz-strip__rowlabel">{multi ? "" : "月建"}</span>
          {headLabels.map((m, i) => (
            <span key={i} className="bz-strip__month">
              {m}
            </span>
          ))}
          {groups.map((g) => (
            <Fragment key={g.year}>
              <span className="bz-strip__rowlabel">{multi ? yearZh(g.year) : "干支"}</span>
              {monthStripLayout(g.rows).map((c) =>
                c.row ? (
                  <span
                    key={c.slot}
                    className="bz-strip__cell"
                    style={solid(c.row.level)}
                    title={`${g.year} ${c.monthLabelZh} ${c.row.ganzhi} · ${label(c.row.level, levelLabelsZh)}：${stripBaziMarks(c.row.textZh)}`}
                  >
                    {multi ? (
                      branchOf(c.row.ganzhi)
                    ) : (
                      <>
                        <span className="bz-strip__stem">{c.row.ganzhi.slice(0, -1)}</span>
                        {branchOf(c.row.ganzhi)}
                      </>
                    )}
                  </span>
                ) : (
                  <span key={c.slot} className="bz-strip__cell bz-strip__cell--empty">
                    {multi ? c.branch : "—"}
                  </span>
                ),
              )}
            </Fragment>
          ))}
        </div>
      </div>
      <LevelLegend levels={levelsPresent(months.map((m) => m.level))} labelsZh={levelLabelsZh} />
      <table className="bz-sr">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">年份</th>
            <th scope="col">起止</th>
            <th scope="col">月建</th>
            <th scope="col">档位</th>
          </tr>
        </thead>
        <tbody>
          {months.map((m, i) => (
            <tr key={i}>
              <td>{m.year}</td>
              <td>{m.rangeZh}</td>
              <td>{m.ganzhi}</td>
              <td>{label(m.level, levelLabelsZh)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

// ───────────── 逐月表 ─────────────

export interface MonthTableProps {
  months: BaziMonthRow[];
  /** 四列列名，默认「月份 / 月建 / 档位 / 提示」 */
  columnsZh?: [string, string, string, string];
  levelLabelsZh?: LevelLabels;
}

/** 逐月表：重点月整行浅底、提示句着色；多年时按年分段。档位列有色块加文字，不只靠颜色。 */
export function MonthTable({ months, columnsZh = ["月份", "月建", "档位", "提示"], levelLabelsZh }: MonthTableProps) {
  if (!months.length) return null;
  const groups = groupMonthsByYear(months);
  const multi = groups.length > 1;
  const rowBg = (m: BaziMonthRow) =>
    m.highlight ? { background: m.level === "steady" ? "var(--bz-primary-soft)" : `var(--bz-${m.level}-soft)` } : undefined;
  return (
    <div className="bz-scroll">
      <table className="bz-table">
        <colgroup>
          <col style={{ width: "16%" }} />
          <col style={{ width: "11%" }} />
          <col style={{ width: "11%" }} />
          <col />
        </colgroup>
        <thead>
          <tr>
            {columnsZh.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <Fragment key={g.year}>
              {multi && (
                <tr className="bz-mt__year">
                  <th colSpan={4} scope="colgroup">
                    {yearZh(g.year)}
                  </th>
                </tr>
              )}
              {g.rows.map((m, i) => (
                <tr key={`${m.ganzhi}-${i}`} data-bz-highlight={m.highlight ? "" : undefined}>
                  <td className="bz-mt__range" style={rowBg(m)}>
                    {m.rangeZh}
                  </td>
                  <th scope="row" className="bz-mt__gz" style={rowBg(m)}>
                    {m.ganzhi}
                  </th>
                  <td style={rowBg(m)}>
                    <span className="bz-chip">
                      <i style={{ background: `var(--bz-${m.level})` }} aria-hidden="true" />
                      {label(m.level, levelLabelsZh)}
                    </span>
                  </td>
                  <td style={{ ...rowBg(m), ...(m.highlight ? { color: `var(--bz-${m.level === "steady" ? "text" : `${m.level}-fg`})`, fontWeight: 500 } : null) }}>
                    <MarkedText text={m.textZh} />
                  </td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ───────────── 多线合看 ─────────────

export interface CrossMatrixProps {
  cross: BaziCrossMatrix;
  levelLabelsZh?: LevelLabels;
  /** 显示三张重点卡（默认是） */
  showHighlights?: boolean;
  /** 显示结语总纲条（默认是） */
  showClosing?: boolean;
}

/** 多线合看矩阵：行 = 勾选项，列 = 年份，格内按档着色加两三字标签；下接重点卡与结语。 */
export function CrossMatrix({ cross, levelLabelsZh, showHighlights = true, showClosing = true }: CrossMatrixProps) {
  const { years, rows } = cross;
  const levels = levelsPresent(rows.flatMap((r) => r.cells.map((c) => c.level)));
  const range = years.length > 1 ? `${yearZh(years[0]!)} — ${yearZh(years[years.length - 1]!)}` : years.length ? yearZh(years[0]!) : "";
  return (
    <div className="bz-stack">
      <figure className="bz-strip">
        <div className="bz-scroll">
          <table className="bz-matrix" aria-label="多线合看">
            <thead>
              <tr>
                <th className="bz-matrix__corner" scope="col">
                  <span className="bz-sr">项目</span>
                </th>
                {years.map((y) => (
                  <th key={y} scope="col">
                    {yearZh(y)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.topic}>
                  <th scope="row">{BAZI_TOPIC_LABEL_ZH[r.topic] ?? r.topic}</th>
                  {years.map((y) => {
                    const c = r.cells.find((x) => x.year === y);
                    if (!c)
                      return (
                        <td key={y} className="bz-matrix__empty">
                          —
                        </td>
                      );
                    return (
                      <td key={y} style={solid(c.level)} title={`${BAZI_TOPIC_LABEL_ZH[r.topic] ?? r.topic} ${y}：${c.tagZh}（${label(c.level, levelLabelsZh)}）`}>
                        {c.tagZh}
                        <span className="bz-sr">（{label(c.level, levelLabelsZh)}）</span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <LevelLegend levels={levels} labelsZh={levelLabelsZh} />
      </figure>
      {showHighlights && cross.highlights.length > 0 && (
        <div className="bz-cards">
          <div className="bz-cards__row" style={{ "--bz-cols": Math.min(3, cross.highlights.length) } as CSSProperties}>
            {cross.highlights.map((h, i) => (
              <article key={`${h.labelZh}-${i}`} className="bz-card">
                <p className="bz-card__label">{h.labelZh}</p>
                <h3 className="bz-card__title bz-card__title--lg">{h.titleZh}</h3>
                <p className="bz-card__text"><MarkedText text={h.textZh} /></p>
              </article>
            ))}
          </div>
        </div>
      )}
      {showClosing && cross.closingZh && <KeyLineBar noteZh={range}><MarkedText text={cross.closingZh} /></KeyLineBar>}
    </div>
  );
}
