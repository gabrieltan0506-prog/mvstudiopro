/**
 * 测试用的虚构资料档：文字全是占位，不是正式内容；正式资料档不在仓库，运行时从私有存储载入。
 */
import type { BaziMatchRulesData } from "../../../../shared/baziMatch";

export const SAMPLE_MATCH_RULES: BaziMatchRulesData = {
  version: "test-0.0.1",
  tenGods: {
    比肩: { personality: "示例性格甲", spending: "示例花钱甲", expression: "示例表达甲", love: "示例感情甲" },
    正官: { personality: "示例性格乙", expression: "示例表达乙", love: "示例感情乙" },
  },
  aura: {
    "useGod.top": "示例提示：用神上等",
    "useGod.effort": "示例提示：用神经营",
    "complement.top": "示例提示：互补上等",
    "complement.effort": "示例提示：互补经营",
    "hardMatch.both": "示例提示：硬配相处",
  },
  contrast: {
    complement: { "比肩|七杀": "示例互补", "female:正印|male:比肩": "示例分男女互补" },
    clash: { "比肩|正印": "示例会吵", sameHeaviest: "示例同旺" },
  },
  timing: { synced: "示例同步", oneSided: "示例单边", marriedWatch: "示例留心" },
};
