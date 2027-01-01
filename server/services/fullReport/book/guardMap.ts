import { ELEMENTS, HIDDEN_STEMS, hiddenByElement, type Branch, type Stem } from "../../../../shared/bazi";
import { bookRoot, elementOf, unique } from "../engine/structure";
import type { Report } from "../report";
import { escapeText as e, type Page } from "./page";

type Card = Report["analysis"]["cards"][number];
type Place = { hidden?: boolean; index: number; stem: boolean; char: string; label: string };
type Lane = {
  role: string;
  target: Place[];
  source: Side;
  guard: Side;
  exact: Card[];
  roots: Card[];
};
type Side = { names: string[]; state: string; soft: boolean; };
const letters = (p: Place[]) => unique(p.map(t => t.char)).join("、");
const branch = (c: Card) => c.name + "支" + c.branch;
const rooted = (p: Place, cards: Card[]) =>
  !p.stem || cards.some(c => bookRoot(p.char as Stem, c.branch));

// 左邊列源頭，右邊列護衛。兩個箭頭都指向對象，不把護衛畫成受護者。
function side(
  target: Place[],
  visible: Place[],
  cards: Card[],
  guard: boolean
): Side {
  const empty = { names: [], state: "缺", soft: true };
  if (!target.length) return empty;
  const element = ELEMENTS.indexOf(elementOf(target[0].char));
  const want = ELEMENTS[(element + (guard ? 1 : 4)) % 5];
  const all = visible.filter(p => elementOf(p.char) === want);
  // 查全各支藏干。本气已经由地支表示，避免重复。
  const hidden = hiddenByElement(cards.map(c => c.branch), want)
    .map(h => branch(cards[h.index]) + "藏" + h.stem);
  if (!all.length)
    return hidden.length ? { names: hidden, state: "藏干，力量弱", soft: true } : empty;
  const each = target.map(t => {
    const who = target.some(v => v !== t && v.char === t.char)
      ? t.label
      : t.char;
    const near = all.filter(p => Math.abs(p.index - t.index) === 1);
    const same = all.filter(p => p.index === t.index);
    const next = near.filter(p => t.stem && p.stem);
    const close = [...same, ...next];
    const chosen = guard || !close.length ? all : close;
    const thin = (p: Place) =>
      !rooted(p, cards) &&
      !cards.some(c => c.hidden.some(h => h.stem === p.char));
    const relation = (p: Place) =>
      thin(p)
        ? "虛透，薄"
        : close.includes(p)
          ? guard
            ? "有"
            : same.includes(p)
              ? "同柱"
              : "相連"
          : !near.includes(p)
            ? guard
              ? "隔柱"
              : "隔柱，弱"
            : t.stem !== p.stem
              ? "斜對，弱"
              : guard
                ? "鄰支"
                : "鄰支，弱";
    const states = unique(chosen.map(relation));
    const state =
      states.length === 1
        ? states[0]
        : guard && states.includes("有")
          ? "有"
          : target.length === 1
            ? chosen
                .map(p => p.label + relation(p).replace("，弱", "弱"))
                .join("、")
            : states.join("及");
    return {
      who,
      names: chosen.map(p => p.label),
      state,
      soft: chosen.every(thin) || !close.length,
    };
  });
  const names = unique([...each.flatMap(v => v.names), ...hidden]);
  if (!names.length) return empty;

  const common = each.every(
    v => v.state === each[0].state && v.names.join() === each[0].names.join()
  );
  const state = common
    ? each[0].state
    : each
        .map(
          v => v.who + v.state.replace("，弱", "弱").replace("虛透，薄", "虛透")
        )
        .join("、");
  return {
    names,
    state: hidden.length ? "藏干，力量弱" : state,
    soft: each.every(v => v.soft),
  };
}

export function lanes(d: Report): Lane[] {
  const { cards, sources } = d.analysis;
  if (
    cards.length !== 4 ||
    cards.some(
      (c, i) =>
        c.name !== "年月日時"[i] ||
        c.branch !== c.pillar[1] ||
        !Number.isFinite(c.weight)
    )
  )
    throw Error("護衛圖四柱資料不全");
  const visible = cards.flatMap((c, index): Place[] => [
    {
      index,
      stem: true,
      char: c.pillar[0],
      label: c.name + "干" + c.pillar[0],
    },
    { index, stem: false, char: c.branch, label: branch(c) },
  ]);
  if (visible.some(p => !elementOf(p.char))) throw Error("護衛圖四柱字形有誤");
  const day = visible[4];
  const base = ELEMENTS.indexOf(elementOf(day.char));
  return ["自身", "才華", "財", "官殺", "印"].map((role, i) => {
    const element = ELEMENTS[(base + i) % 5];
    const matches = visible.filter(p => elementOf(p.char) === element);
    const stems = matches.filter(p => p.stem);
    // 同一類可以同時見於兩柱，保留所有並列的本字，核對引擎選中的代表字。
    const primary = i === 0 ? [day] : stems.length ? stems : matches;
    // 无明字时保留藏干本字。食伤一栏还要分清食神和伤官，不能只列已透的一字。
    const target = [...primary];
    if (!primary.length || i === 1) {
      const seen = new Set(primary.map(p => p.stem ? p.char : cards[p.index].hidden[0].stem));
      for (const [index, c] of Array.from(cards.entries())) {
        for (const h of c.hidden) {
          if (elementOf(h.stem) !== element || seen.has(h.stem)) continue;
          target.push({ index, stem: false, hidden: true, char: h.stem, label: branch(c) + "藏" + h.stem });
          if (primary.length) seen.add(h.stem);
        }
      }
    }
    const key = ["self", "", "wealth", "officer", "seal"][i];
    const ref = sources.find(s => s.key === key);
    if (
      key &&
      (!ref ||
        (target.length
          ? !target.some(
              p => p.char === ref.char && p.label === ref.location + ref.char
            )
          : !!ref.char))
    )
      throw Error("護衛圖本字與命盤不符");
    const exact = cards.filter((c, index) =>
      target.some(p =>
        p.stem || p.hidden ? c.hidden.some(h => h.stem === p.char) : p.index === index
      )
    );
    const roots = cards.filter(
      c =>
        !exact.includes(c) &&
        target.some(p => p.stem && bookRoot(p.char as Stem, c.branch))
    );
    return {
      role,
      target,
      source: side(target, visible, cards, false),
      guard: side(target, visible, cards, true),
      exact,
      roots,
    };
  });
}

export function sideText(s: Side): string {
  return s.names.length
    ? s.names.join("、") + (s.names.some(n => n.includes("藏")) ? "（藏干，力量弱）" : "")
    : "缺";
}

function group(s: Side, guard: boolean, target: string) {
  if (!target) {
    const blank = '<div class="gm-node gm-soft"><b>—</b><small>原局無本字</small></div>';
    return guard ? "<i></i>" + blank : blank + "<i></i>";
  }
  const name = s.names.length
    ? s.names.map(v => "<span>" + e(v) + "</span>").join("、")
    : "缺";
  const hint = !s.names.length
    ? guard
      ? "未見護衛"
      : "未見源頭"
    : guard
      ? "護" + target + "　·　" + s.state
      : s.state;
  const arrow = s.names.length
    ? '<i class="gm-arrow" aria-hidden="true"></i>'
    : "<i></i>";
  const box =
    '<div class="gm-node' +
    (s.soft ? " gm-soft" : "") +
    '"><b>' +
    name +
    "</b><small>" +
    hint
      .split("、")
      .map(v => "<span>" + e(v) + "</span>")
      .join("、") +
    "</small></div>";
  return guard ? arrow + box : box + arrow;
}
function lane(row: Lane) {
  const { role, target, source, guard } = row;
  const name = letters(target);
  const center =
    '<div class="gm-center"><strong>' +
    e(name || "缺") +
    "</strong><small>" +
    e(target.map(p => p.hidden ? p.label : p.label.slice(0, 2)).join("、") || "未見本字") +
    "</small></div>";
  return (
    '<div class="gm-grid gm-route"><b>' +
    (role === "才華" ? "才華（食傷）" : role) +
    "</b>" +
    group(source, false, name) +
    center +
    group(guard, true, name) +
    "</div>"
  );
}
function weight(row: Lane) {
  const { target, role, exact, roots } = row;
  const all = [...exact, ...roots];
  const cells = (cs: Card[]) =>
    cs.map(c => "<span>" + e(branch(c)) + "</span>").join("、") || "—";
  const bars = all
    .sort((a, b) => b.weight - a.weight)
    .map(
      c =>
        '<div class="gm-meter"><span>' +
        e(c.name) +
        '</span><i><b class="' +
        (c.area === "家裡" ? "gm-in" : "gm-out") +
        '" style="width:' +
        c.weight * 2 +
        '%"></b></i><strong>' +
        c.weight +
        "</strong></div>"
    )
    .join("");
  return (
    '<div class="gm-row"><b>' +
    (role === "才華" ? "才華（食傷）" : role) +
    " · " +
    e(letters(target) || "缺") +
    "</b><div>" +
    cells(exact) +
    "</div><div>" +
    cells(roots) +
    "</div><div>" +
    (bars || (!target.length ? "未見本字" : "虛透")) +
    "</div></div>"
  );
}

// 只查原局全无的五行，运、年分列，保留交运前后的不同运柱。
function replenishment(d: Report, rows: Lane[]): string {
  const base = ELEMENTS.indexOf(elementOf(rows[0].target[0].char));
  return rows.flatMap((row, i) => {
    if (row.target.length) return [];
    const want = ELEMENTS[(base + i) % 5];
    const found = (p: string) => {
      const direct = p.split("").filter(c => elementOf(c) === want);
      const hidden = HIDDEN_STEMS[p[1] as Branch]?.slice(1)
        .filter(c => elementOf(c) === want).map(c => p[1] + "藏" + c + "（藏干，力量弱）") ?? [];
      return [...direct, ...hidden].join("、");
    };
    const steps = unique(d.annualPeriods.flatMap(t => t.phases.map(p => p.luck)));
    const describe = (p: string, label: string) => {
      const text = found(p);
      return text ? [label + "補" + text] : [];
    };
    const matches = [
      ...steps.flatMap(p => describe(p, p + "運")),
      ...d.years.flatMap(y => describe(y.pillar, y.year + "年")),
    ];
    const before = rows[(i + 4) % 5];
    const after = rows[(i + 1) % 5];
    const effect = [before.target.length && "護" + letters(before.target),
      after.target.length && "生" + letters(after.target)].filter(Boolean).join("、");
    return ["原局缺" + want + "，" + (matches.join("，") || "所列歲運未補") +
      (matches.length && effect ? "，可" + effect : "") + "。"];
  }).join("");
}

export function guardMap(d: Report): Page {
  const rows = lanes(d);
  const timing = replenishment(d, rows);
  const [self, , money, office, seal] = rows;
  const weak =
    seal.target.length &&
    !seal.exact.length &&
    !seal.roots.length &&
    self.source.state === "虛透，薄";
  const missing = rows
    .filter(r => r.target.length && !r.guard.names.length)
    .map(r => r.role);
  const focus = weak
    ? e(letters(seal.target)) +
      "印虛透。" +
      (office.guard.state === "虛透，薄"
        ? "你的源頭與名分的護衛都偏薄。"
        : "你的源頭偏薄。")
    : missing.length
      ? missing.join("、") + "未見護衛。"
      : self.guard.names.length
        ? "護住你的有" + e(self.guard.names.join("、")) + "。"
        : "自身護衛缺。";
  const income = money.exact.length
    ? "財在" + e(money.exact.map(branch).join("、")) + "。"
    : "";
  const conclusion =
    money.exact.length && money.exact.every(c => c.area === "家裡")
      ? "財落在家裡，先把自己能支配的實收款單獨記帳。"
      : "涉及分成，先分清自己的收入和要交給別人的款項。";
  const roots = d.analysis.cards.filter(c =>
    bookRoot(self.target[0].char as Stem, c.branch)
  );
  const advice =
    roots.length && roots.every(c => c.area === "家外")
      ? "你的根在家外，談合作時把平台分成、權責和結算日寫清楚。"
      : weak
        ? "承諾尚未落實前，先按手上已有的人力安排。"
        : "接手前先核對可用時間與人手。";
  return {
    id: "guard-map",
    part: "Ⅱ",
    title: "出處 · 源頭 · 護衛（庇佑）",
    body:
      '<div class="gm"><div class="gm-lead"><b>特有</b><span>' +
      income +
      focus +
      "</span></div>" +
      '<div class="gm-panel"><div class="gm-grid gm-head"><span>對象</span><span>源頭 · 誰生它</span><i></i><span>本字 · 位置</span><i></i><span>護衛 · 誰護住它</span></div>' +
      rows.map(lane).join("") +
      '<div class="gm-key">' +
      e(timing || "箭頭指向中間的本字。標明藏干的部分力量弱，位置分量另列於下表。") +
      '</div></div>' +
      '<div class="gm-panel"><div class="gm-title"><b>出處與根的分量</b><span><i class="gm-out"></i>家外　<i class="gm-in"></i>家裡</span></div>' +
      '<div class="gm-row gm-cols"><b>對象 · 本字</b><b>同字出處</b><b>另見的根</b><b>地支位置分量</b></div>' +
      rows.map(weight).join("") +
      '<div class="gm-key">同一支兼有出處與根時，只列一次。橫線表示沒有該項。</div></div>' +
      '<div class="gm-tail"><div><b>合作</b>' +
      (d.kitchen.youth ? d.months[0].events[0].act : advice) +
      "</div><div><b>" +
      (d.kitchen.youth ? "提醒" : "收支") +
      "</b>" +
      (d.kitchen.youth ? d.months[0].remedy : conclusion) +
      "</div></div></div>",
  };
}

export const guardStyle = `
.gm{font-size:10.4pt;line-height:1.5}
.gm-lead{display:flex;align-items:center;gap:3mm;padding:2.8mm 3mm;background:var(--paper2);color:var(--dai);font-size:11.2pt}
.gm-lead>b{border:.35mm solid var(--ink);color:var(--ink);padding:0 1.5mm;letter-spacing:.4mm;flex-shrink:0;font-size:9pt}
.gm-panel{background:#fffdfa;margin:4mm 0 0;border-top:.55mm solid var(--ink);padding:2.5mm 3mm}
.gm-grid{display:grid;grid-template-columns:14mm minmax(0,1fr) 10mm 38mm 10mm minmax(0,1fr);align-items:center;text-align:center}
.gm-head{font-weight:600;color:var(--ink);font-size:9.6pt;margin:0 0 2mm}
.gm-route{margin:0 0 1.7mm}
.gm-route>b{color:var(--ink);text-align:left;font-size:10.7pt}
.gm-center,.gm-node{display:flex;flex-direction:column;justify-content:center;align-items:center;padding:1.4mm 1mm;border-radius:1.4mm;min-height:15mm;background:var(--dai);color:#fffdfa}
.gm-center{background:var(--ink);min-height:16.5mm}
.gm-center strong{font-size:14.4pt;line-height:1.35}
.gm-node b{font-size:11.6pt;line-height:1.45;text-wrap:balance}
.gm-row span, .gm-node span{display:inline-block}
.gm-route small{font-size:8.8pt;color:inherit;line-height:1.48}
.gm-soft{background:var(--paper2);color:var(--dai);border:.27mm solid var(--dai)}
.gm-arrow{display:block;position:relative;background:var(--dai);height:.48mm}
.gm-arrow:after{position:absolute;content:"";top:-.96mm;right:0;border:1.2mm solid transparent;border-left:2.2mm solid var(--dai);border-right:0}
.gm-arrow:nth-child(5){transform:rotate(180deg)}
.gm-key{font-size:8.9pt;color:#5c4b42;line-height:1.5;margin-top:1.5mm}
.gm-title{display:flex;align-items:center;justify-content:space-between;margin:0 0 2mm}
.gm-title>b{color:var(--ink);font-size:12.4pt}
.gm-title span{font-size:9.4pt}
.gm-title i{display:inline-block;width:2.5mm;height:2.5mm;margin-right:1mm}
.gm-out{background:var(--ink)}.gm-in{background:repeating-linear-gradient(115deg,transparent 0 1.4mm,#ffffff6b 1.4mm 1.7mm),var(--dai)}
.gm-row{display:grid;grid-template-columns:23% 23% 21% 33%;padding:1.55mm 0;align-items:center;border-bottom:.2mm solid #dfd1bd}
.gm-row>div,.gm-row>b{padding:0 .7mm}
.gm-cols{background:var(--ink);color:#fffbef}
.gm-meter{display:grid;grid-template-columns:5mm 1fr 6mm;align-items:center;gap:1mm;font-size:9.3pt}
.gm-meter i{height:2.3mm;background:#f0e9df}
.gm-meter i b{display:block;height:100%}
.gm-meter strong{text-align:right}
.gm-tail{display:grid;grid-template-columns:1fr 1fr;gap:4mm;margin-top:4mm}
.gm-tail>div{padding:2.4mm 3mm;border-top:.5mm solid var(--gold);background:#fffdfa}
.map-tight .gm-panel{margin-top:1.8mm;padding-block:1.4mm}
.map-tight .gm-route{margin-bottom:.7mm}
.map-tight .gm-node,.map-tight .gm-center{padding-block:.6mm;min-height:14mm}
.map-tight .gm-row{padding-block:.8mm}
.map-tight .gm-tail{margin-top:1.8mm}
.gm-tail b{color:var(--ink);margin-right:2mm}
`;
