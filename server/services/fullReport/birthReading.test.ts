import { bookSequence } from "./book/sequence";
import { factsFor } from "./chatFacts";
import { fromIssueDay } from "./issueRange";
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
      expect(y.birthReading?.natal.includes("核对商品利润")).toBe(
        method === "yinpan"
      );
      expect(y.birthReading?.natal).not.toContain("干六宫");
      expect(y.birthReading!.rows.length).toBe(y.phases.length);
      y.birthReading!.rows.forEach((r, i) => {
        expect(r.start).toBe(y.phases[i].start);
        expect(r.evidence).toContain(y.pillar[1]);
        expect(r.detail.length).toBeGreaterThan(15);
        expect(r.evidence).toMatch(/本人日干.+年干.+年支/);
        expect(r.detail.includes("化解建议")).toBe(method === "yinpan");
        if (method === "yinpan")
          expect(r.detail).toMatch(/^[^。]+。化解建议.+。/);
      });
      expect(JSON.stringify(y)).not.toMatch(
        /sourcePillars|utcMs|birthPan|lunarDay|reader-test-only|1991-08/
      );
    }
    const printed = renderBook(owner, withPan(method), lib, { issueDay });
    expect(printed.html).toContain(qimenLabels[method]);
    expect(printed.order[38]).toBe("birth-grid");
    const annual = printed.html
      .split('id="annual-actions"')[1]
      .split("</section>")[0];
    expect(annual.includes('class="br-annual br-yin"')).toBe(
      method === "yinpan"
    );
    if (method === "yinpan") {
      expect(annual).toMatch(
        /亥落乾六宫。偏凶，宜守。交接时逐项签收.+年支申在坤二宫（西南）空亡，核实仅逢空且无碍才在原方补。4月26日起庚落艮八宫。偏凶，宜守。先结清上一项任务.+当令庚在艮八宫（东北）击刑，核实对应物确实碍事才移出原方。/
      );
    } else {
      expect(annual).not.toMatch(/才在原方补|才移出原方|现场试转/);
    }
    expect(printed.html.match(/href="#birth-grid"/g)).toHaveLength(2);
    const gridPage = printed.html.split('id="birth-grid"')[1];
    expect(gridPage.match(/class="bg-cell/g)).toHaveLength(8);
    const board = gridPage
      .split('class="bg-board"')[1]
      .split('class="bg-key"')[0];
    expect(board).toContain('data-slot="5" class="bg-center"');
    expect(board).toContain('data-slot="6"');
    expect(board.match(/data-plane="sky"/g)).toHaveLength(8);
    expect(board.match(/data-plane="ground"/g)).toHaveLength(8);
    expect(board.match(/data-stem=/g)).toHaveLength(19);
    expect(board.match(/data-outer=/g) ?? []).toHaveLength(
      method === "yinpan" ? 8 : 0
    );
    expect(board).not.toMatch(
      /中五|乾六|干六|巽四|震三|坎一|离九|坤二|兑七|艮八/
    );
    expect(gridPage).not.toContain("干六");
    expect(gridPage.includes("核对商品利润")).toBe(method === "yinpan");
    if (method === "yinpan") {
      const birth = view.years[0].birthReading!;
      const text = birth.natal.split("\n")[1];
      expect(text).toContain("若有经营");
      expect(gridPage).toContain(text);
      expect(birth.natal).toContain("食神");
      const g = birth.grid!;
      const fund = g.cells.find(c => c.sky.includes("戊"))!.n;
      const sale = g.cells.find(c => c.door === "生")!.n;
      for (const year of view.years)
        for (const row of year.birthReading!.rows) {
          const n = row.palaces!.yearBranch;
          const touched = (v: number) => v === n || v + n === 10;
          expect(row.evidence.includes("若有经营")).toBe(
            touched(fund) || touched(sale)
          );
        }
    }
    expect(gridPage.includes("须到现场起局")).toBe(method === "yinpan");
    expect(gridPage).toContain(issueDay);
    expect(gridPage).toContain('data-personal-closing="yes"');
    const visible = fromIssueDay(report, issueDay);
    expect(bookSequence(visible)).toEqual(printed.order);
    const older = { ...visible, printedBirthPage: false };
    expect(bookSequence(older)).toEqual(bookSequence(old));
    expect(bookSequence({ ...visible, legacyPages: true })).toHaveLength(37);
    const ask = (
      d: typeof visible,
      year?: number,
      question = "怎么看当年的生时盘？"
    ) =>
      factsFor(
        {
          scope: "report",
          reference: { page: 39, year },
          requestId: "test-grid",
          conversationId: "test-grid",
          confirmedPoints: 0,
          question,
        },
        { report: d, points: 0 },
        true
      );
    expect(ask(older)).toEqual([]);
    expect(ask(older, undefined, "如何拆补移")).toEqual([]);
    expect(
      JSON.stringify(ask(visible, undefined, "如何拆补移")).includes("原物保留")
    ).toBe(method === "yinpan");
    const shift = JSON.stringify(ask(visible, undefined, "移星换斗怎么取？"));
    for (const part of [
      "白色滴水观音",
      "不必丢弃",
      "诸葛亮像",
      "先移开东北的电脑",
      "一盏灯或一只水晶球",
      "原物保留",
      "同向等步转",
    ]) {
      expect(shift.includes(part)).toBe(method === "yinpan");
    }
    expect(shift.includes("事情宫生本人宫")).toBe(method === "yinpan");
    expect(shift.includes("开取北、西、东北。景门中性，合事才取东、东南")).toBe(
      method === "yinpan"
    );
    expect(ask(older, undefined, "移星换斗怎么取？")).toEqual([]);
    expect(ask(visible)).toHaveLength(5);
    if (method === "yinpan") {
      const rows = view.years.find(y => y.year === 2028)!.birthReading!.rows;
      expect(rows).toHaveLength(2);
      expect(rows[0].detail).toMatch(
        /年支申在坤二宫（西南）空亡.+才考虑补.+原方.+新物/
      );
      expect(rows[1].detail).toMatch(
        /当令庚在艮八宫（东北）击刑.+才考虑拆.+拿出原方/
      );
      expect(rows[1].detail).not.toContain("才考虑补");
      const yearFacts = ask(visible, 2028);
      for (const row of rows) expect(yearFacts[0].text).toContain(row.detail);
    }
    const facts = ask(visible, 2027);
    expect(facts).toHaveLength(1);
    expect(facts[0].text).toContain(view.years[1].birthReading!.rows[0].start);
    expect(facts[0].text).toContain(qimenLabels[method]);
    expect(JSON.stringify(facts)).not.toMatch(
      /sourcePillars|birthPan|reader-test-only|1991-08|utcMs/
    );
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

it("学业和未成年读本不套用经营情境，旧单不补入新段落", async () => {
  const { birthPages } = await import("./book/birthGrid");
  const { birthReader } = await import("./engine/birthReading");
  const full = createFullReport(owner, withPan("yinpan"), lib);
  const first = full.annualPeriods[0].phases[0];
  const testYear = full.years[0];
  for (const extra of [
    { ageAtIssue: 13 },
    { editorial: { audience: "student" } },
  ] as const) {
    const reader = birthReader({ ...withPan("yinpan"), ...extra }, first)!;
    const b = reader(testYear, [first]);
    expect(b.natal).not.toContain("若有經營");
    expect(b.rows[0].evidence).not.toContain("若有經營");
  }
  for (const y of full.years)
    y.birthReading!.natal = y.birthReading!.natal.split("\n")[0];
  expect(birthPages(full)[0].body).not.toContain("若有經營");
});

it("童限月柱干支同看一次，交运当日切换，残表不能补作童限", async () => {
  const { auditEngine } = await import("./engine");
  const { buildCalendar } = await import("./engine/calendar");
  const chart = buildBaziChart({
    year: 2021,
    month: 8,
    day: 19,
    hour: 10,
    minute: 0,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: true,
  });
  const child = {
    ...input,
    pillars: Object.values(chart.pillars).map(p => p.ganzhi),
    luck: chart.luck.steps.map(l => ({
      step: l.step,
      start: l.startLocal.slice(0, 10),
      pillar: l.ganzhi,
    })),
  };
  expect(child.luck[0].start).toBe("2028-01-28");
  for (const luck of [
    [],
    child.luck.slice(1),
    child.luck.map(({ start, pillar }) => ({ start, pillar })),
    child.luck.map(l => ({
      ...l,
      start: String(+l.start.slice(0, 4) + 20) + l.start.slice(4),
    })),
  ])
    expect(() => buildCalendar({ ...child, luck })).toThrow();
  const { dailyRating } = await import("./engine/dailyRating");
  const audit = auditEngine(child, "basic");
  const cycle = audit.days.slice(0, 60).map(d => d.layers.day.balance);
  const ratings = audit.days
    .filter(d => d.date >= issueDay)
    .map(d => [d.date, dailyRating(cycle, d.layers, false).score]);
  const day = (date: string) => audit.days.find(d => d.date === date)!.layers;
  expect(day("2028-01-27").luck.external).toMatchObject({
    stem: "丙",
    branch: "申",
  });
  expect(day("2028-01-27").luck.external.only).toBeUndefined();
  expect(day("2028-01-28").luck.external).toMatchObject({
    stem: "丁",
    branch: "酉",
    only: "stem",
  });
  expect(day("2028-01-28").annual.external).toEqual(
    day("2028-01-27").annual.external
  );
  for (const method of qimenMethods) {
    const report = createFullReport(
      owner,
      { ...child, birthPan: { subjectId, seed: birthYinSeed(chart, method) } },
      lib
    );
    const view = interactiveView(report, { issueDay });
    const rows = view.years.flatMap(y => y.birthReading!.rows);
    expect(new Set(view.years.map(y => y.birthReading!.natal)).size).toBe(1);
    expect(JSON.stringify(view.years)).not.toContain("若有经营");
    expect(rows[0].detail).not.toMatch(/(.{7,}。).*\1/);
    expect(rows[0].evidence).toMatch(/月柱代运，丙落.+申落/);
    expect(rows.find(r => r.start === "2028-01-28")?.active).toBe("丁");
    expect(
      view.months.flatMap(m => m.days).map(d => [d.date, d.score])
    ).toEqual(ratings);
  }
});

it("通用年度页童限转首运，门迫兼空只列现场试转条件，无盘旧单不新增提示", () => {
  const c = buildBaziChart({
    year: 2026,
    month: 1,
    day: 2,
    hour: 2,
    minute: 0,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
  });
  const data = {
    ...input,
    ageAtIssue: 0,
    pillars: c.pillarNames.map(k => c.pillars[k].ganzhi),
    luck: c.luck.steps.map(l => ({
      step: l.step,
      start: l.startLocal.slice(0, 10),
      pillar: l.ganzhi,
    })),
  };
  const printed = renderBook(
    owner,
    { ...data, birthPan: { subjectId, seed: birthYinSeed(c) } },
    lib,
    { issueDay }
  );
  const year = printed.html
    .split('id="annual-actions"')[1]
    .split("</section>")[0]
    .replace(/<[^>]+>/g, "")
    .split("2027 丁未")[1]
    ?.split("2028 戊申")[0];
  expect(year).toMatch(
    /月柱代运.+3月14日起己落巽四宫.+年支未在坤二宫（西南）门迫，现场试转通过才另放，原物不动。/
  );
  expect(year).not.toContain("才在原方补");
  const oldBook = renderBook(owner, data, lib, { issueDay });
  expect(oldBook.order).not.toContain("birth-grid");
  expect(oldBook.html).not.toMatch(
    /class="br-annual br-yin"|才在原方补|才移出原方|现场试转/
  );
});
