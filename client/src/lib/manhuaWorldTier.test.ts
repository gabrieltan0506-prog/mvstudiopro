import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MANHUA_WORLD_LAYOUT_PAUSED_ZH,
  manhuaWorldChargeEnabledFrom,
  manhuaWorldModelIdForTier,
  manhuaWorldProgressStepIndex,
  manhuaWorldTierOfModel,
  manhuaWorldTierOptionZh,
  manhuaWorldTierSummaryZh,
} from "./manhuaWorldTier";
import { MANHUA_WORLD_PROGRESS_STEPS, MANHUA_WORLD_TIER_DISPLAY } from "@shared/manhuaWorldAtlasPricing";

const LEAK = /Atlas|World ?Labs|Marble|worldlabs/i;

describe("manhuaWorldTier", () => {
  it("maps tiers to model ids and back", () => {
    expect(manhuaWorldModelIdForTier("standard")).toBe("atlas-refined");
    expect(manhuaWorldModelIdForTier("draft")).toBe("atlas-draft");
    expect(manhuaWorldTierOfModel("atlas-draft")).toBe("draft");
    expect(manhuaWorldTierOfModel("marble-1.0-draft")).toBe("draft");
    expect(manhuaWorldTierOfModel("marble-1.1")).toBe("standard");
  });

  it("charge display only when the server switch is on", () => {
    expect(manhuaWorldChargeEnabledFrom(undefined)).toBe(false);
    expect(manhuaWorldChargeEnabledFrom({ canGenerate: true })).toBe(false);
    expect(manhuaWorldChargeEnabledFrom({ chargeEnabled: true })).toBe(true);
    expect(manhuaWorldTierOptionZh("standard", false)).toBe("正式（约 18–30 分钟）");
    expect(manhuaWorldTierOptionZh("draft", false)).toBe("草稿（约 1–3 分钟）");
    expect(manhuaWorldTierSummaryZh("standard", false)).not.toMatch(/积分/);
    expect(manhuaWorldTierOptionZh("standard", true)).toMatch(/240 积分/);
    expect(manhuaWorldTierSummaryZh("draft", true)).toMatch(/75 积分/);
  });

  it("progress step index reads step / progressStep", () => {
    expect(MANHUA_WORLD_PROGRESS_STEPS).toHaveLength(4);
    expect(manhuaWorldProgressStepIndex({ step: "pose" })).toBe(0);
    expect(manhuaWorldProgressStepIndex({ progressStep: "mesh" })).toBe(3);
    expect(manhuaWorldProgressStepIndex({ status: "running" })).toBe(-1);
    expect(manhuaWorldProgressStepIndex(null)).toBe(-1);
  });

  it("user-visible copy leaks no vendor names", () => {
    const visible = [
      MANHUA_WORLD_LAYOUT_PAUSED_ZH,
      ...MANHUA_WORLD_PROGRESS_STEPS.map(s => s.label),
      ...Object.values(MANHUA_WORLD_TIER_DISPLAY).flatMap(d => [d.label, d.etaText, d.hint]),
    ];
    expect(visible.filter(s => LEAK.test(s))).toEqual([]);
    for (const file of ["../components/canvas/ManhuaWorldStudio.tsx", "../components/canvas/ImageWorldStudio.tsx"]) {
      const src = readFileSync(new URL(file, import.meta.url), "utf8");
      const strings = Array.from(src.matchAll(/"((?:[^"\\]|\\.)*)"|>([^<>{}]+)</g))
        .map(m => m[1] ?? m[2] ?? "")
        .filter(s => /[一-鿿]/.test(s));
      expect(strings.filter(s => LEAK.test(s))).toEqual([]);
    }
  });
});
