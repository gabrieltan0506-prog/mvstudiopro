import {
  ELEMENTS,
  BRANCH_ELEMENT,
  STEM_COMBINES,
  STEM_ELEMENT,
  STEMS,
  combineGodGroup,
  controls,
  detectStemRelations,
  generates,
  isNatalPosition,
  tenGod,
  yearStemCombineReadings,
  type Stem,
  type PositionedPillar,
} from "../../../../shared/bazi";
import type { Natal } from "./structure";

// 《滴天髓·通关》只给相生路径。总则146，五合不增加原局的五行。
export function bridgeTable(dm: Stem) {
  return STEM_COMBINES.map(([a, b]) => {
    const [from, to] = controls(STEM_ELEMENT[a], STEM_ELEMENT[b])
      ? [a, b]
      : [b, a];
    const left = STEM_ELEMENT[from],
      right = STEM_ELEMENT[to];
    const via = ELEMENTS.find(x => generates(left, x) && generates(x, right));
    if (!via) throw Error("五合通关路径不完整");
    const stems = STEMS.filter(g => STEM_ELEMENT[g] === via);
    return {
      pair: a + b,
      from,
      to,
      via,
      path: left + "生" + via + "，" + via + "生" + right,
      group: combineGodGroup(tenGod(dm, stems[0])),
      by: stems.map(g => g + tenGod(dm, g)),
    };
  });
}

const names: Record<string, string> = {
  year: "年干",
  month: "月干",
  day: "日干",
  hour: "时干",
  luck: "运干",
  annual: "流年干",
};
const label = (m: { position: string; char: string }) =>
  names[m.position] + m.char;

// 先看合是谁来合谁。只列原局或当令运、流年对原局的明合，不用藏干补出天干五合。
export function inspectBridges(
  chart: Natal,
  luck: PositionedPillar,
  annual: PositionedPillar
) {
  if (
    luck.position !== "luck" ||
    !luck.only ||
    annual.position !== "annual" ||
    annual.only
  )
    throw Error("请核对当令大运和流年");
  const { dm } = chart;
  const table = bridgeTable(dm);
  const pillars = [...chart.natal, luck, annual];
  const stems = detectStemRelations(pillars, {
    profile: "mangpai",
    luckAnnualInteraction: false,
  }).filter(s => s.effective);
  const readings = yearStemCombineReadings(
    { dayMaster: { stem: dm } },
    { relations: { stems } }
  );
  const hits = stems
    .filter(s => s.type === "stemCombine")
    .map(s => {
      const [n, c] = s.members;
      const row = table.find(
        x => x.pair === n.char + c.char || x.pair === c.char + n.char
      )!;
      const reading = readings.find(
        r => r.comer.position === c.position && r.natal.position === n.position
      );
      const who = (v: typeof n) =>
        label(v) +
        "（" +
        (v.position === "day" ? "日主" : tenGod(dm, v.char as Stem)) +
        "）";
      const title = isNatalPosition(c.position)
        ? who(n) + "合" + who(c)
        : who(c) + "合" + who(n);
      const exposed = pillars.filter(
        p => p.only !== "branch" && STEM_ELEMENT[p.stem] === row.via
      );
      const visible = exposed.map(p => names[p.position] + p.stem);
      const links = stems
        .filter(
          r =>
            r.type !== "stemControl" &&
            r.members.some(m => exposed.some(p => p.position === m.position))
        )
        .map(
          r =>
            label(r.members[0]) +
            (r.type === "stemCombine" ? "合" : "冲") +
            label(r.members[1])
        );
      const branches = chart.natal
        .filter(p => BRANCH_ELEMENT[p.branch] === row.via)
        .map(p => names[p.position].replace("干", "支") + p.branch);
      // 岁运官杀来合食伤，另核原局有效的食神制杀，不把隔柱克当成做功。
      const controlsKill =
        reading?.kind === "officerFood" && tenGod(dm, n.char as Stem) === "食神"
          ? chart.natal
              .filter(
                p =>
                  tenGod(dm, p.stem) === "七杀" &&
                  stems.some(
                    r =>
                      r.type === "stemControl" &&
                      r.controller === n.position &&
                      r.controlled === p.position
                  )
              )
              .map(
                p => label(n) + "制" + names[p.position] + p.stem + "（七杀）"
              )
          : [];
      // 第35课的财制印、第8课的比劫与食伤，和官合食伤的实务建议分开。

      const review =
        reading?.kind === "wealthSeal" ||
        reading?.kind === "peerWealth" ||
        reading?.kind === "officerFood";
      let action: string;
      if (reading?.kind === "wealthSeal")
        action =
          "先看印是否在支撑工作、学习或信誉。若确因款项拖累履约，按合同整理验收、对账和往来记录，请经办机构或中立第三方协调。官杀通关与比肩制财分开看。";
      else if (reading?.kind === "peerWealth")
        action =
          "若分账有争议，先明确任务、交付与分配条件，再按成果结算。食伤生财与比劫克财可同时存在。";
      else if (reading?.kind === "officerFood")
        action =
          "保留专业能力被单位采用的机会。若杂务挤占本职，可带教同事、整理流程，把解决的问题和改善前后的数据写进考核，明确署名和验收人。接到差事不等于提拔，任命另看正式文件。" +
          (controlsKill.length
            ? "原有食神制杀还要保留，财也能生杀，不直接加" + row.via + "。"
            : "");
      else if (
        reading?.tone === "gain" ||
        (isNatalPosition(c.position) && n.position === "day") ||
        (isNatalPosition(c.position) && c.position === "day")
      )
        action = "先保留合得的作用，不为拆合另补。";
      else if (reading?.tone === "mixed")
        action = "约束和助力同时看，保留有用的一面，不直接拆合。";
      else action = "先核实双方作用与实际牵制，不凭合名增补。";
      return {
        row,
        title,
        kind: reading?.kind,
        review,
        action,
        visible,
        branches,
        controlsKill,
        links,
      };
    });
  return { table, hits };
}
