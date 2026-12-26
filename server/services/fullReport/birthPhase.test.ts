import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildBaziChart, birthYinSeed } from "../../../shared/bazi";
import { checkLibraries } from "./dossier";
import { createFullReport } from "./report";
import { fromIssueDay } from "./issueRange";
import { bookSequence } from "./book/sequence";
import { answerReportChat } from "./chat";
it("生时问答按签发段首定位，跨公历年不借用月日或旧版页码", async () => {
  const c = buildBaziChart({
    year: 1971,
    month: 1,
    day: 15,
    hour: 9,
    minute: 16,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
  });
  const subjectId = "phase-sample";
  const library = (name: string) =>
    JSON.parse(
      readFileSync(
        new URL("./" + name + "/" + name + ".json", import.meta.url),
        "utf8"
      )
    );
  const report = fromIssueDay(
    createFullReport(
      { role: "user", subjectId },
      {
        subjectId,
        startMonth: "2026-12",
        pillars: c.pillarNames.map(k => c.pillars[k].ganzhi),
        luck: c.luck.steps.map(l => ({
          step: l.step,
          start: l.startLocal.slice(0, 10),
          pillar: l.ganzhi,
        })),
        birthPan: { subjectId, seed: birthYinSeed(c, "yinpan") },
      },
      checkLibraries(library("seasons"), library("prevention"))
    ),
    "2026-12-26"
  );
  const page = bookSequence(report).indexOf("birth-grid") + 1;
  const [first, second] = report.years.find(y => y.year === 2028)!.birthReading!
    .rows;
  expect(second.start).toBe("2029-01-22");
  expect(second.start >= report.months.at(-1)!.endExclusive).toBe(true);
  const request = {
    requestId: "test-annual-phase",
    conversationId: "test-annual-phase",
    question: "本段如何调理？",
    scope: "report" as const,
    confirmedPoints: 0,
    reference: { year: 2028, page, date: second.start },
  };
  const ctx = { report, points: 0, allowDay: true };
  const sent: string[][] = [];
  const capture = async ({ payload }: { payload: string }) => {
    sent.push(JSON.parse(payload).facts);
    return JSON.stringify({ answer: "核实本段条件。", citations: [0, 1] });
  };
  const models = { hydrogen: capture, glm: capture };
  for (const override of [
    { date: "2029-01-23" },
    { year: 2029 },
    { year: undefined },
    { month: "2028-11" },
  ]) {
    const reply = await answerReportChat(
      { ...request, reference: { ...request.reference, ...override } },
      ctx,
      models
    );
    expect(reply.status).toBe("refused");
  }
  const older = { ...report, printedBirthPage: false };
  const old = await answerReportChat(
    request,
    { ...ctx, report: older },
    models
  );
  expect(old.status).toBe("refused");
  expect(
    (await answerReportChat(request, { ...ctx, allowDay: false }, models))
      .status
  ).toBe("refused");
  expect(sent).toHaveLength(0);
  expect((await answerReportChat(request, ctx, models)).status).toBe(
    "answered"
  );
  expect(sent[0]).toHaveLength(2);
  expect(sent[0][0]).toContain("不能据此判断某年需要调理");
  expect(sent[0][1]).toContain(second.start);
  expect(sent[0][1]).not.toContain(first.start);
});
