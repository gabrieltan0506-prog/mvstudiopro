import { ganzhiFromIndex } from "../../shared/bazi/constants.ts";
import { openingReview } from "./openingReview.mjs";
import { reviewBoard } from "./reviewBoard.mjs";

function timeFacts(result, schedule) {
  const heading = document.createElement("h4");
  heading.textContent =
    schedule.time.replace("T", " ") +
    " · " +
    (schedule.five ? "五不遇时" : "未犯五不遇时");
  result.append(heading);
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
    '<summary>本人开业 · 年命、三门与拟办时间</summary><div class="when-pick"><label>出生年干支<select><option value="">请选择</option></select></label><label>拟办时间（北京时间，可不填）<input id="openingTime" type="datetime-local" max="2099-12-31T23:59" disabled></label></div><div id="openingResult" aria-live="polite"></div><small>王氏第九期笔记 W27 ¶1854–1860。按最初问事时间起盘，选择出生年干支后可核对拟办时间。</small>';
  const picker = box.querySelector("select"),
    planned = box.querySelector("#openingTime"),
    result = box.querySelector("#openingResult");
  planned.min = c.time;
  for (let i = 0; i < 60; i++) {
    const { stem, branch } = ganzhiFromIndex(i);
    picker.add(new Option(stem + branch, stem + branch));
  }
  picker.oninput = planned.oninput = () => {
    planned.disabled = !picker.value;
    if (!picker.value) planned.value = "";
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
  };
  root.querySelector("article .lead").after(box);
}
