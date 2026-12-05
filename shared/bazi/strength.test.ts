/**
 * 合化按化出的五行看（1.7.0，站长 2026-12-04 定案）：力量计算与关系标注。夹具全部为自编四柱（虚构）。
 */
import { describe, expect, it } from "vitest";
import { detectBranchRelations, type BranchRelation, type PositionedPillar } from "./relations";
import { branchPartyForce, combinePairs, tombPartyForce } from "./strength";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as never, branch: gz[1] as never });
const natal = (...gz: string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]));
const via = (f: ReturnType<typeof branchPartyForce>) => f.members.filter((m) => m.via === "combine").map((m) => `${m.position}${m.char}`);
const rel = (rs: BranchRelation[], type: string, chars: string) =>
  rs.find((r) => r.type === type && r.members.map((m) => m.char).sort().join("") === chars.split("").sort().join(""));

describe("合化按化出的五行看：力量", () => {
  it("合类两字取自关系表：六合 6 组、三合每局 3 对；三会、半会不在其中（三会不增力）", () => {
    expect(combinePairs().length).toBe(6 + 4 * 3);
    expect(combinePairs().some(([, , , kind]) => (kind as string) === "halfDirectional")).toBe(false);
  });

  it("卯戌合卯弱：卯计入戌（火）一方", () => {
    const n = natal("乙卯", "丙戌", "庚子", "丙子");
    const f = tombPartyForce(n[1], n);
    expect(via(f)).toEqual(["year卯"]);
    expect([f.lo, f.hi]).toEqual([51, 51]);
    const r = rel(detectBranchRelations(n), "sixCombine", "卯戌")!;
    expect([r.combineEffect, r.actsAsElement]).toEqual(["fireBoost", "火"]);
  });

  it("卯戌合卯旺（按木克土论）：卯不计入火方，关系不标 actsAsElement（分支不变）", () => {
    const n = natal("乙亥", "丁卯", "庚戌", "丙子");
    const f = tombPartyForce(n[2], n);
    expect(via(f)).toEqual([]);
    const r = rel(detectBranchRelations(n), "sixCombine", "卯戌")!;
    expect(r.combineEffect).toBe("woodControlsEarth");
    expect(r.actsAsElement).toBeUndefined();
  });

  it("推广到全部五行：申辰拱水，申计入辰（水）一方；关掉 combineTransform 即 1.6.0 算法（申只进上界）", () => {
    const n = natal("庚申", "戊辰", "甲午", "丙寅");
    const f = tombPartyForce(n[1], n);
    expect(via(f)).toEqual(["year申"]);
    expect([f.lo, f.hi]).toEqual([51, 51]);
    const f0 = tombPartyForce(n[1], n, [], { combineTransform: false });
    expect([f0.lo, f0.hi]).toEqual([50, 51]);
  });

  it("六合化土：午未合，算土一方时午计入；算火一方时未不计入（午未半会不增力）", () => {
    const n = natal("庚子", "己未", "甲午", "丙子");
    expect(via(branchPartyForce(n[1], "土", n))).toEqual(["day午"]);
    expect(via(branchPartyForce(n[2], "火", n))).toEqual([]);
  });

  it("隔两柱不作用：年卯与时戌不合化", () => {
    const n = natal("乙卯", "庚子", "庚子", "丙戌");
    expect(via(tombPartyForce(n[3], n))).toEqual([]);
  });

  it("拱的位置条件：缺省 anyTwo 两字不相邻也化（站长 2026-12-04 定案）；adjacentOrWang 档不相邻、不都在旺点则不化", () => {
    const n = natal("庚申", "甲午", "戊辰", "丙寅"); // 年申、日辰 隔一柱
    expect(via(tombPartyForce(n[2], n))).toEqual(["year申"]);
    expect(via(tombPartyForce(n[2], n, [], { archMode: "adjacentOrWang" }))).toEqual([]);
    const far = natal("庚申", "甲午", "丙寅", "戊辰"); // 年申、时辰 隔两柱：anyTwo 也算
    expect(via(tombPartyForce(far[3], far))).toEqual(["year申"]);
    expect(via(tombPartyForce(far[3], far, [], { archMode: "adjacentOrWang" }))).toEqual([]);
  });
});

describe("合化按化出的五行看：关系标注", () => {
  it("带合化五行的合都标 actsAsElement（六合 / 半合 / 拱 / 三合）；三会、半会与冲刑等不标", () => {
    const rs = detectBranchRelations(natal("甲子", "乙丑", "丙寅", "丁亥"));
    expect(rel(rs, "sixCombine", "子丑")!.actsAsElement).toBe("土");
    expect(rel(rs, "sixCombine", "寅亥")!.actsAsElement).toBe("木");
    expect(rel(rs, "halfDirectional", "子丑")!.actsAsElement).toBeUndefined();
    expect(rs.filter((r) => r.type === "sixClash" || r.type === "harm").every((r) => r.actsAsElement === undefined)).toBe(true);
    const tri = detectBranchRelations(natal("甲子", "壬申", "壬子", "甲辰")); // 申辰在月、时两旺点：拱成立
    expect(rel(tri, "tripleCombine", "申子辰")!.actsAsElement).toBe("水");
    expect(rel(tri, "archCombine", "申辰")!.actsAsElement).toBe("水");
  });

  it("拱位置条件不成立（notMet，adjacentOrWang 档）不标；缺省 anyTwo 成立即标", () => {
    const rs = detectBranchRelations(natal("庚申", "甲午", "戊辰", "丙寅"), { archMode: "adjacentOrWang" });
    const r = rel(rs, "archCombine", "申辰")!;
    expect(r.conditionStatus).toBe("notMet");
    expect(r.actsAsElement).toBeUndefined();
    const n = rel(detectBranchRelations(natal("庚申", "甲午", "戊辰", "丙寅")), "archCombine", "申辰")!;
    expect([n.conditionStatus, n.actsAsElement]).toEqual(["holds", "水"]);
  });
});
