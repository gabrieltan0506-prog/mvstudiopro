import { outerStems } from "./yinHidden";
import { platformState } from "./yinPlatform";
import type { BirthGrid } from "../fullReportView";
import { doorPhase, starPhase } from "../qimenInk";
import { generates, controls, STEMS, type Stem } from "./constants";
import { palaceLabels } from "./yinMarks";
import { relation, type YinPan } from "./yinPan";

// W09 第 868、877–886 段。与经营者同阴阳、由其所生的天干。
export function productOf(owner: string) {
  const i = STEMS.indexOf(owner as Stem);
  if (i < 0) throw Error("经营者天干不明");
  return STEMS[(i + 2) % STEMS.length];
}

// W09 第 4311–4316、4323–4334 段。库存看经营者和产品，需求看产品和市场。
// 只核本次比较的两处原宫，另一家产品受阻不影响本方。
export function businessBlocked(
  pan: YinPan | BirthGrid,
  a: { n: number },
  b: { n: number }
) {
  return (
    pan.method === "yinpan" &&
    !("manual" in pan && pan.manual) &&
    Object.values(pan.cells).some(
      c =>
        (c.n === a.n || c.n === b.n) &&
        palaceLabels(c.n, c, pan.chief).length > 0
    )
  );
}

// W09 第 4410、4451–4455 段。以下为核实事项，不由宫位关系推算利润率。
export function marketHint(
  product: { n: number },
  market: { n: number },
  pan: YinPan | BirthGrid
) {
  const link = relation(product.n, market.n);
  if (link === "生我" && businessBlocked(pan, product, market))
    return "原宫有阻，先核实订单和交付";
  return {
    生我: "需求可能走在供货前面，核对候补与缺货记录",
    我生: "成交可能靠让价，核对折扣后的毛利",
    我克: "需要主动推广，核算获客成本",
    克我: "客户接受度要核实，先看退货原因",
    比和: "同类选择较多，核对复购与库存",
    同宫: "两者同宫，另看实际订单和复购",
  }[link];
}

// W21 第 560–577 段、W22 第 948–965 段同文。宫与宫、星与门是两组比较。
// 天英只在明确以演艺为业时取财。缺省与未知行业均不放宽。
export const financeSectors = {
  general: "一般行业或未确认",
  performingArts: "表演、唱歌等演艺行业",
} as const;
export type FinanceSector = keyof typeof financeSectors;
export function canUseFinanceStar(
  star: string,
  sector: FinanceSector = "general"
) {
  return star !== "英" || sector === "performingArts";
}
export const yingRestriction =
  "天英仅限" + financeSectors.performingArts + "取财，本盘不取。";

// 时盘与生时盘都用原宫。这里没有判断星的旺衰、吉凶神格或得财日期。
export function capitalAndSales(
  pan: YinPan | BirthGrid,
  sector: FinanceSector = "general"
) {
  if (pan.method !== "yinpan" || ("manual" in pan && pan.manual)) return null;
  const cells = Object.values(pan.cells);
  const capital = cells.find(c => c.sky.includes("戊"));
  const sales = cells.find(c => c.door === "生");
  if (!capital || !sales || !starPhase[sales.star])
    throw Error("资金宫或生门星不完整");
  const from = starPhase[sales.star],
    to = doorPhase.生;
  const star = "天" + sales.star + "属" + from;
  const starLink =
    from === to
      ? star + "，与生门同属土"
      : generates(from, to)
        ? star + "，星生门"
        : generates(to, from)
          ? star + "，门生星"
          : controls(from, to)
            ? star + "，星克门"
            : star + "，门克星";
  const link = relation(capital.n, sales.n);
  const flow = {
    同宫: "资金与生门同宫",
    比和: "资金宫与生门宫比和",
    我生: "按五行，资金宫生交易宫",
    生我: "按五行，交易宫生资金宫",
    我克: "资金宫克生门所在宫",
    克我: "生门所在宫克资金宫",
  }[link];
  const capitalMarks = palaceLabels(capital.n, capital, pan.chief);
  const salesMarks =
    link === "同宫" ? capitalMarks : palaceLabels(sales.n, sales, pan.chief);
  // W21 ¶504、514、564–566。求财能力与生门所临的财星分开，天心居首按实务。
  const eligible = canUseFinanceStar(sales.star, sector);
  const financeStar =
    "生门临天" +
    sales.star +
    (eligible
      ? (sales.star === "英" ? "，按演艺行业" : "") +
        "，本盘取天" +
        sales.star +
        "为财星。"
      : "。" + yingRestriction) +
    (sales.star === "心" ? "按实务，天心在求财能力上居首。" : "") +
    (salesMarks.length
      ? "生门受限，不能只凭星门组合论吉。"
      : !eligible
        ? ""
        : generates(from, to)
          ? "星生生门，仍须核星力和资金条件。"
          : generates(to, from)
            ? "生门生星，不能倒作星生生门。"
            : "");
  const constraints = [
    capitalMarks.length &&
      (link === "同宫" ? "共用宫" : "资金宫") + "见" + capitalMarks.join("、"),
    link !== "同宫" && salesMarks.length && "生门宫见" + salesMarks.join("、"),
  ].filter(Boolean);
  const limitation = constraints.length
    ? constraints.join("，") + "，受阻不计助力。"
    : "";
  return {
    capital,
    sales,
    link,
    flow,
    starLink,
    financeStar,
    capitalMarks,
    salesMarks,
    limitation,
  };
}

type Comparison = NonNullable<ReturnType<typeof capitalAndSales>>;
export function branchMatch(n: number, target: number) {
  return n === target ? "同宫" : n + target === 10 ? "对宫" : null;
}
export function businessYear(c: Comparison, n: number) {
  const capital = branchMatch(n, c.capital.n);
  const sales = branchMatch(n, c.sales.n);
  if (c.link === "同宫")
    return capital
      ? "年支与资金、生门共用的宫位" + capital + "，成交和入账仍须分开核对。"
      : "";
  const hits = [
    capital && "与资金宫" + capital,
    sales && "与生门" + sales,
  ].filter(Boolean);
  return hits.length ? "年支" + hits.join("、") + "，两宫分看。" : "";
}

// W09 第 4403–4413 段。出生盘按本人日干取食神，不能沿用遥测的代问者。
export function birthBusiness(grid: BirthGrid) {
  const c = capitalAndSales(grid);
  if (!c) return "";
  const stem = productOf(grid.pillars[2][0]);
  const product = grid.cells.find(v =>
    stem === "甲" ? v.n === grid.chief : v.sky.includes(stem)
  );
  const market = grid.cells.find(v => v.n === grid.hour);
  if (!product || !market) throw Error("生时盘缺食神或时干宫");
  // 旧单按生时种子重建。资金和生门无阻时保留原句，商品与市场另核。
  const hint = marketHint(product, market, grid);
  if (!c.limitation)
    return (
      `若有经营，周转看戊在${c.capital.name}宫，交易看生门在${c.sales.name}宫。` +
      `核对商品利润时，食神${stem}落${product.name}宫，时干${grid.pillars[3][0]}落${market.name}宫。${hint}。`
    );
  const position = (name: string, marks: string[]) =>
    name + "宫" + (marks.length ? "（" + marks.join("、") + "）" : "");
  const capital = position(c.capital.name, c.capitalMarks);
  const trade =
    c.link === "同宫"
      ? "资金戊与生门同在" + capital
      : "资金戊在" +
        capital +
        "，生门在" +
        position(c.sales.name, c.salesMarks);
  return (
    `若有经营，${trade}，受阻不计助力。` +
    `核对商品利润，食神${stem}在${product.name}，时干${grid.pillars[3][0]}在${market.name}。${hint}。`
  );
}

// 实务补充。只在核实资金来源时读此象，不把八神九星改列四害。
export function fundingNote(cell: { god: string; star: string }) {
  return (
    (cell.god === "腾蛇" ? "腾蛇临资金，口头承诺可能落空。" : "") +
    (cell.star === "英"
      ? "天英重外在表现，条件看似优厚，实际可用的资金可能有限。"
      : "")
  );
}

// 岗位、资金同宫，仅取本段流年生助。本人同宫、有克冲或生受阻，均不当作明确支持。
export function fundingSupport(
  pan: YinPan,
  points: readonly ReturnType<typeof import("./yinBirth").projectYinPeriod>[]
) {
  const first = points[0];
  return (
    !!first &&
    platformState(pan, points) === "help" &&
    first.platform === pan.locate("戊")
  );
}

// 用户实务取象。只核实际提供生助的一宫，不改变四害、格名准入或原始评分。
export function supportSigns(pan: YinPan, n: number, study = false) {
  const c = pan.cells[n];
  if (!c || n === 5 || pan.method !== "yinpan") return "";
  const clear = !palaceLabels(n, c, pan.chief).length;
  const notes: string[] = [];
  if (c.god === "值符")
    notes.push(
      clear
        ? "值符临宫，可查能作主、出面解困的人。"
        : "值符临宫，仍须先核本宫限制。"
    );
  if (c.sky[0] === "壬" && c.ground[0] === "戊")
    notes.push(
      "壬加戊为小蛇化龙，" + (clear ? "本宫可取其吉意。" : "本宫受限不以吉论。")
    );
  const hidden = outerStems(pan).find(r => r.n === n)?.text;
  if (study && hidden?.includes("丁") && !hidden.includes("／"))
    notes.push(
      "暗干丁为星奇，三奇中取象尤显。可指文字，取人时亦可由九天玄女取女性象，或由男丁取男性象，不据此定人。"
    );
  return notes.join("");
}

export function fundingSources(
  pan: YinPan,
  points: Parameters<typeof fundingSupport>[1],
  study = false
) {
  if (!fundingSupport(pan, points)) return [];
  const first = points[0];
  const byPalace = new Map<number, string[]>();
  for (const p of [first.yearStem, first.yearBranch]) {
    if (
      p.toPlatform !== "生我" ||
      palaceLabels(p.n, pan.cells[p.n], pan.chief).length
    )
      continue;
    const labels = byPalace.get(p.n) ?? [];
    labels.push((p === first.yearStem ? "年干" : "年支") + p.symbol);
    byPalace.set(p.n, labels);
  }
  return Array.from(byPalace, ([n, labels]) => {
    const c = pan.cells[n];
    return {
      n,
      limited: c.star === "辅",
      text:
        labels.join("、") +
        "落" +
        c.name +
        "宫，生" +
        pan.cells[first.platform].name +
        "宫。" +
        supportSigns(pan, n, study) +
        (c.star === "辅"
          ? "天辅在此取财象，援助力度有限，可能暂补眼前缺口，不能当作稳定收入。"
          : ""),
    };
  });
}
