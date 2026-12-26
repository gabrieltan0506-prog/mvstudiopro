import { symbolInk } from "@shared/qimenInk";
import { yinPractice } from "@shared/qimenPractice";
import React, { useState } from "react";
import {
  phaseLabel,
  type BirthGrid,
  type ViewYear,
} from "@shared/fullReportView";
import { qimenLabels } from "@shared/qimenMethod";

type Birth = NonNullable<ViewYear["birthReading"]>;
type Props = {
  years: ViewYear[];
  year: ViewYear;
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
  const positions = row.palaces;
  return (
    <div
      className="rr-nine"
      role="group"
      aria-label="生时奇门九宫，上南下北，左东右西"
    >
      {grid.cells.map(cell => {
        const { n } = cell;
        const anchors = [
          grid.day === n && "日干",
          grid.hour === n && "时干",
          grid.gate === n && "值使",
        ].filter(Boolean);
        const annual = [
          positions?.yearStem === n && "年干" + year[0],
          positions?.yearBranch === n && "年支" + year[1],
        ].filter(Boolean);
        const luck = positions?.luck
          .map((palace, index) => (palace === n ? row.active[index] : ""))
          .join("");
        const marks = [
          cell.void && "空亡",
          cell.horse && "马星",
          cell.pressure && "门迫",
        ].filter(Boolean);
        return (
          <div key={n} data-qimen-palace={n} data-luck={!!luck}>
            <div className="rr-palace-head">
              <strong>{cell.name}</strong>
              {n !== 5 && <span>{cell.god}</span>}
            </div>
            {n === 5 ? (
              <div className="rr-center">
                <strong>{cell.ground}</strong>
                <span>寄坤二</span>
                <small>上南 · 下北</small>
              </div>
            ) : (
              <>
                <div>
                  <span
                    data-symbol={cell.star}
                    style={{ color: symbolInk(cell.star), fontWeight: 650 }}
                  >
                    天{cell.star}星
                  </span>{" "}
                  <span
                    data-symbol={cell.door}
                    style={{ color: symbolInk(cell.door), fontWeight: 650 }}
                  >
                    {cell.door}门
                  </span>
                  {grid.method === "yinpan" && grid.chief === n && (
                    <span
                      data-symbol="禽"
                      style={{ color: symbolInk("禽"), fontWeight: 650 }}
                    >
                      {" "}
                      天禽
                    </span>
                  )}
                </div>
                <div className="rr-stems">
                  <span>天 {cell.sky}</span>
                  <span>地 {cell.ground}</span>
                </div>
                {marks.length > 0 && (
                  <small className="rr-marks">{marks.join(" ")}</small>
                )}
                <div className="rr-locations">
                  {anchors.map(s => (
                    <b key={String(s)}>{s}</b>
                  ))}
                  {annual.map(s => (
                    <b key={String(s)}>{s}</b>
                  ))}
                  {luck && (
                    <b data-luck-tag>
                      {row.active === row.luck ? "代运" : "运"}
                      {luck}
                    </b>
                  )}
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

// 仅读取已签发的盘面与服务期内运段，不依据阅读日期重新排盘。
export function BirthPan({ years, year, onYear, date }: Props) {
  const birth = year.birthReading;
  const [chosen, setChosen] = useState<string>();
  if (!birth) return null;
  const { grid, rows } = birth;
  const current =
    rows.find(r => r.start === chosen) ??
    rows.find(r => r.start <= date && date < r.endExclusive) ??
    rows[0];
  const name = (n: number) => grid?.cells.find(c => c.n === n)?.name;
  const at = (n: number) => name(n) + "宫";
  return (
    <section className="rr-birth-pan" aria-label="生时奇门与岁运">
      <div className="rr-heading">
        <h3>
          生时奇门
          {grid && (
            <small>
              {qimenLabels[grid.method]} · {grid.dun}遁{grid.ju}局
            </small>
          )}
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
                  {"年月日时"[i]}柱 <strong>{pillar}</strong>
                </span>
              ))}
            </div>
            <NinePalaces grid={grid} year={year.pillar} row={current} />
            <p className="rr-caption">
              天、地分别表示天盘干和地盘干。日干、时干标出出生盘位置，年干、年支和运字随所选岁运变化。
            </p>
          </div>
        )}
        <div>
          <p>{birth.natal}</p>
          <h4>
            {year.year} {year.pillar}年 · 大运与流年对照
          </h4>
          {grid && rows.length > 1 && (
            <p className="rr-caption">选择时段，查看当令字在九宫中的位置。</p>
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
                    aria-pressed={row === current}
                    onClick={() => setChosen(row.start)}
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
              aria-live="polite"
              aria-atomic="true"
              className="rr-pan-reading"
            >
              <p>{current.evidence}</p>
              <p>{current.detail}</p>
            </div>
          )}
          <p className="rr-caption">
            {birth.rules}生辰定盘，岁运按八字交运日期分段对照，原八字评分不变。
          </p>
        </div>
      </div>
      {grid?.method === "yinpan" && (
        <div className="rr-practice">
          <h4>王氏调理怎么选</h4>
          {yinPractice["zh-Hans"].map(line => (
            <p key={line}>{line}</p>
          ))}
          <p className="rr-caption">
            这里的拆与补是两种不同动作。排盘选项里的「拆补法」用来定局，含义不同。
          </p>
        </div>
      )}
    </section>
  );
}
