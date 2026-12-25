import {
  detectRelationsWithExternal,
  detectHiddenCombines,
  guardOfStem,
  HIDDEN_STEMS,
  STEM_ELEMENT,
  ROOT_TABLE_COURSE,
  type PositionedPillar,
} from "../../../../shared/bazi";
import {
  bookRoot,
  displayRelation,
  position,
  unique,
  type Natal,
} from "./structure";
import { observe, type Observation } from "./indicators";
import type { CalendarMonth } from "./calendar";

// 三关在本位外单列。无来字时不虚构测试结果，受审校的格子须与每年或运段逐行绑定。
export type Gate = 0 | 0.5 | 1 | null;
export type CapacityRow = {
  key: string;
  arrival: string;
  marks: Gate[];
  reasons: string[];
  conclusion: string;
};
type Risk = {
  cause: string;
  degree: 1 | 2 | 3;
  periods: string[];
  action: string;
};
// 两处表格的主语不同。风险行须以来字开头，供运段日期判断使用。
function punishmentText(
  first: string,
  second: string,
  from: string | undefined,
  firstPosition: string
) {
  if (!from) return first + "與" + second + "相刑";
  return from === firstPosition
    ? first + "刑" + second
    : first + "受" + second + "刑";
}

export function capacityOf(
  chart: Natal,
  calendar: CalendarMonth[],
  notes?: readonly CapacityRow[]
) {
  const { cards, roots } = chart.details;
  const me = STEM_ELEMENT[chart.dm],
    seal = chart.roleOf(4);
  const seals = chart.natal.filter(p => STEM_ELEMENT[p.stem] === seal);
  const columns = chart.natal.map((p, i) => {
    const h = bookRoot(chart.dm, p.branch);
    const isSeal = seals.includes(p);
    const helper = STEM_ELEMENT[HIDDEN_STEMS[p.branch][0]] === seal;
    const base = cards[i];
    const name = position[p.position];
    const rank = h
      ? me === "土" && "丑辰".includes(p.branch)
        ? "末等根"
        : h.isStorage
          ? "庫中根"
          : h.role === "本气"
            ? "本氣根"
            : "同類根"
      : "";
    return {
      name,
      stem: p.stem,
      branch: p.branch,
      weight: base.weight,
      area: base.area,
      support: helper || seals.some(s => bookRoot(s.stem, p.branch)),
      root: h?.hiddenStem ?? "",
      rank,
      isSeal,
      helper,
      virtual: isSeal && !chart.natal.some(t => bookRoot(p.stem, t.branch)),
      baseGod: base.hidden[0].god,
    };
  });
  const rootBranches =
    me === "土"
      ? ["未", "戌", "巳", "午", "辰", "丑"]
      : [...ROOT_TABLE_COURSE[me]];
  const risks = new Map<string, Risk>();
  const overlapped = (
    r: { members: ReadonlyArray<{ position: string }> },
    others: { type: string; members: ReadonlyArray<{ position: string }> }[]
  ) =>
    others.some(
      x =>
        x.type === "stemCombine" &&
        x.members.every(n => r.members.some(m => m.position === n.position))
    );
  const rows: Array<
    CapacityRow & { year: number; title: string; total: number | null }
  > = [];
  const addRisk = (
    cause: string,
    degree: Risk["degree"],
    period: string,
    action: string
  ) => {
    const item = risks.get(cause) ?? { cause, degree, periods: [], action };
    if (!item.periods.includes(period)) item.periods.push(period);
    risks.set(cause, item);
  };
  const scan = (obs: Observation, period: string) => {
    const e = obs.external;
    const threats: string[] = [];
    const rel = detectRelationsWithExternal(chart.natal, [e], {
      profile: "mangpai",
    });
    for (const r of rel.branches) {
      if (
        !r.effective ||
        r.conditionStatus === "pending" ||
        !["sixClash", "harm", "punishment", "triplePunishment"].includes(r.type)
      )
        continue;
      if (r.type === "harm" && r.to === e.position) continue;
      for (const n of r.members.filter(n => n.position !== e.position)) {
        const c = columns.find(c => c.name === position[n.position]);
        if (!c || (!c.root && !c.helper)) continue;
        const natal = c.name + "支" + c.branch;
        const cause =
          r.type === "punishment"
            ? punishmentText(e.branch, natal, r.from, e.position)
            : e.branch + displayRelation(r) + natal;
        addRisk(
          cause,
          c.root && (roots.length === 1 || c.rank === "本氣根") ? 3 : 2,
          period,
          c.name === "日"
            ? r.type === "sixClash"
              ? "先核共同生活的時段，原定約會要改期，另給一個確定的日期。"
              : "若有共同開支，核對誰已經付過，代墊的項目分開記。"
            : c.name === "時"
              ? "先交可以驗收的部分，另留熟悉情況的人處理臨時改動。"
              : c.name === "年"
                ? "若要長輩或舊識出面，先核對他能協助的範圍和時間。"
                : "先穩住已接下的責任。留一位可以代辦的人，新增事項另排日期。"
        );
        threats.push(cause);
      }
    }
    for (const r of rel.stems) {
      if (!r.effective || !["stemCombine", "stemControl"].includes(r.type))
        continue;
      if (
        r.type === "stemControl" &&
        (r.controller !== e.position || overlapped(r, rel.stems))
      )
        continue;
      const target = seals.find(s =>
        r.members.some(m => m.position === s.position)
      );
      if (!target) continue;
      const guard =
        r.type === "stemControl"
          ? guardOfStem(chart.natal, target)?.replace("时", "時")
          : undefined;
      const cause =
        e.stem +
        displayRelation(r) +
        position[target.position] +
        "干" +
        target.stem +
        (guard ? "，" + guard + "擋" : "");
      addRisk(
        cause,
        guard ? 1 : 2,
        period,
        guard
          ? target.position === "year"
            ? "有人願意引薦，仍須確認由誰作決定，保留原始聯絡紀錄。"
            : "已有一層接應，仍須親自核對文件、署名和有效期。"
          : target.position === "hour"
            ? "原有承諾未落實前，交付可分批確認，餘下的另訂日期。"
            : target.position === "year"
              ? "若由舊識牽線，先問清楚對方現時能接哪一段，避免重複託人。"
              : "若協助者另有安排，先確認誰能代辦，何時給書面答覆。"
      );
      if (!guard) threats.push(cause);
    }
    return unique(threats);
  };
  function append(year: number, title: string, r: CapacityRow) {
    const note = notes ? notes[rows.length] : r;
    if (
      !note ||
      note.key !== r.key ||
      !Array.isArray(note.marks) ||
      note.marks.length !== 3 ||
      !Array.isArray(note.reasons) ||
      note.reasons.length !== 3 ||
      ![...note.reasons, note.conclusion, note.arrival].every(
        s => typeof s === "string" && s.trim()
      ) ||
      !note.marks.every(m => [0, 0.5, 1, null].includes(m))
    )
      throw Error("承載三關補註與年份或運段不符");
    const { marks, reasons, conclusion, arrival } = note;
    const total =
      marks.every(m => m !== null) ||
      (marks[0] === null && marks[1] === null && marks[2] === 0)
        ? marks.reduce<number>((x, m) => x + (m ?? 0), 0)
        : null;
    rows.push({
      year,
      title,
      key: r.key,
      marks: [...marks],
      reasons: [...reasons],
      conclusion,
      arrival,
      total,
    });
  }
  function test(key: string, obs: Observation, loss: string[]): CapacityRow {
    const e = obs.external;
    const root = e.only !== "stem" && bookRoot(chart.dm, e.branch);
    const arrives =
      e.only !== "stem" ? seals.filter(p => bookRoot(p.stem, e.branch)) : [];
    const newSeal = e.only !== "branch" && STEM_ELEMENT[e.stem] === seal;
    const present = root || arrives.length || newSeal;
    const rel = detectRelationsWithExternal(chart.natal, [e], {
      profile: "mangpai",
    });
    const stops = rel.branches.filter(
      r =>
        r.effective &&
        r.conditionStatus !== "pending" &&
        [
          "sixCombine",
          "sixClash",
          "harm",
          "punishment",
          "triplePunishment",
        ].includes(r.type) &&
        (r.type !== "harm" || r.to === e.position)
    );
    const hidden = detectHiddenCombines([...chart.natal, e]).filter(
      r =>
        r.conditionStatus !== "pending" &&
        r.members.some(m => m.position === e.position)
    );
    const blocked = [...stops, ...hidden].map(r => {
      const n = r.members.find(m => m.position !== e.position)!;
      const natal = position[n.position] + "支" + n.char;
      if (r.type === "punishment")
        return punishmentText(natal, e.branch, r.from, n.position);
      return (
        natal +
        (r.type === "hiddenCombine" ? "暗合" : displayRelation(r)) +
        e.branch
      );
    });
    if (newSeal)
      for (const r of rel.stems) {
        if (
          !r.effective ||
          (r.type === "stemControl" && overlapped(r, rel.stems)) ||
          !(
            r.type === "stemCombine" ||
            (r.type === "stemControl" && r.controlled === e.position)
          )
        )
          continue;
        const n = r.members.find(m => m.position !== e.position)!;
        blocked.push(
          position[n.position] + "干" + n.char + displayRelation(r) + e.stem
        );
      }
    const arrival =
      [
        root ? e.branch + "藏" + root.hiddenStem + "，為日主立根" : "",
        arrives.length
          ? e.branch + "見" + arrives.map(s => s.stem).join("、") + "的根"
          : "",
        newSeal ? e.stem + "印透出" : "",
      ]
        .filter(Boolean)
        .join("。") || "未添根印";
    const weak =
      newSeal &&
      !chart.natal.some(p => bookRoot(e.stem, p.branch)) &&
      !(e.only !== "stem" && bookRoot(e.stem, e.branch));
    const peer = root && root.hiddenStem !== chart.dm;
    const first: Gate = !present
      ? null
      : blocked.length
        ? null
        : weak && !root
          ? 0
          : 1;
    const second: Gate = !present ? null : peer ? 0.5 : 1;
    const third: Gate = loss.length ? 0 : present ? 1 : null;
    return {
      key,
      arrival,
      marks: [first, second, third],
      reasons: [
        !present
          ? "未有來字可驗"
          : blocked.length
            ? unique(blocked).join("、") + "，能否留住分看"
            : weak && !root
              ? "新印未見實根"
              : "未見原局直接截住來字",
        !present
          ? "不另判助力"
          : root
            ? peer
              ? "同類也得力，先約好分工"
              : "日主得根，仍要分清共同開支"
            : "印可接應，先看根有無留住",
        loss.length ? loss.join("、") : "未見原有根印直接受損",
      ],
      conclusion: loss.length
        ? (present
            ? (root
                ? e.branch + "到"
                : newSeal
                  ? e.stem + "印到"
                  : e.branch + "見印根") + "，"
            : "") +
          "先看" +
          loss[0]
        : !present
          ? "回看原局"
          : first === 1 && second === 1
            ? "有接應，再核可用時間"
            : "先核分工，不把助力算足",
    };
  }
  const seen = new Set<string>();
  for (const year of unique(calendar.map(m => m.year))) {
    const ms = calendar.filter(m => m.year === year);
    const annual = observe(chart, "annual", ms[0].yearPillar);
    const threats = scan(annual, String(year));
    const newSegments = [] as {
      start: string;
      obs: Observation;
      loss: string[];
    }[];
    const checked = new Set<string>();
    for (const p of ms.flatMap(m => m.phases)) {
      const k = p.luck + p.active;
      if (checked.has(k)) continue;
      checked.add(k);
      const obs = observe(chart, "luck", p.luck, [annual.external], p.active);
      const loss = scan(obs, String(year));
      threats.push(...loss);
      if (!seen.has(k) && p.active === p.luck[1])
        newSegments.push({ start: p.start, obs, loss });
      seen.add(k);
    }
    append(
      year,
      year + " " + ms[0].yearPillar,
      test(String(year), annual, unique(threats))
    );
    for (const s of newSegments) {
      append(
        year,
        (s.start === calendar[0].start ? "在運 " : "運 ") + s.start,
        test(s.start, s.obs, s.loss)
      );
    }
  }
  if (notes && notes.length !== rows.length) throw Error("承載三關補註數不符");
  return {
    columns,
    rootBranches,
    me,
    seal,
    food: chart.roleOf(1),
    wealth: chart.roleOf(2),
    officer: chart.roleOf(3),
    risks: Array.from(risks.values()).sort((a, b) => b.degree - a.degree),
    rows,
  };
}
