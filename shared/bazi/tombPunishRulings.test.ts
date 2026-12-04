/**
 * 岁运刑冲库（站长 2026-12-04）：已开之库再被刑只算动；体库（印、比劫）开用库（财官食伤）是得、反过来是耗；
 * 原局被合解的刑，岁运冲开 / 破掉那一合或克合里的字（及护神）时恢复起作用。夹具为自编四柱（虚构）。
 */
import { describe, expect, it } from "vitest";
import type { Branch, Stem } from "./constants";
import type { PositionedPillar } from "./relations";
import { bodyUseOf, detectTombOpenings } from "./timingSignals";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as Stem, branch: gz[1] as Branch });
const natal = (...gz: string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]!));

describe("岁运刑冲库的新口径", () => {
  it("库平时已开（未有乙透干），流年戌来刑只算动、不算开", () => {
    const os = detectTombOpenings([...natal("乙未", "戊寅", "戊子", "戊午"), P("annual", "庚戌")], { dayMaster: "戊" });
    const o = os.find((x) => x.tomb.branch === "未" && x.via === "punish")!;
    expect(o.stirOnly).toBe(true);
    expect(o.counted).toBe(false);
    expect(o.evidenceZh).toContain("平时已开，再被刑只算动，不算开");
  });

  it("原局未戌刑被午未合解：流年子冲午把合冲开，刑恢复起作用，按体用判得耗", () => {
    // 庚戌 癸未 戊午 庚申：天干不见木火，未、戌都还是墓；月支未与日支午相邻六合，未戌刑平时不论
    const base = natal("庚戌", "癸未", "戊午", "庚申");
    const calm = detectTombOpenings([...base, P("annual", "辛亥")], { dayMaster: "戊" }).filter((o) => o.reactivated);
    expect(calm).toEqual([]);
    const os = detectTombOpenings([...base, P("annual", "壬子")], { dayMaster: "戊" }).filter((o) => o.reactivated);
    expect(os.length).toBeGreaterThan(0);
    const toUse = os.find((o) => o.tomb.branch === "未")!; // 戌（火库 = 印，体库）刑开未（木库 = 官杀，用库）
    expect(toUse.reactivated).toBe("流年子冲午，未午合被冲开");
    expect(toUse.direction).toMatchObject({ opener: "体库", opened: "用库", polarity: "做功" });
    expect(toUse.evidenceZh).toContain("原局年支戌刑月支未恢复起作用");
    expect(toUse.evidenceZh).toContain("体库开用库，是得");
    const toBody = os.find((o) => o.tomb.branch === "戌");
    if (toBody) expect(toBody.evidenceZh).toContain("用库开体库，是耗");
  });

  it("体库 = 印、比劫、食伤之库；用库 = 财、官杀之库（站长 2026-12-04 裁定）", () => {
    expect(bodyUseOf("丙", "木")).toBe("体库"); // 印
    expect(bodyUseOf("丙", "火")).toBe("体库"); // 比劫
    expect(bodyUseOf("丙", "土")).toBe("体库"); // 食伤
    expect(bodyUseOf("丙", "金")).toBe("用库"); // 财
    expect(bodyUseOf("丙", "水")).toBe("用库"); // 官杀
  });

  // 自合松开（站长 2026-12-04）：自合里的天干被岁运克，或岁运带来与它相合的字（争合），自合松动，被合住的地支恢复作用
  // 己未 丙戌 戊辰 戊午（手排位置，只验墓库）：月柱丙戌自合，戌被合住，未戌刑平时不论；戌（火库 = 印，体库）刑未（木库 = 官杀，用库）
  const selfBase = natal("己未", "丙戌", "戊辰", "戊午");
  it("自合里的天干被岁运克（流年壬克丙），原局没有丙的护卫（戊己）：丙戌自合松开，戌刑未恢复起作用", () => {
    // 癸未 丙戌 甲辰 甲子（手排位置）：天干不见戊己
    const bare = natal("癸未", "丙戌", "甲辰", "甲子");
    expect(detectTombOpenings([...bare, P("annual", "乙卯")], { dayMaster: "甲" }).filter((o) => o.reactivated)).toEqual([]);
    const os = detectTombOpenings([...bare, P("annual", "壬申")], { dayMaster: "甲" }).filter((o) => o.reactivated);
    expect(os.length).toBeGreaterThan(0);
    expect(os[0]!.reactivated).toBe("流年壬克丙，丙戌自合被伤");
    expect(os.some((o) => o.evidenceZh.includes("恢复起作用"))).toBe(true);
  });
  it("护卫挡住（站长 2026-12-04）：原局天干有丙的护卫戊己，流年壬克丙只算轻微，自合不松开，刑不恢复", () => {
    expect(detectTombOpenings([...selfBase, P("annual", "壬申")], { dayMaster: "戊" }).filter((o) => o.reactivated)).toEqual([]);
  });
  it("岁运带来与自合天干相合的字（流年辛来争合丙）：丙戌自合松动，戌刑开未", () => {
    const o = detectTombOpenings([...selfBase, P("annual", "辛巳")], { dayMaster: "戊" }).find((x) => x.reactivated && x.tomb.branch === "未")!;
    expect(o.reactivated).toBe("流年辛来争合丙，丙戌自合松动");
    expect(o.evidenceZh).toContain("原局月支戌刑年支未恢复起作用");
  });
});
