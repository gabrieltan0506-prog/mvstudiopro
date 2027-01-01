import { coversLuckThrough } from "./luckCoverage";
import {
  palaceHarms,
  palaceLabels,
  punishedStems,
  punishmentMeaning,
} from "./yinMarks";
import { projectedPractice } from "../qimenPractice";
import type { YinPan } from "./yinPan";
import { getYearsContext, type BaziChart, type YearQuery } from "./chart";
import { luckEarlyEntryOf, type LuckSegmentInfo } from "./timing";
import type { QimenMethod } from "../qimenMethod";
import { birthYinSeed, projectYinPeriod, restoreYinPan } from "./yinBirth";

// 仅在调用方选择生时对照时计算。复用八字的进气、分运和月柱代运，不从年号猜起运。
export function getBirthQimenYears(
  chart: BaziChart,
  query: YearQuery,
  method: QimenMethod = "yinpan"
) {
  const last = chart.luck.steps.at(-1);
  if (!last) throw Error("缺少可用的大运表");
  const seed = birthYinSeed(chart, method);
  const pan = restoreYinPan(seed, seed.sourcePillars);
  // 命书进气延续到实际交运。跨过立春但仍未到交运日时，不退回上步运。
  function forBook(year: number, part: LuckSegmentInfo): LuckSegmentInfo {
    // 年份估算只能保留原运表的交接顺序，不能推定提前进气延续到哪一刻。
    if (part.approximate) return part;
    const previous = luckEarlyEntryOf(chart, year - 1);
    if (!previous || part.earlyEntry || (part.luck?.step ?? 0) >= previous.step)
      return part;
    const { step, ganzhi, by, char } = previous;
    const pillar = chart.luck.steps.find(p => p.step === step);
    if (!pillar || pillar.ganzhi !== ganzhi) throw Error("进气与原大运表不符");
    return {
      ...part,
      luck: { step, ganzhi, stem: pillar.stem, branch: pillar.branch },
      monthAsLuck: false,
      earlyEntry: { by, char },
      half: "stem",
    };
  }
  const years = getYearsContext(chart, query).map(y => ({
    year: y.year,
    annual: y.annual.ganzhi,
    segments: y.luckSegments.map((part, i, parts) => {
      // 交接时刻同时是前段终点和后段起点。相邻段未定时，两边都不能细断。
      const next = parts[i + 1];
      const s =
        next?.approximate && part.to === next.from
          ? { ...part, approximate: true }
          : forBook(y.year, part);
      const symbols = s.monthAsLuck
        ? Array.from(chart.pillars.month.ganzhi)
        : !s.luck
          ? []
          : s.half === "stem" || s.half === "branch"
            ? [s.luck[s.half]]
            : Array.from(s.luck.ganzhi);
      return {
        ...s,
        readings: (symbols.length ? symbols : [null]).map(active =>
          projectYinPeriod(pan, y.annual.ganzhi, active)
        ),
      };
    }),
  }));
  if (years.some(y => y.segments.some(s => !s.luck && !s.monthAsLuck)))
    throw Error("生时盘缺少首步大运依据，不能以月柱补足");
  if (years.some(y => !coversLuckThrough(chart, y.year)))
    throw Error("流年超出已排大运，请调整起始年");
  return { pan, years };
}

type Projection = ReturnType<typeof projectYinPeriod>;

// W09 ¶3419、3841、3921 分看流年对人及事情的阻力。这里是分段趋避提示，
// 不把生克直接等同成败，也不给当令字和年干支分配分数。
export function periodGuidance(
  pan: YinPan,
  readings: readonly Projection[],
  early = false,
  monthAsLuck = false
) {
  const first = readings[0];
  if (!first) throw Error("缺少生时岁运对照");
  const { self, yearStem, yearBranch } = first;
  const luck = readings.flatMap(r => (r.luck ? [r.luck] : []));
  const points = [...luck, yearStem, yearBranch];
  // 保留各字自己的标记。支只定位，不能把同宫天干的刑墓写在支上。
  const obstacles = new Set<string>();
  const affected = new Set<number>();
  const extra = new Map<number, string>();
  if (pan.method === "yinpan") {
    for (const { n, name } of points) {
      if (affected.has(n)) continue;
      for (const { stem, mark } of palaceHarms(n, pan.cells[n], pan.chief)) {
        affected.add(n);
        const specific = mark === "入墓" || mark === "击刑";
        obstacles.add(name + "宫" + (specific ? stem : "") + mark);
        if (specific && !points.some(p => p.n === n && p.symbol === stem))
          extra.set(n, mark);
      }
    }
  }
  // 本人宫也要核四害。本人宫独有的标记不转给运年字作拆补。
  const selfLabels =
    pan.method === "yinpan"
      ? palaceLabels(self, pan.cells[self], pan.chief)
      : [];
  const selfBlocked = selfLabels.length > 0;
  const relationText: Record<string, string> = {
    同宫: "与本人同宫",
    比和: "与本人比和",
    生我: selfBlocked ? "生本人宫，不计助力" : "生助本人",
    克我: "克本人宫",
    我生: "需要本人多投入",
    我克: "本人克此宫，需主动掌握进度",
  };
  // 当令与年干只标相对位置，不借用年支取期。同宫只标一次，年支已有说明时不重复。
  const opposite =
    pan.method === "yinpan" && !yearBranch.opposesSelf
      ? [yearStem, ...luck].find(p => p.opposesSelf)
      : undefined;
  const describe = (p: Projection["yearStem"]) =>
    p.symbol +
    "落" +
    p.name +
    "宫，" +
    (affected.has(p.n) ? "原宫受限" : relationText[p.toSelf]) +
    (p === opposite ? "，与本人宫相对" : "");
  const reason =
    [
      "本人日干" + pan.pillars[2][0] + "在" + pan.cells[self].name + "宫",
      ...luck.map(
        p =>
          (early
            ? "提前看"
            : monthAsLuck
              ? "月柱"
              : luck.length > 1
                ? "大运"
                : "当令") +
          describe(p) +
          "，见" +
          p.door +
          "门"
      ),
      "年干" + describe(yearStem),
      "年支" +
        describe(yearBranch) +
        "，见" +
        yearBranch.door +
        "门" +
        (yearBranch.opposesSelf ? "，与本人宫相对" : ""),
    ].join("。") + "。";
  if (pan.method !== "yinpan")
    return {
      verdict: "按所选时家盘对照",
      reason,
      action: "先核实当年的实际条件，再定进退。",
    };
  const help = points.some(
    p => !affected.has(p.n) && (p.toSelf === "生我" || p.toSelf === "比和")
  );
  const pressure = points.some(p => p.toSelf === "克我");
  const effort = points.some(p => p.toSelf === "我生");

  const support = luck.find(p => p.toSelf === "生我" && !affected.has(p.n));
  const mixed =
    !early &&
    luck.length === 1 &&
    support &&
    [yearStem, yearBranch].some(p => p.toSelf === "克我")
      ? "运有助，年有阻"
      : "吉中有阻";
  function judgment() {
    if (affected.size) return !help ? "偏凶，宜守" : "取用受阻，不以吉论";
    if (selfBlocked) return "本人宫受限，不以吉论";
    if (pressure) return help ? mixed : "偏凶，宜守";
    if (yearBranch.opposesSelf) return "有变，宜稳";
    if (effort) return help ? "有助，量力而行" : "耗力，宜缓";
    if (!help) return "平稳，宜守成";
    return early ? "偏吉，宜先准备" : "偏吉，宜进";
  }
  const helpByDoor: Record<string, string> = {
    休: "请能协助的人先协调时间，留出替补时段。",
    生: "先确认可调动的人手和预算，再承诺交付。",
    开: "先争取授权，再敲定分工与期限。",
    景: "请熟悉手续的人核对书面要求。",
    杜: "请熟悉流程的人先查准入条件。",
    伤: "请有经验的人协助试做，找出易出错的步骤。",
    惊: "请能协调的人出面，先谈妥分歧最大的一项。",
    死: "请原负责人协助收尾，再接新任务。",
  };
  const prep = early ? "交运前先试行新分工，暂不追加长期承诺。" : "";
  const affectedPalaces = Array.from(affected);
  const hasTomb = Array.from(extra.values()).includes("入墓");
  const hits = affectedPalaces.flatMap(n =>
    punishedStems(n, pan.cells[n]).map(symbol => ({ n, symbol }))
  );
  const obstacle = projectedPractice(readings, early, monthAsLuck, hits);
  let site: typeof obstacle.site;
  function advice() {
    // 同宫击刑按实际受刑字核物，不将该刑转给当令字。
    if (hits.length) {
      site = obstacle.site;
      const mixedVoid = affectedPalaces.some(
        n => pan.cells[n].void && (extra.has(n) || hits.some(h => h.n === n))
      );
      const tomb = hasTomb && !points.some(p => p.marks.includes("入墓"));
      return (
        (mixedVoid ? "原宫兼有空亡与刑墓，不能只按空亡处理。" : "") +
        (tomb ? "先确认搁置的资源能否启用，另备替代方案。" : "") +
        obstacle.action
      );
    }
    const empty = points.find(p => p.marks.includes("空亡"));
    const onlyVoid = points.every(p => p.marks.every(m => m === "空亡"));
    if (extra.size && onlyVoid && (!empty || extra.has(empty.n))) {
      const reason = empty ? "原宫兼有空亡与刑墓，不能只按空亡处理。" : "";
      return (
        reason +
        (hasTomb
          ? "先确认搁置的资源能否启用，另备替代方案。"
          : "先小范围试做，查清容易返工的环节。")
      );
    }
    if (obstacle.action) {
      site = obstacle.site;
      return obstacle.action;
    }
    if (selfBlocked) return "先核实自己能承担的时间与责任，再确认安排。";
    if (pressure) {
      if (
        [yearStem, yearBranch].some(p => p.toSelf === "克我") &&
        yearStem.n === yearBranch.n
      )
        return "年干支同宫，先把受限的那件事谈清，确认谁能决定、何时能办。";
      return support
        ? helpByDoor[support.door]
        : "先核实限制来自谁，谈妥调整期限再承诺。";
    }
    if (yearBranch.opposesSelf) return "把可能变动的日期和替代人选提前定好。";
    if (effort && help)
      return "先请愿意协助的人接手一项工作，再核算自己还要投入多少时间。";
    if (effort)
      return early
        ? "先列出能腾出的时间，等交接落实再排期。"
        : "先约定自己能承担的工时与费用，超出时重新分工。";
    return help
      ? "先请能协助的人确认分工，小范围做成后再扩大。"
      : "维持现有安排，等人手与时间都确认后再加任务。";
  }
  const warning = [
    ...Array.from(obstacles),
    ...(affected.has(self)
      ? []
      : selfLabels.map(mark => pan.cells[self].name + "宫" + mark)),
  ].join("、");
  const change =
    yearBranch.opposesSelf && (pressure || affected.size > 0)
      ? "同时留出可调整的日期。"
      : obstacles.size > 1 && !affected.has(yearBranch.n)
        ? helpByDoor[yearBranch.door]
        : "";
  const meaning = Array.from(new Set([self, ...affectedPalaces]))
    .map(n => punishmentMeaning(n, pan.cells[n]))
    .join("");
  const action = prep + advice() + change;
  return {
    verdict: judgment(),
    reason: reason + (warning ? warning + "。" : "") + meaning,
    action,
    ...(site ? { site } : {}),
  };
}
