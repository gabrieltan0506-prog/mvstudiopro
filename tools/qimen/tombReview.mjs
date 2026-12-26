import { palaceHarms, palaceLabels } from "../../shared/bazi/yinMarks.ts";

// 研习层只复核原盘。W03 14:02 讲对宫，W04 48:59–49:04 和 W29 ¶679 另查对宫限制。
// W39 ¶564 的龙是书房戊墓原例，不能借该例修改第十讲的入墓表。
const pairs = {
  2: ["东北", "丑冲未"],
  6: ["东南", "辰冲戌"],
  8: ["西南", "未冲丑"],
};

// 《神奇之门》¶952 是通则。分开对宫到支和墓支六冲，不参与取期、评分或到账判定。
export function tombBranch(pan, n, branch) {
  if (
    pan.method !== "yinpan" ||
    pan.manual ||
    !Number.isInteger(n) ||
    !pairs[n]
  )
    return "";
  const opposite = { 2: "丑寅", 6: "辰巳", 8: "未申" }[n];
  if (![...opposite].includes(branch)) return "";
  const affected = palaceLabels(n, pan.cells[n], pan.chief).filter(m =>
    m.endsWith("入墓")
  );
  if (!affected.length) return "";
  const clash = pairs[n][1];
  return (
    pan.cells[n].name +
    "宫" +
    affected.join("、") +
    "，" +
    (branch === clash[0]
      ? clash + "，可对照冲墓"
      : branch + "到对宫，未冲墓支" + clash[2])
  );
}

// 东南双物是实务补充。只在两宫分别单见该刑、墓时展示，不能借其他干、暗干或异文触发。
export function pairedReview(pan, n) {
  if (pan.method !== "yinpan" || (n !== 4 && n !== 6)) return "";
  const marks = i => palaceLabels(i, pan.cells[i], pan.chief).join("、");
  if (marks(4) !== "壬击刑" || marks(6) !== "丙入墓") return "";
  return (
    renRemoval +
    "另选补法（实务补充） · 现场核实方位与原有物件后，东南同摆一只鸡和一尊龙。鸡取酉象，以辰酉合应巽宫壬击刑；龙取辰象，以辰戌冲应乾宫丙入墓。原盘仍标刑、墓，另行复验。"
  );
}

export function tombReview(pan, n) {
  if (pan.method !== "yinpan" || !Number.isInteger(n) || !pairs[n]) return "";
  const buried = palaceHarms(n, pan.cells[n], pan.chief)
    .filter(h => h.mark === "入墓")
    .map(h => h.stem);
  if (!buried.length) return "";
  const other = pan.cells[10 - n];
  const flags = palaceLabels(10 - n, other, pan.chief);
  const [direction, clash] = pairs[n];
  const conflict = flags.some(f => f === "门迫" || f.endsWith("击刑"));
  const review =
    n === 6 && pairedReview(pan, n)
      ? "见壬击刑，须同时核对刑、墓两处。"
      : flags.length
        ? "见" +
          flags.join("、") +
          "。" +
          (conflict
            ? "先核对迫、刑所涉的门或干及现场实物，暂不建议直接冲墓。"
            : "对宫另有限制，须现场复核，不能直接认定冲开。")
        : "未见四害。现场再核方位，所加符号须避开门迫、击刑。";
  const example =
    n === 6
      ? "书房例用一尊龙取辰象，原例是戊，借看丙墓仅作类比（W39 ¶564）。"
      : n === 8 && other.door === "伤"
        ? "原例有伤门随冲而来的情形（W28 ¶37）。"
        : "";
  return (
    "出墓复核 · " +
    buried.join("、") +
    "入墓，按" +
    clash +
    "查对宫。" +
    direction +
    other.name +
    "宫" +
    review +
    example +
    "原盘仍标墓，冲动不等于转吉。"
  );
}

// W03 ¶169–171 原例是癸，W09 ¶1501、1505–1506 给壬的象意。仅列可逆的类推，不拆固定设施。
export const renRemoval =
  "不添摆件可单选拆法。先看东南有无闲置的流水装饰、鱼形或荷花摆件。确有对应且碍事的，先将一件移出东南收好，不必丢弃。没有就不动，不拆管线，不动活物。不能仅凭冰箱制冷就取壬，不据此搬动家电。饮料可取癸，不作为壬击刑的拆除对象。这是按壬象类推，拆与补不同时做。";

export function stemRoles(chart, pan, n, stem) {
  if (
    !chart ||
    pan.method !== "yinpan" ||
    pan.manual ||
    !palaceLabels(n, pan.cells[n], pan.chief).includes(stem + "击刑")
  )
    return "";
  const roles = chart.pillarNames
    .map(k => chart.pillars[k])
    .filter(p => p.stem === stem && p.name !== "day")
    .map(p => p.label + stem + "为" + p.stemTenGod);
  if (!roles.length) return "";
  const locations = [];
  for (const [key, label] of [
    ["sky", "天盘"],
    ["ground", "地盘"],
  ]) {
    const c = Object.values(pan.cells).find(x => x?.[key]?.includes(stem));
    if (!c) continue;
    const marks = palaceLabels(c.n, c, pan.chief);
    locations.push(
      label +
        stem +
        "在" +
        c.name +
        "宫" +
        (marks.length ? "，本宫见" + marks.join("、") : "，本宫未见四害")
    );
  }
  return (
    "八字" +
    roles.join("、") +
    "。" +
    locations.join("。") +
    "。击刑只记在实际落宫，不能据此认定八字十神受损。"
  );
}
