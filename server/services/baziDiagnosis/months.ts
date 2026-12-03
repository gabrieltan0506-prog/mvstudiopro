/**
 * 逐月事实：月建干支与节气起止由排盘引擎 getMonthsContext(chart, year) 提供（shared/bazi/months.ts）。
 * 干支与起止一律用引擎值回填，不采信模型；关系作为事实喂给成文调用。
 */
import { getMonthsContext, type BaziChart, type MonthContext, type TimingOptions } from "../../../shared/bazi";
import { isHiddenFromWriter } from "./structure";

export type BaziMonthFact = {
  /** 干支年内序号：1 = 寅月 … 12 = 丑月 */
  monthIndex: number;
  /** 月建干支 */
  ganzhi: string;
  /** 起止（节气交接，北京日期），如「4/5–5/5」 */
  rangeZh: string;
  /** 该月与原局 / 大运 / 流年的关系（引擎值，给成文当事实） */
  relations: unknown;
};

export type BaziMonthsProvider = (chart: BaziChart, year: number, timing?: TimingOptions) => BaziMonthFact[] | Promise<BaziMonthFact[]>;

/**
 * 引擎流月上下文 → 逐月事实。运岁之间不作用、大运自合、大运当月不当令那一半（天干管前五年、地支管后五年）的关系
 * 引擎照列但标不生效；这里一律剔掉，不下发给成文模型。
 */
export function monthFactFromContext(m: MonthContext): BaziMonthFact {
  const keep = <T extends { ineffectiveReason?: string }>(xs: readonly T[] | undefined): T[] => (xs ?? []).filter((x) => !isHiddenFromWriter(x));
  return {
    monthIndex: m.monthNo,
    ganzhi: m.monthFlow.ganzhi,
    rangeZh: m.rangeLabel,
    relations: {
      monthTenGod: m.monthFlow.stemTenGod,
      isTransitionMonth: m.isTransitionMonth,
      relations: { stems: keep(m.relations.stems), branches: keep(m.relations.branches) },
      tombs: m.tombs,
      luRen: m.luRen,
      void: m.void,
      hiddenCombines: keep(m.hiddenCombines),
      selfCombines: keep(m.selfCombines),
      fuyin: keep(m.fuyin),
      fanyin: keep(m.fanyin),
      tombMoves: tombMovesOf(m),
    },
  };
}

/** 本月流月之字对各库的开 / 闭 / 动（只列流月这一层引起、且按距离起作用的；给逐月三栏与成文当事实） */
export type BaziTombMove = {
  position: string;
  branch: string;
  effect: "open" | "close" | "stir";
  /** 引起的关系（sixClash / punishment / sixCombine …） */
  relation: string;
  by: { position: string; char: string }[];
  /** 库中所藏之干及十神 */
  hiddenStems: { stem: string; tenGod: string | null }[];
};

export function tombMovesOf(m: Pick<MonthContext, "tombStates">): BaziTombMove[] {
  const layers = m.tombStates ?? [];
  const last = layers.length ? layers[layers.length - 1]! : null;
  if (!last) return [];
  const out: BaziTombMove[] = [];
  for (const t of last.tombs) {
    for (const c of t.causes) {
      if (c.layer !== "monthFlow" || !c.effective) continue;
      if (c.effect !== "open" && c.effect !== "close" && c.effect !== "stir") continue;
      out.push({
        position: String(t.position), branch: t.branch, effect: c.effect, relation: c.relation,
        by: c.by.map((b) => ({ position: String(b.position), char: b.char })),
        hiddenStems: t.hiddenStems.map((h) => ({ stem: h.stem, tenGod: h.tenGod })),
      });
    }
  }
  return out;
}

/** 真实提供者：须恰好 12 个月、monthNo 1–12 各一。 */
export const engineMonthsProvider: BaziMonthsProvider = (chart, year, timing) => {
  const list = getMonthsContext(chart, year, timing).map(monthFactFromContext);
  const idx = new Set(list.map((m) => m.monthIndex));
  if (list.length !== 12 || idx.size !== 12) throw new Error(`逐月事实不全：${year} 年 ${list.length} 条`);
  return list;
};
