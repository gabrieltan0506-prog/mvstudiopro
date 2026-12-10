/**
 * 得财官的途径与例外（1.10.0 起，站长 2026-12-05 定案）。
 *
 * 看到财官不等于拿到财官，要有拿的途径。对原局里的财、官（透干的字与地支本气）逐个列出途径：
 * - 合：不看力量大小，成立即能完整得到，轻松。天干五合（相连或隔一柱；隔两柱不算）、同柱自合、相邻地支的六合与暗合（暗合只认四组）。
 * - 生：食伤生财（相连或同柱生到财）；官生印且印生身（两步都相连）算得官。
 * - 克：可以直接克得财，但要比力量——以大克小才克得动，得一部分（力量越大得越多）；力量相当则费力、只得一部分；
 *   以小克大克不动，强克招灾。
 * - 穿：能得，收益减半。
 * - 开库：体库开用库是得；用库力量大、体库开不动则反受其制。
 * 例外：比劫（含禄）只能克财，克不了官，得官要用合；官来克比劫是被克，得不到。以禄或比劫去冲财、冲官，冲主奔波，得不到。
 * 食伤生财已生到家中（财在日时）的，同一个财再去合、去克，主辛苦。
 * 财官在年月、生它的字家里（日时）一个也没有的，是外面的，强取易有纠纷（只给标记，不下断语）。
 *
 * 只看相连（年月、月日、日时）与同柱上下、相邻地支；隔柱的生克不算。只做确定性识别，不含断语。
 */
import { BRANCH_ELEMENT, ELEMENTS, HIDDEN_STEMS, STEM_ELEMENT, tenGod, type Branch, type Element, type Stem } from "./constants";
import {
  BRANCH_CLASHES, BRANCH_HARMS, BRANCH_SIX_COMBINES, STEM_COMBINES, detectBranchRelations, siShenWuWeiEffect,
  type PositionedPillar,
} from "./relations";
import { TOMB_MAIN_ELEMENT, branchPartyForce, compareForce, tombPartyForce, type ForceInterval } from "./strength";
import { HIDDEN_COMBINES_COURSE, SELF_COMBINES_COURSE, selfCombineOf } from "./extras";
import { tombStatesOf } from "./tombState";
import { bodyUseOf } from "./timingSignals";
import type { BaziChart } from "./chart";

export type GainWay = "合" | "生" | "克" | "穿" | "开库";
export type GainFlag = "生到家中" | "已生到家再制合主辛苦" | "外面的强取易有纠纷";
export interface GainTool {
  target: "wealth" | "officer";
  way: GainWay;
  /** 谁去做：如「日支戌」 */
  byZh: string;
  /** 作用到谁：如「时支子（正财）」 */
  toZh: string;
  /** 这条途径成立与否 */
  holds: boolean;
  force: "以大克小" | "力量相当" | "以小克大" | "不看力量" | "判不了";
  gainZh: "完整得到" | "得一部分" | "收益减半" | "得不到";
  /** 一句说明，含例外的理由 */
  noteZh: string;
  flags: GainFlag[];
}

type NatalPos = "year" | "month" | "day" | "hour";
const ORDER: readonly NatalPos[] = ["year", "month", "day", "hour"];
const POS_ZH: Record<NatalPos, string> = { year: "年", month: "月", day: "日", hour: "时" };

/** 入参：四柱干支与日主（buildBaziChart 的结果可直接传） */
export type GainToolsInput = {
  pillars: Record<NatalPos, { stem: Stem; branch: Branch }>;
  dayMaster: { stem: Stem };
} | Pick<BaziChart, "pillars" | "dayMaster">;

interface Node { index: number; kind: "stem" | "branch"; char: string; element: Element }

const next = (el: Element): Element => ELEMENTS[(ELEMENTS.indexOf(el) + 1) % 5]!;
const prev = (el: Element): Element => ELEMENTS[(ELEMENTS.indexOf(el) + 4) % 5]!;
const controllerOf = (el: Element): Element => ELEMENTS[(ELEMENTS.indexOf(el) + 3) % 5]!;
const controlledBy = (el: Element): Element => ELEMENTS[(ELEMENTS.indexOf(el) + 2) % 5]!;
const pair = <T,>(a: T, b: T, x: T, y: T) => (a === x && b === y) || (a === y && b === x);

/** 相连：天干相邻、同柱上下、地支相邻 */
function linked(a: Node, b: Node): boolean {
  if (a.kind === b.kind) return Math.abs(a.index - b.index) === 1;
  return a.index === b.index;
}

export function gainToolsOf(chart: GainToolsInput): GainTool[] {
  const ps = ORDER.map((n) => ({ stem: chart.pillars[n].stem as Stem, branch: chart.pillars[n].branch as Branch }));
  const natal: PositionedPillar[] = ORDER.map((n, i) => ({ position: n, stem: ps[i]!.stem, branch: ps[i]!.branch }));
  const dm = chart.dayMaster.stem as Stem;
  const me = STEM_ELEMENT[dm];
  const EL = { wealth: controlledBy(me), officer: controllerOf(me), food: next(me), seal: prev(me), peer: me };

  const nodes: Node[] = [];
  ps.forEach((p, i) => {
    nodes.push({ index: i, kind: "stem", char: p.stem, element: STEM_ELEMENT[p.stem] });
    nodes.push({ index: i, kind: "branch", char: p.branch, element: BRANCH_ELEMENT[p.branch] });
  });
  const isDm = (n: Node) => n.kind === "stem" && n.index === 2;
  const home = (n: Node) => n.index >= 2;
  const god = (n: Node) => (isDm(n) ? "日主" : tenGod(dm, n.kind === "stem" ? (n.char as Stem) : HIDDEN_STEMS[n.char as Branch][0]!));
  const at = (n: Node) => `${POS_ZH[ORDER[n.index]!]}${n.kind === "stem" ? "干" : "支"}${n.char}`;
  const who = (n: Node) => `${at(n)}（${god(n)}）`;
  const targetKey = (n: Node) => `${n.kind}${n.index}`;

  /** 一个字的力量区间：地支取它那一党；天干以同柱地支（是它的根时）或别处的根代入，无根为 0 */
  const forceOf = (n: Node): ForceInterval => {
    if (n.kind === "branch") return branchPartyForce(natal[n.index]!, n.element, natal);
    const own = natal[n.index]!;
    const anchor = BRANCH_ELEMENT[own.branch] === n.element ? own
      : natal.slice().sort((a, b) => Math.abs(ORDER.indexOf(a.position as NatalPos) - n.index) - Math.abs(ORDER.indexOf(b.position as NatalPos) - n.index))
        .find((p) => BRANCH_ELEMENT[p.branch] === n.element);
    return anchor ? branchPartyForce(anchor, n.element, natal) : { lo: 0, hi: 0, members: [] };
  };
  const versus = (by: Node, to: Node): GainTool["force"] => {
    const a = forceOf(by); const b = forceOf(to);
    if (a.hi === 0 && b.hi === 0) return "判不了";
    const r = compareForce(a, b);
    return r === "A" ? "以大克小" : r === "B" ? "以小克大" : "力量相当";
  };
  const forceZh = (by: Node, to: Node) => `${forceOf(by).lo} 对 ${forceOf(to).lo}`;

  const out: Array<GainTool & { key: string }> = [];
  const push = (target: GainTool["target"], way: GainWay, to: Node | null, rec: Omit<GainTool, "target" | "way" | "flags">, flags: GainFlag[] = []) => {
    out.push({ target, way, ...rec, flags, key: to ? targetKey(to) : "" });
  };

  const targets = (["wealth", "officer"] as const).map((t) => ({ t, list: nodes.filter((n) => n.element === EL[t]) }));
  const branchRel = detectBranchRelations(natal);
  const relOf = (type: string, a: Node, b: Node) => branchRel.find((r) => r.type === type && r.members.length === 2
    && pair(r.members[0]!.position, r.members[1]!.position, ORDER[a.index]!, ORDER[b.index]!));

  // 同柱自合（自合得库，站长 2026-12-07）：天干是自己这一边（日主、印、食伤），直接得到本支所藏的全部财官
  // （看全部藏干，不只被合住的那一个；坐下地支本气不是财官的也算，如甲日主壬戌得戌中辛官）
  for (const t of ["wealth", "officer"] as const) {
    ps.forEach((own, i) => {
      if (SELF_COMBINES_COURSE.indexOf(own.stem + own.branch) < 0 || !selfCombineOf(own.stem, own.branch)) return;
      const stemNode = nodes.find((n) => n.kind === "stem" && n.index === i)!;
      if (!(isDm(stemNode) || stemNode.element === EL.seal || stemNode.element === EL.food)) return;
      const got = HIDDEN_STEMS[own.branch].filter((h) => STEM_ELEMENT[h] === EL[t]);
      if (!got.length) return;
      const to = nodes.find((n) => n.kind === "branch" && n.index === i)!;
      push(t, "合", to, { byZh: at(stemNode), toZh: `${at(to)}中藏${got.map((h) => `${h}（${tenGod(dm, h)}）`).join("、")}`, holds: true, force: "不看力量", gainZh: "完整得到",
        noteZh: `${own.stem}${own.branch}自合：天干合住坐下，坐下所藏的${t === "wealth" ? "财" : "官"}直接拿到，轻松` });
    });
  }

  for (const { t, list } of targets) {
    for (const to of list) {
      // ── 合 ──
      if (to.kind === "stem") {
        for (const by of nodes) {
          if (by.kind !== "stem" || by.index === to.index || Math.abs(by.index - to.index) > 2) continue;
          if (!STEM_COMBINES.some(([x, y]) => pair(by.char, to.char, x, y))) continue;
          const gap = Math.abs(by.index - to.index) === 2;
          const bodyEl = by.element === EL.seal || by.element === EL.food || isDm(by);
          if (isDm(by) || (bodyEl && by.element !== EL.peer)) {
            push(t, "合", to, { byZh: at(by), toZh: who(to), holds: true, force: "不看力量", gainZh: "完整得到",
              noteZh: `${by.char}${to.char}相合${gap ? "（隔一柱，相合算得）" : ""}：合不看力量，合到就拿得到，轻松` });
          } else if (by.element === EL.peer) {
            push(t, "合", to, { byZh: at(by), toZh: who(to), holds: false, force: "不看力量", gainZh: "得不到",
              noteZh: `${by.char}${to.char}相合，合的是比劫不是日主：${t === "wealth" ? "财" : "官"}被别人合去` });
          }
        }
      } else {
        for (const by of nodes) {
          if (by.kind !== "branch" || Math.abs(by.index - to.index) !== 1) continue;
          if (by.element === EL.wealth || by.element === EL.officer) continue;
          const six = BRANCH_SIX_COMBINES.some(([x, y]) => pair(by.char, to.char, x, y));
          const hid = HIDDEN_COMBINES_COURSE.some(([x, y]) => pair(by.char, to.char, x, y));
          if (!six && !hid) continue;
          // 巳申、午未六合先比力量（依主体系口径）：化成灰、巳随金走的这一路得不到；巳制申按制论
          const special = six && ((pair(by.char, to.char, "巳", "申")) || pair(by.char, to.char, "午", "未"))
            ? siShenWuWeiEffect(natal[by.index]!, natal[to.index]!, natal) : null;
          if (special && special.effect === "ashes") {
            push(t, "合", to, { byZh: at(by), toZh: who(to), holds: false, force: "不看力量", gainZh: "得不到",
              noteZh: `${by.char}${to.char}六合（相邻）：${special.noteZh}，这一路得不到` });
            continue;
          }
          if (special && special.effect === "siBecomesMetal" && to.char === "巳") {
            push(t, "合", to, { byZh: at(by), toZh: who(to), holds: false, force: "不看力量", gainZh: "得不到",
              noteZh: `${by.char}${to.char}六合（相邻）：${special.noteZh}，巳这一路得不到` });
            continue;
          }
          if (special && special.effect === "siControlsShen") {
            push(t, "合", to, to.char === "申"
              ? { byZh: at(by), toZh: who(to), holds: true, force: "以大克小", gainZh: "得一部分", noteZh: `${by.char}${to.char}六合（相邻）：${special.noteZh}，按制论，得一部分` }
              : { byZh: at(by), toZh: who(to), holds: false, force: "以小克大", gainZh: "得不到", noteZh: `${by.char}${to.char}六合（相邻）：${special.noteZh}，申合不动巳，这一路得不到` });
            continue;
          }
          const viaSi = special && special.effect === "siBecomesMetal" && by.char === "巳" ? "，按合到论" : "";
          push(t, "合", to, { byZh: at(by), toZh: who(to), holds: true, force: "不看力量", gainZh: "完整得到",
            noteZh: `${by.char}${to.char}${six ? "六合" : "暗合"}（相邻）：合不看力量，合到就拿得到${special ? `（${special.noteZh}${viaSi}）` : ""}` });
        }
      }
      // 自合：本字是财官的天干、合的是本支里自己这一边的藏干，不算得（方向反了），不列

      // ── 生 ──
      if (t === "wealth") {
        for (const by of nodes) {
          if (by.element !== EL.food || !linked(by, to)) continue;
          push(t, "生", to, { byZh: who(by), toZh: who(to), holds: true, force: "不看力量", gainZh: "完整得到",
            noteZh: `食伤生财：${by.char}生${to.char}，${by.index === to.index ? "同柱上下" : "相连"}，来得快、轻松` }, home(to) ? ["生到家中"] : []);
        }
      } else {
        for (const seal of nodes) {
          if (seal.element !== EL.seal || !linked(to, seal)) continue;
          const dmNode = nodes.find(isDm)!;
          if (!linked(seal, dmNode)) continue;
          push(t, "生", to, { byZh: who(seal), toZh: who(to), holds: true, force: "不看力量", gainZh: "完整得到",
            noteZh: `官生印、印生身：${to.char}生${seal.char}，${seal.char}生${dm}，两步都相连，名分落到自己身上` });
        }
      }

      // ── 克 ──
      const controllerEl = t === "wealth" ? EL.peer : EL.food;
      for (const by of nodes) {
        if (by.element !== controllerEl || !linked(by, to)) continue;
        if (t === "wealth" && !isDm(by) && !home(by)) {
          push(t, "克", to, { byZh: who(by), toZh: who(to), holds: false, force: versus(by, to), gainZh: "得不到",
            noteZh: `外面的比劫来克财：是别人来分，不是自己得` });
          continue;
        }
        const f = versus(by, to);
        const label = t === "wealth" ? "克财" : "食伤制官";
        if (f === "以小克大") {
          push(t, "克", to, { byZh: who(by), toZh: who(to), holds: false, force: f, gainZh: "得不到",
            noteZh: `${label}：以小克大（${forceZh(by, to)}），克不动，强克招灾` });
        } else if (f === "以大克小") {
          push(t, "克", to, { byZh: who(by), toZh: who(to), holds: true, force: f, gainZh: "得一部分",
            noteZh: `${label}：以大克小（${forceZh(by, to)}），克得动；克来的只得一部分，力量越大得越多` });
        } else {
          push(t, "克", to, { byZh: who(by), toZh: who(to), holds: true, force: f, gainZh: "得一部分",
            noteZh: `${label}：${f === "判不了" ? "两边都没有根，力量判不了" : `力量相当（${forceZh(by, to)}）`}，费力，只得一部分` });
        }
      }
      // 例外：比劫（含禄）克不了官；官来克比劫是被克
      if (t === "officer") {
        for (const by of nodes) {
          if (by.element !== EL.peer || !linked(by, to)) continue;
          push(t, "克", to, { byZh: who(by), toZh: who(to), holds: false, force: "不看力量", gainZh: "得不到",
            noteZh: `比劫只能克财，得官要用合；${to.char}来克${by.char}，被克，得不到` });
        }
      }

      // ── 穿、冲（只看相邻地支；以比劫、禄去穿冲财官）──
      if (to.kind === "branch") {
        for (const by of nodes) {
          if (by.kind !== "branch" || by.element !== EL.peer || Math.abs(by.index - to.index) !== 1) continue;
          if (BRANCH_HARMS.some(([x, y]) => pair(by.char, to.char, x, y))) {
            const r = relOf("harm", by, to);
            if (r && r.effective !== false && r.conditionStatus !== "notMet") {
              const f = versus(by, to);
              push(t, "穿", to, { byZh: who(by), toZh: who(to), holds: true, force: f, gainZh: "收益减半",
                noteZh: `${by.char}${to.char}相穿：穿也能得，收益减半${f === "以小克大" ? "；自己这边弱，反受其制" : ""}` });
            }
          }
          if (BRANCH_CLASHES.some(([x, y]) => pair(by.char, to.char, x, y))) {
            push(t, "克", to, { byZh: who(by), toZh: who(to), holds: false, force: versus(by, to), gainZh: "得不到",
              noteZh: `${by.char}${to.char}相冲：以禄、比劫去冲${t === "wealth" ? "财" : "官"}，冲主奔波，得不到` });
          }
        }
      }
    }
  }

  // ── 开库：沿用墓库状态里的刑冲开库与体用判断，每一对库只记一条 ──
  const tombs = tombStatesOf(natal, { dayMaster: dm });
  const seen = new Set<string>();
  for (const tb of tombs) {
    const ti = ORDER.indexOf(tb.position as NatalPos);
    if (ti < 0) continue;
    for (const c of tb.causes) {
      if (c.effect !== "open" || !c.effective || (c.relation !== "sixClash" && c.relation !== "punishment") || c.by.length !== 1) continue;
      const oi = ORDER.indexOf(c.by[0]!.position as NatalPos);
      if (oi < 0) continue;
      const k = [ti, oi].sort().join("-");
      if (seen.has(k)) continue;
      const elA = TOMB_MAIN_ELEMENT[ps[ti]!.branch]; const elB = TOMB_MAIN_ELEMENT[ps[oi]!.branch];
      if (!elA || !elB) continue;
      const useA = bodyUseOf(dm, elA); const useB = bodyUseOf(dm, elB);
      if (useA === useB) continue; // 同是体库或同是用库，不构成得财官
      seen.add(k);
      const [bi, ui, uEl] = useA === "体库" ? [ti, oi, elB] : [oi, ti, elA];
      const body = nodes.find((n) => n.kind === "branch" && n.index === bi)!;
      const use = nodes.find((n) => n.kind === "branch" && n.index === ui)!;
      const target: GainTool["target"] = uEl === EL.wealth ? "wealth" : "officer";
      const r = compareForce(tombPartyForce(natal[bi]!, natal, [ORDER[ui]!]), tombPartyForce(natal[ui]!, natal, [ORDER[bi]!]));
      const how = c.relation === "sixClash" ? "冲" : "刑";
      const toZh = `${at(use)}（${uEl}库，${target === "wealth" ? "财库" : "官库"}）`;
      if (r === "B") {
        push(target, "开库", null, { byZh: `${at(body)}（体库）`, toZh, holds: false, force: "以小克大", gainZh: "得不到",
          noteZh: `${body.char}${use.char}相${how}：用库力量大，体库开不动，成了用库开体库，反受其制` });
      } else {
        push(target, "开库", null, { byZh: `${at(body)}（体库）`, toZh, holds: true, force: r === "A" ? "以大克小" : "力量相当", gainZh: r === "A" ? "完整得到" : "得一部分",
          noteZh: `${body.char}${use.char}相${how}：体库开用库，是得${r === "A" ? "" : "；两边力量相当，得一部分"}` });
      }
    }
  }

  // ── 标记 ──
  const bornHome = new Set(out.filter((x) => x.way === "生" && x.flags.indexOf("生到家中") >= 0).map((x) => x.key));
  for (const x of out) {
    if (x.key && bornHome.has(x.key) && (x.way === "合" || x.way === "克") && x.holds) x.flags.push("已生到家再制合主辛苦");
  }
  for (const { t, list } of targets) {
    const feeder = t === "wealth" ? EL.food : EL.wealth;
    const homeFeeds = nodes.some((n) => home(n) && !isDm(n) && n.element === feeder);
    for (const to of list) {
      if (home(to) || homeFeeds) continue;
      for (const x of out) {
        if (x.target === t && x.key === targetKey(to) && (x.way === "合" || x.way === "克" || x.way === "穿")) x.flags.push("外面的强取易有纠纷");
      }
    }
  }
  return out.map(({ key: _key, ...rest }) => rest);
}
