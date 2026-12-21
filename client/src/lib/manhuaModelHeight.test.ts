import { describe, expect, it } from "vitest";
import {
  MANHUA_MODEL_HEIGHT_FALLBACK_M,
  resolveManhuaModelHeightM,
  trustedModelHeightM,
} from "@shared/manhuaModelHeight";
import { normalizeManhuaAsset3dRef } from "@shared/manhuaAsset3d";
import { buildStageSceneConfig, stageCameraRigs, type ManhuaStageCharacter } from "../components/canvas/ManhuaWorldStagePreview";
import { resolveManhuaStageActorModel } from "./manhuaStageActorModel";
import { createRigForm } from "./manhuaPrevisRigForm";
import { readFileSync } from "node:fs";

describe("2026-12-21 按模型实际尺寸摆人", () => {
  it("身高解析：显式值 > 量测值 > 1.7；一律夹 0.5–3 米；不可信值跳过", () => {
    expect(resolveManhuaModelHeightM(undefined, undefined)).toBe(MANHUA_MODEL_HEIGHT_FALLBACK_M);
    expect(resolveManhuaModelHeightM(undefined, 1.62)).toBe(1.62);
    expect(resolveManhuaModelHeightM(1.8, 1.62)).toBe(1.8);
    expect(resolveManhuaModelHeightM(0.2)).toBe(0.5);
    expect(resolveManhuaModelHeightM(5.4)).toBe(3);
    expect(resolveManhuaModelHeightM(NaN, -1, 0, "", null, 1.55)).toBe(1.55);
    expect(trustedModelHeightM(500)).toBeUndefined();
    expect(trustedModelHeightM(1.234567)).toBe(1.2346);
  });

  it("3D 引用保留量测身高；异常值丢弃", () => {
    const base = { status: "succeeded", taskId: "m3d_x", sourceImageUrl: "https://a/p.png", sourceVersion: "gs://b/p.png", glbGcsUri: "gs://b/m.glb", updatedAt: 1 };
    expect(normalizeManhuaAsset3dRef({ ...base, glbHeightM: 1.66 })?.glbHeightM).toBe(1.66);
    expect(normalizeManhuaAsset3dRef({ ...base, glbHeightM: -3 })?.glbHeightM).toBeUndefined();
    expect(normalizeManhuaAsset3dRef(base)).not.toHaveProperty("glbHeightM");
  });

  it("舞台人物：模型带量测身高时透传；舞台缺省仍退回 1.7", () => {
    const ref = {
      id: "char-a", role: "character", reviewStatus: "accepted", url: "https://a/p.png", gcsUri: "gs://b/p.png",
      model3d: { status: "succeeded", taskId: "m3d_x", sourceImageUrl: "https://a/p.png", sourceVersion: "gs://b/p.png", glbGcsUri: "gs://b/m.glb", glbUrl: "https://a/m.glb", glbHeightM: 1.58, updatedAt: 1 },
    };
    expect(resolveManhuaStageActorModel("char-a", [ref] as never)).toEqual({ glbUrl: "https://a/m.glb", glbHeightM: 1.58 });
    const characters: ManhuaStageCharacter[] = [
      { id: "a", labelZh: "甲", glbUrl: "https://a/m.glb", stagePoint: [0, 0], heightM: 1.58 },
      { id: "b", labelZh: "乙", glbUrl: "https://a/n.glb", stagePoint: [1, 0] },
    ];
    const config = buildStageSceneConfig({ spz500kUrl: "https://x/w.spz" }, characters, stageCameraRigs(characters).establish)!;
    expect(config.characters.map(c => c.heightM)).toEqual([1.58, MANHUA_MODEL_HEIGHT_FALLBACK_M]);
  });

  it("绑骨 / 预演表单初值用模型实际高度；已配置过的 riggedModel 原值不动", () => {
    expect(createRigForm(undefined, "m3d_x", "char-a", 1.62).targetHeight).toBe("1.62");
    expect(createRigForm(undefined, "m3d_x", "char-a").targetHeight).toBe("1.7");
    expect(createRigForm(undefined, "m3d_x", "char-a", 4.2).targetHeight).toBe("3");
    const editor = readFileSync(new URL("../components/canvas/ManhuaAutoRigEditor.tsx", import.meta.url), "utf8");
    expect(editor).toContain("targetHeight: resolveManhuaModelHeightM(modelHeightM)");
    const workbench = readFileSync(new URL("../components/ManhuaScriptWorkbench.tsx", import.meta.url), "utf8");
    expect(workbench).toContain("modelHeightM={autoRigEligibility.currentModel3d.glbHeightM}");
    expect(workbench).toContain("resolveManhuaModelHeightM(actor.riggedModel?.targetHeight, glbHeightM)");
  });
});
