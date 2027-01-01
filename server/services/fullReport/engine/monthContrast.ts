import type { Observation } from "./indicators";

export type MonthLayer = {
  luck: Observation;
  annual: Observation;
  monthly: Observation;
};
type Area = keyof Observation["vector"];
export type Contrast = {
  theme: "收支" | "事業";
  label: string;
  signal: string;
  trigger: string;
  act: string;
  step: string;
  mixed?: boolean;
};

const guidance = {
  mixed: {
    mixed: true,
    theme: "收支",
    label: "收支並看",
    signal: "本月有進帳的機會，但到手的錢也可能留不住",
    trigger: "帳上已有進帳，款項還沒結清",
    act: "先查哪些已經落袋，哪些仍可能退回。",
    step: "分列已收、待付和可能損失的金額，再核對能留下多少",
  },
  accounts: {
    theme: "收支",
    label: "分段對帳",
    signal: "換段前後可動用的款項要分開看",
    trigger: "同一筆收支跨過交接日",
    act: "在兩份帳上標出同一筆款，避免重複計算。",
    step: "按交接日分列已收、待收與代墊",
  },
  handoff: {
    theme: "事業",
    label: "分段交接",
    signal: "前後兩段的交付條件可能不同",
    trigger: "工作分兩段交接",
    act: "把已交的內容和待辦事項分開記下。",
    step: "分別確認交接前後的負責人和期限",
  },
  costs: {
    theme: "收支",
    label: "核算淨額",
    signal: "本月即使有款項可收，也要留意額外成本",
    trigger: "收到款項後還有追加開支",
    act: "先核實費用由誰負擔，索取明細。",
    step: "從已收金額扣除代墊與追加開支，再核對實際留下多少",
  },
  payments: {
    theme: "收支",
    label: "分筆查收",
    signal: "本月若有款項可結算，仍要分開核對其他開支",
    trigger: "約定分幾筆付款",
    act: "把每筆應收金額和約定日期寫在一起。",
    step: "逐筆對照到帳憑據，未收的款項另列",
  },
  changes: {
    theme: "事業",
    label: "確認變更",
    signal: "原先談好的交期可能需要調整",
    trigger: "有人提出改動交期",
    act: "先找出會受影響的下一個交件日。",
    step: "請對方確認改動的範圍和新期限",
  },
  delivery: {
    theme: "事業",
    label: "先定一項",
    signal: "本月可先敲定一項交付，其餘進度仍要核實",
    trigger: "目前只有一項工作可以定下來",
    act: "只確認這一項的交付標準和日期。",
    step: "先寫下已確認的部分，其他項目各約答覆日期",
  },
} satisfies Record<string, Contrast>;

// 不改变原有成书契约。审定稿只复用短标签时不据此替换其情境。
export function contrastFor(m: { tag: string; tendency: string }) {
  return Object.values(guidance).find(
    c => m.tag === c.label && m.tendency.includes(c.signal)
  );
}

function contrastIn(
  { luck, annual, monthly }: MonthLayer,
  area: "money" | "work"
) {
  const direction = monthly.vector[area];
  if (!direction && area === "money") {
    const signs = new Set(
      monthly.hits.filter(h => h.area === area).map(h => h.sign)
    );
    if (signs.has(-1) && signs.has(1)) return guidance.mixed;
  }
  if ((luck.vector[area] + annual.vector[area]) * direction >= 0) return;
  if (area === "money")
    return direction < 0 ? guidance.costs : guidance.payments;
  return direction < 0 ? guidance.changes : guidance.delivery;
}

// 先在各自运段内判断，同月各段不同才分段提示。原色阶及日分保持不变。
export function monthContrast(
  layers: MonthLayer[],
  area: Area
): Contrast | undefined {
  if (area !== "money" && area !== "work") return;
  const results = layers.map(l => contrastIn(l, area));
  if (results.every(c => c === results[0])) return results[0];
  return area === "money" ? guidance.accounts : guidance.handoff;
}
