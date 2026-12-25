import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { verifyPrevention } from "./verify";

function read(file: string) {
  return JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
}
const seasons = read("../seasons/seasons.json");
const book = read("./prevention.json");

describe("節氣與預防醫學對照", () => {
  it("十一題與二十四節均能雙向追查，六題不牽附古文", () => {
    const data = verifyPrevention(book, seasons);
    expect(data).toEqual(book);
    expect(
      data.topics.filter(t => !t.traditionRefs.length).map(t => t.id)
    ).toEqual([
      "heat",
      "foodSafety",
      "infection",
      "sun",
      "screening",
      "vaccination",
    ]);
    for (const topic of data.topics) {
      const references = data.sources.filter(s =>
        topic.sourceIds.includes(s.id)
      );
      expect(references).toHaveLength(topic.sourceIds.length);
      if (["screening", "vaccination"].includes(topic.id)) {
        expect(references.map(s => s.region)).toEqual(
          expect.arrayContaining(["中國內地", "香港"])
        );
        expect(topic.uncertainty).toMatch(/不能/);
      }
    }
    expect(data.topics.find(t => t.id === "heat")?.seekCare).toMatch(
      /急救.*勿餵水/
    );
  });

  it("運動警訊分別成立，流感接種前須告知中度以上病情", () => {
    const data = verifyPrevention(book, seasons);
    const activity = data.topics.find(t => t.id === "activity");
    const vaccine = data.topics.find(t => t.id === "vaccination");
    expect(data.version).toBe("prevention-2026.12.23-v2");
    expect(activity?.seekCare).toMatch(/胸口壓迫感或異常氣促.*立即.*急救/);
    expect(activity?.sourceIds).toContain("heart");
    expect(vaccine?.exceptions).toMatch(/目前病情達中度或以上.*告知接種人員/);
    expect(vaccine?.sourceIds).toContain("fluSafety");
    const previous = { ...book, version: "prevention-2026.12.23-v1" };
    expect(() => verifyPrevention(previous, seasons)).toThrow(/預防/);
  });

  it("缺少求助資訊、夾入個資或出現錯誤引文均拒絕", () => {
    for (const change of [
      (b: typeof book) => b.topics.pop(),
      (b: typeof book) => (b.topics[1].id = b.topics[0].id),
      (b: typeof book) => (b.topics[0].seekCare = "   "),
      (b: typeof book) => (b.topics[0].notes = "額外欄位"),
      (b: typeof book) => (b.topics[0].sourceIds = []),
      (b: typeof book) => b.topics[0].sourceIds.push("missing"),
      (b: typeof book) => (b.topics[0].traditionRefs = ["winter"]),
      (b: typeof book) => b.sources.pop(),
      (b: typeof book) =>
        (b.sources[0].url = "https://www.who.int.example.com/test"),
      (b: typeof book) => (b.sources[0].url = "invalid"),
      (b: typeof book) => (b.sources[0].url += "?query=extra"),
      (b: typeof book) => (b.sources[0].checkedAt = "2026-02-30"),
      (b: typeof book) => (b.sources[0].checkedAt = "2099-01-01"),
    ]) {
      const altered = structuredClone(book);
      change(altered);
      expect(() => verifyPrevention(altered, seasons)).toThrow(/預防|古文/);
    }
  });

  it("同版文字被換掉、兩份真實來源對調，仍須停止匯出", () => {
    const altered = structuredClone(book);
    altered.topics[0].modern = "非查核文字";
    expect(() => verifyPrevention(altered, seasons)).toThrow(/查核版本/);
    const swapped = structuredClone(book);
    const [a, b] = swapped.topics;
    [a.sourceIds, b.sourceIds] = [b.sourceIds, a.sourceIds];
    expect(() => verifyPrevention(swapped, seasons)).toThrow(/查核版本/);
    const reordered = Object.fromEntries(Object.entries(book).reverse());
    expect(verifyPrevention(reordered, seasons)).toEqual(book);
  });

  it("拒絕失聯的節氣、原文或錯引急救", () => {
    for (const change of [
      (s: typeof seasons) => s.terms.pop(),
      (s: typeof seasons) => s.terms[0].topicIds.push("unknown"),
      (s: typeof seasons) => (s.passages.winter.quote = ""),
      (s: typeof seasons) => s.passages.summer.topicIds.push("heat"),
    ]) {
      const altered = structuredClone(seasons);
      change(altered);
      expect(() => verifyPrevention(book, altered)).toThrow(/預防|古文/);
    }
  });
});
