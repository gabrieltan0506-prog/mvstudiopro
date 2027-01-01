/**
 * 源头与护卫（1.10.0 起，2027-01-01 更新藏干护卫）。
 *
 * 对自身、财、官、印四个字各看两样：
 * - 源头：五行生它的字；
 * - 护卫：它生出来的五行（能制克它之字）的字。
 *
 * 源头与护卫说的是「有没有依靠」（雨天的伞、打开的水龙头），不是得财官的途径，说明里不拿它当途径来讲。
 *
 * 源头分四档（优先级 有 > 弱 > 藏 > 缺）：
 * - 有：相连的天干（年月、月日、日时）或同柱上下的地支本气（地支为本字时，只认同柱的天干）；
 * - 弱：不相连的天干、别的柱的地支本气里有生它的字——「隔柱，有源头，力量弱」（邻柱的地支、地支本字的邻柱天干不算相连，同记弱）；由近到远取，同样近先天干；
 * - 藏：各支的藏干（非本气）；与「弱」同时存在时取「弱」，说明里两样都提；
 * - 缺：都没有。
 * 护卫按四干、四支本气及各支藏干查全。明处有字记「有」，另列藏干；仅藏干记「藏」，全无记「缺」。
 * 藏干标注力量弱，不改变地支本位分量或岁运减伤。
 * 隔柱天干与本字五合的，只在说明里注「隔柱相合，合得」。
 *
 * 出处（字由什么所出）：本字是天干时，出处＝原局里藏有这个字的地支（没有同字的，取同五行的库或本气同五行的地支，
 * 再没有取藏有同五行之字的地支）；库（辰戌丑未）里出来的标「从某库出」。多处都列，按家里（日支、时支）与外面（年支、月支）
 * 归边；一处都没有记「虚」。本字是地支时，出处就是它自己。
 *
 * effective 取值：源头有且护卫有＝都有效；源头有、护卫非有＝有源头；源头弱（不论护卫）＝源头弱；
 * 源头藏 / 缺而护卫有＝有护卫；两侧都缺＝都缺；其余（有一侧是藏）＝藏而不显。
 *
 * 只做确定性识别，不含断语。
 */
import { BRANCH_ELEMENT, ELEMENTS, HIDDEN_STEMS, STEM_ELEMENT, tenGod, type Branch, type Element, type Stem } from "./constants";
import { STEM_COMBINES } from "./relations";
import { BRANCH_POSITION_WEIGHT, TOMB_MAIN_ELEMENT } from "./strength";
import type { BaziChart } from "./chart";

export type SourceGuardState = "有" | "弱" | "藏" | "缺";
export interface SourceGuardSide { state: SourceGuardState; charZh: string; whereZh: string; noteZh: string }
export interface SourceGuardOrigin {
  /** 有 = 有出处；虚 = 虚透，原局地支里没有它的出处 */
  state: "有" | "虚";
  /** 如「年支戌、日支戌（从戌库出）」 */
  whereZh: string;
  side: "家里" | "外面" | "两边" | "";
  noteZh: string;
  /** 出处所在的地支（按年月日时排）与各自的地支本位权重（月 50、时 48、年 1、日 1）；虚透为空数组 */
  branches: Array<{ position: "year" | "month" | "day" | "hour"; branch: string; weight: number }>;
}
export interface SourceGuardRow {
  key: "self" | "wealth" | "officer" | "seal";
  /** 自身 / 财 / 官 / 印 */
  labelZh: string;
  /** 本字，如 丙；这一类在原局天干与地支藏干里都没有时为空 */
  char: string;
  /** 年干 / 时支 … */
  positionZh: string;
  tenGodZh: string;
  /** 出处：这个字由哪个地支所出 */
  origin: SourceGuardOrigin;
  /** 源头：生它的 */
  source: SourceGuardSide;
  /** 护卫：它生出来、能制克它之字的 */
  guard: SourceGuardSide;
  effective: "都有效" | "有源头" | "源头弱" | "有护卫" | "都缺" | "藏而不显";
}

type NatalPos = "year" | "month" | "day" | "hour";
const ORDER: readonly NatalPos[] = ["year", "month", "day", "hour"];
const POS_ZH: Record<NatalPos, string> = { year: "年", month: "月", day: "日", hour: "时" };
const DAY = 2;

/** 入参：四柱干支与日主（buildBaziChart 的结果可直接传） */
export type SourceGuardInput = {
  pillars: Record<NatalPos, { stem: Stem; branch: Branch }>;
  dayMaster: { stem: Stem };
} | Pick<BaziChart, "pillars" | "dayMaster">;

interface Target { index: number; kind: "stem" | "branch" | "hidden"; char: string; element: Element }
interface Found { state: "有" | "弱"; index: number; kind: "stem" | "branch"; char: string }

const next = (el: Element): Element => ELEMENTS[(ELEMENTS.indexOf(el) + 1) % 5]!;
const prev = (el: Element): Element => ELEMENTS[(ELEMENTS.indexOf(el) + 4) % 5]!;
/** 克 el 的五行 */
const controllerOf = (el: Element): Element => ELEMENTS[(ELEMENTS.indexOf(el) + 3) % 5]!;
/** el 所克的五行 */
const controlledBy = (el: Element): Element => ELEMENTS[(ELEMENTS.indexOf(el) + 2) % 5]!;

const EMPTY: SourceGuardSide = { state: "缺", charZh: "", whereZh: "", noteZh: "" };

/** 四支逐一查源头与护卫。本气已按地支列明，余下藏干保留各自柱位。 */
export function hiddenByElement(branches: readonly Branch[], want: Element) {
  return branches.flatMap((branch, index) =>
    HIDDEN_STEMS[branch].slice(1)
      .filter(stem => STEM_ELEMENT[stem] === want)
      .map(stem => ({ index, branch, stem, label: POS_ZH[ORDER[index]!] + "支" + branch + "藏" + stem }))
  );
}

/**
 * 四行的源头与护卫（自身、财、官、印，顺序固定）。
 * 财、官、印各取原局透干的那个字（多个取离日主近的，同样近时取月干）；都不透取地支本气里的（先日支，再近的）；再查各支藏干，全无才留空。
 */
export function sourceGuardOf(chart: SourceGuardInput): SourceGuardRow[] {
  const ps = ORDER.map((n) => ({ stem: chart.pillars[n].stem as Stem, branch: chart.pillars[n].branch as Branch }));
  const dm = chart.dayMaster.stem as Stem;
  const dmEl = STEM_ELEMENT[dm];

  const pick = (el: Element): Target | null => {
    const stems = [1, 3, 0].filter((i) => STEM_ELEMENT[ps[i]!.stem] === el);
    if (stems.length) return { index: stems[0]!, kind: "stem", char: ps[stems[0]!]!.stem, element: el };
    const branches = [2, 1, 3, 0].filter((i) => BRANCH_ELEMENT[ps[i]!.branch] === el);
    if (branches.length) return { index: branches[0]!, kind: "branch", char: ps[branches[0]!]!.branch, element: el };
    for (const index of [2, 1, 3, 0]) {
      const char = HIDDEN_STEMS[ps[index]!.branch].slice(1).find(h => STEM_ELEMENT[h] === el);
      if (char) return { index, kind: "hidden", char, element: el };
    }
    return null;
  };

  const defs: Array<{ key: SourceGuardRow["key"]; labelZh: string; target: Target | null }> = [
    { key: "self", labelZh: "自身", target: { index: DAY, kind: "stem", char: dm, element: dmEl } },
    { key: "wealth", labelZh: "财", target: pick(controlledBy(dmEl)) },
    { key: "officer", labelZh: "官", target: pick(controllerOf(dmEl)) },
    { key: "seal", labelZh: "印", target: pick(prev(dmEl)) },
  ];

  /** 在相连天干、同柱上下里找五行为 want 的字 */
  const find = (t: Target, want: Element): Found | null => {
    const own = ps[t.index]!;
    if (t.kind === "stem") {
      for (const i of [t.index - 1, t.index + 1]) {
        if (i < 0 || i > 3) continue;
        if (STEM_ELEMENT[ps[i]!.stem] === want) return { state: "有", index: i, kind: "stem", char: ps[i]!.stem };
      }
      if (BRANCH_ELEMENT[own.branch] === want) return { state: "有", index: t.index, kind: "branch", char: own.branch };
    } else if (STEM_ELEMENT[own.stem] === want) {
      return { state: "有", index: t.index, kind: "stem", char: own.stem };
    }
    if (t.kind === "hidden" && BRANCH_ELEMENT[own.branch] === want)
      return { state: "有", index: t.index, kind: "branch", char: own.branch };
    // 源头的「弱」：不相连的天干、别的柱的地支本气（由近到远，先天干后地支）
    {
      const far: Found[] = [];
      for (let i = 0; i < 4; i++) {
        const d = Math.abs(i - t.index);
        if (i !== t.index && !(t.kind === "stem" && d === 1) && STEM_ELEMENT[ps[i]!.stem] === want) far.push({ state: "弱", index: i, kind: "stem", char: ps[i]!.stem });
      }
      for (let i = 0; i < 4; i++) {
        if (i !== t.index && BRANCH_ELEMENT[ps[i]!.branch] === want) far.push({ state: "弱", index: i, kind: "branch", char: ps[i]!.branch });
      }
      far.sort((a, b) => Math.abs(a.index - t.index) - Math.abs(b.index - t.index) || (a.kind === b.kind ? 0 : a.kind === "stem" ? -1 : 1));
      return far[0] ?? null;
    }
  };

  /** 明处保留原代表字的近远排序，藏干不受柱距限制 */
  const guardOf = (t: Target): SourceGuardSide => {
    const want = next(t.element);
    const cands: Array<{ index: number; kind: "stem" | "branch"; char: string; rank: number }> = [];
    for (let i = 0; i < 4; i++) {
      const d = Math.abs(i - t.index);
      if (!(t.kind === "stem" && i === t.index) && STEM_ELEMENT[ps[i]!.stem] === want) cands.push({ index: i, kind: "stem", char: ps[i]!.stem, rank: d * 2 });
      if (!(t.kind === "branch" && i === t.index) && BRANCH_ELEMENT[ps[i]!.branch] === want) cands.push({ index: i, kind: "branch", char: ps[i]!.branch, rank: d * 2 + (d === 0 ? 0 : 1) });
    }
    cands.sort((a, b) => a.rank - b.rank);
    const hidden = hiddenByElement(ps.map(p => p.branch), want);
    const places = hidden.map(h => h.label).join("、");
    const act = (c: string) => `${t.char}生${c}（${want}），${want}能制${controllerOf(t.element)}`;
    if (cands.length) {
      const f = cands[0]!;
      const pz = POS_ZH[ORDER[f.index]!];
      const d = Math.abs(f.index - t.index);
      const near = d === 0 ? "同柱上下" : f.kind === "stem" && t.kind === "stem" && d === 1 ? "天干相连" : "隔柱";
      const whereZh = d === 0 ? `同柱${pz}${f.kind === "stem" ? "干" : "支"}` : `${pz}${f.kind === "stem" ? "干" : "支"}`;
      const also = places ? `；另有${places}（藏干，力量弱）` : "";
      return { state: "有", charZh: f.char, whereZh: [whereZh, places].filter(Boolean).join("、"), noteZh: `${act(f.char)}；${near}${also}` };
    }
    if (hidden.length) {
      const charZh = Array.from(new Set(hidden.map(h => h.stem))).join("、");
      return { state: "藏", charZh, whereZh: places, noteZh: `${places}，藏干，力量弱` };
    }
    return { state: "缺", charZh: "", whereZh: "", noteZh: `四干和四支藏干均无${want}` };
  };

  /** 出处：这个字由哪个地支所出 */
  const originOf = (t: Target): SourceGuardOrigin => {
    const sideOf = (idx: readonly number[]): SourceGuardOrigin["side"] => {
      const home = idx.some((i) => i >= DAY); const out = idx.some((i) => i < DAY);
      return home && out ? "两边" : home ? "家里" : out ? "外面" : "";
    };
    const branchesOf = (idx: readonly number[]): SourceGuardOrigin["branches"] =>
      idx.map((i) => ({ position: ORDER[i]!, branch: ps[i]!.branch, weight: BRANCH_POSITION_WEIGHT[ORDER[i]!] }));
    const noteOf = (sd: SourceGuardOrigin["side"]) => sd === "家里" ? "从自己这边出来的，算自己的" : sd === "外面" ? "从外面出来的，有别人的份" : sd === "两边" ? "一半在外面，一半在自己手上" : "";
    if (t.kind === "branch") {
      const sd = sideOf([t.index]);
      return { state: "有", whereZh: `${POS_ZH[ORDER[t.index]!]}支${t.char}（它自己）`, side: sd, noteZh: noteOf(sd), branches: branchesOf([t.index]) };
    }
    const all = [0, 1, 2, 3];
    let idx = all.filter((i) => (HIDDEN_STEMS[ps[i]!.branch] as readonly string[]).indexOf(t.char) >= 0);
    if (!idx.length) idx = all.filter((i) => TOMB_MAIN_ELEMENT[ps[i]!.branch] === t.element || BRANCH_ELEMENT[ps[i]!.branch] === t.element);
    if (!idx.length) idx = all.filter((i) => HIDDEN_STEMS[ps[i]!.branch].some((h) => STEM_ELEMENT[h] === t.element));
    if (!idx.length) return { state: "虚", whereZh: "", side: "", noteZh: "虚透，没有出处，等运岁来填实", branches: [] };
    const whereZh = idx.map((i) => {
      const b = ps[i]!.branch;
      return `${POS_ZH[ORDER[i]!]}支${b}${TOMB_MAIN_ELEMENT[b] ? `（从${b}库出）` : ""}`;
    }).join("、");
    const sd = sideOf(idx);
    return { state: "有", whereZh, side: sd, noteZh: noteOf(sd), branches: branchesOf(idx) };
  };

  const sources = defs.map((d) => (d.target ? find(d.target, prev(d.target.element)) : null));

  /** 隔柱天干与本字五合 */
  const gapCombine = (t: Target): string => {
    if (t.kind !== "stem") return "";
    for (let i = 0; i < 4; i++) {
      if (Math.abs(i - t.index) < 2) continue;
      const s = ps[i]!.stem;
      if (STEM_COMBINES.some(([x, y]) => (x === s && y === t.char) || (y === s && x === t.char))) return `${POS_ZH[ORDER[i]!]}干${s}与${t.char}隔柱相合，合得`;
    }
    return "";
  };

  const side = (t: Target, f: Found | null, want: Element): SourceGuardSide => {
    if (!f) {
      const why = `四干和四支藏干均无${want}`;
      return { state: "缺", charZh: "", whereZh: "", noteZh: `源头缺：${why}` };
    }
    const pz = POS_ZH[ORDER[f.index]!];
    if (f.state === "弱") {
      const d = Math.abs(f.index - t.index);
      const gapZh = d >= 2 ? "隔柱" : `邻柱${f.kind === "stem" ? "天干" : "地支"}，不相连`;
      return { state: "弱", charZh: f.char, whereZh: `${pz}${f.kind === "stem" ? "干" : "支"}`, noteZh: `${gapZh}，有源头，力量弱（${f.char}属${want}，生${t.char}）` };
    }
    const whereZh = f.kind === "stem" ? `${pz}干` : `同柱${pz}支`;
    const how = f.kind === "stem" ? (f.index === t.index ? "同柱上下" : "天干相连") : "同柱上下，地支本气";
    return { state: f.state, charZh: f.char, whereZh, noteZh: `${f.char}（${want}）生${t.char}；${how}` };
  };

  return defs.map((d, k): SourceGuardRow => {
    const t = d.target;
    if (!t) {
      return { key: d.key, labelZh: d.labelZh, char: "", positionZh: "", tenGodZh: "", origin: { state: "虚", whereZh: "", side: "", noteZh: "", branches: [] }, source: { ...EMPTY, noteZh: `原局天干与地支藏干里没有${d.labelZh}` }, guard: { ...EMPTY }, effective: "都缺" };
    }
    const want = prev(t.element);
    const found = sources[k] ?? null;
    const hidden = hiddenByElement(ps.map(p => p.branch), want);
    const places = hidden.map(h => h.label).join("、");
    const source = side(t, found, want);
    if (places && !found) {
      source.state = "藏";
      source.charZh = Array.from(new Set(hidden.map(h => h.stem))).join("、");
      source.whereZh = places;
      source.noteZh = places + "，藏干，力量弱";
    } else if (places) {
      source.whereZh += "、" + places;
      source.noteZh += "；" + places + "（藏干，力量弱）";
    }
    const guard = guardOf(t);
    const gap = gapCombine(t);
    if (gap) source.noteZh = source.noteZh ? `${source.noteZh}；${gap}` : gap;
    const hasS = source.state === "有"; const hasG = guard.state === "有";
    const effective: SourceGuardRow["effective"] = hasS && hasG ? "都有效" : hasS ? "有源头" : source.state === "弱" ? "源头弱" : hasG ? "有护卫"
      : source.state === "藏" || guard.state === "藏" ? "藏而不显" : "都缺";
    const tenGodZh = d.key === "self" ? "日主" : tenGod(dm, t.kind !== "branch" ? (t.char as Stem) : HIDDEN_STEMS[t.char as Branch][0]!);
    return {
      key: d.key, labelZh: d.labelZh, char: t.char,
      positionZh: `${POS_ZH[ORDER[t.index]!]}${t.kind === "stem" ? "干" : t.kind === "hidden" ? "支" + ps[t.index]!.branch + "藏" : "支"}`,
      tenGodZh, origin: originOf(t), source, guard, effective,
    };
  });
}
