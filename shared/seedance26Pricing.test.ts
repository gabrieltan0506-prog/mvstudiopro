import { describe, expect, it } from "vitest";
import {
  SEEDANCE_FIVE_MODE_PRICES,
  canvasVideoClipCredits,
  canvasVideoResolutionsForModel,
  canvasVideoResolutionsForScope,
  manhuaEpisodeTotalCredits,
  resolveCanvasVideoResolutionForScope,
  resolveCanvasVideoResolution,
} from "./canvasGenerationPricing";
import {
  SEEDANCE_26_BYTEPLUS_MODEL_IDS,
  clampSeedanceDuration,
  isSeedanceFiveModeVersion,
  normalizeSeedanceQuality,
  parseSeedanceVersion,
  resolveSeedanceModelId,
} from "./seedanceEvolinkModels";
import { parseSeedanceProductVersion } from "./seedanceOpenRouterModels";
import {
  formatSeedance26WavespeedPrompt,
  isSeedance26WavespeedFallbackMode,
  resolveSeedance26WavespeedPath,
} from "./seedanceWavespeedModels";
import {
  isSeedanceFiveModeVideoModel,
  manhuaClipMaxDurationSecForVideoModel,
  resolveManhuaSeedanceLayoutProfile,
  seedanceFiveModeVersionForVideoModel,
} from "./manhuaSeedanceLayout";

const clip = (videoModel: string, resolution: string, durationSec = 15) =>
  canvasVideoClipCredits({ videoModel, resolution, durationSec });

describe("Seedance 2.6 / Flash 定价（站长 2026-12-20 定案）", () => {
  it("2.6：720p 173 / 加长 346；1080p 433 / 加长 866；漫剧段 346、整集 1384", () => {
    expect(clip("seedance-2.6", "720p")).toBe(173);
    expect(clip("seedance-2.6", "720p", 30)).toBe(346);
    expect(clip("seedance-2.6", "1080p")).toBe(433);
    expect(clip("seedance-2.6", "1080p", 30)).toBe(866);
    expect(canvasVideoClipCredits({ videoModel: "seedance-2.6", isEpisodeSegment: true })).toBe(346);
    expect(manhuaEpisodeTotalCredits({ videoModel: "seedance-2.6" })).toBe(1384);
  });

  it("2.6 Flash：720p 84 / 加长 168；1080p 168 / 加长 337；漫剧段 168、整集 672", () => {
    expect(clip("seedance-2.6-flash", "720p")).toBe(84);
    expect(clip("seedance-2.6-flash", "720p", 30)).toBe(168);
    expect(clip("seedance-2.6-flash", "1080p")).toBe(168);
    expect(clip("seedance-2.6-flash", "1080p", 30)).toBe(337);
    expect(canvasVideoClipCredits({ videoModel: "seedance-2.6-flash", isEpisodeSegment: true })).toBe(168);
    expect(manhuaEpisodeTotalCredits({ videoModel: "seedance-2.6-flash" })).toBe(672);
  });

  it("2.5 降价：单段 98、加长 196；漫剧段 172 不动（整集 688）", () => {
    expect(clip("seedance-2.5", "720p")).toBe(98);
    expect(clip("seedance-2.5", "720p", 30)).toBe(196);
    // 2.5 没有 1080p：钳回 720p 价，不按 1080p 收
    expect(clip("seedance-2.5", "1080p")).toBe(98);
    expect(canvasVideoClipCredits({ videoModel: "seedance-2.5", isEpisodeSegment: true })).toBe(172);
    expect(manhuaEpisodeTotalCredits({ videoModel: "seedance-2.5" })).toBe(688);
    // 别名同价
    expect(clip("2.5", "720p")).toBe(98);
  });

  it("旧价开关仍给出 2.5 旧价 118 / 240（只供代码动画在途旧镜头结算）", () => {
    expect(
      canvasVideoClipCredits({ videoModel: "seedance-2.5", resolution: "720p", durationSec: 15, freezeSeedance25LegacyPrice: true }),
    ).toBe(118);
    expect(
      canvasVideoClipCredits({ videoModel: "seedance-2.5", resolution: "720p", durationSec: 30, freezeSeedance25LegacyPrice: true }),
    ).toBe(240);
  });

  it("其他引擎价格一律不动", () => {
    expect(clip("seedance-2.0", "720p")).toBe(118);
    expect(clip("seedance-2.0", "720p", 30)).toBe(240);
    expect(clip("seedance-2.0", "1080p")).toBe(268);
    expect(clip("seedance-2.0", "4K")).toBe(688);
    expect(clip("seedance-2.0-fast", "720p")).toBe(118);
    expect(clip("seedance-2.0-mini", "720p")).toBe(39);
    expect(canvasVideoClipCredits({ videoModel: "seedance-2.0-mini", isEpisodeSegment: true })).toBe(28);
    expect(clip("minimax-hailuo-3", "720p")).toBe(118);
    expect(clip("minimax-hailuo-3", "2K")).toBe(388);
    expect(clip("happyhorse-1.1", "720p")).toBe(118);
    expect(clip("wan-3.0", "720p")).toBe(118);
    expect(clip("wan-3.0", "720p", 30)).toBe(240);
    expect(canvasVideoClipCredits({ videoModel: "seedance-2.0", isEpisodeSegment: true })).toBe(172);
    expect(canvasVideoClipCredits({ videoModel: "minimax-hailuo-3", isEpisodeSegment: true })).toBe(172);
    // 不传引擎（旧调用）仍是旧口径
    expect(canvasVideoClipCredits({ durationSec: 15 })).toBe(118);
  });

  it("毛利：2.6 与 Flash 720p 各档 ≥ 69%；2.5 单段 / 加长约 50%（1 积分≈$0.0903）", () => {
    const usdPerCredit = 0.0903;
    const margin = (price: number, usdPerSec: number, sec: number) => 1 - (usdPerSec * sec) / usdPerCredit / price;
    expect(margin(173, 0.312, 15)).toBeGreaterThan(0.69);
    expect(margin(346, 0.312, 30)).toBeGreaterThan(0.69);
    expect(margin(433, 0.78, 15)).toBeGreaterThan(0.69);
    expect(margin(866, 0.78, 30)).toBeGreaterThan(0.69);
    expect(margin(84, 0.152, 15)).toBeGreaterThan(0.69);
    expect(margin(168, 0.152, 30)).toBeGreaterThan(0.69);
    // Flash 1080p = 720p × 2（EvoLink 试算 15 秒 $4.56）
    expect(margin(168, 0.304, 15)).toBeGreaterThan(0.69);
    expect(margin(337, 0.304, 30)).toBeGreaterThan(0.69);
    expect(margin(98, 0.295, 15)).toBeGreaterThan(0.49);
    expect(margin(196, 0.295, 30)).toBeGreaterThan(0.49);
    expect(SEEDANCE_FIVE_MODE_PRICES["seedance-2.5"].episodeSegment["720p"]).toBe(172);
  });
});

describe("画质钳制：2.6 / Flash 只有 720p 与 1080p", () => {
  it("产品层可选档", () => {
    expect(canvasVideoResolutionsForModel("seedance-2.6")).toEqual(["720p", "1080p"]);
    expect(canvasVideoResolutionsForModel("seedance-2.6-flash")).toEqual(["720p", "1080p"]);
    expect(canvasVideoResolutionsForModel("seedance-2.5")).toEqual(["720p"]);
  });

  it("480p / 2K / 4K 一律钳回 720p，1080p 保留", () => {
    for (const model of ["seedance-2.6", "seedance-2.6-flash"]) {
      expect(resolveCanvasVideoResolution(model, "480p")).toBe("720p");
      expect(resolveCanvasVideoResolution(model, "4K")).toBe("720p");
      expect(resolveCanvasVideoResolution(model, "2K")).toBe("720p");
      expect(resolveCanvasVideoResolution(model, "1080p")).toBe("1080p");
      // 4K 收 720p 价，不会按 2.0 的 4K 价扣
      expect(clip(model, "4K")).toBe(model === "seedance-2.6" ? 173 : 84);
    }
  });

  it("上游层同样钳死：2.6 两档 normalizeSeedanceQuality 只出 720p / 1080p", () => {
    expect(normalizeSeedanceQuality("2.6", "480p")).toBe("720p");
    expect(normalizeSeedanceQuality("2.6", "4k")).toBe("720p");
    expect(normalizeSeedanceQuality("2.6", "1080p")).toBe("1080p");
    expect(normalizeSeedanceQuality("2.6-flash", "1080p")).toBe("1080p");
    expect(normalizeSeedanceQuality("2.6-flash", "480p")).toBe("720p");
    // 2.5 不变
    expect(normalizeSeedanceQuality("2.5", "1080p")).toBe("720p");
  });
});

describe("型号 ID 映射", () => {
  it("EvoLink 2.6 五模型", () => {
    expect(resolveSeedanceModelId("2.6", "text_to_video")).toBe("seedance-2.6-text-to-video");
    expect(resolveSeedanceModelId("2.6", "image_to_video")).toBe("seedance-2.6-image-to-video");
    expect(resolveSeedanceModelId("2.6", "reference_to_video")).toBe("seedance-2.6-reference-to-video");
    expect(resolveSeedanceModelId("2.6", "video_edit")).toBe("seedance-2.6-video-edit");
    expect(resolveSeedanceModelId("2.6", "video_extend")).toBe("seedance-2.6-video-extend");
  });

  it("EvoLink 2.6 Flash 五模型", () => {
    expect(resolveSeedanceModelId("2.6-flash", "text_to_video")).toBe("seedance-2.6-flash-text-to-video");
    expect(resolveSeedanceModelId("2.6-flash", "image_to_video")).toBe("seedance-2.6-flash-image-to-video");
    expect(resolveSeedanceModelId("2.6-flash", "reference_to_video")).toBe("seedance-2.6-flash-reference-to-video");
    expect(resolveSeedanceModelId("2.6-flash", "video_edit")).toBe("seedance-2.6-flash-video-edit");
    expect(resolveSeedanceModelId("2.6-flash", "video_extend")).toBe("seedance-2.6-flash-video-extend");
  });

  it("2.5 / 2.0 映射不变", () => {
    expect(resolveSeedanceModelId("2.5", "video_edit")).toBe("seedance-2.5-video-edit");
    expect(resolveSeedanceModelId("2.0", "image_to_video")).toBe("seedance-2.0-image-to-video");
    expect(() => resolveSeedanceModelId("2.0", "video_edit")).toThrow();
  });

  it("WaveSpeed 备用路径只开文生 / 图生 / 参考", () => {
    expect(resolveSeedance26WavespeedPath("2.6", "text_to_video")).toBe("/api/v3/bytedance/seedance-2.6/text-to-video");
    expect(resolveSeedance26WavespeedPath("2.6", "image_to_video")).toBe("/api/v3/bytedance/seedance-2.6/image-to-video");
    expect(resolveSeedance26WavespeedPath("2.6-flash", "reference_to_video")).toBe(
      "/api/v3/bytedance/seedance-2.6-flash/reference-to-video",
    );
    expect(() => resolveSeedance26WavespeedPath("2.6", "video_edit")).toThrow();
    expect(() => resolveSeedance26WavespeedPath("2.6", "video_extend")).toThrow();
    expect(isSeedance26WavespeedFallbackMode("video_edit")).toBe(false);
    expect(isSeedance26WavespeedFallbackMode("reference_to_video")).toBe(true);
  });

  it("BytePlus 型号 ID 只作备用常量", () => {
    expect(SEEDANCE_26_BYTEPLUS_MODEL_IDS["2.6"]).toBe("dreamina-seedance-2-6-261215");
    expect(SEEDANCE_26_BYTEPLUS_MODEL_IDS["2.6-flash"]).toBe("dreamina-seedance-2-6-flash-261215");
  });

  it("WaveSpeed 引用写法 @image1 → @Image 1", () => {
    expect(formatSeedance26WavespeedPrompt("@image1 走向 @video2，配 @audio1")).toBe("@Image 1 走向 @Video 2，配 @Audio 1");
  });
});

describe("版本解析：选 2.6 不得默默落回 2.5 / 2.0", () => {
  it("服务端版本解析", () => {
    expect(parseSeedanceProductVersion("2.6")).toBe("2.6");
    expect(parseSeedanceProductVersion("2.6-flash")).toBe("2.6-flash");
    expect(parseSeedanceVersion("2.6")).toBe("2.6");
    expect(parseSeedanceVersion("2.6-flash")).toBe("2.6-flash");
    // fast 与 flash 不能混
    expect(parseSeedanceProductVersion("fast")).toBe("2.0-fast");
    expect(isSeedanceFiveModeVersion("2.6")).toBe(true);
    expect(isSeedanceFiveModeVersion("2.6-flash")).toBe(true);
    expect(isSeedanceFiveModeVersion("2.0")).toBe(false);
  });

  it("时长 4–30 秒，与 2.5 同", () => {
    expect(clampSeedanceDuration("2.6", 30)).toBe(30);
    expect(clampSeedanceDuration("2.6-flash", 45)).toBe(30);
    expect(clampSeedanceDuration("2.6", 2)).toBe(4);
  });

  it("漫剧段表：2.6 / Flash 比照 2.5 的 4 段 × 30 秒", () => {
    for (const model of ["seedance-2.6", "seedance-2.6-flash"]) {
      const p = resolveManhuaSeedanceLayoutProfile(model, "long");
      expect(p.videoModel).toBe(model);
      expect(p.segmentCount).toBe(4);
      expect(p.durationSecPerSegment).toBe(30);
      expect(manhuaClipMaxDurationSecForVideoModel(model)).toBe(30);
      expect(isSeedanceFiveModeVideoModel(model)).toBe(true);
    }
    expect(seedanceFiveModeVersionForVideoModel("seedance-2.6")).toBe("2.6");
    expect(seedanceFiveModeVersionForVideoModel("seedance-2.6-flash")).toBe("2.6-flash");
    expect(seedanceFiveModeVersionForVideoModel("seedance-2.0")).toBeNull();
  });
});

describe("画质选单：2.6 / Flash 漫剧整集段保留 1080p，按画质取段价", () => {
  it("整集段列 720p / 1080p，段价 346/866 与 168/337，不传画质按 720p", () => {
    const seg = (videoModel: string, resolution?: string) =>
      canvasVideoClipCredits({ isEpisodeSegment: true, videoModel, resolution });
    for (const model of ["seedance-2.6", "seedance-2.6-flash"]) {
      expect(canvasVideoResolutionsForScope(model, { isEpisodeSegment: true })).toEqual(["720p", "1080p"]);
      expect(resolveCanvasVideoResolutionForScope(model, "1080p", { isEpisodeSegment: true })).toBe("1080p");
    }
    expect(seg("seedance-2.6")).toBe(346);
    expect(seg("seedance-2.6", "720p")).toBe(346);
    expect(seg("seedance-2.6", "1080p")).toBe(866);
    expect(seg("seedance-2.6", "4K")).toBe(346);
    expect(seg("seedance-2.6-flash")).toBe(168);
    expect(seg("seedance-2.6-flash", "1080p")).toBe(337);
    expect(seg("seedance-2.5", "1080p")).toBe(172);
  });
  it("自由画布单段仍可选 720p / 1080p", () => {
    for (const model of ["seedance-2.6", "seedance-2.6-flash"]) {
      expect(canvasVideoResolutionsForScope(model, { isEpisodeSegment: false })).toEqual(["720p", "1080p"]);
      expect(canvasVideoResolutionsForScope(model)).toEqual(["720p", "1080p"]);
      expect(resolveCanvasVideoResolutionForScope(model, "1080p")).toBe("1080p");
    }
  });
  it("其他引擎整集段选单不变", () => {
    expect(canvasVideoResolutionsForScope("seedance-2.0", { isEpisodeSegment: true })).toEqual(["720p", "1080p", "4K"]);
    expect(canvasVideoResolutionsForScope("minimax-hailuo-3", { isEpisodeSegment: true })).toEqual(["720p", "2K"]);
    expect(canvasVideoResolutionsForScope("seedance-2.5", { isEpisodeSegment: true })).toEqual(["720p"]);
  });
});
