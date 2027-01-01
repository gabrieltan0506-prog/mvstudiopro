import { observedFields, observedRange } from "./observedTime.mjs";
import { branchPalace, palace, ring } from "./chart.mjs";
import { checkedQuestionChart } from "./election.mjs";
import { openingReference, projectSource, route } from "./read.mjs";
import { forwardMonths } from "./timing.mjs";
import { findSurroundingJie } from "../../shared/bazi/solarTerms.ts";
import { reviewBoard } from "./reviewBoard.mjs";

const stamp = ms => new Date(ms + 28800000).toISOString().slice(0, -1);

// 《帝王之术》270–273 页。三个问题分取文书、开门与资金，不挪用书中日期。
export function projectTiming(r) {
  const source = projectSource(r);
  if (!source) return null;
  const { time, present, subject, faceSelf } = source;
  const c = checkedQuestionChart(source.board);
  const at = Date.parse(time + "+08:00");
  const day = c.locate(c.pillars[2][0]),
    month = branchPalace(c.pillars[1][1]);
  const paper = c.locate("丁");
  const { next } = findSurroundingJie(at);
  // 用户实务只推广本人面测、时丁、月令冲日宫同时成立的情况。
  const reason = !faceSelf
    ? "签约取期只限本人普通面测。"
    : c.pillars[3][0] !== "丁"
      ? "时干不是文书丁。"
      : day + month !== 10
        ? "当令月支没有冲日干原宫。"
        : next.utcMs >= Date.parse("2100-01-01T00:00+08:00")
          ? "换月超出历法范围。"
          : "";
  const signing = {
    faceSelf,
    day,
    month,
    paper,
    reason,
    window: reason
      ? null
      : {
          start: stamp(at),
          endExclusive: stamp(next.utcMs),
          jie: next.name,
        },
  };
  const cycles = forwardMonths(c);
  const windows = (n, ignoreVoid = false) =>
    cycles
      .filter(m => m.n === n || m.n + n === 10)
      .map(m => ({
        ...m,
        start: m.current ? stamp(at) : m.start,
        action:
          m.n === n
            ? "填实"
            : ignoreVoid
              ? "对宫相冲"
              : c.cells[n].void
                ? "冲实"
                : "冲动",
      }));
  function track(n) {
    const move = route(c, n, present);
    // 原空转又空依 W06 ¶140。全伏吟转入的参看宫见空也不另定冲实。
    const ignoreVoid = move.dest !== n && c.cells[move.dest].void;
    return {
      n,
      ...move,
      ignoreVoid,
      origin: windows(n),
      moved: move.dest === n ? [] : windows(move.dest, ignoreVoid),
    };
  }
  const gate = ring.find(n => c.cells[n].door === "开");
  return {
    c,
    subject,
    present,
    signing,
    // 先保留可查的范围，再区分原宫与参看宫有没有冲填。
    coverage: {
      count: cycles.length,
      start: cycles[0]?.current ? stamp(at) : cycles[0]?.start,
      endExclusive: cycles.at(-1)?.endExclusive,
    },
    opening: { ...track(gate), reference: openingReference(c, gate, present) },
    funds: track(c.locate("戊")),
  };
}

const events = { signing: "签约", opening: "开工", funds: "到账" };

// 只把已发生的记录与该事项的原有范围对读。问时和交节所在的日期或分钟可能只部分重合。
export function projectObservation(
  r,
  stage,
  day,
  clock = "",
  now = Date.now()
) {
  const data = projectTiming(r);
  if (!data || !Object.hasOwn(events, stage))
    throw Error("请核对本次项目问盘与所选事项。");
  const event = events[stage];
  const { start, end } = observedRange(event, day, clock, now);
  const at = Date.parse(data.c.time + "+08:00");
  if (end <= at) return "所填记录早于本次问时，不作对照。";
  const t = data[stage];
  const signing = stage === "signing";
  if (signing && !t.window) return "本盘没有可核对的签约候选。";
  const span = data.coverage;
  if (!signing && !span.count) return "已到历法边界，没有完整节月可供核对。";

  // 签约问前不计，换月后的记录仍须比对。另两项只在可查节月内比较。
  const from = signing
    ? Math.max(start, at)
    : Math.max(start, Date.parse(span.start + "+08:00"));
  const until = signing
    ? end
    : Math.min(end, Date.parse(span.endExclusive + "+08:00"));
  if (from >= until) return "所填记录超出本次可核对的节月范围。";
  const edge =
    start < at
      ? "本次问时"
      : start < from
        ? "核对起点"
        : end > until
          ? "核对终点"
          : "";
  function compare(rows) {
    const hits = rows.filter(
      m =>
        Date.parse(m.start + "+08:00") < until &&
        Date.parse(m.endExclusive + "+08:00") > from
    );
    if (!rows.length) return "可查节月内没有该宫的冲填时段";
    if (!hits.length) return "与所列时段不重合";
    const partial =
      from < Date.parse(hits[0].start + "+08:00") ||
      until > Date.parse(hits.at(-1).endExclusive + "+08:00");
    const names = hits
      .map(m => (m.pillar ? m.pillar + "月" + m.action : m.jie + "换月前"))
      .join("、");
    if (edge) {
      const full = "所填记录仅部分时段与" + names + "重合。";
      if (partial) return full + "可核部分仍有时段不重合，请核对时刻";
      return (
        full +
        "可核部分全部重合" +
        (hits.length > 1 ? "，跨两个节月，具体节月待核" : "")
      );
    }
    if (partial) return "仅部分时段与" + names + "重合，请核对时刻";
    return hits.length > 1 ? "跨" + names + "，具体节月待核" : "落在" + names;
  }
  if (signing)
    return (
      (edge ? "签约记录跨过本次问时，问前不计。" : "签约记录") +
      compare([t.window]) +
      "。"
    );
  const boundary = edge ? "记录跨过" + edge + "，只比较范围内的部分。" : "";
  const origin = "原位" + palace(t.n) + "宫";
  const main = origin + "，" + compare(t.origin) + "。";
  if (t.dest === t.n) return boundary + main;
  const forOpening = stage === "opening" && t.reason === "空亡";
  const moved =
    (forOpening ? "开门定时参看" : "转宫参照") +
    palace(t.dest) +
    "宫，" +
    compare(t.moved) +
    "。";
  return boundary + (forOpening ? moved + main : main + moved);
}

function observation(r, stage) {
  const box = observedFields(events[stage], (day, clock, now) =>
    projectObservation(r, stage, day, clock, now)
  );
  box.className = "project-observation";
  const explanation = document.createElement("p");
  explanation.textContent = {
    signing: "只核正式签字，口头谈妥另记。",
    opening: "只核实际开工，投产日期另记。",
    funds: "按实际入账逐笔核对。承诺付款不作到账记录，转宫只作参照。",
  }[stage];
  box.prepend(explanation);
  return box;
}

// 首次展开时按钮尚未创建。已展开的盘直接复用原按钮，重看同一项保留已填记录。
export function openProjectPanel(box, stage) {
  box.open = true;
  if (stage && Object.hasOwn(events, stage)) {
    const button = box.querySelector('button[data-stage="' + stage + '"]');
    if (button) button.click();
    else box.dataset.initialStage = stage;
  }
  box.querySelector("summary").focus();
  box.scrollIntoView({ block: "start" });
}

export function projectPanel(r, focus) {
  const box = document.createElement("details");
  box.id = "projectTiming";
  function add(parent, tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    parent.append(node);
    return node;
  }
  add(box, "summary", "本盘项目应期 · 签约、开工与资金到位");
  box.ontoggle = () => {
    if (!box.open || box.childElementCount > 1 || !box.isConnected) return;
    const data = projectTiming(r);
    if (!data) return;
    const { c, subject, present, signing: s, opening, funds } = data;
    add(
      box,
      "p",
      subject +
        (present ? "在场，遇空或全伏近看。" : "不在场，遇空或全伏远看。") +
        "以下按北京时间，含起点、不含终点。只查问事应期，不选出发时方。"
    );
    const nav = add(box, "div", "");
    nav.className = "when-pick";
    const content = add(box, "div", "");
    content.setAttribute("aria-live", "polite");
    function mark(title, marks) {
      content.append(reviewBoard(c, title, marks));
      const controls = add(content, "div", "");
      controls.className = "when-pick";
      for (const n of new Set(marks.map(m => m[0]))) {
        const button = add(controls, "button", "回看" + palace(n) + "宫");
        button.type = "button";
        button.dataset.return = n;
        button.onclick = () => {
          if (button.isConnected) focus(n);
        };
      }
    }
    function list(label, rows) {
      const section = add(content, "details", "");
      section.open = true;
      add(section, "summary", label);
      if (!rows.length) add(section, "p", "可查节月内没有该宫的冲填时段。");
      for (const m of rows) {
        const line = add(section, "div", "");
        line.className = "when-period";
        add(
          line,
          "strong",
          m.pillar + "月 · " + m.action + (m.current ? "（从问时起）" : "")
        );
        // 月支冲宫时，来支在对宫。只回看问事盘，不改变原位和近远空参看宫。
        const jump = add(
          line,
          "button",
          "回看月支" + m.pillar[1] + " · " + palace(m.n) + "宫"
        );
        jump.type = "button";
        jump.setAttribute("aria-controls", "palaceInfo");
        jump.onclick = () => {
          if (jump.isConnected) focus(m.n);
        };
        const range = add(line, "small", "");
        const stamp = value => {
          add(range, "time", value.replace("T", " ")).dateTime =
            value + "+08:00";
        };
        stamp(m.start);
        range.append(" 至 ");
        stamp(m.endExclusive);
      }
    }
    function render(stage) {
      content.replaceChildren();
      if (stage === "signing") {
        if (s.window) {
          const w = s.window;
          add(content, "h4", "签约候选 · " + w.jie + "换月前");
          add(
            content,
            "p",
            w.start.replace("T", " ") +
              " 至 " +
              w.endExclusive.replace("T", " ")
          );
          add(
            content,
            "p",
            "时干丁看文书。" +
              c.pillars[1][1] +
              "月冲日干" +
              c.pillars[2][0] +
              "所在的" +
              palace(s.day) +
              "宫，推进有阻力。按实务列本月余段，谈妥和正式落笔分开核实。"
          );
        } else add(content, "p", s.reason + "本盘不列换月前的签约候选。");
        if (s.faceSelf)
          mark("签约 · 日干与文书", [
            [s.day, "日干" + c.pillars[2][0]],
            [s.paper, "文书丁"],
            [s.month, "月令" + c.pillars[1][1]],
          ]);
        if (s.window) content.append(observation(r, "signing"));
        return;
      }
      const start = stage === "opening",
        t = start ? opening : funds,
        label = start ? "开门" : "资金戊";
      const moved = t.dest !== t.n;
      const ref = t.reference;
      const origin = palace(t.n) + "宫",
        dest = palace(t.dest) + "宫";
      add(
        content,
        "p",
        label +
          "在" +
          origin +
          "。" +
          (moved ? t.method + "参看" + dest + "，只转一次。" : "按原宫查冲填。")
      );
      add(
        content,
        "p",
        start
          ? "开工看开门。原例开门落空，转宫定时。开工与投产分开核实。"
          : "资金看天盘戊，先查原宫。转宫只作参照，不照搬原例的批数，也不据此认定实际到账。"
      );
      if (t.ignoreVoid)
        add(
          content,
          "p",
          (t.reason === "空亡"
            ? dest + "在原图也标空。依王氏 W06 第140段，转入后不再论空。"
            : "全伏吟依 W09 第2079段、W21 第77段转宫参看。原宫不空，" +
              dest +
              "在原图标空，不以参看宫另定冲实。") +
            "按王氏 W21 第168、570段，同宫支到仍列填实，对宫只列相冲。"
        );
      if (ref)
        add(
          content,
          "p",
          "王氏 W21 第77段另参" +
            ref.pattern +
            "。开工取开门，" +
            (present ? "在场近看" : "不在场远看") +
            palace(ref.dest) +
            "宫。只作门象对照，不另排日期，资金戊不随门转。"
        );
      mark(label + " · " + subject, [
        [t.n, label],
        ...(moved ? [[t.dest, t.method]] : []),
        ...(ref ? [[ref.dest, "门象参看"]] : []),
      ]);
      const span = data.coverage;
      if (!span.count) {
        add(content, "p", "已到历法边界，没有完整节月可供核对。");
        return;
      }
      add(
        content,
        "small",
        (span.count === 12
          ? "从问时起，查当月及随后十一个节月的冲填。"
          : "受历法边界限制，仅可查 " + span.count + " 个节月。") +
          "核对范围为 " +
          span.start.replace("T", " ") +
          " 至 " +
          span.endExclusive.replace("T", " ") +
          "。"
      );
      if (t.origin.length || t.moved.length)
        content.append(observation(r, stage));
      if (moved && start && t.reason === "空亡")
        list("开门转入" + dest + " · 定时参看", t.moved);
      list(label + "原位" + origin + " · 冲填", t.origin);
      if (moved && (!start || t.reason !== "空亡"))
        list(dest + " · 转宫参照", t.moved);
    }
    for (const stage of Object.keys(events)) {
      const btn = add(
        nav,
        "button",
        stage === "funds" ? "资金到位" : events[stage]
      );
      btn.dataset.stage = stage;
      btn.type = "button";
      btn.onclick = () => {
        // 重按当前事项时保留已填记录及提示，只有切换事项才重建输入栏。
        if (!btn.isConnected || btn.getAttribute("aria-pressed") === "true")
          return;
        for (const b of nav.children)
          b.setAttribute("aria-pressed", String(b === btn));
        render(stage);
      };
    }
    const initial = box.dataset.initialStage || "signing";
    delete box.dataset.initialStage;
    nav.querySelector('button[data-stage="' + initial + '"]').click();
    add(
      box,
      "small",
      "《帝王之术》第270–273页分项取用。近远空按王氏 W06 第127–140段。签约同条件取换月前依用户实务，冲填列作候选，不等于回访结果。"
    );
  };
  return box;
}
