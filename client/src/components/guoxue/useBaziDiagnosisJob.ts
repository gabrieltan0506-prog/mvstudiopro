/**
 * 结果视图的数据源：先读一次 bazi.get；未完成时走流式，断线按退避重连（同一 jobId 服务端会补发已完成的节），
 * 重连用尽或连接被拒时退回每 3 秒轮询 bazi.get。
 */
import { useEffect, useReducer, useRef, useState } from "react";
import type { BaziDiagnosisStreamEvent, BaziDiagnosisView } from "@shared/baziDiagnosis";
import { trpc } from "@/lib/trpc";
import { BaziStreamHttpError, readBaziStream } from "./baziStream";
import { EMPTY_BAZI_LIVE, beginBaziConnection, reduceBaziEvent, type BaziLiveState } from "./baziLiveState";
import { GUOXUE_POLL_MS } from "./guoxueForm";

const RECONNECT_DELAYS_MS = [1500, 3000, 6000];

type Action = { type: "event"; event: BaziDiagnosisStreamEvent } | { type: "connect" } | { type: "reset" };

function reducer(state: BaziLiveState, action: Action): BaziLiveState {
  if (action.type === "reset") return EMPTY_BAZI_LIVE;
  if (action.type === "connect") return beginBaziConnection(state);
  return reduceBaziEvent(state, action.event);
}

const isActive = (view: BaziDiagnosisView | undefined) => view?.status === "queued" || view?.status === "running";

export function useBaziDiagnosisJob(jobId: string | null) {
  const [live, dispatch] = useReducer(reducer, EMPTY_BAZI_LIVE);
  const [polling, setPolling] = useState(false);
  const streamedFor = useRef<string | null>(null);

  const get = trpc.bazi.get.useQuery(
    { jobId: jobId || "" },
    {
      enabled: !!jobId,
      retry: false,
      refetchOnWindowFocus: false,
      refetchInterval: (query) => (polling && isActive(query.state.data as BaziDiagnosisView | undefined) ? GUOXUE_POLL_MS : false),
    },
  );
  const polled = get.data as BaziDiagnosisView | undefined;

  useEffect(() => {
    dispatch({ type: "reset" });
    setPolling(false);
    streamedFor.current = null;
  }, [jobId]);

  const shouldStream = !!jobId && isActive(polled) && !polling;

  useEffect(() => {
    if (!jobId || !shouldStream || streamedFor.current === jobId) return;
    streamedFor.current = jobId;
    const controller = new AbortController();
    let cancelled = false;
    const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
    void (async () => {
      let failures = 0;
      while (!cancelled) {
        let gotEvent = false;
        dispatch({ type: "connect" });
        try {
          const outcome = await readBaziStream(
            jobId,
            (event) => {
              gotEvent = true;
              dispatch({ type: "event", event });
            },
            controller.signal,
          );
          if (outcome === "terminal") {
            // 终态以服务端记录为准（含退款标记），补读一次。
            void get.refetch();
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
      // 组件卸载或换单后允许重新接流
      streamedFor.current = null;
    };
    // get.refetch 引用稳定；只在 jobId / 是否该接流变化时重启
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId, shouldStream]);

  return { live, polled, query: get, polling };
}
