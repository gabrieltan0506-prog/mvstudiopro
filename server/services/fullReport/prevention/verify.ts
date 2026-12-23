import { createHash } from "node:crypto";
import { z } from "zod";

const content = z
  .string()
  .min(1)
  .max(300)
  .refine(
    value =>
      value === value.trim() && !new RegExp("[<>\\p{C}]", "u").test(value)
  );
const ids = z
  .array(content)
  .refine(values => new Set(values).size === values.length);
const source = z.strictObject({
  id: content,
  title: content,
  issuer: content,
  region: content,
  version: content,
  checkedAt: z.iso.date(),
  url: z.url({ protocol: /^https$/ }).refine(value => {
    if (!URL.canParse(value)) return false;
    const u = new URL(value);
    return (
      !u.username &&
      !u.password &&
      !u.port &&
      !u.search &&
      !u.hash &&
      u.pathname !== "/" &&
      /^(?:www\.(?:who\.int|cdc\.gov|nhs\.uk|foodsafety\.gov|cancer\.gov\.hk|chp\.gov\.hk)|wjw\.(?:chaoyang|fj)\.gov\.cn)$/.test(
        u.hostname
      )
    );
  }),
  locator: content,
});
const topic = z.strictObject({
  id: content,
  title: content,
  traditional: content,
  traditionRefs: ids,
  modern: content,
  evidence: content,
  agreement: content,
  difference: content,
  uncertainty: content,
  audience: content,
  exceptions: content,
  seekCare: content,
  action: content,
  alternative: content,
  track: content,
  sourceIds: ids.min(1),
});
const schema = z.strictObject({
  version: z.literal("prevention-2026.12.23-v2"),
  checkedAt: z.iso.date(),
  topics: z.array(topic),
  sources: z.array(source),
});

export type PreventionLibrary = z.infer<typeof schema>;
export type PreventionTopic = PreventionLibrary["topics"][number];

// 只讀交叉引用所需欄位，節氣全文由節氣庫驗證。
const links = z.object({
  passages: z.record(
    content,
    z.object({ quote: content, topicIds: ids.min(1) })
  ),
  terms: z.array(z.object({ topicIds: ids.min(1) })).length(24),
});

const seasonalIds = [
  "diet",
  "sleep",
  "activity",
  "stress",
  "heat",
  "cold",
  "foodSafety",
  "infection",
  "sun",
];
const expectedIds = [...seasonalIds, "screening", "vaccination"];

// 先驗證原始繁體資料，再由共用生成器轉換語言。錯誤只傳固定訊息。
export function verifyPrevention(
  data: unknown,
  seasons: unknown
): PreventionLibrary {
  const result = schema.safeParse(data);
  const season = links.safeParse(seasons);
  if (!result.success || !season.success) throw Error("預防或節氣資料格式不符");
  const { topics, sources, checkedAt } = result.data;
  const byId = new Map(topics.map(t => [t.id, t]));
  const linked = new Set(season.data.terms.flatMap(t => t.topicIds));
  if (
    topics.length !== expectedIds.length ||
    expectedIds.some(id => !byId.has(id)) ||
    linked.size !== seasonalIds.length ||
    seasonalIds.some(id => !linked.has(id))
  ) {
    throw Error("預防議題重複、缺漏或節氣引用不符");
  }
  const sourceIds = new Set(sources.map(s => s.id));
  const cited = new Set(topics.flatMap(t => t.sourceIds));
  if (
    sources.length !== sourceIds.size ||
    sourceIds.size !== cited.size ||
    sources.some(s => !cited.has(s.id) || s.checkedAt > checkedAt) ||
    new Set(sources.map(s => s.url)).size !== sources.length
  ) {
    throw Error("預防來源重複、遺漏或查核日不符");
  }
  for (const t of topics) {
    const refs = Object.entries(season.data.passages)
      .filter(([, passage]) => passage.topicIds.includes(t.id))
      .map(([key]) => key);
    if (
      t.traditionRefs.length !== refs.length ||
      refs.some(id => !t.traditionRefs.includes(id))
    ) {
      throw Error("古文與預防議題不符");
    }
  }
  // 來源即使互換仍可能通過欄位檢查。重新核讀變更後，須同步更新版本及校驗值。
  // strictObject 輸出按欄位宣告順序序列化，忽略輸入檔的排版與鍵順序。
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(result.data))
    .digest("hex");
  if (
    fingerprint !==
    "498b63a98e551e4d0be0e531590b7bbcbd1536faed4817d2d069fca89f5e881d"
  )
    throw Error("預防內容與查核版本不符");
  return result.data;
}
