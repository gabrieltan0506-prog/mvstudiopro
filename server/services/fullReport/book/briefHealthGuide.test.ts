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
function report(
  day: number,
  startMonth = "2026-12",
  birth = { year: 1991, month: 8, hour: 10, minute: 0 }
) {
  const chart = buildBaziChart({
    ...birth,
    day,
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
      startMonth,
      ageAtIssue: Number(startMonth.slice(0, 4)) - birth.year,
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

it("提前看同一干并非正式交运，跨年表及对应页引用须分清", () => {
  const d = report(19, "2027-12", {
    year: 1993,
    month: 2,
    hour: 6,
    minute: 17,
  });
  const [first, next] = d.annualPeriods[0].phases;
  expect(first).toMatchObject({ early: true, active: "戊" });
  expect(next).toMatchObject({
    start: "2028-01-05",
    early: false,
    active: "戊",
  });
  const year = annualCare(d)[0];
  expect.soft(year.phase).toBe("01/05 正式交運，仍看戊");
  const text = briefHealth(d)[0].body.replace(/<[^>]+>/g, "");
  expect.soft(text).toMatch(/2027\/12\/07 起.{0,16}提前看戊/);
  expect.soft(text).toMatch(/2028\/01\/05 起.{0,16}戊運段/);
  const facts = factsFor(
    {
      scope: "report",
      reference: { page: 37, year: year.year },
      question: "流年調養",
    } as Parameters<typeof factsFor>[0],
    { report: d, points: 0 },
    false
  );
  expect
    .soft(facts[0].text)
    .toMatch(/2027-12-07 起，提前看戊.*2028-01-05 起，传统取象/);
});
