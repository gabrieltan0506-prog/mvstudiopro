import {
  BRANCH_ELEMENT,
  BRANCH_POSITION_WEIGHT,
  ELEMENTS,
  STEM_ELEMENT,
  controls,
  detectExtras,
  detectLuRen,
  detectRelations,
  detectTombs,
  detectVoid,
  gainToolsOf,
  makePillarDetail,
  rootOf,
  sourceGuardOf,
  type Branch,
  type Stem,
  type BranchRelation,
  type Element,
  type PositionedPillar,
  type StemRelation,
} from "../../../../shared/bazi";
import { validateFourPillars } from "../../../../shared/bazi/fromPillars";

const order = ["year", "month", "day", "hour"] as const;
export const position: Record<string, string> = {
  year: "年",
  month: "月",
  day: "日",
  hour: "時",
  luck: "運",
  annual: "流年",
  monthFlow: "流月",
  daily: "流日",
};
export const relationNames: Partial<
  Record<BranchRelation["type"] | StemRelation["type"], string>
> = {
  stemCombine: "合",
  stemClash: "沖",
  stemControl: "克",
  sixCombine: "合",
  tripleCombine: "三合",
  halfCombine: "半合",
  archCombine: "拱",
  sixClash: "沖",
  triplePunishment: "三刑",
  punishment: "刑",
  harm: "穿",
  destruction: "破",
};
export function displayRelation(r: BranchRelation | StemRelation) {
  if (r.type === "harm") {
    const source = r.members.find(m => m.position === r.from)?.char;
    if (source === "戌") return "克";
    if (r.members.some(m => m.char === "子" || m.char === "申"))
      return "穿（害）";
  }
  return relationNames[r.type];
}
export const unique = <T>(values: T[]) => Array.from(new Set(values));
export const elementOf = (s: string) =>
  STEM_ELEMENT[s as keyof typeof STEM_ELEMENT] ??
  BRANCH_ELEMENT[s as keyof typeof BRANCH_ELEMENT];
const trad = (s: string) =>
  s
    .replaceAll("时", "時")
    .replaceAll("财", "財")
    .replaceAll("伤", "傷")
    .replaceAll("杀", "殺")
    .replaceAll("开", "開")
    .replaceAll("库", "庫")
    .replaceAll("体", "體")
    .replaceAll("减", "減")
    .replaceAll("禄", "祿")
    .replaceAll("虚", "虛")
    .replaceAll("气", "氣");

// 总则 153。仅在本书中把戊己见丑按末等根列出，保留共享排盘的默认行为。
export const bookRoot = (stem: Stem, branch: Branch) =>
  rootOf(stem, branch, {
    rootMode:
      STEM_ELEMENT[stem] === "土" && branch === "丑" ? "hiddenStems" : "course",
  });

export function natalOf(input: readonly string[]) {
  if (
    input.length !== 4 ||
    input.some(p => typeof p !== "string" || p.length !== 2)
  )
    throw new Error("須完整提供四柱");
  const [year, month, day, hour] = input;
  const { pillars } = validateFourPillars({ year, month, day, hour });
  const dm = pillars.day.stem;
  const tools = gainToolsOf({ pillars, dayMaster: { stem: dm } });
  const origins = sourceGuardOf({ pillars, dayMaster: { stem: dm } });
  const natal: PositionedPillar[] = order.map(n => ({
    position: n,
    ...pillars[n],
  }));
  const cards = order.map((n, i) => {
    const p = makePillarDetail(pillars[n].index, dm, n === "day");
    return {
      name: position[n],
      pillar: p.ganzhi,
      area: i < 2 ? "家外" : "家裡",
      god: trad(p.stemTenGod),
      weight: BRANCH_POSITION_WEIGHT[n],
      hidden: p.hiddenStems.map(s => ({ stem: s.stem, god: trad(s.tenGod) })),
      branch: p.branch,
      root: Boolean(bookRoot(dm, p.branch)),
    };
  });
  const extras = detectExtras(natal);
  const strengths = ELEMENTS.map(element => {
    const sources = cards.filter(p =>
      p.hidden.some(h => STEM_ELEMENT[h.stem] === element)
    );
    const weight = sources.reduce((sum, p) => sum + p.weight, 0);
    const held = new Set<string>();
    for (const h of extras.hiddenCombines) {
      if (h.conditionStatus === "pending") continue;
      for (const { a, b } of h.stemPairs) {
        [a, b].forEach(({ stem }, i) => {
          const other = i ? a : b;
          if (
            STEM_ELEMENT[stem] === element &&
            controls(STEM_ELEMENT[other.stem], element)
          )
            held.add(h.members[i].position);
        });
      }
    }
    const constrained = sources
      .filter(p => held.has(order[cards.indexOf(p)]))
      .reduce((sum, p) => sum + p.weight, 0);
    return {
      element,
      weight,
      constrained,
      available: weight - constrained,
      branches: sources.map(c => c.name + "支" + c.branch),
    };
  });
  const power = [pillars.month.branch, pillars.hour.branch];
  const tones = natal.flatMap(p =>
    (p.position === "day" ? [p.branch] : [p.stem, p.branch]).map(char => {
      const e = elementOf(char);
      const polarity =
        e === "土"
          ? "未戌".includes(p.branch) ||
            ["木", "火"].includes(BRANCH_ELEMENT[p.branch])
          : ["木", "火"].includes(e);
      return {
        char,
        polarity,
        home: p.position === "day" || p.position === "hour",
      };
    })
  );
  const noble = tones
    .filter(
      p => p.home && tones.filter(x => x.polarity === p.polarity).length === 1
    )
    .map(p => p.char);
  const roots = cards.filter(c => c.root).map(c => c.name + "支" + c.branch);
  // 得官工具以印为工具，以官为目标。书中按实际生克方向呈现。
  const routes = tools
    .filter(x => x.holds)
    .map(x => {
      const viaSeal = x.target === "officer" && x.way === "生";
      const by = trad(viaSeal ? x.toZh : x.byZh),
        to = trad(viaSeal ? x.byZh : x.toZh);
      const way =
          x.way === "合" && x.noteZh.includes("暗合") ? "暗合" : trad(x.way),
        result = trad(x.gainZh);
      const path = by + way + to + (viaSeal ? "，" + to + "生日干" + dm : "");
      return { target: x.target, by, to, way, result, path };
    })
    .sort(
      (a, b) =>
        Number(b.result === "完整得到") - Number(a.result === "完整得到")
    );
  // 总则 6、65、88。同一位置的刃兼论禄，不作为两个独立支点。
  const luRen = unique(
    detectLuRen(natal).map((l, _, all) => {
      const also = all.some(
        x =>
          x.stemPosition === l.stemPosition &&
          x.branchPosition === l.branchPosition &&
          x.name === "羊刃"
      );
      return (
        position[l.stemPosition] +
        "干" +
        l.stem +
        (also ? "羊刃" : "祿") +
        "在" +
        position[l.branchPosition] +
        "支" +
        l.branch +
        (also ? "（兼論祿）" : "")
      );
    })
  );
  const sources = origins.map(r => {
    const loc = trad(r.positionZh),
      i = cards.findIndex(c => c.name === loc[0]);
    const stem = loc.endsWith("干");
    const roots = r.origin.branches.map(
      p => position[p.position] + "支" + p.branch
    );
    const hint = (side: typeof r.guard) => {
      const char = side.charZh;
      if (!char) return "未見";
      const where = trad(side.whereZh).split("、")[0].replace(/^同柱/, "");
      const j = cards.findIndex(c => c.name === where[0]);
      const gap = Math.abs(i - j),
        diagonal = gap === 1 && where.endsWith("干") !== stem;
      const weak = gap > 1 || side.state === "弱" || diagonal;
      const thin =
        where.endsWith("干") &&
        !natal.some(p => bookRoot(char as Stem, p.branch));
      return (
        char +
        " · " +
        (side.state === "藏"
          ? "藏"
          : weak
            ? diagonal
              ? "斜對，弱"
              : "隔柱，弱"
            : thin
              ? "虛透，薄"
              : gap === 0
                ? "同柱"
                : "相連")
      );
    };
    const describe = (side: typeof r.guard) => {
      const places = trad(side.whereZh).split("、");
      if (side.state === "藏") return places.join("、") + "（藏干，力量弱）";
      return places.length > 1
        ? hint(side) + "；" + places.slice(1).join("、") + "（藏干，力量弱）"
        : hint(side);
    };
    const exact = stem
      ? cards
          .filter(c => c.hidden.some(h => h.stem === r.char))
          .map(c => c.name + "支" + c.branch)
      : roots;
    const real = stem
      ? cards.flatMap(c => {
          const h = bookRoot(r.char as Stem, c.branch);
          return h && !h.sameStem
            ? [
                c.name +
                  "支" +
                  c.branch +
                  "藏" +
                  h.hiddenStem +
                  "，為" +
                  r.char +
                  "立根",
              ]
            : [];
        })
      : [];
    const originText = !r.char
      ? "未見本字"
      : unique([
          ...exact.map(s => (real.length ? s + "藏" + r.char : s)),
          ...real,
        ]).join("、") || "虛透，未見實根";
    return {
      key: r.key,
      char: r.char,
      location: loc,
      roots: exact,
      originText,
      source: trad(r.source.charZh),
      sourceState: r.source.state,
      sourceHint: describe(r.source),
      guard: trad(r.guard.charZh),
      guardState: r.guard.state,
      guardHint: describe(r.guard),
    };
  });
  const { stems, branches } = detectRelations(natal);
  const links = [...stems, ...branches].flatMap(r => {
    const label = displayRelation(r);
    if (
      !label ||
      r.effective === false ||
      ("conditionStatus" in r && r.conditionStatus === "pending")
    )
      return [];
    const members = [...r.members];
    if ("controller" in r && r.controller === members[1]?.position)
      members.reverse();
    if ("from" in r && r.from === members[1]?.position) members.reverse();
    return [
      {
        label,
        chars: members.map(m => m.char),
        positions: members.map(m => position[m.position]),
      },
    ];
  });
  for (const h of extras.hiddenCombines)
    if (h.conditionStatus !== "pending")
      links.push({
        label: "暗合",
        chars: h.members.map(m => m.char),
        positions: h.members.map(m => position[m.position]),
      });
  for (const s of extras.selfCombines)
    links.push({
      label: "自合",
      chars: [s.stem, s.branch],
      positions: [position[s.position], position[s.position]],
    });
  const branchesOf = (e: Element) =>
    unique(
      natal.filter(n => BRANCH_ELEMENT[n.branch] === e).map(n => n.branch)
    );
  const roleOf = (offset: number) =>
    ELEMENTS[(ELEMENTS.indexOf(STEM_ELEMENT[dm]) + offset) % 5];
  const details = {
    cards,
    strengths,
    power,
    noble,
    roots,
    routes,
    sources,
    links,
    luRen,
    tombs: detectTombs(natal).map(t => t.branch + "藏" + t.tombOf.join("、")),
    voids: detectVoid(natal, {
      day: pillars.day.index,
      year: pillars.year.index,
    }).map(v => ({ basis: position[v.basis], chars: v.voidBranches })),
  };
  return { natal, dm, details, roleOf, branchesOf, pillars, tools };
}
export type Natal = ReturnType<typeof natalOf>;
