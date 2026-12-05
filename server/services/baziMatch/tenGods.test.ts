import { describe, expect, it } from "vitest";
import { BAZI_MATCH_SAME_HEAVIEST_KEY } from "../../../shared/baziMatch";
import { SAMPLE_MATCH_RULES } from "./__fixtures__/rulesSample";
import { buildMatchChart } from "./index";
import { contrastCandidateKeys, contrastOf, pairKey, readTenGods, tenGodWeights } from "./tenGods";
import { FEMALE_A, MALE_B } from "./testCharts";

describe("十神读取", () => {
  it("日支坐下、透干（月、时在前）、分量最大，分正偏", () => {
    const r = readTenGods(buildMatchChart(MALE_B)); // 癸酉 戊午 辛酉 壬辰
    expect(r.dayBranch).toMatchObject({ tenGod: "比肩", positionZh: "日支酉" });
    expect(r.revealed.map((e) => `${e.positionZh}${e.tenGod}`)).toEqual(["月干戊正印", "时干壬伤官", "年干癸食神"]);
    expect(r.heaviest.map((e) => e.tenGod)).toEqual(["七杀"]);
    expect(r.list).toEqual(["比肩", "正印", "伤官", "食神", "七杀"]);
  });
  it("分量按地支本位分给藏干，本气为主", () => {
    const w = tenGodWeights(buildMatchChart(MALE_B));
    expect(w.七杀).toBe(35); // 午：丁 50×0.7
    expect(w.偏印).toBe(15);
    expect(w.正印).toBe(28.8); // 辰：戊 48×0.6
  });
});

describe("十神对照", () => {
  const a = { gender: "male" as const, read: readTenGods(buildMatchChart(MALE_B)) };
  const b = { gender: "female" as const, read: readTenGods(buildMatchChart(FEMALE_A)) };
  it("通用鍵按固定顺序排，分男女鍵女方在前", () => {
    expect(pairKey("七杀", "比肩")).toBe("比肩|七杀");
    const keys = contrastCandidateKeys(a, b);
    expect(keys).toContain("比肩|正印");
    expect(keys).toContain("female:正印|male:比肩");
    expect(keys).not.toContain("male:比肩|female:正印");
  });
  it("只保留资料档里有文字的鍵", () => {
    const c = contrastOf(a, b, SAMPLE_MATCH_RULES);
    expect(c.clashKeys).toEqual(["比肩|正印"]);
    expect(c.complementKeys).toEqual(["female:正印|male:比肩"]);
  });
  it("两盘分量最大的十神相同时给特殊鍵", () => {
    expect(contrastCandidateKeys(a, a)).toContain(BAZI_MATCH_SAME_HEAVIEST_KEY);
    expect(contrastCandidateKeys(a, b)).not.toContain(BAZI_MATCH_SAME_HEAVIEST_KEY);
  });
});
