/**
 * 读 POST /api/bazi/stream（SSE）。写法照漫剧创作顾问：长请求直连服务端主机、先过健康闸门、
 * 按无数据窗口判断断线（服务端应定时发心跳）。
 */
import type { BaziDiagnosisStreamEvent } from "@shared/baziDiagnosis";
import { flyHealthProbeOriginForUrl, withLongJobsFlyDirect } from "@/lib/longJobsFlyOrigin";
import { withFlyHealthGate } from "@/lib/flyHealthGate";

const EVENT_NAMES = new Set(["chart", "stage", "frame", "cover_image", "delta", "section", "done", "error"]);
/** 这么久收不到任何字节就当断线，交给上层重连 */
export const BAZI_STREAM_IDLE_MS = 60_000;

export class BaziStreamHttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
  /** 鉴权、找不到、参数错：重连也没用，直接退回轮询 */
  get retryable(): boolean {
    return ![400, 401, 403, 404, 422].includes(this.status);
  }
}

/** 解析一帧 SSE；无数据或未知事件返回 null。JSON 坏了抛错（当作断线处理）。 */
export function parseBaziSseFrame(frame: string): BaziDiagnosisStreamEvent | null {
  const lines = frame.split("\n");
  const event = lines.find((line) => line.startsWith("event:"))?.slice(6).trim();
  const payload = lines.filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
  if (!event || !payload || !EVENT_NAMES.has(event)) return null;
  return { event, data: JSON.parse(payload) } as BaziDiagnosisStreamEvent;
}

/**
 * 读一条连接直到结束。
 * 返回 "terminal"：收到 done 或 error；"closed"：连接正常关闭但没收到终态（应重连）。
 */
export async function readBaziStream(
  jobId: string,
  onEvent: (event: BaziDiagnosisStreamEvent) => void,
  signal: AbortSignal,
): Promise<"terminal" | "closed"> {
  const idle = new AbortController();
  const forward = () => idle.abort();
  signal.addEventListener("abort", forward, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const heartbeat = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => idle.abort(), BAZI_STREAM_IDLE_MS);
  };
  heartbeat();
  try {
    const url = withLongJobsFlyDirect("/api/bazi/stream");
    const response = await withFlyHealthGate(flyHealthProbeOriginForUrl(url), () =>
      fetch(url, {
        method: "POST",
        signal: idle.signal,
        credentials: "include",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({ jobId }),
      }),
    );
    if (!response.ok) throw new BaziStreamHttpError(response.status, "连接没有建立");
    if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream")) throw new BaziStreamHttpError(502, "连接没有建立");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      for (;;) {
        const { done, value } = await reader.read();
        heartbeat();
        buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
        buffer = buffer.replace(/\r\n/g, "\n");
        let boundary: number;
        while ((boundary = buffer.indexOf("\n\n")) >= 0) {
          const parsed = parseBaziSseFrame(buffer.slice(0, boundary));
          buffer = buffer.slice(boundary + 2);
          if (!parsed) continue;
          onEvent(parsed);
          if (parsed.event === "done" || parsed.event === "error") return "terminal";
        }
        if (done) return "closed";
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
  } finally {
    if (timer) clearTimeout(timer);
    signal.removeEventListener("abort", forward);
  }
}
