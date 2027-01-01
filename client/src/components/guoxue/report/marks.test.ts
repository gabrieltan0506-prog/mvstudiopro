import { describe, expect, it } from "vitest";
import { BAZI_MARK } from "@shared/baziDiagnosis";
import { elementBranchForce, elementForceCellZh } from "./elementForce";
import { baziGood, baziWarn, hasBaziMarks, hasWarnMark, markedSegments, markedSentences, parseBaziMarks, stripBaziMarks } from "./marks";
import { BAZI_NEUTRAL_TEMPLATE_ID, BAZI_PALETTES } from "./palettes";
import { buildSourceGuardSvg, clipZh, sourceGuardCellZh, sourceGuardEffectKind } from "./sourceGuardSvg";

const TOKENS = /〔\s*[/／]?\s*(?:亮|警)\s*〕/;

describe("亮点 / 警告记号", () => {
  it("记号常量与约定一致", () => {
    expect(BAZI_MARK).toEqual({ goodOpen: "〔亮〕", goodClose: "〔/亮〕", warnOpen: "〔警〕", warnClose: "〔/警〕" });
    expect(baziGood("好")).toBe("〔亮〕好〔/亮〕");
    expect(baziWarn("慎")).toBe("〔警〕慎〔/警〕");
  });
  it("成对：分成 普通 / 亮点 / 警告 三种段", () => {
    expect(parseBaziMarks("今年〔亮〕有进〔/亮〕，〔警〕要守〔/警〕。")).toEqual([
      { text: "今年", kind: null }, { text: "有进", kind: "good" }, { text: "，", kind: null }, { text: "要守", kind: "warn" }, { text: "。", kind: null },
    ]);
  });
  it("旧报告没有记号：原样一段；空文本没有段", () => {
    expect(parseBaziMarks("没有记号。〔注〕照常")).toEqual([{ text: "没有记号。〔注〕照常", kind: null }]);
    expect(parseBaziMarks("")).toEqual([]);
    expect(parseBaziMarks(undefined)).toEqual([]);
    expect(hasBaziMarks("没有记号〔注〕")).toBe(false);
    expect(hasBaziMarks("有〔警〕记号")).toBe(true);
  });
  it("不成对：起头没收尾、收尾没起头、交叉，都吞掉记号、不留痕", () => {
    for (const raw of ["甲〔亮〕乙丙", "甲〔/亮〕乙丙", "甲〔亮〕乙〔/警〕丙", "甲〔警〕乙〔亮〕丙〔/警〕丁〔/亮〕戊", "尾巴残片〔亮", "〔/〕空的〔〕", "/亮〕前面少了半边"]) {
      const text = parseBaziMarks(raw).map((x) => x.text).join("");
      expect(text, raw).not.toMatch(TOKENS);
      expect(text, raw).not.toMatch(/〔\s*[/／]?\s*(亮|警)?\s*$/);
      expect(stripBaziMarks(raw), raw).toBe(text);
    }
    expect(parseBaziMarks("甲〔亮〕乙丙")).toEqual([{ text: "甲乙丙", kind: null }]);
    // 交叉时先收尾的那一对成立，夹在里面没收尾的作废
    expect(parseBaziMarks("甲〔警〕乙〔亮〕丙〔/警〕丁〔/亮〕戊")).toEqual([{ text: "甲", kind: null }, { text: "乙丙", kind: "warn" }, { text: "丁戊", kind: null }]);
  });
  it("嵌套：里层优先，外层两头照旧", () => {
    expect(parseBaziMarks("〔亮〕甲〔警〕乙〔/警〕丙〔/亮〕")).toEqual([{ text: "甲", kind: "good" }, { text: "乙", kind: "warn" }, { text: "丙", kind: "good" }]);
    expect(parseBaziMarks("〔亮〕甲〔亮〕乙〔/亮〕丙〔/亮〕")).toEqual([{ text: "甲乙丙", kind: "good" }]);
  });
  it("容忍记号里的空白与全角斜杠", () => {
    expect(parseBaziMarks("〔 亮 〕好〔／亮〕")).toEqual([{ text: "好", kind: "good" }]);
  });
  it("去记号的纯文本", () => {
    expect(stripBaziMarks("〔亮〕庚金坐库〔/亮〕守成财")).toBe("庚金坐库守成财");
    expect(stripBaziMarks(null)).toBe("");
    expect(stripBaziMarks("原样")).toBe("原样");
  });
  it("重点句 keyZh：按去记号后的文字找，跨记号边界也能标；对不上不标", () => {
    expect(markedSegments("今年〔警〕钱要守〔/警〕，明年有进。", "钱要守，明年")).toEqual([
      { text: "今年", kind: null }, { text: "钱要守", kind: "warn", hl: true }, { text: "，明年", kind: null, hl: true }, { text: "有进。", kind: null },
    ]);
    expect(markedSegments("今年钱要守。", "对不上")).toEqual([{ text: "今年钱要守。", kind: null }]);
    expect(markedSegments("今年钱要守。", "〔亮〕钱要守〔/亮〕")).toEqual([{ text: "今年", kind: null }, { text: "钱要守", kind: null, hl: true }, { text: "。", kind: null }]);
  });
  it("按句切分：记号跨句时每句各自带上；没有句末标点算一句", () => {
    expect(markedSentences("今年〔警〕钱要守。明年〔/警〕有进。后年平")).toEqual([
      [{ text: "今年", kind: null }, { text: "钱要守。", kind: "warn" }],
      [{ text: "明年", kind: "warn" }, { text: "有进。", kind: null }],
      [{ text: "后年平", kind: null }],
    ]);
    expect(markedSentences("")).toEqual([]);
    const joined = markedSentences("他说：「先守。」再〔亮〕进〔/亮〕！").map((s) => s.map((x) => x.text).join(""));
    expect(joined).toEqual(["他说：「先守。」", "再进！"]);
  });
});

describe("化解指引的判定", () => {
  it("任意深度的字符串里有成对的警告记号才算；站长专属栏不算", () => {
    expect(hasWarnMark({ a: [{ textZh: "〔警〕同辈一到就被分〔/警〕" }] })).toBe(true);
    expect(hasWarnMark({ a: "〔亮〕财在家里〔/亮〕" })).toBe(false);
    expect(hasWarnMark("〔警〕半截")).toBe(false);
    expect(hasWarnMark({ adminOnlyZh: ["〔警〕只给站长〔/警〕"] })).toBe(false);
    expect(hasWarnMark(undefined)).toBe(false);
  });
});

describe("源头 · 护卫图", () => {
  const t = BAZI_PALETTES[BAZI_NEUTRAL_TEMPLATE_ID]!;
  const side = (state: "有" | "弱" | "藏" | "缺", charZh = "月干乙") => ({ state, charZh: state === "缺" ? "" : charZh, whereZh: "紧挨着生它", noteZh: "紧挨的没有" });
  const block = {
    leadZh: "",
    rows: [
      { key: "self" as const, labelZh: "自身", char: "庚", positionZh: "日主", tenGodZh: "日主", source: side("有"), guard: side("藏", "辰中癸水"), effective: "有源头" as const },
      { key: "wealth" as const, labelZh: "财", char: "乙", positionZh: "时干", tenGodZh: "正财", source: side("缺"), guard: side("缺"), effective: "都缺" as const },
    ],
  };
  it("藏干位置逐柱列明，长行也保留时支", () => {
    const guard = { ...side("有", "丁"), whereZh: "月干、年支寅藏丙、月支戌藏丁、日支寅藏丙、时支戌藏丁" };
    const svg = buildSourceGuardSvg({ leadZh: "", rows: [{ ...block.rows[0]!, guard }] }, t);
    expect(svg).toContain("时支戌藏丁");
    expect(svg).toContain("藏干，力量弱");
  });
  it("有＝实色实线箭头，藏＝虚线箭头，缺＝灰色虚框写「缺」、虚线不带箭头", () => {
    const svg = buildSourceGuardSvg(block, t);
    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg).toContain('data-bz-sg-rows="2"');
    expect((svg.match(/data-bz-sg-state="缺"/g) ?? []).length).toBe(2);
    expect(svg).toContain('data-bz-sg-state="有"');
    expect(svg).toContain('data-bz-sg-state="藏"');
    expect(svg).toContain(`fill="${t.secondary}"`);
    expect(svg).toContain('stroke-dasharray="6 4"');
    expect(svg).toContain('stroke-dasharray="5 4" marker-end=');
    expect((svg.match(/marker-end=/g) ?? []).length).toBe(2);
    expect(svg).toContain(">缺</text>");
    expect(svg).toContain("源头 · 谁生它");
    expect(svg).toContain("护卫 · 谁替它挡");
  });
  it("文字转义、记号不进图、太长的截断；没有行返回空串", () => {
    const svg = buildSourceGuardSvg({ leadZh: "", rows: [{ ...block.rows[0]!, source: { state: "有", charZh: "〔亮〕<乙>〔/亮〕", whereZh: "这是一句特别特别长的位置说明要被截断才放得下", noteZh: "" } }] }, t);
    expect(svg).toContain("&lt;乙&gt;");
    expect(svg).not.toMatch(TOKENS);
    expect(svg).toContain("…");
    expect(buildSourceGuardSvg({ leadZh: "", rows: [] }, t)).toBe("");
    expect(buildSourceGuardSvg(undefined, t)).toBe("");
    expect(clipZh("一二三四五", 3)).toBe("一二…");
  });
  it("表格用的小函数", () => {
    expect(sourceGuardCellZh({ ...side("藏", "丙、丁"), whereZh: "月支寅藏丙、日支戌藏丁" })).toBe("月支寅藏丙、日支戌藏丁（藏干，力量弱）");
    expect(sourceGuardCellZh({ ...side("有", "庚"), whereZh: "月干、月支戌藏辛" })).toBe("月干庚、月支戌藏辛（藏干，力量弱）");
    expect(sourceGuardCellZh(side("缺"))).toBe("缺");
    expect(sourceGuardCellZh(side("藏", "辰中癸水"))).toBe("辰中癸水（藏干，力量弱）");
    expect(sourceGuardCellZh(side("有"))).toBe("月干乙");
    expect(sourceGuardEffectKind("都有效")).toBe("good");
    expect(sourceGuardEffectKind("都缺")).toBe("warn");
    expect(sourceGuardEffectKind("藏而不显")).toBeNull();
    expect(sourceGuardEffectKind("源头弱")).toBeNull();
    expect(sourceGuardCellZh(side("弱", "年干壬"))).toBe("年干壬（隔柱，力量弱）");
  });
  it("弱＝隔柱的源头：浅色卡、浅色细实线箭头（不是虚线），卡上写「弱 · 隔柱」", () => {
    const svg = buildSourceGuardSvg({ leadZh: "", rows: [{ ...block.rows[0]!, source: side("弱", "年干壬"), guard: side("缺"), effective: "源头弱" as const }] }, t);
    expect(svg).toContain('data-bz-sg-state="弱"');
    expect(svg).toContain("弱 · 隔柱");
    expect(svg).toMatch(/<line data-bz-sg-link="弱"[^>]*stroke-width="1.1" marker-end=/);
    expect(svg).not.toMatch(/<line data-bz-sg-link="弱"[^>]*stroke-dasharray/);
  });
});

describe("五行力量（只算地支本位）", () => {
  // 虚构四柱：丙子 辛卯 庚辰 乙酉
  const f = elementBranchForce({ year: "丙子", month: "辛卯", day: "庚辰", hour: "乙酉" });
  it("月支 50、时支 48、年支 1、日支 1；天干不计分", () => {
    expect(f.map((x) => [x.element, x.weight])).toEqual([["木", 50], ["火", 0], ["土", 1], ["金", 48], ["水", 1]]);
    expect(f.reduce((a, x) => a + x.weight, 0)).toBe(100);
  });
  it("同一五行有几个地支时列明各自多少；只在天干、藏干的写不计分", () => {
    // 虚构四柱：甲辰 丁丑 己未 癸亥
    const g = elementBranchForce({ year: "甲辰", month: "丁丑", day: "己未", hour: "癸亥" });
    expect(elementForceCellZh(g.find((x) => x.element === "土"), true)).toBe("52（月支丑 50、年支辰 1、日支未 1）");
    expect(elementForceCellZh(g.find((x) => x.element === "水"), true)).toBe("时支亥 48");
    expect(elementForceCellZh(g.find((x) => x.element === "火"), true)).toBe("不计分（只在天干、藏干）");
    expect(elementForceCellZh(g.find((x) => x.element === "金"), false)).toBe("—");
  });
});
