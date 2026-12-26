import { phaseLabel } from "./fullReportView";
import { expect, it } from "vitest";
import {
  coloredStems,
  stemChars,
  doorPhase,
  starPhase,
  symbolStyle,
  symbolCss,
} from "./qimenInk";

it("对齐参照图的五行字色，开、惊与庚辛同金，土色另列", () => {
  expect(Object.keys(doorPhase)).toHaveLength(8);
  expect(Object.keys(starPhase)).toHaveLength(9);
  for (const [phase, names, hex] of [
    ["水", "休蓬", "#4983fc"],
    ["木", "伤杜冲辅", "#10b34b"],
    ["火", "景英", "#ff422d"],
    ["土", "生死任芮禽", "#e77905"],
    ["金", "开惊柱心", "#ff9f00"],
  ])
    for (const name of names) {
      expect(doorPhase[name] ?? starPhase[name]).toBe(phase);
      expect(symbolStyle(name)).toEqual({ color: hex, fontWeight: 400 });
      expect(symbolCss(name)).toBe(`color:${hex};font-weight:400`);
    }
  expect(() => symbolStyle("")).toThrow(/星门五行/);
});

it("天地盘十干按本字取色，主干和寄干保序", () => {
  for (const [pair, door] of Object.entries({
    甲乙: "杜",
    丙丁: "景",
    戊己: "生",
    庚辛: "开",
    壬癸: "休",
  })) {
    for (const g of pair) expect(symbolStyle(g)).toEqual(symbolStyle(door));
  }
  expect(stemChars("庚癸")).toEqual(["庚", "癸"]);
  expect(coloredStems("庚癸")).toBe(
    `<span data-stem="庚" style="${symbolCss("开")}">庚</span><span data-stem="癸" style="${symbolCss("休")}">癸</span>`
  );
  for (const bad of ["", "庚<", "乙丑", "休"])
    expect(() => coloredStems(bad)).toThrow(/天地盘天干不明/);
});

it("进气、交运及首运前不混称", () => {
  expect(phaseLabel({ luck: "辛亥", active: "辛", early: true })).toBe(
    "尚未交运，提前看辛亥运的辛"
  );
  expect(phaseLabel({ luck: "辛亥", active: "辛", early: false })).toBe(
    "辛亥运看辛"
  );
  expect(phaseLabel({ luck: "甲子", active: "甲子", early: false })).toBe(
    "月柱代运 甲子"
  );
});
