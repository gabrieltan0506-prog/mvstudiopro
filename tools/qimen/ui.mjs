import { bindScrollExport } from "./scrollExport.mjs";
import {
  faceCss,
  faceLines,
  edgeLabels,
  horseLabel,
  compass,
} from "../../shared/qimenFace.ts";
import { coloredStems } from "../../shared/qimenInk.ts";
import { yinPractice } from "../../shared/qimenPractice.ts";
import { bindShift } from "./shiftView.mjs";
import { electionCalendar, electionTopics } from "./election.mjs";
import {
  coloredSymbol,
  electionSummary,
  electionView,
} from "./electionView.mjs";
import { timingWindows } from "./timing.mjs";
import {
  consult,
  topics,
  subjects,
  subjectName,
  industries,
  trades,
  studyModes,
} from "./read.mjs";
import { locateAux, tracePalace } from "./relatives.mjs";
import { inspectPalace, symbols } from "./symbols.mjs";
import { qimenMethods, qimenLabels } from "./chart.mjs";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import {
  getBirthQimenYears,
  periodGuidance,
} from "../../shared/bazi/qimenYears.ts";
import { atTerm } from "../../shared/bazi/qimenCalendar.ts";

document.head.appendChild(document.createElement("style")).textContent =
  faceCss;
const $ = s => document.querySelector(s),
  time = $("#time"),
  nav = $("nav"),
  main = $("main"),
  rolesBar = $("#roles");
const text = v =>
  String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const messages = items =>
  items.map(s => '<p class="warn">' + text(s) + "</p>").join("");
const select = (id, dict) =>
  Object.entries(dict).forEach(([k, v]) => $(id).add(new Option(v, k)));
const val = id => $("#" + id).value;
let key = "job",
  method = "yinpan",
  life = false,
  live;
function button(box, id, label, fn) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.id = id;
  b.onclick = fn;
  box.append(b);
}
for (const k of Object.keys(topics))
  button(nav, k, topics[k][0], () => {
    key = k;
    paint();
  });
for (const m of qimenMethods)
  button($("#methods .switch"), m, qimenLabels[m], () => {
    method = m;
    paint();
  });
const sameKeys = list => Object.fromEntries(list.map(name => [name, name]));
select("#sub", sameKeys(Object.keys(subjects)));
select("#industry", industries);
select("#studyMode", studyModes);
select("#trade", trades);
select("#relation", {
  ordinary: "一般来问者",
  solo: "预测师自占",
  junior: "来问者是晚辈",
  senior: "来问者是长辈",
  peer: "同辈熟人",
});
select("#target", { ...subjectName, self: "本人" });
select("#kind", {
  year: "出生年命",
  seat: "现场座位",
  number: "报数",
  index: "多人编号",
});
const seats = sameKeys([
  "前",
  "右前",
  "右",
  "右后",
  "后",
  "左后",
  "左",
  "左前",
]);
select("#seat", { "": "请选择可见座位", ...seats });
select("#auxSeat", { "": "请选择可见座位", ...seats });
select("#group", {
  all: "全部类别",
  ...sameKeys([...new Set(symbols.map(s => s.group))]),
});
const symbolRows = entries =>
  entries
    .map(
      s =>
        '<div class="entry"><b>' +
        text(s.name) +
        "</b>　" +
        text(s.group) +
        "<p>" +
        text(s.text) +
        "</p><small>" +
        text(s.ref) +
        "</small></div>"
    )
    .join("");
function dictionary() {
  const word = val("search").trim();
  const matches = symbols.filter(
    s =>
      (val("group") === "all" || s.group === val("group")) &&
      Object.values(s).join("").includes(word)
  );
  $("#count").textContent = matches.length + " / " + symbols.length + " 条";
  $("#symbolList").innerHTML = matches.length
    ? symbolRows(matches)
    : "没有匹配项，请换一个关键词。";
}
function auxiliary() {
  const kind = val("kind"),
    seat = kind === "seat";
  $("#auxSeat").hidden = !seat;
  $("#auxValueLabel").hidden = seat;
  $("#auxValueLabel span").textContent =
    kind === "year"
      ? "出生年干或干支"
      : kind === "index"
        ? "现场编号"
        : "两位以内的数字";
  $("#auxVal").placeholder = kind === "year" ? "戊午" : "示例 3";
  const value = seat ? val("auxSeat") : val("auxVal");
  const r = $("#auxResult");
  r.textContent = "";
  if (!live) return;
  const person = live.roles.focus;
  $("#auxWho").textContent = "辅助定位对象为" + person.label + "。";
  if (seat && !person.present) {
    r.textContent =
      person.label + "不在场，不能用现场座位定位，请改用年命等线索。";
    return;
  }
  if (!value) return;
  try {
    const x = locateAux(live.c, { kind, value });
    r.textContent = x.explanation + " " + (x.evidence || "");
  } catch (e) {
    r.textContent = e.message;
  }
}
function person(id, label, r) {
  if (!r.base)
    return (
      '<div id="' +
      id +
      '"><small>' +
      label +
      "</small><strong>不另定位</strong></div>"
    );
  return (
    '<div id="' +
    id +
    '"><small>' +
    label +
    " · " +
    r.pillar +
    "</small><strong>" +
    r.stem +
    (r.stem === "甲" ? "随值符" : "") +
    " · " +
    r.base.name +
    "宫</strong>" +
    (r.base.void ? '<small class="empty">原宫空亡</small>' : "") +
    "</div>"
  );
}
function routeLine(me) {
  const origin = me.base.name + "宫";
  if (!me.reason) return origin + "未逢空亡，直接看原宫。";
  const why =
    me.reason === "空亡"
      ? "逢空，按" + me.method + "参看"
      : "未逢空亡，按" + me.method + "参看";
  return why + "。" + origin + " → " + me.cell.name + "宫，原宫信息保留。";
}
function renderRoles({ roles, positions }) {
  const { mode, client, reader, focus } = roles;
  const who = focus.label;
  const intro = who === "求测人" ? "" : text(focus.explanation);
  return (
    person("clientRole", who === "求测人" ? "求测人" : "来问者", client) +
    person("readerRole", "预测师", reader) +
    '<div class="route"><b>' +
    mode +
    " · " +
    who +
    "逢空用" +
    (focus.present ? "近空" : "远空") +
    "</b><small>" +
    intro +
    routeLine(positions[0]) +
    (roles.clientRoute ? "来问者本人：" + routeLine(roles.clientRoute) : "") +
    (client.n === reader.n ? "双方原宫相同，各按自己的身份取用。" : "") +
    "</small></div>"
  );
}
function gridCell(n, { c, positions, roles }) {
  if (n === 5)
    return `<div class="cell" data-slot="5">${coloredStems(c.center)}</div>`;
  const x = c.cells[n],
    me = positions[0],
    labels = positions.filter(q => q.n === n).map(q => q.role.split("（")[0]);
  const tag = me.n === n ? "main" : labels.length ? "other" : "";
  const reader =
    roles?.reader.n === n ? '<span class="reader">预测师</span>' : "";
  const ref =
    me.dest === n && me.n !== n
      ? '<span class="arrival">' + roles.focus.label + "转入</span>"
      : "";
  return `<button class="cell ${tag}" data-slot="${n}" data-palace="${n}" aria-controls="palaceInfo">
    ${faceLines(x, c.method === "yinpan" && n === c.chief, text, { yin: c.method === "yinpan" })}
    <span class="qf-note">${labels.length ? "<em>" + labels.map(text).join(" · ") + "</em>" : ""}${reader}${ref}
</span>
    </button>`;
}
function focusCell(n) {
  const { c } = live,
    card = inspectPalace(c, n);
  for (const el of main.querySelectorAll("[data-palace]")) {
    const on = +el.dataset.palace === n;
    el.classList.toggle("current", on);
    el.setAttribute("aria-current", String(on));
  }
  const cell = c.cells[n];
  $("#palaceInfo").innerHTML =
    "<h3>" +
    cell.name +
    "宫 · " +
    cell.phase +
    "</h3><p>天盘" +
    coloredStems(cell.sky) +
    "，地盘" +
    coloredStems(cell.ground) +
    "，" +
    cell.god +
    "、" +
    coloredSymbol(cell.star, true) +
    "、" +
    coloredSymbol(cell.door) +
    "。</p>" +
    (card.hidden ? "<p>" + text(card.hidden) + "</p>" : "") +
    card.notes.map(s => "<p>" + text(s) + "</p>").join("") +
    (card.symbols.length
      ? "<details><summary>本宫象意 · " +
        card.symbols.length +
        " 条</summary>" +
        symbolRows(card.symbols) +
        "</details>"
      : "");
}
function methodLine(c) {
  const t = c.timing;
  if (!t)
    return (
      "年支、农历月日、时支合计 " +
      c.four.join(" + ") +
      " = " +
      c.sum +
      "，除九" +
      (c.sum % 9 ? "余 " + c.ju : "整除取九") +
      "。"
    );
  return (
    "实际节气为" +
    t.current +
    "，用" +
    (t.repeat ? "闰" : "") +
    t.chosen +
    t.yuan +
    "，符头" +
    t.fuTou +
    "。" +
    (t.repeat ? "本节重复三元，满十五天再换局。" : "")
  );
}
function panel(r) {
  const { c, pattern } = r;
  return (
    '<aside><div class="line"><h3>' +
    c.term +
    "</h3><small>" +
    qimenLabels[c.method] +
    '</small></div><p class="kicker">' +
    c.pillars.join("　") +
    "</p><p>值符" +
    coloredSymbol(c.cells[c.chief].star, true) +
    "　值使" +
    coloredSymbol(c.cells[c.gate].door) +
    "　旬首遁" +
    c.head +
    "</p><details><summary>排法依据</summary><small>" +
    c.dun +
    "遁" +
    c.ju +
    "局 · " +
    methodLine(c) +
    text(c.flags.join("。")) +
    `</small></details><div class="grid" data-face="${c.method === "yinpan" ? "yinpan" : "plain"}">` +
    [4, 9, 2, 3, 5, 7, 8, 1, 6].map(n => gridCell(n, r)).join("") +
    (c.method === "yinpan" ? edgeLabels(c) : "") +
    horseLabel(Object.values(c.cells)) +
    "</div><small>上南下北。" +
    r.positions
      .map(q => text(q.role.split("（")[0]) + "在" + compass[q.n])
      .join("，") +
    "。" +
    '点宫位查看细节。</small><div class="row"><h3>格局怎么读</h3><p>' +
    text(pattern) +
    '</p></div><div id="palaceInfo" aria-live="polite"></div></aside>'
  );
}
function timingPanel(points) {
  const controls = `<h3>应期候选 · 先定对象与时间范围</h3><div class="when-pick">
  <label>取期对象<select id="timingRole">${points.map(p => `<option value="${p.id}">${text(p.role)} · ${text(p.palace)}宫</option>`).join("")}</select></label>
  <label>时间尺度<select id="timingUnit"><option value="month">节月</option><option value="year">流年</option><option value="day">日</option><option value="hour">时辰</option></select></label>
  <label>方向<select id="timingDirection"><option value="future">往后看</option><option value="past">往前查</option></select></label></div><div id="timingResult" aria-live="polite"></div>`;
  $("#timingForm").innerHTML = controls;
  function update() {
    const output = $("#timingResult");
    const p = points.find(v => v.id === val("timingRole"));
    const unit = val("timingUnit");
    try {
      const result = timingWindows(time.value, p, {
        unit,
        direction: val("timingDirection"),
        count: 2,
      });
      const label = value => value.replace("T", " ").replace(/:00\.000$/, "");
      const line = (name, branches, periods) =>
        `<div class="when-group"><b>${name} · ${text(branches)}</b>${periods.map(z => `<div class="when-period"><strong>${text(z.pillar)}${z.current ? " · 当期" : ""}<small>${text(z.trigger)}</small></strong><span>${label(z.start)} 至<br>${label(z.endExclusive)}</span></div>`).join("") || "<p>此方向已无完整区间。</p>"}</div>`;
      output.innerHTML = `<p>${text(p.role)}取${text(p.palace)}宫。问事当期为${result.current.pillar}${{ year: "年", month: "月", day: "日", hour: "时" }[unit]}，两组各列最近两段，包含符合条件的当期。</p>
      <div class="when-analysis">${result.analysis.map(note => `<p>${text(note)}</p>`).join("")}</div>
      ${line("本宫填实", p.fill, result.fill)}${line("对宫冲动", p.opposite, result.opposite)}
      ${result.overlaps.length ? `<div class="when-group when-overlap"><b>月日同支对照</b>${result.overlaps.map(z => `<div class="when-period"><strong>${text(z.month)}月 · ${text(z.day)}日${z.current ? " · 当期" : ""}</strong><span>${label(z.start)} 至<br>${label(z.endExclusive)}</span></div>`).join("")}</div>` : ""}
      ${result.warning ? messages([result.warning]) : ""}
      <small>北京时间，含起点、不含终点。${{ year: "立春换年。", month: "按交节时刻换月。", day: "阴盘按子初提前五分钟，22:55 换日。", hour: "阴盘提前五分钟交时，子时从 22:55 到次日 00:55。" }[unit]}这些是历法推算的候选时段。冲、填提示事情可能有动静，不代表一定成事。</small>`;
    } catch (e) {
      output.textContent = e.message;
    }
  }
  $("#timingForm").onchange = update;
  update();
}

function ask() {
  const solo = val("relation") === "solo";
  const present = solo || $("input[name=presence]:checked").value === "here";
  const target = val("target"),
    delegate = target !== "self",
    sex = val("anchor") || undefined;
  const display = {
    industry: key === "job",
    trade: key === "goods",
    sub: key === "study",
    studyMode: key === "study",
    seat:
      key === "space" && (delegate ? val("targetHere") === "here" : present),
    anchor: delegate && target !== "spouse",
    targetHere: delegate,
  };
  for (const [id, on] of Object.entries(display))
    $("#" + id).parentNode.hidden = !on;
  $("#mode").hidden = solo;
  $("#anchorLabel span").textContent = solo
    ? "自占者性别"
    : present
      ? "来问者性别"
      : "预测师性别";
  $("#partner").hidden = key !== "love" || target === "spouse";
  if (display.anchor && !sex)
    throw Error(
      "代问亲属时，请选择" + $("#anchorLabel span").textContent + "。"
    );
  if (delegate && !val("targetHere")) throw Error("请确认所问亲属是否在场。");
  const r = consult(time.value, key, {
    present,
    partnerPresent: $("input[name=partner]:checked").value === "here",
    subject: val("sub"),
    relation: val("relation"),
    method,
    target,
    targetPresent: val("targetHere") === "here",
    industry: val("industry"),
    studyMode: val("studyMode"),
    trade: val("trade"),
    seat: val("seat"),
    clientSex: present ? sex : undefined,
    readerSex: !present || solo ? sex : undefined,
  });
  const { c, title, detail, action, positions, ref, roles, warnings } = r;
  const cards = positions
    .map(
      v =>
        '<div class="row"><b>' +
        text(v.text) +
        "</b><p>" +
        text(v.image) +
        "</p></div>"
    )
    .join("");
  rolesBar.innerHTML = renderRoles(r);
  const trace = tracePalace(c, roles.focus.stem);
  const paths =
    "<details><summary>从" +
    roles.focus.stem +
    "看前因与后续</summary><p>" +
    text(trace.explanation) +
    "</p><b>前因</b><p>" +
    trace.past.map(text).join("<br>") +
    "</p><b>后续</b><p>" +
    trace.future.map(text).join("<br>") +
    "</p>" +
    messages(trace.warnings) +
    "<small>" +
    text(trace.evidence) +
    "</small></details>";
  main.innerHTML =
    '<article><section class="lead"><small>' +
    text(topics[key][1]) +
    "</small><h2>" +
    text(title) +
    "</h2><p>" +
    text(detail) +
    '</p><p class="act"><b>下一步</b>' +
    text(action) +
    "</p></section><section><h3>判断与象意</h3><p>" +
    text(roles.explanation) +
    "</p>" +
    messages(warnings) +
    cards +
    '<div class="row"><small>取法依据　' +
    (/W[0-9]/.test(ref) ? "" : "W09 ¶") +
    text(ref) +
    "</small></div></section>" +
    (r.data.timing
      ? '<section id="timingForm"></section><details id="timing"><summary>应期对照 · 先分清问谁、问什么</summary>' +
        r.data.timing
          .map(
            t =>
              "<p><b>" +
              text(t.role) +
              " · " +
              text(t.palace) +
              "宫</b><br>本宫填实看" +
              text(t.fill) +
              "，对宫冲动看" +
              text(t.opposite) +
              "。</p>"
          )
          .join("") +
        "<p>按原宫分别查对。先确定所问的时间范围，再看年月或日时。仅凭地支不能确定过去或将来，也不能断定具体日期或结果。</p><small>W03 ¶19–21，W09 ¶3152、3518、3634–3669、3942–3961、3985–4014</small></details>"
      : "") +
    paths +
    "</article>" +
    panel(r);
  if (r.data.timing) timingPanel(r.data.timing);
  return r;
}

function explain(pan, segment) {
  const result = periodGuidance(pan, segment.readings, !!segment.earlyEntry);
  const steps = pan.method === "yinpan" ? "趋避与化解" : "行动参考";
  return `<div class="year-guidance"><strong>${text(result.verdict)}</strong><p>${text(result.reason)}</p><p><b>${steps}</b>　${text(result.action)}</p></div>`;
}
function birth() {
  const fixed = val("zone") === "fixed",
    solar = val("solar") === "true";
  $("#offset").parentNode.hidden = !fixed;
  $("#longitude").parentNode.hidden = !solar;
  if (!val("birthday") || !val("gender"))
    throw Error("请填写出生日期、时间和性别，或打开例盘。");
  if (
    (fixed && (!val("offset") || !$("#offset").checkValidity())) ||
    (solar && (!val("longitude") || !$("#longitude").checkValidity()))
  )
    throw Error("请填写对应的时差或经度。");
  const [year, month, day, hour, minute] = val("birthday")
    .split(/[-T:]/)
    .map(Number);
  const fromYear = Number(val("since"));
  if (
    !$("#birthday").checkValidity() ||
    !Number.isInteger(fromYear) ||
    fromYear < year ||
    fromYear > 2093
  )
    throw Error("请核对出生日期及流年起始年，起始年须在出生年到 2093 年之间。");
  const b = buildBaziChart({
    year,
    month,
    day,
    hour,
    minute,
    gender: val("gender"),
    trueSolarTime: solar,
    longitude: solar ? Number(val("longitude")) : undefined,
    autoChinaDst: !fixed,
    timezoneOffsetMinutes: fixed ? Number(val("offset")) : undefined,
    splitZiHour: true,
  });
  if (b.timeBasis.chinaDst?.nonexistent || b.timeBasis.chinaDst?.ambiguous)
    throw Error(
      "这个时间处在夏令时跳时或重复区间，请核实时差后选择指定 UTC 时差。"
    );
  const { pan, years } = getBirthQimenYears(
    b,
    { fromYear, toYear: fromYear + 4 },
    method
  );
  const term = atTerm(b.timeBasis.utcMs);
  const c = { ...pan, term };
  const dayN = c.locate(c.pillars[2][0]),
    hourN = c.locate(c.pillars[3][0]);
  const positions = [
    { role: "日干", n: dayN, dest: dayN },
    { role: "时干", n: hourN },
  ];
  const pattern = c.patterns.length
    ? c.patterns.join("、") +
      "。" +
      (c.patterns.some(p => p.includes("伏"))
        ? "回到本位的星或门，先核对哪些事一直没动。"
        : "") +
      (c.patterns.some(p => p.includes("反"))
        ? "落在对宫的星或门，留意反复调整。"
        : "")
    : "星和门均未整盘回到本位或对宫，结合具体宫位来看。";
  const r = { c, positions, pattern };
  const four = b.pillarNames.map(k => b.pillars[k].ganzhi);
  const basis = b.timeBasis;
  const local = basis.effectiveLocal;
  const showTime =
    [local.year, local.month, local.day].join("-") +
    " " +
    [local.hour, local.minute].map(x => String(x).padStart(2, "0")).join(":");
  const intro =
    '<section class="lead"><small>八字四柱　' +
    four.join("　") +
    "</small><h2>日干" +
    c.pillars[2][0] +
    "在" +
    c.cells[dayN].name +
    "宫</h2><p>时干" +
    c.pillars[3][0] +
    "在" +
    c.cells[hourN].name +
    "宫。按" +
    (solar ? "真太阳时" : "当地标准时") +
    " " +
    showTime +
    " 起生时盘。" +
    (basis.chinaDst?.applied ? "已校正夏令时。" : "") +
    "</p>" +
    (four.join() === c.pillars.join()
      ? ""
      : '<p class="note">八字保留早晚子时，奇门按子初换日。' +
        (method === "yinpan" ? "阴盘交时提前五分钟。" : "") +
        "两组四柱已分开列出。</p>") +
    '<p class="act">以下固定出生盘，按八字分运和流年逐段对照，不改变原来的八字评分。</p></section>';
  const rows = years
    .map(y => {
      const segments = y.segments
        .map(
          z =>
            '<div class="segment"><b>' +
            (z.monthAsLuck
              ? "未交运 · 月柱代运"
              : z.luck
                ? z.luck.ganzhi + "大运"
                : "未到大运") +
            (z.earlyEntry ? " · 提前进气" : "") +
            "</b><small>" +
            text(z.from || "年初") +
            " 至 " +
            text(z.to || "年末") +
            "</small>" +
            explain(pan, z) +
            "</div>"
        )
        .join("");
      return (
        '<section class="period"><h3>' +
        y.year +
        " 年 · " +
        y.annual +
        "</h3>" +
        (segments || "<p>所选年份超出已排大运，请调整起始年。</p>") +
        "</section>"
      );
    })
    .join("");
  main.innerHTML =
    "<article>" +
    intro +
    (method === "yinpan"
      ? '<details class="practice"><summary>拆什么、用什么补、怎样移</summary>' +
        yinPractice["zh-Hans"]
          .map(line => "<p>" + text(line) + "</p>")
          .join("") +
        "</details>"
      : "") +
    rows +
    "<small>分段按北京时间，终点为下一段开始时刻。年月以交节为界。</small></article>" +
    panel(r);
  return r;
}
const resetShift = bindShift($);
$("#election").addEventListener("toggle", () => {
  if ($("#election").open) $("#shift").open = false;
});
select("#electTopic", electionTopics);

function clearElection() {
  $("#electOutput").replaceChildren();
  $("#electError").textContent = "";
}

function electionAllowed() {
  const relation = val("relation");
  return (
    !life &&
    method === "yinpan" &&
    val("target") === "self" &&
    (relation === "solo" ||
      (relation === "ordinary" &&
        $("input[name=presence]:checked").value === "here"))
  );
}

$("#electRun").onclick = () => {
  clearElection();
  if (!electionAllowed()) return;
  try {
    const topic = val("electTopic");
    const model = electionCalendar(time.value, $("#electDays").valueAsNumber);
    $("#electOutput").innerHTML = `
      <h3 id="electCount" role="status"></h3>
      <p id="electScope"></p>
      <div id="electMatches"></div>
      <div id="electDetail" tabindex="-1" aria-live="polite"></div>`;
    // 大类下只列真正参与判定的用事，避免把空结果外推到所有签约或收款。
    const scope = model.cycles[0].board.cases
      .filter(v => v.topic === topic)
      .map(v => v.name);
    const reviewed = model.rows.flatMap(row =>
      row.periods.flatMap(p => p.reviewed.filter(v => v.topic === topic))
    );
    $("#electScope").textContent = reviewed.length
      ? "本次仅核对" +
        [...new Set([...scope, ...reviewed.map(v => v.name)])].join("、") +
        "。"
      : "本次仅核对" + scope.join("、") + "。";
    const matches = $("#electMatches"),
      detail = $("#electDetail");
    let first;
    model.rows.forEach((row, i) => {
      row.periods.forEach((period, j) => {
        for (const item of [...period.check, ...period.reviewed]) {
          if (item.topic !== topic) continue;
          const hit = document.createElement("button");
          hit.type = "button";
          hit.dataset.row = String(i);
          hit.dataset.period = String(j);
          hit.dataset.n = String(item.n);
          hit.setAttribute("aria-controls", "electDetail");
          hit.setAttribute("aria-pressed", "false");
          hit.innerHTML = electionSummary(row, period, item);
          const choose = () => {
            matches
              .querySelector('[aria-pressed="true"]')
              ?.setAttribute("aria-pressed", "false");
            hit.setAttribute("aria-pressed", "true");
            detail.innerHTML = electionView(row, period, item);
            bindScrollExport(
              detail,
              row.date +
                "-" +
                period.hour +
                "时-" +
                item.direction +
                period.board.cells[item.n].door +
                "门"
            );
          };
          hit.onclick = () => {
            choose();
            detail.focus({ preventScroll: true });
            detail.scrollIntoView({ block: "nearest" });
          };
          matches.append(hit);
          first ??= choose;
        }
      });
    });
    const count = matches.childElementCount;
    $("#electCount").textContent = count
      ? `吉时与吉方 · ${count} 项`
      : "按本次取法，暂无可推荐的吉时";
    first?.();
  } catch (error) {
    clearElection();
    $("#electError").textContent = error.message;
  }
};

function paint() {
  resetShift(null);
  clearElection();
  $("#election").hidden = !electionAllowed();
  main.classList.toggle("birth-pan", life);
  live = null;
  $("#error").textContent = "";
  main.replaceChildren();
  rolesBar.replaceChildren();
  $("#auxResult").textContent = "";
  $("#auxWho").textContent = "";
  $("#ask").hidden = life;
  $("#auxBox").hidden = life;
  $("#birth").hidden = !life;
  $("#lifeMode").setAttribute("aria-pressed", String(life));
  $("#askMode").setAttribute("aria-pressed", String(!life));
  for (const el of $("#methods .switch").children)
    el.setAttribute("aria-pressed", String(el.id === method));
  $("#why").textContent = {
    yinpan: "年支随春节，农历月日、时支四数定局，交时提前五分钟。",
    zhirun: "连续三元，芒种、大雪超九日置闰。",
    chaibu: "按实际节气和当日符头分上、中、下元。",
  }[method];
  for (const el of nav.children)
    el.setAttribute("aria-pressed", String(el.id === key));
  try {
    live = life ? birth() : ask();
    for (const el of main.querySelectorAll("[data-palace]"))
      el.onclick = () => focusCell(+el.dataset.palace);
    focusCell(live.positions[0].n);
    if (!life) auxiliary();
    if (electionAllowed()) resetShift(live.c);
  } catch (e) {
    live = null;
    main.replaceChildren();
    rolesBar.replaceChildren();
    $("#error").textContent = e.message;
  }
}
const nowBJ = () => new Date(Date.now() + 28800000).toISOString();
function now() {
  time.value = nowBJ().slice(0, 16);
  paint();
}
$("#example").onclick = () => {
  time.value = "2006-05-23T19:45";
  method = "yinpan";
  paint();
};
$("#compare").onclick = () => {
  time.value = "2023-02-04T11:45";
  paint();
};
$("#now").onclick = now;
$("#askMode").onclick = () => {
  life = false;
  paint();
};
$("#lifeMode").onclick = () => {
  life = true;
  paint();
};
function example(birthday) {
  $("#birthday").value = birthday;
  $("#gender").value = "male";
  $("#zone").value = "china";
  $("#solar").value = "clock";
  $("#since").value = "2026";
  paint();
}
$("#natalExample").onclick = () => {
  method = "yinpan";
  example("1980-12-24T23:26");
};
$("#lifeCompare").onclick = () => example("2023-02-04T11:45");
$("#clear").onclick = () => {
  for (const id of ["birthday", "gender", "longitude"]) $("#" + id).value = "";
  $("#offset").value = "480";
  $("#zone").value = "china";
  $("#solar").value = "clock";
  $("#since").value = nowBJ().slice(0, 4);
  paint();
};
$("#since").value = nowBJ().slice(0, 4);
for (const el of document.querySelectorAll("input,select"))
  el.oninput = () => {
    if (el.closest("#shift")) return;
    if (el.closest("#election")) return clearElection();
    if (el.closest("#dictionary")) return dictionary();
    if (el.closest("#auxBox")) {
      if (el.id === "kind") $("#auxVal").value = "";
      return auxiliary();
    }
    if (el.id === "target") $("#targetHere").value = "";
    if (["target", "relation"].includes(el.id)) $("#auxVal").value = "";
    if (
      ["target", "relation", "targetHere"].includes(el.id) ||
      el.name === "presence"
    ) {
      $("#seat").value = "";
      $("#auxSeat").value = "";
    }
    if (el.name === "presence" || el.id === "relation") $("#anchor").value = "";
    paint();
  };
dictionary();
now();
