import { electionMonth } from "./election.mjs";
import { manualChart } from "./chart.mjs";
import { pairedTrials, clockwise, turnLabel } from "./shift.mjs";
import { layoutHits } from "./favorableLayout.mjs";
import { boardGrid } from "./electionView.mjs";
import { printSheets } from "./scrollExport.mjs";

// 仅复用逐时日历边界。普通择吉的入选、审定或淘汰不参与自选局。
export function* monthTrials(month, places) {
  for (const { date, periods } of electionMonth(month).rows) {
    const hits = [];
    for (const { start, endExclusive } of periods) {
      const time = date + "T" + start;
      for (let ju = 1; ju <= 9; ju++) {
        const c = manualChart(time, ju),
          trials = pairedTrials(c, places);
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
    yield { date, count: periods.length, hits };
  }
}

function caption(entry) {
  return [
    entry.time.replace("T", " ") + "–" + entry.endExclusive,
    entry.dun + "遁" + entry.ju + "局",
    turnLabel(entry.delta),
    ...entry.roles.map(
      r => r.direction + r.door + "门 · " + r.patterns.join("、")
    ),
  ].join("　");
}
function sheet(entry, places) {
  const c = manualChart(entry.time, entry.ju),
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
  title.textContent = caption(entry);
  const meta = document.createElement("p");
  meta.textContent =
    c.pillars.join("　") + "　／　" + hit.state + "　·　北京时间";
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
    pair.append(half);
  }
  article.append(pair);
  return article;
}

export function bindLayoutMonth($, active, chosen) {
  const run = $("#layoutMonthRun"),
    result = $("#layoutMonthResult"),
    month = $("#layoutMonth"),
    status = $("#layoutMonthStatus");
  let serial = 0;
  function reset() {
    ++serial;
    result.replaceChildren();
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
      const entries = [];
      let count = 0;
      status.textContent = "正在核对时段…";
      await new Promise(resolve => setTimeout(resolve, 0));
      if (!valid()) return;
      for (const day of monthTrials(value, places)) {
        count += day.count;
        entries.push(...day.hits);
        status.textContent = "已核至 " + day.date;
        await new Promise(resolve => setTimeout(resolve, 0));
        if (!valid()) return;
      }
      const ready = entries.filter(e => e.state === "无四害待审");
      status.textContent =
        "已核 " +
        count +
        " 个时段，" +
        new Set(ready.map(e => e.time)).size +
        " 个时段共 " +
        ready.length +
        " 盘待审，另有 " +
        (entries.length - ready.length) +
        " 盘四害待解。";
      if (!entries.length) return;
      const selected = new Set(ready);
      const print = document.createElement("button");
      print.type = "button";
      print.id = "layoutMonthPrint";
      function update() {
        print.textContent = "打印或保存 PDF · " + selected.size + " 盘";
        print.disabled = !selected.size;
      }
      print.onclick = () => {
        if (!valid() || !result.contains(print)) return;
        try {
          printSheets(
            ready.filter(e => selected.has(e)).map(e => sheet(e, places)),
            value + "-自选局布局"
          );
        } catch {
          status.textContent = "未能打印，请重新筛选后重试。";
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
        summary.textContent = entry.state + "　" + caption(entry);
        details.append(summary);
        details.ontoggle = () => {
          if (!valid() || !details.open || details.childElementCount > 1)
            return;
          try {
            details.append(sheet(entry, places));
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
