/**
 * 逐月事实：月建干支与节气起止由排盘引擎 getMonthsContext(chart, year) 提供（shared/bazi/months.ts）。
 * 干支与起止一律用引擎值回填，不采信模型；关系作为事实喂给成文调用。
 */
import { HIDDEN_STEMS, getMonthsContext, harmWordZh, tenGod, type BaziChart, type Branch, type MonthContext, type Stem, type TimingOptions, type YearContext } from "../../../shared/bazi";
import { hiddenCombinesForWriter, isHiddenFromWriter, relationSetForWriter, selfCombinesForWriter } from "./structure";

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
 * 引擎照列但标不生效；这里一律剔掉，不下发给成文模型。同方一类（引擎内部识别）也剔掉，不进逐月事实。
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
      // 同方一类不下发（1.10.2 起口径调整）
      relations: relationSetForWriter({ stems: keep(m.relations.stems), branches: keep(m.relations.branches) }),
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

/**
 * 逐月事实的关系下发成文前再剔一道：同方一类（旧单恢复时的逐月事实可能还带着；1.10.2 起口径调整）；
 * 1.11.0 起另去掉空亡（void：只作内部字段）与自合、天干五合的名义五行（合不论化）。
 */
export function monthRelationsForWriter(rel: unknown): unknown {
  const r = rel as { relations?: { stems: unknown[]; branches: Array<{ type: string }> }; void?: unknown; selfCombines?: Array<{ element?: unknown }> } | null | undefined;
  if (!r || typeof r !== "object") return rel;
  const { void: _void, ...rest } = r;
  const out: Record<string, unknown> = { ...rest };
  if (Array.isArray(r.selfCombines)) out.selfCombines = selfCombinesForWriter(r.selfCombines);
  if (Array.isArray((r as { hiddenCombines?: unknown }).hiddenCombines)) out.hiddenCombines = hiddenCombinesForWriter((r as { hiddenCombines: Array<{ stemPairs?: Array<{ element?: unknown }> }> }).hiddenCombines);
  if (r.relations && Array.isArray(r.relations.branches) && Array.isArray(r.relations.stems)) out.relations = relationSetForWriter(r.relations as Parameters<typeof relationSetForWriter>[0]);
  return out;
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

// ─── 流月不单断（站长 2026-12-04 定案） ───────────────────────

/** 冲、穿、刑、破这类「不好」方向的关系（流月有这类引动时要看大运、流年是否同向） */
export const MONTH_ADVERSE_TYPES: readonly string[] = ["sixClash", "harm", "punishment", "triplePunishment", "destruction", "stemClash"];

/** 十神所属的大类（同一十神方向按大类看） */
export function tenGodGroupOf(god: string): string {
  if (god === "正财" || god === "偏财") return "财";
  if (god === "正官" || god === "七杀") return "官杀";
  if (god === "正印" || god === "偏印") return "印";
  if (god === "比肩" || god === "劫财") return "比劫";
  if (god === "食神" || god === "伤官") return "食伤";
  return god;
}

/** 当年大运（当令一半）、流年对原局的冲穿刑破：动到哪些原局字、哪些关系、哪些十神方向 */
export type YearStir = { chars: string[]; pairs: string[]; gods: string[] };

const NATAL = ["year", "month", "day", "hour"];

/** 原局某字的十神大类（天干直取，地支取本气；日干为日主） */
export function natalGodGroup(chart: BaziChart, m: { position: string; char: string; kind: "stem" | "branch" }): string {
  const dm = chart.dayMaster.stem;
  if (m.kind === "stem") return m.position === "day" ? "日主" : tenGodGroupOf(tenGod(dm, m.char as Stem));
  const main = HIDDEN_STEMS[m.char as Branch]?.[0];
  return main ? tenGodGroupOf(tenGod(dm, main)) : "";
}

/**
 * 流月不单断：当年大运（只当令那一半，引擎已标）、流年对原局起作用的冲 / 穿 / 刑 / 破（天干相冲同）、反吟，
 * 动到的原局字（位置 + 字）、关系（类型 + 两字）、十神方向（大类）。条件不成立、条件待判、运岁之间、不当令一半的不算。
 */
export function yearStirOf(chart: BaziChart, year: Pick<YearContext, "relations" | "fanyin">): YearStir {
  const out: YearStir = { chars: [], pairs: [], gods: [] };
  const add = (xs: string[], x: string) => { if (x && xs.indexOf(x) < 0) xs.push(x); };
  const scan = (r: { type: string; members: Array<{ position: unknown; char: string }>; effective?: boolean; conditionStatus?: string }, kind: "stem" | "branch") => {
    if (MONTH_ADVERSE_TYPES.indexOf(r.type) < 0 || r.effective === false || r.conditionStatus === "notMet" || r.conditionStatus === "pending") return;
    if (!r.members.some((m) => NATAL.indexOf(String(m.position)) < 0)) return;
    add(out.pairs, `${r.type}|${r.members.map((m) => m.char).sort().join("")}`);
    for (const m of r.members) {
      const pos = String(m.position);
      if (NATAL.indexOf(pos) < 0) continue;
      add(out.chars, `${pos}|${kind}|${m.char}`);
      add(out.gods, natalGodGroup(chart, { position: pos, char: m.char, kind }));
    }
  };
  for (const r of year.relations.stems) scan(r, "stem");
  for (const r of year.relations.branches) scan(r, "branch");
  for (const f of year.fanyin ?? []) {
    if (f.effective === false) continue;
    for (const m of f.members) {
      const pos = String(m.position);
      if (NATAL.indexOf(pos) < 0) continue;
      if (f.scope !== "branch") { add(out.chars, `${pos}|stem|${m.char.charAt(0)}`); add(out.gods, natalGodGroup(chart, { position: pos, char: m.char.charAt(0), kind: "stem" })); }
      if (f.scope !== "stem") { const b = m.char.charAt(m.char.length - 1); add(out.chars, `${pos}|branch|${b}`); add(out.gods, natalGodGroup(chart, { position: pos, char: b, kind: "branch" })); }
    }
  }
  return out;
}

/**
 * 流月这一条冲 / 穿 / 刑 / 破是否有大运、流年同向引动：同一原局字、同一关系（类型 + 两字），或同一十神方向（大类）。
 * 没有的，流月只记倾向，不单独断事（站长 2026-12-04 定案）。
 */
export function monthAdverseBacked(
  chart: BaziChart, stir: YearStir, rel: { type: string; members: ReadonlyArray<{ position: string; char: string; kind: "stem" | "branch" }> },
): boolean {
  if (stir.pairs.indexOf(`${rel.type}|${rel.members.map((m) => m.char).sort().join("")}`) >= 0) return true;
  for (const m of rel.members) {
    if (NATAL.indexOf(m.position) < 0) continue;
    if (stir.chars.indexOf(`${m.position}|${m.kind}|${m.char}`) >= 0) return true;
    const g = natalGodGroup(chart, m);
    if (g && g !== "日主" && stir.gods.indexOf(g) >= 0) return true;
  }
  return false;
}

/** 流月只记倾向的标注（写进逐月表的引动说法） */
export const MONTH_ONLY_TENDENCY_ZH = "（只看倾向：大运流年未同向引动）";

/**
 * 一个月里只记倾向的冲 / 穿 / 刑 / 破 / 反吟（流月与原局字之间、大运流年没有同向引动的），写成简称（如「申亥穿（害）：流月申—月支亥」）。
 */
export function monthTendencyOnlyLabels(chart: BaziChart, stir: YearStir, fact: BaziMonthFact): string[] {
  const r = (fact.relations ?? {}) as { relations?: { stems?: Array<{ type: string; members: Array<{ position: unknown; char: string }>; effective?: boolean; conditionStatus?: string }>; branches?: Array<{ type: string; members: Array<{ position: unknown; char: string }>; effective?: boolean; conditionStatus?: string }> } };
  const out: string[] = [];
  const POS_ZH: Record<string, string> = { year: "年", month: "月", day: "日", hour: "时", monthFlow: "流月" };
  const scan = (list: Array<{ type: string; members: Array<{ position: unknown; char: string }>; effective?: boolean; conditionStatus?: string }> | undefined, kind: "stem" | "branch") => {
    for (const x of list ?? []) {
      if (MONTH_ADVERSE_TYPES.indexOf(x.type) < 0 || x.effective === false || x.conditionStatus === "notMet") continue;
      const ms = x.members.map((m) => ({ position: String(m.position), char: m.char, kind }));
      if (!ms.some((m) => m.position === "monthFlow") || !ms.some((m) => NATAL.indexOf(m.position) >= 0)) continue;
      if (monthAdverseBacked(chart, stir, { type: x.type, members: ms })) continue;
      const word = x.type === "harm" ? (ms.length === 2 ? harmWordZh(ms[0]!.char, ms[1]!.char) : "穿") : x.type === "destruction" ? "破" : x.type === "sixClash" || x.type === "stemClash" ? "冲" : "刑";
      out.push(`${ms.map((m) => m.char).join("")}${word}：${ms.map((m) => `${POS_ZH[m.position] ?? m.position}${kind === "stem" ? "干" : "支"}${m.char}`).join("—")}`);
    }
  };
  scan(r.relations?.stems, "stem");
  scan(r.relations?.branches, "branch");
  return out;
}
