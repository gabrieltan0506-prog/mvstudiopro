import { chart, ring } from "./chart.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { bidExampleBoards } from "./shift.mjs";

// 例二原文直接点明日干我方、月干预测师。W06 ¶116、414 的电话换位不套到此例。
// 同一个丙在不同身份下分别读，未载谁代开口，不按亲属关系另换干。
export function bidShift(c) {
  const [before, after] = bidExampleBoards(c);
  const role = (label, index) => {
    const stem = c.pillars[index][0];
    const from = ring.find(n => before.cells[n].sky.includes(stem));
    const to = ring.find(n => after.cells[n].from === from);
    return { label, stem, from, to };
  };
  const principal = role("我方主事者", 2);
  const rival = role("对手", 1);
  const reader = role("预测师", 1);
  const superior = role("上级", 0);
  const matter = role("标事", 3);
  const roles = [principal, rival, reader, superior, matter];
  const host = after.cells[principal.to],
    other = after.cells[rival.to];
  if (
    principal.from !== 6 ||
    principal.to !== 2 ||
    rival.from !== 8 ||
    rival.to !== 6 ||
    matter.from !== 7 ||
    matter.to !== 9 ||
    host.sky !== principal.stem + "乙" ||
    !host.void ||
    !host.labels.includes("乙入墓") ||
    host.labels.some(x => x.startsWith(principal.stem)) ||
    !after.patterns.includes("星伏吟") ||
    !other.labels.includes(rival.stem + "入墓")
  )
    throw Error("转后宫位或干支标记与竞标代问原例不符");
  // 2026-12-27 实务裁定只适用于这次我方移坤，不能把寄干的墓安在日庚身上。
  const verdict = "本例按代问判断，我方转宫无碍。";
  return { before, after, roles, verdict };
}

export function bidShiftPanel() {
  const c = chart("2006-08-29T11:48");
  const { before, after, roles, verdict } = bidShift(c);
  const box = document.createElement("section");
  box.id = "bidShift";
  const line = (tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    box.append(el);
  };
  const marks = key => roles.map(r => [r[key], r.label]);
  line("h3", "代问竞标 · 2006 年 8 月 29 日 11:48");
  line(
    "p",
    "原例按日庚看我方主事者，月丙看对手，也看预测师。上级另取年丙。原书未交代谁代为开口。"
  );
  box.append(
    reviewBoard(
      before,
      "原盘 · " + c.pillars.join(" ") + " · " + c.dun + c.ju + "局",
      marks("from")
    )
  );
  line(
    "p",
    roles
      .map(
        ({ label, stem, from, to }) =>
          label +
          stem +
          "从" +
          before.cells[from].name +
          "到" +
          after.cells[to].name
      )
      .join("，") + "。"
  );
  box.append(reviewBoard(after, "顺转六宫 · 八宫同移", marks("to")));
  line("strong", verdict);
  line(
    "p",
    "坤二仍空，寄干乙入墓，日庚没有入墓。原书未给乙另指定人物。丙移乾六入墓，预测师也受影响。转后" +
      after.patterns.join("、") +
      "，保留盘面标记。"
  );
  line(
    "small",
    "《道家奇门风水·移星换斗法风水调理》第 7–9 页例二，转宫判断依本例实务裁定。戌亥日时指办理，未记开标、获讯时刻或中标结果。此例不改变当前问事盘或自选布局。"
  );
  return box;
}
