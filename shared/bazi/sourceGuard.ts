/**
 * 源头与护卫（1.10.0 起，站长 2026-12-05 定案）。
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
 * - 藏：同柱地支的藏干（非本气）；与「弱」同时存在时取「弱」，说明里两样都提；
 * - 缺：都没有。
 * 护卫只分 有 / 藏 / 缺（不设「弱」）：只认相连天干与同柱地支本气；护卫是「生出来的字」，要透出来才算——
 * - 本字是天干时，同柱藏干不算护卫，记「缺」，说明写「同柱藏某，不透，不算护卫」；
 * - 本字是地支时，它自己的藏干记「藏」，说明写「自己藏着某，被克时制不绝」（只保它自己不被制绝）。
 * 隔柱天干与本字五合的，只在说明里注「隔柱相合，合得」。
 *
 * effective 取值：源头有且护卫有＝都有效；源头有、护卫非有＝有源头；源头弱（不论护卫）＝源头弱；
 * 源头藏 / 缺而护卫有＝有护卫；两侧都缺＝都缺；其余（有一侧是藏）＝藏而不显。
 * 被护的对象不能反过来当它源头的护卫（乙生丙，丙是印这一行的本字、以乙为源头，丙就不算乙的护卫）。
 *
 * 只做确定性识别，不含断语。
 */
import { BRANCH_ELEMENT, ELEMENTS, HIDDEN_STEMS, STEM_ELEMENT, tenGod, type Branch, type Element, type Stem } from "./constants";
import { STEM_COMBINES } from "./relations";
import type { BaziChart } from "./chart";

export type SourceGuardState = "有" | "弱" | "藏" | "缺";
export interface SourceGuardSide { state: SourceGuardState; charZh: string; whereZh: string; noteZh: string }
export interface SourceGuardRow {
  key: "self" | "wealth" | "officer" | "seal";
  /** 自身 / 财 / 官 / 印 */
  labelZh: string;
  /** 本字，如 丙；这一类在原局天干与地支本气里都没有时为空 */
  char: string;
  /** 年干 / 时支 … */
  positionZh: string;
  tenGodZh: string;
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

interface Target { index: number; kind: "stem" | "branch"; char: string; element: Element }
interface Found { state: SourceGuardState; index: number; kind: "stem" | "branch" | "hidden"; char: string; /** 源头为「弱」时同柱另有的藏干（只供说明） */ alsoHidden?: string; /** 天干本字的同柱藏干：不透，不算护卫（只供说明） */ hiddenOnly?: string }

const next = (el: Element): Element => ELEMENTS[(ELEMENTS.indexOf(el) + 1) % 5]!;
const prev = (el: Element): Element => ELEMENTS[(ELEMENTS.indexOf(el) + 4) % 5]!;
/** 克 el 的五行 */
const controllerOf = (el: Element): Element => ELEMENTS[(ELEMENTS.indexOf(el) + 3) % 5]!;
/** el 所克的五行 */
const controlledBy = (el: Element): Element => ELEMENTS[(ELEMENTS.indexOf(el) + 2) % 5]!;

const EMPTY: SourceGuardSide = { state: "缺", charZh: "", whereZh: "", noteZh: "" };

/**
 * 四行的源头与护卫（自身、财、官、印，顺序固定）。
 * 财、官、印各取原局透干的那个字（多个取离日主近的，同样近时取月干）；都不透取地支本气里的（先日支，再近的）；再没有则该行为空。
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
    return null;
  };

  const defs: Array<{ key: SourceGuardRow["key"]; labelZh: string; target: Target | null }> = [
    { key: "self", labelZh: "自身", target: { index: DAY, kind: "stem", char: dm, element: dmEl } },
    { key: "wealth", labelZh: "财", target: pick(controlledBy(dmEl)) },
    { key: "officer", labelZh: "官", target: pick(controllerOf(dmEl)) },
    { key: "seal", labelZh: "印", target: pick(prev(dmEl)) },
  ];

  /** 在相连天干、同柱上下里找五行为 want 的字；skip 为不许取的天干位置 */
  const find = (t: Target, want: Element, skip: readonly number[] = [], role: "源头" | "护卫" = "源头"): Found | null => {
    const own = ps[t.index]!;
    if (t.kind === "stem") {
      for (const i of [t.index - 1, t.index + 1]) {
        if (i < 0 || i > 3 || skip.indexOf(i) >= 0) continue;
        if (STEM_ELEMENT[ps[i]!.stem] === want) return { state: "有", index: i, kind: "stem", char: ps[i]!.stem };
      }
      if (BRANCH_ELEMENT[own.branch] === want) return { state: "有", index: t.index, kind: "branch", char: own.branch };
    } else if (skip.indexOf(t.index) < 0 && STEM_ELEMENT[own.stem] === want) {
      return { state: "有", index: t.index, kind: "stem", char: own.stem };
    }
    const hidden = HIDDEN_STEMS[own.branch].slice(1).find((h) => STEM_ELEMENT[h] === want);
    // 源头的「弱」：不相连的天干、别的柱的地支本气（由近到远，先天干后地支）
    if (role === "源头") {
      const far: Found[] = [];
      for (let i = 0; i < 4; i++) {
        const d = Math.abs(i - t.index);
        if (i !== t.index && !(t.kind === "stem" && d === 1) && STEM_ELEMENT[ps[i]!.stem] === want) far.push({ state: "弱", index: i, kind: "stem", char: ps[i]!.stem });
      }
      for (let i = 0; i < 4; i++) {
        if (i !== t.index && BRANCH_ELEMENT[ps[i]!.branch] === want) far.push({ state: "弱", index: i, kind: "branch", char: ps[i]!.branch });
      }
      far.sort((a, b) => Math.abs(a.index - t.index) - Math.abs(b.index - t.index) || (a.kind === b.kind ? 0 : a.kind === "stem" ? -1 : 1));
      if (far.length) return { ...far[0]!, ...(hidden ? { alsoHidden: hidden } : {}) };
    }
    if (!hidden) return null;
    // 护卫要透出来才算：天干本字的同柱藏干不算护卫（记缺，说明里点出）
    if (role === "护卫" && t.kind === "stem") return { state: "缺", index: t.index, kind: "hidden", char: "", hiddenOnly: hidden };
    return { state: "藏", index: t.index, kind: "hidden", char: hidden };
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

  const side = (t: Target, f: Found | null, role: "源头" | "护卫", want: Element, blocked: string): SourceGuardSide => {
    if (f && f.state === "缺" && f.hiddenOnly) {
      return { state: "缺", charZh: "", whereZh: "", noteZh: `护卫缺：同柱藏${f.hiddenOnly}，不透，不算护卫` };
    }
    if (!f) {
      const why = blocked || (t.kind === "stem" ? `相连的天干与同柱的地支里没有${want}` : `同柱的天干与本支藏干里没有${want}`);
      return { state: "缺", charZh: "", whereZh: "", noteZh: `${role}缺：${why}` };
    }
    const pz = POS_ZH[ORDER[f.index]!];
    if (f.state === "弱") {
      const d = Math.abs(f.index - t.index);
      const gapZh = d >= 2 ? "隔柱" : `邻柱${f.kind === "stem" ? "天干" : "地支"}，不相连`;
      const also = f.alsoHidden ? `；同柱另藏${f.alsoHidden}` : "";
      return { state: "弱", charZh: f.char, whereZh: `${pz}${f.kind === "stem" ? "干" : "支"}`, noteZh: `${gapZh}，有源头，力量弱（${f.char}属${want}，生${t.char}）${also}` };
    }
    const whereZh = f.kind === "stem" ? `${pz}干` : f.kind === "branch" ? `同柱${pz}支` : `同柱${pz}支${ps[f.index]!.branch}中`;
    const act = role === "源头" ? `${f.char}（${want}）生${t.char}` : `${t.char}生${f.char}（${want}），${want}能制${controllerOf(t.element)}`;
    if (f.kind === "hidden") {
      const noteZh = role === "源头"
        ? `同柱藏${f.char}（${want}），有源头，藏而不透`
        : `自己藏着${f.char}（${want}），被克时制不绝`;
      return { state: f.state, charZh: f.char, whereZh, noteZh };
    }
    const how = f.kind === "stem" ? (f.index === t.index ? "同柱上下" : "天干相连") : "同柱上下，地支本气";
    return { state: f.state, charZh: f.char, whereZh, noteZh: `${act}；${how}` };
  };

  return defs.map((d, k): SourceGuardRow => {
    const t = d.target;
    if (!t) {
      return { key: d.key, labelZh: d.labelZh, char: "", positionZh: "", tenGodZh: "", source: { ...EMPTY, noteZh: `原局天干与地支本气里没有${d.labelZh}` }, guard: { ...EMPTY }, effective: "都缺" };
    }
    const src = sources[k] ?? null;
    // 被护的对象不能反过来当它源头的护卫：别的行以本字为源头（天干相连）时，那一行的本字不算本字的护卫
    const skip: number[] = [];
    let blocked = "";
    defs.forEach((o, j) => {
      const ot = o.target; const os = sources[j];
      if (j === k || !ot || !os || ot.kind !== "stem") return;
      if (os.kind === (t.kind === "stem" ? "stem" : "branch") && os.index === t.index && os.char === t.char) {
        skip.push(ot.index);
        if (ot.element === next(t.element) && Math.abs(ot.index - t.index) <= 1) blocked = `${POS_ZH[ORDER[ot.index]!]}干${ot.char}是${t.char}护着的对象，不算${t.char}的护卫`;
      }
    });
    const grd = find(t, next(t.element), skip, "护卫");
    const source = side(t, src, "源头", prev(t.element), "");
    const guard = side(t, grd, "护卫", next(t.element), grd ? "" : blocked);
    if (guard.state === "缺" && grd?.hiddenOnly && blocked) guard.noteZh = `${guard.noteZh}；${blocked}`;
    const gap = gapCombine(t);
    if (gap) source.noteZh = source.noteZh ? `${source.noteZh}；${gap}` : gap;
    const hasS = source.state === "有"; const hasG = guard.state === "有";
    const effective: SourceGuardRow["effective"] = hasS && hasG ? "都有效" : hasS ? "有源头" : source.state === "弱" ? "源头弱" : hasG ? "有护卫"
      : source.state === "藏" || guard.state === "藏" ? "藏而不显" : "都缺";
    const tenGodZh = d.key === "self" ? "日主" : tenGod(dm, t.kind === "stem" ? (t.char as Stem) : HIDDEN_STEMS[t.char as Branch][0]!);
    return {
      key: d.key, labelZh: d.labelZh, char: t.char,
      positionZh: `${POS_ZH[ORDER[t.index]!]}${t.kind === "stem" ? "干" : "支"}`,
      tenGodZh, source, guard, effective,
    };
  });
}
