import { describe, expect, it } from "vitest";
import { buildBaziMatchInstructions, buildBaziMatchPayload } from "./prompts";
import { acceptBaziMatchOutput, dropUnsourcedSentences, buildBaziMatchSourceIndex } from "./validate";
import { FAKE_RULES, fakeFacts, goodOutput } from "./testFixtures";

function check(relationship: "dating" | "married", mutate: (o: ReturnType<typeof goodOutput>) => void) {
  const facts = fakeFacts(relationship);
  const payload = buildBaziMatchPayload(facts, FAKE_RULES);
  const out = goodOutput(relationship);
  mutate(out);
  return () => acceptBaziMatchOutput(out, facts, payload);
}

describe("合婚成文校验", () => {
  it("合规输出通过（未婚、已婚）", () => {
    expect(check("dating", () => {})().output.adjust).toHaveLength(2);
    expect(check("married", () => {})().droppedSentences).toEqual([]);
  });

  it.each([
    ["中等婚", "互补合婚这一条需要努力经营，算是中等婚。"],
    ["过不长", "互补合婚这一条需要努力经营，不然过不长。"],
    ["下等", "互补合婚这一条需要努力经营，不算下等。"],
  ])("等级词「%s」判写坏", (_w, textZh) => {
    expect(check("dating", (o) => { o.aura[1]!.textZh = textZh; })).toThrow("等级");
  });

  it("等级与 facts 不符判写坏", () => {
    expect(check("dating", (o) => { o.aura[1]!.textZh = "互补合婚这一条是上等婚，处得来。"; })).toThrow("不得写成");
    expect(check("dating", (o) => { o.aura[0]!.textZh = "两人喜的都是金。"; })).toThrow("上等婚");
  });

  it.each(["较", "必", "一定", "背书", "外遇", "第三者", "出轨", "暧昧", "婚外情", "外面有人", "桃花", "老师", "课程", "第 26 课"])("禁用词「%s」判写坏", (w) => {
    expect(check("dating", (o) => { o.adjust[0] = `这件事${w}要多说。`; })).toThrow();
  });

  it("地支方位合局写成增力、成势判写坏；只是提到也整句剔除；成文输入不带这类结构行", () => {
    expect(check("dating", (o) => { o.tenGods.frictionZh = "两人凑成三会，财就成势了。"; })).toThrow("方位合局");
    expect(check("dating", (o) => { o.tenGods.frictionZh = "半会之后火更旺。"; })).toThrow("方位合局");
    const r = check("dating", (o) => { o.tenGods.frictionZh = "两人都爱拿主意。月支和日支有半会。"; })();
    expect(r.output.tenGods.frictionZh).toBe("两人都爱拿主意。");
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
    expect(check("married", (o) => { o.adjust[0] = "两人保持一点距离感，谁也离不开谁。"; })().output.adjust[0]).toContain("距离");
    expect(check("married", (o) => { o.adjust[0] = "两人异性缘好，要多注意。"; })).toThrow("人缘佳");
  });

  it("模型名、繁体、套话判写坏", () => {
    expect(check("dating", (o) => { o.adjust[0] = "这是 GLM 写的。"; })).toThrow("技术名词");
    expect(check("dating", (o) => { o.adjust[0] = "這個時候兩人要多說話。"; })).toThrow("繁体");
    expect(check("dating", (o) => { o.adjust[0] = "综上所述，两人要多沟通。"; })).toThrow("文风");
  });

  it("输入之外的年份、干支关系按句剔除；剔空判写坏", () => {
    const r = check("dating", (o) => { o.timingZh = "2028 年两边挨得近。2035 年也有机会。"; })();
    expect(r.output.timingZh).toBe("2028 年两边挨得近。");
    expect(r.droppedSentences.join()).toContain("2035");
    const r2 = check("dating", (o) => { o.tenGods.frictionZh = "两人都爱拿主意。子午相冲，容易吵。"; })();
    expect(r2.output.tenGods.frictionZh).toBe("两人都爱拿主意。");
    expect(check("dating", (o) => { o.timingZh = "2040 年会定下来。"; })).toThrow("没有依据");
  });

  it("两盘上有的字、输入里有的关系保留", () => {
    const facts = fakeFacts("dating");
    const idx = buildBaziMatchSourceIndex(facts, buildBaziMatchPayload(facts, FAKE_RULES));
    expect(dropUnsourcedSentences("子丑相合，属相上处得来。", idx).dropped).toEqual([]);
  });

  it("硬配不评等级（grade=null）：不写等级词，写了判写坏", () => {
    const facts = fakeFacts("dating");
    expect(facts.aura[2]!.grade).toBeNull();
    expect(buildBaziMatchPayload(facts, FAKE_RULES).aura[2]!.gradeZh).toBeNull();
    expect(check("dating", () => {})().output.aura[2]!.textZh).not.toContain("需要努力经营");
    expect(check("dating", (o) => { o.aura[2]!.textZh = "硬配这一条需要努力经营。"; })).toThrow("不评等级");
    expect(check("dating", (o) => { o.aura[2]!.textZh = "硬配这一条是上等婚。"; })).toThrow("不评等级");
  });

  it("资料档十神留空的栏（如花钱方式）不进成文输入、也不让资料档整份不可用", () => {
    const facts = fakeFacts("dating");
    facts.charts.a.tenGods.list = ["正官", "七杀", "比肩"];
    const texts = buildBaziMatchPayload(facts, FAKE_RULES).charts.a.tenGods.texts;
    expect(texts).toEqual([
      { tenGod: "正官", personality: "占位：性格栏三" },
      { tenGod: "七杀" },
      { tenGod: "比肩", personality: "占位：性格栏", spending: "占位：花钱栏", expression: "占位：表达栏" },
    ]);
  });

  it("aura 必须与输入一一对应", () => {
    expect(check("dating", (o) => { o.aura = o.aura.slice(0, 2); })).toThrow("一一对应");
  });

  it("撰稿指令只写结构与规矩：不带资料档文字，已婚指令写明只写怎么调", () => {
    const ins = buildBaziMatchInstructions("married");
    expect(ins).not.toContain("占位");
    expect(ins).toContain("只写怎么调、注意哪几年");
    expect(buildBaziMatchInstructions("dating")).toContain("异性缘好");
    const payload = buildBaziMatchPayload(fakeFacts("married"), FAKE_RULES);
    expect(JSON.stringify(payload)).toContain("占位：留心年份");
    expect(JSON.stringify(payload)).not.toContain("占位：同步");
  });
});
