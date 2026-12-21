import { normalizeManhuaPromptSeconds } from "./manhuaPromptSeconds";
/**
 * 剧本工作台：从工厂节点文本推导「片段内多镜」列表，供批量静帧与成片对齐。
 */

import {
  extractManhuaPerformanceCue,
  extractManhuaSpeakerAtTag,
  formatManhuaPerformanceInjectBlock,
  mergeManhuaPerformanceCue,
  stripManhuaSpeakerAtPrefix,
  stripQuotedDialogueFromAction,
  type ManhuaPerformanceCue,
} from "./manhuaPerformancePrompt.js";
import { formatRecommendedCameraMoveLine } from "./manhuaCameraMoveBank.js";
import {
  formatManhuaCameraAngleLine,
  getManhuaCameraAngle,
  recommendManhuaCameraAngleFromText,
} from "./manhuaCameraAngleBank.js";
import { normalizeManhuaShotCameraLanguage } from "./manhuaCameraLanguageZh.js";
import {
  buildManhuaDialogueTimelineBeats,
  parseManhuaDialogueCues,
  formatManhuaClipSceneLightBoard,
  formatManhuaDialogueTimelineBlock,
} from "./manhuaClipDialogueTimeline.js";
import { formatManhuaKeyframeImage2Prompt } from "./manhuaStoryDistill.js";
import { stripManhuaPromptSlop } from "./manhuaDirectingWorkflow.js";
import {
  isManhuaClipPromptLegacyFat,
  stripManhuaClipForbiddenBoards,
} from "./manhuaClipPromptSanitize.js";
import {
  clampSeedanceOpenRouterDuration,
  SEEDANCE_OPENROUTER_DURATION,
} from "./seedanceOpenRouterModels.js";
import {
  clampXyqSeedanceDuration,
  XYQ_SEEDANCE_DURATION,
} from "./xyqSeedanceModels.js";
import {
  CANVAS_VIDEO_MODEL_HAILUO_H3,
  HAILUO_OPENROUTER_DURATION,
  isCanvasHailuoH3VideoModel,
} from "./hailuoOpenRouterModels.js";
import {
  CANVAS_VIDEO_MODEL_HAPPYHORSE_1_1,
  isCanvasHappyHorseVideoModel,
} from "./happyHorseOpenRouterModels.js";
import {
  manhuaClipMaxDurationSecForVideoModel,
  resolveManhuaSeedanceLayoutProfile,
  isSeedanceFiveModeVideoModel,
} from "./manhuaSeedanceLayout.js";
import { clampWan30Duration } from "./wanWavespeedModels.js";
import { clampHappyWanDuration, isHappyWanVideoModel } from "./happyWanEvolinkModels.js";
import { extractManhuaStoryboardSection, readManhuaTimedStoryboard } from "./manhuaTimedStoryboard.js";

export { isManhuaClipPromptLegacyFat, stripManhuaClipForbiddenBoards };

export type ManhuaWorkbenchShot = {
  index: number;
  /** 原可拍表段号，重排或改机位时保留；不按镜头数量猜段。 */
  sourceSegmentIndex?: number;
  /** 本镜之前强制开始一个新的制作片段；前面已完成的片段保持原样。 */
  segmentBreakBefore?: boolean;
  durationSec: number;
  cameraZh: string;
  actionZh: string;
  /** 0916 状态变体：本镜角色状态句（如「墨屠（肩伤）：肩头血口」），进静帧提示词 */
  stateNoteZh?: string;
  /** 原稿独立声音指示：只进入成片声音旁轨，不进入动作、静帧或对白/TTS。 */
  soundZh?: string;
  /** 本镜台词（只作表演，不烧字） */
  dialogueZh?: string;
  /** 用户明确清空本镜台词；区别于“尚无覆盖、可继承剧本”。 */
  dialogueSuppressed?: boolean;
  /** 原剧本对白说话人名；仅用于稍后绑定真实 @角色N，不直接进入模型提示词。 */
  dialogueSpeakerNameZh?: string;
  /**
   * 同一视觉镜位内继续发生的对白。30 秒段允许对白句数多于视觉静帧数；这些句子
   * 由成片秒轴在本镜时间窗内继续排布，不能因为“一镜一个 dialogueZh”静默丢弃。
   */
  additionalDialogueCues?: Array<{
    dialogueZh: string;
    speakerAtTag?: string;
    speakerNameZh?: string;
  }>;
  /** 所属段的单一意图（观众应感到什么；同源可拍表） */
  intentZh?: string;
  /** 情绪弧：委屈不信 / 愧疚无力… */
  emotionZh?: string;
  /** 说话语气：沙哑、压哭腔… */
  voiceToneZh?: string;
  /** 微表情：眼眶发红泪未落… */
  microExpressionZh?: string;
  /** 机位密码 id（工作台点选；注入静帧/成片优先于文本推荐） */
  cameraAngleId?: string;
  /** 段内戏剧角色：起幅 / 戏核 / 落幅 / 桥接（蒸馏自分镜 Skill） */
  keyframeRole?: "start" | "key_action" | "edit_out" | "bridge";
  /** 自动分段内的原镜局部起点；原镜 index 和全部观察字段保持不变。 */
  sourceOffsetSec?: number;
  /** 拆分前原镜全长，供连续段提示和来源核对。 */
  sourceDurationSec?: number;
  /** 同一长镜的后续生成片段，不是原片剪辑切换。 */
  continuation?: boolean;
};

const DEFAULT_CAMERAS = [
  "全景，平视，缓慢推近",
  "中景，固定机位，三分构图",
  "中近景，轻微横移",
  "特写，平视，微推",
];

const CAMERA_TOKENS =
  "远景|大远景|全景|中全景|中景|中近景|近景|特写|大特写|过肩|双人镜头|双人镜";

/**
 * @deprecated 旧「整段均分」兼容名；数值对齐 Seedance 段长 15s。
 * Omni 仍用 MANHUA_OMNI_SEGMENT_DURATION_SEC=10。
 */
export const MANHUA_SINGLE_CLIP_DURATION_SEC = 15;

/** Omni 每段成片秒数 */
export const MANHUA_OMNI_SEGMENT_DURATION_SEC = 10;
/** Seedance 2.0 / Fast 每段成片秒数 */
export const MANHUA_SEEDANCE_SEGMENT_DURATION_SEC = 15;
/** Seedance 2.5（成片·加长）每段成片秒数 */
export const MANHUA_SEEDANCE_25_SEGMENT_DURATION_SEC = 30;

/**
 * 一集段数（预算期）：
 * - Seedance 2.0 / Fast：默认 5–6 ×15s ≈ 75–90s
 * - Seedance 2.5：默认 4 ×30s = 120s
 * 成熟后再扩到 10–12；勿在未成熟时默认拉满成片 API。
 */
export const MANHUA_SEGMENT_DEFAULT = 6;
/** 一集最少段数（短档可 4；2.0 产品默认仍铺 5–6） */
export const MANHUA_SEGMENT_MIN = 4;
/** 一集最多段数（预算期；成熟期可再放开到 12） */
export const MANHUA_SEGMENT_MAX = 6;
/** Seedance 2.5 固定 4 段 */
export const MANHUA_SEEDANCE_25_SEGMENT_COUNT = 4;
/** 一集建议最短时长（秒，按 Seedance 段长估算） */
export const MANHUA_EPISODE_TARGET_MIN_SEC = 75;
/** 一集默认目标时长（秒） */
export const MANHUA_EPISODE_TARGET_DEFAULT_SEC = 90;
/** 每段关键静帧上限（起幅/戏核/桥接/落幅） */
export const MANHUA_KEYARTS_PER_SEGMENT_MAX = 4;
/** 每段关键静帧下限（默认骨架：起幅/戏核/落幅） */
export const MANHUA_KEYARTS_PER_SEGMENT_MIN = 3;
/**
 * Seedance 2.5 每段可绑原镜数。2.0 系图片上限 9 张，3 镜 + 定妆 + 末帧刚好装满；
 * 2.5 上限 30 张，3 镜会把 30 s 段切成 13 s 一段（29 镜排 10 段），放到 6 镜才用得上 30 s。
 * 0909 用户拍板：2.5 每段 6 镜，2.0 系维持 3。
 */
export const MANHUA_KEYARTS_PER_SEGMENT_SEEDANCE25 = 6;
/** 按引擎取每段最多绑几张原镜静帧（铺段与容量共用同一口径） */
export function manhuaKeyartsPerSegmentForVideoModel(videoModel?: string | null): number {
  const model = String(videoModel || "").trim();
  // 2.6 / 2.6 Flash 同 2.5 的 30 秒段，比照 6 镜（站长 2026-12-20）
  return isSeedanceFiveModeVideoModel(model) ? MANHUA_KEYARTS_PER_SEGMENT_SEEDANCE25 : MANHUA_KEYARTS_PER_SEGMENT_MIN;
}
/** 成片前按镜静帧上限 = 段数 × 每段上限 */
export const MANHUA_SHOT_KEYART_MAX =
  MANHUA_SEGMENT_DEFAULT * MANHUA_KEYARTS_PER_SEGMENT_MAX;

/**
 * 工厂默认成片模型（用户 2026-08-09 拍板改为草稿档 Mini · 6×15）。
 *
 * 这是**兜底常量**：旧节点缺 videoModel、旧调用没传时才用它。拿 Mini 兜底比拿 2.5 安全——
 * Mini 人人可用且最便宜，兜错了顶多出一段草稿；兜到 2.5 则可能撞权限门或按 172/段扣费。
 * 给用户预选走 resolveManhuaFactoryDefaultVideoModel，与本常量同档。
 */
export const MANHUA_FACTORY_DEFAULT_VIDEO_MODEL = "seedance-2.0-mini" as const;

/** 「2.5 那一类」30 秒段引擎：2.5 / 2.6 / 2.6 Flash */
export function isManhuaSeedance25VideoModel(videoModel?: string | null): boolean {
  return isSeedanceFiveModeVideoModel(String(videoModel || "").trim());
}

/** 按成片模型取段数上下限与默认（与漫剧段表 profile 对齐，含 2.5 / 高清） */
export function manhuaSegmentCountBounds(videoModel?: string | null): {
  min: number;
  max: number;
  default: number;
} {
  const layout = resolveManhuaSeedanceLayoutProfile(videoModel || MANHUA_FACTORY_DEFAULT_VIDEO_MODEL);
  return {
    min: layout.segmentMin,
    max: layout.segmentMax,
    default: layout.segmentCount,
  };
}

/**
 * 该引擎是否钉死段数；钉死则返回段数，否则返回 undefined（由镜数决定，保留长档能力）。
 *
 * Mini / 2.5 / H3 的段表是固定的、不吃「单集时长」长档，所以必须钉——不钉的话
 * 反推吐多少镜就铺多少条成片，界面按段表印价、实收却按 clip 条数扣。
 * 2.0 / 2.0-fast 的段数会随长档从 6 变 12，这里不能一刀钉成短档的 6。
 */
export function pinnedManhuaSegmentCount(videoModel?: string | null): number | undefined {
  // 0906 用户选择原稿自动分段；保留旧签名，固定段数不再限制实际原稿。
  void videoModel;
  return undefined;
}

export function manhuaSegmentDurationSec(videoModel?: string | null): number {
  const m = String(videoModel || MANHUA_FACTORY_DEFAULT_VIDEO_MODEL).trim();
  if (m === "gemini-omni-flash") return MANHUA_OMNI_SEGMENT_DURATION_SEC;
  if (isManhuaSeedance25VideoModel(m)) return MANHUA_SEEDANCE_25_SEGMENT_DURATION_SEC;
  return MANHUA_SEEDANCE_SEGMENT_DURATION_SEC;
}

/** 镜长缺省：粗剪轨常用 5s；剧本未标秒时用此值参与段合计 */
export const MANHUA_SHOT_DURATION_FALLBACK_SEC = 5;

/** 单镜参与段合计的秒数（≤0 或非有限 → 回落 5） */
export function resolveShotDurationSecForSegment(shot: {
  durationSec?: number | null;
}): number {
  const d = Number(shot.durationSec);
  if (Number.isFinite(d) && d > 0) return d;
  return MANHUA_SHOT_DURATION_FALLBACK_SEC;
}

/**
 * 一段成片目标秒数：段内镜长之和，再按模型钳制（2.0 4–15；2.5 加长 4–30；H3 5–15；Happy Horse 5/10/15；Omni ≤10）。
 * 不强制写死 15——短段可短于上限。
 */
export function resolveSegmentClipDurationSec(
  shots: Array<{ durationSec?: number | null }>,
  videoModel?: string | null,
): number {
  const sum = Math.ceil(
    shots.reduce((n, s) => n + resolveShotDurationSecForSegment(s), 0),
  );
  const m = String(videoModel || MANHUA_FACTORY_DEFAULT_VIDEO_MODEL).trim();
  if (m === "gemini-omni-flash") {
    const raw = sum > 0 ? sum : MANHUA_OMNI_SEGMENT_DURATION_SEC;
    return Math.min(MANHUA_OMNI_SEGMENT_DURATION_SEC, Math.max(4, raw));
  }
  if (isCanvasHailuoH3VideoModel(m) || m === CANVAS_VIDEO_MODEL_HAILUO_H3) {
    return [5, 10, 15].find(value => value >= sum) ?? 15;
  }
  if (isCanvasHappyHorseVideoModel(m) || m === CANVAS_VIDEO_MODEL_HAPPYHORSE_1_1) {
    return [5, 10, 15].find(value => value >= sum) ?? 15;
  }
  if (isManhuaSeedance25VideoModel(m)) {
    return clampXyqSeedanceDuration(sum);
  }
  if (m === "wan-3.0") return clampWan30Duration(sum);
  if (isHappyWanVideoModel(m)) return clampHappyWanDuration(sum);
  return clampSeedanceOpenRouterDuration(
    sum > 0 ? sum : SEEDANCE_OPENROUTER_DURATION.default,
  );
}

/** 从成片节点 prompt 解析「目标时长：约 N 秒」 */
export function parseManhuaClipTargetDurationSec(
  prompt: string | null | undefined,
): number | null {
  const raw = String(prompt || "");
  const m =
    raw.match(/【第\s*\d+\s*段·(?:约)?(\d+(?:\.\d+)?)s】/) ||
    raw.match(/目标时长[：:]\s*约?\s*(\d+(?:\.\d+)?)\s*秒/) ||
    raw.match(/本段一条成片约\s*(\d+(?:\.\d+)?)\s*秒/);
  if (!m?.[1]) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** 全文保存稿的时长优先用于生成与展示；不改原镜头分段、旧片或音轨。 */
export function resolveManhuaClipDisplayDurationSec(prompt: string | undefined, plannedDurationSec: number): number {
  return parseManhuaClipTargetDurationSec(prompt) ?? plannedDurationSec;
}

export type ManhuaWorkbenchSegment = {
  /** 1-based 段号 */
  index: number;
  durationSec: number;
  /** 段内静帧（全局镜号 1..n） */
  shots: ManhuaWorkbenchShot[];
  /** 原稿绝对秒窗；生成时长可能为引擎档位上取整，成片裁掉多出的尾部留白。 */
  sourceStartSec?: number;
  sourceEndSec?: number;
};

/** 补足占位镜到 total 张（起幅/戏核/落幅骨架之外的段内补镜） */
/** 重切后哪些镜是接缝：合并处与拆分处，供「智能改写衔接」只润这几处而不是整集重写 */
export type ManhuaShotRecutResult = {
  shots: ManhuaWorkbenchShot[];
  /** exact=正好对上；merged=内容多、已合并；split=内容够、已拆分；thin=内容不足，需扩写 */
  mode: "exact" | "merged" | "split" | "thin";
  /** 1-based 镜号：这些位置的前后文是重切造出来的，衔接可能不顺 */
  seamShotIndexes: number[];
};

/**
 * 换引擎时按**内容**重切镜列表，而不是补空镜或截尾。
 *
 * 换引擎会改段数（2.5 四段、2.0/mini 六段、H3 八段），而「每段恰好 3 镜」是全仓不变量，
 * 所以目标镜数跟着变。过去的做法两头都在毁内容：
 *   - 镜多了 `.slice(0, total)` 直接截掉尾巴 —— 2.0 换 2.5 会静默丢两段剧情；
 *   - 镜少了补一堆「段内补镜：承接上镜情绪…」的空壳 —— 观众看到的是白填的段。
 *
 * 现在：多了就合并相邻镜（动作描述串起来，内容全留），少了就拆分内容最厚的镜。
 * 合并/拆分的位置记进 `seamShotIndexes`，前端据此提示「这几处衔接可能不顺」并给
 * 「智能改写衔接」的付费入口——只润接缝，不整集重写。
 *
 * 内容实在太薄（拆无可拆）时返回 `thin`，由调用方引导走付费扩写，而不是硬塞空镜。
 */
export function recutWorkbenchShotsTo(
  shots: ManhuaWorkbenchShot[],
  total: number,
): ManhuaShotRecutResult {
  const list = shots.map((s) => ({ ...s }));
  if (total <= 0 || !list.length) return { shots: list, mode: "exact", seamShotIndexes: [] };
  if (list.length === total) return { shots: list, mode: "exact", seamShotIndexes: [] };

  const textOf = (s: ManhuaWorkbenchShot) => String(s.actionZh || "").trim();

  if (list.length > total) {
    /**
     * 内容多：按比例分桶合并，**恰好**得到 total 个镜，一句都不丢。
     * 不能用 `Math.ceil(len/total)` 定长切块——40 镜切到 36 时块长会算成 2，
     * 直接并成 20 镜，段数当场对不上。
     */
    const buckets: ManhuaWorkbenchShot[][] = Array.from({ length: total }, () => []);
    list.forEach((s, i) => {
      buckets[Math.min(total - 1, Math.floor((i * total) / list.length))]!.push(s);
    });
    const seams: number[] = [];
    const joinField = (chunk: ManhuaWorkbenchShot[], key: "dialogueZh" | "actionZh" | "soundZh") =>
      chunk
        .map((s) => String(s[key] || "").trim())
        .filter(Boolean)
        .join(key === "dialogueZh" ? " " : "；") || undefined;
    const timedField = (chunk: ManhuaWorkbenchShot[], key: "actionZh" | "emotionZh" | "voiceToneZh" | "microExpressionZh") => {
      if (chunk.length === 1) return String(chunk[0]![key] || "").trim() || undefined;
      let cursor = 0;
      return chunk.map(shot => {
        const start = cursor;
        cursor += Math.max(0, Number(shot.durationSec) || 0);
        const value = String(shot[key] || "").trim();
        return value ? `本镜${Number(start.toFixed(3))}–${Number(cursor.toFixed(3))}秒：${value}` : "";
      }).filter(Boolean).join("；") || undefined;
    };
    const firstOf = (chunk: ManhuaWorkbenchShot[], key: keyof ManhuaWorkbenchShot) =>
      chunk.map((s) => s[key]).find((v) => v !== undefined && v !== "");
    const out = buckets.map((chunk, bi) => {
      const head = chunk[0]!;
      if (chunk.length > 1) seams.push(bi + 1);
      // 合并后保留原镜局部秒位，不能把触发、反应与恢复挤成同一瞬间。
      return {
        ...head,
        index: bi + 1,
        durationSec: chunk.reduce((n, s) => n + (Number(s.durationSec) || 0), 0),
        actionZh: timedField(chunk, "actionZh") || "",
        dialogueZh: joinField(chunk, "dialogueZh"),
        ...(joinField(chunk, "soundZh") ? { soundZh: joinField(chunk, "soundZh") } : {}),
        intentZh: firstOf(chunk, "intentZh") as string | undefined,
        emotionZh: timedField(chunk, "emotionZh"),
        voiceToneZh: timedField(chunk, "voiceToneZh"),
        microExpressionZh: timedField(chunk, "microExpressionZh"),
      };
    });
    return { shots: out, mode: "merged", seamShotIndexes: seams };
  }

  // 内容少：拆分描述最厚的镜，把剧情摊到目标段数上；拆不动就报 thin，交给付费扩写
  const out = list.map((s) => ({ ...s }));
  const seams: number[] = [];
  let guard = 0;
  while (out.length < total && guard++ < 64) {
    let pick = -1;
    let best = 0;
    for (let i = 0; i < out.length; i++) {
      const len = textOf(out[i]!).length;
      if (len > best) {
        best = len;
        pick = i;
      }
    }
    // 太短就切不出两个能读的半句，硬拆只会造出两个空壳
    if (pick < 0 || best < 16) break;
    const src = out[pick]!;
    const text = textOf(src);
    /** 按中文标点找语义边界，别拦腰切在词中间；找不到才退回中点 */
    const mid = Math.ceil(text.length / 2);
    let at = -1;
    for (let k = 0; k < text.length; k++) {
      if (!/[。；;！？!?，,]/.test(text[k]!)) continue;
      if (at < 0 || Math.abs(k + 1 - mid) < Math.abs(at - mid)) at = k + 1;
    }
    const cutAt = at > 0 && at < text.length ? at : mid;
    const cut = text.slice(0, cutAt).trim();
    const rest = text.slice(cutAt).trim();
    const half = (Number(src.durationSec) || 0) / 2;
    /**
     * 台词只能给其中一镜：两半都 `{...src}` 会把 dialogueZh 复制两份，
     * 同一句台词播两次。给前半（起幅先说），后半清空。
     */
    out.splice(
      pick,
      1,
      { ...src, actionZh: cut, durationSec: half },
      { ...src, actionZh: rest, durationSec: half, dialogueZh: undefined },
    );
    seams.push(pick + 1);
  }
  if (out.length < total) {
    return {
      shots: out.map((s, i) => ({ ...s, index: i + 1 })),
      mode: "thin",
      seamShotIndexes: seams,
    };
  }
  return {
    shots: out.map((s, i) => ({ ...s, index: i + 1 })),
    mode: "split",
    seamShotIndexes: seams,
  };
}

/**
 * 该引擎在所有长档下最多需要多少张按镜静帧。
 *
 * 2.0 / 2.0-fast 长档是 12 段，钉段引擎按各自段表；一律 ×3 镜/段。
 */
export function maxManhuaShotsForVideoModel(videoModel?: string | null): number {
  const maxSegs = Math.max(
    resolveManhuaSeedanceLayoutProfile(videoModel || MANHUA_FACTORY_DEFAULT_VIDEO_MODEL, "short")
      .segmentMax,
    resolveManhuaSeedanceLayoutProfile(videoModel || MANHUA_FACTORY_DEFAULT_VIDEO_MODEL, "long")
      .segmentMax,
  );
  return Math.max(1, maxSegs) * manhuaKeyartsPerSegmentForVideoModel(videoModel);
}

/**
 * 按原稿顺序和引擎单次时长自动分段，不合并原镜、不补占位镜、不以整集预算裁正文。
 * 每段最多绑 manhuaKeyartsPerSegmentForVideoModel 张原镜参考（2.5 六张、2.0 系三张）；不足照实保留。超长单镜只拆连续生成窗口，复用原镜静帧。
 * 旧 segmentCount/padToDefaultEpisode 仅兼容入参，不再改变原稿条数。
 */
export function groupShotsIntoSegments(
  shots: ManhuaWorkbenchShot[],
  opts?: {
    videoModel?: string | null;
    segmentCount?: number;
    padToDefaultEpisode?: boolean;
    captureRecut?: { mode?: ManhuaShotRecutResult["mode"]; seamShotIndexes?: number[]; paddedCount?: number };
  },
): ManhuaWorkbenchSegment[] {
  const model = opts?.videoModel || MANHUA_FACTORY_DEFAULT_VIDEO_MODEL;
  const maxSec = model === "gemini-omni-flash" ? 10 : manhuaClipMaxDurationSecForVideoModel(model);
  const maxShotsPerSegment = manhuaKeyartsPerSegmentForVideoModel(model);
  const round = (n: number) => Math.round(n * 1_000_000) / 1_000_000;
  const segments: ManhuaWorkbenchSegment[] = [];
  let chunk: ManhuaWorkbenchShot[] = [];
  let chunkStart = 0;
  let cursor = 0;
  let chunkDuration = 0;
  const flush = () => {
    if (!chunk.length) return;
    segments.push({
      index: segments.length + 1,
      shots: chunk,
      sourceStartSec: chunkStart,
      sourceEndSec: round(chunkStart + chunkDuration),
      durationSec: resolveSegmentClipDurationSec(chunk, model),
    });
    chunk = [];
    chunkDuration = 0;
  };
  for (const shot of shots) {
    const duration = resolveShotDurationSecForSegment(shot);
    if (shot.segmentBreakBefore) flush();
    if (duration > maxSec) {
      flush();
      const count = Math.ceil(duration / maxSec);
      for (let part = 0; part < count; part++) {
        const offset = round(duration * part / count);
        const end = round(duration * (part + 1) / count);
        chunkStart = round(cursor + offset);
        chunkDuration = round(end - offset);
        chunk = [{
          ...shot, durationSec: chunkDuration, sourceOffsetSec: offset,
          sourceDurationSec: duration, continuation: part > 0,
          ...(part > 0 ? {
            dialogueZh: "", dialogueSuppressed: true,
            additionalDialogueCues: undefined,
          } : {}),
        }];
        flush();
      }
    } else {
      if (chunk.length >= maxShotsPerSegment || chunkDuration + duration > maxSec) flush();
      if (!chunk.length) chunkStart = cursor;
      chunk.push({ ...shot, durationSec: duration });
      chunkDuration = round(chunkDuration + duration);
    }
    cursor = round(cursor + duration);
  }
  flush();
  if (opts?.captureRecut) {
    opts.captureRecut.mode = "exact";
    opts.captureRecut.seamShotIndexes = [];
    opts.captureRecut.paddedCount = 0;
  }
  return segments;
}

/** 全局镜号 → 段号（1-based）；与 groupShotsIntoSegments 的每段静帧下限对齐 */
export function resolveSegmentIndexFromShotIndex(shotIndex: number, segments?: ManhuaWorkbenchSegment[]): number {
  if (segments) return segments.find(segment => segment.shots.some(shot => shot.index === shotIndex))?.index ?? 1;
  const s = Math.max(1, Math.floor(shotIndex));
  return Math.floor((s - 1) / MANHUA_KEYARTS_PER_SEGMENT_MIN) + 1;
}

/** 一个原镜可因超长跨多个连续生成段；批量与预览必须保留所有匹配段。 */
export function resolveSegmentIndexesFromShotIndex(shotIndex: number, segments: ManhuaWorkbenchSegment[]): number[] {
  return segments.filter(segment => segment.shots.some(shot => shot.index === shotIndex)).map(segment => segment.index);
}

/**
 * 全集连续段号：第 2 集第 1 段 → 7（预算期默认每集 6 段）。
 * 成片 id 的 -gNN 用此编号，便于跨集参考上一段（7←6）。
 */
export function manhuaGlobalSegmentIndex(
  episodeIndex: number,
  localSegmentIndex: number,
  segmentsPerEpisode: number = MANHUA_SEGMENT_DEFAULT,
): number {
  const ep = Math.max(1, Math.floor(episodeIndex));
  const local = Math.max(1, Math.floor(localSegmentIndex));
  const per = Math.max(1, Math.floor(segmentsPerEpisode));
  return (ep - 1) * per + local;
}

/** 该集起点的全局段号是否已写入 g（相对旧「每集从 g01 重计」） */
export function isManhuaGlobalSegmentIndex(
  segmentIndex: number,
  episodeIndex: number,
  segmentsPerEpisode: number = MANHUA_SEGMENT_DEFAULT,
): boolean {
  const ep = Math.max(1, Math.floor(episodeIndex));
  const g = Math.max(1, Math.floor(segmentIndex));
  const per = Math.max(1, Math.floor(segmentsPerEpisode));
  if (ep <= 1) return true;
  return g >= (ep - 1) * per + 1;
}

/** 全局/旧集内段号 → 本集内段号（1-based） */
export function manhuaLocalSegmentIndex(
  segmentIndex: number,
  episodeIndex: number,
  segmentsPerEpisode: number = MANHUA_SEGMENT_DEFAULT,
): number {
  const ep = Math.max(1, Math.floor(episodeIndex));
  const g = Math.max(1, Math.floor(segmentIndex));
  const per = Math.max(1, Math.floor(segmentsPerEpisode));
  if (ep <= 1) return g;
  if (!isManhuaGlobalSegmentIndex(g, ep, per)) return g;
  return Math.max(1, g - (ep - 1) * per);
}

/** 段号 → 该段全局镜号列表（默认每段 3 镜） */
export function shotIndexesForSegment(segmentIndex: number, segments?: ManhuaWorkbenchSegment[]): number[] {
  if (segments) return Array.from(new Set(segments.find(segment => segment.index === segmentIndex)?.shots.map(shot => shot.index) || []));
  const g = Math.max(1, Math.floor(segmentIndex));
  const start = (g - 1) * MANHUA_KEYARTS_PER_SEGMENT_MIN + 1;
  return Array.from({ length: MANHUA_KEYARTS_PER_SEGMENT_MIN }, (_, i) => start + i);
}

function looksLikeEnglishMotionOnly(line: string): boolean {
  const t = String(line || "").trim();
  if (!t) return true;
  if (/[\u4e00-\u9fff]/.test(t)) return false;
  return /^(slow|push|pan|orbit|dolly|zoom|handheld|locked|whip|soft|cinematic|camera)\b/i.test(
    t,
  );
}

function splitCameraAndAction(rawBody: string): { cameraZh: string; actionZh: string } {
  const body = String(rawBody || "").trim();
  const m = body.match(
    new RegExp(`^(${CAMERA_TOKENS})\\s*[，,：:\\-|/]\\s*(.+)$`, "i"),
  );
  if (m?.[1] && m[2]) {
    return { cameraZh: m[1].trim(), actionZh: m[2].trim() };
  }
  const m2 = body.match(new RegExp(`^(${CAMERA_TOKENS})\\s+(.+)$`, "i"));
  if (m2?.[1] && m2[2] && m2[2].length > 2) {
    return { cameraZh: m2[1].trim(), actionZh: m2[2].trim() };
  }
  return { cameraZh: "", actionZh: body };
}

type ParsedShotRow = {
  soundZh?: string;
  segmentBreakBefore?: boolean;
  index: number;
  cameraZh: string;
  actionZh: string;
  cameraAngleId?: string;
  /** 原稿明确给出秒位时保留实长；无时间的旧表仍由段编排决定。 */
  durationSec?: number;
} & Partial<ManhuaPerformanceCue>;

/** 编剧多行镜块：标题负责摄影，续行负责表演；段内镜号可重新从 1 开始。 */
function multilineShotHeader(line: string): { cameraZh: string; durationSec?: number } | undefined {
  const title = line.trim().replace(/^#{1,6}\s*/, "").replace(/^[-*•]\s+/, "").replace(/^\d{1,3}\s*[.、:：)]\s*/, "").replace(/^\*\*|\*\*$/g, "");
  const match = title.match(/^(?:镜头|镜)\s*\d{1,3}(?:\s*[（(]([^）)]+)[）)])?\s*[｜|]\s*(.+)$/);
  if (!match) return undefined;
  const camera: string[] = [];
  let durationSec: number | undefined;
  for (const part of [match[1], ...match[2].split(/[｜|]/)].filter(Boolean) as string[]) {
    const cell = part.trim();
    const interval = cell.match(/^(?:秒位\s*[:：]\s*)?(\d+(?:\.\d+)?)\s*(?:-|–|—|~|～|至)\s*(\d+(?:\.\d+)?)\s*(?:s|秒)$/i);
    const duration = cell.match(/^(?:时长\s*[:：]\s*)?(\d+(?:\.\d+)?)\s*(?:s|秒)$/i);
    const seconds = interval ? Number(interval[2]) - Number(interval[1]) : duration ? Number(duration[1]) : undefined;
    if (seconds !== undefined) {
      if (!(seconds > 0) || (durationSec !== undefined && Math.abs(durationSec - seconds) > 0.001)) return undefined;
      durationSec = seconds;
    } else camera.push(cell);
  }
  const cameraZh = camera.join("，");
  return /景|特写|机位|视角|过肩|仰|俯|平视|顶视|鸟瞰|第一人称|主观|正面|侧面|背面|斜侧|推|拉|移|摇|跟|环绕|升|降|固定|静止|手持/.test(cameraZh) ? { cameraZh, durationSec } : undefined;
}

/** 段标题中已有逐镜正文时不能再把每段重建成默认三镜。 */
export function hasExplicitManhuaShotBlocks(text: string): boolean {
  return parseMultilineShotBlocks(extractManhuaStoryboardSection(text)).length > 0;
}

function parseMultilineShotBlocks(text: string): ParsedShotRow[] {
  const rows: ParsedShotRow[] = [];
  let headerCount = 0;
  let invalidHeader = false;
  let current: { cameraZh: string; durationSec?: number; lines: string[] } | undefined;
  const flush = () => {
    if (!current) return;
    const dialogue: string[] = [];
    const action: string[] = [];
    for (const line of current.lines) {
      const match = line.replace(/\*\*/g, "").match(/^(?:[-*•]\s*)?(?:台词|对白)\s*[:：]\s*(.*)$/);
      if (match) {
        if (match[1] && !/^(?:无|无对白|无台词|[-—–]+)$/.test(match[1].trim())) dialogue.push(match[1].trim());
      } else action.push(line);
    }
    // 空标题不能挤掉旧段表；不能把标签本身当成动作正文。
    const hasAction = action.some(line => line.replace(/\*\*/g, "").replace(/^(?:[-*•]\s*)?(?:动作链|动作|对手互动|道具入画|微表情|增量)\s*[:：]\s*/, "").trim());
    if (!hasAction) { current = undefined; return; }
    rows.push(enrichRowWithPerformance({
      index: rows.length + 1,
      cameraZh: current.cameraZh,
      durationSec: current.durationSec,
      actionZh: action.join("\n"),
      dialogueZh: dialogue.join("\n") || undefined,
      ...(/过肩|仰拍|仰视|俯拍|俯视|平视|顶视|鸟瞰|第一人称|主观|正面|侧面|背面|斜侧/.test(current.cameraZh)
        ? { cameraAngleId: recommendManhuaCameraAngleFromText(current.cameraZh).id } : {}),
    }));
    current = undefined;
  };
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    const header = multilineShotHeader(line);
    if (header) {
      flush();
      headerCount++;
      current = { ...header, lines: [] };
    } else if (/^(?:#{1,6}\s*)?(?:[-*•]\s+)?(?:\d{1,3}\s*[.、:：)]\s*)?\*{0,2}(?:镜头|镜)\s*\d{1,3}(?:\s*[（(][^）)]*[）)])?\s*[｜|]/.test(line)) {
      // 镜标题候选不是上一镜动作；任一坏标题使本组回到旧解析/段表合同。
      flush();
      invalidHeader = true;
    } else if (/^#{1,6}\s|^[-*_]{3,}$/.test(line)) {
      flush();
    } else if (current && line) current.lines.push(line);
  }
  flush();
  return !invalidHeader && rows.length === headerCount ? rows : [];
}

function enrichRowWithPerformance(row: ParsedShotRow): ParsedShotRow {
  const camNorm = normalizeManhuaShotCameraLanguage({
    cameraZh: row.cameraZh,
    actionZh: row.actionZh,
  });
  const cue = mergeManhuaPerformanceCue(
    {
      dialogueZh: row.dialogueZh,
      emotionZh: row.emotionZh,
      voiceToneZh: row.voiceToneZh,
      microExpressionZh: row.microExpressionZh,
      bodyBeatZh: row.bodyBeatZh,
    },
    `${camNorm.cameraZh} ${camNorm.actionZh}`,
  );
  return { ...row, ...camNorm, ...cue };
}

function parseShotRowsFromText(raw: string): ParsedShotRow[] {
  const section = extractManhuaStoryboardSection(String(raw || "").trim());
  if (!section) return [];

  const timed = readManhuaTimedStoryboard(section);
  if (timed.recognized) {
    // 与确认门禁读取同一份原始行；局部镜头预览仍可读取节选，整集确认另验完整性。
    return timed.rows.map(row => enrichRowWithPerformance({
      index: row.index,
      cameraZh: row.cameraZh,
      actionZh: row.actionZh,
      ...(row.soundZh?.trim() ? { soundZh: row.soundZh.trim() } : {}),
      durationSec:
        Number.isFinite(row.endSec - row.startSec) && row.endSec > row.startSec
          ? row.endSec - row.startSec : undefined,
      ...(row.segmentBreakBefore ? { segmentBreakBefore: true } : {}),
      dialogueZh:
        /^(?:[-—–]+|无|无对白)$/.test(row.dialogueZh) ||
        /^(?:闪回)?字幕\s*[:：]/.test(row.dialogueZh)
          ? undefined : row.dialogueZh,
    }));
  }

  const multiline = parseMultilineShotBlocks(section);
  if (multiline.length) return multiline;

  const lines = section
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const byIndex = new Map<number, ParsedShotRow>();

  for (const line of lines) {
    if (/^\|?\s*[-:| ]+\s*\|?\s*$/.test(line)) continue;
    if (/镜号|景别|内容|镜头/.test(line) && /\|\s*镜|\|\s*景|\|\s*内/.test(line)) continue;

    // Markdown 表：| 1 | 近景 | 女主推门 | 或加台词/情绪列
    const table = line.match(
      /^\|\s*(\d{1,2})\s*\|\s*([^|]*)\|\s*([^|]*)\|(?:\s*([^|]*)\|)?(?:\s*([^|]*)\|)?(?:\s*([^|]*)\|)?(?:\s*([^|]*)\|)?(?:\s*([^|]*)\|)?/,
    );
    if (table?.[1] && table[3]) {
      const index = Math.max(1, parseInt(table[1], 10));
      const readCell = (index: number) => String(table[index] || "").trim().replace(/<br\s*\/?\s*>/gi, "\n").replace(/&#124;/g, "|").replace(/&amp;/g, "&");
      const cameraCell = readCell(2);
      const actionCell = readCell(3);
      const dialogueCell = readCell(4);
      const emotionCell = readCell(5);
      if (looksLikeEnglishMotionOnly(actionCell)) continue;
      const split = splitCameraAndAction(
        cameraCell && actionCell ? `${cameraCell}：${actionCell}` : actionCell || cameraCell,
      );
      byIndex.set(
        index,
        enrichRowWithPerformance({
          index,
          cameraZh: split.cameraZh || cameraCell || "",
          actionZh: split.actionZh || actionCell,
          dialogueZh: dialogueCell.replace(/^[「『"“]|[」』"”]$/g, ""),
          emotionZh: emotionCell,
          microExpressionZh: readCell(6) || undefined,
          voiceToneZh: readCell(7) || undefined,
          durationSec: Number(readCell(8)) > 0 ? Number(readCell(8)) : undefined,
        }),
      );
      continue;
    }

    const numbered = line.match(
      /^(?:[-*•]\s*)?(?:分镜|镜头|节拍|Shot|SHOT)?\s*(\d{1,2})\s*[:：、.\)\]】]\s*(.+)$/i,
    );
    if (numbered?.[1] && numbered[2]) {
      const index = Math.max(1, parseInt(numbered[1], 10));
      const body = numbered[2].trim();
      if (looksLikeEnglishMotionOnly(body)) continue;
      if (body.length < 2) continue;
      const split = splitCameraAndAction(body);
      byIndex.set(
        index,
        enrichRowWithPerformance({
          index,
          cameraZh: split.cameraZh,
          actionZh: split.actionZh,
        }),
      );
    }
  }

  return Array.from(byIndex.values())
    .sort((a, b) => a.index - b.index);
}

/** 从节拍 / 反推正文拆出多镜；失败则回落为「6 段 × 3 静帧」骨架 */
export function parseWorkbenchShotsFromText(raw: string | undefined | null): ManhuaWorkbenchShot[] {
  return parseWorkbenchShotsFromTextResult(raw).shots;
}

/** 仅附加来源标识；占位判据与镜头内容仍沿用原解析流程。 */
export function parseWorkbenchShotsFromTextResult(raw: string | undefined | null): {
  shots: ManhuaWorkbenchShot[];
  isFallback: boolean;
} {
  const text = String(raw || "").trim();
  if (!text) return { shots: defaultWorkbenchShots(), isFallback: true };

  const rows = parseShotRowsFromText(text);
  if (!rows.length || (rows.length < 2 && !hasExplicitManhuaShotBlocks(text) && !/^\|\s*镜号\s*\|/m.test(text))) return { shots: defaultWorkbenchShots(text.slice(0, 180)), isFallback: true };

  // 重新编号为 1..n；有原稿秒位则保留，无秒位的旧表仍使用 0 占位。
  const shots = rows.map((row, i) => ({
    index: i + 1,
    durationSec: row.durationSec || 0,
    ...(row.segmentBreakBefore ? { segmentBreakBefore: true } : {}),
    cameraZh: row.cameraZh || DEFAULT_CAMERAS[i % DEFAULT_CAMERAS.length]!,
    ...(row.cameraAngleId ? { cameraAngleId: row.cameraAngleId } : {}),
    // 动作参与静帧、角色匹配、成片和修订身份；展示长度不能静默裁掉生产正文。
    actionZh: row.actionZh,
    ...(row.soundZh?.trim() ? { soundZh: row.soundZh.trim() } : {}),
    dialogueZh: row.dialogueZh || undefined,
    emotionZh: row.emotionZh || undefined,
    voiceToneZh: row.voiceToneZh || undefined,
    microExpressionZh: row.microExpressionZh || undefined,
  }));
  return { shots, isFallback: false };
}

export function defaultWorkbenchShots(seedAction?: string): ManhuaWorkbenchShot[] {
  const base = String(seedAction || "").trim();
  /**
   * 只有拿到真种子（反推/节拍原文）才写进动作；没有就留短占位，
   * 成片路径会用 scrubManhuaWorkbenchShotSlop + 可拍表表演/对白盖掉。
   * 禁止再灌「写清空间纵深」「别逼我」——那两句已经进过线上成片提示词。
   */
  const beatSeeds = base
    ? [
        `开场交代：${base.slice(0, 80)}`,
        `人物互动：${base.slice(0, 60)}`,
        `冲突转折：${base.slice(0, 60)}`,
        `收束留钩：${base.slice(0, 60)}`,
      ]
    : ["落实本镜人物站位与动作", "落实本镜人物互动与道具", "落实本镜冲突动作", "落实本镜收束动作"];
  const roleByInSeg = ["start", "key_action", "edit_out", "bridge"] as const;
  const total = MANHUA_SEGMENT_DEFAULT * MANHUA_KEYARTS_PER_SEGMENT_MIN;
  return Array.from({ length: total }, (_, i) => {
    const seg = Math.floor(i / MANHUA_KEYARTS_PER_SEGMENT_MIN) + 1;
    const inSeg = (i % MANHUA_KEYARTS_PER_SEGMENT_MIN) + 1;
    const role = roleByInSeg[inSeg - 1] || "key_action";
    return {
      index: i + 1,
      durationSec: 0,
      cameraZh: DEFAULT_CAMERAS[i % DEFAULT_CAMERAS.length]!,
      actionZh: beatSeeds[(seg - 1) % beatSeeds.length]!,
      // 对白只来自可拍表/反推真句；默认骨架不再塞假台词
      dialogueZh: undefined,
      keyframeRole: role,
    };
  });
}

function splitDurations(totalSec: number, n: number): number[] {
  if (n <= 0) return [];
  if (n === 1) return [totalSec];
  const base = Math.floor((totalSec * 10) / n) / 10;
  const out = Array.from({ length: n }, () => base);
  let sum = out.reduce((a, b) => a + b, 0);
  out[out.length - 1] = Math.round((out[out.length - 1]! + (totalSec - sum)) * 10) / 10;
  return out;
}

export function workbenchShotTotalSec(
  shots: ManhuaWorkbenchShot[],
  videoModel?: string | null,
): number {
  const segs = groupShotsIntoSegments(shots, { videoModel });
  return Math.round(segs.reduce((s, x) => s + x.durationSec, 0) * 10) / 10;
}

/** 从场面文案推断同框人数（用于静帧硬锁） */
export function inferWorkbenchShotCastCount(actionZh: string): number {
  const t = String(actionZh || "");
  if (/群像|众人|一群|多名|围观|弟子们/.test(t)) return 3;
  if (/三人|三人对/.test(t)) return 3;
  if (
    /两人|双人|男女|对视|对峙|交锋|对决|递.+给|并肩|同框|并肩而立|主仆|夫妻|母女|父子|兄妹|姐妹|师徒|宾主|一旁/.test(
      t,
    )
  ) {
    return 2;
  }
  return 1;
}

/** 静帧禁字：避免设定卡/字幕污染后续质检（中文硬锁，写入 keyart prompt） */
export const MANHUA_KEYART_NO_TEXT_LOCK =
  "禁字硬锁：画面必须是纯视觉电影静帧，零可读文字。禁止字幕、对白气泡、旁白条、水印、Logo、姓名条、设定卡多格、UI 文案、标题大字、镜号数字、印章题跋；对白/旁白只作表演依据，绝不能烧进画面；工牌/手机/文件/霓虹仅几何光斑或完全模糊不可辨认字形。";

/** 生图最终英文提示词追加（模型对英文 negative 更听话） */
export const MANHUA_KEYART_NO_TEXT_EN =
  "STRICT NO TEXT: pure cinematic still only. Zero readable letters, Chinese characters, numbers, subtitles, captions, speech bubbles, logos, watermarks, nameplates, UI panels, title cards, or signage glyphs. Any dialogue is acting direction only — never painted on the image. Screens/badges/papers = blank glow or illegible blur only.";

/**
 * 角色定妆 / 场景空镜：禁字硬锁（与关键静帧同级）。
 * 软建议实测仍会出现海报书法/标题大字；题材与动机只作隐藏说明，不得烧进画面。
 */
export const MANHUA_ASSET_SHEET_SOFT_NO_TEXT_ZH = MANHUA_KEYART_NO_TEXT_LOCK;

export const MANHUA_ASSET_SHEET_SOFT_NO_TEXT_EN = MANHUA_KEYART_NO_TEXT_EN;
/** 写入静帧 prompt：本镜场面必须带场景/道具/服装配合 */
export function formatWorkbenchShotInjectBlock(shot: ManhuaWorkbenchShot): string {
  const camNorm = normalizeManhuaShotCameraLanguage({
    cameraZh: shot.cameraZh,
    actionZh: shot.actionZh,
  });
  const camera = camNorm.cameraZh;
  /** 静帧动作行去掉「」台词字面，防对白漏进生图 */
  const action = stripQuotedDialogueFromAction(camNorm.actionZh);
  const framingLock = /全景|远景/.test(camera)
    ? "景别硬锁：全景/远景；人物必须全身入画，并清楚展示环境纵深与人物空间关系，禁止裁到腰部或大腿。"
    : /中近景/.test(camera)
      ? "景别硬锁：中近景；主体以胸部以上为主，保留动作方向，禁止退回普通半身中景。"
      : /特写|大特写/.test(camera)
        ? "景别硬锁：特写；面部表情或关键道具必须占画面主体，禁止生成半身或全身中景。"
        : /中景|中全景/.test(camera)
          ? "景别硬锁：中景；人物动作与关系清楚可读；若指定三分构图，主体必须落在三分线交点，禁止中心对称海报构图。"
          : /近景/.test(camera)
            ? "景别硬锁：近景；肩部以上为主，表情与视线方向可读。"
            : /双人/.test(camera)
              ? "景别硬锁：双人镜头；两人同框、关系轴线清楚，禁止裁成单人肖像。"
              : "";
  const castCount = inferWorkbenchShotCastCount(shot.actionZh);
  const castLock =
    castCount >= 3
      ? "人数硬锁：本镜为群像/多人场面，须同框出现三位及以上可读人物，禁止只画单人半身定妆像。"
      : castCount >= 2
        ? "人数硬锁：本镜为双人/关系场面，须同框出现至少两名身份可辨的人物（含对视、对峙、递接、并肩），禁止只保留单人肖像或单人特写糊弄。"
        : "人数提示：若分镜动作涉及第二人，必须同框画出，不得省略成单人空镜肖像。";
  const sceneShiftHint = /切到|转场|外景|内景|门外|窗|殿|庙|街|台/.test(action)
    ? "场景变换：若动作含空间跳转，画面须交代前后景或门窗过渡，禁止无因跳切空棚。"
    : "";
  const weatherShiftHint = /雨|雪|风|雷|乌云|晴转|骤雨|湿|水花|火把熄|天色/.test(
    `${action} ${camera}`,
  )
    ? "天气/氛围突变：本镜须画出「正在变化」的中介状态（雨丝初落、云影压暗、湿石反光等），禁止上一状态已结束却无过渡。"
    : "";
  const fightShiftHint = /打斗|对打|格挡|挥拳|拔刀|夺|推开|撞开|追逐|扭打|爆发/.test(action)
    ? "戏种跳变：若由对白转入剧烈动作，须保留引爆瞬间（伸手、夺物、贴墙、被打断的半句口型），禁止无预兆开打。"
    : "";
  const interactionHint =
    castCount >= 2
      ? "人物互动：同框双方须有可读关系轴线（对视/递接/推挡/逼近/退让），禁止第二人只当背景板。"
      : "";
  const performance = formatManhuaPerformanceInjectBlock(
    mergeManhuaPerformanceCue(
      {
        dialogueZh: shot.dialogueZh,
        emotionZh: shot.emotionZh,
        voiceToneZh: shot.voiceToneZh,
        microExpressionZh: shot.microExpressionZh,
      },
      // 表演字段仍可用原台词推口型开合；注入块本身不会写出字面
      String(shot.actionZh || camNorm.actionZh),
    ),
    { stage: "key_art", shotIndex: shot.index },
  );
  const camMove = formatRecommendedCameraMoveLine(`${camera} ${action}`);
  const angleEntry =
    getManhuaCameraAngle(shot.cameraAngleId) ||
    recommendManhuaCameraAngleFromText(`${camera} ${action} ${shot.emotionZh || ""}`);
  const camAngle = formatManhuaCameraAngleLine(angleEntry);
  const propHint = /递|夺|握|亮出|翻开|佩|玉|簪|扇|信|腰牌|刀|剑|扣/.test(action)
    ? "道具入画：本镜须让关键道具占据可读落点（手持/递接/特写），禁止只写在文案里却不画进画面。"
    : "道具入画：若本集已点选道具，本镜尽量出现一次可读交互或环境落点。";
  const roleLabel =
    shot.keyframeRole === "start"
      ? "起幅"
      : shot.keyframeRole === "key_action"
        ? "戏核"
        : shot.keyframeRole === "edit_out"
          ? "落幅"
          : shot.keyframeRole === "bridge"
            ? "桥接"
            : "";
  return [
    `【分镜 ${shot.index}·静帧${roleLabel ? `·${roleLabel}` : ""}】`,
    camera ? `运镜（镜头运动，勿与人物动作混写；写清起幅→落幅）：${camera}` : "运镜：承接上镜构图做可读微动",
    camAngle,
    camMove,
    framingLock,
    action
      ? `动作轨迹（可多拍：谁、从哪到哪、起止姿态、接触点）：${action}`
      : "动作轨迹：落实本镜关键表演，可写动作链；须有方向与起止",
    sceneShiftHint,
    weatherShiftHint,
    fightShiftHint,
    interactionHint,
    "场景渲染：交代内外/日夜/天气状态与纵深（前景·中景·远景）；材质光色承接上镜；突变须有中介，禁止无因跳棚。",
    propHint,
    castLock,
    performance,
    "光线硬锁：必须落实本镜动作描述中的具体光向、冷暖与明暗关系；禁止套用统一的暖背景加轮廓光模板。",
    "必须画出本镜人物、场景与点选道具的配合；服装连续与题材时代一致；禁止空镜或错时代穿戴。",
    "连续硬锁：与上镜/设定卡同一张脸、同一套服装、同一场景材质；禁止换脸换装跳棚。",
    shot.stateNoteZh ? `角色状态硬锁（只加不减，不得修复/美化）：${shot.stateNoteZh}` : "",
    "对白硬锁：静帧不写台词字面；只表现为口型、表情与肢体，禁止任何字形出现在画面中。",
    MANHUA_KEYART_NO_TEXT_LOCK,
    shot.keyframeRole
      ? formatManhuaKeyframeImage2Prompt({ shot })
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** 默认骨架灌进秒轴的假对白——有真台词时必须让位，不能占住镜位 */
const MANHUA_WORKBENCH_DIALOGUE_SLOP = new Set([
  "你到底想怎样？",
  "把东西交出来。",
  "……你早就知道了？",
  "别逼我。",
  "这不是你的了。",
  "跟我走。",
]);

/**
 * 默认骨架 / 解析失败时灌进 actionZh 的模板废话。
 * 单独看像导戏，进秒轴就是「写清空间纵深与起幅机位」这种空话。
 */
const MANHUA_WORKBENCH_ACTION_SLOP_RE =
  /写清空间纵深|承接上镜落点|推进动作轨迹与关系变化|开场建立场景纵深|种下一段空间[/／]道具线索|关键道具可读交互|人物进场，情绪与关系落点|第\d+段起幅|第\d+段戏核|第\d+段落幅/;

export function isManhuaWorkbenchDialogueSlop(dialogueZh?: string | null): boolean {
  const d = String(dialogueZh || "").trim();
  return Boolean(d) && MANHUA_WORKBENCH_DIALOGUE_SLOP.has(d);
}

export function isManhuaWorkbenchActionSlop(actionZh?: string | null): boolean {
  const a = String(actionZh || "").trim();
  if (!a) return true;
  return MANHUA_WORKBENCH_ACTION_SLOP_RE.test(a);
}

/**
 * 成片灌秒轴前清掉默认骨架废话：假对白清空让真台词灌入；
 * 模板动作改成可拍表表演/意图/场景落点，禁止「写清空间纵深」进引擎。
 */
export function scrubManhuaWorkbenchShotSlop(
  shots: ManhuaWorkbenchShot[],
  opts?: {
    performanceZh?: string | null;
    intentZh?: string | null;
    sceneHintZh?: string | null;
  },
): ManhuaWorkbenchShot[] {
  const list = Array.isArray(shots) ? shots : [];
  if (!list.length) return list;
  const perf = String(opts?.performanceZh || "")
    .split(/[；;。\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4);
  const intent = String(opts?.intentZh || "").trim();
  const scene = String(opts?.sceneHintZh || "").trim();
  return list.map((s, i) => {
    let dialogueZh = String(s.dialogueZh || "").trim() || undefined;
    if (dialogueZh && isManhuaWorkbenchDialogueSlop(dialogueZh)) {
      dialogueZh = undefined;
    }
    let actionZh = String(s.actionZh || "").trim();
    if (isManhuaWorkbenchActionSlop(actionZh)) {
      const fromPerf = perf[i] || perf[0] || "";
      actionZh =
        fromPerf ||
        (intent ? `落实本段意图：${intent.slice(0, 48)}` : "") ||
        (scene ? `在${scene}推进本镜动作与站位` : "") ||
        "落实本镜人物动作与道具交互";
    }
    return { ...s, dialogueZh, actionZh };
  });
}

/**
 * 可拍表对白句灌进缺 dialogueZh 的 shots（输出仍走 formatManhuaLockedDialogueLine）。
 */
export function hydrateWorkbenchShotsWithSegmentDialogue(
  shots: ManhuaWorkbenchShot[],
  dialogueLines?: string[] | null,
  performanceZh?: string | null,
  opts?: {
    /** 姓名 → @角色N（来自本段真锁资产，禁止瞎挂库序） */
    speakerTagByNameZh?: Record<string, string> | null;
  },
): ManhuaWorkbenchShot[] {
  const list = Array.isArray(shots) ? shots : [];
  const tagByName = opts?.speakerTagByNameZh || {};
  // 姓名属于说话人身份，不是可丢弃的台词装饰；逐句映射，不能把多人绑到首人。
  const retainDialogueIdentity = (line: string) => {
    const cues = parseManhuaDialogueCues(line);
    if (!cues.some(cue => cue.speakerAtTag)) return stripManhuaSpeakerAtPrefix(line);
    return cues.map(cue => {
      const identity = tagByName[cue.speakerAtTag] || cue.speakerAtTag;
      return identity ? `${identity}：「${cue.dialogueZh}」` : cue.dialogueZh;
    }).join("；");
  };
  const resolveSpeakerTag = (
    line: string,
    actionZh: string,
    fallback: string,
    speakerNameZh?: string,
  ) => {
    const fromLineAt = extractManhuaSpeakerAtTag(line);
    if (fromLineAt) return fromLineAt;
    const name =
      line.match(/^([\u4e00-\u9fff·A-Za-z]{1,12})\s*[：:]\s*[「『"“]/)?.[1] ||
      line.match(/^([\u4e00-\u9fff·A-Za-z]{1,12})\s*[「『"“]/)?.[1] ||
      "";
    const n = String(speakerNameZh || name || "").trim();
    if (n && tagByName[n]) return tagByName[n];
    for (const [k, tag] of Object.entries(tagByName)) {
      if (k.length >= 2 && (line.includes(k) || actionZh.includes(k))) return tag;
    }
    return extractManhuaSpeakerAtTag(actionZh, fallback);
  };
  const lines = (dialogueLines || [])
    .map((d) => String(d || "").trim())
    .filter((d) => d.length >= 1);
  if (!list.length) return list;
  const perf = extractManhuaPerformanceCue(performanceZh || "");
  const hydrated = list.map((s, shotOffset) => {
    const fromAction = extractManhuaPerformanceCue(s.actionZh);
    if (s.dialogueSuppressed) {
      return { ...s, dialogueZh: undefined, additionalDialogueCues: [] };
    }
    const existing =
      String(s.dialogueZh || "").trim() || fromAction.dialogueZh;
    if (existing) {
      const speakerAtTag = resolveSpeakerTag(
        existing,
        String(s.actionZh || ""),
        fromAction.speakerAtTag || "",
        s.dialogueSpeakerNameZh,
      );
      const dialogueZh = retainDialogueIdentity(existing);
      if (!speakerAtTag || /@角色\d+/.test(s.actionZh || "")) {
        return { ...s, dialogueZh: dialogueZh || existing };
      }
      return {
        ...s,
        dialogueZh: dialogueZh || existing,
        actionZh: `${speakerAtTag} ${String(s.actionZh || "").trim()}`.trim(),
      };
    }
    // 可拍表对白按镜位顺序对应：第 N 句只补第 N 镜。若用户已覆盖本镜台词，
    // 原可拍表的第 N 句必须让位，不能把它右移到下一镜重新出现。
    const line = lines[shotOffset];
    if (!line) return s;
    const speakerAtTag = resolveSpeakerTag(
      line,
      String(s.actionZh || ""),
      fromAction.speakerAtTag || "",
    );
    const dialogueOnly = retainDialogueIdentity(line);
    return {
      ...s,
      dialogueZh: dialogueOnly || stripManhuaSpeakerAtPrefix(line),
      emotionZh: String(s.emotionZh || perf.emotionZh || fromAction.emotionZh || "").trim() || undefined,
      microExpressionZh:
        String(
          s.microExpressionZh ||
            perf.microExpressionZh ||
            fromAction.microExpressionZh ||
            "",
        ).trim() || undefined,
      voiceToneZh:
        String(s.voiceToneZh || perf.voiceToneZh || fromAction.voiceToneZh || "").trim() ||
        undefined,
      // 说话人写进动作行前缀，供秒轴 extractManhuaSpeakerAtTag
      actionZh: speakerAtTag && !/@角色\d+/.test(s.actionZh || "")
        ? `${speakerAtTag} ${String(s.actionZh || "").trim()}`.trim()
        : s.actionZh,
    };
  });
  const extraLines = lines.slice(list.length);
  if (!extraLines.length) return hydrated;
  const tailIndex = hydrated.length - 1;
  const tail = hydrated[tailIndex]!;
  if (tail.dialogueSuppressed) return hydrated;
  const fromAction = extractManhuaPerformanceCue(tail.actionZh);
  const additionalDialogueCues = extraLines.map((line) => {
    const speakerAtTag = resolveSpeakerTag(
      line,
      String(tail.actionZh || ""),
      fromAction.speakerAtTag || "",
    );
    const speakerNameZh = String(
      line.match(/^([\u4e00-\u9fff·A-Za-z]{1,12})\s*[：:]\s*[「『"“]/)?.[1] || "",
    ).trim();
    const dialogueZh = retainDialogueIdentity(line);
    return {
      dialogueZh,
      ...(speakerAtTag ? { speakerAtTag } : {}),
      ...(speakerNameZh ? { speakerNameZh } : {}),
    };
  });
  hydrated[tailIndex] = {
    ...tail,
    // 这些 cue 由同一份段对白派生；重编译时替换而不是再追加，避免重跑越叠越多。
    additionalDialogueCues,
  };
  return hydrated;
}

/** 写入单镜成片 prompt（兼容旧「一镜一片」）；新路径用 formatWorkbenchSegmentClipInjectBlock */
export function formatWorkbenchClipInjectBlock(shot: ManhuaWorkbenchShot): string {
  const action = String(shot.actionZh || "").trim() || "落实本镜节拍中的关键动作与道具交互";
  const camera = String(shot.cameraZh || "").trim() || "承接首镜构图做可读微动";
  return formatWorkbenchSegmentClipInjectBlock({
    segmentIndex: resolveSegmentIndexFromShotIndex(shot.index),
    durationSec:
      typeof shot.durationSec === "number" && shot.durationSec > 0
        ? shot.durationSec
        : manhuaSegmentDurationSec(MANHUA_FACTORY_DEFAULT_VIDEO_MODEL),
    shots: [{ ...shot, cameraZh: camera, actionZh: action }],
  });
}

/**
 * 一段一条成片：按秒排场/运镜/动作/表情情绪/对白/衔接。
 * 垫图锁 / @编号对照 / 画风一行由 ensure 另挂；光学 mm/快门出片时引擎侧转换。
 * 禁止防火墙/古风板/上游全文灌水；不加硬字数截断。
 */
export function formatWorkbenchSegmentClipInjectBlock(input: {
  segmentIndex: number;
  /** 全集段数，用于秒轴节拍功能判弧位（缺省按 segmentIndex 兜底） */
  totalSegments?: number;
  durationSec: number;
  shots: ManhuaWorkbenchShot[];
  cameraZh?: string;
  actionZh?: string;
  /** 本段场景名（地点），写入段头与【场景锁】 */
  sceneHintZh?: string;
  /** 场景补充说明（陈设/天气/空间），可与 sceneHint 合并 */
  sceneDetailZh?: string;
  paletteZh?: string;
  lightingCameraZh?: string;
  /** 本段场景资产 tag，如 @场景1 */
  sceneTag?: string;
  intentZh?: string;
  alreadyHappenedZh?: string;
  reservedForLaterZh?: string;
  referenceDutyBlock?: string;
  /** 可拍表对白句：shots 缺 dialogueZh 时灌入 */
  segmentDialogueLines?: string[] | null;
  /** 可拍表表演行：灌对白时补情绪/微表情 */
  segmentPerformanceZh?: string | null;
  /** 姓名 → @角色N，对白挂真说话人 */
  speakerTagByNameZh?: Record<string, string> | null;
  /**
   * 0919 本段戏核：由剧情情绪分析投影出的一行中文（情绪目的 + 人物动机/阻力/选择）。
   * 空串或缺省＝没做分析，**一个字都不注入** —— 与导演法典缺省时同一规矩，
   * 不给默认情绪，免得模型对着编造的目的演。
   */
  storyEmotionLineZh?: string | null;
}): string {
  const seg = Math.max(1, Math.floor(input.segmentIndex));
  const dur =
    typeof input.durationSec === "number" && input.durationSec > 0
      ? Math.round(input.durationSec * 10) / 10
      : manhuaSegmentDurationSec(MANHUA_FACTORY_DEFAULT_VIDEO_MODEL);
  const shots = hydrateWorkbenchShotsWithSegmentDialogue(
    input.shots,
    input.segmentDialogueLines,
    input.segmentPerformanceZh,
    { speakerTagByNameZh: input.speakerTagByNameZh },
  );
  const scene = String(input.sceneHintZh || "").trim();
  const palette = String(input.paletteZh || "").trim();
  const lighting = String(input.lightingCameraZh || "").trim();
  const headBoard = formatManhuaClipSceneLightBoard({
    segmentIndex: seg,
    durationSec: dur,
    sceneHintZh: scene,
    sceneDetailZh: input.sceneDetailZh,
    paletteZh: palette,
    lightingCameraZh: lighting,
    sceneTag: input.sceneTag,
  });
  const timeline = formatManhuaDialogueTimelineBlock(shots, dur, {
    segmentIndex: seg,
    totalSegments: input.totalSegments,
    intentZh: input.intentZh,
    sceneHintZh: scene,
    lightingCameraZh: lighting,
    paletteZh: palette,
  });
  // 复用镜头秒轴，只增独立声音旁轨；不能塞入对白/TTS或静帧动作。
  const soundWindows = buildManhuaDialogueTimelineBeats(shots, dur);
  const soundLines = shots.flatMap((shot, index) => {
    const sound = String(shot.soundZh || "").trim();
    if (!sound) return [];
    const window = soundWindows[index];
    if (!window) return [];
    const sourceWindow = typeof shot.sourceDurationSec === "number"
      ? `（原镜内${shot.sourceOffsetSec ?? 0}–${Math.round(((shot.sourceOffsetSec ?? 0) + shot.durationSec) * 1e6) / 1e6}秒／总长${shot.sourceDurationSec}秒；以下为原镜整体声音上下文，仅在本窗口实际发生的事件处触发，持续声承接，不得每窗从头重复瞬态音效）`
      : "";
    return [`镜${shot.index}，本段${Math.round(window.startSec * 1e6) / 1e6}–${Math.round(window.endSec * 1e6) / 1e6}秒${sourceWindow}：${sound}`];
  });
  const soundBlock = soundLines.length
    ? ["【原稿声音指示】以下仅为音效、环境声或配乐指示，不作为人物台词朗读，不烧成字幕；只在当前镜实际发生的事件处触发，不重复已经发生的瞬态音效，持续声音按画面承接并避让对白。", ...soundLines].join("\n")
    : "";
  const continuation = shots
    .filter((shot) => typeof shot.sourceDurationSec === "number")
    .map((shot) => {
      const start = shot.sourceOffsetSec ?? 0;
      const end = Math.round((start + shot.durationSec) * 1e6) / 1e6;
      return `原镜${shot.index}连续窗口：原镜内${start}–${end}秒／总长${shot.sourceDurationSec}秒。同一长镜连续生成，非剪辑切镜；只推进本窗口，承接上一窗口末态，不重复已完成动作；原镜动作描述仅作为全程上下文。${shot.continuation ? "前段已说对白不重复。" : ""}`;
    }).join("\n");
  const sourceDuration = Math.round(shots.reduce((sum, shot) => sum + shot.durationSec, 0) * 1e6) / 1e6;
  const tailHold = sourceDuration > 0 && sourceDuration < dur
    ? `原稿动作与对白在${sourceDuration}秒结束；${sourceDuration}–${dur}秒仅保持末态留白，不增加动作或台词，此尾部将按原稿时长裁去。`
    : "";
  // 戏核放在段头之后、秒轴之前：先说这一段要达成什么，再说逐秒怎么拍。
  // 缺省不写这一块，旧项目的提示词逐字节不变。
  const storyCore = String(input.storyEmotionLineZh || "").trim();
  const storyCoreBlock = storyCore ? `【本段戏核】${storyCore}` : "";
  // 段头场景锁 + 光影氛围 + 秒轴（动作/运镜轨迹/景别）；资产/@Image 由 ensure 挂
  return stripManhuaClipForbiddenBoards(
    normalizeManhuaPromptSeconds(stripManhuaPromptSlop([headBoard, storyCoreBlock, continuation, timeline, soundBlock, tailHold].filter(Boolean).join("\n"))),
  );
}

/** 从 keyart / clip 节点 id 或静帧 prompt 解析分镜号（默认 1） */
export function resolveKeyartShotIndex(blockId: string, prompt?: string | null): number {
  const fromId = String(blockId || "").match(/-s(\d{2,})(?:-|$)/);
  if (fromId?.[1]) return Math.max(1, parseInt(fromId[1], 10));
  const fromPrompt = String(prompt || "").match(/【分镜\s*(\d+)/);
  if (fromPrompt?.[1]) return Math.max(1, parseInt(fromPrompt[1], 10));
  // 无镜号后缀的本集主 keyart/clip 视为第 1 镜
  if (/^(keyart|clip)-e\d{2}-/i.test(String(blockId || ""))) return 1;
  if (/^(keyart|clip)-[a-z0-9]+$/i.test(String(blockId || ""))) return 1;
  return 1;
}

/** 从 clip id 解析段号（可为全集连续 g13+）：优先 -gNN；旧 -sNN 视为段号；否则由镜号映射 */
export function resolveClipSegmentIndex(blockId: string, prompt?: string | null): number {
  const fromG = String(blockId || "").match(/-g(\d{2,})(?:-|$)/i);
  if (fromG?.[1]) return Math.max(1, parseInt(fromG[1], 10));
  const fromPrompt = String(prompt || "").match(/【第\s*(\d+)\s*段/);
  if (fromPrompt?.[1]) return Math.max(1, parseInt(fromPrompt[1], 10));
  // 旧 clip-eXX-sNN：一镜一片时代，sNN ≈ 段号
  const fromS = String(blockId || "").match(/-s(\d{2,})(?:-|$)/);
  if (fromS?.[1] && String(blockId || "").startsWith("clip-")) {
    return Math.max(1, parseInt(fromS[1], 10));
  }
  return resolveSegmentIndexFromShotIndex(resolveKeyartShotIndex(blockId, prompt));
}

/** clip 段号 → 本集内段号（兼容旧每集 g01 重计） */
export function resolveClipLocalSegmentIndex(
  blockId: string,
  prompt: string | null | undefined,
  episodeIndex: number,
  segmentsPerEpisode: number = MANHUA_SEGMENT_DEFAULT,
): number {
  if (/-g\d+-auto(?:-|$)/i.test(blockId)) return resolveClipSegmentIndex(blockId, prompt);
  return manhuaLocalSegmentIndex(
    resolveClipSegmentIndex(blockId, prompt),
    episodeIndex,
    segmentsPerEpisode,
  );
}

/** 片段成片：兼容旧调用；新逻辑请用 resolveClipSegmentIndex */
export const resolveClipShotIndex = resolveKeyartShotIndex;

export type WorkbenchShotAssetMount = {
  /** matched=分镜文案点名；default=回落本集全套 */
  mode: "matched" | "default";
  characterIds: string[];
  ancientArchetypeIds: string[];
  propIds: string[];
  expectedCastCount: number;
};

/**
 * 按当前片段文案推断左栏「本片段挂载」：点名角色/道具优先；点不到则回落本集资产。
 */
export function resolveWorkbenchShotAssetMount(input: {
  actionZh?: string | null;
  cameraZh?: string | null;
  keyartPrompt?: string | null;
  characters: Array<{ id: string; nameZh: string }>;
  archetypes?: Array<{ id: string; nameZh: string }>;
  props?: Array<{ id: string; nameZh: string }>;
}): WorkbenchShotAssetMount {
  const hay = [
    String(input.actionZh || ""),
    String(input.cameraZh || ""),
    String(input.keyartPrompt || ""),
  ]
    .join("\n")
    .trim();
  const expectedCastCount = inferWorkbenchShotCastCount(input.actionZh || "");
  const characters = input.characters || [];
  const archetypes = input.archetypes || [];
  const props = input.props || [];

  const hitChar = characters
    .filter((c) => c.nameZh && c.nameZh.length >= 2 && hay.includes(c.nameZh))
    .map((c) => c.id);
  const hitArch = archetypes
    .filter((a) => a.nameZh && a.nameZh.length >= 2 && hay.includes(a.nameZh))
    .map((a) => a.id);
  const hitProp = props
    .filter((p) => p.nameZh && p.nameZh.length >= 2 && hay.includes(p.nameZh))
    .map((p) => p.id);

  // 角色名未点到时，用 女主/男主 等角色词做软匹配（按库序取前 N）
  let softChar = hitChar;
  let softArch = hitArch;
  if (!softChar.length && !softArch.length && hay) {
    const want = Math.max(1, expectedCastCount);
    if (/女主|男主|男女|双人|两人|对视|对峙/.test(hay)) {
      softChar = characters.slice(0, Math.min(want, characters.length)).map((c) => c.id);
      if (softChar.length < want) {
        softArch = archetypes
          .slice(0, Math.min(want - softChar.length, archetypes.length))
          .map((a) => a.id);
      }
    }
  }

  const matched = softChar.length + softArch.length > 0 || hitProp.length > 0;
  if (!matched) {
    return {
      mode: "default",
      characterIds: characters.map((c) => c.id),
      ancientArchetypeIds: archetypes.map((a) => a.id),
      // 角色可回落本集；道具不行——没点名就不挂，避免全家道具进成片
      propIds: [],
      expectedCastCount,
    };
  }

  return {
    mode: "matched",
    characterIds: softChar.length ? softChar : characters.map((c) => c.id),
    ancientArchetypeIds: softArch,
    // 点不到道具就空着，禁止回落本集全套（否则成片硬绑全家道具）
    propIds: hitProp,
    expectedCastCount,
  };
}
