import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildBaziChart } from "../../../../shared/bazi";
import { checkLibraries } from "../dossier";
import { authorizeBookCommission } from "../language";
import JSZip from "jszip";
import { tableau } from "./tableau";
import { ratingBand, ratingRange } from "../../../../shared/fullReportView";
import { prepareBook, renderBook } from "./index";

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
const subjectId = "example-order-reader";
const person = {
  subjectId,
  pillars: Object.values(chart.pillars).map(p => p.ganzhi),
  luck: chart.luck.steps.map(l => ({
    start: l.startLocal.slice(0, 10),
    pillar: l.ganzhi,
  })),
  startMonth: "2026-12",
  locale: "zh-Hant" as const,
};
const requestedBy = "example-order-owner";
const orderId = "example-order-01";
const authorized = () => ({
  privateBookOwner: requestedBy,
  orderId,
  commission: authorizeBookCommission({ requestedBy, subjectId, orderId }),
});
const reader = { subjectId, role: "user" as const };
describe("同命主的單份委託", () => {
  it("印本與原樣預覽同語，含封面、日曆和書內圖表，不受角色和客端偏好影響", () => {
    const opt = authorized();
    const designated = renderBook(
      reader,
      { ...person, locale: "zh-Hans" },
      lib,
      opt
    );
    const again = renderBook(
      { ...reader, role: "admin" },
      person,
      lib,
      authorized()
    );
    const ordinary = renderBook(reader, person, lib, {
      ...opt,
      orderId: "example-order-02",
    });
    const userInput = { ...person, ...opt, privateBookOwner: subjectId };
    const unbound = renderBook({ ...reader, role: "admin" }, userInput, lib);
    const revoked = renderBook(reader, person, lib, {
      privateBookOwner: requestedBy,
      orderId,
    });
    const self = renderBook(reader, person, lib, {
      privateBookOwner: subjectId,
      orderId,
    });
    for (const book of [designated, again, self]) {
      expect(book.languages).toEqual({
        ui: "zh-Hans",
        book: "zh-Hant",
        preview: "zh-Hant",
      });
      expect(book.html === designated.html).toBe(true);
      for (const word of [
        'lang="zh-Hant"',
        "人生指引計劃",
        "個性化養生",
        "每日總分",
        "目錄",
      ])
        expect(book.html.includes(word)).toBe(true);
    }
    for (const book of [ordinary, unbound, revoked]) {
      expect(book.languages).toEqual({
        ui: "zh-Hans",
        book: "zh-Hans",
        preview: "zh-Hans",
      });
      expect(book.html === ordinary.html).toBe(true);
      for (const word of [
        'lang="zh-Hans"',
        "人生指引计划",
        "个性化养生",
        "每日总分",
        "目录",
      ])
        expect(book.html.includes(word)).toBe(true);
    }
    for (const book of [designated, ordinary]) {
      expect(book.order).toEqual(designated.order);
      expect(book.html.match(/id="m-\d{4}-\d{2}"/g)).toHaveLength(24);
      expect(book.html.match(/data-date="/g)).toHaveLength(730);
      expect(book.html.includes("example-order-")).toBe(false);
      expect(book.cacheKey).toMatch(/^[a-f0-9]{64}$/);
    }
    expect(again.cacheKey).toBe(designated.cacheKey);
    expect(ordinary.cacheKey).not.toBe(revoked.cacheKey);
    expect(revoked.cacheKey).not.toBe(designated.cacheKey);
    expect(unbound.cacheKey).toBeNull();
    const differentSubject = { ...person, subjectId: "example-order-second" };
    const different = renderBook(
      { ...reader, subjectId: differentSubject.subjectId },
      differentSubject,
      lib,
      opt
    );
    expect(different.html === ordinary.html).toBe(true);
    expect(different.cacheKey).not.toBe(revoked.cacheKey);
  }, 20000);

  it("本人發出委託不因此取得對方的讀取權限", () => {
    expect(() =>
      renderBook(
        { subjectId: requestedBy, role: "admin" },
        person,
        lib,
        authorized()
      )
    ).toThrow("找不到這份命書");
  });
});

describe("人生指引计划的印本和工作簿", () => {
  it("按同一个起算日输出逐日分数、事项和七张工作表", async () => {
    const { report, html } = prepareBook(reader, person, lib, {
      ...authorized(),
      issueDay: "2026-12-25",
    });
    expect(html.match(/data-personal-closing="yes"/g)).toHaveLength(1);
    expect(html.lastIndexOf("data-personal-closing")).toBeGreaterThan(
      html.lastIndexOf("<section")
    );
    expect(html.includes("Songti TC")).toBe(true);
    for (const id of ["working-map", "guard-map"]) {
      const part = html.split('id="' + id + '"')[1].split("</section>")[0];
      expect(part).toMatch(
        /class="wx-\w+">[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]</
      );
    }
    const zip = await JSZip.loadAsync(await tableau(report));
    const xml = await zip.file("Guide.twb")!.async("string");
    expect(xml.match(/<worksheet name=/g)).toHaveLength(7);
    expect(zip.file(/\.csv$/)).toHaveLength(6);
    const lines = (await zip.file("Data/daily.csv")!.async("string"))
      .trim()
      .split("\r\n")
      .slice(1);
    const days = report.months.flatMap(m => m.days);
    expect(days[0].date).toBe("2026-12-25");
    expect(lines.length).toBe(days.length);
    expect(days.some(d => d.signals.length)).toBe(true);
    expect(
      lines.every(
        (line, i) =>
          line.startsWith('"' + days[i].date + '",') &&
          line.split(",")[4] === days[i].score.toFixed(1) &&
          line.includes('"' + (days[i].signals.join("、") || "常規") + '"')
      )
    ).toBe(true);
    for (const file of zip.file(/\.csv$/))
      expect((await file.async("string")).includes(subjectId)).toBe(false);
  }, 15000);
  it.each([
    ["2027-01-04", "收录期日均分", 1],
    ["2026-12-07", "收錄期日均分", 29],
  ] as const)(
    "节月趋势按实际收录的起止日显示均分 %s",
    async (issueDay, caption, count) => {
      const { report, html } = prepareBook(reader, person, lib, {
        ...(count === 1 ? {} : authorized()),
        issueDay,
      });
      const days = report.months[0].days;
      expect(days).toHaveLength(count);
      const average = (
        Math.round(
          days.reduce((n, d) => n + Math.round(d.score * 10), 0) / days.length
        ) / 10
      ).toFixed(1);
      const firstPage = html.split('id="m-2026-12"')[1].split("</section>")[0];
      expect(firstPage).toContain(
        (count === 1 ? "期均" : "月均") + "</small> <b>" + average + "</b>"
      );
      const zip = await JSZip.loadAsync(await tableau(report));
      const monthly = await zip.file("Data/monthly.csv")!.async("string");
      const [header, first] = monthly.trim().split("\r\n");
      expect(header.endsWith('"月均","最低","最高"')).toBe(true);
      expect(first.startsWith('"' + issueDay + '","2027-01-04",')).toBe(true);
      expect(first.split(",").at(-3)).toBe(average);
      const xml = await zip.file("Guide.twb")!.async("string");
      const sheet =
        xml.match(
          /<worksheet name="[^"]*月[趋趨][势勢]">[\s\S]*?<\/worksheet>/
        )?.[0] ?? "";
      expect(sheet).toContain('caption="' + caption + '"');
      expect(sheet).toContain("[sum:月均:qk]");
      expect(sheet).toMatch(/<rows>[^<]*起日[^<]*止日[^<]*<\/rows>/);
    }
  );
  it("五档边界一致，拒绝旧百分制和异常精度", () => {
    expect(
      [1, 1.4, 1.5, 2.4, 2.5, 3.4, 3.5, 4.4, 4.5, 5].map(ratingBand)
    ).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
    expect(ratingRange(2)).toBe("2.5–3.4");
    for (const n of [0, 3.14, 50, NaN]) expect(() => ratingBand(n)).toThrow();
  });
});
