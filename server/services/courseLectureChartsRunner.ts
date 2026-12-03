/**
 * 课程讲座「命盘细读」（课程直读探针 config.mode = "charts"）的编排与调用层。
 *
 * 站长 2026-12-03：读片矛盾的命盘不作内容；遇到这种情况就抽帧对照时间轴细读（同意花这笔模型费用）。
 * 输入是任务清单（分片名 + 分片内起止秒 + 命例 id，只经 config 传入），每项：
 *   1. ffmpeg 在时间窗内按 fps（缺省 1）抽原分辨率帧（缺省 PNG 无损）并同时出 160×90 灰度缩略图；
 *   2. 本机帧差分组去重（屏蔽摄像头小窗等动态区域）→ 每组居中一帧交模型预筛（有无命盘、是否换了盘，思考 LOW）；
 *   3. 每段同盘画面均匀取 samplesPerRun 帧，逐帧单独细读（逐字照录、看不清写 unclear，思考 HIGH）；
 *   4. 命例汇总：聚类同一张盘 → 逐字多数表决 → 代码校验（60 甲子 / 五虎遁 / 五鼠遁 / 大运顺逆 / 流年 / 出生年 / 讲解关键词）→ verified / partial / unresolved。
 *
 * 复用课程直读调用层（courseLectureReadRunner）：通道顺序、流式与心跳、退避重试、写坏修复一次、SAFETY 判定与升级模型、
 * 证据先于解析（request → raw → decoded → rejected 只增）、签名地址脱敏、临时媒体前缀与清理。只走 routes（缺省只 Vertex）。
 * 证据：course-lecture-read/<course>/chart-reread/<caseId>/<stem>-<起>-<止>/g<gen>/<model>-fps<N>-<format>-c1/{attempts/<id>/*.json, item.json}；
 *       命例结论 course-lecture-read/<course>/runs/<runId>/charts/<caseId>.json，汇总 runs/<runId>/charts-summary.json（均只增）。
 */
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { estimateGeminiCarbonTokens } from "./geminiCarbonTiming";
import { addGeminiUsage, EMPTY_GEMINI_USAGE, type GeminiCarbonUsage } from "../../shared/geminiCarbon";
import {
  COURSE_LECTURE_FRAMES_TEMP_ROOT,
  COURSE_LECTURE_FRAMES_TOKENS_PER_IMAGE,
  courseLectureFramesTempPrefix,
  courseLectureReadConfigSchema,
  courseLectureRunPrefix,
  courseLectureSourcePrefix,
  normalizeCourseLectureStem,
  planCourseLectureFrameBatches,
  planCourseLectureSegments,
  runCourseLectureWithConcurrency,
  summarizeCourseLectureProgress,
  type CourseLectureProgressRow,
  type CourseLectureSegment,
} from "../../shared/courseLectureRead";
import {
  COURSE_LECTURE_CHART_READ_RESPONSE_SCHEMA,
  COURSE_LECTURE_CHART_SCREEN_RESPONSE_SCHEMA,
  COURSE_LECTURE_CHARTS_PROMPT_VERSION,
  COURSE_LECTURE_CHARTS_THUMB_HEIGHT,
  COURSE_LECTURE_CHARTS_THUMB_WIDTH,
  buildCourseLectureChartReadPrompt,
  buildCourseLectureChartScreenPrompt,
  courseLectureChartFrameId,
  courseLectureChartFrameSec,
  courseLectureChartItemKeyPrefix,
  courseLectureChartItemObjectName,
  decideCourseLectureChartCase,
  groupCourseLectureChartFrames,
  pickCourseLectureChartDetailFrames,
  planCourseLectureChartRuns,
  planCourseLectureChartWindow,
  splitCourseLectureThumbs,
  validateCourseLectureChartRead,
  validateCourseLectureChartScreen,
  type CourseLectureChartCaseResult,
  type CourseLectureChartObservation,
  type CourseLectureChartRead,
  type CourseLectureChartReadCounts,
  type CourseLectureChartRun,
  type CourseLectureChartScreenResult,
  type CourseLectureChartTask,
  type CourseLectureChartVerdict,
  type CourseLectureChartsConfig,
} from "../../shared/courseLectureCharts";
import {
  CourseLectureSegmentFailed,
  generationConfig,
  redactCourseLectureUrls,
  resolveCourseLectureSettings,
  runWithSafetyEscalation,
  sha256Hex,
  type CourseLectureEvidenceRef,
  type CourseLectureReadSettings,
  type CourseLectureRunnerDeps,
  type CourseLectureSegmentTask,
  type ShotContext,
  type ShotSpec,
} from "./courseLectureReadRunner";

/* ────────────────── 依赖 ────────────────── */

/** 命盘细读的媒体依赖（真实实现在探针入口：ffprobe / ffmpeg 读分片签名 https；帧传 GCS 临时前缀）。只处理临时媒体。 */
export type CourseLectureChartsMediaDeps = {
  probeDurationSec(gsUri: string, signal?: AbortSignal): Promise<number>;
  /**
   * 时间窗内按 fps 抽帧（原分辨率）并同时出灰度缩略图流（rawvideo，每帧 thumbWidth × thumbHeight 字节）。帧按时间顺序。
   * 原图留在本机临时目录、按需读取（整窗原图不一次进内存）；dispose 删本机临时目录（只含 ffmpeg 产出的临时媒体）。
   */
  extractWindowFrames(input: {
    gsUri: string; startSec: number; windowSec: number; fps: number; format: "png" | "jpeg"; thumbWidth: number; thumbHeight: number; signal?: AbortSignal;
  }): Promise<CourseLectureChartFrames>;
  uploadTemp(objectName: string, buffer: Buffer, contentType: string, signal?: AbortSignal): Promise<void>;
  deleteTemp(objectNames: readonly string[]): Promise<void>;
};

export type CourseLectureChartFrames = {
  frames: Array<{ bytes: number; sha256: string; read(): Promise<Buffer> }>;
  thumbs: Buffer;
  dispose(): Promise<void>;
};

export type CourseLectureChartsRunnerDeps = Omit<CourseLectureRunnerDeps, "framesMedia"> & { chartsMedia?: CourseLectureChartsMediaDeps };

/** 远程输入稳健参数（同抽帧读法，探针入口传入）。 */
export function buildCourseLectureChartFfmpegArgs(input: {
  inputUrl: string; startSec: number; windowSec: number; fps: number; format: "png" | "jpeg"; outDir: string;
  thumbWidth: number; thumbHeight: number; remoteInputArgs?: readonly string[];
}): string[] {
  const ext = input.format === "png" ? "png" : "jpg";
  // 输入侧 -ss / -t 只解码时间窗；setpts 归零后 fps 滤镜 round=up：第 k 张 = 窗口起点 + k / fps（同抽帧读法实测口径）。
  // split 一次解码出两路：原分辨率帧（不缩放；png 无损，jpeg 用 q:v 2）+ 去重用灰度缩略图（area 缩放）。
  return [
    "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-threads", "1",
    ...(input.remoteInputArgs ?? []),
    "-ss", String(input.startSec), "-t", String(input.windowSec), "-i", input.inputUrl,
    "-filter_complex",
    `[0:v:0]setpts=PTS-STARTPTS,fps=${Number(input.fps.toFixed(6))}:round=up,split=2[full][small];[small]scale=${input.thumbWidth}:${input.thumbHeight}:flags=area,format=gray[thumb]`,
    "-map", "[full]", ...(input.format === "png" ? ["-c:v", "png"] : ["-q:v", "2"]), join(input.outDir, `f%05d.${ext}`),
    "-map", "[thumb]", "-f", "rawvideo", join(input.outDir, "thumbs.gray"),
  ];
}

/* ────────────────── 记录类型 ────────────────── */

export type CourseLectureChartItemPlan = {
  task: CourseLectureChartTask;
  segment: CourseLectureSegment;
  gsUri: string;
  keyPrefix: string;
  source: CourseLectureSegmentTask["source"];
};

type StepEvidence = {
  model: string; escalated: boolean; route: string; usage: GeminiCarbonUsage; modalityTokens: Record<string, number>; finishReason?: string; rawEvidence: CourseLectureEvidenceRef;
};

export type CourseLectureChartItemRecord = {
  schema: "course-lecture-read/chart-item@c1";
  course: string;
  caseId: string;
  stem: string;
  lessonLabel: string;
  requested: { startSec: number; endSec: number };
  window: ReturnType<typeof planCourseLectureChartWindow>;
  durationSec: number;
  source: { gsUri: string } & CourseLectureSegmentTask["source"];
  model: string;
  modelSource: string;
  promptVersion: string;
  frameFormat: "png" | "jpeg";
  thinkingLevel: string;
  screenThinkingLevel: string;
  attemptId: string;
  mediaManifest: CourseLectureEvidenceRef;
  dedup: { pixelDelta: number; changeFraction: number; dynamicPixels: number; maskDisabled: boolean; pixels: number };
  groups: Array<{ id: number; firstSec: number; lastSec: number; frameCount: number; representativeSec: number; screened: boolean; hasChart: boolean | null; chartCount: number | null; sameChartsAsPrevious: boolean | null }>;
  screening: Array<StepEvidence & { batch: number; total: number; frameCount: number; status: "read" | "safety"; safetyZh: string[] }>;
  runs: Array<{ id: number; groupIds: number[]; firstSec: number; lastSec: number; frameCount: number }>;
  reads: Array<{
    frameIndex: number; atSec: number; groupId: number; runId: number; status: "read" | "safety";
    safetyZh: string[]; step?: StepEvidence; counts?: CourseLectureChartReadCounts; value?: CourseLectureChartRead;
  }>;
  counts: {
    framesExtracted: number; thumbs: number; groups: number; screenedGroups: number; unscreenedGroups: number; chartGroups: number; runs: number;
    detailPlanned: number; detailRead: number; detailSafety: number; chartsRead: number;
  };
  usage: GeminiCarbonUsage;
  failuresZh: string[];
  elapsedMs: number;
};

/* ────────────────── 设置 ────────────────── */

export function resolveCourseLectureChartsSettings(config: CourseLectureChartsConfig, env: Record<string, string | undefined>, warn?: (m: string) => void): CourseLectureReadSettings {
  // 通道、模型、温度、重试、心跳、升级模型、单批上限都走课程直读同一套解析（同一份校验）。
  const readConfig = courseLectureReadConfigSchema.parse({
    course: config.course, mode: "run", model: config.model, modelDomain: config.modelDomain, routes: config.routes,
    thinkingLevel: config.thinkingLevel, temperature: config.temperature, maxSegmentSec: config.maxSegmentSec,
    backoffMs: config.backoffMs, heartbeatMs: config.heartbeatMs, safetyEscalationModel: config.safetyEscalationModel,
    concurrency: config.concurrency,
    framesFallbackMaxFramesPerRequest: config.screenMaxFramesPerRequest,
    framesFallbackMaxBytesPerRequest: config.screenMaxBytesPerRequest,
    framesFallbackMaxInputTokens: config.screenMaxInputTokens,
  });
  const settings = resolveCourseLectureSettings(readConfig, env, warn);
  return { ...settings, frames: { ...settings.frames, fps: config.fps } };
}

/* ────────────────── 单项 ────────────────── */

const pad = (n: number, width: number) => String(n).padStart(width, "0");

/**
 * 读一项（命例 × 分片 × 时间窗）。
 * 证据顺序：charts-media（帧清单，含每帧 SHA-256 与所属组）→ 预筛每批 request / raw / decoded → charts-plan（预筛结论、同盘画面段、细读帧）
 * → 每帧细读 request / raw / decoded → item.json（续跑完成标记）。任何一步的非 SAFETY 失败：留证据、不写 item.json、整项记失败（续跑会重做）。
 * SAFETY：同课程直读口径换升级模型再试一次；仍被拦的预筛批 / 细读帧记入 item（不绕审核、不再重试），不算失败。
 */
export async function readCourseLectureChartItem(
  plan: CourseLectureChartItemPlan,
  config: CourseLectureChartsConfig,
  settings: CourseLectureReadSettings,
  deps: Pick<CourseLectureChartsRunnerDeps, "saveEvidence" | "call" | "log" | "bucket" | "chartsMedia">,
  signal?: AbortSignal,
): Promise<{ record: CourseLectureChartItemRecord; itemRef: CourseLectureEvidenceRef }> {
  const media = deps.chartsMedia;
  if (!media) throw new CourseLectureSegmentFailed("本环境未接入命盘细读的抽帧依赖", [], { ...EMPTY_GEMINI_USAGE }, true);
  const call = deps.call;
  const started = call.now();
  const attemptId = `${new Date(call.now()).toISOString().replace(/[-:]/g, "").replace(/\..*$/, "")}-${randomUUID().slice(0, 8)}`;
  const attemptPrefix = `${plan.keyPrefix}/attempts/${attemptId}`;
  let seq = 0;
  const save = async (name: string, value: unknown) => {
    seq += 1;
    const ref = await deps.saveEvidence(`${attemptPrefix}/${pad(seq, 3)}-${name}.json`, value);
    deps.log(`[evidence] gs://${deps.bucket}/${ref.objectName} bytes=${ref.bytes} sha256=${ref.sha256}`);
    return ref;
  };
  const task: CourseLectureSegmentTask = { segment: plan.segment, fps: config.fps, gsUri: plan.gsUri, keyPrefix: plan.keyPrefix, source: plan.source };
  const ctx: ShotContext = { task, settings, deps, signal, attemptId, save, failures: [], usage: { value: { ...EMPTY_GEMINI_USAGE } } };
  const label = `${plan.task.caseId} ${plan.segment.stem}@${plan.task.startSec}-${plan.task.endSec}`;
  const errText = (error: unknown) => redactCourseLectureUrls(String((error as Error)?.message || error)).slice(0, 300);
  const failWith = async (evidenceName: string, reasonZh: string, extra: Record<string, unknown> = {}): Promise<never> => {
    if (signal?.aborted) throw new CourseLectureSegmentFailed("已中止", [...ctx.failures, "已中止"], ctx.usage.value, true);
    const safe = redactCourseLectureUrls(reasonZh);
    await save(evidenceName, { reasonZh: safe, ...extra });
    ctx.failures.push(safe);
    throw new CourseLectureSegmentFailed(safe, ctx.failures, ctx.usage.value);
  };
  const segmentInfo = { course: plan.segment.course, lessonLabel: plan.segment.lessonLabel, segment: plan.segment.segment };
  const gs = (objectName: string) => `gs://${deps.bucket}/${objectName}`;
  const ext = config.frameFormat === "png" ? "png" : "jpg";
  const mime = config.frameFormat === "png" ? "image/png" : "image/jpeg";
  const uploaded: string[] = [];
  const objectByFrame = new Map<number, string>();
  let tempPrefix = "";
  let disposeFrames: (() => Promise<void>) | undefined;
  try {
    // ── 媒体：时长 → 时间窗 → 抽帧 + 缩略图 ──
    let durationSec = 0;
    try { durationSec = await media.probeDurationSec(plan.gsUri, signal); }
    catch (error) { await failWith("charts-media-failed", `取分片时长失败：${errText(error)}`); }
    let window!: ReturnType<typeof planCourseLectureChartWindow>;
    try { window = planCourseLectureChartWindow({ startSec: plan.task.startSec, endSec: plan.task.endSec, durationSec, fps: config.fps, maxFrames: config.maxFramesPerItem }); }
    catch (error) { await failWith("charts-media-failed", `时间窗无效：${errText(error)}`, { durationSec }); }
    let frames: CourseLectureChartFrames["frames"] = [];
    let thumbs: Uint8Array[] = [];
    try {
      const out = await media.extractWindowFrames({
        gsUri: plan.gsUri, startSec: window.startSec, windowSec: window.endSec - window.startSec, fps: window.fps, format: config.frameFormat,
        thumbWidth: COURSE_LECTURE_CHARTS_THUMB_WIDTH, thumbHeight: COURSE_LECTURE_CHARTS_THUMB_HEIGHT, signal,
      });
      disposeFrames = out.dispose;
      frames = out.frames;
      thumbs = splitCourseLectureThumbs(new Uint8Array(out.thumbs.buffer, out.thumbs.byteOffset, out.thumbs.byteLength), COURSE_LECTURE_CHARTS_THUMB_WIDTH, COURSE_LECTURE_CHARTS_THUMB_HEIGHT);
    } catch (error) { await failWith("charts-media-failed", `抽帧失败：${errText(error)}`, { durationSec, window }); }
    if (!frames.length) await failWith("charts-media-failed", "时间窗内没有抽到任何帧", { durationSec, window });
    if (frames.length !== thumbs.length) await failWith("charts-count-mismatch", `条数对账不一致：原图 ${frames.length} 帧、缩略图 ${thumbs.length} 帧`, { durationSec, window });
    if (frames.length > config.maxFramesPerItem) await failWith("charts-count-mismatch", `抽到 ${frames.length} 帧，超过上限 ${config.maxFramesPerItem}`, { durationSec, window });
    const atSec = (i: number) => courseLectureChartFrameSec(window.startSec, i, window.fps);
    const dedup = groupCourseLectureChartFrames(thumbs, { pixelDelta: config.dedupPixelDelta, changeFraction: config.dedupChangeFraction });
    const groupOf = new Map<number, number>();
    for (const g of dedup.groups) for (const i of g.frameIndices) groupOf.set(i, g.id);
    tempPrefix = `${courseLectureFramesTempPrefix({ course: plan.segment.course, stem: plan.segment.stem, generation: plan.source.generation, attemptId })}/charts`;
    const manifest = await save("charts-media", {
      caseId: plan.task.caseId, requested: { startSec: plan.task.startSec, endSec: plan.task.endSec }, window, durationSec, frameFormat: config.frameFormat,
      tempPrefix, tempMediaCleanup: "读完即清（临时媒体；本清单与全部 JSON 证据永久保留）",
      dedup: { pixelDelta: config.dedupPixelDelta, changeFraction: config.dedupChangeFraction, dynamicPixels: dedup.dynamicPixels, maskDisabled: dedup.maskDisabled, pixels: dedup.pixels, thumb: `${COURSE_LECTURE_CHARTS_THUMB_WIDTH}x${COURSE_LECTURE_CHARTS_THUMB_HEIGHT}` },
      frames: frames.map((frame, i) => ({ index: i, atSec: atSec(i), bytes: frame.bytes, sha256: frame.sha256, groupId: groupOf.get(i) })),
      groups: dedup.groups.map((g) => ({ id: g.id, firstSec: atSec(g.frameIndices[0]!), lastSec: atSec(g.frameIndices[g.frameIndices.length - 1]!), frameCount: g.frameIndices.length, representative: g.representative })),
    });
    deps.log(`[courseLectureCharts] ${label} 抽帧 ${frames.length} 张（${Number(window.fps.toFixed(3))} 帧/秒${window.downsampled ? "，已均匀降采样" : ""}），去重成 ${dedup.groups.length} 组`);

    const upload = async (indices: readonly number[]) => {
      for (const i of indices) {
        if (objectByFrame.has(i)) continue;
        signal?.throwIfAborted();
        const objectName = `${tempPrefix}/f${pad(i, 5)}.${ext}`;
        await media.uploadTemp(objectName, await frames[i]!.read(), mime, signal);
        uploaded.push(objectName);
        objectByFrame.set(i, objectName);
      }
    };

    // ── 预筛：每组代表帧，分批 ──
    const reps = dedup.groups.map((g) => g.representative);
    try { await upload(reps); } catch (error) { await failWith("charts-upload-failed", `临时媒体上传失败：${errText(error)}`, { uploadedCount: uploaded.length }); }
    const probePrompt = buildCourseLectureChartScreenPrompt({ ...segmentInfo, startSec: window.startSec, endSec: window.endSec, frameCount: reps.length, batch: { index: 0, total: 2 } });
    let batches: ReturnType<typeof planCourseLectureFrameBatches> = [];
    try {
      batches = planCourseLectureFrameBatches({
        frames: reps.map((i) => ({ atSec: atSec(i), bytes: frames[i]!.bytes })),
        maxFrames: settings.frames.maxFrames, maxBytes: settings.frames.maxBytes, maxInputTokens: settings.frames.maxInputTokens,
        promptTokens: estimateGeminiCarbonTokens(probePrompt) + reps.length * 16,
      });
    } catch (error) { await failWith("charts-media-failed", `预筛分批失败：${errText(error)}`); }
    const screenByGroup = new Map<number, { hasChart: boolean; chartCount: number; sameChartsAsPrevious: boolean }>();
    const screening: CourseLectureChartItemRecord["screening"] = [];
    for (const batch of batches) {
      const groupIds = batch.frameIndices.map((k) => dedup.groups[k]!.id);
      const frameIds = groupIds.map((g) => courseLectureChartFrameId(dedup.groups[g]!.representative));
      const prompt = buildCourseLectureChartScreenPrompt({ ...segmentInfo, startSec: window.startSec, endSec: window.endSec, frameCount: groupIds.length, batch: { index: batch.index, total: batch.total } });
      const step = `screen-b${batch.index + 1}of${batch.total}`;
      const result = await runWithSafetyEscalation(ctx, step, (model, stepTag): ShotSpec<CourseLectureChartScreenResult> => ({
        step: stepTag, model, basePrompt: prompt,
        inputTokens: estimateGeminiCarbonTokens(prompt) + groupIds.length * (COURSE_LECTURE_FRAMES_TOKENS_PER_IMAGE + 16),
        body: (uriFor, text) => ({
          contents: [{
            role: "user",
            parts: [
              ...groupIds.reduce<Array<Record<string, unknown>>>((parts, g) => {
                const rep = dedup.groups[g]!.representative;
                parts.push({ text: `[${courseLectureChartFrameId(rep)} · ${atSec(rep)} 秒]` });
                parts.push({ fileData: { fileUri: uriFor(gs(objectByFrame.get(rep)!)), mimeType: mime } });
                return parts;
              }, []),
              { text },
            ],
          }],
          generationConfig: generationConfig({ temperature: settings.temperature, thinkingLevel: config.screenThinkingLevel, schema: COURSE_LECTURE_CHART_SCREEN_RESPONSE_SCHEMA, audioTimestamp: false }),
        }),
        requestMeta: () => ({ purpose: "命盘预筛", caseId: plan.task.caseId, window, frameFormat: config.frameFormat, batch: { index: batch.index, total: batch.total, frameIds } }),
        requireAudio: false,
        validate: (decoded) => {
          const value = validateCourseLectureChartScreen(decoded, frameIds);
          return { value, counts: { frames: value.frames.length } };
        },
      }));
      if (result.kind === "failed") await failWith("charts-screen-failed", `预筛第 ${batch.index + 1}/${batch.total} 批${result.reasonZh}`);
      if (result.kind === "safety") {
        screening.push({ batch: batch.index, total: batch.total, frameCount: groupIds.length, status: "safety", safetyZh: result.safetyZh, model: "", escalated: false, route: "", usage: { ...EMPTY_GEMINI_USAGE }, modalityTokens: {}, rawEvidence: { objectName: "", bytes: 0, sha256: "" } });
        ctx.failures.push(`预筛第 ${batch.index + 1}/${batch.total} 批仍被安全拦截，这批 ${groupIds.length} 组画面未筛未读`);
        continue;
      }
      if (result.kind !== "ok") continue;
      const byId = new Map(result.value.frames.map((f) => [f.frameId, f] as const));
      groupIds.forEach((g, k) => {
        const row = byId.get(frameIds[k]!)!;
        screenByGroup.set(g, { hasChart: row.hasChart, chartCount: row.chartCount, sameChartsAsPrevious: row.sameChartsAsPrevious });
      });
      screening.push({
        batch: batch.index, total: batch.total, frameCount: groupIds.length, status: "read", safetyZh: result.safetyZh,
        model: result.model, escalated: result.escalated, route: result.route, usage: result.usage, modalityTokens: result.modalityTokens, finishReason: result.finishReason, rawEvidence: result.rawRef,
      });
    }

    // ── 同盘画面段与细读帧 ──
    const runs: CourseLectureChartRun[] = planCourseLectureChartRuns(dedup.groups, screenByGroup);
    const picked = pickCourseLectureChartDetailFrames(runs, { samplesPerRun: config.samplesPerRun, maxDetailFrames: config.maxDetailFramesPerItem });
    const groupsOut: CourseLectureChartItemRecord["groups"] = dedup.groups.map((g) => {
      const s = screenByGroup.get(g.id);
      return {
        id: g.id, firstSec: atSec(g.frameIndices[0]!), lastSec: atSec(g.frameIndices[g.frameIndices.length - 1]!), frameCount: g.frameIndices.length,
        representativeSec: atSec(g.representative), screened: Boolean(s), hasChart: s ? s.hasChart : null, chartCount: s ? s.chartCount : null, sameChartsAsPrevious: s ? s.sameChartsAsPrevious : null,
      };
    });
    const runsOut = runs.map((r) => ({ id: r.id, groupIds: r.groupIds, firstSec: atSec(r.frameIndices[0]!), lastSec: atSec(r.frameIndices[r.frameIndices.length - 1]!), frameCount: r.frameIndices.length }));
    await save("charts-plan", { groups: groupsOut, runs: runsOut, detail: picked.map((p) => ({ ...p, atSec: atSec(p.frameIndex), groupId: groupOf.get(p.frameIndex) })), samplesPerRun: config.samplesPerRun, maxDetailFramesPerItem: config.maxDetailFramesPerItem ?? null });
    deps.log(`[courseLectureCharts] ${label} 预筛：有命盘 ${groupsOut.filter((g) => g.hasChart).length}/${groupsOut.length} 组，同盘画面 ${runs.length} 段，细读 ${picked.length} 帧`);
    try { await upload(picked.map((p) => p.frameIndex)); } catch (error) { await failWith("charts-upload-failed", `临时媒体上传失败：${errText(error)}`, { uploadedCount: uploaded.length }); }

    // ── 逐帧细读 ──
    const reads: CourseLectureChartItemRecord["reads"] = [];
    for (const p of picked) {
      const sec = atSec(p.frameIndex);
      const prompt = buildCourseLectureChartReadPrompt({ ...segmentInfo, atSec: sec });
      const step = `read-f${pad(p.frameIndex, 5)}`;
      const result = await runWithSafetyEscalation(ctx, step, (model, stepTag): ShotSpec<{ value: CourseLectureChartRead; counts: CourseLectureChartReadCounts }> => ({
        step: stepTag, model, basePrompt: prompt,
        inputTokens: estimateGeminiCarbonTokens(prompt) + COURSE_LECTURE_FRAMES_TOKENS_PER_IMAGE,
        body: (uriFor, text) => ({
          contents: [{ role: "user", parts: [{ fileData: { fileUri: uriFor(gs(objectByFrame.get(p.frameIndex)!)), mimeType: mime } }, { text }] }],
          generationConfig: generationConfig({ temperature: settings.temperature, thinkingLevel: settings.thinkingLevel, schema: COURSE_LECTURE_CHART_READ_RESPONSE_SCHEMA, audioTimestamp: false }),
        }),
        requestMeta: () => ({ purpose: "命盘细读", caseId: plan.task.caseId, frameIndex: p.frameIndex, atSec: sec, groupId: groupOf.get(p.frameIndex), runId: p.runId, frameFormat: config.frameFormat }),
        requireAudio: false,
        validate: (decoded) => {
          const checked = validateCourseLectureChartRead(decoded);
          return { value: checked, counts: { ...checked.counts } };
        },
      }));
      if (result.kind === "failed") await failWith("charts-read-failed", `细读 ${sec} 秒一帧${result.reasonZh}`, { readsDone: reads.length });
      if (result.kind === "safety") {
        reads.push({ frameIndex: p.frameIndex, atSec: sec, groupId: groupOf.get(p.frameIndex)!, runId: p.runId, status: "safety", safetyZh: result.safetyZh });
        ctx.failures.push(`细读 ${sec} 秒一帧仍被安全拦截，未读`);
        continue;
      }
      if (result.kind !== "ok") continue;
      reads.push({
        frameIndex: p.frameIndex, atSec: sec, groupId: groupOf.get(p.frameIndex)!, runId: p.runId, status: "read", safetyZh: result.safetyZh,
        step: { model: result.model, escalated: result.escalated, route: result.route, usage: result.usage, modalityTokens: result.modalityTokens, finishReason: result.finishReason, rawEvidence: result.rawRef },
        counts: result.value.counts, value: result.value.value,
      });
    }

    // ── 条数对账（阻断项）──
    const counts: CourseLectureChartItemRecord["counts"] = {
      framesExtracted: frames.length, thumbs: thumbs.length, groups: dedup.groups.length,
      screenedGroups: screenByGroup.size, unscreenedGroups: dedup.groups.length - screenByGroup.size,
      chartGroups: groupsOut.filter((g) => g.hasChart).length, runs: runs.length,
      detailPlanned: picked.length, detailRead: reads.filter((r) => r.status === "read").length, detailSafety: reads.filter((r) => r.status === "safety").length,
      chartsRead: reads.reduce((n, r) => n + (r.value?.charts.length ?? 0), 0),
    };
    const problems: string[] = [];
    const groupedFrames = dedup.groups.reduce((n, g) => n + g.frameIndices.length, 0);
    if (groupedFrames !== counts.framesExtracted) problems.push(`分组帧数 ${groupedFrames} ≠ 抽帧 ${counts.framesExtracted}`);
    const screenedInBatches = screening.filter((s) => s.status === "read").reduce((n, s) => n + s.frameCount, 0);
    if (screenedInBatches !== counts.screenedGroups) problems.push(`预筛回条 ${counts.screenedGroups} ≠ 读成批次送出 ${screenedInBatches}`);
    if (screening.reduce((n, s) => n + s.frameCount, 0) !== counts.groups) problems.push(`预筛送出 ${screening.reduce((n, s) => n + s.frameCount, 0)} ≠ 分组 ${counts.groups}`);
    if (counts.detailRead + counts.detailSafety !== counts.detailPlanned) problems.push(`细读 ${counts.detailRead}+${counts.detailSafety} ≠ 计划 ${counts.detailPlanned}`);
    const decodedCharts = reads.reduce((n, r) => n + (r.counts?.charts ?? 0), 0);
    if (decodedCharts !== counts.chartsRead) problems.push(`命盘解码 ${decodedCharts} 条 ≠ 存档 ${counts.chartsRead} 条`);
    if (problems.length) await failWith("charts-count-mismatch", `条数对账不一致：${problems.join("；")}`, { counts });

    const record: CourseLectureChartItemRecord = {
      schema: "course-lecture-read/chart-item@c1",
      course: plan.segment.course, caseId: plan.task.caseId, stem: plan.segment.stem, lessonLabel: plan.segment.lessonLabel,
      requested: { startSec: plan.task.startSec, endSec: plan.task.endSec }, window, durationSec,
      source: { gsUri: plan.gsUri, ...plan.source },
      model: settings.model, modelSource: settings.modelSource, promptVersion: COURSE_LECTURE_CHARTS_PROMPT_VERSION, frameFormat: config.frameFormat,
      thinkingLevel: settings.thinkingLevel, screenThinkingLevel: config.screenThinkingLevel, attemptId, mediaManifest: manifest,
      dedup: { pixelDelta: config.dedupPixelDelta, changeFraction: config.dedupChangeFraction, dynamicPixels: dedup.dynamicPixels, maskDisabled: dedup.maskDisabled, pixels: dedup.pixels },
      groups: groupsOut, screening, runs: runsOut, reads, counts,
      usage: ctx.usage.value, failuresZh: ctx.failures, elapsedMs: call.now() - started,
    };
    const itemRef = await deps.saveEvidence(courseLectureChartItemObjectName(plan.keyPrefix), record);
    deps.log(`[evidence] gs://${deps.bucket}/${itemRef.objectName} bytes=${itemRef.bytes} sha256=${itemRef.sha256}`);
    return { record, itemRef };
  } finally {
    if (disposeFrames) await disposeFrames().catch((error) => deps.log(`[courseLectureCharts] ${label} 本机抽帧临时目录清理失败：${errText(error).slice(0, 160)}`));
    const deletable = uploaded.filter((name) => name.startsWith(`${COURSE_LECTURE_FRAMES_TEMP_ROOT}/`));
    if (deletable.length) {
      try { await media.deleteTemp(deletable); deps.log(`[courseLectureCharts] ${label} 已清理临时媒体 ${deletable.length} 个`); }
      catch (error) { deps.log(`[courseLectureCharts] ${label} 临时媒体清理失败（不影响结果，前缀 ${tempPrefix}）：${errText(error).slice(0, 160)}`); }
    }
  }
}

/* ────────────────── 命例汇总 ────────────────── */

/** 预筛把全部画面都判为无命盘（且没有被拦未筛的组）→ 未发细读就完成的项。 */
export function isNoChartItem(record: CourseLectureChartItemRecord): boolean {
  return record.counts.chartGroups === 0 && record.counts.unscreenedGroups === 0 && record.counts.detailPlanned === 0;
}

/** item 记录 → 命例观测（只取读成的帧；每帧每张盘一条）。 */
export function courseLectureChartObservations(records: ReadonlyArray<CourseLectureChartItemRecord>): { observations: CourseLectureChartObservation[]; framesRead: number } {
  const observations: CourseLectureChartObservation[] = [];
  let framesRead = 0;
  for (const record of records) {
    for (const read of record.reads) {
      if (read.status !== "read" || !read.value) continue;
      framesRead += 1;
      read.value.charts.forEach((chart, chartIndex) => observations.push({
        stem: record.stem, atSec: read.atSec, frameIndex: read.frameIndex, groupKey: `${record.stem}@${record.requested.startSec}#g${read.groupId}`, chartIndex, chart,
      }));
    }
  }
  return { observations, framesRead };
}

/* ────────────────── 编排 ────────────────── */

export type CourseLectureChartsOutcome = {
  runId: string;
  model: string;
  modelSource: string;
  progressObject: string;
  totals: ReturnType<typeof summarizeCourseLectureProgress>["totals"];
  failures: ReturnType<typeof summarizeCourseLectureProgress>["failures"];
  verdicts: Record<CourseLectureChartVerdict, number>;
  cases: Array<{ caseId: string; verdict: CourseLectureChartVerdict; noChartInWindow: boolean; incompleteItems: number; object: string }>;
};

export async function planCourseLectureChartItems(
  config: CourseLectureChartsConfig,
  settings: CourseLectureReadSettings,
  deps: Pick<CourseLectureChartsRunnerDeps, "listObjectNames" | "statObject" | "objectExists" | "bucket" | "log">,
): Promise<{ items: CourseLectureChartItemPlan[]; skipped: Set<CourseLectureChartItemPlan> }> {
  const names = await deps.listObjectNames(courseLectureSourcePrefix(config.course));
  const { segments } = planCourseLectureSegments(config.course, names);
  const byStem = new Map(segments.map((s) => [s.stem.toLowerCase(), s] as const));
  const missing = Array.from(new Set(config.tasks.map((t) => normalizeCourseLectureStem(t.stem)).filter((stem) => !byStem.has(stem))));
  if (missing.length) throw new Error(`任务清单里的分片不存在：${missing.join("、")}`);
  const stems = Array.from(new Set(config.tasks.map((t) => normalizeCourseLectureStem(t.stem))));
  const stats = new Map<string, CourseLectureSegmentTask["source"]>();
  const settled = await runCourseLectureWithConcurrency(stems, 5, async (stem) => {
    const segment = byStem.get(stem)!;
    const stat = await deps.statObject(segment.objectName);
    const source = {
      generation: stat.generation,
      ...(stat.byteLength !== undefined ? { byteLength: stat.byteLength } : {}),
      ...(stat.crc32c ? { crc32c: stat.crc32c } : {}),
      ...(stat.etag ? { etag: stat.etag } : {}),
    };
    stats.set(stem, { ...source, digest: sha256Hex(JSON.stringify({ bucket: deps.bucket, objectName: segment.objectName, ...source })) });
  });
  for (const s of settled) if (s.status === "rejected") throw s.reason;
  const items = config.tasks.map((raw): CourseLectureChartItemPlan => {
    const stem = normalizeCourseLectureStem(raw.stem);
    const segment = byStem.get(stem)!;
    const task = { ...raw, stem: segment.stem };
    const source = stats.get(stem)!;
    return {
      task, segment, gsUri: `gs://${deps.bucket}/${segment.objectName}`, source,
      keyPrefix: courseLectureChartItemKeyPrefix({ course: config.course, task, generation: source.generation, model: settings.model, fps: config.fps, frameFormat: config.frameFormat }),
    };
  });
  const skipped = new Set<CourseLectureChartItemPlan>();
  const checks = await runCourseLectureWithConcurrency(items, 5, async (item) => {
    if (await deps.objectExists(courseLectureChartItemObjectName(item.keyPrefix))) skipped.add(item);
  });
  for (const s of checks) if (s.status === "rejected") throw s.reason;
  return { items, skipped };
}

export async function runCourseLectureCharts(
  config: CourseLectureChartsConfig,
  options: { runId: string; deps: CourseLectureChartsRunnerDeps; signal?: AbortSignal; prepareOnly?: boolean },
): Promise<CourseLectureChartsOutcome> {
  const { deps, runId, signal } = options;
  const settings = resolveCourseLectureChartsSettings(config, deps.env, (m) => deps.log(m));
  const runPrefix = courseLectureRunPrefix(config.course, runId);
  const progressObject = `${runPrefix}/progress.json`;
  const caseIds = Array.from(new Set(config.tasks.map((t) => t.caseId)));
  deps.log(`[courseLectureCharts] run=${runId} mode=${options.prepareOnly ? "prepare" : "charts"} model=${settings.model}(${settings.modelSource}) 命例 ${caseIds.length} 项 ${config.tasks.length} fps=${config.fps} 帧格式=${config.frameFormat} 每段同盘细读 ${config.samplesPerRun} 帧 通道=${settings.routes.join("→")} 预筛思考=${config.screenThinkingLevel} 细读思考=${settings.thinkingLevel} 升级模型=${settings.safetyEscalationModel ?? "无"}`);
  await deps.writeLive?.("planning", { runId });
  const { items, skipped } = await planCourseLectureChartItems(config, settings, deps);
  const rows = new Map<CourseLectureChartItemPlan, CourseLectureProgressRow>();
  for (const item of items) {
    rows.set(item, { stem: `${item.task.caseId}|${item.segment.stem}@${item.task.startSec}-${item.task.endSec}`, lessonLabel: item.segment.lessonLabel, fps: config.fps, status: skipped.has(item) ? "skipped" : "pending" });
  }
  const startedAt = new Date(deps.call.now()).toISOString();
  let usageTotal: GeminiCarbonUsage = { ...EMPTY_GEMINI_USAGE };
  let chain: Promise<void> = Promise.resolve();
  const snapshot = (stage: string) => {
    const summary = summarizeCourseLectureProgress(Array.from(rows.values()));
    return {
      schema: "course-lecture-read/progress@v1", runId, course: config.course, mode: options.prepareOnly ? "prepare" : "charts", stage,
      model: settings.model, modelSource: settings.modelSource, fps: config.fps, frameFormat: config.frameFormat, routes: settings.routes, concurrency: config.concurrency,
      promptVersion: COURSE_LECTURE_CHARTS_PROMPT_VERSION, startedAt, updatedAt: new Date(deps.call.now()).toISOString(),
      cases: caseIds.length, totals: summary.totals, lessons: summary.lessons, failures: summary.failures, usage: usageTotal,
      segments: Array.from(rows.values()),
    };
  };
  const pushProgress = (stage: string) => {
    const value = snapshot(stage);
    chain = chain.then(async () => {
      try { await deps.writeProgress(progressObject, value); } catch (error) { deps.log(`[courseLectureCharts] 进度写入失败（不影响读片）：${String((error as Error)?.message || error).slice(0, 160)}`); }
      try { await deps.writeLive?.(stage, { runId, progressObject: `gs://${deps.bucket}/${progressObject}`, ...value.totals }); } catch { /* live.json 失败不影响读片 */ }
    });
    return chain;
  };
  const emptyVerdicts = (): Record<CourseLectureChartVerdict, number> => ({ verified: 0, partial: 0, unresolved: 0 });
  deps.log(`[courseLectureCharts] 待读 ${items.length - skipped.size} 项，已有结果跳过 ${skipped.size} 项`);
  if (options.prepareOnly) {
    const ref = await deps.saveEvidence(`${runPrefix}/plan.json`, {
      ...snapshot("prepared"),
      items: items.map((i) => ({ caseId: i.task.caseId, stem: i.segment.stem, startSec: i.task.startSec, endSec: i.task.endSec, keyPrefix: i.keyPrefix, source: i.source, skip: skipped.has(i) })),
    });
    deps.log(`[evidence] gs://${deps.bucket}/${ref.objectName} bytes=${ref.bytes} sha256=${ref.sha256}`);
    await pushProgress("prepared");
    await chain;
    const summary = summarizeCourseLectureProgress(Array.from(rows.values()));
    return { runId, model: settings.model, modelSource: settings.modelSource, progressObject, totals: summary.totals, failures: summary.failures, verdicts: emptyVerdicts(), cases: [] };
  }
  await pushProgress("running");
  const records = new Map<CourseLectureChartItemPlan, CourseLectureChartItemRecord>();
  await runCourseLectureWithConcurrency(items.filter((i) => !skipped.has(i)), config.concurrency, async (item) => {
    if (signal?.aborted) return;
    const row = rows.get(item)!;
    row.status = "running";
    void pushProgress("running");
    try {
      const { record } = await readCourseLectureChartItem(item, config, settings, deps, signal);
      records.set(item, record);
      usageTotal = addGeminiUsage(usageTotal, record.usage);
      row.status = "done";
      if (record.counts.detailSafety || record.counts.unscreenedGroups) row.degraded = `safety:${record.counts.detailSafety}帧/${record.counts.unscreenedGroups}组`;
      else if (isNoChartItem(record)) row.degraded = "no_chart_in_window";
      deps.log(`[courseLectureCharts] 完成 ${row.stem} 帧 ${record.counts.framesExtracted} 组 ${record.counts.groups} 有盘组 ${record.counts.chartGroups} 细读 ${record.counts.detailRead}/${record.counts.detailPlanned} 命盘读数 ${record.counts.chartsRead} in=${record.usage.inputTokens} out=${record.usage.outputTokens} thoughts=${record.usage.thoughtsTokens}`);
    } catch (error) {
      const reasonZh = error instanceof CourseLectureSegmentFailed ? error.reasonZh : redactCourseLectureUrls(String((error as Error)?.message || error)).slice(0, 300);
      if (error instanceof CourseLectureSegmentFailed) usageTotal = addGeminiUsage(usageTotal, error.totalUsage);
      row.status = signal?.aborted ? "pending" : "failed";
      row.reasonZh = reasonZh;
      deps.log(`[courseLectureCharts] 失败 ${row.stem}：${reasonZh.slice(0, 300)}`);
    }
    await pushProgress("running");
  });
  for (const item of items) {
    if (!skipped.has(item)) continue;
    records.set(item, (await deps.readJson(courseLectureChartItemObjectName(item.keyPrefix))) as CourseLectureChartItemRecord);
  }

  // ── 命例结论（只增存证；条数对账：结论数 = 命例数，读数 = 各项命盘读数之和）──
  const verdicts = emptyVerdicts();
  const cases: CourseLectureChartsOutcome["cases"] = [];
  const caseResults: CourseLectureChartCaseResult[] = [];
  if (!signal?.aborted) {
    for (const caseId of caseIds) {
      const caseItems = items.filter((i) => i.task.caseId === caseId);
      const done = caseItems.filter((i) => records.has(i)).map((i) => records.get(i)!);
      const spoken = Array.from(new Set(caseItems.reduce<string[]>((all, i) => all.concat(i.task.spokenGanzhi ?? []), [])));
      const { observations, framesRead } = courseLectureChartObservations(done);
      const expectedReadings = done.reduce((n, r) => n + r.counts.chartsRead, 0);
      if (observations.length !== expectedReadings) throw new Error(`命例 ${caseId} 读数对账不一致：观测 ${observations.length} 条、各项命盘读数合计 ${expectedReadings} 条`);
      const noChartInWindow = done.length > 0 && done.every(isNoChartItem);
      const result = decideCourseLectureChartCase(caseId, observations, { spokenGanzhi: spoken.length ? spoken : undefined, framesRead, noChartInWindow });
      const incomplete = caseItems.length - done.length;
      if (incomplete) result.reasonsZh.push(`${incomplete}/${caseItems.length} 项未读成（见进度失败清单），结论只基于已读项`);
      const ref = await deps.saveEvidence(`${runPrefix}/charts/${caseId}.json`, {
        schema: "course-lecture-read/chart-case@c1", runId, course: config.course, model: settings.model, promptVersion: COURSE_LECTURE_CHARTS_PROMPT_VERSION,
        items: caseItems.map((i) => ({
          stem: i.segment.stem, startSec: i.task.startSec, endSec: i.task.endSec, status: records.has(i) ? (skipped.has(i) ? "skipped(已有结果)" : "read") : "failed",
          itemObject: courseLectureChartItemObjectName(i.keyPrefix), counts: records.get(i)?.counts ?? null,
          noChartInWindow: records.has(i) ? isNoChartItem(records.get(i)!) : null,
        })),
        spokenGanzhiProvided: spoken.length, incompleteItems: incomplete, ...result,
      });
      deps.log(`[evidence] gs://${deps.bucket}/${ref.objectName} bytes=${ref.bytes} sha256=${ref.sha256}`);
      deps.log(`[courseLectureCharts] 命例 ${caseId}：${result.verdict}${result.noChartInWindow ? "（时间窗内未见命盘）" : ""}（读数 ${result.counts.readings}，主盘 ${result.counts.primary}，读成帧 ${result.counts.framesRead}${incomplete ? `，未读成项 ${incomplete}` : ""}）`);
      verdicts[result.verdict] += 1;
      cases.push({ caseId, verdict: result.verdict, noChartInWindow: result.noChartInWindow, incompleteItems: incomplete, object: ref.objectName });
      caseResults.push(result);
    }
    if (cases.length !== caseIds.length) throw new Error(`命例结论条数对账不一致：命例 ${caseIds.length}、结论 ${cases.length}`);
    const summaryRef = await deps.saveEvidence(`${runPrefix}/charts-summary.json`, {
      schema: "course-lecture-read/chart-summary@c1", runId, course: config.course, model: settings.model, verdicts, cases,
      usage: usageTotal, items: items.length, itemsSkipped: skipped.size, itemsRead: Array.from(records.keys()).filter((i) => !skipped.has(i)).length,
    });
    deps.log(`[evidence] gs://${deps.bucket}/${summaryRef.objectName} bytes=${summaryRef.bytes} sha256=${summaryRef.sha256}`);
  }
  const summary = summarizeCourseLectureProgress(Array.from(rows.values()));
  await pushProgress(signal?.aborted ? "stopped" : summary.totals.failed ? "finished_with_failures" : "finished");
  await chain;
  return { runId, model: settings.model, modelSource: settings.modelSource, progressObject, totals: summary.totals, failures: summary.failures, verdicts, cases };
}
