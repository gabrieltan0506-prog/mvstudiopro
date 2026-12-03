import { createContext, useContext, useMemo, type CSSProperties, type ReactNode } from "react";
import type { BaziReportPalette } from "@shared/baziDiagnosis";
import { BAZI_PALETTES, paletteCssVars, resolveBaziPalette, type BaziPaletteTokens } from "./palettes";
import "./report.css";

const BaziPaletteContext = createContext<BaziPaletteTokens | null>(null);

/** 当前报告的配色 tokens；不在 <BaziReportTheme> 里时为 null */
export function useBaziPaletteTokens(): BaziPaletteTokens | null {
  return useContext(BaziPaletteContext);
}

export interface BaziReportThemeProps {
  /** 服务端给的配色（五行 + 模板号）；缺省用中性模板 */
  palette?: BaziReportPalette;
  /** 强制用某套模板（开发预览 / 站长后台换色用），优先于 palette.templateId */
  templateId?: string;
  className?: string;
  children?: ReactNode;
}

/**
 * 把配色 tokens 挂成 --bz-* CSS 变量；里面的报告组件只读变量。
 * 容器本身不画底色（底色在每个 ReportPage 上），所以页与页之间仍是站点背景。
 */
export function BaziReportTheme({ palette, templateId, className, children }: BaziReportThemeProps) {
  const tokens = useMemo(() => {
    if (templateId && BAZI_PALETTES[templateId]) return BAZI_PALETTES[templateId]!;
    return resolveBaziPalette(palette);
  }, [palette, templateId]);
  const style = useMemo(() => paletteCssVars(tokens) as CSSProperties, [tokens]);
  return (
    <BaziPaletteContext.Provider value={tokens}>
      <div className={className ? `bz-theme ${className}` : "bz-theme"} style={style} data-bz-template={tokens.templateId}>
        {children}
      </div>
    </BaziPaletteContext.Provider>
  );
}
