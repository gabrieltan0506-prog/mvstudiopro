import { describe, expect, it } from "vitest";
import {
  collectDocumentAssets,
  collectUpstreamBlockIds,
  collectUpstreamTexts,
  collectVisionImages,
  DEFAULT_CANVAS_TEXT_MODEL,
  defaultCanvasBlock,
  isCanvasProductVideoModel,
  normalizeCanvasBlock,
  normalizeCanvasVideoModel,
  resolveBlockHandoffText,
  resolveNearestUpstreamImageUrl,
  SPAWN_KIND_OPTIONS,
  VIDEO_MODEL_OPTIONS,
} from "./canvasTypes";

describe("canvas spawn + defaults", () => {
  it("hides text/copy_organize from spawn menu but keeps kinds for factory", () => {
    expect(SPAWN_KIND_OPTIONS.map((o) => o.kind)).toEqual([
      "music",
      "image",
      "video",
      "video_reverse",
    ]);
    expect(defaultCanvasBlock("text", 0, 0).kind).toBe("text");
    expect(defaultCanvasBlock("copy_organize", 0, 0).kind).toBe("copy_organize");
    expect(DEFAULT_CANVAS_TEXT_MODEL).toBe("glm-5.3-flashx");
    expect(defaultCanvasBlock("text", 0, 0).textModel).toBe("glm-5.3-flashx");
  });

  it("exposes the product video engines with formal labels", () => {
    expect(VIDEO_MODEL_OPTIONS.map((m) => m.id)).toEqual([
      "seedance-2.0-mini",
      "seedance-2.0",
      "seedance-2.0-fast",
      "seedance-2.5",
      "seedance-2.6",
      "seedance-2.6-flash",
      "minimax-hailuo-3",
      "happyhorse-1.1",
      "wan-3.0",
      "happywan-1.0",
      "happywan-1.0-prime",
    ]);
    expect(VIDEO_MODEL_OPTIONS.map((m) => m.label)).toEqual([
      "Seedance 2.0 mini（草稿档）",
      "Seedance 2.0",
      "Seedance 2.0 fast",
      "Seedance 2.5",
      "Seedance 2.6",
      "Seedance 2.6 Flash",
      "2K 多图参考引擎",
      "首帧图生引擎",
      "长镜直出引擎（直出30s · 排队时间较长）",
      "全能参考引擎（标准）",
      "全能参考引擎（高阶）",
    ]);
    expect(normalizeCanvasVideoModel("alibaba/happyhorse-1.1")).toBe("happyhorse-1.1");
    expect(normalizeCanvasVideoModel("happy-horse")).toBe("happyhorse-1.1");
    expect(normalizeCanvasVideoModel("alibaba/wan-3.0")).toBe("wan-3.0");
    expect(normalizeCanvasVideoModel("happywan")).toBe("happywan-1.0");
    expect(normalizeCanvasVideoModel("HappyWan-Prime")).toBe("happywan-1.0-prime");
    expect(normalizeCanvasVideoModel("wan30")).toBe("wan-3.0");
  });

  /** 用户拍板(0820):生成引擎让用户选——段成片节点也保留 Wan 3.0(直出30s正是段档) */
  it("keeps Wan 3.0 selectable on both manhua clip nodes and free-canvas nodes", () => {
    const clip = normalizeCanvasBlock({
      ...defaultCanvasBlock("video", 0, 0),
      id: "clip-e01-s02",
      videoModel: "wan-3.0",
    });
    expect(clip.videoModel).toBe("wan-3.0");

    const freeCanvas = normalizeCanvasBlock({
      ...defaultCanvasBlock("video", 0, 0),
      id: "block-wan-free",
      videoModel: "wan-3.0",
    });
    expect(freeCanvas.videoModel).toBe("wan-3.0");
  });

  /** Mini 是画布可选正式档（漫剧开场也有），别名要认全，否则旧草稿会被顶回默认 2.5 */
  it("normalizes Seedance 2.0 mini aliases and treats it as a product engine", () => {
    for (const alias of ["seedance-2.0-mini", "2.0-mini", "mini"]) {
      expect(normalizeCanvasVideoModel(alias)).toBe("seedance-2.0-mini");
    }
    expect(isCanvasProductVideoModel("seedance-2.0-mini")).toBe(true);
  });

  /**
   * HH 已被移出漫剧但仍保留在自由画布：迁移只能作用于漫剧段节点
   * （clip- / omni_edit- 前缀），不能顺手把自由画布的 HH 节点也换掉。
   */
  it("migrates Happy Horse off manhua clip nodes but keeps it on free-canvas nodes", () => {
    const clip = normalizeCanvasBlock({
      ...defaultCanvasBlock("video", 0, 0),
      id: "clip-e01-s01",
      videoModel: "happyhorse-1.1",
    });
    expect(clip.videoModel).toBe("seedance-2.0-fast");

    const omniEdit = normalizeCanvasBlock({
      ...defaultCanvasBlock("video", 0, 0),
      id: "omni_edit-e01-s01",
      videoModel: "happyhorse-1.1",
    });
    expect(omniEdit.videoModel).toBe("seedance-2.0-fast");

    const freeCanvas = normalizeCanvasBlock({
      ...defaultCanvasBlock("video", 0, 0),
      id: "video-1700000000000-abcde",
      videoModel: "happyhorse-1.1",
    });
    expect(freeCanvas.videoModel).toBe("happyhorse-1.1");
  });

  it("keeps mini on manhua clip nodes（别被 migrate 顶回默认档）", () => {
    const clip = normalizeCanvasBlock({
      ...defaultCanvasBlock("video", 0, 0),
      id: "clip-e01-s01",
      videoModel: "seedance-2.0-mini",
    });
    expect(clip.videoModel).toBe("seedance-2.0-mini");
  });

  it("defaults Seedance 2.5 video blocks to multimodal reference mode", () => {
    expect(defaultCanvasBlock("video", 0, 0).seedance25WorkMode).toBe(
      "reference_to_video",
    );
  });

  it("defaults new video blocks to the mini draft tier", () => {
    // 默认档从 2.5 换成 mini：2.5 是正式会员专属，当默认会给无权限用户一个跑不了的值
    expect(defaultCanvasBlock("video", 0, 0).videoModel).toBe("seedance-2.0-mini");
    expect(normalizeCanvasVideoModel("")).toBe("seedance-2.0-mini");
    expect(normalizeCanvasVideoModel("gemini-omni-flash")).toBe("seedance-2.0-mini");
  });

  it("migrates legacy Seedance 2.5 draft modes to the official five-mode contract", () => {
    const legacy = defaultCanvasBlock("video", 0, 0);
    // 五模式只对 2.5 有意义，默认档已不是 2.5，所以这里必须显式挂 2.5
    legacy.videoModel = "seedance-2.5";
    legacy.seedance25WorkMode = "extend";
    legacy.seedance25RefVideoUrls = ["https://example.com/source.mp4"];
    expect(normalizeCanvasBlock(legacy).seedance25WorkMode).toBe("video_extend");

    legacy.seedance25WorkMode = "generate";
    legacy.seedance25RefVideoUrls = [];
    legacy.refImageUrl = "https://example.com/keyart.jpg";
    expect(normalizeCanvasBlock(legacy).seedance25WorkMode).toBe("image_to_video");
  });

  it("normalizes final post-production job identity without accepting malformed URLs", () => {
    const block = normalizeCanvasBlock({
      ...defaultCanvasBlock("video", 0, 0),
      id: "final-e01",
      manhuaFinalPostProd: {
        action: "burn_subtitle",
        jobId: "pp-1",
        sourceUrl: "https://cdn.example/original.mp4",
        status: "succeeded",
        resultGcsUri: "gs://bucket/post-prod/u1/out.mp4",
        resultUrl: "https://signed.example/out.mp4",
        updatedAt: 20,
      },
    });
    expect(block.manhuaFinalPostProd).toMatchObject({
      jobId: "pp-1",
      resultGcsUri: "gs://bucket/post-prod/u1/out.mp4",
    });
    expect(
      normalizeCanvasBlock({
        ...block,
        manhuaFinalPostProd: { ...block.manhuaFinalPostProd!, sourceUrl: "javascript:x" },
      }).manhuaFinalPostProd,
    ).toBeUndefined();
  });

  it("keeps edit source duration and normalizes local final version identities", () => {
    const block = normalizeCanvasBlock({
      ...defaultCanvasBlock("video", 0, 0),
      id: "final-e01",
      manhuaEditTrim: {
        sourceDurationSec: 15,
        inSec: 0,
        outSec: 12,
      },
      manhuaFinalVersions: [
        {
          origin: "burn_subtitle",
          url: "https://signed.example/burned.mp4",
          jobId: "pp-1",
          gcsUri: "gs://bucket/post-prod/u1/burned.mp4",
          createdAt: 20,
        },
        { origin: "burn_subtitle", url: "javascript:x", jobId: "bad", createdAt: 30 },
      ],
    });
    expect(block.manhuaEditTrim?.sourceDurationSec).toBe(15);
    expect(block.manhuaFinalVersions).toEqual([
      expect.objectContaining({ jobId: "pp-1", origin: "burn_subtitle" }),
    ]);
  });
});

describe("canvas upstream handoff", () => {
  it("prefers outputText over prompt when resolving handoff", () => {
    const block = defaultCanvasBlock("text", 0, 0);
    block.prompt = "draft prompt";
    block.outputText = "final output";
    expect(resolveBlockHandoffText(block)).toBe("final output");
  });

  it("falls back to prompt when outputText is empty", () => {
    const block = defaultCanvasBlock("text", 0, 0);
    block.prompt = "A 方框里的提示词";
    expect(resolveBlockHandoffText(block)).toBe("A 方框里的提示词");
  });

  it("collects upstream prompt from connected block before run", () => {
    const a = defaultCanvasBlock("text", 0, 0);
    a.id = "a";
    a.prompt = "一只在海边奔跑的金毛";

    const b = defaultCanvasBlock("image", 100, 0);
    b.id = "b";
    b.prompt = "电影感竖屏封面";

    const texts = collectUpstreamTexts("b", [a, b], [{ fromId: "a", toId: "b" }]);
    expect(texts).toEqual(["一只在海边奔跑的金毛"]);
  });

  it("collects multi-hop chain A→B→C texts in upstream order", () => {
    const a = defaultCanvasBlock("text", 0, 0);
    a.id = "a";
    a.prompt = "品牌故事";

    const b = defaultCanvasBlock("text", 100, 0);
    b.id = "b";
    b.prompt = "分镜脚本";

    const c = defaultCanvasBlock("image", 200, 0);
    c.id = "c";
    c.prompt = "生成封面";

    const edges = [
      { fromId: "a", toId: "b" },
      { fromId: "b", toId: "c" },
    ];

    expect(collectUpstreamBlockIds("c", [a, b, c], edges)).toEqual(["a", "b"]);
    expect(collectUpstreamTexts("c", [a, b, c], edges)).toEqual(["品牌故事", "分镜脚本"]);
  });

  it("collects diamond graph upstream without duplicates", () => {
    const a = defaultCanvasBlock("text", 0, 0);
    a.id = "a";
    a.prompt = "根节点";

    const b = defaultCanvasBlock("text", 100, 0);
    b.id = "b";
    b.prompt = "分支 B";

    const c = defaultCanvasBlock("text", 100, 80);
    c.id = "c";
    c.prompt = "分支 C";

    const d = defaultCanvasBlock("image", 200, 40);
    d.id = "d";

    const edges = [
      { fromId: "a", toId: "b" },
      { fromId: "a", toId: "c" },
      { fromId: "b", toId: "d" },
      { fromId: "c", toId: "d" },
    ];

    expect(collectUpstreamTexts("d", [a, b, c, d], edges)).toEqual(["根节点", "分支 B", "分支 C"]);
  });

  it("collects parent handoff text via parentId chain", () => {
    const parent = defaultCanvasBlock("text", 0, 0);
    parent.id = "parent";
    parent.prompt = "上游父节点文案";

    const child = defaultCanvasBlock("image", 200, 0, "parent");
    child.id = "child";

    const texts = collectUpstreamTexts("child", [parent, child], []);
    expect(texts).toEqual(["上游父节点文案"]);
  });

  it("dedupes identical upstream texts", () => {
    const a = defaultCanvasBlock("text", 0, 0);
    a.id = "a";
    a.prompt = "same";

    const b = defaultCanvasBlock("text", 100, 0, "a");
    b.id = "b";
    b.prompt = "same";

    const texts = collectUpstreamTexts("b", [a, b], [{ fromId: "a", toId: "b" }]);
    expect(texts).toEqual(["same"]);
  });

  it("collects vision assets from entire upstream chain", () => {
    const a = defaultCanvasBlock("text", 0, 0);
    a.id = "a";
    a.outputUrl = "https://example.com/a.png";

    const b = defaultCanvasBlock("text", 100, 0);
    b.id = "b";
    b.outputUrl = "https://example.com/b.png";

    const c = defaultCanvasBlock("image", 200, 0);
    c.id = "c";

    const edges = [
      { fromId: "a", toId: "b" },
      { fromId: "b", toId: "c" },
    ];

    const urls = collectVisionImages("c", [a, b, c], edges).map((item) => item.url);
    expect(urls).toEqual(["https://example.com/a.png", "https://example.com/b.png"]);
  });

  it("does not treat uploaded documents as vision images", () => {
    const block = defaultCanvasBlock("copy_organize", 0, 0);
    block.id = "org";
    block.uploadedAssets = [
      {
        id: "doc1",
        url: "https://example.com/day3.txt",
        previewUrl: "https://example.com/day3.txt",
        fileName: "day3.txt",
        kind: "document",
        mimeType: "text/plain",
      },
      {
        id: "img1",
        url: "https://example.com/cover.png",
        previewUrl: "https://example.com/cover.png",
        fileName: "cover.png",
        kind: "image",
        mimeType: "image/png",
      },
    ];

    const vision = collectVisionImages("org", [block], []);
    expect(vision.map((i) => i.url)).toEqual(["https://example.com/cover.png"]);
    expect(collectDocumentAssets("org", [block], []).map((a) => a.fileName)).toEqual(["day3.txt"]);
  });

  it("picks nearest upstream image for reference", () => {
    const a = defaultCanvasBlock("text", 0, 0);
    a.id = "a";
    a.outputUrl = "https://example.com/far.png";

    const b = defaultCanvasBlock("image", 100, 0);
    b.id = "b";
    b.outputUrl = "https://example.com/near.png";

    const c = defaultCanvasBlock("video", 200, 0);
    c.id = "c";

    const edges = [
      { fromId: "a", toId: "b" },
      { fromId: "b", toId: "c" },
    ];

    expect(resolveNearestUpstreamImageUrl("c", [a, b, c], edges)).toBe("https://example.com/near.png");
  });
});
