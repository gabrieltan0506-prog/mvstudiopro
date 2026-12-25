import { HIDDEN_STEMS, tenGod, type TenGod } from "../../../../shared/bazi";
import type { Natal } from "./structure";
import type { MonthlyText } from "./reading";
import { scoreWeights, type Observation } from "./indicators";

type Area = keyof Observation["vector"];
export type Attention = {
  start: string;
  end: string;
  topic: string;
  condition: string;
  action: string;
};
export type DayTrace = {
  date: string;
  score: number | null;
  layers: Record<"luck" | "annual" | "month" | "day", Observation>;
};

// 与逐月文案使用相同的十神情境。只在岁运和当天已经指向同一事项后，
// 才用日干选择实际核对的问题。日期不代表事项已经发生，也不替用户预约。
type Prompt = [
  topic: string,
  condition: string,
  check: string,
  proceed: string,
];
const prompts: Record<Area, Record<TenGod, Prompt>> = {
  capacity: {
    比肩: [
      "輪值",
      "若兩人輪流值班",
      "確認交班前誰能補位",
      "約好一起走一遍交班流程",
    ],
    劫财: [
      "人手",
      "若合辦方臨時借人",
      "先保留原定工作所需的人手",
      "把可借的人手和歸隊時間寫清",
    ],
    食神: [
      "試做",
      "若對方想看樣品",
      "先算試做會擠掉哪項工作",
      "按議定範圍試做一件，記下所需工時",
    ],
    伤官: [
      "返工",
      "若成品需再修改",
      "先估返工時間，再答覆交期",
      "找熟手試改一處，再排其餘工時",
    ],
    正财: [
      "排期",
      "若固定工作要續約",
      "扣除原有工時再接下一期",
      "對照上期工時，預排下期人手",
    ],
    偏财: [
      "加單",
      "若熟客臨時加單",
      "先留出原單收尾的時間",
      "請能接手的人確認可做多少",
    ],
    正官: [
      "代辦",
      "若要替人辦手續",
      "查清本人須在場的環節",
      "請窗口先核對代辦資料是否齊全",
    ],
    七杀: [
      "趕工",
      "若限期臨時提前",
      "說明需順延哪一件事再答覆",
      "把最耗時的一步交給已確認的幫手",
    ],
    正印: [
      "備件",
      "若要遞交一批文件",
      "留出補件時間再排下一站",
      "請經辦人按收件清單預查一遍",
    ],
    偏印: [
      "求證",
      "若收到轉述的時間表",
      "未問到本人前保留原來的安排",
      "直接找排程的人核實空檔",
    ],
  },
  work: {
    比肩: [
      "交接",
      "若同事也收到同一項任務",
      "先分清誰做、誰驗收",
      "共同簽認交接清單",
    ],
    劫财: [
      "合辦",
      "若有人提議共同承接",
      "列出未談妥的責任再回覆",
      "把各方交付範圍寫入約定",
    ],
    食神: [
      "試用",
      "若對方要求先試用",
      "說明試用的範圍與截止日",
      "約一次試用，請對方當場驗收",
    ],
    伤官: [
      "改稿",
      "若收到兩版改動要求",
      "請決策人標出哪份為準",
      "把確認過的修改另存為定稿",
    ],
    正财: [
      "交付",
      "若要按期交件",
      "先核對還缺哪一份附件",
      "逐項交件並請收件人簽收",
    ],
    偏财: [
      "加項",
      "若新要求超出原委託",
      "另列範圍，保留原交付時間",
      "將加項與驗收日另寫一份確認單",
    ],
    正官: [
      "簽約",
      "若有人代簽文件",
      "核對授權期限和可簽的條款",
      "請獲授權者在同一版文件上簽認",
    ],
    七杀: [
      "期限",
      "若兩份工作同時到期",
      "請雙方確認先後順序",
      "把分批交付時間發給兩方確認",
    ],
    正印: [
      "送審",
      "若資料即將送審",
      "先查附件版本和收件窗口",
      "送件後保留可查進度的回條",
    ],
    偏印: [
      "口訊",
      "若變更只靠口頭轉達",
      "找原委託人核實再動工",
      "把確認後的要求寫回工作單",
    ],
  },
  money: {
    比肩: [
      "分帳",
      "若共同收了一筆款",
      "先分開代收款和個人所得",
      "按約定逐筆核對各人的實收額",
    ],
    劫财: [
      "代墊",
      "若對方要求先代付",
      "問清上限及還款日再決定",
      "把已墊款的憑據交給付款人核銷",
    ],
    食神: [
      "試用費",
      "若需提供試用品",
      "先列材料與寄送費由誰承擔",
      "把試用後的正式報價交對方確認",
    ],
    伤官: [
      "改動費",
      "若修改超過原約次數",
      "問清追加費用由誰確認",
      "按已確認的修改次數另列費用",
    ],
    正财: [
      "到帳",
      "若本期款項到期",
      "核對實收差額，未收部分另約日期",
      "按到帳記錄逐筆銷帳並回覆付款人",
    ],
    偏财: [
      "加項款",
      "若另有一筆臨時收入",
      "扣除代墊與材料費再看實收",
      "將加項款獨立列帳並留存憑據",
    ],
    正官: [
      "付款",
      "若合約進入付款期",
      "先核對合約戶名和付款條件",
      "把驗收單交付款窗口並確認入帳日",
    ],
    七杀: [
      "急件費",
      "若要趕一份急件",
      "核實加急費用後再答覆",
      "將加急費和付款日寫入報價",
    ],
    正印: [
      "報帳",
      "若要報銷一筆費用",
      "先查票據抬頭和報銷期限",
      "備齊原始票據，請經辦人確認收件",
    ],
    偏印: [
      "核帳",
      "若兩份帳目金額不同",
      "找到原始收據再確認差額",
      "請雙方按原始流水逐筆勾銷",
    ],
  },
  home: {
    比肩: [
      "輪班",
      "若家人輪流照看長輩",
      "確認下一班到場後再離開",
      "把輪班時段記到共同日曆",
    ],
    劫财: [
      "家用",
      "若家人要合買物品",
      "先問各人能分攤多少",
      "把付款與取貨分開安排",
    ],
    食神: [
      "相聚",
      "若家中約好聚餐",
      "先核對到場人數再訂位",
      "請家人一起確認地點和時間",
    ],
    伤官: [
      "改期",
      "若家人臨時改約",
      "先找出兩人都能到的時段",
      "把新時間告知每位同行人",
    ],
    正财: [
      "固定支出",
      "若家用帳單到期",
      "先核實是否已經代扣",
      "把本期收據交給記帳的人",
    ],
    偏财: [
      "採買",
      "若家中臨時要添置用品",
      "先問清尺寸和預算再下單",
      "與家人確認由誰採買及收貨",
    ],
    正官: [
      "代辦",
      "若家人請你代辦手續",
      "先核對委託書及本人到場要求",
      "約好交還證件的時間",
    ],
    七杀: [
      "接送",
      "若接送時間與工作衝突",
      "先問替手能否到場再改約",
      "一同確認接送地點和備選路線",
    ],
    正印: [
      "陪同",
      "若陪家人出門辦事",
      "出門前核對證件和受理時間",
      "請家人帶齊收件清單上的資料",
    ],
    偏印: [
      "家事",
      "若旁人轉達家人的決定",
      "先向本人核實再改動安排",
      "和當事人約好下一次確認時間",
    ],
  },
};

// 在已核月表里找到具体事项时优先沿用该情境。这里只给核对动作，
// 不复述私注，不按标题、身份或特定日期改动分数。
type Context = Pick<MonthlyText, "work" | "money">;
type Check = [term: RegExp, topic: string, condition: string, action: string];
const checks: Record<Area, Check[]> = {
  money: [
    [/定價|報價/, "定價", "若對方要你報價", "分開列基本費、加項費與付款時間"],
    [
      /結款|到帳|入帳/,
      "收款",
      "若已交件等付款",
      "對照驗收單與到帳金額，列出未收的差額",
    ],
    [/家用|周轉/, "家用", "若家中有臨時支出", "分開核對家用與工作款項的餘額"],
    [
      /稿費|稿酬/,
      "稿酬",
      "若約稿要定付款日",
      "把署名、交稿和稿費入帳日一起寫清",
    ],
    [
      /直售|退款/,
      "退款",
      "若有直接銷售的款項",
      "扣掉待退款和手續費，再記本次實收",
    ],
    [
      /介紹費|推廣費/,
      "推廣費",
      "若透過他人介紹成交",
      "核對費率、收費期限及退款時怎樣退費",
    ],
    [/代墊/, "墊款", "若合作方請你先付款", "請對方直接向收款人結清並留憑據"],
    [
      /分帳|分成|份額|渠道/,
      "分帳",
      "若一筆款由多人分收",
      "把比例和扣費順序寫在同一份結算單上",
    ],
    [
      /大額|開支/,
      "支出",
      "若要付一筆較大的款項",
      "查原預算和收款戶名，另核付款期限",
    ],
    [
      /尾款/,
      "尾款",
      "若只剩最後一筆未付",
      "向經辦人確認尚缺的驗收文件及付款日",
    ],
    [/按次/, "次數", "若服務按次結算", "對照雙方記下的服務次數與單價"],
    [/成本/, "成本", "若臨時需要重做", "先核材料和工時，問清誰承擔追加費用"],
    [
      /變現/,
      "實收",
      "若對方以曝光代替報酬",
      "問清現金報價與使用期限，再決定是否接受",
    ],
  ],
  work: [
    [
      /代發|權限/,
      "權限",
      "若委託別人代為發佈",
      "先列可操作的範圍和收回權限的日期",
    ],
    [
      /範圍|責任/,
      "權責",
      "若有人邀你具名負責",
      "把可決定的事和需另行批准的事分開寫",
    ],
    [
      /署名|授權|轉載/,
      "授權",
      "若對方要使用你的作品",
      "核對署名方式、使用期限與可否轉授權",
    ],
    [
      /改期|駐場/,
      "到場",
      "若現場時間臨時有變",
      "確認哪一趟須到場，再改往返安排",
    ],
    [
      /報價|投標/,
      "報價",
      "若要遞交正式報價",
      "確認稅費與有效期限，保留對方收件記錄",
    ],
    [
      /演示|展示|功能/,
      "展示",
      "若要向客戶展示功能",
      "先用對方提供的樣本走完驗收步驟",
    ],
    [/驗收|更換/, "驗收", "若驗收要求有變", "請對方圈出變動處，重定交件時間"],
  ],
  capacity: [
    [
      /顧問|限期/,
      "工時",
      "若要接一段顧問工作",
      "先確認每週時數和額外回覆的截止時間",
    ],
    [
      /首版|實施/,
      "試做",
      "若初次交付要現場示範",
      "保留一次排練的時間，先試最費時的環節",
    ],
    [
      /更換|改稿/,
      "返工",
      "若中途換樣本或改稿",
      "試改一份，估算其餘部分需要增加的工時",
    ],
    [/經手人/, "交接", "若經辦人換手", "請新舊經辦人一起核對待辦項目與期限"],
  ],
  home: [
    [
      /家用|周轉/,
      "家用",
      "若有人臨時要調用家用",
      "和家人核實用途及本月還需支付的帳單",
    ],
  ],
};

// 每条建议固定落在四个月中的一个位置。相邻三个月不重复，
// 同一节月从任何窗口进入都不依赖之前印过哪些页。只筛选文案，不改评分和触发条件。
const slots = new Map<string, number>();
for (const area of Object.keys(prompts) as Area[]) {
  for (const [i, [, , check, proceed]] of Array.from(
    Object.values(prompts[area]).entries()
  )) {
    if (!slots.has(check)) slots.set(check, i % 4);
    if (!slots.has(proceed)) slots.set(proceed, (i + 2) % 4);
  }
  checks[area].forEach(([, , , action], i) => {
    if (!slots.has(action)) slots.set(action, i % 4);
  });
}

export function dayAdvice(
  chart: Natal,
  days: DayTrace[],
  recent: Set<string>,
  context?: Context,
  uses: ReadonlyMap<string, number> = new Map()
) {
  const slot = Number(days[0]?.date.slice(5, 7)) % 4;
  const available = (action: string) =>
    !recent.has(action) && (days.length < 2 || slots.get(action) === slot);
  const matched = (area: Area) => {
    const key = area === "home" || area === "money" ? "money" : "work";
    return checks[area].find(
      ([term, , , action]) =>
        context && term.test(context[key].label) && available(action)
    );
  };
  const choices = days.flatMap(({ date, score, layers }) => {
    if (score === null) return [];
    const { luck, annual, month, day } = layers;
    const role = tenGod(chart.dm, day.external.stem);
    return (Object.keys(day.vector) as Area[]).flatMap(area => {
      const sign = day.vector[area];
      const major = [luck, annual].filter(o => o.vector[area] === sign);
      // 总则 51、140。不能仅凭流月或流日下断语。运年相反，需有月层同向才列。
      if (
        !sign ||
        !major.length ||
        (luck.vector[area] * annual.vector[area] === -1 &&
          month.vector[area] !== sign)
      )
        return [];
      const specific = matched(area);
      const [fallbackTopic, fallbackCondition, check, proceed] =
        prompts[area][role];
      const topic = specific?.[1] ?? fallbackTopic;
      const condition = specific?.[2] ?? fallbackCondition;
      const action = specific?.[3] ?? (sign < 0 ? check : proceed);
      if (!available(action)) return [];
      const facts = (o: Observation) =>
        o.hits.filter(h => h.area === area && h.sign === sign).map(h => h.text);
      const matching = month.vector[area] === sign;
      const basis = {
        area,
        sign,
        role,
        contextual: !!specific,
        major: major.flatMap(facts),
        month: matching ? facts(month) : [],
        day: facts(day),
      };
      return [
        {
          entry: { start: date, end: date, topic, condition, action },
          basis,
          layers: major.length + Number(matching),
          used: uses.get(action) ?? 0,
          strength: sign * day.balance,
        },
      ];
    });
  });
  // 同向层数优先，再看月表相关性、近期重复和当天作用。同一主题、同一日期只留一项，缺据不补位。
  choices.sort(
    (a, b) =>
      b.layers - a.layers ||
      Number(b.basis.contextual) - Number(a.basis.contextual) ||
      a.used - b.used ||
      b.strength - a.strength ||
      a.entry.start.localeCompare(b.entry.start)
  );
  const selected: typeof choices = [];
  for (const c of choices) {
    if (
      selected.some(
        s =>
          s.basis.area === c.basis.area ||
          s.entry.start === c.entry.start ||
          s.entry.topic === c.entry.topic
      )
    )
      continue;
    selected.push(c);
    if (selected.length === 3) break;
  }
  return selected
    .sort((a, b) => a.entry.start.localeCompare(b.entry.start))
    .map(({ entry, basis }) => ({ entry, basis }));
}

// 同一事项遇到当日阻力，日格突出先要核实的风险。任务名称保留给学生版转换。
const watchFirst: Record<string, string> = {
  輪值: "空班",
  人手: "缺員",
  試做: "誤期",
  返工: "超時",
  排期: "超載",
  加單: "延誤",
  代辦: "白跑",
  趕工: "撞期",
  備件: "誤時",
  求證: "誤排",
  交接: "重做",
  合辦: "推諉",
  試用: "越界",
  改稿: "誤改",
  交付: "漏附",
  加項: "誤期",
  簽約: "誤簽",
  期限: "撞期",
  送審: "錯版",
  口訊: "誤工",
  分帳: "多分",
  代墊: "拖欠",
  試用費: "漏算",
  改動費: "漏收",
  到帳: "短付",
  加項款: "高估",
  付款: "錯戶",
  急件費: "低估",
  報帳: "退件",
  核帳: "錯帳",
  輪班: "斷檔",
  家用: "多付",
  相聚: "漏人",
  改期: "撞期",
  固定支出: "重付",
  採買: "買錯",
  接送: "失約",
  陪同: "白跑",
  家事: "誤傳",
};

// 每天都可查核日程。重点日沿用月表，普通日按岁运主次、月日方向及日干选情境。
const labels: Record<string, [string, string]> = {
  輪值: ["排班", "缺人"],
  人手: ["補位", "超載"],
  試做: ["打樣", "超時"],
  返工: ["試改", "延期"],
  排期: ["排程", "撞期"],
  加單: ["估時", "過量"],
  代辦: ["核證", "越權"],
  趕工: ["分工", "倉促"],
  備件: ["補件", "遺漏"],
  求證: ["查證", "誤傳"],
  交接: ["簽收", "漏交"],
  合辦: ["分工", "攬責"],
  試用: ["試用", "超期"],
  改稿: ["定稿", "錯版"],
  交付: ["交件", "漏項"],
  加項: ["列項", "漏算"],
  簽約: ["審約", "越權"],
  期限: ["排序", "拖延"],
  送審: ["送審", "缺件"],
  口訊: ["求證", "誤傳"],
  分帳: ["對帳", "混記"],
  代墊: ["核款", "代付"],
  試用費: ["估價", "倒貼"],
  改動費: ["計費", "漏算"],
  到帳: ["查帳", "少收"],
  加項款: ["列帳", "漏收"],
  付款: ["核名", "錯付"],
  急件費: ["報價", "墊款"],
  報帳: ["理票", "過期"],
  核帳: ["查單", "重記"],
  輪班: ["換班", "空班"],
  家用: ["分攤", "超支"],
  相聚: ["約見", "撞期"],
  改期: ["通知", "遺漏"],
  固定支出: ["查費", "重扣"],
  採買: ["詢價", "多買"],
  接送: ["約車", "誤點"],
  陪同: ["備證", "缺件"],
  家事: ["商量", "擅決"],
  定價: ["核價", "低估"],
  收款: ["對帳", "漏收"],
  稿酬: ["核稿", "少算"],
  退款: ["核單", "重退"],
  推廣費: ["限額", "超支"],
  墊款: ["核款", "倒貼"],
  支出: ["記帳", "漏記"],
  尾款: ["確認", "拖欠"],
  次數: ["計次", "超額"],
  成本: ["估算", "漏項"],
  實收: ["核款", "少收"],
  權限: ["核查", "越界"],
  權責: ["分工", "攬責"],
  授權: ["查驗", "越權"],
  到場: ["確認", "誤時"],
  報價: ["核價", "漏項"],
  展示: ["試演", "外洩"],
  驗收: ["驗收", "漏項"],
  工時: ["計時", "超時"],
};

// 先为重点日保留月表原文。同一节月同分时，优先换用当天藏干所对应的核对事项。
export function dayPlans(
  chart: Natal,
  traces: DayTrace[],
  attention: Attention[]
) {
  const seen = new Set<string>();
  const key = (t: DayTrace, topic: string) =>
    t.score + "|" + labels[topic].join("|");
  for (const t of traces) {
    const focus = attention.find(a => a.start === t.date);
    if (focus) seen.add(key(t, focus.topic));
  }
  return traces.map(t => {
    const focus = attention.find(a => a.start === t.date);
    if (focus) {
      const [doLabel, watchLabel] = labels[focus.topic];
      return {
        doLabel,
        watchLabel,
        action: focus.condition + "，" + focus.action,
        caution: "先核對「" + focus.topic + "」的約定，避免" + watchLabel,
      };
    }
    const { luck, annual, month, day } = t.layers;
    const strength = (k: Area) =>
      Math.abs(
        scoreWeights.luck * luck.vector[k] +
          scoreWeights.annual * annual.vector[k] +
          scoreWeights.month * month.vector[k] +
          scoreWeights.day * day.vector[k]
      );
    const areas = (Object.keys(day.vector) as Area[]).sort(
      (a, b) =>
        strength(b) - strength(a) ||
        Math.abs(day.vector[b]) - Math.abs(day.vector[a])
    );
    const stems = [day.external.stem, ...HIDDEN_STEMS[day.external.branch]];
    const choices = areas.flatMap(a =>
      stems.map(stem => ({
        area: a,
        prompt: prompts[a][tenGod(chart.dm, stem)],
      }))
    );
    const {
      area,
      prompt: [topic, condition, check, proceed],
    } =
      choices.find(({ prompt: [topic] }) => !seen.has(key(t, topic))) ??
      choices[0];
    seen.add(key(t, topic));
    const [doLabel, usualRisk] = labels[topic];
    const verifyFirst = day.vector[area] < 0;
    const watchLabel = verifyFirst
      ? (watchFirst[topic] ?? usualRisk)
      : usualRisk;
    return {
      doLabel,
      watchLabel,
      action: condition + "，" + (verifyFirst ? check : proceed),
      caution: verifyFirst ? "核實後再辦，避免" + watchLabel : check,
    };
  });
}
