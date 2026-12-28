import { observedCutoff } from "./observedTime.mjs";
import { watchPartialInput } from "./partialInput.mjs";
import { checkedQuestionChart } from "./election.mjs";
import { branchPalace, chart } from "./chart.mjs";
import { findSurroundingJie } from "../../shared/bazi/solarTerms.ts";
import { ganzhiIndex, ganzhiFromIndex } from "../../shared/bazi/constants.ts";
import { capitalAndSales, branchMatch } from "../../shared/bazi/yinBusiness.ts";
import { reviewBoard } from "./reviewBoard.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";

// 只有约定还款日可以在未来。各栏独立，缺少书面审批记录不推断为拒绝。
const loanResults = ["口头承诺", "书面批准", "放款通知", "实际到账"];
const stages = {
  business: ["确认订单", "完成交付", "实际收款"],
  investment: ["实际投入", "完成结算", "实际收回"],
  loan: ["首次递件", "确认受理", ...loanResults],
  repayment: ["对方回复", "约定还款", "实际收回"],
};
const zone = 8 * 3600000;
const day = 86400000;
const tradeMode = mode => mode === "business" || mode === "investment";
function point(c, pillar) {
  const n = branchPalace(pillar[1]);
  return { pillar, n, marks: palaceLabels(n, c.cells[n], c.chief) };
}

// W09 ¶723、730、733–738、761。取记录的时间范围与交节、子初的交集。
// 两侧是同一条记录的可能位置。没有时刻不补时柱，不按四个尺度重复统计。
function tradePoints(c, date, time, start, end) {
  const [year, month, d, hour] = chart(date + "T" + (time || "00:00")).pillars;
  const advance = pair => {
    const g = ganzhiFromIndex(ganzhiIndex(...pair) + 1);
    return g.stem + g.branch;
  };
  const result = [];
  function add(pillar, unit, when = "") {
    result.push({ ...point(c, pillar), unit, when });
  }
  const { next } = findSurroundingJie(start);
  const split = next.utcMs < end;
  const spring = split && next.name === "立春";
  // 显示与分段相同的交节界点。记录本身仍按原填的日期或分钟。
  const at =
    next.name + " " + new Date(next.utcMs + zone).toISOString().slice(11, -1);
  add(year, "年", spring ? at + " 前" : "");
  if (spring) add(advance(year), "年", at + " 起");
  add(month, "月", split ? at + " 前" : "");
  if (split) add(advance(month), "月", at + " 起");
  const zi = Date.parse(date + "T22:55:00+08:00");
  const both = start < zi && zi < end;
  add(d, "日", both ? "22:55 前" : "");
  if (both) add(advance(d), "日", "22:55 起");
  if (time) add(hour, "时");
  return result;
}

// 问前问后与用神必须来自同一原盘，不能沿用转宫后的外圈或外部定位函数。
export function paymentChart(c) {
  if (c?.purpose !== "question" || c.method !== "yinpan" || c.manual || !c.time)
    return null;
  return checkedQuestionChart(c);
}

function recordChart(c, mode) {
  const original = paymentChart(c);
  if (!original || !Object.hasOwn(stages, mode))
    throw Error("请核对原问事阴盘与款项");
  return original;
}

export function paymentRecord(c, mode, records, now = Date.now()) {
  return reviewPayments(recordChart(c, mode), mode, records, now);
}

function reviewPayments(c, mode, records, now = Date.now()) {
  // 原有四栏从口头承诺起。旧记录不往前挪作递件或受理。
  const labels =
    mode === "loan" && records?.length === loanResults.length
      ? loanResults
      : stages[mode];
  if (
    !Array.isArray(records) ||
    records.length !== labels.length ||
    !Number.isFinite(now)
  )
    throw Error("请核对记录栏位");
  const ask = Date.parse(c.time + "+08:00");
  const entries = [];
  let earliest = -Infinity,
    notice = -Infinity;
  const warnings = [];
  for (const [i, label] of labels.entries()) {
    const date = records[i]?.date,
      time = records[i]?.time;
    // 《实战案例精解》纸298只给协商相对时间，还款另有结果，不能反填日期。
    const undated = records[i]?.undated;
    if (undated !== undefined && typeof undated !== "boolean")
      throw Error("请核对实收日期状态");
    if (undated) {
      if (
        mode !== "repayment" ||
        label !== "实际收回" ||
        date !== "" ||
        time !== ""
      )
        throw Error("仅借出款实际收回且日期时间均留空时可记日期不详");
      entries.push({ label, undated: true, points: [] });
      continue;
    }
    if (date === "" && time === "") continue;
    if (
      typeof date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      typeof time !== "string" ||
      (time && !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time))
    )
      throw Error("请核对" + label + "日期和时间");
    const precise = time.length === 8;
    const start = Date.parse(date + "T" + (time || "00:00") + "+08:00");
    if (
      !Number.isFinite(start) ||
      new Date(start + zone).toISOString().slice(0, 10) !== date ||
      date < "1901-01-01" ||
      date > "2099-12-31"
    )
      throw Error("请核对" + label + "日期");
    // 已发生记录最晚到当前一毫秒。问前后与子初两侧都用同一半开区间。
    const planned = label === "约定还款";
    const end = Math.min(
      start + (precise ? 1 : time ? 60000 : day),
      planned ? Infinity : now + 1
    );
    if (!planned) {
      if (start > now) throw Error(label + "尚未发生，请只填已核实记录");
      // 口头承诺可能在递件前，不能强行排到受理之后。
      if (label !== "口头承诺" && end <= earliest)
        warnings.push(
          "请核对" + label + "与先前各栏的记录顺序，保留原填时间。"
        );
      if (label === "放款通知") notice = start;
      else earliest = Math.max(earliest, start);
      if (label === "实际到账" && end <= notice)
        warnings.push("放款通知晚于到账，按实收时间核对。");
    }
    // W09 ¶723、761。只知日期则保留子初两侧，不默认记录发生在中午。
    const at = clock => point(c, chart(date + "T" + clock).pillars[2]);
    const points = tradeMode(mode)
      ? tradePoints(c, date, time, start, end)
      : time
        ? [at(time)]
        : end > Date.parse(date + "T22:55:00+08:00")
          ? [at("00:00"), at("22:55")]
          : [at("00:00")];
    const order =
      end <= ask
        ? "问前"
        : start > ask
          ? "问后"
          : precise
            ? "与问时同秒"
            : time
              ? "与问时同分钟"
              : "与问时同日，先后待核";
    const cutoff = planned ? undefined : observedCutoff(date, time, now);
    entries.push({ label, date, time, order, points, cutoff });
  }
  const received = entries.some(v => v.label === stages[mode].at(-1));
  if (tradeMode(mode)) {
    const note = received
      ? mode === "business"
        ? "已登记实收。收入不等于利润，成本另核。"
        : "已登记实收。收回金额中本金与收益另核，不能据此认定盈利或全部收回。"
      : mode === "business"
        ? "没有实收记录，不能把订单或交付计作回款。"
        : "没有实收记录，不能把结算计作本金收回。";
    return { entries, received, note: note + warnings.join("") };
  }
  const note = received
    ? mode === "loan"
      ? "已登记借入款到账，不计经营收入。"
      : "已登记收回款项，是否全部收回另核。"
    : "没有实收记录，不能据此认定已到账或未到账。";
  const filed = mode === "loan" && entries.some(r => r.label === "首次递件");
  const accepted = mode === "loan" && entries.some(r => r.label === "确认受理");
  const filing = accepted
    ? "已登记受理，批准与到账另核。"
    : filed
      ? "已登记递件，未填写受理记录。"
      : "";
  return { entries, received, note: filing + note + warnings.join("") };
}
export function paymentPanel(c, mode, seats) {
  c = recordChart(c, mode);
  const panel = document.createElement("details");
  panel.id = "paymentRecord";
  const trade = tradeMode(mode);
  if (trade) panel.className = "trade-record";
  const add = (parent, tag, text) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    parent.append(el);
    return el;
  };
  add(
    panel,
    "summary",
    mode === "business"
      ? "经营 · 订单、交付与实收"
      : mode === "investment"
        ? "投资 · 投入、结算与实收"
        : mode === "loan"
          ? "借入款 · 分阶段核对"
          : "借出款 · 约定与实收核对"
  );
  add(
    panel,
    "small",
    trade
      ? "按北京时间登记已发生的事。年、节月、日、时回看原宫。时刻不详可留空，交界两侧只算一笔。换盘或刷新后清除，不打印。"
      : "只填已知记录，北京时间，时刻可留空。按原问事盘看日支位置，不据此定到账日。换盘或刷新后清除，不随页面打印。"
  );
  add(
    panel,
    "small",
    "秒数不详留空，按该分钟核对。更换或清空已填日期会清除该项时分秒。修改时分会清空秒数。"
  );
  if (mode === "loan")
    add(
      panel,
      "small",
      "首次递件、确认受理和书面批准分开记录。只填知道的环节，留空不代表被拒。"
    );
  if (trade) {
    const { capital, sales, limitation } = capitalAndSales(c);
    const link = branchMatch(capital.n, sales.n);
    seats =
      link === "同宫"
        ? [[capital.n, "资金与生门"]]
        : [
            [capital.n, "资金"],
            [sales.n, "生门"],
          ];
    add(
      panel,
      "p",
      (link === "同宫"
        ? "资金与生门共用一宫，冲填只核一次。"
        : (link === "对宫"
            ? "资金与生门相对，同一支落入一宫也会冲另一宫。"
            : "资金与生门分宫。") + "两宫分别核对，不合推到账时间。") +
        limitation
    );
  }
  const fields = stages[mode].map(label => {
    const row = add(panel, "div");
    row.className = "when-pick";
    const date = add(add(row, "label", label + "日期"), "input");
    date.type = "date";
    date.min = "1901-01-01";
    date.max = "2099-12-31";
    const time = add(add(row, "label", label + "时间"), "input");
    time.type = "time";
    const second = add(add(row, "label", label + "秒数（选填）"), "input");
    second.type = "text";
    second.size = 6;
    second.inputMode = "numeric";
    second.placeholder = "00–59";
    second.disabled = true;
    second.autocomplete = time.autocomplete = date.autocomplete = "off";
    return { date, time, second };
  });
  const actual = fields.at(-1);
  let undated;
  if (mode === "repayment") {
    const row = add(panel, "div");
    row.className = "when-pick";
    undated = add(add(row, "label", "实际收回记录"), "select");
    undated.autocomplete = "off";
    add(undated, "option", "按日期核对，未确认可留空").value = "";
    add(undated, "option", "确认已收，日期不详").value = "unknown";
    add(
      panel,
      "small",
      "仅知已收时，请先留空实收日期和时间。对方回应、提出协商或承诺还款都不算实收。"
    );
    undated.oninput = render;
  }
  const reset = add(panel, "button", "清除记录");
  reset.type = "button";
  const result = add(panel, "div");
  result.setAttribute("aria-live", "polite");
  const inputs = fields.flatMap(({ date, time }) => [date, time]);
  function render() {
    result.replaceChildren();
    const incomplete = inputs.find(el => el.validity.badInput);
    if (undated) {
      undated.disabled = [actual.date, actual.time].some(
        el => el.value || el.validity.badInput
      );
      if (undated.disabled) undated.value = "";
      actual.date.disabled = actual.time.disabled = undated.value === "unknown";
    }
    if (incomplete) {
      result.textContent =
        "请补全" + incomplete.parentElement.textContent + "或清空该栏。";
      return;
    }
    try {
      const { entries, note } = reviewPayments(
        c,
        mode,
        fields.map(field => {
          const seconds = field.second.value;
          if (seconds && (!field.time.value || !/^[0-5]\d$/.test(seconds)))
            throw Error("请填写两位秒数（00–59），不确定时留空。");
          return {
            date: field.date.value,
            time: field.time.value + (seconds ? ":" + seconds : ""),
            undated: field === actual && undated?.value === "unknown",
          };
        })
      );
      if (!entries.length) return;
      add(result, "p", note);
      for (const record of entries) {
        if (record.undated) {
          add(
            result,
            "p",
            "实际收回 · 日期不详。只记结果，不排日支，不借用回复日或约定日。"
          );
          continue;
        }
        const { label, date, time, order, points, cutoff } = record;
        const title =
          label +
          " · " +
          date +
          (time ? " " + time : "") +
          " · " +
          order +
          (cutoff
            ? (time ? " · 秒数不详，核至录入时 " : " · 时刻不详，核至录入时 ") +
              cutoff
            : "");
        const item = add(result, "section");
        add(item, "b", title);
        const marks = [...seats];
        const seen = new Set();
        for (const [
          i,
          { pillar, n, marks: limits, unit, when: range },
        ] of points.entries()) {
          const when = trade
            ? (range ? range + " · " : "") + unit + "支"
            : time || (cutoff && points.length === 1)
              ? "日支"
              : i
                ? "22:55 起"
                : "22:55 前";
          marks.push([n, trade ? pillar + unit : when + " " + pillar]);
          const roles = seats
            .filter(s => s[0] === n || s[0] + n === 10)
            .map(([v, name]) => name + (v === n ? "同宫" : "对宫"));
          add(
            item,
            "small",
            when +
              " " +
              pillar +
              (trade ? " · " : "日 · ") +
              c.cells[n].name +
              "宫" +
              (roles.length ? "，" + roles.join("、") : "") +
              (seen.has(n)
                ? "，同宫只核一次"
                : limits.length
                  ? "，" + limits.join("、") + "，不以吉论"
                  : "") +
              "。"
          );
          seen.add(n);
        }
        item.append(reviewBoard(c, "问事原盘 · " + label, marks));
      }
    } catch (e) {
      result.textContent = e.message;
    }
  }
  const sync = [];
  for (const { date, time, second } of fields) {
    const changed = () => {
      second.value = "";
      second.disabled =
        !date.value ||
        !date.validity.valid ||
        !time.value ||
        !time.validity.valid;
      render();
    };
    // 允许先填时分。已经绑定日期的时刻不能转用到另一日或日期不详的记录。
    let previousDate = date.value;
    time.oninput = changed;
    const syncTime = watchPartialInput(time, changed);
    const dateChanged = () => {
      if (previousDate && previousDate !== date.value) {
        time.value = "";
        syncTime();
      }
      previousDate = date.value;
      changed();
    };
    date.oninput = dateChanged;
    const syncDate = watchPartialInput(date, dateChanged);
    sync.push(() => {
      previousDate = date.value;
      syncDate();
      syncTime();
    });
    second.oninput = render;
  }
  reset.onclick = () => {
    if (undated) undated.value = "";
    for (const { date, time, second } of fields) {
      date.value = time.value = second.value = "";
      second.disabled = true;
    }
    for (const refresh of sync) refresh();
    render();
  };
  return panel;
}
