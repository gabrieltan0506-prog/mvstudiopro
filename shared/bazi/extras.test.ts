/**
 * 暗合、自合、伏吟 / 反吟、天干根基、透干 测试。
 *
 * 期望值来源（诚实标注）：
 * [C] 主体系资料表：「暗合自合破」页（暗合四组、自合九柱）、「天干根基」页（按五行的根基表）。
 *     主体系资料中出现过的练习盘只取其四柱干支作输入，期望值按主体系资料表手算（主体系资料本身没有书面答案）。
 * [S] 自行推导：由 constants.HIDDEN_STEMS 与天干五合独立重算，与实现的查表互相印证。
 * [T] 主体系资料未写、按通行说法的部分（伏吟、反吟、透干、按藏干推的根），按选项分别覆盖。
 */
import { describe, expect, it } from "vitest";
import { BRANCHES, HIDDEN_STEMS, STEMS, STEM_ELEMENT, ganzhiFromIndex, type Branch, type Stem } from "./constants";
import { buildBaziChart, getYearsContext, type BaziChart } from "./chart";
import {
  DEFAULT_EXTRAS_OPTIONS, HIDDEN_COMBINES_COURSE, ROOT_TABLE_COURSE, SELF_COMBINES_COURSE,
  detectExtras, detectExtrasWithExternal, detectFanyin, detectFuyin, detectHiddenCombines, detectRevealed,
  detectRoots, detectSelfCombines, hiddenStemCombinesBetween, rootBranchesOf, rootOf, selfCombineOf,
} from "./extras";
import type { PositionedPillar } from "./relations";

const NAMES = ["year", "month", "day", "hour"] as const;
/** 四柱字符串 → 带位置的柱 */
const natal = (...gz: string[]): PositionedPillar[] =>
  gz.map((g, i) => ({ position: NAMES[i], stem: g[0] as Stem, branch: g[1] as Branch }));
const P = (position: string, g: string): PositionedPillar => ({ position, stem: g[0] as Stem, branch: g[1] as Branch });
const pos = (r: { members: Array<{ position: string }> }) => r.members.map((m) => m.position).join("-");
const COMBINE_DIFF5 = (a: Stem, b: Stem) => Math.abs(STEMS.indexOf(a) - STEMS.indexOf(b)) === 5;

describe("暗合", () => {
  it("主体系资料四组 [C]：午亥 子巳 寅丑 卯申，各组的藏干五合 [S]", () => {
    expect(HIDDEN_COMBINES_COURSE.map(([a, b]) => a + b)).toEqual(["午亥", "子巳", "寅丑", "卯申"]);
    const fmt = (x: Branch, y: Branch) => hiddenStemCombinesBetween(x, y).map((p) => `${p.a.stem}${p.b.stem}${p.element}`);
    expect(fmt("午", "亥")).toEqual(["丁壬木", "己甲土"]);
    expect(fmt("子", "巳")).toEqual(["癸戊火"]);
    expect(fmt("寅", "丑")).toEqual(["甲己土", "丙辛水", "戊癸火"]);
    expect(fmt("卯", "申")).toEqual(["乙庚金"]);
  });

  it("藏干五合对与“序号差 5”公式一致：144 个有序对穷举 [S]", () => {
    for (const x of BRANCHES) for (const y of BRANCHES) {
      const expected: string[] = [];
      for (const a of HIDDEN_STEMS[x]) for (const b of HIDDEN_STEMS[y]) if (COMBINE_DIFF5(a, b)) expected.push(a + b);
      expect(hiddenStemCombinesBetween(x, y).map((p) => p.a.stem + p.b.stem)).toEqual(expected);
    }
  });

  it("默认（course）只列主体系资料四组，顺序无关", () => {
    for (const [a, b] of HIDDEN_COMBINES_COURSE) {
      for (const [x, y] of [[a, b], [b, a]] as const) {
        const r = detectHiddenCombines([P("a", "甲" + x), P("b", "甲" + y)].map((p) => ({ ...p, stem: "甲" as Stem })));
        expect(r).toHaveLength(1);
        expect(r[0].inCourseTable).toBe(true);
        expect(r[0].members.map((m) => m.char)).toEqual([x, y]);
      }
    }
    // 子戌 藏干 癸戊 相合，但不在主体系资料表
    expect(detectHiddenCombines([P("a", "甲子"), P("b", "甲戌")])).toEqual([]);
  });

  it("hiddenStems 模式：凡藏干相合皆列，主体系资料四组 inCourseTable = true，其余 false [S]", () => {
    let listed = 0, other = 0;
    for (let i = 0; i < 12; i++) for (let j = i; j < 12; j++) {
      const r = detectHiddenCombines([
        { position: "a", stem: "甲", branch: BRANCHES[i] }, { position: "b", stem: "甲", branch: BRANCHES[j] },
      ], "hiddenStems");
      const any = HIDDEN_STEMS[BRANCHES[i]].some((a) => HIDDEN_STEMS[BRANCHES[j]].some((b) => COMBINE_DIFF5(a, b)));
      expect(r.length).toBe(any ? 1 : 0);
      if (r[0]?.inCourseTable) listed++;
      else if (r[0]) other++;
    }
    expect(listed).toBe(4);
    expect(other).toBeGreaterThan(0);
    const zx = detectHiddenCombines([P("a", "甲子"), P("b", "甲戌")], "hiddenStems");
    expect(zx[0].stemPairs.map((p) => p.a.stem + p.b.stem)).toEqual(["癸戊"]);
    // 辰辰：两辰中 戊、癸 交叉相合
    expect(detectHiddenCombines([P("a", "甲辰"), P("b", "丙辰")], "hiddenStems")).toHaveLength(1);
  });

  it("主体系资料「暗合聯系」盘 己亥 丁卯 辛卯 丙申：卯申暗合两处（月-时、日-时）[C]", () => {
    const r = detectHiddenCombines(natal("己亥", "丁卯", "辛卯", "丙申"));
    expect(r.map(pos)).toEqual(["month-hour", "day-hour"]);
    expect(r.every((x) => x.members.map((m) => m.char).join("") === "卯申")).toBe(true);
  });

  it("主体系资料练习盘 丙子 庚子 癸巳 丁巳：子巳暗合四处 [C]", () => {
    const r = detectHiddenCombines(natal("丙子", "庚子", "癸巳", "丁巳"));
    expect(r.map(pos)).toEqual(["year-day", "year-hour", "month-day", "month-hour"]);
  });

  it("主体系资料练习盘 癸酉 乙卯 戊申 壬戌（问卯申合）：月-日 卯申暗合 [C]", () => {
    expect(detectHiddenCombines(natal("癸酉", "乙卯", "戊申", "壬戌")).map(pos)).toEqual(["month-day"]);
  });
});

describe("自合", () => {
  it("主体系资料九柱 [C]，每柱都能由藏干推出 [S]", () => {
    expect(SELF_COMBINES_COURSE).toEqual(["甲午", "丙戌", "丁亥", "戊子", "己亥", "辛巳", "壬午", "壬戌", "癸巳"]);
    const fmt = (gz: string) => {
      const r = selfCombineOf(gz[0] as Stem, gz[1] as Branch)!;
      return `${gz}:${r.hiddenStem}${r.role}${r.element}`;
    };
    expect(SELF_COMBINES_COURSE.map(fmt)).toEqual([
      "甲午:己中气土", "丙戌:辛中气水", "丁亥:壬本气木", "戊子:癸本气火", "己亥:甲中气土",
      "辛巳:丙本气水", "壬午:丁本气木", "壬戌:丁余气木", "癸巳:戊中气火",
    ]);
  });

  it("六十甲子穷举：按藏干推共 12 柱 = 主体系资料九柱 + 乙巳 戊辰 庚辰 [S]", () => {
    const derived: string[] = [];
    for (let i = 0; i < 60; i++) {
      const { stem, branch } = ganzhiFromIndex(i);
      const expectHit = HIDDEN_STEMS[branch].some((h) => COMBINE_DIFF5(stem, h));
      expect(!!selfCombineOf(stem, branch)).toBe(expectHit);
      if (expectHit) derived.push(stem + branch);
    }
    expect(derived).toHaveLength(12);
    expect(derived.filter((g) => !SELF_COMBINES_COURSE.includes(g)).sort()).toEqual(["乙巳", "庚辰", "戊辰"].sort());
    expect(SELF_COMBINES_COURSE.every((g) => derived.includes(g))).toBe(true);
  });

  it("course 模式不认 乙巳 戊辰 庚辰；hiddenStems 模式认且标 inCourseTable = false", () => {
    const ps = natal("乙巳", "戊辰", "庚辰", "壬午");
    expect(detectSelfCombines(ps).map((s) => s.ganzhi)).toEqual(["壬午"]);
    const all = detectSelfCombines(ps, "hiddenStems");
    expect(all.map((s) => [s.ganzhi, s.inCourseTable])).toEqual([
      ["乙巳", false], ["戊辰", false], ["庚辰", false], ["壬午", true],
    ]);
  });

  it("主体系资料练习「己亥自合如何理解？」盘 辛未 己亥 己亥 己巳：月、日两柱自合 [C]", () => {
    const r = detectSelfCombines(natal("辛未", "己亥", "己亥", "己巳"));
    expect(r.map((s) => [s.position, s.ganzhi, s.hiddenStem])).toEqual([["month", "己亥", "甲"], ["day", "己亥", "甲"]]);
  });

  it("主体系资料练习盘 癸酉 壬戌 壬午 癸卯：壬戌（月）、壬午（日）自合 [C]", () => {
    expect(detectSelfCombines(natal("癸酉", "壬戌", "壬午", "癸卯")).map((s) => s.position)).toEqual(["month", "day"]);
  });
});

describe("伏吟", () => {
  it("整柱 / 天干 / 地支 三种范围，整柱不重复列单干单支 [T]", () => {
    const r = detectFuyin(natal("辛未", "己亥", "己亥", "己巳"));
    expect(r.map((x) => [pos(x), x.scope, x.members[0].char])).toEqual([
      ["month-day", "pillar", "己亥"],
      ["month-hour", "stem", "己"],
      ["day-hour", "stem", "己"],
    ]);
    expect(r[0].scopeName).toBe("整柱");
    const b = detectFuyin([P("a", "甲子"), P("b", "丙子")]);
    expect(b.map((x) => [x.scope, x.scopeName, x.members[1].char, x.pillars.join("")])).toEqual([["branch", "地支", "子", "甲子丙子"]]);
    expect(detectFuyin([P("a", "甲子"), P("b", "乙丑")])).toEqual([]);
  });
});

describe("反吟", () => {
  it("天克地冲（默认）与天冲地冲两种取法 [T]", () => {
    const pair = (a: string, b: string, m?: "control" | "clash") =>
      detectFanyin([P("a", a), P("b", b)], m).map((x) => `${x.scope}${x.stemRelation ? ":" + x.stemRelation : ""}`);
    expect(pair("甲子", "庚午")).toEqual(["pillar:clash"]);
    expect(pair("甲子", "庚午", "clash")).toEqual(["pillar:clash"]);
    expect(pair("戊子", "甲午")).toEqual(["pillar:control"]); // 甲克戊、子午冲
    expect(pair("戊子", "甲午", "clash")).toEqual(["branch"]);
    expect(pair("甲子", "庚子")).toEqual(["stem"]);
    expect(pair("甲子", "甲午")).toEqual(["branch"]);
    expect(pair("戊子", "己丑")).toEqual([]);
    expect(pair("甲子", "戊子")).toEqual([]); // 单干相克（非四冲）不单列
  });

  it("主体系资料练习盘 辛未 己亥 己亥 己巳（巳亥否相冲）：月-时、日-时 地支反吟 [C][T]", () => {
    const r = detectFanyin(natal("辛未", "己亥", "己亥", "己巳"));
    expect(r.map((x) => [pos(x), x.scope])).toEqual([["month-hour", "branch"], ["day-hour", "branch"]]);
  });

  it("天干反吟 / 整柱反吟 穷举计数：60×60 有序对 [S]", () => {
    let pillar = 0, stem = 0, branch = 0;
    for (let i = 0; i < 60; i++) for (let j = 0; j < 60; j++) {
      const a = ganzhiFromIndex(i), b = ganzhiFromIndex(j);
      for (const x of detectFanyin([{ position: "a", ...a }, { position: "b", ...b }], "clash")) {
        if (x.scope === "pillar") pillar++; else if (x.scope === "stem") stem++; else branch++;
      }
    }
    // 天冲地冲：四冲 8 个有序干对 × 每对干下六冲配对 6 个（阴阳同性才能成柱）
    expect(pillar).toBe(8 * 6);
    // 每个有序干冲对：两干各配 6 支，共 36 组支对，减去六冲 6 组 = 30
    expect(stem).toBe(8 * 30);
    // 地支六冲有序对 12 个，每对各配 5×5 干组合，减去四冲 = 25 − (天干四冲对中同阴阳者)
    expect(branch + pillar).toBe(12 * 25);
  });
});

describe("天干根基", () => {
  it("主体系资料根基表 [C]：五行 → 地支", () => {
    expect(ROOT_TABLE_COURSE).toEqual({
      // 1.7.0 起丑不做戊己的根（站长 2026-12-04 定案）
      木: ["寅", "卯", "辰", "未"], 火: ["巳", "午", "未", "戌"], 土: ["未", "戌", "辰", "巳", "午"],
      金: ["申", "酉", "丑", "戌"], 水: ["亥", "子", "辰", "丑"],
    });
    for (const s of STEMS) {
      const course = rootBranchesOf(s).map((r) => r.branch);
      expect([...course].sort()).toEqual([...ROOT_TABLE_COURSE[STEM_ELEMENT[s]]].sort());
    }
  });

  it("主体系资料表每一项都有同五行藏干；按藏干推比主体系资料多出 亥(木) 寅(火) 寅申丑(土) 巳(金) 申(水) [S]", () => {
    const extra: Record<string, string[]> = {};
    for (const s of ["甲", "丙", "戊", "庚", "壬"] as Stem[]) {
      const el = STEM_ELEMENT[s];
      const derived = BRANCHES.filter((b) => HIDDEN_STEMS[b].some((h) => STEM_ELEMENT[h] === el));
      expect(rootBranchesOf(s, { rootMode: "hiddenStems" }).map((r) => r.branch)).toEqual(derived);
      for (const b of ROOT_TABLE_COURSE[el]) expect(derived).toContain(b);
      extra[el] = derived.filter((b) => !ROOT_TABLE_COURSE[el].includes(b));
    }
    expect(extra).toEqual({ 木: ["亥"], 火: ["寅"], 土: ["丑", "寅", "申"], 金: ["巳"], 水: ["申"] });
  });

  it("丑不做戊己的根（站长 2026-12-04 定案）；其他干在丑上的根不变", () => {
    expect(rootOf("戊", "丑")).toBeNull();
    expect(rootOf("己", "丑")).toBeNull();
    expect(rootOf("辛", "丑")?.kinds).toEqual(["余气", "墓库"]);
    expect(rootOf("癸", "丑")?.kinds).toEqual(["中气", "墓库"]);
    // 未戌辰巳午仍是戊己之根
    for (const b of ["未", "戌", "辰", "巳", "午"] as Branch[]) expect(rootOf("己", b)).not.toBeNull();
    // hiddenStems 模式按藏干推，丑中己土仍算根（只有 course 根基表去掉丑）
    expect(rootOf("己", "丑", { rootMode: "hiddenStems" })?.role).toBe("本气");
  });

  it("根的类型：本气 / 中气 / 余气 / 禄 / 刃 / 墓库 [C][T]", () => {
    const k = (s: Stem, b: Branch, o = {}) => rootOf(s, b, o)?.kinds;
    expect(k("甲", "寅")).toEqual(["本气", "禄"]);
    // 1.7.0 起禄 = 同五行地支，羊刃也算禄（站长 2026-12-04 定案）；course 档只认通行禄
    expect(k("甲", "卯")).toEqual(["本气", "禄", "刃"]);
    expect(k("甲", "卯", { luMode: "course" })).toEqual(["本气", "刃"]);
    expect(k("己", "巳")).toEqual(["中气", "禄", "刃"]); // 火土同宫：己见巳为禄，也是刃
    expect(rootOf("甲", "卯")!.sameStem).toBe(false);
    expect(k("甲", "辰")).toEqual(["中气", "墓库"]);
    expect(k("甲", "未")).toEqual(["余气", "墓库"]);
    expect(rootOf("甲", "未")!.isTombOfElement).toBe(true);
    expect(k("乙", "辰")).toEqual(["中气", "墓库"]); // 阴干刃默认 backward：乙刃在寅，不在辰
    expect(k("乙", "辰", { yinRenMode: "forward" })).toEqual(["中气", "刃", "墓库"]);
    expect(k("乙", "辰", { yinRenMode: "none" })).toEqual(["中气", "墓库"]);
    expect(k("戊", "辰")).toEqual(["本气"]);
    expect(rootOf("戊", "辰")!.isTombOfElement).toBe(true);
    expect(rootOf("戊", "辰", { earthTomb: "戌" })!.isTombOfElement).toBe(false);
    expect(k("戊", "巳")).toEqual(["中气", "禄"]);
    expect(k("己", "午")).toEqual(["中气", "禄"]);
    expect(k("丁", "戌")).toEqual(["余气", "墓库"]);
    expect(k("辛", "丑")).toEqual(["余气", "墓库"]);
    expect(k("癸", "子")).toEqual(["本气", "禄"]);
    expect(rootOf("丙", "寅")).toBeNull();
    expect(k("丙", "寅", { rootMode: "hiddenStems" })).toEqual(["中气"]);
  });

  it("主体系资料练习盘 壬申 甲辰 癸亥 乙卯：申不为壬癸之根（主体系资料表），按藏干推则为根 [C]", () => {
    const ps = natal("壬申", "甲辰", "癸亥", "乙卯");
    const show = (rs: ReturnType<typeof detectRoots>) =>
      Object.fromEntries(rs.map((r) => [r.position + r.stem, r.roots.map((x) => x.branchPosition)]));
    expect(show(detectRoots(ps))).toEqual({
      year壬: ["month", "day"], month甲: ["month", "hour"], day癸: ["month", "day"], hour乙: ["month", "hour"],
    });
    expect(show(detectRoots(ps, { rootMode: "hiddenStems" }))).toEqual({
      year壬: ["year", "month", "day"], month甲: ["month", "day", "hour"], day癸: ["year", "month", "day"], hour乙: ["month", "day", "hour"],
    });
    const yr = detectRoots(ps)[0];
    expect(yr.roots.find((r) => r.branchPosition === "day")!.kinds).toEqual(["本气", "禄"]);
    expect(yr.roots.find((r) => r.branchPosition === "month")!.samePillar).toBe(false);
  });

  it("主体系资料练习盘 甲子 丙寅 丁丑 甲辰：丙丁在主体系资料表下无根 [C]", () => {
    const rs = detectRoots(natal("甲子", "丙寅", "丁丑", "甲辰"));
    expect(rs.map((r) => [r.stem, r.hasRoot])).toEqual([["甲", true], ["丙", false], ["丁", false], ["甲", true]]);
    expect(detectRoots(natal("甲子", "丙寅", "丁丑", "甲辰"), { rootMode: "hiddenStems" })[1].roots.map((r) => r.branchPosition)).toEqual(["month"]);
  });
});

describe("火根在戌：卯戌合添火标记（1.6.0，主体系，负责人确认）", () => {
  it("卯弱：日干丙根于月戌，标 combineBoost fireBoost；非火干不标；卯旺不标；比不出来标 pending", () => {
    const rs = detectRoots(natal("癸卯", "壬戌", "丙辰", "甲午"));
    const bing = rs.find((r) => r.position === "day")!;
    expect(bing.roots.find((r) => r.branchPosition === "month")!.combineBoost).toEqual([{ relation: "卯戌合", by: "year", effect: "fireBoost" }]);
    expect(bing.roots.find((r) => r.branchPosition === "hour")!.combineBoost).toBeUndefined();
    expect(rs.find((r) => r.position === "year")!.roots.every((r) => r.combineBoost === undefined)).toBe(true); // 癸
    const strong = detectRoots(natal("甲子", "丁卯", "丙戌", "庚寅")).find((r) => r.position === "day")!;
    expect(strong.roots.find((r) => r.branchPosition === "day")!.combineBoost).toBeUndefined();
    const even = detectRoots(natal("甲子", "丁卯", "丙辰", "戊戌")).find((r) => r.position === "month")!;
    expect(even.roots.find((r) => r.branchPosition === "hour")!.combineBoost).toEqual([{ relation: "卯戌合", by: "month", effect: "pending" }]);
  });
  it("原局卯戌隔两柱（不作用）不标", () => {
    const r = detectRoots(natal("癸卯", "丙子", "丙子", "甲戌")).find((x) => x.position === "day")!;
    expect(r.roots.find((x) => x.branchPosition === "hour")!.combineBoost).toBeUndefined();
  });
});

describe("透干", () => {
  it("主体系资料练习盘 辛未 辛丑 乙酉 戊寅：寅中戊透于时干（本柱），丑中辛透年月 [T]", () => {
    const r = detectRevealed(natal("辛未", "辛丑", "乙酉", "戊寅"));
    const f = (bp: string) => r.filter((x) => x.branchPosition === bp).map((x) => `${x.hiddenStem}${x.role}→${x.stemPosition}`);
    expect(f("hour")).toEqual(["戊余气→hour"]);
    expect(r.find((x) => x.branchPosition === "hour")!.samePillar).toBe(true);
    expect(f("month")).toEqual(["辛余气→year", "辛余气→month"]);
    expect(f("year")).toEqual(["乙余气→day"]);
    expect(f("day")).toEqual(["辛本气→year", "辛本气→month"]);
  });

  it("sameElement 模式：同五行异干也算，sameStem 标记区分", () => {
    const r = detectRevealed([P("a", "甲子"), P("b", "乙卯")], "sameElement");
    expect(r.map((x) => `${x.branch}${x.hiddenStem}→${x.stem}:${x.sameStem}`)).toEqual(["卯乙→甲:false", "卯乙→乙:true"]);
    expect(detectRevealed([P("a", "甲子"), P("b", "乙卯")])).toHaveLength(1);
  });
});

describe("汇总与接入", () => {
  const c = buildBaziChart({ year: 1990, month: 5, day: 15, hour: 10, minute: 30, gender: "male" });

  it("引擎版本 1.5.0（1.1.0 起有 input.extras）；input.extras 为规范化默认值", () => {
    expect(c.engineVersion).toBe("bazi-engine/1.10.0");
    expect(c.input.extras).toEqual(DEFAULT_EXTRAS_OPTIONS);
  });

  it("natal 新字段与 detectExtras 一致；旧字段仍在", () => {
    const ps = c.pillarNames.map((n) => ({ position: n, stem: c.pillars[n].stem, branch: c.pillars[n].branch }));
    const ex = detectExtras(ps, { yinRenMode: "forward", earthTomb: "辰" });
    expect({
      hiddenCombines: c.natal.hiddenCombines, selfCombines: c.natal.selfCombines, fuyin: c.natal.fuyin,
      fanyin: c.natal.fanyin, roots: c.natal.roots, revealed: c.natal.revealed,
    }).toEqual(ex);
    expect(Object.keys(c.natal).sort()).toEqual(
      // 1.2.0 起追加 changsheng、pending、tombStates、virtualStems
      ["changsheng", "fanyin", "fuyin", "hiddenCombines", "luRen", "pending", "relations", "revealed", "roots", "selfCombines", "tombStates", "tombs", "virtualStems", "void"],
    );
    expect(c.natal.roots).toHaveLength(4);
  });

  it("选项透传：hiddenStems 模式的根不少于主体系资料模式", () => {
    const c2 = buildBaziChart({ year: 1990, month: 5, day: 15, hour: 10, minute: 30, gender: "male", extras: { rootMode: "hiddenStems" } });
    expect(c2.input.extras.rootMode).toBe("hiddenStems");
    const n = (x: BaziChart) => x.natal.roots.reduce((s, r) => s + r.roots.length, 0);
    expect(n(c2)).toBeGreaterThanOrEqual(n(c));
    expect(c2.pillars).toEqual(c.pillars);
  });

  it("流年：流年与日柱同干支时出现整柱伏吟；天克地冲时出现整柱反吟", () => {
    const day = c.pillars.day;
    const ys = getYearsContext(c, { fromYear: 1990, toYear: 2080 });
    const same = ys.find((y) => y.annual.ganzhi === day.ganzhi)!;
    expect(same.fuyin.some((f) => f.scope === "pillar" && pos(f) === "day-annual")).toBe(true);
    const anti = ys.find((y) => detectFanyin([P("day", day.ganzhi), P("annual", y.annual.ganzhi)]).some((f) => f.scope === "pillar"))!;
    expect(anti.fanyin.some((f) => f.scope === "pillar" && pos(f) === "day-annual")).toBe(true);
    for (const y of ys) {
      for (const r of [...y.fuyin, ...y.fanyin, ...y.hiddenCombines]) {
        expect(r.members.some((m) => m.position === "luck" || m.position === "annual")).toBe(true);
      }
      for (const s of y.selfCombines) expect(["luck", "annual"]).toContain(s.position);
      // 1.8.1 起只有当令的运干参与（后五年的运干不论根）
      expect(y.roots.length).toBe(5 + y.luckLayers.filter((l) => l.only !== "branch").length);
    }
  });

  it("detectExtrasWithExternal：大运与流年之间的伏吟也列出", () => {
    const ex = detectExtrasWithExternal(natal("甲子", "乙丑", "丙寅", "丁卯"), [P("luck", "庚午"), P("annual", "庚午")]);
    expect(ex.fuyin.map((f) => [pos(f), f.scope])).toEqual([["luck-annual", "pillar"]]);
    expect(ex.fanyin.map((f) => [pos(f), f.scope])).toEqual([
      ["year-luck", "pillar"], ["year-annual", "pillar"],
    ]);
  });

  it("1.0.0 生成的旧盘（无 input.extras）仍可做流年查询，按默认取法", () => {
    const old = JSON.parse(JSON.stringify(c)) as BaziChart;
    delete (old.input as Partial<BaziChart["input"]>).extras;
    expect(getYearsContext(old, { year: 2024 })).toEqual(getYearsContext(c, { year: 2024 }));
  });
});
