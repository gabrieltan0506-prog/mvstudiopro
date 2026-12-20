import { knowledgeReadingPreparationSchema } from "./knowledgeReadingPreparation";
import { validateKnowledgeDesignBatch } from "./knowledgeDecorations";
import {knowledgeSupplementSelectionSchema} from "./knowledgeSupplement";
import { knowledgeConversationTurnSchema } from "./knowledgeConversation";
import {knowledgePresentationRequestSchema,knowledgePresentationPlanSchema} from "./knowledgePresentation";
import { knowledgeCitationSchema } from "./knowledgeResearch";
import { z } from "zod";
import { knowledgeReadingSchema } from "./knowledgePublicationLayout";

/**
 * 单章图外内文（supplement）上限。原与正文同为 5 万字；完整版大稿（四千多章节摊到 48 张图）平均每章约 3.5 万字、
 * 分布不均必有超 5 万字的章，整册在确认框前校验失败、0 个出图任务（2026-11-20）。
 * 这里只是放宽上限（旧稿都 ≤5 万字，解析结果与摘要逐字不变）；真正的容量保护仍是整库 64MB 与审校分批。
 */
export const KNOWLEDGE_SUPPLEMENT_MAX_CHARS = 400_000;
/**
 * 单章整理容量（汉字）：一章「正文 + 图外内文」不超过此字数时，单次逐章整理请求（服务端按 80 万字节核算，中文约 3 字节/字，
 * 另含指令、预算合同、邻章上下文与配图额度约 5 万字节）必定装得下。图外内文合同上限是 40 万字，大于此值的章整理时必失败，
 * 所以在建稿（确认出图之前）就报出是哪一章、超出多少（1121 演练钉住：24 万字装得下，约 26 万字即超）。
 */
export const KNOWLEDGE_CHAPTER_REVIEW_MAX_CHARS = 240_000;
export const knowledgeChapterChars = (page: { body: string; supplement?: string }) => page.body.length + (page.supplement?.length || 0);
/** 超出单章整理容量的章（index 从 0 起）；无则空数组。 */
export function knowledgeChapterCapacityIssues(pages: readonly { headline: string; body: string; supplement?: string }[]) {
  return pages.flatMap((page, index) => {
    const chars = knowledgeChapterChars(page);
    return chars > KNOWLEDGE_CHAPTER_REVIEW_MAX_CHARS ? [{ index, headline: page.headline, chars, excess: chars - KNOWLEDGE_CHAPTER_REVIEW_MAX_CHARS }] : [];
  });
}
export type KnowledgePublicationPagination = { imagePages: number; totalPages: number };

/** 知识卡专用合同；学习报告只提供视觉参考，不携带剧情、镜头或音轨字段。 */
export const knowledgePublicationContextSchema = z
  .object({
    documentId: z.string().uuid(),
    batchIndex: z.number().int().min(0),
    purpose: z.enum(["presentation", "conversation", "reading"]).optional(),
    readingJobId: z.string().regex(/^kc_[a-zA-Z0-9_-]+$/).optional(),
    attempt: z.number().int().min(0).max(65535).default(0),
  })
  .strict();
export type KnowledgePublicationContext = z.infer<
  typeof knowledgePublicationContextSchema
>;
export const knowledgeSourcePageSchema = z
  .object({
    id: z.string().uuid(),
    headline: z.string().max(500),
    body: z.string().max(50000),
    /** 并入本章的图外文字资料（原独立文字模块），不在图中；只供审校整合为该章内文。 */
    supplement: z.string().max(KNOWLEDGE_SUPPLEMENT_MAX_CHARS).optional(),
    imageUrl: z.string().max(6000),
    imageJobId: z.string().min(1).max(200).optional(),
    role: z.enum(["reading", "illustration"]).optional(),
  })
  .strict();
export const knowledgeSourceSchema = z
  .object({
    title: z.string().min(1).max(500),
    detailLevel: z.enum(["concise", "full"]).optional(),
    readingPreparation: knowledgeReadingPreparationSchema.optional(),
    verificationJobId: z.string().min(1).max(100).optional(),
    reviewBatchMode: z.literal("ready-images").optional(),
    /**
     * 正文合同版本（2026-11-11）：image-primary-v1 = 主要重点在图、正文只写图中没有的次要重点。
     * 只在新建稿件时写入；它参与原稿摘要（sourceDigest），旧稿没有此字段，请求与回执身份不变、不重跑、不重复扣费。
     */
    readingContract: z.literal("image-primary-v1").optional(),
    pages: z.array(knowledgeSourcePageSchema).min(1),
  })
  .strict()
  .superRefine((source, ctx) => {
    if (new Set(source.pages.map(p => p.id)).size !== source.pages.length)
      ctx.addIssue({ code: "custom", message: "知识卡页编号重复" });
  });
export type KnowledgeSource = z.infer<typeof knowledgeSourceSchema>;
export const knowledgeReviewPageSchema = z
  .object({
    id: z.string().uuid(),
    headline: z.string().trim().min(1).max(500),
    body: z.string().trim().min(1).max(50000),
    reading: knowledgeReadingSchema.optional(),
    sources: z.array(knowledgeCitationSchema).max(12).optional(),
    imageDescription: z.string().trim().max(1500),
    imageStatus: z.enum(["consistent", "conflict", "uncertain", "absent"]),
    facts: z
      .array(
        z
          .object({
            term: z.string().trim().min(1).max(200),
            statement: z.string().trim().min(1).max(1500),
          })
          .strict()
      )
      .min(1),
    cautions: z
      .array(
        z
          .object({
            kind: z.enum(["image_text", "text", "uncertain"]),
            evidence: z.string().trim().min(1).max(2000),
            message: z.string().trim().min(1).max(2000),
          })
          .strict()
      ),
  })
  .strict();
export const knowledgeReviewSchema = z
  .object({
    kind: z.literal("knowledge_publication_v1"),
    sourceDigest: z.string().regex(/^[a-f0-9]{64}$/),
    title: z.string().trim().min(1).max(500),
    pages: z.array(knowledgeReviewPageSchema).min(1),
  })
  .strict();
/** 新生成走强制设计schema，旧回执仍可用基础schema读取。 */
export const knowledgeDesignedReviewSchema=knowledgeReviewSchema.superRefine((review,ctx)=>{
 try{validateKnowledgeDesignBatch(review.pages);}catch(e){ctx.addIssue({code:"custom",message:e instanceof Error?e.message:"章节设计合同不合格",path:["pages"]});}
});
export type KnowledgeReview = z.infer<typeof knowledgeReviewSchema>;
export const knowledgePublicationSchema = z
  .object({
    version: z.literal(1),
    synchronizedStarted: z.boolean().optional(),
    inputFingerprint: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    imageAttempts: z.record(z.string(), z.object({ requestId: z.string().uuid(), jobId: z.string().min(1).max(200) }).strict()).optional(),
    imageReplacements: z.record(z.string(), z.string()).optional(),
    requestId: z.string().uuid(),
    infographicTemplateId: z.string().max(100).optional(),
    layoutConversationId: z.string().uuid().optional(),
    /** 导出选项（站长 2026-11-21）：成品配图画质，像素不变；缺省 0.95。只影响导出成品，不影响审校与排版。 */
    exportOptions: z.object({ imageQuality: z.union([z.literal(0.95), z.literal(0.85), z.literal(0.75), z.literal(0.65)]),
      /** 勾选「去水印」（只有有权去掉的账号生效，见 knowledgeExportWatermarkPolicy）。 */
      noWatermark: z.boolean().optional() }).strict().optional(),
    designMode: z.enum(["content"]).optional(),
    /**
     * 审校预算版本（站长 2026-11-20：总页数 ≤80、文字续页约 30 页）。只在首次开始审校（尚无并发分配、无章节审校结果）时写入，
     * 之后各批沿用；不在 source 里，原稿摘要与出图身份不变。无此字段 = 旧预算，审校请求与摘要逐字不变。
     */
    readingBudgetVersion: z.literal(2).optional(),
    source: knowledgeSourceSchema,
    review: knowledgeReviewSchema.optional(),
    chapterReviewDigest: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    chapterReviews: z.record(z.string().uuid(), knowledgeReviewPageSchema).optional(),
    billing: z.object({version:z.literal("interior-pages-v1"),confirmed:z.boolean()}).strict().optional(),
    automaticLayout: z.object({requestId:z.string().uuid(),maxCredits:z.number().nonnegative()}).strict().optional(),
    completedBatches: z.number().int().min(0).default(0),
    parallel: z.object({
      channels: z.record(z.string().regex(/^(0|[1-9]\d*)$/), z.enum(["openrouter", "evolink"])),
      completed: z.array(z.number().int().min(0)),
      /** 新稿：glm54 标准 / hydrogen 优良 / opus55 卓越（站长 12-20）；glm / deepseek 只留旧稿。 */
      family: z.enum(["glm", "deepseek", "glm54", "hydrogen", "opus55"]).optional(),
    }).strict().optional(),
    /** 整册排版模型（站长 12-10）：glm54 = GLM 5.4；hydrogen = Gemini 4 Hydrogen（失败时退到 GLM 5.4）。缺省沿用 parallel.family。 */
    layoutFamily: z.enum(["glm54", "hydrogen"]).optional(),
    attempts: z
      .record(z.string(), z.number().int().min(0).max(65535))
      .default({}),
    manuscript: z.string(),
    confirmedManuscript: z.string().optional(),
    conversation: z.array(knowledgeConversationTurnSchema).optional(),
    supplementOf: knowledgeSupplementSelectionSchema.optional(),
    supplementDocumentId: z.string().uuid().optional(),
    presentationRequest: knowledgePresentationRequestSchema.optional(),
    presentationPlan: knowledgePresentationPlanSchema.optional(),
    presentationRevision: knowledgePresentationPlanSchema.optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!value.parallel) return;
    const count = knowledgeReviewBatches(value.source).length;
    if (new Set(value.parallel.completed).size !== value.parallel.completed.length ||
        value.parallel.completed.some(i => i >= count) ||
        Object.keys(value.parallel.channels).some(i => !Number.isSafeInteger(Number(i)) || Number(i) >= count))
      ctx.addIssue({ code: "custom", message: "并发批次编号与原稿不符" });
  });
export type KnowledgePublication = z.infer<typeof knowledgePublicationSchema>;

export function validateKnowledgeReview(
  value: unknown,
  source: KnowledgeSource,
  digest: string
): KnowledgeReview {
  const review = knowledgeReviewSchema.parse(value);
  if (
    review.sourceDigest !== digest ||
    review.pages.length !== source.pages.length ||
    review.pages.some((p, i) => p.id !== source.pages[i].id)
  )
    throw new Error("审校结果与原稿页号不一致，原稿已保留");
  for (const [i, page] of Array.from(review.pages.entries())) {
    const hasImage = Boolean(source.pages[i].imageUrl);
    if (
      hasImage === (page.imageStatus === "absent") ||
      (hasImage && !page.imageDescription.trim())
    )
      throw new Error(`第${i + 1}页缺少实际配图审校，未采用结果`);
    if (
      ["conflict", "uncertain"].includes(page.imageStatus) &&
      !page.cautions.length
    )
      throw new Error(`第${i + 1}页的图文疑点没有说明，未采用结果`);
  }
  return review;
}

/** 一个文本框；页标只负责稳定绑定配图，不让用户编辑内部编号。 */
export function knowledgeManuscript(source: {
  title: string;
  pages: { headline: string; body: string }[];
}): string {
  return (
    `# ${source.title}\n\n` +
    source.pages
      .map(
        (p, i) =>
          `## ${String(i + 1).padStart(2, "0")}｜${p.headline}\n\n${p.body}`
      )
      .join("\n\n")
  );
}
export function parseKnowledgeManuscript(
  text: string,
  pageIds: readonly string[]
) {
  const title = text.match(/^# ([^\n]+)\n/)?.[1]?.trim();
  const markers = Array.from(text.matchAll(/^## (\d{2,})｜([^\n]+)\n/gm));
  if (
    !title ||
    title.length > 500 ||
    markers.length !== pageIds.length ||
    markers.some((m, i) => Number(m[1]) !== i + 1)
  )
    throw new Error("请保留总标题和各页编号，以便说明与配图一一对应");
  if (text.slice(text.indexOf("\n") + 1, markers[0].index).trim())
    throw new Error("请把正文放在对应页标题下，避免导出遗漏");
  const pages = markers.map((m, i) => {
    const body = text
      .slice(m.index! + m[0].length, markers[i + 1]?.index ?? text.length)
      .trim();
    if (!body || body.length > 50000 || m[2].length > 500)
      throw new Error(`第${i + 1}页正文为空或过长，请核对后确认`);
    return { id: pageIds[i], headline: m[2].trim(), body };
  });
  return { title, pages };
}

export const KNOWLEDGE_PUBLICATION_QUESTION =
  "检查这套知识卡的实际配图、文字说明及前后内容是否矛盾，整理为主题清楚、表达流畅的图文阅读稿。保留原有知识主题与重要事实，不采用剧情学习报告内容。";

/** 自动按图片数与文字量分批；只影响内部任务，用户不必手动拆页。 */
export function knowledgeReviewBatches(source: KnowledgeSource): number[][] {
  const batches: number[][] = [];
  let current: number[] = [];
  let chars = 0;
  for (const [i, page] of Array.from(source.pages.entries())) {
    if (
      current.length &&
      (current.length >= 4 || chars + page.body.length + (page.supplement?.length || 0) > 24000 || Boolean(source.pages[current[0]].imageJobId) !== Boolean(page.imageJobId) || (source.reviewBatchMode === "ready-images" && Boolean(page.imageJobId)))
    ) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(i);
    chars += page.body.length + (page.supplement?.length || 0);
  }
  if (current.length) batches.push(current);
  return batches;
}
/**
 * 整册排版的章节分组（每组 ≤4 章、≤2.4 万字）：顾问按组并行排版，排版输入的容量也按组判断。
 * 分组与审校同一规则，排版章节无图外内文与配图任务，故只按正文字数与章数切分；排版发请求与容量预检共用此函数，二者不会分叉。
 */
export function knowledgeBookLayoutBatches(book: { title: string; pages: readonly { id: string; headline: string; body: string }[] }): number[][] {
  return knowledgeReviewBatches({ title: book.title, pages: book.pages.map(page => ({ ...page, imageUrl: "" })) } as KnowledgeSource);
}
/** 同一页批/同一次失败重试固定一个事务编号；刷新、断线不产生新编号。 */
export function knowledgeBatchRequestId(
  root: string,
  batchIndex: number,
  attempt = 0
): string {
  z.string().uuid().parse(root);
  if (
    !Number.isSafeInteger(batchIndex) ||
    batchIndex < 0 ||
    !Number.isSafeInteger(attempt) ||
    attempt < 0 ||
    attempt > 65535
  )
    throw new Error("审校批次编号无效");
  const tail =
    (BigInt("0x" + root.slice(-12)) +
      BigInt(batchIndex) * BigInt(65536) +
      BigInt(attempt)) %
    BigInt("0x1000000000000");
  return root.slice(0, -12) + tail.toString(16).padStart(12, "0");
}
export const knowledgeBatchResultSchema = z
  .object({
    kind: z.literal("knowledge_publication_batch_v1"),
    batchIndex: z.number().int().min(0),
    batchCount: z.number().int().positive(),
    sourceDigest: z.string().regex(/^[a-f0-9]{64}$/),
    reviewedPages: z.array(z.string().uuid()),
    pages: z.array(knowledgeReviewPageSchema).optional(),
    images: z.array(z.object({ id: z.string().uuid(), url: z.string() }).strict()).optional(),
    /** 完整版图文同页：审校后按页预算压缩的结果（before=审校稿超出页、after=压缩后仍超出页、adopted=采纳压缩稿的页）。 */
    budgetOverflow: z.object({
      before: z.array(z.object({ id: z.string(), headline: z.string(), chars: z.number(), maxChars: z.number(), excess: z.number() }).strict()),
      after: z.array(z.object({ id: z.string(), headline: z.string(), chars: z.number(), maxChars: z.number(), excess: z.number() }).strict()),
      adopted: z.array(z.string()),
      error: z.string().optional(),
    }).strict().optional(),
  })
  .strict();

export const knowledgeConsistencyBatchResultSchema = z.object({
  kind:z.literal("knowledge_consistency_batch_v1"),batchIndex:z.number().int().min(0),batchCount:z.number().int().positive(),sourceDigest:z.string().regex(/^[a-f0-9]{64}$/),
}).strict();

/** 路由接收与最终整套核对共用合同，防止先接受后拒收。 */
export const knowledgeConsistencySchema = z.object({
  sourceDigest: z.string().regex(/^[a-f0-9]{64}$/),
  findings: z.array(z.object({
    pageIds: z.array(z.string().uuid()).min(1),
    evidence: z.string().trim().min(1).max(2000),
    message: z.string().trim().min(1).max(2000),
  }).strict()),
}).strict();

/** 尚未开始审校：没有并发分配、没有已完成批次、没有章节审校结果与整册审校。只有这样的稿才可写入新预算版本。 */
export function knowledgeReviewNotStarted(publication: Pick<KnowledgePublication, "parallel" | "completedBatches" | "chapterReviews" | "review">) {
  return !publication.parallel && !publication.completedBatches && !Object.keys(publication.chapterReviews || {}).length && !publication.review;
}
/**
 * 预算版本只能在「尚未开始审校」时由无变有；一经写入不得改动或删除（已按某一预算发出的请求与回执沿用该预算）。
 * 返回错误文字，合规返回 null。
 */
export function knowledgeReadingBudgetVersionTransitionError(old: KnowledgePublication | undefined, next: KnowledgePublication | undefined) {
  if (!old || !next || old.readingBudgetVersion === next.readingBudgetVersion) return null;
  if (old.readingBudgetVersion !== undefined) return "审校预算版本已确定，不能改动或删除";
  if (!knowledgeReviewNotStarted(old)) return "已开始审校的稿件沿用原篇幅预算，不能改为新预算";
  return null;
}
