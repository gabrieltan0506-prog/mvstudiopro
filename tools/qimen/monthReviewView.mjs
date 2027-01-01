import { getBirthQimenYears } from "../../shared/bazi/qimenYears.ts";
import { quarterlyRent } from "./quarterlyRent.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { reviewBoard } from "./reviewBoard.mjs";
import { capitalAndSales } from "../../shared/bazi/yinBusiness.ts";
import {
  reviewMonths,
  constrainedMonth,
  cashReading,
  phaseReading,
  monthResult,
  monthComparison,
  monthOutcomes,
  monthSummary,
  monthEvidence,
  monthEvidenceGroups,
  wealthRoutes,
  monthBases,
} from "./monthReview.mjs";

// 月支、逐笔与缴租日均只提示本宫和实际相对的资金或生门宫，不改变财项或统计。
export function cashPalaceLimits(pan, n, capital, sales) {
  const marks = palaceLabels(n, pan.cells[n], pan.chief);
  const other = 10 - n;
  if (other !== capital && other !== sales) return marks;
  const limits = palaceLabels(other, pan.cells[other], pan.chief);
  if (!limits.length) return marks;
  const role =
    capital === sales
      ? "资金与生门共用宫"
      : other === capital
        ? "资金宫"
        : "生门宫";
  return [...marks, "对宫的" + role + "见" + limits.join("、")];
}

const polarity = level => (level > 0 ? "偏正" : level < 0 ? "偏负" : "中性");
function put(parent, tag, text = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
}
function stats(rows, results) {
  const t = monthSummary(rows, results);
  if (!t.available && rows.some(r => r.firstTrial))
    return "暂无可核实的完整节月，不计算相合比例。";
  const coverage = "已核实 " + t.known + " / " + t.available + " 个完整节月。";
  if (!t.known) return coverage + "未录入整月实绩，暂无相合比例。";
  const net = ["gain", "loss", "even"].map(
    k => rows.filter(r => !r.reason && results.get(r.id) === k).length
  );
  return (
    coverage +
    "实际净增 " +
    net[0] +
    "，净减 " +
    net[1] +
    "，持平 " +
    net[2] +
    "。方向相合 " +
    t.match +
    " / " +
    t.known +
    "，不符 " +
    t.miss +
    "，无明确方向 " +
    t.neutral +
    "，分段不同 " +
    t.split +
    "。"
  );
}

// 年度口述单列，不参与整月分母，也不据此分摊各月损益。
function yearlyFacts(box, year, onEdit) {
  const byYear = new Map();
  const facts = put(box, "details");
  facts.className = "year-facts";
  const heading = put(facts, "summary");
  put(
    facts,
    "small",
    "按所选公历年实际情况记录，本年只记至今。与立春起算的流年分开，不代填任何一个月。"
  );
  const fields = [
    ["本人所得", ["赚到钱", "没有赚到钱"]],
    ["家庭支援", ["没有", "有", "持续依靠家里"]],
    [
      "贷款申请",
      ["未申请", "对方承诺，尚未到账", "均未办成", "部分到账", "全部到账"],
    ],
    ["申贷过程", ["未发现异常", "有疑虑", "本人反映受骗"]],
    ["年度积蓄", ["存下了钱", "没存下钱", "记不清"]],
    ["房租缴付周期", ["按月", "按季", "按年", "其他"]],
    ["房租资金", ["自行支付", "偶尔要借钱", "每次都要借钱"]],
  ].map(([label, choices]) => {
    const row = put(facts, "label", label);
    const el = put(row, "select");
    for (const choice of ["未记录", ...choices])
      el.add(new Option(choice, choice));
    el.setAttribute("aria-label", label);
    return el;
  });
  const cycle = fields.find(
    el => el.getAttribute("aria-label") === "房租缴付周期"
  );
  const firstLabel = put(facts, "label", "本轮首个缴租月");
  const start = put(firstLabel, "select");
  start.setAttribute("aria-label", "本轮首个缴租月");
  start.add(new Option("未记录", ""));
  for (let m = 1; m <= 12; m++)
    start.add(new Option(m + " 月", String(m).padStart(2, "0")));
  const dayLabel = put(facts, "label", "固定缴租日（选填）");
  const day = put(dayLabel, "select");
  day.setAttribute("aria-label", "固定缴租日");
  day.add(new Option("只知道月份", ""));
  for (let d = 1; d <= 31; d++)
    day.add(new Option(d + " 日", String(d).padStart(2, "0")));
  const endLabel = put(facts, "label", "租约到期日（选填）");
  const end = put(endLabel, "input");
  end.type = "date";
  end.setAttribute("aria-label", "租约到期日");
  // 日期只填了一部分时，浏览器也会返回空字符串。换年后仍须区分未填与未填完。
  const unfinished = new Set();
  const clearEnd = put(facts, "button", "清空未填完的到期日");
  clearEnd.type = "button";
  const controls = [...fields, start, day, end];
  function syncCycle() {
    firstLabel.hidden =
      dayLabel.hidden =
      endLabel.hidden =
        cycle.value !== "按季";
    if (firstLabel.hidden) {
      start.value = day.value = end.value = "";
      unfinished.delete(year.value);
    }
    clearEnd.hidden = !unfinished.has(year.value);
  }
  const note = put(facts, "p");
  function showFacts() {
    const values = byYear.get(year.value);
    note.textContent = values
      ? Object.entries(values)
          .flatMap(([label, v]) =>
            v === "未记录" || !v
              ? []
              : [
                  label +
                    " " +
                    v +
                    (label === "本轮首个缴租月"
                      ? "月"
                      : label === "固定缴租日"
                        ? "日"
                        : ""),
                ]
          )
          .join(" · ")
      : "";
  }
  const save = () => {
    syncCycle();
    byYear.set(
      year.value,
      Object.fromEntries(
        controls.map(v => [v.getAttribute("aria-label"), v.value])
      )
    );
    showFacts();
    onEdit();
  };
  for (const el of controls) el.onchange = save;
  const editEnd = () => {
    if (end.validity.badInput) unfinished.add(year.value);
    else unfinished.delete(year.value);
    save();
  };
  end.oninput = end.onchange = editEnd;
  // 空栏开始输入时可能没有 input 事件。换年回来后的空框仍须显式清除。
  end.onkeyup = end.onblur = event => {
    if (end.validity.badInput && !unfinished.has(year.value)) editEnd();
    else if (
      !end.validity.badInput &&
      unfinished.has(year.value) &&
      (event.key === "Backspace" || event.key === "Delete")
    )
      editEnd();
  };
  clearEnd.onclick = () => {
    end.value = "";
    unfinished.delete(year.value);
    save();
  };
  let shownYear;
  const update = () => {
    heading.textContent = year.value + " 公历年 · 本人所得、资金来源与积蓄";
    facts.hidden =
      Number(year.value) > new Date(Date.now() + 28800000).getUTCFullYear();
    for (const v of controls) {
      if (v === end && shownYear === year.value && unfinished.has(year.value))
        continue;
      v.value =
        byYear.get(year.value)?.[v.getAttribute("aria-label")] ??
        (v === start || v === day || v === end ? "" : "未记录");
    }
    shownYear = year.value;
    syncCycle();
    showFacts();
  };
  return {
    update,
    read: () => (facts.hidden ? undefined : byYear.get(year.value)),
    unfinishedEnd: () => unfinished.has(year.value),
  };
}

export function bindMonthReview(
  before,
  b,
  pan,
  years,
  show,
  { moneyText, levelText, traceLine, simplified }
) {
  const box = document.createElement("details");
  box.id = "monthReview";
  before.before(box);
  put(box, "summary", "整月收支 · 按节气核对");
  put(
    box,
    "p",
    "用同一口径填各节月本人净收支，单笔盈亏不代填。家庭支援与借款单列，不作自赚所得。"
  );
  const controls = put(box, "div");
  controls.className = "month-tools";
  const year = put(controls, "select");
  year.setAttribute("aria-label", "选择流年");
  for (const y of years)
    year.add(new Option(y.year + " · " + y.annual + "年", String(y.year)));
  const reveal = put(controls, "button", "查看对照");
  reveal.type = "button";
  const facts = yearlyFacts(box, year, summary);
  const routes = wealthRoutes(b);
  const { capital, sales } = capitalAndSales(pan);
  const report = put(box, "div");
  report.className = "month-summary";
  report.setAttribute("aria-live", "polite");
  const list = put(box, "div");
  put(
    box,
    "small",
    "以北京时间列交节后的首个整秒。只统计已经结束且运段完整的月份。结果仅在本页暂存，切换出生资料、排法、起始年或刷新即清除。"
  );
  const results = new Map();
  let open = false,
    rows = [],
    focused = false;
  const current = () => rows.filter(r => String(r.year) === year.value);
  function showBasis(chosen, levels, expanded) {
    const actual = facts.read();
    const income = actual?.本人所得;
    if (income === "没有赚到钱" && levels.includes(1)) {
      put(
        report,
        "p",
        "本人记录该公历年没有赚到钱。偏正的财项未能说明本人所得。公历年与节月范围不同，不能倒推每月盈亏。"
      ).className = "month-discrepancy";
    }
    if (actual?.年度积蓄 === "没存下钱") {
      put(
        report,
        "p",
        year.value +
          " 年没有存下钱。进账和最后能留下的钱要分开看。" +
          (levels.includes(1) ? "财项偏正不能说明积蓄增加。" : "") +
          "这条记录不计入任何一个月的净收支。"
      ).className = "year-savings";
    }
    const sources = monthBases(chosen);
    if (!sources.length) return;
    if (sources.some(s => s.luck.constraint))
      put(
        report,
        "p",
        "庚当令的运段有财路，同时也有牵制。原命书的正项只保留作核对，不据此判定净增。"
      ).className = "cash-constraint";
    const basis = put(report, "details");
    basis.className = "month-basis";
    basis.open = expanded;
    put(basis, "summary", "原局怎样取财，综合方向从哪里来");
    put(basis, "b", "原局做功");
    for (const route of routes)
      put(basis, "p", route.path + " · " + route.note);
    if (!routes.some(r => r.holds))
      put(basis, "p", "原局未识别到成立的得财途径。");
    put(
      basis,
      "small",
      "日柱和时柱代表本人这一方。家人支援另记，贷款即使到账也不计为本人赚取的收入。"
    );
    for (const s of sources) {
      const range = put(basis, "b");
      put(range, "time", s.from);
      range.append(" 至 ");
      put(range, "time", s.to);
      for (const layer of [s.luck, s.annual]) {
        put(
          basis,
          "p",
          layer.label +
            " " +
            layer.value +
            " · " +
            levelText(layer) +
            " · " +
            moneyText(layer)
        );
        if (layer.constraint) put(basis, "p", layer.constraint);
        if (layer.capacity.length)
          put(
            basis,
            "small",
            "承载 · " + layer.capacity.map(simplified).join("、")
          );
      }
      put(
        basis,
        "p",
        s.level > 0 && s.luck.constraint
          ? "这段运年原值偏正，财路受牵制，结余未定。"
          : s.level
            ? "这段运年合计" +
              polarity(s.level) +
              "。同一依据沿用到各月，即使月层相反，也不改变本段综合方向。"
            : "这段运年合计为零，本段方向取自流月。"
      );
    }
    put(
      basis,
      "small",
      "只列已经结束的完整节月。若月内换运，各段分列，整月综合仍按原命书合看。取法总则第20、31、68条。"
    );
  }
  // 公历年初可能还在上个流年。仅为季租补齐前段，不扩展实绩统计范围。
  let priorWinter;
  function rentRows(start) {
    const firstYear = years[0].year;
    if (
      Number(year.value) !== firstYear ||
      Number(start) > 2 ||
      firstYear <= b.input.gregorian.year
    )
      return rows;
    if (!priorWinter) {
      const previous = getBirthQimenYears(b, {
        fromYear: firstYear - 1,
        toYear: firstYear - 1,
      });
      priorWinter = reviewMonths(b, pan, previous.years).slice(-2);
    }
    return priorWinter.concat(rows);
  }
  function showRent(actual, expanded) {
    if (actual?.房租缴付周期 !== "按季" || !actual.本轮首个缴租月) return;
    const box = put(report, "div");
    box.className = "quarterly-rent";
    if (facts.unfinishedEnd()) {
      put(box, "p", "请补全租约到期日或清空后再核对。");
      return;
    }
    const end = actual.租约到期日;
    const day = actual.固定缴租日;
    let periods;
    try {
      periods = quarterlyRent(
        rentRows(actual.本轮首个缴租月),
        year.value + "-" + actual.本轮首个缴租月 + (day ? "-" + day : ""),
        end
      );
    } catch (e) {
      put(box, "p", e.message);
      return;
    }
    put(box, "b", "按季缴租" + (end ? " · 租约 " + end + " 到期" : ""));
    put(
      box,
      "small",
      day
        ? "按公历缴租日核对月柱。若当天交节而时刻不明，前后两段并列。"
        : "月份按公历列出。交节时间只用来核对月柱，不能当作缴租日。"
    );
    if (periods.length === 20 && !periods.at(-1).conditional)
      put(box, "small", "只列起月后的五年，未列至续租期。");
    for (const { ym, date, state, parts, conditional, invalid } of periods) {
      const line = put(box, "details");
      line.className = conditional ? "rent-conditional" : "rent-period";
      line.dataset.month = ym;
      line.open = expanded.has(ym);
      const borrowed =
        state === "回看" &&
        ym.startsWith(year.value + "-") &&
        actual.房租资金 === "每次都要借钱";
      put(
        line,
        "summary",
        date + " · " + state + (borrowed ? " · 借款缴租" : "")
      );
      if (invalid) {
        put(line, "p", "请按租约核对实际日期，不自动换到月底或下月。");
        continue;
      }
      if (conditional)
        put(line, "p", "续租后再核对新租期和付款安排，这期不列入当前租约。");
      if (!parts.length) {
        put(
          line,
          "p",
          day ? "当前所列运段未覆盖缴租日。" : "当前所列运段未覆盖整个月。"
        );
        continue;
      }
      const marks = [...new Set(parts.map(r => r.n))].map(n => [
        n,
        "月支" +
          parts
            .filter(r => r.n === n)
            .map(r => r.pillar[1])
            .join("、"),
        1,
      ]);
      line.append(
        reviewBoard(pan, date + " · 生时原盘", [
          ...marks,
          [capital.n, "资金戊", 2],
          [sales.n, "生门", 3],
        ])
      );
      for (const [i, r] of parts.entries()) {
        const c = pan.cells[r.n];
        const limits = cashPalaceLimits(pan, r.n, capital.n, sales.n);
        const at = i
          ? r.start.slice(5) + " " + r.startJie + "起"
          : day
            ? parts.length > 1
              ? "当日交节前"
              : "缴租日"
            : "月初";
        put(
          line,
          "p",
          at +
            " · " +
            r.pillar +
            "月 · " +
            c.name +
            "宫" +
            c.door +
            "门" +
            (limits.length ? " · " + limits.join("、") + "，不以吉论" : "")
        );
        for (const [index, phase] of r.phases.entries()) {
          const period =
            r.phases.length === 1
              ? ""
              : index
                ? phase.from.slice(5) + " 起 · "
                : "换段前 · ";
          put(
            line,
            "small",
            period +
              (phase.layers[0].firstTrial ? "首运前进气试算 · " : "") +
              "八字月层 · " +
              monthComparison({ ...r, phases: [phase] }).monthly +
              (phase.layers[0].firstTrial
                ? ""
                : "，" + phaseReading(phase, "本段综合")) +
              (phase.layers[0].constraint ? "，运庚合印，不能推定有结余" : "")
          );
        }
      }
    }
  }
  function summary() {
    const expanded = !!report.querySelector(".month-basis[open]");
    const rentExpanded = new Set(
      Array.from(
        report.querySelectorAll(".quarterly-rent details[open]"),
        el => el.dataset.month
      )
    );
    report.replaceChildren();
    if (!open) return;
    const chosen = current();
    const actual = facts.read();
    if (
      actual?.房租资金 === "每次都要借钱" ||
      actual?.房租资金 === "偶尔要借钱"
    ) {
      const cycle = actual.房租缴付周期;
      const period = ["按月", "按季", "按年"].includes(cycle) ? cycle : "";
      const recurring = actual.房租资金 === "每次都要借钱";
      const note = put(report, "div");
      note.className = "rent-review warn";
      put(
        note,
        "b",
        year.value + (recurring ? " 年实际周转持续吃紧" : " 年有过房租周转缺口")
      );
      put(
        note,
        "p",
        period +
          "付房租，" +
          (recurring
            ? "每次都需要借款，手头的钱不足以按期付租。"
            : "有时需要借款。") +
          (actual.年度积蓄 === "没存下钱" ? "年内没有存下钱。" : "") +
          (actual.家庭支援 === "持续依靠家里" ? "日常还需家里支援。" : "")
      );
      put(
        note,
        "small",
        "付租借款和另行申请贷款分开记。借来的钱不算收入，也不据缴租周期推定哪几个月亏损。"
      );
    }
    showRent(actual, rentExpanded);
    put(report, "b", "整月收支核对");
    if (chosen.some(r => r.firstTrial))
      put(
        report,
        "p",
        "首运未交时，进气与月柱代运的取法未定。含试算的节月只列分层依据，不计入相合比例。"
      );
    put(report, "p", stats(chosen, results));
    const levels = chosen.filter(r => !r.reason && !r.split).map(r => r.level);
    if (
      levels.length > 1 &&
      new Set(levels).size === 1 &&
      !chosen.some(r => !r.reason && constrainedMonth(r))
    )
      put(
        report,
        "p",
        "这 " +
          levels.length +
          " 个月的综合财项均为" +
          polarity(levels[0]) +
          "，无法凭它区分月份。"
      );
    showBasis(chosen, levels, expanded);
    for (const [label, names] of monthEvidenceGroups(chosen))
      put(
        report,
        "small",
        "八字内部对照 · " + label + " · " + names.join("、")
      );
    if (rows.some(r => !r.reason && String(r.year) !== year.value))
      put(report, "p", "所列流年合计 · " + stats(rows, results));
    put(
      report,
      "small",
      "实绩只与原命书综合财项对照。财印牵制的正项不计相合。奇门只核月支与资金宫、生门的位置，不能独立判定净收支。中性不等同持平，分段不同和无方向仍计入已核实月份。以下为历史回看，不能代表未来准确率。"
    );
  }
  function explain(parent, r) {
    const comparison = monthComparison(r);
    if (!comparison) return;
    const c = pan.cells[r.n];
    const constrained = constrainedMonth(r);
    const aggregate = r.firstTrial
      ? "试算综合"
      : r.partial
        ? "交运后综合"
        : "原命书综合";
    put(
      parent,
      "p",
      "八字月层财项 · " +
        comparison.monthly +
        " ｜ " +
        cashReading(r, aggregate) +
        (r.split ? "（分段不同）" : "")
    ).className = "month-bazi";
    const qimen = put(
      parent,
      "p",
      "奇门月支" +
        r.pillar[1] +
        "落" +
        c.name +
        "宫 · 与资金宫" +
        comparison.capital +
        " · 与生门" +
        comparison.sales
    );
    qimen.className = "month-qimen";
    const marks = cashPalaceLimits(pan, r.n, capital.n, sales.n);
    if (marks.length)
      put(qimen, "strong", " · " + marks.join("、") + "，不以吉论");
    const detail = put(parent, "details");
    put(detail, "summary", "查看生时原盘与分层依据");
    detail.append(
      reviewBoard(pan, r.year + " · " + r.pillar + "月 · 生时原盘", [
        [r.n, "月支" + r.pillar[1]],
        [capital.n, "资金戊", 2],
        [sales.n, "生门", 3],
      ])
    );
    put(
      detail,
      "small",
      r.firstTrial
        ? "交运前按提前进气试算，所列综合仅供对照。"
        : "命书先看大运和流年，两者合计为零时再看月层。月层单列，日项不计入。"
    );
    if (r.subsecond) {
      put(
        detail,
        "small",
        "交节后不足一秒即换运。保留原综合，明细从换运时刻起列。"
      );
      if (r.subsecond.constraint) put(detail, "p", r.subsecond.constraint);
    }
    if (constrained)
      put(detail, "p", aggregate + polarity(r.level) + "，仅供回查。");
    for (const p of r.phases) {
      if (r.phases.length > 1 || r.partial)
        put(
          detail,
          "p",
          p.from +
            " 至 " +
            p.to +
            " · " +
            (r.firstTrial
              ? p.layers[0].firstTrial
                ? "交运前试算"
                : "正式交运后"
              : "") +
            phaseReading(p)
        );
      const e = monthEvidence(p.layers);
      put(
        detail,
        "p",
        "八字内部对照 · " + e.source + "，" + e.state + "。"
      ).className = "month-source";
      for (const layer of p.layers) {
        put(
          detail,
          "b",
          layer.label + " " + layer.value + " · " + levelText(layer)
        );
        if (layer.constraint) put(detail, "p", layer.constraint);
        if (!layer.hits.length) put(detail, "p", moneyText(layer));
        for (const h of layer.hits)
          put(
            detail,
            "p",
            (h.sign === 1 ? "正项" : h.sign === -1 ? "负项" : "中性") +
              " · " +
              simplified(h.text)
          );
        if (layer.capacity.length)
          put(
            detail,
            "small",
            "承载 · " + layer.capacity.map(simplified).join("、")
          );
      }
      for (const line of p.trace) put(detail, "p", traceLine(line));
    }
    const button = put(
      detail,
      "button",
      "月支" + r.pillar[1] + " · " + c.name + "宫"
    );
    button.type = "button";
    button.setAttribute("aria-controls", "palaceInfo");
    button.onclick = () => {
      show(r.n);
      focused = true;
    };
    const paired = [
      r.capital && "与资金宫" + r.capital,
      r.sales && "与生门" + r.sales,
    ].filter(Boolean);
    put(
      detail,
      "p",
      [
        c.god,
        "天" + c.star,
        c.door + "门",
        c.sky + "加" + c.ground,
        ...paired,
      ].join(" · ")
    );
    put(detail, "small", "只标生时原盘所落宫位，不据此再判一次收支。");
  }
  function render() {
    if (focused) {
      show(pan.locate(pan.pillars[2][0]));
      focused = false;
    }
    facts.update();
    reveal.textContent = open ? "收起对照" : "查看对照";
    reveal.setAttribute("aria-expanded", String(open));
    list.replaceChildren();
    summary();
    for (const r of current()) {
      const row = put(list, "div");
      row.className = "month-entry";
      const title = r.pillar + "月 · " + r.startJie;
      put(row, "b", title);
      const select = put(row, "select");
      select.setAttribute("aria-label", r.year + "年" + title + "实绩");
      if (r.reason) {
        select.add(new Option("不计入", "unknown"));
        select.disabled = true;
      } else {
        for (const [key, label] of Object.entries(monthOutcomes))
          select.add(new Option(label, key));
        select.value = results.get(r.id) ?? "unknown";
      }
      const time = put(row, "small");
      put(time, "time", r.start);
      time.append(" 至 ");
      put(time, "time", r.end);
      const note = put(row, "p");
      const refresh = () => {
        const outcome = open ? monthResult(r, select.value) : "";
        note.textContent =
          r.reason ||
          (outcome
            ? (constrainedMonth(r) ? "财路受牵制 · " : "实绩与原命书综合 · ") +
              outcome
            : "");
        note.hidden = !note.textContent;
      };
      refresh();
      select.onchange = () => {
        if (r.reason || !list.contains(select) || !select.isConnected) return;
        if (select.value === "unknown") results.delete(r.id);
        else results.set(r.id, select.value);
        refresh();
        summary();
      };
      if (open && r.phases) explain(row, r);
    }
  }
  year.onchange = () => {
    open = false;
    refreshMonths();
  };
  reveal.onclick = () => {
    open = !open;
    refreshMonths();
  };
  box.ontoggle = refreshMonths;
  // 展开期间也可能交节。切年、查看或收起对照时重新核定完整节月，保留已填实绩。
  function refreshMonths() {
    if (!box.open || !box.isConnected) return;
    try {
      rows = reviewMonths(b, pan, years);
      if (!year.dataset.ready) {
        const latest = rows.filter(r => !r.reason).at(-1);
        if (latest) year.value = String(latest.year);
        year.dataset.ready = "1";
      }
      reveal.disabled = false;
      render();
    } catch (e) {
      rows = [];
      list.replaceChildren();
      report.textContent = e.message;
      reveal.disabled = true;
    }
  }
}
