import { elementTabs, elementStyle } from "./elementTabs";
import { createHash } from "node:crypto";
import { validBookId, type BookOrder } from "../language";
import { bookLimits } from "./limits";
import { compactPages, compactStyle } from "./compact";
import { capacityPages } from "./capacity";
import { arrangementPages, arrangementStyle } from "./arrangements";
import { paper } from "./paper";
import {
  escapeText as e,
  prose,
  glyphs,
  pageHtml,
  block,
  link,
  label,
  printStyles,
  type Page,
} from "./page";
import { yearMatrix, overview, analysisPages, analysisStyle } from "./analysis";
import { healthPages, healthStyle } from "./health";
import { monthBundle } from "./month";
import { timeline, timeStyle } from "./timeline";
import { annotations } from "./annotations";
import {
  privateContext,
  language,
  type Libraries,
  type ReaderKey,
} from "../dossier";
import { createFullReport, type ReportInput, type Report } from "../report";

import { elementOf } from "../engine/structure";
import { lastDay } from "./month";

type Cover = {
  subjectId: string;
  pillars: string[];
  image: string;
  title: string;
  subtitle: string;
  verse: string;
  name: string;
  heading: string;
  birth: string;
  luck: string;
  horizontal: string;
  right: string;
  left: string;
  signature: string;
  working?: import("./workingMap").Working;
};
type Edition = {
  business: unknown;
  almanac: unknown;
  depth: unknown;
  cover: Cover;
  windows: unknown;
};
function front(d: Report, input: ReportInput, cover?: Cover) {
  if (
    cover &&
    (cover.subjectId !== input.subjectId ||
      cover.pillars.join("/") !== input.pillars.join("/") ||
      !/^data:image\/(?:jpeg|png);base64,[a-zA-Z0-9+/]+=*$/.test(cover.image))
  )
    throw Error("封面與命主不符");
  const txt = language(d.locale);
  const c = (s: string) => e(txt(s));
  const title = cover?.title ?? input.pillars[2] + "日　命理細斷";
  const sub = cover?.subtitle ?? "四 時 行 記";
  const verse = cover?.verse ?? d.analysis.chapters[0].title;
  const first = d.months[0],
    last = d.months.at(-1)!;
  const basic = d.scope === "basic";
  const phases = d.annualPeriods.flatMap(p => p.phases);
  const luck = phases.filter(
    (p, i) =>
      i === 0 ||
      p.luck !== phases[i - 1].luck ||
      p.active !== phases[i - 1].active ||
      p.early !== phases[i - 1].early
  );
  const briefLuck = luck
    .map(
      (p, i) =>
        (i ? p.start + " 起 " : "") +
        p.luck +
        (p.early ? " 提前看" : " 看") +
        p.active
    )
    .join("　→　");
  const front =
    '<section id="cover" class="page cover cover2 onD">' +
    (cover ? '<img class="cv2-img" src="' + cover.image + '">' : "") +
    '<div class="cv2-top"></div><div class="cv2-bot"></div><div class="cv2-frame"></div>' +
    '<div class="cv-k">' +
    c(cover?.heading ?? "命 理 細 斷　·　尊 享 版") +
    '</div><div class="cv-t">' +
    c(title) +
    "</div>" +
    '<div class="cv-ss">' +
    c(sub) +
    '</div><div class="cv-sx">' +
    c(verse) +
    "</div>" +
    '<div class="cv-who"><span>' +
    c("命 主") +
    "</span>" +
    c(cover?.name ?? "個 人 本") +
    "</div>" +
    '<div class="cv-meta"><div><b>' +
    c("命　造") +
    "</b>" +
    input.pillars.map(glyphs).join(" · ") +
    "　" +
    c(cover?.birth ?? "") +
    "</div>" +
    "<div><b>" +
    c("現　運") +
    "</b>" +
    prose(
      txt(
        basic
          ? briefLuck
          : (cover?.luck ??
              input.luck
                .filter(l => l.start <= last.endExclusive)
                .slice(-2)
                .map(l => l.start + " 起 " + l.pillar)
                .join("　→　"))
      )
    ) +
    "</div>" +
    "<div><b>" +
    c("範　圍") +
    "</b>" +
    c(
      first.start +
        " 至 " +
        lastDay(last.endExclusive) +
        (basic
          ? "　·　二十四個節月　／　" +
            d.years[0].year +
            " 至 " +
            d.years.at(-1)!.year +
            " 逐年細看"
          : "　·　七十三個節月　·　流日總分與個性化養生")
    ) +
    "</div></div></section>" +
    '<section id="dedication" class="page dedi"><div class="band"></div><div class="frame"></div>' +
    '<div class="dd-hp">' +
    c(cover?.horizontal ?? "知時有序") +
    '</div><div class="dd-col dd-r">' +
    c(cover?.right ?? "四時有序觀寒暑") +
    "</div>" +
    '<div class="dd-col dd-l">' +
    c(cover?.left ?? "萬事從容辨始終") +
    '</div><div class="dd"><div class="dd2" style="color:var(--ink)">' +
    c(sub) +
    "</div>" +
    '<div class="dd3">' +
    c(verse) +
    '</div></div><div class="dd-sign">' +
    c(cover?.signature ?? "個人珍藏") +
    "</div></section>";
  return {
    title: txt(title),
    front: basic ? front.slice(0, front.indexOf("</section>") + 10) : front,
  };
}

function palette(d: Report) {
  const colors = {
    木: ["#24554a", "#e4eee7"],
    火: ["#7a2320", "#faeee8"],
    土: ["#734326", "#f1e6da"],
    金: ["#36495a", "#e7edef"],
    水: ["#203e59", "#e2edf1"],
  };
  const cards = d.analysis.cards;
  const main = elementOf(cards.find(q => q.root)?.branch ?? cards[2].pillar[0]);
  const accent = elementOf(
    d.analysis.noble[0] ??
      cards.find(
        c =>
          elementOf(c.pillar[0]) ===
          ({ 木: "水", 火: "木", 土: "火", 金: "土", 水: "金" } as const)[main]
      )?.pillar[0] ??
      cards[2].branch
  );
  return (
    ":root{--personal-ink:" +
    colors[main][0] +
    ";--personal-accent:" +
    colors[accent][0] +
    ";--ink:" +
    colors[main][0] +
    ";--dai:" +
    colors[accent][0] +
    ";--paper2:" +
    colors[accent][1] +
    "}" +
    ".page .fr-card:nth-child(even),.fr .fr-chip:nth-child(odd),.fr .fr-trio>div:nth-child(2){background:var(--paper2)}" +
    ".page:not(.cover) .band{background:linear-gradient(180deg,var(--ink),var(--gold))}"
  );
}
function directories(d: Report, content: Page[]) {
  const indexOf = (id: string) => {
    const n = content.findIndex(p => p.id === id);
    if (n < 0) throw Error("章節索引未連接 " + id);
    return String(n + 6).padStart(2, "0");
  };
  const section = (id: string, title: string) =>
    "<div><b>" + indexOf(id) + "</b>" + link(id, title) + "</div>";
  const ix: Page = {
    id: "index",
    part: "Ⅰ",
    title: "全書目錄",
    body:
      '<div class="fr-lead">先讀原局，再從年份、月份或眼前的問題查到行動。</div>' +
      label("原局與取用", "第 4 頁說明讀法　第 5 頁可直達任一流月") +
      '<div class="fr-dir">' +
      d.analysis.chapters
        .map(c => section("chapter-" + c.id, c.title))
        .join("") +
      "</div>" +
      label("時間與行動", "依立春分年，交節分月") +
      '<div class="fr-dir">' +
      section("capacity-map", "承載與逐年三關") +
      section("action-index", "重要安排檢查表") +
      section("durations", "佩戴與擺放日曆") +
      section("annual-chart", "七年對照") +
      section("follow-up", "期後跟進") +
      d.years
        .map(y =>
          section(
            "year-" + y.year,
            y.year + " " + y.pillar + "　" + y.work.label
          )
        )
        .join("") +
      "</div>" +
      label("個性化養生", "以正規醫療診斷為依據") +
      '<div class="fr-dir">' +
      section("wellness", "個性化養生") +
      section("medical", "中西醫對照") +
      section("sources", "查證索引") +
      section("closing", "三線合看") +
      "</div>" +
      '<div class="fr-axis">' +
      link("guide", "讀法與圖例　→") +
      link("months", "七十三個節月　→") +
      "</div>",
  };
  const w = d.weights;
  const guide: Page = {
    id: "guide",
    title: "怎樣讀這份命書",
    part: "Ⅰ",
    body:
      '<div class="fr-lead">把已知的日期、傳統的推演與現實的決定分開看。</div>' +
      label("日期怎樣分", "東八區　／　公曆日期") +
      block(
        "年份",
        "由立春起算。一月小寒仍屬上一個干支年。年內換運的月份，先看各段生效日期。"
      ) +
      block(
        "月份",
        "一個節月從交節當天到下次交節前一天。日格按當天結束時所屬節月排列，交節時分為推算約值，與曆表可相差少許。期後跟進不另列日分。"
      ) +
      block(
        "事件",
        "大運與流年各看原局。再看流月如何牽動當年和本命。變化沒有現實條件承接，就不當作已發生。"
      ) +
      label("流日只讀一個總分", "編者的日程對照尺度　／　0 至 100") +
      '<div class="fr-weight">' +
      [
        ["大運", w.luck],
        ["流年", w.annual],
        ["流月", w.month],
        ["流日", w.day],
      ]
        .map(
          ([k, n]) =>
            '<div style="flex:' +
            n +
            '">' +
            k +
            "<br>" +
            Number(n) * 2 +
            "%</div>"
        )
        .join("") +
      "</div>" +
      block(
        "讀法",
        "以 50 為中間位置，綜合承載、工作、收支與家庭的支持和牽制。歲運為主，日的變動幅度很小。分數接近時，依手上的條件排先後。"
      ) +
      block(
        "限度",
        "這是本冊自訂的對照方法，沒有用歷史資料驗證預測力。不能將數字讀成成功率、投資勝率、疾病風險或擇醫時間。"
      ) +
      label("記號與用色", "同一個字在各章都依五行上色") +
      '<div class="fr-axis">' +
      [
        "木 甲乙寅卯",
        "火 丙丁巳午",
        "土 戊己辰戌丑未",
        "金 庚辛申酉",
        "水 壬癸亥子",
      ]
        .map(v => "<b>" + glyphs(v) + "</b>")
        .join("") +
      "</div>" +
      block(
        "熱力表",
        "月表的玫瑰色表示先處理牽制，淺色提醒核實條件，金色表示可談落實。流日色階另見各月下方。"
      ) +
      '<div class="fr-note">' +
      link("months", "按月份讀　→") +
      "　" +
      link("wellness", "個性化養生　→") +
      "</div>",
  };
  const rows = d.years
    .map(
      y =>
        '<div class="fr-monthrow"><b>' +
        link("year-" + y.year, y.year + " " + y.pillar) +
        "</b><div>" +
        d.months
          .filter(m => m.year === y.year)
          .map(
            m =>
              '<a href="#m-' +
              m.id +
              '">' +
              m.id.slice(2).replace("-", ".") +
              "　" +
              m.pillar +
              "<br>" +
              indexOf("m-" + m.id) +
              " 頁</a>"
          )
          .join("") +
        "</div></div>"
    )
    .join("");
  const months: Page = {
    id: "months",
    part: "Ⅰ",
    title: "七十三個流月　·　查頁表",
    body:
      '<div class="fr-lead">每格上方是公曆年、月與月柱，下方是頁碼。點格子進入當月。</div>' +
      rows +
      '<p class="fr-note">每行從立春所在的節月起算，最後一格可能是翌年一月。首尾兩年只列本冊涵蓋的月份。</p>',
  };
  return [ix, guide, months];
}
const style = `
.fr-dir {display:grid;grid-template-columns:1fr 1fr;gap:1.5mm 3mm}
.fr-dir>div{padding:1.8mm 1.4mm;border-bottom:.2mm solid #d6c3bc;display:flex;align-items:center;gap:2.5mm}
.fr-dir b{min-width:7.5mm;font:12pt Georgia}.fr-monthrow{display:grid;grid-template-columns:21mm 1fr;align-items:center;padding:1.1mm 0;border-bottom:.3mm solid #ceb199}
.fr-monthrow>div{display:grid;grid-template-columns:repeat(6,1fr);gap:.65mm}
.fr-monthrow a{text-align:center;line-height:1.35;font-size:8.7pt;background:#efddd1;padding:.9mm 0}
.fr-monthrow:nth-child(even) a{background:var(--paper2)}.fr-monthrow b{font-size:9.6pt}
.fr-weight{display:flex;gap:.8mm;text-align:center;font-size:9pt}
.fr-weight>div{background:var(--ink);color:#fffaef;padding:2mm 0;min-width:12mm}
.fr-weight>div:nth-child(even){background:var(--dai)}
.fr .fr-note,.fr .fr-card p,.fr .fr-item div{text-wrap:pretty}
.fr .fr-lead{text-wrap:pretty}.fr .fr-card .fr-caption{text-wrap:balance}
.cover2 .cv-meta{font-size:7.8pt}.cover2 .cv2-bot{height:33mm}.fr .fr-text{overflow-wrap:anywhere}
`;
export function fromIssueDay(d: Report, start: string): Report {
  const m = d.months[0],
    year = d.annualPeriods[0];
  if (!m.days.some(day => day.date === start))
    throw Error("出書日不在首個節月內");
  if (start === m.start) return d;
  const remaining = <T extends { start: string; endExclusive: string }>(
    parts: T[]
  ) =>
    parts
      .filter(p => p.endExclusive > start)
      .map(p => (p.start < start ? { ...p, start } : p));
  const current = {
    ...m,
    start,
    phases: remaining(m.phases),
    days: m.days.filter(t => t.date >= start),
    attention: m.attention
      .filter(a => a.end >= start)
      .map(a => (a.start < start ? { ...a, start } : a)),
    appointments: m.appointments?.filter(a => a.date >= start),
    terms: m.terms.filter(
      (_, i) => !m.terms[i + 1] || m.terms[i + 1].at.slice(0, 10) > start
    ),
  };
  return {
    ...d,
    months: [current, ...d.months.slice(1)],
    annualPeriods: [
      { ...year, start, phases: remaining(year.phases) },
      ...d.annualPeriods.slice(1),
    ],
  };
}

export function renderBook(
  reader: ReaderKey,
  input: ReportInput,
  lib: Libraries,
  opt: BookOrder & {
    // 由出票时的北京时间确定，重读旧书不随系统时间移动。
    issueDay?: string;
    edition?: Edition;
    answers?: unknown;
    privateBookOwner?: string;
    scope?: "basic" | "extended";
  } = {}
) {
  const x = opt.edition;
  const { orderId, commission } = opt;
  const full = createFullReport(
    reader,
    input,
    lib,
    opt.answers,
    x?.windows,
    opt.privateBookOwner,
    opt.scope,
    { orderId, commission }
  );
  const extra = annotations(input, full, full.explanations, x);
  // 校验和节气推算使用完整节月。只有新发的精简本按出书日截取。
  const d =
    opt.issueDay !== undefined && full.scope === "basic"
      ? fromIssueDay(full, opt.issueDay)
      : full;
  const opening = front(d, input, x?.cover);
  const assembleOrder = (pages: Page[]) => {
    const book = assemble(d, opening, pages);
    // 無單號的舊稿不共用快取。鍵只供服務端使用，命書與預覽不含命主或訂單識別。
    const cacheKey = validBookId(orderId)
      ? createHash("sha256")
          .update(
            JSON.stringify([input.subjectId, orderId, d.version, d.locale])
          )
          .update(book.html)
          .digest("hex")
      : null;
    return { ...book, languages: d.languages, cacheKey };
  };
  if (d.scope === "basic") {
    const all = compactPages(
      d,
      extra,
      x?.cover,
      bookLimits(privateContext(reader, input, opt.answers).preferences)
    );
    return assembleOrder(all);
  }
  const base = analysisPages(d, extra);
  const [durations, rooms, ledger] = arrangementPages(d, extra);
  base.splice(base.findIndex(p => p.id === "read-wealth") + 1, 0, ledger);
  const chronological = timeline(d, extra);
  chronological.splice(
    chronological.findIndex(p => p.id === "changes"),
    0,
    durations,
    rooms
  );
  const pages = [
    ...base,
    ...capacityPages(d),
    overview(d),
    ...chronological,
    ...d.months.flatMap(monthBundle),
    ...healthPages(d),
  ];
  const last = d.months.at(-1)!;
  const handover: Page = {
    id: "follow-up",
    title: "期後跟進　·　把手上的事收好",
    part: "Ⅵ",
    body:
      '<div class="fr-lead">流日總分列到 ' +
      lastDay(last.endExclusive) +
      "。以下只跟進期末已經在做的事。</div>" +
      label("先核對原來的約定", "從最後一個節月回頭查") +
      '<div class="fr-trio">' +
      d.analysis.careerLines
        .map(
          t =>
            "<div><b>" +
            e(t.title.split("｜")[0]) +
            "</b><br>" +
            prose(t.review) +
            "</div>"
        )
        .join("") +
      "</div>" +
      (extra.followUp
        ? extra.followUp
            .map(
              f =>
                label(f.title, f.date) +
                '<p class="fr-text">' +
                prose(f.text) +
                "</p>"
            )
            .join("")
        : label(
            "從 " + last.endExclusive + " 起",
            "後續沒有另訂日期時，按實際進度跟進"
          ) +
          d.analysis.careerLines.map(t => block(t.title, t.plan)).join("") +
          label("處理沒有定案的事", "以下只在現實條件出現時採用") +
          last.events
            .map(t => block(t.theme, t.trigger + "時，" + t.review))
            .join("")) +
      '<div class="fr-axis">' +
      link("m-" + last.id, "最後一個流月") +
      link("changes", "回查日期表") +
      link("closing", "三線合看") +
      "</div>",
  };
  pages.splice(
    pages.findIndex(p => p.id === "wellness"),
    0,
    handover
  );
  const closing: Page = {
    id: "closing",
    part: "Ⅸ",
    title: "三線合看　·　做完再核對",
    body:
      '<div class="fr-lead">每個月結束時，留下三份能核對的記錄。</div>' +
      d.analysis.careerLines
        .map(
          c => label(c.title) + block("當時", c.plan) + block("現在", c.review)
        )
        .join("") +
      yearMatrix(d) +
      label("下一步", "按實情調整") +
      block("工作", "回看對方實際簽收了什麼，寫下下次需要先問的一個問題。") +
      block(
        "家裡",
        "重看答應家人的時間與已約的事情。若與工作重疊，先告知受影響的人。"
      ) +
      block(
        "日常",
        "只留一項能做到的習慣。把做不到的原因寫下來，下一週換一個時段再試。"
      ) +
      '<div class="fr-axis">' +
      link("index", "回到目錄") +
      link("months", "查流月表") +
      "</div>",
  };
  pages.push(closing);
  const all = [...directories(d, pages), ...pages];
  return assembleOrder(all);
}
// 僅為基本版的拉丁字母、數字及標點優先使用本機 Times，保留各中文樣式。
function latin(css: string) {
  return (
    [400, 700]
      .map(
        w =>
          `@font-face{font-family:BookLatin;font-weight:${w};src:local("Times New Roman${w === 700 ? " Bold" : ""}"),local("TimesNewRomanPS${w === 700 ? "-Bold" : ""}MT");unicode-range:U+0020-007E,U+00B0,U+2013}`
      )
      .join("") +
    css.replace(
      /(font-family:\s*|\bfont:\s*[^;}]*?\d(?:pt|px|mm|em)(?:\/[.\d]+)?\s+)(?!BookLatin)/gi,
      "$1BookLatin,"
    )
  );
}
function assemble(d: Report, opening: ReturnType<typeof front>, all: Page[]) {
  const basic = d.scope === "basic";
  const tabs = basic ? elementTabs(d, all) : undefined;
  const css =
    paper +
    printStyles +
    analysisStyle +
    timeStyle +
    arrangementStyle +
    healthStyle +
    style +
    palette(d);
  const html =
    '<!doctype html><html lang="' +
    d.locale +
    '"><head><meta charset="UTF-8"><title>' +
    e(opening.title) +
    "</title><style>" +
    (basic ? latin(css + compactStyle + elementStyle) : css) +
    "</style></head><body>" +
    opening.front +
    all
      .map((p, i) =>
        pageHtml(p, i + (basic ? 2 : 3), d.locale, basic, tabs?.(i))
      )
      .join("") +
    "</body></html>";
  const ids = Array.from(html.matchAll(/\bid="([^"]+)"/g)).map(m => m[1]);
  const keys = new Set(ids);
  if (
    keys.size !== ids.length ||
    Array.from(html.matchAll(/href="#([^"]+)"/g)).some(a => !keys.has(a[1]))
  )
    throw Error("書內跳轉缺頁或重號");
  return {
    html,
    order: ["cover", ...(basic ? [] : ["dedication"]), ...all.map(p => p.id)],
    version: d.version,
  };
}
