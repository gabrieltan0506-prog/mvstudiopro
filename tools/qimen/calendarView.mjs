import {
  compass,
  faceLines,
  edgeLabels,
  horseLabel,
} from "../../shared/qimenFace.ts";
import { coloredStems } from "../../shared/qimenInk.ts";
import { coloredSymbol } from "./electionView.mjs";
import { chart, ring } from "./chart.mjs";
import { route } from "./read.mjs";
import { checkMeetingDay, contestRoles } from "./calendarReview.mjs";

// W21 ¶1239–1261 是一场有明确盘头的比赛。原案保留日干原宫，
// 客方逢空远转，只在独立案盘标记，不能改掉当前盘的通用伏吟走法。
function sportCase(text) {
  const c = chart("2005-10-02T19:17");
  const { a, b, crowd } = contestRoles(c, true);
  const transfer = route(c, b.n, false);
  if (
    a.n !== 3 ||
    crowd.n !== 3 ||
    b.n !== 2 ||
    transfer.reason !== "空亡" ||
    transfer.dest !== 1
  )
    return "<p>原例盘面待复核。</p>";
  const cells = [4, 9, 2, 3, 5, 7, 8, 1, 6].map(n => {
    if (n === 5)
      return (
        '<div data-n="5" data-slot="5">' + coloredStems(c.center) + "</div>"
      );
    const label =
      n === a.n
        ? "主队 · 观众"
        : n === b.n
          ? "客队"
          : n === transfer.dest
            ? "客转入"
            : "";
    return (
      '<div data-n="' +
      n +
      '" data-slot="' +
      n +
      '">' +
      faceLines(c.cells[n], n === c.chief, text) +
      '<span class="qf-note">' +
      label +
      "</span></div>"
    );
  });
  return (
    '<details id="sportCase"><summary>原案复盘 · 2005 年 10 月 2 日 19:17</summary><p>' +
    c.pillars.join("　") +
    '</p><div class="elec-board" data-face="yinpan">' +
    cells.join("") +
    edgeLabels(c) +
    horseLabel(Object.values(c.cells)) +
    "</div><p>开局看日干己与月干乙，主队震木克客队坤土。时干甲随值符，观众也在震。</p><p>后段只将客队由空宫坤转到坎。坎水生震木，子卯又相刑。书中记客队后来居上，没有给出转折分钟。</p><small>W21 ¶1239–1261。此例保留主队原宫，原述的刑与通用干刑标记有别。只复盘本场。</small></details>"
  );
}
export function bindCalendarReview(r, root, text, show) {
  const { data, c, positions } = r;
  if (!data.studyYears && !data.meeting && !data.contest) return;
  const box = document.createElement("section");
  box.id = "calendarReview";
  root.querySelector("article .lead").after(box);
  const row = (n, label) => {
    const cell = c.cells[n];
    return (
      '<button type="button" class="review-row" data-review="' +
      n +
      '" aria-controls="palaceInfo"><span>' +
      text(label) +
      "</span><span>" +
      compass[n] +
      " · " +
      coloredSymbol(cell.door) +
      " · " +
      coloredSymbol(cell.star, true) +
      " · " +
      cell.god +
      "</span></button>"
    );
  };
  if (data.studyYears) {
    box.innerHTML =
      "<h3>学业 · 逐年对照</h3><p>孩子取" +
      text(positions[0].stem) +
      "，原宫在" +
      compass[positions[0].n] +
      "。每年另看年支落在这张问事盘的哪一宫。点一行查看原盘。</p>" +
      data.studyYears
        .map(v =>
          row(
            v.n,
            v.year +
              " " +
              v.pillar +
              (v.offset === 0 ? " · 当年" : v.offset === 1 ? " · 次年" : "")
          )
        )
        .join("") +
      "<small>立春换年。可核对转学、学习节奏和考试记录，不由年支推断录取日期或分数。W09 ¶1523、5297–5300、5367、5382。</small>";
  } else if (data.meeting) {
    box.innerHTML =
      '<h3>会议 · 日期与实方</h3><p>已知会议日期和实际方向时，可核对日支是否填实该方。座位不代入。</p><div class="when-pick"><label>会议日期<input type="date" min="1901-01-01" max="2099-12-31" id="meetingDate"></label><label>实际方位<select id="meetingDirection"><option value="">请选择</option>' +
      ring
        .map(n => '<option value="' + n + '">' + compass[n] + "</option>")
        .join("") +
      '</select></label></div><div id="meetingResult" aria-live="polite"></div><small>按北京时间当日日间核对，不作吉日推荐。22:55 起交次日。W09 ¶5510。</small>';
    const date = box.querySelector("#meetingDate"),
      direction = box.querySelector("#meetingDirection"),
      result = box.querySelector("#meetingResult");
    box.oninput = () => {
      result.replaceChildren();
      if (!date.value || !direction.value) return;
      try {
        const v = checkMeetingDay(c, date.value, Number(direction.value));
        result.innerHTML = row(
          v.n,
          v.pillar + "日 · " + (v.match ? "填实" : "未填实") + compass[v.target]
        );
      } catch (e) {
        result.textContent = e.message;
      }
    };
  } else {
    const { a, b, crowd, interaction } = data.contest;
    const note = {
      我克: "前者克后者",
      克我: "后者克前者",
      我生: "前者生后者",
      生我: "后者生前者",
      同宫: "双方同宫",
      比和: "两宫比和",
    }[interaction];
    box.innerHTML =
      "<h3>竞赛 · 原宫对照</h3>" +
      [a, b, crowd]
        .map((v, i) => row(v.n, v.label + " · " + "日月时"[i] + v.stem))
        .join("") +
      "<p>先对照前两行，" +
      note +
      "。赛场和观众另看，不据此判胜负或转折时间。</p><small>W09 ¶5468。点一行查看本次问事盘。</small>" +
      sportCase(text);
  }
  box.onclick = e => {
    const item = e.target.closest("[data-review]");
    if (item && box.isConnected) show(Number(item.dataset.review));
  };
}
