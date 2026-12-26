import { palaceHarms, palaceLabels } from "../../shared/bazi/yinMarks.ts";

// 研习层只复核原盘。W03 14:02 讲对宫，W04 48:59–49:04 和 W29 ¶679 另查对宫限制。
// W39 ¶564 的龙是书房戊墓原例，不能借该例修改第十讲的入墓表。
const pairs = {
  2: ["东北", "丑冲未"],
  6: ["东南", "辰冲戌"],
  8: ["西南", "未冲丑"],
};

// 东南双物是实务补充。只在两宫分别单见该刑、墓时展示，不能借其他干、暗干或异文触发。
export function pairedReview(pan, n) {
  if (pan.method !== "yinpan" || (n !== 4 && n !== 6)) return "";
  const marks = i => palaceLabels(i, pan.cells[i], pan.chief).join("、");
  if (marks(4) !== "壬击刑" || marks(6) !== "丙入墓") return "";
  return "实务补充 · 现场核实方位与原有物件后，东南同摆一只鸡和一尊龙。鸡取酉象，以辰酉合应巽宫壬击刑；龙取辰象，以辰戌冲应乾宫丙入墓。原盘仍标刑、墓，另行复验。";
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
