import { detectRelationsWithExternal } from "../../../../shared/bazi/relations";
import type { Observation } from "./indicators";
import type { Natal } from "./structure";

// 第17课 47:15–47:29、取法总则第145、173条。日干制运庚为财，
// 同一庚也合住原局明印乙。只标财路有牵制，不改得分或推算实际盈亏。
export function wealthConstraint(natal: Natal, luck: Observation): boolean {
  const active = luck.external;
  if (
    active.position !== "luck" ||
    active.only !== "stem" ||
    active.stem !== "庚" ||
    natal.roleOf(2) !== "金" ||
    natal.roleOf(4) !== "木"
  )
    return false;

  const { stems } = detectRelationsWithExternal(natal.natal, [active], {
    profile: "mangpai",
    luckAnnualInteraction: false,
  });
  return (
    stems.some(
      r =>
        r.effective &&
        r.type === "stemControl" &&
        !r.isAlsoClash &&
        r.controller === "day" &&
        r.controlled === "luck"
    ) &&
    stems.some(
      r =>
        r.effective &&
        r.type === "stemCombine" &&
        r.members.some(m => m.position !== "luck" && m.char === "乙")
    )
  );
}
