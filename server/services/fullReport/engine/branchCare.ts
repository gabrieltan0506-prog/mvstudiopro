import {
  HIDDEN_STEMS,
  tenGod,
  type BranchRelation,
  type PositionedPillar,
  type Stem,
} from "../../../../shared/bazi";
import { position, bookRoot } from "./structure";

type Place = PositionedPillar["position"];
type Support = {
  at: Place;
  stem: Stem;
  bound: boolean;
  checked: boolean;
  rooted: boolean;
  label: string;
};
const strain = new Set([
  "sixClash",
  "harm",
  "punishment",
  "triplePunishment",
  "destruction",
]);
const combine = new Set([
  "halfCombine",
  "sixCombine",
  "tripleCombine",
  "archCombine",
]);
const external = (p: Place) => p === "annual" || p === "luck";

// 第4、6、10、13、34、40课。保留每一藏干的位置和层次，关系失效时不得以同字补回。
// 受冲的印、食仍列为候选，不将受牵、被合、完全失用混作同一件事。
export function branchCare(
  dm: Stem,
  branches: PositionedPillar[],
  relations: BranchRelation[],
  stars: Support[]
) {
  const active = relations.filter(
    r =>
      r.effective &&
      r.conditionStatus !== "pending" &&
      r.type !== "selfPunishment" &&
      (strain.has(r.type) || combine.has(r.type))
  );
  const touches = (r: BranchRelation, p: Place) =>
    r.members.some(m => m.position === p);
  const links = (p: Place, q: Place) =>
    active.filter(r => touches(r, p) && touches(r, q));
  const moving = (r: BranchRelation) =>
    r.members.some(m => external(m.position));
  const shaken = (p: Place) =>
    active.some(
      r => strain.has(r.type) && touches(r, p) && (!r.to || r.to === p)
    );
  const buried = branches.flatMap(b =>
    HIDDEN_STEMS[b.branch].map((stem, i) => ({
      at: b.position,
      branch: b.branch,
      stem,
      role: tenGod(dm, stem),
      order: i,
      label: position[b.position] + b.branch + "藏" + stem,
      shaken: shaken(b.position),
    }))
  );
  const usableRoot = (s: Stem) =>
    branches.some(b => bookRoot(s, b.branch) && !shaken(b.position));
  const roots = branches.filter(b => bookRoot(dm, b.branch));
  const supports = [
    ...stars.map(s => ({
      ...s,
      role: tenGod(dm, s.stem),
      available: s.rooted && !s.bound && !s.checked && usableRoot(s.stem),
    })),
    ...buried.map(s => ({
      ...s,
      available:
        !s.shaken &&
        (s.order === 0 ||
          stars.some(t => t.stem === s.stem && !t.bound && !t.checked) ||
          active.some(r => touches(r, s.at) && moving(r))),
    })),
  ].filter(s => ["正印", "偏印", "食神"].includes(s.role));
  const routes = buried
    .filter(k => k.role === "七杀")
    .map(k => {
      const hits = active.filter(r => touches(r, k.at) && moving(r));
      const atRoot = hits.filter(
        r =>
          strain.has(r.type) &&
          roots.some(
            b =>
              b.position !== k.at &&
              touches(r, b.position) &&
              (!r.to || r.to === b.position)
          )
      );
      const nearby = supports.filter(
        s =>
          s.at === k.at ||
          links(k.at, s.at).length > 0 ||
          branches.some(
            b =>
              b.position === k.at &&
              bookRoot(s.stem, b.branch) &&
              stars.some(t => t.label === s.label)
          )
      );
      const seat = k.at === "day" && hits.length > 0;
      const ties = hits.map(r => r.type);
      const seal = nearby.filter(
        s =>
          s.available &&
          s.role !== "食神" &&
          (s.at === "day" ||
            roots.some(
              b => b.position === s.at || links(s.at, b.position).length
            ))
      );
      const food = nearby.filter(s => s.available && s.role === "食神");
      const activated = external(k.at) || hits.length > 0;
      const toBody = atRoot.length > 0 || seat;
      const visible = stars.some(s => s.stem === k.stem);
      const pressure =
        toBody &&
        (k.order === 0 || visible || hits.some(r => strain.has(r.type)));
      return {
        source: k.label,
        ties,
        seat,
        visible,
        activated,
        atRoot: atRoot.length > 0,
        seal: seal.map(s => s.label),
        food: food.map(s => s.label),
        constrained: nearby.filter(s => !s.available).map(s => s.label),
        review: activated && pressure && !seal.length && !food.length,
      };
    });
  return {
    buried,
    routes,
    stableSeals: stars
      .filter(
        s => ["正印", "偏印"].includes(tenGod(dm, s.stem)) && usableRoot(s.stem)
      )
      .map(s => s.label),
    events: active
      .filter(moving)
      .map(r => ({
        kind: r.type,
        chars: r.members.map(m => m.char).join(""),
        places: r.members.map(m => m.position),
        from: r.from,
        to: r.to,
      })),
    pending: relations
      .filter(r => moving(r) && r.conditionStatus === "pending")
      .map(r => r.name),
  };
}
