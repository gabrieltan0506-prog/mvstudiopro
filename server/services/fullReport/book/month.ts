import { isCashNote, monthCashNote, monthWorkNote } from "../engine/birthMonth";
import { contrastFor } from "../engine/monthContrast";
import {
  ratingColors,
  ratingRange,
  ratingLabels,
  ratingBand,
} from "../../../../shared/fullReportView";
import { relationshipAdvice } from "../engine/relationshipAdvice";
import { agendaGroups } from "./sequence";
import type { Reading } from "../dossier";
import {
  block,
  escapeText as e,
  glyphs,
  label,
  link,
  prose,
  type Page,
} from "./page";
export const tint = ratingColors;
export function swatch(n: number) {
  return (
    "background:" +
    tint[n] +
    ";color:" +
    (n === 0 || n === 4 ? "#ffffff" : "#202C36")
  );
}
const short = (d: string) => d.slice(5, 10).replace("-", "/");
export const lastDay = (d: string) =>
  new Date(Date.parse(d) - 86400000).toISOString().slice(0, 10);
export function heat(m: Reading) {
  const start = (new Date(m.start).getUTCDay() + 6) % 7;
  const weekdays = Array.from("一二三四五六日")
    .map(s => '<div class="fr-week">' + s + "</div>")
    .join("");
  const cells = m.days
    .map(
      ({ date, score, signals }, i) =>
        '<div class="fr-day" data-date="' +
        date +
        '" style="' +
        swatch(ratingBand(score)) +
        '">' +
        "<small>" +
        (!i || date.endsWith("-01") ? short(date) : date.slice(-2)) +
        "</small><strong>" +
        score.toFixed(1) +
        "</strong>" +
        (signals.length
          ? '<small class="day-signal">' + e(signals.join(" ")) + "</small>"
          : "") +
        "</div>"
    )
    .join("");
  const legend = ratingLabels
    .map((n, i) => ratingRange(i) + " " + n)
    .map(
      (s, i) =>
        '<span class="fr-key" style="' + swatch(i) + '">' + s + "</span>"
    )
    .join("");
  return (
    '<div class="fr-calendar">' +
    weekdays +
    "<div></div>".repeat(start) +
    cells +
    "</div>" +
    '<div class="fr-axis"><span>日期與日分</span>' +
    legend +
    "</div>"
  );
}
export function displayedEvents(m: Reading) {
  const notes = m.events.filter(v => v.basis);
  return notes.length || contrastFor(m) || !m.tendency.startsWith("若")
    ? notes
    : m.events
        .filter(v => ["家庭", "感情", "出行"].includes(v.theme))
        .slice(0, 1);
}
export function practicalCheck(m: Reading) {
  const extra = m.events.find(t => t.basis);
  if (extra)
    return {
      event: extra,
      copy: "若" + extra.trigger.replace(/^若/, "") + "，" + extra.review,
    };
  const focus = contrastFor(m);
  const selected = focus && m.events.find(t => t.theme === focus.theme);
  if (selected)
    return {
      event: selected,
      copy: "若" + selected.trigger + "，" + selected.act,
    };
  const rules: [RegExp, string, string][] = [
    [
      /署名|授權|版權|許可|獨家/,
      "合約",
      "若對方要轉授權，簽前把使用地區、期限和二次使用費另列。",
    ],
    [
      /墊|借出|外借|擔保/,
      "收支",
      "若有人要你先付，先問付款責任人能否直接結帳，別把代墊當收入。",
    ],
    [
      /退款|渠道|直售/,
      "收支",
      "平台結算後，把退款、手續費和實際到帳分欄核對。",
    ],
    [
      /驗收|交件|樣件|試點/,
      "事業",
      "若驗收人換了，請新負責人先確認樣本、版本和交付日期。",
    ],
    [
      /定價|報價|計價/,
      "事業",
      "遇到加項要求，重列工時與報價，確認後才排進原有工期。",
    ],
    [
      /簽|合約|口頭|具名|名分/,
      "合約",
      "若簽署人與付款人不同，先請雙方各自確認職責，簽後留底。",
    ],
    [
      /收款|舊款|結算|尾款|欠款/,
      "收支",
      "若帳期已到而付款未到，附上簽收日期與款項明細，約定下一次核對時間。",
    ],
    [
      /現場|交接|替班|出差/,
      "出行",
      "若行程有變，先聯絡現場接應人，再把能遠端辦的部分改在線上。",
    ],
    [
      /家人|長輩|家裡/,
      "家庭",
      "若兩件家事撞期，先問誰可陪同，把出發與回程時間一併告知。",
    ],
  ];
  for (const [pattern, theme, copy] of rules) {
    const event = m.events.find(t => t.theme === theme);
    if (event && pattern.test(m.action + " " + m.tag)) return { event, copy };
  }
  const event =
    m.events.find(
      t =>
        t.theme ===
        (m.money.level < 0 ? "收支" : m.work.level < 0 ? "合約" : "事業")
    ) ?? m.events[0];
  return {
    event,
    copy: "若" + event.trigger.replace(/^若/, "") + "，" + event.review,
  };
}
export function monthPage(m: Reading): Page {
  const end = lastDay(m.endExclusive);
  const range =
    m.start.slice(0, 4) === end.slice(0, 4)
      ? short(m.start) + " — " + short(end)
      : m.start.replaceAll("-", ".") + " — " + end.replaceAll("-", ".");
  const times = m.terms
    .map(
      ({ plan, at, longitude }) =>
        "<span>" +
        link("term-" + longitude, plan.name) +
        "　" +
        short(at) +
        " 約 " +
        at.slice(11, 16) +
        "</span>"
    )
    .join("");
  const phases = m.phases
    .map(
      p =>
        (m.phases.length > 1 ? short(p.start) + " 起 " : "") +
        (p.active === p.luck ? "月柱代運 " : p.early ? "提前看" : "看") +
        glyphs(p.active)
    )
    .join("，");
  const sentence = (v: string) => (/[。！？]$/.test(v) ? v : v + "。");
  const { event: action, copy } = practicalCheck(m);
  const basis = m.basis.filter(
    x => !isCashNote(x) && !x.startsWith("當令") && !x.startsWith("提前見")
  );
  const position = monthWorkNote(basis);
  const cash = monthCashNote(m.basis);
  const isMonth = (s: string) =>
    s === position || /流月|月令|月干.與日主/.test(s);
  const joint = basis.filter(
    t => t.startsWith("流年") && basis.includes("流月" + t.slice(2))
  );
  for (const pair of joint) {
    basis.splice(basis.indexOf("流月" + pair.slice(2)), 1);
    basis[basis.indexOf(pair)] = "流年與流月同見" + pair.slice(2);
  }
  const reason = [
    basis.filter(x => !isMonth(x) && !x.includes("流年")),
    basis.filter(x => !isMonth(x) && x.includes("流年")),
    basis.filter(isMonth),
  ]
    .filter(row => row.length)
    .map(row => prose(row.join("，")) + "。")
    .join("<br>");
  const habit = m.terms
    .map(
      ({ plan: p, longitude }) =>
        '<div class="fr-card"><h2>' +
        link("term-" + longitude, p.name) +
        "　·　" +
        e(p.label) +
        "</h2><p>" +
        e(p.reason + p.habit) +
        '</p><p class="fr-note">' +
        e(p.frequency + p.alternative) +
        "</p></div>"
    )
    .join("");
  const scheduled = m.appointments ?? [];
  const a = m.appointments?.map(x => short(x.date) + " " + x.title).join("、");
  const tracking = m.terms[0].plan;
  const followUp = tracking.context + " " + tracking.week;
  return {
    id: "m-" + m.id,
    title: m.id.replace("-", " 年 ") + " 月　" + m.pillar + "　·　" + m.tag,
    part: "Ⅵ",
    body:
      '<div class="fr-times"><b>' +
      range +
      "</b>" +
      times +
      "</div>" +
      '<div class="fr-lead onD">' +
      prose(sentence(m.tendency) + relationshipAdvice(m, m.phases)) +
      "</div>" +
      label(
        "歲運與流月",
        "傳統取象　／　" + m.money.label + "　·　" + m.work.label
      ) +
      '<div class="fr-rule" style="font-size:9.6pt;line-height:1.47">' +
      glyphs(m.yearPillar) +
      "年，" +
      phases +
      "。" +
      reason +
      "</div>" +
      block("當月做法", sentence(m.action) + (cash ? sentence(cash) : "")) +
      block("化解安排", m.remedy) +
      '<div class="fr-note">' +
      link(
        "event-" + m.id + "-" + m.events.indexOf(action),
        action.theme + "　·　" + m.tag
      ) +
      "　" +
      e(copy) +
      "</div>" +
      label(
        "流日總分",
        "東八區，交節當日算入新節月　／　" + m.days.length + " 日"
      ) +
      heat(m) +
      label("個性化養生", "按實際天氣調整　／　點日期旁的名稱看做法及例外") +
      '<div class="fr-grid">' +
      habit +
      "</div>" +
      '<div class="fr-note">' +
      e(followUp) +
      "</div>" +
      (scheduled.length > 3
        ? '<div class="fr-rule">' +
          link(
            "agenda-" + m.id + "-0",
            "本月有 " + scheduled.length + " 項已約日程，按日期查閱　→"
          ) +
          "</div>"
        : a
          ? block("已約日程", a)
          : "") +
      '<div class="fr-note">' +
      link("guide", "計分說明") +
      "　·　相近分數按實需排期。分數不預測收益或健康。　" +
      link("months", "返回月曆") +
      "</div>",
  };
}

export function monthBundle(m: Reading): Page[] {
  return [monthPage(m), ...appointmentPages(m)];
}
export function appointmentPages(m: Reading): Page[] {
  const pages: Page[] = [];
  const groups = agendaGroups(m);
  const count = groups.length;
  for (const [i, { rows, id }] of Array.from(groups.entries())) {
    pages.push({
      id,
      part: "Ⅵ",
      title: m.id + "　·　已約日程 " + (i + 1),
      body:
        '<div class="fr-lead">依預約單核對到場時間和準備事項。預約與覆診按醫療安排辦理。</div>' +
        label("按公曆日期排列", "此頁只收錄本人填寫的預約") +
        rows
          .map(
            row =>
              '<div class="fr-rule">' +
              e(row.date) +
              "　" +
              e(row.title) +
              "</div>"
          )
          .join("") +
        '<div class="fr-axis">' +
        link("m-" + m.id, "回本月") +
        Array.from({ length: count }, (_, k) =>
          link("agenda-" + m.id + "-" + k, "第 " + (k + 1) + " 頁")
        ).join("") +
        "</div>",
    });
  }
  return pages;
}
