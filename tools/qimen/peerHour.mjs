import { chart } from "./chart.mjs";
import { outerStems } from "../../shared/bazi/yinHidden.ts";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { reviewBoard } from "./reviewBoard.mjs";

// W09 ¶5256–5263 只有公历日期和宫内信息。分查公历日两端的子时，
// 用原盘暗干，不能拿寄干、试转或另一种暗干排法补齐条件。
export function peerHourMatches(c) {
  if (
    c?.purpose !== "question" ||
    c.method !== "yinpan" ||
    c.manual ||
    !c.time?.startsWith("2006-04-20T") ||
    c.cells[1].shiftedOuter !== undefined
  )
    return false;
  const [, month, day] = c.pillars;
  const cell = c.cells[9];
  return (
    day[0] === "己" &&
    cell.sky[0] === "己" &&
    month[0] === "壬" &&
    c.cells[1].sky[0] === "壬" &&
    cell.god === "六合" &&
    cell.star === "任" &&
    cell.ground[0] === "庚" &&
    outerStems(c).find(x => x.n === 9)?.text === "丁"
  );
}

export function peerHours() {
  const time = n =>
    String(Math.floor(n / 60)).padStart(2, "0") +
    ":" +
    String(n % 60).padStart(2, "0");
  return Array.from({ length: 13 }, (_, i) => {
    const start = time(Math.max(0, i * 120 - 65));
    const end = time(Math.min(1440, i * 120 + 55));
    const c = chart("2006-04-20T" + start);
    return { start, end, c, match: peerHourMatches(c) };
  });
}

export function peerExample() {
  const box = document.createElement("details");
  box.id = "peerExample";
  box.innerHTML = "<summary>教材复排 · 同校比较与学生会竞选</summary>";
  box.ontoggle = () => {
    if (!box.open || box.querySelector("p")) return;
    const rows = peerHours(),
      found = rows.filter(r => r.match);
    const intro = document.createElement("p");
    intro.textContent =
      "W09 第 5256–5263 段未记分钟。《凤麟易理·阴盘遁甲移星换斗实战技术揭秘》第386–388页载 2006 年 4 月 20 日 10:11。按北京时间核对当天 " +
      rows.length +
      " 段，含首尾两个子时片段。";
    box.append(intro);
    if (found.length !== 1) {
      intro.textContent += "未能核出唯一相符的时段，暂不列盘。";
      return;
    }
    const { start, end } = found[0];
    const c = chart("2006-04-20T10:11");
    if (
      !peerHourMatches(c) ||
      c.dun !== "阳" ||
      c.ju !== 7 ||
      c.pillars.join("") !== "丙戌壬辰己卯己巳" ||
      c.time.slice(11) < start ||
      c.time.slice(11) >= end
    ) {
      intro.textContent += "纸本问时与分段复核不符，暂不列盘。";
      return;
    }
    const title =
      "纸本问时复排 · " + c.pillars[3] + "时 " + start + " 至 " + end + " 前";
    const limits = palaceLabels(9, c.cells[9], c.chief);
    const labels = [...limits, ...c.patterns];
    const text = document.createElement("p");
    text.textContent =
      "日干己在离，月干壬在坎。坎水克离火，原例用来比较同校学业。离宫六合看人缘，天任看做事踏实，地盘庚与暗干丁看表达。";
    const caution = document.createElement("small");
    caution.textContent =
      (labels.length ? "复排另见" + labels.join("、") + "。" : "") +
      "纸本中格空白、正西外圈丙壬，复排中格丙、正西外圈壬丙。当事人只确认正准备竞选副职，未记当选结果或日期。此盘仅供对读，不改当前问时。";
    box.append(
      reviewBoard(c, title, [
        [9, "学生"],
        [1, "同校竞争者"],
      ]),
      text,
      caution
    );
  };
  return box;
}
