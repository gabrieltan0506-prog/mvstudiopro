import { separateBirthReason } from "./sameBirthPillars.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { HIDDEN_STEMS, tenGod } from "../../shared/bazi/constants.ts";
import { isCourseHiddenCombine } from "../../shared/bazi/extras.ts";
import { partnerStem } from "./relatives.mjs";

// 盲派取法总则 4、19、20、127–129。第21课 55:16–56:44、60:32。
// 只核单人原局。到字要有实际作用，穿不作合冲，岁运之间不直接作用。
function starKind(chart, stem) {
  const god = tenGod(chart.dayMaster.stem, stem);
  const spouse =
    chart.input.gender === "male" ? ["正财", "偏财"] : ["正官", "七杀"];
  if (spouse.includes(god)) return "夫妻星";
  if (["正印", "偏印"].includes(god)) return "印";
  return null;
}
const labels = { year: "年", month: "月", day: "日", hour: "时" };
function originalStars(chart) {
  const stars = [];
  for (const position of chart.pillarNames) {
    const { stem, branch } = chart.pillars[position];
    if (starKind(chart, stem) === "夫妻星")
      stars.push(labels[position] + "干" + stem);
    if (starKind(chart, HIDDEN_STEMS[branch][0]) === "夫妻星")
      stars.push(labels[position] + "支" + branch);
  }
  return stars;
}

function layer(chart, symbols, hits) {
  const day = chart.pillars.day.branch;
  const stars = [];
  const links = [];
  for (const symbol of symbols) {
    const branch = Object.hasOwn(HIDDEN_STEMS, symbol);
    const relevant = hits.filter(
      h => h.by === symbol && !(h.position === "day" && h.type === "harm")
    );
    const effects = relevant.map(h => h.verb + h.title);
    const kind = starKind(chart, branch ? HIDDEN_STEMS[symbol][0] : symbol);
    if (branch) {
      const link = relevant.find(
        h => h.position === "day" && ["sixCombine", "sixClash"].includes(h.type)
      );
      if (link) links.push(symbol + link.verb + "日支" + day);
      for (const pos of chart.pillarNames) {
        const target = chart.pillars[pos].branch;
        if (!isCourseHiddenCombine(symbol, target)) continue;
        const where = labels[pos];
        const effect = "暗合" + where + "支" + target;
        effects.push(effect);
        if (pos === "day") links.push(symbol + effect);
      }
    }
    if (kind && effects.length) stars.push({ kind, symbol, effects });
  }
  return { stars, links };
}

// W09 第 2790、2796 段按原干定合干。第 3152、3163 段分别看双方，
// 第 3201、3236 段也有后来进展，不把对宫固定翻成分离。
function positions(pan, segment) {
  const day = pan.pillars[2][0],
    partner = partnerStem(day);
  const { yearBranch } = segment.readings[0];
  const point = (who, stem) => {
    const n = pan.locate(stem);
    return {
      who,
      stem,
      n,
      name: pan.cells[n].name,
      empty: pan.cells[n].void,
      limits: palaceLabels(n, pan.cells[n], pan.chief),
      link:
        yearBranch.n === n
          ? pan.cells[n].void
            ? "填实"
            : "同宫"
          : yearBranch.n + n === 10
            ? pan.cells[n].void
              ? "冲实"
              : "对宫"
            : null,
    };
  };
  const self = point("本人", day),
    other = point("合干", partner);
  const shared = self.n === other.n;
  return {
    self,
    other,
    shared,
    yearBranch,
    // 与双方共宫时已核过该宫，另宫须按天盘主寄干与值符再查。
    branchLimits:
      (!self.link && !other.link) ||
      yearBranch.n === self.n ||
      yearBranch.n === other.n
        ? []
        : palaceLabels(yearBranch.n, pan.cells[yearBranch.n], pan.chief),
    linked: !!(self.link || other.link),
  };
}

export function relationshipLinks({ shared, self, other }) {
  return (shared ? [self] : [self, other])
    .filter(p => p.link)
    .map(p => {
      const who = shared ? "双方" : p.who;
      return {
        同宫: "与" + who + "同宫",
        对宫: "与" + who + "所在宫相对",
        冲实: "冲实" + who + "原宫",
        填实: "填实" + who + "原宫",
      }[p.link];
    });
}

// 第21课 55:16–55:56，第22课 01:10–01:55。工具只核当令支实际合冲、暗合原局的部分。
// 不以运干同气代替支运，不从单个桃花字定婚期。
function peachReview(chart, segment, active, hits) {
  if (segment.half !== "branch" || active.length !== 1) return null;
  const [symbol] = active;
  if (symbol !== segment.luck.branch || !/^[子午卯酉]$/.test(symbol))
    return null;
  const effects = hits
    .filter(h => h.by === symbol && ["sixCombine", "sixClash"].includes(h.type))
    .map(h => h.verb + h.title);
  for (const pos of chart.pillarNames) {
    const target = chart.pillars[pos].branch;
    if (isCourseHiddenCombine(symbol, target))
      effects.push("暗合" + labels[pos] + "支" + target);
  }
  return effects.length ? { symbol, effects } : null;
}

export function relationshipTiming(
  chart,
  year,
  segment,
  pan,
  luckHits,
  annualHits
) {
  if (
    pan.method !== "yinpan" ||
    pan.manual ||
    segment.monthAsLuck ||
    segment.approximate ||
    !segment.from ||
    !segment.to ||
    !segment.luck
  )
    return null;
  const { year: birth, month, day } = chart.input.gregorian;
  // 总则 128 只用于限定研习显示范围。整段起点未满 22 岁，跳过本段。
  const earliest = [
    birth + 22,
    String(month).padStart(2, "0"),
    String(day).padStart(2, "0"),
  ].join("-");
  if (segment.from.slice(0, 10) < earliest) return null;
  const original = originalStars(chart);
  const active = segment.readings.flatMap(r => (r.luck ? [r.luck.symbol] : []));
  const luck = layer(chart, active, luckHits);
  const annual = layer(chart, [...year.annual], annualHits);
  const board = positions(pan, segment);
  const has = (row, kind) => row.stars.some(s => s.kind === kind);
  const result = [];
  if (luck.links.length && has(annual, "夫妻星"))
    result.push("运引日支，年见夫妻星");
  if (has(luck, "印") && has(annual, "夫妻星")) result.push("印运逢夫妻星年");
  if (has(luck, "夫妻星") && has(annual, "印")) result.push("夫妻星运逢印年");
  if (has(luck, "夫妻星") && has(annual, "夫妻星"))
    result.push("运年均见夫妻星");
  const peach = original.length
    ? peachReview(chart, segment, active, luckHits)
    : null;
  if (peach && annual.stars.length && !result.length) {
    const kinds = [...new Set(annual.stars.map(a => a.kind))].join("、");
    result.push(peach.symbol + "运按桃花支核对，年见" + kinds);
  }
  const repeat = annual.stars.some(
    a =>
      luck.stars.some(s => s.symbol === a.symbol) || peach?.symbol === a.symbol
  );
  const separate = separateBirthReason(chart, pan, segment);
  const joint =
    !separate && original.length > 0 && !!result.length && board.linked;
  const limited =
    board.branchLimits.length ||
    board.self.limits.length ||
    board.other.limits.length;
  const verdict = separate
    ? separate + (limited ? "，宫位受限不以吉论" : "")
    : !original.length
      ? "明干、本气未见夫妻星，另核藏干"
      : joint
        ? limited
          ? "同段有线索，宫位受限不以吉论"
          : "八字和奇门同段有线索"
        : result.length
          ? "八字有线索，年支未及双方"
          : board.linked
            ? "年支触及原宫，八字条件不足"
            : "两边未见共同线索";
  return {
    original,
    luck,
    annual,
    result,
    board,
    joint,
    repeat,
    verdict,
    peach,
  };
}

export function relationshipTimingView(row, escape, early = false) {
  if (!row) return "";
  function describe(section) {
    const list = [
      ...section.links.filter(
        x => !section.stars.some(s => x.startsWith(s.symbol))
      ),
      ...section.stars.map(
        s => s.symbol + "为" + s.kind + "，" + s.effects.join("、")
      ),
    ];
    if (section === row.luck && row.peach) {
      const { symbol, effects } = row.peach;
      const seen = new Set([
        ...section.stars.flatMap(s => s.effects),
        ...section.links.map(x => x.slice(1)),
      ]);
      const extra = effects.filter(e => !seen.has(e));
      list.push(
        symbol +
          "为桃花支" +
          (extra.length
            ? "，" + symbol + extra.join("、")
            : "，上述作用只计一次")
      );
    }
    return list.join("。") || "本项未见合冲引动或星印直接作用";
  }
  const { self, other, shared, yearBranch } = row.board;
  const who = p => p.who + p.stem + "在" + p.name;
  const limits = (shared ? [self] : [self, other])
    .filter(p => p.limits.length)
    .map(
      p =>
        (shared ? "双方共用宫" : p.who + "宫") + "受限：" + p.limits.join("、")
    );
  if (row.board.branchLimits.length)
    limits.push("年支原宫受限：" + row.board.branchLimits.join("、"));
  const links = relationshipLinks(row.board);
  const source =
    who(self) +
    "，" +
    who(other) +
    (limits.length
      ? "。" +
        limits.join("，") +
        "。受限只标原宫，不据此断感情吉凶或认定事情会发生"
      : "") +
    "。年支" +
    yearBranch.symbol +
    "落" +
    yearBranch.name +
    "，" +
    (links.join("、") || "与双方原宫既不同宫也不相对") +
    (shared ? "。两人只计一宫" : "") +
    "。";
  const evidence = !row.original.length
    ? "藏干与根气未核，不合断。"
    : row.result.length
      ? row.result.join("、") +
        "。" +
        (row.repeat ? "运年同字，不重复计证。" : "")
      : "本段未满足所查的岁运组合。";
  return (
    '<details class="birth-timing relationship-check"><summary>感情 · ' +
    escape(row.verdict) +
    "</summary><p><b>原局夫妻星</b>　" +
    escape(row.original.join("、") || "明干、本气未见，暂不合断") +
    "</p><p><b>" +
    (early ? "提前进气" : "当令运") +
    "</b>　" +
    escape(describe(row.luck)) +
    "。</p><p><b>流年</b>　" +
    escape(describe(row.annual)) +
    "。</p><p>" +
    escape(evidence) +
    "</p><p><b>奇门原宫</b>　" +
    escape(source) +
    "</p><small>盲派第 21、22 课与王氏 W09 第 2790、2796、3152、3163 段分列核对。男取财、女取官杀，支取本气。核星印配合及日支合、冲、暗合，穿不作合冲。子午卯酉支运另查实际作用，不能单凭桃花断婚期。年支同宫或相对只核位置。不能据此定婚期或分合，认识、领证、办宴分开核实。</small></details>"
  );
}
