/**
 * 国学传统 · 合婚分页：输入 → 免费结果（页内）或深度单（?match=<jobId>，可刷新续看）。
 * 登录检查在国学页外层；这里假定已登录。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, RefreshCw, Loader2 } from "lucide-react";
import { BAZI_MATCH_TEXT_ZH, type BaziFreeMatchResult } from "@shared/baziMatch";
import { trpc } from "@/lib/trpc";
import { GuoxueCustomService } from "../GuoxueCustomService";
import { GuoxueProgressCard } from "../GuoxueProgressCard";
import { GUOXUE_DISCLAIMER, friendlyGuoxueError, isInsufficientCredits } from "../guoxueForm";
import { MatchDeepReport } from "./MatchDeepReport";
import { MatchFreeResult, MatchPillarsLine } from "./MatchFreeResult";
import { MatchInputForm } from "./MatchInputForm";
import { MATCH_STAGE_PERCENT, isMatchDeepUnavailable, useMatchDeepJob, useMatchDeepQuote, useMatchDeepStart, useMatchFree, useMatchFreeQuota } from "./matchApi";
import { buildMatchDeepInput, buildMatchFreeInput, freeQuotaView, initialMatchForm, upgradeToDeep, type MatchFormState } from "./matchForm";

function MatchIntro() {
  return (
    <p className="text-sm leading-7 text-white/75">
      填两个人的公历出生时间，先用免费档看民间说法，或直接看深度合婚：一个总结论、合适的点与互补的点、要注意的地方（每条附怎么做）、什么时候定下来。
    </p>
  );
}

function DeepJobView({ jobId, onRestart }: { jobId: string; onRestart: () => void }) {
  const { live, polled, query, polling } = useMatchDeepJob(jobId);
  const final = live.final ?? (polled && (polled.status === "done" || polled.status === "failed") ? polled : undefined);
  const base = final ?? polled;
  const failFallback = "这次合婚没有完成，请稍后重试。";
  const failure = live.failure
    ? { messageZh: friendlyGuoxueError(live.failure.messageZh, failFallback), refunded: live.failure.refunded }
    : final?.status === "failed"
      ? { messageZh: friendlyGuoxueError(final.errorZh, failFallback), refunded: final.refunded === true }
      : null;

  if (query.isLoading && !base) {
    return <div className="flex flex-col items-center gap-3 py-24 text-sm text-white/50"><Loader2 className="h-8 w-8 animate-spin text-violet-300" />正在读取合婚进度…</div>;
  }
  if (!base) {
    return (
      <div role="alert" className="flex flex-col items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] px-6 py-10 text-center">
        <p className="text-sm text-white/70">{friendlyGuoxueError(query.error, "暂时读取不到这次合婚，请稍后刷新；若链接来自他人账号则无法查看。")}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => void query.refetch()} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-sm text-white/85 hover:border-white/40"><RefreshCw className="h-4 w-4" />重新读取</button>
          <button type="button" onClick={onRestart} className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-4 py-2 text-sm text-white hover:bg-violet-500"><Plus className="h-4 w-4" />新的合婚</button>
        </div>
      </div>
    );
  }
  if (failure) {
    return (
      <div role="alert" data-match-failed className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-6 py-10 text-center">
        <p className="text-sm text-white/80">{failure.messageZh}</p>
        {failure.refunded && <p className="text-sm text-emerald-300">积分已退回</p>}
        <button type="button" onClick={onRestart} className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-4 py-2 text-sm text-white hover:bg-violet-500"><Plus className="h-4 w-4" />重新填写</button>
        <p className="mt-4 text-xs text-white/40">{GUOXUE_DISCLAIMER}</p>
      </div>
    );
  }
  const finished = final?.status === "done" && !!final.report;
  const stageLine = live.stageZh || base.stageLabelZh || (base.status === "queued" ? "已排上队，马上开始…" : "正在合看两张盘…");
  const percent = Math.max(live.percent, MATCH_STAGE_PERCENT[base.stage] ?? 0);
  const charts = live.charts ?? base.charts;
  return (
    <div className="space-y-5">
      {!finished ? (
        <>
          <GuoxueProgressCard
            stageZh={stageLine}
            percent={percent}
            detailZh={`${polling ? "连接不稳，改为定时刷新 · " : ""}可以离开本页，稍后用当前地址回来续看。`}
          />
          {charts && (
            <div className="grid gap-2 sm:grid-cols-2" data-match-progress-charts>
              <MatchPillarsLine chart={charts.a} nameZh={charts.namesZh.a} />
              <MatchPillarsLine chart={charts.b} nameZh={charts.namesZh.b} />
            </div>
          )}
        </>
      ) : (
        <div data-guoxue-print-hide className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={onRestart} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-sm text-white/85 hover:border-white/40"><Plus className="h-4 w-4" />新的合婚</button>
          <span className="text-xs text-white/50">{final.chargedCredits > 0 ? `本次消耗 ${final.chargedCredits} 积分` : "本次未扣积分"}</span>
        </div>
      )}
      {finished && final.report && <MatchDeepReport report={final.report} />}
    </div>
  );
}

export function GuoxueMatchPanel({ jobId, setJobId }: { jobId: string | null; setJobId: (next: string | null) => void }) {
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const utils = trpc.useUtils();
  const [form, setForm] = useState<MatchFormState>(initialMatchForm);
  const [freeResult, setFreeResult] = useState<BaziFreeMatchResult | null>(null);
  const [notice, setNotice] = useState("");
  const [showRecharge, setShowRecharge] = useState(false);
  /** 同一份输入重试时沿用同一 requestId（免费只记一次次数、深度只扣一次） */
  const pendingRequest = useRef<{ key: string; requestId: string } | null>(null);
  const inFlight = useRef(false);

  const quotaQuery = useMatchFreeQuota(!jobId);
  const quota = freeQuotaView(quotaQuery.data);
  const quoteQuery = useMatchDeepQuote(!jobId);
  const free = useMatchFree();
  const deep = useMatchDeepStart();

  useEffect(() => {
    setNotice("");
    setShowRecharge(false);
  }, [form.tier]);

  const freeValidation = buildMatchFreeInput(form, currentYear);
  const deepValidation = buildMatchDeepInput(form, currentYear);
  const validation = form.tier === "free" ? freeValidation : deepValidation;

  const requestIdFor = (key: string) => {
    if (pendingRequest.current?.key !== key) pendingRequest.current = { key, requestId: crypto.randomUUID() };
    return pendingRequest.current.requestId;
  };

  const run = async (fn: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setNotice("");
    setShowRecharge(false);
    try {
      await fn();
    } finally {
      inFlight.current = false;
    }
  };

  const submitFree = () =>
    void run(async () => {
      if (!freeValidation.ok) return;
      const key = `free:${JSON.stringify(freeValidation.input)}`;
      try {
        const res = await free.mutateAsync({ ...freeValidation.input, requestId: requestIdFor(key) });
        pendingRequest.current = null;
        utils.baziMatch.freeQuota.setData(undefined, res.quota);
        if (!res.ok) {
          setNotice(`${res.messageZh || BAZI_MATCH_TEXT_ZH.freeQuotaExhausted}，可以改看深度合婚。`);
          return;
        }
        setFreeResult(res.result);
        window.scrollTo({ top: 0 });
      } catch (error) {
        setNotice(friendlyGuoxueError(error, "提交没有成功，请检查网络后再点一次（不会重复计次）。"));
      }
    });

  const submitDeep = () =>
    void run(async () => {
      if (!deepValidation.ok) return;
      const key = `deep:${JSON.stringify(deepValidation.input)}`;
      try {
        const res = await deep.mutateAsync({ ...deepValidation.input, requestId: requestIdFor(key) });
        pendingRequest.current = null;
        setJobId(res.jobId);
        window.scrollTo({ top: 0 });
      } catch (error) {
        if (isMatchDeepUnavailable(error)) {
          // 服务端在扣费之前拦下：没有扣积分，换一次 requestId 以便稍后重试
          pendingRequest.current = null;
          setNotice(BAZI_MATCH_TEXT_ZH.deepUnavailable);
          return;
        }
        const message = friendlyGuoxueError(error, "提交没有成功，请检查网络后再点一次（不会重复扣积分）。");
        setNotice(message);
        setShowRecharge(isInsufficientCredits(error, message));
      }
    });

  const restart = useCallback(() => {
    setJobId(null);
    setFreeResult(null);
    setNotice("");
    setShowRecharge(false);
  }, [setJobId]);

  if (jobId) return <DeepJobView key={jobId} jobId={jobId} onRestart={restart} />;

  if (freeResult) {
    return (
      <MatchFreeResult
        result={freeResult}
        onRestart={restart}
        onUpgrade={() => {
          setForm(upgradeToDeep);
          setFreeResult(null);
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  return (
    <div className="space-y-5">
      <MatchIntro />
      <MatchInputForm
        form={form}
        setForm={setForm}
        currentYear={currentYear}
        quota={quota}
        deepQuote={quoteQuery.data ?? null}
        problemsZh={validation.ok ? [] : validation.problemsZh}
        submitting={free.isPending || deep.isPending}
        notice={notice}
        showRecharge={showRecharge}
        onSubmitFree={submitFree}
        onSubmitDeep={submitDeep}
      />
      <GuoxueCustomService variant="site" />
    </div>
  );
}
