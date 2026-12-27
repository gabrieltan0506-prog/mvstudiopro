import { buildBaziChart } from "../../../../shared/bazi";
import { buildEngine, buildReaderEngine } from "./index";
import { expect, it } from "vitest";
import { observe } from "./indicators";
import { natalOf } from "./structure";
import { wealthConstraint } from "./wealthConstraint";

const chart = natalOf(["癸酉", "乙丑", "丁酉", "丙午"]);

it("制运庚与同庚合印并见只作一项提示，不改原分", () => {
  const luck = observe(chart, "luck", "庚辰", [], "庚");
  const before = structuredClone(luck);
  expect(wealthConstraint(chart, luck)).toBe(true);
  expect(luck.vector.money).toBe(1);
  expect(luck).toEqual(before);
  expect(wealthConstraint(chart, { ...luck, hits: [] })).toBe(true);
});

it("不借流年流月、运支或首运前的月柱作运庚", () => {
  for (const other of [
    observe(chart, "annual", "庚辰"),
    observe(chart, "monthFlow", "庚辰"),
    observe(chart, "luck", "庚辰", [], "辰"),
    observe(chart, "luck", "辛巳", [], "辛"),
    observe(chart, "luck", "乙丑", [], "乙丑"),
  ])
    expect(wealthConstraint(chart, other)).toBe(false);
});

it("只有年运背景的乙，不当原局明印，庚克甲另论", () => {
  const noYi = natalOf(["癸酉", "甲子", "丁亥", "丙午"]);
  const annual = observe(noYi, "annual", "乙卯");
  const luck = observe(noYi, "luck", "庚辰", [annual.external], "庚");
  expect(luck.vector.money).toBe(1);
  expect(wealthConstraint(noYi, luck)).toBe(false);
});

it.each([
  ["癸酉 乙丑 丙申 癸巳", true],
  ["癸酉 乙丑 丁酉 乙巳", true],
  ["癸酉 乙丑 戊戌 丁巳", false],
  ["癸酉 乙丑 乙未 辛巳", false],
  ["癸酉 乙丑 庚子 辛巳", false],
] as const)("同见乙庚须核明印、财和出手人 %s", (pillars, expected) => {
  const natal = natalOf(pillars.split(" "));
  const luck = observe(natal, "luck", "庚辰", [], "庚");
  expect(wealthConstraint(natal, luck)).toBe(expected);
});

// 与童限测试同一合成盘。闰日交首运，五年后换到运支。
const sample = buildBaziChart({
  year: 2018,
  month: 9,
  day: 12,
  hour: 10,
  minute: 0,
  gender: "female",
  timezoneOffsetMinutes: 480,
  trueSolarTime: false,
  autoChinaDst: true,
});
const owner = {
  subjectId: "fictional-wealth",
  pillars: Object.values(sample.pillars).map(p => p.ganzhi),
  luck: sample.luck.steps.map(s => ({
    start: s.startLocal.slice(0, 10),
    pillar: s.ganzhi,
    step: s.step,
  })),
};
const input = { ...owner, startMonth: "2019-05", locale: "zh-Hant" as const };
const note = "財路受牽制。進帳不等於結餘。";
it("自动年、月按实际当令段提示，不遮盖月内收支并见或改动原分", () => {
  const book = buildEngine(input);
  const y = (year: number) => book.years.find(v => v.year === year)!;
  const m = (id: string) => book.months.find(v => v.id === id)!;
  expect(y(2019).wealth).not.toContain(note);
  expect(y(2020).wealth).toContain("僅庚當令時");
  expect(y(2021).wealth).toContain(note);
  expect(y(2021).money).toEqual({ level: 1, label: "核對結餘" });
  expect(y(2025).money.label).toBe("核實支出");
  expect(m("2020-01").tendency).not.toContain(note);
  expect(m("2020-02").phases.map(p => p.active)).toEqual(["辛酉", "庚"]);
  expect(m("2020-02").tendency).toContain("僅庚當令時");
  expect(m("2020-02").money.label).toBe("核對結餘");
  expect(m("2020-09").money.label).toBe("收支並看");
  expect(m("2020-09").tendency).toContain("留不住");
  expect(m("2020-09").tendency).not.toContain(note);
  expect(m("2025-02").tendency).toContain("僅庚當令時");
  expect(m("2025-03").tendency).not.toContain(note);
  const action = buildReaderEngine(input);
  expect(action.months.some(r => r.tendency.includes(note))).toBe(false);
  expect(action.years.some(r => r.wealth.includes(note))).toBe(false);
  for (const row of action.years) expect(row.money).toEqual(y(row.year).money);
  for (const row of action.months) {
    const original = m(row.id);
    expect(row.money).toEqual(original.money);
    expect(row.days.map(d => d.score)).toEqual(original.days.map(d => d.score));
  }
});
it("学生无年度补注时不带财路提醒，另有审定稿时逐句保留", () => {
  const original = buildReaderEngine(input);
  const months = original.months.map(m => ({ ...m, tendency: "先核實收支。" }));
  const student = buildEngine(
    { ...input, editorial: { ...owner, months, audience: "student" } },
    "basic"
  );
  expect(
    student.years.every(
      y => !y.wealth.includes(note) && y.money.label !== "核對結餘"
    )
  ).toBe(true);
  const years = original.years.map(y => ({ ...y, wealth: "年度審定稿。" }));
  const custom = buildEngine(
    { ...input, editorial: { ...owner, months, years } },
    "basic"
  );
  expect(custom.months.every(m => m.tendency === "先核實收支。")).toBe(true);
  expect(custom.years.every(y => y.wealth === "年度審定稿。")).toBe(true);
});

it("成人简版交运前后与长版同一收支标签，月页与会员页不透出合印原理", async () => {
  const { prepareBook } = await import("../book");
  const { libraries } = await import("../issue");
  const { interactiveView } = await import("../interactive");
  const c = buildBaziChart({
    year: 1977,
    month: 6,
    day: 19,
    hour: 10,
    minute: 0,
    gender: "female",
    trueSolarTime: false,
    autoChinaDst: false,
    splitZiHour: true,
  });
  const subjectId = "test-wealth-reader";
  const { report, html } = prepareBook(
    { subjectId, role: "user" },
    {
      subjectId,
      ageAtIssue: 35,
      startMonth: "2013-02",
      pillars: Object.values(c.pillars).map(p => p.ganzhi),
      luck: c.luck.steps.map(s => ({
        step: s.step,
        start: s.startLocal.slice(0, 10),
        pillar: s.ganzhi,
      })),
    },
    libraries(),
    { scope: "basic" }
  );
  const view = interactiveView(report);
  expect(view.years[1].money).toEqual({ label: "核对结余", level: 1 });
  expect(view.months[4].money.label).not.toBe("核对结余");
  expect(view.months[5].money).toEqual({ label: "核对结余", level: 1 });
  const page = html.split('id="m-2013-07"')[1].split("</section>")[0];
  expect(page).toContain("核对结余");
  expect(page).not.toMatch(/庚合乙印|财路受牵制/);
});
