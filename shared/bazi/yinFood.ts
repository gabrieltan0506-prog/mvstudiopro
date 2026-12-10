/**
 * 印合 / 印制食伤：伤官配印还是枭神夺食（站长 2026-12-04，按主体系取法；正偏印都算，按作用判断）。
 *
 * 先找印与食伤的「合」与「制」：
 * - 合：同柱自合（柱干与本支藏干一印一食伤，如戊日主见丙戌：丙偏印合戌中辛伤官）、天干五合（一印一食伤）。合则有情。
 * - 制：相邻两柱的天干一印一食伤（印克食伤）。
 * 再看被制的食伤在局中起什么作用：
 * - 起坏作用（原局有官杀、又没有财让它生——伤官要去克官）→ 伤官配印（好）；
 * - 起好作用（相邻有财，正在生财）→ 枭神夺食；
 * - 官杀、财都有时看食伤挨着谁：挨着财按生财，挨着官杀按克官；都不挨或都没有 → 待判。
 * 财、官杀都按天干与地支（含藏干）字面的字看（合不论化，相合不化出别的五行）。
 *
 * 只做确定性识别并给依据，不写断语。输入只用四柱与合的列表，网页 / PDF 的路线图也能用同一个判法。
 */
import { HIDDEN_STEMS, STEM_ELEMENT, controls, tenGod, type Branch, type Stem, type TenGod } from "./constants";
import { STEM_COMBINES } from "./relations";

type Pos = "year" | "month" | "day" | "hour";
const ORDER: Pos[] = ["year", "month", "day", "hour"];
const ZH: Record<Pos, string> = { year: "年", month: "月", day: "日", hour: "时" };

export type YinFoodVerdict = "伤官配印" | "枭神夺食" | "待判";

export interface YinFoodCombineInput {
  via: "selfCombine" | "stemCombine";
  positions: Pos[];
  /** 自合：[柱干, 支中藏干]；五合：[两干，与 positions 同序] */
  stems: [Stem, Stem];
}

export interface YinFoodCase {
  how: "合" | "制";
  via: "selfCombine" | "stemCombine" | "stemControl";
  yin: { position: Pos; stem: Stem; tenGod: TenGod; hidden: boolean };
  food: { position: Pos; stem: Stem; tenGod: TenGod; hidden: boolean };
  verdict: YinFoodVerdict;
  /** 「月干丙（偏印）合戌中辛（伤官）：原局有官杀、没有财，伤官要去克官——伤官配印（合则有情）」 */
  reasonZh: string;
}

const isYin = (g: TenGod) => g === "正印" || g === "偏印";
const isFood = (g: TenGod) => g === "食神" || g === "伤官";
const isWealth = (g: TenGod) => g === "正财" || g === "偏财";
const isOfficer = (g: TenGod) => g === "正官" || g === "七杀";

/** 某柱（干、支含藏干）有没有某类十神 */
function pillarHas(dm: Stem, gz: string, pred: (g: TenGod) => boolean, skipStem = false): boolean {
  const [s, b] = Array.from(gz) as [Stem, Branch];
  if (!skipStem && s && STEM_ELEMENT[s] && pred(tenGod(dm, s))) return true;
  return !!b && !!HIDDEN_STEMS[b] && HIDDEN_STEMS[b].some((h) => pred(tenGod(dm, h)));
}

export function judgeYinFood(pillars: Record<Pos, string>, combines: readonly YinFoodCombineInput[]): YinFoodCase[] {
  const dm = Array.from(pillars.day || "")[0] as Stem;
  if (!dm || !STEM_ELEMENT[dm]) return [];
  const stemOf = (p: Pos) => Array.from(pillars[p] || "")[0] as Stem;
  const has = (pred: (g: TenGod) => boolean) => ORDER.some((p) => pillarHas(dm, pillars[p], pred, p === "day"));
  const hasWealth = has(isWealth);
  const hasOfficer = has(isOfficer);
  const near = (p: Pos, pred: (g: TenGod) => boolean) => {
    const i = ORDER.indexOf(p);
    return [i - 1, i, i + 1].some((j) => j >= 0 && j < 4 && pillarHas(dm, pillars[ORDER[j]!], pred, ORDER[j] === "day"));
  };
  const verdictOf = (foodPos: Pos): { v: YinFoodVerdict; why: string } => {
    if (hasOfficer && !hasWealth) return { v: "伤官配印", why: "原局有官杀、没有财让它生，食伤要去克官（起坏作用）" };
    if (hasWealth && !hasOfficer) return { v: "枭神夺食", why: "原局有财，食伤正在生财（起好作用）" };
    if (hasWealth && hasOfficer) {
      const w = near(foodPos, isWealth);
      const o = near(foodPos, isOfficer);
      if (w && !o) return { v: "枭神夺食", why: "食伤挨着财，正在生财（起好作用）" };
      if (o && !w) return { v: "伤官配印", why: "食伤挨着官杀、不挨财，要去克官（起坏作用）" };
      return { v: "待判", why: "财、官杀都有，食伤生财还是克官要看岁运" };
    }
    return { v: "待判", why: "原局财、官杀都不见，食伤的作用要看岁运" };
  };
  const out: YinFoodCase[] = [];
  const push = (how: "合" | "制", via: YinFoodCase["via"], a: { position: Pos; stem: Stem; hidden: boolean }, b: { position: Pos; stem: Stem; hidden: boolean }) => {
    const ga = tenGod(dm, a.stem);
    const gb = tenGod(dm, b.stem);
    const yin = isYin(ga) && isFood(gb) ? a : isYin(gb) && isFood(ga) ? b : null;
    if (!yin) return;
    const food = yin === a ? b : a;
    if (food.position === "day" && !food.hidden) return; // 日干是日主
    if (yin.position === "day" && !yin.hidden) return;
    const { v, why } = verdictOf(food.position);
    const nm = (x: typeof a) => (x.hidden ? `${pillars[x.position][1]}中${x.stem}` : `${ZH[x.position]}干${x.stem}`);
    const tail = v === "伤官配印" ? `——伤官配印${how === "合" ? "（合则有情）" : ""}` : v === "枭神夺食" ? "——枭神夺食" : "——待判";
    out.push({
      how, via,
      yin: { ...yin, tenGod: tenGod(dm, yin.stem) },
      food: { ...food, tenGod: tenGod(dm, food.stem) },
      verdict: v,
      // 同柱自合的印与食伤：只讲贵气，不作财路（站长 2026-12-06 合不论化；原局按此判，岁运来合另按两面写）
      reasonZh: `${nm(yin)}（${tenGod(dm, yin.stem)}）${how}${nm(food)}（${tenGod(dm, food.stem)}）：${why}${tail}${via === "selfCombine" ? "；同柱自合只讲贵气（学问、谈吐、名声），不作财路" : ""}`,
    });
  };
  for (const c of combines) {
    if (c.via === "selfCombine") push("合", "selfCombine", { position: c.positions[0]!, stem: c.stems[0], hidden: false }, { position: c.positions[0]!, stem: c.stems[1], hidden: true });
    else push("合", "stemCombine", { position: c.positions[0]!, stem: c.stems[0], hidden: false }, { position: c.positions[1]!, stem: c.stems[1], hidden: false });
  }
  // 制：相邻两柱天干一印一食伤（已有合的那一对不重复算）
  for (let i = 0; i < 3; i++) {
    const p = ORDER[i]!;
    const q = ORDER[i + 1]!;
    const a = stemOf(p);
    const b = stemOf(q);
    if (!a || !b || !STEM_ELEMENT[a] || !STEM_ELEMENT[b]) continue;
    if (STEM_COMBINES.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) continue;
    if (!(controls(STEM_ELEMENT[a], STEM_ELEMENT[b]) || controls(STEM_ELEMENT[b], STEM_ELEMENT[a]))) continue;
    push("制", "stemControl", { position: p, stem: a, hidden: false }, { position: q, stem: b, hidden: false });
  }
  return out;
}

/** 引擎盘 → 判定（合取原局自合与生效的天干五合；合制不需要化） */
export function yinFoodOf(chart: {
  pillars: Record<Pos, { ganzhi: string }>;
  natal: { relations?: { stems?: ReadonlyArray<{ type: string; effective?: boolean; members: ReadonlyArray<{ position: string; char: string }> }> }; selfCombines?: ReadonlyArray<{ position: string; stem: Stem; hiddenStem: Stem }> };
}): YinFoodCase[] {
  const pillars = { year: chart.pillars.year.ganzhi, month: chart.pillars.month.ganzhi, day: chart.pillars.day.ganzhi, hour: chart.pillars.hour.ganzhi };
  const combines: YinFoodCombineInput[] = [];
  for (const s of chart.natal.selfCombines ?? []) if ((ORDER as string[]).indexOf(s.position) >= 0) combines.push({ via: "selfCombine", positions: [s.position as Pos], stems: [s.stem, s.hiddenStem] });
  for (const r of chart.natal.relations?.stems ?? []) {
    if (r.type !== "stemCombine" || r.effective === false) continue;
    const [a, b] = r.members;
    if (!a || !b || (ORDER as string[]).indexOf(a.position) < 0 || (ORDER as string[]).indexOf(b.position) < 0) continue;
    combines.push({ via: "stemCombine", positions: [a.position as Pos, b.position as Pos], stems: [a.char as Stem, b.char as Stem] });
  }
  return judgeYinFood(pillars, combines);
}

