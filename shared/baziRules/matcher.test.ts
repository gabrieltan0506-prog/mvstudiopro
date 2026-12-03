/**
 * 匹配器与规则表校验测试。规则全部为自编示例（虚构），夹具见 predicates.test.ts 的说明。
 */
import { describe, expect, it } from "vitest";
import { buildBaziChart, getYearsContext } from "../bazi";
import { BAZI_PREDICATES, TOPIC_STAR_BASIS, matchBaziRules, selectNatalChars, topicStarCharsOf, validateBaziRuleTable } from "./index";
import { chartOf, yearOf } from "./testChart";
import type { BaziRule, BaziRuleTable } from "./types";

const A = chartOf(["甲子", "丙寅", "戊午", "癸亥"], "male");
const B = chartOf(["丙戌", "辛丑", "乙未", "丙戌"], "female");

let n = 0;
function rule(p: Partial<BaziRule> & Pick<BaziRule, "when">): BaziRule {
  n++;
  return {
    id: `t-${n}`, topic: "other", lineage: "supplementary", sensitivity: "none", scope: "natal",
    conclusionZh: `示例结论${n}`, ruleZh: `示例规则${n}`, sourceIds: [`src-${n}`], ...p,
  };
}
const table = (rules: BaziRule[]): BaziRuleTable => ({ version: "test-1", builtAt: "2026-12-03", rules });
const ALL = ["relationship", "wealth", "career", "health", "elders", "children", "timing", "education", "other"] as const;

describe("组合条件", () => {
  it("all / any / not", () => {
    const r1 = rule({ when: { all: [{ pred: "gender", args: { is: "male" } }, { pred: "dayMaster", args: { stems: ["戊"] } }] } });
    const r2 = rule({ when: { any: [{ pred: "gender", args: { is: "female" } }, { pred: "char", args: { chars: ["午"] } }] } });
    const r3 = rule({ when: { not: { pred: "tenGod", args: { tenGods: ["食伤"] } } } });
    const r4 = rule({ when: { all: [{ pred: "gender", args: { is: "male" } }, { not: { pred: "char", args: { chars: ["午"] } } }] } });
    const res = matchBaziRules(table([r1, r2, r3, r4]), A, [], ALL);
    expect(res.hits.map((h) => h.ruleId)).toEqual([r1.id, r2.id, r3.id]);
    expect(res.unevaluable).toEqual([]);
    const h3 = res.hits.find((h) => h.ruleId === r3.id)!;
    expect(h3.evidenceZh[0]).toContain("不存在");
    expect(h3.year).toBeNull();
  });
  it("依据汇总自命中的叶子", () => {
    const r = rule({ when: { all: [{ pred: "relation", args: { types: ["stemCombine"] } }, { pred: "yangRen", args: { positions: ["day"] } }] } });
    const res = matchBaziRules(table([r]), A, [], ALL);
    expect(res.hits[0].evidenceZh.join("|")).toMatch(/天干五合.*羊刃/);
  });
});

describe("unless", () => {
  it("例外成立则规则不成立", () => {
    const base = { pred: "relation", args: { types: ["sixClash"] } };
    const r1 = rule({ when: base, unless: { pred: "char", args: { chars: ["子"] } } });
    const r2 = rule({ when: base, unless: { pred: "char", args: { chars: ["卯"] } } });
    const res = matchBaziRules(table([r1, r2]), A, [], ALL);
    expect(res.hits.map((h) => h.ruleId)).toEqual([r2.id]);
  });
  it("when 成立而 unless 无法判定 → unevaluable", () => {
    const r = rule({ when: { pred: "gender", args: { is: "female" } }, unless: { pred: "changsheng", args: { subject: "starLuck", stages: ["长生"] } } });
    const res = matchBaziRules(table([r]), B, [], ALL);
    expect(res.hits).toEqual([]);
    expect(res.unevaluable[0].reasonZh).toMatch(/例外条件无法判定.*十二长生/);
  });
});

describe("三值逻辑", () => {
  it("any 中有一支确定成立，另一支无法判定 → 命中", () => {
    const r = rule({ when: { any: [{ pred: "changsheng", args: { subject: "starLuck", stages: ["长生"] } }, { pred: "gender", args: { is: "female" } }] } });
    expect(matchBaziRules(table([r]), B, [], ALL).hits).toHaveLength(1);
  });
  it("all 中有一支确定不成立，另一支无法判定 → 不成立，也不进 unevaluable", () => {
    const r = rule({ when: { all: [{ pred: "changsheng", args: { subject: "starLuck", stages: ["长生"] } }, { pred: "gender", args: { is: "male" } }] } });
    const res = matchBaziRules(table([r]), B, [], ALL);
    expect(res.hits).toEqual([]);
    expect(res.unevaluable).toEqual([]);
  });
  it("not 包住无法判定的条件仍无法判定（不会被翻成成立）", () => {
    const r = rule({ when: { not: { pred: "changsheng", args: { subject: "starLuck", stages: ["长生"] } } } });
    const res = matchBaziRules(table([r]), B, [], ALL);
    expect(res.hits).toEqual([]);
    expect(res.unevaluable[0].reasonZh).toContain("十二长生");
  });
});

describe("unevaluable", () => {
  it("未登记谓词 / 参数不合法 / 形状错误", () => {
    const r1 = rule({ when: { pred: "noSuchPredicate", args: {} } });
    const r2 = rule({ when: { pred: "tenGod", args: { tenGods: ["不是十神"] } } });
    const r3 = rule({ when: { all: [] } });
    const res = matchBaziRules(table([r1, r2, r3]), A, [], ALL);
    expect(res.hits).toEqual([]);
    expect(res.unevaluable.map((u) => u.ruleId)).toEqual([r1.id, r2.id, r3.id]);
    expect(res.unevaluable[0].reasonZh).toContain("未登记的谓词");
    expect(res.unevaluable[1].reasonZh).toContain("参数不合法");
  });
});

describe("逐年判定", () => {
  const years = [
    yearOf(A, 2036, "甲戌", "丙辰"),
    yearOf(A, 2037, "甲戌", "丁巳"),
    yearOf(A, 2038, "甲戌", "戊午"),
  ];
  it("annual 规则逐年判，命中带年份", () => {
    const r = rule({ scope: "annual", when: { pred: "lu", args: { positions: ["annual"] } } });
    const res = matchBaziRules(table([r]), A, years, ALL);
    expect(res.hits.map((h) => h.year)).toEqual([2037, 2038]); // 巳为禄；午为刃，原局无巳 → 半禄
    expect(res.hits.map((h) => h.grade)).toEqual(["clue", "clue"]); // 不带 anchor → 线索
  });
  it("luck 规则逐年判（同一步大运每年各一条）", () => {
    const r = rule({ scope: "luck", when: { pred: "tenGod", args: { tenGods: ["七杀"], positions: ["luck"], layers: ["stem"] } } });
    expect(matchBaziRules(table([r]), A, years, ALL).hits.map((h) => h.year)).toEqual([2036, 2037, 2038]);
  });
  it("逐年中无法判定的年份记进 unevaluable，其余年份照常", () => {
    const r = rule({ scope: "annual", when: { any: [{ pred: "changsheng", args: { subject: "starLuck", stages: ["长生"], positions: ["annual"] } }, { pred: "char", args: { chars: ["辰"], positions: ["annual"] } }] } });
    const ys = [yearOf(B, 2036, "癸巳", "丙辰"), yearOf(B, 2037, "癸巳", "甲戌")];
    const res = matchBaziRules(table([r]), B, ys, ALL);
    expect(res.hits.map((h) => h.year)).toEqual([2036]);
    expect(res.unevaluable[0].reasonZh).toMatch(/^2037 年/);
    expect(res.unevaluable[0].reasonZh).not.toContain("2036 年");
  });
  it("natal 规则不看 years", () => {
    const r = rule({ when: { pred: "gender", args: { is: "male" } } });
    expect(matchBaziRules(table([r]), A, years, ALL).hits).toHaveLength(1);
  });
});

describe("overrides 与过滤", () => {
  it("主体系命中剔除被覆盖的补充规则命中", () => {
    const sup = rule({ when: { pred: "gender", args: { is: "male" } } });
    const sup2 = rule({ when: { pred: "gender", args: { is: "male" } } });
    const main = rule({ lineage: "main", when: { pred: "dayMaster", args: { stems: ["戊"] } }, overrides: [sup.id] });
    const res = matchBaziRules(table([sup, sup2, main]), A, [], ALL);
    expect(res.hits.map((h) => h.ruleId)).toEqual([sup2.id, main.id]);
  });
  it("主体系未命中则不剔除", () => {
    const sup = rule({ when: { pred: "gender", args: { is: "male" } } });
    const main = rule({ lineage: "main", when: { pred: "dayMaster", args: { stems: ["甲"] } }, overrides: [sup.id] });
    expect(matchBaziRules(table([sup, main]), A, [], ALL).hits.map((h) => h.ruleId)).toEqual([sup.id]);
  });
  it("主体系逐年命中只剔除同一年", () => {
    const years = [yearOf(A, 2036, "甲戌", "丙辰"), yearOf(A, 2037, "甲戌", "丁巳")];
    const sup = rule({ scope: "annual", when: { pred: "tenGod", args: { tenGods: ["印"], positions: ["annual"], layers: ["stem"] } } });
    const main = rule({ lineage: "main", scope: "annual", when: { pred: "lu", args: { positions: ["annual"] } }, overrides: [sup.id] });
    const res = matchBaziRules(table([sup, main]), A, years, ALL);
    expect(res.hits.map((h) => `${h.ruleId}@${h.year}`)).toEqual([`${sup.id}@2036`, `${main.id}@2037`]);
  });
  it("按 topics 过滤，foundation 总是参与；性别不符直接跳过", () => {
    const w = rule({ topic: "wealth", when: { pred: "gender", args: { is: "male" } } });
    const f = rule({ topic: "foundation", when: { pred: "gender", args: { is: "male" } } });
    const fem = rule({ topic: "health", gender: "female", when: { pred: "gender", args: { is: "male" } } });
    const res = matchBaziRules(table([w, f, fem]), A, [], ["health"]);
    expect(res.hits.map((h) => h.ruleId)).toEqual([f.id]);
    expect(res.unevaluable).toEqual([]);
  });
});

describe("validateBaziRuleTable", () => {
  it("合法表无问题", () => {
    expect(validateBaziRuleTable(table([rule({ when: { pred: "gender", args: { is: "male" } } })]))).toEqual([]);
  });
  it("列出每条规则的问题", () => {
    const ok = rule({ when: { pred: "gender", args: { is: "male" } } });
    const dupA = rule({ id: "dup", when: { pred: "gender", args: { is: "male" } } });
    const dupB = rule({ id: "dup", when: { pred: "gender", args: { is: "male" } } });
    const bad = rule({
      topic: "nope" as never, scope: "natal", sourceIds: [], conclusionZh: "",
      when: { all: [{ pred: "tenGod", args: { tenGods: ["印"], positions: ["luck"] } }, { pred: "x" }] },
    });
    const yearly = rule({ scope: "annual", when: { pred: "gender", args: { is: "male" } } });
    const natalLuck = rule({ when: { pred: "tenGod", args: { tenGods: ["印"], positions: ["luck"] } } });
    const supOver = rule({ when: { pred: "gender", args: { is: "male" } }, overrides: [ok.id] });
    const mainOver = rule({ lineage: "main", when: { pred: "gender", args: { is: "male" } }, overrides: ["missing", supOver.id] });
    const mainTarget = rule({ lineage: "main", when: { pred: "gender", args: { is: "male" } }, overrides: [mainOver.id] });
    const issues = validateBaziRuleTable(table([ok, dupA, dupB, bad, yearly, natalLuck, supOver, mainOver, mainTarget]));
    const by = Object.fromEntries(issues.map((i) => [i.ruleId + (i.ruleId === "dup" ? Math.random() : ""), i.issuesZh.join("|")]));
    const txt = (id: string) => issues.filter((i) => i.ruleId === id).map((i) => i.issuesZh.join("|")).join("||");
    expect(Object.keys(by).length).toBe(8);
    expect(txt("dup")).toContain("id 重复");
    expect(txt(bad.id)).toMatch(/topic 无效.*conclusionZh 为空.*sourceIds 为空.*未登记的谓词「x」/);
    expect(txt(yearly.id)).toContain("未涉及大运");
    expect(txt(natalLuck.id)).toContain("引用了大运");
    expect(txt(supOver.id)).toContain("只有主体系规则可以 overrides");
    expect(txt(mainOver.id)).toContain("不存在的规则 missing");
    expect(txt(mainTarget.id)).toContain("只能指向补充体系规则");
  });
});

describe("登记表", () => {
  it("每个谓词都有说明与参数说明", () => {
    for (const [k, d] of Object.entries(BAZI_PREDICATES)) {
      expect(d.name).toBe(k);
      expect(d.descriptionZh.length).toBeGreaterThan(3);
      expect(d.argsZh.length).toBeGreaterThan(2);
    }
  });
});

describe("真实排盘", () => {
  it("buildBaziChart + getYearsContext 可直接匹配", () => {
    const chart = buildBaziChart({ year: 1990, month: 5, day: 17, hour: 10, minute: 30, gender: "female" });
    const years = getYearsContext(chart, { fromYear: 2027, toYear: 2029 });
    const r1 = rule({ when: { pred: "gender", args: { is: "female" } } });
    const r2 = rule({ scope: "annual", when: { pred: "tenGod", args: { tenGods: ["日主", ...["比劫", "食伤", "财", "官杀", "印"]], positions: ["annual"], layers: ["stem"] } } });
    const res = matchBaziRules(table([r1, r2]), chart, years, ALL);
    expect(res.hits.map((h) => h.year)).toEqual([null, 2027, 2028, 2029]);
  });
});

describe("应期：阶段门 / 逐月 / 反证 / 治理状态 / 应期候选", () => {
  // 自编盘：男，甲日，日支辰（偏财）；大运 甲午（2026 起）、丁酉（2036 起）
  const M = chartOf(["庚午", "戊子", "甲辰", "丙寅"], "male", { luck: [{ ganzhi: "甲午", startYear: 2026 }, { ganzhi: "丁酉", startYear: 2036 }], birthYear: 1990 });
  const years = getYearsContext(M, { fromYear: 2029, toYear: 2041 });
  const natal = rule({ topic: "relationship", lineage: "main", when: { pred: "tenGod", args: { tenGods: ["财"], positions: ["day"], layers: ["branch"] } } });
  const combineWife = { pred: "relation", args: { types: ["sixCombine"], external: "annual", a: { tenGods: ["财"], positions: ["year", "month", "day", "hour"] }, b: { positions: ["annual"] } } };
  const timed = rule({
    topic: "timing", eventTopic: "relationship", lineage: "main", sensitivity: "soften", scope: "annual", when: combineWife,
    anchor: { ruleId: natal.id, target: { tenGods: ["财"], kind: "branch" } }, trigger: { via: ["combine"] }, eventZh: "示例应事",
  });
  const TOP = ["relationship", "timing"] as const;

  it("阶段门：大运对 anchor 目标无到位无关系 → clue；有 → timing", () => {
    const res = matchBaziRules(table([natal, timed]), M, years, TOP);
    const ys = res.hits.filter((h) => h.ruleId === timed.id);
    expect(ys.map((h) => [h.year, h.grade, h.luckGanzhi])).toEqual([[2029, "clue", "甲午"], [2041, "timing", "丁酉"]]);
    expect(ys[1].gradeNoteZh!.join("|")).toContain("六合");
    expect(ys[1].triggerChars).toEqual(["日支辰"]);
  });
  it("anchor 原局规则未命中 → 一律 clue；不带 anchor → clue", () => {
    const n2 = rule({ topic: "relationship", lineage: "main", when: { pred: "tenGod", args: { tenGods: ["财"], positions: ["hour"], layers: ["branch"] } } });
    const t2 = { ...timed, id: "t-anchor-miss", anchor: { ruleId: n2.id } };
    const t3 = { ...timed, id: "t-no-anchor", anchor: undefined };
    const res = matchBaziRules(table([n2, t2, t3]), M, years, TOP);
    expect(res.hits.filter((h) => h.year !== null).every((h) => h.grade === "clue")).toBe(true);
    expect(res.timingCandidates).toEqual([]);
  });
  it("应期候选：下钻到月、日；宫动 + 原局结构响应 → most", () => {
    const res = matchBaziRules(table([natal, timed]), M, years, TOP);
    expect(res.timingCandidates).toHaveLength(1);
    const c = res.timingCandidates![0];
    expect(c).toMatchObject({ ruleId: timed.id, topic: "relationship", year: 2041, yearGanzhi: "辛酉", monthNo: 8, monthGanzhi: "丁酉", dayWhenZh: "丁酉月酉日", likelihood: "most", luckGanzhi: "丁酉", eventZh: "示例应事", sensitivity: "soften" });
    // 1.5.0：男命感情星加官杀（主体系）→ 流年辛（正官）星透、解除 / 填实年干庚（七杀）为岁运引动
    expect(c.layers).toEqual(["star", "palace", "stir", "natal"]);
    expect(c.datesZh!.length).toBeGreaterThan(1);
  });
  it("只有一类结构层 → possible；candidates:false 不产出", () => {
    const t4 = { ...timed, id: "t-target-only", anchor: { target: { tenGods: ["财"], kind: "branch" as const } } };
    const res = matchBaziRules(table([t4]), M, years, TOP, { candidates: { topicPalaces: { relationship: [] }, topicStars: { relationship: { male: ["财"], female: ["财"] } } } });
    expect(res.timingCandidates!.map((c) => [c.year, c.likelihood, c.layers.join()])).toEqual([[2041, "possible", ""]]);
    expect(matchBaziRules(table([t4]), M, years, TOP, { candidates: false }).timingCandidates).toBeUndefined();
  });
  it("反证：成立则撤销命中，进 countered", () => {
    const t5 = { ...timed, id: "t-counter", counter: { pred: "char", args: { chars: ["辛"], positions: ["annual"] } } };
    const res = matchBaziRules(table([natal, t5]), M, years, TOP);
    expect(res.hits.filter((h) => h.ruleId === "t-counter").map((h) => h.year)).toEqual([2029]);
    expect(res.countered).toEqual([{ ruleId: "t-counter", year: 2041, evidenceZh: expect.any(Array) }]);
  });
  it("治理状态：caseOnly / disputed 缺省不参与，可放开", () => {
    const t6 = { ...timed, id: "t-case", status: "caseOnly" as const };
    expect(matchBaziRules(table([natal, t6]), M, years, TOP).hits.filter((h) => h.ruleId === "t-case")).toEqual([]);
    expect(matchBaziRules(table([natal, t6]), M, years, TOP, { includeStatuses: ["verified", "caseOnly"] }).hits.filter((h) => h.ruleId === "t-case")).toHaveLength(2);
  });
  it("逐月规则：只判调用方给的年份，命中带流月；anchor 规则不在 topics 内也照样判", () => {
    const tm = rule({
      topic: "timing", eventTopic: "relationship", lineage: "main", scope: "month",
      when: { pred: "relation", args: { types: ["sixCombine"], external: "monthFlow", a: { tenGods: ["财"], positions: ["year", "month", "day", "hour"] }, b: { positions: ["monthFlow"] } } },
      anchor: { ruleId: natal.id, target: { tenGods: ["财"], kind: "branch" } }, trigger: { via: ["combine"] },
    });
    expect(matchBaziRules(table([natal, tm]), M, years, ["timing"]).hits).toEqual([]);
    const res = matchBaziRules(table([natal, tm]), M, years, ["timing"], { monthYears: [2033, 2041] });
    expect(res.hits.map((h) => [h.year, h.month!.ganzhi, h.grade])).toEqual([[2033, "辛酉", "clue"], [2041, "丁酉", "timing"]]);
    expect(res.timingCandidates!.map((c) => [c.year, c.monthNo, c.dayWhenZh])).toEqual([[2041, 8, "丁酉月酉日"]]);
  });
  it("校验：anchor / trigger / month scope / eventTopic", () => {
    const bad1 = rule({ scope: "annual", when: combineWife, anchor: { ruleId: "nope" } });
    const bad2 = rule({ scope: "annual", when: combineWife, anchor: { ruleId: timed.id } });
    const bad3 = rule({ scope: "month", when: combineWife });
    const bad4 = rule({ when: { pred: "gender", args: { is: "male" } }, anchor: { target: {} }, trigger: { via: ["nope" as never] } });
    const bad5 = rule({ scope: "annual", when: combineWife, eventTopic: "timing" as never, status: "x" as never });
    const issues = validateBaziRuleTable(table([natal, timed, bad1, bad2, bad3, bad4, bad5]));
    const txt = (id: string) => issues.filter((i) => i.ruleId === id).map((i) => i.issuesZh.join("|")).join("");
    expect(txt(timed.id)).toBe("");
    expect(txt(bad1.id)).toContain("anchor.ruleId 指向不存在的规则");
    expect(txt(bad2.id)).toContain("须指向原局");
    expect(txt(bad3.id)).toContain("未涉及流月");
    expect(txt(bad4.id)).toMatch(/natal 规则不用 anchor.*trigger 不合法/);
    expect(txt(bad5.id)).toMatch(/status 无效.*eventTopic 无效/);
  });
});

describe("应期：选择器 role 与 trigger.tenGods", () => {
  it("role dayLu 选原局禄支（无禄时取作半禄的刃）", () => {
    expect(selectNatalChars(chartOf(["甲午", "丙寅", "丁卯", "庚午"]), { role: "dayLu" }).map((c) => c.position)).toEqual(["year", "hour"]);
    expect(selectNatalChars(chartOf(["甲子", "丙寅", "丁巳", "庚子"]), { role: "dayLu" }).map((c) => c.position)).toEqual(["day"]); // 无午 → 巳（刃）作半禄
  });
  it("trigger.tenGods：取流月干或支本气为该十神的月，下钻到日干为该十神的日子", () => {
    const M = chartOf(["庚午", "戊子", "甲辰", "丙寅"], "male", { luck: [{ ganzhi: "丁酉", startYear: 2036 }] });
    const years = getYearsContext(M, { fromYear: 2041, toYear: 2041 });
    const r = rule({
      topic: "timing", eventTopic: "wealth", lineage: "main", scope: "annual",
      when: { pred: "tenGod", args: { tenGods: ["官杀"], positions: ["annual"], layers: ["stem"] } },
      anchor: { target: { positions: ["day"], kind: "branch" } }, trigger: { tenGods: ["比劫"] },
    });
    const res = matchBaziRules(table([r]), M, years, ["timing"]);
    expect(res.hits[0].grade).toBe("timing"); // 大运酉合日支辰
    const cs = res.timingCandidates!;
    expect(cs.length).toBeGreaterThan(0);
    for (const c of cs) expect(c.dayWhenZh).toMatch(/月[甲乙]日/);
  });
});

describe("1.5.0：主题星宫按主体系改表；库动、岁运互动两类互证", () => {
  // 自编盘：男，甲日；年庚午 月戊子 日甲辰 时丙寅；大运 甲午（2026 起）、癸酉（2036 起）
  // 1.6.0 起大运分前后五年：癸酉运前五年看运干癸（辰中藏癸，透出到位），后五年看运支酉（酉合辰）
  const M = chartOf(["庚午", "戊子", "甲辰", "丙寅"], "male", { luck: [{ ganzhi: "甲午", startYear: 2026 }, { ganzhi: "癸酉", startYear: 2036 }], birthYear: 1990 });
  const zh = (cs: Array<{ position: string; kind: string; char: string }>) => cs.map((c) => `${c.position}${c.kind === "stem" ? "干" : "支"}${c.char}`);
  it("父母只取年、月柱上的财、印；健康取日主、禄与日时的比劫、印；感情男命也取官杀", () => {
    expect(zh(topicStarCharsOf(M, "elders"))).toEqual(["month干戊", "month支子"]);
    expect(zh(topicStarCharsOf(M, "health"))).toEqual(["day干甲", "hour支寅"]);
    expect(zh(topicStarCharsOf(M, "relationship"))).toEqual(["year干庚", "month干戊", "day支辰"]);
    expect(TOPIC_STAR_BASIS.children!.stars).toMatchObject({ source: "external-B", pendingVideo: true });
    expect(TOPIC_STAR_BASIS.elders!.stars).toMatchObject({ source: "video", refs: ["V11"] });
  });
  const years = getYearsContext(M, { fromYear: 2036, toYear: 2045 });
  const timedBy = (ch: string) => rule({
    topic: "timing", eventTopic: "relationship", lineage: "main", scope: "annual",
    when: { pred: "char", args: { chars: [ch], positions: ["annual"] } },
    anchor: { target: { tenGods: ["财"], kind: "branch" } },
  });
  const TOP = ["relationship", "timing"] as const;
  it("流年戌冲开日支辰库（藏财）→ 库动；交运当年 → 岁运互动；可关", () => {
    const xu = timedBy("戌");
    const chen = timedBy("辰");
    const res = matchBaziRules(table([xu, chen]), M, years, TOP);
    const c42 = res.timingCandidates!.find((c) => c.year === 2042)!;
    expect(c42.layers).toEqual(expect.arrayContaining(["palace", "tomb"]));
    expect(c42.evidenceZh.join("|")).toContain("流年戌冲开日支辰库");
    const c36 = res.timingCandidates!.find((c) => c.year === 2036)!;
    expect(c36.layers).toContain("luckShift");
    const off = matchBaziRules(table([xu, chen]), M, years, TOP, { candidates: { signalLayers: { tomb: false, luckShift: false } } });
    expect(off.timingCandidates!.flatMap((c) => c.layers).some((l) => l === "tomb" || l === "luckShift")).toBe(false);
  });
});

describe("1.6.0：大运分前后五年，阶段门只看当令的那一半", () => {
  // 自编盘：男，甲日；年庚午 月戊子 日甲辰 时丙寅；大运 甲子（2030 起，无交运时刻 → 按公历年近似）
  // 运干甲对日干甲同字到位；运支子对日干甲既非禄也非根 → 只有前五年（及干转支之年）过阶段门
  const M = chartOf(["庚午", "戊子", "甲辰", "丙寅"], "male", { luck: [{ ganzhi: "甲子", startYear: 2030 }], birthYear: 1990 });
  const years = getYearsContext(M, { fromYear: 2030, toYear: 2039 });
  const r = rule({
    topic: "career", lineage: "main", scope: "annual",
    // 每年都成立的流年条件（流年天干总属五类十神之一）
    when: { pred: "tenGod", args: { tenGods: ["比劫", "食伤", "财", "官杀", "印"], positions: ["annual"], layers: ["stem"] } },
    anchor: { target: { positions: ["day"], kind: "stem" } },
  });
  it("前五年 timing、后五年 clue；干转支之年（2035，切换点不定）两半都看；命中带 luckHalf", () => {
    const res = matchBaziRules(table([r]), M, years, ["career"]);
    const by = (y: number) => res.hits.find((h) => h.year === y)!;
    expect([2030, 2031, 2034].map((y) => [by(y).grade, by(y).luckHalf])).toEqual([["timing", "stem"], ["timing", "stem"], ["timing", "stem"]]);
    expect([by(2035).grade, by(2035).luckHalf]).toEqual(["timing", "switch"]);
    expect(by(2035).gradeNoteZh!.join("|")).toContain("干转支之年");
    expect([2036, 2039].map((y) => [by(y).grade, by(y).luckHalf])).toEqual([["clue", "branch"], ["clue", "branch"]]);
    expect(by(2037).gradeNoteZh!.join("|")).toContain("后五年，运支当令");
    const c = res.timingCandidates!.find((x) => x.year === 2031)!;
    expect([c.luckGanzhi, c.luckHalf]).toEqual(["甲子", "stem"]);
  });
  it("whole 选项（十年统看）：十年都过阶段门，luckHalf = whole", () => {
    const res = matchBaziRules(table([r]), M, years, ["career"], { timing: { luckSplitMode: "whole" } });
    expect(res.hits.every((h) => h.grade === "timing" && h.luckHalf === "whole")).toBe(true);
  });
});
