import { chart } from "./chart.mjs";
import { electionGods } from "./electionGods.mjs";

// 原图自上而下、每行自左向右。纸本用单字，保留原字以便核图。
const order = [4, 9, 2, 3, 7, 8, 1, 6];
const short = {
  地: "九地",
  天: "九天",
  符: "值符",
  玄: "玄武",
  蛇: "腾蛇",
  白: "白虎",
  六: "六合",
  阴: "太阴",
};

function compare(c, printed) {
  const { head, skyStart, earthStart, cells } = electionGods(c);
  const rows = order.map((n, i) => ({ n, printed: printed[i], ...cells[n] }));
  if (!earthStart || rows.some(r => (short[r.printed] ?? r.printed) !== r.sky))
    return null;
  return { head, skyStart, earthStart, rows };
}

// 《实战技术揭秘》纸419–420、W09 ¶5510。不得把苏总的另一问当成邢总一案。
// W22 ¶1382–1404 题头只记九时。取整点复排，不补记原问分钟。
export function meetingGods(c) {
  if (
    c?.time !== "2007-04-24T19:10" ||
    c.manual ||
    c.purpose !== "question" ||
    c.method !== "yinpan" ||
    c.dun !== "阳" ||
    c.ju !== 7 ||
    c.pillars.join("") !== "丁亥甲辰戊子壬戌"
  )
    return null;
  const lesson = chart("2005-08-01T09:00");
  if (
    lesson.dun !== "阴" ||
    lesson.ju !== 4 ||
    lesson.pillars.join("") !== "乙酉癸未丁巳乙巳" ||
    lesson.center !== "乙"
  )
    return null;
  const meeting = compare(c, "地天符玄蛇白六阴");
  const fifth = compare(
    lesson,
    "太阴 腾蛇 值符 六合 九天 白虎 玄武 九地".split(" ")
  );
  return meeting && fifth ? { meeting, fifth } : null;
}
