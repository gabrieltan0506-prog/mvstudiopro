import { describe, expect, it } from "vitest";
import type { StaticSiteWorld } from "@shared/staticSiteWorlds";
import { embedViewFor, readAllWithProgress, resolveEmbedWorld, slugFromEmbedPath, progressLabel, walkStep } from "./worldEmbedCore";

const sha = "e".repeat(64);
const base: StaticSiteWorld = {
  slug: "marble-old", sha256: sha, bytes: 8, objectName: `site-static-worlds/sha256/${sha}/w.spz`, generation: "1",
  temporaryHold: true, splatCoordinateSystem: "opencv", metricScaleFactor: 2, groundPlaneOffset: 0.5, verifiedAt: "2026-12-21T00:00:00Z",
};
const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9));

describe("3D 世界嵌入页逻辑", () => {
  it("只认 /embed/world/<合法 slug>，清单外一律 null", () => {
    expect(slugFromEmbedPath("/embed/world/marble-old")).toBe("marble-old");
    expect(slugFromEmbedPath("/embed/world/marble-old/")).toBe("marble-old");
    expect(slugFromEmbedPath("/embed/world/Marble")).toBeNull();
    expect(slugFromEmbedPath("/embed/world/%2e%2e")).toBeNull();
    expect(slugFromEmbedPath("/embed/world/a/b")).toBeNull();
    expect(slugFromEmbedPath("/embed/world/%E0%A4%A")).toBeNull();
    expect(resolveEmbedWorld("/embed/world/marble-old", [base])?.sha256).toBe(sha);
    expect(resolveEmbedWorld("/embed/world/nope", [base])).toBeNull();
  });
  it("Marble(opencv) 与 Atlas(rub) 同一实体点落到同一舞台位置；机位在人眼高度、往场景内看", () => {
    const cv = embedViewFor(base);
    const rub = embedViewFor({ ...base, splatCoordinateSystem: "rub" });
    // OpenCV (x,y,z) 对应 rub (x,-y,-z)
    close(cv.transform.toStage([1, 2, 3]), rub.transform.toStage([1, -2, -3]));
    close(cv.camera, rub.camera); close(cv.target, rub.target);
    // 与原点高度无关（Atlas 原点在地板上）：固定人眼高度，朝 +Y
    close(cv.camera, [0, 1.8, 1.35]); expect(cv.target[1]).toBeGreaterThan(cv.camera[1]);
    expect(Math.hypot(...cv.target.map((v, i) => v - cv.camera[i]))).toBeLessThan(0.1);
  });
  it("走动只在水平面、停在边界内", () => {
    close(walkStep([0, 1.8, 1.35], [0, 1.85, 1.3], 0.4), [0, 0.4, 0]);
    close(walkStep([0, 5.4, 1.35], [0, 5.45, 1.35], 1), [0, 0.1, 0]);
    close(walkStep([0, 1.2, 1.35], [0, 1.25, 1.35], -1), [0, -0.2, 0]);
    close(walkStep([0, 2, 1.35], [0, 2, 1.3], 1), [0, 0, 0]);
  });
  it("整档读取回报进度，字节数不符失败", async () => {
    const seen: number[] = [];
    const bytes = await readAllWithProgress(new Response(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])), 8, (r) => seen.push(r));
    expect(Array.from(bytes)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]); expect(seen.at(-1)).toBe(8);
    await expect(readAllWithProgress(new Response(new Uint8Array(4)), 8, () => {})).rejects.toThrow("truncated");
    await expect(readAllWithProgress(new Response(new Uint8Array(9)), 8, () => {})).rejects.toThrow("oversize");
    await expect(readAllWithProgress(new Response("x", { status: 404 }), 8, () => {})).rejects.toThrow("http_404");
    expect(progressLabel(4, 8)).toContain("50%");
  });
});
