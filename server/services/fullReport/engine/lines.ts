import type { Report } from "../report";
import { HIDDEN_STEMS, tenGod } from "../../../../shared/bazi";
import { parseGanzhi } from "../../../../shared/bazi/fromPillars";

type Role = ReturnType<typeof tenGod>;
type Guidance = {
  request: string;
  authority: string;
  work: string;
  check: string;
  charge: string;
  due: string;
};

// 月干列可能遇到的要求，年干看授权与结算背景，月支本气列交付核查事项。流年、流月已有的收支和工作方向决定先后，不倒推职业。
const contexts: Record<Role, Guidance> = {
  食神: {
    request: "若有人想試用",
    authority: "先定試用範圍",
    work: "先交一份樣本",
    check: "看對方能否獨立操作",
    charge: "試用費與正式費用分列",
    due: "確認試用何時結束",
  },
  伤官: {
    request: "若有人要求修改",
    authority: "由原負責人定改法",
    work: "把改前改後並列",
    check: "保留確認過的版本",
    charge: "修改另列工時",
    due: "核實追加費用",
  },
  比肩: {
    request: "若兩人共同負責",
    authority: "先指明誰作最後決定",
    work: "兩人各交一部分",
    check: "把重複工作剔除",
    charge: "共同收入按約定分開記",
    due: "雙方各核一遍",
  },
  劫财: {
    request: "若邀你一起辦事",
    authority: "各自說清能投入多少",
    work: "先把任務分給各人",
    check: "交接時逐件簽收",
    charge: "墊付的錢另立一欄",
    due: "先核誰已墊付",
  },
  正财: {
    request: "若按期承接",
    authority: "核實委託起止日",
    work: "按原定次序交件",
    check: "逐次記下完成日期",
    charge: "核對本期應收",
    due: "按原約查到期日",
  },
  偏财: {
    request: "若臨時加一件事",
    authority: "問清追加由誰核准",
    work: "新增項目獨立交接",
    check: "另記臨時變動",
    charge: "額外報酬單獨記",
    due: "另核臨時支出",
  },
  正官: {
    request: "若職責有變",
    authority: "核對書面授權",
    work: "按正式要求逐項交件",
    check: "請驗收人留書面回覆",
    charge: "對照原約查應收額",
    due: "核實付款主體",
  },
  七杀: {
    request: "若期限突然提前",
    authority: "問清哪件事可順延",
    work: "先交最急的一件",
    check: "確認哪一項能改期",
    charge: "加急成本單列",
    due: "核實趕工費用",
  },
  正印: {
    request: "若需出具證明",
    authority: "核實文件和簽署人",
    work: "按清單備齊附件",
    check: "核對文件有效期",
    charge: "報支憑據逐份編號",
    due: "備妥驗收附件",
  },
  偏印: {
    request: "若經他人轉達",
    authority: "向原委託人再確認",
    work: "先核原始材料",
    check: "請熟手覆核疑點",
    charge: "向付款人核實金額",
    due: "先找原始單據",
  },
};

export function rolePlan(role: Role): Readonly<Guidance> {
  return contexts[role];
}

export function businessLines(d: Report) {
  const dm = parseGanzhi(d.analysis.cards[2].pillar).stem;
  const years = new Map(
    d.years.map(y => [y.year, contexts[tenGod(dm, parseGanzhi(y.pillar).stem)]])
  );
  return d.months.map(m => {
    const { stem, branch } = parseGanzhi(m.pillar);
    const a = contexts[tenGod(dm, stem)],
      b = contexts[tenGod(dm, HIDDEN_STEMS[branch][0])];
    const year = years.get(m.year);
    if (!year) throw Error("三線缺流年條件");
    const role = a.request + "，" + year.authority + "。";
    const guard =
      m.work.level < 0 ? "，再接新事" : m.work.level > 0 ? "，定下交期" : "";
    const delivery = a.work + "，" + b.check + guard + "。";
    const due =
      m.money.level < 0
        ? "扣除未付成本再對帳"
        : m.money.level > 0
          ? year.due + "再請款"
          : b.due;
    const receipt = a.charge + "，" + due + "。";
    return { id: m.id, pillar: m.pillar, role, delivery, receipt };
  });
}
