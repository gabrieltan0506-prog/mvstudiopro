/**
 * 岁运食伤来生财的判定（1.11.0 起）。
 *
 * 通则：岁运来的字，先看它对原局的合、穿、冲，再论它生什么。食伤的字到位，且没有被穿坏、没有被合住，才算食伤生财。
 * 逐字判（流年干、流年支、当令的大运干或支，各看各的）：
 * - 地支的食伤（如土日主见申、酉）：与原局地支相穿、相冲、相刑（1.11.0 起按站长 2026-12-06 晚裁定：轻的照写并提醒，重的写「受伤重」）——
 *     穿：按关系表的穿的轻重（harmWeight）——穿得轻 → 照算，提醒小波动；不轻 → 受伤重（这一路生不了财，留意破财）；
 *     冲、刑：按引擎力量口径比来的字一方与原局那个字一方——来的字一方明显强 → 轻，照算并提醒；否则 → 受伤重
 *     （冲看力量：相当时互相耗，弱的一方受伤；刑一定有耗；食伤生财见冲则散）；
 *     穿的条件待判 → 待定；没有穿冲刑 → 算。
 * - 天干的食伤（如土日主见庚、辛）：被原局天干冲克（无合）→ 受伤重；食伤是克的一方（如庚冲甲）→ 食伤不受伤，照算（被冲的字另读）；与原局天干相合时看被合的是什么——
 *     合的是官杀 → 算，而且一格两用（食伤合官，同时生财）；
 *     合的是印 → 不算（食伤被印合住，不去生财）；
 *   没有相合 → 算。
 * - 三会、半会不作依据：凑齐同方三字既不让它算，也不替它挡穿；每个字只按自己与原局的关系判。
 * - 地支的食伤与原局地支六合、暗合（依主体系口径，比照天干）：六合先判巳申、午未的力量（化掉、制住的这一路得不到）；
 *   相当的看合住的是什么——合印这一路财来得慢，合官杀一格两用，合财照得财论；其余待定。
 * - （旧）地支的食伤与原局地支暗合、六合的，这里不下结论（status = undetermined），只把关系列出来，留给上层或人工看。
 * - 「受伤重」（status = blocked）即站长 2026-12-05 取法里「酉来穿戌不算」的那一类：判定上照旧不算这一路生财，
 *   文字不写「不算」，写「受伤重」。
 * 前提：原局有财（天干或地支藏干里有财星）；原局无财的不出判定。
 *
 * 只做确定性识别，不含断语、不给年份吉凶。「算」只表示这一年有食伤生财这一路，得多少由上层另看。
 */
import { BRANCH_ELEMENT, HIDDEN_STEMS, STEM_ELEMENT, controls, generates, tenGod, type Branch, type Stem, type TenGod } from "./constants";
import { harmWordZh, isDirectionalRelation, isNatalPosition, type BranchRelation, type Position, type PositionedPillar, type RelationSet } from "./relations";
import { branchPartyForce, compareForce } from "./strength";
import type { HiddenCombine } from "./extras";
import { isMonthAsLuckLayer } from "./balance";

type NatalPos = "year" | "month" | "day" | "hour";
const NATAL: readonly NatalPos[] = ["year", "month", "day", "hour"];
const POS_ZH: Record<string, string> = { year: "年", month: "月", day: "日", hour: "时", luck: "大运", annual: "流年" };

export type FoodWealthStatus = "counts" | "blocked" | "undetermined";
export type FoodWealthReason =
  /** 到位，未被穿、未被合住 */
  | "clear"
  /** 食伤合官杀：算，一格两用 */
  | "combinesOfficer"
  /** 被印合住：不算 */
  | "combinedBySeal"
  /** 与原局地支相穿，受伤重（判定上不算这一路生财） */
  | "harmed"
  /** 与原局地支相冲，受伤重 */
  | "clashed"
  /** 与原局地支相刑，受伤重 */
  | "punished"
  /** 与原局地支相穿 / 相冲 / 相刑但轻：照算，另给提醒 */
  | "hurtLight"
  /** 穿的条件待判 */
  | "harmPending"
  /** 与原局地支六合：不下结论 */
  | "otherRelation";

export interface FoodWealthArrival {
  /** 来的字在哪一层 */
  layer: "luck" | "annual";
  kind: "stem" | "branch";
  char: Stem | Branch;
  /** 来的字的十神（地支取本气） */
  tenGod: TenGod;
  status: FoodWealthStatus;
  reason: FoodWealthReason;
  /** 一格两用：食伤合官，同时生财 */
  dualUse: boolean;
  /** 被穿、冲、刑时的轻重：light = 照算并提醒；heavy = 受伤重 */
  hurt?: "light" | "heavy";
  /** 轻的那一条的提醒（「与月支戌相穿，穿得轻，留意小波动」） */
  reminderZh?: string;
  /** 起决定作用的那条关系的另一方（原局的字） */
  partner?: { position: NatalPos; char: string; tenGod: TenGod | "日主" };
  /** 「流年干庚（食神）到：合年干乙（正官），食神合官，同时生财，一格两用——算食伤生财」 */
  lineZh: string;
}

const isFood = (g: TenGod) => g === "食神" || g === "伤官";
const isWealth = (g: TenGod) => g === "正财" || g === "偏财";
const isOfficer = (g: TenGod) => g === "正官" || g === "七杀";
const isSeal = (g: TenGod) => g === "正印" || g === "偏印";

/** 原局有没有财（天干、地支藏干；日主不计） */
export function natalHasWealth(chart: { dayMaster: { stem: Stem }; pillars: Record<NatalPos, { stem: Stem; branch: Branch }> }): boolean {
  const dm = chart.dayMaster.stem;
  return NATAL.some((p) => {
    const d = chart.pillars[p];
    if (p !== "day" && isWealth(tenGod(dm, d.stem))) return true;
    return HIDDEN_STEMS[d.branch].some((h) => isWealth(tenGod(dm, h)));
  });
}

/**
 * 某年岁运里的食伤逐字判「算不算食伤生财」。
 * y.relations 须是该年「原局 + 当令的大运 + 流年」的关系表（getYearsContext 的结果可直接传）；
 * luckLayers 是当令的大运柱（带 only 的只看那一半）。原局无财返回空数组。
 */
export function foodWealthArrivals(
  chart: { dayMaster: { stem: Stem }; pillars: Record<NatalPos, { stem: Stem; branch: Branch }> },
  y: { annual: { stem: Stem; branch: Branch }; luckLayers?: readonly PositionedPillar[]; relations: RelationSet; hiddenCombines?: readonly HiddenCombine[]; monthAsLuck?: unknown },
): FoodWealthArrival[] {
  if (!natalHasWealth(chart)) return [];
  const dm = chart.dayMaster.stem;
  const me = STEM_ELEMENT[dm];
  const comers: Array<{ layer: "luck" | "annual"; kind: "stem" | "branch"; char: Stem | Branch }> = [
    { layer: "annual", kind: "stem", char: y.annual.stem },
    { layer: "annual", kind: "branch", char: y.annual.branch },
  ];
  for (const l of y.luckLayers ?? []) {
    if (l.position !== "luck" || isMonthAsLuckLayer(chart, y, l)) continue;
    if (l.only !== "branch" && !comers.some((c) => c.layer === "luck" && c.kind === "stem" && c.char === l.stem)) comers.push({ layer: "luck", kind: "stem", char: l.stem });
    if (l.only !== "stem" && !comers.some((c) => c.layer === "luck" && c.kind === "branch" && c.char === l.branch)) comers.push({ layer: "luck", kind: "branch", char: l.branch });
  }
  const godOfNatal = (pos: Position, char: string, kind: "stem" | "branch"): TenGod | "日主" =>
    kind === "stem" ? (pos === "day" ? "日主" : tenGod(dm, char as Stem)) : tenGod(dm, HIDDEN_STEMS[char as Branch][0]!);
  // 力量比较用的全部柱：原局 + 当令的大运 + 流年（岁运字本身不计分，见 strength.branchPartyForce）
  const allPillars: PositionedPillar[] = [
    ...NATAL.map((p) => ({ position: p, stem: chart.pillars[p].stem, branch: chart.pillars[p].branch })),
    ...(y.luckLayers ?? []).filter((l) => l.position === "luck"),
    { position: "annual", stem: y.annual.stem, branch: y.annual.branch },
  ];
  /** 冲、刑：来的字一方是否明显强（引擎力量口径，倍数缺省 1.5）——强则来的字不受伤，算轻 */
  const comerStronger = (c: { layer: string; char: string }, r: BranchRelation): boolean => {
    const self = allPillars.find((p) => p.position === c.layer);
    const m = r.members.find((x) => isNatalPosition(x.position));
    const other = m ? allPillars.find((p) => p.position === m.position) : undefined;
    if (!self || !other) return false;
    const fa = branchPartyForce(self, BRANCH_ELEMENT[self.branch], allPillars, [other.position]);
    const fb = branchPartyForce(other, BRANCH_ELEMENT[other.branch], allPillars, [self.position]);
    return compareForce(fa, fb) === "A";
  };
  const out: FoodWealthArrival[] = [];
  for (const c of comers) {
    const el = c.kind === "stem" ? STEM_ELEMENT[c.char as Stem] : BRANCH_ELEMENT[c.char as Branch];
    if (!generates(me, el)) continue;
    const god = c.kind === "stem" ? tenGod(dm, c.char as Stem) : tenGod(dm, HIDDEN_STEMS[c.char as Branch][0]!);
    if (!isFood(god)) continue;
    const who = `${POS_ZH[c.layer]}${c.kind === "stem" ? "干" : "支"}${c.char}（${god}）`;
    const at = (p: Position, ch: string, k: "stem" | "branch") => `${POS_ZH[p] ?? p}${k === "stem" ? "干" : "支"}${ch}`;
    const base = { layer: c.layer, kind: c.kind, char: c.char, tenGod: god };
    if (c.kind === "stem") {
      // 天干：看它合了原局的谁（生效的五合；大运不当令的一半、运岁之间的不算）
      const partners = y.relations.stems
        .filter((r) => r.type === "stemCombine" && r.effective !== false && r.members.length === 2
          && r.members.some((m) => m.position === c.layer && m.char === c.char) && r.members.some((m) => isNatalPosition(m.position)))
        .map((r) => r.members.find((m) => isNatalPosition(m.position))!)
        .map((m) => ({ position: m.position as NatalPos, char: m.char, tenGod: godOfNatal(m.position, m.char, "stem") }));
      // 天干相冲（甲庚、乙辛、丙壬、丁癸）：食伤生财见冲则散——受伤重
      const clash = y.relations.stems.find((r) => r.type === "stemClash" && r.effective !== false && r.members.length === 2
        && r.members.some((m) => m.position === c.layer && m.char === c.char) && r.members.some((m) => isNatalPosition(m.position)));
      const seal = partners.find((p) => p.tenGod !== "日主" && isSeal(p.tenGod));
      const officer = partners.find((p) => p.tenGod !== "日主" && isOfficer(p.tenGod));
      if (clash && !seal && !officer) {
        const m = clash.members.find((x) => isNatalPosition(x.position))!;
        const p = { position: m.position as NatalPos, char: m.char, tenGod: godOfNatal(m.position, m.char, "stem") };
        if (controls(STEM_ELEMENT[c.char as Stem], STEM_ELEMENT[m.char as Stem])) {
          // 食伤是克的一方（如戊日主见庚，庚冲甲；站长定向按主体系：天干四冲就是克）：食伤本身不受伤，
          // 不因此判食伤生财不成立；被冲那个字怎么读另见 combineReading.yearStemClashReadings
          out.push({ ...base, status: "counts", reason: "clear", dualUse: false,
            lineZh: `${who}到：去冲${at(p.position, p.char, "stem")}，食伤是克的一方、本身不受伤——算食伤生财` });
        } else {
          out.push({ ...base, status: "blocked", reason: "clashed", dualUse: false, hurt: "heavy", partner: p,
            lineZh: `${who}到：被${at(p.position, p.char, "stem")}冲克，受伤重——这一路生财受伤重，留意破财` });
        }
      } else if (seal) {
        out.push({ ...base, status: "blocked", reason: "combinedBySeal", dualUse: false, partner: seal,
          lineZh: `${who}到：被${at(seal.position, seal.char, "stem")}（${seal.tenGod}）合住，食伤被印合住，这一年这一路不去生财` });
      } else if (officer) {
        out.push({ ...base, status: "counts", reason: "combinesOfficer", dualUse: true, partner: officer,
          lineZh: `${who}到：合${at(officer.position, officer.char, "stem")}（${officer.tenGod}），食伤合官，同时生财，一格两用——算食伤生财` });
      } else {
        out.push({ ...base, status: "counts", reason: "clear", dualUse: false, lineZh: `${who}到：没有被原局的字合住——算食伤生财` });
      }
      continue;
    }
    // 地支：先看穿，再看冲、刑，最后六合；三会、半会不作依据（既不让它算，也不替它挡穿）
    const rels = y.relations.branches.filter((r) => !isDirectionalRelation(r) && r.effective !== false
      && r.members.some((m) => m.position === c.layer && m.char === c.char) && r.members.some((m) => isNatalPosition(m.position)));
    const partnerOf = (r: (typeof rels)[number]) => {
      const m = r.members.find((x) => isNatalPosition(x.position))!;
      return { position: m.position as NatalPos, char: m.char, tenGod: godOfNatal(m.position, m.char, "branch") };
    };
    const harms = rels.filter((r) => r.type === "harm" && r.conditionStatus !== "notMet" && r.conditionStatus !== "pending");
    const harmPending = rels.find((r) => r.type === "harm" && r.conditionStatus === "pending");
    const clashes = rels.filter((r) => (r.type === "sixClash" || r.type === "punishment" || r.type === "triplePunishment") && r.conditionStatus !== "notMet"
      && r.members.length === 2);
    const sixCombine = rels.find((r) => r.type === "sixCombine" && r.members.length === 2 && r.conditionStatus !== "notMet");
    // 暗合（午亥、寅丑、卯申、子巳）：与六合一样是合住，比照天干看合住谁的取法未定，列待定
    const hidden = (y.hiddenCombines ?? []).find((h) => h.members.some((m) => m.position === c.layer && m.char === c.char)
      && h.members.some((m) => isNatalPosition(m.position)) && h.effective !== false);
    // 每条穿冲刑判轻重；有一条重就按重
    const hurts = [
      // 穿得轻（harmWeight = light）、穿太岁（流年支穿年支，力量小）都按轻
      // 伤在来的食伤本身（如火土燥、戌克酉）：不套「穿太岁力量小」（那是太岁受穿轻）；戌克酉一律按受伤重
      ...harms.map((r) => {
        const selfHurt = r.to === c.layer;
        const xuKeYou = selfHurt && c.char === "酉" && r.members.some((m) => m.char === "戌");
        const partner = r.members.find((m) => isNatalPosition(m.position));
        const word = xuKeYou ? `被${partner?.char ?? "戌"}克（火土燥，论穿）` : `相${harmWordZh(c.char, partner?.char ?? "")}`;
        const heavy = xuKeYou ? true : selfHurt ? r.harmWeight !== "light" : r.harmWeight !== "light" && r.taiSui !== "minor";
        return { r, word, heavy, reason: "harmed" as const };
      }),
      ...clashes.map((r) => ({ r, word: r.type === "sixClash" ? "相冲" : "相刑", heavy: !comerStronger(c, r), reason: (r.type === "sixClash" ? "clashed" : "punished") as FoodWealthReason })),
    ];
    const heavy = hurts.find((h) => h.heavy);
    if (heavy) {
      const p = partnerOf(heavy.r);
      const rel = heavy.word.startsWith("被") ? `${heavy.word}` : `与${at(p.position, p.char, "branch")}${heavy.word}`;
      out.push({ ...base, status: "blocked", reason: heavy.reason, dualUse: false, hurt: "heavy", partner: p,
        lineZh: `${who}到：${rel}，受伤重——这一路生财受伤重，留意破财` });
    } else if (hurts.length) {
      const h = hurts[0]!;
      const p = partnerOf(h.r);
      const lightZh = h.reason === "harmed" ? `${h.word.slice(1)}得轻` : `${h.word.slice(1)}得轻（来的字一方力量明显大）`;
      const reminderZh = `与${at(p.position, p.char, "branch")}${h.word}，${lightZh}，留意小波动`;
      out.push({ ...base, status: "counts", reason: "hurtLight", dualUse: false, hurt: "light", partner: p, reminderZh,
        lineZh: `${who}到：${reminderZh}——照算食伤生财` });
    } else if (harmPending) {
      const p = partnerOf(harmPending);
      out.push({ ...base, status: "undetermined", reason: "harmPending", dualUse: false, partner: p,
        lineZh: `${who}到：与${at(p.position, p.char, "branch")}相穿的条件待判——食伤生财这一路待定` });
    } else if (sixCombine || hidden) {
      // 地支食伤与原局六合、暗合（依主体系口径：地支六合与天干五合同理，暗合即藏干的五合）：
      // 六合先按巳申、午未、卯戌的力量判——化掉、制住的照那个结果；相当的再比照天干看合住的是什么
      const fx = sixCombine?.combineEffect;
      const p = sixCombine ? partnerOf(sixCombine) : (() => {
        const m = hidden!.members.find((x) => isNatalPosition(x.position))!;
        const idx = hidden!.members.indexOf(m);
        const pair = hidden!.stemPairs[0]!;
        const natalStem = idx === 0 ? pair.a.stem : pair.b.stem;
        return { position: m.position as NatalPos, char: m.char, tenGod: tenGod(dm, natalStem) as TenGod | "日主" };
      })();
      const rel = `与${at(p.position, p.char, "branch")}${sixCombine ? "六合" : "暗合"}`;
      const gone = (fx === "siBecomesMetal" && c.char === "巳") || fx === "ashes";
      if (gone) {
        const why = fx === "ashes" ? "午未合化成灰" : "申旺，巳随金走";
        out.push({ ...base, status: "blocked", reason: "otherRelation", dualUse: false, hurt: "heavy", partner: p,
          lineZh: `${who}到：${rel}，${why}——这一路得不到` });
      } else if (fx === "siControlsShen" && c.char === "申") {
        // 巳火旺制申，制不绝（依主体系口径：申中壬护申，只写受制）
        out.push({ ...base, status: "counts", reason: "hurtLight", dualUse: false, hurt: "light", partner: p,
          reminderZh: `${rel}，巳火旺，申受制（制不绝）`,
          lineZh: `${who}到：${rel}，巳火旺，申受制（制不绝）——这一路财来得少` });
      } else if (p.tenGod !== "日主" && isSeal(p.tenGod)) {
        out.push({ ...base, status: "blocked", reason: "combinedBySeal", dualUse: false, partner: p,
          lineZh: `${who}到：${rel}，被${p.tenGod}合住——这一年本事用在正路、受规矩管着，这一路财来得慢` });
      } else if (p.tenGod !== "日主" && isOfficer(p.tenGod)) {
        out.push({ ...base, status: "counts", reason: "combinesOfficer", dualUse: true, partner: p,
          lineZh: `${who}到：${rel}，合的是${p.tenGod}，食伤合官，同时生财，一格两用——算食伤生财` });
      } else if (p.tenGod !== "日主" && isWealth(p.tenGod)) {
        out.push({ ...base, status: "counts", reason: "clear", dualUse: false, partner: p,
          lineZh: `${who}到：${rel}，合到的是${p.tenGod}——照食伤得财论` });
      } else {
        out.push({ ...base, status: "undetermined", reason: "otherRelation", dualUse: false, partner: p,
          lineZh: `${who}到：${rel}——食伤生财这一路待定` });
      }
    } else {
      out.push({ ...base, status: "counts", reason: "clear", dualUse: false, lineZh: `${who}到：没有被原局的字穿坏——算食伤生财` });
    }
  }
  return out;
}

/** 给成文层的行：只下发判定清楚的（算 / 轻的照算并提醒 / 受伤重），待定的不下发 */
export function foodWealthLinesZh(list: readonly FoodWealthArrival[]): string[] {
  return list.filter((x) => x.status !== "undetermined").map((x) => x.lineZh);
}
