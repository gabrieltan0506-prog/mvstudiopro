/**
 * 护神受伤（站长 2026-12-04 裁定，引擎通用规则，不写死某个盘）。
 *
 * 1.11.0 起合不论化：贵点组不再取「相合化出财官」，改取「自合得库」（站长 2026-12-07）——同柱自合、坐下被合住的藏干是财官、
 * 天干是自己这一边的，天干直接得到坐下的财官，见 {@link nobleCombinesOf}。
 *
 * 贵点组：见 nobleCombinesOf。
 * 护神：与贵点组里的天干相邻（原局相邻两柱的天干）、五行生这个天干的另一个天干。
 * 大运（只看当令的天干那一半）或流年的天干来伤护神（流月不看）：
 * - 克护神的天干到（例：辛克乙）＝ 受伤：应在贵点所主的事上（财：破财；男命财为妻、女命官杀为夫：感情）。
 * - 与护神相合的天干到（例：庚合乙）＝ 可能受伤：力量轻；相合两干的名义五行在原局不旺时（天干与地支本气合计不到两个）更不容易合，写「可能」不写重。
 * - 护神在本柱有通根（本支藏干有同五行，例：乙坐未）只影响轻重说法，不取消判断。
 * - 护卫：护神（源头）生出来、能制克来者的字透在原局天干（不算它护住的贵点天干）时挡住，克降为「轻微」（mild）。
 *
 * 只做确定性识别，不含断语；断语与应期条目由合成层写。
 */
import { HIDDEN_STEMS, STEM_ELEMENT, BRANCH_ELEMENT, controls, generates, tenGod, type Element, type Stem } from "./constants";
import { STEM_COMBINES, guardOfStem, isNatalPosition, type PositionedPillar } from "./relations";
import type { CombinedElement } from "./combineElements";
import type { BaziChart } from "./chart";
import { getTimingContext, type TimingOptions } from "./timing";

type NatalPos = "year" | "month" | "day" | "hour";
const ORDER: NatalPos[] = ["year", "month", "day", "hour"];
const POS_ZH: Record<NatalPos, string> = { year: "年", month: "月", day: "日", hour: "时" };

export type NobleKind = "财" | "官杀";

export interface NobleGuardian {
  /** 贵点组（自合得库，见 nobleCombinesOf） */
  noble: CombinedElement;
  nobleKind: NobleKind;
  /** 被护的贵点天干 */
  protected: { position: NatalPos; stem: Stem };
  /** 护神 */
  guardian: { position: NatalPos; stem: Stem; element: Element };
  /** 护神在本柱通根 */
  rooted: boolean;
  /** 「月干乙护住年干丙（源头；……）」 */
  labelZh: string;
}

function nobleKindOf(dm: Stem, el: Element): NobleKind | null {
  const g = tenGod(dm, ({ 木: "甲", 火: "丙", 土: "戊", 金: "庚", 水: "壬" } as const)[el]);
  if (g === "正财" || g === "偏财") return "财";
  if (g === "正官" || g === "七杀") return "官杀";
  return null;
}

/**
 * 贵点组（不看有没有护神）。1.11.0 起合不论化，改取「自合得库」（站长 2026-12-07）：原局同柱自合，坐下被合住的藏干对日主是财或官杀、
 * 天干是自己这一边（日主、印、食伤）——天干直接得到坐下的财官，贵点取被合住的那个藏干（五行按字面，不论化）。
 * 印与食伤同柱自合（只讲贵气）这一类是否也算贵点、护神受伤应在何事，待裁定，暂不给。
 */
export function nobleCombinesOf(chart: Pick<BaziChart, "natal" | "dayMaster">): Array<{ noble: CombinedElement; nobleKind: NobleKind }> {
  const dm = chart.dayMaster.stem;
  const out: Array<{ noble: CombinedElement; nobleKind: NobleKind }> = [];
  for (const sc of chart.natal.selfCombines ?? []) {
    if (!isNatalPosition(sc.position) || sc.effective === false) continue;
    const hg = tenGod(dm, sc.hiddenStem);
    const kind: NobleKind | null = hg === "正财" || hg === "偏财" ? "财" : hg === "正官" || hg === "七杀" ? "官杀" : null;
    if (!kind) continue;
    const sg = sc.position === "day" ? null : tenGod(dm, sc.stem);
    const own = sg === null || sg === "正印" || sg === "偏印" || sg === "食神" || sg === "伤官";
    if (!own) continue;
    out.push({
      nobleKind: kind,
      noble: {
        source: "combine", via: "selfCombine", element: STEM_ELEMENT[sc.hiddenStem], positions: [sc.position], stems: [sc.stem, sc.hiddenStem],
        labelZh: `${sc.ganzhi}自合（${sc.stem}合${sc.branch}中${sc.hiddenStem}，天干直接得到坐下的${kind === "财" ? "财" : "官"}）`,
      },
    });
  }
  return out;
}

/** 找出「贵点组 + 护神」：护神 = 与贵点天干相邻、且生它的天干（贵点组为空时返回空数组） */
export function findNobleGuardians(chart: Pick<BaziChart, "pillars" | "natal" | "dayMaster">): NobleGuardian[] {
  const out: NobleGuardian[] = [];
  const seen = new Set<string>();
  for (const { noble: c, nobleKind: kind } of nobleCombinesOf(chart)) {
    // 贵点组里在天干上的字：自合是本柱干；五合是两个天干
    const stems: Array<{ position: NatalPos; stem: Stem }> = c.via === "selfCombine"
      ? [{ position: c.positions[0] as NatalPos, stem: c.stems[0] }]
      : c.positions.map((p, i) => ({ position: p as NatalPos, stem: c.stems[i]! }));
    for (const s of stems) {
      const i = ORDER.indexOf(s.position);
      for (const j of [i - 1, i + 1]) {
        if (j < 0 || j > 3) continue;
        const gp = ORDER[j]!;
        if (c.positions.indexOf(gp) >= 0) continue; // 贵点组自己的字不算护神
        const g = chart.pillars[gp].stem as Stem;
        if (!generates(STEM_ELEMENT[g], STEM_ELEMENT[s.stem])) continue;
        const key = `${gp}>${s.position}>${c.labelZh}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const branch = chart.pillars[gp].branch;
        const rooted = HIDDEN_STEMS[branch].some((h) => STEM_ELEMENT[h] === STEM_ELEMENT[g]);
        out.push({
          noble: c, nobleKind: kind, protected: s,
          guardian: { position: gp, stem: g, element: STEM_ELEMENT[g] },
          rooted,
          labelZh: `${POS_ZH[gp]}干${g}护住${POS_ZH[s.position]}干${s.stem}（源头；${c.labelZh}）`,
        });
      }
    }
  }
  return out;
}

export interface GuardianHurt {
  year: number;
  /** 大运（当令的天干那一半）或流年 */
  layer: "luck" | "annual";
  /** 来的天干 */
  stem: Stem;
  ganzhi: string;
  /** hurt = 克护神（源头）（受伤）；mild = 克它但原局有它的护卫挡住（轻微）；maybe = 合护神（源头）（可能受伤） */
  severity: "hurt" | "mild" | "maybe";
  /** 挡住的护卫（mild 时） */
  guardZh?: string;
  guardian: NobleGuardian;
  /** 合护神时：相合两干的名义五行在原局不旺（更不容易合） */
  combineWeak?: boolean;
  /** 「流年辛克月干乙（护神，坐未有根），乙护住年干丙（……）」 */
  reasonZh: string;
}

/** 原局天干 + 地支本气里某五行的个数 */
function natalCount(chart: Pick<BaziChart, "pillars">, el: Element): number {
  let n = 0;
  for (const p of ORDER) {
    if (STEM_ELEMENT[chart.pillars[p].stem as Stem] === el) n++;
    if (BRANCH_ELEMENT[chart.pillars[p].branch as keyof typeof BRANCH_ELEMENT] === el) n++;
  }
  return n;
}

function combineOf(a: Stem, b: Stem): Element | null {
  for (const c of STEM_COMBINES) {
    if ((c[0] === a && c[1] === b) || (c[0] === b && c[1] === a)) return c[2];
  }
  return null;
}

/** 某年大运（当令天干那一半）与流年天干对护神的伤（流月不看） */
export function guardianHurtsInYear(chart: BaziChart, guardians: readonly NobleGuardian[], year: number, timing: TimingOptions = {}): GuardianHurt[] {
  if (!guardians.length) return [];
  const ctx = getTimingContext(chart, { year }, timing);
  const annual = ctx.annualSpan.annual;
  const comers: Array<{ layer: "luck" | "annual"; stem: Stem; ganzhi: string }> = [{ layer: "annual", stem: annual.stem as Stem, ganzhi: annual.ganzhi }];
  for (const l of ctx.lucks) {
    if (!l.luck || l.activeParts.indexOf("stem") < 0 || (l as { monthAsLuck?: boolean }).monthAsLuck) continue;
    if (comers.some((c) => c.layer === "luck" && c.stem === l.luck!.stem)) continue;
    comers.push({ layer: "luck", stem: l.luck.stem as Stem, ganzhi: `${l.luck.stem}${l.luck.branch}` });
  }
  const out: GuardianHurt[] = [];
  for (const g of guardians) {
    const gs = g.guardian.stem;
    const root = g.rooted ? `，坐${chart.pillars[g.guardian.position].branch}有根` : "";
    const tail = `${gs}护住${POS_ZH[g.protected.position]}干${g.protected.stem}（${g.noble.labelZh}）`;
    for (const c of comers) {
      const who = c.layer === "luck" ? `大运${c.ganzhi}的天干${c.stem}` : `流年${c.ganzhi}的天干${c.stem}`;
      if (controls(STEM_ELEMENT[c.stem], g.guardian.element)) {
        // 护卫（站长 2026-12-04）：源头生出来、能制克来者的字透在原局天干（不算它护住的那个贵点天干），挡住，降为轻微
        const natal: PositionedPillar[] = ORDER.map((p) => ({ position: p, stem: chart.pillars[p].stem as Stem, branch: chart.pillars[p].branch as PositionedPillar["branch"] }));
        const guard = guardOfStem(natal, { position: g.guardian.position, stem: gs }, [g.protected.position]);
        if (guard) {
          out.push({ year, layer: c.layer, stem: c.stem, ganzhi: c.ganzhi, severity: "mild", guardZh: guard, guardian: g, reasonZh: `${who}克${POS_ZH[g.guardian.position]}干${gs}（护神（源头）${root}），${tail}；原局${guard}是${gs}的护卫，挡住了——伤害轻微` });
        } else {
          out.push({ year, layer: c.layer, stem: c.stem, ganzhi: c.ganzhi, severity: "hurt", guardian: g, reasonZh: `${who}克${POS_ZH[g.guardian.position]}干${gs}（护神（源头）${root}），${tail}——护神（源头）受伤` });
        }
        continue;
      }
      const el = combineOf(c.stem, gs);
      if (el) {
        const weak = natalCount(chart, el) < 2;
        out.push({
          year, layer: c.layer, stem: c.stem, ganzhi: c.ganzhi, severity: "maybe", guardian: g, ...(weak ? { combineWeak: true } : {}),
          reasonZh: `${who}合${POS_ZH[g.guardian.position]}干${gs}（护神（源头）${root}），${tail}——护神（源头）可能受伤${weak ? `（${el}在原局不旺，不容易合，力量轻）` : "（合比克轻）"}`,
        });
      }
    }
  }
  return out;
}
