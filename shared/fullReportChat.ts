import { z } from "zod";

// 简体界面和服务端使用同一份本地提示。只用于提醒，不作诊断、分诊或安全保证。
export type HealthAlert = "none" | "medical" | "emergency";
export const chatScopes = ["report", "wellness", "weekly"] as const;
export type ChatScope = (typeof chatScopes)[number];
export type ChatSource = { id: string; title: string; url?: string };
export type ChatTurn = { question: string; answer: string };
export type ChatReply = {
  answer: string;
  alert: HealthAlert;
  status: "answered" | "medical" | "refused" | "unavailable";
  provider: "hydrogen" | "glm-5.4" | "local";
  sources: ChatSource[];
  /** 已由服务端提供的候选项，0 起算。不能据此自动更新计划。 */
  choice?: number;
};

const emergency = [
  /急救|急危|救命|危及生命|急性心梗|心肌梗|心梗|休克|卒中|中[风風]|窒息|噎住|溺水|中毒|服[药藥][过過]量|[过過]量服[药藥]/,
  /胸(?:口|部)?(?:很|突然|一直|[发發])?(?:痛|疼|[闷悶]|[压壓]迫|[紧緊]缩)|心[脏臟]?[骤驟]停|心[跳搏]停止|心[脏臟]病[发發]作/,
  /呼吸(?:困[难難]|急促|不[顺順]|停止|[费費]力|[衰窘]竭)|[气氣]促|喘不[上過过了]|[没沒]有?呼吸|不能呼吸|[无無]法呼吸|[吸喘]不到[气氣]|嘴唇[发發]紫/,
  /[晕暈]倒|昏(?:倒|迷|厥)|[失丧喪]去?意[识識]|意[识識](?:模糊|混[乱亂]|不清|[异異]常)|[无無]意[识識]|不省人事|叫不醒|抽搐|癫痫[发發]作|癲癇發作/,
  /[脸臉面]歪|口角歪|口齿不清|口齒不清|[说說][话話]含糊|言[语語]含糊|半[边邊]身|[单單一][侧側].{0,6}(?:麻木|[无無]力|不能[动動])|突[发發然].{0,6}(?:看不[见見]|[剧劇]痛|[头頭]痛|[说說]不出[话話])/,
  /大出血|[流出]血不止|止不住血|[呕嘔咳吐]血|(?:唇|舌|喉|面部|[脸臉]).{0,5}[腫肿][胀脹]?|[严嚴]重[过過]敏|[严嚴]重[烧燒]伤|自[杀殺残殘]|不想活|想[轻輕]生|想死/,
  /chestpain|shortnessofbreath|difficultybreathing|cantbreathe|cannotbreathe|heartattack|unconscious|overdose|seizure|suicid|anaphylaxis|stroke(?:symptom|attack)/i,
];
const medical = [
  /就[医醫]|[複覆复初急门門回看][诊診]|[医醫]院|[医醫]生|[掛挂][號号]|[处處]方|[复複覆][查檢检].{0,4}(?:血|尿|心[电電])|病[历歷]|[诊診]所|[体體][检檢][报報]告/,

  /病|疾患|癌|[瘤瘫癱]|[诊診][断斷]|症[状狀]|[确確][诊診]|不舒服|不适|不適|[发發]作|[疼痛痒癢咳喘痰]|[药藥]|[医醫]嘱|[医醫]囑|治[疗療]|住院|手[术術]|[发發][烧燒]|[发發][热熱]|低[热熱]|高[热熱]/,
  /[眩暈晕]|心悸|[心胸]慌|心律|[心血]管堵塞|心跳[过過]快|心衰|[发發]麻|麻木|乏力|[无無]力|[过過]敏|出血|流血|血便|便血|黑便|尿血|腹[泻瀉]|拉肚子|便秘|[呕嘔]吐|[恶惡]心|反酸|胃[酸胀脹]|水[肿腫]|[发發]炎|感染|高血|低血|血[压壓糖脂]|胆固醇|膽固醇|肝硬化|脂肪肝|腎衰|肾衰|结石|結石|肌瘤|失[温溫]|中暑|[热熱]衰竭/,
  /肝炎|胃炎|肺炎|[肠腸]炎|炎症|关节炎|關節炎|感冒|流感|新冠|結核|结核|甲亢|甲減|甲减|多囊|失眠|睡不着|睡不著|[抑憂忧]郁|憂鬱|焦[虑慮]|恐慌|[怀懷]孕|妊娠|经期异常|經期異常|月[经經]不[调調]|[红紅]疹|[湿濕]疹|疱疹|[肿腫]块|[肿腫]塊/,
  /disease|diagnos|symptom|cancer|diabet|hypertension|asthma|medication|prescription|fever|sick|insomnia|headache|dizz|migraine|depression|pneumonia|vomiting/i,
];

export function healthAlert(
  text: string,
  prior: HealthAlert = "none"
): HealthAlert {
  const s = text
    .normalize("NFKC")
    .replace(new RegExp("[\\p{Z}\\p{P}\\p{C}\\p{S}]", "gu"), "");
  if (prior === "emergency" || emergency.some(pattern => pattern.test(s)))
    return "emergency";
  if (prior === "medical" || medical.some(pattern => pattern.test(s)))
    return "medical";
  return "none";
}

// 仅命书问答区分“不适合开业”和“身体不适”。先认连续词，避免把“不适，合同…”拼成“不适合”。
// 周方案、饮食限制与养生问答保留原检查。
export function readingAlert(
  scope: ChatScope,
  text: string,
  prior: HealthAlert = "none"
) {
  return healthAlert(
    scope === "report"
      ? text.replace(/不[适適](?:合(?![并併])|宜)/g, "不宜")
      : text,
    prior
  );
}

export function healthNotice(alert: HealthAlert): string {
  if (alert === "none") return "";
  const message = "请尽早到正规医疗机构就医，由医生评估。";
  return alert === "emergency" ? "请立即联系当地急救服务。" + message : message;
}

const requestKey = z.string().regex(/^[A-Za-z0-9_-]{8,96}$/);
export const chatReferenceSchema = z.strictObject({
  year: z.int().min(1800).max(2200).optional(),
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  date: z.iso.date().optional(),
  page: z.int().positive().optional(),
  week: z.int().min(1).max(53).optional(),
});
export type ChatReference = z.infer<typeof chatReferenceSchema>;
export const chatRequestSchema = z.strictObject({
  requestId: requestKey,
  conversationId: requestKey,
  reference: chatReferenceSchema,
  scope: z.enum(chatScopes),
  question: z.string().trim().min(1).max(500),
  confirmedPoints: z.int().nonnegative(),
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;

export function chatLocalReply(alert: HealthAlert): ChatReply {
  return {
    status: "medical",
    alert,
    answer: healthNotice(alert),
    provider: "local",
    sources: [],
  };
}
