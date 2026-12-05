/**
 * 测试用盘：生日全是随手编的，不对应任何真人。
 */
import type { BaziMatchPerson } from "../../../shared/baziMatch";

const P = (year: number, month: number, day: number, hour: number, gender: "male" | "female"): BaziMatchPerson =>
  ({ gender, birth: { year, month, day, hour, minute: 0 }, bornInMainlandChina: true });

/** 戊辰 壬戌 辛酉 辛卯（男）：壬戌自合化木为财（贵点取戌中丁＝火）；比肩克时支卯偏财、无制无化 */
export const MALE_A = P(1988, 11, 2, 6, "male");
/** 癸酉 戊午 辛酉 壬辰（男）：无克配偶结构 */
export const MALE_B = P(1993, 6, 9, 8, "male");
/** 辛未 戊戌 癸酉 庚申（女） */
export const FEMALE_A = P(1991, 10, 30, 16, "female");
/** 戊子 丙辰 乙巳 辛巳（女）：时支巳伤官克时干辛七杀、无制无化 */
export const FEMALE_B = P(2008, 5, 5, 9, "female");
/** 庚午 己卯 己卯 己巳（男）：月支卯、时支巳为旺 */
export const MALE_C = P(1990, 3, 15, 10, "male");
