/**
 * 演示数据（虚构命例，仅供单测与本地排版验证）：不对应任何真实个人，文案为自编。
 * 不得用于生产，也不得替换成真实用户的命盘。
 */
import type { BaziDiagnosisView, BaziLevel, BaziMonthRow } from "../../../shared/baziDiagnosis";

export const DEMO_BAZI_JOB_ID = `bz_${"0123456789abcdef".repeat(2)}`;

const MONTH_GANZHI_2028 = ["甲寅", "乙卯", "丙辰", "丁巳", "戊午", "己未", "庚申", "辛酉", "壬戌", "癸亥", "甲子", "乙丑"];
const MONTH_GANZHI_2029 = ["丙寅", "丁卯", "戊辰", "己巳", "庚午", "辛未", "壬申", "癸酉", "甲戌", "乙亥", "丙子", "丁丑"];
const RANGES = ["2/4–3/5", "3/5–4/4", "4/4–5/5", "5/5–6/5", "6/5–7/6", "7/6–8/7", "8/7–9/7", "9/7–10/8", "10/8–11/7", "11/7–12/7", "12/7–1/5", "1/5–2/3"];
const LEVELS: BaziLevel[] = ["steady", "weak", "strong", "steady", "caution", "steady", "weak", "steady", "strong", "steady", "weak", "strong"];
const TEXTS = [
  "开年先理账，不急着出手",
  "人情往来多，量力而行",
  "最好谈的一个月，可推进",
  "平稳，按部就班",
  "火气旺，忌冲动决定",
  "家里事多，留出时间",
  "消耗偏大，守住现金",
  "平，适合整理收尾",
  "可收一笔，宜结算",
  "平，宜休整",
  "有变动，先观望",
  "回暖，可做来年规划",
];

function months(year: number, ganzhi: string[]): BaziMonthRow[] {
  return ganzhi.map((g, i) => ({
    year,
    ganzhi: g,
    rangeZh: RANGES[i]!,
    level: LEVELS[(i + year) % LEVELS.length]!,
    textZh: TEXTS[i]!,
    highlight: i === 2 || i === 8,
  }));
}

export function demoBaziView(overrides: Partial<BaziDiagnosisView> = {}): BaziDiagnosisView {
  return {
    jobId: DEMO_BAZI_JOB_ID,
    status: "done",
    span: "year3",
    topics: ["wealth", "career", "health"],
    chargedCredits: 270,
    chart: {
      pillars: { year: "丙子", month: "辛卯", day: "庚辰", hour: "乙酉" },
      dayMaster: "庚金",
      conventionsZh: ["早子时、晚子时按同日处理（演示）", "未填出生地，按北京时间排盘（演示）"],
      years: [2028, 2029, 2030],
      luckGanzhi: ["甲午"],
    },
    introZh:
      "这是一份虚构的演示命例，用来检查版式与分页。庚金坐辰，月令卯木为财，时上乙酉与日主相合，整盘的画面是：一座院子、一口井、一棵老树、一盏灯。\n三年里真正要做的事情只有一件：把手里的手艺磨成招牌，钱跟着名声来，而不是追着钱跑。",
    frame: {
      cover: {
        kickerZh: "命理细断 · 甲午大运",
        titleZh: "庚金坐库守成财",
        subtitleZh: "乙庚相合 · 名先财后",
        taglineZh: "财在手边 · 名在门外",
        couplet: { upperZh: "辰中藏水，乙庚相合守成财", lowerZh: "月令坐卯，丙辛合处见官星", horizontalZh: "守静待时" },
        metaLines: [
          { labelZh: "命造", textZh: "演示命例　丙子 · 辛卯 · 庚辰 · 乙酉" },
          { labelZh: "现运", textZh: "甲午（演示）" },
          { labelZh: "范围", textZh: "流年二〇二八 — 二〇三〇 · 逐月 · 二〇二八至二〇二九" },
        ],
      },
      palette: { element: "水", accentElement: "金", templateId: "water-default", reasonZh: "这张盘靠水承载财官：庚金要水来洗、财要水来生。底色取黛蓝、月白，金银作点缀；火是压力，点到为止。" },
      imagery: {
        leadZh: "先看局。这一盘的画面很安静，记住四样东西就够了：一座院子、一口井、一棵老树、一盏灯。",
        cards: [
          { nameZh: "一间屋", basisZh: "日支辰土 · 偏印", textZh: "家是根，辰土藏水，是自己的底子与靠山。" },
          { nameZh: "一口井", basisZh: "辰中癸水 · 伤官", textZh: "手艺与口才藏在井里，打得越深，水越甜。" },
          { nameZh: "一棵树", basisZh: "月柱辛卯 · 正财", textZh: "门外的老树是财，枝叶繁茂，但要有人修剪。" },
          { nameZh: "一盏灯", basisZh: "年干丙火 · 七杀", textZh: "灯是名声也是压力，亮在远处，照路不烫手。" },
        ],
        keyLineZh: "记住四样东西，后面的年份都从这里推。",
      },
      strongPoints: [
        { nameZh: "木（财）", basisZh: "卯 · 乙", textZh: "财星当令，全局最旺的一点。" },
        { nameZh: "金（比劫）", basisZh: "庚 · 辛 · 酉", textZh: "自身有力，扛得住事。" },
      ],
      noblePoints: [
        { nameZh: "乙庚相合", basisZh: "时干乙木合日主", textZh: "财来就我，不用抢。" },
        { nameZh: "辰酉合", basisZh: "日支合时支", textZh: "晚景有靠，子女贴心。" },
        { nameZh: "印坐日支", basisZh: "辰土偏印", textZh: "有师承、有证书，名分慢慢来。" },
      ],
      workings: {
        rows: [
          { nameZh: "得财", basisZh: "乙庚合", textZh: "财从时上来合我，靠手艺换钱。" },
          { nameZh: "财源", basisZh: "辰中癸水生卯木", textZh: "伤官生财，口碑带来生意。" },
          { nameZh: "压力", basisZh: "丙火七杀", textZh: "名声越大压力越大，要有人分担。" },
        ],
        summaryZh: "用井里的水养门外的树，树大了，灯自然亮。",
      },
      insideOutside: {
        insideZh: { basisZh: "日庚辰 · 时乙酉", textZh: "手艺、家底、子女都在身边，底子厚。" },
        outsideZh: { basisZh: "年丙子 · 月辛卯", textZh: "名声与财路在门外，要走出去才拿得到。" },
        flows: [
          { nameZh: "家里取家里", basisZh: "辰酉合", textZh: "靠熟人与老客，稳。" },
          { nameZh: "家外拿进来", basisZh: "乙庚合", textZh: "外面的财主动上门。" },
          { nameZh: "家里送出去", basisZh: "辰中癸水", textZh: "手艺外放成口碑。" },
        ],
        summaryZh: "家里出手艺，家外收名声；守住井，就守住了财。",
      },
      cross: {
        years: [2028, 2029, 2030],
        rows: [
          { topic: "wealth", cells: [{ year: 2028, level: "strong", tagZh: "最旺" }, { year: 2029, level: "steady", tagZh: "平守" }, { year: 2030, level: "weak", tagZh: "收窄" }] },
          { topic: "career", cells: [{ year: 2028, level: "steady", tagZh: "铺路" }, { year: 2029, level: "strong", tagZh: "可报" }, { year: 2030, level: "steady", tagZh: "稳住" }] },
          { topic: "health", cells: [{ year: 2028, level: "caution", tagZh: "留意" }, { year: 2029, level: "steady", tagZh: "平" }, { year: 2030, level: "steady", tagZh: "平" }] },
        ],
        highlights: [
          { labelZh: "最好的财年", titleZh: "二〇二八 · 戊申", textZh: "财星得力，可收可放。" },
          { labelZh: "最动的一年", titleZh: "二〇二九 · 己酉", textZh: "位置有变，顺势而为。" },
          { labelZh: "要留意的一年", titleZh: "二〇二八 · 戊申", textZh: "火旺之月注意休息。" },
        ],
        closingZh: "这三年的功课，是把手艺做成招牌，而不是把摊子铺大。",
      },
    },
    sections: [
      {
        topic: "wealth",
        verdictZh: "财不难得，难在留得住。",
        overviewZh:
          "卯木正财当令，又有乙木来合，财是自己上门的那一种：老客、熟人、口碑介绍。问题在于火来克金，压力一大，钱就跟着花出去。所以三年的重点不是多赚，是少漏。\n演示用的长段落：".concat(
            "每一年都有收有放，收的时候别贪，放的时候别慌。".repeat(6),
          ),
        yearScores: [
          { year: 2028, ganzhi: "戊申", score: 88, level: "strong", tagZh: "最好" },
          { year: 2029, ganzhi: "己酉", score: 58, level: "steady", tagZh: "平" },
          { year: 2030, ganzhi: "庚戌", score: 41, level: "weak", tagZh: "收" },
        ],
        years: [
          { year: 2028, ganzhi: "戊申", textZh: "财星得生，进项最实的一年；四月与十月可各收一笔。" },
          { year: 2029, ganzhi: "己酉", textZh: "不进不退，守住老客即可，不宜开新摊。" },
          { year: 2030, ganzhi: "庚戌", textZh: "比劫夺财，合伙与借贷都要谨慎。" },
        ],
        months: [...months(2028, MONTH_GANZHI_2028), ...months(2029, MONTH_GANZHI_2029)],
        timingPoints: [
          { year: 2028, whenZh: "丙辰月庚日", monthRangeZh: "4/4–5/4", datesZh: ["4/9", "4/19", "4/29"], eventZh: "收回一笔旧账或拿到一笔稳定进项", reasonZh: "辰月开库，庚日日主到位，财库被冲开。", likelihood: "most" },
          { year: 2028, whenZh: "壬戌月", monthRangeZh: "10/8–11/6", datesZh: [], eventZh: "合作结算，可收一笔", reasonZh: "戌冲辰库，库门再开一次。", likelihood: "possible" },
          { year: 2029, whenZh: "己巳月酉日", monthRangeZh: "5/5–6/4", datesZh: ["5/8", "5/14", "5/20", "5/26", "6/1", "6/3", "6/4", "6/4"], eventZh: "开新客源，口碑带来生意", reasonZh: "巳酉半合，伤官生财引动。", likelihood: "most" },
          { year: 2030, whenZh: "甲申月寅日", monthRangeZh: "8/7–9/6", datesZh: ["8/12", "8/24"], eventZh: "熟人开口借钱或合伙邀约", reasonZh: "申月比劫当令，寅日冲动财星。", likelihood: "possible" },
        ],
        windows: [
          { labelZh: "可收的口", whenZh: "2028 · 4/4–5/5", textZh: "辰月开库，该结的账在这时结。" },
          { labelZh: "要守的口", whenZh: "2028 · 8/7–9/7", textZh: "申月比劫当令，不借不贷。" },
        ],
        warnings: [
          { topic: "wealth", areaZh: "合伙与借贷", periodZh: "2030 年下半年", textZh: "庚戌年比劫夺财，熟人开口借钱的概率高。", preventionZh: "金额设上限，写借条，不做担保。" },
        ],
        adminOnlyZh: ["站长专属演示：此条只应出现在管理员本人的导出里。"],
      },
      {
        topic: "career",
        verdictZh: "位置会动，动的方向是对的。",
        overviewZh: "印星坐日支，名分慢慢来；七杀在年干，上头有人看着。二〇二九年酉金到位，是这三年里最适合谈条件的一年。",
        yearScores: [
          { year: 2028, ganzhi: "戊申", score: 62, level: "steady", tagZh: "铺路" },
          { year: 2029, ganzhi: "己酉", score: 84, level: "strong", tagZh: "可报" },
          { year: 2030, ganzhi: "庚戌", score: 66, level: "steady", tagZh: "稳" },
        ],
        years: [
          { year: 2028, ganzhi: "戊申", textZh: "多做事、少表态，把作品攒起来。" },
          { year: 2029, ganzhi: "己酉", textZh: "可谈可报，适合争取职位或开工作室。" },
          { year: 2030, ganzhi: "庚戌", textZh: "守住已得的位置，不必再求快。" },
        ],
        warnings: [],
      },
      {
        topic: "health",
        verdictZh: "底子不差，留意火旺的月份。",
        overviewZh: "丙火在年干，遇火旺之年容易上火、失眠。以下为命理框架下的时间提示，不能替代诊断，身体的事以正规检查为准。",
        years: [
          { year: 2028, ganzhi: "戊申", textZh: "夏季注意作息，别熬夜。" },
          { year: 2029, ganzhi: "己酉", textZh: "平稳。" },
          { year: 2030, ganzhi: "庚戌", textZh: "秋冬留意呼吸道。" },
        ],
        warnings: [
          { topic: "health", areaZh: "作息与心火", periodZh: "2028 年 5–7 月", textZh: "火旺之月容易失眠、心烦。", preventionZh: "固定作息，必要时就医检查，不要硬扛。" },
        ],
      },
    ],
    adminOnlyOtherZh: ["站长专属其他演示：不属于任何勾选项的内容，只在管理员本人导出时出现。"],
    ...overrides,
  };
}

/** 新版式的演示数据（虚构）：源头 · 护卫、各节「下一页」预告 */
export function demoBaziV5Extras(): Pick<NonNullable<BaziDiagnosisView["frame"]>, "sourceGuard" | "nextHints"> {
  return {
    sourceGuard: {
      leadZh: "结论：〔亮〕自身有源头、有护卫，站得稳〔/亮〕；〔警〕财没有源头、没有护卫，要守〔/警〕。",
      rows: [
        { key: "self", labelZh: "自身", char: "庚", positionZh: "日主", tenGodZh: "日主", origin: { state: "有", whereZh: "日支辰（从辰库出）", side: "家里", noteZh: "从自己这边出来的，算自己的", branches: [{ position: "day", branch: "辰", weight: 1 }] }, source: { state: "有", charZh: "同柱辰土", whereZh: "坐下辰土生金", noteZh: "土生金" }, guard: { state: "藏", charZh: "辰中癸水", whereZh: "同柱藏干 · 能制火", noteZh: "藏而不显" }, effective: "有源头", meaningZh: "底气在自己脚下，不靠外人。", yearsZh: "火旺的年份有压力，扛得住" },
        { key: "wealth", labelZh: "财", char: "乙", positionZh: "时干", tenGodZh: "正财", origin: { state: "虚", whereZh: "", side: "", noteZh: "虚透，没有出处，等运岁来填实", branches: [] }, source: { state: "缺", charZh: "", whereZh: "", noteZh: "紧挨的没有水" }, guard: { state: "缺", charZh: "", whereZh: "", noteZh: "紧挨的没有火" }, effective: "都缺", meaningZh: "财是实的，但〔警〕没有人生它、没有人护它〔/警〕，同辈一到就被分。", yearsZh: "〔亮〕水到的年份补上源头〔/亮〕" },
        { key: "officer", labelZh: "官", char: "丙", positionZh: "年干", tenGodZh: "七杀", origin: { state: "有", whereZh: "年支巳", side: "外面", noteZh: "从外面出来的，有别人的份", branches: [{ position: "year", branch: "巳", weight: 1 }] }, source: { state: "缺", charZh: "", whereZh: "", noteZh: "紧挨的不是木" }, guard: { state: "藏", charZh: "辰中戊土", whereZh: "隔柱藏干 · 力弱", noteZh: "不显" }, effective: "藏而不显", meaningZh: "名分在远处，要靠自己的资历去接。", yearsZh: "木到的年份名分有来路" },
        { key: "seal", labelZh: "印", char: "辰", positionZh: "日支", tenGodZh: "偏印", origin: { state: "有", whereZh: "日支辰（它自己）", side: "家里", noteZh: "从自己这边出来的，算自己的", branches: [{ position: "day", branch: "辰", weight: 1 }] }, source: { state: "缺", charZh: "", whereZh: "", noteZh: "同柱没有火" }, guard: { state: "有", charZh: "同柱庚金", whereZh: "土生金 · 金制木", noteZh: "金制木" }, effective: "有护卫", meaningZh: "靠山在家里，有人替它挡。", yearsZh: "木旺的年份有同柱的庚挡着" },
      ],
      closingZh: "有源头有护卫的，放心去用；缺的那一样，就是要自己补、自己守的地方。",
    },
    nextHints: {
      imagery: { titleZh: "原局结构", textZh: "把盘里的合、冲、刑、穿、库一条条列出来，各自对你意味着什么。" },
      points: { titleZh: "出处 · 源头 · 护卫", textZh: "自身、财、官、印四样，各自从哪儿来、有没有生它的、替它挡的。" },
      "source-guard": { titleZh: "家里 · 家外", textZh: "哪些东西在你自己手上，哪些在外面别人那里。" },
      workings: { titleZh: "各项细看", textZh: "下面按你勾选的项目，一年一年往下看。" },
      "topic-wealth": { titleZh: "逐月", textZh: "哪几个月〔亮〕有进账〔/亮〕，哪几个月〔警〕要守〔/警〕。" },
    },
  };
}
