import { route } from "./read.mjs";
import { partnerStem } from "./relatives.mjs";
import { familySequence } from "./familySequence.mjs";

// 连续追问只定位原宫，另问父亲可对照近远。换题、换人或重排时，随当前问事面板一同清除。
export function bindFamilyReview(article, c, context, jump) {
  const { key, relation, target, present } = context;
  if (
    c.method !== "yinpan" ||
    c.manual ||
    relation !== "ordinary" ||
    key === "health"
  )
    return;
  if (target === "self" && c.purpose === "question")
    article.append(fatherReview(c, jump));
  if (key === "love" && ["self", "spouse"].includes(target)) add("partner");
  if (["self", "brother", "sister"].includes(target)) add("siblings");

  function add(kind) {
    const partner = kind === "partner";
    const box = document.createElement("details");
    box.dataset.family = kind;
    const make = (tag, label, parent = box) => {
      const el = document.createElement(tag);
      el.textContent = label;
      if (tag === "button") el.type = "button";
      parent.append(el);
      return el;
    };
    make("summary", partner ? "按先后回查感情经历" : "连续问兄弟姐妹");
    make(
      "p",
      partner
        ? "从来问者的合干起查。仅核对已知经历，不推定另有对象。"
        : "从月干起，按追问顺序逐宫核对，不分男女。起点不指定给哪位手足。"
    );
    const route = make("div", "");
    route.setAttribute("aria-live", "polite");
    const actions = make("div", "");
    const next = make(
      "button",
      partner ? "确认这段已结束，查下一段" : "再翻一宫",
      actions
    );
    const undo = make("button", "退回一步", actions);
    next.dataset.familyNext = "";
    undo.dataset.familyUndo = "";
    make(
      "small",
      "点选可回看九宫。○ 为空亡，保留原宫。此处不改变上方单问及应期。"
    );
    let count = 1;
    function update() {
      const { steps, stop } = familySequence(c, {
        kind,
        count,
        present,
        relation,
      });
      route.replaceChildren();
      steps.forEach(({ stems, palace, void: empty }, i) => {
        const title = partner ? "第" + (i + 1) + "段" : i ? "翻" + i : "月干";
        const button = make(
          "button",
          title +
            " · " +
            stems +
            " " +
            c.cells[palace].name +
            (empty ? " ○" : ""),
          route
        );
        button.dataset.familyPalace = palace;
        button.setAttribute("aria-controls", "palaceInfo");
        button.onclick = () => jump(palace);
      });
      next.disabled = !!stop || count >= (partner ? 3 : 4);
      undo.disabled = count === 1;
      if (stop) make("p", stop, route);
      else if (next.disabled) make("small", "已到本例的回查范围。", route);
    }
    next.onclick = () => {
      count++;
      update();
      if (next.disabled) undo.focus();
    };
    undo.onclick = () => {
      count--;
      update();
      if (undo.disabled) next.focus();
    };
    update();
    article.append(box);
  }
}

// W27 ¶928 的先问法只供另问核对。主问仍由 findPerson 按 W09 辨认。
function fatherReview(c, jump) {
  const box = document.createElement("details");
  box.dataset.family = "father";
  box.innerHTML = `<summary>本盘另问父亲</summary>
    <p>原问是另一件事，谈到父母时先问父亲。按先问法，年干看父亲，合干看母亲。换事不用接着翻宫。</p>
    <label>父亲本人<select><option value="here">在场</option><option value="away">不在场</option></select></label>
    <div aria-live="polite"></div>
    <small>W27 第 928 段列有多种取法。正式代问请在上方选父亲，按日干阴阳分人（W09 第 1974 段）。这里只回看原盘，不改原问和应期。</small>`;
  const select = box.querySelector("select");
  const result = box.querySelector("div");
  const year = c.pillars[0][0];
  const other = partnerStem(year);
  const n = c.locate(year);
  function show(label, palace) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.familyPalace = palace;
    button.setAttribute("aria-controls", "palaceInfo");
    button.textContent = label + " · " + c.cells[palace].name + "宫";
    button.onclick = () => jump(palace);
    result.append(button);
  }
  const label = stem => (stem === "甲" ? "甲随值符" : stem);
  function update() {
    result.replaceChildren();
    show("父亲年干" + label(year), n);
    const path = route(c, n, select.value === "here");
    if (path.reason) show("父亲" + path.method, path.dest);
    show("母亲合干" + label(other) + "原宫", c.locate(other));
  }
  select.oninput = update;
  update();
  const example = document.createElement("p");
  example.textContent =
    "W21 第 356–359 段先问婚姻、事业和买房，再看父亲年乙、母亲合干庚。原图 2005 年 12 月 5 日 10:59 用丁巳时，乙在离、庚在乾。本页阴盘自 10:55 起用戊午时，按本页实际时刻排盘。另例第 477 段则取乙为母、庚为父，不能把年干固定指为父亲。";
  box.append(example);
  return box;
}
