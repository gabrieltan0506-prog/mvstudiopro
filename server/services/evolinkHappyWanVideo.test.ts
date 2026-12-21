import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildEvolinkHappyWanRequestBody, probeHappyWanReferenceVideoSeconds, submitEvolinkHappyWanVideo } from "./evolinkHappyWanVideo";

/** HappyWan · EvoLink 建单契约：只用桩 fetch 与虚构密钥，不发任何真实请求。 */
describe("evolinkHappyWanVideo", () => {
  const ORIGINAL_FETCH = globalThis.fetch;
  const ORIGINAL_KEY = process.env.EVOLINK_API_KEY;
  beforeEach(() => {
    process.env.EVOLINK_API_KEY = "test-key";
  });
  afterEach(() => {
    globalThis.fetch = ORIGINAL_FETCH;
    if (ORIGINAL_KEY === undefined) delete process.env.EVOLINK_API_KEY;
    else process.env.EVOLINK_API_KEY = ORIGINAL_KEY;
  });

  it("参考生：型号按档位、画质字段叫 quality、不送 seed、参考数组原序", () => {
    const { model, mode, body } = buildEvolinkHappyWanRequestBody({
      tier: "prime",
      prompt: "@图1 的人物走向 @视频1 的镜头，说话声线参考 @音频1",
      imageUrls: ["https://a.invalid/1.png", "https://a.invalid/2.png"],
      videoUrls: ["https://a.invalid/v.mp4"],
      audioUrls: ["https://a.invalid/a.mp3"],
      duration: 40,
      resolution: "1080p",
      aspectRatio: "9:16",
    });
    expect(model).toBe("happywan-1.0-prime-reference-video");
    expect(mode).toBe("reference-video");
    expect(body).toEqual({
      model: "happywan-1.0-prime-reference-video",
      prompt: "Image 1 的人物走向 Video 1 的镜头，说话声线参考 Audio 1",
      duration: 30,
      quality: "1080p",
      aspect_ratio: "9:16",
      generate_audio: true,
      output_format: "mp4",
      image_urls: ["https://a.invalid/1.png", "https://a.invalid/2.png"],
      video_urls: ["https://a.invalid/v.mp4"],
      audio_urls: ["https://a.invalid/a.mp3"],
    });
    expect(body).not.toHaveProperty("seed");
    expect(body).not.toHaveProperty("resolution");
  });

  it("纯文字：文生型号、不带参考数组；画质 480p 钳到 720p", () => {
    const { model, body } = buildEvolinkHappyWanRequestBody({ tier: "standard", prompt: "虚构", resolution: "480p" });
    expect(model).toBe("happywan-1.0-text-to-video");
    expect(body.quality).toBe("720p");
    expect(body).not.toHaveProperty("image_urls");
  });

  it("参考超限直接拒（不截断）", () => {
    expect(() =>
      buildEvolinkHappyWanRequestBody({
        tier: "standard",
        prompt: "x",
        audioUrls: Array.from({ length: 11 }, (_, i) => `https://a.invalid/${i}.mp3`),
      }),
    ).toThrow(/参考音频上限 10/);
  });

  it("2xx 带任务号 → 返回任务号，回包原文先交给留证回调", async () => {
    const receipts: unknown[] = [];
    const fetchStub = vi.fn(async () => new Response(JSON.stringify({ id: "task-1", status: "pending" }), { status: 200 }));
    globalThis.fetch = fetchStub as unknown as typeof fetch;
    const out = await submitEvolinkHappyWanVideo({
      tier: "standard",
      prompt: "虚构",
      persistSubmitReceipt: async (r) => { receipts.push(r); },
    });
    expect(out).toMatchObject({ evolinkTaskId: "task-1", model: "happywan-1.0-text-to-video" });
    expect(receipts).toEqual([{ status: 200, body: JSON.stringify({ id: "task-1", status: "pending" }) }]);
    const sent = JSON.parse(String((fetchStub.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(sent.model).toBe("happywan-1.0-text-to-video");
  });

  it.each([
    [400, "rejected"],
    [422, "rejected"],
    [429, "unknown"],
    [500, "unknown"],
  ])("HTTP %s → %s", async (status, kind) => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ error: { message: "x" } }), { status })) as unknown as typeof fetch;
    await expect(submitEvolinkHappyWanVideo({ tier: "standard", prompt: "虚构" })).rejects.toMatchObject({ kind });
  });

  it("2xx 缺任务号 / 网络断 → unknown（转对账，不退不重投）", async () => {
    globalThis.fetch = vi.fn(async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
    await expect(submitEvolinkHappyWanVideo({ tier: "standard", prompt: "虚构" })).rejects.toMatchObject({ kind: "unknown" });
    globalThis.fetch = vi.fn(async () => { throw new Error("fetch failed"); }) as unknown as typeof fetch;
    await expect(submitEvolinkHappyWanVideo({ tier: "standard", prompt: "虚构" })).rejects.toMatchObject({ kind: "unknown" });
  });

  it("未配置密钥 → rejected（未发请求）", async () => {
    delete process.env.EVOLINK_API_KEY;
    const fetchStub = vi.fn();
    globalThis.fetch = fetchStub as unknown as typeof fetch;
    await expect(submitEvolinkHappyWanVideo({ tier: "standard", prompt: "虚构" })).rejects.toMatchObject({ kind: "rejected" });
    expect(fetchStub).not.toHaveBeenCalled();
  });

  describe("参考视频时长实测（扣费前）", () => {
    const resolve = async (u: string) => `signed:${u}`;
    it("逐条实测求和", async () => {
      const probe = vi.fn(async (u: string) => (u.endsWith("a.mp4") ? 10.4 : 5));
      const out = await probeHappyWanReferenceVideoSeconds(["https://x.invalid/a.mp4", "https://x.invalid/b.mp4"], { resolve, probe });
      expect(out).toEqual({ ok: true, totalSec: 15.4, perVideoSec: [10.4, 5] });
      expect(probe.mock.calls.map((c) => c[0])).toEqual(["signed:https://x.invalid/a.mp4", "signed:https://x.invalid/b.mp4"]);
    });
    it("任一条读不到时长 → 拒单，不按 0 秒算", async () => {
      const out = await probeHappyWanReferenceVideoSeconds(["https://x.invalid/a.mp4", "https://x.invalid/b.mp4"], {
        resolve,
        probe: async (u) => { if (u.endsWith("b.mp4")) throw new Error("boom"); return 3; },
      });
      expect(out).toMatchObject({ ok: false });
      expect((out as { error: string }).error).toContain("第 2 条参考视频读不到时长");
      const zero = await probeHappyWanReferenceVideoSeconds(["https://x.invalid/a.mp4"], { resolve, probe: async () => 0 });
      expect(zero.ok).toBe(false);
    });
    it("归属校验不过 → 拒单", async () => {
      const out = await probeHappyWanReferenceVideoSeconds(["https://x.invalid/a.mp4"], {
        resolve: async () => { throw new Error("参考素材尚未登记到当前账号"); },
        probe: async () => 3,
      });
      expect(out).toEqual({ ok: false, error: "参考素材尚未登记到当前账号" });
    });
    it("合计超 45 秒 → 拒单", async () => {
      const out = await probeHappyWanReferenceVideoSeconds(["https://x.invalid/a.mp4", "https://x.invalid/b.mp4"], { resolve, probe: async () => 30 });
      expect(out.ok).toBe(false);
    });
  });
});
