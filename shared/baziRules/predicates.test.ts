/**
 * 谓词测试。夹具为自编四柱（虚构）：
 *
 * A（男）甲子 丙寅 戊午 癸亥，日主戊（阳土）。
 *   十神：甲七杀 丙偏印 癸正财；子本气正财、寅本气七杀（藏甲丙戊）、午本气正印（藏丁己）、亥本气偏财（藏壬甲）。
 *   关系：戊癸合；甲克戊；癸克丙；子午冲；寅亥合 / 寅亥破；寅午半合；子亥半会；午亥暗合。
 *   羊刃午在日支；禄巳不在原局；日柱戊午旬空子丑 → 年支子落空。
 * B（女）丙戌 辛丑 乙未 丙戌，日主乙（阴木）。
 *   丙伤官 辛七杀；戌本气正财、丑本气偏财、未本气偏财。丙辛合；乙辛冲；戌丑未三刑；丑未冲；戌未破；年时整柱伏吟。
 *   墓库：戌（火库）×2、丑（金库）、未（木库）；两丙入戌库。
 */
import { describe, expect, it } from "vitest";
import { BAZI_PREDICATES, BaziUndeterminedError } from "./predicates";
import { chartOf, yearOf } from "./testChart";
import type { BaziFactContext } from "./types";

const A = chartOf(["甲子", "丙寅", "戊午", "癸亥"], "male");
const B = chartOf(["丙戌", "辛丑", "乙未", "丙戌"], "female");
const ctxA: BaziFactContext = { chart: A };
const ctxB: BaziFactContext = { chart: B };
// A 的某一年：大运甲戌、流年丁巳
const yA = yearOf(A, 2037, "甲戌", "丁巳");
const ctxAY: BaziFactContext = { chart: A, year: yA };

function run(name: keyof typeof BAZI_PREDICATES, ctx: BaziFactContext, args: unknown) {
  const d = BAZI_PREDICATES[name] as { schema: { parse: (x: unknown) => unknown }; evaluate: (c: BaziFactContext, a: unknown) => { ok: boolean; evidenceZh: string[] } };
  return d.evaluate(ctx, d.schema.parse(args));
}
const ok = (name: keyof typeof BAZI_PREDICATES, ctx: BaziFactContext, args: unknown) => run(name, ctx, args).ok;

describe("gender / dayMaster", () => {
  it("性别", () => {
    expect(ok("gender", ctxA, { is: "male" })).toBe(true);
    expect(ok("gender", ctxB, { is: "male" })).toBe(false);
  });
  it("日主干、五行、阴阳", () => {
    expect(ok("dayMaster", ctxA, { stems: ["戊"] })).toBe(true);
    expect(ok("dayMaster", ctxA, { elements: ["土"], yinYang: "阳" })).toBe(true);
    expect(ok("dayMaster", ctxB, { yinYang: "阳" })).toBe(false);
    expect(() => BAZI_PREDICATES.dayMaster.schema.parse({})).toThrow();
  });
});

describe("pillar", () => {
  it("干支 / 位置", () => {
    expect(ok("pillar", ctxA, { positions: ["day"], ganzhi: ["戊午"] })).toBe(true);
    expect(ok("pillar", ctxA, { positions: ["year"], ganzhi: ["戊午"] })).toBe(false);
  });
  it("头戴：天干十神 + 地支本气十神", () => {
    // 年柱 甲子：干七杀、支正财 → 财带杀帽
    expect(ok("pillar", ctxA, { stemTenGods: ["官杀"], branchTenGods: ["财"] })).toBe(true);
    expect(ok("pillar", ctxA, { stemTenGods: ["印"], branchTenGods: ["财"] })).toBe(false);
  });
  it("藏干、羊刃、计数", () => {
    expect(ok("pillar", ctxA, { positions: ["month"], branchHiddenAll: ["官杀", "印", "比劫"] })).toBe(true);
    expect(ok("pillar", ctxA, { positions: ["day"], branchRole: "yangRen" })).toBe(true);
    expect(ok("pillar", ctxA, { branchTenGods: ["财"], min: 2 })).toBe(true); // 子、亥
    expect(ok("pillar", ctxA, { branchTenGods: ["财"], max: 0 })).toBe(false);
  });
  it("墓库归属：土之库按盘上 earthTomb（缺省辰，与引擎一致）", () => {
    expect(ok("pillar", ctxB, { branchTombOf: ["官杀"] })).toBe(true); // 丑金库，乙之官杀为金
    expect(ok("pillar", ctxB, { branchTombOf: ["财"] })).toBe(false); // 乙之财为土，土归辰，盘中无辰
    const bXu: BaziFactContext = { chart: { ...B, input: { ...B.input, earthTomb: "戌" } } };
    expect(ok("pillar", bXu, { branchTombOf: ["财"], min: 2 })).toBe(true); // 土归戌：年、时两戌
  });
});

describe("tenGod / char / element", () => {
  it("有 / 无 / 次数 / 层", () => {
    expect(ok("tenGod", ctxA, { tenGods: ["七杀"], positions: ["year"], layers: ["stem"] })).toBe(true);
    expect(ok("tenGod", ctxA, { tenGods: ["食伤"], max: 0 })).toBe(true);
    expect(ok("tenGod", ctxA, { tenGods: ["比劫"], max: 0 })).toBe(true); // 天干与本气
    expect(ok("tenGod", ctxA, { tenGods: ["比劫"], layers: ["stem", "hidden"], max: 0 })).toBe(false); // 寅藏戊、午藏己
    expect(ok("tenGod", ctxA, { tenGods: ["财"], min: 3 })).toBe(true); // 癸干、子、亥
    expect(ok("tenGod", ctxA, { tenGods: ["日主"], positions: ["day"] })).toBe(true);
    expect(ok("tenGod", ctxA, { tenGods: ["比肩"], positions: ["day"], layers: ["stem"] })).toBe(false); // 日干不是比肩
  });
  it("字", () => {
    expect(ok("char", ctxA, { chars: ["午"] })).toBe(true);
    expect(ok("char", ctxA, { chars: ["丁"] })).toBe(false);
    expect(ok("char", ctxA, { chars: ["丁"], layers: ["hidden"] })).toBe(true);
  });
  it("五行", () => {
    expect(ok("element", ctxA, { elements: ["金"], max: 0 })).toBe(true);
    expect(ok("element", ctxA, { elements: ["水"], min: 3 })).toBe(true);
  });
  it("大运 / 流年位置只在逐年上下文中有", () => {
    expect(ok("tenGod", ctxA, { tenGods: ["正印"], positions: ["annual"], layers: ["stem"] })).toBe(false);
    expect(ok("tenGod", ctxAY, { tenGods: ["正印"], positions: ["annual"], layers: ["stem"] })).toBe(true);
    expect(ok("tenGod", ctxAY, { tenGods: ["比肩"], positions: ["luck"], layers: ["branch"] })).toBe(true); // 戌本气戊
  });
});

describe("relation", () => {
  it("天干五合 + 十神", () => {
    const r = run("relation", ctxA, { types: ["stemCombine"], a: { tenGods: ["日主"] }, b: { tenGods: ["财"] } });
    expect(r.ok).toBe(true);
    expect(r.evidenceZh[0]).toContain("天干五合");
  });
  it("有向：天干相克", () => {
    // 日干戊克时干癸：相连，算做功
    expect(ok("relation", ctxA, { types: ["stemControl"], directed: true, a: { tenGods: ["日主"] }, b: { tenGods: ["财"] } })).toBe(true);
    expect(ok("relation", ctxA, { types: ["stemControl"], directed: true, a: { tenGods: ["财"] }, b: { tenGods: ["日主"] } })).toBe(false);
    // 年干甲克日干戊：隔着月柱，只论象、不算做功（站长 2026-12-05）；includeIneffective 也不认
    expect(ok("relation", ctxA, { types: ["stemControl"], directed: true, a: { tenGods: ["七杀"] }, b: { tenGods: ["日主"] } })).toBe(false);
    expect(ok("relation", ctxA, { types: ["stemControl"], directed: true, includeIneffective: true, a: { tenGods: ["七杀"] }, b: { tenGods: ["日主"] } })).toBe(false);
    expect(ok("relation", ctxA, { types: ["stemControl"], directed: true, includeIneffective: true, a: { tenGods: ["日主"] }, b: { tenGods: ["七杀"] } })).toBe(false);
  });
  it("六冲、字对、宫位", () => {
    expect(ok("relation", ctxA, { types: ["sixClash"], a: { positions: ["day"] }, b: { tenGods: ["财"] } })).toBe(true);
    expect(ok("relation", ctxA, { types: ["sixClash"], pairs: [["卯", "酉"]] })).toBe(false);
    expect(ok("relation", ctxA, { types: ["destruction", "punishment"], pairs: [["卯", "午"], ["子", "卯"]] })).toBe(false);
    // 默认 mangpai 口径：相破只有卯午（主体系），寅亥不论破
    expect(ok("relation", ctxA, { types: ["destruction"], pairs: [["寅", "亥"]] })).toBe(false);
  });
  it("有条件关系：卯午相见即破（站长 2026-12-04 定案）、轻重可筛；子卯论穿，卯月也不论破；子未见面就穿", () => {
    const pend = { chart: chartOf(["甲子", "丙寅", "丁卯", "丙午"], "male") };
    expect(ok("relation", pend, { types: ["destruction"], pairs: [["卯", "午"]] })).toBe(true);
    expect(ok("relation", pend, { types: ["destruction"], pairs: [["卯", "午"]], severities: ["normal"] })).toBe(true);
    expect(ok("relation", pend, { types: ["destruction"], pairs: [["卯", "午"]], severities: ["heavy"] })).toBe(false);
    const many = { chart: chartOf(["甲午", "丙午", "丁卯", "庚子"], "male") };
    const rh = run("relation", many, { types: ["destruction"], pairs: [["卯", "午"]], severities: ["heavy"] });
    expect(rh.ok).toBe(true);
    expect(rh.evidenceZh.join("|")).toContain("破得重");
    const ziMao = { chart: chartOf(["甲子", "丙寅", "丁卯", "丙午"], "male") };
    expect(ok("relation", ziMao, { types: ["destruction"], pairs: [["子", "卯"]], includeIneffective: true })).toBe(false);
    expect(ok("relation", ziMao, { types: ["harm"], pairs: [["子", "卯"]] })).toBe(true);
    const maoMonth = { chart: chartOf(["甲子", "丁卯", "庚子", "丙子"], "male") };
    expect(ok("relation", maoMonth, { types: ["destruction"] })).toBe(false);
    const ziWei = { chart: chartOf(["甲子", "辛未", "庚子", "丙子"], "male") };
    expect(ok("relation", ziWei, { types: ["harm"], pairs: [["子", "未"]] })).toBe(true);
  });
  it("羊刃 / 禄 角色", () => {
    expect(ok("relation", ctxA, { types: ["sixClash"], a: { role: "yangRen" } })).toBe(true); // 午被子冲
    // 1.7.0 起禄 = 同五行地支（站长 2026-12-04 定案）：戊见午即禄，午被子冲算日禄被冲，不标半禄
    const r = run("relation", ctxA, { types: ["sixClash"], a: { role: "dayLu" } });
    expect(r.ok).toBe(true);
    expect(r.evidenceZh.join("|")).not.toContain("半禄");
    // course 档（可选）：戊禄巳不在原局 → 刃午作半个禄（软命中，证据标半禄）
    const rc = run("relation", { ...ctxA, timing: { luMode: "course" } }, { types: ["sixClash"], a: { role: "dayLu" } });
    expect(rc.ok).toBe(true);
    expect(rc.evidenceZh.join("|")).toContain("半禄");
    expect(ok("relation", ctxB, { types: ["sixClash"], a: { role: "yangRen" } })).toBe(false); // 乙刃寅（backward），原局无寅
  });
  it("三合 / 三刑 / 半合 / 元素", () => {
    expect(ok("relation", ctxA, { types: ["halfCombine"], elements: ["火"] })).toBe(true);
    expect(ok("relation", ctxB, { types: ["triplePunishment"], subtypes: ["恃势之刑"], min: 2 })).toBe(true);
    expect(ok("relation", ctxB, { types: ["triplePunishment"], a: { positions: ["hour"] } })).toBe(true);
  });
  it("墓库成员：官杀库被冲", () => {
    expect(ok("relation", ctxB, { types: ["sixClash"], a: { tombOf: ["官杀"] } })).toBe(true); // 丑未冲
  });
  it("同柱约束", () => {
    // 寅亥合隔一柱、寅与相邻的午另有半合 → 力弱（站长 2026-12-04：相邻优先），缺省不认，includeIneffective 也不认
    expect(ok("relation", ctxA, { types: ["sixCombine"], a: { chars: ["寅"], pillar: { stems: ["丙"] } }, b: { chars: ["亥"] } })).toBe(false);
    expect(ok("relation", ctxA, { types: ["sixCombine"], a: { chars: ["寅"], pillar: { stems: ["丙"] } }, b: { chars: ["亥"] }, includeIneffective: true })).toBe(true);
    expect(ok("relation", ctxA, { types: ["sixCombine"], a: { chars: ["寅"], pillar: { stems: ["甲"] } } })).toBe(false);
  });
  it("伏吟 / 反吟", () => {
    expect(ok("relation", ctxB, { types: ["fuyin"], echoScopes: ["pillar"], a: { positions: ["year"] }, b: { positions: ["hour"] } })).toBe(true);
    expect(ok("relation", ctxB, { types: ["fuyin"], a: { tenGods: ["伤官"] } })).toBe(true);
    expect(ok("relation", ctxA, { types: ["fuyin"] })).toBe(false);
    expect(ok("relation", ctxAY, { types: ["fuyin"], echoScopes: ["stem"], a: { positions: ["luck"] }, b: { positions: ["year"] } })).toBe(true); // 甲甲
    expect(ok("relation", ctxA, { types: ["fanyin"], a: { positions: ["year"] }, b: { positions: ["day"] } })).toBe(true); // 甲子 戊午 天克地冲
  });
  it("外来：只看涉及大运 / 流年的关系", () => {
    expect(ok("relation", ctxAY, { types: ["sixClash"], external: "annual", pairs: [["巳", "亥"]] })).toBe(true);
    expect(ok("relation", ctxAY, { types: ["sixClash"], external: "luck" })).toBe(false);
    expect(ok("relation", ctxAY, { types: ["sixClash"], external: "none", pairs: [["子", "午"]] })).toBe(true);
    expect(ok("relation", ctxAY, { types: ["sixClash"], external: "any", pairs: [["子", "午"]] })).toBe(false);
    expect(ok("relation", ctxAY, { types: ["tripleCombine"], external: "any", elements: ["火"] })).toBe(true); // 寅午 + 大运戌
  });
  it("directed 只用于克 / 刑", () => {
    expect(() => BAZI_PREDICATES.relation.schema.parse({ types: ["sixClash"], directed: true })).toThrow();
  });
});

describe("暗合 / 自合 / 两柱关系", () => {
  it("暗合：午亥（丁壬），相合藏干十神", () => {
    expect(ok("hiddenCombine", ctxA, { a: { positions: ["day"] }, b: { positions: ["hour"] } })).toBe(true);
    expect(ok("hiddenCombine", ctxA, { a: { tenGods: ["正印"] }, b: { tenGods: ["偏财"] } })).toBe(true);
    expect(ok("hiddenCombine", ctxA, { a: { tenGods: ["正官"] } })).toBe(false);
    expect(ok("hiddenCombine", ctxAY, { external: "annual", a: { chars: ["巳"] }, b: { chars: ["子"] } })).toBe(true);
  });
  it("自合", () => {
    const C = chartOf(["壬午", "丁未", "戊子", "甲寅"], "male");
    expect(ok("selfCombine", { chart: C }, { positions: ["day"], ganzhi: ["戊子"] })).toBe(true);
    expect(ok("selfCombine", { chart: C }, { stemTenGods: ["偏财"], hiddenTenGods: ["正印"] })).toBe(true); // 壬午：壬合丁
    expect(ok("selfCombine", ctxA, {})).toBe(false);
  });
  it("两柱天地关系：天克地冲", () => {
    // 年柱甲子与日柱戊午天克地冲，但隔着月柱：天干相克只论象（站长 2026-12-05），缺省不认，includeIneffective 也不认
    expect(ok("pillarPair", ctxA, { stemTypes: ["stemControl"], branchTypes: ["sixClash"], a: { positions: ["year"] } })).toBe(false);
    expect(ok("pillarPair", ctxA, { stemTypes: ["stemControl"], branchTypes: ["sixClash"], includeIneffective: true, a: { positions: ["year"] } })).toBe(false);
    expect(ok("pillarPair", ctxA, { stemTypes: ["stemCombine"], branchTypes: ["harm"] })).toBe(false);
    expect(ok("pillarPair", ctxAY, { stemTypes: ["stemClash"], branchTypes: ["sixClash"], a: { positions: ["annual"] }, b: { positions: ["hour"] } })).toBe(true); // 丁巳 癸亥
  });
});

describe("tenGodActs", () => {
  it("天干之间 / 同柱 / 相邻", () => {
    expect(ok("tenGodActs", ctxA, { from: ["财"], to: ["印"], act: "克", via: ["stems"] })).toBe(true); // 癸克丙
    expect(ok("tenGodActs", ctxA, { from: ["七杀"], to: ["印"], act: "生", via: ["pillar"] })).toBe(true); // 寅生丙（同柱）
    expect(ok("tenGodActs", ctxA, { from: ["财"], to: ["印"], act: "克", via: ["pillar"] })).toBe(false);
    expect(ok("tenGodActs", ctxA, { from: ["财"], to: ["印"], act: "克", via: ["adjacent"] })).toBe(true); // 亥（时支）克午（日支）
  });
});

describe("墓库", () => {
  it("墓库位置与归属", () => {
    expect(ok("tomb", ctxB, { positions: ["day"], ofTenGods: ["比劫"] })).toBe(true); // 未木库
    expect(ok("tomb", ctxB, { ofTenGods: ["食伤"], stemTenGods: ["伤官"], min: 2 })).toBe(true); // 丙戌 ×2，火库
    expect(ok("tomb", ctxA, { ofElements: ["水"] })).toBe(false);
    expect(ok("tomb", ctxB, { ofTenGods: ["财"] })).toBe(false); // 土归辰（引擎缺省），盘中无辰
    expect(ok("tomb", { chart: { ...B, input: { ...B.input, earthTomb: "戌" } } }, { ofElements: ["土"], min: 2 })).toBe(true);
  });
  it("天干入墓", () => {
    expect(ok("tombEntrant", ctxB, { tomb: { branches: ["戌"] }, entrant: { tenGods: ["伤官"] }, min: 2 })).toBe(true);
    expect(ok("tombEntrant", ctxB, { tomb: { positions: ["day"] }, entrant: { tenGods: ["日主"] } })).toBe(true); // 乙入未
    expect(ok("tombEntrant", ctxB, { tomb: { positions: ["month"] }, entrant: { tenGods: ["七杀"] } })).toBe(true); // 辛入丑
    expect(ok("tombEntrant", ctxB, { tomb: { positions: ["month"] }, entrant: { tenGods: ["伤官"] } })).toBe(false);
  });
});

describe("禄 / 羊刃 / 空亡", () => {
  it("禄：与日主同五行的地支都是禄，羊刃在内、火土同宫（默认，站长 2026-12-04 定案）", () => {
    const r = run("lu", ctxA, {}); // 戊见午即禄
    expect(r.ok).toBe(true);
    expect(r.evidenceZh.join("|")).not.toContain("半禄");
    expect(ok("lu", ctxAY, { positions: ["annual"] })).toBe(true); // 戊见巳
    // 丁日：原局有午，流年巳也是禄
    const D = chartOf(["甲午", "丙寅", "丁卯", "庚子"], "male");
    expect(ok("lu", { chart: D }, { positions: ["day", "hour"] })).toBe(false);
    expect(ok("lu", { chart: D, year: yearOf(D, 2037, null, "丁巳") }, { positions: ["annual"] })).toBe(true);
    // 乙日：寅卯都是禄，原局有没有卯都一样
    const F = chartOf(["甲子", "丙寅", "乙亥", "丙子"], "female");
    expect(ok("lu", { chart: F }, { positions: ["month"] })).toBe(true);
    const G = chartOf(["己卯", "丙寅", "乙亥", "丙子"], "female");
    expect(ok("lu", { chart: G }, { positions: ["month"] })).toBe(true);
    expect(ok("lu", { chart: G }, { positions: ["year"] })).toBe(true);
    // 乙见亥不称禄
    expect(ok("lu", { chart: F }, { positions: ["day"] })).toBe(false);
    // 癸见亥为禄
    const K = chartOf(["甲子", "丙寅", "癸亥", "丙辰"], "male");
    expect(ok("lu", { chart: K }, { positions: ["day"] })).toBe(true);
  });
  it("禄（course 档，可选）：通行十干禄；原局无禄时刃作半个禄（软命中）", () => {
    const course = { luMode: "course" as const };
    const r = run("lu", { ...ctxA, timing: course }, {}); // 戊禄巳不在原局，日支午为刃 → 半禄
    expect(r.ok).toBe(true);
    expect(r.evidenceZh.join("|")).toContain("半禄");
    expect(ok("lu", { ...ctxAY, timing: course }, { positions: ["annual"] })).toBe(true); // 戊禄巳
    expect(run("lu", { ...ctxAY, timing: course }, { positions: ["annual"] }).evidenceZh.join("|")).not.toContain("半禄");
    // 丁日：原局有午（禄）→ 巳（刃）不算禄
    const D = chartOf(["甲午", "丙寅", "丁卯", "庚子"], "male");
    expect(ok("lu", { chart: D, timing: course }, { positions: ["day", "hour"] })).toBe(false);
    expect(ok("lu", { chart: D, timing: course, year: yearOf(D, 2037, null, "丁巳") }, { positions: ["annual"] })).toBe(false);
    // 丁日：原局无午 → 巳（刃，backward）作半禄
    const E = chartOf(["甲子", "丙寅", "丁卯", "庚子"], "male");
    expect(ok("lu", { chart: E, timing: course, year: yearOf(E, 2037, null, "丁巳") }, { positions: ["annual"] })).toBe(true);
    // 乙日：禄卯；原局无卯 → 寅作半禄；原局有卯则寅不算
    const F = chartOf(["甲子", "丙寅", "乙亥", "丙子"], "female");
    expect(ok("lu", { chart: F, timing: course }, { positions: ["month"] })).toBe(true);
    const G = chartOf(["己卯", "丙寅", "乙亥", "丙子"], "female");
    expect(ok("lu", { chart: G, timing: course }, { positions: ["month"] })).toBe(false);
    expect(ok("lu", { chart: G, timing: course }, { positions: ["year"] })).toBe(true);
  });
  it("羊刃：按盘上 yinRenMode", () => {
    expect(ok("yangRen", ctxA, { positions: ["day"] })).toBe(true);
    expect(ok("yangRen", ctxB, {})).toBe(false); // 乙刃寅（backward）
    expect(ok("yangRen", { chart: chartOf(["丙戌", "辛丑", "乙未", "丙戌"], "female", { yinRenMode: "forward" }) }, {})).toBe(false); // forward 乙刃辰，原局无辰
    expect(ok("yangRen", { chart: chartOf(["丙戌", "辛丑", "乙未", "丙辰"], "female", { yinRenMode: "forward" }) }, {})).toBe(true);
    expect(ok("yangRen", { chart: chartOf(["丙戌", "辛丑", "乙未", "丙寅"], "female", { yinRenMode: "none" }) }, {})).toBe(false);
  });
  it("空亡不作规则依据（1.11.0 起）：引擎照算，谓词一律不认，证据里不出现落空的字", () => {
    // 年支确实落在日柱的旬空里（内部字段照旧）
    expect(ctxA.chart.natal.void.find((v) => v.basis === "day")!.hits.some((h) => h.position === "year")).toBe(true);
    const r = run("void", ctxA, { basis: "day", positions: ["year"], tenGods: ["正财"] });
    expect(r.ok).toBe(false);
    expect(r.evidenceZh.join("|")).not.toMatch(/空亡|落空|旬空/);
    expect(ok("void", ctxA, { basis: "day", positions: ["hour"] })).toBe(false);
  });
});

describe("根基 / 透干 / 大运阶段", () => {
  it("天干根基", () => {
    expect(ok("root", ctxA, { stem: { chars: ["癸"] }, branchPositions: ["year"] })).toBe(true);
    expect(ok("root", ctxA, { stem: { tenGods: ["七杀"] }, samePillar: true })).toBe(false); // 甲坐子无根
    expect(ok("root", ctxA, { stem: { tenGods: ["七杀"] }, mode: "rootless", samePillar: true })).toBe(true);
    expect(ok("root", ctxA, { stem: { tenGods: ["七杀"] }, mode: "rootless" })).toBe(false); // 根在寅
  });
  it("透干", () => {
    expect(ok("revealed", ctxA, { branchPositions: ["month"], tenGods: ["七杀"] })).toBe(true); // 寅藏甲透年干
    expect(ok("revealed", ctxA, { branchChars: ["午"], max: 0 })).toBe(true);
    expect(ok("revealed", ctxA, { samePillar: true, tenGods: ["偏印"] })).toBe(true); // 丙寅
  });
  it("交运年 / 起运", () => {
    expect(ok("luckPhase", { chart: A, year: yearOf(A, 2030, "乙丑", "庚戌", { transition: true }) }, { transitionYear: true })).toBe(true);
    expect(ok("luckPhase", ctxAY, { transitionYear: true })).toBe(false);
    expect(ok("luckPhase", { chart: A, year: yearOf(A, 2001, null, "辛巳") }, { started: false })).toBe(true);
    expect(() => run("luckPhase", ctxA, { started: true })).toThrow(BaziUndeterminedError);
    const gap = { ...yearOf(A, 2001, null, "辛巳"), beforeFirstLuck: false };
    for (const started of [true, false])
      expect(() => run("luckPhase", { chart: A, year: gap }, { started })).toThrow(BaziUndeterminedError);
  });
});

describe("1.7.0 站长 2026-12-04 定案：合化按化出的五行看 / 从库中出", () => {
  it("relation.actsAsElements：只认合化后按该五行看的合；卯戌合卯旺不算", () => {
    const weak = { chart: chartOf(["乙卯", "丙戌", "庚子", "丙子"], "male") };
    expect(ok("relation", weak, { types: ["sixCombine"], actsAsElements: ["火"] })).toBe(true);
    const rr = run("relation", weak, { types: ["sixCombine"], actsAsElements: ["火"] });
    expect(rr.evidenceZh.join("|")).toContain("合化按火看");
    expect(ok("relation", weak, { types: ["sixCombine"], actsAsElements: ["土"] })).toBe(false);
    const strong = { chart: chartOf(["乙亥", "丁卯", "庚戌", "丙子"], "male") };
    expect(ok("relation", strong, { types: ["sixCombine"], pairs: [["卯", "戌"]] })).toBe(true);
    expect(ok("relation", strong, { types: ["sixCombine"], pairs: [["卯", "戌"]], actsAsElements: ["火"] })).toBe(false);
    // 1.11.0 起六合一般合而不化（按主体系取法）：子丑合不标化土
    const ziChou = { chart: chartOf(["甲子", "乙丑", "丙寅", "丁卯"], "male") };
    expect(ok("relation", ziChou, { types: ["sixCombine"], actsAsElements: ["土"] })).toBe(false);
    expect(ok("relation", ziChou, { types: ["sixCombine"] })).toBe(true);
  });

  it("fromTomb：未藏乙 —— 流年乙卯必出、甲寅有关系；原局有甲时甲寅按必出；未给 levels 两档都认", () => {
    const N = chartOf(["庚子", "戊子", "己未", "壬申"], "male");
    const yi = { chart: N, year: yearOf(N, 2035, null, "乙卯") };
    expect(ok("fromTomb", yi, { by: ["annual"], levels: ["certain"], min: 2 })).toBe(true);
    const jia = { chart: N, year: yearOf(N, 2034, null, "甲寅") };
    expect(ok("fromTomb", jia, { by: ["annual"], levels: ["certain"] })).toBe(false);
    expect(ok("fromTomb", jia, { by: ["annual"], levels: ["related"], min: 2 })).toBe(true);
    expect(ok("fromTomb", jia, { by: ["annual"] })).toBe(true);
    expect(ok("fromTomb", jia, { by: ["annual"], tomb: { branches: ["辰"] } })).toBe(false);
    expect(ok("fromTomb", jia, { by: ["annual"], kinds: ["stem"], tomb: { positions: ["day"] } })).toBe(true);
    expect(ok("fromTomb", jia, { by: ["luck"] })).toBe(false);
    const M = chartOf(["甲子", "戊子", "己未", "壬申"], "male");
    expect(ok("fromTomb", { chart: M, year: yearOf(M, 2034, null, "甲寅") }, { by: ["annual"], levels: ["certain"], min: 2 })).toBe(true);
    // 旧上下文没有 fromTomb 字段时现算，结果相同
    const y = yearOf(N, 2034, null, "甲寅") as unknown as Record<string, unknown>;
    delete y.fromTomb;
    expect(ok("fromTomb", { chart: N, year: y as never }, { by: ["annual"], levels: ["related"], min: 2 })).toBe(true);
    expect(() => BAZI_PREDICATES.fromTomb.schema.parse({ levels: ["certain"] })).toThrow();
  });
});
