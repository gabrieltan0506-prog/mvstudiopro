import { language, type Person } from "../dossier";
export type Page = { id: string; title: string; part: string; body: string };
export function escapeText(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
const colors: Record<string, string> = {
  木: "mu",
  火: "huo",
  土: "tu",
  金: "jin",
  水: "shui",
  甲: "mu",
  乙: "mu",
  寅: "mu",
  卯: "mu",
  丙: "huo",
  丁: "huo",
  巳: "huo",
  午: "huo",
  戊: "tu",
  己: "tu",
  丑: "tu",
  辰: "tu",
  未: "tu",
  戌: "tu",
  庚: "jin",
  辛: "jin",
  申: "jin",
  酉: "jin",
  壬: "shui",
  癸: "shui",
  子: "shui",
  亥: "shui",
};
export function glyphs(s: string) {
  return Array.from(s)
    .map(c =>
      colors[c]
        ? '<span class="wx-' + colors[c] + '">' + c + "</span>"
        : escapeText(c)
    )
    .join("");
}
export function prose(s: string) {
  return escapeText(s).replace(
    /[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]/g,
    glyphs
  );
}
export function label(text: string, hint = "") {
  return (
    '<div class="sub">' +
    escapeText(text) +
    "<em>" +
    escapeText(hint) +
    "</em></div>"
  );
}
export function block(title: string, body: string) {
  return (
    '<div class="fr-item"><b>' +
    escapeText(title) +
    "</b><div>" +
    prose(body) +
    "</div></div>"
  );
}
export function link(id: string, text: string) {
  return '<a href="#' + escapeText(id) + '">' + escapeText(text) + "</a>";
}
export function pageHtml(
  p: Page,
  index: number,
  locale?: Person["locale"],
  basic = false,
  tabs?: { attrs: string; rail: string },
  youth = false
) {
  const level = /^(habit-|classic-|topic-|sources-)/.test(p.id) ? "h2" : "h1";
  // 侧签已按章节配好前景色和底色，不能再按图中干支逐字着色。
  const opening =
    '<section id="' +
    p.id +
    '" class="page fr"' +
    (tabs?.attrs ?? "") +
    ">" +
    (tabs?.rail ?? "");
  const page =
    '<div class="band"></div><div class="frame"></div>' +
    '<header><span class="rn">' +
    escapeText(
      basic
        ? ((
            { Ⅰ: "I", Ⅱ: "II", Ⅲ: "III", Ⅳ: "IV", Ⅴ: "V", Ⅵ: "VI" } as Record<
              string,
              string
            >
          )[p.part] ?? p.part)
        : p.part
    ) +
    "</span><" +
    level +
    ">" +
    prose(p.title) +
    "</" +
    level +
    '><span class="en">' +
    link("index", "目錄") +
    "</span></header>" +
    '<div class="body"><div class="zz">' +
    p.body
      .replaceAll("<h2>", '<div class="fr-caption">')
      .replaceAll("</h2>", "</div>") +
    "</div></div>" +
    "<footer><span>" +
    link("months", "逐月") +
    "　／　" +
    (basic ? link("working-map", "做功圖") : link("wellness", "個性化養生")) +
    "　／　" +
    link("medical", youth ? "四時生活" : "預防") +
    "　／　" +
    (basic ? link("alerts", "重大提醒") : link("sources", "查證")) +
    "</span>" +
    "<span>" +
    String(index).padStart(2, "0") +
    "</span></footer></section>";
  const detailed =
    p.id === "guard-map" ||
    p.id === "working-map" ||
    p.id.startsWith("roots-") ||
    p.id === "chapter-workings";
  const localized = page.replace(
    /(^|>)([^<>]+)(?=<|$)/g,
    (_, prefix, s: string) => {
      const text = s
        .replaceAll("32°C", "攝氏 32 度")
        .replaceAll("散步不一定達到", "散步未見得達到")
        .replaceAll("未必", "不見得")
        .replaceAll("不必", "不用")
        .replaceAll("必須", "須")
        .replaceAll("是否一定要", "是否需要")
        .replaceAll("一定要本人在場", "需要本人在場")
        .replaceAll("較遠", "相隔遠")
        .replaceAll("較小", "偏小")
        .replaceAll("較涼", "涼爽")
        .replaceAll("較輕", "減輕")
        .replaceAll("較大處", "突出處")
        .replaceAll("較弱", "偏弱")
        .replaceAll("比較或擇一", "對照或擇一")
        .replaceAll("較通風", "空氣流通")
        .replaceAll("較早", "早")
        .replaceAll("較晚", "晚")
        .replaceAll("較暖", "溫暖")
        .replaceAll("精神較好", "精神好")
        .replaceAll("較舒服", "舒服")
        .replaceAll("半合較穩", "半合穩些");
      const translated = language(locale)(text);
      // 九宫图格和落宫表使用不带“宫”字的简称，避免转字时把卦名当成干支。
      const content =
        p.id === "birth-grid"
          ? translated.replaceAll("干六", "乾六")
          : translated;
      return (
        prefix +
        content.replace(
          detailed
            ? /(?<!自)(?!申请|申請|未必|未见|未見|未來|未来|未能|金额|金額|金钱|金錢|水準|水平|子女|孩子)(?<!现)(?<!現)[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥木火土金水]/g
            : /[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]/g,
          glyphs
        )
      );
    }
  );
  // 合盤關係的文字偶爾也會相鄰出現天干地支。SVG 中只能插入 tspan。
  return (
    opening +
    localized.replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/g, graph =>
      graph.replace(/<(\/?)span\b/g, "<$1tspan")
    )
  );
}
export const printStyles = `
html,body,.fr {font-family:"Songti TC","Source Han Serif TC","Noto Serif CJK TC","Songti SC",serif}
html[lang=zh-Hans] body,html[lang=zh-Hans] .fr{font-family:"Songti SC","Source Han Serif SC","Songti TC",serif}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page a {text-decoration:none;color:inherit}
.fr header {align-items:center;padding-bottom:1.4mm}
.fr header :is(h1,h2){flex:1;color:var(--ink);font-size:17pt;font-weight:600;letter-spacing:1pt;margin:0}.fr-rule{text-wrap:pretty}
.fr header .rn{width:13mm;font:600 10pt Georgia,serif}
.fr header .en,.fr footer,footer{font:9pt "PingFang TC","PingFang SC",sans-serif;color:#705a55;letter-spacing:.6pt}
.fr footer>span:last-child{margin-right:0;font:600 10pt Georgia}
.fr .body{font-size:10.6pt;line-height:1.58;bottom:22mm}
.fr .sub{margin:3.4mm 0 1.6mm;font-size:10.6pt;letter-spacing:1.5pt}
.fr .sub em{font-size:8.8pt;letter-spacing:.35pt;color:#68574e}
.fr .fr-item{display:grid;grid-template-columns:18mm 1fr;gap:2mm;padding:1.55mm 1mm;border-bottom:.25mm solid #e4d1c6;break-inside:avoid}
.fr-item b,.fr-note strong{letter-spacing:.6pt}
.fr .fr-grid{display:grid;grid-template-columns:1fr 1fr;gap:3mm;align-items:stretch}
.fr .fr-card{padding:3mm 3.5mm;background:#f9eee7;border-top:.8mm solid var(--ink)}
.fr .fr-card:nth-child(even){background:#e7edef;border-color:var(--dai)}
.fr .fr-card .fr-caption{font-weight:700;font-size:12pt;color:var(--ink);letter-spacing:.7pt;margin-bottom:1.4mm}
.fr .fr-card p{margin:1mm 0;text-align:left}
.fr .fr-card:nth-child(even) .fr-caption {color:var(--dai)}
.fr .fr-note{font-size:9.2pt;color:#5f4f49;line-height:1.55;margin-top:1.8mm}
.fr .fr-lead{padding:2.3mm 3mm;background:var(--ink);color:#fff9ef;font-size:11.2pt;line-height:1.55;letter-spacing:.2pt}
.fr .fr-times{display:flex;justify-content:space-between;align-items:center;margin-bottom:2mm;color:#493937}
.fr .fr-times span{font-size:9.6pt}
.fr .fr-times b{font-size:11pt}
.fr .fr-calendar{display:grid;grid-template-columns:repeat(7,1fr);gap:.65mm;text-align:center;font-family:Georgia,"PingFang TC",sans-serif;font-variant-numeric:tabular-nums}
.fr-calendar .fr-week{font-size:8pt;line-height:1.7;color:#736157}
.fr-calendar .fr-day{height:8.6mm;display:flex;align-items:center;justify-content:space-between;padding:0 2.4mm}
.fr-calendar .fr-day small{font-size:8.5pt;line-height:1}
.fr-calendar .fr-day strong{font-size:12.7pt;line-height:1;font-weight:600}
.fr .fr-axis{display:flex;gap:1.5mm;align-items:center;justify-content:space-between;font-size:9pt;margin:1.5mm 0}
.fr .fr-key{display:inline-block;padding:0 2mm;line-height:1.75}
.fr .fr-stack{display:grid;gap:1.6mm}
.fr .fr-strip{display:flex;align-items:center;gap:2.5mm;font-size:10pt}
.fr .fr-strip div{flex:1;background:#ecdbd1;height:3.5mm}
.fr .fr-strip i{display:block;height:100%;background:var(--ink)}
.fr .fr-rule{border-left:.75mm solid var(--gold);padding:1mm 0 1mm 3mm;margin:2mm 0}
`;
