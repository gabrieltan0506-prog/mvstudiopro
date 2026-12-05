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
/**
 * 成文口径（站长 2026-12-05 定案）：做功怎么算、得财怎么写、岁运的字怎么看、几处固定用词。
 * 写进每一类撰稿指令（随文风一起下发），每条都是一句可照做的说法。
 */
export const BAZI_WRITING_RULINGS_ZH = `【成文口径】
1. 做功只看挨着的：天干只在相连的两柱之间（年与月、月与日、日与时）论生、克，再加同一柱上下的干支；隔了一柱的天干，相合算得（合到就拿得到）；隔柱的相克、相生只当作象来说，不算办成了事；隔两柱的合在原局不作用。不写跳着柱的「一路相生」「财生官、官生印、印生身」这类链条；结构表标「隔柱只论象」的关系不得当作得财、得官的依据。
2. 看到财不等于得财：先写用什么工具把财拿到手（制：自己的字去克它；合：把它合过来；生：食伤生出来），结构表或命中结论里找不到工具的，只写「有财象」，不写「得财」「发财」。输入里有 gainTools（得财得官的途径，引擎已逐条判好）时一律照它写：标「不成立」的不得写成能得；「力量相当」写「费力，只得一部分」；「以小克大」写「克不动，硬来反而招事」；合得的写「轻松、完整」；穿得的写「能得，但只得一半」；清单里的补充说明照写。做功一节要把财的来路分开讲（如「两条财路」：哪一条辛苦、哪一条轻松，各自量大还是稳定），好的坏的都写。
3. 岁运来的字，先看它对原局做了什么（合、穿、冲、刑了谁），再论它生什么：食伤来生财之前，若它穿、冲了做功的那个字，或把官、印合走了，这一年就不算得财，照受伤写。三合成势主要看大运和流年；只在流月里凑齐的，力量小，写成小波动。
4. 合不解刑、不解冲、不解穿：字被合住了，刑、冲、穿照样论，不写「被合住所以不刑 / 不冲 / 不穿」。结构表标「隔一柱，不稳定的合」的，写成「不稳定的合，时合时散」，不写成没有，也不写成稳的；同一个字另有相邻的合时，相邻的那一合才是稳的。
5. 子未相穿：原局两字隔位、力弱的，可以写轻；大运、流年带子或未来引动的那一年要写重，分事业（变动、调动）、钱（破耗）、感情（财星或夫妻宫被穿）、父母、健康（磕碰、心血管与肾这类要留意的方面）五层写清，不能一句带过。
6. 酉戌相见、以及其他要看条件的穿：照结构表与各年关系里给的结论写（穿就写穿，不穿就不写；标「盘里水有分量，酉戌照穿论」的就照穿写），不得自己按「寒暖」「燥湿」改轻或改重。
7. 用词：和上司、领导、上级有关的，一律写「相处需要磨合」，不写「不合」「起冲突」「对着干」；命主未婚时，桃花、异性方面只写「异性缘好」；健康只写到留意哪方面，不写「有问题就去看」。
8. 范围：只展开输入给出的年份；这几年之外的年份不写事、不写原因、不写提醒，实在要提到，只写「续期后详析」这五个字。
9. 三会、半会不增力（站长 2026-12-06）：三会（寅卯辰、巳午未、申酉戌、亥子丑）和半会只是同类的字碰面，原局是什么力量就是什么力量，不因凑齐而加力。不得把三会、半会写成成势、旺、集中、连成一片，不得据它写财运顺、进账、钱有地方存、有固定来路，也不得据它写同类的人旺、开销大、防破财、压力或责任加重；结构表里列出的三会、半会只照列有哪几个字。凑齐三会也不挡其中两字原有的穿、冲、刑，照结构表与各年关系写。三合、半合、拱照旧。`;

export const BAZI_STYLE_GUIDE_ZH = `【文风】
0. 全文使用简体中文（引用的原文若是繁体，也要改写成简体）。
1. 像一位有经验的行家当面跟人讲：短句、口语、直接说结论，先说结论再说原因。
2. 用具体的画面和日常说法（钱、位子、房子、老人、孩子、搬家、换岗），少用术语；术语出现时顺手用一句白话带过。
3. 语气平实、有分寸：该提醒的直说，但不吓人。语感参考（只示语感，不要照抄）：「这两年钱进得慢，位子倒是要动一动」「搬家的事放到秋天以后再定」「合同多看一遍再签，别替人作保」。
4. 每段两到四句；一个意思只说一遍；各节、各年不要用同一个句式开头；不要每段都用一句总结收尾。
5. 不要因为口语就丢信息：提醒仍须写清哪方面、大约何时、怎么防；仍然只依据给你的结论，不编。
6. 禁止：${BAZI_STYLE_BANNED.map((r) => r.labelZh).join("；")}。

${BAZI_WRITING_RULINGS_ZH}`;
