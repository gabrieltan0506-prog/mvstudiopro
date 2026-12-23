/**
 * 国学传统 /guoxue：盲派八字诊断。输入页 → 开单 → 同一路由的结果视图（?job= 可刷新续看）。
 * 盘面与正文都由服务端给；结果以服务端为准，本机不存历史。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, Download, Loader2, Plus, RefreshCw } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { getLoginUrl } from "@/const";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { GUOXUE_TAB_LABEL_ZH, type BaziDiagnosisView } from "@shared/baziDiagnosis";
import { BAZI_MATCH_TEXT_ZH } from "@shared/baziMatch";
import { readingLogin, readingPosition } from "@/components/guoxue/fullReport/readingLink";
import { ReadingDesk } from "@/components/guoxue/fullReport/ReadingDesk";
import { GuoxueInputForm } from "@/components/guoxue/GuoxueInputForm";
import { GuoxueCustomService } from "@/components/guoxue/GuoxueCustomService";
import { GuoxueReport, type GuoxueReportData } from "@/components/guoxue/GuoxueReport";
import { useBaziDiagnosisJob } from "@/components/guoxue/useBaziDiagnosisJob";
import { completedTopics } from "@/components/guoxue/baziLiveState";
import { guoxueCardClass } from "@/components/guoxue/guoxueStyles";
import { GuoxueProgressCard } from "@/components/guoxue/GuoxueProgressCard";
import { GuoxueMatchPanel } from "@/components/guoxue/match/GuoxueMatchPanel";
import { readMatchJobId } from "@/components/guoxue/match/matchForm";
import {
  GUOXUE_SECTION_LABEL_ZH,
  GUOXUE_SECTION_ORDER,
  GUOXUE_SECTION_SUBTITLE_ZH,
  GUOXUE_SECTION_TITLE_ZH,
  guoxueSectionSearch,
  readGuoxueSection,
  type GuoxueSection,
} from "@/components/guoxue/guoxueSections";
import {
  GUOXUE_DISCLAIMER,
  buildGuoxueInput,
  friendlyGuoxueError,
  guoxueLiveProgress,
  initialGuoxueForm,
  isInsufficientCredits,
  localGuoxueCredits,
  guoxueOutlookFields,
  readGuoxueJobId,
  resolveMonthlyPrice,
  type GuoxueFormState,
} from "@/components/guoxue/guoxueForm";

function writeParamToUrl(param: "job" | "match", value: string | null) {
  const url = new URL(window.location.href);
  if (value) url.searchParams.set(param, value);
  else url.searchParams.delete(param);
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}

function writeSectionToUrl(section: GuoxueSection) {
  const url = new URL(window.location.href);
  if (section !== "reading" && readingPosition(url.hash)) url.hash = "";
  window.history.replaceState(window.history.state, "", url.pathname + guoxueSectionSearch(url.search, section) + url.hash);
}

/** 国学传统页内分页：八字诊断 / 命书与养生 / 合婚（页内工具条，不加悬浮入口） */
function SectionTabs({ value, onChange }: { value: GuoxueSection; onChange: (next: GuoxueSection) => void }) {
  return (
    <div role="tablist" aria-label="国学传统分页" className="mx-auto flex max-w-4xl gap-1 px-4 pb-3">
      {GUOXUE_SECTION_ORDER.map((s) => (
        <button
          key={s}
          type="button"
          role="tab"
          aria-selected={value === s}
          data-guoxue-section-tab={s}
          onClick={() => onChange(s)}
          className={`min-h-10 rounded-full px-3 text-sm transition sm:px-4 ${value === s ? "bg-violet-600 text-white" : "text-white/65 hover:bg-white/[0.06] hover:text-white"}`}
        >
          {GUOXUE_SECTION_LABEL_ZH[s]}
        </button>
      ))}
    </div>
  );
}

function Intro() {
  return (
    <div className="space-y-2">
      <p className="text-sm leading-7 text-white/75">
        按公历出生时间排出四柱，结合所选时段与关注的方面，给出总论、逐年逐月的走势，以及需要留意的地方和怎么防。
      </p>
      <p className="text-xs text-white/45">时段：一年 / 三年 / 一个大运加流年；每多关注一个方面加 10 积分。</p>
    </div>
  );
}

function triggerDownload(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.rel = "noopener";
  a.target = "_blank";
  a.download = "";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function ResultView({ jobId, onRestart }: { jobId: string; onRestart: () => void }) {
  const { live, polled, query, polling } = useBaziDiagnosisJob(jobId);
  const exportPdf = trpc.bazi.exportPdf.useMutation();

  const final: BaziDiagnosisView | undefined = live.final ?? (polled && (polled.status === "done" || polled.status === "failed") ? polled : undefined);
  const failFallback = "这次诊断没有完成，请稍后重试。";
  const failure = live.failure
    ? { messageZh: friendlyGuoxueError(live.failure.messageZh, failFallback), refunded: live.failure.refunded }
    : final?.status === "failed"
      ? { messageZh: friendlyGuoxueError(final.errorZh, failFallback), refunded: final.refunded === true }
      : null;

  const base = final ?? polled;
  const topics = base?.topics ?? [];
  const done = completedTopics(live, polled);
  for (const s of final?.sections ?? []) done.add(s.topic);
  const completed = topics.filter((t) => done.has(t)).length;
  const finished = final?.status === "done";
  const percent = finished ? 100 : guoxueLiveProgress(live.stageProgress, completed, topics.length);

  const report: GuoxueReportData | null = useMemo(() => {
    if (!base) return null;
    const sections: GuoxueReportData["sections"] = {};
    for (const s of polled?.sections ?? []) sections[s.topic] = s;
    Object.assign(sections, live.sections);
    for (const s of final?.sections ?? []) sections[s.topic] = s;
    const frame = final?.frame ?? live.frame ?? polled?.frame;
    return {
      span: base.span,
      topics: base.topics,
      chart: final?.chart ?? live.chart ?? polled?.chart,
      frame,
      introZh: final?.introZh ?? (live.introDraft || polled?.introZh || undefined),
      sections,
      drafts: finished ? undefined : live.drafts,
      adminOnlyOtherZh: final?.adminOnlyOtherZh ?? polled?.adminOnlyOtherZh,
      marital: base.marital,
      streaming: !final,
    };
  }, [base, polled, live, final, finished]);

  const download = async () => {
    try {
      const { url } = await exportPdf.mutateAsync({ jobId });
      triggerDownload(url);
    } catch (error) {
      toast.error(friendlyGuoxueError(error, "PDF 暂时没有导出成功，请稍后再试。"));
    }
  };

  if (query.isLoading && !base) {
    return <div className="flex flex-col items-center gap-3 py-24 text-sm text-white/50"><Loader2 className="h-8 w-8 animate-spin text-violet-300" />正在读取诊断进度…</div>;
  }
  if (!base) {
    return (
      <div role="alert" className="flex flex-col items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] px-6 py-10 text-center">
        <p className="text-sm text-white/70">{friendlyGuoxueError(query.error, "暂时读取不到这次诊断，请稍后刷新；若链接来自他人账号则无法查看。")}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => void query.refetch()} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-sm text-white/85 hover:border-white/40"><RefreshCw className="h-4 w-4" />重新读取</button>
          <button type="button" onClick={onRestart} className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-4 py-2 text-sm text-white hover:bg-violet-500"><Plus className="h-4 w-4" />新的诊断</button>
        </div>
      </div>
    );
  }
  if (failure) {
    return (
      <div role="alert" data-guoxue-failed className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-6 py-10 text-center">
        <p className="text-sm text-white/80">{failure.messageZh}</p>
        {failure.refunded && <p className="text-sm text-emerald-300">积分已退回</p>}
        <button type="button" onClick={onRestart} className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-4 py-2 text-sm text-white hover:bg-violet-500"><Plus className="h-4 w-4" />重新填写</button>
        <p className="mt-4 text-xs text-white/40">{GUOXUE_DISCLAIMER}</p>
      </div>
    );
  }

  const stageLine = live.stageZh || (base.status === "queued" ? "已排上队，马上开始…" : "正在推演…");
  return (
    <div className="space-y-5">
      {!finished ? (
        <GuoxueProgressCard
          stageZh={stageLine}
          percent={percent}
          detailZh={`已完成 ${completed} / ${topics.length} 部分${polling ? " · 连接不稳，改为定时刷新" : ""} · 可以离开本页，稍后用当前地址回来续看。`}
        />
      ) : (
        <div data-guoxue-print-hide className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-guoxue-export-pdf
            disabled={exportPdf.isPending}
            onClick={() => void download()}
            className="inline-flex items-center gap-2 rounded-full bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:cursor-wait disabled:opacity-60"
          >
            {exportPdf.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {exportPdf.isPending ? "正在导出 PDF…" : "导出 PDF"}
          </button>
          <span className="text-xs text-white/50">{final && final.chargedCredits > 0 ? `本次消耗 ${final.chargedCredits} 积分` : "本次未扣积分"}</span>
        </div>
      )}
      {report && <GuoxueReport data={report} />}
    </div>
  );
}

export default function GuoxuePage() {
  const { user: cachedUser, loading, refresh } = useAuth();
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const [section, setSectionState] = useState<GuoxueSection>(() => (typeof window === "undefined" ? "diagnosis" : readGuoxueSection(window.location.search)));
  // 書架與後端共用 auth.me 身分，避免上次登入的本機快取先消耗閱讀位置。
  const identity = trpc.auth.me.useQuery(undefined, {
    enabled: section === "reading",
    retry: false,
    refetchOnWindowFocus: false,
  });
  const user = section === "reading" ? identity.data : cachedUser;
  const [jobId, setJobIdState] = useState<string | null>(() => (typeof window === "undefined" ? null : readGuoxueJobId(window.location.search)));
  const [matchJobId, setMatchJobIdState] = useState<string | null>(() => (typeof window === "undefined" ? null : readMatchJobId(window.location.search)));
  const [form, setForm] = useState<GuoxueFormState>(() => initialGuoxueForm(currentYear));
  const [notice, setNotice] = useState("");
  const [showRecharge, setShowRecharge] = useState(false);
  /** 同一份输入重试时沿用同一 requestId，服务端只扣一次 */
  const pendingRequest = useRef<{ key: string; requestId: string } | null>(null);
  const inFlight = useRef(false);

  const capability = trpc.bazi.capability.useQuery(undefined, { enabled: !!user && section === "diagnosis", staleTime: 5 * 60_000, retry: false });
  const canIncludeAdminOnly = capability.data?.canIncludeAdminOnly === true;
  const quote = trpc.bazi.quote.useQuery(
    { span: form.span, topics: form.topics, includeMonthly: form.includeMonthly, ...guoxueOutlookFields(form) },
    { enabled: !!user && section === "diagnosis" && form.topics.length > 0, staleTime: 60_000, retry: false },
  );
  const monthlyPrice = resolveMonthlyPrice(form.span, quote.isFetching ? undefined : quote.data?.monthlyAddonCredits);
  const start = trpc.bazi.start.useMutation();

  const setJobId = useCallback((next: string | null) => {
    setJobIdState(next);
    writeParamToUrl("job", next);
  }, []);
  const setMatchJobId = useCallback((next: string | null) => {
    setMatchJobIdState(next);
    writeParamToUrl("match", next);
  }, []);
  const setSection = useCallback((next: GuoxueSection) => {
    setSectionState(next);
    writeSectionToUrl(next);
    if (next !== "diagnosis") setJobIdState(null);
    if (next !== "match") setMatchJobIdState(null);
  }, []);

  useEffect(() => {
    const onPop = () => {
      setSectionState(readGuoxueSection(window.location.search));
      setJobIdState(readGuoxueJobId(window.location.search));
      setMatchJobIdState(readMatchJobId(window.location.search));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const validation = buildGuoxueInput(form, { currentYear, canIncludeAdminOnly });
  const local = localGuoxueCredits(form.span, form.topics.length, form.includeMonthly, guoxueOutlookFields(form));
  const credits = {
    credits: quote.data && !quote.isFetching ? quote.data.credits : local,
    privileged: quote.data?.privileged === true,
    checking: quote.isFetching,
  };

  const submit = async () => {
    if (!validation.ok || inFlight.current) return;
    inFlight.current = true;
    setNotice("");
    setShowRecharge(false);
    const key = JSON.stringify(validation.input);
    if (pendingRequest.current?.key !== key) pendingRequest.current = { key, requestId: crypto.randomUUID() };
    try {
      const started = await start.mutateAsync({ ...validation.input, requestId: pendingRequest.current.requestId });
      pendingRequest.current = null;
      setJobId(started.jobId);
      window.scrollTo({ top: 0 });
    } catch (error) {
      const message = friendlyGuoxueError(error, "提交没有成功，请检查网络后再点一次（不会重复扣积分）。");
      setNotice(message);
      setShowRecharge(isInsufficientCredits(error, message));
    } finally {
      inFlight.current = false;
    }
  };

  const restart = () => {
    setJobId(null);
    setNotice("");
    setShowRecharge(false);
  };

  let body: ReactNode;
  if (loading || (section === "reading" && identity.isPending)) {
    body = <div className="flex justify-center py-24"><Loader2 className="h-8 w-8 animate-spin text-violet-300" /></div>;
  } else if (!user) {
    body = (
      <div className={`${guoxueCardClass} space-y-6`}>
        {section === "reading" ? <p>登录后可查看个人书架、阅读命书或安排本周生活。</p> : section === "match" ? (
          <p className="text-sm leading-7 text-white/75">两个人的盘合看：免费档看民间说法，深度档给一个总结论、合适的点与互补的点、要注意的地方（每条附怎么做）、什么时候定下来。{BAZI_MATCH_TEXT_ZH.loginRequired}。</p>
        ) : (
          <Intro />
        )}
        <a href={section === "reading" ? readingLogin(window.location.hash) : getLoginUrl()} className="inline-flex items-center rounded-full bg-violet-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-violet-500">{section==="reading"?"登录后查看书架":section === "match" ? "登录后开始合婚" : "登录后开始诊断"}</a>
      </div>
    );
  } else if (section === "reading") {
    body = <ReadingDesk key={user.id} refreshCredits={refresh} />;
  } else if (section === "match") {
    body = <GuoxueMatchPanel jobId={matchJobId} setJobId={setMatchJobId} />;
  } else if (jobId) {
    body = <ResultView key={jobId} jobId={jobId} onRestart={restart} />;
  } else {
    body = (
      <div className="space-y-5">
        <Intro />
        <GuoxueInputForm
          form={form}
          setForm={setForm}
          currentYear={currentYear}
          canIncludeAdminOnly={canIncludeAdminOnly}
          monthlyPrice={monthlyPrice}
          credits={credits}
          problemsZh={validation.ok ? [] : validation.problemsZh}
          submitting={start.isPending}
          notice={notice}
          showRecharge={showRecharge}
          onSubmit={() => void submit()}
        />
        <GuoxueCustomService variant="site" />
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-transparent text-white print:bg-white">
      <div data-guoxue-print-hide className="sticky top-0 z-20 border-b border-white/[0.08] bg-[rgba(6,4,15,0.85)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <a href="/" aria-label="返回首页" className="text-white/50 transition hover:text-white"><ChevronLeft className="h-5 w-5" /></a>
            <div className="min-w-0">
              <h1 className="text-lg font-black">{GUOXUE_TAB_LABEL_ZH} · {GUOXUE_SECTION_TITLE_ZH[section]}</h1>
              <p className="truncate text-xs text-white/40">{GUOXUE_SECTION_SUBTITLE_ZH[section]}</p>
            </div>
          </div>
          {user && section === "diagnosis" && jobId && (
            <button type="button" onClick={restart} className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-xs text-white/80 hover:border-white/40"><Plus className="h-3.5 w-3.5" />新的诊断</button>
          )}
        </div>
        <SectionTabs value={section} onChange={setSection} />
      </div>
      <main className="mx-auto max-w-4xl overflow-x-hidden px-4 py-6 sm:py-8">{body}</main>
      {/* 结果报告里免责声明在最后一页页内；输入页与读取中/失败时放在页底 */}
      {!(user && (section === "match" ? matchJobId : jobId)) && <footer data-guoxue-disclaimer data-guoxue-print-hide className="mx-auto max-w-4xl px-4 pb-10 text-center text-xs text-white/45">{GUOXUE_DISCLAIMER}</footer>}
    </div>
  );
}
