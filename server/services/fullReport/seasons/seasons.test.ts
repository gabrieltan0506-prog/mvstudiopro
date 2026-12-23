import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { toSimplifiedChinese } from "../../simplifiedChinese";
import { periodFrom } from "../period";
import { verifySeasons, type SeasonsData } from "./verify";

const fromDisk = (): SeasonsData =>
  JSON.parse(readFileSync(new URL("./seasons.json", import.meta.url), "utf8"));
describe("二十四節氣與典籍來源", () => {
  it("逐條對讀香港天文台表一，核繁簡體、題目及出處", () => {
    const data = verifySeasons(fromDisk());
    const names =
      "春分 清明 穀雨 立夏 小滿 芒種 夏至 小暑 大暑 立秋 處暑 白露 秋分 寒露 霜降 立冬 小雪 大雪 冬至 小寒 大寒 立春 雨水 驚蟄".split(
        " "
      );
    const used = new Set<string>();
    for (const t of data.terms) {
      expect(names[t.longitude / 15]).toBe(t.name);
      expect(toSimplifiedChinese(t.name)).toBe(t.nameCN);
      expect(t.topicIds).toEqual(
        expect.arrayContaining(["diet", "sleep", "activity", "stress"])
      );
      for (const key of t.sourceIds) used.add(key);
    }
    expect(Array.from(used).sort()).toEqual(Object.keys(data.sources).sort());
    expect(data.passages.routine.quote).toBe("食飲有節，起居有常，不妄作勞");
    for (const p of Object.values(data.passages)) {
      expect(data.sources[p.sourceId].title).toContain(p.chapter);
      expect(data.sources[p.corroborationId].publisher).toBe(
        "北京市中醫藥管理局"
      );
    }
  });
  it("把七十三流月的每個節與中氣接回唯一一筆生活安排", () => {
    const data = verifySeasons(fromDisk());
    const pairs = periodFrom("2026-12").flatMap(m => m.terms);
    expect(pairs).toHaveLength(146);
    for (const pair of pairs) {
      expect(
        data.terms.filter(
          t => t.longitude === pair.longitude && t.nameCN === pair.name
        )
      ).toHaveLength(1);
    }
  });
  it("讀者的修改不會污染下一份資料，物件順序不改變內容", () => {
    const raw = fromDisk();
    const first = verifySeasons(raw);
    first.terms[0].sleep = "改寫";
    raw.sources = Object.fromEntries(Object.entries(raw.sources).reverse());
    expect(verifySeasons(raw).terms[0].sleep).not.toBe("改寫");
  });
  const invalid: Record<string, (d: SeasonsData) => void> = {
    缺一節: d => d.terms.pop(),
    節氣重複: d => (d.terms[1] = d.terms[0]),
    跨季引用: d => (d.terms[7].passageId = "autumn"),
    錯誤黃經: d => (d.terms[3].longitude = 345),
    時令重複: d => d.terms.reverse(),
    缺少例外: d => (d.terms[5].exception = " "),
    省略求助提示: d => (d.terms[11].exception = "按天氣增減衣物。"),
    立冬挪用熱天限水指引: d => d.terms[18].sourceIds.push("fluidLimit"),
    大暑急救缺證: d => d.terms[11].sourceIds.pop(),
    來源不存在: d => delete d.sources.suwen1,
    改寫出處: d => (d.sources.diet.url = d.sources.sleep.url),
    來源夾帶帳號: d => (d.sources.hko.url = "https://test@example.invalid/"),
    空白查核日: d => (d.sources.hko.checkedAt = ""),
    變更引文語序: d => (d.passages.routine.quote = "飲食有節"),
    私密欄位: d => Object.assign(d.terms[0], { owner: "test" }),
  };
  for (const [name, change] of Object.entries(invalid)) {
    it("阻止" + name, () => {
      const d = fromDisk();
      change(d);
      expect(() => verifySeasons(d)).toThrow();
    });
  }
});
