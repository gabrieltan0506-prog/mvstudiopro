/**
 * 原局「待」状态与岁运解除、以及 1.2.0 接入 chart / months / fromPillars 的测试。
 *
 * 期望值来源（诚实标注）：
 * [V] 主体系定论：隔两柱原局不作用（含「戊癸太远合不到」）。
 * [T] 外部通行做法（待确认）：待冲逢冲、待合逢合、墓逢冲刑、空逢填实或冲、虚逢填实、绝逢生。
 * [S] 自行推导：接入后的字段与直接调用检测函数一致。
 * 夹具为自编四柱。
 */
import { describe, expect, it } from "vitest";
import { ganzhiIndex, type Branch, type Stem } from "./constants";
import { buildBaziChart, getYearsContext } from "./chart";
import { buildBaziChartFromPillars } from "./fromPillars";
import { getMonthsContext } from "./months";
import {
  detectLayerStructure, detectPendingRelease, detectPendingStates, natalPillarsOf, type PendingChartLike,
} from "./pending";
import type { PositionedPillar } from "./relations";
import { tombStatesOf } from "./tombState";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as Stem, branch: gz[1] as Branch });
const NAMES = ["year", "month", "day", "hour"] as const;
/** 自编四柱 → 最小盘 */
function chartLike(gz: [string, string, string, string], structure?: object): PendingChartLike {
  const pillars = {} as Record<string, { stem: Stem; branch: Branch; index: number }>;
  NAMES.forEach((n, i) => { pillars[n] = { stem: gz[i][0] as Stem, branch: gz[i][1] as Branch, index: ganzhiIndex(gz[i][0] as Stem, gz[i][1] as Branch) }; });
  return {
    pillarNames: [...NAMES], pillars, dayMaster: { stem: gz[2][0] as Stem },
    input: structure ? { structure } : undefined,
  } as unknown as PendingChartLike;
}
const ids = (xs: Array<{ kind: string; target: { position: string; char: string } }>) => xs.map((x) => `${x.kind}:${x.target.position}${x.target.char}`);

describe("原局「待」状态", () => {
  // 年甲子 月己丑 日丙午 时庚寅：甲己合、子丑合（相邻）；子午冲（隔一）；甲庚冲（隔两柱，不作用）；
  // 日柱丙午旬空 寅卯 → 时寅空；庚坐寅为绝；rootScope = sitting 时 甲（坐子）、庚（坐寅）虚透
  const c = chartLike(["甲子", "己丑", "丙午", "庚寅"], { xushi: { rootScope: "sitting" } });
  const ps = detectPendingStates(c);
  it("combined / clashed / void / virtual / jue 逐条", () => {
    expect(ids(ps)).toEqual([
      "combined:year甲", "combined:month己",
      "combined:year子", "combined:month丑",
      "clashed:year子",
      "void:hour寅",
      "virtual:year甲",
      // 1.7.0 起丑不做戊己的根（站长 2026-12-04 定案）：己坐丑不再得根，rootScope = sitting 时虚透
      "virtual:month己",
      "virtual:hour庚",
      "jue:hour庚",
    ]);
    expect(ps.find((p) => p.kind === "clashed")!.partner).toEqual({ position: "day", kind: "branch", char: "午" });
    expect(ps.find((p) => p.kind === "jue")!.disputed).toBe(true);
  });
  it("隔两柱的甲庚冲不列 [V]", () => {
    expect(ps.some((p) => p.relation === "stemClash")).toBe(false);
  });
  it("默认 rootScope = all：庚有丑中辛（墓库藏干）为实根，不列 virtual", () => {
    expect(detectPendingStates(chartLike(["甲子", "己丑", "丙午", "庚寅"])).some((p) => p.kind === "virtual")).toBe(false);
  });
  it("voidBasis 加 year：年柱甲子旬空戌亥，无落空", () => {
    const p2 = detectPendingStates(chartLike(["甲子", "己丑", "丙午", "庚寅"]), { voidBasis: ["day", "year"] });
    expect(p2.filter((p) => p.kind === "void").map((p) => p.voidBasis)).toEqual(["day"]);
  });

  it("岁运解除：流年庚申 —— 冲合住的甲、冲空寅、庚得禄填实、绝逢扶（甲见申无根，不填实） [T]", () => {
    const rel = detectPendingRelease(c, [P("annual", "庚申")]);
    const s = rel.map((r) => `${r.kind}:${r.target.position}${r.target.char}<${r.by.char}:${r.relation}${r.hits ? `/${r.hits}` : ""}`);
    expect(s).toEqual([
      "combined:year甲<庚:stemClash/target",
      "combined:month己<庚:stemClash/partner",
      "void:hour寅<申:sixClash",
      "virtual:hour庚<申:lu",
      "jue:hour庚<庚:support",
      "jue:hour庚<申:support",
    ]);
  });
  it("岁运解除：流年丁未 —— 未冲丑（合住之丑逢冲）、未合午（相冲之一方逢合）、甲得未中乙（实根）、庚逢未土生", () => {
    const rel = detectPendingRelease(c, [P("annual", "丁未")]);
    const s = rel.map((r) => `${r.kind}:${r.target.position}${r.target.char}<${r.by.char}:${r.relation}${r.hits ? `/${r.hits}` : ""}`);
    expect(s).toEqual([
      "combined:year子<未:sixClash/partner",
      "combined:month丑<未:sixClash/target",
      "clashed:year子<未:sixCombine/partner",
      "virtual:year甲<未:realRoot",
      "virtual:month己<未:realRoot", // 1.7.0 起己坐丑虚透，流年未为其实根
      "jue:hour庚<未:generate",
    ]);
  });
  it("空逢填实：流年寅；流年自身不论空亡（只当填实）", () => {
    const rel = detectPendingRelease(c, [P("annual", "壬寅")]).filter((r) => r.kind === "void");
    expect(rel.map((r) => r.relation)).toEqual(["fill"]);
  });

  it("入墓只发生在墓上（1.4.0，主体系）：亥、子已出来 → 辰为库已开，不列 entombed", () => {
    const c2 = chartLike(["甲辰", "乙亥", "丙子", "丁酉"]);
    expect(detectPendingStates(c2).filter((p) => p.kind === "entombed")).toHaveLength(0);
  });
  it("入墓：辰为墓（原局无水）时同柱戊入辰；大运戌冲辰 → 解除", () => {
    const c4 = chartLike(["丁卯", "丙午", "戊辰", "丁巳"]);
    const ent = detectPendingStates(c4).filter((p) => p.kind === "entombed");
    expect(ent.map((p) => `${p.target.position}${p.target.char}@${p.partner!.position}${p.partner!.char}:${p.tombState}`)).toEqual(["day戊@day辰:idle"]);
    const rel = detectPendingRelease(c4, [P("luck", "戊戌")]).filter((r) => r.kind === "entombed");
    expect(rel.map((r) => `${r.by.position}${r.by.char}:${r.relation}`)).toEqual(["luck戌:sixClash"]);
  });
  it("所入之库在原局已开：不列 entombed", () => {
    const c3 = chartLike(["甲辰", "壬戌", "乙亥", "丁丑"]);
    expect(tombStatesOf(natalPillarsOf(c3)).find((t) => t.branch === "辰")!.state).toBe("opened");
    expect(detectPendingStates(c3).filter((p) => p.kind === "entombed" && p.partner!.char === "辰")).toHaveLength(0);
  });
});

describe("接入 chart / months / fromPillars [S]", () => {
  const input = { year: 1990, month: 5, day: 15, hour: 10, minute: 30, gender: "male" as const };
  const c = buildBaziChart(input);
  it("natal 新字段与直接计算一致；input.structure 为规范化默认值", () => {
    expect(c.engineVersion).toBe("bazi-engine/1.8.1");
    expect(c.input.structure!.relationProfile).toBe("mangpai");
    expect(c.input.structure!.archMode).toBe("anyTwo");
    expect(c.input.structure!.luckAnnualInteraction).toBe(false);
    expect(c.input.structure!.tomb.openRequiresForce).toBe("byPosition");
    expect(c.input.structure!.tomb.entryRule).toBe("whitelist");
    expect(c.natal.pending).toEqual(detectPendingStates(c));
    expect(c.natal.changsheng.starLuck).toHaveLength(4);
    expect(c.natal.virtualStems).toHaveLength(4);
    expect(JSON.parse(JSON.stringify(c))).toEqual(c);
  });
  it("relationProfile = mangpai 透传到 natal.relations 与流年关系", () => {
    const m = buildBaziChart({ ...input, structure: { relationProfile: "mangpai" } });
    expect(m.input.structure!.relationProfile).toBe("mangpai");
    const all = [...m.natal.relations.branches, ...getYearsContext(m, { fromYear: 2020, toYear: 2030 }).flatMap((y) => y.relations.branches)];
    expect(all.some((r) => r.type === "selfPunishment")).toBe(false);
  });
  it("YearContext：墓库分层 natal → luck → annual（大运层按当令一半）；解除只由大运、流年字引起", () => {
    for (const y of getYearsContext(c, { fromYear: 2020, toYear: 2035 })) {
      expect(y.tombStates.map((l) => l.layer)).toEqual(y.luck || y.luckAfterTransition ? ["natal", "luck", "annual"] : ["natal", "annual"]);
      for (const r of y.pendingRelease) expect(["luck", "annual"]).toContain(r.by.position);
      for (const f of y.fillVirtual) expect(["luck", "annual"]).toContain(f.by.position);
      const external = y.tombStates.length === 3
        ? [P("luck", (y.luckAfterTransition ?? y.luck)!.ganzhi), P("annual", y.annual.ganzhi)]
        : [P("annual", y.annual.ganzhi)];
      expect({ tombStates: y.tombStates, fillVirtual: y.fillVirtual, pendingRelease: y.pendingRelease }).toEqual(detectLayerStructure(c, external, external, y.luckParts));
    }
  });
  it("MonthContext：四层快照；解除只由流月引起", () => {
    for (const m of getMonthsContext(c, 2024)) {
      expect(m.tombStates[m.tombStates.length - 1].layer).toBe("monthFlow");
      for (const r of m.pendingRelease) expect(r.by.position).toBe("monthFlow");
      for (const f of m.fillVirtual) expect(f.by.position).toBe("monthFlow");
    }
  });
  it("四柱盘：natal 新字段与 buildBaziChart 一致", () => {
    const f = buildBaziChartFromPillars({
      pillars: { year: c.pillars.year.ganzhi, month: c.pillars.month.ganzhi, day: c.pillars.day.ganzhi, hour: c.pillars.hour.ganzhi },
      gender: "male", birthYear: 1990,
    });
    expect(f.natal).toEqual(c.natal);
    expect(f.input.structure).toEqual(c.input.structure);
  });
});
