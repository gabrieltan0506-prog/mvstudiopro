/**
 * 源头与护卫（站长 2026-12-05 定案）。夹具为自编四柱（虚构，手排位置，只验识别）。
 */
import { describe, expect, it } from "vitest";
import type { Branch, Stem } from "./constants";
import { sourceGuardOf, type SourceGuardInput } from "./sourceGuard";

const chart = (...gz: string[]): SourceGuardInput => {
  const [year, month, day, hour] = gz.map((g) => ({ stem: g[0] as Stem, branch: g[1] as Branch }));
  return { pillars: { year: year!, month: month!, day: day!, hour: hour! }, dayMaster: { stem: day!.stem } };
};
const row = (c: SourceGuardInput, key: string) => sourceGuardOf(c).find((r) => r.key === key)!;

describe("源头与护卫", () => {
  // 戊申 丁巳 庚申 甲寅：印戊有源头（月干丁）有护卫（同柱申金）；官丁源头隔柱（时干甲，弱）、护卫只在藏干里（不算）；自身源头隔柱（年干戊，弱）、护卫只在藏干里（不算）；财两样都缺
  const A = chart("戊申", "丁巳", "庚申", "甲寅");
  it("四行顺序固定：自身、财、官、印；本字与位置", () => {
    const rs = sourceGuardOf(A);
    expect(rs.map((r) => r.key)).toEqual(["self", "wealth", "officer", "seal"]);
    expect(rs.map((r) => `${r.labelZh}${r.char}${r.positionZh}`)).toEqual(["自身庚日干", "财甲时干", "官丁月干", "印戊年干"]);
    expect(rs.map((r) => r.tenGodZh)).toEqual(["日主", "偏财", "正官", "偏印"]);
  });
  it("相连的天干、同柱地支本气算「有」", () => {
    const seal = row(A, "seal");
    expect(seal.source).toMatchObject({ state: "有", charZh: "丁", whereZh: "月干" });
    expect(seal.guard).toMatchObject({ state: "有", charZh: "申", whereZh: "同柱年支" });
    expect(seal.effective).toBe("都有效");
  });
  it("源头一侧：隔柱的记「弱」（隔柱，有源头，力量弱）；与同柱藏干并存时取弱，说明里两样都提", () => {
    const self = row(A, "self");
    expect(self.source).toMatchObject({ state: "弱", charZh: "戊", whereZh: "年干" });
    expect(self.source.noteZh).toContain("隔柱，有源头，力量弱");
    expect(self.source.noteZh).toContain("同柱另藏戊");
    expect(self.effective).toBe("源头弱");
    const o = row(A, "officer");
    expect(o.source).toMatchObject({ state: "弱", charZh: "甲", whereZh: "时干" });
    expect(o.effective).toBe("源头弱");
  });
  it("源头一侧：只有同柱藏干（非本气）时记「藏」；说明里不出现「做功」", () => {
    // 丁巳 丙午 庚申 丁亥（手排位置）：土不透，各支本气里也没有土，只有日支申中藏戊
    const self = row(chart("丁巳", "丙午", "庚申", "丁亥"), "self");
    expect(self.source).toMatchObject({ state: "藏", charZh: "戊", whereZh: "同柱日支申中" });
    expect(self.source.noteZh).toContain("有源头，藏而不透");
    expect(self.effective).toBe("藏而不显");
    for (const r of [...sourceGuardOf(A), ...sourceGuardOf(chart("丁巳", "丙午", "庚申", "丁亥"))]) {
      expect(r.source.noteZh + r.guard.noteZh).not.toContain("做功");
    }
  });
  it("邻柱的地支不算相连：记弱，说明写「邻柱地支，不相连」", () => {
    // 戊辰 丁卯 庚子 甲寅：财甲（时干）的水只在日支子（邻柱地支）
    const w = row(chart("戊辰", "丁卯", "庚子", "甲寅"), "wealth");
    expect(w.source).toMatchObject({ state: "弱", charZh: "子", whereZh: "日支" });
    expect(w.source.noteZh).toContain("邻柱地支，不相连，有源头，力量弱");
  });
  it("四行合看（印都有效、官源头弱护卫缺、自身源头弱护卫缺、财都缺）", () => {
    const rs = sourceGuardOf(A);
    expect(rs.map((r) => `${r.key}:${r.source.state}/${r.guard.state}/${r.effective}`)).toEqual([
      "self:弱/缺/源头弱", "wealth:缺/缺/都缺", "officer:弱/缺/源头弱", "seal:有/有/都有效",
    ]);
  });
  it("护卫一侧：本字是天干时，同柱藏干不算护卫，记缺并写明（站长 2026-12-05）", () => {
    const self = row(A, "self");
    expect(self.guard).toMatchObject({ state: "缺", charZh: "" });
    expect(self.guard.noteZh).toBe("护卫缺：同柱藏壬，不透，不算护卫");
  });
  it("隔柱的不算：财甲的水不在相连处，寅中藏丙不透不算护卫，两样都缺", () => {
    const w = row(A, "wealth");
    expect([w.source.state, w.guard.state, w.effective]).toEqual(["缺", "缺", "都缺"]);
    expect(w.source.noteZh).toContain("源头缺");
    expect(w.guard.noteZh).toContain("同柱藏丙，不透，不算护卫");
  });
  it("被护的对象不反过来当护卫：丁生戊，戊不算丁的护卫；巳中藏戊不透也不算，护卫缺", () => {
    const o = row(A, "officer");
    expect(o.guard).toMatchObject({ state: "缺", charZh: "" });
    expect(o.guard.noteZh).toContain("同柱藏戊，不透，不算护卫");
    expect(o.guard.noteZh).toContain("年干戊是丁护着的对象");
    expect(o.effective).toBe("源头弱");
  });
  it("被护的对象挡住且别处也没有时，护卫记缺并说明原因", () => {
    // 戊辰 丁卯 庚子 甲寅：丁坐卯，卯中无土，年干戊是丁护着的对象
    const o = row(chart("戊辰", "丁卯", "庚子", "甲寅"), "officer");
    expect(o.guard.state).toBe("缺");
    expect(o.guard.noteZh).toContain("年干戊是丁护着的对象");
  });
  it("隔柱天干与本字五合：只在说明里注「隔柱相合，合得」，不改有 / 缺", () => {
    // 壬申 甲辰 丁亥 戊午：日干丁与年干壬隔一柱相合
    const B = chart("壬申", "甲辰", "丁亥", "戊午");
    const self = row(B, "self");
    expect(self.source).toMatchObject({ state: "有", charZh: "甲", whereZh: "月干" });
    expect(self.source.noteZh).toContain("年干壬与丁隔柱相合，合得");
    expect(self.guard).toMatchObject({ state: "有", charZh: "戊", whereZh: "时干" });
    const officer = row(B, "officer");
    expect(officer.char).toBe("壬");
    expect(officer.source).toMatchObject({ state: "有", charZh: "申", whereZh: "同柱年支" });
    expect(officer.source.noteZh).toContain("日干丁与壬隔柱相合，合得");
  });
  it("多个透干取离日主近的（同样近取月干）；不透取地支本气（先日支）；再没有则为空", () => {
    // 庚寅 庚辰 甲午 辛未：官杀庚（年、月）辛（时），月干与时干同样近取月干
    expect(row(chart("庚寅", "庚辰", "甲午", "辛未"), "officer")).toMatchObject({ char: "庚", positionZh: "月干" });
    // 甲寅 丙寅 甲午 丙寅：财（土）不透，地支本气也没有 → 空
    const none = row(chart("甲寅", "丙寅", "甲午", "丙寅"), "wealth");
    expect(none).toMatchObject({ char: "", positionZh: "", effective: "都缺" });
    expect([none.source.state, none.guard.state]).toEqual(["缺", "缺"]);
    // 甲寅 丙寅 甲戌 丙寅：财不透，取日支戌（本气戊）；地支为本字时只认同柱天干
    const br = row(chart("甲寅", "丙寅", "甲戌", "丙寅"), "wealth");
    expect(br).toMatchObject({ char: "戌", positionZh: "日支", tenGodZh: "偏财" });
    // 地支为本字：同柱天干才算有；邻柱的天干丙记弱，同柱另藏丁
    expect(br.source).toMatchObject({ state: "弱", charZh: "丙" });
    expect(br.source.noteZh).toContain("同柱另藏丁");
    // 本字是地支时，它自己的藏干可记「藏」：只保它自己被克时不被制绝
    expect(br.guard).toMatchObject({ state: "藏", charZh: "辛" });
    expect(br.guard.noteZh).toContain("自己藏着辛");
    expect(br.guard.noteZh).toContain("被克时制不绝");
    // 甲寅 丙寅 丙戌 甲午：财（金）不透、本气也没有；食伤土在日支，印甲在时干（月干丙不是印）
    expect(row(chart("甲寅", "丙寅", "丙戌", "甲午"), "seal")).toMatchObject({ char: "甲", positionZh: "时干" });
  });
});
