import { describe, expect, it } from "vitest";
import { BAZI_MATCH_REPORT_SECTIONS, BAZI_MATCH_REPORT_SECTION_TITLE_ZH, baziMatchOverallGrade } from "../../../shared/baziMatch";
import { BAZI_MATCH_HARSH_PHRASES, BAZI_MATCH_METHOD_NAMES, buildBaziMatchInstructions, buildBaziMatchPayload } from "./prompts";
import { acceptBaziMatchOutput, assembleBaziMatchReport, buildBaziMatchSourceIndex, dropUnsourcedSentences, normalizeStoredBaziMatchReport } from "./validate";
import { FAKE_RULES, fakeFacts, goodOutput } from "./testFixtures";

function check(relationship: "dating" | "married", mutate: (o: ReturnType<typeof goodOutput>) => void, facts = fakeFacts(relationship)) {
  const payload = buildBaziMatchPayload(facts, FAKE_RULES);
  const out = goodOutput(relationship);
  mutate(out);
  return () => acceptBaziMatchOutput(out, facts, payload);
}

/** 报告里给用户看的全部文字（标题 + 正文） */
function visibleText(report: ReturnType<typeof assembleBaziMatchReport>): string {
  const pts = [...report.fits.points, ...report.complements.points, ...report.cautions.points].flatMap((p) => [p.headZh, p.textZh, "doZh" in p ? p.doZh : ""]);
  return [report.gradeZh, report.conclusion.titleZh, report.conclusion.textZh, report.charts.titleZh, report.fits.titleZh, report.complements.titleZh, report.cautions.titleZh, report.timing.titleZh, report.timing.textZh, ...pts].join("\n");
}
const count = (s: string, w: string) => s.split(w).length - 1;

describe("合婚成文校验（单一结论版式）", () => {
  it("合规输出通过（未婚、已婚）", () => {
    expect(check("dating", () => {})().output.cautions).toHaveLength(2);
    expect(check("married", () => {})().droppedSentences).toEqual([]);
  });

  it("总等级：三条里任一条不到上等就是需要努力经营；不评等级的那条不计", () => {
    expect(baziMatchOverallGrade([{ grade: "top" }, { grade: "top" }, { grade: null }])).toBe("top");
    expect(baziMatchOverallGrade([{ grade: "top" }, { grade: "effort" }, { grade: null }])).toBe("effort");
    expect(baziMatchOverallGrade([{ grade: "top" }, { grade: "top" }, { grade: "effort" }])).toBe("effort");
    const payload = buildBaziMatchPayload(fakeFacts("dating"), FAKE_RULES);
    expect(payload.overallGradeZh).toBe("需要努力经营");
    // 输入里不再逐条给等级
    expect(JSON.stringify(payload.aura)).not.toMatch(/上等婚|需要努力经营/);
    expect(payload.aura.map((a) => a.status)).toEqual(["fits", "needsWork", "none"]);
  });

  it("结论必须照总等级写，且只写一次；写成另一个等级判写坏", () => {
    expect(check("dating", (o) => { o.conclusionZh = "两人合得来，底子好。"; })).toThrow("必须照输入写出结论");
    expect(check("dating", (o) => { o.conclusionZh = "两人合得来。结论是上等婚。"; })).toThrow("不得写成");
    expect(check("dating", (o) => { o.conclusionZh = "结论是需要努力经营。还是需要努力经营。"; })).toThrow("只写一次");
    const facts = fakeFacts("dating");
    facts.aura[1] = { ...facts.aura[1]!, grade: "top", holds: true, hintKey: "complement.top" };
    expect(check("dating", (o) => { o.conclusionZh = "两人合得来，底子好。所以这一段的结论是上等婚。"; }, facts)().output.conclusionZh).toContain("上等婚");
  });

  it("结论以外任何地方写等级词判写坏（全篇只有一个结论）", () => {
    expect(check("dating", (o) => { o.fits[0]!.textZh = "这一点是上等婚。"; })).toThrow("不得写等级");
    expect(check("dating", (o) => { o.cautions[0]!.doZh = "做到了就不用努力经营，否则需要努力经营。"; })).toThrow("不得写等级");
    expect(check("dating", (o) => { o.timingZh = "2028 年定下来是上等婚。"; })).toThrow("不得写等级");
  });

  it.each([...BAZI_MATCH_METHOD_NAMES, ...BAZI_MATCH_HARSH_PHRASES])("方法名称「%s」判写坏", (w) => {
    expect(check("dating", (o) => { o.fits[0]!.textZh = `从${w}来看，两人处得来。`; })).toThrow();
    expect(check("dating", (o) => { o.cautions[0]!.headZh = `${w}要留心`; })).toThrow();
  });

  it.each([
    ["中等婚", "两人合得来，算是中等婚。"],
    ["过不长", "两人要多商量，不然过不长。"],
    ["下等", "两人要多商量，免得变成下等。"],
  ])("等级词「%s」判写坏", (_w, textZh) => {
    expect(check("dating", (o) => { o.fits[1]!.textZh = textZh; })).toThrow("等级");
  });

  it.each(["较", "必", "一定", "背书", "不算", "外遇", "第三者", "出轨", "暧昧", "婚外情", "外面有人", "桃花", "老师", "课程", "第 26 课"])("禁用词「%s」判写坏", (w) => {
    expect(check("dating", (o) => { o.cautions[1]!.doZh = `这件事${w}要多说。`; })).toThrow();
  });

  it("地支方位合局写成增力、成势判写坏；只是提到也整句剔除；成文输入不带这类结构行", () => {
    expect(check("dating", (o) => { o.cautions[1]!.textZh = "两人凑成三会，财就成势了。"; })).toThrow("方位合局");
    const r = check("dating", (o) => { o.cautions[1]!.textZh = "两人都爱拿主意。月支和日支有半会。"; })();
    expect(r.output.cautions[1]!.textZh).toBe("两人都爱拿主意。");
    const facts = fakeFacts("dating");
    facts.charts.a.structure.relationsZh = ["三会 / 半会：寅卯半会（木）｜月支寅 · 日支卯", "六合：卯戌合（火）｜月支卯 · 时支戌"];
    const payload = buildBaziMatchPayload(facts, FAKE_RULES);
    expect(payload.charts.a.relationsZh).toEqual(["六合：卯戌合（火）｜月支卯 · 时支戌"]);
    const all = JSON.stringify(payload) + buildBaziMatchInstructions("dating") + buildBaziMatchInstructions("married");
    expect(all).not.toMatch(/三会|半会|三會|半會/);
  });

  it("已婚不得写离、分手（「距离」「离不开」不算）", () => {
    for (const s of ["这几年容易离。", "再这样下去会分手。", "有人准备离。", "这两年最好分居。"]) {
      expect(check("married", (o) => { o.timingZh = `2029 年要多留心。${s}`; })).toThrow("已婚");
    }
    expect(check("married", (o) => { o.cautions[0]!.doZh = "两人保持一点距离感，谁也离不开谁。"; })().output.cautions[0]!.doZh).toContain("距离");
    expect(check("married", (o) => { o.cautions[0]!.doZh = "两人异性缘好，要多注意。"; })).toThrow("人缘佳");
  });

  it("模型名、繁体、套话判写坏", () => {
    expect(check("dating", (o) => { o.cautions[0]!.doZh = "这是 GLM 写的。"; })).toThrow("技术名词");
    expect(check("dating", (o) => { o.cautions[0]!.doZh = "這個時候兩人要多說話。"; })).toThrow("繁体");
    expect(check("dating", (o) => { o.cautions[0]!.doZh = "综上所述，两人要多沟通。"; })).toThrow("文风");
  });

  it("输入之外的年份、干支关系按句剔除；剔空判写坏", () => {
    const r = check("dating", (o) => { o.timingZh = "2028 年两边挨得近。2035 年也有机会。"; })();
    expect(r.output.timingZh).toBe("2028 年两边挨得近。");
    expect(r.droppedSentences.join()).toContain("2035");
    const r2 = check("dating", (o) => { o.cautions[1]!.textZh = "两人都爱拿主意。子午相冲，容易吵。"; })();
    expect(r2.output.cautions[1]!.textZh).toBe("两人都爱拿主意。");
    expect(check("dating", (o) => { o.timingZh = "2040 年会定下来。"; })).toThrow("没有依据");
  });

  it("两盘上有的字、输入里有的关系保留", () => {
    const facts = fakeFacts("dating");
    const idx = buildBaziMatchSourceIndex(facts, buildBaziMatchPayload(facts, FAKE_RULES));
    expect(dropUnsourcedSentences("子丑相合，属相上处得来。", idx).dropped).toEqual([]);
  });

  it("结构：合适的点、要注意的至少一条；要注意的每条带怎么做", () => {
    expect(check("dating", (o) => { o.fits = []; })).toThrow("结构");
    expect(check("dating", (o) => { o.cautions = []; })).toThrow("结构");
    expect(check("dating", (o) => { (o.cautions[0] as { doZh?: string }).doZh = ""; })).toThrow("结构");
    expect(check("dating", (o) => { o.complements = []; })().output.complements).toEqual([]);
  });

  it("资料档十神留空的栏（如花钱方式）不进成文输入", () => {
    const facts = fakeFacts("dating");
    facts.charts.a.tenGods.list = ["正官", "七杀", "比肩"];
    const texts = buildBaziMatchPayload(facts, FAKE_RULES).charts.a.tenGods.texts;
    expect(texts).toEqual([
      { tenGod: "正官", personality: "占位：性格栏三" },
      { tenGod: "七杀" },
      { tenGod: "比肩", personality: "占位：性格栏", spending: "占位：花钱栏", expression: "占位：表达栏" },
    ]);
  });

  it("撰稿指令：只出一个结论、点名不得出现方法名称、要白话；输出要求里不出现方法名称；不带资料档文字", () => {
    for (const rel of ["dating", "married"] as const) {
      const ins = buildBaziMatchInstructions(rel);
      expect(ins).not.toContain("占位");
      expect(ins).toContain("全篇只出一个结论");
      expect(ins).toContain("白话");
      for (const w of BAZI_MATCH_METHOD_NAMES) expect(ins).toContain(`「${w}」`);
      const outputSpec = ins.slice(ins.indexOf("【输出】"));
      for (const w of BAZI_MATCH_METHOD_NAMES) expect(outputSpec).not.toContain(w);
    }
    expect(buildBaziMatchInstructions("married")).toContain("只写怎么调、注意哪几年");
    expect(buildBaziMatchInstructions("dating")).toContain("异性缘好");
    const payload = buildBaziMatchPayload(fakeFacts("married"), FAKE_RULES);
    expect(JSON.stringify(payload)).toContain("占位：留心年份");
    expect(JSON.stringify(payload)).not.toContain("占位：同步");
    // 成文输入里也不带方法名称（内部字段名 useGod 等保留）
    expect(JSON.stringify(payload)).not.toMatch(/用神合婚|互补合婚|硬配|民间/);
  });
});

describe("组装报告（单一结论版式）", () => {
  for (const rel of ["dating", "married"] as const) {
    const facts = fakeFacts(rel);
    const { output } = check(rel, () => {})();
    const report = assembleBaziMatchReport(facts, output);
    const text = visibleText(report);
    it(`${rel}：章节顺序 结论 → 合适的点 → 互补的点 → 要注意的 → 最后一节`, () => {
      expect(BAZI_MATCH_REPORT_SECTIONS.map((k) => report[k].titleZh)).toEqual(
        ["结论", "合适的点", "互补的点", "要注意的", rel === "dating" ? "什么时候定下来" : "哪几年要多留心"],
      );
      expect(Object.keys(report).filter((k) => (BAZI_MATCH_REPORT_SECTIONS as readonly string[]).includes(k))).toEqual([...BAZI_MATCH_REPORT_SECTIONS]);
      expect(BAZI_MATCH_REPORT_SECTION_TITLE_ZH.timing).toBe("什么时候定下来");
    });
    it(`${rel}：全篇只有一个等级（结论里一次），不出现方法名称与民间说法`, () => {
      expect(report.gradeZh).toBe("需要努力经营");
      expect(count(report.conclusion.textZh, "需要努力经营")).toBe(1);
      expect(count(text.replace(report.gradeZh, ""), "需要努力经营") + count(text, "上等婚")).toBe(1);
      for (const w of [...BAZI_MATCH_METHOD_NAMES, ...BAZI_MATCH_HARSH_PHRASES]) expect(text).not.toContain(w);
      expect(report).not.toHaveProperty("folk");
      expect(report).not.toHaveProperty("aura");
    });
  }
});

describe("旧版存档读出时转成单一结论版式", () => {
  const legacy = {
    relationship: "dating" as const,
    startYear: 2027,
    charts: { titleZh: "两张盘", a: fakeFacts().charts.a.pillars, b: fakeFacts().charts.b.pillars, namesZh: { a: "甲方（男）", b: "乙方（女）" } },
    aura: {
      titleZh: "气场合不合",
      items: [
        { rule: "useGod", titleZh: "用神合婚", gradeZh: "上等婚", holds: true, textZh: "用神合婚这一条是上等婚。两人需要的都是金。" },
        { rule: "complement", titleZh: "互补合婚", gradeZh: "需要努力经营", holds: false, textZh: "互补合婚这一条需要努力经营。旺弱没有对上，要多商量。" },
        { rule: "hardMatch", titleZh: "硬配", gradeZh: null, holds: false, textZh: "两人都没有克对方的结构。平常多让一步。" },
      ],
    },
    tenGods: { titleZh: "三观与个性", personalityZh: "一个稳当。", spendingZh: "", expressionZh: "", complementZh: "", frictionZh: "两人都爱拿主意。" },
    timing: { titleZh: "婚期是否同步", mode: "dating" as const, years: [2028], detail: fakeFacts().timing, textZh: "2028 年挨得近。" },
    adjust: { titleZh: "要磨合的地方与怎么调", itemsZh: ["有分歧先停一停。"] },
    folk: { titleZh: "民间说法", noteZh: "仅供参考，不计入结论", items: [] },
  };
  const r = normalizeStoredBaziMatchReport(legacy as never);
  it("新版原样返回", () => {
    const fresh = assembleBaziMatchReport(fakeFacts(), check("dating", () => {})().output);
    expect(normalizeStoredBaziMatchReport(fresh)).toBe(fresh);
  });
  it("一个总等级、新章节、去掉方法名称与民间说法", () => {
    expect(r).toMatchObject({ layout: "single", grade: "effort", gradeZh: "需要努力经营" });
    expect(BAZI_MATCH_REPORT_SECTIONS.map((k) => r[k].titleZh)).toEqual(["结论", "合适的点", "互补的点", "要注意的", "什么时候定下来"]);
    const text = visibleText(r);
    for (const w of [...BAZI_MATCH_METHOD_NAMES, ...BAZI_MATCH_HARSH_PHRASES]) expect(text).not.toContain(w);
    expect(count(text.replace(r.gradeZh, ""), "需要努力经营") + count(text, "上等婚")).toBe(1);
    expect(r).not.toHaveProperty("folk");
    expect(r.fits.points.map((p) => p.textZh)).toContain("两人需要的都是金。");
    expect(r.cautions.points.at(-1)!.doZh).toBe("有分歧先停一停。");
  });
});
