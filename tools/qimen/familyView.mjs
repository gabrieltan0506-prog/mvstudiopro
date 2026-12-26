import { familySequence } from "./familySequence.mjs";

// 回查只定位原宫。换题、换人或重排时，随当前问事面板一同清除。
export function bindFamilyReview(article, c, context, jump) {
  const { key, relation, target, present } = context;
  if (
    c.method !== "yinpan" ||
    c.manual ||
    relation !== "ordinary" ||
    key === "health"
  )
    return;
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
