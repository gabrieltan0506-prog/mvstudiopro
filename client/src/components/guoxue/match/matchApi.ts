/**
 * 合婚 · 前台所有请求集中在这里（服务端接口未定稿，整合时只改本文件）。
 *
 * 暂定接口（照八字诊断 bazi.* 的命名与写法；全部 protectedProcedure）：
 *   - trpc  baziMatch.freeQuota  query                               → MatchFreeQuota
 *   - trpc  baziMatch.free       mutation BaziMatchFreeInput         → MatchFreeResponse（同 requestId 只记一次次数）
 *   - trpc  baziMatch.deepStart  mutation BaziMatchDeepInput         → MatchDeepStartResponse（同 requestId 只扣一次）
 *   - trpc  baziMatch.deepGet    query    { jobId }                  → BaziMatchDeepView（只能查本人的）
 *   - SSE   POST /api/bazi-match/stream  body { jobId }             → MatchDeepStreamEvent（stage / done / error）
 *
 * 服务端路由还没并进 AppRouter，这里先用 tRPC 原生 client 按路径调用并手写出入参类型；
 * 整合时把 matchProcedures() 换成 trpc.baziMatch.* 即可，组件不用动。
 */
import { useEffect, useReducer, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type {
  BaziDeepMatchFacts,
  BaziFreeMatchResult,
  BaziMatchAuraRule,
  BaziMatchDeepInput,
  BaziMatchFreeInput,
  BaziMatchRelationship,
  BaziMatchSide,
} from "@shared/baziMatch";
import { BAZI_MATCH_TEXT_ZH } from "@shared/baziMatch";
import { trpc } from "@/lib/trpc";
import { flyHealthProbeOriginForUrl, withLongJobsFlyDirect } from "@/lib/longJobsFlyOrigin";
import { withFlyHealthGate } from "@/lib/flyHealthGate";
import { BAZI_STREAM_IDLE_MS, BaziStreamHttpError } from "../baziStream";
import { GUOXUE_POLL_MS, guoxueProgressPercent } from "../guoxueForm";

// ───────────────────────── 暂定出入参（需要契约补进 shared/baziMatch.ts） ─────────────────────────

export interface MatchFreeQuota {
  total: number;
  used: number;
  remaining: number;
}

export interface MatchFreeResponse {
  result: BaziFreeMatchResult;
  /** 本次之后的剩余次数 */
  remaining: number;
}

export type MatchDeepStartResponse = { available: true; jobId: string } | { available: false; messageKey: "deepUnavailable" };

/** 深度档成文：服务端把 facts 写成的白话文字（契约里只有 facts，成文结构待补） */
export interface BaziDeepMatchReportText {
  /** 气场三条各一段说明 */
  aura: Partial<Record<BaziMatchAuraRule, string>>;
  /** 十神看三观与个性：每人三栏 */
  persona: Record<BaziMatchSide, { personalityZh?: string; spendingZh?: string; expressionZh?: string }>;
  /** 互补的点 / 会起摩擦的点 */
  complementZh: string[];
  clashZh: string[];
  /** 婚期 / 要留心年份的一段说明 */
  timingZh?: string;
  /** 要磨合的地方与怎么调 */
  adjust: { pointZh: string; howZh: string }[];
}

export interface BaziDeepMatchReport {
  facts: BaziDeepMatchFacts;
  text: BaziDeepMatchReportText;
}

export interface BaziMatchDeepView {
  jobId: string;
  status: "queued" | "running" | "done" | "failed";
  relationship: BaziMatchRelationship;
  chargedCredits: number;
  refunded?: boolean;
  errorZh?: string;
  /** done 时必有；进行中可能只有 facts 已出、text 未齐 */
  report?: BaziDeepMatchReport;
}

export type MatchDeepStreamEvent =
  | { event: "stage"; data: { labelZh: string; done?: number; total?: number } }
  | { event: "done"; data: BaziMatchDeepView }
  | { event: "error"; data: { messageZh: string; refunded?: boolean } };

interface MatchProcedures {
  freeQuota: { query: () => Promise<MatchFreeQuota> };
  free: { mutate: (input: BaziMatchFreeInput) => Promise<MatchFreeResponse> };
  deepStart: { mutate: (input: BaziMatchDeepInput) => Promise<MatchDeepStartResponse> };
  deepGet: { query: (input: { jobId: string }) => Promise<BaziMatchDeepView> };
}

function useMatchProcedures(): MatchProcedures {
  const utils = trpc.useUtils();
  return (utils.client as unknown as { baziMatch: MatchProcedures }).baziMatch;
}

// ───────────────────────── hooks ─────────────────────────

export const MATCH_QUOTA_QUERY_KEY = ["baziMatch", "freeQuota"] as const;

export function useMatchFreeQuota(enabled: boolean) {
  const api = useMatchProcedures();
  return useQuery({ queryKey: MATCH_QUOTA_QUERY_KEY, queryFn: () => api.freeQuota.query(), enabled, staleTime: 30_000, retry: false });
}

export function useMatchFree() {
  const api = useMatchProcedures();
  return useMutation({ mutationFn: (input: BaziMatchFreeInput) => api.free.mutate(input) });
}

export function useMatchDeepStart() {
  const api = useMatchProcedures();
  return useMutation({ mutationFn: (input: BaziMatchDeepInput) => api.deepStart.mutate(input) });
}

/** 服务端说「暂不可用」（资料未就绪）：返回 available=false，或错误文字就是契约那句 */
export function isMatchDeepUnavailable(errorOrResponse: unknown): boolean {
  if (errorOrResponse && typeof errorOrResponse === "object" && "available" in errorOrResponse) return (errorOrResponse as { available: unknown }).available === false;
  const message = errorOrResponse instanceof Error ? errorOrResponse.message : "";
  return message.includes(BAZI_MATCH_TEXT_ZH.deepUnavailable) || (errorOrResponse as { data?: { code?: string } } | null)?.data?.code === "SERVICE_UNAVAILABLE";
}

/** 免费次数用完 */
export function isMatchFreeExhausted(error: unknown): boolean {
  const message = error instanceof Error ? error.message : "";
  return message.includes(BAZI_MATCH_TEXT_ZH.freeQuotaExhausted) || (error as { data?: { code?: string } } | null)?.data?.code === "TOO_MANY_REQUESTS";
}

// ───────────────────────── 深度档：流式 + 轮询 ─────────────────────────

const STREAM_PATH = "/api/bazi-match/stream";
const EVENT_NAMES = new Set(["stage", "done", "error"]);
const RECONNECT_DELAYS_MS = [1500, 3000, 6000];

export function parseMatchSseFrame(frame: string): MatchDeepStreamEvent | null {
  const lines = frame.split("\n");
  const event = lines.find((line) => line.startsWith("event:"))?.slice(6).trim();
  const payload = lines.filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
  if (!event || !payload || !EVENT_NAMES.has(event)) return null;
  return { event, data: JSON.parse(payload) } as MatchDeepStreamEvent;
}

async function readMatchStream(jobId: string, onEvent: (ev: MatchDeepStreamEvent) => void, signal: AbortSignal): Promise<"terminal" | "closed"> {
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

export interface MatchLiveState {
  stageZh?: string;
  percent: number;
  final?: BaziMatchDeepView;
  failure?: { messageZh: string; refunded: boolean };
}
const EMPTY_LIVE: MatchLiveState = { percent: 0 };

export function reduceMatchEvent(state: MatchLiveState, ev: MatchDeepStreamEvent | { event: "reset" }): MatchLiveState {
  switch (ev.event) {
    case "reset":
      return EMPTY_LIVE;
    case "stage": {
      const { done, total, labelZh } = ev.data;
      const percent = typeof done === "number" && typeof total === "number" && total > 0 ? guoxueProgressPercent(done, total) : state.percent;
      return { ...state, stageZh: labelZh, percent };
    }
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
  const api = useMatchProcedures();
  const [live, dispatch] = useReducer(reduceMatchEvent, EMPTY_LIVE);
  const [polling, setPolling] = useState(false);
  const streamedFor = useRef<string | null>(null);

  const query = useQuery({
    queryKey: ["baziMatch", "deepGet", jobId],
    queryFn: () => api.deepGet.query({ jobId }),
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: (q) => (polling && isActive(q.state.data) ? GUOXUE_POLL_MS : false),
  });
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
