/**
 * 应期点合成（站长 2026-12-03：「应期不要写死，要写最可能发生的时间点，比方说甲月庚日，乙月巳日，并列出原因跟事件」）。
 *
 * 函数先定时间，模型只润色文字：
 *   规则层给出的应期候选（某规则在某年成「应期」，带触发字）
 *     → 引擎找出跨度内岁运对触发字「到位」/ 冲合 / 补齐成局的流年
 *     → 该年里引动触发字的流月（干支月）
 *     → 该月里引动触发字的日（干支日，findTriggerDays 给出公历日期）。
 * 每个勾选项按依据强弱排序，最多取前三：第一条 most，其余 possible；输出按时间先后。没有足够依据就不出点。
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
  BRANCH_SIX_COMBINES,
  STEMS,
  STEM_CLASHES,
  STEM_COMBINES,
  detectArrivals,
  detectFormationsAcrossLayers,
  findTriggerDays,
  getDaysOfMonth,
  getTimingContext,
  monthSpanOf,
  type Arrival,
  type LayerFormation,
  type PillarName,
  type PositionedPillar,
  type TimingChart,
  type TimingContext,
  type TimingOptions,
  type TriggerDayGroup,
} from "../../../shared/bazi";
import type { BaziTimingPoint, BaziTopic } from "../../../shared/baziDiagnosis";
import type { BaziRuleHit, BaziRuleSensitivity, BaziTimingCandidate } from "../../../shared/baziRules/types";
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

/**
 * 规则层输出 → TimingCandidateInput（薄适配）。
 * - 有 timingCandidates（规则层新输出）：逐条取，按（规则 id, 主题）合并跨年；触发字取同规则同年命中的 triggerChars；
 * - 没有 timingCandidates 字段（规则层尚未产出）：退回取 grade = "timing" 且带 triggerChars 的逐年命中；线索（clue）与无分级命中不出点。
 * hits 必须是已过受众过滤的命中（filterHitsForAudience）；adminOnly 候选另在这里按 includeAdminOnly 再兜一道。
 */
export function timingCandidatesFromMatch(
  timingCandidates: readonly BaziTimingCandidate[] | undefined,
  hits: readonly BaziRuleHit[],
  opts: { topics: readonly BaziTopic[]; includeAdminOnly: boolean },
): TimingCandidateInput[] {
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

  if (timingCandidates) {
    for (let i = 0; i < timingCandidates.length; i++) {
      const rc = timingCandidates[i];
      if (!admitted(rc.sensitivity)) continue;
      const topic = sectionTopicOf(rc.topic, opts.topics);
      if (!topic) continue;
      const related = hits.filter((h) => h.ruleId === rc.ruleId && h.year === rc.year);
      // 命中被受众过滤剔除（站长专属）的候选同样不出
      if (rc.sensitivity === "adminOnly" && !related.length) continue;
      const c = get(rc.ruleId, topic, rc.sensitivity);
      for (let k = 0; k < related.length; k++) {
        pushUniq(c.sourceIds, baziHitId(related[k]));
        const tc = related[k].triggerChars ?? [];
        for (let j = 0; j < tc.length; j++) {
          const t = parseTriggerChar(tc[j]);
          if (t) c.targets.push(t);
        }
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
      if (h.grade !== "timing" || h.year === null || !admitted(h.sensitivity)) continue;
      const topic = sectionTopicOf(h.topic, opts.topics);
      if (!topic) continue;
      const targets = (h.triggerChars ?? []).map(parseTriggerChar).filter((t): t is TimingTarget => !!t);
      if (!targets.length) continue;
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
}): ComposedTimingPoints {
  const { chart } = args;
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
    if (cand.sensitivity === "adminOnly" && !args.includeAdminOnly) continue;
    const events = cand.eventPoints.filter((s) => String(s || "").trim());
    if (!events.length) continue;
    const plan: Array<{ year: number; rule: TimingCandidateYearInput | null }> = cand.years
      ? cand.years.filter((r) => span.indexOf(r.year) >= 0).map((r) => ({ year: r.year, rule: r }))
      : span.map((year) => ({ year, rule: null }));
    // 同一候选同一年只出一个点（规则层同年多月时取最强的月）
    const bestOfYear = new Map<number, RawPoint>();
    for (let pi = 0; pi < plan.length; pi++) {
      const { year, rule } = plan[pi];
      const yi = yearInfo(year);
      const ruleBonus = rule ? (rule.likelihood === "most" ? 4 : 2) : 0;
      const ruleEvidence = (rule?.evidenceZh ?? []).slice(0, 2);
      let point: RawPoint | null = null;

      if (!cand.targets.length) {
        // 没有触发字：只能用规则层已下钻的月日；月也没有就不出点
        if (!rule?.monthNo) continue;
        const mi = monthInfo(year, rule.monthNo);
        const dayWhen = String(rule.dayWhenZh || "").split("、")[0].trim();
        const reasons: string[] = [];
        ruleEvidence.forEach((r) => pushUniq(reasons, r));
        if (!reasons.length) continue;
        point = {
          topic: cand.topic, year, monthNo: rule.monthNo, yearGz: yi.yearGz, monthGz: mi.gz, monthRangeZh: rule.monthRangeZh || mi.rangeZh,
          day: dayWhen && dayWhen.indexOf(`${mi.gz}月`) === 0 && rule.datesZh?.length ? { whenZh: dayWhen, datesZh: rule.datesZh.slice(), kindRank: 9 } : null,
          score: ruleBonus + 2, sensitivity: cand.sensitivity, eventPoints: events.slice(0, 3), reasonPoints: reasons, sourceIds: cand.sourceIds.slice(),
        };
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
        if (!bestM) continue;
        const mi = monthInfo(year, bestM.m);
        const day = pickDay(year, bestM.m, cand.targets);
        const reasons: string[] = [];
        ys.luck.reasons.slice(0, 1).forEach((r) => pushUniq(reasons, r));
        ys.annual.reasons.slice(0, 2).forEach((r) => pushUniq(reasons, r));
        bestM.sig.reasons.slice(0, 2).forEach((r) => pushUniq(reasons, r));
        if (day) pushUniq(reasons, dayReasonZh(day.g, day.t));
        if (!ys.annual.reasons.length) ruleEvidence.forEach((r) => pushUniq(reasons, r));
        point = {
          topic: cand.topic, year, monthNo: bestM.m, yearGz: yi.yearGz, monthGz: mi.gz, monthRangeZh: mi.rangeZh,
          day: day ? { whenZh: day.g.whenZh, datesZh: day.g.datesZh.slice(), kindRank: day.rank } : null,
          score: ruleBonus + ys.annual.score + ys.luck.score + bestM.sig.score + bestM.bonus + (day ? 1 : 0),
          sensitivity: cand.sensitivity, eventPoints: events.slice(0, 3), reasonPoints: reasons, sourceIds: cand.sourceIds.slice(),
        };
      }
      if (!point) continue;
      const prev = bestOfYear.get(year);
      if (!prev || point.score > prev.score) bestOfYear.set(year, point);
    }
    Array.from(bestOfYear.values()).forEach((p) => raw.push(p));
  }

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
      const strongerDay = p.day && (!m.day || p.day.kindRank < m.day.kindRank) ? p.day : m.day;
      m.score += p.score + 1;
      m.day = strongerDay;
      p.eventPoints.forEach((e) => pushUniq(m.eventPoints, e));
      p.reasonPoints.forEach((r) => pushUniq(m.reasonPoints, r));
      p.sourceIds.forEach((s) => pushUniq(m.sourceIds, s));
      if (SENS_RANK[p.sensitivity] > SENS_RANK[m.sensitivity]) m.sensitivity = p.sensitivity;
    }
    const ranked = keys.map((k) => merged.get(k)!)
      .sort((a, b) => b.score - a.score || a.year - b.year || a.monthNo - b.monthNo)
      .slice(0, max);
    const drafts: TimingPointDraft[] = ranked.map((p, i) => {
      const reasonPoints = p.reasonPoints.slice(0, 6);
      const eventPoints = p.eventPoints.slice(0, 3);
      return {
        id: `tp-${topic}-${p.year}-${p.monthNo}`,
        topic,
        year: p.year,
        monthNo: p.monthNo,
        whenZh: `${p.yearGz}年${p.day ? p.day.whenZh : `${p.monthGz}月`}`,
        monthRangeZh: p.monthRangeZh,
        datesZh: p.day ? p.day.datesZh.slice() : [],
        eventZh: sentenceZh(eventPoints),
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

/** 要点 → 草稿句：去掉各条末尾标点，用「；」连起来，句号收尾 */
function sentenceZh(points: readonly string[]): string {
  const parts = points.map((p) => String(p || "").trim().replace(/[。；;，,\s]+$/, "")).filter(Boolean);
  return parts.length ? `${parts.join("；")}。` : "";
}

/** 草稿 → 前台字段（去掉内部字段） */
export function toBaziTimingPoint(d: TimingPointDraft): BaziTimingPoint {
  return { year: d.year, whenZh: d.whenZh, monthRangeZh: d.monthRangeZh, datesZh: d.datesZh.slice(), eventZh: d.eventZh, reasonZh: d.reasonZh, likelihood: d.likelihood };
}
