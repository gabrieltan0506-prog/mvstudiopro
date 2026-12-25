import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildBaziChart } from "../../../../shared/bazi";
import { checkLibraries } from "../dossier";
import { authorizeBookCommission } from "../language";
import { renderBook } from "./index";

const read = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL("../" + name + "/" + name + ".json", import.meta.url),
      "utf8"
    )
  );
const lib = checkLibraries(read("seasons"), read("prevention"));
const chart = buildBaziChart({
  year: 1991,
  month: 8,
  day: 19,
  hour: 10,
  minute: 0,
  gender: "female",
  timezoneOffsetMinutes: 480,
  trueSolarTime: false,
  autoChinaDst: false,
});
const subjectId = "example-order-reader";
const person = {
  subjectId,
  pillars: Object.values(chart.pillars).map(p => p.ganzhi),
  luck: chart.luck.steps.map(l => ({
    start: l.startLocal.slice(0, 10),
    pillar: l.ganzhi,
  })),
  startMonth: "2026-12",
  locale: "zh-Hant" as const,
};
const requestedBy = "example-order-owner";
const orderId = "example-order-01";
const authorized = () => ({
  privateBookOwner: requestedBy,
  orderId,
  commission: authorizeBookCommission({ requestedBy, subjectId, orderId }),
});
const reader = { subjectId, role: "user" as const };
describe("同命主的單份委託", () => {
  it("印本與原樣預覽同語，含封面、日曆和書內圖表，不受角色和客端偏好影響", () => {
    const opt = authorized();
    const designated = renderBook(
      reader,
      { ...person, locale: "zh-Hans" },
      lib,
      opt
    );
    const again = renderBook(
      { ...reader, role: "admin" },
      person,
      lib,
      authorized()
    );
    const ordinary = renderBook(reader, person, lib, {
      ...opt,
      orderId: "example-order-02",
    });
    const userInput = { ...person, ...opt, privateBookOwner: subjectId };
    const unbound = renderBook({ ...reader, role: "admin" }, userInput, lib);
    const revoked = renderBook(reader, person, lib, {
      privateBookOwner: requestedBy,
      orderId,
    });
    const self = renderBook(reader, person, lib, {
      privateBookOwner: subjectId,
      orderId,
    });
    for (const book of [designated, again, self]) {
      expect(book.languages).toEqual({
        ui: "zh-Hans",
        book: "zh-Hant",
        preview: "zh-Hant",
      });
      expect(book.html === designated.html).toBe(true);
      for (const word of [
        'lang="zh-Hant"',
        "命理細斷",
        "個性化養生",
        "每日總分",
        "目錄",
      ])
        expect(book.html.includes(word)).toBe(true);
    }
    for (const book of [ordinary, unbound, revoked]) {
      expect(book.languages).toEqual({
        ui: "zh-Hans",
        book: "zh-Hans",
        preview: "zh-Hans",
      });
      expect(book.html === ordinary.html).toBe(true);
      for (const word of [
        'lang="zh-Hans"',
        "命理细断",
        "个性化养生",
        "每日总分",
        "目录",
      ])
        expect(book.html.includes(word)).toBe(true);
    }
    for (const book of [designated, ordinary]) {
      expect(book.order).toEqual(designated.order);
      expect(book.html.match(/id="m-\d{4}-\d{2}"/g)).toHaveLength(24);
      expect(book.html.match(/data-date="/g)).toHaveLength(730);
      expect(book.html.includes("example-order-")).toBe(false);
      expect(book.cacheKey).toMatch(/^[a-f0-9]{64}$/);
    }
    expect(again.cacheKey).toBe(designated.cacheKey);
    expect(ordinary.cacheKey).not.toBe(revoked.cacheKey);
    expect(revoked.cacheKey).not.toBe(designated.cacheKey);
    expect(unbound.cacheKey).toBeNull();
    const differentSubject = { ...person, subjectId: "example-order-second" };
    const different = renderBook(
      { ...reader, subjectId: differentSubject.subjectId },
      differentSubject,
      lib,
      opt
    );
    expect(different.html === ordinary.html).toBe(true);
    expect(different.cacheKey).not.toBe(revoked.cacheKey);
  }, 20000);

  it("本人發出委託不因此取得對方的讀取權限", () => {
    expect(() =>
      renderBook(
        { subjectId: requestedBy, role: "admin" },
        person,
        lib,
        authorized()
      )
    ).toThrow("找不到這份命書");
  });
});
