/**
 * 课程讲座「命盘细读」（课程直读探针 probes/course-lecture-read 的 mode = "charts"）的纯逻辑：
 * 任务清单与配置校验、抽帧时间窗与采样、本机帧差去重（动态区域屏蔽）、预筛 / 细读提示词与原生 Schema、回包校验、
 * 干支校验（60 甲子、五虎遁、五鼠遁、大运顺逆相接、流年与年份、出生年）、多帧聚类与逐字多数表决、命例结论。
 *
 * 背景（站长 2026-12-03）：整段直读里同一张命盘在相邻分片被读成不同四柱；读片矛盾的命盘不作内容。
 * 遇到这种情况就抽帧对照时间轴细读，同意花这笔模型费用。
 *
 * 公开仓库：本文件与测试只含规则与虚构数据；任务清单（分片名 + 秒数 + 命例 id）只经探针请求 config 传入。
 * 不含任何网络 / 文件读写；调用层与编排在 server/services/courseLectureChartsRunner.ts。
 */
import { z } from "zod";
import { courseMaterialCourseSchema } from "./courseMaterial";
import {
  COURSE_LECTURE_FRAMES_DEFAULT_MAX_BYTES_PER_REQUEST,
  COURSE_LECTURE_FRAMES_DEFAULT_MAX_INPUT_TOKENS,
  COURSE_LECTURE_FRAMES_MAX_IMAGES_PER_REQUEST,
  COURSE_LECTURE_FRAMES_CONTEXT_TOKENS,
  COURSE_LECTURE_READ_DEFAULT_MAX_SEGMENT_SEC,
  COURSE_LECTURE_READ_EVIDENCE_ROOT,
  COURSE_LECTURE_READ_MAX_CONCURRENCY,
  COURSE_LECTURE_READ_MAX_FPS,
  COURSE_LECTURE_ROUTES,
  COURSE_LECTURE_SAFETY_ESCALATION_MODEL_DEFAULT,
  courseLectureFpsTag,
  normalizeCourseLectureStem,
} from "./courseLectureRead";
import { isGeminiModelId } from "./geminiModelConfig";

/* ────────────────── 常量 ────────────────── */

/** 命盘细读提示词与 Schema 版本：进入续跑键（改提示词须升版本）。 */
export const COURSE_LECTURE_CHARTS_PROMPT_VERSION = "c2" as const;
/** 缺省每秒 1 帧（站长 1203 指示「较密的间隔」）。 */
export const COURSE_LECTURE_CHARTS_DEFAULT_FPS = 1;
/**
 * 每项时间窗抽帧上限：复用抽帧读法单次请求图片数上限（Vertex 文档单次提示 ≤ 3,000 张图）。
 * 预筛把整窗代表帧放进一批，超出这个数本来也装不下；窗口 × fps 超过时改为均匀降采样到上限。
 */
export const COURSE_LECTURE_CHARTS_DEFAULT_MAX_FRAMES_PER_ITEM = COURSE_LECTURE_FRAMES_MAX_IMAGES_PER_REQUEST;
/**
 * 每张不同命盘画面细读几帧：多帧多数表决至少要 2 票，3 是能分出多数的最小奇数。
 * 一段同盘画面不足 3 帧时全读。
 */
export const COURSE_LECTURE_CHARTS_DEFAULT_SAMPLES_PER_RUN = 3;
/**
 * 本机去重的缩略图（灰度）尺寸与判定：本机合成测试视频（720p、约 600kbps、带摄像头小窗）实测：
 * 160×90、像素差 > 32 视为变化；换盘 0.8%、红笔圈画 0.56%，静止画面去掉动态区域后为 0。取 0.2% 为新画面阈值。
 */
export const COURSE_LECTURE_CHARTS_THUMB_WIDTH = 160;
export const COURSE_LECTURE_CHARTS_THUMB_HEIGHT = 90;
export const COURSE_LECTURE_CHARTS_DEFAULT_PIXEL_DELTA = 32;
export const COURSE_LECTURE_CHARTS_DEFAULT_CHANGE_FRACTION = 0.002;
/**
 * 动态区域（摄像头小窗、走动的人）：在 ≥ 10% 的相邻帧对里（且至少 6 次）变化的像素判为动态，再向外扩 2 像素（缩略图上）补齐小窗里偶尔才变的像素，
 * 比较时屏蔽。本机实测（55 帧窗口、4 次换片）：幻灯片区域像素最多变 4 次（7.4%），摄像头小窗像素多为 8–20 次。
 * 动态区域超过画面 25% 时视为整屏都在变（如老师来回翻页），不屏蔽（宁可多分组多预筛，不漏换盘）。
 */
export const COURSE_LECTURE_CHARTS_DYNAMIC_PIXEL_RATIO = 0.1;
export const COURSE_LECTURE_CHARTS_DYNAMIC_DILATE = 2;
/** 至少变 6 次才可能判动态：短窗口里老师在两页之间来回切几次，不至于把两页的字当成动态区域屏蔽掉。 */
export const COURSE_LECTURE_CHARTS_DYNAMIC_MIN_CHANGES = 6;
export const COURSE_LECTURE_CHARTS_DYNAMIC_MAX_FRACTION = 0.25;
/** 判定「同一盘」：可比位置里一致的多于不一致的，且一致位置不少于四柱 8 字的一半。 */
export const COURSE_LECTURE_CHARTS_SAME_CHART_MIN_MATCHES = 4;
/** verified 至少要几帧（多帧一致才算）。 */
export const COURSE_LECTURE_CHARTS_MIN_AGREEING_FRAMES = 2;

export const HEAVENLY_STEMS = "甲乙丙丁戊己庚辛壬癸";
export const EARTHLY_BRANCHES = "子丑寅卯辰巳午未申酉戌亥";
export const CHART_UNCLEAR = "unclear" as const;
export const CHART_GENDERS = ["乾造", "坤造", "未标明", CHART_UNCLEAR] as const;
export type ChartGender = (typeof CHART_GENDERS)[number];
export const CHART_PILLAR_KEYS = ["year", "month", "day", "hour"] as const;
export type ChartPillarKey = (typeof CHART_PILLAR_KEYS)[number];
const PILLAR_ZH: Record<ChartPillarKey, string> = { year: "年", month: "月", day: "日", hour: "时" };

/* ────────────────── 任务清单与配置 ────────────────── */

const caseIdSchema = z.string().regex(/^[a-zA-Z0-9._-]{1,80}$/, "命例 id 只允许字母数字点下划线连字符（1–80）");
const ganzhiKeywordSchema = z.string().refine(
  (v) => (v.length === 1 && (HEAVENLY_STEMS.includes(v) || EARTHLY_BRANCHES.includes(v)))
    || (v.length === 2 && HEAVENLY_STEMS.includes(v[0]!) && EARTHLY_BRANCHES.includes(v[1]!)),
  { message: "干支关键词须为一个天干 / 地支字或两字干支" },
);

/** 一项：分片名 + 分片内起止秒 + 命例 id（不含任何内容）；可选附讲解里老师口头提到的干支关键词。 */
export const courseLectureChartTaskSchema = z.object({
  stem: z.string().min(1),
  startSec: z.number().finite().min(0),
  endSec: z.number().finite().positive(),
  caseId: caseIdSchema,
  spokenGanzhi: z.array(ganzhiKeywordSchema).max(200).optional(),
}).superRefine((v, ctx) => {
  if (v.endSec <= v.startSec) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `endSec ${v.endSec} 须大于 startSec ${v.startSec}` });
});
export type CourseLectureChartTask = z.infer<typeof courseLectureChartTaskSchema>;

const fpsSchema = z.number().positive().max(COURSE_LECTURE_READ_MAX_FPS);

export const courseLectureChartsConfigSchema = z.object({
  course: courseMaterialCourseSchema,
  mode: z.literal("charts"),
  runId: z.string().regex(/^[a-zA-Z0-9._-]{1,80}$/).optional(),
  tasks: z.array(courseLectureChartTaskSchema).min(1),
  /** 时间窗内抽帧频率（帧/秒），缺省 1。 */
  fps: fpsSchema.default(COURSE_LECTURE_CHARTS_DEFAULT_FPS),
  /** 每项抽帧上限，超出均匀降采样（缺省 = 单次请求图片上限 3000）。 */
  maxFramesPerItem: z.number().int().min(1).max(COURSE_LECTURE_FRAMES_MAX_IMAGES_PER_REQUEST).default(COURSE_LECTURE_CHARTS_DEFAULT_MAX_FRAMES_PER_ITEM),
  /** 帧格式：png = 解码后无损（缺省，看清小字）；jpeg = q:v 2。均保持原分辨率不缩放。 */
  frameFormat: z.enum(["png", "jpeg"]).default("png"),
  /** 本机去重：像素差阈值（0–255）与新画面阈值（变化像素占比）。 */
  dedupPixelDelta: z.number().int().min(1).max(255).default(COURSE_LECTURE_CHARTS_DEFAULT_PIXEL_DELTA),
  dedupChangeFraction: z.number().min(0).max(1).default(COURSE_LECTURE_CHARTS_DEFAULT_CHANGE_FRACTION),
  /** 每段同盘画面细读几帧（缺省 3）。 */
  samplesPerRun: z.number().int().min(1).max(30).default(COURSE_LECTURE_CHARTS_DEFAULT_SAMPLES_PER_RUN),
  /** 可选：每项细读帧数硬上限（超出按时间均匀取）；缺省不设。 */
  maxDetailFramesPerItem: z.number().int().min(1).max(3000).optional(),
  model: z.string().optional(),
  modelDomain: z.string().optional(),
  concurrency: z.number().int().min(1).max(COURSE_LECTURE_READ_MAX_CONCURRENCY).default(5),
  routes: z.array(z.enum(COURSE_LECTURE_ROUTES)).min(1).default(["vertex"]),
  /** 细读思考档（缺省 HIGH）；预筛只判有无命盘，缺省 LOW。 */
  thinkingLevel: z.enum(["LOW", "MEDIUM", "HIGH"]).default("HIGH"),
  screenThinkingLevel: z.enum(["LOW", "MEDIUM", "HIGH"]).default("LOW"),
  temperature: z.number().min(0).max(2).optional(),
  maxSegmentSec: z.number().positive().max(3600).default(COURSE_LECTURE_READ_DEFAULT_MAX_SEGMENT_SEC),
  backoffMs: z.array(z.number().int().min(0).max(600_000)).max(10).optional(),
  heartbeatMs: z.number().int().min(10_000).max(1_800_000).optional(),
  /** 某帧仍被 SAFETY 拦截时换用的升级模型（同抽帧读法口径）；空串 = 不升级。 */
  safetyEscalationModel: z.string().default(COURSE_LECTURE_SAFETY_ESCALATION_MODEL_DEFAULT),
  /** 预筛分批上限（同抽帧读法）。 */
  screenMaxFramesPerRequest: z.number().int().min(1).max(COURSE_LECTURE_FRAMES_MAX_IMAGES_PER_REQUEST).default(COURSE_LECTURE_FRAMES_MAX_IMAGES_PER_REQUEST),
  screenMaxBytesPerRequest: z.number().int().min(1024 * 1024).max(2 * 1024 * 1024 * 1024).default(COURSE_LECTURE_FRAMES_DEFAULT_MAX_BYTES_PER_REQUEST),
  screenMaxInputTokens: z.number().int().min(10_000).max(COURSE_LECTURE_FRAMES_CONTEXT_TOKENS).default(COURSE_LECTURE_FRAMES_DEFAULT_MAX_INPUT_TOKENS),
}).superRefine((value, ctx) => {
  const escalation = value.safetyEscalationModel.trim();
  if (escalation && !isGeminiModelId(escalation)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `safetyEscalationModel 不是合法的 Gemini 模型标识：${escalation}` });
  if (new Set(value.routes).size !== value.routes.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "routes 有重复" });
  const seen = new Set<string>();
  value.tasks.forEach((t, i) => {
    const stem = normalizeCourseLectureStem(t.stem);
    if (!new RegExp(`^${value.course}-l\\d{1,3}-s\\d{1,4}$`).test(stem)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["tasks", i, "stem"], message: `分片名须形如 ${value.course}-L09-s005：${t.stem}` });
    }
    if (t.endSec - t.startSec > value.maxSegmentSec) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["tasks", i], message: `时间窗 ${t.endSec - t.startSec} 秒超过单段上限 maxSegmentSec=${value.maxSegmentSec}` });
    }
    const key = courseLectureChartItemKey({ ...t, stem });
    if (seen.has(key)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["tasks", i], message: `任务重复：${key}` });
    seen.add(key);
  });
});
export type CourseLectureChartsConfig = z.infer<typeof courseLectureChartsConfigSchema>;

/** 秒数进对象路径：保留一位小数，小数点换成 _。 */
function secTag(sec: number): string {
  return String(Math.round(sec * 10) / 10).replace(/\./g, "_");
}

export function courseLectureChartItemKey(task: { caseId: string; stem: string; startSec: number; endSec: number }): string {
  return `${task.caseId}/${task.stem.trim()}-${secTag(task.startSec)}-${secTag(task.endSec)}`;
}

/**
 * 每项（命例 × 分片 × 时间窗）× 来源版本 × 模型 × fps × 提示词版本一个目录：
 * course-lecture-read/<course>/chart-reread/<caseId>/<stem>-<起>-<止>/g<generation>/<model>-fps<N>-<format>-c1/
 * 其下 item.json 为续跑「已完成」标记；attempts/<attemptId>/ 存每发 request / raw / decoded / rejected（只增不覆盖）。
 */
export function courseLectureChartItemKeyPrefix(input: {
  course: string; task: { caseId: string; stem: string; startSec: number; endSec: number }; generation: string; model: string; fps: number; frameFormat: string;
}): string {
  if (!/^\d+$/.test(input.generation)) throw new Error(`来源 generation 无效：${input.generation}`);
  if (!isGeminiModelId(input.model)) throw new Error(`模型标识无效：${input.model}`);
  return `${COURSE_LECTURE_READ_EVIDENCE_ROOT}/${courseMaterialCourseSchema.parse(input.course)}/chart-reread/${courseLectureChartItemKey(input.task)}`
    + `/g${input.generation}/${input.model}-${courseLectureFpsTag(input.fps)}-${input.frameFormat}-${COURSE_LECTURE_CHARTS_PROMPT_VERSION}`;
}

export function courseLectureChartItemObjectName(keyPrefix: string): string {
  return `${keyPrefix}/item.json`;
}

/* ────────────────── 抽帧时间窗与采样 ────────────────── */

/**
 * 时间窗按分片实际时长截断，窗口 × fps 超过上限时均匀降采样（有效 fps = 上限 / 窗长）。
 * 返回帧时间点：第 k 张 = startSec + k / fps（fps 滤镜 round=up 口径，同抽帧读法实测）。
 */
export function planCourseLectureChartWindow(input: { startSec: number; endSec: number; durationSec: number; fps: number; maxFrames: number }): {
  startSec: number; endSec: number; clipped: boolean; fps: number; downsampled: boolean; expectedFrames: number;
} {
  if (!(input.durationSec > 0)) throw new Error(`分片时长无效：${input.durationSec}`);
  if (input.startSec >= input.durationSec) throw new Error(`起点 ${input.startSec} 秒不在分片时长 ${input.durationSec} 秒之内`);
  const endSec = Math.min(input.endSec, input.durationSec);
  const windowSec = endSec - input.startSec;
  let fps = input.fps;
  let downsampled = false;
  if (Math.ceil(windowSec * fps) > input.maxFrames) {
    fps = input.maxFrames / windowSec;
    downsampled = true;
  }
  return { startSec: input.startSec, endSec, clipped: endSec < input.endSec, fps, downsampled, expectedFrames: Math.min(input.maxFrames, Math.ceil(windowSec * fps)) };
}

export function courseLectureChartFrameSec(startSec: number, index: number, fps: number): number {
  return Math.round((startSec + index / fps) * 10) / 10;
}

/** 在 [0, length) 里均匀取 n 个下标（含首尾，去重，升序）。 */
export function spreadIndices(length: number, n: number): number[] {
  if (length <= 0 || n <= 0) return [];
  if (n >= length) return Array.from({ length }, (_, i) => i);
  if (n === 1) return [Math.floor((length - 1) / 2)];
  const out: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const value = Math.round((i * (length - 1)) / (n - 1));
    if (out[out.length - 1] !== value) out.push(value);
  }
  return out;
}

/* ────────────────── 本机帧差去重 ────────────────── */

export type CourseLectureChartFrameGroup = {
  /** 组号（0 起，按时间）。 */
  id: number;
  /** 本组帧下标（连续、升序）。 */
  frameIndices: number[];
  /** 代表帧（交预筛）：组内居中一帧。 */
  representative: number;
};

/**
 * 稳定画面分组（只靠缩略图，不调模型）：
 * 1. 动态区域屏蔽：在 ≥ dynamicRatio 的相邻帧对里变化（差 > pixelDelta）的像素视为动态（摄像头小窗、人走动），
 *    向外扩 dilate 像素后比较时忽略；相邻帧对少于 2 对、或动态区域超过画面 maxDynamicFraction 时不屏蔽。
 * 2. 逐帧与本组首帧（锚点）比较：未屏蔽像素里变化占比 > changeFraction 即开新组（与锚点比，渐进的圈画累积也能分出来）。
 * 每帧恰好落在一组。缩略图须同尺寸灰度（每像素 1 字节）。
 */
export function groupCourseLectureChartFrames(thumbs: ReadonlyArray<Uint8Array>, options: {
  pixelDelta: number; changeFraction: number; dynamicRatio?: number; dilate?: number; maxDynamicFraction?: number; width?: number;
}): { groups: CourseLectureChartFrameGroup[]; dynamicPixels: number; pixels: number; maskDisabled: boolean } {
  if (!thumbs.length) return { groups: [], dynamicPixels: 0, pixels: 0, maskDisabled: false };
  const pixels = thumbs[0]!.length;
  thumbs.forEach((t, i) => { if (t.length !== pixels) throw new Error(`第 ${i} 张缩略图 ${t.length} 字节，与首张 ${pixels} 字节不一致`); });
  const dynamic = new Uint8Array(pixels);
  let dynamicPixels = 0;
  let maskDisabled = false;
  const pairs = thumbs.length - 1;
  if (pairs >= 2) {
    const changes = new Uint32Array(pixels);
    for (let i = 1; i < thumbs.length; i += 1) {
      const a = thumbs[i - 1]!;
      const b = thumbs[i]!;
      for (let p = 0; p < pixels; p += 1) if (Math.abs(a[p]! - b[p]!) > options.pixelDelta) changes[p] += 1;
    }
    const ratio = options.dynamicRatio ?? COURSE_LECTURE_CHARTS_DYNAMIC_PIXEL_RATIO;
    const seed = new Uint8Array(pixels);
    for (let p = 0; p < pixels; p += 1) if (changes[p]! >= Math.max(COURSE_LECTURE_CHARTS_DYNAMIC_MIN_CHANGES, ratio * pairs)) seed[p] = 1;
    const width = options.width ?? (pixels === COURSE_LECTURE_CHARTS_THUMB_WIDTH * COURSE_LECTURE_CHARTS_THUMB_HEIGHT ? COURSE_LECTURE_CHARTS_THUMB_WIDTH : pixels);
    const height = Math.floor(pixels / width);
    const r = options.dilate ?? COURSE_LECTURE_CHARTS_DYNAMIC_DILATE;
    for (let p = 0; p < pixels; p += 1) {
      if (!seed[p]) continue;
      const x0 = p % width;
      const y0 = Math.floor(p / width);
      for (let y = Math.max(0, y0 - r); y <= Math.min(height - 1, y0 + r); y += 1) {
        for (let x = Math.max(0, x0 - r); x <= Math.min(width - 1, x0 + r); x += 1) dynamic[y * width + x] = 1;
      }
    }
    for (let p = 0; p < pixels; p += 1) dynamicPixels += dynamic[p]!;
    if (dynamicPixels > (options.maxDynamicFraction ?? COURSE_LECTURE_CHARTS_DYNAMIC_MAX_FRACTION) * pixels) {
      dynamic.fill(0);
      maskDisabled = true;
    }
  }
  const considered = maskDisabled ? pixels : pixels - dynamicPixels;
  const groups: CourseLectureChartFrameGroup[] = [];
  let current: number[] = [0];
  let anchor = thumbs[0]!;
  const close = () => groups.push({ id: groups.length, frameIndices: current, representative: current[Math.floor((current.length - 1) / 2)]! });
  for (let i = 1; i < thumbs.length; i += 1) {
    const t = thumbs[i]!;
    let changed = 0;
    for (let p = 0; p < pixels; p += 1) if (!dynamic[p] && Math.abs(anchor[p]! - t[p]!) > options.pixelDelta) changed += 1;
    if (considered > 0 && changed / considered > options.changeFraction) { close(); current = [i]; anchor = t; }
    else current.push(i);
  }
  close();
  return { groups, dynamicPixels, pixels, maskDisabled };
}

/** 把 rawvideo 灰度流切成每帧一张缩略图。 */
export function splitCourseLectureThumbs(raw: Uint8Array, width: number, height: number): Uint8Array[] {
  const size = width * height;
  if (raw.length % size !== 0) throw new Error(`缩略图流 ${raw.length} 字节不是 ${width}×${height} 的整数倍`);
  return Array.from({ length: raw.length / size }, (_, i) => raw.subarray(i * size, (i + 1) * size));
}

/* ────────────────── 预筛：哪些画面有命盘、是否换了盘 ────────────────── */

export function courseLectureChartFrameId(index: number): string {
  return `F${String(index).padStart(4, "0")}`;
}

function promptHeader(input: { course: string; lessonLabel: string; segment: number }): string {
  return `这是一门盲派八字课程的讲课录像（课程 ${input.course}，第 ${input.lessonLabel} 课，第 ${input.segment} 段）。`;
}

export function buildCourseLectureChartScreenPrompt(input: {
  course: string; lessonLabel: string; segment: number; startSec: number; endSec: number; frameCount: number; batch?: { index: number; total: number };
}): string {
  const batch = input.batch && input.batch.total > 1 ? `（分 ${input.batch.total} 批，这是第 ${input.batch.index + 1} 批）` : "";
  return [
    promptHeader(input),
    `上面按时间顺序给出本段 ${input.startSec}–${input.endSec} 秒之间的 ${input.frameCount} 张静帧${batch}，每张前一行标注了帧号（如 F0003）与它在本段内的秒数。`,
    "这一步只做预筛：逐帧判断画面上有没有命盘、是不是换了一张盘。不要抄写任何干支，不要解释，只输出 JSON。",
    "",
    "【frames】每张静帧恰好一条，按给出的顺序，frameId 照抄标注：",
    "- hasChart：画面上是否有命盘，即按年、月、日、时四柱排列的天干地支（排盘软件截图、幻灯片、手写板书都算）。只有零散干支字、口诀表、关系图而没有四柱排盘的，写 false。",
    "- chartCount：画面上可见（含只露出一部分）的命盘张数；hasChart=false 时写 0。",
    "- sameChartsAsPrevious：与本次给出的上一张 hasChart=true 的静帧相比，画面上的命盘是否还是同一张 / 同一组（只多了圈画、光标移动、摄像头小窗变化都算 true；换了盘、盘上的字变了、多了或少了一张盘都算 false）。它是本次第一张有命盘的静帧，或 hasChart=false 时，写 false。",
  ].join("\n");
}

const S = (description: string, extra: Record<string, unknown> = {}) => ({ type: "STRING", description, ...extra });
const I = (description: string) => ({ type: "INTEGER", description });
const B = (description: string) => ({ type: "BOOLEAN", description });
const OBJ = (properties: Record<string, unknown>) => ({ type: "OBJECT", properties, required: Object.keys(properties), propertyOrdering: Object.keys(properties) });
const ARR = (items: unknown, description: string) => ({ type: "ARRAY", items, description });

export const COURSE_LECTURE_CHART_SCREEN_RESPONSE_SCHEMA = OBJ({
  frames: ARR(OBJ({
    frameId: S("帧号，照抄标注"),
    hasChart: B("画面上是否有四柱命盘"),
    chartCount: I("可见命盘张数"),
    sameChartsAsPrevious: B("命盘是否与上一张有命盘的静帧相同"),
  }), "每张静帧一条，按给出顺序"),
});

const screenSchema = z.object({
  frames: z.array(z.object({
    frameId: z.string(), hasChart: z.boolean(), chartCount: z.number().int().min(0).max(20), sameChartsAsPrevious: z.boolean(),
  }).passthrough()),
}).passthrough();
export type CourseLectureChartScreenResult = z.infer<typeof screenSchema>;

/** 预筛回包校验：每张送出的帧恰好一条（条数与帧号对账），标记自洽；整份过或整份拒。 */
export function validateCourseLectureChartScreen(decoded: unknown, frameIds: readonly string[]): CourseLectureChartScreenResult {
  const parsed = screenSchema.safeParse(decoded);
  if (!parsed.success) throw new Error(`结构不合规：${parsed.error.issues.map((i) => `${i.path.join(".") || "(根)"}：${i.message}`).join("；")}`);
  const problems: string[] = [];
  const rows = parsed.data.frames;
  if (rows.length !== frameIds.length) problems.push(`条数对账不一致：送出 ${frameIds.length} 帧、回了 ${rows.length} 条`);
  const sent = new Set(frameIds);
  const got = new Set<string>();
  rows.forEach((row, i) => {
    if (!sent.has(row.frameId)) problems.push(`frames[${i}].frameId=${row.frameId} 不是送出的帧`);
    if (got.has(row.frameId)) problems.push(`frames[${i}].frameId=${row.frameId} 重复`);
    got.add(row.frameId);
    if (row.hasChart && row.chartCount < 1) problems.push(`frames[${i}] hasChart=true 但 chartCount=0`);
    if (!row.hasChart && (row.chartCount !== 0 || row.sameChartsAsPrevious)) problems.push(`frames[${i}] hasChart=false 但 chartCount / sameChartsAsPrevious 不为空`);
  });
  const missing = frameIds.filter((id) => !got.has(id));
  if (missing.length) problems.push(`缺少帧：${missing.join("、")}`);
  if (problems.length) throw new Error(`内容不合规（${problems.length} 处）：${problems.join("；")}`);
  return parsed.data;
}

export type CourseLectureChartRun = {
  /** 本段同盘画面的序号（0 起）。 */
  id: number;
  /** 组成本段同盘画面的稳定画面组（按时间）。 */
  groupIds: number[];
  /** 这些组的全部帧下标（升序）。 */
  frameIndices: number[];
};

/**
 * 由预筛结果得出「同盘画面段」：按组时间顺序，hasChart 的组里 sameChartsAsPrevious=false 开新段、true 并入上一段
 * （中间隔着无命盘的组也并入：老师切走再切回同一张盘）。批首的第一张有命盘的帧总是开新段（跨批不比较，只会多读不会漏读）。
 */
export function planCourseLectureChartRuns(groups: ReadonlyArray<CourseLectureChartFrameGroup>, screenByGroup: ReadonlyMap<number, { hasChart: boolean; sameChartsAsPrevious: boolean }>): CourseLectureChartRun[] {
  const runs: CourseLectureChartRun[] = [];
  for (const group of groups) {
    const screen = screenByGroup.get(group.id);
    if (!screen?.hasChart) continue;
    const last = runs[runs.length - 1];
    if (last && screen.sameChartsAsPrevious) {
      last.groupIds.push(group.id);
      last.frameIndices = last.frameIndices.concat(group.frameIndices);
    } else {
      runs.push({ id: runs.length, groupIds: [group.id], frameIndices: group.frameIndices.slice() });
    }
  }
  return runs;
}

/**
 * 细读帧：每段同盘画面按时间均匀取 samplesPerRun 帧（段内帧不足全取）；可选每项硬上限（超出按时间均匀取）。
 * 返回升序、去重的帧下标与所属段号。
 */
export function pickCourseLectureChartDetailFrames(runs: ReadonlyArray<CourseLectureChartRun>, options: { samplesPerRun: number; maxDetailFrames?: number }): Array<{ frameIndex: number; runId: number }> {
  let picked: Array<{ frameIndex: number; runId: number }> = [];
  const seen = new Set<number>();
  for (const run of runs) {
    for (const k of spreadIndices(run.frameIndices.length, options.samplesPerRun)) {
      const frameIndex = run.frameIndices[k]!;
      if (seen.has(frameIndex)) continue;
      seen.add(frameIndex);
      picked.push({ frameIndex, runId: run.id });
    }
  }
  picked.sort((a, b) => a.frameIndex - b.frameIndex);
  if (options.maxDetailFrames !== undefined && picked.length > options.maxDetailFrames) {
    picked = spreadIndices(picked.length, options.maxDetailFrames).map((i) => picked[i]!);
  }
  return picked;
}

/* ────────────────── 细读：单帧逐字抄录命盘 ────────────────── */

export function buildCourseLectureChartReadPrompt(input: { course: string; lessonLabel: string; segment: number; atSec: number }): string {
  return [
    promptHeader(input),
    `上面是本段第 ${input.atSec} 秒的一张静帧。请只抄录这张画面上写出的命盘，输出 JSON，不要解释。`,
    "",
    "【铁律】",
    "1. 逐字照录：每个字只写画面上实际看到的字。绝不根据命理规则（五虎遁、五鼠遁、大运排法、出生日期、上下文、老师可能想写的字）推算、补全或改正任何一个字；即使画面上的字看起来不合规则，也照抄。",
    "2. 看不清、被遮挡、被圈画或光标盖住、分辨不出的字（尤其形近字：己 / 已 / 巳、戊 / 戌 / 戍、壬 / 王、未 / 末、申 / 甲 / 由、辰 / 晨、午 / 牛 等拿不准时），一律写 unclear，不要猜。",
    "3. 画面上没有的项：单字写空字符串，列表给空数组，文字写空字符串。不要编。",
    "",
    "【charts】画面上每一张命盘各一条；一帧上有多张盘就分开列（按从左到右、从上到下）：",
    "- position：这张盘在画面上的位置（如「全屏」「左半边」「右上」）。",
    "- label：画面上这张盘的标题或叫法（如「八字練習」「例一」），照抄；没有写空字符串。",
    "- gender：画面写乾造 / 男 写「乾造」，坤造 / 女 写「坤造」；画面没写写「未标明」；有字但看不清写 unclear。",
    "- pillars：year / month / day / hour 四柱，各分 stem（天干）与 branch（地支）两个字段，每个字段一个字或 unclear；该柱画面上没有写空字符串。",
    "- dayun：画面上的大运，按起运先后（岁数由小到大）逐步列出，每步 stem、branch 各一个字或 unclear，ageText 照抄这一步旁边的岁数或年份文字（没有写空字符串）。画面上看不出先后时按从左到右列，并在 note 说明。",
    "- liunian：画面上标出的流年，每条 stem、branch，yearText 照抄旁边的公历年份等文字（没有写空字符串）。",
    "- birthText：画面上出生年月日时的文字逐字照录（含「公历」「农历」「出生」等字样）；没有写空字符串。",
    "- ageText：画面上的岁数文字逐字照录（如「虚岁 38」）；没有写空字符串。",
    "- verbatimText：这张盘所在区域能看清的全部文字，按从上到下、从左到右逐行照抄（换行用 \\n），看不清处写 [unclear]。",
    "- note：圈画、遮挡、只露出半张盘等情况说明；没有写空字符串。",
    "画面上没有命盘就输出 charts 为空数组。",
  ].join("\n");
}

/**
 * 单字字段不用 enum（c1 曾给每个干支字段挂 12–14 个值的 enum、含空字符串，合计约 160 个枚举值，
 * 在 Vertex 上细读请求一律 HTTP 400；官方文档：枚举值多会使 Schema 过于复杂而返回 400）。
 * 允许值写进 description，由服务端 zod 校验严格把关（不合即整份拒、带拒因修复一次）。
 */
const GZ_SCHEMA = (what: string) => ({
  stem: S(`${what}天干：${HEAVENLY_STEMS} 之一的一个字；看不清写 unclear；画面没有写空字符串`),
  branch: S(`${what}地支：${EARTHLY_BRANCHES} 之一的一个字；看不清写 unclear；画面没有写空字符串`),
});

export const COURSE_LECTURE_CHART_READ_RESPONSE_SCHEMA = OBJ({
  charts: ARR(OBJ({
    position: S("在画面上的位置"),
    label: S("标题或叫法，照抄；没有写空字符串"),
    gender: S("乾造 / 坤造 / 未标明 / unclear", { enum: [...CHART_GENDERS] }),
    pillars: OBJ({ year: OBJ(GZ_SCHEMA("年柱")), month: OBJ(GZ_SCHEMA("月柱")), day: OBJ(GZ_SCHEMA("日柱")), hour: OBJ(GZ_SCHEMA("时柱")) }),
    dayun: ARR(OBJ({ ...GZ_SCHEMA("大运"), ageText: S("岁数或年份文字照抄，没有写空字符串") }), "大运，按起运先后"),
    liunian: ARR(OBJ({ ...GZ_SCHEMA("流年"), yearText: S("年份文字照抄，没有写空字符串") }), "流年"),
    birthText: S("出生年月日时文字逐字照录，没有写空字符串"),
    ageText: S("岁数文字逐字照录，没有写空字符串"),
    verbatimText: S("这张盘区域全部文字逐行照抄"),
    note: S("说明，没有写空字符串"),
  }), "画面上的每一张命盘"),
});

const stemField = z.string().refine((v) => v === "" || v === CHART_UNCLEAR || (v.length === 1 && HEAVENLY_STEMS.includes(v)), { message: "须为一个天干字、unclear 或空字符串" });
const branchField = z.string().refine((v) => v === "" || v === CHART_UNCLEAR || (v.length === 1 && EARTHLY_BRANCHES.includes(v)), { message: "须为一个地支字、unclear 或空字符串" });
const gzObject = z.object({ stem: stemField, branch: branchField }).passthrough();

export const courseLectureChartReadSchema = z.object({
  charts: z.array(z.object({
    position: z.string(),
    label: z.string(),
    gender: z.enum(CHART_GENDERS),
    pillars: z.object({ year: gzObject, month: gzObject, day: gzObject, hour: gzObject }).passthrough(),
    dayun: z.array(gzObject.extend({ ageText: z.string() }).passthrough()),
    liunian: z.array(gzObject.extend({ yearText: z.string() }).passthrough()),
    birthText: z.string(),
    ageText: z.string(),
    verbatimText: z.string(),
    note: z.string(),
  }).passthrough()),
}).passthrough();
export type CourseLectureChartRead = z.infer<typeof courseLectureChartReadSchema>;
export type CourseLectureChartReading = CourseLectureChartRead["charts"][number];

export type CourseLectureChartReadCounts = { charts: number; dayun: number; liunian: number };

export function countCourseLectureChartRead(value: unknown): CourseLectureChartReadCounts {
  const charts = (value as { charts?: unknown } | null)?.charts;
  if (!Array.isArray(charts)) return { charts: -1, dayun: -1, liunian: -1 };
  let dayun = 0;
  let liunian = 0;
  for (const c of charts as Array<{ dayun?: unknown; liunian?: unknown }>) {
    dayun += Array.isArray(c?.dayun) ? c.dayun.length : 0;
    liunian += Array.isArray(c?.liunian) ? c.liunian.length : 0;
  }
  return { charts: charts.length, dayun, liunian };
}

/** 细读回包校验：结构 + 条数对账（解码与校验后的命盘 / 大运 / 流年条数一致）；整份过或整份拒。 */
export function validateCourseLectureChartRead(decoded: unknown): { value: CourseLectureChartRead; counts: CourseLectureChartReadCounts } {
  const parsed = courseLectureChartReadSchema.safeParse(decoded);
  if (!parsed.success) throw new Error(`结构不合规：${parsed.error.issues.map((i) => `${i.path.join(".") || "(根)"}：${i.message}`).join("；")}`);
  const before = countCourseLectureChartRead(decoded);
  const counts = countCourseLectureChartRead(parsed.data);
  if (before.charts !== counts.charts || before.dayun !== counts.dayun || before.liunian !== counts.liunian) {
    throw new Error(`条数对账不一致：解码 ${JSON.stringify(before)}、校验后 ${JSON.stringify(counts)}`);
  }
  return { value: parsed.data, counts };
}

/* ────────────────── 干支校验（纯代码，不靠模型） ────────────────── */

const isKnown = (v: string | undefined): v is string => Boolean(v) && v !== CHART_UNCLEAR;

/** 60 甲子序号（甲子 = 0）；阴阳不配（如甲丑）或不是干支返回 -1。 */
export function ganzhiIndex(stem: string, branch: string): number {
  const s = HEAVENLY_STEMS.indexOf(stem);
  const b = EARTHLY_BRANCHES.indexOf(branch);
  if (s < 0 || b < 0 || stem.length !== 1 || branch.length !== 1 || s % 2 !== b % 2) return -1;
  return (((6 * s - 5 * b) % 60) + 60) % 60;
}

export function ganzhiFromIndex(index: number): string {
  const n = ((index % 60) + 60) % 60;
  return `${HEAVENLY_STEMS[n % 10]}${EARTHLY_BRANCHES[n % 12]}`;
}

/** 五虎遁：年干 + 月支 → 月干。 */
export function expectedMonthStem(yearStem: string, monthBranch: string): string | null {
  const y = HEAVENLY_STEMS.indexOf(yearStem);
  const m = EARTHLY_BRANCHES.indexOf(monthBranch);
  if (y < 0 || m < 0) return null;
  return HEAVENLY_STEMS[((y % 5) * 2 + 2 + ((m - 2 + 12) % 12)) % 10]!;
}

/** 五鼠遁：日干 + 时支 → 时干。 */
export function expectedHourStem(dayStem: string, hourBranch: string): string | null {
  const d = HEAVENLY_STEMS.indexOf(dayStem);
  const h = EARTHLY_BRANCHES.indexOf(hourBranch);
  if (d < 0 || h < 0) return null;
  return HEAVENLY_STEMS[((d % 5) * 2 + h) % 10]!;
}

/** 取文字里的公历四位年份（1800–2200）。 */
export function extractYears(text: string): number[] {
  const out: number[] = [];
  const re = /(?:^|[^0-9])((?:18|19|20|21)\d{2})(?![0-9])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) out.push(Number(m[1]));
  return out;
}

export type CourseLectureChartGz = { stem: string; branch: string };
export type CourseLectureChartConsensus = {
  gender: string;
  pillars: Record<ChartPillarKey, CourseLectureChartGz>;
  dayun: Array<CourseLectureChartGz & { ageText: string }>;
  liunian: Array<CourseLectureChartGz & { yearText: string }>;
  birthText: string;
};

export type CourseLectureChartCheck = { name: string; status: "pass" | "fail" | "skip"; detailZh: string };

/**
 * 对一张（共识）命盘做纯代码校验。字为空 / unclear 的项判 skip（不推算、不补全）。
 * 1. 四柱各为合法 60 甲子（干支阴阳相配）。
 * 2. 五虎遁：月干合年干。3. 五鼠遁：时干合日干。
 * 4. 大运：首步与月柱在 60 甲子上相邻，逐步同向 ±1；画面标了乾坤且年干已知时，方向须合「阳男阴女顺、阴男阳女逆」。
 * 5. 流年：标了公历年份的，干支须等于该年干支。6. 出生年：画面出生文字里的公历年份，年柱须为该年或上一年（立春前）干支。
 * 7. 讲解口头提到的干支关键词（任务清单附了才查）：两字干支须见于四柱 / 大运 / 流年，单字须见于四柱。
 */
export function checkCourseLectureChart(chart: CourseLectureChartConsensus, spokenGanzhi?: readonly string[]): CourseLectureChartCheck[] {
  const checks: CourseLectureChartCheck[] = [];
  const p = chart.pillars;
  const idx: Partial<Record<ChartPillarKey, number>> = {};
  for (const key of CHART_PILLAR_KEYS) {
    const gz = p[key];
    if (!isKnown(gz.stem) || !isKnown(gz.branch)) { checks.push({ name: `${PILLAR_ZH[key]}柱合法`, status: "skip", detailZh: "有字未定" }); continue; }
    const i = ganzhiIndex(gz.stem, gz.branch);
    if (i < 0) checks.push({ name: `${PILLAR_ZH[key]}柱合法`, status: "fail", detailZh: `${gz.stem}${gz.branch} 不是 60 甲子（干支阴阳不配）` });
    else { idx[key] = i; checks.push({ name: `${PILLAR_ZH[key]}柱合法`, status: "pass", detailZh: `${gz.stem}${gz.branch}` }); }
  }
  const month = expectedMonthStem(p.year.stem, p.month.branch);
  if (!isKnown(p.year.stem) || !isKnown(p.month.branch) || !isKnown(p.month.stem) || !month) checks.push({ name: "五虎遁（月干合年干）", status: "skip", detailZh: "年干 / 月柱有字未定" });
  else checks.push({ name: "五虎遁（月干合年干）", status: month === p.month.stem ? "pass" : "fail", detailZh: month === p.month.stem ? `${p.year.stem}年${p.month.branch}月 = ${month}` : `${p.year.stem}年${p.month.branch}月应为 ${month}${p.month.branch}，读到 ${p.month.stem}${p.month.branch}` });
  const hour = expectedHourStem(p.day.stem, p.hour.branch);
  if (!isKnown(p.day.stem) || !isKnown(p.hour.branch) || !isKnown(p.hour.stem) || !hour) checks.push({ name: "五鼠遁（时干合日干）", status: "skip", detailZh: "日干 / 时柱有字未定" });
  else checks.push({ name: "五鼠遁（时干合日干）", status: hour === p.hour.stem ? "pass" : "fail", detailZh: hour === p.hour.stem ? `${p.day.stem}日${p.hour.branch}时 = ${hour}` : `${p.day.stem}日${p.hour.branch}时应为 ${hour}${p.hour.branch}，读到 ${p.hour.stem}${p.hour.branch}` });

  // 大运
  if (!chart.dayun.length) checks.push({ name: "大运与月柱顺逆相接", status: "skip", detailZh: "画面无大运" });
  else {
    const steps = chart.dayun.map((d) => (isKnown(d.stem) && isKnown(d.branch) ? ganzhiIndex(d.stem, d.branch) : -2));
    const firstUnknown = steps.findIndex((s) => s === -2);
    const illegal = steps.map((s, i) => (s === -1 ? `第 ${i + 1} 步 ${chart.dayun[i]!.stem}${chart.dayun[i]!.branch}` : "")).filter(Boolean);
    if (illegal.length) checks.push({ name: "大运与月柱顺逆相接", status: "fail", detailZh: `大运不是 60 甲子：${illegal.join("、")}` });
    else if (idx.month === undefined || steps[0] === -2) checks.push({ name: "大运与月柱顺逆相接", status: "skip", detailZh: "月柱或首步大运有字未定" });
    else {
      const diff = (a: number, b: number) => (((b - a) % 60) + 60) % 60;
      const first = diff(idx.month, steps[0]!);
      const dir = first === 1 ? 1 : first === 59 ? -1 : 0;
      const known = firstUnknown < 0 ? steps : steps.slice(0, firstUnknown);
      let broken = -1;
      for (let i = 1; i < known.length; i += 1) if (diff(known[i - 1]!, known[i]!) !== (dir === 1 ? 1 : 59)) { broken = i; break; }
      if (dir === 0) {
        const reversed = known.length > 1 && [1, 59].includes(diff(idx.month, known[known.length - 1]!));
        checks.push({ name: "大运与月柱顺逆相接", status: "fail", detailZh: `首步 ${chart.dayun[0]!.stem}${chart.dayun[0]!.branch} 与月柱 ${p.month.stem}${p.month.branch} 不相邻${reversed ? "（末步与月柱相邻，画面顺序可能倒置）" : ""}` });
      } else if (broken > 0) checks.push({ name: "大运与月柱顺逆相接", status: "fail", detailZh: `第 ${broken} → ${broken + 1} 步不是同向相接` });
      else {
        const yearStem = HEAVENLY_STEMS.indexOf(p.year.stem);
        let detail = `${dir === 1 ? "顺排" : "逆排"}，已核 ${known.length} 步${firstUnknown >= 0 ? `（第 ${firstUnknown + 1} 步起有字未定）` : ""}`;
        let status: "pass" | "fail" = "pass";
        if (yearStem >= 0 && (chart.gender === "乾造" || chart.gender === "坤造")) {
          const yang = yearStem % 2 === 0;
          const expected = (yang && chart.gender === "乾造") || (!yang && chart.gender === "坤造") ? 1 : -1;
          if (expected !== dir) { status = "fail"; detail += `；${yang ? "阳" : "阴"}年${chart.gender}应${expected === 1 ? "顺" : "逆"}排`; }
          else detail += `；合${yang ? "阳" : "阴"}年${chart.gender}`;
        } else detail += "；乾坤或年干未定，未核方向";
        checks.push({ name: "大运与月柱顺逆相接", status, detailZh: detail });
      }
    }
  }
  // 流年
  const ln = chart.liunian.filter((l) => extractYears(l.yearText).length);
  if (!ln.length) checks.push({ name: "流年与公历年份", status: "skip", detailZh: "画面流年未标公历年份" });
  else {
    const bad: string[] = [];
    let checked = 0;
    for (const l of ln) {
      if (!isKnown(l.stem) || !isKnown(l.branch)) continue;
      checked += 1;
      const year = extractYears(l.yearText)[0]!;
      const want = ganzhiFromIndex(year - 4);
      if (`${l.stem}${l.branch}` !== want) bad.push(`${l.yearText} 应为 ${want}，读到 ${l.stem}${l.branch}`);
    }
    checks.push(checked === 0 ? { name: "流年与公历年份", status: "skip", detailZh: "标了年份的流年有字未定" }
      : { name: "流年与公历年份", status: bad.length ? "fail" : "pass", detailZh: bad.length ? bad.join("；") : `已核 ${checked} 条` });
  }
  // 出生年
  const births = extractYears(chart.birthText);
  if (!births.length || idx.year === undefined) checks.push({ name: "年柱与出生年份", status: "skip", detailZh: !births.length ? "画面无出生公历年份" : "年柱有字未定" });
  else {
    const y = births[0]!;
    const ok = [ganzhiFromIndex(y - 4), ganzhiFromIndex(y - 5)];
    const got = `${p.year.stem}${p.year.branch}`;
    checks.push({ name: "年柱与出生年份", status: ok.includes(got) ? "pass" : "fail", detailZh: ok.includes(got) ? `${y} 年（立春前为上一年）相容` : `${y} 年应为 ${ok[0]}（立春前 ${ok[1]}），读到 ${got}` });
  }
  // 讲解关键词
  if (spokenGanzhi?.length) {
    const pillarsText = CHART_PILLAR_KEYS.map((k) => `${p[k].stem}${p[k].branch}`);
    const all = new Set<string>(pillarsText.concat(chart.dayun.map((d) => `${d.stem}${d.branch}`), chart.liunian.map((l) => `${l.stem}${l.branch}`)));
    const chars = pillarsText.join("");
    const missing = spokenGanzhi.filter((k) => (k.length === 2 ? !all.has(k) : !chars.includes(k)));
    checks.push({ name: "与讲解提到的干支相容", status: missing.length ? "fail" : "pass", detailZh: missing.length ? `讲解提到而盘上没有：${missing.join("、")}` : `${spokenGanzhi.length} 个关键词都在盘上` });
  }
  return checks;
}

/* ────────────────── 多帧聚类与逐字表决 ────────────────── */

export type CourseLectureChartObservation = {
  stem: string;
  atSec: number;
  frameIndex: number;
  /** 本帧所在稳定画面组（同组帧画面几乎相同，读数相关性高）。 */
  groupKey: string;
  chartIndex: number;
  chart: CourseLectureChartReading;
};

const POSITION_KEYS: Array<{ key: string; pillar: ChartPillarKey; part: "stem" | "branch" }> = [];
for (const pillar of CHART_PILLAR_KEYS) for (const part of ["stem", "branch"] as const) POSITION_KEYS.push({ key: `${pillar}.${part}`, pillar, part });

export type CourseLectureChartVote = {
  /** 每个读数：次数与证据帧（分片@秒）。unclear 与空字符串（画面没有）单列。 */
  distribution: Record<string, { count: number; frames: string[] }>;
  total: number;
  known: number;
  top: string;
  topCount: number;
  /** top 占全部读数的比例（含 unclear）。 */
  rate: number;
  /** agreed = ≥2 个已识别读数且全部一致；majority = top 过已识别读数半数且 ≥2；single = 只有 1 个已识别读数（无从对照）；contested = 有分歧；unclear = 没有已识别读数。 */
  status: "agreed" | "majority" | "single" | "contested" | "unclear";
};

const frameTag = (o: CourseLectureChartObservation) => `${o.stem}@${o.atSec}s`;

export function voteCourseLectureChartValues(values: ReadonlyArray<{ value: string; frame: string }>, minFrames = COURSE_LECTURE_CHARTS_MIN_AGREEING_FRAMES): CourseLectureChartVote {
  const distribution: Record<string, { count: number; frames: string[] }> = {};
  for (const v of values) {
    const key = v.value;
    const slot = (distribution[key] ??= { count: 0, frames: [] });
    slot.count += 1;
    slot.frames.push(v.frame);
  }
  const knownEntries = Object.keys(distribution).filter((k) => isKnown(k)).map((k) => [k, distribution[k]!.count] as const).sort((a, b) => b[1] - a[1]);
  const known = knownEntries.reduce((n, e) => n + e[1], 0);
  const total = values.length;
  const top = knownEntries[0]?.[0] ?? (distribution[CHART_UNCLEAR] ? CHART_UNCLEAR : "");
  const topCount = knownEntries[0]?.[1] ?? 0;
  let status: CourseLectureChartVote["status"] = "unclear";
  if (known > 0) {
    if (knownEntries.length === 1 && topCount >= minFrames) status = "agreed";
    else if (knownEntries.length === 1) status = "single";
    else if (topCount * 2 > known && topCount >= minFrames) status = "majority";
    else status = "contested";
  }
  return { distribution, total, known, top, topCount, rate: total ? Math.round((topCount / total) * 1000) / 1000 : 0, status };
}

function chartPosition(c: CourseLectureChartReading, key: { pillar: ChartPillarKey; part: "stem" | "branch" }): string {
  return c.pillars[key.pillar][key.part];
}

/** 两张读数在四柱 8 字上的一致 / 不一致位数（任一方未识别的位置不计）。 */
function compareReadings(a: ReadonlyArray<string>, b: ReadonlyArray<string>): { matches: number; mismatches: number } {
  let matches = 0;
  let mismatches = 0;
  for (let i = 0; i < a.length; i += 1) {
    if (!isKnown(a[i]) || !isKnown(b[i])) continue;
    if (a[i] === b[i]) matches += 1; else mismatches += 1;
  }
  return { matches, mismatches };
}

export type CourseLectureChartClusterVotes = {
  /** 本簇读数条数 / 来自几帧 / 几个稳定画面组。 */
  readings: number;
  frames: number;
  groups: number;
  gender: CourseLectureChartVote;
  positions: Record<string, CourseLectureChartVote>;
  dayun: Array<{ index: number; stem: CourseLectureChartVote; branch: CourseLectureChartVote; ageText: CourseLectureChartVote }>;
  liunian: Array<{ index: number; stem: CourseLectureChartVote; branch: CourseLectureChartVote; yearText: CourseLectureChartVote }>;
  birthText: CourseLectureChartVote;
  ageText: CourseLectureChartVote;
  label: CourseLectureChartVote;
  consensus: CourseLectureChartConsensus;
  checks: CourseLectureChartCheck[];
};

/** 文字项（出生、岁数、标题）去空白后表决；空字符串（画面没写）也计入分布，但不算已识别。 */
const textValue = (v: string) => v.replace(/\s+/g, "");

function voteCluster(members: ReadonlyArray<CourseLectureChartObservation>, spokenGanzhi?: readonly string[]): CourseLectureChartClusterVotes {
  const positions: Record<string, CourseLectureChartVote> = {};
  for (const key of POSITION_KEYS) positions[key.key] = voteCourseLectureChartValues(members.map((m) => ({ value: chartPosition(m.chart, key), frame: frameTag(m) })));
  const gender = voteCourseLectureChartValues(members.map((m) => ({ value: m.chart.gender === "未标明" ? "" : m.chart.gender, frame: frameTag(m) })));
  const maxDayun = members.reduce((n, m) => Math.max(n, m.chart.dayun.length), 0);
  const dayun = Array.from({ length: maxDayun }, (_, index) => {
    const rows = members.filter((m) => m.chart.dayun.length > index);
    return {
      index,
      stem: voteCourseLectureChartValues(rows.map((m) => ({ value: m.chart.dayun[index]!.stem, frame: frameTag(m) }))),
      branch: voteCourseLectureChartValues(rows.map((m) => ({ value: m.chart.dayun[index]!.branch, frame: frameTag(m) }))),
      ageText: voteCourseLectureChartValues(rows.map((m) => ({ value: textValue(m.chart.dayun[index]!.ageText), frame: frameTag(m) }))),
    };
  });
  const maxLiunian = members.reduce((n, m) => Math.max(n, m.chart.liunian.length), 0);
  const liunian = Array.from({ length: maxLiunian }, (_, index) => {
    const rows = members.filter((m) => m.chart.liunian.length > index);
    return {
      index,
      stem: voteCourseLectureChartValues(rows.map((m) => ({ value: m.chart.liunian[index]!.stem, frame: frameTag(m) }))),
      branch: voteCourseLectureChartValues(rows.map((m) => ({ value: m.chart.liunian[index]!.branch, frame: frameTag(m) }))),
      yearText: voteCourseLectureChartValues(rows.map((m) => ({ value: textValue(m.chart.liunian[index]!.yearText), frame: frameTag(m) }))),
    };
  });
  const birthText = voteCourseLectureChartValues(members.map((m) => ({ value: textValue(m.chart.birthText), frame: frameTag(m) })));
  const ageText = voteCourseLectureChartValues(members.map((m) => ({ value: textValue(m.chart.ageText), frame: frameTag(m) })));
  const label = voteCourseLectureChartValues(members.map((m) => ({ value: textValue(m.chart.label), frame: frameTag(m) })));
  /** 共识只取 agreed / majority 的字；其余记 unclear（不推算）。 */
  const settled = (v: CourseLectureChartVote) => (v.status === "agreed" || v.status === "majority" ? v.top : CHART_UNCLEAR);
  const pillars = {} as Record<ChartPillarKey, CourseLectureChartGz>;
  for (const pillar of CHART_PILLAR_KEYS) pillars[pillar] = { stem: settled(positions[`${pillar}.stem`]!), branch: settled(positions[`${pillar}.branch`]!) };
  const consensus: CourseLectureChartConsensus = {
    gender: gender.status === "agreed" || gender.status === "majority" ? gender.top : "未标明",
    pillars,
    dayun: dayun.map((d) => ({ stem: settled(d.stem), branch: settled(d.branch), ageText: d.ageText.status === "agreed" || d.ageText.status === "majority" ? d.ageText.top : "" })),
    liunian: liunian.map((l) => ({ stem: settled(l.stem), branch: settled(l.branch), yearText: l.yearText.status === "agreed" || l.yearText.status === "majority" ? l.yearText.top : "" })),
    birthText: birthText.status === "agreed" || birthText.status === "majority" ? birthText.top : "",
  };
  return {
    readings: members.length,
    frames: new Set(members.map((m) => `${m.stem}#${m.frameIndex}`)).size,
    groups: new Set(members.map((m) => m.groupKey)).size,
    gender, positions, dayun, liunian, birthText, ageText, label, consensus,
    checks: checkCourseLectureChart(consensus, spokenGanzhi),
  };
}

export type CourseLectureChartVerdict = "verified" | "partial" | "unresolved";

export type CourseLectureChartCaseResult = {
  caseId: string;
  verdict: CourseLectureChartVerdict;
  /** 预筛判定时间窗内（已读成的各项）全部画面都没有命盘、因而没发细读：不是「读成」，结论为 unresolved。 */
  noChartInWindow: boolean;
  reasonsZh: string[];
  /** 本命例全部读数条数 = 主盘 + 其他盘 + 无法归簇（四柱一个字都没认出）。 */
  counts: { readings: number; primary: number; others: number; unassigned: number; framesRead: number };
  primary: CourseLectureChartClusterVotes | null;
  others: CourseLectureChartClusterVotes[];
  unassigned: Array<{ frame: string; chartIndex: number }>;
};

/**
 * 一个命例的全部读数 → 聚类（同一张盘）→ 主盘逐字表决 → 校验 → 结论。
 * 聚类：按时间顺序，读数与各簇当前共识比较四柱 8 字，一致位数 ≥ 4 且多于不一致位数即并入（取一致最多的簇），否则开新簇。
 * 主盘 = 读数来自最多帧的簇（并列取最早出现）。其余簇（同屏另一张盘、切换到的别的盘）单列，不参与结论。
 * 结论：verified = 主盘来自 ≥ 2 帧、四柱 8 字全部 agreed、乾坤画面有写时也 agreed、全部校验无 fail；
 *       partial = 至少一个字 agreed / majority 但不满足 verified；unresolved = 没有任何字确定（含没有读数、只有单帧读数）。
 */
export function decideCourseLectureChartCase(caseId: string, observations: ReadonlyArray<CourseLectureChartObservation>, options: { spokenGanzhi?: readonly string[]; framesRead: number; noChartInWindow?: boolean }): CourseLectureChartCaseResult {
  const sorted = observations.slice().sort((a, b) => a.stem.localeCompare(b.stem) || a.atSec - b.atSec || a.chartIndex - b.chartIndex);
  const clusters: Array<{ members: CourseLectureChartObservation[]; firstOrder: number }> = [];
  const unassigned: Array<{ frame: string; chartIndex: number }> = [];
  const vectorOf = (c: CourseLectureChartReading) => POSITION_KEYS.map((k) => chartPosition(c, k));
  const consensusVector = (members: ReadonlyArray<CourseLectureChartObservation>) => POSITION_KEYS.map((k) => {
    const v = voteCourseLectureChartValues(members.map((m) => ({ value: chartPosition(m.chart, k), frame: "" })), 1);
    return v.known ? v.top : CHART_UNCLEAR;
  });
  sorted.forEach((obs, order) => {
    const vector = vectorOf(obs.chart);
    if (!vector.some(isKnown)) { unassigned.push({ frame: frameTag(obs), chartIndex: obs.chartIndex }); return; }
    let best = -1;
    let bestMatches = -1;
    clusters.forEach((cluster, i) => {
      const { matches, mismatches } = compareReadings(vector, consensusVector(cluster.members));
      if (matches >= COURSE_LECTURE_CHARTS_SAME_CHART_MIN_MATCHES && matches > mismatches && matches > bestMatches) { best = i; bestMatches = matches; }
    });
    if (best >= 0) clusters[best]!.members.push(obs);
    else clusters.push({ members: [obs], firstOrder: order });
  });
  const frameCount = (members: ReadonlyArray<CourseLectureChartObservation>) => new Set(members.map((m) => `${m.stem}#${m.frameIndex}`)).size;
  const ranked = clusters.slice().sort((a, b) => frameCount(b.members) - frameCount(a.members) || a.firstOrder - b.firstOrder);
  const primary = ranked[0] ? voteCluster(ranked[0].members, options.spokenGanzhi) : null;
  const others = ranked.slice(1).map((c) => voteCluster(c.members));
  const counts = {
    readings: observations.length,
    primary: primary?.readings ?? 0,
    others: others.reduce((n, o) => n + o.readings, 0),
    unassigned: unassigned.length,
    framesRead: options.framesRead,
  };
  if (counts.primary + counts.others + counts.unassigned !== counts.readings) {
    throw new Error(`命例 ${caseId} 读数对账不一致：共 ${counts.readings} 条，主盘 ${counts.primary} + 其他 ${counts.others} + 未归簇 ${counts.unassigned}`);
  }
  const reasonsZh: string[] = [];
  let verdict: CourseLectureChartVerdict = "unresolved";
  const noChartInWindow = Boolean(options.noChartInWindow) && observations.length === 0;
  if (!primary) {
    reasonsZh.push(observations.length ? "读数里四柱一个字都没认出"
      : noChartInWindow ? "时间窗内未见命盘：预筛判定全部画面都没有四柱命盘，未发细读（不是读成；请核对时间窗是否对准）" : "细读帧里没有读到命盘");
  }
  else {
    const pillarVotes = POSITION_KEYS.map((k) => ({ key: k, vote: primary.positions[k.key]! }));
    const settled = pillarVotes.filter((p) => p.vote.status === "agreed" || p.vote.status === "majority");
    const notAgreed = pillarVotes.filter((p) => p.vote.status !== "agreed");
    const failed = primary.checks.filter((c) => c.status === "fail");
    const genderOk = primary.gender.known === 0 || primary.gender.status === "agreed";
    if (primary.frames < COURSE_LECTURE_CHARTS_MIN_AGREEING_FRAMES) reasonsZh.push(`主盘只读到 ${primary.frames} 帧（多帧一致至少要 ${COURSE_LECTURE_CHARTS_MIN_AGREEING_FRAMES} 帧）`);
    if (notAgreed.length) reasonsZh.push(`未达多帧一致的字：${notAgreed.map((p) => `${PILLAR_ZH[p.key.pillar]}${p.key.part === "stem" ? "干" : "支"}（${p.vote.status}）`).join("、")}`);
    if (!genderOk) reasonsZh.push(`乾坤读数不一致（${primary.gender.status}）`);
    for (const c of failed) reasonsZh.push(`校验不过：${c.name}：${c.detailZh}`);
    if (primary.frames >= COURSE_LECTURE_CHARTS_MIN_AGREEING_FRAMES && !notAgreed.length && genderOk && !failed.length) verdict = "verified";
    else if (settled.length) verdict = "partial";
    else reasonsZh.push("四柱没有一个字达到多数");
    if (others.length) reasonsZh.push(`另有 ${others.length} 张不同的盘（同屏或切换），单列不参与结论`);
  }
  if (unassigned.length) reasonsZh.push(`${unassigned.length} 条读数四柱全部未识别，未归簇`);
  return { caseId, verdict, noChartInWindow, reasonsZh, counts, primary, others, unassigned };
}
