import { jadeGuard } from "./favorableLayout.mjs";
import { hiddenVariants, isHiddenRepeat } from "../../shared/bazi/yinHidden.ts";
import { hiddenOrigin } from "./hiddenOrigin.mjs";
import { isVisibleHour } from "./wholePattern.mjs";
import { controls } from "../../shared/bazi/constants.ts";
import { doorPhase } from "../../shared/qimenInk.ts";
import { additional } from "./patternBook.mjs";
import { boardExclusions } from "./election.mjs";
import { ring } from "./chart.mjs";
import {
  combinationBlocks,
  wonderControl,
  stemPairs,
} from "./combinations.mjs";

const refs = new Map(additional);
import { wonderPair } from "./patternConditions.mjs";
const timeTombs = { 丙戌: 6, 壬辰: 4, 癸未: 2, 戊戌: 6, 己丑: 8, 丁丑: 8 };
export const gengNames = Object.freeze([
  "岁格（年格）",
  "月格",
  "日格（原记日干）",
  "时格",
]);

// 主干对应多柱时仍是一宫，不计全盘和别宫的格。
export function gengParts(review) {
  return review
    .filter(v => v.scope === "本宫" && gengNames.includes(v.name))
    .map(v => v.name.split("（")[0]);
}

// 主盘、布局复盘与格名校读共用寄后同宫说明。试转盘只带走原暗干，不按新宫重排。
export function hiddenRepeatNote(c) {
  if (
    c.method !== "yinpan" ||
    !isHiddenRepeat(c) ||
    c.cells[1].shiftedOuter !== undefined
  )
    return "";
  const stem = hiddenVariants(c, c.chief, c.head).b;
  const origin = c.chief === 2 ? hiddenOrigin(c) : "值符、值使同宫。";
  const direction = c.dun === "阳" ? "阳遁顺飞" : "阴遁逆飞";
  return `${origin}按 W26 取旬首${c.head}入中，${direction}，${c.cells[c.chief].name}宫暗干${stem}。`;
}

// 仅供点宫校读。单宫与全盘分开，异文不构成第二次命中。
export function patternReview(c, n) {
  const cell = c.cells[n];
  if (c.method !== "yinpan" || c.manual || !cell || n === 5) return [];
  const { sky, ground, door, phase } = cell,
    top = sky[0],
    bottom = ground[0],
    pair = top + bottom;
  const day = c.pillars[2][0],
    hour = c.pillars[3];
  const out = [];
  const hit = (scope, name, why, extra = "", parts) =>
    out.push({
      scope,
      name,
      why,
      ref: refs.get(name) + extra,
      ...(parts && { parts }),
    });
  const here = (name, why, extra) => hit("本宫", name, why, extra);
  const board = (name, why, extra) => hit("全盘", name, why, extra);
  const variant = (name, why, extra) => hit("异文待核", name, why, extra);
  const main = "主干" + top + "加" + bottom;
  if (wonderPair(pair)) {
    if (c.gate === n)
      here(
        "三奇得使",
        main + "，值使" + door + "门同宫。两项均合，不据此解除其他限制。",
        "、另参 W36 ¶721、725"
      );
    else
      variant(
        "三奇得使",
        main + "合讲义干对，值使门在别宫。按同宫条件不取。",
        "、另参 W36 ¶725"
      );
  } else if (c.gate === n && "乙丙丁".includes(top))
    variant(
      "三奇得使",
      main + "，值使" + door + "门同宫，但干对不在讲义六组内。",
      "、另参 W35 ¶584–585"
    );
  if (jadeGuard(c, n))
    here("玉女守门", hour + "时，值使" + door + "门临地盘主干丁。");
  else if (c.gate === n && ground.includes("丁"))
    variant(
      "玉女守门",
      hour +
        "时，" +
        (bottom === "丁"
          ? "值使" + door + "门临地盘主干丁，时柱不在讲义六例内。"
          : "丁为地盘寄干，未按主干判入。"),
      bottom === "丁" ? "、另参 W35 ¶586–587" : ""
    );
  if (top === "庚") {
    const label = { 乙: "合格", 丙: "贼格", 丁: "破格" }[bottom];
    if (label)
      hit(
        "本宫",
        "奇格（合格、贼格、破格）",
        main + "，本宫为" + label + "。",
        "",
        [label]
      );
    c.pillars.forEach((p, i) => {
      if (p[0] === bottom)
        here(
          gengNames[i],
          main +
            "，地盘为" +
            "年月日时"[i] +
            "干。" +
            (i === 2 ? "又称伏干格，同一条件。" : ""),
          i === 2 ? "、另参 W36 ¶782–783" : ""
        );
    });
  }
  if (top === day && bottom === "庚")
    here("飞干格", main + "，天盘日干在上。", "、另参 W36 ¶784–785");
  const constrained = wonderControl(cell);
  if (constrained) here(constrained.name, constrained.why);
  if (cell.pressure)
    here("门迫", door + "门属" + doorPhase[door] + "，门克宫" + phase + "。");
  if (controls(phase, doorPhase[door]))
    here(
      "门制",
      cell.name +
        "宫属" +
        phase +
        "，克" +
        door +
        "门" +
        doorPhase[door] +
        "，与门迫分判。"
    );
  if (cell.void) here("空亡", hour + "时，本宫落时旬空。");
  // W15 ¶471–482 的“地盘乾六宫”指方位。实务同查天地盘主干、寄干。
  const stems = [...sky]
    .map((g, i) => [i ? "天寄" : "天盘", g])
    .concat([...ground].map((g, i) => [i ? "地寄" : "地盘", g]));
  for (const [name, mark, group] of [
    ["六仪击刑", "击刑", "戊己庚辛壬癸"],
    ["三奇入墓", "入墓", "乙丙丁"],
  ]) {
    const marked = stems
      .filter(([, g]) => group.includes(g) && c.marks(n, g).includes(mark))
      .map(([side, g]) => side + g);
    if (!marked.length) continue;
    here(
      name,
      marked.join("、") + "在" + cell.name + "宫" + mark + "。",
      "，实务按天地盘同论"
    );
  }
  // 同一宫内可以既有丙入墓，又有乙的异文。后者不写入盘面四害。
  if (n === 6 && sky.includes("乙"))
    variant(
      "三奇入墓",
      (top === "乙" ? "天盘乙" : "天寄乙") +
        "在乾六。W09、W22 列乙入乾墓，第十讲明确乙在乾不入墓，原盘从课堂。",
      "、W-R10 13:40–13:58"
    );
  if (hour[0] === top && timeTombs[hour] === n) {
    if (c.marks(n, top).includes("入墓"))
      here("时干入墓", hour + "时，天盘" + top + "在" + cell.name + "宫入墓。");
    else
      variant(
        "时干入墓",
        hour + "时，讲义列此宫，第十讲六仪不另论墓，盘面不加墓。"
      );
  }
  const conflicts = combinationBlocks(cell, c).filter(v =>
    v.startsWith("悖格")
  );
  if (conflicts.length)
    here(
      "悖格",
      "主寄同查，" + conflicts.map(s => s.slice(3, -1)).join("、") + "。"
    );
  if (isVisibleHour(c))
    board(
      "天显时格",
      c.pillars[2] +
        "日" +
        hour +
        "时，按日干和时柱核对。奇门催运纳吉仍排除伏吟。"
    );
  for (const type of ["伏", "反"]) {
    const matched = c.patterns.filter(s => s.endsWith(type + "吟"));
    if (matched.length)
      hit(
        "全盘",
        type + "吟（星" + type + "、门" + type + "、全" + type + "）",
        matched.join("、") +
          (matched.length === 2 ? "，全" + type + "吟。" : "。"),
        "",
        [
          ...matched.map(v => v.slice(0, -1)),
          ...(matched.length === 2 ? ["全" + type] : []),
        ]
      );
  }
  const repeat = hiddenRepeatNote(c);
  if (repeat) board("暗干伏吟", repeat);
  if (boardExclusions(c).includes("五不遇时"))
    board("五不遇时", "时干" + hour[0] + "克日干" + day + "，阴阳相同。");
  return out;
}

// W27 ¶1956 合列六式。格名校读查全盘，借贷依用户实务只对照值符原宫。
// W27 ¶1267 的悖格按常规判式另核，不能用这组六式代替。
export function w27Comparison(c, chiefOnly = false) {
  if (c?.purpose !== "question" || c.method !== "yinpan" || c.manual) return [];
  const pairs = new Map();
  for (const n of chiefOnly ? [c.chief] : ring) {
    const cell = c.cells[n];
    for (const pair of stemPairs(cell)) {
      const sky = cell.sky[0] === pair[0] ? "天盘" : "天寄";
      const ground = cell.ground[0] === pair[1] ? "地盘" : "地寄";
      pairs.set(pair, {
        n,
        detail: cell.name + "宫 · " + sky + " · " + ground,
      });
    }
  }
  const chief = c.cells[c.chief];
  const bing = chief.ground.indexOf("丙");
  const head = pairs.get("丙" + c.head);
  // 借贷沿用原来的值符宫结果。全盘校读另带宫号，避免按常规悖格图或文字猜宫。
  const row = (name, match) => ({
    name,
    detail: match?.detail ?? null,
    ...(!chiefOnly && match && { n: match.n }),
  });
  return [
    row("丙加符", head && { n: head.n, detail: head.detail + "旬首" + c.head }),
    row(
      "符加丙",
      bing >= 0 && {
        n: c.chief,
        detail: chief.name + "宫 · 天盘值符 · " + (bing ? "地寄丙" : "地盘丙"),
      }
    ),
    ...["丙丙", "丙癸", "癸丙", "庚己"].map(pair =>
      row(pair[0] + "加" + pair[1], pairs.get(pair))
    ),
  ];
}
