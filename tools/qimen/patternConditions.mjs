import { doorPhase } from "../../shared/qimenInk.ts";
import { generates } from "../../shared/bazi/constants.ts";
import { palaceHarms } from "../../shared/bazi/yinMarks.ts";
import { fortuneSeat } from "./favorableLayout.mjs";
import { additional } from "./patternBook.mjs";

// W22 ¶1077–1078 与 W15 ¶1909–1910 只核主干。地丙墓另核专格，宫级四害仍查天地盘。
export function investmentCondition(c, n) {
  const cell = c.cells[n];
  if (
    c.method !== "yinpan" ||
    c.manual ||
    !cell ||
    n === 5 ||
    cell.sky[0] + cell.ground[0] !== "戊丙"
  )
    return null;
  const limited = cell.pressure || c.marks(n, "丙").includes("入墓");
  const blocked = !limited && palaceHarms(n, cell, c.chief).length > 0;
  return {
    name: limited
      ? "戊丙遇墓迫，投资例受限"
      : blocked
        ? "戊丙投资例，本宫受阻不取"
        : "戊丙投资例，仍需核实条件",
    ref:
      "W22 ¶1077–1078、W15 ¶1909–1910" +
      (blocked ? "（另按取用宫规则排除）" : ""),
  };
}

// W22 ¶1080–1129 与 W15 ¶1912–1961 同文。仅对照主干，避免把寄干当成
// 另一个独立格局。不依格名打分，不传给择日、试转和自选局。
const refs = new Map(additional);
export function patternConditions(c, n) {
  const cell = c.cells[n];
  if (c.method !== "yinpan" || c.manual || !cell || n === 5) return [];
  const { door, god, phase } = cell,
    sky = cell.sky[0],
    ground = cell.ground[0],
    pair = sky + ground;
  const wonder = "乙丙丁".includes(sky);
  const out = [];
  const hit = (name, test, ref = refs.get(name)) => {
    if (test) out.push({ name, ref });
  };
  const example = investmentCondition(c, n);
  if (example) out.push(example);
  out.push(...localCombinations(cell, n));
  const other = "丁己癸".includes(sky);
  hit("天假", door === "景" && wonder && god === "九天");
  hit("地假", door === "杜" && other && ["九地", "太阴", "六合"].includes(god));
  hit("人假", door === "惊" && sky === "壬" && god === "九天");
  hit("神假", door === "伤" && other && god === "九地");
  hit("鬼假", door === "死" && other && god === "九地");
  hit("欢仪", wonder && n === c.chief);
  hit("奇合", ["乙庚", "丙辛", "丁壬"].includes(pair));
  hit("仪合", pair === "戊癸");
  hit("门宫和", generates(doorPhase[door], phase));
  hit("门宫义", generates(phase, doorPhase[door]));
  return out;
}

// 共用宫内组合，问事和自选布局分别决定用途。转宫后必须传入新方位。
export function localCombinations(cell, n) {
  const { door, god } = cell,
    sky = cell.sky[0],
    ground = cell.ground[0],
    pair = sky + ground;
  const good = "休生开".includes(door),
    wonder = "乙丙丁".includes(sky);
  const out = [];
  const hit = (name, test, ref = refs.get(name)) => {
    if (test) out.push({ name, ref });
  };
  hit("天遁", pair === "丙丁" && door === "生");
  hit("地遁", pair === "乙己" && door === "开");
  hit("人遁", sky === "丁" && door === "休" && god === "太阴");
  hit("风遁", sky === "乙" && good && n === 4);
  hit("云遁", pair === "乙辛" && good);
  if (pair === "乙辛" && good)
    hit("同为青龙逃走，保留两说", true, "W22 ¶1084、1131");
  hit("龙遁", sky === "乙" && good && (n === 1 || ground === "癸"));
  hit(
    "虎遁",
    (pair === "乙辛" && "休生".includes(door) && n === 8) ||
      (sky === "庚" && door === "开" && n === 7)
  );
  hit("神遁", sky === "丙" && door === "生" && god === "九天");
  hit(
    "鬼遁（原记鬼盾）",
    sky === "丁" && "杜开".includes(door) && god === "九地"
  );
  hit("三奇贵人升殿", { 乙: 3, 丙: 9, 丁: 7 }[sky] === n);
  if (wonder && good) {
    hit("真诈", god === "太阴");
    hit("休诈", god === "六合");
    hit("重诈", god === "九地");
    hit("三奇之灵（吉道清灵）", ["太阴", "六合", "九地", "九天"].includes(god));
    hit("奇游禄位", fortuneSeat(sky, n));
  }
  return out;
}

const wonderPairs = new Set(["乙己", "乙辛", "丙戊", "丙庚", "丁壬", "丁癸"]);
export const wonderPair = pair => wonderPairs.has(pair);
