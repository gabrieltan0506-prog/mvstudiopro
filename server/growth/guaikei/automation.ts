import { assertGuaikeiLiveStore } from "./offlineRestore";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { defaultGuaikeiSettings, guaikeiSettingsSchema, guaikeiPlatforms, GUAIKEI_LEGACY_WINDOW_HOURS, GUAIKEI_WINDOW_HOURS, type GuaikeiSettings, type GuaikeiRequest, type GuaikeiJob } from "../../../shared/guaikei";
import { withGrowthStoreMutationLock } from "../growthStoreMutationLock";
import { guaikeiService, type GuaikeiService } from "./service";
import { readGuaikeiBalance, readGuaikeiLedger, type GuaikeiLedger } from "./balance";

type Platform = GuaikeiRequest["platform"];
type Run = { id: string; owner: number; platform: Platform; reason: string; at: string;
  requests: GuaikeiRequest[]; jobIds: string[];
  /** skipped：报告采集因总开关关闭 / 平台未开启 / 仅手动 / 未配置而未发起（不花钱，仅留记录；不算失败，不进异常栏）。 */
  status: "claimed" | "submitted" | "failed" | "skipped"; error?: string;
  /** 真正的失败原因（2026-12-01：台账写满后只剩「采集未能继续」，站长看不到原因）。`reason` 已是排程原因，故另起字段。 */
  failureReason?: string;
  /** 趋势报告生成时采集（2026-12-01）：所属报告任务 id；只有这类轮次有。 */
  reportId?: string;
  /** 报告冻结外部资料时这一轮的结局（等到了 / 等待超时 / 被拒等），供调试面板核对。 */
  reportOutcome?: string;
  /** skipped 轮次的类别：disabled（总开关 / 平台未开启 / 仅手动）或 unconfigured（没有所属管理员）。 */
  refusal?: "disabled" | "unconfigured";
  /**
   * 共用轮次（2026-12-01 审查应修-2）：这份报告没有自己付费，挂在同平台等待时长内已在进行的那一轮上。
   * 这类记录 requests、jobIds 永远为空（不派生供应商请求 id、不进公共作品池的来源计算），只用来在调试面板留痕、写回本报告的结局。
   */
  sharedRunId?: string };
export type GuaikeiAutomationRun = Run;
type State = { version: 1; owner: number; settings: GuaikeiSettings; slots: Record<string, string>;
  cursors: Partial<Record<Platform, number>>; lastAt: Partial<Record<Platform, string>>;
  native: Partial<Record<Platform, { at: string; added: number; previous: number }>>; runs: Run[];
  /** 已做过的配置迁移；做过一次就不再做，站长之后手动改回旧值也不会被再次覆盖。 */
  migrations?: string[] };

/** 2026-12-01：抖音、小红书由每天两窗（18、22 点）改为四窗（9、13、20、23 点）。 */
export const GUAIKEI_WINDOWS_4X_MIGRATION = "windows-4x-20261201";
const sameHours = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((h, i) => h === b[i]);
/**
 * 读配置时迁移：只把仍是旧默认 [18, 22]（从未改过）的抖音、小红书改成 [9, 13, 20, 23]，其他已存值一律不动。
 * 做过即记入 migrations，重复读取结果相同（幂等）；迁移结果随下一次任何写入落盘。
 */
export function migrateGuaikeiState(state: State): State {
  const done = Array.isArray(state.migrations) ? state.migrations : [];
  if (done.includes(GUAIKEI_WINDOWS_4X_MIGRATION)) return state;
  for (const platform of ["douyin", "xiaohongshu"] as const) {
    const cfg = state.settings.platforms[platform];
    if (sameHours(cfg.hours, GUAIKEI_LEGACY_WINDOW_HOURS)) cfg.hours = [...GUAIKEI_WINDOW_HOURS];
  }
  state.migrations = [...done, GUAIKEI_WINDOWS_4X_MIGRATION];
  return state;
}

export function shanghaiSlot(now: number) {
  const local = new Date(now + 8 * 3600_000).toISOString();
  return { date: local.slice(0, 10), hour: Number(local.slice(11, 13)), hourKey: local.slice(0, 13) };
}

/** 自动核对被拒任务预占的间隔。 */
export const GUAIKEI_RELEASE_CHECK_INTERVAL_MS = 6 * 3600_000;
/** 自动采集的余额检查缓存时长。 */
export const GUAIKEI_BALANCE_CHECK_TTL_MS = 10 * 60_000;

/** 报告补采的默认等待时长与上限（上限 15 分钟：再长前台轮询就不合理了）。 */
export const GUAIKEI_REPORT_COLLECT_WAIT_DEFAULT_MS = 180_000;
export const GUAIKEI_REPORT_COLLECT_WAIT_MAX_MS = 15 * 60_000;
/** 报告补采的等待时长：0 表示不等；负数、非数字取默认；过大（含 Infinity、1e400）封顶 15 分钟。 */
export function guaikeiReportCollectWaitMs(env: Record<string, string | undefined> = process.env) {
  const raw = env.GUAIKEI_REPORT_COLLECT_WAIT_MS;
  const value = raw === undefined || raw.trim() === "" ? GUAIKEI_REPORT_COLLECT_WAIT_DEFAULT_MS : Number(raw);
  if (Number.isNaN(value) || value < 0) return GUAIKEI_REPORT_COLLECT_WAIT_DEFAULT_MS;
  return Math.min(Math.floor(value), GUAIKEI_REPORT_COLLECT_WAIT_MAX_MS);
}

/** 报告轮次能否发起：领取时与提交前用同一组条件判断（总开关、平台开关、仅手动、所属管理员）。 */
function reportRunRefusal(state: State, platform: Platform): { refusal: "disabled" | "unconfigured"; reason: string } | null {
  const cfg = state.settings.platforms[platform];
  return !state.owner ? { refusal: "unconfigured", reason: "外部采集尚未保存配置（没有所属管理员账号），本次未发起" }
    : !state.settings.enabled ? { refusal: "disabled", reason: "自动付费采集总开关未开启，本次未发起" }
    : !cfg.enabled ? { refusal: "disabled", reason: "该平台外部采集未开启，本次未发起" }
    : cfg.mode === "manual" ? { refusal: "disabled", reason: "该平台设为仅手动采集，本次未发起" }
    : null;
}
/** 提交前复查发现条件已不满足：不提交，由调用方把轮次记成「未发起」（或已提交一部分时记失败）。 */
class ReportRunStopped extends Error {
  constructor(readonly refusal: "disabled" | "unconfigured", reason: string) { super(reason); }
}

/** 公共池只看这么多天内的轮次：报告最长 15 天，更早的任务不可能含时间窗内的作品，且可能已被归档出活动台账。 */
export const GUAIKEI_PUBLIC_RUN_HORIZON_DAYS = 16;

/** 把异常整理成可落盘、可上面板的一行原因：隐去供应商令牌，压成一行，截到 300 字。 */
export function guaikeiFailureReason(error: unknown) {
  let text = error instanceof Error ? error.message : String(error ?? "");
  const token = process.env.GUAIKEI_API_TOKEN;
  if (token) text = text.split(token).join("[已隐藏]");
  text = text.replace(/\s+/g, " ").trim();
  return (Array.from(text).slice(0, 300).join("")) || "原因未记录";
}

/** 普通频次与突增补采共用一个决策函数；没有消费目标，也没有补烧预算。 */
export function dueGuaikeiRun(state: State, platform: Platform, now: number): { slot: string; reason: string } | null {
  const cfg = state.settings.platforms[platform];
  if (!state.settings.enabled || !cfg.enabled || cfg.mode === "manual") return null;
  const local = shanghaiSlot(now);
  const lastAt = Date.parse(state.lastAt[platform] || "");
  const event = state.native[platform];
  if (cfg.surgeEnabled && event && event.previous > 0 && event.added >= cfg.surgeMinAdded
    && event.added >= event.previous * (1 + cfg.surgePercent / 100)
    && now - Date.parse(event.at) < 60 * 60_000
    && (!Number.isFinite(lastAt) || now - lastAt >= cfg.surgeCooldownMinutes * 60_000)) {
    const slot = `surge:${platform}:${event.at}`;
    if (!state.slots[slot]) return { slot, reason: "原Growth本轮新增明显超过上轮，补充近期内容" };
  }
  const hour = cfg.mode === "hourly" ? local.hour : cfg.hours.find(h => local.hour >= Math.max(0, h - 1) && local.hour < Math.min(24, h + 1));
  if (hour === undefined) return null;
  const slot = `${platform}:${local.date}:${hour}`;
  if (state.slots[slot]) return null;
  // 突增刚刚补采时，不在同一小时再叠加常规付费请求。
  if (Number.isFinite(lastAt) && now - lastAt < 60 * 60_000) return null;
  return { slot, reason: cfg.mode === "hourly" ? "每小时补采" : "每日时间窗口补采" };
}

export class GuaikeiAutomation {
  private root: string;
  private service: Pick<GuaikeiService, "quote" | "submit" | "pending" | "poll"> & Partial<Pick<GuaikeiService, "releaseUnchargedRejections">>;
  private ledger: (sinceMs: number) => Promise<GuaikeiLedger>;
  private autoRelease: boolean;
  private releaseCheckedAt: number | null = null;
  private running = false;
  private balance: () => Promise<{ lowBalance: boolean | null }>;
  private balanceChecked: { at: number; low: boolean } | null = null;
  constructor(deps: { root?: string; service?: GuaikeiAutomation["service"]; balance?: GuaikeiAutomation["balance"]; ledger?: GuaikeiAutomation["ledger"]; autoRelease?: boolean } = {}) {
    this.root = deps.root || path.join(process.env.GROWTH_STORE_DIR || path.join(process.cwd(), ".cache/growth"), "paid-research/guaikei");
    this.service = deps.service || guaikeiService;
    this.balance = deps.balance || (() => readGuaikeiBalance());
    this.ledger = deps.ledger || (sinceMs => readGuaikeiLedger(sinceMs));
    // 只有线上调度实例自动核对释放；测试与其他用途的实例默认不动台账。
    this.autoRelease = deps.autoRelease === true;
  }
  /**
   * 自动核对并释放「提交时被供应商拒绝」的任务的预占（站长 2026-11-29：不靠人工触发）。
   * 进程启动后的第一轮立即核对一次，之后每 6 小时一次；没有这类任务时只是一次本地读台账，不访问供应商。
   */
  private async releaseRejected(owner: number, now: number) {
    if (!this.autoRelease || !this.service.releaseUnchargedRejections) return;
    if (this.releaseCheckedAt !== null && now >= this.releaseCheckedAt && now - this.releaseCheckedAt < GUAIKEI_RELEASE_CHECK_INTERVAL_MS) return;
    this.releaseCheckedAt = now;
    try {
      const result = await this.service.releaseUnchargedRejections(owner, this.ledger);
      if (result.candidates) console.log(`[guaikei] 被拒任务预占核对：候选 ${result.candidates}，释放 ${result.released}（${result.releasedCents} 分），保留 ${result.kept}；${result.ledgerComplete ? "按资金记录核对" : "资金记录未读全，按提交回执核对"}`);
    } catch { console.warn("[guaikei] 被拒任务预占核对失败，下一轮再试"); }
  }
  /**
   * 供应商余额是否低于低余额线（站长 2026-11-29）：余额见底时每小时照发，供应商逐个拒绝，
   * 一天堆出 50 个失败任务和 71.60 元未释放的预占。有到点的自动轮次时才查，结果缓存 10 分钟（充值后 10 分钟内自动恢复）；
   * 余额查不到时不拦截（不因为查询故障停掉采集）。
   */
  private async lowBalance(now: number) {
    if (this.balanceChecked && now - this.balanceChecked.at < GUAIKEI_BALANCE_CHECK_TTL_MS && now >= this.balanceChecked.at) return this.balanceChecked.low;
    let low = false;
    try { low = (await this.balance()).lowBalance === true; } catch { low = false; }
    this.balanceChecked = { at: now, low };
    return low;
  }
  private async read(): Promise<State> {
    try {
      const state = JSON.parse(await fs.readFile(path.join(this.root, "automation.json"), "utf8"));
      if (state.version !== 1 || !Number.isSafeInteger(state.owner) || state.owner < 0
        || !state.slots || !state.cursors || !state.native || !state.lastAt || !Array.isArray(state.runs)) throw Error("调度台账损坏，已停止新增采集");
      state.settings = guaikeiSettingsSchema.parse(state.settings);
      for (const run of state.runs) {
        if (!run.id || !guaikeiPlatforms.includes(run.platform) || !Array.isArray(run.requests) || !Array.isArray(run.jobIds)
          || !["claimed", "submitted", "failed", "skipped"].includes(run.status)
          || (run.refusal !== undefined && !["disabled", "unconfigured"].includes(run.refusal))
          || (run.failureReason !== undefined && typeof run.failureReason !== "string")
          || (run.reportId !== undefined && typeof run.reportId !== "string")
          || (run.reportOutcome !== undefined && typeof run.reportOutcome !== "string")
          || (run.sharedRunId !== undefined && (typeof run.sharedRunId !== "string" || run.requests.length || run.jobIds.length))) throw Error("调度任务损坏，已停止新增采集");
      }
      if (state.migrations !== undefined && (!Array.isArray(state.migrations) || state.migrations.some((m: unknown) => typeof m !== "string"))) throw Error("调度台账损坏，已停止新增采集");
      return migrateGuaikeiState(state);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      return { version: 1, owner: 0, settings: defaultGuaikeiSettings(), slots: {}, cursors: {}, lastAt: {}, native: {}, runs: [], migrations: [GUAIKEI_WINDOWS_4X_MIGRATION] };
    }
  }
  private async write(state: State) {
    await fs.mkdir(this.root, { recursive: true });
    const temporary = path.join(this.root, `automation.${randomUUID()}.tmp`);
    const handle = await fs.open(temporary, "wx", 0o600);
    try { await handle.writeFile(JSON.stringify(state)); await handle.sync(); } finally { await handle.close(); }
    await fs.rename(temporary, path.join(this.root, "automation.json"));
  }
  private locked<T>(fn: () => Promise<T>) { return withGrowthStoreMutationLock("guaikei-automation", fn); }
  async settings() { const state = await this.read(); return { settings: state.settings, owner: state.owner, runs: state.runs.slice(-20).reverse() }; }
  /** 仅自动轮次的自有任务进入公共池，手动任务及缓存复用任务不公开。 */
  async status() {
    const state = await this.read();
    return { enabled: state.settings.enabled, owner: state.owner > 0,
      runs: state.runs.slice(-10).reverse().map(row => {
        // 共用轮次：状态、任务数、失败原因都看被共用的那一轮，触发原因里写明「共用、未另付费」。
        const run = (row.sharedRunId && state.runs.find(r => r.id === row.sharedRunId)) || row;
        return { id: row.id, platform: row.platform, at: row.at, status: run.status, jobs: run.jobIds.length,
          reason: run.status === "failed" || run.status === "skipped" ? run.failureReason ?? null : null,
          trigger: row.sharedRunId ? `${row.reason}（共用同平台进行中的一轮 ${row.sharedRunId}，未另付费）` : row.reason, note: row.reportOutcome ?? null };
      }) };
  }
  /** 仅自动轮次的自有任务进入公共池，手动任务及缓存复用任务不公开。每个 owner 只批量读一次台账（逐笔读会把台账反复整份解析）。 */
  async publicJobs(loadJobs: (owner: number, ids: string[]) => Promise<GuaikeiJob[]> = (owner, ids) => guaikeiService.getMany(owner, ids), now = Date.now()) {
    const state = await this.read();
    const runs = [...state.runs].reverse().filter(run => now - Date.parse(run.at) <= GUAIKEI_PUBLIC_RUN_HORIZON_DAYS * 86400_000);
    const ids = new Map<number, Set<string>>();
    for (const run of runs) for (const id of run.jobIds) (ids.get(run.owner) ?? ids.set(run.owner, new Set()).get(run.owner)!).add(id);
    const loaded = new Map<number, Map<string, GuaikeiJob>>();
    for (const [owner, set] of Array.from(ids)) loaded.set(owner, new Map((await loadJobs(owner, Array.from(set))).map(job => [job.id, job])));
    // 自动轮次（含报告采集轮次）发出的全部请求 id。提交时若遇到同输入、仍在进行中的任务会直接复用（不重复付费），
    // 那笔任务的请求 id 属于先发起的那一轮；只要它出自某个自动轮次就公开。手动任务的请求 id 不在其中，仍不公开。
    const automationRequestIds = new Set<string>();
    for (const run of state.runs) run.requests.forEach((_, i) => automationRequestIds.add(createHash("sha256").update(`${run.id}:${i}`).digest("hex")));
    const jobs: GuaikeiJob[] = [], added = new Set<string>();
    for (const run of runs) {
      for (const id of run.jobIds) {
        const job = loaded.get(run.owner)?.get(id);
        if (!job || added.has(job.id)) continue; // 已归档或不存在：略过，不让整个公共池失败；两轮共用同一任务只算一次
        if (job.owner === run.owner && automationRequestIds.has(job.requestId) && job.status === "completed" && job.input.operation === "search") { jobs.push(job); added.add(job.id); }
      }
    }
    return jobs;
  }
  async save(owner: number, raw: GuaikeiSettings) {
    const settings = guaikeiSettingsSchema.parse(raw);
    await this.locked(async () => { const state = await this.read(); state.owner = owner; state.settings = settings; await this.write(state); });
    return this.settings();
  }
  async nativeGrowth(platform: string, added: number, previous: number, at: string) {
    if (platform !== "douyin" && platform !== "xiaohongshu") return;
    if (![added, previous].every(n => Number.isSafeInteger(n) && n >= 0) || !Number.isFinite(Date.parse(at))) return;
    await this.locked(async () => { const state = await this.read(); state.native[platform] = { at, added, previous }; await this.write(state); });
  }
  private async execute(run: Run, beforeSubmit?: () => Promise<void>) {
    for (let i = 0; i < run.requests.length; i++) {
      const input = run.requests[i];
      const quote = await this.service.quote(input);
      await beforeSubmit?.();
      // 持久化的同一轮始终使用相同ID；崩溃/重复tick不会重复POST。
      const id = createHash("sha256").update(`${run.id}:${i}`).digest("hex");
      const job = await this.service.submit(run.owner, input, id, quote.reservedCents, true);
      await this.locked(async () => {
        const state = await this.read(), saved = state.runs.find(row => row.id === run.id);
        if (!saved) throw Error("采集轮次丢失，停止新增请求");
        if (!saved.jobIds.includes(job.id)) saved.jobIds.push(job.id);
        await this.write(state);
      });
    }
    await this.locked(async () => { const state = await this.read(); state.runs.find(row => row.id === run.id)!.status = "submitted"; await this.write(state); });
  }
  async tick(now = Date.now()) {
    await assertGuaikeiLiveStore(this.root);
    if (this.running) return;
    this.running = true;
    try {
      const initial = await this.read();
      // 仅查询原任务；调度关闭也允许已提交任务安全收尾。
      for (const job of (await this.service.pending()).slice(0, 10)) {
        try { await this.service.poll(job.owner, job.id); }
        catch { console.warn("[guaikei] 原任务查询失败，保留任务并继续查询其余结果"); }
      }
      if (!initial.owner) return;
      await this.releaseRejected(initial.owner, now);
      // 有到点的自动轮次、而供应商余额低于低余额线：本轮不新增任何付费请求，也不占用时间窗口，充值后自动接着跑。
      const hasWork = initial.settings.enabled && (initial.runs.some(r => r.status === "claimed")
        || guaikeiPlatforms.some(platform => dueGuaikeiRun(initial, platform, now)));
      if (hasWork && await this.lowBalance(now)) {
        console.warn("[guaikei] 供应商余额低于低余额线，自动采集暂停；充值后自动恢复");
        return;
      }
      const due = await this.locked(async () => {
        const state = await this.read();
        if (!state.settings.enabled) return [] as Run[];
        const pending = state.runs.filter(r => r.status === "claimed");
        for (const platform of guaikeiPlatforms) {
          // 只有未提交完的「定时」轮次让同平台让路；报告采集轮次不占时间窗口，不能让当天的定时轮次被顶掉。
          if (pending.some(r => r.platform === platform && !r.reportId)) continue;
          const decision = dueGuaikeiRun(state, platform, now);
          if (!decision) continue;
          const cfg = state.settings.platforms[platform], cursor = state.cursors[platform] || 0;
          const requests = Array.from({ length: cfg.rounds }, (_, i) => ({ platform, operation: "search" as const,
            query: cfg.keywords[(cursor + i) % cfg.keywords.length], limit: cfg.limit, searchOrder: "hot" as const }));
          const run: Run = { id: decision.slot, owner: state.owner, platform, reason: decision.reason, at: new Date(now).toISOString(), requests, jobIds: [], status: "claimed" };
          state.slots[decision.slot] = run.at; state.cursors[platform] = cursor + cfg.rounds; state.lastAt[platform] = run.at;
          state.runs.push(run); pending.push(run);
        }
        // 轮次是公共作品的来源索引，15天报告与审计仍需读取，不按7天清除。
        state.slots = Object.fromEntries(Object.entries(state.slots).filter(([, at]) => now - Date.parse(at) < 7 * 86400_000));
        await this.write(state); return pending;
      });
      for (const run of due) await this.executeRecorded(run);
    } finally { this.running = false; }
  }
  /**
   * 执行一轮；失败时把真正原因记进轮次（令牌隐藏），不抛出。
   * 60 秒调度与报告请求可能同时想执行同一个报告轮次：同一进程内同一轮只跑一份，另一路直接跳过
   * （即便跨进程重叠，供应商请求 id 由轮次 id 派生，提交也只会落在同一笔任务上）。
   */
  private executing = new Set<string>();
  private async executeRecorded(run: Run) {
    if (this.executing.has(run.id)) return;
    this.executing.add(run.id);
    try {
      const fresh = (await this.read()).runs.find(r => r.id === run.id);
      if (!fresh || fresh.status !== "claimed") return; // 另一路已执行完或已记失败
      // 报告轮次在 60 秒调度里也要过提交前复查（平台开关、仅手动在调度这条路上原本不看）；定时轮次不变。
      await this.execute(fresh, fresh.reportId ? () => this.recheckReportRun(fresh.platform) : undefined);
    }
    catch (error) { await this.failOrStop(run.id, error); }
    finally { this.executing.delete(run.id); }
  }
  /** 报告轮次每次提交前复查领取时的同一组条件；不满足就抛 ReportRunStopped，不提交。 */
  private async recheckReportRun(platform: Platform) {
    const refusal = reportRunRefusal(await this.read(), platform);
    if (refusal) throw new ReportRunStopped(refusal.refusal, refusal.reason.replace("本次未发起", "领取后条件已变，本轮未提交"));
  }
  private async failOrStop(runId: string, error: unknown) {
    if (!(error instanceof ReportRunStopped)) return this.fail(runId, guaikeiFailureReason(error));
    console.warn(`[guaikei] 报告采集轮次停止提交 ${runId}：${error.message}`);
    await this.locked(async () => {
      const state = await this.read(), saved = state.runs.find(r => r.id === runId);
      if (!saved || saved.status !== "claimed") return;
      // 一笔都没提交：记「未发起」（与领取时被挡一样，不算失败）；已提交过一部分：其余不再提交，记失败并写明原因。
      if (!saved.jobIds.length) { saved.status = "skipped"; saved.refusal = error.refusal; saved.failureReason = error.message; }
      else { saved.status = "failed"; saved.error = "采集未能继续；保留原任务，不自动重投"; saved.failureReason = `${error.message}（已提交 ${saved.jobIds.length} 笔，其余未提交）`; }
      await this.write(state);
    });
  }
  private async fail(runId: string, reason: string) {
    console.warn(`[guaikei] 自动采集轮次失败 ${runId}：${reason}`);
    await this.locked(async () => { const state = await this.read(), saved = state.runs.find(r => r.id === runId); if (saved) { saved.status = "failed"; saved.error = "采集未能继续；保留原任务，不自动重投"; saved.failureReason = reason; } await this.write(state); });
  }

  // ── 趋势报告生成时采集（站长 2026-12-01）────────────────────────────────
  // 管理员每生成一份平台趋势报告，就为报告平台发起一轮采集：关键词、条数、轮转与自动轮次相同，
  // 走同一个 quote / submit（日 / 月预算、台账容量、Token 检查都在里面），记成一条自动轮次，进台账、调试面板与公共作品池。
  // 轮次 id 由报告任务 id 派生，供应商请求 id 再由轮次 id 派生：同一报告重试或重复提交都落在同一轮、同一请求上，不会二次付费。
  // 不占时间窗口、不改 lastAt：报告采集不顶掉当天的定时轮次。

  private reportPolls = new Set<string>();

  /**
   * 领取（或找回）报告的采集轮次。总开关关闭、平台未开启、仅手动或尚未配置时不发起、不花钱，
   * 但同样以同一轮次 id 留一条 skipped 记录（原因可在调试面板与台账核对），重复请求找回同一条。
   */
  async claimReportRun(reportId: string, platform: Platform, now = Date.now(), shareWindowMs = guaikeiReportCollectWaitMs()): Promise<{ run: Run; created: boolean; round: Run }> {
    await assertGuaikeiLiveStore(this.root);
    const id = guaikeiReportRunId(reportId, platform);
    // 已领取过的报告只读不进锁（审查可选-3）：轮次 id 由报告 id 固定派生、记录从不删除，锁外读到的就是锁内会读到的那一条；
    // 这样全站 growth 锁被长时间占用时，5 秒一次的轮询不会因拿不到锁而把报告提前放行。只有「还没有记录、要新建」才进锁。
    const found = resolveReportRun(await this.read(), id);
    if (found) return { ...found, created: false };
    return this.locked(async () => {
      const state = await this.read();
      const existing = resolveReportRun(state, id);
      if (existing) return { ...existing, created: false };
      const skip = reportRunRefusal(state, platform);
      const base = { id, owner: state.owner, platform, reason: GUAIKEI_REPORT_RUN_REASON, at: new Date(now).toISOString(), jobIds: [] as string[], reportId };
      if (skip) {
        const run: Run = { ...base, requests: [], status: "skipped", failureReason: skip.reason, refusal: skip.refusal };
        state.runs.push(run);
        await this.write(state);
        return { run, created: true, round: run };
      }
      // 同平台去重（审查应修-2）：本机记录丢了、开了两个标签页、换了主题，或者上一份报告刚出完马上再生成，
      // 都会带来新的报告 id。如果同一平台在一个等待时长内已经有报告轮次正在进行（已领取或已提交），
      // 新报告就挂到那一轮上：不新建付费请求、不推进关键词轮转，看同一批任务，截止时间不晚于那一轮的截止时间。
      // 只留一条不带请求的记录，调试面板能看到「第二份报告共用了这一轮」。定时轮次不受影响。
      const shared = [...state.runs].reverse().find(run => run.platform === platform && run.reportId && !run.sharedRunId
        && (run.status === "claimed" || run.status === "submitted") && now - reportRunStart(run, now) < shareWindowMs);
      if (shared) {
        const run: Run = { ...base, requests: [], status: "submitted", sharedRunId: shared.id };
        state.runs.push(run);
        await this.write(state);
        return { run, created: true, round: shared };
      }
      const cfg = state.settings.platforms[platform];
      const cursor = state.cursors[platform] || 0;
      const requests = Array.from({ length: cfg.rounds }, (_, i) => ({ platform, operation: "search" as const,
        query: cfg.keywords[(cursor + i) % cfg.keywords.length], limit: cfg.limit, searchOrder: "hot" as const }));
      const run: Run = { ...base, requests, status: "claimed" };
      state.cursors[platform] = cursor + cfg.rounds;
      state.runs.push(run);
      await this.write(state);
      return { run, created: true, round: run };
    });
  }
  /**
   * 提交报告轮次（后台执行，HTTP 请求不等它）：先看供应商余额，低于低余额线就记失败、不提交；否则与自动轮次同一执行路径。
   * 同一进程内同一轮只跑一份；进程重启后由下一次报告请求或 60 秒调度接着跑（请求 id 不变，不会重复提交）。
   */
  async startReportRun(runId: string, now = Date.now()) {
    if (this.executing.has(runId)) return;
    this.executing.add(runId);
    try {
      const run = (await this.read()).runs.find(r => r.id === runId);
      if (!run || run.status !== "claimed") return;
      // 领取后站长关了总开关 / 平台开关、改成仅手动（审查应修-4）：提交前按领取时的同一组条件复查，不满足就不提交。
      await this.recheckReportRun(run.platform);
      if (!run.jobIds.length && await this.lowBalance(now)) { await this.fail(run.id, "供应商余额低于低余额线，本轮未提交"); return; }
      await this.execute(run, () => this.recheckReportRun(run.platform));
    } catch (error) { await this.failOrStop(runId, error); }
    finally { this.executing.delete(runId); }
  }
  /** 直接查询报告轮次的原任务（不等 60 秒调度）；单个查询失败不影响其余，同一轮同时只查一份。 */
  async pollReportRun(runId: string) {
    if (this.reportPolls.has(runId)) return;
    this.reportPolls.add(runId);
    try {
      const run = (await this.read()).runs.find(r => r.id === runId);
      if (!run) return;
      await Promise.all(run.jobIds.map(id => this.service.poll(run.owner, id).catch(() => console.warn(`[guaikei] 报告采集任务查询失败 ${id}，下次再查`))));
    } finally { this.reportPolls.delete(runId); }
  }
  async reportRun(runId: string) { return (await this.read()).runs.find(r => r.id === runId) ?? null; }
  /**
   * 报告冻结外部资料后，把这一轮的结局写回轮次。以最近一次为准（审查可选-4）：同一报告第一次因内容不足没生成、
   * 同号重试成功后要改成成功的结局，调试面板才准；报告建单之后的重复请求直接返回已有任务，不会再写。
   */
  async recordReportOutcome(runId: string, outcome: string) {
    const text = Array.from(outcome.replace(/\s+/g, " ").trim()).slice(0, 300).join("");
    await this.locked(async () => {
      const state = await this.read(), run = state.runs.find(r => r.id === runId);
      if (!run || run.reportOutcome === text) return;
      run.reportOutcome = text;
      await this.write(state);
    });
  }
}
/** 报告采集轮次的排程原因（调试面板、台账核对用）。 */
export const GUAIKEI_REPORT_RUN_REASON = "趋势报告生成时采集";
export const guaikeiReportRunId = (reportId: string, platform: Platform) => `report:${reportId}:${platform}`;
/** 轮次的起算时刻：领取时刻落在未来（时钟回拨等）按「现在」算，等待不会因此超过上限。 */
export function reportRunStart(run: Pick<Run, "at">, now: number) {
  const at = Date.parse(run.at);
  return Number.isFinite(at) ? Math.min(at, now) : now;
}
/** 找到报告自己的记录，以及它实际等待的那一轮（共用时是被共用的那一轮，否则就是它自己）。 */
function resolveReportRun(state: State, id: string): { run: Run; round: Run } | null {
  const run = state.runs.find(row => row.id === id);
  if (!run) return null;
  if (!run.sharedRunId) return { run, round: run };
  const round = state.runs.find(row => row.id === run.sharedRunId);
  if (!round) throw Error("共用的采集轮次丢失");
  return { run, round };
}
export const guaikeiAutomation = new GuaikeiAutomation({ autoRelease: true });
let timer: ReturnType<typeof setInterval> | undefined;
export function startGuaikeiAutomation() {
  if (timer || process.env.FLY_PROCESS_GROUP !== "app") return;
  const run = () => void guaikeiAutomation.tick().catch(() => console.warn("[guaikei] 调度读取失败，未启动新的采集"));
  timer = setInterval(run, 60_000); timer.unref(); run();
}
