import { dayTiming } from "../../../../shared/fullReportView";
import { interactiveView } from "../interactive";
import { interfaceText } from "../language";
import { tombPeriod } from "../engine/tombReading";
import { factsFor } from "../chatFacts";
import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildBaziChart } from "../../../../shared/bazi";
import { checkLibraries } from "../dossier";
import { createFullReport } from "../report";
import { workingMap } from "./workingMap";
import { pageHtml } from "./page";

const read = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL("../" + name + "/" + name + ".json", import.meta.url),
      "utf8"
    )
  );
const lib = checkLibraries(read("seasons"), read("prevention"));
function chartOf(year: number, month: number, day: number, hour: number) {
  const chart = buildBaziChart({
    year,
    month,
    day,
    hour,
    minute: 0,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
  });
  const subjectId = "sample-working-map";
  return createFullReport(
    { subjectId, role: "user" },
    {
      subjectId,
      pillars: Object.values(chart.pillars).map(p => p.ganzhi),
      luck: chart.luck.steps.map(l => ({
        start: l.startLocal.slice(0, 10),
        pillar: l.ganzhi,
      })),
      startMonth: "2026-12",
    },
    lib
  );
}

it("日问同一提醒只写一次，年度墓库提示和年、月轻重仍保留", () => {
  const date = "2027-07-07";
  for (const report of [chartOf(1946, 7, 23, 0), chartOf(1991, 10, 19, 20)]) {
    const view = interactiveView(report);
    const month = view.months.find(m => m.start === date)!;
    const year = view.years.find(y => y.year === month.year)!;
    const timing = dayTiming(date, year.timing, month.timing);
    expect(timing.same).toBe(true);
    expect(timing.month?.weight).toBe("优先处理");
    const notes = factsFor(
      {
        requestId: "test-shared-advice",
        conversationId: "test-reader",
        scope: "report",
        reference: { year: year.year, month: month.id, date },
        question: "这天有什么需要留意？",
        confirmedPoints: 0,
      },
      { report, points: 0, allowDay: true },
      false
    );
    const body = notes.find(f => f.sources[0].id === "m-" + month.id)!.text;
    expect(body.split(timing.month!.detail)).toHaveLength(2);
    const tomb = tombPeriod(
      report.analysis,
      year.pillar,
      report.annualPeriods.find(p => p.year === year.year)!.phases,
      date
    );
    expect(tomb).not.toBe("");
    expect(body).toContain(interfaceText(tomb));
    if (report.analysis.cards[0].pillar === "丙戌") {
      expect(timing.yearLabel).toBe("流年留意");
      expect(body).toContain("流年留意，本月优先处理");
    } else expect(timing.yearLabel).toBe("");
    expect(notes[0].text).toContain(month.days[0].score.toFixed(1));
  }
});

it("月時跨柱弧線的圖註避開家裡標題", () => {
  const { body } = workingMap(chartOf(1988, 4, 11, 6));
  expect(body).toMatch(/x="577" y="34"[^>]*>④ 合/);
  expect(body).toMatch(/x="811" y="37"[^>]*>家裡 · 日 時/);
});

it("官生印再生身，同一編號串起兩段並在表中完整讀回", () => {
  const report = chartOf(1988, 3, 25, 5);
  const page = workingMap(report);
  expect(page.body.match(/>① 生<\/text>/g)).toHaveLength(2);
  expect(page.body).toContain("時支卯（七殺） → 時干丁（偏印） → 日干己");
  expect(pageHtml(page, 4, "zh-Hans", true).replace(/<[^>]+>/g, "")).toContain(
    "时支卯（七杀） → 时干丁（偏印） → 日干己"
  );
});

it("十一條路逐條入表，保留自合的藏干及各項結果", () => {
  const report = chartOf(1993, 9, 4, 2);
  expect(report.analysis.routes).toHaveLength(11);
  const { body } = workingMap(report);
  expect(body).toContain("wm-table wm-dense");
  expect(body).toContain("日干戊 → 日支子中藏癸");
  expect(body.match(/class="wm-row"/g)).toHaveLength(12);
  const outcomes = Array.from(
    body.matchAll(/<div><b>([^<]+)。<\/b>/g),
    m => m[1]
  );
  expect(outcomes).toEqual(report.analysis.routes.map(r => r.result));
});

it("年日同支时自合只连年柱。图、正文和按页问答共用同一藏干", () => {
  const d = chartOf(1946, 7, 23, 12);
  expect(d.analysis.cards.map(c => c.pillar)).toEqual([
    "丙戌",
    "乙未",
    "戊戌",
    "戊午",
  ]);
  const before = JSON.stringify(d.analysis.routes);
  const page = workingMap(d);
  expect(page.body.match(/>丙合戌中辛<\/text>/g)).toHaveLength(1);
  expect(page.body).toContain('d="M 109 176 L 109 310"');
  const text = page.body.replace(/<[^>]*>/g, "");
  expect(text).toContain("年柱丙戌自合");
  expect(text).toContain("印合傷官，合則有情");
  expect(text).toContain("月干乙生年干丙");
  expect(text).not.toContain("化出水");
  expect(pageHtml(page, 4, "zh-Hans", true).replace(/<[^>]+>/g, "")).toContain(
    "印合伤官"
  );
  const rel = d.analysis.chapters.find(c => c.id === "relationship")!;
  expect(rel.basis.join("")).not.toMatch(/年丙|年戌/);
  expect(rel.basis.join("")).toContain("日戌");
  const req = {
    requestId: "working-test",
    conversationId: "working-conv",
    scope: "report" as const,
    reference: { page: 5 },
    question: "年柱如何自合？",
    confirmedPoints: 0,
  };
  const facts = factsFor(req, { report: d, points: 0 }, false);
  expect(facts.find(f => f.sources[0].id === "working-self-0")?.text).toContain(
    "年干丙（偏印）合本柱戌中辛（伤官）"
  );
  expect(JSON.stringify(d.analysis.routes)).toBe(before);
  const custom = {
    conclusion: "原有解讀",
    closing: "原有安排",
    rows: [["刑", "兩支", "分看。"] as [string, string, string]],
    captions: Array(8).fill("柱位"),
    paths: [],
    routines: {},
  };
  expect(workingMap(d, custom).body).toContain("丙合戌中辛");
  expect(custom.paths).toHaveLength(0);
  expect(custom.rows).toHaveLength(1);
});

it("同柱已经取财时沿用原行，不重计", () => {
  const d = chartOf(1993, 9, 4, 2);
  const { body } = workingMap(d);
  expect(body.match(/>戊合子中癸<\/text>/g)).toHaveLength(1);
  expect(body.match(/class="wm-row"/g)).toHaveLength(
    1 + d.analysis.routes.length
  );
});

it("课程九种自合都标出本柱实际相合的藏干，年柱不受财官行数限制", () => {
  const samples = [
    [1954, "甲午", "己"],
    [1946, "丙戌", "辛"],
    [1947, "丁亥", "壬"],
    [1948, "戊子", "癸"],
    [1959, "己亥", "甲"],
    [1941, "辛巳", "丙"],
    [1942, "壬午", "丁"],
    [1982, "壬戌", "丁"],
    [1953, "癸巳", "戊"],
  ] as const;
  for (const [year, pillar, hidden] of samples) {
    const report = chartOf(year, 8, 16, 10);
    expect(report.analysis.cards[0].pillar).toBe(pillar);
    const { body } = workingMap(report);
    expect(body).toContain(
      ">" + pillar[0] + "合" + pillar[1] + "中" + hidden + "</text>"
    );
    expect(body.replace(/<[^>]*>/g, "")).toContain("年柱" + pillar + "自合");
  }
}, 30000);

it("两戌已开仍论刑，自合不解刑，隔位穿不机械减半", () => {
  const d = chartOf(1946, 7, 23, 0);
  expect(d.analysis.cards.map(c => c.pillar)).toEqual([
    "丙戌",
    "乙未",
    "戊戌",
    "壬子",
  ]);
  const before = JSON.stringify(d.analysis);
  const body = workingMap(d).body;
  expect(body).toContain("丙合戌中辛");
  expect(body).toContain("未中丁火制戌中辛金");
  expect(body).toContain("隔柱先看輕");
  expect(body).toContain("子水強時");
  expect(body).not.toMatch(/開庫|未開戌|戌開未|戌刑未/);
  expect(d.analysis.chapters.find(c => c.id === "workings")?.body).toContain(
    "仍與未相刑"
  );
  expect(
    body.match(
      /stroke="#[a-f0-9]+" stroke-width="2.7" marker-end="url\(#wm-tip-1\)"/g
    )?.length
  ).toBeGreaterThanOrEqual(2);
  const chat = (reference: { page?: number; year?: number }) =>
    factsFor(
      {
        requestId: "working-test",
        conversationId: "working-conv",
        scope: "report",
        reference,
        question: "未戌相刑，子未穿是否有影响？",
        confirmedPoints: 0,
      },
      { report: d, points: 0 },
      false
    )
      .map(f => f.text)
      .join("");
  expect(chat({ page: 5 })).toContain("未中丁火制戌中辛金");
  expect(chat({ page: 4 })).toContain("伤官配印为主，兼时上偏财、魁罡日");
  const phases = [
    { start: "2031-02-04", active: "丁" },
    { start: "2031-11-04", active: "子" },
  ];
  expect(tombPeriod(d.analysis, "辛亥", phases, "2031-11-03")).toBe("");
  expect(tombPeriod(d.analysis, "辛亥", phases, "2031-11-04")).toContain(
    "未中丁火受制"
  );
  expect(tombPeriod(d.analysis, "丁未", phases, "2031-05-04")).toContain(
    "運看丁，流年丁未"
  );
  expect(chat({ page: 8 })).toContain("学问与谈吐");
  expect(chat({ year: 2027 })).toContain("子未穿加重");
  expect(JSON.stringify(d.analysis)).toEqual(before);
  for (const l of d.analysis.links.filter(l => l.label === "刑")) {
    l.chars.reverse();
    l.positions.reverse();
  }
  expect(workingMap(d).body).toContain("未較強");
});
