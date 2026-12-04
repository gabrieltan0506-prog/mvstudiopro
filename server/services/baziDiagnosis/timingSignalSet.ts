/**
 * 应期时间点的信号集（G1：时间点打分改信号集，并补引擎兜底）。
 *
 * 只用引擎 1.5.0 的确定性信号（shared/bazi/timingSignals.ts 的 timingSignalsOf）与规则层的主题星宫表（topicStarCharsOf、
 * DEFAULT_TOPIC_PALACES），不含规则断语。这里做三件事：
 *   1. 归栏：信号的目标字是某勾选项的主题星或该项的宫位，才算这一项的（一个信号可落到多项）；
 *   2. 打分：同一结构层（库动 / 宫动 / 星动 / 岁运互动）只取该层最高的一个信号，各层相加（防止「数关系个数」）；
 *      规则层候选自带的互证层数另按 ruleLayer 计。大运整十年到位、跨层成局补齐不计分，只作阶段门（gateOf）。
 *   3. 兜底文案：按信号类型与勾选项生成中性说法（TIMING_SIGNAL_EVENT_ZH，集中维护）。
 *
 * 来源性质：
 * - 权重与门槛：工程常数（engineering），初值按 2026-12-03 考题台各信号 lift 的排序设，再用考题台调参半定，待复核；不是师门原法。
 * - 把冲刑开库、冲日支 / 月支、两两刑、反吟、交运年当作应期信号，几层互证才出点：外部来源、待确认（pendingVideo）。
 * - 开库分位置（引擎 1.8.0 起缺省，站长 2026-12-04 定案）：家里（日、时支）的库刑冲即开不看力量；外面（年、月支）的库力量不够不开，
 *   比不出来降权；原局已成三合全局的库岁运冲刑开不了。
 * - 交运前后（引擎 1.8.0 起含交运前一年，下一步运将到；权重与交运当年、次年相同，站长 2026-12-04 定案）。
 * - 大运与流年（流月）之间干支不互相作用（引擎 1.8.0 起，站长 2026-12-04 定案）：本模块的信号都是岁运对原局，不计运岁之间的冲刑合。
 * - 大运分前后五年（负责人确认，1.6.0 起）：阶段门只看当令的那一半（前五年运干、后五年运支，干转支之年两半都看）；喜忌不做通用判定（负责人定案）。
 */
import {
  BRANCH_CLASHES,
  BRANCH_SIX_COMBINES,
  STEM_CLASHES,
  STEM_COMBINES,
  getTimingContext,
  monthSpanOf,
  timingSignalsOf,
  type BaziBasis,
  type BaziChart,
  type PillarName,
  type TimingChart,
  type TimingOptions,
  type TimingSignal,
} from "../../../shared/bazi";
import type { BaziTopic } from "../../../shared/baziDiagnosis";
import { DEFAULT_TOPIC_PALACES, DEFAULT_TOPIC_STARS, natalCharIsTopicStar, topicStarCharsOf } from "../../../shared/baziRules/matcher";

// ─── 常量表（集中维护） ─────────────────────────────────────

/** 信号 id：引擎六类 + 合成层自算的「流年天干冲合主题星天干」 */
export type TopicSignalId = "tombOpen" | "clashDay" | "clashMonth" | "pairPunish" | "fanyin" | "luckTransition" | "stemTopic";
/** 结构层：库动 / 宫动 / 星动 / 岁运互动 */
export type TopicSignalLayer = "tomb" | "palace" | "star" | "luckShift";

/**
 * 时间点打分权重（engineering）。
 * 初值按 2026-12-03 考题台 lift 排序（开库 1.46 > 冲日支 1.46 ≈ 冲月支 1.42 ≈ 两两刑 1.43 > 交运年 1.36 > 反吟 1.31（样本少）> 天干冲合主题星 1.24）；
 * 最终值由考题台调参半（命例 id 末位奇数）定，验收半（偶数）只验收，见交付记录。待复核。
 */
export const TIMING_SIGNAL_WEIGHTS = {
  /** 冲刑开原局墓库，力量判定开库方占优 */
  tombOpen: 3,
  /** 冲刑开外面的库但力量比不出来（降权开）；家里的库不看力量、字出来使墓变库不论力量，按 tombOpen 计 */
  tombOpenDowngraded: 2,
  clashDay: 2,
  clashMonth: 2,
  pairPunish: 2,
  luckTransition: 2,
  stemTopic: 2,
  fanyin: 1,
  /** 冲太岁（流年与年柱反吟，流年支冲年支）且年支不是该项主题星：力量小，不作重大应事，不计分、不计层（站长 2026-12-04 定案） */
  taiSuiMinor: 0,
  /** 规则层候选自带的每一层互证 */
  ruleLayer: 1,
};
export type TimingSignalWeights = typeof TIMING_SIGNAL_WEIGHTS;

/** 引擎兜底的门槛（engineering） */
export const TIMING_FALLBACK_RULES = {
  /** 同一年同一项至少几类不同结构层（岁运互动算一层，但不能单独成点） */
  minLayers: 2,
  /** 规则层的线索级命中（grade = clue）可顶一层 */
  clueCountsAsLayer: true,
  /** 「两类」按结构层（layer）还是按信号 id（signal）数；layer 更保守 */
  distinctBy: "layer" as "layer" | "signal",
  /** 排序时到月的点排在只到年的点之前（再按分数）；false = 先按分数 */
  monthFirst: true,
};
export type TimingFallbackRules = typeof TIMING_FALLBACK_RULES;

export const TIMING_SIGNAL_SET_BASIS: { weights: BaziBasis; signals: BaziBasis; fallback: BaziBasis } = {
  weights: { source: "engineering", refs: [], pendingVideo: false, noteZh: "打分权重按考题台 lift 排序设初值、考题台调参半定终值；工程常数，待复核，不是师门原法" },
  signals: { source: "external-B", refs: [], pendingVideo: true, noteZh: "冲刑开库、冲日支 / 月支、两两刑、反吟、交运年、流年天干冲合主题星作应期信号，同层只取一个、几层互证出点：外部来源、待确认" },
  fallback: { source: "engineering", refs: [], pendingVideo: true, noteZh: "规则层无候选时用信号直接合成：同年同项两层互证（或一层加规则层线索）才出点；外部来源、待确认" },
};

export type TimingSignalTuning = { weights?: Partial<TimingSignalWeights>; fallback?: Partial<TimingFallbackRules> };

/** 兜底事件文字的类型 */
export type SignalEventKind = "palace" | "star" | "stemCombine" | "stemClash" | "tombGain" | "tombLoss" | "shift";

/**
 * 兜底事件文案（简体、口语、中性，不带保证性或分级说法）。shift = 交运年加上星 / 宫被引动。
 * 改文案只改这里；测试会检查不含 BAZI_TIMING_DISALLOWED_RE 的词。
 */
export const TIMING_SIGNAL_EVENT_ZH: Record<BaziTopic, Partial<Record<SignalEventKind, string>> & { palace: string; star: string }> = {
  relationship: {
    palace: "感情或婚姻上可能有变动",
    star: "感情上可能有人或事牵动",
    stemCombine: "感情上可能有新的来往",
    stemClash: "感情上留意摩擦",
    tombGain: "感情上可能有新的进展",
    tombLoss: "感情上留意聚散",
    shift: "感情或婚姻状况可能有转折",
  },
  wealth: {
    palace: "钱财上可能有进出",
    star: "钱财上可能有进出",
    stemCombine: "可能有进钱的机会",
    stemClash: "钱财上留意开销或纠纷",
    tombGain: "可能有一笔钱进来",
    tombLoss: "留意破财",
  },
  career: {
    palace: "工作环境可能有变动",
    star: "工作上可能有新的安排",
    stemCombine: "工作上可能有新的机会",
    stemClash: "工作上留意压力或冲突",
    tombGain: "工作上可能有成果",
    tombLoss: "工作上留意受阻",
    shift: "工作上可能有调动",
  },
  health: {
    palace: "身体上留意，作息要稳",
    star: "身体上留意，作息要稳",
    stemCombine: "身体上留意，作息要稳",
    stemClash: "留意磕碰和小伤",
    tombGain: "身体状况可能有变化",
    tombLoss: "留意伤病",
  },
  elders: {
    palace: "长辈或家里老人可能有事",
    star: "长辈的身体或境况可能有变化",
    stemCombine: "长辈方面可能有往来或安排",
    stemClash: "留意长辈的身体",
    tombGain: "长辈方面可能有家事安排",
    tombLoss: "留意长辈的身体",
  },
  children: {
    palace: "子女方面可能有动静",
    star: "子女方面可能有变化",
    stemCombine: "子女方面可能有喜事",
    stemClash: "留意子女的状况",
    tombGain: "子女方面可能有喜事",
    tombLoss: "留意子女的状况",
  },
};

// ─── 类型 ────────────────────────────────────────────────

export interface TopicSignal {
  id: TopicSignalId;
  layer: TopicSignalLayer;
  /** 本信号的分（已按降权取值） */
  weight: number;
  /** 出自流年还是流月 */
  flow: "annual" | "monthFlow";
  /** 被作用的原局字（交运无） */
  target: { position: PillarName; kind: "stem" | "branch"; char: string } | null;
  /** 同类信号键（取月时看流月是否再现同类信号）：id|柱位|干支 */
  key: string;
  /** 给用户看的原因（哪一层的哪个字动了哪个字） */
  reasonZh: string;
  /** 引擎原文（存档） */
  evidenceZh: string;
  /** 开库：力量不占优或判不了，降权 */
  downgraded?: boolean;
  /** 开库详情（存档用） */
  tomb?: { position: PillarName; branch: string; holds: string[]; force: "pass" | "fail" | "undetermined" | null; polarity: "做功" | "破" | null; robWealthOutside: boolean | null; via: string };
  /** 天干冲 / 合 */
  stemRelation?: "clash" | "combine";
  /** 交运这类不指向具体字的信号：可计层、计分，不能单独成点 */
  global?: boolean;
  /** 力量小（冲太岁，年支不是该项主题星）：只存档，不计分、不计层、不作主信号（1.9.0 起） */
  minor?: boolean;
}

export interface SignalScore {
  score: number;
  /** 计分的结构层（同层取最高） */
  layers: TopicSignalLayer[];
  /** 各层取的是哪个信号、几分 */
  parts: Array<{ layer: TopicSignalLayer; id: TopicSignalId; weight: number }>;
}

/** 阶段门：当年大运当令的那一半是否承接该项（到位 / 冲合主题星宫）；未起运或无大运为判不了 */
export type StageGate = { state: true | false | "undetermined"; evidenceZh: string[] };

/** 当令部分的口语说法（这步运的前五年 / 后五年） */
export function luckPartsZh(parts: ReadonlyArray<"stem" | "branch">): string {
  if (parts.length === 1) return parts[0] === "stem" ? "前五年" : "后五年";
  return "";
}

// ─── 工具 ────────────────────────────────────────────────

const POS_ZH: Record<string, string> = { year: "年", month: "月", day: "日", hour: "时" };
const SECTION_TOPICS: readonly BaziTopic[] = ["relationship", "wealth", "career", "health", "elders", "children"];
const PALACE_NAME_ZH: Partial<Record<BaziTopic, string>> = { relationship: "夫妻宫", children: "子女宫", elders: "父母宫", career: "事业宫", health: "家里" };

function pairHas(pairs: ReadonlyArray<readonly string[]>, a: string, b: string): boolean {
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if ((p[0] === a && p[1] === b) || (p[0] === b && p[1] === a)) return true;
  }
  return false;
}

function mergeWeights(t?: TimingSignalTuning): TimingSignalWeights {
  return { ...TIMING_SIGNAL_WEIGHTS, ...(t?.weights ?? {}) };
}
export function fallbackRulesOf(t?: TimingSignalTuning): TimingFallbackRules {
  return { ...TIMING_FALLBACK_RULES, ...(t?.fallback ?? {}) };
}

type TopicInfo = {
  stars: Array<{ position: PillarName; kind: "stem" | "branch"; char: string; tenGod: string }>;
  palaces: PillarName[];
  specs: NonNullable<(typeof DEFAULT_TOPIC_STARS)["wealth"]>["male"];
};

/**
 * 一个盘的信号集（带缓存）。chart 需是完整盘（含 input.gender 与大运）；四柱盘无大运时交运、阶段门判不了。
 */
export function createSignalSet(chart: TimingChart, opts: { timing?: TimingOptions; tuning?: TimingSignalTuning } = {}) {
  const timing = opts.timing ?? {};
  const W = mergeWeights(opts.tuning);
  const full = chart as unknown as BaziChart;
  const gender = (chart as { input?: { gender?: string } }).input?.gender === "female" ? "female" : "male";
  const rawCache = new Map<string, TimingSignal[]>();
  const topicCache = new Map<string, TopicSignal[]>();
  const infoCache = new Map<BaziTopic, TopicInfo>();
  const gateCache = new Map<string, StageGate>();

  const raw = (year: number, month?: number): TimingSignal[] => {
    const k = `${year}|${month ?? 0}`;
    let r = rawCache.get(k);
    if (!r) {
      try {
        r = timingSignalsOf(chart, month === undefined ? { year } : { year, month }, { timing }).signals;
      } catch {
        r = [];
      }
      rawCache.set(k, r);
    }
    return r;
  };

  const info = (topic: BaziTopic): TopicInfo => {
    let i = infoCache.get(topic);
    if (i) return i;
    const st = DEFAULT_TOPIC_STARS[topic];
    let stars: TopicInfo["stars"] = [];
    try {
      stars = topicStarCharsOf(full, topic, { timing }).map((c) => ({ position: c.position as PillarName, kind: c.kind, char: c.char, tenGod: String(c.tenGod) }));
    } catch {
      stars = [];
    }
    i = { stars, palaces: (DEFAULT_TOPIC_PALACES[topic] ?? []).slice() as PillarName[], specs: st ? (gender === "female" ? st.female : st.male) : [] };
    infoCache.set(topic, i);
    return i;
  };

  const flowPillar = (year: number, month?: number): { stem: string; branch: string } | null => {
    try {
      if (month !== undefined) {
        const m = monthSpanOf(year, month);
        return { stem: m.stem, branch: m.branch };
      }
      const a = getTimingContext(chart, { year }, timing).annualSpan.annual;
      return { stem: a.stem, branch: a.branch };
    } catch {
      return null;
    }
  };

  const starAt = (ti: TopicInfo, pos: string, kind: "stem" | "branch") => ti.stars.find((c) => c.position === pos && c.kind === kind) ?? null;

  /** 本项原局是否「有题」：有主题星或有宫位（原局无此题不扫） */
  const hasTopic = (topic: BaziTopic): boolean => {
    const ti = info(topic);
    return ti.stars.length > 0 || ti.palaces.length > 0;
  };

  const forTopic = (topic: BaziTopic, year: number, month?: number): TopicSignal[] => {
    const k = `${topic}|${year}|${month ?? 0}`;
    const hit = topicCache.get(k);
    if (hit) return hit;
    const ti = info(topic);
    const out: TopicSignal[] = [];
    const sigs = raw(year, month);
    const flowZh = month === undefined ? "流年" : "流月";
    const flow = flowPillar(year, month);
    for (let i = 0; i < sigs.length; i++) {
      const s = sigs[i];
      if (s.id === "luckTransition") {
        out.push({
          id: "luckTransition", layer: "luckShift", weight: W.luckTransition, flow: "annual", target: null, key: "luckTransition",
          reasonZh: `这一年在交运前后（${s.evidenceZh}）`, evidenceZh: s.evidenceZh, global: true,
        });
        continue;
      }
      const t = s.targets[0];
      if (!t) continue;
      const pos = t.position as PillarName;
      const palaceHit = ti.palaces.indexOf(pos) >= 0;
      const by = s.flowLayer === "monthFlow" ? "流月" : "流年";
      if (s.id === "tombOpen" && s.tombOpening) {
        const o = s.tombOpening;
        const holds = o.contents.filter((h) => natalCharIsTopicStar(full, ti.specs, { position: pos, kind: "stem", char: h.stem, tenGod: h.tenGod }, timing)).map((h) => `${h.stem}${h.tenGod}`);
        const branchStar = starAt(ti, pos, "branch");
        if (!holds.length && !branchStar && !palaceHit) continue;
        const what = holds.length ? `库里藏${holds.join("、")}` : palaceHit ? PALACE_NAME_ZH[topic] ?? "宫位" : "主题星所在";
        const viaZh = o.via === "clash" ? "冲开" : o.via === "punish" ? "刑开" : "引出";
        const downgraded = !!o.downgraded;
        out.push({
          id: "tombOpen", layer: "tomb", weight: downgraded ? W.tombOpenDowngraded : W.tombOpen, flow: s.flowLayer, target: { position: pos, kind: "branch", char: o.tomb.branch },
          key: `tombOpen|${pos}`,
          reasonZh: `${by}的「${o.by.char}」${viaZh}${POS_ZH[pos]}支「${o.tomb.branch}」库（${what}）`,
          evidenceZh: s.evidenceZh, downgraded,
          tomb: {
            position: pos, branch: o.tomb.branch, holds, force: o.force ? o.force.result : null, polarity: o.direction?.polarity ?? null,
            robWealthOutside: o.robWealth.stems.length ? o.robWealth.outside : false, via: o.via,
          },
        });
        continue;
      }
      if (s.id === "clashDay" || s.id === "clashMonth" || s.id === "pairPunish" || s.id === "fanyin") {
        const star = t.kind === "pillar" ? starAt(ti, pos, "branch") ?? starAt(ti, pos, "stem") : starAt(ti, pos, "branch");
        if (!palaceHit && !star) continue;
        const layer: TopicSignalLayer = palaceHit ? "palace" : "star";
        const what = palaceHit ? `（${PALACE_NAME_ZH[topic] ?? "宫位"}）` : star ? `（${star.tenGod}）` : "";
        const flowChar = flow ? flow.branch : "";
        const rel = s.id === "pairPunish" ? "刑" : "冲";
        // 冲太岁：年支是该项主题星（做功之字）照常论，否则力量小、不作重大应事（站长 2026-12-04 定案）
        const minor = s.taiSui === "minor" && !star;
        const reasonZh = (s.id === "fanyin"
          ? `${flowZh}与${POS_ZH[pos]}柱「${t.char}」天克地冲（反吟）${what}`
          : `${by}的「${flowChar}」${rel}${POS_ZH[pos]}支「${t.char}」${what}`) + (minor ? "，冲太岁，力量小" : "");
        out.push({
          id: s.id, layer, weight: minor ? W.taiSuiMinor : W[s.id], flow: s.flowLayer, target: { position: pos, kind: "branch", char: t.kind === "pillar" ? t.char.charAt(1) : t.char },
          key: `${s.id}|${pos}`, reasonZh, evidenceZh: s.evidenceZh, ...(minor ? { minor: true } : {}),
        });
      }
    }
    // 流年（流月）天干冲 / 合主题星天干
    const flowStem = flow ? flow.stem : "";
    if (flowStem) {
      for (let i = 0; i < ti.stars.length; i++) {
        const c = ti.stars[i];
        if (c.kind !== "stem") continue;
        const rel = pairHas(STEM_CLASHES, flowStem, c.char) ? "clash" : pairHas(STEM_COMBINES, flowStem, c.char) ? "combine" : null;
        if (!rel) continue;
        out.push({
          id: "stemTopic", layer: "star", weight: W.stemTopic, flow: month === undefined ? "annual" : "monthFlow", target: { position: c.position, kind: "stem", char: c.char },
          key: `stemTopic|${c.position}`, stemRelation: rel,
          reasonZh: `${flowZh}天干「${flowStem}」${rel === "clash" ? "冲" : "合"}${POS_ZH[c.position]}干「${c.char}」（${c.tenGod}）`,
          evidenceZh: `${flowZh}干${flowStem}${rel === "clash" ? "冲" : "合"}${POS_ZH[c.position]}干${c.char}`,
        });
      }
    }
    topicCache.set(k, out);
    return out;
  };

  /** 同层只取最高的一个信号，各层相加 */
  const score = (signals: readonly TopicSignal[]): SignalScore => {
    const best = new Map<TopicSignalLayer, TopicSignal>();
    for (let i = 0; i < signals.length; i++) {
      const s = signals[i];
      if (s.minor) continue; // 冲太岁力量小：不计分、不计层
      const b = best.get(s.layer);
      if (!b || s.weight > b.weight) best.set(s.layer, s);
    }
    const parts = Array.from(best.values()).map((s) => ({ layer: s.layer, id: s.id, weight: s.weight }));
    return { score: parts.reduce((a, p) => a + p.weight, 0), layers: parts.map((p) => p.layer), parts };
  };

  /**
   * 阶段门（只作 likelihood 与存档，不计分）：当年大运当令的那一半对本项主题星 hard 到位，或运支冲 / 合主题宫位或主题星地支，或运干冲合主题星天干。
   * 分运（默认）：前五年只看运干、后五年只看运支，干转支之年两半都看（getTimingContext 的 activeParts）。
   */
  const gateOf = (topic: BaziTopic, year: number): StageGate => {
    const k = `${topic}|${year}`;
    const hit = gateCache.get(k);
    if (hit) return hit;
    let g: StageGate;
    try {
      const ctx = getTimingContext(chart, { year }, timing);
      const primary = ctx.lucks.find((l) => l.isPrimary) ?? null;
      if (!primary) g = { state: "undetermined", evidenceZh: ["当年无大运（未起运或大运未知）"] };
      else {
        const ti = info(topic);
        const ev: string[] = [];
        const ls = primary.luck.stem;
        const lb = primary.luck.branch;
        const parts = primary.activeParts;
        const stemOn = parts.indexOf("stem") >= 0;
        const branchOn = parts.indexOf("branch") >= 0;
        const halfZh = luckPartsZh(parts);
        const luckZh = primary.monthAsLuck
          ? `起运之前以月柱${primary.luck.ganzhi}当大运`
          : `大运${primary.luck.ganzhi}${halfZh ? `（这步运的${halfZh}）` : ""}${primary.earlyEntry ? "（进气，提前进运）" : ""}`;
        // arrivals 已只含当令部分所致的到位
        const arr = primary.arrivals;
        for (let i = 0; i < arr.length; i++) {
          const a = arr[i];
          if (a.grade === "hard" && starAt(ti, a.target.position, a.target.kind)) ev.push(`${luckZh}对${POS_ZH[a.target.position]}${a.target.kind === "stem" ? "干" : "支"}「${a.target.char}」到位`);
        }
        const branchTargets: Array<{ pos: string; char: string }> = [];
        ti.palaces.forEach((p) => { const pl = (chart.pillars as Record<string, { branch: string }>)[p]; if (pl) branchTargets.push({ pos: p, char: pl.branch }); });
        ti.stars.forEach((c) => { if (c.kind === "branch") branchTargets.push({ pos: c.position, char: c.char }); });
        for (let i = 0; i < branchTargets.length && branchOn; i++) {
          const b = branchTargets[i];
          if (pairHas(BRANCH_CLASHES, lb, b.char) || pairHas(BRANCH_SIX_COMBINES, lb, b.char)) ev.push(`${luckZh}的「${lb}」与${POS_ZH[b.pos]}支「${b.char}」冲合`);
        }
        ti.stars.forEach((c) => {
          if (stemOn && c.kind === "stem" && (pairHas(STEM_CLASHES, ls, c.char) || pairHas(STEM_COMBINES, ls, c.char))) ev.push(`${luckZh}的「${ls}」与${POS_ZH[c.position]}干「${c.char}」冲合`);
        });
        g = { state: ev.length > 0, evidenceZh: Array.from(new Set(ev)) };
      }
    } catch {
      g = { state: "undetermined", evidenceZh: ["大运判不了"] };
    }
    gateCache.set(k, g);
    return g;
  };

  return { weights: W, raw, forTopic, score, gateOf, hasTopic, info };
}
export type SignalSet = ReturnType<typeof createSignalSet>;

/**
 * 兜底事件文字：按主信号（权重最高的非交运信号；同分按 库 > 宫 > 星）与主题取 TIMING_SIGNAL_EVENT_ZH。
 * 交运年加上星 / 宫被引动、且该项有 shift 文案时用 shift。
 */
export function signalEventZh(topic: BaziTopic, signals: readonly TopicSignal[]): { kind: SignalEventKind; textZh: string } | null {
  const table = TIMING_SIGNAL_EVENT_ZH[topic];
  if (!table) return null;
  const ORDER: TopicSignalLayer[] = ["tomb", "palace", "star"];
  const main = signals.filter((s) => !s.global && !s.minor).slice().sort((a, b) => b.weight - a.weight || ORDER.indexOf(a.layer) - ORDER.indexOf(b.layer))[0];
  if (!main) return null;
  let kind: SignalEventKind;
  if (main.layer === "tomb") kind = main.tomb && (main.tomb.polarity === "破" || main.tomb.robWealthOutside === true) ? "tombLoss" : "tombGain";
  else if (main.layer === "palace") kind = "palace";
  else if (main.id === "stemTopic") kind = main.stemRelation === "combine" ? "stemCombine" : "stemClash";
  else kind = "star";
  const shift = signals.some((s) => s.global) && (main.layer === "star" || main.layer === "palace") && !!table.shift;
  if (shift) kind = "shift";
  const textZh = table[kind] ?? (main.layer === "palace" ? table.palace : table.star);
  return { kind, textZh };
}

/** 六个勾选项（供测试与考题台） */
export const SIGNAL_SECTION_TOPICS = SECTION_TOPICS;
