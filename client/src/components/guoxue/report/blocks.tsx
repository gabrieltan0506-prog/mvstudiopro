import type { CSSProperties, ReactNode } from "react";
import type { BaziImageryCard, BaziInsideOutside, BaziLevel, BaziReportPalette, BaziReportTableRow, BaziWarning } from "@shared/baziDiagnosis";
import { BAZI_LEVEL_LABEL_ZH, resolveBaziPalette } from "./palettes";
import { useBaziPaletteTokens } from "./BaziReportTheme";
import { cardRowSizes } from "./layout";
import { MarkedText } from "./marked";
import { stripBaziMarks } from "./marks";

const v = (name: string) => `var(--bz-${name})`;

/** 把一组东西按 cardRowSizes 切成几行网格 */
function CardRows<T>({ items, max = 3, render }: { items: readonly T[]; max?: number; render: (item: T, i: number) => ReactNode }) {
  const sizes = cardRowSizes(items.length, max);
  let start = 0;
  return (
    <div className="bz-cards">
      {sizes.map((n, r) => {
        const slice = items.slice(start, start + n);
        const offset = start;
        start += n;
        return (
          <div key={r} className="bz-cards__row" style={{ "--bz-cols": n } as CSSProperties}>
            {slice.map((it, i) => render(it, offset + i))}
          </div>
        );
      })}
    </div>
  );
}

// ───────────── 取象卡片 ─────────────

export interface ImageryCardsProps {
  cards: BaziImageryCard[];
  /** 每行最多几张（默认 3；4 张时自动一行四张） */
  maxPerRow?: number;
}

/** 取象卡片：顶边一条色线的白卡。小字是象名，宋体标题是对应的字与十神。 */
export function ImageryCards({ cards, maxPerRow = 3 }: ImageryCardsProps) {
  if (!cards.length) return null;
  return (
    <CardRows
      items={cards}
      max={maxPerRow}
      render={(c, i) => (
        <article key={`${c.nameZh}-${i}`} className="bz-card">
          <p className="bz-card__label">{c.nameZh}</p>
          <h3 className="bz-card__title">{c.basisZh}</h3>
          <p className="bz-card__text"><MarkedText text={c.textZh} /></p>
        </article>
      )}
    />
  );
}

// ───────────── 承载色卡（带色票） ─────────────

export interface PaletteCardProps {
  palette: BaziReportPalette;
  /** 卡片小字，默认「承载色」；命主手选封面色调时为「封面色调」 */
  labelZh?: string;
}

/** 「承载色」卡：这张盘靠哪一行承载财官（盲派不取喜用神）+ 理由 + 本报告配色的色票（色票只示意，不写色值） */
export function PaletteCard({ palette, labelZh = palette.chosenBy === "user" ? "封面色调" : "承载色" }: PaletteCardProps) {
  const tokens = useBaziPaletteTokens() ?? resolveBaziPalette(palette);
  const title = `${palette.element}${palette.accentElement ? ` · ${palette.accentElement}` : ""}为主`;
  const swatches: [string, string][] = [
    ["主色", tokens.primary],
    ["辅色", tokens.secondary],
    ["底色", tokens.primarySoft],
    ["点缀", tokens.accent],
  ];
  return (
    <article className="bz-card" data-bz-palette-card>
      <p className="bz-card__label">{labelZh}</p>
      <h3 className="bz-card__title">{title}</h3>
      <p className="bz-card__text"><MarkedText text={palette.reasonZh} /></p>
      <ul className="bz-swatches" aria-label={`本报告配色：${tokens.nameZh}`}>
        {swatches.map(([name, color]) => (
          <li key={name}>
            <i style={{ background: color }} aria-hidden="true" />
            {name}
          </li>
        ))}
      </ul>
    </article>
  );
}

// ───────────── 三列说明表 ─────────────

export interface ReportTableProps {
  rows: BaziReportTableRow[];
  /** 三列列名，默认「名目 / 组合 / 说明」 */
  columnsZh?: [string, string, string];
  /** 表上方小标题，如「旺点」 */
  captionZh?: string;
  /** 小标题旁的弱化说明，如「全局成势之物」 */
  captionNoteZh?: string;
  /** 需要加浅底的行（下标） */
  highlightRows?: number[];
}

/** 深色表头的三列说明表（旺点、贵点、做功通用） */
export function ReportTable({ rows, columnsZh = ["名目", "组合", "说明"], captionZh, captionNoteZh, highlightRows }: ReportTableProps) {
  if (!rows.length) return null;
  const hl = new Set(highlightRows ?? []);
  return (
    <div>
      {captionZh && (
        <p className="bz-caption">
          <span>{captionZh}</span>
          {captionNoteZh && <span className="bz-caption__note">{captionNoteZh}</span>}
        </p>
      )}
      <div className="bz-scroll">
        <table className="bz-table">
          {captionZh && <caption className="bz-sr">{captionZh}</caption>}
          <colgroup>
            <col style={{ width: "17%" }} />
            <col style={{ width: "26%" }} />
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
            {rows.map((r, i) => (
              <tr key={`${r.nameZh}-${i}`} className={hl.has(i) ? "bz-table__row--hl" : undefined}>
                <th scope="row" className="bz-table__name">
                  {r.nameZh}
                </th>
                <td className="bz-table__basis">{r.basisZh}</td>
                <td><MarkedText text={r.textZh} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ───────────── 总纲条 / 提示框 / 荧光底 ─────────────

export interface KeyLineBarProps {
  children: ReactNode;
  /** 条尾小号字距注记，如「取象 · 寅午戌」 */
  noteZh?: string;
}

/** 深色通栏总纲条 */
export function KeyLineBar({ children, noteZh }: KeyLineBarProps) {
  return (
    <p className="bz-keyline">
      {children}
      {noteZh && <span className="bz-keyline__note">{noteZh}</span>}
    </p>
  );
}

export interface CalloutProps {
  /** 小标题，如「眼前 · 二〇二六年十二月」「说明」 */
  titleZh?: string;
  children: ReactNode;
}

/** 浅金底提示框 */
export function Callout({ titleZh, children }: CalloutProps) {
  return (
    <aside className="bz-callout">
      {titleZh && <p className="bz-callout__title">{titleZh}</p>}
      <div className="bz-callout__body">{children}</div>
    </aside>
  );
}

/** 正文里的重点句：浅色荧光底 */
export function Highlight({ children }: { children: ReactNode }) {
  return <mark className="bz-hl">{children}</mark>;
}

// ───────────── 图例 ─────────────

export interface LevelLegendProps {
  levels: readonly BaziLevel[];
  labelsZh?: Partial<Record<BaziLevel, string>>;
}

export function LevelLegend({ levels, labelsZh }: LevelLegendProps) {
  if (!levels.length) return null;
  return (
    <ul className="bz-legend" aria-label="图例">
      {levels.map((lv) => (
        <li key={lv}>
          <i style={{ background: v(lv) }} aria-hidden="true" />
          {labelsZh?.[lv] ?? BAZI_LEVEL_LABEL_ZH[lv]}
        </li>
      ))}
    </ul>
  );
}

// ───────────── 窗口卡 ─────────────

export interface WindowCardsProps {
  windows: { labelZh: string; whenZh: string; textZh: string }[];
}

/** 窗口卡三连：「可收的口 / 要守的口 / 可缓的口」 */
export function WindowCards({ windows }: WindowCardsProps) {
  if (!windows.length) return null;
  return (
    <CardRows
      items={windows}
      render={(w, i) => (
        <article key={`${w.labelZh}-${i}`} className="bz-card">
          <p className="bz-card__label">{w.labelZh}</p>
          <h3 className="bz-card__title bz-card__title--lg">{w.whenZh}</h3>
          <p className="bz-card__text"><MarkedText text={w.textZh} /></p>
        </article>
      )}
    />
  );
}

// ───────────── 家里 · 家外 ─────────────

/** 「日 庚辰 · 时 丁亥」按「·」分段，段内不断行，避免「时 / 丁亥」被拆开 */
function Unbroken({ text }: { text: string }) {
  const parts = text.split(/\s*[·・]\s*/).filter(Boolean);
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && " · "}
          <span style={{ whiteSpace: "nowrap" }}>{p}</span>
        </span>
      ))}
    </>
  );
}

export interface InsideOutsideProps {
  data: BaziInsideOutside;
  insideLabelZh?: string;
  outsideLabelZh?: string;
  /** 总纲条尾注，默认「家里家外 · 做功路径」 */
  summaryNoteZh?: string;
}

/** 左右两栏（家里 / 家外）夹中间往来栏，底部一条总纲 */
export function InsideOutside({ data, insideLabelZh = "家里", outsideLabelZh = "家外", summaryNoteZh = "家里家外 · 做功路径" }: InsideOutsideProps) {
  return (
    <div className="bz-stack">
      <div className="bz-io">
        <section className="bz-io__side" aria-label={insideLabelZh}>
          <p className="bz-card__label">{insideLabelZh}</p>
          <h3 className="bz-io__basis">
            <Unbroken text={data.insideZh.basisZh} />
          </h3>
          <p className="bz-io__text"><MarkedText text={data.insideZh.textZh} /></p>
        </section>
        <dl className="bz-io__mid" aria-label="两边之间的往来">
          {data.flows.map((f, i) => (
            <div key={`${f.nameZh}-${i}`} className="bz-io__flow">
              <dt>
                {f.nameZh}
                {f.basisZh && <small>{f.basisZh}</small>}
              </dt>
              <dd><MarkedText text={f.textZh} /></dd>
            </div>
          ))}
        </dl>
        <section className="bz-io__side" aria-label={outsideLabelZh}>
          <p className="bz-card__label">{outsideLabelZh}</p>
          <h3 className="bz-io__basis">
            <Unbroken text={data.outsideZh.basisZh} />
          </h3>
          <p className="bz-io__text"><MarkedText text={data.outsideZh.textZh} /></p>
        </section>
      </div>
      {data.summaryZh && <KeyLineBar noteZh={summaryNoteZh}><MarkedText text={data.summaryZh} /></KeyLineBar>}
    </div>
  );
}

// ───────────── 警示 ─────────────

export interface WarningBlockProps {
  warning: BaziWarning;
}

/** 警示：哪方面 / 大约何时 / 怎么防，三行固定结构。醒目但不吓人：浅底、细边、一枚小印。 */
export function WarningBlock({ warning }: WarningBlockProps) {
  return (
    <section className="bz-warn" role="note" aria-label={`提醒：${stripBaziMarks(warning.areaZh)}`} data-bz-warning={warning.topic}>
      <div className="bz-warn__head">
        <span className="bz-warn__seal" aria-hidden="true">
          慎
        </span>
        <p className="bz-warn__title">提醒 · {stripBaziMarks(warning.areaZh)}</p>
      </div>
      <dl className="bz-warn__rows">
        <div>
          <dt>哪方面</dt>
          <dd><MarkedText text={warning.textZh} /></dd>
        </div>
        <div>
          <dt>大约何时</dt>
          <dd><MarkedText text={warning.periodZh} /></dd>
        </div>
        <div>
          <dt>怎么防</dt>
          <dd><MarkedText text={warning.preventionZh} /></dd>
        </div>
      </dl>
    </section>
  );
}

// ───────────── 仅站长可见 ─────────────

export interface AdminOnlyBlockProps {
  items: string[];
  titleZh?: string;
}

/** 站长专属内容。调用方负责只在管理员结果里渲染；这里只管醒目标记。 */
export function AdminOnlyBlock({ items, titleZh }: AdminOnlyBlockProps) {
  if (!items.length) return null;
  return (
    <aside className="bz-admin" data-bz-admin-only>
      <span className="bz-admin__badge">仅站长可见</span>
      {titleZh && <p className="bz-admin__title">{titleZh}</p>}
      {items.map((line, i) => (
        <p key={i}><MarkedText text={line} /></p>
      ))}
    </aside>
  );
}
