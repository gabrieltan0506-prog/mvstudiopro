/**
 * 读档链回归（0911 用户令）：三条链（主提炼 / 挑页 / 派生）消费**同一份**顺序定义；
 * 读档二选一（DeepSeek V4.1 Flash / GLM 5.3 Flash），选中的那档两家供应商先跑完，
 * 12-09 起：分段读档 FlashX → GLM 5.4；标准 GLM 5.4；优良 Hydrogen→Neon→Carbon→GLM 5.4；OpenRouter 的 GLM 跳锁 Z.AI 自营。
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  KNOWLEDGE_CARD_DEEPSEEK_FIRST_ORDER,
  KNOWLEDGE_CARD_GLM_FIRST_ORDER,
  KNOWLEDGE_CARD_CHUNK_READ_ORDER,
  KNOWLEDGE_CARD_STANDARD_ORDER,
  KNOWLEDGE_CARD_PREMIUM_ORDER,
  knowledgeCardTierOrderForModel,
  KNOWLEDGE_CARD_PREMIUM_FALLBACK_TAIL,
  filterConfiguredSteps,
  openRouterProviderLockForTier,
  type KnowledgeCardGatewayStep,
} from "./knowledgeCardGatewayOrder";
import {
  __setKnowledgeCardDistillGatewayInvokerForTest,
  distillGatewayChain,
  makeKnowledgeCardPageSelector,
} from "./knowledgeCardDistill";
import { pageTriageTestHooks } from "./knowledgeCardPageTriage";
import {
  KNOWLEDGE_CARD_DISTILL_MODEL_DEEPSEEK,
  KNOWLEDGE_CARD_DISTILL_MODEL_GLM,
  KNOWLEDGE_CARD_DISTILL_MODEL_GLM54,
  KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN,
} from "../../shared/knowledgeCardDistillModels";

afterEach(() => {
  vi.unstubAllEnvs();
  __setKnowledgeCardDistillGatewayInvokerForTest(null);
});

const ALL = { evolink: true, openrouter: true };
const label = (s: KnowledgeCardGatewayStep) => `${s.gateway}:${s.tier}`;
const allKeys = () => {
  vi.stubEnv("EVOLINK_API_KEY", "e");
  vi.stubEnv("OPENROUTER_API_KEY", "o");
};

describe("唯一顺序定义", () => {
  it("12-09：分段读档两档固定 FlashX → GLM 5.4，GLM 一律 EvoLink 先、OpenRouter 后；DeepSeek 退出读档", () => {
    expect(KNOWLEDGE_CARD_CHUNK_READ_ORDER.map(label)).toEqual([
      "evolink:glm",
      "openrouter:glm",
      "evolink:glm54",
      "openrouter:glm54",
    ]);
    expect(KNOWLEDGE_CARD_CHUNK_READ_ORDER.some((s) => s.tier === "deepseek")).toBe(false);
  });

  it("12-09：标准档 GLM 5.4 两家；优良档 Hydrogen → Neon → Carbon（Vertex）、都打不通落 GLM 5.4", () => {
    expect(KNOWLEDGE_CARD_STANDARD_ORDER.map(label)).toEqual(["evolink:glm54", "openrouter:glm54"]);
    expect(KNOWLEDGE_CARD_PREMIUM_ORDER.map(label)).toEqual(["vertex:hydrogen", "vertex:neon", "vertex:carbon", "evolink:glm54", "openrouter:glm54"]);
    expect(knowledgeCardTierOrderForModel(KNOWLEDGE_CARD_DISTILL_MODEL_GLM54)).toBe(KNOWLEDGE_CARD_STANDARD_ORDER);
    expect(knowledgeCardTierOrderForModel(KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN)).toBe(KNOWLEDGE_CARD_PREMIUM_ORDER);
  });

  it("没配 Vertex 时滤掉 Hydrogen 跳，GLM 5.4 顺序不变", () => {
    expect(filterConfiguredSteps(KNOWLEDGE_CARD_PREMIUM_ORDER, ALL).map(label)).toEqual(["evolink:glm54", "openrouter:glm54"]);
    expect(filterConfiguredSteps(KNOWLEDGE_CARD_PREMIUM_ORDER, { ...ALL, vertex: true }).map(label)).toEqual(KNOWLEDGE_CARD_PREMIUM_ORDER.map(label));
  });

  it("旧顺序常量保留（过渡），内容不变", () => {
    expect(KNOWLEDGE_CARD_DEEPSEEK_FIRST_ORDER.map(label)).toEqual(["openrouter:deepseek", "evolink:deepseek", "openrouter:glm", "evolink:glm"]);
    expect(KNOWLEDGE_CARD_GLM_FIRST_ORDER.map(label)).toEqual(["openrouter:glm", "evolink:glm", "openrouter:deepseek", "evolink:deepseek"]);
    expect(KNOWLEDGE_CARD_PREMIUM_FALLBACK_TAIL.map(label)).toEqual(["openrouter:glm", "evolink:glm"]);
  });

  it("OpenRouter provider 锁：DeepSeek 跳锁 DeepSeek、GLM / GLM 5.4 跳锁 Z.AI、Hydrogen / Neon 不锁", () => {
    expect(openRouterProviderLockForTier("deepseek")).toEqual({ order: ["DeepSeek"], allow_fallbacks: false });
    expect(openRouterProviderLockForTier("glm")).toEqual({ order: ["Z.AI"], allow_fallbacks: false, require_parameters: true });
    expect(openRouterProviderLockForTier("glm54")).toEqual({ order: ["Z.AI"], allow_fallbacks: false, require_parameters: true });
    expect(openRouterProviderLockForTier("hydrogen")).toBeNull();
    expect(openRouterProviderLockForTier("neon")).toBeNull();
  });

  it("主提炼（分段读档）链两档都是固定读档顺序按钥匙过滤的结果", () => {
    allKeys();
    expect(distillGatewayChain(KNOWLEDGE_CARD_DISTILL_MODEL_GLM54)).toEqual(filterConfiguredSteps(KNOWLEDGE_CARD_CHUNK_READ_ORDER, ALL));
    expect(distillGatewayChain(KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN)).toEqual(filterConfiguredSteps(KNOWLEDGE_CARD_CHUNK_READ_ORDER, ALL));
  });
});

const SHEET = [{ index: 1, pageNumbers: [1, 2, 3], imageUrl: "https://signed/s1.jpg", gcsUri: "gs://b/s1.jpg" }];

describe("挑页按所选档位走同一份顺序", () => {
  it("选 GLM：不打 DeepSeek 视觉专链，直接从 OpenRouter GLM 起跳", async () => {
    allKeys();
    const visionCalls: string[] = [];
    const hops: string[] = [];
    __setKnowledgeCardDistillGatewayInvokerForTest(async (p) => {
      hops.push(`${p.gateway}:${p.tier ?? "?"}`);
      return '{"pages":[{"page":2,"reason":"表格"}]}';
    });
    const picked = await pageTriageTestHooks.run(
      { chat: (async (gw: { name: string }) => { visionCalls.push(gw.name); throw new Error("不该走视觉跳"); }) as never },
      () => makeKnowledgeCardPageSelector(KNOWLEDGE_CARD_DISTILL_MODEL_GLM)(SHEET as never, 3),
    );
    expect(visionCalls).toEqual([]);
    expect(hops).toEqual(["openrouter:glm"]);
    expect(picked).toEqual([{ pageNumber: 2, reason: "表格" }]);
  });

  it("选 DeepSeek：两家 DeepSeek 视觉都挂 → 降档尾段从 OpenRouter GLM 起跳，坏 JSON 跳内判失败换下一跳", async () => {
    allKeys();
    const hops: string[] = [];
    __setKnowledgeCardDistillGatewayInvokerForTest(async (p) => {
      hops.push(`${p.gateway}:${p.tier ?? "?"}`);
      if (p.gateway === "openrouter") return "抱歉，我看不清这些图片";
      return '{"pages":[{"page":3,"reason":"图解"}]}';
    });
    const picked = await pageTriageTestHooks.run(
      { chat: (async () => { throw new Error("vision down"); }) as never },
      () => makeKnowledgeCardPageSelector(KNOWLEDGE_CARD_DISTILL_MODEL_DEEPSEEK)(SHEET as never, 3),
    );
    expect(hops).toEqual(["openrouter:glm", "evolink:glm"]);
    expect(picked).toEqual([{ pageNumber: 3, reason: "图解" }]);
  });

  it("合法空表 {\"pages\":[]} 是成功：不套 20 字下限、不再换跳", async () => {
    allKeys();
    const hops: string[] = [];
    __setKnowledgeCardDistillGatewayInvokerForTest(async (p) => {
      hops.push(p.gateway);
      return '{"pages":[]}';
    });
    const picked = await pageTriageTestHooks.run(
      { chat: (async () => { throw new Error("vision down"); }) as never },
      () => makeKnowledgeCardPageSelector(KNOWLEDGE_CARD_DISTILL_MODEL_DEEPSEEK)(SHEET as never, 3),
    );
    expect(hops).toEqual(["openrouter"]);
    expect(picked).toEqual([]);
  });
});

describe("派生链按 receipt 档位走同一份顺序", () => {
  it("12-09：标准（GLM 5.4）EvoLink→OpenRouter；优良 Hydrogen→GLM 5.4；旧 receipt 迁档", async () => {
    allKeys();
    vi.resetModules();
    const mod = await import("./knowledgeCardLevelDerive");
    const build = (mod as unknown as {
      __testDeriveGateways?: (m?: string) => Array<{ name: string; tier: string; model: string }>;
    }).__testDeriveGateways;
    if (!build) {
      expect.fail("缺少 __testDeriveGateways 导出");
      return;
    }
    const std = build(KNOWLEDGE_CARD_DISTILL_MODEL_GLM54);
    expect(std.map((g) => `${g.name}:${g.tier}`)).toEqual(KNOWLEDGE_CARD_STANDARD_ORDER.map(label));
    expect(std[0]).toMatchObject({ name: "evolink", model: "glm-5.4" });
    expect(std[1]).toMatchObject({ name: "openrouter", model: "z-ai/glm-5.4" });
    expect(std.some(g => /deepseek|qwen/i.test(g.model))).toBe(false); // 不得回到已拿掉的模型

    const premium = build(KNOWLEDGE_CARD_DISTILL_MODEL_HYDROGEN).map((g) => `${g.name}:${g.tier}`);
    expect(premium.slice(-2)).toEqual(KNOWLEDGE_CARD_STANDARD_ORDER.map(label));

    // 旧 receipt：deepseek（旧标准）→ 标准链；flashx（旧优良）→ 优良链
    expect(build(KNOWLEDGE_CARD_DISTILL_MODEL_DEEPSEEK).map((g) => `${g.name}:${g.tier}`)).toEqual(KNOWLEDGE_CARD_STANDARD_ORDER.map(label));
    expect(build(KNOWLEDGE_CARD_DISTILL_MODEL_GLM).map((g) => `${g.name}:${g.tier}`)).toEqual(premium);
  });
});
