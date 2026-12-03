/**
 * 从库中出（1.7.0 起，站长 2026-12-04 定案）：岁运（大运、流年、流月）来的字与原局墓库所藏出处之干同五行时，
 * 判它是否「从该库出来」。
 *
 * 只做确定性结构识别，不含断语。只读字段，不改墓库状态机（tombState）与开库信号。
 *
 * 取法：
 * - 库按出处五行（与 relations.originTombOf 一致）：辰藏癸（水）、未藏乙（木）、戌藏丁（火）、丑藏辛（金）。
 *   土字（戊己辰戌丑未）没有出处库，不判。
 * - 来字与库中藏干同五行、阴阳也一致 → certain（必出）。如未藏乙：来乙、卯为必出。
 * - 同五行但阴阳不同 → related（有关系，降一档）。如未藏乙：来甲、寅为有关系。
 *   但原局本身已有与来字同五行同阴阳的字（来甲而原局有甲或寅）时按 certain。
 * - 地支的阴阳按本气之干（子癸、午丁为阴，亥壬、巳丙为阳），与「卯同乙、寅同甲」一致。
 */
import { HIDDEN_STEMS, STEM_ELEMENT, stemYinYang, type Branch, type Element, type Stem, type YinYang } from "./constants";
import { branchActive, isNatalPosition, stemActive, type Position, type PositionedPillar } from "./relations";

/** 从库中出的判定：certain = 必出；related = 有关系（降一档） */
export type FromTombLevel = "certain" | "related";

/** 四库所藏出处之干（按出处五行） */
export const TOMB_ORIGIN_STEM: Readonly<Record<"辰" | "戌" | "丑" | "未", Stem>> = { 辰: "癸", 未: "乙", 戌: "丁", 丑: "辛" };

/** 一个来字对一个原局库的判定 */
export interface FromTombHit {
  /** 原局库 */
  tomb: { position: Position; branch: Branch; hiddenStem: Stem; element: Element };
  /** 来字（岁运位置上的天干或地支） */
  by: { position: Position; kind: "stem" | "branch"; char: string };
  level: FromTombLevel;
  /** 阴阳不同、因原局已有同五行同阴阳之字而按必出时，列出原局那些字 */
  natalSame?: Array<{ position: Position; kind: "stem" | "branch"; char: string }>;
  noteZh: string;
}

/** 字的五行与阴阳（地支按本气之干） */
function charKey(kind: "stem" | "branch", char: string): { element: Element; yinYang: YinYang } {
  const stem = kind === "stem" ? (char as Stem) : HIDDEN_STEMS[char as Branch][0];
  return { element: STEM_ELEMENT[stem], yinYang: stemYinYang(stem) };
}

/**
 * 岁运各来字对原局各库的「从库中出」判定。
 * @param natal 原局四柱（只取其中的辰戌丑未作库，并据以判「原局已有该字」）
 * @param external 岁运各柱（大运 luck、流年 annual、流月 monthFlow 等）；原局位置会被忽略
 */
export function detectFromTomb(natal: readonly PositionedPillar[], external: readonly PositionedPillar[]): FromTombHit[] {
  const natalOnly = natal.filter((p) => isNatalPosition(p.position));
  const natalChars: Array<{ position: Position; kind: "stem" | "branch"; char: string }> = [];
  for (let i = 0; i < natalOnly.length; i++) {
    natalChars.push({ position: natalOnly[i].position, kind: "stem", char: natalOnly[i].stem });
    natalChars.push({ position: natalOnly[i].position, kind: "branch", char: natalOnly[i].branch });
  }
  const out: FromTombHit[] = [];
  for (let i = 0; i < natalOnly.length; i++) {
    const t = natalOnly[i];
    const hidden = (TOMB_ORIGIN_STEM as Partial<Record<Branch, Stem>>)[t.branch];
    if (!hidden) continue;
    const hk = charKey("stem", hidden);
    for (let j = 0; j < external.length; j++) {
      const e = external[j];
      if (isNatalPosition(e.position)) continue;
      const items: Array<{ kind: "stem" | "branch"; char: string }> = [];
      if (stemActive(e)) items.push({ kind: "stem", char: e.stem });
      if (branchActive(e)) items.push({ kind: "branch", char: e.branch });
      for (let k = 0; k < items.length; k++) {
        const it = items[k];
        const key = charKey(it.kind, it.char);
        if (key.element !== hk.element) continue;
        const tomb = { position: t.position, branch: t.branch, hiddenStem: hidden, element: hk.element };
        const by = { position: e.position, kind: it.kind, char: it.char };
        if (key.yinYang === hk.yinYang) {
          out.push({ tomb, by, level: "certain", noteZh: `${it.char}与${t.branch}库所藏${hidden}同五行同阴阳，必从库中出` });
          continue;
        }
        const same = natalChars.filter((c) => {
          const ck = charKey(c.kind, c.char);
          return ck.element === key.element && ck.yinYang === key.yinYang;
        });
        if (same.length) {
          out.push({
            tomb, by, level: "certain", natalSame: same,
            noteZh: `${it.char}与${t.branch}库所藏${hidden}阴阳不同，但原局已有${same.map((c) => c.char).join("")}，按必出`,
          });
        } else {
          out.push({ tomb, by, level: "related", noteZh: `${it.char}与${t.branch}库所藏${hidden}同五行而阴阳不同，与库有关系（降一档）` });
        }
      }
    }
  }
  return out;
}
