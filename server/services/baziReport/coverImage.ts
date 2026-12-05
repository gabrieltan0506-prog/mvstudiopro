/**
 * 「命理细断」封面象意图：把这一盘的取象（imagery.cards）画成一幅竖幅的安静山水小景。
 *
 * 出图走产品统一入口 proxyImageService.generateGptImage2FromRawEnglishPrompt（官方 → EvoLink 按 0910 拍板序回落，
 * WaveSpeed 因不支持指定档位被入口自行排除）；档位按站长 2026-12-03 指定：2.5 Sunburst、中画质（见下方 BAZI_COVER_IMAGE_* 常量；原注：shared/openaiImageVariant
 * 的手册授权档，不另写模型名）。该入口只出图落库、不碰积分——本图成本由本次诊断的积分覆盖，不另扣用户积分。
 *
 * 存档（默认桶，与诊断链路同一用户前缀；只增不删）：
 *   bazi-diagnosis/<uid>/<jobId>/cover.png（或 .jpg，按实际字节）       —— 象意图本体
 *   bazi-diagnosis/<uid>/<jobId>/cover.json                              —— 指向本体的登记（对象名、SHA-256、宽高）
 *   bazi-diagnosis/<uid>/<jobId>/evidence/cover/attempt-<n>/request.json —— 出图请求（条件创建 = 占号，防并发重复出图）
 *   bazi-diagnosis/<uid>/<jobId>/evidence/cover/attempt-<n>/receipt.json —— 回执（入口流水、错误、图片指纹）
 * 读取地址：存对象 + 读时签名（V4，7 天）；查询结果时用 signBaziCoverImageUrl 现签，避免旧链接过期。
 *
 * 任何失败只记服务端日志并返回 null：封面没有图也照常成立。
 */
import { createHash } from "node:crypto";
import type { BaziCoverStyle, BaziElementZh, BaziImageryCard, BaziReportFrame } from "../../../shared/baziDiagnosis";
import type { OpenAiImageVariant } from "../../../shared/openaiImageVariant";

/** 封面象意图的出图档位（站长 2026-12-03 指定）：2.5 Sunburst、中画质。 */
export const BAZI_COVER_IMAGE_VARIANT: OpenAiImageVariant = "sunburst";
export const BAZI_COVER_IMAGE_QUALITY = "medium" as const;
import type { generateGptImage2FromRawEnglishPrompt } from "../proxyImageService";
import { BAZI_DIAGNOSIS_ROOT, BAZI_JOB_ID_RE } from "../baziDiagnosis/constants";

// ─── 取象 → 景物 ─────────────────────────────────────

/** 一条映射：象名里出现任一关键字即命中；scene 为英文景物描述（{n} 处填数量词） */
export type BaziImageryScene = {
  key: string;
  keywords: string[];
  /** 单数描述 */
  one: string;
  /** 复数描述（{n} = two / three …）；无则用单数 */
  many?: string;
};

/**
 * 象名到景物的映射表（顺序即优先级：先匹配更具体的「库房」「金器」，再匹配「屋」「金」这类单字）。
 * 没有映射的象名原样写进描述，交给画面自行意会。
 */
export const BAZI_IMAGERY_SCENES: readonly BaziImageryScene[] = [
  { key: "storehouse", keywords: ["库房", "仓库", "库", "仓", "窖"], one: "a small stone-and-timber storehouse with warm amber light glowing from its open window", many: "{n} small storehouses with warm light in their windows" },
  { key: "house", keywords: ["屋", "房", "宅", "舍", "院", "家"], one: "a small quiet cottage with warm lamplight glowing inside", many: "{n} small cottages with warm lamplight" },
  { key: "tree", keywords: ["大树", "树", "木", "林"], one: "a large old tree with a broad, lush canopy", many: "{n} old trees with broad canopies" },
  { key: "mountain", keywords: ["青山", "山", "岳", "峰", "岭"], one: "a soft rounded mountain", many: "{n} soft rounded mountains" },
  { key: "fire", keywords: ["一团火", "火", "炉", "焰", "炎"], one: "a small softly glowing flame, like a quiet hearth fire", many: "{n} small softly glowing flames" },
  { key: "lamp", keywords: ["灯", "烛"], one: "a single paper lantern glowing softly", many: "{n} paper lanterns glowing softly" },
  { key: "lake", keywords: ["湖", "潭", "池"], one: "a still, mirror-like lake", many: "{n} still lakes" },
  { key: "sea", keywords: ["海", "洋"], one: "a calm distant sea", many: "a calm distant sea" },
  { key: "spring", keywords: ["泉", "井"], one: "a small clear spring welling from the rocks", many: "{n} small clear springs" },
  { key: "stream", keywords: ["溪", "河", "江", "川", "水"], one: "a gentle stream winding through the land", many: "{n} gentle streams" },
  { key: "metalware", keywords: ["金器", "刀", "剑", "刃", "斧", "钟", "鼎", "金"], one: "an ancient bronze blade resting quietly on a flat stone, catching a glint of light", many: "{n} ancient bronze vessels resting quietly on flat stones" },
  { key: "jade", keywords: ["玉台", "玉", "台"], one: "a low jade-green stone terrace by the water", many: "{n} low jade-green stone terraces" },
  { key: "bridge", keywords: ["桥"], one: "a small stone arch bridge", many: "{n} small stone arch bridges" },
  { key: "field", keywords: ["田", "地", "园", "圃"], one: "gentle terraced fields", many: "gentle terraced fields" },
  { key: "path", keywords: ["路", "道", "径"], one: "a narrow stone path", many: "{n} narrow stone paths" },
  { key: "gate", keywords: ["门"], one: "a simple wooden gate", many: "{n} simple wooden gates" },
  { key: "rock", keywords: ["石", "岩"], one: "a weathered rock", many: "{n} weathered rocks" },
  { key: "boat", keywords: ["舟", "船"], one: "a small empty wooden boat", many: "{n} small empty wooden boats" },
  { key: "cloud", keywords: ["云", "雾"], one: "drifting mist and soft clouds", many: "drifting mist and soft clouds" },
  { key: "moon", keywords: ["月"], one: "a pale moon low in the sky", many: "a pale moon low in the sky" },
  { key: "sun", keywords: ["日", "阳"], one: "a soft low sun with warm haze", many: "a soft low sun with warm haze" },
  { key: "flower", keywords: ["花", "莲", "荷"], one: "a few quiet blossoms", many: "a few quiet blossoms" },
];

const NUMERALS: Record<string, number> = { 一: 1, 两: 2, 二: 2, 双: 2, 三: 3, 四: 4, 五: 5, 六: 6 };
const NUMBER_WORDS = ["", "one", "two", "three", "four", "five", "six"];

/** 象名开头的数量词：「两座山」→ 2；「一棵树」→ 1；没有数量词 → 1 */
export function parseImageryCount(nameZh: string): number {
  const first = String(nameZh || "").trim().charAt(0);
  return NUMERALS[first] ?? 1;
}

export type BaziImageryElement = {
  nameZh: string;
  /** 命中的映射键；未命中为 undefined */
  key?: string;
  count: number;
  sceneEn: string;
};

/** 单张取象卡 → 景物（未命中映射：象名原样写进描述） */
export function imageryCardToScene(card: Pick<BaziImageryCard, "nameZh">): BaziImageryElement {
  const nameZh = String(card.nameZh || "").trim();
  const count = parseImageryCount(nameZh);
  const hit = BAZI_IMAGERY_SCENES.find((s) => s.keywords.some((k) => nameZh.includes(k)));
  if (!hit) {
    return { nameZh, count, sceneEn: `the symbolic motif 「${nameZh}」, painted as a natural element of the landscape (never as written characters)` };
  }
  const sceneEn = count > 1 && hit.many ? hit.many.replace("{n}", NUMBER_WORDS[count] || String(count)) : hit.one;
  return { nameZh, key: hit.key, count, sceneEn };
}

/** 五行 → 色调（与报告配色同一五行） */
export const BAZI_ELEMENT_TONE_EN: Record<BaziElementZh, string> = {
  木: "celadon and jade greens, fresh moss and young-leaf greens",
  火: "cinnabar vermilion accents with warm glowing light, soft sunset warmth",
  土: "ochre, camel and warm sand earth tones",
  金: "moon-white, pale silver and lotus-root pink tones, soft mauve dusk",
  水: "indigo and deep blue-grey ink tones, misty blue water",
};

/** 由出现的景物推出构图关系（树在两山之间、屋在树下、水在前景……）；只写画面里确实有的东西 */
export function composeImageryRelations(keys: ReadonlySet<string>): string[] {
  const has = (k: string) => keys.has(k);
  const dwelling = has("storehouse") ? "storehouse" : has("house") ? "cottage" : "";
  const water = has("lake") ? "lake" : has("stream") ? "stream" : has("sea") ? "sea" : has("spring") ? "spring" : "";
  const out: string[] = [];
  if (has("mountain") && has("tree")) out.push("the tree stands in the valley between the mountains, the mountains framing it on both sides in the middle distance");
  else if (has("mountain")) out.push("the mountains rise softly in the middle distance");
  if (dwelling && has("tree")) out.push(`the ${dwelling} sits beneath the tree, sheltered by its canopy`);
  else if (dwelling && has("mountain")) out.push(`the ${dwelling} sits at the foot of the mountains`);
  if (has("fire") && dwelling) out.push(`the warm glow of the fire is seen inside the ${dwelling}`);
  else if (has("fire") && has("jade")) out.push("the small flame rests on the jade terrace");
  else if (has("fire") && water) out.push(`the small flame glows near the ${water}, its light reflected softly`);
  if (has("metalware") && has("tree")) out.push("the bronze blade rests on a stone near the roots of the tree, calm and not threatening");
  if (has("jade") && water) out.push(`the jade terrace extends into the ${water}`);
  if (has("bridge") && water) out.push(`the stone bridge crosses the ${water}`);
  if (water) out.push(`the ${water} lies in the foreground, leading the eye into the scene`);
  if (has("lamp") && dwelling) out.push(`the lantern hangs by the door of the ${dwelling}`);
  if (has("field")) out.push("the terraced fields lie on the gentle slopes");
  return out;
}

/** 命主年轻（frame.cover.dawnOnly）时：色调里的黄昏字眼换成清晨 */
const DAWN_TONE_EN: Partial<Record<BaziElementZh, string>> = {
  火: "cinnabar vermilion accents with warm glowing light, soft sunrise warmth",
  金: "moon-white, pale silver and lotus-root pink tones, soft mauve dawn",
};
/** 命主年轻时：「日 / 阳」画成初升的朝阳 */
const DAWN_SUN_EN = "a soft rising morning sun just above the horizon with fresh dawn haze";
/** 黄昏类字眼（中文说明只供意会，年轻命主时换成清晨字眼再写进描述） */
const DUSK_WORDS_ZH = /夕阳|落日|黄昏|暮色|晚霞|残阳|斜阳|夕照|日落|傍晚|薄暮/g;
export const BAZI_DAWN_ONLY_LINE =
  "Time of day: early morning only — the first light of dawn, a gently rising sun, fresh morning glow and soft morning mist. Absolutely no sunset, no setting sun, no dusk, no evening twilight, no evening afterglow.";

/** 写实 / 都市 / 动画人物画风下，年轻命主的太阳画成高悬当空的骄阳（站长 2026-12-05：朝阳不贴地平线，免得像落日） */
export const BAZI_HIGH_SUN_LINE =
  "Time of day: bright daytime — a brilliant radiant sun high up in a deep clear blue sky with a few crisp white clouds, bright even daylight with short shadows. The sun is never near the horizon and never touches water or hills; absolutely no sunset, no sunrise glow on the horizon, no orange or red sky, no dusk.";

/** 画风（站长 2026-12-05：命主可自选）：每种画风的风格句；ink 为原有的水墨写意 */
const COVER_STYLE_LINES_EN: Record<Exclude<BaziCoverStyle, "ink">, string[]> = {
  photo: [
    "Style: a realistic fine-art landscape photograph — natural scenery, crisp detail, natural colors, gentle depth of field, a calm and elegant composition with open sky.",
    "Photographic realism, natural light, clean and uncluttered; not a painting, not an illustration.",
  ],
  city: [
    "Style: a realistic contemporary urban photograph — a modern city scene (riverside, plaza, glass-and-stone architecture, skyline in the distance), crisp detail, natural colors, a calm and elegant composition with open sky.",
    "Translate every scene element below into its modern urban counterpart (mountain as stone plaza or tall stone building, water as a broad bright river, tree as a street sapling, books as a library). Photographic realism; not a painting.",
  ],
  figure: [
    "Style: a high-quality stylized 3D animated film still (soft rounded stylized forms, warm cinematic shading, rich clean colors) set in a bright modern riverside city scene with open sky.",
    "Translate every scene element below into its modern urban counterpart (mountain as stone plaza or tall stone building, water as a broad bright river, tree as a street sapling, books as a library).",
  ],
};
const figureLineEn = (gender: "male" | "female" | undefined) =>
  `One person only: an original stylized animated young ${gender === "female" ? "woman, neat dark hair, simple elegant light blouse and long skirt or trousers" : "man, neat dark hair, crisp white shirt with sleeves rolled up and blue trousers"}, full-body, standing relaxed in the lower middle of the frame, head tilted up toward the light, arms open, joyful and at ease. An invented character — do not resemble any real person or any existing film character.`;

const MAX_CARDS_IN_PROMPT = 8;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/**
 * 纯函数：取象卡 + 配色五行 → 出图描述（英文为主，象名与说明保留中文供意会）。
 * 竖幅 2:3、东方写意水彩 / 工笔淡彩、留白、柔光；画面不得有任何文字、印章、人物面部。
 */
export function buildBaziCoverImagePrompt(frame: BaziReportFrame): string {
  const cards = (frame.imagery?.cards || []).filter((c) => String(c?.nameZh || "").trim()).slice(0, MAX_CARDS_IN_PROMPT);
  const dawn = frame.cover?.dawnOnly === true;
  const mood = (v: string) => (dawn ? v.replace(DUSK_WORDS_ZH, "晨光") : v);
  const elements = cards.map((c) => {
    const scene = imageryCardToScene(c);
    if (!dawn) return { card: c, scene };
    return { card: c, scene: { ...scene, nameZh: mood(scene.nameZh), sceneEn: scene.key === "sun" ? ((frame.cover?.style ?? "ink") === "ink" ? DAWN_SUN_EN : "a brilliant radiant sun high in the clear blue sky") : mood(scene.sceneEn) } };
  });
  const keys = new Set(elements.map((e) => e.scene.key).filter((k): k is string => !!k));
  const main = frame.palette?.element;
  const accent = frame.palette?.accentElement;
  const tone = (el: BaziElementZh) => (dawn && DAWN_TONE_EN[el]) || BAZI_ELEMENT_TONE_EN[el];
  const toneMain = main ? tone(main) : tone("金");
  const toneAccent = accent && accent !== main ? tone(accent) : "";
  const style: BaziCoverStyle = frame.cover?.style ?? "ink";
  const lines: string[] = style === "ink" ? [
    "A vertical 2:3 portrait painting (taller than wide).",
    "Style: Eastern freehand ink-wash watercolor (xieyi) with the delicate light-color refinement of gongbi painting — a quiet, elegant, small-scale shan-shui landscape vignette.",
    "Generous negative space and soft blank sky (liubai), soft diffused light, calm and serene, subtle rice-paper texture, refined and understated, not busy, not photographic.",
    `Color palette: ${toneMain}${toneAccent ? `; with gentle accents of ${toneAccent}` : ""}. Keep the whole painting harmonious with this palette.`,
  ] : [
    "A vertical 2:3 portrait image (taller than wide).",
    ...COVER_STYLE_LINES_EN[style],
    `Color accents: ${toneMain}${toneAccent ? `; with gentle accents of ${toneAccent}` : ""}. Keep the whole image harmonious with these accents.`,
  ];
  if (dawn) lines.push(style === "ink" ? BAZI_DAWN_ONLY_LINE : BAZI_HIGH_SUN_LINE);
  if (elements.length) {
    lines.push("", "Scene elements — every one of these must be clearly present:");
    elements.forEach(({ card, scene }, i) => {
      const meaning = mood([card.basisZh, card.textZh].map((s) => String(s || "").trim()).filter(Boolean).join("；"));
      lines.push(`${i + 1}. ${scene.sceneEn} (symbol 「${scene.nameZh}」${meaning ? ` — meaning, for mood only, never to be written: ${clip(meaning, 80)}` : ""})`);
    });
  } else {
    lines.push("", "Scene: two soft mountains, an old tree and a gentle stream.");
  }
  const relations = composeImageryRelations(keys);
  if (relations.length) lines.push("", `Composition: ${relations.join("; ")}.`);
  const keyLine = mood(String(frame.imagery?.keyLineZh || "").trim());
  if (keyLine) lines.push(`Overall feeling (for mood only, never to be written): ${clip(keyLine, 60)}`);
  lines.push(
    "",
    "Strict rules: absolutely no text of any kind — no Chinese characters, no letters, no numbers, no calligraphy, no poems, no seals or red stamps, no signature, no watermark, no frame or border.",
    style === "figure" ? figureLineEn(frame.cover?.figureGender) : "No people: no human figures, no human faces, no silhouettes of people. Landscape and objects only.",
  );
  return lines.join("\n");
}

// ─── 出图 ─────────────────────────────────────────────

type GenerateOptions = Parameters<typeof generateGptImage2FromRawEnglishPrompt>[0];

/** OpenAI 侧竖幅取现有白名单里的 2:3 一档；EvoLink 回落只认比例，入口给的竖幅是 9:16（封面按 2:3 框居中裁切）。 */
export const BAZI_COVER_OPENAI_SIZE = "1024x1536";
export const BAZI_COVER_ASPECT = "9:16" as const;
export const BAZI_COVER_EVOLINK_RESOLUTION = "2K" as const;
/** 同一 jobId 最多尝试出图次数（只有明确失败才会进入下一次；结果不明不重试，防重复付费） */
export const BAZI_COVER_MAX_ATTEMPTS = 2;
/** 已占号但无回执、未超此时长的尝试视为别处在跑 */
const BAZI_COVER_INFLIGHT_MS = 30 * 60_000;
/** 读时签名有效期 */
export const BAZI_COVER_SIGN_TTL_SECONDS = 7 * 24 * 3600;
const MAX_IMAGE_BYTES = 40 * 1024 * 1024;

export type BaziCoverImageDeps = {
  generate: (options: GenerateOptions) => Promise<string | null>;
  download: (url: string) => Promise<Buffer>;
  read: (objectName: string) => Promise<Buffer | null>;
  put: (objectName: string, buffer: Buffer, contentType: string) => Promise<void>;
  createIfAbsent: (objectName: string, buffer: Buffer, contentType: string) => Promise<{ created: boolean }>;
  sign: (objectName: string) => Promise<string>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  log: (line: string) => void;
};

let gcsModule: typeof import("../gcs") | undefined;
async function gcs() {
  gcsModule ??= await import("../gcs");
  return gcsModule;
}
function gcsNotFound(error: unknown) {
  return error instanceof Error && /^gcs_(?:stat|download)_failed:404(?:$|:)/.test(error.message);
}

const realDeps: BaziCoverImageDeps = {
  generate: async (options) => (await import("../proxyImageService")).generateGptImage2FromRawEnglishPrompt(options),
  download: async (url) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(90_000) });
    if (!res.ok) throw new Error(`cover_download_http_${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_IMAGE_BYTES) throw new Error("cover_download_too_large");
    return buf;
  },
  read: async (objectName) => {
    const g = await gcs();
    try {
      return (await g.downloadGcsObjectVersioned({ gcsUri: `gs://${g.getGcsBucketName()}/${objectName}` })).buffer;
    } catch (error) {
      if (gcsNotFound(error)) return null;
      throw error;
    }
  },
  put: async (objectName, buffer, contentType) => {
    await (await gcs()).uploadBufferToGcs({ objectName, buffer, contentType });
  },
  createIfAbsent: async (objectName, buffer, contentType) => ({
    created: (await (await gcs()).uploadBufferToGcsIfAbsent({ objectName, buffer, contentType })).created,
  }),
  // 签名是本地运算（HMAC / RSA），零网络
  sign: async (objectName) => {
    const g = await gcs();
    return g.signGcsObjectPathV4ReadUrl(g.getGcsBucketName(), objectName, BAZI_COVER_SIGN_TTL_SECONDS);
  },
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => Date.now(),
  log: (line) => console.log(line),
};

export type BaziCoverRecord = {
  version: 1;
  objectName: string;
  mimeType: "image/png" | "image/jpeg";
  sha256: string;
  bytes: number;
  width?: number;
  height?: number;
  attempt: number;
  createdAt: string;
};

const json = (v: unknown) => Buffer.from(JSON.stringify(v, null, 2));
function parseJson<T>(buf: Buffer | null): T | null {
  if (!buf) return null;
  try {
    return JSON.parse(buf.toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function baziCoverPrefix(userId: number, jobId: string) {
  return `${BAZI_DIAGNOSIS_ROOT}/${userId}/${jobId}`;
}

function sniffImage(buf: Buffer): { mime: "image/png" | "image/jpeg"; width?: number; height?: number } | null {
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47 && buf.toString("ascii", 12, 16) === "IHDR") {
    return { mime: "image/png", width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg" };
  return null;
}

/** 证据里只留地址的主机与路径（签名参数是限时凭据，不落盘） */
function redactUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}${u.pathname}`;
  } catch {
    return "(invalid-url)";
  }
}

function validIds(userId: number, jobId: string) {
  return Number.isSafeInteger(userId) && userId > 0 && BAZI_JOB_ID_RE.test(String(jobId || ""));
}

/** 读登记现签地址（无图返回 null；签名为本地运算）。供结果查询与 PDF 导出用，避免沿用过期链接。 */
export async function signBaziCoverImageUrl(userId: number, jobId: string, deps: Partial<BaziCoverImageDeps> = {}): Promise<string | null> {
  const d = { ...realDeps, ...deps };
  if (!validIds(userId, jobId)) return null;
  try {
    const record = parseJson<BaziCoverRecord>(await d.read(`${baziCoverPrefix(userId, jobId)}/cover.json`));
    return record?.objectName ? await d.sign(record.objectName) : null;
  } catch (error) {
    d.log(`[baziCover] sign_failed job=${jobId} ${error instanceof Error ? error.message.slice(0, 120) : "error"}`);
    return null;
  }
}

/** 读登记（PDF 缓存键用：按图片指纹而不是会变的签名地址） */
export async function readBaziCoverRecord(userId: number, jobId: string, deps: Partial<BaziCoverImageDeps> = {}): Promise<BaziCoverRecord | null> {
  const d = { ...realDeps, ...deps };
  if (!validIds(userId, jobId)) return null;
  return parseJson<BaziCoverRecord>(await d.read(`${baziCoverPrefix(userId, jobId)}/cover.json`));
}

const inflight = new Map<string, Promise<{ imageUrl: string } | null>>();

/** 仅测试用 */
export function resetBaziCoverRuntimeForTest() {
  inflight.clear();
}

/**
 * 生成（或取回）这一单的象意图。同一 jobId 已有图直接返回现签地址；同机并发共用一次；跨机靠条件创建占号。
 * 永不抛错：失败返回 null 并记日志。
 */
export async function generateBaziCoverImage(
  input: { jobId: string; userId: number; frame: BaziReportFrame },
  deps: Partial<BaziCoverImageDeps> = {},
): Promise<{ imageUrl: string } | null> {
  const d = { ...realDeps, ...deps };
  const { jobId, userId } = input;
  if (!validIds(userId, jobId)) {
    d.log(`[baziCover] invalid_ids job=${String(jobId).slice(0, 40)}`);
    return null;
  }
  const key = `${userId}/${jobId}`;
  const running = inflight.get(key);
  if (running) return running;
  const p = runCover(d, input).catch((error) => {
    d.log(`[baziCover] failed job=${jobId} user=${userId} ${error instanceof Error ? error.message.slice(0, 200) : "error"}`);
    return null;
  });
  inflight.set(key, p);
  try {
    return await p;
  } finally {
    inflight.delete(key);
  }
}

type AttemptRequest = { attempt: number; at: string };
type AttemptReceipt = { attempt: number; ok: boolean; unknown?: boolean };

async function runCover(d: BaziCoverImageDeps, input: { jobId: string; userId: number; frame: BaziReportFrame }): Promise<{ imageUrl: string } | null> {
  const { jobId, userId, frame } = input;
  const prefix = baziCoverPrefix(userId, jobId);

  // 已有图：直接现签返回，不重复出图
  const existing = parseJson<BaziCoverRecord>(await d.read(`${prefix}/cover.json`));
  if (existing?.objectName) return { imageUrl: await d.sign(existing.objectName) };

  // 找下一次可用的尝试号：明确失败才往后走；无回执且仍新 → 别处在跑；无回执且已久 / 结果不明 → 不再重买
  let attempt = 0;
  for (let n = 1; n <= BAZI_COVER_MAX_ATTEMPTS; n++) {
    const req = parseJson<AttemptRequest>(await d.read(`${prefix}/evidence/cover/attempt-${n}/request.json`));
    if (!req) {
      attempt = n;
      break;
    }
    const receipt = parseJson<AttemptReceipt>(await d.read(`${prefix}/evidence/cover/attempt-${n}/receipt.json`));
    if (!receipt) {
      const age = d.now() - Date.parse(req.at);
      d.log(`[baziCover] ${age < BAZI_COVER_INFLIGHT_MS ? "inflight_elsewhere" : "stale_attempt_no_receipt"} job=${jobId} attempt=${n}`);
      return null;
    }
    if (receipt.ok) {
      // 回执成功但登记缺失（登记写入失败）：不重买，留待人工核对
      d.log(`[baziCover] receipt_ok_without_record job=${jobId} attempt=${n}`);
      return null;
    }
    if (receipt.unknown) {
      d.log(`[baziCover] previous_attempt_unknown job=${jobId} attempt=${n}`);
      return null;
    }
  }
  if (!attempt) {
    d.log(`[baziCover] attempts_exhausted job=${jobId}`);
    return null;
  }

  const prompt = buildBaziCoverImagePrompt(frame);
  const flowLog: string[] = [];
  const captureError: NonNullable<GenerateOptions["captureError"]> = {};
  const options: GenerateOptions = {
    englishPrompt: prompt,
    aspectRatio: BAZI_COVER_ASPECT,
    gcsSubdir: "bazi-diagnosis-cover",
    flowLog,
    captureError,
    onImageText: "forbid",
    // 站长 2026-12-03 指定：封面象意图用 2.5 Sunburst、中画质（不传 imageModelVersion 即 2.5）。
    openaiImageVariant: BAZI_COVER_IMAGE_VARIANT,
    requireImageVariant: true,
    qualityOverride: BAZI_COVER_IMAGE_QUALITY,
    openaiSize: BAZI_COVER_OPENAI_SIZE,
    evolinkResolution: BAZI_COVER_EVOLINK_RESOLUTION,
    // 批量 lane：主路径轮询到底、不竞速不弃单（弃单 = 上游照扣再买一张）
    imageLane: "asset",
  };
  const attemptPrefix = `${prefix}/evidence/cover/attempt-${attempt}`;
  const { flowLog: _f, captureError: _c, ...optionsForEvidence } = options;
  const claimed = await d.createIfAbsent(
    `${attemptPrefix}/request.json`,
    json({ attempt, at: new Date(d.now()).toISOString(), jobId, userId, options: optionsForEvidence, cards: frame.imagery?.cards ?? [], palette: frame.palette }),
    "application/json",
  );
  if (!claimed.created) {
    d.log(`[baziCover] claim_lost job=${jobId} attempt=${attempt}`);
    return null;
  }

  const writeReceipt = (receipt: Record<string, unknown>) =>
    d.put(`${attemptPrefix}/receipt.json`, json({ attempt, at: new Date(d.now()).toISOString(), ...receipt, flowLog, captureError }), "application/json")
      .catch((error) => d.log(`[baziCover] receipt_write_failed job=${jobId} ${error instanceof Error ? error.name : "error"}`));

  let upstreamUrl: string | null;
  try {
    upstreamUrl = await d.generate(options);
  } catch (error) {
    // 入口在「可能已建单」时抛 kind=unknown：记为结果不明，之后不再重买
    const unknown = (error as { kind?: string })?.kind === "unknown";
    await writeReceipt({ ok: false, unknown, error: error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500) });
    d.log(`[baziCover] generate_threw job=${jobId} unknown=${unknown}`);
    return null;
  }
  if (!upstreamUrl) {
    await writeReceipt({ ok: false, error: String(captureError.message || "empty").slice(0, 500) });
    d.log(`[baziCover] generate_empty job=${jobId} attempt=${attempt}`);
    return null;
  }

  // 已出图（已付费）：之后任何失败都记为结果不明，避免下次再买一张
  try {
    // 下载落库偶发失败时原地重试（图已付费，不能因一次网络抖动丢掉）
    let buffer: Buffer | null = null;
    for (let i = 0; i < 3 && !buffer; i++) {
      try {
        buffer = await d.download(upstreamUrl);
      } catch (error) {
        if (i === 2) throw error;
        await d.sleep(2_000 * (i + 1));
      }
    }
    if (!buffer) throw new Error("cover_download_empty");
    const sniff = sniffImage(buffer);
    if (!sniff) throw new Error("cover_not_an_image");
    const objectName = `${prefix}/cover.${sniff.mime === "image/png" ? "png" : "jpg"}`;
    await d.createIfAbsent(objectName, buffer, sniff.mime);
    const record: BaziCoverRecord = {
      version: 1,
      objectName,
      mimeType: sniff.mime,
      sha256: createHash("sha256").update(buffer).digest("hex"),
      bytes: buffer.length,
      ...(sniff.width ? { width: sniff.width, height: sniff.height } : {}),
      attempt,
      createdAt: new Date(d.now()).toISOString(),
    };
    await d.put(`${prefix}/cover.json`, json(record), "application/json");
    await writeReceipt({ ok: true, upstream: redactUrl(upstreamUrl), image: record });
    d.log(`[baziCover] done job=${jobId} bytes=${record.bytes} sha=${record.sha256.slice(0, 12)}`);
    return { imageUrl: await d.sign(objectName) };
  } catch (error) {
    await writeReceipt({ ok: false, unknown: true, upstream: redactUrl(upstreamUrl), error: error instanceof Error ? error.message.slice(0, 500) : "error" });
    d.log(`[baziCover] mirror_failed job=${jobId} ${error instanceof Error ? error.message.slice(0, 120) : "error"}`);
    return null;
  }
}
