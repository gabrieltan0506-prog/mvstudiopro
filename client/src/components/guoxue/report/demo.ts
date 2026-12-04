/**
 * 仅开发预览用的演示数据：一盘虚构的命造，内容全部自编，不对应任何真实个人。
 * 不要在正式页面引用。
 */
import type {
  BaziChartSummary,
  BaziLevel,
  BaziMonthRow,
  BaziReportFrame,
  BaziTopicSection,
} from "@shared/baziDiagnosis";

const RANGES = ["2/4–3/5", "3/6–4/4", "4/5–5/4", "5/5–6/5", "6/6–7/6", "7/7–8/7", "8/8–9/7", "9/8–10/7", "10/8–11/7", "11/7–12/6", "12/7–1/4", "1/5–2/3"];
const MONTH_GZ: Record<number, string[]> = {
  2027: ["壬寅", "癸卯", "甲辰", "乙巳", "丙午", "丁未", "戊申", "己酉", "庚戌", "辛亥", "壬子", "癸丑"],
  2028: ["甲寅", "乙卯", "丙辰", "丁巳", "戊午", "己未", "庚申", "辛酉", "壬戌", "癸亥", "甲子", "乙丑"],
};

type M = [BaziLevel, string, boolean?];
function months(year: number, list: M[]): BaziMonthRow[] {
  return list.map(([level, textZh, highlight], i) => ({
    year,
    ganzhi: MONTH_GZ[year]![i]!,
    rangeZh: RANGES[i]!,
    level,
    textZh,
    ...(highlight ? { highlight } : {}),
  }));
}

export const DEMO_CHART: BaziChartSummary = {
  pillars: { year: "癸亥", month: "乙卯", day: "庚辰", hour: "丁亥" },
  dayMaster: "庚金",
  conventionsZh: ["按出生地真太阳时排盘", "晚子时日柱仍算当天"],
  years: [2027, 2028, 2029, 2030, 2031],
  luckGanzhi: ["戊午"],
};

export const DEMO_FRAME: BaziReportFrame = {
  cover: {
    kickerZh: "命理细断 · 戊午大运",
    titleZh: "庚金坐库炼成器",
    subtitleZh: "卯戌相合 · 财生官杀",
    taglineZh: "火炼成器 · 水润生光",
    couplet: {
      upperZh: "坐辰为库，卯戌合火炼成器",
      lowerZh: "亥水藏源，金生水润洗风尘",
      horizontalZh: "炼器待水",
    },
    metaLines: [
      { labelZh: "命造", textZh: "男命　癸亥 · 乙卯 · 庚辰 · 丁亥　　演示用虚构命造" },
      { labelZh: "现运", textZh: "戊午（二〇二四 — 二〇三三）" },
      { labelZh: "范围", textZh: "流年二〇二七 — 二〇三一 · 逐月 · 至二〇二八年十二月" },
    ],
  },
  palette: {
    element: "水",
    accentElement: "金",
    templateId: "water-default",
    reasonZh: "火多金受炼，这盘靠让金器生光的水来承载，再借一点金气护身。底色取玄青黛蓝，月白作衬，暖金只作点缀。",
  },
  imagery: {
    leadZh: "断事先看局。这一盘的画面可以记成五样：一座炉、一块金、一泓水、一片林、一方土。",
    cards: [
      { nameZh: "一座炉", basisZh: "时柱丁亥 · 正官", textZh: "丁火当时，像炉火不灭。管束、名分、规矩都从这里来，越到晚年越明显。" },
      { nameZh: "一块金", basisZh: "日柱庚辰 · 日主", textZh: "庚金坐辰土，有根有靠，性子硬、肯担事，不怕苦，怕的是空耗。" },
      { nameZh: "一泓水", basisZh: "年柱癸亥 · 伤官", textZh: "水在年上，是早年的才气与口才；离身稍远，要靠运来引。" },
      { nameZh: "一片林", basisZh: "月柱乙卯 · 正财", textZh: "卯木当令，财星最旺，也最费金去取；财多身累，取之有度。" },
      { nameZh: "一方土", basisZh: "日支辰 · 偏印", textZh: "辰为湿土，藏水护金，是贵人与退路，关键时候兜得住。" },
    ],
    keyLineZh: "记住炉、金、水、林四样，后面的年份全从这里推。",
  },
  strongPoints: [
    { nameZh: "木（财）", basisZh: "月令乙卯", textZh: "卯木当令，是全局最旺的一点；财来得多，要身能担。" },
    { nameZh: "火（官）", basisZh: "时干丁 · 大运午", textZh: "官星得运扶起，名分与责任这几年最重，第二旺。" },
    { nameZh: "土（印）", basisZh: "日支辰", textZh: "湿土藏水，护身也护财，是这盘最稳的底子。" },
  ],
  noblePoints: [
    { nameZh: "官印相生", basisZh: "丁火生辰土", textZh: "有官有印，名分来得正，适合走体制与专业路线。" },
    { nameZh: "伤官配印", basisZh: "癸水见辰", textZh: "才气有收束，说出去的话能落地，宜写、宜讲、宜带人。" },
    { nameZh: "财旺生官", basisZh: "乙卯生丁", textZh: "钱与位互相托着，进一步要先舍一点财。" },
    { nameZh: "晚有归宿", basisZh: "时支亥水", textZh: "晚景见水，金得润，年纪越大越清闲。" },
  ],
  workings: {
    rows: [
      { nameZh: "得财", basisZh: "乙庚相合", textZh: "财来合我，不必去抢；合住之后要守，不宜一再加码。" },
      { nameZh: "得官", basisZh: "丁火制金", textZh: "受制成器，压力就是位置，扛得住才算数。" },
      { nameZh: "护身", basisZh: "辰土藏水", textZh: "印星护身，退一步有地方站，换岗搬家都有人接。" },
      { nameZh: "之病", basisZh: "火多金熔", textZh: "火太旺时身体与情绪先报警，夏季尤其要收。" },
    ],
    summaryZh: "用辰土的稳，接丁火的压，合卯木的财；先护身，再取财。",
  },
  insideOutside: {
    insideZh: { basisZh: "日 庚辰 · 时 丁亥", textZh: "坐下辰土是印，时上丁火是官，名分与靠山都在自家屋里，底子不薄。" },
    outsideZh: { basisZh: "年 癸亥 · 月 乙卯", textZh: "年上一泓水是才气，月上一片林是财，都长在外面，要伸手才拿得到。" },
    flows: [
      { nameZh: "家里取家里", basisZh: "辰土生金", textZh: "自家的底子最实，不必外求，守得住就有。" },
      { nameZh: "家外合进来", basisZh: "乙庚合", textZh: "外面的财主动来合，是合作与客户带来的钱。" },
      { nameZh: "家外生家里", basisZh: "卯木生丁火", textZh: "外面的财转成家里的名分，进一步要先付出。" },
      { nameZh: "家里被牵走", basisZh: "亥卯半合", textZh: "时上的水被外面的木牵走，精力容易分散到别人的事上。" },
    ],
    summaryZh: "一句总纲：家里有官有印，家外有财有才；靠合取财，靠印护身，护住身子才接得住名分。",
  },
  cross: {
    years: [2027, 2028, 2029, 2030, 2031],
    rows: [
      {
        topic: "wealth",
        cells: [
          { year: 2027, level: "steady", tagZh: "平守" },
          { year: 2028, level: "strong", tagZh: "最旺" },
          { year: 2029, level: "weak", tagZh: "收窄" },
          { year: 2030, level: "caution", tagZh: "防耗" },
          { year: 2031, level: "strong", tagZh: "回升" },
        ],
      },
      {
        topic: "career",
        cells: [
          { year: 2027, level: "strong", tagZh: "可报" },
          { year: 2028, level: "steady", tagZh: "稳住" },
          { year: 2029, level: "caution", tagZh: "大动" },
          { year: 2030, level: "weak", tagZh: "蓄力" },
          { year: 2031, level: "strong", tagZh: "起点" },
        ],
      },
      {
        topic: "health",
        cells: [
          { year: 2027, level: "caution", tagZh: "火旺" },
          { year: 2028, level: "steady", tagZh: "平" },
          { year: 2029, level: "weak", tagZh: "留意" },
          { year: 2030, level: "caution", tagZh: "复查" },
          { year: 2031, level: "steady", tagZh: "转好" },
        ],
      },
    ],
    highlights: [
      { labelZh: "最好的财年", titleZh: "二〇二八 · 戊申", textZh: "申金帮身，财来身担得住，合作与回款最顺。" },
      { labelZh: "最动的一年", titleZh: "二〇二九 · 己酉", textZh: "酉冲卯，位置与部门都可能换，顺着走，不硬顶。" },
      { labelZh: "真正的起点", titleZh: "二〇三一 · 辛亥", textZh: "亥水到，金得润，财与位一起回暖。" },
    ],
    closingZh: "这几年的功课，是先把身子护住，再一年一步把财接稳。",
  },
};

const WEALTH: BaziTopicSection = {
  topic: "wealth",
  verdictZh: "财不难来，难在身担得住。",
  overviewZh: "卯木当令、乙庚相合，财是主动来找的；但火旺金软，财一多就累身。所以这几年看财，先看身子撑不撑得住，再看进项。",
  years: [
    { year: 2027, ganzhi: "丁未", textZh: "火土当头，进项平稳，开销偏多，宜守。" },
    { year: 2028, ganzhi: "戊申", textZh: "申金帮身，是这几年最实的财年，合作与回款最顺。" },
    { year: 2029, ganzhi: "己酉", textZh: "酉冲卯，财源换手，进项收窄，不宜开新摊子。" },
    { year: 2030, ganzhi: "庚戌", textZh: "比肩争财，最防借出与担保。" },
    { year: 2031, ganzhi: "辛亥", textZh: "水到金清，本钱回来，可谋可动。" },
  ],
  yearScores: [
    { year: 2027, ganzhi: "丁未", score: 58, level: "steady", tagZh: "平守" },
    { year: 2028, ganzhi: "戊申", score: 90, level: "strong", tagZh: "最好" },
    { year: 2029, ganzhi: "己酉", score: 46, level: "weak", tagZh: "收窄" },
    { year: 2030, ganzhi: "庚戌", score: 34, level: "caution", tagZh: "防耗" },
    { year: 2031, ganzhi: "辛亥", score: 76, level: "strong", tagZh: "回升" },
  ],
  months: [
    ...months(2027, [
      ["steady", "开年稳，先收不先支"],
      ["weak", "人情开销多，少应酬"],
      ["strong", "辰土护金，谈合作最好的一个月", true],
      ["caution", "火起，宜静不宜动"],
      ["caution", "火最旺，守住现金"],
      ["steady", "家中有支出，量入为出"],
      ["strong", "申金到，回款落袋", true],
      ["steady", "进项平，缓收"],
      ["weak", "追加支出，别硬撑"],
      ["strong", "亥水到，可收一笔，宜结算", true],
      ["steady", "平"],
      ["steady", "平，年底对账"],
    ]),
    ...months(2028, [
      ["steady", "开年定盘，先算清家底"],
      ["weak", "合作有拉扯，勿被说动"],
      ["strong", "可收一笔，全年开局最好", true],
      ["caution", "火旺耗财，宜静"],
      ["caution", "压力重，勿投资、勿担保", true],
      ["steady", "量入为出"],
      ["strong", "全年最旺，合作与回款最顺", true],
      ["strong", "财旺有外财"],
      ["weak", "收位为上"],
      ["strong", "气顺，可收一笔"],
      ["steady", "平"],
      ["steady", "平"],
    ]),
  ],
  windows: [
    { labelZh: "可收的口", whenZh: "4/5–5/4　丙辰", textZh: "湿土护金，是这一年最能落袋的月，该结的账都放这里。" },
    { labelZh: "要守的口", whenZh: "6/6–7/6　戊午", textZh: "火最旺，不投资、不担保、不做大决定。" },
    { labelZh: "最旺的口", whenZh: "8/8–9/7　庚申", textZh: "比肩帮身，合作与回款最顺，可以放手谈。" },
  ],
  warnings: [
    {
      topic: "wealth",
      areaZh: "借出与担保",
      periodZh: "2030 年，尤其农历九、十月前后",
      textZh: "比肩争财之年，熟人开口借钱或请你作保的事会变多，借出去的钱回来得慢。",
      preventionZh: "大额不借、不作保；确需帮忙就给一个拿得起放得下的数，写清楚。",
    },
  ],
};

const CAREER: BaziTopicSection = {
  topic: "career",
  verdictZh: "位子有，压力也跟着来；顺着走比硬顶强。",
  overviewZh: "丁火制金，名分从压力里来。午运把官星抬起，这十年位置往上走，但每一步都要先扛事。",
  years: [
    { year: 2027, ganzhi: "丁未", textZh: "官星透出，可报可谈，是名分最好谈的一年。" },
    { year: 2028, ganzhi: "戊申", textZh: "印星到，稳住，适合补资历、拿证书。" },
    { year: 2029, ganzhi: "己酉", textZh: "酉冲卯，位置与部门都会动，顺着走。" },
    { year: 2030, ganzhi: "庚戌", textZh: "蓄力的一年，少表态，多做事。" },
    { year: 2031, ganzhi: "辛亥", textZh: "新一步的起点，可以主动争取。" },
  ],
  yearScores: [
    { year: 2027, ganzhi: "丁未", score: 84, level: "strong", tagZh: "可报" },
    { year: 2028, ganzhi: "戊申", score: 62, level: "steady", tagZh: "稳住" },
    { year: 2029, ganzhi: "己酉", score: 40, level: "caution", tagZh: "大动" },
    { year: 2030, ganzhi: "庚戌", score: 48, level: "weak", tagZh: "蓄力" },
    { year: 2031, ganzhi: "辛亥", score: 80, level: "strong", tagZh: "起点" },
  ],
  timingPoints: [
    {
      year: 2027,
      whenZh: "甲辰月庚日",
      monthRangeZh: "4/5–5/4",
      datesZh: ["4/10", "4/20", "4/30"],
      eventZh: "名分落定：报批、谈话或任命可能在这几天有结果。",
      reasonZh: "辰土护身、庚日比肩到位，官来有身可担。",
      likelihood: "most",
    },
    {
      year: 2027,
      whenZh: "戊申月",
      monthRangeZh: "8/8–9/7",
      datesZh: [],
      eventZh: "有人举荐，可能多一份兼管的事。",
      reasonZh: "申金帮身，印星透出，贵人来得顺。",
      likelihood: "possible",
    },
    {
      year: 2029,
      whenZh: "癸酉月辛日",
      monthRangeZh: "9/8–10/7",
      datesZh: ["9/9", "9/14", "9/19", "9/24", "9/29", "10/4", "10/7"],
      eventZh: "部门调整或换岗，位置跟着动。",
      reasonZh: "酉冲卯，月令财星被冲开，财官之位同时松动。",
      likelihood: "most",
    },
  ],
  windows: [
    { labelZh: "最好的窗口", whenZh: "2027 · 4/5–5/4　甲辰", textZh: "名分最好谈的月，材料、谈话、报批都放这里。" },
    { labelZh: "最大的动点", whenZh: "2029 · 9/8–10/7　癸酉", textZh: "地点、部门、岗位都会动，顺着走，不顶着来。" },
  ],
  warnings: [
    {
      topic: "career",
      areaZh: "岗位变动",
      periodZh: "2029 年下半年",
      textZh: "部门调整或换岗的可能偏大，期间容易因为急着表态被动。",
      preventionZh: "先摸清新安排再说话；手上的事做完交接清楚，不在气头上做决定。",
    },
  ],
};

const HEALTH: BaziTopicSection = {
  topic: "health",
  verdictZh: "不是哪一年突然出事，是火旺的年月要提前养。",
  overviewZh: "火多金熔，身上最怕的是熬夜与上火。夏季与火旺的年份，心、血压、睡眠都要提前照看。",
  years: [
    { year: 2027, ganzhi: "丁未", textZh: "火土当头，夏季最要紧。" },
    { year: 2028, ganzhi: "戊申", textZh: "平，照常体检即可。" },
    { year: 2029, ganzhi: "己酉", textZh: "换季时留意呼吸道。" },
    { year: 2030, ganzhi: "庚戌", textZh: "戌为火库，旧事复查一次。" },
    { year: 2031, ganzhi: "辛亥", textZh: "水到，转好。" },
  ],
  months: months(2027, [
    ["steady", "开年体检一次", true],
    ["steady", "平"],
    ["weak", "换季留意"],
    ["caution", "火起：血压、睡眠", true],
    ["caution", "火最旺，别熬夜", true],
    ["caution", "未土燥，旧事复查"],
    ["steady", "平"],
    ["steady", "平"],
    ["weak", "入秋补养"],
    ["strong", "水到，转好"],
    ["steady", "平"],
    ["steady", "平"],
  ]),
  warnings: [
    {
      topic: "health",
      areaZh: "心血管与睡眠",
      periodZh: "2027 年五至七月",
      textZh: "火旺的几个月，熬夜与情绪起伏容易让血压、睡眠先出状况。",
      preventionZh: "四月前做一次全面体检；夏天别顶着日头干活，晚上十一点前睡。以上为传统文化参考，身体以正规医疗检查为准。",
    },
  ],
  adminOnlyZh: ["演示：这里是只在站长结果里出现的补充说明。", "演示：第二条，换行保留。"],
};

export const DEMO_SECTIONS: BaziTopicSection[] = [WEALTH, CAREER, HEALTH];
