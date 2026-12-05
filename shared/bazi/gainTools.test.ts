/**
 * 得财官的途径与例外（站长 2026-12-05 定案）。夹具为自编四柱（虚构，手排位置，只验识别）。
 */
import { describe, expect, it } from "vitest";
import type { Branch, Stem } from "./constants";
import { gainToolsOf, type GainTool, type GainToolsInput } from "./gainTools";

const chart = (...gz: string[]): GainToolsInput => {
  const [year, month, day, hour] = gz.map((g) => ({ stem: g[0] as Stem, branch: g[1] as Branch }));
  return { pillars: { year: year!, month: month!, day: day!, hour: hour! }, dayMaster: { stem: day!.stem } };
};
const tools = (...gz: string[]) => gainToolsOf(chart(...gz));
const one = (ts: GainTool[], way: string, by: string, to: string) => ts.find((t) => t.way === way && t.byZh.includes(by) && t.toZh.includes(to))!;

describe("得财官的途径：合", () => {
  it("天干五合：日主合财，隔一柱也算得；合不看力量，完整得到", () => {
    const t = one(tools("己巳", "丙寅", "甲午", "甲子"), "合", "日干甲", "年干己");
    expect(t).toMatchObject({ target: "wealth", holds: true, force: "不看力量", gainZh: "完整得到" });
    expect(t.noteZh).toContain("隔一柱，相合算得");
  });
  it("天干五合：隔两柱不算；比劫合财不是自己得", () => {
    // 甲子 丙寅 丙午 己丑：年干甲与时干己隔两柱，不列
    expect(tools("甲子", "丙寅", "丙午", "己丑").filter((t) => t.way === "合" && t.byZh.includes("年干甲"))).toEqual([]);
    // 己丑 甲戌 甲子 丙寅：月干甲（比肩）合年干己，财被别人合去
    const t = one(tools("己丑", "甲戌", "甲子", "丙寅"), "合", "月干甲", "年干己");
    expect(t).toMatchObject({ holds: false, gainZh: "得不到" });
    expect(t.noteZh).toContain("合的是比劫不是日主");
  });
  it("同柱自合、相邻地支暗合、相邻地支六合都算合", () => {
    const a = tools("壬申", "甲辰", "丁亥", "戊午");
    expect(one(a, "合", "日干丁", "日支亥中藏壬")).toMatchObject({ target: "officer", holds: true, gainZh: "完整得到" });
    expect(one(a, "合", "时支午", "日支亥").noteZh).toContain("午亥暗合");
    const b = tools("戊申", "丁巳", "庚申", "甲寅");
    expect(one(b, "合", "日支申", "月支巳").noteZh).toContain("申巳六合");
  });
});

describe("得财官的途径：生", () => {
  it("食伤生财：相连或同柱生到财；财在日时标「生到家中」", () => {
    const t = one(tools("壬子", "乙卯", "甲寅", "丙辰"), "生", "时干丙", "时支辰");
    expect(t).toMatchObject({ target: "wealth", holds: true, gainZh: "完整得到", flags: ["生到家中"] });
    // 财在年柱：不标
    expect(one(tools("己巳", "丙寅", "甲午", "甲子"), "生", "月干丙", "年干己").flags).toEqual([]);
  });
  it("官生印、印生身两步都相连，才算得官", () => {
    const t = one(tools("壬申", "甲辰", "丁亥", "戊午"), "生", "月干甲", "年干壬");
    expect(t).toMatchObject({ target: "officer", holds: true });
    expect(t.noteZh).toContain("两步都相连");
    // 壬申 戊辰 丁亥 甲午（手排位置）：印甲在时干、官壬在年干，官印不相连，不列
    expect(tools("壬申", "戊辰", "丁亥", "甲午").filter((x) => x.way === "生" && x.target === "officer")).toEqual([]);
  });
});

describe("得财官的途径：克", () => {
  it("以大克小：克得动，得一部分", () => {
    const t = one(tools("甲子", "丙寅", "甲戌", "乙亥"), "克", "日干甲", "日支戌");
    expect(t).toMatchObject({ target: "wealth", holds: true, force: "以大克小", gainZh: "得一部分" });
    expect(t.noteZh).toContain("力量越大得越多");
  });
  it("力量相当：费力，只得一部分（结构：日支与月支同党对时支之财）", () => {
    // 庚辰 己未 戊戌 壬子：土 52（月支未 50、年支辰 1、日支戌 1）对水 48（时支子）
    const ts = tools("庚辰", "己未", "戊戌", "壬子");
    const t = ts.find((x) => x.target === "wealth" && x.way === "克" && x.byZh.includes("日支戌"))!;
    expect(t).toMatchObject({ toZh: "时支子（正财）", holds: true, force: "力量相当", gainZh: "得一部分" });
    expect(t.noteZh).toContain("52 对 48");
    expect(t.noteZh).toContain("费力");
    expect(one(ts, "克", "日干戊", "时干壬")).toMatchObject({ holds: true, force: "力量相当" });
  });
  it("以小克大：克不动，强克招灾", () => {
    const t = one(tools("戊申", "丁巳", "庚申", "甲寅"), "克", "日干庚", "时干甲");
    expect(t).toMatchObject({ holds: false, force: "以小克大", gainZh: "得不到" });
    expect(t.noteZh).toContain("克不动，强克招灾");
  });
  it("食伤制官：相连才算，照比力量", () => {
    expect(one(tools("壬申", "甲辰", "丁亥", "戊午"), "克", "月支辰", "日支亥")).toMatchObject({ target: "officer", holds: true, force: "以大克小" });
  });
  it("外面的比劫来克财：是别人来分", () => {
    const t = one(tools("己丑", "甲戌", "甲子", "丙寅"), "克", "月干甲", "年干己");
    expect(t).toMatchObject({ holds: false, gainZh: "得不到" });
    expect(t.noteZh).toContain("别人来分");
  });
  it("隔柱的克不算：不列", () => {
    // 戊辰 丙寅 甲午 丁卯：日干甲与年干戊隔一柱
    expect(tools("戊辰", "丙寅", "甲午", "丁卯").filter((x) => x.way === "克" && x.byZh.includes("日干甲") && x.toZh.includes("年干戊"))).toEqual([]);
  });
});

describe("例外", () => {
  it("比劫只能克财，克不了官；官来克比劫是被克", () => {
    const t = one(tools("戊申", "丁巳", "庚申", "甲寅"), "克", "日干庚", "月干丁");
    expect(t).toMatchObject({ target: "officer", holds: false, gainZh: "得不到" });
    expect(t.noteZh).toContain("比劫只能克财，得官要用合");
    expect(t.noteZh).toContain("被克，得不到");
  });
  it("以禄、比劫去冲财：冲主奔波，得不到", () => {
    const t = tools("戊申", "丁巳", "庚申", "甲寅").find((x) => x.noteZh.includes("相冲"))!;
    expect(t).toMatchObject({ target: "wealth", byZh: "日支申（比肩）", holds: false, gainZh: "得不到" });
    expect(t.noteZh).toContain("冲主奔波，得不到");
  });
  it("穿也能得，收益减半", () => {
    const t = one(tools("庚申", "癸未", "壬子", "辛亥"), "穿", "日支子", "月支未");
    expect(t).toMatchObject({ target: "officer", holds: true, gainZh: "收益减半" });
  });
  it("食伤生财已生到家，同一个财再去克：标「已生到家再制合主辛苦」", () => {
    const t = one(tools("壬子", "乙卯", "甲寅", "丙辰"), "克", "日支寅", "时支辰");
    expect(t.holds).toBe(true);
    expect(t.flags).toContain("已生到家再制合主辛苦");
  });
  it("财官在年月、生它的字家里一个也没有：标「外面的强取易有纠纷」", () => {
    expect(one(tools("壬申", "甲辰", "丁亥", "戊午"), "合", "日干丁", "年干壬").flags).toContain("外面的强取易有纠纷");
    // 家里的财官不标
    expect(one(tools("壬申", "甲辰", "丁亥", "戊午"), "合", "时支午", "日支亥").flags).toEqual([]);
  });
});

describe("开库（沿用墓库状态与体用判断）", () => {
  it("体库力量大：体库开用库，是得", () => {
    const t = tools("乙卯", "癸未", "丁丑", "丙午").find((x) => x.way === "开库")!;
    expect(t).toMatchObject({ target: "wealth", byZh: "月支未（体库）", holds: true, force: "以大克小", gainZh: "完整得到" });
  });
  it("用库力量大：体库开不动，反受其制", () => {
    const t = tools("庚辰", "己未", "戊戌", "壬子").find((x) => x.way === "开库" && x.target === "officer")!;
    expect(t).toMatchObject({ byZh: "日支戌（体库）", holds: false, gainZh: "得不到" });
    expect(t.toZh).toContain("月支未");
    expect(t.noteZh).toContain("反受其制");
  });
  it("同是体库相刑不列", () => {
    // 甲寅 辛未 丙戌 甲午（手排位置）：日主丙，未（木库，印）与戌（火库，比劫）都是体库
    expect(tools("甲寅", "辛未", "丙戌", "甲午").filter((x) => x.way === "开库")).toEqual([]);
  });
});
