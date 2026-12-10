/**
 * 合化按化出的五行看（1.7.0，站长 2026-12-04 定案）：力量计算与关系标注。夹具全部为自编四柱（虚构）。
 */
import { describe, expect, it } from "vitest";
import { detectBranchRelations, isLopsided, type BranchRelation, type PositionedPillar } from "./relations";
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

  it("拱不论化（1.11.0 起按主体系）：申辰拱水，申不计入辰（水）一方；与关掉 combineTransform 同", () => {
    const n = natal("庚申", "戊辰", "甲午", "丙寅");
    const f = tombPartyForce(n[1], n);
    expect(via(f)).toEqual([]);
    expect([f.lo, f.hi]).toEqual([50, 51]);
    const f0 = tombPartyForce(n[1], n, [], { combineTransform: false });
    expect([f0.lo, f0.hi]).toEqual([50, 51]);
  });

  it("六合一般合而不化（1.11.0 起按主体系取法）：午未合不把午计入土一方；午未半会也不增力", () => {
    const n = natal("庚子", "己未", "甲午", "丙子");
    expect(via(branchPartyForce(n[1], "土", n))).toEqual([]);
    expect(via(branchPartyForce(n[2], "火", n))).toEqual([]);
  });

  it("三合：中神在月支或时支才论化；半合不论化", () => {
    // 寅午戌，午在月支：三字都按火算
    const yes = natal("甲寅", "庚午", "丙戌", "丁未");
    expect(via(branchPartyForce(yes[0], "火", yes))).toContain("day戌");
    // 午在日支：合而不化，寅、戌不计入火一方
    const no = natal("甲寅", "庚子", "丙午", "丙戌");
    expect(via(branchPartyForce(no[2], "火", no))).toEqual([]);
    // 只有两字（半合）：不论化
    const half = natal("甲寅", "庚午", "丙子", "丙子");
    expect(via(branchPartyForce(half[1], "火", half))).toEqual([]);
  });

  it("隔两柱不作用：年卯与时戌不合化", () => {
    const n = natal("乙卯", "庚子", "庚子", "丙戌");
    expect(via(tombPartyForce(n[3], n))).toEqual([]);
  });

  it("拱不论化（1.11.0 起）：不论位置条件成不成立，拱两字都不计入中神五行一方", () => {
    const n = natal("庚申", "甲午", "戊辰", "丙寅"); // 年申、日辰 隔一柱
    expect(via(tombPartyForce(n[2], n))).toEqual([]);
    expect(via(tombPartyForce(n[2], n, [], { archMode: "adjacentOrWang" }))).toEqual([]);
    const far = natal("庚申", "甲午", "丙寅", "戊辰"); // 年申、时辰 隔两柱
    expect(via(tombPartyForce(far[3], far))).toEqual([]);
  });
});

describe("合化按化出的五行看：关系标注", () => {
  it("只有论化的合标 actsAsElement（三合化成、卯戌卯弱）；一般六合、半合、拱、三会与冲刑等不标", () => {
    const rs = detectBranchRelations(natal("甲子", "乙丑", "丙寅", "丁亥"));
    expect(rel(rs, "sixCombine", "子丑")!.actsAsElement).toBeUndefined();
    expect(rel(rs, "sixCombine", "寅亥")!.actsAsElement).toBeUndefined();
    expect(rel(rs, "halfDirectional", "子丑")!.actsAsElement).toBeUndefined();
    expect(rs.filter((r) => r.type === "sixClash" || r.type === "harm").every((r) => r.actsAsElement === undefined)).toBe(true);
    const tri = detectBranchRelations(natal("甲子", "壬申", "壬子", "甲辰")); // 申辰在月、时两旺点：拱成立
    // 中神子在年、日，不在月时：三合合而不化
    expect(rel(tri, "tripleCombine", "申子辰")!.actsAsElement).toBeUndefined();
    expect(rel(tri, "archCombine", "申辰")!.actsAsElement).toBeUndefined(); // 拱不论化
    const tri2 = detectBranchRelations(natal("甲申", "壬子", "壬辰", "甲辰")); // 中神子在月支、无冲穿：化
    expect(rel(tri2, "tripleCombine", "申子辰")!.actsAsElement).toBe("水");
    // 时支寅冲申：受干扰，合而不化
    const tri3 = detectBranchRelations(natal("甲申", "壬子", "壬辰", "甲寅"));
    expect(rel(tri3, "tripleCombine", "申子辰")!.actsAsElement).toBeUndefined();
    // 中神在时支、月支戌（土）不旺相水（又与辰相冲）：不化
    const tri4 = detectBranchRelations(natal("甲申", "甲戌", "壬辰", "庚子"));
    expect(rel(tri4, "tripleCombine", "申子辰")!.actsAsElement).toBeUndefined();
    const tri5 = detectBranchRelations(natal("甲申", "甲申", "壬辰", "庚子")); // 中神在时支、月支申金生水：旺相，化
    expect(rel(tri5, "tripleCombine", "申子辰")!.actsAsElement).toBe("水");
  });

  it("拱位置条件不成立（notMet，adjacentOrWang 档）不标；成立也不标（拱不论化）", () => {
    const rs = detectBranchRelations(natal("庚申", "甲午", "戊辰", "丙寅"), { archMode: "adjacentOrWang" });
    const r = rel(rs, "archCombine", "申辰")!;
    expect(r.conditionStatus).toBe("notMet");
    expect(r.actsAsElement).toBeUndefined();
    const n = rel(detectBranchRelations(natal("庚申", "甲午", "戊辰", "丙寅")), "archCombine", "申辰")!;
    expect([n.conditionStatus, n.actsAsElement]).toEqual(["holds", undefined]);
  });
});

describe("巳申、午未六合：先比力量，悬殊才制 / 化（依主体系口径）", () => {
  const six = (gz: string[]) => detectBranchRelations(natal(...gz)).filter((r) => r.type === "sixCombine");
  it("悬殊＝强方下界含旺点（≥48）、弱方上界只有年日支（≤2）", () => {
    expect(isLopsided({ lo: 50 }, { hi: 1 })).toBe(true);
    expect(isLopsided({ lo: 50 }, { hi: 48 })).toBe(false);
    expect(isLopsided({ lo: 40 }, { hi: 1 })).toBe(false);
  });
  it("巳申：申悬殊旺，巳随金走（按金论）；巳悬殊旺，制申不绝；相当，合则得到", () => {
    const metal = six(["庚申", "庚申", "丁巳", "庚子"]).find((r) => r.members.some((m) => m.position === "month"))!;
    expect([metal.combineEffect, metal.actsAsElement]).toEqual(["siBecomesMetal", "金"]);
    const n = natal("庚申", "庚申", "丁巳", "庚子");
    expect(via(branchPartyForce(n[1], "金", n))).toContain("day巳");
    const fire = six(["甲申", "丁巳", "庚子", "庚辰"])[0]!;
    expect([fire.combineEffect, fire.actsAsElement]).toEqual(["siControlsShen", undefined]);
    expect(fire.conditionNote).toContain("制申（制不绝）");
    expect(six(["丁巳", "丙午", "丁巳", "庚申"])[0]!.combineEffect).toBe("balancedCombine");
  });
  it("午未：午悬殊旺化成灰；未悬殊大，未让午火更热；相当，午生未", () => {
    expect(six(["丙午", "丙午", "丁未", "壬子"]).find((r) => r.members.some((m) => m.position === "month"))!.combineEffect).toBe("ashes");
    expect(six(["甲子", "辛未", "丙午", "壬子"])[0]!.combineEffect).toBe("weiHeatsWu");
  });
});

describe("巳申、午未判定传到得财途径与结构表；比力量不把对方同类算进来", () => {
  it("午未化成灰：年支未（财）这一路得不到；结构表写明", async () => {
    const { gainToolsOf } = await import("./gainTools");
    const { chartOf } = await import("../baziRules/testChart");
    const { buildNatalStructure } = await import("../../server/services/baziDiagnosis/structure");
    const c = chartOf(["丁未", "丙午", "甲子", "丙寅"], "male");
    const he = gainToolsOf(c).filter((t) => t.way === "合" && t.toZh.startsWith("年支未"));
    expect(he.map((t) => [t.holds, t.gainZh])).toEqual([[false, "得不到"]]);
    expect(he[0]!.noteZh).toContain("化成灰");
    expect(he[0]!.noteZh).not.toContain("不算");
    const row = buildNatalStructure(c).groups.find((g) => g.key === "sixCombine")!.rows[0]!;
    expect(row.noteZh).toContain("午未合化成灰");
  });
  it("巳申：申旺巳随金走，日支巳（财）这一路得不到", async () => {
    const { gainToolsOf } = await import("./gainTools");
    const { chartOf } = await import("../baziRules/testChart");
    const c = chartOf(["壬申", "庚申", "癸巳", "癸亥"], "male");
    const he = gainToolsOf(c).filter((t) => t.way === "合" && t.toZh === "日支巳（正财）");
    expect(he.map((t) => [t.holds, t.gainZh])).toEqual([[false, "得不到"]]);
    expect(he[0]!.noteZh).toContain("巳随金走");
  });
  it("未旁另有午：未一方不把午算进来——年未对月午、日午、流年午都判化成灰", () => {
    const ps = natal("丁未", "丙午", "甲午", "丙寅");
    const rs = detectBranchRelations([...ps, P("annual", "戊午")]).filter((r) => r.type === "sixCombine");
    expect(rs.map((r) => r.combineEffect)).toEqual(["ashes", "ashes", "ashes"]);
  });
});

describe("巳随金走而去合的就是巳", () => {
  it("得财途径写「巳随金走，按合到论」", async () => {
    const { gainToolsOf } = await import("./gainTools");
    const { chartOf } = await import("../baziRules/testChart");
    // 丁日主：日支巳（比劫）合月支申（财），申在月令悬殊旺——巳随金走，去合的就是巳，按合到论
    const c = chartOf(["壬子", "庚申", "丁巳", "庚子"], "male");
    const he = gainToolsOf(c).filter((t) => t.way === "合" && t.byZh === "日支巳" && t.toZh.startsWith("月支申"));
    expect(he.map((t) => [t.holds, t.gainZh])).toEqual([[true, "完整得到"]]);
    expect(he[0]!.noteZh).toContain("巳随金走，按合到论");
    expect(he[0]!.noteZh).not.toContain("巳随金走；巳随金走");
  });
});
