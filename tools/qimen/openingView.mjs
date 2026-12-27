import { periodEnd } from "./election.mjs";
import { openingExample } from "./electionOpeningCase.mjs";
import { ganzhiFromIndex } from "../../shared/bazi/constants.ts";
import { openingMonth, openingReview } from "./openingReview.mjs";
import { watchPartialInput } from "./partialInput.mjs";
import { reviewBoard } from "./reviewBoard.mjs";

function showGen(container, branches) {
  if (!branches) return;
  const [day, hour] = branches;
  const line = document.createElement("span");
  line.className = "gen-branches";
  line.textContent =
    "原盘开门入艮墓 · " +
    ([day && day + "日", hour && hour + "时"].filter(Boolean).join("、") ||
      "不逢未申");
  container.append(line);
}

function timeFacts(result, schedule) {
  const heading = document.createElement("h4");
  const parts = [schedule.time.replace("T", " ")];
  if (schedule.dateExclusion)
    parts.push(schedule.dateExclusion + "（普通择吉）");
  // 先列拟办时的整局限制。时神只作分项，六吉不能覆盖伏反吟或五不遇时。
  if (schedule.exclusions.length)
    parts.push("普通择吉整局不取（" + schedule.exclusions.join("、") + "）");
  if (!schedule.five) parts.push("未犯五不遇时");
  if (schedule.hourLabel) {
    const blocked = schedule.dateExclusion || schedule.exclusions.length;
    parts.push((blocked ? "时神" : "普通择吉") + schedule.hourLabel);
  }
  heading.textContent = parts.join(" · ");
  result.append(heading);
  showGen(result, schedule.genBranches);
  for (const row of schedule.rows) {
    const { source, target, from, to } = row;
    const details = [];
    if (row.stemClash) details.push(source[0] + "与" + target[0] + "相冲");
    if (row.controlsTarget)
      details.push(
        source[0] +
          "克" +
          target[0] +
          (row.samePolarity ? "（同性）" : "（异性）")
      );
    if (row.branchClash) details.push(source[1] + "与" + target[1] + "相冲");
    const line = document.createElement("div");
    line.className = "schedule-pair";
    const label = document.createElement("b");
    label.textContent = from + source + " 对 " + to + target;
    const desc = document.createElement("span");
    desc.textContent = details.join("、") || "未见所查冲克";
    line.append(label, desc);
    result.append(line);
  }
  const limits = document.createElement("small");
  limits.textContent =
    "按拟日、拟时地支标原宫。干克只查拟办天干克问事日干或年命干。五不遇时只比拟办时干与拟办日干。以上不作开业推荐。";
  result.append(limits);
}

// 年命只用于本人开业问事。重新起局即撤下旧盘，与普通择吉和年命辅助定位分开。
export function bindOpeningReview(root, c) {
  const box = document.createElement("details");
  box.id = "openingCase";
  box.innerHTML =
    '<summary>本人开业 · 年命、三门与拟办时间</summary><div class="when-pick"><label>出生年干支<select><option value="">请选择</option></select></label><label>拟办时间（北京时间，可不填）<input id="openingTime" type="datetime-local" step="1" max="2099-12-31T23:59:59" disabled></label></div><div id="openingResult" aria-live="polite"></div><small>王氏第九期笔记 W27 ¶1854–1860。按最初问事时间起盘，选择出生年干支后可核对拟办时间。</small>';
  const picker = box.querySelector("select"),
    planned = box.querySelector("#openingTime"),
    result = box.querySelector("#openingResult");
  picker.id = "openingYear";
  const warning = document.createElement("p");
  warning.id = "openingYearWarning";
  warning.className = "warn";
  warning.setAttribute("role", "status");
  warning.hidden = true;
  planned.min = c.time;
  for (let i = 0; i < 60; i++) {
    const { stem, branch } = ganzhiFromIndex(i);
    picker.add(new Option(stem + branch, stem + branch));
  }
  const batch = document.createElement("div");
  batch.id = "openingBatch";
  batch.innerHTML =
    '<div class="when-pick"><label>开店候选月份<input id="openingMonth" type="month" max="2099-12" disabled></label><button type="button" disabled>核对本月开店时段</button></div><div aria-live="polite" id="openingRows"></div>';
  result.before(warning, batch);
  const month = batch.querySelector("input"),
    run = batch.querySelector("button"),
    rows = batch.querySelector("#openingRows");
  month.min = month.value = c.time.slice(0, 7);
  let active;
  const clearRows = () => {
    rows.replaceChildren();
    if (active) planned.value = "";
    active = null;
  };
  const syncPlanned = watchPartialInput(planned, draw);
  function draw() {
    planned.disabled = !picker.value;
    if (!picker.value) planned.value = "";
    syncPlanned();
    result.replaceChildren();
    if (!picker.value || !box.isConnected) return;
    try {
      if (planned.validity.badInput) throw Error("请填完整的拟办时间。");
      const v = openingReview(c, picker.value, planned.value || undefined);
      result.append(
        reviewBoard(c, c.time.replace("T", " ") + " · 问事盘", v.marks)
      );
      if (v.schedule) timeFacts(result, v.schedule);
      const text = document.createElement("p");
      text.textContent = v.detail;
      result.append(text);
      const notes = document.createElement("small");
      notes.textContent = v.guidance.join("");
      result.append(notes);
    } catch (e) {
      result.textContent = e.message;
    }
  }
  picker.oninput = () => {
    clearRows();
    month.disabled = run.disabled = !picker.value;
    draw();
  };
  planned.oninput = () => {
    active?.setAttribute("aria-pressed", "false");
    active = null;
    draw();
  };
  month.oninput = () => {
    clearRows();
    draw();
  };
  run.onclick = () => {
    if (!box.isConnected || !picker.value) return;
    clearRows();
    draw();
    try {
      const source = month.value,
        year = picker.value;
      const data = openingMonth(c, year, source);
      if (!data.length) {
        rows.textContent = "该月问时之后没有普通开店候选。";
        return;
      }
      const hint = document.createElement("p");
      hint.textContent =
        "共 " +
        data.length +
        " 段，截止时刻不含在内。下列时方来自普通开店筛选，冲克另查原问日与年命。点时段对照原盘，未见冲克也不直接定吉。";
      rows.append(hint);
      for (const v of data) {
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute("aria-controls", "openingResult");
        button.setAttribute("aria-pressed", "false");
        const label = document.createElement("b");
        label.textContent =
          v.time.replace("T", " ") +
          "–" +
          periodEnd(v.time) +
          " · " +
          v.direction +
          "开门 · " +
          v.pattern +
          (v.hourLabel ? " · " + v.hourLabel : "");
        const sub = document.createElement("span");
        sub.textContent = v.flags.join("，") || "未见所查冲克";
        button.append(label, sub);
        showGen(button, v.genBranches);
        button.onclick = () => {
          if (
            !button.isConnected ||
            source !== month.value ||
            year !== picker.value
          )
            return;
          active?.setAttribute("aria-pressed", "false");
          active = button;
          button.setAttribute("aria-pressed", "true");
          planned.value = v.time;
          draw();
        };
        rows.append(button);
      }
    } catch (e) {
      rows.textContent = e.message;
    }
  };
  box.append(openingExample());
  root.querySelector("article .lead").after(box);
}
