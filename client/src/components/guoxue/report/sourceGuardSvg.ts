/**
 * 「源头 · 护卫」图：每行左边源头卡、中间本字、右边护卫卡；行里有出处时，本字卡下面加一行小字「出自：…」。
 * 「有」实色实线箭头；「弱」（隔柱的源头）浅色卡、浅色细实线箭头；「藏」浅色、虚线箭头；「缺」灰色虚框写「缺」、虚线不带箭头。
 * 源头与护卫不是做功（是伞和水龙头那样的关系），图上只表示有没有、强不强。
 * 纯函数出 SVG 字串（文字全部转义），结果页与导出 PDF 共用。
 */
import type { BaziSourceGuardBlock, BaziSourceGuardOrigin, BaziSourceGuardRow, BaziSourceGuardSide } from "@shared/baziDiagnosis";
import { stripBaziMarks } from "./marks";
import { mixHex, pickInk, type BaziPaletteTokens } from "./palettes";

const esc = (v: unknown) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** 按字数截断（图里放不下的说明留给下面的表） */
export function clipZh(text: string, max: number): string {
  const chars = Array.from(stripBaziMarks(text).trim());
  return chars.length > max ? `${chars.slice(0, Math.max(1, max - 1)).join("")}…` : chars.join("");
}

/** 节首的白话说明：三样各是什么（出处、源头、护卫）；旧报告没有出处时只说后两样 */
export const SOURCE_GUARD_INTRO_ZH =
  "这一页说：自身、财、官、印四样，各看三件事。出处＝这个字是从哪儿来的：从自己这边（日、时）出来的算自己的，从外面（年、月）出来的有别人的份；出处有多大，它的量就有多大；没有出处的是虚的，要等运岁来填实。源头＝谁在后面生它，像打开的水龙头；隔着柱、斜对着（相邻的柱，一个在上排、一个在下排）的字不论生克，只算「有源头，力量弱」。护卫＝它生出来、能替它挡的字，像雨天的伞。源头和护卫都查藏干，藏干力量弱。";
export const SOURCE_GUARD_INTRO_NO_ORIGIN_ZH =
  "这一页说：自身、财、官、印四样，各自有没有「源头」（谁在后面生它，像打开的水龙头）和「护卫」（它生出来、能替它挡的字，像雨天的伞）。缺的就写缺。";

/** 这一节有没有出处可列（新报告才有） */
export function sourceGuardHasOrigin(rows: readonly BaziSourceGuardRow[] | null | undefined): boolean {
  return (rows ?? []).some((r) => !!r?.origin && (r.origin.state === "有" || r.origin.state === "虚"));
}

/** 表里「出处」一格的文字：有出处写地支与归边，虚透写「虚」，没有该字段写空 */
export function sourceGuardOriginCellZh(origin: BaziSourceGuardOrigin | null | undefined): string {
  if (!origin) return "";
  if (origin.state === "虚") return "虚（没有出处）";
  const where = stripBaziMarks(origin.whereZh).trim();
  return origin.side ? `${where}；${origin.side}` : where;
}

/** 图上本字卡下面那行小字 */
export function sourceGuardOriginLineZh(origin: BaziSourceGuardOrigin | null | undefined): string {
  if (!origin) return "";
  if (origin.state === "虚") return "出自：虚透，没有出处";
  const where = clipZh(stripBaziMarks(origin.whereZh).replace(/（从.库出）/g, "").replace(/（它自己）/g, ""), 14);
  return `出自：${where}${origin.side ? `（${origin.side}）` : ""}`;
}

export const SOURCE_GUARD_STATE_NOTE_ZH: Record<BaziSourceGuardSide["state"], string> = { 有: "有", 弱: "弱 · 隔柱", 藏: "藏干，力量弱", 缺: "缺" };

type Theme = Pick<BaziPaletteTokens, "primary" | "onPrimary" | "primarySoft" | "secondary" | "accent" | "accentInk" | "text" | "muted" | "rule" | "card" | "pageTo">;

const W = 760;
const HEAD = 34;
const ROW_H = 64;
const GAP = 12;
/** 有出处时行距加大，给本字卡下面那行小字留位置 */
const GAP_ORIGIN = 26;
const LABEL_W = 46;
const SIDE_W = 208;
const MID_W = 128;
const LEFT_X = LABEL_W + 8;
const MID_X = (W + LABEL_W) / 2 - MID_W / 2 + 4;
const RIGHT_X = W - SIDE_W - 6;

function sideCard(side: BaziSourceGuardSide, x: number, y: number, t: Theme): string {
  const cx = x + SIDE_W / 2;
  if (side.state === "缺") {
    const why = clipZh(side.noteZh || side.whereZh, 15);
    return `<g data-bz-sg-state="缺"><rect x="${x}" y="${y}" width="${SIDE_W}" height="${ROW_H}" rx="6" fill="#f2f1ef" stroke="#b9b6b1" stroke-width="1.2" stroke-dasharray="6 4"/><text x="${cx}" y="${y + 29}" text-anchor="middle" font-size="19" fill="#8a8782">缺</text>${
      why ? `<text x="${cx}" y="${y + 49}" text-anchor="middle" font-size="10.5" fill="#8a8782">${esc(why)}</text>` : ""
    }<text x="${x + SIDE_W - 8}" y="${y + 13}" text-anchor="end" font-size="9" fill="#8a8782">缺</text></g>`;
  }
  const solid = side.state === "有";
  const weak = side.state === "弱";
  const fill = solid ? t.secondary : weak ? mixHex(t.secondary, "#ffffff", 0.78) : mixHex(t.accent, "#ffffff", 0.72);
  const ink = solid ? pickInk(fill, "#ffffff", t.text) : t.text;
  const sub = solid ? ink : t.muted;
  const stroke = solid ? fill : weak ? mixHex(t.secondary, "#ffffff", 0.35) : t.accent;
  // 四支都可能藏有同一五行。按柱分行，避免截掉后两支。
  const positions = (side.whereZh || side.noteZh).split("、");
  const lines = positions.join("、").length <= 17
    ? [positions.join("、")]
    : [positions.slice(0, 2).join("、"), positions.slice(2).join("、")].filter(Boolean);
  const description = lines.map((line, i) =>
    `<text x="${cx}" y="${y + (lines.length > 1 ? 43 + i * 13 : 49)}" text-anchor="middle" font-size="10.5" fill="${sub}"${solid ? ' opacity="0.92"' : ""}>${esc(clipZh(line, 18))}</text>`
  ).join("");
  const badge = side.whereZh.includes("藏") ? "藏干，力量弱" : SOURCE_GUARD_STATE_NOTE_ZH[side.state];
  return `<g data-bz-sg-state="${side.state}"><rect x="${x}" y="${y}" width="${SIDE_W}" height="${ROW_H}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="1.2"${solid ? "" : ' stroke-dasharray="1 0"'}/><text x="${cx}" y="${y + 30}" text-anchor="middle" font-size="17" font-weight="600" fill="${ink}">${esc(clipZh(side.charZh, 9))}</text>${description}<text x="${x + SIDE_W - 8}" y="${y + 13}" text-anchor="end" font-size="9" fill="${sub}"${solid ? ' opacity="0.9"' : ""}>${esc(badge)}</text></g>`;
}

function link(state: BaziSourceGuardSide["state"], x1: number, x2: number, y: number, t: Theme, id: string): string {
  if (state === "缺") return `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="#b9b6b1" stroke-width="1.2" stroke-dasharray="4 4"/>`;
  // 弱：浅色细实线（隔柱的源头，有但力量弱）；藏：虚线
  if (state === "弱") return `<line data-bz-sg-link="弱" x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${mixHex(t.accentInk, "#ffffff", 0.45)}" stroke-width="1.1" marker-end="url(#${id}-weak)"/>`;
  const dash = state === "藏" ? ' stroke-dasharray="5 4"' : "";
  return `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${t.accentInk}" stroke-width="${state === "有" ? 2 : 1.4}"${dash} marker-end="url(#${id})"/>`;
}

function rowSvg(r: BaziSourceGuardRow, y: number, t: Theme, id: string): string {
  const midY = y + ROW_H / 2;
  const sub = [r.positionZh, r.tenGodZh].map((x) => String(x || "").trim()).filter(Boolean).join(" · ");
  return `<g data-bz-sg-row="${esc(r.key)}"><text x="6" y="${midY + 4}" font-size="12" fill="${t.accentInk}">${esc(clipZh(r.labelZh, 3))}</text>${sideCard(r.source, LEFT_X, y, t)}${link(r.source.state, LEFT_X + SIDE_W + 2, MID_X - 3, midY, t, id)}<rect x="${MID_X}" y="${y}" width="${MID_W}" height="${ROW_H}" rx="6" fill="${t.primary}"/><text x="${MID_X + MID_W / 2}" y="${y + 33}" text-anchor="middle" font-size="24" font-weight="600" fill="${t.onPrimary}">${esc(clipZh(r.char, 2))}</text><text x="${MID_X + MID_W / 2}" y="${y + 51}" text-anchor="middle" font-size="10" fill="${t.onPrimary}" opacity="0.85">${esc(clipZh(sub, 11))}</text>${sideCard(r.guard, RIGHT_X, y, t)}${link(r.guard.state, RIGHT_X - 2, MID_X + MID_W + 3, midY, t, id)}${
    r.origin ? `<text data-bz-sg-origin="${esc(r.origin.state)}" x="${MID_X + MID_W / 2}" y="${y + ROW_H + 15}" text-anchor="middle" font-size="10" fill="${r.origin.state === "虚" ? "#8a8782" : t.accentInk}">${esc(sourceGuardOriginLineZh(r.origin))}</text>` : ""
  }</g>`;
}

/** block.rows 为空时返回空串 */
export function buildSourceGuardSvg(block: BaziSourceGuardBlock | null | undefined, tokens: Theme, idPrefix = "bzsg"): string {
  const rows = (block?.rows ?? []).filter((r) => r && String(r.char || "").trim());
  if (!rows.length) return "";
  const t = tokens;
  const gap = sourceGuardHasOrigin(rows) ? GAP_ORIGIN : GAP;
  const h = HEAD + rows.length * (ROW_H + gap) + 4;
  const id = `${idPrefix}-arrow`;
  const head = (x: number, w: number, s: string) => `<text x="${x + w / 2}" y="20" text-anchor="middle" font-size="11" letter-spacing="3" fill="${t.accentInk}">${esc(s)}</text>`;
  return `<svg viewBox="0 0 ${W} ${h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="出处、源头与护卫" font-family="'Noto Serif CJK SC','Noto Serif SC','Source Han Serif SC','Songti SC',serif" data-bz-sg-rows="${rows.length}"><defs><marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${t.accentInk}"/></marker><marker id="${id}-weak" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${mixHex(t.accentInk, "#ffffff", 0.45)}"/></marker></defs><rect x="0" y="0" width="${W}" height="${h}" fill="${mixHex(t.pageTo, "#ffffff", 0.45)}"/>${head(LEFT_X, SIDE_W, "源头 · 谁生它")}${head(MID_X, MID_W, sourceGuardHasOrigin(rows) ? "本字 · 出处" : "本字")}${head(RIGHT_X, SIDE_W, "护卫 · 谁替它挡")}${rows.map((r, i) => rowSvg(r, HEAD + i * (ROW_H + gap), t, id)).join("")}</svg>`;
}

/** 表里「源头 / 护卫」一格的文字：缺写「缺」，藏干标注力量弱，隔柱的源头加「（隔柱，力量弱）」 */
export function sourceGuardCellZh(side: BaziSourceGuardSide): string {
  if (side.state === "缺") return "缺";
  const c = stripBaziMarks(side.charZh).trim();
  // 旧资料的“同柱藏干”只是说明，不能代替具体藏干。
  if (/藏[甲乙丙丁戊己庚辛壬癸]/.test(side.whereZh)) {
    const parts = stripBaziMarks(side.whereZh).split("、");
    return (side.state === "藏" ? parts.join("、") : [parts[0] + c, ...parts.slice(1)].join("、")) + "（藏干，力量弱）";
  }
  return side.state === "藏" ? `${c}（藏干，力量弱）` : side.state === "弱" ? `${c}（隔柱，力量弱）` : c;
}

/** 「是否有效」一格该用哪种标示：都有效＝亮点，都缺＝警告，其余不标 */
export function sourceGuardEffectKind(effective: BaziSourceGuardRow["effective"]): "good" | "warn" | null {
  return effective === "都有效" ? "good" : effective === "都缺" ? "warn" : null;
}
