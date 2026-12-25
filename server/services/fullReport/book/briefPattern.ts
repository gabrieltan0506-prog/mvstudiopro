import { STEM_COMBINES, type Stem } from "../../../../shared/bazi";
import { bookRoot, elementOf } from "../engine/structure";
import type { Report } from "../report";
import { label, prose } from "./page";

type Analysis = Pick<Report["analysis"], "cards" | "links">;
type Reading = { analysis: Analysis } & Pick<Report, "annualPeriods">;

// 月令取名与实际取官、得财分开。同字隔柱是否相合沿用原局引擎。
function read({ cards, links }: Analysis) {
  const [year, month, day, hour] = cards;
  const visible = [year, month, hour];
  const dm = day.pillar[0];
  const qi = month.hidden[0];
  const peer = ["比肩", "劫財"].includes(qi.god);
  const officer = visible.find(c => c.god === "正官");
  const mixed = !!officer && visible.some(c => c.god === "七殺");
  const seal = visible.find(c => /印$/.test(c.god));
  const writer = visible.find(c => ["傷官", "食神"].includes(c.god));
  const money = (god: string) => /^(正|偏)財$/.test(god);
  const funds = [day, hour, month, year].find(c => money(c.hidden[0].god));
  const hasMoney = !!funds || visible.some(c => money(c.god));
  const hiddenMoney = cards.some(c => c.hidden.some(h => money(h.god)));
  const fromMonth = month.hidden.find(
    h =>
      !["比肩", "劫財"].includes(h.god) &&
      visible.some(c => c.pillar[0] === h.stem)
  );
  const asOfficer = peer && officer && !mixed && (seal || hasMoney);
  const linked =
    officer &&
    links.some(
      l =>
        l.label === "合" &&
        l.positions.includes("日") &&
        l.positions.includes(officer.name) &&
        l.chars.includes(dm) &&
        l.chars.includes(officer.pillar[0])
    );
  const output =
    writer?.god ?? (["食神", "傷官"].includes(qi.god) ? qi.god : "");
  const route = output && hasMoney ? output + "生財" : "";
  const name = asOfficer
    ? "建祿用官"
    : peer
      ? qi.god === "比肩"
        ? "建祿"
        : "月劫"
      : (fromMonth?.god ?? qi.god) + "格";
  const join = linked ? dm + officer.pillar[0] + "相合，官來合身" : "";
  const brief =
    name +
    "為主" +
    (route ? "，兼" + route : "") +
    "。" +
    (join ? join + "。" : "") +
    (mixed ? "官殺並透，須分清各自的權責。" : "");
  const base =
    dm +
    elementOf(dm) +
    "生於" +
    month.branch +
    "月，" +
    month.branch +
    "中本氣為" +
    qi.stem +
    "，是你的" +
    qi.god +
    "。";
  const basis =
    base +
    (asOfficer
      ? "建祿與月劫合論，另取" +
        officer.name +
        "干透出的" +
        officer.pillar[0] +
        "正官為用。"
      : peer
        ? "祿劫當令，先分清自己與合夥人各自能決定甚麼。"
        : fromMonth
          ? month.branch +
            "中所藏的" +
            fromMonth.stem +
            "透出天干，按" +
            fromMonth.god +
            "取格。"
          : "月支藏干未透，先按本氣看。");
  const earned =
    writer && route
      ? writer.name +
        "干" +
        writer.pillar[0] +
        "為" +
        writer.god +
        "，" +
        (money(writer.hidden[0].god)
          ? "坐下" +
            writer.branch +
            "藏" +
            writer.hidden[0].stem +
            "，為" +
            writer.hidden[0].god +
            "。"
          : "食傷能生財。") +
        (funds && funds !== writer
          ? funds.name +
            "支" +
            funds.branch +
            "又藏" +
            funds.hidden[0].stem +
            "，為" +
            funds.hidden[0].god +
            "。"
          : "") +
        "把本事做成能驗收的成果，才好開價。"
      : route
        ? "月令本氣是" +
          output +
          "，原局見財。能把多年累積的手藝教給別人，便多一條收入來源。"
        : hasMoney || hiddenMoney
          ? "原局見財。談成合作時，先算清成本和分成，留下的才是自己能用的錢。"
          : "財星未現，先分清誰出資、誰回款，別把承諾算作收入。";
  const title = linked
    ? dm +
      "與" +
      officer.pillar[0] +
      (officer === year ? "隔著月柱" : "緊鄰") +
      "相合，" +
      (officer === year ? "名分從外面的平台來。" : "正官直接合到日主。") +
      "能否作主，還要看誰有簽字權。"
    : officer
      ? officer.name +
        "干" +
        officer.pillar[0] +
        "為正官。接下職務前，先確認有哪些決定能由你簽字。"
      : "正官未透。遇上多人合作，把誰作最後決定寫進約定，免得臨時改口。";
  const thin =
    seal && !cards.some(c => bookRoot(seal.pillar[0] as Stem, c.branch));
  const backing = seal
    ? seal.name +
      "干" +
      seal.pillar[0] +
      "是" +
      seal.god +
      "，" +
      (thin
        ? "虛透，四支沒有出處。名分" +
          (linked ? "能合到身上" : "即使定了") +
          "，背後的人手和資源仍未必跟得上。"
        : "在地支有根。談授權時，可把能調動的人手和預算一併列明。")
    : "印星未透，接手之前先問清由誰提供人手、預算和書面授權。";
  const chain =
    officer && seal && hasMoney
      ? (route ? "你靠本事生財，" : "") +
        "財生官，官生印，印再生身。" +
        (thin ? "這條路最薄的一環在印。" : "")
      : route
        ? "收入要靠本事換來，報價應跟著交付內容走。"
        : "";
  return {
    name,
    brief,
    basis,
    route,
    earned,
    title,
    linked,
    backing,
    chain,
    seal,
    dm,
    officer,
    output,
    thin,
  };
}

export function patternSummary(d: Pick<Reading, "analysis">) {
  const r = read(d.analysis);
  return r.brief + r.chain + r.backing;
}

function comparison(r: ReturnType<typeof read>) {
  const rows = [
    [
      "李知府",
      "丁酉 丙午 丁巳 壬寅",
      "丁日生午月，取時干壬官，有財相助。" +
        (r.dm === "丁" && r.officer && r.officer.name !== "時"
          ? "同是丁日見壬官，他的壬在時干，你的壬在" + r.officer.name + "干。"
          : "對看正官落在哪一柱。"),
    ],
    [
      "金狀元",
      "乙卯 丁亥 丁未 庚戌",
      "正官格，財印並用。" +
        (r.thin
          ? "他的乙印坐卯有根，你的" +
            r.seal!.pillar[0] +
            "印虛透，差別在靠山能否承托。"
          : "他年干透印、時干透財，兩者分居兩端。"),
    ],
    [
      "梁丞相",
      "丁未 癸卯 癸亥 癸丑",
      "癸日生卯月，食神生財。" +
        (r.output === "食神" && r.route
          ? "你也有食神生財這條路，手藝和作品都能成為收入來源。"
          : r.route
            ? "他用食神，你用" + r.output + "，同是把本事換成收入。"
            : "年干丁財透出，從食神看收入的來路。"),
    ],
  ];
  return rows
    .map(
      row =>
        '<div class="br-row bp-case" style="grid-template-columns:21mm 44mm 1fr">' +
        row.map(t => "<div>" + prose(t) + "</div>").join("") +
        "</div>"
    )
    .join("");
}

export function pattern(d: Reading): string {
  const r = read(d.analysis);
  const phases = d.annualPeriods
    .flatMap(t => t.phases)
    .filter(
      (p, i, all) =>
        !i || p.luck !== all[i - 1].luck || p.active !== all[i - 1].active
    );
  const lines = phases.slice(0, 2).map((p, i) => {
    const seal = r.seal?.pillar[0];
    const binds =
      seal &&
      STEM_COMBINES.some(
        ([a, b]) =>
          (p.active === a && seal === b) || (p.active === b && seal === a)
      );
    const text = binds
      ? p.active +
        "來合" +
        seal +
        "，靠山容易有變。借平台的名義接案，先取得書面授權，再答應交期。"
      : p.active === "戌" && elementOf(r.dm) === "火"
        ? "戌為燥土火庫。火旺時，同伴也可能要分一份。開工前先談清出資、分工與分成。"
        : i
          ? r.route
            ? "舊約結清後再談續約。若對方增加內容，把追加費用與新期限一起寫明。"
            : "換人接手時，請新負責人確認原有承諾，免得兩頭都要你負責。"
          : r.route
            ? "先約好每一段交甚麼、由誰驗收，再按驗收結果分段收款。"
            : "接新責任前，核對可用人手與簽字權；交接時留下雙方確認的紀錄。";
    return (
      '<div class="br-row" style="grid-template-columns:47mm 1fr"><div>' +
      prose(p.start + " 起　看" + p.active) +
      "</div><div>" +
      prose(text) +
      "</div></div>"
    );
  });
  return (
    '<div class="bp-reading"><div class="fr-lead">' +
    prose(r.brief) +
    "</div>" +
    '<div class="bp-columns">' +
    [
      ["主格", r.name, r.basis],
      [r.route ? "兼格" : "財路", r.route || "收入與分配", r.earned],
      [
        r.linked ? "取官法" : "權責",
        r.linked ? "官來合身" : "名分與授權",
        r.title,
      ],
    ]
      .map(
        ([kind, name, body]) =>
          "<div><b>" +
          prose(kind + "　" + name) +
          "</b>" +
          prose(body) +
          "</div>"
      )
      .join("") +
    "</div>" +
    label("財、官與印", "名分與承載") +
    '<div class="bp-chain">' +
    prose(r.chain + r.backing) +
    "</div>" +
    label("古人命例 · 逐項對看", "用官、財印與生財") +
    comparison(r) +
    label("這一格怎麼走運", "按大運主事的字分段") +
    lines.join("") +
    "</div>"
  );
}

export const patternCss = `
.bp-reading{font-size:10.6pt;line-height:1.55}
.bp-columns{display:grid;grid-template-columns:repeat(3,1fr);margin:3.5mm 0 1mm;border-block:0.25mm solid var(--gold)}
.bp-columns>div{padding:2.6mm 2.5mm;text-wrap:pretty}
.bp-columns>div+div{border-left:.2mm solid #dacbb6}
.bp-columns b{display:block;color:var(--ink);font-size:10.8pt;margin-bottom:1.4mm}
.bp-columns>div:nth-child(2) b{color:var(--dai)}
.bp-chain{padding:2mm 2.4mm;background:#f0ecde;border-left:.8mm solid var(--dai)}
.bp-reading .br-row>div:nth-child(2){font-size:10.1pt}
.bp-case>div:nth-child(2){text-align:center}
.bp-case>div:first-child{background:#f6eee2}
`;
