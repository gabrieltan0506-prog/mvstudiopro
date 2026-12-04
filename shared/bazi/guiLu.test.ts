/**
 * 格局名称只用古书标准（站长 2026-12-04）：「归禄」只在时支正是日干的通行十干禄时用。夹具为自编四柱（虚构）：
 * S（男）丙寅 庚寅 甲子 丙寅：日干甲、时支寅——甲禄在寅，归禄。
 * T（男）壬子 丙午 丁丑 乙巳：日干丁、时支巳——丁的通行禄在午，巳是丁之羊刃（按课程口径也论禄）：刃在时，不叫归禄。
 */
import { describe, expect, it } from "vitest";
import { chartOf } from "../baziRules/testChart";
import { buildNatalStructure } from "../../server/services/baziDiagnosis/structure";
import { buildRouteNodes } from "../baziWorkingsRoute";

const rowsOf = (gz: [string, string, string, string]) => buildNatalStructure(chartOf(gz)).groups.find((g) => g.key === "luRen")!.rows;

describe("归禄只用古书标准", () => {
  it("时支正是日干的通行十干禄：归禄", () => {
    const rows = rowsOf(["丙寅", "庚寅", "甲子", "丙寅"]);
    expect(rows.map((r) => r.labelZh)).toContain("甲见寅 · 禄（归禄）");
    const nodes = buildRouteNodes({ year: "丙寅", month: "庚寅", day: "甲子", hour: "丙寅" }, buildNatalStructure(chartOf(["丙寅", "庚寅", "甲子", "丙寅"])));
    expect(nodes.find((n) => n.id === "hour-branch")!.noteZh).toContain("归禄");
  });

  it("时支是羊刃（按课程口径论禄）：刃在时，不叫归禄", () => {
    const rows = rowsOf(["壬子", "丙午", "丁丑", "乙巳"]);
    const labels = rows.map((r) => r.labelZh);
    expect(labels.some((l) => l.includes("归禄"))).toBe(false);
    expect(labels).toContain("丁见巳 · 羊刃（刃在时）");
    expect(labels).toContain("丁见巳 · 禄（巳是丁之羊刃，按课程口径论禄）");
    const nodes = buildRouteNodes({ year: "壬子", month: "丙午", day: "丁丑", hour: "乙巳" }, buildNatalStructure(chartOf(["壬子", "丙午", "丁丑", "乙巳"])));
    const note = nodes.find((n) => n.id === "hour-branch")!.noteZh!;
    expect(note).toContain("刃在时");
    expect(note).not.toContain("归禄");
  });
});
