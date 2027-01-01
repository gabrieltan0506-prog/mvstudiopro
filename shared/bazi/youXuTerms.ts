import type { RelationConditionStatus } from "./relations";

// 盲派第4课 37:05，总则156。内部仍以 harm 记录候选，未成立时不能展示成相穿。
export function youXuTerms(status: RelationConditionStatus) {
  if (status === "notMet")
    return { name: "相生", aliases: ["戌生酉", "戌土生酉金"] };
  if (status === "holds") return { name: "相穿", aliases: ["穿", "酉戌相穿"] };
  return { name: "酉戌待判", aliases: ["有条件相穿"] };
}
