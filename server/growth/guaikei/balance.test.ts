import { expect, it } from "vitest";
import { readGuaikeiBalance, readGuaikeiLedger } from "./balance";
it("余额/支出分别读取真实字段；低于5元提示；跨页去重且不把未知当零",async()=>{
 const at="2026-11-04T22:00:00+08:00";
 const row={id:1,path:"xiaohongshu/note-search",single:0.2,balance:5.1,created_at:at};
 const result=await readGuaikeiBalance(async page=>({errcode:0,data:{balance:4.9,list:page===1?[row]:[]}}),Date.parse(at));
 expect(result).toMatchObject({balanceCents:490,todaySpentCents:20,lowBalance:true,todayComplete:true,balanceConsistent:true});
 const invalid=await readGuaikeiBalance(async()=>({errcode:0,data:{list:[]}}),Date.parse(at));
 expect(invalid.balanceCents).toBeNull();expect(invalid.lowBalance).toBeNull();expect(invalid.todayComplete).toBe(false);
});

// 2026-11-29：释放失败任务的预占前要对照资金记录；「读全」的判定宁严勿松。
const since = Date.parse("2026-11-26T08:00:00+08:00");
const ledgerRow = (id: number, iso: string, path = "tiktok/search", single = 0.1) => ({ id, path, single, balance: 1, created_at: iso });
const pages = (...lists: ReturnType<typeof ledgerRow>[][]) => async (page: number) => ({ errcode: 0, data: { balance: 0.2, list: lists[page - 1] ?? [] } });
it("读到早于起点的记录才算读全；起点之后的扣款按平台、金额（分）、时间返回", async () => {
  const ledger = await readGuaikeiLedger(since, pages(
    [ledgerRow(3, "2026-11-27T03:00:00+08:00", "weixin/video-search", 0.15), ledgerRow(2, "2026-11-26T20:00:00+08:00")],
    [ledgerRow(1, "2026-11-25T09:00:00+08:00", "xiaohongshu/note-search", 0.2)],
  ));
  expect(ledger.complete).toBe(true);
  expect(ledger.rows).toEqual([
    { id: 3, platform: "wechat", cents: 15, atMs: Date.parse("2026-11-27T03:00:00+08:00") },
    { id: 2, platform: "tiktok", cents: 10, atMs: Date.parse("2026-11-26T20:00:00+08:00") },
  ]);
});
it("空页不算读全：第一页就空、或还没翻到起点之前就没有记录了，都按核对不了处理", async () => {
  expect(await readGuaikeiLedger(since, pages())).toEqual({ rows: [], complete: false });
  const partial = await readGuaikeiLedger(since, pages([ledgerRow(2, "2026-11-27T03:00:00+08:00")]));
  expect(partial.complete).toBe(false); expect(partial.rows).toHaveLength(1);
});
it("整页重复、翻到页数上限：不算读全", async () => {
  const same = [ledgerRow(2, "2026-11-27T03:00:00+08:00")];
  expect((await readGuaikeiLedger(since, async () => ({ errcode: 0, data: { list: same } }))).complete).toBe(false);
  let id = 1000;
  const endless = async () => ({ errcode: 0, data: { list: [ledgerRow(id--, "2026-11-27T03:00:00+08:00")] } });
  expect((await readGuaikeiLedger(since, endless, 5)).complete).toBe(false);
});
it("记录不是由新到旧排列：不能靠「看到更早的记录」提前收尾，按核对不了处理", async () => {
  const ledger = await readGuaikeiLedger(since, pages([
    ledgerRow(3, "2026-11-25T09:00:00+08:00"), // 先出现一条很早的
    ledgerRow(2, "2026-11-27T03:00:00+08:00"), // 后面又冒出更新的
  ]));
  expect(ledger.complete).toBe(false);
});
it("接口报错或记录格式不对直接抛错，不返回半截结果", async () => {
  await expect(readGuaikeiLedger(since, async () => ({ errcode: 77 }))).rejects.toThrow("资金记录响应格式错误");
  await expect(readGuaikeiLedger(since, pages([{ ...ledgerRow(1, "broken") }]))).rejects.toThrow("资金记录格式错误");
});
