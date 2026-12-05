/**
 * 五行力量（引擎口径）：只算地支本位——月支 50、时支 48、年支 1、日支 1（取引擎常量），天干与藏干不计分。
 * 这里只把四个地支的本位权重按五行归拢，不做任何估算；天干、藏干才有的五行写「不计分」。
 */
import { BRANCH_ELEMENT } from "@shared/bazi/constants";
import { branchForceBars } from "@shared/baziReportCharts";
import type { BaziElementZh } from "@shared/baziDiagnosis";

export interface ElementBranchForce {
  element: BaziElementZh;
  /** 该五行的地支本位权重之和；没有地支落在这一行为 0 */
  weight: number;
  /** 「月支未 50」 */
  partsZh: string[];
}

const PILLAR_ZH: Record<string, string> = { year: "年", month: "月", day: "日", hour: "时" };

export function elementBranchForce(pillars: { year: string; month: string; day: string; hour: string }): ElementBranchForce[] {
  const acc: Record<BaziElementZh, ElementBranchForce> = {
    木: { element: "木", weight: 0, partsZh: [] }, 火: { element: "火", weight: 0, partsZh: [] }, 土: { element: "土", weight: 0, partsZh: [] },
    金: { element: "金", weight: 0, partsZh: [] }, 水: { element: "水", weight: 0, partsZh: [] },
  };
  const bars = branchForceBars(pillars).slice().sort((a, b) => b.weight - a.weight);
  for (const b of bars) {
    const el = (BRANCH_ELEMENT as Record<string, BaziElementZh | undefined>)[b.branch];
    if (!el) continue;
    acc[el].weight += b.weight;
    acc[el].partsZh.push(`${PILLAR_ZH[b.pillar] ?? ""}支${b.branch} ${b.weight}`);
  }
  return (["木", "火", "土", "金", "水"] as BaziElementZh[]).map((el) => acc[el]);
}

/** 表里一格：「52（月支未 50、年支戌 1、日支戌 1）」；没有地支落在这一行写「不计分」 */
export function elementForceCellZh(f: ElementBranchForce | undefined, hasAny: boolean): string {
  if (!f || !f.partsZh.length) return hasAny ? "不计分（只在天干、藏干）" : "—";
  return f.partsZh.length > 1 ? `${f.weight}（${f.partsZh.join("、")}）` : `${f.partsZh[0]!.replace(/ (\d+)$/, "")} ${f.weight}`;
}

export const ELEMENT_FORCE_HEAD_ZH = "力量（只算地支本位）";
export const ELEMENT_FORCE_NOTE_ZH = "力量只算地支本位：月支 50、时支 48、年支 1、日支 1；天干与藏干不计分。";
