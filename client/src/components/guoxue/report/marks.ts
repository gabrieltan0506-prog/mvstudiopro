/**
 * 正文里的亮点 / 警告记号（〔亮〕…〔/亮〕、〔警〕…〔/警〕）：解析、去记号、按句切分。
 * 纯函数，结果页组件与服务端 PDF 模板共用；任何情况下都不把记号原样留给读者：
 * 不成对的记号直接吞掉（那一段按普通文字出），嵌套时里层优先，旧报告没有记号就原样一段。
 */
import { BAZI_MARK } from "@shared/baziDiagnosis";

export type BaziMarkKind = "good" | "warn";

export interface BaziMarkSegment {
  text: string;
  /** null = 普通文字 */
  kind: BaziMarkKind | null;
  /** 是否落在 keyZh（荧光底重点句）里 */
  hl?: boolean;
}

type Token = { t: "text"; text: string } | { t: "open" | "close"; kind: BaziMarkKind; matched?: boolean };

/** 记号本体（容忍记号里夹空白、全半角斜杠）；另有只剩半边括号的残片也一并吞掉 */
const TOKEN_RE = /〔\s*([/／]?)\s*(亮|警)\s*〕/g;
const STRAY_RE = /〔\s*[/／]?\s*(?:亮|警)?\s*(?=$)|〔\s*[/／]?\s*(?:亮|警)(?![^〔]{0,6}〕)|(?<!〔\s*)[/／]\s*(?:亮|警)\s*〕|〔\s*[/／]\s*〕|〔\s*〕/g;

const KIND: Record<string, BaziMarkKind> = { 亮: "good", 警: "warn" };

function tokenize(input: string): Token[] {
  const out: Token[] = [];
  let last = 0;
  TOKEN_RE.lastIndex = 0;
  for (let m = TOKEN_RE.exec(input); m; m = TOKEN_RE.exec(input)) {
    if (m.index > last) out.push({ t: "text", text: input.slice(last, m.index) });
    out.push({ t: m[1] ? "close" : "open", kind: KIND[m[2]!]! });
    last = m.index + m[0].length;
  }
  if (last < input.length) out.push({ t: "text", text: input.slice(last) });
  return out;
}

/** 文本里有没有记号（含残片） */
export function hasBaziMarks(text: string | null | undefined): boolean {
  const s = String(text ?? "");
  if (s.indexOf("〔") < 0) return false;
  TOKEN_RE.lastIndex = 0;
  STRAY_RE.lastIndex = 0;
  return TOKEN_RE.test(s) || STRAY_RE.test(s);
}

/**
 * 解析成一段段：{ text, kind }。配对规则：收尾记号找最近一个同类、还没配上的起头记号；
 * 夹在中间没配上的起头记号作废；找不到起头的收尾记号作废；到文末仍没收尾的起头记号作废。
 */
export function parseBaziMarks(text: string | null | undefined): BaziMarkSegment[] {
  const input = String(text ?? "");
  if (!input) return [];
  if (input.indexOf("〔") < 0) return [{ text: input, kind: null }];
  const tokens = tokenize(input);
  const stack: number[] = [];
  tokens.forEach((tk, i) => {
    if (tk.t === "open") stack.push(i);
    else if (tk.t === "close") {
      for (let k = stack.length - 1; k >= 0; k--) {
        const open = tokens[stack[k]!] as Extract<Token, { t: "open" | "close" }>;
        if (open.kind === tk.kind) {
          open.matched = true;
          tk.matched = true;
          stack.length = k;
          break;
        }
      }
    }
  });
  const out: BaziMarkSegment[] = [];
  const active: BaziMarkKind[] = [];
  const push = (raw: string) => {
    STRAY_RE.lastIndex = 0;
    const clean = raw.replace(STRAY_RE, "");
    if (!clean) return;
    const kind = active.length ? active[active.length - 1]! : null;
    const prev = out[out.length - 1];
    if (prev && prev.kind === kind) prev.text += clean;
    else out.push({ text: clean, kind });
  };
  for (const tk of tokens) {
    if (tk.t === "text") push(tk.text);
    else if (!tk.matched) continue;
    else if (tk.t === "open") active.push(tk.kind);
    else {
      const k = active.lastIndexOf(tk.kind);
      if (k >= 0) active.splice(k, 1);
    }
  }
  return out;
}

/** 去掉记号的纯文本（标题、meta、朗读、检索、aria 用） */
export function stripBaziMarks(text: string | null | undefined): string {
  const s = String(text ?? "");
  if (s.indexOf("〔") < 0) return s;
  return parseBaziMarks(s).map((x) => x.text).join("");
}

/**
 * 记号 + 重点句（keyZh）合在一起的分段：keyZh 按去掉记号后的文字去找（keyZh 自己带记号也先去掉），对不上就不标。
 */
export function markedSegments(text: string | null | undefined, keyZh?: string | null): BaziMarkSegment[] {
  const segs = parseBaziMarks(text);
  const key = stripBaziMarks(keyZh ?? "");
  if (!key) return segs;
  const plain = segs.map((x) => x.text).join("");
  const at = plain.indexOf(key);
  if (at < 0) return segs;
  const end = at + key.length;
  const out: BaziMarkSegment[] = [];
  let pos = 0;
  for (const s of segs) {
    const a = pos;
    const b = pos + s.text.length;
    pos = b;
    const cuts = [a, Math.min(Math.max(at, a), b), Math.min(Math.max(end, a), b), b];
    for (let i = 0; i < 3; i++) {
      const x = cuts[i]!;
      const y = cuts[i + 1]!;
      if (y <= x) continue;
      out.push({ text: plain.slice(x, y), kind: s.kind, ...(x >= at && y <= end ? { hl: true } : {}) });
    }
  }
  return out;
}

/** 与 PDF 分页脚本同一口径的断句：句末标点连同紧跟的收尾引号、括号归上一句 */
const SENTENCE_RE = /[^。！？；]+[。！？；」』”）]*|[。！？；」』”）]+/g;

/**
 * 按句切分（PDF 里长段落要能跨页拆）：每句是一组分段，记号跨句时各句各自带上。
 * 没有句末标点的整段算一句。
 */
export function markedSentences(text: string | null | undefined): BaziMarkSegment[][] {
  const segs = parseBaziMarks(text);
  const plain = segs.map((x) => x.text).join("");
  if (!plain) return [];
  const kinds: (BaziMarkKind | null)[] = [];
  for (const s of segs) for (let i = 0; i < s.text.length; i++) kinds.push(s.kind);
  const ranges: [number, number][] = [];
  SENTENCE_RE.lastIndex = 0;
  for (let m = SENTENCE_RE.exec(plain); m; m = SENTENCE_RE.exec(plain)) ranges.push([m.index, m.index + m[0].length]);
  if (!ranges.length) ranges.push([0, plain.length]);
  return ranges.map(([a, b]) => {
    const out: BaziMarkSegment[] = [];
    let start = a;
    for (let i = a + 1; i <= b; i++) {
      if (i === b || kinds[i] !== kinds[start]) {
        out.push({ text: plain.slice(start, i), kind: kinds[start] ?? null });
        start = i;
      }
    }
    return out;
  });
}

/** 生成记号文本（示例、测试、夹具用） */
export const baziGood = (s: string) => `${BAZI_MARK.goodOpen}${s}${BAZI_MARK.goodClose}`;
export const baziWarn = (s: string) => `${BAZI_MARK.warnOpen}${s}${BAZI_MARK.warnClose}`;

/** 一块数据里（任意深度的字符串）有没有成对的警告记号 */
export function hasWarnMark(value: unknown): boolean {
  if (typeof value === "string") {
    const i = value.indexOf(BAZI_MARK.warnOpen);
    return i >= 0 && value.indexOf(BAZI_MARK.warnClose, i + BAZI_MARK.warnOpen.length) > i;
  }
  if (Array.isArray(value)) return value.some(hasWarnMark);
  if (value && typeof value === "object") return Object.entries(value).some(([k, v]) => k !== "adminOnlyZh" && k !== "adminNotes" && hasWarnMark(v));
  return false;
}

