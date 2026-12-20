import { knowledgeNewTierFamily, knowledgeTierExecutionFamily } from "@shared/knowledgePublicationParallel";
import {KNOWLEDGE_INTERIOR_PRICE_COPY} from "@shared/knowledgePublicationPricing";
import {knowledgeConversationAnswerSchema} from "@shared/knowledgeConversation";
import type {KnowledgeSupplementSelection} from "@shared/knowledgeSupplement";
import { completedKnowledgeBatches, knowledgeCoalescedUpdater, runKnowledgeParallelBatches } from "@shared/knowledgePublicationParallel";
import { knowledgeParallelAfterBatch } from "@/lib/knowledgePublicationParallelState";
import type { KnowledgePublicationPagination } from "@shared/knowledgePublication";
import { pollJobUntilTerminal } from "@/lib/jobs";
import {knowledgePresentationSourceManuscript,knowledgePresentationRequestMatches,knowledgePresentationRangeSchema,knowledgePresentationPlanSchema,knowledgePresentationCapacityIssues,assertKnowledgePresentationCapacity,validateKnowledgePresentationRevision,type KnowledgePresentationPlan} from "@shared/knowledgePresentation";
import { knowledgePublicationTemplates, resolveKnowledgePublicationTemplate } from "@shared/knowledgePublicationTemplates";
import { useEffect, useRef, useState } from "react";
import type { EditableLayout } from "@shared/editableLayout";
import {
  type KnowledgeReview,
  knowledgeReviewBatches,
  knowledgeBatchRequestId,
  knowledgeBatchResultSchema,
  knowledgeConsistencyBatchResultSchema,
  knowledgeReviewSchema,
  knowledgeManuscript,
  parseKnowledgeManuscript,
  KNOWLEDGE_PUBLICATION_QUESTION,
  knowledgeReviewNotStarted,
} from "@shared/knowledgePublication";
import { KNOWLEDGE_READING_BUDGET_VERSION } from "@shared/knowledgeEditionBudget";
import {
  knowledgePublicationHead,
  knowledgePublicationChapter,
} from "@shared/knowledgePublicationHtml";
import { trpc } from "@/lib/trpc";
import { runAfterKnowledgeLayoutDecision } from "@/lib/knowledgeLayoutAskGate";
import { KnowledgePublicationStageDetail } from "./KnowledgePublicationStageDetail";
import { KNOWLEDGE_EXPORT_IMAGE_QUALITY_LABELS, KNOWLEDGE_EXPORT_IMAGE_QUALITY_OPTIONS, estimateKnowledgeExportSize, knowledgeExportJpegQuality, type KnowledgeExportImageQualityOption } from "@shared/knowledgeExportCapacity";
import { KNOWLEDGE_PREVIEW_UNAVAILABLE, KNOWLEDGE_PUBLICATION_STAGES, knowledgeStageLabel, loadKnowledgePreviewWithRetry, type KnowledgePublicationStage } from "@/lib/knowledgePublicationStage";
import { withKnowledgeAdvisorRecovery } from "@/lib/knowledgeAdvisorRecovery";
import { streamManhuaAdvisor } from "@/lib/manhuaAdvisorStream";
import { flyDownloadUrl } from "@/lib/gcsTransfer";
import KnowledgeLayoutAuditNotice from "./KnowledgeLayoutAuditNotice";
import { knowledgePublicationPublicError } from "@shared/knowledgePublicationPublic";

type Saved = { generation: string };
const button =
  "rounded-lg border border-[#b9c4ad] px-4 py-2 text-sm disabled:opacity-40";
export default function KnowledgePublicationPanel({
  doc,
  commit,
  onChange,
  onBusy,
  autoStart = false,
  autoStartToken = 0,
  preauthorizedCredits,
  autoPreparePresentation = false,
  preauthorizedPresentationCredits,
  waitForImages,
  waitForLayoutDecision,
  onStage,
  waitForReading,
  onPagination,
  onSupplement,
  compact = false,
  distillModel,
}: {
  doc: EditableLayout;
  /** 前台档位 ID（glm-5.4 / gemini-4-hydrogen / claude-opus-5-5，由 PlatformPage 传入）；新稿据此写 parallel.family（glm54 / hydrogen / opus55），缺省标准 glm54。 */
  distillModel?: string;
  compact?: boolean;
  commit: (doc: EditableLayout) => Promise<Saved>;
  onChange: (doc: EditableLayout) => void;
  onBusy: (value: boolean) => void;
  autoStart?: boolean;
  autoStartToken?: number;
  preauthorizedCredits?: number;
  autoPreparePresentation?: boolean;
  preauthorizedPresentationCredits?: number;
  waitForImages?: (ids: string[]) => Promise<void>;
  /** 图片出完后再问（2026-11-21）：有值时自动开始前先等用户选择，只有「排版成册」才启动原流程。 */
  waitForLayoutDecision?: () => Promise<import("@/lib/knowledgeLayoutAskGate").KnowledgeLayoutChoice>;
  /** 排版四步的当前阶段与失败说明（2026-11-21：排版进度进入手册总体进度条）。 */
  onStage?: (stage: KnowledgePublicationStage | null, error: string) => void;
  waitForReading?: () => Promise<void>;
  onSupplement?: (selection:KnowledgeSupplementSelection,markdown:string)=>Promise<void>;
  onPagination?: (doc: EditableLayout, pagination: KnowledgePublicationPagination | null) => void;
}) {
  const utils = trpc.useUtils();
  const streamKnowledgeAdvisor: typeof streamManhuaAdvisor = (input, onText, onModel) => {
    const documentId = input.knowledgePublicationContext?.documentId;
    return withKnowledgeAdvisorRecovery(input.requestId, () => streamManhuaAdvisor(input, onText, onModel),
      () => utils.client.auth.me.query(), () => alive.current && latest.current.id === documentId);
  };
  const exportStarter = trpc.editableLayout.startExportPublication.useMutation();
  const exportMarker = (documentId: string) => `mvstudiopro.knowledgeExport.${documentId}`;
  /**
   * 导出不阻塞（1111）：发起即拿任务标识，后台执行，前台轮询；刷新后按本页会话标记自动续看。
   * 同一稿件版本重复发起复用同一任务；服务重启后任务丢失（missing）时用同一版本重新发起，已完成分片复用；结算仍幂等。
   */
  const runExport = async (documentId: string, expectedGeneration: string) => {
    try { sessionStorage.setItem(exportMarker(documentId), expectedGeneration); } catch { /* 仅影响刷新续看 */ }
    let state: { status: string; taskId: string; result?: unknown; error?: string; retryable?: boolean; progress?: { done: number; total: number; label: string } } = await exportStarter.mutateAsync({ documentId, expectedGeneration });
    let reissued = 0, misses = 0;
    const deadline = Date.now() + 90 * 60_000;
    try {
      while (state.status === "running" || state.status === "missing") {
        if (!alive.current) throw Error("页面已离开，PDF 仍在后台生成；返回后重新打开即可续看");
        if (Date.now() > deadline) throw Error("PDF 生成时间过长，已完成部分已保存；请稍后重新点击生成，会复用已完成部分");
        if (state.status === "missing") {
          if (++reissued > 3) throw Error("PDF 生成任务暂时无法续看，已完成部分已保存；请重新点击生成");
          state = await exportStarter.mutateAsync({ documentId, expectedGeneration });
          continue;
        }
        await new Promise(resolve => setTimeout(resolve, 3000));
        try { state = await utils.client.editableLayout.exportPublicationStatus.query({ taskId: state.taskId }); misses = 0; }
        catch (error) { if (++misses > 5) throw error; }
        // 1121：服务端带回分项进度时按实际段数走「版面审查与 PDF x/y 段」并说明当前在做什么；旧服务端不返回 progress，行为不变。
        const progress = state.status === "running" ? state.progress : undefined;
        if (progress && alive.current && latest.current.id === documentId) {
          setStage(progress.total > 0 ? { step: 3, done: progress.done, total: progress.total } : { step: 3 });
          if (progress.label) setMessage(`正在生成 PDF：${progress.label}…`);
        }
      }
      if (state.status === "failed") throw Object.assign(Error(state.error || "PDF 暂未生成完成，请重新点击生成"), { retryable: state.retryable });
      return (state as { result: Awaited<ReturnType<typeof utils.client.editableLayout.exportPublication.mutate>> }).result;
    } finally {
      if (state.status !== "running" && state.status !== "missing") try { sessionStorage.removeItem(exportMarker(documentId)); } catch { /* 忽略 */ }
    }
  };
  const pptxExporter = trpc.editableLayout.exportPublicationPptx.useMutation();
  const [layoutView,setLayoutView]=useState<{doc:EditableLayout;review:KnowledgeReview;images:Record<string,string>}|null>(null);
  const [layoutPreviewError,setLayoutPreviewError]=useState("");
  const [layoutPreviewNote,setLayoutPreviewNote]=useState("");
  const [previewReload,setPreviewReload]=useState(0);
  const [exporting,setExporting]=useState(false);
  const [stage,setStage]=useState<KnowledgePublicationStage|null>(null);
  const previewCache=useRef<{key:string;view:NonNullable<typeof layoutView>}|null>(null);
  const [minSlides,setMinSlides]=useState(doc.publication?.presentationRequest?.minSlides ?? 15);
  const [maxSlides,setMaxSlides]=useState(doc.publication?.presentationRequest?.maxSlides ?? 20);
  const [presentationBusy,setPresentationBusy]=useState(false);
  const presentationActive=useRef(false), presentationStarted=useRef("");
  const saveQueue=useRef<Promise<unknown>>(Promise.resolve());
  const [planDraft,setPlanDraft]=useState<KnowledgePresentationPlan|null>(null);
  const [revisionError,setRevisionError]=useState("");
  const [pptxFile,setPptxFile]=useState<{pptxUrl:string;slides:number}|null>(null);
  const latest = useRef(doc);
  const observedDocument = useRef(doc);
  const pendingSaves = useRef(0);
  // 本地进度状态刷新不能把正在保存的新请求退回上一次父组件快照。
  if(observedDocument.current!==doc){
    observedDocument.current=doc;
    if(pendingSaves.current===0||doc.id!==latest.current.id)latest.current=doc;
  }
  const active = useRef(false),
    started = useRef("");
  const alive = useRef(true);
  const authorizationConsumed = useRef(false);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const reportStage = useRef(onStage); reportStage.current = onStage;
  useEffect(() => { reportStage.current?.(stage, error); }, [stage, error]);
  // 进度记录（1113 站长令：排版内容框与进度分开，最新在上）：只记录前台已显示过的进度句，纯展示，不影响任务。
  const [progressLog, setProgressLog] = useState<{ at: string; text: string }[]>([]);
  useEffect(() => {
    if (!message) return;
    const at = new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    setProgressLog(log => log[0]?.text === message ? log : [{ at, text: message }, ...log]);
  }, [message]);
  useEffect(() => { setProgressLog([]); }, [doc.id]);
  const [terminal, setTerminal] = useState(false),
    [manual, setManual] = useState(false),
    [onlyIssues, setOnlyIssues] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [files, setFiles] = useState<{
    htmlUrl: string;
    pdfUrl?: string;
    pdfError?: string;
    imagePages?: number;
    totalPages?: number;
    billing?: {readingPages:number;unitCredits:number;chargedCredits:number;alreadyCharged:boolean};
    layoutAudit?: unknown;
  } | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    setFiles(null);
    setPptxFile(null);
    setPageIndex(0);
    setPlanDraft(null);setRevisionError("");setStage(null);
    setMinSlides(doc.publication?.presentationRequest?.minSlides ?? 15);
    setMaxSlides(doc.publication?.presentationRequest?.maxSlides ?? 20);
    setError("");
    setTerminal(false);
  }, [doc.id]);
  // 刷新续看：本页会话里有未结束的导出标记时，按原稿件版本重新发起（服务端复用进行中/已完成任务，不重复扣费）。
  useEffect(()=>{
    let generation:string|null=null;
    try{generation=sessionStorage.getItem(exportMarker(doc.id));}catch{generation=null;}
    if(!generation||active.current)return;
    let cancelled=false;
    locked(true);setStage({step:3});setExporting(true);setMessage("正在继续生成 PDF（刷新前已发起）…");
    void runExport(doc.id,generation).then(result=>{
      if(cancelled||!alive.current||latest.current.id!==doc.id)return;
      setFiles(result);
      if(result.pdfUrl&&result.totalPages&&result.imagePages!==undefined){
        setStage({step:KNOWLEDGE_PUBLICATION_STAGES.length});
        onPagination?.(latest.current,{imagePages:result.imagePages,totalPages:result.totalPages});
        setMessage(`排版完成：图片 ${result.imagePages} 页｜手册共 ${result.totalPages} 页。可直接下载。`);
      }else setMessage(result.pdfError||"排版稿已保存，可继续生成 PDF。");
    },()=>{
      try{sessionStorage.removeItem(exportMarker(doc.id));}catch{/* 忽略 */}
      if(!cancelled&&alive.current)setMessage("刷新前的 PDF 生成未能续看，已完成部分已保存；请重新点击生成。");
    }).finally(()=>{if(alive.current){setExporting(false);locked(false);}});
    return ()=>{cancelled=true;};
  },[doc.id]);
  const paginationVersion = (value: EditableLayout) => JSON.stringify([
    value.id, value.title, value.aspect, value.theme, value.fontSize, value.pages,
    value.publication?.manuscript, value.publication?.infographicTemplateId, value.publication?.designMode, value.publication?.review,
    value.publication?.layoutConversationId, value.publication?.supplementDocumentId,
  ]);
  const currentPaginationVersion = paginationVersion(doc);
  // 整册预览：同一稿件版本只读一次并复用；导出进行中不并发读取（导出结束后自动补读）；
  // 读取失败退避自动重试，最终失败只提示预览暂时读不出，不当作整理/导出失败（1110 导出期间曾误报任务失败）。
  useEffect(()=>{
    let current=true;
    setLayoutPreviewError("");setLayoutPreviewNote("");
    if(!doc.publication?.layoutConversationId){setLayoutView(null);return;}
    const key=currentPaginationVersion;
    if(previewCache.current?.key===key){setLayoutView(previewCache.current.view);return;}
    setLayoutView(null);
    if(exporting){setLayoutPreviewNote("正在生成 PDF，完成后读取整册预览…");return;}
    void loadKnowledgePreviewWithRetry(()=>utils.editableLayout.bookLayoutPreview.fetch({documentId:doc.id}),{
      alive:()=>current,
      onRetry:(attempt,error)=>{
        console.warn("[knowledgePublication] 整册预览读取失败，自动重试：",String((error as Error)?.message??error).replace(/(?:https?|gs):\/\/\S+/g,"[地址]").slice(0,300));
        if(current)setLayoutPreviewNote(`整册预览读取较慢，正在自动重试（第 ${attempt} 次）…`);
      },
    }).then(result=>{
      if(!current)return;
      setLayoutPreviewNote("");
      if(result.ok){previewCache.current={key,view:result.value};setLayoutView(result.value);}
      else setLayoutPreviewError(KNOWLEDGE_PREVIEW_UNAVAILABLE);
    });
    return ()=>{current=false;};
  },[currentPaginationVersion,exporting,previewReload]);
  useEffect(() => {
    setFiles(null);
    onPagination?.(doc, null);
  }, [currentPaginationVersion]);
  const locked = (value: boolean) => {
    active.current = value;
    setBusy(value);
    onBusy(value||presentationActive.current);
  };
  const save = async (next: EditableLayout) => {
    latest.current = next;
    pendingSaves.current+=1;
    const saving=saveQueue.current.catch(()=>undefined).then(()=>{
      if(latest.current.id!==next.id)throw Error("已切换稿件，未覆盖当前稿；请返回原任务恢复结果");
      return commit(next);
    }).finally(()=>{pendingSaves.current-=1;});
    saveQueue.current=saving;
    return saving;
  };
  const arrangeBook = async () => {
    const initial=latest.current,pub=initial.publication!,intent=pub.automaticLayout;
    if(!intent||!pub.review||pub.synchronizedStarted!==true)return;
    const documentId=initial.id;
    const current=()=>{
      const value=latest.current;
      if(!alive.current||value.id!==documentId||value.publication?.automaticLayout?.requestId!==intent.requestId||value.publication.manuscript!==pub.manuscript)throw Error("稿件已变化，排版结果保留在原请求，请恢复原稿");
      return value;
    };
    if(pub.layoutConversationId)return;
    setStage({step:2});
    const history=pub.conversation||[];
    let turn=history.find(t=>t.request.id===intent.requestId);
    // 统稿一落盘立即衔接：顾问报价与排版输入并行读取，不再串行等待（1110 实测两者串行 + 两次保存 = 44 秒空档）。
    const quoteFetch=turn?.response?undefined:utils.editableLayout.publicationQuote.fetch({documentId,purpose:"conversation"});
    quoteFetch?.catch(()=>undefined);
    if(!turn){
      if(history.some(t=>!t.response))throw Error("原交流尚未结束，请先恢复该请求；整册排版尚未重复提交");
      setMessage("统稿已保存，正在准备整册排版…");
      const input=await utils.editableLayout.bookLayoutInput.fetch({documentId});
      turn={request:{id:intent.requestId,question:"请根据完整正文和现有全部图卡重新安排整册顺序与设计，将图片放到相关内容附近，保留每段文字和每张图片，做好精美排版。",imagePageIds:[],manuscript:pub.manuscript,action:"layout",layoutSourceDigest:input.sourceDigest}};
      const fresh=current();
      await save({...fresh,publication:{...fresh.publication!,conversation:[...history,turn]},updatedAt:new Date().toISOString()});
    }
    if(turn.request.manuscript!==pub.manuscript)throw Error("排版请求对应另一版正文，未重复调用");
    // 恢复本地待保存请求时先补齐云端版本，再查询原请求；绝不更换ID。
    if(history.some(t=>t.request.id===intent.requestId))await save(current());
    let answer=turn.response;
    if(!answer){
      const quote=await quoteFetch!;
      if(quote.maxCredits!==0)throw Error("当前服务尚未应用顾问不另收费规则，请刷新后恢复原任务");
      current();setMessage("正在将全部图片安排到对应正文，统一整册顺序、配色和版式…");
      // 整册排版在服务端分组并行（每组 ≤4 章）；等待期间每 4 秒只读清点已完成组数，进度只增不减，读不到不影响排版本身。
      let layoutPolling=true;
      void (async()=>{
        let best=0;
        while(layoutPolling&&alive.current){
          try{
            const progress=await utils.client.editableLayout.bookLayoutProgress.query({documentId,requestId:intent.requestId});
            if(layoutPolling&&alive.current&&latest.current.id===documentId&&progress.total>0){best=Math.max(best,progress.done);setStage({step:2,done:best,total:progress.total});}
          }catch{/* 进度读取失败不打断排版 */}
          await new Promise(resolve=>window.setTimeout(resolve,4000));
        }
      })();
      let response:Awaited<ReturnType<typeof streamKnowledgeAdvisor>>;
      try{
        response=await streamKnowledgeAdvisor({question:turn.request.question,rawQuestion:turn.request.question,requestId:intent.requestId,knowledgePublicationContext:{documentId,batchIndex:current().publication!.conversation!.findIndex(t=>t.request.id===intent.requestId),attempt:0,purpose:"conversation"},confirmPaid:quote.maxCredits>0,confirmedCredits:quote.paidUnit},()=>undefined);
      }finally{layoutPolling=false;}
      answer=knowledgeConversationAnswerSchema.parse(JSON.parse(response.answer));
    }
    if(answer.requestId!==intent.requestId||!answer.layoutPlan||answer.layoutPlan.sourceDigest!==turn.request.layoutSourceDigest)throw Error("整册排版方案与本次完整稿件不符，未采用");
    const fresh=current();
    const next={...fresh,publication:{...fresh.publication!,confirmedManuscript:pub.manuscript,layoutConversationId:intent.requestId,conversation:fresh.publication!.conversation!.map(t=>t.request.id===intent.requestId?{...t,response:answer}:t)},updatedAt:new Date().toISOString()};
    let saved:Saved;
    try{saved=await save(next);}catch(error){latest.current=fresh;onChange(fresh);throw error;}
    await exportLayout(next,saved);
  };
  const run = async (retryFailed = false) => {
    if (active.current) return;
    locked(true);
    setError("");
    setTerminal(false);
    setFiles(null);
    setPptxFile(null);
    try {
      const beforeRetry = latest.current;
      let next = latest.current,
        pub = next.publication!;
      const initialAuthorization = !retryFailed && !authorizationConsumed.current && preauthorizedCredits!==undefined ? Math.max(0,preauthorizedCredits-(pub.automaticLayout?.maxCredits||0)) : undefined;
      authorizationConsumed.current = true;
      if (pub.synchronizedStarted === false && initialAuthorization === undefined) throw new Error("这份同步草稿尚未确认生成，请返回配图入口核对后开始；没有发起图片或文字收费任务");
      if (pub.synchronizedStarted === false) { pub = { ...pub, synchronizedStarted: true }; next = { ...next, publication: pub }; }
      const batches = knowledgeReviewBatches(pub.source);
      let total = batches.length + 1;
      if (retryFailed) {
        pub = {
          ...pub,
          attempts: {
            ...pub.attempts,
            [pub.completedBatches]:
              (pub.attempts[String(pub.completedBatches)] || 0) + 1,
          },
        };
        next = { ...next, publication: pub };
      }
      if (!pub.parallel) {
        // 新开并发审校的稿：按档位写模型序（12-09：标准 glm54 / 优良 hydrogen；12-20 卓越 opus55；缺省 glm54）；旧稿不补写，保持旧请求身份。
        // 尚无任何审校结果的稿在此首次开始审校时写入新篇幅预算（总页数 ≤80、文字续页约 30 页，站长 2026-11-20）；
        // 部署前已建好 source、尚未开始审校的稿也在这里拿到新预算。已开始审校的稿不写，沿用旧预算。
        const budgetVersion = knowledgeReviewNotStarted(pub) && pub.source.readingContract ? { readingBudgetVersion: KNOWLEDGE_READING_BUDGET_VERSION } : {};
        pub = { ...pub, ...budgetVersion, parallel: { channels: {}, completed: Array.from(completedKnowledgeBatches(pub, batches.length)), family: knowledgeTierExecutionFamily(distillModel) } };
        next = { ...next, publication: pub };
      }
      try { await save(next); }
      catch (error) {
        if (retryFailed) { latest.current = beforeRetry; onChange(beforeRetry); }
        throw error;
      }
      let quote = await utils.editableLayout.publicationQuote.fetch({
        documentId: next.id,
      });
      // 顾问已包含在最终内文页费中；旧报价不能触发额外扣费。
      if(quote.maxCredits!==0)throw Error("当前服务尚未应用顾问不另收费规则，请刷新后恢复原任务");
      let charged = 0, authorizedCredits = Math.max(quote.maxCredits, initialAuthorization ?? 0);
      total = quote.batches;
      const documentId = next.id;
      const stillHere = () => alive.current && latest.current.id === documentId;
      // 通道固定与回执落盘合并保存：同时到达的改动一次整库保存（原先每批一次、串行约 10 秒，34 批发车即 6 分钟）。
      const update = knowledgeCoalescedUpdater({
        guard: () => { if (!stillHere()) throw new Error("已切换稿件，结果保留在原任务，请返回原稿恢复"); },
        save: async () => {
          // 并发课件规划可先完成，审校保存不可用旧快照覆盖其回执。
          const presentation = latest.current.publication;
          pub = { ...pub, presentationRequest: presentation?.presentationRequest, presentationPlan: presentation?.presentationPlan, presentationRevision: presentation?.presentationRevision };
          next = { ...next, publication: pub };
          await save({ ...next, updatedAt: new Date().toISOString() });
        },
      });
      const prepare = async (i: number) => {
        if (i < batches.length) {
          const imageJobs = batches[i].map(n => pub.source.pages[n].imageJobId).filter((id): id is string => Boolean(id)).map(id => pub.imageReplacements?.[id] || id);
          if (imageJobs.length) {
            if (waitForImages && initialAuthorization !== undefined) await waitForImages(imageJobs);
            else await Promise.all(imageJobs.map(async jobId => {
              const job = await pollJobUntilTerminal(jobId, { intervalMs: 3000, maxWaitMs: 28 * 60_000 });
              if (job.status !== "succeeded") throw new Error("原配图任务未成功，文字已保存；请先恢复配图，不会自动重新购买");
            }));
          } else if (waitForReading) await waitForReading();
        }
      };
      const execute = async (i: number) => {
        setMessage(
          i >= batches.length
            ? "正在汇总全册整理结果，生成统稿…"
            : `正在整理第 ${batches[i].map(n=>n+1).join("、")} 章 · 已完成内容已保存`
        );
        const attempt = pub.attempts[String(i)] || 0;
        const response = await streamKnowledgeAdvisor(
          {
            question: KNOWLEDGE_PUBLICATION_QUESTION,
            rawQuestion: KNOWLEDGE_PUBLICATION_QUESTION,
            requestId: knowledgeBatchRequestId(pub.requestId, i, attempt),
            knowledgePublicationContext: {
              documentId: next.id,
              batchIndex: i,
              attempt,
            },
            confirmPaid: quote.maxCredits > 0,
            confirmedCredits: quote.paidUnit,
          },
          () => undefined
        );
        return response;
      };
      const consume = async (i: number, response: Awaited<ReturnType<typeof streamManhuaAdvisor>>) => {
        if (!response.replayed) charged += response.creditsCharged;
        if (charged > authorizedCredits)
          throw new Error("费用回执超出本次确认范围，后续整理已暂停");
        return update(() => {
        const answer = JSON.parse(response.answer);
        if (i >= batches.length && answer.kind === "knowledge_consistency_batch_v1") {
          const result = knowledgeConsistencyBatchResultSchema.parse(answer);
          if (result.batchIndex !== i || result.batchCount !== total) throw new Error("整理进度与保存内容不一致，已暂停");
          pub = { ...pub, completedBatches: i + 1 };
          next = { ...next, publication: pub };
        } else if (i >= batches.length) {
          const review = knowledgeReviewSchema.parse(answer);
          if (
            review.pages.length !== pub.source.pages.length ||
            review.pages.some((p, n) => p.id !== pub.source.pages[n].id)
          )
            throw new Error("整套审校页号未闭合，未采用部分结果");
          pub = {
            ...pub,
            review,
            completedBatches: total,
            manuscript: knowledgeManuscript(review),
            confirmedManuscript: undefined,
          };
          next = {
            ...next,
            title: review.title,
            pages: next.pages.map((p, n) => ({
              ...p,
              headline: review.pages[n].headline,
              body: review.pages[n].body,
            })),
            publication: pub,
          };
        } else {
          const result = knowledgeBatchResultSchema.parse(
            JSON.parse(response.answer)
          );
          if (
            result.batchIndex !== i ||
            result.batchCount !== batches.length ||
            result.reviewedPages.join(",") !==
              batches[i].map(n => pub.source.pages[n].id).join(",")
          )
            throw new Error("整理结果与原章节不一致，已暂停");
          if(result.pages && result.pages.map(page=>page.id).join(",")!==result.reviewedPages.join(","))throw Error("章节正文与原稿编号不一致，未采用");
          // 完整版图文同页：压缩后仍超出图下容量的页只提示不阻断（会排成续页），由用户决定是否改图数或手动精简。
          if(result.budgetOverflow?.after.length)console.warn(`[knowledgePublication] 第${i+1}组有${result.budgetOverflow.after.length}页内文压缩后仍超出图下容量：${result.budgetOverflow.after.map(o=>`${o.headline} ${o.chars}/${o.maxChars}字`).join("；")}${result.budgetOverflow.error?`（压缩调用未完成：${result.budgetOverflow.error.slice(0,120)}）`:""}`);
          pub = {...pub,chapterReviewDigest:result.sourceDigest,chapterReviews:{...pub.chapterReviews,...Object.fromEntries((result.pages||[]).map(page=>[page.id,page]))}};
          // 只覆盖 completed，family 等并发字段原样保留（原写法丢 family，后续新批次退回 DeepSeek 优先）。
          const merged = knowledgeParallelAfterBatch(pub, i, batches.length);
          pub = merged.publication;
          setStage({ step: 0, done: merged.done, total: batches.length });
          const imageUrls = new Map((result.images || []).map(image => [image.id, image.url]));
          next = { ...next, pages: next.pages.map(page => imageUrls.has(page.id) ? { ...page, imageUrl: imageUrls.get(page.id)! } : page), publication: pub };
        }
        });
      };
      setStage({ step: 0, done: completedKnowledgeBatches(pub, batches.length).size, total: batches.length });
      const failures = await runKnowledgeParallelBatches({
        count: batches.length,
        completed: completedKnowledgeBatches(pub, batches.length),
        channels: pub.parallel!.channels,
        active: stillHere,
        assign: (i, channel) => update(() => {
          const assigned = pub.parallel!.channels[String(i)];
          if (assigned && assigned !== channel) throw new Error("原整理请求已固定，请继续原任务");
          pub = { ...pub, parallel: { ...pub.parallel!, channels: { ...pub.parallel!.channels, [i]: channel } } };
          next = { ...next, publication: pub };
        }),
        prepare,
        execute: i => execute(i),
        complete: consume,
      });
      if (failures.length) throw failures[0].error;
      if (!stillHere()) return;
      if (completedKnowledgeBatches(pub, batches.length).size !== batches.length) throw new Error("仍有未完成章节，已完成内容已保存");
      for (let i = Math.max(batches.length, pub.completedBatches); i < total; i++) {
        if (!stillHere()) return;
        if (i === batches.length && !quote.consistencyKnown) {
          const updated = await utils.editableLayout.publicationQuote.fetch({ documentId: next.id });
          const extra = Math.max(0, charged + updated.maxCredits - authorizedCredits);
          if (extra > 0) throw Error("当前服务尚未应用顾问不另收费规则，请刷新后恢复原任务");
          authorizedCredits += extra;
          quote = updated;
          total = updated.batches;
        }
        // 最后一步在服务端汇总成统稿；旧稿已开始的全册核对批次计入统稿进度（新稿生图前已核实，不再重复联网）。
        const checks = Math.max(1, total - batches.length), check = i - batches.length;
        setStage(i >= total - 1 ? { step: 1 } : { step: 1, done: check, total: checks });
        await consume(i, await execute(i));
      }
      if(latest.current.publication?.automaticLayout)await arrangeBook();
      else setMessage("已完成整套图文审校与说明整理。可直接确认生成；手动修改是可选项。");
    } catch (e) {
      setMessage("");
      // 诊断：前台只显示业务提示，真实原因写入浏览器控制台（去掉地址），便于定位根因而不是只看到兜底文案。
      console.warn("[knowledgePublication] 整理失败原因：", String((e as Error)?.message ?? e).replace(/(?:https?|gs):\/\/\S+/g, "[地址]").slice(0, 800));
      const safe = knowledgePublicationPublicError(e);
      setTerminal(safe.retryable || (e as { retryable?: boolean })?.retryable === true);
      setError(safe.message);
    } finally {
      locked(false);
    }
  };
  // 工作室工具条「保存云端」旁的「继续自动审校」：与面板内按钮同一动作；忙碌时忽略，只响应当前稿。
  const resumeFromToolbar = useRef(() => {});
  resumeFromToolbar.current = () => { if (!busy) void run(terminal); };
  useEffect(() => {
    const onResume = (event: Event) => { if ((event as CustomEvent<{ documentId?: string }>).detail?.documentId === doc.id) resumeFromToolbar.current(); };
    window.addEventListener("knowledge-publication-resume", onResume);
    return () => window.removeEventListener("knowledge-publication-resume", onResume);
  }, [doc.id]);
  useEffect(() => {
    const key = `${doc.id}:${autoStartToken}`;
    if (autoStart && started.current !== key && (!doc.publication?.review || (doc.publication.automaticLayout && !doc.publication.layoutConversationId))) {
      started.current = key;
      // 闸在自动开始之前：选择前不进忙碌态、不发任何整理请求；选「只要图片」直接结束，不报错。
      void runAfterKnowledgeLayoutDecision(waitForLayoutDecision, () => run(), () => alive.current && started.current === key);
    }
  }, [autoStart, autoStartToken, doc.id]);
  const planPptx = async (retryFailed = false, automatic = false, finalReview = false) => {
    if(presentationActive.current)return;
    presentationActive.current=true;setPresentationBusy(true);onBusy(true);setError("");setPptxFile(null);
    try {
      setPlanDraft(null);setRevisionError("");
      const range=knowledgePresentationRangeSchema.parse({minSlides,maxSlides});
      const current=latest.current,pub=current.publication!,documentId=current.id;
      const previous=pub.presentationRequest;
      const reuse=knowledgePresentationRequestMatches(previous,pub)&&previous!.minSlides===minSlides&&previous!.maxSlides===maxSlides&&!(finalReview&&pub.review&&pub.presentationPlan&&previous?.basis==='source');
      const early=!pub.review || (reuse && previous?.basis==='source');
      let retryId:string|undefined;
      let retryQuote:Awaited<ReturnType<typeof utils.editableLayout.publicationQuote.fetch>>|undefined;
      if(retryFailed){
        if(!reuse||pub.presentationPlan)throw Error("稿件或页数已变化，请恢复原请求后再操作");
        const checked=await utils.editableLayout.presentationRetry.fetch({documentId:current.id,failedRequestId:previous!.id});
        retryQuote=await utils.editableLayout.publicationQuote.fetch({documentId:current.id,purpose:"presentation"});
        if(!window.confirm(`原请求已确认失败，退款核对与上游状态检查已通过。重新规划最多 ${retryQuote.maxCredits} 积分，将创建一次新请求，是否确认重试？`))return;
        retryId=checked.requestId;
      }
      const request=retryId?{...previous!,id:retryId}:reuse?previous!:{id:crypto.randomUUID(),...range,...(early?{basis:'source' as const}:{}),manuscript:early?knowledgePresentationSourceManuscript(pub.source):pub.manuscript};
      const parsed=early?null:parseKnowledgeManuscript(pub.manuscript,pub.source.pages.map(p=>p.id));
      let next:EditableLayout={...current,...(parsed?{title:parsed.title,pages:current.pages.map((p,i)=>({...p,...parsed.pages[i]}))}:{}),publication:{...pub,...(early?{}:{confirmedManuscript:pub.manuscript}),presentationRequest:request,presentationPlan:reuse?pub.presentationPlan:undefined,presentationRevision:reuse?pub.presentationRevision:undefined},updatedAt:new Date().toISOString()};
      await save(next);
      if(reuse&&pub.presentationPlan){setMessage("已恢复当前提纲，无需重复调用顾问。");return;}
      const quote=retryQuote??await utils.editableLayout.publicationQuote.fetch({documentId:next.id,purpose:"presentation"});
      if(automatic && (preauthorizedPresentationCredits===undefined||quote.maxCredits>preauthorizedPresentationCredits))throw Error("提前课件规划尚未获得本次费用确认，请使用规划按钮核对费用后继续。");
      if(quote.maxCredits!==0)throw Error("当前服务尚未应用顾问不另收费规则，请刷新后恢复原任务");
      setMessage(`正在按 ${minSlides}–${maxSlides} 页提前规划重点与版式，实际配图仍须最终审校…`);
      const response=await streamKnowledgeAdvisor({question:"按指定页数范围规划可编辑课件，提炼有答案的重点，保持字体与版式层次。",rawQuestion:"按指定页数范围规划可编辑课件，提炼有答案的重点，保持字体与版式层次。",requestId:request.id,knowledgePublicationContext:{documentId:next.id,batchIndex:0,attempt:0,purpose:"presentation"},confirmPaid:quote.maxCredits>0,confirmedCredits:quote.paidUnit},()=>undefined);
      const plan=knowledgePresentationPlanSchema.parse(JSON.parse(response.answer));
      if(plan.requestId!==request.id||plan.minSlides!==minSlides||plan.maxSlides!==maxSlides)throw Error("提纲与指定页数范围不一致，未采用");
      const fresh=latest.current;
      if(fresh.id!==documentId||fresh.publication?.presentationRequest?.id!==request.id||!knowledgePresentationRequestMatches(request,fresh.publication))throw Error("已切换稿件或原稿变化，请返回原请求恢复提纲");
      next={...fresh,publication:{...fresh.publication!,presentationPlan:plan},updatedAt:new Date().toISOString()};
      await save(next);setMessage(`已提前规划 ${plan.slides.length} 页；全部图片和文字审校结束后，可核对提纲并导出。`);
    }catch(e){setError(knowledgePublicationPublicError(e).message);}finally{presentationActive.current=false;setPresentationBusy(false);onBusy(active.current);}
  };
  useEffect(()=>{
    const key=`${doc.id}:${autoStartToken}`;
    if(autoPreparePresentation&&doc.publication?.synchronizedStarted!==false&&doc.publication?.presentationRequest?.basis==='source'&&presentationStarted.current!==key){
      presentationStarted.current=key;
      void planPptx(false,true);
    }
  },[autoPreparePresentation,autoStartToken,doc.id,doc.publication?.synchronizedStarted,doc.publication?.presentationRequest?.id]);
  // 整册排版模型（站长 12-10）：只记在稿件上，下次排版请求（含恢复原请求的未完成组）按此模型发送；已完成组不重跑。
  // 12-20：卓越档稿（parallel.family=opus55）多一个「沿用稿件档位」选项＝清掉 layoutFamily，排版按稿件档位走；layoutFamily 本身仍只收 glm54 / hydrogen。
  // 前台零技术泄漏：选项与提示只写档位名，不写模型名。
  const chooseLayoutFamily = async (family: "glm54" | "hydrogen" | undefined) => {
    if(active.current)return;
    locked(true);
    try {
      const current=latest.current;
      const {layoutFamily:_previous,...rest}=current.publication!;
      await save({...current,publication:family?{...rest,layoutFamily:family}:rest,updatedAt:new Date().toISOString()});
      setError("");setMessage(`整册排版已改为${family==="hydrogen"?"优良档（暂不可用时自动改用标准档）":family==="glm54"?"标准档":"沿用稿件档位（卓越档）"}，已完成的排版组不重跑。`);
    }catch(e){setError(e instanceof Error?e.message:"排版模型保存失败，请重试。");}finally{locked(false);}
  };
  const savePlanRevision = async () => {
    if(active.current||!planDraft)return;
    locked(true);setRevisionError("");
    try {
      const current=latest.current,pub=current.publication!;
      if(!pub.presentationPlan||!knowledgePresentationRequestMatches(pub.presentationRequest,pub)||pub.presentationRequest!.minSlides!==minSlides||pub.presentationRequest!.maxSlides!==maxSlides)throw Error("稿件或页数范围已改变，请重新规划提纲。");
      const revision=validateKnowledgePresentationRevision(planDraft,pub.presentationPlan);
      await save({...current,publication:{...pub,presentationRevision:revision},updatedAt:new Date().toISOString()});
      setPlanDraft(null);setPptxFile(null);setError("");setMessage("提纲修订已保存，请确认后导出。原稿与原提纲均保留，未调用顾问。");
    }catch(e){setRevisionError(e instanceof Error?e.message:"修订保存失败，请重试。");}finally{locked(false);}
  };
  const editPlanField = (index:number,field:"title"|"point"|"column"|"cell",value:string,row=0,col=0) => {
    setPlanDraft(old=>{
      if(!old)return old;
      const next=structuredClone(old),slide=next.slides[index];
      if(field==="title")slide.title=value;
      else if(field==="point"&&slide.type!=="table")slide.points[row]=value;
      else if(field==="column"&&slide.type==="table")slide.columns[row]=value;
      else if(field==="cell"&&slide.type==="table")slide.rows[row][col]=value;
      return next;
    });setRevisionError("");
  };
  // 成品画质（站长 2026-11-21）：像素不变，只选 JPEG 画质档；选项一变立刻估算体积；重新生成只重做导出，不调用模型。
  const [exportQuality,setExportQuality]=useState<KnowledgeExportImageQualityOption>(doc.publication?.exportOptions?.imageQuality??0.95);
  useEffect(()=>{setExportQuality(doc.publication?.exportOptions?.imageQuality??0.95);},[doc.id,doc.publication?.exportOptions?.imageQuality]);
  // 去水印（站长 2026-11-21）：一般账号的手册带宣传水印、不能去掉；付费账号不打；站长/督导默认照打，可勾选去掉。规则由服务端判定。
  const watermarkPolicy=trpc.editableLayout.exportWatermarkPolicy.useQuery(undefined,{staleTime:10*60_000,retry:false});
  const [noWatermark,setNoWatermark]=useState(doc.publication?.exportOptions?.noWatermark===true);
  useEffect(()=>{setNoWatermark(doc.publication?.exportOptions?.noWatermark===true);},[doc.id,doc.publication?.exportOptions?.noWatermark]);
  const regenerateWithQuality = async () => {
    if (active.current) return;
    locked(true);
    setError("");
    try {
      const fresh = latest.current;
      const next = { ...fresh, publication: { ...fresh.publication!, exportOptions: { imageQuality: exportQuality, ...(noWatermark ? { noWatermark: true } : {}) } }, updatedAt: new Date().toISOString() };
      const saved = await save(next);
      onChange(next);
      await exportLayout(next, saved);
    } catch (e) {
      console.warn("[knowledgePublication] 重新生成失败原因：", String((e as Error)?.message ?? e).replace(/(?:https?|gs):\/\/\S+/g, "[地址]").slice(0, 800));
      setError(knowledgePublicationPublicError(e).message);
    } finally {
      locked(false);
    }
  };
  const publish = async (format: "pdf" | "pptx" = "pdf") => {
    if (active.current) return;
    locked(true);
    setError("");
    try {
      const current = latest.current,
        pub = current.publication!;
      if(format==="pptx"){
        if(planDraft)throw Error("请先保存提纲修订，再确认导出。");
        const plan=pub.presentationRevision??pub.presentationPlan;
        if(plan)assertKnowledgePresentationCapacity(plan);
      }
      if(pub.billing&&!pub.billing.confirmed&&!window.confirm(KNOWLEDGE_INTERIOR_PRICE_COPY+" 是否确认？"))return;
      const parsed = parseKnowledgeManuscript(
        pub.manuscript,
        pub.source.pages.map(p => p.id)
      );
      const next = {
        ...current,
        title: parsed.title,
        pages: current.pages.map((p, i) => ({ ...p, ...parsed.pages[i] })),
        publication: { ...pub, confirmedManuscript: pub.manuscript,...(pub.billing?{billing:{...pub.billing,confirmed:true}}:{}) },
        updatedAt: new Date().toISOString(),
      };
      const saved = await save(next);
      if(format==="pptx"){
        if(!pub.presentationPlan||!knowledgePresentationRequestMatches(pub.presentationRequest,pub)||pub.presentationRequest!.minSlides!==minSlides||pub.presentationRequest!.maxSlides!==maxSlides)throw Error("请先按当前页数范围规划并确认提纲");
        setMessage("确认稿已保存，正在生成可编辑课件…");
        const result=await pptxExporter.mutateAsync({documentId:next.id,expectedGeneration:saved.generation});
        setPptxFile(result);setMessage(`PPTX已生成，共${result.slides}页，可下载后编辑。`);
      }else{
        setMessage("确认稿已保存，正在自动排版并生成 PDF…");
        setStage({step:3});setExporting(true);
        let result:Awaited<ReturnType<typeof runExport>>;
        try{result=await runExport(next.id,saved.generation);}
        finally{setExporting(false);}
        if (paginationVersion(latest.current) !== paginationVersion(next)) return;
        setFiles(result);
        if(result.pdfUrl)setStage({step:KNOWLEDGE_PUBLICATION_STAGES.length});
        if (result.pdfUrl && result.totalPages && result.imagePages !== undefined) {
          onPagination?.(next, { imagePages: result.imagePages, totalPages: result.totalPages });
          setMessage(`排版完成：图片 ${result.imagePages} 页｜手册共 ${result.totalPages} 页。可直接下载。`);
        } else setMessage(result.pdfError || "PDF 已生成并保存，可直接下载。");
      }
    } catch (e) {
      console.warn("[knowledgePublication] 导出失败原因：", String((e as Error)?.message ?? e).replace(/(?:https?|gs):\/\/\S+/g, "[地址]").slice(0, 800));
      setError(knowledgePublicationPublicError(e).message);
    } finally {
      locked(false);
    }
  };
  const exportLayout=async(next:EditableLayout,saved:Saved)=>{
    setFiles(null);setError("");setStage({step:3});
    setMessage("顾问方案已保存，正在按指定章节顺序和设计生成 PDF…");
    let result:Awaited<ReturnType<typeof runExport>>;
    setExporting(true);
    try{result=await runExport(next.id,saved.generation);}
    finally{setExporting(false);}
    if(latest.current.id!==next.id)return;
    setFiles(result);
    if(result.pdfUrl)setStage({step:KNOWLEDGE_PUBLICATION_STAGES.length});
    if(result.pdfUrl&&result.totalPages&&result.imagePages!==undefined){
      onPagination?.(next,{imagePages:result.imagePages,totalPages:result.totalPages});
      setMessage(`已按顾问方案排版：图片 ${result.imagePages} 页｜手册共 ${result.totalPages} 页。`);
    }else setMessage(result.pdfError||"排版方案已保存，可继续导出，无需重新调用顾问。");
  };
  const pub = doc.publication!,
    review = pub.layoutConversationId ? layoutView?.review ?? pub.review : pub.review;
  const reviewBatchCount = knowledgeReviewBatches(pub.source).length;
  const completedGroups = completedKnowledgeBatches(pub, reviewBatchCount);
  const chapterBatches = knowledgeReviewBatches(pub.source);
  const completedCount = chapterBatches.filter((_,i)=>completedGroups.has(i)).reduce((n,pages)=>n+pages.length,0);
  const pendingChapters = chapterBatches.flatMap((pages,i)=>completedGroups.has(i)?[]:pages.map(n=>n+1));
  const displayedPlan=pub.presentationRevision??pub.presentationPlan;
  const capacityIssues=displayedPlan?knowledgePresentationCapacityIssues(displayedPlan):[];
  const draftIssues=planDraft?knowledgePresentationCapacityIssues(planDraft):[];
  // 当前进度句已在上方单独显示，历史区只列更早的记录。
  const progressHistory = message && progressLog[0]?.text === message ? progressLog.slice(1) : progressLog;
  const issues = review?.pages.filter(p => p.cautions.length).length || 0;
  const visible =
    review?.pages
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => !onlyIssues || p.cautions.length) || [];
  const index = visible.some(v => v.i === pageIndex)
    ? pageIndex
    : visible[0]?.i || 0;
  const selectedTemplate = resolveKnowledgePublicationTemplate(pub.infographicTemplateId, review?.pages[index]?.reading?.templateId);
  let preview = "";
  if (review && (!pub.layoutConversationId || layoutView)) {
    try {
      const parsed = parseKnowledgeManuscript(
        pub.manuscript,
        pub.source.pages.map(p => p.id)
      );
      const current = pub.layoutConversationId && layoutView ? layoutView.doc : {
        ...doc,
        title: parsed.title,
        pages: doc.pages.map((p, i) => ({ ...p, ...parsed.pages[i] })),
      };
      preview =
        knowledgePublicationHead(current.title) +
        knowledgePublicationChapter(
          current,
          review,
          index,
          layoutView?.images[current.pages[index].imageUrl] || current.pages[index].imageUrl,
          true
        ) +
        "</body></html>";
    } catch {
      /* 无效手改留在文本框，确认时给出具体错误；不导出错配页。 */
    }
  }
  return (
    <section
      aria-label="图文知识手册自动审校与排版"
      className={`space-y-4 rounded-2xl border border-[#b9c4ad]/40 bg-[#182721] ${compact ? "p-3" : "p-5"} text-[#f5f0e5]`}
    >
      <div>
        <h4 className="text-lg font-semibold">图文知识手册</h4>
        <p className="mt-1 text-sm text-[#c0cabb]">
          整套 {pub.source.pages.length} 章内容、{pub.source.pages.filter(p => p.imageUrl).length} 张原图；按原顺序处理全部正文，手册按内容自动分页。
        </p>
      </div>
      {/* 进度区块独立于排版内容框，固定在内容上方：当前阶段与最新进度在前，历史记录按时间倒序在后。 */}
      {(stage || message || error || !review || progressLog.length > 0) && (
        <section aria-label="手册处理进度" className="space-y-2 rounded-xl border border-[#b9c4ad]/40 bg-[#1f3329] p-4">
          <h5 className="text-sm font-semibold text-[#d7e6c4]">处理进度</h5>
          <KnowledgePublicationStageDetail stage={stage} error={error} bar />
          {stage && (
            <p aria-label="手册处理阶段" className="text-xs text-[#c0cabb]">
              {knowledgeStageLabel(stage)}
            </p>
          )}
          {message && (
            <p role="status" className="text-sm text-[#d6e4bd]">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="whitespace-pre-wrap text-sm text-rose-200">
              {error}
            </p>
          )}
          {!review && (
            <p aria-label="正文整理进度" className="text-sm">
              正文整理 {Math.round(completedCount/Math.max(1,pub.source.pages.length)*100)}% · 已完成 {completedCount}/{pub.source.pages.length} 章。原稿与配图已保留。
              {pendingChapters.length>0 && <span>第 {pendingChapters.join("、")} 章{error ? "尚未成功，已完成章节不会重做。" : "正在等待或整理。"}</span>}
              {completedCount===pub.source.pages.length && <span>正在汇总全册整理结果，尚未完成最终统稿。</span>}
            </p>
          )}
          {progressHistory.length > 0 && (
            <details className="text-xs text-[#c0cabb]">
              <summary className="cursor-pointer">历史进度（{progressHistory.length} 条，最新在上）</summary>
              <ol aria-label="历史进度" className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                {progressHistory.map((entry, i) => (
                  <li key={`${entry.at}-${i}`}><span className="tabular-nums opacity-70">{entry.at}</span> · {entry.text}</li>
                ))}
              </ol>
            </details>
          )}
        </section>
      )}
      <p className="text-xs text-[#c0cabb]">{KNOWLEDGE_INTERIOR_PRICE_COPY}</p>
      <details open={!compact} className="space-y-3">
      <summary className="cursor-pointer text-sm text-[#c0cabb]">手册与阅读设置</summary>
      <p className="text-sm text-[#c0cabb]">内容整理后自动排版，保留原图与完整正文；需要时可以调整阅读模板。</p>
      <label className="block text-sm">
        阅读模板
        <select aria-label="阅读模板" className="ml-3 max-w-full rounded-lg bg-[#24382e] p-2"
          value={pub.infographicTemplateId || "auto"} disabled={busy}
          onChange={e => {
            setFiles(null);
            setPptxFile(null);
            onChange({ ...doc, publication: { ...pub, infographicTemplateId: e.target.value === "auto" ? undefined : e.target.value, confirmedManuscript: undefined }, updatedAt: new Date().toISOString() });
          }}>
          <option value="auto">按内容自动匹配第一组模板</option>
          {pub.infographicTemplateId && !knowledgePublicationTemplates.some(t => t.id === pub.infographicTemplateId) && <option value={pub.infographicTemplateId} disabled>旧模板已停用，请选择第一组模板</option>}
          {knowledgePublicationTemplates.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        <p className="mt-2 text-xs text-[#c0cabb]">模板保留原图，按章节组织配色与表格；更换模板后会重新生成版面。</p>
      </label>
      <p className="text-sm text-[#c0cabb]">{pub.source.detailLevel === "concise" ? "精华版 · 主要知识成图，次要知识用文字和表格" : pub.source.detailLevel === "full" ? "完整版 · 主次知识浓缩成图，配简练说明" : "旧稿未记录图卡版本 · 保留现有说明密度"}</p>
      {review && <p className="text-sm text-[#c0cabb]">
        {selectedTemplate ? "已应用所选版式" : "已按内容匹配版式"}
        {!pub.infographicTemplateId && review.pages[index]?.reading?.templateReason ? ` · ${review.pages[index].reading!.templateReason}` : ""}
      </p>}
      </details>
          <section className="space-y-3 rounded-xl border border-[#b9c4ad]/40 p-4" aria-label="PPTX课件规划">
            <div><h3 className="font-semibold">PPTX 页数与提纲</h3><p className="text-sm text-[#c0cabb]">可在出图期间按完整文字稿提前规划；待生成图片只预留位置，实际图片与整稿审校通过后确认导出。标题、总结也计入总页数。</p></div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-sm">最少页数<input aria-label="PPTX最少页数" type="number" min={1} max={200} value={minSlides} disabled={presentationBusy||!!planDraft} onChange={e=>{setMinSlides(Number(e.target.value));setPptxFile(null);}} className="ml-2 w-20 rounded bg-[#f9f6ee] p-2 text-[#243a35]" /></label>
              <label className="text-sm">最多页数<input aria-label="PPTX最多页数" type="number" min={1} max={200} value={maxSlides} disabled={presentationBusy||!!planDraft} onChange={e=>{setMaxSlides(Number(e.target.value));setPptxFile(null);}} className="ml-2 w-20 rounded bg-[#f9f6ee] p-2 text-[#243a35]" /></label>
              <button className={button} disabled={presentationBusy||!!planDraft||pub.synchronizedStarted===false||minSlides<1||maxSlides>200||minSlides>maxSlides} onClick={()=>void planPptx()}>{presentationBusy?"正在提前规划…":"规划 PPTX 提纲"}</button>
              {review&&displayedPlan&&pub.presentationRequest?.basis==='source'&&<button className={button} disabled={busy||presentationBusy||!!planDraft} onClick={()=>void planPptx(false,false,true)}>按最终审校稿重新规划</button>}
              {!displayedPlan&&knowledgePresentationRequestMatches(pub.presentationRequest,pub)&&pub.presentationRequest!.minSlides===minSlides&&pub.presentationRequest!.maxSlides===maxSlides&&<button className={button} disabled={presentationBusy} onClick={()=>void planPptx(true)}>核对失败状态并重试</button>}
            </div>
            {displayedPlan&&knowledgePresentationRequestMatches(pub.presentationRequest,pub)&&pub.presentationRequest!.minSlides===minSlides&&pub.presentationRequest!.maxSlides===maxSlides&&<>
              <p className="text-sm">共 {displayedPlan.slides.length} 页 · {displayedPlan.fontStyle==="editorial"?"宋体标题 · 黑体正文":"现代黑体层次"}</p>
              <ol className="max-h-96 space-y-3 overflow-y-auto">
                {displayedPlan.slides.map((slide,i)=><li key={i} className="border-b border-[#b9c4ad]/20 pb-3"><strong>{i+1}. {slide.title}</strong><div className="mt-1 whitespace-pre-wrap text-sm text-[#d5ddcf]">{slide.type==="table"?[slide.columns.join(" · "),...slide.rows.map(r=>r.join(" · "))].join("\n"):slide.points.join("\n")}</div>{slide.type==="image"&&<span className="text-xs">配原稿图解</span>}</li>)}
              </ol>
              {capacityIssues.length>0&&<div role="alert" className="text-sm text-amber-200">{capacityIssues.map(text=><p key={text}>{text}</p>)}</div>}
              {!planDraft&&<button className={button} disabled={busy} onClick={()=>{setPlanDraft(structuredClone(displayedPlan));setRevisionError("");setPptxFile(null);}}>修订提纲（不调用顾问）</button>}
              {planDraft&&<section aria-label="修订PPTX提纲" className="space-y-4">
                <p className="text-sm">可缩短页面文字或减少换行；原稿、原提纲、页数和配图均保留。保存后再确认导出，不产生顾问费用。</p>
                {planDraft.slides.map((slide,i)=><div key={i} className="space-y-2 border-b border-[#b9c4ad]/20 pb-3">
                  <label className="block">第 {i+1} 页标题<input aria-label={`第${i+1}页标题`} disabled={busy} value={slide.title} onChange={e=>editPlanField(i,"title",e.target.value)} className="block w-full rounded p-2 text-[#243a35]" /></label>
                  {slide.type!=="table"?slide.points.map((point,j)=><label key={j} className="block">要点 {j+1}<textarea aria-label={`第${i+1}页要点${j+1}`} disabled={busy} value={point} onChange={e=>editPlanField(i,"point",e.target.value,j)} className="block w-full rounded p-2 text-[#243a35]" /></label>):<>
                    {slide.columns.map((text,j)=><label key={`h${j}`} className="block">表头 {j+1}<input aria-label={`第${i+1}页表头${j+1}`} disabled={busy} value={text} onChange={e=>editPlanField(i,"column",e.target.value,j)} className="block w-full rounded p-2 text-[#243a35]" /></label>)}
                    {slide.rows.map((row,j)=>row.map((text,k)=><label key={`${j}-${k}`} className="block">第 {j+1} 行第 {k+1} 列<textarea aria-label={`第${i+1}页表格${j+1}行${k+1}列`} disabled={busy} value={text} onChange={e=>editPlanField(i,"cell",e.target.value,j,k)} className="block w-full rounded p-2 text-[#243a35]" /></label>))}
                  </>}
                </div>)}
                {draftIssues.map(text=><p key={text} role="alert" className="text-sm text-amber-200">{text}</p>)}
                {revisionError&&<p role="alert" className="text-sm text-amber-200">{revisionError}</p>}
                <button className={button} disabled={busy||draftIssues.length>0||!knowledgePresentationPlanSchema.safeParse(planDraft).success} onClick={()=>void savePlanRevision()}>保存提纲修订</button>
                <button className={button} disabled={busy} onClick={()=>{setPlanDraft(null);setRevisionError("");}}>取消修订</button>
              </section>}
              <button className={button} disabled={busy||presentationBusy||!review||!!planDraft||capacityIssues.length>0} onClick={()=>void publish("pptx")}>确认提纲并导出 PPTX</button>
            </>}
          </section>
      {!review ? (
        <div className="space-y-3">
          <div aria-label="已整理章节" aria-live="polite" className="max-h-[720px] space-y-4 overflow-y-auto">
            {pub.source.pages.map((source,i)=>{const chapter=pub.chapterReviews?.[source.id];if(!chapter || !pub.chapterReviewDigest)return null;
              const page=doc.pages.find(p=>p.id===source.id);
              const partialDoc={...doc,pages:[{...page!,headline:chapter.headline,body:chapter.body}]};
              const partialReview:KnowledgeReview={kind:"knowledge_publication_v1",sourceDigest:pub.chapterReviewDigest,title:doc.title,pages:[chapter]};
              return <article key={source.id}><h5>第 {i+1} 章 · {chapter.headline}</h5><p className="whitespace-pre-wrap">{chapter.body}</p>
                <iframe title={`第 ${i+1} 章图文预览`} sandbox="" className="h-[520px] w-full rounded-lg bg-[#faf7f0]" srcDoc={knowledgePublicationHead(doc.title)+knowledgePublicationChapter(partialDoc,partialReview,0,page?.imageUrl||"",true)+"</body></html>"}/>
              </article>;
            })}
          </div>
          <button
            className={button}
            disabled={busy}
            onClick={() => void run(terminal)}
          >
            {busy
              ? "正在自动处理…"
              : terminal
                ? "仅恢复失败章节并继续"
                : completedCount
                  ? "继续自动审校"
                  : "开始自动审校"}
          </button>
        </div>
      ) : (
        <>
          {!pub.layoutConversationId&&<label className="flex flex-wrap items-center gap-2 text-sm">整册排版模型
            <select aria-label="整册排版模型" className="rounded-md border border-white/20 bg-black/30 px-2 py-1" disabled={busy}
              value={pub.layoutFamily??knowledgeNewTierFamily(pub.parallel?.family)??"glm54"}
              onChange={e=>void chooseLayoutFamily(e.target.value==="hydrogen"?"hydrogen":e.target.value==="opus55"?undefined:"glm54")}>
              <option value="glm54">标准</option>
              <option value="hydrogen">优良（暂不可用时自动改用标准）</option>
              {knowledgeNewTierFamily(pub.parallel?.family)==="opus55"&&<option value="opus55">卓越（沿用稿件档位）</option>}
            </select>
          </label>}
          {pub.automaticLayout&&!pub.layoutConversationId&&<button className={button} disabled={busy} onClick={()=>void run()}>恢复整册自动排版（沿用原请求）</button>}
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm">
              全套 {review.pages.length} 页已检查 ·{" "}
              {issues ? `${issues} 页有阅读提示` : "本轮未发现图文冲突"}
            </span>
            <label className="text-sm">
              <input
                type="checkbox"
                checked={onlyIssues}
                disabled={busy || !issues}
                onChange={e => setOnlyIssues(e.target.checked)}
              />{" "}
              只看需要留意的页
            </label>
          </div>
          <div className="flex flex-wrap gap-3">
            <select
              aria-label="查看手册章节"
              className="max-w-full rounded-lg bg-[#24382e] p-2"
              value={index}
              onChange={e => setPageIndex(Number(e.target.value))}
            >
              {visible.map(({ p, i }) => (
                <option key={p.id} value={i}>
                  {i + 1} · {p.headline}
                </option>
              ))}
            </select>
            <button
              className={button}
              disabled={busy}
              onClick={() => setManual(!manual)}
            >
              {manual ? "收起文字" : "查看或手动修改说明（可选）"}
            </button>
          </div>
          {manual && (
            <label className="block text-sm">
              整套说明确认框
              <p className="mb-2 text-xs text-[#c0cabb]">
                通常无需修改。保留各页编号即可保持配图对应；手动改动由你确认，不会自动重付费审校。
              </p>
              <textarea
                aria-label="整套说明确认框"
                rows={14}
                className="w-full rounded-lg border border-[#bdc9b5]/40 bg-[#f9f6ee] p-4 leading-7 text-[#243a35]"
                value={pub.manuscript}
                disabled={busy}
                onChange={e => {
                  setFiles(null);
            setPptxFile(null);
                  onChange({
                    ...doc,
                    publication: {
                      ...pub,
                      manuscript: e.target.value,
                      confirmedManuscript: undefined,
                    },
                    updatedAt: new Date().toISOString(),
                  });
                }}
              />
            </label>
          )}
          {/* 预览状态独立于整理/导出状态：读不出预览不代表任务失败。 */}
          {layoutPreviewError&&<p role="status" aria-label="整册预览状态" className="text-sm text-amber-200">{layoutPreviewError} <button className="underline" onClick={()=>setPreviewReload(n=>n+1)}>重新读取预览</button></p>}
          {pub.layoutConversationId&&!layoutView&&!layoutPreviewError&&<p role="status" aria-label="整册预览状态" className="text-sm text-[#c0cabb]">{layoutPreviewNote||"正在读取整册预览…"}</p>}
          <iframe
            title="图文知识手册预览"
            sandbox="allow-scripts"
            srcDoc={preview}
            className="h-[720px] w-full rounded-xl border-0 bg-[#faf7f0]"
          />

          <div className="flex flex-wrap gap-3">
            <button
              className="rounded-lg bg-[#d7e6c4] px-5 py-3 font-semibold text-[#20372b] disabled:opacity-40"
              disabled={busy || !preview}
              onClick={() => void publish()}
            >
              {busy
                ? "正在生成…"
                : pub.confirmedManuscript === pub.manuscript
                  ? "生成并下载当前版 PDF"
                  : "确认生成图文知识手册"}
            </button>

            {pptxFile && <a className={button} href={flyDownloadUrl(pptxFile.pptxUrl)} download>下载 PPTX · {pptxFile.slides}页</a>}
            {files?.billing&&<p className="text-sm">纯内文 {files.billing.readingPages} 页 · 本稿已结算 {files.billing.chargedCredits} 积分{files.billing.alreadyCharged?"，本次未重复扣费":""} · 顾问不另收费</p>}
            {pub.layoutConversationId && (() => {
              const images = doc.pages.filter(p => p.imageUrl).length;
              const estimate = estimateKnowledgeExportSize(Array.from({ length: images }, () => ({})), { segments: doc.pages.length, quality: knowledgeExportJpegQuality(exportQuality) });
              return (
                <div className="basis-full flex flex-wrap items-center gap-3 rounded-lg border border-[#b9c4ad]/30 p-3 text-sm" aria-label="成品画质与重新生成">
                  <label className="flex items-center gap-2">成品图片画质（像素不变）
                    <select aria-label="成品图片画质" className="rounded bg-[#f9f6ee] px-2 py-1 text-[#243a35]" value={exportQuality} disabled={busy}
                      onChange={e => setExportQuality(Number(e.target.value) as KnowledgeExportImageQualityOption)}>
                      {KNOWLEDGE_EXPORT_IMAGE_QUALITY_OPTIONS.map(q => <option key={q} value={q}>{KNOWLEDGE_EXPORT_IMAGE_QUALITY_LABELS[q]}</option>)}
                    </select>
                  </label>
                  {watermarkPolicy.data?.watermarkByDefault && watermarkPolicy.data.canRemove && (
                    <label className="flex items-center gap-2"><input type="checkbox" aria-label="去水印" checked={noWatermark} disabled={busy} onChange={e => setNoWatermark(e.target.checked)} />去水印</label>
                  )}
                  {watermarkPolicy.data && !watermarkPolicy.data.watermarkByDefault && <span>付费账号：成品不打水印</span>}
                  <span role="status" aria-label="成品体积估算">估算 PDF 约 {Math.round(estimate.totalBytes / 1024 / 1024)} MB（{images} 张图约 {Math.round(estimate.imageBytes / 1024 / 1024)} MB，文字部分很小）{estimate.overNotice ? "；超过 280MB，仍可生成" : ""}</span>
                  {files?.billing && <span>内文 {files.billing.readingPages} 页 × {files.billing.unitCredits} 积分；本稿已结算，重新生成不重复扣费</span>}
                  <button className={button} disabled={busy} onClick={() => void regenerateWithQuality()}>按此画质重新生成 PDF（不调用模型）</button>
                </div>
              );
            })()}
            {files && (
              <>
                {files.pdfUrl && (
                  <a
                    className={button}
                    href={flyDownloadUrl(files.pdfUrl)}
                    download
                  >
                    下载 PDF{files.totalPages ? ` · 手册共 ${files.totalPages} 页` : ""}
                  </a>
                )}
                {files.pdfUrl && <div className="basis-full"><KnowledgeLayoutAuditNotice audit={files.layoutAudit} /></div>}
              </>
            )}
          </div>
          {issues > 0 && (
            <p className="text-xs text-[#d5c3a1]">
              这些是作者审校记录。PPTX 正文采用顾问整理并由你确认的内容，审校记录保留在备注中。原图文字不会被改写；旧稿需要重新审校，才会按新要求检查无答案内容。
            </p>
          )}
        </>
      )}
    </section>
  );
}
