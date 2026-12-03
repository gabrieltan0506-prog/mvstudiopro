/**
 * 「国学传统 · 盲派八字诊断」服务端常量。
 * 价格不在这里：标价唯一真源是 shared/baziDiagnosis.ts 的 baziDiagnosisCredits。
 */
import type { EarthTombBranch, YinRenMode } from "../../../shared/bazi";

/**
 * 排盘流派选项（待 44 课定）：阴干羊刃取法、土的墓库。
 * 先用引擎默认值（与 shared/bazi/chart.ts 缺省一致），集中在这一处，定了只改这里。
 */
export const BAZI_SCHOOL_OPTIONS: { yinRenMode: YinRenMode; earthTomb: EarthTombBranch } = {
  // 待 44 课定
  yinRenMode: "forward",
  // 待 44 课定
  earthTomb: "辰",
};

/** 规则表对象名（默认桶）；可由 env BAZI_RULE_TABLE_OBJECT 覆盖。规则是课程内容，公开仓不放。 */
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
 * 家里 · 家外：日柱、时柱为家里，年柱、月柱为家外（站长样稿如此写）。
 * 待 44 课视频确认。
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
