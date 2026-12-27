import { youXuTerms } from "../../../../shared/bazi/youXuTerms";
import {
  BRANCH_ELEMENT,
  STEM_ELEMENT,
  controls,
  detectRelationsWithExternal,
  detectHiddenCombines,
  guardOfStem,
  youXuCondition,
  SELF_COMBINES_COURSE,
  type PositionedPillar,
  type Element,
} from "../../../../shared/bazi";
import { parseGanzhi } from "../../../../shared/bazi/fromPillars";
import {
  bookRoot as rootOf,
  elementOf,
  position,
  displayRelation,
  unique,
  type Natal,
} from "./structure";

type Layer = "luck" | "annual" | "monthFlow" | "daily";
export type Level = -1 | 0 | 1;
export type Marker = { level: Level; label: string };
type Area = "capacity" | "work" | "money" | "home";
export type Evidence = { area: Area; sign: Level; text: string };
export function observe(
  chart: Natal,
  layer: Layer,
  value: string,
  context: PositionedPillar[] = [],
  active?: string,
  climate?: PositionedPillar
) {
  if (
    context.some(
      c =>
        (layer === "monthFlow" && c.position !== "annual") ||
        layer === "daily" ||
        (layer === "annual" && c.position !== "luck") ||
        (layer === "luck" && c.position !== "annual")
    )
  )
    throw new Error("不能直接混用運月、運日或歲日");
  const month = chart.pillars.month;
  const natalMonth = month.stem + month.branch;
  if (
    climate &&
    (layer !== "monthFlow" ||
      climate.position !== "luck" ||
      (!climate.only && climate.stem + climate.branch !== natalMonth))
  )
    throw new Error("燥濕背景只取月內當令運字");
  const { stem, branch } = parseGanzhi(value);
  const external: PositionedPillar = { position: layer, stem, branch };
  const monthAsLuck =
    layer === "luck" && value === natalMonth && active === value;
  if (layer === "luck" && !monthAsLuck) {
    if (active !== stem && active !== branch) throw new Error("未指定當令字");
    external.only = active === stem ? "stem" : "branch";
  }
  const members = [...chart.natal, ...context];
  const hits: Evidence[] = [];
  const struckRoots = new Set<string>();
  const add = (area: Area, sign: Level, text: string) =>
    hits.push({ area, sign, text });
  const state = position[layer];
  const { roleOf, dm } = chart;
  const areaFor = (e: Element): Area =>
    e === roleOf(2)
      ? "money"
      : e === roleOf(3) || e === roleOf(1)
        ? "work"
        : "capacity";
  const rel = detectRelationsWithExternal(members, [external], {
    profile: "mangpai",
    luckAnnualInteraction: false,
  });
  // 总则 12、156。运字只给酉戌的燥湿判定作背景，不与月柱构成作用对。
  for (const r of rel.branches) {
    if (r.type !== "harm" || !r.members.some(m => m.char === "戌")) continue;
    const pair = [...members, external].filter(p =>
      r.members.some(m => m.position === p.position)
    );
    const you = pair.find(p => p.branch === "酉"),
      xu = pair.find(p => p.branch === "戌");
    if (!you || !xu) continue;
    if (climate) {
      const c = youXuCondition(you, xu, [...members, external, climate]);
      Object.assign(r, youXuTerms(c.status));
      r.conditionNote = c.note;
      r.conditionStatus = c.status;
      r.effective = c.status === "holds";
      r.from = c.reverse ? xu.position : you.position;
      r.to = c.reverse ? you.position : xu.position;
    }
    if (
      r.conditionStatus === "notMet" &&
      !pair.some(
        p => p.position === "luck" && pair.some(q => q.position === "annual")
      )
    ) {
      add(
        areaFor("金"),
        0,
        position[xu.position] + "戌生" + position[you.position] + "酉"
      );
    }
  }
  for (const r of [...rel.branches, ...rel.stems]) {
    const kind = displayRelation(r);
    if (
      (layer === "annual" || layer === "luck") &&
      r.members.length === 2 &&
      r.members.some(m => m.position === "luck") &&
      r.members.some(m => m.position === "annual")
    )
      continue;
    if (
      !kind ||
      !r.effective ||
      ("conditionStatus" in r && r.conditionStatus === "pending")
    )
      continue;
    const origin = r.members.find(m => m.position === layer);
    if (!origin) continue;
    const others = r.members.filter(m => m.position !== layer);
    for (const n of others) {
      const target = areaFor(elementOf(n.char));
      const local = chart.natal.some(p => p.position === n.position);
      if (
        r.type === "stemClash" &&
        elementOf(n.char) === roleOf(4) &&
        controls(elementOf(stem), elementOf(n.char)) &&
        local
      ) {
        const target = chart.natal.find(p => p.position === n.position)!;
        const guard = guardOfStem(chart.natal, target);
        add(
          "capacity",
          guard ? 0 : -1,
          state +
            stem +
            "克" +
            position[n.position] +
            "干" +
            n.char +
            (guard ? "，有" + guard.replace("时", "時") + "擋，影響較輕" : "")
        );
        continue;
      }
      const stress = [
        "sixClash",
        "harm",
        "punishment",
        "triplePunishment",
        "destruction",
        "stemClash",
      ].includes(r.type);
      const light = "taiSui" in r && r.taiSui === "minor";
      const recipient = "to" in r && r.to;
      const label = state + origin.char + kind + position[n.position] + n.char;
      if (r.type === "stemControl") {
        if (
          r.isAlsoClash ||
          rel.stems.some(
            t =>
              t.type === "stemCombine" &&
              t.members.every(m =>
                r.members.some(k => k.position === m.position)
              )
          )
        )
          continue;
        if (r.controller === layer) add(target, local ? -1 : 0, label);
        else
          add(
            target === "capacity" &&
              n.char === dm &&
              elementOf(stem) === roleOf(2)
              ? "money"
              : target,
            n.char === dm && elementOf(stem) === roleOf(2) ? 1 : 0,
            position[n.position] + n.char + "克" + state + stem
          );
      } else if (stress) {
        const sign =
          local && !light && (!recipient || recipient === n.position) ? -1 : 0;
        // 月支为财库时，标明作用落到库上，保留岁、月各自的位置。
        const tomb = (
          { 金: "丑", 木: "未", 火: "戌", 水: "辰", 土: "辰" } as const
        )[roleOf(2)];
        const onMonth =
          layer === "monthFlow" &&
          n.position === "annual" &&
          origin.char === tomb &&
          ["sixClash", "punishment"].includes(r.type);
        const desc =
          recipient === layer || onMonth
            ? position[n.position] + n.char + kind + state + origin.char
            : label;
        add(target, sign, desc);
        if (
          sign < 0 &&
          chart.details.roots.includes(position[n.position] + "支" + n.char)
        ) {
          struckRoots.add(n.position);
          if (target !== "capacity") add("capacity", -1, desc);
        }
        if (n.position === "day" && n.char === chart.pillars.day.branch)
          add("home", sign, desc);
      } else if (others.length === 1) {
        const contact =
          n.position === "day" &&
          (elementOf(origin.char) === roleOf(2) ||
            elementOf(origin.char) === roleOf(3));
        const bindsSeal =
          elementOf(n.char) === roleOf(4) &&
          controls(elementOf(origin.char), elementOf(n.char));
        add(
          contact ? areaFor(elementOf(origin.char)) : target,
          contact ? 1 : local && bindsSeal ? -1 : 0,
          label
        );
      }
    }
    if (others.length > 1)
      add(
        "capacity",
        0,
        state +
          origin.char +
          "與" +
          others.map(m => position[m.position] + m.char).join("、") +
          kind
      );
  }
  if (external.only !== "stem") {
    for (const h of detectHiddenCombines([...members, external])) {
      const peer = h.members.find(m => m.position !== layer);
      if (
        !peer ||
        (layer === "luck" && peer.position === "annual") ||
        (layer === "annual" && peer.position === "luck") ||
        !h.members.some(m => m.position === layer) ||
        h.conditionStatus === "pending"
      )
        continue;
      add(
        areaFor(elementOf(peer.char)),
        0,
        state + branch + "與" + position[peer.position] + peer.char + "暗合"
      );
    }
    const hasRoot = rootOf(dm, branch);
    const contested = hits.some(
      h =>
        h.sign === -1 &&
        h.text.includes(state + branch) &&
        !h.text.startsWith(state + branch + "穿") &&
        !h.text.startsWith(state + branch + "克")
    );
    const checked = rel.branches.some(
      r =>
        r.effective &&
        ["harm", "sixClash", "punishment", "triplePunishment"].includes(
          r.type
        ) &&
        r.members.some(m => m.position === layer)
    );
    if (hasRoot)
      add(
        "capacity",
        contested ? 0 : 1,
        state + branch + "藏" + hasRoot.hiddenStem + "，與日主" + dm + "同根"
      );
    for (const p of chart.natal) {
      const origin = rootOf(p.stem, branch);
      if (p.stem !== dm && origin && STEM_ELEMENT[p.stem] === roleOf(4))
        add(
          "capacity",
          checked ? 0 : 1,
          state +
            branch +
            "可作" +
            position[p.position] +
            "干" +
            p.stem +
            "的根" +
            (checked ? "，有牽制" : "")
        );
    }
    if (BRANCH_ELEMENT[branch] === roleOf(2)) {
      const flows = chart.details.routes.some(
        r => r.target === "wealth" && r.to.includes(branch)
      );
      add(
        "money",
        !contested && flows ? 1 : 0,
        state + branch + (flows ? "重見原局財路" : "帶財星")
      );
    }
  }
  if (external.only !== "branch") {
    if (STEM_ELEMENT[stem] === roleOf(4))
      add(
        "capacity",
        hits.some(h => h.sign === -1 && h.text.includes(state + stem)) ? 0 : 1,
        state + stem + "生身"
      );
    if (STEM_ELEMENT[stem] === roleOf(2))
      add("money", 0, state + stem + "透財星");
  }
  // 与八字 extras、withoutMonthSelfEcho 一致。代运不重复计本柱自合和自身伏吟。
  if (
    layer !== "luck" &&
    !external.only &&
    SELF_COMBINES_COURSE.includes(value)
  )
    add("work", 0, state + value + "自合");
  for (const p of members) {
    if (p.position === "luck" || (layer === "luck" && p.position === "annual"))
      continue;
    if (monthAsLuck && p.position === "month") continue;
    if (external.only !== "stem" && p.branch === branch)
      add(
        areaFor(elementOf(branch)),
        0,
        state + branch + "與" + position[p.position] + "支伏吟"
      );
    if (external.only !== "branch" && p.stem === stem)
      add(
        areaFor(elementOf(stem)),
        0,
        state + stem + "與" + position[p.position] + "干伏吟"
      );
  }
  // 承載的根全被牽動時，重見財路先列為機會，不直接當作已能接住。
  if (struckRoots.size && struckRoots.size === chart.details.roots.length) {
    for (const h of hits) if (h.sign > 0 && h.area === "money") h.sign = 0;
    add("work", -1, state + branch + "牽動全部原根，先保留交接時間");
  }
  const trend = (area?: Area): Level => {
    const signs = unique(
      hits.filter(h => !area || area === h.area).map(h => h.sign)
    );
    return Math.sign(signs.reduce<number>((a, b) => a + b, 0)) as Level;
  };
  const vector = {
    capacity: trend("capacity"),
    money: trend("money"),
    work: trend("work"),
    home: trend("home"),
  };
  return {
    external,
    hits,
    vector,
    balance: impact(hits),
  };
}
export type Observation = ReturnType<typeof observe>;

// 章节用 vector 概括各领域。日历另按独立作用计，避免同一件事涉及
// 两个领域时重复计权，也不把无关的空领域当作三份反证。
export function impact(hits: readonly Evidence[]) {
  const signs = new Map<string, Level>();
  for (const { sign, text } of hits) {
    if (!sign || !text.trim()) continue;
    const prior = signs.get(text);
    signs.set(text, prior === undefined || prior === sign ? sign : 0);
  }
  const known = Array.from(signs.values()).filter(Boolean);
  // 保留一份中性基准。首次出现的作用不直接用满整层，重复支持逐步饱和。
  return (
    known.reduce<number>((sum, sign) => sum + sign, 0) / (1 + known.length)
  );
}

// 排程参考的编排尺度，非发生概率。运年共占 68%，月 18%，日 14%。
export const scoreWeights = { luck: 17, annual: 17, month: 9, day: 7 } as const;
export function combine(
  luck: Observation,
  annual: Observation,
  month: Observation,
  day: Observation
) {
  // 正負皆未成立、但運年都有明確互動，記為雙層中性。若缺方向且缺互動則留空。
  const major = [luck, annual];
  const directional = major.some(o =>
    o.hits.some(h => h.sign !== 0 && h.text.trim())
  );
  const documentedNeutral = major.every(o => o.hits.some(h => h.text.trim()));
  if (!directional && !documentedNeutral) return null;
  const total =
    50 +
    luck.balance * scoreWeights.luck +
    annual.balance * scoreWeights.annual +
    month.balance * scoreWeights.month +
    day.balance * scoreWeights.day;
  // 只在最终一步取整，避免二进制浮点把恰好半分误舍。
  return Math.round(Number(total.toFixed(10)));
}
