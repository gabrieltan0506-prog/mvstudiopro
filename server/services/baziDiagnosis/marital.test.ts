import { describe, expect, it } from "vitest";
import {
  BAZI_OUTLOOK_HALF_CREDITS,
  BAZI_OUTLOOK_MAX_STEPS,
  BAZI_OUTLOOK_STEP_CREDITS,
  baziDiagnosisCredits,
  baziDiagnosisPrice,
  baziOutlookListCredits,
  baziOutlookPlan,
} from "../../../shared/baziDiagnosis";
import { applyMaritalToTimingPoints, maritalSideViolation, pickMaritalSide, privacyViolation } from "./marital";
import { outlookRanges, outlookYearsZh } from "./outlook";
import { buildTopicInstructions } from "./prompts";
import type { TimingPointDraft } from "./timingPoints";

describe("往后大势计价（唯一算法）", () => {
  it("常量与长度：五年 500、一步 900、两步 1800、三步 2700，上限三步", () => {
    expect([BAZI_OUTLOOK_HALF_CREDITS, BAZI_OUTLOOK_STEP_CREDITS, BAZI_OUTLOOK_MAX_STEPS]).toEqual([500, 900, 3]);
    expect((["half", "step1", "step2", "step3"] as const).map(baziOutlookListCredits)).toEqual([500, 900, 1800, 2700]);
  });
  it("单身在学：默认带一步不加价；选两步加 900、三步加 1800；选五年仍带一步、不加价", () => {
    const s = { maritalStatus: "single", singleStage: "student" } as const;
    expect(baziOutlookPlan(s)).toEqual({ span: "step1", credits: 0, included: "step1" });
    expect(baziOutlookPlan({ ...s, outlookSpan: "step2" })).toMatchObject({ span: "step2", credits: 900 });
    expect(baziOutlookPlan({ ...s, outlookSpan: "step3" })).toMatchObject({ span: "step3", credits: 1800 });
    expect(baziOutlookPlan({ ...s, outlookSpan: "half" })).toMatchObject({ span: "step1", credits: 0 });
  });
  it("已婚、单身已工作、离异：不勾不出不收；勾了按长度收", () => {
    for (const m of [{ maritalStatus: "married" }, { maritalStatus: "single", singleStage: "working" }, { maritalStatus: "divorced" }] as const) {
      expect(baziOutlookPlan(m)).toEqual({ span: null, credits: 0, included: null });
      expect(baziOutlookPlan({ ...m, outlookSpan: "half" })).toMatchObject({ span: "half", credits: 500 });
      expect(baziOutlookPlan({ ...m, outlookSpan: "step1" })).toMatchObject({ span: "step1", credits: 900 });
    }
  });
  it("未提供婚姻状况（旧请求）：带了长度也不出不收，总价与原来一致", () => {
    expect(baziOutlookPlan({ outlookSpan: "step3" })).toEqual({ span: null, credits: 0, included: null });
    const old = { span: "year3" as const, topics: ["relationship", "wealth"], includeMonthly: true };
    expect(baziDiagnosisPrice(old)).toBe(baziDiagnosisCredits("year3", 2, true));
    expect(baziDiagnosisPrice({ ...old, maritalStatus: "married", outlookSpan: "step1" })).toBe(baziDiagnosisCredits("year3", 2, true) + 900);
  });
  it("加购金额非法时拒绝计价", () => {
    expect(() => baziDiagnosisCredits("year1", 1, false, -1)).toThrow();
    expect(() => baziDiagnosisCredits("year1", 1, false, 1.5)).toThrow();
  });
});

describe("往后大势的分段", () => {
  const steps = [
    { step: 1, ganzhi: "甲子", stem: "甲", branch: "子", startYear: 2020, endYear: 2029 },
    { step: 2, ganzhi: "乙丑", stem: "乙", branch: "丑", startYear: 2030, endYear: 2039 },
    { step: 3, ganzhi: "丙寅", stem: "丙", branch: "寅", startYear: 2040, endYear: 2049 },
    { step: 4, ganzhi: "丁卯", stem: "丁", branch: "卯", startYear: 2050, endYear: 2059 },
  ];
  const chart = { luck: { steps } } as never;
  it("五年：起算年所在的那一半；这一半剩不到一年就取下一个半步", () => {
    expect(outlookRanges(chart, 2021, "half").map((r) => r.key)).toEqual(["甲子-stem"]);
    expect(outlookRanges(chart, 2024, "half").map((r) => r.key)).toEqual(["甲子-branch"]);
    expect(outlookRanges(chart, 2027, "half").map((r) => [r.key, r.fromYear, r.toYear])).toEqual([["甲子-branch", 2025, 2029]]);
    expect(outlookRanges(chart, 2029, "half").map((r) => r.key)).toEqual(["乙丑-stem"]);
  });
  it("N 步：当前这步大运起连续 N 步，每步分前后五年", () => {
    expect(outlookRanges(chart, 2027, "step1").map((r) => r.key)).toEqual(["甲子-stem", "甲子-branch"]);
    expect(outlookRanges(chart, 2027, "step3").map((r) => r.key)).toEqual(["甲子-stem", "甲子-branch", "乙丑-stem", "乙丑-branch", "丙寅-stem", "丙寅-branch"]);
    expect(outlookRanges(chart, 2015, "step1").map((r) => r.key)).toEqual(["甲子-stem", "甲子-branch"]);
    expect(outlookRanges(chart, 2055, "step3").map((r) => r.key)).toEqual(["丁卯-stem", "丁卯-branch"]);
    expect(outlookYearsZh({ fromYear: 2025, toYear: 2029 }, 2005)).toBe("2025–2029 年 · 约 20 到 24 岁");
  });
});

describe("感情兜底句与应期草稿按婚姻状况只留一边", () => {
  const fallback = "单身的，感情上可能有人出现或有变化；已有伴侣的，婚姻或相处上可能有变动";
  it("兜底句：已婚取伴侣一边，单身 / 离异取单身一边，未提供原样", () => {
    expect(pickMaritalSide(fallback, "married")).toBe("婚姻或相处上可能有变动");
    expect(pickMaritalSide(fallback, "single")).toBe("感情上可能有人出现或有变化");
    expect(pickMaritalSide(fallback, "divorced")).toBe("感情上可能有人出现或有变化");
    expect(pickMaritalSide(fallback, "unknown")).toBe(fallback);
  });
  it("桃花：已婚写人缘佳，单身写异性缘好；只说伴侣身体的句子对单身不适用", () => {
    const peach = "暗桃花：单身的，异性缘好；已有伴侣的，人缘佳";
    expect(pickMaritalSide(peach, "married")).toBe("暗桃花：人缘佳");
    expect(pickMaritalSide(peach, "single")).toBe("暗桃花：异性缘好");
    expect(pickMaritalSide("已有伴侣的，人缘佳，往来的朋友多", "single")).toBe("异性缘好");
    expect(pickMaritalSide("已有伴侣的，留意伴侣的身体，两人多照应、少置气", "single")).toBeNull();
    expect(pickMaritalSide("单身的，异性缘好", "married")).toBe("人缘佳");
  });
  it("合成草稿：eventZh 与 eventPoints 一起改；单身、离异的子女不出应期", () => {
    const d = {
      id: "tp-relationship-2027-3", topic: "relationship", year: 2027, monthNo: 3, whenZh: "丁未年甲辰月", monthRangeZh: "4/5–5/4", datesZh: [], likelihood: "possible", score: 1, sensitivity: "none",
      eventPoints: ["单身的：婚事有机会定下来", "已有伴侣的：留意伴侣的身体"],
      eventZh: "留意这段时间，可能碰上感情上的动静：单身的，婚事有机会定下来；已有伴侣的，留意伴侣的身体。",
      reasonZh: "原因。", reasonPoints: ["原因"], sourceIds: [],
    } as unknown as TimingPointDraft;
    const kid = { ...d, id: "tp-children-2027-3", topic: "children" } as TimingPointDraft;
    const married = applyMaritalToTimingPoints({ relationship: [d], children: [kid] }, "married");
    expect(married.relationship![0]!.eventZh).toBe("留意这段时间，可能碰上感情上的动静：留意伴侣的身体。");
    expect(married.relationship![0]!.eventPoints).toEqual(["留意伴侣的身体"]);
    expect(married.children).toHaveLength(1);
    const single = applyMaritalToTimingPoints({ relationship: [d], children: [kid] }, "single");
    expect(single.relationship![0]!.eventZh).toBe("留意这段时间，可能碰上感情上的动静：婚事有机会定下来。");
    expect(single.children).toEqual([]);
    expect(applyMaritalToTimingPoints({ relationship: [d] }, "unknown").relationship![0]).toBe(d);
  });
  it("隐私字眼任何状况都拦；分写按状况拦", () => {
    expect(privacyViolation("这几年容易有第三者")).toBeTruthy();
    expect(privacyViolation("关系有些暧昧")).toBeTruthy();
    expect(privacyViolation("异性缘好")).toBeNull();
    expect(maritalSideViolation("单身的，异性缘好", "married")).toBeTruthy();
    expect(maritalSideViolation("已有伴侣的，人缘佳", "single")).toBeTruthy();
    expect(maritalSideViolation("已有伴侣的，人缘佳", "divorced")).toBeTruthy();
    expect(maritalSideViolation("单身的，异性缘好；已有伴侣的，人缘佳", "unknown")).toBeNull();
  });
});

describe("成文提示词按婚姻状况", () => {
  it("未提供：应期改写仍按两边分写；已知状况不再出现两边分写的桃花句", () => {
    const base = { includeAdminOnly: false, includeMonthly: false, timingPoints: true, topic: "relationship" as const };
    expect(buildTopicInstructions(base)).toContain("单身的，异性缘好；已有伴侣的，人缘佳");
    for (const marital of ["married", "single", "divorced"] as const) {
      const t = buildTopicInstructions({ ...base, marital, singleStage: marital === "single" ? "working" : undefined, singleGuide: marital === "single" });
      expect(t).not.toContain("单身的，异性缘好；已有伴侣的，人缘佳");
      expect(t).toContain("外遇");
    }
    expect(buildTopicInstructions({ ...base, marital: "single", singleStage: "working", singleGuide: true })).toContain("什么样的人合适");
    expect(buildTopicInstructions({ ...base, marital: "married" })).toContain("人缘佳");
  });
  it("将来的孩子：不要逐年、强度条与应期", () => {
    const t = buildTopicInstructions({ includeAdminOnly: false, includeMonthly: false, timingPoints: true, topic: "children", marital: "single", futureChildren: true });
    expect(t).toContain("将来的孩子");
    expect(t).not.toContain('"yearScores"');
    expect(t).not.toContain('"timingPoints"');
  });
});
