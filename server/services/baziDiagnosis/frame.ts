/**
 * 报告框架（封面、配色、先看这个局、旺点、贵点、做功、家里家外）与多线合看的成文：提示词全文、输入、校验、代码回填。
 *
 * 代码回填（事实不交给模型写）：封面眉题与命造 / 现运 / 范围三行、配色模板号（<五行英文>-default；命主手选封面色调时按手选五行）、
 * 多线合看的格子（取各勾选项 yearScores 的档位与标签，保证与各节一致）。象意图 imageUrl 由另一模块生成后补。
 */
import { z } from "zod";
import type { BaziChart, YearContext } from "../../../shared/bazi";
import {
  BAZI_SPAN_LABEL_ZH,
  baziDawnOnlyCover,
  BAZI_TOPIC_LABEL_ZH,
  type BaziChartSummary,
  type BaziCoverPalette,
  type BaziCoverStyle,
  type BaziCrossMatrix,
  type BaziKeyCard,
  type BaziPointCards,
  type BaziElementZh,
  type BaziReportFrame,
  type BaziReportPalette,
  type BaziReportTableRow,
  type BaziSpan,
  type BaziTopic,
  type BaziTopicSection,
} from "../../../shared/baziDiagnosis";
import type { BaziRuleHit } from "../../../shared/baziRules/types";
import { BAZI_INSIDE_PILLARS, BAZI_LEVEL_LABEL_ZH, BAZI_OUTSIDE_PILLARS, BAZI_STYLE_GUIDE_ZH, baziDefaultTemplateId } from "./constants";
import { yearsRangeZh } from "./hits";
import { hitViewsFor, luckHalfZhOf } from "./prompts";
import { activeLuckOf, type LuckPeriodBrief } from "./input";
import { assertCleanText, assertKnownRelations, cleanRelationText } from "./validate";
import { BAZI_MARK_RULE_ZH, normalizeWording, sanitizeMarks, stripMarks } from "./marks";
import { SOURCE_GUARD_INSTRUCTIONS_ZH, SOURCE_GUARD_SHAPE_ZH, acceptSourceGuard, sourceGuardOutputSchema, withOriginUse, sourceGuardPayload, sourceGuardRowsOf, type SourceGuardRow } from "./sourceGuard";
import { gainToolLinesZh, gainToolsFactsOf } from "./workingChecks";
import { buildNatalStructure, buildRelationIndex, natalForWriter, natalStructureLinesZh, type RelationIndex } from "./structure";
import { branchForceBars, elementPlacements, houseCounts, missingElements } from "../../../shared/baziReportCharts";
import { BRANCH_ELEMENT, STEM_ELEMENT, controls, type Branch, type Stem } from "../../../shared/bazi/constants";
import { analyzeYinYang, yinYangPlainZh } from "../../../shared/baziRules/predicates";
import { VIRTUAL_FILL_NOTE_ZH, fillCarrierHurtBy, fillVirtualBlockedBy, findNobleGuardians, guardOfStem, guardianHurtsInYear, natalCombineAffections, yinFoodOf, type TimingOptions } from "../../../shared/bazi";

const PILLAR_ZH = { year: "年柱", month: "月柱", day: "日柱", hour: "时柱" } as const;
const ELEMENTS: BaziElementZh[] = ["木", "火", "土", "金", "水"];

const FRAME_RULES = `【硬规矩】
A. 你是「命理细断」报告的撰稿人，不是断命的人。只能依据输入里的盘面事实（chart：四柱、十神、藏干、纳音、原局关系、五行计数、大运；natalStructure：原局结构表，已把天干合冲克、地支六合三合半合拱、暗合、自合、刑冲穿破、禄刃、墓库开闭逐条列好，标明家里家外、是否隔位、是否生效）与命中结论（backgroundHits、topicDigest）成文；提到任何干支关系（合、冲、刑、穿、破、暗合、自合、拱、克）都必须是 natalStructure 或 chart.years 岁运里列出的，写法照它（如「巳申合」「子巳暗合」），不得自己推出表里没有的关系；不得写三会、半会（见成文口径第 9 条）；地支相穿：子未、申亥两组写「穿（害）」（如「子未穿（害）」「申亥穿（害）」，同一段第一次出现带括号即可，之后可只写「穿」）；丑午、酉戌、卯辰、寅巳只写「穿」，不写「害」。表里标「原局不作用」「条件待判」的，不要当成已经起作用来写；不得引入输入之外的断语、吉凶判断或民俗说法，不得自行推算。一步大运分前后五年：提到大运时按 chart.years[].luckHalfZh 说清是这步运的前五年还是后五年，没有这个字段就只说这步大运。
B. 没有依据的就少写或不写：表格可以只有一两行甚至为空数组，不要为凑数编内容。
C. 每一行 / 每一张卡的 basisZh 必须落在盘面上的具体字（如「月柱甲寅 · 食神」「日支戌 · 财库」），引用了命中结论的在 hitIds 填 id（只能取输入里出现过的 id），否则写空数组。
D. 不出现任何人名、机构名、软件、技术或工具名词；不写「规则」「命中」「系统」「数据」这类字眼。
E. 不写治疗方案、药名、化解仪式、法事、符咒，不做违法犯罪定性；涉及化解的地方只写「化解法另详析」，不写具体化解内容。应期与提示只写服务期内（输入 spanYears 这几年）的年份，服务期外的不另写。
F. 只输出一个严格 JSON 对象，不要 markdown，不要多余文字。

${BAZI_STYLE_GUIDE_ZH}

${BAZI_MARK_RULE_ZH}
报告框架里可以用记号的只有这些正文字段：表格与取象卡的 textZh、imagery.leadZh、keyLineZh、pointsSummaryZh、各 summaryZh、动作表的 doZh / gainZh / flawZh、details 的 gainLossZh / flawZh、elementNotes 的 textZh、sourceGuard 的 leadZh / meaningZh / closingZh；带 keyZh 的小卡（pointCards、insights）和 insideOutside.leadZh 已有底色标注，不再用记号。
表格的 textZh 一两句就够，像懂行的人指着盘面跟人说话；术语（如「食神」「库」）出现时顺手用一句白话说明它在生活里指什么。`;

/** 报告框架指令（系统提示）。框架对任何人都不含站长专属内容。 */
export function buildFrameInstructions(): string {
  return `你要为一份八字「命理细断」报告撰写报告框架（封面、配色、取象、旺点、贵点、做功、家里家外）。
${FRAME_RULES}

【各字段写法】
1. cover：titleZh 封面标题，六到七个汉字，先写日主与坐下（如甲木坐寅、丁火坐酉），再接点出这盘得财或得势之处的吉祥三字（如禄当家、家生财），整句如「甲木坐寅禄当家」「丁火坐酉家生财」；不写凶字；subtitleZh 副题，写这盘的结构要点，不与标题重复（如「子巳暗合 · 财官两得」，≤12 字）；taglineZh 提要，两三个短语用「·」分隔（≤30 字）；couplet 对联配合标题：upperZh 上联扣标题里得财或得势那一处的结构（如标题「甲木坐寅禄当家」→ 上联「坐下逢寅，禄在家中根自稳」），lowerZh 下联对仗、写盘里另一个关键结构（如「时头透丙，火通门外路方开」）；两联字数相同（各 5–11 字），可用「，」分成四字加七字；horizontalZh 横批四字；不写凶字、不写吉凶断语。
2. palette：主色取承载、辅色取贵点（站长 2026-12-05）。element＝这张盘靠什么承载财官（承载财官的那一方五行，木 / 火 / 土 / 金 / 水 之一）；accentElement＝贵点那个字的五行（贵点只取 chart.loneChar 给出的阴阳失衡孤字），chart.loneChar 写「无」、或贵点与承载同五行时不给。不按「缺什么补什么」取色。reasonZh 一句话说明承载在哪、贵点在哪（依据 chart.elementCounts 与命中结论，不编）。
3. imagery「先看这个局」：leadZh 一两句引子，直接把这张盘画成一幅画讲给人听；cards 三到五张取象卡，每张 nameZh 象名（如「一棵树」「一间库房」），basisZh 对应的字与十神，textZh 用大白话说这个象在生活里指什么；keyLineZh 一句总纲，干脆点。输入里有 coverLightZh 时（命主年轻），这幅画的时辰一律取朝阳、晨光、清晨，leadZh、cards、keyLineZh 都不写夕阳、落日、黄昏、暮色、晚霞、残阳这类景；没有 coverLightZh 不限。
4. 旺点 · 贵点：
   - strongPoints 旺点表（全局成势之物）：每行 nameZh 写五行（如「金」「水」，可两字如「金水」），basisZh 写落在哪里（哪几柱哪几个字，如「日支酉、时柱申」，或成势的关系如「巳酉半合」），textZh 说这股势在生活里指什么；
   - noblePoints 贵点表（层次由此而定）：贵点只取阴阳失衡、我家独有的孤字，照 chart.loneChar 写——nameZh 写「决定能走多高的那个关键」（对客户不写「孤字」），basisZh 写那个字的位置与干支，再照 chart.loneChar 按五行说一句（如「时支子 · 只有子一个水」），textZh 说这个字有多旺就决定这张盘能走多高、它的毛病在哪；chart.loneChar 写「无」时 noblePoints 给空数组。自合、相合、伤官配印、禄刃都不是贵点，不得拿来凑数（它们写在做功与结构里）；
   - pointsSummaryZh：一两句，说这张盘的层次由什么定、卡在哪里。
   - pointCards 页首三卡（大白话，每张 titleZh 一句短标题 ≤14 字、textZh 两三句 ≤160 字、keyZh 是 textZh 里最要紧的一句原文，会加底色标注；写不出就省略 keyZh）：
     carrier「承载：你的本钱」——日主靠什么立得住、本钱放在家里还是家外（如「饭碗在月支巳」）；
     strong「旺点：力气最大的位置」——落到地支位置（月支、时支是两大旺位，见 chart.branchForce），说这两处放的是什么、彼此有没有关系；
     noble「贵点：决定能走多高」——只落到 chart.loneChar 那个孤字，说它怎么抬高层次，也说它的毛病（如没有根、被冲、被穿）；chart.loneChar 写「无」时，写这张盘阴阳不偏、层次不靠单独一个字定，不另编贵点；对客户不写「孤字」两个字。
   - 合不论化：自合、天干五合都只写「谁合谁」和情意，不写化出什么五行，不写「化水」「化出财」这类话，也不拿相合去说某一行「不缺」。chart.combineAffections 不为空时（原局的自合、天干五合，已按十神写成「印合伤官，合则有情」这样的说法），照它写；自合只论天干得到、合住坐下的那个字：带「天干直接得到」说明的（坐下藏的是财、官），照 gainTools 写成轻松得财官，不写成化出来的；带「只讲贵气」说明的（印与食伤同柱自合，坐下藏的不是财官），只写学问、谈吐、名声这一面的贵气，不当作财路，不写「自合得财」。
   - elementNotes 五行各落在哪：对 chart.elementPlacements 里的五个五行各写一行 {element, textZh}，textZh 一两句说这一行在这盘上做什么（落在家里还是家外、跟谁有关系）。只按字面的字算（天干、地支本气、地支所藏）：字面个数 count 为 0 的（即在 chart.missingElements 里）才写缺它对财、官、婚缘等有什么影响，只写倾向，不写死；不得拿自合、天干五合说这一行「合出来了」「不算缺」。
5. workings「做功 · 得财官的方式」——这一节好坏都写：每个动作既写得到什么，也写毛病在哪。
   - insights 做功四段（一般人看不出来的四件事）：三到四条，每条 titleZh 小标题（≤14 字，如「子巳暗合在做什么」「饭碗放在谁家」「家里的钱怎么来」「名分怎么合来」），textZh 三五句大白话（≤260 字），先说这条结构让你得到什么，再说它的毛病（被冲、被穿、被合走、没有根、在家外要靠人……），keyZh 取 textZh 里最要紧的一句原文；
   - actions 动作一览（会画成路线图并列成动作表），每行：actionZh 动作（合 / 生 / 坐 / 冲 / 穿 / 刑 / 墓 / 克 之一；相合不写成「化」），comboZh 组合（natalStructure 里的关系或某柱坐下的字，如「丁壬合」「日坐酉」）；「生」的 comboZh 写成「甲生丙」这样前后两个字（生的在前、被生的在后，如「戊生申」「申生壬」），按做功的先后顺序排，路线图会照这个顺序编号画箭头；「克」只写两字之间确实相克、中间没有相生的字通过去的（天干一路相生的不写克），comboZh 也写成「X克Y」，这条路得不到东西的要在 flawZh 写明「此路不得」及原因；doZh 我做什么（一句），gainZh 得什么（财、官、印、名声、房产等，一句），flawZh 毛病在哪（一句；被冲、被穿、被合走、隔位不作用、要分利等，确实没有就写「无明显毛病」）；
   - details 逐条细看，每行：nameZh 名目，comboZh 组合，gainLossZh 得失（得到什么、付出什么），flawZh 病处（被冲、被穿、被合走、隔位不作用等，没有就写「无明显病处」）；
   - 伤官配印 / 枭神夺食：chart.yinFood 不为空时（印合或印制食伤，函数已按食伤在局中的作用判好），写做功（insights、actions）时要点明是「伤官配印」还是「枭神夺食」，照 chart.yinFood 的判定写，不自己改判；标「待判」的只说要看岁运。伤官配印不当贵点（贵点只取孤字）；写它时顺带写心性：锋芒转成谈吐、文化，人端正有分寸，适合靠口才、技术吃饭。枭神夺食写清它夺的是正在生财的那一路，好处被截。印与食伤是相合（自合或天干五合）的，两面都写：好的一面，才华被文凭、规矩管着，用在正路上；要留意的一面，才华被压一下，说话留余地——不写「印被合走」。
   - 虚透：chart.virtualStems 不为空时（原局没有根、虚透的天干），写到这个字时旁边注明「等大运或流年填实」，并照它写出本报告年份里哪一年填实；列在「见根但同年承载受伤、填不实」的年份照写填不实；写「没有填实的年份」的不自己推年份。虚透不是空亡，不写落空。
   - 护神（源头）：chart.guardians 不为空时（贵点组旁边生它、护住它的那个天干，称「护神（源头）」，生它的字叫源头），行文一律写「护神（源头）」；写贵点时点出源头（生它的字）与护卫（它生出来、能制克来伤它之字的字，如丙的护卫是戊己）各是谁（照 chart.guardians 的「源头」「护卫」写），护卫透在原局天干的，来克也被挡住、只写轻微；在 insights 或 noblePoints / pointCards.noble 里点出护神（源头）是谁、护的是哪个贵点，以及时段内哪一年（哪步运）哪个天干来克它（受伤：应在贵点所主的财、感情或事业上）或合它（可能受伤，力量轻），只照 chart.guardians 写，不自己推年份；
   - summaryZh 一句话收住这一盘怎么做功；chart.missingElements 不为空（原局某五行一个都没有，含藏干，只按字面的字算）时，在 details 或 summaryZh 里点出缺什么、对财、官、婚缘等有什么影响，只写倾向，不写死。
6. insideOutside「家里 · 家外」：leadZh 页首一句引子（≤90 字，如「家里是自己手上的，随时拿得到；家外是外面别人的，要看人家脸色。一句话：钱在家里，名分、靠山都在外面」），leadKeyZh 取 leadZh 里最要紧的一句原文；以 ${BAZI_INSIDE_PILLARS.map((p) => PILLAR_ZH[p]).join("、")}为家里，${BAZI_OUTSIDE_PILLARS.map((p) => PILLAR_ZH[p]).join("、")}为家外（输入 insideOutside 已列出对应干支；natalStructure 每条关系也标了在家里还是家外）。insideZh.basisZh 必须写到家里那两柱的干支，outsideZh.basisZh 必须写到家外那两柱的干支；flows 写两边之间怎么牵在一起（三到四条），nameZh 用「家里取家里」「家外合进来」「家外被合住」这类说法（按盘上实际有的写，没有的不写），basisZh 写所凭的关系（取自 natalStructure），textZh 说这条路径意味着什么；summaryZh 一句话收住。
${SOURCE_GUARD_INSTRUCTIONS_ZH}

【输出 JSON 形状】
{"cover":{"titleZh":string,"subtitleZh":string,"taglineZh":string,"couplet":{"upperZh":string,"lowerZh":string,"horizontalZh":string}},"palette":{"element":"木"|"火"|"土"|"金"|"水","accentElement"?:"木"|"火"|"土"|"金"|"水","reasonZh":string,"hitIds":[string]},"imagery":{"leadZh":string,"cards":[{"nameZh":string,"basisZh":string,"textZh":string,"hitIds":[string]}],"keyLineZh":string},"strongPoints":[ROW],"noblePoints":[ROW],"pointsSummaryZh":string,"pointCards":{"carrier":CARD,"strong":CARD,"noble":CARD},"elementNotes":[{"element":"木"|"火"|"土"|"金"|"水","textZh":string}],"workings":{"insights":[CARD],"actions":[{"actionZh":string,"comboZh":string,"doZh":string,"gainZh":string,"flawZh":string}],"details":[{"nameZh":string,"comboZh":string,"gainLossZh":string,"flawZh":string}],"summaryZh":string},"insideOutside":{"leadZh":string,"leadKeyZh":string,"insideZh":{"basisZh":string,"textZh":string},"outsideZh":{"basisZh":string,"textZh":string},"flows":[ROW],"summaryZh":string}${SOURCE_GUARD_SHAPE_ZH}}
其中 ROW = {"nameZh":string,"basisZh":string,"textZh":string,"hitIds":[string]}，CARD = {"titleZh":string,"textZh":string,"keyZh":string}`;
}

/** 多线合看指令：只写三张重点卡与结语；格子由服务端按各项年度档位回填。 */
export function buildCrossInstructions(): string {
  return `你要为一份八字「命理细断」报告撰写「多线合看」：把几项（topics）放在同一组年份上对照看。
${FRAME_RULES}

【写法】
1. 只依据输入 topics 里各项的 verdictZh、yearScores（level 档位、tagZh 标签）、warnings 摘要与 timingPoints（可能事件应期，只是可能有动静的时段，可能没有）成文，不得新增断语；提到具体月日时只能照 timingPoints 的 whenZh 写，不得自己推月日；说到这些时段只用「可能」「留意」的口气，不分高低档，不写「较」「最可能」，也不写「一定」「必然」「精确」这类保证性的词。
2. highlights：一到三张重点卡（如「最好的财年」「最动的一年」「真正的起点」），labelZh 卡名（≤8 字），titleZh 落到具体年份（如「2027 丁未」），textZh 一两句说清为什么（≤120 字，必须与输入的档位一致）。没有足够依据就少写。
3. closingZh：结语（60–200 字，两三句），说这几条线放在一起看该怎么安排，直接给做法，不要客套、不要祝福语。

【输出 JSON 形状】
{"highlights":[{"labelZh":string,"titleZh":string,"textZh":string}],"closingZh":string}`;
}

function pillarFacts(chart: BaziChart) {
  return chart.pillarNames.map((n) => {
    const p = chart.pillars[n];
    return { name: PILLAR_ZH[n], ganzhi: p.ganzhi, stemTenGod: p.stemTenGod, nayin: p.nayin, hiddenStems: p.hiddenStems.map((h) => ({ stem: h.stem, tenGod: h.tenGod, role: h.role })) };
  });
}

/** 四柱天干 + 地支本气的五行计数（盘面事实，供配色取五行参考）。 */
export function elementCounts(chart: BaziChart): Record<BaziElementZh, number> {
  const out = Object.fromEntries(ELEMENTS.map((e) => [e, 0])) as Record<BaziElementZh, number>;
  for (const n of chart.pillarNames) {
    out[chart.pillars[n].stemElement as BaziElementZh] += 1;
    out[chart.pillars[n].branchElement as BaziElementZh] += 1;
  }
  return out;
}

/** 封面象意图是否只画清晨景：按出生日期与报告起始年（时段第一年）算周岁；没有年份时不限。 */
export function isDawnOnlyCover(chart: BaziChart, years: readonly { year: number }[]): boolean {
  const first = years[0]?.year;
  return first !== undefined && baziDawnOnlyCover(chart.input.gregorian, first);
}

/** 护神一览（成文用）：「月干庚护住年干壬（…）；时段内：2026 流年丙克（受伤）……」 */
export function guardiansZh(chart: BaziChart, years: readonly number[], timing: TimingOptions = {}): string[] {
  try {
    const gs = findNobleGuardians(chart);
    return gs.map((g) => {
      const hs = years.length ? years.flatMap((y) => guardianHurtsInYear(chart, [g], y, timing)) : [];
      const when = hs.map((h) => `${h.year} ${h.layer === "luck" ? "大运" : "流年"}${h.ganzhi}的${h.stem}${h.severity === "hurt" ? "克它（受伤）" : h.severity === "mild" ? `克它（${h.guardZh}是护卫，挡住，轻微）` : `合它（可能受伤${h.combineWeak ? "，力量轻" : ""}）`}`);
      const natal = (["year", "month", "day", "hour"] as const).map((p) => ({ position: p, stem: chart.pillars[p].stem as Stem, branch: chart.pillars[p].branch as Branch }));
      const guardOfSource = guardOfStem(natal, { position: g.guardian.position, stem: g.guardian.stem }, [g.protected.position]);
      const guardOfNoble = guardOfStem(natal, { position: g.protected.position, stem: g.protected.stem });
      return `${g.labelZh}；源头：${g.guardian.stem}，护卫：${[guardOfSource ? `${g.guardian.stem}的护卫${guardOfSource}` : "", guardOfNoble ? `${g.protected.stem}的护卫${guardOfNoble}` : ""].filter(Boolean).join("、") || "原局天干不见"}${g.rooted ? "；护神（源头）本柱有根" : ""}${when.length ? `；时段内：${when.join("、")}` : "；时段内没有运年来伤它"}`;
    });
  } catch {
    return [];
  }
}

/** 四柱干支（图表与路线图用） */
export function pillarsOf(chart: Pick<BaziChart, "pillars">): { year: string; month: string; day: string; hour: string } {
  return { year: chart.pillars.year.ganzhi, month: chart.pillars.month.ganzhi, day: chart.pillars.day.ganzhi, hour: chart.pillars.hour.ganzhi };
}

export type FramePayload = ReturnType<typeof buildFramePayload>;

const FRAME_POS_ZH: Record<string, string> = { year: "年", month: "月", day: "日", hour: "时", luck: "大运", annual: "流年" };

/**
 * 贵点孤字（站长裁定：贵点是阴阳失衡、我家独有的孤字）。客户版白话按五行说（站长 2026-12-10）：
 * 「时支子：不计日主，只有子一个水，其余六字都是木、火」；没有写「无（……）」。
 */
export function loneCharZh(chart: BaziChart): string {
  try {
    const a = analyzeYinYang(chart);
    if (a.state === "lone" && a.lone) {
      return `${FRAME_POS_ZH[a.lone.position]}${a.lone.kind === "stem" ? "干" : "支"}${a.lone.char}：不计日主，${yinYangPlainZh(a)}`;
    }
    if (a.state === "pure") return `无（不计日主，${yinYangPlainZh(a)}；层次不靠单独一个字定）`;
    if (a.state === "unknown") return "无（阴阳判不清，不定这一处）";
    return "无（阴阳不偏，层次不靠单独一个字定）";
  } catch {
    return "无（阴阳判不清，不定这一处）";
  }
}

/** 原局虚透的天干与本报告年份里的填实之年（没有虚透的不给字段） */
export function virtualStemsPayload(chart: BaziChart, years: readonly YearContext[]): { virtualStems?: string[] } {
  const list = (chart.natal.virtualStems ?? []).filter((v) => v.status === "virtual" && ["year", "month", "day", "hour"].indexOf(String(v.position)) >= 0);
  if (!list.length) return {};
  return {
    virtualStems: list.map((v) => {
      const fills: string[] = [];
      const unfilled: string[] = [];
      for (const y of years) {
        for (const f of y.fillVirtual ?? []) {
          // 填实要过三关：来的字被原局冲、穿、合住的不算（第一关）；同年承载被冲穿刑坏的，见根而填不实（第三关）
          if (f.type !== "fill" || f.stemPosition !== v.position || fillVirtualBlockedBy(f, y)) continue;
          const hurt = fillCarrierHurtBy(chart, y);
          const t = hurt
            ? `${y.year}年${y.annual.ganzhi}（${FRAME_POS_ZH[String(f.by.position)] ?? f.by.position}支${f.by.char}见根，但${hurt}）`
            : `${y.year}年${y.annual.ganzhi}（${FRAME_POS_ZH[String(f.by.position)] ?? f.by.position}支${f.by.char}，${f.via === "lu" ? "得禄" : "得实根"}）`;
          const bucket = hurt ? unfilled : fills;
          if (bucket.indexOf(t) < 0) bucket.push(t);
        }
      }
      const head = `${FRAME_POS_ZH[String(v.position)]}干${v.stem}：虚透（${VIRTUAL_FILL_NOTE_ZH}）`;
      const parts = [
        fills.length ? `本报告年份里填实：${fills.join("、")}` : "本报告年份里没有填实的年份",
        ...(unfilled.length ? [`见根但同年承载受伤、填不实：${unfilled.join("、")}`] : []),
      ];
      return `${head}；${parts.join("；")}`;
    }),
  };
}

export function buildFramePayload(args: {
  gender: "male" | "female";
  span: BaziSpan;
  topics: readonly BaziTopic[];
  chart: BaziChart;
  summary: BaziChartSummary;
  years: YearContext[];
  background: readonly BaziRuleHit[];
  byTopic: ReadonlyMap<BaziTopic, BaziRuleHit[]>;
  /** 各年这步运的前五年 / 后五年（luckPeriodsOf；缺省不给） */
  luckPeriods?: ReadonlyMap<number, LuckPeriodBrief>;
  /** 应期选项（与合成层同一份；护神受伤按它取大运当令的一半） */
  timing?: TimingOptions;
  /** 源头 · 护卫四行（缺省取引擎 sourceGuardOf；测试可注入） */
  sourceGuardRows?: readonly SourceGuardRow[];
}) {
  const visible = (hs: readonly BaziRuleHit[]) => hitViewsFor(hs, args.years).filter((h) => h.sensitivity !== "adminOnly");
  const brief = (h: ReturnType<typeof hitViewsFor>[number]) => ({ id: h.id, periodZh: h.years === null ? "原局" : yearsRangeZh(h.years), conclusionZh: h.conclusionZh, evidenceZh: h.evidenceZh });
  const side = (names: readonly ("year" | "month" | "day" | "hour")[]) => names.map((n) => ({ name: PILLAR_ZH[n], ganzhi: args.chart.pillars[n].ganzhi }));
  const natalStructure = buildNatalStructure(args.chart);
  const affections = natalCombineAffections(args.chart).map((a) => `${a.labelZh}${a.noteZh ? `；${a.noteZh}` : ""}`);
  const guardians = guardiansZh(args.chart, args.years.map((y) => y.year), args.timing);
  const sourceGuard = sourceGuardPayload(args.sourceGuardRows ?? sourceGuardRowsOf(args.chart));
  const gainTools = gainToolLinesZh(gainToolsFactsOf(args.chart));
  return {
    task: "撰写命理细断报告的报告框架，只输出 JSON",
    gender: args.gender === "male" ? "男命" : "女命",
    spanLabelZh: BAZI_SPAN_LABEL_ZH[args.span],
    spanYears: args.years.map((y) => y.year),
    topicLabelsZh: args.topics.map((t) => BAZI_TOPIC_LABEL_ZH[t]),
    chart: {
      pillars: pillarFacts(args.chart),
      dayMaster: `${args.chart.dayMaster.stem}${args.chart.dayMaster.element}`,
      // 同方一类不下发（1.10.2 起口径调整）
      natal: natalForWriter(args.chart.natal),
      // 原局结构表（函数生成，逐条列全；正文提到的关系只能取自这里或岁运）
      natalStructure: natalStructureLinesZh(natalStructure),
      elementCounts: elementCounts(args.chart),
      // 五行各落在哪（含藏干；count 为字面个数）与原局缺的五行（字面一个都没有才算缺；合不论化，相合不另计）；
      // 地支位置的力气；家外家里按十神类别的计数（报告图表同一来源）
      elementPlacements: elementPlacements(pillarsOf(args.chart)).map((x) => ({ element: x.element, labelZh: x.labelZh, count: x.count, placesZh: x.placesZh })),
      // 原局的自合、天干五合：只给情意描述（「印合伤官，合则有情」），不给化出的五行
      ...(affections.length ? { combineAffections: affections } : {}),
      // 护神：引擎给了才下发（1.11.0 起贵点只取孤字、自合不当贵点，贵点组恒为空，新单一般没有；接口保留给旧单）
      ...(guardians.length ? { guardians } : {}),
      // 印合 / 印制食伤：伤官配印还是枭神夺食（函数按食伤在局中的作用判，附依据）
      yinFood: yinFoodOf(args.chart).map((c) => c.reasonZh),
      // 贵点：阴阳失衡、我家独有的孤字（站长裁定；引擎实际阴阳分析），没有孤字写「无」
      loneChar: loneCharZh(args.chart),
      // 虚透的天干（站长 2026-12-07：旁边一律注明「等大运或流年填实」，并写何时填实——只列本报告年份里的填实之年）
      ...virtualStemsPayload(args.chart, args.years),
      missingElements: missingElements(pillarsOf(args.chart)),
      // 源头 · 护卫（站长 2026-12-05）：自身、财、官、印各自的出处、源头与护卫，引擎判好（出处按家里 / 外面归边；源头分有、弱、藏、缺；护卫是它生出来的字，在八个字里就算）
      ...(sourceGuard.length ? { sourceGuard } : {}),
      // 得财得官的途径（站长 2026-12-05）：引擎按合 / 生 / 克 / 穿 / 开库逐条判好成不成立、得多少；正文照此写，不得自编
      ...(gainTools.length ? { gainTools } : {}),
      branchForce: branchForceBars(pillarsOf(args.chart)).map((b) => `${b.labelZh} 约 ${b.weight}`),
      houseCounts: houseCounts(pillarsOf(args.chart)).map((h) => ({ side: h.labelZh, counts: h.counts })),
      luckGanzhi: args.summary.luckGanzhi,
      years: args.years.map((y) => ({ year: y.year, ganzhi: y.annual.ganzhi, luckGanzhi: activeLuckOf(y)?.ganzhi ?? null, ...luckHalfZhOf(args.luckPeriods, y.year) })),
    },
    insideOutside: { inside: side(BAZI_INSIDE_PILLARS), outside: side(BAZI_OUTSIDE_PILLARS) },
    // 命主年轻（起始年开年时周岁未满 35）：取象只写清晨景
    ...(isDawnOnlyCover(args.chart, args.years) ? { coverLightZh: "朝阳、晨光、清晨（不写夕阳、落日、黄昏、暮色）" } : {}),
    backgroundHits: visible(args.background).map(brief),
    topicDigest: Array.from(args.byTopic.entries()).map(([t, hs]) => ({ topicLabelZh: BAZI_TOPIC_LABEL_ZH[t], points: visible(hs).map(brief) })),
  };
}

const t = (max: number) => z.string().trim().min(1).max(max);
const ids = z.array(z.string().trim().min(1).max(200)).max(100).default([]);
const row = z.object({ nameZh: t(30), basisZh: t(80), textZh: t(600), hitIds: ids });
const element = z.enum(["木", "火", "土", "金", "水"]);
/** 小卡：keyZh 缺、过长都不判错（展示时对不上原文就不标注） */
const keyCard = z.object({ titleZh: t(24), textZh: t(600), keyZh: z.string().trim().max(200).optional().catch(undefined) });
export const baziFrameOutputSchema = z.object({
  cover: z.object({ titleZh: t(12), subtitleZh: t(16), taglineZh: t(40), couplet: z.object({ upperZh: t(16), lowerZh: t(16), horizontalZh: t(8) }) }),
  palette: z.object({ element, accentElement: element.optional(), reasonZh: t(200), hitIds: ids }),
  imagery: z.object({ leadZh: t(300), cards: z.array(z.object({ nameZh: t(16), basisZh: t(80), textZh: t(600), hitIds: ids })).min(3).max(5), keyLineZh: t(120) }),
  strongPoints: z.array(row).max(8).default([]),
  noblePoints: z.array(row).max(8).default([]),
  pointsSummaryZh: t(300).optional(),
  // 新版三页的文字（缺了或写坏都不让整单失败：.catch 落成 undefined，页面按旧版降级）
  pointCards: z.object({ carrier: keyCard, strong: keyCard, noble: keyCard }).optional().catch(undefined),
  elementNotes: z.array(z.object({ element, textZh: t(400) })).max(5).optional().catch(undefined),
  workings: z.object({
    insights: z.array(keyCard).max(4).optional().catch(undefined),
    rows: z.array(row).max(8).default([]),
    actions: z.array(z.object({ actionZh: t(6), comboZh: t(40), doZh: t(200), gainZh: t(200), flawZh: z.string().trim().max(300).optional().catch(undefined) })).max(10).default([]),
    details: z.array(z.object({ nameZh: t(30), comboZh: t(60), gainLossZh: t(400), flawZh: t(300) })).max(10).default([]),
    summaryZh: t(300),
  }),
  insideOutside: z.object({
    leadZh: z.string().trim().max(200).optional().catch(undefined),
    leadKeyZh: z.string().trim().max(120).optional().catch(undefined),
    insideZh: z.object({ basisZh: t(80), textZh: t(600) }),
    outsideZh: z.object({ basisZh: t(80), textZh: t(600) }),
    flows: z.array(row).max(6).default([]),
    summaryZh: t(300),
  }),
  // 源头 · 护卫：模型只补意义与年份；缺了、写坏都不让整单失败
  sourceGuard: sourceGuardOutputSchema,
});
export const baziCrossOutputSchema = z.object({
  highlights: z.array(z.object({ labelZh: t(12), titleZh: t(30), textZh: t(300) })).min(1).max(3),
  closingZh: t(500),
});

/**
 * 做功组合里写的「X克Y」：两字五行确实相克（取天干五行与地支本气）就不当作要查出处的干支关系（这是五行生克的事实，
 * 关系索引只收天干相克），免得写对了的「子克巳」把整单判写坏。五行对不上的照旧去查。
 */
export function withoutElementalControl(text: string): string {
  const el = (ch: string) => STEM_ELEMENT[ch as Stem] ?? BRANCH_ELEMENT[ch as Branch];
  return text.replace(/([甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥])克([甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥])/g, (m, a: string, b: string) => {
    const ea = el(a);
    const eb = el(b);
    return ea && eb && controls(ea, eb) ? `${a}、${b}` : m;
  });
}

const hanCount = (s: string) => Array.from(s).filter((ch) => /[㐀-鿿]/.test(ch)).length;

function chartChars(chart: BaziChart, years: YearContext[]): Set<string> {
  const out = new Set<string>();
  for (const n of chart.pillarNames) { out.add(chart.pillars[n].stem); out.add(chart.pillars[n].branch); }
  for (const y of years) {
    out.add(y.annual.stem); out.add(y.annual.branch);
    const l = activeLuckOf(y);
    if (l) { out.add(l.stem); out.add(l.branch); }
  }
  return out;
}

function zodReason(error: z.ZodError) {
  return `结构不合要求：${error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "(根)"} ${i.message}`).join("；")}`;
}

function deepStrings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => deepStrings(x, out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (k !== "hitIds") deepStrings(x, out);
  return out;
}

/** 可以带亮点 / 警告记号的正文字段名（其余字段的记号一律剥掉） */
const MARK_FIELDS: readonly string[] = ["textZh", "leadZh", "keyLineZh", "pointsSummaryZh", "summaryZh", "doZh", "gainZh", "flawZh", "gainLossZh"];

/**
 * 成文预处理（校验之前）：统一用词；记号只留在正文字段里——封面、配色、名目、依据、组合、标题、keyZh 里的剥掉，
 * 带 keyZh 的小卡（pointCards、insights）与 insideOutside.leadZh 另有底色标注，也剥掉。sourceGuard 另行处理（acceptSourceGuard）。
 */
export function prepareFrameText<T>(o: T): T {
  const walk = (v: unknown, key: string, plain: boolean): unknown => {
    if (typeof v === "string") {
      if (key === "hitIds" || key === "element" || key === "accentElement") return v;
      const text = normalizeWording(v);
      return plain || MARK_FIELDS.indexOf(key) < 0 ? stripMarks(text) : text;
    }
    if (Array.isArray(v)) return v.map((x) => (key === "hitIds" ? x : walk(x, key, plain || key === "insights")));
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) {
        if (k === "sourceGuard") { out[k] = x; continue; }
        out[k] = walk(x, k, plain || k === "cover" || k === "palette" || k === "pointCards" || (key === "insideOutside" && (k === "leadZh" || k === "leadKeyZh")));
      }
      return out;
    }
    return v;
  };
  return walk(o, "", false) as T;
}

/** 成文收尾：校验时剔掉了句子可能把记号拆散，最后再过一遍——不成对、嵌套的就把那一段的记号剥掉 */
export function settleMarks<T>(o: T): T {
  const walk = (v: unknown, key: string): unknown => {
    if (typeof v === "string") return key === "imageUrl" ? v : sanitizeMarks(v);
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return walk(o, "") as T;
}

/** 报告框架校验 + 代码回填 → BaziReportFrame（不含 cross 与 cover.imageUrl）。 */
export function acceptFrameOutput(raw: unknown, payload: FramePayload, ctx: { chart: BaziChart; years: YearContext[]; summary: BaziChartSummary; span: BaziSpan; topics: readonly BaziTopic[]; relationIndex?: RelationIndex; coverPalette?: BaziCoverPalette; coverStyle?: BaziCoverStyle; sourceGuardRows?: readonly SourceGuardRow[] }): BaziReportFrame {
  const parsed = baziFrameOutputSchema.safeParse(raw);
  if (!parsed.success) throw new Error(zodReason(parsed.error));
  const o = prepareFrameText(parsed.data);
  // 干支关系须有出处：依据栏写错判写坏；说明文字里无出处的句子剔除
  const ri = ctx.relationIndex ?? buildRelationIndex(ctx.chart, ctx.years);
  const basisFields: Array<[string, string]> = [
    ...o.imagery.cards.map((c, i): [string, string] => [`imagery.cards[${i}].basisZh`, c.basisZh]),
    ...o.strongPoints.map((r, i): [string, string] => [`strongPoints[${i}].basisZh`, r.basisZh]),
    ...o.noblePoints.map((r, i): [string, string] => [`noblePoints[${i}].basisZh`, r.basisZh]),
    ...o.workings.rows.map((r, i): [string, string] => [`workings.rows[${i}].basisZh`, r.basisZh]),
    ...o.workings.actions.map((r, i): [string, string] => [`workings.actions[${i}].comboZh`, withoutElementalControl(r.comboZh)]),
    ...o.workings.details.map((r, i): [string, string] => [`workings.details[${i}].comboZh`, withoutElementalControl(r.comboZh)]),
    ...o.insideOutside.flows.map((r, i): [string, string] => [`insideOutside.flows[${i}].basisZh`, r.basisZh]),
    ["insideOutside.insideZh.basisZh", o.insideOutside.insideZh.basisZh],
    ["insideOutside.outsideZh.basisZh", o.insideOutside.outsideZh.basisZh],
  ];
  for (const [where, v] of basisFields) assertKnownRelations(where, v, ri);
  const clean = (label: string, v: string) => cleanRelationText(label, v, ri);
  o.imagery.leadZh = clean("imagery.leadZh", o.imagery.leadZh);
  o.imagery.keyLineZh = clean("imagery.keyLineZh", o.imagery.keyLineZh);
  o.imagery.cards.forEach((c, i) => { c.textZh = clean(`imagery.cards[${i}].textZh`, c.textZh); });
  for (const [name, list] of [["strongPoints", o.strongPoints], ["noblePoints", o.noblePoints], ["workings.rows", o.workings.rows], ["insideOutside.flows", o.insideOutside.flows]] as const) {
    list.forEach((r, i) => { r.textZh = clean(`${name}[${i}].textZh`, r.textZh); });
  }
  o.workings.actions.forEach((a, i) => { a.doZh = clean(`workings.actions[${i}].doZh`, a.doZh); a.gainZh = clean(`workings.actions[${i}].gainZh`, a.gainZh); });
  o.workings.details.forEach((d, i) => { d.gainLossZh = clean(`workings.details[${i}].gainLossZh`, d.gainLossZh); d.flawZh = clean(`workings.details[${i}].flawZh`, d.flawZh); });
  o.workings.summaryZh = clean("workings.summaryZh", o.workings.summaryZh);
  // 新版三页的文字：无出处的句子剔除；整段剔空的就不要这一项（不让整单失败）
  const soft = (label: string, v: string | undefined): string | undefined => {
    if (!v) return undefined;
    try {
      const out = clean(label, v);
      if (!out) return undefined;
      assertCleanText("报告框架", out);
      return out;
    } catch { return undefined; }
  };
  const card = (label: string, c: { titleZh: string; textZh: string; keyZh?: string } | undefined): BaziKeyCard | undefined => {
    if (!c) return undefined;
    const textZh = soft(`${label}.textZh`, c.textZh);
    const titleZh = soft(`${label}.titleZh`, c.titleZh);
    if (!textZh || !titleZh) return undefined;
    const keyZh = c.keyZh && textZh.includes(c.keyZh) ? c.keyZh : undefined;
    return { titleZh, textZh, ...(keyZh ? { keyZh } : {}) };
  };
  o.workings.actions.forEach((a, i) => { a.flawZh = soft(`workings.actions[${i}].flawZh`, a.flawZh); });
  const insights = (o.workings.insights ?? []).map((c, i) => card(`workings.insights[${i}]`, c)).filter((c): c is BaziKeyCard => !!c);
  const pc = o.pointCards ? { carrier: card("pointCards.carrier", o.pointCards.carrier), strong: card("pointCards.strong", o.pointCards.strong), noble: card("pointCards.noble", o.pointCards.noble) } : null;
  const pointCards: BaziPointCards | undefined = pc && pc.carrier && pc.strong && pc.noble ? { carrier: pc.carrier, strong: pc.strong, noble: pc.noble } : undefined;
  const seenEl = new Set<string>();
  const elementNotes = (o.elementNotes ?? []).flatMap((x, i) => {
    const textZh = soft(`elementNotes[${i}].textZh`, x.textZh);
    if (!textZh || seenEl.has(x.element)) return [];
    seenEl.add(x.element);
    return [{ element: x.element, textZh }];
  });
  const ioLead = soft("insideOutside.leadZh", o.insideOutside.leadZh);
  const ioLeadKey = ioLead && o.insideOutside.leadKeyZh && ioLead.includes(o.insideOutside.leadKeyZh) ? o.insideOutside.leadKeyZh : undefined;
  if (o.pointsSummaryZh) o.pointsSummaryZh = clean("pointsSummaryZh", o.pointsSummaryZh);
  o.insideOutside.insideZh.textZh = clean("insideOutside.insideZh.textZh", o.insideOutside.insideZh.textZh);
  o.insideOutside.outsideZh.textZh = clean("insideOutside.outsideZh.textZh", o.insideOutside.outsideZh.textZh);
  o.insideOutside.summaryZh = clean("insideOutside.summaryZh", o.insideOutside.summaryZh);
  const n = hanCount(o.cover.titleZh);
  if (n < 6 || n > 7) throw new Error(`cover.titleZh 必须是六到七个汉字（现为 ${n} 个）`);
  if (hanCount(o.cover.couplet.upperZh) !== hanCount(o.cover.couplet.lowerZh)) throw new Error("对联上联与下联字数必须相同");

  const known = new Set([...payload.backgroundHits.map((h) => h.id), ...payload.topicDigest.flatMap((d) => d.points.map((p) => p.id))]);
  const allRows: Array<{ where: string; basisZh: string; hitIds: string[] }> = [
    ...o.imagery.cards.map((c, i) => ({ where: `imagery.cards[${i}]`, basisZh: c.basisZh, hitIds: c.hitIds })),
    ...o.strongPoints.map((r, i) => ({ where: `strongPoints[${i}]`, ...r })),
    ...o.noblePoints.map((r, i) => ({ where: `noblePoints[${i}]`, ...r })),
    ...o.workings.rows.map((r, i) => ({ where: `workings.rows[${i}]`, ...r })),
    ...o.workings.actions.map((r, i) => ({ where: `workings.actions[${i}]`, basisZh: r.comboZh, hitIds: [] as string[] })),
    ...o.workings.details.map((r, i) => ({ where: `workings.details[${i}]`, basisZh: r.comboZh, hitIds: [] as string[] })),
    ...o.insideOutside.flows.map((r, i) => ({ where: `insideOutside.flows[${i}]`, ...r })),
  ];
  const chars = chartChars(ctx.chart, ctx.years);
  for (const r of allRows) {
    const bad = r.hitIds.filter((id) => !known.has(id));
    if (bad.length) throw new Error(`${r.where} 引用了不存在的依据 id：${bad.slice(0, 5).join("、")}`);
    if (!Array.from(r.basisZh).some((ch) => chars.has(ch))) throw new Error(`${r.where}.basisZh 没有落到盘面上的具体字`);
  }
  const badPalette = o.palette.hitIds.filter((id) => !known.has(id));
  if (badPalette.length) throw new Error(`palette 引用了不存在的依据 id：${badPalette.join("、")}`);
  const insideGz = BAZI_INSIDE_PILLARS.map((p) => ctx.chart.pillars[p].ganzhi);
  const outsideGz = BAZI_OUTSIDE_PILLARS.map((p) => ctx.chart.pillars[p].ganzhi);
  if (!insideGz.some((g) => o.insideOutside.insideZh.basisZh.includes(g))) throw new Error(`insideOutside.insideZh.basisZh 必须写到家里两柱的干支（${insideGz.join("、")}）`);
  if (!outsideGz.some((g) => o.insideOutside.outsideZh.basisZh.includes(g))) throw new Error(`insideOutside.outsideZh.basisZh 必须写到家外两柱的干支（${outsideGz.join("、")}）`);
  // 新版三页的选填文字另行软检查（见 soft），不进整单的硬检查
  const hard = { ...o, sourceGuard: undefined, pointCards: undefined, elementNotes: undefined, workings: { ...o.workings, insights: undefined, actions: o.workings.actions.map((a) => ({ ...a, flawZh: undefined })) }, insideOutside: { ...o.insideOutside, leadZh: undefined, leadKeyZh: undefined } };
  for (const s of deepStrings(hard)) assertCleanText("报告框架", s);

  const tableRow = (r: { nameZh: string; basisZh: string; textZh: string }): BaziReportTableRow => ({ nameZh: r.nameZh, basisZh: r.basisZh, textZh: r.textZh });
  const p = ctx.chart.pillars;
  const luck = ctx.summary.luckGanzhi;
  const yrs = ctx.summary.years;
  // 源头 · 护卫：四行事实取引擎，模型只补意义与年份（对不上就只用事实）
  const sourceGuard = withOriginUse(acceptSourceGuard(ctx.sourceGuardRows ?? sourceGuardRowsOf(ctx.chart), o.sourceGuard, soft), ctx.years);
  const frame: BaziReportFrame = {
    cover: {
      kickerZh: luck.length ? `命理细断 · ${luck[0]}大运` : "命理细断",
      titleZh: o.cover.titleZh,
      subtitleZh: o.cover.subtitleZh,
      taglineZh: o.cover.taglineZh,
      couplet: o.cover.couplet,
      metaLines: [
        { labelZh: "命造", textZh: `${ctx.chart.input.gender === "male" ? "乾造" : "坤造"} ${p.year.ganzhi} ${p.month.ganzhi} ${p.day.ganzhi} ${p.hour.ganzhi}` },
        { labelZh: "现运", textZh: luck.length ? luck.map((g) => `${g}运`).join(" → ") : "尚未起运" },
        { labelZh: "范围", textZh: `${yrs.length > 1 ? `${yrs[0]}–${yrs[yrs.length - 1]}` : yrs[0]} 年 · ${BAZI_SPAN_LABEL_ZH[ctx.span]} · ${ctx.topics.map((x) => BAZI_TOPIC_LABEL_ZH[x]).join("、")}` },
      ],
      ...(isDawnOnlyCover(ctx.chart, ctx.years) ? { dawnOnly: true as const } : {}),
      ...(ctx.coverStyle && ctx.coverStyle !== "ink" ? { style: ctx.coverStyle, ...(ctx.coverStyle === "figure" ? { figureGender: ctx.chart.input.gender } : {}) } : {}),
    },
    palette: applyCoverPaletteChoice({
      element: o.palette.element,
      ...(o.palette.accentElement && o.palette.accentElement !== o.palette.element ? { accentElement: o.palette.accentElement } : {}),
      templateId: baziDefaultTemplateId(o.palette.element),
      reasonZh: o.palette.reasonZh,
    }, ctx.coverPalette),
    imagery: { leadZh: o.imagery.leadZh, cards: o.imagery.cards.map((c) => ({ nameZh: c.nameZh, basisZh: c.basisZh, textZh: c.textZh })), keyLineZh: o.imagery.keyLineZh },
    strongPoints: o.strongPoints.map(tableRow),
    noblePoints: o.noblePoints.map(tableRow),
    ...(o.pointsSummaryZh ? { pointsSummaryZh: o.pointsSummaryZh } : {}),
    ...(pointCards ? { pointCards } : {}),
    ...(elementNotes.length ? { elementNotes } : {}),
    workings: {
      rows: o.workings.rows.map(tableRow),
      ...(insights.length ? { insights } : {}),
      ...(o.workings.actions.length ? { actions: o.workings.actions.map((a) => ({ actionZh: a.actionZh, comboZh: a.comboZh, doZh: a.doZh, gainZh: a.gainZh, ...(a.flawZh ? { flawZh: a.flawZh } : {}) })) } : {}),
      ...(o.workings.details.length ? { details: o.workings.details } : {}),
      summaryZh: o.workings.summaryZh,
    },
    insideOutside: {
      ...(ioLead ? { leadZh: ioLead } : {}),
      ...(ioLeadKey ? { leadKeyZh: ioLeadKey } : {}),
      insideZh: o.insideOutside.insideZh,
      outsideZh: o.insideOutside.outsideZh,
      flows: o.insideOutside.flows.map(tableRow),
      summaryZh: o.insideOutside.summaryZh,
    },
  };
  return settleMarks(sourceGuard ? Object.assign(frame, { sourceGuard }) : frame);
}

/** 命主手选封面色调时的说明短句（报告配色卡用） */
export const BAZI_USER_PALETTE_REASON_ZH = "命主自选的封面色调";

/**
 * 封面色调：auto（或缺省）原样返回；手选五行时主色五行改用手选，辅色若与手选相同则去掉，模板号随之换成该五行的缺省模板。
 * 报告页配色、PDF 与封面象意图都读 frame.palette，所以只在这里改一次。
 */
export function applyCoverPaletteChoice(palette: BaziReportPalette, choice: BaziCoverPalette | undefined): BaziReportPalette {
  if (!choice || choice === "auto") return palette;
  const { accentElement } = palette;
  return {
    element: choice,
    ...(accentElement && accentElement !== choice ? { accentElement } : {}),
    templateId: baziDefaultTemplateId(choice),
    reasonZh: BAZI_USER_PALETTE_REASON_ZH,
    chosenBy: "user",
  };
}

export type CrossPayload = ReturnType<typeof buildCrossPayload>;

export function buildCrossPayload(spanYears: readonly number[], sections: readonly BaziTopicSection[]) {
  return {
    task: "撰写多线合看的重点卡与结语，只输出 JSON",
    spanYears: [...spanYears],
    topics: sections.map((s) => ({
      topicLabelZh: BAZI_TOPIC_LABEL_ZH[s.topic],
      verdictZh: s.verdictZh ?? "",
      yearScores: (s.yearScores ?? []).map((y) => ({ year: y.year, ganzhi: y.ganzhi, score: y.score, level: y.level, tagZh: y.tagZh ?? "" })),
      warnings: s.warnings.map((w) => ({ areaZh: w.areaZh, periodZh: w.periodZh })),
      // 应期点（时间由服务端定）：重点卡提到月日时只能照这里写
      ...(s.timingPoints?.length ? { timingPoints: s.timingPoints.map((p) => ({ year: p.year, whenZh: p.whenZh, eventZh: p.eventZh })) } : {}),
    })),
  };
}

/** 多线合看：格子由代码取各节 yearScores（与各节一致），模型只写重点卡与结语。 */
export function acceptCrossOutput(raw: unknown, spanYears: readonly number[], sections: readonly BaziTopicSection[]): BaziCrossMatrix {
  const parsed = baziCrossOutputSchema.safeParse(raw);
  if (!parsed.success) throw new Error(zodReason(parsed.error));
  for (const s of deepStrings(parsed.data)) assertCleanText("多线合看", s);
  return {
    years: [...spanYears],
    rows: sections.map((s) => ({
      topic: s.topic,
      cells: spanYears.map((year) => {
        const y = s.yearScores?.find((x) => x.year === year);
        return { year, level: y?.level ?? "steady", tagZh: y?.tagZh || BAZI_LEVEL_LABEL_ZH[y?.level ?? "steady"] };
      }),
    })),
    highlights: parsed.data.highlights.map((h) => ({ labelZh: stripMarks(h.labelZh), titleZh: stripMarks(h.titleZh), textZh: stripMarks(normalizeWording(h.textZh)) })),
    closingZh: stripMarks(normalizeWording(parsed.data.closingZh)),
  };
}
