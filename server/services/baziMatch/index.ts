/**
 * 合婚计算层对外入口（纯函数，不碰存储、不调模型、不扣费）。
 *
 * - computeFreeMatch(input)：免费档，民间四法四项结果 + 固定声明。
 * - computeDeepMatchFacts(input, rulesData)：深度档 facts；rulesData 为 null 或校验不过 → { available: false }，调用方不得扣费。
 *   成文（把 facts 写成报告文字）不在这里。
 */
import { ENGINE_VERSION, buildBaziChart, type BaziChart } from "../../../shared/bazi";
import { HIDDEN_STEMS, tenGod, type Branch, type Stem, type TenGod } from "../../../shared/bazi/constants";
import {
  BAZI_MATCH_TEXT_ZH,
  type BaziDeepMatchOutcome, type BaziFreeMatchResult, type BaziMatchChartFacts, type BaziMatchDeepInput, type BaziMatchFreeInput,
  type BaziMatchPerson, type BaziMatchPillarsBrief, type BaziMatchRulesData, type BaziMatchSide, type BaziMatchStructureBrief,
} from "../../../shared/baziMatch";
import { beijingYearAt, toBaziEngineInput } from "../baziDiagnosis/input";
import { buildNatalStructure } from "../baziDiagnosis/structure";
import { auraOf, spouseClashOf } from "./aura";
import { folkMatch } from "./folk";
import { NATAL_ORDER, POS_ZH, chartLikes, elementPresence, strongElements } from "./likes";
import { validateBaziMatchRulesData } from "./rulesData";
import { contrastOf, readTenGods } from "./tenGods";
import { horizonYears, relationshipYears, timingOf } from "./timingSync";

export { folkMatch } from "./folk";
export { chartLikes, elementPresence, strongElements } from "./likes";
export { auraOf, spouseClashOf } from "./aura";
export { readTenGods, contrastOf } from "./tenGods";
export { relationshipYears, syncYears, timingOf } from "./timingSync";
export { loadBaziMatchRules, tryLoadBaziMatchRules, validateBaziMatchRulesData, BaziMatchRulesUnavailableError } from "./rulesData";

/** 合婚计算层版本（随口径改动递增；存档用） */
export const BAZI_MATCH_ENGINE_VERSION = "bazi-match/1.0.0";

export function buildMatchChart(person: BaziMatchPerson): BaziChart {
  return buildBaziChart(toBaziEngineInput(person));
}

function pillarsBrief(chart: BaziChart, person: BaziMatchPerson): BaziMatchPillarsBrief {
  return {
    year: chart.pillars.year.ganzhi, month: chart.pillars.month.ganzhi, day: chart.pillars.day.ganzhi, hour: chart.pillars.hour.ganzhi,
    dayMaster: chart.dayMaster.stem as Stem, gender: person.gender, ...(person.name ? { name: person.name } : {}),
  };
}

const folkPillars = (c: BaziChart) => ({
  year: { stem: c.pillars.year.stem as Stem, branch: c.pillars.year.branch as Branch },
  day: { stem: c.pillars.day.stem as Stem, branch: c.pillars.day.branch as Branch },
});

/** 免费档：民间四法（不合成总评） */
export function computeFreeMatch(input: Pick<BaziMatchFreeInput, "a" | "b">): BaziFreeMatchResult {
  const ca = buildMatchChart(input.a);
  const cb = buildMatchChart(input.b);
  return {
    kind: "free",
    charts: { a: pillarsBrief(ca, input.a), b: pillarsBrief(cb, input.b) },
    items: folkMatch(folkPillars(ca), folkPillars(cb)),
    disclaimerKey: "freeDisclaimer",
    disclaimerZh: BAZI_MATCH_TEXT_ZH.freeDisclaimer,
  };
}

const SPOUSE_STARS: Record<"male" | "female", readonly TenGod[]> = { male: ["正财", "偏财"], female: ["正官", "七杀"] };

export function structureBrief(chart: BaziChart, gender: "male" | "female"): BaziMatchStructureBrief {
  const natal = buildNatalStructure(chart);
  const relationsZh = natal.groups.flatMap((g) => g.rows.map((r) => `${g.titleZh}：${r.labelZh}｜${r.membersZh}｜${r.statusZh}`));
  const dm = chart.dayMaster.stem as Stem;
  const dayBranch = chart.pillars.day.branch as Branch;
  const stars: BaziMatchStructureBrief["spouseStars"] = [];
  for (const p of NATAL_ORDER) {
    const s = chart.pillars[p].stem as Stem;
    if (p !== "day" && SPOUSE_STARS[gender].indexOf(tenGod(dm, s)) >= 0) stars.push({ tenGod: tenGod(dm, s), positionZh: `${POS_ZH[p]}干${s}`, hidden: false });
  }
  for (const p of NATAL_ORDER) {
    const b = chart.pillars[p].branch as Branch;
    HIDDEN_STEMS[b].forEach((h, i) => {
      const g = tenGod(dm, h);
      if (SPOUSE_STARS[gender].indexOf(g) < 0) return;
      stars.push({ tenGod: g, positionZh: i === 0 ? `${POS_ZH[p]}支${b}` : `${POS_ZH[p]}支${b}藏${h}`, hidden: i !== 0 });
    });
  }
  return { natal, relationsZh, spousePalace: { branch: dayBranch, tenGod: tenGod(dm, HIDDEN_STEMS[dayBranch][0]!) }, spouseStars: stars };
}

export function chartFactsOf(side: BaziMatchSide, chart: BaziChart, person: BaziMatchPerson): BaziMatchChartFacts {
  return {
    side,
    pillars: pillarsBrief(chart, person),
    structure: structureBrief(chart, person.gender),
    presence: elementPresence(chart),
    likes: chartLikes(chart),
    strong: strongElements(chart),
    tenGods: readTenGods(chart),
    spouseClash: spouseClashOf(chart, person.gender),
  };
}

/**
 * 深度档 facts。rulesData 为 null（载入不到）或不合格 → 不可用，调用方不得扣费。
 * opts.nowMs：缺省起算年用的「现在」（默认 Date.now()）；opts.unavailableReason：载入层给的不可用原因。
 */
export function computeDeepMatchFacts(
  input: Pick<BaziMatchDeepInput, "a" | "b" | "relationship" | "startYear">,
  rulesData: BaziMatchRulesData | null,
  opts: { nowMs?: number; unavailableReason?: "rulesMissing" | "rulesInvalid" } = {},
): BaziDeepMatchOutcome {
  if (!rulesData) return { available: false, reason: opts.unavailableReason ?? "rulesMissing", messageKey: "deepUnavailable" };
  const v = validateBaziMatchRulesData(rulesData);
  if (!v.ok) return { available: false, reason: "rulesInvalid", messageKey: "deepUnavailable" };
  const data = v.data;
  const ca = buildMatchChart(input.a);
  const cb = buildMatchChart(input.b);
  const fa = chartFactsOf("a", ca, input.a);
  const fb = chartFactsOf("b", cb, input.b);
  const startYear = input.startYear ?? beijingYearAt(opts.nowMs ?? Date.now());
  const years = horizonYears(startYear);
  const timing = timingOf(input.relationship, relationshipYears(ca, years), relationshipYears(cb, years));
  return {
    available: true,
    facts: {
      kind: "deep",
      relationship: input.relationship,
      startYear,
      engineVersion: `${BAZI_MATCH_ENGINE_VERSION}+${ENGINE_VERSION}`,
      rulesVersion: data.version,
      charts: { a: fa, b: fb },
      aura: auraOf(fa, fb),
      contrast: contrastOf({ gender: input.a.gender, read: fa.tenGods }, { gender: input.b.gender, read: fb.tenGods }, data),
      timing,
      folk: { noteKey: "folkAppendixNote", items: folkMatch(folkPillars(ca), folkPillars(cb)) },
    },
  };
}
