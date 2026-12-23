import { createFullReport } from "./report";
import { bookSequence } from "./book/sequence";
import { expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { workspace } from "./workspace";
import { issuer } from "./issue";
import { root, type Vault, type Stored } from "./vault";
import { type Credits, type Member } from "./access";
import { type Purchase } from "../../../shared/fullReportOrder";
import { reportRouter } from "../../routers/fullReport";
import type { TrpcContext } from "../../_core/context";
const member: Member = { id: 12, owner: false, privileged: false };
const order = (): Purchase => ({
  requestId: randomUUID(),
  product: "wellness",
  confirm: true,
  confirmedPoints: 200,
});
function fixture() {
  const files = new Map<string, Stored>();
  let time = Date.parse("2027-01-01T01:00:00Z");
  let sequence = 0;
  let fail = "";
  const vault: Vault = {
    async read(k) {
      return files.get(k) ?? null;
    },
    async put(k, bytes, v) {
      if ((files.get(k)?.generation ?? "0") !== v) throw Error("conflict");
      const final =
        k.endsWith("account.json") &&
        JSON.parse(bytes.toString()).items.length > 0;
      if (final && fail === "before") {
        fail = "";
        throw Error("save");
      }
      files.set(k, { bytes, generation: String(++sequence) });
      if (final && fail === "after") {
        fail = "";
        throw Error("receipt");
      }
    },
  };
  const charges = new Map<string, number>(),
    refunds = new Set<string>();
  const billing: Credits = {
    canPay: vi.fn(async () => true),
    charge: vi.fn(async (_id, amount, key) => {
      charges.set(key, amount);
      if (fail === "charged") {
        fail = "";
        throw Error("disconnected");
      }
      return { success: true, cost: amount };
    }),
    state: async (_id, key) => ({
      charged: charges.get(key) ?? 0,
      settled: !charges.has(key) || refunds.has(key),
    }),
    refund: vi.fn(async (_id, key) => {
      refunds.add(key);
    }),
  };
  const advisor = vi.fn(async () => ({
    choice: 0,
    status: "answered" as const,
    answer: "test",
    provider: "hydrogen" as const,
    alert: "none" as const,
    sources: [],
  }));
  const ask = vi.fn<import("./workspace").Dependencies["ask"]>(async () => {
    throw Error("unexpected");
  });
  const open = (m = member) =>
    workspace(m, {
      vault,
      billing,
      prepare: issuer(vault, async () => {
        throw Error("禁止测试排印");
      }),
      clock: () => time,
      advisor,
      ask,
    });
  return {
    open,
    advisor,
    billing,
    ask,
    dep: {
      vault,
      billing,
      prepare: issuer(vault, async () => {
        throw Error("禁止测试排印");
      }),
      clock: () => time,
      advisor,
      ask,
    },
    charges,
    refunds,
    fail: (v: string) => (fail = v),
    advance: (ms: number) => (time += ms),
  };
}
it("同单重取、跨设备重复下单、丢回执只收一次；隔离其他账户", async () => {
  const x = fixture(),
    o = order();
  x.fail("after");
  const item = await x.open().purchase(o);
  expect(await x.open().purchase(order())).toEqual(item);
  expect(await x.open().purchase(o)).toEqual(item);
  expect(x.billing.charge).toHaveBeenCalledTimes(1);
  expect(x.refunds.size).toBe(0);
  expect((await x.open().read(item.id)).plan?.weeks).toHaveLength(53);
  await expect(x.open({ ...member, id: 13 }).read(item.id)).rejects.toThrow(
    /权限/
  );
});
it("条件写并发只有一单，已扣的断线订单从原单恢复", async () => {
  const x = fixture(),
    o = order();
  x.fail("charged");
  await expect(x.open().purchase(o)).rejects.toThrow("disconnected");
  expect((await x.open().library()).pending?.id).toBe(o.requestId);
  await expect(x.open().resume(o.requestId)).rejects.toThrow(/正在核对/);
  x.advance(121000);
  await x.open().resume(o.requestId);
  expect(x.billing.charge).toHaveBeenCalledTimes(1);
  const y = fixture();
  await Promise.allSettled([
    y.open().purchase(order()),
    y.open().purchase(order()),
  ]);
  expect((await y.open().library()).items).toHaveLength(1);
  expect(y.billing.charge).toHaveBeenCalledTimes(1);
});
it("开通前存储失败按原单退款，跨日未开通退回，已关闭不能再扣", async () => {
  for (const fail of ["before", "charged"]) {
    const x = fixture(),
      o = order();
    x.fail(fail);
    await expect(x.open().purchase(o)).rejects.toThrow();
    if (fail === "charged") {
      x.advance(86400000);
      await expect(x.open().resume(o.requestId)).rejects.toThrow(/退回/);
    }
    expect(x.refunds.size).toBe(1);
    expect((await x.open().library()).items).toHaveLength(0);
    await expect(x.open().purchase(o)).rejects.toThrow(/关闭/);
    expect(x.billing.charge).toHaveBeenCalledTimes(1);
  }
});
it("指定语言只能由已核对本人签发，报价与健康门禁先于外部操作", async () => {
  const x = fixture(),
    app = x.open();
  await expect(
    app.purchase({ ...order(), confirmedPoints: 1 })
  ).rejects.toThrow(/报价/);
  const profile = {
    gender: "male" as const,
    birth: { year: 1991, month: 7, day: 8, hour: 11, minute: 0 },
    bornInMainlandChina: true,
  };
  await expect(
    x.open({ ...member, privileged: true }).purchase({
      ...order(),
      confirmedPoints: 0,
      product: "book",
      profile,
      edition: "commission",
    })
  ).rejects.toThrow(/权限/);
  const reply = await app.chat(randomUUID(), {
    scope: "weekly",
    question: "心臟病發作",
    requestId: randomUUID(),
    conversationId: randomUUID(),
    reference: { week: 1 },
    confirmedPoints: 0,
  });
  expect(reply.alert).toBe("emergency");
  expect(x.ask).not.toHaveBeenCalled();
  expect(x.billing.charge).not.toHaveBeenCalled();
});
it("反馈、替代、预览到确认只改一项；过期和清除可恢复", async () => {
  const x = fixture(),
    app = x.open(),
    id = (await app.purchase(order())).id;
  const plan = await app.week(id, {
    type: "preferences",
    revision: 0,
    week: 1,
    values: {
      nightShift: "yes",
      supplement: "希望在午休",
      appointments: [{ kind: "visit", date: "2027-01-03" }],
    },
  });
  expect(plan?.weeks[0].caution).toContain("复诊");
  expect(plan?.answers).not.toHaveProperty("supplement");
  const result = await app.week(id, {
    type: "report",
    topic: "diet",
    difficulty: "time",
    confirmed: true,
    week: 1,
    revision: 1,
  });
  const option = result!.weeks[0].followUp.options[0];
  expect(JSON.stringify(x.advisor.mock.calls)).not.toContain("希望在午休");
  await expect(
    app.week(id, { type: "confirm", id: option.id, week: 1, revision: 2 })
  ).rejects.toThrow(/核对/);
  const preview = await app.week(id, {
    type: "choose",
    id: option.id,
    week: 1,
    revision: 2,
  });
  expect(preview?.weeks[0].actions).toEqual(plan!.weeks[0].actions);
  const saved = await app.week(id, {
    type: "confirm",
    id: option.id,
    week: 1,
    revision: 3,
  });
  expect(saved?.weeks[0].actions).toEqual({
    ...plan!.weeks[0].actions,
    diet: option.text,
  });
  expect(saved?.weeks[1].followUp.prompt).toContain("上周");
  await expect(
    app.week(id, { type: "skip", week: 1, revision: 3 })
  ).rejects.toThrow(/更新/);
  x.advance(367 * 86400000);
  expect((await app.read(id)).plan).toBeNull();
  await expect(
    app.week(id, { type: "skip", week: 1, revision: 4 })
  ).rejects.toThrow(/权限/);
  expect(
    await app.week(id, { type: "clear", week: 1, revision: 4 })
  ).toBeNull();
  expect(x.billing.charge).toHaveBeenCalledTimes(1);
});
it("受保护的接口从购买到反馈、每问18、断线同单恢复与跨户拒绝", async () => {
  const x = fixture(),
    route = reportRouter(x.dep);
  const caller = (id: number) =>
    route.createCaller({
      user: { id, role: "user", openId: "test-user-" + id },
    } as TrpcContext);
  const app = caller(12);
  await expect(
    route.createCaller({ user: null } as TrpcContext).library()
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  expect((await app.library()).chatPoints).toBe(18);
  const { id } = await app.purchase(order());
  expect((await app.read({ id })).plan?.weeks).toHaveLength(53);
  await expect(caller(13).read({ id })).rejects.toThrow(/权限/);
  const request = {
    scope: "weekly" as const,
    question: "本周饮食如何安排",
    requestId: randomUUID(),
    conversationId: randomUUID(),
    reference: { week: 1 },
    confirmedPoints: 18,
  };
  await expect(
    app.chat({ id, request: { ...request, confirmedPoints: 0 } })
  ).rejects.toThrow(/报价/);
  x.ask.mockResolvedValue({
    status: "answered",
    provider: "hydrogen",
    answer: "仅测试回复",
    alert: "none",
    sources: [{ id: "week-1", title: "第一周" }],
  });
  x.fail("charged");
  await expect(app.chat({ id, request })).rejects.toThrow(/核对/);
  const item = await app.read({ id });
  expect(item.pendingAnswer?.points).toBe(18);
  expect(item.recent).toHaveLength(0);
  const reply = await app.settle({
    id,
    requestId: request.requestId,
    confirmedPoints: 18,
  });
  expect(reply.answer).toBe("仅测试回复");
  expect(await app.chat({ id, request })).toEqual(reply);
  expect(x.ask).toHaveBeenCalledTimes(1);
  expect(Array.from(x.charges.values())).toEqual([200, 18]);
  expect((await app.read({ id })).recent).toHaveLength(1);
  await expect(
    app.chat({ id, request: { ...request, question: "另一道题" } })
  ).rejects.toThrow(/权限/);
  x.ask.mockResolvedValueOnce({
    status: "refused",
    provider: "local",
    answer: "无法回答",
    alert: "none",
    sources: [],
  });
  expect(
    (await app.chat({ id, request: { ...request, requestId: randomUUID() } }))
      .status
  ).toBe("refused");
  expect(x.billing.charge).toHaveBeenCalledTimes(2);
});

const question = () => ({
  scope: "weekly" as const,
  question: "本周饮食如何安排",
  requestId: randomUUID(),
  conversationId: randomUUID(),
  reference: { week: 1 },
  confirmedPoints: 18,
});
const answer = {
  status: "answered" as const,
  provider: "hydrogen" as const,
  answer: "测试用回复",
  alert: "none" as const,
  sources: [{ id: "week-1", title: "第一周" }],
};
it("余额不足不启动排印或问答，身体提醒优先，已交付重取无需余额", async () => {
  const x = fixture(),
    app = x.open(),
    req = question();
  vi.mocked(x.billing.canPay).mockResolvedValueOnce(false);
  await expect(app.purchase(order())).rejects.toThrow("积分不足");
  const { id } = await app.purchase(order());
  vi.mocked(x.billing.canPay).mockResolvedValueOnce(false);
  expect((await app.chat(id, { ...req, question: "胸痛" })).alert).toBe(
    "emergency"
  );
  await expect(app.chat(id, req)).rejects.toThrow("积分不足");
  expect(x.ask).not.toHaveBeenCalled();
  x.ask.mockResolvedValue(answer);
  expect(await app.chat(id, req)).toEqual(answer);
  vi.mocked(x.billing.canPay).mockResolvedValue(false);
  expect(await app.chat(id, req)).toEqual(answer);
  expect(x.billing.charge).toHaveBeenCalledTimes(2);
});
it("核帐遇到断线且年期已满，恢复只退问答，不解锁过期内容", async () => {
  const x = fixture(),
    app = x.open(),
    { id } = await app.purchase(order()),
    req = question();
  x.ask.mockResolvedValue(answer);
  x.fail("charged");
  await expect(app.chat(id, req)).rejects.toThrow();
  x.advance(367 * 86400000);
  await expect(app.settle(id, req.requestId, 18)).rejects.toThrow("退回");
  expect(x.refunds.size).toBe(1);
  expect((await app.read(id)).recent).toEqual([]);
  expect((await app.read(id)).pendingAnswer).toBeUndefined();
  expect(x.ask).toHaveBeenCalledTimes(1);
});
it("问卷更新保留历史，原上下文不转发，清除可撤销记录", async () => {
  const x = fixture(),
    app = x.open(),
    { id } = await app.purchase(order()),
    req = question();
  x.ask.mockResolvedValue(answer);
  await app.chat(id, req);
  await app.week(id, {
    type: "preferences",
    revision: 0,
    week: 1,
    values: { away: "yes" },
  });
  expect((await app.read(id)).recent.length).toBe(1);
  await app.chat(id, {
    ...req,
    requestId: randomUUID(),
    question: "新的安排呢",
  });
  expect(x.ask.mock.calls[1][1].history).toEqual([]);
  await app.week(id, { type: "clear", revision: 1, week: 1 });
  expect((await app.read(id)).recent).toEqual([]);
  await expect(app.chat(id, req)).rejects.toThrow("未重复扣费");
  expect(x.ask).toHaveBeenCalledTimes(2);
});
it("并发核帐仅一笔扣点，金额不一致只退款一次", async () => {
  const x = fixture(),
    app = x.open(),
    { id } = await app.purchase(order()),
    req = question();
  x.ask.mockResolvedValue(answer);
  let unlock!: () => void;
  const blocked = new Promise<void>(r => {
    unlock = r;
  });
  const called = new Promise<void>(r => {
    vi.mocked(x.billing.charge).mockImplementationOnce(async (_u, _a, k) => {
      r();
      await blocked;
      x.charges.set(k, 19);
      return { success: true, cost: 19 };
    });
  });
  const first = app.chat(id, req);
  await called;
  await expect(app.settle(id, req.requestId, 18)).rejects.toThrow("正在核对");
  unlock();
  await expect(first).rejects.toThrow("退回");
  expect(x.billing.charge).toHaveBeenCalledTimes(2);
  expect(x.billing.refund).toHaveBeenCalledTimes(1);
  expect((await app.read(id)).recent).toHaveLength(0);
});

it("复诊、挂号和明确求医问题在本地处理，未先读账或询问模型", async () => {
  const x = fixture(),
    app = x.open(),
    id = randomUUID();
  for (const q of [
    "我週二在測試醫院複診",
    "想要掛號",
    "我应该就医吗",
    "今天急诊",
    "我要去覆診",
  ]) {
    const reply = await app.chat(id, { ...question(), question: q });
    expect(reply.provider).toBe("local");
    expect(reply.answer).toContain("请尽早到正规医疗机构就医");
  }
  expect(x.ask).not.toHaveBeenCalled();
  expect(x.billing.canPay).not.toHaveBeenCalled();
  expect(x.billing.charge).not.toHaveBeenCalled();
});

async function bookFixture() {
  const x = fixture();
  const app = workspace(member, {
    ...x.dep,
    prepare: issuer(x.dep.vault, async (reader, input, lib, options) => {
      const d = createFullReport(
        reader,
        input,
        lib,
        undefined,
        undefined,
        options?.privateBookOwner,
        "basic",
        options
      );
      return {
        order: bookSequence(d),
        languages: d.languages,
        version: d.version,
        cacheKey: "test-only",
        report: { pages: [], missing: [], imgs: [] },
        pdf: Buffer.from("%PDF-test-" + "x".repeat(1100)),
      };
    }),
  });
  const { id } = await app.purchase({
    ...order(),
    product: "book",
    edition: "ordinary",
    confirmedPoints: 500,
    profile: {
      gender: "female",
      bornInMainlandChina: true,
      birth: { year: 1991, month: 8, day: 19, hour: 10, minute: 0 },
    },
  });
  return { x, app, id };
}

it("原书问答隔离旧问卷和过期饮食上下文，原答仍可查阅", async () => {
  const { x, app, id } = await bookFixture();
  const req = {
    ...question(),
    scope: "report" as const,
    reference: { page: 36 },
  };
  const follow = () => app.chat(id, { ...req, requestId: randomUUID() });
  x.ask.mockResolvedValue({
    ...answer,
    sources: [{ id: "diet", title: "饮食", url: "https://example.invalid" }],
  });
  await app.chat(id, req);
  await follow();
  expect(x.ask.mock.calls[1][1].history).toHaveLength(1);
  await app.week(id, {
    type: "preferences",
    revision: 0,
    week: 1,
    values: { supplement: "不吃鸡蛋" },
  });
  await follow();
  x.advance(367 * 86400000);
  await follow();
  expect(x.ask.mock.calls.slice(2).map(([, c]) => c.history)).toEqual([[], []]);
  expect((await app.read(id)).recent).toHaveLength(4);
  await app.chat(id, req);
  expect(x.ask).toHaveBeenCalledTimes(4);
  expect(Array.from(x.charges.values())).toEqual([500, 18, 18, 18, 18]);
});

it("同一节气的相邻两周分别确认限制，月份、日历和周详情只改变对应日期", async () => {
  const { x, app, id } = await bookFixture();
  let revision = 0;
  for (const [week, topic, supplement] of [
    [1, "diet", "这周不能吃豆腐"],
    [2, "activity", "这周无法走路"],
  ] as const) {
    const proposed = await app.week(id, {
      type: "report",
      week,
      revision: revision++,
      topic,
      supplement,
      confirmed: true,
      difficulty: "other",
    });
    const option = proposed!.weeks[week - 1].followUp.options[0].id;
    for (const type of ["choose", "confirm"] as const)
      await app.week(id, { type, week, revision: revision++, id: option });
  }
  const { plan, view } = await app.read(id);
  expect(view!.months.flatMap(m => m.terms)).toEqual(view!.wellness);
  for (const date of [
    "2026-12-31",
    "2027-01-01",
    "2027-01-07",
    "2027-01-08",
    "2027-01-14",
    "2027-01-15",
  ]) {
    const entries = view!.wellness.filter(
      t => t.start <= date && date < t.endExclusive
    );
    expect(entries).toHaveLength(1);
    const term = entries[0];
    const first = date >= "2027-01-01" && date <= "2027-01-07";
    const second = date >= "2027-01-08" && date <= "2027-01-14";
    expect(!!term.menu).toBe(!first);
    expect(term.advice.includes(plan!.weeks[0].actions.diet)).toBe(first);
    expect(term.advice.includes(plan!.weeks[1].actions.activity)).toBe(second);
    const guides = plan!.guides!.filter(
      g => g.start <= date && date < g.endExclusive
    );
    if (date >= plan!.start) {
      expect(guides).toHaveLength(1);
      expect(!!guides[0].meal).toBe(!first);
    }
  }
  expect(Array.from(x.charges.values())).toEqual([500]);
});

it("单购可自选命盘日程，不解锁命书；改问卷保留情境，清除后移除", async () => {
  const x = fixture(),
    app = x.open(),
    { id, app: book } = await bookFixture();
  const profile = {
    gender: "female" as const,
    bornInMainlandChina: true,
    birth: { year: 1991, month: 8, day: 19, hour: 10, minute: 0 },
  };
  const input = { ...order(), product: "wellness" as const, profile };
  const issued = await app.purchase(input);
  expect(issued.amount).toBe(200);
  expect(await app.purchase(input)).toEqual(issued);
  await expect(
    app.purchase({ ...input, profile: { ...profile, gender: "male" } })
  ).rejects.toThrow(/订单内容已改变/);
  const first = await app.read(issued.id);
  expect(first.view).toBeNull();
  expect(first.pages).toBe(0);
  await expect(app.download(issued.id)).rejects.toThrow();
  const labels = (p: typeof first.plan) => p!.weeks.map(w => w.focus);
  expect(labels(first.plan)).toEqual(labels((await book.read(id)).plan));
  const update = await app.week(issued.id, {
    type: "preferences",
    week: 1,
    revision: 0,
    values: { appointments: [{ kind: "visit", date: "2027-01-03" }] },
  });
  expect(labels(update)).toEqual(labels(first.plan));
  expect(update!.weeks[0].caution).toContain("复诊");
  const snapshot = async () =>
    JSON.parse(
      (await x.dep.vault.read(
        root(member.id) + "account.json"
      ))!.bytes.toString()
    ).items[0];
  const stored = await snapshot();
  expect(stored.schedule.length).toBeGreaterThan(11);
  for (const key of ["profile", "input", "pdf", "birth", "pillars", "luck"])
    expect(JSON.stringify(stored)).not.toContain('"' + key + '":');
  const reset = await app.week(issued.id, {
    type: "clear",
    week: 1,
    revision: 1,
  });
  const plain = fixture().open();
  expect(labels(reset)).toEqual(
    labels((await plain.read((await plain.purchase(order())).id)).plan)
  );
  expect(labels(reset)).not.toEqual(labels(first.plan));
  expect(await snapshot()).not.toHaveProperty("schedule");
  expect(x.billing.charge).toHaveBeenCalledTimes(1);
});
