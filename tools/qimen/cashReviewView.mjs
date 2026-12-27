import { bindOutlook } from "./monthlyOutlook.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { bindMonthReview, cashPalaceLimits } from "./monthReviewView.mjs";
import { branchPalace } from "./chart.mjs";
import {
  canReview,
  cashFact,
  compareOutcome,
  outcomes,
  outcomeDirection,
  reviewCash,
} from "./cashReview.mjs";
import { formatLocal } from "../../shared/bazi/solarTerms.ts";

// 命书财项的固定关系词，保留干支与判向。不能把中性穿害再判为负项。
const chars = {
  運: "运",
  時: "时",
  財: "财",
  與: "与",
  沖: "冲",
  帶: "带",
  見: "见",
  會: "会",
  擋: "挡",
  響: "响",
  較: "较",
  輕: "轻",
  牽: "牵",
  爭: "争",
  當: "当",
  為: "为",
  動: "动",
  護: "护",
};
const simplified = s => Array.from(s, x => chars[x] ?? x).join("");
const levelText = x =>
  x.constraint
    ? "财路受牵制"
    : x.opposed
      ? "正负并见"
      : x.level > 0
        ? "偏正"
        : x.level < 0
          ? "偏负"
          : "中性";
const dateWithWeek = d =>
  d + " 周" + "日一二三四五六"[new Date(d + "T00:00:00Z").getUTCDay()];
const moneyText = l =>
  l.hits.map(h => simplified(h.text)).join("、") || "无直接财项";
function termLabel(term) {
  const { name, delta } = term;
  return (
    name +
    (delta === 0 ? "当天" : (delta < 0 ? "前" : "后") + Math.abs(delta) + "天")
  );
}
// 完全相同的依据合列，条件或力量不同的同支仍分列。
function groupTrace(rows) {
  const grouped = new Map();
  for (const { layer, ...row } of rows) {
    const key = JSON.stringify(row);
    if (grouped.has(key)) grouped.get(key).layer += "、" + layer;
    else grouped.set(key, { layer, ...row });
  }
  return [...grouped.values()];
}
function traceLine(row) {
  const lead = row.layer + (row.layer.includes("、") ? "的" : "") + row.branch;
  if (row.kind === "root")
    return lead + "冲原局" + simplified(row.root) + "，牵动日主的根。";
  const pair = lead + "与原局" + simplified(row.original);
  if (!row.holds) return pair + "的力量条件未满足，不按穿论。";
  return (
    pair +
    "，" +
    row.from +
    "穿" +
    row.to +
    "。受穿方为" +
    row.to +
    "，本气" +
    row.target.stem +
    "为" +
    row.target.god +
    "。"
  );
}
export function bindCashReview(root, b, pan, years, show, signals) {
  if (!canReview(pan, years, b)) return;
  bindOutlook(root, b, pan, years, simplified, signals);
  const box = document.createElement("details");
  box.id = "cashReview";
  box.innerHTML =
    '<summary>收支复盘 · 按实际日期核对</summary><p>核对所列五年内已发生的事。未填时间按北京时间中午对读。同一时刻可分别记盈亏、借款与付租等事项。同类只保留一条。实绩不改变判读。</p><div class="when-pick"><label>公历日期<input id="ledgerDate" type="date"></label><label>时间（选填）<input id="ledgerClock" type="time" step="1"></label><label>实际结果<select id="ledgerOutcome"></select></label></div><div id="ledgerResult" aria-live="polite"></div><div id="ledgerRows"></div><small>仅在本页暂存。更改出生资料、起始年或排法，切回问事或刷新后清除。</small>';
  root.querySelector("article .lead").after(box);
  bindMonthReview(box, b, pan, years, show, {
    moneyText,
    levelText,
    traceLine,
    simplified,
  });
  const get = id => box.querySelector("#ledger" + id);
  const date = get("Date"),
    clock = get("Clock"),
    outcome = get("Outcome"),
    result = get("Result"),
    list = get("Rows");
  date.max = formatLocal(Date.now(), 480).slice(0, 10);
  for (const [value, label] of Object.entries(outcomes))
    outcome.add(new Option(label, value));
  const entries = new Map();
  const recordKey = (r, actual) =>
    r.date +
    " " +
    r.time.replace(/^(\d\d:\d\d):00$/, "$1") +
    "|" +
    (cashFact(actual) ? actual : "result");
  let selected = false;
  const put = (parent, tag, s) => {
    const el = document.createElement(tag);
    el.textContent = s;
    parent.append(el);
    return el;
  };
  const button = (parent, s, action) => {
    const el = put(parent, "button", s);
    el.type = "button";
    el.onclick = action;
    return el;
  };
  function renderList() {
    list.replaceChildren();
    if (!entries.size) return;
    put(list, "h4", "已对照记录");
    const counts = new Map(),
      facts = new Map();
    let compared = 0;
    for (const { record, actual } of entries.values()) {
      const reason = outcomeDirection(record.layers.at(-1), actual);
      if (reason) compared++;
      const map = reason ? counts : facts;
      const label = reason || outcomes[actual];
      map.set(label, 1 + (map.get(label) ?? 0));
    }
    const totals = map =>
      [...map].map(([label, total]) => label + " " + total + " 笔").join("，");
    if (compared)
      put(
        list,
        "p",
        "逐笔对照八字流日财项，共" + compared + "笔。" + totals(counts) + "。"
      );
    if (facts.size)
      put(
        list,
        "p",
        "另记资金事项 " +
          (entries.size - compared) +
          " 笔。" +
          totals(facts) +
          "。不参与方向统计。"
      );
    put(list, "small", "仅按笔数记录，不推算净额，不代填整月收支。");
    for (const key of [...entries.keys()].sort()) {
      const { record, actual } = entries.get(key);
      const daily = record.layers.at(-1);
      const row = put(list, "div", "");
      row.className = "when-period";
      button(
        row,
        dateWithWeek(record.date) + " " + (record.time || "正午参照"),
        () => {
          date.value = record.date;
          clock.value = record.time;
          outcome.value = actual;
          render();
        }
      );
      const info = put(row, "div", "");
      put(
        info,
        "b",
        record.layers[2].value +
          "月 · " +
          daily.value +
          "日 · " +
          levelText(daily)
      );
      put(
        info,
        "strong",
        cashFact(actual)
          ? compareOutcome(daily, actual)
          : "实际" + outcomes[actual] + " · " + outcomeDirection(daily, actual)
      );
      if (!cashFact(actual) && record.layers[0].firstTrial)
        put(info, "span", "首运前进气试算，仅对照流日财项。");
      put(info, "span", moneyText(daily));
      if (record.term) put(info, "span", termLabel(record.term));
      const dayGroup = record.groups.find(
        g => g.n === branchPalace(record.qDay[1])
      );
      put(
        info,
        "span",
        "生时盘 · " +
          dayGroup.labels.join("、") +
          (dayGroup.labels.length > 1 ? "同在" : "在") +
          pan.cells[dayGroup.n].name +
          "宫" +
          (record.qDay !== daily.value
            ? "（阴盘取次日" + record.qDay + "）"
            : "")
      );
      if (!record.time && record.changes.length)
        put(info, "span", record.changes.join("。") + "，交界前后请分开核对。");
      button(row, "移除", () => {
        entries.delete(key);
        renderList();
        render();
      });
    }
  }
  function render() {
    if (selected) {
      show(pan.locate(pan.pillars[2][0]));
      selected = false;
    }
    result.replaceChildren();
    if (!date.value) return;
    try {
      if (clock.validity.badInput) throw Error("请填完整的时间或留空");
      const now = formatLocal(Date.now(), 480);
      if (date.value > now.slice(0, 10) || date.value + " " + clock.value > now)
        throw Error("请选择已发生的记录");
      const record = reviewCash(b, pan, years, date.value, clock.value);
      const { layers, groups, changes, qDay } = record;
      const daily = layers.at(-1);
      const actual = outcome.value;
      const stamp = put(result, "h4", dateWithWeek(date.value) + " ");
      put(stamp, "span", (clock.value || "正午参照") + " · 北京时间");
      if (changes.length)
        put(
          result,
          "p",
          changes.join("。") +
            "。" +
            (!clock.value ? "时间未知，交界前后请分开核对。" : "")
        );
      if (record.term) {
        const t = record.term;
        put(
          result,
          "p",
          termLabel(t) +
            " · " +
            t.date +
            " " +
            t.name +
            (t.isJie ? "交节，月柱按交节时刻划分。" : "为中气，当天不换月柱。")
        );
        put(
          result,
          "small",
          "第44课 25:30–26:36。前后三天按北京公历日期计，仅对照时点，不据此判断盈亏。"
        );
      }
      if (daily.value !== qDay)
        put(
          result,
          "p",
          "阴盘从 22:55 起取次日" + qDay + "，八字仍取当日" + daily.value + "。"
        );
      result.append(
        reviewBoard(
          pan,
          dateWithWeek(date.value) +
            " · " +
            (clock.value || "正午参照") +
            " · 生时原盘",
          [
            ...groups.map(g => [
              g.n,
              g.labels.join("、"),
              g.labels.some(t => t.startsWith("月"))
                ? 1
                : g.labels[0].startsWith("年")
                  ? 4
                  : 5,
            ]),
            [record.capital, "资金戊", 2],
            [record.sales, "生门", 3],
          ]
        )
      );
      if (layers[0].firstTrial)
        put(
          result,
          "p",
          "首运未交，进气与月柱代运的取法未定。运、年、月仅作试算。逐笔只核流日与原局，不计试算结果。"
        );
      for (const l of layers) {
        const row = put(result, "div", "");
        row.className = "when-period cash-layer";
        put(row, "b", l.label + "　" + l.value + " · " + levelText(l));
        put(row, "span", moneyText(l));
        if (l.constraint)
          put(result, "p", l.constraint).className = "cash-constraint";
      }
      if (actual !== "unknown")
        put(
          result,
          "p",
          (cashFact(actual) ? "资金事项 · " : "八字单项 · ") +
            compareOutcome(daily, actual)
        ).className = "act";
      const support = layers.filter(l => l.capacity.length);
      if (support.length) {
        const detail = put(result, "details", "");
        put(detail, "summary", "另看承载与根气");
        for (const l of support)
          put(
            detail,
            "p",
            l.label + " · " + l.capacity.map(simplified).join("、")
          );
        put(detail, "small", "这里保留命书的承载线索，不拿它补算财项。");
      }
      if (record.trace.length || record.repeatedBranch) {
        const audit = put(result, "div", "");
        audit.className = "cash-trace";
        put(audit, "h4", "原局对照");
        if (record.repeatedBranch)
          put(
            audit,
            "p",
            "流月、流日同见" +
              record.repeatedBranch +
              "，分别对照原局，不重复加分。"
          );
        const evidence = groupTrace(record.trace);
        for (const row of evidence) put(audit, "p", traceLine(row));
        const harms = evidence.filter(v => v.kind === "harm");
        if (harms.length) {
          const detail = put(audit, "details", "");
          put(detail, "summary", "核对穿的方向与条件");
          for (const h of harms)
            put(
              detail,
              "p",
              h.layer + " · " + h.note.replace(/\b(\d+)–\1\b/g, "$1")
            );
          put(
            detail,
            "small",
            "取法总则第40、49条。力量数值只供两方比较，穿的方向不等于财项的正负。"
          );
          if (harms.some(h => h.from === "申"))
            put(
              detail,
              "small",
              "第4课 36:32 与第11课 46:21。申亥须先核条件，成立时由申穿亥。"
            );
        }
      }

      for (const g of groups) {
        const c = pan.cells[g.n];
        const paired = [
          g.capital && "与资金宫" + g.capital,
          g.sales && "与生门" + g.sales,
        ].filter(Boolean);
        const row = put(result, "div", "");
        row.className = "when-period";
        button(row, g.labels.join("、") + " · " + c.name + "宫", () => {
          show(g.n);
          selected = true;
        }).setAttribute("aria-controls", "palaceInfo");
        put(row, "span", c.god + " · 天" + c.star + " · " + c.door + "门");
        if (paired.length) put(row, "span", paired.join("，"));
        if (g.tombNotes.length)
          put(
            row,
            "span",
            g.tombNotes.join("。") + "。仅对照墓支，不据此定到账。"
          );
        const marks = cashPalaceLimits(pan, g.n, record.capital, record.sales);
        if (marks.length) put(row, "span", marks.join("、") + "，不以吉论");
      }
      put(
        result,
        "small",
        "按原局分层，正负不相加。落在同一宫只列一次。对照日支仅看位置，不能据此判断盈亏。"
      );
      if (actual !== "unknown") {
        const key = recordKey(record, actual);
        const previous = entries.get(key);
        const same = previous?.actual === actual;
        const action = button(
          result,
          same ? "已加入本页对照" : previous ? "更新这条记录" : "加入本页对照",
          () => {
            entries.set(key, { record, actual });
            renderList();
            action.textContent = "已加入本页对照";
            action.disabled = true;
          }
        );
        action.disabled = same;
      }
    } catch (e) {
      result.textContent = e.message;
    }
  }
  box.oninput = e => {
    if (e.target !== outcome) outcome.value = "unknown";
    render();
  };
}
