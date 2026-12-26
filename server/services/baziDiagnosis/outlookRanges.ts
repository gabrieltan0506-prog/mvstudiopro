import type { BaziChart } from "../../../shared/bazi";
import {
  baziOutlookSteps,
  type BaziOutlookSpan,
} from "../../../shared/baziDiagnosis";

export type OutlookHalfRange = {
  key: string;
  luckStep: number;
  luckGanzhi: string;
  half: "stem" | "branch";
  /** 当令的那个字 */
  char: string;
  fromYear: number;
  toYear: number;
};

type LuckStepLite = {
  step: number;
  ganzhi: string;
  stem: string;
  branch: string;
  startYear: number;
  endYear: number;
};

/**
 * 往后大势的分段（纯函数，按公历年近似；交运时刻不细到月）。
 * 起算年在首步大运之前时，从首步大运算起。大运表不够长时截到表尾。
 */
export function outlookRanges(
  chart: Pick<BaziChart, "luck">,
  startYear: number,
  span: BaziOutlookSpan
): OutlookHalfRange[] {
  const steps = (chart.luck?.steps ?? []) as unknown as LuckStepLite[];
  if (!steps.length) return [];
  let idx = steps.findIndex(
    s => s.startYear <= startYear && startYear <= s.endYear
  );
  if (idx < 0) idx = startYear < steps[0]!.startYear ? 0 : -1;
  if (idx < 0) return [];
  const halvesOf = (s: LuckStepLite): OutlookHalfRange[] => [
    {
      key: `${s.ganzhi}-stem`,
      luckStep: s.step,
      luckGanzhi: s.ganzhi,
      half: "stem",
      char: s.stem,
      fromYear: s.startYear,
      toYear: s.startYear + 4,
    },
    {
      key: `${s.ganzhi}-branch`,
      luckStep: s.step,
      luckGanzhi: s.ganzhi,
      half: "branch",
      char: s.branch,
      fromYear: s.startYear + 5,
      toYear: s.endYear,
    },
  ];
  if (span === "half") {
    const all = steps.slice(idx).flatMap(halvesOf);
    // 起算年所在的那一半；剩不到一年（起算年已是这一半的最后一年）就取下一个半步
    const k = all.findIndex(
      h =>
        startYear <= h.toYear && h.toYear - Math.max(startYear, h.fromYear) >= 1
    );
    return k >= 0 ? [all[k]!] : [];
  }
  return steps.slice(idx, idx + baziOutlookSteps(span)).flatMap(halvesOf);
}
