import { annualCare } from "../engine/annualCare";
import { factsFor } from "../chatFacts";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { buildBaziChart } from "../../../../shared/bazi";
import { checkLibraries } from "../dossier";
import { createFullReport } from "../report";
import { screening, careNotes } from "../personalCare";
import { briefHealth } from "./briefHealth";
import { seasonKitchen } from "./seasonKitchen";
import { pageHtml } from "./page";

const data = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL("../" + name + "/" + name + ".json", import.meta.url),
      "utf8"
    )
  );
const libraries = checkLibraries(data("seasons"), data("prevention"));
function report(day: number) {
  const chart = buildBaziChart({
    year: 1991,
    month: 8,
    day,
    hour: 10,
    minute: 0,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
  });
  const subjectId = "health-guide-test";
  return createFullReport(
    { subjectId, role: "user" },
    {
      subjectId,
      pillars: Object.values(chart.pillars).map(p => p.ganzhi),
      luck: chart.luck.steps.map(s => ({
        start: s.startLocal.slice(0, 10),
        pillar: s.ganzhi,
      })),
      startMonth: "2026-12",
      ageAtIssue: 35,
    },
    libraries
  );
}
it("按個人歲運逐年列出生活提醒，篩查獨立於命盤", () => {
  const first = report(19),
    second = report(20);
  const a = annualCare(first),
    b = annualCare(second);
  expect(a).toHaveLength(5);
  expect(a.map(x => x.relation)).not.toEqual(b.map(x => x.relation));
  expect(a.map(x => x.action)).not.toEqual(b.map(x => x.action));
  for (const row of a) {
    expect(row.start).toBe(
      first.annualPeriods.find(p => p.year === row.year)?.start
    );
    expect(briefHealth(first)[0].body).toContain(row.action);
  }
  const last = a.at(-1)!;
  const facts = factsFor(
    {
      scope: "report",
      reference: { page: 37, year: last.year },
      question: "流年調養",
    } as Parameters<typeof factsFor>[0],
    { report: first, points: 0 },
    false
  );
  expect(facts.map(f => f.sources[0].id)).toEqual(["care-" + last.year]);
  const page = briefHealth(first)[0];
  const html = pageHtml(page, 37, "zh-Hant", true);
  expect(html).not.toMatch(
    /疾病舉例|乙型肝炎|胃潰瘍|心肌梗塞|肺病|腎結石|《|NHS|USPSTF/
  );
  expect(html).toContain("三至五年");
  expect(html).toContain('href="#m-2026-12">第13頁');
  expect(html).toContain('href="#annual-actions">第11頁');
  expect(html).toContain('href="#alerts">第38頁');
  expect(html).not.toMatch(/出書時|民俗參考|不保證|第12頁|https:/);
  const notes = careNotes(first);
  expect(notes.food).not.toContain("頁");
  for (const t of first.months[0].terms) {
    const k = seasonKitchen(
      t.plan.name,
      0,
      first.kitchen,
      first.menuStyle,
      first.taste
    );
    expect(k.reason.length).toBeGreaterThan(4);
    expect(notes.reasons).toContain(k.reason);
    expect(html).toContain(k.dish);
  }
  expect(pageHtml(page, 37, "zh-Hans", true)).toContain("逐年调养");
});
it("篩查按年齡區分續查與停止例行篩查，症狀仍需就醫", () => {
  expect(screening(85)[1]).toContain("個別商議");
  expect(screening(86)[1]).toContain("不再例行篩查");
  expect(screening(86)[1]).toContain("就醫");
});
