import type { Contrast } from "./monthContrast";
import { detectLuRen, HIDDEN_STEMS, tenGod } from "../../../../shared/bazi";
import { parseGanzhi } from "../../../../shared/bazi/fromPillars";
import type { CalendarMonth } from "./calendar";
import type { Level, Observation } from "./indicators";
import { position, type Natal } from "./structure";
import type { monthlySteps } from "./actions";
import { remedyReading } from "./remedies";

type Area = keyof Observation["vector"];
type Role = ReturnType<typeof tenGod>;
type Focus = { key: Area; level: { level: Level }; contrast?: Contrast };
type Decision = { question: string; review: string };

// 月干對日主取十神，落到需要作決定的情境。月支本氣用來選另一項可能影響安排的條件，不據此增減分數。
const situations: Record<Role, Decision> = {
  食神: {
    question: "若有人想試用你的成果",
    review: "請對方獨立試一次，記下在哪一步需要幫忙",
  },
  伤官: {
    question: "若有人要你改做法",
    review: "對照改前與改後的要求，問清哪一項算驗收通過",
  },
  比肩: {
    question: "若兩人同時接手一件事",
    review: "交接時請接手的人說一遍下一步，免得兩邊重做",
  },
  劫财: {
    question: "若有人邀你合辦",
    review: "把雙方實際出的錢和工時各算一次，再談下次分攤",
  },
  正财: {
    question: "若要續接按期收費的工作",
    review: "把應收日和實際入帳日並排，未到的那筆另約核帳",
  },
  偏财: {
    question: "若有人想另外付費加項",
    review: "扣除臨時加項的交通、材料與代墊，再看還留下多少",
  },
  正官: {
    question: "若有人邀你承擔新職責",
    review: "核對委託書上誰可簽字，你離開後由誰接手",
  },
  七杀: {
    question: "若臨時有人要你提前交件",
    review: "把趕工挪後的舊約逐一補回，通知受影響的人",
  },
  正印: {
    question: "若要接手文件或代辦手續",
    review: "對照回條和原清單，再補齊缺件",
  },
  偏印: {
    question: "若有人只憑轉述就要你承諾",
    review: "把原話與能查到的記錄並列，先問清不一致之處",
  },
};

// 這些都是條件句。例如月支本氣為正財，只問有無定期付款，不替讀者假設已有收入。
const conditions: Record<Role, string> = {
  食神: "若要試用，先約好歸還或結束的日子",
  伤官: "若要改動，先保留一份對方確認過的原稿",
  比肩: "有共同負責人時，讓兩人收到同一份通知",
  劫财: "若需分攤，出錢和出力分兩欄記",
  正财: "若按期收費，把起算日和到期日寫清",
  偏财: "若要加項，另問這一筆由誰結清",
  正官: "涉及代辦時，先核對授權範圍",
  七杀: "若要求提前，先說明哪件事會被延後",
  正印: "若要憑證，先問清是否收影本",
  偏印: "若消息經人轉述，找原來提出的人確認",
};
type Approach = { signal: string; step: string };
const approach: Record<Area, [Approach, Approach, Approach]> = {
  money: [
    {
      signal: "款項還沒到，可能就要先墊一筆",
      step: "確認誰先付，能否改由對方直接結清",
    },
    { signal: "要分清哪些錢已能動用", step: "分開記實收、尚欠及代收的部分" },
    {
      signal: "可先談已完成部分的報酬",
      step: "讓對方逐項確認已收妥的內容與付款日",
    },
  ],
  work: [
    {
      signal: "臨時變更容易拖住原定交付",
      step: "保留原來的約定，另列改動要加的工時",
    },
    {
      signal: "先看誰能作最後決定",
      step: "把交付的樣子和最後答覆的人寫在一起",
    },
    {
      signal: "這次有機會把口頭安排談成正式約定",
      step: "請對方把期限和交付條件寫進委託書",
    },
  ],
  home: [
    {
      signal: "原本留給家人的時間容易被占去",
      step: "先圈出不能改的家事，再給對方兩個可選時段",
    },
    {
      signal: "也要顧及共同生活的安排",
      step: "和家人分開談出錢與出力，各自選能承擔的一項",
    },
    {
      signal: "可以一道商量怎樣分擔家事",
      step: "先商量誰能接手一件固定家事，再約時間",
    },
  ],
  capacity: [
    {
      signal: "先看原有安排還容不容得下",
      step: "預留一個空檔，若原定人手有變便先做能獨立完成的部分",
    },
    {
      signal: "先算抽得出多少時間，再決定能接多少",
      step: "扣掉往返和舊約所需時間，再答覆能做到哪一步",
    },
    {
      signal: "適合先找人一起看最費力的那一步",
      step: "請熟悉情況的人陪你試做一回，記下可省的工序",
    },
  ],
};

// 巳亥沖先看日主祿根，歲運與流月各自作用在原局同一處。只提醒核實工作地點，不認定一定外出。
export function travelCheck(
  chart: Natal,
  major: Observation[],
  minor: Observation,
  actionsOnly = false
) {
  const { branch, position: layer } = minor.external;
  if (layer !== "monthFlow" || (branch !== "巳" && branch !== "亥")) return "";
  const root = branch === "巳" ? "亥" : "巳";
  const site = detectLuRen(chart.natal).find(h => {
    if (h.stemPosition !== "day" || h.type !== "lu" || h.branch !== root)
      return false;
    const place = position[h.branchPosition];
    if (
      !chart.details.cards.some(
        c => c.root && c.name === place && c.branch === root
      )
    )
      return false;
    const active = (o: Observation) => {
      const e = o.external;
      if (e.only === "stem" || e.branch !== branch) return false;
      const current = position[e.position] + branch,
        base = place + root;
      return o.hits.some(
        h =>
          h.text === current + "沖" + base || h.text === base + "沖" + current
      );
    };
    return (
      active(minor) &&
      major.some(
        o =>
          (o.external.position === "annual" ||
            o.external.position === "luck") &&
          active(o)
      )
    );
  });
  if (!site) return "";
  if (actionsOnly) return "若工作地點有變，先問哪一趟需要到場，再約往返。";
  return (
    position[site.branchPosition] +
    "支" +
    site.branch +
    "為日主祿根，本月再逢沖。若工作地點有變，先問哪一趟需要到場，再約往返。"
  );
}

export function monthlyHandoff(changes: readonly { start: string }[]) {
  const dates = changes.map(
    p => Number(p.start.slice(5, 7)) + " 月 " + Number(p.start.slice(8)) + " 日"
  );
  return dates.length ? dates.join("、") + "換段時，重排還沒做完的事。" : "";
}

export function monthlyGuidance(
  m: CalendarMonth,
  chart: Natal,
  major: Observation[],
  minor: Observation,
  primary: Focus,
  steps: ReturnType<typeof monthlySteps>,
  actionsOnly = false
) {
  const { stem, branch } = parseGanzhi(m.pillar);
  const stemRole = tenGod(chart.dm, stem);
  const branchRole = tenGod(chart.dm, HIDDEN_STEMS[branch][0]);
  const job = situations[stemRole];
  const area = primary.key;
  const level = primary.level.level;
  const target = primary.contrast ?? approach[area][level + 1];
  // 同一領域同時出現幾條關係時，先說出真正落在原局上的一條。
  const hits = minor.hits.filter(h => h.area === area);
  const touchesNatal = (t: string) =>
    chart.details.cards.some(c => {
      const personal = t.replace(new RegExp("流年.|流月.", "gu"), "");
      return (
        personal.includes(c.name + c.branch) ||
        personal.includes(c.name + c.pillar[0])
      );
    });
  const signal = primary.contrast?.mixed
    ? -1
    : primary.contrast
      ? minor.vector[area]
      : level;
  const evidence =
    hits.find(h => h.sign === signal && touchesNatal(h.text)) ??
    hits.find(h => h.sign === signal) ??
    hits[0];
  const point = evidence?.text ?? steps.reason;
  const condition =
    stemRole === branchRole ? target.step : conditions[branchRole];
  const handoff = monthlyHandoff(m.phases.slice(1));
  const tendency =
    (actionsOnly ? "" : point + "。") +
    (primary.contrast?.mixed
      ? target.signal + "。" + job.question + "，先算清淨額。"
      : job.question + "，" + target.signal + "。");
  const action =
    steps.primary +
    "。" +
    condition +
    "。" +
    handoff +
    travelCheck(chart, major, minor, actionsOnly);
  const review =
    (stemRole === branchRole ? "" : target.step + "。") + job.review;
  const remedy = remedyReading(chart, major, minor, review + "。", actionsOnly);
  return { tendency, action, remedy };
}
