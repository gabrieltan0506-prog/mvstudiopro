import { describe, expect, it } from "vitest";
import { buildEvolinkSeedanceRequest } from "./evolinkSeedanceVideo";

describe("buildEvolinkSeedanceRequest · Seedance 2.5 五模式", () => {
  it("文生视频不夹带素材，并保留固定画幅与联网增强", () => {
    const out = buildEvolinkSeedanceRequest({
      version: "2.5",
      mode: "text_to_video",
      prompt: "雨夜霓虹街道，镜头缓慢前移",
      duration: 8,
      quality: "720p",
      aspectRatio: "9:16",
      webSearch: true,
    });
    expect(out.model).toBe("seedance-2.5-text-to-video");
    expect(out.body).toMatchObject({
      duration: 8,
      quality: "720p",
      aspect_ratio: "9:16",
      generate_audio: true,
      content_filter: true,
      model_params: { web_search: true },
    });
    expect(out.body.image_urls).toBeUndefined();
    expect(out.body.video_urls).toBeUndefined();
  });

  it("图生视频只发送前两张图，并强制 adaptive", () => {
    const out = buildEvolinkSeedanceRequest({
      version: "2.5",
      mode: "image_to_video",
      prompt: "人物自然回头，衣角随风摆动",
      imageUrls: ["https://a/first.jpg", "https://a/last.jpg", "https://a/extra.jpg"],
      duration: 15,
      aspectRatio: "16:9",
    });
    expect(out.model).toBe("seedance-2.5-image-to-video");
    expect(out.body.image_urls).toEqual(["https://a/first.jpg", "https://a/last.jpg"]);
    expect(out.body.aspect_ratio).toBe("adaptive");
  });

  it.each([
    ["2.5", "imageUrls", 30], ["2.5", "videoUrls", 10], ["2.5", "audioUrls", 10],
    ["2.0", "imageUrls", 9], ["2.0", "videoUrls", 3], ["2.0", "audioUrls", 3],
  ] as const)("%s的%s超限在建单前拒绝，合法数组顺序保持", (version, field, limit) => {
    const urls = Array.from({ length: limit }, (_, i) => `https://a/ref-${i}`);
    const input = { version, mode: "reference_to_video" as const, prompt: "保留全部角色参考", [field]: urls };
    const out = buildEvolinkSeedanceRequest(input);
    expect(out.body[{ imageUrls: "image_urls", videoUrls: "video_urls", audioUrls: "audio_urls" }[field]]).toEqual(urls);
    expect(() => buildEvolinkSeedanceRequest({ ...input, [field]: [...urls, "https://a/extra"] })).toThrow("请调整素材后生成");
  });

  it("视频编辑固定 duration=-1，并要求原视频", () => {
    const out = buildEvolinkSeedanceRequest({
      version: "2.5",
      mode: "video_edit",
      prompt: "编辑 @video1：把白天改成黄昏",
      videoUrls: ["https://a/source.mp4"],
      duration: 20,
      aspectRatio: "16:9",
    });
    expect(out.model).toBe("seedance-2.5-video-edit");
    expect(out.body.duration).toBe(-1);
    expect(out.body.aspect_ratio).toBe("adaptive");
    expect(out.body.video_urls).toEqual(["https://a/source.mp4"]);
    expect(() =>
      buildEvolinkSeedanceRequest({
        version: "2.5",
        mode: "video_edit",
        prompt: "移除画面中的路人",
      }),
    ).toThrow("视频编辑需要至少 1 条原视频");
  });

  it("视频延长保留 4–30 秒时长，并要求原视频", () => {
    const out = buildEvolinkSeedanceRequest({
      version: "2.5",
      mode: "video_extend",
      prompt: "向后延长 @video1：人物继续向灯光走去",
      videoUrls: ["https://a/source.mp4"],
      duration: 30,
    });
    expect(out.model).toBe("seedance-2.5-video-extend");
    expect(out.body.duration).toBe(30);
    expect(out.body.aspect_ratio).toBe("adaptive");
    expect(() =>
      buildEvolinkSeedanceRequest({
        version: "2.5",
        mode: "video_extend",
        prompt: "继续向前走",
      }),
    ).toThrow("视频延长需要至少 1 条原视频");
  });
});

describe("buildEvolinkSeedanceRequest · Seedance 2.6 / Flash（按 2.5 同形态发）", () => {
  it("2.6 文生：型号 ID、1080p 保留、30 秒", async () => {
    const { buildEvolinkSeedanceRequest } = await import("./evolinkSeedanceVideo");
    const out = buildEvolinkSeedanceRequest({ prompt: "雨夜", version: "2.6", mode: "text_to_video", quality: "1080p", duration: 30, aspectRatio: "9:16" });
    expect(out.body).toMatchObject({ model: "seedance-2.6-text-to-video", quality: "1080p", duration: 30, aspect_ratio: "9:16" });
  });
  it("Flash 4K 钳回 720p；编辑 / 延长有型号", async () => {
    const { buildEvolinkSeedanceRequest } = await import("./evolinkSeedanceVideo");
    expect(buildEvolinkSeedanceRequest({ prompt: "x", version: "2.6-flash", mode: "text_to_video", quality: "4k" }).body.quality).toBe("720p");
    expect(buildEvolinkSeedanceRequest({ prompt: "x", version: "2.6-flash", mode: "video_edit", videoUrls: ["https://a.invalid/v.mp4"] }).body.model).toBe("seedance-2.6-flash-video-edit");
    expect(buildEvolinkSeedanceRequest({ prompt: "x", version: "2.6", mode: "video_extend", videoUrls: ["https://a.invalid/v.mp4"], duration: -1 }).body).toMatchObject({ model: "seedance-2.6-video-extend", duration: -1 });
  });
  it("Flash 参考上限 10 图，超限不裁剪直接拒", async () => {
    const { buildEvolinkSeedanceRequest } = await import("./evolinkSeedanceVideo");
    expect(() =>
      buildEvolinkSeedanceRequest({ prompt: "x", version: "2.6-flash", mode: "reference_to_video", imageUrls: Array.from({ length: 11 }, (_, i) => `https://a.invalid/${i}.png`) }),
    ).toThrow(/最多 10/);
  });
});
