/**
 * 天干虚实测试。
 *
 * 期望值来源（诚实标注）：
 * [V] 主体系定论：生我的字不算根、墓库藏干是实根、寅申巳亥中气是气根（主体系）。
 * [R] 根基表沿用 extras 现有默认（rootMode = course）。
 * [T] 外部做法 / 待确认的选项：rootScope、sittingSupportReal、填实与实根被冲。
 * 夹具为自编四柱。
 */
import { describe, expect, it } from "vitest";
import type { Branch, Stem } from "./constants";
import type { PositionedPillar } from "./relations";
import { classifyRoot, detectFillVirtual, detectVirtualStems } from "./xushi";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as Stem, branch: gz[1] as Branch });
const natal = (...gz: string[]) => ["year", "month", "day", "hour"].map((n, i) => P(n, gz[i]));
const status = (ps: PositionedPillar[], o = {}) => detectVirtualStems(ps, o).map((v) => `${v.stem}${v.status === "real" ? "实" : "虚"}`).join(" ");

describe("根的分类", () => {
  it("禄 / 本气 / 墓库藏干 / 根基表 [V][R]", () => {
    expect(classifyRoot("甲", "寅")?.rootClass).toBe("lu");
    // 1.7.0 起禄 = 同五行地支（羊刃在内、火土同宫；站长 2026-12-04 定案）：甲见卯、己见巳、戊见午都是禄
    expect(classifyRoot("甲", "卯")?.rootClass).toBe("lu");
    expect(classifyRoot("乙", "寅")?.rootClass).toBe("lu");
    expect(classifyRoot("甲", "辰")?.rootClass).toBe("storage");
    expect(classifyRoot("丙", "戌")?.rootClass).toBe("storage");
    expect(classifyRoot("己", "巳")?.rootClass).toBe("lu");
    expect(classifyRoot("戊", "午")?.rootClass).toBe("lu");
    expect(classifyRoot("戊", "巳")?.rootClass).toBe("lu");
    expect(classifyRoot("戊", "未")?.rootClass).toBe("benqi");
    expect(classifyRoot("己", "丑")).toBeNull(); // 1.7.0 起丑不做戊己的根
  });
  it("生我的字不算根：甲见子、丙见寅（默认根基表）无根 [V]", () => {
    expect(classifyRoot("甲", "子")).toBeNull();
    expect(classifyRoot("丙", "寅")).toBeNull();
  });
  it("rootMode = hiddenStems 时寅中丙、巳中庚、申中壬、亥中甲为气根，不计实 [V]", () => {
    for (const [s, b] of [["丙", "寅"], ["庚", "巳"], ["壬", "申"], ["甲", "亥"]] as Array<[Stem, Branch]>) {
      const c = classifyRoot(s, b, { rootMode: "hiddenStems" })!;
      expect([c.rootClass, c.real]).toEqual(["qi", false]);
    }
  });
});

describe("虚实", () => {
  it("满盘水：甲、丙、庚虚透，壬实", () => {
    expect(status(natal("甲子", "丙子", "壬子", "庚子"))).toBe("甲虚 丙虚 壬实 庚虚");
  });
  it("坐印不算实（默认）；sittingSupportReal 打开后算实 [T]", () => {
    const n = natal("甲子", "丙子", "壬子", "庚子");
    const a = detectVirtualStems(n)[0];
    expect([a.status, a.sittingSupport]).toEqual(["virtual", true]);
    expect(detectVirtualStems(n, { sittingSupportReal: true })[0].status).toBe("real");
  });
  it("墓库藏干作实根：甲辰为实", () => {
    const v = detectVirtualStems(natal("甲辰", "丙子", "壬子", "庚子"))[0];
    expect(v.status).toBe("real");
    expect(v.roots.map((r) => r.rootClass)).toEqual(["storage"]);
  });
  it("只有气根：hiddenStems 模式下 丙寅 只有寅中丙 → 虚透，qiRootOnly", () => {
    const v = detectVirtualStems(natal("壬子", "丙寅", "壬子", "庚子"), { rootMode: "hiddenStems" })[1];
    expect([v.status, v.qiRootOnly]).toEqual(["virtual", true]);
    expect(v.basis).toContain("气根");
  });
  it("rootScope：年甲根在时寅 —— all 实，reachable（隔两柱）与 sitting 虚 [T]", () => {
    const n = natal("甲子", "丙子", "壬子", "庚寅");
    expect(detectVirtualStems(n)[0].status).toBe("real");
    expect(detectVirtualStems(n, { rootScope: "reachable" })[0].status).toBe("virtual");
    expect(detectVirtualStems(n, { rootScope: "sitting" })[0].status).toBe("virtual");
    const r = detectVirtualStems(n)[0].roots[0];
    expect([r.branchPosition, r.distance]).toEqual(["hour", "gap2"]);
  });
});

describe("岁运填实与实根被冲 [T]", () => {
  const n = natal("甲子", "丙子", "壬子", "庚子");
  it("大运卯、流年寅：甲都得禄（1.7.0 起同五行都算禄）；大运辰：甲得实根（墓库藏干）；虚透之丙见寅不算（寅不是火根）", () => {
    const ev = detectFillVirtual(n, [P("luck", "乙卯"), P("annual", "戊寅")]);
    expect(ev.map((e) => `${e.stem}<${e.by.position}${e.by.char}:${e.via}`)).toEqual(["甲<luck卯:lu", "甲<annual寅:lu"]);
    const ev2 = detectFillVirtual(n, [P("luck", "壬辰")]);
    expect(ev2.filter((e) => e.stem === "甲").map((e) => `${e.via}/${e.rootClass}`)).toEqual(["realRoot/storage"]);
  });
  it("实干之唯一实根被冲：甲寅 见 申 → rootClashCandidate；多根之壬不列", () => {
    const ev = detectFillVirtual(natal("甲寅", "丙子", "壬子", "庚子"), [P("annual", "戊申")]);
    const c = ev.filter((e) => e.type === "rootClashCandidate");
    expect(c.map((e) => `${e.stem}:${e.clashedRoot?.branchPosition}${e.clashedRoot?.branch}`)).toEqual(["甲:year寅"]);
    // 庚得申禄（填实）
    expect(ev.some((e) => e.type === "fill" && e.stem === "庚" && e.via === "lu")).toBe(true);
  });
});
