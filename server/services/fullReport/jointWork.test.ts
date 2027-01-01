import { buildReaderEngine } from "./engine";
import { expect, it } from "vitest";
import { buildBaziChart } from "../../../shared/bazi/chart";
import { getBirthQimenYears } from "../../../shared/bazi/qimenYears";
import { birthYinSeed } from "../../../shared/bazi/yinBirth";
import { replayPan } from "../../../shared/bazi/yinPan";
import { birthReader, shortBirthNote } from "./engine/birthReading";
import { annualPeriodsOf, buildCalendar } from "./engine/calendar";
import { jointWork } from "./engine/jointWork";

function sample(
  year: number,
  month: number,
  day: number,
  hour: number,
  gender: "male" | "female"
) {
  return buildBaziChart({
    year,
    month,
    day,
    hour,
    gender,
    minute: 30,
    trueSolarTime: false,
    autoChinaDst: false,
    splitZiHour: true,
  });
}

const example = sample(1982, 3, 3, 4, "male");

it.each([
  ["同字同一压力，转由运支当令后不能沿用", example, 2038, [true, false]],
  ["运年不同财星制同一明印", sample(1988, 5, 26, 16, "male"), 2055, [true]],
  ["进气有同源依据", sample(1985, 4, 1, 10, "female"), 2035, [true]],
  ["只有流年作用", example, 2028, [false, false]],
  ["只有八字提示", example, 2048, [false, false]],
  ["平台得助", sample(1981, 2, 2, 3, "female"), 2025, [false, false]],
  ["本人和岗位同宫", sample(1987, 7, 19, 20, "male"), 2023, [false]],
  ["平台助阻同见", sample(1986, 2, 8, 6, "female"), 2016, [false]],
] as const)("%s", (_label, b, year, expected) => {
  const {
    pan,
    years: [y],
  } = getBirthQimenYears(b, { fromYear: year, toYear: year });
  const pillars = b.pillarNames.map(k => b.pillars[k].ganzhi);
  expect(
    y.segments.map(s =>
      jointWork(
        pillars,
        pan,
        y.annual,
        s.luck!.ganzhi,
        s.luck![s.half as "branch" | "stem"],
        !!s.earlyEntry
      )
    )
  ).toEqual(expected);
});

it("只认同源的阴盘与单个当令干，拒绝异盘和缺证", () => {
  const query = { fromYear: 2038, toYear: 2038 };
  const { pan } = getBirthQimenYears(example, query);
  const p = pan.pillars;
  expect(jointWork(p, pan, "戊午", "戊申", "戊", false)).toBe(true);
  for (const method of ["zhirun", "chaibu"] as const) {
    const other = getBirthQimenYears(example, query, method).pan;
    expect(jointWork(p, other, "戊午", "戊申", "戊", false)).toBe(false);
  }
  expect(() => replayPan(pan, pan.ju)).toThrow(/生时原盘/);
  const question = { ...pan, purpose: "question" };
  expect(jointWork(p, question, "戊午", "戊申", "戊", false)).toBe(false);
  const altered = { ...pan, manual: true };
  expect(jointWork(p, altered, "戊午", "戊申", "戊", false)).toBe(false);
  expect(
    jointWork([...p.slice(0, 3), "己卯"], pan, "戊午", "戊申", "戊", false)
  ).toBe(false);
  for (const [year, luck, active] of [
    ["戊午", "戊申", "戊申"],
    ["戊午", "戊申", "申"],
    ["戊午", "戊申", "己"],
    ["戊午", "戊申", ""],
    ["戊午", "戊酉", "戊"],
    ["戊未", "戊申", "戊"],
  ])
    expect(jointWork(p, pan, year, luck, active, false)).toBe(false);
});

it("命书只在同向的岗位运段写提示，短评不跨运段或挪用收支、家事", () => {
  const seed = birthYinSeed(example, "yinpan");
  const subjectId = "joint-work-test";
  const calendar = buildCalendar(
    {
      startMonth: "2038-02",
      pillars: seed.sourcePillars,
      luck: example.luck.steps.map(s => ({
        step: s.step,
        start: s.startLocal.slice(0, 10),
        pillar: s.ganzhi,
      })),
    },
    "basic"
  );
  const [{ phases }] = annualPeriodsOf(calendar);
  expect(phases.map(p => [p.start, p.active])).toEqual([
    ["2038-02-04", "戊"],
    ["2038-03-10", "申"],
  ]);
  const read = birthReader(
    { subjectId, pillars: seed.sourcePillars, birthPan: { subjectId, seed } },
    phases[0],
    new Set(phases.map(p => p.start))
  )!;
  // 固定同一命盘、同一年度，只切换传入的八字分项方向。
  const compare = (work: number, money = 0, home = 0) =>
    read(
      {
        pillar: calendar[0].yearPillar,
        work: { level: work },
        money: { level: money },
        home: { level: home },
      },
      phases
    );
  const target = /[岗崗]位交接/;
  const forbidden = /[岗崗]位|化解建[议議]|偏吉|偏凶|宜[进進]|宜守|[运運]有助/;
  // 只有全年方向，未提供同段依据时不能写共同判断。
  const unconfirmed = birthReader(
    { subjectId, pillars: seed.sourcePillars, birthPan: { subjectId, seed } },
    phases[0]
  )!(
    {
      pillar: calendar[0].yearPillar,
      work: { level: -1 },
      money: { level: 0 },
      home: { level: 0 },
    },
    phases
  );
  expect(unconfirmed.rows.map(row => row.short)).toEqual([
    "",
    "先確認審批與代辦人。",
  ]);
  expect(shortBirthNote(unconfirmed)).not.toMatch(forbidden);
  const hit = compare(-1);
  const [first, next] = hit.rows;
  expect(first.detail).toMatch(target);
  expect(first.short).toMatch(target);
  expect(shortBirthNote(hit)).toMatch(/[岗崗]位交接.*3月10日起申落/);
  expect(next.short).toBe("先確認審批與代辦人。");
  expect(next.detail).toMatch(/年干戊.*年支午/);
  expect(next.detail + next.short).not.toMatch(forbidden);
  expect(shortBirthNote({ ...hit, rows: [next] })).not.toMatch(forbidden);
  for (const miss of [
    compare(1),
    compare(0),
    compare(0, -1),
    compare(0, 0, -1),
  ]) {
    expect(miss.rows.map(r => r.palaces)).toEqual(hit.rows.map(r => r.palaces));
    expect(miss.rows.map(r => r.evidence)).toEqual(
      hit.rows.map(r => r.evidence)
    );
    expect(miss.rows).toHaveLength(2);
    for (const r of miss.rows) {
      expect(r.short).toBe(r.active === "申" ? "先確認審批與代辦人。" : "");
      expect(r.detail).toMatch(/年干戊.*年支午/);
      expect(r.evidence).toContain(r.active);
      expect(r.evidence).toContain("午");
      expect(r.evidence + r.detail + r.short).not.toMatch(forbidden);
    }
    expect(shortBirthNote(miss)).toMatch(/戊落.*3月10日起申落/);
    expect(shortBirthNote(miss)).not.toMatch(forbidden);
  }
});

it.each([
  [sample(1966, 12, 20, 6, "male"), 2037, ["丁", "未"], [false, false]],
  [sample(1987, 2, 2, 5, "male"), 2037, ["午", "丁"], [false, false]],
  [sample(2000, 9, 1, 0, "male"), 2027, ["丁", "亥"], [true, false]],
] as const)(
  "全年工作承压时也不得借另一段的工作项 %#",
  (b, year, active, expected) => {
    const seed = birthYinSeed(b, "yinpan");
    const subjectId = "phase-work-test";
    const result = buildReaderEngine({
      subjectId,
      pillars: seed.sourcePillars,
      birthPan: { subjectId, seed },
      startMonth: year + "-02",
      luck: b.luck.steps.map(s => ({
        step: s.step,
        start: s.startLocal.slice(0, 10),
        pillar: s.ganzhi,
      })),
    });
    const y = result.years[0],
      data = y.birthReading!;
    expect(y.work.level).toBe(-1);
    expect(data.rows.map(r => r.active)).toEqual(active);
    const target = /[岗崗]位交接/;
    expect(data.rows.map(r => target.test(r.detail))).toEqual(expected);
    expect(data.rows.map(r => target.test(r.short))).toEqual(expected);
    expect(target.test(shortBirthNote(data))).toBe(expected.some(Boolean));
  }
);

it("资金与岗位同宫受生时，长短文区分援助、借款与营业回款", () => {
  const c = sample(1981, 3, 20, 16, "male");
  const seed = birthYinSeed(c, "yinpan");
  const subjectId = "test-fund";
  const input = {
    subjectId,
    pillars: seed.sourcePillars,
    birthPan: { subjectId, seed },
    ageAtIssue: 51,
    startMonth: "2032-02",
    luck: c.luck.steps.map(s => ({
      step: s.step,
      start: s.startLocal.slice(0, 10),
      pillar: s.ganzhi,
    })),
  };
  const report = buildReaderEngine(input);
  const target = report.years.find(y => y.year === 2032)!.birthReading!;
  expect(target.grid.pillars).toEqual(seed.sourcePillars);
  expect(target.rows[0].evidence).toMatch(/騰蛇.*天英/);
  expect(target.rows[0].detail).toMatch(/口頭承諾.*到帳/);
  expect(shortBirthNote(target)).toContain("支援與借款另記");
  for (const y of report.years.filter(y => y.year !== 2032)) {
    for (const r of y.birthReading!.rows)
      if (!r.evidence.includes("資金與崗位同宮"))
        expect(r.short).not.toContain("支援與借款");
  }
  const [{ phases }] = annualPeriodsOf(buildCalendar(input, "basic"));
  const yr = {
    pillar: report.years[0].pillar,
    work: { level: 0 },
    money: { level: 0 },
    home: { level: 0 },
  };
  for (const opts of [
    { ageAtIssue: 17 },
    { editorial: { audience: "student" } },
  ]) {
    const read = birthReader({ ...input, ...opts }, phases[0])!;
    expect(shortBirthNote(read(yr, phases))).not.toContain("支援與借款");
  }
});

it("同年仅八字制印，转入运支不再沿用", () => {
  const seed = birthYinSeed(example, "yinpan");
  const input = {
    subjectId: "test-one",
    birthPan: { subjectId: "test-one", seed },
    pillars: seed.sourcePillars,
    startMonth: "2048-02",
    luck: example.luck.steps.map(s => ({
      step: s.step,
      start: s.startLocal.slice(0, 10),
      pillar: s.ganzhi,
    })),
  };
  const [a, b] = buildReaderEngine(input).years[0].birthReading!.rows;
  expect(a.short).toContain("現有授權");
  expect(a.evidence).toContain("明印");
  expect(b.short).toBe("");
  expect(b.evidence).not.toContain("明印");
});
