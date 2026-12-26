import { branchCare } from "./branchCare";
import {
  detectRelations,
  tenGod,
  type PositionedPillar,
} from "../../../../shared/bazi";
import { parseGanzhi } from "../../../../shared/bazi/fromPillars";
import { bookRoot, position, type Natal } from "./structure";

// 课程14课67:08、17课55:14、34课79:20、35课06:15。
// 逐段检查明干、全部藏干及有效作用。合绊列为待核，不等于被合走，藏杀不等于攻身。
export function careGuards(
  chart: Natal,
  pillar: string,
  phase: { luck: string; active: string; start: string }
) {
  const luck = parseGanzhi(phase.luck);
  const month = chart.pillars.month;
  const both =
    phase.active === phase.luck && phase.luck === month.stem + month.branch;
  if (!both && ![luck.stem, luck.branch].some(c => c === phase.active))
    throw Error("當令運字不符");
  const members: PositionedPillar[] = [
    ...chart.natal,
    { position: "annual", ...parseGanzhi(pillar) },
    {
      position: "luck",
      ...luck,
      only: both ? undefined : phase.active === luck.stem ? "stem" : "branch",
    },
  ];
  const rel = detectRelations(members, {
    profile: "mangpai",
    luckAnnualInteraction: false,
  });
  const visible = members.filter(p => p.only !== "branch");
  const branches = members.filter(p => p.only !== "stem");
  const stars = visible.map(p => {
    const role = tenGod(chart.dm, p.stem);
    const hits = rel.stems.filter(
      r => r.effective && r.members.some(m => m.position === p.position)
    );
    const bound = hits.some(r => r.type === "stemCombine");
    const checked = hits.some(
      r => r.type === "stemControl" && r.controlled === p.position
    );
    const rooted = branches.some(b => bookRoot(p.stem, b.branch));
    return {
      role,
      stem: p.stem,
      at: p.position,
      label: position[p.position] + p.stem,
      bound,
      checked,
      rooted,
      hits,
    };
  });
  const seals = stars.filter(s => s.role === "正印" || s.role === "偏印");
  const food = stars.filter(s => s.role === "食神");
  const killers = stars.filter(s => s.role === "七杀");
  const branch = branchCare(chart.dm, branches, rel.branches, stars);
  const hidden = branch.buried
    .filter(s => s.role === "七杀")
    .map(s => position[s.at] + s.branch);
  const free = (s: (typeof stars)[number]) => !s.bound && !s.checked;
  const routes = killers.map(k => {
    const direct = k.hits.some(
      r => r.controller === k.at && r.controlled === "day"
    );
    const controls = food.filter(
      f =>
        free(f) &&
        k.hits.some(r => r.controller === f.at && r.controlled === k.at)
    );
    // 印化只标可复核的接应，仍须查距离、月令与根，不能直接断成败。
    const supported = seals.filter(s => free(s) && s.rooted);
    return {
      source: k.label,
      direct,
      bound: k.bound,
      checked: stars.some(
        s =>
          free(s) &&
          k.hits.some(r => r.controller === s.at && r.controlled === k.at)
      ),
      food: controls.map(f => f.label),
      seal: supported.map(s => s.label),
      // 印根受冲保留天干接应候选，另在地支复查，不视同无印。
      contested: supported
        .filter(s => !branch.stableSeals.includes(s.label))
        .map(s => s.label),
    };
  });
  const affected = [...seals, ...food].filter(s => !free(s)).map(s => s.label);
  return {
    start: phase.start,
    hidden,
    branch,
    routes,
    affected,
    branchReview:
      branch.routes.some(r => r.review) ||
      routes.some(
        r =>
          r.direct &&
          !r.bound &&
          !r.checked &&
          r.contested.length > 0 &&
          r.contested.length === r.seal.length
      ),
    review: routes.some(
      r =>
        r.direct && !r.bound && !r.checked && !r.food.length && !r.seal.length
    ),
  };
}
