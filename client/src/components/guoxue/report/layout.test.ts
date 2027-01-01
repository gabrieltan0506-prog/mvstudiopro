import { describe, expect, it } from "vitest";
import type { BaziMonthRow } from "@shared/baziDiagnosis";
import {
  branchOf,
  branchToSolarMonth,
  cardRowSizes,
  groupMonthsByYear,
  levelsPresent,
  monthStripLayout,
  padPageNumber,
  scoreToWidthPct,
  startMonthOf,
  toRoman,
  yearZh,
} from "./layout";
import * as layoutMod from "./layout";

const row = (year: number, ganzhi: string, rangeZh = "", level: BaziMonthRow["level"] = "steady"): BaziMonthRow => ({ year, ganzhi, rangeZh, level, textZh: "" });

describe("编号与年份", () => {
  it("罗马数字", () => {
    expect([1, 4, 9, 12, 14, 40].map(toRoman)).toEqual(["I", "IV", "IX", "XII", "XIV", "XL"]);
    expect(toRoman(0)).toBe("0");
  });
  it("中文年份与页码", () => {
    expect(yearZh(2027)).toBe("二〇二七");
    expect(yearZh(2030)).toBe("二〇三〇");
    expect(padPageNumber(3)).toBe("03");
    expect(padPageNumber(12)).toBe("12");
    expect(padPageNumber(undefined)).toBe("");
  });
});

describe("分值到条宽", () => {
  it("夹到 0–100，非零有最小宽度", () => {
    expect(scoreToWidthPct(92)).toBe(92);
    expect(scoreToWidthPct(150)).toBe(100);
    expect(scoreToWidthPct(-5)).toBe(0);
    expect(scoreToWidthPct(0)).toBe(0);
    expect(scoreToWidthPct(1)).toBe(4);
    expect(scoreToWidthPct(Number.NaN)).toBe(0);
  });
});

describe("逐月色带排布", () => {
  it("地支 → 公历月", () => {
    expect(branchToSolarMonth("寅")).toBe(2);
    expect(branchToSolarMonth("子")).toBe(12);
    expect(branchToSolarMonth("丑")).toBe(1);
    expect(branchToSolarMonth("X")).toBeNull();
    expect(branchOf("甲辰")).toBe("辰");
    expect(startMonthOf("4/5–5/5")).toBe(4);
    expect(startMonthOf("十月")).toBeNull();
  });
  it("固定 12 格，寅月起，按地支落格，乱序也对", () => {
    const cells = monthStripLayout([row(2027, "丙午"), row(2027, "壬寅"), row(2027, "癸丑")]);
    expect(cells).toHaveLength(12);
    expect(cells[0]!.row?.ganzhi).toBe("壬寅");
    expect(cells[0]!.monthLabelZh).toBe("2月");
    expect(cells[4]!.row?.ganzhi).toBe("丙午");
    expect(cells[11]!.row?.ganzhi).toBe("癸丑");
    expect(cells[1]!.row).toBeNull();
  });
  it("同一地支出现两次只取第一次；认不出的补进空格", () => {
    const cells = monthStripLayout([row(2027, "癸丑", "1/5–2/3"), row(2027, "乙丑"), row(2027, "??", "7/7–8/7")]);
    expect(cells[11]!.row?.ganzhi).toBe("癸丑");
    expect(cells.filter((c) => c.row).length).toBe(2);
    expect(cells[0]!.row?.ganzhi).toBe("??");
    expect(cells[0]!.monthLabelZh).toBe("7月");
  });
  it("按年分组，年份升序", () => {
    const g = groupMonthsByYear([row(2028, "甲寅"), row(2027, "壬寅"), row(2028, "乙卯")]);
    expect(g.map((x) => x.year)).toEqual([2027, 2028]);
    expect(g[1]!.rows.map((r) => r.ganzhi)).toEqual(["甲寅", "乙卯"]);
  });
});

describe("卡片分行与图例", () => {
  it("cardRowSizes", () => {
    expect(cardRowSizes(0)).toEqual([]);
    expect(cardRowSizes(1)).toEqual([1]);
    expect(cardRowSizes(3)).toEqual([3]);
    expect(cardRowSizes(4)).toEqual([4]);
    expect(cardRowSizes(5)).toEqual([3, 2]);
    expect(cardRowSizes(6)).toEqual([3, 3]);
    expect(cardRowSizes(7)).toEqual([3, 2, 2]);
  });
  it("levelsPresent 按固定顺序、去重", () => {
    expect(levelsPresent(["caution", "strong", "caution"])).toEqual(["strong", "caution"]);
  });
});

describe("时间点", () => {
  it("日期最多 6 个，其余写「等」", () => {
    const { formatTimingDates } = layoutMod;
    expect(formatTimingDates([])).toBe("");
    expect(formatTimingDates(["4/9", " 4/19 ", "", "4/29"])).toBe("4/9 · 4/19 · 4/29");
    expect(formatTimingDates(["1", "2", "3", "4", "5", "6"])).toBe("1 · 2 · 3 · 4 · 5 · 6");
    expect(formatTimingDates(["1", "2", "3", "4", "5", "6", "7", "8"])).toBe("1 · 2 · 3 · 4 · 5 · 6 等");
  });
  it("同年连续只标一次年份", () => {
    const { timingYearMarks } = layoutMod;
    const marks = timingYearMarks([{ year: 2027 }, { year: 2027 }, { year: 2028 }, { year: 2027 }]);
    expect(marks.map((m) => m.showYear)).toEqual([true, false, true, true]);
  });
});

it("历史月表不再列暗合、自合，普通引动及有效提示仍在", () => {
  const { monthGridCellLines, monthGridRows } = layoutMod;
  const original = { triggersZh: ["子巳遥合", "甲己合"], textZh: "先分工。" };
  expect(monthGridCellLines(original)).toEqual({ triggers: ["甲己合"], textZh: "先分工。", flat: false });
  expect(monthGridCellLines({ triggersZh: ["流月戊子自合"], textZh: "旧说明" }).flat).toBe(true);
  const rows = [{ hiddenNotesZh: ["原局暗合被穿动", "原局合被冲动"] }];
  expect(monthGridRows(rows)[0].hiddenNotesZh).toEqual(["原局合被冲动"]);
  expect(rows[0].hiddenNotesZh).toHaveLength(2);
});
