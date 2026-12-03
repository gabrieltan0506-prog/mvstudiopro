/**
 * 十二长生测试。
 *
 * 期望值来源（诚实标注）：[T] 外部通行的十二长生表（课程视频未给取法，待视频确认），按通行命书手写；
 * [S] 自行推导：默认取法下「临官」恰为通行十干禄，与 relations.LU 互证。
 */
import { describe, expect, it } from "vitest";
import { BRANCHES, STEMS, type Branch, type Stem } from "./constants";
import { CHANGSHENG_STAGES, changshengBranchOf, changshengStage, detectChangsheng } from "./changsheng";
import { LU, type PositionedPillar } from "./relations";

describe("十二长生表 [T]", () => {
  it("十干长生与绝（默认：阳顺阴逆，戊同丙、己同丁）", () => {
    const birth: Record<Stem, Branch> = { 甲: "亥", 乙: "午", 丙: "寅", 丁: "酉", 戊: "寅", 己: "酉", 庚: "巳", 辛: "子", 壬: "申", 癸: "卯" };
    const jue: Record<Stem, Branch> = { 甲: "申", 乙: "酉", 丙: "亥", 丁: "子", 戊: "亥", 己: "子", 庚: "寅", 辛: "卯", 壬: "巳", 癸: "午" };
    for (const s of STEMS) {
      expect(changshengStage(s, birth[s])).toBe("长生");
      expect(changshengStage(s, jue[s])).toBe("绝");
    }
    expect(changshengStage("甲", "午")).toBe("死");
    expect(changshengStage("甲", "未")).toBe("墓");
    expect(changshengStage("乙", "戌")).toBe("墓");
  });
  it("临官 = 十干禄 [S]", () => {
    for (const s of STEMS) expect(changshengBranchOf(s, "临官")).toBe(LU[s]);
  });
  it("changshengBranchOf 与 changshengStage 互逆（三种选项组合）", () => {
    for (const o of [{}, { yinMode: "same" as const }, { earthMode: "water" as const }]) {
      for (const s of STEMS) for (const b of BRANCHES) {
        expect(changshengBranchOf(s, changshengStage(s, b, o), o)).toBe(b);
      }
      for (const s of STEMS) expect(new Set(BRANCHES.map((b) => changshengStage(s, b, o))).size).toBe(12);
    }
  });
  it("阴阳同生同死：乙同甲；土随水：戊长生申、己长生卯", () => {
    expect(changshengStage("乙", "亥", { yinMode: "same" })).toBe("长生");
    expect(changshengStage("辛", "巳", { yinMode: "same" })).toBe("长生");
    expect(changshengStage("戊", "申", { earthMode: "water" })).toBe("长生");
    expect(changshengStage("己", "卯", { earthMode: "water" })).toBe("长生");
  });
  it("阶段名顺序", () => {
    expect(CHANGSHENG_STAGES.join("")).toBe("长生沐浴冠带临官帝旺衰病死墓绝胎养");
  });
});

describe("星运与自坐", () => {
  it("日主甲：星运按日主查，自坐按各柱天干查；disputed 恒为 true", () => {
    const ps: PositionedPillar[] = [
      { position: "year", stem: "庚", branch: "寅" }, { position: "month", stem: "丙", branch: "子" },
      { position: "day", stem: "甲", branch: "午" }, { position: "hour", stem: "癸", branch: "酉" },
    ];
    const c = detectChangsheng(ps, "甲");
    expect(c.disputed).toBe(true);
    expect(c.starLuck.map((x) => x.stage)).toEqual(["临官", "沐浴", "死", "胎"]);
    expect(c.selfSeat.map((x) => x.stage)).toEqual(["绝", "胎", "死", "病"]);
  });
});
