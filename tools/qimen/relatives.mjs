// 王氏原段定位见知识库《课堂笔记精读》07、09、11。只读排盘，不改变原宫或代做空亡转宫。
const stems = "甲乙丙丁戊己庚辛壬癸",
  branches = "子丑寅卯辰巳午未申酉戌亥";
const sexName = { male: "男", female: "女" };
export const peerFriends = {
  friendMale: "平辈朋友（男）",
  friendFemale: "平辈朋友（女）",
};
const kin = {
  friendMale: [peerFriends.friendMale, 1, "male"],
  friendFemale: [peerFriends.friendFemale, 1, "female"],
  father: ["父亲", 0, "male"],
  mother: ["母亲", 0, "female"],
  brother: ["兄弟", 1, "male"],
  sister: ["姐妹", 1, "female"],
  son: ["儿子", 3, "male"],
  daughter: ["女儿", 3, "female"],
};
export const partnerStem = g => stems[(stems.indexOf(g) + 5) % 10];
const pillar = i => "年月日时"[i] + "干";
const parity = g => stems.indexOf(g) % 2;
const same = (a, b) => parity(a) === parity(b);
const polar = g => (parity(g) ? "阴" : "阳");
const validStem = g =>
  typeof g === "string" && g.length === 1 && stems.includes(g);

function locate(c, g) {
  if (!validStem(g)) throw Error("请选择一个天干");
  const n = c.locate(g);
  if (!c.cells[n]) throw Error("未找到这个天干所在的宫，请核对排盘");
  return n;
}

// W06 ¶116，W02 ¶78、208，W03 ¶172，W04 ¶153–154，W26 ¶449。
// 长晚辈是来问者相对预测师的关系，不按两人的年龄差猜测。
function positions(present, relation) {
  if (relation === "solo")
    return [2, null, "自己起局，自占者取日干。", "W02 ¶208"];
  if (relation === "junior")
    return [
      present ? 2 : 3,
      0,
      "已知来问者是晚辈，到场看日干，未到看时干，预测师看年干。",
      "W03 ¶172",
    ];
  if (relation === "senior")
    return [
      present ? 2 : 0,
      null,
      "已知来问者是长辈，到场看日干，未到按辈分看年干。",
      "W02 ¶78、W04 ¶154、W26 ¶449",
    ];
  return present
    ? [2, 1, "当面问事，来人看日干，预测师看月干。", "W06 ¶116"]
    : [1, 2, "远程问事，来问者看月干，预测师看日干。", "W06 ¶116、W09 ¶2794"];
}

// present 始终表示来问者是否在场。亲属是否在场交给调用方单独转宫（W09 ¶2038）。
export function findPerson(
  c,
  { present, clientSex, readerSex, target = "self", relation = "ordinary" } = {}
) {
  if (
    typeof present !== "boolean" ||
    !["ordinary", "junior", "senior", "peer", "solo"].includes(relation)
  )
    throw Error("请核对来问者的在场情况与辈分");
  if (
    !["self", "reader", "spouse"].includes(target) &&
    !(typeof target === "string" && Object.hasOwn(kin, target))
  )
    throw Error("请核对所问的人");
  for (const sex of [clientSex, readerSex])
    if (sex !== undefined && !["male", "female"].includes(sex))
      throw Error("请核对性别选项");
  const [client, reader, context, source] = positions(present, relation);
  const gs = c.pillars.map(p => p[0]);
  const [, , day, hour] = gs,
    warnings = [];
  const result = (i, stem, explanation, evidence, extra = {}) => {
    const n = stem ? locate(c, stem) : null;
    if (stem === "甲") explanation += "甲看值符所在宫。";
    return {
      target,
      stem,
      n,
      pillar: i === null ? null : pillar(i),
      explanation,
      evidence,
      warnings,
      ...extra,
    };
  };
  if (target === "self" || target === "reader") {
    const i = target === "self" ? client : reader;
    if (i === null) {
      const reason =
        relation === "solo"
          ? "自占时没有另一位预测师。"
          : "原例没有交代此时预测师单独取哪一干，暂不另定。";
      warnings.push(reason);
      return result(null, null, reason, source);
    }
    if (reader !== null && locate(c, gs[client]) === locate(c, gs[reader]))
      warnings.push("来问者与预测师同宫，两个身份仍分开看。");
    return result(
      i,
      gs[i],
      context +
        (target === "self" ? "本人" : "预测师") +
        "取" +
        pillar(i) +
        gs[i] +
        "。",
      source
    );
  }

  // 来问者和预测师按辈分定位后，亲属仍单独辨认。同宫不能替代身份核对。
  function distinguish(name, stem) {
    const n = locate(c, stem);
    if (n === locate(c, gs[client]))
      warnings.push(name + "与来问者同宫，保留两人身份。");
    if (reader !== null && n === locate(c, gs[reader])) {
      const match = stem === gs[reader] ? "同干" : "同宫";
      warnings.push(name + "与预测师" + match + "，分别看待两个身份。");
    }
    if (stem === hour)
      warnings.push(name + "与时干同干，人物和所问的事要分开看。");
  }

  if (target === "spouse") {
    const base = gs[client],
      stem = partnerStem(base);
    if (client === 0 || client === 3)
      warnings.push(
        "此处先按辈分定位来问者，再取合干看配偶。属于两条规则的合用，建议用年命复核。"
      );
    distinguish("配偶", stem);
    return result(
      client,
      stem,
      "来问者原" + pillar(client) + base + "，取合干" + stem + "看配偶。",
      "W09 ¶2790–2798、2801–2807",
      { base }
    );
  }

  // W09 ¶1970–1974、5094–5095。阴阳相对日干辨别，父母换合干，同辈晚辈换同五行。
  const [name, i, sex] = kin[target],
    base = gs[i],
    solo = relation === "solo";
  if (solo && clientSex && readerSex && clientSex !== readerSex)
    throw Error("自占者只有一人，请核对性别后再代问亲属。");
  const anchor = solo ? "自占者" : present ? "来问者" : "预测师";
  const ref = solo ? (readerSex ?? clientSex) : present ? clientSex : readerSex;
  const evidence = Object.hasOwn(peerFriends, target)
    ? "W09 ¶1970–1974、2397、2794、5094–5095，W02 ¶167"
    : "W09 ¶1970–1974、5094–5095，W02 ¶167";
  if (!ref) {
    const reason =
      "代问" + name + "需要先确认" + anchor + "的性别，才能按日干区分阴阳。";
    warnings.push(reason);
    return result(i, null, reason, evidence, { base });
  }
  const change = same(base, day) !== (sex === ref);
  const stem = !change
    ? base
    : i === 0
      ? partnerStem(base)
      : stems[stems.indexOf(base) ^ 1];
  const rule = !change
    ? "直接用" + base
    : i === 0
      ? "换用与" + base + "相合的" + stem
      : "换用同五行、阴阳相反的" + stem;
  const explanation =
    anchor +
    "为" +
    sexName[ref] +
    "性，日干" +
    day +
    "属" +
    polar(day) +
    "，与日干同阴阳的干代表" +
    sexName[ref] +
    "性。" +
    name +
    "先看" +
    pillar(i) +
    base +
    "，" +
    rule +
    "。";
  if (!present && !solo && i === client)
    warnings.push(
      "来问者与" +
        name +
        "都从" +
        pillar(i) +
        "取用，需结合年命或其他线索区分，不能随意改用日干。"
    );
  if (
    !present &&
    !solo &&
    clientSex &&
    same(gs[client], day) !== (clientSex === ref)
  )
    warnings.push(
      "来问者性别与按预测师定的阴阳不一致，所问人的身份请用年命复核。"
    );
  if (!solo && relation !== "ordinary" && relation !== "peer")
    warnings.push(
      "已知辈分与代问亲属同时出现，以下只按单次代问取用，需另外核实亲属关系。"
    );
  distinguish(name, stem);
  return result(i, stem, explanation, evidence, {
    base,
    changed: change,
    anchor: ref,
  });
}

export const seats = Object.freeze({
  前: 9,
  右前: 2,
  右: 7,
  右后: 6,
  后: 1,
  左后: 8,
  左: 3,
  左前: 4,
});
export const seatLabels = Object.freeze(
  Object.fromEntries(Object.entries(seats).map(([seat, n]) => [n, seat + "方"]))
);

// W09 ¶1977–1994。只做辅助定位，不把相对座位换算为实地罗盘方向。
export function locateAux(c, { kind, value } = {}) {
  const v = typeof value === "string" ? value.trim() : value;
  const found = (n, explanation, evidence, stem = null) => ({
    n,
    stem,
    explanation,
    evidence,
    warnings: n === null ? [explanation] : [],
  });
  if (kind === "year") {
    if (
      typeof v !== "string" ||
      ![1, 2].includes(v.length) ||
      !validStem(v[0]) ||
      (v.length === 2 &&
        (!branches.includes(v[1]) ||
          branches.indexOf(v[1]) % 2 !== parity(v[0])))
    )
      throw Error("请填出生年的天干或正确干支，如戊或戊午");
    const stem = v[0],
      n = locate(c, stem);
    return found(
      n,
      "出生年命" +
        v +
        "，取年命天干" +
        stem +
        (stem === "甲" ? "随值符" : "") +
        "，落" +
        c.cells[n].name +
        "宫。",
      "W09 ¶1992、2798，W22 ¶401",
      stem
    );
  }
  if (kind === "seat") {
    if (v === "fixed")
      return found(
        null,
        "现场只有一个固定座位，来人无法自行选位，不按座位定位或取期。",
        "W27 ¶2049–2050"
      );
    if (typeof v !== "string" || !Object.hasOwn(seats, v))
      throw Error("请按预测师面向选择可见座位");
    const n = seats[v];
    return found(
      n,
      "仅限同一空间内无遮挡、能看到的人。以预测师面向为前，" +
        v +
        "方看" +
        c.cells[n].name +
        "宫。",
      "W09 ¶1977–1990"
    );
  }
  if (!["index", "number"].includes(kind)) throw Error("请核对辅助定位方式");
  if (
    !["string", "number"].includes(typeof v) ||
    !/^([1-9][0-9]?|0)$/.test(String(v))
  )
    throw Error("请填一位或两位整数");
  const k = Number(v),
    index = kind === "index",
    source = "W09 ¶1994";
  if (index && (k < 1 || k > 9))
    return found(
      null,
      "只对照从一开始的宫号，超出九宫不按报数取余，请另选定位方式。",
      source
    );
  if (!index && k % 9 === 0)
    return found(
      null,
      "原例没有规定报零、报九或除九余零时的宫位，请另选定位方式。",
      source
    );
  const n = index ? k : k % 9;
  const rule = index
    ? "按名单顺序，第" + k + "位"
    : k < 9
      ? "报数" + k
      : "报数" + k + "除以九余" + n;
  if (n === 5)
    return found(
      null,
      rule + "对应中五，原段未说明这里如何寄宫，请另选定位方式。",
      source
    );
  return found(n, rule + "，看" + c.cells[n].name + "宫。", source);
}

// W09 ¶2081、2111，W24 ¶1951–1970。首步向前追溯只选指名的天干。
// 此后遇同宫双干两条路径都保留，不把寄干当成另一宫，也不擅自舍去一支。
export function tracePalace(c, stem) {
  const n = locate(c, stem),
    first = stem === "甲" ? c.head : stem;
  const warnings = new Set();
  if (stem === "甲")
    warnings.add("甲取值符宫，翻宫以该旬所遁的" + first + "对照。");
  function follow(past) {
    const from = past ? "sky" : "ground",
      to = past ? "ground" : "sky",
      label = past ? "地" : "天";
    const out = [];
    function step(at, path) {
      const gs = past && !path.length ? first : c.cells[at][from];
      if (gs.length > 1)
        warnings.add(
          c.cells[at].name +
            "宫的" +
            (past ? "天" : "地") +
            "盘有" +
            gs +
            "两干，两条线都保留。"
        );
      for (const g of gs) {
        const dest = Object.values(c.cells).find(cell => cell[to].includes(g));
        if (!dest)
          throw Error("盘面缺少" + label + "盘" + g + "，无法继续翻宫");
        const next = path.concat({ stem: g, n: dest.n });
        if (next.length === 3 || dest.n === at) out.push(next);
        else step(dest.n, next);
      }
    }
    step(n, []);
    return out;
  }
  // 只回查既往时，不带出另一方向遇到的双干提示。
  const past = follow(true);
  const pastWarnings = [...warnings];
  const paths = { past, future: follow(false) };
  const render = path => {
    let at = n,
      text = c.cells[n].name + "宫";
    for (const move of path) {
      text +=
        " → " +
        move.stem +
        "到" +
        c.cells[move.n].name +
        "宫" +
        (at === move.n ? "（仍在原宫）" : "");
      at = move.n;
    }
    return text;
  };
  return {
    n,
    stem,
    paths,
    pastWarnings,
    past: paths.past.map(render),
    future: paths.future.map(render),
    warnings: [...warnings],
    explanation:
      "从" +
      stem +
      "原宫出发。追溯前因，从天盘找地盘同干。看后续，从地盘找天盘同干。各看至多三步，停在同宫就不再重复。步数不等于年月。",
    evidence: "W09 ¶2081、2111，W24 ¶1951–1970",
  };
}
