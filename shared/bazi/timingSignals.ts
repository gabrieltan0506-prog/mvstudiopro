/**
 * 应期信号（1.5.0 起）：岁运冲刑开原局墓库（含开库三条判定）、流年冲日支 / 月支、盲派两两刑、反吟、交运前后（1.8.0 起含交运前一年）。
 *
 * 只做确定性结构识别，不含断语，不打分（权重由时间点合成层定，标 engineering）。规则层谓词与应期候选的互证类别都从这里取。
 *
 * 来源性质（每个信号、每条判定的 basis 都写明）：
 * - 墓 / 库、开库对照表（辰←戌；戌←辰未丑；未←丑戌；丑←未戌）、字出来即开、闭库只闭墓：video（主体系）。
 * - 冲刑即开（负责人确认）；开库分位置（1.8.0 起缺省 byPosition，站长 2026-12-04 定案）：家里（日、时支）的库刑冲即开不看力量；
 *   外面（年、月支）的库冲刑一方力量不够就不开，来开的本身是库时标「反被对方开」，力量比不出来的降权开；
 *   原局已成该库五行的三合全局时岁运冲刑开不了。旧口径 downgrade（不占优只降权）、strict 保留可选。
 * - 大运与流年（流月）之间干支不互相作用（1.8.0 起，站长 2026-12-04 定案）：本模块的信号都是岁运对原局，运岁之间的冲刑合不出信号；
 *   墓库快照里运岁之间的作用标不生效（见 tombState）。
 * - 体库开用库为做功、用库开体库为破（video：主体系）。出处——同五行归库、按出处之库所在柱定家里家外（video：主体系）。
 * - 冲、两两刑（丑戌、未戌；丑未按冲）的定义：video（主体系）。
 * - 把以上关系当作「应期信号」用、按时间层逐层比较、反吟取天干相冲且地支六冲、交运当年与次年为信号：
 *   外部来源，待确认（external-B）。
 * - 大运整十年到位不再单独当应期信号，只作阶段门条件（本模块不产出大运到位信号）。
 * - 交运时刻维持现有精确折算（luck.ts / getAnnualSpans）；无交运时刻的盘按公历年近似，起运年可能差一年时判不了。
 */
import { BRANCHES, HIDDEN_STEMS, STEMS, STEM_ELEMENT, tenGod, type Branch, type Element, type Stem, type TenGod } from "./constants";
import { detectFanyin, type FanyinStemMode } from "./extras";
import {
  BRANCH_CLASHES, BRANCH_PAIR_PUNISHMENTS_MANGPAI, isNatalPosition, originTombOf,
  type Position, type PositionedPillar,
} from "./relations";
import { natalPillarsOf, structureOptionsOf } from "./pending";
import { yearGanzhiIndex } from "./pillars";
import {
  detectTombStates, layerOfPosition,
  DEFAULT_TOMB_OPEN_FORCE, tombSideOf,
  type TimeLayer, type TombKind, type TombLayerSnapshot, type TombOpenForceMode, type TombStateOptions, type TombStatus,
} from "./tombState";
import {
  DEFAULT_FORCE_RATIO, TOMB_MAIN_ELEMENT, compareForce, tombPartyForce,
  type BaziBasis, type ForceInterval,
} from "./strength";
import { getAnnualSpans, luckEarlyEntryOf, luckLayersOf, monthSpanOf, type TimingChart, type TimingOptions } from "./timing";

type NatalPos = "year" | "month" | "day" | "hour";
/** 岁运层 */
export type FlowLayer = "luck" | "annual" | "monthFlow";

function samePair<T>(a: T, b: T, x: T, y: T): boolean {
  return (a === x && b === y) || (a === y && b === x);
}

const POS_ZH: Record<string, string> = { year: "年", month: "月", day: "日", hour: "时", luck: "大运", annual: "流年", monthFlow: "流月" };
const posZh = (p: Position) => POS_ZH[p] ?? String(p);

// ---------------- 来源 ----------------


export const TOMB_OPENING_BASIS: Record<"open" | "force" | "direction" | "origin" | "robWealth", BaziBasis> = {
  open: { source: "video", refs: ["V05"], pendingVideo: false, noteZh: "墓 / 库之分与开库对照表、字出来即开、闭库只闭墓（主体系）；冲刑即开（负责人确认）" },
  force: { source: "video", refs: ["V05"], pendingVideo: false, noteZh: "须力量大的库开力量小的库（主体系）；家里的库刑冲即开不看力量，外面的库力量不够不开（反被对方开）、比不出来降权开，原局已成三合全局的库岁运冲刑开不了（站长 2026-12-04 定案）。区间比较法为外部来源，待确认；倍数 k 为工程常数" },
  direction: { source: "video", refs: ["V05"], pendingVideo: false, noteZh: "体库（印、比劫、食伤库）开用库（财官库）为做功；用库开体库为破财 / 攻身（主体系）" },
  origin: { source: "video", refs: ["V05"], pendingVideo: false, noteZh: "出处：同五行归库（水辰、木未、火戌、金丑），按出处之库所在柱定家里（日时）家外（年月）（主体系）" },
  robWealth: { source: "external-B", refs: ["V05"], pendingVideo: true, noteZh: "开库之字藏劫财、且劫财按出处归家外：外部来源，待确认；出处之库只在岁运时按家外论为工程取法，待负责人确认" },
};

/** 信号 id */
export type TimingSignalId = "tombOpen" | "clashDay" | "clashMonth" | "pairPunish" | "fanyin" | "luckTransition";
/** 互证类别（结构层）：tomb = 库动；palace = 宫动；luckShift = 岁运互动（交运） */
export type TimingSignalCategory = "tomb" | "palace" | "luckShift";

export const TIMING_SIGNAL_BASIS: Record<TimingSignalId, BaziBasis> = {
  tombOpen: { source: "external-B", refs: ["V05"], pendingVideo: true, noteZh: "岁运冲刑开原局墓库（墓→库、闭→开、库被再开）作应期信号：开库口径为主体系与负责人确认；当作应期信号、按时间层比较为外部来源，待确认" },
  clashDay: { source: "external-B", refs: ["V01", "V04"], pendingVideo: true, noteZh: "流年（流月）支冲日支（夫妻宫，主体系）作应期信号：外部来源，待确认" },
  clashMonth: { source: "external-B", refs: [], pendingVideo: true, noteZh: "流年（流月）支冲月支作应期信号：外部来源，待确认" },
  pairPunish: { source: "external-B", refs: ["V05"], pendingVideo: true, noteZh: "盲派两两刑只论丑戌、未戌，丑未按冲（主体系）；作应期信号为外部来源，待确认" },
  fanyin: { source: "external-B", refs: [], pendingVideo: true, noteZh: "反吟取天干相冲且地支六冲（天克地冲），只以地支相冲者不算：外部来源，待确认" },
  luckTransition: { source: "external-B", refs: [], pendingVideo: true, noteZh: "交运前一年（下一步运将到，站长 2026-12-04 定案）、交运当年与次年作应期信号：外部来源，待确认（主体系明说没讲交运时间）；交运时刻维持现有精确折算，无交运时刻按公历年近似" },
};

// ---------------- 开库 ----------------

export type TombOpenVia = "clash" | "punish" | "emerge";
/** muToKu = 墓变库；closedToOpen = 被六合闭住的墓被冲刑打开；reopen = 已是库又被冲刑再开 */
export type TombOpenTransition = "muToKu" | "closedToOpen" | "reopen";
/** 体库 = 印、比劫、食伤之库；用库 = 财、官杀之库（站长 2026-12-04 裁定） */
export type TombBodyUse = "体库" | "用库";

export interface TombOpeningOptions {
  /** 力量比较倍数（缺省 1.5，engineering） */
  forceRatio?: number;
  /**
   * byPosition（1.8.0 起缺省，站长 2026-12-04 定案）：家里的库不看力量；外面的库力量不够不开（counted = false、reverseOpened），
   * 比不出来降权；原局已成三合全局的库岁运冲刑开不了。downgrade（1.5.0–1.7.0 缺省）：力量不占优只降权；strict：开库方力量明显弱时不计为开
   */
  openRequiresForce?: TombOpenForceMode;
}

/** 一次岁运开原局墓库 */
export interface TombOpening {
  /** 在哪一岁运层开 */
  layer: FlowLayer;
  /** 被开的原局库 */
  tomb: {
    position: NatalPos;
    branch: Branch;
    before: { kind: TombKind; state: TombStatus };
    after: { kind: TombKind; state: TombStatus };
  };
  /** 开库之字（冲刑为岁运地支；出来为岁运的同五行之干或支） */
  by: { position: Position; char: string; kind: "stem" | "branch" };
  via: TombOpenVia;
  transition: TombOpenTransition;
  /** 库中所藏之干及十神 */
  contents: Array<{ stem: Stem; tenGod: TenGod }>;
  /** 力量比较（只对冲刑开库；字出来即开不论力量 → null） */
  force: null | {
    /** pass = 开库方强；fail = 被开方强；undetermined = 判不了 */
    result: "pass" | "fail" | "undetermined";
    opener: ForceInterval;
    opened: ForceInterval;
    k: number;
  };
  /** 方向：只对冲刑（库开库）给出 */
  direction: null | { opener: TombBodyUse; opened: TombBodyUse; polarity: "做功" | "破" | null };
  /** 开库之字是否藏劫财且劫财归家外 */
  robWealth: {
    stems: Stem[];
    /** 劫财按出处之库归属：家里 / 家外；判不了为 null（无劫财时也为 null） */
    side: "家里" | "家外" | null;
    sideBasis: "originNatal" | "originFlow" | "none";
    /** 藏劫财且在家外 */
    outside: boolean | null;
  };
  /** 是否降权：byPosition 下只有外面的库力量比不出来时降权；downgrade / strict 下力量不占优或判不了即降权 */
  downgraded: boolean;
  /**
   * 是否计为开：byPosition 下被拦（blocked）为 false；downgrade 恒为 true；strict 下 force = fail 为 false
   */
  counted: boolean;
  /** 库在家里（日、时支）还是外面（年、月支）（1.8.0 起） */
  side: "inside" | "outside";
  /** byPosition 下没开的原因（1.8.0 起）：forceFail = 外面的库力量不够；tripleLocked = 原局已成该库五行的三合全局 */
  blocked?: "forceFail" | "tripleLocked";
  /** 力量不够没开、且来开的本身是库：反被对方开（1.8.0 起） */
  reverseOpened?: boolean;
  /** 库平时已开，再被刑只算动、不算开（站长 2026-12-04）；counted = false */
  stirOnly?: boolean;
  /** 合解刑恢复（站长 2026-12-04）：岁运打开了合住刑字的那一合，原局的刑这一年起作用；值为说明 */
  reactivated?: string;
  evidenceZh: string;
}

export function bodyUseOf(dm: Stem, el: Element): TombBodyUse {
  const stem = (Object.keys(STEM_ELEMENT) as Stem[]).find((s) => STEM_ELEMENT[s] === el)!;
  const g = tenGod(dm, stem);
  // 站长 2026-12-04 裁定：体库 = 印、比劫、食伤之库；用库 = 财、官杀之库
  return g === "偏财" || g === "正财" || g === "七杀" || g === "正官" ? "用库" : "体库";
}

function robWealthOf(dm: Stem, by: { kind: "stem" | "branch"; char: string }, pillars: readonly PositionedPillar[]): TombOpening["robWealth"] {
  const stems = (by.kind === "stem" ? [by.char as Stem] : HIDDEN_STEMS[by.char as Branch].slice()).filter((s) => tenGod(dm, s) === "劫财");
  if (!stems.length) return { stems, side: null, sideBasis: "none", outside: false };
  const origin = originTombOf(stems[0]);
  const natal = pillars.filter((p) => isNatalPosition(p.position) && p.branch === origin);
  if (natal.length) {
    const home = natal.some((p) => p.position === "day" || p.position === "hour");
    const out = natal.some((p) => p.position === "year" || p.position === "month");
    const side = home && out ? null : home ? "家里" : "家外";
    return { stems, side, sideBasis: "originNatal", outside: side === null ? null : side === "家外" };
  }
  if (pillars.some((p) => !isNatalPosition(p.position) && p.branch === origin)) return { stems, side: "家外", sideBasis: "originFlow", outside: true };
  return { stems, side: null, sideBasis: "none", outside: null };
}

/**
 * 岁运开原局墓库：对给出的柱（原局 + 大运 / 流年 / 流月）逐层算墓库快照，找出每个岁运层新开的原局库，
 * 并给出开库三条判定（力量、方向、开库之字是否藏劫财且在家外）。只有原局时返回空。
 */
export function detectTombOpenings(
  pillars: readonly PositionedPillar[],
  opts: TombStateOptions & TombOpeningOptions = {},
  snapshots?: readonly TombLayerSnapshot[],
): TombOpening[] {
  const dm = opts.dayMaster ?? pillars.find((p) => p.position === "day")?.stem;
  if (!dm) return [];
  const snaps = snapshots ?? detectTombStates(pillars, { ...opts, dayMaster: dm });
  const k = opts.forceRatio ?? DEFAULT_FORCE_RATIO;
  const mode: TombOpenForceMode = opts.openRequiresForce ?? DEFAULT_TOMB_OPEN_FORCE;
  const strict = mode === "strict";
  const LAYERS: TimeLayer[] = ["natal", "luck", "annual", "monthFlow"];
  const out: TombOpening[] = [];
  for (let i = 1; i < snaps.length; i++) {
    const layer = snaps[i].layer as FlowLayer;
    const prevSnap = snaps[i - 1];
    const upto = pillars.filter((p) => LAYERS.indexOf(layerOfPosition(p.position)) <= LAYERS.indexOf(layer));
    for (const t of snaps[i].tombs) {
      if (!isNatalPosition(t.position)) continue;
      const prev = prevSnap.tombs.find((x) => x.position === t.position && x.branch === t.branch);
      if (!prev) continue;
      const contents = t.hiddenStems.map((h) => ({ stem: h.stem, tenGod: tenGod(dm, h.stem) }));
      const tombPillar = upto.find((p) => p.position === t.position)!;
      for (const c of t.causes) {
        // byPosition 下被拦下的岁运刑冲（effect = none、blocked）也列出，counted = false，供「反被对方开」等审计
        const blocked = c.effect === "none" && c.blocked !== undefined && (c.relation === "sixClash" || c.relation === "punishment");
        if (!c.effective || (c.effect !== "open" && !blocked) || c.layer !== layer) continue;
        const m = c.by.find((x) => layerOfPosition(x.position) === layer);
        if (!m) continue;
        let via: TombOpenVia;
        if (c.relation === "sixClash") via = "clash";
        else if (c.relation === "punishment") via = "punish";
        else if (c.relation === "emerged" && c.by.length === 1) via = "emerge";
        else continue;
        if (via === "emerge" && prev.kind !== "mu") continue;
        const transition: TombOpenTransition = prev.kind === "mu" ? (prev.state === "closed" ? "closedToOpen" : "muToKu") : "reopen";
        // 合解刑恢复：真正去刑库的是原局那个字（岁运的字只是把合打开）
        const natalBy = c.reactivated ? c.by.find((x) => isNatalPosition(x.position)) : undefined;
        const opener = upto.find((p) => p.position === (natalBy ?? m).position)!;
        // 库平时已开（已是库，如未见乙透干），再被刑只算动，不算开
        const stirOnly = via === "punish" && prev.kind === "ku";
        const byKind: "stem" | "branch" = via === "emerge" && (opener.stem as string) === (m.char as string) && (opener.branch as string) !== (m.char as string) ? "stem" : "branch";
        let force: TombOpening["force"] = null;
        let direction: TombOpening["direction"] = null;
        if (via !== "emerge") {
          const openerTomb: PositionedPillar = { position: opener.position, stem: opener.stem, branch: opener.branch };
          const fo = tombPartyForce(openerTomb, upto, [t.position], { archMode: opts.archMode });
          const fd = tombPartyForce(tombPillar, upto, [opener.position], { archMode: opts.archMode });
          const r = compareForce(fo, fd, k);
          force = { result: r === "A" ? "pass" : r === "B" ? "fail" : "undetermined", opener: fo, opened: fd, k };
          const eo = TOMB_MAIN_ELEMENT[opener.branch];
          const ed = TOMB_MAIN_ELEMENT[t.branch];
          if (eo && ed) {
            const a = bodyUseOf(dm, eo);
            const b = bodyUseOf(dm, ed);
            direction = { opener: a, opened: b, polarity: a === "体库" && b === "用库" ? "做功" : a === "用库" && b === "体库" ? "破" : null };
          }
        }
        // 合解刑恢复：打开合的可能是岁运天干；劫财看真正去刑库的原局地支
        const robWealth = natalBy ? robWealthOf(dm, { kind: "branch", char: natalBy.char }, upto) : robWealthOf(dm, { kind: byKind, char: m.char }, upto);
        const side = tombSideOf(t.position) ?? "outside";
        let downgraded: boolean;
        let counted: boolean;
        if (mode === "byPosition") {
          // 家里的库刑冲即开不看力量；外面的库力量不够不开（已在墓库快照里拦下），比不出来降权开
          downgraded = force !== null && side === "outside" && force.result === "undetermined";
          counted = !blocked;
        } else {
          downgraded = force !== null && force.result !== "pass";
          counted = !(strict && force?.result === "fail");
        }
        if (stirOnly) counted = false;
        const viaZh = via === "clash" ? "冲" : via === "punish" ? "刑" : "出来";
        const trZh = transition === "muToKu" ? "墓→库" : transition === "closedToOpen" ? "闭→开" : "库再开";
        const forceTag = (r: "pass" | "fail" | "undetermined") => {
          if (mode === "byPosition" && side === "inside") return r === "pass" ? "开库方占优" : r === "fail" ? "被开方占优（家里的库不看力量，照开）" : "判不了（家里的库不看力量，照开）";
          if (mode === "byPosition") return r === "pass" ? "开库方占优" : r === "fail" ? "被开方占优（外面的库，开不了）" : "判不了（降权）";
          return r === "pass" ? "开库方占优" : r === "fail" ? "被开方占优（降权）" : "判不了（降权）";
        };
        const forceZh = force ? `；力量${forceTag(force.result)}[${force.opener.lo}–${force.opener.hi} 对 ${force.opened.lo}–${force.opened.hi}]` : "";
        const dirZh = direction?.polarity ? `；${direction.opener}开${direction.opened}（${direction.polarity}）` : "";
        const robZh = robWealth.stems.length ? `；开库之字藏劫财${robWealth.stems.join("")}（${robWealth.side ?? "归属判不了"}）` : "";
        const reverseOpened = blocked ? !!c.reverseOpened : undefined;
        const gainZh = direction?.polarity === "做功" ? "（体库开用库，是得）" : direction?.polarity === "破" ? "（用库开体库，是耗）" : "";
        const head = c.reactivated && natalBy ? `${c.reactivated}，原局${posZh(natalBy.position)}支${natalBy.char}刑${posZh(t.position)}支${t.branch}恢复起作用` : `${posZh(m.position)}${m.char}${viaZh}`;
        const evidenceZh = blocked
          ? `${posZh(m.position)}${m.char}${viaZh}${posZh(t.position)}支${t.branch}库，${c.blocked === "tripleLocked" ? "原局已成三合全局，开不了" : `力量不够，开不了${reverseOpened ? `（反被${posZh(t.position)}支${t.branch}开）` : ""}`}${forceZh}`
          : stirOnly
            ? `${head}${c.reactivated ? "；" : ""}${posZh(t.position)}支${t.branch}库平时已开，再被刑只算动，不算开${dirZh}${gainZh}`
            : `${head}${c.reactivated ? "，刑" : ""}开${posZh(t.position)}支${t.branch}库（${trZh}）${forceZh}${dirZh}${gainZh}${robZh}`;
        out.push({
          layer,
          tomb: { position: t.position as NatalPos, branch: t.branch, before: { kind: prev.kind, state: prev.state }, after: { kind: t.kind, state: t.state } },
          by: { position: m.position, char: m.char, kind: natalBy && (STEMS as readonly string[]).indexOf(m.char) >= 0 ? "stem" : byKind },
          via, transition, contents, force, direction, robWealth, downgraded, counted, side,
          ...(blocked ? { blocked: c.blocked, reverseOpened } : {}),
          ...(stirOnly ? { stirOnly: true } : {}),
          ...(c.reactivated ? { reactivated: c.reactivated } : {}),
          evidenceZh,
        });
      }
    }
  }
  return out;
}

// ---------------- 交运前后（前一年、当年、次年） ----------------

/** 某干支年内是否交运：true / false / undetermined（起运年可能差一年而结论随之变） */
export interface LuckTransitionCheck {
  year: number;
  state: true | false | "undetermined";
  /** precise = 按交运时刻与流年交接点；gregorianYear = 无交运时刻，按公历年近似 */
  basis: "precise" | "gregorianYear" | "none";
  step: number | null;
  ganzhi: string | null;
}

export interface LuckTransitionOptions {
  /** 起运（童限进第一步大运）算不算交运（缺省 true） */
  includeFirstStart?: boolean;
  timing?: TimingOptions;
}

interface StepLite { step: number; ganzhi: string; startYear: number; startYearUncertain?: boolean }

export function luckTransitionInYear(chart: TimingChart, year: number, opts: LuckTransitionOptions = {}): LuckTransitionCheck {
  const steps = ((chart.luck?.steps ?? []) as unknown as StepLite[]).filter((s) => opts.includeFirstStart !== false || s.step > 1);
  if (!steps.length) return { year, state: false, basis: "none", step: null, ganzhi: null };
  let span: ReturnType<typeof getAnnualSpans>[number] | null = null;
  try {
    span = getAnnualSpans(chart, { year }, opts.timing)[0];
  } catch {
    span = null;
  }
  if (span && span.luckBasis === "transitionTime") {
    const to = span.transition?.to ?? null;
    const ok = !!to && (opts.includeFirstStart !== false || to.step > 1);
    return { year, state: ok, basis: "precise", step: ok ? to!.step : null, ganzhi: ok ? to!.ganzhi : null };
  }
  const hit = steps.find((s) => s.startYear === year);
  if (hit && !hit.startYearUncertain) return { year, state: true, basis: "gregorianYear", step: hit.step, ganzhi: hit.ganzhi };
  const maybe = steps.find((s) => s.startYearUncertain && Math.abs(s.startYear - year) <= 1);
  if (maybe) return { year, state: "undetermined", basis: "gregorianYear", step: maybe.step, ganzhi: maybe.ganzhi };
  return { year, state: false, basis: "gregorianYear", step: null, ganzhi: null };
}

/** 交运窗口里的一年：prev = 交运前一年（下一干支年交运，下一步运将到）；current = 交运当年；next = 交运次年（上一干支年交运） */
export type LuckTransitionWhich = "prev" | "current" | "next";

/** 交运窗口缺省（1.8.0 起含交运前一年，站长 2026-12-04 定案；权重与交运当年、次年相同） */
export const DEFAULT_LUCK_TRANSITION_YEARS: ReadonlyArray<LuckTransitionWhich> = ["prev", "current", "next"];

/** 交运信号的说法（各处共用） */
export function luckTransitionZh(c: { which: LuckTransitionWhich; year: number; ganzhi: string | null; basis: LuckTransitionCheck["basis"] }): string {
  const approx = c.basis === "precise" ? "" : "，按公历年近似";
  if (c.which === "prev") return `交运前一年，下一步运将到（${c.year} 年交入${c.ganzhi ?? ""}运${approx}）`;
  return `${c.which === "current" ? "交运当年" : "交运次年"}（${c.year} 年交入${c.ganzhi ?? ""}运${approx}）`;
}

/**
 * 交运前后：交运前一年（prev = 下一干支年交运）、交运当年（current）、交运次年（next = 上一干支年交运）；
 * 任一成立即成立，都不成立而有判不了的为判不了。缺省三年都看（1.8.0 起，站长 2026-12-04 定案）。
 */
export function luckTransitionWindow(
  chart: TimingChart, year: number, which: ReadonlyArray<LuckTransitionWhich> = DEFAULT_LUCK_TRANSITION_YEARS, opts: LuckTransitionOptions = {},
): { state: true | false | "undetermined"; checks: Array<LuckTransitionCheck & { which: LuckTransitionWhich }> } {
  const checks = which.map((w) => ({ which: w, ...luckTransitionInYear(chart, w === "current" ? year : w === "next" ? year - 1 : year + 1, opts) }));
  const state = checks.some((c) => c.state === true) ? true : checks.some((c) => c.state === "undetermined") ? "undetermined" : false;
  return { state, checks };
}

// ---------------- 信号汇总 ----------------

export interface TimingSignalTarget {
  position: NatalPos;
  kind: "stem" | "branch" | "pillar";
  char: string;
}

export interface TimingSignal {
  id: TimingSignalId;
  /** 缺省互证类别；两两刑、冲的对象若是主题字，合成层可改记星动 */
  category: TimingSignalCategory;
  /** 信号出自哪一层（交运为 annual） */
  flowLayer: "annual" | "monthFlow";
  /** 被作用的原局字 / 柱 */
  targets: TimingSignalTarget[];
  evidenceZh: string;
  basis: BaziBasis;
  /** tombOpen：开库详情 */
  tombOpening?: TombOpening;
  /** 降权（开库力量不占优或判不了） */
  downgraded?: boolean;
  /** 交运：按公历年近似（无交运时刻） */
  approximate?: boolean;
  /** 冲太岁（1.9.0 起）：流年与原局年柱天克地冲（反吟），流年支冲年支——力量小，不作重大应事；合成层按年支是否为做功之字再定 */
  taiSui?: "minor";
  /** 进气（1.9.0 起）：交运前一年的流年带来下步运的字，按提前进运（只是说明，交运前后信号仍只算一次） */
  earlyEntry?: { by: "stem" | "branch"; char: string };
}

export interface TimingSignalOptions extends TombOpeningOptions {
  /** 反吟的天干条件（缺省 clash = 天干相冲；control = 天干相克即可） */
  fanyinStemMode?: FanyinStemMode;
  /** 交运信号看哪几年（1.8.0 起缺省 prev + current + next） */
  transitionYears?: ReadonlyArray<LuckTransitionWhich>;
  includeFirstStart?: boolean;
  timing?: TimingOptions;
}

/** 由柱直接算信号的输入（不含交运；交运要看盘上的大运） */
export interface TimingSignalPillars {
  natal: readonly PositionedPillar[];
  /** 大运柱；1.8.1 起可给多根（交运 / 干转支所在时段两段各一根），各带 only = 当令的一半（见 timing.luckLayersOf） */
  luck?: PositionedPillar | readonly PositionedPillar[] | null;
  annual: PositionedPillar;
  monthFlow?: PositionedPillar | null;
  dayMaster: Stem;
  tomb?: TombStateOptions;
}

/**
 * 由柱算岁运层信号（不含交运）：信号层 = 有 monthFlow 时为流月，否则流年。
 * 墓库快照逐层叠加（原局 → 大运 → 流年 → 流月），开库按本层较上一层的变化判。
 */
export function detectTimingSignals(input: TimingSignalPillars, opts: TimingSignalOptions = {}): TimingSignal[] {
  const flowLayer: "annual" | "monthFlow" = input.monthFlow ? "monthFlow" : "annual";
  const flow = input.monthFlow ?? input.annual;
  const all: PositionedPillar[] = input.natal.slice();
  const lucks: readonly PositionedPillar[] = !input.luck ? [] : "position" in input.luck ? [input.luck as PositionedPillar] : (input.luck as readonly PositionedPillar[]);
  for (let i = 0; i < lucks.length; i++) {
    const l = lucks[i];
    all.push(l.only ? { position: "luck", stem: l.stem, branch: l.branch, only: l.only } : { position: "luck", stem: l.stem, branch: l.branch });
  }
  all.push({ position: "annual", stem: input.annual.stem, branch: input.annual.branch });
  if (input.monthFlow) all.push({ position: "monthFlow", stem: input.monthFlow.stem, branch: input.monthFlow.branch });
  const out: TimingSignal[] = [];
  const label = flowLayer === "annual" ? "流年" : "流月";

  for (const o of detectTombOpenings(all, { ...(input.tomb ?? {}), ...opts, dayMaster: input.dayMaster })) {
    if (o.layer !== flowLayer || !o.counted) continue;
    out.push({
      id: "tombOpen", category: "tomb", flowLayer,
      targets: [{ position: o.tomb.position, kind: "branch", char: o.tomb.branch }],
      evidenceZh: o.evidenceZh, basis: TIMING_SIGNAL_BASIS.tombOpen, tombOpening: o, downgraded: o.downgraded,
    });
  }
  for (const p of input.natal) {
    if (!isNatalPosition(p.position)) continue;
    const pos = p.position as NatalPos;
    if (BRANCH_CLASHES.some(([x, y]) => samePair(flow.branch, p.branch, x, y)) && (pos === "day" || pos === "month")) {
      const id: TimingSignalId = pos === "day" ? "clashDay" : "clashMonth";
      out.push({ id, category: "palace", flowLayer, targets: [{ position: pos, kind: "branch", char: p.branch }], evidenceZh: `${label}支${flow.branch}冲${posZh(pos)}支${p.branch}`, basis: TIMING_SIGNAL_BASIS[id] });
    }
    if (BRANCH_PAIR_PUNISHMENTS_MANGPAI.some(([x, y]) => samePair(flow.branch, p.branch, x, y))) {
      out.push({ id: "pairPunish", category: "palace", flowLayer, targets: [{ position: pos, kind: "branch", char: p.branch }], evidenceZh: `${label}支${flow.branch}刑${posZh(pos)}支${p.branch}（两两刑）`, basis: TIMING_SIGNAL_BASIS.pairPunish });
    }
  }
  const flowPillar: PositionedPillar = { position: flowLayer, stem: flow.stem, branch: flow.branch };
  for (const p of input.natal) {
    if (!isNatalPosition(p.position)) continue;
    const f = detectFanyin([p, flowPillar], opts.fanyinStemMode ?? "clash").find((x) => x.scope === "pillar");
    if (!f) continue;
    out.push({
      id: "fanyin", category: "palace", flowLayer,
      targets: [{ position: p.position as NatalPos, kind: "pillar", char: p.stem + p.branch }],
      evidenceZh: `${label}${flow.stem}${flow.branch}与${posZh(p.position)}柱${p.stem}${p.branch}反吟（天${f.stemRelation === "clash" ? "冲" : "克"}地冲）${flowLayer === "annual" && p.position === "year" ? "，冲太岁，力量小" : ""}`,
      basis: TIMING_SIGNAL_BASIS.fanyin,
      ...(flowLayer === "annual" && p.position === "year" ? { taiSui: "minor" as const } : {}),
    });
  }
  return out;
}

/** 当年（当月）所行大运（与 getYearsContext 同口径：交运所在公历年取新运） */
function luckPillarOfYear(chart: TimingChart, year: number): (PositionedPillar & { step: number }) | null {
  const steps = (chart.luck?.steps ?? []) as unknown as Array<{ step: number; stem: Stem; branch: Branch; startYear: number }>;
  const transition = steps.find((s) => s.startYear === year);
  const active = steps.slice().reverse().find((s) => s.startYear < year);
  const cur = transition ?? active;
  return cur ? { position: "luck", stem: cur.stem, branch: cur.branch, step: cur.step } : null;
}

/**
 * 某干支年（及流月）的全部应期信号：岁运层信号 + 交运当年 / 次年（只在年级查询给出）。纯函数。
 * 交运判不了时不出信号，另在 undetermined 里说明。
 */
export function timingSignalsOf(
  chart: TimingChart, q: { year: number; month?: number }, opts: TimingSignalOptions = {},
): { signals: TimingSignal[]; undetermined: string[] } {
  const dm = chart.dayMaster.stem;
  const natal = natalPillarsOf(chart);
  const yearIdx = yearGanzhiIndex(q.year);
  const annual: PositionedPillar = { position: "annual", stem: STEMS[yearIdx % 10], branch: BRANCHES[yearIdx % 12] };
  let monthFlow: PositionedPillar | null = null;
  if (q.month !== undefined) {
    const m = monthSpanOf(q.year, q.month);
    monthFlow = { position: "monthFlow", stem: m.stem, branch: m.branch };
  }
  const s = structureOptionsOf(chart);
  // 墓库分层按分运：大运层只放当令的一半（天干管前五年、地支管后五年；1.8.1 起）；交运 / 干转支所在时段两段各放一根
  let luck: PositionedPillar[] | PositionedPillar | null;
  try {
    luck = luckLayersOf(chart, q.month !== undefined ? { ganzhiYear: q.year, monthNo: q.month } : { ganzhiYear: q.year }, opts.timing).layers;
  } catch {
    const lk = luckPillarOfYear(chart, q.year);
    luck = lk ? { position: lk.position, stem: lk.stem, branch: lk.branch } : null;
  }
  const signals = detectTimingSignals({ natal, luck, annual, monthFlow, dayMaster: dm, tomb: s.tomb }, opts);
  const undetermined: string[] = [];
  if (q.month === undefined) {
    const w = luckTransitionWindow(chart, q.year, opts.transitionYears ?? DEFAULT_LUCK_TRANSITION_YEARS, { includeFirstStart: opts.includeFirstStart, timing: opts.timing });
    if (w.state === true) {
      const c = w.checks.find((x) => x.state === true)!;
      // 进气（站长 2026-12-04 定案）：交运前一年的流年带来下步运的字，按提前进运——与「交运前一年」合成一个信号，不另加分
      let early: ReturnType<typeof luckEarlyEntryOf> = null;
      try {
        early = c.which === "prev" ? luckEarlyEntryOf(chart, q.year, opts.timing) : null;
      } catch {
        early = null;
      }
      signals.push({
        id: "luckTransition", category: "luckShift", flowLayer: "annual", targets: [],
        evidenceZh: luckTransitionZh(c) + (early ? `；流年带来下步运的${early.by === "stem" ? "干" : "支"}${early.char}，按提前进运` : ""),
        basis: TIMING_SIGNAL_BASIS.luckTransition, approximate: c.basis !== "precise",
        ...(early ? { earlyEntry: { by: early.by, char: early.char } } : {}),
      });
    } else if (w.state === "undetermined") undetermined.push("交运年判不了：起运年可能差一年");
  }
  return { signals, undetermined };
}
