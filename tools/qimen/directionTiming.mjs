import { locateAux } from "./relatives.mjs";

// W02 ¶119–120、124–125，W09 ¶1977–1992。只取来问者本人可见座位。
// W09 ¶5510 的会议实方另走查历，不用座位给未到场的人或会议取期。
export function directionTiming(
  c,
  { present, relation = "ordinary", target = "self", seat } = {}
) {
  if (
    c?.purpose !== "question" ||
    c.method !== "yinpan" ||
    c.manual ||
    !c.time ||
    present !== true ||
    !["ordinary", "junior", "senior", "peer"].includes(relation) ||
    target !== "self" ||
    typeof seat !== "string" ||
    !seat.trim()
  )
    return null;
  const { n } = locateAux(c, { kind: "seat", value: seat });
  if (n === null) return null;
  return {
    n,
    base: c.cells[n],
    stem: null,
    role: "现场来问者（预测师" + seat.trim() + "方）",
  };
}

export function directionAnalysis(c, point, unit) {
  const label = { year: "流年", month: "节月", day: "日", hour: "时辰" };
  if (
    c?.purpose !== "question" ||
    c.method !== "yinpan" ||
    c.manual ||
    !c.time ||
    point?.topic !== "space" ||
    point.kind !== "seat" ||
    !c.cells[point.n] ||
    !Object.hasOwn(label, unit)
  )
    throw Error("请重新选择面测座位与时间尺度");
  const { n, fill, opposite } = point;
  const cell = c.cells[n];
  return [
    "限同室无遮挡、能看见来问者的面测。以预测师面向为前，前离后坎，左震右兑。图中方位按此坐标读，不能当作会议实方或出行方向（W09 ¶1977–1990）。",
    "按问时座位原宫取期，不随转宫改变。" +
      fill +
      "到" +
      cell.name +
      "宫为填实，" +
      opposite +
      "到对宫" +
      c.cells[10 - n].name +
      "宫为" +
      (cell.void ? "冲实" : "冲动") +
      "。两组都只核对这位来问者所问之事（W02 ¶119，第027段 15:27，W09 ¶1523）。",
    "远事看流年、节月，近事看日、时辰（W02 ¶42）。当前按" +
      label[unit] +
      "查看。座位不能指定唯一日期，也不能分辨已经发生还是将要发生（W03 ¶20–21）。",
  ];
}
