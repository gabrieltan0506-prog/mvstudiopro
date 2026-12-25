import { expect, it } from "vitest";
import { relationshipAdvice as explain } from "./relationshipAdvice";
const month = (pillar: string, ...basis: string[]) =>
  explain({ pillar, basis, phases: [{ start: "2030-01-01", active: "壬" }] });
it("同见酉戌时保留实际生克方向和分柱差别", () => {
  expect(
    explain({ pillar: "己酉", basis: ["日戌生流年酉", "年戌克流年酉"] })
  ).toContain("有助也有阻");
  expect(explain({ pillar: "己酉", basis: ["日戌生流年酉"] })).not.toMatch(
    /穿|優先處理/
  );
  expect(month("庚戌", "運戌克日酉", "流月戌克日酉", "流月戌刑流年未")).toMatch(
    /優先處理.*酉戌穿.*買斷.*戌未刑/
  );
});
it("子未按方向和位置提醒，不把运年直接相刑", () => {
  expect(month("丁未", "流年未穿（害）時子", "流月未穿（害）時子")).toMatch(
    /優先處理.*墊錢/
  );
  expect(month("壬子", "流月子穿（害）流年未")).toContain("舊約");
  expect(month("丁未", "流月未穿（害）年子")).toContain("簽字");
  expect(month("丁未", "運戌刑流年未")).toBe("");
  expect(month("甲辰", "運戌克日酉")).toBe("");
  expect(month("庚戌", "流月戌刑月未")).toContain("出勤");
  expect(month("乙丑", "流月丑三刑月未")).toContain("交通");
});
