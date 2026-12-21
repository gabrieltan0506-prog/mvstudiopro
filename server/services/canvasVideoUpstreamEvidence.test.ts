import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  canvasVideoEvidencePrefix,
  redactCanvasVideoEvidenceUrl,
  runWithCanvasVideoEvidence,
  setCanvasVideoEvidenceDepsForTest,
} from "./canvasVideoUpstreamEvidence";

/**
 * 一般画布视频任务上游留证（站长 2026-12-21 裁定补存）：
 * 每次上游调用分别永久保存 request / raw / parsed；失败、拒收、重试、中止都留；不存凭证；不录媒体下载。
 * 只用桩 fetch 与内存「桶」，不打任何真实上游、不写真实 GCS。
 */
type Stored = { objectName: string; json: any };

describe("canvasVideoUpstreamEvidence", () => {
  const ORIGINAL_FETCH = globalThis.fetch;
  let store: Stored[] = [];
  let fetchStub: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    store = [];
    setCanvasVideoEvidenceDepsForTest({
      bucket: () => "test-bucket",
      upload: async ({ objectName, buffer }) => {
        if (store.some((s) => s.objectName === objectName)) throw new Error("exists");
        store.push({ objectName, json: JSON.parse(buffer.toString("utf8")) });
      },
      now: () => new Date("2026-12-21T10:00:00.000Z"),
    });
    fetchStub = vi.fn();
    globalThis.fetch = fetchStub as unknown as typeof fetch;
  });

  afterEach(() => {
    setCanvasVideoEvidenceDepsForTest(null);
    globalThis.fetch = ORIGINAL_FETCH;
  });

  const byKind = (kind: "request" | "raw" | "parsed") => store.filter((s) => s.objectName.endsWith(`-${kind}.json`));

  it("建单 POST：发出前先落 request，回包原文落 raw、解析件另存 parsed，凭证不落", async () => {
    let requestSeenBeforeSend = false;
    fetchStub.mockImplementation(async () => {
      requestSeenBeforeSend = byKind("request").length === 1;
      return new Response(JSON.stringify({ id: "task-1", status: "pending" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    const res = await runWithCanvasVideoEvidence({ userId: 7, taskId: "cv_abc" }, () =>
      fetch("https://api.evolink.ai/v1/videos/generations?api_key=sk-test", {
        method: "POST",
        headers: { Authorization: "Bearer test-key", "Content-Type": "application/json" },
        body: JSON.stringify({ model: "happywan-1.0-text-to-video", prompt: "虚构", token: "test-token" }),
      }),
    );
    // 调用方仍能正常读回包
    expect(await res.json()).toEqual({ id: "task-1", status: "pending" });
    expect(requestSeenBeforeSend).toBe(true);
    expect(byKind("request")).toHaveLength(1);
    expect(byKind("raw")).toHaveLength(1);
    expect(byKind("parsed")).toHaveLength(1);
    const req = byKind("request")[0];
    expect(req.objectName.startsWith("canvas-video-evidence/7/cv_abc/")).toBe(true);
    expect(req.objectName).toContain("-evolink-post-");
    expect(req.json.bodyJson).toEqual({ model: "happywan-1.0-text-to-video", prompt: "虚构", token: "[redacted]" });
    expect(req.json.url).not.toContain("sk-test");
    expect(JSON.stringify(store)).not.toContain("test-key");
    expect(byKind("raw")[0].json.body).toBe(JSON.stringify({ id: "task-1", status: "pending" }));
    expect(byKind("parsed")[0].json.response).toEqual({ id: "task-1", status: "pending" });
  });

  it("拒收（4xx）与非 JSON 回包也全文留证", async () => {
    fetchStub.mockResolvedValue(new Response("upstream says no", { status: 400, headers: { "content-type": "text/plain" } }));
    await runWithCanvasVideoEvidence({ userId: 7, taskId: "cv_rej" }, () =>
      fetch("https://api.wavespeed.ai/api/v3/x", { method: "POST", body: "{}" }),
    );
    expect(byKind("raw")[0].json).toMatchObject({ status: 400, body: "upstream says no" });
    expect(byKind("parsed")[0].json.response).toEqual({ invalidJson: true });
  });

  it("每次调用（重试 / 轮询）各存一套，不互相覆盖", async () => {
    fetchStub.mockImplementation(async () =>
      new Response(JSON.stringify({ status: "processing" }), { status: 200, headers: { "content-type": "application/json" } }),
    );
    await runWithCanvasVideoEvidence({ userId: 7, taskId: "cv_poll" }, async () => {
      await fetch("https://api.evolink.ai/v1/tasks/t1");
      await fetch("https://api.evolink.ai/v1/tasks/t1");
      await fetch("https://api.evolink.ai/v1/tasks/t1");
    });
    expect(byKind("request")).toHaveLength(3);
    expect(byKind("raw")).toHaveLength(3);
    expect(byKind("parsed")).toHaveLength(3);
    expect(new Set(store.map((s) => s.objectName)).size).toBe(9);
  });

  it("中止 / 网络断：request 与错误回执都留，错误照常抛给调用方", async () => {
    fetchStub.mockRejectedValue(Object.assign(new Error("The operation was aborted"), { name: "AbortError" }));
    await expect(
      runWithCanvasVideoEvidence({ userId: 7, taskId: "cv_abort" }, () => fetch("https://api.evolink.ai/v1/tasks/t9")),
    ).rejects.toThrow("aborted");
    expect(byKind("request")).toHaveLength(1);
    expect(byKind("raw")[0].json).toMatchObject({ outcome: "aborted", errorName: "AbortError" });
    expect(byKind("parsed")[0].json).toMatchObject({ outcome: "aborted", response: null });
  });

  it("GET 媒体下载（mp4）不录，GCS 与鉴权主机不录", async () => {
    fetchStub.mockImplementation(async (url: string) =>
      String(url).endsWith(".mp4")
        ? new Response(new Uint8Array([0, 1, 2]), { status: 200, headers: { "content-type": "video/mp4" } })
        : new Response("{}", { status: 200, headers: { "content-type": "application/json" } }),
    );
    await runWithCanvasVideoEvidence({ userId: 7, taskId: "cv_media" }, async () => {
      await fetch("https://files.evolink.ai/out.mp4");
      await fetch("https://storage.googleapis.com/upload/storage/v1/b/x/o", { method: "POST", body: "{}" });
      await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: "{}" });
    });
    expect(store).toHaveLength(0);
  });

  it("任务上下文之外的 fetch 不录", async () => {
    fetchStub.mockResolvedValue(new Response("{}", { status: 200, headers: { "content-type": "application/json" } }));
    await runWithCanvasVideoEvidence({ userId: 7, taskId: "cv_x" }, async () => {});
    await fetch("https://api.evolink.ai/v1/tasks/t1");
    expect(store).toHaveLength(0);
  });

  it("证据落盘失败不阻断任务调用", async () => {
    setCanvasVideoEvidenceDepsForTest({
      bucket: () => "test-bucket",
      upload: async () => { throw new Error("gcs down"); },
      now: () => new Date(),
    });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchStub.mockResolvedValue(new Response(JSON.stringify({ id: "t" }), { status: 200, headers: { "content-type": "application/json" } }));
    const res = await runWithCanvasVideoEvidence({ userId: 7, taskId: "cv_fail" }, () =>
      fetch("https://api.evolink.ai/v1/videos/generations", { method: "POST", body: "{}" }),
    );
    expect(await res.json()).toEqual({ id: "t" });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("前缀只收数字用户，URL 签名打码", () => {
    expect(canvasVideoEvidencePrefix(7, "cv_a/b")).toBe("canvas-video-evidence/7/cv_a_b");
    expect(() => canvasVideoEvidencePrefix("x", "cv_a")).toThrow();
    expect(redactCanvasVideoEvidenceUrl("https://s.example/a.png?X-Goog-Signature=abc&w=1")).toBe(
      "https://s.example/a.png?X-Goog-Signature=%5Bredacted%5D&w=1",
    );
  });
});
