import { assertGuaikeiLiveStore } from "./offlineRestore";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { guaikeiRequestSchema, guaikeiNewRequestSchema, guaikeiPlatforms, type GuaikeiJob, type GuaikeiRequest, recentGuaikeiItems, type GuaikeiWindow } from "@shared/guaikei";
import { withGrowthStoreMutationLock } from "../growthStoreMutationLock";
import { normalizeProviderData, requestContract } from "./provider";

type Index = { version: 1; jobs: GuaikeiJob[]; archived?: Record<string, { jobs: number; cents: number }>; archivedAt?: string };
type Archive = { version: 1; month: string; jobs: GuaikeiJob[] };
type Payload = { errcode: number; data?: unknown };
type Dependencies = {
  root?: string;
  request?: (input: GuaikeiRequest, method: "POST" | "GET") => Promise<Payload>;
  ready?: () => boolean;
};
/** 提交时被供应商拒绝的任务留下的台账文案（见 submit）。 */
const GUAIKEI_SUBMIT_REJECTED_MESSAGE = /^供应商错误码\d+；费用未核实，预占保留$/;
/** 核对扣款的时间窗：资金记录的时间可能带时区差，任务前后 12 小时内的扣款都算「可能是它」。 */
export const GUAIKEI_CHARGE_MATCH_WINDOW_MS = 12 * 3600_000;
export const GUAIKEI_LEDGER_CAPACITY = 10_000;        // 活动台账硬上限（站长 2026-12-01）
export const GUAIKEI_LEDGER_RETENTION_DAYS = 20;      // 已结案任务留在活动台账的天数（报告最长看 15 天）
export const GUAIKEI_LEDGER_ARCHIVE_BATCH = 50;       // 攒够这么多笔才归档一次，避免每次提交都重写归档档
export const GUAIKEI_LEDGER_ARCHIVE_FILE = /^ledger-archive\.\d{4}-\d{2}\.json$/;
const archiveFile = (month: string) => `ledger-archive.${month}.json`;
const isCents = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
/** 台账与归档档共用的单笔校验：任一字段不对都不能拿来算预算。 */
const validJob = (job: GuaikeiJob) => Boolean(job) && typeof job.id === "string" && /^[a-f0-9-]{36}$/i.test(job.id)
  && Number.isSafeInteger(job.owner) && job.owner > 0
  && typeof job.createdAt === "string" && Number.isFinite(Date.parse(job.createdAt))
  && isCents(job.reservedCents) && (job.actualCents === null || isCents(job.actualCents))
  && ["submitting", "pending", "unknown", "failed", "completed", "empty"].includes(job.status)
  && guaikeiRequestSchema.safeParse(job.input).success && Array.isArray(job.items);
const active = (job: GuaikeiJob) => ["submitting", "pending", "unknown"].includes(job.status);
const fingerprint = (input: GuaikeiRequest) => createHash("sha256").update(JSON.stringify(input)).digest("hex");
const day = (iso: string) => new Date(new Date(iso).getTime() + 8 * 3600_000).toISOString().slice(0, 10);
const month = (iso: string) => day(iso).slice(0, 7);
const configuredInt = (name: string, fallback: number) => {
  const n = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`${name}配置无效`);
  return n;
};

async function requestProvider(input: GuaikeiRequest, method: "POST" | "GET"): Promise<Payload> {
  if (!process.env.FLY_APP_NAME || !process.env.GUAIKEI_API_TOKEN?.trim()) throw new Error("仅允许已配置Token的Fly服务端调用");
  const contract = requestContract(input);
  const url = new URL(method === "POST" ? contract.create : contract.poll, "https://www.guaikei.com");
  url.searchParams.set("_", String(Math.floor(Date.now() / 1000)));
  if (method === "GET") Object.entries(contract.params).forEach(([key, value]) => url.searchParams.set(key, String(value)));
  const response = await fetch(url, {
    method, redirect: "error", signal: AbortSignal.timeout(25_000),
    headers: { TOKEN: process.env.GUAIKEI_API_TOKEN.trim(), "Content-Type": "application/json", Accept: "application/json" },
    ...(method === "POST" ? { body: JSON.stringify(contract.params) } : {}),
  });
  if (!response.ok) throw new Error(`供应商HTTP ${response.status}`);
  const reader = response.body?.getReader();
  if (!reader) throw new Error("供应商响应为空");
  const chunks: Uint8Array[] = []; let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      bytes += value.byteLength;
      if (bytes > 2_000_000) throw new Error("供应商响应超过2MB上限");
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  const result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!result || !Number.isInteger(result.errcode)) throw new Error("供应商响应缺少errcode");
  // 不传播供应商原始errmsg，防止错误正文回显凭证。
  return { errcode: result.errcode, data: result.data };
}

export class GuaikeiService {
  private root: string;
  private request: NonNullable<Dependencies["request"]>;
  private ready: NonNullable<Dependencies["ready"]>;
  constructor(deps: Dependencies = {}) {
    this.root = deps.root || path.join(process.env.GROWTH_STORE_DIR || path.join(process.cwd(), ".cache/growth"), "paid-research/guaikei");
    this.request = deps.request || requestProvider;
    this.ready = deps.ready || (() => Boolean(process.env.FLY_APP_NAME && process.env.GUAIKEI_API_TOKEN?.trim()));
  }
  private async read(): Promise<Index> {
    try {
      const data = JSON.parse(await fs.readFile(path.join(this.root, "index.json"), "utf8"));
      if (data.version !== 1 || !Array.isArray(data.jobs)) throw new Error("采集台账格式无效，禁止继续扣费");
      // 已归档的月度合计参与月预算；读坏就宁可停也不少算。
      const archived = data.archived;
      if (archived !== undefined && (!archived || typeof archived !== "object" || Array.isArray(archived)
        || Object.entries(archived).some(([key, value]) => !/^\d{4}-\d{2}$/.test(key) || !value || typeof value !== "object"
          || !isCents((value as { jobs?: unknown }).jobs) || !isCents((value as { cents?: unknown }).cents)))) {
        throw new Error("采集台账格式无效，禁止继续扣费");
      }
      if (data.archivedAt !== undefined && (typeof data.archivedAt !== "string" || !Number.isFinite(Date.parse(data.archivedAt)))) {
        throw new Error("采集台账格式无效，禁止继续扣费");
      }
      const ids = new Set<string>();
      for (const job of data.jobs) {
        if (!validJob(job) || ids.has(job.id)) throw new Error("采集台账记录损坏，禁止继续扣费；请保留原文件核查");
        ids.add(job.id);
      }
      return data;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { version: 1, jobs: [] };
      throw error;
    }
  }
  /** 归档档不存在 = 空；存在但任何一处不对都拒绝，不能在坏档上重写覆盖原件。 */
  private async readArchive(name: string): Promise<Archive> {
    const expected = name.match(/^ledger-archive\.(\d{4}-\d{2})\.json$/)?.[1];
    let text: string;
    try { text = await fs.readFile(path.join(this.root, name), "utf8"); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT" && expected) return { version: 1, month: expected, jobs: [] };
      throw error;
    }
    const corrupt = () => new Error("采集归档档损坏，禁止继续扣费；请保留原文件核查");
    let data: Archive;
    try { data = JSON.parse(text); } catch { throw corrupt(); }
    if (!data || data.version !== 1 || data.month !== expected || !Array.isArray(data.jobs)) throw corrupt();
    const ids = new Set<string>();
    for (const job of data.jobs) { if (!validJob(job) || ids.has(job.id)) throw corrupt(); ids.add(job.id); }
    return data;
  }
  /**
   * 已结案且超过保留天数的任务连同内容搬进按月归档档（站长 2026-12-01：保留不删）。
   * 先写完所有归档档、最后才写 index.json：中途崩溃时任务只会两边都有，下次按 id 去重重做，不会丢。
   * 本次从活动台账移除的任务都计入 archived（即使上次中断时已进归档档——那时还没被计入）。
   */
  private async archiveSettled(index: Index) {
    const cutoff = Date.now() - GUAIKEI_LEDGER_RETENTION_DAYS * 86400_000;
    const settled = index.jobs.filter(j => !active(j) && Date.parse(j.createdAt) < cutoff);
    if (!(settled.length >= GUAIKEI_LEDGER_ARCHIVE_BATCH || (index.jobs.length >= GUAIKEI_LEDGER_CAPACITY && settled.length))) return;
    const groups = new Map<string, GuaikeiJob[]>();
    for (const job of settled) groups.set(month(job.createdAt), [...(groups.get(month(job.createdAt)) || []), job]);
    for (const [key, jobs] of Array.from(groups)) {
      const archive = await this.readArchive(archiveFile(key));
      const moving = new Map(jobs.map(j => [j.id, j]));
      const merged = archive.jobs.map(j => moving.get(j.id) || j);
      const existing = new Set(archive.jobs.map(j => j.id));
      merged.push(...jobs.filter(j => !existing.has(j.id)));
      await this.write(archiveFile(key), { version: 1, month: key, jobs: merged });
    }
    const moved = new Set(settled.map(j => j.id));
    index.jobs = index.jobs.filter(j => !moved.has(j.id));
    index.archived = { ...(index.archived || {}) };
    for (const [key, jobs] of Array.from(groups)) {
      const prior = index.archived[key] || { jobs: 0, cents: 0 };
      index.archived[key] = { jobs: prior.jobs + jobs.length, cents: prior.cents + jobs.reduce((n, j) => n + (j.actualCents ?? j.reservedCents), 0) };
    }
    index.archivedAt = new Date().toISOString();
    await this.write("index.json", index);
  }
  private async write(file: string, data: unknown) {
    await fs.mkdir(this.root, { recursive: true });
    const target = path.join(this.root, file), temporary = `${target}.${randomUUID()}.tmp`;
    const handle = await fs.open(temporary, "wx", 0o600);
    try { await handle.writeFile(JSON.stringify(data)); await handle.sync(); } finally { await handle.close(); }
    await fs.rename(temporary, target);
    // 提交前台账必须持久化；崩溃恢复只GET原任务，不重复POST。
    const directory = await fs.open(this.root, "r");
    try { await directory.sync(); } finally { await directory.close(); }
  }
  private locked<T>(work: () => Promise<T>) { return withGrowthStoreMutationLock("guaikei-ledger", work); }
  private quoteInput(input: GuaikeiRequest) {
    const batchSize = input.platform === "wechat" ? configuredInt("GUAIKEI_WECHAT_BATCH_SIZE", 0)
      : input.operation === "posts" ? (input.platform === "tiktok" ? 10 : 20)
      : input.platform === "douyin" ? 19 : input.platform === "kuaishou" || input.platform === "tiktok" || input.platform === "xiaohongshu" ? 10 : 20;
    const unitCents = input.platform === "wechat" ? 15 : 10;
    return { estimatedCents: batchSize ? Math.ceil(input.limit / batchSize) * unitCents : null,
      // 已核平台按请求上限向上取整预占；微信批量未知时按最保守的一条一批。
      reservedCents: batchSize ? Math.ceil(input.limit / batchSize) * unitCents : input.limit * unitCents,
      blockedReason: !this.ready() ? "Fly尚未配置GUAIKEI_API_TOKEN" : null,
    };
  }
  async quote(raw: GuaikeiRequest) {
    const input = guaikeiNewRequestSchema.parse(raw);
    const index = await this.read(); const today = day(new Date().toISOString());
    const currentMonth = today.slice(0, 7);
    const spent = (prefix: string) => index.jobs.filter(j => day(j.createdAt).startsWith(prefix)).reduce((n, j) => n + (j.actualCents ?? j.reservedCents), 0);
    // 归档只搬位置不减费用：当月已归档的合计照样占月预算。
    const monthly = spent(currentMonth) + (index.archived?.[currentMonth]?.cents ?? 0);
    return { ...this.quoteInput(input), input, configured: this.ready(), dailyReservedCents: spent(today), monthlyReservedCents: monthly,
      dailyLimitCents: configuredInt("GUAIKEI_DAILY_BUDGET_CENTS", 0), monthlyLimitCents: configuredInt("GUAIKEI_MONTHLY_BUDGET_CENTS", 0),
      note: "已核平台按请求上限与批量向上取整预占；微信批量未知时按每条一批保守预占。失败也保留，实际费用须核供应商资金记录。" };
  }
  /**
   * 释放「供应商在提交时就拒绝」的任务的预算预占（站长 2026-11-29）。
   * 这类任务从未被供应商受理，但台账按规矩保留了预占（费用未核实）；余额见底时每小时照发，
   * 50 个被拒任务占着 71.60 元预占，把日/月采集预算占满。释放前逐个核对有没有被扣款，两种证据：
   * 1. 供应商资金记录读全了：任务前后 12 小时内没有同平台（或平台不明）的扣款 → 释放。
   * 2. 资金记录读不全或读不出（站长：「核对不了就想办法核对，依然释放」）：改看提交时落盘的供应商原始回执，
   *    回执明确是拒绝（错误码 ≥10，供应商没有受理这次请求）→ 释放；已读到的资金记录里若有对得上的扣款仍然保留。
   * 找不到回执、回执不是拒绝、或有对得上的扣款的任务不动。释放 = 实际费用记 0；任务记录与原始回执保留，不删除。
   */
  async releaseUnchargedRejections(owner: number, loadLedger: (sinceMs: number) => Promise<{ rows: { platform: string; cents: number; atMs: number }[]; complete: boolean }>) {
    await assertGuaikeiLiveStore(this.root);
    const rejected = (j: GuaikeiJob) => j.owner === owner && j.status === "failed" && j.actualCents === null && GUAIKEI_SUBMIT_REJECTED_MESSAGE.test(j.message);
    const candidates = (await this.read()).jobs.filter(rejected);
    const none = { candidates: candidates.length, released: 0, releasedCents: 0, kept: candidates.length, ledgerComplete: true, releasedByLedger: 0, releasedByReceipt: 0 };
    if (!candidates.length) return none;
    const earliest = Math.min(...candidates.map(j => Date.parse(j.createdAt)));
    let ledger: Awaited<ReturnType<typeof loadLedger>> = { rows: [], complete: false };
    try { ledger = await loadLedger(earliest - 2 * GUAIKEI_CHARGE_MATCH_WINDOW_MS); }
    catch { console.warn("[guaikei] 供应商资金记录读取失败，改用提交回执核对被拒任务"); }
    const charges = ledger.rows.filter(row => row.cents > 0);
    const receipts = ledger.complete ? null : await this.submitRejections(candidates.map(j => j.id));
    const ids = new Set(candidates.map(j => j.id));
    return this.locked(async () => {
      const index = await this.read(); let released = 0, releasedCents = 0, kept = 0, releasedByLedger = 0, releasedByReceipt = 0;
      for (const job of index.jobs) {
        if (!ids.has(job.id) || !rejected(job)) continue;
        const at = Date.parse(job.createdAt);
        const charged = charges.some(row => Math.abs(row.atMs - at) <= GUAIKEI_CHARGE_MATCH_WINDOW_MS
          && (row.platform === job.input.platform || !(guaikeiPlatforms as readonly string[]).includes(row.platform)));
        if (charged || (receipts && !receipts.has(job.id))) { kept++; continue; }
        const code = job.message.split("；")[0];
        job.message = receipts
          ? `${code}；提交回执确认供应商未受理（资金记录未能读全），预占已释放`
          : `${code}；已核对供应商资金记录无扣费，预占已释放`;
        if (receipts) releasedByReceipt++; else releasedByLedger++;
        job.actualCents = 0; job.updatedAt = new Date().toISOString();
        released++; releasedCents += job.reservedCents;
      }
      if (released) await this.write("index.json", index);
      return { candidates: candidates.length, released, releasedCents, kept, ledgerComplete: ledger.complete, releasedByLedger, releasedByReceipt };
    });
  }
  /** 提交时落盘的供应商原始回执：只有回执明确是拒绝（错误码 ≥10）的任务才返回；读不到、读坏、或有任何一份回执不是拒绝的都不返回。 */
  private async submitRejections(jobIds: string[]) {
    const names = await fs.readdir(this.root).catch(() => [] as string[]);
    const found = new Map<string, number>();
    for (const id of jobIds) {
      let code: number | null = null, valid = true;
      for (const name of names) {
        if (!name.startsWith(`${id}.`) || !name.endsWith(".submit.raw.json")) continue;
        try {
          const errcode = JSON.parse(await fs.readFile(path.join(this.root, name), "utf8"))?.errcode;
          if (Number.isSafeInteger(errcode) && errcode >= 10) code = errcode; else valid = false;
        } catch { valid = false; }
      }
      if (valid && code !== null) found.set(id, code);
    }
    return found;
  }
  async list(owner: number) { return (await this.read()).jobs.filter(j => j.owner === owner).map(j => ({ ...j, items: [] })).slice(-50).reverse(); }
  /** 调度恢复不能套用UI最近50条截断；最久未查询优先，避免未知任务饿死后续结果。 */
  async pending() {
    return (await this.read()).jobs.filter(active).sort((a, b) =>
      Date.parse(a.lastPolledAt || a.createdAt) - Date.parse(b.lastPolledAt || b.createdAt)
    ).map(({ id, owner }) => ({ id, owner }));
  }
  async get(owner: number, id: string, windowDays: GuaikeiWindow = 15) {
    const job = (await this.read()).jobs.find(j => j.owner === owner && j.id === id) || await this.findArchived(owner, id);
    if (!job) throw new Error("任务不存在或无权访问");
    return this.view(job, windowDays);
  }
  /** 批量读：只读一次活动台账；找不到的（含已归档的）略过，供自动采集按轮汇总。 */
  async getMany(owner: number, ids: string[], windowDays: GuaikeiWindow = 15): Promise<Awaited<ReturnType<GuaikeiService["get"]>>[]> {
    const wanted = new Set(ids);
    const jobs = (await this.read()).jobs.filter(j => j.owner === owner && wanted.has(j.id));
    return Promise.all(jobs.map(job => this.view(job, windowDays)));
  }
  async ledgerStatus() {
    const index = await this.read();
    return { activeJobs: index.jobs.length, archivedJobs: Object.values(index.archived || {}).reduce((n, v) => n + v.jobs, 0),
      capacity: GUAIKEI_LEDGER_CAPACITY, retentionDays: GUAIKEI_LEDGER_RETENTION_DAYS, archivedAt: index.archivedAt ?? null };
  }
  private async findArchived(owner: number, id: string) {
    const names = (await fs.readdir(this.root).catch(() => [] as string[])).filter(n => GUAIKEI_LEDGER_ARCHIVE_FILE.test(n)).sort().reverse();
    for (const name of names) {
      const job = (await this.readArchive(name)).jobs.find(j => j.id === id && j.owner === owner);
      if (job) return job;
    }
    return undefined;
  }
  private async view(job: GuaikeiJob, windowDays: GuaikeiWindow) {
    let sourceItems = job.items;
    if (job.input.platform === "xiaohongshu" && job.normalizationVersion !== 2 && job.status === "completed") {
      // 旧版timestamp可能是更新时刻；必须回到原始发布时间，缺回执不冒充近期。
      try {
        const raw = JSON.parse(await fs.readFile(path.join(this.root, `${job.id}.raw.json`), "utf8"));
        sourceItems = normalizeProviderData(job.input, raw.data).items;
      } catch { sourceItems = job.items.map(item => ({ ...item, publishedAt: null })); }
    }
    const items = recentGuaikeiItems(sourceItems, windowDays);
    return { ...job, items, excludedByWindow: job.items.length - items.length };
  }
  async submit(owner: number, raw: GuaikeiRequest, requestId: string, confirmedReservedCents: number, refresh = false) {
    await assertGuaikeiLiveStore(this.root);
    const input = guaikeiNewRequestSchema.parse(raw);
    let shouldCreate = false;
    const saved = await this.locked(async () => {
      const index = await this.read(); const hash = fingerprint(input);
      const duplicate = index.jobs.find(j => j.owner === owner && j.requestId === requestId);
      if (duplicate) {
        if (duplicate.fingerprint !== hash) throw new Error("同一提交标识不能更换输入");
        return duplicate;
      }
      const cached = [...index.jobs].reverse().find(j => j.owner === owner && j.fingerprint === hash && (active(j) || (!refresh && ["completed", "empty"].includes(j.status) && Date.now() - Date.parse(j.createdAt) < 86400_000)));
      if (cached) return cached;
      await this.archiveSettled(index);
      const q = await this.quote(input);
      if (q.blockedReason) throw new Error(q.blockedReason);
      if (q.reservedCents !== confirmedReservedCents) throw new Error("请重新查看并确认本次费用预占");
      if ((q.dailyLimitCents > 0 && q.dailyReservedCents + q.reservedCents > q.dailyLimitCents) || (q.monthlyLimitCents > 0 && q.monthlyReservedCents + q.reservedCents > q.monthlyLimitCents)) throw new Error("达到采集预算，禁止新增请求");
      if (index.jobs.length >= GUAIKEI_LEDGER_CAPACITY) throw new Error(`采集台账已达容量上限（${index.jobs.length}/${GUAIKEI_LEDGER_CAPACITY} 笔，均为进行中或 ${GUAIKEI_LEDGER_RETENTION_DAYS} 天内的任务），暂停新增采集`);
      const now = new Date().toISOString();
      const job: GuaikeiJob = { id: randomUUID(), owner, requestId, fingerprint: hash, input, status: "submitting", createdAt: now, updatedAt: now,
        message: "已登记并预占预算；提交结果不明时只查询原任务", reservedCents: q.reservedCents, estimatedCents: q.estimatedCents, actualCents: null,
        items: [], rawCount: 0, duplicateCount: 0, rejectedCount: 0 };
      index.jobs.push(job); await this.write("index.json", index); shouldCreate = true; return job;
    });
    if (!shouldCreate) return saved;
    let status: GuaikeiJob["status"] = "unknown", message = "提交结果不明；请查询原任务，不要重复创建";
    try {
      const response = await this.request(input, "POST");
      await this.write(`${saved.id}.${randomUUID()}.submit.raw.json`, { receivedAt: new Date().toISOString(), ...response });
      status = response.errcode === 0 ? "pending" : response.errcode > 0 && response.errcode < 10 ? "unknown" : "failed";
      message = response.errcode === 0 ? "供应商已接受，请查询结果" : `供应商错误码${response.errcode}；费用未核实，预占保留`;
    } catch { /* 网络结果不明，持久化unknown；不重试POST。 */ }
    return this.update(owner, saved.id, job => { if (job.status === "submitting") Object.assign(job, { status, message }); });
  }
  private async update(owner: number, id: string, apply: (job: GuaikeiJob) => void) {
    return this.locked(async () => {
      const index = await this.read(), job = index.jobs.find(j => j.id === id && j.owner === owner);
      if (!job) throw new Error("任务不存在或无权访问");
      apply(job); job.updatedAt = new Date().toISOString(); await this.write("index.json", index); return job;
    });
  }
  async poll(owner: number, id: string) {
    await assertGuaikeiLiveStore(this.root);
    const current = await this.get(owner, id);
    if (!active(current) || (current.status === "submitting" && Date.now() - Date.parse(current.createdAt) < 30_000)) return current;
    let query = false;
    const job = await this.update(owner, id, j => {
      if (active(j) && (!j.lastPolledAt || Date.now() - Date.parse(j.lastPolledAt) >= 5000)) { j.lastPolledAt = new Date().toISOString(); query = true; }
    });
    if (!query) return job;
    let response: Payload;
    try { response = await this.request(job.input, "GET"); }
    catch { return this.update(owner, id, j => { if (active(j)) { j.status = "unknown"; j.message = "结果查询失败，可继续查询同一任务；没有重新提交"; } }); }
    const receipt = `${job.id}.${randomUUID()}`;
    await this.write(`${receipt}.raw.json`, { receivedAt: new Date().toISOString(), errcode: response.errcode, data: response.data });
    if (response.errcode !== 0) return this.update(owner, id, j => {
      if (!active(j)) return;
      j.status = response.errcode > 0 && response.errcode < 10 ? "pending" : "failed";
      j.message = `供应商错误码${response.errcode}；${j.status === "pending" ? "稍后查询" : "需检查参数或账号，不自动重投"}`;
    });
    // 原始结果先落盘，即使标准化失败也可核查；不经前端暴露原始响应。
    // 兼容旧审计路径，但不得覆盖第一次已保存的原始结果；并发查询各自保留独立回执。
    try { await fs.link(path.join(this.root, `${receipt}.raw.json`), path.join(this.root, `${job.id}.raw.json`)); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
    try {
      const normalized = normalizeProviderData(job.input, response.data);
      await this.write(`${receipt}.normalized.json`, normalized);
      return this.update(owner, id, j => {
        if (!active(j)) return;
        Object.assign(j, normalized, { normalizationVersion: 2 }); j.status = normalized.items.length ? "completed" : "empty";
        j.message = normalized.rawCount && !normalized.items.length ? "返回数据均缺少核心ID或标题，不能用于分析" : "结果已保存；请检查质量并核对供应商真实费用";
      });
    } catch { return this.update(owner, id, j => { if (active(j)) { j.status = "failed"; j.message = "结果结构或条数不符合合同，原始响应已保留；不自动重投"; } }); }
  }
}
export const guaikeiService = new GuaikeiService();
