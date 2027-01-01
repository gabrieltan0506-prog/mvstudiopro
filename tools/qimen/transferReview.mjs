import { STEMS, tenGod } from "../../shared/bazi/constants.ts";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { relation } from "./chart.mjs";
import { tracePalace } from "./relatives.mjs";
import { reviewBoard } from "./reviewBoard.mjs";

// W21 ¶381 只论酒店转让。W09 ¶863 取正财，¶2081、2111 追后续三步。
// 不把翻宫当作时长。寄干两路并列，第一处生本人后不再向下寻找。
export function transferReview(c) {
  if (c?.method !== "yinpan" || c.manual || c.purpose !== "question" || !c.time)
    return null;
  const day = c.pillars[2][0],
    stem = STEMS.find(g => tenGod(day, g) === "正财");
  const self = c.locate(day),
    cash = c.locate(stem);
  const name = n => c.cells[n].name + "宫";
  const marks = n => palaceLabels(n, c.cells[n], c.chief);
  const rel = relation(self, cash);
  const seats = [
    ["本人" + day, self],
    ["正财" + stem, cash],
  ];
  const initial = [...new Set([self, cash])].flatMap(n =>
    marks(n).map(m => name(n) + m)
  );
  const paths = new Map();
  if (rel === "克我") {
    for (const path of tracePalace(c, stem).paths.future) {
      const steps = [];
      let from = cash;
      for (const { stem: g, n } of path) {
        const link = relation(self, n);
        steps.push({ from, n, stem: g, link, marks: marks(n) });
        if (link === "生我" || n === from) break;
        from = n;
      }
      paths.set(steps.map(s => s.stem).join(""), steps);
    }
  }
  const explain =
    rel === "克我"
      ? "正财宫克本人宫，先看转让受阻，再查翻宫后能否生本人。"
      : "两宫关系为" + rel + "，未见正财宫克本人宫，不套用本例的后续推法。";
  const detail =
    "日干" +
    day +
    "在" +
    name(self) +
    "，正财" +
    stem +
    "在" +
    name(cash) +
    "。" +
    explain +
    (initial.length ? initial.join("、") + "，保留原宫限制。" : "") +
    ([day, stem].includes("甲") ? "甲取值符宫。" : "");
  return {
    seats,
    detail,
    rel,
    paths: [...paths.values()].map(steps => {
      const blocked = initial.length > 0 || steps.some(s => s.marks.length);
      const last = steps.at(-1);
      const result =
        last.link === "生我"
          ? "第" +
            steps.length +
            "步见生本人" +
            (blocked ? "，沿途有四害，不以吉论。" : "，只记为条件变化。")
          : last.from === last.n
            ? "留在原宫，未见转为相生。"
            : "三步内未见生本人。";
      return { steps, result };
    }),
  };
}

export function bindTransfer(root, r, focus) {
  const v = r.data.transfer;
  if (!v) return;
  const box = document.createElement("div");
  box.id = "transferReview";
  const label = n => r.c.cells[n].name + "宫";
  const pick = (text, n) => {
    const el = document.createElement("button");
    el.type = "button";
    el.textContent = text;
    el.setAttribute("aria-controls", "palaceInfo");
    el.onclick = () => focus(n);
    box.append(el);
  };
  box.append(
    reviewBoard(
      r.c,
      "酒店转让 · 原问事盘",
      v.seats.map(([role, n]) => [n, role])
    )
  );
  for (const [role, n] of v.seats) pick(role + " · " + label(n), n);
  for (const [i, { steps, result }] of v.paths.entries()) {
    const title = document.createElement("p");
    title.textContent =
      (v.paths.length > 1 ? "第" + (i + 1) + "路 · " : "") + result;
    box.append(title);
    for (const [j, s] of steps.entries())
      pick(
        j +
          1 +
          " · " +
          label(s.from) +
          "地" +
          s.stem +
          " → " +
          label(s.n) +
          "天" +
          s.stem +
          " · " +
          [s.link, ...s.marks].join("、"),
        s.n
      );
  }
  root.querySelector(".lead .act").before(box);
}
