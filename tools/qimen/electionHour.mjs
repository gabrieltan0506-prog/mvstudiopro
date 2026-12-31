import { BRANCHES } from "../../shared/bazi/constants.ts";

// 2007 年三月班笔记第 9 页、W03 ¶132–135。按日支起青龙，顺数到时支。
// 金匮、司命、勾陈用三月本字形。普通择吉按用户裁定分级，独立于各宫八神。
const start = "申戌子寅辰午申戌子寅辰午";
const names =
  "青龙 明堂 天刑 朱雀 金匮 天德 白虎 玉堂 天牢 玄武 司命 勾陈".split(" ");
const favorable = new Set(["青龙", "明堂", "金匮", "天德", "玉堂", "司命"]);

export function electionHour(pillars) {
  const day = BRANCHES.indexOf(pillars?.[2]?.[1]);
  const hour = BRANCHES.indexOf(pillars?.[3]?.[1]);
  if (day < 0 || hour < 0) throw Error("请核对择吉日支与时支");
  const name = names[(hour - BRANCHES.indexOf(start[day]) + 12) % 12];
  if (["天刑", "白虎", "朱雀"].includes(name))
    return { name, kind: "exclude", label: name + "剔除" };
  if (name === "玄武") return { name, kind: "warning", label: name + "慎用" };
  if (favorable.has(name)) return { name, kind: "good", label: "六吉·" + name };
  return { name, kind: "neutral", label: "" };
}
