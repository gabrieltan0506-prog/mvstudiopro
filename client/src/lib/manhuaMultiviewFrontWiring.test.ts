import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const omni = readFileSync(new URL("../pages/OmniCanvas.tsx", import.meta.url), "utf8");

describe("2026-12-21 四视角正面沿用原图：出图流程接线", () => {
  it("先检测原图白底，再按实际付费张数确认；沿用的正面不走改图", () => {
    const start = omni.indexOf("const generateManhua3dMultiviewViews = useCallback(");
    const block = omni.slice(start, omni.indexOf("const submitManhua3dMultiview = useCallback(", start));
    expect(block).toContain("shouldTryReuseOriginalFront({ targets, explicitViews: Boolean(views?.length), hasCurrentFront })");
    expect(block).toContain("decideManhuaMultiviewFrontSource(await detectManhuaPlainWhiteBackground(ref.url))");
    expect(block).toContain("const paidTargets = manhuaMultiviewPaidTargets(targets, frontSource);");
    expect(block).toContain("改出 ${paidTargets.length} 张白底视角图");
    expect(block).toContain("共 ${paidTargets.length} 次改图");
    expect(block).toContain("for (const view of paidTargets)");
    expect(block).not.toContain("for (const view of targets)");
    expect(block).toContain("originalFrontDraftView({ url: ref.url, gcsUri: ref.gcsUri })");
    // 检测在确认之前（确认框里的张数才是真的）
    expect(block.indexOf("detectManhuaPlainWhiteBackground")).toBeLessThan(block.indexOf("window.confirm"));
  });
  it("多视角建模提交：detailed 几何 + standard 贴图", () => {
    expect(omni).toContain('options: { geometryQuality: "detailed", textureQuality: "standard" }');
  });
});
