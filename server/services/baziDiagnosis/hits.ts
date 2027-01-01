/**
 * 命中结果 → 成文输入：受众过滤（站长专属剔除）、按勾选项分组、命中 id。
 */
import type { BaziTopic } from "../../../shared/baziDiagnosis";
import type { BaziRuleHit, BaziRuleTopic } from "../../../shared/baziRules/types";

/** 「管理员本人」：沿用 courseMaterial 路由的判定——DB 角色为 admin；supervisor 不算。 */
export function isAdminSelf(user: { role?: string | null }): boolean {
  return user.role === "admin";
}
/** 0 扣费：管理员或 supervisor（同 adminProcedure / videoBreakdown 口径）。 */
export function isPrivilegedUser(user: { role?: string | null }): boolean {
  return user.role === "admin" || user.role === "supervisor";
}
/** 本次请求是否输出站长专属内容：只有管理员本人且显式勾选 includeAdminOnly。 */
export function shouldIncludeAdminOnly(user: { role?: string | null }, includeAdminOnly: boolean | undefined): boolean {
  return isAdminSelf(user) && includeAdminOnly === true;
}

/** 命中 id：同一规则在不同年份各算一条。 */
export function baziHitId(hit: Pick<BaziRuleHit, "ruleId" | "year">): string {
  return `${hit.ruleId}@${hit.year ?? "natal"}`;
}

/** 匹配时传给匹配器的主题：勾选项 + 底层主题（子女学业另带 education）。 */
export function matchTopicsFor(topics: readonly BaziTopic[]): BaziRuleTopic[] {
  const out: BaziRuleTopic[] = [...topics, "foundation", "timing", "other"];
  if (topics.includes("children")) out.push("education");
  return out;
}

/** 命中归属：education 并入子女学业；其余非勾选项主题为「背景」，只进开篇总述。 */
export function sectionTopicOf(hitTopic: BaziRuleTopic, topics: readonly BaziTopic[]): BaziTopic | null {
  if (hitTopic === "education") return topics.includes("children") ? "children" : null;
  return (topics as readonly string[]).includes(hitTopic) ? (hitTopic as BaziTopic) : null;
}

// ─── 依据文字里的内部代码 → 中文 ────────────────────────────
// 谓词 / 匹配层的 evidenceZh 夹带英文内部代码（层名、关系名、墓库状态、到位类型、反证条件的 JSON），
// 进提示词前在这里统一换成中文；换不掉的英文片段整段去掉，不让模型照抄。

/** 关系、到位、墓库状态、待解除状态等内部代码的中文说法 */
const EVIDENCE_CODE_ZH: Record<string, string> = {
  sixClash: "六冲", sixCombine: "六合", stemCombine: "天干五合", stemClash: "天干相冲", stemControl: "天干相克",
  triplePunishment: "三刑", punishment: "相刑", selfPunishment: "自刑", harm: "相穿", destruction: "相破",
  tripleCombine: "三合", halfCombine: "半合", archCombine: "拱合", entrantClash: "入库的字被冲", emerged: "从库中出",
  hiddenCombine: "暗合", hiddenStemCombine: "暗合", selfCombine: "自合",
  fill: "填实", lu: "禄", realRoot: "实根", generate: "相生", support: "帮扶", rootClashCandidate: "实根被冲",
  sameChar: "同字到位", yuanshen: "原身到位", halfLu: "半禄", hiddenReveal: "藏干透出", rootLand: "根落地",
  virtual: "虚透", combined: "被合住", clashed: "被冲", void: "落空亡",
  closed: "闭", opened: "开", stirred: "引动", idle: "无事", clashCandidate: "冲墓待定",
  hard: "力量足", soft: "力量弱",
};
/** 层名：「（natal层）」→「（原局）」 */
const EVIDENCE_LAYER_ZH: Record<string, string> = { natal: "原局", luck: "大运", annual: "流年", monthFlow: "流月", previous: "上一层" };
/** 待解除的状态（「A → B」里 A 是这类时读作「原先 A，遇 B 解开」） */
const PENDING_CODES = ["combined", "clashed", "virtual", "void"];

/**
 * 依据文字里的英文内部代码换成中文：
 *   「（annual层）」→「（流年）」；「由日午emerged」→「由日午从库中出」；
 *   「库：idle → opened」→「库：由无事变为开」；「（combined → sixClash）」→「（原先被合住，遇六冲解开）」；
 *   「不存在：tenGodActs({…})」→「反证条件没有出现」；「超出…上限，降为 possible」这类排序记账整条去掉（返回空串）。
 * 换不掉的英文片段（含括号里的）去掉，空括号一并去掉。
 */
export function zhEvidenceText(text: string): string {
  // 交运公历日是运表依据，不是该应期点的日期。成文只保留年界和所交运柱。
  let s = String(text || "").replace(/按立春属 \d{4} 流年，当地公历 \d{4}-\d{2}-\d{2} 交入([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])运/g, "以立春分年，公历跨年后、立春前交入$1运");
  if (!/[A-Za-z]/.test(s)) return s.trim();
  if (/上限.*降为|降为\s*(?:possible|most)/.test(s)) return "";
  s = s.replace(/不存在[：:].*$/, "反证条件没有出现");
  s = s.replace(/[（(]\s*(natal|luck|annual|monthFlow)\s*层\s*[）)]/g, (_m, l: string) => `（${EVIDENCE_LAYER_ZH[l]}）`);
  s = s.replace(/(natal|luck|annual|monthFlow)\s*层/g, (_m, l: string) => EVIDENCE_LAYER_ZH[l]);
  s = s.replace(/\b([A-Za-z]+)\s*→\s*([A-Za-z]+)\b/g, (m, a: string, b: string) => {
    const za = EVIDENCE_CODE_ZH[a], zb = EVIDENCE_CODE_ZH[b];
    if (!za || !zb) return m;
    return PENDING_CODES.indexOf(a) >= 0 ? `原先${za}，遇${zb}解开` : `由${za}变为${zb}`;
  });
  s = s.replace(/[A-Za-z]+/g, (w) => EVIDENCE_CODE_ZH[w] ?? w);
  // 剩下的英文：括号里的整段去掉，其余去掉单词
  s = s.replace(/[（(][^（）()]*[A-Za-z][^（）()]*[）)]/g, "");
  s = s.replace(/[A-Za-z_]+(?:\s*=\s*[A-Za-z_]+)?/g, "");
  s = s.replace(/[（(]\s*[）)]/g, "").replace(/\s{2,}/g, " ").replace(/[，、；：\s]+$/, "");
  return s.trim();
}

export type AudienceFilterResult = {
  /** 进提示词的命中（非站长本人时已无 adminOnly） */
  hits: BaziRuleHit[];
  /** 被剔除的站长专属命中条数（只进服务端日志，不进前台、不进提示词） */
  removedAdminOnly: number;
};

/**
 * 站长专属剔除：sensitivity=adminOnly 的命中只在「管理员本人 + includeAdminOnly」时保留；
 * 其他任何人（含 supervisor）在进入提示词之前就剔除。同时按命中 id 去重。
 * 依据文字（evidenceZh）在这里换掉英文内部代码（zhEvidenceText），下游提示词、逐月表、应期点都用换好的。
 */
export function filterHitsForAudience(hits: readonly BaziRuleHit[], includeAdminOnly: boolean): AudienceFilterResult {
  const seen = new Set<string>();
  const out: BaziRuleHit[] = [];
  let removed = 0;
  for (const h of hits) {
    if (h.sensitivity === "adminOnly" && !includeAdminOnly) {
      removed += 1;
      continue;
    }
    const id = baziHitId(h);
    if (seen.has(id)) continue;
    seen.add(id);
    const ev = h.evidenceZh.map(zhEvidenceText).filter((e) => e);
    out.push(ev.length === h.evidenceZh.length && ev.every((e, i) => e === h.evidenceZh[i]) ? h : { ...h, evidenceZh: ev });
  }
  return { hits: out, removedAdminOnly: removed };
}

export type GroupedHits = {
  byTopic: Map<BaziTopic, BaziRuleHit[]>;
  /** foundation / timing / other（及未勾子女学业时的 education） */
  background: BaziRuleHit[];
};

export function groupHits(hits: readonly BaziRuleHit[], topics: readonly BaziTopic[]): GroupedHits {
  const byTopic = new Map<BaziTopic, BaziRuleHit[]>(topics.map((t) => [t, []]));
  const background: BaziRuleHit[] = [];
  for (const h of hits) {
    const t = sectionTopicOf(h.topic, topics);
    if (t) byTopic.get(t)!.push(h);
    else background.push(h);
  }
  return { byTopic, background };
}

/**
 * 送进提示词的命中视图：
 * - 原局（natal）：一条，years = null；
 * - 流年（annual）：每年一条，years = [该年]；
 * - 大运（luck）：引擎逐年判定会在同一步大运里重复十次 → 按（ruleId + 大运干支）合并成一条，years 为覆盖的年份。
 * id 规则：原局 / 流年 `ruleId@年|natal`，大运 `ruleId@luck:干支`。
 */
export type BaziHitView = {
  id: string;
  ruleId: string;
  topic: BaziRuleTopic;
  scope: BaziRuleHit["scope"];
  sensitivity: BaziRuleHit["sensitivity"];
  /** null = 原局（对每年都有效） */
  years: number[] | null;
  /** 大运合并条：所在大运干支 */
  luckGanzhi?: string;
  /**
   * 大运合并条覆盖的是这步运的哪一半（1.6.0 起，由各年命中的 luckHalf 汇总）：
   * stem = 只在前五年、branch = 只在后五年、both = 前后两半都有（含干转支之年、统看）。
   */
  luckHalf?: "stem" | "branch" | "both";
  /** 对应的口语说法：「这步运的前五年」「这步运的后五年」「这步运」 */
  luckHalfZh?: string;
  conclusionZh: string;
  ruleZh: string;
  evidenceZh: string[];
};

/** 年份区间文案：连续写「2027–2029 年」，不连续逐个列 */
export function yearsRangeZh(years: readonly number[]): string {
  if (!years.length) return "";
  const s = [...years].sort((a, b) => a - b);
  const contiguous = s.every((y, i) => i === 0 || y === s[i - 1]! + 1);
  if (s.length === 1) return `${s[0]} 年`;
  return contiguous ? `${s[0]}–${s[s.length - 1]} 年` : `${s.join("、")} 年`;
}

export function toHitViews(hits: readonly BaziRuleHit[], luckGanzhiOfYear: (year: number) => string | null): BaziHitView[] {
  const out: BaziHitView[] = [];
  const merged = new Map<string, BaziHitView>();
  for (const h of hits) {
    const base = { ruleId: h.ruleId, topic: h.topic, scope: h.scope, sensitivity: h.sensitivity, conclusionZh: h.conclusionZh, ruleZh: h.ruleZh };
    if (h.scope === "luck" && h.year !== null) {
      const gz = luckGanzhiOfYear(h.year) ?? "未起运";
      const id = `${h.ruleId}@luck:${gz}`;
      const prev = merged.get(id);
      if (prev) {
        if (!prev.years!.includes(h.year)) prev.years!.push(h.year);
        for (const e of h.evidenceZh) if (!prev.evidenceZh.includes(e)) prev.evidenceZh.push(e);
        continue;
      }
      const v: BaziHitView = { ...base, id, years: [h.year], luckGanzhi: gz, evidenceZh: [...h.evidenceZh] };
      merged.set(id, v);
      out.push(v);
      continue;
    }
    out.push({ ...base, id: baziHitId(h), years: h.year === null ? null : [h.year], evidenceZh: [...h.evidenceZh] });
  }
  // 大运合并条覆盖这步运的哪一半（各年命中都带 luckHalf 才给）
  const halvesById = new Map<string, string[]>();
  for (const h of hits) {
    if (h.scope !== "luck" || h.year === null) continue;
    const id = `${h.ruleId}@luck:${luckGanzhiOfYear(h.year) ?? "未起运"}`;
    const list = halvesById.get(id) ?? [];
    list.push(h.luckHalf ?? "");
    halvesById.set(id, list);
  }
  const views = Array.from(merged.values());
  for (let i = 0; i < views.length; i++) {
    const v = views[i];
    v.years!.sort((a, b) => a - b);
    const hs = halvesById.get(v.id) ?? [];
    if (!hs.length || hs.indexOf("") >= 0) continue;
    const half = hs.every((x) => x === "stem") ? "stem" : hs.every((x) => x === "branch") ? "branch" : "both";
    v.luckHalf = half;
    v.luckHalfZh = half === "stem" ? "这步运的前五年" : half === "branch" ? "这步运的后五年" : "这步运";
  }
  return out;
}

/** 某条视图是否覆盖某年（原局覆盖全部） */
export function viewCoversYear(v: BaziHitView, year: number): boolean {
  return v.years === null || v.years.includes(year);
}
