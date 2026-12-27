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
import { monthWorkNote } from "./engine/birthMonth";
import { interfaceText } from "./language";

const subjectId = "test-month-pan";
const owner = { subjectId, role: "user" as const };
function sample(
  year = 1975,
  day = 20,
  hour = 12,
  minute = 0,
  startMonth = "2050-02",
  month = 2
) {
  const c = buildBaziChart({
    year,
    month,
    day,
    hour,
    minute,
    gender: "male",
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
      basis: m.basis.filter(t => t !== notes[i]),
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
  expect(alt.months.every(m => !monthWorkNote(m.basis))).toBe(true);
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
      buildReaderEngine(option).months.every(m => !monthWorkNote(m.basis))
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
    for (const r of report.months) {
      const note = monthWorkNote(r.basis);
      const part = view.months.find(v => v.id === r.id)!;
      expect(part.tendency.includes("奇门")).toBe(!!note);
      expect(JSON.stringify(part.days)).not.toContain("奇门");
    }
  }
);
