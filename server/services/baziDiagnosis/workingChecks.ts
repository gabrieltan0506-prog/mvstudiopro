/**
 * 成文的两道程序校验（站长 2026-12-05）：
 *
 * 一、跳柱的天干生克：正文里写「X生Y」「X克Y」「X制Y」（X、Y 为天干，含「甲生丙、丙生戊一路相生」这类链式写法）时，
 *    若两字都是原局天干、在盘上不相连（隔一柱或隔两柱），判为跳柱——隔柱的天干相生相克只论象，不能当成办成了事来写。
 *    隔柱相合不在此列（只查生 / 克 / 制）；分句里说的是大运、流年、流月来的字时不查（岁运天干对原局照常作用）。
 * 二、得财得官的途径：引擎（gainToolsOf）判为不成立的途径，正文不得写成能得。
 * 三、报告不写三会、半会（1.10.2 起口径调整）：出现「三会」「半会」（简繁都查）一律判为写了不该写的；
 *    另外「寅卯辰会」这类没带三 / 半字的写法，同一句又写成势、旺、集中、连成一片、进账、开销大、破财、增力这类说法
 *    （前面没有否定）的，也判为同一类（sanhuiBoostMentions）。
 *
 * 四、合不论化（1.11.0 起）：自合、天干五合写成化出某五行（「丙辛合化水」「某某自合化出财」）的句子判为写了不该写的；
 *    地支的合不在此列。
 * 五、不写空亡（1.11.0 起）：出现空亡、旬空、某支落空这类说法的句子判为写了不该写的（「计划落空」这类平常话不算）。
 *
 * 处理方式同「无出处的干支关系」：剔掉那一句；整段剔空时由调用方判写坏、带原因重写。
 */
import * as baziEngine from "../../../shared/bazi";
import type { BaziChart } from "../../../shared/bazi";

const STEMS = "甲乙丙丁戊己庚辛壬癸";
const BRANCHES = "子丑寅卯辰巳午未申酉戌亥";

/** 引擎给的一条得财 / 得官途径（与 shared/bazi 的 GainTool 同形） */
export interface GainToolFact {
  target: "wealth" | "officer";
  way: "合" | "生" | "克" | "穿" | "开库";
  byZh: string;
  toZh: string;
  holds: boolean;
  force: "以大克小" | "力量相当" | "以小克大" | "不看力量" | "判不了";
  gainZh: "完整得到" | "得一部分" | "收益减半" | "得不到";
  noteZh: string;
  flags: string[];
}

const WAYS: readonly string[] = ["合", "生", "克", "穿", "开库"];
function validTool(v: unknown): v is GainToolFact {
  const t = v as GainToolFact | null;
  return !!t && (t.target === "wealth" || t.target === "officer") && WAYS.indexOf(t.way) >= 0 && typeof t.byZh === "string" && typeof t.toZh === "string"
    && typeof t.holds === "boolean" && typeof t.gainZh === "string" && typeof t.noteZh === "string" && Array.isArray(t.flags);
}

type GainEngine = (chart: BaziChart) => unknown;

/** 取引擎的得财 / 得官途径；引擎没有这个函数、抛错或给的不合规时返回空数组（不让整单失败）。engine 可注入（测试用）。 */
export function gainToolsFactsOf(chart: BaziChart, engine?: GainEngine): GainToolFact[] {
  const fn = engine ?? (baziEngine as unknown as { gainToolsOf?: GainEngine }).gainToolsOf;
  if (typeof fn !== "function") return [];
  try {
    const rows = fn(chart);
    return Array.isArray(rows) ? rows.filter(validTool) : [];
  } catch {
    return [];
  }
}

const TARGET_ZH = { wealth: "财", officer: "官" } as const;

/** 给模型看的途径清单（一条一行，事实已定） */
export function gainToolLinesZh(tools: readonly GainToolFact[]): string[] {
  return tools.map((t) => {
    const head = `得${TARGET_ZH[t.target]} · ${t.way}：${t.byZh} → ${t.toZh}`;
    const verdict = t.holds ? `成立，${t.gainZh}${t.force && t.force !== "不看力量" ? `（${t.force}）` : ""}` : `不成立，${t.gainZh}`;
    const flags = t.flags.length ? `；${t.flags.join("；")}` : "";
    return `${head}——${verdict}${t.noteZh ? `；${t.noteZh}` : ""}${flags}`;
  });
}

/** 写进撰稿指令的一条（输入里有 chart.gainTools / gainTools 时才生效） */
export const GAIN_TOOLS_RULE_ZH = `【得财得官的途径】输入里有 gainTools 时，财和官是怎么拿到手的，一律照这张清单写，不得自己另编途径：标「不成立」的不得写成能得、能拿到；标「力量相当」的写「费力，只得一部分」；「以小克大」的写「克不动，硬来反而招事」；合得的写「轻松、完整」；穿得的写「能得，但只得一半」；清单里带着的补充说明（如「已生到家，再去制合主辛苦」「外面的，强取易有纠纷」「得官要用合」）照写。清单为空或没有这个字段时，只按原局结构表与命中结论写，找不到工具的只写「有财象」。`;

const lastOf = (s: string, set: string): string => {
  for (let i = s.length - 1; i >= 0; i--) if (set.includes(s[i]!)) return s[i]!;
  return "";
};
/** 「时支子（正财）」→ 子：先去掉括号里的说明，再取最后一个干支字 */
const charOf = (zh: string) => lastOf(zh.replace(/（[^）]*）|\([^)]*\)/g, ""), STEMS + BRANCHES);

/** 索引里记的不成立途径：谁对谁、用什么方式 */
export interface FalseGain { by: string; to: string; way: GainToolFact["way"]; target: GainToolFact["target"] }

export function falseGainsOf(tools: readonly GainToolFact[]): FalseGain[] {
  const out: FalseGain[] = [];
  for (const t of tools) {
    if (t.holds) continue;
    const by = charOf(t.byZh);
    const to = charOf(t.toZh);
    if (!by || !to || by === to) continue;
    // 同一对字、同一方式另有成立的途径时不记（不同位置的同字，免得误剔）
    if (tools.some((x) => x.holds && x.way === t.way && charOf(x.byZh) === by && charOf(x.toZh) === to)) continue;
    if (out.some((x) => x.by === by && x.to === to && x.way === t.way && x.target === t.target)) continue;
    out.push({ by, to, way: t.way, target: t.target });
  }
  return out;
}

const SENTENCE_SPLIT = /(?<=[。；！？\n])/;
const MARK_RE = /〔\/?[亮警]〕/g;
const plainOf = (s: string) => s.replace(MARK_RE, "");
/** 分句里说的是岁运来的字：不查跳柱 */
const FLOW_RE = /大运|流年|流月|运里|运干|运支|岁运|这步运|这一运|今年|明年|后年|这一年|那一年|这年|当年|[12]\d{3}\s*年?|[一二三四五六七八九十]+月/;
const WAY_VERBS: Record<GainToolFact["way"], string> = { 合: "合", 生: "生", 克: "克制", 穿: "穿害", 开库: "开刑冲" };
/** 说成「能得」的字眼；前面带否定的不算 */
const GAIN_RE = /得财|得官|得到|拿到|拿得到|到手|赚到|赚钱|挣到|挣钱|发财|能得|可得|得了/;
const NEG_RE = /得不到|拿不到|不能得|不得|难得到|得不了|克不动|制不住|合不到|生不到|不成立|没法|无法|不算/;

/**
 * 找出正文里跳柱的天干生克说法（返回形如「丙生戊」的说法；空数组表示没有）。
 * natalStems：年、月、日、时四个天干，按柱序。
 */
export function stemHopMentions(text: string, natalStems: readonly string[]): string[] {
  if (natalStems.length !== 4) return [];
  const where = (c: string) => natalStems.map((s, i) => (s === c ? i : -1)).filter((i) => i >= 0);
  const out: string[] = [];
  for (const clause of plainOf(text).split(/[，,。；;！!？?：:\n]/)) {
    if (!clause || FLOW_RE.test(clause)) continue;
    const re = /([甲乙丙丁戊己庚辛壬癸])(?:木|火|土|金|水)?\s*(?:去|来|能|可以|直接)?(生|克|制)(?:住|了|着|出)?\s*([甲乙丙丁戊己庚辛壬癸])/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(clause))) {
      const a = m[1]!; const b = m[3]!;
      // 链式「甲生丙生戊」：下一段从第二个字接着查
      re.lastIndex = m.index + m[0].length - 1;
      if (a === b) continue;
      const pa = where(a); const pb = where(b);
      if (!pa.length || !pb.length) continue; // 有一个不是原局天干（岁运的字、泛论）：不查
      const adjacent = pa.some((i) => pb.some((j) => Math.abs(i - j) === 1));
      if (!adjacent) out.push(`${a}${m[2]}${b}`);
    }
  }
  return out.filter((x, i) => out.indexOf(x) === i);
}

/** 找出把不成立的途径写成能得的说法（返回形如「戌制子得财」的说法） */
export function falseGainMentions(text: string, falses: readonly FalseGain[]): string[] {
  if (!falses.length) return [];
  const out: string[] = [];
  for (const sentence of plainOf(text).split(/[。；;！!？?\n]/)) {
    if (!sentence || !GAIN_RE.test(sentence) || NEG_RE.test(sentence) || FLOW_RE.test(sentence)) continue;
    for (const f of falses) {
      const verbs = WAY_VERBS[f.way];
      const re = new RegExp(`${f.by}[^，,。；;]{0,6}?[${verbs}][^，,。；;]{0,4}?${f.to}`);
      if (re.test(sentence)) out.push(`${f.by}${f.way}${f.to}得${TARGET_ZH[f.target]}`);
    }
  }
  return out.filter((x, i) => out.indexOf(x) === i);
}

/** 报告一律不得出现的字样（简繁） */
const SANHUI_WORD_RE = /三会|半会|三會|半會/g;

/** 正文里出现的「三会」「半会」字样（去重；空数组表示没有） */
export function sanhuiWordMentions(text: string): string[] {
  const out: string[] = Array.from(plainOf(text).match(SANHUI_WORD_RE) ?? []);
  return out.filter((x, i) => out.indexOf(x) === i);
}

/** 提到三会、半会的写法 */
const SANHUI_RE = /三会|半会|会局|会方|会成?[木火土金水](?:局|方)|[子丑寅卯辰巳午未申酉戌亥]{2,3}(?:三|半)?会(?!成为|不会)/;
/** 把它写成增力的说法 */
const SANHUI_BOOST_RE = /成势|成了势|势大|势强|势头|成气候|旺|集中|连成一片|连成片|连在一起|聚在一起|扎堆|抱团|有地方存|存得住|好存|能存住|固定(?:的)?来路|来路固定|进账|进帐|财运顺|财路顺|开销大|花销大|开支大|破财|破耗|责任(?:重|大|加重|变重)|压力(?:大|重|加重|变大|更大)|担子重|加力|增力|添力|力量(?:大|强|足|加|增|变大|更大)|更有力/g;
/** 增力说法前面（同一小句内、紧挨着的几个字）带否定的不算 */
const SANHUI_NEG_RE = /[不没无未非别]/;

/** 找出把三会、半会写成增力的说法（返回形如「寅卯辰三会…成势」的说法；空数组表示没有） */
export function sanhuiBoostMentions(text: string): string[] {
  const out: string[] = [];
  for (const sentence of plainOf(text).split(/[。；;！!？?\n]/)) {
    const hui = SANHUI_RE.exec(sentence);
    if (!hui) continue;
    const re = new RegExp(SANHUI_BOOST_RE.source, "g");
    for (let m = re.exec(sentence); m; m = re.exec(sentence)) {
      const clauseStart = Math.max(sentence.lastIndexOf("，", m.index), sentence.lastIndexOf(",", m.index)) + 1;
      const before = sentence.slice(Math.max(clauseStart, m.index - 6), m.index);
      if (SANHUI_NEG_RE.test(before)) continue;
      out.push(`${hui[0]}…${m[0]}`);
    }
  }
  return out.filter((x, i) => out.indexOf(x) === i);
}

const STEM_CLASS = "[甲乙丙丁戊己庚辛壬癸]";
/** 自合、天干五合论化的写法（地支的合不查） */
const STEM_TRANSFORM_RES: readonly RegExp[] = [
  new RegExp(`${STEM_CLASS}(?:与|和|跟|、)?${STEM_CLASS}(?:相合|自合|合)?(?:而)?化(?:出|成|为|作)?了?[木火土金水]`, "g"),
  new RegExp(`${STEM_CLASS}(?:与|和|跟|、)?${STEM_CLASS}(?:相合|合)[^。；;！!？?\n]{0,8}化(?:出|成|为|作)了?[木火土金水财官印]`, "g"),
  /自合[^。；;！!？?\n]{0,12}化(?:出|成|为|作)?了?[木火土金水财官印]/g,
];

/** 正文里把自合、天干五合写成化出某五行的说法（去重；空数组表示没有） */
export function stemTransformMentions(text: string): string[] {
  const plain = plainOf(text);
  const out: string[] = [];
  for (const re of STEM_TRANSFORM_RES) for (const m of Array.from(plain.match(new RegExp(re.source, "g")) ?? [])) out.push(m);
  return out.filter((x, i) => out.indexOf(x) === i);
}

/** 空亡一类的说法：空亡、旬空、某支落空、填实空亡（「计划落空」这类平常话不在内） */
/**
 * 「未」也是否定词（「计划未落空」「钱未落空」是平常话）：单独的「未」后面要带支 / 位 / 字才算地支；
 * 「早年虚」（站长 2026-12-06 点名的空亡说法）单独出现也算。「虚透，等大运或流年填实」不在此列。
 */
const VOID_WORD_RE = /空亡|旬空|早年虚(?![度弱荣化])|[子丑寅卯辰巳午申酉戌亥](?:支|位|字)?(?:又|也|正|恰)?落空|未(?:支|位|字)(?:又|也|正|恰)?落空|[年月日时](?:支|柱)[子丑寅卯辰巳午未申酉戌亥]?(?:又|也|正|恰)?落空|填实空|填空亡/g;

/** 正文里出现的空亡一类说法（去重；空数组表示没有） */
export function voidMentions(text: string): string[] {
  const out: string[] = Array.from(plainOf(text).match(VOID_WORD_RE) ?? []);
  return out.filter((x, i) => out.indexOf(x) === i);
}

export interface WorkingFacts { natalStems?: readonly string[]; falseGains?: readonly FalseGain[] }

/** 这段话里各道校验查出的问题（空数组表示没有）；三会半会、合不论化、空亡三道不依赖盘面，一律查 */
export function workingMentions(text: string, facts: WorkingFacts): string[] {
  return [
    ...(facts.natalStems ? stemHopMentions(text, facts.natalStems).map((x) => `${x}（隔柱，只论象）`) : []),
    ...(facts.falseGains ? falseGainMentions(text, facts.falseGains).map((x) => `${x}（这条途径不成立）`) : []),
    ...sanhuiWordMentions(text).map((x) => `${x}（报告不写三会、半会）`),
    ...sanhuiBoostMentions(text).map((x) => `${x}（报告不写三会、半会）`),
    ...stemTransformMentions(text).map((x) => `${x}（合不论化，只写谁合谁）`),
    ...voidMentions(text).map((x) => `${x}（报告不写空亡）`),
  ];
}

/** 按句剔掉查出问题的句子；removed 为被剔的句子 */
export function stripWorkingSentences(text: string, facts: WorkingFacts): { textZh: string; removed: string[] } {
  if (!workingMentions(text, facts).length) return { textZh: text, removed: [] };
  const removed: string[] = [];
  const kept = text.split(SENTENCE_SPLIT).filter((p) => {
    if (workingMentions(p, facts).length) { removed.push(p.trim()); return false; }
    return true;
  });
  return { textZh: kept.join("").trim(), removed };
}
