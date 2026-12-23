import { block, escapeText as e, label, link, type Page } from "./page";
import type { Report } from "../report";
import type { SeasonTerm } from "../seasons/verify";

const chapter = "Ⅶ";
const heads: Record<string, string> = {
  diet: "飲食",
  activity: "運動",
  sleep: "起居",
  stress: "情志",
  cold: "天冷",
  sun: "防曬",
  heat: "炎熱",
  infection: "感染",
  foodSafety: "食安",
  screening: "篩檢",
  vaccination: "接種",
};
const card = (name: string, s: string) =>
  '<div class="fr-card"><h2>' + e(name) + "</h2><p>" + e(s) + "</p></div>";
const seasonalRef = (id: string) => "s-" + id;
const clinicalRef = (id: string) => "c-" + id;
const section = (name: string, body: string) =>
  '<div class="fr-card"><h2>' + name + "</h2>" + body + "</div>";
const grid = (body: string) => '<div class="fr-grid">' + body + "</div>";
const note = (text: string) => '<div class="fr-note">' + text + "</div>";
function refs(d: Report) {
  const list = [
    ...Object.entries(d.reference.seasons.sources).map(([id, s]) => ({
      id: seasonalRef(id),
      title: s.title,
      by: s.publisher,
      version: s.version,
      url: s.url,
      date: s.checkedAt,
      region: s.region,
      detail: s.scope,
    })),
    ...d.reference.prevention.sources.map(s => ({
      id: clinicalRef(s.id),
      title: s.title,
      by: s.issuer,
      version: s.version,
      url: s.url,
      date: s.checkedAt,
      region: s.region,
      detail: s.locator,
    })),
  ];
  const cite = (ids: string[]) =>
    Array.from(new Set(ids))
      .map(id => {
        const i = list.findIndex(s => s.id === id);
        if (i < 0) throw Error("來源缺漏");
        return link(id, "〔" + (i + 1) + "〕");
      })
      .join("");
  const pages: Page[] = [];
  const count = Math.ceil(list.length / 6);
  for (let j = 0; j < count; j++) {
    const start = Math.floor((j * list.length) / count),
      end = Math.floor(((j + 1) * list.length) / count);
    const cells = list
      .slice(start, end)
      .map(
        (s, i) =>
          '<div class="fr-source" id="' +
          s.id +
          '"><div class="fr-num">' +
          String(i + start + 1).padStart(2, "0") +
          '</div><div><b><a href="' +
          e(s.url) +
          '">' +
          e(s.title) +
          "</a></b>" +
          "<div>" +
          e(s.by + "　·　" + s.region + "　·　" + s.version) +
          "</div>" +
          note(
            e(s.detail) +
              "　／　查核 " +
              s.date +
              "　·　" +
              e(new URL(s.url).hostname)
          ) +
          "</div></div>"
      )
      .join("");
    pages.push({
      part: "Ⅷ",
      title:
        "查證索引　" +
        String(start + 1).padStart(2, "0") +
        " — " +
        String(end).padStart(2, "0"),
      id: j ? "sources-" + j : "sources",
      body:
        '<div class="fr-lead">沿著頁內的編號查出處。連網可點篇名查閱。《素問》請在原頁搜尋篇名。</div>' +
        cells +
        note(
          '節氣時刻採東八區推算。交節日期可另查 <a href="https://www.hko.gov.hk/tc/gts/time/conversion.htm">香港天文台《公曆與農曆對照表》</a>。'
        ),
    });
  }
  return { cite, pages };
}

export function healthPages(d: Report): Page[] {
  const { seasons: s, prevention: med } = d.reference;
  const { cite, pages: sources } = refs(d);
  const pages: Page[] = [];
  const chapterMap = Object.entries(s.passages);
  const primary = s.passages.routine;
  const carry = d.months.filter(m => m.appointments?.length);
  const schedule = !d.appointmentsKnown
    ? "未提供已約日程。若已有醫療安排，按原定日期預留交通與休息時間。"
    : carry.length
      ? "已提供的日程分列在所屬流月，照原預約時間辦理。"
      : "這段期間沒有填入預約。";
  const pairs: [string, number, number][] = [
    ["午休走動與雨天備案", 0, 1],
    ["出門防曬與路面安全", 3, 17],
    ["外勤午餐與備用食材", 8, 19],
    ["生熟分開與便當保冷", 5, 7],
    ["起床時間與睡前收工", 2, 23],
    ["臥室冷暖與晚間用眼", 9, 14],
    ["避熱、休息與改期", 6, 11],
    ["戶外行程看體感", 10, 12],
    ["寒潮通勤與換乾衣", 18, 22],
    ["久坐打斷與午間散步", 20, 15],
    ["探訪家人與聚餐分工", 4, 21],
    ["收工後與家人相處", 13, 16],
  ];
  const fit = d.months[0].terms[0].plan;
  const intro = [
    '<div class="fr-grid">',
    ...pairs.map(
      ([title], i) =>
        '<div class="fr-chip">' + link("habit-" + i, title) + "</div>"
    ),
    "</div>",
  ].join("");
  pages.push({
    id: "wellness",
    part: chapter,
    title: "個性化養生",
    body:
      '<div class="fr-lead">從目前能改變的一件事開始。　<small>（以正規醫療診斷為依據）</small></div>' +
      label("按生活需要查做法", "每個情境都可以回到自己的月曆") +
      intro +
      label("先讀一句原文", "《黃帝內經·素問》〈" + primary.chapter + "〉") +
      '<div class="fr-rule"><b>「' +
      e(primary.quote) +
      "」</b>　" +
      e(primary.plain) +
      cite([primary.sourceId, primary.corroborationId].map(seasonalRef)) +
      "</div>" +
      block("讀法", s.method) +
      block("地域", s.scope) +
      block("先核對", s.safety) +
      label("這份日曆怎樣用", "每天挑一項，每週回看一次") +
      block("每日", fit.routine + (d.note ?? "")) +
      block("每週", d.months[0].terms[0].plan.check) +
      block(
        "日程",
        schedule +
          (d.appointmentsOutside
            ? "另有 " + d.appointmentsOutside + " 項在本冊期間之外。"
            : "")
      ) +
      note("遇到警訊依醫療指引及時求助。預約、就醫與服藥不按流日分數調整。"),
  });
  for (const [id, t] of chapterMap) {
    if (id === "routine") continue;
    const group = s.terms.filter(term => term.passageId === id);
    const season = group[0].season;
    const topicTitle = (
      {
        spring: "活動從哪一小段開始",
        summer: "忙時怎樣安頓情緒",
        autumn: "收工後留一段安靜時間",
        winter: "冷天怎樣安排外出",
      } as Record<string, string>
    )[id];
    const cells = group
      .map(
        v =>
          '<div class="fr-timeline"><b>' +
          link("term-" + v.longitude, heads[v.focus]) +
          "</b><span>" +
          e(v.climate) +
          "</span><span>" +
          e(v.track) +
          "</span></div>"
      )
      .join("");
    pages.push({
      id: "classic-" + id,
      part: chapter,
      title: topicTitle,
      body:
        '<div class="fr-lead">' +
        e("《素問》〈" + t.chapter + "〉　「" + t.quote + "」") +
        "</div>" +
        label("放回原文看", "節引及白話分列") +
        block("白話", t.plain) +
        block("適用", t.context) +
        note(
          "原文及對讀　" +
            cite([t.sourceId, t.corroborationId].map(seasonalRef))
        ) +
        label("把方法放進日常", season + "季的環境與追蹤方式") +
        cells +
        label("可放在一起看", "按生活問題查現代指引") +
        t.topicIds
          .map(key => {
            const topic = med.topics.find(q => q.id === key);
            if (!topic) throw Error("缺對照主題");
            return (
              '<div class="fr-rule">' +
              link("topic-" + key, topic.title) +
              "　" +
              e(topic.difference) +
              "</div>"
            );
          })
          .join("") +
        note(
          "四時養生提供生活安排的思路。疾病篩檢、接種及治療另按年齡、所在地和醫療意見決定。"
        ),
    });
  }
  const termPanel = (t: SeasonTerm) => {
    const matches = d.months.flatMap(m =>
      m.terms.filter(x => x.longitude === t.longitude).map(x => ({ x, m }))
    );
    const dates = matches
      .map(({ m, x }) =>
        link("m-" + m.id, x.at.slice(0, 10).replaceAll("-", "."))
      )
      .join("　");
    return (
      '<div class="fr-term" id="term-' +
      t.longitude +
      '"><div class="fr-lead">' +
      e(t.name) +
      "　·　" +
      e(t.reason) +
      "</div>" +
      note(dates) +
      block("看天氣", t.climate) +
      grid(
        card("飲食", t.diet) +
          card("起居", t.sleep) +
          card("運動", t.activity) +
          card("情志", t.stress)
      ) +
      block("怎樣做", t.frequency + t.alternative) +
      block("先留意", t.exception) +
      block("回頭看", t.track) +
      note(
        link("classic-" + t.passageId, "查原文") +
          "　／　" +
          link("topic-" + t.focus, "查" + heads[t.focus] + "指引") +
          "　" +
          cite(
            t.sourceIds
              .filter(id => !id.startsWith("suwen") && !id.startsWith("check"))
              .map(seasonalRef)
          )
      ) +
      "</div>"
    );
  };
  const seen = new Set<number>();
  for (const [i, [title, a, b]] of Array.from(pairs.entries())) {
    const ta = s.terms[a],
      tb = s.terms[b];
    seen.add(ta.longitude);
    seen.add(tb.longitude);
    pages.push({
      id: "habit-" + i,
      part: chapter,
      title,
      body: termPanel(ta) + termPanel(tb),
    });
  }
  if (seen.size !== 24) throw Error("養生時序對照不全");
  pages.push({
    id: "medical",
    part: chapter,
    title: "同一個生活問題，兩種讀法",
    body:
      '<div class="fr-lead">預防與日常照護　<small>（以正規醫療診斷為依據）</small></div>' +
      label("從你正在處理的事情找起", "點問題看做法、例外與求助時機") +
      med.topics
        .map(
          t =>
            '<div class="fr-timeline fr-topics"><b>' +
            e(heads[t.id]) +
            "</b><span>" +
            link("topic-" + t.id, t.title) +
            "</span><span>" +
            e(t.agreement) +
            "</span></div>"
        )
        .join("") +
      note(
        "保留古籍原意，也列出現代資料能回答到哪裡。若找不到相應原文，便只說明現代做法。"
      ),
  });
  for (const t of med.topics) {
    const classics = t.traditionRefs.map(id =>
      id === "routine"
        ? link("wellness", "起居總則")
        : link(
            "classic-" + id,
            (
              {
                spring: "春",
                summer: "夏",
                autumn: "秋",
                winter: "冬",
              } as Record<string, string>
            )[id] + "季原文"
          )
    );
    pages.push({
      id: "topic-" + t.id,
      part: chapter,
      title: t.title,
      body:
        '<div class="fr-lead">' +
        e(t.audience) +
        "</div>" +
        label("分開讀", "（以正規醫療診斷為依據）") +
        grid(
          section(
            "傳統觀點",
            "<p>" + e(t.traditional) + "</p>" + note(classics.join("　"))
          ) +
            section(
              "現代指引",
              "<p>" +
                e(t.modern) +
                "</p>" +
                note(cite(t.sourceIds.map(clinicalRef)))
            )
        ) +
        block("證據", t.evidence) +
        block("相通處", t.agreement) +
        block("分別", t.difference) +
        block("未能確定", t.uncertainty) +
        label("怎樣落實", "先看例外，再選能做到的一步") +
        block("例外", t.exceptions) +
        block("做法", t.action) +
        block("替代", t.alternative) +
        block("記錄", t.track) +
        '<div class="fr-rule"><b>求助時機　</b>' +
        e(t.seekCare) +
        "</div>" +
        label("依據與適用範圍") +
        note(
          t.sourceIds
            .map(id => {
              const src = med.sources.find(v => v.id === id)!;
              return (
                cite([clinicalRef(id)]) +
                " " +
                e(src.issuer + " · " + src.region + " · " + src.version)
              );
            })
            .join("<br>")
        ) +
        note(link("medical", "回到問題索引")),
    });
  }
  return [...pages, ...sources];
}

export const healthStyle = `
.fr .fr-rule a,.fr .fr-note a,.fr .fr-source a,.fr .fr-timeline a{text-decoration:underline;text-underline-offset:2pt;text-decoration-color:#b89975}
.fr-season-row,.fr-timeline,.fr-source{display:grid;gap:2mm;border-bottom:1px solid #ded0c7;align-items:center}
.fr-season-row{grid-template-columns:11mm repeat(6,1fr);padding:1mm 0;text-align:center}
.fr-season-row a{background:#eeddd4;padding:1.4mm 0}.fr-season-row:nth-child(even) a{background:#e2eaed}
.fr-timeline{grid-template-columns:13mm 1fr 1fr;padding:2.7mm 0}
.fr-timeline span:last-child{background:#e6edef;padding:1.4mm 2mm;color:#233f48}
.fr-topics{grid-template-columns:13mm 1.3fr 1fr;font-size:9.6pt;padding:1.25mm 0}
.fr-source{grid-template-columns:13mm 1fr;min-height:35mm;padding:2.5mm 0;font-size:10pt}
.fr-source .fr-note{margin-top:1mm}.fr-num{font:17pt Georgia;color:var(--ink)}
.fr .fr-term+.fr-term{margin-top:4mm}.fr .fr-term .fr-grid{gap:1.5mm;margin:1.8mm 0}
.fr .fr-term .fr-card{padding:2mm 2.4mm;border-top:.45mm solid var(--gold);font-size:9.7pt;line-height:1.45}
.fr .fr-term .fr-card .fr-caption{display:block;font-size:9.7pt;margin-right:2mm}
.fr .fr-term .fr-card p{display:inline}
.fr .fr-term .fr-item{padding:1.25mm 0;font-size:9.9pt}
.fr .fr-term .fr-note{font-size:8.8pt;margin:1.6mm 0}
`;
