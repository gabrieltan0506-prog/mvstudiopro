import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildBaziChart } from "../../../shared/bazi";
import {
  basicScoreBands,
  reportSeries,
  selectReportAxis,
} from "../../../shared/fullReportView";
import { checkLibraries } from "./dossier";
import { interfaceText } from "./language";
import { bookSequence } from "./book/sequence";
import { interactiveView } from "./interactive";
import { createFullReport } from "./report";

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
const answers = {
  subjectId,
  values: {
    appointments: [{ kind: "visit", date: "2027-01-01" }],
    supplement: "hidden-test-only",
  },
};
const report = createFullReport(
  owner,
  input,
  lib,
  answers,
  undefined,
  subjectId
);
const view = interactiveView(report);

describe("网页按纸本范围展示", () => {
  it("工作交付和感情同月出现时，网页和提醒跟随交付主题", () => {
    const m = report.months.find(m => m.id === "2027-05")!;
    expect(m.events.some(e => e.theme === "感情")).toBe(true);
    const row = view.months.find(x => x.id === m.id)!;
    expect(row.tag).toBe("先定一项");
    expect(row.events.map(e => e.theme)).toEqual(["事业"]);
    expect(row.check).toContain(row.events[0].act);
    expect(row.action + row.remedy).not.toContain(row.events[0].act);
    expect(
      view.reminders
        .filter(r => r.kind === "conditional" && r.month === m.id)
        .map(r => r.detail)
    ).toEqual([row.events[0].trigger]);
  });
  it("当期养生只采用同一时令的引文和对应主题的公开证据，跨交节日正确切换", () => {
    const { guide } = view;
    expect(guide.excerpts).toHaveLength(5);
    expect(guide.comparisons).toHaveLength(9);
    expect(guide.calendar.url).toEqual(lib.seasons.sources.hko.url);
    for (const item of view.wellness) {
      expect(selectReportAxis(view, "day", item.start).wellness).toEqual([
        item,
      ]);
      const term = lib.seasons.terms.find(t => t.longitude === item.longitude)!;
      const excerpt = lib.seasons.passages[term.passageId];
      const projected = guide.excerpts[item.excerpt];
      expect(projected.quote).toBe(interfaceText(excerpt.quote));
      expect(projected.plain).toBe(interfaceText(excerpt.plain));
      expect(projected.citations.map(c => c.url)).toEqual(
        [excerpt.sourceId, excerpt.corroborationId].map(
          id => lib.seasons.sources[id].url
        )
      );
      const topic = lib.prevention.topics.find(t => t.id === term.focus)!;
      const live = guide.comparisons[item.comparison];
      for (const key of [
        "title",
        "audience",
        "traditional",
        "modern",
        "evidence",
        "agreement",
        "difference",
        "uncertainty",
        "exceptions",
        "seekCare",
      ] as const)
        expect(live[key]).toBe(interfaceText(topic[key]));
      expect(live.citations.map(c => c.url)).toEqual(
        topic.sourceIds.map(
          id => lib.prevention.sources.find(s => s.id === id)!.url
        )
      );
      expect(
        live.citations.every(
          c =>
            c.checkedAt && c.region && c.version && c.url.startsWith("https://")
        )
      ).toBe(true);
      expect(live.readings.map(i => guide.excerpts[i].quote)).toEqual(
        topic.traditionRefs.map(k =>
          interfaceText(
            lib.seasons.passages[k as keyof typeof lib.seasons.passages].quote
          )
        )
      );
    }
  });
  it("自选主题覆盖时令默认，不把问卷原文送给网页、不给其他主题套用典籍", () => {
    const changed = interactiveView(
      createFullReport(owner, input, lib, {
        subjectId,
        values: { goal: "diet", supplement: "hidden-preferences" },
      })
    );
    expect(changed.guide.comparisons).toHaveLength(1);
    expect(changed.guide.comparisons[0].title).toBe(
      interfaceText(lib.prevention.topics.find(t => t.id === "diet")!.title)
    );
    expect(
      changed.wellness.every(
        t => t.comparison === 0 && t.alternative && t.track
      )
    ).toBe(true);
    expect(JSON.stringify(changed)).not.toContain("hidden-preferences");
    expect(
      view.guide.comparisons.find(t => t.title.includes("冷藏"))?.readings
    ).toEqual([]);
  });
  it("参考资料版本错配、来源篡改及无关主题不得下发", () => {
    const stale = structuredClone(report);
    Object.assign(stale.version, { seasons: "obsolete" });
    expect(() => interactiveView(stale)).toThrow("命书内容或阅读范围不完整");
    const edited = structuredClone(report);
    edited.reference.seasons.sources.suwen1.url =
      "https://example.invalid/unsupported";
    expect(() => interactiveView(edited)).toThrow();
    const wrong = structuredClone(report);
    wrong.months[0].terms[0].plan.focus = "screening";
    expect(() => interactiveView(wrong)).toThrow("命书内容或阅读范围不完整");
  });

  it("流年、节月及重点日按实际页序定位，跨公历年也引用原节月", () => {
    const order = bookSequence(report);
    const pages = view.pages!;
    expect(
      [
        pages.natal,
        pages.strength,
        pages.themes,
        pages.annual,
        pages.actions,
        pages.alerts,
      ].map(n => order[n - 1])
    ).toEqual([
      "natal",
      "strength",
      "themes",
      "annual",
      "annual-actions",
      "alerts",
    ]);
    for (const { year } of view.years)
      expect(selectReportAxis(view, "year", year).reference).toEqual({
        year,
        page: pages.actions,
      });
    for (const m of view.months) {
      const page = pages.months[m.id];
      expect(order[page - 1]).toBe("m-" + m.id);
      const ref = { year: m.year, month: m.id, page };
      expect(selectReportAxis(view, "month", m.id).reference).toEqual(ref);
      for (const { date } of m.days)
        expect(selectReportAxis(view, "day", date).reference).toEqual({
          ...ref,
          date,
        });
    }
    expect(selectReportAxis(view, "day", "2027-01-01").reference).toEqual({
      year: 2026,
      month: "2026-12",
      date: "2027-01-01",
      page: 13,
    });
  });
  it("精简本分段一致，全期每日只显示交节对应的一份菜汤、起居和提示", () => {
    expect(basicScoreBands).toEqual([1, 1.5, 2.5, 3.5, 4.5]);
    expect(new Set(view.wellness.map(t => t.menu?.dish)).size).toBe(48);
    for (const { id } of reportSeries(view, "day")) {
      const periods = selectReportAxis(view, "day", id).wellness;
      expect(periods).toHaveLength(1);
      const [t] = periods;
      expect(t.menu?.ingredients).toContain("1人份");
      expect(t.advice.length).toBeGreaterThan(10);
      expect(
        [t.caution, t.menu?.alternative, t.menu?.method, t.clothing].every(
          Boolean
        )
      ).toBe(true);
    }
  });
  it("只在对应日期显示重点日，保留条件和行动", () => {
    const marks = view.reminders.filter(r => r.kind === "focus");
    expect(marks.length).toBeGreaterThan(0);
    expect(marks.map(r => r.start)).toEqual(
      report.months.flatMap(m => m.attention.map(a => a.start))
    );
    for (const mark of marks) {
      expect(mark.detail.split("，").length).toBeGreaterThan(1);
      expect(selectReportAxis(view, "day", mark.start).reminders).toContain(
        mark
      );
      if (mark.endExclusive < view.months.at(-1)!.endExclusive)
        expect(
          selectReportAxis(view, "day", mark.endExclusive).reminders
        ).not.toContain(mark);
    }
  });

  it("只给结论，未判承载不计总分，保留纸本日期、分值与主题", () => {
    expect(view.years).toHaveLength(5);
    expect(view.months).toHaveLength(24);
    expect(view.wellness).toHaveLength(48);
    expect(view.locale).toBe("zh-Hans");
    expect(view.years[0].summary).toBeTruthy();
    expect(view.analysis.cards.map(c => c.pillar)).toEqual(input.pillars);
    expect(reportSeries(view, "day").map(d => d.score)).toEqual(
      report.months.flatMap(m => m.days.map(d => d.score))
    );
    expect(reportSeries(view, "day")).toHaveLength(730);
    const sensitive = structuredClone(report);
    sensitive.analysis.capacity.rows[0].marks = [null, null, 0];
    sensitive.analysis.capacity.rows[0].total = 0;
    sensitive.analysis.chapters[0].body = "hidden-test-only";
    sensitive.years[0].basis = ["hidden-test-only"];
    sensitive.months[0].basis = ["hidden-test-only"];
    const projected = interactiveView(sensitive);
    expect(projected.analysis.gates[0].total).toBeNull();
    expect(JSON.stringify(projected)).not.toMatch(
      /hidden-test-only|reader-test-only|"(?:basis|details|sources|explanations|note|reasons|routes|weights|reference|subjectId|arrival|originText)"|個性化|通根|伏吟/
    );
    for (const r of view.reminders.filter(r => r.kind === "conditional")) {
      expect(
        view.months
          .find(m => m.id === r.month)
          ?.events.some(e => e.trigger === r.detail && e.theme === r.title)
      ).toBe(true);
    }
  });
  it("跨公历年按节月定位，换日不沿用上次预约，拒绝范围外的日月", () => {
    const day = selectReportAxis(view, "day", "2027-01-01");
    expect(day.month?.id).toBe("2026-12");
    expect(day.year.year).toBe(2026);
    expect(
      day.reminders.filter(r => r.kind === "appointment").map(x => x.title)
    ).toEqual(["已约复诊"]);
    expect(
      selectReportAxis(view, "day", "2027-01-02").reminders.some(
        r => r.kind === "appointment"
      )
    ).toBe(false);
    expect(selectReportAxis(view, "month", "2027-01").year.year).toBe(2026);
    expect(reportSeries(view, "month", 2030)).toEqual([]);
    expect(() =>
      selectReportAxis(view, "day", view.months.at(-1)!.endExclusive)
    ).toThrow("所选日期不在本次阅读范围");
    expect(() => selectReportAxis(view, "month", "2030-01")).toThrow(
      "所选日期不在本次阅读范围"
    );
  });
  it("旧稿、缺日、越界或未授权长版不能混入", () => {
    const broken = structuredClone(report);
    broken.months[0].days.pop();
    expect(() => interactiveView(broken)).toThrow("命书内容或阅读范围不完整");
    expect(() =>
      interactiveView({ ...report, version: { ...report.version, book: 2 } })
    ).toThrow("命书内容或阅读范围不完整");
    const long = createFullReport(
      owner,
      input,
      lib,
      undefined,
      undefined,
      undefined,
      "extended"
    );
    expect(() => interactiveView(long)).toThrow("需要长版权益");
    const allowed = interactiveView(long, { extendedAuthorized: true });
    expect(allowed.months).toHaveLength(73);
    expect(allowed.pages).toBeUndefined();
    expect(
      selectReportAxis(allowed, "day", "2027-01-01").reference
    ).not.toHaveProperty("page");
    expect(JSON.stringify(allowed)).not.toMatch(/"basis"|通根|伏吟/);
  });
});

describe("节气与个人计划引用", () => {
  it("互动来源按节气区分限水和急救，跨年不串用相同主题的附加资料", () => {
    for (const t of view.wellness) {
      const links = t.citations ?? [];
      const urls = links.map(s => s.url);
      const combined = [
        ...links,
        ...view.guide.comparisons[t.comparison].citations,
      ];
      expect(urls.includes(lib.seasons.sources.fluidLimit.url)).toBe(
        ["立夏", "小暑"].includes(t.name)
      );
      expect(urls.includes(lib.seasons.sources.heatAid.url)).toBe(
        t.name === "大暑"
      );
      const focus = lib.seasons.terms.find(
        item => item.longitude === t.longitude
      )!.focus;
      const source = lib.seasons.sources[focus];
      expect(links.find(c => c.url === source.url)).toMatchObject({
        title: interfaceText(source.title),
        locator: interfaceText(source.scope),
        version: interfaceText(source.version),
        checkedAt: source.checkedAt,
      });
      expect(new Set(combined.map(c => JSON.stringify(c))).size).toBe(
        combined.length
      );
      expect(
        links.every(
          c => c.locator && c.region && c.publisher && c.version && c.checkedAt
        )
      ).toBe(true);
    }
  });
  it("互动限制覆盖两个日历入口，冷热附加提醒不污染个人主题", () => {
    for (const [climate, key] of [
      ["hot", "heat"],
      ["cold", "cold"],
    ] as const) {
      const d = createFullReport(owner, input, lib, {
        subjectId,
        values: {
          climate,
          goal: "sleep",
          supplement: "gluten free hidden-test-only",
        },
      });
      const projected = interactiveView(d);
      const expected = lib.prevention.topics.find(t => t.id === key)!;
      expect(projected.guide.comparisons).toHaveLength(1);
      expect(projected.guide.comparisons[0].title).toBe(
        interfaceText(lib.prevention.topics.find(t => t.id === "sleep")!.title)
      );
      expect(JSON.stringify(projected)).not.toMatch(
        /hidden-test-only|suppressMenu|climateFocus|gluten/
      );
      for (const t of projected.wellness) {
        expect(t.menu).toBeUndefined();
        expect(t.clothing).toBeTruthy();
        expect(t.caution).toContain(interfaceText(expected.exceptions));
        const urls = t.citations?.map(s => s.url) ?? [];
        expect(urls).toContain(lib.seasons.sources[key].url);
        expect(urls).not.toContain(lib.seasons.sources.fluidLimit.url);
        expect(urls).not.toContain(lib.seasons.sources.heatAid.url);
        expect(
          selectReportAxis(projected, "day", t.start).wellness[0].citations
        ).toEqual(t.citations);
      }
      expect(projected.months.flatMap(m => m.terms)).toEqual(
        projected.wellness
      );
    }
  });
  it("互动投影拒绝与本期无关的主题和无依据的额外提醒", () => {
    const wrong = structuredClone(report);
    wrong.months[0].terms[0].plan.focus = "sun";
    expect(() => interactiveView(wrong)).toThrow("命书内容或阅读范围不完整");
    const other = structuredClone(report);
    other.months[0].terms[0].plan.extraCaution = "未核验";
    expect(() => interactiveView(other)).toThrow("命书内容或阅读范围不完整");
  });
});

it("按出书日截取新书，原书旧页序和节气时刻不变", () => {
  const issueDay = "2026-12-25";
  const v = interactiveView(report, { issueDay });
  expect(v.months[0].terms).toHaveLength(1);
  expect(v.wellness[0].at).toBe(view.wellness[1].at);
  expect(v.wellness[0].start).toBe(issueDay);
  expect(v.years[0].phases[0].start).toBe(issueDay);
  expect(reportSeries(v, "day")[0].id).toBe(issueDay);
  expect(() => selectReportAxis(v, "day", "2026-12-24")).toThrow();
  expect(selectReportAxis(v, "day", issueDay).reference.page).toBe(13);
  expect(
    interactiveView({ ...report, legacyPages: true }, { issueDay }).months[0]
      .start
  ).toBe(report.months[0].start);
  expect(() => interactiveView(report, { issueDay: "2027-03-01" })).toThrow();
  expect(v.palette.cycle?.map(c => c.element).sort()).toEqual(
    Array.from("木火土金水").sort()
  );
  expect(v.palette.cycle?.[0].ink).toBe(v.palette.main);
  expect(v.years.some(y => y.timing?.length)).toBe(true);
  expect(v.months.some(m => m.timing?.length)).toBe(true);
});
