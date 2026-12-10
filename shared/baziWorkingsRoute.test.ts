/**
 * 做功路线图与报告图表。夹具为自编四柱（虚构）：
 * E（男）丙寅 庚子 甲午 乙亥，日主甲：甲午自合（甲合午中己）、庚乙合、庚甲冲、寅午半合、子亥半会、子午冲、午亥暗合。
 * D（男）丙午 甲午 丙戌 甲午，日主丙：字面没有水，丙戌自合（丙合戌中辛）。合不论化：相合不化出别的五行。
 */
import { describe, expect, it } from "vitest";
import { chartOf } from "./baziRules/testChart";
import { buildNatalStructure } from "../server/services/baziDiagnosis/structure";
import { buildRouteNodes, buildWorkingsRoute, buildWorkingsRouteSvg, routeStructureEdges } from "./baziWorkingsRoute";
import { buildBranchForceSvg, buildHouseSvg, combinedFromStructure, elementPlacements, houseCounts, missingElements, placementCellZh } from "./baziReportCharts";

const E = { year: "丙寅", month: "庚子", day: "甲午", hour: "乙亥" };
const sE = buildNatalStructure(chartOf([E.year, E.month, E.day, E.hour]));
const D = { year: "丙午", month: "甲午", day: "丙戌", hour: "甲午" };
const sD = buildNatalStructure(chartOf([D.year, D.month, D.day, D.hour]));

const EDGE_GROUPS = ["hiddenCombine", "selfCombine", "stemCombine", "stemClash", "sixCombine", "tripleCombine", "arch", "directional", "punishment", "clash", "harm", "destruction"];
const expectedStructureEdges = (s: typeof sE) => s.groups.filter((g) => EDGE_GROUPS.includes(g.key)).reduce((n, g) => n + g.rows.filter((r) => !r.statusZh.includes("条件不成立")).length, 0);

const workings = {
  actions: [
    { actionZh: "生", comboZh: "子生甲", doZh: "靠山生你", gainZh: "得学问", flawZh: "子被午冲" },
    { actionZh: "生", comboZh: "甲生午", doZh: "你生本事", gainZh: "得手艺" },
    { actionZh: "生", comboZh: "甲生庚", doZh: "写错的生", gainZh: "—" }, // 木不生金：不画
    { actionZh: "克", comboZh: "庚克甲", doZh: "压力冲你", gainZh: "此路不得名分" },
  ],
};

describe("做功路线图", () => {
  const route = buildWorkingsRoute(E, sE, workings);
  const svg = buildWorkingsRouteSvg(E, sE, workings, { dayBg: "#123456" });

  it("八个节点：天干上排、地支下排，十神与所藏；日主深底反白", () => {
    expect(route.nodes).toHaveLength(8);
    expect(svg.match(/data-node="/g)).toHaveLength(8);
    const dm = route.nodes.filter((n) => n.isDayMaster);
    expect(dm.map((n) => n.id)).toEqual(["day-stem"]);
    expect(svg).toMatch(/<g data-node="day-stem" data-day-master="1"><rect [^>]*fill="#123456"/);
    const byId = Object.fromEntries(route.nodes.map((n) => [n.id, n]));
    expect(byId["month-stem"]!.roleZh).toBe("月干 · 七杀");
    expect(byId["hour-branch"]!.roleZh).toBe("时支 · 偏印");
    expect(byId["year-branch"]!.noteZh).toContain("禄");
    expect(byId["year-branch"]!.noteZh).toContain("藏甲丙戊");
  });

  it("关系线条数与原局结构表对得上（禄刃库只标在节点上）", () => {
    const structural = route.edges.filter((e) => e.source !== "workings" && e.source !== "guardian" && e.source !== "yinFood");
    expect(structural.length).toBe(expectedStructureEdges(sE));
    expect(routeStructureEdges(sE, buildRouteNodes(E, sE)).length).toBe(expectedStructureEdges(sE));
    expect(svg.match(/data-rel="/g)).toHaveLength(route.edges.length);
    expect(svg).toContain(`data-route-edges="${route.edges.length}"`);
    const labels = route.edges.map((e) => e.labelZh);
    // 合不论化：自合、天干五合的线上只写相合的字与十神，不写化出的五行
    expect(labels).toContain("甲午自合 · 身合财");
    expect(labels).toContain("庚乙合 · 杀合比劫");
    expect(labels.some((l) => /化[木火土金水]|合（[木火土金水]）/.test(l) && /自合|庚乙/.test(l))).toBe(false);
    expect(labels.some((l) => l.startsWith("午亥暗合"))).toBe(true);
  });

  it("生：按动作顺序编号、五行对不上的不画；克：红色虚线、标「此路不得」", () => {
    const sheng = route.edges.filter((e) => e.kind === "sheng");
    expect(sheng.map((e) => [e.nodes, e.labelZh])).toEqual([
      [["month-branch", "day-stem"], "① 印生身"],
      [["day-stem", "day-branch"], "② 身生伤官"],
    ]);
    const ke = route.edges.filter((e) => e.kind === "ke");
    expect(ke).toHaveLength(1);
    expect(ke[0]!.labelZh).toBe("庚克甲 · 此路不得");
    expect(svg).toContain('stroke-dasharray="5 4" marker-end="url(#bz-route-ar-ke)"');
  });

  it("模型没写生时，按原局相邻天干相生补画", () => {
    // E 的天干丙庚甲乙相邻都不相生：不补
    expect(buildWorkingsRoute(E, sE, null).edges.filter((e) => e.kind === "sheng")).toEqual([]);
    // D 的天干丙甲丙甲：甲生丙三处
    const r = buildWorkingsRoute(D, sD, null);
    expect(r.edges.filter((e) => e.kind === "sheng").map((e) => e.nodes)).toEqual([["month-stem", "year-stem"], ["month-stem", "day-stem"], ["hour-stem", "day-stem"]]);
  });

  it("标签互不重叠、都在画布内", () => {
    const rects = Array.from(svg.matchAll(/<g data-label="[^"]+"><rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="([\d.]+)"/g)).map((m) => m.slice(1).map(Number) as [number, number, number, number]);
    expect(rects.length).toBe(route.edges.length);
    for (const [x, y, w, h] of rects) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(760);
      expect(y).toBeGreaterThanOrEqual(0);
    }
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const [ax, ay, aw, ah] = rects[i]!;
      const [bx, by, bw, bh] = rects[j]!;
      expect(ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah).toBe(false);
    }
  });

  it("没有结构表（旧单）：只画八个节点与补画的生，不报错", () => {
    const old = buildWorkingsRouteSvg(E, undefined, undefined);
    expect(old.match(/data-node="/g)).toHaveLength(8);
    expect(old).not.toContain('data-rel="liuhe"');
  });

  it("自合的线上写十神说法：「丙戌自合 · 身合财」，不写化出的五行", () => {
    const r = buildWorkingsRoute(D, sD, null);
    expect(r.edges.map((e) => e.labelZh)).toContain("丙戌自合 · 身合财");
    expect(r.edges.some((e) => e.labelZh.includes("化水"))).toBe(false);
  });

  it("空亡不标在节点上（旧单存的结构表里还有这一组时也不标）", () => {
    const old = { groups: [...sE.groups, { key: "void", familyZh: "空亡", titleZh: "空亡", rows: [{ labelZh: "日空（甲午旬）辰巳", membersZh: "时支亥落空", sideZh: "家里", distanceZh: "—", statusZh: "落空" }] }] };
    const nodes = buildRouteNodes(E, old as typeof sE);
    expect(nodes.some((n) => (n.noteZh ?? "").includes("空亡"))).toBe(false);
    expect(buildWorkingsRouteSvg(E, old as typeof sE, null)).not.toContain("空亡");
  });

  it("旧单存的结构表（自合备注带五合的五行）照原样画，旧报告的图不变", () => {
    const legacy = { groups: sD.groups.map((g) => (g.key === "selfCombine" ? { ...g, rows: g.rows.map((r) => ({ ...r, noteZh: "五合属水" })) } : g)) };
    const r = buildWorkingsRoute(D, legacy as typeof sD, null);
    expect(r.edges.map((e) => e.labelZh)).toContain("丙戌自合 · 丙辛化水");
  });
});

describe("报告图表：五行落点、地支位置的力气、家外家里", () => {
  it("五行各落在哪：天干、地支本气、藏干逐字；缺的写无", () => {
    const p = elementPlacements(E);
    const earth = p.find((x) => x.element === "土")!;
    expect(earth.placesZh).toEqual(["寅里的戊", "午里的己"]);
    expect(earth.labelZh).toBe("土（钱）");
    expect(missingElements(E)).toEqual([]);
  });

  it("合不论化：字面没有水，盘里有丙戌自合也照写缺，图表里不出现化出的五行", () => {
    const comb = combinedFromStructure(sD);
    expect(comb).toEqual([]);
    const water = elementPlacements(D, comb).find((x) => x.element === "水")!;
    expect(water.count).toBe(0);
    expect(water.combinedZh).toEqual([]);
    expect(placementCellZh(water)).toBe("无（含藏干也没有）");
    expect(missingElements(D, comb)).toContain("水");
    expect(buildHouseSvg(D, {}, comb)).not.toContain("合化");
    expect(buildBranchForceSvg(D, sD)).not.toContain("合化出的五行");
  });

  it("旧单存的结构表仍能读出当时的写法（旧报告不变）", () => {
    const legacy = { groups: sD.groups.map((g) => (g.key === "selfCombine" ? { ...g, rows: g.rows.map((r) => (r.labelZh.startsWith("丙戌") ? { ...r, noteZh: "五合属水" } : r)) } : g)) };
    const comb = combinedFromStructure(legacy as typeof sD);
    expect(comb.map((c) => c.labelZh)).toContain("丙戌自合 · 丙辛化水");
    expect(missingElements(D, comb)).not.toContain("水");
  });

  it("地支位置的力气：月 50、时 48、年日各 1；月时只有半会时不写「两个旺点连在一起」（三会不增力）", () => {
    const svg = buildBranchForceSvg(E, sE);
    expect(Array.from(svg.matchAll(/data-weight="(\d+)"/g)).map((m) => Number(m[1]))).toEqual([1, 50, 1, 48]);
    expect(svg).not.toContain("半会");
    expect(svg).not.toContain("连在一起");
    expect(svg).toContain("年支、日支各约 1）。");
  });

  it("家外家里：天干 + 藏干逐字按十神类别计，日主不计", () => {
    const [out, inn] = houseCounts(E);
    expect(out!.counts).toEqual({ 官杀: 1, 印: 1, 比劫: 1, 食伤: 2, 财: 1 });
    expect(inn!.counts).toEqual({ 官杀: 0, 印: 1, 比劫: 2, 食伤: 1, 财: 1 });
    expect(inn!.itemsZh).not.toContain("日干甲");
    const svg = buildHouseSvg(E);
    expect(svg).toContain('data-side="outside" data-cat="食伤" data-n="2"');
  });
});
