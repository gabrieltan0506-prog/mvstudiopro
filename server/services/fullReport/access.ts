import { YIN_METHOD } from "../../../shared/bazi/yinBirth";
import { createHash } from "node:crypto";
import { currentSolarMonth } from "./solarMonth";
import {
  fullReportPrices,
  answerPoints,
  purchaseSchema,
  type Purchase,
  type Library,
  type LibraryItem,
} from "../../../shared/fullReportOrder";
import {
  type Vault,
  encode,
  decode,
  denied,
  root,
  ReadingError,
} from "./vault";
import type { WeeklyMonth } from "./weekly";
import type { ReportInput } from "./report";
import type { ChatReply, ChatScope } from "../../../shared/fullReportChat";
import {
  weeklyPlanSchema,
  type WeeklyPlan,
} from "../../../shared/fullReportWeekly";

export type Member = { id: number; owner: boolean; privileged: boolean };
export type RecordItem = LibraryItem & {
  key: string;
  fingerprint: string;
  input?: ReportInput;
  schedule?: WeeklyMonth[];
  edition?: "personal" | "ordinary" | "commission";
  plan: WeeklyPlan;
  pdf?: string;
  pendingAnswer?: { amount: number; message: AnswerRecord; lease?: number };
  messages?: AnswerRecord[];
  operation?: { key: string; expires: number };
};
export type AnswerRecord = {
  planRevision?: number;
  fingerprint: string;
  requestId: string;
  conversationId: string;
  scope: ChatScope;
  question: string;
  reply: ChatReply;
};
type Pending = {
  item: RecordItem;
  lease?: number;
  phase: "charging" | "refunding";
};
type State = {
  account: number;
  items: RecordItem[];
  pending?: Pending;
  closed: string[];
};
export interface Credits {
  canPay: (id: number, amount: number) => Promise<boolean>;
  charge: (
    id: number,
    amount: number,
    key: string
  ) => Promise<{ success: boolean; cost: number }>;
  state: (
    id: number,
    key: string,
    reverse: string
  ) => Promise<{ charged: number; settled: boolean }>;
  refund: (id: number, key: string, reverse: string) => Promise<void>;
}
export type Prepared = Pick<
  RecordItem,
  "plan" | "input" | "pdf" | "language" | "schedule"
>;
export type Prepare = (
  user: Member,
  input: Purchase,
  start: string,
  endExclusive: string
) => Promise<Prepared>;
export const sha = (x: Buffer) => createHash("sha256").update(x).digest("hex");
export const beijingDay = (ms: number) =>
  new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);
export function nextAnniversary(today: string) {
  const date = new Date(today + "T00:00:00Z");
  date.setUTCFullYear(date.getUTCFullYear() + 1);
  if (date.getUTCDate() !== Number(today.slice(-2))) date.setUTCDate(0);
  return date.toISOString().slice(0, 10);
}
export function isActive(item: LibraryItem, day: string) {
  return item.start <= day && day < item.endExclusive;
}
function itemInfo({
  id,
  product,
  start,
  endExclusive,
  amount,
  language,
}: LibraryItem): LibraryItem {
  return { id, product, start, endExclusive, amount, language };
}
export const pricesFor = (user: Member) =>
  user.privileged ? { book: 0, wellness: 0 } : fullReportPrices;
export function ledger(
  user: Member,
  vault: Vault,
  billing: Credits,
  prepare: Prepare,
  clock: () => number = Date.now
) {
  const uid = user.id;
  const path = root(uid) + "account.json";
  const today = () => beijingDay(clock());
  async function load() {
    const file = await vault.read(path);
    const state: State = file
      ? decode<State>(file)
      : { account: uid, items: [], closed: [] };
    if (
      state.account !== uid ||
      !Array.isArray(state.items) ||
      !Array.isArray(state.closed)
    )
      denied();
    return { state, version: file?.generation ?? "0" };
  }
  const save = (state: State, version: string) =>
    vault.put(path, encode(state), version);
  async function library(): Promise<Library> {
    const { state } = await load();
    const item = state.pending?.item;
    return {
      today: today(),
      items: state.items.map(itemInfo),
      prices: pricesFor(user),
      owner: user.owner,
      chatPoints: user.privileged ? 0 : answerPoints,
      ...(item
        ? {
            pending: {
              id: item.id,
              amount: item.amount,
              product: item.product,
              phase: state.pending!.phase,
            },
          }
        : {}),
    };
  }
  async function lookup(id: string) {
    const { state, version } = await load();
    const item = state.items.find(o => o.id === id);
    if (
      !item ||
      item.plan.subjectId !== id ||
      (item.input && item.input.subjectId !== id)
    )
      denied();
    if (item.edition && item.edition !== "ordinary" && !user.owner) denied();
    if (
      item.start !== item.plan.start ||
      item.endExclusive !== item.plan.endExclusive
    )
      denied();
    if (item.amount) {
      const check = await billing.state(
        uid,
        "fullReport/" + uid + "/" + id,
        "fullReport-refund/" + uid + "/" + id
      );
      if (check.settled || check.charged !== item.amount) denied();
    }
    return { item, state, version };
  }
  async function resume(id: string): Promise<LibraryItem> {
    const snapshot = await load();
    const { state } = snapshot;
    let version = snapshot.version;
    const previous = state.items.find(o => o.id === id);
    if (previous) return itemInfo((await lookup(id)).item);
    const p = state.pending;
    if (!p || p.item.id !== id) denied();
    const { item } = p;
    if (p.phase === "charging" && item.amount) {
      if (p.lease && p.lease > clock())
        throw new ReadingError("正在核对同一笔积分，请稍后查看书架。");
      p.lease = clock() + 120000;
      await save(state, version);
      const locked = await load();
      if (
        locked.state.pending?.item.id !== id ||
        locked.state.pending.lease !== p.lease ||
        locked.state.pending.phase !== p.phase
      )
        throw new ReadingError("订单状态已更新，请重新核对。");
      version = locked.version;
      // 不用锁定前的副本回写其他订单的问卷。
      state.items = locked.state.items;
    }
    const key = "fullReport/" + uid + "/" + id,
      reverse = "fullReport-refund/" + uid + "/" + id;
    const close = async (message: string): Promise<never> => {
      state.closed.push(id);
      delete state.pending;
      await save(state, version);
      throw new ReadingError(message);
    };
    if (
      p.phase === "charging" &&
      (item.start !== today() ||
        (item.edition && item.edition !== "ordinary" && !user.owner) ||
        (!item.amount && pricesFor(user)[item.product] !== 0))
    ) {
      if (item.amount) {
        const status = await billing.state(uid, key, reverse);
        if (status.charged && !status.settled) {
          p.phase = "refunding";
          await save(state, version);
          return resume(id);
        }
      }
      return close("开通日期或权限已变，请重新确认。");
    }
    if (p.phase === "refunding") {
      const status = await billing.state(uid, key, reverse);
      if (status.charged && !status.settled)
        await billing.refund(uid, key, reverse);
      const end = await billing.state(uid, key, reverse);
      if (!end.settled)
        throw new ReadingError("退款尚未确认，请继续核对原订单。");
      return close("未开通，已核对退回原扣积分。");
    }
    if (item.amount) {
      const status = await billing.state(uid, key, reverse);
      if (status.charged && status.settled)
        return close("这次扣费已经退回，请重新确认。");
      if (!status.charged && item.amount !== pricesFor(user)[item.product])
        return close("报价已变化，请重新确认。");
      const result = status.charged
        ? { success: true, cost: status.charged }
        : await billing.charge(uid, item.amount, key);
      if (!result.success) return close("积分不足，请充值后重新确认。");
      const cost = result.cost;
      if (cost !== item.amount) {
        p.phase = "refunding";
        await save(state, version);
        return resume(id);
      }
    }
    state.items.unshift(item);
    delete state.pending;
    try {
      await save(state, version);
    } catch {
      // 写入回执可能丢失。只有取得同一待扣记录的条件写锁后才可退款，不能误退已交付的订单。
      const latest = await load();
      const paid = latest.state.items.find(x => x.id === id);
      if (paid) return itemInfo(paid);
      if (latest.state.pending?.item.id !== id || !item.amount)
        throw new ReadingError("请核对原订单，不要重新购买。");
      latest.state.pending.phase = "refunding";
      await save(latest.state, latest.version);
      return resume(id);
    }
    return itemInfo(item);
  }
  async function purchase(raw: Purchase) {
    const order = purchaseSchema.parse(raw);
    const { state, version } = await load();
    const id = order.requestId;
    const fingerprint = sha(encode(order));
    const known =
      state.items.find(o => o.id === id) ??
      (state.pending?.item.id === id ? state.pending.item : null);
    if (known) {
      if (fingerprint !== known.fingerprint)
        throw new ReadingError("订单内容已改变，请从书架核对原订单。");
      return resume(id);
    }
    if (state.closed.includes(id))
      throw new ReadingError("订单已关闭，请重新确认。");
    if (state.pending) throw new ReadingError("有订单待核对，请先从书架恢复。");
    const amount = pricesFor(user)[order.product];
    if (order.confirmedPoints !== amount)
      throw new ReadingError("报价已变化，请重新确认。");
    if (order.product === "book" && order.edition !== "ordinary" && !user.owner)
      denied();
    const start = today(),
      endExclusive = nextAnniversary(start);
    const key = sha(
      encode(
        order.product === "book"
          ? [
              order.product,
              order.profile,
              order.edition,
              currentSolarMonth(start),
            ]
          : [order.product]
      )
    );
    const included = state.items.find(i =>
      order.product === "book" ? i.key === key : isActive(i, start)
    );
    if (included) {
      const saved = (await lookup(included.id)).item;
      // 排法不另计价。同一节月重复下单沿用已购命书，不用旧书冒充重排结果。
      if (order.product === "book" && order.qimenMethod) {
        const method = saved.input?.birthPan?.seed.method;
        if (!method)
          throw new ReadingError(
            "本节月已有旧版命书，未保存生时奇门。请从书架查看原书，本次未扣积分。"
          );
        if ((method === YIN_METHOD ? "yinpan" : method) !== order.qimenMethod)
          throw new ReadingError(
            "本节月已有另一排法的命书。请从书架查看原书，本次未扣积分。"
          );
      }
      return itemInfo(saved);
    }
    if (amount && !(await billing.canPay(uid, amount)))
      throw new ReadingError("积分不足，未开通或扣费。");
    const ready = await prepare(user, order, start, endExclusive);
    if (
      ready.plan.subjectId !== id ||
      ready.plan.start !== start ||
      ready.plan.endExclusive !== endExclusive ||
      (order.product === "book" &&
        (!ready.pdf ||
          ready.input?.subjectId !== id ||
          ready.language !==
            (order.edition === "ordinary" ? "zh-Hans" : "zh-Hant")))
    )
      denied();
    weeklyPlanSchema.parse(ready.plan);
    if (today() !== start) throw new ReadingError("已跨日，请核对日期后重试。");
    const item: RecordItem = {
      id,
      product: order.product,
      start,
      endExclusive,
      amount,
      key,
      fingerprint,
      ...ready,
      ...(order.product === "book" ? { edition: order.edition } : {}),
    };
    state.pending = { item, phase: "charging" };
    await save(state, version);
    return resume(id);
  }
  return { library, lookup, purchase, resume, today, save };
}
