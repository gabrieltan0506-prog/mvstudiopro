import type { Report } from "./report";
import { lastDay } from "./book/month";

type ReadingYear = Report["years"][number];
type BirthRow = NonNullable<ReadingYear["birthReading"]>["rows"][number];

// 只取印本已经列出的资金提醒，不根据宫位、评分或其他年份补写旧单。
export function fundingAction(row: BirthRow) {
  return row.theme === "資金核對" ? row.short || "" : "";
}

// 先裁去签发日前的运段。两段相同只列一次，前后不同则按实际覆盖日标注。
export function annualBirthAction(
  birth: ReadingYear["birthReading"],
  ageAtIssue: number | undefined
) {
  const rows = birth?.rows;
  if (!rows?.length) return "";
  // 旧单未确认签发年龄时不增写岗位建议。生时详解已有工作说明，不重复附加短句。
  const action = (row: BirthRow) =>
    (ageAtIssue ?? 0) >= 18 ? row.short || "" : fundingAction(row);
  const first = action(rows[0]);
  if (rows.every(row => action(row) === first)) return first;
  return rows
    .map(row => {
      const note = action(row);
      if (!note) return "";
      const end = lastDay(row.endExclusive);
      const span = row.start === end ? end : row.start + " 至 " + end;
      return span + "，" + note;
    })
    .join("");
}

// 只使用当前报告已有的业务信息，不能把某一命主的行业带给其他读者。
export function firstPayment(line: { title: string; plan: string }) {
  const descriptor = line.title + line.plan;
  if (/署名|稿酬|改編|改编/.test(descriptor))
    return "用一篇樣稿談一次刊登，報明稿酬和使用期限。若對方要改編或獨家使用，另談授權費。";
  if (/FDE|需求評估|需求评估/.test(descriptor))
    return "先賣一次需求評估，交一份可行性結論。對方若要試做，另報試點的工時和費用。";
  if (/\bApp\b|上架|訂閱|订阅/i.test(descriptor))
    return "先讓人試用一項核心功能，再看有沒有人願意為完整版付費。首購只算一次，續訂等到帳再記。";
  if (/授權|授权|職責|职责/.test(descriptor))
    return "先請有權決定的人確認工作範圍、報酬和付款日期，再安排時間。";
  if (/交付|技能/.test(descriptor))
    return "先約定一份可以單獨驗收的成果，報明價格和修改次數，交付後按約收款。";
  return "先確認由誰付款、何時付款。若有代墊，與報酬分開列明。";
}

export function settlement(line: { title: string; review: string }) {
  if (/署名|稿酬/.test(line.title))
    return "稿酬和授權費分開記，扣掉平台分成與外包費。合約只談了刊登，就別把改編費算進來。";
  if (/FDE/.test(line.title))
    return "評估費到帳後，扣掉自付差旅和外包費，再除以實際工時。返工也算工時，才看得出值不值得接。";
  if (/\bApp\b/i.test(line.title))
    return "從渠道實際撥款中扣掉尚未扣除的退款、雲端用量和維護成本。年費一次收齊，仍要預留後續服務費。";
  return line.review;
}
export function annualDecision(y: Report["years"][number], change?: string) {
  const work = y.work.label;
  const money = y.money.label;
  if (/評估單|评估单/.test(work))
    return {
      focus: "試接小單",
      action:
        "有人來詢價，先報一次評估的費用。若對方只想了解價格，給估價範圍即可，詳細方案等確認付費再做。",
    };
  if (/資歷|资历/.test(work) && y.money.level < 0)
    return {
      focus: "先核預算",
      action:
        "先問清申請條件，備好資歷證明。" +
        (change ? change.slice(5).replace("-", "月") + "日起，" : "") +
        "若要添設備或付培訓費，先留足家用，再決定能花多少。",
    };
  if (/交付定價|交付定价/.test(work))
    return {
      focus: "分項報價",
      action:
        "作品授權和技術服務分開報價。若對方要求到場，先約定交通、住宿和追加工時由誰負擔。",
    };
  if (/增購|增购|續訂|续订/.test(work + money))
    return {
      focus: "談下一單",
      action:
        "若已有付費客戶，先問哪一項服務值得續用。若還沒有首單，先讓對方試看樣本，談一次付費交付。",
    };
  if (/合作超支/.test(money))
    return {
      focus: "定支出上限",
      action:
        "合作前把各自能動用的款項寫清楚。臨時追加費用時，先取得雙方確認，再決定是否繼續。",
    };
  const options: Record<string, [string, string]> = {
    求證原話: [
      "確認要求",
      "若有人代為轉達，請委託人確認原意。拿最初的報價和付款紀錄對照，找出後來追加的項目。",
    ],
    備齊文件: [
      "留好憑據",
      "提交前對照文件清單，保留簽收證明。家中若有事要辦，預先排出能親自到場的日子。",
    ],
    劃清分工: [
      "先分工",
      "合做前把交付內容和各自報酬寫在一起。若臨時要人代班，先約好由誰付費。",
    ],
    合辦責任: [
      "先談代墊",
      "共同辦事先指定一人記帳，約定墊款上限和歸還日。收據留給雙方核對。",
    ],
    小樣試用: [
      "小量試做",
      "先交一份樣本，約好試用期限與轉為收費的條件。對方確認後，再安排下一批。",
    ],
  };
  const pair = options[work];
  if (pair) return { focus: pair[0], action: pair[1] };
  const focus =
    y.money.level < 0
      ? "控制開支"
      : y.work.level < 0
        ? "確認權責"
        : y.capacity.level < 0
          ? "留出時間"
          : "安排工作";
  const action =
    y.money.level < 0
      ? "先列出已答應的支出。新項目若要墊款，先確認誰負責償還、何時能收回。"
      : y.work.level < 0
        ? "若工作範圍變動，先找能作決定的人確認，再承諾交付日期。"
        : y.capacity.level < 0
          ? "把已有安排填進日曆，再看是否接得下新增工作。若時間重疊，先協調分工。"
          : "先約好交付日期和確認方式。遇到臨時要求，先確認要多花的時間和費用。";
  return { focus, action: work + "、" + money + "。" + action };
}
