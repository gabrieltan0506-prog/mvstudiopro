import { describe, expect, it } from "vitest";
import { periodGuidance } from "./qimenYears";
import { projectYinPeriod, questionChart } from "./yinBirth";
import { periodPractice } from "../qimenPractice";

describe("生时投影按当令与流年分别对照本人", () => {
  const pan = questionChart("1991-08-19T10:00");
  const at = (annual: string, active: string, early = false) =>
    periodGuidance(pan, [projectYinPeriod(pan, annual, active)], early);
  it("相同流年换当令，保留空亡而增加刑的具体处理，不把两种操作并用", () => {
    const before = at("戊申", "亥"),
      after = at("戊申", "庚");
    expect(before.reason).toContain("当令亥落乾六宫");
    expect(before.verdict).toBe("偏凶，宜守");
    expect(before.reason).toContain("年支申落坤二宫");
    expect(before.action).toContain("才考虑补");
    expect(after.reason).toContain("艮八宫庚击刑");
    expect(after.reason).toContain("坤二宫空亡");
    expect(after.action).toContain("返工");
    expect(after.action).toContain("书面确认");
    expect(after.action).not.toContain("才考虑补");
  });
  it("同段重合不重复列害，年支对宫保留调整余地", () => {
    expect(at("庚戌", "庚").reason.match(/庚击刑/g)).toHaveLength(1);
    const original = at("壬子", "庚");
    expect(original.reason).toContain("与本人宫相对");
    expect(original.action).toContain("可调整的日期");
    expect(at("壬子", "庚", true).action).toContain("交运前");
    expect(original.action).not.toContain("交运前");
  });
  it("童限两字共用一组流年，时家不混入阴盘调理", () => {
    for (const method of ["yinpan", "zhirun", "chaibu"] as const) {
      const chart = questionChart("2021-08-19T10:00", method);
      const readings = Array.from("丙申", s =>
        projectYinPeriod(chart, "丙午", s)
      );
      const note = periodGuidance(chart, readings);
      expect(note.reason.match(/年干丙/g)).toHaveLength(1);
      expect(note.reason).toMatch(/月柱丙落.+月柱申落/);
      if (method !== "yinpan")
        expect(note.action + note.verdict).not.toMatch(/拆|补|移星|吉|凶/);
    }
    expect(periodPractice(["空亡", "门迫"])).toMatch(
      /书面确认.+受限条件.+现场/
    );
    expect(periodPractice(["入墓"])).toContain("搁置");
  });
});
