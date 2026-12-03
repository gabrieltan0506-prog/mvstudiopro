/**
 * 「国学传统 · 盲派八字诊断」服务端常量。
 * 价格不在这里：标价唯一真源是 shared/baziDiagnosis.ts 的 baziDiagnosisCredits。
 */
import type { EarthTombBranch, YinRenMode } from "../../../shared/bazi";

/**
 * 排盘流派选项（土的墓库待定）：阴干羊刃取法、土的墓库。
 * 先用引擎默认值（与 shared/bazi/chart.ts 缺省一致），集中在这一处，定了只改这里。
 */
export const BAZI_SCHOOL_OPTIONS: { yinRenMode: YinRenMode; earthTomb: EarthTombBranch } = {
  // 主体系定案：阴干有刃，乙寅、丁巳、己巳、辛申、癸亥
  yinRenMode: "backward",
  // 待定
  earthTomb: "辰",
};

/** 规则表对象名（默认桶）；可由 env BAZI_RULE_TABLE_OBJECT 覆盖。规则数据不在仓库。 */
export const BAZI_RULE_TABLE_OBJECT_DEFAULT = "bazi-rules/current/rules.json";
export function baziRuleTableObjectName(env: Record<string, string | undefined> = process.env): string {
  return String(env.BAZI_RULE_TABLE_OBJECT || "").trim() || BAZI_RULE_TABLE_OBJECT_DEFAULT;
}
/** 规则表进程内缓存：此时长内不回源；超时后回源比对 generation，同版本不重新校验。 */
export const BAZI_RULE_TABLE_CACHE_MS = 5 * 60_000;

/** 任务存档根前缀：bazi-diagnosis/<uid>/<jobId>/… */
export const BAZI_DIAGNOSIS_ROOT = "bazi-diagnosis";
export const BAZI_JOB_ID_RE = /^bz_[a-f0-9]{32}$/;

/** 单任务内成文调用并发上限（开篇总述 + 每个勾选项一次）。 */
export const BAZI_WRITE_CONCURRENCY = 3;
/** 每跳单次调用时限。 */
export const BAZI_MODEL_TIMEOUT_MS = 180_000;
/** 单任务总时限。 */
export const BAZI_JOB_TIMEOUT_MS = 20 * 60_000;
/** 心跳与判死：不在本机任务表、心跳超过阈值的进行中任务视为进程重启中断（结单并全额退）。 */
export const BAZI_HEARTBEAT_MS = 60_000;
export const BAZI_STALE_MS = 5 * 60_000;

/** 无命中依据时必须出现的如实口径（提示词写死，校验按此短语核对）。 */
export const BAZI_NO_SIGNAL_PHRASE = "未见明显信号";
export const BAZI_NO_SIGNAL_SENTENCE = "此项本时段未见明显信号";

/**
 * 应期点（可能事件应期）给用户看的文字里不应出现的词（站长 2026-12-03 裁定）：
 * 考题台显示应期没有显著好过随机，不得暗示精确或保证；也不出「较 / 最可能 / 比较」这类分级说法。
 * 函数原文按 softenTimingText 换掉；模型改写里出现即丢弃改写、回退函数原文（validate.ts acceptTimingPointTexts）。
 */
export const BAZI_TIMING_DISALLOWED_RE = /一定|必然|必定|注定|肯定|铁定|必将|必会|必有|必主|必遭|必见|精确|精准|准确|绝对|百分之百|毫无疑问|最可能|较/;
/** 应期点段落的标题（前端与 PDF 用同一说法；likelihood 只作排序，不转成分级文案） */
export const BAZI_TIMING_POINTS_TITLE_ZH = "可能事件应期";

/**
 * 强弱档与年度分值的对应区间（0–100 的本报告年份之间相对值）。模型给的 score 必须落在其 level 的区间内。
 * 【待站长确认】区间是本实现自定的默认，契约未规定。
 */
export const BAZI_LEVEL_SCORE_RANGE = {
  strong: [75, 100],
  steady: [50, 74],
  weak: [25, 49],
  caution: [0, 24],
} as const;
export const BAZI_LEVEL_LABEL_ZH = { strong: "强", steady: "平", weak: "弱", caution: "需防" } as const;

/**
 * 家里 · 家外：日柱、时柱为家里，年柱、月柱为家外（主体系定案）。
 */
export const BAZI_INSIDE_PILLARS = ["day", "hour"] as const;
export const BAZI_OUTSIDE_PILLARS = ["year", "month"] as const;

/** 配色模板号缺省：<五行英文>-default（前端 palettes.ts 不认识时退回该五行缺省模板）。 */
export const BAZI_ELEMENT_EN = { 木: "wood", 火: "fire", 土: "earth", 金: "metal", 水: "water" } as const;
export function baziDefaultTemplateId(element: keyof typeof BAZI_ELEMENT_EN): string {
  return `${BAZI_ELEMENT_EN[element]}-default`;
}
/** 象意图：等它最多这么久再推 done（不阻塞成文；超时照常完成，图来了再补进存档）。 */
export const BAZI_COVER_IMAGE_WAIT_MS = 90_000;

// ─── 文风（站长 2026-12-03：口语流畅、不要浓 AI 感） ───────────

/**
 * 文风禁用表：命中任一条即判写坏，带原因重写 / 切下一跳。站长要增删，只改这一张表。
 * 每条：labelZh 给重写原因看；test(text) 对单个文字字段判断（一个字段约等于一段）。
 */
export type BaziStyleRule = { labelZh: string; test: (text: string) => boolean };
const re = (r: RegExp) => (t: string) => r.test(t);
const countOf = (r: RegExp, min: number) => (t: string) => (t.match(r) ?? []).length >= min;
export const BAZI_STYLE_BANNED: BaziStyleRule[] = [
  { labelZh: "「首先 / 其次 / 最后」式的排序套话", test: re(/首先|其次|(?:^|[。；;\n])\s*最后[，,]/) },
  { labelZh: "「综上所述 / 总而言之 / 总的来说」式的总结套话", test: re(/综上所述|总而言之|总的来说|总体而言|总体来看|总而言/) },
  { labelZh: "「值得注意的是 / 需要指出的是 / 不可否认」式的书面过渡", test: re(/值得注意的是|需要指出的是|不可否认|值得一提的是|需要注意的是/) },
  { labelZh: "「不仅……而且……更……」式的排比", test: re(/不仅[^。；]{0,40}而且[^。；]{0,40}更/) },
  { labelZh: "「不是……而是……」连用", test: countOf(/不是[^。；]{0,40}而是/g, 2) },
  { labelZh: "「让我们 / 希望这份报告 / 请记住」式的客套话", test: re(/让我们|希望这份报告|希望本报告|希望这份|请记住|祝您|祝你/) },
  { labelZh: "「赋能 / 助力 / 维度 / 层面 / 路径 / 闭环」这类书面套词", test: re(/赋能|助力|维度|层面|路径|闭环|抓手|底层逻辑/) },
  { labelZh: "一段里连用两个以上破折号", test: countOf(/—+/g, 2) },
  { labelZh: "空泛的形容词堆叠（如「充满机遇与挑战」）", test: re(/机遇与挑战|挑战与机遇|前景广阔|无限可能|充满希望|精彩纷呈/) },
  { labelZh: "感叹号", test: re(/[!！]/) },
  { labelZh: "反问句开头", test: (t) => /^[^。；，,]{0,40}[?？]/.test(t.trim()) || /^\s*难道/.test(t) },
  { labelZh: "表情符号", test: (t) => /[\u2600-\u27bf\u2b00-\u2bff]|[\ud83c-\ud83e][\udc00-\udfff]/.test(t) },
  // 本功能按盲派成文：通行（子平）一路的概念不得出现在给用户看的文字里
  { labelZh: "通行（子平）一路的说法：身强 / 身弱、用神、喜神 / 忌神、调候、扶抑、某某格、五行缺什么", test: re(/身强|身弱|身旺|身衰|用神|喜用|喜神|忌神|调候|扶抑|(?:正官|七杀|偏官|正财|偏财|食神|伤官|正印|偏印|印绶|建禄|月刃|羊刃|从财|从杀|从儿|从旺|从强|从弱|化气|专旺|曲直|炎上|稼穑|从革|润下|从)格|五行[缺欠少]/) },
];

/**
 * 简体中文兜底：常见繁体特征字（只收简繁不同形的字；干支与十神里简繁同形的字不在表内）。
 * 单个文字字段里出现的繁体字达到阈值即判写坏。站长要增删，只改这里。
 */
export const BAZI_TRADITIONAL_CHARS =
  "這個們來時會與為對後發點學運財錢貴遷傷災歲應業實無過還當變從開關見說話體醫藥長壽親婦離戀職權買賣產屬係間門問題頭讓請經濟險氣陽陰殺剋劃處樣書寫歷衝夢歸斷勢謀順動夠難嗎麼腦辦專顧養務聽議論隨錯謹醜幹";
export const BAZI_TRADITIONAL_THRESHOLD = 2;
/** 出现一个就拦的繁体字：干支里的「丑」「干」被错转成「醜」「幹」是已知事故 */
export const BAZI_TRADITIONAL_ALWAYS = "醜幹";

/** 写进全部成文提示词的文风要求（示例为自编中性句，只示语感，不作范文）。 */
export const BAZI_STYLE_GUIDE_ZH = `【文风】
0. 全文使用简体中文（引用的原文若是繁体，也要改写成简体）。
1. 像一位有经验的行家当面跟人讲：短句、口语、直接说结论，先说结论再说原因。
2. 用具体的画面和日常说法（钱、位子、房子、老人、孩子、搬家、换岗），少用术语；术语出现时顺手用一句白话带过。
3. 语气平实、有分寸：该提醒的直说，但不吓人。语感参考（只示语感，不要照抄）：「这两年钱进得慢，位子倒是要动一动」「搬家的事放到秋天以后再定」「合同多看一遍再签，别替人作保」。
4. 每段两到四句；一个意思只说一遍；各节、各年不要用同一个句式开头；不要每段都用一句总结收尾。
5. 不要因为口语就丢信息：提醒仍须写清哪方面、大约何时、怎么防；仍然只依据给你的结论，不编。
6. 禁止：${BAZI_STYLE_BANNED.map((r) => r.labelZh).join("；")}。`;
