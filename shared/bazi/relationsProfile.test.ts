/**
 * 关系的作用距离（distance / effective）与关系口径（relationProfile）测试。
 *
 * 期望值来源（诚实标注）：
 * [V] 主体系定论：原局隔两柱不作用。
 * [V4] / [V5] / [V9] 主体系（1.4.0 起 mangpai 为默认口径，内容按主体系核对）。
 * [C] common 口径（通行命书表）仍可显式选用。
 * 夹具为自编四柱。
 */
import { describe, expect, it } from "vitest";
import type { Branch, Stem } from "./constants";
import {
  DEFAULT_RELATION_PROFILE, archMiddleOf, detectBranchRelations, detectRelations, detectRelationsWithExternal, originTombOf,
  maoWuDestructionSeverity, pillarDistance, relationDistance,
  type BranchRelation, type PositionedPillar,
} from "./relations";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as Stem, branch: gz[1] as Branch });
const natal = (...gz: string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]));
/** 年、日两柱（月令不参与，免得触发「卯月」条件）；gap1 在原局起作用 */
const B2 = (a: Branch, b: Branch, profile?: "common" | "mangpai") =>
  detectBranchRelations([{ position: "year", stem: "甲", branch: a }, { position: "day", stem: "甲", branch: b }], { profile });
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
    const rs = detectRelations(natal("甲子", "乙丑", "丙寅", "丁卯"), { profile: "common" });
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

describe("关系口径 relationProfile", () => {
  it("[V5] 默认 = mangpai，与显式传 mangpai 完全相同", () => {
    expect(DEFAULT_RELATION_PROFILE).toBe("mangpai");
    const n = natal("甲子", "丁卯", "庚午", "丙子");
    expect(detectRelations(n)).toEqual(detectRelations(n, { profile: "mangpai" }));
  });
  it("[V5] 子卯：只论破不论刑；[C] common 仍刑", () => {
    expect(types(B2("子", "卯"))).toEqual(["destruction"]);
    expect(types(B2("子", "卯", "common"))).toEqual(["punishment"]);
  });
  it("[C] 子酉、辰丑、未戌、寅亥、巳申之破：mangpai 不列，common 列", () => {
    for (const [a, b] of [["子", "酉"], ["辰", "丑"], ["未", "戌"], ["寅", "亥"], ["巳", "申"]] as Array<[Branch, Branch]>) {
      expect(types(B2(a, b, "common"))).toContain("destruction");
      expect(types(B2(a, b))).not.toContain("destruction");
    }
  });
  it("[V5] 没有自刑", () => {
    for (const b of ["辰", "午", "酉", "亥"] as Branch[]) {
      expect(types(B2(b, b, "common"))).toContain("selfPunishment");
      expect(types(B2(b, b))).not.toContain("selfPunishment");
    }
  });
  it("[V5] 寅巳申拆开：寅巳穿、寅申冲、巳申合；丑未冲（都不另列刑）", () => {
    expect(types(B2("寅", "巳"))).toEqual(["harm"]);
    expect(types(B2("寅", "申"))).toEqual(["sixClash"]);
    expect(types(B2("巳", "申"))).toEqual(["sixCombine"]);
    expect(types(B2("丑", "未"))).toEqual(["sixClash"]);
    expect(types(B2("寅", "巳", "common"))).toEqual(["harm", "punishment"]);
  });
  it("[V5] 丑戌沿用原方向；未戌同力不设方向，通行口径仍按原表", () => {
    for (const [a, b] of [["丑", "戌"], ["戌", "丑"], ["未", "戌"], ["戌", "未"]] as Array<[Branch, Branch]>) {
      const c = B2(a, b, "common").filter((r) => r.type === "punishment").map((r) => `${r.from}>${r.to}`);
      const m = B2(a, b).filter((r) => r.type === "punishment");
      if (a === "未" || b === "未") {
        expect(m[0].from).toBeUndefined();
        expect(m[0].to).toBeUndefined();
        expect(c).toEqual([a === "戌" ? "year>day" : "day>year"]);
      } else expect(m.map((r) => `${r.from}>${r.to}`)).toEqual(c);
      expect(m).toHaveLength(1);
      expect(m[0].basis).toContain("主体系");
    }
  });
  it("[V5] 三刑只论丑未戌：寅巳申三字齐全不列三刑；丑戌未齐全列三刑（命占三刑），年时隔两柱也起作用", () => {
    const rs = detectBranchRelations(natal("甲寅", "乙巳", "丙申", "丁卯"));
    expect(rs.filter((r) => r.type === "triplePunishment")).toHaveLength(0);
    expect(rs.filter((r) => r.type === "punishment")).toHaveLength(0);
    expect(detectBranchRelations(natal("甲寅", "乙巳", "丙申", "丁卯"), { profile: "common" }).filter((r) => r.type === "triplePunishment")).toHaveLength(1);
    const rs2 = detectBranchRelations(natal("乙丑", "丙戌", "丁卯", "己未"));
    const tri = rs2.filter((r) => r.type === "triplePunishment");
    expect(tri).toHaveLength(1);
    expect(tri[0].aliases).toContain("命占三刑");
    expect([tri[0].distance, tri[0].effective]).toEqual(["gap1", true]);
    const rs3 = detectBranchRelations(natal("乙丑", "丙戌", "丁卯", "辛卯").slice(0, 3).concat([P("hour", "己未")]));
    expect(rs3.filter((r) => r.type === "triplePunishment")[0].effective).toBe(true);
    expect(rs2.filter((r) => r.type === "punishment").map((r) => r.members.map((x) => x.char).join(""))).toEqual(["丑戌", "戌未"]);
  });
  it("六合 / 六冲 / 三合 两口径相同", () => {
    const keep = ["sixCombine", "sixClash", "tripleCombine", "halfCombine", "directionalCombine", "halfDirectional"];
    const n = natal("甲子", "丁丑", "庚午", "丙辰");
    const pick = (rs: BranchRelation[]) => rs.filter((r) => keep.includes(r.type));
    expect(pick(detectBranchRelations(n))).toEqual(pick(detectBranchRelations(n, { profile: "common" })));
  });
});

describe("相破有条件 [V5]", () => {
  const po = (rs: BranchRelation[]) => rs.filter((r) => r.type === "destruction");
  it("只有子卯、卯午两组：子卯条件待判；卯午相见即破（站长 2026-12-04 定案）", () => {
    for (const [a, b] of [["子", "卯"], ["卯", "子"]] as Array<[Branch, Branch]>) {
      const r = po(B2(a, b));
      expect(r).toHaveLength(1);
      expect([r[0].conditionStatus, r[0].effective, r[0].severity]).toEqual(["pending", true, undefined]);
      expect(r[0].basis).toContain("主体系");
    }
    for (const [a, b] of [["卯", "午"], ["午", "卯"]] as Array<[Branch, Branch]>) {
      const r = po(B2(a, b));
      expect(r).toHaveLength(1);
      expect([r[0].conditionStatus, r[0].effective, r[0].severity]).toEqual(["holds", true, "normal"]);
      expect(r[0].basis).toContain("相见即破");
    }
  });
  it("生在卯月：子卯基本不破 → notMet、不起作用（关系仍列出）", () => {
    const r = po(detectBranchRelations(natal("甲子", "丁卯", "庚辰", "丙戌")));
    expect(r).toHaveLength(1);
    expect([r[0].conditionStatus, r[0].effective]).toEqual(["notMet", false]);
  });
  it("卯月以外的子卯（日卯、时子）：待判", () => {
    const r = po(detectBranchRelations(natal("甲辰", "丙寅", "丁卯", "庚子")));
    expect(r.map((x) => x.conditionStatus)).toEqual(["pending"]);
  });
  it("卯午：原局有戌也相见即破；不寒不多为 normal", () => {
    const r = po(detectBranchRelations(natal("甲戌", "丁卯", "庚午", "丙子")));
    const kw = r.find((x) => x.members.map((m) => m.char).join("") === "卯午")!;
    expect([kw.conditionStatus, kw.severity]).toEqual(["holds", "normal"]);
  });
  it("卯午破的轻重：某方太多（两个卯或两个午）为 heavy", () => {
    const r = po(detectBranchRelations(natal("丁卯", "丙午", "甲午", "丙寅")));
    expect(r.length).toBe(2);
    expect(r.every((x) => x.conditionStatus === "holds" && x.severity === "heavy")).toBe(true);
    expect(r[0].conditionNote).toContain("太多");
    // 岁运带来的第二个午也算多
    const n = natal("甲辰", "丙寅", "丁卯", "庚戌");
    const ex = detectRelationsWithExternal(n, [{ position: "annual", stem: "甲", branch: "午" }, { position: "luck", stem: "丙", branch: "午" }]).branches;
    const ext = po(ex).filter((x) => x.members.some((m) => m.char === "午"));
    expect(ext.length).toBe(2);
    expect(ext.every((x) => x.severity === "heavy")).toBe(true);
  });
  it("卯午破的轻重：局寒（月令亥子丑、原局火字不超过一个）为 heavy；冬令但火多为 normal", () => {
    const cold = po(detectBranchRelations(natal("壬子", "壬子", "乙卯", "庚午"))).find((x) => x.members.some((m) => m.char === "午"))!;
    expect([cold.conditionStatus, cold.severity]).toEqual(["holds", "heavy"]);
    expect(cold.conditionNote).toContain("局寒");
    const warm = po(detectBranchRelations(natal("丙子", "丙子", "乙卯", "庚午"))).find((x) => x.members.some((m) => m.char === "午"))!;
    expect(warm.severity).toBe("normal");
    expect(maoWuDestructionSeverity(natal("壬子", "壬子", "乙卯", "庚午")).severity).toBe("heavy");
  });
});

describe("六穿 [V4]", () => {
  const harm = (rs: BranchRelation[]) => rs.filter((r) => r.type === "harm");
  it("子未、丑午 见面就穿：holds", () => {
    for (const [a, b] of [["子", "未"], ["午", "丑"]] as Array<[Branch, Branch]>) {
      expect(harm(B2(a, b)).map((r) => r.conditionStatus)).toEqual(["holds"]);
    }
  });
  it("酉戌：力量相当、旁边无水也无火，论相生，不穿（依主体系口径）", () => {
    const r = harm(B2("戌", "酉"));
    expect(r).toHaveLength(1);
    expect([r[0].conditionStatus, r[0].effective]).toEqual(["notMet", false]);
    expect(r[0].conditionNote).toContain("论相生，不穿");
  });
  it("卯辰、申亥（站长 2026-12-04 定案）：原局相邻即穿，隔柱不穿（notMet、不生效、写明原因）；方向照旧（巳不穿寅、亥不穿申）", () => {
    const cases: Array<[Branch, Branch, Branch]> = [["辰", "卯", "卯"], ["亥", "申", "申"]];
    for (const [a, b, from] of cases) {
      const apart = harm(B2(a, b));
      expect(apart).toHaveLength(1);
      expect([apart[0].conditionStatus, apart[0].effective]).toEqual(["notMet", false]);
      expect(apart[0].conditionNote).toContain("不相邻");
      expect(apart[0].members.find((m) => m.position === apart[0].from)!.char).toBe(from);
      const near = harm(detectBranchRelations([{ position: "year", stem: "甲", branch: a }, { position: "month", stem: "甲", branch: b }]));
      expect([near[0].conditionStatus, near[0].effective]).toEqual(["holds", true]);
      expect(near[0].conditionNote).toContain("相邻");
    }
  });
  it("寅巳（站长裁定）：平常论木生火、不穿；湿木（寅旁有水且水在月时）或极燥（木火都占月时、原局无水）才穿；巳不穿寅", () => {
    // 寅在月支、旁边年支子，水又在时支：湿木，寅穿巳（原局相邻）
    const wet = harm(detectBranchRelations(natal("庚子", "丙寅", "丁巳", "壬子")));
    expect([wet[0]!.conditionStatus, wet[0]!.effective]).toEqual(["holds", true]);
    expect(wet[0]!.conditionNote).toContain("湿木");
    expect(wet[0]!.members.find((m) => m.position === wet[0]!.from)!.char).toBe("寅");
    // 寅旁有水但水不在月时：木生火，不穿
    const wetWeak = harm(detectBranchRelations(natal("庚子", "丙寅", "丁巳", "辛酉")));
    expect([wetWeak[0]!.conditionStatus, wetWeak[0]!.effective]).toEqual(["notMet", false]);
    // 原局没有水、木火没都占旺点：木生火，不穿
    const dry = harm(detectBranchRelations(natal("丙午", "丙寅", "丁巳", "辛酉")));
    expect([dry[0]!.conditionStatus, dry[0]!.effective]).toEqual(["notMet", false]);
    expect(dry[0]!.conditionNote).toContain("寅木生巳火");
    // 极燥：月支寅（木）、时支午（火），原局无水
    const veryDry = harm(detectBranchRelations(natal("丙辰", "丙寅", "丁巳", "甲午")));
    expect(veryDry[0]!.conditionStatus).toBe("holds");
    expect(veryDry[0]!.conditionNote).toContain("极燥");
    // 跨层：流年寅来，本柱天干壬且原局水在时支：湿木照穿；原局无水不穿
    const ext = harm(detectRelationsWithExternal(natal("庚子", "丁巳", "壬辰", "辛亥"), [P("annual", "壬寅")]).branches).find((r) => r.members.some((m) => m.position === "annual"))!;
    expect(ext.conditionStatus).toBe("holds");
    const extDry = harm(detectRelationsWithExternal(natal("丙午", "丁巳", "戊辰", "丙午"), [P("annual", "丙寅")]).branches).find((r) => r.members.some((m) => m.position === "annual"))!;
    expect([extDry.conditionStatus, extDry.effective]).toEqual(["notMet", false]);
  });
  it("[C] common 口径六害不带条件", () => {
    expect(harm(B2("寅", "巳", "common"))[0].conditionStatus).toBeUndefined();
  });
});

describe("拱 [V4][V9]（1.8.0 起缺省 anyTwo：三合任意两字即成拱，站长 2026-12-04 定案；adjacentOrWang 保留可选）", () => {
  const arch = (rs: BranchRelation[]) => rs.filter((r) => r.type === "archCombine");
  it("相邻 申辰拱子：holds；年申 日辰（隔一柱、非旺点）：缺省 anyTwo 也 holds（站长 2026-12-04 定案），adjacentOrWang 档 notMet", () => {
    expect(arch(detectBranchRelations(natal("庚申", "甲辰", "丁卯", "丁卯")))[0].conditionStatus).toBe("holds");
    const r = arch(detectBranchRelations(natal("庚申", "丁卯", "甲辰", "丁卯")))[0];
    expect([r.conditionStatus, r.effective]).toEqual(["holds", true]);
    expect(r.basis).toContain("任意两字即成拱");
    const old = arch(detectBranchRelations(natal("庚申", "丁卯", "甲辰", "丁卯"), { archMode: "adjacentOrWang" }))[0];
    expect([old.conditionStatus, old.effective]).toEqual(["notMet", false]);
  });
  it("月申 时辰都在旺点：holds", () => {
    expect(arch(detectBranchRelations(natal("丁卯", "庚申", "丁卯", "甲辰")))[0].conditionStatus).toBe("holds");
  });
  it("亥未见面就拱：年亥 时未也 holds 且起作用", () => {
    const r = arch(detectBranchRelations(natal("辛亥", "丁卯", "丁卯", "乙未")))[0];
    expect([r.conditionStatus, r.effective]).toEqual(["holds", true]);
  });
  it("寅戌拱午：位置满足仍待判（须火旺不湿不寒）；巳丑：丑在月令、巳不在令 holds，否则待判", () => {
    expect(arch(detectBranchRelations(natal("丙寅", "甲戌", "丁卯", "丁卯")))[0].conditionStatus).toBe("pending");
    expect(arch(detectBranchRelations(natal("丁巳", "乙丑", "丁卯", "丁卯")))[0].conditionStatus).toBe("holds");
    expect(arch(detectBranchRelations(natal("乙丑", "丁巳", "丁卯", "丁卯")))[0].conditionStatus).toBe("pending");
  });
  it("adjacentOrWang 档：原局与岁运之间的拱待判；缺省 anyTwo / 旧名 anyPosition：不受宫位限制", () => {
    const n = natal("庚申", "丁卯", "丁卯", "丁卯");
    const ext = arch(detectRelationsWithExternal(n, [P("annual", "甲辰")], { archMode: "adjacentOrWang" }).branches);
    expect(ext[0].conditionStatus).toBe("pending");
    expect(arch(detectRelationsWithExternal(n, [P("annual", "甲辰")]).branches)[0].conditionStatus).toBe("holds");
    const any = arch(detectRelationsWithExternal(n, [P("annual", "甲辰")], { archMode: "anyPosition" }).branches);
    expect(any[0].conditionStatus).toBe("holds");
    const far = arch(detectBranchRelations(natal("庚申", "丁卯", "丁卯", "甲辰"), { archMode: "anyPosition" }))[0];
    expect([far.distance, far.conditionStatus, far.effective]).toEqual(["gap2", "holds", true]);
  });
  it("寅戌拱午：位置不限（缺省 anyTwo），年寅 日戌隔一柱也只待火势；adjacentOrWang 档 notMet；月寅 时戌都在旺点仍待火势；跨层待判", () => {
    const far = arch(detectBranchRelations(natal("丙寅", "丁卯", "甲戌", "丁卯")))[0];
    expect([far.conditionStatus, far.effective]).toEqual(["pending", true]);
    const farOld = arch(detectBranchRelations(natal("丙寅", "丁卯", "甲戌", "丁卯"), { archMode: "adjacentOrWang" }))[0];
    expect([farOld.conditionStatus, farOld.effective]).toEqual(["notMet", false]);
    const wang = arch(detectBranchRelations(natal("丁卯", "丙寅", "丁卯", "甲戌")))[0];
    expect([wang.conditionStatus, wang.effective, wang.conditionNote]).toEqual(["pending", true, "拱出午：寅戌拱火须原局火较旺、不湿不寒，否则只取象，待判"]);
    const adj = arch(detectBranchRelations(natal("丁卯", "丁卯", "丙寅", "甲戌")))[0];
    expect(adj.conditionStatus).toBe("pending");
    const ext = arch(detectRelationsWithExternal(natal("丙寅", "丁卯", "丁卯", "丁卯"), [P("annual", "甲戌")]).branches);
    expect(ext[0].conditionStatus).toBe("pending");
    // 拱只列关系，不改两字五行，也不生出新字
    expect(adj.element).toBe("火");
    expect(adj.members.map((m) => m.char)).toEqual(["寅", "戌"]);
  });
  it("archMiddleOf", () => {
    expect([archMiddleOf("辰", "申"), archMiddleOf("未", "亥"), archMiddleOf("寅", "戌"), archMiddleOf("巳", "丑"), archMiddleOf("子", "辰")])
      .toEqual(["子", "卯", "午", "酉", null]);
  });
});

describe("五行归库（出处）[V5]", () => {
  it("水归辰、木归未、火归戌、金归丑；寅归未、申归丑、亥归辰、巳归戌（不是三合库）；土无出处", () => {
    const m = (cs: string[]) => cs.map((c) => originTombOf(c as Branch));
    expect(m(["壬", "癸", "亥", "子"])).toEqual(["辰", "辰", "辰", "辰"]);
    expect(m(["甲", "乙", "寅", "卯"])).toEqual(["未", "未", "未", "未"]);
    expect(m(["丙", "丁", "巳", "午"])).toEqual(["戌", "戌", "戌", "戌"]);
    expect(m(["庚", "辛", "申", "酉"])).toEqual(["丑", "丑", "丑", "丑"]);
    expect(m(["戊", "己", "辰", "丑"])).toEqual([null, null, null, null]);
  });
});

describe("卯戌合（1.6.0，主体系，负责人确认）：不论化，卯弱给戌中之火添力、卯旺按木克土论", () => {
  const sixMaoXu = (rs: BranchRelation[]) => rs.filter((r) => r.type === "sixCombine" && r.members.some((m) => m.char === "卯") && r.members.some((m) => m.char === "戌"));
  it("卯弱（年卯 1 对 月戌 50 + 时午 48）：fireBoost；合照列，element 仍为表值、成员字不变", () => {
    const r = sixMaoXu(detectBranchRelations(natal("癸卯", "壬戌", "丙辰", "甲午")))[0];
    expect(r.combineEffect).toBe("fireBoost");
    expect(r.combineForce).toMatchObject({ mao: { lo: 1, hi: 1 }, xu: { lo: 98, hi: 98 }, result: "B" });
    expect(r.members.map((m) => m.char)).toEqual(["卯", "戌"]);
    expect(r.conditionStatus).toBeUndefined();
    expect(r.basis).toContain("不论化");
  });
  it("卯旺（月卯 50 + 时寅 48 对 日戌 1）：woodControlsEarth", () => {
    const r = sixMaoXu(detectBranchRelations(natal("甲子", "丁卯", "丙戌", "庚寅")))[0];
    expect(r.combineEffect).toBe("woodControlsEarth");
    expect(r.combineForce?.result).toBe("A");
  });
  it("卯戌力量相当（月卯 50 对 时戌 48）：比不出来记 pending", () => {
    const r = sixMaoXu(detectBranchRelations(natal("甲子", "丁卯", "丙辰", "戊戌")))[0];
    expect(r.combineEffect).toBe("pending");
  });
  it("岁运卯合原局月戌：岁运字不计分 → 卯弱 fireBoost；岁运之间（两边都是 0）→ pending", () => {
    const n = natal("甲子", "壬戌", "丙辰", "戊子");
    const r = sixMaoXu(detectRelationsWithExternal(n, [P("annual", "辛卯")]).branches)[0];
    expect(r.combineEffect).toBe("fireBoost");
    const both = sixMaoXu(detectRelationsWithExternal(natal("甲子", "丙子", "丙辰", "戊子"), [P("luck", "辛卯"), P("annual", "甲戌")]).branches)[0];
    expect(both.combineEffect).toBe("pending");
  });
  it("common 口径不给 combineEffect", () => {
    const r = sixMaoXu(detectBranchRelations(natal("癸卯", "壬戌", "丙辰", "甲午"), { profile: "common" }))[0];
    expect(r.combineEffect).toBeUndefined();
  });
});

it("未戌按库力定向，不按查表或传入顺序，年日同支分别保留", () => {
  const edges = (ps: PositionedPillar[]) => detectBranchRelations(ps)
    .filter(r => r.type === "punishment" && r.effective)
    .map(r => [r.from, r.to].join(">")).sort();
  const ps = natal("丙戌", "乙未", "戊戌", "壬子");
  expect(edges(ps)).toEqual(["month>day", "month>year"]);
  expect(edges([...ps].reverse())).toEqual(edges(ps));
  expect(edges(natal("乙未", "丙戌", "壬子", "辛酉"))).toEqual(["month>year"]);
  expect(edges([...ps, P("annual","丁未")])).toEqual(["annual>day","annual>year","month>day","month>year"]);
  expect(edges([...ps, P("annual","庚戌")])).toContain("month>annual");
});
