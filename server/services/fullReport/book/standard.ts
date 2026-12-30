import type { Report } from "../report";
import { elementOf } from "../engine/structure";
import { escapeText as e } from "./page";

const wishes = {
  木: "願你保留慢慢長大的耐心。今天學會的一點本事，往後或許就能替一個人解難。",
  火: "願你忙了一天回家，也有人為你留一盞燈，願意聽你把今天的故事說完。",
  土: "願你為別人費心的時候，也有人記得問一句，這件事我能替你分擔多少？",
  金: "願你珍惜一路磨出來的眼光，也容許自己偶爾把還沒做完的事留給明天。",
  水: "願你在忙碌之餘，還留著一段能照自己心意度過的時間，走走路，聽聽自己的想法。",
};
export function personalLetter(d: Report, student: boolean, name?: string) {
  const day = d.analysis.cards[2].pillar;
  const near = d.months[0];
  const thought =
    d.kitchen.youth === "parent"
      ? "請替孩子留一頁空白，記下第一次看見、聽見、學會的小事。日子有快有慢，只要你願意停下來聽，孩子就有再試一次的勇氣。"
      : student || d.kitchen.youth === "student"
        ? "選方向時，記得那件讓你下課後還想再琢磨的小事。你可以多試幾次，再決定自己喜歡怎樣的日子。"
        : near.work.level < 0
          ? "碰到事情擠在一起，請別把每一份責任都攬在自己身上。你可以放心開口找人搭把手。"
          : near.money.level < 0
            ? "算過家裡和工作上的開銷，也給自己留一份。哪怕只是和喜歡的人好好吃頓飯，也值得。"
            : "忙著把一件事做好時，也記得回望一路走來的自己。有些進步只有你看得見，一樣值得高興。";
  return (
    '<div class="personal-letter" data-personal-closing="yes"><b>寄語　·　寫給' +
    e(name?.trim() || (d.kitchen.youth === "parent" ? "陪伴孩子的你" : "你")) +
    "</b><div>" +
    e(thought + wishes[elementOf(day[0])]) +
    "</div></div>"
  );
}
const tones = {
  mu: ["#137049", "#94efaf"],
  huo: ["#b12f28", "#ff9a88"],
  tu: ["#926014", "#ffcf72"],
  jin: ["#596578", "#eef3ff"],
  shui: ["#115fa8", "#8ad6ff"],
};
export const guideStyle =
  `
html[lang="zh-Hans"]{--song:BookLatin,"Songti SC","Source Han Serif SC","Noto Serif CJK SC",serif}
html[lang="zh-Hant"]{--song:BookLatin,"Songti TC","Source Han Serif TC","Noto Serif CJK TC",serif}
.page,.page *{font-family:var(--song)!important}
.personal-letter{border-top:.3mm solid var(--gold);padding-top:2.4mm;margin-top:3mm;font-size:10.8pt;line-height:1.6}
.personal-letter b{color:var(--ink);font-size:12.5pt;letter-spacing:1pt}
.bc-trend>div:last-child{white-space:nowrap;font-size:9pt}
.fr-calendar .fr-day{position:relative}
.fr-calendar .fr-day:has(.day-signal){padding-bottom:2.7mm}
.fr-calendar .fr-day .day-signal{position:absolute;bottom:.4mm;font-size:7pt}
:where(#guard-map,#working-map) span[class^="wx-"]{display:inline}
` +
  Object.entries(tones)
    .map(
      ([key, [light, dark]]) => `
:is(#guard-map,#working-map) .wx-${key}{color:${light};fill:currentColor;font-weight:600;display:inline}
:is(#guard-map,#working-map) :is(.gm-center,.gm-node:not(.gm-soft),text[fill="#fffaf0"]) .wx-${key}{color:${dark}}
`
    )
    .join("");
