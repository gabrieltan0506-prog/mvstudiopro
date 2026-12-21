/**
 * 画布出图与成片计价（服务端收口用）。
 *
 * 背景：`/canvas` 的出图与成片此前**一分钱不收**——`api/jobs.ts` 没有任何扣费，
 * 画布前端也没扣，所以漫剧编剧室跑一集（4–6 段）等于白烧上游账单。
 * 用户 2026-08-05 定价：出图 54/张；成片单段 118（2.0 / Fast / H3 / Happy Horse），30 秒加长 240，
 * 漫剧整集 688 → 按段折成 172（688 ÷ 4 段），跑多少扣多少、失败不扣。
 *
 * 上游实价参考（OpenRouter，$1≈¥7.2，1 积分≈¥0.65）：
 * - `bytedance/seedance-2.0` 720p $0.1512/秒 → 15 秒约 25 积分成本
 * - `bytedance/seedance-2.0-fast` 720p $0.121/秒 → 15 秒约 20 积分成本
 * - `minimax/hailuo-3` 2K $0.13/秒 → 15 秒约 22 积分成本
 * - `seedance-2.0-mini` 15 秒约 5（限时）～13（常规）积分成本 → 草稿档零售 39
 * - `alibaba/happyhorse-1.1` 画布成片按同档 720p 零售 118（与首页照片动画独立计价）
 * - 2.5 / 2.6 / 2.6 Flash 按引擎单独取价，见下方 `SEEDANCE_FIVE_MODE_PRICES`（站长 2026-12-20 定案）
 *
 * @see https://openrouter.ai/bytedance/seedance-2.0
 * @see https://openrouter.ai/minimax/hailuo-3
 * @see https://openrouter.ai/alibaba/happyhorse-1.1
 */

import { normalizeHappyWanVideoModel, type HappyWanVideoModel } from "./happyWanEvolinkModels.js";

/**
 * 画布出图（关键静帧 / 封面 / 设定图，GPT-image-2）：54 积分/张。
 * 上游高质竖屏一张约 $0.19 ≈ 21 积分成本，毛利率约 61%。
 */
export const CANVAS_IMAGE_CREDITS_PER_SHOT = 54;
/** 同一次批量出图的第 2 张起：九折（54 → 49），与创作顾问生图的首张折扣口径相反但同量级 */
export const CANVAS_IMAGE_CREDITS_BATCH = 49;

/**
 * 一张画布出图应扣的积分。批量是前端并发发 N 个 job，
 * 所以折扣只能靠请求里带的 `batchIndex` 判断，服务端看不到整批。
 */
export function canvasImageCredits(batchIndex?: number | null): number {
  const i = Math.floor(Number(batchIndex) || 0);
  return i > 0 ? CANVAS_IMAGE_CREDITS_BATCH : CANVAS_IMAGE_CREDITS_PER_SHOT;
}

/** 单段成片：2.0 / Fast / H3 / Happy Horse（≤15 秒，720p 基准） */
export const CANVAS_VIDEO_CREDITS_CLIP = 118;
/** 单段成片：加长档（>15 秒，2.5 最长 30 秒） */
export const CANVAS_VIDEO_CREDITS_CLIP_LONG = 240;
/**
 * 单段成片的画质加价档（≤15 秒）。
 *
 * Seedance 按像素计费，官方公式 `tokens = 高 × 宽 × 秒数 × 24 / 1024`。
 * 实测 4 秒 480p 扣 $0.269，反推 token 单价约 $7/M，套回 720p 得 $0.1512/秒，
 * 与既有单价吻合，故可据像素比直接外推。售价按同一比例抬，各档毛利率都保持约 79%：
 *
 * | 档位 | 像素 | 单价 | 15 秒成本 | 售价 |
 * |---|---|---|---|---|
 * | 720p  | 1280×720  | $0.151/秒 | $2.27  | 118 |
 * | 1080p | 1920×1080 | $0.340/秒 | $5.10  | 268 |
 * | 2K    | 2560×1440 | $0.605/秒 | $9.07  | 472 |
 * | 4K    | 3840×2160 | $1.361/秒 | $20.41 | 1062 |
 *
 * @see https://openrouter.ai/bytedance/seedance-2.0
 */
export const CANVAS_VIDEO_CREDITS_CLIP_1080P = 268;
/** 2K 限时特价 **388**（原 472，用户 2026-08-09 拍板）。2K 只能靠超分交付，见下方 4K 注释 */
export const CANVAS_VIDEO_CREDITS_CLIP_2K = 388;
/**
 * 4K 限时特价 **688**（用户 2026-08-09 拍板；原 1062 → 900 → 688）。
 *
 * 1062 是按「像素比外推」的成本 $20.41 定的；实测 EvoLink 原生 4K 只要 $1.0126/秒，
 * 15 秒 $15.19 ≈ 168 积分，外推值高估 26%。
 *
 * 而走超分之后成本还要再掉一个数量级：720p 生成 $2.98 + 超分到 4K $0.43 = 15 秒
 * 约 **38 积分**，688 对应约 **18 倍**；2K 同理，成本约 35 积分，388 对应约 **11 倍**。
 * 相比之下原生 4K 生成成本 168 积分，同卖 688 只有 **4.1 倍** —— 所以 2K/4K 应优先走
 * 超分链路（且超分模型是字节自研、专门对 Seedance 调过，时序稳定不闪不糊）。
 */
export const CANVAS_VIDEO_CREDITS_CLIP_4K = 688;

/**
 * 视频超分（WaveSpeed · ByteDance Video Upscaler）零售：按每开始30秒计费。
 *
 * 为什么不能按条：真实用法是**整集合成后跑一次**（2.5 一集 4×30 ≈ 120 秒），
 * 没人愿意每 30 秒一条分别提交。上游本身也是纯按秒收，不分条：
 * 2K $0.0144/秒、4K $0.0288/秒；用户新单按每开始30秒计费，单任务最多600秒。
 *
 * 上游成本折积分（$1≈¥7.2，1 积分≈¥0.65）：2K 约 0.16 积分/秒、4K 约 0.32 积分/秒。
 * 本轮用户指定每开始30秒：2K100积分、4K180积分；120秒分别400与720积分。
 * **改这两个常量即可调价**，无需动逻辑。
 */
export const CANVAS_VIDEO_UPSCALE_CREDITS_PER_SEC_2K = 100 / 30;
export const CANVAS_VIDEO_UPSCALE_CREDITS_PER_SEC_4K = 180 / 30;
/** 用户计费：每开始30秒一个单位；上游仍按秒结算，旧单不补扣 */
export const CANVAS_VIDEO_UPSCALE_MIN_BILLED_SEC = 30;
export const CANVAS_VIDEO_UPSCALE_BILLING_UNIT_SEC = 30;
export const CANVAS_VIDEO_UPSCALE_MAX_BILLED_SEC = 600;

/**
 * 自由画布加价系数 **1.1**（用户 2026-08-09 拍板）。
 *
 * 自由画布是散客单条，漫剧是一次好几集的批量——批发价与零售价不该同价。
 * 只作用于自由画布单条，漫剧整集链路按原价。
 */
export const CANVAS_FREEFORM_RETAIL_MULTIPLIER = 1.1;

/** 旧单的冻结价格；已有任务不得按新规则追补。 */
export const CANVAS_TTS_CREDITS_PER_LINE = 3;

/** 新单以归一化音频的实测时长计费，每开始 0.2 秒收 2 积分。 */
export function canvasTtsCreditsForDuration(durationSec: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0 || durationSec > 3600) throw new Error("配音实测时长无效，不能结算");
  return Math.max(1, Math.ceil(durationSec * 5 - 1e-9)) * 2;
}

/**
 * Suno 配乐（0902 解锁给创作者；0910 起走 TTAPI Suno v6，每发 ≈$0.06）：一发出 2 条变体。
 * 成本一发几毛人民币，零售 20 积分/发（≈¥13）覆盖成本＋转存＋量测。
 * 按「发」计费：一发不论时长、不论变体数，固定价。
 */
export const CANVAS_BGM_CREDITS_PER_RUN = 20;

/** 本轮用户指定固定零售价，首页与工作流一致，不叠加散客倍率。 */
export function canvasVideoEnhanceBillingUnits(durationSec: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0 || durationSec > 600) throw new Error("增强视频时长必须为0至600秒");
  return Math.ceil(durationSec / 30);
}
export function canvasVideoUpscaleCredits(target: "2k" | "4k", durationSec: number, _opts?: { freeform?: boolean }): number {
  if (target !== "2k" && target !== "4k") throw new Error("超分目标只支持2K或4K");
  return canvasVideoEnhanceBillingUnits(durationSec) * (target === "4k" ? 180 : 100);
}
export function canvasVideoEnhanceQuote(target: "2k" | "4k", targetFps: 30 | 60, durationSec: number) {
  const units = canvasVideoEnhanceBillingUnits(durationSec);
  const upscaleCredits = canvasVideoUpscaleCredits(target, durationSec);
  const frameCredits = canvasVideoFrameCredits(durationSec, targetFps);
  return { units, billedSeconds: units * 30, upscaleCredits, frameCredits, totalCredits: upscaleCredits + frameCredits };
}

/** 画布成片可选画质：默认 720p */
export const CANVAS_VIDEO_RESOLUTIONS = ["480p", "720p", "1080p", "2K", "4K"] as const;
export type CanvasVideoResolution = (typeof CANVAS_VIDEO_RESOLUTIONS)[number];
export const CANVAS_VIDEO_RESOLUTION_DEFAULT: CanvasVideoResolution = "720p";

export function normalizeCanvasVideoResolution(raw: unknown): CanvasVideoResolution {
  const r = String(raw || "").trim().toLowerCase();
  if (r === "480p") return "480p";
  if (r === "1080p" || r === "1k") return "1080p";
  if (r === "2k") return "2K";
  if (r === "4k") return "4K";
  return CANVAS_VIDEO_RESOLUTION_DEFAULT;
}

/**
 * 每个引擎**实际出得来**的画质档。
 *
 * 2026-08-09 实测（两条路径都打过，OpenRouter 的报错写明 "for BytePlus Seedance"，
 * 说明它只是转发到同一个上游，不是独立供应商）：
 *
 * - 直连 BytePlus Ark：2.0 与 2.5，i2v 与 t2v 四种组合发 `resolution=2k`，全部 400。
 * - 经 OpenRouter：上游把枚举吐了出来——
 *   `Unsupported resolution '2K' for BytePlus Seedance. Supported values: 480p, 720p, 1080p, 4K`
 *
 * 所以 **2K 在 Seedance 全系根本不存在**（要 2K 只能出 4K 再压，或出 1080p 再超分）；
 * 4K 则是真档位——同一发请求过了分辨率校验，倒在下一关的内容审核上。
 *
 * 4K 只登记给 2.0 标准档，已实测出片（EvoLink，5 秒 $5.063 / $1.0126 每秒）。
 *
 * 2.5 **最高只到 720p**，连 1080p 都没有——EvoLink 上游原话：
 *   `invalid quality: 4k (model seedance-2.5-image-to-video only supports quality=[480p 720p])`
 * fast / mini 同样只到 720p。所以画质上限最高的是 2.0，不是 2.5。
 *
 * 实测单价（EvoLink · 2.0 · 5 秒 · i2v，音频开关不影响价格）：
 *   720p $0.993 ｜ 1080p $2.482 ｜ 4K $5.063
 * 折成每秒 $0.1986 / $0.4964 / $1.0126 —— 对 720p 的倍数是 1 / 2.50 / 5.10，
 * 而像素倍数是 1 / 2.25 / 9.00：**高档有明显折扣，计费不随像素线性增长**。
 * 上面那张按像素比外推的表因此低档高估、高档低估，勿再拿它当成本依据。
 *
 * H3 上游是 `768p | 2k`，这里把 768p 归到 720p 价档（`720p` 即 H3 的草稿档）。
 *
 * 未登记的引擎保持全量可选，避免新接引擎被这张表悄悄砍掉能力。
 */
const CANVAS_VIDEO_RESOLUTIONS_BY_MODEL: Readonly<
  Record<string, readonly CanvasVideoResolution[]>
> = {
  "seedance-2.0": ["720p", "1080p", "4K"],
  "seedance-2.0-fast": ["720p"],
  "seedance-2.0-mini": ["480p", "720p"],
  "seedance-2.5": ["720p"],
  /** 站长 2026-12-20：2.6 / Flash 先只开 720p 与 1080p（上游另有 4K / 480p，不卖） */
  "seedance-2.6": ["720p", "1080p"],
  "seedance-2.6-flash": ["720p", "1080p"],
  "wan-3.0": ["720p"],
  "minimax-hailuo-3": ["720p", "2K"],
  /** 站长 2026-12-21：HappyWan 标准 / Prime 只开 720p 与 1080p（上游另有 480p，不卖） */
  "happywan-1.0": ["720p", "1080p"],
  "happywan-1.0-prime": ["720p", "1080p"],
};

/** 引擎别名 → 上表的键；与 canvasTypes / manhuaSeedanceLayout 的写法对齐 */
function canvasVideoModelPricingKey(videoModel?: string | null): string {
  const k = String(videoModel || "").trim().toLowerCase();
  if (!k) return "";
  if (isMiniPricedVideoModel(k)) return "seedance-2.0-mini";
  if (k === "hailuo-3" || k === "minimax/hailuo-3" || k === "minimax-h3" || k === "h3") {
    return "minimax-hailuo-3";
  }
  if (k === "2.0-fast" || k === "fast") return "seedance-2.0-fast";
  if (k === "2.5" || k === "25") return "seedance-2.5";
  if (k === "2.6" || k === "26") return "seedance-2.6";
  if (k === "2.6-flash" || k === "2.6flash" || k === "26-flash") return "seedance-2.6-flash";
  if (k === "wan-3.0" || k === "wan3.0" || k === "wan30" || k === "alibaba/wan-3.0") {
    return "wan-3.0";
  }
  if (k === "2.0") return "seedance-2.0";
  const happyWan = normalizeHappyWanVideoModel(k);
  if (happyWan) return happyWan;
  return k;
}

export function canvasVideoResolutionsForModel(
  videoModel?: string | null,
): readonly CanvasVideoResolution[] {
  return (
    CANVAS_VIDEO_RESOLUTIONS_BY_MODEL[canvasVideoModelPricingKey(videoModel)] ??
    CANVAS_VIDEO_RESOLUTIONS
  );
}

/**
 * 画质选单用：按范围取可选档。站长 2026-12-21 起 2.6 / 2.6 Flash 的漫剧整集段
 * 也保留 1080p（段价 866 / 337），所以现在与引擎可选档一致；保留 scope 入参以便日后再分。
 */
export function canvasVideoResolutionsForScope(
  videoModel: string | null | undefined,
  scope: { isEpisodeSegment?: boolean } = {},
): readonly CanvasVideoResolution[] {
  void scope;
  return canvasVideoResolutionsForModel(videoModel);
}

/** 选单显示值：按同一范围钳制 */
export function resolveCanvasVideoResolutionForScope(
  videoModel: string | null | undefined,
  raw: unknown,
  scope: { isEpisodeSegment?: boolean } = {},
): CanvasVideoResolution {
  const allowed = canvasVideoResolutionsForScope(videoModel, scope);
  const wanted = resolveCanvasVideoResolution(videoModel, raw);
  return allowed.includes(wanted) ? wanted : allowed[0] ?? CANVAS_VIDEO_RESOLUTION_DEFAULT;
}

/**
 * 按引擎钳制画质。**必须在计费之前调用**。
 *
 * 之前的顺序是「按用户选的档收钱 → 到 provider 层才发现不支持 → 悄悄降级或被上游拒」，
 * 于是 2K 收 472 积分、实际拿到上游默认档。钳制提到计费前，收的就是出得来的那一档。
 */
export function resolveCanvasVideoResolution(
  videoModel: string | null | undefined,
  raw: unknown,
): CanvasVideoResolution {
  const allowed = canvasVideoResolutionsForModel(videoModel);
  const wanted = normalizeCanvasVideoResolution(raw);
  if (allowed.includes(wanted)) return wanted;
  return allowed[0] ?? CANVAS_VIDEO_RESOLUTION_DEFAULT;
}
/**
 * 漫剧整集价与折算段价：688 是**按 2.5 的 4 段**定的，折成 172/段。
 *
 * 注意实收口径：服务端对任何引擎的整集段都按 172/段收，所以整集实收
 * 随引擎段数变——2.5（4 段）688、2.0/fast（6 段）1032、H3（8 段）1376。
 * 因此不能把 688 当成所有引擎的整集价对外写死，须用
 * `manhuaEpisodeTotalCredits(videoModel, segmentCount)` 现算。
 */
export const MANHUA_EPISODE_CREDITS = 688;
export const MANHUA_EPISODE_SEGMENTS_FOR_PRICING = 4;
export const MANHUA_EPISODE_CREDITS_PER_SEGMENT = Math.round(
  MANHUA_EPISODE_CREDITS / MANHUA_EPISODE_SEGMENTS_FOR_PRICING,
);

/**
 * Seedance 2.0 Mini 草稿档（用户 2026-08-09 拍板）。
 *
 * Mini 只有 480p/720p、最长 15 秒，所以不吃画质加价表也不吃加长档——
 * 一个价 39，比 fast 的 118 低三分之二，定位是「试提示词 / 铺草稿」，
 * 不跟正片档抢单。整集草稿包沿用 688 的打包折扣率（688 ÷ 4×240 ≈ 71.7%）：
 * 6 段 × 39 = 234 → 168，折合 28/段。
 */
export const CANVAS_VIDEO_CREDITS_CLIP_MINI = 39;
export const MANHUA_EPISODE_CREDITS_MINI = 168;
export const MANHUA_EPISODE_SEGMENTS_FOR_PRICING_MINI = 6;
export const MANHUA_EPISODE_CREDITS_PER_SEGMENT_MINI = Math.round(
  MANHUA_EPISODE_CREDITS_MINI / MANHUA_EPISODE_SEGMENTS_FOR_PRICING_MINI,
);

/** 计价用的 Mini 判定：容忍画布/jobs 两侧的历史别名 */
export function isMiniPricedVideoModel(videoModel?: string | null): boolean {
  const key = String(videoModel || "").trim().toLowerCase();
  return (
    key === "seedance-2.0-mini" ||
    key === "2.0-mini" ||
    key === "mini" ||
    key === "2.0mini"
  );
}

/** 超过这个秒数算加长档 */
export const CANVAS_VIDEO_LONG_CLIP_THRESHOLD_SEC = 15;

export type CanvasVideoPricingInput = {
  /** 成片时长（秒）；缺省按 15 秒档 */
  durationSec?: number | null;
  /**
   * 是否漫剧编剧室的一集内分段。
   * 由前端透传 `episodeIndex`/`clipIndex` 判定——服务端无法从提示词可靠反解，
   * 因为出线前 `【第3段·15s】` 会被换成普通括号，且用户可以改。
   */
  isEpisodeSegment?: boolean;
  /** 输出分辨率；1080p 成本是 720p 的 2.25 倍，售价同步抬 */
  resolution?: string | null;
  /**
   * 成片引擎。只有 Mini 草稿档需要区分——它单独一个价，
   * 不吃画质加价表也不吃加长档。其余引擎（2.0 / fast / 2.5 / H3 / Happy Horse）
   * 沿用按时长与画质分档的旧口径，传不传都一样。
   */
  videoModel?: string | null;
  /**
   * 取 2.5 降价前的旧价（118 / 240）。站长 2026-12-21 裁定代码动画（墨韵）新任务也降到 98 / 196，
   * 此开关只留给代码动画「降价前已写进 manifest 的在途镜头」：其授权指纹含每镜积分，照旧价结算才对得上、不重扣少扣
   * （判定见 server/services/codeMotionProductionVideo.ts codeMotionShotUsesLegacy25Price）。其他线不得传。
   */
  freezeSeedance25LegacyPrice?: boolean;
  /**
   * 参考视频总秒数（仅 HappyWan 计价用：上游按输入视频秒 + 输出秒计费）。
   * 服务端扣费前实测；读不到时长必须拒单，不得按 0 秒算。
   */
  referenceVideoSec?: number | null;
};

/** 高于 720p 的画质加价表 */
const CANVAS_VIDEO_CREDITS_BY_RESOLUTION: Record<CanvasVideoResolution, number> = {
  "480p": CANVAS_VIDEO_CREDITS_CLIP,
  "720p": CANVAS_VIDEO_CREDITS_CLIP,
  "1080p": CANVAS_VIDEO_CREDITS_CLIP_1080P,
  "2K": CANVAS_VIDEO_CREDITS_CLIP_2K,
  "4K": CANVAS_VIDEO_CREDITS_CLIP_4K,
};

/**
 * Seedance 五模式家族（2.5 / 2.6 / 2.6 Flash）按引擎单独取价。站长 2026-12-20 定案，数字不得改。
 *
 * 换算：1 积分零售价值 ≈ ¥0.65 ≈ **$0.0903**（$1≈¥7.2）。
 * 注意 EvoLink 自己的 credit（≈$0.0147）是它的计价单位，**不是**站内积分价值。
 * 成本 = EvoLink 站长帐号费率（720p）；1080p：2.6 = 720p × 2.5（15 秒 $11.71），
 * Flash = 720p × 2（EvoLink 试算 15 秒 $4.56，即 $0.304/s）。毛利 = 1 − 成本 ÷ 售价。
 *
 * | 引擎 | 档 | 上游费率 | 成本（积分） | 售价 | 毛利 |
 * |---|---|---|---|---|---|
 * | 2.5 | 单段 ≤15s 720p | $0.295/s × 15 = $4.43 | ≈49 | 98 | ≈50% |
 * | 2.5 | 加长 30s 720p | $0.295/s × 30 = $8.85 | ≈98 | 196 | ≈50% |
 * | 2.5 | 漫剧分段（30s 段） | ≈98 | 172（不动） | ≈43% |
 * | 2.6 | 单段 720p | $0.312/s × 15 = $4.68 | ≈51.8 | 173 | ≈70% |
 * | 2.6 | 加长 720p | $9.36 | ≈103.7 | 346 | ≈70% |
 * | 2.6 | 单段 1080p | $0.78/s × 15 = $11.70 | ≈129.6 | 433 | ≈70% |
 * | 2.6 | 加长 1080p | $23.40 | ≈259.1 | 866 | ≈70% |
 * | 2.6 | 漫剧分段（30s 720p 段） | ≈103.7 | 346（整集 4 段 1384） | ≈70% |
 * | Flash | 单段 720p | $0.152/s × 15 = $2.28 | ≈25.2 | 84 | ≈70% |
 * | Flash | 加长 720p | $4.56 | ≈50.5 | 168 | ≈70% |
 * | Flash | 单段 1080p | $0.304/s × 15 = $4.56 | ≈50.5 | 168 | ≈70% |
 * | Flash | 加长 1080p | $9.12 | ≈101.0 | 337 | ≈70% |
 * | Flash | 漫剧分段（30s 720p 段） | ≈50.5 | 168（整集 4 段 672） | ≈70% |
 *
 * 备用通道（WaveSpeed）官网折后价 2.6 720p $0.342/s、1080p $0.855/s；Flash $0.144 / $0.288，
 * 走备用时 2.6 毛利约降 3 个百分点，Flash 反而略升；扣费不随通道变（售价按引擎定，不按通道）。
 *
 * 漫剧分段按画质取段价（站长 2026-12-21：整集段保留 1080p）：
 * 2.6 720p 346 / 1080p 866；Flash 720p 168 / 1080p 337；2.5 只有 720p 172。
 * 1080p 段价 = 该引擎加长 1080p 价（30 秒段成本 2.6 ≈259.4、Flash ≈101.0 积分，毛利约 70%）。
 * 不传画质按 720p 段价。
 */
export type SeedanceFiveModePriceKey = "seedance-2.5" | "seedance-2.6" | "seedance-2.6-flash";
export const SEEDANCE_FIVE_MODE_PRICES: Readonly<
  Record<
    SeedanceFiveModePriceKey,
    {
      clip: Partial<Record<CanvasVideoResolution, number>>;
      long: Partial<Record<CanvasVideoResolution, number>>;
      episodeSegment: Partial<Record<CanvasVideoResolution, number>>;
    }
  >
> = {
  "seedance-2.5": { clip: { "720p": 98 }, long: { "720p": 196 }, episodeSegment: { "720p": 172 } },
  "seedance-2.6": {
    clip: { "720p": 173, "1080p": 433 },
    long: { "720p": 346, "1080p": 866 },
    episodeSegment: { "720p": 346, "1080p": 866 },
  },
  "seedance-2.6-flash": {
    clip: { "720p": 84, "1080p": 168 },
    long: { "720p": 168, "1080p": 337 },
    episodeSegment: { "720p": 168, "1080p": 337 },
  },
};

/** 计价用：别名 → 五模式家族价表键；不是家族成员返回 null */
export function seedanceFiveModePriceKey(videoModel?: string | null): SeedanceFiveModePriceKey | null {
  const k = canvasVideoModelPricingKey(videoModel);
  return k === "seedance-2.5" || k === "seedance-2.6" || k === "seedance-2.6-flash" ? k : null;
}

/** 2.6 / 2.6 Flash（不含 2.5）判定 */
export function isSeedance26PricedVideoModel(videoModel?: string | null): boolean {
  const k = seedanceFiveModePriceKey(videoModel);
  return k === "seedance-2.6" || k === "seedance-2.6-flash";
}

/**
 * HappyWan 1.0 标准 / Prime（站长 2026-12-21 裁定接入，价按约七成毛利；数字不得改）。
 *
 * 换算同上：1 积分 ≈ $0.0903。成本取 EvoLink 站长帐号费率（本机知识库 2026-12-20 入库；
 * get_model 2026-12-21 复核：标准 480p 起价 $0.043/s、Prime $0.061/s，720p / 1080p 依次 ×2 / ×4）。
 *
 * | 引擎 | 档 | 上游费率 | 成本（积分） | 售价 | 毛利 |
 * |---|---|---|---|---|---|
 * | 标准 | 单段 ≤15s 720p | $0.085/s × 15 = $1.275 | ≈14.1 | 47 | ≈70% |
 * | 标准 | 加长 ≤30s 720p | $2.55 | ≈28.2 | 94 | ≈70% |
 * | 标准 | 单段 1080p | $0.170/s × 15 = $2.55 | ≈28.2 | 94 | ≈70% |
 * | 标准 | 加长 1080p | $5.10 | ≈56.5 | 188 | ≈70% |
 * | Prime | 单段 720p | $0.126/s × 15 = $1.89 | ≈20.9 | 70 | ≈70% |
 * | Prime | 加长 720p | $3.78 | ≈41.9 | 140 | ≈70% |
 * | Prime | 单段 1080p | $0.252/s × 15 = $3.78 | ≈41.9 | 140 | ≈70% |
 * | Prime | 加长 1080p | $7.56 | ≈83.7 | 279 | ≈70% |
 *
 * 漫剧整集段 = 该画质加长价（比照 2.6 口径；段长约 30 秒）：标准 94 / 188，Prime 140 / 279。
 * 产品时长封顶 30 秒（上游可到 45，45 秒档未定价不卖）。
 * 带参考视频时上游按「输入视频秒数 + 输出秒数」同一单价计费：售价另按参考视频总秒数加价，
 * 见 `HAPPYWAN_REFERENCE_VIDEO_CREDITS_PER_SEC`（站长口径：给了目标毛利由代理定价，维持约 70%）。
 */
export const HAPPYWAN_PRICES: Readonly<
  Record<
    HappyWanVideoModel,
    {
      clip: Partial<Record<CanvasVideoResolution, number>>;
      long: Partial<Record<CanvasVideoResolution, number>>;
      episodeSegment: Partial<Record<CanvasVideoResolution, number>>;
    }
  >
> = {
  "happywan-1.0": {
    clip: { "720p": 47, "1080p": 94 },
    long: { "720p": 94, "1080p": 188 },
    episodeSegment: { "720p": 94, "1080p": 188 },
  },
  "happywan-1.0-prime": {
    clip: { "720p": 70, "1080p": 140 },
    long: { "720p": 140, "1080p": 279 },
    episodeSegment: { "720p": 140, "1080p": 279 },
  },
};

/** HappyWan 上游每秒成本（美元，EvoLink 站长帐号费率；输入视频秒与输出秒同价） */
export const HAPPYWAN_COST_USD_PER_SEC: Readonly<
  Record<HappyWanVideoModel, Readonly<Record<"720p" | "1080p", number>>>
> = {
  "happywan-1.0": { "720p": 0.085, "1080p": 0.17 },
  "happywan-1.0-prime": { "720p": 0.126, "1080p": 0.252 },
};
/** 站内 1 积分零售价值（美元）与参考视频加价的目标毛利 */
export const CANVAS_CREDIT_RETAIL_USD = 0.0903;
export const HAPPYWAN_REFERENCE_VIDEO_TARGET_MARGIN = 0.7;

/**
 * HappyWan 参考视频加价：每 1 秒参考视频加收的积分 = 该档每秒成本 ÷ 0.3 ÷ 0.0903，向上取整。
 * 结果：标准 720p 4 / 1080p 7；Prime 720p 5 / 1080p 10（积分 / 参考秒）。
 * 最坏情形（45 秒参考 + 30 秒成片）各档毛利仍 ≥ 69%（见 happyWanPricing.test）。
 */
export const HAPPYWAN_REFERENCE_VIDEO_CREDITS_PER_SEC: Readonly<
  Record<HappyWanVideoModel, Readonly<Record<"720p" | "1080p", number>>>
> = Object.fromEntries(
  (Object.keys(HAPPYWAN_COST_USD_PER_SEC) as HappyWanVideoModel[]).map((model) => [
    model,
    Object.fromEntries(
      (["720p", "1080p"] as const).map((res) => [
        res,
        Math.ceil(
          HAPPYWAN_COST_USD_PER_SEC[model][res] /
            (1 - HAPPYWAN_REFERENCE_VIDEO_TARGET_MARGIN) /
            CANVAS_CREDIT_RETAIL_USD -
            1e-9,
        ),
      ]),
    ),
  ]),
) as Record<HappyWanVideoModel, Record<"720p" | "1080p", number>>;

/** HappyWan 参考视频加价（积分）：秒数向上取整；无参考视频为 0 */
export function happyWanReferenceVideoSurchargeCredits(input: {
  videoModel?: string | null;
  resolution?: string | null;
  referenceVideoSec?: number | null;
}): number {
  const model = normalizeHappyWanVideoModel(input.videoModel);
  if (!model) return 0;
  const sec = Number(input.referenceVideoSec);
  if (!Number.isFinite(sec) || sec <= 0) return 0;
  const res = resolveCanvasVideoResolution(model, input.resolution);
  const perSec = HAPPYWAN_REFERENCE_VIDEO_CREDITS_PER_SEC[model][res === "1080p" ? "1080p" : "720p"];
  return Math.ceil(sec - 1e-9) * perSec;
}

/**
 * 一次成片请求应扣的积分。
 *
 * 漫剧分段走整集折算价（172）；自由画布单段按时长分档，15 秒内再按画质分四价。
 * 加长档（>15 秒）只有 2.5 一条路，固定 720p，不吃画质参数。
 *
 * 已知口径问题（待用户拍板，本轮不动实收）：172 是按 2.5 的 30 秒段折的，
 * 但对 6 段/8 段的 15 秒引擎也照收 172，比自由画布同规格单段（118）还贵，
 * 等于走整集流水线反而更亏。要么按引擎分段价，要么把整集总额封在 688。
 */
export function canvasVideoClipCredits(input: CanvasVideoPricingInput): number {
  // Mini 一个价：上游只有 480p/720p 且最长 15 秒，没有可分的画质档与加长档
  if (isMiniPricedVideoModel(input.videoModel)) {
    return input.isEpisodeSegment
      ? MANHUA_EPISODE_CREDITS_PER_SEGMENT_MINI
      : CANVAS_VIDEO_CREDITS_CLIP_MINI;
  }
  // 2.5 / 2.6 / 2.6 Flash：按引擎单独取价（见 SEEDANCE_FIVE_MODE_PRICES）
  const fiveModeKey = seedanceFiveModePriceKey(input.videoModel);
  if (fiveModeKey && !(fiveModeKey === "seedance-2.5" && input.freezeSeedance25LegacyPrice)) {
    const table = SEEDANCE_FIVE_MODE_PRICES[fiveModeKey];
    const res = resolveCanvasVideoResolution(input.videoModel, input.resolution);
    if (input.isEpisodeSegment) {
      const segPrice = table.episodeSegment[res] ?? table.episodeSegment["720p"];
      if (segPrice == null) throw new Error(`成片引擎 ${fiveModeKey} 没有漫剧段定价`);
      return segPrice;
    }
    const sec = Number(input.durationSec);
    const isLong = Number.isFinite(sec) && sec > CANVAS_VIDEO_LONG_CLIP_THRESHOLD_SEC;
    const price = (isLong ? table.long : table.clip)[res];
    if (price == null) throw new Error(`成片引擎 ${fiveModeKey} 没有 ${res} 的定价`);
    return price;
  }
  // HappyWan 标准 / Prime：按引擎单独取价（见 HAPPYWAN_PRICES）
  const happyWanKey = normalizeHappyWanVideoModel(input.videoModel);
  if (happyWanKey) {
    const table = HAPPYWAN_PRICES[happyWanKey];
    const res = resolveCanvasVideoResolution(happyWanKey, input.resolution);
    // 参考视频按输入秒数另计（上游输入秒与输出秒同价）
    const surcharge = happyWanReferenceVideoSurchargeCredits({
      videoModel: happyWanKey,
      resolution: res,
      referenceVideoSec: input.referenceVideoSec,
    });
    if (input.isEpisodeSegment) {
      const segPrice = table.episodeSegment[res] ?? table.episodeSegment["720p"];
      if (segPrice == null) throw new Error(`成片引擎 ${happyWanKey} 没有漫剧段定价`);
      return segPrice + surcharge;
    }
    const sec = Number(input.durationSec);
    const isLong = Number.isFinite(sec) && sec > CANVAS_VIDEO_LONG_CLIP_THRESHOLD_SEC;
    const price = (isLong ? table.long : table.clip)[res];
    if (price == null) throw new Error(`成片引擎 ${happyWanKey} 没有 ${res} 的定价`);
    return price + surcharge;
  }
  if (input.isEpisodeSegment) return MANHUA_EPISODE_CREDITS_PER_SEGMENT;
  // 按引擎钳制后再取价：上游出不来的档不能收钱
  const base =
    CANVAS_VIDEO_CREDITS_BY_RESOLUTION[
      resolveCanvasVideoResolution(input.videoModel, input.resolution)
    ];
  const sec = Number(input.durationSec);
  if (Number.isFinite(sec) && sec > CANVAS_VIDEO_LONG_CLIP_THRESHOLD_SEC) {
    /**
     * 加长档也要吃画质。
     *
     * 原来这里直接 `return CANVAS_VIDEO_CREDITS_CLIP_LONG`，长片判断压在画质查表**之前**，
     * 于是画质参数被整条吞掉：一条 30 秒 4K 只收 240，而 15 秒 4K 收 688 —— **越长越便宜**，
     * 用户只要把时长拉过 15 秒就能拿高画质当白菜价。
     *
     * 改成按同一倍率抬：`长档 = 该画质基础价 × (240 / 118)`。720p 长档仍是 240 不变，
     * 不动既有实收；其余画质按各自基础价等比例上去。
     */
    return Math.round((base * CANVAS_VIDEO_CREDITS_CLIP_LONG) / CANVAS_VIDEO_CREDITS_CLIP);
  }
  return base;
}

/**
 * 一集实收合计 = 段价 × 该引擎实际段数。
 *
 * 不能直接印 `MANHUA_EPISODE_CREDITS`：688 只在 4 段（2.5）时成立，
 * 6 段引擎实收 1032、8 段实收 1376。段数由调用方从漫剧段表传进来，
 * 这里不 import `manhuaSeedanceLayout` 以免把段表耦合进计价底层模块。
 */
export function manhuaEpisodeTotalCredits(input: {
  videoModel?: string | null;
  /** 该集实际段数；缺省按 688 的 4 段口径 */
  segmentCount?: number | null;
}): number {
  const perSegment = canvasVideoClipCredits({
    isEpisodeSegment: true,
    videoModel: input.videoModel,
  });
  const raw = Math.floor(Number(input.segmentCount));
  const segments = Number.isFinite(raw) && raw > 0
    ? raw
    : isMiniPricedVideoModel(input.videoModel)
      ? MANHUA_EPISODE_SEGMENTS_FOR_PRICING_MINI
      : MANHUA_EPISODE_SEGMENTS_FOR_PRICING;
  return perSegment * segments;
}

/** 对外可读的计费说明（可放 toast / 节点角标） */
export function describeCanvasVideoClipPrice(
  input: CanvasVideoPricingInput & { episodeSegmentCount?: number | null },
): string {
  const credits = canvasVideoClipCredits(input);
  if (input.isEpisodeSegment) {
    const episodeTotal = manhuaEpisodeTotalCredits({
      videoModel: input.videoModel,
      segmentCount: input.episodeSegmentCount,
    });
    return `${credits} 积分/段（整集 ${episodeTotal}）`;
  }
  return `${credits} 积分/段`;
}

/** FFmpeg补帧按目标帧率及每开始30秒计价。 */
export function canvasVideoFrameCredits(durationSec: number, targetFps: 30 | 60, _opts?: { freeform?: boolean }): number {
  if (targetFps !== 30 && targetFps !== 60) throw new Error("补帧目标只支持30或60帧");
  return canvasVideoEnhanceBillingUnits(durationSec) * (targetFps === 60 ? 49 : 19);
}
