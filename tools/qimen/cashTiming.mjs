import { natalOf } from "../../server/services/fullReport/engine/structure.ts";
import { wealthConstraint } from "../../server/services/fullReport/engine/wealthConstraint.ts";
import { observe } from "../../server/services/fullReport/engine/indicators.ts";
import { branchPalace } from "./chart.mjs";
import { matchesCashBirth, separateBirthReason } from "./sameBirthPillars.mjs";
import {
  foodWealthArrivals,
  natalHasWealth,
} from "../../shared/bazi/foodWealth.ts";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { detectHiddenCombines } from "../../shared/bazi/extras.ts";
import {
  capitalAndSales,
  branchMatch,
  businessYear,
  productOf,
  marketHint,
} from "../../shared/bazi/yinBusiness.ts";

// 单段用实际当令的一半，不合并交运前后的两步运。总则 11、12、20、68、73。
function arrivals(chart, natal, yearData, luckData) {
  // 复用分层关系。酉戌已核当段燥湿，仍然只对原局取作用。
  const layers = [yearData, luckData];
  return foodWealthArrivals(chart, {
    annual: yearData.layer,
    luckLayers: [luckData.layer],
    relations: {
      stems: layers.flatMap(x => x.rel.stems),
      branches: layers.flatMap(x => x.rel.branches),
    },
    hiddenCombines: layers.flatMap(({ layer }) =>
      detectHiddenCombines([...natal, layer], "course").filter(h =>
        h.members.some(m => m.position === layer.position)
      )
    ),
  });
}

// 同一当令运庚的财印关系沿用命书引擎。流年、流月见庚不替代当令干。
function constrained(chart, segment, annual) {
  if (segment.half !== "stem" || segment.luck?.stem !== "庚") return false;
  const base = natalOf(chart.pillarNames.map(k => chart.pillars[k].ganzhi));
  const year = observe(base, "annual", annual.stem + annual.branch);
  const luck = observe(
    base,
    "luck",
    segment.luck.ganzhi,
    [year.external],
    segment.luck.stem
  );
  return wealthConstraint(base, luck);
}

// 仅给八字已有的同项节月补充原盘坐标。W09 ¶4436、W21 ¶568–573，
// 月支不当作问款时干，也不把天盘戊和生门同宫计为两份依据。
export function cashMonthPosition(pan, pillar) {
  const n = branchPalace(pillar[1]);
  const { capital, sales, limitation } = capitalAndSales(pan);
  const links = [];
  const add = (name, to) => {
    const match = branchMatch(n, to);
    if (match) links.push("与" + name + match);
  };
  if (capital.n === sales.n) add("资金、生门共用宫", capital.n);
  else {
    add("资金宫", capital.n);
    add("生门宫", sales.n);
  }
  const marks =
    n === capital.n || n === sales.n
      ? []
      : palaceLabels(n, pan.cells[n], pan.chief);
  return (
    "月支" +
    pillar[1] +
    "在" +
    pan.cells[n].name +
    "宫，" +
    (links.join("，") || "与资金宫、生门均不同宫也不相对") +
    "。" +
    (marks.length ? "月支宫见" + marks.join("、") + "，不以吉论。" : "") +
    limitation +
    "仅核对位置，不据此断收款或亏损。"
  );
}

// W09 第 4436、4438 段分看资金和产品。W21 第 560–573 段、W22 第 948–961 段为同文。
// 核的是同段有没有相关线索，不用交易量推到账，更不把生时盘当问款的现场局。
export function cashTiming(
  chart,
  segment,
  pan,
  natal,
  yearData,
  luckData,
  financeSector
) {
  if (
    pan.method !== "yinpan" ||
    pan.manual ||
    !luckData ||
    segment.monthAsLuck ||
    segment.approximate ||
    !segment.from ||
    !segment.to ||
    !matchesCashBirth(chart, pan)
  )
    return null;
  const rows = arrivals(chart, natal, yearData, luckData);
  const comparison = capitalAndSales(pan, financeSector);
  const capital = comparison.capital.n;
  const sale = comparison.sales;
  const productStem = productOf(pan.pillars[2][0]);
  const marketStem = pan.pillars[3][0];
  const product = pan.cells[pan.locate(productStem)];
  const market = pan.cells[pan.locate(marketStem)];
  const marks = comparison.capitalMarks;
  const together = comparison.link === "同宫";
  const branch = segment.readings[0].yearBranch;
  const link = branchMatch(branch.n, capital);
  const saleLink = branchMatch(branch.n, sale.n);
  const touched = together && !!link;
  // 共宫已标过限制。对宫另核年支原宫，保留冲填线索，不用来源宫的空亡代替目标宫的空亡。
  const branchMarks =
    (!link && !saleLink) || branch.n === capital || branch.n === sale.n
      ? []
      : palaceLabels(branch.n, pan.cells[branch.n], pan.chief);
  const limitation =
    comparison.limitation +
    (branchMarks.length
      ? "年支原宫见" + branchMarks.join("、") + "，不以吉论。"
      : "");
  const cue = !touched
    ? ""
    : (link === "同宫"
        ? "本宫填实"
        : comparison.capital.void
          ? "对宫冲实"
          : "对宫冲动") + "只作对照，不据此定到账时间。";
  const levels = new Set(
    rows.filter(r => r.status === "counts").map(r => r.layer)
  );
  const opposed = rows.some(r => r.status === "blocked");
  const uncertain = rows.some(r => r.status === "undetermined");
  const both = levels.size === 2 && !opposed && !uncertain;
  const repeated = rows.some(
    x =>
      x.layer === "luck" &&
      rows.some(y => y.layer === "annual" && x.char === y.char)
  );
  const separate = separateBirthReason(chart, pan, segment);
  const constraint = !separate && constrained(chart, segment, yearData.layer);
  const joint =
    !separate &&
    !constraint &&
    both &&
    touched &&
    !marks.length &&
    !branchMarks.length;
  const verdict = separate
    ? separate
    : !together
      ? "资金与生门分宫"
      : !touched
        ? "年支未及资金宫"
        : marks.length
          ? "资金宫有阻，先核账"
          : branchMarks.length
            ? "年支原宫有阻，分看"
            : opposed || uncertain
              ? "八字财源另核"
              : !both
                ? "岁运未齐"
                : repeated
                  ? "运年同字，合看一次"
                  : "两边同段有线索";
  return {
    rows,
    constraint,
    hasWealth: natalHasWealth(chart),
    capital: pan.cells[capital].name,
    sale: sale.name,
    marks,
    salesMarks: comparison.salesMarks,
    limitation,
    together,
    branch,
    link,
    saleLink,
    flow: comparison.flow,
    starLink: comparison.starLink,
    financeStar: comparison.financeStar,
    annual: businessYear(comparison, branch.n) + cue,
    goods:
      "食神" +
      productStem +
      "在" +
      product.name +
      "，时干" +
      marketStem +
      "在" +
      market.name +
      "，" +
      marketHint(product, market, pan) +
      "。",
    both,
    repeated,
    joint,
    verdict,
  };
}
const reason = {
  clear: "本项未见阻隔",
  combinesOfficer: "食伤合官",
  combinedBySeal: "被印合住",
  harmed: "相穿",
  clashed: "相冲",
  punished: "相刑",
  hurtLight: "有牵制",
  harmPending: "相穿条件待核",
  otherRelation: "另有合制",
};
const status = {
  counts: "有生财线索",
  blocked: "这条财路受阻",
  undetermined: "尚待复核",
};
const names = { year: "年", month: "月", day: "日", hour: "时" };
export function cashTimingView(c, escape, early = false) {
  const phase = early ? "提前进气" : "当令运";
  if (!c) return "";
  const describe = r => {
    const target = r.partner
      ? "，涉及" +
        names[r.partner.position] +
        (r.kind === "stem" ? "干" : "支") +
        r.partner.char
      : "";
    return (
      (r.layer === "annual"
        ? r.kind === "stem"
          ? "流年天干"
          : "流年地支"
        : phase) +
      r.char +
      "（" +
      r.tenGod +
      "）" +
      reason[r.reason] +
      target +
      "，" +
      status[r.status] +
      "。"
    );
  };
  const byLayer = layer =>
    c.rows
      .filter(r => r.layer === layer)
      .map(describe)
      .join("") || (layer === "annual" ? "流年" : phase) + "未见食伤到位。";
  const report = c.hasWealth
    ? byLayer("luck") + byLayer("annual")
    : "原局未见财星，本项不作食伤生财判断。";
  const board =
    "天盘戊在" +
    c.capital +
    "，生门在" +
    c.sale +
    "。年支" +
    c.branch.symbol +
    "落" +
    c.branch.name +
    "。" +
    (c.annual || "年支与两项均不同宫也不相对。") +
    c.limitation;
  const check = c.together ? "" : "不能合推回款时间。";
  return (
    '<details class="birth-timing cash-check"><summary>经营与回款 · ' +
    escape(c.verdict + (c.constraint ? " · 财路受牵制" : "")) +
    "</summary>" +
    (c.constraint
      ? '<p class="cash-constraint">日干制运庚为财，运庚又合原局乙印。进账和结余分开核对，未收款项单列。</p>'
      : "") +
    "<p><b>食伤生财</b>　" +
    escape(report + (c.repeated ? "运年同字不重复计证。" : "")) +
    "</p><p><b>交易与资金</b>　" +
    escape(board + check + c.flow + "。" + c.starLink + "。" + c.financeStar) +
    "</p><p><b>商品利润</b>　" +
    escape(c.goods) +
    "</p><p>已有订单时，分开核对交付、验收和实际入账。未到账的部分单列。</p><small>盲派第 9 课 39:02、第 37 课 64:22。王氏 W09 第 4410、4436 段、W21 第 504、514、560–577 段。天心居首按实务。只比较原宫与星门，未定旺衰，不推算收益或到账日。</small></details>"
  );
}
