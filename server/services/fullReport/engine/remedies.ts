import { inspectBridges } from "./stemBridge";
import {
  BRANCHES,
  BRANCH_ELEMENT,
  HIDDEN_STEMS,
  tenGod,
  detectRelationsWithExternal,
  detectHiddenCombines,
  type Branch,
  type PositionedPillar,
  type Element,
} from "../../../../shared/bazi";
import { unique, position, displayRelation, type Natal } from "./structure";
import type { Observation } from "./indicators";

const colors: Record<Element, string> = {
  木: "綠色",
  火: "紅色",
  土: "米黃",
  金: "白色",
  水: "黑色",
};
const places: Record<Branch, string> = {
  子: "正北",
  丑: "東北偏北",
  寅: "東北偏東",
  卯: "正東",
  辰: "東南偏東",
  巳: "東南偏南",
  午: "正南",
  未: "西南偏南",
  申: "西南偏西",
  酉: "正西",
  戌: "西北偏西",
  亥: "西北偏北",
};

// 只檢查候選地支與既有字的關係。候選字永不寫回原局，也不進入流日計分。
export function checkDirections(chart: Natal, phases: Observation[]) {
  const layers: PositionedPillar[] = [];
  for (const { external: e } of phases) {
    if (
      e.only === "stem" ||
      layers.some(p => p.position === e.position && p.branch === e.branch)
    )
      continue;
    layers.push(e);
  }
  const members = [...chart.natal, ...layers];
  return BRANCHES.map(branch => {
    const candidate: PositionedPillar = {
      position: "candidate",
      stem: HIDDEN_STEMS[branch][0],
      branch,
      only: "branch",
    };
    const { branches } = detectRelationsWithExternal(members, [candidate], {
      profile: "mangpai",
      luckAnnualInteraction: false,
    });
    const reasons: string[] = [];
    const connections: string[] = [];
    for (const r of branches) {
      const kind = displayRelation(r);
      if (!kind || r.effective === false) continue;
      const contacts = r.members
        .filter(m => m.position !== "candidate")
        .map(m => position[m.position] + m.char);
      const desc =
        (r.type === "harm"
          ? r.from === "candidate"
            ? branch + kind + contacts[0]
            : contacts[0] + kind + branch
          : branch + "與" + contacts.join("、") + kind) +
        (r.conditionStatus === "pending" ? "須看條件" : "");
      if (
        [
          "sixClash",
          "harm",
          "destruction",
          "triplePunishment",
          "punishment",
        ].includes(r.type)
      )
        reasons.push(desc);
      else connections.push(desc);
    }
    for (const h of detectHiddenCombines([...members, candidate])) {
      if (!h.members.some(m => m.position === "candidate")) continue;
      const other = h.members.find(m => m.position !== "candidate");
      if (other)
        connections.push(
          branch + "與" + position[other.position] + other.char + "暗合"
        );
    }
    return {
      branch,
      place: places[branch],
      god: tenGod(chart.dm, HIDDEN_STEMS[branch][0]),
      reasons: unique(reasons),
      connections: unique(connections),
    };
  });
}

export function remedyReading(
  chart: Natal,
  major: Observation[],
  month: Observation,
  focus: string,
  actionsOnly = false
) {
  const checks = checkDirections(chart, [...major, month]);
  const affected = chart.details.cards.find(
    c =>
      c.root &&
      major.some(o =>
        o.hits.some(h => h.sign < 0 && h.text.includes(c.name + c.branch))
      )
  );
  const challenged = major.some(o => o.vector.capacity < 0);
  const facing =
    affected?.branch ?? chart.details.cards.find(c => c.root)?.branch;
  const main = checks.find(c => c.branch === facing);
  const block = main?.reasons[0];
  // 方位候选可供内部复核，月页不另列暗合。
  const reason = main?.connections.find(item => !item.includes("暗合"));
  if (actionsOnly) {
    const placement = block
      ? "不在" + main!.place + "加擺。"
      : reason
        ? "不另設陣。"
        : main
          ? main.place + "維持原有安排。"
          : "不加方位擺件。";
    const wearable = challenged
      ? "本月可穿" + colors[chart.roleOf(4)] + "衣著，不另加佩飾。"
      : "佩戴照舊。";
    return placement + wearable + focus;
  }
  const suggestion = challenged
    ? "本段以照顧支援為先。"
    : "運年未見單向牽制，維持原佩。";
  const action = block
    ? block + "，不在" + main!.place + "加擺。"
    : reason
      ? reason + "，已有牽連，不另設陣。"
      : main
        ? "顧好" + main.place + "原有安排，不另添生肖。"
        : "未見可單取的根位，不加方位擺件。";
  const color = challenged
    ? "若想取象，本月可用" + colors[chart.roleOf(4)] + "衣著，不另加佩飾。"
    : "";
  return suggestion + action + color + focus;
}

// 仅供内部生时岁运复核，和客户印本、流日分数分开。
export function stemBridgeReview(
  chart: Natal,
  luck: Observation,
  annual: Observation
) {
  const { table, hits } = inspectBridges(chart, luck.external, annual.external);
  const directions = hits.some(h => h.review)
    ? checkDirections(chart, [luck, annual])
    : [];
  return {
    table,
    hits: hits.map(h => ({
      ...h,
      checks: h.review
        ? directions.filter(d => BRANCH_ELEMENT[d.branch] === h.row.via)
        : [],
    })),
  };
}
