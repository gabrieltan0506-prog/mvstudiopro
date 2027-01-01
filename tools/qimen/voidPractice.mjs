import { palaceLabels, punishedStems } from "../../shared/bazi/yinMarks.ts";
import { compass } from "../../shared/qimenFace.ts";
import { outerStems } from "../../shared/bazi/yinHidden.ts";
import { combinationBlocks } from "./combinations.mjs";

// 用户实务。只看当前核物宫，不能把对宫空亡或其他宫的击刑合在一起。
export function beforeVoidClash(cell) {
  if (!cell.void) return "";
  const marks = punishedStems(cell.n, cell).map(g => g + "击刑");
  return marks.length
    ? "实务核对 · 本宫兼空。若要冲空亡，先化解" +
        marks.join("、") +
        "，再核本方和对宫。未核清前不摆放。"
    : "";
}

// W09 ¶4707–4912、4982–5059 静物节选。只供辨认已有物件。
const clues = {
  乙: "木雕 图画 椅子",
  丙: "灯",
  丁: "灯 票据 文章",
  戊: "陶制品 瓷器",
  己: "陶制品 绳索 线团",
  庚: "石制品 金属制品",
  辛: "饰品 钥匙",
  壬: "被子 窗帘 图片",
  癸: "茶 饮品 图片",
  值符: "钱币 珠宝首饰",
  腾蛇: "绳索 灯",
  太阴: "雕琢品 金银 字画",
  六合: "盒子 伞 椅子",
  白虎: "金银 锁",
  玄武: "图片 伞",
  九地: "瓦罐 布帛",
  九天: "镜子 眼镜",
  天蓬: "伞 雨具 渔具",
  天任: "桌子 椅子 被子",
  天冲: "乐器 音响 钟",
  天辅: "风扇 窗帘 椅子",
  天英: "家用电器 影视用品",
  天芮: "书籍 瓷器 瓦罐",
  天柱: "乐器 音响 钟表",
  天心: "金银 金属器皿",
};
export function staticObjects(symbol) {
  return Object.hasOwn(clues, symbol) ? clues[symbol].split(" ") : [];
}
export function voidPlan(c, n) {
  const x = c?.cells?.[n];
  if (
    !x?.void ||
    n === 5 ||
    c.method !== "yinpan" ||
    c.manual ||
    !["question", "birth"].includes(c.purpose) ||
    palaceLabels(n, x, c.chief).join() !== "空亡"
  )
    return null;
  const other = 10 - n,
    marks = palaceLabels(other, c.cells[other], c.chief);
  const opposite =
    "对宫" +
    compass[other] +
    " · " +
    (marks.join("、") || "无四害") +
    (marks.includes("空亡") ? "。对宫空亡只标不解" : "");
  const hidden = outerStems(c).find(s => s.n === n)?.text;
  const blocks = combinationBlocks(x, c);
  if (marks.some(m => m !== "空亡"))
    blocks.push("先处理对宫刑、迫或墓中所标的项目，再复核");
  if (!hidden || hidden.includes("／")) blocks.push("暗干未定");
  if (x.god === "腾蛇" || x.sky.startsWith("庚"))
    blocks.push("本宫另有限制，须人工复核");
  const features = [];
  if (!blocks.length)
    for (const symbol of new Set([
      x.god,
      "天" + x.star,
      ...x.sky,
      ...x.ground,
      ...hidden,
    ])) {
      for (const name of staticObjects(symbol)) features.push({ symbol, name });
      if (symbol === "天辅" || symbol === "天心")
        features.push({ symbol, name: "诸葛亮像", person: true });
      if (symbol === "天蓬")
        for (const name of ["莲蓬造型", "香菇等菌类"])
          features.push({ symbol, name, practice: true });
    }
  return { opposite, blocks, features, hidden };
}
// 保守复核提示，没有分值，不能据此推断效果。
export function independent(list) {
  return list.some(a =>
    list.some(b => a.symbol !== b.symbol && a.name !== b.name)
  );
}
// 零宽字符和盲文空格不能单独算一件实物。有可见名称时保留原有字形和连接符。
export function objectName(value) {
  return /[^\s\u2800\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u.test(value)
    ? value.trim()
    : "";
}
export function appendPractice(box, c, n) {
  const plan = voidPlan(c, n);
  if (!plan) return;
  const root = document.createElement("section");
  root.className = "void-check";
  box.append(root);
  function add(tag, text, parent = root) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }
  add("strong", compass[n] + " · 原方核物");
  add("p", plan.opposite);
  if (plan.blocks.length) {
    add("p", plan.blocks.join("。") + "。保留原状。");
    return;
  }
  add(
    "p",
    "先确认此处是本次用神原宫。只勾选同一件现有实物能直接看见的特征。八门供参考，暗干" +
      plan.hidden +
      "也要核对。"
  );
  const item = add("input", "", add("label", "现场物件"));
  item.type = "text";
  item.maxLength = 32;
  item.autocomplete = "off";
  function check(label) {
    const line = add("label", label),
      input = document.createElement("input");
    input.type = "checkbox";
    line.prepend(input);
    input.disabled = true;
    return input;
  }
  const choices = plan.features.map(f =>
    check(
      f.symbol +
        " · " +
        f.name +
        (f.practice ? "（实务）" : f.person ? "（人物取象 W06）" : "")
    )
  );
  add(
    "small",
    "静物节选自 W09。实务取象另标。同一符号或同一特征不重复计算。多项互证是本工具的谨慎提示。"
  );
  const confirm = check(
    "已在现场核准本宫、方位、暗干和实物，其他条件无冲突，本次只考虑补。"
  );
  const result = add("p", "保留原状。");
  result.setAttribute("aria-live", "polite");
  root.oninput = e => {
    const name = objectName(item.value);
    for (const input of choices) {
      if (e.target === item) input.checked = false;
      input.disabled = !name;
    }
    if (e.target !== confirm) confirm.checked = false;
    const selected = plan.features.filter((_, i) => choices[i].checked);
    confirm.disabled = !name || !independent(selected);
    result.textContent = !name
      ? "保留原状。"
      : confirm.disabled
        ? "取象不足，先不补。"
        : !confirm.checked
          ? "请复核现场，暂不摆放。"
          : name +
            " · " +
            selected.map(f => f.symbol + "取" + f.name).join("、") +
            "。仅列为" +
            compass[n] +
            "原方候选，原盘仍为空亡。记录调整前后的实际变化，未改善不追加。";
  };
}
