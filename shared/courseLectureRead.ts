/**
 * 课程讲座视频直读（隔离探针 probes/course-lecture-read）的纯逻辑：分片命名解析与排序、课次范围、
 * 配置校验、模型解析、讲座提示词、Gemini 原生 responseSchema 与回包校验、证据路径、续跑分拣、进度汇总、并发池。
 *
 * 不含任何网络 / 文件读写；调用层与编排在 server/services/courseLectureReadRunner.ts。
 *
 * 约定（用户 1203 口径）：
 * - 分片位于 gs://<默认桶>/course-materials/<course>/，文件名形如 `bazi44-L01-s000.mp4`（课次、段序；每段约 ≤300 秒，按流拷贝切，时长略有出入）。
 * - 每段一次 Gemini 调用，fileData gs:// + videoMetadata.fps（缺省 3），带音轨，思考 HIGH；并发上限 5。
 * - 校验不过滤任何条目：整份通过或整份拒收，不做固定条数截断。
 */
import { z } from "zod";
import { COURSE_MATERIAL_PREFIX, courseMaterialCourseSchema } from "./courseMaterial";
import {
  GEMINI_DEFAULT_MODEL_ENV,
  GEMINI_DEFAULT_MODEL_FALLBACK,
  GEMINI_MODEL_DOMAIN_ENVS,
  isGeminiModelId,
  isGeminiProTierModel,
  resolveGeminiModel,
  type GeminiModelDomain,
  type GeminiModelEnv,
} from "./geminiModelConfig";

/* ────────────────── 常量 ────────────────── */

/** 证据根目录（与课程素材同桶）：course-lecture-read/<course>/... */
export const COURSE_LECTURE_READ_EVIDENCE_ROOT = "course-lecture-read" as const;
/** 提示词与 Schema 版本：进入续跑键，改提示词须升版本，旧结果不被误当成新版本已完成。 */
export const COURSE_LECTURE_READ_PROMPT_VERSION = "v1" as const;
/** 并发上限 5：与模板学习分片模型并发上限（NATIVE_DEEP_READ_SEGMENT_MODEL_MAX_CONCURRENCY = 5，用户 0920 定）同值；只能调低。 */
export const COURSE_LECTURE_READ_MAX_CONCURRENCY = 5;
export const COURSE_LECTURE_READ_DEFAULT_FPS = 3;
/** fps 合理区间（Vertex videoMetadata.fps 只接受正数；上限防误填 30 之类把一段 300 秒喂成 9000 帧）。 */
export const COURSE_LECTURE_READ_MAX_FPS = 10;
/** 分片标称 ≤300 秒，流拷贝按关键帧切会略长；时间戳越过此值判写坏。可由配置调整。 */
export const COURSE_LECTURE_READ_DEFAULT_MAX_SEGMENT_SEC = 330;
/** 3.x Flash 单次输出上限（与模板学习精读、听音两跳同值）。 */
export const COURSE_LECTURE_READ_MAX_OUTPUT_TOKENS = 65_536;
/** 课程讲座读片的模型 env（本功能专用，未进 geminiModelConfig 领域表；见 resolveCourseLectureReadModel）。 */
export const COURSE_LECTURE_READ_MODEL_ENV = "COURSE_LECTURE_READ_MODEL" as const;

export const COURSE_LECTURE_TOPICS = [
  "基础", "干支关系", "做功", "墓库", "强弱", "感情婚姻", "财运", "事业", "健康",
  "父母长辈", "子女", "学历", "大运流年应期", "择日", "其他",
] as const;
export type CourseLectureTopic = (typeof COURSE_LECTURE_TOPICS)[number];

export const COURSE_LECTURE_ROUTES = ["vertex", "evolink"] as const;
export type CourseLectureRoute = (typeof COURSE_LECTURE_ROUTES)[number];

const HEAVENLY_STEMS = "甲乙丙丁戊己庚辛壬癸";
const EARTHLY_BRANCHES = "子丑寅卯辰巳午未申酉戌亥";

/* ────────────────── 分片命名 ────────────────── */

export type CourseLectureSegment = {
  course: string;
  /** 课次（1 起）。 */
  lesson: number;
  /** 段序（0 起）。 */
  segment: number;
  /** 规范课次标签 L01 / L120。 */
  lessonLabel: string;
  /** 文件名去扩展名，如 bazi44-L01-s000；也是证据目录名。 */
  stem: string;
  fileName: string;
  objectName: string;
};

export function courseLectureLessonLabel(lesson: number): string {
  return `L${String(lesson).padStart(2, "0")}`;
}

/** course-materials/<course>/ 前缀（带尾斜杠）。 */
export function courseLectureSourcePrefix(course: string): string {
  return `${COURSE_MATERIAL_PREFIX}/${courseMaterialCourseSchema.parse(course)}/`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 解析单个对象名；不符合 `<course>-L<课次>-s<段序>.mp4`（大小写不敏感）返回 null。 */
export function parseCourseLectureSegmentName(course: string, objectName: string): CourseLectureSegment | null {
  const prefix = courseLectureSourcePrefix(course);
  if (!objectName.startsWith(prefix)) return null;
  const fileName = objectName.slice(prefix.length);
  if (!fileName || fileName.includes("/")) return null;
  const match = new RegExp(`^${escapeRegExp(course)}-L(\\d{1,3})-s(\\d{1,4})\\.mp4$`, "i").exec(fileName);
  if (!match) return null;
  const lesson = Number(match[1]);
  const segment = Number(match[2]);
  if (!Number.isSafeInteger(lesson) || lesson < 1 || !Number.isSafeInteger(segment) || segment < 0) return null;
  return {
    course, lesson, segment, lessonLabel: courseLectureLessonLabel(lesson),
    stem: fileName.replace(/\.mp4$/i, ""), fileName, objectName,
  };
}

export function compareCourseLectureSegments(a: CourseLectureSegment, b: CourseLectureSegment): number {
  return a.lesson - b.lesson || a.segment - b.segment;
}

/**
 * 把列举到的对象名整理成有序分片表。不符合命名的对象全部列入 ignored（不静默丢弃，调用方须打印计数）；
 * 同课次同段序出现两份（如 L1-s0 与 L01-s000）直接报错，不猜哪份为准。
 */
export function planCourseLectureSegments(course: string, objectNames: readonly string[]): {
  segments: CourseLectureSegment[];
  ignored: string[];
} {
  const segments: CourseLectureSegment[] = [];
  const ignored: string[] = [];
  const seen = new Map<string, string>();
  for (const name of objectNames) {
    const parsed = parseCourseLectureSegmentName(course, name);
    if (!parsed) { ignored.push(name); continue; }
    const key = `${parsed.lesson}:${parsed.segment}`;
    const prior = seen.get(key);
    if (prior) throw new Error(`分片重复：${prior} 与 ${parsed.fileName} 是同一课次同一段`);
    seen.set(key, parsed.fileName);
    segments.push(parsed);
  }
  segments.sort(compareCourseLectureSegments);
  return { segments, ignored };
}

/** 段序须从 0 连续；缺段（如有 s000、s002 而无 s001）列出，供进度与报告显式提示。 */
export function findCourseLectureSegmentGaps(segments: readonly CourseLectureSegment[]): string[] {
  const byLesson = new Map<number, number[]>();
  for (const s of segments) byLesson.set(s.lesson, [...(byLesson.get(s.lesson) ?? []), s.segment]);
  const gaps: string[] = [];
  for (const [lesson, list] of Array.from(byLesson.entries()).sort((a, b) => a[0] - b[0])) {
    const max = Math.max(...list);
    const have = new Set(list);
    for (let i = 0; i <= max; i += 1) if (!have.has(i)) gaps.push(`${courseLectureLessonLabel(lesson)}-s${String(i).padStart(3, "0")}`);
  }
  return gaps;
}

/** 课次范围：「L01-L44」「1-44」「L07」或 {from,to}。 */
export function parseCourseLectureLessonRange(value: string | { from: number; to: number }): { from: number; to: number } {
  let from: number;
  let to: number;
  if (typeof value === "string") {
    const match = /^\s*L?(\d{1,3})\s*(?:[-–~]\s*L?(\d{1,3}))?\s*$/i.exec(value);
    if (!match) throw new Error(`课次范围无效：${value}（示例 L01-L44）`);
    from = Number(match[1]);
    to = match[2] === undefined ? from : Number(match[2]);
  } else {
    from = Number(value.from);
    to = Number(value.to);
  }
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 1 || to < from) {
    throw new Error(`课次范围无效：${JSON.stringify(value)}`);
  }
  return { from, to };
}

/** 按课次范围与可选的分片清单筛选（清单里写不存在的分片直接报错，不静默跳过）。 */
export function selectCourseLectureSegments(
  segments: readonly CourseLectureSegment[],
  filter: { lessons?: { from: number; to: number }; stems?: readonly string[] },
): CourseLectureSegment[] {
  let picked = [...segments];
  if (filter.lessons) picked = picked.filter((s) => s.lesson >= filter.lessons!.from && s.lesson <= filter.lessons!.to);
  if (filter.stems?.length) {
    const wanted = new Set(filter.stems.map(normalizeCourseLectureStem));
    const missing = Array.from(wanted).filter((stem) => !picked.some((s) => s.stem.toLowerCase() === stem));
    if (missing.length) throw new Error(`指定的分片不在范围内或不存在：${missing.join("、")}`);
    picked = picked.filter((s) => wanted.has(s.stem.toLowerCase()));
  }
  return picked;
}

export function normalizeCourseLectureStem(value: string): string {
  return String(value || "").trim().replace(/^.*\//, "").replace(/\.mp4$/i, "").toLowerCase();
}

/* ────────────────── 配置 ────────────────── */

const fpsSchema = z.number().positive().max(COURSE_LECTURE_READ_MAX_FPS);
const lessonRangeSchema = z.union([z.string().min(1), z.object({ from: z.number().int().min(1), to: z.number().int().min(1) })]);

export const courseLectureReadConfigSchema = z.object({
  course: courseMaterialCourseSchema,
  mode: z.enum(["trial", "run"]),
  /** runId：证据与进度目录名；缺省自动生成。 */
  runId: z.string().regex(/^[a-zA-Z0-9._-]{1,80}$/).optional(),
  /** trial：要读的一个分片（文件名或去扩展名）。 */
  segment: z.string().min(1).optional(),
  /** trial：可选第二个 fps，做 A/B（同一分片读两次）。 */
  compareFps: fpsSchema.optional(),
  /** run：课次范围（L01-L44）；缺省全部课次。 */
  lessons: lessonRangeSchema.optional(),
  /** run：只读这些分片（重读难段用，常与 model / modelDomain 合用）。 */
  segments: z.array(z.string().min(1)).optional(),
  fps: fpsSchema.default(COURSE_LECTURE_READ_DEFAULT_FPS),
  /** 显式模型（须 gemini- 开头）；优先于 modelDomain 与 env。 */
  model: z.string().optional(),
  /** 借用 geminiModelConfig 里已配置的某个领域的模型（如 manhuaDeepReadEscalation）。 */
  modelDomain: z.string().optional(),
  concurrency: z.number().int().min(1).max(COURSE_LECTURE_READ_MAX_CONCURRENCY).default(COURSE_LECTURE_READ_MAX_CONCURRENCY),
  /** 通道顺序：缺省 Vertex → EvoLink（EvoLink 忽略 fps，属降采样降级，结果标 degraded）。 */
  routes: z.array(z.enum(COURSE_LECTURE_ROUTES)).min(1).default(["vertex", "evolink"]),
  thinkingLevel: z.enum(["LOW", "MEDIUM", "HIGH"]).default("HIGH"),
  /** 采样温度：缺省由调用层取项目转写口径（GEMINI_TRANSCRIPTION_TEMPERATURE）。 */
  temperature: z.number().min(0).max(2).optional(),
  maxSegmentSec: z.number().positive().max(3600).default(COURSE_LECTURE_READ_DEFAULT_MAX_SEGMENT_SEC),
  /** 限流 / 断流同通道重试的退避（毫秒），条数即重试次数；缺省项目两跳口径 2s/5s/10s。 */
  backoffMs: z.array(z.number().int().min(0).max(600_000)).max(10).optional(),
  /** 心跳中断判定（毫秒）；缺省沿用 Carbon 流式层常量。 */
  heartbeatMs: z.number().int().min(10_000).max(1_800_000).optional(),
}).superRefine((value, ctx) => {
  if (value.mode === "trial" && !value.segment) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "trial 模式必须给 segment" });
  if (value.mode === "trial" && value.compareFps !== undefined && value.compareFps === value.fps) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "compareFps 与 fps 相同，A/B 没有意义" });
  }
  if (new Set(value.routes).size !== value.routes.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "routes 有重复" });
  if (value.modelDomain && !(value.modelDomain in GEMINI_MODEL_DOMAIN_ENVS)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: `modelDomain 不在模型配置领域表内：${value.modelDomain}` });
  }
});
export type CourseLectureReadConfig = z.infer<typeof courseLectureReadConfigSchema>;

/**
 * 模型解析（不写死）：config.model → config.modelDomain（geminiModelConfig 已配置领域）→ env COURSE_LECTURE_READ_MODEL
 * → GEMINI_DEFAULT_MODEL → gemini-3.8-flash。非法标识回落下一级；Pro 级只告警不阻断（同 geminiModelConfig 口径）。
 */
export function resolveCourseLectureReadModel(
  input: { model?: string; modelDomain?: string },
  env: GeminiModelEnv,
  warn: (message: string) => void = (message) => console.warn(message),
): { model: string; source: string } {
  const explicit = String(input.model ?? "").trim();
  if (explicit) {
    if (!isGeminiModelId(explicit)) throw new Error(`model 不是合法的 Gemini 模型标识：${explicit}`);
    if (isGeminiProTierModel(explicit)) warn(`[courseLectureRead] 显式指定 Pro 级模型 ${explicit}：Pro 级需用户事先批准`);
    return { model: explicit, source: "config.model" };
  }
  if (input.modelDomain) {
    if (!(input.modelDomain in GEMINI_MODEL_DOMAIN_ENVS)) throw new Error(`modelDomain 无效：${input.modelDomain}`);
    return { model: resolveGeminiModel(input.modelDomain as GeminiModelDomain, env), source: `modelDomain:${input.modelDomain}` };
  }
  for (const name of [COURSE_LECTURE_READ_MODEL_ENV, GEMINI_DEFAULT_MODEL_ENV]) {
    const value = String(env[name] ?? "").trim();
    if (!value) continue;
    if (!isGeminiModelId(value)) { warn(`[courseLectureRead] ${name}=${JSON.stringify(value)} 不是合法 Gemini 模型标识，已忽略`); continue; }
    if (isGeminiProTierModel(value)) warn(`[courseLectureRead] ${name} 解析到 Pro 级模型 ${value}：Pro 级需用户事先批准`);
    return { model: value, source: name };
  }
  return { model: GEMINI_DEFAULT_MODEL_FALLBACK, source: "fallback" };
}

/* ────────────────── 证据路径 ────────────────── */

/** 模型名进对象路径：只留小写字母数字点连字符（isGeminiModelId 已保证）。 */
export function courseLectureFpsTag(fps: number): string {
  return `fps${String(fps).replace(/\./g, "_")}`;
}

/**
 * 每个分片 × 来源版本 × 模型 × fps × 提示词版本一个目录：
 * course-lecture-read/<course>/segments/<stem>/g<generation>/<model>-<fpsN>-<promptVersion>/
 * 其下 parsed.json 为续跑「已完成」标记；attempts/<attemptId>/ 存每发 request / raw / error / rejected（只增不覆盖）。
 * 换来源版本（同名重传）、换模型或换 fps 都会落到新目录，不覆盖旧结果。
 */
export function courseLectureSegmentKeyPrefix(input: {
  course: string; stem: string; generation: string; model: string; fps: number; promptVersion?: string;
}): string {
  if (!/^\d+$/.test(input.generation)) throw new Error(`来源 generation 无效：${input.generation}`);
  if (!isGeminiModelId(input.model)) throw new Error(`模型标识无效：${input.model}`);
  return `${COURSE_LECTURE_READ_EVIDENCE_ROOT}/${courseMaterialCourseSchema.parse(input.course)}/segments/${input.stem}`
    + `/g${input.generation}/${input.model}-${courseLectureFpsTag(input.fps)}-${input.promptVersion ?? COURSE_LECTURE_READ_PROMPT_VERSION}`;
}

export function courseLectureParsedObjectName(keyPrefix: string): string {
  return `${keyPrefix}/parsed.json`;
}

export function courseLectureRunPrefix(course: string, runId: string): string {
  return `${COURSE_LECTURE_READ_EVIDENCE_ROOT}/${courseMaterialCourseSchema.parse(course)}/runs/${runId}`;
}

/* ────────────────── 续跑分拣 ────────────────── */

/** 已有 parsed.json 的跳过，其余待读；保持原顺序。 */
export function partitionCourseLectureForResume<T extends { keyPrefix: string }>(
  items: readonly T[],
  parsedExists: ReadonlySet<string>,
): { toRead: T[]; skipped: T[] } {
  const toRead: T[] = [];
  const skipped: T[] = [];
  for (const item of items) (parsedExists.has(courseLectureParsedObjectName(item.keyPrefix)) ? skipped : toRead).push(item);
  return { toRead, skipped };
}

/* ────────────────── 并发池 ────────────────── */

/** 有上限的并发池：limit 夹到 [1, 5]；结果按输入顺序返回；worker 抛错不影响其他项（以 rejected 返回）。 */
export async function runCourseLectureWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const cap = Math.max(1, Math.min(COURSE_LECTURE_READ_MAX_CONCURRENCY, Math.floor(Number(limit) || 1)));
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const lane = async () => {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      try { results[index] = { status: "fulfilled", value: await worker(items[index]!, index) }; }
      catch (reason) { results[index] = { status: "rejected", reason }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(cap, items.length) }, lane));
  return results;
}

/* ────────────────── 提示词 ────────────────── */

export function buildCourseLectureReadPrompt(input: {
  course: string; lessonLabel: string; segment: number; maxSegmentSec: number;
}): string {
  return [
    `你在逐段整理一门盲派八字课程的讲课录像（课程 ${input.course}，第 ${input.lessonLabel} 课，第 ${input.segment} 段；本段是从整课按时间切出的一段，开头和结尾可能截在半句话中间）。`,
    "请同时看画面、听声音，只根据本段视频里实际出现的声音与画面输出 JSON，不要解释，不要输出 JSON 以外的任何文字。",
    "",
    "【总原则】",
    "1. 绝不编造：视频里没有说、没有写的内容一律不写；不要用你自己的命理知识补全老师没讲的规则、结论、命盘或应验结果。",
    "2. 听不清、看不清、被遮挡、方言难辨的地方，不要猜：在原位置用「[听不清]」或「[看不清]」占位，并在 unclearSpans 里登记起止秒与原因。",
    "3. 所有秒数都是本段视频内的绝对秒（从本段第 0 秒起算，可带一位小数），不是整课时间，不要写成 MM:SS；任何秒数不得超过本段实际时长，也不得超过 "
      + `${input.maxSegmentSec} 秒。`,
    "4. 每一类条目有多少写多少，不要只挑几条、不要合并、不要省略重复内容。",
    "",
    "【transcript 老师讲话逐字稿】",
    "- 按时间顺序，把讲话切成一段段（每段一般 5–30 秒，以自然停顿或换话题为界），startSec/endSec 为该段起止秒。",
    "- 逐字忠实转写，用简体中文书写；保留口头的重复、口误后的自我更正与举例原话，不润色、不摘要、不改写成书面语。",
    "- 干支、十神、神煞等术语按老师读音写成规范汉字（如「甲子」「伤官」「墓库」）；拿不准的字照读音写并加「[?]」。",
    "- speaker：老师讲话为「老师」，学员提问或插话为「学员」，其他声音（视频旁白、他人）为「其他」。unclear=true 表示该段含听不清的部分。",
    "",
    "【boards 板书 / 幻灯片 / 画面文字】",
    "- 每一次出现在画面上的板书、幻灯片、屏幕文字、手写内容都要登记：atSec 为首次清楚可见的秒，endSec 为消失或被擦掉的秒（看不出就填与 atSec 相同）。",
    "- text 按画面原样抄录（保持原有繁简、符号、箭头可用「→」表示，换行用「\\n」）；同一块板书逐步写满时，以写满后的完整内容为准再登记一次，并在 note 说明是续写。",
    "",
    "【charts 命盘】",
    "- 画面上写出或老师口述的每一个命盘都登记一条（同一命盘在本段多次出现只登记一次，在 note 写其他出现时间）。",
    "- pillars 的 year/month/day/hour 各写一个干支（两个字，如「庚午」）；该柱没给出就写空字符串，不要推算。",
    "- gender：乾造（男）/ 坤造（女）/ 未说明。dayun 依次写出大运干支（有起运岁数就写 startAge，否则 null）；liunian 写老师提到的流年（有公历年份写 year，否则 null）。",
    "- source：板书 / 口述 / 两者。label 用老师的叫法（如「例一」「某女命」），没有就写「命盘N」。",
    "",
    "【rules 规则 / 口诀】",
    "- 老师讲出的每一条断语规则或口诀都登记：ruleText 为规则本身（尽量用老师原话），conditions 为成立条件，conclusion 为结论；verbatimQuote 为最能代表这条规则的原话摘录。",
    `- topic 从以下选一：${COURSE_LECTURE_TOPICS.join("、")}。kind：口诀（押韵或固定句式）/ 规则。`,
    "",
    "【cases 实例讲解】",
    "- 老师拿具体命盘断事的每一个实例都登记：chartIndex 指向 charts 数组下标（从 0 起；本段没有该命盘就写 null 并在 chartNote 说明），question 为所问之事，teacherJudgment 为老师的判断，reasoning 为老师给出的理由。",
    "- statedOutcome 只写老师或当事人明确说出的真实结果（如「后来确实离婚了」）；没说就写空字符串，outcomeStated=false。",
    "",
    "【unclearSpans】登记所有听不清、看不清的时间段；没有就给空数组。",
    "【segmentSummaryZh】用两三句话概括本段讲了什么（只概括，不加入视频里没有的内容）。",
  ].join("\n");
}

/** 写坏后的修复提示：原提示词 + 拒因（媒体照旧附上）。 */
export function buildCourseLectureRepairPrompt(basePrompt: string, reasonZh: string): string {
  return `${basePrompt}\n\n上一版输出未通过服务端校验：${reasonZh.slice(0, 600)}\n请对照视频逐条修正后重新输出完整 JSON（不得只输出解释，不得删减原本正确的条目）。`;
}

/* ────────────────── Gemini 原生 responseSchema ────────────────── */

const S = (description: string, extra: Record<string, unknown> = {}) => ({ type: "STRING", description, ...extra });
const N = (description: string, extra: Record<string, unknown> = {}) => ({ type: "NUMBER", description, ...extra });
const I = (description: string, extra: Record<string, unknown> = {}) => ({ type: "INTEGER", description, ...extra });
const B = (description: string) => ({ type: "BOOLEAN", description });
const OBJ = (properties: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  type: "OBJECT", properties, required: Object.keys(properties), propertyOrdering: Object.keys(properties), ...extra,
});
const ARR = (items: unknown, description: string) => ({ type: "ARRAY", items, description });

export const COURSE_LECTURE_RESPONSE_SCHEMA = OBJ({
  segmentSummaryZh: S("本段内容两三句概括"),
  transcript: ARR(OBJ({
    startSec: N("起始秒（本段内绝对秒）"),
    endSec: N("结束秒（本段内绝对秒）"),
    speaker: S("说话人", { enum: ["老师", "学员", "其他"] }),
    text: S("逐字转写"),
    unclear: B("是否含听不清的部分"),
  }), "老师讲话逐字稿，按时间顺序"),
  boards: ARR(OBJ({
    atSec: N("首次清楚可见的秒"),
    endSec: N("消失或擦掉的秒"),
    kind: S("类型", { enum: ["板书", "幻灯片", "屏幕文字", "其他"] }),
    text: S("画面原样抄录"),
    note: S("备注，没有写空字符串"),
  }), "每一处板书 / 幻灯片 / 画面文字"),
  charts: ARR(OBJ({
    atSec: N("首次出现的秒"),
    label: S("老师对此命盘的叫法"),
    gender: S("乾造/坤造/未说明", { enum: ["乾造", "坤造", "未说明"] }),
    pillars: OBJ({ year: S("年柱干支或空"), month: S("月柱干支或空"), day: S("日柱干支或空"), hour: S("时柱干支或空") }),
    dayun: ARR(OBJ({ ganzhi: S("大运干支"), startAge: I("起运岁数，未给出为 null", { nullable: true }) }), "大运"),
    liunian: ARR(OBJ({ ganzhi: S("流年干支"), year: I("公历年份，未给出为 null", { nullable: true }) }), "流年"),
    source: S("来源", { enum: ["板书", "口述", "两者"] }),
    note: S("备注，没有写空字符串"),
  }), "本段出现的每一个命盘"),
  rules: ARR(OBJ({
    atSec: N("讲出该规则的秒"),
    topic: S("主题", { enum: [...COURSE_LECTURE_TOPICS] }),
    kind: S("口诀/规则", { enum: ["口诀", "规则"] }),
    ruleText: S("规则本身"),
    conditions: S("成立条件，没有写空字符串"),
    conclusion: S("结论"),
    verbatimQuote: S("原话摘录"),
  }), "每一条规则 / 口诀"),
  cases: ARR(OBJ({
    startSec: N("实例讲解起始秒"),
    endSec: N("实例讲解结束秒"),
    chartIndex: I("charts 下标，没有为 null", { nullable: true }),
    chartNote: S("命盘说明，没有写空字符串"),
    question: S("所问之事"),
    teacherJudgment: S("老师的判断"),
    reasoning: S("老师给出的理由"),
    statedOutcome: S("明确说出的真实结果，没说写空字符串"),
    outcomeStated: B("是否明确说出真实结果"),
  }), "每一个实例讲解"),
  unclearSpans: ARR(OBJ({
    startSec: N("起始秒"),
    endSec: N("结束秒"),
    reason: S("原因", { enum: ["听不清", "看不清", "遮挡", "方言", "其他"] }),
    note: S("说明"),
  }), "听不清 / 看不清的时间段"),
});

/* ────────────────── 回包校验（整份过或整份拒，不过滤条目） ────────────────── */

const sec = z.number().finite().min(0);
const ganzhiOrEmpty = z.string().refine(
  (v) => v === "" || (v.length === 2 && HEAVENLY_STEMS.includes(v[0]!) && EARTHLY_BRANCHES.includes(v[1]!)),
  { message: "须为两字干支或空字符串" },
);
const ganzhi = ganzhiOrEmpty.refine((v) => v !== "", { message: "干支不能为空" });

export const courseLectureSegmentResultSchema = z.object({
  segmentSummaryZh: z.string(),
  transcript: z.array(z.object({
    startSec: sec, endSec: sec, speaker: z.enum(["老师", "学员", "其他"]), text: z.string().min(1), unclear: z.boolean(),
  }).passthrough()),
  boards: z.array(z.object({
    atSec: sec, endSec: sec, kind: z.enum(["板书", "幻灯片", "屏幕文字", "其他"]), text: z.string().min(1), note: z.string(),
  }).passthrough()),
  charts: z.array(z.object({
    atSec: sec, label: z.string(), gender: z.enum(["乾造", "坤造", "未说明"]),
    pillars: z.object({ year: ganzhiOrEmpty, month: ganzhiOrEmpty, day: ganzhiOrEmpty, hour: ganzhiOrEmpty }).passthrough(),
    dayun: z.array(z.object({ ganzhi, startAge: z.number().int().min(0).max(150).nullable() }).passthrough()),
    liunian: z.array(z.object({ ganzhi, year: z.number().int().min(1).max(2200).nullable() }).passthrough()),
    source: z.enum(["板书", "口述", "两者"]), note: z.string(),
  }).passthrough()),
  rules: z.array(z.object({
    atSec: sec, topic: z.enum(COURSE_LECTURE_TOPICS), kind: z.enum(["口诀", "规则"]),
    ruleText: z.string().min(1), conditions: z.string(), conclusion: z.string(), verbatimQuote: z.string(),
  }).passthrough()),
  cases: z.array(z.object({
    startSec: sec, endSec: sec, chartIndex: z.number().int().min(0).nullable(), chartNote: z.string(),
    question: z.string(), teacherJudgment: z.string(), reasoning: z.string(), statedOutcome: z.string(), outcomeStated: z.boolean(),
  }).passthrough()),
  unclearSpans: z.array(z.object({
    startSec: sec, endSec: sec, reason: z.enum(["听不清", "看不清", "遮挡", "方言", "其他"]), note: z.string(),
  }).passthrough()),
}).passthrough();
export type CourseLectureSegmentResult = z.infer<typeof courseLectureSegmentResultSchema>;

export type CourseLectureItemCounts = {
  transcript: number; boards: number; charts: number; rules: number; cases: number; unclearSpans: number;
};

const COUNT_KEYS = ["transcript", "boards", "charts", "rules", "cases", "unclearSpans"] as const;

/** 条数（对账用）：解码后与校验后必须一致。非数组记 -1。 */
export function countCourseLectureItems(value: unknown): CourseLectureItemCounts {
  const record = (value ?? {}) as Record<string, unknown>;
  return Object.fromEntries(COUNT_KEYS.map((key) => [key, Array.isArray(record[key]) ? (record[key] as unknown[]).length : -1])) as CourseLectureItemCounts;
}

/**
 * 结构 + 语义校验：时间戳不越界、起止有序、逐字稿按时间不倒退、实例引用的命盘存在、结果与标记一致。
 * 任一不过即抛错（拒因写全，交修复提示用）；通过则返回与解码条数完全一致的结果。
 */
export function validateCourseLectureSegmentResult(decoded: unknown, options: { maxSegmentSec: number }): {
  value: CourseLectureSegmentResult; counts: CourseLectureItemCounts;
} {
  const parsed = courseLectureSegmentResultSchema.safeParse(decoded);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".") || "(根)"}：${issue.message}`);
    throw new Error(`结构不合规（${issues.length} 处）：${issues.join("；")}`);
  }
  const value = parsed.data;
  const problems: string[] = [];
  const max = options.maxSegmentSec;
  const checkSpan = (path: string, start: number, end: number) => {
    if (end < start) problems.push(`${path} 结束秒 ${end} 早于起始秒 ${start}`);
    if (start > max || end > max) problems.push(`${path} 秒数超过本段上限 ${max}`);
  };
  value.transcript.forEach((row, i) => {
    checkSpan(`transcript[${i}]`, row.startSec, row.endSec);
    const prev = value.transcript[i - 1];
    if (prev && row.startSec < prev.startSec) problems.push(`transcript[${i}] 起始秒早于上一段（未按时间顺序）`);
  });
  value.boards.forEach((row, i) => checkSpan(`boards[${i}]`, row.atSec, row.endSec));
  value.charts.forEach((row, i) => { if (row.atSec > max) problems.push(`charts[${i}] 秒数超过本段上限 ${max}`); });
  value.rules.forEach((row, i) => { if (row.atSec > max) problems.push(`rules[${i}] 秒数超过本段上限 ${max}`); });
  value.cases.forEach((row, i) => {
    checkSpan(`cases[${i}]`, row.startSec, row.endSec);
    if (row.chartIndex !== null && row.chartIndex >= value.charts.length) problems.push(`cases[${i}].chartIndex=${row.chartIndex} 指向不存在的命盘（共 ${value.charts.length} 个）`);
    if (row.outcomeStated && !row.statedOutcome.trim()) problems.push(`cases[${i}] 标记了真实结果但 statedOutcome 为空`);
    if (!row.outcomeStated && row.statedOutcome.trim()) problems.push(`cases[${i}] 写了 statedOutcome 但 outcomeStated=false`);
  });
  value.unclearSpans.forEach((row, i) => checkSpan(`unclearSpans[${i}]`, row.startSec, row.endSec));
  if (problems.length) throw new Error(`内容不合规（${problems.length} 处）：${problems.join("；")}`);
  const before = countCourseLectureItems(decoded);
  const counts = countCourseLectureItems(value);
  for (const key of COUNT_KEYS) {
    if (before[key] !== counts[key]) throw new Error(`条数对账不一致：${key} 解码 ${before[key]} 条、校验后 ${counts[key]} 条`);
  }
  return { value, counts };
}

/* ────────────────── 进度 ────────────────── */

export type CourseLectureSegmentStatus = "pending" | "running" | "done" | "skipped" | "failed";

export type CourseLectureProgressRow = {
  stem: string;
  lessonLabel: string;
  fps: number;
  status: CourseLectureSegmentStatus;
  route?: CourseLectureRoute;
  /** EvoLink 忽略 fps（降采样）等降级情形。 */
  degraded?: string;
  reasonZh?: string;
};

type Tally = { total: number; pending: number; running: number; done: number; skipped: number; failed: number; degraded: number };
const emptyTally = (): Tally => ({ total: 0, pending: 0, running: 0, done: 0, skipped: 0, failed: 0, degraded: 0 });

/** 汇总：总数与逐课次计数；失败清单全量列出（不截断）。 */
export function summarizeCourseLectureProgress(rows: readonly CourseLectureProgressRow[]): {
  totals: Tally; lessons: Record<string, Tally>; failures: Array<{ stem: string; fps: number; reasonZh: string }>; degraded: Array<{ stem: string; fps: number; degraded: string }>;
} {
  const totals = emptyTally();
  const lessons: Record<string, Tally> = {};
  const failures: Array<{ stem: string; fps: number; reasonZh: string }> = [];
  const degraded: Array<{ stem: string; fps: number; degraded: string }> = [];
  for (const row of rows) {
    const lesson = (lessons[row.lessonLabel] ??= emptyTally());
    for (const tally of [totals, lesson]) {
      tally.total += 1;
      tally[row.status] += 1;
      if (row.degraded) tally.degraded += 1;
    }
    if (row.status === "failed") failures.push({ stem: row.stem, fps: row.fps, reasonZh: row.reasonZh ?? "" });
    if (row.degraded) degraded.push({ stem: row.stem, fps: row.fps, degraded: row.degraded });
  }
  return { totals, lessons, failures, degraded };
}
