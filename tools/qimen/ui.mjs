import { financeSectors } from "../../shared/bazi/yinBusiness.ts";
import { electionComparison, launchReview } from "./electionComparison.mjs";
import { renovationCalendar, renovationScope } from "./renovation.mjs";
import { bindStudyDeparture } from "./studyDeparture.mjs";
import { cooperationExample } from "./cooperationCase.mjs";
import { companyExample, competitionExample } from "./companyCase.mjs";
import { openProjectPanel, projectPanel } from "./projectTiming.mjs";
import { projectExample } from "./projectCase.mjs";
import { paymentPanel } from "./paymentRecord.mjs";
import { disputeReview, showDispute } from "./disputeReview.mjs";
import { bindTransfer } from "./transferReview.mjs";
import { beforeVoidClash } from "./voidPractice.mjs";
import { appendVoidExample } from "./voidExample.mjs";
import { environmentView, bindEnvironment } from "./periodEnvironment.mjs";
import { jobReview } from "./jobReview.mjs";
import { bindShipment } from "./shipmentReview.mjs";
import { appendPressure } from "./pressureReview.mjs";
import { renRemoval, pairedReview, stemRoles } from "./tombReview.mjs";
import { bindInvestmentReview } from "./investmentReview.mjs";
import { bindFamilyReview } from "./familyView.mjs";
import { firstEntryTrial, sameBirthPillars } from "./sameBirthPillars.mjs";
import {
  rankOpportunity,
  rankOpportunityView,
  rankSlotView,
  rankSourceNote,
  rankTermView,
  whenRankStarts,
} from "./rankReview.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { bindOpeningReview, openOpeningMonth } from "./openingView.mjs";
import { bindPeriodBoards } from "./periodBoards.mjs";
import { bindLoanReview } from "./loanReview.mjs";
import { monthSignals } from "./monthResponse.mjs";
import { bindCashReview } from "./cashReviewView.mjs";
import { periodJoint, jointHeading, jointView } from "./periodJoint.mjs";
import { birthTiming, birthTimingView, periodHeading } from "./birthTiming.mjs";
import { hiddenRepeatNote } from "./patternReview.mjs";
import { bindPatternBook, palaceNames } from "./patternView.mjs";
import { bindPastCalendar } from "./pastCalendar.mjs";
import { bindCalendarReview } from "./calendarView.mjs";
import { pairedStyle } from "./electionScroll.mjs";
import { activityLabel, chosenDirections } from "./electionItems.mjs";
import { guideTimes, guideTable } from "./guideTimes.mjs";
import {
  bindScrollExport,
  printScrollBook,
  printGuideTimes,
} from "./scrollExport.mjs";
import {
  faceCss,
  faceLines,
  stemMark,
  edgeLabels,
  horseLabel,
  compass,
} from "../../shared/qimenFace.ts";
import { coloredStems } from "../../shared/qimenInk.ts";
import { punishedStems } from "../../shared/bazi/yinMarks.ts";
import { punishmentPractice, yinPractice } from "../../shared/qimenPractice.ts";
import { siteNotes } from "./siteNotes.mjs";
import { bindElectedPlan } from "./layoutPlan.mjs";
import { bindManual } from "./manualView.mjs";
import { practiceSources } from "./practiceSources.mjs";
import { bindShift } from "./shiftView.mjs";
import { layoutActionAvailable } from "./siteLayoutView.mjs";
import {
  electionCalendar,
  electionMonth,
  electionTopics,
  projectTopics,
  periodEnd,
} from "./election.mjs";
import {
  coloredSymbol,
  electionSummary,
  electionView,
} from "./electionView.mjs";
import { timingWindows, rankSchedule, loveSchedule } from "./timing.mjs";
import {
  consult,
  topics,
  studySubjects,
  subjectName,
  canAskPeerFriend,
  healthSubjects,
  industries,
  trades,
  moneyModes,
  sportRoles,
  canChooseSportRole,
  canNameHouseholder,
  studyModes,
} from "./read.mjs";
import { friendWording, friendPresent } from "./seatCases.mjs";
import {
  locateAux,
  tracePalace,
  peerFriends,
  seats,
  seatLabels,
} from "./relatives.mjs";
import { branchReview, inspectPalace, symbols } from "./symbols.mjs";
import { qimenMethods, qimenLabels } from "./chart.mjs";
import { chartWithLuckReserve } from "../../shared/bazi/luckCoverage.ts";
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
// 复点当前题目、排法或问事盘时保留选印、开局时间和现场记录。切换仍由 paint 重置。
function sameQuestion() {
  return !life && live?.c?.time === time.value && live.c.method === method;
}
const partnerHere = $("input[name=partner][value=here]");
let partnerFromHousehold = false;
for (const k of Object.keys(topics))
  button(nav, k, topics[k][0], () => {
    $("#election").open = false;
    if (k === key && sameQuestion()) return;
    // 上门主事者已明确夫妻均在场。仅改问感情时带入，之后可手动选择伴侣离场。
    if (
      k === "love" &&
      key !== k &&
      val("target") === "self" &&
      val("householder") &&
      !partnerHere.checked
    ) {
      partnerHere.checked = true;
      partnerFromHousehold = true;
    }
    key = k;
    paint();
  });
button(nav, "dispute", "诉讼复盘", () => {
  if (key !== "dispute") $("#otherHere").value = "";
  $("#election").open = false;
  key = "dispute";
  paint();
});
for (const m of qimenMethods)
  button($("#methods .switch"), m, qimenLabels[m], () => {
    if (m === method && sameQuestion()) return;
    method = m;
    paint();
  });
const sameKeys = list => Object.fromEntries(list.map(name => [name, name]));
select("#sub", sameKeys(Object.keys(studySubjects)));
select("#industry", industries);
select("#financeSector", financeSectors);
select("#studyMode", studyModes);
select("#trade", trades);
select("#moneyMode", moneyModes);
select("#sportRole", sportRoles);
select("#relation", {
  ordinary: "一般来问者",
  solo: "预测师自占",
  junior: "来问者是晚辈",
  senior: "来问者是长辈",
  peer: "同辈熟人",
});
select("#target", { ...subjectName, self: "本人" });
const friendMode = friendWording(false);
friendMode.id = "friendMode";
$("#friendQuestion").append(friendMode);
function syncFriendOptions() {
  const allowed = !life && canAskPeerFriend(key, val("relation"));
  const picker = $("#target");
  if (!allowed && Object.hasOwn(peerFriends, picker.value)) {
    picker.value = "self";
    clearPersonInputs();
    $("#targetHere").value = "";
  }
  for (const [id, label] of Object.entries(peerFriends)) {
    const option = picker.querySelector('option[value="' + id + '"]');
    if (allowed && !option) picker.add(new Option(label, id));
    if (!allowed) option?.remove();
  }
  if (!Object.hasOwn(peerFriends, picker.value)) friendMode.value = "about";
}
select("#kind", {
  year: "出生年命",
  seat: "现场座位",
  number: "报数",
  index: "多人编号",
});
for (const selector of ["#seat", "#auxSeat"])
  select(selector, {
    "": "请选择可见座位",
    fixed: "只有一个固定座位",
    ...sameKeys(Object.keys(seats)),
  });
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
  const sources = $("#gengSources");
  sources.hidden = !matches.some(s => s.name === "庚");
  if (sources.hidden) sources.open = false;
  $("#count").textContent = matches.length + " / " + symbols.length + " 条";
  $("#symbolList").innerHTML = matches.length
    ? symbolRows(matches)
    : "没有匹配项，请换一个关键词。";
}
let clearOpeningChoices;
function auxiliary() {
  const kind = val("kind"),
    seat = kind === "seat";
  const selfReading = val("relation") === "solo" && val("target") === "self";
  $("#auxSeat").hidden = !seat || selfReading;
  $("#auxValueLabel").hidden = seat;
  $("#auxValueLabel span").textContent =
    kind === "year"
      ? "出生年干或干支"
      : kind === "index"
        ? "名单编号"
        : "两位以内的数字";
  $("#auxVal").placeholder = kind === "year" ? "戊午" : "示例 3";
  const value = seat ? val("auxSeat") : val("auxVal");
  const r = $("#auxResult"),
    openingWarning = $("#openingYearWarning");
  r.textContent = "";
  $("#seatWarning")?.remove();
  if (openingWarning) {
    openingWarning.hidden = true;
    openingWarning.textContent = "";
  }
  if (!live) return;
  const person = live.roles.focus;
  $("#auxWho").textContent =
    "辅助定位对象为" +
    person.label +
    "。" +
    (kind === "index"
      ? "多人不在场且年命不详时，可按名单从一开始编号，只填序号（W09 ¶1994）。"
      : "");
  if (kind === "index" && person.present) {
    r.textContent = person.label + "在场，不按名单编号定位。可改用年命等线索。";
    return;
  }
  if (seat && selfReading) {
    r.textContent = "自占本人以自己为参照，不能用相对座位定位自己。";
    return;
  }
  if (seat && !person.present) {
    r.textContent =
      person.label + "不在场，不能用现场座位定位，请改用年命等线索。";
    return;
  }
  if (!value) return;
  try {
    const x = locateAux(live.c, { kind, value });
    r.textContent = x.explanation + " " + (x.evidence || "");
    // 辅助座位可独立对照。只提示差异，避免重排主盘或改变已选的取期尺度。
    if (
      seat &&
      key === "space" &&
      live.data.seat &&
      x.n &&
      live.data.seat !== x.n
    ) {
      const note = document.createElement("p");
      note.id = "seatWarning";
      note.className = "warn";
      note.textContent =
        `方位页选了${val("seat")}方，辅助定位选了${value}方。请核对同一人相对预测师的座位。` +
        (live.data.timing
          ? `应期仍按${val("seat")}方的${live.c.cells[live.data.seat].name}宫计算。`
          : "");
      main.querySelector(".lead").append(note);
      r.append(document.createElement("br"), note.textContent);
    }
    // 辅助定位可只填年干。开业另核年支（W27 ¶1858），只提示差异，不代填。
    if (kind === "year" && openingWarning && live.data.target === "self") {
      const opening = val("openingYear"),
        given = value.trim();
      if (opening && !opening.startsWith(given)) {
        const field = opening[0] === given[0] ? "年支" : "年干";
        const note =
          "本人开业与辅助定位的出生" +
          field +
          "不一致，请核对。两处仍按各自输入显示。";
        openingWarning.textContent = note;
        openingWarning.hidden = false;
        clearOpeningChoices?.();
        r.append(document.createElement("br"), note);
      }
    }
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
// 再空只核一次。伏吟转入见空，不能倒推原宫也是空亡。
function routeStop(me) {
  if (me.dest === me.n || !me.cell.void) return "";
  return me.base.void
    ? "转入宫也空，到此为止。"
    : "原宫不空，参看宫在原图标空，只转一次，原宫仍按不空看。";
}
function routeLine(me, who) {
  const link = (n, name, kind) => {
    const label = name + "宫";
    return `<button type="button" data-route-palace="${n}" aria-controls="palaceInfo" aria-label="${text(who + " · " + kind + " · " + label)}">${text(label)}</button>`;
  };
  const origin = link(me.n, me.base.name, "原宫");
  if (!me.reason) return origin + "未逢空亡，直接看原宫。";
  const why =
    me.reason === "空亡"
      ? "逢空，按" + me.method + "参看"
      : "未逢空亡，按" + me.method + "参看";
  return (
    why +
    "，" +
    origin +
    " → " +
    link(me.dest, me.cell.name, me.method + "参看") +
    "，原宫信息保留。" +
    routeStop(me)
  );
}
function renderRoles({ roles, positions }) {
  const { mode, client, reader, focus } = roles;
  const who = focus.label;
  const home = roles.household;
  const clientLabel = home
    ? home.principal + "主事"
    : who === "求测人"
      ? "求测人"
      : "来问者";
  const intro =
    (home
      ? home.speaker +
        "代开口，" +
        home.principal +
        "主事，问" +
        home.subject +
        "。本人亲问的专例另查。"
      : "") +
    (who === "求测人" || (home && home.principal === who)
      ? ""
      : text(focus.explanation));
  return (
    person("clientRole", clientLabel, client) +
    person("readerRole", "预测师", reader) +
    '<div class="route"><b>' +
    mode +
    " · " +
    who +
    (focus.present ? "在场" : "不在场") +
    "</b><small>" +
    intro +
    '</small><small data-route="focus">' +
    who +
    "（" +
    focus.stem +
    "）" +
    routeLine(positions[0], who) +
    "</small>" +
    (roles.clientRoute
      ? '<small data-route="client">' +
        clientLabel +
        (roles.clientRoute.present ? "在场" : "不在场") +
        "（" +
        client.stem +
        "）" +
        routeLine(roles.clientRoute, clientLabel) +
        "</small>"
      : "") +
    (client.n === reader.n
      ? "<small>" +
        clientLabel +
        "与预测师双方原宫相同，各按自己的身份取用。</small>"
      : "") +
    "</div>"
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
  // 盘面左寄右主，辅助名称按天地主干、寄干分别读，避免把寄干配成主格。
  const yin = c.method === "yinpan";
  const chief = yin && n === c.chief;
  const stem = g => g + (yin ? stemMark(x, g) : "");
  const plane = pair =>
    "主干" + stem(pair[0]) + (pair[1] ? "，寄干" + stem(pair[1]) : "");
  const name = [
    x.name + "宫",
    compass[n],
    x.god,
    chief && stemMark(x, "甲") && "甲入墓",
    chief && "天禽",
    x.void && "空亡",
    "天" + x.star,
    "天盘" + plane(x.sky),
    x.door + "门",
    x.pressure && "门迫",
    "地盘" + plane(x.ground),
    ...labels,
    reader && "预测师",
    ref && roles.focus.label + "转入",
  ]
    .filter(Boolean)
    .join("，");
  return `<button aria-label="${text(name)}" class="cell ${tag}" data-slot="${n}" data-palace="${n}" aria-controls="palaceInfo">
    ${faceLines(x, chief, text, { yin })}
    <span class="qf-note">${labels.length ? "<em>" + labels.map(text).join(" · ") + "</em>" : ""}${reader}${ref}
</span>
    </button>`;
}
function punishmentSteps(cell, stem) {
  const { n, name } = cell;
  const limit = life
    ? "如需现场布局，须到实际场所另起问事盘。"
    : !live.roles.present
      ? "遥测只讨论拆或补。移须到实际场所另起问事盘。"
      : "";
  const steps = punishmentPractice(n, stem);
  const panel = document.createElement("details");
  panel.dataset.punishment = stem;
  panel.innerHTML = `<summary>${text(name)}宫${text(stem)}击刑 · 先拆，复核后再定</summary>
    <p>${text(beforeVoidClash(cell))}${steps.check}</p>
    <label>现场核对<select >
    <option value="">尚未核对</option><option value="absent">没有找到对应物</option>
    <option value="remove">确认有对应物，尚未拆</option>
    <option value="clear">已拆干净</option><option value="add">已拆过，仍拆不干净</option>
    </select></label><p aria-live="polite"></p><small>${limit || steps.move}</small>`;
  // W09 ¶3036–3037、W27 ¶228 的电器取象随事而异。
  if (n === 4 && stem === "壬")
    steps.absent +=
      "冰箱可按厚重取戊，不能仅凭制冷认定为壬。保留原位，无须添物。饮料取癸，不计入壬击刑；瓶装清水另核。";
  const status = panel.querySelector("select");
  status.oninput = () => {
    const result = panel.querySelector("[aria-live]");
    result.textContent = ["absent", "remove", "clear", "add"].includes(
      status.value
    )
      ? steps[status.value]
      : "";
  };
  return panel;
}
function appendBranchReview(host, c, n) {
  const pair = branchReview(c, n);
  if (!pair) return;
  const panel = document.createElement("details");
  panel.className = "branch-pair";
  panel.innerHTML =
    "<summary>本宫与对宫 · 时支冲合</summary>" +
    pair.rows.map(s => "<p>" + text(s) + "</p>").join("") +
    "<small>W09 第524–527、917、1030–1032段。冲合关系只供原盘对照。</small>";
  const jump = document.createElement("button");
  jump.type = "button";
  jump.textContent = "核对对宫 · " + c.cells[pair.opposite].name + "宫";
  jump.onclick = () => {
    if (!panel.isConnected || live?.c !== c) return;
    focusCell(pair.opposite);
    main.querySelector('[data-palace="' + pair.opposite + '"]').focus();
  };
  panel.append(jump);
  host.append(panel);
}
function focusCell(n) {
  // 即使同宫，直接点主盘或回看另一角色也不再表示选中原来的年月行。
  main
    .querySelector("#studyResult [aria-current=true]")
    ?.removeAttribute("aria-current");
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
    palaceNames(c, n, text, life ? "生时原盘" : "问事原盘") +
    (card.symbols.length
      ? "<details><summary>本宫象意 · " +
        card.symbols.length +
        " 条</summary>" +
        symbolRows(card.symbols) +
        "</details>"
      : "");
  if (
    !life &&
    key !== "health" &&
    c.method === "yinpan" &&
    c.purpose === "question"
  ) {
    appendBranchReview($("#palaceInfo"), c, n);
    appendPressure($("#palaceInfo"), cell);
  }
  if (c.method === "yinpan" && (life || key !== "health")) {
    appendVoidExample($("#palaceInfo"), c, n);
    for (const stem of punishedStems(n, cell)) {
      const context = life ? stemRoles(live.birthChart, c, n, stem) : "";
      const removal =
        n === 4 && stem === "壬" && !pairedReview(c, n) ? renRemoval : "";
      if (context || removal) {
        const note = document.createElement("p");
        note.textContent = context + removal;
        $("#palaceInfo").append(note);
      }
      $("#palaceInfo").append(punishmentSteps(cell, stem));
    }
  }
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
  const repeat = hiddenRepeatNote(c);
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
    "</p>" +
    (repeat
      ? "<p data-hidden-repeat><strong>暗干伏吟。</strong>" +
        text(repeat) +
        "</p>"
      : "") +
    '</div><div id="palaceInfo" aria-live="polite"></div></aside>'
  );
}
// 合表按时段合并，同一时段中每个角色的冲填仍要分别计数。
function scheduleLimit(slots, points, c, count) {
  const scope = "已到历法边界，仅列出 1901 至 2099 年内的完整区间。";
  if (!slots.length) return scope + "此方向没有完整的冲填候选。";
  const hits = slots.flatMap(slot => slot.roles);
  const limited = [];
  for (const p of points) {
    const rows = hits.filter(row => row.point === p);
    const fill = rows.filter(row => row.action === "填实").length;
    const opposite = rows.length - fill;
    if (fill === count && opposite === count) continue;
    const name = p.role.split("（")[0];
    const action = c.cells[p.n].void ? "冲实" : "冲动";
    limited.push(
      rows.length
        ? `${name}填实 ${fill} 段，${action} ${opposite} 段。`
        : name + "没有完整的冲填候选。"
    );
  }
  return limited.length ? scope + limited.join("") : "";
}
// 资金和来问者可能同为戊。代问时只读资金自身的参看记录。
function moneyGuide({ positions, roles }, p, marks) {
  const cash = positions.find(
    v => v.role === "资金（戊）" && v.n === p.n && v.stem === p.stem
  );
  const owner = roles.focus;
  if (!cash || cash.present !== owner.present || cash.base.door !== "生")
    throw Error("请重新核对资金与生门的原宫及当事人在场情况。");
  const capital = cash.base.sky[0] === "戊" ? "天盘戊" : "天盘寄戊";
  marks.push([p.n, capital + "与生门", 5]);
  if (cash.reason) marks.push([cash.dest, "资金" + cash.method + "参看", 3]);
  const note = document.createElement("p");
  note.dataset.moneyRoute = "";
  const who = owner.label === "求测人" ? "本人" : owner.label;
  const path = cash.reason
    ? "资金按" +
      cash.method +
      "参看" +
      cash.cell.name +
      "宫。" +
      routeStop(cash)
    : "";
  note.textContent =
    roles.mode +
    " · " +
    who +
    (owner.present ? "在场。" : "不在场。") +
    path +
    "点图例回看问事盘，冲填只取" +
    p.palace +
    "宫。";
  return note;
}

// 代问时经营者可能已换干。只用本次产品的取用记录，不借人物的参看宫。
function goodsGuide({ positions, roles }, p, marks) {
  const goods = positions.find(
    v => v.role === p.role && v.n === p.n && v.stem === p.stem
  );
  const owner = roles.focus;
  if (!goods || goods.present !== owner.present)
    throw Error("请重新核对本次单项产品和经营者的在场情况。");
  marks.push([owner.n, "经营者" + owner.stem + "原宫", 4]);
  if (goods.reason) marks.push([goods.dest, goods.method + "参看", 3]);
  const note = document.createElement("p");
  note.dataset.goodsRoute = "";
  const who = owner.label === "求测人" ? "本人" : owner.label;
  const path = goods.reason
    ? `按${goods.method}参看${goods.cell.name}宫。${routeStop(goods)}`
    : "";
  note.textContent =
    `${roles.mode} · 经营者（${who}）${owner.present ? "在场" : "不在场"}。` +
    `产品取时干${p.stem}${p.stem === "甲" ? "随值符" : ""}，原在${p.palace}宫。${path}` +
    `冲填和第一批货都从${p.palace}宫看。后续批次另按地盘干翻宫。`;
  return note;
}

// W09 ¶2038、2796，W-V31 15:18–15:38。双方各按在场情况参看，仍回各自原宫取期。
function loveGuide(positions, points, marks) {
  const guide = document.createElement("div");
  guide.dataset.loveRoute = "";
  const write = value => {
    const line = document.createElement("p");
    line.textContent = value;
    guide.append(line);
  };
  // 图例按首次出现的宫位着色。先标两处原宫，避免一方的参看宫遮住另一方的原宫。
  for (const p of points)
    marks.push([
      p.n,
      p.role.split("（")[0] + p.stem + "原宫",
      p.kind === "self" ? 5 : 4,
    ]);
  const paths = points.map(p => {
    const pos = positions.find(
      v => v.role === p.role && v.n === p.n && v.stem === p.stem
    );
    if (!pos) throw Error("请重新核对双方的取期对象。");
    const name = p.role.split("（")[0];
    if (pos.reason) marks.push([pos.dest, name + pos.method + "参看", 3]);
    const route = pos.reason
      ? "，按" + pos.method + "参看" + pos.cell.name + "宫。" + routeStop(pos)
      : "，直接看原宫。";
    write(
      name +
        (pos.present ? "在场" : "不在场") +
        "，取" +
        p.stem +
        (p.stem === "甲" ? "随值符" : "") +
        "，原在" +
        p.palace +
        "宫" +
        route
    );
    return pos;
  });
  const [a, b] = paths;
  if (!b) {
    if (a.reason) write("冲填仍看" + a.base.name + "宫，参看宫不另取期。");
  } else if (a.n === b.n) {
    write(
      "两人原在同一宫，" +
        (a.dest !== b.dest ? "虽分开参看，" : "") +
        "冲填只算一组。"
    );
  } else if (a.dest === b.dest) {
    write("两人原宫不同，转后同看" + a.cell.name + "宫，冲填仍分看各自原宫。");
  }
  return guide;
}

// 多人升迁可同干同宫，按角色回查本次参看路径。岗位或上级不另推是否在场。
function rankGuide({ positions, roles }, p, marks) {
  const pos = positions.find(
    v => v.role === p.role && v.stem === p.stem && v.n === p.n
  );
  if (!pos) throw Error("请重新核对本次升迁的取期对象。");
  const name = p.role.split("（")[0];
  marks.push([p.n, name + p.stem + "原宫", 5]);
  if (pos.reason) marks.push([pos.dest, name + pos.method + "参看", 3]);
  const note = document.createElement("p");
  note.dataset.rankRoute = "";
  const who = roles.focus.label === "求测人" ? "本人" : roles.focus.label;
  const path = pos.reason
    ? `按${pos.method}参看${pos.cell.name}宫。${routeStop(pos)}`
    : "";
  note.textContent = `${roles.mode} · ${who}${roles.focus.present ? "在场" : "不在场"}。${path}${name}的冲填看原宫${p.palace}。`;
  return note;
}

// 岗位只在本图对照。子女按时干换取后，仍以原时干定位岗位。
function workGuide({ c, positions }, p, marks) {
  const me = positions[0];
  if (p.n !== me.n || p.stem !== me.stem || p.role !== me.role)
    throw Error("请重新核对本次问事的当事人。");
  const name = p.role.split("（")[0];
  const hour = c.pillars[3][0];
  const post = c.locate(hour);
  marks.push([p.n, name + p.stem + "原宫", 5], [post, "岗位时干" + hour, 4]);
  if (me.reason) marks.push([me.dest, name + me.method + "参看", 3]);
  const note = document.createElement("p");
  note.dataset.workRoute = "";
  const path = me.reason
    ? "，按" + me.method + "参看" + me.cell.name + "宫。" + routeStop(me)
    : "。";
  const link =
    p.stem === hour ? "人岗同干。" : post === p.n ? "人岗异干同宫。" : "";
  note.textContent =
    name +
    (me.present ? "在场" : "不在场") +
    "，取" +
    p.stem +
    (p.stem === "甲" ? "随值符" : "") +
    "，原在" +
    p.palace +
    "宫" +
    path +
    "岗位看时干" +
    hour +
    (hour === "甲" ? "随值符" : "") +
    "，在" +
    c.cells[post].name +
    "宫。" +
    link +
    "本次只按" +
    name +
    "原宫取期。";
  return note;
}

function selectedTiming(points) {
  const role = $("#timingRole");
  return role ? points.find(p => p.id === role.value) : points[0];
}

// 同一人到场或离场只保留查询条件。候选和参看宫必须按本次取用重算。
function attendanceQuery() {
  const points = live?.data?.timing;
  if (!points || !sameQuestion() || !$("#timingDirection")) return;
  const point = selectedTiming(points);
  if (!point) return;
  return {
    target: live.data.target,
    principal: live.roles.household?.principal,
    point,
    unit: $("#timingUnit")?.value,
    direction: val("timingDirection"),
  };
}

let rankWatch;
function timingPanel(r, focus, query) {
  const {
    c,
    data: { timing: points },
  } = r;
  const count = 2;
  // 窄屏选项只列对象和原宫。合干、换干等完整取用依据保留在结果首行。
  const job = points[0].topic === "job",
    money = points[0].topic === "money";
  const selectors = job
    ? ""
    : `
  <label>取期对象<select id="timingRole">${points.map(p => `<option value="${p.id}">${text(p.role.split("（")[0])} · ${text(p.palace)}宫</option>`).join("")}</select></label>
  <label>时间尺度<select id="timingUnit"><option value="month">节月</option><option value="year">流年</option><option value="day">日</option><option value="hour">时辰</option></select></label>`;
  const controls = `<h3>${points[0].kind === "seat" ? "面测应期 · 座位宫冲填" : job ? "求职应期 · 节月" : money ? "财运应期 · 资金动向" : "应期候选 · 先定对象与时间范围"}</h3><div class="when-pick">${selectors}
  <label>方向<select id="timingDirection"><option value="future">往后看</option><option value="past">往前查</option></select></label></div><div id="timingResult" aria-live="polite"></div>`;
  const form = $("#timingForm");
  form.innerHTML = controls;
  if (
    query &&
    query.target === r.data.target &&
    query.principal === r.roles.household?.principal
  ) {
    const old = query.point;
    const match = points.find(
      p =>
        p.topic === old.topic &&
        p.kind === old.kind &&
        p.role === old.role &&
        p.stem === old.stem &&
        p.n === old.n
    );
    if (match) {
      if (!job) {
        $("#timingRole").value = match.id;
        $("#timingUnit").value = query.unit;
      }
      $("#timingDirection").value = query.direction;
    }
  }
  function update() {
    // 换题或换人会替换整个表单。即使问时相同，旧表单也不能回写新盘。
    if (!form.isConnected) return;
    rankWatch?.abort();
    rankWatch = points[0].topic === "rank" ? new AbortController() : undefined;
    const signal = rankWatch?.signal;
    const output = form.querySelector("#timingResult");
    const p = selectedTiming(points);
    const unit = job ? "month" : val("timingUnit");
    try {
      if (p && live?.c === c) focusCell(p.n);
      const result = timingWindows(time.value, p, {
        unit,
        direction: val("timingDirection"),
        count,
      });
      const label = value => value.replace("T", " ").replace(/:00\.000$/, "");
      const clash = result.hourClash;
      const clashLabel = pillar =>
        clash && pillar[1] === clash.branch
          ? clash.branch + "冲原问" + clash.hour + "时"
          : "";
      const singleRank = p.topic === "rank" && points.length === 1;
      const unitLabel = { year: "年", month: "月", day: "日", hour: "时" }[
        unit
      ];
      const period = (z, target) => {
        const title = z.month ? z.month + "月 · " + z.day + "日" : z.pillar;
        const name = target.role.split("（")[0];
        // 月日同支交集保留月柱和日柱，两者支相同，只标一次。
        const match = clashLabel(z.pillar ?? z.month);
        return `<button type="button" class="when-period"${singleRank ? ' data-rank-start="' + text(z.start) + '"' : ""} data-return="${target.n}" data-return-role="${target.id}" aria-controls="palaceInfo"><strong>${text(title)}${z.current ? " · 当期" : ""}${z.trigger ? "<small>" + text(z.trigger) + "</small>" : ""}${match ? "<small data-clash>" + text(match) + "</small>" : ""}${z.source ? "<small data-year-source>" + text(z.source) + "</small>" : ""}</strong><span>${label(z.start)} 至<br>${label(z.endExclusive)}</span><em>回看${text(name)}原宫 · ${text(target.palace)}宫</em></button>`;
      };
      // 两人对照可从任一角色打开。按年支冲到谁的原宫回查，不回到转入宫。
      const contrast = z =>
        points.find(v => v.opposite.split("、").includes(z.pillar[1]));
      const line = (name, branches, periods, target = () => p) =>
        `<div class="when-group"><b>${name} · ${text(branches)}</b>${periods.map(z => period(z, target(z))).join("") || "<p>此方向已无完整区间。</p>"}</div>`;
      output.innerHTML = `<p>${text(p.role)}取${text(p.palace)}宫。问事当期为${result.current.pillar}${unitLabel}，若符合条件，前后查到的是同一整段。冲、填各从问时由近到远，最多列两段。</p>
      ${clash ? "<p data-hour-clash>" + text(clash.note) + "</p>" : ""}
      <div class="when-analysis">${result.analysis.map(note => `<p>${text(note)}</p>`).join("")}</div>
      ${result.contrast?.length ? '<div class="love-years">' + line("两人流年对照", "每种情况最多列两段", result.contrast, contrast) + "</div>" : ""}
      ${line("本宫填实", p.fill, result.fill)}${line(result.oppositeLabel, p.opposite, result.opposite)}
      ${result.overlaps.length ? `<div class="when-group when-overlap"><b>月日同支对照</b>${result.overlaps.map(z => period(z, p)).join("")}</div>` : ""}
      ${result.warning ? messages([result.warning]) : ""}
      <small>北京时间，含起点、不含终点。${{ year: "立春换年。", month: "按交节时刻换月。", day: "阴盘按子初提前五分钟，22:55 换日。", hour: "阴盘提前五分钟交时，子时从 22:55 到次日 00:55。" }[unit]}这些是历法推算的候选时段。冲、填提示事情可能有动静，不代表一定成事。</small>`;
      // 标的是问事原宫。候选年月、日时与转宫均不替换此盘。
      const product = p.kind === "goods";
      const love = p.topic === "love";
      const marks = [
        [p.n, (product ? "时干" + p.stem + " · " : "") + "填实 " + p.fill, 5],
        [10 - p.n, result.oppositeLabel + " " + p.opposite, 2],
      ];
      const personalWork = singleRank || job;
      if (personalWork) output.prepend(workGuide(r, p, marks));
      else if (p.topic === "rank") output.prepend(rankGuide(r, p, marks));
      if (money) output.prepend(moneyGuide(r, p, marks));
      if (product) output.prepend(goodsGuide(r, p, marks));
      if (love) output.prepend(loveGuide(r.positions, [p], marks));
      output.prepend(
        reviewBoard(
          c,
          p.role.split("（")[0] + " · 问事原盘",
          marks,
          p.kind === "seat" ? { focus, directions: seatLabels } : { focus }
        )
      );
      if (job)
        output
          .querySelector(".when-analysis")
          .before(jobReview(c.time, p, result, clashLabel));
      if (p.kind === "seat") {
        const note = document.createElement("p");
        note.textContent =
          "图上方是预测师正前方。点图例回看座位和对宫，不代表现场罗盘方向。";
        output.prepend(note);
      }
      if (result.variant) {
        const variant = document.createElement("details");
        variant.className =
          p.topic === "job" ? "job-variant rank-term" : "rank-variant";
        const title = document.createElement("summary");
        title.textContent =
          p.topic === "job"
            ? "原书核对 · 离职、求职与原定期限"
            : "原书异文 · 乾宫己加戊";
        const note = document.createElement("p");
        note.textContent = result.variant;
        variant.append(title, note);
        output.append(variant);
      }
      if (p.topic === "rank") {
        const example = rankOpportunity(c, p, {
          unit,
          direction: result.direction,
        });
        if (example) output.append(rankOpportunityView(c, example, focus));
      }
      // 只有一名当事人时没有合表，直接在已开始的候选下核对工作与职级。
      if (singleRank) {
        const query = { anchor: p, unit, direction: result.direction, count };
        const slots = rankSchedule(c.time, p, query);
        for (const button of output.querySelectorAll("[data-rank-start]")) {
          const slot = slots.find(s => s.start === button.dataset.rankStart);
          if (!slot || slot.roles.length !== 1 || slot.roles[0].point !== p)
            throw Error("请重新核对本次升迁时段。");
          whenRankStarts(slot, signal, () => {
            if (button.isConnected)
              button.after(
                rankSlotView(
                  c,
                  slot,
                  slot.pillar + unitLabel,
                  query,
                  focus,
                  signal
                )
              );
          });
        }
      }
      if ((p.topic === "rank" || love) && points.length > 1) {
        const compare = document.createElement("details");
        compare.className = love ? "love-schedule" : "rank-schedule";
        const heading = document.createElement("summary");
        heading.textContent = love
          ? "感情 · 按时间对照双方原宫"
          : "升迁 · 按时间合看各方动向";
        compare.append(heading);
        output.append(compare);
        const direction = val("timingDirection");
        const currentTime = time.value;
        compare.ontoggle = () => {
          if (
            !compare.open ||
            !compare.isConnected ||
            live?.c !== c ||
            compare.children.length > 1
          )
            return;
          const hint = document.createElement("p");
          hint.textContent = love
            ? "一段时间只列一次。填实、冲实与冲动各归原宫。双方原宫相同或相对，不能算两份证据。转后相对另看，不据此断定分合（W09 第3152、3163、3174段）。点图例看宫位，点时段中的人物切换取期对象。"
            : "同一时段只列一次。岗位调整、上级提名与正式任命分别核实。原例中有人获提名后仍未升职（W09 第4191段）。点图例回看原宫。切换取期对象会清空本表记录。";
          compare.append(hint);
          if (love) {
            const pairMarks = [];
            const guide = loveGuide(r.positions, points, pairMarks);
            compare.append(
              reviewBoard(c, "感情问事 · 双方原宫与参看宫", pairMarks, {
                focus,
              }),
              guide
            );
          }
          if (!love && points.some(v => v.kind === "peer")) {
            const source = rankSourceNote(c, p);
            if (source) {
              const note = document.createElement("p");
              note.className = "rank-source";
              note.textContent = source;
              compare.append(note);
            }
            compare.append(rankTermView());
          }
          const schedule = love ? loveSchedule : rankSchedule;
          const query = { unit, direction, count };
          const slots = schedule(currentTime, p, query);
          const limit = scheduleLimit(slots, points, c, count);
          if (limit) {
            const note = document.createElement("p");
            note.className = "schedule-limit";
            note.textContent = limit;
            compare.append(note);
          }
          for (const slot of slots) {
            const line = document.createElement("section");
            const title = document.createElement("b");
            title.textContent =
              slot.pillar + unitLabel + (slot.current ? " · 当期" : "");
            const range = document.createElement("small");
            range.textContent =
              label(slot.start) + " 至 " + label(slot.endExclusive);
            line.append(title, range);
            if (slot.source) {
              const source = document.createElement("small");
              source.dataset.yearSource = "";
              source.textContent = slot.source;
              line.append(source);
            }
            const match = clashLabel(slot.pillar);
            if (match) {
              const extra = document.createElement("small");
              extra.dataset.clash = "";
              extra.textContent = match;
              line.append(extra);
            }
            for (const { point: role, action } of slot.roles) {
              const item = document.createElement("button");
              item.type = "button";
              if (love) item.dataset.loveRole = role.kind;
              else item.dataset.rankRole = role.kind;
              item.textContent =
                role.role.split("（")[0] + " · " + role.palace + "宫" + action;
              item.onclick = () => {
                if (live?.c !== c || !item.isConnected || !compare.open) return;
                if (!love && role === p) return focus(role.n);
                $("#timingRole").value = role.id;
                update();
                main
                  .querySelector('.grid [data-palace="' + role.n + '"]')
                  .focus();
              };
              line.append(item);
            }
            if (!love)
              line.append(
                rankSlotView(
                  c,
                  slot,
                  title.textContent,
                  { ...query, anchor: p },
                  focus,
                  signal
                )
              );
            compare.append(line);
          }
        };
      }
      for (const button of output.querySelectorAll("button[data-return]")) {
        const target = points.find(v => v.id === button.dataset.returnRole);
        button.onclick = () => {
          if (!target || live?.c !== c || !output.contains(button)) return;
          // 两人流年可能点到另一人。原盘、取期对象和冲填说明须指向同一人。
          if (target !== p) {
            $("#timingRole").value = target.id;
            update();
          } else focusCell(target.n);
          main.querySelector('.grid [data-palace="' + target.n + '"]').focus();
        };
      }
    } catch (e) {
      rankWatch?.abort();
      output.textContent = e.message;
    }
  }
  form.onchange = update;
  update();
}

function clearPersonInputs() {
  for (const id of ["auxVal", "auxSeat", "seat", "anchor"])
    $("#" + id).value = "";
}

// 主事者因换法、离场或切换模式而失效时，不能把原来的年命、座位带给下一位。
function clearHouseholder() {
  // 仅撤回上门条件自动带入的在场值，保留原先手动核实的伴侣状态。
  if (partnerFromHousehold) {
    $("input[name=partner][value=away]").checked = true;
    partnerFromHousehold = false;
  }
  if (!val("householder")) return;
  $("#householder").value = "";
  clearPersonInputs();
}

// 近远转宫补看当下。翻宫仍从所问者的原宫起，不沿转入宫继续找。
function tracePanel(r, key) {
  const { c, roles, positions, data } = r;
  const trace = tracePalace(c, roles.focus.stem);
  const yin = c.method === "yinpan";
  const me = positions[0];
  const link = (n, label) =>
    `<button type="button" data-trace="${n}" aria-controls="palaceInfo">${text(label + c.cells[n].name + "宫")}</button>`;
  const path = past => {
    const key = past ? "past" : "future";
    if (!yin) return "<p>" + trace[key].map(text).join("<br>") + "</p>";
    const [from, to] = past ? ["天", "地"] : ["地", "天"];
    return trace.paths[key]
      .map(steps => {
        const buttons = steps.map(({ stem, n }, i) => {
          const same = (i ? steps[i - 1].n : trace.n) === n;
          return link(
            n,
            i +
              1 +
              " · " +
              from +
              stem +
              " → " +
              to +
              stem +
              (same ? "，仍在" : "，到")
          );
        });
        return '<p class="when-pick">' + buttons.join("") + "</p>";
      })
      .join("");
  };
  const historyOnly = key === "health";
  let context = "";
  if (yin) {
    context =
      "<p>本次追溯" +
      text(roles.focus.label) +
      "，原宫为" +
      text(c.cells[trace.n].name) +
      "宫。";
    // W21 ¶77 分清星、门。是否翻得出，另逐路核对同干，不把单门伏吟当成天地盘重合。
    const star = c.patterns.includes("星伏吟"),
      door = c.patterns.includes("门伏吟");
    const routes = historyOnly
      ? trace.paths.past
      : [...trace.paths.past, ...trace.paths.future];
    const fixed = routes.every(path => path[0].n === trace.n);
    if (star || door) {
      context += star
        ? door
          ? "星门全伏吟。"
          : "只有星伏吟。"
        : "只有门伏吟。";
      if (fixed)
        context +=
          (historyOnly
            ? "回查的第一步就回到"
            : "前因和后续每条路的第一步都回到") +
          text(c.cells[trace.n].name) +
          "宫，到这里就停。不能据此断成败。";
      else context += "同干能翻到别宫，按下方路径核对。";
    }
    if (me.dest !== trace.n) {
      const move = me.present ? "在场，按王氏深挖" : "不在场，按王氏飘移";
      context += text(
        roles.focus.label +
          move +
          "。" +
          me.method +
          "参看" +
          me.cell.name +
          "宫，属于转宫。" +
          routeStop(me) +
          "近远只按所问人是否在场区分，不据此分过去和未来。翻宫仍从原宫起。"
      );
    }
    if (data.transfer) context += "此处追本人，酒店转让另从正财宫追后续。";
    if (data.loan) context += "这里追问的是人的变化，借贷另查值符、值使原宫。";
    if (me.dest !== trace.n)
      context += "<br><small>W06 ¶127–140，W09 ¶2078–2081</small>";
    context +=
      '</p><p class="when-pick">' +
      link(trace.n, "原宫 · ") +
      (me.dest === trace.n ? "" : link(me.dest, me.method + "参看 · ")) +
      "</p>";
  }
  return (
    '<details id="palaceTrace"><summary>' +
    (yin ? "翻宫 · " : "") +
    "从" +
    roles.focus.stem +
    (historyOnly ? "回查既往" : yin ? "看后续" : "看前因与后续") +
    "</summary>" +
    context +
    (historyOnly
      ? "<p>仅核对既往记录，不据此判断病情或病期。从" +
        text(roles.focus.stem) +
        "原宫出发。回查从天盘找地盘同干，至多三步，同宫即停。步数不等于年月。</p>" +
        path(true)
      : yin
        ? "<p>从" +
          text(roles.focus.stem) +
          "原宫出发。看后续，从地盘找天盘同干。至多三步，同宫即停。步数不等于年月。</p>" +
          path(false) +
          '<details class="trace-past"><summary>回查前因</summary><p>从原宫天盘找地盘同干，至多三步，同宫即停。</p>' +
          path(true) +
          "</details>"
        : "<p>" +
          text(trace.explanation) +
          "</p><b>前因</b>" +
          path(true) +
          "<b>后续</b>" +
          path(false)) +
    messages(historyOnly ? trace.pastWarnings : trace.warnings) +
    "<small>" +
    text(trace.evidence) +
    "</small>" +
    (yin && !historyOnly
      ? '<details class="trace-notes"><summary>一盘多测与取用依据</summary><p>一盘多测不按提问次数翻宫。W21 ¶356 的原例以日干看本人，从婚姻改问事业时再看日干与时干。多人同场可按相对座位定位。多批货物先编号，再按次序翻宫（W09 ¶1977、3661–3664）。</p></details>'
      : "") +
    "</details>"
  );
}

function ask(query) {
  const solo = val("relation") === "solo";
  const present = solo || $("input[name=presence]:checked").value === "here";
  const target = val("target"),
    delegate = target !== "self",
    sex = val("anchor") || undefined;
  const sport = key === "sport";
  const chooseRole = canChooseSportRole(
    key,
    method,
    val("relation"),
    target,
    present
  );
  if (!chooseRole) $("#sportRole").value = "participant";
  $('#target option[value="self"]').textContent =
    sport && !solo && present && Object.hasOwn(sportRoles, val("sportRole"))
      ? "本人（" + sportRoles[val("sportRole")] + "）"
      : "本人";
  $('#relation option[value="solo"]').textContent =
    sport && !delegate ? "预测师自占（双方均未到场）" : "预测师自占";
  const friend = Object.hasOwn(peerFriends, target);
  const targetPresent = friend
    ? friendPresent(friendMode.value)
    : val("targetHere") === "here";
  const showHome = canNameHouseholder({
    method,
    present,
    relation: val("relation"),
    target,
    targetPresent,
    key,
    partnerPresent: partnerHere.checked,
  });
  if (!showHome || !val("householder")) clearHouseholder();
  $("#targetLabel").textContent = val("householder")
    ? "所问人与主事者的关系"
    : "所问人与来问者的关系";
  const display = {
    householder: showHome,
    industry: key === "job",
    trade: key === "goods",
    moneyMode: key === "money",
    sportRole: chooseRole,
    sub: key === "study" && val("studyMode") !== "abroad",
    studyMode: key === "study",
    seat:
      key === "space" &&
      (delegate ? val("targetHere") === "here" : !solo && present),
    anchor: delegate && target !== "spouse",
    targetHere: delegate && !friend,
    friendMode: friend,
  };
  for (const [id, on] of Object.entries(display))
    $("#" + id).parentNode.hidden = !on;
  $("#mode").hidden = solo;
  if (display.targetHere)
    $("#targetHereLabel").textContent =
      (val("householder")
        ? val("householder") === "wife"
          ? "丈夫"
          : "妻子"
        : subjectName[target]) + "是否在场？";
  $("#anchorLabel span").textContent = solo
    ? "自占者性别"
    : present
      ? "来问者性别"
      : "预测师性别";
  $("#partner").hidden = key !== "love" || target === "spouse";
  $("#presenceNote").hidden =
    method !== "yinpan" || !present || solo || (!delegate && key !== "love");
  $("#partner legend").textContent =
    (delegate ? healthSubjects[target] + "的" : "") + "伴侣是否在场？";
  if (display.anchor && !sex)
    throw Error(
      (friend ? "问平辈朋友时，请选择" : "代问亲属时，请选择") +
        $("#anchorLabel span").textContent +
        "。"
    );
  if (display.targetHere && !val("targetHere"))
    throw Error("请确认所问亲属是否在场。");
  const r = consult(time.value, key, {
    present,
    partnerPresent: partnerHere.checked,
    householder: val("householder"),
    subject: val("sub"),
    relation: val("relation"),
    method,
    target,
    targetPresent,
    industry: val("industry"),
    financeSector: val("financeSector"),
    studyMode: val("studyMode"),
    trade: val("trade"),
    moneyMode: val("moneyMode"),
    sportRole: val("sportRole"),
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
  const supplements = practiceSources(r, key);
  const practice = supplements.length
    ? '<details class="source-notes"><summary>实战取用补充</summary>' +
      supplements
        .map(
          v =>
            `<p data-source="${text(v.id)}">${text(v.text)}<br><small>${text(v.source)}　${text(v.reference)}</small></p>`
        )
        .join("") +
      "</details>"
    : "";
  rolesBar.innerHTML = renderRoles(r);
  const paths = tracePanel(r, key);
  main.innerHTML =
    '<article><section class="lead"><small>' +
    text(
      "transfer" in r.data || "investment" in r.data || "repayment" in r.data
        ? "问事时间 " +
            c.time.replace("T", " ") +
            (r.data.investment ? " · 资本看天盘戊，利润看生门。" : "")
        : r.data.loanMode
          ? "问事时间 " +
            c.time.replace("T", " ") +
            "。复盘须核对最初问借款的时间。"
          : r.data.studyDeparture
            ? "问事时间 " + c.time.replace("T", " ")
            : topics[key][1]
    ) +
    "</small><h2>" +
    text(title) +
    "</h2><p>" +
    text(detail) +
    '</p><p class="act"><b>下一步</b>' +
    text(action) +
    "</p></section><section>" +
    (r.data.loan
      ? '<h3>所问人与借款双方</h3><p id="loanRoles"></p>'
      : key === "sport" && !delegate && present
        ? "<h3>问事者与个人转宫</h3><p>以下看个人状态。预测师与参赛者分开取用，个人转宫不替代比赛双方的原宫。</p>"
        : "<h3>判断与象意</h3>") +
    "<p>" +
    text(roles.explanation) +
    "</p>" +
    messages(warnings) +
    cards +
    '<div class="row"><small>取法依据　' +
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
              (c.cells[t.n].void ? "，对宫冲实看" : "，对宫冲动看") +
              text(t.opposite) +
              "。</p>"
          )
          .join("") +
        (key === "space"
          ? "<p>取来问者相对预测师的座位，近事看日时，远事看年月。另查会议日期时只用实际方向。</p><small>W02 ¶41–42、119–125，W09 ¶1977–1992</small></details>"
          : key === "job"
            ? "<p>求职只查当事人原宫的节月。时干另看岗位，不另定录用日期。</p><small>W09 ¶3466、3472、4260、4264</small></details>"
            : key === "money"
              ? "<p>戊与生门同宫才合看冲填，这是本工具的保守取法。应收、应付与实收分开核对。</p><small>W21 ¶560–573、W22 ¶948–961（同文）</small></details>"
              : "<p>按原宫分别查对。先确定所问的时间范围，再看年月或日时。仅凭地支不能确定过去或将来，也不能断定具体日期或结果。</p><small>W03 ¶19–21，W09 ¶3152、3518、3634–3669、3942–3961、3985–4014</small></details>")
      : "") +
    practice +
    paths +
    "</article>" +
    panel(r);
  if (key === "money" && electionAllowed(r)) {
    clearOpeningChoices = bindOpeningReview(main, c);
    $("#openingYear").addEventListener("input", () => {
      if (live === r) auxiliary();
    });
  }
  bindLoanReview(main, r, n => {
    if (live === r) focusCell(n);
  });
  const jumpToPalace = n => {
    if (live !== r) return;
    focusCell(n);
    main.querySelector('[data-palace="' + n + '"]').focus();
  };
  if (r.data.timing) timingPanel(r, jumpToPalace, query);
  // 只定位本次问盘，不切换应期对象或把参看宫当成取期原宫。
  for (const move of rolesBar.querySelectorAll("[data-route-palace]"))
    move.onclick = () => {
      if (rolesBar.contains(move))
        jumpToPalace(Number(move.dataset.routePalace));
    };
  for (const move of main.querySelectorAll("#palaceTrace [data-trace]"))
    move.onclick = () => jumpToPalace(Number(move.dataset.trace));
  if (r.data.timing?.[0]?.kind === "goods")
    bindShipment($("#timingForm"), r.data.timing[0], c.time, jumpToPalace);
  if (
    key === "goods" &&
    c.method === "yinpan" &&
    c.purpose === "question" &&
    !c.manual &&
    r.data.competition &&
    !delegate &&
    !r.roles.household &&
    val("relation") === "ordinary"
  )
    main.querySelector(".lead").after(competitionExample(r, val("relation")));
  bindInvestmentReview(main, r, jumpToPalace);
  if (
    key === "money" &&
    c.method === "yinpan" &&
    c.purpose === "question" &&
    !c.manual &&
    (val("moneyMode") === "business" || r.data.investment)
  ) {
    const panel = paymentPanel(c, val("moneyMode"));
    main.querySelector(".lead").after(panel);
    if (val("moneyMode") === "business") {
      const company = companyExample(r, val("relation"));
      panel.after(
        projectPanel(r, jumpToPalace),
        projectExample(),
        cooperationExample(),
        ...(company ? [company] : [])
      );
    }
  }
  bindTransfer(main, r, jumpToPalace);
  bindCalendarReview(r, main, text, jumpToPalace);
  bindStudyDeparture(main, r, jumpToPalace);
  if (key === "health") bindPastCalendar(main, r);
  bindFamilyReview(
    main.querySelector("article"),
    c,
    { key, present, relation: val("relation"), target },
    jumpToPalace
  );
  return r;
}

function explain(pan, segment, same, joint) {
  const result = periodGuidance(
    pan,
    segment.readings,
    !!segment.earlyEntry,
    !!segment.monthAsLuck
  );
  if (firstEntryTrial(segment))
    return (
      '<div class="year-guidance"><strong>奇门分项 · 首运前进气试算</strong><p>' +
      text(result.reason) +
      "</p><p>进气与月柱代运的取法未定，仅核对宫位，不据此定吉凶或应期。</p></div>"
    );
  const steps = pan.method === "yinpan" ? "趋避与化解" : "行动参考";
  // 门迫试转的核物要等现场局。若同字兼击刑，本段仍按击刑取拆。
  const siteMarks = result.site
    ? pan.marks(result.site.n, result.site.symbol)
    : [];
  const onsite = siteMarks.includes("门迫") && !siteMarks.includes("击刑");
  const notes =
    pan.method === "yinpan" && result.site
      ? '<details class="site-notes"><summary>现场要核对什么</summary>' +
        siteNotes(onsite ? [] : [result.site.symbol])
          .map(
            n =>
              `<p data-source="${text(n.id)}">${text(n.text)}<br><small>马氏　${text(n.reference)}</small></p>`
          )
          .join("") +
        "</details>"
      : "";
  const inner = `<p>${text(result.reason)}</p><p><b>${steps}</b>　${text(result.action)}</p>${notes}`;
  if (pan.method !== "yinpan")
    return `<div class="year-guidance"><strong>${text(result.verdict)}</strong>${inner}</div>`;
  return `<div class="year-guidance"><strong>${text(jointHeading(joint, same, segment))}</strong>${environmentView(pan, segment, same, result, text)}${jointView(joint, text)}<details class="single-pan"><summary>奇门单盘复核</summary><p>奇门分项 · ${text(result.verdict)}</p>${inner}</details></div>`;
}
function birth() {
  const zone = val("zone"),
    clock = val("solar"),
    fixed = zone === "fixed",
    solar = clock === "true";
  $("#offset").parentNode.hidden = !fixed;
  $("#longitude").parentNode.hidden = !solar;
  if ((!fixed && zone !== "china") || (!solar && clock !== "clock"))
    throw Error("请重新选择出生时制与时辰依据。");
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
  const b = chartWithLuckReserve(
    {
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
    },
    fromYear + 4
  );
  if (!b) throw Error("流年超出可排大运范围，请调整起始年。");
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
  const same = sameBirthPillars(b, c);
  if (same) r.birthChart = b;
  const methodName = method === "yinpan" ? "阴盘" : qimenLabels[method];
  const differences = four.flatMap((value, i) =>
    value === c.pillars[i]
      ? []
      : [
          text(
            `${"年月日时"[i]}柱　八字${value}，${methodName}${c.pillars[i]}。`
          ),
        ]
  );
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
    " 起生时盘。生时原盘固定，不转宫、不自选局。" +
    (basis.chinaDst?.applied ? "已校正夏令时。" : "") +
    "</p>" +
    (same
      ? ""
      : '<p class="note"><b>' +
        differences.join("<br>") +
        "</b><br>" +
        (four[2] !== c.pillars[2] ? "八字保留早晚子时，奇门按子初换日。" : "") +
        (method === "yinpan" && four[3] !== c.pillars[3]
          ? "阴盘交时提前五分钟。"
          : "") +
        (method === "yinpan"
          ? "工作、经营与感情只分项核对，不作共同判断。"
          : "") +
        "</p>") +
    '<p class="act">以下固定出生盘，按八字分运和流年逐段对照，不改变原来的八字评分。</p></section>';
  const signals = new Map();
  const rows = years
    .map(y => {
      const hits = [];
      signals.set(y, hits);
      const segments = y.segments
        .map(z => {
          const timing = birthTiming(b, y, z, pan, val("financeSector"));
          hits.push(...monthSignals(b, pan, z, timing));
          return (
            '<div class="segment">' +
            periodHeading(y, z, text, b) +
            explain(pan, z, same, periodJoint(b, pan, z, timing)) +
            birthTimingView(b, y, z, pan, text, timing) +
            "</div>"
          );
        })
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
      ? '<details class="practice"><summary>拆补与另起现场局的条件</summary>' +
        yinPractice["zh-Hans"]
          .map(line => "<p>" + text(line) + "</p>")
          .join("") +
        "</details>"
      : "") +
    rows +
    "<small>分段按北京时间，终点为下一段开始时刻。年月以交节为界。</small></article>" +
    panel(r);
  bindPeriodBoards(main, pan, years);
  bindEnvironment(main, pan);
  bindCashReview(main, b, pan, years, focusCell, signals);
  return r;
}
const { reset: resetShift, reviewPlan } = bindShift($, text);
const resetManual = bindManual($, text, reviewPlan);
// 新栏已展开、旧栏尚未收到 toggle 时，迟到的确认不能写入现场或选印。
// 取消复选框的默认动作可让浏览器还原勾选，不产生后续 input。
for (const root of [$("#manual"), $("#shift"), $("#electLayout")]) {
  root.addEventListener(
    "click",
    event => {
      const control = event.target.closest("button,input[type=checkbox]");
      if (!control || layoutActionAvailable(control)) return;
      event.preventDefault();
      event.stopPropagation();
    },
    true
  );
}
for (const name of ["shift", "election"]) {
  const el = $("#" + name);
  el.addEventListener("toggle", () => {
    if (el.open) $("#manual").open = false;
  });
}
// 切入独立布局才撤销普通择吉。仅收起详情或并看入选时方，保留整册选印。
for (const name of ["manual", "shift"]) {
  const el = $("#" + name);
  el.addEventListener("toggle", () => {
    if (el.open && !el.hidden) clearElection();
  });
}
$("#election").addEventListener("toggle", () => {
  if ($("#election").open) $("#shift").open = false;
});
// 装修取本次问局，不进入通用日期表或任选月份。
const questionTopics = {
  ...electionTopics,
  ...projectTopics,
  renovation: "装修开工",
};
select("#electTopic", { guide: "人生指引 · 吉日吉时", ...questionTopics });

// 整月默认取问事所在月。用户动过月份后，保留独立查询月或空值，不能换题补回。
let electionMonthEdited = false;
function syncElectionMonth() {
  const field = $("#electMonth");
  if (!electionMonthEdited && !field.validity.badInput)
    field.value = time.value.slice(0, 7);
}

function clearElection() {
  $("#electLayout").hidden = true;
  $("#electLayout").open = false;
  $("#electLayout").replaceChildren();
  $("#electOutput").replaceChildren();
  $("#electError").textContent = "";
}

// W05 ¶416 允许上门按主事者做现场布局。主动择吉与本人开业仍限自问。
function electionAllowed(question = live) {
  return siteAllowed(question) && !question.roles.household;
}

function siteAllowed(question) {
  const relation = val("relation");
  return (
    !life &&
    question?.c?.time === time.value &&
    question.c.method === method &&
    key !== "health" &&
    (key !== "money" || val("moneyMode") === "business") &&
    method === "yinpan" &&
    val("target") === "self" &&
    (relation === "solo" ||
      (relation === "ordinary" &&
        $("input[name=presence]:checked").value === "here"))
  );
}

function printSlot(row, period) {
  const end = periodEnd(row.date + "T" + period.start);
  return (period.start + "-" + end).replaceAll(":", "");
}

function electionActive() {
  return (
    $("#election").open &&
    !$("#manual").open &&
    !$("#shift").open &&
    electionAllowed()
  );
}

$("#electRun").onclick = () => {
  if (!electionActive()) return;
  clearElection();
  try {
    const topic = val("electTopic");
    if (topic !== "guide" && !Object.hasOwn(questionTopics, topic))
      throw Error("请重新选择查看内容。");
    const range = val("electRange");
    if (range !== "month" && range !== "days")
      throw Error("请重新选择查询范围。");
    const renovation = topic === "renovation";
    const project = Object.hasOwn(projectTopics, topic) ? topic : undefined;
    const month = !renovation && range === "month";
    const model = renovation
      ? renovationCalendar(live.c)
      : month
        ? electionMonth(val("electMonth"), project)
        : electionCalendar(time.value, $("#electDays").valueAsNumber, project);
    const entries = [];
    const fromTime = month ? undefined : model.time;
    let showOpeningMonth;
    if (topic === "guide") {
      const days = guideTimes(model);
      const output = $("#electOutput");
      if (!days.length) {
        output.textContent = "这段时间暂无可列的吉日吉时";
        return;
      }
      output.innerHTML =
        guideTable(days) +
        '<button type="button" id="guidePrint">打印或保存 PDF</button>';
      const print = $("#guidePrint");
      print.onclick = () => {
        if (
          !print.isConnected ||
          !electionActive() ||
          val("electTopic") !== "guide"
        )
          return;
        $("#electError").textContent = "";
        try {
          printGuideTimes(days);
        } catch {
          $("#electError").textContent =
            "择吉表未能打印，请先直接重试。若仍失败，请重新查询。";
        }
      };
      return;
    }
    $("#electOutput").innerHTML = `
      <h3 id="electCount" role="status"></h3>
      <p id="electScope"></p>
      <label id="electStyleLabel" hidden>整册版式 <select id="electStyle"><option value="landscape">山水横卷</option><option value="red">朱联金门</option><option value="fan">青花折扇</option></select></label>
      <label id="sheetStyleLabel" hidden>只改这张 <select id="sheetStyle"><option value="">跟随整册</option></select></label>
      <button id="resetSheets" type="button" hidden></button>
      <button id="electPrint" type="button" hidden>打印全部入选时方</button>
      <div id="electMatches"></div>
      <div id="electDetail" tabindex="-1" aria-live="polite"></div>`;
    // 大类下只列真正参与判定的用事，避免把空结果外推到所有签约或收款。
    if (renovation) {
      $("#electScope").textContent = renovationScope(model);
    } else {
      $("#electScope").after(electionComparison(model, topic));
      const scope = model.cycles[0].board.cases.filter(v => v.topic === topic);
      const reviewed = model.rows.flatMap(row =>
        row.periods.flatMap(p => p.reviewed.filter(v => v.topic === topic))
      );
      const labels = new Set([...scope, ...reviewed].map(activityLabel));
      // 保留原例对照，避免把现行规则下无法入选的用途列为可选。
      if (topic === "business") labels.delete("细定经营方案、安排长期分工");
      $("#electScope").textContent = "本次只查" + [...labels].join("、") + "。";
      if (topic === "launch")
        $("#electScope").textContent +=
          "开店营业与开业仪式分开。本人开业年命请看「财运 → 经营周转」。";
      if (topic === "business")
        $("#electScope").textContent +=
          "细定经营方案、安排长期分工暂无可选时段，原因见下方八神对照。本次不选收款时间。";
      if (project || topic === "launch" || topic === "business") {
        $("#electScope").textContent += project
          ? "按用户实务，签约和项目启动同用普通通则筛备选，各自选印。须核对实际所往方。"
          : "签约和项目启动请在“查看内容”中分别选择，按普通通则筛备选。";
        $("#electScope").textContent +=
          "实际到账只查应期。请按原问时间查「财运 → 经营周转 → 本盘项目应期」。";
        // 走财运原入口，只取原问时间和身份。不能把择吉的起点当成起问时间。
        const question = live;
        const labelAction = (button, action) => {
          button.textContent = action;
          if (key !== "money") {
            const note = document.createElement("small");
            note.textContent = "切换至财运，重置本次择吉结果";
            button.append(note);
          }
        };
        const businessLink = (id, open) => {
          const button = document.createElement("button");
          button.id = id;
          button.type = "button";
          button.onclick = () => {
            if (
              !button.isConnected ||
              button.hidden ||
              !electionActive() ||
              live !== question
            )
              return;
            $("#moneyMode").value = "business";
            $("#money").click();
            open();
          };
          return button;
        };
        const stage = project === "projectStart" ? "opening" : project;
        const action =
          stage === "opening"
            ? "查实际开工应期"
            : stage === "signing"
              ? "查签约应期"
              : "查看本盘项目应期";
        const projectLink = (id, label, target) => {
          const button = businessLink(id, () => {
            const panel = $("#projectTiming");
            if (panel) openProjectPanel(panel, target);
          });
          labelAction(button, label);
          return button;
        };
        const links = document.createElement("div");
        links.className = "when-pick elect-links";
        links.append(
          projectLink("electProject", action, stage),
          projectLink("electFunds", "查项目到账应期", "funds")
        );
        // 异派取时只供研习，和本盘应期、当月候选及选印数据分开。
        const sources = document.createElement("details");
        sources.id = "electProjectSources";
        sources.className = "rank-term";
        sources.innerHTML =
          "<summary>签约、项目开工和到账分别怎么看？</summary>" +
          "<p>用户实务允许按普通通则筛签约或启动的备选时方。取休、生、开三门合方且同宫见好格，沿用整局禁项、时神、四害与八神限制。开业仪式和装修开工各有专门取法。</p>" +
          "<p>主动上门签约见高俊波《民间奇门遁甲预测学》第 16–17 页。仅保留出处，奇门催运纳吉不采用。</p>" +
          "<p>《日家奇门》第 1–3 页另列签约择方与择时，仅供对照，不参与筛选。</p>" +
          "<p>《帝王之术》第 270–273 页用文书丁看签约、开门看开工、天盘戊看资金到位。原例分开判断进展，未指定办理吉时。装修开工另有专项，催款和实际入账也要分开看。</p>";
        $("#electScope").after(links, sources);
        if (topic === "launch") {
          // 只带查询月。按日跨月时跟随当前卡片，不把普通入选时段当成年命首选。
          let target;
          const opening = businessLink("electOpening", () => {
            const box = $("#openingCase");
            if (box) openOpeningMonth(box, target);
          });
          opening.hidden = true;
          links.prepend(opening);
          showOpeningMonth = date => {
            target = date.slice(0, 7);
            opening.hidden = target < question.c.time.slice(0, 7);
            labelAction(opening, "核对 " + target + " 本人开业年命");
          };
          if (month) showOpeningMonth(model.time);
        }
      }
    }
    const matches = $("#electMatches"),
      detail = $("#electDetail");
    const style = $("#electStyle");
    const single = $("#sheetStyle"),
      reset = $("#resetSheets");
    for (const option of style.options)
      single.add(new Option(option.text, option.value));
    let first, selected, active, renderedFormat;
    function refreshCount() {
      const count = entries.filter(e => e.sheetStyle).length;
      reset.hidden = !count;
      reset.textContent = "恢复整册版式（" + count + " 张）";
    }
    single.onchange = () => {
      if (!single.isConnected || !active || !electionActive()) return;
      active.sheetStyle = single.value;
      refreshCount();
      selected();
    };
    reset.onclick = () => {
      if (!reset.isConnected || !electionActive()) return;
      for (const entry of entries) entry.sheetStyle = "";
      refreshCount();
      selected?.();
    };
    style.onchange = () => {
      if (!style.isConnected || !electionActive()) return;
      $("#electError").textContent = "";
      selected?.();
    };
    model.rows.forEach((row, i) => {
      row.periods.forEach((period, j) => {
        for (const item of chosenDirections(period, topic)) {
          const hit = document.createElement("button");
          hit.type = "button";
          hit.dataset.row = String(i);
          hit.dataset.period = String(j);
          hit.dataset.n = String(item.n);
          hit.setAttribute("aria-controls", "electDetail");
          hit.setAttribute("aria-pressed", "false");
          hit.innerHTML = electionSummary(row, period, item);
          const entry = { row, period, item, sheetStyle: "" };
          const choose = () => {
            if (!hit.isConnected || !electionActive()) return;
            const changed = active !== entry;
            selected = choose;
            active = entry;
            if (changed && !month) showOpeningMonth?.(row.date);
            single.value = entry.sheetStyle;
            $("#electError").textContent = "";
            const requested = entry.sheetStyle || style.value;
            const format =
              requested === "paired" ? pairedStyle(item) : requested;
            // 配版来源变化但图面相同时，保留正在保存的单图。
            if (!changed && renderedFormat === format) return;
            matches
              .querySelector('[aria-pressed="true"]')
              ?.setAttribute("aria-pressed", "false");
            hit.setAttribute("aria-pressed", "true");
            detail.innerHTML = electionView(
              row,
              period,
              item,
              requested,
              fromTime
            );
            renderedFormat = format;
            // 装修只按原问局取日时，另行布局须回到现场布局入口。
            // 只改印件版式不会改变已选时方，沿用该卡的布局试排。
            if (!renovation && changed)
              bindElectedPlan(
                $("#electLayout"),
                row.date,
                period,
                () => hit.isConnected && selected === choose && electionActive()
              );
            bindScrollExport(
              detail,
              (renovation ? "装修开工-" : "") +
                row.date +
                "-" +
                period.hour +
                "时-" +
                printSlot(row, period) +
                "-" +
                item.direction +
                period.board.cells[item.n].door +
                "门",
              electionActive,
              renovation ? "问局第 " + period.dayInCycle + " 天" : undefined
            );
          };
          hit.onclick = () => {
            if (!hit.isConnected || !electionActive()) return;
            if (active !== entry) choose();
            detail.focus({ preventScroll: true });
            detail.scrollIntoView({ block: "nearest" });
          };
          entries.push(entry);
          matches.append(hit);
          first ??= choose;
        }
      });
    });
    const count = entries.length;
    if (topic === "launch") $("#electScope").after(launchReview(model, count));
    if (count) $("#electScope").textContent += "时段按北京时间，不含结束时刻。";
    // 同册两种对应格局各按自己的竖版出图。没有对应版式时保留原来的三种手选。
    const formats = new Set(entries.map(e => pairedStyle(e.item)));
    if (month && !formats.has(undefined) && formats.size > 1) {
      style.add(new Option("按格局配版", "paired", true, true));
    }
    const print = $("#electPrint");
    $("#electStyleLabel").hidden = count === 0;
    $("#sheetStyleLabel").hidden = count < 2;
    print.hidden = count === 0;
    print.onclick = () => {
      if (!print.isConnected || !electionActive() || !count) return;
      $("#electError").textContent = "";
      try {
        // 按日只标入选表里的实段，不把原问时写进册名。
        const { row, period } = entries[0];
        const dates = model.rows[0].date + "至" + model.rows.at(-1).date;
        const range = month
          ? model.time.slice(0, 7)
          : (model.rows.length > 1 ? dates + "-" : "") +
            "首段" +
            row.date +
            "_" +
            printSlot(row, period);
        printScrollBook(
          entries,
          range + "-" + questionTopics[topic] + "-吉时吉方",
          style.value,
          fromTime
        );
      } catch {
        $("#electError").textContent =
          "合册未能打印，请先直接重试。若仍失败，请重新查询。重新查询会重置配版。";
      }
    };
    $("#electCount").textContent = count
      ? `${project ? projectTopics[project] + "备选" : "吉时与吉方"} · ${count} 项`
      : "按本次取法，暂无可推荐的吉时";
    first?.();
  } catch (error) {
    clearElection();
    $("#electError").textContent = error.message;
  }
};

function paint(query) {
  rankWatch?.abort();
  clearOpeningChoices = undefined;
  syncFriendOptions();
  const dispute = !life && key === "dispute";
  if (life || dispute) $("#sportRole").value = "participant";
  $("#financeScope").hidden = dispute || (!life && method !== "yinpan");
  $("#disputeOptions").hidden = !dispute;
  for (const id of [".who", "#settings", "#roles", "#example", "#compare"])
    $(id).hidden = dispute;
  if (life || dispute) {
    $("#presenceNote").hidden = true;
    clearHouseholder();
  }
  $("#manual").hidden = life || dispute;
  if (life || dispute) $("#manual").open = false;
  resetShift(null);
  clearElection();
  $("#election").hidden = true;
  main.classList.toggle("birth-pan", life);
  live = null;
  $("#error").textContent = "";
  main.replaceChildren();
  rolesBar.replaceChildren();
  $("#auxResult").textContent = "";
  $("#auxWho").textContent = "";
  $("#ask").hidden = life;
  $("#auxBox").hidden = life || dispute;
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
  if (dispute) {
    resetManual(null, method);
    refreshPatterns();
    try {
      const here = val("otherHere");
      const reading = disputeReview(time.value, {
        role: val("partyRole"),
        method,
        otherHere: here === "here" ? true : here === "away" ? false : undefined,
      });
      showDispute(main, reading);
    } catch (e) {
      main.replaceChildren();
      $("#error").textContent = e.message;
    }
    return;
  }
  try {
    const reading = life ? birth() : ask(query);
    live = reading;
    // 换人或换盘后，旧按钮迟到的点击不能覆盖新盘选宫。
    for (const el of main.querySelectorAll("[data-palace]"))
      el.onclick = () => {
        if (live === reading && main.contains(el))
          focusCell(+el.dataset.palace);
      };
    const selected = live.data?.timing && selectedTiming(live.data.timing);
    focusCell(selected?.n ?? live.positions[0].n);
    if (!life) auxiliary();
    if (siteAllowed(live)) resetShift(live.c);
    if (electionAllowed()) {
      if (!$("#electMonthLabel").hidden) syncElectionMonth();
      $("#election").hidden = false;
    } else $("#election").open = false;
  } catch (e) {
    rankWatch?.abort();
    live = null;
    resetShift(null);
    main.replaceChildren();
    rolesBar.replaceChildren();
    $("#error").textContent = e.message;
  }
  resetManual(life ? null : time.value, method);
  refreshPatterns();
}
const nowBJ = () => new Date(Date.now() + 28800000).toISOString();
function now() {
  time.value = nowBJ().slice(0, 19);
  paint();
}
// 例盘另起一问，不沿用上一位来问者的亲属、在场情况或辅助定位。
function askExample(stamp) {
  $("#financeSector").value = "general";
  $("#sportRole").value = "participant";
  $("#election").open = false;
  $("#relation").value = "ordinary";
  $("#householder").value = "";
  $("#target").value = "self";
  $("input[name=presence][value=here]").checked = true;
  $("input[name=partner][value=away]").checked = true;
  for (const id of ["anchor", "targetHere", "seat", "auxSeat", "auxVal"])
    $("#" + id).value = "";
  time.value = stamp;
  paint();
}
$("#example").onclick = () => {
  method = "yinpan";
  askExample("2006-05-23T19:45");
};
$("#compare").onclick = () => askExample("2023-02-04T11:45");
$("#now").onclick = now;
$("#askMode").onclick = () => {
  $("#election").open = false;
  if (sameQuestion()) return;
  $("#financeSector").value = "general";
  life = false;
  paint();
};
$("#lifeMode").onclick = () => {
  if (!life) $("#financeSector").value = "general";
  life = true;
  paint();
};
function example(birthday) {
  $("#financeSector").value = "general";
  $("#birthday").value = birthday;
  $("#gender").value = "male";
  $("#offset").value = "480";
  $("#longitude").value = "";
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
    if (el.closest("#shift,#manual,#patternBook")) return;
    if (el.closest("#election")) {
      if (el.id === "electMonth") electionMonthEdited = true;
      if (el.id === "electTopic" || el.id === "electRange") {
        const renovation = val("electTopic") === "renovation";
        const month = !renovation && val("electRange") === "month";
        $("#electRun").textContent = renovation
          ? "查问局九日内开工"
          : val("electTopic") === "guide"
            ? "查看吉日吉时"
            : "查看吉时与吉方";
        $("#electRange").parentNode.hidden = renovation;
        $("#electMonthLabel").hidden = !month;
        $("#electDaysLabel").hidden = renovation || month;
        if (month) syncElectionMonth();
      }
      return clearElection();
    }
    if (el.closest("#dictionary")) return dictionary();
    if (el.id === "seat" || el.id === "auxSeat") {
      // W27 ¶2050。唯一座位是现场条件，两入口都不能继续使用旧方向。
      const other = el.id === "seat" ? $("#auxSeat") : $("#seat");
      if (el.value === "fixed" || other.value === "fixed") {
        other.value = el.value === "fixed" ? "fixed" : "";
        if (el.id === "auxSeat" && key === "space") return paint();
      }
    }
    if (el.closest("#auxBox")) {
      if (el.id === "kind") $("#auxVal").value = "";
      return auxiliary();
    }
    if (el.name === "partner") partnerFromHousehold = false;
    if (el.id === "householder") clearPersonInputs();
    if (["target", "relation"].includes(el.id)) {
      $("#householder").value = "";
      $("#auxVal").value = "";
    }
    // 来问者与预测师的关系可以补选。只有切换自占时，来问者才随之更换。
    const switchSelf =
      el.id === "relation" &&
      $("#mode").hidden !== (val("relation") === "solo");
    if (
      ["target", "relation", "householder", "birthday", "gender"].includes(
        el.id
      )
    )
      $("#financeSector").value = "general";
    if (el.id === "target" || switchSelf) {
      // 新问的亲属默认在场，不继承上一人的缺席。朋友由具体问法决定。
      const target = val("target");
      $("#targetHere").value =
        target === "self" || Object.hasOwn(peerFriends, target) ? "" : "here";
      friendMode.value = "about";
      // 换人后，伴侣也换了，不能继承前一个人的在场选项。
      $("input[name=partner][value=away]").checked = true;
    }
    if (
      ["target", "relation", "targetHere", "friendMode"].includes(el.id) ||
      el.name === "presence"
    ) {
      $("#seat").value = "";
      $("#auxSeat").value = "";
    }
    if (el.name === "presence" || el.id === "relation") $("#anchor").value = "";
    const attendance = el.name === "partner" || el.id === "targetHere";
    paint(attendance ? attendanceQuery() : undefined);
  };
function focusPattern(n) {
  focusCell(n);
  const names = $("#palaceInfo .palace-names");
  names.open = true;
  names.querySelector("summary").focus();
}
const refreshPatterns = bindPatternBook($("#patternBook"), text, () => {
  const other =
    !life &&
    ["manual", "shift", "election"].some(id => {
      const box = $("#" + id);
      return box.open && !box.hidden;
    });
  return {
    c: !other && live?.c.method === "yinpan" ? live.c : null,
    basis: life ? "生时原盘" : "问事原盘",
    focus: !other && !life && live ? focusPattern : undefined,
    loanComparison:
      !other && !life && live?.data?.loan
        ? main.querySelector("#loanComparison")
        : null,
  };
});
for (const id of ["manual", "shift", "election"])
  $("#" + id).addEventListener("toggle", refreshPatterns);
dictionary();
now();
// 返回时若浏览器重建页面，单独回填旧问时或现场确认不会触发重排。
// 仅阻止首屏表单回填，整页缓存恢复时保留原盘和用户已选的条件。
for (const el of document.querySelectorAll("input,select,textarea"))
  el.autocomplete = "off";
