import type { Report } from "../report";

type Risk = Report["analysis"]["capacity"]["risks"][number];

export function supportEffect(r: Risk) {
  if (r.cause.includes("干")) {
    if (r.degree === 1) return "有人可以協助覆核，最後仍要由本人確認。";
    if (r.cause.includes("月干"))
      return "原來答應幫忙的人可能另有安排，批覆或轉介容易等得比預期久。";
    if (r.cause.includes("年干"))
      return "長輩或舊識能替你介紹人，未必能代對方作決定。";
    return "原先談好的支援可能只能分批到位，進度也會跟著改。";
  }
  if (r.cause.includes("日支"))
    return r.cause.includes("沖")
      ? "臨時改動行程，最容易打亂兩人原先的安排。"
      : "兩人若各以為對方會付款，可能漏繳或重複付款。";
  if (r.cause.includes("時支"))
    return "最後一步若要臨時換人，已做好的部分也可能要重做。";
  if (r.cause.includes("年支"))
    return "原來指望長輩或舊識幫忙的事，可能要自己接手。";
  return "原來分擔工作的人若臨時調走，舊事和新任務容易撞期。";
}

export function supportPeriods(d: Report, risk: Risk) {
  return risk.periods
    .map(period => {
      const phases = d.annualPeriods.find(
        p => String(p.year) === period
      )?.phases;
      const year = d.years.find(y => String(y.year) === period);
      const trigger = risk.cause[0];
      if (!phases || phases.length < 2 || year?.pillar.includes(trigger))
        return period;
      const active = phases.filter(p => p.active.includes(trigger));
      if (active.length !== 1) return period;
      if (active[0] === phases[0]) return active[0].endExclusive + " 前";
      if (active[0] === phases.at(-1)) return active[0].start + " 起";
      return period;
    })
    .join("、");
}

export function strengthReading(a: Report["analysis"]) {
  const c = a.capacity;
  const weight = (el: string) =>
    a.strengths.find(s => s.element === el)!.weight;
  const roots = c.columns.filter(q => q.root);
  const own = roots.some(q => q.area === "家裡");
  const seal = c.columns.find(q => q.isSeal);
  const income = a.routes.filter(t => t.target === "wealth");
  const skill = income.find(t => /傷官|食神/.test(t.by) && t.way === "生");
  const direct = income.some(t => t.by.startsWith("日干"));
  const day = c.columns.find(q => q.name === "日")!;
  const power = day.stem + c.me;
  const root = roots.length
    ? power +
      "在" +
      roots.map(q => q.name + "支" + q.branch).join("、") +
      "有根。"
    : power + "在四個地支裡沒有自己的根。";
  const strength = skill
    ? root +
      c.food +
      " " +
      weight(c.food) +
      " 代表才藝和產出，" +
      c.wealth +
      " " +
      weight(c.wealth) +
      " 代表財星的分量。" +
      (direct ? "你既能自己談價，也能" : "你可以") +
      "把一項技術做成看得見、能驗收的成果，按階段收款。"
    : own
      ? root + "遇到別人臨時改變計畫，你有條件把自己能決定的部分先做完。"
      : seal
        ? "有" +
          seal.name +
          "干" +
          seal.stem +
          c.seal +
          "相生，遇到陌生的事，先向有經驗的人請教，容易找到入手之處。"
        : (a.power.length
            ? "力量集中在" + a.power.join("、") + "。"
            : "力量分散在不同位置。") +
          "可把已有經驗的事先做成範例，再用它爭取下一次機會。";
  const weak =
    weight(c.seal) === 0 && seal
      ? c.seal +
        "為 0 只表示四個地支都不藏" +
        c.seal +
        "，" +
        seal.name +
        "干仍有" +
        seal.stem +
        c.seal +
        "。" +
        (roots.length === 1 && !own
          ? "唯一的根在外，容易受合作方的安排影響。"
          : "") +
        "有人牽線，未必有人能替你調人或批預算。"
      : !own
        ? root + "倚靠外面的安排時，對方一改時間，你也得跟著重排。"
        : "自己有把握做完的事，容易連別人的部分也接下來。若兩邊同時催辦，最先被擠掉的是自己的時間。";
  const watch = skill
    ? "報價先扣製作費和分成，算清自己能留下多少。若對方只想先看效果，先約好試作費和修改次數，再動手。"
    : own
      ? "有人臨時請你幫忙時，先對照自己的截止日，只答應能如期做完的那一段。"
      : "答應期限前，先問清誰能幫忙、哪天能到。若還沒回覆，就按自己一個人能完成的進度來排。";
  return { strength, weak, watch };
}
