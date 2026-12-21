/**
 * 镜级中间表示(IR)——防废片编译器的锚。
 * 口径:镜数与镜时长由剧本节拍定,不由引擎定;段是装箱产物。
 * 引擎中立 IR 单镜上限 15s;超过必须上游拆镜,禁止静默钳制
 * (否则 TTS 秒位与 BGM 总时长随引擎漂移)。
 */
import {
  CANVAS_VIDEO_MODEL_HAILUO_H3,
  HAILUO_REFERENCE_MAX,
} from "./hailuoOpenRouterModels.js";
import {
  SEEDANCE_25_REFERENCE_MAX,
  SEEDANCE_REFERENCE_MAX,
} from "./seedanceOpenRouterModels.js";
import { WAN30_REFERENCE_MAX } from "./wanWavespeedModels.js";
import {
  CANVAS_VIDEO_MODEL_HAPPYWAN,
  CANVAS_VIDEO_MODEL_HAPPYWAN_PRIME,
  HAPPYWAN_DURATION,
  HAPPYWAN_PROMPT_MAX_CHARS,
  HAPPYWAN_REFERENCE_MAX,
  HAPPYWAN_REFERENCE_TOTAL_SEC_MAX,
  normalizeHappyWanVideoModel,
} from "./happyWanEvolinkModels.js";
import {
  CANVAS_VIDEO_MODEL_HAPPYHORSE_1_1,
  HAPPYHORSE_CANVAS_DURATION,
  HAPPYHORSE_REFERENCE_MAX,
} from "./happyHorseOpenRouterModels.js";

export type ShotDialogue = {
  speakerZh: string;
  textZh: string;
  emotionZh?: string;
};

export type ShotMediaRefKind = "image" | "video" | "audio";

export type ShotMediaRef = {
  kind: ShotMediaRefKind;
  /** 在同类型数组中的编号,从 1 开始 */
  n: number;
  /** 唯一职责,例如"沈曜锁脸""动作轨迹""玄璃声线" */
  roleZh: string;
  /** 对应资产 ID;格式层不直接持有 URL */
  sourceAssetId?: string;
  /** 视频、音频时长;未知时由提交适配器探测 */
  durationSec?: number;
};

export type ShotIR = {
  index: number;
  durationSec: number;
  sceneZh: string;
  actionZh: string;
  cameraZh?: string;
  microExpressionZh?: string;
  dialogue?: ShotDialogue;
  sfxZh?: string;
  mediaRefs?: ShotMediaRef[];
  /** 可选（1109 MV 秒锁窗复用）：窗标签，如「c1s13-W2」；缺省按「第N镜」。 */
  labelZh?: string;
  /** 可选：灯光与氛围（光源、明暗、色温变化）。 */
  lightingZh?: string;
  /** 可选：情绪与转折依据（落到本窗）。 */
  moodZh?: string;
  /** 可选：字幕开关文本，按 [] 输出，如「字幕关闭」。 */
  subtitleZh?: string;
};

export type EpisodeIR = {
  episodeIndex: number;
  titleZh?: string;
  styleZh?: string;
  genreZh?: string;
  shots: ShotIR[];
};

export type SegmentPlan = {
  index: number;
  durationSec: number;
  shots: ShotIR[];
};

export type CompilerEngineId =
  | "seedance-2.0-mini"
  | "seedance-2.0"
  | "seedance-2.0-fast"
  | "seedance-2.5"
  | "seedance-2.6"
  | "seedance-2.6-flash"
  | "wan-3.0"
  | typeof CANVAS_VIDEO_MODEL_HAPPYWAN
  | typeof CANVAS_VIDEO_MODEL_HAPPYWAN_PRIME
  | typeof CANVAS_VIDEO_MODEL_HAPPYHORSE_1_1
  | typeof CANVAS_VIDEO_MODEL_HAILUO_H3;

export type ReadyCompilerEngineId = CompilerEngineId;

export type CompilerDialect = "seedance" | "h3" | "wan";
export type CompilerSupportStatus = "ready" | "reserved";

export type CompilerReferenceLimits = {
  image: number;
  video: number;
  audio: number;
  total?: number;
  minVideoItemSec?: number;
  maxVideoItemSec?: number;
  maxVideoTotalSec?: number;
  minAudioItemSec?: number;
  maxAudioItemSec?: number;
  maxAudioTotalSec?: number;
};

export type CompilerEngineProfile = {
  minSegmentSec: number;
  maxSegmentSec: number;
  references: CompilerReferenceLimits;
  dialect: CompilerDialect;
  status: CompilerSupportStatus;
  /** 目标引擎提示词字符上限 */
  maxPromptChars?: number;
  /** 是否只接受整数输出时长 */
  requiresIntegerSegmentSec?: boolean;
  noteZh?: string;
};

export const COMPILER_ENGINE_LIMITS = {
  "seedance-2.0-mini": {
    minSegmentSec: 4,
    maxSegmentSec: 15,
    references: {
      image: SEEDANCE_REFERENCE_MAX.image,
      video: SEEDANCE_REFERENCE_MAX.video,
      audio: SEEDANCE_REFERENCE_MAX.audio,
    },
    dialect: "seedance",
    status: "ready",
  },
  "seedance-2.0": {
    minSegmentSec: 4,
    maxSegmentSec: 15,
    references: {
      image: SEEDANCE_REFERENCE_MAX.image,
      video: SEEDANCE_REFERENCE_MAX.video,
      audio: SEEDANCE_REFERENCE_MAX.audio,
    },
    dialect: "seedance",
    status: "ready",
  },
  "seedance-2.0-fast": {
    minSegmentSec: 4,
    maxSegmentSec: 15,
    references: {
      image: SEEDANCE_REFERENCE_MAX.image,
      video: SEEDANCE_REFERENCE_MAX.video,
      audio: SEEDANCE_REFERENCE_MAX.audio,
    },
    dialect: "seedance",
    status: "ready",
  },
  "seedance-2.5": {
    minSegmentSec: 4,
    maxSegmentSec: 30,
    references: {
      image: SEEDANCE_25_REFERENCE_MAX.image,
      video: SEEDANCE_25_REFERENCE_MAX.video,
      audio: SEEDANCE_25_REFERENCE_MAX.audio,
    },
    dialect: "seedance",
    status: "ready",
  },
  /** 2.6：EvoLink 参数文档未公布，按 2.5 同口径（4–30 秒、30/10/10）；WaveSpeed 官网同为 30/10/10 */
  "seedance-2.6": {
    minSegmentSec: 4,
    maxSegmentSec: 30,
    references: {
      image: SEEDANCE_25_REFERENCE_MAX.image,
      video: SEEDANCE_25_REFERENCE_MAX.video,
      audio: SEEDANCE_25_REFERENCE_MAX.audio,
    },
    dialect: "seedance",
    status: "ready",
  },
  /**
   * 2.6 Flash：WaveSpeed 官网写参考上限 图 10 / 视频 5 / 音频 5（同一上游模型），
   * 按这个收紧，保证主备两条通道都收得下同一份请求。
   */
  "seedance-2.6-flash": {
    minSegmentSec: 4,
    maxSegmentSec: 30,
    references: { image: 10, video: 5, audio: 5 },
    dialect: "seedance",
    status: "ready",
  },
  [CANVAS_VIDEO_MODEL_HAILUO_H3]: {
    // 画布只开放 5/10/15 秒；带参考音视频的请求走 EvoLink。
    minSegmentSec: 5,
    maxSegmentSec: 15,
    maxPromptChars: 7000,
    requiresIntegerSegmentSec: true,
    references: {
      image: HAILUO_REFERENCE_MAX.image,
      video: 3,
      audio: 3,
      total: 12,
      minVideoItemSec: 2, maxVideoItemSec: 15, maxVideoTotalSec: 15,
      minAudioItemSec: 2, maxAudioItemSec: 15, maxAudioTotalSec: 15,
    },
    dialect: "h3",
    status: "ready",
  },
  [CANVAS_VIDEO_MODEL_HAPPYHORSE_1_1]: {
    /**
     * HappyHorse 此前**没有登记编译规则**，于是 runHappyHorse 自己
     * renderManhuaClipPromptForSeedance 了一遍——预览与真正发出的串对不上
     * （0914 复审离线深比较实测）。
     *
     * 方言定为 seedance 不是新发明：生产从第一天起送出去的就是 Seedance 渲染器
     * 的产物（含 @图片N 绑定），这里只是把既有事实登记下来，让预览与提交走同一条。
     * 时长与参考上限取 HappyHorse 自己的口径（5/10/15 秒；仅首帧一张图）。
     */
    minSegmentSec: HAPPYHORSE_CANVAS_DURATION.min,
    maxSegmentSec: HAPPYHORSE_CANVAS_DURATION.max,
    requiresIntegerSegmentSec: true,
    references: {
      image: HAPPYHORSE_REFERENCE_MAX.image,
      video: 0,
      audio: 0,
      total: HAPPYHORSE_REFERENCE_MAX.image,
    },
    dialect: "seedance",
    status: "ready",
  },
  "wan-3.0": {
    minSegmentSec: 2,
    maxSegmentSec: 30,
    references: {
      image: WAN30_REFERENCE_MAX.image,
      video: WAN30_REFERENCE_MAX.video,
      audio: WAN30_REFERENCE_MAX.audio,
    },
    dialect: "wan",
    status: "ready",
  },
  /**
   * HappyWan 标准 / Prime（站长 2026-12-21 接入）：上游 2–45 秒，产品封顶 30（定价只到加长档）；
   * 参考 图 50 / 视频 10 / 音频 10（视频、音频各合计 ≤45 秒）；提示词引用沿用 Wan 口径（图1 / 音频1）。
   */
  [CANVAS_VIDEO_MODEL_HAPPYWAN]: {
    minSegmentSec: HAPPYWAN_DURATION.min,
    maxSegmentSec: HAPPYWAN_DURATION.max,
    maxPromptChars: HAPPYWAN_PROMPT_MAX_CHARS,
    requiresIntegerSegmentSec: true,
    references: {
      image: HAPPYWAN_REFERENCE_MAX.image,
      video: HAPPYWAN_REFERENCE_MAX.video,
      audio: HAPPYWAN_REFERENCE_MAX.audio,
      maxVideoTotalSec: HAPPYWAN_REFERENCE_TOTAL_SEC_MAX.video,
      maxAudioTotalSec: HAPPYWAN_REFERENCE_TOTAL_SEC_MAX.audio,
    },
    dialect: "wan",
    status: "ready",
  },
  [CANVAS_VIDEO_MODEL_HAPPYWAN_PRIME]: {
    minSegmentSec: HAPPYWAN_DURATION.min,
    maxSegmentSec: HAPPYWAN_DURATION.max,
    maxPromptChars: HAPPYWAN_PROMPT_MAX_CHARS,
    requiresIntegerSegmentSec: true,
    references: {
      image: HAPPYWAN_REFERENCE_MAX.image,
      video: HAPPYWAN_REFERENCE_MAX.video,
      audio: HAPPYWAN_REFERENCE_MAX.audio,
      maxVideoTotalSec: HAPPYWAN_REFERENCE_TOTAL_SEC_MAX.video,
      maxAudioTotalSec: HAPPYWAN_REFERENCE_TOTAL_SEC_MAX.audio,
    },
    dialect: "wan",
    status: "ready",
  },
} satisfies Record<CompilerEngineId, CompilerEngineProfile>;

export function normalizeCompilerEngineId(raw: unknown): CompilerEngineId | null {
  const key = String(raw || "").trim().toLowerCase();
  const normalized =
    key === "minimax-h3" ||
    key === "hailuo-3" ||
    key === "minimax/hailuo-3" ||
    key === "minimax-h3-reference-to-video"
      ? CANVAS_VIDEO_MODEL_HAILUO_H3
      : key === "wan30" || key === "wan3.0" || key === "alibaba/wan-3.0"
        ? "wan-3.0"
        : normalizeHappyWanVideoModel(key) || key;
  return Object.hasOwn(COMPILER_ENGINE_LIMITS, normalized)
    ? (normalized as CompilerEngineId)
    : null;
}

export function isReadyCompilerEngineId(
  engine: CompilerEngineId,
): engine is ReadyCompilerEngineId {
  return COMPILER_ENGINE_LIMITS[engine].status === "ready";
}

export function assertCompilerEngineReady(
  engine: CompilerEngineId,
): asserts engine is ReadyCompilerEngineId {
  const profile = COMPILER_ENGINE_LIMITS[engine];
  if (profile.status !== "ready") {
    throw new Error(
      ("noteZh" in profile ? String(profile.noteZh || "") : "") ||
        `${engine} 的提示词方言尚未接线`,
    );
  }
}

/** 引擎中立 IR 的单镜上限;超过必须上游拆镜 */
export const COMPILER_IR_MAX_SHOT_SEC = 15;

/** 镜→段装箱:时长只读不改写;非法/超限一律抛错要求上游处理 */
export function packShotsIntoSegments(
  shots: ShotIR[],
  maxSegmentSec: number,
): SegmentPlan[] {
  const cap = Number(maxSegmentSec);
  if (!Number.isFinite(cap) || cap < 2) {
    throw new RangeError(`无效的单段时长上限：${maxSegmentSec}`);
  }

  const segments: SegmentPlan[] = [];
  let current: ShotIR[] = [];
  let currentSec = 0;

  for (const raw of shots) {
    const durationSec = Number(raw.durationSec);
    if (!Number.isFinite(durationSec) || durationSec <= 0) {
      throw new RangeError(`第 ${raw.index} 镜时长必须为正数`);
    }
    if (durationSec > COMPILER_IR_MAX_SHOT_SEC) {
      throw new RangeError(
        `第 ${raw.index} 镜为 ${durationSec}s，超过引擎中立 IR 的 ${COMPILER_IR_MAX_SHOT_SEC}s 上限，请先拆镜`,
      );
    }
    if (durationSec > cap) {
      throw new RangeError(`第 ${raw.index} 镜为 ${durationSec}s，超过当前引擎单段 ${cap}s 上限`);
    }

    const shot: ShotIR = {
      ...raw,
      durationSec,
      mediaRefs: raw.mediaRefs?.map((ref) => ({ ...ref })),
    };

    if (current.length > 0 && currentSec + durationSec > cap) {
      segments.push({ index: segments.length + 1, durationSec: currentSec, shots: current });
      current = [];
      currentSec = 0;
    }
    current.push(shot);
    currentSec += durationSec;
  }
  if (current.length > 0) {
    segments.push({ index: segments.length + 1, durationSec: currentSec, shots: current });
  }
  return segments;
}
