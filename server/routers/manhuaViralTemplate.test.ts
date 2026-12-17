/**
 * 隐私关键路由测试（审查返工 [9]，2026-08-15）：
 * 公开面 7 字段白名单 / 私有面鉴权矩阵 / 无码卡隐藏 / 序列化零泄漏。
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../_core/context";
import { isNativeVideoLearnedTemplate, type ManhuaViralTemplateCard, type ManhuaViralTemplateListItem } from "../../shared/manhuaViralTemplateBank";

const secretCard = {
  id: "tpl_series_deadbeef0001",
  nameZh: "某爆款剧真名节奏",
  laneZh: "爽文逆袭",
  summaryZh: "内部摘要SECRET_SUMMARY",
  hook3sZh: "内部钩子SECRET_HOOK",
  storyStructure: {
    corePromiseZh: "故事承诺SECRET_STORY",
    conflictEngineZh: "冲突引擎SECRET_CONFLICT",
    relationshipEngineZh: "关系引擎SECRET_RELATION",
    episodeProgressionZh: ["推进规律SECRET_PROGRESS"],
    variationRulesZh: ["变化规则SECRET_VARIATION"],
  },
  beatGrid: [
    { atSec: 0, conflictZh: "冲突SECRET_BEAT", visualZh: "画面SECRET_VISUAL" },
    { atSec: 3, conflictZh: "冲突2", visualZh: "画面2" },
  ],
  evidenceFrames: [{
    atSec: 3,
    kindZh: "剧情",
    noteZh: "秘密原帧",
    objectName: `manhua-template-learn/native-frames/secret/ep001/30ds-${"a".repeat(24)}.jpg`,
    mimeType: "image/jpeg",
    bytes: 10,
    sha256: "a".repeat(64),
  }],
  scenePoolHints: ["场景SECRET_SCENE"],
  castShape: { leadDesireZh: "欲望SECRET", pressureZh: "压力SECRET" },
  densityHints: { minBodyChars: 280, minDialogueLines: 12, minLocationHits: 2 },
  sourceRefs: [{ url: "https://douyin.example/SECRET_URL", fetchedAt: "2026-08-01" }],
  status: "approved",
  publicCode: "A7F2",
  provenance: {
    proposalPolish: { provider: "SECRET_PROVIDER", model: "m", attempted: true, success: true },
  },
  privateFutureField: "SECRET_FUTURE",
} as unknown as ManhuaViralTemplateCard;

const noCodeCard = {
  ...secretCard,
  id: "tpl_series_nocode000002",
  nameZh: "无码剧真名SECRET_NOCODE",
  publicCode: undefined,
} as unknown as ManhuaViralTemplateCard;

const revisionCard = {
  ...secretCard,
  id: "tpl_revision_owner0001",
  status: "proposed",
  publicCode: undefined,
  revision: {
    parentTemplateId: secretCard.id,
    requestId: "request_owner_1234",
    model: "glm_53_high",
    modelName: "z-ai/glm-5.3",
    reasoningEffort: "high",
    promptZh: "强化钩子。",
    changedFields: ["hook3sZh"],
    reasons: [{ field: "hook3sZh", reasonZh: "强化前三秒。" }],
    createdByUserId: 7,
    createdAt: "2026-08-17T00:00:00.000Z",
  },
} as unknown as ManhuaViralTemplateCard;

const partialNativeCard = {
  ...secretCard,
  id: "tpl_native_seriesabc_ep001",
  nameZh: "第一集分段精读",
  status: "proposed",
  publicCode: undefined,
  revision: undefined,
  provenance: {
    nativeVideoDeepRead: {
      model: "qwen3.8-max",
      attemptedSegments: 4,
      successSegments: 1,
      completedSegmentIndexes: [0],
      assemblyComplete: false,
      shotCount: 31,
      droppedCount: 0,
      truncated: false,
      usingPlanQuota: true,
      costCny: 12.34,
      sourceDigest: "PRIVATE_SOURCE_DIGEST",
      snapshotSha256: "PRIVATE_SNAPSHOT_SHA256",
    },
  },
} as unknown as ManhuaViralTemplateCard;

let proposalForRouter: ManhuaViralTemplateCard | null = revisionCard;

vi.mock("../services/manhuaViralTemplateStore", () => ({
  listMergedApprovedManhuaViralTemplatesGrouped: vi.fn(async () => [
    { laneZh: "爽文逆袭", items: [secretCard, noCodeCard] },
  ]),
  listGcsManhuaViralProposals: vi.fn(async () => [revisionCard]),
  listGcsManhuaViralApproved: vi.fn(async () => [secretCard]),
  // 生命周期判断改用严格全量（宽松版只读 80 张、失败返回 []）
  listGcsManhuaViralApprovedStrict: vi.fn(async () => [secretCard]),
  // 体检候选也改严格：读不到就抛，不能把「暂时读不到精读卡」显示成「建议重学」
  listGcsManhuaViralProposalsStrict: vi.fn(async () => [revisionCard]),
  // 归档索引独立返回：恢复入口不再依赖 approved 行存在
  listArchivedManhuaViralTemplateIndex: vi.fn(async () => []),
  listArchivedManhuaViralTemplateVersions: vi.fn(async () => []),
  restoreArchivedManhuaViralTemplate: vi.fn(async () => secretCard),
  archiveApprovedManhuaViralTemplate: vi.fn(async () => secretCard),
  getGcsManhuaViralApproved: vi.fn(async () => secretCard),
  getGcsManhuaViralApprovedForDisplay: vi.fn(async () => secretCard),
  getGcsManhuaViralProposal: vi.fn(async () => proposalForRouter),
  saveManhuaViralTemplateRevisionProposal: vi.fn(async (card: ManhuaViralTemplateCard) => card),
  approveManhuaViralTemplate: vi.fn(async () => secretCard),
}));

vi.mock("../services/gcs", () => ({
  getGcsBucketName: () => "test-bucket",
  signGcsObjectPathV4ReadUrl: (bucket: string, objectName: string, expiresSeconds: number) =>
    `https://signed.example/${bucket}/${objectName}?expires=${expiresSeconds}`,
}));
vi.mock("../services/manhuaViralTemplateCopy", () => ({
  MANHUA_VIRAL_TEMPLATE_COPY: {
    tpl_series_deadbeef0001: { featureZh: "特色文案A", introZh: "简介文案B" },
  },
}));
vi.mock("../services/manhuaViralTemplateOptimize", () => ({
  MANHUA_VIRAL_TEMPLATE_OPTIMIZE_MODELS: [
    { id: "terra_high", labelZh: "GPT-5.6 Terra · High", reasoningEffort: "high" },
  ],
  optimizeApprovedManhuaViralTemplate: vi.fn(async () => ({
    original: secretCard,
    proposal: revisionCard,
    changedFields: ["hook3sZh"],
    reasons: [{ field: "hook3sZh", reasonZh: "强化前三秒。" }],
  })),
}));
/**
 * access-policy 在模块加载时固化 SUPERVISOR_SECRET，故涉 token 的用例必须
 * 先 stubEnv 再 resetModules 后动态导入路由（store/copy 的 vi.mock 会随重评估复用）。
 */
async function loadRouter() {
  vi.resetModules();
  const mod = await import("./manhuaViralTemplate");
  return mod.manhuaViralTemplateRouter;
}

function makeCtx(
  role: "user" | "admin" | "supervisor",
  supervisorSession?: TrpcContext["supervisorSession"],
  openId = "t",
): TrpcContext {
  return {
    user: {
      id: 7,
      openId,
      email: "t@example.com",
      name: "T",
      loginMethod: "manus",
      role,
      credits: 0,
      roleTag: "normal",
      contactWechat: null,
      contactPhone: null,
      verifyStatus: "none",
      enterpriseTrialPaid: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    } as NonNullable<TrpcContext["user"]>,
    supervisorSession,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => {} } as unknown as TrpcContext["res"],
    clientDisconnected: new AbortController().signal,
  };
}

beforeEach(() => {
  vi.unstubAllEnvs();
  proposalForRouter = revisionCard;
});

describe("listApprovedPublic：普通用户只拿匿名功能卡", () => {
  it("字段白名单与手法索引白名单 + 序列化零泄漏（含未来私密字段）", async () => {
    const caller = (await loadRouter()).createCaller(makeCtx("user"));
    const out = await caller.listApprovedPublic();
    expect(out.groups).toHaveLength(1);
    const items = out.groups[0]!.items;
    // 无码卡必须被隐藏（fail-closed）
    expect(items).toHaveLength(1);
    const card = items[0]!;
    expect(Object.keys(card).sort()).toEqual(
      ["beatCount", "classificationTagsZh", "craft", "densityLevel", "featureZh", "introZh", "laneZh", "nameZh", "publicId"].sort(),
    );
    const wire = JSON.stringify(out);
    for (const leak of [
      "tpl_series",
      "真名",
      "SECRET_SUMMARY",
      "SECRET_HOOK",
      "SECRET_BEAT",
      "SECRET_VISUAL",
      "SECRET_SCENE",
      "SECRET_STORY",
      "SECRET_CONFLICT",
      "SECRET_RELATION",
      "SECRET_PROGRESS",
      "SECRET_VARIATION",
      "SECRET_URL",
      "SECRET_PROVIDER",
      "SECRET_FUTURE",
      "SECRET_NOCODE",
      "sourceRefs",
      "provenance",
    ]) {
      expect(wire).not.toContain(leak);
    }
    expect(card.publicId).toBe("mt_a7f2");
    expect(card.nameZh).toBe("爽文逆袭·创作模板 A7F2");
    expect(card.featureZh).toBe("特色文案A");
  });

  it("配置 HMAC 密钥后，无码卡以稳定匿名句柄公开且仍不泄漏内部字段", async () => {
    vi.stubEnv("MANHUA_TEMPLATE_PUBLIC_ID_SECRET", "template-public-test-secret");
    const caller = (await loadRouter()).createCaller(makeCtx("user"));
    const out = await caller.listApprovedPublic();
    const items = out.groups[0]!.items;
    expect(items).toHaveLength(2);
    const fallback = items.find((item) => item.publicId !== "mt_a7f2");
    expect(fallback?.publicId).toMatch(/^mt_[a-f0-9]{16}$/);
    expect(JSON.stringify(fallback)).not.toContain("tpl_series_nocode");
    expect(JSON.stringify(fallback)).not.toContain("SECRET_NOCODE");
  });
});

describe("listApprovedPrivate：owner-only 鉴权矩阵", () => {
  it("普通用户（无监管会话）必须 FORBIDDEN", async () => {
    const caller = (await loadRouter()).createCaller(makeCtx("user"));
    await expect(caller.listApprovedPrivate()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("绑定其他账号的监管会话仍 FORBIDDEN", async () => {
    const caller = (await loadRouter()).createCaller(makeCtx("user", {
      userId: 8,
      expiresAt: Date.now() + 60_000,
    }));
    await expect(caller.listApprovedPrivate()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("其他 admin/supervisor 角色也不能读取全量", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const router = await loadRouter();
    await expect(router.createCaller(makeCtx("admin", undefined, "other-admin")).listApprovedPrivate())
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(router.createCaller(makeCtx("supervisor", undefined, "other-supervisor")).listApprovedPrivate())
      .rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("监管会话不能替代 owner 身份", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const caller = (await loadRouter()).createCaller(makeCtx("user", {
      userId: 7,
      expiresAt: Date.now() + 60_000,
    }, "other-user"));
    await expect(caller.listApprovedPrivate()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("OWNER_OPEN_ID 本人可读完整模板和原始 GCS 清单", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const caller = (await loadRouter()).createCaller(makeCtx("user", undefined, "owner-open-id"));
    expect(JSON.stringify(await caller.listApprovedPrivate())).toContain("某爆款剧真名节奏");
    expect(JSON.stringify(await caller.listApprovedGcsOnly())).toContain("某爆款剧真名节奏");
  });

  it("列表只下发列表用得到的字段，整卡的重字段不随列表下发", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const caller = (await loadRouter()).createCaller(makeCtx("user", undefined, "owner-open-id"));
    const listed = JSON.stringify(await caller.listApprovedPrivate({ compact: true }));

    // 列表要用的：卡名与一句话用途照常下发
    expect(listed).toContain("某爆款剧真名节奏");
    expect(listed).toContain("SECRET_SUMMARY");

    // 列表用不到的重字段：逐个确认没跟着走
    for (const marker of [
      "SECRET_HOOK",        // hook3sZh
      "SECRET_STORY",       // storyStructure
      "SECRET_CONFLICT",
      "SECRET_RELATION",
      "SECRET_PROGRESS",
      "SECRET_VARIATION",
      "SECRET_BEAT",        // beatGrid
      "SECRET_VISUAL",
      "秘密原帧",            // evidenceFrames
    ]) {
      expect(listed).not.toContain(marker);
    }

    // 同一份数据走整卡接口时仍然完整——瘦身只发生在列表这一条路径上
    const full = JSON.stringify(await caller.listApprovedGcsOnly());
    expect(full).toContain("SECRET_BEAT");
    // 未刷新的旧页面仍能用完整卡字段判定，避免将原生卡误选进批量下架。
    const { listMergedApprovedManhuaViralTemplatesGrouped } = await import("../services/manhuaViralTemplateStore");
    const nativeCard = { ...secretCard, reusableZh: "原生镜头手法" };
    vi.mocked(listMergedApprovedManhuaViralTemplatesGrouped)
      .mockResolvedValueOnce([{ laneZh: "爽文逆袭", items: [nativeCard, noCodeCard] }])
      .mockResolvedValueOnce([{ laneZh: "爽文逆袭", items: [nativeCard, noCodeCard] }]);
    const legacy = await caller.listApprovedPrivate();
    const explicitFull = await caller.listApprovedPrivate({ compact: false });
    expect(JSON.stringify(legacy)).toContain("SECRET_BEAT");
    expect(explicitFull).toEqual(legacy);
    expect(legacy.groups.flatMap<ManhuaViralTemplateCard | ManhuaViralTemplateListItem>((g) => g.items).map((card) => isNativeVideoLearnedTemplate(card as ManhuaViralTemplateCard)))
      .toEqual([true, false]);

  });
});

describe("生命周期三路由：owner-only 鉴权矩阵", () => {
  /**
   * 换代体检会列出全库正式卡（含内部字段），归档恢复能改动正式库——
   * 这三条比只读列表更敏感，权限必须逐个钉死，不能只靠 UI 不显示入口。
   */
  const lifecycleCalls = (caller: {
    reviewTemplateGenerations: () => Promise<unknown>;
    listArchivedVersions: (i: { id: string }) => Promise<unknown>;
    restoreArchived: (i: { id: string; generation: string; confirmRestore: true }) => Promise<unknown>;
  }) => [
    () => caller.reviewTemplateGenerations(),
    () => caller.listArchivedVersions({ id: "tpl_series_abc" }),
    () =>
      caller.restoreArchived({ id: "tpl_series_abc", generation: "77", confirmRestore: true }),
  ];

  it("普通用户（无监管会话）三条全 FORBIDDEN", async () => {
    const caller = (await loadRouter()).createCaller(makeCtx("user")) as never;
    for (const call of lifecycleCalls(caller)) {
      await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("其他 admin/supervisor 角色也不能调用", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const router = await loadRouter();
    for (const role of ["admin", "supervisor"] as const) {
      const caller = router.createCaller(makeCtx(role, undefined, `other-${role}`)) as never;
      for (const call of lifecycleCalls(caller)) {
        await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN" });
      }
    }
  });

  it("监管会话不能替代 owner 身份", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const caller = (await loadRouter()).createCaller(
      makeCtx("user", { userId: 7, expiresAt: Date.now() + 60_000 }, "other-user"),
    ) as never;
    for (const call of lifecycleCalls(caller)) {
      await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("owner 本人可以调用换代体检（拿到的是结论而不是权限错）", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const caller = (await loadRouter()).createCaller(
      makeCtx("user", undefined, "owner-open-id"),
    );
    const out = await caller.reviewTemplateGenerations();
    expect(out).toHaveProperty("items");
  });

  it("非数字 generation 在路由层就被拒（owner 也不例外）", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const caller = (await loadRouter()).createCaller(
      makeCtx("user", undefined, "owner-open-id"),
    );
    await expect(
      caller.restoreArchived({
        id: "tpl_series_abc",
        // 路径穿越型输入：长度校验放得过去，数字正则放不过去
        generation: "../approved/tpl_x" as never,
        confirmRestore: true,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("owner 模板查看与优化", () => {
  it("只有 OWNER_OPEN_ID 本人获得查看能力，admin/supervisor 角色不能替代", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const router = await loadRouter();
    const owner = router.createCaller(makeCtx("user", undefined, "owner-open-id"));
    const otherAdmin = router.createCaller(makeCtx("admin", undefined, "other-admin"));
    const ownerCaps = await owner.getOwnerOptimizeCapabilities();
    expect(ownerCaps.allowed).toBe(true);
    expect(ownerCaps.models).toEqual([
      { id: "terra_high", labelZh: "GPT-5.6 Terra · High", reasoningEffort: "high" },
    ]);
    expect(await otherAdmin.getOwnerOptimizeCapabilities()).toEqual({ allowed: false, models: [] });
    await expect(otherAdmin.getApprovedOwnerDetail({ id: secretCard.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const detail = await owner.getApprovedOwnerDetail({ id: secretCard.id });
    expect(detail.card.nameZh).toContain("真名");
    expect(detail.evidenceFrameSigningFailedCount).toBe(0);
    expect(detail.evidenceFrames).toEqual([
      expect.objectContaining({
        atSec: 3,
        objectName: secretCard.evidenceFrames?.[0]?.objectName,
        signedUrl: expect.stringContaining("expires=900"),
      }),
    ]);
  });

  it("owner 优化成功后返回真实变更和待审修订；其他 admin 不能调用", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const router = await loadRouter();
    const input = {
      id: secretCard.id,
      model: "terra_high" as const,
      promptZh: "强化前三秒。",
      requestId: "request_owner_1234",
      confirmPaidCall: true as const,
    };
    const owner = router.createCaller(makeCtx("user", undefined, "owner-open-id"));
    const result = await owner.optimizeApproved(input);
    expect(result).toMatchObject({
      ok: true,
      changedFields: ["hook3sZh"],
      proposal: { id: "tpl_revision_owner0001", status: "proposed" },
    });
    const otherAdmin = router.createCaller(makeCtx("admin", undefined, "other-admin"));
    await expect(otherAdmin.optimizeApproved(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("非 owner 的监管账号看不到优化修订，也不能批准替换", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const router = await loadRouter();
    const otherAdmin = router.createCaller(makeCtx("admin", undefined, "other-admin"));
    expect((await otherAdmin.listProposals()).items).toEqual([]);
    await expect(otherAdmin.approve({
      id: revisionCard.id,
      confirmApprove: true,
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(otherAdmin.approve({
      card: { id: revisionCard.id },
      confirmApprove: true,
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("首次 GCS 读取缺失时，修订 id 仍对非 owner fail closed", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    proposalForRouter = null;
    const otherAdmin = (await loadRouter()).createCaller(
      makeCtx("admin", undefined, "other-admin"),
    );
    await expect(otherAdmin.approve({
      id: "tpl_revision_temporarily_missing",
      confirmApprove: true,
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("owner 即使没有监管角色，也能查看并批准自己的优化修订", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const owner = (await loadRouter()).createCaller(makeCtx("user", undefined, "owner-open-id"));
    const proposals = (await owner.listProposals()).items;
    expect(proposals).toMatchObject([
      { id: revisionCard.id, revisionOf: secretCard.id },
    ]);
    // 0905 列表瘦身：轻量行只带来源数量，节拍/结构等重字段走 getProposalDetail；来源 URL 两边都不下发。
    expect(proposals[0]).toMatchObject({ sourceRefCount: 1 });
    expect(proposals[0]).not.toHaveProperty("beatGrid");
    expect(proposals[0]).not.toHaveProperty("sourceRefs");
    expect(JSON.stringify(proposals)).not.toContain("SECRET_URL");
    proposalForRouter = revisionCard;
    const detail = (await owner.getProposalDetail({ id: revisionCard.id })).item;
    expect(detail).toMatchObject({
      beatGrid: secretCard.beatGrid,
      storyStructure: secretCard.storyStructure,
      scenePoolHints: secretCard.scenePoolHints,
      castShape: secretCard.castShape,
      densityHints: secretCard.densityHints,
      sourceRefCount: 1,
    });
    expect(detail).not.toHaveProperty("sourceRefs");
    expect(JSON.stringify(detail)).not.toContain("SECRET_URL");

    await expect(owner.approve({
      id: revisionCard.id,
      confirmApprove: true,
    })).resolves.toMatchObject({ ok: true });
  });

  it("分段待审卡只下发安全进度，不泄露成本、来源指纹或地址", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const store = await import("../services/manhuaViralTemplateStore");
    (store.listGcsManhuaViralProposals as unknown as {
      mockResolvedValueOnce: (value: unknown) => void;
    }).mockResolvedValueOnce([partialNativeCard]);
    const owner = (await loadRouter()).createCaller(
      makeCtx("user", undefined, "owner-open-id"),
    );
    const proposals = (await owner.listProposals()).items;
    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({
      id: "tpl_native_seriesabc_ep001",
      nativeProgress: {
        successSegments: 1,
        attemptedSegments: 4,
        assemblyComplete: false,
        nextSegmentIndex: 2,
      },
    });
    const serialized = JSON.stringify(proposals);
    expect(serialized).not.toContain("PRIVATE_SOURCE_DIGEST");
    expect(serialized).not.toContain("PRIVATE_SNAPSHOT_SHA256");
    expect(serialized).not.toContain("SECRET_URL");
    expect(serialized).not.toContain("12.34");
    expect(proposals[0]).not.toHaveProperty("provenance");
  });
});

describe("生命周期路由：判断只能有一处（终审第六组 1/2/7/8）", () => {
  it("🔴 下架不再调用 80 张宽松列表 —— 判断全交给 store 的锁内严格门", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const store = await import("../services/manhuaViralTemplateStore");
    const loose = store.listGcsManhuaViralApproved as unknown as { mock: { calls: unknown[] } };
    const before = loose.mock.calls.length;
    const caller = (await loadRouter()).createCaller(makeCtx("user", undefined, "owner-open-id"));
    await caller.archiveApproved({ id: "tpl_series_deadbeef0001", confirmArchive: true });
    // 路由层一次都没读宽松列表（原来读了会**提前误拒**：
    // 目标在前 80、同赛道替代卡排第 81 张时，宽松列表看不到那张）
    expect(loose.mock.calls.length).toBe(before);
  });

  it("🔴 已恢复回 approved 的 id，不再出现在「已下架，可恢复」", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const store = await import("../services/manhuaViralTemplateStore");
    (store.listArchivedManhuaViralTemplateIndex as unknown as {
      mockResolvedValueOnce: (v: unknown) => void;
    }).mockResolvedValueOnce([
      { id: "tpl_series_deadbeef0001", nameZh: "已恢复的", laneZh: "爽文逆袭", beatCount: 9 },
      { id: "tpl_series_stillgone", nameZh: "还在归档的", laneZh: "爽文逆袭", beatCount: 8 },
    ]);
    const caller = (await loadRouter()).createCaller(makeCtx("user", undefined, "owner-open-id"));
    const out = await caller.reviewTemplateGenerations();
    const ids = (out.archivedItems as Array<{ id: string }>).map((r) => r.id);
    // secretCard 的 id 就是 tpl_series_deadbeef0001，它在 approved 里
    expect(ids).not.toContain("tpl_series_deadbeef0001");
    expect(ids).toContain("tpl_series_stillgone");
  });

  it("🔴 proposals 严格读失败时，换代体检整体失败 —— 不输出「建议重学」", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const store = await import("../services/manhuaViralTemplateStore");
    (store.listGcsManhuaViralProposalsStrict as unknown as {
      mockRejectedValueOnce: (e: unknown) => void;
    }).mockRejectedValueOnce(new Error("gcs_list_failed:503"));
    const caller = (await loadRouter()).createCaller(makeCtx("user", undefined, "owner-open-id"));
    // 返回空候选会把「暂时读不到已付费的精读卡」误报成「建议重新学习」= 让用户再花一次钱
    await expect(caller.reviewTemplateGenerations()).rejects.toThrow();
  });
});

/* ────────────────────────────────────────────────────────────────────────── */

vi.mock("../services/manhuaNativeReportRender", () => ({
  renderNativeEvidenceReportFromObjectNames: vi.fn(async () => ({
    reportUrl: "https://signed.example/report",
    bytes: 1024,
    frames: 0,
    frameSource: "未抽帧（该集尚无帧包）",
    shots: 3,
  })),
  renderNativeEvidenceReport: vi.fn(async () => {
    throw new Error("路由禁止走列目录旧入口");
  }),
}));

const EVIDENCE_NAMES = [
  "manhua-template-learn/segment-evidence/tpl_native_seriesabc_ep001/dig/seg0-fp-r0.json",
  "manhua-template-learn/segment-evidence/tpl_native_seriesabc_ep001/dig/seg1-fp-r1.json",
];

const FULL_SOURCE_DIGEST = "c".repeat(64);
const GLM_PARSED_OBJECT_NAME = "manhua-template-learn/episode-glm-evidence/native-structuring-test1234567890/parsed.json";

/** 完整卡：两段全成功、装配完成、证据名与分片数一致、digest 合法 → 允许导出。 */
const nativeCardWithEvidence = {
  ...partialNativeCard,
  evidenceFrames: [{
    atSec: 12,
    kindZh: "剧情",
    noteZh: "冲突爆发",
    objectName: `manhua-template-learn/native-frames/seriesabc/ep001/120ds-${"d".repeat(24)}.jpg`,
    mimeType: "image/jpeg",
    bytes: 1234,
    sha256: "d".repeat(64),
  }],
  provenance: {
    nativeVideoDeepRead: {
      ...(partialNativeCard.provenance!.nativeVideoDeepRead as object),
      attemptedSegments: 2,
      successSegments: 2,
      completedSegmentIndexes: [0, 1],
      segmentSpans: [
        { startSec: 0, endSec: 300 },
        { startSec: 300, endSec: 600 },
      ],
      assemblyComplete: true,
      sourceDigest: FULL_SOURCE_DIGEST,
      segmentEvidenceObjectNames: EVIDENCE_NAMES,
      glmParsedObjectName: GLM_PARSED_OBJECT_NAME,
      structuredCardObjectName: "manhua-template-learn/structured-card/" + "e".repeat(64) + ".json",
    },
  },
} as unknown as ManhuaViralTemplateCard;

/** 部分卡：4 段只跑完 1 段，但 provenance 已有证据名——正是最容易被误导出的形态。 */
const partialCardWithEvidence = {
  ...partialNativeCard,
  provenance: {
    nativeVideoDeepRead: {
      ...(partialNativeCard.provenance!.nativeVideoDeepRead as object),
      sourceDigest: FULL_SOURCE_DIGEST,
      segmentEvidenceObjectNames: EVIDENCE_NAMES,
    },
  },
} as unknown as ManhuaViralTemplateCard;

describe("renderEpisodeReport：canonical 寻址（禁列目录猜证据）", () => {
  async function ownerCaller() {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    return (await loadRouter()).createCaller(makeCtx("user", undefined, "owner-open-id"));
  }

  it.each(["celadon", "amber", "rose", "moon", "apricot", "auto"] as const)("手动主题%s传给渲染且不覆盖其他主题对象", async (themeChoice) => {
    proposalForRouter = nativeCardWithEvidence;
    const caller = await ownerCaller();
    await caller.renderEpisodeReport({ seriesKey: "seriesabc", episodeIndex: 1, themeChoice });
    const render = await import("../services/manhuaNativeReportRender");
    expect(render.renderNativeEvidenceReportFromObjectNames).toHaveBeenLastCalledWith(expect.objectContaining({
      themeChoice,
      reportObjectName: `manhua-template-learn/reports/tpl_native_seriesabc_ep001${themeChoice === "auto" ? "" : `-${themeChoice}`}.html`,
      evidenceObjectNames: EVIDENCE_NAMES,
    }));
  });
  it("非法主题在渲染前拒绝", async () => {
    const caller = await ownerCaller();
    await expect(caller.renderEpisodeReport({ seriesKey: "seriesabc", episodeIndex: 1, themeChoice: "../../secret" as never })).rejects.toThrow();
  });

  it("proposals/ 卡命中：用 canonical id 取卡，把 provenance 精确证据名直传渲染服务", async () => {
    proposalForRouter = nativeCardWithEvidence;
    const caller = await ownerCaller();
    const out = await caller.renderEpisodeReport({ seriesKey: "seriesabc", episodeIndex: 1 });
    expect(out.reportUrl).toBe("https://signed.example/report");

    const store = await import("../services/manhuaViralTemplateStore");
    const proposalCalls = (store.getGcsManhuaViralProposal as unknown as {
      mock: { calls: unknown[][] };
    }).mock.calls;
    expect(proposalCalls[proposalCalls.length - 1]![0]).toBe("tpl_native_seriesabc_ep001");

    const render = await import("../services/manhuaNativeReportRender");
    const renderCalls = (render.renderNativeEvidenceReportFromObjectNames as unknown as {
      mock: { calls: Array<[Record<string, unknown>]> };
    }).mock.calls;
    const input = renderCalls[renderCalls.length - 1]![0];
    expect(input.evidenceObjectNames).toEqual(EVIDENCE_NAMES);
    expect(input.expectEpisodeIndex).toBe(1);
    // 身份三件套必须一路传到渲染层，渲染层才有条件二次校验证据归属
    expect(input.expectSeriesKey).toBe("seriesabc");
    expect(input.expectSourceDigest).toBe(FULL_SOURCE_DIGEST);
    expect(input.expectSegmentCount).toBe(2);
    expect(input.segmentSpans).toEqual([
      { startSec: 0, endSec: 300 },
      { startSec: 300, endSec: 600 },
    ]);
    expect(input.glmCardObjectName).toBe(GLM_PARSED_OBJECT_NAME);
    expect(input.structuredCardObjectName).toBe("manhua-template-learn/structured-card/" + "e".repeat(64) + ".json");
    expect(input.evidenceFrames).toEqual(nativeCardWithEvidence.evidenceFrames);
    expect(input.themeMetadata).toEqual({ nameZh: nativeCardWithEvidence.nameZh, classification: nativeCardWithEvidence.classification });
    expect(input.reportObjectName).toBe(
      "manhua-template-learn/reports/tpl_native_seriesabc_ep001.html",
    );
    // 旧列目录入口在路由上一次都不被调用
    expect((render.renderNativeEvidenceReport as unknown as {
      mock: { calls: unknown[] };
    }).mock.calls.length).toBe(0);
  });

  it("proposals/ 无卡时回退 approved/；两处都无 → NOT_FOUND fail closed", async () => {
    proposalForRouter = null;
    const store = await import("../services/manhuaViralTemplateStore");
    (store.getGcsManhuaViralApproved as unknown as {
      mockResolvedValueOnce: (v: unknown) => void;
    }).mockResolvedValueOnce(null);
    const caller = await ownerCaller();
    await expect(caller.renderEpisodeReport({ seriesKey: "seriesabc", episodeIndex: 1 }))
      .rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("卡存在但 provenance 无 segmentEvidenceObjectNames → NOT_FOUND，不列目录兜底", async () => {
    proposalForRouter = partialNativeCard;
    const render = await import("../services/manhuaNativeReportRender");
    const renderMock = render.renderNativeEvidenceReportFromObjectNames as unknown as {
      mock: { calls: unknown[] };
    };
    const before = renderMock.mock.calls.length;
    const caller = await ownerCaller();
    await expect(caller.renderEpisodeReport({ seriesKey: "seriesabc", episodeIndex: 1 }))
      .rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(renderMock.mock.calls.length).toBe(before);
  });

  it("无连续过门禁分片的部分卡拒绝导出：PRECONDITION_FAILED，渲染服务一次不被调用（0905：有连续分片则出分段预览）", async () => {
    proposalForRouter = partialCardWithEvidence;
    const render = await import("../services/manhuaNativeReportRender");
    const renderMock = render.renderNativeEvidenceReportFromObjectNames as unknown as {
      mock: { calls: unknown[] };
    };
    const before = renderMock.mock.calls.length;
    const caller = await ownerCaller();
    await expect(caller.renderEpisodeReport({ seriesKey: "seriesabc", episodeIndex: 1 }))
      .rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
        message: "该集精读尚无可导出的连续分片证据（需从第 1 片起连续过门禁）",
      });
    expect(renderMock.mock.calls.length).toBe(before);
  });

  it("assemblyComplete=true 但段号集合有洞（缺 seg1）同样拒绝导出", async () => {
    proposalForRouter = {
      ...partialNativeCard,
      provenance: {
        nativeVideoDeepRead: {
          ...(partialNativeCard.provenance!.nativeVideoDeepRead as object),
          attemptedSegments: 2,
          successSegments: 2,
          completedSegmentIndexes: [0, 2],
          assemblyComplete: true,
          sourceDigest: FULL_SOURCE_DIGEST,
          segmentEvidenceObjectNames: EVIDENCE_NAMES,
        },
      },
    } as unknown as ManhuaViralTemplateCard;
    const caller = await ownerCaller();
    await expect(caller.renderEpisodeReport({ seriesKey: "seriesabc", episodeIndex: 1 }))
      .rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("sourceDigest 非 64 位 hex 拒绝导出（来源快照不可信）", async () => {
    proposalForRouter = {
      ...nativeCardWithEvidence,
      provenance: {
        nativeVideoDeepRead: {
          ...(nativeCardWithEvidence.provenance!.nativeVideoDeepRead as object),
          sourceDigest: "PRIVATE_SOURCE_DIGEST",
        },
      },
    } as unknown as ManhuaViralTemplateCard;
    const caller = await ownerCaller();
    await expect(caller.renderEpisodeReport({ seriesKey: "seriesabc", episodeIndex: 1 }))
      .rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("证据名个数少于 attemptedSegments 拒绝导出", async () => {
    proposalForRouter = {
      ...nativeCardWithEvidence,
      provenance: {
        nativeVideoDeepRead: {
          ...(nativeCardWithEvidence.provenance!.nativeVideoDeepRead as object),
          segmentEvidenceObjectNames: [EVIDENCE_NAMES[0]!],
        },
      },
    } as unknown as ManhuaViralTemplateCard;
    const caller = await ownerCaller();
    await expect(caller.renderEpisodeReport({ seriesKey: "seriesabc", episodeIndex: 1 }))
      .rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("seriesKey 契约与 nativeDeepReadProposalId 对齐：1–40 位可过、非法字符被拒", async () => {
    proposalForRouter = nativeCardWithEvidence;
    const caller = await ownerCaller();
    // 旧契约 min(4) 会拒掉的 3 位 key，现在与 canonical 规则一致地放行（卡照常寻址）
    await expect(caller.renderEpisodeReport({ seriesKey: "abc", episodeIndex: 1 }))
      .resolves.toMatchObject({ reportUrl: "https://signed.example/report" });
    await expect(caller.renderEpisodeReport({ seriesKey: "bad/key", episodeIndex: 1 }))
      .rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller.renderEpisodeReport({ seriesKey: "x".repeat(41), episodeIndex: 1 }))
      .rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("非 owner 一律 FORBIDDEN", async () => {
    proposalForRouter = nativeCardWithEvidence;
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const caller = (await loadRouter()).createCaller(makeCtx("admin", undefined, "other-admin"));
    await expect(caller.renderEpisodeReport({ seriesKey: "seriesabc", episodeIndex: 1 }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

const learnSourcePlan = vi.hoisted(() => vi.fn());
vi.mock("../services/manhuaNativeDeepReadPlanRuntime.js", () => ({ buildNativeDeepReadPlanPreviewFromServices: learnSourcePlan }));
describe("学习来源只读检查", () => {
  const params = { url: "https://www.douyin.com/video/10016", batchSize: 1, nativePlanLimit: 1,
    nativeMaxCalls: 200, nativeDeepReadConfirmed: true, nativeReadModel: "gemini-3.8-flash" };
  it("非拥有者不得检查来源", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    learnSourcePlan.mockClear();
    const caller = (await loadRouter()).createCaller(makeCtx("user"));
    await expect(caller.inspectLearnSource({ params })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(learnSourcePlan).not.toHaveBeenCalled();
  });
  it("拥有者仅取得指定集与是否已学，执行计划和私有来源不下发", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    learnSourcePlan.mockResolvedValue({ seriesKey: "series_real", sourceEpisodeIndex: 16, alreadyIngestedEpisodeIndexes: [16], episodes: [{ sourceUrl: "PRIVATE_URL" }] });
    const caller = (await loadRouter()).createCaller(makeCtx("user", undefined, "owner-open-id"));
    expect(await caller.inspectLearnSource({ params })).toEqual({ seriesKey: "series_real", episodeIndex: 16, alreadyLearned: true });
    // 站长 2026-12-17：params 送的是前端旧缓存的 3.8 Flash（新学习）→ 服务端改用 Hydrogen
    expect(learnSourcePlan).toHaveBeenLastCalledWith(expect.objectContaining({ inspectSourceOnly: true, readModel: "gemini-4-hydrogen", userId: "7" }));
  });
  it("站长 2026-12-17 Q1：续学 -g38f 系列被拒，提示另起新学习（经既有错误回显），不读计划", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const resolveStored = vi.fn(async () => "abc123-g38f");
    vi.doMock("../services/manhuaTemplateLearnService", () => ({ resolveStoredManhuaNativeResumeSeriesKey: resolveStored }));
    try {
      learnSourcePlan.mockClear();
      const caller = (await loadRouter()).createCaller(makeCtx("user", undefined, "owner-open-id"));
      const resume = { ...params, nativeReadModel: "gemini-3.8-flash", nativeResumeSeriesKey: "abc123-g38f" };
      const rejected = await caller.inspectLearnSource({ params: resume }).then(() => null, (error: Error) => error);
      expect(rejected?.message).toBe("此系列的读片模型已由新型号取代，请另起新学习；已学的卡照常可读");
      expect(rejected?.message).not.toMatch(/gemini|hydrogen|flash|g38f/i);
      expect(learnSourcePlan).not.toHaveBeenCalled();
    } finally {
      vi.doUnmock("../services/manhuaTemplateLearnService");
    }
  });
  it("续学已入库的 Argon 系列：服务端核实后按系列模型放行，不因当前配置拒收", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const resolveStored = vi.fn(async () => "abc123-g4a");
    vi.doMock("../services/manhuaTemplateLearnService", () => ({ resolveStoredManhuaNativeResumeSeriesKey: resolveStored }));
    try {
      learnSourcePlan.mockResolvedValue({ seriesKey: "abc123-g4a", sourceEpisodeIndex: 3, alreadyIngestedEpisodeIndexes: [1, 2], episodes: [] });
      const caller = (await loadRouter()).createCaller(makeCtx("user", undefined, "owner-open-id"));
      const resume = { ...params, nativeReadModel: "gemini-4-argon", nativeResumeSeriesKey: "abc123-g4a" };
      expect(await caller.inspectLearnSource({ params: resume })).toEqual({ seriesKey: "abc123-g4a", episodeIndex: 3, alreadyLearned: false });
      expect(resolveStored).toHaveBeenCalledTimes(1);
      expect(learnSourcePlan).toHaveBeenLastCalledWith(expect.objectContaining({ readModel: "gemini-4-argon" }));
      // 系列未入库（新系列）：同样的声明不作数，按新任务规则拒收，提示不含模型名
      resolveStored.mockResolvedValueOnce(undefined as never);
      learnSourcePlan.mockClear();
      const rejected = await caller.inspectLearnSource({ params: resume }).then(() => null, (error: Error) => error);
      expect(rejected?.message).toBe("所选读片模型未在服务端配置中启用，未建立学习任务");
      expect(rejected?.message).not.toMatch(/gemini|argon|flash/i);
      expect(learnSourcePlan).not.toHaveBeenCalled();
    } finally {
      vi.doUnmock("../services/manhuaTemplateLearnService");
    }
  });
});

describe("待审卡本集实时查询", () => {
  it("完成批次精确取本系列多张卡、去重且不退回全库", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const caller = (await loadRouter()).createCaller(makeCtx("user", undefined, "owner-open-id"));
    const store = await import("../services/manhuaViralTemplateStore");
    const get = vi.mocked(store.getGcsManhuaViralProposal);
    get.mockClear();
    vi.mocked(store.listGcsManhuaViralProposals).mockClear();
    get.mockResolvedValueOnce({ ...revisionCard, id: "tpl_native_batch-series_ep012" })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ ...revisionCard, id: "tpl_native_batch-series_ep014" });
    const result = await caller.listProposals({ seriesKey: "batch-series", episodeIndex: 12, episodeIndexes: [12, 13, 14, 12] });
    expect(get.mock.calls.map(args => args[0])).toEqual([
      "tpl_native_batch-series_ep012", "tpl_native_batch-series_ep013", "tpl_native_batch-series_ep014",
    ]);
    expect(result.items.map(item => item.id)).toEqual(["tpl_native_batch-series_ep012", "tpl_native_batch-series_ep014"]);
    expect(result.items.every(item => !("beatGrid" in item))).toBe(true);
    expect(store.listGcsManhuaViralProposals).not.toHaveBeenCalled();
    await expect(caller.listProposals({ seriesKey: "batch-series", episodeIndex: 12, episodeIndexes: [0] })).rejects.toThrow();
    await expect(caller.listProposals({ seriesKey: "batch-series", episodeIndex: 12, episodeIndexes: Array(81).fill(12) })).rejects.toThrow();
  });
  it("首次卡未保存返回空，后续读取本集且不遍历全库", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const caller = (await loadRouter()).createCaller(makeCtx("user", undefined, "owner-open-id"));
    const store = await import("../services/manhuaViralTemplateStore");
    vi.mocked(store.listGcsManhuaViralProposals).mockClear();
    proposalForRouter = null;
    expect((await caller.listProposals({ seriesKey: "live-series", episodeIndex: 35 })).items).toEqual([]);
    proposalForRouter = { ...revisionCard, id: "tpl_native_live-series_ep035" };
    const result = await caller.listProposals({ seriesKey: "live-series", episodeIndex: 35 });
    expect(result.items[0]?.id).toBe("tpl_native_live-series_ep035");
    expect(result.items[0]).not.toHaveProperty("beatGrid");
    expect(store.getGcsManhuaViralProposal).toHaveBeenLastCalledWith("tpl_native_live-series_ep035");
    expect(store.listGcsManhuaViralProposals).not.toHaveBeenCalled();
  });
  it("精确查询仍受现有owner/监管权限和系列集号校验", async () => {
    vi.stubEnv("OWNER_OPEN_ID", "owner-open-id");
    const router = await loadRouter();
    await expect(router.createCaller(makeCtx("user")).listProposals({ seriesKey: "live-series", episodeIndex: 35 })).rejects.toThrow();
    const owner = router.createCaller(makeCtx("user", undefined, "owner-open-id"));
    await expect(owner.listProposals({ seriesKey: "../other", episodeIndex: 35 })).rejects.toThrow();
    await expect(owner.listProposals({ seriesKey: "live-series", episodeIndex: 0 })).rejects.toThrow();
  });
});
