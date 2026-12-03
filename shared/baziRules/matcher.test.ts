/**
 * 匹配器与规则表校验测试。规则全部为自编示例（与课程无关），夹具见 predicates.test.ts 的说明。
 */
import { describe, expect, it } from "vitest";
import { buildBaziChart, getYearsContext } from "../bazi";
import { BAZI_PREDICATES, matchBaziRules, validateBaziRuleTable } from "./index";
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
    const r = rule({ when: { pred: "gender", args: { is: "female" } }, unless: { pred: "yangRen", args: {} } });
    const res = matchBaziRules(table([r]), B, [], ALL);
    expect(res.hits).toEqual([]);
    expect(res.unevaluable[0].reasonZh).toMatch(/例外条件无法判定.*oq-09/);
  });
});

describe("三值逻辑", () => {
  it("any 中有一支确定成立，另一支无法判定 → 命中", () => {
    const r = rule({ when: { any: [{ pred: "yangRen", args: {} }, { pred: "gender", args: { is: "female" } }] } });
    expect(matchBaziRules(table([r]), B, [], ALL).hits).toHaveLength(1);
  });
  it("all 中有一支确定不成立，另一支无法判定 → 不成立，也不进 unevaluable", () => {
    const r = rule({ when: { all: [{ pred: "yangRen", args: {} }, { pred: "gender", args: { is: "male" } }] } });
    const res = matchBaziRules(table([r]), B, [], ALL);
    expect(res.hits).toEqual([]);
    expect(res.unevaluable).toEqual([]);
  });
  it("not 包住无法判定的条件仍无法判定（不会被翻成成立）", () => {
    const r = rule({ when: { not: { pred: "tomb", args: { ofTenGods: ["财"] } } } });
    const res = matchBaziRules(table([r]), B, [], ALL);
    expect(res.hits).toEqual([]);
    expect(res.unevaluable[0].reasonZh).toContain("土之墓库");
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
    expect(res.hits.map((h) => h.year)).toEqual([2037]);
  });
  it("luck 规则逐年判（同一步大运每年各一条）", () => {
    const r = rule({ scope: "luck", when: { pred: "tenGod", args: { tenGods: ["七杀"], positions: ["luck"], layers: ["stem"] } } });
    expect(matchBaziRules(table([r]), A, years, ALL).hits.map((h) => h.year)).toEqual([2036, 2037, 2038]);
  });
  it("逐年中无法判定的年份记进 unevaluable，其余年份照常", () => {
    const r = rule({ scope: "annual", when: { any: [{ pred: "relation", args: { types: ["sixClash"], external: "annual", a: { role: "yangRen" } } }, { pred: "char", args: { chars: ["辰"], positions: ["annual"] } }] } });
    const ys = [yearOf(B, 2036, "癸巳", "丙辰"), yearOf(B, 2037, "癸巳", "癸未")];
    const res = matchBaziRules(table([r]), B, ys, ALL);
    expect(res.hits.map((h) => h.year)).toEqual([2036]);
    expect(res.unevaluable[0].reasonZh).toMatch(/^2037 年/);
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
