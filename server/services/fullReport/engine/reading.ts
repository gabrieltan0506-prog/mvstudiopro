import { wealthConstraint } from "./wealthConstraint";
import { parseGanzhi } from "../../../../shared/bazi/fromPillars";
import { rolePlan } from "./lines";
import { contrastFor, monthContrast, type MonthLayer } from "./monthContrast";
import { monthlyGuidance } from "./monthlyGuidance";
import { monthlySteps } from "./actions";
import { checkDirections } from "./remedies";
import { type CalendarMonth } from "./calendar";
import type { Observation, Marker } from "./indicators";
import { marker } from "./markers";
import { bookRoot as rootOf, unique, type Natal } from "./structure";
import {
  HIDDEN_STEMS,
  STEM_ELEMENT,
  tenGod,
  type Element,
} from "../../../../shared/bazi";

const lines = (obs: Observation[]) =>
  unique(obs.flatMap(o => o.hits.map(h => h.text)));
const wear: Record<Element, string> = {
  木: "綠色木珠",
  火: "紅色布帶",
  金: "素銀手鏈",
  水: "無字黑曜石",
  土: "米黃色布帶",
};
// 条件和提醒依据运年、月干支的十神选取。色阶仍只由原有的作用向量决定。
type Role = ReturnType<typeof tenGod>;
const task: Record<Role, [string, string, string, string]> = {
  比肩: ["劃清分工", "約定分帳", "協調輪值", "若兩人都能到場，先約定由誰接手"],
  劫财: [
    "合辦責任",
    "列清代墊",
    "共用預算",
    "若共同使用一筆錢，先寫明各人負擔",
  ],
  食神: [
    "小樣試用",
    "試用計費",
    "預留相聚",
    "若已有家庭約定，試做和回訪避開該時段",
  ],
  伤官: [
    "核對改稿",
    "核追加費",
    "留改期日",
    "臨時要改期時，先提出可替換的日期",
  ],
  正财: ["按期交接", "核對應收", "固定開支", "把每月固定開支和臨時採買分開記"],
  偏财: [
    "追加委託",
    "記臨時款",
    "額外開支",
    "臨時要添置物品，先確認誰負擔費用",
  ],
  正官: ["查授權書", "核對付款", "確認主責", "先約定家中誰出面聯絡、誰能代辦"],
  七杀: [
    "限期取捨",
    "加急成本",
    "備援時段",
    "若兩邊同時要人，先留替手和備選時段",
  ],
  正印: [
    "備齊文件",
    "對照憑據",
    "核對日期",
    "若要陪同辦事，先對一遍證件和日期",
  ],
  偏印: [
    "求證原話",
    "查原始帳",
    "本人意願",
    "家事若由旁人轉達，先向當事人確認意願",
  ],
};
function planFor(chart: Natal, pillar: string) {
  const { stem, branch } = parseGanzhi(pillar);
  const above = tenGod(chart.dm, stem),
    below = tenGod(chart.dm, HIDDEN_STEMS[branch][0]);
  return {
    stem,
    branch,
    above,
    below,
    work: task[above][0],
    money: task[above][1],
    home: task[below][2],
    family: task[below][3],
  };
}
const displayGod = (g: Role) =>
  g.replace("财", "財").replace("伤", "傷").replace("杀", "殺");
// 只提示当令运干所辖的时段。跨交运的年份或节月不能整段沿用。
function wealthNote(chart: Natal, observations: Observation[]) {
  const luck = observations.filter(o => o.external.position === "luck");
  const constrained = luck.filter(o => wealthConstraint(chart, o));
  if (!constrained.length) return "";
  const when =
    constrained.length === luck.length ? "運庚合乙印" : "僅庚當令時，庚合乙印";
  return when + "，財路受牽制。進帳不等於結餘。";
}

export function yearReading(
  year: number,
  pillar: string,
  chart: Natal,
  observations: Observation[],
  actionsOnly = false,
  student = false
) {
  const basis = lines(observations);
  const [money, work, home, capacity] = (
    ["money", "work", "home", "capacity"] as const
  ).map(k => marker(k, observations));
  const chars = unique(
    observations.flatMap(({ external: e }) =>
      e.only ? [e[e.only]] : [e.stem, e.branch]
    )
  );
  const activeBranches = unique(
    observations
      .filter(o => o.external.only !== "stem")
      .map(o => o.external.branch)
  );
  const describe = (target: Element, role: string) => {
    const present = unique(
      chars.filter(c => STEM_ELEMENT[c as keyof typeof STEM_ELEMENT] === target)
    );
    const branch = activeBranches.flatMap(b =>
      HIDDEN_STEMS[b]
        .filter(h => STEM_ELEMENT[h] === target)
        .map(h => b + "藏" + h)
    );
    const original = chart.details.sources.find(
      s =>
        s.key ===
        (role === "財" ? "wealth" : role === "官殺" ? "officer" : "seal")
    );
    const focus = basis.filter(
      t =>
        original?.char &&
        t.includes(original.location[0]) &&
        t.includes(original.char)
    );
    const intro = present.length
      ? present.join("、") + "透" + role
      : "運年未透新" + role;
    const where = branch.length ? "，" + branch.join("、") : "";
    return (
      intro +
      where +
      (focus.length
        ? "。" + focus.slice(0, 2).join("，")
        : original?.char
          ? "，回看" + original.location + original.char
          : "，未見明確接應")
    );
  };
  const supporting = activeBranches.filter(b => rootOf(chart.dm, b));
  const struck = unique(
    observations.flatMap(o =>
      o.hits
        .filter(
          h =>
            h.sign < 0 &&
            chart.details.cards.some(
              c => c.root && h.text.includes(c.name + c.branch)
            )
        )
        .map(h => h.text)
    )
  );
  const roots =
    (chart.details.roots.length
      ? "原根在" + chart.details.roots.join("、")
      : "原局未見根") +
    (supporting.length
      ? "。運年見" + supporting.join("、") + "作根"
      : "。運年未添根") +
    (struck.length ? "，" + struck.join("、") : "");
  const seal = describe(chart.roleOf(4), "印"),
    wealth = describe(chart.roleOf(2), "財"),
    officer = describe(chart.roleOf(3), "官殺");
  const trigger =
    basis.find(x => x.includes("流年") && /沖|穿|刑|克|合/.test(x)) ??
    basis.find(x => x.includes("流年"));
  const plan = planFor(chart, pillar);
  const a = rolePlan(plan.above),
    b = rolePlan(plan.below);
  // 简版省略取法，保留与长版相同的核账动作。
  const note = student ? "" : wealthNote(chart, observations);
  if (note && money.level > 0) money.label = "核對結餘";
  if (!work.level) work.label = plan.work;
  if (!money.level) money.label = plan.money;
  if (!home.level) home.label = plan.home;
  basis.push(
    "歲干" +
      plan.stem +
      "為" +
      displayGod(plan.above) +
      "，歲支" +
      plan.branch +
      "本氣為" +
      displayGod(plan.below)
  );
  const summary =
    (!actionsOnly && trigger ? trigger + "。" : "") +
    a.request +
    "，" +
    a.authority +
    "，" +
    a.charge +
    "。" +
    plan.family +
    "。";
  const checks = checkDirections(chart, observations);
  const weak =
    chart.details.cards.find(
      c => c.root && struck.some(t => t.includes(c.name + c.branch))
    ) ?? chart.details.cards.find(c => c.root);
  const where = checks.find(p => p.branch === weak?.branch);
  const avoid = where?.reasons[0] ?? where?.connections[0];
  const placement =
    where && avoid
      ? (actionsOnly ? "" : avoid + "，") + where.place + "不另加擺件。"
      : where
        ? (actionsOnly ? "" : "原根在" + where.branch + "，") +
          where.place +
          "保留原有安排，毋須添置。"
        : actionsOnly
          ? "無須新設擺件。"
          : "未見可單取的根位，無須新設方位擺件。";
  const item =
    capacity.level < 0 || struck.length
      ? (actionsOnly ? "可選無字" : "若要以印作提醒，可只選無字") +
        wear[chart.roleOf(4)].replace("無字", "") +
        "一件。"
      : actionsOnly
        ? "佩戴照舊。"
        : supporting.length
          ? "運年已有根接應，佩戴照舊。"
          : "沒有另換佩飾的依據，保留原物。";
  const remedy =
    item +
    placement +
    (capacity.level < 0
      ? "時間不夠時，"
      : capacity.level > 0
        ? "若有人分擔，"
        : b.check.startsWith("交接時")
          ? ""
          : "安排交接時，") +
    b.check +
    "，" +
    a.due +
    "。";
  return {
    year,
    pillar,
    money,
    work,
    home,
    capacity,
    roots,
    seal,
    wealth: !actionsOnly && note ? wealth + "。" + note : wealth,
    officer,
    basis,
    summary,
    remedy,
  };
}
export type MonthlyText = {
  id: string;
  pillar: string;
  tag: string;
  tendency: string;
  action: string;
  remedy: string;
  money: Marker;
  work: Marker;
};
export function monthReading(
  m: CalendarMonth,
  chart: Natal,
  layers: MonthLayer[],
  reviewed?: MonthlyText,
  actionsOnly = false,
  student = false
) {
  const major = layers.flatMap(l => [l.luck, l.annual]);
  const minor = layers[0].monthly;
  const note = reviewed || student ? "" : wealthNote(chart, major);
  const plan = planFor(chart, m.pillar);
  const choices = (["capacity", "work", "money", "home"] as const)
    .map(key => {
      const level = marker(key, major, minor);
      const contrast = monthContrast(layers, key);
      if (contrast) level.label = contrast.label;
      else if (note && key === "money" && level.level > 0)
        level.label = "核對結餘";

      const aligned = major.some(
        o => o.vector[key] !== 0 && o.vector[key] === minor.vector[key]
      );
      return {
        key,
        level,
        contrast,
        weight:
          Number(aligned) * 4 +
          Math.abs(minor.vector[key]) * 2 +
          Number(minor.hits.some(h => h.area === key)),
      };
    })
    .sort(
      (a, b) =>
        Number(!!b.contrast) - Number(!!a.contrast) || b.weight - a.weight
    );
  const channel = (key: "money" | "work") => {
    const { level, contrast } = choices.find(c => c.key === key)!;
    return contrast || level.level ? level : { ...level, label: plan[key] };
  };
  const [primary] = choices;
  const focus = primary.key;
  const local = lines([minor]);
  const steps = monthlySteps(chart, m.pillar);
  const basis = unique([
    ...m.phases.map(p => (p.early ? "提前見" : "當令") + p.active),
    ...lines(major),
    ...local,
    steps.reason,
  ]);
  const item = reviewed ?? {
    id: m.id,
    pillar: m.pillar,
    tag: primary.level.label,
    money: channel("money"),
    work: channel("work"),
    ...monthlyGuidance(m, chart, major, minor, primary, steps, actionsOnly),
  };
  // 月内正负并见、运月相反和交运分段已有专门提示，保持原句。
  const tendency =
    actionsOnly ||
    primary.contrast ||
    choices.some(c => c.key === "money" && c.contrast)
      ? item.tendency
      : item.tendency + note;
  const themes: string[] = [];
  const event = contrastFor(item);
  if (event) themes.push(event.theme);
  const story = tendency + item.action + item.tag;
  for (const [name, test] of [
    ["事業", /工作|交付|授權|顧問|FDE|IP|App|責任|任務|委託|工時/],
    ["合約", /合約|合同|書面|簽|署名|授權|責任|憑據|落紙|委託/],
    ["收支", /帳|現金|金額|收款|開支|支出|費|分成|預算|付款|款項|錢|價/],
    ["家庭", /長輩|家人|家庭|家裡|家用|家事|共同生活|共同開支|孝親|陪同/],
    ["感情", /伴侶|相處|感情|見面|交往|兩人同住/],
    ["出行", /出差|改期|外拍|駐場|現場|行程|往返|奔波/],
  ] as const)
    if (test.test(story)) themes.push(name);
  if (
    minor.hits.some(h => h.area === "home") ||
    chart.details.links.some(
      l => l.positions.includes("日") && l.chars.includes(m.pillar[1])
    )
  )
    themes.push("感情");
  if (!themes.length)
    themes.push(
      focus === "money" ? "收支" : focus === "home" ? "家庭" : "事業"
    );
  return {
    tag: item.tag,
    action: item.action,
    tendency,
    remedy: item.remedy,
    money: { level: item.money.level, label: item.money.label },
    work: { level: item.work.level, label: item.work.label },
    topics: unique(themes),
    basis,
  };
}
