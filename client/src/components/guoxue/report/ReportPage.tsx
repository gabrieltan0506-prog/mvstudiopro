import { BAZI_DISTINCTIVE_LABEL_ZH, isBaziDistinctive } from "@shared/baziDiagnosis";
import type { ReactNode } from "react";
import { BaziReportTheme, useBaziPaletteTokens } from "./BaziReportTheme";
import { padPageNumber, toRoman } from "./layout";

export interface ReportPageProps {
  /** 页码（右下角，补两位）；不传不显示 */
  pageNo?: number | string;
  /** 页脚左侧节名，如「财运 · 二〇二七逐月」 */
  footerZh?: string;
  children?: ReactNode;
  /** 半透明底纹（默认开） */
  watermark?: boolean;
  className?: string;
}

/** 底纹：抽象印框，极淡，不抢正文 */
function PageWatermark() {
  return (
    <svg viewBox="0 0 400 400" aria-hidden="true" focusable="false">
      <g fill="none" style={{ stroke: "var(--bz-primary)" }} strokeWidth="6" strokeLinecap="round">
        <rect x="20" y="20" width="360" height="360" rx="10" />
        <rect x="44" y="44" width="312" height="312" rx="4" strokeWidth="3" />
        <path d="M200 92 L236 150 L200 208 L164 150 Z" strokeWidth="4" />
        <path d="M92 120 H150 M250 120 H308" strokeWidth="4" />
        <path d="M110 190 q-8 26 0 52 t0 52 M170 230 q-8 24 0 48 t0 48 M230 230 q8 24 0 48 t0 48 M290 190 q8 26 0 52 t0 52" strokeWidth="4" />
        <circle cx="110" cy="182" r="7" strokeWidth="3" />
        <circle cx="290" cy="182" r="7" strokeWidth="3" />
      </g>
    </svg>
  );
}

/**
 * A4 竖幅页框：左缘深→浅竖色带、内侧细边框、页脚节名与页码。
 * 屏幕上按 210:297 自适应宽度（最宽 210mm），窄屏改流式；打印时每页一张。
 * 不在 <BaziReportTheme> 里时自动套中性模板，保证配色未到时也能出页。
 */
export function ReportPage({ pageNo, footerZh, children, watermark = true, className }: ReportPageProps) {
  const tokens = useBaziPaletteTokens();
  const page = (
    <section className={className ? `bz-page ${className}` : "bz-page"} data-bz-page={pageNo ?? ""}>
      <div className="bz-page__band" aria-hidden="true" />
      <div className="bz-page__frame">
        {watermark && (
          <div className="bz-page__wm" aria-hidden="true">
            <PageWatermark />
          </div>
        )}
        <div className="bz-page__body">{children}</div>
        {(footerZh || pageNo !== undefined) && (
          <footer className="bz-page__foot">
            <span>{footerZh}</span>
            <span>{padPageNumber(pageNo)}</span>
          </footer>
        )}
      </div>
    </section>
  );
  return tokens ? page : <BaziReportTheme>{page}</BaziReportTheme>;
}

export interface SectionHeaderProps {
  /** 节号：数字自动转罗马数字，字符串原样显示 */
  index?: string | number;
  titleZh: ReactNode;
  /** 右侧小号字距标签，如「WEALTH 2027 — 2031」 */
  noteZh?: string;
  /** 这一节在「特有」表里的 key（节的 kind）；在表里才出小标签 */
  distinctiveKey?: string;
}

/** 页眉：罗马数字 + 宋体大标题 + 右侧字距标签 + 细横线 */
export function SectionHeader({ index, titleZh, noteZh, distinctiveKey }: SectionHeaderProps) {
  const idx = typeof index === "number" ? toRoman(index) : index;
  return (
    <header className="bz-sh">
      {idx !== undefined && idx !== "" && <span className="bz-sh__idx">{idx}</span>}
      <h2 className="bz-sh__title">{titleZh}{distinctiveKey && isBaziDistinctive(distinctiveKey) && <span className="bz-tf" data-bz-tf={distinctiveKey}>{BAZI_DISTINCTIVE_LABEL_ZH}</span>}</h2>
      {noteZh && <span className="bz-sh__note">{noteZh}</span>}
    </header>
  );
}
