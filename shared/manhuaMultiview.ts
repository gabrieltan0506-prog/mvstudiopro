/**
 * 0916 多视角建模（PR-7）：定妆图 → 四张白底正交视角图 → Tripo H3.5 multiview-to-3d（2026-12-21 由 H3.1 升级，视角契约不变）。
 *
 * 纯函数层：视角枚举、改图提示词、视角集合稳定版本、签名 URL → gs:// 还原、草稿归一化。
 * 出图与提交都在客户端按既有付费入口走，这里不碰网络。
 */

export const MANHUA_MULTIVIEW_VIEWS = ["front", "left", "back", "right"] as const;
export type ManhuaMultiviewView = (typeof MANHUA_MULTIVIEW_VIEWS)[number];

export const MANHUA_MULTIVIEW_VIEW_LABEL_ZH: Record<ManhuaMultiviewView, string> = {
  front: "正面",
  left: "左侧",
  back: "背面",
  right: "右侧",
};

/** Tripo multiview-to-3d 的图片顺序固定：前/左/后/右 */
export const MANHUA_MULTIVIEW_ORDER: readonly ManhuaMultiviewView[] = MANHUA_MULTIVIEW_VIEWS;

export type ManhuaMultiviewDraftView = {
  view: ManhuaMultiviewView;
  /** 签名读链接（会过期），提交前若有 gs:// 由服务端重签 */
  url: string;
  gcsUri?: string;
  createdAt: number;
  /** 2026-12-21：正面直接沿用原定妆图（原图已是干净白底，不另改图、不计费）时为 "original" */
  origin?: "original";
};

export type ManhuaMultiviewDraft = {
  /** 派生自哪一版定妆图（与 evaluateManhuaAsset3dEligibility 的 sourceVersion 同口径） */
  sourceVersion: string;
  views: ManhuaMultiviewDraftView[];
  updatedAt: number;
};

const VIEW_HINT_ZH: Record<ManhuaMultiviewView, string> = {
  front: "正面视图：人物/生物正对镜头，双眼（或面部）朝向观众，左右对称站立",
  left: "左侧视图：人物/生物整体向画面左转 90 度，镜头拍到它的左侧身，侧脸朝画面左边",
  back: "背面视图：人物/生物背对镜头，只看到后脑、后背与尾部/衣摆",
  right: "右侧视图：人物/生物整体向画面右转 90 度，镜头拍到它的右侧身，侧脸朝画面右边",
};

/**
 * 四视角改图提示词：保持造型/配色/伤口/道具完全一致，只换朝向；
 * 白底、正交、全身入镜、无阴影无文字——Tripo 多视角对背景与透视很敏感（0916 探针实测）。
 */
export function buildManhuaMultiviewPrompt(view: ManhuaMultiviewView, labelZh?: string): string {
  const who = String(labelZh || "").trim();
  return [
    `把这张${who ? `「${who}」` : ""}定妆图改成${VIEW_HINT_ZH[view]}。`,
    "造型、比例、配色、服饰、道具、伤口、眼罩等所有特征与原图完全一致，不新增不删减。",
    "纯白背景，正交视角（无透视畸变），全身完整入镜居中，四肢不遮挡身体轮廓，均匀柔光，无投影，无文字无水印。",
  ].join("");
}

/** 签名读链接 → gs://；不是 GCS 对象链接就返回空串（提交时省略 gs://，服务端按 https 直用） */
export function gsUriFromSignedGcsUrl(url: string): string {
  try {
    const u = new URL(String(url || ""));
    if (u.protocol !== "https:") return "";
    let bucket = "";
    let object = "";
    if (u.hostname === "storage.googleapis.com") {
      const parts = u.pathname.replace(/^\/+/, "").split("/");
      bucket = parts.shift() || "";
      object = parts.join("/");
    } else if (/^[a-z0-9._-]+\.storage\.googleapis\.com$/i.test(u.hostname)) {
      bucket = u.hostname.replace(/\.storage\.googleapis\.com$/i, "");
      object = u.pathname.replace(/^\/+/, "");
    } else {
      return "";
    }
    if (!bucket || !object) return "";
    return `gs://${bucket}/${decodeURIComponent(object)}`;
  } catch {
    return "";
  }
}

/**
 * 定妆图版本身份：同一 GCS 对象的签名 https（路径式／子域式）归一为 gs://，签名轮换或事后补记 gcsUri 不算换图；
 * 其他地址原样严格比较——查询串可能就是图的身份，不能去掉。人物 3D 与四视角草稿共用这一口径。
 */
export function manhuaSourceVersionIdentity(version: string | null | undefined): string {
  const v = String(version || "").trim();
  if (/^gs:\/\//i.test(v)) return v;
  return gsUriFromSignedGcsUrl(v) || v;
}

/** 视角图的稳定身份：优先 gs://，否则去掉查询串的 https（签名轮换不改身份） */
export function manhuaMultiviewImageIdentity(view: Pick<ManhuaMultiviewDraftView, "url" | "gcsUri">): string {
  const gs = String(view.gcsUri || "").trim();
  if (/^gs:\/\//i.test(gs)) return gs;
  const derived = gsUriFromSignedGcsUrl(view.url);
  if (derived) return derived;
  try {
    const u = new URL(String(view.url || ""));
    u.search = "";
    u.hash = "";
    return u.toString();
  } catch {
    return String(view.url || "").trim();
  }
}

function fnv1a(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/**
 * 视角集合版本（进服务端幂等摘要，≤4096 字）：按前/左/后/右顺序拼身份；
 * 同一组图换签名不变，任一张重出即变。
 */
export function computeManhuaMultiviewVersion(views: readonly ManhuaMultiviewDraftView[]): string {
  const ordered = orderManhuaMultiviewViews(views);
  const identity = ordered.map((v) => `${v.view}=${manhuaMultiviewImageIdentity(v)}`).join("|");
  const full = `mv1:${identity}`;
  if (full.length <= 4_000) return full;
  return `mv1h:${fnv1a(identity)}:${ordered.length}`;
}

/** 去重并按 Tripo 顺序排：同一视角保留最新一张 */
export function orderManhuaMultiviewViews(views: readonly ManhuaMultiviewDraftView[]): ManhuaMultiviewDraftView[] {
  const latest = new Map<ManhuaMultiviewView, ManhuaMultiviewDraftView>();
  for (const v of views) {
    const prev = latest.get(v.view);
    if (!prev || v.createdAt >= prev.createdAt) latest.set(v.view, v);
  }
  return MANHUA_MULTIVIEW_ORDER.flatMap((view) => {
    const hit = latest.get(view);
    return hit ? [hit] : [];
  });
}

export type ManhuaMultiviewReadiness =
  | { ready: true; views: ManhuaMultiviewDraftView[]; version: string }
  | { ready: false; reasonZh: string; missing: ManhuaMultiviewView[] };

/** 提交门槛：正面必有，总数 2–4；缺的视角列出来给 UI 补出 */
export function evaluateManhuaMultiviewReadiness(
  draft: ManhuaMultiviewDraft | null | undefined,
  sourceVersion: string,
): ManhuaMultiviewReadiness {
  const missingAll = [...MANHUA_MULTIVIEW_VIEWS];
  if (!draft) return { ready: false, reasonZh: "还没有四视角图", missing: missingAll };
  if (manhuaSourceVersionIdentity(draft.sourceVersion) !== manhuaSourceVersionIdentity(sourceVersion)) {
    return { ready: false, reasonZh: "定妆图已换，四视角图需按新图重出", missing: missingAll };
  }
  const ordered = orderManhuaMultiviewViews(draft.views);
  const have = new Set(ordered.map((v) => v.view));
  const missing = MANHUA_MULTIVIEW_VIEWS.filter((v) => !have.has(v));
  if (!have.has("front")) return { ready: false, reasonZh: "缺正面视图（Tripo 必填）", missing };
  if (ordered.length < 2) return { ready: false, reasonZh: "至少要正面加一张侧/背视图", missing };
  return { ready: true, views: ordered, version: computeManhuaMultiviewVersion(ordered) };
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/** 存稿归一化：只收合法视角 + https；坏项丢弃，整体为空则不存 */
export function normalizeManhuaMultiviewDraft(raw: unknown): ManhuaMultiviewDraft | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Partial<ManhuaMultiviewDraft>;
  const sourceVersion = String(o.sourceVersion || "").trim().slice(0, 4_096);
  if (!sourceVersion || !Array.isArray(o.views)) return undefined;
  const views: ManhuaMultiviewDraftView[] = [];
  for (const item of o.views) {
    if (!item || typeof item !== "object") continue;
    const v = item as Partial<ManhuaMultiviewDraftView>;
    const view = String(v.view || "") as ManhuaMultiviewView;
    const url = String(v.url || "").trim();
    if (!MANHUA_MULTIVIEW_VIEWS.includes(view) || !isHttpsUrl(url)) continue;
    const gcsUri = /^gs:\/\//i.test(String(v.gcsUri || "")) ? String(v.gcsUri).trim() : undefined;
    const createdAt = Number(v.createdAt);
    views.push({
      view,
      url,
      ...(gcsUri ? { gcsUri } : {}),
      createdAt: Number.isFinite(createdAt) ? createdAt : 0,
      ...(v.origin === "original" && view === "front" ? { origin: "original" as const } : {}),
    });
  }
  if (!views.length) return undefined;
  const updatedAt = Number(o.updatedAt);
  return { sourceVersion, views: orderManhuaMultiviewViews(views), updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0 };
}

/** 合并一张新出的视角图：定妆图同版则覆盖同视角、保留其余；换版则整组重来 */
export function mergeManhuaMultiviewDraft(
  existing: ManhuaMultiviewDraft | null | undefined,
  sourceVersion: string,
  produced: ManhuaMultiviewDraftView,
  now = Date.now(),
): ManhuaMultiviewDraft {
  const keep = existing && manhuaSourceVersionIdentity(existing.sourceVersion) === manhuaSourceVersionIdentity(sourceVersion) ? existing.views.filter((v) => v.view !== produced.view) : [];
  return { sourceVersion, views: orderManhuaMultiviewViews([...keep, produced]), updatedAt: now };
}

/* ---------------- 2026-12-21：正面视角沿用原定妆图（站长裁定「改。重新出图」的落地口径） ----------------
 * 原定妆图本身已是干净的纯白/近白底 → 直接拿原图当正面视角，少一次付费改图；
 * 否则（有场景、渐变、彩底、透明底，或检测不了）照旧改出白底正面图。
 * 视角集合版本（computeManhuaMultiviewVersion）按视角图身份算：原图与改出的正面图是不同对象，版本自然不同。
 */

/** 边框取样带宽：取图像短边的 4%（至少 2 像素）——足够避开 JPEG 边缘噪声，又不至于深入人物轮廓 */
export const MULTIVIEW_BORDER_BAND_FRACTION = 0.04;
/** 认作“白底像素”的最低亮度（0–255，Rec.601 亮度）：220 ≈ 浅灰以上 */
export const MULTIVIEW_WHITE_PIXEL_MIN_LUMA = 220;
/** 边框里非白底像素（含脚、衣摆、阴影压边）最多占 3%：全身图双脚常落在底边，给少量余量，再多就是有场景/投影 */
export const MULTIVIEW_MAX_NON_WHITE_FRACTION = 0.03;
/** 白底像素平均亮度须 ≥ 240：排除浅灰底、米色底 */
export const MULTIVIEW_MIN_BACKGROUND_MEAN_LUMA = 240;
/** 白底像素亮度标准差 ≤ 6：排除渐变、纸纹、暗角 */
export const MULTIVIEW_MAX_BACKGROUND_LUMA_STD = 6;
/** 白底像素平均色度（max(RGB) − min(RGB)）≤ 10：排除淡彩底 */
export const MULTIVIEW_MAX_BACKGROUND_MEAN_CHROMA = 10;
/** 透明度低于此值的像素一律算非白底（透明底交给改图重出，不赌上游怎么处理 alpha） */
export const MULTIVIEW_MIN_OPAQUE_ALPHA = 250;

export type ManhuaPlainBackgroundVerdict = {
  plainWhite: boolean;
  sampled: number;
  nonWhiteFraction: number;
  backgroundMeanLuma: number;
  backgroundLumaStd: number;
  backgroundMeanChroma: number;
};

/** 纯函数：RGBA 像素（行优先）→ 边框带是否为干净白底。像素为空 / 尺寸不符时判否（宁可重出） */
export function evaluateManhuaPlainWhiteBorder(
  rgba: ArrayLike<number>,
  width: number,
  height: number,
): ManhuaPlainBackgroundVerdict {
  const fail: ManhuaPlainBackgroundVerdict = {
    plainWhite: false, sampled: 0, nonWhiteFraction: 1, backgroundMeanLuma: 0, backgroundLumaStd: 0, backgroundMeanChroma: 0,
  };
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 8 || height < 8 || rgba.length < width * height * 4) return fail;
  const band = Math.max(2, Math.round(Math.min(width, height) * MULTIVIEW_BORDER_BAND_FRACTION));
  let sampled = 0, nonWhite = 0, whiteCount = 0, sum = 0, sumSq = 0, chromaSum = 0;
  for (let y = 0; y < height; y += 1) {
    const edgeRow = y < band || y >= height - band;
    for (let x = 0; x < width; x += 1) {
      if (!edgeRow && x >= band && x < width - band) continue;
      const i = (y * width + x) * 4;
      const r = Number(rgba[i]), g = Number(rgba[i + 1]), b = Number(rgba[i + 2]), a = Number(rgba[i + 3]);
      sampled += 1;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      if (!(a >= MULTIVIEW_MIN_OPAQUE_ALPHA) || !(luma >= MULTIVIEW_WHITE_PIXEL_MIN_LUMA)) {
        nonWhite += 1;
        continue;
      }
      whiteCount += 1;
      sum += luma;
      sumSq += luma * luma;
      chromaSum += Math.max(r, g, b) - Math.min(r, g, b);
    }
  }
  if (!sampled || !whiteCount) return { ...fail, sampled };
  const mean = sum / whiteCount;
  const std = Math.sqrt(Math.max(0, sumSq / whiteCount - mean * mean));
  const chroma = chromaSum / whiteCount;
  const nonWhiteFraction = nonWhite / sampled;
  return {
    plainWhite:
      nonWhiteFraction <= MULTIVIEW_MAX_NON_WHITE_FRACTION &&
      mean >= MULTIVIEW_MIN_BACKGROUND_MEAN_LUMA &&
      std <= MULTIVIEW_MAX_BACKGROUND_LUMA_STD &&
      chroma <= MULTIVIEW_MAX_BACKGROUND_MEAN_CHROMA,
    sampled,
    nonWhiteFraction,
    backgroundMeanLuma: mean,
    backgroundLumaStd: std,
    backgroundMeanChroma: chroma,
  };
}

/**
 * 这次出图要不要检测原图、沿用原图当正面：
 * - 本次目标不含正面 → 不涉及；
 * - 用户对**已有**正面点「重出这张」（显式只出正面且草稿里已有正面）→ 明确要改图，照付费重出（沿用原图的逃生口）；
 * - 其他含正面的情况（出整组 / 补齐缺的 / 补出缺的正面）→ 先检测，白底就沿用。
 */
export function shouldTryReuseOriginalFront(input: {
  targets: readonly ManhuaMultiviewView[];
  explicitViews: boolean;
  hasCurrentFront: boolean;
}): boolean {
  if (!input.targets.includes("front")) return false;
  if (input.explicitViews && input.targets.length === 1 && input.hasCurrentFront) return false;
  return true;
}

/** 检测结果 → 正面来源；null（CORS、解码失败等检测不了）一律重出 */
export function decideManhuaMultiviewFrontSource(
  verdict: Pick<ManhuaPlainBackgroundVerdict, "plainWhite"> | null | undefined,
): "reuse_original" | "generate" {
  return verdict?.plainWhite === true ? "reuse_original" : "generate";
}

/** 实际要付费改图的视角（沿用原图时去掉正面） */
export function manhuaMultiviewPaidTargets(
  targets: readonly ManhuaMultiviewView[],
  frontSource: "reuse_original" | "generate",
): ManhuaMultiviewView[] {
  return targets.filter((view) => !(view === "front" && frontSource === "reuse_original"));
}

/** 原定妆图 → 正面视角草稿项（不改图、不计费）；gs:// 优先取资产自身记录，其次从签名链接还原 */
export function originalFrontDraftView(input: { url: string; gcsUri?: string }, now = Date.now()): ManhuaMultiviewDraftView {
  const gs = /^gs:\/\//i.test(String(input.gcsUri || "")) ? String(input.gcsUri).trim() : gsUriFromSignedGcsUrl(input.url);
  return { view: "front", url: input.url, ...(gs ? { gcsUri: gs } : {}), createdAt: now, origin: "original" };
}
