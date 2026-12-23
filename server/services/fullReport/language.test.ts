import { it, expect } from "vitest";
import {
  authorizeBookCommission,
  reportLanguage,
  interfaceText,
} from "./language";

const tc = { ui: "zh-Hans", book: "zh-Hant", preview: "zh-Hant" };
const sc = { ui: "zh-Hans", book: "zh-Hans", preview: "zh-Hans" };
const record = { requestedBy: "a", subjectId: "b", orderId: "A-12" };
const order = {
  orderId: record.orderId,
  commission: authorizeBookCommission(record),
};
it("舊稿只有已綁定的本人書內與原樣預覽保留繁體，外框均為簡體", () => {
  expect(reportLanguage("a", "a")).toEqual(tc);
  for (const lang of [
    reportLanguage("b", "a"),
    reportLanguage("a"),
    reportLanguage("", ""),
    reportLanguage(" ", " "),
  ])
    expect(lang).toEqual(sc);
  expect(interfaceText("預覽命書　圖表　後臺　問卷　個人中心")).toBe(
    "预览命书　图表　后台　问卷　个人中心"
  );
});

it("本人委託須匹配命主、委託人和此次單號，單一命主可同時有兩種版本", () => {
  expect(reportLanguage("b", "a", order)).toEqual(tc);
  expect(reportLanguage("b", "a", { ...order, orderId: "A-13" })).toEqual(sc);
  expect(reportLanguage("b", "a", { commission: order.commission })).toEqual(
    sc
  );
  expect(reportLanguage("c", "a", order)).toEqual(sc);
  expect(reportLanguage("b", "d", order)).toEqual(sc);
  expect(reportLanguage("b", undefined, order)).toEqual(sc);
  expect(reportLanguage("b", "a", { orderId: record.orderId })).toEqual(sc);
});

it("請求自報、複製及序列化的憑據無效，不能修改已核實紀錄", () => {
  const forged = JSON.parse(
    JSON.stringify({ orderId: record.orderId, commission: record })
  );
  expect(reportLanguage("b", "a", forged)).toEqual(sc);
  expect(reportLanguage("b", "a", JSON.parse(JSON.stringify(order)))).toEqual(
    sc
  );
  const source = { ...record };
  const commission = authorizeBookCommission(source);
  source.subjectId = "c";
  expect(reportLanguage("c", "a", { ...order, commission })).toEqual(sc);
  expect(reportLanguage("b", "a", { ...order, commission })).toEqual(tc);
  for (const key of Object.keys(record))
    for (const invalid of ["", "  ", "x ", "x\n", "\u200b", "x".repeat(129)])
      expect(() =>
        authorizeBookCommission({ ...record, [key]: invalid })
      ).toThrow("指定命書資料不完整");
});
