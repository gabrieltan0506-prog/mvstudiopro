/**
 * 成文调用：复用创作顾问三跳回退链（server/services/creativeHopChain.ts runCreativeHopChain +
 * creativeLlmHops.ts CREATIVE_LLM_HOPS / invokeCreativeHop）：GLM@EvoLink → GLM@OpenRouter → DeepSeek v4.1 Flash 1017。
 * 每跳：调用 → JSON 解析 → 校验；写坏（解析 / 校验不过）先带原因重写一次，仍不过切下一跳；超时 / 断流 / HTTP 错直接切下一跳。
 * 证据：每跳 request / raw（或 error）/ decoded / rejected / parsed 与 hop-used / hop-exhausted 由 save 永久落档（只增不删）。
 */
import { runCreativeHopChain, type HopSave } from "../creativeHopChain";
import { CREATIVE_LLM_HOPS, invokeCreativeHop, type CreativeLlmHop } from "../creativeLlmHops";
import { BAZI_MODEL_TIMEOUT_MS } from "./constants";
import { withRepairNote } from "./prompts";

export type BaziInvokeHop = (
  hop: CreativeLlmHop,
  instructions: string,
  input: unknown,
  save: HopSave,
) => Promise<{ text: string; model: string; inputSha256?: string; elapsedMs?: number }>;

export type BaziWriterDeps = { hops: readonly CreativeLlmHop[]; invoke: BaziInvokeHop };

export const realBaziWriterDeps: BaziWriterDeps = {
  hops: CREATIVE_LLM_HOPS,
  invoke: (hop, instructions, input, save) => invokeCreativeHop(hop, instructions, input, save, { timeoutMs: BAZI_MODEL_TIMEOUT_MS }),
};

export type BaziWriteUsed = { hop: number; label: string; model: string; rewritten: boolean; failuresZh: string[] };

/** 一次成文（开篇或一个勾选项）走完整回退链；三跳全败抛错（原因只进服务端日志与证据）。 */
export async function writeWithFallback<T>(
  deps: BaziWriterDeps,
  save: HopSave,
  instructions: string,
  payload: unknown,
  accept: (decoded: unknown) => T,
): Promise<{ value: T; used: BaziWriteUsed }> {
  const result = await runCreativeHopChain(
    deps.hops,
    "compose",
    save,
    (hop, hopSave, repair) => deps.invoke(hop, repair ? withRepairNote(instructions, repair.reasonZh) : instructions, payload, hopSave),
    async (decoded, hopSave) => {
      const value = accept(decoded);
      await hopSave("parsed", value);
      return value;
    },
  );
  const used = result.used as { hop: number; label: string; model: string; rewritten: boolean; failuresZh: string[] };
  return { value: result.value, used: { hop: used.hop, label: used.label, model: used.model, rewritten: used.rewritten, failuresZh: [...used.failuresZh] } };
}

/** 并发上限执行；任一失败即让整体失败（已在跑的照常结束，不再启动新的）。 */
export async function runWithConcurrency<T>(limit: number, tasks: Array<() => Promise<T>>, signal?: AbortSignal): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let next = 0;
  let failed: unknown;
  let hasFailed = false;
  const worker = async () => {
    while (!hasFailed && next < tasks.length) {
      signal?.throwIfAborted();
      const i = next++;
      try {
        results[i] = await tasks[i]!();
      } catch (error) {
        if (!hasFailed) { hasFailed = true; failed = error; }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, tasks.length)) }, worker));
  if (hasFailed) throw failed;
  return results;
}

/**
 * 全单共用的并发限流器：同一时刻最多 limit 个调用在跑，其余排队；signal 中止后排队的不再启动（直接拒绝）。
 * 逐月调用要等该项主调用写完才能入队，因此不能用一次性任务表，改用限流器按需提交。
 */
export function createLimiter(limit: number, signal?: AbortSignal) {
  let active = 0;
  const queue: Array<() => void> = [];
  const next = () => {
    if (active >= limit) return;
    const run = queue.shift();
    if (run) run();
  };
  signal?.addEventListener("abort", () => { while (queue.length) queue.shift()!(); }, { once: true });
  return function run<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const start = () => {
        if (signal?.aborted) { reject(signal.reason ?? new Error("aborted")); return; }
        active += 1;
        fn().then(resolve, reject).finally(() => { active -= 1; next(); });
      };
      queue.push(start);
      next();
    });
  };
}
