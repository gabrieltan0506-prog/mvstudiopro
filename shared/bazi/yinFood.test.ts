/**
 * 伤官配印 / 枭神夺食。夹具为自编四柱（虚构）：
 * H（男）丙戌 甲午 戊寅 丁巳，日主戊：年柱丙戌自合（丙偏印合戌中辛伤官，化水 = 财）；原局有官杀（甲、寅），不见财——伤官配印（合则有情）。
 * K（男）壬辰 丙午 甲辰 丙寅，日主甲：年干壬（偏印）与月干丙（食神）相邻，壬制丙；原局有财（辰中戊、寅中戊），不见官杀——枭神夺食。
 */
import { describe, expect, it } from "vitest";
import { chartOf } from "../baziRules/testChart";
import { judgeYinFood, yinFoodOf } from "./yinFood";
import { buildNatalStructure } from "../../server/services/baziDiagnosis/structure";
import { buildWorkingsRoute } from "../baziWorkingsRoute";

const H = chartOf(["丙戌", "甲午", "戊寅", "丁巳"], "male");
const K = chartOf(["壬辰", "丙午", "甲辰", "丙寅"], "male");

describe("伤官配印 / 枭神夺食", () => {
  it("印以自合合住伤官、伤官起坏作用（有官杀、无财）：伤官配印，合则有情，附依据", () => {
    const cs = yinFoodOf(H);
    const c = cs.find((x) => x.via === "selfCombine")!;
    expect(c.how).toBe("合");
    expect(c.yin).toMatchObject({ position: "year", stem: "丙", tenGod: "偏印", hidden: false });
    expect(c.food).toMatchObject({ position: "year", stem: "辛", tenGod: "伤官", hidden: true });
    expect(c.verdict).toBe("伤官配印");
    expect(c.reasonZh).toBe("年干丙（偏印）合戌中辛（伤官）：原局有官杀、没有财让它生，食伤要去克官（起坏作用）——伤官配印（合则有情）；同柱自合只讲贵气（学问、谈吐、名声），不作财路");
  });

  it("印制正在生财的食神：枭神夺食", () => {
    const c = yinFoodOf(K).find((x) => x.how === "制")!;
    expect(c.yin).toMatchObject({ position: "year", stem: "壬", tenGod: "偏印" });
    expect(c.food).toMatchObject({ position: "month", stem: "丙", tenGod: "食神" });
    expect(c.verdict).toBe("枭神夺食");
  });

  it("财、官杀都不见：待判", () => {
    const r2 = judgeYinFood({ year: "丙午", month: "辛酉", day: "戊午", hour: "丁巳" }, [{ via: "stemCombine", positions: ["year", "month"], stems: ["丙", "辛"] }]);
    expect(r2[0]!.verdict).toBe("待判");
  });

  it("路线图：自合那条合线标「伤官配印」；印制食伤另画一条克线标「枭神夺食」", () => {
    const rh = buildWorkingsRoute({ year: "丙戌", month: "甲午", day: "戊寅", hour: "丁巳" }, buildNatalStructure(H), null);
    expect(rh.edges.find((e) => e.source === "selfCombine")!.labelZh).toBe("丙戌自合 · 印合伤官 · 伤官配印");
    const rk = buildWorkingsRoute({ year: "壬辰", month: "丙午", day: "甲辰", hour: "丙寅" }, buildNatalStructure(K), null);
    const ke = rk.edges.find((e) => e.source === "yinFood")!;
    expect(ke.kind).toBe("ke");
    expect(ke.labelZh).toBe("壬制丙 · 枭神夺食");
  });
});
