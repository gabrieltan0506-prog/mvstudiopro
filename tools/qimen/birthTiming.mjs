import { birthInterval, matchesBirthPeriods } from "./birthPeriods.mjs";
import { youXuTerms } from "../../shared/bazi/youXuTerms.ts";
import { foodWealthArrivals } from "../../shared/bazi/foodWealth.ts";
import { detectHiddenCombines } from "../../shared/bazi/extras.ts";
import {
  adultSegment,
  firstEntryTrial,
  separateBirthReason,
} from "./sameBirthPillars.mjs";
import {
  cashMonthPosition,
  cashTiming,
  cashTimingView,
} from "./cashTiming.mjs";
import {
  relationshipTiming,
  relationshipTimingView,
} from "./relationshipTiming.mjs";
import {
  detectRelationsWithExternal,
  youXuCondition,
  harmWeightOf,
  branchActive,
} from "../../shared/bazi/relations.ts";
import {
  structureOptionsOf,
  relationOptionsOf,
} from "../../shared/bazi/pending.ts";
import { monthSpanOf } from "../../shared/bazi/timing.ts";
import { HIDDEN_STEMS, tenGod } from "../../shared/bazi/constants.ts";
import { formatLocal } from "../../shared/bazi/solarTerms.ts";
import { workTiming, workText, checkWorkMonth } from "./workTiming.mjs";

// 盲派第38课 20:00–23:18、第44课 26:14–27:38。取法总则 11、12、20、32、51。
// 这里只核明干、原支的直接关系。合、冲另有克时只记一次，不按关系数量评分。
const labels = { year: "年", month: "月", day: "日", hour: "时" };
const verbs = {
  stemCombine: "合",
  stemClash: "冲",
  stemControl: "克",
  sixCombine: "合",
  sixClash: "冲",
  harm: "穿",
  destruction: "破",
  punishment: "刑",
};
const firstSecond = ms => formatLocal(Math.ceil(ms / 1000) * 1000, 480);
function timingLayer(position, [stem, branch], parts) {
  return {
    position,
    stem,
    branch,
    ...(parts?.length === 1 ? { only: parts[0] } : {}),
  };
}

// 盲派第4课 37:05，总则12、156。岁运只提供燥湿背景，不构成运年、运月作用对。
// 先分清生克方向，再供食伤、岗位及同字应期共用。不穿的土生金不作冲穿计证。
function resolveYouXu(rows, natal, layer, climate) {
  const result = [];
  // 与命书 observe 一致，年、运地支各取有效支，节月另带当令运字作背景。
  const background =
    layer.position === "monthFlow" ? climate : climate.filter(branchActive);
  for (const row of rows) {
    if (
      row.type !== "harm" ||
      !row.conditionStatus ||
      row.ineffectiveReason ||
      !row.members.some(m => m.char === "戌")
    )
      continue;
    const original = natal.find(p =>
      row.members.some(m => m.position === p.position)
    );
    if (!original) continue;
    const [you, xu] =
      layer.branch === "酉" ? [layer, original] : [original, layer];
    if (you.branch !== "酉" || xu.branch !== "戌") continue;
    const c = youXuCondition(you, xu, [...natal, layer, ...background]);
    const holds = c.status === "holds";
    Object.assign(row, youXuTerms(c.status));
    row.conditionStatus = c.status;
    row.conditionNote = c.note;
    row.effective = holds;
    row.from = c.reverse ? xu.position : you.position;
    row.to = c.reverse ? you.position : xu.position;
    if (holds) {
      const weight = harmWeightOf(c.reverse ? you : xu, natal);
      row.harmWeight = weight.weight;
      row.harmWeightNote = weight.note;
    } else {
      delete row.harmWeight;
      delete row.harmWeightNote;
    }
    const ruling =
      c.status === "pending"
        ? "酉戌待判"
        : !holds
          ? "戌土生酉金，不论穿"
          : c.reverse
            ? "酉戌相穿，戌土克酉金"
            : "酉戌相穿，酉金穿戌土";
    const who =
      layer.position === "luck"
        ? "运支"
        : layer.position === "annual"
          ? "流年"
          : "流月";
    result.push({
      layer: layer.position,
      position: original.position,
      ruling,
      reason: c.note,
      text:
        who +
        layer.branch +
        "与" +
        labels[original.position] +
        "支" +
        original.branch +
        "，" +
        ruling,
    });
  }
  return result;
}

function direct(chart, natal, layer, climate = []) {
  const { position } = layer;
  const parts = layer.only ? [layer.only] : undefined;
  const opts = relationOptionsOf(structureOptionsOf(chart));
  const rel = detectRelationsWithExternal(natal, [layer], {
    ...opts,
    luckAnnualInteraction: false,
    luckParts: parts,
  });
  const youXu = resolveYouXu(rel.branches, natal, layer, climate);
  const hits = new Map();
  for (const [kind, rows] of [
    ["stem", rel.stems],
    ["branch", rel.branches],
  ]) {
    for (const row of rows) {
      const verb =
        row.type === "harm" &&
        layer.branch === "戌" &&
        row.members.some(m => m.char === "酉")
          ? "克"
          : verbs[row.type];
      if (
        !verb ||
        row.members.length !== 2 ||
        row.effective === false ||
        (row.conditionStatus && row.conditionStatus !== "holds")
      )
        continue;
      const from = row.members.find(m => m.position === position);
      const target = row.members.find(m => Object.hasOwn(labels, m.position));
      if (!from || !target || (parts && !parts.includes(kind))) continue;
      if (row.type === "stemControl" && row.controller !== position) continue;
      if (row.from && row.from !== position) continue;
      const key = target.position + "-" + kind;
      if (row.type === "stemControl" && hits.has(key)) continue;
      const title =
        labels[target.position] + (kind === "stem" ? "干" : "支") + target.char;
      const star =
        kind === "stem" && target.position === "day"
          ? "日主"
          : tenGod(
              chart.dayMaster.stem,
              kind === "stem" ? target.char : HIDDEN_STEMS[target.char][0]
            );
      hits.set(key, {
        key,
        title,
        star,
        verb,
        by: from.char,
        kind,
        position: target.position,
        char: target.char,
        type: row.type,
      });
    }
  }
  return { hits, rel, layer, youXu };
}

// 总则43、156。童限仍保留单看流年的原始关系，供食伤另核。月柱只给燥湿作背景。
// 两种取法不同时，标清原局柱位，不把有分歧的穿另列为直接作用或岁运同向。
function childYouXu(chart, natal, yearData, month) {
  const contextual = direct(chart, natal, yearData.layer, [month]);
  return contextual.youXu.map(row => {
    const standalone = yearData.youXu.find(r => r.position === row.position);
    if (!standalone || standalone.ruling === row.ruling) return row;
    const key = row.position + "-branch";
    if (yearData.hits.get(key)?.type === "harm") yearData.hits.delete(key);
    return { ...row, standalone };
  });
}

function childPeriod(segment) {
  return (
    segment.monthAsLuck &&
    !segment.approximate &&
    !segment.earlyEntry &&
    segment.from &&
    !!segment.to
  );
}

// 两种取法共用同一份取象说明。只用本项实际选中的柱位，不按同字另找一柱。
function childFinding(r, part) {
  const peer = r.partner;
  const link = peer
    ? `涉及原局${labels[peer.position]}${part}${peer.char}，`
    : "";
  const reason = {
    combinesOfficer: "合官杀",
    combinedBySeal: "被印合住",
    harmed: "相穿",
    clashed: "相冲",
    punished: "相刑",
    hurtLight: "有轻微牵制",
    harmPending: "相穿条件未明",
    otherRelation: "另有合制",
  }[r.reason];
  const state =
    r.status === "counts"
      ? "保留线索"
      : r.status === "blocked"
        ? "本项受限"
        : "尚待核实";
  return link + (reason ? reason + "，" : "") + state;
}

// 总则43、68、144。童限只列流年字与原局的关系，不把月柱当作外来运字再计一次。
function childAnnual(chart, segment, natal, yearData) {
  if (!childPeriod(segment)) return "";

  const annual = yearData.layer;
  const hiddenCombines = detectHiddenCombines([...natal, annual], "course");
  const rows = foodWealthArrivals(chart, {
    annual,
    relations: yearData.rel,
    hiddenCombines,
  });
  if (!rows.length) return "";

  // 月柱代运只作条件核对（如酉戌燥湿）。不把交运后的新运字带回本段。
  const { stem, branch } = chart.pillars.month;
  const month = { position: "luck", stem, branch };
  const context = foodWealthArrivals(chart, {
    annual,
    monthAsLuck: true,
    luckLayers: [month],
    hiddenCombines,
    relations: detectRelationsWithExternal(natal, [month, annual], {
      ...relationOptionsOf(structureOptionsOf(chart)),
      luckAnnualInteraction: false,
    }),
  });
  return rows
    .map(r => {
      const part = r.kind === "stem" ? "干" : "支";
      const root = r.kind === "branch" ? "本气" + HIDDEN_STEMS[r.char][0] : "";
      const start = `日干${chart.dayMaster.stem}生年${part}${r.char}${root}（${r.tenGod}），`;
      const other = context.find(
        v => v.layer === "annual" && v.kind === r.kind
      );
      if (!other) return start + "未找到对应的月柱代运依据，尚待核实";
      if (
        other.status === r.status &&
        other.reason === r.reason &&
        other.partner?.position === r.partner?.position
      )
        return start + childFinding(r, part);
      return (
        start +
        "单看流年，" +
        childFinding(r, part) +
        "。计入月柱代运" +
        stem +
        branch +
        "后，" +
        childFinding(other, part) +
        "。两种取法有分歧，尚待核实"
      );
    })
    .join("。");
}

// 本工具的收窄条件：命局同一位置、同一字、同一关系才细看节月。
// 两层分别计算，禁止运年互冲成事。节月只复核原局，不能反推事件。
export function birthTiming(chart, year, segment, pan, financeSector) {
  if (!segment || !matchesBirthPeriods(chart, pan, year, segment))
    throw Error("所选运段与当前出生资料不符，请重新排盘。");
  const natal = chart.pillarNames.map(position => ({
    position,
    stem: chart.pillars[position].stem,
    branch: chart.pillars[position].branch,
  }));
  const parts =
    segment.monthAsLuck || segment.half === "whole"
      ? ["stem", "branch"]
      : [segment.half];
  const pillar = segment.monthAsLuck
    ? chart.pillars.month.ganzhi
    : segment.luck?.ganzhi;
  const yearly = timingLayer("annual", year.annual);
  const current = pillar ? timingLayer("luck", pillar, parts) : null;
  const paired =
    current &&
    !segment.monthAsLuck &&
    !segment.approximate &&
    segment.from &&
    segment.to &&
    !firstEntryTrial(segment);
  const yearData = direct(chart, natal, yearly, paired ? [current] : []);
  const yearYouXu =
    childPeriod(segment) && yearData.youXu.length
      ? childYouXu(chart, natal, yearData, current)
      : yearData.youXu;
  const annual = yearData.hits;
  const luckData = current
    ? direct(chart, natal, current, paired ? [yearly] : [])
    : null;
  const luck = luckData?.hits ?? new Map();
  if (segment.monthAsLuck) {
    luck.delete("month-stem");
    luck.delete("month-branch");
  }
  const overlap = [];
  for (const [key, a] of annual) {
    const l = luck.get(key);
    if (l && l.type === a.type && a.verb === l.verb)
      overlap.push({ luck: l, annual: a, months: [] });
  }
  if (
    overlap.length &&
    !segment.monthAsLuck &&
    !segment.approximate &&
    segment.from &&
    segment.to
  ) {
    const span = birthInterval(chart, year, segment);
    const left = firstSecond(span.start);
    const right = firstSecond(span.end);
    for (const no of segment.monthNos) {
      const m = monthSpanOf(year.year, no);
      const start = [firstSecond(m.start), left].sort().at(-1),
        end = [firstSecond(m.end), right].sort()[0];
      if (start >= end) continue;
      const monthly = direct(
        chart,
        natal,
        timingLayer("monthFlow", m.stem + m.branch),
        paired ? [yearly, current] : []
      );
      for (const row of overlap) {
        const hit = monthly.hits.get(row.annual.key);
        if (hit?.type === row.annual.type)
          row.months.push({
            no,
            pillar: m.stem + m.branch,
            term: m.startJie,
            start,
            end,
            by: hit.by,
          });
      }
    }
  }
  const l = [...luck.values()],
    a = [...annual.values()];
  const work = workTiming(chart, pan, segment, l, a);
  if (work?.comparable && work.board.state !== "shared") {
    for (const row of overlap) {
      if (work.paired.some(h => h.key === row.annual.key)) {
        for (const m of row.months) m.work = checkWorkMonth(pan, m);
      }
    }
  }
  const cash = cashTiming(
    chart,
    segment,
    pan,
    natal,
    yearData,
    luckData,
    financeSector
  );
  if (
    cash &&
    !separateBirthReason(chart, pan, segment) &&
    ["stem", "branch"].includes(segment.half)
  ) {
    for (const row of overlap) {
      const hit = row.annual;
      const seal =
        cash.constraint &&
        hit.type === "stemCombine" &&
        hit.char === "乙" &&
        ["正印", "偏印"].includes(hit.star);
      if (!seal && !["正财", "偏财"].includes(hit.star)) continue;
      for (const m of row.months)
        m.cash =
          (seal ? "同一乙印再逢合，财路受牵制。" : "") +
          cashMonthPosition(pan, m.pillar);
    }
  }
  const child = childAnnual(chart, segment, natal, yearData);
  return {
    luck: l,
    annual: a,
    youXu: [...(paired ? luckData.youXu : []), ...yearYouXu],
    overlap,
    work,
    ...(child ? { child } : {}),
    cash,
    relationship: relationshipTiming(chart, year, segment, pan, l, a),
  };
}
export function periodHeading(year, z, escape, chart) {
  const index = year.segments.indexOf(z);
  const prev = year.segments[index - 1];
  const month = z.monthAsLuck
    ? z.readings?.map(r => r.luck?.symbol).join("")
    : "";
  const name = z.monthAsLuck
    ? "未交运 · 月柱" + (month?.length === 2 ? month : "") + "代运"
    : z.luck
      ? z.luck.ganzhi + "大运"
      : "未到大运";
  if (z.approximate || !z.from || !z.to) {
    const split = year.segments.length > 1;
    const switchHalf =
      split && year.segments[0].luck?.step === year.segments[1].luck?.step;
    const phase = split
      ? (switchHalf ? "换令" : "交运") + (index ? "后" : "前")
      : "";
    const range =
      z.from && z.to
        ? "原表估算范围 " + z.from + " 至 " + z.to
        : "按年份估算，交接时刻待核";
    const title = [name, phase, z.earlyEntry ? "提前进气" : ""]
      .filter(Boolean)
      .join(" · ");
    return "<b>" + escape(title) + "</b><small>" + escape(range) + "</small>";
  }
  const span = birthInterval(chart, year, z);
  // 原运表的交接时刻和步序都对上才是交运。同一步运由干转支只标换令。
  const adjacent = prev && !prev.approximate && prev.to === z.from;
  let localHalf;
  let label = "";
  if (z.earlyEntry) label = " · 提前进气";
  else if (adjacent && span.localStart) label = " · 正式交运";
  else if (
    adjacent &&
    z.luck &&
    !prev.earlyEntry &&
    prev.luck?.step === z.luck.step &&
    prev.luck.ganzhi === z.luck.ganzhi &&
    prev.half === "stem" &&
    z.half === "branch"
  ) {
    label = " · 换令（运干" + z.luck.stem + "转运支" + z.luck.branch + "）";
    // 命书按原运表的出生时差取日，直接换算同一切点，不另推五年。
    const offset = chart.timeBasis?.timezoneOffsetMinutes;
    if (Number.isFinite(offset))
      localHalf = formatLocal(span.start, offset, false);
  }
  // 交运与立春不足一秒时保留实刻，不把标题显示成同一时刻起止。
  const short = span.end - span.start < 1000;
  const time = ms =>
    short
      ? new Date(ms + 28800000).toISOString().slice(0, -1).replace("T", " ")
      : firstSecond(ms);
  const start = time(span.start);
  const end = time(span.end);
  const note =
    span.localStart && span.localStart !== start.slice(0, 16)
      ? "以上为北京时间。原运表按出生时差记为 " + span.localStart + " 交运。"
      : localHalf && localHalf.slice(0, 10) !== start.slice(0, 10)
        ? "以上为北京时间。命书按出生时差取日，对应 " + localHalf + " 换令。"
        : "";
  return (
    "<b>" +
    escape(name + label) +
    "</b><small>" +
    escape(start + " 至 " + end + (short ? "（不足一秒，不含终点）" : "")) +
    "</small>" +
    (note ? "<small>" + escape(note) + "</small>" : "")
  );
}

export function birthTimingView(
  chart,
  year,
  segment,
  pan,
  escape,
  timing = birthTiming(chart, year, segment, pan)
) {
  const { luck, annual, overlap, work, relationship, cash, child } = timing;
  const early = !!segment.earlyEntry;
  const trial = firstEntryTrial(segment);
  const adult = adultSegment(chart, segment);
  const showCash = cash && adult;
  const words = list =>
    list.map(h => h.by + h.verb + h.title + "（" + h.star + "）").join("、") ||
    "未见本项直接作用";
  const when = overlap
    .map(row => {
      const months = row.months
        .map(
          m =>
            "<li>" +
            escape(
              m.pillar +
                "月" +
                (trial ? " · 节月试算" : " · " + m.start + " 至 " + m.end)
            ) +
            "<small>" +
            escape(
              "八字 · 流月" +
                (row.annual.kind === "stem" ? "干" : "支") +
                m.by +
                row.annual.verb +
                "原局" +
                row.annual.title +
                "。"
            ) +
            "</small>" +
            (m.work
              ? "<small>奇门 · " +
                escape(m.work) +
                "</small>" +
                (adult
                  ? '<span data-work-month="' +
                    m.no +
                    '" data-work-start="' +
                    escape(m.start) +
                    '" data-work-end="' +
                    escape(m.end) +
                    '"></span>'
                  : "")
              : "") +
            (showCash && m.cash
              ? "<small>收支复核 · " +
                escape(m.cash) +
                '</small><span data-cash-month="' +
                m.no +
                '" data-cash-start="' +
                escape(m.start) +
                '" data-cash-end="' +
                escape(m.end) +
                '"></span>'
              : "") +
            "</li>"
        )
        .join("");
      return (
        "<p><b>" +
        escape(row.annual.title + " · " + row.annual.star) +
        "</b>　" +
        escape(
          row.luck.by === row.annual.by
            ? "运、年同为" +
                row.luck.by +
                "，" +
                row.annual.verb +
                "此字，只记一条线索。"
            : "运" +
                row.luck.by +
                "、年" +
                row.annual.by +
                "均" +
                row.annual.verb +
                "此字。"
        ) +
        "</p>" +
        (months ? "<ul>" + months + "</ul>" : "<p>本段不另列月份。</p>")
      );
    })
    .join("");
  const match =
    when || "<p>本段没有运、年同向作用于同一原局字的记录，不下推月份。</p>";
  const board = work
    ? '<section class="work-check"><b>工作与岗位 · ' +
      escape(work.verdict) +
      "</b>" +
      Object.values(workText(work, early, segment.monthAsLuck))
        .map(v => "<p>" + escape(v) + "</p>")
        .join("") +
      "<small>盲派第 9 课有单位未变的反例，第 40 课有换工作例。王氏 W09 第 3419、3841 段分看人与事。四柱一致时才交叉核对。运年同字不重复计证，不估发生概率。</small></section>"
    : "";
  return (
    '<details class="birth-timing"><summary>' +
    (trial
      ? "首运前进气试算 · 只核节月，不定应期"
      : "可能事件应期 · " +
        (work
          ? "工作与岗位 · " + work.verdict
          : overlap.length
            ? "八字内部岁运同向"
            : "岁运分看")) +
    "</summary><p><b>" +
    (segment.monthAsLuck
      ? "月柱代运"
      : segment.earlyEntry
        ? "提前进气"
        : "当令大运") +
    "</b>　" +
    escape(words(luck)) +
    "</p><p><b>流年</b>　" +
    escape(words(annual)) +
    "</p>" +
    timing.youXu
      .map(
        r =>
          '<p class="you-xu"><b>八字 · </b>' +
          (r.standalone
            ? "单看流年，" +
              escape(r.standalone.text) +
              "。<br><small>" +
              escape(r.standalone.reason) +
              "</small><br>计入月柱代运" +
              escape(chart.pillars.month.ganzhi) +
              "，" +
              escape(r.ruling) +
              "。分歧待核，不据此定应期"
            : escape(r.text)) +
          "。<br><small>" +
          escape(r.reason) +
          "</small></p>"
      )
      .join("") +
    (child
      ? "<p><b>八字 · 流年食伤单看</b>　" +
        escape(child) +
        "。月柱代运不重复计入，不据此定吉凶或应期。</p>"
      : "") +
    board +
    "<p><b>八字节月复核</b></p>" +
    match +
    "<small>盲派第 38、44 课。这里只核对直接合、冲、穿、刑、破及来干克原干。地支十神取本气。本工具另设筛选条件，月柱代运不列节月。运段明确且运、年、节月对原局同一字有相同作用，才列节月。北京时间，含起点、不含终点。候选时间供对照，不据此认定事件或吉凶。" +
    "</small></details>" +
    (showCash ? cashTimingView(cash, escape, early) : "") +
    relationshipTimingView(relationship, escape, early)
  );
}
