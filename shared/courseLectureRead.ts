/**
 * 课程讲座视频直读（隔离探针 probes/course-lecture-read）的纯逻辑：分片命名解析与排序、课次范围、
 * 配置校验、模型解析、讲座提示词、Gemini 原生 responseSchema 与回包校验、证据路径、续跑分拣、进度汇总、并发池。
 *
 * 不含任何网络 / 文件读写；调用层与编排在 server/services/courseLectureReadRunner.ts。
 *
 * 约定（用户 1203 口径）：
 * - 分片位于 gs://<默认桶>/course-materials/<course>/，文件名形如 `course01-L01-s000.mp4`（课次、段序；每段约 ≤300 秒，按流拷贝切，时长略有出入）。
 * - 每段一次 Gemini 调用，fileData gs:// + videoMetadata.fps（缺省 3），带音轨，思考 HIGH；并发上限 5。
 * - 校验不过滤任何条目：整份通过或整份拒收，不做固定条数截断。
 */
import { z } from "zod";
import { COURSE_MATERIAL_PREFIX, courseMaterialCourseSchema } from "./courseMaterial";
import {
  GEMINI_DEFAULT_MODEL_ENV,
  GEMINI_DEFAULT_MODEL_FALLBACK,
  GEMINI_MODEL_DOMAIN_ENVS,
  geminiModelForCall,
  isGeminiModelId,
  isGeminiProTierModel,
  isRetiredGeminiModel,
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

/* ── 安全拦截后的「抽帧 + 音轨」读法（站长 2026-12-03 裁定；只在 SAFETY 拦截时触发，不是规避审核的通用开关）── */
/** 读法：整段视频直读；被 SAFETY 拦截后改为音轨转写 + 静帧读画面文字分开读。 */
export const COURSE_LECTURE_READ_MODES = ["video", "frames-audio"] as const;
export type CourseLectureReadMode = (typeof COURSE_LECTURE_READ_MODES)[number];
/** 抽帧读法里某一步（音轨 / 某批静帧）仍被 SAFETY 拦截时，该步换用的升级模型；空字符串 = 不升级。 */
export const COURSE_LECTURE_SAFETY_ESCALATION_MODEL_DEFAULT = "gemini-4-hydrogen";
/** 抽帧读法缺省每 2 秒 1 帧。 */
export const COURSE_LECTURE_FRAMES_FALLBACK_DEFAULT_FPS = 0.5;
/** Vertex 图片理解文档：单次提示最多 3,000 张图、单张 ≤ 7 MB（文档列的是 2.x 型号；3.x 未另行公布，沿用）。 */
export const COURSE_LECTURE_FRAMES_MAX_IMAGES_PER_REQUEST = 3000;
export const COURSE_LECTURE_FRAMES_MAX_IMAGE_BYTES = 7 * 1024 * 1024;
/** 单批静帧总字节缺省上限：文档未给 gs:// 引用的总量上限，取保守值 100 MB（可配置）。 */
export const COURSE_LECTURE_FRAMES_DEFAULT_MAX_BYTES_PER_REQUEST = 100 * 1024 * 1024;
/** 上下文窗口 1,048,576 token；缺省单批输入预算 = 窗口 − 输出上限 65,536 − 约 8 万余量。 */
export const COURSE_LECTURE_FRAMES_CONTEXT_TOKENS = 1_048_576;
export const COURSE_LECTURE_FRAMES_DEFAULT_MAX_INPUT_TOKENS = 900_000;
/** 静帧 token 估算：Gemini 3 图片缺省高分辨率约 1120 token/张（保守取上限，只用于分批与创建期等待，不参与计费）。 */
export const COURSE_LECTURE_FRAMES_TOKENS_PER_IMAGE = 1120;
export const COURSE_LECTURE_FRAMES_TEMP_ROOT = "course-lecture-read-tmp" as const;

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
  /** 文件名去扩展名，如 course01-L01-s000；也是证据目录名。 */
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
  /**
   * 通道顺序：缺省只走 Vertex（站长 2026-12-03：EvoLink 未充值、不可用，不作必经第二跳）。
   * 显式写 ["vertex","evolink"] 时 EvoLink 读签名 https（视频直读忽略 fps，属降采样降级，结果标 degraded）。
   * 抽帧读法的音轨转写与读帧两步同样按这里的 routes 走。
   */
  routes: z.array(z.enum(COURSE_LECTURE_ROUTES)).min(1).default(["vertex"]),
  thinkingLevel: z.enum(["LOW", "MEDIUM", "HIGH"]).default("HIGH"),
  /** 采样温度：缺省由调用层取项目转写口径（GEMINI_TRANSCRIPTION_TEMPERATURE）。 */
  temperature: z.number().min(0).max(2).optional(),
  maxSegmentSec: z.number().positive().max(3600).default(COURSE_LECTURE_READ_DEFAULT_MAX_SEGMENT_SEC),
  /** 限流 / 断流同通道重试的退避（毫秒），条数即重试次数；缺省项目两跳口径 2s/5s/10s。 */
  backoffMs: z.array(z.number().int().min(0).max(600_000)).max(10).optional(),
  /** 心跳中断判定（毫秒）；缺省沿用 Carbon 流式层常量。 */
  heartbeatMs: z.number().int().min(10_000).max(1_800_000).optional(),
  /**
   * 抽帧读法里音轨转写或某批静帧仍被 SAFETY 拦截时，该步换用的升级模型（缺省 gemini-4-hydrogen）。
   * 空字符串 = 不升级（被拦即按拦截处理）；与主模型相同同样视为不升级。
   */
  safetyEscalationModel: z.string().default(COURSE_LECTURE_SAFETY_ESCALATION_MODEL_DEFAULT),
  /** 抽帧 + 音轨读法的抽帧频率（帧/秒）；缺省每 2 秒 1 帧。 */
  framesFallbackFps: fpsSchema.default(COURSE_LECTURE_FRAMES_FALLBACK_DEFAULT_FPS),
  /** 抽帧读法单批请求的图片数上限（Vertex 文档：单次提示最多 3,000 张图）；超出分批。 */
  framesFallbackMaxFramesPerRequest: z.number().int().min(1).max(COURSE_LECTURE_FRAMES_MAX_IMAGES_PER_REQUEST).default(COURSE_LECTURE_FRAMES_MAX_IMAGES_PER_REQUEST),
  /** 抽帧读法单批静帧总字节上限；超出分批。 */
  framesFallbackMaxBytesPerRequest: z.number().int().min(1024 * 1024).max(2 * 1024 * 1024 * 1024).default(COURSE_LECTURE_FRAMES_DEFAULT_MAX_BYTES_PER_REQUEST),
  /** 抽帧读法单批估算输入 token 上限（静帧 + 提示词）；超出分批。 */
  framesFallbackMaxInputTokens: z.number().int().min(10_000).max(COURSE_LECTURE_FRAMES_CONTEXT_TOKENS).default(COURSE_LECTURE_FRAMES_DEFAULT_MAX_INPUT_TOKENS),
}).superRefine((value, ctx) => {
  const escalation = value.safetyEscalationModel.trim();
  if (escalation && !isGeminiModelId(escalation)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: `safetyEscalationModel 不是合法的 Gemini 模型标识：${escalation}` });
  }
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
 * → GEMINI_DEFAULT_MODEL → GEMINI_DEFAULT_MODEL_FALLBACK（2026-12-17 起 gemini-4-hydrogen）。非法标识回落下一级；Pro 级只告警不阻断（同 geminiModelConfig 口径）。
 * 显式 config.model 或 env 是已被取代的型号（如 gemini-3.8-flash）时改用替代型号并告警（同 geminiModelConfig 口径），不把请求送去已被取代的型号；
 * 已落档的证据目录与回执不改写。
 */
export function resolveCourseLectureReadModel(
  input: { model?: string; modelDomain?: string },
  env: GeminiModelEnv,
  warn: (message: string) => void = (message) => console.warn(message),
): { model: string; source: string } {
  const explicit = String(input.model ?? "").trim();
  if (explicit) {
    if (!isGeminiModelId(explicit)) throw new Error(`model 不是合法的 Gemini 模型标识：${explicit}`);
    if (isRetiredGeminiModel(explicit)) {
      const replacement = geminiModelForCall(explicit);
      warn(`[courseLectureRead] 显式指定的 ${explicit} 已由新型号取代（站长 2026-12-17 裁定），改用 ${replacement}`);
      return { model: replacement, source: "config.model" };
    }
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
    if (isRetiredGeminiModel(value)) {
      const replacement = geminiModelForCall(value);
      warn(`[courseLectureRead] ${name}=${value} 已由新型号取代（站长 2026-12-17 裁定），改用 ${replacement}；请把该环境变量改成现行型号或删除`);
      return { model: replacement, source: name };
    }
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

function promptHeader(input: { course: string; lessonLabel: string; segment: number }): string {
  return `你在逐段整理一门盲派八字课程的讲课录像（课程 ${input.course}，第 ${input.lessonLabel} 课，第 ${input.segment} 段；本段是从整课按时间切出的一段，开头和结尾可能截在半句话中间）。`;
}

function promptPrinciples(maxSegmentSec: number): string[] {
  return [
    "【总原则】",
    "1. 绝不编造：视频里没有说、没有写的内容一律不写；不要用你自己的命理知识补全老师没讲的规则、结论、命盘或应验结果。",
    "2. 听不清、看不清、被遮挡、方言难辨的地方，不要猜：在原位置用「[听不清]」或「[看不清]」占位，并在 unclearSpans 里登记起止秒与原因。",
    "3. 所有秒数都是本段视频内的绝对秒（从本段第 0 秒起算，可带一位小数），不是整课时间，不要写成 MM:SS；任何秒数不得超过本段实际时长，也不得超过 "
      + `${maxSegmentSec} 秒。`,
    "4. 每一类条目有多少写多少，不要只挑几条、不要合并、不要省略重复内容。",
  ];
}

const TRANSCRIPT_RULES = [
  "【transcript 老师讲话逐字稿】",
  "- 按时间顺序，把讲话切成一段段（每段一般 5–30 秒，以自然停顿或换话题为界），startSec/endSec 为该段起止秒。",
  "- 逐字忠实转写，用简体中文书写；保留口头的重复、口误后的自我更正与举例原话，不润色、不摘要、不改写成书面语。",
  "- 干支、十神、神煞等术语按老师读音写成规范汉字（如「甲子」「伤官」「墓库」）；拿不准的字照读音写并加「[?]」。",
  "- speaker：老师讲话为「老师」，学员提问或插话为「学员」，其他声音（视频旁白、他人）为「其他」。unclear=true 表示该段含听不清的部分。",
];

const BOARDS_RULES = [
  "【boards 板书 / 幻灯片 / 画面文字】",
  "- 每一次出现在画面上的板书、幻灯片、屏幕文字、手写内容都要登记：atSec 为首次清楚可见的秒，endSec 为消失或被擦掉的秒（看不出就填与 atSec 相同）。",
  "- text 按画面原样抄录（保持原有繁简、符号、箭头可用「→」表示，换行用「\\n」）；同一块板书逐步写满时，以写满后的完整内容为准再登记一次，并在 note 说明是续写。",
];

const CHARTS_RULES = [
  "【charts 命盘】",
  "- 画面上写出或老师口述的每一个命盘都登记一条（同一命盘在本段多次出现只登记一次，在 note 写其他出现时间）。",
  "- pillars 的 year/month/day/hour 各写一个干支（两个字，如「庚午」）；该柱没给出就写空字符串，不要推算。",
  "- gender：乾造（男）/ 坤造（女）/ 未说明。dayun 依次写出大运干支（有起运岁数就写 startAge，否则 null）；liunian 写老师提到的流年（有公历年份写 year，否则 null）。",
  "- source：板书 / 口述 / 两者。label 用老师的叫法（如「例一」「某女命」），没有就写「命盘N」。",
];

export function buildCourseLectureReadPrompt(input: {
  course: string; lessonLabel: string; segment: number; maxSegmentSec: number;
}): string {
  return [
    promptHeader(input),
    "请同时看画面、听声音，只根据本段视频里实际出现的声音与画面输出 JSON，不要解释，不要输出 JSON 以外的任何文字。",
    "",
    ...promptPrinciples(input.maxSegmentSec),
    "",
    ...TRANSCRIPT_RULES,
    "",
    ...BOARDS_RULES,
    "",
    ...CHARTS_RULES,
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

/**
 * 抽帧读法 · 音轨转写（整段视频被 SAFETY 拦截后才用）：只交本段音轨，只要带时间戳的逐字稿（transcript 形状同直读 Schema）。
 * 规则与命例不在这里提，之后由蒸馏环节从逐字稿里提。
 */
export function buildCourseLectureTranscriptPrompt(input: {
  course: string; lessonLabel: string; segment: number; maxSegmentSec: number;
}): string {
  return [
    promptHeader(input),
    "本次只给你本段的音轨（16kHz 单声道录音，从本段第 0 秒起），请只听声音，输出本段讲话的逐字稿 JSON（只有 transcript 一项），不要解释，不要输出 JSON 以外的任何文字。",
    "",
    "【总原则】",
    "1. 绝不编造：录音里没有说的内容一律不写；不要用你自己的命理知识补全。",
    "2. 听不清、方言难辨的地方不要猜：在原位置用「[听不清]」占位，并把该段 unclear 置为 true。",
    `3. 所有秒数都是本段录音内的绝对秒（从第 0 秒起算，可带一位小数），不要写成 MM:SS；不得超过录音实际时长，也不得超过 ${input.maxSegmentSec} 秒。`,
    "4. 从头到尾完整转写，不要只挑几段、不要摘要、不要省略重复内容。",
    "",
    ...TRANSCRIPT_RULES,
  ].join("\n");
}

/**
 * 抽帧读法 · 读画面文字：交本段按时间顺序抽出的静帧（每帧前一行标注本段内绝对秒），只要 boards 与 charts（形状同直读 Schema）。
 * batch：静帧超出单次请求上限时分批读，本次是其中一批。
 */
export function buildCourseLectureFramesPrompt(input: {
  course: string; lessonLabel: string; segment: number; maxSegmentSec: number;
  frameCount: number; fps: number; firstSec: number; lastSec: number; batch?: { index: number; total: number };
}): string {
  const every = input.fps >= 1 ? `每秒 ${input.fps} 帧` : `每 ${Number((1 / input.fps).toFixed(2))} 秒 1 帧`;
  const batch = input.batch && input.batch.total > 1 ? `（本段静帧较多，分 ${input.batch.total} 批给你，这是第 ${input.batch.index + 1} 批）` : "";
  return [
    promptHeader(input),
    `本次没有声音、也不是连续视频：上面按时间顺序给出了本段 ${input.firstSec}–${input.lastSec} 秒之间抽出的 ${input.frameCount} 张静帧（${every}）${batch}，`
      + "每张静帧前一行标注了它在本段内的时间点（秒）。请只看静帧画面，输出画面上的板书 / 幻灯片 / 屏幕文字与命盘 JSON（只有 boards、charts 两项），不要解释，不要输出 JSON 以外的任何文字。",
    "",
    "【总原则】",
    "1. 绝不编造：画面上没有写出的内容一律不写；不要用你自己的命理知识补全或推算。",
    "2. 看不清、被遮挡的字不要猜，在原位置写「[看不清]」。",
    `3. atSec / endSec 取首次 / 最后清楚可见的那张静帧标注的时间点；不得超过 ${input.maxSegmentSec} 秒。静帧之间看不到的变化不要猜。`,
    "4. 同一页幻灯片或同一块板书在连续多张静帧里不变时只登记一条（atSec 为第一张、endSec 为最后一张）；内容变了（翻页、续写、擦掉重写）就另登记一条。",
    "",
    ...BOARDS_RULES,
    "",
    "【charts 命盘】",
    "- 只登记画面上写出的命盘（本次没有声音，source 一律写「板书」）；同一命盘在多张静帧里出现只登记一次，在 note 写其他出现时间。",
    ...CHARTS_RULES.slice(2, 4),
    "- label 用画面上的叫法（如「例一」），没有就写「命盘N」。",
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

const TRANSCRIPT_ITEM_SCHEMA = OBJ({
  startSec: N("起始秒（本段内绝对秒）"),
  endSec: N("结束秒（本段内绝对秒）"),
  speaker: S("说话人", { enum: ["老师", "学员", "其他"] }),
  text: S("逐字转写"),
  unclear: B("是否含听不清的部分"),
});
const BOARD_ITEM_SCHEMA = OBJ({
  atSec: N("首次清楚可见的秒"),
  endSec: N("消失或擦掉的秒"),
  kind: S("类型", { enum: ["板书", "幻灯片", "屏幕文字", "其他"] }),
  text: S("画面原样抄录"),
  note: S("备注，没有写空字符串"),
});
const CHART_ITEM_SCHEMA = OBJ({
  atSec: N("首次出现的秒"),
  label: S("老师对此命盘的叫法"),
  gender: S("乾造/坤造/未说明", { enum: ["乾造", "坤造", "未说明"] }),
  pillars: OBJ({ year: S("年柱干支或空"), month: S("月柱干支或空"), day: S("日柱干支或空"), hour: S("时柱干支或空") }),
  dayun: ARR(OBJ({ ganzhi: S("大运干支"), startAge: I("起运岁数，未给出为 null", { nullable: true }) }), "大运"),
  liunian: ARR(OBJ({ ganzhi: S("流年干支"), year: I("公历年份，未给出为 null", { nullable: true }) }), "流年"),
  source: S("来源", { enum: ["板书", "口述", "两者"] }),
  note: S("备注，没有写空字符串"),
});
const TRANSCRIPT_ARRAY_SCHEMA = ARR(TRANSCRIPT_ITEM_SCHEMA, "老师讲话逐字稿，按时间顺序");
const BOARDS_ARRAY_SCHEMA = ARR(BOARD_ITEM_SCHEMA, "每一处板书 / 幻灯片 / 画面文字");
const CHARTS_ARRAY_SCHEMA = ARR(CHART_ITEM_SCHEMA, "本段出现的每一个命盘");

export const COURSE_LECTURE_RESPONSE_SCHEMA = OBJ({
  segmentSummaryZh: S("本段内容两三句概括"),
  transcript: TRANSCRIPT_ARRAY_SCHEMA,
  boards: BOARDS_ARRAY_SCHEMA,
  charts: CHARTS_ARRAY_SCHEMA,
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

/** 抽帧读法 · 音轨转写的回包 Schema（transcript 形状同直读）。 */
export const COURSE_LECTURE_TRANSCRIPT_RESPONSE_SCHEMA = OBJ({ transcript: TRANSCRIPT_ARRAY_SCHEMA });
/** 抽帧读法 · 读画面文字的回包 Schema（boards、charts 形状同直读）。 */
export const COURSE_LECTURE_FRAMES_RESPONSE_SCHEMA = OBJ({ boards: BOARDS_ARRAY_SCHEMA, charts: CHARTS_ARRAY_SCHEMA });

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
  /** 本次运行读成的读法（跳过的已有结果不回读，不计）。 */
  readMode?: CourseLectureReadMode;
  reasonZh?: string;
};

export type CourseLectureReadModeTally = Record<CourseLectureReadMode, number>;
type Tally = { total: number; pending: number; running: number; done: number; skipped: number; failed: number; degraded: number; readModes: CourseLectureReadModeTally };
const emptyReadModes = (): CourseLectureReadModeTally => ({ video: 0, "frames-audio": 0 });
const emptyTally = (): Tally => ({ total: 0, pending: 0, running: 0, done: 0, skipped: 0, failed: 0, degraded: 0, readModes: emptyReadModes() });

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
      if (row.status === "done" && row.readMode) tally.readModes[row.readMode] += 1;
    }
    if (row.status === "failed") failures.push({ stem: row.stem, fps: row.fps, reasonZh: row.reasonZh ?? "" });
    if (row.degraded) degraded.push({ stem: row.stem, fps: row.fps, degraded: row.degraded });
  }
  return { totals, lessons, failures, degraded };
}


/* ────────────────── 安全拦截后的「抽帧 + 音轨」读法：判定、校验、分批、合并去重 ────────────────── */

/**
 * 只认纯 SAFETY：finishReason 与 promptFeedback.blockReason 里出现的拦截原因（大小写不敏感）全部是 SAFETY 才算。
 * 夹带 PROHIBITED_CONTENT / BLOCKLIST / SPII / RECITATION / OTHER 等任何其它原因（含混合）都不算，照旧终止本段。
 * STOP、*_UNSPECIFIED 等非拦截值不计入。
 */
export function isCourseLectureSafetyBlock(finishReason: unknown, blockReason: unknown): boolean {
  const reasons = [finishReason, blockReason]
    .map((v) => String(v ?? "").trim().toUpperCase())
    .filter((v) => v && v !== "STOP" && !/_UNSPECIFIED$/.test(v));
  return reasons.length > 0 && reasons.every((v) => v === "SAFETY");
}

/** 临时媒体前缀（读完清理；与证据根目录分开）：course-lecture-read-tmp/<course>/<stem>/g<generation>/<attemptId> */
export function courseLectureFramesTempPrefix(input: { course: string; stem: string; generation: string; attemptId: string }): string {
  if (!/^\d+$/.test(input.generation)) throw new Error(`来源 generation 无效：${input.generation}`);
  if (!/^[a-zA-Z0-9._-]{1,80}$/.test(input.attemptId)) throw new Error(`attemptId 无效：${input.attemptId}`);
  return `${COURSE_LECTURE_FRAMES_TEMP_ROOT}/${courseMaterialCourseSchema.parse(input.course)}/${input.stem}/g${input.generation}/${input.attemptId}`;
}

const transcriptOnlySchema = courseLectureSegmentResultSchema.pick({ transcript: true });
const framesOnlySchema = courseLectureSegmentResultSchema.pick({ boards: true, charts: true });
export type CourseLectureTranscriptResult = Pick<CourseLectureSegmentResult, "transcript">;
export type CourseLectureFramesResult = Pick<CourseLectureSegmentResult, "boards" | "charts">;

function zodIssues(error: z.ZodError): string {
  const issues = error.issues.map((issue) => `${issue.path.join(".") || "(根)"}：${issue.message}`);
  return `结构不合规（${issues.length} 处）：${issues.join("；")}`;
}

/** 音轨转写回包校验：结构 + 时间不越界、起止有序、按时间不倒退；整份过或整份拒。 */
export function validateCourseLectureTranscriptResult(decoded: unknown, options: { maxSegmentSec: number }): CourseLectureTranscriptResult {
  const parsed = transcriptOnlySchema.safeParse(decoded);
  if (!parsed.success) throw new Error(zodIssues(parsed.error));
  const problems: string[] = [];
  const max = options.maxSegmentSec;
  parsed.data.transcript.forEach((row, i) => {
    if (row.endSec < row.startSec) problems.push(`transcript[${i}] 结束秒 ${row.endSec} 早于起始秒 ${row.startSec}`);
    if (row.startSec > max || row.endSec > max) problems.push(`transcript[${i}] 秒数超过本段上限 ${max}`);
    const prev = parsed.data.transcript[i - 1];
    if (prev && row.startSec < prev.startSec) problems.push(`transcript[${i}] 起始秒早于上一段（未按时间顺序）`);
  });
  if (problems.length) throw new Error(`内容不合规（${problems.length} 处）：${problems.join("；")}`);
  const n = Array.isArray((decoded as { transcript?: unknown }).transcript) ? ((decoded as { transcript: unknown[] }).transcript).length : -1;
  if (n !== parsed.data.transcript.length) throw new Error(`条数对账不一致：transcript 解码 ${n} 条、校验后 ${parsed.data.transcript.length} 条`);
  return parsed.data;
}

/** 读画面文字回包校验：结构 + 秒数落在本批静帧覆盖的区间内（容差 = 一个抽帧间隔）；整份过或整份拒。 */
export function validateCourseLectureFramesResult(decoded: unknown, options: { minSec: number; maxSec: number }): CourseLectureFramesResult {
  const parsed = framesOnlySchema.safeParse(decoded);
  if (!parsed.success) throw new Error(zodIssues(parsed.error));
  const problems: string[] = [];
  const inRange = (v: number) => v >= options.minSec && v <= options.maxSec;
  parsed.data.boards.forEach((row, i) => {
    if (row.endSec < row.atSec) problems.push(`boards[${i}] 结束秒 ${row.endSec} 早于起始秒 ${row.atSec}`);
    if (!inRange(row.atSec) || !inRange(row.endSec)) problems.push(`boards[${i}] 秒数不在本批静帧区间 ${options.minSec}–${options.maxSec} 内`);
  });
  parsed.data.charts.forEach((row, i) => { if (!inRange(row.atSec)) problems.push(`charts[${i}] 秒数不在本批静帧区间 ${options.minSec}–${options.maxSec} 内`); });
  if (problems.length) throw new Error(`内容不合规（${problems.length} 处）：${problems.join("；")}`);
  const before = countCourseLectureItems(decoded);
  if (before.boards !== parsed.data.boards.length || before.charts !== parsed.data.charts.length) {
    throw new Error(`条数对账不一致：boards ${before.boards}/${parsed.data.boards.length}，charts ${before.charts}/${parsed.data.charts.length}`);
  }
  return parsed.data;
}

export type CourseLectureFrameRef = { atSec: number; bytes: number };
export type CourseLectureFrameBatch = { index: number; total: number; frameIndices: number[]; firstSec: number; lastSec: number };

/**
 * 静帧分批：按时间顺序贪心装批，单批同时满足图片数、静帧总字节、估算输入 token（提示词 + 张数 × 1120）三个上限；
 * 单张超过 7 MB 直接报错（分批无济于事）。不丢帧：每帧恰好落在一批。
 */
export function planCourseLectureFrameBatches(input: {
  frames: readonly CourseLectureFrameRef[];
  maxFrames: number;
  maxBytes: number;
  maxInputTokens: number;
  promptTokens: number;
}): CourseLectureFrameBatch[] {
  if (!input.frames.length) throw new Error("没有抽到任何帧");
  const perBatchByTokens = Math.floor((input.maxInputTokens - input.promptTokens) / COURSE_LECTURE_FRAMES_TOKENS_PER_IMAGE);
  const cap = Math.min(input.maxFrames, perBatchByTokens);
  if (cap < 1) throw new Error(`输入 token 上限 ${input.maxInputTokens} 连一张静帧都装不下`);
  const groups: number[][] = [];
  let current: number[] = [];
  let bytes = 0;
  input.frames.forEach((frame, i) => {
    if (frame.bytes > COURSE_LECTURE_FRAMES_MAX_IMAGE_BYTES) throw new Error(`第 ${i} 帧 ${frame.bytes} 字节，超过单张 ${COURSE_LECTURE_FRAMES_MAX_IMAGE_BYTES} 字节上限`);
    if (frame.bytes > input.maxBytes) throw new Error(`第 ${i} 帧 ${frame.bytes} 字节，超过单批 ${input.maxBytes} 字节上限`);
    if (current.length && (current.length >= cap || bytes + frame.bytes > input.maxBytes)) { groups.push(current); current = []; bytes = 0; }
    current.push(i);
    bytes += frame.bytes;
  });
  if (current.length) groups.push(current);
  return groups.map((frameIndices, index) => ({
    index, total: groups.length, frameIndices,
    firstSec: input.frames[frameIndices[0]!]!.atSec, lastSec: input.frames[frameIndices[frameIndices.length - 1]!]!.atSec,
  }));
}

const normalizeBoardText = (text: string) => text.replace(/\s+/g, "");
const chartKey = (c: CourseLectureSegmentResult["charts"][number]) => {
  const p = c.pillars;
  if (!p.year && !p.month && !p.day && !p.hour) return null;
  return `${c.gender}|${p.year}|${p.month}|${p.day}|${p.hour}`;
};

export type CourseLectureFramesMergeLog = {
  boardsIn: number; boardsOut: number; chartsIn: number; chartsOut: number;
  /** 被并入的条目：来自第几批第几条 → 并入合并后第几条。 */
  merges: Array<{ kind: "boards" | "charts"; batch: number; item: number; into: number }>;
};

/**
 * 各批读画面结果按时间合并去重（规则）：
 * boards：全部批的条目按 atSec 稳定排序后，相邻两条 kind 相同且正文去掉空白后完全相同（同一页幻灯片 / 同一块板书连续多帧）
 *   → 只留一条，atSec 取较早、endSec 取较晚，note 去重拼接；内容不同（翻页、续写）或中间隔了别的画面 → 各自保留。
 * charts：四柱与乾坤完全相同的命盘只留首次出现的一条（四柱全空的不参与去重）；后续出现时间写进 note「另见 N 秒」，
 *   大运 / 流年取条目更多的那份。
 * 合并前后条数与每一次并入都记进合并日志（随证据落档），不静默丢条。
 */
export function mergeCourseLectureFrameBatches(batches: ReadonlyArray<CourseLectureFramesResult>): { value: CourseLectureFramesResult; log: CourseLectureFramesMergeLog } {
  const log: CourseLectureFramesMergeLog = { boardsIn: 0, boardsOut: 0, chartsIn: 0, chartsOut: 0, merges: [] };
  const boardRows: Array<{ row: CourseLectureSegmentResult["boards"][number]; batch: number; item: number; order: number }> = [];
  const chartRows: Array<{ row: CourseLectureSegmentResult["charts"][number]; batch: number; item: number; order: number }> = [];
  batches.forEach((b, batch) => {
    b.boards.forEach((row, item) => boardRows.push({ row, batch, item, order: boardRows.length }));
    b.charts.forEach((row, item) => chartRows.push({ row, batch, item, order: chartRows.length }));
  });
  log.boardsIn = boardRows.length;
  log.chartsIn = chartRows.length;
  boardRows.sort((a, b) => a.row.atSec - b.row.atSec || a.order - b.order);
  chartRows.sort((a, b) => a.row.atSec - b.row.atSec || a.order - b.order);
  const boards: CourseLectureSegmentResult["boards"] = [];
  for (const entry of boardRows) {
    const last = boards[boards.length - 1];
    if (last && last.kind === entry.row.kind && normalizeBoardText(last.text) === normalizeBoardText(entry.row.text)) {
      last.atSec = Math.min(last.atSec, entry.row.atSec);
      last.endSec = Math.max(last.endSec, entry.row.endSec);
      if (entry.row.note && !last.note.split("；").includes(entry.row.note)) last.note = last.note ? `${last.note}；${entry.row.note}` : entry.row.note;
      log.merges.push({ kind: "boards", batch: entry.batch, item: entry.item, into: boards.length - 1 });
      continue;
    }
    boards.push({ ...entry.row });
  }
  const charts: CourseLectureSegmentResult["charts"] = [];
  const seen = new Map<string, number>();
  for (const entry of chartRows) {
    const key = chartKey(entry.row);
    const at = key === null ? undefined : seen.get(key);
    if (at !== undefined) {
      const kept = charts[at]!;
      const extra = `另见 ${entry.row.atSec} 秒`;
      kept.note = kept.note ? `${kept.note}；${extra}` : extra;
      if (entry.row.dayun.length > kept.dayun.length) kept.dayun = entry.row.dayun;
      if (entry.row.liunian.length > kept.liunian.length) kept.liunian = entry.row.liunian;
      log.merges.push({ kind: "charts", batch: entry.batch, item: entry.item, into: at });
      continue;
    }
    if (key !== null) seen.set(key, charts.length);
    charts.push({ ...entry.row, pillars: { ...entry.row.pillars }, dayun: [...entry.row.dayun], liunian: [...entry.row.liunian] });
  }
  log.boardsOut = boards.length;
  log.chartsOut = charts.length;
  const mergedBoards = log.merges.filter((m) => m.kind === "boards").length;
  const mergedCharts = log.merges.length - mergedBoards;
  if (log.boardsIn !== log.boardsOut + mergedBoards || log.chartsIn !== log.chartsOut + mergedCharts) {
    throw new Error(`合并条数对账不一致：boards ${log.boardsIn}→${log.boardsOut}（并入 ${mergedBoards}），charts ${log.chartsIn}→${log.chartsOut}（并入 ${mergedCharts}）`);
  }
  return { value: { boards, charts }, log };
}

/**
 * 抽帧读法的跨步骤条数对账（仓库铁律：原始与消费条数不一致为阻断项）。
 * 合成 parsed 的条数必须等于：transcript = 音轨 decoded 条数；boards / charts = 已读各批 decoded 条数之和 − 合并日志里并入的条数；
 * rules / cases / unclearSpans = 0。返回不一致项（空数组 = 对得上）。
 */
export function reconcileCourseLectureFramesAudioCounts(input: {
  composed: CourseLectureItemCounts;
  audioDecoded: number;
  batchDecoded: ReadonlyArray<{ boards: number; charts: number }>;
  mergeLog?: Pick<CourseLectureFramesMergeLog, "merges">;
}): string[] {
  const merged = (kind: "boards" | "charts") => (input.mergeLog?.merges ?? []).filter((m) => m.kind === kind).length;
  const sum = (kind: "boards" | "charts") => input.batchDecoded.reduce((total, b) => total + b[kind], 0);
  const expected: CourseLectureItemCounts = {
    transcript: input.audioDecoded,
    boards: sum("boards") - merged("boards"),
    charts: sum("charts") - merged("charts"),
    rules: 0, cases: 0, unclearSpans: 0,
  };
  const problems: string[] = [];
  for (const key of COUNT_KEYS) {
    if (expected[key] !== input.composed[key]) problems.push(`${key} 应为 ${expected[key]} 条（原始 decoded 推算），合成后 ${input.composed[key]} 条`);
  }
  return problems;
}
