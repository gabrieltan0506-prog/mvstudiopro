import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { ganzhiFromIndex, ganzhiIndex } from "../../shared/bazi/constants.ts";
import { yearGanzhiIndex } from "../../shared/bazi/pillars.ts";
import { lichunOfYear } from "../../shared/bazi/solarTerms.ts";
import { branchPalace } from "./chart.mjs";

// W09 ¶1523、5240、5367。年支回看问事原宫。仅知干支时，不从相近年份猜轮次。
export function checkStudyYear(c, input) {
  if (c?.method !== "yinpan" || c.manual || !c.time || !c.cells)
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
    throw Error("请核对学生和年支的原宫");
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

// 仅知公历日期时，不能把交立春的整天指定为某一年。沿用北京时间整秒输入。
export function checkStudyDate(c, date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw Error("请填完整的公历日期");
  const year = Number(date.slice(0, 4));
  const midnight = Date.parse(date + "T00:00:00Z");
  if (
    !Number.isFinite(midnight) ||
    new Date(midnight).toISOString().slice(0, 10) !== date ||
    year < 1901 ||
    year > 2099
  )
    throw Error("请核对公历日期，支持 1901 至 2099 年");
  const start = midnight - 8 * 3600000,
    end = start + 86400000;
  const spring = Math.ceil(lichunOfYear(year) / 1000) * 1000;
  const boundaries =
    spring > start && spring < end ? [start, spring, end] : [start, end];
  return boundaries.slice(0, -1).map((from, i) => {
    const { stem, branch } = ganzhiFromIndex(
      yearGanzhiIndex(from < spring ? year - 1 : year)
    );
    const { pillar, n } = checkStudyYear(c, { pillar: stem + branch });
    return { pillar, n, start: from, endExclusive: boundaries[i + 1] };
  });
}
