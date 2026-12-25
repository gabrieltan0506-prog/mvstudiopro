import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { buildBaziChart } from "../../../../shared/bazi";
import { checkLibraries, language } from "../dossier";
import { periodFrom } from "../period";
import { createFullReport } from "../report";
import { briefCalendar } from "./briefCalendar";
import { briefHealth } from "./briefHealth";
import { bookLimits } from "./limits";
import { renderBook } from "./index";
import { seasonKitchen, seasonKitchenSources } from "./seasonKitchen";

const read = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL("../" + name + "/" + name + ".json", import.meta.url),
      "utf8"
    )
  );
const lib = checkLibraries(read("seasons"), read("prevention"));
const chart = buildBaziChart({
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
const person = {
  subjectId: "book-health-test",
  pillars: Object.values(chart.pillars).map(p => p.ganzhi),
  luck: chart.luck.steps.map(s => ({
    start: s.startLocal.slice(0, 10),
    pillar: s.ganzhi,
  })),
  startMonth: "2026-12",
};
const { subjectId } = person;

it.each(["zh-Hant", "zh-Hans"] as const)(
  "逐月養生保留四十八份生活安排與就醫，來源留在服務端（%s）",
  locale => {
    const text = language(locale);
    const { html } = renderBook({ subjectId, role: "user" }, person, lib, {
      privateBookOwner: locale === "zh-Hant" ? subjectId : undefined,
      answers: {
        subjectId,
        values: {
          limitedActivity: "yes",
          supplement: "我只方便午休",
          appointments: [{ date: "2027-03-05", kind: "visit" }],
        },
      },
    });
    const sections = new Map(
      Array.from(
        html.matchAll(/<section id="([^"]+)"[\s\S]*?<\/section>/g)
      ).map(m => [m[1], m[0]])
    );
    const months = periodFrom(person.startMonth).slice(0, 24);
    const reading = createFullReport({ subjectId, role: "user" }, person, lib);
    const dates = months.map(m => sections.get("m-" + m.id) ?? "");
    const plain = (s: string) => s.replace(/<[^>]*>/g, "");
    expect(dates.filter(Boolean)).toHaveLength(24);
    expect(dates.join("").match(/class="bc-term"/g)).toHaveLength(48);
    expect(dates[0]).toContain(text("先在午休留一段空檔"));
    expect(dates.join("").match(/class="bc-visits"/g)).toHaveLength(1);
    const dishes = new Set<string>();
    for (const [i, m] of Array.from(months.entries())) {
      const body = dates[i];
      const band = plain(
        body.split('class="bc-period"')[1].split('class="bc-range"')[0]
      );
      for (const [j, phase] of Array.from(reading.months[i].phases.entries())) {
        expect(band).toContain(text(phase.luck));
        expect(band).toContain(text("看" + phase.active));
        if (j)
          expect(band).toContain(
            phase.start.slice(5).replace("-", "/") + " 起"
          );
      }
      expect(body).toContain('href="#year-' + m.year + '"');
      expect(body).toContain(String(i + 1).padStart(2, "0") + " / 24");
      if (i) expect(body).toContain('href="#m-' + months[i - 1].id + '"');
      if (i < 23) expect(body).toContain('href="#m-' + months[i + 1].id + '"');
      const visit = "2027-03-05";
      const reservations = plain(
        body.match(/<div class="bc-visits">([\s\S]+?)<\/div>/)?.[1] ?? ""
      );
      if (m.start <= visit && visit < m.endExclusive) {
        expect(reservations).toContain(visit);
        expect(reservations).toContain(text("覆診"));
      } else expect(reservations).toBe("");
      const cue =
        body.match(/<div class="bc-cue">([\s\S]+?)<\/div>/)?.[1] ?? "";
      expect(plain(cue)).toMatch(/活動.*醫囑|活动.*医嘱/);
      for (const t of m.terms) {
        const key = "term-" + m.id + "-" + t.longitude;
        const date = t.at.slice(0, 10);
        const panel =
          body
            .split('id="' + key + '"')[1]
            ?.split('class="bc-term"')[1]
            ?.split('id="term-')[0] ?? "";
        expect(body).toContain('href="#' + key + '"');
        expect(body).toContain('id="day-' + date + '"');
        expect(panel).toContain('href="#day-' + date + '"');
        const visible = plain(panel);
        const item = lib.seasons.terms.find(v => v.longitude === t.longitude)!;
        expect(visible).toContain(text(item.name));
        expect(visible).toContain(t.at.slice(0, 16).replace("T", "　"));
        const k = seasonKitchen(t.name, i < 12 ? 0 : 1, reading.kitchen);
        for (const value of [
          k.clothing,
          k.dish,
          k.reason,
          k.ingredients,
          k.method,
          k.alternative,
        ])
          expect(visible).toContain(text(value));
        expect(visible).toMatch(/作息.{6,}穿衣/);
        expect(visible).not.toMatch(/沿平路慢走十|平路走一小圈/);
        dishes.add(k.dish);
      }
    }
    expect(dishes.size).toBe(48);
    expect(html).not.toMatch(
      /(?:id|href)="#?(?:sources|ref-|c-)|查證索引|查证索引/
    );
    const medical = sections.get("medical") ?? "";
    expect(medical).toContain(
      locale === "zh-Hant" ? "儘早到正規醫療機構就醫" : "尽早到正规医疗机构就医"
    );
    expect(medical).not.toContain(text("量力散步"));
    expect(medical).toContain(text("活動需要協助的時段"));
    expect(medical).toContain(text("奇門遁甲"));
    expect(medical).toContain(text("健康相關佈局另詢"));
    expect(medical).toContain(text("逐年調養"));
    expect(medical).not.toMatch(/子平|素問|素问|NHS|USPSTF|滴天髓/);
    for (const t of lib.prevention.topics) {
      if (t.id === "activity" || t.id === "heat")
        expect(medical).toContain(text(t.seekCare));
      expect(t.sourceIds.length).toBeGreaterThan(0);
      for (const sourceId of t.sourceIds)
        expect(lib.prevention.sources.some(v => v.id === sourceId)).toBe(true);
    }
    const urls = [
      ...lib.prevention.sources,
      lib.seasons.sources.suwen1,
      lib.seasons.sources.suwen2,
    ].map(s => s.url);
    for (const url of [
      ...urls,
      ...Object.values(seasonKitchenSources).filter(s =>
        s.startsWith("https://")
      ),
    ]) {
      expect(url).toMatch(/^https:\/\//);
      expect(html.includes(url)).toBe(false);
    }
    for (const passage of Object.values(lib.seasons.passages))
      expect(medical).not.toContain(text(passage.quote));
  }
);

it("精簡本的密集預約分頁，原有月曆和醫療頁碼不變，同月三項仍在原頁", () => {
  const appointments = Array.from({ length: 23 }, (_, i) => ({
    date: "2027-01-" + String(i + 6).padStart(2, "0"),
    kind: "visit",
  }));
  const small = Array.from({ length: 3 }, (_, i) => ({
    date: "2027-02-0" + (5 + i),
    kind: "checkup",
  }));
  const book = renderBook({ subjectId, role: "user" }, person, lib, {
    answers: {
      subjectId,
      values: { appointments: [...small, ...appointments.reverse()] },
    },
  });
  expect(book.order.slice(36)).toEqual([
    "medical",
    "alerts",
    "agenda-2027-01-0",
    "agenda-2027-01-1",
  ]);
  const sections = new Map(
    Array.from(
      book.html.matchAll(/<section id="([^"]+)"[\s\S]*?<\/section>/g)
    ).map(m => [m[1], m[0]])
  );
  expect(sections.get("m-2027-01")).toContain('href="#agenda-2027-01-0"');
  const entries = book.order
    .slice(38)
    .map(id => sections.get(id)!)
    .join("");
  expect(entries.match(/2027-01-\d\d/g)).toEqual(
    appointments.map(r => r.date).sort()
  );
  expect(entries.match(/href="#m-2027-01"/g)).toHaveLength(2);
  for (const a of small) expect(sections.get("m-2027-02")).toContain(a.date);
});

it.each([
  [undefined, false, false],
  ["希望晚飯後安排", false, false],
  ["雞蛋過敏", false, true],
  ["需要輪椅，行動不便", true, false],
  ["對雞蛋過敏，不能步行", true, true],
] as const)(
  "排版片段按同一份限制保留穿衣、日期及求助資訊（%s）",
  (supplement, limited, suppressed) => {
    const answers = supplement
      ? { subjectId, values: { supplement } }
      : undefined;
    const d = createFullReport(
      { subjectId, role: "user" },
      person,
      lib,
      answers
    );
    const limits = bookLimits(answers?.values);
    expect(limits).toEqual({ limited, suppressed });
    const calendar = briefCalendar(d, undefined, limits)
      .map(p => p.body)
      .join("");
    const medical = briefHealth(d, limits)[0].body;
    expect(calendar.match(/<b>穿衣<\/b>/g)).toHaveLength(48);
    expect(calendar.match(/<b>作息<\/b>/g)).toHaveLength(48);
    expect(
      new Set(
        Array.from(calendar.matchAll(/<b>作息<\/b>　([^<]+)/g), m => m[1])
      ).size
    ).toBeGreaterThan(8);
    expect(calendar.match(/data-date=/g)).toHaveLength(
      d.months.reduce((n, m) => n + m.days.length, 0)
    );
    expect(calendar.match(/class="bc-dish"/g) ?? []).toHaveLength(
      suppressed ? 0 : 48
    );
    if (suppressed) {
      expect(calendar).not.toMatch(/<b>替換<\/b>|<b>做法<\/b>|雞蛋|毫升/);
      expect(medical).toContain(
        lib.prevention.topics.find(t => t.id === "diet")!.seekCare
      );
      expect(medical).not.toContain("外食加一份蔬菜");
    }
    if (limited) {
      expect(calendar).not.toMatch(
        /沿平路慢走|平路走一小圈|改在清早或傍晚散步/
      );
      expect(medical).not.toMatch(/量力散步|150 分鐘/);
    } else expect(medical).toContain("量力散步");
    if (supplement) expect(calendar + medical).not.toContain(supplement);
    for (const id of ["activity", "heat"])
      expect(medical).toContain(
        lib.prevention.topics.find(t => t.id === id)!.seekCare
      );
  }
);

it("同節氣按歲運改食衣，換運日可見，缺段不能暗換通用菜", () => {
  const { kitchen } = createFullReport(
    { subjectId, role: "user" },
    person,
    lib
  );
  expect(kitchen.cycles).toHaveLength(48);
  const cycle = kitchen.cycles![0];
  const a = seasonKitchen(cycle.term, 0, {
    ...kitchen,
    cycles: [
      {
        ...cycle,
        main: 0,
        partner: 4,
        change: { date: "2026-12-10", main: 3, partner: 4 },
      },
    ],
  });
  const b = seasonKitchen(cycle.term, 0, {
    ...kitchen,
    cycles: [{ ...cycle, main: 3, partner: 4, change: undefined }],
  });
  expect(a.dish).not.toBe(b.dish);
  expect(a.ingredients).not.toBe(b.ingredients);
  expect(a.clothing).toContain("12月10日起");
  expect(a.alternative).toContain("12月10日起");
  expect(() =>
    seasonKitchen(cycle.term, 1, { ...kitchen, cycles: [cycle] })
  ).toThrow("缺少本節氣");
});

it.each([
  ["2026-12-07", 29, 2],
  ["2026-12-21", 15, 2],
  ["2026-12-22", 14, 1],
  ["2026-12-23", 13, 1],
  ["2027-01-04", 1, 1],
] as const)(
  "按北京出书日 %s 截取首月，保留实际节月和当天",
  (issueDay, count, terms) => {
    const { html } = renderBook({ subjectId, role: "user" }, person, lib, {
      issueDay,
    });
    const first =
      html.match(/<section id="m-2026-12"[\s\S]*?<\/section>/)?.[0] ?? "";
    const dates = Array.from(
      first.matchAll(/data-date="([0-9-]+)"/g),
      v => v[1]
    );
    expect(dates).toHaveLength(count);
    expect(dates[0]).toBe(issueDay);
    expect(dates.at(-1)).toBe("2027-01-04");
    expect(first.match(/class="bc-term"/g)).toHaveLength(terms);
    expect(
      Array.from(html.matchAll(/href="#day-([0-9-]+)"/g), v => v[1]).every(
        d => d >= issueDay
      )
    ).toBe(true);
    if (issueDay > "2026-12-07") expect(html).not.toContain("2026-12-07");
  }
);
it("不能以节月外日期排出空白首月", () => {
  expect(() =>
    renderBook({ subjectId, role: "user" }, person, lib, {
      issueDay: "2027-01-05",
    })
  ).toThrow("出書日");
});
