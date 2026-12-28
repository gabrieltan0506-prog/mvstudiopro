import { studyDeparture } from "./studyDeparture.mjs";
import { transferReview } from "./transferReview.mjs";
import { questionOutlook, wholePattern } from "./wholePattern.mjs";
import {
  investmentReview,
  repaymentReview,
  repaymentPillars,
} from "./investmentReview.mjs";
import { palaceLabels, punishmentMeaning } from "../../shared/bazi/yinMarks.ts";
import { directionTiming } from "./directionTiming.mjs";
import { loanReview } from "./loanReview.mjs";
import { studyPositions } from "./studyPositions.mjs";
import {
  capitalAndSales,
  businessBlocked,
  marketHint,
  productOf,
} from "../../shared/bazi/yinBusiness.ts";
import {
  classTeacher,
  examPerformance,
  schoolPeer,
  recordStudyYears,
} from "./studyYear.mjs";
import { contestRoles, contestPair } from "./calendarReview.mjs";
import { moneyTiming } from "./moneyTiming.mjs";
import { relationshipClues } from "./symbols.mjs";
import { chart, relation, branchPalace } from "./chart.mjs";
import {
  findPerson,
  locateAux,
  partnerStem,
  peerFriends,
} from "./relatives.mjs";

export const topics = {
  job: ["事业", "该怎么判断一个岗位是否合适？", "3368–3371、3466–3472"],
  rank: ["升迁", "这是升职机会，还是职责调整？", "3477–3486"],
  love: [
    "感情",
    "平时怎么相处，争执时又会怎样？",
    "2790–2798、2893–2896、2907–2912、3201",
  ],
  money: [
    "财运",
    "钱留在库存里，还是卡在回款上？",
    "3458、4311–4316、4323–4334、4403–4413、4436",
  ],
  goods: [
    "经营",
    "产品要先查质量，还是看市场反馈？",
    "4311–4316、4328–4334、4438、4443–4455",
  ],
  health: ["健康", "最近的生活变化，哪些值得记录？", "2393–2399"],
  study: [
    "学业",
    "平时掌握得怎样，考试卡在哪里？",
    "5218–5231、5258、5273–5281",
  ],
  space: ["方位", "现场座位与实际方向有什么区别？", "917–919、1977–1992"],
  sport: ["竞赛", "比赛双方与赛场怎么区分？", "5468"],
};
export const industries = {
  general: "一般求职",
  health: "医疗卫生",
  education: "教育",
  property: "不动产",
  finance: "金融财务",
};
export const sportRoles = { participant: "参赛一方", spectator: "旁观者" };
export function canChooseSportRole(key, method, relation, target, present) {
  return (
    key === "sport" &&
    method === "yinpan" &&
    relation === "ordinary" &&
    target === "self" &&
    present
  );
}

export const moneyModes = {
  business: "经营周转",
  investment: "投资复盘",
  loan: "借款复盘（借入）",
  repayment: "借出款回收",
  transfer: "酒店转让",
};
export const trades = { single: "单项产品", competition: "两家产品竞争" };
export const studyModes = {
  subject: "学科复习",
  exam: "考试表现",
  abroad: "留学动身（母问子）",
};
export const subjects = {
  数学: "壬",
  语文: "丁",
  物理: "庚",
  化学: "辛",
  地理: "戊",
  经济: "戊",
  生物: "癸",
  历史: "己",
  美术: "乙",
};
export const studySubjects = {
  ...subjects,
  政治: "甲、丙",
  英语: "天英星",
  体育: "马星",
};
export const subjectName = {
  self: "求测人",
  spouse: "配偶",
  father: "父亲",
  mother: "母亲",
  brother: "兄弟",
  sister: "姐妹",
  son: "儿子",
  daughter: "女儿",
};
// W09 ¶2397 单问一位平辈朋友。方位页的多人年命另有入口。
export const healthSubjects = { ...subjectName, ...peerFriends };
export const canAskPeerFriend = (key, relation) =>
  key === "health" && ["ordinary", "peer"].includes(relation);

const directions = {
  1: "北",
  2: "西南",
  3: "东",
  4: "东南",
  6: "西北",
  7: "西",
  8: "东北",
  9: "南",
};

const doors = {
  开: "对外接洽、打开渠道",
  生: "生长、新机会",
  休: "休整、借助支持",
  伤: "行动、竞争",
  杜: "技术、封闭",
  景: "展示、表达",
  死: "停滞、固定资产",
  惊: "言语、消息",
};
const stars = {
  心: "统筹决策",
  英: "表现与呈现",
  柱: "表达与争辩",
  任: "持续承担",
  冲: "迅速行动",
  辅: "学习与协助",
  蓬: "试探风险",
  芮: "查找问题",
};
const gods = {
  值符: "主导",
  九天: "向外拓展",
  九地: "向内积累",
  腾蛇: "情况多变",
  太阴: "幕后筹划",
  玄武: "信息不透明",
  六合: "协作",
  白虎: "压力与执行",
};
// W09 第 2029–2037、2069–2077 段。按所看的人在不在场决定方向，只转一次。
const near = { 1: 2, 8: 3, 3: 9, 4: 7, 9: 6, 2: 4, 7: 1, 6: 8 };
const far = { 1: 7, 8: 6, 3: 8, 4: 2, 9: 3, 2: 1, 7: 4, 6: 9 };
// 只对照课例已经记载的一步。不从方向反推当事人是否在场，也不为原宫制造空亡。
export function recordedTurn(from, to) {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    !near[from] ||
    !near[to]
  )
    throw Error("请核对课例前后两宫");
  return {
    near: near[from],
    far: far[from],
    match: near[from] === to ? "近表" : far[from] === to ? "远表" : null,
  };
}

// W21 ¶77，门所主事项可单独参看。只作对照，原宫冲填不变。
export function openingReference(c, n, present) {
  if (
    c.purpose !== "question" ||
    c.method !== "yinpan" ||
    c.manual ||
    c.cells[n]?.door !== "开" ||
    typeof present !== "boolean" ||
    route(c, n, present).reason
  )
    return null;
  const pattern = c.patterns.find(
    name => name === "门伏吟" || name === "门反吟"
  );
  return pattern ? { pattern, dest: present ? near[n] : far[n] } : null;
}

export function route(c, n, present) {
  if (c.purpose === "birth") throw Error("生时原盘固定，不转宫");
  if (typeof present !== "boolean" || !c.cells[n])
    throw Error("请核对在场情况与原宫");
  const empty = c.cells[n].void;
  const repeat = wholePattern(c) === "伏吟";
  const reason = empty ? "空亡" : repeat ? "伏吟" : "";
  const dest = reason ? (present ? near : far)[n] : n;
  const method = empty
    ? present
      ? "近空"
      : "远空"
    : repeat
      ? present
        ? "伏吟近转"
        : "伏吟远转"
      : "留在原宫";
  return { dest, reason, method, present };
}
const why = {
  空亡: "条件还没有落实",
  门迫: "现有做法受环境限制",
  击刑: "行动中容易反复碰壁",
  入墓: "手里的资源一时用不上",
};
const byRel = (r, items) =>
  items[["生我", "我生", "我克", "克我", "比和", "同宫"].indexOf(r)];
const compare = (a, b) => relation(a.dest, b.dest);
const pairName = (a, b) =>
  a.dest === b.dest
    ? "同落" + a.cell.name + "宫"
    : a.cell.name +
      "属" +
      a.cell.phase +
      "，" +
      b.cell.name +
      "属" +
      b.cell.phase;
const links = (a, b) =>
  a.n === b.n
    ? []
    : [
        ...new Set(
          [...(a.base.sky + a.base.ground)].filter(g =>
            (b.base.sky + b.base.ground).includes(g)
          )
        ),
      ];
const drills = {
  经济: "用一件日常商品说明价格变化与需求量变化的关系。",
  政治: "先圈出材料中的主张，再逐条标出论据和适用条件。",
  英语: "重听一段听力材料，把漏听的词和没听懂的句式分开整理。",
  体育: "按课堂评分表回看一次动作，找出最先偏离要求的环节。",
  数学: "把一道错题拆成列式、运算、验算，找出第一处偏差。",
  语文: "把阅读题的每个得分点对应到原文，再用自己的话复述。",
  物理: "先画受力图或过程图，再核对公式的适用条件。",
  化学: "把错题里的反应条件、现象和方程式分栏核对。",
  地理: "遮住图例重画关键区域，说明地形与现象的关联。",
  生物: "不看课本画一次过程图，补全每一步的条件和结果。",
  历史: "用一条时间线区分事件的诱因、经过和影响。",
  美术: "对照原作，只改一处明暗或比例，再比较前后差别。",
};

export function read(time, key, remote = false, subject = "数学") {
  if (typeof remote !== "boolean") throw Error("请核对问事选项");
  return consult(time, key, { present: !remote, subject });
}

const timingSources = new WeakMap();
// 取人和位置可能被同时改写。按原问保留三方的柱、干与原宫，不用转入宫核身份。
function capturePeople(target, roles, position) {
  const { mode, present, focus, household } = roles;
  const { label, present: focusHere } = focus;
  const principal = household?.principal;
  const origins = ["focus", "client", "reader"].map(key => {
    const { pillar, stem, n, base } = roles[key];
    return { key, pillar, stem, n, base };
  });
  return ({ data, roles: current, positions }) =>
    data.target === target &&
    current?.mode === mode &&
    current.present === present &&
    current.household?.principal === principal &&
    current.focus?.label === label &&
    current.focus.present === focusHere &&
    positions?.[0] === position &&
    position.present === focusHere &&
    position.stem === current.focus.stem &&
    position.n === current.focus.n &&
    position.base === current.focus.base &&
    origins.every(({ key, pillar, stem, n, base }) => {
      const person = current[key];
      return (
        person?.pillar === pillar &&
        person.stem === stem &&
        person.n === n &&
        person.base === base
      );
    });
}

// 子时跨公历月末时，前后两秒可以同盘，但能核对的已结束月份不同。
const pastQuestions = new WeakMap();
export function isPastQuestion(r) {
  const source = pastQuestions.get(r.data);
  return (
    !!source &&
    source.time === r.c.time &&
    source.cells === r.c.cells &&
    source.matches(r)
  );
}

// 同一分钟内两次来电可同盘同宫，问后余段仍从各自的原问时起算。
const bidQuestions = new WeakMap();
export function isBidQuestion(data, c, roles, positions) {
  const source = bidQuestions.get(data);
  return (
    !!source &&
    source.time === c.time &&
    source.cells === c.cells &&
    source.client === roles.client &&
    source.focus === roles.focus &&
    source.matches({ data, roles, positions })
  );
}

const projects = new WeakMap();
// 只将本次经营问事的角色和原问时交给项目复核。改题、手选或转盘不沿用。
export function projectSource(r) {
  const record = projects.get(r?.data);
  if (!record || !record.matches(r)) return null;
  const { source } = record;
  if (
    source.board !== r.c ||
    r.method !== r.c.method ||
    source.time !== r.c.time ||
    r.c.manual ||
    r.c.purpose !== "question" ||
    r.c.method !== "yinpan"
  )
    return null;
  return source;
}
// 同一时刻可能分别自问和代问，跨角色对照只能取本次一起生成的原宫。
const timingGroups = new WeakMap();
export const rankGroupOf = point =>
  point?.topic === "rank" ? timingGroups.get(point) : undefined;
export const loveGroupOf = point =>
  point?.topic === "love" ? timingGroups.get(point) : undefined;
export const isTimingPoint = (time, point) =>
  typeof time === "string" && timingSources.get(point) === time;

// W09 ¶2395–2399、2687。换干与空亡转宫都不能改写时干原位。
export function healthHour(c, focus) {
  const stem = c.pillars[3][0],
    n = c.locate(stem),
    label = "时干" + stem;
  const text =
    focus.stem === stem
      ? "与" + label + "同宫，同干只记一处。"
      : focus.n === n
        ? "与" + label + "异干同宫，只记一处。"
        : label +
          (stem === "甲" ? "随值符" : "") +
          "在" +
          c.cells[n].name +
          "宫。";
  return { n, label, text };
}

// W02 ¶27、W05 ¶416。只处理姐姐代开口、夫妻均在的上门面测。
// 其他亲属代问仍从实际来问者起，不由陪同关系推定主事者。
export function canNameHouseholder({
  method,
  present,
  relation,
  target,
  targetPresent,
  key,
  partnerPresent,
}) {
  return (
    method === "yinpan" &&
    present === true &&
    relation === "ordinary" &&
    (target === "spouse"
      ? targetPresent === true
      : target === "self" && (key !== "love" || partnerPresent === true))
  );
}

export function consult(
  time,
  key,
  {
    present,
    subject = "数学",
    partnerPresent = false,
    householder = "",
    method = "yinpan",
    target = "self",
    clientSex,
    readerSex,
    relation: kinship = "ordinary",
    targetPresent = typeof target === "string" &&
      Object.hasOwn(peerFriends, target),
    industry = "general",
    trade = "single",
    moneyMode = "business",
    sportRole = "participant",
    studyMode = "subject",
    seat = "",
  } = {}
) {
  const people = canAskPeerFriend(key, kinship) ? healthSubjects : subjectName;
  if (
    ![present, partnerPresent, targetPresent].every(
      v => typeof v === "boolean"
    ) ||
    ![
      [topics, key],
      [studySubjects, subject],
      [people, target],
      [industries, industry],
      [trades, trade],
      [moneyModes, moneyMode],
      [studyModes, studyMode],
    ].every(([map, k]) => typeof k === "string" && Object.hasOwn(map, k))
  )
    throw Error("请核对问事选项");
  if (!["yinpan", "zhirun", "chaibu"].includes(method))
    throw Error("请核对起局方法");
  if (
    typeof sportRole !== "string" ||
    !Object.hasOwn(sportRoles, sportRole) ||
    (sportRole === "spectator" &&
      !canChooseSportRole(key, method, kinship, target, present))
  )
    throw Error("请核对竞赛来问身份");
  if (
    householder !== "" &&
    (!["husband", "wife"].includes(householder) ||
      !canNameHouseholder({
        method,
        present,
        relation: kinship,
        target,
        targetPresent,
        key,
        partnerPresent,
      }) ||
      (clientSex !== undefined &&
        clientSex !== (householder === "husband" ? "male" : "female")))
  )
    throw Error("请先核实夫妻均在场，并确认家中主事者");
  const c = chart(time, method),
    [year, month, day, hour] = c.pillars.map(s => s[0]);
  if (c.method !== method) throw Error("排盘方法与选择不符，请重新选择");
  const solo = kinship === "solo",
    here = solo || present,
    delegate = target !== "self";
  const spouse = target === "spouse";
  const principal =
    householder && (householder === "husband" ? "丈夫" : "妻子");
  const otherHalf = principal === "丈夫" ? "妻子" : "丈夫";
  const focusHere = delegate ? targetPresent : here,
    who = householder ? (spouse ? otherHalf : principal) : people[target];
  const options = { present: here, clientSex, readerSex, relation: kinship };
  const client = findPerson(c, { ...options, target: "self" }),
    reader = findPerson(c, { ...options, target: "reader" });
  const focus = delegate ? findPerson(c, { ...options, target }) : client;
  if (!focus.n) throw Error(focus.explanation);
  // 保持旧角色结构，空缺的师位绝不借用别人的宫位。
  const locate = ({ pillar, stem, n }) => ({
    pillar,
    stem,
    n,
    base: n === null ? null : c.cells[n],
  });
  const roles = {
    present: here,
    mode: solo ? "自占" : here ? "面测" : "遥测",
    client: locate(client),
    reader: locate(reader),
    focus: {
      ...locate(focus),
      label: who,
      present: focusHere,
      explanation: focus.explanation,
    },
    explanation: client.explanation,
  };
  if (householder) {
    roles.household = { speaker: "姐姐", principal, subject: who };
    if (spouse)
      roles.focus.explanation =
        who +
        "取原日干" +
        client.stem +
        "的合干" +
        focus.stem +
        "。" +
        (focus.stem === "甲" ? "甲随值符。" : "");
    roles.explanation =
      "上门面测，夫妻均在场。姐姐代开口，" +
      principal +
      "主事，日干" +
      client.stem +
      "取" +
      principal +
      "。本次问" +
      who +
      "。预测师按一般面测取月干" +
      reader.stem +
      "。";
  }
  const warnings = [
    ...new Set([...client.warnings, ...reader.warnings, ...focus.warnings]),
  ];
  if (method !== "yinpan")
    warnings.push(
      "本页按所选方法起局，问事说明沿用王氏材料，原书盘例仅供阴盘核对。"
    );
  const outlook = questionOutlook(c, key);
  const positions = [],
    p = c.patterns;
  function point(role, stem, onSite = focusHere) {
    const n = c.locate(stem),
      base = c.cells[n],
      marks = c.marks(n, stem);
    const path = route(c, n, onSite),
      { dest, reason, method: turn } = path;
    const cell = c.cells[dest];
    const facts =
      key === "health"
        ? marks.join("、")
        : marks
            .map(x =>
              x === "击刑" && method === "yinpan"
                ? stem + "击刑"
                : x + "指" + why[x]
            )
            .join("。");
    const text =
      role +
      "取" +
      stem +
      (stem === "甲" ? "随值符" : "") +
      "，落" +
      base.name +
      "宫。" +
      (facts ? facts + "。" : "") +
      (reason
        ? "按" +
          turn +
          (reason === "空亡" ? "转到" : "，到") +
          cell.name +
          "宫参看，原宫仍保留。"
        : "");
    const image =
      key === "health"
        ? "这里的星门仅供传统文化研习，不能用来判断病情。"
        : cell.god +
          "主" +
          gods[cell.god] +
          "，天" +
          cell.star +
          "星看" +
          stars[cell.star] +
          "，" +
          cell.door +
          "门取" +
          doors[cell.door] +
          "之象。";
    const rec = { role, stem, n, ...path, base, marks, cell, text, image };
    positions.push(rec);
    return rec;
  }
  const me = point(
    who +
      "（" +
      focus.pillar +
      (spouse ? "合干" : focus.changed ? "换干" : "") +
      "）",
    focus.stem
  );
  const rel = x => compare(me, x);
  // 生克只是宫间关系，不能越过双方原宫或转入宫的四害。应期仍取原宫。
  function limits(x, originalOnly = false) {
    if (method !== "yinpan") return "";
    const places = new Set(
      originalOnly ? [me.n, x.n] : [me.n, me.dest, x.n, x.dest]
    );
    return [...places]
      .flatMap(n => {
        // W06 ¶140、W09 ¶2079。空亡和全伏均只转一次。任一方的原宫仍独立核空。
        const cell = c.cells[n];
        const referenceOnly = n !== me.n && n !== x.n;
        const labels = palaceLabels(n, cell, c.chief).filter(
          mark => !referenceOnly || mark !== "空亡"
        );
        return labels.length ? [cell.name + "宫" + labels.join("、")] : [];
      })
      .join("，");
  }
  // 求职、升迁的生克按转后宫参看，先交代原宫和转向，不能拿转入宫查应期。
  function describe(x, role) {
    const move = (label, point) =>
      point.n === point.dest
        ? ""
        : label +
          "由" +
          point.base.name +
          "宫转到" +
          point.cell.name +
          "宫参看。";
    const path = (role === "岗位" ? move("当事人", me) : "") + move(role, x);
    const blocked = limits(x);
    const relationText =
      rel(x) === "同宫"
        ? "双方同落" + me.cell.name + "宫，需另核角色分工。"
        : pairName(me, x) +
          "，" +
          byRel(rel(x), [
            blocked
              ? "两宫相生"
              : outlook
                ? "两宫相生，实际支持仍需确认"
                : "对方支持当事人",
            "当事人需要投入",
            "当事人主动推动",
            "对方带来压力",
            "两宫五行相同",
            "两者落在一起",
          ]) +
          "。";
    return path + relationText + (blocked ? blocked + "，不计助力。" : "");
  }
  const by = (field, value) =>
    Object.values(c.cells).find(v => v[field] === value);
  const data = { target, subject, industry, trade, studyMode };
  // W09 ¶3514–3519、3961、3985–4014。取期对象随问法变动，使用原宫，不能按转入宫代替。
  function timing(...points) {
    if (method !== "yinpan") return;
    const branches = n =>
      Array.from("子丑寅卯辰巳午未申酉戌亥")
        .filter(b => branchPalace(b) === n)
        .join("、");
    // W09 ¶3152、3163。以对方原宫为准，即使对方也有伏吟转宫。
    // ¶3201 也有空转对冲，但两原宫比和，不能套用前例的相生条件。
    const partner = points.find(([kind]) => kind === "partner")?.[1];
    // 本人面问。自占和上门代开口也能取日干，仅凭日干不能确定问法。
    const loveContrast =
      partner &&
      roles.mode === "面测" &&
      !householder &&
      !delegate &&
      focus.pillar === "日干" &&
      me.reason === "空亡" &&
      !partner.base.void &&
      me.dest + partner.n === 10 &&
      relation(me.n, partner.n) === "生我"
        ? Object.freeze({ self: me.n, moved: me.dest, partner: partner.n })
        : undefined;
    data.timing = points.map(([kind, { role, n, base, stem }], index) => {
      const point = Object.freeze({
        id: String(index),
        topic: key,
        ...(loveContrast && { loveContrast }),
        // 日干取本人也可能是自占或按辈分来问，不能仅按宫位套用面问例。
        ...(key === "rank" &&
          kind === "self" &&
          !delegate &&
          here &&
          kinship === "ordinary" && {
            ...(!householder && { rankFaceSelf: true }),
            // W09 ¶4546–4571。日干太阴在离且无四害。
            ...(n === 9 &&
              base.god === "太阴" &&
              !palaceLabels(n, base, c.chief).length && {
                rankTaiyinExample: true,
              }),
          }),
        ...(key === "job" && {
          ...(!delegate &&
            here &&
            !householder &&
            kinship === "ordinary" && { jobFaceSelf: true }),
          jobSource: delegate
            ? "delegate"
            : solo
              ? "solo"
              : here
                ? "present"
                : "remote",
        }),
        kind,
        stem,
        ...(points.some(([, p]) => p.n + n === 10) && { opposed: true }),
        shared: points.filter(([, p]) => p.n === n).length > 1,
        role,
        n,
        palace: base.name,
        fill: branches(n),
        opposite: branches(10 - n),
      });
      timingSources.set(point, time);
      return point;
    });
    if (key === "rank" || key === "love") {
      const group = Object.freeze([...data.timing]);
      for (const point of group) timingGroups.set(point, group);
    }
  }
  const child = target === "son" || target === "daughter";
  const conflict = child || me.stem === hour;
  // W09 ¶1971–1974、2790–2798。换干后按人物实取干回查原宫，另一个角色不跟着换。
  function personOrigin() {
    const source =
      spouse || focus.changed
        ? "由" + focus.pillar + focus.base + (spouse ? "取合干" : "换取")
        : "取" + focus.pillar;
    return (
      who +
      source +
      me.stem +
      (me.stem === "甲" ? "随值符" : "") +
      "，原在" +
      me.base.name +
      "宫。"
    );
  }
  const hourLink = (n, label) =>
    me.stem === hour
      ? label + "同干"
      : me.n === n
        ? "异干同宫"
        : "原宫不同，但都从时干起取";
  let title,
    action,
    detail,
    ref = "W09 ¶" + topics[key][2];
  if (key === "job" || key === "rank") {
    const platform = conflict ? null : point("岗位与平台（时干）", hour);
    const targets = [["self", me]];
    if (platform) targets.push(["post", platform]);
    if (!platform) {
      if (spouse)
        targets.push(["post", point("岗位与平台（时干，另列）", hour)]);
      title = "先核实岗位内容和任职条件";
      if (spouse)
        detail =
          "配偶按合干取用，岗位看时干" +
          hour +
          "。两者同干，不能据此认定人岗相配。";
      else {
        // W09 ¶1971–1974、3466–3472。共用时干起点，不代表换干后的原宫仍相同。
        const post = c.locate(hour);
        detail =
          personOrigin() +
          "岗位看时干" +
          hour +
          (hour === "甲" ? "随值符" : "") +
          "，原在" +
          c.cells[post].name +
          "宫。" +
          hourLink(post, "人岗") +
          "，不能据此认定人岗相配。";
      }
      action = "让招聘方说清楚前三个月要交付什么、谁做考核，再核对已有经验。";
    } else {
      title = byRel(rel(platform), [
        limits(platform)
          ? "岗位条件受限，先核实可用资源"
          : outlook
            ? "先确认岗位资源能否兑现"
            : "岗位有助力，先确认资源能否兑现",
        "需要先投入，问清试用期的回报",
        "机会需要主动争取",
        "岗位要求带来压力，先找出差距",
        "比较实际分工，再选岗位",
        "人与岗位同宫，先拆开职责和资源看",
      ]);
      detail = "岗位与平台看时干" + hour + "。" + describe(platform, "岗位");
      action = byRel(rel(platform), [
        "请对方明确由谁提供支持、能调动哪些资源。",
        "把试用目标、考核时间和薪酬变化写进确认邮件。",
        "用做过的项目说明，自己能解决岗位上的哪个问题。",
        "列出最缺的一项经验，问清能否在入职后补足。",
        "比较两个岗位的实际决策权和交付责任。",
        "先拿到岗位说明，再逐项核对权限和考核。",
      ]);
      if (limits(platform) || me.marks.length || platform.marks.length)
        detail +=
          "还有条件需要落实，不能单凭两宫关系判定" +
          (key === "rank" ? "晋升" : "录用") +
          "。";
    }
    if (key === "job") {
      // W09 ¶3466、3472、4260、4264。只看求职人，岗位与行业不另取期。
      timing(["self", me]);
      ref += "、4260、4264";
      if (industry === "finance") {
        const tracks = [..."庚辛戊"].map(g => point("金融财务", g));
        data.industryPalaces = tracks.map(o => o.n);
        detail +=
          "金融财务另看" +
          tracks.map(o => o.stem + "在" + o.base.name).join("、") +
          "。三处分别查条件，不能只看岗位。";
        action += "核对岗位到底负责审批、对账，还是资金调度。";
      } else if (industry !== "general") {
        const property = industry === "property",
          sector = property ? by("door", "死") : by("star", "芮");
        data.industryPalaces = [sector.n];
        detail +=
          industries[industry] +
          "另看" +
          (property ? "死门" : "天芮星") +
          "，在" +
          sector.name +
          "宫。" +
          (sector.n === platform?.n
            ? "行业与岗位落在同一处，不能当作两项独立优势。"
            : "行业的条件与单位给的资源分开核实。");
        action += {
          health: "问清轮转要求、值班频次和带教安排。",
          education: "问清授课量、备课时间和教研要求。",
          property: "核实项目周期、负责的区域和交接条件。",
        }[industry];
      }
    } else {
      const movement = base =>
        [
          base.horse && "马星",
          base.god === "九天" && "九天",
          ...[..."壬癸"].filter(g => (base.sky + base.ground).includes(g)),
        ].filter(Boolean);
      const moves = movement(me.base);
      data.movement = moves;
      if (focus.pillar !== "日干" || delegate) {
        title = "先核实晋升条件，暂不判断上下级关系";
        // 人岗共用时干的代问已在上文交代换干和原宫。
        if (delegate && (platform || spouse)) detail += personOrigin();
        detail +=
          (delegate ? "本次为亲属代问" : focus.pillar + "已用于确定当事人") +
          "，不能套用日干为本人时的竞争关系。";
      } else {
        const lead = point("上级（年干）", year),
          peer = point("同级或直属主管（月干）", month);
        detail +=
          "上级方面，" +
          describe(lead, "上级") +
          "同级或直属主管方面，" +
          describe(peer, "同级或直属主管");
        targets.push(["boss", lead], ["peer", peer]);
        const common = links(me, lead);
        if (common.length)
          detail +=
            "与上级原宫共见" +
            common.join("、") +
            "，可核实以往合作能否转为提名支持。";
        title =
          rel(lead) === "生我"
            ? limits(lead)
              ? "提名条件受限，先核实岗位空缺"
              : outlook
                ? "先核实提名和岗位空缺"
                : "上级有支持之象，再看岗位是否有空缺"
            : rel(peer) === "克我"
              ? "先理顺协作分歧，再争取提名"
              : "先弄清提名权与实际岗位的差别";
      }
      detail += moves.length
        ? who +
          "原宫见" +
          moves.join("、") +
          "，调动值得留意，但调岗不等于升职。"
        : "调岗与升职要分开问，现有盘面不能证明职级会变。";
      if (platform) {
        const signs = movement(platform.base);
        data.postMovement = signs;
        if (signs.length)
          detail +=
            "岗位原宫" +
            platform.base.name +
            "见" +
            signs.join("、") +
            "，单看岗位有无变动。";
        if (platform.n !== platform.dest || me.n !== me.dest)
          detail +=
            "原宫对照，" +
            (platform.n === me.n
              ? "人岗同宫"
              : platform.base.name +
                "宫对" +
                me.base.name +
                "宫为“" +
                relation(me.n, platform.n) +
                "”") +
            "。转宫另作参看，应期仍查各自原宫。";
        if (positions.some(p => p !== platform && p.n === platform.n))
          detail += "岗位与其他角色同宫，不重复计算支持。";
      }
      timing(...targets);
      ref += "、3514–3519、3942–3961、3985–4014";
      action =
        "分别确认汇报对象、职责和职级是否变化，再问谁提名、谁审批、按什么业绩评定。";
    }
  } else if (key === "love") {
    const other = spouse
      ? point(
          householder ? principal + "（主事者）" : "来问者（配偶的另一方）",
          client.stem,
          here
        )
      : point(
          (householder ? otherHalf : "伴侣") + "（当事人原干的合干）",
          partnerStem(me.stem),
          partnerPresent
        );
    timing(["self", me], ["partner", other]);
    if (spouse) roles.clientRoute = other;
    const shared = links(me, other),
      r = relation(me.n, other.n);
    data.shared = shared;
    const same = me.n === other.n;
    if (!same) {
      data.clues = [
        relationshipClues(c, me.n, other.n),
        relationshipClues(c, other.n, me.n),
      ];
    }
    const tie = same
      ? "两人原来同宫，不能据此替双方决定感情好坏。"
      : shared.length
        ? "两人原宫的天盘、地盘共见" +
          shared.join("、") +
          "，说明有联系，不等于相处合拍。"
        : "两人原宫的天盘、地盘未见同干。" +
          (method === "yinpan" ? "隐干是否也算连接，案例口径不一。" : "") +
          "不能据此说感情淡。";
    title = byRel(r, [
      "先看对方的付出是否切合需要",
      "先确认自己的付出被对方接住没有",
      "把关心和替对方决定分开",
      "要把能接受的边界说清楚",
      "节奏相近，也要给彼此留余地",
      "先分清两人各自的期待",
    ]);
    // W09 ¶2893–2912、3201。两人按原宫核对，平时付出与争执让步分别看。
    const blocked = limits(other, true);
    if (blocked) title = "先核对彼此答应的事有没有做到";
    const daily = byRel(r, [
      "伴侣较常付出",
      "当事人较常付出",
      "当事人较容易管得多",
      "当事人较容易感到被约束",
      "双方都希望得到支持",
      "相同处境也可能有不同感受",
    ]);
    const quarrel = byRel(r, [
      "伴侣可能先让步",
      "当事人可能先让步",
      "当事人容易强求对方照自己的办法做",
      "当事人可能因被要求照办而不满",
      "双方都想让对方跟自己一致",
      "宜分开说清各自希望改变的事",
    ]);
    detail =
      (spouse
        ? householder
          ? "以" + who + "为当事人，另一方是主事的" + principal + "。"
          : "以配偶为当事人，另一方是来问者本人。"
        : (focus.changed ? personOrigin() : "从" + who + "原干" + me.stem) +
          "取合干" +
          other.stem +
          "看伴侣，伴侣" +
          (partnerPresent ? "在场。" : "不在场。")) +
      tie +
      (blocked
        ? blocked +
          "，不据两宫生克判断感情好坏。平时相处，先核对双方答应的事是否做到。发生争执时，另看谁愿意沟通、怎样处理分歧。"
        : "平时相处，" + daily + "。发生争执时，" + quarrel + "。");
    if (data.clues && method === "yinpan")
      ref += "、2942、3219，W-V31 16:22–16:43";
    if (data.clues)
      detail +=
        "原宫对照：" +
        data.clues.join("；") +
        "。这些符号只供核对，不能据此判断是否相爱。" +
        (method === "yinpan" ? "不据隐干判定关系或应期。" : "");
    if (me.reason || other.reason)
      detail += "转宫只补看处境变化，不重新选伴侣。";
    action = "挑最近一次分歧，各说一件希望对方做的具体事，约好下一次怎么处理。";
  } else if (key === "money" && moneyMode === "transfer") {
    data.transfer =
      !delegate && here && client.pillar === "日干" ? transferReview(c) : null;
    title = data.transfer
      ? "酒店转让 · 正财与本人"
      : "酒店转让仅核本人面测或自占的原问事阴盘";
    detail =
      data.transfer?.detail ??
      "保留当前盘，不借用他人的日干或其他排法推转让条件。";
    action =
      "按实际洽谈、签约、交接分别记录进度。翻宫步数不换算成天数或月份，不能据此确定成交或收款日期。";
    ref =
      "W21 ¶381、W23 ¶381 同文，W09 ¶863、2081、2111。只核酒店转让，不外推到一般回款。";
  } else if (key === "money" && moneyMode === "investment") {
    data.investment = investmentReview(c);
    title = data.investment?.title ?? "投资复盘仅核对原问事阴盘";
    detail = data.investment?.detail ?? "保留所选排法，不套用阴盘投资取法。";
    action =
      "分别记录投入和实际收回的金额。传统取象不代表实测概率，不作买卖依据。";
    ref = data.investment
      ? "天盘戊看资本，生门看利润（W22 ¶960–965）。格名按同宫主干，乙辛、丙庚、庚戊、戊庚、戊辛按实务口授不以吉论。W27 ¶1035 为住宅例，¶1957 股票专论对丙庚另有取法，分开留存。"
      : "本排法只展示原盘，不作投资判断。";
  } else if (key === "money" && moneyMode === "repayment") {
    data.repayment = repaymentReview(c);
    if (
      data.repayment &&
      !delegate &&
      present &&
      kinship === "ordinary" &&
      client.pillar === "日干"
    )
      data.repaymentPillars = repaymentPillars(c);
    title = data.repayment?.title ?? "借出款回收仅核对原问事阴盘";
    detail = data.repayment?.detail ?? "保留所选排法，不套用阴盘回收取法。";
    action =
      "分开记录借出本金、实际已还和未还余额。盘面不能证明偿付能力或确定还款日期。";
    ref = data.repayment
      ? "本次用值符、天乙（W22 ¶1028–1031、W27 ¶1271–1273）。W02 ¶223 另取日、月、时干，分列不混用。两宫主干按实务口授核乙辛、丙庚、庚戊、戊庚、戊辛。"
      : "本排法只展示原盘，不作回收判断。";
  } else if (key === "money" && moneyMode === "loan") {
    data.loanMode = true;
    data.loan = loanReview(c);
    title = data.loan?.title ?? "此项只对照原问事阴盘";
    detail = data.loan?.detail ?? "保留所选排法，不套用阴盘借款例。";
    action =
      "递件、受理、口头承诺、书面审批、放款通知和实际到账分别核实。盘面不能验证机构身份或判断真伪，不作借款依据。";
    ref =
      "W21 ¶634–639、W22 ¶1022–1027（同文），W27 ¶1262–1268 另列。双方按原宫，值符宫按 W22 ¶1143–1146 主干比对庚格候选，按 W22 ¶1170、W15 ¶2002 主寄同查悖格。未自动判旺衰。未给出到账日期。";
  } else if (key === "money" || key === "goods") {
    const own = here ? day : month,
      rival = here ? month : day;
    const enterprise =
      !delegate && ["ordinary", "peer", "solo"].includes(kinship);
    if (key === "money") {
      const cash = point("资金（戊）", "戊"),
        sales = by("door", "生");
      const comparison = capitalAndSales(c);
      const capitalBlocked = comparison
        ? comparison.capitalMarks.length
        : cash.marks.length;
      const salesBlocked = comparison
        ? comparison.salesMarks.length
        : sales.pressure || sales.void;
      if (method === "yinpan" && moneyMode === "business")
        projects.set(data, {
          matches: capturePeople(target, roles, me),
          source: Object.freeze({
            board: c,
            time,
            present: focusHere,
            subject: who,
            faceSelf:
              present &&
              !delegate &&
              !householder &&
              kinship === "ordinary" &&
              client.pillar === "日干",
          }),
        });
      const flow = moneyTiming(c);
      if (flow.eligible)
        timing(["money", { ...cash, role: "资金与生门（天盘戊）" }]);
      title = capitalBlocked
        ? "先核实周转资金，再看订单规模"
        : salesBlocked
          ? "先查订单条件，别把意向当成回款"
          : "把成交、回款和利润分开核对";
      detail =
        "生门落" +
        sales.name +
        "宫，看交易机会。戊落" +
        cash.base.name +
        "宫，看能调动的周转资金。" +
        (cash.base.void
          ? "先核对哪些款项还没到账。"
          : capitalBlocked
            ? "检查是否有受限款项或临时支出。"
            : "仍要核实实际可用余额。");
      if (me.n === cash.n)
        detail +=
          personOrigin() +
          (me.stem === "戊" ? "当事人与资金同干" : "当事人与资金异干同宫") +
          "，不能据此判断资金归属或是否到账。";
      if (comparison) {
        detail +=
          comparison.flow +
          "。" +
          comparison.starLink +
          "。" +
          comparison.limitation +
          comparison.financeStar;
        if (comparison.link === "我生")
          detail += "核对成交前还需垫付多少，已付的钱何时结清。";
        if (comparison.link === "克我")
          detail += "仅凭宫位相克不能断亏本，还要另核神与格局。";
      }
      if (method === "yinpan" && !flow.eligible)
        detail += "天盘戊与生门分宫，原文未定取期先后，本次不合推收款日期。";
      if (enterprise) {
        const product = point("主营产品（食神）", productOf(own)),
          market = point("市场与客户（时干）", hour);
        const stock = byRel(relation(me.n, product.n), [
          businessBlocked(c, me, product)
            ? "原宫有阻，先比对现货、订单和补货周期"
            : "核实畅销的品种能否及时补货",
          "检查是否生产过多、资金压在存货里",
          "先核对生产安排与现有订单",
          "先查返工是否拖慢出货",
          "核对产销是否平衡",
          "按品种比对现货和已签订单",
        ]);
        detail +=
          "库存看经营者" +
          own +
          "与产品" +
          product.stem +
          "，" +
          stock +
          "。利润看产品与市场" +
          hour +
          "，" +
          marketHint(product, market, c) +
          "。";
        if (!here) detail += "远程按月干代表企业，库存按这层对应作参照。";
      } else
        detail +=
          "代问或辈分特殊时，不能直接把日月干当成两家企业。库存按未售数量核对，利润另查成本。";
      action =
        "将到期应收与应付逐笔对齐，单列库存占款。再用销售收入扣除成本与费用核算实际利润。";
    } else if (trade === "single") {
      const product = point("单项产品（时干）", hour);
      timing(["goods", product]);
      title = product.marks.length
        ? "先复核交付卡点"
        : product.base.god === "腾蛇"
          ? "优先检查批次差异"
          : "先定验收标准，再谈交付";
      const check = {
        值符: "用实物核对规格与报价是否相符",
        腾蛇: "比较不同批次的稳定性",
        玄武: "核对关键工艺能否复现",
        九天: "核实销售渠道能覆盖哪些地区",
        九地: "检查耐用性和储存条件",
        六合: "核对不同规格的客户反馈",
      };
      detail =
        "只问一项产品，时干" +
        hour +
        "落" +
        product.base.name +
        "宫，" +
        (check[product.base.god] || "按合同逐项核对质量") +
        "。";
      if (product.base.pressure || product.marks.includes("击刑"))
        detail += "复查容易漏检的工序。";
      if (conflict || me.n === product.n)
        detail +=
          personOrigin() +
          hourLink(product.n, "人物和产品") +
          "，不能据此判断产品质量。";
      action =
        "从最近三批各取一件，用同一张验收表复查，再核对返工费用由谁承担。";
    } else if (!enterprise) {
      title = "先弄清谁代表哪家企业";
      detail =
        "亲属代问或辈分已占用人物位置，无法把日干、月干直接分给两家企业。";
      action =
        "由一方经营者直接问，或先用相同规格、交期和售后条件比较两家报价。";
    } else {
      const ours = point("我方产品（食神）", productOf(own)),
        theirs = point("对方产品（食神）", productOf(rival));
      const market = point("市场（时干）", hour);
      data.competition = {
        own,
        rival,
        ours: ours.stem,
        theirs: theirs.stem,
        market: hour,
      };
      title = "先比较两家产品，再看客户是否愿意买";
      detail =
        (here
          ? "当面以日干代表我方，月干代表对方。"
          : "远程以月干代表我方，日干代表对方。") +
        "两家分别用各自的食神看产品，时干" +
        hour +
        "看市场，先按各自原宫对照。";
      if (ours.n === theirs.n)
        detail += "两家产品同宫，不能靠这项比较排出高低。";
      else
        detail +=
          "我方" +
          ours.stem +
          "在" +
          ours.base.name +
          "宫，" +
          marketHint(ours, market, c) +
          "。对方" +
          theirs.stem +
          "在" +
          theirs.base.name +
          "宫，" +
          marketHint(theirs, market, c) +
          "。";
      if (relation(theirs.n, market.n) === "克我")
        warnings.push(
          "对方产品受市场所克的个别原句有错字，此处依通用市场关系说明，不推断对方销量。"
        );
      action =
        "选同一批客户、同一时期和同一规格，比较实际成交价、复购及退货理由。";
    }
  } else if (key === "study" && studyMode === "abroad") {
    const check = studyDeparture(c, me, client, {
      present,
      clientSex,
      target,
      targetPresent,
      kinship,
      matches: capturePeople(target, roles, me),
    });
    data.studyDeparture = check;
    title = "出国留学 · 核对动身节月";
    detail =
      check.reason ??
      "母亲取日干，儿子由时乙换甲，甲随值符落乾六宫，临马。按用户审定的同类条件查辰、巳月冲乾，只看动身，不推考试、录取或回国日期。";
    action = "分别核实录取通知和实际出发记录。没有出发年月，不计作应期命中。";
    ref = "《移星换斗实战案例精解》第 344–349 页及同类取月口授。";
  } else if (key === "study") {
    const course = subjects[subject] ? point(subject, subjects[subject]) : null;
    const tracks = course ? [] : studyPositions(c, subject, me.n);
    positions.push(...tracks);
    if (tracks.length) {
      data.studyTracks = tracks;
      ref += "，W02 第 218、278";
      if (subject === "英语" && method === "yinpan")
        ref += "，外盘分区参考弟子整理 W12 第 262–263";
    }
    const platform = child
      ? point("学习环境（日干）", day, here)
      : conflict
        ? null
        : point("考试任务（时干）", hour);
    if (child) ref += "，另见 W18 第 717–719、958";
    const task = child
      ? "时干已用于定位孩子，另取日干" + day + "看学习环境。"
      : conflict
        ? "当事人与任务同干，不能用自己和自己比较来判断发挥。"
        : "时干" + hour + "另看考试任务。";
    // W09 ¶5274 分看学生、学科与发挥。考年另看年支，不反推学科强弱。
    const courseLimit = course && limits(course);
    const examLimit = platform && limits(platform);
    const strength = course
      ? byRel(rel(course), [
          courseLimit ? "先用变式题核对掌握程度" : "有基础，试着换一种题型",
          "投入较多，检查练习是否对症",
          "要靠主动练习突破",
          "先补最早出现的知识缺口",
          courseLimit ? "用同类题核对掌握程度" : "适合先稳住熟悉的题型",
          "同宫不能证明已经掌握，先独立做一题",
        ])
      : "";
    // W18 ¶719、958。学生与平台原宫相同，不拿分开转宫当成独立的发挥依据。
    const performance =
      me.n === platform?.n
        ? "学生与" +
          (child ? "学习环境" : "考试任务") +
          "原宫相同，请另核实际作答时间"
        : platform
          ? byRel(rel(platform), [
              examLimit ? "先做一次限时模拟" : "可利用现有条件做一次模拟",
              "准备耗时较多，先给每部分限定时间",
              "需要主动安排练习节奏",
              "先找出影响发挥的外在压力",
              "照平时的节奏做一次限时练习",
              "人与环境重合，另看实际完成时间",
            ])
          : "先用最近两次考试的记录比较";
    title =
      studyMode === "exam"
        ? "会做的题，考场上能否按时做完？"
        : course
          ? subject + "复习，" + strength
          : subject + "复习 · " + tracks.map(x => x.base.name).join("、");
    detail = course
      ? task +
        subject +
        "取" +
        course.stem +
        "，原在" +
        course.base.name +
        "宫。" +
        (course.n !== me.n && course.dest === me.dest
          ? "学生原在" +
            me.base.name +
            "宫，转宫后两者同参" +
            course.cell.name +
            "宫。"
          : (course.n === me.n ? "与学生原宫相同。" : "") +
            (course.n !== course.dest
              ? "学科转至" + course.cell.name + "宫参看。"
              : "")) +
        (studyMode === "exam" ? strength + "。" : "")
      : task +
        tracks
          .map(x => x.labels.join("、") + "在" + x.base.name + "宫")
          .join("，") +
        "。以学生原宫为准，逐宫对照。";
    if (courseLimit)
      detail += "学科对照见" + courseLimit + "，不据生克判为强项。";
    if (
      me.n === platform?.n ||
      (course ? [course] : tracks).some(
        x =>
          x.n === me.n || x.n === platform?.n || (course && x.dest === me.dest)
      )
    )
      detail += "几个角色共用同一位置，只算一条线索。";
    if (studyMode === "exam") {
      // W24 ¶106 先看考生，天辅只作旁证。W09 ¶5240 年支另回问事原盘。
      if (method === "yinpan") {
        const fu = by("star", "辅");
        data.studyFu = fu.n;
        if (
          !delegate &&
          present &&
          kinship === "ordinary" &&
          client.pillar === "日干"
        ) {
          data.classTeacher = classTeacher(c, me);
          data.schoolPeer = schoolPeer(c, me);
        }
        const marks = palaceLabels(fu.n, fu, c.chief);
        detail +=
          "若问升学，先看考生原宫" +
          me.base.name +
          "，天辅在" +
          fu.name +
          "宫" +
          (fu.n === me.n ? "，同宫只看一次" : "，只作参考") +
          "。" +
          (marks.length
            ? "天辅所在宫见" + marks.join("、") + "，不凭此星判吉。"
            : "");
        const exam = examPerformance(c, me);
        detail += exam;
        ref += "，W24 第 106、W09 第 5240";
        if (exam) ref += "，W02 第 219–220、279–281";
      }
      if (examLimit && examLimit !== courseLimit)
        detail += "考试对照见" + examLimit + "，不据此判发挥顺利。";
      detail += "考试方面，" + performance + "。不能由此换算分数或录取概率。";
      action =
        "挑一套同难度卷限时完成，把失分分成不会、算错、没做完三类，再选占比最高的一类复练。";
    } else action = drills[subject] + "隔天再用一道同类题检验。";
    // W18 ¶717–719、958。孩子用时干定位（包括按阴阳换干），另取日干宫看平台。
    // 本人问考试时也可核对已知年份，年支不取代考生原宫。
    if (
      (child || (target === "self" && studyMode === "exam")) &&
      method === "yinpan"
    )
      recordStudyYears(c, data, capturePeople(target, roles, me), roles);
  } else if (key === "health") {
    if (method === "yinpan") {
      data.pastCalendar = true;
      pastQuestions.set(data, {
        time: c.time,
        cells: c.cells,
        matches: capturePeople(target, roles, me),
      });
    }
    if (Object.hasOwn(peerFriends, target))
      ref =
        focus.evidence +
        "。按实务口授，问朋友的事默认在场，明说不在场或替朋友来问才按不在场。" +
        ref;
    title = "把实际不适和近期生活变化记清楚";
    detail =
      personOrigin() +
      healthHour(c, roles.focus).text +
      "天芮或其他符号不能用来诊断或排除疾病，也不能决定检查项目。";
    action =
      (delegate
        ? "先问" +
          who +
          "本人最困扰的变化是什么，经同意再记录时间、持续多久和对日常活动的影响。"
        : "回想最近一次不适出现的时间，记下当时在做什么、持续多久，以及近期作息有无变化。") +
      "已有不适请尽早就医，不要等待排盘结果。";
  } else if (key === "space") {
    if (method === "yinpan") data.meeting = true;
    const direction = directions[me.n];
    title = "先分清房间里的相对位置与实际方位";
    detail = "按实际方位，" + me.base.name + "宫对应" + direction + "方。";
    // W09 ¶1977–1990。自占者是相对座位的参照，代问在场亲属仍可取其座位。
    if (solo && !delegate) detail += "自占本人以自己为参照，不取相对座位。";
    else if (focusHere && seat !== "") {
      const spot = locateAux(c, { kind: "seat", value: seat });
      detail += spot.explanation;
      if (spot.n === null) ref += "，" + spot.evidence;
      else {
        data.seat = spot.n;
        const seatPoint = directionTiming(c, {
          present,
          relation: kinship,
          target,
          seat,
        });
        if (seatPoint) timing(["seat", seatPoint]);
        detail += "这是相对座位，预测师转身后会改变。";
      }
    } else if (focusHere) detail += "未指定可见座位，暂不推定相对位置。";
    else detail += "所问的人不在现场，不能用室内座位给其定位，可另看年命。";
    action =
      "确认实际方位，先在平面图上标出北方。室内座位以预测师面向为前，不能当作出行方位。";
  } else if (key === "sport") {
    title = "双方的准备情况，与比赛环境分开看";
    const spectator = sportRole === "spectator";
    if (!here && !delegate && kinship === "ordinary" && method === "yinpan") {
      data.bidNotice = true;
      bidQuestions.set(data, {
        time: c.time,
        cells: c.cells,
        client: roles.client,
        focus: roles.focus,
        matches: capturePeople(target, roles, me),
      });
    }
    if (!spectator && !delegate && here && method === "yinpan")
      data.contest = contestRoles(c, solo);
    if (spectator) {
      data.spectator = true;
      title = "旁观者来问，先分清观众与参赛双方";
      detail =
        "日干只标出来问者本人，不把旁观者当作主队，也不据此指定对手。时干" +
        hour +
        "看赛场与观众。";
      ref =
        "W09 ¶5468 分参赛一方来问与预测师自问。W21 ¶1239–1243 所记问时晚于当日全场战报，仅供复盘，不据此推断转折时刻。";
    } else if (!delegate && here && !solo) {
      const opponent = point("对手（月干）", month, false);
      detail =
        "若来问者是参赛一方，以日干" +
        day +
        "为己方，月干" +
        month +
        "为另一方。" +
        "两方按原宫比较，" +
        contestPair(c, me.n, opponent.n) +
        "。时干" +
        hour +
        "看比赛环境。" +
        (data.contest?.limits.length ? "参赛方原宫受限，不据生克判胜负。" : "");
    } else if (data.contest) {
      detail =
        "双方均未到场时，离赛场近的一方取日干，较远的一方取月干。距离不明或相同时先不分主客。";
    } else {
      detail = delegate
        ? "代问亲属只核人物位置，不能把来问者和亲属直接当成比赛双方。"
        : !here
          ? "远程来问不套用参赛一方在场的取法，也不按自占分主客。"
          : "双方均未到场、由预测师自问时，离赛场近的一方取日干，较远的一方取月干。当前条件不足以分主客，不推断胜负。";
    }
    action = spectator
      ? "先核实比赛双方和开赛时间。旁观者的提问时间不能当作开赛时间。"
      : "分别核实赛场、旅程和恢复时间，再比较近期同级别比赛表现。";
  }
  // 击刑只归所查宫内受刑之干，不转给其他干，也不从转入宫反推原宫。
  if (method === "yinpan" && key !== "health") {
    const seats =
      data.transfer?.seats ?? data.investment?.seats ?? data.repayment?.seats;
    const origins = seats
      ? seats.map(([, n]) => n)
      : data.loan
        ? [data.loan.lender, data.loan.borrower]
        : [
            ...positions.map(p => p.n),
            data.seat,
            data.studyFu,
            ...(data.studyTracks ?? []).map(p => p.n),
          ];
    if (key === "money" && moneyMode === "business")
      origins.push(by("door", "生").n);
    const meaning = [...new Set(origins)]
      .filter(n => c.cells[n])
      // 学业已逐宫标刑。震宫戊的资金信用说明只适用于钱款，不能拿来解释答题。
      .filter(n => key !== "study" || n !== 3)
      .map(n => punishmentMeaning(n, c.cells[n]))
      .join("");
    if (meaning) {
      detail += meaning;
      ref += ref.endsWith("。")
        ? "六仪击刑按实务取象。"
        : "，六仪击刑按实务取象";
    }
  }
  if (spouse) ref = "W09 ¶2790–2798、2801–2807，问事取法 " + ref;
  if (delegate && !(spouse && key === "love"))
    roles.clientRoute = point(
      householder ? principal + "（主事者）" : "来问者（本人）",
      client.stem,
      here
    );
  if (householder) ref = "W02 ¶27、W05 ¶416，主事者取日干。" + ref;
  const pattern = p.length
    ? p.join("、") +
      "。" +
      (p.some(x => x.includes("伏"))
        ? "回到原位，先查哪些条件一直没动。"
        : "") +
      (p.some(x => x.includes("反"))
        ? "落在对宫，注意计划可能反复，核对最近一次变更。"
        : "")
    : "星和门均未整盘回到本位或对宫，按各宫的具体组合判断。";
  return {
    c,
    title,
    detail: outlook + detail,
    action,
    positions,
    roles,
    pattern,
    ref,
    warnings,
    data,
    method,
  };
}
