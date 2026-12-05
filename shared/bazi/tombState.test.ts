/**
 * 墓库状态机测试。
 *
 * 期望值来源（诚实标注）：
 * [Z] 负责人确认：开库即刑冲；六合一般作闭库（冲即开库，不再有「冲墓待定」）。
 * [V] 主体系定论：四库所属五行；合不能解冲；原局隔两柱、斜向不作用。
 * [V5] 主体系：墓 / 库之分、字出来即开库、六合只闭墓及轻重、刑冲对照表、没有自刑。
 * [T] 外部通行做法（待确认）：引动、入墓白名单、多而墓之、丑未入辰。
 * 夹具为自编四柱。
 */
import { describe, expect, it } from "vitest";
import type { Branch, Stem } from "./constants";
import type { PositionedPillar } from "./relations";
import { detectTombStates, layerOfPosition, tombOpenRelation, tombStatesOf, type TombState } from "./tombState";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as Stem, branch: gz[1] as Branch });
const natal = (...gz: string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]));
const at = (ts: TombState[], pos: string) => ts.find((t) => t.position === pos)!;

describe("开闭 [Z][V][V5]", () => {
  it("相邻 辰戌冲：两库皆 opened；刑冲开库标力量待判", () => {
    const ts = tombStatesOf(natal("甲辰", "甲戌", "庚申", "庚申"));
    expect(at(ts, "year").state).toBe("opened");
    const c = at(ts, "month").causes.find((x) => x.relation === "sixClash")!;
    expect([c.effective, c.strengthPending]).toEqual([true, true]);
  });
  it("丑戌、未戌 刑开；丑未 冲开；对照表外（辰丑）不开", () => {
    expect(at(tombStatesOf(natal("乙丑", "甲戌", "己巳", "己巳")), "year").causes.filter((c) => c.effect === "open").map((c) => c.relation)).toEqual(["punishment"]);
    // 合不解刑（站长 2026-12-05，按课程）：戌在壬戌自合里，丑戌刑照样刑开
    expect(at(tombStatesOf(natal("乙丑", "壬戌", "己卯", "己卯")), "year").causes.filter((c) => c.effect === "open").map((c) => c.relation)).toEqual(["punishment"]);
    expect(at(tombStatesOf(natal("己丑", "戊戌", "己巳", "己巳")), "year").state).toBe("opened");
    expect(at(tombStatesOf(natal("己未", "戊戌", "己巳", "己巳")), "month").state).toBe("opened");
    expect(at(tombStatesOf(natal("己丑", "丁未", "己巳", "己巳")), "year").state).toBe("opened");
    expect(tombOpenRelation("辰", "丑")).toBeNull();
    expect(tombOpenRelation("辰", "戌")).toBe("sixClash");
    expect(tombOpenRelation("辰", "辰", { selfPunishment: "open" })).toBeNull();
  });
  it("隔两柱（年辰 时戌）原局不作用：仍是墓、idle，冲列出但 effective = false", () => {
    const t = at(tombStatesOf(natal("丙辰", "丁卯", "丁卯", "戊戌")), "year");
    expect([t.kind, t.state]).toEqual(["mu", "idle"]);
    expect(t.causes.map((c) => `${c.relation}:${c.distance}:${c.effective}`)).toEqual(["sixClash:gap2:false"]);
  });
  it("六合只闭墓：月酉 日辰（无水）→ closed（辰酉轻）；sixCombineNotClosing 例外位 → 只算引动", () => {
    const n = natal("丁卯", "辛酉", "戊辰", "丁卯");
    const t = at(tombStatesOf(n), "day");
    expect([t.kind, t.state]).toEqual(["mu", "closed"]);
    expect(t.causes.find((c) => c.relation === "sixCombine")!.closeWeight).toBe("light");
    expect(at(tombStatesOf(n, { sixCombineNotClosing: [["辰", "酉"]] }), "day").state).toBe("stirred");
  });
  it("闭的轻重：午未、子丑 heavy；卯戌基本不论（不闭）", () => {
    const wu = at(tombStatesOf(natal("戊午", "己未", "戊辰", "己巳")), "month");
    expect([wu.state, wu.causes.find((c) => c.relation === "sixCombine")!.closeWeight]).toEqual(["closed", "heavy"]);
    const zi = at(tombStatesOf(natal("戊子", "己丑", "戊辰", "己卯")), "month");
    expect([zi.state, zi.causes.find((c) => c.relation === "sixCombine")!.closeWeight]).toEqual(["closed", "heavy"]);
    const mao = at(tombStatesOf(natal("辛卯", "庚戌", "庚申", "辛酉")), "month");
    expect([mao.kind, mao.state]).toEqual(["mu", "idle"]);
    expect(mao.causes.find((c) => c.relation === "sixCombine")!).toMatchObject({ effect: "none", closeWeight: "negligible" });
    // 1.6.0：卯弱（添火）、卯旺（木克土）两种情形都不论闭库
    const weak = at(tombStatesOf(natal("癸卯", "壬戌", "丙辰", "甲午")), "month");
    expect(weak.state).not.toBe("closed");
    expect(weak.causes.find((c) => c.relation === "sixCombine")!).toMatchObject({ effect: "none", closeWeight: "negligible" });
    const strong = at(tombStatesOf(natal("甲子", "丁卯", "丙戌", "庚寅")), "day");
    expect(strong.state).not.toBe("closed");
    expect(strong.causes.find((c) => c.relation === "sixCombine")!).toMatchObject({ effect: "none", closeWeight: "negligible" });
  });
  it("已是库（有字出来）闭不了：月酉 日辰 年壬 → opened，六合记 none", () => {
    const t = at(tombStatesOf(natal("壬寅", "辛酉", "戊辰", "丁卯")), "day");
    expect([t.kind, t.state]).toEqual(["ku", "opened"]);
    expect(t.causes.find((c) => c.relation === "sixCombine")!.effect).toBe("none");
  });
  it("合不能解冲：已被合闭的辰，流年戌来冲 → opened", () => {
    const layers = detectTombStates([...natal("丁卯", "辛酉", "戊辰", "丁卯"), P("annual", "甲戌")]);
    expect(layers.map((l) => `${l.layer}:${at(l.tombs, "day").state}`)).toEqual(["natal:closed", "annual:opened"]);
    const open = at(layers[1].tombs, "day").causes.find((c) => c.effect === "open")!;
    expect([open.relation, open.layer, open.distance, open.by[0].position]).toEqual(["sixClash", "annual", "crossLayer", "annual"]);
  });
});

describe("墓与库、出来的字 [V5]", () => {
  const em = (t: TombState) => t.emerged.map((e) => `${e.position}:${e.kind}:${e.char}${e.conditional ? "?" : ""}`);
  it("原局无该五行之字、无刑冲 → 墓；天干透出、地支见同五行（不论距离）→ 库且开", () => {
    expect(at(tombStatesOf(natal("丁卯", "丁卯", "甲辰", "丁卯")), "day").kind).toBe("mu");
    const t = at(tombStatesOf(natal("癸卯", "丁卯", "甲辰", "丁亥")), "day");
    expect([t.kind, t.state]).toEqual(["ku", "opened"]);
    expect(em(t)).toEqual(["year:stem:癸", "hour:branch:亥"]);
  });
  it("拱出的字也算出来：月申 日辰 相邻拱子 → 辰为库", () => {
    const t = at(tombStatesOf(natal("丁卯", "戊申", "甲辰", "丁卯")), "day");
    expect(em(t)).toEqual(["month:arch:子"]);
    expect([t.kind, t.state]).toEqual(["ku", "opened"]);
  });
  it("年申 日辰：缺省 anyTwo（三合任意两字即成拱，站长 2026-12-04 定案）拱出子 → 为库；adjacentOrWang 档不拱 → 仍是墓", () => {
    const n = natal("戊申", "丁卯", "甲辰", "丁卯");
    expect(at(tombStatesOf(n), "day").kind).toBe("ku");
    expect(at(tombStatesOf(n, { archMode: "anyPosition" }), "day").kind).toBe("ku");
    expect(at(tombStatesOf(n, { archMode: "adjacentOrWang" }), "day").kind).toBe("mu");
  });
  it("条件待判的拱（寅戌拱午）不计入墓库之分，给 kindNote", () => {
    const t = at(tombStatesOf(natal("戊寅", "甲戌", "庚申", "庚申")), "month");
    expect(em(t)).toEqual(["year:arch:午?"]);
    expect(t.kind).toBe("mu");
    expect(t.kindNote).toContain("待判");
  });
  it("被刑冲也是库（金库丑被未冲）", () => {
    const t = at(tombStatesOf(natal("己丑", "己未", "丙午", "丁巳")), "year");
    expect([t.kind, t.state]).toEqual(["ku", "opened"]);
  });
});

describe("引动 [T]、取消的旧状态 [Z][V5]", () => {
  it("半合 子辰：子是出来的字 → opened（同时列半合引动）", () => {
    const t = at(tombStatesOf(natal("丁卯", "丙子", "甲辰", "丁卯")), "day");
    expect(t.state).toBe("opened");
    expect(t.causes.map((c) => c.relation)).toContain("halfCombine");
  });
  it("天干冲：墓所在柱之干被冲 → stirred；stemClashOpens → opened", () => {
    const n = natal("辛酉", "庚申", "甲戌", "癸酉");
    expect(at(tombStatesOf(n), "day").state).toBe("stirred");
    expect(at(tombStatesOf(n, { stemClashOpens: true }), "day").state).toBe("opened");
  });
  it("没有自刑：辰辰不再引动（selfPunishment 选项不再生效）", () => {
    const n = natal("甲辰", "丙辰", "丁卯", "丁卯");
    expect(at(tombStatesOf(n), "year").state).toBe("idle");
    expect(at(tombStatesOf(n, { selfPunishment: "open" }), "year").state).toBe("idle");
  });
  it("不再有「冲墓待定」：亥入辰、巳冲亥 → 亥已出来，opened，无 entrantClash", () => {
    const n = natal("丁巳", "乙亥", "甲辰", "丁卯");
    const t = at(tombStatesOf(n), "day");
    expect(t.state).toBe("opened");
    expect(t.causes.some((c) => c.relation === "entrantClash")).toBe(false);
    expect(at(tombStatesOf(n, { entrantClash: false }), "day").state).toBe("opened");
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
