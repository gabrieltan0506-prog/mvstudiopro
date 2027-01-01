import { expect, it } from "vitest";
import {
  buildBaziChart,
  getYearsContext,
  timingSignalsOf,
} from "../../../shared/bazi";
import { currentLuck } from "../../../shared/baziRules/predicates";
import { activeLuckOf, luckPeriodsOf } from "./input";
import { externalRelationLinesZh } from "./structure";
import { createSignalSet } from "./timingSignalSet";

for (const [month, day, year, pillar] of [
  [2, 16, 2017, "丙午"],
  [3, 23, 2016, "丁未"],
] as const) {
  it(year + "年延续进气不重复发信号，交运前后同一干的关系仍适用", () => {
    const b = buildBaziChart({
      year: 1982,
      month,
      day,
      gender: "male",
      hour: 8,
      minute: 37,
      timezoneOffsetMinutes: 480,
      trueSolarTime: false,
    });
    const ys = getYearsContext(b, { fromYear: year - 1, toYear: year + 1 });
    const periods = luckPeriodsOf(b, ys, {}),
      set = createSignalSet(b);
    for (const y of ys) {
      const ev = timingSignalsOf(b, { year: y.year }).signals.filter(
        s => s.id === "luckTransition"
      );
      expect(ev).toHaveLength(1);
      expect(!!ev[0].earlyEntry).toBe(y.year === year - 1);
      expect(
        set.forTopic("wealth", y.year).filter(s => s.id === "luckTransition")
      ).toHaveLength(1);
      expect(currentLuck(y)?.ganzhi).toBe(pillar);
      expect(activeLuckOf(y)?.ganzhi).toBe(pillar);
      expect(periods.get(y.year)).toMatchObject({
        luckGanzhi: pillar,
        half: "stem",
        uncertain: false,
      });
    }
    expect(ys[1].luckSegments).toHaveLength(2);
    const lines = externalRelationLinesZh(ys[1]).filter(s =>
      s.includes("大运干" + pillar[0])
    );
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join("。")).not.toContain("当令：至");
  });
}
