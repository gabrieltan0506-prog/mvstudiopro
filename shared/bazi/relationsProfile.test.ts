/**
 * 关系的作用距离（distance / effective）与关系口径（relationProfile）测试。
 *
 * 期望值来源（诚实标注）：
 * [V] 课程视频定论：原局隔两柱不作用（第 1 课 43:09、第 2 课 38:40）。
 * [T] 外部通行的「盲派口径」（待视频确认），按规格逐项手写期望。
 * 夹具为自编四柱。
 */
import { describe, expect, it } from "vitest";
import type { Branch, Stem } from "./constants";
import {
  detectBranchRelations, detectRelations, detectRelationsWithExternal, pillarDistance, relationDistance,
  type BranchRelation, type PositionedPillar,
} from "./relations";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as Stem, branch: gz[1] as Branch });
const natal = (...gz: string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]));
const B2 = (a: Branch, b: Branch, profile?: "common" | "mangpai") =>
  detectBranchRelations([{ position: "year", stem: "甲", branch: a }, { position: "month", stem: "甲", branch: b }], { profile });
const types = (rs: BranchRelation[]) => rs.map((r) => r.type).sort();

describe("作用距离 [V]", () => {
  it("柱距：同柱 / 相邻 / 隔一 / 隔二 / 跨层", () => {
    expect(pillarDistance("year", "year")).toBe("samePillar");
    expect(pillarDistance("year", "month")).toBe("adjacent");
    expect(pillarDistance("year", "day")).toBe("gap1");
    expect(pillarDistance("hour", "year")).toBe("gap2");
    expect(pillarDistance("year", "luck")).toBe("crossLayer");
    expect(pillarDistance("annual", "monthFlow")).toBe("crossLayer");
  });
  it("三元组按链式最大间隔：年 月 时 = gap1；年 日 时 = gap1；有外来柱 = crossLayer", () => {
    const m = (...ps: string[]) => ps.map((position) => ({ position, char: "" }));
    expect(relationDistance(m("year", "month", "hour"))).toBe("gap1");
    expect(relationDistance(m("hour", "day", "year"))).toBe("gap1");
    expect(relationDistance(m("year", "month", "day"))).toBe("adjacent");
    expect(relationDistance(m("year", "day", "luck"))).toBe("crossLayer");
  });
  it("原局：子丑相邻合 effective；年子时卯 相刑 gap2 不作用；关系照常列出", () => {
    const rs = detectRelations(natal("甲子", "乙丑", "丙寅", "丁卯"));
    const six = rs.branches.find((r) => r.type === "sixCombine")!;
    expect([six.distance, six.effective]).toEqual(["adjacent", true]);
    const pun = rs.branches.find((r) => r.type === "punishment" && r.members.map((x) => x.char).join("") === "子卯")!;
    expect([pun.distance, pun.effective]).toEqual(["gap2", false]);
  });
  it("天干：年甲时庚 gap2 不作用；大运庚冲年甲 crossLayer 起作用", () => {
    const n = natal("甲子", "丙寅", "戊辰", "庚申");
    const clash = detectRelations(n).stems.find((r) => r.type === "stemClash")!;
    expect([clash.distance, clash.effective]).toEqual(["gap2", false]);
    const ext = detectRelationsWithExternal(n, [P("luck", "庚午")]).stems.filter((r) => r.type === "stemClash");
    expect(ext).toHaveLength(1);
    expect([ext[0].distance, ext[0].effective]).toEqual(["crossLayer", true]);
  });
  it("三合 年申 月子 时辰：gap1、起作用", () => {
    const tri = detectBranchRelations(natal("庚申", "戊子", "丁卯", "甲辰")).find((r) => r.type === "tripleCombine")!;
    expect([tri.distance, tri.effective]).toEqual(["gap1", true]);
  });
});

describe("关系口径 relationProfile [T]", () => {
  it("默认 = common，与不传选项完全相同", () => {
    const n = natal("甲子", "丁卯", "庚午", "丙子");
    expect(detectRelations(n, { profile: "common" })).toEqual(detectRelations(n));
  });
  it("子卯：common 刑；mangpai 破不刑", () => {
    expect(types(B2("子", "卯"))).toEqual(["punishment"]);
    expect(types(B2("子", "卯", "mangpai"))).toEqual(["destruction"]);
  });
  it("卯午：两口径都破（mangpai 不分方向）", () => {
    expect(types(B2("卯", "午"))).toContain("destruction");
    expect(types(B2("午", "卯", "mangpai"))).toContain("destruction");
  });
  it("子酉、辰丑、未戌、寅亥、巳申之破：mangpai 不列", () => {
    for (const [a, b] of [["子", "酉"], ["辰", "丑"], ["未", "戌"], ["寅", "亥"], ["巳", "申"]] as Array<[Branch, Branch]>) {
      expect(types(B2(a, b))).toContain("destruction");
      expect(types(B2(a, b, "mangpai"))).not.toContain("destruction");
    }
  });
  it("自刑：mangpai 不计", () => {
    for (const b of ["辰", "午", "酉", "亥"] as Branch[]) {
      expect(types(B2(b, b))).toContain("selfPunishment");
      expect(types(B2(b, b, "mangpai"))).not.toContain("selfPunishment");
    }
  });
  it("三刑不全：寅巳按穿、寅申按冲、巳申按合、丑未按冲（不再另列刑）", () => {
    expect(types(B2("寅", "巳", "mangpai"))).toEqual(["harm"]);
    expect(types(B2("寅", "申", "mangpai"))).toEqual(["sixClash"]);
    expect(types(B2("巳", "申", "mangpai"))).toEqual(["sixCombine"]);
    expect(types(B2("丑", "未", "mangpai"))).toEqual(["sixClash"]);
    expect(types(B2("寅", "巳"))).toEqual(["harm", "punishment"]);
  });
  it("丑戌、未戌 两两仍刑，方向与 common 相同", () => {
    for (const [a, b] of [["丑", "戌"], ["戌", "丑"], ["未", "戌"], ["戌", "未"]] as Array<[Branch, Branch]>) {
      const c = B2(a, b).filter((r) => r.type === "punishment").map((r) => `${r.from}>${r.to}`);
      const m = B2(a, b, "mangpai").filter((r) => r.type === "punishment").map((r) => `${r.from}>${r.to}`);
      expect(m).toEqual(c);
      expect(m).toHaveLength(1);
    }
  });
  it("寅巳申、丑戌未 三字齐全：mangpai 列三刑", () => {
    const rs = detectBranchRelations(natal("甲寅", "乙巳", "丙申", "丁卯"), { profile: "mangpai" });
    expect(rs.filter((r) => r.type === "triplePunishment")).toHaveLength(1);
    expect(rs.filter((r) => r.type === "punishment")).toHaveLength(0);
    const rs2 = detectBranchRelations(natal("甲丑", "乙戌", "丙未", "丁卯"), { profile: "mangpai" });
    expect(rs2.filter((r) => r.type === "triplePunishment")).toHaveLength(1);
    expect(rs2.filter((r) => r.type === "punishment").map((r) => r.members.map((x) => x.char).join(""))).toEqual(["丑戌", "戌未"]);
  });
  it("六合 / 六冲 / 六害 / 三合 两口径相同", () => {
    const keep = ["sixCombine", "sixClash", "harm", "tripleCombine", "halfCombine", "archCombine", "directionalCombine", "halfDirectional"];
    const n = natal("甲子", "丁丑", "庚午", "丙辰");
    const pick = (rs: BranchRelation[]) => rs.filter((r) => keep.includes(r.type));
    expect(pick(detectBranchRelations(n, { profile: "mangpai" }))).toEqual(pick(detectBranchRelations(n)));
  });
});
