import { sealTalent } from "../engine/workingNotes";
import { supportEffect, supportPeriods } from "./strengthReading";
import type { Report } from "../report";
import {
  type Page,
  escapeText as e,
  prose,
  glyphs,
  label,
  block,
  link,
} from "./page";
import type { Gate } from "../engine/capacity";

const lead = (text: string) =>
  '<div class="fr-lead onD">' + prose(text) + "</div>";
const rule = (text: string) => '<div class="fr-rule">' + prose(text) + "</div>";
const small = (text: string) =>
  '<div class="fr-note">' + prose(text) + "</div>";
const grid = (columns: string, cells: string[], gap = "1mm") =>
  '<div style="display:grid;grid-template-columns:' +
  columns +
  ";gap:" +
  gap +
  ';margin:1.4mm 0">' +
  cells.join("") +
  "</div>";
const box = (
  html: string,
  background = "#fbf5ed",
  color = "#3c2c29",
  css = ""
) =>
  '<div style="padding:1.7mm;background:' +
  background +
  ";color:" +
  color +
  ";line-height:1.45;font-size:9.6pt;" +
  css +
  '">' +
  html +
  "</div>";
const head = (t: string) =>
  box(e(t), "var(--ink)", "#fff8ee", "letter-spacing:.4pt;text-align:center");
const bar = (n: number, color = "var(--ink)", max = 100, right = false) =>
  '<div style="height:3.6mm;background:#e8d7cd;display:flex;justify-content:' +
  (right ? "end" : "start") +
  '"><i style="display:block;background:' +
  color +
  ";width:" +
  (100 * n) / max +
  '%"></i></div>';
const stripe =
  "repeating-linear-gradient(125deg,#dfb9aa 0 3px,#f7e6dc 3px 6px)";
const markColor = (n: Gate) =>
  n === 1 ? "#2f5d50" : n === 0.5 ? "#b3d0bf" : n === 0 ? "#f0cfc9" : "#eee6d9";
const markName = (n: Gate) =>
  n === 1 ? "過" : n === 0.5 ? "半過" : n === 0 ? "不過" : "—";
const sumName = (n: number | null) =>
  n === null ? "—" : String(n).replace(".5", "½").replace("0½", "½");
const markBox = (m: Gate) =>
  box(
    markName(m),
    markColor(m),
    m === 1 ? "#fff" : "#362625",
    "text-align:center;font-weight:600"
  );
const pack = <T>(items: T[], limit: number) =>
  Array.from({ length: Math.ceil(items.length / limit) }, (_, i) =>
    items.slice(i * limit, (i + 1) * limit)
  );

export function capacityPages(d: Report): Page[] {
  const a = d.analysis,
    c = a.capacity;
  const pages: Page[] = [];
  const put = (id: string, title: string, body: string) =>
    pages.push({ id: "capacity-" + id, part: "Ⅲ", title, body });
  const roots = c.columns.filter(p => p.root),
    seals = c.columns.filter(p => p.isSeal);
  const virtual = seals.filter(p => p.virtual);
  const rootsAt = roots.map(p => p.name + "支" + p.branch);
  const inside = roots.filter(p => p.area === "家裡");
  const inSeal = c.columns.filter(
    p => p.area === "家裡" && (p.helper || (p.isSeal && !p.virtual))
  );
  const rootSummary = roots.length
    ? "日主" +
      a.cards[2].pillar[0] +
      "的根在" +
      rootsAt.join("、") +
      "，共" +
      roots.length +
      "處。"
    : "日主" + a.cards[2].pillar[0] + "在四支未見實根。";
  const sealSummary = seals.length
    ? seals
        .map(
          x =>
            x.name + "干" + x.stem + (x.virtual ? "虛透，腳下未見實根" : "有根")
        )
        .join("，") + "。"
    : "原局未見印透在天干，另看地支本氣。";
  const house = inside.length
    ? "家裡有" + inside.map(p => p.name + "支" + p.branch).join("、") + "作根。"
    : roots.length
      ? "根在家外，合作時先分清自己和對方各能承接哪一段。"
      : "手上的安排須先看有無印來接應。";
  const assist = inSeal.length
    ? "家裡的印見於" + inSeal.map(p => p.name + "柱").join("、") + "。"
    : "家裡未見透而有根的印或本氣印。";
  const role = (el: string) =>
    el === c.me
      ? "自身"
      : el === c.food
        ? "本事"
        : el === c.wealth
          ? "財"
          : el === c.officer
            ? "官殺"
            : "印";
  const ordered = a.strengths.slice().sort((x, y) => y.weight - x.weight);
  const strength = (el: string) => ordered.find(x => x.element === el)!;
  const max = ordered
    .filter(s => s.weight === ordered[0].weight)
    .map(s => s.element + s.weight)
    .join("、");
  const rootWeight = roots.reduce((sum, p) => sum + p.weight, 0);
  const sealWeight = c.columns
    .filter(p => p.support)
    .reduce((sum, p) => sum + p.weight, 0);
  const noun = a.noble.length
    ? a.noble.join("、") + "在家裡單獨成一面。再看誰能生它、護它。"
    : sealTalent(a) || "無。未見在家裡單獨決定高度的字，回到做功與承載看。";
  const origin = (key: string) => a.sources.find(x => x.key === key)!;
  const lines = ordered
    .map(s =>
      grid("23mm 1fr 12mm", [
        "<b>" + s.element + "　" + role(s.element) + "</b>",
        '<div><div style="display:flex;background:#eadbd3;height:4mm"><i style="width:' +
          s.available +
          '%;background:var(--ink)"></i><i style="width:' +
          s.constrained +
          "%;background:" +
          stripe +
          '"></i></div>' +
          small(s.branches.join("、") || "地支未藏此五行") +
          "</div>",
        '<b style="text-align:right">' + s.weight + "</b>",
      ])
    )
    .join("");
  put(
    "map",
    "承載 · 旺點 · 貴點",
    lead(
      rootSummary +
        sealSummary +
        "看錢和名分能不能留住，再看原有的根和靠山經得起哪些變動。"
    ) +
      label("三個位置分開看", "特有　／　由本位讀到做功") +
      grid(
        "repeat(3,1fr)",
        [
          box(
            "<b>承載　·　能接住的條件</b><br>" + e(house + assist),
            "#f4ded3"
          ),
          box(
            "<b>旺點　·　分量較大處</b><br>" +
              e(
                "月支" +
                  a.cards[1].branch +
                  "與時支" +
                  a.cards[3].branch +
                  "分占本位 50 與 48。五行底數以" +
                  max +
                  "居前。"
              ),
            "#eee3cf"
          ),
          box("<b>貴點　·　有沒有獨到處</b><br>" + e(noun), "#e3ebea"),
        ],
        "2mm"
      ) +
      label("五行本位", "實色為可用部分，斜紋為受牽部分") +
      lines +
      small(
        "地支月、時、年、日分別取 50、48、1、1。每項分量都從所在支讀取。同一支可藏多種五行，五條不能相加。"
      ) +
      label("四處各自核對", "原局不隨流年改寫") +
      a.cards
        .map(card =>
          block(
            card.name + "柱" + card.pillar,
            card.area +
              "，" +
              card.branch +
              "中藏" +
              card.hidden.map(s => s.stem + "（" + s.god + "）").join("、") +
              "。" +
              (card.root ? "此支為日主立根。" : "")
          )
        )
        .join("") +
      rule(
        "原局看根在哪裡，運年看哪些字來接應或牽動。先認清自己能調動的部分，其餘再看誰能幫忙。"
      )
  );
  const elements = ordered
    .map(s => {
      const parts = a.cards.flatMap(card =>
        s.branches.includes(card.name + "支" + card.branch)
          ? [card.name + "支" + card.branch + " " + card.weight]
          : []
      );
      return grid("24mm repeat(3,15mm) 1fr", [
        box(s.element + " · " + role(s.element)),
        ...[s.weight, s.constrained, s.available].map(n =>
          box("<b>" + n + "</b>" + bar(n))
        ),
        box(e(parts.join("、") || "未見藏干")),
      ]);
    })
    .join("");
  put(
    "force",
    "五行力量 · 每一份從哪裡來",
    lead(
      "本位先按所在支計。藏在支中仍取該支的分量。若暗合中一方受制，再將那一份分開列。"
    ) +
      label("從底數看可用部分", "各列同尺　／　滿格一百") +
      grid(
        "24mm repeat(3,15mm) 1fr",
        ["五行", "底數", "受制", "可用", "地支與分量"].map(head)
      ) +
      elements +
      rule(
        "合住的字仍按原來的五行看。合不另添分，運年到來也不另加在這張表上。"
      ) +
      label("接上財與名分的路", "由主路回看原局") +
      (a.routes.length
        ? a.routes
            .slice(0, 5)
            .map(r =>
              block(
                r.target === "wealth" ? "財" : "官殺",
                r.path +
                  "。" +
                  (r.result === "完整得到"
                    ? "兩端能相連。"
                    : "這一路要看能承接多少。")
              )
            )
            .join("")
        : rule("原局未列明可直接取到的路，先核實誰負責交付，誰有權作決定。")) +
      (a.routes.length < 3
        ? ["wealth", "officer"]
            .map((k, i) => {
              const row = origin(k);
              return block(
                i ? "官殺" : "財",
                row.char
                  ? row.location +
                      row.char +
                      "。" +
                      row.originText +
                      "。源頭" +
                      row.sourceHint +
                      "，護衛" +
                      row.guardHint +
                      "。"
                  : "天干與地支本氣未見，先從藏干看有沒有接應。"
              );
            })
            .join("")
        : "") +
      label("回到靠山", "有出處與有源頭分開看") +
      block(
        "自身",
        origin("self").originText +
          "。源頭" +
          origin("self").sourceHint +
          "，護衛" +
          origin("self").guardHint +
          "。"
      ) +
      block(
        "印",
        sealSummary +
          "源頭" +
          origin("seal").sourceHint +
          "，護衛" +
          origin("seal").guardHint +
          "。"
      ) +
      small(
        "斜對指相鄰兩柱一上一下。斜對及隔柱的接應較弱，不能當成緊貼在旁的生扶。"
      )
  );
  const pairs = [
    ["財", strength(c.wealth).weight, "根", rootWeight],
    ["官殺", strength(c.officer).weight, "印", sealWeight],
  ] as const;
  const butterfly = pairs
    .map(([x, l, y, r]) =>
      grid("22mm 1fr 1mm 1fr 22mm", [
        "<b>" + x + " " + l + "</b>",
        bar(l, "var(--dai)", 100, true),
        '<div style="background:var(--gold)"></div>',
        bar(r),
        '<b style="text-align:right">' + r + " " + y + "</b>",
      ])
    )
    .join("");
  put(
    "balance",
    "承載 · 接得住多少",
    lead(
      "承載看兩處。日主有根，自己有著力的地方。印能生身，還要看這個印有沒有根，能不能長久接應。"
    ) +
      label("根與印在盤上的位置", "特有　／　斜紋為虛透的印") +
      grid("1fr 1fr", [head("家外　·　年、月"), head("家裡　·　日、時")]) +
      grid(
        "repeat(4,1fr)",
        c.columns.map((p, i) =>
          box(
            "<b>" +
              p.name +
              "干　" +
              glyphs(p.stem) +
              "</b><br>" +
              e(p.virtual ? "印 · 虛透" : a.cards[i].god),
            p.virtual ? stripe : p.isSeal ? "#dbe9e3" : "#fff8f2"
          )
        )
      ) +
      grid(
        "repeat(4,1fr)",
        c.columns.map(p =>
          box(
            "<b>" +
              p.name +
              "支　" +
              glyphs(p.branch) +
              "</b><br>" +
              e(p.root ? "藏" + p.root + " · " + p.rank : p.baseGod) +
              "<br>本位 " +
              p.weight +
              bar(p.weight, "var(--ink)", 50),
            p.root ? "#f2d2c2" : p.helper ? "#dbe9e3" : "#fff8f2"
          )
        )
      ) +
      block(
        "哪裡",
        c.me +
          "的根見" +
          c.rootBranches.join("、") +
          "。" +
          rootSummary +
          sealSummary
      ) +
      block("家裡", house + assist) +
      label("兩邊各有多少", "左邊要接的，右邊能接的") +
      grid("1fr 1fr", [head("財與官殺"), head("根與靠山")]) +
      butterfly +
      small(
        "左右各以一百為滿格。財、官殺看原局本位。根取實根所在支，印取本氣印或透印的根，同支只計一次。虛透的印不加分。"
      ) +
      label("怎樣分擔", "先分開責任，再看收入") +
      block(
        "自己",
        roots.length === 1
          ? "目前只有一處根。臨時需要改期，先安排一位可代辦的人，再決定是否加接新事。"
          : roots.length
            ? "有幾處根，要看它們是否都能動用。一處受牽時，再看其他位置能否接手。"
            : "沒有實根可單取。先確認現有支援能否落實，再估計可以承擔的工時。"
      ) +
      block(
        "對外",
        virtual.length
          ? "透而無根的印見" +
              virtual.map(v => v.stem).join("、") +
              "。引薦、任命或承諾仍須落到人和日期。"
          : "若有穩定支援，把自己能辦與需別人接手的部分分列，避免重複安排。"
      ) +
      rule(
        "兩邊分量是分項對照，不能用除法換成實收比例。工作能接到多少，仍看時程、授權和驗收。"
      )
  );
  const risks = pack(c.risks, 5);
  for (const [i, part] of Array.from((risks.length ? risks : [[]]).entries())) {
    put(
      "risk" + (i ? "-" + (i + 1) : ""),
      "承載 · 怕什麼" + (i ? "（續）" : ""),
      lead(
        part.length
          ? "先看根受沖，再看印被合、克時有沒有護衛。同一件事若只動到靠山，和一下子失去唯一的支點，要分開處理。"
          : "期間內未見可直接列出的根印衝突。仍按每年的根與印分開核對，保留原來可用的支援。"
      ) +
        label("哪些安排可能有變", "按年份查看原因和做法") +
        part
          .map(r =>
            grid("47mm 1fr", [
              box(
                "<b>" +
                  e(r.cause) +
                  "</b>" +
                  "<br>" +
                  small(supportPeriods(d, r))
              ),
              box(e(supportEffect(r) + r.action), "#f3e9da"),
            ])
          )
          .join("") +
        (part.length < 3
          ? label("按年看可調動的條件", "從根印分欄回看") +
            grid(
              "repeat(" + d.years.length + ",1fr)",
              d.years.map(y =>
                box(
                  "<b>" + y.year + "</b><br>" + e(y.capacity.label),
                  y.capacity.level < 0
                    ? "#efd5c7"
                    : y.capacity.level > 0
                      ? "#cee2db"
                      : "#ece4d6"
                )
              )
            ) +
            rule(house + assist) +
            (part.length === 0
              ? block(
                  "有變動",
                  "即使這段未見原根受沖，也要核對人手。引薦人、交接人和簽字者各有權限，先把替手的範圍說明白。"
                ) +
                block(
                  "要保留",
                  sealSummary +
                    "現有文件與聯絡方式各留一份，先問明誰能確認原來的約定。"
                )
              : "")
          : "") +
        label(i ? "每年的交接安排" : "各年保留哪些條件", "點年份回查當年") +
        d.years
          .map(y =>
            grid("25mm 1fr", [
              "<b>" + link("year-" + y.year, y.year + " " + y.pillar) + "</b>",
              "<div>" +
                prose(
                  i > 1
                    ? y.remedy
                    : i
                      ? y.summary
                      : y.roots.replace(/[。；]$/, "") + "。" + y.seal
                ) +
                "</div>",
            ])
          )
          .join("") +
        small(
          "年份只指本書所含月份。交運年先後有別，不能把某一段的影響推到全年。"
        ) +
        rule(
          "根有變動，先核交付和替手。印受牽，先看文件和授權。同類也得力時，先把共同開支和個人所得分列。"
        )
    );
  }
  const cols = "32mm 1fr 18mm 18mm 18mm 24mm";
  put(
    "matrix",
    "承載 · 逐年過三關",
    lead(
      "第一關看來的字能不能留住。第二關看幫到自己還是同類也分得一份。第三關再看同年原有的根和印有沒有受牽。"
    ) +
      label("原局、流年與運段", "右條由三格合計　／　滿格三關") +
      grid(
        cols,
        ["年份或運段", "來的是甚麼", "留住", "幫誰", "護根印", "過關"].map(head)
      ) +
      grid(cols, [
        box("<b>原局</b>"),
        box(e(rootsAt.join("、") || "未見實根")),
        ...[0, 1, 2, 3].map(() => markBox(null)),
      ]) +
      c.rows
        .map(r =>
          grid(cols, [
            box(link("year-" + r.year, r.title)),
            box(prose(r.arrival)),
            ...r.marks.map(markBox),
            box(
              "<b>" +
                sumName(r.total) +
                "</b>" +
                (r.total === null ? "" : bar(r.total, "#2f5d50", 3))
            ),
          ])
        )
        .join("") +
      grid("repeat(4,1fr)", [
        markBox(1),
        markBox(0.5),
        markBox(0),
        markBox(null),
      ]) +
      small(
        "過一關記 1，半過記 ½，不過記 0。橫線為無來字或尚不能判定。沒有新根印的年份照原局看，若原有承載受損，另標第三關。各段不相加。"
      ) +
      label("看懂右條再安排", "不與流日總分混讀") +
      block(
        "有接應",
        "三關都過，先拿一件已經能辦的事試行，看支援能否如約接上。"
      ) +
      block(
        "受牽",
        "找出哪一關受牽。靠山被合時先確認對方可用時間，根被沖時先預留交接，再談增加責任。"
      )
  );
  for (const [i, part] of Array.from(pack(c.rows, 9).entries())) {
    put(
      "detail" + (i ? "-" + (i + 1) : ""),
      "承載 · 逐年三關說明" + (i ? "（續）" : ""),
      lead(
        "看清來的是甚麼，逐關回到原局。流年只看當年新增的條件，當令運支另列一行。"
      ) +
        label("從來字到行動", "由左到右依次讀三關") +
        grid(
          "28mm repeat(3,1fr)",
          ["時間", "① 留不留得住", "② 這一份幫誰", "③ 原有承載"].map(head)
        ) +
        part
          .map(r =>
            grid("28mm repeat(3,1fr)", [
              box(
                "<b>" +
                  link("year-" + r.year, r.title) +
                  "</b><br>" +
                  prose(r.conclusion),
                "#ecdaca"
              ),
              ...r.reasons.map((s, j) =>
                box(
                  '<div style="height:1.1mm;margin-bottom:1mm;background:' +
                    markColor(r.marks[j]) +
                    '"></div>' +
                    prose(s)
                )
              ),
            ])
          )
          .join("") +
        small(
          "每格上方的色條對應" +
            (i ? "前面" : "上頁") +
            "的三關。若只見根印其中一邊，另一邊仍須核實。"
        ) +
        rule(
          "新來的字只在相應時段看，不改原局分量。到了換段日，已履行的約定照原來的辦，未落實的逐項再問一次。"
        )
    );
  }
  return pages;
}
