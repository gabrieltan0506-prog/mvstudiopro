/**
 * 原局结构表、做功两表、逐月三栏表（结果页；PDF 由 server/services/baziReport/reportHtml.ts 按同一契约另写）。
 */
import { BAZI_GRID_COLUMN_LABEL_ZH, type BaziMonthGridYear, type BaziGridColumn, type BaziNatalStructure, type BaziWorkingAction, type BaziWorkingDetail } from "@shared/baziDiagnosis";
import { flattenStructure, monthGridCellLines, monthGridRows } from "./layout";
import { DistinctiveTag, MarkedText } from "./marked";

export interface NatalStructureTableProps {
  structure: BaziNatalStructure;
}

/** 原局结构表：类别 / 关系 / 哪几柱哪几字 / 家里家外 / 隔位·生效 / 说明；没有的类别写「无」 */
export function NatalStructureTable({ structure }: NatalStructureTableProps) {
  const rows = flattenStructure(structure.groups);
  return (
    <div className="bz-scroll" data-guoxue-structure>
      <table className="bz-table bz-table--dense">
        <caption className="bz-sr">原局结构</caption>
        <colgroup>
          <col style={{ width: "15%" }} />
          <col style={{ width: "17%" }} />
          <col style={{ width: "19%" }} />
          <col style={{ width: "10%" }} />
          <col style={{ width: "15%" }} />
          <col />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">类别</th>
            <th scope="col">关系</th>
            <th scope="col">哪几柱哪几字</th>
            <th scope="col">家里 / 家外</th>
            <th scope="col">隔位 · 生效</th>
            <th scope="col">说明</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${r.groupZh}-${i}`} data-empty={r.labelZh === "无" ? "1" : undefined}>
              {r.groupStart && (
                <th scope="rowgroup" rowSpan={r.groupSize} className="bz-table__name">
                  {r.groupZh}
                  <DistinctiveTag k={r.groupKey ? `structure:${r.groupKey}` : null} />
                </th>
              )}
              <td className="bz-table__basis">{r.labelZh}</td>
              <td>{r.membersZh}</td>
              <td>{r.sideZh}</td>
              <td>{r.stateZh}</td>
              <td><MarkedText text={r.noteZh} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface WorkingsTablesProps {
  actions?: BaziWorkingAction[];
  details?: BaziWorkingDetail[];
}

/** 做功：动作一览（合 / 化 / 生 / 坐 → 我做什么 → 得什么）与逐条细看（组合、得失、病处） */
export function WorkingsTables({ actions, details }: WorkingsTablesProps) {
  return (
    <>
      {actions && actions.length > 0 && (
        <div>
          <p className="bz-caption"><span>动作一览</span><span className="bz-caption__note">合 / 化 / 生 / 坐 → 我做什么 → 得什么</span></p>
          <div className="bz-scroll">
            <table className="bz-table">
              <colgroup><col style={{ width: "10%" }} /><col style={{ width: "22%" }} /><col style={{ width: "36%" }} /><col /></colgroup>
              <thead><tr><th scope="col">动作</th><th scope="col">组合</th><th scope="col">我做什么</th><th scope="col">得什么</th></tr></thead>
              <tbody>
                {actions.map((a, i) => (
                  <tr key={`${a.comboZh}-${i}`}>
                    <th scope="row" className="bz-table__name">{a.actionZh}</th>
                    <td className="bz-table__basis">{a.comboZh}</td>
                    <td><MarkedText text={a.doZh} /></td>
                    <td><MarkedText text={a.gainZh} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {details && details.length > 0 && (
        <div>
          <p className="bz-caption"><span>逐条细看</span><span className="bz-caption__note">组合 · 得失 · 病处</span></p>
          <div className="bz-scroll">
            <table className="bz-table">
              <colgroup><col style={{ width: "14%" }} /><col style={{ width: "20%" }} /><col style={{ width: "36%" }} /><col /></colgroup>
              <thead><tr><th scope="col">名目</th><th scope="col">组合</th><th scope="col">得失</th><th scope="col">病处</th></tr></thead>
              <tbody>
                {details.map((d, i) => (
                  <tr key={`${d.nameZh}-${i}`}>
                    <th scope="row" className="bz-table__name">{d.nameZh}</th>
                    <td className="bz-table__basis">{d.comboZh}</td>
                    <td><MarkedText text={d.gainLossZh} /></td>
                    <td><MarkedText text={d.flawZh} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

export interface MonthGridTableProps {
  year: BaziMonthGridYear;
  columns: BaziGridColumn[];
}

/** 逐月三栏：每月一行，每格先列引动关系、再一句意思；没有引动写「平」；页脚列合的变动 */
export function MonthGridTable({ year, columns }: MonthGridTableProps) {
  const rows = monthGridRows(year.rows);
  const notes = rows.filter((r) => r.hiddenNotesZh?.length);
  return (
    <div className="bz-stack" data-guoxue-month-grid={year.year}>
      {year.headlineZh && <p className="bz-p"><strong>年总纲：</strong><MarkedText text={year.headlineZh} /></p>}
      <div className="bz-scroll">
        <table className="bz-table bz-table--dense">
          <caption className="bz-sr">逐月三栏</caption>
          <colgroup>
            <col style={{ width: "12%" }} />
            {columns.map((c) => <col key={c} />)}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">月</th>
              {columns.map((c) => <th key={c} scope="col">{BAZI_GRID_COLUMN_LABEL_ZH[c]}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.monthIndex} className={r.hiddenNotesZh?.length ? "bz-table__row--hl" : undefined}>
                <th scope="row" className="bz-table__name">
                  {r.ganzhi}
                  <br />
                  <span style={{ fontWeight: 400, fontSize: "0.85em" }}>{r.rangeZh}</span>
                  {r.hiddenNotesZh?.length ? <><br /><span style={{ fontSize: "0.8em" }}>合的变动</span></> : null}
                </th>
                {columns.map((c) => {
                  const cell = monthGridCellLines(r.cells[c]);
                  return (
                    <td key={c}>
                      {cell.flat ? (
                        <span style={{ color: "var(--bz-muted)" }}>平</span>
                      ) : (
                        <>
                          {cell.triggers.map((t, i) => (
                            <span key={i} className="bz-table__basis" style={{ display: "block", fontSize: "0.85em" }}>{t}</span>
                          ))}
                          {cell.textZh && <span style={{ display: "block", marginTop: 4 }}><MarkedText text={cell.textZh} /></span>}
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {notes.length > 0 && (
        <div className="bz-callout">
          <p className="bz-callout__title">合的变动</p>
          <div className="bz-callout__body">
            {notes.map((r) => (
              <p key={r.monthIndex} className="bz-p" style={{ fontSize: 13 }}>
                <strong>{r.ganzhi}月</strong>　<MarkedText text={r.hiddenNotesZh!.join("；")} />
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
