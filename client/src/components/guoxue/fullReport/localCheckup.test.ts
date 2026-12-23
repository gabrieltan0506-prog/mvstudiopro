import { expect, it } from "vitest";
import { labRows, comparison } from "./localCheckup";
it("本地报告排除无关行，不为缺失值或单侧限值下结论", () => {
  expect(labRows("编号 123\n检查项目\nALT 55 U/L 1-45\n尿酸 400")).toEqual([
    "ALT 55 U/L 1-45",
    "尿酸 400",
  ]);
  expect(comparison("", "5", "10")).toBe("");
  expect(comparison("<3", "1", "10")).toBe("");
  expect(comparison("4", "5", "10")).toContain("低于");
  expect(comparison("6", "5", "10")).toContain("区间内");
  expect(comparison("12", "5", "10")).toContain("高于");
  expect(comparison("6", "10", "5")).toContain("核对");
});
