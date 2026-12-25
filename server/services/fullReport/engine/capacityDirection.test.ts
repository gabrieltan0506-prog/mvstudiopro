import { expect, it } from "vitest";
import { buildCalendar } from "./calendar";
import { capacityOf } from "./capacity";
import { natalOf } from "./structure";

it("未戌相刑按强弱叙述，两张表调换主语时保留施力方向", () => {
  const chart = natalOf(["丙戌", "乙未", "戊戌", "壬子"]);
  const calendar = buildCalendar(
    {
      startMonth: "2026-12",
      luck: [{ start: "2026-11-04", pillar: "丁酉" }],
    },
    "basic"
  );
  const { risks, rows } = capacityOf(chart, calendar);
  const causes = (year: string) =>
    risks.filter(r => r.periods.includes(year)).map(r => r.cause);
  expect(causes("2027")).toEqual(
    expect.arrayContaining(["未刑年支戌", "未刑日支戌"])
  );
  expect(causes("2030")).toContain("戌受月支未刑");
  expect(rows.find(r => r.key === "2027")?.reasons[0]).toContain(
    "年支戌受未刑"
  );
  expect(rows.find(r => r.key === "2030")?.reasons[0]).toContain("月支未刑戌");
});
