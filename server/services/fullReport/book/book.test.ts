import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildBaziChart } from "../../../../shared/bazi";
import { checkLibraries } from "../dossier";
import { renderBook } from "./index";

const read = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL("../" + name + "/" + name + ".json", import.meta.url),
      "utf8"
    )
  );
const lib = checkLibraries(read("seasons"), read("prevention"));
function record(id: string, day: number) {
  const c = buildBaziChart({
    year: 1991,
    month: 8,
    day,
    hour: 10,
    minute: 0,
    gender: "female",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
  });
  return {
    subjectId: id,
    pillars: Object.values(c.pillars).map(p => p.ganzhi),
    luck: c.luck.steps.map(l => ({
      start: l.startLocal.slice(0, 10),
      pillar: l.ganzhi,
    })),
    startMonth: "2026-12",
    locale: "zh-Hant" as const,
  };
}
const owner = record("example-owner", 17);
const other = record("example-reader", 19);
const reader = (subjectId: string, role: "admin" | "user") => ({
  subjectId,
  role,
});
function checkPhaseNote(html: string, page: string) {
  const text = html
    .split('id="' + page + '"')[1]
    .split("</section>")[0]
    .replace(/<[^>]+>/g, "");
  expect(text).toContain(
    html.includes('<html lang="zh-Hant"')
      ? "換段當天的日分按新段列示，逐筆核對以實際交接時刻為準。"
      : "换段当天的日分按新段列示，逐笔核对以实际交接时刻为准。"
  );
}
const opt = { privateBookOwner: owner.subjectId, scope: "extended" as const };
describe("完整命書從個人資料到匯出", () => {
  it("按命主選語言，兩種讀者使用同一頁序及全文", () => {
    for (const input of [owner, other]) {
      const u = renderBook(reader(input.subjectId, "user"), input, lib, opt);
      const a = renderBook(reader(input.subjectId, "admin"), input, lib, opt);
      expect(u.html === a.html).toBe(true);
      checkPhaseNote(u.html, "guide");
      expect(
        u.html.includes(
          input === owner ? '<html lang="zh-Hant"' : '<html lang="zh-Hans"'
        )
      ).toBe(true);
      expect(u.html.includes(input.subjectId)).toBe(false);
      expect(u.order.filter(k => k.startsWith("m-"))).toHaveLength(73);
      expect(u.order.filter(k => k.startsWith("habit-"))).toHaveLength(12);
      expect(u.order.filter(k => k.startsWith("chapter-"))).toHaveLength(10);
      expect(u.order.filter(k => k.startsWith("line-"))).toHaveLength(3);
      expect(u.order.indexOf("follow-up")).toBe(
        u.order.indexOf("m-2032-12") + 1
      );
      expect(
        new Set(
          Array.from(u.html.matchAll(/data-date="([^"]+)"/g)).map(m => m[1])
        ).size
      ).toBe(2221);
      expect(
        new Set(Array.from(u.html.matchAll(/id="term-(\d+)"/g)).map(m => m[1]))
          .size
      ).toBe(24);
      expect(u.html.match(/href="#event-[^"]+"/g)).toHaveLength(73);
      expect(
        u.html
          .match(/<svg [^>]*>[\s\S]*?<\/svg>/g)
          ?.some(s => s.includes("<span"))
      ).toBe(false);
      expect(
        /按節氣讀|按节气读|節氣養生與典籍|节气养生与典籍|<script/i.test(u.html)
      ).toBe(false);
    }
  }, 30000);
  it("資料重用時拒絕錯主和角色覆寫，預約按日期分頁不截斷", () => {
    const person = other;
    const appointments = Array.from({ length: 23 }, (_, i) => ({
      date: "2026-12-" + String(7 + i).padStart(2, "0"),
      kind: "visit",
    }));
    const answers = {
      subjectId: other.subjectId,
      values: {
        goal: "sleep",
        nightShift: "yes",
        appointments,
        supplement: "<script>private-test</script>",
      },
    };
    const a = renderBook(reader(person.subjectId, "admin"), person, lib, {
      ...opt,
      answers,
    });
    expect(a.order.filter(k => k.startsWith("agenda-"))).toHaveLength(2);
    expect(a.html.match(/已约复诊/g)).toHaveLength(23);
    expect(a.html.includes("private-test")).toBe(false);
    const b = renderBook(reader(owner.subjectId, "user"), owner, lib, opt);
    expect(b.html.includes("agenda-")).toBe(false);
    expect(() =>
      renderBook(reader(owner.subjectId, "admin"), owner, lib, {
        ...opt,
        answers,
      })
    ).toThrow();
    expect(() =>
      renderBook(reader(owner.subjectId, "admin"), other, lib, opt)
    ).toThrow();
  }, 20000);
});
describe("預設圖表版的時間邊界", () => {
  it("以交節日排二十四月，按立春分五年，長版仍需明確指定", () => {
    for (const person of [owner, other]) {
      const { subjectId } = person;
      const book = renderBook(reader(subjectId, "user"), person, lib, {
        privateBookOwner: owner.subjectId,
      });
      const admin = renderBook(reader(subjectId, "admin"), person, lib, {
        privateBookOwner: owner.subjectId,
      });
      expect(book.html === admin.html).toBe(true);
      expect(book.version.scope).toBe("basic");
      checkPhaseNote(book.html, "index");
      expect(book.order).toHaveLength(38);
      expect(book.order.slice(3, 6)).toEqual([
        "pattern",
        "working-map",
        "guard-map",
      ]);
      expect(book.order.slice(12, 36).every(id => id.startsWith("m-"))).toBe(
        true
      );
      expect(book.order.slice(-2)).toEqual(["medical", "alerts"]);
      expect(book.html.match(/id="m-\d{4}-\d{2}"/g)).toHaveLength(24);
      expect(book.html.match(/id="days-\d{4}-\d{2}"/g)).toHaveLength(24);
      expect(book.html.match(/id="term-\d{4}-\d{2}-\d+"/g)).toHaveLength(48);
      expect(book.html.match(/id="year-\d{4}"/g)).toHaveLength(5);
      const text = book.html.replace(/<[^>]*>/g, "");
      expect(text).not.toMatch(
        /通根|伏吟|若想取象|第二行看命理|推演|大運、流年、流月與流日分別|根與源頭|第一行看安排|[流][年月][甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥][沖冲合生穿刑剋克]/
      );
      expect(text).toMatch(/年度提醒/);
      const section = (id: string) =>
        book.html.split('id="' + id + '"')[1].split("</section>")[0];
      expect(section("index")).toMatch(/逐年清[單单][與与][應应][變变]安排/);
      expect(section("index")).not.toMatch(/撤收日期/);
      expect(section("alerts")).toMatch(/逐年核[對对]清[單单]/);
      const strength = section("strength");
      expect(strength).toMatch(/優勢|优势/);
      expect(strength).toContain("短板");
      expect(strength).toContain("留意");
      expect(strength).not.toMatch(/牽制分|牵制分|[123] \/ 3|br-meter/);
      const matrix = section("annual")
        .split('<table class="fr-matrix">')[1]
        .split("</table>")[0];
      expect(matrix.match(/<th scope="col">/g)).toHaveLength(4);
      expect(matrix.match(/<th scope="row">/g)).toHaveLength(5);
      expect(matrix.match(/<td data-level="-?[01]">/g)).toHaveLength(15);
      expect(matrix.match(/href="#year-/g)).toHaveLength(5);
      expect(matrix).not.toContain("background:");
      expect(section("workings")).not.toMatch(/原局[關关][係系]|<svg/);
      expect(section("workings")).toMatch(/第一筆|第一笔/);
      expect(section("annual")).not.toMatch(
        /三[關关]|[護护]根印|半[過过]|br-gate/
      );
      expect(section("annual").match(/class="br-decision"/g)).toHaveLength(5);
      expect(book.html.includes("2028-12-05")).toBe(true);
      expect(book.html.includes("2031-02-03")).toBe(true);
      expect(book.html.includes("m-2028-12")).toBe(false);
      expect(book.html.includes("year-2031")).toBe(false);
      expect(
        /七十三|七年對照|節氣養生|节气养生|undefined|NaN/.test(book.html)
      ).toBe(false);
    }
  }, 20000);
});
it("普通读者与管理员都能按命盘跳转五行章节，目录和出书日起算一致", () => {
  const input = record("rail-test", 21);
  const settings = { issueDay: "2026-12-25" };
  const one = renderBook(reader(input.subjectId, "user"), input, lib, settings);
  const two = renderBook(
    reader(input.subjectId, "admin"),
    input,
    lib,
    settings
  );
  expect(one.html).toBe(two.html);
  const rails = one.html.match(/<div class="rail">.*?<\/div>/g) ?? [];
  expect(rails).toHaveLength(one.order.length - 1);
  // 侧签由章节底色决定字色，不套用做功图和护卫图的五行文字配色。
  expect(rails.join("")).not.toContain('class="wx-');
  expect(one.html.match(/class="current"/g)).toHaveLength(one.order.length - 1);
  expect(one.html).toContain('href="#m-2027-12"');
  expect(one.html).not.toContain('data-date="2026-12-24"');
  expect(one.html).toContain('data-date="2026-12-25"');
  expect(
    new Set(
      Array.from(one.html.matchAll(/data-stage="([^"]+)"/g)).map(x =>
        x[1].slice(-1)
      )
    ).size
  ).toBe(5);
  expect(one.html).toContain("轻重");
}, 20000);
it("学生编注绑定命主与节月，保留日分和重点日，不能用于另一读者", async () => {
  const { createFullReport } = await import("../report");
  const input = record("school-book", 21);
  const who = reader(input.subjectId, "user");
  const original = createFullReport(who, input, lib);
  const reviewed = {
    ...input,
    editorial: {
      ...input,
      audience: "student" as const,
      months: (await import("../engine")).buildReaderEngine(input).months,
    },
  };
  const next = createFullReport(who, reviewed, lib);
  const daily = (r: typeof next) =>
    r.months.flatMap(m => m.days.map(d => [d.date, d.score]));
  expect(daily(next)).toEqual(daily(original));
  expect(next.months.map(m => m.attention.map(x => x.start))).toEqual(
    original.months.map(m => m.attention.map(x => x.start))
  );
  expect(
    next.months.flatMap(m => m.days.map(d => d.plan.action)).join("")
  ).not.toMatch(/報價|客戶|稿酬|尾款/);
  expect(() =>
    createFullReport(
      who,
      {
        ...reviewed,
        editorial: { ...reviewed.editorial, subjectId: "wrong-owner" },
      },
      lib
    )
  ).toThrow();
}, 20000);
