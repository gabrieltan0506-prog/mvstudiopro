/**
 * 墓库状态机测试。
 *
 * 期望值来源（诚实标注）：
 * [Z] 站长 2026-12-03 裁定：开库就是刑和冲；合基本上大多是闭库。
 * [V] 课程视频定论：四库所属五行；合不能解冲；原局隔两柱、斜向不作用。
 * [T] 外部通行做法（待视频确认）：引动、入墓白名单、多而墓之、丑未入辰、冲到库中之字（clashCandidate）。
 * 夹具为自编四柱。
 */
import { describe, expect, it } from "vitest";
import type { Branch, Stem } from "./constants";
import type { PositionedPillar } from "./relations";
import { detectTombStates, layerOfPosition, tombOpenRelation, tombStatesOf, type TombState } from "./tombState";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as Stem, branch: gz[1] as Branch });
const natal = (...gz: string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]));
const at = (ts: TombState[], pos: string) => ts.find((t) => t.position === pos)!;

describe("开闭 [Z][V]", () => {
  it("相邻 辰戌冲：两库皆 opened", () => {
    const ts = tombStatesOf(natal("甲辰", "甲戌", "丁卯", "丁卯"));
    expect(at(ts, "year").state).toBe("opened");
    expect(at(ts, "month").causes.find((c) => c.effective)!.relation).toBe("sixClash");
  });
  it("丑戌、未戌 刑开；丑未 冲开", () => {
    expect(at(tombStatesOf(natal("乙丑", "丙戌", "丁卯", "丁卯")), "year").causes[0].relation).toBe("punishment");
    expect(at(tombStatesOf(natal("乙丑", "丙戌", "丁卯", "丁卯")), "year").state).toBe("opened");
    expect(at(tombStatesOf(natal("乙未", "丙戌", "丁卯", "丁卯")), "month").state).toBe("opened");
    expect(at(tombStatesOf(natal("乙丑", "丁未", "丁卯", "丁卯")), "year").state).toBe("opened");
    expect(tombOpenRelation("辰", "丑")).toBeNull();
    expect(tombOpenRelation("辰", "戌")).toBe("sixClash");
  });
  it("隔两柱（年辰 时戌）原局不作用：idle，冲列出但 effective = false", () => {
    const t = at(tombStatesOf(natal("丙辰", "丁卯", "丁卯", "戊戌")), "year");
    expect(t.state).toBe("idle");
    expect(t.causes.map((c) => `${c.relation}:${c.distance}:${c.effective}`)).toEqual(["sixClash:gap2:false"]);
  });
  it("六合闭库：月酉 日辰 → closed；sixCombineNotClosing 例外位 → 只算引动", () => {
    const n = natal("丁卯", "辛酉", "壬辰", "丁卯");
    expect(at(tombStatesOf(n), "day").state).toBe("closed");
    expect(at(tombStatesOf(n, { sixCombineNotClosing: [["辰", "酉"]] }), "day").state).toBe("stirred");
  });
  it("合不能解冲：已被合闭的辰，流年戌来冲 → opened", () => {
    const layers = detectTombStates([...natal("丁卯", "辛酉", "壬辰", "丁卯"), P("annual", "甲戌")]);
    expect(layers.map((l) => `${l.layer}:${at(l.tombs, "day").state}`)).toEqual(["natal:closed", "annual:opened"]);
    const open = at(layers[1].tombs, "day").causes.find((c) => c.effect === "open")!;
    expect([open.layer, open.distance, open.by[0].position]).toEqual(["annual", "crossLayer", "annual"]);
  });
});

describe("引动与待定 [T]", () => {
  it("半合 子辰、拱 申辰：stirred", () => {
    expect(at(tombStatesOf(natal("丁卯", "丙子", "甲辰", "丁卯")), "day").state).toBe("stirred");
    expect(at(tombStatesOf(natal("丁卯", "庚申", "甲辰", "丁卯")), "day").causes.map((c) => c.relation)).toContain("archCombine");
  });
  it("三合全 申子辰：列 tripleCombine，仍是 stirred", () => {
    const t = at(tombStatesOf(natal("庚申", "丙子", "甲辰", "丁卯")), "day");
    expect(t.state).toBe("stirred");
    expect(t.causes.filter((c) => c.relation === "tripleCombine")).toHaveLength(1);
  });
  it("天干冲：库所在柱壬被丙冲 → stirred；stemClashOpens → opened", () => {
    const n = natal("丁卯", "丙寅", "壬辰", "丁卯");
    expect(at(tombStatesOf(n), "day").state).toBe("stirred");
    expect(at(tombStatesOf(n, { stemClashOpens: true }), "day").state).toBe("opened");
  });
  it("辰辰自刑：默认引动；selfPunishment = open 时开", () => {
    const n = natal("甲辰", "丙辰", "丁卯", "丁卯");
    expect(at(tombStatesOf(n), "year").state).toBe("stirred");
    expect(at(tombStatesOf(n, { selfPunishment: "open" }), "year").state).toBe("opened");
  });
  it("冲到库中所收之字：亥入辰，巳冲亥 → clashCandidate；entrantClash = false → idle", () => {
    const n = natal("丁巳", "乙亥", "甲辰", "丁卯");
    const t = at(tombStatesOf(n), "day");
    expect(t.state).toBe("clashCandidate");
    expect(t.causes.find((c) => c.relation === "entrantClash")!.by.map((m) => m.char)).toEqual(["亥", "巳"]);
    expect(at(tombStatesOf(n, { entrantClash: false }), "day").state).toBe("idle");
  });
  it("无事：idle", () => {
    expect(at(tombStatesOf(natal("丁卯", "丁卯", "甲辰", "丁卯")), "day").state).toBe("idle");
  });
});

describe("入墓 [T]", () => {
  const ent = (t: TombState) => t.entrants.map((e) => `${e.position}:${e.char}:${e.basis}:${e.effective}`);
  it("白名单：亥入辰；子不入；同柱壬入辰；年干壬（斜向）列出但不成立", () => {
    const t = at(tombStatesOf(natal("壬子", "乙亥", "壬辰", "丁卯")), "day");
    expect(ent(t)).toEqual(["year:壬:stem:false", "month:亥:whitelist:true", "day:壬:stem:true"]);
  });
  it("fiveElement：子、亥都入", () => {
    const t = at(tombStatesOf(natal("壬子", "乙亥", "壬辰", "丁卯"), { entryRule: "fiveElement" }), "day");
    expect(t.entrants.filter((e) => e.kind === "branch").map((e) => e.char)).toEqual(["子", "亥"]);
  });
  it("多而墓之：manyThreshold = 2，水字 ≥2 时子入辰", () => {
    const n = natal("丁子", "丁卯", "甲辰", "丁卯");
    expect(at(tombStatesOf(n), "day").entrants).toHaveLength(0);
    expect(at(tombStatesOf(n, { manyThreshold: 2 }), "day").entrants).toHaveLength(0); // 只有一个子
    const n2 = natal("壬子", "丁卯", "甲辰", "丁卯");
    expect(ent(at(tombStatesOf(n2, { manyThreshold: 2 }), "day"))).toEqual(["year:壬:stem:false", "year:子:many:true"]);
  });
  it("丑未入辰（选项）", () => {
    const n = natal("丁丑", "丁卯", "甲辰", "丁卯");
    expect(at(tombStatesOf(n), "day").entrants).toHaveLength(0);
    expect(ent(at(tombStatesOf(n, { chouWeiIntoChen: true }), "day"))).toEqual(["year:丑:chouWei:true"]);
  });
  it("大运壬干入原局辰：跨层成立", () => {
    const L = detectTombStates([...natal("丁卯", "丁卯", "甲辰", "丁卯"), P("luck", "壬申")]);
    const e = at(L[1].tombs, "day").entrants.find((x) => x.position === "luck" && x.kind === "stem")!;
    expect([e.effective, e.layer]).toEqual([true, "luck"]);
  });
});

describe("藏干十神、透出、分层", () => {
  it("辰藏 戊乙癸，日主甲：偏财 劫财 正印；乙透于年干", () => {
    const t = at(tombStatesOf(natal("乙卯", "丁卯", "甲辰", "丁卯")), "day");
    expect(t.hiddenStems.map((h) => `${h.stem}${h.role}${h.tenGod}`)).toEqual(["戊本气偏财", "乙中气劫财", "癸余气正印"]);
    expect(t.revealed).toEqual([{ stem: "乙", position: "year" }]);
    expect(t.tombOf).toEqual(["土", "水"]);
  });
  it("丑戌未三字俱全", () => {
    const ts = tombStatesOf(natal("乙丑", "丙戌", "丁未", "丁卯"));
    expect(ts.every((t) => t.triplePunishment)).toBe(true);
  });
  it("分层：无大运时跳过大运层；外来库也有状态；位置归层", () => {
    const L = detectTombStates([...natal("丁卯", "丁卯", "甲辰", "丁卯"), P("annual", "甲戌"), P("monthFlow", "丙子")]);
    expect(L.map((l) => l.layer)).toEqual(["natal", "annual", "monthFlow"]);
    expect(L[0].tombs).toHaveLength(1);
    expect(L[1].tombs.map((t) => `${t.position}${t.branch}:${t.state}:${t.layer}`)).toEqual(["day辰:opened:natal", "annual戌:opened:annual"]);
    expect(layerOfPosition("x")).toBe("natal");
  });
});
