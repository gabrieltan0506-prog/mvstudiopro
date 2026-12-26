import { ganzhiFromIndex } from "../../shared/bazi/constants.ts";
import { openingReview } from "./openingReview.mjs";
import { reviewBoard } from "./reviewBoard.mjs";

// 年命只用于本人开业问事。重新起局即撤下旧盘，与普通择吉和年命辅助定位分开。
export function bindOpeningReview(root, c) {
  const box = document.createElement("details");
  box.id = "openingCase";
  box.innerHTML =
    '<summary>本人开业 · 年命与三门</summary><div class="when-pick"><label>出生年干支<select><option value="">请选择</option></select></label></div><div aria-live="polite"></div><small>王氏第九期笔记 W27 ¶1854–1860。按最初问事时间看三门与年命的关系，未核对拟办日时。</small>';
  const picker = box.querySelector("select"),
    result = box.querySelector("[aria-live]");
  for (let i = 0; i < 60; i++) {
    const { stem, branch } = ganzhiFromIndex(i);
    picker.add(new Option(stem + branch, stem + branch));
  }
  picker.oninput = () => {
    result.replaceChildren();
    if (!picker.value || !box.isConnected) return;
    try {
      const v = openingReview(c, picker.value);
      result.append(
        reviewBoard(c, c.time.replace("T", " ") + " · 问事盘", v.marks)
      );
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
