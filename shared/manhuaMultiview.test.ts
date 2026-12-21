import { describe, expect, it } from "vitest";
import {
  buildManhuaMultiviewPrompt,
  computeManhuaMultiviewVersion,
  decideManhuaMultiviewFrontSource,
  evaluateManhuaMultiviewReadiness,
  evaluateManhuaPlainWhiteBorder,
  manhuaMultiviewPaidTargets,
  MULTIVIEW_MAX_NON_WHITE_FRACTION,
  originalFrontDraftView,
  shouldTryReuseOriginalFront,
  gsUriFromSignedGcsUrl,
  mergeManhuaMultiviewDraft,
  normalizeManhuaMultiviewDraft,
  orderManhuaMultiviewViews,
  type ManhuaMultiviewDraftView,
} from "./manhuaMultiview";

const signed = (name: string) =>
  `https://storage.googleapis.com/mv-bucket/generated/canvas-gpt-image2/${name}.png?X-Goog-Algorithm=GOOG4-RSA-SHA256&X-Goog-Signature=abc`;

function view(v: ManhuaMultiviewDraftView["view"], name: string = v, createdAt = 1): ManhuaMultiviewDraftView {
  return { view: v, url: signed(name), createdAt };
}

describe("manhuaMultiview", () => {
  it("签名链接还原 gs://，非 GCS 链接返回空", () => {
    expect(gsUriFromSignedGcsUrl(signed("front"))).toBe("gs://mv-bucket/generated/canvas-gpt-image2/front.png");
    expect(gsUriFromSignedGcsUrl("https://mv-bucket.storage.googleapis.com/a/b%20c.png?x=1")).toBe("gs://mv-bucket/a/b c.png");
    expect(gsUriFromSignedGcsUrl("https://cdn.example.com/x.png")).toBe("");
    expect(gsUriFromSignedGcsUrl("http://storage.googleapis.com/b/o.png")).toBe("");
    expect(gsUriFromSignedGcsUrl("not a url")).toBe("");
  });

  it("视角版本：签名轮换不变、重出一张即变、顺序固定前/左/后/右", () => {
    const a = [view("front"), view("left"), view("back"), view("right")];
    const b = a.map((v) => ({ ...v, url: v.url.replace("Signature=abc", "Signature=zzz") }));
    expect(computeManhuaMultiviewVersion(a)).toBe(computeManhuaMultiviewVersion(b));
    const c = [view("right"), view("back"), view("left"), view("front")];
    expect(computeManhuaMultiviewVersion(c)).toBe(computeManhuaMultiviewVersion(a));
    const d = [view("front"), view("left"), view("back"), view("right", "right-v2", 2)];
    expect(computeManhuaMultiviewVersion(d)).not.toBe(computeManhuaMultiviewVersion(a));
    expect(computeManhuaMultiviewVersion(a).length).toBeLessThanOrEqual(4_096);
  });

  it("超长身份退化为哈希且仍 ≤4096", () => {
    const long = MANHUA_VIEWS().map((v) => ({ view: v, url: `https://cdn.example.com/${"x".repeat(1_500)}/${v}.png`, createdAt: 1 }));
    const version = computeManhuaMultiviewVersion(long);
    expect(version.startsWith("mv1h:")).toBe(true);
    expect(version.length).toBeLessThanOrEqual(4_096);
  });

  it("同一视角保留最新一张并按顺序输出", () => {
    const ordered = orderManhuaMultiviewViews([view("left", "l1", 1), view("front"), view("left", "l2", 5)]);
    expect(ordered.map((v) => v.view)).toEqual(["front", "left"]);
    expect(ordered[1].url).toContain("l2");
  });

  it("就绪判定：缺正面拒、只一张拒、定妆图换版拒、2–4 张通过", () => {
    const sv = "gs://b/face.png";
    expect(evaluateManhuaMultiviewReadiness(undefined, sv)).toMatchObject({ ready: false });
    expect(evaluateManhuaMultiviewReadiness({ sourceVersion: sv, views: [view("left")], updatedAt: 1 }, sv)).toMatchObject({ ready: false, reasonZh: expect.stringContaining("正面") });
    expect(evaluateManhuaMultiviewReadiness({ sourceVersion: sv, views: [view("front")], updatedAt: 1 }, sv)).toMatchObject({ ready: false, missing: ["left", "back", "right"] });
    expect(evaluateManhuaMultiviewReadiness({ sourceVersion: "gs://b/other.png", views: [view("front"), view("left")], updatedAt: 1 }, sv)).toMatchObject({ ready: false, reasonZh: expect.stringContaining("已换") });
    const ok = evaluateManhuaMultiviewReadiness({ sourceVersion: sv, views: [view("front"), view("back")], updatedAt: 1 }, sv);
    expect(ok.ready).toBe(true);
    if (ok.ready) {
      expect(ok.views.map((v) => v.view)).toEqual(["front", "back"]);
      expect(ok.version.startsWith("mv1:")).toBe(true);
    }
  });

  it("归一化：坏视角/非 https 丢弃，全坏返回 undefined，gs:// 保留", () => {
    expect(normalizeManhuaMultiviewDraft(null)).toBeUndefined();
    expect(normalizeManhuaMultiviewDraft({ sourceVersion: "v", views: [{ view: "top", url: "https://a/x.png" }, { view: "front", url: "http://a/x.png" }] })).toBeUndefined();
    const d = normalizeManhuaMultiviewDraft({
      sourceVersion: "v",
      views: [{ view: "back", url: "https://a/b.png", gcsUri: "gs://a/b.png", createdAt: 3 }, { view: "front", url: "https://a/f.png", createdAt: "bad" }],
      updatedAt: 9,
    });
    expect(d).toEqual({
      sourceVersion: "v",
      updatedAt: 9,
      views: [
        { view: "front", url: "https://a/f.png", createdAt: 0 },
        { view: "back", url: "https://a/b.png", gcsUri: "gs://a/b.png", createdAt: 3 },
      ],
    });
  });

  it("合并：同版覆盖同视角保留其余，换版整组重来", () => {
    const sv = "gs://b/face.png";
    const d1 = mergeManhuaMultiviewDraft(undefined, sv, view("front"), 10);
    const d2 = mergeManhuaMultiviewDraft(d1, sv, view("left"), 11);
    const d3 = mergeManhuaMultiviewDraft(d2, sv, view("left", "left-v2", 12), 12);
    expect(d3.views.map((v) => v.view)).toEqual(["front", "left"]);
    expect(d3.views[1].url).toContain("left-v2");
    const d4 = mergeManhuaMultiviewDraft(d3, "gs://b/new-face.png", view("back"), 13);
    expect(d4.views.map((v) => v.view)).toEqual(["back"]);
    expect(d4.sourceVersion).toBe("gs://b/new-face.png");
  });

  it("0929 定妆图身份：草稿记签名 https、当前记同对象 gs://（或签名轮换）不算换图；别的对象仍算换图", () => {
    const gs = "gs://b/generated/墨屠.png";
    const signedOld = "https://storage.googleapis.com/b/generated/%E5%A2%A8%E5%B1%A0.png?X-Goog-Signature=old";
    const signedOther = "https://storage.googleapis.com/b/generated/other.png?X-Goog-Signature=old";
    const draft = { sourceVersion: signedOld, views: [view("front"), view("left")], updatedAt: 1 };
    expect(evaluateManhuaMultiviewReadiness(draft, gs).ready).toBe(true);
    expect(evaluateManhuaMultiviewReadiness(draft, signedOld.replace("old", "new")).ready).toBe(true);
    expect(evaluateManhuaMultiviewReadiness({ ...draft, sourceVersion: signedOther }, gs)).toMatchObject({ ready: false, reasonZh: expect.stringContaining("已换") });
    // 合并：同一张图的旧草稿保留其余视角，版本迁到当前写法
    const merged = mergeManhuaMultiviewDraft(draft, gs, view("back"), 2);
    expect(merged.views.map((v) => v.view)).toEqual(["front", "left", "back"]);
    expect(merged.sourceVersion).toBe(gs);
    expect(mergeManhuaMultiviewDraft({ ...draft, sourceVersion: signedOther }, gs, view("back"), 2).views.map((v) => v.view)).toEqual(["back"]);
  });

  it("提示词含视角说明、保持一致与白底正交约束", () => {
    const p = buildManhuaMultiviewPrompt("back", "墨屠");
    expect(p).toContain("「墨屠」");
    expect(p).toContain("背对镜头");
    expect(p).toContain("纯白背景");
    expect(p).toContain("完全一致");
    expect(buildManhuaMultiviewPrompt("front")).not.toContain("「");
  });
});

function MANHUA_VIEWS() {
  return ["front", "left", "back", "right"] as const;
}

describe("2026-12-21 正面视角沿用原定妆图", () => {
  const W = 40, H = 64;
  const image = (bg: (x: number, y: number) => [number, number, number, number], subject = true) => {
    const px = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
      // 人物：躯干不碰边框；双脚（8 像素宽）踩进底边取样带
      const inSubject = subject && ((x >= 12 && x < 28 && y >= 8 && y < H - 2) || (x >= 16 && x < 24 && y >= H - 2 && y < H - 1));
      const [r, g, b, a] = inSubject ? [60, 40, 30, 255] : bg(x, y);
      px.set([r, g, b, a], (y * W + x) * 4);
    }
    return px;
  };
  it("纯白 / 近白底判白，人物脚压底边少量像素仍算白底", () => {
    expect(evaluateManhuaPlainWhiteBorder(image(() => [255, 255, 255, 255]), W, H).plainWhite).toBe(true);
    const near = evaluateManhuaPlainWhiteBorder(image((x, y) => [248 + ((x + y) % 3), 249, 250, 255]), W, H);
    expect(near.plainWhite).toBe(true);
    expect(near.nonWhiteFraction).toBeGreaterThan(0);
    expect(near.nonWhiteFraction).toBeLessThanOrEqual(MULTIVIEW_MAX_NON_WHITE_FRACTION);
  });
  it("浅灰底、米色底、渐变底、透明底、场景底一律不算", () => {
    expect(evaluateManhuaPlainWhiteBorder(image(() => [228, 228, 228, 255]), W, H).plainWhite).toBe(false);
    expect(evaluateManhuaPlainWhiteBorder(image(() => [255, 244, 225, 255]), W, H).plainWhite).toBe(false);
    expect(evaluateManhuaPlainWhiteBorder(image((_x, y) => { const v = 222 + Math.round((y / H) * 33); return [v, v, v, 255]; }), W, H).plainWhite).toBe(false);
    expect(evaluateManhuaPlainWhiteBorder(image(() => [255, 255, 255, 0]), W, H).plainWhite).toBe(false);
    expect(evaluateManhuaPlainWhiteBorder(image((x) => (x < 20 ? [90, 120, 80, 255] : [255, 255, 255, 255])), W, H).plainWhite).toBe(false);
  });
  it("像素不足或尺寸不符判否（宁可重出）", () => {
    expect(evaluateManhuaPlainWhiteBorder(new Uint8ClampedArray(10), W, H).plainWhite).toBe(false);
    expect(evaluateManhuaPlainWhiteBorder(new Uint8ClampedArray(16), 2, 2).plainWhite).toBe(false);
  });
  it("决策：检测不了 → 重出；白底 → 沿用；沿用时付费张数少一张", () => {
    expect(decideManhuaMultiviewFrontSource(null)).toBe("generate");
    expect(decideManhuaMultiviewFrontSource({ plainWhite: false })).toBe("generate");
    expect(decideManhuaMultiviewFrontSource({ plainWhite: true })).toBe("reuse_original");
    expect(manhuaMultiviewPaidTargets(["front", "left", "back", "right"], "reuse_original")).toEqual(["left", "back", "right"]);
    expect(manhuaMultiviewPaidTargets(["front", "left"], "generate")).toEqual(["front", "left"]);
  });
  it("何时尝试沿用：整组 / 补缺含正面 → 试；对已有正面单独「重出这张」→ 不试，照付费改图", () => {
    expect(shouldTryReuseOriginalFront({ targets: ["front", "left", "back", "right"], explicitViews: false, hasCurrentFront: false })).toBe(true);
    expect(shouldTryReuseOriginalFront({ targets: ["front"], explicitViews: true, hasCurrentFront: false })).toBe(true);
    expect(shouldTryReuseOriginalFront({ targets: ["front"], explicitViews: true, hasCurrentFront: true })).toBe(false);
    expect(shouldTryReuseOriginalFront({ targets: ["left", "back"], explicitViews: true, hasCurrentFront: true })).toBe(false);
  });
  it("沿用原图的正面：存稿保留 origin，视角版本随正面来源改变", () => {
    const front = originalFrontDraftView({ url: "https://storage.googleapis.com/b/char/a.png?X-Goog-Signature=1" }, 5);
    expect(front).toMatchObject({ view: "front", gcsUri: "gs://b/char/a.png", origin: "original" });
    const left = { view: "left" as const, url: "https://storage.googleapis.com/b/mv/left.png?sig=1", createdAt: 5 };
    const generatedFront = { view: "front" as const, url: "https://storage.googleapis.com/b/mv/front.png?sig=1", createdAt: 5 };
    expect(computeManhuaMultiviewVersion([front, left])).not.toBe(computeManhuaMultiviewVersion([generatedFront, left]));
    const draft = normalizeManhuaMultiviewDraft({ sourceVersion: "gs://b/char/a.png", views: [front, { ...left, origin: "original" }], updatedAt: 1 });
    expect(draft?.views.find((v) => v.view === "front")?.origin).toBe("original");
    expect(draft?.views.find((v) => v.view === "left")?.origin).toBeUndefined();
  });
});
