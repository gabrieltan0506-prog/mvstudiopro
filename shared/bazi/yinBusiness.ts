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
// 时盘与生时盘都用原宫。这里没有判断星的旺衰、吉凶神格或得财日期。
export function capitalAndSales(pan: YinPan | BirthGrid) {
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
  if (
    !first ||
    pan.method !== "yinpan" ||
    "manual" in pan ||
    first.platform === first.self ||
    first.platform !== pan.locate("戊")
  )
    return false;
  const annual = [first.yearStem, first.yearBranch];
  const blocked = (n: number) =>
    palaceLabels(n, pan.cells[n], pan.chief).length > 0;
  if (blocked(first.platform)) return false;
  const all = [...annual, ...points.flatMap(p => (p.luck ? [p.luck] : []))];
  return (
    annual.some(p => p.toPlatform === "生我" && !blocked(p.n)) &&
    !all.some(p => p.toPlatform === "克我" || p.n + first.platform === 10)
  );
}
