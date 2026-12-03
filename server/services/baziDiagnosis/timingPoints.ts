/**
 * 应期点合成（站长 2026-12-03：「应期不要写死，要写最可能发生的时间点，比方说甲月庚日，乙月巳日，并列出原因跟事件」）。
 *
 * 函数先定时间，模型只润色文字：
 *   规则层给出的应期候选（某规则在某年成「应期」，带触发字）
 *     → 引擎找出跨度内岁运对触发字「到位」/ 冲合 / 补齐成局的流年
 *     → 该年里引动触发字的流月（干支月）
 *     → 该月里引动触发字的日（干支日，findTriggerDays 给出公历日期）。
 * 每个勾选项按依据强弱排序，最多取前三：第一条 most，其余 possible（只作排序，不转成分级文案）；输出按时间先后。没有足够依据就不出点。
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
 * 规则与课程内容不在本文件：这里只用引擎的确定性计算（到位、冲合、成局、流日）。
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
  type TimingContext,
  type TimingOptions,
  type TriggerDayGroup,
} from "../../../shared/bazi";
import type { BaziTimingPoint, BaziTopic } from "../../../shared/baziDiagnosis";
import { DEFAULT_TOPIC_PALACES, DEFAULT_TOPIC_STARS } from "../../../shared/baziRules/matcher";
import { selMatches } from "../../../shared/baziRules/predicates";
import type { BaziRuleHit, BaziRuleSensitivity, BaziRuleTopic, BaziTimingCandidate } from "../../../shared/baziRules/types";
import { BAZI_TIMING_DISALLOWED_RE } from "./constants";
import { baziHitId, sectionTopicOf } from "./hits";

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
}

export type ComposedTimingPoints = Partial<Record<BaziTopic, TimingPointDraft[]>>;

/** 每项最多几个时间点 */
export const BAZI_TIMING_POINTS_MAX = 3;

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
      const sels = gender === "female" ? st.female : st.male;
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
};

export function emptyTimingDiagnostics(): TimingDiagnostics {
  return {
    funnel: { candidates: 0, routed: 0, filtered: 0, yearPoints: 0, merged: 0, output: 0 },
    routing: { direct: 0, byEventTopic: 0, byInference: 0, notSelected: 0, unroutable: 0 },
    dropped: { adminOnly: 0, triggerUnparsed: 0, outOfSpan: 0, noEvent: 0, noEvidence: 0, sameCandidateYear: 0, mergedAway: 0, truncated: 0 },
    unroutableSamples: [],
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
      for (let k = 0; k < related.length; k++) {
        pushUniq(c.sourceIds, baziHitId(related[k]));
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
          year: rc.year, likelihood: rc.likelihood, layers: rc.layers.slice(),
          ...(rc.monthNo ? { monthNo: rc.monthNo } : {}),
          ...(rc.monthGanzhi ? { monthGanzhi: rc.monthGanzhi } : {}),
          ...(rc.monthRangeZh ? { monthRangeZh: rc.monthRangeZh } : {}),
          ...(rc.dayWhenZh ? { dayWhenZh: rc.dayWhenZh } : {}),
          ...(rc.datesZh?.length ? { datesZh: rc.datesZh.slice() } : {}),
          evidenceZh: rc.evidenceZh.slice(),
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
      pushUniq(c.sourceIds, baziHitId(h));
      pushUniq(c.eventPoints, h.conclusionZh);
      c.targets = uniqTargets(c.targets.concat(targets));
      if (!c.years!.some((y) => y.year === h.year && y.monthNo === h.month?.monthNo)) {
        c.years!.push({
          year: h.year, likelihood: "possible",
          ...(h.month ? { monthNo: h.month.monthNo, monthGanzhi: h.month.ganzhi, monthRangeZh: h.month.rangeZh } : {}),
          evidenceZh: h.evidenceZh.slice(),
        });
      }
    }
  }
  const out = order.map((k) => byKey.get(k)!);
  for (let i = 0; i < out.length; i++) {
    if (!out[i].eventPoints.length) out[i].eventPoints = (conclusions.get(out[i]) ?? []).slice(0, 3);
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
      if ((f.chars as readonly string[]).indexOf(t.char) < 0) continue;
      if (!f.supplied.some((s) => s.by.indexOf(layer.position) >= 0)) continue;
      const sup = f.supplied.filter((s) => s.by.indexOf(layer.position) >= 0).map((s) => s.char).join("");
      add(w.formation, `${layerZh}补上「${sup}」，${f.chars.join("")}${f.name}成局`);
    }
  }
  return sig;
}

const YEAR_W = { core: 3, otherHard: 2, soft: 1, clash: 2, combine: 2, formation: 2 };
const LUCK_W = { core: 1, otherHard: 1, soft: 0, clash: 1, combine: 1, formation: 0 };
const MONTH_W = { core: 3, otherHard: 1, soft: 0, clash: 2, combine: 2, formation: 3 };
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

type YearInfo = {
  ctx: TimingContext;
  yearGz: string;
  annualLayer: PositionedPillar;
  luckLayer: PositionedPillar | null;
  luckGz: string | null;
  luckEffective: "stem" | "branch" | "whole" | null;
  luckArrivals: Arrival[];
  yearFormations: LayerFormation[];
};
type MonthInfo = { layer: PositionedPillar; gz: string; rangeZh: string; arrivals: Arrival[]; formations: LayerFormation[] };

type RawPoint = {
  topic: BaziTopic;
  year: number;
  monthNo: number;
  yearGz: string;
  monthGz: string;
  monthRangeZh: string;
  day: { whenZh: string; datesZh: string[]; kindRank: number } | null;
  score: number;
  sensitivity: BaziRuleSensitivity;
  eventPoints: string[];
  reasonPoints: string[];
  sourceIds: string[];
};

const SENS_RANK: Record<BaziRuleSensitivity, number> = { none: 0, soften: 1, adminOnly: 2 };

/**
 * 合成各勾选项的应期点。
 * @param args.chart     排盘结果（BaziChart 或四柱盘）
 * @param args.years     所选跨度内的干支年
 * @param args.topics    勾选项
 * @param args.candidates 应期候选（timingCandidatesFromMatch 的结果）
 * @param args.includeAdminOnly 管理员本人 + 勾选站长专属
 * @returns 每个勾选项最多 maxPerTopic（缺省 3）个点，按时间先后；没有依据的项为空数组
 */
export function composeTimingPoints(args: {
  chart: TimingChart;
  years: readonly number[];
  topics: readonly BaziTopic[];
  candidates: readonly TimingCandidateInput[];
  includeAdminOnly: boolean;
  timing?: TimingOptions;
  maxPerTopic?: number;
  /** 诊断（就地累加漏斗后半段与丢失原因） */
  diagnostics?: TimingDiagnostics;
}): ComposedTimingPoints {
  const { chart } = args;
  const diag = args.diagnostics ?? emptyTimingDiagnostics();
  const opts = args.timing ?? {};
  const max = Math.max(0, Math.floor(args.maxPerTopic ?? BAZI_TIMING_POINTS_MAX));
  const span = args.years.slice();
  const yearCache = new Map<number, YearInfo>();
  const monthCache = new Map<string, MonthInfo>();

  const yearInfo = (y: number): YearInfo => {
    let info = yearCache.get(y);
    if (info) return info;
    const ctx = getTimingContext(chart, { year: y }, opts);
    const annual = ctx.annualSpan.annual;
    const primary = ctx.lucks.find((l) => l.isPrimary) ?? null;
    const luckLayer: PositionedPillar | null = primary ? { position: "luck", stem: primary.luck.stem, branch: primary.luck.branch } : null;
    info = {
      ctx,
      yearGz: annual.ganzhi,
      annualLayer: { position: "annual", stem: annual.stem, branch: annual.branch },
      luckLayer,
      luckGz: primary ? primary.luck.ganzhi : null,
      luckEffective: ctx.luckHalf.effective,
      luckArrivals: primary ? primary.arrivals : [],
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
    info = {
      layer,
      gz: sp.stem + sp.branch,
      rangeZh: days.length ? `${days[0].label}–${days[days.length - 1].label}` : "",
      arrivals: detectArrivals(chart, layer, opts),
      formations: detectFormationsAcrossLayers(chart, layers, opts).filter((f) => f.completedAt === "monthFlow"),
    };
    monthCache.set(key, info);
    return info;
  };

  const yearSignal = (y: number, targets: TimingTarget[]) => {
    const yi = yearInfo(y);
    const annual: Signal = { score: 0, reasons: [] };
    const luck: Signal = { score: 0, reasons: [] };
    const onlyBy = yi.luckEffective === "stem" || yi.luckEffective === "branch" ? yi.luckEffective : null;
    for (let i = 0; i < targets.length; i++) {
      const a = layerSignal(chart, `流年${yi.yearGz}`, yi.annualLayer, yi.ctx.arrivals.annual, yi.yearFormations, targets[i], YEAR_W);
      annual.score += a.score;
      a.reasons.forEach((r) => pushUniq(annual.reasons, r));
      if (yi.luckLayer) {
        const l = layerSignal(chart, `大运${yi.luckGz}`, yi.luckLayer, yi.luckArrivals, [], targets[i], { ...LUCK_W, onlyBy });
        luck.score += l.score;
        l.reasons.forEach((r) => pushUniq(luck.reasons, r));
      }
    }
    return { annual, luck };
  };

  const pickDay = (y: number, m: number, targets: TimingTarget[]) => {
    let best: { g: TriggerDayGroup; t: TimingTarget; rank: number } | null = null;
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      const q = t.position && isNatalTarget(chart, t) ? { position: t.position, kind: t.kind } : { chars: [t.char] };
      const groups = findTriggerDays(chart, y, m, q, opts).filter((g) => g.datesZh.length > 0);
      for (let k = 0; k < groups.length; k++) {
        const rank = DAY_KIND_ORDER.indexOf(groups[k].kind);
        if (!best || rank < best.rank) best = { g: groups[k], t, rank };
      }
    }
    return best;
  };

  const raw: RawPoint[] = [];
  for (let ci = 0; ci < args.candidates.length; ci++) {
    const cand = args.candidates[ci];
    if (args.topics.indexOf(cand.topic) < 0) continue;
    if (cand.sensitivity === "adminOnly" && !args.includeAdminOnly) { diag.dropped.adminOnly += 1; continue; }
    const events = cand.eventPoints.map(softenTimingText).filter((s) => s);
    if (!events.length) { diag.dropped.noEvent += 1; continue; }
    const plan: Array<{ year: number; rule: TimingCandidateYearInput | null }> = [];
    if (cand.years) {
      for (let i = 0; i < cand.years.length; i++) {
        if (span.indexOf(cand.years[i].year) >= 0) plan.push({ year: cand.years[i].year, rule: cand.years[i] });
        else diag.dropped.outOfSpan += 1;
      }
    } else {
      span.forEach((year) => plan.push({ year, rule: null }));
    }
    // 同一候选同一年只出一个点（规则层同年多月时取最强的月）
    const bestOfYear = new Map<number, RawPoint>();
    let made = 0;
    for (let pi = 0; pi < plan.length; pi++) {
      const { year, rule } = plan[pi];
      const yi = yearInfo(year);
      const ruleBonus = rule ? (rule.likelihood === "most" ? 4 : 2) : 0;
      const ruleEvidence = (rule?.evidenceZh ?? []).slice(0, 2);
      const base = { topic: cand.topic, year, yearGz: yi.yearGz, sensitivity: cand.sensitivity, eventPoints: events.slice(0, 3), sourceIds: cand.sourceIds.slice() };
      /** 引擎推不出月时：规则层给了月就用规则层的月，没给就只到年（规则层已认定该年为应期才有） */
      const fallbackPoint = (lead: string[]): RawPoint | null => {
        if (!rule) return null;
        const reasons: string[] = [];
        lead.forEach((r) => pushUniq(reasons, r));
        ruleEvidence.forEach((r) => pushUniq(reasons, r));
        if (!reasons.length) return null;
        if (rule.monthNo) {
          const mi = monthInfo(year, rule.monthNo);
          const dayWhen = String(rule.dayWhenZh || "").split("、")[0].trim();
          return {
            ...base, monthNo: rule.monthNo, monthGz: mi.gz, monthRangeZh: rule.monthRangeZh || mi.rangeZh,
            day: dayWhen && dayWhen.indexOf(`${mi.gz}月`) === 0 && rule.datesZh?.length ? { whenZh: dayWhen, datesZh: rule.datesZh.slice(), kindRank: 9 } : null,
            score: ruleBonus + 2, reasonPoints: reasons,
          };
        }
        return { ...base, monthNo: 0, monthGz: "", monthRangeZh: "", day: null, score: ruleBonus, reasonPoints: reasons };
      };
      let point: RawPoint | null = null;

      if (!cand.targets.length) {
        point = fallbackPoint([]);
      } else {
        const ys = yearSignal(year, cand.targets);
        // 规则层没认定这一年时，必须是流年本身引动了触发字（到位 / 冲合 / 补齐成局）
        if (!rule && ys.annual.score <= 0) continue;
        let bestM: { m: number; sig: Signal; bonus: number } | null = null;
        for (let m = 1; m <= 12; m++) {
          const mi = monthInfo(year, m);
          const sig: Signal = { score: 0, reasons: [] };
          for (let ti = 0; ti < cand.targets.length; ti++) {
            const s = layerSignal(chart, `流月${mi.gz}`, mi.layer, mi.arrivals, mi.formations, cand.targets[ti], MONTH_W);
            sig.score += s.score;
            s.reasons.forEach((r) => pushUniq(sig.reasons, r));
          }
          if (sig.score < MONTH_MIN) continue;
          const bonus = rule?.monthNo === m ? 3 : 0;
          if (!bestM || sig.score + bonus > bestM.sig.score + bestM.bonus) bestM = { m, sig, bonus };
        }
        if (!bestM) {
          const lead: string[] = [];
          ys.luck.reasons.slice(0, 1).forEach((r) => pushUniq(lead, r));
          ys.annual.reasons.slice(0, 2).forEach((r) => pushUniq(lead, r));
          point = fallbackPoint(lead);
        } else {
          const mi = monthInfo(year, bestM.m);
          const day = pickDay(year, bestM.m, cand.targets);
          const reasons: string[] = [];
          ys.luck.reasons.slice(0, 1).forEach((r) => pushUniq(reasons, r));
          ys.annual.reasons.slice(0, 2).forEach((r) => pushUniq(reasons, r));
          bestM.sig.reasons.slice(0, 2).forEach((r) => pushUniq(reasons, r));
          if (day) pushUniq(reasons, dayReasonZh(day.g, day.t));
          if (!ys.annual.reasons.length) ruleEvidence.forEach((r) => pushUniq(reasons, r));
          point = {
            ...base, monthNo: bestM.m, monthGz: mi.gz, monthRangeZh: mi.rangeZh,
            day: day ? { whenZh: day.g.whenZh, datesZh: day.g.datesZh.slice(), kindRank: day.rank } : null,
            score: ruleBonus + ys.annual.score + ys.luck.score + bestM.sig.score + bestM.bonus + (day ? 1 : 0),
            reasonPoints: reasons,
          };
        }
      }
      if (!point) { if (rule) diag.dropped.noEvidence += 1; continue; }
      made += 1;
      const prev = bestOfYear.get(year);
      if (!prev || point.score > prev.score) bestOfYear.set(year, point);
    }
    diag.dropped.sameCandidateYear += made - bestOfYear.size;
    Array.from(bestOfYear.values()).forEach((p) => raw.push(p));
  }
  diag.funnel.yearPoints += raw.length;

  const out: ComposedTimingPoints = {};
  for (let ti = 0; ti < args.topics.length; ti++) {
    const topic = args.topics[ti];
    // 同一项同年同月的多条候选并成一点（互证：分数相加，原因与事件并列）
    const merged = new Map<string, RawPoint>();
    const keys: string[] = [];
    for (let i = 0; i < raw.length; i++) {
      const p = raw[i];
      if (p.topic !== topic) continue;
      const key = `${p.year}-${p.monthNo}`;
      const m = merged.get(key);
      if (!m) {
        merged.set(key, { ...p, eventPoints: p.eventPoints.slice(), reasonPoints: p.reasonPoints.slice(), sourceIds: p.sourceIds.slice() });
        keys.push(key);
        continue;
      }
      diag.dropped.mergedAway += 1;
      const strongerDay = p.day && (!m.day || p.day.kindRank < m.day.kindRank) ? p.day : m.day;
      m.score += p.score + 1;
      m.day = strongerDay;
      p.eventPoints.forEach((e) => pushUniq(m.eventPoints, e));
      p.reasonPoints.forEach((r) => pushUniq(m.reasonPoints, r));
      p.sourceIds.forEach((s) => pushUniq(m.sourceIds, s));
      if (SENS_RANK[p.sensitivity] > SENS_RANK[m.sensitivity]) m.sensitivity = p.sensitivity;
    }
    diag.funnel.merged += keys.length;
    // 只到年的点排在到月的点之后（同年已有到月的点时不再单出年级点）
    const all = keys.map((k) => merged.get(k)!);
    const monthYears = all.filter((p) => p.monthNo > 0).map((p) => p.year);
    const usable = all.filter((p) => p.monthNo > 0 || monthYears.indexOf(p.year) < 0);
    diag.dropped.mergedAway += all.length - usable.length;
    diag.funnel.merged -= all.length - usable.length;
    const sorted = usable.sort((a, b) => Number(b.monthNo > 0) - Number(a.monthNo > 0) || b.score - a.score || a.year - b.year || a.monthNo - b.monthNo);
    const ranked = sorted.slice(0, max);
    diag.dropped.truncated += sorted.length - ranked.length;
    diag.funnel.output += ranked.length;
    const drafts: TimingPointDraft[] = ranked.map((p, i) => {
      const reasonPoints = p.reasonPoints.map(softenTimingText).filter(Boolean).slice(0, 6);
      const eventPoints = p.eventPoints.slice(0, 3);
      return {
        id: `tp-${topic}-${p.year}-${p.monthNo}`,
        topic,
        year: p.year,
        monthNo: p.monthNo,
        whenZh: p.monthNo > 0 ? `${p.yearGz}年${p.day ? p.day.whenZh : `${p.monthGz}月`}` : `${p.yearGz}年`,
        monthRangeZh: p.monthRangeZh,
        datesZh: p.day ? p.day.datesZh.slice() : [],
        eventZh: eventDraftZh(eventPoints),
        reasonZh: sentenceZh(reasonPoints),
        likelihood: i === 0 ? "most" : "possible",
        score: p.score,
        sensitivity: p.sensitivity,
        eventPoints,
        reasonPoints,
        sourceIds: p.sourceIds.slice(),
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
  let s = String(text || "").trim();
  for (let i = 0; i < SOFTEN_MAP.length; i++) s = s.replace(SOFTEN_MAP[i][0], SOFTEN_MAP[i][1]);
  // 兜底：映射没覆盖到的词直接去掉
  s = s.replace(new RegExp(BAZI_TIMING_DISALLOWED_RE.source, "g"), "");
  return s.trim();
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
