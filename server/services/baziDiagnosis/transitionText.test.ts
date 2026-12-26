import { expect, it } from "vitest";
import {
  buildBaziChart,
  getYearsContext,
  timingSignalsOf,
} from "../../../shared/bazi";
import { matchBaziRules } from "../../../shared/baziRules/matcher";
import type { BaziRuleTable } from "../../../shared/baziRules/types";
import { filterHitsForAudience } from "./hits";
import { timingCandidatesFromMatch, composeTimingPoints } from "./timingPoints";
import { timingPointBrief } from "./prompts";
import { acceptTimingPointTexts } from "./validate";

const cfg = {
  year: 1982,
  month: 2,
  day: 16,
  hour: 8,
  minute: 37,
  gender: "male" as const,
  trueSolarTime: false,
  timezoneOffsetMinutes: 480,
};
const c = buildBaziChart(cfg);
const table: BaziRuleTable = {
  version: "01",
  builtAt: "2026-12-26",
  rules: [
    {
      id: "synthetic-01",
      topic: "timing",
      eventTopic: "wealth",
      lineage: "main",
      sensitivity: "none",
      scope: "annual",
      conclusionZh: "交运证据核对",
      ruleZh: "交运核对",
      sourceIds: ["synthetic"],
      when: { pred: "timingSignal", args: { ids: ["luckTransition"] } },
      anchor: { target: { positions: ["year"], kind: "stem" } },
      trigger: { via: ["clash"] },
    },
  ],
};
it("交运所属流年与命盘公历年不同，信号、判据及候选证据同列", () => {
  const years = getYearsContext(c, { fromYear: 2016, toYear: 2018 });
  const result = matchBaziRules(table, c, years, ["wealth", "timing"]);
  const stamp = "按立春属 2017 流年，当地公历 2018-02-01 交入丙午运";
  expect(result.hits).toHaveLength(3);
  expect(result.timingCandidates?.length).toBeGreaterThan(0);
  for (const entry of [...result.hits, ...result.timingCandidates!])
    expect(entry.evidenceZh.join("")).toContain(stamp);
  for (const y of years) {
    const ev = timingSignalsOf(c, { year: y.year }).signals.filter(
      s => s.id === "luckTransition"
    );
    expect(ev).toHaveLength(1);
    expect(ev[0].evidenceZh).toContain(stamp);
    expect(ev[0].evidenceZh).not.toMatch(/UTC|\d\d:\d\d|1982/);
  }
});
it("当地半小时区和西时区按原交运时刻，不能强写北京时间", () => {
  for (const [day, hour, minute, offset, stamp] of [
    [16, 6, 7, 330, "当地公历 2018-02-01"],
    [15, 13, 37, -660, "当地公历 2018-01-31"],
  ] as const) {
    const b = buildBaziChart({
      ...cfg,
      day,
      hour,
      minute,
      timezoneOffsetMinutes: offset,
    });
    expect(
      timingSignalsOf(b, { year: 2017 }).signals.find(
        s => s.id === "luckTransition"
      )?.evidenceZh
    ).toContain(stamp);
  }
});
it("公历年一致、冬至与元旦、无时表不加时刻", () => {
  const b = buildBaziChart({ ...cfg, month: 3, day: 23 });
  expect(
    timingSignalsOf(b, { year: 2016 }).signals.find(
      s => s.id === "luckTransition"
    )?.evidenceZh
  ).toBe("交运当年（2016 年交入丁未运）");
  for (const yearBoundary of ["dongzhi", "gregorian"] as const)
    expect(
      timingSignalsOf(
        c,
        { year: 2018 },
        { timing: { yearBoundary } }
      ).signals.find(s => s.id === "luckTransition")?.evidenceZh
    ).toBe("交运当年（2018 年交入丙午运）");
  const old = buildBaziChart(cfg);
  old.luck.steps.forEach(s => (s.startLocal = ""));
  expect(
    timingSignalsOf(old, { year: 2018 }).signals.find(
      s => s.id === "luckTransition"
    )?.evidenceZh
  ).toBe("交运当年（2018 年交入丙午运，按公历年近似）");
});
it("交运日只供内部核实，成文证据保留年界与运柱，不改写应期日期", () => {
  const years = [2016, 2017, 2018];
  const result = matchBaziRules(
    table,
    c,
    getYearsContext(c, { fromYear: 2016, toYear: 2018 }),
    ["wealth", "timing"]
  );
  const { hits } = filterHitsForAudience(result.hits, false);
  const candidates = timingCandidatesFromMatch(result.timingCandidates, hits, {
    chart: c,
    topics: ["wealth"],
    includeAdminOnly: false,
    eventTopicOf: () => "wealth",
  });
  const points = composeTimingPoints({
    chart: c,
    years,
    topics: ["wealth"],
    includeAdminOnly: false,
    candidates,
  });
  const briefs = (points.wealth ?? []).map(timingPointBrief);
  expect(briefs).toHaveLength(3);
  const encoded = JSON.stringify({ hits, briefs });
  expect(encoded).not.toMatch(/UTC|\d{2}:\d{2}|1982|2018-02-01/);
  for (const brief of briefs) {
    expect(brief.reasonZh).toContain("立春前交入丙午运");
    expect(brief.reasonZh.length).toBeLessThanOrEqual(300);
  }
  expect(
    acceptTimingPointTexts(briefs, JSON.parse(encoded).briefs).rejected
  ).toEqual([]);
  const bad = {
    ...briefs[0],
    reasonZh: "2017 流年，当地公历 2018-02-01 交入丙午运",
  };
  expect(acceptTimingPointTexts(briefs, [bad]).rejected[0].reasonZh).toBe(
    "改写了年份"
  );
});
