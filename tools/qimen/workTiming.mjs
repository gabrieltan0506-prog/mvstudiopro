import { separateBirthReason } from "./sameBirthPillars.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { branchPalace, relation } from "./chart.mjs";
import { tenGod } from "../../shared/bazi/constants.ts";

// 第 9 课 35:53–36:36 有明确的未应反例，第 40 课 67:54–68:33 是换单位例。
// 只查工作环境一项。对年月明印的直接作用只是线索，不能覆盖地支、调候及做功全法。
function workHits(chart, hits) {
  return hits.filter(
    h =>
      h.kind === "stem" &&
      ["year", "month"].includes(h.position) &&
      ["正印", "偏印"].includes(h.star) &&
      ["stemClash", "stemControl"].includes(h.type) &&
      ["正财", "偏财"].includes(tenGod(chart.dayMaster.stem, h.by))
  );
}

// W09 第 3518、4117、4645 段可见节月对宫位的复核。只取月支，避免重复计入月干。
export function checkWorkMonth(pan, month) {
  const n = branchPalace(month.pillar[1]);
  const platform = pan.locate(pan.pillars[3][0]);
  const marks = palaceLabels(n, pan.cells[n], pan.chief);
  const limits = palaceLabels(platform, pan.cells[platform], pan.chief);
  const relative =
    n + platform === 10
      ? "与岗位宫相对"
      : platformRelation(relation(platform, n), marks, limits);
  return (
    month.pillar +
    "月，月支" +
    month.pillar[1] +
    "落" +
    pan.cells[n].name +
    "，" +
    relative +
    (marks.length && n !== platform ? "，月支原宫见" + marks.join("、") : "") +
    (limits.length ? "，岗位宫受限：" + limits.join("、") : "") +
    (marks.length || limits.length ? "，不据此定落实时间。" : "。")
  );
}

const relationWords = {
  克我: "克平台宫",
  生我: "生平台宫",
  我克: "平台宫克此宫",
  我生: "平台宫生此宫",
  同宫: "与平台同宫",
  比和: "与平台比和",
};

function platformRelation(value, source, target) {
  return value === "生我" && (source.length || target.length)
    ? "虽相生，不作助力"
    : relationWords[value];
}

// W09 第 3397–3419、3841 段把人与事情分看。以下交叉核对是本工具的筛选条件。
// 不读八字判断，不用年支冲本人替代冲岗位，不把运和年重复出现的同字算成两票。
function platformReading(pan, segment) {
  const { self, platform, yearStem, yearBranch } = segment.readings[0];
  const limits = palaceLabels(platform, pan.cells[platform], pan.chief);
  const point = (label, p) => ({
    label,
    symbol: p.symbol,
    n: p.n,
    place: p.name,
    marks: palaceLabels(p.n, pan.cells[p.n], pan.chief),
    relation: p.toPlatform,
    opposite: p.n + platform === 10,
  });
  const luck = segment.readings.flatMap(r =>
    r.luck ? [point(segment.monthAsLuck ? "代运" : "运", r.luck)] : []
  );
  const annual = [point("年干", yearStem), point("年支", yearBranch)];
  const all = [...luck, ...annual];
  const push = p => p.opposite || p.relation === "克我";
  const help = p => p.relation === "生我" && !p.marks.length;
  // 有生有克但岗位受限时，保留分歧，不把原先的分看改判成共同压力。
  const mixed = all.some(push) && all.some(help);
  const limited = limits.length && (mixed || annual.some(help));
  const state =
    self === platform
      ? "shared"
      : limited
        ? "limited"
        : mixed
          ? "mixed"
          : annual.some(push)
            ? "pressure"
            : annual.some(help)
              ? "help"
              : "silent";
  return {
    state,
    limits,
    luck,
    annual,
    place: pan.cells[platform].name,
    stem: pan.pillars[3][0],
    self: pan.cells[self].name,
  };
}

export function workTiming(chart, pan, segment, luck, annual) {
  if (pan.method !== "yinpan" || pan.manual) return null;
  const board = platformReading(pan, segment);
  const a = workHits(chart, annual);
  const l = workHits(chart, luck);
  const paired = a.filter(x => l.some(y => y.key === x.key));
  const separate = separateBirthReason(chart, pan, segment);
  const comparable =
    !separate &&
    !segment.approximate &&
    !segment.monthAsLuck &&
    !!segment.luck &&
    !!segment.from &&
    !!segment.to;
  const repeat =
    paired.length > 0 &&
    paired.every(x => l.some(y => y.key === x.key && y.by === x.by));
  let verdict;
  if (separate) verdict = separate;
  else if (!comparable) verdict = "本段只分看";
  else if (board.state === "shared") verdict = "人岗同宫，分看";
  else if (board.state === "limited") verdict = "岗位宫受限，分看";
  else if (board.state === "mixed") verdict = "奇门有助有阻";
  else if (!a.length)
    verdict = board.state === "pressure" ? "仅奇门见压力" : "未见共同线索";
  else if (!paired.length) verdict = "大运未见同一明印受制";
  else if (board.state === "help") verdict = "两边提示有别";
  else if (board.state === "pressure")
    verdict = repeat ? "岗位压力有同源线索" : "两边均提示留意岗位压力";
  else verdict = "仅八字见线索";
  return { verdict, board, paired, repeat, annual: a, luck: l, comparable };
}

export function workText(work, early = false, monthAsLuck = false) {
  const phase = early ? "提前进气的运干" : "当令运";
  const { board: b, annual, paired } = work;
  const hit = h => h.by + h.verb + h.title + "（" + h.star + "）";
  const bz = annual.length
    ? "流年财星" +
      annual.map(hit).join("、") +
      "。" +
      (monthAsLuck
        ? "月柱代运，不作大运比对。"
        : paired.length
          ? work.repeat
            ? "运年同字，仅作一条线索。"
            : phase + "也作用于同一明印。"
          : phase + "未见财星冲克同一明印。")
    : "流年未见财星直接冲克年月明印。这一条不足以推断换岗。";
  const fmt = p =>
    p.label +
    p.symbol +
    "落" +
    p.place +
    "，" +
    platformRelation(p.relation, p.marks, b.limits) +
    (p.opposite ? "，且两宫相对" : "") +
    (p.marks.length ? "（" + p.marks.join("、") + "）" : "");
  const qm =
    "本人在" +
    b.self +
    "，时干" +
    b.stem +
    "所示岗位在" +
    b.place +
    (b.limits.length ? "（岗位宫受限：" + b.limits.join("、") + "）" : "") +
    "。" +
    [...b.luck, ...b.annual].map(fmt).join("。") +
    "。";
  const observe = monthAsLuck
    ? "首运前保留月柱与流年的对照，不据此推断调岗。"
    : annual.length || ["pressure", "mixed"].includes(b.state)
      ? "先核实汇报对象、职责范围或所在单位有无调整。工作量增加与正式调岗分开记录。"
      : "只看本项，不能推定岗位不变。";
  return { bz, qm, observe };
}
