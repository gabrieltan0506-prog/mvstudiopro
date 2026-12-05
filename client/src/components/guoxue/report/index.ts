/**
 * 「命理细断」报告组件库：结果页与 PDF 导出共用。
 * 用法：<BaziReportTheme palette={frame.palette}> 包住若干 <ReportPage>，页内放各版块组件。
 * ReportDemo（开发预览）不从这里导出，避免进正式包。
 */
export { BaziReportTheme, useBaziPaletteTokens, type BaziReportThemeProps } from "./BaziReportTheme";
export { ReportPage, SectionHeader, type ReportPageProps, type SectionHeaderProps } from "./ReportPage";
export { ReportCover, CoverArt, type ReportCoverProps } from "./ReportCover";
export {
  AdminOnlyBlock,
  Callout,
  Highlight,
  ImageryCards,
  InsideOutside,
  KeyLineBar,
  LevelLegend,
  PaletteCard,
  ReportTable,
  WarningBlock,
  WindowCards,
  type AdminOnlyBlockProps,
  type CalloutProps,
  type ImageryCardsProps,
  type InsideOutsideProps,
  type KeyLineBarProps,
  type LevelLegendProps,
  type PaletteCardProps,
  type ReportTableProps,
  type WarningBlockProps,
  type WindowCardsProps,
} from "./blocks";
export {
  CrossMatrix,
  MonthStrip,
  MonthTable,
  YearScoreBars,
  type CrossMatrixProps,
  type MonthStripProps,
  type MonthTableProps,
  type YearScoreBarsProps,
} from "./charts";
export {
  BAZI_ELEMENT_DEFAULT_TEMPLATE,
  BAZI_LEVEL_LABEL_ZH,
  BAZI_LEVELS,
  BAZI_NEUTRAL_TEMPLATE_ID,
  BAZI_PALETTE_ORDER,
  BAZI_PALETTES,
  contrastRatio,
  paletteCssVars,
  resolveBaziPalette,
  type BaziLevelColor,
  type BaziPaletteTokens,
} from "./palettes";
export { ContactCard, TimingPoints, type ContactCardProps, type ContactService, type TimingPointsProps } from "./timing";
export { flattenStructure, formatTimingDates, monthGridCellLines, toRoman, yearZh } from "./layout";
export { MonthGridTable, NatalStructureTable, WorkingsTables, type MonthGridTableProps, type NatalStructureTableProps, type WorkingsTablesProps } from "./structure";
export { InsideOutsideBody, KeyText, PointsBody, WorkingsBody } from "./threePages";
export { BaziAdminViewContext, DistinctiveNote, DistinctiveTag, MarkedText, NextHint, OriginUseCards, RemedyHint, SourceGuardBody, hasWarnMark, originUseCardsOf } from "./marked";
export { baziGood, baziWarn, hasBaziMarks, markedSegments, markedSentences, parseBaziMarks, stripBaziMarks, type BaziMarkKind, type BaziMarkSegment } from "./marks";
export { buildSourceGuardSvg, sourceGuardCellZh, sourceGuardEffectKind } from "./sourceGuardSvg";
export { BAZI_ELEMENTS_ZH, baziPairTemplateId } from "./palettes";
