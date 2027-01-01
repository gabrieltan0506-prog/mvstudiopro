// W21 ¶77 区分单项与全局。进展快慢、问事成败和择吉分别判断。
export const wholePattern = c =>
  ["伏吟", "反吟"].find(
    label =>
      c.patterns.includes("星" + label) && c.patterns.includes("门" + label)
  );

const visibleHours = [["甲子", "甲戌"], ["甲申"], ["甲午"], ["甲辰"], ["甲寅"]];
export function isVisibleHour(c) {
  const day = c.pillars[2][0];
  return visibleHours["甲乙丙丁戊己庚辛壬癸".indexOf(day) % 5].includes(
    c.pillars[3]
  );
}

export function questionOutlook(c, key) {
  if (c.method !== "yinpan" || c.manual || !c.time || key === "health")
    return "";
  const type = wholePattern(c);
  if (!type) return "";
  const caution =
    type === "伏吟"
      ? "条件迟迟不变，反复投入也容易白忙一场。"
      : "事情虽有动静，计划却容易反复，最后可能白忙一场。";
  const contrast =
    type === "伏吟" && isVisibleHour(c)
      ? "本局兼天显时，讲义另有吉论（W22 ¶1168），两说并存，不据此断成败。"
      : "";
  return "星门全" + type + "。按实务经验，" + caution + contrast;
}
