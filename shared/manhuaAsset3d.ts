import { manhuaSourceVersionIdentity } from "./manhuaMultiview";
import { trustedModelHeightM } from "./manhuaModelHeight";

/**
 * 3D 模型来源图身份：同一 GCS 对象的签名 https 转成 gs://（签名轮换不算换图）；
 * 其他地址原样严格比较——查询串可能就是图的身份，不能去掉。与四视角草稿同一口径（manhuaSourceVersionIdentity）。
 */
export function manhuaAsset3dSourceIdentity(version: string | null | undefined): string {
  return manhuaSourceVersionIdentity(version);
}

export const MANHUA_ASSET_3D_STATUSES = [
  "queued",
  "running",
  "succeeded",
  "failed",
  "reconcile_manual",
] as const;

export type ManhuaAsset3dStatus = (typeof MANHUA_ASSET_3D_STATUSES)[number];

/** 人物参考图派生的可选 3D 资产；GLB 长期身份以 gs:// 为准，HTTPS 只用于当前预览。 */
export type ManhuaAsset3dRef = {
  status: ManhuaAsset3dStatus;
  taskId: string;
  /** 原建模资产身份；跨段复用时不能替换为新段落编号。 */
  assetRef?: string;
  sourceImageUrl: string;
  sourceVersion: string;
  predictionId?: string;
  glbGcsUri?: string;
  glbUrl?: string;
  /** 2026-12-21：模型实际高度（米，建模时按真实尺寸输出才有）；舞台/绑骨/预演按它摆人，缺省退回 1.7 米 */
  glbHeightM?: number;
  errorZh?: string;
  updatedAt: number;
};

export type ManhuaAsset3dCandidate = {
  role?: string;
  reviewStatus?: string;
  url?: string;
  gcsUri?: string;
  claimedAnchorIds?: readonly string[];
  claimedAnchorNamesZh?: readonly string[];
  model3d?: ManhuaAsset3dRef;
};

export type ManhuaAsset3dEligibility = {
  eligible: boolean;
  reasonZh?: string;
  sourceVersion: string;
  /** 仅当 3D 结果确由当前这张图派生时才允许预览，避免换图后继续展示旧模型。 */
  currentModel3d?: ManhuaAsset3dRef;
};

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * 3D 是人物当前图的可选辅助层：必须已确认、且明确只认领一个角色。
 * 未认领的手动人物图仍可用；只有显式出现多个角色认领时才拒绝，避免误伤旧草稿。
 */
export function evaluateManhuaAsset3dEligibility(
  input: ManhuaAsset3dCandidate
): ManhuaAsset3dEligibility {
  const sourceImageUrl = String(input.url || "").trim();
  const sourceVersion = String(input.gcsUri || "").trim() || sourceImageUrl;
  if (input.role !== "character") {
    return { eligible: false, reasonZh: "只支持人物参考图", sourceVersion };
  }
  if (input.reviewStatus !== "accepted" && input.reviewStatus !== "converted") {
    return {
      eligible: false,
      reasonZh: "请先确认或标准化这张人物参考图",
      sourceVersion,
    };
  }
  if (!isHttpsUrl(sourceImageUrl)) {
    return { eligible: false, reasonZh: "人物参考图地址不可用", sourceVersion };
  }
  const anchorIds = new Set(
    (input.claimedAnchorIds || [])
      .map(value => String(value || "").trim())
      .filter(Boolean)
  );
  const anchorNames = new Set(
    (input.claimedAnchorNamesZh || [])
      .map(value => String(value || "").trim())
      .filter(Boolean)
  );
  if (anchorIds.size > 1 || (anchorIds.size === 0 && anchorNames.size > 1)) {
    return {
      eligible: false,
      reasonZh: "一张图只能对应一个角色后再建立 3D 参考",
      sourceVersion,
    };
  }
  // 同一张图的 gs:// 与签名 https 视为同一版本；只按字符串比较会把旧任务的成功模型当成过期丢掉
  const currentModel3d =
    input.model3d && manhuaAsset3dSourceIdentity(input.model3d.sourceVersion) === manhuaAsset3dSourceIdentity(sourceVersion) ? input.model3d : undefined;
  return { eligible: true, sourceVersion, currentModel3d };
}

export function normalizeManhuaAsset3dRef(
  raw: unknown
): ManhuaAsset3dRef | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const input = raw as Partial<ManhuaAsset3dRef>;
  const status = String(input.status || "") as ManhuaAsset3dStatus;
  const taskId = String(input.taskId || "")
    .trim()
    .slice(0, 100);
  const sourceImageUrl = String(input.sourceImageUrl || "").trim();
  const sourceVersion = String(input.sourceVersion || "")
    .trim()
    .slice(0, 4_096);
  if (
    !MANHUA_ASSET_3D_STATUSES.includes(status) ||
    !taskId ||
    !sourceVersion ||
    !isHttpsUrl(sourceImageUrl)
  ) {
    return undefined;
  }

  const predictionId =
    String(input.predictionId || "")
      .trim()
      .slice(0, 160) || undefined;
  const glbGcsUriRaw = String(input.glbGcsUri || "").trim();
  const glbUrlRaw = String(input.glbUrl || "").trim();
  const glbGcsUri = /^gs:\/\//i.test(glbGcsUriRaw) ? glbGcsUriRaw : undefined;
  const glbUrl = isHttpsUrl(glbUrlRaw) ? glbUrlRaw : undefined;
  const updatedAt = Math.max(0, Math.floor(Number(input.updatedAt) || 0));

  // 成功态只把长期 gs:// 身份作为硬条件。签名 URL 续签可瞬时失败；此时保留
  // taskId + glbGcsUri，客户端才能稍后通过 getStatus 重试续签，而不是丢掉整项任务。
  if (status === "succeeded" && !glbGcsUri) return undefined;

  return {
    status,
    taskId,
    ...(typeof input.assetRef === "string" && input.assetRef.trim() ? { assetRef: input.assetRef.trim().slice(0, 160) } : {}),
    sourceImageUrl,
    sourceVersion,
    predictionId,
    glbGcsUri,
    glbUrl,
    ...(trustedModelHeightM(input.glbHeightM) === undefined ? {} : { glbHeightM: trustedModelHeightM(input.glbHeightM) }),
    errorZh:
      String(input.errorZh || "")
        .trim()
        .slice(0, 160) || undefined,
    updatedAt,
  };
}
