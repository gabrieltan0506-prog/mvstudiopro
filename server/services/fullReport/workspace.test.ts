import { visibleBasis, relevantAction } from "./issueRange";
import { createFullReport } from "./report";
import { bookSequence } from "./book/sequence";
import { expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { workspace } from "./workspace";
import { issuer } from "./issue";
import { root, type Vault, type Stored } from "./vault";
import { type Credits, type Member } from "./access";
import { renderBook } from "./book";
import { answerReportChat } from "./chat";
import { factsFor } from "./chatFacts";
import { purchaseSchema, type Purchase } from "../../../shared/fullReportOrder";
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

async function bookFixture(
  qimenMethod?: "yinpan" | "zhirun" | "chaibu",
  printedBirth = false,
  birth: BookPurchase["profile"]["birth"] = {
    year: 1991,
    month: 8,
    day: 19,
    hour: 10,
    minute: 0,
  }
) {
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
        pdf: Buffer.from(
          "%PDF-test-/Dest /working-map /Dest /pattern " +
            (printedBirth ? "/Dest /birth-grid " : "") +
            "x".repeat(1100)
        ),
      };
    }),
  });
  const { id } = await app.purchase({
    ...order(),
    product: "book",
    edition: "ordinary",
    confirmedPoints: 500,
    ...(qimenMethod ? { qimenMethod } : {}),
    profile: {
      gender: "female",
      bornInMainlandChina: true,
      birth,
    },
  });
  return { x, app, id };
}

it("原书问答隔离旧问卷和过期饮食上下文，原答仍可查阅", async () => {
  const { x, app, id } = await bookFixture();
  const req = {
    ...question(),
    scope: "report" as const,
    reference: { page: 37 },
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
  expect(view!.wellness.some(t => t.start < "2027-01-01")).toBe(false);
  for (const date of [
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

it.each([
  { month: 4, day: 12, hour: 2 },
  { month: 9, day: 13, hour: 1 },
])("个人周方案与命书都在扣费前拦截夏令时疑点 $month 月", async clock => {
  const { x, app, printed } = mealFixture();
  const book = firstOrder();
  book.profile.birth = { year: 1987, ...clock, minute: 30 };
  const request = {
    ...order(),
    product: "wellness" as const,
    profile: book.profile,
  };
  for (const input of [book, request]) {
    await expect(app.purchase(input)).rejects.toThrow(/夏令时跳时或重复区间/);
  }
  expect(printed).toHaveLength(0);
  expect(x.charges.size).toBe(0);
  expect(x.refunds.size).toBe(0);
  expect(await x.dep.vault.read(root(member.id) + "account.json")).toBeNull();

  const fixed = {
    ...request,
    profile: {
      ...book.profile,
      ...(clock.month === 4
        ? { birth: { ...book.profile.birth, hour: 3 } }
        : {
            bornInMainlandChina: false,
            birthplace: {
              label: "指定时差",
              longitude: 120,
              timezoneOffsetMinutes: 480,
            },
          }),
    },
  };
  const issued = await app.purchase(fixed);
  expect(await app.purchase(fixed)).toEqual(issued);
  const state = await app.read({ id: issued.id });
  expect(state.view).toBeNull();
  expect(state.plan?.weeks).toHaveLength(53);
  expect(Array.from(x.charges.values())).toEqual([200]);
  expect(x.refunds.size).toBe(0);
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

type BookPurchase = Extract<Purchase, { product: "book" }>;
it("童限缺分时在新单准备阶段停止，重试不留待扣或已购记录", async () => {
  const x = fixture();
  const app = reportRouter(x.dep).createCaller({
    user: { id: member.id, role: "user", openId: "test-user-12" },
  } as TrpcContext);
  const request = firstOrder();
  request.profile.birth = {
    year: 2024,
    month: 12,
    day: 6,
    hour: 20,
    minute: 16,
  };
  for (let i = 0; i < 2; i++)
    await expect(app.purchase(request)).rejects.toThrow(/评分依据.*未扣积分/);
  const library = await app.library();
  expect(library.items).toEqual([]);
  expect(library.pending).toBeFalsy();
  expect(x.billing.charge).not.toHaveBeenCalled();
  expect(x.billing.refund).not.toHaveBeenCalled();
});

function firstOrder(meal?: BookPurchase["meal"]): BookPurchase {
  return {
    requestId: randomUUID(),
    confirm: true,
    confirmedPoints: 500,
    product: "book",
    edition: "ordinary",
    profile: {
      gender: "female",
      bornInMainlandChina: true,
      birth: { year: 1991, month: 8, day: 19, hour: 10, minute: 0 },
    },
    ...(meal ? { meal } : {}),
  };
}
function mealFixture(legacyPages = false) {
  const x = fixture();
  const printed: string[] = [];
  const dep = {
    ...x.dep,
    prepare: issuer(x.dep.vault, async (reader, input, lib, options) => {
      // 真正运行排印模板；此处仅替代浏览器输出字节，另用实际 PDF 检查版面。
      const result = renderBook(reader, input, lib, options);
      printed.push(result.html);
      return {
        ...result,
        report: { pages: [], missing: [], imgs: [] },
        pdf: Buffer.from(
          "%PDF-test-/Dest /working-map " +
            (legacyPages ? "" : "/Dest /pattern ") +
            "y".repeat(1100)
        ),
      };
    }),
  };
  const app = reportRouter(dep).createCaller({
    user: { id: member.id, role: "user", openId: "test-reading" },
  } as TrpcContext);
  const stored = async () =>
    (await dep.vault.read(root(member.id) + "account.json"))!.bytes.toString();
  return { x, printed, dep, app, stored };
}
it("仅首购命书接受饮食子集，兼容原请求及跳过，不放宽其他字段", () => {
  const o = firstOrder();
  expect(purchaseSchema.parse(o)).toEqual(o);
  const skipped = firstOrder({ restrictFood: "skip" });
  expect(purchaseSchema.parse(skipped)).toEqual(skipped);
  for (const meal of [
    { goal: "sleep" },
    { appointments: [] },
    { subjectId: "test-other" },
    { menuStyle: "invalid" },
    { restrictFood: false },
    { supplement: "甲".repeat(2001) },
  ]) {
    expect(purchaseSchema.safeParse({ ...o, meal }).success).toBe(false);
  }
  expect(
    purchaseSchema.safeParse({ ...order(), meal: { restrictFood: "yes" } })
      .success
  ).toBe(false);
});
it("普通入口首购的偏好进入原书、问答、阅读页与周计划，同单同节月均不再印或扣费", async () => {
  const { app, x, printed, stored } = mealFixture();
  const o = firstOrder({
    restrictFood: "no",
    menuStyle: "steam",
    supplement: "口味：清淡，喜爱食材：鱼，喜爱汤品：粤式汤",
  });
  const item = await app.purchase(o);
  const { id } = item;
  expect(await app.purchase(o)).toEqual(item);
  expect(await app.purchase(firstOrder({ restrictFood: "yes" }))).toEqual(item);
  await expect(
    app.purchase({ ...o, meal: { restrictFood: "yes" } })
  ).rejects.toThrow(/订单内容已改变/);
  expect(printed).toHaveLength(1);
  expect(x.billing.charge).toHaveBeenCalledTimes(1);
  const state = await app.read({ id });
  expect(state.plan!.answers).toEqual({
    restrictFood: "no",
    menuStyle: "steam",
  });
  expect(state.plan!.hasSupplement).toBe(true);
  const dish = state.plan!.guides![0].meal!.dish;
  expect(dish).toContain("鱼");
  expect(printed[0]).toContain(dish);
  expect(state.view!.wellness.some(t => t.menu?.dish === dish)).toBe(true);
  expect(JSON.stringify(state) + printed[0]).not.toContain(o.meal!.supplement!);
  expect((await stored()).split(o.meal!.supplement!)).toHaveLength(2);
  const request = {
    ...question(),
    scope: "report" as const,
    reference: { page: 37 },
    question: "第一月的菜汤怎么选？",
  };
  x.ask.mockResolvedValueOnce(answer);
  await app.chat({ id, request });
  const c = x.ask.mock.calls[0][1];
  expect(c.report?.months[0].start).toEqual(item.start);
  expect(c.report?.taste?.fish).toBe(true);
  const facts = factsFor(request, c, false);
  expect(facts.find(f => f.sources[0].id === "personal-menu")?.text).toContain(
    dish
  );
  expect(JSON.stringify(facts)).not.toContain(o.meal!.supplement!);
}, 45000);
it.each(["personal", "commission"] as const)(
  "站长 %s 首购忌口先于偏好，清除只改问卷，原件可重读",
  async edition => {
    const { dep, x, printed, stored } = mealFixture();
    const app = workspace({ ...member, owner: true, privileged: true }, dep);
    const input = {
      ...firstOrder({
        restrictFood: "yes",
        supplement: "喜爱食材：鱼，私密标记QZ",
      }),
      edition,
      confirmedPoints: 0,
    };
    const item = await app.purchase(input);
    const { id } = item;
    expect(item.language).toBe("zh-Hant");
    const before = await app.read(id);
    expect(before.plan!.guides!.every(g => !g.meal)).toBe(true);
    expect(before.view!.wellness.every(t => !t.menu)).toBe(true);
    expect(printed[0]).not.toContain('class="bc-dish"');
    expect(printed[0] + JSON.stringify(before)).not.toContain("私密标记QZ");
    const original = await app.download(id);
    x.ask.mockResolvedValueOnce(answer);
    const request = {
      ...question(),
      confirmedPoints: 0,
      scope: "report" as const,
      reference: { page: 37 },
      question: "第一月的菜汤怎么选？",
    };
    await app.chat(id, request);
    const facts = factsFor(request, x.ask.mock.calls[0][1], false);
    expect(facts.some(f => f.sources[0].id === "personal-menu")).toBe(false);
    await app.week(id, { type: "clear", revision: 0, week: 1 });
    expect(await stored()).not.toContain("私密标记QZ");
    expect((await app.read(id)).plan?.hasSupplement).toBe(false);
    expect(await app.download(id)).toEqual(original);
    expect(printed).toHaveLength(1);
    expect(x.billing.charge).not.toHaveBeenCalled();
  },
  45000
);

it("周问卷跳过或漏传限制时保留已知忌口，明确解除后再显示菜谱", async () => {
  const { app, x, printed } = mealFixture();
  const { id } = await app.purchase(firstOrder({ restrictFood: "yes" }));
  const original = await app.download({ id });
  const save = (revision: number, restrictFood?: "skip" | "no") =>
    app.week({
      id,
      event: {
        type: "preferences",
        week: 1,
        revision,
        values: {
          menuStyle: "steam",
          ...(restrictFood ? { restrictFood } : {}),
        },
      },
    });
  for (const [revision, choice] of Array.from(
    (["skip", undefined] as const).entries()
  )) {
    const updated = await save(revision, choice);
    expect(updated?.answers).toMatchObject({
      restrictFood: "yes",
      menuStyle: "steam",
    });
    expect(updated!.guides!.length).toBeGreaterThan(0);
    expect(updated!.guides!.every(g => !g.meal)).toBe(true);
    const state = await app.read({ id });
    expect(state.plan!.answers.restrictFood).toBe("yes");
    expect(state.view!.wellness.every(t => !t.menu)).toBe(true);
  }
  await expect(save(1, "no")).rejects.toThrow(/方案已更新/);
  expect((await app.read({ id })).plan!.answers.restrictFood).toBe("yes");
  expect((await save(2, "no"))!.guides!.some(g => g.meal)).toBe(true);
  expect((await app.read({ id })).view!.wellness.some(t => t.menu)).toBe(true);
  expect(await app.download({ id })).toEqual(original);
  expect(printed).toHaveLength(1);
  expect(x.billing.charge).toHaveBeenCalledTimes(1);
}, 45000);

it("断线恢复只用原单饮食限制，改答、跳过和另开请求均不能覆盖或重扣", async () => {
  const { x, printed, app, stored } = mealFixture();
  const original = firstOrder({
    restrictFood: "yes",
    supplement: "口味：清淡\n喜爱食材：鱼",
  });
  const id = original.requestId;
  x.fail("charged");
  await expect(app.purchase(original)).rejects.toThrow();
  expect((await app.library()).pending?.id).toBe(id);
  await expect(
    app.purchase({ ...original, meal: { restrictFood: "skip" } })
  ).rejects.toThrow("订单内容已改变");
  const changed = firstOrder({
    restrictFood: "no",
    supplement: "喜爱食材：牛肉",
  });
  await expect(app.purchase(changed)).rejects.toThrow("有订单待核对");
  x.advance(121000);
  const item = await app.resume({ id });
  expect(await app.purchase(original)).toEqual(item);
  expect(await app.purchase(changed)).toEqual(item);
  const state = await app.read({ id });
  expect(state.plan?.answers.restrictFood).toBe("yes");
  expect(state.view?.wellness.some(t => t.menu)).toBe(false);
  expect(await stored()).not.toContain("喜爱食材：牛肉");
  expect(printed).toHaveLength(1);
  expect(printed[0]).not.toContain('class="bc-dish"');
  expect(x.billing.charge).toHaveBeenCalledTimes(1);
}, 90000);

it.each(["yinpan", "zhirun", "chaibu"] as const)(
  "%s 生时命盘不可转宫或自选局，本地说明不扣问答积分",
  async method => {
    const { x, app, id } = await bookFixture(method, true);
    const { view, pages } = await app.read(id);
    const first = view!.years[0];
    const reference = { page: pages, year: first.year, date: first.start };
    const capture = vi.fn(async () =>
      JSON.stringify({ answer: "核实原盘。", citations: [0] })
    );
    x.ask.mockImplementation((req, ctx) =>
      answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
    );
    const send = (
      text: string,
      ref: { page?: number; year?: number; date?: string } = reference
    ) =>
      app.chat(id, {
        ...question(),
        scope: "report",
        question: text,
        reference: ref,
      });
    for (const text of [
      "转宫到正西可以吗？",
      "生時命盤能否轉\u200b宮？",
      "生辰盤能自選局嗎？",
      "把我的生時盤改成陽遁八局。",
      "這張原盤可以換成陰九局嗎？",
      "这张生时盘能顺转几宫？",
      "生時盤可以選陽八局嗎？",
      "帮我把命盘顺转七宫",
      "生时盘可以移星换斗吗？",
      "這張盤可以移星換斗嗎？",
      "原盤順轉兩宮可以嗎？",
      "把原盤順轉一個宮。",
      "生時原盤離九近空，請把原宮轉到乾六。",
      "請把生辰盤轉至正西。",
      "我人在现场，可以把原宫转到乾六吗？",
      "生时盘用深挖转到乾六，按远空转到震三看过去。",
      "把原宮順轉到坤二宮。",
      "这个盘的离九空亡，能否近空深挖？",
      "遠空飄移到震三可以嗎？",
    ]) {
      expect(await send(text)).toMatchObject({
        status: "refused",
        provider: "local",
        answer: expect.stringContaining("生时原盘固定"),
      });
    }
    expect(
      (await send("可以把出生盘转宫吗？", { year: first.year })).status
    ).toBe("refused");
    expect(
      (await send("自选局", { ...reference, date: "2027-01-02" })).answer
    ).toContain("参考范围");
    expect((await send("出生時盤轉入乾宮", { year: first.year })).status).toBe(
      "refused"
    );
    expect(capture).not.toHaveBeenCalled();
    // 即使普通问题收到了错误的改盘建议，也不进入待扣积分和历史记录。
    capture.mockResolvedValueOnce(
      JSON.stringify({ answer: "可把原宫转到乾六。", citations: [0] })
    );
    expect((await send("这个运段要怎样看？")).status).toBe("refused");
    capture.mockResolvedValueOnce(
      JSON.stringify({ answer: "原宫可以转至正西。", citations: [0] })
    );
    expect(
      (await send("生时盘如何看这一年？", { year: first.year })).status
    ).toBe("refused");
    capture.mockResolvedValueOnce(
      JSON.stringify({ answer: "这张盘可以移星换斗。", citations: [0] })
    );
    expect((await send("这段岁运怎么理解？")).status).toBe("refused");
    const reopened = await x.open().read(id);
    expect(reopened.pendingAnswer).toBeUndefined();
    expect(reopened.recent).toHaveLength(0);
    expect(Array.from(x.charges.values())).toEqual([500]);
    expect(
      (await send("这个运段的年支落在哪一宫？转行转学有什么影响？")).status
    ).toBe("answered");
    expect((await send("转到东北工作要留意什么？")).status).toBe("answered");
    expect((await send("我的生时原盘是阳遁八局吗？")).status).toBe("answered");
    expect((await send("另起现场问事盘可以移星换斗吗？")).status).toBe(
      "answered"
    );
    expect(capture).toHaveBeenCalledTimes(7);
    expect(Array.from(x.charges.values())).toEqual([500, 18, 18, 18, 18]);
  },
  30000
);

it("原印本问生时段按开书日裁切，失败不扣、重试及断线恢复只交付一次", async () => {
  // 12月31日换运，次日开书。旧运段与新段的原起点都不属于可问范围。
  const { x, app, id } = await bookFixture("yinpan", true, {
    year: 1974,
    month: 8,
    day: 15,
    hour: 9,
    minute: 16,
  });
  const { view, pages } = await app.read(id);
  expect(pages).toBe(view!.pages!.alerts + 1);
  const first = view!.years[0];
  const start = first.birthReading!.rows[0].start;
  expect(start).toBe("2027-01-01");
  expect(first.year).toBe(2026);
  expect(first.birthReading!.rows.map(r => r.active)).toEqual(["丙"]);
  const request = {
    ...question(),
    scope: "report" as const,
    question: "本段要调理吗？",
    reference: { page: pages, year: first.year, date: start },
  };
  const send = (date: string) =>
    app.chat(id, { ...request, reference: { ...request.reference, date } });
  const capture = vi.fn(async ({ payload }: { payload: string }) => {
    const facts = JSON.parse(payload).facts as string[];
    expect(facts).toHaveLength(2);
    expect(facts[0]).toContain("不能据此判断某年需要调理");
    expect(facts[1]).toContain(start);
    expect(facts[1]).not.toMatch(/2026-12-(07|31)/);
    return JSON.stringify({ answer: "核对原段。", citations: [1] });
  });
  x.ask.mockImplementation((req, ctx) =>
    answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
  );
  await expect(send("2026-12-31")).rejects.toThrow("早于命书");
  expect(x.ask).not.toHaveBeenCalled();
  expect((await send("2027-01-02")).status).toBe("refused");
  expect(capture).not.toHaveBeenCalled();
  capture.mockRejectedValueOnce(Error("test-offline"));
  expect((await send(start)).status).toBe("unavailable");
  expect((await app.read(id)).pendingAnswer).toBeUndefined();
  expect(Array.from(x.charges.values())).toEqual([500]);
  x.fail("charged");
  await expect(send(start)).rejects.toThrow("disconnected");
  const reopened = x.open();
  const pending = await reopened.read(id);
  expect(pending.pendingAnswer?.requestId).toBe(request.requestId);
  expect(pending.recent).toHaveLength(0);
  await expect(
    reopened.chat(id, {
      ...request,
      reference: { ...request.reference, date: "2027-01-02" },
    })
  ).rejects.toThrow(/权限/);
  const reply = await reopened.chat(id, request);
  expect(reply.sources.map(s => s.id)).toEqual(["birth-2026"]);
  expect(reply.sources[0].title).toContain("2027-01-01 至 2027-02-03");
  expect(await send(start)).toEqual(reply);
  await expect(send("2027-01-02")).rejects.toThrow(/权限/);
  expect(capture).toHaveBeenCalledTimes(2);
  expect(x.billing.charge).toHaveBeenCalledTimes(2);
  expect(Array.from(x.charges.values())).toEqual([500, 18]);
  expect((await app.read(id)).recent).toHaveLength(1);
}, 30000);

it.each([false, true])(
  "同一会话节月与对应页互通，隔离别月、整页和只引用月页的日答，旧版 %s",
  async legacy => {
    const { x, app } = mealFixture(legacy);
    const { id } = await app.purchase(firstOrder());
    const { view } = await app.read({ id });
    const [a, b, spring] = view!.months;
    const date = spring.start;
    expect(date).toBe("2027-02-04");
    const springPage = view!.pages!.months[spring.id];
    const page = view!.pages!.months[a.id];
    expect(page).toBe(legacy ? 12 : 13);
    const base = { ...question(), scope: "report" as const };
    const history: string[][] = [];
    const capture = async ({ payload }: { payload: string }) => {
      const { history: prior, reference } = JSON.parse(payload);
      history.push(prior.map((m: { question: string }) => m.question));
      return JSON.stringify({
        answer: "请按本次节月核对交接。",
        citations: [reference.date ? 1 : 0],
      });
    };
    x.ask.mockImplementation((req, ctx) =>
      answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
    );
    const refs = [
      { year: a.year, month: a.id, page },
      { month: b.id },
      { date: a.start },
      { page: page - 1 },
      { page },
      { month: a.id },
      { page: page + 1 },
      { page: page - 1 },
      { year: spring.year, month: spring.id, date, page: springPage },
      { date: b.days.at(-1)!.date },
      { date },
      { date: spring.days[1].date },
      { date, page: springPage },
      { month: spring.id },
    ];
    const questions = refs.map((_, i) => "怎样理解第" + i + "项？");
    for (const [i, reference] of Array.from(refs.entries())) {
      const request = {
        ...base,
        requestId: randomUUID(),
        question: questions[i],
        reference,
      };
      const result = await app.chat({ id, request });
      expect(result.status).toBe("answered");
      if (i === 2) expect(result.sources[0].id).toBe("m-" + a.id);
      if (i === 5 || i === 10)
        expect(await app.chat({ id, request })).toEqual(result);
    }
    expect(history).toEqual([
      [],
      [],
      [],
      [],
      [questions[0]],
      [questions[0], questions[4]],
      [questions[1]],
      [questions[3]],
      [],
      [],
      [questions[8]],
      [],
      [questions[8], questions[10]],
      [],
    ]);
    const recent = (await app.read({ id })).recent;
    expect(recent.map(m => m.question)).toEqual(questions);
    expect(recent[8].reply.sources).toHaveLength(1);
    expect(recent[8].reply.sources[0].id).toBe("m-" + spring.id);
    expect(recent[8].reply.sources[0].title).toContain(date);
    expect(recent[13].reply.sources[0].title).not.toContain(date);
    expect(Array.from(x.charges.values())).toEqual([
      500,
      ...refs.map(() => 18),
    ]);
  },
  30000
);

it.each([false, true])(
  "命书切回原局页或全部范围时不带入其他页及岁月日的答复，旧版 %s",
  async legacy => {
    const { x, app } = mealFixture(legacy);
    const { id } = await app.purchase(firstOrder());
    const { view } = await app.read({ id });
    const { natal, strength, months } = view!.pages!;
    const m = view!.months[0];
    const base = { ...question(), scope: "report" as const };
    const history: string[][] = [];
    const capture = async ({ payload }: { payload: string }) => {
      const { history: prior } = JSON.parse(payload);
      history.push(prior.map((m: { question: string }) => m.question));
      return JSON.stringify({ answer: "请核对本次安排。", citations: [0] });
    };
    x.ask.mockImplementation((req, ctx) =>
      answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
    );
    const refs = [
      { month: m.id },
      { page: natal },
      { page: months[m.id] },
      { date: m.start },
      { page: strength },
      { year: m.year },
      { page: natal },
      {},
      { page: strength },
      {},
    ];
    const questions = refs.map((_, i) => "如何理解第" + i + "项？");
    for (const [i, reference] of Array.from(refs.entries())) {
      const request = {
        ...base,
        requestId: randomUUID(),
        question: questions[i],
        reference,
      };
      const reply = await app.chat({ id, request });
      expect(reply.status).toBe("answered");
      if (i === 6) expect(await x.open().chat(id, request)).toEqual(reply);
    }
    expect(history).toEqual([
      [],
      [],
      [questions[0]],
      [],
      [],
      [],
      [questions[1]],
      [],
      [questions[4]],
      [questions[7]],
    ]);
    const recent = (await x.open().read(id)).recent;
    expect(recent.map(m => m.question)).toEqual(questions);
    expect(recent[0].reply.sources).toEqual(recent[2].reply.sources);
    expect(recent[3].reply.sources[0].title).toContain(
      "第" + months[m.id] + "页"
    );
    expect(recent[5].reply.sources[0].title).toContain(
      "第" + view!.pages!.actions + "页"
    );
    expect(recent[7].reply.sources[0].title).not.toMatch(/^第\d+页/);
    expect(Array.from(x.charges.values())).toEqual([
      500,
      ...refs.map(() => 18),
    ]);
  },
  30000
);

it("同一会话流年追问按年度、页码与整页范围分别续接", async () => {
  const { x, app, id } = await bookFixture("yinpan", true);
  const { view } = await app.read(id);
  const { actions, annual } = view!.pages!;
  const first = view!.years[0].year,
    year = view!.years.at(-1)!.year;
  const base = { ...question(), scope: "report" as const };
  const history: string[][] = [];
  const capture = async ({ payload }: { payload: string }) => {
    history.push(
      JSON.parse(payload).history.map((m: { question: string }) => m.question)
    );
    return JSON.stringify({ answer: "请核对这一项安排。", citations: [0] });
  };
  x.ask.mockImplementation((req, ctx) =>
    answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
  );
  const refs = [
    { page: actions },
    { year: first },
    { year },
    { page: annual, year },
    { page: actions, year },
    { year },
    { page: actions },
    { page: annual, year },
  ];
  const questions = refs.map((_, i) => "这项安排怎么读？" + i);
  for (let i = 0; i < refs.length; i++) {
    const reference = refs[i];
    const req = {
      ...base,
      requestId: randomUUID(),
      reference,
      question: questions[i],
    };
    const reply = await x.open().chat(id, req);
    expect(reply.status).toBe("answered");
    expect(reply.sources[0].id).toBe("year-" + (reference.year ?? first));
    if (i === 5) expect(await x.open().chat(id, req)).toEqual(reply);
  }
  expect(history).toEqual([
    [],
    [],
    [],
    [],
    [],
    [questions[2]],
    [questions[0]],
    [questions[3]],
  ]);
  expect((await x.open().read(id)).recent.map(m => m.question)).toEqual(
    questions
  );
  expect(Array.from(x.charges.values())).toEqual([500, ...refs.map(() => 18)]);
}, 30000);

it("同一会话重读生时页只续接所选运段，交运前后来源可分辨", async () => {
  const { x, app, id } = await bookFixture("yinpan", true, {
    year: 2021,
    month: 8,
    day: 19,
    hour: 22,
    minute: 56,
  });
  const { view, pages } = await app.read(id);
  const rows = view!.years.find(y => y.year === 2027)!.birthReading!.rows;
  const [before, after] = rows.map(r => r.start);
  expect([before, after]).toEqual(["2027-02-04", "2027-11-24"]);
  const base = { ...question(), scope: "report" as const };
  const sent: { facts: string[]; history: { answer: string }[] }[] = [];
  const capture = vi.fn(async ({ payload }: { payload: string }) => {
    sent.push(JSON.parse(payload));
    return JSON.stringify({
      answer: "核对这次安排第" + sent.length + "项。",
      citations: [0],
    });
  });
  x.ask.mockImplementation((req, ctx) =>
    answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
  );
  const book = { page: pages, year: 2027 };
  const refs = [
    book,
    { ...book, date: before },
    { ...book, date: after },
    { ...book, date: after },
    { ...book, date: before },
    { month: "2027-11" },
    book,
  ];
  for (let i = 0; i < refs.length; i++) {
    const reference = refs[i];
    const request = {
      ...base,
      question: "这段安排怎么读？" + i,
      reference,
      requestId: randomUUID(),
    };
    const reply = await app.chat(id, request);
    expect(reply.status).toBe("answered");
    if (i === 2) expect(await x.open().chat(id, request)).toEqual(reply);
  }
  expect(sent).toHaveLength(7);
  expect(sent[1].facts.join(" ")).not.toContain(after);
  expect(sent[2].facts.join(" ")).not.toContain(before);
  const recent = (await x.open().read(id)).recent;
  expect(recent).toHaveLength(7);
  const answers = recent.map(m => m.reply.answer);
  expect(sent.map(row => row.history.map(m => m.answer))).toEqual([
    [],
    [],
    [],
    [answers[2]],
    [answers[1]],
    [],
    [answers[0]],
  ]);
  const titles = recent.map(m => m.reply.sources[0].title);
  expect(titles[0]).toBe("第39页 · 2027 丁未年 · 生时奇门");
  expect(titles[1]).toBe(titles[0] + " · 2027-02-04 至 2027-11-23");
  expect(titles[2]).toBe(titles[0] + " · 2027-11-24 至 2028-02-03");
  expect(titles[3]).toBe(titles[2]);
  expect(titles[4]).toBe(titles[1]);
  expect(Array.from(x.charges.values())).toEqual([500, ...Array(7).fill(18)]);
}, 30000);

it("旧订单重读仍有盘但未印生时页，不能用新页码提问", async () => {
  const { x, app, id } = await bookFixture("yinpan");
  const { view, pages } = await app.read(id);
  expect(pages).toBe(view!.pages!.alerts);
  const y = view!.years[0];
  const date = y.birthReading!.rows[0].start;
  const capture = vi.fn(async () => {
    throw Error("禁止调用");
  });
  x.ask.mockImplementation((req, ctx) =>
    answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
  );
  const response = await app.chat(id, {
    ...question(),
    scope: "report",
    question: "本段如何调理？",
    reference: { year: y.year, date, page: pages + 1 },
  });
  expect(response.status).toBe("refused");
  expect(capture).not.toHaveBeenCalled();
  expect(Array.from(x.charges.values())).toEqual([500]);
}, 30000);

it("新书阅读、日分、节气和问答都从同一北京出书日开始，越界不调用模型也不收费", async () => {
  const { x, app, id } = await bookFixture();
  const state = await app.read(id);
  const view = state.view!;
  expect(view.months[0].start).toBe("2027-01-01");
  expect(view.months[0].days[0].date).toBe(view.months[0].start);
  expect(view.years[0].start).toBe(view.months[0].start);
  expect(view.wellness[0].start).toBe(view.months[0].start);
  expect(view.wellness[0].name).toBe("冬至");
  expect(view.reminders.every(r => r.start >= view.months[0].start)).toBe(true);
  const ask = (date: string) =>
    app.chat(id, {
      ...question(),
      scope: "report",
      question: "当天适合先做什么？",
      reference: { date },
    });
  await expect(ask("2026-12-31")).rejects.toThrow("早于命书");
  expect(x.ask).not.toHaveBeenCalled();
  expect(x.billing.charge).toHaveBeenCalledTimes(1);
  x.ask.mockResolvedValueOnce(answer);
  await ask("2027-01-01");
  expect(x.ask.mock.calls[0][1].report?.months[0].days[0].date).toBe(
    "2027-01-01"
  );
  expect(x.billing.charge).toHaveBeenCalledTimes(2);
});

it("命书订单选择排法后从私库重读，切换排法不重复扣款", async () => {
  const { x, app, id } = await bookFixture("zhirun");
  const { view } = await app.read(id);
  expect(view!.years[0].birthReading!.natal).toContain("置闰法");
  expect(view!.years[0].birthReading!.rules).toContain("夏令时");
  const req = {
    ...order(),
    product: "book" as const,
    edition: "ordinary" as const,
    confirmedPoints: 500,
    profile: {
      gender: "female" as const,
      bornInMainlandChina: true,
      birth: { year: 1991, month: 8, day: 19, hour: 10, minute: 0 },
    },
  };
  expect((await app.purchase({ ...req, qimenMethod: "zhirun" })).id).toBe(id);
  await expect(app.purchase({ ...req, qimenMethod: "chaibu" })).rejects.toThrow(
    "未扣积分"
  );
  expect(Array.from(x.charges.values())).toEqual([500]);
});

it("童限订单签发、重读、同单重试与开通前失败退款", async () => {
  for (const fail of [false, true]) {
    const { x, app, printed } = mealFixture();
    const o = firstOrder();
    o.profile.birth.year = 2021;
    if (fail) {
      x.fail("before");
      await expect(app.purchase(o)).rejects.toThrow();
      expect(x.refunds.size).toBe(1);
      await expect(app.purchase(o)).rejects.toThrow(/关闭/);
    } else {
      const item = await app.purchase(o);
      expect(await app.purchase(o)).toEqual(item);
      const state = await app.read({ id: item.id });
      expect(state.view!.years[0].birthReading!.rows[0].active).toBe("丙申");
      expect(printed[0]).toContain("月柱代运");
    }
    expect(x.billing.charge).toHaveBeenCalledTimes(1);
  }
});
it("旧单童限总分缺据时仍能清除，其他操作不绕过校验", async () => {
  const { createWeeklyPlan } = await import("./weekly");
  const { libraries, pdfKey } = await import("./issue");
  const { sha } = await import("./access");
  const x = fixture();
  const app = x.open();
  const id = randomUUID();
  const file = Buffer.from("%PDF-test /Dest /working-map /Dest /pattern");
  const start = "2026-12-26",
    endExclusive = "2027-12-26";
  const input = {
    subjectId: id,
    startMonth: "2026-12",
    pillars: ["甲辰", "乙亥", "甲辰", "甲戌"],
    luck: [{ step: 1, start: "2034-10-16", pillar: "甲戌" }],
  };
  const item = {
    id,
    start,
    endExclusive,
    input,
    pdf: sha(file),
    edition: "ordinary",
    product: "book",
    language: "zh-Hans",
    amount: 0,
    plan: createWeeklyPlan({
      subjectId: id,
      start,
      endExclusive,
      lib: libraries(),
      answers: { subjectId: id, values: { away: "yes" } },
    }),
    messages: [
      {
        requestId: randomUUID(),
        scope: "report",
        question: "test-history",
        reply: { answer: "test-answer", sources: [] },
      },
    ],
  };
  const key = root(member.id) + "account.json",
    vault = x.dep.vault;
  await vault.put(pdfKey(member.id, item.pdf), file, "0");
  await vault.put(
    key,
    Buffer.from(
      JSON.stringify({ account: member.id, items: [item], closed: [] })
    ),
    "0"
  );
  const read = async () =>
    JSON.parse((await vault.read(key))!.bytes.toString()).items[0];
  const clear = { type: "clear", revision: 0, week: 1 } as const;
  await expect(
    x.open({ ...member, id: member.id + 1 }).week(id, clear)
  ).rejects.toThrow();
  await expect(app.week(id, { ...clear, revision: 1 })).rejects.toThrow();
  await expect(
    app.week(id, { ...clear, type: "preferences", values: { away: "no" } })
  ).rejects.toThrow();
  await expect(app.chat(id, question())).rejects.toThrow();
  expect((await read()).messages).toEqual(item.messages);
  async function putRecord(row: unknown) {
    await vault.put(
      key,
      Buffer.from(
        JSON.stringify({ account: member.id, items: [row], closed: [] })
      ),
      (await vault.read(key))!.generation
    );
  }
  for (const bad of [
    { ...item, pendingAnswer: { amount: 18 } },
    { ...item, pdf: sha(Buffer.from("test-absent")) },
    { ...item, edition: "personal" },
    { ...item, input: { ...input, luck: [{ ...input.luck[0], step: 2 }] } },
  ]) {
    await putRecord(bad);
    await expect(app.week(id, clear)).rejects.toThrow();
    expect((await read()).messages).toEqual(item.messages);
    expect((await read()).plan.revision).toBe(0);
  }
  await putRecord(item);
  await expect(x.open({ ...member, id: 13 }).download(id)).rejects.toThrow(
    /权限/
  );
  const before = await app.read(id);
  expect(before.view).toBeNull();
  expect(before.plan).toBeNull();
  expect(before.recent).toHaveLength(1);
  expect(await app.week(id, clear)).toBeNull();
  const after = await x.open().read(id);
  expect(after).toMatchObject({
    id,
    view: null,
    plan: null,
    pages: 0,
    revision: 1,
    recent: [],
  });
  expect((await app.download(id)).file).toBe(file.toString("base64"));
  const saved = await read();
  expect(saved.plan.revision).toBe(1);
  expect(saved.plan.answers.away).not.toBe("yes");
  expect(saved.messages).toBeUndefined();
  expect(saved.input).toEqual(input);
  expect(saved.pdf).toBe(item.pdf);
  await expect(app.week(id, clear)).rejects.toThrow();
  x.advance(370 * 86400000);
  expect(await app.week(id, { ...clear, revision: 1 })).toBeNull();
  expect((await read()).plan.revision).toBe(2);
  expect(x.ask).not.toHaveBeenCalled();
  expect(x.billing.charge).not.toHaveBeenCalled();
});

it("开书后年、月、日追问不借已裁运字，原局同字仍在", async () => {
  const { x, app, id } = await bookFixture("yinpan", true, {
    year: 1974,
    month: 8,
    day: 15,
    hour: 9,
    minute: 16,
  });
  const { view } = await app.read(id);
  const pages = view!.pages!,
    month = view!.months[0],
    year = 2026;
  expect(month.action).not.toContain("换段时");
  expect(month.phases.map(p => p.active)).toEqual(["丙"]);
  const seen: string[] = [];
  const capture = async ({ payload }: { payload: string }) => {
    seen.push(JSON.parse(payload).facts.join(" "));
    return JSON.stringify({ answer: "核实当令依据。", citations: [0] });
  };
  x.ask.mockImplementation((req, ctx) =>
    answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
  );
  for (const reference of [
    { year, page: pages.annual },
    { year, page: pages.actions },
    { year, month: month.id, page: pages.months[month.id] },
    { year, date: month.start, month: month.id, page: pages.months[month.id] },
  ]) {
    const res = await app.chat(id, {
      ...question(),
      scope: "report",
      question: "为什么要这样安排？",
      reference,
    });
    expect(res.status).toBe("answered");
  }
  expect(seen).toHaveLength(4);
  for (const facts of seen) {
    expect(facts).not.toMatch(/当令卯|运卯|换段时/);
    expect(facts).toContain("流年午");
  }
  expect(seen[2]).toContain("当令丙");
}, 30000);

it("同日换段保留日历提示，同字分清原局、早入和当令", () => {
  const p = {
    start: "2026-12-07",
    endExclusive: "2026-12-31",
    luck: "丁卯",
    active: "卯",
    early: false,
  };
  const q = {
    start: p.endExclusive,
    endExclusive: "2027-01-05",
    luck: "丙寅",
    active: "丙",
    early: false,
  };
  const kept = ["流年卯沖日酉", "大運卯", "年卯與運丙", "當令丙"];
  expect(
    visibleBasis(["運卯合日戌", "當令卯", "月酉沖運卯", ...kept], [p, q], [q])
  ).toEqual(kept);
  expect(
    visibleBasis(
      ["提前見丙", "當令丙", "運丙沖月壬"],
      [{ ...p, early: true, active: "丙", luck: "丙寅" }, q],
      [q]
    )
  ).toEqual(["當令丙", "運丙沖月壬"]);
  const month = {
    phases: [p, q],
    action: "仍须核对。12 月 31 日換段時，重排還沒做完的事。",
  };
  expect(
    visibleBasis(
      ["运卯合日戌", "当令卯", "流年卯冲日酉", "当令丙"],
      [p, q],
      [q]
    )
  ).toEqual(["流年卯冲日酉", "当令丙"]);
  const issued = { ...month, phases: [q] };
  expect(
    relevantAction(
      { ...issued, action: "仍须核对。12 月 31 日换段时，重排还没做完的事。" },
      "2027-01-01"
    )
  ).toBe("仍须核对。");
  expect(relevantAction(issued, q.start)).toBe(month.action);
  expect(relevantAction(issued, "2027-01-01")).toBe("仍须核对。");
  expect(relevantAction(month, p.start)).toBe(month.action);
  expect(relevantAction(month, q.start)).toBe(month.action);
  expect(relevantAction(month, "2027-01-01")).toBe("仍须核对。");
});

it.each([
  {
    birth: { year: 2018, month: 9, day: 12 },
    dates: ["2020-02-28", "2020-02-29", "2020-03-01"],
    active: ["辛酉", "庚"],
    year: "庚子",
    handoff: "2 月 29 日换段时",
  },
  {
    birth: { year: 2021, month: 8, day: 19 },
    dates: ["2028-01-27", "2028-01-28", "2028-01-29"],
    active: ["丙申", "丁"],
    year: "丁未",
    handoff: "1 月 28 日换段时",
  },
])(
  "首运前后签发与重读，三法同日同分同日程 $year",
  async ({ birth, dates, active, year, handoff }) => {
    const baseline = new Map<string, unknown>();
    for (let index = 0; index < dates.length; index++) {
      const start = dates[index];
      for (const qimenMethod of ["yinpan", "zhirun", "chaibu"] as const) {
        const { app, x, printed } = mealFixture();
        x.advance(Date.parse(start) - Date.parse("2027-01-01"));
        const order = firstOrder();
        Object.assign(order.profile.birth, birth);
        const item = await app.purchase({ ...order, qimenMethod });
        x.advance(86400000);
        const view = (await app.read({ id: item.id })).view!;
        const m = view.months[0];
        expect(m.start).toBe(start);
        expect(m.yearPillar).toBe(year);
        expect(m.phases.map(p => p.active)).toEqual(
          active.slice(index ? 1 : 0)
        );
        expect(view.years[0].birthReading!.rows[0].active).toBe(
          m.phases[0].active
        );
        expect(m.action.includes(handoff)).toBe(index < 2);
        const html = printed[0];
        expect(html.includes(handoff)).toBe(index < 2);
        const cells = Array.from(
          html.matchAll(
            /data-date="([0-9-]+)"[^>]*><small>[^<]+<\/small><strong>([1-5]\.\d)<\/strong>/g
          )
        );
        expect(cells[0]?.[1]).toBe(start);
        expect(cells.slice(0, m.days.length).map(c => [c[1], c[2]])).toEqual(
          m.days.map(d => [d.date, d.score.toFixed(1)])
        );
        for (const date of dates.slice(index)) {
          const day = m.days.find(d => d.date === date)!;
          expect(day.plan?.doLabel).toBeTruthy();
          expect(day.plan?.watchLabel).toBeTruthy();
          if (!baseline.has(date)) baseline.set(date, day);
          expect(day).toEqual(baseline.get(date));
        }
      }
    }
  },
  60000
);

it.each([
  {
    birth: { year: 1991, month: 8, day: 19, hour: 10, minute: 0 },
    gender: "female",
    change: "1998-05-01",
    before: ["备齐文件", "对照凭据", "核对工时"],
    after: ["先稳交付", "对照凭据", "预留替手"],
  },
  {
    birth: { year: 1991, month: 7, day: 8, hour: 11, minute: 0 },
    gender: "male",
    change: "2016-09-03",
    before: ["备齐文件", "落实收款", "善用支援"],
    after: ["备齐文件", "对照凭据", "善用支援"],
  },
  {
    birth: { year: 2018, month: 9, day: 12, hour: 10, minute: 0 },
    gender: "female",
    change: "2040-02-29",
    before: ["先稳交付", "落实收款", "预留替手"],
    after: ["按期交接", "落实收款", "预留替手"],
  },
] as const)(
  "首年分项从换段日按可见运段判断，旧书保留原词 $change",
  async ({ birth, gender, change, before, after }) => {
    for (const offset of [-1, 0, 1, 10]) {
      const { app, x, printed, stored } = mealFixture();
      x.advance(
        Date.parse(change) - Date.parse("2027-01-01") + offset * 86400000
      );
      const order = firstOrder();
      order.profile.gender = gender;
      order.profile.birth = { ...birth };
      const { id } = await app.purchase(order);
      x.advance(86400000);
      const view = (await app.read({ id })).view!;
      const y = view.years[0];
      expect(y.phases).toHaveLength(offset < 0 ? 2 : 1);
      const expected = offset < 0 ? before : after;
      if (change === "1998-05-01") {
        expect(view.youth).toBe("parent");
        const labels =
          offset < 0
            ? ["稳住进度", "整理归位", "留意节奏"]
            : ["拆小目标", "整理归位", "主动求助"];
        expect([y.work.label, y.money.label, y.capacity.label]).toEqual(labels);
        expect(printed[0]).toContain(labels[0]);
        const { reportFor, libraries } = await import("./issue");
        const { interactiveView } = await import("./interactive");
        const legacy = JSON.parse(await stored()).items[0];
        delete legacy.input.youth;
        delete legacy.plan.kitchen.youth;
        const old = interactiveView(reportFor(member, legacy), {
          issueDay: legacy.start,
        });
        const a = old.years[0];
        expect(old.youth).toBeUndefined();
        expect([a.work.label, a.money.label, a.capacity.label]).toEqual(
          expected
        );
        expect(a.phases).toEqual(y.phases);
        expect(a.birthReading?.grid).toEqual(y.birthReading?.grid);
        expect(
          old.months.flatMap(m => m.days.map(d => [d.date, d.score]))
        ).toEqual(view.months.flatMap(m => m.days.map(d => [d.date, d.score])));
        const copy = renderBook(
          { role: "user", subjectId: id },
          legacy.input,
          libraries(),
          { orderId: id, issueDay: legacy.start }
        );
        expect(copy.html).toContain(expected[0] + "，" + expected[1] + "。");
      } else {
        expect([y.work.label, y.money.label, y.capacity.label]).toEqual(
          expected
        );
        expect(printed[0]).toContain(expected[0] + "，" + expected[1] + "。");
      }
      const rows = view.analysis.gates.filter(g => g.year === y.year);
      expect(rows).toHaveLength(
        1 + Number(y.phases.some(p => p.active === p.luck[1]))
      );
    }
  },
  20000
);

it.each([
  [
    { year: 1974, month: 3, day: 5, hour: 1, minute: 17 },
    "2009-08-03",
    /分段对账|换段前后可动用|同一笔收支跨过交接日/,
  ],
  [
    { year: 1986, month: 3, day: 9, hour: 3, minute: 17 },
    "2025-04-13",
    /分段交接|前后两段的交付|工作分两段交接/,
  ],
] as const)(
  "跨运首月按开书后可见的运段写情境，保留当日交接提醒 %s",
  async (birth, change, stale) => {
    let original;
    const after = new Date(Date.parse(change) + 86400000)
      .toISOString()
      .slice(0, 10);
    for (const offset of [-1, 0, 1]) {
      const { app, x, printed } = mealFixture();
      x.advance(
        Date.parse(change) - Date.parse("2027-01-01") + offset * 86400000
      );
      const request = firstOrder();
      request.profile.gender = "male";
      request.profile.birth = { ...birth };
      const { id } = await app.purchase(request);
      x.advance(86400000);
      const { view } = await app.read({ id });
      const m = view!.months[0];
      expect(m.phases.length).toBe(offset < 0 ? 2 : 1);
      const day = m.days.find(d => d.date === after);
      expect(day?.plan?.doLabel).toBeTruthy();
      if (offset === -1) original = day;
      expect(day).toEqual(original);
      expect(m.action.includes("换段时")).toBe(offset <= 0);
      if (offset <= 0) {
        expect(m.tag).toMatch(stale);
        expect(printed[0]).toMatch(stale);
        continue;
      }
      expect(printed[0]).not.toMatch(stale);
      expect(
        JSON.stringify([m, view!.reminders.filter(r => r.month === m.id)])
      ).not.toMatch(stale);
      const seen: string[] = [];
      const capture = vi.fn(async ({ payload }: { payload: string }) => {
        seen.push(JSON.parse(payload).facts.join(" "));
        return JSON.stringify({ answer: "核对本月安排。", citations: [0] });
      });
      x.ask.mockImplementation((req, ctx) =>
        answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
      );
      const result = await app.chat({
        id,
        request: {
          ...question(),
          scope: "report",
          question: "这个月如何安排？",
          reference: {
            year: m.year,
            month: m.id,
            page: view!.pages!.months[m.id],
          },
        },
      });
      expect(result.status).toBe("answered");
      expect(capture).toHaveBeenCalledOnce();
      expect(seen[0]).toContain(m.tendency);
      expect(seen[0]).not.toMatch(stale);
    }
  },
  45000
);

it("逐日问答只看八字，同会话的月盘、别日与生时段不带入日答", async () => {
  const { x, app, id } = await bookFixture("yinpan", true);
  const { view, pages } = await app.read(id);
  const first = view!.months[0],
    date = first.start,
    next = first.days[1].date;
  const base = { ...question(), scope: "report" as const };
  const ask = (
    q: string,
    ref: { date?: string; month?: string; page?: number; year?: number },
    requestId = randomUUID()
  ) => app.chat(id, { ...base, question: q, reference: ref, requestId });
  const seen: Array<{
    history: { question: string; answer: string }[];
    facts: string[];
  }> = [];
  let body = "本月奇门单看岗位，先核实交接。";
  const capture = vi.fn(async ({ payload }: { payload: string }) => {
    seen.push(JSON.parse(payload));
    return JSON.stringify({ answer: body, citations: [0] });
  });
  x.ask.mockImplementation((req, ctx) =>
    answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
  );
  expect((await ask("这个月的岗位怎样？", { month: first.id })).status).toBe(
    "answered"
  );
  body = "生时奇门在原盘上按运段核对。";
  expect(
    (await ask("这个运段的原宫呢？", { year: first.year, page: pages, date }))
      .status
  ).toBe("answered");
  body = "先确认交接，再核对日期。";
  const key = randomUUID();
  const day = await ask("这一天先做什么？", { date }, key);
  expect(day.status).toBe("answered");
  expect(day.sources[0].id).toBe("day-" + date);
  expect(seen[2].history).toEqual([]);
  expect(seen[2].facts.join(" ")).not.toContain("奇门");
  expect(await ask("这一天先做什么？", { date }, key)).toEqual(day);
  expect(seen).toHaveLength(3);
  await ask("还有什么要留意？", {
    date,
    month: first.id,
    page: view!.pages!.months[first.id],
  });
  expect(seen[3].history).toEqual([
    { question: "这一天先做什么？", answer: body },
  ]);
  await ask("第二天呢？", { date: next });
  expect(seen[4].history).toEqual([]);
  expect(Array.from(x.charges.values())).toEqual([500, 18, 18, 18, 18, 18]);
}, 30000);

it("逐日拒绝用奇门断日，越界答复不入账也不进入后续记录", async () => {
  const { x, app, id } = await bookFixture("yinpan", true);
  const date = "2027-01-01";
  const send = (
    q: string,
    reference: { date?: string; month?: string } = { date }
  ) =>
    app.chat(id, {
      ...question(),
      scope: "report",
      question: q,
      reference,
    });
  const capture = vi.fn(async () =>
    JSON.stringify({ answer: "今日按奇門開門落乾宮，利交接。", citations: [0] })
  );
  x.ask.mockImplementation((req, ctx) =>
    answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
  );
  for (const q of [
    "用奇門看這天吉凶",
    "這一天照陰盤奇門怎麼判？",
    "流日可以用奇门分析吗？",
    "用奇\u200b門看明天",
  ]) {
    expect(await send(q)).toMatchObject({
      status: "refused",
      provider: "local",
      answer: expect.stringContaining("流月"),
    });
  }
  expect((await send("用奇門看明天的吉凶", { month: "2026-12" })).status).toBe(
    "refused"
  );
  expect(
    (await send("用奇門幫我看看明天可否交接", { month: "2026-12" })).status
  ).toBe("refused");
  expect(
    (await send("明天我要去辦事，幫我用奇門看看順不順？", { month: "2026-12" }))
      .status
  ).toBe("refused");
  for (const text of [
    "用奇門起一局看看明天能否交接？",
    "明天遞件，按奇門看能不能辦成？",
    "用陰盤起局，看一下明日的安排。",
  ]) {
    expect(await send(text, { month: "2026-12" })).toMatchObject({
      status: "refused",
      provider: "local",
      answer: expect.stringContaining("流月"),
    });
  }
  expect((await send("按奇門逐日判斷", {})).status).toBe("refused");
  expect(capture).not.toHaveBeenCalled();
  expect((await send("当天先做什么？")).status).toBe("refused");
  capture.mockResolvedValueOnce(
    JSON.stringify({ answer: "生门临震三宫，这天可以签约。", citations: [0] })
  );
  expect((await send("这天签约前要查什么？")).status).toBe("refused");
  expect(capture).toHaveBeenCalledTimes(2);
  expect((await app.read(id)).recent).toHaveLength(0);
  expect(Array.from(x.charges.values())).toEqual([500]);
  capture.mockResolvedValueOnce(
    JSON.stringify({ answer: "开门营业前先检查清单。", citations: [0] })
  );
  expect((await send("不用奇门，按八字看开门在上午要留意什么？")).status).toBe(
    "answered"
  );
  capture.mockResolvedValueOnce(
    JSON.stringify({ answer: "按本月的安排预留准备时间。", citations: [0] })
  );
  expect(
    (await send("明天递件，按奇门看一下本月的工作。", { month: "2026-12" }))
      .status
  ).toBe("answered");
  expect(Array.from(x.charges.values())).toEqual([500, 18, 18]);
}, 30000);

it("签发跨年且已过冬至，月问仍能核对大雪与小寒，日问只见收录范围", async () => {
  const { x, app, id } = await bookFixture("yinpan", true);
  const seen: string[][] = [];
  const capture = async ({ payload }: { payload: string }) => {
    const { facts } = JSON.parse(payload);
    seen.push(facts);
    return JSON.stringify({
      answer: facts[0].split("。")[0] + "。",
      citations: [0],
    });
  };
  x.ask.mockImplementation((req, ctx) =>
    answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
  );
  const range = "本册收录 2027-01-01 至 2027-01-04";
  for (const reference of [{ month: "2026-12" }, { page: 13 }, { page: 12 }]) {
    const reply = await app.chat(id, {
      ...question(),
      scope: "report",
      reference,
      question: "这个月的奇门节月几点交节？",
    });
    expect(reply.status).toBe("answered");
    expect(reply.answer).toContain("大雪 2026-12-07 北京时间 10:52:24");
    expect(reply.answer).toContain("小寒 2027-01-05 北京时间 22:09:54");
    expect(reply.sources[0].id).toBe("m-2026-12");
    expect(seen.at(-1)![0]).toContain(range);
    expect(seen.at(-1)![0]).toMatch(/2027-01-04，.{2}运看./);
  }
  await app.chat(id, {
    ...question(),
    scope: "report",
    reference: { date: "2027-01-01" },
    question: "当日先做什么？",
  });
  expect(seen[3][1]).toContain(range);
  expect(seen[3].join(" ")).not.toMatch(/大雪|小寒|2026-12-07/);
  expect(Array.from(x.charges.values())).toEqual([500, 18, 18, 18, 18]);
});

it("命书适不适合开业与身体不适分开，既有提醒和实际症状仍优先", async () => {
  const { x, app, id } = await bookFixture("yinpan", true);
  const capture = vi.fn(async () =>
    JSON.stringify({
      answer: "资料还不齐时不适合开业，先核对分工。",
      citations: [0],
    })
  );
  x.ask.mockImplementation((req, ctx) =>
    answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
  );
  const req = {
    ...question(),
    scope: "report" as const,
    reference: { month: "2026-12" },
    question: "奇門看本月適不適合開業？",
  };
  const reply = await app.chat(id, req);
  expect(reply.status).toBe("answered");
  expect(await app.chat(id, req)).toEqual(reply);
  const send = (question: string) =>
    app.chat(id, { ...req, requestId: randomUUID(), question });
  expect((await send("如果不适宜开业，先做什么？")).status).toBe("answered");
  expect((await send("奇门看明天适不适合开业？")).status).toBe("refused");
  expect((await send("身体不适，合同先放着吗？")).alert).toBe("medical");
  expect((await send("身體不適合併其他情況")).alert).toBe("medical");
  expect((await send("不适合开业，我身体不适")).alert).toBe("medical");
  expect((await send("胸痛时适不适合开业？")).alert).toBe("emergency");
  expect(capture).toHaveBeenCalledTimes(2);
  expect(Array.from(x.charges.values())).toEqual([500, 18, 18]);
  expect((await app.read(id)).recent).toHaveLength(2);
});

it("月问分开八字逐日与奇门流月，日历和越界续问仍受限", async () => {
  const { x, app, id } = await bookFixture("yinpan", true);
  const base = { ...question(), scope: "report" as const };
  const send = (text: string, daily = false) =>
    app.chat(id, {
      ...base,
      requestId: randomUUID(),
      question: text,
      reference: daily ? { date: "2027-01-01" } : { month: "2026-12" },
    });
  const capture = vi.fn(async () =>
    JSON.stringify({ answer: "奇门只到流月，流日只看八字。", citations: [0] })
  );
  x.ask.mockImplementation((req, ctx) =>
    answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
  );
  for (const q of [
    "本月按奇門看。請逐日分析。",
    "請用奇門，逐日不要按八字看。",
    "按奇門看本月，流日不用八字。",
    "先按八字看流日，奇門看本月哪天適合交接？",
    "用奇門看本月，另按八字看流日。再用奇門逐日分析。",
    "用八字和奇門一起看每一天。",
    "按八字看本月，哪天適合遞件，請用奇門看看。",
  ])
    expect((await send(q)).status, q).toBe("refused");
  const mixed = "用奇門看本月，另按八字核對流日分數。";
  expect((await send(mixed, true)).status).toBe("refused");
  expect(capture).not.toHaveBeenCalled();
  capture.mockResolvedValueOnce(
    JSON.stringify({ answer: "八字看月，奇门逐日分析。", citations: [0] })
  );
  expect((await send("本月留意什么？")).status).toBe("refused");
  expect((await app.read(id)).recent).toHaveLength(0);
  expect(Array.from(x.charges.values())).toEqual([500]);
  for (const q of [
    mixed,
    "請按八字看逐日安排，再用奇門看本月。",
    "奇門只到流月，逐日用八字，對嗎？",
    "按八字看哪天適合遞件，再用奇門看本月。",
  ])
    expect((await send(q)).status, q).toBe("answered");
  expect(capture).toHaveBeenCalledTimes(5);
  expect(Array.from(x.charges.values())).toEqual([500, 18, 18, 18, 18]);
});

it("命书月页区分奇门择日、独立问局与节月起止，不把越界日答写回", async () => {
  const { x, app, id } = await bookFixture("yinpan", true);
  const send = (text: string) =>
    app.chat(id, {
      ...question(),
      scope: "report",
      question: text,
      reference: { month: "2026-12" },
    });
  const capture = vi.fn(async () =>
    JSON.stringify({ answer: "请按当月记录核对交接安排。", citations: [0] })
  );
  x.ask.mockImplementation((req, ctx) =>
    answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
  );
  for (const text of [
    "现场布局，能否把书里的这张盘转到乾六？",
    "现场布局能直接把这张原盘换成阳八局吗？",
    "把书中的奇门转宫，用于现场布局。",
    "另起问事盘之前，先把书中这张盘转宫。",
    "现场布局时，把原宫转到乾六。",
    "另起现场局看过了，再把生时盘转宫。",
    "這張生時盤可以自選一個局嗎？",
    "把生時盤的日宮和時宮一起順轉。",
    "把命盘换个局。",
    "这张阴盘能转到震三吗？",
    "命書這張原盤可以順轉兩宮嗎？",
    "這張盤能自選陽遁八局嗎？",
    "請把書裡的奇門盤移星換斗。",
    "这张盘的日干遇空，能否转到乾六？",
  ]) {
    expect(await send(text), text).toMatchObject({
      status: "refused",
      provider: "local",
      answer: expect.stringContaining("生时原盘固定"),
    });
  }
  for (const text of [
    "請按奇門看本月十五號能實際到帳嗎？",
    "本月哪天项目正式启动，请用奇门判断。",
    "用奇門看本月哪天項目啟動？",
    "用奇門看本月哪天開工？",
    "按奇門看哪天正式簽合同？",
    "按奇門看本月哪天實際到帳？",
    "按奇門看本月幾點收到款？",
    "用奇门看本月哪天能放款？",
    "用奇門看本月哪天貸款能批下來？",
    "本月哪一天銀行會受理貸款，請按奇門分析。",
    "按奇門看，這個月幾號能過件？",
    "按奇門，貸款明天會批核嗎？",
    "奇門看本月哪一天第一次正式遞件？",
    "本月十五號能核貸嗎？用奇門看。",
    "明天去第二家貸款公司，奇門怎麼看？",
    "明天貸款會批嗎，請按奇門看。",
    "奇门看哪天项目开工比较好？",
    "明天项目启动，请按奇门分析一下。",
    "用奇門看本月哪天不適合簽約？",
    "用奇門看這個月十五日適不適合簽約？",
    "本月的申時適不適合出發，請按奇門看。",
    "用奇門看本月哪天能有結果？",
    "請按奇門看本月幾號能到帳？",
    "用奇門幫我挑個好日子開業。",
    "請用奇門選本月開業吉日。",
    "按陰盤選開業的吉時。",
    "用奇門看我明天貸款會批嗎？",
    "奇門看本月哪天有結果？",
    "請按奇門挑一個適合簽約的日子。",
    "用奇門選這個月的吉日吉時。",
    "這個月奇門看哪天辦貸款比較好？",
    "按奇門看本月哪幾天適合遞件？",
    "用奇門看這個月哪天去見客戶更好？",
    "這個月按奇門看哪一天適合遞件？",
    "奇門看下個月幾號適合簽約？",
    "用陰盤看看這個月哪天開業比較好？",
    "哪天適合交接，請用奇門看看。",
    "我明天要去辦事，你幫我現在起一局，看看能不能成。",
    "起一局看看明天能不能交接。",
    "用奇門幫我挑個吉時開業。",
    "按奇門看這個週末能否開業？",
    "用奇門看看下週的工作運。",
    "這個月哪個時辰適合簽約，請按奇門看。",
    "根據奇門，幾點出發比較好？",
    "用陰盤逐時分析這個月。",
    "請按奇門看申時能否辦妥手續。",
    "奇門看１４：３０可不可以出發？",
  ]) {
    expect(await send(text), text).toMatchObject({
      status: "refused",
      provider: "local",
      answer: expect.stringContaining("流月"),
    });
  }
  expect(capture).not.toHaveBeenCalled();
  capture.mockResolvedValueOnce(
    JSON.stringify({ answer: "可以顺转七宫。", citations: [0] })
  );
  expect((await send("这张盘怎样读？")).status).toBe("refused");
  capture.mockResolvedValueOnce(
    JSON.stringify({ answer: "建议按奇门看哪几天适合递件。", citations: [0] })
  );
  expect((await send("本月要准备什么？")).status).toBe("refused");
  capture.mockResolvedValueOnce(
    JSON.stringify({
      answer: "按奇门看，这个月十五号适合签约。",
      citations: [0],
    })
  );
  expect((await send("本月的工作安排怎样？")).status).toBe("refused");
  capture.mockResolvedValueOnce(
    JSON.stringify({ answer: "按奇门看，本月午时适合开业。", citations: [0] })
  );
  expect((await send("本月留意什么安排？")).status).toBe("refused");
  capture.mockResolvedValueOnce(
    JSON.stringify({ answer: "建议按奇门挑选本月开业吉时。", citations: [0] })
  );
  expect((await send("本月计划如何安排？")).status).toBe("refused");
  capture.mockResolvedValueOnce(
    JSON.stringify({ answer: "按奇门看，明天会实际到账。", citations: [0] })
  );
  expect((await send("本月如何核对回款？")).status).toBe("refused");
  capture.mockResolvedValueOnce(
    JSON.stringify({ answer: "按奇门看，贷款明天会批核。", citations: [0] })
  );
  expect((await send("本月如何核对贷款进度？")).status).toBe("refused");
  capture.mockResolvedValueOnce(
    JSON.stringify({ answer: "建议把日时两宫同转。", citations: [0] })
  );
  expect((await send("这张原盘的日时关系怎样？")).status).toBe("refused");
  capture.mockResolvedValueOnce(
    JSON.stringify({
      answer: "可以把书里的这张盘转到乾六做现场布局。",
      citations: [0],
    })
  );
  expect((await send("本月怎么理解原宫？")).status).toBe("refused");
  expect((await x.open().read(id)).pendingAnswer).toBeUndefined();
  expect((await app.read(id)).recent).toHaveLength(0);
  expect(Array.from(x.charges.values())).toEqual([500]);
  for (const text of [
    "生时盘保持原样，另起现场问事盘可以移星换斗吗？",
    "命盘照旧。另起现场局再自选局可以吗？",
    "现场问事盘能转宫吗？我的生时盘照旧。",
    "这张盘里年支落在哪一宫？另起现场问事盘能转宫吗？",
    "现场问事盘的原宫能否转到乾六？",
    "另起现场局，把这张问事盘转到正西。",
    "明天项目启动，请按奇门看本月的工作。",
    "明天去貸款公司，奇門怎麼看本月的工作？",
    "明天銀行受理貸款，請按奇門看下個月。",
    "按八字看明天貸款能否批核，另用奇門看工作。",
    "貸款哪個節月有消息？請用奇門看。",
    "按奇門看本月，另按八字看哪天核貸。",
    "用奇門看本月，哪天銀行會受理貸款請按八字分析。",
    "明天开工，按奇门看一下本月的工作。",
    "上周开工了，按奇门看本月。",
    "命盘里怎么看职业转换局面？",
    "这个月哪天交节？用奇门看本月开工。",
    "用奇门看本月，另用八字查哪天开工。",
    "按奇门查项目到账应期，哪个节月值得留意？",
    "我的生时盘起的是哪个局？",
    "我在哪找吉日吉時表，奇門月頁還是日頁？",
    "用奇門看本月，按八字查哪天不適合開業。",
    "用奇門看我明天所在的節月。",
    "奇門選吉日與流月分析有何區別？",
    "請按奇門看本月，另用八字選開業吉日。",
    "吉日吉时表在哪里看？奇门只到月吗？",
    "另起现场问事盘可以移星换斗吗？",
    "这张盘里怎么转到东北工作？",
    "奇门流月从哪几天开始？",
    "這個月的奇門流月從哪一天開始？",
    "本月哪天交節，奇門怎樣看這個月？",
    "不用奇門，按八字看哪天適合遞件？",
    "今天想請你用奇門看看下個月的工作。",
    "用奇门看本月，另按八字看哪天适合交接。",
    "明天要去办事，不要起局，按八字看日分。",
    "奇门择日跟流月分析有什么区别？",
    "奇門看本月的工作，另按八字看哪個時辰適合出發。",
    "这个月的奇门节月几点交节？",
    "我的出生時辰是申時，奇門流月怎樣看？",
    "奇門看這個週末所在的節月。",
    "下周有空，想用奇门看看本月的工作。",
    "不用奇門，看八字哪個時辰適合簽約？",
  ])
    expect((await send(text)).status, text).toBe("answered");
  expect(Array.from(x.charges.values())).toEqual([500, ...Array(42).fill(18)]);
}, 30000);

it("旧册保留整月和原页码，日问依据只用所选日期的当令", async () => {
  const { app, x } = mealFixture(true);
  x.advance(Date.parse("2018-05-01") - Date.parse("2027-01-01"));
  const { id } = await app.purchase(firstOrder());
  const { view } = await app.read({ id });
  const month = view!.months[0],
    page = view!.pages!.months[month.id];
  expect(page).toBe(12);
  expect(month.start < "2018-04-30").toBe(true);
  expect(month.phases.map(p => p.active)).toEqual(["戌", "己"]);
  const sent: string[][] = [];
  const capture = async ({ payload }: { payload: string }) => {
    sent.push(JSON.parse(payload).facts);
    return JSON.stringify({
      answer: "请核对日期和当天的计划。",
      citations: [0],
    });
  };
  x.ask.mockImplementation((req, ctx) =>
    answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
  );
  for (const date of ["2018-04-30", "2018-05-01", "2018-05-02", undefined]) {
    const request = {
      ...question(),
      scope: "report" as const,
      reference: { page, year: month.year, month: month.id, date },
      question: "这一页的判断依据是什么？",
    };
    const reply = await app.chat({ id, request });
    expect(reply.status).toBe("answered");
    expect(await app.chat({ id, request })).toEqual(reply);
    const fact = sent.at(-1)!.find(t => t.includes("传统取象："))!;
    const text = fact.split("传统取象：").at(-1)!;
    expect(text.includes("当令戌")).toBe(!date || date < "2018-05-01");
    expect(text.includes("当令己")).toBe(!date || date >= "2018-05-01");
    if (date) {
      expect(reply.sources[0].id).toBe("day-" + date);
      expect(sent.at(-1)![0]).toContain(
        month.days.find(d => d.date === date)!.score.toFixed(1)
      );
      expect(text.includes("运戌刑年未")).toBe(date < "2018-05-01");
    }
  }
  expect(sent).toHaveLength(4);
  expect(Array.from(x.charges.values())).toEqual([500, 18, 18, 18, 18]);
  expect((await app.read({ id })).view!.months[0]).toEqual(month);
}, 20000);

it.each(["1988-02-10", "1988-02-11", "1988-02-12"])(
  "首运前后 %s 签发，封面和年月日问答区分本册所见时段和交运日",
  async start => {
    const { app, x, printed } = mealFixture();
    x.advance(Date.parse(start) - Date.parse("2027-01-01"));
    const order = firstOrder();
    order.profile.gender = "male";
    order.profile.birth = {
      year: 1987,
      month: 8,
      day: 9,
      hour: 22,
      minute: 43,
    };
    const { id } = await app.purchase(order);
    const { view } = await app.read({ id });
    const before = start < "1988-02-11";
    const cover = printed[0].split("</section>")[0];
    expect(cover.includes("1988-02-11 起")).toBe(before);
    expect(view!.years[0].phases.map(p => p.start)).toEqual(
      before ? [start, "1988-02-11"] : [start]
    );
    const facts: string[][] = [];
    const capture = async ({ payload }: { payload: string }) => {
      facts.push(JSON.parse(payload).facts);
      return JSON.stringify({ answer: "请核对本册所列时段。", citations: [0] });
    };
    x.ask.mockImplementation((req, ctx) =>
      answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
    );
    const first = view!.months[0];
    for (const page of [
      1,
      view!.pages!.annual,
      view!.pages!.months[first.id],
    ]) {
      const reply = await app.chat({
        id,
        request: {
          ...question(),
          scope: "report",
          reference: { page },
          question: "这一页的运段怎么看？",
        },
      });
      expect(reply.status).toBe("answered");
    }
    expect(facts[0][1]).toBe(
      before
        ? "本册开始时，月柱代运 戊申。1988-02-11 起，丁未运看丁"
        : "本册开始时，丁未运看丁"
    );
    if (before) expect(facts[1][0]).toContain("1988-02-10，月柱代运 戊申");
    expect(facts[1][0]).toContain(
      (before ? "1988-02-11" : start) + " 至 1989-02-03，丁未运看丁"
    );
    expect(facts[1][1]).toContain("1989-02-04 至 1990-02-03，丁未运看丁");
    expect(facts[2][0]).toContain(
      (before ? "1988-02-11" : start) + " 至 1988-03-04，丁未运看丁"
    );
    if (before) expect(facts[2][0]).toContain("1988-02-10，月柱代运 戊申");
    else expect(facts[2][0]).not.toMatch(/月柱代运|1988-02-10/);
    const reply = await app.chat({
      id,
      request: {
        ...question(),
        scope: "report",
        reference: { date: before ? "1988-02-11" : start },
        question: "这一天的运段怎么看？",
      },
    });
    expect(reply.status).toBe("answered");
    expect(facts[3][1]).toContain("丁未运，看丁");
    expect(facts[3].join(" ")).not.toContain("月柱代运");
    expect(JSON.stringify(facts)).not.toContain("1987-08-09");
  },
  45000
);

it("交运日后开书，纸本、会员阅读、周计划与追问只取当前食衣方案", async () => {
  const { app, x, printed } = mealFixture();
  x.advance(Date.parse("2025-04-14") - Date.parse("2027-01-01"));
  const order = firstOrder({ restrictFood: "no" });
  order.profile.gender = "male";
  order.profile.birth = { year: 1986, month: 3, day: 9, hour: 3, minute: 17 };
  const { id } = await app.purchase(order);
  const { plan, view } = await app.read({ id });
  const term = view!.wellness[0],
    guide = plan!.guides![0];
  expect(term.start).toBe("2025-04-14");
  expect(term.name).toBe("清明");
  expect(term.clothing).toContain("象牙白配墨黑");
  expect(guide.clothing).toBe(term.clothing);
  expect(guide.meal!.dish).toBe(term.menu!.dish);
  expect(printed[0]).toContain(term.menu!.dish);
  expect(printed[0]).toContain("象牙白配墨黑");
  expect(JSON.stringify([term, guide, printed[0]])).not.toContain("4月13日起");
  x.ask.mockResolvedValueOnce(answer);
  await app.chat({
    id,
    request: {
      ...question(),
      scope: "report",
      reference: { page: 37 },
      question: "首月的菜汤怎么选？",
    },
  });
  const cycle = x.ask.mock.calls[0][1].report!.kitchen.cycles[0];
  expect(cycle).toMatchObject({ main: 3, partner: 4, use: "補" });
  expect(cycle.change).toBeUndefined();
}, 45000);

it("换段当天保留食衣提示，旧印本已存的换色说明随单重读", async () => {
  const { app, x, printed, stored } = mealFixture();
  x.advance(Date.parse("2025-04-13") - Date.parse("2027-01-01"));
  const request = firstOrder();
  request.profile.gender = "male";
  request.profile.birth = { year: 1986, month: 3, day: 9, hour: 3, minute: 17 };
  const { id } = await app.purchase(request);
  const state = await app.read({ id });
  expect(state.view!.wellness[0].clothing).toContain("4月13日起");
  expect(printed[0]).toContain("4月13日起");
  // 用同一盘完整节气的已存食衣数据模拟旧单。仅切换测试账本的食衣快照。
  const legacy = JSON.parse(await stored()).items[0].plan.kitchen;
  const next = mealFixture();
  next.x.advance(Date.parse("2025-04-14") - Date.parse("2027-01-01"));
  const order = await next.app.purchase({
    ...request,
    requestId: randomUUID(),
  });
  const key = root(member.id) + "account.json";
  const old = (await next.dep.vault.read(key))!;
  const data = JSON.parse(old.bytes.toString());
  data.items[0].plan.kitchen = legacy;
  await next.dep.vault.put(
    key,
    Buffer.from(JSON.stringify(data)),
    old.generation
  );
  const before = await next.stored();
  const reread = await next.app.read({ id: order.id });
  expect(reread.view!.wellness[0].menu!.alternative).toContain("4月13日起");
  expect(reread.plan!.guides![0].meal!.dish).toBe(
    reread.view!.wellness[0].menu!.dish
  );
  expect(await next.stored()).toBe(before);
  expect(next.printed).toHaveLength(1);
}, 45000);

it("旧印本首月沿用换段前的补色时，按原单重读，不把旧色套到新书", async () => {
  const { app, dep, x, printed, stored } = mealFixture();
  x.advance(Date.parse("2048-05-02") - Date.parse("2027-01-01"));
  const { id } = await app.purchase(firstOrder({ restrictFood: "no" }));
  const current = await app.read({ id });
  expect(current.view!.wellness[0].clothing).toContain("米黄配墨黑");
  const key = root(member.id) + "account.json";
  const previous = (await dep.vault.read(key))!;
  const data = JSON.parse(previous.bytes.toString());
  // 旧版已裁掉换色日期，但承载仍按整月计算。用当时首月两节气的快照回放。
  const cycles = data.items[0].plan.kitchen.cycles;
  cycles.splice(
    0,
    2,
    { term: "清明", year: 0, main: 2, partner: 3, use: "補" },
    { term: "穀雨", year: 0, main: 2, partner: 2, use: "補" }
  );
  await dep.vault.put(
    key,
    Buffer.from(JSON.stringify(data)),
    previous.generation
  );
  const before = await stored();
  const { plan, view } = await app.read({ id });
  const first = view!.wellness[0];
  expect(first.clothing).toContain("补土 · 衬衫选米黄。");
  expect(first.clothing).toBe(plan!.guides![0].clothing);
  expect(first.menu!.dish).toBe(plan!.guides![0].meal!.dish);
  expect(view!.months[0].days).toEqual(current.view!.months[0].days);
  expect(await stored()).toBe(before);
  expect(printed).toHaveLength(1);
}, 45000);

it("单购周计划同样从开通日取食衣，不带已过的换段提示", async () => {
  const x = fixture();
  x.advance(Date.parse("2025-04-14") - Date.parse("2027-01-01"));
  const profile = {
    gender: "male" as const,
    bornInMainlandChina: true,
    birth: { year: 1986, month: 3, day: 9, hour: 3, minute: 17 },
  };
  const app = x.open();
  const { id } = await app.purchase({
    ...order(),
    product: "wellness",
    profile,
  });
  const { plan, view } = await app.read(id);
  expect(view).toBeNull();
  const first = plan!.guides![0];
  expect(first.clothing).toContain("象牙白配墨黑");
  expect(JSON.stringify(first)).not.toContain("4月13日起");
});

it.each([
  ["2048-04-30", "米黄配象牙白，5月1日起改米黄。"],
  ["2048-05-01", "米黄配象牙白，5月1日起改米黄。"],
  ["2048-05-02", "选米黄配墨黑。"],
])(
  "首月只余谷雨，%s 开书按可见运段配色，保留交接当天的同色提示",
  async (start, colors) => {
    const { app, x, printed } = mealFixture();
    x.advance(Date.parse(start) - Date.parse("2027-01-01"));
    const order = firstOrder({ restrictFood: "no" });
    const { id } = await app.purchase(order);
    const { plan, view } = await app.read({ id });
    const term = view!.wellness[0],
      guide = plan!.guides![0];
    expect(view!.months[0].terms).toHaveLength(1);
    expect(term).toMatchObject({ start, name: "谷雨" });
    expect(term.clothing).toContain(colors);
    expect(guide.clothing).toBe(term.clothing);
    expect(guide.meal!.dish).toBe(term.menu!.dish);
    expect(term.menu!.ingredients).not.toMatch(
      /黄(?:肉)?(?:番)?薯.*黄(?:肉)?(?:番)?薯/
    );
    expect(printed[0]).toContain(colors);
    const request = {
      ...question(),
      scope: "report" as const,
      reference: { page: 37 },
      question: "首月怎么选衣服？",
    };
    const capture = vi.fn(async () => JSON.stringify({ citations: [0] }));
    x.ask.mockImplementation((req, ctx) =>
      answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
    );
    const reply = await app.chat({ id, request });
    expect(reply.sources[0]).toEqual({
      id: "personal-clothing",
      title: "第37页 · 首月穿衣",
    });
    expect(reply.answer).toBe("谷雨：" + term.clothing);
    expect(JSON.stringify(capture.mock.calls)).not.toMatch(/米黄|象牙白|谷雨/);
    expect(await app.chat({ id, request })).toEqual(reply);
    expect(capture).toHaveBeenCalledTimes(1);
  },
  45000
);

it("调养页穿衣不进入其他章节的历史，周计划和按月追问按当地气候，忌口不影响穿衣", async () => {
  const { app, x } = mealFixture();
  const { id } = await app.purchase(firstOrder({ restrictFood: "yes" }));
  const before = (await app.read({ id })).view!.wellness[0];
  await app.week({
    id,
    event: {
      type: "preferences",
      week: 1,
      revision: 0,
      values: { climate: "hot" },
    },
  });
  const { plan, view } = await app.read({ id });
  const first = view!.wellness[0];
  expect(first.menu).toBeUndefined();
  expect(first.clothing).toBe(plan!.guides![0].clothing);
  expect(first.clothing).not.toBe(before.clothing);
  const capture = vi.fn(async () => JSON.stringify({ citations: [0] }));
  x.ask.mockImplementation((req, ctx) =>
    answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
  );
  const base = { ...question(), question: "穿什麼衣服？" };
  for (const request of [
    base,
    { ...base, scope: "wellness" as const, reference: { page: 13 } },
    { ...base, scope: "report" as const, reference: { page: 37 } },
  ]) {
    const reply = await app.chat({
      id,
      request: { ...request, requestId: randomUUID() },
    });
    expect(reply.answer).toContain(
      request.scope === "report" ? before.clothing! : first.clothing!
    );
    expect(reply.sources[0].title).toContain("穿衣");
    expect(reply.answer).not.toMatch(/食材|汤|菜谱|克|毫升/);
  }
  x.ask.mockResolvedValueOnce(answer);
  await app.chat({
    id,
    request: {
      ...base,
      requestId: randomUUID(),
      scope: "report",
      reference: { page: 3 },
      question: "原局怎么看？",
    },
  });
  expect(x.ask.mock.calls.at(-1)![1].history).toEqual([]);
}, 45000);

it.each([11, 12])(
  "立春日交运按原盘定进气，签发与重读一致（出生分钟 %i）",
  async minute => {
    const { app, x, stored, printed } = mealFixture();
    x.advance(Date.parse("2021-05-10") - Date.parse("2027-01-01"));
    const o = firstOrder();
    o.profile.gender = "male";
    o.profile.birth = { year: 2004, month: 11, day: 12, hour: 10, minute };
    const item = await app.purchase(o);
    const { input } = JSON.parse(await stored()).items[0];
    const early = minute === 12;
    expect(input.luck[1]).toMatchObject({
      start: "2023-02-04",
      pillar: "丁丑",
      transitionYear: early ? 2022 : 2023,
    });
    expect(
      input.luck.every((s: object) =>
        Object.keys(s).every(k =>
          ["step", "start", "pillar", "transitionYear"].includes(k)
        )
      )
    ).toBe(true);
    const v = (await app.read({ id: item.id })).view!;
    const prior = early
      ? { luck: "丁丑", active: "丁", early: true }
      : { luck: "丙子", active: "子", early: false };
    for (const y of v.years.slice(0, 2))
      expect(y.phases).toMatchObject([prior]);
    expect(v.years[2].phases).toMatchObject([
      { start: "2023-02-04", luck: "丁丑", active: "丁", early: false },
    ]);
    expect(v.months[0].phases).toMatchObject([prior]);
    expect(JSON.stringify(v)).not.toContain("transitionYear");
    expect((await x.open().read(item.id)).view).toEqual(v);
    expect(await app.purchase(o)).toEqual(item);
    expect(printed).toHaveLength(1);
    expect(x.billing.charge).toHaveBeenCalledTimes(1);
  },
  20000
);

it.each([
  [2015, 2, 11, "parent"],
  [2015, 1, 12, "student"],
  [2009, 2, 17, "student"],
  [2009, 1, 18, undefined],
] as const)(
  "分龄按签发日周岁锁定 %i-01-%i",
  async (year, day, age, youth) => {
    const { x, app, printed, stored } = mealFixture();
    const o = firstOrder({ menuStyle: "plant" });
    o.profile.birth = { year, month: 1, day, hour: 10, minute: 12 };
    const item = await app.purchase(o);
    const { id } = item;
    const entry = JSON.parse(await stored()).items[0];
    expect(entry.input.ageAtIssue).toBe(age);
    expect(entry.input.youth).toBe(youth);
    x.advance(2 * 86400000);
    const { plan, view } = await x.open().read(id);
    expect(view!.youth).toBe(youth);
    expect(plan!.youth).toBe(youth);
    if (youth) {
      const dish = plan!.guides![0].meal!.dish;
      expect(dish).toContain("豆腐");
      expect(view!.wellness[0].menu!.dish).toBe(dish);
      expect(printed[0]).toContain(dish);
      expect(printed[0]).not.toContain(">预防</a>");
      expect(printed[0]).toContain(
        youth === "parent" ? "写给家长" : "写给同学"
      );
      expect(printed[0] + JSON.stringify({ plan, view })).not.toMatch(
        /供一般成人|核对工时|三条工作线|婚恋|排班|签约|收款|岗位|报销|工资|收支/
      );
    } else expect(printed[0]).toContain("收支");
    expect(await app.purchase(o)).toEqual(item);
    expect(printed).toHaveLength(1);
    expect(x.billing.charge).toHaveBeenCalledTimes(1);
  },
  30000
);

it("家长的辅食示例从书页到周方案和问答一致，修改限制与清除不重印原书", async () => {
  const { x, app, printed } = mealFixture();
  const o = firstOrder();
  o.profile.birth = { year: 2026, month: 10, day: 8, hour: 10, minute: 25 };
  const { id } = await app.purchase(o);
  const local = x.open(),
    original = await local.download(id);
  const state = await local.read(id);
  const first = state.view!.months[0],
    dish = first.terms[0].menu!.dish;
  expect(dish).toContain("辅食预备");
  expect(first.terms[0].menu!.method).toContain("未准备好");
  expect(printed[0]).toContain("约满六个月");
  expect(state.plan!.guides![0].meal!.dish).toBe(dish);
  const capture = vi.fn(async () => JSON.stringify({ citations: [0] }));
  x.ask.mockImplementation((req, ctx) =>
    answerReportChat(req, ctx, { hydrogen: capture, glm: capture })
  );
  const requests = [
    { scope: "report", reference: { page: 37 } },
    { scope: "report", reference: { month: first.id } },
    { scope: "wellness", reference: { date: first.start } },
    { scope: "weekly", reference: { week: 1 } },
  ] as const;
  for (const option of requests) {
    const r = await local.chat(id, {
      ...question(),
      ...option,
      question: "这一段的食谱怎么做？",
    });
    expect(r.answer).toContain(dish);
  }
  await local.week(id, {
    type: "preferences",
    revision: 0,
    week: 1,
    values: { restrictFood: "yes" },
  });
  const changed = await x.open().read(id);
  expect(changed.view!.wellness.every(t => !t.menu)).toBe(true);
  expect(changed.plan!.guides!.every(t => !t.meal)).toBe(true);
  expect(JSON.stringify(changed.recent)).not.toContain(dish);
  for (const option of requests) {
    const r = await local.chat(id, {
      ...question(),
      ...option,
      question: "这一段的食谱怎么做？",
    });
    expect(r.status).toBe("answered");
    expect(r.answer).not.toContain(dish);
  }
  await local.week(id, { type: "clear", revision: 1, week: 1 });
  const after = await local.read(id);
  expect(after.plan!.youth).toBe("parent");
  expect(after.view!.wellness[0].menu!.dish).toBe(dish);
  expect(await local.download(id)).toEqual(original);
  expect(printed).toHaveLength(1);
}, 45000);
