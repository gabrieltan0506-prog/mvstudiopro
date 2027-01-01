import { BRANCH_ELEMENT, type Branch } from "@shared/bazi/constants";
import { outerStems } from "@shared/bazi/yinHidden";
import { faceCss, stemMark, compass, horseCorner } from "@shared/qimenFace";
import { stemChars, symbolStyle, godInk, phaseInk } from "@shared/qimenInk";
import React, { useId } from "react";
import {
  birthPillarDifferences,
  phaseLabel,
  type ViewAnalysis,
  type BirthGrid,
  type ViewYear,
} from "@shared/fullReportView";
import { qimenLabels } from "@shared/qimenMethod";

function stems(value: string) {
  return stemChars(value).map((c, i) => (
    <span key={i} data-stem={c} style={symbolStyle(c)}>
      {c}
    </span>
  ));
}

type Birth = NonNullable<ViewYear["birthReading"]>;
type Props = {
  cards: ViewAnalysis["cards"];
  years: ViewYear[];
  year: ViewYear;
  onAskPhase?: (start: string) => void;
  onPhase: (row: Birth["rows"][number]) => void;
  onYear: (year: number) => void;
  date: string;
};

function NinePalaces({
  grid,
  year,
  row,
}: {
  grid: BirthGrid;
  year: string;
  row: Birth["rows"][number];
}) {
  const pos = row.palaces;
  const horse = grid.cells.find(x => x.horse);
  const yin = grid.method === "yinpan";
  const showStem = (g: string, cell: BirthGrid["cells"][number]) => {
    const harm = g && yin && stemMark(cell, g);
    return g ? (
      <span>
        {stems(g)}
        {harm && <span className="qf-harm">{harm}</span>}
      </span>
    ) : (
      <span />
    );
  };
  return (
    <>
      <style>{faceCss}</style>
      <div
        className="rr-nine"
        data-face={grid.method === "yinpan" ? "yinpan" : "plain"}
        role="group"
        aria-label="生时奇门九宫，上南下北，左东右西"
      >
        {grid.method === "yinpan" &&
          outerStems(grid).map(({ n, text }) => (
            <span key={"edge" + n} data-outer={n} aria-label={"暗干" + text}>
              {text}
            </span>
          ))}
        {horse && (
          <span data-horse={horse.n} style={{ gridArea: horseCorner(horse.n) }}>
            马
          </span>
        )}
        {grid.cells.map(cell => {
          const { n } = cell;
          return (
            <div
              key={n}
              data-slot={n}
              data-qimen-palace={n}
              data-luck={!!pos?.luck.includes(n)}
            >
              {n === 5 ? (
                stems(cell.ground)
              ) : (
                <>
                  <span className="qf-god" style={{ color: godInk[cell.god] }}>
                    {cell.god}
                    {grid.method === "yinpan" && grid.chief === n && (
                      <span
                        className="qf-bird"
                        data-symbol="禽"
                        style={symbolStyle("禽")}
                      >
                        禽
                      </span>
                    )}
                    {yin && grid.chief === n && stemMark(cell, "甲") && (
                      <span className="qf-harm">墓</span>
                    )}
                    {cell.void && (
                      <span className="qf-void" aria-label="空亡">
                        ○
                      </span>
                    )}
                  </span>
                  {(["sky", "ground"] as const).map(plane => {
                    const pair = cell[plane],
                      sky = plane === "sky",
                      k = sky ? cell.star : cell.door;
                    return (
                      <span className="qf-line" data-plane={plane} key={plane}>
                        {showStem(pair[1], cell)}
                        <span>
                          <span data-symbol={k} style={symbolStyle(k)}>
                            {sky ? "天" + k : k + "门"}
                          </span>
                          {!sky && cell.pressure && (
                            <span className="qf-harm">迫</span>
                          )}
                        </span>
                        {showStem(pair[0], cell)}
                      </span>
                    );
                  })}
                </>
              )}
            </div>
          );
        })}
      </div>
      <div className="rr-locations">
        <span>日干 {compass[grid.day]}</span>
        <span>时干 {compass[grid.hour]}</span>
        <span>值使 {compass[grid.gate]}</span>
        {pos && (
          <>
            <span>
              年干{year[0]} {compass[pos.yearStem]}
            </span>
            <span>
              年支{year[1]} {compass[pos.yearBranch]}
            </span>
            {pos.luck.map((n, i) => (
              <span data-luck-tag key={i}>
                {row.active === row.luck ? "代运" : row.early ? "进气" : "运"}
                {row.active[i]} {compass[n]}
              </span>
            ))}
          </>
        )}
      </div>
    </>
  );
}

// 仅读取已签发的盘面与服务期内运段，不依据阅读日期重新排盘。
export function BirthPan({
  cards,
  years,
  year,
  onYear,
  onPhase,
  onAskPhase,
  date,
}: Props) {
  const birth = year.birthReading;
  const readingId = useId();
  if (!birth?.rows.length) return null;
  const { grid, rows } = birth;
  const differences = birthPillarDifferences(cards, grid?.pillars);
  const current =
    rows.find(r => r.start <= date && date < r.endExclusive) ?? rows[0];
  const at = (n: number) => compass[n];
  return (
    <section className="rr-birth-pan" aria-label="生时奇门与岁运">
      <div className="rr-heading">
        <h3>
          生时奇门
          {grid && <small>{qimenLabels[grid.method]}</small>}
        </h3>
        <label>
          对照流年
          <select
            value={year.year}
            onChange={e => onYear(Number(e.target.value))}
          >
            {years.map(y => (
              <option key={y.year} value={y.year}>
                {y.year} {y.pillar}年
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={grid ? "rr-pan-layout" : undefined}>
        {grid && (
          <div>
            <div className="rr-birth-pillars" aria-label="生时奇门四柱">
              {grid.pillars.map((pillar, i) => (
                <span key={i}>
                  <strong>
                    <span style={symbolStyle(pillar[0])}>{pillar[0]}</span>
                    <span
                      style={{
                        color: phaseInk[BRANCH_ELEMENT[pillar[1] as Branch]],
                      }}
                    >
                      {pillar[1]}
                    </span>
                  </strong>
                  {"年月日时"[i]}
                </span>
              ))}
            </div>
            {differences.length > 0 && (
              <p className="rr-caption" data-pillar-difference>
                {differences.map(d => d.name).join("、")}
                不同，以下按奇门分项核对。
                <br />
                八字
                {differences
                  .map(({ name, index }) => name + cards[index].pillar)
                  .join("、")}
                ，奇门
                {differences
                  .map(({ name, index }) => name + grid.pillars[index])
                  .join("、")}
                。
              </p>
            )}
            <NinePalaces grid={grid} year={year.pillar} row={current} />
            <p className="rr-caption">
              星旁为天盘干，门旁为地盘干，左侧为寄干。
              {grid.method === "yinpan" && "外沿为暗干。"}
            </p>
            <p className="rr-caption">{birth.natal}</p>
          </div>
        )}
        <div>
          {!grid && <p>{birth.natal}</p>}
          <h4>
            {year.year} {year.pillar}年 · 大运与流年对照
          </h4>
          {grid && rows.length > 1 && (
            <p className="rr-caption">选择时段，查看当令字与落宫。</p>
          )}
          {rows.map(row => {
            const end = new Date(Date.parse(row.endExclusive) - 86400000)
              .toISOString()
              .slice(0, 10);
            const title = (
              <>
                <span>
                  {row.start} 至 {end}
                </span>
                <strong>{phaseLabel(row, " · ")}</strong>
                {grid && row.palaces && (
                  <span>
                    {row.palaces.luck
                      .map((n, i) => row.active[i] + "落" + at(n))
                      .join("、")}
                  </span>
                )}
              </>
            );
            return (
              <div key={row.start} className="rr-pan-row">
                {grid && rows.length > 1 ? (
                  <button
                    type="button"
                    aria-controls={readingId}
                    aria-pressed={row === current}
                    onClick={() => onPhase(row)}
                  >
                    {title}
                  </button>
                ) : (
                  <div>{title}</div>
                )}
                {!grid && (
                  <>
                    <p>{row.evidence}</p>
                    <p>{row.detail}</p>
                  </>
                )}
              </div>
            );
          })}
          {grid && (
            <div
              id={readingId}
              aria-live="polite"
              aria-atomic="true"
              className="rr-pan-reading"
            >
              <h4>本段落宫依据</h4>
              <p>{current.evidence}</p>
              <div className="rr-pan-advice">
                <h4>本段岁运对照</h4>
                <p>{current.detail}</p>
                {onAskPhase && (
                  <button
                    type="button"
                    className="rr-link"
                    onClick={() => onAskPhase(current.start)}
                  >
                    问这一段生时奇门
                  </button>
                )}
              </div>
            </div>
          )}
          <p className="rr-caption">
            {birth.rules}生辰定盘，岁运按八字交运日期分段对照，原八字评分不变。
          </p>
        </div>
      </div>
    </section>
  );
}
