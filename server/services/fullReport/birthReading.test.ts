import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildBaziChart, birthYinSeed } from "../../../shared/bazi";
import { qimenMethods, qimenLabels } from "../../../shared/qimenMethod";
import { checkLibraries } from "./dossier";
import { createFullReport } from "./report";
import { interactiveView } from "./interactive";
import { renderBook } from "./book";
import { purchaseSchema } from "../../../shared/fullReportOrder";
const read = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL("./" + name + "/" + name + ".json", import.meta.url),
      "utf8"
    )
  );
const lib = checkLibraries(read("seasons"), read("prevention"));
const subjectId = "reader-test-only";
const inputChart = buildBaziChart({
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
const input = {
  subjectId,
  pillars: Object.values(inputChart.pillars).map(p => p.ganzhi),
  luck: inputChart.luck.steps.map(l => ({
    start: l.startLocal.slice(0, 10),
    pillar: l.ganzhi,
  })),
  startMonth: "2026-12",
};
const owner = { subjectId, role: "user" as const };

const issueDay = "2026-12-26";
const withPan = (method: (typeof qimenMethods)[number]) => ({
  ...input,
  birthPan: { subjectId, seed: birthYinSeed(inputChart, method) },
});
const old = createFullReport(owner, input, lib);
it("基础五年按实际交运分段，旧档不推生时，不变动分数或服务期", () => {
  const oldView = interactiveView(old, { issueDay });
  expect(oldView.years.every(y => !y.birthReading)).toBe(true);
  for (const method of qimenMethods) {
    const report = createFullReport(owner, withPan(method), lib);
    const view = interactiveView(report, { issueDay });
    expect(view.years.length).toBe(oldView.years.length);
    expect(view.years.map(({ birthReading, ...rest }) => rest)).toEqual(
      oldView.years
    );
    expect(view.months.map(m => m.days.map(d => d.score))).toEqual(
      oldView.months.map(m => m.days.map(d => d.score))
    );
    expect(view.years[0].birthReading!.rows[0].start).toBe(issueDay);
    for (const y of view.years) {
      expect(y.birthReading?.natal).toContain(qimenLabels[method]);
      expect(y.birthReading!.rows.length).toBe(y.phases.length);
      y.birthReading!.rows.forEach((r, i) => {
        expect(r.start).toBe(y.phases[i].start);
        expect(r.evidence).toContain(y.pillar[1]);
        expect(r.detail.length).toBeGreaterThan(15);
      });
      expect(JSON.stringify(y)).not.toMatch(
        /sourcePillars|utcMs|birthPan|lunarDay|reader-test-only|1991-08/
      );
    }
    expect(
      renderBook(owner, withPan(method), lib, { issueDay }).html
    ).toContain(qimenLabels[method]);
  }
});
it("旧档、跨人、残缺分段、伪造排法不得静默重算", () => {
  expect(renderBook(owner, input, lib, { issueDay }).html).not.toContain(
    "道家阴盘奇门"
  );
  const bad = withPan("yinpan");
  bad.birthPan.subjectId = "foreign";
  expect(() => createFullReport(owner, bad, lib)).toThrow();
  const saved = JSON.parse(
    JSON.stringify(createFullReport(owner, withPan("chaibu"), lib))
  );
  const missing = structuredClone(saved);
  delete missing.years[2].birthReading;
  expect(() => interactiveView(missing, { issueDay })).toThrow();
  const mixed = structuredClone(saved);
  mixed.years[3].birthReading.natal = "置闰法";
  expect(() => interactiveView(mixed, { issueDay })).toThrow();
  saved.years[0].birthReading.rows[0].active = "错";
  expect(() => interactiveView(saved, { issueDay })).toThrow();
  const req = {
    requestId: "6aa76732-dd71-4f89-9681-f4ae5881929d",
    product: "book",
    confirmedPoints: 500,
    confirm: true,
    edition: "ordinary",
    profile: {
      gender: "female",
      bornInMainlandChina: true,
      birth: { year: 1991, month: 8, day: 19, hour: 10, minute: 0 },
    },
  };
  expect(purchaseSchema.parse(req)).toEqual(req);
  expect(
    purchaseSchema.safeParse({ ...req, qimenMethod: "unknown" }).success
  ).toBe(false);
});
it("长版范围独立授权，按交运年逐段显示，切换年不改出生盘", () => {
  const d = createFullReport(
    owner,
    withPan("zhirun"),
    lib,
    undefined,
    undefined,
    undefined,
    "extended"
  );
  expect(() => interactiveView(d)).toThrow();
  const years = interactiveView(d, {
    extendedAuthorized: true,
    issueDay,
  }).years;
  expect(years.some(y => y.birthReading!.rows.length > 1)).toBe(true);
  expect(new Set(years.map(y => y.birthReading!.natal)).size).toBe(1);
});
