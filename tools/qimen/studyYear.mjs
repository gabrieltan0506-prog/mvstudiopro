import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { ganzhiFromIndex, ganzhiIndex } from "../../shared/bazi/constants.ts";
import { yearGanzhiIndex } from "../../shared/bazi/pillars.ts";
import { lichunOfYear } from "../../shared/bazi/solarTerms.ts";
import { branchPalace } from "./chart.mjs";

// W09 ¶1523、5240、5367。年支回看问事原宫。仅知干支时，不从相近年份猜轮次。
export function checkStudyYear(c, input) {
  if (c?.method !== "yinpan" || c.manual || !c.cells)
    throw Error("请先核对问事原盘");
  if (!input || typeof input !== "object" || Object.keys(input).length !== 1)
    throw Error("请单独指定干支年或立春年");
  if (Object.hasOwn(input, "pillar")) {
    const { pillar } = input;
    if (
      typeof pillar !== "string" ||
      pillar.length !== 2 ||
      ganzhiIndex(pillar[0], pillar[1]) < 0
    )
      throw Error("请核对干支年，例如甲午");
    return {
      pillar,
      n: branchPalace(pillar[1]),
      year: null,
      start: null,
      end: null,
    };
  }
  const year = input.lichunYear;
  if (
    !Object.hasOwn(input, "lichunYear") ||
    !Number.isInteger(year) ||
    year < 1901 ||
    year > 2099
  )
    throw Error("请明确指定 1901 至 2099 的立春年");
  const { stem, branch } = ganzhiFromIndex(yearGanzhiIndex(year));
  return {
    pillar: stem + branch,
    n: branchPalace(branch),
    year,
    start: lichunOfYear(year),
    end: year === 2099 ? null : lichunOfYear(year + 1),
  };
}

// W09 ¶5297–5300、5367。年支回到原盘，孩子转宫后的去处不替代其原宫。
// 刑墓标出实际天盘干，不能转嫁给年支或另一同宫用神。
export function studyYearContext(c, child, match) {
  const { n } = checkStudyYear(c, { pillar: match?.pillar });
  if (match.n !== n || !child?.stem || c.locate(child.stem) !== child.n)
    throw Error("请核对孩子和年支的原宫");
  const at = i => ({
    n: i,
    name: c.cells[i].name,
    marks: palaceLabels(i, c.cells[i], c.chief),
  });
  const student = at(child.n);
  return {
    student,
    annual: n === child.n ? student : at(n),
    same: n === child.n,
    variant: child.stem === "乙" && n === 6,
  };
}
