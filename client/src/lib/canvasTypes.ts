import { digitalHumanCinemaSchema, type DigitalHumanCinema } from "@shared/digitalHumanCinema";
import { normalizeManhuaClipPromptEdit } from "@shared/manhuaClipPromptEdit";
import { artMotionStateSchema, type ArtMotionState } from "@shared/artMotion";
import { imageWorldStateSchema, type ImageWorldState } from "@shared/imageWorld";
import { canvasMusicMvShotBindingSchema, type CanvasMusicMvShotBinding, normalizeCanvasMusicMvState, type CanvasMusicMvState } from "@shared/canvasMusicMv";
import type { LucideIcon } from "lucide-react";
import { canvasAudioStudioSchema, type CanvasAudioStudio } from "@shared/canvasAudioStudio";
import { manhuaPrevisStudioSchema, type ManhuaPrevisStudio } from "@shared/manhuaPrevis";
import { normalizeManhuaTimelineOrder } from "@shared/manhuaEditOrder";
import { Clapperboard, FileText, Image as ImageIcon, LayoutTemplate, Video, Music } from "lucide-react";
import type { ManhuaClipQualityReport } from "@shared/manhuaClipQuality";
import { normalizeManhuaKeyartLookState } from "@shared/manhuaKeyartLookState";
import { normalizeManhuaAutoSegmentBinding, type ManhuaAutoSegmentBinding } from "@shared/manhuaAutoSegment";
import { normalizeManhuaSpatialContext, type ManhuaSpatialContext } from "@shared/manhuaSceneSpace";
import {
  normalizeManhuaFinalPostProdBinding,
  normalizeManhuaFinalVersionIdentities,
  type ManhuaFinalPostProdBinding,
  type ManhuaFinalVersionIdentity,
} from "@shared/manhuaFinalPostProd";
import { normalizeSeedance25EvolinkMode } from "@shared/seedanceEvolinkModels";
import { normalizeHappyWanVideoModel } from "@shared/happyWanEvolinkModels";
import {
  isSeedanceFiveModeVideoModel,
  seedanceFiveModeVersionForVideoModel,
} from "@shared/manhuaSeedanceLayout";

export type CanvasBlockKind = "text" | "image" | "video" | "copy_organize" | "video_reverse" | "music";

/**
 * 画布文本主力：OpenRouter GLM 5.3 FlashX（`glm-5.3-flashx`）；
 * Terra/Sol/Gemini 保留为旧选项/备用。
 */
export type CanvasTextModel =
  | "glm-5.3-flashx"
  | "gpt-5.6-sol"
  | "gpt-5.6-terra"
  | "gemini-3.1-pro"
  | "gpt-5.5"
  | "gpt-5.4";

export const DEFAULT_CANVAS_TEXT_MODEL: CanvasTextModel = "glm-5.3-flashx";

const CANVAS_TEXT_MODEL_IDS: CanvasTextModel[] = [
  "glm-5.3-flashx",
  "gpt-5.6-terra",
  "gpt-5.6-sol",
  "gemini-3.1-pro",
  "gpt-5.5",
  "gpt-5.4",
];

export function normalizeCanvasTextModel(raw: unknown): CanvasTextModel {
  const key = String(raw || "").trim();
  if ((CANVAS_TEXT_MODEL_IDS as string[]).includes(key)) return key as CanvasTextModel;
  // 旧画布别名 / OpenRouter slug
  if (key === "kimi-k3" || key === "moonshotai/kimi-k3" || key === "kimi" || key.endsWith("/kimi-k3") || key === "z-ai/glm-5.3-flashx") return "glm-5.3-flashx";
  if (key === "gpt56sol" || key === "gpt-5.6") return "gpt-5.6-sol";
  if (key === "gpt56terra") return "gpt-5.6-terra";
  return DEFAULT_CANVAS_TEXT_MODEL;
}
/** 画布出图仅官方 Image-2；旧存档里的 nano-banana-2 读时归一为此值 */
export type CanvasImageModel = "gpt-image-2";

/** 兼容旧 localStorage / 节点字段，一律折到官方 Image-2 */
export function normalizeCanvasImageModel(raw: unknown): CanvasImageModel {
  void raw;
  return "gpt-image-2";
}
export type CanvasVideoModel =
  | "gemini-omni-flash"
  /** Seedance 2.0 Mini · EvoLink 草稿档（≤15s，480p/720p，39 积分/段） */
  | "seedance-2.0-mini"
  | "seedance-2.0"
  | "seedance-2.0-fast"
  /** Seedance 2.5 · EvoLink 官方五模式（约 4–30s） */
  | "seedance-2.5"
  /** Seedance 2.6 · 五模式（4–30s，720p / 1080p；站长 2026-12-20） */
  | "seedance-2.6"
  /** Seedance 2.6 Flash · 五模式（4–30s，720p / 1080p） */
  | "seedance-2.6-flash"
  /** MiniMax H3 · OpenRouter minimax/hailuo-3（2K） */
  | "minimax-hailuo-3"
  /** Happy Horse 1.1 · OpenRouter alibaba/happyhorse-1.1（≤15s） */
  | "happyhorse-1.1"
  /** Wan 3.0 · 三通道路由（0825 转正式版；可直出 30s；排队时间较长） */
  | "wan-3.0"
  /** HappyWan 1.0 标准 · EvoLink（2–30s，720p / 1080p；站长 2026-12-21）；前台叫「全能参考引擎（标准）」 */
  | "happywan-1.0"
  /** HappyWan 1.0 Prime · EvoLink（2–30s，720p / 1080p）；前台叫「全能参考引擎（高阶）」 */
  | "happywan-1.0-prime";
/** 文生图 vs 改图（EvoLink image_urls edit） */
export type CanvasImageMode = "generate" | "edit";

export type CanvasBlockStatus = "idle" | "running" | "done" | "error";

export type CanvasAssetKind = "image" | "video" | "document" | "audio";

export type CanvasUploadedAsset = {
  id: string;
  url: string;
  previewUrl: string;
  fileName: string;
  gcsUri?: string;
  kind?: CanvasAssetKind;
  mimeType?: string;
};

/**
 * Seedance 2.5 官方五模式。末尾六项只为读取历史 XYQ 草稿保留，
 * 新界面不会再写入；运行时由共享转换器折到 EvoLink 五模式。
 */
export type CanvasSeedance25WorkMode =
  | "text_to_video"
  | "image_to_video"
  | "reference_to_video"
  | "video_edit"
  | "video_extend"
  | "generate"
  | "extend"
  | "reshoot"
  | "remix"
  | "upscale"
  | "erase_subtitle";

export type CanvasUploadFailure = {
  fileName: string;
  error: string;
};

export type CanvasUploadPhase = "idle" | "uploading" | "done" | "error";

/** 画布上传：input accept + 用户可见格式说明 */
export const CANVAS_UPLOAD_ACCEPT =
  "image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,video/mp4,video/quicktime,video/webm,audio/mpeg,audio/mp4,audio/wav,audio/x-m4a,audio/aac,.mp3,.wav,.m4a,.aac,.pdf,.txt,.md,.markdown,.heic,.heif";

export const CANVAS_UPLOAD_FORMAT_HINT =
  "支持 JPG / PNG / WebP / GIF / HEIC、MP4 / MOV / WebM、MP3 / WAV / M4A；文档 PDF / TXT / MD（供文本·整理文案方块引用）";

export type CanvasImageBatchCount = 1 | 2 | 4;

export const CANVAS_BLOCK_DEFAULT_WIDTH = 420;
export const CANVAS_BLOCK_DEFAULT_HEIGHT = 360;
export const CANVAS_BLOCK_MIN_WIDTH = 300;
export const CANVAS_BLOCK_MIN_HEIGHT = 220;
export const CANVAS_BLOCK_MAX_WIDTH = 960;
export const CANVAS_BLOCK_MAX_HEIGHT = 800;

export type CanvasBlock = {
  cinema?: DigitalHumanCinema;
  artMotion?: ArtMotionState;
  imageWorld?: ImageWorldState;
  id: string;
  kind: CanvasBlockKind;
  x: number;
  y: number;
  width: number;
  height: number;
  prompt: string;
  textModel: CanvasTextModel;
  imageModel: CanvasImageModel;
  videoModel: CanvasVideoModel;
  aspectRatio: "9:16" | "16:9";
  /** 图片方块：文生图 / 改图（需参考图） */
  imageMode: CanvasImageMode;
  imageTreatment?: "preserve_3d";
  /** 图片方块一次生成张数 */
  imageBatchCount: CanvasImageBatchCount;
  /**
   * 微调/改图：局部遮罩 PNG 公网 URL（透明=可改，不透明=保留）。
   * 由画笔工具导出并上传后写入。
   */
  editMaskUrl?: string;
  /**
   * 微调/改图：额外融合参考图 URL（不含底图；与底图合计最多 16 张）。
   * 通常从 uploadedAssets 勾选。
   */
  editFusionUrls?: string[];
  /** 本地上传素材（可多张，供下游文本/视频引用） */
  uploadedAssets: CanvasUploadedAsset[];
  /** 最近一次批量上传的失败项（便于在方块内展示） */
  uploadFailures?: CanvasUploadFailure[];
  /** 上传阶段（写入 block 以便顶栏/持久化可见，不依赖组件本地 state） */
  uploadPhase?: CanvasUploadPhase;
  uploadProgressDone?: number;
  uploadProgressTotal?: number;
  uploadStatusMessage?: string;
  parentId?: string;
  refImageUrl?: string;
  refVideoUrl?: string;
  outputText?: string;
  outputUrl?: string;
  /** 图片批量输出 URL 列表 */
  outputUrls: string[];
  status: CanvasBlockStatus;
  error?: string;
  /** 编导反推输出档：zh | en | compact */
  videoReverseOutputMode?: "zh" | "en" | "compact";
  /**
   * 成片画质，默认 720p；标准档可选到 4K，单价按像素翻倍。
   * 快速档与 Seedance 2.5 固定 720p，选了也会被服务端 normalize 回去。
   */
  videoResolution?: "480p" | "720p" | "1080p" | "2K" | "4K";
  /**
   * 高清放大（WaveSpeed 2K/4K）。结果写 `upscaledVideoUrl` 独立存放，
   * **绝不覆盖** `outputUrl` 原片；任务字段随画布持久化，刷新后可恢复轮询。
   */
  upscaleTaskId?: string;
  upscaleStatus?:
    | "queued"
    | "running"
    | "succeeded"
    | "failed"
    | "timed_out_pending_reconcile"
    | "reconcile_manual";
  upscaleTarget?: "2k" | "4k";
  upscaledVideoUrl?: string;
  upscaleError?: string;
  upscaleCreditsUsed?: number;
  /**
   * 局部修改 / 调色在途任务（局部修改发出入队请求前先记「提交中」，提交成功补全任务号；随画布与云草稿持久化；刷新后恢复轮询，完成作新版本写入 outputUrls、
   * 失败提示后清除）。同块同类只一条在途。
   */
  videoToolJobs?: import("@shared/videoToolJob").VideoToolJobRecord[];
  /** 连载集号（多集铺板时挂在链上各节点，可序列化） */
  episodeIndex?: number;
  /** 本集标题（坞列表 / story 注释用） */
  episodeTitle?: string;
  /** 路径运镜配方 id（视频节点 I2V 优先） */
  pathCameraRecipeId?: string;
  /** @引用绑定：@图NN → 锁表 tag；首跑解析成功即落，重排不断链 */
  atRefBindings?: Record<string, { tag: string }>;
  /** 静帧路径标注 JSON（视频节点 I2V 优先于配方） */
  pathAnnotationJson?: unknown;
  /** Seedance 2.5：秒级时间戳分镜（多行 `0-5 | 画面`） */
  seedance25TimestampStoryboard?: string;
  /** Seedance 2.5：勾选的参考视频 URL（EvoLink ≤10） */
  seedance25RefVideoUrls?: string[];
  /** Seedance 2.5：勾选的参考音频 URL（EvoLink ≤10） */
  seedance25RefAudioUrls?: string[];
  /**
   * 漫剧工厂段级参考：白模站位视频 / 预混母轨 / 登记的已有成片。
   * 与 seedance25Ref* 分开存：局部编辑会清空后者，段参考必须扛过编辑。
   */
  manhuaSegmentRefs?: import("@shared/manhuaSegmentReference").ManhuaSegmentReferences;
  /** 逐句对白、原曲/裁片候选与显式采用状态；不依赖临时上传列表。 */
  audioStudio?: CanvasAudioStudio;
  musicMv?: CanvasMusicMvState;
  musicMvShot?: CanvasMusicMvShotBinding;
  previsStudio?: ManhuaPrevisStudio;
  /** Seedance 2.5 官方五模式；兼容历史 XYQ 草稿值 */
  seedance25Provider?: "auto" | "evolink";
  seedance25WorkMode?: CanvasSeedance25WorkMode;
  /** 局部重拍起止秒 */
  seedance25ReshootFromSec?: number;
  seedance25ReshootToSec?: number;
  /** 历史 XYQ 草稿：显式首尾帧模式（新界面不再写入） */
  seedance25FirstLastFrame?: boolean;
  /** 历史 XYQ 草稿：上一轮会话 thread（只读兼容） */
  seedance25ThreadId?: string;
  /** 历史 XYQ 草稿：创作历史链接（只读兼容） */
  seedance25WebThreadLink?: string;
  /** 提升清晰度输出档：720p / 1080p / 2k / 4k */
  seedance25UpscaleResolution?: "720p" | "1080p" | "2k" | "4k";
  /** 视频复刻：外链参考（抖音/成片页等 HTTPS） */
  seedance25SourceUrl?: string;
  /**
   * 漫剧成片智能质检（软拦）：failed 默认可预览、不进成片坞；
   * 用户「仍采用」后 quality.userAcceptedDespiteQc=true 才可合成。
   */
  manhuaClipQuality?: ManhuaClipQualityReport;
  manhuaKeyartLookState?: import("@shared/manhuaKeyartLookState").ManhuaKeyartLookState;
  /** 原镜身份回执：旧图保留，但不能因同镜号而自动确认。 */
  manhuaKeyartSourceState?: import("@shared/manhuaKeyartLookState").ManhuaKeyartLookState;
  /** 本段成片抽取的尾帧 HTTPS（续拍硬锚） */
  lastFrameUrl?: string;
  /**
   * 长排队成片任务(如 Wan 3.0 公测):taskId 随画布持久化,刷新/断线后恢复轮询,
   * 后端晚到的成功自动回填本节点(审查 P1:前端超时不许弄丢任务)。
   */
  videoTaskId?: string;
  videoTaskEngine?: string;
  videoTaskStatus?: "queued" | "running" | "succeeded" | "failed" | "timed_out_pending_reconcile" | "reconcile_manual";
  /**
   * D（0915）：这一次生成的**意图**（与出站确认分开；意图不是批准凭证）。
   * 刷新后凭它只能**恢复已提交的任务**（按 intentId 查服务端），不能免确认重发。
   * videoIntentStatus 驱动 UI 六态：待确认 / 提交中 / 核实中 / 运行 / 完成 / 已确认失败。
   */
  videoIntentId?: string;
  videoIntentStatus?: "pending_submit" | "submitted" | "acknowledged" | "unverified" | "settled";
  /**
   * 0915 审查第 6 条：提前进入共享契约，供后续镜头级修复 / 版本失效 / 终审使用；
   * 本批只保证往返（写入、云草稿不丢），不赋予语义。
   * - videoTakeId：一次产出版本的稳定身份（同一任务可能多次重出）
   * - videoInputFingerprint：提交那一刻的输入指纹（canvasVideoTaskInputFingerprint 口径）
   * - manhuaActionPlanRevision：本段绑定的动作计划版本（PR-2 接线后生效）
   */
  videoTakeId?: string;
  videoInputFingerprint?: string;
  manhuaActionPlanRevision?: string;
  /**
   * 上一版剧本留下的产物：换剧本时不删、只归档。
   *
   * 视频生成是全链最贵的一步，静帧次之。旧做法是重扩写就把整条工厂链连同
   * 已出片的节点一起删掉，云上文件还在但画布丢了引用，等于钱白烧。归档后
   * 节点仍可预览下载、供后期剪辑取用，但不再被当作新剧本的垫图。
   */
  archivedFromPreviousScript?: boolean;
  /** 轻量重拍状态：单变量 + 次数 */
  manhuaRetake?: {
    variable: "camera" | "performance" | "lighting" | "reference" | "duration" | "framing";
    attempt: number;
    maxAttempts: number;
  };
  /**
   * 剪辑台写入的成片裁切：合成长片 ffmpeg 真吃这些秒位。
   * segment：整段包络；shotPieces：按导戏窗映射后的绝对秒切片（优先）。
   */
  manhuaEditTrim?: {
    /** 源视频真实总长；与裁切输出点分离，避免再次编辑时镜窗漂移。 */
    sourceDurationSec?: number;
    inSec: number;
    outSec: number;
    shotPieces?: Array<{
      shotIndex: number;
      timelineOrder?: number;
      trimInSec: number;
      trimOutSec: number;
      durationSec: number;
    }>;
    updatedAt?: number;
  };
  /** 整集后期任务身份；final-eXX 专用，job/GCS 为长期身份，HTTPS 仅当前读链。 */
  manhuaFinalPostProd?: ManhuaFinalPostProdBinding;
  /** 整集每个版本的任务/GCS 长期身份；本机与云草稿同批保存，不包含视频字节。 */
  manhuaFinalVersions?: ManhuaFinalVersionIdentity[];
  /** 用户明确保留本段：禁止新生成、重跑或批量覆盖；媒体和音轨不变。 */
  manhuaGenerationHold?: boolean;
  manhuaPromptEdit?: import("@shared/manhuaClipPromptEdit").ManhuaClipPromptEdit;
  manhuaAutoSegment?: ManhuaAutoSegmentBinding;
  /** 实际分段编译得到的空间身份，供后期读取；不从展示文本反猜。 */
  manhuaSpatialContext?: ManhuaSpatialContext;
};

export type CanvasEdge = { fromId: string; toId: string };

export const CANVAS_KIND_META: Record<
  CanvasBlockKind,
  { label: string; hint: string; icon: LucideIcon; color: string }
> = {
  music: {
    label: "音乐与 MV",
    hint: "整首音乐 → MV 分镜 → 镜头成片",
    icon: Music,
    color: "from-pink-500/30 to-violet-600/10",
  },
  text: {
    label: "文本生成",
    hint: "脚本、旁白、品牌文案",
    icon: FileText,
    color: "from-violet-500/30 to-indigo-600/10",
  },
  image: {
    label: "图片生成",
    hint: "封面、海报、插图（JSON 导演中台→LLM 翻译后生图）",
    icon: ImageIcon,
    color: "from-emerald-500/30 to-teal-600/10",
  },
  video: {
    label: "视频生成",
    hint: "成片引擎：有参考图时做运镜+微动+氛围减法",
    icon: Video,
    color: "from-sky-500/30 to-cyan-600/10",
  },
  copy_organize: {
    label: "整理文案",
    hint: "结构化提纲与发布稿",
    icon: LayoutTemplate,
    color: "from-amber-500/30 to-orange-600/10",
  },
  video_reverse: {
    label: "编导分镜/反推",
    hint: "有片拉片 / 无片按节拍补全编导分镜+微动句",
    icon: Clapperboard,
    color: "from-rose-500/30 to-fuchsia-600/10",
  },
};

export const TEXT_MODEL_OPTIONS: Array<{ id: CanvasTextModel; label: string }> = [
  { id: "glm-5.3-flashx", label: "文案·主力" },
  { id: "gpt-5.6-terra", label: "文案·备用 A" },
  { id: "gpt-5.6-sol", label: "文案·备用 B" },
  { id: "gemini-3.1-pro", label: "文案·备用 C" },
  { id: "gpt-5.5", label: "文案·旧档" },
  { id: "gpt-5.4", label: "文案·旧档 2" },
];

/** 画布引擎展示：仅官方出图（已移除备选引擎） */
export const IMAGE_MODEL_OPTIONS: Array<{ id: CanvasImageModel; label: string }> = [
  { id: "gpt-image-2", label: "官方出图" },
];

/** 产品成片引擎：Seedance 显示正式名，其余引擎只用中性叫法（模型名是商业机密，前台不露）（漫剧开场选型另见 manhuaSeedanceLayout，Happy Horse 只在自由画布） */
export const VIDEO_MODEL_OPTIONS: Array<{ id: CanvasVideoModel; label: string }> = [
  { id: "seedance-2.0-mini", label: "Seedance 2.0 mini（草稿档）" },
  { id: "seedance-2.0", label: "Seedance 2.0" },
  { id: "seedance-2.0-fast", label: "Seedance 2.0 fast" },
  { id: "seedance-2.5", label: "Seedance 2.5" },
  { id: "seedance-2.6", label: "Seedance 2.6" },
  { id: "seedance-2.6-flash", label: "Seedance 2.6 Flash" },
  { id: "minimax-hailuo-3", label: "2K 多图参考引擎" },
  { id: "happyhorse-1.1", label: "首帧图生引擎" },
  { id: "wan-3.0", label: "长镜直出引擎（直出30s · 排队时间较长）" },
  { id: "happywan-1.0", label: "全能参考引擎（标准）" },
  { id: "happywan-1.0-prime", label: "全能参考引擎（高阶）" },
];

/**
 * 自由画布新建视频节点的默认引擎；与 shared MANHUA_FACTORY_DEFAULT_VIDEO_MODEL 同档。
 *
 * 之前默认 2.5，但 2.5 是正式会员专属，无权限用户拿到的默认值根本不在自己的下拉里，
 * 只能靠 downgradeUnauthorizedSeedance25Blocks 事后降级。Mini 无闸门，默认即可用。
 */
export const DEFAULT_CANVAS_VIDEO_MODEL: CanvasVideoModel = "seedance-2.0-mini";

/** 自由画布「添加节点」：不露出 text/copy_organize（工厂内部仍用 text 跑剧本） */
export const SPAWN_KIND_OPTIONS: Array<{ kind: CanvasBlockKind; label: string; hint: string }> = [
  { kind: "music", label: "音乐与 MV", hint: "生成整首音乐，再制作 MV" },
  { kind: "image", label: "图片生成", hint: "JSON 导演中台→生图" },
  { kind: "video", label: "视频生成", hint: "成片引擎 · 多图参考 + 运镜/动作/对白" },
  { kind: "video_reverse", label: "编导分镜/反推", hint: "有片拉片 / 无片按节拍补全" },
];

export function makeCanvasBlockId(prefix = "block") {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function defaultCanvasBlock(kind: CanvasBlockKind, x: number, y: number, parentId?: string): CanvasBlock {
  return {
    id: makeCanvasBlockId(kind),
    kind,
    x,
    y,
    parentId,
    prompt:
      kind === "music"
        ? "创作一首完整歌曲，描述主题、情绪、曲风和演唱要求。"
        : kind === "copy_organize"
        ? "把以下零散要点整理成小红书发布稿 + 封面主副标 + 2×4 分镜提纲…"
        : kind === "text"
          ? "写一段 15 秒竖屏短视频旁白，语气自然、有钩子。"
          : kind === "image"
            ? "电影感竖屏封面，主体清晰，留白适合放标题。"
            : kind === "video_reverse"
              ? "反推分镜表与 Seedance 微动句；成稿去导演名。可先上传 ≤120s 参考短片。"
              : "镜头缓慢推进，主体动作自然，电影级光影。",
    textModel: DEFAULT_CANVAS_TEXT_MODEL,
    imageModel: "gpt-image-2",
    videoModel: DEFAULT_CANVAS_VIDEO_MODEL,
    aspectRatio: "9:16",
    imageMode: "generate",
    width: kind === "music" ? 720 : CANVAS_BLOCK_DEFAULT_WIDTH,
    height: kind === "music" ? 720 : CANVAS_BLOCK_DEFAULT_HEIGHT,
    imageBatchCount: 1,
    // 漫剧工厂是主入口：默认综合多张角色/场景静帧；纯文生可在节点内显式切换。
    seedance25WorkMode: kind === "video" ? "reference_to_video" : undefined,
    uploadedAssets: [],
    outputUrls: [],
    musicMv: kind === "music" ? { status: "idle", candidates: [] } : undefined,
    status: "idle",
  };
}

export function normalizeCanvasVideoModel(raw: unknown): CanvasVideoModel {
  const key = String(raw || "").trim();
  if (key === "wan-3.0" || key === "wan3.0" || key === "wan30" || key === "alibaba/wan-3.0") {
    return "wan-3.0";
  }
  const happyWan = normalizeHappyWanVideoModel(key);
  if (happyWan) return happyWan;
  if (key === "seedance-2.0-mini" || key === "2.0-mini" || key === "mini") {
    return "seedance-2.0-mini";
  }
  if (key === "seedance-2.0-fast") return "seedance-2.0-fast";
  if (key === "seedance-2.0") return "seedance-2.0";
  if (key === "seedance-2.5" || key === "2.5") return "seedance-2.5";
  if (key === "seedance-2.6-flash" || key === "2.6-flash") return "seedance-2.6-flash";
  if (key === "seedance-2.6" || key === "2.6") return "seedance-2.6";
  if (
    key === "minimax-hailuo-3" ||
    key === "hailuo-3" ||
    key === "minimax/hailuo-3" ||
    key === "minimax-h3"
  ) {
    return "minimax-hailuo-3";
  }
  if (
    key === "happyhorse-1.1" ||
    key === "happyhorse" ||
    key === "happy-horse" ||
    key === "alibaba/happyhorse-1.1"
  ) {
    return "happyhorse-1.1";
  }
  // 旧 Omni / Veo 会话一律迁到默认成片引擎（产品不再提供改写引擎）
  if (key === "gemini-omni-flash" || key === "veo-3.1") return DEFAULT_CANVAS_VIDEO_MODEL;
  return DEFAULT_CANVAS_VIDEO_MODEL;
}

/** 画布可选成片档位 */
export function isCanvasProductVideoModel(
  videoModel: string | null | undefined,
): videoModel is Exclude<CanvasVideoModel, "gemini-omni-flash"> {
  return (
    videoModel === "seedance-2.0-mini" ||
    videoModel === "seedance-2.0" ||
    videoModel === "seedance-2.0-fast" ||
    videoModel === "seedance-2.5" ||
    videoModel === "seedance-2.6" ||
    videoModel === "seedance-2.6-flash" ||
    videoModel === "minimax-hailuo-3" ||
    videoModel === "happyhorse-1.1" ||
    videoModel === "wan-3.0" ||
    videoModel === "happywan-1.0" ||
    videoModel === "happywan-1.0-prime"
  );
}

/** HappyWan 标准 / Prime（站长 2026-12-21 接入）：出站与 Wan 同口径（多参考 + 自然语言职责表），走 happyWanVideo */
export function isCanvasHappyWanVideoModel(
  videoModel: string | null | undefined,
): boolean {
  const key = String(videoModel || "").trim();
  return key === "happywan-1.0" || key === "happywan-1.0-prime";
}

export function isCanvasWan30VideoModel(
  videoModel: string | null | undefined,
): boolean {
  return String(videoModel || "").trim() === "wan-3.0";
}

/**
 * 「2.5 那一类」：2.5 / 2.6 / 2.6 Flash（站长 2026-12-20：2.6 两档比照 2.5 准入、五模式与 30 秒口径）。
 * 只用于准入闸门与五模式分支；要发给服务端的具体版本用 `canvasSeedanceFiveModeVersion`。
 */
export function isCanvasSeedance25VideoModel(
  videoModel: string | null | undefined,
): boolean {
  return isSeedanceFiveModeVideoModel(String(videoModel || "").trim());
}

/** 五模式家族 → 服务端 `version`（2.5 / 2.6 / 2.6-flash）；非家族 null */
export function canvasSeedanceFiveModeVersion(
  videoModel: string | null | undefined,
): "2.5" | "2.6" | "2.6-flash" | null {
  return seedanceFiveModeVersionForVideoModel(videoModel);
}

/** 漫剧段成片节点（区别于自由画布的 video 节点） */
function isManhuaClipBlockId(id: string | null | undefined): boolean {
  const key = String(id || "");
  return key.startsWith("clip-") || key.startsWith("omni_edit-");
}

/**
 * 视频节点：非产品成片档位一律迁到默认 Fast（含旧 omni_edit-*）。
 *
 * 另外把漫剧段节点上的 Happy Horse 迁到等价档 2.0-fast（同 15 秒段、同段价）——
 * 用户拍板 HH 不做整集流水线引擎，光改会话白名单不够，存量 `clip-*` 节点
 * 还会照着自己的 videoModel 跑 HH。**自由画布的 video 节点不动**，HH 仍保留在那边。
 */
export function migrateFactoryClipVideoModel(block: CanvasBlock): CanvasBlock {
  const isClip = isManhuaClipBlockId(block.id);
  if (block.kind !== "video" && !isClip) {
    return block;
  }
  if (isClip && block.videoModel === "happyhorse-1.1") {
    return { ...block, videoModel: "seedance-2.0-fast" };
  }
  if (isCanvasProductVideoModel(block.videoModel)) {
    return block;
  }
  return { ...block, videoModel: DEFAULT_CANVAS_VIDEO_MODEL };
}

export function normalizeCanvasBlock(block: CanvasBlock): CanvasBlock {
  const videoModel = normalizeCanvasVideoModel(block.videoModel);
  const withVideo = migrateFactoryClipVideoModel({ ...block, videoModel });
  const uploaded = block.uploadedAssets ?? [];
  const seedance25WorkMode =
    isCanvasSeedance25VideoModel(withVideo.videoModel) && withVideo.kind === "video"
      ? normalizeSeedance25EvolinkMode(block.seedance25WorkMode, {
          imageUrls: [
            block.refImageUrl,
            ...(block.editFusionUrls || []),
            ...uploaded
              .filter((asset) => asset.kind === "image" || /\.(png|jpe?g|webp)(\?|$)/i.test(asset.url))
              .map((asset) => asset.url),
          ].filter(Boolean) as string[],
          videoUrls: [
            ...(block.seedance25RefVideoUrls || []),
            block.refVideoUrl,
            /\.(mp4|mov|webm|m4v)(\?|$)/i.test(block.outputUrl || "")
              ? block.outputUrl
              : undefined,
          ].filter(Boolean) as string[],
          audioUrls: block.seedance25RefAudioUrls || [],
        })
      : block.seedance25WorkMode;

  return {
    ...withVideo,
    cinema: block.cinema == null ? undefined : digitalHumanCinemaSchema.parse(block.cinema),
    artMotion: block.artMotion == null ? undefined : artMotionStateSchema.parse(block.artMotion),
    imageWorld: block.imageWorld == null ? undefined : imageWorldStateSchema.parse(block.imageWorld),
    musicMv: block.musicMv == null ? undefined : normalizeCanvasMusicMvState(block.musicMv),
    musicMvShot: block.musicMvShot == null ? undefined : canvasMusicMvShotBindingSchema.parse(block.musicMvShot),
    audioStudio: block.audioStudio == null ? undefined : canvasAudioStudioSchema.parse(block.audioStudio),
    previsStudio: block.previsStudio == null ? undefined : manhuaPrevisStudioSchema.parse(block.previsStudio),
    manhuaKeyartLookState: normalizeManhuaKeyartLookState(block.manhuaKeyartLookState),
    manhuaKeyartSourceState: normalizeManhuaKeyartLookState(block.manhuaKeyartSourceState),
    textModel: normalizeCanvasTextModel(block.textModel),
    imageModel: normalizeCanvasImageModel(block.imageModel),
    videoModel: withVideo.videoModel,
    imageMode: block.imageMode === "edit" ? "edit" : "generate",
    imageTreatment: block.imageTreatment === "preserve_3d" ? "preserve_3d" : undefined,
    seedance25WorkMode,
    width: block.width ?? CANVAS_BLOCK_DEFAULT_WIDTH,
    height: block.height ?? CANVAS_BLOCK_DEFAULT_HEIGHT,
    imageBatchCount: block.imageBatchCount ?? 1,
    editMaskUrl: block.editMaskUrl,
    editFusionUrls: Array.isArray(block.editFusionUrls)
      ? block.editFusionUrls.map((u) => String(u || "").trim()).filter(Boolean).slice(0, 15)
      : [],
    uploadedAssets: block.uploadedAssets ?? [],
    uploadFailures: block.uploadFailures ?? [],
    uploadPhase: block.uploadPhase ?? "idle",
    uploadProgressDone: block.uploadProgressDone,
    uploadProgressTotal: block.uploadProgressTotal,
    uploadStatusMessage: block.uploadStatusMessage,
    outputUrls: block.outputUrls?.length
      ? block.outputUrls
      : block.outputUrl
        ? [block.outputUrl]
        : [],
    videoReverseOutputMode:
      block.videoReverseOutputMode === "en" || block.videoReverseOutputMode === "compact"
        ? block.videoReverseOutputMode
        : block.videoReverseOutputMode === "zh"
          ? "zh"
          : undefined,
    videoResolution:
      block.videoResolution === "480p" ||
      block.videoResolution === "1080p" ||
      block.videoResolution === "2K" ||
      block.videoResolution === "4K"
        ? block.videoResolution
        : undefined,
    episodeIndex:
      typeof block.episodeIndex === "number" && Number.isFinite(block.episodeIndex) && block.episodeIndex >= 1
        ? Math.floor(block.episodeIndex)
        : undefined,
    episodeTitle: block.episodeTitle ? String(block.episodeTitle).trim().slice(0, 120) || undefined : undefined,
    lastFrameUrl:
      typeof block.lastFrameUrl === "string" && /^https?:\/\//i.test(block.lastFrameUrl.trim())
        ? block.lastFrameUrl.trim()
        : undefined,
    manhuaRetake: block.manhuaRetake
      ? {
          variable: block.manhuaRetake.variable,
          attempt: Math.max(1, Math.floor(block.manhuaRetake.attempt || 1)),
          maxAttempts: Math.max(1, Math.floor(block.manhuaRetake.maxAttempts || 3)),
        }
      : undefined,
    manhuaEditTrim: (() => {
      const t = block.manhuaEditTrim;
      if (!t || typeof t !== "object") return undefined;
      const inSec = Number(t.inSec);
      const outSec = Number(t.outSec);
      const automatic = normalizeManhuaAutoSegmentBinding(block.manhuaAutoSegment);
      const exactSourceWindow = automatic && inSec === 0 &&
        Math.abs(outSec - (automatic.sourceEndSec - automatic.sourceStartSec)) < 0.000001;
      if (!Number.isFinite(inSec) || !Number.isFinite(outSec) || outSec <= inSec || (!exactSourceWindow && outSec - inSec < 0.5)) {
        return undefined;
      }
      const shotPieces = Array.isArray(t.shotPieces)
        ? t.shotPieces
            .map((p) => ({
              shotIndex: Math.floor(Number(p?.shotIndex) || 0),
              ...(p?.timelineOrder !== undefined ? { timelineOrder: normalizeManhuaTimelineOrder(p.timelineOrder) } : {}),
              trimInSec: Number(p?.trimInSec),
              trimOutSec: Number(p?.trimOutSec),
              durationSec: Number(p?.durationSec) || 0,
            }))
            .filter(
              (p) =>
                p.shotIndex >= 1 &&
                Number.isFinite(p.trimInSec) &&
                Number.isFinite(p.trimOutSec) &&
                p.trimOutSec - p.trimInSec >= 0.5,
            )
            .map((p) => ({
              ...p,
              durationSec:
                p.durationSec > 0
                  ? p.durationSec
                  : Math.round((p.trimOutSec - p.trimInSec) * 10) / 10,
            }))
        : undefined;
      return {
        sourceDurationSec:
          Number.isFinite(Number(t.sourceDurationSec)) && Number(t.sourceDurationSec) >= 0.5
            ? Number(t.sourceDurationSec)
            : undefined,
        inSec,
        outSec,
        shotPieces: shotPieces?.length ? shotPieces : undefined,
        updatedAt: Number(t.updatedAt) || undefined,
      };
    })(),
    manhuaFinalPostProd: normalizeManhuaFinalPostProdBinding(block.manhuaFinalPostProd),
    manhuaFinalVersions: normalizeManhuaFinalVersionIdentities(block.manhuaFinalVersions),
    manhuaGenerationHold: block.manhuaGenerationHold === true || undefined,
    manhuaPromptEdit: normalizeManhuaClipPromptEdit(block.manhuaPromptEdit),
    manhuaAutoSegment: normalizeManhuaAutoSegmentBinding(block.manhuaAutoSegment),
    manhuaSpatialContext: normalizeManhuaSpatialContext(block.manhuaSpatialContext),
  };
}

export function resolveBlockHandoffText(block: CanvasBlock): string {
  if (block.kind === "music" && block.musicMv) {
    const state = normalizeCanvasMusicMvState(block.musicMv);
    const selected = state.candidates.find(item => item.id === state.selectedCandidateId);
    return [
      block.outputText?.trim() || block.prompt?.trim(),
      selected ? `已选音乐：${selected.title || selected.id}；实际时长 ${selected.durationSec} 秒。` : undefined,
      state.lyrics ? `歌词：\n${state.lyrics}` : undefined,
      state.plan ? `MV 分镜：\n${JSON.stringify(state.plan)}` : undefined,
    ].filter(Boolean).join("\n\n");
  }
  const output = block.outputText?.trim();
  if (output) return output;
  return block.prompt?.trim() || "";
}

function buildCanvasIncomingMap(
  blocks: CanvasBlock[],
  edges: Array<{ fromId: string; toId: string }>,
): Map<string, string[]> {
  const blockIds = new Set(blocks.map((b) => b.id));
  const incoming = new Map<string, string[]>();
  for (const edge of edges) {
    if (!blockIds.has(edge.fromId) || !blockIds.has(edge.toId)) continue;
    incoming.set(edge.toId, [...(incoming.get(edge.toId) ?? []), edge.fromId]);
  }
  return incoming;
}

function getCanvasDirectPredecessors(
  blockId: string,
  blockMap: Map<string, CanvasBlock>,
  incoming: Map<string, string[]>,
): string[] {
  const preds = [...(incoming.get(blockId) ?? [])];
  const parentId = blockMap.get(blockId)?.parentId;
  if (parentId && parentId !== blockId && blockMap.has(parentId)) {
    preds.push(parentId);
  }
  return Array.from(new Set(preds));
}

/**
 * 沿连线图递归收集所有上游方块 id（含多级 A→B→C… 与 parentId 链），
 * 返回拓扑序：最远上游在前，直接相邻上游在后。
 */
export function collectUpstreamBlockIds(
  blockId: string,
  blocks: CanvasBlock[],
  edges: Array<{ fromId: string; toId: string }>,
): string[] {
  const blockMap = new Map(blocks.map((b) => [b.id, b]));
  if (!blockMap.has(blockId)) return [];

  const incoming = buildCanvasIncomingMap(blocks, edges);
  const ordered: string[] = [];
  const visited = new Set<string>();

  const dfsUpstream = (id: string, stack: Set<string>) => {
    if (stack.has(id)) return;
    if (visited.has(id)) return;
    stack.add(id);

    for (const pred of getCanvasDirectPredecessors(id, blockMap, incoming)) {
      dfsUpstream(pred, stack);
    }

    stack.delete(id);
    if (!visited.has(id)) {
      visited.add(id);
      ordered.push(id);
    }
  };

  for (const pred of getCanvasDirectPredecessors(blockId, blockMap, incoming)) {
    dfsUpstream(pred, new Set());
  }

  return ordered;
}

export type CanvasUpstreamHandoffItem = {
  blockId: string;
  kind: CanvasBlockKind;
  text: string;
};

/** 收集所有上游方块可传递内容（outputText 优先，否则 prompt）。 */
export function collectUpstreamHandoff(
  blockId: string,
  blocks: CanvasBlock[],
  edges: Array<{ fromId: string; toId: string }>,
): CanvasUpstreamHandoffItem[] {
  const blockMap = new Map(blocks.map((b) => [b.id, b]));
  const seenText = new Set<string>();
  const items: CanvasUpstreamHandoffItem[] = [];

  for (const upstreamId of collectUpstreamBlockIds(blockId, blocks, edges)) {
    const block = blockMap.get(upstreamId);
    if (!block) continue;
    const text = resolveBlockHandoffText(block);
    if (!text || seenText.has(text)) continue;
    seenText.add(text);
    items.push({ blockId: upstreamId, kind: block.kind, text });
  }

  return items;
}

export function collectUpstreamTexts(
  blockId: string,
  blocks: CanvasBlock[],
  edges: Array<{ fromId: string; toId: string }>,
): string[] {
  return collectUpstreamHandoff(blockId, blocks, edges).map((item) => item.text);
}

/** 仅图片可进多模态 vision；文档/视频绝不能误标为 image/* */
export function isCanvasVisionImageAsset(asset: CanvasUploadedAsset): boolean {
  if (asset.kind === "document" || asset.kind === "video" || asset.kind === "audio") return false;
  if (asset.kind === "image") return true;
  const name = `${asset.fileName || ""} ${asset.url || ""}`;
  if (/\.(pdf|txt|md|markdown)(\?|$)/i.test(name)) return false;
  if (/\.(mp4|mov|webm|m4v)(\?|$)/i.test(name)) return false;
  if (/\.(png|jpe?g|webp|gif|heic|heif)(\?|$)/i.test(name)) return true;
  if (asset.mimeType?.startsWith("image/")) return true;
  return false;
}

export function isCanvasDocumentAsset(asset: CanvasUploadedAsset): boolean {
  if (asset.kind === "document") return true;
  if (asset.kind === "image" || asset.kind === "video" || asset.kind === "audio") return false;
  const name = `${asset.fileName || ""} ${asset.url || ""}`;
  if (/\.(pdf|txt|md|markdown)(\?|$)/i.test(name)) return true;
  if (asset.mimeType === "application/pdf" || asset.mimeType?.startsWith("text/")) return true;
  return false;
}

function visionMimeForAsset(asset: CanvasUploadedAsset): string {
  if (asset.mimeType?.startsWith("image/")) return asset.mimeType;
  const name = asset.fileName || "";
  if (/\.png$/i.test(name)) return "image/png";
  if (/\.webp$/i.test(name)) return "image/webp";
  if (/\.gif$/i.test(name)) return "image/gif";
  return "image/jpeg";
}

function appendVisionFromBlock(
  block: CanvasBlock,
  seen: Set<string>,
  items: Array<{ url: string; gcsUri?: string; mimeType?: string }>,
) {
  const addAsset = (asset: CanvasUploadedAsset) => {
    if (!isCanvasVisionImageAsset(asset)) return;
    const key = asset.gcsUri || asset.url;
    if (!key || seen.has(key)) return;
    seen.add(key);
    items.push({
      url: asset.url,
      gcsUri: asset.gcsUri,
      mimeType: visionMimeForAsset(asset),
    });
  };

  const addUrl = (url: string) => {
    if (!url || seen.has(url)) return;
    // 音视频输出不能作为视觉图片，包含音乐节点无扩展名的媒体端点。
    if (/\.(mp4|mov|webm|m4v|mp3|wav|m4a|aac|ogg|flac|opus)(\?|$)/i.test(url)) return;
    seen.add(url);
    items.push({ url });
  };

  for (const asset of block.uploadedAssets ?? []) addAsset(asset);
  if (block.kind !== "music") {
    if (block.outputUrls?.length) {
      for (const u of block.outputUrls) addUrl(u);
    } else if (block.outputUrl) {
      addUrl(block.outputUrl);
    }
  }
  if (block.refImageUrl) addUrl(block.refImageUrl);
}

function appendDocumentsFromBlock(
  block: CanvasBlock,
  seen: Set<string>,
  items: CanvasUploadedAsset[],
) {
  for (const asset of block.uploadedAssets ?? []) {
    if (!isCanvasDocumentAsset(asset)) continue;
    const key = asset.gcsUri || asset.url;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    items.push(asset);
  }
}

/** 本块 + 上游链上的文档素材（TXT/MD/PDF），供文本·整理文案读取正文 */
export function collectDocumentAssets(
  blockId: string,
  blocks: CanvasBlock[],
  edges: Array<{ fromId: string; toId: string }>,
): CanvasUploadedAsset[] {
  const blockMap = new Map(blocks.map((b) => [b.id, b]));
  const seen = new Set<string>();
  const items: CanvasUploadedAsset[] = [];

  const self = blockMap.get(blockId);
  if (self) appendDocumentsFromBlock(self, seen, items);

  for (const upstreamId of collectUpstreamBlockIds(blockId, blocks, edges)) {
    const upstream = blockMap.get(upstreamId);
    if (upstream) appendDocumentsFromBlock(upstream, seen, items);
  }

  return items;
}

export function collectVisionImages(
  blockId: string,
  blocks: CanvasBlock[],
  edges: Array<{ fromId: string; toId: string }>,
): Array<{ url: string; gcsUri?: string; mimeType?: string }> {
  const blockMap = new Map(blocks.map((b) => [b.id, b]));
  const seen = new Set<string>();
  const items: Array<{ url: string; gcsUri?: string; mimeType?: string }> = [];

  const self = blockMap.get(blockId);
  if (self) appendVisionFromBlock(self, seen, items);

  for (const upstreamId of collectUpstreamBlockIds(blockId, blocks, edges)) {
    const upstream = blockMap.get(upstreamId);
    if (upstream) appendVisionFromBlock(upstream, seen, items);
  }

  return items;
}

/** 沿连线 BFS 找最近一级上游的图片/视频输出，供图生图、图生视频作参考。 */
export function resolveNearestUpstreamImageUrl(
  blockId: string,
  blocks: CanvasBlock[],
  edges: Array<{ fromId: string; toId: string }>,
): string | undefined {
  const blockMap = new Map(blocks.map((b) => [b.id, b]));
  const incoming = buildCanvasIncomingMap(blocks, edges);

  const pickFromBlock = (block: CanvasBlock): string | undefined => {
    const candidates = block.kind === "music"
      ? [block.refImageUrl]
      : [...(block.outputUrls || []), block.outputUrl, block.refImageUrl];
    return candidates.find((url): url is string =>
      typeof url === "string" && Boolean(url) && !/\.(mp3|wav|m4a|aac|ogg|flac|opus)(\?|$)/i.test(url));
  };

  const queue: string[] = getCanvasDirectPredecessors(blockId, blockMap, incoming);
  const seen = new Set<string>([blockId]);

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);

    const block = blockMap.get(id);
    if (!block) continue;

    const url = pickFromBlock(block);
    if (url) return url;

    for (const pred of getCanvasDirectPredecessors(id, blockMap, incoming)) {
      if (!seen.has(pred)) queue.push(pred);
    }
  }

  return undefined;
}
