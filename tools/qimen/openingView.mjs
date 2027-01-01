import { earthGodLabel } from "./electionGods.mjs";
import { periodEnd } from "./election.mjs";
import { openingExample } from "./electionOpeningCase.mjs";
import { ganzhiFromIndex } from "../../shared/bazi/constants.ts";
import { openingChoice, openingReview } from "./openingReview.mjs";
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

function gateGods({ skyGod, earthGod }) {
  return ["天盘" + skyGod, earthGodLabel(earthGod)].filter(Boolean).join(" · ");
}

function timeFacts(result, schedule, picked) {
  const heading = document.createElement("h4");
  const parts = [schedule.time.replace("T", " ")];
  if (picked) parts.unshift("本月开业首选");
  if (schedule.dateExclusion)
    parts.push(schedule.dateExclusion + "（奇门催运纳吉）");
  // 先列拟办时的整局限制。时神只作分项，六吉不能覆盖伏反吟或五不遇时。
  if (schedule.exclusions.length)
    parts.push(
      "奇门催运纳吉整局不取（" + schedule.exclusions.join("、") + "）"
    );
  if (schedule.launchLimit)
    parts.push("普通开店未入选（" + schedule.launchLimit + "）");
  if (!schedule.five) parts.push("未犯五不遇时");
  if (schedule.hourLabel) parts.push("时神" + schedule.hourLabel);
  heading.textContent = parts.join(" · ");
  const gate = document.createElement("p");
  gate.className = "opening-gate";
  const { launch } = schedule;
  gate.textContent =
    "拟办时盘 · " +
    launch.direction +
    "开门 · " +
    gateGods(launch) +
    (launch.pattern
      ? " · 普通开店取" +
        launch.pattern +
        "。本段至 " +
        periodEnd(schedule.time) +
        "，不含截止时刻。"
      : " · 普通开店不取");
  result.append(heading, gate);
  if (schedule.dayFit) {
    const fit = document.createElement("p");
    fit.textContent = schedule.dayFit.text;
    result.append(fit);
  }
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
    "按拟日、拟时地支标原宫。干克只查拟办天干克问事日干或年命干。五不遇时只比拟办时干与拟办日干。手填时刻只作复核。";
  result.append(limits);
}

// 沿用手动换月时的清理规则。同月回看保留年命、月表与已点选的复核结果。
export function openOpeningMonth(box, target) {
  const month = box.querySelector("#openingMonth");
  if (month.value !== target) {
    month.value = target;
    month.dispatchEvent(new Event("input"));
  }
  box.open = true;
  box
    .querySelector(month.disabled ? "#openingYear" : "#openingBatch button")
    .focus();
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
    '<div class="when-pick"><label>开业月份<input id="openingMonth" type="month" max="2099-12" disabled></label><button type="button" disabled>选本月开业吉时</button></div><div aria-live="polite" id="openingRows"></div>';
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
      if (v.exclusions.length) {
        const origin = document.createElement("p");
        origin.id = "openingOrigin";
        origin.textContent =
          "原问局见" +
          v.exclusions.join("、") +
          "。拟办时段另起盘核对。" +
          (v.dayRule
            ? "W27 第 1859 段记伏吟选冲日、反吟选合日。" + v.dayRule.text
            : "");
        result.append(origin);
      }
      result.append(
        reviewBoard(c, c.time.replace("T", " ") + " · 问事盘", v.marks)
      );
      // 拟日、拟时在此只标回原宫。普通开店的取舍仍由下方拟办盘单独判断。
      if (v.palaceNotes.length) {
        const limits = document.createElement("div");
        limits.className = "opening-limits";
        const title = document.createElement("b");
        title.textContent = "原问盘 · 所标宫位的限制";
        limits.append(title);
        for (const { n, text } of v.palaceNotes) {
          const row = document.createElement("div");
          const roles = v.marks
            .filter(([id]) => id === n)
            .map(([, label]) => label);
          row.textContent = roles.join("、") + " · " + text;
          limits.append(row);
        }
        result.append(limits);
      }
      if (v.schedule) {
        timeFacts(result, v.schedule, active?.id === "openingPick");
        const support = document.createElement("p");
        support.className = "opening-support";
        support.textContent =
          "原问宫位复核 · " + v.support.reason + "此项不抵销其他限制。";
        result.append(support);
      }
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
      if (!warning.hidden) return;
      const {
        rows: data,
        pick,
        reason,
        comparisons,
      } = openingChoice(c, year, source);
      const hint = document.createElement("p");
      hint.textContent = pick
        ? "本月普通开店共 " +
          data.length +
          " 段。以下按北京时间，截止时刻不含在内。"
        : "本月未选出开业吉时。" +
          reason +
          (data.length
            ? "下列时段仅供复核，截止时刻不含在内。"
            : "可换月再查。");
      rows.append(hint);
      for (const v of data) {
        const button = document.createElement("button");
        const preferred = pick?.slot === v;
        if (preferred) button.id = "openingPick";
        button.type = "button";
        button.setAttribute("aria-controls", "openingResult");
        button.setAttribute("aria-pressed", "false");
        const label = document.createElement("b");
        label.textContent =
          (preferred ? "开业首选 · " : "") +
          v.time.replace("T", " ") +
          "–" +
          v.endExclusive;
        label.append(
          preferred ? document.createElement("br") : " · ",
          v.direction +
            "开门 · " +
            v.pattern +
            (v.hourLabel ? " · 时神" + v.hourLabel : "")
        );
        const sub = document.createElement("span");
        sub.textContent = preferred
          ? "日时未见所查冲克。" + pick.reason
          : v.flags.join("，") || "未见所查冲克";
        if (v.dayFit) sub.textContent += "　" + v.dayFit.text;
        const compared = comparisons.find(test => test.slot === v);
        if (compared && !preferred) {
          sub.textContent += (v.dayFit ? " " : "。") + compared.reason;
          if (!compared.missing.length && pick)
            sub.textContent +=
              compared.birthCount < pick.birthCount
                ? "首选的日、时中，有更多项生扶或比和年命。"
                : "条件相同，先取较早时段。";
        }
        const gods = document.createElement("span");
        gods.textContent = gateGods(v);
        button.append(label, gods, sub);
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
        if (preferred) hint.after(button);
        else rows.append(button);
      }
      if (data.length) {
        const note = document.createElement("small");
        note.textContent =
          "按王氏 W27 第 631、1855–1860 段复核。首选只取原问开门生年命，拟日、拟时逐一按地支落宫看生扶或比和，优先年命。同等条件取较早一段。点时段可回看原问盘。";
        rows.append(note);
      }
    } catch (e) {
      rows.textContent = e.message;
    }
  };
  box.append(openingExample());
  root.querySelector("article .lead").after(box);
  return () => {
    if (!rows.childElementCount) return;
    clearRows();
    draw();
  };
}
