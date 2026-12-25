import { getSolarTermsOfYear } from "../../../shared/bazi/solarTerms";
import { ReadingError } from "./vault";
export function currentSolarMonth(day: string) {
  const year = Number(day.slice(0, 4));
  const term = [year - 1, year]
    .flatMap(getSolarTermsOfYear)
    .filter(t => t.isJie && t.beijingTime.slice(0, 10) <= day)
    .at(-1);
  if (!term) throw new ReadingError("无法确认本月交节时间。");
  return term.beijingTime.slice(0, 7);
}
