import { describe, expect, it } from "vitest";
import {
  canvasVideoClipCredits,
  canvasVideoResolutionsForModel,
  HAPPYWAN_PRICES,
  HAPPYWAN_REFERENCE_VIDEO_CREDITS_PER_SEC,
  happyWanReferenceVideoSurchargeCredits,
  manhuaEpisodeTotalCredits,
} from "./canvasGenerationPricing";
import {
  clampHappyWanDuration,
  happyWanTierForVideoModel,
  normalizeHappyWanVideoModel,
  resolveHappyWanEvolinkModelId,
  resolveHappyWanMode,
} from "./happyWanEvolinkModels";

/** HappyWan 定价（站长 2026-12-21 接入，约七成毛利）：数字锁死，防被别的口径冲掉。 */
const CREDIT_USD = 0.0903;
/** EvoLink 站长帐号每秒成本（本机知识库 2026-12-20 入库） */
const COST_PER_SEC = {
  "happywan-1.0": { "720p": 0.085, "1080p": 0.17 },
  "happywan-1.0-prime": { "720p": 0.126, "1080p": 0.252 },
} as const;

describe("HappyWan 定价", () => {
  it.each([
    ["happywan-1.0", "720p", 15, false, 47],
    ["happywan-1.0", "720p", 30, false, 94],
    ["happywan-1.0", "1080p", 15, false, 94],
    ["happywan-1.0", "1080p", 30, false, 188],
    ["happywan-1.0-prime", "720p", 15, false, 70],
    ["happywan-1.0-prime", "720p", 30, false, 140],
    ["happywan-1.0-prime", "1080p", 15, false, 140],
    ["happywan-1.0-prime", "1080p", 30, false, 279],
    // 漫剧整集段 = 加长价
    ["happywan-1.0", "720p", 30, true, 94],
    ["happywan-1.0", "1080p", 30, true, 188],
    ["happywan-1.0-prime", "720p", 30, true, 140],
    ["happywan-1.0-prime", "1080p", 30, true, 279],
  ] as const)("%s %s %ss 段=%s → %s", (videoModel, resolution, durationSec, isEpisodeSegment, credits) => {
    expect(canvasVideoClipCredits({ videoModel, resolution, durationSec, isEpisodeSegment })).toBe(credits);
  });

  it("各档毛利约七成（≥ 69%）", () => {
    for (const [model, table] of Object.entries(HAPPYWAN_PRICES) as [keyof typeof COST_PER_SEC, (typeof HAPPYWAN_PRICES)[keyof typeof HAPPYWAN_PRICES]][]) {
      for (const res of ["720p", "1080p"] as const) {
        const clipCost = (COST_PER_SEC[model][res] * 15) / CREDIT_USD;
        const longCost = (COST_PER_SEC[model][res] * 30) / CREDIT_USD;
        expect(1 - clipCost / table.clip[res]!).toBeGreaterThanOrEqual(0.69);
        expect(1 - longCost / table.long[res]!).toBeGreaterThanOrEqual(0.69);
        expect(1 - longCost / table.episodeSegment[res]!).toBeGreaterThanOrEqual(0.69);
      }
    }
  });

  it("只卖 720p / 1080p；480p、4K 钳到 720p 价，不按未开放档收钱", () => {
    expect(canvasVideoResolutionsForModel("happywan-1.0")).toEqual(["720p", "1080p"]);
    expect(canvasVideoClipCredits({ videoModel: "happywan-1.0", resolution: "480p", durationSec: 15 })).toBe(47);
    expect(canvasVideoClipCredits({ videoModel: "happywan-1.0-prime", resolution: "4K", durationSec: 15 })).toBe(70);
  });

  it("不传画质按 720p；整集 4 段", () => {
    expect(canvasVideoClipCredits({ videoModel: "happywan-1.0", isEpisodeSegment: true })).toBe(94);
    expect(manhuaEpisodeTotalCredits({ videoModel: "happywan-1.0-prime", segmentCount: 4 })).toBe(560);
  });

  it("别名归一与档位", () => {
    expect(normalizeHappyWanVideoModel("HappyWan-Prime")).toBe("happywan-1.0-prime");
    expect(normalizeHappyWanVideoModel("happywan")).toBe("happywan-1.0");
    expect(normalizeHappyWanVideoModel("wan-3.0")).toBeNull();
    expect(happyWanTierForVideoModel("happywan-1.0-prime")).toBe("prime");
    expect(canvasVideoClipCredits({ videoModel: "happywan", durationSec: 15 })).toBe(47);
  });

  it("时长 2–30、模式按素材、型号 ID 照官方并可用 env 覆盖", () => {
    expect(clampHappyWanDuration(45)).toBe(30);
    expect(clampHappyWanDuration(1)).toBe(2);
    expect(resolveHappyWanMode({})).toBe("text-to-video");
    expect(resolveHappyWanMode({ audio: 1 })).toBe("reference-video");
    expect(resolveHappyWanEvolinkModelId("prime", "reference-video", {})).toBe("happywan-1.0-prime-reference-video");
    expect(resolveHappyWanEvolinkModelId("standard", "text-to-video", { HAPPYWAN_EVOLINK_T2V_MODEL: "happywan-1.1-text-to-video" })).toBe("happywan-1.1-text-to-video");
    expect(resolveHappyWanEvolinkModelId("standard", "text-to-video", { HAPPYWAN_EVOLINK_T2V_MODEL: "bogus model" })).toBe("happywan-1.0-text-to-video");
  });

  it("参考视频每秒加价 = 每秒成本 ÷ 0.3 ÷ 0.0903 向上取整", () => {
    expect(HAPPYWAN_REFERENCE_VIDEO_CREDITS_PER_SEC).toEqual({
      "happywan-1.0": { "720p": 4, "1080p": 7 },
      "happywan-1.0-prime": { "720p": 5, "1080p": 10 },
    });
    for (const [model, table] of Object.entries(COST_PER_SEC) as [keyof typeof COST_PER_SEC, Record<"720p" | "1080p", number>][]) {
      for (const res of ["720p", "1080p"] as const) {
        expect(HAPPYWAN_REFERENCE_VIDEO_CREDITS_PER_SEC[model][res]).toBe(Math.ceil(table[res] / 0.3 / CREDIT_USD));
      }
    }
  });

  it("扣费函数含参考视频加价：秒数向上取整，单段 / 加长 / 漫剧段都加", () => {
    expect(canvasVideoClipCredits({ videoModel: "happywan-1.0", resolution: "720p", durationSec: 15, referenceVideoSec: 10.2 })).toBe(47 + 11 * 4);
    expect(canvasVideoClipCredits({ videoModel: "happywan-1.0-prime", resolution: "1080p", durationSec: 30, referenceVideoSec: 30 })).toBe(279 + 300);
    expect(canvasVideoClipCredits({ videoModel: "happywan-1.0", isEpisodeSegment: true, referenceVideoSec: 30 })).toBe(94 + 120);
    expect(canvasVideoClipCredits({ videoModel: "happywan-1.0", durationSec: 15, referenceVideoSec: 0 })).toBe(47);
    // 非 HappyWan 引擎不吃这项
    expect(happyWanReferenceVideoSurchargeCredits({ videoModel: "seedance-2.6", referenceVideoSec: 30 })).toBe(0);
    expect(canvasVideoClipCredits({ videoModel: "seedance-2.6", durationSec: 15, referenceVideoSec: 30 })).toBe(173);
  });

  it.each([
    ["happywan-1.0", "720p"],
    ["happywan-1.0", "1080p"],
    ["happywan-1.0-prime", "720p"],
    ["happywan-1.0-prime", "1080p"],
  ] as const)("最坏情形 %s %s：45 秒参考 + 30 秒成片，毛利 ≥ 69%%（单段与漫剧段）", (model, res) => {
    const cost = ((45 + 30) * COST_PER_SEC[model][res]) / CREDIT_USD;
    const clip = canvasVideoClipCredits({ videoModel: model, resolution: res, durationSec: 30, referenceVideoSec: 45 });
    const seg = canvasVideoClipCredits({ videoModel: model, resolution: res, isEpisodeSegment: true, referenceVideoSec: 45 });
    expect(1 - cost / clip).toBeGreaterThanOrEqual(0.69);
    expect(1 - cost / seg).toBeGreaterThanOrEqual(0.69);
    // 15 秒成片 + 45 秒参考同样守住
    const cost15 = ((45 + 15) * COST_PER_SEC[model][res]) / CREDIT_USD;
    expect(1 - cost15 / canvasVideoClipCredits({ videoModel: model, resolution: res, durationSec: 15, referenceVideoSec: 45 })).toBeGreaterThanOrEqual(0.69);
  });
});
