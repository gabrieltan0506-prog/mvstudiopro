/**
 * 合婚 · 前台所有请求集中在这里。出入参全部来自契约 shared/baziMatch.ts（服务端同一份）：
 *   - trpc  baziMatch.freeQuota  query                         → BaziMatchFreeQuotaView
 *   - trpc  baziMatch.free       mutation BaziMatchFreeInput   → BaziMatchFreeResponse（ok:false + freeQuotaExhausted 为用完，不抛错）
 *   - trpc  baziMatch.deepQuote  query                         → BaziMatchDeepQuote（标价；privileged 本次不扣）
 *   - trpc  baziMatch.deepStart  mutation BaziMatchDeepInput   → BaziMatchDeepStartResponse（资料档不可用抛 SERVICE_UNAVAILABLE，不扣费）
 *   - trpc  baziMatch.deepGet    query    { jobId }            → BaziMatchDeepView（只能查本人的）
 *   - SSE   POST /api/bazi-match/stream  body { jobId }       → BaziMatchStreamEvent（charts / stage / done / error）
 */
import { useEffect, useReducer, useRef, useState } from "react";
import {
  BAZI_MATCH_STREAM_EVENTS,
  BAZI_MATCH_TEXT_ZH,
  type BaziMatchDeepCharts,
  type BaziMatchDeepView,
  type BaziMatchJobStage,
  type BaziMatchStreamEvent,
} from "@shared/baziMatch";
import { trpc } from "@/lib/trpc";
import { flyHealthProbeOriginForUrl, withLongJobsFlyDirect } from "@/lib/longJobsFlyOrigin";
import { withFlyHealthGate } from "@/lib/flyHealthGate";
import { BAZI_STREAM_IDLE_MS, BaziStreamHttpError } from "../baziStream";
import { GUOXUE_POLL_MS } from "../guoxueForm";

// ───────────────────────── hooks ─────────────────────────

export function useMatchFreeQuota(enabled: boolean) {
  return trpc.baziMatch.freeQuota.useQuery(undefined, { enabled, staleTime: 30_000, retry: false });
}

export function useMatchDeepQuote(enabled: boolean) {
  return trpc.baziMatch.deepQuote.useQuery(undefined, { enabled, staleTime: 5 * 60_000, retry: false });
}

export function useMatchFree() {
  return trpc.baziMatch.free.useMutation();
}

export function useMatchDeepStart() {
  return trpc.baziMatch.deepStart.useMutation();
}

/** 深度档开单被拒为「暂不可用」（资料档未就绪等）：服务端抛 SERVICE_UNAVAILABLE、文字就是契约那句；这时没有扣费 */
export function isMatchDeepUnavailable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : "";
  return message.includes(BAZI_MATCH_TEXT_ZH.deepUnavailable) || (error as { data?: { code?: string } } | null)?.data?.code === "SERVICE_UNAVAILABLE";
}

// ───────────────────────── 深度档：流式 + 轮询 ─────────────────────────

const STREAM_PATH = "/api/bazi-match/stream";
const EVENT_NAMES = new Set<string>(BAZI_MATCH_STREAM_EVENTS);
const RECONNECT_DELAYS_MS = [1500, 3000, 6000];

export function parseMatchSseFrame(frame: string): BaziMatchStreamEvent | null {
  const lines = frame.split("\n");
  const event = lines.find((line) => line.startsWith("event:"))?.slice(6).trim();
  const payload = lines.filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
  if (!event || !payload || !EVENT_NAMES.has(event)) return null;
  return { event, data: JSON.parse(payload) } as BaziMatchStreamEvent;
}

async function readMatchStream(jobId: string, onEvent: (ev: BaziMatchStreamEvent) => void, signal: AbortSignal): Promise<"terminal" | "closed"> {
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
    const url = withLongJobsFlyDirect(STREAM_PATH);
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
          const parsed = parseMatchSseFrame(buffer.slice(0, boundary));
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

/** 阶段 → 进度条（服务端只有三段：排队、成文、整理） */
export const MATCH_STAGE_PERCENT: Record<BaziMatchJobStage, number> = { queued: 5, writing: 40, assembling: 90, done: 100, failed: 100 };

export interface MatchLiveState {
  stageZh?: string;
  percent: number;
  charts?: BaziMatchDeepCharts;
  final?: BaziMatchDeepView;
  failure?: { messageZh: string; refunded: boolean };
}
const EMPTY_LIVE: MatchLiveState = { percent: 0 };

export function reduceMatchEvent(state: MatchLiveState, ev: BaziMatchStreamEvent | { event: "reset" }): MatchLiveState {
  switch (ev.event) {
    case "reset":
      return EMPTY_LIVE;
    case "charts":
      return { ...state, charts: ev.data };
    case "stage":
      return { ...state, stageZh: ev.data.labelZh, percent: Math.max(state.percent, MATCH_STAGE_PERCENT[ev.data.stage] ?? state.percent) };
    case "done":
      return { ...state, final: ev.data, percent: 100 };
    case "error":
      return { ...state, failure: { messageZh: ev.data.messageZh, refunded: ev.data.refunded === true } };
    default:
      return state;
  }
}

const isActive = (view: BaziMatchDeepView | undefined) => view?.status === "queued" || view?.status === "running";

/** 深度单：先读一次 deepGet；进行中接流，断线退避重连，用尽后每 3 秒轮询（同八字诊断） */
export function useMatchDeepJob(jobId: string) {
  const [live, dispatch] = useReducer(reduceMatchEvent, EMPTY_LIVE);
  const [polling, setPolling] = useState(false);
  const streamedFor = useRef<string | null>(null);

  const query = trpc.baziMatch.deepGet.useQuery(
    { jobId },
    {
      retry: false,
      refetchOnWindowFocus: false,
      refetchInterval: (q) => (polling && isActive(q.state.data) ? GUOXUE_POLL_MS : false),
    },
  );
  const polled = query.data;

  useEffect(() => {
    dispatch({ event: "reset" });
    setPolling(false);
    streamedFor.current = null;
  }, [jobId]);

  const shouldStream = isActive(polled) && !polling;

  useEffect(() => {
    if (!shouldStream || streamedFor.current === jobId) return;
    streamedFor.current = jobId;
    const controller = new AbortController();
    let cancelled = false;
    const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
    void (async () => {
      let failures = 0;
      while (!cancelled) {
        let gotEvent = false;
        try {
          const outcome = await readMatchStream(
            jobId,
            (event) => {
              gotEvent = true;
              dispatch(event);
            },
            controller.signal,
          );
          if (outcome === "terminal") {
            void query.refetch();
            return;
          }
        } catch (error) {
          if (cancelled) return;
          if (error instanceof BaziStreamHttpError && !error.retryable) {
            setPolling(true);
            return;
          }
        }
        if (cancelled) return;
        failures = gotEvent ? 0 : failures + 1;
        if (failures > RECONNECT_DELAYS_MS.length - 1) {
          setPolling(true);
          return;
        }
        await sleep(RECONNECT_DELAYS_MS[failures]);
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
      streamedFor.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId, shouldStream]);

  return { live, polled, query, polling };
}
