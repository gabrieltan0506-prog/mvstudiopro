import { outerStems } from "./bazi/yinHidden";
import { marksAt } from "./bazi/yinMarks";

import { coloredStems, symbolCss, godInk } from "./qimenInk";

type Room = {
  n: number;
  pressure: boolean;
  horse: boolean;
  void: boolean;
  god: string;
  sky: string;
  ground: string;
  door: string;
  star: string;
};

// W01 ¶45–46，W09 ¶4240–4260。盘面分列天地明干与寄干，隐干不标。
// 这是展示对照，不改变择时、应期或试转的判定对象。
export function stemMark(c: Room, g: string) {
  const marks = marksAt(c.n, c, g);
  return marks.includes("击刑") ? "刑" : marks.includes("入墓") ? "墓" : "";
}
export function faceLines(
  c: Room,
  chief: boolean,
  escape: (word: string) => string,
  { traditional = false, marks = true, yin = true } = {}
) {
  const mark = (word: string) =>
    word ? `<span class="qf-harm">${word}</span>` : "";
  const stem = (g: string) =>
    g
      ? `<span>${coloredStems(g)}${marks && yin ? mark(stemMark(c, g)) : ""}</span>`
      : "<span></span>";
  const jia = chief && marks && yin && stemMark(c, "甲") ? mark("墓") : "";
  const row = (sky: boolean) => {
    const pair = sky ? c.sky : c.ground;
    const key = sky ? c.star : c.door;
    const name = sky ? "天" + key : key + (traditional ? "門" : "门");
    return `<span class="qf-line" data-plane="${sky ? "sky" : "ground"}">${stem(pair[1])}<span><span data-symbol="${key}" style="${symbolCss(key)}">${escape(name)}</span>${!sky && marks && c.pressure ? mark("迫") : ""}</span>${stem(pair[0])}</span>`;
  };
  return (
    `<span class="qf-god" style="color:${godInk[c.god]}">${escape(c.god)}${jia}${chief ? `<span class="qf-bird" data-symbol="禽" style="${symbolCss("禽")}">禽</span>` : ""}${marks && c.void ? '<span class="qf-void" aria-label="空亡">○</span>' : ""}</span>` +
    row(true) +
    row(false)
  );
}

export const compass = [
  "",
  "正北",
  "西南",
  "正东",
  "东南",
  "中",
  "西北",
  "正西",
  "东北",
  "正南",
];
export const horseCorner = (n: number) =>
  (({ 4: "1/1", 2: "1/5", 8: "5/1", 6: "5/5" }) as Record<number, string>)[n];
export function horseLabel(cells: Room[], word = "马") {
  const n = cells.find(x => x.horse)?.n;
  return n && horseCorner(n)
    ? `<span data-horse="${n}" style="grid-area:${horseCorner(n)}">${word}</span>`
    : "";
}
export function edgeLabels(board: Parameters<typeof outerStems>[0]) {
  return outerStems(board)
    .map(({ n, text }) => {
      if (!/^[戊己庚辛壬癸丁丙乙／]+$/.test(text)) throw Error("暗干不明");
      return `<span data-outer="${n}" aria-label="暗干${text}">${text}</span>`;
    })
    .join("");
}

// 明留外圈空间，避免窄屏、印刷页及相邻格截断暗干。
const order = [4, 9, 2, 3, 5, 7, 8, 1, 6];
export const faceCss = `
[data-face][data-face] {
  --rim:1.25em;font-family:"PingFang SC","Hiragino Sans GB","Noto Sans CJK SC",sans-serif;display:grid;gap:0;padding:0;outline:0;border:none;
  background:white;grid-template-columns:var(--rim) repeat(3,minmax(0,1fr)) var(--rim);
  grid-template-rows:var(--rim) repeat(3,auto) var(--rim);line-height:1.32;
}
[data-face] > [data-outer] {
  align-self:center;justify-self:center;display:block;white-space:nowrap;
  font-weight:400;font-size:.8em;line-height:1.15;color:#555;letter-spacing:0;
}
[data-face] > [data-outer]:not([data-outer="9"]):not([data-outer="1"]){writing-mode:vertical-rl}
${order
  .map((n, i) => {
    const r = 2 + Math.floor(i / 3),
      c = 2 + (i % 3);
    return `[data-face]>[data-slot="${n}"]{grid-area:${r}/${c}}
 [data-face]>[data-outer="${n}"]{grid-area:${c === 3 ? (n === 9 ? 1 : 5) : r}/${c === 3 ? 3 : c === 2 ? 1 : 5}}`;
  })
  .join("\n")}
[data-face][data-face]>[data-slot]{
 min-width:0;border-radius:0;display:grid;grid-template-rows:39% 30% 31%;grid-template-columns:100%;
 align-items:center;justify-content:center;align-content:center;box-sizing:border-box;
 padding:0;gap:0;text-align:center;position:relative;
 border:0;box-shadow:inset 0 0 0 .5px #dedede;background:white;line-height:1.2;letter-spacing:0;
 font-family:inherit;font-weight:400;font-size:inherit;aspect-ratio:1;width:100%;
}
[data-face][data-face]>[data-slot="5"]{grid-template-rows:100%;align-items:end;padding:0 0 .86em;text-align:right;padding-right:1.18em}
[data-face] .qf-line{position:relative;width:100%;display:grid;grid-template-columns:31% 38% 31%;align-items:start;white-space:nowrap;text-align:center}
[data-face] .qf-god{display:block;position:relative;font-size:1em;white-space:nowrap;font-weight:400}
[data-face] .qf-void,[data-face] .qf-bird{position:absolute;right:12%;top:0;color:#787878}
[data-face] .qf-bird{left:9%;right:auto;top:12%;font-size:.76em}
[data-face] .qf-line{min-height:1.89em}
[data-face] .qf-harm{font-size:.65em;line-height:1.05;color:#c32920;font-weight:500;display:block}
[data-face] .qf-line>span:first-child:empty+span .qf-harm{position:absolute;left:0;width:31%;top:0;line-height:1.75;font-size:.68em;font-weight:600}
[data-face] .qf-god .qf-harm{font-size:.55em;position:absolute;top:100%;left:0;width:100%}
[data-face] .qf-note{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;white-space:nowrap}
[data-face]>[data-outer]{font-family:inherit}
[data-face] .qf-line>span,[data-face] .qf-god{letter-spacing:0;text-indent:0}
[data-face] .qf-line>span{display:block}
[data-face][data-face]>[data-slot].is-target{box-shadow:inset 0 0 0 1px #cfb577}
[data-face][data-face]>[data-slot].current{outline:none;box-shadow:inset 0 0 0 1px #acbdb4}
[data-face][data-face]>button[data-slot]:focus-visible{outline:2px solid #316cbe;z-index:1}
[data-face]>[data-horse]{align-self:center;justify-self:center;color:#f44331;font-size:.78em}
`;
