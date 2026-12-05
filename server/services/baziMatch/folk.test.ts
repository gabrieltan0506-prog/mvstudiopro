import { describe, expect, it } from "vitest";
import { BRANCHES, STEMS, type Branch, type Stem } from "../../../shared/bazi/constants";
import { folkMatch, judgeDayBranch, judgeDayStem, judgeSameXun, judgeYearBranch, xunOf } from "./folk";

describe("民间四法 · 属相", () => {
  it("六合为合，冲穿为不和，本气相生为合，相克 / 比和 / 同属相为平", () => {
    expect(judgeYearBranch("子", "丑")).toMatchObject({ verdict: "合", relation: "六合", basis: "common" });
    expect(judgeYearBranch("巳", "申")).toMatchObject({ verdict: "合", relation: "六合", basis: "literal" });
    expect(judgeYearBranch("子", "午")).toMatchObject({ verdict: "不和", relation: "六冲" });
    expect(judgeYearBranch("酉", "戌")).toMatchObject({ verdict: "不和", relation: "六穿" }); // 穿优先于生
    expect(judgeYearBranch("寅", "午")).toMatchObject({ verdict: "合", relation: "相生" });
    expect(judgeYearBranch("寅", "辰")).toMatchObject({ verdict: "平", relation: "相克" });
    expect(judgeYearBranch("寅", "卯")).toMatchObject({ verdict: "平", relation: "比和" });
    expect(judgeYearBranch("寅", "寅")).toMatchObject({ verdict: "平", relation: "同支" });
  });
  it("78 种组合：合 27、不和 12、平 39", () => {
    const n = { 合: 0, 不和: 0, 平: 0 };
    BRANCHES.forEach((a, i) => BRANCHES.slice(i).forEach((b) => { n[judgeYearBranch(a, b).verdict] += 1; }));
    expect(n).toEqual({ 合: 27, 不和: 12, 平: 39 });
  });
});

describe("民间四法 · 日主", () => {
  it("五合优先于克；冲、克为不和；生为合；同五行为平", () => {
    expect(judgeDayStem("戊", "癸")).toMatchObject({ verdict: "合", relation: "五合", basis: "common" });
    expect(judgeDayStem("甲", "己")).toMatchObject({ verdict: "合", relation: "五合", basis: "literal" });
    expect(judgeDayStem("庚", "甲")).toMatchObject({ verdict: "不和", relation: "相冲", basis: "common" });
    expect(judgeDayStem("甲", "戊")).toMatchObject({ verdict: "不和", relation: "相克" });
    expect(judgeDayStem("甲", "丙")).toMatchObject({ verdict: "合", relation: "相生" });
    expect(judgeDayStem("甲", "乙")).toMatchObject({ verdict: "平", relation: "比和" });
    expect(judgeDayStem("甲", "甲")).toMatchObject({ verdict: "平", relation: "同干" });
  });
  it("55 种组合：合 25、不和 15、平 15", () => {
    const n = { 合: 0, 不和: 0, 平: 0 };
    STEMS.forEach((a, i) => STEMS.slice(i).forEach((b) => { n[judgeDayStem(a, b).verdict] += 1; }));
    expect(n).toEqual({ 合: 25, 不和: 15, 平: 15 });
  });
});

describe("民间四法 · 夫妻宫", () => {
  it("本气相克（非冲穿）判不和，这是与属相一法唯一的差别", () => {
    expect(judgeDayBranch("寅", "辰")).toMatchObject({ verdict: "不和", relation: "相克" });
    expect(judgeYearBranch("寅", "辰").verdict).toBe("平");
    expect(judgeDayBranch("卯", "戌")).toMatchObject({ verdict: "合", relation: "六合" });
    expect(judgeDayBranch("亥", "卯")).toMatchObject({ verdict: "合", relation: "相生" });
    expect(judgeDayBranch("申", "亥")).toMatchObject({ verdict: "不和", relation: "六穿" });
    expect(judgeDayBranch("午", "巳")).toMatchObject({ verdict: "平", relation: "比和" });
  });
  it("78 种组合：合 27、不和 31、平 20", () => {
    const n = { 合: 0, 不和: 0, 平: 0 };
    BRANCHES.forEach((a, i) => BRANCHES.slice(i).forEach((b) => { n[judgeDayBranch(a, b).verdict] += 1; }));
    expect(n).toEqual({ 合: 27, 不和: 31, 平: 20 });
  });
});

describe("民间四法 · 同旬", () => {
  const p = (gz: string) => ({ stem: gz[0] as Stem, branch: gz[1] as Branch });
  it("旬序：戊寅、癸未、壬午、庚辰同在甲戌旬；甲子、丁卯同在甲子旬", () => {
    for (const gz of ["戊寅", "癸未", "壬午", "庚辰", "甲戌"]) expect(xunOf(gz[0] as Stem, gz[1] as Branch)).toBe(10);
    for (const gz of ["甲子", "丁卯", "癸酉"]) expect(xunOf(gz[0] as Stem, gz[1] as Branch)).toBe(0);
  });
  it("同旬为合、不同旬为平；边界：甲戌是甲戌旬头，癸酉是甲子旬尾", () => {
    expect(judgeSameXun(p("甲戌"), p("癸未"))).toMatchObject({ verdict: "合", relation: "同旬" });
    expect(judgeSameXun(p("甲戌"), p("癸酉"))).toMatchObject({ verdict: "平", relation: "不同旬" });
    expect(judgeSameXun(p("甲子"), p("癸酉"))).toMatchObject({ verdict: "合" });
    expect(judgeSameXun(p("癸亥"), p("甲寅"))).toMatchObject({ verdict: "合" });
    expect(judgeSameXun(p("癸亥"), p("甲子"))).toMatchObject({ verdict: "平" });
  });
});

describe("folkMatch", () => {
  it("四项逐条列出，带白话理由，不合成总评", () => {
    const items = folkMatch(
      { year: { stem: "庚", branch: "午" }, day: { stem: "戊", branch: "寅" } },
      { year: { stem: "辛", branch: "未" }, day: { stem: "癸", branch: "未" } },
    );
    expect(items.map((i) => i.method)).toEqual(["yearBranch", "dayStem", "dayBranch", "sameXun"]);
    expect(items.map((i) => i.verdict)).toEqual(["合", "合", "不和", "合"]);
    expect(items[0]!.reasonZh).toContain("午（马）");
    for (const i of items) expect(i.reasonZh).not.toMatch(/较|必|一定/);
    const flat = folkMatch(
      { year: { stem: "甲", branch: "寅" }, day: { stem: "甲", branch: "子" } },
      { year: { stem: "丙", branch: "辰" }, day: { stem: "乙", branch: "亥" } },
    );
    expect(flat[0]!.reasonZh).toBe("两人属相寅（虎）、辰（龙）不冲不穿，按民间说法没有明显生克");
  });
});
