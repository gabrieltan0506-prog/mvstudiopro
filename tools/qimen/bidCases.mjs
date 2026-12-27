import { bidShiftPanel } from "./bidShift.mjs";
import { bidDay, bidDayBoards } from "./bidDay.mjs";
import { chart, ring } from "./chart.mjs";
import { route } from "./read.mjs";
import { reviewBoard } from "./reviewBoard.mjs";

// W14 ¶903–988 只记时辰，取时辰内整点复排，不将中点当成原问时。
// ¶990 开始是另一件事，正文和表头分列，不借用上一案的日月取人。
const cases = [
  ["2006-01-18T12:00", "1 月 18 日午时", "乙酉己丑丁未丙午", 3, "903–925"],
  ["2006-01-23T12:00", "1 月 23 日午时", "乙酉己丑壬子丙午", 8, "926–946"],
  ["2006-02-06T16:00", "2 月 6 日申时", "丙戌庚寅丙寅丙申", 3, "947–966"],
  ["2006-02-12T10:00", "2 月 12 日巳时", "丙戌庚寅壬申乙巳", 7, "967–988"],
  ["2005-11-19T10:10", "另案 · 正文 10:10", "乙酉丁亥丁未乙巳", 8, "990–1008"],
  ["2005-11-19T10:58", "另案 · 表头 10:58", "乙酉丁亥丁未乙巳", 8, "990–1008"],
];
export function bidCase(i) {
  if (!Number.isInteger(i) || !cases[i]) throw Error("请选择教材记录");
  const [time, label, pillars, ju, ref] = cases[i];
  const c = chart(time);
  const bid = i < 4;
  const same =
    c.pillars.join("") === pillars &&
    c.ju === ju &&
    c.dun === (bid ? "阳" : "阴");
  const marks = [];
  const head =
    (bid ? "2006 年 " : "2005 年 11 月 19 日 ") +
    label +
    " · " +
    c.pillars.join(" ") +
    " · " +
    c.dun +
    c.ju +
    "局";
  if (same !== (i !== 3 && i !== 5))
    return {
      c,
      head,
      marks,
      ref,
      same,
      note: "复排和已核记录不一致，暂停本例取用，待核原图。",
    };
  let note, comparison;
  if (!bid) {
    note =
      "另一项目只说几个月后回访，未记结果发生日期。" +
      (same
        ? "正文时刻与图中乙巳时、阴八局相符。"
        : "表头已过 10:55，按本项目提前五分钟交时，复排进入午时。原图仍记乙巳时、阴八局。");
  } else if (!same) {
    comparison = bidDay(c);
    if (!comparison)
      return {
        c,
        head,
        marks,
        ref,
        same,
        note: "三法复排与已核记录不一致，暂停本例对照。",
      };
    note =
      "按年支、农历月日与时支取数，" +
      c.four.join("＋") +
      "＝" +
      c.sum +
      "。同一巳时，拆补、置闰均为阳五局。三法均见乙在震三宫落空，申日未直接冲填，与原图有别，不计应期命中。";
  } else {
    const [self, rival, matter] = [2, 1, 3].map(k => c.locate(c.pillars[k][0]));
    marks.push([self, "我方"], [rival, "对手"], [matter, "标事"]);
    if (i === 0) {
      const near = route(c, matter, true),
        far = route(c, matter, false);
      marks.push([near.dest, "在场"], [far.dest, "离场"]);
      note =
        "时干丙在震宫落空。若人在场，近空转" +
        c.cells[near.dest].name +
        "宫。原案当事人临时离场，按远空转" +
        c.cells[far.dest].name +
        "宫。两条路径只取其一。";
    } else if (i === 1) {
      const far = route(c, rival, false);
      marks.push([far.dest, "对手转入"]);
      note =
        "对手己在艮宫落空，转看" +
        c.cells[far.dest].name +
        "宫，与我方同宫。原图马星在" +
        c.cells[ring.find(n => c.cells[n].horse)].name +
        "宫，正文却说对手临马。马星按图保留。";
    } else
      note =
        "日干、时干同为丙，同在艮宫。对手月干庚在兑宫，景门受迫。三项身份分列，同宫只看一次。";
  }
  return { c, head, marks, note, same, ref, comparison };
}

export function bidCases() {
  const box = document.createElement("details");
  box.id = "bidCases";
  box.innerHTML =
    '<summary>教材对照 · 竞标问局与代问转宫</summary><p>同一竞标四次问局，第四次对照原图与复排。另两案分别核对交时与代问转宫。</p><label>原书记录<select></select></label><div aria-live="polite"></div>';
  const pick = box.querySelector("select"),
    result = box.querySelector("div");
  cases.forEach(([, name], i) => pick.add(new Option(name, String(i))));
  pick.add(new Option("另案 · 2006 年 8 月 29 日代问转宫", "shift"));
  function show() {
    result.replaceChildren();
    if (pick.selectedIndex < 0) return;
    if (pick.value === "shift") {
      try {
        result.append(bidShiftPanel());
      } catch (error) {
        result.textContent = error.message;
      }
      return;
    }
    const { c, head, marks, note, same, ref, comparison } = bidCase(
      pick.selectedIndex
    );
    const p = document.createElement("p"),
      source = document.createElement("small");
    p.textContent = note;
    source.textContent =
      "W14 第 " +
      ref +
      " 段 · " +
      (same ? "四柱与局数相符" : "仅展示自动复排，和原图有别");
    if (comparison) {
      const day = document.createElement("p");
      day.textContent =
        "2006 年 2 月 12 日巳时 · " +
        c.pillars.join(" ") +
        "。当晚获讯，时刻未载。按本项目阴盘 22:55 换日，无法确认获讯时是否仍属壬申日，也不据此推开标时刻。电话问标，W14 第 986–987 段仍按日干看我方，W06 第 409、414 段所记企业电话问事则对调日月。三图按原例标人，分歧待核。";
      source.textContent =
        "W14 第 967–988 段与《帝王之术》第 277–278 页同记「申日冲动，艮宫填实」。按宫支，申在坤，冲对宫艮。两份原图坤宫地盘均写壬丙。";
      result.append(day, bidDayBoards(comparison), source, p);
    } else result.append(reviewBoard(c, head, marks), p, source);
  }
  pick.onchange = show;
  box.ontoggle = () => {
    if (box.open && !result.childElementCount) show();
  };
  return box;
}
