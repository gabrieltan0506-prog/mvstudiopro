import { describe, expect, it } from "vitest";
import {
  novelCostRangeLabel,
  novelReviewCompareCostLabel,
  novelStepCostLabel,
  sameNovelQueueConfiguration,
} from "./novelCostLabel";
import { manhuaWriterCheapestModel, manhuaWriterSettleNote } from "./manhuaWriterCostLabel";
import { MANHUA_WRITER_EPISODE_CREDITS, MANHUA_WRITER_OPUS_EPISODE_CREDITS, manhuaWriterExpansionQuote } from "@shared/manhuaWriterModels";
import { novelLaneTierCredits } from "@shared/novelWorkspace";

const OPUS = novelLaneTierCredits("opus");

describe("小说送出前积分文案（12-20 降档收费）", () => {
  it("卓越 / 优秀 / 自动可能由更便宜的线路完成：写「最多」并注明按实际结算", () => {
    expect(novelStepCostLabel({ stage: "outline", modelPreference: "opus" })).toBe(
      `本次最多 ${OPUS} 积分（按实际完成的线路结算，可能更少）`
    );
    expect(novelStepCostLabel({ stage: "outline", modelPreference: "glm54" })).toBe(
      "本次最多 10 积分（按实际完成的线路结算，可能更少）"
    );
    expect(novelStepCostLabel({ stage: "outline", modelPreference: "auto" })).toContain("最多 10 积分");
  });
  it("最低档（完美）就是实扣：仍写原来的「本次 N 积分」", () => {
    expect(novelStepCostLabel({ stage: "outline", modelPreference: "hydrogen" })).toBe("本次 5 积分");
  });
  it("旧偏好值读出时按新档计价（carbon → 卓越）", () => {
    expect(novelStepCostLabel({ stage: "outline", modelPreference: "carbon" as never })).toContain(`最多 ${OPUS} 积分`);
  });
  it("审稿改稿两步各自可能降档", () => {
    expect(
      novelStepCostLabel({ stage: "revise", reviewModelPreference: "opus", rewriteModelPreference: "hydrogen" })
    ).toBe(`本次最多 ${OPUS + 5} 积分（按实际完成的线路结算，可能更少）`);
  });
  it("仿写正文有每集下限：下限不低于报价时不写「最多」", () => {
    const label = novelStepCostLabel({ stage: "chapter", modelPreference: "hydrogen", imitation: true });
    expect(label).not.toContain("最多");
  });
  it("多线路审稿对比：只选最低档时不写「最多」", () => {
    expect(novelReviewCompareCostLabel(["hydrogen"], 5)).toBe("本次 5 积分");
    expect(novelReviewCompareCostLabel(["glm54", "opus"], 50)).toContain("最多 50 积分");
    expect(novelCostRangeLabel(10, 10)).toBe("本次 10 积分");
  });
  it("批次配置：旧草稿存的旧线路值迁移后视为同一配置，其他改动仍判为不同", () => {
    const stored = JSON.stringify(["题", "方向", [], "glm", "", null, 1, 3]);
    expect(sameNovelQueueConfiguration(stored, JSON.stringify(["题", "方向", [], "glm54", "", null, 1, 3]))).toBe(true);
    expect(sameNovelQueueConfiguration(stored, JSON.stringify(["题", "新方向", [], "glm54", "", null, 1, 3]))).toBe(false);
    expect(sameNovelQueueConfiguration(stored, JSON.stringify(["题", "方向", [], "opus", "", null, 1, 3]))).toBe(false);
    expect(sameNovelQueueConfiguration("not json", "x")).toBe(false);
  });
});

describe("编剧室送出前积分文案", () => {
  it("线路三报价 80/集（12-20 上调），最低可能 6/集；线路一 / 二不写结算说明", () => {
    const cheapest = manhuaWriterCheapestModel();
    expect([MANHUA_WRITER_OPUS_EPISODE_CREDITS, MANHUA_WRITER_EPISODE_CREDITS]).toEqual([80, 6]);
    expect(manhuaWriterExpansionQuote(3, 0, "opus").credits).toBe(240);
    expect(manhuaWriterExpansionQuote(3, 0, "opus", cheapest).credits).toBe(18);
    expect(manhuaWriterSettleNote(240, 18)).toBe("（按实际完成的线路结算，可能更少）");
    expect(manhuaWriterSettleNote(18, manhuaWriterExpansionQuote(3, 0, "glm54", cheapest).credits)).toBe("");
  });
});
