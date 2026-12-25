import { relationshipAdvice } from "../engine/relationshipAdvice";
import { pattern, patternCss } from "./briefPattern";
import { settlement, firstPayment, annualDecision } from "../readingNotes";
import { bookLimits } from "./limits";
import { checkOrder } from "./sequence";
import type { Report } from "../report";

import { themes, actionFor } from "../plans";
import { pillars, elements, matrix } from "./analysis";
import type { Extras } from "./annotations";
import { appointmentPages, lastDay } from "./month";
import {
  block,
  label,
  prose,
  link,
  glyphs,
  escapeText as e,
  type Page,
} from "./page";
import { guardMap, guardStyle } from "./guardMap";
import { workingMap, workingStyle, type Working } from "./workingMap";
import {
  displayedEvents,
  briefCalendar,
  briefCalendarStyle,
} from "./briefCalendar";
import { briefHealth, briefHealthStyle } from "./briefHealth";

type CoverVerse = {
  working?: Working;
  horizontal: string;
  left: string;
  right: string;
};
const page = (id: string, part: string, title: string, body: string): Page => ({
  id,
  part,
  title,
  body,
});
const lead = (s: string) => '<div class="fr-lead onD">' + prose(s) + "</div>";
const note = (s: string) => '<div class="fr-note">' + prose(s) + "</div>";
const row = (cols: string, body: string[], style = "") =>
  '<div class="br-row ' +
  style +
  '" style="grid-template-columns:' +
  cols +
  '">' +
  body.map(t => "<div>" + t + "</div>").join("") +
  "</div>";
const band = (n: number, flip = false) =>
  '<div class="br-meter"><i style="width:' +
  n +
  "%;" +
  (flip ? "margin-left:auto;background:var(--dai)" : "") +
  '"></i></div>';
const sentence = (s: string) => (/[。！？]$/.test(s) ? s : s + "。");
function household(d: Report) {
  return (["感情", "家庭", "出行"] as const)
    .map(theme => {
      const all = d.months.flatMap(m =>
        m.events.filter(ev => ev.theme === theme).map(ev => ({ m, ev }))
      );
      const matches = all.filter(({ m, ev }) =>
        displayedEvents(m).includes(ev)
      );
      const first = matches[0] ?? all[0];
      const advice = first?.ev ?? actionFor(theme);
      const links = matches;
      return row("19mm 1fr", [
        theme,
        prose(
          "若" +
            advice.trigger.replace(/^若/, "") +
            "，" +
            advice.prepare +
            advice.review
        ) +
          (links.length
            ? '<div class="br-dates">' +
              links
                .map(({ m }) => link("m-" + m.id, m.id.replace("-", ".")))
                .join("　") +
              "</div>"
            : ""),
      ]);
    })
    .join("");
}
const scopeLabel = (d: Report) =>
  d.months[0].start + " 至 " + lastDay(d.months.at(-1)!.endExclusive);
const phaseRows = (d: Report) => {
  const periods = d.annualPeriods
    .flatMap(p => p.phases)
    .filter(
      (p, i, a) =>
        !i ||
        p.active !== a[i - 1].active ||
        p.luck !== a[i - 1].luck ||
        p.early !== a[i - 1].early
    );
  const zero = Date.parse(periods[0].start),
    end = d.annualPeriods.at(-1)!.endExclusive;
  const pct = (s: string) =>
    (100 * (Date.parse(s) - zero)) / (Date.parse(end) - zero);
  return periods
    .map((p, i) => {
      const start = pct(p.start),
        to = periods[i + 1]?.start ?? end;
      return row("32mm 28mm 1fr", [
        p.start,
        glyphs(p.luck) + (p.early ? " 提前看" : " 看") + glyphs(p.active),
        '<div class="br-meter"><i style="margin-left:' +
          start +
          "%;width:" +
          (pct(to) - start) +
          '%"></i></div>',
      ]);
    })
    .join("");
};
function overview(d: Report, v?: CoverVerse) {
  const months = d.months;
  const links = [
    ["natal", "03", "四柱與大運", "藏干、分量與換運日期"],
    ["pattern", "04", "格局與取用", "主格、財官與承載"],
    ["working-map", "05", "原局做功", "從家外到家內的財路"],
    ["guard-map", "06", "源頭與護衛", "出處、根與承載"],
    ["annual", "10", "五年大運流年", "交運分段與逐年重點"],
    ["months", "12", "兩年逐月", "點選月份查安排與化解"],
    ["m-" + months[0].id, "13", "每日總分與重點日", "個性化養生、穿衣及菜湯"],
    ["medical", "37", "個人調養與化解", "飲食、預防、佩戴與擺放"],
    ["alerts", "38", "重大提醒", "佩戴、擺放與撤收日期"],
  ];
  return page(
    "index",
    "Ⅰ",
    "全書總覽",
    '<div class="br-verse">' +
      "<strong>" +
      e(v?.horizontal ?? "四時有序") +
      "</strong>" +
      "<div>" +
      e(months[0].start) +
      " 起　·　" +
      e(months[0].work.label) +
      "　／　" +
      e(months[0].money.label) +
      "</div>" +
      "</div>" +
      '<div class="br-kpi">' +
      [
        ["5", "個流年"],
        ["24", "個節月"],
        [String(months.reduce((n, m) => n + m.days.length, 0)), "個流日"],
      ]
        .map(([n, t]) => "<div><b>" + n + "</b>" + t + "</div>")
        .join("") +
      "</div>" +
      label("從哪裡讀起", "點題名直達各章") +
      links
        .map(([id, num, title, what]) =>
          row("14mm 54mm 1fr", ["<b>" + num + "</b>", link(id, title), e(what)])
        )
        .join("") +
      label("本冊日期", "北京時間　／　交節當日歸入新節月") +
      block(
        "逐年",
        d.annualPeriods[0].start +
          " 至 " +
          lastDay(d.annualPeriods.at(-1)!.endExclusive) +
          "。首年從起算日讀起，之後每逢立春換年。"
      ) +
      block("逐月", scopeLabel(d) + "。按交節換月，分數只列到這一天。") +
      block(
        "總分",
        "50 為中點，偏低留餘地，偏高可排重點。框線標示有具體提醒的日子。"
      ) +
      note(
        "重點日看具體情況。當天若要交件、收款或出門，再按旁邊的提醒核對。已有預約照原定時間，毋須按分數改期。"
      )
  );
}

function analysis(d: Report) {
  const a = d.analysis,
    c = a.capacity;
  const strength = (el: string) =>
    a.strengths.find(s => s.element === el)?.available ?? 0;
  const comparison = [
    [c.me, c.wealth, "日主", "財"],
    [c.seal, c.officer, "印", "官殺"],
  ]
    .map(([l, r, x, y]) =>
      row("27mm 1fr 1fr 27mm", [
        x + " " + l + " " + strength(l),
        band(strength(l), true),
        band(strength(r)),
        y + " " + r + " " + strength(r),
      ])
    )
    .join("");
  const own = a.cards.some(card => card.root && card.area === "家裡");
  const revenue = a.routes.filter(t => t.target === "wealth");
  const direct = revenue.some(t => t.by.startsWith("日干"));
  const indirect = revenue.some(t => !t.by.startsWith("日干"));
  const support = own
    ? "先排自己能做完的部分。需要他人協助的工作，約好交接日再答應期限。"
    : "外部合作能否持續，會影響你手上能接的工作。答應長期安排前，先確認誰能持續提供人手和時間。";
  const income =
    direct && indirect
      ? "直接接單，先定價、分段驗收，再核實入帳。借平台接單，先談分成和退款，再看淨額。"
      : direct
        ? "自己定價的項目，簽約時先寫明款項歸屬和付款日。"
        : indirect
          ? "靠交付取得的收入，先談妥如何驗收、何時結算，再決定能接多少。"
          : "先按實際收入來源分帳。同一筆報酬經不同渠道轉手，只記一次。";
  return [
    page(
      "natal",
      "Ⅱ",
      "四柱　·　家內與家外",
      lead(
        "這一段從 " +
          d.months[0].start +
          " 開始。" +
          sentence(d.months[0].action)
      ) +
        label("四柱與藏干", "框線標記日主，底部數字為地支分量") +
        pillars(a) +
        label("大運時間軸", "每行標出開始日，色條按實際日數排列") +
        phaseRows(d) +
        label("五行圖例", "顏色對應四柱與流年") +
        '<div class="fr-axis">' +
        [
          "木 甲乙寅卯",
          "火 丙丁巳午",
          "土 戊己辰戌丑未",
          "金 庚辛申酉",
          "水 壬癸亥子",
        ]
          .map(x => "<b>" + glyphs(x) + "</b>")
          .join("") +
        "</div>" +
        label("先查這三件事", "點日期直達流月行動表") +
        d.months
          .slice(0, 3)
          .map(m =>
            row("32mm 1fr 1fr", [
              link("m-" + m.id, m.start),
              e(m.work.label),
              e(m.money.label),
            ])
          )
          .join("")
    ),
    page(
      "workings",
      "Ⅱ",
      "財路　·　交付與實收",
      lead(income) +
        label("第一筆收入怎麼談", "先看對方願意付費買甚麼") +
        a.careerLines
          .map(
            t =>
              '<div class="br-income">' +
              row("47mm 1fr", [prose(t.title), prose(firstPayment(t))]) +
              row("47mm 1fr", ["能留下多少", prose(settlement(t))]) +
              "</div>"
          )
          .join("") +
        note(
          "未收的款項單獨記。收到款後，扣掉退款、分成和自己負擔的成本，餘下的才是可留用的錢。已由平台扣除的費用不要再扣一次。"
        ) +
        label("五年收支重點", "點年份查看當年的安排") +
        row("26mm 1fr 1fr", ["年份", "工作機會", "收款與開支"], "br-head") +
        d.years
          .map(y =>
            row("26mm 1fr 1fr", [
              link("year-" + y.year, String(y.year)),
              e(y.work.label),
              e(y.money.label),
            ])
          )
          .join("")
    ),
    page(
      "strength",
      "Ⅱ",
      "承載　·　根與靠山",
      lead(support) +
        label("五行分量", "實色為可用，斜紋為受制。藏干可重疊，分量不相加。") +
        elements(a) +
        block("旺點", a.power.join("、") || "分看各支。") +
        block("貴點", a.noble.join("、") || "沒有單獨貴點。") +
        label("承接與負擔", "左為自身、印，右為財、官殺，按可用分量分開看") +
        comparison +
        label("根落在哪裡", "條長表示地支分量") +
        '<div class="br-roots">' +
        c.columns
          .map(
            q =>
              "<div>" +
              e(q.name) +
              "支 " +
              glyphs(q.branch) +
              "　" +
              q.weight +
              band(
                (100 * q.weight) / Math.max(...c.columns.map(col => col.weight))
              ) +
              "<b>" +
              e(
                q.root
                  ? q.rank
                  : q.isSeal
                    ? q.virtual
                      ? "印虛透"
                      : "有印"
                    : q.baseGod
              ) +
              "</b></div>"
          )
          .join("") +
        "</div>" +
        label("優先留意的時間", "牽制分三級，數字越大越要預留時間") +
        (c.risks
          .slice(0, 3)
          .map(r =>
            row("35mm 24mm 1fr", [
              e(r.periods.join("、")),
              String(r.degree) + " / 3" + band((100 * r.degree) / 3),
              prose(r.action),
            ])
          )
          .join("") || note("目前沒有需要單獨列出的時段。")) +
        note("若新增工作會擠掉原有約定，先列明可延後的事項，再確認交付日期。")
    ),
    page(
      "themes",
      "Ⅱ",
      "三條工作線　·　家裡的安排",
      lead(
        "工作先分清誰能決定、誰交付、誰收款。若和家人的約定撞期，把可調整的時段留給雙方一起決定。"
      ) +
        label("三線分開看", "從權責、交付到實收") +
        a.careerLines
          .map(t => row("45mm 1fr", [prose(t.title), prose(t.plan)]))
          .join("") +
        label("兩端都確認後再交接", "一項工作分開記錄") +
        '<div class="br-flow">' +
        ["確認權責", "談妥價款", "簽收交付", "核實入帳"]
          .map(t => "<b>" + t + "</b>")
          .join("<span>→</span>") +
        "</div>" +
        label(
          "共同決定",
          d.months.some(m =>
            displayedEvents(m).some(ev =>
              ["感情", "家庭", "出行"].includes(ev.theme)
            )
          )
            ? "點節月查當時的安排"
            : "按雙方的時間與意願安排"
        ) +
        household(d)
    ),
  ];
}
function annual(d: Report, limits: ReturnType<typeof bookLimits>) {
  const decisions = d.annualPeriods
    .map((period, i) => {
      const y = d.years[i];
      const phases = period.phases
        .map(
          t =>
            t.start +
            " 至 " +
            lastDay(t.endExclusive) +
            "　" +
            glyphs(t.luck) +
            "運" +
            (t.early ? "提前看" : "看") +
            glyphs(t.active)
        )
        .join("<br>");
      const advice = annualDecision(y, period.phases[1]?.start);
      return (
        '<div class="br-decision" id="year-' +
        y.year +
        '">' +
        row("30mm 1fr", [
          "<b>" + y.year + " " + glyphs(y.pillar) + "</b>",
          phases,
        ]) +
        row("30mm 1fr", [e(advice.focus), prose(advice.action)]) +
        "</div>"
      );
    })
    .join("");
  const years = d.years
    .map(
      y =>
        '<div class="br-annual">' +
        row("30mm 1fr", [
          "<b>" + y.year + " " + glyphs(y.pillar) + "</b>",
          prose(
            y.summary +
              relationshipAdvice(y, d.annualPeriods[d.years.indexOf(y)].phases)
          ),
        ]) +
        row("30mm 1fr", ["年度提醒", prose(y.remedy)]) +
        "</div>"
    )
    .join("");
  const cols = "14mm repeat(4,1fr)";
  const heat = Array.from({ length: 6 }, (_, i) => {
    const group = d.months.slice(i * 4, i * 4 + 4);
    const lanes = (k: "work" | "money") =>
      group.map(
        m =>
          '<span class="br-cell br-l' +
          (m[k].level + 1) +
          '">' +
          link("m-" + m.id, m[k].label) +
          "</span>"
      );
    return (
      '<div class="br-heat">' +
      row(cols, [
        "節月",
        ...group.map(m =>
          link("m-" + m.id, m.id.slice(2).replace("-", ".") + " " + m.pillar)
        ),
      ]) +
      row(cols, ["工作", ...lanes("work")]) +
      row(cols, ["收支", ...lanes("money")]) +
      "</div>"
    );
  }).join("");
  return [
    page(
      "annual",
      "Ⅲ",
      "五年大運　·　機會與風險",
      label("每年先決定一件事", "按立春換年，年內換段另列日期") +
        decisions +
        label("工作、收支與家庭", "點年份查看上方的具體做法") +
        matrix(d, ["work", "money", "home"])
    ),
    page(
      "annual-actions",
      "Ⅲ",
      "五個流年　·　每年先做什麼",
      label("逐年行動", "先看當年要辦的事，再按日期換佩飾") + years
    ),
    page(
      "months",
      "Ⅲ",
      "兩年逐月　·　工作與收支",
      '<div class="br-key"><span class="br-l0">先解牽制</span><span class="br-l1">核對條件</span><span class="br-l2">可談落實</span></div>' +
        label(
          "從左往右讀",
          "點色格進入該月。首月從起算日讀起，之後按交節換月。"
        ) +
        heat +
        note("工作可推進、收支仍要核對的月份，先談清付款日期，再排交付。") +
        (limits.suppressed
          ? ""
          : label("節氣菜湯", "《素問》五色五味　·　《滴天髓》寒暖燥濕") +
            block(
              "選材",
              "青木、赤火、黃土、白金、黑水。每道菜依當月取象配色，寒暖看時節，火候看食材。"
            ) +
            block(
              "調味",
              d.taste?.taste
                ? "依你偏好的" +
                    d.taste.taste +
                    "口味，" +
                    (d.taste.foods
                      ? "按每道菜的分量調味，湯底先嘗原味再決定是否添鹽。"
                      : d.taste.cantonese
                        ? d.taste.beef &&
                          d.taste.fish &&
                          d.taste.mushroom &&
                          d.menuStyle !== "plant" &&
                          d.menuStyle !== "quick" &&
                          d.taste.taste === "清淡"
                          ? "魚片和牛肉輪換，香菇提鮮。粵式湯以清滾為主，秋涼時用牛腱慢煲。"
                          : "粵式滾湯先煮出菜底的清甜，最後才調味。"
                        : "調味先放一半，嘗過再調。")
                : "每份調味擇一。愛清鮮可省辛香料，喜酸可起鍋加米醋 3 毫升，喜辛可下鍋前加薑絲 3 克。"
            ))
    ),
  ];
}
function reminders(d: Report, x: Extras) {
  const special = x.custom;
  const changes = special
    ? x.changes
        .filter(c => c.date >= d.months[0].start)
        .map(c => {
          const m = d.months.find(
            t => t.start <= c.date && c.date < t.endExclusive
          );
          return row("29mm 28mm 1fr", [
            m ? link("m-" + m.id, c.date) : e(c.date),
            e(c.area),
            prose(c.action),
          ]);
        })
        .join("")
    : d.years
        .map((y, i) =>
          row("28mm 1fr", [
            link("year-" + y.year, y.year + " " + y.pillar),
            e(d.annualPeriods[i].start) +
              " 起　" +
              prose(y.home.label) +
              "。" +
              prose(y.work.label + "，" + y.money.label + "。"),
          ])
        )
        .join("");
  const timing = special
    ? label("放置與撤收", "按房間核對方位與物件") +
      special.rooms
        .map(r => row("28mm 1fr", [e(r.name), prose(r.west + "　" + r.note)]))
        .join("")
    : label("事情有變時", "先確認，後行動") +
      themes
        .map(t => {
          const item = actionFor(t);
          return row("22mm 1fr 1fr", [
            e(t),
            e("若" + item.trigger),
            e(item.act + item.review),
          ]);
        })
        .join("");
  const appointments = d.months.flatMap(m => m.appointments ?? []);
  return page(
    "alerts",
    "Ⅵ",
    "重大提醒　·　先看日期與條件",
    '<div class="br-reminders">' +
      label(
        special ? "逐項核對起止" : "逐年核對清單",
        special ? "按日期看佩戴、擺放與撤收" : "按立春分年"
      ) +
      changes +
      timing +
      (special ? note(x.notice.slice(1, 3).join(" ")) : "") +
      (appointments.length
        ? note(
            "另有 " + appointments.length + " 項已約日程，依本人預約單核對。"
          )
        : "") +
      note("已約的門診與檢查，照原定日期前往。") +
      "</div>"
  );
}
export function compactPages(
  d: Report,
  x: Extras,
  v?: CoverVerse,
  limits = bookLimits()
) {
  // 舊手稿可能把推演混入行動欄，請編者改寫，不暗中裁掉整句或誤發。
  const reviewed = [
    ...d.years.flatMap(y => [y.summary, y.remedy]),
    ...d.months.flatMap(m => [m.tendency, m.action, m.remedy]),
    ...d.analysis.careerLines.flatMap(t => [t.plan, t.review]),
  ];
  if (
    reviewed.some(line =>
      /通根|伏吟|五行相生|[木火土金水]{2}相生|祿根|[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥](?:合|生|剋|克|穿|沖|刑)(?:月干|日支|流年|流月|[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥])/.test(
        line
      )
    )
  )
    throw Error("精簡命書的行動欄仍含推導，請先核對補註");

  const [natal, ...details] = analysis(d);
  const pages = [
    overview(d, v),
    natal,
    page("pattern", "Ⅱ", "格局　·　取用與承載", pattern(d)),
    workingMap(d, v?.working),
    guardMap(d),
    ...details,
    ...annual(d, limits),
    ...briefCalendar(d, v?.working?.routines, limits, v?.working?.triggers),
    ...briefHealth(d, limits),
    reminders(d, x),
    ...d.months.flatMap(appointmentPages),
  ];
  for (const page of pages) {
    const text = (page.title + page.body)
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, "");
    if (
      /待核|未核定|待[審审]|待[補补]|待[確确][認认]|[補补]色未定|房[間间]未核|[暫暂]不安排|[編编]者[註注]|內部[審审]稿|内部审稿|TODO|TBD/.test(
        text
      )
    )
      throw Error("命书尚有编辑批注，请核对页面 " + page.id);
  }
  if (!checkOrder(d, ["cover", ...pages.map(item => item.id)]))
    throw Error("精簡命書目錄未對齊");
  return pages;
}
export const compactStyle =
  patternCss +
  workingStyle +
  guardStyle +
  briefCalendarStyle +
  briefHealthStyle +
  `

.page.fr:not(#working-map){--gold:#b08a45;--paper2:#f4e8df;--ink:color-mix(in srgb,var(--personal-ink) 20%,#822920);--dai:color-mix(in srgb,var(--personal-accent) 18%,#326454);--zhu:#b54030;color:#202c36;background:linear-gradient(145deg,#fffcf6,#f9f3e9)}
.page.fr:not(#working-map) .frame{border:.22mm solid #b9a889;outline:.18mm solid #dbcdb6;outline-offset:.65mm}
.page.fr:not(#working-map) .band{width:2.6mm}
.page.fr:not(#working-map) header{border-bottom:.38mm solid #243c4b}
.page.fr:not(#working-map) header h1{color:#1a364b;letter-spacing:.9pt}
.page.fr:not(#working-map) header .rn{color:#b03b2e;font-weight:bold}
.page.fr:not(#working-map) .br-annual{background:#fffdf8;border-bottom:.24mm solid #dacbb6}
.page.fr .br-annual>.br-row>div:first-child{background:var(--ink);color:white;text-align:center}
.page.fr .br-annual>.br-row:nth-child(2)>div:first-child{background:var(--dai)}
.page.fr .br-annual>.br-row:first-child>div:last-child{background:#f6eee2}
.page.fr .br-reminders .br-row:nth-child(odd){background:#efe8da}
.page.fr .br-reminders .br-row>div:nth-child(2){color:var(--dai);font-weight:600}
.page.fr .br-heat .br-row:first-child{background:#eee5d7}
.page.fr .br-heat .br-row:first-child>div:first-child{background:#243c4b;color:white}
.page.fr .br-heat .br-row:not(:first-child)>div:first-child{background:#fffbf5}
.page.fr .br-key span{font-weight:600}

.page.fr:not(#working-map) .fr-lead{background:#f4e4dd;color:#542a22;border-left:1mm solid #b43f32}
.page.fr:not(#working-map) .br-row,.page.fr:not(#working-map) .bh-row{border-color:#dacbb6}
.page.fr:not(#working-map) .br-row>div+div{border-color:#dacbb6}
.br-dates{color:var(--dai);margin-top:1mm;font-size:9.8pt}
.br-flow,.br-roots{display:flex;gap:1.5mm;align-items:center;justify-content:space-between}
.br-flow b,.br-roots>div{flex:1;text-align:center;padding:3mm 1mm;background:var(--paper2)}
.br-flow b:nth-child(4n+1),.br-roots>div:nth-child(odd){background:#f3e2d4}
.br-verse{text-align:center;background:var(--ink);color:#fff4e1;letter-spacing:1pt;padding:7mm 2mm}
.br-verse strong{display:block;font-size:24pt;letter-spacing:7pt;color:#f6d491;margin-bottom:3mm}
.br-kpi,.br-key{display:flex;align-items:center;justify-content:space-between}
.br-kpi{gap:2mm;margin:4mm 0}.br-kpi>div{flex:1;background:var(--paper2);text-align:center;padding:3mm}
.br-kpi b{font:24pt Georgia;color:var(--ink);margin-right:2mm}
.br-row{display:grid;align-items:stretch;border-bottom:.22mm solid #deccc1;font-size:10.45pt;line-height:1.52}
.br-row>div{padding:1.55mm 1.7mm;align-content:center;text-wrap:pretty}
.br-row>div:first-child{font-weight:600;color:var(--ink)}.br-row>div+div{border-left:.2mm solid #e3d7cc}
.br-row a{text-decoration:underline;text-underline-offset:1mm;text-decoration-color:#b49268}
.br-row.br-head>div{background:var(--ink);color:white;border:none}
.br-meter{height:3mm;background:#ecdfd3;margin:1mm 0}.br-meter i{display:block;height:100%;background:var(--ink)}
.br-row:nth-child(even) .br-meter i{background:var(--dai)}
.br-cell{display:block;text-align:center;padding:1.1mm .4mm}
.br-l0{background:#e3b6a6}.br-l1{background:#f2e8d8}.br-l2{background:#8ec3ae;color:#123b33}
.br-decision,.br-income{margin-bottom:3mm;break-inside:avoid}
.br-decision>.br-row:first-child,.br-income>.br-row:first-child{background:var(--paper2)}
.br-decision>.br-row:first-child>div+div{font-size:10pt;color:var(--dai)}
.br-decision>.br-row:nth-child(2)>div:first-child,.br-income>.br-row:nth-child(2)>div:first-child{color:var(--dai)}
.br-income>.br-row>div,.br-decision>.br-row>div{padding:2mm}
.br-annual{margin-bottom:3mm}.br-annual>.br-row:first-child{background:var(--paper2)}
.br-annual .br-row>div{padding:2.5mm 2mm}.br-annual>.br-row:nth-child(2){font-size:10.2pt}.page.fr .br-annual .br-row>div:first-child b,.page.fr .br-annual .br-row>div:first-child b *{color:#fff9e9!important}
.br-key{gap:1mm}.br-key span{flex:1;text-align:center;padding:2mm}
.br-heat{margin-bottom:2.7mm}.br-heat .br-row{text-align:center;border:none;font-size:10pt}
.br-heat .br-row>div{border:none;padding:.45mm}.br-heat .br-row:first-child{background:var(--paper2)}
.br-heat a{text-decoration:none}
.br-month{break-inside:avoid;margin-bottom:3.3mm}.br-month .br-row{font-size:10.15pt;line-height:1.43}
.br-month .br-row>div{padding:.95mm 1.7mm}
.br-month .br-row:last-child>div:last-child{background:#f5ebe2}
.br-reminders .br-row{font-size:9.9pt;line-height:1.45}.br-reminders .br-row>div{padding:1.1mm 1.3mm}
`;
