import { findPerson } from "./relatives.mjs";

// W01 第21盘 ¶58、W09 ¶2790、2796–2798。仅按已确认的顺序回查。
// 同辈不按男女换干。婚恋由调用方确认前段已经结束，不推断关系或日期。
export function familySequence(c, options) {
  const { kind, count, present, relation } = options ?? {};
  if (
    c?.method !== "yinpan" ||
    c.manual ||
    !c.time ||
    !c.cells ||
    typeof c.locate !== "function"
  )
    throw Error("请用道家阴盘的原问事盘核对。");
  if (relation !== "ordinary" || typeof present !== "boolean")
    throw Error("请确认一般来问者及是否在场。");
  if (kind !== "siblings" && kind !== "partner")
    throw Error("请选择同辈连续追问或婚恋回查。");
  const max = kind === "siblings" ? 4 : 3;
  if (!Number.isInteger(count) || count < 1 || count > max)
    throw Error("含起点只可核对一至" + max + "位。");

  const first =
    kind === "siblings"
      ? c.pillars[1][0]
      : findPerson(c, { target: "spouse", present, relation }).stem;
  let palace = c.locate(first),
    stems = first;
  const steps = [];
  const stop = message => ({ steps, stop: message });
  while (steps.length < count) {
    const cell = c.cells[palace];
    if (!cell || typeof cell.void !== "boolean")
      return stop("原宫信息不全，请核对盘面。");
    if (steps.some(s => s.palace === palace))
      return stop("翻回已列的宫位，不能据此区分下一位，请另核身份。");
    steps.push({ stems, palace, void: cell.void });
    if (steps.length === count) break;

    // 空亡只作标记，翻下一位仍看原宫。中五寄坤两干同到一宫只列一次。
    stems = cell.ground;
    if (typeof stems !== "string" || !/^[乙丙丁戊己庚辛壬癸]{1,2}$/.test(stems))
      return stop("地盘干不明，请核对原宫。");
    const destinations = new Set();
    for (const g of stems) {
      const hits = Object.values(c.cells).filter(x => x.sky?.includes(g));
      if (hits.length !== 1) return stop("天盘同干的落宫不明，请核对原盘。");
      destinations.add(hits[0].n);
    }
    if (destinations.size !== 1)
      return stop("地盘两干分到不同宫位，暂不指定下一位。");
    palace = [...destinations][0];
  }
  return stop("");
}
