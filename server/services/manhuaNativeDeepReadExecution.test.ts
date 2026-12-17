import { buildManhuaLocalVideoSourceRef } from "../../shared/manhuaLocalVideoUpload.js";
import { hasNativeAttemptSelection, nativeAttemptRawSha256 } from "./manhuaNativeDeepReadAttemptSelection.js";
/**
 * 协调器行为。全部注入假实现，**不调用任何付费接口**。
 *
 * 0826 换代：音轨由 Gemini 视觉调用直出，协调器不再有独立音频取证阶段；
 * 逐集执行（每段一次调用），单集失败停止后续集。
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  NATIVE_DEEP_READ_MAX_SEGMENT_SEC,
  executeAndIngestNativeDeepReadEpisode,
  migrateMisplacedNativeDeepReadSegmentCaches,
  resolveNativeDeepReadCacheSourceDigest,
  runNativeDeepReadBatch,
  validateNativeDeepReadBatchPlan,
  type NativeDeepReadBatchEpisode,
  type NativeDeepReadExecutionDeps,
} from "./manhuaNativeDeepReadExecution";
import { nativeDeepReadSegmentCacheFingerprint } from "./manhuaNativeDeepReadRunner";
import {
  NATIVE_DEEP_READ_SEGMENT_CACHE_SCHEMA_VERSION,
  type NativeDeepReadSegmentCacheEntry,
} from "./manhuaNativeDeepReadSegmentCache";

function makeResult(over: Record<string, unknown> = {}) {
  const beatGrid = Array.from({ length: 8 }, (_, i) => ({
    atSec: i,
    endSec: i + 1,
    conflictZh: "冲突推进",
    visualZh: `动作${i}`,
  }));
  return {
    beatGrid,
    keyMoments: [{ atSec: 5, kindZh: "剧情", noteZh: "测试重点时刻" }],
    subtitleTrack: [],
    resolvedAudioChunks: [],
    reusableZh: "反应镜头逐步揭示冲突",
    genPromptHintZh: "近景与侧逆光强化对峙",
    classification: {
      emotionTagsZh: ["压迫渐强"],
      narrativeFeatureTagsZh: ["信息递进"],
      performanceTagsZh: ["克制爆发"],
      audiovisualTagsZh: ["冷暖对撞"],
      audienceExperienceTagsZh: ["持续紧张"],
    },
    segmentCount: 3,
    shotCount: beatGrid.length,
    failedSegmentCount: 0,
    droppedCount: 0,
    truncated: false,
    model: "gemini-3.1-pro-preview",
    attemptedSegments: 3,
    usingPlanQuota: false,
    usage: { inputTokens: 100, outputTokens: 20, costCny: 0.5 },
    audioInputTokens: 0,
    hasAudio: false,
    visualRoutes: ["vertex_gcs_video"],
    degradedFpsSegmentIndexes: [],
    assemblyComplete: true,
    ...over,
  };
}

/** 18 分钟一集按 300 秒切为四段；每段一次 Gemini 调用。 */
const episode = {
  episodeIndex: 1,
  sourceUrl: "https://example.com/e1",
  durationSec: 1080,
  segments: [
    { startSec: 0, endSec: 300 },
    { startSec: 300, endSec: 600 },
    { startSec: 600, endSec: 900 },
    { startSec: 900, endSec: 1080 },
  ],
  resolveNodes: async () => [{ url: "https://cdn/1.mp4" }],
};

let deps: NativeDeepReadExecutionDeps;

beforeEach(() => {
  deps = {
    isEnabled: vi.fn(() => true),
    run: vi.fn(async () => makeResult() as never),
    runBatch: vi.fn(async (input: { episodes: Array<{ episodeIndex: number; segments: unknown[] }> }) => ({
      episodes: input.episodes.map((episodeRow) => ({
        episodeIndex: episodeRow.episodeIndex,
        result: makeResult({
          attemptedSegments: episodeRow.segments.length,
          segmentCount: episodeRow.segments.length,
          batchRequestId: "11111111-1111-4111-8111-111111111111",
          batchEpisodeCount: 1,
        }),
      })),
      usage: { inputTokens: input.episodes.length * 100, outputTokens: input.episodes.length * 20, costCny: input.episodes.length * 0.5 },
      usingPlanQuota: false,
      model: "gemini-3.1-pro-preview",
      batchRequestId: "11111111-1111-4111-8111-111111111111",
    })) as never,
    ingest: vi.fn(async (i: { episodeIndex: number }) => ({
      card: { id: `tpl_native_s_ep00${i.episodeIndex}` },
      gcsUri: `gs://b/ep${i.episodeIndex}.json`,
      objectName: `o/ep${i.episodeIndex}.json`,
      created: true,
    })) as never,
    listIngested: vi.fn(async () => new Set<number>()),
    acquireClaim: vi.fn(async () => ({
      claimUri: "gs://b/claim.json",
      objectName: "claim.json",
      runId: "r1",
      releaseBeforePaidCall: async () => {},
      releaseAfterSuccess: async () => {},
      heartbeat: vi.fn(async () => {}),
    })),
    takeoverClaim: vi.fn(async () => ({
      claimUri: "gs://bucket/takeover.json",
      objectName: "takeover.json",
      runId: "takeover-run",
      releaseAfterSuccess: vi.fn(async () => undefined),
      heartbeat: vi.fn(async () => {}),
      releaseBeforePaidCall: vi.fn(async () => undefined),
    })),
    aggregateSeries: vi.fn(async () => ({
      card: { id: "tpl_series_s" },
      gcsUri: "gs://b/tpl_series_s.json",
      sourceEpisodeCount: 1,
      usage: { inputTokens: 10, outputTokens: 5, priceEquivalentCny: 0.1, receiptComplete: true },
    })) as never,
    clearSegmentCache: vi.fn(async () => undefined),
    migrateSegmentCaches: vi.fn(async () => ({
      migratedSegmentIndexes: [],
      sourceEpisodeIndexes: [],
    })) as never,
    statSourceVersion: vi.fn(async ({ gcsUri }: { gcsUri: string }) => ({
      bucket: "b",
      objectName: gcsUri.slice("gs://b/".length),
      generation: "1",
      etag: "etag-1",
    })) as never,
    extractKeyMomentFrames: vi.fn(async () => []),
  } as never;
});

describe("段缓存来源身份", () => {
  const makeMigrationRaw = (input: {
    startSec: number;
    coveredEndSec: number;
    truncated?: boolean;
  }) => ({
    shots: [{
      startSec: input.startSec, endSec: input.coveredEndSec, unitTypeZh: "剪辑镜头",
      hintZh: "人物近景，背景未入画",
      shotSizeZh: "近景", angleZh: "平视", compositionZh: "角色居中",
      cameraMoveZh: "固定机位", blockingZh: "角色原地站立",
      bodyActionZh: "躯干微微前倾", limbPropActionZh: "双手自然垂落",
      microExpressionZh: "眉心收紧", gazeBreathZh: "视线抬起，呼吸转稳",
      relationshipReactionZh: "回应画外角色后重新站稳", lightingZh: "冷调顶光",
      actionZh: "人物抬眼回应", transitionInZh: "硬切",
      evidenceRole: "story",
    }],
    keyMoments: [{ atSec: input.startSec + 0.5, kindZh: "剧情", noteZh: "人物抬眼回应" }],
    subtitles: [],
    audioResolution: [],
    beatStructureZh: "压迫后回应",
    moodArcZh: "克制转坚定",
    classification: {
      emotionTagsZh: ["压迫渐强"],
      narrativeFeatureTagsZh: ["信息递进"],
      performanceTagsZh: ["克制爆发"],
      audiovisualTagsZh: ["冷暖对撞"],
      audienceExperienceTagsZh: ["持续紧张"],
    },
    reusableZh: "先压后抬",
    genPromptHintZh: "近景反应",
    truncated: input.truncated === true,
  });

  it("GCS 同一路径 generation 变化时摘要变化", async () => {
    const first = await resolveNativeDeepReadCacheSourceDigest({
      sourceRef: "gs://b/video.mp4",
      statSourceVersion: vi.fn(async () => ({
        bucket: "b", objectName: "video.mp4", generation: "10", etag: "e10",
      })) as never,
    });
    const second = await resolveNativeDeepReadCacheSourceDigest({
      sourceRef: "gs://b/video.mp4",
      statSourceVersion: vi.fn(async () => ({
        bucket: "b", objectName: "video.mp4", generation: "11", etag: "e11",
      })) as never,
    });
    expect(first).not.toBe(second);
  });

  it("同一抖音 aweme 的搜索与视频链接共用摘要", async () => {
    const stat = vi.fn() as never;
    const fromSearch = await resolveNativeDeepReadCacheSourceDigest({
      sourceRef: "https://www.douyin.com/search/demo?modal_id=7641538290936947889&type=general",
      statSourceVersion: stat,
    });
    const fromVideo = await resolveNativeDeepReadCacheSourceDigest({
      sourceRef: "https://www.douyin.com/video/7641538290936947889?foo=bar",
      statSourceVersion: stat,
    });
    expect(fromSearch).toBe(fromVideo);
  });

  it.each([
    { coveredSec: 10, truncated: false, migrate: true },
    { coveredSec: 2, truncated: false, migrate: false },
    { coveredSec: 2, truncated: true, migrate: false },
    { coveredSec: 2, truncated: false, migrate: true, selected: true },
  ])("同源alias覆盖$coveredSec/10秒 truncated=$truncated，按生产判据决定迁移", async ({ coveredSec, truncated, migrate, selected }) => {
    const sourceDigest = "d".repeat(64);
    const segments = [{ startSec: 0, endSec: 10 }];
    const raw = makeMigrationRaw({ startSec: 0, coveredEndSec: coveredSec, truncated });
    const alias: NativeDeepReadSegmentCacheEntry = {
      schemaVersion: NATIVE_DEEP_READ_SEGMENT_CACHE_SCHEMA_VERSION,
      fingerprint: nativeDeepReadSegmentCacheFingerprint({
        sourceDigest,
        episodeIndex: 10,
        episodeDurationSec: 10,
        segment: segments[0]!,
        segmentIndex: 0,
        segmentCount: 1,
        hasAudio: false,
      }),
      sourceDigest,
      seriesKey: "s1",
      episodeIndex: 10,
      segmentIndex: 0,
      startSec: 0,
      endSec: 10,
      hasAudio: false,
      requestedFps: 10,
      visualRoute: "vertex_gcs_video",
      degraded: false,
      raw,
      paidUsage: {
        inputTokens: 100,
        outputTokens: 20,
        audioInputTokens: 0,
        reasoningTokens: 5,
        costCny: 0.5,
      },
      savedAtIso: "2026-08-27T00:00:00.000Z",
    };
    if (selected) alias.attemptSelection = {
      status: "selected_for_structuring_after_three_attempts", policyVersion: 1, attemptedCount: 3,
      selectedAttemptNumber: 1, sourceDigest, rawSha256: nativeAttemptRawSha256(raw),
      candidates: [{ attemptNumber: 1, reasonZh: "覆盖不足", score: [0.2, 0.2, 0, 1] }],
    };
    const createTarget = vi.fn(async (_entry: NativeDeepReadSegmentCacheEntry) => "created" as const);

    const result = await migrateMisplacedNativeDeepReadSegmentCaches({
      seriesKey: "s1",
      episodeIndex: 1,
      durationSec: 10,
      segments,
      sourceDigest,
    }, {
      listAliases: vi.fn(async () => [{ entry: alias, generation: "10", objectName: "ep010" }]),
      listClaimStates: vi.fn(async () => new Map()),
      readTarget: vi.fn(async () => null),
      createTarget,
    });

    expect(result).toEqual({ migratedSegmentIndexes: migrate ? [0] : [], sourceEpisodeIndexes: migrate ? [10] : [] });
    if (!migrate) {
      expect(createTarget).not.toHaveBeenCalled();
      expect(alias.raw).toEqual(raw);
      return;
    }
    const migrated = createTarget.mock.calls[0]![0];
    expect(migrated.episodeIndex).toBe(1);
    if (selected) expect(hasNativeAttemptSelection(migrated)).toBe(true);
    expect(migrated.raw).toEqual(raw);
    expect(migrated.paidUsage).toEqual(alias.paidUsage);
    expect(migrated.fingerprint).not.toBe(alias.fingerprint);
  });

  it("同源迁移拒绝历史尾片无条件放行标记", async () => {
    const sourceDigest = "e".repeat(64);
    const segments = [
      { startSec: 0, endSec: 10 },
      { startSec: 10, endSec: 20 },
    ];
    const raw = {
      ...makeMigrationRaw({ startSec: 10, coveredEndSec: 12 }),
      gateMarked: true,
      gateMarkedZh: "尾片内容门禁已记录并按规则放行",
      advisories: [{
        code: "last_segment_unconditional_admit",
        detailZh: "尾片内容门禁已记录并按规则放行",
        segmentIndex: 1,
      }],
    };
    const alias: NativeDeepReadSegmentCacheEntry = {
      schemaVersion: NATIVE_DEEP_READ_SEGMENT_CACHE_SCHEMA_VERSION,
      fingerprint: nativeDeepReadSegmentCacheFingerprint({
        sourceDigest,
        episodeIndex: 10,
        episodeDurationSec: 20,
        segment: segments[1]!,
        segmentIndex: 1,
        segmentCount: 2,
        hasAudio: false,
      }),
      sourceDigest,
      seriesKey: "s1",
      episodeIndex: 10,
      segmentIndex: 1,
      startSec: 10,
      endSec: 20,
      hasAudio: false,
      requestedFps: 10,
      visualRoute: "vertex_gcs_video",
      degraded: false,
      raw,
      paidUsage: {
        inputTokens: 100,
        outputTokens: 20,
        audioInputTokens: 0,
        reasoningTokens: 5,
        costCny: 0.5,
      },
      savedAtIso: "2026-08-27T00:00:00.000Z",
    };
    const createTarget = vi.fn(async (_entry: NativeDeepReadSegmentCacheEntry) => "created" as const);
    const result = await migrateMisplacedNativeDeepReadSegmentCaches({
      seriesKey: "s1",
      episodeIndex: 1,
      durationSec: 20,
      segments,
      sourceDigest,
    }, {
      listAliases: vi.fn(async () => [{ entry: alias, generation: "10", objectName: "ep010" }]),
      listClaimStates: vi.fn(async () => new Map()),
      readTarget: vi.fn(async () => null),
      createTarget,
    });
    expect(result).toEqual({ migratedSegmentIndexes: [], sourceEpisodeIndexes: [] });
    expect(createTarget).not.toHaveBeenCalled();
  });

  it("ep010 同源错位缓存仍有健康 claim 时，ep001 关闭式阻塞且零模型调用", async () => {
    const sourceDigest = "d".repeat(64);
    const segment = { startSec: 0, endSec: 10 };
    const alias: NativeDeepReadSegmentCacheEntry = {
      schemaVersion: NATIVE_DEEP_READ_SEGMENT_CACHE_SCHEMA_VERSION,
      fingerprint: nativeDeepReadSegmentCacheFingerprint({
        sourceDigest,
        episodeIndex: 10,
        episodeDurationSec: 10,
        segment,
        segmentIndex: 0,
        segmentCount: 1,
        hasAudio: false,
      }),
      sourceDigest,
      seriesKey: "s1",
      episodeIndex: 10,
      segmentIndex: 0,
      startSec: 0,
      endSec: 10,
      hasAudio: false,
      requestedFps: 10,
      visualRoute: "vertex_gcs_video",
      degraded: false,
      raw: {},
      paidUsage: {
        inputTokens: 100,
        outputTokens: 20,
        audioInputTokens: 0,
        reasoningTokens: 5,
        costCny: 0.5,
      },
      savedAtIso: "2026-08-27T00:00:00.000Z",
    };
    const createTarget = vi.fn();
    deps.migrateSegmentCaches = vi.fn((input) =>
      migrateMisplacedNativeDeepReadSegmentCaches(input, {
        listAliases: vi.fn(async () => [{ entry: alias, generation: "10", objectName: "ep010" }]),
        listClaimStates: vi.fn(async () => new Map([[10, {
          episodeIndex: 10,
          generation: "7",
          createdAtIso: new Date().toISOString(),
          lastErrorZh: null,
          lastFailedAtIso: null,
          lastHeartbeatIso: null,
        }]])),
        readTarget: vi.fn(async () => null),
        createTarget,
      })) as never;

    const result = await runNativeDeepReadBatch({
      seriesKey: "s1",
      episodes: [{
        episodeIndex: 1,
        sourceUrl: "https://www.douyin.com/video/7641538290936947889",
        durationSec: 10,
        segments: [segment],
        resolveNodes: async () => [],
        recoverMisplacedSourceCache: true,
      }],
    }, deps);

    expect(result.outcomes).toContainEqual(expect.objectContaining({
      episodeIndex: 1,
      status: "failed",
      errorZh: expect.stringMatching(/第10集仍有健康任务占位/),
    }));
    expect(createTarget).not.toHaveBeenCalled();
    expect(deps.runBatch).not.toHaveBeenCalled();
  });
});

const ep = (i: number, over: Partial<NativeDeepReadBatchEpisode> = {}) => ({
  ...episode,
  episodeIndex: i,
  ...over,
});

describe("批次预检：在任何模型动作之前", () => {
  it("清单重复同一集直接拒 —— 实测原先会真的跑两次、付两次钱", async () => {
    await expect(
      runNativeDeepReadBatch({ seriesKey: "s", episodes: [ep(1), ep(1)] }, deps),
    ).rejects.toThrow("重复第1集");
    expect(deps.runBatch).not.toHaveBeenCalled();
    expect(deps.listIngested).not.toHaveBeenCalled();
  });

  it("非法集号零调用拒绝", async () => {
    await expect(
      runNativeDeepReadBatch({ seriesKey: "s", episodes: [ep(0)] }, deps),
    ).rejects.toThrow("1–999");
    expect(deps.runBatch).not.toHaveBeenCalled();
  });

  it("自定义单片可超过五分钟，仍要求完整覆盖且保留整片策略", () => {
    expect(validateNativeDeepReadBatchPlan([
      ep(1, {
        durationSec: 1080,
        segmentSeconds: 1080,
        segments: [{ startSec: 0, endSec: 1080 }],
      }),
    ]).totalVisualCalls).toBe(1);
    expect(() => validateNativeDeepReadBatchPlan([
      ep(1, { durationSec: 1200, segments: [{ startSec: 0, endSec: 1080 }] }),
    ])).toThrow("未完整覆盖全片");
    expect(NATIVE_DEEP_READ_MAX_SEGMENT_SEC).toBe(14400);
    expect(() => validateNativeDeepReadBatchPlan([
      ep(1, { durationSec: 14401, segments: [{ startSec: 0, endSec: 14401 }] }),
    ])).toThrow();
  });

  it("确认281秒时，300秒旧分片在任何模型动作前拒绝", () => {
    expect(() => validateNativeDeepReadBatchPlan([
      ep(1, {
        durationSec: 600,
        segmentSeconds: 281,
        segments: [
          { startSec: 0, endSec: 300 },
          { startSec: 300, endSec: 581 },
          { startSec: 581, endSec: 600 },
        ],
      }),
    ])).toThrow("实际分片未按自定义 281s 计算");
  });

  it("计划确认码绑定实际执行顺序，换集序不能复用旧确认", () => {
    const first = ep(1);
    const second = ep(2);
    const forward = validateNativeDeepReadBatchPlan([first, second], { seriesKey: "s" });
    const reversed = validateNativeDeepReadBatchPlan([second, first], { seriesKey: "s" });
    expect(reversed.planHash).not.toBe(forward.planHash);
  });

  it("计划确认码绑定会进入模型提示词的laneHint", () => {
    const suspense = validateNativeDeepReadBatchPlan([
      ep(1, { laneHintZh: "都市悬疑" }),
    ], { seriesKey: "s" });
    const costume = validateNativeDeepReadBatchPlan([
      ep(1, { laneHintZh: "古装仙侠" }),
    ], { seriesKey: "s" });
    expect(costume.planHash).not.toBe(suspense.planHash);
  });

  it("切片超出片长拒绝", () => {
    expect(() =>
      validateNativeDeepReadBatchPlan([
        ep(1, { durationSec: 100, segments: [{ startSec: 0, endSec: 900 }] }),
      ]),
    ).toThrow("超出片长");
  });

  it("非 HTTPS 来源拒绝", () => {
    expect(() =>
      validateNativeDeepReadBatchPlan([ep(1, { sourceUrl: "http://x/e1" })]),
    ).toThrow("HTTPS");
  });

  it("每段一次调用：视觉调用数=分片数，音频调用恒为 0", () => {
    const many = Array.from({ length: 20 }, (_, i) =>
      ep(i + 1, {
        durationSec: 1200,
        segments: Array.from({ length: 6 }, (_, k) => ({
          startSec: k * 200,
          endSec: (k + 1) * 200,
        })),
      }),
    );
    const plan = validateNativeDeepReadBatchPlan(many);
    expect(plan.totalEpisodes).toBe(20);
    expect(plan.totalSegments).toBe(120);
    expect(plan.totalVisualCalls).toBe(120);
    expect(plan.totalAudioChunks).toBe(0);
    expect(plan.totalModelCalls).toBe(160); // 120段原生读片 + 20集各两批整形
  });

  it("上限由调用方指定，不写死 20", () => {
    const five = [1, 2, 3, 4, 5].map((i) => ep(i));
    expect(() => validateNativeDeepReadBatchPlan(five, { maxEpisodes: 3 })).toThrow("超过上限 3 集");
    expect(validateNativeDeepReadBatchPlan(five, { maxEpisodes: 50 }).totalEpisodes).toBe(5);
  });

  it("同一份清单确认码稳定，改一个字段就变 —— 真跑靠它绑定干跑那份计划", () => {
    const a = validateNativeDeepReadBatchPlan([ep(1)], { seriesKey: "series_a" }).planHash;
    expect(validateNativeDeepReadBatchPlan([ep(1)], { seriesKey: "series_a" }).planHash).toBe(a);
    expect(validateNativeDeepReadBatchPlan([ep(1, { videoFps: 10 })], { seriesKey: "series_a" }).planHash).not.toBe(a);
    expect(() => validateNativeDeepReadBatchPlan([ep(1, { videoFps: 25 })])).toThrow("fps");
    expect(
      validateNativeDeepReadBatchPlan(
        [ep(1, { sourceUrl: "https://example.com/e9" })],
        { seriesKey: "series_a" },
      ).planHash,
    ).not.toBe(a);
    expect(
      validateNativeDeepReadBatchPlan(
        [ep(1, { segments: [
          { startSec: 0, endSec: 299 },
          { startSec: 299, endSec: 599 },
          { startSec: 599, endSec: 899 },
          { startSec: 899, endSec: 1080 },
        ] })],
        { seriesKey: "series_a" },
      ).planHash,
    ).not.toBe(a);
    expect(
      validateNativeDeepReadBatchPlan([ep(1)], { seriesKey: "series_b" }).planHash,
    ).not.toBe(a);
  });
});

describe("并发与计费", () => {
  it("分集入库后先清段缓存，再释放成功 claim", async () => {
    const order: string[] = [];
    deps.clearSegmentCache = vi.fn(async () => { order.push("clear-cache"); });
    deps.acquireClaim = vi.fn(async () => ({
      claimUri: "gs://b/c",
      objectName: "c",
      runId: "r",
      releaseBeforePaidCall: vi.fn(async () => undefined),
      releaseAfterSuccess: vi.fn(async () => { order.push("release-claim"); }),
      heartbeat: vi.fn(async () => {}),
    }));
    const result = await runNativeDeepReadBatch({ seriesKey: "s", episodes: [ep(1)] }, deps);
    expect(result.ingestedCount).toBe(1);
    expect(order).toEqual(["clear-cache", "release-claim"]);
  });

  it("占位在 runner 之前 —— 抢不到就停手，不是跑完才发现重复", async () => {
    deps.acquireClaim = vi.fn(async () => {
      throw new Error("第1集已有精读任务占位；禁止自动重跑");
    });
    await expect(runNativeDeepReadBatch({ seriesKey: "s", episodes: [ep(1)] }, deps))
      .rejects.toThrow("占位");
    expect(deps.runBatch).not.toHaveBeenCalled();
  });

  it("已开始付费的失败当场释放 claim；下一轮立即可重跑（钱账由段缓存守，0826 七条第5条）", async () => {
    let held = false;
    let paidAttempt = 0;
    deps.acquireClaim = vi.fn(async () => {
      if (held) throw new Error("第1集已有精读任务占位；禁止自动重跑");
      held = true;
      return {
        claimUri: "gs://b/c",
        objectName: "c",
        runId: "r",
        releaseBeforePaidCall: vi.fn(async () => { held = false; }),
        releaseAfterSuccess: vi.fn(async () => { held = false; }),
        heartbeat: vi.fn(async () => {}),
      };
    });
    const success = deps.runBatch;
    deps.runBatch = vi.fn(async (input: Parameters<NativeDeepReadExecutionDeps["runBatch"]>[0]) => {
      paidAttempt += 1;
      if (paidAttempt === 1) {
        await input.onModelReceipt?.({ status: "started" } as never);
        throw new Error("模型返回待核对");
      }
      return success(input as never) as never;
    }) as never;

    const first = await runNativeDeepReadBatch({ seriesKey: "s", episodes: [ep(1)] }, deps);
    expect(first.failedCount).toBe(1);
    // 失败即释放：不再留僵尸占位挡路
    expect(held).toBe(false);
    // 下一轮无需人工核销即可重跑；已成段由缓存兜底不重买
    const second = await runNativeDeepReadBatch({ seriesKey: "s", episodes: [ep(1)] }, deps);
    expect(second.ingestedCount).toBe(1);
    expect(deps.runBatch).toHaveBeenCalledTimes(2);
  });

  it("两个批次跑同一集，只有一个抢到占位，模型总共只调一次", async () => {
    let held = false;
    const claim = vi.fn(async () => {
      if (held) throw new Error("已有精读任务占位");
      held = true;
      return {
        claimUri: "gs://b/c",
        objectName: "c",
        runId: "r",
        releaseBeforePaidCall: async () => {},
        releaseAfterSuccess: async () => {},
        heartbeat: vi.fn(async () => {}),
      };
    });
    const shared = { ...deps, acquireClaim: claim } as NativeDeepReadExecutionDeps;
    const settled = await Promise.allSettled([
      runNativeDeepReadBatch({ seriesKey: "s", episodes: [ep(1)] }, shared),
      runNativeDeepReadBatch({ seriesKey: "s", episodes: [ep(1)] }, shared),
    ]);
    expect(shared.runBatch).toHaveBeenCalledTimes(1);
    expect(settled.filter((row) => row.status === "fulfilled")).toHaveLength(1);
    expect(settled.filter((row) => row.status === "rejected")).toHaveLength(1);
  });

  it("门禁拒收也要记成本 —— 钱已经花了，只统计成功卡会算漏", async () => {
    deps.runBatch = vi.fn(async () => ({
      episodes: [{
        episodeIndex: 1,
        result: makeResult({
          segmentCount: 0,
          failedSegmentCount: 3,
          beatGrid: [],
          shotCount: 0,
          usage: { inputTokens: 0, outputTokens: 0, costCny: 2.5 },
        }),
      }],
      usage: { inputTokens: 0, outputTokens: 0, costCny: 2.5 },
      model: "gemini-3.1-pro-preview",
      batchRequestId: "11111111-1111-4111-8111-111111111111",
    })) as never;
    const r = await runNativeDeepReadBatch({ seriesKey: "s", episodes: [ep(1)] }, deps);
    expect(r.failedCount).toBe(1);
    expect(r.totalCostCny).toBeCloseTo(2.5);
  });

  it("模型已返回后入库写入异常：成本照记，占位当场释放（段缓存已保住产出）", async () => {
    const release = vi.fn(async () => undefined);
    deps.acquireClaim = vi.fn(async () => ({
      claimUri: "gs://b/c",
      objectName: "c",
      runId: "r",
      releaseBeforePaidCall: vi.fn(async () => undefined),
      releaseAfterSuccess: release,
      heartbeat: vi.fn(async () => {}),
    }));
    deps.ingest = vi.fn(async () => { throw new Error("入库暂时不可用"); }) as never;
    const r = await runNativeDeepReadBatch({ seriesKey: "s", episodes: [ep(1)] }, deps);
    expect(r.failedCount).toBe(1);
    expect(r.totalCostCny).toBeCloseTo(0.5);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("模型开始前的零成本故障释放全部占位并停止后续集", async () => {
    const releasedTotal = new Map<number, () => number>();
    deps.acquireClaim = vi.fn(async (_seriesKey: string, episodeIndex: number) => {
      const releaseBeforePaidCall = vi.fn(async () => undefined);
      const releaseAfterSuccess = vi.fn(async () => undefined);
      releasedTotal.set(
        episodeIndex,
        () => releaseBeforePaidCall.mock.calls.length + releaseAfterSuccess.mock.calls.length,
      );
      return {
        claimUri: `gs://b/c${episodeIndex}`,
        objectName: `c${episodeIndex}`,
        runId: "r",
        releaseBeforePaidCall,
        releaseAfterSuccess,
      };
    }) as never;
    deps.runBatch = vi.fn(async () => {
      throw new Error("媒体准备未完成");
    }) as never;

    const result = await runNativeDeepReadBatch({ seriesKey: "s", episodes: [ep(1), ep(2)] }, deps);

    // 第 1 集失败即停止后续请求；两集占位全部释放（失败也不留僵尸）
    expect(result.failedCount).toBe(1);
    expect(result.totalCostCny).toBe(0);
    expect(releasedTotal.get(1)!()).toBe(1);
    expect(releasedTotal.get(2)!()).toBe(1);
  });

  it("一集收到付费 started 后失败：成本照记，本集与未触碰集占位全部释放", async () => {
    const releases = new Map<number, ReturnType<typeof vi.fn>>();
    const afterReleases = new Map<number, ReturnType<typeof vi.fn>>();
    deps.acquireClaim = vi.fn(async (_seriesKey: string, episodeIndex: number) => {
      const releaseBeforePaidCall = vi.fn(async () => undefined);
      const releaseAfterSuccess = vi.fn(async () => undefined);
      releases.set(episodeIndex, releaseBeforePaidCall);
      afterReleases.set(episodeIndex, releaseAfterSuccess);
      return {
        claimUri: `gs://b/c${episodeIndex}`,
        objectName: `c${episodeIndex}`,
        runId: "r",
        releaseBeforePaidCall,
        releaseAfterSuccess,
      };
    }) as never;
    deps.runBatch = vi.fn(async (input: {
      onModelReceipt?: (receipt: Record<string, unknown>) => Promise<void> | void;
    }) => {
      await input.onModelReceipt?.({
        stage: "visual_model",
        status: "started",
        route: "vertex_gcs_video",
        episodeIndexes: [1],
        chunkIndex: 0,
        videoCount: 1,
      });
      throw Object.assign(new Error("视觉精读未完成"), {
        nativeDeepReadCostCny: 0.2,
        nativeDeepReadUsage: {
          inputTokens: 30,
          outputTokens: 4,
          costCny: 0.2,
          usingPlanQuota: false,
          receiptComplete: true,
        },
      });
    }) as never;

    const result = await runNativeDeepReadBatch({ seriesKey: "s", episodes: [ep(1), ep(2)] }, deps);

    expect(result.outcomes.find((row) => row.episodeIndex === 1)?.usage).toMatchObject({
      visualInputTokens: 30,
      visualOutputTokens: 4,
      visualPriceEquivalentCny: 0.2,
    });
    expect(result.outcomes.find((row) => row.episodeIndex === 1)?.costCny).toBeCloseTo(0.2);
    // 失败集经 releaseAfterSuccess 路当场释放（不再保留僵尸占位）
    expect(afterReleases.get(1)).toHaveBeenCalledTimes(1);
    expect(releases.get(2)).toHaveBeenCalledTimes(1);
  });

  it("成功集汇总实际成本与耗时（逐集各发一次 runner 调用）", async () => {
    const r = await runNativeDeepReadBatch({ seriesKey: "s", episodes: [ep(1), ep(2)] }, deps);
    expect(r.ingestedCount).toBe(2);
    expect(r.totalCostCny).toBeCloseTo(1.0);
    expect(r.totalElapsedMs).toBeGreaterThanOrEqual(0);
    expect(r.plan.totalSegments).toBe(8);
    expect(deps.runBatch).toHaveBeenCalledTimes(2);
  });
});

describe("单集执行", () => {
  it("开关没开一律不跑 —— 防误触发付费调用的第一道闸", async () => {
    deps.isEnabled = vi.fn(() => false);
    await expect(
      executeAndIngestNativeDeepReadEpisode({ ...episode, seriesKey: "s" }, deps),
    ).rejects.toThrow("开关未开启");
    expect(deps.run).not.toHaveBeenCalled();
  });

  it("跑成功后必经门禁并入库一次", async () => {
    deps.run = vi.fn(async input => {
      const result = makeResult({ keyMoments: [{ atSec: 12, kindZh: "剧情", noteZh: "关键转折" }], sourceDigest: "a".repeat(64) });
      await input.onSegmentRead?.({ episodeIndex: 1, segmentIndex: 0, raw: { keyMoments: result.keyMoments }, sourceDigest: "a".repeat(64),
        preparedVideos: [{ gsUri: "gs://b/seg0.mp4", startSec: 0, endSec: 300, temporaryGcs: { bucket: "b", objectName: "seg0.mp4" }, bytes: 100, hasAudio: false }] });
      return result as never;
    });
    const frame = {
      atSec: 12,
      kindZh: "剧情",
      noteZh: "关键转折",
      objectName: `manhua-template-learn/native-frames/s/ep001/120ds-${"b".repeat(24)}.jpg`,
      mimeType: "image/jpeg" as const,
      bytes: 10,
      sha256: "b".repeat(64),
    };
    deps.extractKeyMomentFrames = vi.fn(async () => [frame]);
    const out = await executeAndIngestNativeDeepReadEpisode({ ...episode, seriesKey: "s" }, deps);
    expect(deps.run).toHaveBeenCalledTimes(1);
    expect(deps.run).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceDurationSec: 1080,
        segments: episode.segments,
      }),
    );
    expect(deps.ingest).toHaveBeenCalledTimes(1);
    expect(deps.extractKeyMomentFrames).toHaveBeenCalledWith(expect.objectContaining({
      seriesKey: "s",
      episodeIndex: 1,
      sourceDigest: "a".repeat(64),
      keyMoments: [{ atSec: 12, kindZh: "剧情", noteZh: "关键转折" }],
    }));
    expect(deps.ingest).toHaveBeenCalledWith(expect.objectContaining({ evidenceFrames: [frame] }));
    expect(out.gcsUri).toBe("gs://b/ep1.json");
    expect(out.usage.model).toBe("gemini-3.1-pro-preview");
    expect(out.usage.usingPlanQuota).toBe(false);
    // 双计防线：音轨已含在视觉调用里，独立音频通道恒为 0
    expect(out.usage.audioCostCny).toBe(0);
    expect(out.usage.audioInputTokens).toBe(0);
  });

  it("门禁不过不写 GCS —— 空卡比没有卡更浪费审批人时间", async () => {
    deps.run = vi.fn(async () => makeResult({ segmentCount: 0, beatGrid: [] }) as never);
    await expect(
      executeAndIngestNativeDeepReadEpisode({ ...episode, seriesKey: "s" }, deps),
    ).rejects.toThrow("未通过入库门禁");
    expect(deps.ingest).not.toHaveBeenCalled();
  });

  it("已中止时连 runner 都不调", async () => {
    const c = new AbortController();
    c.abort();
    await expect(
      executeAndIngestNativeDeepReadEpisode(
        { ...episode, seriesKey: "s", abortSignal: c.signal },
        deps,
      ),
    ).rejects.toThrow("已停止");
    expect(deps.run).not.toHaveBeenCalled();
  });
});

describe("批量发车", () => {
  const three = [1, 2, 3].map((i) => ({ ...episode, episodeIndex: i }));

  it("分集调用逐笔回传回执，结束不自动发系列整理", async () => {
    const checkpoints: Array<{ stage: string; status: string }> = [];
    const baseRunBatch = deps.runBatch;
    deps.runBatch = vi.fn(async (input) => {
      await input.onModelReceipt?.({
        stage: "visual_model",
        status: "started",
        route: "vertex_gcs_video",
        batchRequestId: "11111111-1111-4111-8111-111111111111",
        episodeIndexes: [1],
        chunkIndex: 0,
        videoCount: 1,
      });
      const result = await baseRunBatch(input as never);
      await input.onModelReceipt?.({
        stage: "visual_model",
        status: "completed",
        route: "vertex_gcs_video",
        batchRequestId: "11111111-1111-4111-8111-111111111111",
        episodeIndexes: [1],
        chunkIndex: 0,
        videoCount: 1,
        inputTokens: 100,
        outputTokens: 20,
      });
      return result;
    }) as never;
    deps.aggregateSeries = vi.fn(async (input) => {
      await input.onModelReceipt?.({ stage: "series_aggregation_model", status: "started" });
      await input.onModelReceipt?.({
        stage: "series_aggregation_model",
        status: "completed",
        inputTokens: 10,
        outputTokens: 5,
      });
      return {
        card: { id: "tpl_series_s" },
        gcsUri: "gs://b/tpl_series_s.json",
        sourceEpisodeCount: 1,
        usage: { inputTokens: 10, outputTokens: 5, priceEquivalentCny: 0.1, receiptComplete: true },
      };
    }) as never;

    const result = await runNativeDeepReadBatch({
      seriesKey: "s",
      episodes: [three[0]!],
      onModelCheckpoint: (checkpoint) => { checkpoints.push(checkpoint); },
    }, deps);

    expect(result.ingestedCount).toBe(1);
    expect(checkpoints.map(({ stage, status }) => `${stage}:${status}`)).toEqual([
      "visual_model:started",
      "visual_model:completed",
    ]);
  });

  it("后续分片失败时保留已写入的 1/4 部分卡，缓存不清并把失败留给下次续学", async () => {
    const progress: Array<{ status: string; completedSegments?: number; totalSegments?: number }> = [];
    deps.runBatch = vi.fn(async (input: {
      onSegmentSnapshotCommitted?: (snapshot: unknown) => Promise<void> | void;
      onModelReceipt?: (receipt: unknown) => Promise<void> | void;
    }) => {
      await input.onModelReceipt?.({
        stage: "visual_model",
        status: "started",
        route: "vertex_gcs_video",
        batchRequestId: "11111111-1111-4111-8111-111111111111",
        episodeIndexes: [1],
        chunkIndex: 0,
        videoCount: 1,
      });
      await input.onSegmentSnapshotCommitted?.({
        episodeIndex: 1,
        completedSegmentIndexes: [0],
        learnedThroughSec: 300,
        result: makeResult({
          segmentCount: 1,
          failedSegmentCount: 3,
          attemptedSegments: 4,
          completedSegmentIndexes: [0],
          sourceDigest: "a".repeat(64),
          segmentSnapshotSha256: "b".repeat(64),
          assemblyComplete: false,
        }),
      });
      throw new Error("第2段读取失败");
    }) as never;

    const result = await runNativeDeepReadBatch({
      seriesKey: "s",
      episodes: [three[0]!],
      onProgress: (row) => { progress.push(row); },
    }, deps);

    expect(result).toMatchObject({ ingestedCount: 0, failedCount: 1 });
    expect(deps.ingest).toHaveBeenCalledTimes(1);
    expect(deps.ingest).toHaveBeenCalledWith(expect.objectContaining({
      seriesKey: "s",
      episodeIndex: 1,
      result: expect.objectContaining({
        segmentCount: 1,
        attemptedSegments: 4,
        completedSegmentIndexes: [0],
        assemblyComplete: false,
      }),
    }));
    expect(progress).toContainEqual(expect.objectContaining({
      status: "partial",
      completedSegments: 1,
      totalSegments: 4,
    }));
    expect(progress).toContainEqual(expect.objectContaining({ status: "failed" }));
    expect(deps.clearSegmentCache).not.toHaveBeenCalled();
    expect(deps.aggregateSeries).not.toHaveBeenCalled();
    expect(deps.extractKeyMomentFrames).not.toHaveBeenCalled();
  });

  it("续跑重放旧前缀时面板沿用 GCS 已存进度，不显示倒退", async () => {
    const progress: Array<{ status: string; completedSegments?: number; totalSegments?: number }> = [];
    deps.runBatch = vi.fn(async (input: {
      onSegmentSnapshotCommitted?: (snapshot: unknown) => Promise<void> | void;
    }) => {
      await input.onSegmentSnapshotCommitted?.({
        episodeIndex: 1,
        completedSegmentIndexes: [0],
        learnedThroughSec: 300,
        result: makeResult({
          segmentCount: 1,
          failedSegmentCount: 3,
          attemptedSegments: 4,
          completedSegmentIndexes: [0],
          sourceDigest: "a".repeat(64),
          segmentSnapshotSha256: "b".repeat(64),
          assemblyComplete: false,
        }),
      });
      throw new Error("测试停止");
    }) as never;
    deps.ingest = vi.fn(async () => ({
      card: {
        provenance: {
          nativeVideoDeepRead: {
            successSegments: 3,
            completedSegmentIndexes: [0, 1, 2],
          },
        },
      },
      gcsUri: "gs://b/ep1.json",
      objectName: "o/ep1.json",
      created: false,
    })) as never;

    await runNativeDeepReadBatch({
      seriesKey: "s",
      episodes: [three[0]!],
      onProgress: (row) => { progress.push(row); },
    }, deps);

    expect(progress).toContainEqual(expect.objectContaining({
      status: "partial",
      completedSegments: 3,
      totalSegments: 4,
    }));
    expect(progress).not.toContainEqual(expect.objectContaining({
      status: "partial",
      completedSegments: 1,
    }));
  });

  it("取消后模型迟到返回不入库，已发生用量仍保留", async () => {
    const controller = new AbortController();
    const run = deps.runBatch;
    deps.runBatch = vi.fn(async (...args: Parameters<typeof run>) => { const value = await run(...args); controller.abort(); return value; }) as never;
    const result = await runNativeDeepReadBatch({ seriesKey: "s", episodes: [three[0]!], abortSignal: controller.signal }, deps);
    expect(result.aborted).toBe(true);
    expect(result.ingestedCount).toBe(0);
    expect(result.outcomes[0]?.status).toBe("aborted");
    expect(deps.ingest).not.toHaveBeenCalled();
  });

  it("仅重新整形已入库集仍生成待审卡并保留缓存，普通已入库跳过语义不变", async () => {
    deps.listIngested = vi.fn(async () => new Set([1]));
    const result = await runNativeDeepReadBatch({ seriesKey: "s", episodes: [three[0]!], structuringOnly: true }, deps);
    expect(result.skippedCount).toBe(0);
    expect(result.ingestedCount).toBe(1);
    expect(deps.runBatch).toHaveBeenCalledWith(expect.objectContaining({ structuringOnly: true }));
    expect(deps.clearSegmentCache).not.toHaveBeenCalled();
    expect(deps.extractKeyMomentFrames).not.toHaveBeenCalled();
    expect(deps.ingest).toHaveBeenCalledTimes(1);
  });

  it("确认重学已入库集，保留旧卡直到完整结果，仍持有任务锁与心跳", async () => {
    const relearnRequestId = "11111111-1111-4111-8111-111111111111";
    deps.listIngested = vi.fn(async () => new Set([1]));
    const run = deps.runBatch;
    deps.runBatch = vi.fn(async (...args: Parameters<typeof run>) => {
      await args[0].onSegmentSnapshotCommitted?.({} as never);
      expect(deps.ingest).not.toHaveBeenCalled();
      return run(...args);
    });
    const result = await runNativeDeepReadBatch({ seriesKey: "s", episodes: [{ ...three[0]!, relearnRequestId, recoverMisplacedSourceCache: true }] }, deps);
    expect(result.skippedCount).toBe(0);
    expect(result.ingestedCount).toBe(1);
    expect(deps.runBatch).toHaveBeenCalledWith(expect.objectContaining({ relearnRequestId }));
    expect(deps.acquireClaim).toHaveBeenCalledTimes(1);
    expect((await vi.mocked(deps.acquireClaim).mock.results[0]!.value)?.heartbeat).toHaveBeenCalledTimes(1);
    expect(deps.migrateSegmentCaches).not.toHaveBeenCalled();
    expect(deps.ingest).toHaveBeenCalledTimes(1);
  });

  it("已入库的集直接跳过，不调 runner —— 重跑不重烧", async () => {
    deps.listIngested = vi.fn(async () => new Set([1, 2]));
    const r = await runNativeDeepReadBatch({ seriesKey: "s", episodes: three }, deps);
    expect(r.skippedCount).toBe(2);
    expect(r.ingestedCount).toBe(1);
    expect(deps.runBatch).toHaveBeenCalledTimes(1);
  });

  it("第二次执行从断点继续：第一次入库的集第二次全跳过", async () => {
    const first = await runNativeDeepReadBatch({ seriesKey: "s", episodes: three }, deps);
    expect(first.ingestedCount).toBe(3);
    deps.listIngested = vi.fn(async () => new Set([1, 2, 3]));
    (deps.runBatch as ReturnType<typeof vi.fn>).mockClear();
    const second = await runNativeDeepReadBatch({ seriesKey: "s", episodes: three }, deps);
    expect(second.skippedCount).toBe(3);
    expect(deps.runBatch).not.toHaveBeenCalled();
  });

  it("完成与全部跳过的批量学习均不自动整理系列", async () => {
    const first = await runNativeDeepReadBatch({ seriesKey: "s", episodes: three }, deps);
    expect(first.ingestedCount).toBe(3);
    expect(first.seriesAggregation).toBeUndefined();
    deps.listIngested = vi.fn(async () => new Set([1, 2, 3]));
    const second = await runNativeDeepReadBatch({ seriesKey: "s", episodes: three }, deps);
    expect(second.skippedCount).toBe(3);
    expect(deps.aggregateSeries).not.toHaveBeenCalled();
  });

  it("进度写入失败只告警，不把已入库结果重复改成失败", async () => {
    const result = await runNativeDeepReadBatch({
      seriesKey: "s",
      episodes: [three[0]!],
      onProgress: async () => {
        throw new Error("进度暂存不可用");
      },
    }, deps);
    expect(result.outcomes).toHaveLength(1);
    expect(result.outcomes[0]).toMatchObject({ episodeIndex: 1, status: "ingested" });
    expect(result.failedCount).toBe(0);
    expect(deps.ingest).toHaveBeenCalledTimes(1);
  });

  it("一集门禁失败停止后续集，已入库的集不受影响", async () => {
    deps.runBatch = vi.fn(async (input: { episodes: Array<{ episodeIndex: number; segments: unknown[] }> }) => ({
      episodes: input.episodes.map((episodeRow) => ({
        episodeIndex: episodeRow.episodeIndex,
        result: episodeRow.episodeIndex === 2
          ? makeResult({ segmentCount: 0, failedSegmentCount: 3, beatGrid: [], shotCount: 0 })
          : makeResult(),
      })),
      usage: { inputTokens: 100, outputTokens: 20, costCny: 0.5 },
      model: "gemini-3.1-pro-preview",
      batchRequestId: "11111111-1111-4111-8111-111111111111",
    })) as never;
    const r = await runNativeDeepReadBatch({ seriesKey: "s", episodes: three }, deps);
    // 第 1 集入库；第 2 集门禁失败即停止，第 3 集不再发请求（占位已释放）
    expect(r.ingestedCount).toBe(1);
    expect(r.failedCount).toBe(1);
    expect(r.outcomes.find((o) => o.episodeIndex === 2)?.status).toBe("failed");
    expect(r.outcomes.find((o) => o.episodeIndex === 3)).toBeUndefined();
    expect(deps.runBatch).toHaveBeenCalledTimes(2);
  });

  it("首集模型返回后收到中止：仅保留已付费证据和费用，不入库迟到结果", async () => {
    const c = new AbortController();
    const original = deps.runBatch;
    deps.runBatch = vi.fn(async (input) => {
      c.abort();
      return original(input as never) as never;
    });
    const r = await runNativeDeepReadBatch(
      { seriesKey: "s", episodes: three, abortSignal: c.signal },
      deps,
    );
    expect(r.aborted).toBe(true);
    expect(r.failedCount).toBe(0);
    expect(r.ingestedCount).toBe(0);
    expect(deps.ingest).not.toHaveBeenCalled();
    expect(r.totalCostCny).toBeCloseTo(0.5);
    expect(deps.runBatch).toHaveBeenCalledTimes(1);
    expect(deps.aggregateSeries).not.toHaveBeenCalled();
  });

  it("列已入库集失败时整批停手 —— 把未知当没跑过就是重烧一遍", async () => {
    deps.listIngested = vi.fn(async () => {
      throw new Error("无法核对已入库集，已停止续跑");
    });
    await expect(
      runNativeDeepReadBatch({ seriesKey: "s", episodes: three }, deps),
    ).rejects.toThrow("停止续跑");
    expect(deps.runBatch).not.toHaveBeenCalled();
  });

  it("开关关着时整批拒绝", async () => {
    deps.isEnabled = vi.fn(() => false);
    await expect(
      runNativeDeepReadBatch({ seriesKey: "s", episodes: three }, deps),
    ).rejects.toThrow("开关未开启");
    expect(deps.listIngested).not.toHaveBeenCalled();
  });
});

describe("失败占位自动让位（0826 用户拍板）", () => {
  it("计划标记 reclaimFailedClaim 的集走原子接管，不走普通抢占", async () => {
    await runNativeDeepReadBatch({
      seriesKey: "s1",
      episodes: [{
        episodeIndex: 1,
        sourceUrl: "https://www.douyin.com/video/1",
        durationSec: 60,
        segments: [{ startSec: 0, endSec: 60 }],
        resolveNodes: async () => [],
        reclaimFailedClaim: true,
        recoverMisplacedSourceCache: true,
      }],
    }, deps);
    expect(deps.takeoverClaim).toHaveBeenCalledTimes(1);
    expect(deps.acquireClaim).not.toHaveBeenCalled();
    expect(deps.migrateSegmentCaches).toHaveBeenCalledWith(expect.objectContaining({
      seriesKey: "s1",
      episodeIndex: 1,
    }));
  });

  it("单集入口同样按 reclaim 标记接管，不旁路回普通抢占", async () => {
    await executeAndIngestNativeDeepReadEpisode({
      seriesKey: "s1",
      episodeIndex: 1,
      sourceUrl: "https://www.douyin.com/video/1",
      durationSec: 60,
      segments: [{ startSec: 0, endSec: 60 }],
      resolveNodes: async () => [],
      reclaimFailedClaim: true,
    }, deps);
    expect(deps.takeoverClaim).toHaveBeenCalledTimes(1);
    expect(deps.acquireClaim).not.toHaveBeenCalled();
  });
});

describe("0906 AI Studio 兜底段的音轨路由", () => {
  it("有段走 gemini_api_files_video 时音轨 resolverRoute 跟着走；降级段仍优先记 EvoLink", async () => {
    const { buildNativeDeepReadDirectAudioAnalysis } = await import("./manhuaNativeDeepReadExecution");
    const build = (over: Record<string, unknown>) => buildNativeDeepReadDirectAudioAnalysis({
      durationSec: 60,
      segments: [{ startSec: 0, endSec: 60 }] as never,
      visualResult: { hasAudio: false, degradedFpsSegmentIndexes: [], visualRoutes: ["vertex_gcs_video"], ...over } as never,
    });
    expect(build({ visualRoutes: ["vertex_gcs_video", "gemini_api_files_video"] }).resolverRoute).toBe("gemini_api_files_video");
    expect(build({}).resolverRoute).toBe("vertex_gcs_video");
    expect(build({ visualRoutes: ["gemini_api_files_video"], degradedFpsSegmentIndexes: [1] }).resolverRoute).toBe("evolink_gemini_video");
  });

  it("1110：新卡音轨按实际调用的读片模型落盘（3.8 Flash / 配置新模型），旧卡读取门照认", async () => {
    const { buildNativeDeepReadDirectAudioAnalysis } = await import("./manhuaNativeDeepReadExecution");
    const { parseManhuaNativeAudioAnalysis } = await import("../../shared/manhuaNativeAudioAnalysis");
    for (const model of ["gemini-3.8-flash", "gemini-3.9-flash", "gemini-4-argon", "gemini-3.1-pro-preview"]) {
      const card = buildNativeDeepReadDirectAudioAnalysis({
        durationSec: 60,
        segments: [{ startSec: 0, endSec: 60 }] as never,
        visualResult: { model, hasAudio: false, degradedFpsSegmentIndexes: [], visualRoutes: ["vertex_gcs_video"] } as never,
      });
      expect([card.model, card.resolverModel]).toEqual([model, model]);
      expect(parseManhuaNativeAudioAnalysis(JSON.parse(JSON.stringify(card)))?.model).toBe(model);
    }
  });
});


describe("本地原片执行与证据消费者", () => {
  it("服务端身份传到批次读片和关键帧，不调用远端节点解析", async () => {
    const localVideoUpload = { userId: "1", uploadId: "12345678-1234-4123-8123-123456789abc", sha256: "a".repeat(64) };
    const sourceRef = buildManhuaLocalVideoSourceRef(localVideoUpload);
    const resolveNodes = vi.fn(async () => { throw new Error("禁止本地原片走远端下载"); });
    const result = await runNativeDeepReadBatch({ seriesKey: "s", episodes: [{ ...episode,
      sourceUrl: sourceRef, provenanceSourceRef: sourceRef, localVideoUpload, resolveNodes }] }, deps);
    expect(result.ingestedCount).toBe(1);
    expect(deps.runBatch).toHaveBeenCalledWith(expect.objectContaining({ episodes: [expect.objectContaining({ localVideoUpload })] }));
    // 旧runner夹具不回传GCS分片：明确缺图，不能因此重新读取原片。
    expect(deps.extractKeyMomentFrames).not.toHaveBeenCalled();
    expect(resolveNodes).not.toHaveBeenCalled();
    expect(deps.ingest).toHaveBeenCalledWith(expect.objectContaining({ sourceUrl: sourceRef }));
    expect(JSON.stringify(result)).not.toContain("localPath");
  });
});


describe("GCS截图接入正式入库", () => {
  it("单集在runner返回前抽帧，不再解析源站且只抽一次", async () => {
    const result = makeResult({ keyMoments: [{ atSec: 305, kindZh: "剧情", noteZh: "长片后段" }] }) as never;
    const preparedVideos = [{ gsUri: "gs://b/seg1.mp4", startSec: 300, endSec: 600,
      temporaryGcs: { bucket: "b", objectName: "seg1.mp4" }, bytes: 100, hasAudio: true }];
    const resolveNodes = vi.fn(async () => { throw new Error("原站已不可用"); });
    deps.extractKeyMomentFrames = vi.fn(async () => [{ atSec: 305, kindZh: "剧情", noteZh: "长片后段",
      objectName: "manhua-template-learn/native-frames/s/305.jpg", mimeType: "image/jpeg" as const, bytes: 10, sha256: "b".repeat(64) }]);
    deps.run = vi.fn(async (input) => {
      await input.onSegmentRead?.({ episodeIndex: 1, segmentIndex: 1, raw: { keyMoments: [{ atSec: 305, kindZh: "剧情", noteZh: "长片后段" }] }, sourceDigest: "a".repeat(64), preparedVideos });
      return result;
    });
    await executeAndIngestNativeDeepReadEpisode({ ...episode, seriesKey: "s", resolveNodes }, deps);
    expect(resolveNodes).not.toHaveBeenCalled();
    expect(deps.extractKeyMomentFrames).toHaveBeenCalledTimes(1);
    expect(deps.extractKeyMomentFrames).toHaveBeenCalledWith(expect.objectContaining({ preparedSegments: preparedVideos, mediaNodes: [] }));
    expect(deps.ingest).toHaveBeenCalledTimes(1);
  });
});


describe("分片截图持久化与不重复读片", () => {
  const moment = { atSec: 12, kindZh: "剧情", noteZh: "转折" };
  const frame = { ...moment, objectName: "manhua-template-learn/native-frames/s/12.jpg", mimeType: "image/jpeg" as const, bytes: 10, sha256: "b".repeat(64) };
  const event = { episodeIndex: 1, segmentIndex: 0, raw: { keyMoments: [moment] }, sourceDigest: "a".repeat(64),
    preparedVideos: [{ gsUri: "gs://b/seg0.mp4", startSec: 0, endSec: 300, temporaryGcs: { bucket: "b", objectName: "seg0.mp4" }, bytes: 100, hasAudio: false }] };

  it("旧JSON缺截图来源时复用上传即保存的媒体索引，不解析原站", async () => {
    deps.readPreparedVideo = vi.fn(async () => ({ ...event.preparedVideos[0]!, reusable: true }));
    deps.extractKeyMomentFrames = vi.fn(async () => [frame]);
    deps.run = vi.fn(async input => {
      await input.onSegmentRead?.({ ...event, preparedVideos: [] });
      return makeResult({ keyMoments: [moment] }) as never;
    });
    const resolveNodes = vi.fn(async () => { throw new Error("不应回源"); });
    await executeAndIngestNativeDeepReadEpisode({ ...episode, seriesKey: "s", resolveNodes }, deps);
    expect(deps.readPreparedVideo).toHaveBeenCalledWith(expect.objectContaining({ seriesKey: "s", sourceDigest: "a".repeat(64), startSec: 0, endSec: 300 }), undefined);
    expect(deps.extractKeyMomentFrames).toHaveBeenCalledWith(expect.objectContaining({ preparedSegments: [expect.objectContaining({ reusable: true })], mediaNodes: [] }));
    expect(resolveNodes).not.toHaveBeenCalled();
  });

  it("同一响应及段缓存提交只截一次，先保存索引再返回runner，模型不二次调用", async () => {
    deps.extractKeyMomentFrames = vi.fn(async () => [frame]);
    deps.writeFrameManifest = vi.fn(async () => {});
    deps.readFrameManifest = vi.fn(async () => undefined);
    deps.run = vi.fn(async input => {
      await input.onSegmentRead?.(event);
      expect(deps.writeFrameManifest).toHaveBeenCalledTimes(1);
      await input.onSegmentRead?.(event);
      return makeResult({ keyMoments: [moment] }) as never;
    });
    await executeAndIngestNativeDeepReadEpisode({ ...episode, seriesKey: "s" }, deps);
    expect(deps.run).toHaveBeenCalledTimes(1);
    expect(deps.extractKeyMomentFrames).toHaveBeenCalledTimes(1);
    expect(deps.readFrameManifest).toHaveBeenCalledTimes(1);
    expect(deps.ingest).toHaveBeenCalledWith(expect.objectContaining({ evidenceFrames: [frame] }));
  });

  it("恢复已存截图不解析源站，不执行ffmpeg，不增加模型调用", async () => {
    deps.readFrameManifest = vi.fn(async () => [frame]);
    const resolveNodes = vi.fn(async () => { throw new Error("不应重新解析源站"); });
    deps.run = vi.fn(async input => {
      await input.onSegmentRead?.({ ...event, preparedVideos: [] });
      return makeResult({ keyMoments: [moment] }) as never;
    });
    await executeAndIngestNativeDeepReadEpisode({ ...episode, seriesKey: "s", resolveNodes }, deps);
    expect(resolveNodes).not.toHaveBeenCalled();
    expect(deps.extractKeyMomentFrames).not.toHaveBeenCalled();
    expect(deps.run).toHaveBeenCalledTimes(1);
    expect(deps.ingest).toHaveBeenCalledWith(expect.objectContaining({ evidenceFrames: [frame] }));
  });

  it.each([new Error("gcs_download_failed:503:unavailable"), new SyntaxError("索引JSON损坏")])("索引读取失败仍从现有GCS分片截图，不回源或重读模型：%s", async (error) => {
    deps.readFrameManifest = vi.fn(async () => { throw error; });
    deps.extractKeyMomentFrames = vi.fn(async () => [frame]);
    deps.writeFrameManifest = vi.fn(async () => {});
    const resolveNodes = vi.fn(async () => { throw new Error("不应重新解析源站"); });
    deps.run = vi.fn(async input => {
      await input.onSegmentRead?.(event);
      await input.onSegmentRead?.(event);
      return makeResult({ keyMoments: [moment] }) as never;
    });
    await executeAndIngestNativeDeepReadEpisode({ ...episode, seriesKey: "s", resolveNodes }, deps);
    expect(resolveNodes).not.toHaveBeenCalled();
    expect(deps.run).toHaveBeenCalledTimes(1);
    expect(deps.extractKeyMomentFrames).toHaveBeenCalledTimes(1);
    expect(deps.extractKeyMomentFrames).toHaveBeenCalledWith(expect.objectContaining({ mediaNodes: [], preparedSegments: event.preparedVideos }));
    expect(deps.writeFrameManifest).toHaveBeenCalledWith(expect.any(String), [frame]);
    expect(deps.ingest).toHaveBeenCalledWith(expect.objectContaining({ evidenceFrames: [frame] }));
  });

  it("逐片截图首试加5次重试，整形前再次补截仍失败则阻止入库，不重读", async () => {
    deps.extractKeyMomentFrames = vi.fn(async () => { throw new Error("抽帧失败"); });
    deps.run = vi.fn(async input => {
      await input.onSegmentRead?.(event);
      await input.onSegmentRead?.(event);
      expect(deps.extractKeyMomentFrames).toHaveBeenCalledTimes(6);
      await input.beforeStructuring?.({ segments: [event] });
      return makeResult({ keyMoments: [moment] }) as never;
    });
    await expect(executeAndIngestNativeDeepReadEpisode({ ...episode, seriesKey: "s" }, deps)).rejects.toThrow("禁止进入整形");
    expect(deps.run).toHaveBeenCalledTimes(1);
    expect(deps.extractKeyMomentFrames).toHaveBeenCalledTimes(12);
    expect(deps.ingest).not.toHaveBeenCalled();
  });
});


it("GCS分片及截图索引均缺失时禁止回源探测或再次读模型", async () => {
  const moment = { atSec: 12, kindZh: "剧情", noteZh: "关键转折" };
  const resolveNodes = vi.fn(async () => { throw new Error("截图不许回源"); });
  deps.readFrameManifest = vi.fn(async () => undefined);
  deps.run = vi.fn(async input => {
    await input.onSegmentRead?.({ episodeIndex: 1, segmentIndex: 0, raw: { keyMoments: [moment] }, sourceDigest: "a".repeat(64), preparedVideos: [] });
    return makeResult({ keyMoments: [moment] }) as never;
  });
  await executeAndIngestNativeDeepReadEpisode({ ...episode, seriesKey: "s", resolveNodes }, deps);
  expect(resolveNodes).not.toHaveBeenCalled();
  expect(deps.run).toHaveBeenCalledTimes(1);
  expect(deps.extractKeyMomentFrames).not.toHaveBeenCalled();
  expect(deps.ingest).toHaveBeenCalledWith(expect.objectContaining({ evidenceFrames: [] }));
});


it("批次入口按分片响应立即保存，乱序到达仍按最终秒位汇总且不回源", async () => {
  const moments = [12, 312].map(atSec => ({ atSec, kindZh: "剧情", noteZh: `转折${atSec}` }));
  const frames = moments.map(moment => ({ ...moment, objectName: `manhua-template-learn/native-frames/s/${moment.atSec}.jpg`, mimeType: "image/jpeg" as const, bytes: 10, sha256: "b".repeat(64) }));
  const resolveNodes = vi.fn(async () => { throw new Error("禁止回源"); });
  deps.extractKeyMomentFrames = vi.fn(async (input: Parameters<NativeDeepReadExecutionDeps["extractKeyMomentFrames"]>[0]) => frames.filter(frame => input.keyMoments?.some(moment => moment.atSec === frame.atSec)));
  deps.writeFrameManifest = vi.fn(async () => {});
  deps.runBatch = vi.fn(async input => {
    for (const segmentIndex of [1, 0]) {
      await input.onSegmentRead?.({ episodeIndex: 1, segmentIndex, raw: { keyMoments: [moments[segmentIndex]] }, sourceDigest: "a".repeat(64),
        preparedVideos: [{ gsUri: `gs://b/seg${segmentIndex}.mp4`, ...episode.segments[segmentIndex], temporaryGcs: { bucket: "b", objectName: `seg${segmentIndex}.mp4` }, bytes: 100, hasAudio: false }] });
    }
    expect(deps.writeFrameManifest).toHaveBeenCalledTimes(2);
    return { episodes: [{ episodeIndex: 1, result: makeResult({ keyMoments: moments }) }], usage: { inputTokens: 100, outputTokens: 20, costCny: 0.5 }, model: "gemini-3.1-pro-preview", usingPlanQuota: false, batchRequestId: "11111111-1111-4111-8111-111111111111" } as never;
  });
  const result = await runNativeDeepReadBatch({ seriesKey: "s", episodes: [{ ...episode, resolveNodes }] }, deps);
  expect(result.ingestedCount).toBe(1);
  expect(deps.runBatch).toHaveBeenCalledTimes(1);
  expect(resolveNodes).not.toHaveBeenCalled();
  expect(deps.ingest).toHaveBeenCalledWith(expect.objectContaining({ evidenceFrames: frames }));
});


describe("乱序保存的视频分片内容",()=>{
 it("第3片先完成即可写入部分提案，声音记录保持chunkIndex2和原秒窗；首片未读不清缓存",async()=>{
  const {buildNativeDeepReadProposalCard}=await import("./manhuaNativeDeepReadIngest");
  const {parseManhuaViralTemplateCard}=await import("../../shared/manhuaViralTemplateBank");
  deps.ingest=vi.fn(async(input)=>{const card=buildNativeDeepReadProposalCard(input);if(!card)throw new Error("真实装卡拒收");return {card,gcsUri:"gs://b/partial.json",objectName:"partial.json",created:true};});
  deps.runBatch=vi.fn(async(input)=>{
   await input.onSegmentSnapshotCommitted?.({episodeIndex:1,completedSegmentIndexes:[2],learnedThroughSec:900,
    result:makeResult({segmentCount:1,attemptedSegments:4,failedSegmentCount:3,completedSegmentIndexes:[2],
     sourceDigest:"a".repeat(64),segmentSnapshotSha256:"b".repeat(64),assemblyComplete:false,hasAudio:true,audioInputTokens:100,
     beatGrid:makeResult().beatGrid.map(row=>({...row,atSec:row.atSec+600,endSec:row.endSec+600})),
     resolvedAudioChunks:[{chunkIndex:2,analysis:{audioTrack:[{fromSec:0,toSec:300,emotionArcZh:"压迫",toneZh:"克制",sfxZh:"",bgmZh:"",atmosphereZh:"",silenceZh:"",cues:[{atSec:5,kind:"sfx",detailZh:"撞击"}]}],audioBeatStructureZh:"持续推进",mixNotesZh:"人声居中",reusableAudioZh:"保留留白",genAudioHintZh:"克制表现"}}]}) as never});
   throw new Error("首片尚未完成");
  });
  const result=await runNativeDeepReadBatch({seriesKey:"s",episodes:[{...episode,videoFps:12}]},deps);
  expect(result.failedCount).toBe(1);expect(deps.ingest).toHaveBeenCalledTimes(1);
  const output=await vi.mocked(deps.ingest).mock.results[0]!.value;
  const card=parseManhuaViralTemplateCard(JSON.parse(JSON.stringify(output.card)));
  expect(card?.provenance?.nativeVideoDeepRead?.completedSegmentIndexes).toEqual([2]);
  expect(card?.audioStory?.coveredChunks).toEqual([{index:2,startSec:600,endSec:900}]);
  expect(card?.audioStory?.audioTrack[0]).toMatchObject({fromSec:600,toSec:900,cues:[{atSec:605,kind:"sfx",detailZh:"撞击"}]});
  expect(deps.clearSegmentCache).not.toHaveBeenCalled();
 });
});


it("失败恢复通道只透传到服务端指定集，不影响新集", async () => {
  await runNativeDeepReadBatch({ seriesKey: "s", readModel: "gemini-4-hydrogen",
    episodes: [ep(1), ep(2)], evolinkOnlyEpisodeIndexes: [1] }, deps);
  const calls = vi.mocked(deps.runBatch).mock.calls.map(([input]) => ({ index: input.episodes[0]!.episodeIndex, only: input.evolinkOnly }));
  expect(calls).toEqual([{ index: 1, only: true }, { index: 2, only: false }]);
});
