import { relation } from "./chart.mjs";

// W21 ¶634–639、W22 ¶1022–1027 为同一段讲义。回看原问事盘，不把到款与否转成财项。
const pairs = {
  我生: "符生使",
  克我: "使克符",
  生我: "使生符",
  我克: "符克使",
  同宫: "符使同宫",
  比和: "符使比和",
};
export function loanReview(c) {
  if (c?.method !== "yinpan" || c.manual || !c.time) return null;
  const a = c.cells[c.chief],
    b = c.cells[c.gate];
  const label = pairs[relation(a.n, b.n)];
  const vacant = [a.void && "值符", b.void && "值使"].filter(Boolean);
  const note = vacant.length
    ? vacant.join("、") + "落空，讲义按受阻看，不能只读生克。"
    : ["符使同宫", "符使比和"].includes(label)
      ? "本段没有给出这种关系的结论。"
      : ["符生使", "使克符"].includes(label)
        ? "讲义把这一组列为顺象，不能据此认定已经获批或到账。"
        : "讲义把这一组列为受阻，不能据此认定对方行骗。";
  return {
    lender: a.n,
    borrower: b.n,
    label,
    vacant,
    title: "借款复盘 · " + label,
    detail:
      "值符在" +
      a.name +
      "宫，代表出借方。值使" +
      b.door +
      "门在" +
      b.name +
      "宫，代表借款方。" +
      note,
  };
}

export function bindLoanReview(root, r, focus) {
  const v = r.data.loan;
  if (!v) return;
  const box = document.createElement("div");
  box.className = "when-pick";
  box.id = "loanReview";
  for (const [label, n] of [
    ["出借方 · 值符", v.lender],
    ["借款方 · 值使", v.borrower],
  ]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label + " · " + r.c.cells[n].name + "宫";
    button.setAttribute("aria-controls", "palaceInfo");
    button.onclick = () => focus(n);
    box.append(button);
  }
  root.querySelector(".lead .act").before(box);
}
