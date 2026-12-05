/**
 * 应期点合成（站长 2026-12-03：「应期不要写死，要写最可能发生的时间点，比方说甲月庚日，乙月巳日，并列出原因跟事件」）。
 *
 * 函数先定时间，模型只润色文字：
 *   规则层给出的应期候选（某规则在某年成「应期」，带触发字）
 *     → 引擎找出跨度内岁运对触发字「到位」/ 冲合 / 补齐成局的流年
 *     → 该年里引动触发字的流月（干支月）
 *     → 该月里引动触发字的日（干支日，findTriggerDays 给出公历日期）。
 * 排序分（2026-12-03 起，G1）：由结构信号累加（timingSignalSet.ts）——冲刑开墓库（力量占优 / 降权）、流年冲日支、冲月支、两两刑、反吟、
 * 交运前后（交运前一年、当年、次年）、流年天干冲合该项主题星，同一结构层只取最高的一个；再加规则层候选自带的互证层数。大运整十年到位、跨层成局补齐不计分，
 * 大运只作阶段门（定 likelihood）。信号要落到具体勾选项（目标字是该项主题星或该项宫位）才算。每项最多取前三，输出按时间先后；
 * likelihood 只作内部排序与时间轴实心点：排第一，且规则层认定 most 或（≥ 2 层互证且阶段门通过）才为 most。
 * 引擎兜底：某项规则层一个点都没出时，逐年用信号直接合成；同年同项至少两层互证（或一层加规则层线索级命中）才出点，
 * 事件文字取 TIMING_SIGNAL_EVENT_ZH，存档标 source = "signal"。取月取流月再现同类信号的月，取日按 findTriggerDays。
 * 年末子月、丑月落在下一个公历年：公历日期取引擎 getDaysOfMonth 的真实日期，跨年的月整条带年份（gregorianDatesZh）。
 * 引擎在该年推不出引动月时：规则层给了月就用规则层的月，没给就只到年（年级点排在到月的点之后，同年已有到月的点则不单出）。
 * 口径（站长 2026-12-03）：考题台显示应期没有显著好过随机，前台统称「可能事件应期」；函数原文用「留意这段时间，可能碰上：…」，
 * 规则原文里的保证性 / 分级说法由 softenTimingText 换掉（禁词见 constants.ts BAZI_TIMING_DISALLOWED_RE）。
 * 归栏：规则主题为 timing 等底层主题的按 eventTopic 归勾选项，缺了按星动 / 宫动推唯一事项，推不出不出点（见 routeTopic）。
 * 漏斗与各环节丢失记进 TimingDiagnostics（存档 timing.json 的 diagnostics）。
 *
 * eventPoints / reasonPoints 是结构化要点，eventZh / reasonZh 是函数拼的草稿；成文环节润成口语，
 * 校验（validate.ts acceptTimingPointTexts）保证年、月、日不被模型改写或新增，不符即回退到这里的草稿。
 * 站长专属（adminOnly）候选只在管理员本人 + includeAdminOnly 时参与合成。
 *
 * 规则数据不在本文件：这里只用引擎的确定性计算（到位、冲合、成局、流日）。
 */
import {
  BRANCHES,
  BRANCH_CLASHES,
  BRANCH_HARMS,
  BRANCH_SIX_COMBINES,
  BRANCH_TRIPLE_PUNISHMENTS,
  STEMS,
  STEM_CLASHES,
  STEM_COMBINES,
  detectArrivals,
  detectFormationsAcrossLayers,
  findTriggerDays,
  getDaysOfMonth,
  getTimingContext,
  monthSpanOf,
  tenGod,
  type Arrival,
  type LayerFormation,
  type PillarName,
  type PositionedPillar,
  type Stem,
  type TimingChart,
  type TimingOptions,
  type TriggerDayGroup,
} from "../../../shared/bazi";
import type { BaziTimingPoint, BaziTopic } from "../../../shared/baziDiagnosis";
import { DEFAULT_TOPIC_PALACES, DEFAULT_TOPIC_STARS, baziAgeInYear } from "../../../shared/baziRules/matcher";
import { selMatches } from "../../../shared/baziRules/predicates";
import type { BaziChart } from "../../../shared/bazi";
import type { BaziLuckHalf, BaziRuleHit, BaziRuleSensitivity, BaziRuleTopic, BaziTimingCandidate } from "../../../shared/baziRules/types";
import { BAZI_TIMING_DISALLOWED_RE } from "./constants";
import { baziHitId, sectionTopicOf, zhEvidenceText } from "./hits";
import {
  createSignalSet, fallbackRulesOf, signalEventZh,
  type SignalEventKind, type SignalScore, type StageGate, type TimingSignalTuning, type TopicSignal, type TopicSignalId,
} from "./timingSignalSet";

// ─── 输入适配类型（与规则层的对接点） ─────────────────────

/** 触发字：原局某柱的干或支（position 有值），或只给字（如规则写的「酉」） */
export interface TimingTarget {
  char: string;
  kind: "stem" | "branch";
  position?: PillarName;
}

/** 规则层对某一年的认定（来自 BaziTimingCandidate） */
export interface TimingCandidateYearInput {
  year: number;
  /** 规则层互证结论 */
  likelihood?: "most" | "possible";
  layers?: string[];
  /** 规则层已下钻到的月 / 日（可无；有则作加分与无触发字时的兜底） */
  monthNo?: number;
  monthGanzhi?: string;
  monthRangeZh?: string;
  dayWhenZh?: string;
  datesZh?: string[];
  evidenceZh?: string[];
  /** 本年（规则 × 本年）的命中 id；点上的 sourceIds 只取这个，不混入别的年份 */
  sourceIds?: string[];
  /** 当年所行大运与当令的一半：理由文字剔掉不当令那一半的运字、运岁之间的关系（filterLuckEvidence） */
  luckGanzhi?: string;
  luckHalf?: BaziLuckHalf;
}

/** composeTimingPoints 的输入：一条应期候选（同一规则跨年合并） */
export interface TimingCandidateInput {
  /** 候选 id（规则 id） */
  id: string;
  topic: BaziTopic;
  sensitivity: BaziRuleSensitivity;
  /** 依据的命中 id（ruleId@年） */
  sourceIds: string[];
  /** 规则层认定的应期年；null = 不限年份，由引擎在跨度内找到位之年 */
  years: TimingCandidateYearInput[] | null;
  /** 触发字（缺则只能用规则层已给的月日） */
  targets: TimingTarget[];
  /** 应什么事（规则的 eventZh，缺省取结论） */
  eventPoints: string[];
  /**
   * 大运层（scope = luck）规则的候选：结论是一步运的阶段性说法，只出年级（阶段）点，不落到某月某日；
   * 同一条规则跨年只出一个点。
   */
  stage?: boolean;
}

/** 一个合成好的时间点：BaziTimingPoint + 结构化要点（进成文提示词）+ 内部字段（进存档） */
export interface TimingPointDraft extends BaziTimingPoint {
  id: string;
  topic: BaziTopic;
  monthNo: number;
  score: number;
  sensitivity: BaziRuleSensitivity;
  eventPoints: string[];
  reasonPoints: string[];
  sourceIds: string[];
  /** rule = 规则层候选；signal = 规则层无候选时由信号直接合成（引擎兜底） */
  source?: "rule" | "signal" | "guardian";
  /** 本点的信号清单与各信号得分（存档） */
  signals?: TimingPointSignal[];
  /** 排序分构成：信号分（同层取最高、各层相加）+ 规则层互证层数 × ruleLayerWeight */
  scoreParts?: { signal: number; ruleLayers: string[]; ruleLayerWeight: number; layers: SignalScore["parts"] };
  /** 大运阶段门（不计分，只定 likelihood） */
  gate?: { state: true | false | "undetermined"; evidenceZh: string[] };
  /** 公历日期（ISO，带年份；年末子月、丑月落在下一个公历年） */
  gregorian?: { monthStart: string | null; monthEnd: string | null; dates: string[] };
  /** 被同点里的否定规则否掉、或截断掉的事件原文（只进存档，不进提示词） */
  droppedEventPoints?: string[];
}

export type ComposedTimingPoints = Partial<Record<BaziTopic, TimingPointDraft[]>>;

/** 每项最多几个时间点 */
export const BAZI_TIMING_POINTS_MAX = 3;
/** 每个时间点最多几条事件要点（截断时保证留一条限制 / 要留意类，见 composeEventTexts） */
export const BAZI_TIMING_EVENTS_MAX = 3;

// ─── 规则层 → 适配类型 ────────────────────────────────────

const POSITION_OF: Record<string, PillarName> = { 年: "year", 月: "month", 日: "day", 时: "hour", 時: "hour" };
const isStem = (c: string) => (STEMS as readonly string[]).indexOf(c) >= 0;
const isBranch = (c: string) => (BRANCHES as readonly string[]).indexOf(c) >= 0;

/** 解析规则层的 triggerChars：「日干丁」「月支辰」「日主丁」「酉」 */
export function parseTriggerChar(raw: string): TimingTarget | null {
  const chars = Array.from(String(raw || "").trim());
  if (!chars.length) return null;
  const c = chars[chars.length - 1];
  const kind: "stem" | "branch" | null = isStem(c) ? "stem" : isBranch(c) ? "branch" : null;
  if (!kind) return null;
  if (chars.length >= 3) {
    const pos = POSITION_OF[chars[0]];
    const k = chars[1] === "干" || chars[1] === "主" ? "stem" : chars[1] === "支" ? "branch" : null;
    if (pos && k === kind) return { char: c, kind, position: pos };
  }
  return { char: c, kind };
}

function uniqTargets(list: TimingTarget[]): TimingTarget[] {
  const out: TimingTarget[] = [];
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (!out.some((x) => x.char === t.char && x.kind === t.kind && x.position === t.position)) out.push(t);
  }
  return out;
}

function pushUniq(arr: string[], v: string | undefined | null) {
  const s = String(v || "").trim();
  if (s && arr.indexOf(s) < 0) arr.push(s);
}

// ─── 归栏（规则主题 → 勾选项） ─────────────────────────────

/** 勾选项全集（推断应事时在这六项里找唯一） */
const SECTION_TOPICS: readonly BaziTopic[] = ["relationship", "wealth", "career", "health", "elders", "children"];
/** 只表示「这是应期 / 底层」的规则主题：应事要另看 eventTopic 或结构互证 */
const NON_SECTION_RULE_TOPICS: readonly string[] = ["timing", "foundation", "other"];

/** 主题星 / 宫位映射到勾选项（education 并入子女） */
function sectionOfRuleTopic(t: string): BaziTopic | null {
  if (t === "education") return "children";
  return (SECTION_TOPICS as readonly string[]).indexOf(t) >= 0 ? (t as BaziTopic) : null;
}

const SELF_PUNISH = ["辰", "午", "酉", "亥"];
/** 宫动：外来支与宫位支冲 / 六合 / 刑 / 害（与规则层互证同口径） */
function palaceMoved(a: string, b: string): boolean {
  if (pairHas(BRANCH_CLASHES, a, b) || pairHas(BRANCH_SIX_COMBINES, a, b) || pairHas(BRANCH_HARMS, a, b)) return true;
  if ((a === "子" && b === "卯") || (a === "卯" && b === "子")) return true;
  if (a === b && SELF_PUNISH.indexOf(a) >= 0) return true;
  for (let i = 0; i < BRANCH_TRIPLE_PUNISHMENTS.length; i++) {
    const tri = BRANCH_TRIPLE_PUNISHMENTS[i].slice(0, 3) as readonly string[];
    if (a !== b && tri.indexOf(a) >= 0 && tri.indexOf(b) >= 0) return true;
  }
  return false;
}

export type InferredEventTopic = {
  /** 推出的唯一勾选项；推不出唯一为 null */
  topic: BaziTopic | null;
  /** 星动指到的勾选项 */
  starTopics: BaziTopic[];
  /** 宫动指到的勾选项 */
  palaceTopics: BaziTopic[];
};

/**
 * 规则没写 eventTopic 时，从该候选当年（到月的再看当月）的结构互证推应事：
 *   星动 = 流年 / 流月天干的十神属某项主题星，或流年 / 流月对属主题星的原局字 hard 到位；
 *   宫动 = 流年 / 流月地支与某项宫位（原局地支）冲 / 合 / 刑 / 害。
 * 主题星与宫位取规则层的 DEFAULT_TOPIC_STARS / DEFAULT_TOPIC_PALACES。
 * 取法：星动、宫动同时指到的勾选项恰好一个 → 归它；否则星动或宫动指到的勾选项恰好一个 → 归它；其余推不出（不硬凑）。
 */
export function inferEventTopic(chart: TimingChart, year: number, monthNo: number | undefined, timing: TimingOptions = {}): InferredEventTopic {
  const gender = (chart as { input?: { gender?: string } }).input?.gender === "female" ? "female" : "male";
  const dm = chart.dayMaster.stem;
  const layers: PositionedPillar[] = [];
  const annual = getTimingContext(chart, { year }, timing).annualSpan.annual;
  layers.push({ position: "annual", stem: annual.stem, branch: annual.branch });
  if (monthNo) {
    const sp = monthSpanOf(year, monthNo);
    layers.push({ position: "monthFlow", stem: sp.stem, branch: sp.branch });
  }
  const starTopics: BaziTopic[] = [];
  const palaceTopics: BaziTopic[] = [];
  const add = (arr: BaziTopic[], t: BaziTopic | null) => { if (t && arr.indexOf(t) < 0) arr.push(t); };
  const starKeys = Object.keys(DEFAULT_TOPIC_STARS);
  const palaceKeys = Object.keys(DEFAULT_TOPIC_PALACES);
  for (let li = 0; li < layers.length; li++) {
    const layer = layers[li];
    const god = tenGod(dm, layer.stem as Stem);
    const arrivals = detectArrivals(chart, layer, timing).filter((a) => a.grade === "hard");
    for (let k = 0; k < starKeys.length; k++) {
      const sec = sectionOfRuleTopic(starKeys[k]);
      const st = DEFAULT_TOPIC_STARS[starKeys[k] as keyof typeof DEFAULT_TOPIC_STARS];
      if (!sec || !st) continue;
      // 只取不带位置限定的星（带位置限定的指原局那几柱上的字，不认流年天干星透）；「禄」不是十神，不参与
      const sels = (gender === "female" ? st.female : st.male).filter((x): x is Exclude<typeof x, { star: unknown }> => typeof x === "string").filter((x) => (x as string) !== "禄") as unknown as readonly string[];
      if (selMatches(sels, god) || arrivals.some((a) => selMatches(sels, a.target.tenGod))) add(starTopics, sec);
    }
    for (let k = 0; k < palaceKeys.length; k++) {
      const sec = sectionOfRuleTopic(palaceKeys[k]);
      const pal = DEFAULT_TOPIC_PALACES[palaceKeys[k] as keyof typeof DEFAULT_TOPIC_PALACES] ?? [];
      if (!sec) continue;
      if (pal.some((pos) => chart.pillars[pos] && palaceMoved(layer.branch, chart.pillars[pos].branch))) add(palaceTopics, sec);
    }
  }
  const both = starTopics.filter((t) => palaceTopics.indexOf(t) >= 0);
  const any: BaziTopic[] = starTopics.slice();
  palaceTopics.forEach((t) => add(any, t));
  const topic = both.length === 1 ? both[0] : both.length === 0 && any.length === 1 ? any[0] : null;
  return { topic, starTopics, palaceTopics };
}

/** 一条「有应期命中但归不了栏」的记录（进 timing.json 诊断，供补规则） */
export type TimingUnroutable = { ruleId: string; ruleTopic: string; year: number; monthNo?: number; starTopics: BaziTopic[]; palaceTopics: BaziTopic[] };

/**
 * 应期链路诊断（进存档 timing.json；不进用户结果）。
 * 漏斗单位：candidates / routed / filtered 为规则层候选行（规则 × 年 × 月）；yearPoints 起为时间点。
 */
export type TimingDiagnostics = {
  funnel: {
    /** 规则层候选总数（无 timingCandidates 时为 grade = timing 的逐年命中数） */
    candidates: number;
    /** 归到某一勾选项（本单勾了的）的候选行 */
    routed: number;
    /** 过了站长专属等受众过滤的候选行 */
    filtered: number;
    /** 合成出的点（每条候选每年一点：引擎推出月，或用规则层的月，或只到年） */
    yearPoints: number;
    /** 同一勾选项同年同月合并后 */
    merged: number;
    /** 每项前 maxPerTopic 截断后（= 输出） */
    output: number;
    /** 引擎兜底合成的点（截断前） */
    signalPoints: number;
  };
  routing: {
    /** 规则主题本身就是勾选项（含 education → 子女，含规则层已按 eventTopic 改好的） */
    direct: number;
    /** 规则主题为 timing 等底层主题，按规则 eventTopic 归栏 */
    byEventTopic: number;
    /** eventTopic 缺失，由星动 / 宫动推出唯一事项 */
    byInference: number;
    /** 归到的事项本单没勾 */
    notSelected: number;
    /** 有应期命中但归不了栏（eventTopic 缺失且推不出唯一） */
    unroutable: number;
  };
  /** 各环节丢失（单位同漏斗相应段） */
  dropped: {
    adminOnly: number;
    /** 触发字解析不出（条数，按字计；不单独丢候选，没有可用触发字时改用规则层的月） */
    triggerUnparsed: number;
    /** 候选年不在本单跨度 */
    outOfSpan: number;
    /** 早于起算月（notBefore）的年 / 月：已过去，不出点 */
    past: number;
    /** 没有事件文字 */
    noEvent: number;
    /** 没有触发字、规则层也没给月 → 只出年级点；此项记的是连证据都没有而丢掉的 */
    noEvidence: number;
    /** 同一候选同年多月只留一点 */
    sameCandidateYear: number;
    /** 同项同年同月并入别的点 */
    mergedAway: number;
    /** 每项前 maxPerTopic 截掉 */
    truncated: number;
  };
  unroutableSamples: TimingUnroutable[];
  /** 每个勾选项：规则层候选数、出点数、兜底是否触发、各年信号与得分、被门槛挡掉的原因 */
  sections: Partial<Record<BaziTopic, TimingSectionDiagnostics>>;
};

export function emptyTimingDiagnostics(): TimingDiagnostics {
  return {
    funnel: { candidates: 0, routed: 0, filtered: 0, yearPoints: 0, merged: 0, output: 0, signalPoints: 0 },
    routing: { direct: 0, byEventTopic: 0, byInference: 0, notSelected: 0, unroutable: 0 },
    dropped: { adminOnly: 0, triggerUnparsed: 0, outOfSpan: 0, past: 0, noEvent: 0, noEvidence: 0, sameCandidateYear: 0, mergedAway: 0, truncated: 0 },
    unroutableSamples: [],
    sections: {},
  };
}
const UNROUTABLE_SAMPLES_MAX = 60;

/** timingCandidatesFromMatch 的归栏选项 */
export type TimingRoutingOptions = {
  topics: readonly BaziTopic[];
  includeAdminOnly: boolean;
  /** 规则 id → 规则的 eventTopic（规则表里查；规则层候选的 topic 已是 eventTopic ?? topic，此项兜底无 timingCandidates 的旧路径与底层主题） */
  eventTopicOf?: (ruleId: string) => BaziTopic | undefined;
  /** 给了排盘才会在 eventTopic 缺失时按星动 / 宫动推应事 */
  chart?: TimingChart;
  timing?: TimingOptions;
  /** 诊断（就地累加） */
  diagnostics?: TimingDiagnostics;
};

/**
 * 归栏：规则主题是勾选项就直接归；是 timing / foundation / other 时先看 eventTopic，缺了再推，推不出唯一的不出点。
 * 返回 null 时 reason 说明丢在哪一步。
 */
function routeTopic(
  ruleId: string, ruleTopic: string, year: number, monthNo: number | undefined, opts: TimingRoutingOptions,
): { topic: BaziTopic | null; via: "direct" | "byEventTopic" | "byInference" | "notSelected" | "unroutable"; inferred?: InferredEventTopic } {
  const pick = (t: BaziTopic) => sectionTopicOf(t, opts.topics);
  if (NON_SECTION_RULE_TOPICS.indexOf(ruleTopic) < 0) {
    const t = sectionTopicOf(ruleTopic as BaziRuleTopic, opts.topics);
    return t ? { topic: t, via: "direct" } : { topic: null, via: "notSelected" };
  }
  const ev = opts.eventTopicOf?.(ruleId);
  if (ev) {
    const t = pick(ev);
    return t ? { topic: t, via: "byEventTopic" } : { topic: null, via: "notSelected" };
  }
  if (!opts.chart) return { topic: null, via: "unroutable" };
  const inferred = inferEventTopic(opts.chart, year, monthNo, opts.timing);
  if (!inferred.topic) return { topic: null, via: "unroutable", inferred };
  const t = pick(inferred.topic);
  return t ? { topic: t, via: "byInference", inferred } : { topic: null, via: "notSelected", inferred };
}

/**
 * 规则层输出 → TimingCandidateInput（薄适配）。
 * - 有 timingCandidates（规则层新输出）：逐条取，按（规则 id, 勾选项）合并跨年；触发字取同规则同年命中的 triggerChars；
 * - 没有 timingCandidates 字段（规则层尚未产出）：退回取 grade = "timing" 的逐年命中；线索（clue）与无分级命中不出点。
 * 归栏见 routeTopic：规则主题为 timing 等底层主题的，按 eventTopic 归；缺 eventTopic 的按星动 / 宫动推唯一事项，推不出不出点并记进诊断。
 * hits 必须是已过受众过滤的命中（filterHitsForAudience）；adminOnly 候选另在这里按 includeAdminOnly 再兜一道。
 */
export function timingCandidatesFromMatch(
  timingCandidates: readonly BaziTimingCandidate[] | undefined,
  hits: readonly BaziRuleHit[],
  opts: TimingRoutingOptions,
): TimingCandidateInput[] {
  const diag = opts.diagnostics ?? emptyTimingDiagnostics();
  const byKey = new Map<string, TimingCandidateInput>();
  const order: string[] = [];
  const get = (ruleId: string, topic: BaziTopic, sensitivity: BaziRuleSensitivity): TimingCandidateInput => {
    const key = `${ruleId}|${topic}`;
    let c = byKey.get(key);
    if (!c) {
      c = { id: ruleId, topic, sensitivity, sourceIds: [], years: [], targets: [], eventPoints: [] };
      byKey.set(key, c);
      order.push(key);
    }
    return c;
  };
  // 规则没写 eventZh 时，才用命中结论当事件
  const conclusions = new Map<TimingCandidateInput, string[]>();
  const admitted = (s: BaziRuleSensitivity) => s !== "adminOnly" || opts.includeAdminOnly;
  const route = (ruleId: string, ruleTopic: string, year: number, monthNo: number | undefined): BaziTopic | null => {
    const r = routeTopic(ruleId, ruleTopic, year, monthNo, opts);
    diag.routing[r.via] += 1;
    if (r.via === "unroutable" && diag.unroutableSamples.length < UNROUTABLE_SAMPLES_MAX) {
      diag.unroutableSamples.push({
        ruleId, ruleTopic, year, ...(monthNo ? { monthNo } : {}),
        starTopics: r.inferred?.starTopics ?? [], palaceTopics: r.inferred?.palaceTopics ?? [],
      });
    }
    return r.topic;
  };
  const targetsOf = (raw: readonly string[] | undefined): TimingTarget[] => {
    const out: TimingTarget[] = [];
    const list = raw ?? [];
    for (let j = 0; j < list.length; j++) {
      const t = parseTriggerChar(list[j]);
      if (t) out.push(t);
      else diag.dropped.triggerUnparsed += 1;
    }
    return out;
  };

  if (timingCandidates) {
    diag.funnel.candidates += timingCandidates.length;
    for (let i = 0; i < timingCandidates.length; i++) {
      const rc = timingCandidates[i];
      const topic = route(rc.ruleId, rc.topic, rc.year, rc.monthNo);
      if (!topic) continue;
      diag.funnel.routed += 1;
      const related = hits.filter((h) => h.ruleId === rc.ruleId && h.year === rc.year);
      // 命中被受众过滤剔除（站长专属）的候选同样不出
      if (!admitted(rc.sensitivity) || (rc.sensitivity === "adminOnly" && !related.length)) { diag.dropped.adminOnly += 1; continue; }
      diag.funnel.filtered += 1;
      const c = get(rc.ruleId, topic, rc.sensitivity);
      const yearIds: string[] = [];
      for (let k = 0; k < related.length; k++) {
        // 大运层规则：命中全是 scope = luck 才算阶段候选
        c.stage = related[k].scope === "luck" && c.stage !== false;
        pushUniq(c.sourceIds, baziHitId(related[k]));
        pushUniq(yearIds, baziHitId(related[k]));
        c.targets = c.targets.concat(targetsOf(related[k].triggerChars));
        let cl = conclusions.get(c);
        if (!cl) { cl = []; conclusions.set(c, cl); }
        pushUniq(cl, related[k].conclusionZh);
      }
      pushUniq(c.eventPoints, rc.eventZh);
      c.targets = uniqTargets(c.targets);
      const ys = c.years!;
      if (!ys.some((y) => y.year === rc.year && y.monthNo === rc.monthNo)) {
        ys.push({
          sourceIds: yearIds,
          year: rc.year, likelihood: rc.likelihood, layers: rc.layers.slice(),
          ...(rc.monthNo ? { monthNo: rc.monthNo } : {}),
          ...(rc.monthGanzhi ? { monthGanzhi: rc.monthGanzhi } : {}),
          ...(rc.monthRangeZh ? { monthRangeZh: rc.monthRangeZh } : {}),
          ...(rc.dayWhenZh ? { dayWhenZh: rc.dayWhenZh } : {}),
          ...(rc.datesZh?.length ? { datesZh: rc.datesZh.slice() } : {}),
          evidenceZh: rc.evidenceZh.map(zhEvidenceText).filter((e) => e),
          ...(rc.luckGanzhi ? { luckGanzhi: rc.luckGanzhi } : {}),
          ...(rc.luckHalf ? { luckHalf: rc.luckHalf } : {}),
        });
      }
    }
  } else {
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (h.grade !== "timing" || h.year === null) continue;
      diag.funnel.candidates += 1;
      const topic = route(h.ruleId, h.topic, h.year, h.month?.monthNo);
      if (!topic) continue;
      diag.funnel.routed += 1;
      if (!admitted(h.sensitivity)) { diag.dropped.adminOnly += 1; continue; }
      diag.funnel.filtered += 1;
      const targets = targetsOf(h.triggerChars);
      const c = get(h.ruleId, topic, h.sensitivity);
      c.stage = h.scope === "luck" && c.stage !== false;
      pushUniq(c.sourceIds, baziHitId(h));
      pushUniq(c.eventPoints, h.conclusionZh);
      c.targets = uniqTargets(c.targets.concat(targets));
      if (!c.years!.some((y) => y.year === h.year && y.monthNo === h.month?.monthNo)) {
        c.years!.push({
          year: h.year, likelihood: "possible", sourceIds: [baziHitId(h)],
          ...(h.month ? { monthNo: h.month.monthNo, monthGanzhi: h.month.ganzhi, monthRangeZh: h.month.rangeZh } : {}),
          evidenceZh: h.evidenceZh.map(zhEvidenceText).filter((e) => e),
          ...(h.luckGanzhi ? { luckGanzhi: h.luckGanzhi } : {}),
          ...(h.luckHalf ? { luckHalf: h.luckHalf } : {}),
        });
      }
    }
  }
  const out = order.map((k) => byKey.get(k)!);
  for (let i = 0; i < out.length; i++) {
    if (!out[i].eventPoints.length) out[i].eventPoints = (conclusions.get(out[i]) ?? []).slice(0, 3);
    if (!out[i].stage) delete out[i].stage;
  }
  return out;
}

// ─── 引擎信号 ─────────────────────────────────────────────

const PILLAR_SHORT: Record<PillarName, string> = { year: "年", month: "月", day: "日", hour: "时" };

function targetZh(t: TimingTarget): string {
  return t.position ? `${PILLAR_SHORT[t.position]}${t.kind === "stem" ? "干" : "支"}「${t.char}」` : `「${t.char}」`;
}

function pairHas(pairs: ReadonlyArray<readonly string[]>, a: string, b: string): boolean {
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if ((p[0] === a && p[1] === b) || (p[0] === b && p[1] === a)) return true;
  }
  return false;
}
function clashes(kind: "stem" | "branch", a: string, b: string): boolean {
  return pairHas(kind === "stem" ? STEM_CLASHES : BRANCH_CLASHES, a, b);
}
function combines(kind: "stem" | "branch", a: string, b: string): boolean {
  return pairHas(kind === "stem" ? STEM_COMBINES : BRANCH_SIX_COMBINES, a, b);
}

/** 原局是否有这个字（有位置的按位置） */
function isNatalTarget(chart: TimingChart, t: TimingTarget): boolean {
  const names = chart.pillarNames;
  for (let i = 0; i < names.length; i++) {
    const n = names[i];
    if (t.position && t.position !== n) continue;
    const p = chart.pillars[n];
    if ((t.kind === "stem" ? p.stem : p.branch) === t.char) return true;
  }
  return false;
}

function arrivalMatches(a: Arrival, t: TimingTarget): boolean {
  return a.target.char === t.char && a.target.kind === t.kind && (!t.position || a.target.position === t.position);
}

function arrivalZh(layerZh: string, a: Arrival, t: TimingTarget): string {
  const by = `「${a.by.char}」`;
  const tz = targetZh(t);
  switch (a.kind) {
    case "sameChar": return `${layerZh}的${by}与${tz}同字，到位`;
    case "lu": return `${layerZh}的${by}是${tz}的禄，到位`;
    case "yuanshen": return `${layerZh}的${by}是${tz}的本气天干，到位`;
    case "hiddenReveal": return `${layerZh}的${by}是${tz}里藏着的字，透了出来`;
    case "rootLand": return `${layerZh}的${by}给${tz}落了根`;
    case "halfLu": return `${layerZh}的${by}是${tz}的半禄`;
    default: return `${layerZh}的${by}引动${tz}`;
  }
}

type Signal = { score: number; reasons: string[] };

/**
 * 一层外来柱（大运 / 流年 / 流月）对一个触发字的引动：到位（hard 计分高）、冲、合、补齐成局。
 * arrivalWeights：hard 的同字 / 禄 / 原身、其他 hard、soft 的分。
 */
function layerSignal(
  chart: TimingChart,
  layerZh: string,
  layer: PositionedPillar,
  arrivals: readonly Arrival[],
  formations: readonly LayerFormation[],
  t: TimingTarget,
  w: { core: number; otherHard: number; soft: number; clash: number; combine: number; formation: number; onlyBy?: "stem" | "branch" | null },
): Signal {
  const sig: Signal = { score: 0, reasons: [] };
  const add = (n: number, r: string) => { if (n > 0) { sig.score += n; pushUniq(sig.reasons, r); } };
  const onlyBy = w.onlyBy ?? null;
  if (isNatalTarget(chart, t)) {
    for (let i = 0; i < arrivals.length; i++) {
      const a = arrivals[i];
      if (!arrivalMatches(a, t)) continue;
      if (onlyBy && a.by.kind !== onlyBy) continue;
      const core = a.kind === "sameChar" || a.kind === "lu" || a.kind === "yuanshen";
      add(a.grade === "hard" ? (core ? w.core : w.otherHard) : w.soft, arrivalZh(layerZh, a, t));
    }
  } else {
    const own = t.kind === "stem" ? layer.stem : layer.branch;
    if (own === t.char && (!onlyBy || onlyBy === t.kind)) add(w.core, `${layerZh}见${targetZh(t)}`);
  }
  if (!onlyBy || onlyBy === t.kind) {
    const own = t.kind === "stem" ? layer.stem : layer.branch;
    if (clashes(t.kind, own, t.char)) add(w.clash, `${layerZh}的「${own}」冲${targetZh(t)}`);
    if (combines(t.kind, own, t.char)) add(w.combine, `${layerZh}的「${own}」合${targetZh(t)}`);
  }
  if (t.kind === "branch") {
    for (let i = 0; i < formations.length; i++) {
      const f = formations[i];
      // 同方一类不算引动、不进理由文字（1.10.1 起不增力；1.10.2 起报告不出现这一类）
      if (f.type === "directionalCombine") continue;
      if ((f.chars as readonly string[]).indexOf(t.char) < 0) continue;
      if (!f.supplied.some((s) => s.by.indexOf(layer.position) >= 0)) continue;
      const sup = f.supplied.filter((s) => s.by.indexOf(layer.position) >= 0).map((s) => s.char).join("");
      add(w.formation, `${layerZh}补上「${sup}」，${f.chars.join("")}${f.name}成局`);
    }
  }
  return sig;
}

/** 触发字引动权重：只用来判「规则层没认定年份时流年是否引动触发字」与挑月，不进排序分（排序分改由信号集给，见 timingSignalSet.ts） */
const YEAR_W = { core: 3, otherHard: 2, soft: 1, clash: 2, combine: 2, formation: 0 };
const MONTH_W = { core: 3, otherHard: 1, soft: 0, clash: 2, combine: 2, formation: 0 };
/** 一个月算「引动」的最低分：至少一个冲 / 合 / 到位 */
const MONTH_MIN = 2;
const DAY_KIND_ORDER = ["sameChar", "lu", "yuanshen", "clash", "combine"];

function dayReasonZh(g: TriggerDayGroup, t: TimingTarget): string {
  const c = `${g.by.char}日`;
  const tz = targetZh(t);
  switch (g.kind) {
    case "sameChar": return `${c}，${tz}又见同字`;
    case "lu": return `${c}，是${tz}的禄`;
    case "yuanshen": return `${c}，是${tz}的本气天干`;
    case "clash": return `${c}冲${tz}`;
    default: return `${c}合${tz}`;
  }
}

type YMD = { year: number; month: number; day: number };
type YearInfo = {
  yearGz: string;
  luckLayer: PositionedPillar | null;
  annualLayer: PositionedPillar;
  annualArrivals: Arrival[];
  yearFormations: LayerFormation[];
};
type MonthInfo = { layer: PositionedPillar; gz: string; first: YMD | null; last: YMD | null; byLabel: Map<string, YMD>; arrivals: Arrival[]; formations: LayerFormation[] };

/** 时间点里一个信号的存档形状 */
export type TimingPointSignal = { id: TopicSignalId; layer: TopicSignal["layer"]; weight: number; flow: "annual" | "monthFlow"; reasonZh: string; evidenceZh: string; downgraded?: boolean };

type RawPoint = {
  topic: BaziTopic;
  source: "rule" | "signal";
  year: number;
  monthNo: number;
  yearGz: string;
  monthGz: string;
  monthFirst: YMD | null;
  monthLast: YMD | null;
  day: { whenZh: string; dates: YMD[]; kindRank: number } | null;
  /** 排序分 = 信号分 + 规则层互证层数 × ruleLayer */
  score: number;
  signalScore: number;
  ruleLayers: string[];
  signals: TopicSignal[];
  scoreParts: SignalScore["parts"];
  gate: StageGate;
  /** 规则层已认定 most */
  ruleMost: boolean;
  sensitivity: BaziRuleSensitivity;
  /** 事件（带分类与排名，最后统一取舍成句，见 composeEventTexts） */
  events: EventItem[];
  reasonPoints: string[];
  sourceIds: string[];
  /** 大运层阶段点（只到年；同年已有到月的点也照出） */
  stage: boolean;
};

const SENS_RANK: Record<BaziRuleSensitivity, number> = { none: 0, soften: 1, adminOnly: 2 };

/** 规则层的线索级命中（grade = clue），兜底时可顶一层互证 */
export type TimingClueInput = { topic: BaziTopic; year: number; ruleId: string; hitId: string };

/**
 * 规则层线索级命中 → 勾选项（主题是勾选项的直接归；timing 等底层主题看 eventTopic；不推断）。
 * hits 须已过受众过滤；adminOnly 另按 includeAdminOnly 再兜一道。
 */
export function timingCluesFromHits(
  hits: readonly BaziRuleHit[],
  opts: { topics: readonly BaziTopic[]; includeAdminOnly: boolean; eventTopicOf?: (ruleId: string) => BaziTopic | undefined },
): TimingClueInput[] {
  const out: TimingClueInput[] = [];
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    if (h.grade !== "clue" || h.year === null) continue;
    if (h.sensitivity === "adminOnly" && !opts.includeAdminOnly) continue;
    const ev = NON_SECTION_RULE_TOPICS.indexOf(h.topic) >= 0 ? opts.eventTopicOf?.(h.ruleId) : (h.topic as BaziRuleTopic);
    const t = ev ? sectionTopicOf(ev as BaziRuleTopic, opts.topics) : null;
    if (!t) continue;
    if (!out.some((c) => c.topic === t && c.year === h.year && c.ruleId === h.ruleId)) out.push({ topic: t, year: h.year, ruleId: h.ruleId, hitId: baziHitId(h) });
  }
  return out;
}

/** 每项的信号诊断（进 timing.json） */
export type TimingSectionDiagnostics = {
  ruleCandidates: number;
  rulePoints: number;
  fallback: {
    enabled: boolean;
    triggered: boolean;
    /** 未触发或触发后没出点的原因 */
    reasonZh: string;
    admitted: number;
    /** 被门槛挡掉的原因 → 年数 */
    blocked: Record<string, number>;
    /** 有落到本项信号的年份（含被挡掉的） */
    years: Array<{ year: number; score: number; layers: string[]; clue: boolean; admitted: boolean; blockedZh?: string; signals: Array<{ id: TopicSignalId; layer: string; weight: number; downgraded?: boolean }> }>;
  };
};

const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));
const isoOf = (d: YMD) => `${d.year}-${pad2(d.month)}-${pad2(d.day)}`;

/**
 * 公历日期文字：干支年与公历年不一致的月（年末子月、丑月落到下一个公历年）整条带年份「2027/1/8」，否则「1/8」。
 * 同时给存档用的 ISO 日期。
 */
export function gregorianDatesZh(pointYear: number, first: YMD | null, last: YMD | null, dates: readonly YMD[]): { monthRangeZh: string; datesZh: string[]; gregorian: { monthStart: string | null; monthEnd: string | null; dates: string[] } } {
  const all = dates.slice();
  if (first) all.push(first);
  if (last) all.push(last);
  const withYear = all.some((d) => d.year !== pointYear);
  const fmt = (d: YMD) => (withYear ? `${d.year}/${d.month}/${d.day}` : `${d.month}/${d.day}`);
  return {
    monthRangeZh: first && last ? `${fmt(first)}–${fmt(last)}` : "",
    datesZh: dates.map(fmt),
    gregorian: { monthStart: first ? isoOf(first) : null, monthEnd: last ? isoOf(last) : null, dates: dates.map(isoOf) },
  };
}

function signalArchive(s: TopicSignal): TimingPointSignal {
  return { id: s.id, layer: s.layer, weight: s.weight, flow: s.flow, reasonZh: s.reasonZh, evidenceZh: s.evidenceZh, ...(s.downgraded ? { downgraded: true } : {}) };
}

/** 同类信号是否在流月再现（流月冲同一宫、流月开同一库、流月天干冲合同一主题星） */
/**
 * 起算点：干支年 + 干支年内流月序（1 = 寅月，以节为界，同 monthSpanOf）；
 * date = 下单当天的北京日期、atMs = 下单时刻（timingMonthAt 给出；手写的只到月时不做日级过滤）。
 */
export type TimingMonthRef = { year: number; monthNo: number; date?: YMD; atMs?: number };

/**
 * 某一时刻（UTC 毫秒）所在的流月：干支年 + 月序，另带北京日期。流月以节的精确时刻为界，与时区无关
 *（「按北京时间下单时刻」与按 UTC 毫秒是同一时刻）。立春前的一二月属上一干支年的子 / 丑月。
 */
export function timingMonthAt(utcMs: number): TimingMonthRef {
  const bj = new Date(utcMs + 8 * 3600_000);
  const y = bj.getUTCFullYear();
  const date: YMD = { year: y, month: bj.getUTCMonth() + 1, day: bj.getUTCDate() };
  for (let gy = y; gy >= y - 1; gy--) {
    for (let m = 1; m <= 12; m++) {
      const sp = monthSpanOf(gy, m);
      if (utcMs >= sp.start && utcMs < sp.end) return { year: gy, monthNo: m, date, atMs: utcMs };
    }
  }
  throw new Error("时刻无效");
}

/**
 * 起算年的年级点：下单时这一干支年离立春剩下不足这么多天就不出（剩下的时间撑不起「这一年」的说法）；
 * 够的话照出，起止写成「下单日–立春前一天」，原因里注明只算到立春前。
 */
export const TIMING_START_YEAR_MIN_DAYS = 90;

/**
 * 引擎兜底（source = signal）的年龄把关（周岁近似 = 干支年 − 出生公历年，同 baziAgeInYear；只给四柱、算不出年龄时不把关）：
 *   感情：min 岁前不出；婚姻类说法（含「婚」）marriageMin 岁前改说「感情上可能有变动」；max 岁以后只说伴侣身体与相处；
 *   事业：min 岁前不出；max 岁以后改说手上事务 / 名声；
 *   子女：birthMin–birthMax 岁之外不说喜事（生育），只说「子女方面的事」；
 *   长辈：命主 selfMax 岁以后不出；健康不限年龄。
 * 规则层的点由规则表的 ageRange 在匹配层把关，不走这里。
 */
export const TIMING_FALLBACK_AGE = {
  relationship: { min: 18, marriageMin: 20, max: 70 },
  career: { min: 18, max: 65 },
  children: { birthMin: 20, birthMax: 50 },
  elders: { selfMax: 74 },
} as const;

const FALLBACK_LATE_RELATIONSHIP_ZH = "已有伴侣的，留意伴侣的身体，两人多照应、少置气";
const FALLBACK_CHILDREN_ZH = "子女方面的事可能有动静";

/**
 * 感情兜底一律分两句「单身的…；已有伴侣的…」（不知道命主单身还是已有伴侣）。
 * adult = 20 岁起；young = 18–19 岁（不提婚姻）。
 */
const FALLBACK_RELATIONSHIP_ZH: Record<"adult" | "young", Record<SignalEventKind, string>> = {
  adult: {
    palace: "单身的，感情上可能有人出现或有变化；已有伴侣的，婚姻或相处上可能有变动",
    star: "单身的，可能有人或事牵动感情；已有伴侣的，相处上可能有人或事牵动",
    stemCombine: "单身的，可能有新的来往；已有伴侣的，留意外来的人和事牵动感情",
    stemClash: "单身的，感情上留意摩擦；已有伴侣的，相处上留意摩擦",
    tombGain: "单身的，感情上可能有动静；已有伴侣的，相处上可能有动静",
    tombLoss: "单身的，感情上留意聚散；已有伴侣的，留意聚少离多",
    shift: "单身的，感情状况可能有转折；已有伴侣的，婚姻状况可能有转折",
  },
  young: {
    palace: "单身的，感情上可能有人出现或有变化；已有伴侣的，相处上可能有变动",
    star: "单身的，可能有人或事牵动感情；已有伴侣的，相处上可能有人或事牵动",
    stemCombine: "单身的，可能有新的来往；已有伴侣的，留意外来的人和事牵动感情",
    stemClash: "单身的，感情上留意摩擦；已有伴侣的，相处上留意摩擦",
    tombGain: "单身的，感情上可能有动静；已有伴侣的，相处上可能有动静",
    tombLoss: "单身的，感情上留意聚散；已有伴侣的，留意聚少离多",
    shift: "单身的，感情状况可能有转折；已有伴侣的，相处上可能有转折",
  },
};

/**
 * 兜底文案里「到了就应」的说法改成中性：兜底只看到信号（库开、星到、宫动），看不到来的字在原局里实际起什么作用，
 * 所以不说「有一笔钱进来」「有成果」「有喜事」「有新的进展」，只说这方面可能有动静（财到不等于赚钱、星到不等于结婚生子）。
 */
const FALLBACK_NEUTRAL_ZH: Partial<Record<BaziTopic, Partial<Record<SignalEventKind, string>>>> = {
  wealth: { tombGain: "钱财上可能有动静，进出都要看紧" },
  career: { tombGain: "工作上可能有动静" },
  children: { tombGain: FALLBACK_CHILDREN_ZH, stemCombine: FALLBACK_CHILDREN_ZH },
};

/** 兜底事件文字：先换掉「到了就应」的说法，再按年龄改写；返回 null = 这个年龄不出这一项 */
export function fallbackEventForAge(topic: BaziTopic, kind: SignalEventKind, textZh0: string, age: number | null): string | null {
  const textZh = FALLBACK_NEUTRAL_ZH[topic]?.[kind] ?? textZh0;
  if (age === null) return topic === "relationship" ? FALLBACK_RELATIONSHIP_ZH.adult[kind] : textZh;
  switch (topic) {
    case "relationship": {
      const a = TIMING_FALLBACK_AGE.relationship;
      if (age < a.min) return null;
      if (age > a.max) return FALLBACK_LATE_RELATIONSHIP_ZH;
      return FALLBACK_RELATIONSHIP_ZH[age < a.marriageMin ? "young" : "adult"][kind];
    }
    case "career": {
      const a = TIMING_FALLBACK_AGE.career;
      return age < a.min || age > a.max ? null : textZh;
    }
    case "children": {
      const a = TIMING_FALLBACK_AGE.children;
      return age < a.birthMin || age > a.birthMax ? null : textZh;
    }
    case "elders":
      return age > TIMING_FALLBACK_AGE.elders.selfMax ? null : textZh;
    default:
      return textZh;
  }
}

/** year / monthNo（0 = 只到年）是否已早于 notBefore；起算月本月不算过去，起算年的年级点不算过去 */
export function isBeforeTimingMonth(notBefore: TimingMonthRef | null | undefined, year: number, monthNo: number): boolean {
  if (!notBefore) return false;
  if (year !== notBefore.year) return year < notBefore.year;
  return monthNo > 0 && monthNo < notBefore.monthNo;
}

function recurringSignals(yearSignals: readonly TopicSignal[], monthSignals: readonly TopicSignal[]): TopicSignal[] {
  const keys = yearSignals.filter((s) => !s.global).map((s) => s.key);
  return monthSignals.filter((s) => !s.global && keys.indexOf(s.key) >= 0);
}

/**
 * 合成各勾选项的应期点。
 * @param args.chart     排盘结果（BaziChart 或四柱盘）
 * @param args.years     所选跨度内的干支年
 * @param args.topics    勾选项
 * @param args.candidates 应期候选（timingCandidatesFromMatch 的结果）
 * @param args.clues     规则层线索级命中（timingCluesFromHits；兜底时可顶一层）
 * @param args.includeAdminOnly 管理员本人 + 勾选站长专属
 * @param args.fallbackWhenNoCandidates 某项在跨度内没有规则层候选（或候选一个点都出不来）时用信号兜底（缺省 true）
 * @param args.tuning    权重 / 门槛覆盖（只供考题台调参；线上不传，用 TIMING_SIGNAL_WEIGHTS / TIMING_FALLBACK_RULES）
 * @param args.notBefore 起算点（通常 = timingMonthAt(下单时刻)）：早于它的年、同年早于它的月一律不出点。带 date 时再按日：
 *                       日期一律不早于下单当天（北京日期；当天可以留）；引擎在起算月里挑不出当天及以后的引动日就不选这个月（顺延到别的月），
 *                       规则层指定的起算月日子全过了就只到月、不出日期；起算月的起止从下单日算；
 *                       起算年的年级点剩下不足 TIMING_START_YEAR_MIN_DAYS 天不出，够的话起止写「下单日–立春前一天」。
 *                       缺省不过滤（考题台等旧调用行为不变）
 * @returns 每个勾选项最多 maxPerTopic（缺省 3）个点，按时间先后；没有依据的项为空数组
 */
export function composeTimingPoints(args: {
  chart: TimingChart;
  years: readonly number[];
  topics: readonly BaziTopic[];
  candidates: readonly TimingCandidateInput[];
  clues?: readonly TimingClueInput[];
  includeAdminOnly: boolean;
  timing?: TimingOptions;
  maxPerTopic?: number;
  fallbackWhenNoCandidates?: boolean;
  tuning?: TimingSignalTuning;
  notBefore?: TimingMonthRef | null;
  /** 诊断（就地累加漏斗后半段与丢失原因） */
  diagnostics?: TimingDiagnostics;
}): ComposedTimingPoints {
  const { chart } = args;
  const diag = args.diagnostics ?? emptyTimingDiagnostics();
  const opts = args.timing ?? {};
  const max = Math.max(0, Math.floor(args.maxPerTopic ?? BAZI_TIMING_POINTS_MAX));
  const nb = args.notBefore ?? null;
  const past = (y: number, m: number) => isBeforeTimingMonth(nb, y, m);
  const nbIso = nb?.date ? isoOf(nb.date) : null;
  /** 日期不早于下单当天 */
  const dateOk = (d: YMD) => !nbIso || isoOf(d) >= nbIso;
  const isStartMonth = (y: number, m: number) => !!nbIso && !!nb && y === nb.year && m === nb.monthNo;
  /** 起算年的年级点：剩下的天数够不够（不够 = 不出） */
  const startYearRemainOk = (y: number): boolean => {
    if (!nb || nb.atMs === undefined || y !== nb.year) return true;
    return (monthSpanOf(y, 12).end - nb.atMs) / 86_400_000 >= TIMING_START_YEAR_MIN_DAYS;
  };
  const span = args.years.slice();
  const clues = args.clues ?? [];
  const set = createSignalSet(chart, { timing: opts, tuning: args.tuning });
  const W = set.weights;
  const FB = fallbackRulesOf(args.tuning);
  const fallbackOn = args.fallbackWhenNoCandidates !== false;
  const yearCache = new Map<number, YearInfo>();
  const monthCache = new Map<string, MonthInfo>();

  const yearInfo = (y: number): YearInfo => {
    let info = yearCache.get(y);
    if (info) return info;
    const ctx = getTimingContext(chart, { year: y }, opts);
    const annual = ctx.annualSpan.annual;
    const primary = ctx.lucks.find((l) => l.isPrimary) ?? null;
    info = {
      yearGz: annual.ganzhi,
      // 分运：运支不当令（前五年）时大运不参与流月的跨层成局（与 getTimingContext 的 formations 同口径）
      luckLayer: primary && primary.activeParts.indexOf("branch") >= 0 ? { position: "luck", stem: primary.luck.stem, branch: primary.luck.branch } : null,
      annualLayer: { position: "annual", stem: annual.stem, branch: annual.branch },
      annualArrivals: ctx.arrivals.annual,
      yearFormations: primary ? primary.formations : (ctx.formationsWithoutLuck ?? []),
    };
    yearCache.set(y, info);
    return info;
  };
  const monthInfo = (y: number, m: number): MonthInfo => {
    const key = `${y}-${m}`;
    let info = monthCache.get(key);
    if (info) return info;
    const yi = yearInfo(y);
    const sp = monthSpanOf(y, m);
    const layer: PositionedPillar = { position: "monthFlow", stem: sp.stem, branch: sp.branch };
    const days = getDaysOfMonth(chart, y, m);
    const layers: PositionedPillar[] = [];
    if (yi.luckLayer) layers.push(yi.luckLayer);
    layers.push(yi.annualLayer, layer);
    const byLabel = new Map<string, YMD>();
    days.forEach((d) => byLabel.set(d.label, d.date));
    info = {
      layer,
      gz: sp.stem + sp.branch,
      first: days.length ? days[0].date : null,
      last: days.length ? days[days.length - 1].date : null,
      byLabel,
      arrivals: detectArrivals(chart, layer, opts),
      formations: detectFormationsAcrossLayers(chart, layers, opts).filter((f) => f.completedAt === "monthFlow"),
    };
    monthCache.set(key, info);
    return info;
  };

  /** 流年对触发字的引动（只作门：规则层没认定年份时须有） */
  const annualTrigger = (y: number, targets: TimingTarget[]): Signal => {
    const yi = yearInfo(y);
    const annual: Signal = { score: 0, reasons: [] };
    for (let i = 0; i < targets.length; i++) {
      const a = layerSignal(chart, `流年${yi.yearGz}`, yi.annualLayer, yi.annualArrivals, yi.yearFormations, targets[i], YEAR_W);
      annual.score += a.score;
      a.reasons.forEach((r) => pushUniq(annual.reasons, r));
    }
    return annual;
  };

  const pickDay = (y: number, m: number, targets: TimingTarget[], prefer?: string) => {
    let best: { g: TriggerDayGroup; t: TimingTarget; rank: number } | null = null;
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      const q = t.position && isNatalTarget(chart, t) ? { position: t.position, kind: t.kind } : { chars: [t.char] };
      // 已过的日子（早于下单当天）不算
      const groups = findTriggerDays(chart, y, m, q, opts)
        .map((g) => (nbIso ? { ...g, dates: g.dates.filter(dateOk) } : g))
        .filter((g) => g.datesZh.length > 0 && g.dates.length > 0);
      for (let k = 0; k < groups.length; k++) {
        const rank = groups[k].kind === prefer ? -1 : DAY_KIND_ORDER.indexOf(groups[k].kind);
        if (!best || rank < best.rank) best = { g: groups[k], t, rank };
      }
    }
    return best;
  };

  const sortedSignals = (list: readonly TopicSignal[]) => list.slice().sort((a, b) => b.weight - a.weight);

  const raw: RawPoint[] = [];
  const ruleCandCount: Partial<Record<BaziTopic, number>> = {};
  /** 同项同年的否定事件（「不因此破财」这类，多来自大运层规则）：同年别的点里断言同一件事时一并带上，按否定取舍 */
  const negationsOf = new Map<string, EventItem[]>();
  for (let ci = 0; ci < args.candidates.length; ci++) {
    const cand = args.candidates[ci];
    if (args.topics.indexOf(cand.topic) < 0) continue;
    ruleCandCount[cand.topic] = (ruleCandCount[cand.topic] ?? 0) + 1;
    if (cand.sensitivity === "adminOnly" && !args.includeAdminOnly) { diag.dropped.adminOnly += 1; continue; }
    const events = cand.eventPoints.map(softenTimingText).filter((s) => s);
    if (!events.length) { diag.dropped.noEvent += 1; continue; }
    const stage = cand.stage === true;
    const plan: Array<{ year: number; rule: TimingCandidateYearInput | null }> = [];
    if (cand.years) {
      for (let i = 0; i < cand.years.length; i++) {
        if (span.indexOf(cand.years[i].year) < 0) diag.dropped.outOfSpan += 1;
        else if (past(cand.years[i].year, 0)) diag.dropped.past += 1;
        else plan.push({ year: cand.years[i].year, rule: cand.years[i] });
      }
    } else {
      span.forEach((year) => { if (!past(year, 0)) plan.push({ year, rule: null }); });
    }
    // 否定事件按年登记：规则层认定的年份不论这一年出不出点都登记（例如大运层的「不因此破财」只出一个阶段点，或起算年剩下的时间不够不出年级点）
    const registerNegations = (year: number, items: readonly EventItem[]) => {
      items.forEach((e) => {
        if (!EVENT_NEGATION_RE.test(e.text)) return;
        const k = `${cand.topic}|${year}`;
        const list = negationsOf.get(k) ?? [];
        if (!list.some((x) => x.text === e.text)) list.push(e);
        negationsOf.set(k, list);
      });
    };
    plan.forEach((pl) => { if (pl.rule) registerNegations(pl.year, makeEventItems(events, [pl.rule.likelihood === "most" ? 1 : 0, (pl.rule.layers ?? []).length, 0, 0], ci * 100)); });
    // 同一候选同一年只出一个点（规则层同年多月时取最强的月）
    const bestOfYear = new Map<number, RawPoint>();
    let made = 0;
    for (let pi = 0; pi < plan.length; pi++) {
      const { year, rule } = plan[pi];
      const yi = yearInfo(year);
      const ys = set.forTopic(cand.topic, year);
      const sc = set.score(ys);
      const ruleLayers = (rule?.layers ?? []).slice();
      // 理由只留当令那一半的运字，不引运岁之间的关系
      const ruleEvidence = filterLuckEvidence(rule?.evidenceZh ?? [], rule?.luckGanzhi, rule?.luckHalf).slice(0, 2);
      const yearReasons = sortedSignals(ys).slice(0, 2).map((s) => s.reasonZh);
      const score = sc.score + ruleLayers.length * W.ruleLayer;
      // 本点只带本年的命中 id
      const sourceIds = rule?.sourceIds ? rule.sourceIds.slice() : cand.sourceIds.filter((id) => id.endsWith(`@${year}`));
      // 事件排名：规则层认定 most → 互证层数 → 锚点层级（到月 2 > 到年 1 > 大运阶段 0）→ 分值
      const anchor = stage ? 0 : rule?.monthNo ? 2 : 1;
      const base = {
        topic: cand.topic, source: "rule" as const, year, yearGz: yi.yearGz, sensitivity: cand.sensitivity, stage,
        events: makeEventItems(events, [rule?.likelihood === "most" ? 1 : 0, ruleLayers.length, anchor, score], ci * 100), sourceIds,
        signalScore: sc.score, ruleLayers, signals: ys.slice(), scoreParts: sc.parts, gate: set.gateOf(cand.topic, year), ruleMost: rule?.likelihood === "most",
        score,
      };
      /** 引擎推不出月时：规则层给了月就用规则层的月，没给就只到年（规则层已认定该年为应期才有） */
      const fallbackPoint = (lead: string[]): RawPoint | null => {
        if (!rule) return null;
        const reasons: string[] = [];
        yearReasons.forEach((r) => pushUniq(reasons, r));
        lead.forEach((r) => pushUniq(reasons, r));
        ruleEvidence.forEach((r) => pushUniq(reasons, r));
        if (!reasons.length) return null;
        // 规则层给的月已过去：该点作废（不退成年级点，以免把已过的月说成整年）
        if (rule.monthNo && !stage && past(year, rule.monthNo)) { diag.dropped.past += 1; return null; }
        if (rule.monthNo && !stage) {
          const mi = monthInfo(year, rule.monthNo);
          const dayWhen = String(rule.dayWhenZh || "").split("、")[0].trim();
          // 起算月里已过的日子剔掉；全过了就只到月
          const dates = (rule.datesZh ?? []).map((l) => mi.byLabel.get(l)).filter((d): d is YMD => !!d).filter(dateOk);
          return {
            ...base, monthNo: rule.monthNo, monthGz: mi.gz, monthFirst: mi.first, monthLast: mi.last,
            day: dayWhen && dayWhen.indexOf(`${mi.gz}月`) === 0 && dates.length ? { whenZh: dayWhen, dates, kindRank: 9 } : null,
            reasonPoints: reasons,
          };
        }
        if (!startYearRemainOk(year)) { diag.dropped.past += 1; return null; }
        return { ...base, monthNo: 0, monthGz: "", monthFirst: null, monthLast: null, day: null, reasonPoints: reasons };
      };
      let point: RawPoint | null = null;

      if (stage) {
        // 大运层：只出年级（阶段）点；规则层没认定年份时须流年引动触发字
        const trig = cand.targets.length ? annualTrigger(year, cand.targets) : { score: 0, reasons: [] as string[] };
        if (!rule && trig.score <= 0) continue;
        point = rule ? fallbackPoint(trig.reasons.slice(0, 1)) : null;
      } else if (!cand.targets.length) {
        point = fallbackPoint([]);
      } else {
        const trig = annualTrigger(year, cand.targets);
        // 规则层没认定这一年时，必须是流年本身引动了触发字（到位 / 冲合）
        if (!rule && trig.score <= 0) continue;
        let bestM: { m: number; sig: Signal; total: number; recur: TopicSignal[] } | null = null;
        for (let m = 1; m <= 12; m++) {
          if (past(year, m)) continue;
          // 起算月：挑不出当天及以后的引动日就不选（顺延到别的月）
          if (isStartMonth(year, m) && !pickDay(year, m, cand.targets)) continue;
          const mi = monthInfo(year, m);
          const sig: Signal = { score: 0, reasons: [] };
          for (let ti = 0; ti < cand.targets.length; ti++) {
            const s = layerSignal(chart, `流月${mi.gz}`, mi.layer, mi.arrivals, mi.formations, cand.targets[ti], MONTH_W);
            sig.score += s.score;
            s.reasons.forEach((r) => pushUniq(sig.reasons, r));
          }
          const recur = recurringSignals(ys, set.forTopic(cand.topic, year, m));
          const recurScore = set.score(recur).score;
          if (sig.score < MONTH_MIN && recurScore <= 0) continue;
          const total = sig.score + recurScore + (rule?.monthNo === m ? 3 : 0);
          if (!bestM || total > bestM.total) bestM = { m, sig, total, recur };
        }
        if (!bestM) {
          point = fallbackPoint(trig.reasons.slice(0, 1));
        } else {
          const mi = monthInfo(year, bestM.m);
          const day = pickDay(year, bestM.m, cand.targets);
          const reasons: string[] = [];
          yearReasons.forEach((r) => pushUniq(reasons, r));
          trig.reasons.slice(0, 1).forEach((r) => pushUniq(reasons, r));
          bestM.sig.reasons.slice(0, 1).forEach((r) => pushUniq(reasons, r));
          sortedSignals(bestM.recur).slice(0, 1).forEach((s) => pushUniq(reasons, s.reasonZh));
          if (day) pushUniq(reasons, dayReasonZh(day.g, day.t));
          if (!trig.reasons.length && !yearReasons.length) ruleEvidence.forEach((r) => pushUniq(reasons, r));
          point = {
            ...base, monthNo: bestM.m, monthGz: mi.gz, monthFirst: mi.first, monthLast: mi.last,
            signals: ys.concat(bestM.recur),
            day: day ? { whenZh: day.g.whenZh, dates: day.g.dates.slice(), kindRank: day.rank } : null,
            reasonPoints: reasons,
          };
        }
      }
      if (!point) {
        const wasPast = rule && ((rule.monthNo && !stage && past(year, rule.monthNo)) || ((!rule.monthNo || stage) && !startYearRemainOk(year)));
        if (rule && !wasPast) diag.dropped.noEvidence += 1;
        continue;
      }
      made += 1;
      registerNegations(year, point.events);
      const prev = bestOfYear.get(year);
      if (!prev || point.score > prev.score) bestOfYear.set(year, point);
    }
    let kept = Array.from(bestOfYear.values());
    // 大运层：同一条规则跨年只出一个阶段点（分值最高，同分取早）
    if (stage && kept.length > 1) kept = [kept.slice().sort((a, b) => b.score - a.score || a.year - b.year)[0]];
    diag.dropped.sameCandidateYear += made - kept.length;
    kept.forEach((p) => raw.push(p));
  }
  diag.funnel.yearPoints += raw.length;

  // ── 引擎兜底：某项规则层一个点都没出（含没有候选）时，用信号直接合成 ──
  for (let ti = 0; ti < args.topics.length; ti++) {
    const topic = args.topics[ti];
    const rulePoints = raw.filter((p) => p.topic === topic).length;
    const sd: TimingSectionDiagnostics = {
      ruleCandidates: ruleCandCount[topic] ?? 0, rulePoints,
      fallback: { enabled: fallbackOn, triggered: false, reasonZh: "", admitted: 0, blocked: {}, years: [] },
    };
    diag.sections[topic] = sd;
    if (!fallbackOn) { sd.fallback.reasonZh = "兜底已关闭"; continue; }
    if (rulePoints > 0) { sd.fallback.reasonZh = "规则层已出点，不兜底"; continue; }
    if (!set.hasTopic(topic)) { sd.fallback.reasonZh = "原局无此题（无主题星、无宫位），不出点"; continue; }
    sd.fallback.triggered = true;
    const block = (why: string) => { sd.fallback.blocked[why] = (sd.fallback.blocked[why] ?? 0) + 1; return why; };
    for (let yi0 = 0; yi0 < span.length; yi0++) {
      const year = span[yi0];
      if (past(year, 0)) continue;
      // 早于出生等引擎推不了的年份跳过（不拖垮整项）
      try {
        yearInfo(year);
      } catch {
        continue;
      }
      const ys = set.forTopic(topic, year);
      const own = ys.filter((s) => !s.global);
      if (!own.length) continue;
      const sc = set.score(ys);
      const clueHits = clues.filter((c) => c.topic === topic && c.year === year);
      const clue = clueHits.length > 0 && FB.clueCountsAsLayer;
      const distinct = FB.distinctBy === "signal" ? Array.from(new Set(ys.map((s) => s.id))).length : sc.layers.length;
      const count = distinct + (clue ? 1 : 0);
      const row = { year, score: sc.score + (clue ? W.ruleLayer : 0), layers: sc.layers.slice(), clue, admitted: false, signals: ys.map((s) => ({ id: s.id, layer: s.layer, weight: s.weight, ...(s.downgraded ? { downgraded: true } : {}) })) } as TimingSectionDiagnostics["fallback"]["years"][number];
      sd.fallback.years.push(row);
      if (count < FB.minLayers) { row.blockedZh = block(FB.distinctBy === "signal" ? "只有一类信号、无规则层线索" : "只有一层信号、无规则层线索"); continue; }
      const ev = signalEventZh(topic, ys);
      if (!ev) { row.blockedZh = block("没有可用的事件文字"); continue; }
      // 年龄把关（TIMING_FALLBACK_AGE）：不合年龄的不出，或改成合年龄的说法
      const evText = fallbackEventForAge(topic, ev.kind, ev.textZh, baziAgeInYear(chart as unknown as BaziChart, year));
      if (!evText) { row.blockedZh = block("命主这个年龄不出这一项"); continue; }
      // 取月：流月再现同类信号的月；取日：该信号的目标字按 findTriggerDays
      const dayOf = (m: number, recur: readonly TopicSignal[]) => {
        const lead = sortedSignals(recur)[0];
        if (!lead?.target) return null;
        const t: TimingTarget = { char: lead.target.char, kind: lead.target.kind, position: lead.target.position };
        const prefer = lead.id === "stemTopic" ? (lead.stemRelation === "combine" ? "combine" : "clash") : "clash";
        return pickDay(year, m, [t], prefer);
      };
      let bestM: { m: number; recur: TopicSignal[]; w: number } | null = null;
      for (let m = 1; m <= 12; m++) {
        if (past(year, m)) continue;
        const recur = recurringSignals(ys, set.forTopic(topic, year, m));
        const w = set.score(recur).score;
        // 起算月：挑不出当天及以后的引动日就不选
        if (w > 0 && isStartMonth(year, m) && !dayOf(m, recur)) continue;
        if (w > 0 && (!bestM || w > bestM.w)) bestM = { m, recur, w };
      }
      if (!bestM && !startYearRemainOk(year)) { row.blockedZh = block("起算年剩下的时间不够"); diag.dropped.past += 1; continue; }
      row.admitted = true;
      sd.fallback.admitted += 1;
      const yiy = yearInfo(year);
      const reasons: string[] = [];
      sortedSignals(ys).slice(0, 3).forEach((s) => pushUniq(reasons, s.reasonZh));
      const base = {
        topic, source: "signal" as const, year, yearGz: yiy.yearGz, sensitivity: "none" as BaziRuleSensitivity, stage: false,
        events: makeEventItems([evText], [0, 0, 1, row.score], 0),
        sourceIds: clueHits.map((c) => c.hitId), signalScore: sc.score, ruleLayers: clue ? ["clue"] : [], scoreParts: sc.parts,
        gate: set.gateOf(topic, year), ruleMost: false, score: row.score,
      };
      if (!bestM) {
        raw.push({ ...base, monthNo: 0, monthGz: "", monthFirst: null, monthLast: null, day: null, signals: ys.slice(), reasonPoints: reasons });
        continue;
      }
      const mi = monthInfo(year, bestM.m);
      const lead = sortedSignals(bestM.recur)[0];
      pushUniq(reasons, lead.reasonZh);
      let day: RawPoint["day"] = null;
      const d = dayOf(bestM.m, bestM.recur);
      if (d) {
        day = { whenZh: d.g.whenZh, dates: d.g.dates.slice(), kindRank: d.rank };
        pushUniq(reasons, dayReasonZh(d.g, d.t));
      }
      raw.push({ ...base, monthNo: bestM.m, monthGz: mi.gz, monthFirst: mi.first, monthLast: mi.last, day, signals: ys.concat(bestM.recur), reasonPoints: reasons });
    }
    if (!sd.fallback.admitted) sd.fallback.reasonZh = sd.fallback.years.length ? "跨度内每一年都没过互证门槛，不出点" : "跨度内没有落到本项的信号，不出点";
    else sd.fallback.reasonZh = `兜底出点候选 ${sd.fallback.admitted} 年`;
    diag.funnel.signalPoints += sd.fallback.admitted;
  }

  const out: ComposedTimingPoints = {};
  for (let ti = 0; ti < args.topics.length; ti++) {
    const topic = args.topics[ti];
    // 同一项同年同月的多条候选并成一点（互证：信号分同年相同只计一次，规则层互证层取并集；原因与事件并列）
    const merged = new Map<string, RawPoint>();
    const keys: string[] = [];
    for (let i = 0; i < raw.length; i++) {
      const p = raw[i];
      if (p.topic !== topic) continue;
      const key = `${p.year}-${p.monthNo}`;
      const m = merged.get(key);
      if (!m) {
        merged.set(key, { ...p, events: p.events.slice(), reasonPoints: p.reasonPoints.slice(), sourceIds: p.sourceIds.slice(), ruleLayers: p.ruleLayers.slice(), signals: p.signals.slice() });
        keys.push(key);
        continue;
      }
      diag.dropped.mergedAway += 1;
      const strongerDay = p.day && (!m.day || p.day.kindRank < m.day.kindRank) ? p.day : m.day;
      p.ruleLayers.forEach((l) => { if (m.ruleLayers.indexOf(l) < 0) m.ruleLayers.push(l); });
      m.score = m.signalScore + m.ruleLayers.length * W.ruleLayer;
      m.ruleMost = m.ruleMost || p.ruleMost;
      m.day = strongerDay;
      p.events.forEach((e) => m.events.push(e));
      m.stage = m.stage || p.stage;
      p.reasonPoints.forEach((r) => pushUniq(m.reasonPoints, r));
      p.sourceIds.forEach((s) => pushUniq(m.sourceIds, s));
      if (SENS_RANK[p.sensitivity] > SENS_RANK[m.sensitivity]) m.sensitivity = p.sensitivity;
    }
    diag.funnel.merged += keys.length;
    // 只到年的点排在到月的点之后（同年已有到月的点时不再单出年级点）
    const all = keys.map((k) => merged.get(k)!);
    const monthYears = all.filter((p) => p.monthNo > 0).map((p) => p.year);
    const usable = all.filter((p) => p.monthNo > 0 || p.stage || monthYears.indexOf(p.year) < 0);
    diag.dropped.mergedAway += all.length - usable.length;
    diag.funnel.merged -= all.length - usable.length;
    const gateRank = (p: RawPoint) => (p.gate.state === true ? 0 : p.gate.state === "undetermined" ? 1 : 2);
    const monthRank = (p: RawPoint) => (FB.monthFirst ? Number(p.monthNo > 0) : 0);
    const sorted = usable.sort((a, b) => monthRank(b) - monthRank(a) || b.score - a.score || gateRank(a) - gateRank(b) || a.year - b.year || a.monthNo - b.monthNo);
    const ranked = sorted.slice(0, max);
    diag.dropped.truncated += sorted.length - ranked.length;
    diag.funnel.output += ranked.length;
    const drafts: TimingPointDraft[] = ranked.map((p, i) => {
      // 兜底点只有一条函数文案，不走取舍
      const ev = p.source === "signal"
        ? { eventPoints: p.events.map((e) => e.text), eventZh: "", causes: [] as string[], dropped: [] as string[] }
        : composeEventTexts(topic, p.events.concat((negationsOf.get(`${topic}|${p.year}`) ?? []).filter((n) => {
          const x = EVENT_NEGATION_RE.exec(n.text)?.[1] ?? "";
          return !p.events.some((e) => e.text === n.text) && p.events.some((e) => !!x && e.text.indexOf(x) >= 0);
        })), BAZI_TIMING_EVENTS_MAX);
      const reasonsRaw = ev.causes.concat(p.reasonPoints);
      // 起算月 / 起算年：起止从下单日算；起算年的年级点注明只算到立春前
      let first = p.monthNo > 0 ? p.monthFirst : null;
      let last = p.monthNo > 0 ? p.monthLast : null;
      if (p.monthNo > 0 && isStartMonth(p.year, p.monthNo) && first && !dateOk(first)) first = nb!.date!;
      if (p.monthNo === 0 && nb?.date && nb.atMs !== undefined && p.year === nb.year) {
        first = nb.date;
        last = monthInfo(p.year, 12).last;
        reasonsRaw.unshift("这一年从下单时算起，只剩到立春前的这段时间");
      }
      const reasonPoints: string[] = [];
      reasonsRaw.map((r) => softenTimingText(flattenNestedParens(zhEvidenceText(r)))).forEach((r) => pushUniq(reasonPoints, r));
      reasonPoints.splice(6);
      const eventPoints = ev.eventPoints.map(softenTimingText).filter(Boolean);
      const g = gregorianDatesZh(p.year, first, last, p.day ? p.day.dates : []);
      // 「most」只作内部排序与时间轴实心点：排第一，且规则层已认定，或（≥ 2 层互证且大运阶段门通过）
      const layerCount = set.score(p.signals.filter((s) => s.flow === "annual")).layers.length + (p.ruleLayers.length ? 1 : 0);
      const most = i === 0 && (p.ruleMost || (layerCount >= 2 && p.gate.state === true));
      return {
        id: `tp-${topic}-${p.year}-${p.monthNo}`,
        topic,
        year: p.year,
        monthNo: p.monthNo,
        whenZh: p.monthNo > 0 ? `${p.yearGz}年${p.day ? p.day.whenZh : `${p.monthGz}月`}` : `${p.yearGz}年`,
        monthRangeZh: g.monthRangeZh,
        datesZh: g.datesZh,
        eventZh: softenTimingText(p.source === "signal" ? sentenceZh(eventPoints) : ev.eventZh || eventDraftZh(eventPoints)),
        reasonZh: sentenceZh(reasonPoints),
        likelihood: most ? "most" : "possible",
        score: p.score,
        sensitivity: p.sensitivity,
        eventPoints,
        reasonPoints,
        sourceIds: p.sourceIds.slice(),
        source: p.source,
        signals: p.signals.map(signalArchive),
        scoreParts: { signal: p.signalScore, ruleLayers: p.ruleLayers.slice(), ruleLayerWeight: W.ruleLayer, layers: p.scoreParts.slice() },
        gate: { state: p.gate.state, evidenceZh: p.gate.evidenceZh.slice(0, 3) },
        gregorian: g.gregorian,
        ...(ev.dropped.length ? { droppedEventPoints: ev.dropped } : {}),
      };
    });
    drafts.sort((a, b) => a.year - b.year || a.monthNo - b.monthNo);
    out[topic] = drafts;
  }
  return out;
}

/**
 * 规则原文里的保证性 / 分级说法换成保守口径（「必有」→「容易有」，「较」「最可能」去掉等），
 * 保证时间点的函数原文与给模型的要点里都不出现 BAZI_TIMING_DISALLOWED_RE 里的词。
 */
const SOFTEN_MAP: Array<[RegExp, string]> = [
  [/最可能/g, "可能"], [/比较/g, ""], [/较/g, ""],
  [/必有/g, "容易有"], [/必遭/g, "容易遭"], [/必见/g, "容易见"], [/必主/g, "主"],
  [/必将|必会|必然|必定|注定|铁定/g, "容易"], [/一定|肯定/g, "可能"],
  [/精确|精准|准确/g, "大致"], [/绝对|百分之百|毫无疑问/g, ""],
  [/可能可能/g, "可能"], [/容易容易/g, "容易"],
];
export function softenTimingText(text: string): string {
  // 否定说法先换成不含禁词的同义说法并保护起来，免得「不一定」被换成「不可能」、「未必有」被换成「未容易有」（结论反）
  let s = String(text || "").trim()
    .replace(/不一定|不肯定|未必|不见得/g, "\u0001")
    .replace(/不必|何必/g, "\u0002");
  for (let i = 0; i < SOFTEN_MAP.length; i++) s = s.replace(SOFTEN_MAP[i][0], SOFTEN_MAP[i][1]);
  // 兜底：映射没覆盖到的词直接去掉；单独的「必」换成「容易」（「必须」换成「须」）
  s = s.replace(new RegExp(BAZI_TIMING_DISALLOWED_RE.source, "g"), "").replace(/必须/g, "须").replace(/必/g, "容易").replace(/容易容易/g, "容易");
  return s.replace(/\u0001/g, "不见得").replace(/\u0002/g, "不用").trim();
}

/**
 * 依据文字里与大运有关的句子按分运过滤：不当令那一半的运字（前五年的运支、后五年的运干）不进理由；
 * 运岁之间的关系（大运与流年 / 流月互相冲合刑穿、又没有原局字参与的）不进理由。干转支之年、十年统看不按半过滤。
 */
const LUCK_WORD_RE = /大运|运干|运支/;
const FLOW_WORD_RE = /流年|流月|太岁/;
const RELATION_WORD_RE = /冲|合|刑|穿|害|破|会|克/;
const NATAL_REF_RE = /[年月日时][干支柱]|日主|原局|三合|三会|三刑|拱/;
export function filterLuckEvidence(lines: readonly string[], luckGanzhi?: string, luckHalf?: BaziLuckHalf): string[] {
  const gz = String(luckGanzhi || "");
  const inactive = gz.length === 2 && luckHalf === "stem" ? gz.charAt(1) : gz.length === 2 && luckHalf === "branch" ? gz.charAt(0) : "";
  const inactiveRe = inactive ? new RegExp(`(?:大运|运干|运支|运)[的]?[「“]?${inactive}|${inactive}[」”]?运`) : null;
  return lines.filter((line) => {
    const t = String(line || "");
    if (!LUCK_WORD_RE.test(t)) return true;
    if (FLOW_WORD_RE.test(t) && RELATION_WORD_RE.test(t) && !NATAL_REF_RE.test(t)) return false;
    if (inactiveRe && inactiveRe.test(gz ? t.split(gz).join("") : t)) return false;
    return true;
  });
}

// ─── 同一时间点里多条规则的取舍与成句 ───────────────────────
//
// 同主题多条规则落到同一时间点时（M2）：
//   1. 每条事件先拆「起因：结果」（冒号前 ≤ 16 字的起因进原因要点），再按结果分三类：
//      limit（限制 / 否定：卡住、结不了、谈不成、不宜、不因此…）、caution（要留意：破财、病灾、分离、官司…）、positive（应期、有进展）；
//   2. 否定句「不因此 X」「不至于因此 X」否掉同点里断言 X 的事件（如「不因此破财」否掉「破财」）：被否的不进事件，只进存档；
//   3. 排序按确定程度（规则层认定 most）→ 互证层数 → 锚点层级（到月 > 到年 > 大运阶段）→ 点的分值，不按插入顺序；
//      截断到 3 条时，有 limit 就至少留一条 limit，有 caution 也至少留一条 caution（凶的委婉说，但不省略）；
//   4. 成句：正面在前，限制用「不过…」带着说，要留意的用「也要留意…」；感情一项不知道命主单身还是已有伴侣，
//      分「单身的，…；已有伴侣的，…」两边说，婚恋正面与谈婚论嫁的限制归单身一边，伴侣身体 / 分离 / 外遇归已有伴侣一边。

export type EventClass = "limit" | "caution" | "positive";
export type EventItem = { text: string; cause: string; cls: EventClass; rank: number[]; order: number };

const EVENT_LIMIT_RE = /卡住|结不了|成不了|谈不成|不成|难成|受阻|阻滞|不宜|不因此|不至于|难以|拖住|落空|压制/;
const EVENT_CAUTION_RE = /破财|耗损|损耗|耗财|受困|官司|是非|口舌|纠纷|争执|摩擦|病|灾|伤|分离|分手|分开|离婚|离异|聚散|外遇|小人|受骗|被骗|损失|意外|手术|留意|小心|防/;
const EVENT_NEGATION_RE = /不(?:会|至于)?因此([^，。；、（）\s]{1,6})/;
/** 已有伴侣一边的事 */
const EVENT_PARTNER_RE = /另一半|伴侣|配偶|夫妻(?!星)|对方|分离|分手|分开|离婚|离异|外遇|第三者|暗桃花|守好分寸|聚散/;

/** 「起因：结果」拆开（起因短于 16 字才算） */
function splitEventCause(text: string): { cause: string; body: string } {
  const m = /^([^：:。；，]{1,16})[：:]\s*(.+)$/.exec(text);
  return m ? { cause: m[1].trim(), body: m[2].trim() } : { cause: "", body: text };
}

function classifyEvent(body: string): EventClass {
  if (EVENT_LIMIT_RE.test(body)) return "limit";
  if (EVENT_CAUTION_RE.test(body)) return "caution";
  return "positive";
}

/** 死亡类说法只写到「身体或安全上要格外留意」（「死账」「制不死」这类不是死亡，不在内） */
const EVENT_DEATH_RE = /[、，,或]?\s*有?(?:去世|过世|离世|身亡|丧命|亡故|病故|夭折|寿终|有丧|丧事|丧偶|丧夫|丧妻|丧父|丧母|丧亲|死亡|身故|殒命|性命之忧|有不测)(?:之忧|之灾|之险|之兆)?/g;
export function softenDeathZh(text: string): string {
  if (!new RegExp(EVENT_DEATH_RE.source).test(text)) return text;
  const s = text.replace(EVENT_DEATH_RE, "，身体或安全上要格外留意").replace(/^，/, "").replace(/(，身体或安全上要格外留意)+/g, "，身体或安全上要格外留意");
  return s;
}

function makeEventItems(texts: readonly string[], rank: number[], startOrder: number): EventItem[] {
  const out: EventItem[] = [];
  for (let i = 0; i < texts.length; i++) {
    const t = softenDeathZh(softenTimingText(zhEvidenceText(texts[i])));
    if (!t) continue;
    const { cause, body } = splitEventCause(t);
    out.push({ text: body, cause, cls: classifyEvent(body), rank, order: startOrder + i });
  }
  return out;
}

function rankCmp(a: EventItem, b: EventItem): number {
  for (let i = 0; i < Math.max(a.rank.length, b.rank.length); i++) {
    const d = (b.rank[i] ?? 0) - (a.rank[i] ?? 0);
    if (d) return d;
  }
  return a.order - b.order;
}

const stripTail = (s: string) => String(s || "").trim().replace(/[。；;，,\s]+$/, "");
const stripLead = (s: string, re: RegExp) => s.replace(re, "").trim();

/**
 * 取舍并成句（规则见上）。返回进提示词的要点（≤ max 条）、事件草稿、要进原因的起因、被丢掉的事件原文（存档）。
 */
/** 感情隐私用词：桃花、暗桃花只说「单身的异性缘好、已有伴侣的人缘佳」，不写外遇、第三者、暗地里的感情这类字眼 */
const PRIVACY_WORD_RE = /外遇|婚外情?|第三者|第三方|出轨|偷情|小三|地下情|情人|暗地里的?情缘|暗地里的?感情|暗中的?感情|外面有(?:人|感情|情)|诱惑|离意|外人的份/;
export function softenRelationshipPrivacy(text: string): string {
  const t = String(text || "");
  const partnerSide = /已有伴侣的|已婚的/.test(t) || (!/单身的|未婚的/.test(t) && EVENT_PARTNER_RE.test(t.replace(/暗桃花/g, "")));
  if (!/暗桃花/.test(t) && !PRIVACY_WORD_RE.test(t) && !(partnerSide && /桃花/.test(t))) return t;
  const m = /^([^：:。；，]{1,16})[：:]\s*/.exec(t);
  const lead = m && !/单身的|未婚的|已有伴侣的|已婚的/.test(m[1]) ? `${m[1].trim()}：` : "";
  const single = /单身的|未婚的/.test(t);
  const partner = /已有伴侣的|已婚的/.test(t) || (!single && EVENT_PARTNER_RE.test(t.replace(/暗桃花/g, "")));
  if (partner && !single) return `${lead}已有伴侣的，人缘佳，往来的朋友多`;
  if (single && !partner) return `${lead}单身的，异性缘好`;
  return `${lead}单身的，异性缘好；已有伴侣的，人缘佳`;
}

export function composeEventTexts(topic: BaziTopic, items: readonly EventItem[], max: number): { eventPoints: string[]; eventZh: string; causes: string[]; dropped: string[] } {
  if (topic === "relationship") items = items.map((e) => { const t = softenRelationshipPrivacy(e.text); return t === e.text ? e : { ...e, text: t, cls: classifyEvent(t) }; });
  // 感情：一条里先说桃花、再说「已有伴侣的…」的，拆成两条分归两边
  const expanded: EventItem[] = [];
  items.forEach((e) => {
    const parts = topic === "relationship" ? e.text.split(/[；;，,]\s*(?=已有伴侣的|已婚的)/).map((x) => x.trim()).filter(Boolean) : [e.text];
    parts.forEach((t, i) => expanded.push(i === 0 && parts.length === 1 ? e : { ...e, text: t, cls: classifyEvent(t), cause: i === 0 ? e.cause : "" }));
  });
  // 去重：同文取排名高的；一条的文字整个包含在另一条里的，留长的那条（占两者里靠前的位置）
  const dropped: string[] = [];
  const uniq: EventItem[] = [];
  expanded.sort(rankCmp).forEach((e) => {
    const body = stripTail(e.text);
    const neg = (x: EventItem) => EVENT_NEGATION_RE.test(x.text);
    // 否定句不参与包含去重（「不因此破财」包含「破财」，那是否定，交给下一步）
    if (uniq.some((u) => u.text === e.text || (!neg(u) && !neg(e) && stripTail(u.text).indexOf(body) >= 0))) return;
    const k = neg(e) ? -1 : uniq.findIndex((u) => !neg(u) && body.indexOf(stripTail(u.text)) >= 0);
    if (k >= 0) uniq[k] = { ...e, rank: uniq[k].rank, order: uniq[k].order, cls: e.cls };
    else uniq.push(e);
  });
  // 否定句否掉同点里断言同一件事的事件
  const negated = new Map<EventItem, string>();
  for (let i = 0; i < uniq.length; i++) {
    const m = EVENT_NEGATION_RE.exec(uniq[i].text);
    if (m) negated.set(uniq[i], m[1]);
  }
  let alive = uniq.filter((e) => {
    if (negated.has(e)) return true;
    const hit = Array.from(negated.values()).some((x) => e.text.indexOf(x) >= 0);
    if (hit) dropped.push(e.cause ? `${e.cause}：${e.text}` : e.text);
    return !hit;
  });
  // 截断：按排名取前 max，保证留一条限制类（没有限制类就留一条要留意的）
  const kept = alive.slice(0, Math.max(1, max));
  const ensure = (cls: EventClass) => {
    if (kept.some((e) => e.cls === cls)) return true;
    const e = alive.find((x) => x.cls === cls);
    if (!e) return false;
    if (kept.length < Math.max(1, max)) { kept.push(e); return true; }
    // 换掉排名最低的正面条目；没有正面的换最后一条非限制类——限制类一条都不换掉
    let k = -1;
    for (let i = kept.length - 1; i >= 0; i--) if (kept[i].cls === "positive") { k = i; break; }
    if (k < 0) for (let i = kept.length - 1; i >= 0; i--) if (kept[i].cls !== "limit") { k = i; break; }
    if (k < 0) return false;
    kept[k] = e;
    return true;
  };
  ensure("limit");
  ensure("caution");
  alive.forEach((e) => { if (kept.indexOf(e) < 0) dropped.push(e.cause ? `${e.cause}：${e.text}` : e.text); });
  alive = kept.slice().sort(rankCmp);
  const causes: string[] = [];
  alive.forEach((e) => pushUniq(causes, e.cause));
  const render = (e: EventItem): string => {
    const t = stripTail(e.text);
    const x = negated.get(e);
    if (x === undefined) return t;
    const soft = t.replace(/不(?:会|至于)?因此/, "不至于因此");
    return dropped.some((d) => d.indexOf(x) >= 0) ? `虽有${x}的苗头，${soft}` : soft;
  };
  const pos = alive.filter((e) => e.cls === "positive").map(render);
  // 否定句自带转折（「虽有…，不至于…」），不再加「不过」
  const negLim = alive.filter((e) => e.cls === "limit" && negated.has(e)).map(render);
  const lim = alive.filter((e) => e.cls === "limit" && !negated.has(e)).map(render);
  const cau = alive.filter((e) => e.cls === "caution").map(render);

  if (topic === "relationship") {
    const isPartner = (e: EventItem) => EVENT_PARTNER_RE.test(e.text);
    const single = alive.filter((e) => !isPartner(e) && e.cls !== "caution");
    const partner = alive.filter((e) => isPartner(e) || e.cls === "caution");
    const sPos = single.filter((e) => e.cls === "positive").map(render).map((t) => stripLead(t, /^单身的[人]?[，、,]?/));
    const sLim = single.filter((e) => e.cls === "limit").map(render).map((t) => stripLead(t, /^单身的[人]?[，、,]?/));
    let singleZh = sPos.join("，");
    if (sLim.length) singleZh = singleZh ? `${singleZh}，不过${sLim.join("，")}` : sLim.join("，");
    if (!singleZh) singleZh = "感情上的事容易有起伏，别急着下定论";
    let partnerZh = partner.map(render).map((t) => stripLead(t, /^已有伴侣的[人]?[，、,]?|^已婚的[人]?[，、,]?/)).join("，");
    if (!partnerZh) partnerZh = "感情会被牵动，多沟通、多体谅";
    return {
      eventPoints: [`单身的：${singleZh}`, `已有伴侣的：${partnerZh}`],
      eventZh: `留意这段时间，可能碰上感情上的动静：单身的，${singleZh}；已有伴侣的，${partnerZh}。`,
      causes, dropped,
    };
  }

  const cauBody = cau.map((t) => stripLead(t, /^(?:要)?(?:留意|小心|提防)/));
  const points: string[] = pos.slice();
  lim.forEach((t) => points.push(pos.length ? `不过${t}` : t));
  negLim.forEach((t) => points.push(t));
  const lead = pos.length + lim.length + negLim.length > 0;
  cauBody.forEach((t, i) => points.push(lead ? `也要留意${t}` : cau[i]));
  // 正面在前；限制用「不过」紧跟正面（逗号）；否定句、要留意的另起（分号）
  let body = pos.join("；");
  if (lim.length) body = body ? `${body}，不过${lim.join("，")}` : lim.join("；");
  if (negLim.length) body = body ? `${body}；${negLim.join("；")}` : negLim.join("；");
  if (cau.length) body = body ? `${body}${pos.length && !lim.length && !negLim.length ? "，" : "；"}也要留意${cauBody.join("，")}` : cau.join("；");
  const eventZh = body ? `留意这段时间，可能碰上：${body}。` : "";
  return { eventPoints: points, eventZh, causes, dropped };
}

/** 括号套括号拍平：里层括号改成逗号，「前后（交运前一年，下一步运将到（2028 年交入戊子运））」→「前后（交运前一年，下一步运将到，2028 年交入戊子运）」 */
export function flattenNestedParens(text: string): string {
  let depth = 0;
  let out = "";
  for (const ch of String(text || "")) {
    if (ch === "（" || ch === "(") {
      depth += 1;
      out += depth === 1 ? "（" : "，";
    } else if (ch === "）" || ch === ")") {
      if (depth === 1) out += "）";
      depth = Math.max(0, depth - 1);
    } else out += ch;
  }
  return out.replace(/，，+/g, "，").replace(/（，/g, "（");
}

/** 事件草稿：保守口径「留意这段时间，可能碰上：…」 */
function eventDraftZh(points: readonly string[]): string {
  const parts = points.map((p) => String(p || "").trim().replace(/[。；;，,\s]+$/, "")).filter(Boolean);
  return parts.length ? `留意这段时间，可能碰上：${parts.join("；")}。` : "";
}

/** 要点 → 草稿句：去掉各条末尾标点，用「；」连起来，句号收尾 */
function sentenceZh(points: readonly string[]): string {
  const parts = points.map((p) => String(p || "").trim().replace(/[。；;，,\s]+$/, "")).filter(Boolean);
  return parts.length ? `${parts.join("；")}。` : "";
}

/** 草稿 → 前台字段（去掉内部字段） */
export function toBaziTimingPoint(d: TimingPointDraft): BaziTimingPoint {
  return { year: d.year, whenZh: d.whenZh, monthRangeZh: d.monthRangeZh, datesZh: d.datesZh.slice(), eventZh: d.eventZh, reasonZh: d.reasonZh, likelihood: d.likelihood };
}
