import { ManhuaOverseasLibraryButton } from "@/components/canvas/ManhuaOverseasLibrary";
import { appendOverseasAdvisorDraft } from "@shared/manhuaOverseasKnowledge";
import { NovelVoiceRevision } from "@/components/canvas/NovelVoiceRevision";
import { applyNovelVoiceCandidate } from "@/lib/novelVoiceEditing";
import { useManhuaTemplateCatalogEvents } from "@/hooks/useManhuaTemplateCatalogEvents";
import "./NovelAdaptation.css";
import {
  BookOpen,
  Layers3,
  MessageSquare,
  Clapperboard,
  ChevronRight,
  ShieldCheck,
  Settings2,
  FolderOpen,
  Archive,
} from "lucide-react";
import {
  CraftDetails,
  templateChoiceLabel,
} from "@/components/canvas/ManhuaTemplatePicker";
import { NovelQualityHints } from "@/components/canvas/NovelQualityHints";
import { NovelScriptWorkspace } from "@/components/canvas/NovelScriptWorkspace";
import { editedNovelRun } from "@/lib/novelScriptEditing";
import type { NovelRun } from "@/lib/novelWorkspace";
import { TemplateRoleGuide } from "@/components/canvas/TemplateRoleGuide";
import { suggestedTemplateRole } from "@shared/manhuaTemplateGuidance";
import {
  readNovelWorkspaceDb,
  saveNovelWorkspaceDb,
} from "@/lib/novelWorkspaceDb";
import { parseManhuaProjectScope } from "@shared/manhuaProjectScope";
import { NovelProjectLibrary } from "./NovelProjects";
import {
  batchStart,
  batchEnd,
  batchNovel,
  continuationContext,
  nextNovelBatch,
  completeScriptBatches,
  novelTextHash,
} from "@/lib/novelSeries";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Link } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { ManhuaNovelSourcePanel } from "@/components/canvas/ManhuaNovelSourcePanel";
import ManhuaTemplatePicker from "@/components/canvas/ManhuaTemplatePicker";
import { prepareNovelExcerpt } from "@shared/manhuaNovelSource";
import {
  novelAdviceSchema,
  formatNovelOutline,
  novelModelLabel,
  NOVEL_MODEL_OPTIONS,
  NOVEL_ADVISOR_TIER_OPTIONS,
  resolveNovelAdvisorTierPrice,
  novelChapterSchema,
  novelOutlineSchema,
  novelImitationOutlineSchema,
  formatNovelImitationOutline,
  novelTestInputSchema,
  NOVEL_IMITATION_SYNOPSIS_MAX,
  type NovelReviewLane,
  type NovelReviewOverride,
  type NovelTestInput,
} from "@shared/novelWorkspace";
import {
  NOVEL_REVIEW_COMPARE_DEFAULT_LANES,
  NOVEL_REVIEW_COMPARE_LANES,
  NOVEL_REVIEW_COMPARE_MIN_LANES,
  novelReviewCompareCredits,
  novelReviewLaneLabel,
} from "@shared/novelReviewCompare";
import { NovelReviewComparePanel, NovelReviewCompareStart } from "@/components/canvas/NovelReviewCompare";
import {
  NOVEL_CREATIVE_PREMISE_MAX,
  NOVEL_CREATIVE_PREMISE_UI,
  collectNovelCreativePremiseExclusions,
  formatNovelCreativePremise,
} from "@shared/novelCreativePremise";
import {
  NOVEL_IMITATION_SKELETON_CREDITS,
  NOVEL_IMITATION_EPISODE_CREDITS,
  NOVEL_IMITATION_LIBRARY_PICK_MAX,
} from "@shared/novelImitation";
import {
  NOVEL_IMITATION_UI,
  novelImitationSubmitBlock,
} from "@shared/novelImitationPrompt";
import {
  findNovelNameOverlaps,
  findNovelSentenceOverlaps,
} from "@shared/novelOriginalityCheck";
import {
  NovelImitationLibraryPicker,
  NovelImitationScoreCard,
  NovelImitationStructureMap,
  NovelOriginalityNote,
} from "@/components/canvas/NovelImitationPanels";
import { NovelChapterRevisionPanel } from "@/components/canvas/NovelChapterRevision";
import { NovelSkeletonTaskError, runNovelSkeletonTask } from "@/lib/novelWorkspaceSkeletonTask";
import { NOVEL_STEP_COST_LABEL, novelImitationSkeletonCredits } from "@shared/novelStepBilling";
import { novelReviewCompareCostLabel, novelStepCostLabel, sameNovelQueueConfiguration } from "@/lib/novelCostLabel";
import {
  adoptNovelRevision,
  novelOutlineAlertSummary,
  recordNovelReviewOnly,
  recordNovelRevision,
  retryNovelReviewCompareLane,
  settleNovelReviewCompareLane,
  startNovelReviewCompare,
  type NovelReviewCompareEntry,
  applyNovelChapterCompletion,
  downloadNovelText,
  emptyNovelWorkspace,
  novelSourceIdentity,
  readNovelWorkspace,
  type NovelWorkspace,
} from "@/lib/novelWorkspace";

/** 爆款仿写的底稿：已导入并勾选用于本次的原文全文；没有则为空串。 */
function imitationBaseText(draft: Pick<NovelWorkspace, "mode" | "source">) {
  return draft.mode === "imitation" && draft.source?.enabled ? draft.source.text : "";
}
/** 爆款仿写请求里的题材与纲要（比对顾问记录用）；非仿写模式或未填写时为 undefined。 */
function imitationIdentity(draft: Pick<NovelWorkspace, "mode" | "imitationGenre" | "imitationSynopsis">) {
  if (draft.mode !== "imitation") return undefined;
  const genre = draft.imitationGenre?.trim() || "";
  const synopsis = draft.imitationSynopsis?.trim() || "";
  return genre && synopsis ? { genre, synopsis } : undefined;
}
/** 上一项任务未结束或正在保存时点击被挡下的提示（不悄悄忽略点击）。 */
const NOVEL_BLOCKED_CLICK_NOTICE = "上一项操作还在进行或保存中，这次点击没有提交，请稍候再点。";
/** 多线路审稿对比：某条线路未完成时的提示（只影响这一条）。 */
const NOVEL_REVIEW_COMPARE_LANE_FAILED = "这条线路审稿未完成，记录已保留；可单独重试，其他线路不受影响。";
const NOVEL_REVIEW_COMPARE_NOT_SUBMITTED = "这条线路没有提交成功，可单独重试。";
/** 余额不足提示（服务端 PAYMENT_REQUIRED 的原文）：错误处附充值入口。 */
const NOVEL_RECHARGE_HINT = /余额不足|积分不足/;
const isPaymentRequired = (e: unknown): e is Error =>
  e instanceof Error && (e as { data?: { code?: string } }).data?.code === "PAYMENT_REQUIRED";
/** 批量生成每集价格文案：与逐集请求同一线路（写作线路）；仿写正文按仿写每集价；可能降档时写「最多」。 */
const queueEpisodeCostLabel = (d: NovelWorkspace, stage: "chapter" | "script") =>
  novelStepCostLabel({
    stage,
    modelPreference: d.modelPreference,
    ...(stage === "chapter" && d.mode === "imitation" ? { imitation: true } : {}),
  });
export default function NovelAdaptation() {
  const { user, loading } = useAuth();
  if (loading) return <main className="p-8">正在读取账号…</main>;
  if (!user)
    return (
      <main className="p-8">
        请先
        <Link href="/login" className="underline">
          登录
        </Link>
        。
      </main>
    );
  let scope;
  try { scope = parseManhuaProjectScope(window.location.search); }
  catch (e) { return <main className="p-8">{String(e)} <a href="/novel-projects">返回我的小说</a></main>; }
  if (!scope) return <NovelProjectLibrary key={String(user.id)} userId={String(user.id)} />;
  if (scope.ownerId !== String(user.id)) return <main className="p-8">请使用创建此小说的账号登录。<a href="/novel-projects">我的小说</a></main>;
  return <NovelAdaptationWorkspace key={`${user.id}:${scope.projectId}`} userId={String(user.id)} projectId={scope.projectId} />;
}
export function NovelAdaptationWorkspace({ userId, projectId }: { userId: string; projectId?: string }) {
  const [loaded, setLoaded] = useState<Awaited<
    ReturnType<typeof readNovelWorkspaceDb>
  > | null>(null);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    let active = true;
    readNovelWorkspaceDb(userId, projectId)
      .then(v => {
        if (active) setLoaded(v);
      })
      .catch(error => {
        if (active)
          setLoadError(
            error instanceof Error ? error.message : "本机草稿读取失败，原稿保留，未开始写入。"
          );
      });
    return () => {
      active = false;
    };
  }, [userId, projectId]);
  if (loadError)
    return (
      <main role="alert" className="p-8">
        {loadError}
        <a href="/novel-projects">返回我的小说</a>
      </main>
    );
  if (!loaded) return <main className="p-8">正在读取小说草稿…</main>;
  return (
    <NovelWorkspaceEditor userId={userId} projectId={projectId} initial={{ ...loaded, error: "" }} />
  );
}
function NovelWorkspaceEditor({
  userId,
  projectId,
  initial,
}: {
  userId: string;
  projectId?: string;
  initial: Awaited<ReturnType<typeof readNovelWorkspaceDb>> & { error: string };
}) {
  const [draft, setDraft] = useState(initial.value),
    [saveError, setSaveError] = useState(initial.error),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState("");
  const [workspaceTab, setWorkspaceTab] = useState<
    "prepare" | "templates" | "novel" | "scripts"
  >(() => (initial.value.chapters.some(c => c?.trim()) ? "novel" : "prepare"));
  const [activeChapter, setActiveChapter] = useState(0);
  const [sideTab, setSideTab] = useState<"advisor" | "methods">("advisor");
  /** 默认打字；勾选「语音输入」才出现语音互动（站长 2026-11-12：此前未取过建议时没有打字框）。 */
  const [advisorVoice, setAdvisorVoice] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [showStory, setShowStory] = useState(Boolean(initial.value.outline));
  const [savePending, setSavePending] = useState(false);
  const [progress, setProgress] = useState("");
  const [backupOpen, setBackupOpen] = useState(false),
    [backupBusy, setBackupBusy] = useState(false),
    [backupMessage, setBackupMessage] = useState("");
  const backupMutation = trpc.novelWorkspace.backup.useMutation();
  const backupList = trpc.novelWorkspace.listBackups.useQuery(undefined, {
    enabled: backupOpen,
    retry: 1,
  });
  const queueSubmitting = useRef(false);
  const sourceFileInput = useRef<HTMLInputElement>(null);
  const conversation = useRef<HTMLDivElement>(null);
  const latest = useRef(draft),
    raw = useRef(initial.raw),
    running = useRef(false),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const templates = trpc.manhuaViralTemplate.listApprovedPublic.useQuery(
    undefined,
    {
      retry: 1,
      staleTime: 0,
      refetchOnWindowFocus: "always",
    }
  );
  const templateCatalogConnected = useManhuaTemplateCatalogEvents(Boolean(userId), () => templates.refetch());
  const cards = (templates.data?.groups || []).flatMap(g => g.items);
  const mutation = trpc.novelWorkspace.generate.useMutation();
  /** 创意环节按作品计次（服务端记录）：前两次免费，第三次起每次收费。 */
  const premiseWorkId = draft.projectId || projectId || draft.roundId;
  const premiseUsage = trpc.novelWorkspace.creativePremiseUsage.useQuery({ workId: premiseWorkId }, { retry: 1, staleTime: 0 });
  /** 底稿结构拆解：后台任务（发起即返回任务标识，前台轮询进度）。 */
  const skeletonStart = trpc.novelWorkspace.imitationSkeletonStart.useMutation();
  /** 拆书参考模板（公共库）；所有模式可勾选，作为大纲与正文的结构参考；仅管理员可删除。 */
  const libraryQuery = trpc.novelWorkspace.imitationLibrary.useQuery(undefined, { retry: 1, staleTime: 0 });
  const libraryDelete = trpc.novelWorkspace.deleteImitationLibrary.useMutation();
  const libraryItems = libraryQuery.data ?? [];
  const { user: authUser } = useAuth();
  const isManager = authUser?.role === "admin" || authUser?.role === "supervisor";
  const [skeletonBusy, setSkeletonBusy] = useState(false);
  const [skeletonProgress, setSkeletonProgress] = useState<{ done: number; total: number } | null>(null);
  /** 当前底稿全文的摘要：与拆解时记录的一致才算结构骨架可用。 */
  const [currentBaseSha, setCurrentBaseSha] = useState("");
  const originalityCache = useRef(new Map<string, { names: string[]; sentences: string[] }>());
  const baseTextForSha = imitationBaseText(draft);
  useEffect(() => {
    let stale = false;
    if (!baseTextForSha) {
      setCurrentBaseSha("");
      return;
    }
    void novelTextHash(baseTextForSha).then(sha => {
      if (!stale) setCurrentBaseSha(sha);
    });
    return () => {
      stale = true;
    };
  }, [baseTextForSha]);
  const skeletonReady = Boolean(
    draft.mode === "imitation" &&
      draft.imitationSkeleton &&
      currentBaseSha &&
      draft.imitationSkeleton.baseSha256 === currentBaseSha
  );
  const [savedRaw, setSavedRaw] = useState<{
    requestId: string;
    text: string;
    sha256: string;
  } | null>(null);
  const recoveryMutation =
    trpc.novelWorkspace.recoverSavedChapter.useMutation();
  const activeRequestId = useRef<string | undefined>(undefined);
  const recoveringRequestId = useRef<string | undefined>(undefined);
  const utils = trpc.useUtils();
  const recoverable = trpc.novelWorkspace.recoverableChapters.useQuery(
    { roundId: draft.roundId },
    { retry: 1, staleTime: 30000 }
  );
  const failedChapter =
    draft.failedRequest ||
    recoverable.data?.find(
      input => !draft.chapters[input.chapterIndex - 1]?.trim()
    );
  const writes = useRef(Promise.resolve(true));
  const saving = useRef(0);
  const queueActive = useRef(false);
  const persist = (next: NovelWorkspace, archiveKey?: string, rollbackOnFailure = false) => {
    const previous = latest.current;
    latest.current = next;
    setDraft(next);
    saving.current++;
    setSavePending(true);
    const operation = writes.current
      .then(async ok => {
        if (!ok) { if (rollbackOnFailure && latest.current === next) { latest.current = previous; setDraft(previous); } return false; }
        try {
          raw.current = await saveNovelWorkspaceDb(
            userId,
            raw.current,
            next,
            archiveKey,
            projectId
          );
          setSaveError("");
          return true;
        } catch (e) {
          if (rollbackOnFailure && latest.current === next) { latest.current = previous; setDraft(previous); }
          queueActive.current = false;
          setSaveError(
            e instanceof Error
              ? e.message
              : "本机保存失败，请下载完整备份再离开。"
          );
          return false;
        }
      })
      .finally(() => {
        saving.current--;
        if (!saving.current && alive.current) setSavePending(false);
      });
    writes.current = operation;
    return operation;
  };
  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => {
      if (running.current || saving.current > 0 || saveError) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [saveError]);
  const change = (patch: Partial<NovelWorkspace>) => {
    const next = { ...latest.current, ...patch };
    if (novelSourceIdentity(next) !== novelSourceIdentity(draft)) {
      next.outlineApproved = "";
      next.novelApproved = "";
    }
    persist(next);
  };
  /** 依次加入本轮候选（与逐个点「加入本轮候选」结果相同）；已在候选里的跳过，库里已没有的不加。 */
  const addTemplates = (ids: readonly string[]) => {
    let templates = draft.templates;
    for (const id of ids) {
      if (templates.some(t => t.publicId === id)) continue;
      templates = [
        ...templates,
        {
          publicId: id,
          role: cards.find(c => c.publicId === id)?.methodBrief
            ? suggestedTemplateRole(
                cards.find(c => c.publicId === id)?.craft,
                cards.find(c => c.publicId === id)?.methodBrief
              )
            : "",
          ...(!templates.length
            ? { weight: 100 }
            : templates.some(t => t.weight !== undefined)
              ? { weight: 0 }
              : {}),
        },
      ];
    }
    if (templates !== draft.templates) persist({ ...draft, templates });
  };
  const addTemplate = (id: string) => addTemplates([id]);
  const disabled =
    busy || backupBusy || !!saveError || !!draft.pending || queueActive.current;
  const weighted = draft.templates.some(t => t.weight !== undefined);
  const weightTotal = draft.templates.reduce(
    (sum, t) => sum + (t.weight || 0),
    0
  );
  const weightValid =
    !weighted ||
    (weightTotal === 100 && draft.templates.every(t => t.weight !== undefined));
  const currentNovel = batchNovel(draft);
  const imitationKey = JSON.stringify(imitationIdentity(draft));
  const adviceRuns = draft.runs.filter(
    r =>
      r.input.stage === "advice" &&
      // 创意环节的候选不算顾问讨论：不进对话、不改当前采用的讨论、不影响后续门槛。
      r.input.advisorIntent !== "creative_premises" &&
      r.input.roundId === draft.roundId &&
      r.input.topic === draft.topic &&
      r.input.direction === draft.direction &&
      JSON.stringify(
        r.input.imitation
          ? { genre: r.input.imitation.genre, synopsis: r.input.imitation.synopsis }
          : undefined
      ) === imitationKey &&
      (r.input.episodeStart || 1) === batchStart(draft) &&
      JSON.stringify(r.input.source) ===
        JSON.stringify(
          draft.mode === "source" && draft.source?.enabled
            ? (() => {
                try {
                  return prepareNovelExcerpt(draft.source);
                } catch {
                  return undefined;
                }
              })()
            : undefined
        )
  );
  /** 本季已出过的核心创意（按时间先后），用于「换一批」的排除方向；只读已保存的结果，不发请求。 */
  const premiseBatches = draft.runs
    .filter(r => r.input.stage === "advice" && r.input.advisorIntent === "creative_premises" && r.input.roundId === draft.roundId)
    .map(r => {
      try {
        return novelAdviceSchema.parse(JSON.parse(r.result.text)).premises || [];
      } catch {
        return [];
      }
    });
  useEffect(() => {
    if (conversation.current)
      conversation.current.scrollTop = conversation.current.scrollHeight;
  }, [adviceRuns.length, draft.pending?.requestId]);
  const adviceRun =
    adviceRuns.find(r => r.input.requestId === draft.advisorAnchor) ||
    adviceRuns.at(-1);
  const discussionHistory = adviceRun
    ? [
        ...(adviceRun.input.advisorHistory || []),
        {
          user:
            adviceRun.input.advisorMessage ||
            "请依据创作方向提出建议与模板推荐。",
          assistant: adviceRun.result.text,
        },
      ]
    : [];
  const advice = adviceRun
    ? novelAdviceSchema.parse(JSON.parse(adviceRun.result.text))
    : null;
  const recommendationAdvice = [...discussionHistory]
    .reverse()
    .map(r => novelAdviceSchema.parse(JSON.parse(r.assistant)))
    .find(a => a.recommendations.length);
  const applyResult = (
    input: NovelTestInput,
    result: typeof mutation.data & {}
  ) => {
    const now = latest.current;
    if (
      now.roundId !== input.roundId ||
      now.pending?.requestId !== input.requestId ||
      now.runs.some(r => r.result.requestId === result.requestId)
    )
      return;
    const next = {
      ...now,
      pending: undefined,
      failedRequest:
        now.failedRequest?.requestId === input.requestId ||
        (input.stage === "chapter" &&
          now.failedRequest?.chapterIndex === input.chapterIndex)
          ? undefined
          : now.failedRequest,
      runs: [...now.runs, { input, result }],
    };
    if (input.stage === "outline") {
      next.outline = input.imitation
        ? formatNovelImitationOutline(novelImitationOutlineSchema.parse(JSON.parse(result.text)))
        : formatNovelOutline(novelOutlineSchema.parse(JSON.parse(result.text)));
      next.outlineApproved = "";
      next.storyVersions = [
        ...(now.storyVersions || []),
        {
          label: `生成提案前 · ${new Date().toLocaleString()}`,
          outline: now.outline,
          episodeCount: now.episodeCount,
          episodeStart: batchStart(now),
          advisorAnchor: now.advisorAnchor,
          chapters: [...now.chapters],
          templates: now.templates.map(t => ({ ...t })),
        },
      ];
      // Replanning never removes written episodes; explicit edits remain available.
      next.chapters = [...now.chapters];
      next.novelApproved = "";
    }
    if (input.stage === "chapter") {
      Object.assign(next, applyNovelChapterCompletion(now, input, result));
    }
    if (input.stage === "revise")
      Object.assign(next, recordNovelRevision(now, input, result));
    if (input.stage === "advice" && input.advisorIntent === "creative_premises") {
      void premiseUsage.refetch();
      // 只更新最近一批候选；已采用的核心创意、当前讨论与已确认的大纲 / 小说都不动。
      next.creativePremises = {
        requestId: input.requestId,
        savedAt: new Date().toISOString(),
        premises: novelAdviceSchema.parse(JSON.parse(result.text)).premises || [],
      };
    } else if (input.stage === "advice") {
      next.advisorAnchor = input.requestId;
      if (input.advisorMessage === now.advisorDraft?.trim())
        next.advisorDraft = "";
      next.outlineApproved = "";
      next.novelApproved = "";
    }
    if (
      now.generationQueue &&
      (input.stage === "chapter" || input.stage === "script")
    ) {
      const index =
        input.stage === "chapter"
          ? input.chapterIndex
          : input.episodeStart || 1;
      if (index === now.generationQueue.next) {
        const nextIndex =
          input.stage === "chapter"
            ? Array.from(
                { length: Math.max(0, now.generationQueue.end - index) },
                (_, i) => index + i + 1
              ).find(i => !next.chapters[i - 1]?.trim())
            : index + 1;
        next.generationQueue =
          nextIndex !== undefined && nextIndex <= now.generationQueue.end
            ? { ...now.generationQueue, next: nextIndex }
            : undefined;
      }
      if (
        !next.generationQueue ||
        (input.stage === "chapter" && next.chapterWarnings?.[String(index - 1)])
      )
        queueActive.current = false;
    }
    setError("");
    return persist(next);
  };
  // Poll only the original receipt. Never resubmit a generation on refresh or network failure.
  useEffect(() => {
    const pending = draft.pending;
    if (!pending || saveError) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      if (recoveringRequestId.current === pending.requestId) {
        timer = setTimeout(check, 500);
        return;
      }
      try {
        const receipt = await utils.novelWorkspace.receipt.fetch({
          requestId: pending.requestId,
        });
        if (stopped || latest.current.pending?.requestId !== pending.requestId)
          return;
        if (receipt.status === "succeeded" && receipt.result) {
          await applyResult(pending, receipt.result);
          if (activeRequestId.current === pending.requestId) {
            activeRequestId.current = undefined;
            running.current = false;
            setBusy(false);
          }
          setProgress("已完成，建议已保存。");
          return;
        }
        if (
          receipt.status === "failed" &&
          recoveringRequestId.current === pending.requestId
        ) {
          timer = setTimeout(check, 500);
          return;
        }
        if (receipt.status === "failed" && pending.stage === "revise") {
          finishFailedRevise(pending, receipt.revise);
          if (activeRequestId.current === pending.requestId) {
            activeRequestId.current = undefined;
            running.current = false;
            setBusy(false);
          }
          setProgress("");
          return;
        }
        if (receipt.status === "failed") {
          queueActive.current = false;
          persist({
            ...latest.current,
            pending: undefined,
            failedRequest: pending,
          });
          if (activeRequestId.current === pending.requestId) {
            activeRequestId.current = undefined;
            running.current = false;
            setBusy(false);
          }
          setError("本次请求失败，原稿与已收到的记录保留；没有自动重试。");
          setProgress("");
          return;
        }
        const labels: Record<string, string> = {
          preparing: "正在读取方向与模板",
          waiting: "模板已就绪，等待创作服务回复",
          receiving: "正在接收创作回复",
          validating: "回复已收到，正在检查内容格式",
          reviewing: "正在审稿",
          revising: "审稿已完成，正在按意见改稿",
        };
        setProgress(
          receipt.status === "not_found"
            ? "已发出请求，等待服务端确认；不会重复提交。"
            : (labels[receipt.phase || "preparing"] || "请求仍在处理") +
                (receipt.updatedAt
                  ? ` · 最近更新 ${new Date(receipt.updatedAt).toLocaleTimeString()}`
                  : "")
        );
      } catch {
        if (!stopped)
          setProgress("暂时无法读取进度，原请求保留；正在重新查询状态。");
      }
      if (!stopped) timer = setTimeout(check, 3000);
    };
    void check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
    // A receipt follows one immutable request; refs protect against stale results.
  }, [draft.pending?.requestId, saveError]);
  const generate = async (
    stage: NovelTestInput["stage"],
    single?: string,
    chapterIndex = 1,
    advisorMessage?: string,
    advisorIntent?: NovelTestInput["advisorIntent"],
    fromQueue = false,
    /** 创意环节「换一批」：已出过的设想，作为不要重复的方向。 */
    premiseExclusions?: NovelTestInput["premiseExclusions"]
  ) => {
    if (
      (disabled && !fromQueue) ||
      running.current ||
      latest.current.pending ||
      saveError
    ) {
      // 站长 2026-11-11：被挡下的点击不能悄悄吞掉，要让用户知道这次没有提交。
      if (!fromQueue && !saveError) setError(NOVEL_BLOCKED_CLICK_NOTICE);
      return;
    }
    const draft = latest.current;
    const currentNovel = batchNovel(draft);
    setError("");
    let submittedId: string | undefined;
    try {
      if (stage === "advice" && advisorIntent !== "creative_premises" && adviceRuns.length >= 20)
        throw new Error(
          "本轮已完成20次顾问讨论，请整理并确认提案后继续；历史对话完整保留。"
        );
      if (
        fromQueue &&
        draft.generationQueue?.configuration &&
        !sameNovelQueueConfiguration(draft.generationQueue.configuration, queueConfiguration(draft))
      )
        throw new Error(
          "本批的方向、模板或大纲已改变；请结束原批次并重新确认生成范围，已有稿保留。"
        );
      if (
        fromQueue &&
        stage === "script" &&
        (await novelTextHash(batchNovel(draft))) !==
          draft.generationQueue?.scriptBatch?.baseline
      )
        throw new Error(
          "本批小说已修改，请结束原剧本批次，重新审阅后再生成。已有候选保留。"
        );
      if (!draft.topic.trim())
        throw new Error("请先填写作品名称，就在创作方向上方。");
      if (!draft.direction.trim())
        throw new Error("请先填写创作方向，让顾问了解主角与故事目标。");
      const source =
        draft.mode === "source" && draft.source
          ? prepareNovelExcerpt(draft.source)
          : undefined;
      // 爆款仿写：未导入底稿时先提示导入原文（其余检查见下方 novelImitationSubmitBlock）。
      // 创意环节可以不靠底本：只给方向时参考模板库排列组合（站长 1112）。
      if (draft.mode === "source" && !source && advisorIntent !== "creative_premises")
        throw new Error("请导入底本并勾选用于本次改编，或切换为原创新方向。");
      let imitation: NovelTestInput["imitation"];
      if (draft.mode === "imitation") {
        const skeleton = skeletonReady ? draft.imitationSkeleton?.skeleton : undefined;
        const blocked = novelImitationSubmitBlock({
          stage,
          baseText: imitationBaseText(draft),
          genre: draft.imitationGenre,
          synopsis: draft.imitationSynopsis,
          templateCount: draft.templates.length,
          skeletonReady: Boolean(skeleton),
          premisesOnly: advisorIntent === "creative_premises",
        });
        if (blocked) throw new Error(blocked);
        // 底稿原文不随请求发送：只带新题材、纲要、底稿结构骨架与需要避开的底稿名称。
        imitation = {
          genre: draft.imitationGenre!.trim(),
          synopsis: draft.imitationSynopsis!.trim(),
          ...(skeleton ? { skeleton: skeleton.beats, avoidNames: skeleton.properNouns.slice(0, 500) } : {}),
        };
      }
      if (stage === "outline" && !advice)
        throw new Error("请先让创作顾问提出建议。");
      if (stage === "chapter" && draft.outlineApproved !== draft.outline)
        throw new Error("请先确认当前大纲。");
      if (
        stage === "chapter" &&
        chapterIndex > 1 &&
        !draft.chapters[chapterIndex - 2]?.trim()
      )
        throw new Error("请先完成前一集。");
      if (
        stage === "script" &&
        (!draft.novelApproved || draft.novelApproved !== currentNovel)
      )
        throw new Error("请先确认当前小说。");
      const choices = single
        ? draft.templates
            .filter(t => t.publicId === single)
            .map(t => ({ ...t, weight: 100 }))
        : draft.templates;
      if (!single && !weightValid)
        throw new Error(
          `模板创作配比当前合计${weightTotal}%，请调整为100%再提交。`
        );
      if (choices.some(t => !cards.some(c => c.publicId === t.publicId)))
        throw new Error("所选模板已不可用，请重新选择。");
      const libraryPicks = (draft.libraryTemplatePicks ?? []).filter(id => libraryItems.some(i => i.id === id));
      const input = novelTestInputSchema.parse({
        requestId: crypto.randomUUID(),
        roundId: draft.roundId,
        stage,
        topic: draft.topic,
        direction: draft.direction,
        // 创作顾问单独选档位；未选时沿用创作线路。
        ...((stage === "advice" ? draft.advisorModelPreference || draft.modelPreference : draft.modelPreference)
          ? { modelPreference: stage === "advice" ? draft.advisorModelPreference || draft.modelPreference : draft.modelPreference }
          : {}),
        source,
        ...(imitation ? { imitation } : {}),
        // 拆书参考模板：只在大纲与正文阶段带上；已不在库里的勾选不发送。
        ...((stage === "outline" || stage === "chapter") && libraryPicks.length
          ? { libraryTemplateIds: libraryPicks }
          : {}),
        ...(advisorMessage ? { advisorMessage } : {}),
        ...(advisorIntent ? { advisorIntent } : {}),
        ...(advisorIntent === "creative_premises" && premiseExclusions?.length
          ? { premiseExclusions }
          : {}),
        // 创意环节按作品计次：作品身份随草稿走（跨刷新、跨设备一致）。
        ...(advisorIntent === "creative_premises" ? { workId: premiseWorkId } : {}),
        // 本作核心创意：非空时带进顾问讨论 / 故事线、大纲与正文；剧本由正文转写，不重复带。
        ...(draft.creativePremise?.trim() &&
        advisorIntent !== "creative_premises" &&
        (stage === "advice" || stage === "outline" || stage === "chapter")
          ? { creativePremise: draft.creativePremise.trim() }
          : {}),
        ...(((stage === "advice" &&
          (advisorMessage || advisorIntent === "story_variants")) ||
          stage === "outline") &&
        adviceRuns.length
          ? {
              advisorHistory: discussionHistory,
            }
          : {}),
        templates: choices,
        episodeCount: stage === "script" ? 1 : draft.episodeCount,
        episodeStart: stage === "script" ? chapterIndex : batchStart(draft),
        targetEpisodeCount: Math.max(
          draft.targetEpisodeCount || batchEnd(draft),
          batchEnd(draft)
        ),
        continuity: draft.continuity || "",
        ...(stage === "script" && draft.generationQueue?.scriptBatch
          ? { scriptBatch: draft.generationQueue.scriptBatch }
          : {}),
        outline:
          stage === "advice"
            ? advisorMessage ||
              advisorIntent === "recommend_templates" ||
              advisorIntent === "story_variants"
              ? draft.outline
              : ""
            : draft.outlineApproved,
        novel:
          stage === "advice"
            ? advisorMessage ||
              advisorIntent === "recommend_templates" ||
              advisorIntent === "story_variants"
              ? continuationContext(
                  draft,
                  Math.min(draft.chapters.length, batchEnd(draft))
                )
              : ""
            : stage === "chapter"
              ? continuationContext(draft, chapterIndex - 1)
              : stage === "script"
                ? draft.chapters[chapterIndex - 1]
                : "",
        chapterIndex,
        selectedTemplateIds: draft.templates.map(t => t.publicId),
      });
      if (
        !fromQueue &&
        !window.confirm(
          advisorIntent === "creative_premises"
            ? `本次提交：${NOVEL_CREATIVE_PREMISE_UI.confirmLabel}${premiseUsage.data?.nextCost ? `（${NOVEL_CREATIVE_PREMISE_UI.usageCost}）` : ""}。是否继续？`
            : `本次提交：${advisorIntent === "story_variants" ? "三个故事线方案" : stage === "advice" ? "创作顾问与模板推荐" : stage === "outline" ? "改编提案" : stage === "chapter" ? `第${chapterIndex}集小说稿` : `第${chapterIndex}集剧本候选`}。${novelStepCostLabel(input)}，是否继续？`
        )
      )
        return;
      if (
        !(await persist({
          ...draft,
          pending: input,
          pendingContextBase:
            stage === "chapter"
              ? draft.chapters.slice(0, chapterIndex - 1).join("\n\n")
              : undefined,
          pendingChapterBase:
            stage === "chapter"
              ? draft.chapters[chapterIndex - 1] || ""
              : undefined,
        }))
      )
        return;
      submittedId = input.requestId;
      activeRequestId.current = input.requestId;
      running.current = true;
      setBusy(true);
      setProgress("正在提交请求…");
      const result = await mutation.mutateAsync(input);
      if (alive.current) await applyResult(input, result);
      return result.text;
    } catch (e) {
      queueActive.current = false;
      // 积分不足（提交前预检或结算时，创意环节与各收费环节同一处理）：服务端没有交付结果，清掉待处理请求并显示原提示，不继续轮询。
      const failedId = submittedId as string | undefined;
      if (
        e instanceof Error &&
        (e as { data?: { code?: string } }).data?.code === "PAYMENT_REQUIRED" &&
        failedId &&
        (latest.current.pending as NovelTestInput | undefined)?.requestId === failedId
      ) {
        await persist({ ...latest.current, pending: undefined });
        if (alive.current) setError(e.message);
        void premiseUsage.refetch();
        return;
      }
      if (alive.current)
        setError(
          e instanceof Error && !("data" in e)
            ? "issues" in e
              ? "请检查作品名称、方向、模板与长度；顾问对话最多20轮，每次按集提交，前情档案最多8,000字符。"
              : e.message
            : "本次提交未完成，请核对原请求记录；不会自动重试。"
        );
    } finally {
      if (!submittedId || activeRequestId.current === submittedId) {
        running.current = false;
        activeRequestId.current = undefined;
        if (alive.current) setBusy(false);
      }
    }
  };
  /** 爆款仿写：拆解底稿结构（服务端分片并行、按底稿摘要缓存）。 */
  const extractSkeleton = async () => {
    if (disabled || skeletonBusy || running.current) {
      setError(NOVEL_BLOCKED_CLICK_NOTICE);
      return;
    }
    const base = imitationBaseText(latest.current);
    const blocked = novelImitationSubmitBlock({
      stage: "advice",
      baseText: base,
      genre: "-",
      synopsis: "-",
      templateCount: 0,
      skeletonReady: false,
    });
    if (blocked) {
      setError(blocked);
      return;
    }
    if (
      !window.confirm(
        `${NOVEL_IMITATION_UI.skeletonConfirm(base.length).replace(/将调用创作服务并产生实际成本，是否继续？$/, "")}${NOVEL_STEP_COST_LABEL(novelImitationSkeletonCredits())}，是否继续？`
      )
    )
      return;
    setError("");
    setSkeletonBusy(true);
    running.current = true;
    try {
      const baseSha256 = await novelTextHash(base);
      const baseTitle = latest.current.source?.name?.trim().slice(0, 200);
      const modelPreference = latest.current.modelPreference;
      setSkeletonProgress(null);
      // 后台任务：每次发起带新请求号；missing 时用同一底稿重新发起（已完成的片服务端有缓存，不重做）。
      const outcome = await runNovelSkeletonTask({
        start: () =>
          skeletonStart.mutateAsync({
            requestId: crypto.randomUUID(),
            baseText: base,
            ...(baseTitle ? { baseTitle } : {}),
            ...(modelPreference ? { modelPreference } : {}),
          }),
        status: taskId => utils.novelWorkspace.imitationSkeletonStatus.fetch({ taskId }, { staleTime: 0 }),
        onProgress: p => {
          if (alive.current) setSkeletonProgress(p);
        },
        alive: () => alive.current,
        failedMessage: NOVEL_IMITATION_UI.skeletonFailed,
      });
      if (!outcome) return;
      const { skeleton, library } = outcome;
      void libraryQuery.refetch();
      if (!alive.current) return;
      await persist({
        ...latest.current,
        imitationSkeleton: { baseSha256, savedAt: new Date().toISOString(), skeleton, library },
        outlineApproved: "",
        novelApproved: "",
      });
    } catch (e) {
      // 服务端给的是中性的可重试提示（含未成功的片号）；拿不到时用默认提示。
      if (alive.current)
        setError(
          e instanceof NovelSkeletonTaskError || (e instanceof Error && "data" in e && e.message)
            ? (e as Error).message
            : NOVEL_IMITATION_UI.skeletonFailed
        );
    } finally {
      running.current = false;
      if (alive.current) {
        setSkeletonBusy(false);
        setSkeletonProgress(null);
      }
    }
  };
  /** 审稿改稿失败：不进入小说失败恢复流程；改稿失败时保留审稿意见。 */
  const finishFailedRevise = (
    pending: NovelTestInput,
    info?: { message: string; review?: unknown }
  ) => {
    const now = latest.current;
    if (now.pending?.requestId !== pending.requestId) return;
    persist({
      ...now,
      pending: undefined,
      ...(info?.review
        ? recordNovelReviewOnly(now, pending, info.review, info.message)
        : {}),
    });
    setError(
      info?.message || "审稿改稿未完成，本集正文不变，记录已保留；没有自动重试。"
    );
  };
  /** 审稿改稿：线路可单独选择（未选时沿用写作线路），先审稿再改稿；不带模板，不改动本集正文，采用需用户确认。 */
  const reviseChapter = async (
    chapterIndex: number,
    /** 多线路对比后「按所选意见改稿」：综合意见代替审稿一步；缺省即原单线路流程（行为与提示词不变）。 */
    combined?: { override: NovelReviewOverride; original: string }
  ) => {
    if (disabled || running.current || latest.current.pending || saveError) {
      if (!saveError) setError(NOVEL_BLOCKED_CLICK_NOTICE);
      return;
    }
    const draft = latest.current;
    setError("");
    let submittedId: string | undefined;
    try {
      if (!draft.topic.trim() || !draft.direction.trim())
        throw new Error("请先填写作品名称与创作方向。");
      const original = draft.chapters[chapterIndex - 1] || "";
      if (original.trim().length < 500)
        throw new Error("本集正文过短，暂不能审稿改稿。");
      if (combined && combined.original !== original)
        throw new Error("本集正文在对比后有修改，意见可能已对不上原文；请重新对比后再改稿。");
      const rewriteLane = draft.rewriteModelPreference || draft.modelPreference;
      const input = novelTestInputSchema.parse(combined ? {
        requestId: crypto.randomUUID(),
        roundId: draft.roundId,
        stage: "revise",
        topic: draft.topic,
        direction: draft.direction,
        // 综合意见改稿：不再审稿，只用改稿线路。
        ...(rewriteLane ? { modelPreference: rewriteLane, rewriteModelPreference: rewriteLane } : {}),
        ...(draft.creativePremise?.trim() ? { creativePremise: draft.creativePremise.trim() } : {}),
        templates: [],
        episodeCount: 1,
        episodeStart: chapterIndex,
        continuity: draft.continuity || "",
        outline: draft.outlineApproved || draft.outline,
        novel: continuationContext(draft, chapterIndex - 1),
        chapterIndex,
        reviseDraft: original,
        reviewOverride: combined.override,
      } : {
        requestId: crypto.randomUUID(),
        roundId: draft.roundId,
        stage: "revise",
        topic: draft.topic,
        direction: draft.direction,
        // 审稿、改稿线路分开选；未选时都沿用写作线路。modelPreference 带审稿线路，兼容旧服务端。
        ...((draft.reviseModelPreference || draft.modelPreference)
          ? {
              modelPreference: draft.reviseModelPreference || draft.modelPreference,
              reviewModelPreference: draft.reviseModelPreference || draft.modelPreference,
            }
          : {}),
        ...((draft.rewriteModelPreference || draft.modelPreference)
          ? { rewriteModelPreference: draft.rewriteModelPreference || draft.modelPreference }
          : {}),
        // 本作核心创意：审稿把偏离 / 闲置列为问题，改稿不得改回常规套路。
        ...(draft.creativePremise?.trim() ? { creativePremise: draft.creativePremise.trim() } : {}),
        templates: [],
        episodeCount: 1,
        episodeStart: chapterIndex,
        continuity: draft.continuity || "",
        outline: draft.outlineApproved || draft.outline,
        novel: continuationContext(draft, chapterIndex - 1),
        chapterIndex,
        reviseDraft: original,
      });
      if (
        !window.confirm(
          combined
            ? `本次提交：第${chapterIndex}集按所选的 ${combined.override.issues.length} 处意见改稿（不再审稿）。${novelStepCostLabel(input)}，是否继续？`
            : `本次提交：第${chapterIndex}集审稿改稿（先审稿、再按意见改稿）。${novelStepCostLabel(input)}，是否继续？`
        )
      )
        return;
      if (!(await persist({ ...draft, pending: input }))) return;
      submittedId = input.requestId;
      activeRequestId.current = input.requestId;
      running.current = true;
      setBusy(true);
      setProgress("正在提交请求…");
      const result = await mutation.mutateAsync(input);
      if (alive.current) await applyResult(input, result);
      setProgress("审稿改稿已完成，可在本集下方对照两个版本。");
    } catch (e) {
      // 积分不足：服务端没有交付结果，清掉待处理请求并显示原提示（含充值入口）。
      if (
        isPaymentRequired(e) &&
        submittedId &&
        (latest.current.pending as NovelTestInput | undefined)?.requestId === submittedId
      ) {
        await persist({ ...latest.current, pending: undefined });
        if (alive.current) setError(e.message);
        return;
      }
      if (alive.current)
        setError(
          e instanceof Error && !("data" in e)
            ? "issues" in e
              ? "本集正文或前情档案长度超出限制，请检查后再试。"
              : e.message
            : "本次提交未完成，请核对原请求记录；不会自动重试。"
        );
    } finally {
      if (!submittedId || activeRequestId.current === submittedId) {
        running.current = false;
        activeRequestId.current = undefined;
        if (alive.current) setBusy(false);
      }
    }
  };
  /* ---------- 多线路审稿对比（1112）：每条线路一个只审稿请求，并发执行，互不影响 ---------- */
  const compareMutation = trpc.novelWorkspace.generate.useMutation();
  const [compareFor, setCompareFor] = useState<number | null>(null);
  const [compareLanes, setCompareLanes] = useState<NovelReviewLane[]>([...NOVEL_REVIEW_COMPARE_DEFAULT_LANES]);
  /** 本页发出、尚未返回的对比请求（这期间回执查不到属正常，不判失败）。 */
  const compareInFlight = useRef(new Set<string>());
  const settleCompareLane = (
    requestId: string,
    patch: { status: "succeeded"; outcome: string } | { status: "failed"; failure: string }
  ) => {
    const delta = settleNovelReviewCompareLane(latest.current, requestId, patch);
    if (delta.reviewCompares) void persist({ ...latest.current, ...delta });
  };
  /** 只审稿请求：与「审稿改稿」的审稿一步同一提示词，审稿线路 = 该线路。 */
  const reviewOnlyInput = (d: NovelWorkspace, chapterIndex: number, lane: NovelReviewLane, original: string) =>
    novelTestInputSchema.parse({
      requestId: crypto.randomUUID(),
      roundId: d.roundId,
      stage: "revise",
      topic: d.topic,
      direction: d.direction,
      modelPreference: lane,
      reviewModelPreference: lane,
      reviseMode: "review_only",
      ...(d.creativePremise?.trim() ? { creativePremise: d.creativePremise.trim() } : {}),
      templates: [],
      episodeCount: 1,
      episodeStart: chapterIndex,
      continuity: d.continuity || "",
      outline: d.outlineApproved || d.outline,
      novel: continuationContext(d, chapterIndex - 1),
      chapterIndex,
      reviseDraft: original,
    });
  const submitCompareLane = async (input: NovelTestInput) => {
    compareInFlight.current.add(input.requestId);
    try {
      const result = await compareMutation.mutateAsync(input);
      settleCompareLane(input.requestId, { status: "succeeded", outcome: result.text });
    } catch (e) {
      // 积分不足：这一条没有提交成功，标失败并显示原提示（含充值入口）。
      if (isPaymentRequired(e)) {
        settleCompareLane(input.requestId, { status: "failed", failure: e.message });
        if (alive.current) setError(e.message);
        return;
      }
      // 以回执为准：失败即标这一条；查不到说明没提交成功；仍在处理就交给轮询。
      try {
        const receipt = await utils.novelWorkspace.receipt.fetch({ requestId: input.requestId });
        if (receipt.status === "succeeded" && receipt.result)
          settleCompareLane(input.requestId, { status: "succeeded", outcome: receipt.result.text });
        else if (receipt.status === "failed")
          settleCompareLane(input.requestId, { status: "failed", failure: NOVEL_REVIEW_COMPARE_LANE_FAILED });
        else if (receipt.status === "not_found")
          settleCompareLane(input.requestId, { status: "failed", failure: NOVEL_REVIEW_COMPARE_NOT_SUBMITTED });
      } catch {}
    } finally {
      compareInFlight.current.delete(input.requestId);
    }
  };
  const compareError = (e: unknown) =>
    setError(
      e instanceof Error
        ? "issues" in e
          ? "本集正文或前情档案长度超出限制，请检查后再试。"
          : e.message
        : "本次提交未完成，请稍后再试。"
    );
  const startCompare = async (chapterIndex: number) => {
    if (disabled || saveError) {
      if (!saveError) setError(NOVEL_BLOCKED_CLICK_NOTICE);
      return;
    }
    const d = latest.current;
    setError("");
    try {
      if (!d.topic.trim() || !d.direction.trim()) throw new Error("请先填写作品名称与创作方向。");
      const original = d.chapters[chapterIndex - 1] || "";
      if (original.trim().length < 500) throw new Error("本集正文过短，暂不能审稿。");
      const lanes = NOVEL_REVIEW_COMPARE_LANES.map(l => l.value).filter(v => compareLanes.includes(v));
      if (lanes.length < NOVEL_REVIEW_COMPARE_MIN_LANES)
        throw new Error(`请至少选择 ${NOVEL_REVIEW_COMPARE_MIN_LANES} 条线路。`);
      if ((d.reviewCompares || []).some(c => c.index === chapterIndex - 1 && c.lanes.some(l => l.status === "pending")))
        throw new Error("本集上一次对比仍在进行，完成后再开始新的对比。");
      const inputs = lanes.map(lane => reviewOnlyInput(d, chapterIndex, lane, original));
      if (
        !window.confirm(
          `本次提交：第${chapterIndex}集多线路审稿对比（${lanes.map(novelReviewLaneLabel).join("、")}各审一遍，只审稿、不改稿）。${novelReviewCompareCostLabel(lanes, novelReviewCompareCredits(lanes))}，是否继续？`
        )
      )
        return;
      const at = new Date().toISOString();
      const entry: NovelReviewCompareEntry = {
        index: chapterIndex - 1,
        compareId: crypto.randomUUID(),
        createdAt: at,
        original,
        lanes: inputs.map(i => ({
          lane: i.reviewModelPreference as NovelReviewLane,
          requestId: i.requestId,
          status: "pending",
          submittedAt: at,
        })),
      };
      if (!(await persist({ ...latest.current, ...startNovelReviewCompare(latest.current, entry) }))) return;
      setCompareFor(null);
      setProgress("多线路审稿对比已提交，各线路完成后结果出现在本集下方。");
      inputs.forEach(i => void submitCompareLane(i));
    } catch (e) {
      compareError(e);
    }
  };
  const retryCompareLane = async (entry: NovelReviewCompareEntry, lane: NovelReviewLane) => {
    if (saveError) return;
    const d = latest.current;
    setError("");
    try {
      if ((d.chapters[entry.index] || "") !== entry.original)
        throw new Error("本集正文在对比后有修改，请重新对比。");
      const input = reviewOnlyInput(d, entry.index + 1, lane, entry.original);
      if (
        !window.confirm(
          `本次提交：重试第${entry.index + 1}集${novelReviewLaneLabel(lane)}的审稿（只审稿、不改稿）。${novelStepCostLabel(input)}，是否继续？`
        )
      )
        return;
      const delta = retryNovelReviewCompareLane(latest.current, entry.compareId, lane, input.requestId, new Date().toISOString());
      if (!(await persist({ ...latest.current, ...delta }))) return;
      void submitCompareLane(input);
    } catch (e) {
      compareError(e);
    }
  };
  // 对比中的线路按现有回执续查（刷新页面后接着查，不重复提交）。
  const pendingCompareKey = (draft.reviewCompares || [])
    .flatMap(c => c.lanes.filter(l => l.status === "pending").map(l => l.requestId))
    .join(",");
  useEffect(() => {
    if (!pendingCompareKey || saveError) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      const pendingLanes = (latest.current.reviewCompares || []).flatMap(c => c.lanes).filter(l => l.status === "pending");
      for (const l of pendingLanes) {
        try {
          const receipt = await utils.novelWorkspace.receipt.fetch({ requestId: l.requestId });
          if (stopped) return;
          if (receipt.status === "succeeded" && receipt.result)
            settleCompareLane(l.requestId, { status: "succeeded", outcome: receipt.result.text });
          else if (receipt.status === "failed")
            settleCompareLane(l.requestId, { status: "failed", failure: NOVEL_REVIEW_COMPARE_LANE_FAILED });
          else if (
            receipt.status === "not_found" &&
            !compareInFlight.current.has(l.requestId) &&
            Date.now() - Date.parse(l.submittedAt) > 120_000
          )
            settleCompareLane(l.requestId, { status: "failed", failure: NOVEL_REVIEW_COMPARE_NOT_SUBMITTED });
        } catch {}
      }
      if (!stopped) timer = setTimeout(check, 3000);
    };
    timer = setTimeout(check, 1500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [pendingCompareKey, saveError]);
  const queueConfiguration = (d: NovelWorkspace) =>
    JSON.stringify([
      d.topic,
      d.direction,
      d.templates,
      d.modelPreference,
      d.outline,
      d.source,
      d.episodeStart,
      d.episodeCount,
      ...(d.mode === "imitation"
        ? [d.imitationGenre || "", d.imitationSynopsis || "", d.imitationSkeleton?.baseSha256 || ""]
        : []),
      ...(d.libraryTemplatePicks?.length ? [d.libraryTemplatePicks] : []),
    ]);
  const startBatch = async (stage: "chapter" | "script", single?: string) => {
    if (disabled || queueSubmitting.current) return;
    const d = latest.current,
      start = batchStart(d),
      end = Math.min(batchEnd(d), d.targetEpisodeCount || batchEnd(d));
    const next =
      stage === "chapter"
        ? Array.from(
            { length: Math.max(0, end - start + 1) },
            (_, i) => start + i
          ).find(i => !d.chapters[i - 1]?.trim())
        : start;
    if (next === undefined || next > end) {
      setError("本批已写完；要修改可逐集重写，已有稿不自动覆盖。");
      return;
    }
    if (
      stage === "chapter" &&
      (!d.outline.trim() || d.outlineApproved !== d.outline)
    ) {
      setError("请先生成并确认本批大纲。");
      return;
    }
    if (stage === "script" && d.novelApproved !== batchNovel(d)) {
      setError("请先审阅并确认本批小说稿。");
      return;
    }
    if (
      !window.confirm(
        `依次生成第${next}–${end}集${stage === "chapter" ? "小说稿" : "剧本"}，每集单独提交，每集${queueEpisodeCostLabel(d, stage).replace(/^本次/, "")}（共 ${end - next + 1} 集）；失败即停，不自动重试，批末停下审阅。继续？`
      )
    )
      return;
    queueSubmitting.current = true;
    const scriptBatch =
      stage === "script"
        ? {
            id: crypto.randomUUID(),
            start,
            count: end - start + 1,
            baseline: await novelTextHash(batchNovel(d)),
          }
        : undefined;
    if (
      await persist({
        ...d,
        generationQueue: {
          stage,
          next,
          end,
          single,
          scriptBatch,
          configuration: queueConfiguration(d),
        },
      })
    ) {
      queueActive.current = true;
      setBusy(false);
      setProgress("本批已确认，正在逐集生成…");
    }
    queueSubmitting.current = false;
  };
  useEffect(() => {
    if (
      !queueActive.current ||
      busy ||
      draft.pending ||
      saveError ||
      !draft.generationQueue
    )
      return;
    const q = draft.generationQueue;
    if (q.stage === "chapter" && draft.chapters[q.next - 1]?.trim()) {
      const next = Array.from(
        { length: Math.max(0, q.end - q.next) },
        (_, i) => q.next + i + 1
      ).find(i => !draft.chapters[i - 1]?.trim());
      if (next === undefined) queueActive.current = false;
      void persist({
        ...latest.current,
        generationQueue: next === undefined ? undefined : { ...q, next },
      });
      return;
    }
    if (q.next > (draft.targetEpisodeCount || q.end)) {
      queueActive.current = false;
      setProgress("全剧计划已缩短，后续请求已暂停；已有稿保留。");
      return;
    }
    const timer = setTimeout(
      () =>
        void generate(q.stage, q.single, q.next, undefined, undefined, true),
      50
    );
    return () => clearTimeout(timer);
  }, [draft.generationQueue, draft.pending, busy, saveError, progress]);
  const recover = async () => {
    if (!draft.pending || running.current) return;
    try {
      const receipt = await utils.novelWorkspace.receipt.fetch({
        requestId: draft.pending.requestId,
      });
      if (receipt.status === "succeeded" && receipt.result)
        applyResult(draft.pending, receipt.result);
      else if (receipt.status === "failed" && draft.pending.stage === "revise")
        finishFailedRevise(draft.pending, receipt.revise);
      else if (receipt.status === "failed") {
        queueActive.current = false;
        persist({
          ...latest.current,
          pending: undefined,
          failedRequest: draft.pending,
        });
        setError("原请求失败，记录已保留；如需重做，请重新提交。");
      } else
        setError(
          receipt.status === "not_found"
            ? "尚未找到服务端记录，请保留请求编号并核对，不自动重提。"
            : "原请求仍在处理，请稍后核对。"
        );
    } catch {
      setError("暂时无法核对原请求，请保留当前页面。");
    }
  };
  const reset = async () => {
    if (busy) return;
    if (
      !window.confirm(
        "放弃本轮并重新开始？当前内容将封存到本机，可下载保留；漫剧工厂作品不受影响。"
      )
    )
      return;
    try {
      queueActive.current = false;
      if (!(await persist(emptyNovelWorkspace(), draft.roundId))) return;
      setError("");
      setSaveError("");
      setWorkspaceTab("prepare");
      setActiveChapter(0);
    } catch {
      setSaveError("封存失败，未清空当前轮次；请先下载备份。");
    }
  };
  const field =
    "mt-2 w-full rounded-xl border border-white/15 bg-black/20 p-3 text-sm";
  const button = "novel-button";
  const adoptScript = async (run: NovelRun) => {
    if (
      !window.confirm(
        `将「${JSON.parse(run.result.text).title}」第${run.input.episodeStart || 1}–${(run.input.episodeStart || 1) + run.input.episodeCount - 1}集接入本季漫剧作品。已有集数与素材保留；不会自动生成图片或视频。继续？`
      )
    )
      return;
    try {
      run = editedNovelRun(
        run,
        latest.current.scriptEdits?.[run.result.requestId]
      );
      const editBaseline = JSON.stringify(
        latest.current.scriptEdits?.[run.result.requestId] || {}
      );
      const roundId = latest.current.roundId;
      run = {
        ...run,
        result: {
          ...run.result,
          resultSha256: await novelTextHash(run.result.text),
          inputSha256: await novelTextHash(JSON.stringify(run.input)),
        },
      };
      const cloud = await utils.manhuaCloudDraft.get.fetch({
        projectId: draft.roundId,
      });
      const localAt = localStorage.getItem(
        `mv-manhua-project:${userId}:${draft.roundId}:mv-manhua-cloud-draft-local-at-v1`
      );
      if (
        cloud?.draft &&
        (!localAt ||
          Date.parse(cloud.draft.clientUpdatedAt || "") > Date.parse(localAt))
      )
        throw new Error(
          "此作品云端有更新，请先在我的漫剧中打开恢复最新内容，再回来追加续集。"
        );
      if (!(await writes.current)) throw new Error("改编稿尚未保存，未跳转");
      if (!navigator.locks)
        throw new Error(
          "当前浏览器无法取得作品编辑锁，请使用支持此功能的浏览器。"
        );
      const { createNovelFactoryProject } = await import(
        "@/lib/novelFactoryProject"
      );
      const project = await navigator.locks.request(
        `mv-manhua-project:${userId}:${draft.roundId}`,
        { ifAvailable: true },
        lock => {
          if (!lock)
            throw new Error(
              "此作品正在另一页面中编辑，请先保存并关闭那个作品页面，再追加续集。"
            );
          if (
            latest.current.roundId !== roundId ||
            JSON.stringify(
              latest.current.scriptEdits?.[run.result.requestId] || {}
            ) !== editBaseline
          )
            throw new Error("剧本在准备期间有修改，请核对后重新采用。");
          return createNovelFactoryProject(
            localStorage,
            userId,
            run,
            draft.roundId
          );
        }
      );
      window.location.assign(project.href);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "创建作品失败，原稿保留"
      );
    }
  };
  const scriptRuns = completeScriptBatches(draft.runs);
  const guardNavigation = (event: { preventDefault(): void }) => {
    if (
      (busy || draft.pending || savePending || saveError) &&
      !window.confirm(
        "仍有生成或保存待核对，离开后请回来核对原请求和稿件。确定离开？"
      )
    )
      event.preventDefault();
  };
  const chapterCount = Math.max(batchEnd(draft), draft.chapters.length);
  const openProjectLibrary = async () => {
    if (busy || backupBusy || latest.current.pending || queueActive.current) {
      setError("当前作品有任务待核对，请先查询原请求，再切换小说。");
      return;
    }
    if (!(await writes.current)) { setError("本机稿尚未保存，请先处理保存错误。"); return; }
    window.location.assign("/novel-projects");
  };
  const saveProject = async () => {
    if (backupBusy) return;
    setBackupBusy(true); setBackupMessage("");
    try {
      if (!(await writes.current)) throw new Error("本机稿尚未保存，请先处理保存错误。");
      const value = latest.current;
      const receipt = await backupMutation.mutateAsync({ workspaceJson: JSON.stringify(value) });
      setBackupMessage(`作品已保存到当前账号 · ${new Date(receipt.createdAt).toLocaleString()}${latest.current !== value ? "；后续修改仍保存在本机" : ""}`);
      void backupList.refetch();
    } catch (e) {
      setBackupMessage(e instanceof Error ? e.message : "云端保存失败，本机稿件保留。");
    } finally { setBackupBusy(false); }
  };
  const selectedChapter = Math.min(activeChapter, chapterCount - 1);
  const steps = [
    { id: "prepare", label: "底本与方向", icon: BookOpen },
    { id: "templates", label: "模板组合", icon: Layers3 },
    { id: "novel", label: "小说编辑", icon: MessageSquare },
    { id: "scripts", label: "剧本比较", icon: Clapperboard },
  ] as const;
  const backupTools = (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="text-xs text-slate-400">
          独立本机草稿，不覆盖当前漫剧。正式计价待定。
        </span>
        <button
          className={button}
          onClick={() =>
            downloadNovelText(
              "小说改编备份.json",
              JSON.stringify(draft, null, 2),
              "application/json"
            )
          }
        >
          下载完整备份
        </button>
        {!projectId && <button
          disabled={busy || !!saveError}
          className={button}
          onClick={reset}
        >
          放弃本轮，重新开始
        </button>}
      </div>
      <div className="mb-5 flex flex-wrap gap-3">
        <button
          className={button}
          disabled={backupBusy}
          onClick={async () => {
            setBackupBusy(true);
            setBackupMessage("");
            try {
              await writes.current; // Cloud backup also rescues an in-memory draft after a local write failure.
              const receipt = await backupMutation.mutateAsync({
                workspaceJson: JSON.stringify(latest.current),
              });
              setBackupMessage(
                `云端备份已保存 · ${new Date(receipt.createdAt).toLocaleString()}`
              );
              void backupList.refetch();
            } catch {
              setBackupMessage(
                "云端备份失败，本机稿件保留，请重试或下载完整备份。"
              );
            } finally {
              setBackupBusy(false);
            }
          }}
        >
          {backupBusy ? "备份处理中…" : "云端备份"}
        </button>
        <button className={button} onClick={() => setBackupOpen(v => !v)}>
          回填备份
        </button>
        {backupMessage && <span role="status">{backupMessage}</span>}
      </div>
      {backupOpen && (
        <section className="mb-5 rounded-xl border border-white/15 p-4">
          <h2>选择云端备份</h2>
          <p className="my-2 text-sm">
            回填前先将当前稿存为云端备份，并保留本机版本。生成中的任务请先核对完成，避免错接回执。
          </p>
          {backupList.isLoading && <p>正在读取备份…</p>}
          {backupList.isError && (
            <button onClick={() => void backupList.refetch()}>
              读取失败，重试
            </button>
          )}
          {backupList.data?.length === 0 && (
            <p>暂无云端备份，请先点击云端备份。</p>
          )}
          {backupList.data?.filter(item => !projectId || (item.projectId || item.roundId) === projectId).map(item => (
            <div
              key={item.backupId}
              className="my-2 flex flex-wrap items-center gap-3"
            >
              <span>
                {item.title} · 第{item.season}季 ·{" "}
                {new Date(item.createdAt).toLocaleString()} ·{" "}
                {(item.bytes / 1024).toFixed(1)} KB
              </span>
              <button
                className={button}
                disabled={disabled || backupBusy}
                onClick={async () => {
                  if (
                    !window.confirm(
                      `回填「${item.title}」第${item.season}季的这份备份？当前版本先保留，不会重新提交生成。`
                    )
                  )
                    return;
                  setBackupBusy(true);
                  queueActive.current = false;
                  try {
                    if (!(await writes.current))
                      throw new Error("本机保存失败");
                    const before = latest.current;
                    await backupMutation.mutateAsync({
                      workspaceJson: JSON.stringify(before),
                    });
                    const restored =
                      await utils.novelWorkspace.readBackup.fetch({
                        backupId: item.backupId,
                      });
                    if (latest.current !== before)
                      throw new Error(
                        "回填期间你修改了当前稿件，已保留新修改；请重新选择回填。"
                      );
                    const loadedValue = readNovelWorkspace(
                      { getItem: () => restored.workspaceJson },
                      userId
                    ).value;
                    if (projectId && (loadedValue.projectId || loadedValue.roundId) !== projectId)
                      throw new Error("备份属于另一部小说，请从我的小说打开对应作品。");
                    const value = { ...loadedValue, ...(projectId ? { projectId } : {}) };
                    if (
                      !(await persist(
                        value,
                        `${before.roundId}:${crypto.randomUUID()}`
                      ))
                    )
                      throw new Error("本机回填失败");
                    setBackupMessage(
                      "回填成功，生成批次已暂停；在途请求仅核对原回执，不重提。"
                    );
                    setBackupOpen(false);
                  } catch (e) {
                    setBackupMessage(
                      `未完成回填，当前版本保留：${e instanceof Error ? e.message : "请重试"}`
                    );
                  } finally {
                    setBackupBusy(false);
                  }
                }}
              >
                回填这一份
              </button>
            </div>
          ))}
        </section>
      )}
    </>
  );
  const statusMessages = (
    <>
      {saveError && (
        <p role="alert" className="mb-4 text-amber-200">
          {saveError}
        </p>
      )}
      {error && (
        <p role="alert" className="mb-4 text-amber-200">
          {error}
          {NOVEL_RECHARGE_HINT.test(error) && (
            <>
              {" "}
              <Link href="/pricing" className="underline">前往充值</Link>
            </>
          )}
        </p>
      )}
      {failedChapter?.stage === "chapter" && (
        <div className="mb-4 rounded-xl border border-amber-200/30 p-3">
          <p>
            第{failedChapter.chapterIndex}
            集未完成。可尝试恢复已收到的原稿，不重新调用模型。
          </p>
          <button
            className={button}
            disabled={busy || !!draft.pending || !!saveError}
            onClick={async () => {
              const input = failedChapter!;
              recoveringRequestId.current = input.requestId;
              setBusy(true);
              try {
                if (
                  !(await persist({
                    ...latest.current,
                    pending: input,
                    pendingChapterBase: "",
                    pendingContextBase: latest.current.chapters
                      .slice(0, input.chapterIndex - 1)
                      .join("\n\n"),
                  }))
                )
                  return;
                setBusy(true);
                const result = await recoveryMutation.mutateAsync({
                  requestId: input.requestId,
                });
                await applyResult(input, result);
                setProgress("已恢复原稿，没有重新调用模型。");
              } catch {
                await persist({ ...latest.current, pending: undefined });
                setError(
                  "原稿仍无法通过完整校验，已保留证据；没有重新调用模型。"
                );
              } finally {
                recoveringRequestId.current = undefined;
                setBusy(false);
              }
            }}
          >
            恢复已收到的第{failedChapter.chapterIndex}集（不重新生成）
          </button>
          <button
            className={`${button} ml-2`}
            onClick={async () => {
              try {
                const raw = await utils.novelWorkspace.savedRaw.fetch({
                  requestId: failedChapter.requestId,
                });
                setSavedRaw(raw);
              } catch {
                setError("原稿读取失败，请重试；现有稿件保留。");
              }
            }}
          >
            查看保留原文
          </button>
          {savedRaw?.requestId === failedChapter.requestId && (
            <div className="mt-3">
              <p>
                这是模型返回的原文，可能含格式错误或未写完的内容。可复制正文到对应集编辑，核对后再续写；不会自动视为完整稿。
              </p>
              <textarea
                aria-label="保留的模型原文"
                readOnly
                className={field}
                rows={10}
                value={savedRaw.text}
              />
              <button
                className={button}
                onClick={() =>
                  downloadNovelText(
                    `第${failedChapter.chapterIndex}集-保留原文.txt`,
                    savedRaw.text,
                    "text/plain"
                  )
                }
              >
                下载保留原文
              </button>
              <p className="break-all text-xs">原文校验：{savedRaw.sha256}</p>
            </div>
          )}
        </div>
      )}
      {draft.pending && (
        <div className="mb-4 rounded-xl border border-amber-200/30 p-3 text-sm">
          <span role="status">{progress || "正在核对原请求进度…"}</span>
          <button
            disabled={busy}
            className={`${button} ml-3`}
            onClick={recover}
          >
            核对原请求
          </button>
          <p className="mt-2 text-xs">请求编号：{draft.pending.requestId}</p>
        </div>
      )}
    </>
  );
  const seriesSettings = (
    <>
      <section className="mb-5 rounded-xl border border-white/15 p-4">
        <label>
          全剧计划集数{" "}
          <input
            aria-label="全剧计划集数"
            type="number"
            min={1}
            step={1}
            className={field}
            value={draft.targetEpisodeCount || batchEnd(draft)}
            onChange={e => {
              const n = Number(e.target.value);
              if (Number.isSafeInteger(n) && n > 0)
                change({ targetEpisodeCount: n });
            }}
          />
        </label>
        <p className="mt-2 text-sm">
          第{draft.season || 1}季 · 当前批次：第{batchStart(draft)}–
          {batchEnd(draft)}
          集。小说稿与剧本使用同一集号。总集数随时可改，缩短计划不会删除任何已写内容。
        </p>
        {(draft.targetEpisodeCount || batchEnd(draft)) < batchEnd(draft) && (
          <button
            className={button}
            disabled={disabled}
            onClick={() => {
              const n = (draft.targetEpisodeCount || 1) - batchStart(draft) + 1;
              if (n < 1) {
                setError(
                  "本批已超出新计划；请保留原稿并开始下一季，或调整全剧计划。"
                );
                return;
              }
              change({
                episodeCount: n,
                outlineApproved: "",
                novelApproved: "",
              });
            }}
          >
            将本批范围缩到计划末集（稿件保留）
          </button>
        )}
        <button
          className={`${button} mt-2`}
          disabled={disabled}
          onClick={() => {
            if (
              !window.confirm(
                "开始下一季？本季全部稿件、模板和回执保留；新季从第1集开始，承接当前人物与伏笔，可继续修改方向。"
              )
            )
              return;
            const saved = JSON.stringify({ ...draft, seasons: undefined });
            change({
              ...emptyNovelWorkspace(),
              projectId: draft.projectId || projectId || draft.roundId,
              topic: draft.topic,
              direction: draft.direction,
              source: draft.source,
              mode: draft.mode,
              imitationGenre: draft.imitationGenre,
              imitationSynopsis: draft.imitationSynopsis,
              imitationSkeleton: draft.imitationSkeleton,
              libraryTemplatePicks: draft.libraryTemplatePicks,
              templates: draft.templates,
              modelPreference: draft.modelPreference,
              targetEpisodeCount: draft.targetEpisodeCount,
              season: (draft.season || 1) + 1,
              continuity: draft.continuity,
              seasons: [
                ...(draft.seasons || []),
                { season: draft.season || 1, workspace: saved },
              ],
            });
          }}
        >
          开始下一季
        </button>
        {!!draft.seasons?.length && (
          <details>
            <summary>保留的季稿（{draft.seasons.length}）</summary>
            {draft.seasons.map((v, i) => (
              <div key={i}>
                第{v.season}季{" "}
                <button
                  className="underline"
                  onClick={() =>
                    downloadNovelText(
                      `第${v.season}季.json`,
                      v.workspace,
                      "application/json"
                    )
                  }
                >
                  下载完整稿件
                </button>
                <button
                  disabled={disabled}
                  className="ml-3 underline"
                  onClick={() => {
                    if (!window.confirm("切回此季？当前季也完整保留。")) return;
                    const previous = JSON.parse(v.workspace) as NovelWorkspace;
                    change({
                      ...previous,
                      projectId: draft.projectId || projectId || draft.roundId,
                      seasons: [
                        ...draft.seasons!.filter((_, n) => n !== i),
                        {
                          season: draft.season || 1,
                          workspace: JSON.stringify({
                            ...draft,
                            seasons: undefined,
                          }),
                        },
                      ],
                    });
                  }}
                >
                  切回此季
                </button>
              </div>
            ))}
          </details>
        )}
      </section>
    </>
  );
  const sourceContent = (
    <>
      <fieldset disabled={disabled}>
        <div className="mt-4 flex gap-2">
          {(["source", "original", "imitation"] as const).map(mode => (
            <button
              key={mode}
              className={`${button} ${draft.mode === mode ? "bg-amber-200 text-slate-950" : ""}`}
              onClick={() => {
                if (mode === "source" || (mode === "imitation" && !draft.source)) {
                  flushSync(() => change({ mode }));
                  sourceFileInput.current?.click();
                } else change({ mode });
              }}
            >
              {mode === "source" ? "上传底本改编" : mode === "original" ? "原创新方向" : NOVEL_IMITATION_UI.modeLabel}
            </button>
          ))}
        </div>
        {draft.mode === "imitation" && (
          <div className="mt-3 text-sm" data-imitation-intro>
            <p>{NOVEL_IMITATION_UI.modeIntro}</p>
            <p className="mt-1 text-xs text-slate-400" aria-label="爆款仿写参考价">
              {NOVEL_IMITATION_UI.priceNote(NOVEL_IMITATION_SKELETON_CREDITS, NOVEL_IMITATION_EPISODE_CREDITS).replace(/当前为管理者测试流程，暂不扣积分。$/, "")}
            </p>
          </div>
        )}
        {(draft.mode === "source" || draft.mode === "imitation") && (
          <ManhuaNovelSourcePanel
            inline
            fileInputRef={sourceFileInput}
            value={draft.source}
            onChange={source => change({ source })}
            disabled={disabled}
          />
        )}
        <label className="mt-4 block">
          作品名称
          <input
            aria-label="作品名称"
            className={field}
            maxLength={200}
            value={draft.topic}
            onChange={e => change({ topic: e.target.value })}
          />
        </label>
        <label className="mt-4 block">
          创作方向
          <textarea
            aria-label="创作方向"
            className={field}
            maxLength={2000}
            rows={4}
            value={draft.direction}
            onChange={e => change({ direction: e.target.value })}
            placeholder="主角想得到什么？障碍是什么？希望观众期待什么？"
          />
        </label>
        {draft.mode === "imitation" && (
          <>
            <label className="mt-4 block">
              {NOVEL_IMITATION_UI.genreLabel}
              <input
                aria-label={NOVEL_IMITATION_UI.genreLabel}
                className={field}
                maxLength={200}
                value={draft.imitationGenre || ""}
                placeholder={NOVEL_IMITATION_UI.genrePlaceholder}
                onChange={e => change({ imitationGenre: e.target.value })}
              />
            </label>
            <label className="mt-4 block">
              {NOVEL_IMITATION_UI.synopsisLabel}
              <textarea
                aria-label={NOVEL_IMITATION_UI.synopsisLabel}
                className={field}
                maxLength={NOVEL_IMITATION_SYNOPSIS_MAX}
                rows={6}
                value={draft.imitationSynopsis || ""}
                placeholder={NOVEL_IMITATION_UI.synopsisPlaceholder}
                onChange={e => change({ imitationSynopsis: e.target.value })}
              />
            </label>
            <p className="mt-2 text-xs text-slate-400">{NOVEL_IMITATION_UI.templateHint}</p>
            <div className="mt-4" data-imitation-skeleton>
              <button
                className={button}
                disabled={disabled || skeletonBusy || !imitationBaseText(draft).trim()}
                onClick={() => void extractSkeleton()}
              >
                {skeletonBusy
                  ? skeletonProgress && skeletonProgress.total > 0
                    ? NOVEL_IMITATION_UI.skeletonProgress(skeletonProgress.done, skeletonProgress.total)
                    : NOVEL_IMITATION_UI.skeletonBusy
                  : draft.imitationSkeleton
                    ? NOVEL_IMITATION_UI.skeletonRedo
                    : NOVEL_IMITATION_UI.skeletonButton}
              </button>
              {draft.imitationSkeleton && (
                <p className="mt-2 text-sm" role="status">
                  {skeletonReady
                    ? NOVEL_IMITATION_UI.skeletonReady(draft.imitationSkeleton.skeleton.beats.length)
                    : NOVEL_IMITATION_UI.skeletonStale}
                </p>
              )}
              {skeletonReady && draft.imitationSkeleton && (
                <NovelImitationScoreCard
                  score={draft.imitationSkeleton.skeleton.score}
                  library={draft.imitationSkeleton.library}
                />
              )}
              {skeletonReady && draft.imitationSkeleton && (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer">{NOVEL_IMITATION_UI.skeletonTitle}</summary>
                  <ol className="mt-1 list-decimal space-y-1 pl-5">
                    {draft.imitationSkeleton.skeleton.beats.map((b, i) => (
                      <li key={i}>
                        <strong>{b.name}</strong>
                        <span className="ml-1 rounded bg-amber-200/15 px-1 text-xs text-amber-200">{b.function}</span>
                        <span className="ml-2 text-xs text-slate-400">{b.position}</span>
                        {b.roles.length ? <span className="ml-2 text-xs text-slate-400">{b.roles.join("、")}</span> : null}
                        <div className="text-xs text-slate-300">{b.summary}</div>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </div>
          </>
        )}
        <label className="mt-4 block text-sm">
          创作模型
          <select
            aria-label="创作模型"
            className={field}
            value={draft.modelPreference || "auto"}
            onChange={e =>
              change({
                modelPreference: e.target.value as NovelTestInput["modelPreference"],
              })
            }
          >
            {NOVEL_MODEL_OPTIONS.map(option => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <span className="mt-2 block text-xs text-slate-400">
            用于接下来提交的顾问与创作任务。所选线路暂不可用时会自动接续到其他线路，按实际完成的线路结算（不会高于所选线路的价格）；已生成内容保留。重新取建议只使用当前方向、底本和配比，不带旧回答；回复顾问才带对话。
          </span>
        </label>
        <button
          className={`${button} mt-4 bg-amber-200 text-slate-950`}
          disabled={disabled}
          onClick={() => {
            setSideTab("advisor");
            generate("advice");
          }}
        >
          {busy ? "创作服务处理中…" : "请创作顾问建议方向与模板"}
        </button>
        <div aria-live="polite" className="mt-2 text-sm" data-advisor-feedback>
          {error && (
            <p role="alert" className="text-amber-200">
              {error}
              {NOVEL_RECHARGE_HINT.test(error) && (
                <>
                  {" "}
                  <Link href="/pricing" className="underline">前往充值</Link>
                </>
              )}
            </p>
          )}
          {saveError && (
            <p role="alert" className="text-amber-200">
              {saveError}
            </p>
          )}
          {draft.pending && (
            <p role="status">{progress || "正在核对原请求进度…"}</p>
          )}
          {!error && !saveError && !draft.pending && (
            <p className="text-slate-400">
              {draft.mode === "imitation"
                ? NOVEL_IMITATION_UI.readyHint
                : "填好作品名称、方向，并采用正文选段后提交；无需先选择模板。"}
            </p>
          )}
        </div>
      </fieldset>
    </>
  );
  const advisorContent = (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-sm">
        <label className="inline-flex items-center gap-2">
          顾问档位
          <select
            aria-label="创作顾问档位"
            className="rounded border bg-transparent px-2 py-1"
            disabled={disabled}
            value={draft.advisorModelPreference || ""}
            onChange={e =>
              change({
                advisorModelPreference: (e.target.value || undefined) as NovelTestInput["modelPreference"],
              })
            }
          >
            <option value="">沿用创作线路</option>
            {NOVEL_ADVISOR_TIER_OPTIONS.map(option => {
              const price = resolveNovelAdvisorTierPrice(option);
              return (
                <option key={option.value} value={option.value}>
                  {option.label} · {price.promo ? "限时特价 " : ""}{price.credits} 积分/次
                </option>
              );
            })}
          </select>
        </label>
        <span className="inline-flex flex-wrap items-center gap-3 text-xs text-slate-300" aria-label="顾问档位价格">
          {NOVEL_ADVISOR_TIER_OPTIONS.map(option => {
            const price = resolveNovelAdvisorTierPrice(option);
            return (
              <span key={option.value}>
                {option.label}{" "}
                {price.promo ? <><s className="text-slate-500">{price.originalCredits}</s>{" "}</> : null}
                <strong className={price.promo ? "text-amber-200" : undefined}>{price.credits} 积分</strong>
                {price.promo ? <span className="ml-1 rounded bg-amber-200/15 px-1 text-amber-200">限时特价</span> : null}
              </span>
            );
          })}
        </span>
        {/* 语音／看片尚未定价，仍只对管理员开放。 */}
        {isManager && <label className="inline-flex items-center gap-2">
          <input
            type="checkbox"
            aria-label="语音输入"
            checked={advisorVoice}
            onChange={e => setAdvisorVoice(e.target.checked)}
          />
          语音输入
        </label>}
      </div>
      {isManager && advisorVoice && <NovelVoiceRevision key={draft.roundId} getWorkspace={() => latest.current} onApplyRevision={async (candidate, signal) => {
        if (signal.aborted || disabled || saving.current > 0) throw new Error("工作区正在保存或处理任务，未修改正文。");
        const before = latest.current;
        const next = await applyNovelVoiceCandidate(before, candidate);
        if (signal.aborted || !alive.current || latest.current !== before || running.current || saving.current > 0) throw new Error("正文或工作区在确认期间变化，未覆盖现稿。");
        if (!await persist(next, `voice-${candidate.id}`, true)) throw new Error("正文保存失败，未确认套用成功；候选稿保留，请先处理保存错误。");
        if (alive.current) { setActiveChapter(candidate.episode - 1); setWorkspaceTab("novel"); }
      }} scopeKey={`${userId}:${draft.roundId}`} context={JSON.stringify({ workspace: workspaceTab, activeEpisode: activeChapter + 1, title: draft.topic, direction: draft.direction, outline: draft.outline, currentChapter: draft.chapters[activeChapter], templates: draft.templates, chapterCount: draft.chapters.length })} disabled={disabled} onUse={text => { change({ advisorDraft: text }); setSideTab("advisor"); }} targets={draft.chapters.map((chapter, i) => ({ episode: i + 1, label: chapter ? `第${i + 1}集小说稿` : `第${i + 1}集尚无正文` }))} onNavigate={target => { if (disabled || !latest.current.chapters[target.episode - 1]) throw new Error("该集正文尚未生成或工作区忙，未切换。"); setActiveChapter(target.episode - 1); setWorkspaceTab("novel"); return JSON.stringify({ episode: target.episode, text: latest.current.chapters[target.episode - 1], next: "以本次返回正文为准；修改前调用novelText read获取revision。" }); }} onAskAdvisor={async question => await generate("advice", undefined, 1, question)} />}
      <section className="mt-5 space-y-3" aria-label={NOVEL_CREATIVE_PREMISE_UI.title}>
        <h3 className="font-semibold">{NOVEL_CREATIVE_PREMISE_UI.title}</h3>
        <p className="text-xs text-slate-400">{NOVEL_CREATIVE_PREMISE_UI.intro}</p>
        <div className="flex flex-wrap gap-2">
          <button
            className={button}
            disabled={disabled}
            onClick={() => generate("advice", undefined, 1, undefined, "creative_premises")}
          >
            {NOVEL_CREATIVE_PREMISE_UI.generate}
          </button>
          {premiseBatches.length > 0 && (
            <button
              className={button}
              disabled={disabled}
              onClick={() =>
                generate(
                  "advice",
                  undefined,
                  1,
                  undefined,
                  "creative_premises",
                  false,
                  collectNovelCreativePremiseExclusions(premiseBatches)
                )
              }
            >
              {NOVEL_CREATIVE_PREMISE_UI.refresh}
            </button>
          )}
          {premiseUsage.data && (
            <span className="self-center text-xs text-slate-300" aria-label="核心创意次数">
              {NOVEL_CREATIVE_PREMISE_UI.usage(premiseUsage.data.used)}
              {premiseUsage.data.nextCost > 0 && (
                <strong className="ml-2 text-amber-200">{NOVEL_CREATIVE_PREMISE_UI.usageCost}</strong>
              )}
            </span>
          )}
        </div>
        {!!draft.creativePremises?.premises.length && (
          <div className="space-y-3" aria-label={NOVEL_CREATIVE_PREMISE_UI.batchTitle}>
            {draft.creativePremises.premises.map((p, i) => (
              <article key={`${draft.creativePremises!.requestId}-${i}`} className="rounded-xl border border-amber-200/20 p-3 text-sm">
                <h4 className="font-semibold">{p.title}</h4>
                <p className="mt-2 whitespace-pre-wrap">{NOVEL_CREATIVE_PREMISE_UI.fields.whatIf}：{p.whatIf}</p>
                <p className="mt-1 whitespace-pre-wrap">{NOVEL_CREATIVE_PREMISE_UI.fields.ruleAndCost}：{p.ruleAndCost}</p>
                <p className="mt-1 whitespace-pre-wrap">{NOVEL_CREATIVE_PREMISE_UI.fields.drives}：{p.drives}</p>
                <p className="mt-1 whitespace-pre-wrap text-amber-200">{NOVEL_CREATIVE_PREMISE_UI.fields.twist}：{p.twist}</p>
                <p className="mt-1 whitespace-pre-wrap">{NOVEL_CREATIVE_PREMISE_UI.fields.logline}：{p.logline}</p>
                <p className="mt-1 whitespace-pre-wrap text-slate-400">{NOVEL_CREATIVE_PREMISE_UI.fields.risk}：{p.risk}</p>
                {!!p.templates?.length && (
                  <p className="mt-1 whitespace-pre-wrap">
                    {NOVEL_CREATIVE_PREMISE_UI.templatesLabel}：
                    {p.templates
                      .map(id => {
                        const card = cards.find(c => c.publicId === id);
                        return card ? templateChoiceLabel(card) : id;
                      })
                      .join("、")}
                  </p>
                )}
                {!!p.outline && (
                  <p className="mt-1 whitespace-pre-wrap">{NOVEL_CREATIVE_PREMISE_UI.fields.outline}：{"\n"}{p.outline}</p>
                )}
                {!!p.templates?.some(id => cards.some(c => c.publicId === id)) && (
                  <button
                    className={`${button} mr-2 mt-3`}
                    disabled={
                      disabled ||
                      p.templates.filter(id => cards.some(c => c.publicId === id)).every(id => draft.templates.some(t => t.publicId === id))
                    }
                    onClick={() => addTemplates(p.templates!.filter(id => cards.some(c => c.publicId === id)))}
                  >
                    {NOVEL_CREATIVE_PREMISE_UI.adoptTemplates}
                  </button>
                )}
                <button
                  className={`${button} mt-3`}
                  disabled={disabled}
                  onClick={() => {
                    const text = formatNovelCreativePremise(p);
                    const current = latest.current.creativePremise?.trim();
                    if (current && current !== text && !window.confirm(NOVEL_CREATIVE_PREMISE_UI.adoptReplaceConfirm)) return;
                    change({ creativePremise: text });
                  }}
                >
                  {NOVEL_CREATIVE_PREMISE_UI.adopt}
                </button>
              </article>
            ))}
          </div>
        )}
        <label className="block text-sm">
          {NOVEL_CREATIVE_PREMISE_UI.fieldLabel}
          <textarea
            aria-label={NOVEL_CREATIVE_PREMISE_UI.fieldLabel}
            className={field}
            rows={5}
            maxLength={NOVEL_CREATIVE_PREMISE_MAX}
            disabled={disabled}
            value={draft.creativePremise || ""}
            onChange={e => change({ creativePremise: e.target.value || undefined })}
            placeholder={NOVEL_CREATIVE_PREMISE_UI.placeholder}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button
            className={button}
            disabled={disabled || !draft.creativePremise}
            onClick={() => change({ creativePremise: undefined })}
          >
            {NOVEL_CREATIVE_PREMISE_UI.clear}
          </button>
          <p className="text-xs text-slate-400">{NOVEL_CREATIVE_PREMISE_UI.note}</p>
        </div>
      </section>
      {(

        <div className="mt-5 space-y-3">
          <h3 className="font-semibold">与创作顾问讨论</h3>
          <div
            ref={conversation}
            aria-label="顾问对话记录"
            className="max-h-80 space-y-3 overflow-y-auto rounded-xl bg-black/20 p-3"
          >
            {adviceRuns.map(r => (
              <div key={r.input.requestId}>
                <button
                  className="mb-2 text-xs underline disabled:no-underline disabled:text-emerald-200"
                  disabled={
                    disabled || adviceRun?.input.requestId === r.input.requestId
                  }
                  onClick={() => change({ advisorAnchor: r.input.requestId })}
                >
                  {adviceRun?.input.requestId === r.input.requestId
                    ? "当前采用的讨论"
                    : "以这版继续讨论与创作"}
                </button>
                <p className="mb-2 whitespace-pre-wrap text-sm text-amber-200">
                  你：
                  {r.input.advisorMessage ||
                    "请依据创作方向提出建议与模板推荐。"}
                </p>
                <p className="whitespace-pre-wrap text-sm leading-7">
                  顾问：
                  {
                    novelAdviceSchema.parse(JSON.parse(r.result.text))
                      .assessment
                  }
                </p>
                {r.result.model && (
                  <p className="mt-2 text-xs text-slate-400">
                    备注：{novelModelLabel(r.result.model)}
                    {r.result.settings
                      ? ` · 推理：${r.result.settings.reasoning === "off" ? "关闭" : r.result.settings.reasoning === "enabled" ? "已开启" : r.result.settings.reasoning} · 输出上限：${r.result.settings.maxTokens}`
                      : ""}
                  </p>
                )}
              </div>
            ))}
            {draft.pending?.advisorMessage && (
              <p className="whitespace-pre-wrap text-sm text-amber-200">
                你：{draft.pending.advisorMessage}
              </p>
            )}
          </div>
          <label className="block text-sm">
            回复顾问
            <textarea
              aria-label="回复顾问"
              className={field}
              rows={3}
              maxLength={2000}
              disabled={disabled}
              value={draft.advisorDraft || ""}
              onChange={e => change({ advisorDraft: e.target.value })}
              placeholder="例如：保留未来武器；这三个模板分别负责权谋、破局和对白，你建议怎么组合？"
            />
          </label>
          <button
            className={button}
            disabled={disabled || !draft.advisorDraft?.trim()}
            onClick={() =>
              generate("advice", undefined, 1, draft.advisorDraft?.trim())
            }
          >
            发送给顾问
          </button>
          <button
            className={`${button} ml-2`}
            disabled={disabled || !draft.advisorDraft?.trim()}
            onClick={() =>
              generate(
                "advice",
                undefined,
                1,
                draft.advisorDraft?.trim(),
                "story_variants"
              )
            }
          >
            按新方向生成3个故事方案
          </button>
          <p className="text-xs text-slate-400">
            回复会带上前文与当前模板分工。故事线不满意时，写出新方向再生成3个故事方案；顾问结合原有情节与库内模板，展示具体变化与取舍。原稿保留，方案不自动采用。
          </p>
          <h3 className="font-semibold">可选模板 · 讨论不会自动更改选择</h3>
          {recommendationAdvice?.recommendations.map(r => (
            <article
              key={r.publicId}
              className="rounded-xl border border-emerald-200/20 p-3"
            >
              <h4>
                {cards.find(c => c.publicId === r.publicId)
                  ? templateChoiceLabel(
                      cards.find(c => c.publicId === r.publicId)!
                    )
                  : r.publicId}
              </h4>
              <p className="mt-2 text-sm">推荐原因：{r.reason}</p>
              <p className="mt-2 text-sm text-slate-400">取舍：{r.tradeoff}</p>
              <button
                disabled={
                  disabled ||
                  draft.templates.some(t => t.publicId === r.publicId)
                }
                className={`${button} mt-3`}
                onClick={() => addTemplate(r.publicId)}
              >
                加入本轮候选
              </button>
            </article>
          ))}
          {!adviceRun?.input.advisorMessage &&
            !advice?.variants &&
            advice && advice.recommendations.length < 3 && (
              <p className="text-xs text-amber-200">
                可推荐的库内模板不足3个，未编造补足。
              </p>
            )}
        </div>
      )}
    </>
  );
  const templateCatalog = (
    <>
      <button
        className={`${button} mt-3`}
        disabled={disabled || templates.isFetching}
        onClick={() => void templates.refetch()}
      >
        刷新模板库
      </button>
      {templateCatalogConnected === false && <p role="status">模板即时更新正在重连，已有选择保留。<button type="button" onClick={() => void templates.refetch()}>读取最新模板</button></p>}
      {templates.isError && (
        <div role="alert" className="mt-3 text-sm text-amber-200">
          模板加载失败，已有选择保留。
          <button
            className="ml-2 underline"
            onClick={() => void templates.refetch()}
          >
            重试读取
          </button>
        </div>
      )}
      <ManhuaTemplatePicker
        layout="workbench"
        chosenIds={draft.templates.map(t => t.publicId)}
        cards={cards}
        value={selected}
        disabled={disabled}
        onChange={id => {
          setSelected(id);
          if (id) addTemplate(id);
        }}
      />
    </>
  );
  const templateMix = (
    <>
      {!!draft.templates.length && (
        <div
          className="mt-4 rounded-xl border border-amber-200/20 p-3"
          aria-label="模板创作配比"
        >
          <p className="font-medium">
            创作配比{weighted ? ` · 合计 ${weightTotal}%` : ""}
          </p>
          <p className="mt-2 text-xs text-slate-400">
            表示手法影响程度，不按字数分配。0%仅作情节参考；调整只影响下一次生成，已有稿保留。单独使用一个模板时按100%创作。
          </p>
          <button
            className={`${button} mt-2`}
            disabled={disabled}
            onClick={() =>
              change({
                templates: draft.templates.map((t, i) => ({
                  ...t,
                  weight:
                    Math.floor(100 / draft.templates.length) +
                    (i < 100 % draft.templates.length ? 1 : 0),
                })),
              })
            }
          >
            {weighted ? "平均分配" : "设置百分比"}
          </button>
          {!weightValid && (
            <p role="alert" className="mt-2 text-sm text-amber-200">
              请将所有模板配比合计调整为100%，不会自动改动你的比例。
            </p>
          )}
        </div>
      )}
      {draft.templates.map(t => (
        <div
          key={t.publicId}
          className="mt-3 rounded-lg border border-white/10 p-3"
        >
          <div className="flex justify-between">
            <span>
              {cards.find(c => c.publicId === t.publicId)
                ? templateChoiceLabel(
                    cards.find(c => c.publicId === t.publicId)!
                  )
                : t.publicId}
            </span>
            <button
              disabled={disabled}
              onClick={() =>
                change({
                  templates: draft.templates.filter(
                    x => x.publicId !== t.publicId
                  ),
                })
              }
            >
              移除
            </button>
          </div>
          <details className="novel-method-details">
            <summary>查看呈现方法与分工建议</summary>
            <TemplateRoleGuide
              card={cards.find(c => c.publicId === t.publicId)}
              disabled={disabled}
              onApply={role =>
                change({
                  templates: draft.templates.map(x =>
                    x.publicId === t.publicId ? { ...x, role } : x
                  ),
                })
              }
            />
          </details>
          {weighted && (
            <label className="mt-2 block text-xs">
              创作占比（%）
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                aria-label={`模板滑杆 ${t.publicId}`}
                disabled={disabled}
                value={t.weight ?? 0}
                onChange={e =>
                  change({
                    templates: draft.templates.map(x =>
                      x.publicId === t.publicId
                        ? { ...x, weight: Number(e.target.value) }
                        : x
                    ),
                  })
                }
              />
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                aria-label={`模板占比 ${t.publicId}`}
                className={field}
                disabled={disabled}
                value={t.weight ?? ""}
                onChange={e => {
                  const value =
                    e.target.value === "" ? undefined : Number(e.target.value);
                  if (
                    value !== undefined &&
                    (!Number.isInteger(value) || value < 0 || value > 100)
                  )
                    return;
                  change({
                    templates: draft.templates.map(x =>
                      x.publicId === t.publicId ? { ...x, weight: value } : x
                    ),
                  });
                }}
              />
            </label>
          )}
          <label className="mt-2 block text-xs">
            组合时负责什么
            <input
              aria-label={`模板分工 ${t.publicId}`}
              disabled={disabled}
              className={field}
              maxLength={160}
              value={t.role}
              onChange={e =>
                change({
                  templates: draft.templates.map(x =>
                    x.publicId === t.publicId
                      ? { ...x, role: e.target.value }
                      : x
                  ),
                })
              }
            />
          </label>
        </div>
      ))}
    </>
  );
  /** 审稿改稿改动情节时提醒核对大纲（模型申报 + 代码兜底核对）。 */
  const outlineAlert = novelOutlineAlertSummary(draft);
  /** 最近一次仿写大纲结果（结构对照）；当前不是仿写模式或解析失败时不显示。 */
  const imitationOutline = (() => {
    if (draft.mode !== "imitation") return null;
    const run = [...draft.runs]
      .reverse()
      .find(r => r.input.stage === "outline" && r.input.imitation && r.input.roundId === draft.roundId);
    if (!run) return null;
    const parsed = novelImitationOutlineSchema.safeParse(
      (() => {
        try {
          return JSON.parse(run.result.text);
        } catch {
          return null;
        }
      })()
    );
    return parsed.success ? parsed.data : null;
  })();
  /** 原创度自查（纯代码比对，只提示不改稿）：重名比对底稿名称表，句子比对底稿全文。结果按文本缓存。 */
  const originality = (text: string, withSentences: boolean) => {
    if (draft.mode !== "imitation" || !skeletonReady || !text.trim()) return null;
    const base = imitationBaseText(draft);
    const key = `${withSentences ? 1 : 0}|${currentBaseSha}|${text}`;
    const hit = originalityCache.current.get(key);
    if (hit) return hit;
    const value = {
      names: findNovelNameOverlaps(text, draft.imitationSkeleton?.skeleton.properNouns ?? []),
      sentences: withSentences ? findNovelSentenceOverlaps(text, base).map(s => s.fragment) : [],
    };
    if (originalityCache.current.size > 50) originalityCache.current.clear();
    originalityCache.current.set(key, value);
    return value;
  };
  const storyContent = (
    <>
      <button
        disabled={disabled || !draft.templates.length}
        className={`${button} mt-4`}
        onClick={() =>
          generate("advice", undefined, 1, undefined, "story_variants")
        }
      >
        生成3个故事方案
      </button>
      <p className="mt-2 text-sm text-slate-400">
        选好模板即可比较三个故事走向。采用后可编辑大纲，再确认生成小说。
      </p>
      {[...adviceRuns]
        .reverse()
        .filter(r => r.input.advisorIntent === "story_variants")
        .map(run => (
          <section
            key={run.input.requestId}
            className="mt-5 space-y-3"
            aria-label="故事线方案"
          >
            <h3 className="font-semibold">
              {run.input.advisorMessage
                ? `新方向：${run.input.advisorMessage}`
                : "所选模板 · 三个故事走向"}
            </h3>
            {novelAdviceSchema
              .parse(JSON.parse(run.result.text))
              .variants?.map(variant => (
                <article
                  key={variant.id}
                  className="rounded-xl border border-amber-200/20 p-4"
                >
                  <h4 className="text-lg font-semibold">
                    {variant.id} · {variant.title}
                  </h4>
                  <p className="mt-2 whitespace-pre-wrap">
                    {variant.outline.premise}
                  </p>
                  <p className="mt-2 whitespace-pre-wrap text-sm">
                    人物：{variant.outline.characters}
                  </p>
                  <p className="mt-2 text-sm text-amber-200">
                    变化：{variant.changeSummary}
                  </p>
                  <p className="mt-2 text-sm text-slate-400">
                    取舍：{variant.tradeoff}
                  </p>
                  {variant.outline.episodes.map(ep => (
                    <div
                      key={ep.index}
                      className="mt-3 border-t border-white/10 pt-2 text-sm"
                    >
                      <h5 className="font-semibold">
                        第{ep.index}集 · {ep.title}
                      </h5>
                      <p className="whitespace-pre-wrap">{ep.events}</p>
                      <p className="mt-1">本集兑现：{ep.payoff}</p>
                      <p>追看理由：{ep.hook}</p>
                    </div>
                  ))}
                  <details className="mt-3 text-sm">
                    <summary>模板分工与配比</summary>
                    {variant.templates.map(t => (
                      <p key={t.publicId}>
                        {cards.find(c => c.publicId === t.publicId)
                          ? templateChoiceLabel(
                              cards.find(c => c.publicId === t.publicId)!
                            )
                          : t.publicId}{" "}
                        · {t.weight}% · {t.role}
                      </p>
                    ))}
                  </details>
                  <button
                    className={`${button} mt-3`}
                    disabled={
                      disabled ||
                      (run.input.episodeStart || 1) !== batchStart(draft)
                    }
                    onClick={() => {
                      if (
                        variant.templates.some(
                          t => !cards.some(c => c.publicId === t.publicId)
                        )
                      ) {
                        setError(
                          "方案内有已不可用模板，请刷新模板库后重新提案。"
                        );
                        return;
                      }
                      if (
                        !window.confirm(
                          "采用此故事线？当前大纲、小说与模板会保存到采用前版本；不会自动生成小说。"
                        )
                      )
                        return;
                      change({
                        storyVersions: [
                          ...(draft.storyVersions || []),
                          {
                            label: `采用${variant.id} · ${variant.title}前 · ${new Date().toLocaleString()}`,
                            outline: draft.outline,
                            episodeCount: draft.episodeCount,
                            episodeStart: batchStart(draft),
                            advisorAnchor: draft.advisorAnchor,
                            chapters: [...draft.chapters],
                            templates: draft.templates.map(t => ({
                              ...t,
                            })),
                          },
                        ],
                        outline: formatNovelOutline(variant.outline),
                        templates: variant.templates.map(t => ({ ...t })),
                        episodeCount: run.input.episodeCount,
                        chapters: [...draft.chapters],
                        episodeStart: run.input.episodeStart || 1,
                        outlineApproved: "",
                        novelApproved: "",
                        advisorAnchor: run.input.requestId,
                      });
                    }}
                  >
                    采用这条故事线
                  </button>
                </article>
              ))}
          </section>
        ))}
      {!!draft.storyVersions?.length && (
        <details className="mt-4">
          <summary>采用前版本（{draft.storyVersions.length}）</summary>
          {draft.storyVersions.map((version, index) => (
            <article
              key={index}
              className="mt-3 rounded-xl border border-white/10 p-3"
            >
              <p>{version.label}</p>
              <details>
                <summary>查看原稿</summary>
                <pre className="whitespace-pre-wrap text-sm">
                  {[version.outline, ...version.chapters].join("\n\n") ||
                    "尚未生成正文"}
                </pre>
              </details>
              <button
                className={`${button} mt-2`}
                disabled={disabled}
                onClick={() => {
                  if (
                    !window.confirm(
                      "恢复此版本？当前稿件也会保留，恢复后请重新确认大纲与小说。"
                    )
                  )
                    return;
                  change({
                    storyVersions: [
                      ...(draft.storyVersions || []),
                      {
                        label: `恢复前 · ${new Date().toLocaleString()}`,
                        outline: draft.outline,
                        episodeCount: draft.episodeCount,
                        episodeStart: batchStart(draft),
                        advisorAnchor: draft.advisorAnchor,
                        chapters: [...draft.chapters],
                        templates: draft.templates.map(t => ({ ...t })),
                      },
                    ],
                    outline: version.outline,
                    episodeCount: version.episodeCount || draft.episodeCount,
                    episodeStart: version.episodeStart || 1,
                    advisorAnchor: version.advisorAnchor,
                    chapters: [...version.chapters],
                    templates: version.templates.map(t => ({ ...t })),
                    outlineApproved: "",
                    novelApproved: "",
                  });
                }}
              >
                恢复此版本
              </button>
            </article>
          ))}
        </details>
      )}
      <button
        className={`${button} mt-4`}
        disabled={disabled || !advice || !draft.templates.length}
        onClick={() => void generate("outline")}
      >
        生成本批续写提案
      </button>
      {outlineAlert.level !== "none" && (
        <p className="novel-outline-alert-note mt-4" role="status">
          {outlineAlert.level === "major"
            ? "修改版已偏离原大纲，采用前请先核对并更新大纲"
            : "审稿改稿改动了情节，请核对大纲"}
          （第{outlineAlert.chapters.join("、")}集）。更新本集大纲条目，或核对无误后点「大纲已核对」，提醒即消失。
          <button
            type="button"
            className="ml-3 underline"
            disabled={Boolean(initial.error)}
            onClick={() => {
              const flagged = new Set(outlineAlert.chapters.map(n => n - 1));
              const now = new Date().toISOString();
              change({
                chapterRevisions: (draft.chapterRevisions || []).map(entry =>
                  flagged.has(entry.index) && !entry.outlineCheckedAt
                    ? { ...entry, outlineCheckedAt: now }
                    : entry
                ),
              });
            }}
          >
            大纲已核对
          </button>
        </p>
      )}
      <label className="mt-4 block">
        提案与大纲 · 可修改
        <textarea
          aria-label="提案与大纲"
          disabled={disabled}
          className={`${field}${outlineAlert.level === "major" ? " novel-outline-alert novel-outline-alert-flash" : outlineAlert.level === "partial" ? " novel-outline-alert" : ""}`}
          rows={12}
          value={draft.outline}
          onChange={e =>
            change({
              outline: e.target.value,
              outlineApproved: "",
              novelApproved: "",
            })
          }
          maxLength={14000}
        />
      </label>
      {imitationOutline && (
        <NovelImitationStructureMap
          plan={imitationOutline}
          stale={formatNovelImitationOutline(imitationOutline) !== draft.outline}
        />
      )}
      {(() => {
        const check = originality(draft.outline, false);
        return check ? <NovelOriginalityNote names={check.names} sentences={[]} /> : null;
      })()}
      <button
        disabled={disabled || !draft.outline.trim()}
        className={`${button} mt-3`}
        onClick={() => {
          change({ outlineApproved: draft.outline, novelApproved: "" });
          setActiveChapter(batchStart(draft) - 1);
          setWorkspaceTab("novel");
        }}
      >
        确认大纲，开始分集写作
      </button>
    </>
  );
  const novelControls = (
    <>
      <div className="my-3 flex flex-wrap gap-2">
        <button
          className={`${button} bg-amber-200 text-slate-950`}
          disabled={disabled || !!draft.generationQueue}
          onClick={() => void startBatch("chapter")}
        >
          生成本批未写集数（逐集保存）
        </button>
        {draft.generationQueue && (
          <>
            <span role="status">
              本批下一集：{draft.generationQueue.next} /{" "}
              {draft.generationQueue.end} ·{" "}
              {queueActive.current ? "运行中" : "已暂停"}
            </span>
            <button
              className={button}
              onClick={() => {
                queueActive.current = false;
                setProgress("已暂停后续请求；当前请求仍会保存，不重提。");
              }}
            >
              暂停后续生成
            </button>
            <button
              className={button}
              disabled={busy || !!draft.pending || !!saveError}
              onClick={() => {
                if (
                  window.confirm(
                    `从下一集继续已确认批次？每集单独提交，每集${queueEpisodeCostLabel(draft, draft.generationQueue?.stage === "script" ? "script" : "chapter").replace(/^本次/, "")}，失败即停。`
                  )
                ) {
                  queueActive.current = true;
                  setProgress("正在继续本批…");
                }
              }}
            >
              继续本批
            </button>
            <button
              className={button}
              disabled={busy || !!draft.pending}
              onClick={() => {
                queueActive.current = false;
                change({ generationQueue: undefined });
              }}
            >
              结束本批生成，保留已有稿
            </button>
          </>
        )}
      </div>
      <details className="my-3 rounded-xl border border-white/15 p-3">
        <summary>续写档案 · 人物、前情与未解伏笔</summary>
        <p className="text-xs">
          长篇续写使用累计档案与最近两集全文；全部原文仍保留。修改早期情节后，请同步核对档案再续写。新季沿用上一季档案。
        </p>
        <textarea
          aria-label="续写档案"
          className={field}
          rows={6}
          maxLength={8000}
          value={draft.continuity || ""}
          onChange={e =>
            change({
              continuity: e.target.value,
              continuityBase: undefined,
            })
          }
        />
        <button
          className={button}
          disabled={busy || !!draft.pending || !draft.continuity?.trim()}
          onClick={() => {
            let through = 0;
            while (draft.chapters[through]?.trim()) through++;
            change({
              continuityThrough: through,
              continuityBase: draft.chapters.slice(0, through).join("\n\n"),
            });
          }}
        >
          已核对档案与当前原文
        </button>
      </details>
    </>
  );
  const novelChapter = (
    <>
      {[Math.min(activeChapter, chapterCount - 1)].map(i => (
        <div key={i} className="novel-chapter-content mt-4">
          <div className="flex items-center gap-3">
            <h3>第{i + 1}集</h3>
            <button
              className={button}
              disabled={
                disabled ||
                i + 1 < batchStart(draft) ||
                i + 1 > batchEnd(draft) ||
                !draft.outlineApproved ||
                draft.outlineApproved !== draft.outline ||
                (i > 0 && !draft.chapters[i - 1])
              }
              onClick={() => generate("chapter", undefined, i + 1)}
            >
              {draft.chapters[i] ? "重新生成本集" : "生成本集"}
            </button>
            <button
              className={button}
              disabled={disabled || (draft.chapters[i] || "").trim().length < 500}
              onClick={() => reviseChapter(i + 1)}
            >
              审稿改稿
            </button>
            <button
              className={button}
              disabled={disabled || (draft.chapters[i] || "").trim().length < 500}
              onClick={() => setCompareFor(compareFor === i ? null : i)}
            >
              多线路审稿对比
            </button>
            {(
              [
                ["reviseModelPreference", "审稿线路"],
                ["rewriteModelPreference", "改稿线路"],
              ] as const
            ).map(([key, title]) => (
              <label key={key} className="inline-flex items-center gap-2 text-sm">
                {title}
                <select
                  aria-label={`第${i + 1}集${title}`}
                  className="rounded border px-2 py-1"
                  disabled={disabled}
                  value={draft[key] || draft.modelPreference || "auto"}
                  onChange={e =>
                    change({
                      [key]: e.target.value as NovelTestInput["modelPreference"],
                    })
                  }
                >
                  {NOVEL_MODEL_OPTIONS.map(option => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {compareFor === i && (
            <NovelReviewCompareStart
              chapterIndex={i + 1}
              selected={compareLanes}
              credits={novelReviewCompareCredits(compareLanes)}
              disabled={disabled}
              minLanes={NOVEL_REVIEW_COMPARE_MIN_LANES}
              onChange={setCompareLanes}
              onStart={() => void startCompare(i + 1)}
              onCancel={() => setCompareFor(null)}
            />
          )}
          <textarea
            aria-label={`第${i + 1}集小说稿`}
            disabled={Boolean(initial.error)}
            className="novel-manuscript"
            rows={20}
            maxLength={6600}
            value={draft.chapters[i] || ""}
            onChange={e => {
              const chapters = [...draft.chapters];
              chapters[i] = e.target.value;
              const chapterWarnings = { ...draft.chapterWarnings };
              for (let j = i + 1; j < draft.chapters.length; j++)
                if (chapters[j])
                  chapterWarnings[String(j)] = "前文已修改，请核对本集衔接。";
              change({ chapters, chapterWarnings, novelApproved: "" });
            }}
          />
          <NovelQualityHints text={draft.chapters[i] || ""} />
          {(() => {
            const check = originality(draft.chapters[i] || "", true);
            return check ? (
              <NovelOriginalityNote names={check.names} sentences={check.sentences} episode={i + 1} />
            ) : null;
          })()}
          {(draft.reviewCompares || [])
            .filter(c => c.index === i)
            .map(entry => (
              <NovelReviewComparePanel
                key={entry.compareId}
                entry={entry}
                currentText={draft.chapters[i] || ""}
                disabled={disabled || Boolean(initial.error)}
                rewriteLabel={
                  NOVEL_MODEL_OPTIONS.find(
                    o => o.value === (draft.rewriteModelPreference || draft.modelPreference || "auto")
                  )?.label || "自动"
                }
                onRetry={lane => void retryCompareLane(entry, lane)}
                onRevise={override => void reviseChapter(i + 1, { override, original: entry.original })}
              />
            ))}
          <NovelChapterRevisionPanel
            entries={(draft.chapterRevisions || []).filter(r => r.index === i)}
            disabled={disabled || Boolean(initial.error)}
            outlineState={draft}
            onAdopt={(requestId, outlineAlert) => {
              if (
                !window.confirm(
                  outlineAlert === "major"
                    ? "修改版已偏离原大纲，采用前请先核对并更新大纲。\n仍要采用最终修改版？当前正文会保留为本集历史版本。"
                    : outlineAlert === "partial"
                      ? "本次修改改动了情节，请留意与大纲是否一致。\n采用最终修改版？当前正文会保留为本集历史版本。"
                      : "采用最终修改版？当前正文会保留为本集历史版本。"
                )
              )
                return;
              try {
                change(adoptNovelRevision(latest.current, requestId));
              } catch (e) {
                setError(e instanceof Error ? e.message : "无法采用修改版");
              }
            }}
          />
          {draft.chapterWarnings?.[String(i)] && (
            <div className="mt-2 text-sm text-amber-200" role="status">
              {draft.chapterWarnings[String(i)]}
              <button
                className="ml-2 underline"
                onClick={() => {
                  const warnings = { ...draft.chapterWarnings };
                  delete warnings[String(i)];
                  change({ chapterWarnings: warnings });
                }}
              >
                已核对本集
              </button>
            </div>
          )}
          {(draft.runs.some(r => r.input.stage === "chapter" && r.input.chapterIndex === i + 1) || draft.chapterVersions?.some(v => v.index === i)) && (
            <details className="mt-2 text-sm">
              <summary>本集生成稿与保留版本</summary>
              {draft.runs
                .filter(
                  r =>
                    r.input.stage === "chapter" &&
                    r.input.chapterIndex === i + 1
                )
                .map(r => {
                  const chapter = novelChapterSchema.parse(
                    JSON.parse(r.result.text)
                  );
                  const text = `${chapter.title}\n\n${chapter.text}`;
                  return (
                    <article key={r.input.requestId} className="mt-2">
                      <pre className="max-h-64 overflow-auto whitespace-pre-wrap">
                        {text}
                      </pre>
                      <button
                        disabled={Boolean(initial.error)}
                        className="underline"
                        onClick={() => {
                          if (
                            !window.confirm(
                              "采用这份生成稿？当前手动修改会保留为本集历史版本。"
                            )
                          )
                            return;
                          const chapters = [...draft.chapters];
                          chapters[i] = text;
                          const warnings = {
                            ...draft.chapterWarnings,
                            [String(i)]:
                              "已采用历史生成稿，请结合当前前文核对衔接。",
                          };
                          for (let j = i + 1; j < draft.chapters.length; j++)
                            if (chapters[j])
                              warnings[String(j)] =
                                "前文已修改，请核对本集衔接。";
                          change({
                            chapters,
                            chapterWarnings: warnings,
                            chapterVersions: [
                              ...(draft.chapterVersions || []),
                              {
                                index: i,
                                text: draft.chapters[i] || "",
                                savedAt: new Date().toISOString(),
                              },
                            ],
                            novelApproved: "",
                          });
                        }}
                      >
                        采用这份生成稿
                      </button>
                    </article>
                  );
                })}
              {draft.chapterVersions
                ?.filter(v => v.index === i)
                .map((v, n) => (
                  <details key={n}>
                    <summary>
                      手动稿 · {new Date(v.savedAt).toLocaleString()}
                    </summary>
                    <pre className="whitespace-pre-wrap">{v.text}</pre>
                    <button type="button" disabled={Boolean(initial.error) || draft.chapters[i] === v.text} className="underline" onClick={() => {
                      if (!window.confirm(`将第${i + 1}集还原为这个版本？当前正文会另存为历史版本，其他集正文不变。`)) return;
                      const chapters = [...draft.chapters]; chapters[i] = v.text;
                      const chapterWarnings = {...draft.chapterWarnings, [String(i)]: "已还原历史版本，请核对内容与衔接。"};
                      for (let j = i + 1; j < chapters.length; j++) if (chapters[j]) chapterWarnings[String(j)] = "前文已还原，请核对本集衔接。";
                      change({chapters, chapterWarnings, novelApproved: "", chapterVersions: [...(draft.chapterVersions || []), {index:i, text:draft.chapters[i] || "", savedAt:new Date().toISOString()}]});
                    }}>还原这个版本</button>
                  </details>
                ))}
            </details>
          )}
        </div>
      ))}
    </>
  );
  const novelConfirm = (
    <>
      <button
        disabled={
          disabled ||
          !draft.outlineApproved ||
          draft.outlineApproved !== draft.outline ||
          draft.chapters
            .slice(batchStart(draft) - 1, batchEnd(draft))
            .filter(c => c.trim().length >= 500).length !== draft.episodeCount
        }
        className={`${button} mt-4 bg-amber-200 text-slate-950`}
        onClick={() => {
          change({ novelApproved: currentNovel });
          setWorkspaceTab("scripts");
        }}
      >
        确认这版小说，生成剧本
      </button>
      {!draft.outlineApproved || draft.outlineApproved !== draft.outline ? (
        <p className="novel-muted mt-2 text-xs">
          请先在「底本与方向」确认当前大纲，再确认小说。
        </p>
      ) : draft.chapters
          .slice(batchStart(draft) - 1, batchEnd(draft))
          .filter(c => c.trim().length >= 500).length !== draft.episodeCount ? (
        <p className="novel-muted mt-2 text-xs">
          本批还有未完成的稿件；每集至少 500 字，完成后即可确认。
        </p>
      ) : null}
    </>
  );
  const continueContent = (
    <>
      <section className="mt-6 rounded-xl border border-amber-200/20 p-4">
        <h2>审阅后续写</h2>
        <p className="my-2 text-sm">
          确认本批小说后，选择下一批范围，再修改方向、模板配比并生成新提案。每批结束都停下审阅，不自动写完整部。
        </p>
        {[10, 20].map(count => (
          <button
            key={count}
            className={`${button} mr-2`}
            disabled={disabled || !!draft.generationQueue}
            onClick={() => {
              try {
                const next = nextNovelBatch(draft, count);
                change(next);
                setActiveChapter(batchStart(next) - 1);
                setWorkspaceTab("prepare");
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            审阅通过，准备续写{count}集
          </button>
        ))}
      </section>
    </>
  );
  const scriptsContent = (
    <>
      <section className="novel-script-stage">
        <details className="novel-script-generation" open={!scriptRuns.length}>
          <summary>生成新的剧本版本</summary>
          <div className="my-4 flex flex-wrap gap-2">
            {draft.templates.map(t => (
              <button
                key={t.publicId}
                data-script-template={t.publicId}
                className={button}
                disabled={
                  disabled ||
                  !draft.novelApproved ||
                  draft.novelApproved !== currentNovel
                }
                onClick={() => void startBatch("script", t.publicId)}
              >
                单独生成 ·{" "}
                {cards.find(c => c.publicId === t.publicId)
                  ? templateChoiceLabel(
                      cards.find(c => c.publicId === t.publicId)!
                    )
                  : t.publicId}
              </button>
            ))}
            <button
              className={button}
              disabled={
                disabled ||
                draft.templates.length < 2 ||
                !draft.novelApproved ||
                draft.novelApproved !== currentNovel
              }
              onClick={() => void startBatch("script")}
            >
              按分工组合生成
            </button>
          </div>
        </details>
        <NovelScriptWorkspace
          runs={scriptRuns}
          scriptEdits={draft.scriptEdits}
          disabled={disabled}
          onAdopt={adoptScript}
          onChange={(requestId, edits) =>
            change({
              scriptEdits: {
                ...latest.current.scriptEdits,
                [requestId]: edits,
              },
            })
          }
        />
      </section>
    </>
  );
  const historyContent = (
    <>
      <details className="mt-6 rounded-xl border border-white/10 p-4">
        <summary>本轮版本与完整记录（{draft.runs.length}）</summary>
        {draft.runs.map((run, i) => (
          <details key={run.result.requestId} className="mt-3">
            <summary>
              {i + 1}.{" "}
              {
                {
                  advice: "顾问建议",
                  outline: "提案",
                  chapter: "小说",
                  script: "剧本",
                  revise: "审稿改稿",
                }[run.input.stage]
              }{" "}
              · {run.result.requestId}
            </summary>
            <button
              className={`${button} mt-2`}
              onClick={() =>
                downloadNovelText(
                  `改编记录-${run.result.requestId}.json`,
                  JSON.stringify(run, null, 2),
                  "application/json"
                )
              }
            >
              下载记录
            </button>
            <pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap text-sm">
              {run.result.text}
            </pre>
          </details>
        ))}
      </details>
    </>
  );
  const contextPanel = (
    <aside className="novel-context" aria-label="创作辅助">
      <div
        className="novel-context-tabs"
        role="group"
        aria-label="创作辅助内容"
      >
        <button
          aria-pressed={sideTab === "advisor"}
          onClick={() => setSideTab("advisor")}
        >
          <MessageSquare size={16} />
          创作顾问
        </button>
        <ManhuaOverseasLibraryButton context="novel" enabled={!disabled} onPrepareQuestion={question => {
          try {
            const next = appendOverseasAdvisorDraft(latest.current.advisorDraft || "", question);
            change({ advisorDraft: next }); setSideTab("advisor"); setError("");
          } catch (cause) { setError(cause instanceof Error ? cause.message : "未能准备问题，原稿已保留。"); }
        }} />
        <button
          aria-pressed={sideTab === "methods"}
          onClick={() => setSideTab("methods")}
        >
          <Layers3 size={16} />
          模板方法
        </button>
      </div>
      <div className="novel-context-body">
        {sideTab === "advisor" ? (
          <>
            {advisorContent}
            {!advice && (
              <div className="novel-empty">
                <MessageSquare size={24} />
                <h3>{draft.topic.trim() && draft.direction.trim() ? "创作方向已填写" : "先和顾问确定故事方向"}</h3>
                <p>
                  {draft.topic.trim() && draft.direction.trim() ? "当前尚无文字顾问建议。可查看已有方向后请顾问分析，小说与剧本保留。" : "填写作品名称与创作方向，顾问会讨论人物、冲突和呈现方法，并推荐库内模板。"}
                </p>
                <button
                  className={button}
                  onClick={() => setWorkspaceTab("prepare")}
                >
                  {draft.topic.trim() && draft.direction.trim() ? "查看创作方向" : "填写创作方向"}
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            {!draft.templates.length && (
              <div className="novel-empty">
                <p>还没有加入模板。先看具体亮点，再决定借用哪些方法。</p>
              </div>
            )}
            {draft.templates.map(t => {
              const card = cards.find(c => c.publicId === t.publicId);
              return (
                <section key={t.publicId} className="novel-context-method">
                  <h3>{card ? templateChoiceLabel(card) : t.publicId}</h3>
                  {card && <CraftDetails card={card} />}
                  <p className="novel-caption">
                    本次分工：{t.role || "尚未指定"}
                    {t.weight === undefined ? "" : ` · ${t.weight}%`}
                  </p>
                </section>
              );
            })}
            <button
              className={button}
              onClick={() => setWorkspaceTab("templates")}
            >
              调整模板与配比
            </button>
          </>
        )}
      </div>
    </aside>
  );
  return (
    <main className="novel-studio" data-novel-studio>
      <header className="novel-topbar">
        <Link href="/" className="novel-brand" onClick={guardNavigation}>
          MV Studio <span>Pro</span>
          <span className="novel-brand-divider" />
          小说改编
        </Link>
        <div className="novel-top-actions">
          <button
            className="novel-work-link"
            onClick={() => void openProjectLibrary()}
          >
            <FolderOpen size={16} />
            <span>我的小说 · 切换作品</span>
            <ChevronRight size={14} />
          </button>
          <button className={button} disabled={backupBusy || savePending} onClick={() => void saveProject()}>
            {backupBusy ? "正在保存…" : "保存作品"}
          </button>
          <span
            role="status"
            className={`novel-save ${saveError ? "novel-save-error" : ""}`}
          >
            <ShieldCheck size={15} />
            {saveError
              ? "保存待处理"
              : savePending
                ? "正在保存…"
                : raw.current
                  ? "本机稿已保存"
                  : "尚未编辑"}
          </span>
          <button
            className={button}
            aria-expanded={showTools}
            onClick={() => setShowTools(v => !v)}
          >
            <Archive size={16} />
            备份与设置
          </button>
        </div>
      </header>
      {backupMessage && <p className="novel-project-save-message" role="status">{backupMessage}</p>}
      <nav className="novel-stepper" aria-label="小说改编步骤">
        {steps.map(({ id, label, icon: Icon }, i) => (
          <button
            key={id}
            data-novel-step={id}
            aria-current={workspaceTab === id ? "step" : undefined}
            onClick={() => setWorkspaceTab(id)}
          >
            <Icon size={19} />
            <span>{label}</span>
            {id === "prepare" && outlineAlert.level !== "none" && (
              <span
                className="novel-step-alert"
                title="审稿改稿改动了情节，请核对大纲"
                aria-label="大纲待核对"
              >
                大纲待核对
              </span>
            )}
            <span className="novel-step-number">0{i + 1}</span>
          </button>
        ))}
      </nav>
      <div className="novel-studio-content">
        {showTools && (
          <section className="novel-tools" aria-label="备份与设置">
            <div className="novel-section-heading">
              <h2>备份与设置</h2>
              <button className={button} onClick={() => setShowTools(false)}>
                收起
              </button>
            </div>
            {backupTools}
            <details>
              <summary>
                <Settings2 size={16} />
                集数、批次与季设置
              </summary>
              {seriesSettings}
            </details>
            {historyContent}
            <Link
              href="/canvas"
              className="novel-text-link"
              onClick={guardNavigation}
            >
              返回漫剧工厂
            </Link>
          </section>
        )}
        <div className="novel-status-messages">{statusMessages}</div>
        {workspaceTab === "prepare" && (
          <div className="novel-preparation-layout">
            <section className="novel-surface novel-source">
              <div className="novel-section-heading">
                <div>
                  <p className="novel-eyebrow">从故事出发</p>
                  <h1>底本与创作方向</h1>
                  <p className="novel-caption">
                    上传后选择内容，和顾问讨论，再组合适合的模板。
                  </p>
                </div>
              </div>
              {sourceContent}
              <button
                className={`${button} novel-primary mt-5`}
                onClick={() => setWorkspaceTab("templates")}
              >
                选择模板与分工
                <ChevronRight size={16} />
              </button>
              <details
                className="novel-outline-details"
                open={showStory}
                onToggle={event => setShowStory(event.currentTarget.open)}
              >
                <summary>故事方案与可编辑大纲</summary>
                {storyContent}
              </details>
            </section>
            {contextPanel}
          </div>
        )}
        {workspaceTab === "templates" && (
          <>
            <div className="novel-section-heading">
              <div>
                <p className="novel-eyebrow">学习方法，不照搬剧情</p>
                <h1>模板方法与组合</h1>
                <p className="novel-caption">
                  看清场景、表演、灯光与节奏的具体亮点，再分配本次创作职责。
                </p>
              </div>
              <button
                className={button}
                onClick={() => {
                  setSideTab("advisor");
                  setWorkspaceTab("prepare");
                }}
              >
                与顾问讨论
                <MessageSquare size={16} />
              </button>
            </div>
            <a
              href="#novel-template-mix"
              className="novel-mobile-mix-link novel-button"
            >
              调整已选 {draft.templates.length} 份模板与配比 ↓
            </a>
            <div className="novel-template-layout">
              <section className="novel-template-library">
                {templateCatalog}
              </section>
              <aside className="novel-mix" id="novel-template-mix">
                <h2>
                  本次组合 <span>{draft.templates.length} 份</span>
                </h2>
                {!draft.templates.length && (
                  <p className="novel-caption mt-4">
                    点击左侧模板加入。已有选择会保留，模板数量不设固定上限。
                  </p>
                )}
                <div className="novel-mix-content">{templateMix}</div>
                <NovelImitationLibraryPicker
                  items={libraryItems}
                  failed={libraryQuery.isError}
                  picked={(draft.libraryTemplatePicks ?? []).filter(id => libraryItems.some(i => i.id === id))}
                  disabled={disabled}
                  canDelete={authUser?.role === "admin" || authUser?.role === "supervisor"}
                  onToggle={(id, checked) => {
                    const current = (latest.current.libraryTemplatePicks ?? []).filter(p => p !== id);
                    const next = checked ? [...current, id] : current;
                    if (next.length > NOVEL_IMITATION_LIBRARY_PICK_MAX) {
                      setError(NOVEL_IMITATION_UI.libraryPickLimit(NOVEL_IMITATION_LIBRARY_PICK_MAX));
                      return;
                    }
                    change({ libraryTemplatePicks: next });
                  }}
                  onDelete={id => {
                    if (!window.confirm(NOVEL_IMITATION_UI.libraryDeleteConfirm)) return;
                    void libraryDelete
                      .mutateAsync({ id })
                      .then(() => {
                        const picks = latest.current.libraryTemplatePicks ?? [];
                        if (picks.includes(id)) change({ libraryTemplatePicks: picks.filter(p => p !== id) });
                        return libraryQuery.refetch();
                      })
                      .catch(() => setError(NOVEL_IMITATION_UI.libraryDeleteFailed));
                  }}
                />
                <div className="novel-mix-actions">
                  <button
                    className={`${button} novel-primary`}
                    onClick={() => {
                      const ready =
                        draft.novelApproved === currentNovel && !!currentNovel;
                      setWorkspaceTab(ready ? "scripts" : "prepare");
                      if (!ready) {
                        setShowStory(true);
                        requestAnimationFrame(() =>
                          document
                            .querySelector(".novel-outline-details")
                            ?.scrollIntoView({
                              block: "start",
                              behavior: "smooth",
                            })
                        );
                      }
                    }}
                  >
                    {draft.novelApproved === currentNovel && !!currentNovel
                      ? "进入剧本生成"
                      : "继续提案与大纲"}
                    <ChevronRight size={16} />
                  </button>
                  <p className="novel-caption">
                    配比只影响下一次生成，已有稿件保留。
                  </p>
                </div>
              </aside>
            </div>
          </>
        )}
        {workspaceTab === "novel" && (
          <>
            <div className="novel-writing-layout">
              <aside className="novel-episodes" aria-label="分集导航">
                <div className="novel-section-heading">
                  <h2>第{draft.season || 1}季</h2>
                  <button
                    className="novel-text-link"
                    onClick={() => setShowTools(true)}
                  >
                    集数设置
                  </button>
                </div>
                <p className="novel-caption">
                  本批 {batchStart(draft)}–{batchEnd(draft)} 集
                </p>
                <div className="novel-episode-list">
                  {Array.from({ length: chapterCount }, (_, i) => (
                    <button
                      key={i}
                      aria-label={`编辑第${i + 1}集`}
                      aria-current={selectedChapter === i ? "true" : undefined}
                      onClick={() => setActiveChapter(i)}
                    >
                      <span className="novel-episode-number">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span>
                        <strong>第{i + 1}集</strong>
                        <span className="novel-episode-title">
                          {draft.chapters[i]
                            ?.split("\n")
                            .find(l => l.trim())
                            ?.slice(0, 36) || "等待写作"}
                        </span>
                        <small>
                          {draft.chapterWarnings?.[String(i)]
                            ? "衔接待核对"
                            : draft.chapters[i]?.trim()
                              ? `${draft.chapters[i].length} 字`
                              : "未生成"}
                        </small>
                      </span>
                    </button>
                  ))}
                </div>
              </aside>
              <section className="novel-writing-main" aria-label="小说编辑区">
                <div className="novel-writing-heading">
                  <div>
                    <p className="novel-eyebrow">随时可改 · 每集独立保存</p>
                    <h1>第{selectedChapter + 1}集 · 小说稿</h1>
                  </div>
                  <span className="novel-caption">
                    {draft.chapters[selectedChapter]?.length || 0} 字
                  </span>
                </div>
                <div className="novel-generation-controls">{novelControls}</div>
                <details className="novel-generation-controls">
                  <summary>本批审阅通过后继续写作</summary>
                  {continueContent}
                </details>
                {novelChapter}
                <div className="novel-writing-footer">{novelConfirm}</div>
              </section>
              {contextPanel}
            </div>
          </>
        )}
        {workspaceTab === "scripts" && (
          <>
            <div className="novel-section-heading">
              <div>
                <p className="novel-eyebrow">审阅、编辑，再采用</p>
                <h1>剧本比较与确认</h1>
                <p className="novel-caption">
                  接入「{draft.topic || "当前作品"}」第{draft.season || 1}
                  季，保留已有集数与素材。
                </p>
              </div>
              <button
                className={button}
                onClick={() => setWorkspaceTab("novel")}
              >
                返回修改小说
              </button>
            </div>
            {(!draft.novelApproved || draft.novelApproved !== currentNovel) && (
              <p className="novel-notice">
                本批小说还未确认，或确认后有修改。请先在小说编辑中审阅确认，再生成剧本。已有剧本仍可查看与编辑。
              </p>
            )}
            {scriptsContent}
          </>
        )}
      </div>
    </main>
  );
}
