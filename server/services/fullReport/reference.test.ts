import { settlement, firstPayment } from "./readingNotes";
import { weeklyAlternatives } from "./weeklyAlternatives";
import { interfaceText } from "./language";
import { interactiveView } from "./interactive";
import { selectReportAxis } from "../../../shared/fullReportView";
import { expect, it, vi } from "vitest";
import { buildBaziChart } from "../../../shared/bazi";
import {
  chatRequestSchema,
  type ChatRequest,
} from "../../../shared/fullReportChat";
import { createFullReport } from "./report";
import { bookSequence, checkOrder } from "./book/sequence";
import { periodFrom } from "./period";
import { currentSolarMonth } from "./solarMonth";
import { libraries } from "./issue";
import { factsFor } from "./chatFacts";
import { answerReportChat } from "./chat";
import { KnowledgeHydrogenError } from "../knowledgeVertexHydrogen";
import { createWeeklyPlan } from "./weekly";
import { nextAnniversary } from "./access";
const subjectId = "test-book-person";
const chart = buildBaziChart({
  year: 1986,
  month: 9,
  day: 16,
  hour: 14,
  minute: 20,
  gender: "male",
  timezoneOffsetMinutes: 480,
  trueSolarTime: false,
});
const input = {
  subjectId,
  startMonth: "2026-12",
  pillars: Object.values(chart.pillars).map(c => c.ganzhi),
  luck: chart.luck.steps.map(l => ({
    start: l.startLocal.slice(0, 10),
    pillar: l.ganzhi,
  })),
};
const reader = { subjectId, role: "user" as const };
const report = createFullReport(reader, input, libraries());
const ctx = { report, points: 0, allowDay: true };
const request: ChatRequest = {
  requestId: "test-req-a",
  conversationId: "test-chat-a",
  scope: "report",
  reference: {},
  question: "本页要留意什么？",
  confirmedPoints: 0,
};
it("按实际交节日切换起算月，跨年与闰日不跳月", () => {
  for (const m of periodFrom("2026-12")) {
    expect(currentSolarMonth(m.start)).toBe(m.id);
    expect(currentSolarMonth(m.days.at(-1)!.date)).toBe(m.id);
  }
});
it("按页定位38页，逐月、跨年、错月和越界", () => {
  const order = bookSequence(report);
  expect(order).toHaveLength(38);
  expect(checkOrder(report, order.slice(0, 24))).toBe(false);
  expect(checkOrder(report, [...order].reverse())).toBe(false);
  for (let page = 1; page <= 38; page++) {
    const raw = chatRequestSchema.parse({ ...request, reference: { page } });
    const facts = factsFor(raw, ctx, false);
    expect(facts.length, "第" + page + "页").toBeGreaterThan(0);
    if (page >= 13 && page <= 36) {
      const month = report.months[page - 13];
      expect(facts[0].sources[0].id).toBe("m-" + month.id);
      expect(facts.slice(1)).toHaveLength(month.attention.length);
      const wellness = factsFor({ ...raw, scope: "wellness" }, ctx, false);
      expect(
        wellness.filter(x => x.sources[0].id.startsWith("food-"))
      ).toHaveLength(2);
    }
  }
  for (const reference of [
    { page: 39 },
    { page: 14, date: "2027-01-01" },
    { page: 36, month: "2026-12" },
  ])
    expect(factsFor({ ...request, reference }, ctx, true)).toEqual([]);
});
it("附表不把私人日程与输入送入问答", () => {
  const appointments = report.months.slice(0, 3).flatMap(m =>
    m.days.slice(0, 13).flatMap(d =>
      ["checkup", "visit", "vaccination"].map(kind => ({
        date: d.date,
        kind,
      }))
    )
  );
  const d = createFullReport(reader, input, libraries(), {
    subjectId,
    values: { appointments, supplement: "test-only-hidden" },
  });
  expect(bookSequence(d)).toHaveLength(47);
  for (let page = 39; page <= 47; page++) {
    const facts = factsFor(
      { ...request, reference: { page } },
      { ...ctx, report: d },
      true
    );
    expect(facts[0].text).toContain(d.months[Math.floor((page - 39) / 3)].id);
    expect(JSON.stringify(facts)).not.toMatch(
      /test-only-hidden|复诊|接种|体检|\d{4}-\d{2}-\d{2}/
    );
  }
});
it("主模型限流才切换，拒答与健康提醒不切换", async () => {
  const hydrogen = vi.fn(async () => {
    throw new KnowledgeHydrogenError("busy", 429, true);
  });
  const glm = vi.fn(async () => JSON.stringify({ citations: [0] }));
  const models = { hydrogen, glm };
  const r = { ...request, reference: { page: 37 } };
  expect(await answerReportChat(r, ctx, models)).toMatchObject({
    provider: "glm-5.4",
    status: "answered",
  });
  hydrogen.mockRejectedValueOnce(
    new KnowledgeHydrogenError("safety", 500, true)
  );
  expect((await answerReportChat(r, ctx, models)).status).toBe("refused");
  expect(
    (await answerReportChat({ ...r, question: "胸痛" }, ctx, models)).alert
  ).toBe("emergency");
  expect(glm).toHaveBeenCalledTimes(1);
  expect(hydrogen).toHaveBeenCalledTimes(2);
});
it("全年每一天只出现一次，交节当周保留前后两段", () => {
  for (const start of ["2027-03-01", "2028-02-29", "2026-12-31"]) {
    const endExclusive = nextAnniversary(start);
    const plan = createWeeklyPlan({
      subjectId,
      start,
      endExclusive,
      lib: libraries(),
      months: report.months,
    });
    let ms = Date.parse(start);
    for (const week of plan.weeks) {
      expect(Date.parse(week.start)).toBe(ms);
      for (const t of week.terms) {
        expect(Date.parse(t.start)).toBe(ms);
        ms = Date.parse(t.end) + 86400000;
      }
      expect(Date.parse(week.end) + 86400000).toBe(ms);
    }
    expect(ms).toBe(Date.parse(endExclusive));
  }
});
it("重点提醒页与逐年清单和条件相符，月日查询按本次命书定位", () => {
  const rows = factsFor({ ...request, reference: { page: 38 } }, ctx, false);
  expect(
    rows.filter(f => f.sources[0].id.startsWith("alert-year-"))
  ).toHaveLength(5);
  expect(rows).toHaveLength(11);
  expect(rows.map(f => f.text)).toEqual(
    expect.arrayContaining(
      report.annualPeriods.map(p => expect.stringContaining(p.start))
    )
  );
  const date = "2027-01-01";
  for (const page of [10, 11, 38]) {
    const year = factsFor(
      { ...request, reference: { page, year: 2026 } },
      ctx,
      false
    );
    expect(year).toHaveLength(1);
  }
  const chosen = factsFor(
    { ...request, reference: { page: 13, year: 2026, month: "2026-12", date } },
    ctx,
    false
  );
  expect(chosen[0].sources[0].id).toBe("day-" + date);
  expect(chosen[1].sources[0].id).toBe("m-2026-12");
  expect(chosen[1].sources[0].title).toContain(
    "第13页 · 2027-01-01 · 所属节月 2026-12"
  );
  expect(
    factsFor(
      { ...request, scope: "wellness", reference: { date } },
      { ...ctx, allowDay: false },
      false
    )
  ).toEqual([]);
  expect(
    factsFor(
      { ...request, scope: "wellness", reference: { year: 2030 } },
      ctx,
      false
    )
  ).toEqual([]);
});
it("两年48个交节按日期和主题带可核对的来源，典籍节引仅在追问时出现", () => {
  const d = report.reference.seasons;
  for (const [idx, m] of Array.from(report.months.entries()))
    for (const t of m.terms) {
      const q = {
        ...request,
        reference: { month: m.id, date: t.at.slice(0, 10), page: 13 + idx },
        scope: "wellness" as const,
      };
      const actual = factsFor(q, ctx, false);
      const term = actual.filter(a => a.sources[0].id.startsWith("term-"));
      expect(term).toHaveLength(1);
      expect(term[0].sources.map(v => v.url)).toContain(
        d.sources[t.plan.focus].url
      );
      expect(actual.some(a => a.sources[0].id.startsWith("classic-"))).toBe(
        false
      );
      const withWhy = factsFor(q, ctx, true);
      const classic = withWhy.find(a => a.sources[0].id.startsWith("classic-"));
      expect(classic?.sources[1].url).toEqual(d.sources.suwen2.url);
      expect(classic?.text).toContain("《素问》");
    }
  expect(
    factsFor({ ...request, reference: { page: 3 } }, ctx, false).some(f =>
      f.sources[0].id.startsWith("chapter-")
    )
  ).toBe(false);
  expect(
    factsFor({ ...request, reference: { page: 3 } }, ctx, true).filter(f =>
      f.sources[0].id.startsWith("chapter-natal")
    )
  ).toHaveLength(4);
});
it("两模型拒答即停，拒答包在 JSON 或 Markdown 也不返回已回答", async () => {
  const glm = vi.fn(async () => "");
  for (const answer of [
    "抱歉，无法回答此问题",
    "**很抱歉**，信息不足",
    "根據現有資料，我無法提供詳細內容",
    "I cannot answer this question.",
  ]) {
    const text = JSON.stringify({ answer, citations: [0] });
    const result = await answerReportChat(request, ctx, {
      hydrogen: async () => "```json\n" + text + "\n```",
      glm,
    });
    expect(result.status).toBe("refused");
    expect(
      (
        await answerReportChat(request, ctx, {
          hydrogen: async () => text,
          glm,
        })
      ).status
    ).toBe("refused");
  }
  expect(glm).not.toHaveBeenCalled();
  const hydrogen = vi.fn(async () => {
    throw new KnowledgeHydrogenError("busy", 503, true);
  });
  glm
    .mockResolvedValueOnce(
      JSON.stringify({ answer: "抱歉，我不能协助", citations: [0] })
    )
    .mockRejectedValueOnce(Error("busy"));
  expect((await answerReportChat(request, ctx, { hydrogen, glm })).status).toBe(
    "refused"
  );
  expect((await answerReportChat(request, ctx, { hydrogen, glm })).status).toBe(
    "unavailable"
  );
  expect(glm).toHaveBeenCalledTimes(2);
});
it("回执不明、越界引用和占位符不计成功，疾病和隐私提示不请求模型", async () => {
  const hydrogen = vi.fn(async () => {
    throw new KnowledgeHydrogenError("timeout", 0, true);
  });
  const glm = vi.fn(async () => "");
  expect(
    (
      await answerReportChat({ ...request, question: "我叫测试" }, ctx, {
        hydrogen,
        glm,
      })
    ).status
  ).toBe("refused");
  expect(
    (
      await answerReportChat(
        request,
        { ...ctx, history: [{ question: "胸痛", answer: "" }] },
        { hydrogen, glm }
      )
    ).alert
  ).toBe("emergency");
  expect(hydrogen).not.toHaveBeenCalled();
  expect((await answerReportChat(request, ctx, { hydrogen, glm })).status).toBe(
    "unavailable"
  );
  expect(glm).not.toHaveBeenCalled();
  for (const response of [
    { answer: "......", citations: [0] },
    { answer: "不应交付的回复", citations: [9999] },
  ]) {
    expect(
      (
        await answerReportChat(request, ctx, {
          hydrogen: async () => JSON.stringify(response),
          glm,
        })
      ).status
    ).not.toBe("answered");
  }
});
it("第8至12页的引用直接取自对应数据，第37页的出处仅来自已核实服务端", async () => {
  const facts = (page: number) =>
    factsFor({ ...request, reference: { page } }, ctx, false);
  expect(facts(8)[0].text).toContain("贵点");
  expect(
    facts(9)
      .slice(0, 3)
      .map(f => f.sources[0].title)
  ).toEqual(["第9页 · 感情", "第9页 · 家庭", "第9页 · 出行"]);
  expect(facts(10)[0].text).toContain(report.annualPeriods[0].phases[0].start);
  expect(facts(11)[0].text).not.toBe(facts(10)[0].text);
  expect(facts(12)).toHaveLength(24);
  expect(facts(12)[0].text).toContain("收支");
  const medical = await answerReportChat(
    { ...request, reference: { page: 37 } },
    ctx,
    {
      hydrogen: async ({ payload }) => {
        expect(payload).not.toMatch(/https?:|test-book-person/);
        return JSON.stringify({ citations: [0] });
      },
      glm: async () => {
        throw Error("不应切换");
      },
    }
  );
  const lib = report.reference.prevention;
  expect(medical.status).toBe("answered");
  expect(medical.sources.filter(s => s.url).map(s => s.url)).toEqual(
    lib.sources
      .filter(s => lib.topics[0].sourceIds.includes(s.id))
      .map(s => s.url)
  );
});
it("周问答按题名选择，不转发问卷、预约、疾病背景及旧私密历史", async () => {
  const plan = createWeeklyPlan({
    subjectId,
    lib: libraries(),
    start: "2026-12-23",
    endExclusive: "2027-12-23",
    answers: {
      subjectId,
      values: {
        supplement: "test-private-only",
        appointments: [{ kind: "visit", date: "2026-12-25" }],
        limitedActivity: "yes",
      },
    },
  });
  const input = {
    ...request,
    reference: { week: 1 },
    scope: "weekly" as const,
    question: "这周活动怎么做？",
  };
  const hydrogen = vi.fn(async ({ payload }: { payload: string }) => {
    const { facts } = JSON.parse(payload);
    return JSON.stringify({ citations: [facts.indexOf("本周 · 运动")] });
  });
  const models = {
    hydrogen,
    glm: async () => {
      throw Error("意外切换");
    },
  };
  for (const question of [
    "我周二在测试医院复诊",
    "我是测试甲，下周该做什么？",
    "我的病历如下",
    "我 叫 测 试 甲",
  ]) {
    const rejected = await answerReportChat(
      { ...input, question },
      { plan, points: 0 },
      models
    );
    expect(["refused", "medical"]).toContain(rejected.status);
  }
  expect(hydrogen).not.toHaveBeenCalled();
  const result = await answerReportChat(
    input,
    {
      plan,
      points: 0,
      history: [
        {
          question: "我是测试甲，想问问周安排",
          answer: "原有私密答复",
        },
      ],
    },
    models
  );
  expect(hydrogen.mock.calls[0][0].payload).not.toMatch(
    /测试甲|测试医院|私密答复|已约|医嘱|复诊|test-private|2026-12/
  );
  expect(result.status).toBe("answered");
  expect(result.answer).toContain("医嘱");
  expect(result.sources[0].id).toEqual("week-1-activity");
  const q = {
    ...request,
    reference: { month: "2026-12" },
    scope: "wellness" as const,
  };
  plan.answers.supplement = "素食";
  plan.weeks[0].actions.diet = "旧单中应隐藏的食材";
  const restricted = factsFor(input, { plan, points: 0 }, false);
  expect(JSON.stringify(restricted)).not.toContain("旧单中应隐藏的食材");
  expect(restricted.some(f => f.text.includes("不推荐具体食材"))).toBe(true);
  expect(
    factsFor(q, { ...ctx, plan }, false).some(f =>
      f.sources[0].id.startsWith("food-")
    )
  ).toBe(false);
});
it("同版来源被替换、主题错配或页序过期时不请求模型", async () => {
  const hydrogen = vi.fn(async () => JSON.stringify({ citations: [0] }));
  const glm = vi.fn(async () => "");
  const q = { ...request, scope: "wellness" as const, reference: { page: 13 } };
  const edits: Array<(d: typeof report) => void> = [
    d => {
      d.reference.seasons.sources.hko.url = "https://example.invalid/stale";
    },
    d => {
      d.reference.prevention.topics[0].sourceIds = ["sleep"];
    },
    d => {
      d.months[0].terms[0].plan.focus = "screening";
    },
    d => {
      d.months[0].terms[0].plan.focus = "sun";
    },
    d => {
      d.version.book = 2;
    },
    d => {
      Object.assign(d.version, { seasons: "obsolete" });
    },
  ];
  for (const edit of edits) {
    const altered = structuredClone(report);
    edit(altered);
    const reply = await answerReportChat(
      q,
      { ...ctx, report: altered },
      { hydrogen, glm }
    );
    expect(reply.status).toBe("refused");
    expect(reply.sources).toEqual([]);
  }
  expect(hydrogen).not.toHaveBeenCalled();
  expect(glm).not.toHaveBeenCalled();
});
it("冷暖附加提醒与个人选择分别带出处，引用附版本和查核日", async () => {
  const per = createFullReport(reader, input, libraries(), {
    subjectId,
    values: { goal: "sleep", climate: "hot" },
  });
  const q = {
    ...request,
    scope: "wellness" as const,
    reference: { month: "2026-12", date: per.months[0].start },
  };
  const reply = await answerReportChat(
    q,
    { ...ctx, report: per },
    {
      hydrogen: async ({ payload }) => {
        const facts: string[] = JSON.parse(payload).facts;
        return JSON.stringify({
          citations: [facts.findIndex(s => s.includes("起居"))],
        });
      },
      glm: async () => {
        throw Error("意外切换");
      },
    }
  );
  expect(reply.status).toBe("answered");
  for (const key of ["heat", "sleep"]) {
    const src = per.reference.seasons.sources[key];
    const found = reply.sources.find(s => s.url === src.url);
    expect(found?.title).toContain(src.version);
    expect(found?.title).toContain(src.checkedAt);
  }
  expect(reply.sources.some(s => s.id === "season-cold")).toBe(false);
});
it("节气专用来源跟随原有例外提示，不误配到已替换的建议", () => {
  const changed = createFullReport(reader, input, libraries(), {
    subjectId,
    values: { goal: "stress" },
  });
  let count = 0;
  for (const m of report.months)
    for (const t of m.terms) {
      const key =
        t.plan.name === "大暑"
          ? "heatAid"
          : ["立夏", "小暑"].includes(t.plan.name)
            ? "fluidLimit"
            : undefined;
      if (!key) continue;
      count++;
      const q = {
        ...request,
        scope: "wellness" as const,
        reference: { date: t.at.slice(0, 10) },
      };
      const urls = (d: typeof report) =>
        factsFor(q, { ...ctx, report: d }, false)
          .find(f => f.sources[0].id.startsWith("term-"))!
          .sources.map(s => s.url);
      const url = report.reference.seasons.sources[key].url;
      expect(urls(report)).toContain(url);
      expect(urls(changed)).not.toContain(url);
    }
  expect(count).toBe(6);
});
it("年度养生只列当期计划主题，通用预防页仍覆盖所有议题", () => {
  const q = { ...request, scope: "wellness" as const };
  const topics = (reference: ChatRequest["reference"]) =>
    factsFor({ ...q, reference }, ctx, false)
      .map(f => f.sources[0].id)
      .filter(id => id.startsWith("topic-"));
  expect(new Set(topics({ year: 2026 }))).toEqual(
    new Set(
      report.months
        .filter(m => m.year === 2026)
        .flatMap(m => m.terms.map(t => "topic-" + t.plan.focus))
    )
  );
  expect(topics({ page: 37 })).toHaveLength(
    report.reference.prevention.topics.length
  );
});
it("饮食和活动限制同时约束第37页与按月查询，保留例外及求助提醒", () => {
  const values = {
    goal: "diet" as const,
    limitedActivity: "yes" as const,
    supplement: "不吃蔬菜和水果",
  };
  const answers = { subjectId, values };
  const plan = createWeeklyPlan({
    subjectId,
    start: "2026-12-23",
    endExclusive: "2027-12-23",
    lib: libraries(),
    answers,
  });
  const per = createFullReport(reader, input, libraries(), answers);
  for (const scope of ["report", "wellness"] as const) {
    const context = { ...ctx, plan, report: scope === "report" ? report : per };
    const facts = factsFor(
      { ...request, reference: { page: 37 }, scope },
      context,
      true
    );
    for (const id of ["diet", "activity", "foodSafety"]) {
      const topic = facts.find(f => f.sources[0].id === "topic-" + id)!;
      expect(topic.text).not.toMatch(/蔬菜|完整水果|快走|肌力|步行|生肉/);
      expect(topic.text).toMatch(/医|急救/);
    }
  }
  const actual = factsFor(
    { ...request, scope: "wellness", reference: { page: 13 } },
    { ...ctx, plan, report: per },
    true
  );
  expect(actual.some(f => f.sources[0].id.startsWith("food-"))).toBe(false);
  expect(actual.find(f => f.sources[0].id === "topic-diet")!.text).not.toMatch(
    /蔬菜|完整水果/
  );
});
it("过期后原书第37页不再取用问卷，保留例外、求助和原有出处", () => {
  const q = { ...request, reference: { page: 37 } };
  const rows = factsFor(q, ctx, true);
  expect(rows).toHaveLength(report.reference.prevention.topics.length);
  for (const key of ["diet", "activity", "foodSafety"]) {
    const fact = rows.find(f => f.sources[0].id === "topic-" + key)!;
    const lib = report.reference.prevention;
    const origin = lib.topics.find(t => t.id === key)!;
    expect(fact.sources.slice(1).map(s => s.url)).toEqual(
      lib.sources.filter(s => origin.sourceIds.includes(s.id)).map(s => s.url)
    );
    expect(fact.text).not.toMatch(/蔬菜|完整水果|快走|肌力|步行|生肉/);
    expect(fact.text).toMatch(/医|急救/);
  }
});
it("旧周单及节气追问遵守明确的文字活动限制，原始周单保持不变", () => {
  const plan = createWeeklyPlan({
    subjectId,
    start: "2026-12-23",
    endExclusive: "2027-12-23",
    lib: libraries(),
  });
  plan.answers.supplement = "本週無法走路";
  const old = plan.weeks[0];
  old.actions.activity = "沿路散步。";
  old.actions.stress = "心情紧张时去散步。";
  old.review = "散步几次？";
  const original = structuredClone(plan);
  const weekly = factsFor(
    { ...request, scope: "weekly", reference: { week: 1 } },
    { plan, points: 0 },
    true
  );
  expect(weekly).toHaveLength(5);
  expect(weekly.map(x => x.text).join("")).not.toMatch(/散步|无法走路/);
  expect(plan).toEqual(original);
  const per = createFullReport(reader, input, libraries(), {
    subjectId,
    values: plan.answers,
  });
  const q = {
    ...request,
    scope: "wellness" as const,
    reference: { month: "2027-02" },
  };
  const rows = factsFor(q, { ...ctx, report: per, plan }, true);
  const terms = rows.filter(
    f =>
      f.sources[0].id.startsWith("term-") ||
      f.sources[0].id === "topic-activity"
  );
  expect(terms).toHaveLength(3);
  expect(terms.map(f => f.text).join("")).not.toMatch(
    /散步|快走|慢走|肌力|步行半小时/
  );
});

it("书页引用题名与选定页一致，封面、总览、做功与收支不挪用其他页", () => {
  const byPage = (page: number) =>
    factsFor({ ...request, reference: { page } }, ctx, false);
  expect(byPage(1)[0].sources[0].title).toContain("封面");
  expect(byPage(1)[0].text).toContain(report.months[0].start);
  expect(byPage(1)[0].text).toContain(report.months.at(-1)!.days.at(-1)!.date);
  expect(byPage(2)[0].sources[0].title).toContain("全书总览");
  expect(
    byPage(2)
      .map(f => f.text)
      .join("")
  ).toContain("730");
  expect(byPage(5).some(f => f.sources[0].id.startsWith("line-"))).toBe(false);
  for (const y of report.years) {
    const annual = byPage(10).find(f => f.sources[0].id === "year-" + y.year)!;
    expect(annual.text).not.toMatch(/护根印|帮谁|不计总分/);
    expect(annual.text).toContain(interfaceText(y.home.label));
    const row = byPage(7).find(f => f.sources[0].id === "year-" + y.year)!;
    expect(row.text).toContain(interfaceText(y.money.label));
    expect(row.text).toContain(interfaceText(y.work.label));
    expect(row.text).not.toBe(
      byPage(11).find(f => f.sources[0].id === "year-" + y.year)!.text
    );
  }
  for (const page of [7, 9]) {
    for (const line of report.analysis.careerLines) {
      const row = byPage(page).find(
        f => f.sources[0].id === "line-" + line.id
      )!;
      expect(row.text).toBe(
        interfaceText(
          line.title +
            "：" +
            (page === 7 ? firstPayment(line) + settlement(line) : line.plan)
        )
      );
    }
  }
  for (let page = 1; page <= 38; page++)
    for (const why of [false, true]) {
      for (const scope of (page >= 13 && page <= 37
        ? ["report", "wellness"]
        : ["report"]) as ChatRequest["scope"][]) {
        const facts = factsFor(
          { ...request, scope, reference: { page } },
          ctx,
          why
        );
        expect(facts.length).toBeGreaterThan(0);
        for (const fact of facts)
          expect(fact.sources[0].title).toMatch(
            new RegExp("^第" + page + "页 · ")
          );
      }
    }
});
it("五年与二十四节月从选择器、书页和阅读轴提问时对应同一条原文", () => {
  const view = interactiveView(report);
  const read = (reference: ChatRequest["reference"]) =>
    factsFor({ ...request, reference }, ctx, false);
  const byMonth = read({ page: 12 });
  for (const y of report.years) {
    const direct = read({ year: y.year });
    const onAxis = read(selectReportAxis(view, "year", y.year).reference);
    expect(onAxis.map(f => f.text)).toEqual(direct.map(f => f.text));
    expect(onAxis[0].sources[0].title).toContain("第11页");
    expect(onAxis[0].sources[0].id).toBe("year-" + y.year);
  }
  for (const [i, m] of Array.from(report.months.entries())) {
    const direct = read({ month: m.id });
    const onAxis = read(selectReportAxis(view, "month", m.id).reference);
    const byPage = read({ page: 13 + i });
    expect(onAxis).toEqual(byPage);
    expect(byPage.map(f => f.text)).toEqual(direct.map(f => f.text));
    expect(byMonth[i].text).toContain(m.id);
    expect(byMonth[i].text).toContain(interfaceText(m.money.label));
    expect(byMonth[i].sources[0].title).toContain("第12页");
    expect(byPage[0].sources[0].title).toContain(interfaceText(m.tag));
    for (const day of [m.days[0], m.days.at(-1)!]) {
      const named = read(selectReportAxis(view, "day", day.date).reference);
      expect(named[0].sources[0].id).toBe("day-" + day.date);
      expect(named[0].sources[0].title).toContain("第" + (13 + i) + "页");
      expect(named[1].sources[0].id).toBe("m-" + m.id);
    }
  }
});
it("年度行动、年份下拉和整页追问均按签发后可见段区分进气和交运", async () => {
  const { readingFromIssueDay } = await import("./issueRange");
  const b = buildBaziChart({
    year: 1980,
    month: 8,
    day: 19,
    hour: 10,
    minute: 0,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: true,
  });
  const d = createFullReport(
    reader,
    {
      subjectId,
      startMonth: "2024-07",
      pillars: Object.values(b.pillars).map(c => c.ganzhi),
      luck: b.luck.steps.map(l => ({
        start: l.startLocal.slice(0, 10),
        pillar: l.ganzhi,
      })),
    },
    libraries()
  );
  const page = bookSequence(d).indexOf("annual-actions") + 1;
  for (const start of ["2024-07-12", "2024-07-13", "2024-07-14"]) {
    const visible = readingFromIssueDay(d, start);
    const read = (reference: ChatRequest["reference"]) =>
      factsFor({ ...request, reference }, { ...ctx, report: visible }, false);
    const all = read({ page });
    expect(all).toHaveLength(5);
    const row = all[0];
    expect(read({ year: 2024, page })).toEqual([row]);
    expect(read({ year: 2024 })[0].text).toBe(row.text);
    expect(row.text).toContain(start);
    expect(row.text).toContain("2025-02-02，己卯运看己");
    if (start === "2024-07-12") {
      expect(row.text).toContain("2024-07-12，尚未交运，提前看己卯运的己");
      expect(row.text).toContain("2024-07-13 至 2025-02-02");
    } else {
      expect(row.text).not.toMatch(/2024-07-12|提前看/);
      if (start === "2024-07-14") expect(row.text).not.toContain("2024-07-13");
    }
    expect(row.sources[0].id).toBe("year-2024");
    expect(
      read({}).find(f => f.sources[0].id === "year-2024")?.text
    ).not.toContain(start);
  }
});

it("做功引用保留官印到日干的完整路径", () => {
  const c = buildBaziChart({
    year: 1988,
    month: 3,
    day: 25,
    hour: 5,
    minute: 0,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
  });
  const d = createFullReport(
    reader,
    {
      ...input,
      pillars: Object.values(c.pillars).map(t => t.ganzhi),
      luck: c.luck.steps.map(t => ({
        start: t.startLocal.slice(0, 10),
        pillar: t.ganzhi,
      })),
    },
    libraries()
  );
  const rows = factsFor(
    { ...request, reference: { page: 5 } },
    { ...ctx, report: d },
    false
  );
  const i = d.analysis.routes.findIndex(t => t.path.includes("生日干"));
  expect(i).toBeGreaterThanOrEqual(0);
  expect(rows.find(f => f.sources[0].id === "route-" + i)?.text).toContain(
    interfaceText(d.analysis.routes[i].path)
  );
});
it("仅对已采用的周调整收起冲突答复，日期前后仍可查原菜单和活动", () => {
  const plan = createWeeklyPlan({
    subjectId,
    start: "2027-02-05",
    endExclusive: "2028-02-05",
    lib: libraries(),
  });
  const w = plan.weeks[0];
  w.actions.diet = weeklyAlternatives(
    "diet",
    "other",
    "这周不能吃豆腐",
    {},
    ""
  ).choices[0];
  w.actions.activity = weeklyAlternatives(
    "activity",
    "other",
    "这周无法走路",
    {},
    ""
  ).choices[0];
  const ask = (
    reference: ChatRequest["reference"],
    scope: ChatRequest["scope"] = "wellness"
  ) => factsFor({ ...request, reference, scope }, { ...ctx, plan }, true);
  const hasMenu = (date: string) =>
    ask({ date }).some(f => f.sources[0].id.startsWith("food-"));
  expect(hasMenu(w.start)).toBe(true);
  w.adjusted = ["diet", "activity"];
  const unchanged = structuredClone(plan);
  for (const date of ["2027-02-04", "2027-02-12"])
    expect(hasMenu(date)).toBe(true);
  for (const reference of [
    { date: w.start },
    { date: w.end },
    { month: "2027-02" },
    { page: 15 },
    { year: 2027 },
    {},
  ]) {
    const rows = ask(reference);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some(f => f.sources[0].id.startsWith("food-"))).toBe(false);
    expect(rows.map(t => t.text).join("")).not.toMatch(
      /豆腐|快走|慢走|走一小圈|散步|肌力|完整水果/
    );
  }
  for (const scope of ["wellness", "report"] as const)
    expect(
      ask({ page: 37 }, scope)
        .map(t => t.text)
        .join("")
    ).not.toMatch(/快走|肌力|完整水果/);
  for (const reference of [{ week: 1 }, { date: w.end }]) {
    const result = ask(reference, "weekly")
      .map(t => t.text)
      .join("");
    expect(result).toContain(w.actions.diet);
    expect(result).toContain(w.actions.activity);
    expect(result).not.toMatch(/同走|快走|散步/);
  }
  expect(plan).toEqual(unchanged);
});
it("逐日展示宜做和留意，同分可以对应不同情境", () => {
  const days = interactiveView(report).months.flatMap(m => m.days);
  expect(days.length).toBeGreaterThanOrEqual(729);
  for (const day of days) {
    expect(day.plan?.doLabel).toHaveLength(2);
    expect(day.plan?.watchLabel).toHaveLength(2);
    expect(day.plan?.action).toBeTruthy();
    expect(day.plan?.caution).toBeTruthy();
  }
  expect(
    days.some((a, i) =>
      days
        .slice(0, i)
        .some(
          b =>
            a.score === b.score &&
            a.plan!.doLabel !== b.plan!.doLabel &&
            a.plan!.watchLabel !== b.plan!.watchLabel
        )
    )
  ).toBe(true);
});

it("旧册无格局专页，仍按原目录提问", () => {
  const legacy = { ...report, legacyPages: true };
  const pages = bookSequence(legacy);
  expect(pages[3]).toBe("working-map");
  expect(pages.slice(35, 37)).toEqual(["medical", "alerts"]);
  expect(interactiveView(legacy).pages?.months[report.months[0].id]).toBe(12);
  expect(
    factsFor(
      { ...request, reference: { page: 2 } },
      { ...ctx, report: legacy },
      false
    ).some(f => f.text.includes("第36页看日常调养"))
  ).toBe(true);
  expect(
    factsFor({ ...request, reference: { page: 4 } }, ctx, false)[0].sources[0]
      .id
  ).toBe("pattern");
});

it("按日问答与日历共用换运时点，同一天相同提醒只读一次", () => {
  const d = structuredClone(report);
  const month = d.months[6];
  const index = d.years.findIndex(y => y.year === month.year);
  const annual = d.annualPeriods[index];
  const year = d.years[index];
  const change = month.days[4].date;
  const phases = (start: string, endExclusive: string) => [
    {
      ...month.phases[0],
      luck: "庚戌",
      start,
      endExclusive: change,
      active: "庚",
    },
    {
      ...month.phases[0],
      luck: "庚戌",
      start: change,
      endExclusive,
      active: "戌",
    },
  ];
  annual.phases = phases(annual.start, annual.endExclusive);
  month.phases = phases(month.start, month.endExclusive);
  year.basis = ["流年未穿（害）年子", "運戌克日酉"];
  month.basis = [...year.basis, "流月午沖年子"];
  const view = interactiveView(d);
  const read = (date: string) => {
    const { reference } = selectReportAxis(view, "day", date);
    return factsFor({ ...request, reference }, { ...ctx, report: d }, false)
      .map(f => f.text)
      .join(" ");
  };
  expect(read(month.days[3].date)).toContain("子未穿");
  expect(read(month.days[3].date)).not.toContain("酉戌穿");
  expect(read(change).match(/酉戌穿/g)).toHaveLength(1);
  expect(read(change)).toContain(view.months[6].timing!.at(-1)!.detail);

  // 旧书保留原目录与整月安排，逐日追问不把已经过去的换段提醒带回来。
  const stamp =
    Number(change.slice(5, 7)) + " 月 " + Number(change.slice(8)) + " 日";
  month.action = "原定事项。" + stamp + "換段時，重排還沒做完的事。";
  for (const legacyPages of [true, false]) {
    const sample = { ...d, legacyPages };
    const reading = interactiveView(sample);
    const monthly = reading.months[6];
    expect(monthly.action).toContain(stamp + "换段时");
    for (const day of [3, 4, 5]) {
      const { reference } = selectReportAxis(
        reading,
        "day",
        month.days[day].date
      );
      const facts = factsFor(
        { ...request, reference },
        { ...ctx, report: sample },
        false
      );
      const fact = facts.find(f => f.sources[0].id === "m-" + monthly.id)!;
      expect(fact.text).toContain("原定事项。");
      expect(fact.text.includes(stamp + "换段时")).toBe(day <= 4);
    }
  }
});
it("月页区分按具体日子断奇门与正常询问当月", async () => {
  const capture = vi.fn(async () =>
    JSON.stringify({ answer: "本月先核对岗位交接。", citations: [0] })
  );
  const ask = (question: string) =>
    answerReportChat(
      { ...request, question, reference: { month: "2026-12" } },
      ctx,
      { hydrogen: capture, glm: capture }
    );
  for (const q of [
    "明天的奇門怎麼看？",
    "明天我要去辦事，你幫我用奇門看看順不順？",
    "下周五我去交接，能按陰盤判斷嗎？",
    "請按奇門分析，明日辦事順利嗎？",
    "用奇門幫我看看明天辦事順不順？",
    "請用奇門遁甲看一下明日的工作。",
    "明天，請按陰盤看能否交接。",
    "明日，開門落乾六宮，能否交接？",
    "按奇门判断一下二月三日吉凶",
    "用奇门看看下周三能否签字",
    "奇门看下个月的每一天",
    "用奇門看２０２７－０１－０１是否適合交接",
    "1月1日按陰盤看如何？",
    "用奇门判断2027年1月1日吉凶",
    "今天生門臨震三宮，能簽約嗎？",
  ]) {
    expect.soft((await ask(q)).status, q).toBe("refused");
  }
  expect.soft(capture).not.toHaveBeenCalled();
  capture.mockResolvedValueOnce(
    JSON.stringify({ answer: "明日开门落乾六宫，适合交接。", citations: [0] })
  );
  expect.soft((await ask("岗位交接有什么提醒？")).status).toBe("refused");
  capture.mockResolvedValueOnce(
    JSON.stringify({ answer: "按奇门看一下下周三，适合交接。", citations: [0] })
  );
  expect.soft((await ask("岗位交接可以怎样安排？")).status).toBe("refused");
  capture.mockResolvedValueOnce(
    JSON.stringify({ answer: "按奇门看，明日适合交接。", citations: [0] })
  );
  expect.soft((await ask("岗位安排先做什么？")).status).toBe("refused");
  for (const q of [
    "今天想看看本月奇門的工作方向",
    "明天要去交接，能用奇門看一下我的流月嗎？",
    "今天出发，请用奇门看一看下个月的工作",
    "明天出发，请用奇门看下个月的工作",
    "明天我要去交接，請按奇門看看本月的工作方向",
    "明天交接用八字看。用奇门看本月经营。",
    "按奇門看，明天所在的節月怎麼樣？",
    "用奇門幫我看看明天所在的節月",
    "用奇门看看下周三所属的月份",
    "用奇门看一下二月三日所在的节月",
    "今天，请按本月奇门看工作",
    "今天，请用奇门看本月的工作",
    "用奇门看一下下个月的工作",
    "奇门看明年三月的经营计划",
    "2027-01-01所在的節月，奇門怎麼看？",
    "用奇門看2027-01-12所在的節月",
    "今天开门营业，本月八字要注意什么？",
    "不用奇門，按八字看明天的安排",
  ]) {
    expect((await ask(q)).status, q).toBe("answered");
  }
});

it.each([
  {
    scope: "流年",
    year: 1991,
    month: 8,
    dates: ["2018-04-30", "2018-05-01", "2018-05-02"],
    before: "酉戌穿",
    after: "戌生酉",
    oldHit: "流年戌克日酉",
    newHit: "流年戌生日酉",
  },
  {
    scope: "流月",
    year: 1970,
    month: 5,
    dates: ["2014-10-05", "2014-10-06", "2014-10-07"],
    before: "戌生酉",
    after: "酉戌穿",
    oldHit: "年戌生流月酉",
    newHit: "年戌克流月酉",
  },
])(
  "同一$scope换运后酉戌方向改变，读本和逐日追问各取本段",
  async ({
    scope,
    year,
    month: birthMonth,
    dates,
    before,
    after,
    oldHit,
    newHit,
  }) => {
    const { readingFromIssueDay } = await import("./issueRange");
    const { toBaziEngineInput } = await import("../baziDiagnosis/input");
    const b = buildBaziChart(
      toBaziEngineInput({
        birth: { year, month: birthMonth, day: 19, hour: 10, minute: 0 },
        gender: "female",
        bornInMainlandChina: true,
      })
    );
    const change = dates[1];
    const days = new Map<
      string,
      (typeof report.months)[number]["days"][number]
    >();
    for (const start of dates) {
      const d = createFullReport(
        reader,
        {
          subjectId,
          startMonth: currentSolarMonth(start),
          pillars: Object.values(b.pillars).map(c => c.ganzhi),
          luck: b.luck.steps.map(l => ({
            start: l.startLocal.slice(0, 10),
            pillar: l.ganzhi,
            ...(l.step === 1 ? { step: l.step } : {}),
          })),
        },
        libraries(),
        undefined,
        undefined,
        undefined,
        "basic",
        { issueDay: start }
      );
      const view = interactiveView(d, { issueDay: start });
      const visible = readingFromIssueDay(d, start);
      const month = visible.months[0];
      const windows = (scope === "流年" ? view.years[0] : view.months[0])
        .timing!;
      expect(windows.map(t => t.start)).toEqual(
        start < change ? [start, change] : [start]
      );
      if (start < change) expect(windows[0].detail).toContain(before);
      expect(windows.at(-1)!.detail).toContain(after);
      if (start >= change) {
        expect(month.basis.join(" ")).not.toContain(oldHit);
        expect(month.basis).toContain(newHit);
      }
      const refs = [selectReportAxis(view, "month", month.id).reference];
      if (scope === "流年") {
        const together = factsFor(
          {
            ...request,
            reference: refs[0],
            question: "為何同時有辰戌沖和酉戌穿？",
          },
          { ...ctx, report: visible },
          true
        ).find(f => f.sources[0].id === "m-" + month.id)!;
        const reasons = together.text.split("传统取象：").at(-1)!;
        expect(reasons).toContain("流月辰冲流年戌");
        expect(reasons).toContain(newHit);
        expect(reasons.includes(oldHit)).toBe(start < change);
        expect(reasons.split("、").length).toBeLessThanOrEqual(3);
        refs.push(selectReportAxis(view, "year", month.year).reference, {
          page: view.pages!.annual,
          year: month.year,
        });
      }
      for (const reference of refs) {
        const named = {
          ...request,
          reference,
          question: "酉戌的判斷依據是什麼？",
        };
        const capture = vi.fn(async (_prompt: { payload: string }) =>
          JSON.stringify({ answer: "按传统取象核对所选时段。", citations: [0] })
        );
        const primary = vi.fn(async (_prompt: { payload: string }) => {
          throw new KnowledgeHydrogenError("busy", 429, true);
        });
        const reply = await answerReportChat(
          named,
          { ...ctx, report: visible },
          { hydrogen: primary, glm: capture }
        );
        expect(reply).toMatchObject({
          status: "answered",
          provider: "glm-5.4",
        });
        expect(primary.mock.calls).toEqual(capture.mock.calls);
        const { facts } = JSON.parse(capture.mock.calls[0][0].payload);
        const basis = facts[0].split("传统取象：").at(-1);
        expect(basis).toContain(newHit);
        if (start < change) {
          expect(basis).toContain(start + " 至 " + start + " · " + oldHit);
          expect(basis).toContain(change + " 至 ");
        } else expect(basis).not.toContain(oldHit);
      }
      for (const date of dates.filter(v => v >= start)) {
        const reference = { date, year: month.year, month: month.id };
        const fact = factsFor(
          { ...request, reference },
          { ...ctx, report: visible },
          true
        ).find(f => f.sources[0].id === "m-" + month.id)!.text;
        expect(fact).not.toContain("有助也有阻");
        if (date < change) {
          expect(fact).toContain(before);
          expect(fact).not.toContain(after);
        } else {
          expect(fact).toContain(after);
          expect(fact).not.toContain(before);
          expect(fact).not.toContain(oldHit);
        }
        const named = {
          ...request,
          reference: selectReportAxis(view, "day", date).reference,
          question: "为什么" + (date < change ? before : after) + "？",
        };
        const context = { ...ctx, report: visible };
        const details = factsFor(named, context, true)
          .find(f => f.sources[0].id === "m-" + month.id)!
          .text.split("传统取象：")
          .at(-1)!;
        expect(details).toContain(date < change ? oldHit : newHit);
        expect(details).not.toContain(date < change ? newHit : oldHit);
        expect(details.split("、").length).toBeLessThanOrEqual(3);
        const quoted = factsFor(
          { ...named, question: "為何是「" + newHit + "」？" },
          context,
          true
        ).find(f => f.sources[0].id === "m-" + month.id)!;
        const reasons = quoted.text.split("传统取象：").at(-1)!.split("、");
        expect(reasons[0]).toContain(date < change ? oldHit : newHit);
        expect(reasons.join("、")).not.toContain(
          date < change ? newHit : oldHit
        );
        expect(reasons.length).toBeLessThanOrEqual(3);
        expect(
          factsFor(named, context, false)
            .map(f => f.text)
            .join("")
        ).not.toContain("传统取象");
        const day = month.days.find(t => t.date === date)!;
        expect(day).toBeDefined();
        if (days.has(date)) expect(day).toEqual(days.get(date));
        days.set(date, day);
      }
    }
  }
);
