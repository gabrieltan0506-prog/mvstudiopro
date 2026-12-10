/**
 * 引擎 1.11.0 的取法：三会半会没有力量、岁运食伤生财的判定、岁运天干相合按十神出读法、合不论化的情意描述。
 * 夹具全部为自编四柱（虚构）：
 * A（男）乙丑 丙戌 戊午 壬子，日主戊：年干乙正官、月干丙偏印、时柱壬子为财；原局天干与地支本气没有金；月柱丙戌自合。
 * B（男）甲子 丁卯 丙辰 戊戌：卯戌隔一柱相合，卯与相邻的辰同方相连。
 */
import { describe, expect, it } from "vitest";
import { BAZI_PREDICATES } from "../baziRules/predicates";
import { chartOf, yearOf } from "../baziRules/testChart";
import type { BaziFactContext } from "../baziRules/types";
import { natalCombineAffections, selfCombineAffection, stemCombineReading, yearStemClashReadings, yearStemCombineReadings } from "./combineReading";
import { foodWealthArrivals, foodWealthLinesZh, natalHasWealth } from "./foodWealth";
import { detectBranchRelations, type PositionedPillar } from "./relations";

const A = chartOf(["乙丑", "丙戌", "戊午", "壬子"], "male");
const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as never, branch: gz[1] as never });
const natal = (...gz: string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]!));

function run(name: keyof typeof BAZI_PREDICATES, ctx: BaziFactContext, args: unknown) {
  const d = BAZI_PREDICATES[name] as { schema: { parse: (x: unknown) => unknown }; evaluate: (c: BaziFactContext, a: unknown) => { ok: boolean; evidenceZh: string[] } };
  return d.evaluate(ctx, d.schema.parse(args));
}

describe("三会、半会没有力量，只有合有力量", () => {
  it("同方两字相连不算「另有合」：不抢先，不把隔一柱的合压成力弱", () => {
    const rs = detectBranchRelations(natal("甲子", "丁卯", "丙辰", "戊戌"));
    expect(rs.some((r) => r.type === "halfDirectional" && r.members.map((m) => m.char).sort().join("") === ["卯", "辰"].sort().join(""))).toBe(true);
    const he = rs.find((r) => r.type === "sixCombine" && r.members.some((m) => m.char === "卯") && r.members.some((m) => m.char === "戌"))!;
    expect(he.distance).toBe("gap1");
    expect(he.weak).toBeUndefined();
    expect(he.weakNote).toBeUndefined();
  });

  it("真正的合照旧相邻优先：隔一柱的合遇到相邻的半合，照标力弱", () => {
    // 庚午 戊寅 甲戌 甲子：午戌隔一柱半合，午与相邻的寅另有半合
    const rs = detectBranchRelations(natal("庚午", "戊寅", "甲戌", "甲子"));
    const half = rs.find((r) => r.type === "halfCombine" && r.members.some((m) => m.char === "午") && r.members.some((m) => m.char === "戌"))!;
    expect(half.weak).toBe(true);
    expect(half.weakNote).toContain("另有");
  });

  it("同方两字自己不标强弱、不标合化五行", () => {
    const rs = detectBranchRelations(natal("甲申", "癸酉", "丙戌", "己卯"));
    for (const r of rs.filter((x) => x.type === "halfDirectional" || x.type === "directionalCombine")) {
      expect(r.weak).toBeUndefined();
      expect(r.actsAsElement).toBeUndefined();
    }
  });
});

describe("岁运食伤来生财：到位且未被穿坏、未被合住才算", () => {
  const at = (annual: string, luck: string | null = null) => foodWealthArrivals(A, yearOf(A, 2030, luck, annual));

  it("前提：原局有财才判；原局无财不出判定", () => {
    expect(natalHasWealth(A)).toBe(true);
    const noWealth = chartOf(["乙巳", "丙戌", "戊午", "丁巳"], "male");
    expect(natalHasWealth(noWealth)).toBe(false);
    expect(foodWealthArrivals(noWealth, yearOf(noWealth, 2030, null, "甲申"))).toEqual([]);
  });

  it("地支的食伤到位、没有被穿：算", () => {
    const r = at("甲申");
    expect(r.map((x) => [x.kind, x.char, x.status, x.reason, x.dualUse])).toEqual([["branch", "申", "counts", "clear", false]]);
    expect(r[0]!.lineZh).toContain("算食伤生财");
  });

  it("天干的食伤来合官：也算，一格两用（食伤合官，同时生财）", () => {
    const r = at("庚子");
    expect(r.map((x) => [x.kind, x.char, x.status, x.reason, x.dualUse])).toEqual([["stem", "庚", "counts", "combinesOfficer", true]]);
    expect(r[0]!.partner).toEqual({ position: "year", char: "乙", tenGod: "正官" });
    expect(r[0]!.lineZh).toContain("一格两用");
  });

  it("酉来、原局火土燥戌力大：戌克酉（论穿），伤在来的酉——受伤重（判定上这一路得不到财），不写「不算」", () => {
    const r = at("乙酉");
    expect(r.map((x) => [x.char, x.status, x.reason, x.hurt])).toEqual([["酉", "blocked", "harmed", "heavy"]]);
    expect(r[0]!.partner).toMatchObject({ position: "month", char: "戌" });
    expect(r[0]!.lineZh).toBe("流年支酉（伤官）到：被戌克（火土燥，论穿），受伤重——这一路生财受伤重，留意破财");
    expect(r[0]!.lineZh).not.toContain("不算");
    // 戌克酉伤的是来的酉：即使是穿太岁那一组也不按轻
    const T = chartOf(["甲戌", "丁未", "戊午", "壬子"], "male");
    const t = foodWealthArrivals(T, yearOf(T, 2029, "丙午", "己酉"));
    expect(t.map((x) => [x.char, x.status, x.hurt])).toEqual([["酉", "blocked", "heavy"]]);
    expect(t[0]!.lineZh).toContain("被戌克");
  });

  it("穿得轻（酉穿戌而戌在盘中弱）：照算，另给提醒", () => {
    const L = chartOf(["乙亥", "甲申", "戊戌", "壬子"], "male");
    const r = foodWealthArrivals(L, yearOf(L, 2029, null, "己酉"));
    expect(r.map((x) => [x.char, x.status, x.reason, x.hurt])).toEqual([["酉", "counts", "hurtLight", "light"]]);
    expect(r[0]!.reminderZh).toContain("留意小波动");
    expect(foodWealthLinesZh(r)).toEqual(["流年支酉（伤官）到：与日支戌相穿，穿得轻，留意小波动——照算食伤生财"]);
  });

  it("天干的食伤被原局天干冲克（没有合）：受伤重；食伤是克的一方：食伤不受伤、照算，被冲的字另读", () => {
    // 甲日主见丙（食神），原局年干壬冲克丙
    const K = chartOf(["壬辰", "癸丑", "甲午", "甲子"], "male");
    const r = foodWealthArrivals(K, yearOf(K, 2026, null, "丙午")).filter((x) => x.kind === "stem");
    expect(r.map((x) => [x.char, x.status, x.reason, x.hurt])).toEqual([["丙", "blocked", "clashed", "heavy"]]);
    expect(r[0]!.lineZh).toContain("被年干壬冲克，受伤重");
    // 戊日主见庚（食神）去冲原局年干甲（七杀）：庚是克的一方，不受伤，照算
    const Q = chartOf(["甲寅", "丙寅", "戊午", "壬子"], "male");
    const q = foodWealthArrivals(Q, yearOf(Q, 2030, null, "庚午"));
    expect(q.map((x) => [x.kind, x.char, x.status, x.hurt])).toEqual([["stem", "庚", "counts", undefined]]);
    expect(q[0]!.lineZh).toContain("本身不受伤");
  });

  it("岁运食伤去冲原局官杀：七杀写制杀做功；正官写磨合；被冲的字有合住或护卫写受伤轻，没有写受伤重", () => {
    const Q = chartOf(["甲寅", "丙寅", "戊午", "壬子"], "male");
    expect(yearStemClashReadings(Q, yearOf(Q, 2030, null, "庚午")).map((x) => x.lineZh)).toEqual([
      "流年干庚（食神）冲年干甲（七杀）：食神制杀，做功；年干甲受伤轻（月干丙制庚）",
    ]);
    const N = chartOf(["甲子", "癸亥", "戊子", "壬子"], "male");
    expect(yearStemClashReadings(N, yearOf(N, 2030, null, "庚午"))[0]!.lineZh).toContain("没有合住来者、也没有护卫，受伤重");
    // 乙合住庚：受伤轻（乙庚合本身另按相合读法出）
    const H = chartOf(["甲子", "乙亥", "戊子", "壬子"], "male");
    const y = yearOf(H, 2030, null, "庚午");
    expect(yearStemClashReadings(H, y)[0]!.lineZh).toContain("年干甲受伤轻（月干乙合住庚）");
    expect(yearStemCombineReadings(H, y).map((x) => x.kind)).toEqual(["foodOfficer"]);
    // 正官被冲
    const Z = chartOf(["乙卯", "辛巳", "戊子", "壬子"], "male");
    const z = yearStemClashReadings(Z, yearOf(Z, 2031, null, "辛未"))[0]!.lineZh;
    expect(z).toContain("和上司、伴侣的想法与相处需要磨合");
    expect(z).not.toMatch(/受伤不大|冲突/);
  });

  it("地支的食伤与原局暗合、六合：比照天干看合住的是什么；巳申、午未先按力量判（依主体系口径）", () => {
    // 流年申（食神）与年支卯暗合：卯中乙对戊是正官——合官，一格两用
    const H = chartOf(["丁卯", "丙午", "戊午", "壬子"], "male");
    const h = foodWealthArrivals(H, yearOf(H, 2028, null, "甲申"));
    expect(h.map((x) => [x.char, x.status, x.reason, x.dualUse])).toEqual([["申", "counts", "combinesOfficer", true]]);
    expect(h[0]!.lineZh).toContain("暗合");
    // 流年申与年支巳六合：巳一方（年巳、月午、日午）悬殊旺，申受制、制不绝——照算，这一路财来得少
    const S = chartOf(["丁巳", "丙午", "戊午", "壬子"], "male");
    const sx = foodWealthArrivals(S, yearOf(S, 2028, null, "甲申"));
    expect(sx.map((x) => [x.char, x.status, x.hurt])).toEqual([["申", "counts", "light"]]);
    expect(sx[0]!.lineZh).toContain("巳火旺，申受制（制不绝）——这一路财来得少");
    expect(sx[0]!.lineZh).not.toMatch(/受伤重|得不到/);
    // 流年子（财）不是食伤，不判；流年申与年支巳相当（巳不旺）、巳是印：被印合住，这一路财来得慢
    const T = chartOf(["丁巳", "庚子", "戊子", "壬子"], "male");
    const t = foodWealthArrivals(T, yearOf(T, 2028, null, "甲申"));
    expect(t.map((x) => [x.char, x.status, x.reason])).toEqual([["申", "blocked", "combinedBySeal"]]);
    expect(t[0]!.lineZh).toContain("这一路财来得慢");
    expect(t[0]!.lineZh).not.toContain("不算");
  });

  it("天干的食伤被印合住：不算", () => {
    const r = at("辛亥");
    expect(r.map((x) => [x.char, x.status, x.reason, x.dualUse])).toEqual([["辛", "blocked", "combinedBySeal", false]]);
    expect(r[0]!.partner).toEqual({ position: "month", char: "丙", tenGod: "偏印" });
    expect(r[0]!.lineZh).not.toContain("印被合走");
  });

  it("干支各判各的：庚申两个字都算；辛酉两个字都不算", () => {
    expect(at("庚申").map((x) => [x.char, x.status])).toEqual([["庚", "counts"], ["申", "counts"]]);
    expect(at("辛酉").map((x) => [x.char, x.status])).toEqual([["辛", "blocked"], ["酉", "blocked"]]);
  });

  it("三会不作依据：凑齐同方三字不让它算、也不替它挡穿", () => {
    // 原局带申、戌，流年酉来——申酉戌到齐，酉照旧因穿戌不算
    const C = chartOf(["乙亥", "甲申", "戊戌", "壬子"], "male");
    const y = yearOf(C, 2029, null, "己酉");
    expect(y.relations.branches.some((r) => r.type === "directionalCombine")).toBe(true);
    const r = foodWealthArrivals(C, y);
    // 原局月支申（金）帮酉、日支戌在盘中弱：酉穿戌成立但穿得轻——照算并提醒；理由里不提同方
    expect(r.map((x) => [x.char, x.status, x.reason])).toEqual([["酉", "counts", "hurtLight"]]);
    expect(r[0]!.lineZh).not.toMatch(/三会|半会|会/);
    // 原局带酉、戌（酉戌原局的关系另论），流年申来——到齐三字，申只按自己看：没有被穿，算；理由里不提同方
    const D = chartOf(["乙丑", "乙酉", "戊戌", "壬子"], "male");
    const y2 = yearOf(D, 2028, null, "戊申");
    expect(y2.relations.branches.some((r) => r.type === "directionalCombine")).toBe(true);
    const shen = foodWealthArrivals(D, y2).find((x) => x.char === "申")!;
    expect([shen.status, shen.reason]).toEqual(["counts", "clear"]);
    expect(shen.lineZh).not.toMatch(/三会|半会/);
  });

  it("大运只看当令的一半；食伤之外的字不判", () => {
    expect(at("丙午", "庚辰").map((x) => [x.layer, x.char, x.status])).toEqual([["luck", "庚", "counts"]]);
    const y = yearOf(A, 2030, "庚辰", "丙午");
    const firstHalf = foodWealthArrivals(A, { ...y, luckLayers: [{ position: "luck", stem: "庚", branch: "辰", only: "branch" }] });
    expect(firstHalf).toEqual([]);
    expect(at("丙寅")).toEqual([]);
  });

  it("与原局相冲：按力量判轻重，照下发（不再待定）", () => {
    // 乙卯 丙戌 戊午 壬子：流年酉来冲卯、穿戌——有一条重就按重
    const E = chartOf(["乙卯", "丙戌", "戊午", "壬子"], "male");
    expect(foodWealthArrivals(E, yearOf(E, 2029, null, "己酉")).map((x) => [x.status, x.hurt])).toEqual([["blocked", "heavy"]]);
    // 甲寅 丙寅 戊午 壬子：流年申来冲寅，原局寅一方不弱——受伤重
    const F = chartOf(["甲寅", "丙寅", "戊午", "壬子"], "male");
    const r = foodWealthArrivals(F, yearOf(F, 2028, null, "戊申"));
    expect(r.map((x) => [x.char, x.status, x.reason, x.hurt])).toEqual([["申", "blocked", "clashed", "heavy"]]);
    expect(foodWealthLinesZh(r)).toEqual(["流年支申（食神）到：与年支寅相冲，受伤重——这一路生财受伤重，留意破财"]);
  });

  it("规则谓词 foodWealthArrival：按状态、层、是否一格两用取", () => {
    const ctx = (gz: string): BaziFactContext => ({ chart: A, year: yearOf(A, 2030, null, gz) });
    expect(run("foodWealthArrival", ctx("甲申"), { status: ["counts"] }).ok).toBe(true);
    expect(run("foodWealthArrival", ctx("庚子"), { status: ["counts"], dualUse: true, kinds: ["stem"] }).ok).toBe(true);
    expect(run("foodWealthArrival", ctx("乙酉"), { status: ["counts"] }).ok).toBe(false);
    expect(run("foodWealthArrival", ctx("乙酉"), { status: ["blocked"], reasons: ["harmed"] }).ok).toBe(true);
    expect(run("foodWealthArrival", ctx("辛亥"), { status: ["blocked"], reasons: ["combinedBySeal"] }).evidenceZh[0]).toContain("被月干丙（偏印）合住");
    expect(() => run("foodWealthArrival", { chart: A }, { status: ["counts"] })).toThrow();
  });
});

describe("岁运天干来合原局天干：看被合的字是什么十神", () => {
  it("官被食伤合：有得，不等于提拔", () => {
    const r = stemCombineReading("戊", "庚", "乙")!;
    expect(r).toMatchObject({ kind: "foodOfficer", tone: "gain", pairZh: "食神合官" });
    expect(r.goodZh).toContain("进大单位");
    expect(r.goodZh).toContain("有进账");
    expect(r.cautionZh).toContain("不等于职务提拔");
  });

  it("印被财合：不利（财坏印）；比劫被合：不利（被别人合走）——同是乙庚合，乙的十神不同，读法不同", () => {
    // 丙日主：乙是印，庚是财
    expect(stemCombineReading("丙", "庚", "乙")).toMatchObject({ kind: "wealthSeal", tone: "adverse", pairZh: "财合印" });
    expect(stemCombineReading("丙", "庚", "乙")!.cautionZh).toContain("项目不真或受牵连");
    // 甲日主：乙是比劫，庚是杀
    expect(stemCombineReading("甲", "庚", "乙")).toMatchObject({ kind: "peerTaken", tone: "adverse", pairZh: "杀合比劫" });
    expect(stemCombineReading("甲", "庚", "乙")!.cautionZh).toContain("被别人合走");
    // 站长只讲了官杀合比劫；来的是财（癸日主见丁合壬）不外推成「被别人合走」
    expect(stemCombineReading("癸", "丁", "壬")).toBeNull();
  });

  it("印被食伤合：好的一面、要留意的一面都出，不出「印被合走」", () => {
    const r = stemCombineReading("戊", "辛", "丙")!;
    expect(r).toMatchObject({ kind: "foodSeal", tone: "mixed", pairZh: "伤官合印" });
    expect(r.goodZh).toContain("用在正路上");
    expect(r.cautionZh).toContain("被压一下");
    expect(`${r.goodZh}${r.cautionZh}`).not.toContain("印被合走");
    expect(r.avoidZh).toBe("不写「印被合走」");
    // 阴日主：乙见丁（食神）来合壬（正印）
    expect(stemCombineReading("乙", "丁", "壬")).toMatchObject({ kind: "foodSeal", pairZh: "食神合印" });
  });

  it("印来合食伤（两面都写、好的为主）；印合财、比劫合财 / 官、财官来合日主照总则出读法；官杀来合食伤不出", () => {
    expect(stemCombineReading("戊", "庚", "丙")).toBeNull();
    // 岁运的印来合原局的食伤：好的一面为主
    const sf = stemCombineReading("戊", "丙", "辛")!;
    expect(sf).toMatchObject({ kind: "sealFood", tone: "mixed", pairZh: "印合伤官" });
    expect(sf.goodZh).toContain("进单位");
    expect(sf.cautionZh).toContain("按规矩");
    expect(`${sf.goodZh}${sf.cautionZh}`).not.toMatch(/回款慢|坏帐/);
    // 岁运的印来合原局的财：合作求财
    expect(stemCombineReading("戊", "丁", "壬")).toMatchObject({ kind: "sealWealth", tone: "gain" });
    // 岁运的比劫来合原局的财：别人来分；比劫来合原局的官杀：得官的机会
    expect(stemCombineReading("甲", "乙", "庚")).toMatchObject({ kind: "peerOfficer", tone: "gain" });
    expect(stemCombineReading("丙", "丁", "壬")).toMatchObject({ kind: "peerOfficer" });
    expect(stemCombineReading("戊", "己", "甲")).toMatchObject({ kind: "peerOfficer" });
    expect(stemCombineReading("庚", "辛", "丙")).toMatchObject({ kind: "peerOfficer" });
    expect(stemCombineReading("甲", "甲", "己")).toMatchObject({ kind: "peerWealth", tone: "adverse" });
    // 与日主相合：财来合身、官杀来合身
    expect(stemCombineReading("戊", "癸", "戊", { natalIsDayMaster: true })).toMatchObject({ kind: "wealthSelf", tone: "gain" });
    expect(stemCombineReading("乙", "庚", "乙", { natalIsDayMaster: true })).toMatchObject({ kind: "officerSelf" });
    // 岁运的官来合原局的食神（站长裁定）：以得为主，附一句留意
    const of = stemCombineReading("戊", "乙", "庚")!;
    expect(of).toMatchObject({ kind: "officerFood", tone: "gain" });
    expect(of.goodZh).toContain("差事找上门、有进账，不等于提拔");
    expect(of.cautionZh).toContain("这一路财来得慢");
    expect(`${of.goodZh}${of.cautionZh}`).not.toMatch(/不算|较|必|一定|背书/);
  });

  it("逐年：只取岁运与原局之间生效的五合，写清哪个字合哪个字", () => {
    const y = yearOf(A, 2030, null, "庚子");
    expect(yearStemCombineReadings(A, y).map((x) => [x.kind, x.comer, x.natal])).toEqual([["foodOfficer", { position: "annual", stem: "庚" }, { position: "year", stem: "乙" }]]);
    expect(yearStemCombineReadings(A, y)[0]!.lineZh.startsWith("流年干庚合年干乙：食神合官——有得")).toBe(true);
    const y2 = yearOf(A, 2031, null, "辛亥");
    const r2 = yearStemCombineReadings(A, y2);
    expect(r2.map((x) => x.kind)).toEqual(["foodSeal"]);
    expect(r2[0]!.lineZh).toContain("好的一面");
    expect(r2[0]!.lineZh).toContain("要留意的一面");
    // 与日主相合（癸合戊）：财来合身
    expect(yearStemCombineReadings(A, yearOf(A, 2033, null, "癸丑")).map((x) => x.kind)).toEqual(["wealthSelf"]);
  });

  it("规则谓词 stemCombineReading", () => {
    const ctx = (gz: string): BaziFactContext => ({ chart: A, year: yearOf(A, 2030, null, gz) });
    expect(run("stemCombineReading", ctx("庚子"), { kinds: ["foodOfficer"], natalPositions: ["year"] }).ok).toBe(true);
    expect(run("stemCombineReading", ctx("庚子"), { kinds: ["foodSeal"] }).ok).toBe(false);
    expect(run("stemCombineReading", ctx("辛亥"), { kinds: ["foodSeal"], layers: ["annual"] }).ok).toBe(true);
    expect(() => run("stemCombineReading", { chart: A }, { kinds: ["foodSeal"] })).toThrow();
  });
});

describe("合不论化：原局相合只给情意描述", () => {
  it("印与食伤同柱自合：「印合伤官，合则有情」，只讲贵气，不作财路", () => {
    const list = natalCombineAffections(A);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ via: "selfCombine", pairZh: "印合伤官", labelZh: "丙戌自合：印合伤官，合则有情", noteZh: "只讲贵气（学问、谈吐、名声），不作财路" });
    expect(JSON.stringify(list)).not.toMatch(/化[木火土金水]|element/);
  });

  it("日柱自合按「身」称呼；坐下藏财官的自合：天干直接得到（自合得库）", () => {
    const a = selfCombineAffection("壬", { position: "day", ganzhi: "壬午", stem: "壬", hiddenStem: "丁" });
    expect(a.labelZh).toBe("壬午自合：身合财，合则有情");
    expect(a.noteZh).toBe("天干直接得到坐下的丁（财）、己（官），算轻松得财官");
    // 看坐下的全部藏干，不只被合住的那一个：甲日主见壬戌，壬合戌中丁（伤官），戌里的戊（财）、辛（官）由壬拿到
    const b = selfCombineAffection("甲", { position: "year", ganzhi: "壬戌", stem: "壬", hiddenStem: "丁" });
    expect(b.noteZh).toBe("天干直接得到坐下的戊（财）、辛（官），算轻松得财官");
    expect(b.noteZh).not.toContain("只讲贵气");
    // 天干是财、官杀一方（不是自己这一边）的，不给这条说明
    expect(selfCombineAffection("壬", { position: "year", ganzhi: "丙戌", stem: "丙", hiddenStem: "辛" }).noteZh).toBeUndefined();
  });

  it("原局天干五合也只写谁合谁", () => {
    const E = chartOf(["丙寅", "庚子", "甲午", "乙亥"], "male");
    const labels = natalCombineAffections(E).map((x) => x.labelZh);
    expect(labels).toContain("甲午自合：身合财，合则有情");
    expect(labels).toContain("庚乙合：杀合比劫，合则有情");
  });
});
