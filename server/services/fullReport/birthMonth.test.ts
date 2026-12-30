import { it, expect } from "vitest";
import { buildBaziChart, birthYinSeed } from "../../../shared/bazi";
import { restoreYinPan } from "../../../shared/bazi/yinBirth";
import { monthPlatformEvidence } from "../../../shared/bazi/yinPlatform";
import { selectReportAxis } from "../../../shared/fullReportView";
import { prepareBook } from "./book";
import { interactiveView } from "./interactive";
import { libraries } from "./issue";
import { factsFor } from "./chatFacts";
import { auditEngine, buildReaderEngine } from "./engine";
import { isCashNote, monthCashNote, monthWorkNote } from "./engine/birthMonth";
import { interfaceText } from "./language";

const subjectId = "test-month-pan";
const owner = { subjectId, role: "user" as const };
function sample(
  year = 1975,
  day = 20,
  hour = 12,
  minute = 0,
  startMonth = "2050-02",
  month = 2,
  gender: "male" | "female" = "male"
) {
  const c = buildBaziChart({
    year,
    month,
    day,
    hour,
    minute,
    gender,
    trueSolarTime: false,
    autoChinaDst: false,
    splitZiHour: true,
  });
  const birthPan = (method: "yinpan" | "chaibu" | "zhirun") => ({
    subjectId,
    seed: birthYinSeed(c, method),
  });
  const input = {
    subjectId,
    ageAtIssue: Number(startMonth.slice(0, 4)) - year - 1,
    startMonth,
    pillars: c.pillarNames.map(k => c.pillars[k].ganzhi),
    luck: c.luck.steps.map(s => ({
      step: s.step,
      start: s.startLocal.slice(0, 10),
      pillar: s.ganzhi,
    })),
  };
  return { input, birthPan };
}
it("同月岗位才合看，单方保留、反向不合断，逐日和分数完全不变", () => {
  const { input, birthPan } = sample();
  const base = buildReaderEngine(input);
  const v = buildReaderEngine({ ...input, birthPan: birthPan("yinpan") });
  const notes = v.months.map(m => monthWorkNote(m.basis));
  expect(notes[1]).toContain("均見崗位阻力");
  expect(v.months[3].phases).toHaveLength(2);
  expect(notes[3]).toContain("單看崗位有阻力");
  expect(notes[14]).toBe("");
  expect(
    v.months.map((m, i) => ({
      ...m,
      basis: m.basis.filter(t => t !== notes[i] && !isCashNote(t)),
    }))
  ).toEqual(base.months);
  for (const method of ["chaibu", "zhirun"] as const)
    expect(
      buildReaderEngine({ ...input, birthPan: birthPan(method) }).months
    ).toEqual(base.months);
  const other = sample(1975, 9, 23, 26);
  const alt = buildReaderEngine({
    ...other.input,
    birthPan: other.birthPan("yinpan"),
  });
  expect(alt.years[0].birthReading!.grid.pillars).not.toEqual(
    other.input.pillars
  );
  expect(
    alt.months.every(m => !monthWorkNote(m.basis) && !monthCashNote(m.basis))
  ).toBe(true);
  const support = sample(1961, 2, 1, 0, "2030-02");
  const plus = buildReaderEngine({
    ...support.input,
    birthPan: support.birthPan("yinpan"),
  });
  expect(monthWorkNote(plus.months[9].basis)).toContain("均見崗位支持");
  const one = sample(1981, 20, 16, 0, "2032-02", 3);
  expect(
    monthWorkNote(
      buildReaderEngine({ ...one.input, birthPan: one.birthPan("yinpan") })
        .months[4].basis
    )
  ).toContain("單看崗位有助力");
});
it("实算双方相反或岁运反向时不写整月结论，非自动成人稿不增写", () => {
  const { input, birthPan } = sample();
  const signed = { ...input, birthPan: birthPan("yinpan") };
  const pan = restoreYinPan(signed.birthPan.seed, input.pillars);
  const book = buildReaderEngine(signed);
  const audit = auditEngine(signed, "basic");
  const april = book.months[14];
  const qm = monthPlatformEvidence(pan, april.pillar[1]);
  const bz = audit.days.find(day => day.date === april.start)!.layers.month
    .vector.work;
  expect(qm.direction * bz).toBe(-1);
  expect(monthWorkNote(april.basis)).toBe("");
  const later = { ...signed, startMonth: "2052-02" };
  const spring = buildReaderEngine(later).months[1];
  const layers = auditEngine(later, "basic").days.find(
    day => day.date === spring.start
  )!.layers;
  const direction = monthPlatformEvidence(pan, spring.pillar[1]).direction;
  expect(layers.month.vector.work * direction).toBe(1);
  expect(
    (layers.luck.vector.work + layers.annual.vector.work) * direction
  ).toBeLessThan(0);
  expect(monthWorkNote(spring.basis)).toBe("");
  const editorial = { ...input, months: buildReaderEngine(input).months };
  for (const option of [
    { ...signed, ageAtIssue: 17 },
    { ...signed, ageAtIssue: undefined },
    { ...signed, editorial },
    { ...signed, editorial: { ...editorial, audience: "student" as const } },
  ])
    expect(
      buildReaderEngine(option).months.every(
        m => !monthWorkNote(m.basis) && !monthCashNote(m.basis)
      )
    ).toBe(true);
});
it.each(["basic", "extended"] as const)(
  "月页、阅读和月问答同源，日问答不带奇门月断 %s",
  scope => {
    const { input, birthPan } = sample();
    const { report, html } = prepareBook(
      owner,
      { ...input, birthPan: birthPan("yinpan") },
      libraries(),
      { scope }
    );
    const view = interactiveView(report, { extendedAuthorized: true });
    const m = report.months[1],
      phrase = interfaceText(monthWorkNote(m.basis));
    expect(phrase).toContain("均见岗位阻力");
    expect(
      html.split('id="m-' + m.id + '"')[1].split("</section>")[0]
    ).toContain(phrase);
    expect(view.months[1].tendency).toContain(phrase);
    const ask = (axis: "month" | "day", id: string) => {
      const { reference } = selectReportAxis(view, axis, id);
      const rows = factsFor(
        {
          requestId: "test-month",
          conversationId: "test-month",
          question: "本页根据什么判断？",
          scope: "report",
          confirmedPoints: 0,
          reference,
        },
        { report, points: 0, allowDay: true },
        true
      );
      expect(rows.length).toBeGreaterThan(0);
      return interfaceText(rows.map(r => r.text).join(" "));
    };
    expect(ask("month", m.id).split(phrase)).toHaveLength(2);
    expect(ask("day", m.days[0].date)).not.toContain(phrase);
    const sale = report.months[4];
    const proof = interfaceText(monthCashNote(sale.basis));
    expect(proof).toContain("成交不等于到账");
    expect(
      html.split('id="m-' + sale.id + '"')[1].split("</section>")[0]
    ).toContain(proof);
    expect(view.months[4].remedy).toContain(proof);
    expect(ask("month", sale.id).split(proof)).toHaveLength(2);
    expect(ask("day", sale.days[0].date)).not.toContain(proof);
    for (const r of report.months) {
      const note = monthWorkNote(r.basis);
      const part = view.months.find(v => v.id === r.id)!;
      expect(part.tendency.includes("奇门")).toBe(!!note);
      expect(JSON.stringify(part.days)).not.toContain("奇门");
    }
  }
);

function signed(...args: Parameters<typeof sample>) {
  const { input, birthPan } = sample(...args);
  return { ...input, birthPan: birthPan("yinpan") };
}
it("资金受限、交易受限与临时支援独立核对，同宫及对宫只提醒一次", () => {
  const first = (...args: Parameters<typeof sample>) =>
    buildReaderEngine(signed(...args)).months[0].basis.filter(isCashNote);
  expect(first(1963, 4, 3, 17, "1993-02", 4, "female")).toEqual([
    expect.stringContaining("可用餘額"),
  ]);
  const same = first(1976, 17, 16, 17, "2009-02", 5);
  expect(same).toEqual([expect.stringContaining("已驗收訂單")]);
  expect(first(1977, 18, 17, 17, "2010-02", 6, "female")).toEqual(same);
  const support = buildReaderEngine(
    signed(1981, 20, 16, 30, "2032-02", 3)
  ).months;
  expect(monthCashNote(support[0].basis)).toContain("臨時支援只作應急");
  expect(monthCashNote(support[1].basis)).toBe("");
  expect(monthCashNote(support[2].basis)).toMatch(/^逐單[^。]+$/);
  const both = buildReaderEngine(
    signed(1978, 15, 4, 17, "2018-02", 9)
  ).months.find(m => m.id === "2019-06")!;
  expect(monthCashNote(both.basis)).toMatch(/逐單.+。.*支援/);
});
it("仅在相应运段提示支援，交运当日不带前段，截取不修改原单", () => {
  const view = (input: ReturnType<typeof signed>) => {
    const { report } = prepareBook(owner, input, libraries(), {
      scope: "basic",
    });
    return (issueDay?: string) =>
      interactiveView(report, { issueDay }).months[0].remedy;
  };
  const before = view(signed(1964, 21, 0, 17, "2019-03", 3));
  expect(before("2019-03-24")).toContain("2019-03-24 至 2019-03-30");
  expect(before("2019-03-31")).not.toContain("支援");
  expect(before()).toContain("2019-03-06 至 2019-03-30");
  const after = view(signed(2002, 22, 3, 17, "2047-05", 5));
  expect(after()).toContain("2047-05-29 至 2047-06-05，临时支援");
  expect(after("2047-05-30")).toContain("2047-05-30 至 2047-06-05，临时支援");
});

it.each([
  {
    input: signed(1978, 2, 18, 17, "2019-06", 5),
    date: "2019-06-28",
    whole: "2019-06-27 至 2019-07-06，奇门单看岗位有阻力",
    visible: "2019-06-28 至 2019-07-06，奇门单看岗位有阻力",
  },
  {
    input: signed(1960, 22, 20, 17, "2020-02", 5),
    date: "2020-02-14",
    whole: "2020-02-04 至 2020-02-13，奇门单看岗位有助力",
    visible: "",
  },
])(
  "跨运仅列有据的岗位段，按出书日裁切且不进入逐日 $date",
  ({ input, date, whole, visible }) => {
    const full = prepareBook(owner, input, libraries());
    const view = interactiveView(full.report, { issueDay: date });
    const first = full.report.months[0];
    expect(interfaceText(monthWorkNote(first.basis))).toContain(whole);
    expect(full.html).toContain(whole);
    const issued = prepareBook(owner, input, libraries(), { issueDay: date });
    expect(issued.html).not.toContain(whole);
    const note = interfaceText(monthWorkNote(issued.report.months[0].basis));
    expect(note.startsWith(visible)).toBe(true);
    expect(Boolean(note)).toBe(Boolean(visible));
    expect(view.months[0].tendency.includes("奇门")).toBe(!!visible);
    if (visible) {
      expect(view.months[0].tendency).toContain(note);
      expect(issued.html).toContain(note);
    }
    const all = interactiveView(full.report);
    for (const axis of ["month", "day"] as const) {
      const { reference } = selectReportAxis(
        all,
        axis,
        axis === "month" ? first.id : date
      );
      const rows = factsFor(
        {
          requestId: "test-split",
          conversationId: "test-split",
          question: "本页根据什么判断？",
          scope: "report",
          confirmedPoints: 0,
          reference,
        },
        { report: full.report, points: 0, allowDay: true },
        true
      );
      expect(rows.length).toBeGreaterThan(0);
      const facts = interfaceText(rows.map(r => r.text).join(" "));
      expect(facts.split(whole)).toHaveLength(axis === "month" ? 2 : 1);
    }
    expect(issued.report.months[0].days).toEqual(
      first.days.filter(d => d.date >= date)
    );
  }
);

it("年度资金与岗位提醒沿用印本的可见运段，换运不串段，逐日不带生时短句", async () => {
  const { readingFromIssueDay } = await import("./issueRange");
  const { bookSequence } = await import("./book/sequence");
  const funding = "支援与借款另记，营业收入只计实收。";
  for (const [input, change, after, note] of [
    [signed(1964, 21, 0, 17, "2019-03", 3), "2019-03-31", false, funding],
    [signed(2002, 22, 3, 17, "2047-05", 5), "2047-05-29", true, funding],
    [
      signed(1982, 3, 4, 30, "2038-03", 3),
      "2038-03-10",
      true,
      "先确认审批与代办人。",
    ],
    [
      signed(1982, 3, 4, 30, "2048-03", 3),
      "2048-03-10",
      false,
      "核对现有授权及分工。",
    ],
  ] as const) {
    const { report, html } = prepareBook(owner, input, libraries(), {
      scope: "basic",
    });
    const printed = html.split('id="annual-actions"')[1].split("</section>")[0];
    expect(interfaceText(printed)).toContain(note);
    const before = new Date(Date.parse(change) - 86400000)
      .toISOString()
      .slice(0, 10);
    for (const issueDay of [before, change]) {
      const visible = readingFromIssueDay(report, issueDay);
      const view = interactiveView(report, { issueDay });
      const y = view.years[0],
        page = view.pages!.actions;
      const present = issueDay === before || after;
      const read = (reference: Parameters<typeof factsFor>[0]["reference"]) =>
        factsFor(
          {
            requestId: "test-annual-action",
            conversationId: "test-annual-action",
            question:
              note === funding ? "支援算营业实收吗？" : "工作怎么安排？",
            scope: "report",
            confirmedPoints: 0,
            reference,
          },
          { report: visible, points: 0, allowDay: true },
          false
        )[0].text;
      for (const text of [
        y.remedy,
        read({ year: y.year }),
        read({ page }),
        read(selectReportAxis(view, "year", y.year).reference),
      ]) {
        expect(text.split(note)).toHaveLength(present ? 2 : 1);
        if (issueDay === before)
          expect(text).toContain(
            after ? change + " 至 " : before + "，" + note
          );
        if (issueDay === change) expect(text).not.toContain(before);
      }
      for (const row of y.birthReading!.rows) {
        // 资金详解缺少分账提示，岗位详解已有同义行动，不再重复短句。
        const active =
          note === funding && row.start === (after ? change : before);
        const data = read({
          page: bookSequence(visible).indexOf("birth-grid") + 1,
          year: y.year,
          date: row.start,
        });
        expect(row.detail.includes(note)).toBe(active);
        expect(data.includes(note)).toBe(active);
      }
      expect(read({ page: view.pages!.annual, year: y.year })).not.toContain(
        note
      );
      expect(
        read(selectReportAxis(view, "day", issueDay).reference)
      ).not.toContain(note);
      expect(
        read(selectReportAxis(view, "month", view.months[0].id).reference)
      ).not.toContain(note);
    }
  }
});
