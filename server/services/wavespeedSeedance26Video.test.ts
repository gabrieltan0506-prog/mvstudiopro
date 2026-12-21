import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildSeedance26WavespeedBody,
  pollSeedance26WavespeedOnce,
  submitSeedance26Wavespeed,
} from "./wavespeedSeedance26Video";

/** 全部桩掉 fetch，不打真实上游；密钥为虚构值。 */
describe("WaveSpeed Seedance 2.6 请求体", () => {
  it("文生：带画幅、画质、时长、声音", () => {
    const out = buildSeedance26WavespeedBody({
      version: "2.6",
      mode: "text_to_video",
      prompt: "雨夜巷道",
      aspectRatio: "9:16",
      duration: 30,
      quality: "1080p",
      generateAudio: true,
    });
    expect(out.path).toBe("/api/v3/bytedance/seedance-2.6/text-to-video");
    expect(out.body).toEqual({
      prompt: "雨夜巷道",
      aspect_ratio: "9:16",
      resolution: "1080p",
      duration: 30,
      generate_audio: true,
      output_format: "mp4",
    });
  });

  it("图生：首帧 image + 尾帧 last_image，不带画幅", () => {
    const out = buildSeedance26WavespeedBody({
      version: "2.6-flash",
      mode: "image_to_video",
      prompt: "推近",
      imageUrls: ["https://a.invalid/1.png", "https://a.invalid/2.png"],
      aspectRatio: "16:9",
      quality: "4k",
    });
    expect(out.path).toBe("/api/v3/bytedance/seedance-2.6-flash/image-to-video");
    expect(out.body).toMatchObject({ image: "https://a.invalid/1.png", last_image: "https://a.invalid/2.png", resolution: "720p" });
    expect(out.body).not.toHaveProperty("aspect_ratio");
  });

  it("多模态参考：引用写法改成 @Image 1，数组字段按官网命名", () => {
    const out = buildSeedance26WavespeedBody({
      version: "2.6",
      mode: "reference_to_video",
      prompt: "@image1 对 @audio1 开口",
      imageUrls: ["https://a.invalid/1.png"],
      audioUrls: ["https://a.invalid/1.mp3"],
      aspectRatio: "9:16",
    });
    expect(out.body).toMatchObject({
      prompt: "@Image 1 对 @Audio 1 开口",
      reference_images: ["https://a.invalid/1.png"],
      reference_audios: ["https://a.invalid/1.mp3"],
      aspect_ratio: "9:16",
    });
  });

  it("Flash 参考超过 10/5/5 不裁剪，直接拒（确定未建单）", () => {
    expect(() =>
      buildSeedance26WavespeedBody({
        version: "2.6-flash",
        mode: "reference_to_video",
        prompt: "x",
        imageUrls: Array.from({ length: 11 }, (_, i) => `https://a.invalid/${i}.png`),
      }),
    ).toThrow(/上限/);
  });

  it("编辑 / 延长没有备用通道", () => {
    for (const mode of ["video_edit", "video_extend"] as const) {
      try {
        buildSeedance26WavespeedBody({ version: "2.6", mode, prompt: "x", videoUrls: ["https://a.invalid/v.mp4"] });
        throw new Error("should throw");
      } catch (e) {
        expect((e as { kind?: string }).kind).toBe("rejected");
      }
    }
  });
});

describe("WaveSpeed Seedance 2.6 提交分型", () => {
  const fetchMock = vi.fn();
  const ORIGINAL_KEY = process.env.WAVESPEED_API_KEY;
  beforeEach(() => {
    process.env.WAVESPEED_API_KEY = "test-key";
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    if (ORIGINAL_KEY === undefined) delete process.env.WAVESPEED_API_KEY;
    else process.env.WAVESPEED_API_KEY = ORIGINAL_KEY;
  });
  const input = { version: "2.6" as const, mode: "text_to_video" as const, prompt: "x" };

  it("受理：返回 prediction id，原始回执先交给落档钩子", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ data: { id: "p-1", status: "created" } }), { status: 200 }));
    const receipts: Array<{ status: number; body: string }> = [];
    const out = await submitSeedance26Wavespeed({ ...input, persistSubmitReceipt: async r => { receipts.push(r); } });
    expect(out.predictionId).toBe("p-1");
    expect(receipts[0].status).toBe(200);
    expect(receipts[0].body).toContain("p-1");
    expect(String(fetchMock.mock.calls[0][0])).toContain("/api/v3/bytedance/seedance-2.6/text-to-video");
  });

  it("明确 4xx → rejected", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ message: "bad" }), { status: 400 }));
    await expect(submitSeedance26Wavespeed(input)).rejects.toMatchObject({ kind: "rejected" });
  });

  it("5xx / 断线 / 缺 id → unknown（禁止再换、禁止退款）", async () => {
    fetchMock.mockResolvedValueOnce(new Response("oops", { status: 502 }));
    await expect(submitSeedance26Wavespeed(input)).rejects.toMatchObject({ kind: "unknown" });
    fetchMock.mockRejectedValueOnce(new Error("socket hang up"));
    await expect(submitSeedance26Wavespeed(input)).rejects.toMatchObject({ kind: "unknown" });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ data: {} }), { status: 200 }));
    await expect(submitSeedance26Wavespeed(input)).rejects.toMatchObject({ kind: "unknown" });
  });

  it("轮询：完成取 outputs[0]，终态回执落档；5xx 是瞬态", async () => {
    const receipts: string[] = [];
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ data: { status: "completed", outputs: ["https://cdn.invalid/o.mp4"] } }), { status: 200 }));
    expect(await pollSeedance26WavespeedOnce("p-1", async r => { receipts.push(r.body); })).toEqual({ state: "completed", sourceUrl: "https://cdn.invalid/o.mp4" });
    expect(receipts).toHaveLength(1);
    fetchMock.mockResolvedValueOnce(new Response("", { status: 503 }));
    expect((await pollSeedance26WavespeedOnce("p-1")).state).toBe("running");
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ data: { status: "failed", error: "nsfw" } }), { status: 200 }));
    expect(await pollSeedance26WavespeedOnce("p-1")).toEqual({ state: "failed", error: "nsfw" });
  });
});
