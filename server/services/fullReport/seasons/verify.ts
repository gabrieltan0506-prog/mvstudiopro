import { createHash } from "node:crypto";
import { z } from "zod";
import { SOLAR_TERMS } from "../../../../shared/bazi/solarTerms";

// 先驗原庫，再按讀者語言排版。任何一段缺漏都不得由別的節氣代替。
const text = z
  .string()
  .min(1)
  .max(300)
  .refine(
    value =>
      value === value.trim() &&
      !new RegExp("[<>\\p{C}]", "u").test(value) &&
      new RegExp("[\\p{L}\\p{N}]", "u").test(value)
  );
const topic = z.enum([
  "diet",
  "sleep",
  "activity",
  "stress",
  "heat",
  "cold",
  "foodSafety",
  "infection",
  "sun",
]);
const seasons = ["spring", "summer", "autumn", "winter"] as const;
const source = z.strictObject({
  title: text,
  publisher: text,
  version: text,
  region: text,
  scope: text,
  url: z.url({ protocol: /^https$/ }),
  checkedAt: z.iso.date(),
});
const passage = z.strictObject({
  sourceId: z.enum(["suwen1", "suwen2"]),
  chapter: text,
  quote: text,
  plain: text,
  context: text,
  topicIds: z.array(topic).min(1),
  corroborationId: text,
});
const term = z.strictObject({
  name: text,
  nameCN: text,
  season: z.enum(["春", "夏", "秋", "冬"]),
  longitude: z.int().min(0).max(345),
  passageId: z.enum(seasons),
  focus: topic,
  topicIds: z.array(topic).min(4),
  sourceIds: z.array(text).min(1),
  climate: text,
  reason: text,
  diet: text,
  sleep: text,
  activity: text,
  stress: text,
  frequency: text,
  alternative: text,
  exception: text,
  track: text,
});
const catalog = z.strictObject({
  version: z.literal("2026.12.23.1"),
  scope: text,
  method: text,
  safety: text,
  sources: z.record(z.string().regex(/^[a-z][A-Za-z0-9]+$/), source),
  passages: z.record(z.enum(["routine", ...seasons]), passage),
  terms: z.array(term).length(24),
});
export type SeasonsData = z.infer<typeof catalog>;
export type SeasonTerm = SeasonsData["terms"][number];

// 核對已查證版本，防止換掉一條出處、節引或安全例外，欄位卻仍然齊備。
// 資料更新須先覆核受影響的來源和敘述，再一起換版本與校驗值。
const reviewed =
  "172a8cc8fd495f8207ebc934c4bea09f8a8846da86d7da63a90b7263b4a9974b";
function fingerprint(data: SeasonsData) {
  const serialized = JSON.stringify(data, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map(k => [k, v[k]])
        )
      : v
  );
  return createHash("sha256").update(serialized).digest("hex");
}
export function verifySeasons(data: unknown): SeasonsData {
  const result = catalog.safeParse(data);
  if (!result.success) throw Error("節氣庫欄位不完整或格式有誤");
  const book = result.data;
  for (const [i, t] of Array.from(book.terms.entries())) {
    const degree = (315 + 15 * i) % 360;
    const expected = SOLAR_TERMS.find(s => s.longitude === degree);
    const quarter = Math.floor(i / 6);
    if (
      t.longitude !== degree ||
      t.nameCN !== expected?.name ||
      t.season !== "春夏秋冬"[quarter] ||
      t.passageId !== seasons[quarter]
    ) {
      throw Error(`第 ${i + 1} 筆節氣與曆法或季節不符`);
    }
    const p = book.passages[t.passageId];
    const required = new Set([
      "hko",
      "moveSafe",
      book.passages.routine.sourceId,
      book.passages.routine.corroborationId,
      p.sourceId,
      p.corroborationId,
      "diet",
      "sleep",
      "activity",
      "stress",
      t.focus,
      ...t.topicIds,
    ]);
    if (t.name === "立夏" || t.name === "小暑") required.add("fluidLimit");
    if (t.name === "大暑") required.add("heatAid");
    if (
      t.topicIds[0] !== t.focus ||
      new Set(t.topicIds).size !== t.topicIds.length ||
      t.sourceIds.length !== required.size ||
      !t.sourceIds.every(id => book.sources[id] && required.delete(id))
    ) {
      throw Error(`第 ${i + 1} 筆節氣的主題或引用有誤`);
    }
  }
  if (fingerprint(book) !== reviewed) throw Error("節氣庫內容與查證版本不符");
  return book;
}
