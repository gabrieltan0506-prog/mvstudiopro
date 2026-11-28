type MoneyRecord = { id: number; path: string; single: number; balance: number; created_at: string };
type Page = { errcode: number; data?: { balance?: number; list?: MoneyRecord[] } };
export type GuaikeiBalance = { checkedAt: string; balanceCents: number | null; todaySpentCents: number;
  todayByPlatform: Record<string, number>; todayComplete: boolean; lowBalance: boolean | null;
  ledgerBalanceCents: number | null; balanceConsistent: boolean; error?: string };

async function readPage(page: number): Promise<Page> {
  const token = process.env.GUAIKEI_API_TOKEN?.trim();
  if (!process.env.FLY_APP_NAME || !token) throw Error("Fly未配置采集Token");
  const url = new URL("https://www.guaikei.com/api/token/numbers");
  url.searchParams.set("_", String(Math.floor(Date.now() / 1000)));
  url.searchParams.set("token", token); url.searchParams.set("page", String(page));
  // 官方只读接口要求query鉴权；URL和异常正文绝不进入日志或前端。
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw Error("供应商余额查询失败");
  const reader = response.body?.getReader();
  if (!reader) throw Error("供应商余额响应为空");
  const chunks: Uint8Array[] = []; let bytes = 0;
  try { while (true) { const { done, value } = await reader.read(); if (done) break;
    bytes += value.byteLength; if (bytes > 2_000_000) throw Error("余额响应过大"); chunks.push(value); } }
  finally { await reader.cancel().catch(() => {}); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
/** 资金记录的接口路径 → 平台键（与今日花费分平台统计同一口径）。 */
export function guaikeiLedgerPlatform(path: string) {
  const value = String(path || "");
  return value.startsWith("weixin/video") || value.startsWith("wechat/video") ? "wechat"
    : value.startsWith("weixin/article") || value.startsWith("wechat/article") ? "wechat_articles"
      : value.split("/")[0];
}
const cents = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value * 100) : null;
const day = (ms: number) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);

export async function readGuaikeiBalance(fetchPage = readPage, now = Date.now()): Promise<GuaikeiBalance> {
  const result: GuaikeiBalance = { checkedAt: new Date(now).toISOString(), balanceCents: null, todaySpentCents: 0,
    todayByPlatform: {}, todayComplete: false, lowBalance: null, ledgerBalanceCents: null, balanceConsistent: false };
  const seen = new Set<number>();
  try {
    for (let page = 1; page <= 20; page++) {
      const response = await fetchPage(page);
      if (response.errcode !== 0 || !Array.isArray(response.data?.list)) throw Error("余额响应格式错误");
      if (page === 1) {
        result.balanceCents = cents(response.data.balance);
        if (result.balanceCents === null) throw Error("余额字段缺失");
        result.lowBalance = result.balanceCents < 500;
      }
      const rows = response.data!.list!;
      if (!rows.length) { result.todayComplete = true; break; }
      let reachedEarlier = false, added = 0;
      for (const row of rows) {
        if (!Number.isSafeInteger(row.id) || seen.has(row.id)) continue;
        seen.add(row.id); added++;
        const at = Date.parse(row.created_at);
        const cost = cents(row.single);
        if (!Number.isFinite(at) || cost === null) throw Error("资金记录格式错误");
        if (result.ledgerBalanceCents === null && cents(row.balance) !== null) result.ledgerBalanceCents = cents(row.balance)! - cost;
        if (day(at) < day(now)) { reachedEarlier = true; continue; }
        if (day(at) !== day(now)) continue;
        const platform = guaikeiLedgerPlatform(row.path);
        result.todaySpentCents += cost;
        result.todayByPlatform[platform] = (result.todayByPlatform[platform] || 0) + cost;
      }
      if (reachedEarlier) { result.todayComplete = true; break; }
      if (!added) break;
    }
    result.balanceConsistent = result.ledgerBalanceCents === null || result.ledgerBalanceCents === result.balanceCents;
    // 两个供应商字段口径不同，保留原值并告知核对，不能悄悄改写成推算余额。
    return result;
  } catch {
    return { ...result, balanceCents: null, lowBalance: null, todayComplete: false, error: "供应商余额未确认，请稍后刷新；未读取或显示Token" };
  }
}

export type GuaikeiLedgerRow = { id: number; platform: string; cents: number; atMs: number };
/** complete=true 表示确实翻到了早于 sinceMs 的记录，这段时间内的扣款都在 rows 里；其余情况一律 false（核对不了）。 */
export type GuaikeiLedger = { rows: GuaikeiLedgerRow[]; complete: boolean };
/** 资金记录应按时间由新到旧返回；相邻记录允许的时间倒挂（同一秒内的先后）。 */
const LEDGER_ORDER_TOLERANCE_MS = 60_000;
/**
 * 读取 sinceMs 以来的供应商资金记录（只读接口），供「失败任务有没有被扣款」的核对使用。
 * 宁可判「核对不了」也不误判「已读全」：
 * - 只有真的读到一条早于 sinceMs 的记录才算读全；空页（哪怕接口报成功）、整页重复、翻到页数上限都不算；
 * - 记录不是由新到旧排列（提前收尾会漏掉更早页里的扣款）不算；
 * - 任何一页读不出或格式不对直接抛错。
 */
export async function readGuaikeiLedger(sinceMs: number, fetchPage = readPage, maxPages = 60): Promise<GuaikeiLedger> {
  const rows: GuaikeiLedgerRow[] = [];
  const seen = new Set<number>();
  let previousAtMs = Number.POSITIVE_INFINITY;
  for (let page = 1; page <= maxPages; page++) {
    const response = await fetchPage(page);
    if (response.errcode !== 0 || !Array.isArray(response.data?.list)) throw Error("资金记录响应格式错误");
    const list = response.data!.list!;
    if (!list.length) return { rows, complete: false };
    let reachedEarlier = false, added = 0;
    for (const row of list) {
      if (!Number.isSafeInteger(row.id) || seen.has(row.id)) continue;
      seen.add(row.id); added++;
      const atMs = Date.parse(row.created_at), cost = cents(row.single);
      if (!Number.isFinite(atMs) || cost === null) throw Error("资金记录格式错误");
      if (atMs > previousAtMs + LEDGER_ORDER_TOLERANCE_MS) return { rows, complete: false };
      previousAtMs = Math.min(previousAtMs, atMs);
      if (atMs < sinceMs) { reachedEarlier = true; continue; }
      rows.push({ id: row.id, platform: guaikeiLedgerPlatform(row.path), cents: cost, atMs });
    }
    if (reachedEarlier) return { rows, complete: true };
    if (!added) return { rows, complete: false };
  }
  return { rows, complete: false };
}
