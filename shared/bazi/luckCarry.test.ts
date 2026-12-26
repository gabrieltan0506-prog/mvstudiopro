import { describe, expect, it } from "vitest";
import { buildBaziChart, getYearsContext } from "./chart";
import { getMonthsContext } from "./months";
import { getAnnualSpans, luckEarlyEntryOf, luckHalfOf } from "./timing";
import { currentLuck } from "../baziRules/predicates";
import { getBirthQimenYears } from "./qimenYears";

const plan = (month: number, day: number) =>
  buildBaziChart({
    year: 1982,
    month,
    day,
    hour: 8,
    minute: 37,
    gender: "male",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
  });

describe("非首步进气延至实际交运", () => {
  for (const [m, d, year, cut, expected, by, token, months] of [
    [2, 16, 2017, "2018-02-01 18:37:00", "丙午", "stem", "丙", 12],
    [3, 23, 2016, "2016-08-03 14:37:00", "丁未", "branch", "未", 6],
  ] as const) {
    it(cut + " 前后实交事实独立，命中当令字不倒退", () => {
      const b = plan(m, d);
      const [span] = getAnnualSpans(b, { year });
      const trigger = { by, char: token };
      expect(luckEarlyEntryOf(b, year - 1)).toMatchObject({
        ...trigger,
        step: 4,
      });
      expect(luckEarlyEntryOf(b, year)).toBeNull();
      expect(span.transition?.from?.step).toBe(3);
      expect(span.transition?.at?.beijingTime).toBe(cut);
      expect(span.transition?.to.step).toBe(4);
      const t = span.transition!.at!.utcMs;
      for (const ms of [span.start.utcMs - 1, span.start.utcMs, t - 1, t]) {
        const point = luckHalfOf(b, { utcMs: ms });
        expect(point.luck?.step).toBe(4);
        expect(point.segments[0].earlyEntry).toEqual(
          ms < t ? trigger : undefined
        );
      }
      const [annual] = getYearsContext(b, { year });
      const rows = getMonthsContext(b, year);
      expect(annual.luck?.step).toBe(3);
      expect(annual.luckAfterTransition?.step).toBe(
        year === 2017 ? undefined : 4
      );
      expect(rows[months - 1].luckAfterTransition?.step).toBe(4);
      for (const row of [annual, ...rows]) {
        expect(currentLuck(row)?.ganzhi).toBe(expected);
        expect(row.luckParts).toEqual(["stem"]);
        expect(row.luckLayers).toEqual([
          {
            position: "luck",
            stem: expected[0],
            branch: expected[1],
            only: "stem",
          },
        ]);
      }
      const q = getBirthQimenYears(b, { year }).years[0].segments;
      expect(q.map(s => [s.from, s.to, s.luck?.step, s.earlyEntry])).toEqual(
        annual.luckSegments.map(s => [s.from, s.to, s.luck?.step, s.earlyEntry])
      );
      expect(q[0].to).toBe(cut);
      expect(q[1].from).toBe(cut);
      expect(q.map(s => s.readings[0].luck?.symbol)).toEqual([
        expected[0],
        expected[0],
      ]);
    });
  }
});
