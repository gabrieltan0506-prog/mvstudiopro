/**
 * 成文的两道程序校验（站长 2026-12-05）：跳柱的天干生克、把不成立的得财途径写成能得。夹具为自编四柱（虚构）。
 */
import { describe, expect, it } from "vitest";
import { chartOf } from "../../../shared/baziRules/testChart";
import { buildRelationIndex } from "./structure";
import { cleanRelationText, assertKnownRelations } from "./validate";
import { falseGainMentions, falseGainsOf, gainToolLinesZh, gainToolsFactsOf, stemHopMentions, stripWorkingSentences, type GainToolFact } from "./workingChecks";
import { acceptSourceGuard, defaultSourceGuardLeadZh, dropWorkingTalk, sourceGuardPayload, type SourceGuardRow } from "./sourceGuard";

// 年丙 月乙 日戊 时壬：乙生丙（年月相连）、乙克戊（月日相连）、戊克壬（日时相连）；丙与戊隔一柱、丙与壬隔两柱、乙与壬隔一柱
const STEMS = ["丙", "乙", "戊", "壬"];

describe("跳柱的天干生克", () => {
  it("相连的放行", () => {
    expect(stemHopMentions("乙生丙，名分化成文凭；乙紧挨着克戊；戊克壬，自己去拿钱。", STEMS)).toEqual([]);
  });
  it("隔柱的相生、相克、相制拦下；链式写法逐段查", () => {
    expect(stemHopMentions("丙生戊，读书得来的落到自己身上。", STEMS)).toEqual(["丙生戊"]);
    expect(stemHopMentions("壬水生乙木，财生官。", STEMS)).toEqual(["壬生乙"]);
    expect(stemHopMentions("壬来克丙，财坏印。", STEMS)).toEqual(["壬克丙"]);
    expect(stemHopMentions("壬生乙生丙生戊，一路相生。", STEMS)).toEqual(["壬生乙", "丙生戊"]);
  });
  it("隔柱相合不查（只查生、克、制）；有一个字不是原局天干的不查", () => {
    // 年丁 月甲 日壬 时己：丁壬隔一柱相合
    expect(stemHopMentions("年干丁和日干壬相合，丁合壬，合到就拿得到。", ["丁", "甲", "壬", "己"])).toEqual([]);
    expect(stemHopMentions("庚来克甲，辛来克乙。", STEMS)).toEqual([]);
  });
  it("说的是岁运来的字不查", () => {
    expect(stemHopMentions("2032 年壬来克丙，印受伤。", STEMS)).toEqual([]);
    expect(stemHopMentions("大运丙生戊，这步运有人扶。", STEMS)).toEqual([]);
    expect(stemHopMentions("流年壬克丙", STEMS)).toEqual([]);
  });
  it("同一个字在盘上有两处、其中一处相连的放行", () => {
    // 年戊 月丙 日戊 时壬：丙与两个戊都相连
    expect(stemHopMentions("丙生戊。", ["戊", "丙", "戊", "壬"])).toEqual([]);
  });
  it("按句剔掉，别的句子不动", () => {
    const r = stripWorkingSentences("乙生丙，名分化成文凭。丙生戊，文凭落到身上。钱要守。", { natalStems: STEMS });
    expect(r.textZh).toBe("乙生丙，名分化成文凭。钱要守。");
    expect(r.removed).toEqual(["丙生戊，文凭落到身上。"]);
  });
});

const tool = (over: Partial<GainToolFact>): GainToolFact => ({
  target: "wealth", way: "克", byZh: "日支戌", toZh: "时支子", holds: true, force: "力量相当", gainZh: "得一部分", noteZh: "费力", flags: [], ...over,
});

describe("得财得官的途径", () => {
  it("引擎没有这个函数、抛错或给坏行：返回空，不让整单失败；可注入", () => {
    const chart = chartOf(["丙戌", "乙未", "戊戌", "壬子"], "male");
    expect(gainToolsFactsOf(chart, () => { throw new Error("x"); })).toEqual([]);
    expect(gainToolsFactsOf(chart, () => [{ way: "克" }])).toEqual([]);
    expect(gainToolsFactsOf(chart, () => [tool({})])).toHaveLength(1);
    expect(Array.isArray(gainToolsFactsOf(chart))).toBe(true);
  });
  it("给模型的清单：成立的写得多少与力量，不成立的写明不成立，补充说明照带", () => {
    const lines = gainToolLinesZh([
      tool({}),
      tool({ way: "合", byZh: "日干戊", toZh: "月干癸", force: "不看力量", gainZh: "完整得到", noteZh: "合到就拿得到" }),
      tool({ target: "officer", byZh: "日干戊", toZh: "月干乙", holds: false, force: "判不了", gainZh: "得不到", noteZh: "比劫不能克官", flags: ["得官要用合"] }),
    ]);
    expect(lines[0]).toBe("得财 · 克：日支戌 → 时支子——成立，得一部分（力量相当）；费力");
    expect(lines[1]).toBe("得财 · 合：日干戊 → 月干癸——成立，完整得到；合到就拿得到");
    expect(lines[2]).toBe("得官 · 克：日干戊 → 月干乙——不成立，得不到；比劫不能克官；得官要用合");
  });
  it("把不成立的途径写成能得：拦下；写成得不到、或说岁运的不拦；另有同一对字成立的途径时不记", () => {
    const falses = falseGainsOf([tool({ target: "officer", byZh: "日干戊", toZh: "月干乙", holds: false, gainZh: "得不到" })]);
    expect(falses).toEqual([{ by: "戊", to: "乙", way: "克", target: "officer" }]);
    expect(falseGainMentions("戊土去克乙木，就能得官。", falses)).toEqual(["戊克乙得官"]);
    expect(falseGainMentions("戊克乙是得不到官的，得官要用合。", falses)).toEqual([]);
    expect(falseGainMentions("乙紧挨着管你，进单位、守规矩才有位子。", falses)).toEqual([]);
    expect(falseGainsOf([tool({ holds: false }), tool({ holds: true })])).toEqual([]);
    const r = stripWorkingSentences("戊去制乙就拿到位子。位子要靠合。", { falseGains: falses });
    expect(r.textZh).toBe("位子要靠合。");
  });
});

describe("接进成文校验", () => {
  // 丙戌 乙未 戊戌 壬子（自编）
  const chart = chartOf(["丙戌", "乙未", "戊戌", "壬子"], "male");
  const index = buildRelationIndex(chart, []);
  it("关系索引带上原局四个天干", () => {
    expect(index.natalStems).toEqual(["丙", "乙", "戊", "壬"]);
    expect(Array.isArray(index.falseGains)).toBe(true);
  });
  it("正文：跳柱的那一句被剔掉；整段只有跳柱的话则判写坏（带原因，交重写）", () => {
    expect(cleanRelationText("t", "名分紧挨着管你。丙生戊，文凭落到身上。", index)).toBe("名分紧挨着管你。");
    expect(() => cleanRelationText("workings.summaryZh", "丙生戊，印生身。", index)).toThrow(/隔柱的只论象/);
    expect(cleanRelationText("t", "乙生丙，官生印。", index)).toBe("乙生丙，官生印。");
  });
  it("依据栏：写了跳柱的生克直接判写坏", () => {
    expect(() => assertKnownRelations("basisZh", "壬生乙、乙生丙", index)).toThrow(/壬生乙/);
    expect(() => assertKnownRelations("basisZh", "乙生丙", index)).not.toThrow();
  });
});

describe("源头四档与「不是做功」", () => {
  const side = (state: "有" | "弱" | "藏" | "缺", charZh = "", whereZh = "", noteZh = "") => ({ state, charZh, whereZh, noteZh });
  const rows = [
    { key: "self", labelZh: "自身", char: "戊", positionZh: "日干", tenGodZh: "日主", source: side("弱", "年干丙", "年干", "隔柱，有源头，力量弱"), guard: side("缺"), effective: "源头弱" },
    { key: "wealth", labelZh: "财", char: "壬", positionZh: "时干", tenGodZh: "偏财", source: side("缺"), guard: side("缺"), effective: "都缺" },
    { key: "officer", labelZh: "官", char: "乙", positionZh: "月干", tenGodZh: "正官", source: side("缺"), guard: side("缺"), effective: "都缺" },
    { key: "seal", labelZh: "印", char: "丙", positionZh: "年干", tenGodZh: "偏印", source: side("有", "月干乙", "月干", ""), guard: side("有", "年支戌", "同柱", ""), effective: "都有效" },
  ] as unknown as SourceGuardRow[];
  it("给模型的行：隔柱的源头写「有源头，力量弱」；缺省引子点出来", () => {
    expect(sourceGuardPayload(rows)[0]!.sourceZh).toContain("隔柱，有源头，力量弱");
    expect(defaultSourceGuardLeadZh(rows)).toBe("印有源头、有护卫，是稳的；自身有源头，但隔着柱，力量弱；财、官源头、护卫都缺，要自己守。");
  });
  it("这一节的话里拿「做功」来说的分句去掉，别的不动；事实行里不出现「做功」", () => {
    expect(dropWorkingTalk("印有源头有护卫，但这不算做功，放心去用。")).toBe("印有源头有护卫，放心去用。");
    expect(dropWorkingTalk("财要自己守。")).toBe("财要自己守。");
    const sec = acceptSourceGuard(rows, { leadZh: "印是稳的，源头不算做功。", rows: rows.map((r) => ({ key: r.key, meaningZh: "有源头，力量弱，后劲有但不足；这不是做功。", yearsZh: "这几年安稳" })), closingZh: undefined })!;
    expect(JSON.stringify(sec)).not.toContain("做功");
    expect(sec.rows[0]!.source.state).toBe("弱");
    // 源头为「弱」不是「缺」：说「有源头」不算与事实相反
    expect(sec.rows[0]!.meaningZh).toContain("有源头，力量弱");
  });
});
