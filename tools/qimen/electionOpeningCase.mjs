import { lunarToGregorian, gregorianToLunar } from "../../shared/bazi/lunar.ts";
import { monthSpanOf } from "../../shared/bazi/timing.ts";
import { chart, branchPalace, ring } from "./chart.mjs";
import { boardExclusions, electionCalendar } from "./election.mjs";
import { chosenDirections } from "./electionItems.mjs";
import { reviewBoard } from "./reviewBoard.mjs";

// 《凤麟易理·阴盘遁甲移星换斗实战案例精解》纸366–368。
// 只知属羊，不用乙庚合反推年干。问事宫位和所列日期的普通开店筛选分开计算。
export function openingCase() {
  const board = chart("2007-06-06T11:26", "yinpan");
  const self = board.locate("辛"),
    capital = board.locate("戊");
  if (
    board.pillars.join("") !== "丁亥丙午辛未甲午" ||
    board.dun !== "阳" ||
    board.ju !== 8 ||
    self !== 2 ||
    capital !== 8 ||
    board.cells[6].door !== "开" ||
    board.cells[6].sky !== "丙"
  )
    throw Error("复排与原书开业问盘不符，暂不标注。");
  // 纸368经营证另问。原答列期限与阴历五月，午月按交节另核，不换算成领证日。
  const year = Number(board.time.slice(0, 4));
  const permit = ring.find(n => board.cells[n].god === "六合");
  const month = monthSpanOf(year, 5);
  const clash = branchPalace(month.branch);
  if (permit !== 1 || clash !== 9 || permit + clash !== 10)
    throw Error("经营证的六合宫与原书不符。");
  const license = {
    permit,
    clash,
    month,
    start: lunarToGregorian(year, 5, 1),
    endExclusive: lunarToGregorian(year, 6, 1),
    limit: gregorianToLunar(year, 7, 19),
  };
  const days = [
    ["06-25", "庚寅", "次选"],
    ["07-19", "甲寅", "首选"],
    ["08-24", "庚寅", "因读音搁置"],
    ["09-05", "壬寅", "备选"],
    ["09-17", "甲寅", "备选"],
  ].map(([date, pillar, note]) => {
    const [row] = electionCalendar("2007-" + date + "T00:00", 1).rows;
    if (row.pillar !== pillar || branchPalace(pillar[1]) !== capital)
      throw Error("复排日柱与原书有别，请复核日期。");
    return {
      date: row.date,
      pillar,
      note,
      count: row.periods.filter(p => chosenDirections(p, "launch").length)
        .length,
      // 书中上午时段紧随6月25日，没有给每个备选日分别定时。
      periods:
        date !== "06-25"
          ? []
          : row.periods
              .filter(p => p.start < "11:00" && p.endExclusive > "09:00")
              .map(p => ({
                start: p.start < "09:00" ? "09:00" : p.start,
                end: p.endExclusive > "11:00" ? "11:00" : p.endExclusive,
                hour: p.hour,
                exclusions: p.board.exclusions,
              })),
    };
  });
  return {
    board,
    license,
    marks: [
      [self, "日干辛"],
      [capital, "戊、寅日"],
      [6, "开门、丙"],
      [permit, "六合"],
      [clash, "午月"],
    ],
    exclusions: boardExclusions(board),
    days,
  };
}

export function openingExample() {
  const box = document.createElement("details");
  box.id = "openingExample";
  box.innerHTML = "<summary>王氏开业原例 · 五个寅日与普通开店筛选</summary>";
  box.ontoggle = () => {
    if (!box.open || !box.isConnected || box.childElementCount > 1) return;
    const add = (tag, text) => {
      const el = document.createElement(tag);
      el.textContent = text;
      box.append(el);
    };
    let data;
    try {
      data = openingCase();
    } catch (e) {
      add("p", e.message);
      return;
    }
    const { board, marks, exclusions, days, license } = data;
    add(
      "p",
      "《凤麟易理·阴盘遁甲移星换斗实战案例精解》第366–368页。此案只记属羊，未给完整年命。原书避丑日相冲、子日相害，另因丙入墓舍乾宫。取艮宫戊为钱，以寅日冲本人所在的坤宫。"
    );
    box.append(
      reviewBoard(
        board,
        board.time.replace("T", " ") +
          " · 开业问事复排 · " +
          board.pillars.join(" ") +
          " · 阳遁" +
          board.ju +
          "局",
        marks
      )
    );
    add(
      "small",
      "纸本第367页中格印辛，此处按引擎复排显示" +
        board.center +
        "。两者分列，未据此改盘。"
    );
    add(
      "p",
      "原问盘见" +
        exclusions.join("、") +
        "。下列开店时段数按各日自然时盘另查。原书所列日期只供对照，不写入本次择吉。"
    );
    for (const d of days) {
      add(
        "div",
        d.date +
          " " +
          d.pillar +
          " · " +
          d.note +
          " · 普通开店 " +
          d.count +
          " 段"
      );
    }
    add(
      "p",
      "原书列出6月25日，接着注明上午9至11点。这里只核这一天，不把时段套给其他日期。"
    );
    for (const p of days[0].periods)
      add(
        "div",
        p.start +
          "–" +
          p.end +
          " " +
          p.hour +
          " · " +
          (p.exclusions.join("、") || "未见整盘排除项，仍须核时方")
      );
    const { start, endExclusive, month, limit } = license;
    const date = d => d.month + "月" + d.day + "日";
    const stamp = ms =>
      new Date(ms + 28800000).toISOString().slice(0, -1).replace("T", " ");
    add("h4", "经营证 · 另核六合所在的坎一宫");
    add(
      "p",
      "原书答7月19日前可领证，并以阴历五月在离宫冲坎宫六合为据。按当年农历，五月从" +
        date(start) +
        "起，到" +
        date(endExclusive) +
        "进入六月。7月19日已是" +
        limit.monthText +
        limit.dayText +
        "。"
    );
    add(
      "p",
      "另按节月核对，" +
        month.stem +
        month.branch +
        "月在离九宫，与坎一宫相冲。北京时间从" +
        month.startJie +
        " " +
        stamp(month.start) +
        "起，到" +
        month.endJie +
        " " +
        stamp(month.end) +
        "前。"
    );
    add(
      "small",
      "书中未记实领日期。原答期限、农历月与节月分列，不能据此推定签约、开工或到账时间。"
    );
  };
  return box;
}
