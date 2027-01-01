import { basisInRange } from "./phaseBasis";

// 第04课 32:51、37:05 与第05课 13:46。仅解释引擎已经判定的方向。
// 轻重表示先处理哪件事，不改变引擎日分，也不把合、冲、刑、穿当成疾病或事故。
type Period = {
  basis: readonly string[];
  pillar: string;
  phases?: readonly { start: string; active: string }[];
};
const quotedPair =
  /(流月|流年|運|年|月|日|時)([子丑寅卯辰巳午未申酉戌亥])(穿(?:（害）)?|刑|三刑|克|生|沖)(流月|流年|運|年|月|日|時)([子丑寅卯辰巳午未申酉戌亥])/g;
const pair = new RegExp("^" + quotedPair.source + "$");
function columnPair(first: string, second: string) {
  return [first, second].sort().join("|");
}
function normalizePair(text: string) {
  return text
    .replaceAll("运", "運")
    .replaceAll("时", "時")
    .replaceAll("冲", "沖");
}
function evidence(text: string) {
  const m = normalizePair(text).match(pair);
  if (!m) return;
  const [, left, a, verb, right, b] = m;
  const pos = [left, right];
  const kind = (a + b).split("").sort().join("");
  const is = (s: string) => s === a + b || s === b + a;
  const monthly = pos.includes("流月");
  const annual = pos.includes("流年");
  const luck = pos.includes("運");
  if (!monthly && !annual && !luck) return;
  if (luck && (monthly || annual)) return;
  const scope = pos.find(x => ["年", "月", "日", "時"].includes(x));
  const collision =
    verb === "三刑" || verb === "刑" || verb === "沖" || verb.startsWith("穿");
  if (!collision && !(is("酉戌") && a === "戌")) return;
  return {
    kind,
    columns: columnPair(left + a, right + b),
    a,
    b,
    verb,
    monthly,
    annual,
    luck,
    scope,
    is,
    active: left === "運" ? a : right === "運" ? b : undefined,
  };
}
// 只在追问点名某组地支时调整三条依据的次序。先由调用方裁切可见运段，
// 匹配时略去日期，给回答端仍保留整行及其起止日，不根据问句另推生克。
export function questionBasis(basis: readonly string[], question: string) {
  // 复述“流年戌生日酉”时，两侧柱位都要相同。换运后的生克仍以原段为准。
  const columns = new Set<string>();
  const remaining = normalizePair(question)
    .replace(/\s+/g, "")
    .replaceAll("(害)", "（害）")
    .replace(quotedPair, (_, left, a, _verb, right, b) => {
      columns.add(columnPair(left + a, right + b));
      return " ";
    });
  const pairs = Array.from(
    remaining.matchAll(
      /([子丑寅卯辰巳午未申酉戌亥])(?:穿|刑|克|生|沖)?([子丑寅卯辰巳午未申酉戌亥])/g
    ),
    ([, a, b]) => a + b
  );
  if (!pairs.length && !columns.size) return basis.slice(0, 3);
  type Match = { line: string; group: string };
  const dated: Match[] = [],
    named: Match[] = [],
    other: string[] = [];
  for (const line of basis) {
    const text = line.split(" · ").at(-1)!;
    const hit = evidence(text);
    if (!hit || (!columns.has(hit.columns) && !pairs.some(hit.is))) {
      other.push(line);
      continue;
    }
    const group = columns.has(hit.columns) ? hit.columns : hit.kind;
    (text === line ? named : dated).push({ line, group });
  }
  // 先留出每组所需的一条，余位仍按日期优先补充同组的换运前后依据。
  const matches = [...dated, ...named];
  const pending = new Set(matches.map(m => m.group));
  const selected: string[] = [];
  for (const { line, group } of matches) {
    if (pending.delete(group) || selected.length + pending.size < 3)
      selected.push(line);
    if (selected.length === 3) break;
  }
  return [...selected, ...other].slice(0, 3);
}

type Hit = NonNullable<ReturnType<typeof evidence>>;
function example(h: Hit, hits: Hit[], branch: string) {
  const family = h.scope === "年",
    personal = h.scope === "日",
    later = h.scope === "時";
  if (h.is("酉戌")) {
    const up = hits.find(x => x.verb === "生"),
      down = hits.find(x => x.verb === "克" || x.verb.startsWith("穿"));
    if (up && down)
      return "酉戌有助也有阻。若評核嚴格，拿出能複查的紀錄，別因一次追問就放棄申請。";
    if (up)
      return "戌生酉，適合把經驗交給別人複核。可先拿一份樣稿請人圈出不清楚的地方。";
    if (h.a === "酉")
      return "酉戌穿。若忙著交件，容易擠掉原有安排。先確認誰能替班，再約第二場。";
    if (personal)
      return branch === "戌"
        ? "酉戌穿。若驗收時又要永久授權，先結清已交部分，買斷另談。"
        : "酉戌穿。若收到一筆共用款，先拆出分成和家用，別把全額算作結餘。";
    return "酉戌穿。若交件後被要求重寫，先請對方指出哪項依據不足，再改結論。";
  }
  if (h.is("子未")) {
    if (h.a === "子" && h.scope === "月")
      return "子未穿。若不同小組一起收費，對照各自清單，別為同一項目付兩次。";
    if (h.a === "子")
      return "子未穿。舊約若又要你抽空支援，先扣掉那段時間，再答應新日期。";
    if (family)
      return "子未穿。若介紹人先答應、付款人還沒點頭，先問誰能簽字，別急著推掉別的工作。";
    if (later)
      return "子未穿。若集體訂房要你先墊錢，先核名單和退訂條件，留足自己的路費。";
    return "子未穿。若兩邊都想用同一筆預算，先分清各自負擔，再交訂金。";
  }
  if (h.verb === "三刑")
    return "丑未戌三刑。若考核、搬遷和家事撞期，先保住不能補辦的日期，交通留改期餘地。";
  if (h.is("戌未")) {
    if (branch === "戌")
      return h.scope === "月"
        ? "戌未刑。若兩處登記的出勤不同，帶著班表在離開前找負責人更正。"
        : "戌未刑。若主管同意追加工作，經辦人卻只認原約，先請雙方確認新增費用。";
    return "戌未刑。若按一套要求做完，另一邊卻不認，先取最新範例核對，免得整份重寫。";
  }

  if (h.verb === "沖")
    return (
      h.a +
      h.b +
      "沖。" +
      (family
        ? "若出行和家中約定撞期，先找人接手再訂票。"
        : personal
          ? "若共同安排臨時變動，先問清能否改期，再付不可退的費用。"
          : later
            ? "若交付地點改了，先核地址和到場人手，別趕兩個場次。"
            : "若報到地點臨時更換，先確認班表，再安排交通。")
    );
  return (
    h.a +
    h.b +
    (h.verb === "刑"
      ? "刑。若表格和口頭要求不同，先找有權簽字的人確認版本。"
      : "穿。若答應幫忙的人臨時缺席，先確認替手，別讓整件事只靠一人。")
  );
}
function explain(period: Period, matches: Hit[], changed?: string) {
  // 月表只突出本月新增、重见或换段的作用，避免把全年同一句复制十二次。

  const month = !!period.phases;
  const branch = period.pillar[1];
  const important = matches.filter(
    h =>
      h.monthly ||
      !month ||
      h.a === branch ||
      h.b === branch ||
      (h.luck && changed === h.active)
  );
  const priority = (h: Hit) =>
    h.verb === "三刑"
      ? 6
      : h.is("酉戌")
        ? 5
        : h.is("子未")
          ? 4
          : h.is("戌未")
            ? 3
            : h.verb === "沖"
              ? 1
              : 2;
  important.sort(
    (a, b) => priority(b) - priority(a) || Number(b.monthly) - Number(a.monthly)
  );
  const focus = important[0];
  if (!focus) return;
  const group = matches.filter(h => h.kind === focus.kind);
  const repeated =
    group.some(h => h.monthly) &&
    group.some(h => !h.monthly && (h.annual || h.luck));
  const soft = group.every(h => h.verb === "生");
  const weight = soft
    ? "可借力"
    : repeated || focus.verb === "三刑"
      ? "優先處理"
      : "留意";
  const extra = important.find(
    h => h.kind !== focus.kind && h.is("未戌") && h.verb === "刑" && h.monthly
  );
  return {
    weight,
    detail:
      example(focus, group, branch) +
      (extra && focus.is("酉戌")
        ? "戌未刑也提醒你，口頭同意和書面條款要一致。"
        : ""),
  };
}

type Phase = { start: string; endExclusive: string; active: string };
// 流年的依据汇总了各运段。按运支筛选后再定轻重，避免把下半年的事提前到年初。
export function relationshipWindows(period: Period, phases: readonly Phase[]) {
  const windows: {
    start: string;
    endExclusive: string;
    weight: string;
    detail: string;
  }[] = [];
  for (const [index, phase] of Array.from(phases.entries())) {
    const hits = basisInRange(period.basis, phase, true)
      .map(evidence)
      .filter((v): v is Hit => !!v);
    const advice = explain(
      period,
      hits.filter(
        h => !h.luck || (!!h.active && phase.active.includes(h.active))
      ),
      index ? phase.active : undefined
    );
    if (!advice) continue;
    const last = windows.at(-1);
    if (
      last &&
      last.endExclusive === phase.start &&
      last.weight === advice.weight &&
      last.detail === advice.detail
    )
      last.endExclusive = phase.endExclusive;
    else
      windows.push({
        start: phase.start,
        endExclusive: phase.endExclusive,
        ...advice,
      });
  }
  return windows;
}

export function relationshipAdvice(
  period: Period,
  phases?: readonly Phase[],
  date?: string
) {
  if (!phases) {
    const text = explain(
      period,
      period.basis.map(evidence).filter((v): v is Hit => !!v),
      period.phases?.[1]?.active
    );
    return text ? text.weight + "　" + text.detail : "";
  }
  const windows = relationshipWindows(period, phases);
  const stamp = (s: string) => s.slice(5, 10).replace("-", "/");
  return windows
    .filter(w => !date || (w.start <= date && date < w.endExclusive))
    .map(w => {
      const range =
        !date &&
        (w.start !== phases[0].start ||
          w.endExclusive !== phases.at(-1)!.endExclusive)
          ? stamp(w.start) +
            "–" +
            stamp(
              new Date(Date.parse(w.endExclusive) - 86400000).toISOString()
            ) +
            "　"
          : "";
      return range + w.weight + "　" + w.detail;
    })
    .join(" ");
}
