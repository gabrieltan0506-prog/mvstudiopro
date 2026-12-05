/**
 * 「源头 · 护卫」一节的合成（站长 2026-12-05）：自身、财、官、印四项各看三样——出处（由哪个地支所出）、源头（生它的）、护卫（替它挡的）。
 *
 * 四行的事实由引擎确定性给出（sourceGuardOf），不让模型编。
 * - 出处：这个字从哪儿来——从家里（日时）出来的算自己的，从外面（年月）出来的有别人的份，没有出处是虚透。
 * - 源头分四档：有（相连天干或同柱地支本气）、弱（隔柱，有源头，力量弱）、藏（同柱藏干）、缺。
 * - 护卫：它生出来的字，只要在八个字（四干、四支本气）里就算有；天干的护卫要透出来才算（藏干不算），地支自己的藏干只保它自己不被制绝。
 * 源头与护卫不是做功——是雨天的伞、打开的水龙头那样的关系，成文不拿「算不算做功」来说它。
 * 模型只补每行「对你意味着什么」「范围内哪年受影响」和整节的引子、收尾。校验时行数与 key 必须与引擎一致。
 */
import { z } from "zod";
import { sourceGuardOf, type BaziChart, type SourceGuardRow, type SourceGuardSide } from "../../../shared/bazi";
import { buildBaziOriginUseCards, type BaziOriginMove, type BaziSourceGuardBlock, type BaziSourceGuardRow } from "../../../shared/baziDiagnosis";
import type { YearContext } from "../../../shared/bazi";
import { sanitizeMarks, stripMarks, normalizeWording } from "./marks";

export type { SourceGuardRow, SourceGuardSide };
export type SourceGuardKey = SourceGuardRow["key"];
/** 报告里的一行：引擎事实 + 模型补的两句 */
export type SourceGuardReportRow = BaziSourceGuardRow;
export type SourceGuardSection = BaziSourceGuardBlock;

export const SOURCE_GUARD_KEYS: readonly SourceGuardKey[] = ["self", "wealth", "officer", "seal"];
const STATES: readonly string[] = ["有", "弱", "藏", "缺"];

function validSide(v: unknown): v is SourceGuardSide {
  const s = v as SourceGuardSide | null;
  return !!s && STATES.indexOf(s.state) >= 0 && typeof s.charZh === "string" && typeof s.whereZh === "string" && typeof s.noteZh === "string";
}
function validRow(v: unknown): v is SourceGuardRow {
  const r = v as SourceGuardRow | null;
  return !!r && SOURCE_GUARD_KEYS.indexOf(r.key) >= 0 && typeof r.labelZh === "string" && typeof r.char === "string" && validSide(r.source) && validSide(r.guard) && typeof r.effective === "string";
}

type EngineFn = (chart: BaziChart) => unknown;

/**
 * 取引擎的四行；抛错或给的不是合规的行时返回空数组（这一节就不出，不让整单失败）。
 * engine 可注入（测试用）；缺省取 shared/bazi 导出的 sourceGuardOf。
 */
export function sourceGuardRowsOf(chart: BaziChart, engine?: EngineFn): SourceGuardRow[] {
  const fn: EngineFn = engine ?? sourceGuardOf;
  try {
    const rows = fn(chart);
    if (!Array.isArray(rows)) return [];
    const ok = rows.filter(validRow);
    // 每个 key 只留一行，按固定顺序排
    return SOURCE_GUARD_KEYS.map((k) => ok.find((r) => r.key === k)).filter((r): r is SourceGuardRow => !!r);
  } catch {
    return [];
  }
}

const sideZh = (s: SourceGuardSide) => (s.state === "缺" ? (/不透，不算护卫/.test(s.noteZh) ? `缺（${s.noteZh.replace(/^护卫缺：/, "")}）` : "缺") : `${s.charZh}（${s.whereZh}${s.state === "藏" ? "，藏着、不显" : s.state === "弱" && !/力量弱/.test(s.noteZh) ? "，隔柱，有源头，力量弱" : ""}）${s.noteZh ? `：${s.noteZh}` : ""}`);

/** 出处一格给模型看的写法：虚透明写「虚」，有出处写哪一支、归哪一边、白话的意思 */
const originZh = (r: SourceGuardRow): string => {
  const o = r.origin;
  if (!o) return "";
  if (o.state === "虚") return `虚（${o.noteZh || "虚透，没有出处"}）`;
  return `${o.whereZh}${o.side ? `；${o.side}` : ""}${o.noteZh ? `：${o.noteZh}` : ""}`;
};

/** 给模型看的四行（事实已定，只让它照着说意义与年份） */
export function sourceGuardPayload(rows: readonly SourceGuardRow[]) {
  return rows.map((r) => ({
    key: r.key,
    labelZh: r.labelZh,
    charZh: r.char ? `${r.char}（${r.positionZh}${r.tenGodZh ? ` · ${r.tenGodZh}` : ""}）` : "原局天干与地支本气里都没有这个字",
    originZh: originZh(r),
    sourceZh: sideZh(r.source),
    guardZh: sideZh(r.guard),
    effectiveZh: r.effective,
  }));
}

/** 这一节给模型的字段写法（拼进报告框架指令；输入里没有 chart.sourceGuard 时模型不写这个字段） */
export const SOURCE_GUARD_INSTRUCTIONS_ZH = `7. sourceGuard「出处 · 源头 · 护卫」（输入 chart.sourceGuard 不为空时才写，否则不要这个字段）：输入已经把自身、财、官、印四项各自的出处（这个字由哪个地支所出）、源头（生它的字）与护卫（它生出来、能替它挡住来克它之字的字）判好。出处是这份报告的特色，照输入写，每一行的 meaningZh 开头先用大白话点出「是自己的还是有别人的份」：从自己这边（日、时）出来的算自己的；从外面（年、月）出来的有别人的份；两边都有的，一半在外面、一半在自己手上；写「虚」的是虚透、没有出处，要等运岁来填实。源头和护卫不是在办事，是雨天的伞、打开的水龙头那样的关系：伞在不在、水龙头开没开，只说有没有、强不强，不要用「算不算做功」「起不起作用」来说它。源头分四档：相连的天干或同一柱的地支＝有；隔着柱＝「有源头，力量弱」；只在同柱藏干里＝藏着、不显；都没有＝缺；斜对着的字（相邻的柱，但一个在上排、一个在下排）之间不论生克，只当隔着柱的源头，记「力量弱」。护卫是它生出来的字：只要在八个字（四个天干、四个地支）里就算有，隔着柱也算；天干的护卫要透出来才算（只藏在地支里的不算，输入已记为缺），地支自己藏的字只保它自己不被制绝。这些事实一个字都不许改：不许把「缺」「虚」写成有，不许把「弱」「藏」写成稳稳地有，也不许另找别的字来补。你只写：
   - leadZh 引子（≤160 字）：一两句说这四样里哪样稳、哪样要自己守；
   - rows：对输入 chart.sourceGuard 的每一行各写一条 {"key", "meaningZh", "yearsZh"}，key 照抄输入、一行不能少也不能多；meaningZh（≤200 字）用大白话说这一行对命主意味着什么（出处在家里的是自己的、在外面的有别人的份，先点一句；有源头有护卫的，放心去用；源头隔着柱的，写「有源头，力量弱」，后劲有但不足；缺源头的，后劲要自己养；缺护卫的，来克的字一到就直接受伤；都缺的，要明写「源头、护卫都缺」并说该怎么守）；yearsZh（≤120 字）只写输入年份范围内哪一年、哪个字来了对这一行有影响（依据 chart.years 的流年、大运干支与命中结论），范围内没有就写「这几年安稳」，范围外的年份不写；
   - closingZh 收尾（≤160 字）：怎么用这一页——有的放心用，缺的自己补、自己守。`;

export const SOURCE_GUARD_SHAPE_ZH = `,"sourceGuard"?:{"leadZh":string,"rows":[{"key":"self"|"wealth"|"officer"|"seal","meaningZh":string,"yearsZh":string}],"closingZh":string}`;

const optText = (max: number) => z.string().trim().max(max).optional().catch(undefined);
/** 模型这一节的输出：写坏、缺了都落成 undefined，不让整单失败 */
export const sourceGuardOutputSchema = z
  .object({
    leadZh: z.string().trim().min(1).max(300),
    rows: z.array(z.object({ key: z.string().trim().min(1).max(20), meaningZh: optText(400), yearsZh: optText(240) })).max(8),
    closingZh: optText(300),
  })
  .optional()
  .catch(undefined);
export type SourceGuardOutput = z.infer<typeof sourceGuardOutputSchema>;

/** 没让模型写、或模型写坏时的引子：照四行事实直说 */
export function defaultSourceGuardLeadZh(rows: readonly SourceGuardRow[]): string {
  const both = rows.filter((r) => r.effective === "都有效").map((r) => r.labelZh);
  const none = rows.filter((r) => r.effective === "都缺").map((r) => r.labelZh);
  const weak = rows.filter((r) => r.source.state === "弱").map((r) => r.labelZh);
  const parts = [
    both.length ? `${both.join("、")}有源头、有护卫，是稳的` : "",
    weak.length ? `${weak.join("、")}有源头，但隔着柱，力量弱` : "",
    none.length ? `${none.join("、")}源头、护卫都缺，要自己守` : "",
  ].filter(Boolean);
  return parts.length ? `${parts.join("；")}。` : "自身、财、官、印四样，各自有没有源头和护卫，逐项列在下面；缺的就写缺。";
}

/** 源头与护卫不是做功：这一节的话里拿「做功」来说它的分句去掉（只去那一个分句，别的不动） */
export function dropWorkingTalk(text: string): string {
  if (!text.includes("做功")) return text;
  const parts = text.split(/(?<=[，,。；;！!？?\n])/).filter((p) => !p.replace(/〔\/?[亮警]〕/g, "").includes("做功"));
  return parts.join("").replace(/[，,；;]$/, "。").trim();
}

/** 某一行缺源头或护卫时，模型的话里不许把它说成有 */
function contradicts(row: SourceGuardRow, text: string): boolean {
  const plain = stripMarks(text);
  if (row.source.state === "缺" && /(?:有|不缺)源头/.test(plain) && !/(?:没有|没|无|缺)源头/.test(plain)) return true;
  if (row.guard.state === "缺" && /(?:有|不缺)护卫/.test(plain) && !/(?:没有|没|无|缺)护卫/.test(plain)) return true;
  if (row.origin?.state === "虚" && /有出处/.test(plain) && !/(?:没有|没|无)出处/.test(plain)) return true;
  return false;
}

/**
 * 合并引擎事实与模型补的话 → 报告里的这一节。
 * - 引擎没有行：这一节不出（返回 undefined）。
 * - 模型的 rows 必须与引擎的 key 一一对应（不多不少、不重复）；对不上就整节只用引擎事实与缺省引子（模型的话全部不用）。
 * - 单行的话与事实相反（缺的说成有）时，丢掉这一行的话，只留事实。
 * clean 用来过一遍出处与文风检查（抛错或返回空就丢这一句）。
 */
export function acceptSourceGuard(
  rows: readonly SourceGuardRow[],
  out: SourceGuardOutput,
  clean: (label: string, text: string | undefined) => string | undefined = (_l, t) => t,
): SourceGuardSection | undefined {
  if (!rows.length) return undefined;
  const facts = (): SourceGuardSection => ({ leadZh: defaultSourceGuardLeadZh(rows), rows: rows.map((r) => ({ ...r })) });
  if (!out) return facts();
  const keys = out.rows.map((r) => r.key);
  const aligned = keys.length === rows.length && new Set(keys).size === keys.length && rows.every((r) => keys.indexOf(r.key) >= 0);
  if (!aligned) return facts();
  const say = (label: string, v: string | undefined, marks: boolean) => {
    const text = clean(label, v ? dropWorkingTalk(normalizeWording(v)) || undefined : undefined);
    if (!text) return undefined;
    return marks ? sanitizeMarks(text) : stripMarks(text);
  };
  const merged = rows.map((r): SourceGuardReportRow => {
    const m = out.rows.find((x) => x.key === r.key)!;
    const meaningZh = m.meaningZh && !contradicts(r, m.meaningZh) ? say(`sourceGuard.${r.key}.meaningZh`, m.meaningZh, true) : undefined;
    const yearsZh = say(`sourceGuard.${r.key}.yearsZh`, m.yearsZh, false);
    return { ...r, ...(meaningZh ? { meaningZh } : {}), ...(yearsZh ? { yearsZh } : {}) };
  });
  const leadZh = say("sourceGuard.leadZh", out.leadZh, true) ?? defaultSourceGuardLeadZh(rows);
  const closingZh = say("sourceGuard.closingZh", out.closingZh, true);
  return { leadZh, rows: merged, ...(closingZh ? { closingZh } : {}) };
}


const NATAL_POSITIONS: readonly string[] = ["year", "month", "day", "hour"];

/**
 * 范围内哪一年的流年冲、穿到了原局地支（只取生效的六冲与穿；流年一方须是 annual）。
 * 只给事实，由 buildBaziOriginUseCards 对上各行出处所在的地支。years 取不到关系数据时返回空数组。
 */
export function originMovesOf(years: readonly YearContext[] | undefined): BaziOriginMove[] {
  const out: BaziOriginMove[] = [];
  for (const y of years ?? []) {
    try {
      for (const r of y.relations?.branches ?? []) {
        if ((r.type !== "sixClash" && r.type !== "harm") || r.effective === false || r.members.length !== 2) continue;
        const flow = r.members.find((m) => m.position === "annual");
        const natal = r.members.find((m) => NATAL_POSITIONS.indexOf(String(m.position)) >= 0);
        if (!flow || !natal) continue;
        out.push({ year: y.year, ganzhiZh: String(y.annual?.ganzhi ?? ""), relationZh: r.type === "sixClash" ? "冲" : "穿", position: natal.position as BaziOriginMove["position"], branch: natal.char });
      }
    } catch { /* 这一年的关系取不到就跳过 */ }
  }
  return out;
}

/** 给这一节补上「出处怎么用：三件事」三张卡（代码生成，不调模型）；行里没有出处事实时原样返回 */
export function withOriginUse(section: SourceGuardSection | undefined, years: readonly YearContext[] | undefined): SourceGuardSection | undefined {
  if (!section) return section;
  const cards = buildBaziOriginUseCards(section.rows, originMovesOf(years));
  return cards.length ? { ...section, originUse: cards } : section;
}
