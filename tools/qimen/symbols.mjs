import { hiddenFlight } from "./hiddenFlight.mjs";
import { hiddenOrigin } from "./hiddenOrigin.mjs";
import { pairedReview, tombReview } from "./tombReview.mjs";
import { supportSigns } from "../../shared/bazi/yinBusiness.ts";
import {
  BRANCH_CLASHES,
  BRANCH_SIX_COMBINES,
} from "../../shared/bazi/relations.ts";
import { compass } from "../../shared/qimenFace.ts";
import { branchPalace } from "./chart.mjs";
import { palaceLabels, punishmentMeaning } from "../../shared/bazi/yinMarks.ts";
import { combinationBlocks } from "./combinations.mjs";
import { normalHidden, hiddenVariants } from "../../shared/bazi/yinHidden.ts";
import { doorPhase } from "../../shared/qimenInk.ts";
// W09《阴盘遁甲风水现代预测学》。段号按原书非空段计，象意随所问的对象取舍。
const entries = (group, rows) =>
  rows.map(([name, text, source]) =>
    Object.freeze({ group, name, text, ref: "W09 ¶" + source })
  );
export const symbols = Object.freeze([
  ...entries("天干", [
    [
      "甲",
      "问团队先看谁带头、谁有号召力。以甲为所问对象时，跟着值符找位置。",
      "1411、2798",
    ],
    ["乙", "既有曲折和依托的一面，也有转机。问学业时可指美术。", "1423、5225"],
    [
      "丙",
      "可指明亮、热烈、来得快。问职务可看权柄，问电力设备可指电压。",
      "1434、3478、3394",
    ],
    [
      "丁",
      "可看尖细、突出或坚持到底。问学业可指语文，问管理可指技术。",
      "1445、5220、4430",
    ],
    [
      "戊",
      "问资金看可动用的资本，论人看宽厚守信，取物看方大厚重。冰箱可取其厚（W27 第228段）。实务补充：戊也可取大件物品、大象。不能据此把家电当作实际资金。",
      "1457、4436",
    ],
    [
      "己",
      "想法细，点子多。问计划时要分清哪些已排好次序，哪些还混在一起。",
      "1468、4432–4433",
    ],
    ["庚", "推进时可指一道阻碍，谈能力则可指果断或技术过硬。", "1479"],
    ["辛", "辛主变革，也有错误、问题之象。", "1490"],
    [
      "壬",
      "可看流动、迁移和变通。环境中可取流动的水（W06 第23段），瓶装清水不凭容器定干。问电力工程时，书里用它表示电流。",
      "1501、3394",
    ],
    [
      "癸",
      "饮料、咖啡、可乐等取癸，不取壬（W06 第24段）。变化中仍有约束。问进度时，先弄清转移或往返受什么条件限制。",
      "1512、4702",
    ],
  ]),
  ...entries("地支", [
    ["子", "可看机智，也可指尚未说出的情况。", "1527"],
    ["丑", "问资产可看房屋、田产和院落，问人事也可指职称。", "1538"],
    ["寅", "有起步、开展的意思，也可指教育、文章或艺术。", "1549"],
    ["卯", "可指流动或摇摆。问安排时，留意是否频繁变动。", "1559"],
    ["辰", "事情迟迟不动时，可看有无争议或难以跨过的障碍。", "1570"],
    ["巳", "可指消息带来的变化，也可能是争论或惊扰。", "1580"],
    ["午", "可指文书、消息和光彩。问手续时先核对书面信息。", "1591"],
    ["未", "可指见面、聚餐、喜庆，也有小收获的意思。", "1602"],
    ["申", "可看道路和传递。问交接时，留意消息或货物卡在哪一段。", "1613"],
    ["酉", "可看筹划是否细致。谈生意时还可指市场与交易。", "1624"],
    ["戌", "可指深入思考，也可指空想、白费力气。", "1635"],
    ["亥", "可看流动、疑惑，或当事人尚未公开的私事。", "1646"],
  ]),
  ...entries("八宫", [
    [
      "坎一",
      "正北，属水。可看交往关系，也可能有困难让人暂时脱不开身。",
      "917、1324",
    ],
    [
      "艮八",
      "东北，属土。既可指起步或转折，也可指暂时停下、守候。",
      "917、1336",
    ],
    ["震三", "正东，属木。看事情如何启动，行动快时也要留意急躁。", "917、1349"],
    ["巽四", "东南，属木。看如何沟通、深入，也可指来回犹豫。", "917、1361"],
    ["离九", "正南，属火。可看外在形象、光亮、文才和判断力。", "917、1373"],
    ["坤二", "西南，属土。可看包容与承接，也要分辨稳健和依赖。", "917、1385"],
    [
      "兑七",
      "正西，属金。可看表达和议论，也可指饮食、娱乐与庆典。",
      "917、1397",
    ],
    [
      "乾六",
      "西北，属金。可看谁掌权、谁参与竞争，也有圆满收获的意思。",
      "917、1313",
    ],
  ]),
  ...entries("八门", [
    ["休门", "可以是主动休整，也可能是松懈。先看暂停的目的。", "1773"],
    [
      "生门",
      "可指生长、学习或经营。若问某件商品能否赚钱，还要另看产品和利润的关系。",
      "1784、4410",
    ],
    ["伤门", "常看消耗或损伤。问行业时也可指车辆、运动等工作。", "1795、3459"],
    [
      "杜门",
      "可指受限、遮挡。放在职业里，还可指保密或技术工作。",
      "1806、3460",
    ],
    [
      "景门",
      "可看文书、文化和愿景。问展示时，也可指广告或影像。",
      "1817、3461",
    ],
    [
      "死门",
      "可指条件固定、难以周转。问经营时也可指土地和不动产。",
      "1828、3462",
    ],
    [
      "惊门",
      "可指言语争执或意外声响。问设备时，先看是否只是机器的声音。",
      "1839、3394",
    ],
    ["开门", "可看公开、启动和开拓。问经营时可指店铺或新渠道。", "1850、3464"],
  ]),
  ...entries("九星", [
    ["天蓬", "看思考和应变能力，也有敢冒险的意味。", "1659、3439"],
    ["天任", "看目标是否清楚，能否持续承担责任。", "1673"],
    ["天冲", "看执行速度。行动干脆，也可能因抢先而发生冲突。", "1687"],
    ["天辅", "看谁讲信用、愿意关照他人，能提供指导、协助或居中协调。", "1701"],
    ["天英", "看社交能力、外在表现与出众之处。", "1715、3443"],
    [
      "天芮",
      "可指需要处理的问题。问教育时也可指学校、老师或学生。",
      "1729、3444、3548",
    ],
    ["天柱", "看逆境中谁能挽回局面、独当一面，也有支撑受损的含义。", "1743"],
    [
      "天心",
      "看心态与内在想法。问工作看管理与谋划。用神临天心，求财能力强。",
      "1757、3446",
    ],
  ]),
  ...entries("八神", [
    [
      "值符",
      "看谁有威望、能服众、能组织众人并作主。谈产品时可看品牌与档次。",
      "1873、3448",
    ],
    [
      "腾蛇",
      "看事情是否虚幻不实、反复变化。问产品时，先核对各批质量是否稳定。",
      "1885、4438",
    ],
    [
      "太阴",
      "可看幕后筹划或未公开的信息。问工艺时也可指加工细致。",
      "1897、3450",
    ],
    ["六合", "看协作、谈判和联合。问交易时可指合伙人或中介。", "1909、3451"],
    [
      "白虎",
      "可指强硬、对抗。问行业时也可指重型机械和道路施工。",
      "1921、3452",
    ],
    [
      "玄武",
      "有难以看透之意。产品可能技术难仿，交易也可能信息不清，需分别查证。",
      "1933、4385、4438",
    ],
    [
      "九地",
      "可指稳定、长久。问产品可看耐用性，问组织则要看行动是否迟缓。",
      "1945、4386",
    ],
    [
      "九天",
      "可指高处和远方。问生意时可看外地交易与销路。",
      "1957、3455、4438",
    ],
  ]),
]);

// 各宫所辖地支按 W09 ¶917–945、1523，时旬所空的两支另依 ¶1030–1032。
const branches = [
  "",
  "子",
  "未申",
  "卯",
  "辰巳",
  "",
  "戌亥",
  "酉",
  "丑寅",
  "午",
];
const cycle = "戊己庚辛壬癸丁丙乙";
const heads = ["甲子", "甲戌", "甲申", "甲午", "甲辰", "甲寅"];
const gaps = ["戌亥", "申酉", "午未", "辰巳", "寅卯", "子丑"];
const printedTomb = { 2: "甲癸", 4: "辛壬", 6: "乙丙戊", 8: "丁己庚" };
const otherTomb = { 2: "甲乙", 6: "丙戊", 8: "丁" };

// 时干入中见 W21 ¶20，时旬首入中见 W26 ¶387。这里的中宫干不是地盘寄干。
function hiddenAt(c, n, full) {
  const hour = c.pillars[3][0];
  const normal = normalHidden(c, n);
  const ordinary =
    n === 5
      ? "常排不另设中宫隐干"
      : "常排隐干" +
        normal +
        (normal.length === 2
          ? "（含寄干" + c.center + "，参看 W09 ¶2919–2937）"
          : "");
  if (!full && c.gate !== c.chief) {
    return {
      stems: normal,
      text:
        ordinary +
        "。从值使" +
        c.cells[c.gate].door +
        "门起排，按地盘外圈接续（W09 ¶1237–1238）。",
    };
  }
  const { first, a, b } = hiddenVariants(c, n, c.head);
  const plan =
    first === c.head
      ? "时干" +
        hour +
        (hour === "甲" ? "遁" + first : "") +
        "与时旬首所遁之干相同，" +
        first +
        "入中后此宫隐干为" +
        a +
        "（W21 ¶20、W26 ¶387）。"
      : "按时干" +
        first +
        "入中，此宫隐干为" +
        a +
        "（W21 ¶20）。按时旬首所遁的" +
        c.head +
        "入中，则为" +
        b +
        "（W26 ¶387）。";
  if (full) {
    return {
      stems: a === b ? a : "",
      text:
        "星门全伏吟。" +
        hiddenOrigin(c) +
        plan +
        (a === b
          ? ""
          : "王氏癸巳时例中宫写癸，两个版本分列，不合并判读（W09 ¶3121–3141）。"),
    };
  }
  // W09 ¶3052 等同宫仍常排，W21 ¶27–30 则注明暗干伏吟，二者分列。
  return {
    stems: normal,
    text:
      ordinary +
      (c.chief === 2 ? "。" + hiddenOrigin(c) : "。值使、值符同宫，") +
      "原书有按常法排的例子（W09 ¶3052–3070）。若另按暗干伏吟求变（W21 ¶27–30），" +
      plan,
  };
}

function vacantBranches(c, n) {
  return [...gaps[cycle.indexOf(c.head)]]
    .filter(g => branches[n].includes(g))
    .join("");
}

// W09 ¶524–527、917、1030–1032。支的冲合不替代时干落宫，宫空也须指出哪一支空。
export function branchReview(c, n) {
  if (
    c?.method !== "yinpan" ||
    c.purpose !== "question" ||
    c.manual ||
    !Number.isInteger(n) ||
    !branches[n]
  )
    return null;
  const [stem, hour] = c.pillars[3];
  const partner = pairs => {
    const [a, b] = pairs.find(([a, b]) => a === hour || b === hour);
    return hour === a ? b : a;
  };
  const clash = partner(BRANCH_CLASHES);
  const combine = partner(BRANCH_SIX_COMBINES);
  const location = i => compass[i] + c.cells[i].name + "宫";
  const sides = [n, 10 - n].map(i => {
    const cell = c.cells[i];
    const marks = palaceLabels(i, cell, c.chief).map(m =>
      m === "空亡" ? "旬空落在" + vacantBranches(c, i) : m
    );
    return (
      location(i) +
      "（" +
      branches[i] +
      "） · " +
      (marks.join("、") || "未见四害")
    );
  });
  const rows = [
    "本宫" + sides[0] + "。对宫" + sides[1] + "。",
    "原问时支" +
      hour +
      "在" +
      location(branchPalace(hour)) +
      "，" +
      clash +
      "冲" +
      hour +
      "，" +
      combine +
      "合" +
      hour +
      "。时干" +
      stem +
      (stem === "甲" ? "随值符" : "") +
      "在" +
      location(c.locate(stem)) +
      "。",
  ];
  if ((n === 2 || n === 8) && [2, 8].includes(branchPalace(hour)))
    rows.push(
      "丑未相冲、寅申相冲。原书另列未刑丑、申刑寅，地支相刑与盘中六仪击刑分看。"
    );
  if (
    [n, 10 - n].some(
      i =>
        c.cells[i].void &&
        palaceLabels(i, c.cells[i], c.chief).some(m => m.endsWith("击刑"))
    )
  )
    rows.push(
      "现场实务 · 若要冲空亡，先核实并化解同宫的击刑，再复核。一般布局只标对宫空亡。"
    );
  return { rows, opposite: 10 - n };
}

function explainMarks(c, x) {
  const { n, name, sky, door } = x;
  const notes = [];
  if (x.pressure) {
    notes.push(
      "门迫：" +
        door +
        "门属" +
        doorPhase[door] +
        "，克" +
        name +
        "宫的" +
        x.phase +
        "。眼下的做法与现有条件互相牵制，先看哪一步需要调整（W09 ¶990–994）。"
    );
  }
  if (x.void) {
    const j = cycle.indexOf(c.head);
    const missing = vacantBranches(c, n);
    notes.push(
      "空亡：" +
        c.pillars[3] +
        "时属" +
        heads[j] +
        "旬，" +
        gaps[j] +
        "空。" +
        missing +
        "在" +
        name +
        (c.purpose === "birth"
          ? "宫（W09 ¶1030–1033、1268–1273）。"
          : "宫，原宫仍有信息，再按所问的人或物是否在场参看转宫（W09 ¶1030–1033、1268–1273、2028–2038、2068–2077）。")
    );
  }
  // 同宫各层按字标明。天地同字不重复解释。
  const meaning = punishmentMeaning(n, x);
  if (meaning) notes.push("实务取象 · " + meaning);
  for (const [i, g] of Array.from(x.ground).entries()) {
    if (sky.includes(g)) continue;
    for (const mark of c.marks(n, g)) {
      if (mark === "击刑" || mark === "入墓")
        notes.push(
          "地盘" +
            (i ? "寄干" : "") +
            g +
            "见" +
            mark +
            "，与天盘同论，归在该干。"
        );
    }
  }
  for (const g of sky + (n === c.chief ? "甲" : "")) {
    const role =
      g === "甲" ? "若取值符甲" : g === sky[1] ? "天盘寄干" + g : "天盘" + g;
    const marks = c.marks(n, g);
    if (marks.includes("击刑")) {
      const suffix =
        g === "戊" && n === c.chief
          ? "同宫的值符甲不随戊论刑（W09 ¶209）。"
          : "";
      notes.push(
        "击刑：" +
          role +
          "对应" +
          heads[cycle.indexOf(g)] +
          g +
          "，到" +
          name +
          "宫合六仪击刑表（W09 ¶1013–1022）。" +
          (g === "辛" ? "" : "做起来容易别扭，先找具体阻力。") +
          suffix +
          "另本总述写“时干”，这里按本书逐干核对（W24 ¶740–741）。"
      );
    }
    const main = marks.includes("入墓");
    const printed = (printedTomb[n] || "").includes(g);
    const other = (otherTomb[n] || "").includes(g);
    if (main)
      notes.push(
        "入墓：" +
          role +
          "落" +
          name +
          "宫，像工具暂时收进柜中，眼下不易发挥。按王氏第十讲，以值符甲和乙入坤、丙入乾、丁入艮。"
      );
    if (main !== printed || main !== other) {
      const sources = [
        printed ? "《现代预测学》" : "",
        other ? "《帝王之术》" : "",
      ]
        .filter(Boolean)
        .join("和");
      if (marks.includes("击刑"))
        notes.push(
          "异文：" +
            role +
            "在" +
            name +
            "宫虽列入书中墓表，同一个干已论击刑，不再论墓（W09 ¶1029）。"
        );
      else
        notes.push(
          "异文：" +
            role +
            "在" +
            name +
            "宫，" +
            (main
              ? "第十讲与《帝王之术》均取乙入坤。《现代预测学》另列乙入乾。"
              : sources + "有此墓位。这里依第十讲，不重复计入。") +
            "（W09 ¶1024、W24 ¶750）"
        );
    }
  }
  if (!notes.length)
    notes.push(
      name +
        "宫的门、天地盘干和旬空未触发本表四害。仍须结合具体问题判断（W09 ¶990–1033）。"
    );
  return notes;
}

function patternNotes(c, x, full) {
  const notes = [];
  for (const p of c.patterns) {
    const star = p[0] === "星",
      repeat = p.endsWith("伏吟");
    const home = repeat ? x.n : 10 - x.n;
    const what = star ? "天" + x.star + "星" : x.door + "门";
    const action = repeat
      ? "回到本位" + x.name + "宫"
      : "由本位" + c.cells[home].name + "宫转到对宫" + x.name + "宫";
    const scope = full
      ? ""
      : "只有问到" +
        (star ? "这颗星" : "这道门") +
        "所代表的事时，才按这一层参看。";
    notes.push(
      p + "：" + what + action + "。" + scope + "（W09 ¶955、971，W26 ¶447）"
    );
  }
  if (full)
    notes.push(
      c.purpose === "birth"
        ? "星与门都在原位，信息重叠（W09 ¶220）。"
        : "星与门都在原位，信息重叠。即使本宫不空，也可参看转宫，保留原宫作对照（W09 ¶220、2079）。"
    );
  return notes;
}

// 王氏第31卷和 W09 ¶2942、3219 口径不同，仅列原宫可核对的符号。
export function relationshipClues(c, n, other) {
  const x = c.cells[n];
  const full = c.patterns.includes("星伏吟") && c.patterns.includes("门伏吟");
  const hidden = c.method === "yinpan" ? hiddenAt(c, n, full).stems : null;
  const matches = [];
  if (hidden && n !== other && c.cells[other] && !c.manual) {
    const peer = c.cells[other];
    for (const g of new Set(hidden)) {
      const layers = [];
      if (peer.sky.includes(g)) layers.push("天盘");
      if (peer.ground.includes(g)) layers.push("地盘");
      if (layers.length)
        matches.push(
          "隐干" + g + "与" + peer.name + "宫" + layers.join("、") + "同字"
        );
    }
  }
  return (
    x.name +
    "宫天盘" +
    x.sky +
    "、地盘" +
    x.ground +
    (hidden === null ? "" : hidden ? "、隐干" + hidden : "、隐干有异文") +
    "，天" +
    x.star +
    "星、" +
    x.door +
    "门" +
    (matches.length
      ? "（" +
        (!full && c.gate === c.chief ? "按常排，" : "") +
        matches.join("，") +
        "）"
      : "")
  );
}

export function inspectPalace(c, n) {
  if (
    !Number.isInteger(n) ||
    n < 1 ||
    n > 9 ||
    !c?.cells ||
    !c.cells[c.chief] ||
    !c.cells[c.gate]
  )
    throw Error("请核对排盘与宫数");
  if (!["yinpan", "zhirun", "chaibu"].includes(c.method))
    throw Error("请核对排盘方法");
  if (c.method !== "yinpan") {
    return {
      symbols: [],
      notes: ["本盘按时家方法起局，王氏阴盘象意与四害另列，不套用到本盘。"],
      hidden: "本盘不套用阴盘隐干。",
    };
  }
  const full = c.patterns.includes("星伏吟") && c.patterns.includes("门伏吟");
  const hidden = hiddenAt(c, n, full);
  const flight = hiddenFlight(c);
  if (flight) {
    const r = flight.rows[n - 1];
    hidden.text +=
      " " +
      flight.note +
      "此宫地盘" +
      r.ground +
      "，初飞" +
      r.before +
      (flight.after ? "，入中后" + flight.after[n - 1] : "") +
      "。";
  }
  if (n === 5)
    return {
      symbols: symbols.filter(s => s.name === c.center),
      notes: [
        "地盘中五为" +
          c.center +
          "，寄在坤二，随坤二同看。中央不另设一卦（W09 ¶1211）。",
      ],
      hidden: hidden.text,
    };
  const x = c.cells[n];
  const stems = x.sky + x.ground + (c.chief === n ? "甲" : "") + hidden.stems;
  const names = new Set([
    ...stems,
    ...branches[n],
    x.name,
    x.door + "门",
    "天" + x.star,
    x.god,
  ]);
  const notes = [...explainMarks(c, x), ...patternNotes(c, x, full)];
  const birth = c.purpose === "birth";
  if (birth && (x.void || full)) notes.push("生时原盘固定，不转宫、不自选局。");
  const tomb = tombReview(c, n);
  if (tomb) notes.push(tomb);
  const pairNote = pairedReview(c, n);
  if (pairNote) notes.push(pairNote);
  const signs = supportSigns(c, n, true);
  if (signs) notes.push("实务取象 · " + signs);
  const blocks = combinationBlocks(x, c);
  if (blocks.length)
    notes.push(
      (birth ? "本宫组合：" : "择吉与试转不取：") + blocks.join("、") + "。"
    );
  notes.push(
    "隐干只供对照。课堂笔记不以隐干判四害，原书个案另有暗干论刑的说法（W05 ¶314、W09 ¶2575）。"
  );
  return {
    symbols: symbols.filter(s => names.has(s.name)),
    notes,
    hidden: hidden.text,
  };
}
