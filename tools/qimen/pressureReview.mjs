import { pressureGuidance } from "../../shared/qimenPressure.ts";
import { compass } from "../../shared/qimenFace.ts";
import { stemPairs } from "./combinations.mjs";

// W16 ¶4933–4973 是环境描述，不从门名反推需要移除的物件。
const examples = {
  休: "液体、布匹或衣物",
  生: "动植物或日常用品",
  伤: "有尖刺的植物或破损物件",
  杜: "书籍、帘布或瓶盖",
  景: "图画、照片或灯光",
  死: "干枯植物、玩具或杂物堆",
  惊: "风铃、钟表或音响",
  开: "金银饰品或圆形物件",
};
export function pressureNotes(cell) {
  const { n, door } = cell;
  const guidance = cell.pressure && pressureGuidance(n, door);
  if (!guidance) return [];
  const notes = [
    "环境取象 · " + examples[door] + "。仅供辨认，门迫按地支六合处理。",
    guidance,
  ];
  if (n === 1) {
    for (const [i, pair] of stemPairs(cell).entries()) {
      const note = {
        壬辛: "门窗关不严或有故障",
        丙辛: "红色的花、花生米或红小豆",
      }[pair];
      if (note)
        notes.push(
          (i ? "寄干" : "主干") + pair[0] + "加" + pair[1] + " · " + note + "。"
        );
    }
  }
  if (n === 6 && door === "景")
    notes.push(
      "乾宫先核西北方的风景画、电器或午马物象。景门取午，用未合午，东南原物保留。"
    );
  return notes;
}

// 现场反馈仅属于当前盘当前宫，不更改盘面、试排结果或择吉条件。
export function appendPressure(root, cell, available = true) {
  const notes = pressureNotes(cell);
  if (!notes.length) return;
  const panel = document.createElement("details");
  panel.dataset.pressure = String(cell.n);
  const summary = document.createElement("summary");
  summary.textContent = compass[cell.n] + cell.door + "门迫 · 现场核对";
  panel.append(summary);
  for (const note of notes) {
    const p = document.createElement("p");
    p.textContent = note;
    panel.append(p);
  }
  const outcome = document.createElement("p");
  outcome.setAttribute("aria-live", "polite");
  if (!available) {
    outcome.textContent = "此方不在可用范围，保留门迫，不作通关。";
  } else {
    const label = document.createElement("label"),
      select = document.createElement("select");
    label.textContent = "现场情况 ";
    const states = [
      ["尚未核对", "保留门迫，等待现场核对。"],
      ["没有对应物", "不另找替代品。保留门迫。"],
      ["固定设施", "保留原状，按本门合支复核。门迫仍在。"],
      [
        "找到对应物",
        "核对本门合支，原物留在原处。未复核前保留门迫。",
      ],
      ["已调整，待复核", "记录本次调整，另核现场。原盘门迫标记保留。"],
    ];
    for (const [title] of states) select.add(new Option(title, title));
    // 现场回答不属于排盘参数，避免触发父级的换方清盘。
    select.oninput = e => e.stopPropagation();
    select.onchange = () => {
      outcome.textContent = states[select.selectedIndex][1];
    };
    outcome.textContent = states[0][1];
    label.append(select);
    panel.append(label);
  }
  panel.append(outcome);
  root.append(panel);
}
