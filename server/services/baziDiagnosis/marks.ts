/**
 * 成文里的亮点 / 警告记号与统一用词（站长 2026-12-05）。
 *
 * 记号：模型把每节最要紧的亮点用 〔亮〕…〔/亮〕、警告用 〔警〕…〔/警〕包住，展示层据此加粗、加底线、上色。
 * 服务端只做结构检查：成对、不嵌套、每段各不超过三处；不合规就把这一段的记号全部剥掉，不因此判整份写坏。
 */

import { BAZI_MARK } from "../../../shared/baziDiagnosis";

/** 记号常量（取 shared/baziDiagnosis 的 BAZI_MARK；展示层按它解析） */
export const BAZI_MARK_TOKENS = BAZI_MARK;

/** 每段文字里亮点、警告各自最多几处 */
export const BAZI_MARK_MAX_PER_TEXT = 3;

const TOKEN_RE = /〔\/?[亮警]〕/g;
/** 半截或写歪的记号（如「〔亮」「亮〕」「〔 亮 〕」）：一并清掉，免得漏到页面上 */
const BROKEN_SRC = "〔\\s*\\/?\\s*[亮警]?\\s*〕|〔\\s*\\/?\\s*[亮警](?!〕)|(?<!〔\\/?)[亮警]〕";
const brokenRe = () => new RegExp(BROKEN_SRC, "g");

/** 去掉全部记号，留下里面的字 */
export function stripMarks(text: string): string {
  return text.replace(TOKEN_RE, "").replace(brokenRe(), "");
}

/** 记号是否合规：成对、不嵌套、不空包、亮点与警告各不超过上限 */
export function marksWellFormed(text: string, max: number = BAZI_MARK_MAX_PER_TEXT): boolean {
  let open: "亮" | "警" | null = null;
  let openAt = 0;
  const count = { 亮: 0, 警: 0 };
  for (const m of Array.from(text.matchAll(TOKEN_RE))) {
    const token = m[0];
    const kind = token.includes("亮") ? "亮" : "警";
    if (!token.includes("/")) {
      if (open) return false;
      open = kind;
      openAt = (m.index ?? 0) + token.length;
    } else {
      if (open !== kind) return false;
      if (!text.slice(openAt, m.index ?? 0).trim()) return false;
      count[kind] += 1;
      open = null;
    }
  }
  if (open) return false;
  if (count.亮 > max || count.警 > max) return false;
  // 记号之外还留着半截记号的，也算不合规
  return !brokenRe().test(text.replace(TOKEN_RE, ""));
}

/** 合规就原样留着，不合规就把这一段的记号全部剥掉（只剥记号，字不动） */
export function sanitizeMarks(text: string, max: number = BAZI_MARK_MAX_PER_TEXT): string {
  if (!text.includes("〔") && !text.includes("〕")) return text;
  return marksWellFormed(text, max) ? text : stripMarks(text);
}

const BOSS_RE = /上司|领导|上级|老板|上头|主管/;
/** 冲突类说法；「不合理 / 不合适 / 不合格…」「不和谐」不算 */
const CLASH_RE = /不合(?![理适格规法身时])|不和(?!谐)|起冲突|有冲突|发生冲突|闹矛盾|起矛盾|有矛盾|闹翻|对着干|硬碰|硬顶|顶撞|顶牛|起口舌|起争执|吵架|翻脸/;
/** 冲突分句后面单独成句的评价性尾巴：跟着一并去掉 */
const CLASH_TAIL_RE = /^(?:对你|对自己|到头来|最后)?(?:没有好处|没好处|没什么好处|要吃亏|会吃亏|吃亏的是自己|吃亏的还是自己|不划算|得不偿失|对自己不利|不利)$/;
/** 分句前面可以留下的引子（时间、主语）末尾的虚词：一并去掉，免得留半截 */
const LEAD_TRIM_RE = /(?:就|也|又|还|更|都|很|最|总|总是|一直|比较|特别|格外)?(?:容易|可能|会|常|常常|经常|有时|难免|千万|一定)?(?:别|不要|不能|不可|不宜|少|切忌|避免|防止|防|当心|小心|注意|要|得)?(?:去)?$/;
const PREP_BOSS_RE = /(?:和|与|跟|同|对|向|被)?(?:你的|自己的)?(?:上司|领导|上级|老板|上头|主管)/;
const LEAD_MARK_RE = /^(?:〔\/?[亮警]〕)+/;
const TAIL_MARK_RE = /(?:〔\/?[亮警]〕)+$/;
const BOSS_FIXED_ZH = "和上司的想法与相处需要磨合";
const SEE_DOCTOR_RE = /[，,；;]?\s*(?:有问题|不舒服|有不适|有状况)(?:就|要|请)?(?:及时|尽快|马上)?(?:去)?(?:看|就医|看医生|去医院|查一查|检查)(?:一下)?/g;

/**
 * 与上司相关的冲突说法，按整个分句改写（站长 2026-12-05）：
 * 一个分句里既提到上司 / 领导 / 上级，又有「不合、起冲突、对着干、硬碰、顶撞」这类说法，整句换成「和上司的相处需要磨合」；
 * 分句开头的时间、主语留着（「这一年容易和领导起冲突」→「这一年和上司的相处需要磨合」），
 * 冲突说法后面的评价性尾巴（没有好处、要吃亏之类）连同单独成句的尾巴一并去掉，不留病句。
 */
function normalizeBossClash(text: string): string {
  if (!BOSS_RE.test(text)) return text;
  // 按标点切分句，标点留在各自分句后面
  const parts = text.split(/(?<=[，,。；;！!？?：:\n])/);
  const out: string[] = [];
  let dropTail = false;
  for (const part of parts) {
    const m = /^([\s\S]*?)([，,。；;！!？?：:\n]*)$/.exec(part)!;
    const body = m[1]!; const punct = m[2]!;
    const lead = LEAD_MARK_RE.exec(body)?.[0] ?? "";
    const rest = body.slice(lead.length);
    const tail = TAIL_MARK_RE.exec(rest)?.[0] ?? "";
    const core = rest.slice(0, rest.length - tail.length).replace(/〔\/?[亮警]〕/g, "");
    if (dropTail) {
      dropTail = false;
      if (CLASH_TAIL_RE.test(core.trim())) {
        // 尾巴去掉；它后面的句末标点接到上一句
        const prev = out.pop() ?? "";
        out.push(prev.replace(/[，,；;：:]$/, "") + (/[。！!？?\n]/.test(punct) ? punct : prev.endsWith("。") ? "" : punct));
        continue;
      }
    }
    if (BOSS_RE.test(core) && CLASH_RE.test(core)) {
      const at = PREP_BOSS_RE.exec(core)!;
      const clashAt = CLASH_RE.exec(core)!;
      // 引子只取上司一词之前、且在冲突说法之前的部分
      const head = core.slice(0, Math.min(at.index, clashAt.index)).replace(LEAD_TRIM_RE, "").replace(/[\s、]+$/, "");
      out.push(`${lead}${head}${BOSS_FIXED_ZH}${tail}${punct}`);
      dropTail = true;
      continue;
    }
    out.push(part);
  }
  return out.join("");
}

/**
 * 统一用词（站长 2026-12-05）：与上司、领导相关的「不合」「起冲突」一律写成「相处需要磨合」（按整个分句改写）；
 * 健康提醒不写「有问题就去看」。只改这几种固定说法，别的不动。
 */
export function normalizeWording(text: string): string {
  return normalizeBossClash(text).replace(SEE_DOCTOR_RE, "");
}

/** 给模型的记号用法（报告框架与各项正文共用） */
export const BAZI_MARK_RULE_ZH = `【亮点与警告记号】每一段正文里，最要紧的亮点用 ${BAZI_MARK_TOKENS.goodOpen}…${BAZI_MARK_TOKENS.goodClose} 包住，最要紧的警告用 ${BAZI_MARK_TOKENS.warnOpen}…${BAZI_MARK_TOKENS.warnClose} 包住（如「${BAZI_MARK_TOKENS.goodOpen}财在家里、有根${BAZI_MARK_TOKENS.goodClose}，但${BAZI_MARK_TOKENS.warnOpen}同辈一到就被分${BAZI_MARK_TOKENS.warnClose}」）。包的是一句或半句原话，不另加字；每段亮点、警告各不超过两三处，没有就不包；记号必须成对、不能套着用；标题、小标题、依据栏、年份时间栏、对联与封面文字里不用。`;

/** 逐个字符串字段处理（保持对象形状）：fn 拿到字段名与原文，返回新文字 */
export function mapStringsDeep<T>(value: T, fn: (key: string, text: string) => string, skipKeys: readonly string[] = ["hitIds"]): T {
  const walk = (v: unknown, key: string): unknown => {
    if (typeof v === "string") return fn(key, v);
    if (Array.isArray(v)) return skipKeys.indexOf(key) >= 0 ? v : v.map((x) => walk(x, key));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, skipKeys.indexOf(k) >= 0 ? x : walk(x, k)]));
    return v;
  };
  return walk(value, "") as T;
}

/** 成文预处理：统一用词；markKeys 里的字段留着记号，其余字段的记号剥掉 */
export function prepareText<T>(value: T, markKeys: readonly string[], skipKeys?: readonly string[]): T {
  return mapStringsDeep(value, (key, text) => {
    const t = normalizeWording(text);
    return markKeys.indexOf(key) >= 0 ? t : stripMarks(t);
  }, skipKeys);
}

/** 成文收尾：校验剔句之后再过一遍，不成对、嵌套、超量的记号整段剥掉 */
export function settleText<T>(value: T, skipKeys?: readonly string[]): T {
  return mapStringsDeep(value, (_key, text) => sanitizeMarks(text), skipKeys);
}
