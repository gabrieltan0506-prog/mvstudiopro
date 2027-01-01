import { sealTalent } from "../engine/workingNotes";
import {
  escapeText as e,
  block,
  link,
  glyphs,
  label,
  prose,
  type Page,
} from "./page";
import type { Report } from "../report";
import type { Extras } from "./annotations";
import { chunks } from "./timeline";

type A = Report["analysis"];
const chip = (s: string) => '<div class="fr-chip">' + prose(s) + "</div>";
export function pillars(a: A) {
  return (
    '<div class="fr-pillars">' +
    a.cards
      .map(
        (c, i) =>
          "<div><strong>" +
          e(c.name + "柱　" + c.area) +
          "</strong><div>" +
          e(c.god) +
          '</div><div class="fr-pair">' +
          '<span class="' +
          (i === 2 ? "fr-self" : "") +
          '">' +
          glyphs(c.pillar[0]) +
          "</span>" +
          glyphs(c.branch) +
          '</div><div class="fr-hidden">' +
          c.hidden.map(h => glyphs(h.stem) + "　" + e(h.god)).join("<br>") +
          '</div><div class="fr-wt">' +
          (c.root ? "根　" : "") +
          "分量 " +
          c.weight +
          "</div></div>"
      )
      .join("") +
    "</div>"
  );
}
export function relations(a: A) {
  const list = a.links.filter(r => r.positions.length >= 2);
  const axis = a.cards
    .map(
      (c, i) =>
        '<text y="27" x="' +
        (80 + 160 * i) +
        '">' +
        e(c.name + "　") +
        glyphs(c.pillar).replaceAll("span", "tspan") +
        "</text>"
    )
    .join("");
  const paths: string[] = [];
  const arcs = list
    .map((r, i) => {
      const xs = r.positions.map(
        n => 80 + 160 * a.cards.findIndex(c => c.name === n)
      );
      const left = Math.min(...xs),
        right = Math.max(...xs);
      const y = 56 + i * 27;
      const color = /沖|刑|穿/.test(r.label) ? "#912f2a" : "#365967";
      const dash = r.label.includes("刑")
        ? "8 4"
        : r.label.includes("穿")
          ? "2 4"
          : "none";
      const path =
        left === right
          ? "M " + left + " 35 L " + left + " " + y + " l 24 0"
          : r.label.includes("沖")
            ? "M " + left + " 35 V " + y + " H " + right + " V 35"
            : "M " +
              left +
              " 35 Q " +
              left +
              " " +
              y +
              " " +
              (left + 20) +
              " " +
              y +
              " H " +
              (right - 20) +
              " Q " +
              right +
              " " +
              y +
              " " +
              right +
              " 35";
      const x = left === right ? left + 25 : (left + right) / 2;
      paths.push(
        '<path d="' +
          path +
          '" stroke="' +
          color +
          '" stroke-dasharray="' +
          dash +
          '" stroke-width="1.5" fill="none"/>'
      );
      return (
        '<rect x="' +
        (x - 54) +
        '" y="' +
        (y - 12) +
        '" width="108" height="22" fill="#f7ebe4"/><text x="' +
        x +
        '" y="' +
        (y + 5) +
        '" fill="' +
        color +
        '">' +
        e(r.chars.join("") + " " + r.label) +
        "</text>"
      );
    })
    .join("");
  return (
    '<svg class="fr-relations" viewBox="0 0 640 ' +
    (58 + 27 * list.length) +
    '" text-anchor="middle">' +
    axis +
    paths.join("") +
    arcs +
    "</svg>"
  );
}
export function elements(a: A) {
  const max = Math.max(1, ...a.strengths.map(x => x.weight));
  return a.strengths
    .map(
      v =>
        '<div class="fr-force"><b>' +
        v.element +
        '</b><div><i style="width:' +
        (100 * v.available) / max +
        '%"></i><i class="fr-held" style="width:' +
        (100 * v.constrained) / max +
        '%"></i></div><strong>' +
        v.weight +
        "</strong><span>" +
        e(v.branches.join("、") || "地支未藏") +
        "</span></div>"
    )
    .join("");
}
export function matrix(
  d: Report,
  series: ("work" | "money" | "home" | "capacity")[]
) {
  const labels = {
    work: d.kitchen.youth ? (d.kitchen.age! < 6 ? "陪伴" : "學習") : "工作",
    money: d.kitchen.youth ? "物品" : "收支",
    home: "家庭",
    capacity: "承載",
  };
  const header = series
    .map(key => '<th scope="col">' + labels[key] + "</th>")
    .join("");
  const rows = d.years
    .map(
      y =>
        '<tr><th scope="row">' +
        link("year-" + y.year, y.year + "　" + y.pillar) +
        "</th>" +
        series
          .map(
            key =>
              '<td data-level="' +
              y[key].level +
              '">' +
              e(y[key].label) +
              "</td>"
          )
          .join("") +
        "</tr>"
    )
    .join("");
  return (
    '<table class="fr-matrix"><thead><tr><th scope="col">流年</th>' +
    header +
    "</tr></thead><tbody>" +
    rows +
    "</tbody></table>"
  );
}
function periods(d: Report) {
  const all = d.months.flatMap(m => m.phases);
  const switches = all.filter(
    (v, i) =>
      !i ||
      v.early !== all[i - 1].early ||
      v.luck !== all[i - 1].luck ||
      v.active !== all[i - 1].active
  );
  const from = Date.parse(all[0].start),
    to = Date.parse(all.at(-1)!.endExclusive);
  const at = (v: string) => (100 * (Date.parse(v) - from)) / (to - from);
  return (
    label("大運與交接", "條長按本冊涵蓋日數計。斜紋為交運前先看的一段") +
    switches
      .map((p, i) => {
        const x = at(p.start),
          end = at(switches[i + 1]?.start ?? all.at(-1)!.endExclusive);
        return (
          '<div class="fr-shift"><b>' +
          p.start +
          "</b><span>" +
          (p.active === p.luck
            ? "月柱代運 " + glyphs(p.luck)
            : glyphs(p.luck) +
              (p.early ? " 提前看" : " 看") +
              glyphs(p.active)) +
          '</span><div><i style="margin-left:' +
          x +
          "%;width:" +
          (end - x) +
          "%;background:" +
          (p.early
            ? "repeating-linear-gradient(45deg,var(--dai) 0 2px,#e7ece7 2px 4px)"
            : "var(--ink)") +
          '"></i></div></div>'
        );
      })
      .join("")
  );
}
export function routes(d: Report, wealth = false) {
  const entries = d.analysis.routes.filter(
    r => !wealth || r.target === "wealth"
  );
  return (
    entries
      .map(
        r =>
          '<div class="fr-route"><b>' +
          prose(r.by) +
          "</b><span>" +
          e(r.way) +
          " →</span><b>" +
          prose(r.to) +
          "</b><span>" +
          e(
            r.path.includes("，")
              ? r.path.split("，").slice(1).join("，")
              : r.result
          ) +
          "</span></div>"
      )
      .join("") || chip("原局未見直接路徑，逐年核對實際條件。")
  );
}
export function yearMatrix(d: Report) {
  return matrix(d, ["work", "money", "home"]);
}
export function overview(d: Report): Page {
  const chart = d.years
    .map(y => {
      const group = d.months.filter(m => m.year === y.year);
      const qty = [
        group.filter(m => m.money.level === -1).length,
        group.filter(m => m.work.level === -1).length,
        group.filter(m => m.events.some(v => v.theme === "家庭")).length,
        group.filter(m => m.appointments?.length).length,
      ];
      return (
        '<div class="fr-year-count"><b>' +
        link("year-" + y.year, String(y.year)) +
        "<small>　" +
        group.length +
        " 月</small></b>" +
        qty
          .map(
            (n, i) =>
              "<div><span>" +
              (i === 3 && !d.appointmentsKnown ? "未填" : n + " 月") +
              '</span><div><i style="width:' +
              (n * 100) / group.length +
              "%;background:" +
              ["var(--ink)", "var(--dai)", "#a8853f", "#467588"][i] +
              '"></i></div></div>'
          )
          .join("") +
        "</div>"
      );
    })
    .join("");
  return {
    id: "annual-chart",
    part: "Ⅲ",
    title: "七年對照　·　先留哪些時間",
    body:
      '<div class="fr-lead">把需要多留時間的月份畫在一起，先查已約的事，再讀各年的安排。</div>' +
      label("需要預留的月數", "以當年收錄的節月為分母，首尾兩年只列本冊範圍") +
      '<div class="fr-year-count"><b>年份與月數</b><b>收支</b><b>工作</b><b>家庭</b><b>健康管理</b></div>' +
      chart +
      block(
        "收支與工作",
        "按月表中要先解牽制的格子計數。條長為這類月份在當年所占的比例。"
      ) +
      block("家庭", "列有家庭情境的月份供預留時間，有沒有約定還要問當事人。") +
      block(
        "健康管理",
        "只計已填就醫、覆查等日程所在的月份。未填就留空，不能從條長推斷健康。"
      ) +
      label("每年怎樣安排", "點年份查看起止與月表") +
      yearMatrix(d) +
      '<div class="fr-axis">' +
      link("action-index", "六類事件查閱") +
      link("wellness", "個性化養生") +
      "</div>",
  };
}
function graphic(d: Report, id: string) {
  const a = d.analysis;
  if (id === "natal")
    return (
      label("四柱與藏干", "左起年、月、日、時；鏤空框為日主") +
      pillars(a) +
      periods(d)
    );
  if (id === "workings")
    return (
      label("原局關係", "合用弧線，沖用折線，刑用虛線，穿用點線") +
      relations(a) +
      label("做功從哪裡到哪裡", "追到下一步請看出處與護衛") +
      routes(d) +
      (a.routes.some(r => r.path.includes("，"))
        ? block(
            "再看承接",
            "官生印、印再生日主，還要看印在地支有沒有根。印若虛透，先核實能動用的資源。"
          )
        : "")
    );
  if (id === "strength")
    return (
      label("五行分量", "實色可用，斜紋受制。各項按所在位置另計，不相加。") +
      elements(a) +
      block("旺點", a.power.join("、") || "分散，按各支查看。") +
      block(
        "貴點",
        a.noble.join("、") ||
          sealTalent(a) ||
          "未見單獨貴點，回到做功和承載看。"
      )
    );
  if (id === "capacity")
    return (
      label("根與靠山的位置", "條長為所在地支分量，根另以文字標出") +
      a.cards
        .map(
          c =>
            '<div class="fr-strip"><b>' +
            e(c.name + "支") +
            glyphs(c.branch) +
            '</b><div><i style="width:' +
            (100 * c.weight) / Math.max(...a.cards.map(k => k.weight)) +
            '%"></i></div><span>' +
            c.weight +
            (c.root ? "　有根" : "　　") +
            "</span></div>"
        )
        .join("") +
      label("承載與收支", "點年份查根、印、財與官殺") +
      matrix(d, ["capacity", "money"])
    );
  if (id === "career")
    return (
      label("按年對照", "點年份看工作及收款條件") +
      matrix(d, ["work", "money"]) +
      label("三條線各自核對", "每條線另有一頁，點題目進入") +
      a.careerLines
        .map(
          t =>
            '<div class="fr-rule"><b>' +
            link("line-" + t.id, t.title) +
            "</b>　" +
            prose(t.summary) +
            "</div>"
        )
        .join("")
    );
  if (id === "wealth")
    return (
      label("財從哪裡來", "每行按原局實有的路徑畫出") +
      routes(d, true) +
      label("每年收支", "橫條為可談落實的月數，按本冊涵蓋月份計") +
      d.years
        .map(y => {
          const months = d.months.filter(m => m.year === y.year);
          const n = months.filter(m => m.money.level === 1).length;
          return (
            '<div class="fr-shift"><b>' +
            link("year-" + y.year, y.year + " " + y.pillar) +
            "</b><span>" +
            e(y.money.label) +
            '</span><div><i style="width:' +
            (100 * n) / months.length +
            '%"></i></div><span>' +
            n +
            " / " +
            months.length +
            "</span></div>"
          );
        })
        .join("") +
      block(
        "核對",
        "色條標示月份多少，不估算收益。每一筆分開核對成本、交付及款項。"
      )
    );
  if (id === "remedy")
    return (
      label("按年查做法", "點年份查看流月，換擺日期另見日期表") +
      d.years
        .map(
          y =>
            '<div class="fr-rule"><b>' +
            link("year-" + y.year, String(y.year)) +
            "</b>　" +
            prose(y.remedy) +
            "</div>"
        )
        .join("")
    );
  const theme = { relationship: "感情", family: "家庭", travel: "出行" }[id];
  return (
    label("按年找出相關月份", "月份表示可核對的情境，沒有約定就不預設事件") +
    d.years
      .map(y => {
        const items = d.months.filter(
          m => m.year === y.year && m.events.some(v => v.theme === theme)
        );
        return (
          '<div class="fr-time-row"><b>' +
          link("year-" + y.year, y.year + " " + y.pillar) +
          "</b>" +
          (items.length
            ? items
                .map(m =>
                  link(
                    "m-" + m.id,
                    (m.id.startsWith(String(y.year)) ? "" : "翌") +
                      m.id.slice(-2) +
                      "月"
                  )
                )
                .join("")
            : "依已知日程安排") +
          "</div>"
        );
      })
      .join("")
  );
}
function travel(d: Report) {
  const moments = d.months.filter(m =>
    m.events.some(e => e.theme === "出行" && !e.basis)
  );
  const rows = moments.slice(0, 6);
  if (!rows.length)
    return block(
      "行前",
      "只按確定的行程排交通與交接。若行程未定，先把可改期的部分標出。"
    );
  return (
    label("另備交接的時段", "以下為有外出需要時的例子，點月份查交件安排") +
    rows
      .map(
        m =>
          '<div class="fr-rule">' +
          link("m-" + m.id, m.id + "　" + m.pillar) +
          "　" +
          prose(
            (/款|帳|結算|費/.test(m.action)
              ? "若要當面結算，先確認對方能辦理。"
              : /簽|合約|約定|口頭/.test(m.action)
                ? "若要當面簽署，先問能否同日取件。"
                : "若需到場，先問能否委託交接。") + m.action
          ) +
          "</div>"
      )
      .join("") +
    block(
      "回程",
      "交接時把出發日、在場人和可以遠端完成的事項分開。若改期，先通知接應的人。"
    )
  );
}
export function analysisPages(d: Report, extra: Extras) {
  const a = d.analysis,
    pages: Page[] = [];
  for (const c of a.chapters) {
    const comments = extra.entries.filter(row => row.id === c.id);
    const basis = c.basis.map(chip).join("");
    const main = graphic(d, c.id);
    pages.push({
      id: "chapter-" + c.id,
      part: "Ⅱ",
      title: c.title,
      body:
        '<div class="fr-lead onD">' +
        prose(c.body) +
        "</div>" +
        main +
        label("讀盤依據", "回到原局核對") +
        '<div class="fr-grid">' +
        basis +
        "</div>" +
        '<div class="fr-note">' +
        link("read-" + c.id, "往下讀　·　" + comments[0].title) +
        "　／　" +
        link("months", "對照節月") +
        "</div>",
    });
    pages.push({
      id: "read-" + c.id,
      part: "Ⅱ",
      title: c.title + "　·　細讀",
      body:
        '<div class="fr-steps">' +
        comments
          .map(
            (v, i) => "<div><b>0" + (i + 1) + "</b><br>" + e(v.title) + "</div>"
          )
          .join("") +
        "</div>" +
        comments
          .map(
            ({ title, body }, i) =>
              label("0" + (i + 1) + "　" + title) +
              '<p class="fr-text">' +
              prose(body) +
              "</p>"
          )
          .join("") +
        (c.id === "travel" ? travel(d) : "") +
        '<div class="fr-note">' +
        link("chapter-" + c.id, "回到圖表") +
        "　／　" +
        link("action-index", "核對行動") +
        "</div>",
    });
    if (c.id === "workings") {
      const groups = chunks(a.sources, 5);
      for (const [j, group] of Array.from(groups.entries())) {
        pages.push({
          id: "roots-" + j,
          part: "Ⅱ",
          title: "出處、源頭與護衛",
          body:
            '<div class="fr-lead">先分清同字出處與五行通根，再看誰生它、誰能護住它。</div>' +
            label("三個位置分開看", "同字與通根分開，斜對及隔柱另註") +
            '<div class="fr-rootrow"><b>原字</b><b>出處</b><b>源頭</b><b>護衛</b></div>' +
            group
              .map(
                r =>
                  '<div class="fr-rootrow"><b>' +
                  (r.char
                    ? e(r.location) + glyphs(r.char)
                    : ((
                        {
                          self: "日主",
                          wealth: "財",
                          officer: "官殺",
                          seal: "印",
                        } as Record<string, string>
                      )[r.key] ?? "未見")) +
                  "</b><span>" +
                  e(r.originText) +
                  "</span><span>" +
                  e(r.sourceHint || "未見") +
                  "</span><span>" +
                  e(r.guardHint || "未見") +
                  "</span></div>"
              )
              .join("") +
            label("做功方向", "從原局相連的位置讀起") +
            (a.routes
              .map(
                r =>
                  '<div class="fr-rule">' +
                  prose(r.path) +
                  "　·　" +
                  e(r.result) +
                  "</div>"
              )
              .join("") || chip("沒有直接相連的取用路徑，回到各年另看。")) +
            block("祿與刃", a.luRen.join("。") || "原局不列。") +
            block(
              "庫",
              a.tombs.join("。") || "原局地支未見庫，另看歲運帶入。"
            ) +
            block(
              "空亡",
              a.voids
                .map(q => q.basis + "柱所見 " + q.chars.join("、"))
                .join("。") || "未見"
            ),
        });
      }
    }
    if (c.id === "career") {
      for (const line of a.careerLines)
        pages.push({
          id: "line-" + line.id,
          part: "Ⅱ",
          title: line.title,
          body:
            '<div class="fr-lead onD">' +
            prose(line.summary) +
            "</div>" +
            label("原局與做法", "先看哪一段由自己掌握") +
            '<div class="fr-stack">' +
            line.basis.map(chip).join("") +
            "</div>" +
            block("做法", line.plan) +
            block("復查", line.review) +
            label(
              "回看每年的取捨",
              "列各年第一個收錄月，點年份進入全年三線對照"
            ) +
            d.years
              .map(y => {
                const m = d.months.find(x => x.year === y.year)!;
                const t = extra.lines.find(x => x.id === m.id)!;
                return (
                  '<div class="fr-rule">' +
                  link("lines-" + y.year + "-0", m.id) +
                  "　" +
                  prose(
                    line.id === "role"
                      ? t.role
                      : line.id === "delivery"
                        ? t.delivery
                        : t.receipt
                  ) +
                  "</div>"
                );
              })
              .join("") +
            '<div class="fr-note">' +
            d.years
              .map(y => link("lines-" + y.year + "-0", String(y.year)))
              .join("　／　") +
            "</div>",
        });
    }
  }
  return pages;
}
export const matrixStyle = `
.fr table.fr-matrix{width:100%;table-layout:fixed;border-collapse:separate;border-spacing:.65mm .55mm;line-height:1.32;font-size:10.5pt}
.fr .fr-matrix :is(th,td){text-align:center;vertical-align:middle;padding:.78mm .7mm;font-weight:600;overflow-wrap:anywhere}
.fr .fr-matrix thead th{background:#223e54;color:#fff;font-size:10pt;letter-spacing:.7pt}
.fr .fr-matrix thead th:first-child{width:27mm}
.fr .fr-matrix tbody th{background:#eef2f5;color:#182d40;white-space:nowrap}
.fr .fr-matrix tbody th a{display:block}
.fr .fr-matrix tbody th :is(a,span),.fr .fr-matrix td span,.fr .fr-line [data-level] :is(a,span){color:inherit!important}
.fr :is(.fr-matrix td,.fr-line>div,.fr-key)[data-level]{color:#162c3b;background:var(--cell-paper);border-left:1mm solid var(--cell-edge)}
.fr [data-level="-1"]{--cell-paper:#ffebe5;--cell-edge:#ce5036}
.fr [data-level="0"]{--cell-paper:#f2f4f7;--cell-edge:#8a9cac}
.fr [data-level="1"]{--cell-paper:#def5ee;--cell-edge:#008469}
`;

export const analysisStyle =
  matrixStyle +
  `
.fr-route,.fr-shift,.fr-year-count{display:grid;align-items:center;text-align:center;gap:1mm;grid-template-columns:1fr 16mm 1fr 28mm;font-size:9.7pt;padding:1.2mm 0;border-bottom:.2mm solid #dfcdc0}
.fr-route b{background:var(--paper2);padding:1mm}.fr-route b:first-child{background:#efdfd3}
.fr-shift{grid-template-columns:27mm 32mm 1fr auto}.fr-shift>div,.fr-year-count>div>div{height:4mm;background:#e9ddd5}
.fr-shift i,.fr-year-count i{display:block;height:100%;background:var(--dai)}
.fr-year-count{grid-template-columns:30mm repeat(4,1fr);padding:1.7mm 0;gap:2.5mm}.fr-year-count small{font-size:8.8pt}

.fr-pillars,.fr-rootrow,.fr-force,.fr-steps{display:grid;grid-template-columns:repeat(4,1fr);gap:2mm;text-align:center}
.fr-pillars>div{background:#f7e7db;border-top:1mm solid var(--ink);padding:2.5mm 1mm}
.fr-pillars>div:nth-child(n+3){background:#e4ecee;border-color:var(--dai)}
.fr-pair{font-size:22pt;display:flex;flex-direction:column;align-items:center;line-height:1.4;margin:1.4mm}
.fr-self{border:1.5pt solid #bd452e;border-radius:2mm;padding:0 2mm}
.fr-hidden{min-height:18mm;font-size:9.4pt}.fr-wt{font-size:9pt;border-top:.4pt solid #b8a791}
.fr-relations tspan{fill:currentColor}.fr .fr-relations{display:block;max-height:78mm;width:100%;font-size:15px;margin:auto}
.fr-rootrow{grid-template-columns:1fr 1.65fr 1fr 1fr;border-bottom:.4pt solid #d5bcb0;align-items:center;padding:2mm}
.fr-rootrow>span:nth-child(2){background:#e3eaeb;padding:2mm}
.fr-force{grid-template-columns:8mm 1fr 10mm 54mm;align-items:center;margin:2mm 0;font-size:9.5pt}
.fr-force>div{display:flex;height:4.8mm;background:#ebdcd3}.fr-force i{background:#893f32}
.fr-force .fr-held{background:repeating-linear-gradient(45deg,#a48247 0 1px,#ebd5a6 1px 3px)}
.fr-force>span{text-align:left}.fr-chip{background:#e7edef;border-left:.8mm solid var(--dai);padding:2.4mm;font-size:10pt}
.fr-chip:nth-child(even){background:#efddd1;border-color:var(--ink)}
.fr-time-row{display:flex;align-items:center;gap:.75mm;margin:.8mm 0;font-size:9.3pt}
.fr-time-row b{min-width:25mm}
.fr-time-row{padding:2mm 0;border-bottom:.25mm solid #e1caba;flex-wrap:wrap}
.fr-time-row>a{background:#e1e9ec;padding:1mm 1.2mm}
.fr-steps{grid-template-columns:repeat(auto-fit,minmax(26mm,1fr));gap:.9mm}
.fr-steps>div{padding:3mm .8mm;background:#ead6cb;font-size:9.6pt}
.fr-steps>div:nth-child(even){background:#dfeaec}.fr-steps b{font:18pt Georgia;color:var(--ink)}
.fr p.fr-text{line-height:1.9;margin:1mm 0 4mm;font-size:11.5pt}
`;
