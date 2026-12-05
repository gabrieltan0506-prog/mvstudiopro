/**
 * 合婚输入与结果页的纯函数：两人表单 → 契约输入、档位状态、升级带资料、等级标签、婚期段落规划。
 * 价格、次数、声明文字一律读 shared/baziMatch.ts，不在前台写死。
 */
import {
  BAZI_FOLK_METHODS,
  BAZI_MATCH_DEEP_CREDITS,
  BAZI_MATCH_FREE_QUOTA,
  BAZI_MATCH_GRADES,
  BAZI_MATCH_GRADE_LABEL_ZH,
  BAZI_MATCH_RELATIONSHIPS,
  BAZI_MATCH_TEXT_ZH,
  type BaziDeepMatchFacts,
  type BaziFolkItem,
  type BaziMatchAuraRule,
  type BaziMatchDeepInput,
  type BaziMatchFreeInput,
  type BaziMatchGrade,
  type BaziMatchPerson,
  type BaziMatchRelationship,
  type BaziMatchSide,
} from "@shared/baziMatch";
import { GUOXUE_MIN_YEAR, daysInMonth, resolvePlace, type GuoxuePlace } from "../guoxueForm";
import type { GuoxueBirthFieldsState } from "../GuoxueBirthFields";

export type MatchTier = "free" | "deep";

export interface MatchPersonForm extends GuoxueBirthFieldsState {
  /** 出生地不填时是否大陆出生（默认是）；选了出生地则按出生地判断 */
  bornInMainland: boolean;
}

export interface MatchFormState {
  a: MatchPersonForm;
  b: MatchPersonForm;
  tier: MatchTier;
  /** 深度档才要：你们现在的关系 */
  relationship: "" | BaziMatchRelationship;
  /** 免费档：已看过并确认「只看表面」的说明 */
  freeAcknowledged: boolean;
}

export const MATCH_SIDES: readonly BaziMatchSide[] = ["a", "b"];
export const MATCH_SIDE_LABEL_ZH: Record<BaziMatchSide, string> = { a: "第一位", b: "第二位" };

export function emptyMatchPerson(): MatchPersonForm {
  return { gender: "", year: null, month: null, day: null, hour: null, minute: null, place: { kind: "none" }, name: "", bornInMainland: true };
}

export function initialMatchForm(): MatchFormState {
  return { a: emptyMatchPerson(), b: emptyMatchPerson(), tier: "free", relationship: "", freeAcknowledged: false };
}

/** 出生地没填 → 用开关；填了 → 按出生地（港澳台与其他地区不按大陆处理） */
export function matchPersonMainland(person: Pick<MatchPersonForm, "place" | "bornInMainland">): boolean {
  return person.place.kind === "none" ? person.bornInMainland : resolvePlace(person.place as GuoxuePlace).bornInMainlandChina;
}

export type MatchPersonValidation = { ok: true; person: BaziMatchPerson } | { ok: false; problemsZh: string[] };

/** 一个人的表单 → 契约 BaziMatchPerson；problemsZh 带「第一位：」前缀 */
export function buildMatchPerson(form: MatchPersonForm, side: BaziMatchSide, currentYear: number): MatchPersonValidation {
  const who = MATCH_SIDE_LABEL_ZH[side];
  const problems: string[] = [];
  if (!form.gender) problems.push("请选择性别");
  if (form.year == null || form.month == null || form.day == null) problems.push("请选择出生年月日");
  if (form.hour == null || form.minute == null) problems.push("请选择出生时分");
  if (form.year != null && (form.year < GUOXUE_MIN_YEAR || form.year > currentYear)) problems.push("出生年份超出范围");
  if (form.day != null && form.day > daysInMonth(form.year, form.month)) problems.push("出生日期不存在，请重新选择");
  const place = resolvePlace(form.place);
  if (place.invalidZh) problems.push(place.invalidZh);
  const name = form.name.trim();
  if (name.length > 20) problems.push("称呼最多 20 个字");
  if (problems.length) return { ok: false, problemsZh: problems.map((p) => `${who}：${p}`) };

  const person: BaziMatchPerson = {
    gender: form.gender as "male" | "female",
    birth: { year: form.year!, month: form.month!, day: form.day!, hour: form.hour!, minute: form.minute! },
    bornInMainlandChina: matchPersonMainland(form),
  };
  if (place.birthplace) person.birthplace = place.birthplace;
  if (name) person.name = name;
  return { ok: true, person };
}

export type MatchFreeValidation = { ok: true; input: Omit<BaziMatchFreeInput, "requestId"> } | { ok: false; problemsZh: string[] };
export type MatchDeepValidation = { ok: true; input: Omit<BaziMatchDeepInput, "requestId"> } | { ok: false; problemsZh: string[] };

function buildPair(form: MatchFormState, currentYear: number) {
  const a = buildMatchPerson(form.a, "a", currentYear);
  const b = buildMatchPerson(form.b, "b", currentYear);
  const problems = [...(a.ok ? [] : a.problemsZh), ...(b.ok ? [] : b.problemsZh)];
  return { a, b, problems };
}

export const MATCH_FREE_ACK_PROBLEM_ZH = "请先确认免费档的说明";
export const MATCH_RELATIONSHIP_PROBLEM_ZH = "请选择你们现在的关系";

/** 免费档：两人资料 + 已确认说明 */
export function buildMatchFreeInput(form: MatchFormState, currentYear: number): MatchFreeValidation {
  const { a, b, problems } = buildPair(form, currentYear);
  if (!form.freeAcknowledged) problems.push(MATCH_FREE_ACK_PROBLEM_ZH);
  if (problems.length || !a.ok || !b.ok) return { ok: false, problemsZh: problems };
  return { ok: true, input: { a: a.person, b: b.person } };
}

/** 深度档：两人资料 + 关系（未婚在谈 / 已婚） */
export function buildMatchDeepInput(form: MatchFormState, currentYear: number): MatchDeepValidation {
  const { a, b, problems } = buildPair(form, currentYear);
  const relationship = BAZI_MATCH_RELATIONSHIPS.find((r) => r === form.relationship);
  if (!relationship) problems.push(MATCH_RELATIONSHIP_PROBLEM_ZH);
  if (problems.length || !a.ok || !b.ok || !relationship) return { ok: false, problemsZh: problems };
  return { ok: true, input: { a: a.person, b: b.person, relationship } };
}

/** 免费结果页「升级」：带着两人资料切到深度档（关系仍要自己选） */
export function upgradeToDeep(form: MatchFormState): MatchFormState {
  return { ...form, a: { ...form.a }, b: { ...form.b }, tier: "deep" };
}

export interface MatchFreeQuotaView {
  total: number;
  remaining: number | null;
  exhausted: boolean;
  /** 「剩余免费次数 2 / 3」或核对中 */
  labelZh: string;
}

/** 免费次数显示；总数读契约常数，剩余以服务端为准（未到时显示核对中） */
export function freeQuotaView(remaining: number | null | undefined): MatchFreeQuotaView {
  const total = BAZI_MATCH_FREE_QUOTA;
  if (typeof remaining !== "number" || !Number.isFinite(remaining)) return { total, remaining: null, exhausted: false, labelZh: `共 ${total} 次免费，正在核对剩余次数…` };
  const left = Math.max(0, Math.min(total, Math.floor(remaining)));
  if (left === 0) return { total, remaining: 0, exhausted: true, labelZh: BAZI_MATCH_TEXT_ZH.freeQuotaExhausted };
  return { total, remaining: left, exhausted: false, labelZh: `剩余免费次数 ${left} / ${total}` };
}

/** 深度档价格文字（只读契约常数） */
export function deepPriceZh(): string {
  return `${BAZI_MATCH_DEEP_CREDITS} 积分`;
}

export const MATCH_DEEP_POINTS_ZH: readonly string[] = [
  "气场合不合",
  "十神看三观与个性",
  "婚期是否同步（已婚看要留心的年份）",
  "要磨合的地方与怎么调",
];

/** 等级标签：只认契约里的两种，其他值一律不渲染 */
export function gradeLabelZh(grade: unknown): string | null {
  return (BAZI_MATCH_GRADES as readonly unknown[]).includes(grade) ? BAZI_MATCH_GRADE_LABEL_ZH[grade as BaziMatchGrade] : null;
}

export const MATCH_AURA_TITLE_ZH: Record<BaziMatchAuraRule, string> = {
  useGod: "两人喜的五行是否相通",
  complement: "一方旺的是否正是另一方喜的",
  hardMatch: "硬配：两人是否都带克配偶的结构",
};
export const MATCH_AURA_ORDER: readonly BaziMatchAuraRule[] = ["useGod", "complement", "hardMatch"];

/** 免费档四张卡按契约固定顺序排；多出或缺失的方法不补不造 */
export function orderFolkItems(items: readonly BaziFolkItem[]): BaziFolkItem[] {
  return BAZI_FOLK_METHODS.map((m) => items.find((it) => it.method === m)).filter((it): it is BaziFolkItem => !!it);
}

export type MatchTimingPlan =
  | {
      mode: "dating";
      titleZh: "婚期是否同步";
      syncedZh: string[];
      aYearsZh: string;
      bYearsZh: string;
    }
  | {
      mode: "married";
      titleZh: "要留心的年份";
      watchZh: string[];
    };

const yearsList = (years: readonly number[]) => (years.length ? `${[...years].sort((x, y) => x - y).join("、")} 年` : "十年内没有明显的年份");

/** 婚期一节：按 relationship 切换「婚期是否同步」（未婚在谈）或「要留心的年份」（已婚） */
export function planMatchTiming(facts: Pick<BaziDeepMatchFacts, "relationship" | "timing">, names: Record<BaziMatchSide, string>): MatchTimingPlan {
  const t = facts.timing;
  if (facts.relationship === "married" || t.mode === "married") {
    const watch = t.mode === "married" ? t.watchYears : [];
    return {
      mode: "married",
      titleZh: "要留心的年份",
      watchZh: [...watch].sort((x, y) => x.year - y.year).map((w) => `${w.year} 年（${w.sides.map((s) => names[s]).join("、")}）`),
    };
  }
  return {
    mode: "dating",
    titleZh: "婚期是否同步",
    syncedZh: t.synced.map((s) => (s.aYear === s.bYear ? `${s.aYear} 年` : `${names.a} ${s.aYear} 年 · ${names.b} ${s.bYear} 年`)),
    aYearsZh: yearsList(t.aYears),
    bYearsZh: yearsList(t.bYears),
  };
}

/** 报告里怎么称呼两人：有称呼用称呼，否则「第一位 / 第二位」 */
export function matchNames(charts: Record<BaziMatchSide, { name?: string }>): Record<BaziMatchSide, string> {
  return { a: charts.a.name?.trim() || MATCH_SIDE_LABEL_ZH.a, b: charts.b.name?.trim() || MATCH_SIDE_LABEL_ZH.b };
}

/** 合婚深度单 id 放在 ?match=，可刷新续看 */
export function readMatchJobId(search: string): string | null {
  const id = new URLSearchParams(search.startsWith("?") ? search : `?${search}`).get("match");
  return id && /^[A-Za-z0-9_-]{4,128}$/.test(id) ? id : null;
}

/** 用户可见文字禁用词（站长 2026-12-06）：等级只允许两种，不写绝对化字眼 */
/** 依次为：中等婚、较、必、一定（写成转义，免得本文件自己被扫描命中） */
export const MATCH_FORBIDDEN_WORDS = ["\u4e2d\u7b49\u5a5a", "\u8f83", "\u5fc5", "\u4e00\u5b9a"] as const;
export function hasForbiddenMatchWord(text: string): boolean {
  return MATCH_FORBIDDEN_WORDS.some((w) => text.includes(w));
}
