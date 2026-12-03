/**
 * 关系表、十神、藏干、纳音 的穷举测试。
 *
 * 期望值来源（诚实标注）：
 * - 关系表的“期望”大多用**独立的序号公式**重新推导（自行推导 [S]），与实现中的显式查表互相印证：
 *   天干五合 ⇔ 序号差 5；天干四冲 ⇔ 序号差 6 且较小者 ≤ 丁；地支六冲 ⇔ 差 6；六合 ⇔ (i+j) mod 12 = 1；
 *   六害 ⇔ (i+j) mod 12 = 7；六破 ⇔ 阳支 i 与 i−3；三合 ⇔ i mod 4 相同；三会 ⇔ (i−2) mod 12 整除 3 同组。
 *   这些公式是通行表格的已知规律，表格本身见《三命通会》《渊海子平》等通行命书（未逐页核对原书）。
 * - 刑、自刑、墓库、禄、羊刃、空亡、藏干、纳音：按通行命书表格手写期望（[T]，非程序推导）。
 * - 各派分歧处（午未合化、阴干羊刃、土墓）以选项暴露，测试覆盖每个选项。
 * - 本文件的地支穷举测的是 common 口径（通行命书表），显式传 profile: "common"；
 *   1.4.0 起默认的 mangpai 口径见 relationsProfile.test.ts。
 */
import { describe, expect, it } from "vitest";
import {
  BRANCHES, HIDDEN_STEMS, NAYIN, STEMS, ganzhiFromIndex, ganzhiIndex, nayinOf, tenGod,
  type Branch, type Stem,
} from "./constants";
import {
  BRANCH_CLASHES, BRANCH_DESTRUCTIONS, BRANCH_HARMS, BRANCH_SIX_COMBINES,
  detectBranchRelations, detectLuRen, detectRelations, detectRelationsWithExternal,
  detectStemRelations, detectTombs, detectVoid, tombBranchOf, xunKongOf, yangRenOf,
  type PositionedPillar,
} from "./relations";

const P = (position: string, gz: string): PositionedPillar => ({ position, stem: gz[0] as Stem, branch: gz[1] as Branch });
/** 只含地支的两柱（天干随意取同一个以免干扰） */
const COMMON = { profile: "common" } as const;
const B2 = (a: Branch, b: Branch) => detectBranchRelations([
  { position: "a", stem: "甲", branch: a }, { position: "b", stem: "甲", branch: b },
], COMMON);
const S2 = (a: Stem, b: Stem) => detectStemRelations([
  { position: "a", stem: a, branch: "子" }, { position: "b", stem: b, branch: "子" },
]);
const types = (rs: Array<{ type: string }>) => rs.map((r) => r.type).sort();

describe("天干两两关系：100 个有序对穷举 [S]", () => {
  const ELEM = (i: number) => Math.floor(i / 2); // 0木 1火 2土 3金 4水
  for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) {
    const a = STEMS[i];
    const b = STEMS[j];
    it(`${a}${b}`, () => {
      const rs = S2(a, b);
      const combine = Math.abs(i - j) === 5;
      const clash = Math.abs(i - j) === 6 && Math.min(i, j) <= 3;
      const d = (ELEM(j) - ELEM(i) + 5) % 5;
      const control = d === 2 || d === 3;
      expect(rs.some((r) => r.type === "stemCombine")).toBe(combine);
      expect(rs.some((r) => r.type === "stemClash")).toBe(clash);
      const ctl = rs.find((r) => r.type === "stemControl");
      expect(!!ctl).toBe(control);
      if (ctl) {
        expect(ctl.controller).toBe(d === 2 ? "a" : "b");
        expect(ctl.samePolarity).toBe(i % 2 === j % 2);
        expect(ctl.isAlsoClash).toBe(clash);
      }
      if (combine) {
        const el = ({ 甲: "土", 己: "土", 乙: "金", 庚: "金", 丙: "水", 辛: "水", 丁: "木", 壬: "木", 戊: "火", 癸: "火" } as const)[a];
        expect(rs.find((r) => r.type === "stemCombine")!.element).toBe(el);
      }
    });
  }
  it("五合 5 对、四冲 4 对、相克 20 对（无序）", () => {
    let c = 0, k = 0, x = 0;
    for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) {
      const rs = S2(STEMS[i], STEMS[j]);
      c += rs.filter((r) => r.type === "stemCombine").length;
      k += rs.filter((r) => r.type === "stemClash").length;
      x += rs.filter((r) => r.type === "stemControl").length;
    }
    expect([c, k, x]).toEqual([5, 4, 20]);
  });
});

describe("地支两两关系：144 个有序对穷举 [S]", () => {
  const yang = (i: number) => i % 2 === 0;
  const wang = (i: number) => i % 3 === 0; // 子卯午酉
  const fang = (i: number) => Math.floor(((i - 2 + 12) % 12) / 3);
  const punishPairs = new Set(["寅巳", "巳申", "申寅", "丑戌", "戌未", "未丑", "子卯"]);
  const elementOfSan = ["水", "金", "火", "木"]; // i mod 4
  const elementOfFang = ["木", "火", "金", "水"];
  for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) {
    const a = BRANCHES[i];
    const b = BRANCHES[j];
    it(`${a}${b}`, () => {
      const rs = B2(a, b);
      const has = (t: string) => rs.filter((r) => r.type === t);
      expect(has("sixClash").length).toBe(Math.abs(i - j) === 6 ? 1 : 0);
      expect(has("sixCombine").length).toBe(i !== j && (i + j) % 12 === 1 ? 1 : 0);
      expect(has("harm").length).toBe(i !== j && (i + j) % 12 === 7 ? 1 : 0);
      const po = (yang(i) && j === (i + 9) % 12) || (yang(j) && i === (j + 9) % 12);
      expect(has("destruction").length).toBe(po ? 1 : 0);
      const san = i !== j && i % 4 === j % 4;
      expect(has("halfCombine").length).toBe(san && (wang(i) || wang(j)) ? 1 : 0);
      expect(has("archCombine").length).toBe(san && !wang(i) && !wang(j) ? 1 : 0);
      if (san) expect((has("halfCombine")[0] ?? has("archCombine")[0]).element).toBe(elementOfSan[i % 4]);
      const hui = i !== j && fang(i) === fang(j);
      expect(has("halfDirectional").length).toBe(hui ? 1 : 0);
      if (hui) expect(has("halfDirectional")[0].element).toBe(elementOfFang[fang(i)]);
      const pun = has("punishment");
      const isPun = punishPairs.has(a + b) || punishPairs.has(b + a);
      expect(pun.length).toBe(isPun ? 1 : 0);
      if (isPun && a + b !== "子卯" && a + b !== "卯子") expect(pun[0].from).toBe(punishPairs.has(a + b) ? "a" : "b");
      if (isPun && (a + b === "子卯" || a + b === "卯子")) expect(pun[0].from).toBe(a === "子" ? "a" : "b");
      expect(has("selfPunishment").length).toBe(i === j && "辰午酉亥".includes(a) ? 1 : 0);
      expect(has("tripleCombine").length + has("directionalCombine").length + has("triplePunishment").length).toBe(0);
    });
  }
  it("各类无序对计数：六合6 六冲6 六害6 六破6 相刑7 自刑4 半合8 拱合4 半会12", () => {
    const cnt: Record<string, number> = {};
    for (let i = 0; i < 12; i++) for (let j = i; j < 12; j++) {
      for (const r of B2(BRANCHES[i], BRANCHES[j])) cnt[r.type] = (cnt[r.type] ?? 0) + 1;
    }
    expect(cnt).toEqual({
      sixCombine: 6, sixClash: 6, harm: 6, destruction: 6, punishment: 7, selfPunishment: 4,
      halfCombine: 8, archCombine: 4, halfDirectional: 12,
    });
  });
  it("显式表与公式一致（六合/冲/害/破各 6 对）", () => {
    expect(BRANCH_SIX_COMBINES).toHaveLength(6);
    for (const [x, y] of BRANCH_CLASHES) expect(Math.abs(BRANCHES.indexOf(x) - BRANCHES.indexOf(y))).toBe(6);
    for (const [x, y] of BRANCH_HARMS) expect((BRANCHES.indexOf(x) + BRANCHES.indexOf(y)) % 12).toBe(7);
    expect(BRANCH_DESTRUCTIONS).toHaveLength(6);
  });
  it("六害别名包含 穿/相穿", () => {
    const h = B2("子", "未").find((r) => r.type === "harm")!;
    expect(h.name).toBe("六害");
    expect(h.aliases).toEqual(expect.arrayContaining(["相穿", "穿", "相害"]));
  });
  it("午未六合取 土（选定约定）", () => {
    expect(B2("午", "未").find((r) => r.type === "sixCombine")!.element).toBe("土");
  });
});

describe("三元组：三合、三会、三刑（220 个三元组穷举）[S]", () => {
  const fang = (i: number) => Math.floor(((i - 2 + 12) % 12) / 3);
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) {
    const tri = [BRANCHES[i], BRANCHES[j], BRANCHES[k]];
    const rs = detectBranchRelations(tri.map((b, n) => ({ position: `p${n}`, stem: "甲" as Stem, branch: b })), COMMON);
    const san = i % 4 === j % 4 && j % 4 === k % 4;
    const hui = fang(i) === fang(j) && fang(j) === fang(k);
    const s = tri.join("");
    const xing = ["寅巳申", "丑戌未"].some((t) => t.split("").every((c) => s.includes(c)));
    if (san || hui || xing) {
      it(tri.join(""), () => {
        expect(rs.filter((r) => r.type === "tripleCombine").length).toBe(san ? 1 : 0);
        expect(rs.filter((r) => r.type === "directionalCombine").length).toBe(hui ? 1 : 0);
        expect(rs.filter((r) => r.type === "triplePunishment").length).toBe(xing ? 1 : 0);
      });
    } else {
      // 其余三元组不应出现任何三字关系
      if (rs.some((r) => ["tripleCombine", "directionalCombine", "triplePunishment"].includes(r.type))) {
        throw new Error(`误报：${s}`);
      }
    }
  }
  it("三合局 4 个、三会 4 个、三刑 2 个，五行正确", () => {
    const all: Record<string, string> = {};
    for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) {
      const rs = detectBranchRelations([i, j, k].map((x, n) => ({ position: `p${n}`, stem: "甲" as Stem, branch: BRANCHES[x] })), COMMON);
      for (const r of rs) if (["tripleCombine", "directionalCombine", "triplePunishment"].includes(r.type)) {
        all[r.members.map((m) => m.char).join("")] = `${r.name}${r.element ?? r.subtype}`;
      }
    }
    expect(all).toEqual({
      申子辰: "三合水", 亥卯未: "三合木", 寅午戌: "三合火", 巳酉丑: "三合金",
      寅卯辰: "三会木", 巳午未: "三会火", 申酉戌: "三会金", 亥子丑: "三会水",
      寅巳申: "三刑无恩之刑", 丑戌未: "三刑恃势之刑",
    });
  });
});

describe("多柱检测 [S]", () => {
  it("重复字分别成对：两子一午 → 两个六冲", () => {
    const rs = detectBranchRelations([P("year", "甲子"), P("month", "丙子"), P("day", "庚午")]);
    expect(rs.filter((r) => r.type === "sixClash").map((r) => r.members.map((m) => m.position).join("-"))).toEqual(["year-day", "month-day"]);
  });
  it("完整三合同时列出其中的半合/拱合", () => {
    const rs = detectBranchRelations([P("year", "庚申"), P("month", "壬子"), P("day", "甲辰"), P("hour", "丙寅")]);
    expect(types(rs.filter((r) => ["tripleCombine", "halfCombine", "archCombine"].includes(r.type))))
      .toEqual(["archCombine", "halfCombine", "halfCombine", "tripleCombine"]);
    const tri = rs.find((r) => r.type === "tripleCombine")!;
    expect(tri.members.map((m) => m.position)).toEqual(["year", "month", "day"]);
    // 寅申冲也应检出
    expect(rs.some((r) => r.type === "sixClash" && r.members.map((m) => m.char).join("") === "申寅")).toBe(true);
  });
  it("原局 + 大运/流年：只保留含外来位置的关系", () => {
    const natal = [P("year", "甲子"), P("month", "丙午"), P("day", "戊申"), P("hour", "庚申")];
    const all = detectRelations([...natal, P("luck", "己未"), P("annual", "甲辰")]);
    const ext = detectRelationsWithExternal(natal, [P("luck", "己未"), P("annual", "甲辰")]);
    expect(ext.branches.length).toBeLessThan(all.branches.length);
    for (const r of [...ext.stems, ...ext.branches]) {
      expect(r.members.some((m) => m.position === "luck" || m.position === "annual")).toBe(true);
    }
    // 甲己合（年干-大运干、流年干-大运干）
    expect(ext.stems.filter((r) => r.type === "stemCombine")).toHaveLength(2);
    // 申子辰 三合（含流年辰）×2（两个申）
    expect(ext.branches.filter((r) => r.type === "tripleCombine")).toHaveLength(2);
    // 子未害（年支-大运支）
    expect(ext.branches.some((r) => r.type === "harm")).toBe(true);
  });
});

describe("墓库 [T]", () => {
  it("五行墓：木未 火戌 金丑 水辰 土辰（默认）/戌（可选）", () => {
    expect(["木", "火", "金", "水", "土"].map((e) => tombBranchOf(e as never))).toEqual(["未", "戌", "丑", "辰", "辰"]);
    expect(tombBranchOf("土", "戌")).toBe("戌");
  });
  it("辰库：所藏 戊乙癸，壬水、子水、戊土 入墓；辰自身不入自身", () => {
    const t = detectTombs([P("year", "壬子"), P("month", "甲辰"), P("day", "戊午"), P("hour", "癸亥")]);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ position: "month", branch: "辰", stored: ["戊", "乙", "癸"], tombOf: ["土", "水"] });
    expect(t[0].entrants.map((e) => `${e.position}:${e.char}`).sort()).toEqual(
      ["day:戊", "hour:亥", "hour:癸", "year:壬", "year:子"].sort(),
    );
  });
  it("土墓设为戌时，戊土入戌不入辰", () => {
    const pillars = [P("year", "戊戌"), P("month", "甲辰")];
    const t = detectTombs(pillars, "戌");
    expect(t.find((x) => x.branch === "辰")!.tombOf).toEqual(["水"]);
    expect(t.find((x) => x.branch === "戌")!.tombOf).toEqual(["火", "土"]);
    expect(t.find((x) => x.branch === "戌")!.entrants.map((e) => e.char)).toEqual(["戊", "辰"]);
  });
  it("丑戌未各自所藏", () => {
    const t = detectTombs([P("a", "乙丑"), P("b", "丙戌"), P("c", "丁未")]);
    expect(t.map((x) => `${x.branch}${x.stored.join("")}${x.tombOf.join("")}`)).toEqual(["丑己癸辛金", "戌戊辛丁火", "未己丁乙木"]);
  });
});

describe("禄、羊刃 [T]", () => {
  it("十干禄、阳刃、阴刃三种取法", () => {
    expect(STEMS.map((s) => yangRenOf(s, "forward")).join("")).toBe("卯辰午未午未酉戌子丑");
    expect(STEMS.map((s) => yangRenOf(s, "backward") ?? "-").join("")).toBe("卯寅午巳午巳酉申子亥");
    expect(STEMS.map((s) => yangRenOf(s, "none") ?? "-").join("")).toBe("卯-午-午-酉-子-");
  });
  it("检测：甲日见寅为禄；见卯也是禄（同五行，站长 2026-12-04 定案），并另记羊刃", () => {
    const hits = detectLuRen([P("year", "丙寅"), P("month", "辛卯"), P("day", "甲子"), P("hour", "丁巳")]);
    const fromDay = hits.filter((h) => h.stemPosition === "day").map((h) => `${h.name}@${h.branchPosition}`);
    expect(fromDay.sort()).toEqual(["禄@year", "禄@month", "羊刃@month"].sort());
    // course 档：只记通行禄，卯只是刃
    const course = detectLuRen([P("year", "丙寅"), P("month", "辛卯"), P("day", "甲子"), P("hour", "丁巳")], "backward", "course");
    expect(course.filter((h) => h.stemPosition === "day").map((h) => `${h.name}@${h.branchPosition}`).sort()).toEqual(["禄@year", "羊刃@month"].sort());
    // 丙禄在巳（时支）
    expect(hits.some((h) => h.stem === "丙" && h.name === "禄" && h.branchPosition === "hour")).toBe(true);
  });
});

describe("空亡 [T]", () => {
  it("六旬空亡", () => {
    const heads = [0, 10, 20, 30, 40, 50].map((i) => { const x = xunKongOf(i); return `${x.xunHead}${x.voidBranches.join("")}`; });
    expect(heads).toEqual(["甲子戌亥", "甲戌申酉", "甲申午未", "甲午辰巳", "甲辰寅卯", "甲寅子丑"]);
    for (let i = 0; i < 60; i++) expect(xunKongOf(i).xunHead).toBe(xunKongOf(i - (i % 10)).xunHead);
  });
  it("日空/年空检测", () => {
    const pillars = [P("year", "甲子"), P("month", "乙亥"), P("day", "丙寅"), P("hour", "壬辰")];
    const v = detectVoid(pillars, { day: ganzhiIndex("丙", "寅"), year: ganzhiIndex("甲", "子") });
    expect(v[0]).toMatchObject({ basis: "day", xunHead: "甲子", voidBranches: ["戌", "亥"], hits: [{ position: "month", branch: "亥" }] });
    expect(v[1].basis).toBe("year");
  });
});

describe("十神、藏干、纳音 [S][T]", () => {
  it("十神 100 对（按五行序号差与阴阳独立推导）", () => {
    const names = [["比肩", "劫财"], ["食神", "伤官"], ["偏财", "正财"], ["七杀", "正官"], ["偏印", "正印"]];
    for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) {
      const d = (Math.floor(j / 2) - Math.floor(i / 2) + 5) % 5;
      // d: 0 同我 1 我生 2 我克 3 克我 4 生我
      expect(tenGod(STEMS[i], STEMS[j])).toBe(names[d][i % 2 === j % 2 ? 0 : 1]);
    }
  });
  it("甲日主样例", () => {
    expect(STEMS.map((s) => tenGod("甲", s)).join(",")).toBe("比肩,劫财,食神,伤官,偏财,正财,七杀,正官,偏印,正印");
  });
  it("藏干表（通行版）", () => {
    expect(BRANCHES.map((b) => HIDDEN_STEMS[b].join("")).join(" ")).toBe("癸 己癸辛 甲丙戊 乙 戊乙癸 丙戊庚 丁己 己丁乙 庚壬戊 辛 戊辛丁 壬甲");
  });
  it("纳音：30 个，样例", () => {
    expect(NAYIN).toHaveLength(30);
    expect(nayinOf(ganzhiIndex("甲", "子"))).toBe("海中金");
    expect(nayinOf(ganzhiIndex("庚", "午"))).toBe("路旁土");
    expect(nayinOf(ganzhiIndex("戊", "午"))).toBe("天上火");
    expect(nayinOf(ganzhiIndex("癸", "亥"))).toBe("大海水");
  });
  it("六十甲子序号往返；阴阳不配返回 -1", () => {
    for (let i = 0; i < 60; i++) { const g = ganzhiFromIndex(i); expect(ganzhiIndex(g.stem, g.branch)).toBe(i); }
    expect(ganzhiIndex("甲", "丑")).toBe(-1);
  });
});
