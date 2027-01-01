import { layoutDeadline } from "./layoutExecution.mjs";
import { appendLayoutRemedy } from "./layoutRemedyView.mjs";
import {
  auditTrial,
  wealth,
  gateMatch,
  directReview,
  restAtOrigin,
} from "./layoutAudit.mjs";
import {
  showAudit,
  currentFinanceSector,
  layoutActionAvailable,
  auditPage,
  layoutPrintError,
  layoutPrintTitle,
} from "./layoutAuditView.mjs";
import { oppositeReview } from "./opposite.mjs";
import {
  checkedQuestionChart,
  layoutWindow,
  electionMonth,
  electionCalendar,
  periodEnd,
} from "./election.mjs";
import { manualChart, chart } from "./chart.mjs";
import { pairedTrials, clockwise, turnLabel } from "./shift.mjs";
import { layoutHits } from "./favorableLayout.mjs";
import { boardGrid } from "./electionView.mjs";
import { printSheets } from "./scrollExport.mjs";

function restEntry(c, trial, places, original, endExclusive, audit) {
  const cell = restAtOrigin(c, trial, places, audit);
  if (!cell) return;
  return {
    kind: "rest",
    time: c.time,
    endExclusive,
    original,
    ju: c.ju,
    dun: c.dun,
    delta: 0,
    n: cell.n,
    direction: cell.direction,
    opposite: trial.opposite.rows,
  };
}

// 仅复用逐时日历边界。普通择吉的入选、审定或淘汰不参与自选局。
export function* monthTrials(
  month,
  places,
  review,
  sector = currentFinanceSector()
) {
  for (const { date, periods } of electionMonth(month).rows) {
    const hits = [],
      rest = [];
    for (const { start, endExclusive } of periods) {
      const time = date + "T" + start;
      const original = chart(time).ju;
      for (let ju = 1; ju <= 9; ju++) {
        const c = manualChart(time, ju),
          trials = pairedTrials(c, places);
        for (const t of trials) {
          if (!review && t.delta) continue;
          const h = auditTrial(c, t, places, original, false, sector);
          if (review && h) review({ ...h, endExclusive });
          if (!t.delta) {
            const single = restEntry(c, t, places, original, endExclusive, h);
            if (single) rest.push(single);
          }
        }
        for (const hit of layoutHits([{ c, trials }]).sort(
          (a, b) => clockwise(a.delta) - clockwise(b.delta)
        )) {
          if (!["无四害待审", "四害待解"].includes(hit.state)) continue;
          hits.push({
            time,
            endExclusive,
            dun: c.dun,
            pillars: c.pillars,
            ...hit,
          });
        }
      }
    }
    yield { date, count: periods.length, hits, rest };
  }
}

function openingCaption(entry) {
  return [
    "开局 " +
      (entry.endExclusive
        ? layoutWindow(entry.time)
        : entry.time.replace("T", " ")),
    layoutDeadline(entry.time),
  ].join("　");
}
function placementCaption(entry) {
  return [
    entry.dun + "遁" + entry.ju + "局",
    turnLabel(entry.delta),
    ...entry.roles.map(
      r => r.direction + r.door + "门 · " + r.patterns.join("、")
    ),
  ].join("　");
}
// 开局时刻必须在预选的半开区间内，布完期限另核，并重新核对日时两宫。
export function verifyOpeningTime(entry, places, clock) {
  const time = entry.time.slice(0, 11) + clock;
  if (
    !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(clock) ||
    time < entry.time ||
    clock >= entry.endExclusive
  )
    throw Error("请填入所选时段内的北京时间，不含结束时刻。");
  const c = manualChart(time, entry.ju);
  return openingMatch(c, entry, places);
}
function openingMatch(c, entry, places) {
  if (
    !c?.manual ||
    c.method !== "yinpan" ||
    c.ju !== entry.ju ||
    c.time < entry.time ||
    c.time >= entry.time.slice(0, 11) + entry.endExclusive ||
    !electionCalendar(
      entry.time.slice(0, 11) + "00:00",
      1
    ).rows[0].periods.some(
      p =>
        p.start === entry.time.slice(11) &&
        p.endExclusive === entry.endExclusive
    )
  )
    throw Error("所选时间或局数已变，请重新筛选。");
  // 整月候选按整分钟列示，开局不能用分钟起点替代交节后的实际秒。
  // 中气可能不换四柱或遁，仍须另核节气。
  const original = chart(entry.time);
  if (c.term !== original.term)
    throw Error(
      "开局时刻已交节，本段不含 " +
        periodEnd(entry.time) +
        " 及以后时间，请另选开局时段。"
    );
  if (c.dun !== entry.dun) throw Error("所选时间或局数已变，请重新筛选。");
  const trials = pairedTrials(c, places);
  if (entry.kind === "rest") {
    const trial = trials.find(t => !t.delta);
    const fresh = restEntry(
      c,
      trial,
      places,
      original.ju,
      entry.endExclusive,
      auditTrial(c, trial, places, original.ju, false, currentFinanceSector())
    );
    if (
      !fresh ||
      c.pillars.join("") !== original.pillars.join("") ||
      JSON.stringify({ ...fresh, time: entry.time }) !== JSON.stringify(entry)
    )
      throw Error("休门单布条件已变，请重新筛选。");
    return trial.board;
  }
  if (entry.status !== undefined) {
    const trial = trials.find(t => t.delta === entry.delta);
    const fresh =
      trial &&
      auditTrial(c, trial, places, undefined, false, currentFinanceSector());
    if (
      !fresh ||
      !gateMatch(fresh) ||
      original.pillars.join("") !== c.pillars.join("") ||
      JSON.stringify({
        ...fresh,
        time: entry.time,
        endExclusive: entry.endExclusive,
      }) !== JSON.stringify(entry)
    )
      throw Error("全格对照条件已变或尚待处理，请重新筛选。");
    return trial.board;
  }
  if (
    entry.state !== "无四害待审" ||
    c.pillars.join("") !== entry.pillars.join("")
  )
    throw Error("所选时间或局数已变，请重新筛选。");
  const hit = layoutHits([{ c, trials }]).find(h => h.delta === entry.delta);
  if (
    hit?.state !== "无四害待审" ||
    hit.opposite.pending ||
    JSON.stringify(hit.roles) !== JSON.stringify(entry.roles)
  )
    throw Error("取用宫或格局已变，请重新筛选。");
  return trials.find(t => t.delta === entry.delta).board;
}
export function sitePlanView(c, { entry, places }) {
  // 保留现场选择器中的按时原局。只在核验函数内按原局数复排，仍检查交节和时段。
  if (!c?.manual) {
    const original = checkedQuestionChart(c);
    if (entry.ju !== original.ju || chart(entry.time).ju !== original.ju)
      throw Error("预选与现场原局不符，请重新筛选。");
    c = manualChart(original.time, original.ju);
  }
  const board = openingMatch(c, entry, places);
  // 核过预选边界和盘面后，现场按选定的开局时刻复排。保留原条目给预览与选印。
  const opening = { ...entry, time: c.time, endExclusive: undefined };
  if (entry.status !== undefined) {
    const bridge = entry.middle.find(m => m.state === "通关待审");
    // 两宫相克时，不能因第三宫不取或尚待解而退回日时两宫直接登记。
    const hold =
      entry.middle.length && !bridge
        ? entry.middle.some(m => m.state === "先解再核")
          ? "日时两宫相克，通关宫或其对宫仍有四害待解。先看逐宫复核，暂不登记用物。"
          : "日时两宫相克，未找到合适的通关宫。仅供对照，不单独登记日时两宫用物。"
        : "";
    return { board, page: auditPage(opening, places), bridge: bridge?.n, hold };
  }
  return { board, page: sheet(opening, places, c) };
}
function sheet(entry, places, actual, printOnly = false) {
  const c = actual ?? manualChart(entry.time, entry.ju),
    trials = pairedTrials(c, places);
  const hit = layoutHits([{ c, trials }]).find(h => h.delta === entry.delta);
  if (
    !hit ||
    hit.state !== entry.state ||
    c.dun !== entry.dun ||
    entry.pillars.join("") !== c.pillars.join("")
  )
    throw Error("盘面已变，请重新筛选。");
  const article = document.createElement("div");
  article.className = "layout-sheet";
  const title = document.createElement("strong");
  title.append(
    openingCaption(entry),
    printOnly ? document.createElement("br") : "　",
    placementCaption(entry)
  );
  const meta = document.createElement("p");
  meta.textContent =
    c.pillars.join("　") +
    "　／　" +
    hit.state +
    "　·　北京时间　／　" +
    wealth(
      trials.find(v => v.delta === entry.delta).board,
      currentFinanceSector()
    ).text;
  article.append(title, meta);
  const pair = document.createElement("div");
  pair.className = "layout-compare";
  for (const delta of new Set([0, entry.delta])) {
    const { board: b, pairText } = trials.find(t => t.delta === delta);
    const half = document.createElement("div"),
      heading = document.createElement("b");
    heading.textContent = turnLabel(delta) + "　" + pairText;
    half.append(heading);
    half.insertAdjacentHTML("beforeend", boardGrid(b, b.day, true));
    half
      .querySelector('[data-slot="' + b.hour + '"]')
      .classList.add("is-target");
    for (const n of new Set([b.day, b.hour])) {
      const x = b.cells[n],
        line = document.createElement("p");
      line.textContent = [
        b.day === b.hour ? "日时" : n === b.day ? "日" : "时",
        x.direction + x.door + "门",
        x.god + "天" + x.star,
        x.sky + "加" + x.ground,
        x.labels.join("、") || "无四害",
      ].join(" · ");
      half.append(line);
    }
    const opposite = document.createElement("p");
    opposite.textContent = oppositeReview(b).text;
    half.append(opposite);
    pair.append(half);
  }
  article.append(pair);
  if (!printOnly)
    appendLayoutRemedy(
      article,
      trials.find(t => t.delta === entry.delta).board
    );
  return article;
}

// 只展示与开局相同的候选。主格沿用全格复核，单布不进入选印。
function showMonthNow(root, all, rest, offerSite) {
  const main = all.filter(directReview);
  const rows = [...main, ...rest].sort(
    (a, b) =>
      a.time.localeCompare(b.time) ||
      Number(a.ju !== a.original) - Number(b.ju !== b.original) ||
      Number(!!a.delta) - Number(!!b.delta) ||
      a.ju - b.ju ||
      clockwise(a.delta) - clockwise(b.delta)
  );
  if (!rows.length) {
    root.textContent = "本月没有符合开局条件的布局。";
    return;
  }
  const title = document.createElement("h4");
  title.textContent =
    "按开局条件可到场复核 · 主格 " +
    main.length +
    " 盘 · 休门单布 " +
    rest.length +
    " 盘";
  root.append(title);
  for (const e of rows) {
    const row = document.createElement("details"),
      summary = document.createElement("summary"),
      note = document.createElement("p");
    const single = e.kind === "rest";
    summary.textContent = [
      "开局 " + layoutWindow(e.time),
      layoutDeadline(e.time),
      (e.original === e.ju ? "原局" : "自选") + e.dun + "遁" + e.ju + "局",
      turnLabel(e.delta),
      single
        ? e.direction + "休门单布"
        : "主格 · " + e.roles.map(r => r.direction + r.door + "门").join("、"),
    ].join("　");
    note.textContent =
      (single
        ? "单布不计主格，到场后重新勾选实际可摆方位。"
        : e.names.join("、") + "。") + e.opposite.map(o => o.text).join("。");
    row.append(summary, note);
    root.append(row);
    offerSite(row, e, () => layoutActionAvailable(row) && row.open);
  }
}

export function bindLayoutMonth($, active, chosen, pick) {
  const run = $("#layoutMonthRun"),
    now = $("#layoutMonthNow"),
    result = $("#layoutMonthResult"),
    month = $("#layoutMonth"),
    status = $("#layoutMonthStatus");
  let serial = 0;
  function reset() {
    ++serial;
    now.replaceChildren();
    result.replaceChildren();
    $("#layoutAudit").replaceChildren();
    status.textContent = "";
    run.disabled = false;
  }
  run.onclick = async () => {
    reset();
    if (!active()) return;
    const token = serial,
      places = chosen(),
      value = month.value;
    const valid = () =>
      serial === token &&
      active() &&
      value === month.value &&
      chosen().join() === places.join();
    run.disabled = true;
    try {
      const entries = [],
        rest = [],
        all = [];
      let count = 0;
      status.textContent = "正在核对时段…";
      await new Promise(resolve => setTimeout(resolve, 0));
      if (!valid()) return;
      for (const day of monthTrials(value, places, h => all.push(h))) {
        count += day.count;
        entries.push(...day.hits);
        rest.push(...day.rest);
        status.textContent = "已核至 " + day.date;
        await new Promise(resolve => setTimeout(resolve, 0));
        if (!valid()) return;
      }
      function offerSite(host, entry, isOpen) {
        const label = document.createElement("label"),
          clock = document.createElement("input"),
          apply = document.createElement("button"),
          message = document.createElement("p");
        label.textContent = "开局北京时间（布完时间另填） ";
        clock.type = "time";
        clock.step = "1";
        clock.value = entry.time.slice(11);
        clock.min = clock.value;
        // 整月段不跨午夜。印件截止不含该秒，时间控件的上限则包含该秒。
        const end = entry.time.slice(0, 11) + periodEnd(entry.time);
        clock.max = new Date(Date.parse(end + "Z") - 1000)
          .toISOString()
          .slice(11, 19);
        clock.oninput = event => {
          event.stopPropagation();
          message.textContent = "";
        };
        label.append(clock);
        apply.type = "button";
        apply.textContent = "带入开局时间与局数，核对布局期限";
        apply.className =
          host.parentNode === now
            ? "month-now-use"
            : entry.status
              ? "audit-use"
              : "layout-use";
        message.setAttribute("role", "alert");
        apply.onclick = () => {
          if (
            !valid() ||
            !isOpen() ||
            !host.contains(apply) ||
            !host.isConnected
          )
            return;
          try {
            verifyOpeningTime(entry, places, clock.value);
            pick(
              entry.time.slice(0, 11) + clock.value,
              entry.ju,
              entry.kind === "rest"
                ? {
                    kind: "rest",
                    entry,
                    delta: 0,
                    withLife: false,
                    label: "原位 · " + entry.direction + "休门单布",
                  }
                : { entry, places }
            );
          } catch (e) {
            message.textContent = e.message;
          }
        };
        host.append(label, apply, message);
      }
      showMonthNow(now, all, rest, offerSite);
      showAudit($("#layoutAudit"), all, places, offerSite);
      const ready = entries.filter(e => e.state === "无四害待审");
      status.textContent =
        "已核 " +
        count +
        " 个时段，六格对照 " +
        new Set(ready.map(e => e.time)).size +
        " 个时段共 " +
        ready.length +
        " 盘待审，另有 " +
        (entries.length - ready.length) +
        " 盘四害待解。";
      if (!entries.length) return;
      const selected = new Set(ready);
      const printError = layoutPrintError(result);
      const print = document.createElement("button");
      print.type = "button";
      print.id = "layoutMonthPrint";
      function update() {
        printError.textContent = "";
        print.textContent = "打印或保存 PDF · " + selected.size + " 盘";
        print.disabled = !selected.size;
      }
      print.onclick = () => {
        if (
          !valid() ||
          !result.contains(print) ||
          !layoutActionAvailable(print)
        )
          return;
        printError.textContent = "";
        try {
          const rows = ready.filter(e => selected.has(e));
          if (!rows.length) return;
          printSheets(
            rows.map(e => sheet(e, places, undefined, true)),
            layoutPrintTitle(value + "-自选局布局", rows)
          );
        } catch {
          printError.textContent = "未能打印，请重试。";
        }
      };
      update();
      if (ready.length) result.append(print);
      for (const entry of entries) {
        const row = document.createElement("div"),
          details = document.createElement("details"),
          summary = document.createElement("summary");
        if (selected.has(entry)) {
          const label = document.createElement("label"),
            check = document.createElement("input");
          check.type = "checkbox";
          check.checked = true;
          check.oninput = e => {
            e.stopPropagation();
            if (check.checked) selected.add(entry);
            else selected.delete(entry);
            update();
          };
          label.append(check, " 选印");
          row.append(label);
        }
        summary.textContent = [
          entry.state,
          openingCaption(entry),
          placementCaption(entry),
          entry.opposite.text,
        ].join("　");
        details.append(summary);
        details.ontoggle = () => {
          if (!valid() || !details.open || details.childElementCount > 1)
            return;
          try {
            details.append(sheet(entry, places));
            if (entry.state !== "无四害待审") return;
            offerSite(details, entry, () => details.open);
          } catch (e) {
            details.append(e.message);
          }
        };
        row.append(details);
        result.append(row);
      }
    } catch (e) {
      if (serial === token) {
        reset();
        status.textContent = e.message;
      }
    } finally {
      if (serial === token) run.disabled = false;
    }
  };
  return reset;
}
