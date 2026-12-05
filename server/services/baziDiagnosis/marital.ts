/**
 * 婚姻状况口径（站长 2026-12-06）：感情、子女两节按命主的婚姻状况取舍写法。
 * - 已婚：只写要点（夫妻宫稳不稳、要留心的几处）；桃花写「人缘佳」；
 * - 单身（在学 / 已工作）：只按单身写，不再分「单身的…；已有伴侣的…」；加四段；桃花写「异性缘好」；
 * - 离异：按再婚的缘分写；前一段婚姻只在盘上对得上时带一句；桃花写「异性缘好」；
 * - 未提供（旧单）：维持原有两边分写。
 * 任何状况都不写外遇、第三者、出轨、暧昧、婚外情、外面有人这类字眼。
 * 兜底句、应期草稿在这里按状况只留一边（不改 timingPoints.ts 的合成逻辑）；提示词片段与成文校验也从这里取，口径一处。
 */
import {
  BAZI_FUTURE_CHILDREN_TITLE_ZH,
  BAZI_MARITAL_LABEL_ZH,
  BAZI_SINGLE_GUIDE_TITLES_ZH,
  BAZI_SINGLE_STAGE_LABEL_ZH,
  type BaziMaritalView,
  type BaziSingleStage,
  type BaziTopic,
} from "../../../shared/baziDiagnosis";
import type { ComposedTimingPoints, TimingPointDraft } from "./timingPoints";

/** 涉及隐私、任何状况都不得出现的字眼 */
export const BAZI_PRIVACY_BANNED_RE = /外遇|婚外情|婚外恋|第三者|出轨|暧昧|外面有人|小三|偷情|地下情/;

/** 有不该出现的字眼时返回原因，否则 null */
export function privacyViolation(text: string): string | null {
  const m = BAZI_PRIVACY_BANNED_RE.exec(String(text || ""));
  return m ? `出现了「${m[0]}」这类涉及隐私的字眼` : null;
}

/** 感情一节按状况不该出现的分写说法（未提供时不限） */
export function maritalSideViolation(text: string, status: BaziMaritalView): string | null {
  const t = String(text || "");
  if (status === "married") {
    const m = /单身的|未婚的|异性缘/.exec(t);
    return m ? `命主已婚，不写「${m[0]}」，桃花只写「人缘佳」` : null;
  }
  if (status === "single" || status === "divorced") {
    const m = /已有伴侣的|已婚的/.exec(t);
    return m ? `命主${BAZI_MARITAL_LABEL_ZH[status]}，只按${status === "single" ? "单身" : "再婚的缘分"}写，不写「${m[0]}」那一边` : null;
  }
  return null;
}

const SINGLE_TAG = "(?:单身的|未婚的)[人]?[，,：:]\\s*";
const PARTNER_TAG = "(?:已有伴侣的|已婚的)[人]?[，,：:]\\s*";
const BOTH_RE = new RegExp(`^([\\s\\S]*?)${SINGLE_TAG}([\\s\\S]*?)[；;]\\s*${PARTNER_TAG}([\\s\\S]*?)([。]?)$`);
const SINGLE_ONLY_RE = new RegExp(`^([\\s\\S]*?)${SINGLE_TAG}([\\s\\S]*?)([。]?)$`);
const PARTNER_ONLY_RE = new RegExp(`^([\\s\\S]*?)${PARTNER_TAG}([\\s\\S]*?)([。]?)$`);

function wordingFor(text: string, status: BaziMaritalView): string {
  if (status === "married") return text.replace(/异性缘好/g, "人缘佳").replace(/异性缘/g, "人缘");
  // 单身、离异：没有伴侣可说，「与伴侣」改成「与对方」；桃花写「异性缘好」
  return text.replace(/人缘佳，往来的朋友多/g, "异性缘好").replace(/人缘佳/g, "异性缘好").replace(/与伴侣/g, "与对方").replace(/伴侣之间/g, "两人之间");
}

/**
 * 把「单身的，A；已有伴侣的，B」按婚姻状况只留一边；未提供时原样返回。
 * 返回 null = 这一句对该状况不适用（如单身命主遇到只说「已有伴侣的，留意伴侣的身体」），调用方丢掉。
 */
export function pickMaritalSide(text: string, status: BaziMaritalView): string | null {
  const t = String(text || "");
  if (status === "unknown") return t;
  const married = status === "married";
  const both = BOTH_RE.exec(t);
  if (both) {
    const [, lead, single, partner, end] = both;
    const body = (married ? partner : single).trim().replace(/[；;，,\s]+$/, "");
    return body ? wordingFor(`${lead}${body}${end}`, status) : null;
  }
  const p = PARTNER_ONLY_RE.exec(t);
  if (p) {
    const [, lead, body, end] = p;
    if (married) return wordingFor(`${lead}${body.trim()}${end}`, status);
    // 单身、离异：伴侣一边只有桃花（人缘）这一类能转过来，其余不适用
    return /人缘佳/.test(body) ? `${lead}异性缘好${end}` : null;
  }
  const s = SINGLE_ONLY_RE.exec(t);
  if (s) {
    const [, lead, body, end] = s;
    if (!married) return wordingFor(`${lead}${body.trim()}${end}`, status);
    return /异性缘/.test(body) ? `${lead}人缘佳${end}` : null;
  }
  return wordingFor(t, status);
}

/** 感情应期草稿（含引擎兜底句）按状况只留一边；子女在单身、离异时不出应期（只讲底子，不列年份）。未提供时原样返回。 */
export function applyMaritalToTimingPoints(byTopic: ComposedTimingPoints, status: BaziMaritalView): ComposedTimingPoints {
  if (status === "unknown") return byTopic;
  const out: ComposedTimingPoints = { ...byTopic };
  const rel = byTopic.relationship;
  if (rel) {
    out.relationship = rel
      .map((d): TimingPointDraft | null => {
        const eventZh = pickMaritalSide(d.eventZh, status);
        const eventPoints = d.eventPoints.map((e) => pickMaritalSide(e, status)).filter((e): e is string => !!e && !!e.trim());
        if (!eventZh || !eventZh.trim() || !eventPoints.length) return null;
        return { ...d, eventZh, eventPoints };
      })
      .filter((d): d is TimingPointDraft => !!d);
  }
  if (futureChildrenFor(status) && out.children) out.children = [];
  return out;
}

/** 单身、离异：子女按「将来的孩子」写 */
export function futureChildrenFor(status: BaziMaritalView): boolean {
  return status === "single" || status === "divorced";
}

/** 单身：感情一节加四段 */
export function singleGuideFor(topic: BaziTopic, status: BaziMaritalView): boolean {
  return topic === "relationship" && status === "single";
}

/** 进成文输入的婚姻状况说明（未提供时不给） */
export function maritalPayloadZh(status: BaziMaritalView, singleStage?: BaziSingleStage): { maritalZh?: string } {
  if (status === "unknown") return {};
  return { maritalZh: status === "single" && singleStage ? `单身（${BAZI_SINGLE_STAGE_LABEL_ZH[singleStage]}）` : BAZI_MARITAL_LABEL_ZH[status] };
}

/** 应期点改写里涉及感情隐私的一句（提示词用） */
export function timingPrivacyRuleZh(status: BaziMaritalView): string {
  const common = "不写外遇、第三者、出轨、暧昧、婚外情、暗地里的感情、外面有人、诱惑这类字眼";
  if (status === "married") return `命主已婚：草稿只写了已婚这一边，照样只写这一边，不得补出「单身的……」；感情、桃花这类涉及隐私的事用词要格外克制：桃花、暗桃花一律写「人缘佳」，${common}`;
  if (status === "single") return `命主单身：只按单身写，不得出现「已有伴侣的」「已婚的」这类分写；感情、桃花这类涉及隐私的事用词要格外克制：桃花、暗桃花一律写「异性缘好」，${common}`;
  if (status === "divorced") return `命主离异：按再婚的缘分写，不得出现「单身的……；已有伴侣的……」这类分写；感情、桃花这类涉及隐私的事用词要格外克制：桃花、暗桃花一律写「异性缘好」，${common}`;
  return `草稿分「单身的……；已有伴侣的……」时照样分开写，不得合并；感情、桃花这类涉及隐私的事用词要格外克制：桃花、暗桃花一律写成「单身的，异性缘好；已有伴侣的，人缘佳」，${common}`;
}

/** 感情、子女两节按状况追加的写法（提示词条目；未提供时为空） */
export function maritalTopicItemsZh(topic: BaziTopic, status: BaziMaritalView, singleStage?: BaziSingleStage): string[] {
  if (status === "unknown") return [];
  const privacy = "任何地方都不写外遇、第三者、出轨、暧昧、婚外情、外面有人这类字眼。";
  if (topic === "relationship") {
    if (status === "married") {
      return [`命主已婚（输入 maritalZh）：感情一节只写要点——夫妻宫稳不稳、这段时间要留心的几处；overviewZh 控制在 150–300 字，years 每条 60–150 字，篇幅让给其他各项。只写已婚这一边：不写「单身的」「未婚的」，不写认识对象、谈恋爱、婚事定下来这类话；桃花、异性方面一律写「人缘佳」。${privacy}`];
    }
    if (status === "single") {
      const student = singleStage === "student" ? "命主还在读书：以认识人、学相处为主，口气从容，不催婚。" : "";
      return [
        `命主单身（输入 maritalZh）：只按单身写，不再分「单身的……；已有伴侣的……」两边，不写「已有伴侣的」「已婚的」；桃花、异性方面写「异性缘好」。${student}${privacy}`,
        `singleGuide：恰好四段，titleZh 依次为「${BAZI_SINGLE_GUIDE_TITLES_ZH.join("」「")}」，每段 textZh 80–300 字，hitIds 规则同 warnings（只能取输入里出现过的 id，没有依据写空数组）：
   - ${BAZI_SINGLE_GUIDE_TITLES_ZH[0]}：依据原局夫妻星、夫妻宫的结论写对方大概的样子、性情、相处方式；
   - ${BAZI_SINGLE_GUIDE_TITLES_ZH[1]}：只能取输入年份里有依据的年份（可照应期点写），这几年之外的不写年份，要提就写「续期后详析」；
   - ${BAZI_SINGLE_GUIDE_TITLES_ZH[2]}：依据提醒写哪几处要防、怎么防，口气平和；
   - ${BAZI_SINGLE_GUIDE_TITLES_ZH[3]}：依据盘上的性情写怎么相处、怎么经营，写具体能做的事。`,
      ];
    }
    return [`命主离异（输入 maritalZh）：按再婚的缘分写——这段时间有没有再成家的机会、对方大概是什么样的人、要防什么；前一段婚姻只在依据里对得上时带一句，不展开、不评判；不写「单身的……；已有伴侣的……」两边分写，不写「已有伴侣的」「已婚的」；桃花、异性方面写「异性缘好」。${privacy}`];
  }
  if (topic === "children") {
    if (futureChildrenFor(status)) {
      return [`命主还没有成家或已离异（输入 maritalZh）：这一节按「${BAZI_FUTURE_CHILDREN_TITLE_ZH}」写，只讲底子——先看食伤（本事、才华）是不是活的，再看时柱（孩子的位置），讲将来的孩子大概是什么情形、和命主的缘分；不列任何年份，不写哪一年生子、添丁，成家后续期再详析。输入里只有原局依据，本次不写 years、yearScores、windows、timingPoints。`];
    }
    return ["命主已婚：写孩子本人的情形（读书、身体、和你的相处）；看孩子先看食伤（本事、才华）是不是活的，再看时柱（孩子的位置）。"];
  }
  return [];
}
