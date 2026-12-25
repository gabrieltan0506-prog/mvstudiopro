import { parseGanzhi } from "../../../../shared/bazi/fromPillars";
import { type Natal } from "./structure";
import { tenGod, HIDDEN_STEMS } from "../../../../shared/bazi";

type Role = ReturnType<typeof tenGod>;
const byRole: Record<Role, string> = {
  食神: "把能獨立完成的一小段先交給對方試用，約好何時回覆",
  伤官: "把不同意的地方寫成兩種改法，請負責人擇一",
  比肩: "同一件事若兩人都能做，先定誰負責最後確認",
  劫财: "有人提議合辦時，先把各自承擔的工時和支出分欄",
  正财: "按原有約定核對服務期間、應收日和已收金額",
  偏财: "臨時增加的收入另列一筆，先核清歸屬和後續成本",
  正官: "接下新職責前，向對方確認授權期限和交接方式",
  七杀: "遇到臨時限期，請提出要求的人一起決定哪項工作可以順延",
  正印: "把會用到的正式文件按有效期排列，先處理最近到期的一份",
  偏印: "請熟悉情況的人對照原始紀錄，核實一個關鍵假設",
};
export function monthlySteps(chart: Natal, pillar: string) {
  const { stem, branch } = parseGanzhi(pillar);
  const x = tenGod(chart.dm, stem),
    y = tenGod(chart.dm, HIDDEN_STEMS[branch][0]);
  return {
    primary: byRole[x],
    secondary: x !== y ? byRole[y] : "",
    reason:
      "月干" +
      stem +
      "與日主" +
      chart.dm +
      "相對為" +
      x.replaceAll("财", "財").replace("伤", "傷").replace("杀", "殺"),
  };
}
