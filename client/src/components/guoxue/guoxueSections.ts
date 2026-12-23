/**
 * 国学传统页的分页（一类一个篮子，顺序固定在 GUOXUE_SECTION_ORDER，新分页按类插入，不追加打散）。
 * 地址：?tab=match 或带 ?match=<合婚单> 时进合婚；?tab=reading 进入命书与养生；其余（含 ?job=<诊断单>）为八字诊断。
 */
import { readMatchJobId } from "./match/matchForm";

export type GuoxueSection = "diagnosis" | "match" | "reading";
export const GUOXUE_SECTION_ORDER: readonly GuoxueSection[] = ["diagnosis", "reading", "match"];
export const GUOXUE_SECTION_LABEL_ZH: Record<GuoxueSection, string> = { diagnosis: "八字诊断", reading:"命书与养生", match: "合婚" };
export const GUOXUE_SECTION_TITLE_ZH: Record<GuoxueSection, string> = { diagnosis: "盲派八字诊断", reading:"命书与养生", match: "合婚" };
export const GUOXUE_SECTION_SUBTITLE_ZH: Record<GuoxueSection, string> = {
  diagnosis: "按出生时间排盘，看一年、三年或一步大运里的走势与留意处",
  reading: "五年大势、两年逐月和每周生活安排",
  match: "两个人的盘合看：一个总结论、合适的点与互补的点、要注意的地方（每条附怎么做）、什么时候定下来",
};

export function readGuoxueSection(search: string): GuoxueSection {
  const params = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  if (params.get("job")) return "diagnosis";
  if (params.get("tab") === "reading") return "reading";
  if (params.get("tab") === "match" || readMatchJobId(search)) return "match";
  return "diagnosis";
}

/** 切分页时改写地址：去掉对方分页的单号 */
export function guoxueSectionSearch(search: string, section: GuoxueSection): string {
  const params = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  if(section==="reading"){
    params.delete("job");params.delete("match");params.set("tab","reading");
  } else if (section === "match") {
    params.delete("job");
    params.set("tab", "match");
  } else {
    params.delete("match");
    params.delete("tab");
  }
  const out = params.toString();
  return out ? `?${out}` : "";
}
