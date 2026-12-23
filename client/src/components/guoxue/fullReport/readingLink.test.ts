import { it, expect } from "vitest";
import { readingPosition, readingLogin, afterLogin } from "./readingLink";
const id = "00000000-0000-4000-8000-000000000001";
it("只恢复站内阅读的原单与月序，默认登录不变", () => {
  expect(afterLogin("")).toBe("/");
  expect(afterLogin("#reading")).toBe("/guoxue?tab=reading");
  for (let month = 1; month <= 24; month++) {
    const hash = "#reading/" + id + "/m" + month;
    expect(readingPosition(hash)).toEqual({ id, month });
    expect(readingLogin(hash)).toBe("/login" + hash);
    expect(afterLogin(hash)).toBe("/guoxue?tab=reading" + hash);
  }
});
it("站外链接、非单号、越界页和额外字段全部无效", () => {
  for (const value of [
    "#https://example.invalid",
    "#reading//invalid",
    "#reading/" + id + "/m25",
    "#reading/" + id + "/m0",
    "#reading/" + id + "?x=1",
    "#reading/" + id + "/m1/extra",
  ]) {
    expect(readingPosition(value)).toBeUndefined();
    expect(afterLogin(value)).toBe("/");
    expect(readingLogin(value)).toBe("/login#reading");
  }
});
