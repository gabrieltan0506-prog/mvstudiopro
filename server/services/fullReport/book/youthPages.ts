import type { Report } from "../report";
import {
  block,
  label,
  link,
  prose,
  glyphs,
  escapeText as e,
  type Page,
} from "./page";
import { elements, relations, matrix } from "./analysis";
import { lastDay } from "./month";
import { seasonKitchen } from "./seasonKitchen";
import { learningNames } from "../youth";

export function youthPages(d: Report, suppressed: boolean) {
  const parent = d.kitchen.youth === "parent",
    age = d.kitchen.age!;
  const [task, kit] = learningNames(age);
  const page = (id: string, title: string, body: string, part = "Ⅱ"): Page => ({
    id,
    title,
    part,
    body,
  });
  const lead = (s: string) => '<div class="fr-lead onD">' + prose(s) + "</div>";
  const row = (a: string, b: string) =>
    '<div class="br-row" style="grid-template-columns:36mm 1fr"><div>' +
    a +
    "</div><div>" +
    b +
    "</div></div>";
  const list = (items: string[][]) =>
    items.map(([k, v]) => row(k, prose(v))).join("");
  const a = d.analysis,
    first = d.months[0];
  const contents = [
    ["natal", "四柱與運段", "先找本次起算日，再看當令字"],
    ["pattern", "原局關係", "從柱位讀合、沖與相互作用"],
    ["working-map", "做功圖", "對照箭頭和下方的序號"],
    ["guard-map", "源頭與護衛", "看本字和支援的來源"],
    ["workings", "日常安排", "把每件事分成準備、嘗試與回看"],
    ["strength", "五行分量", "比較原局的分量與牽制"],
    ["themes", "一起練習", "按實際情況選一項試試"],
    ["annual", "五個流年", "每年的起訖、交運與換段"],
    ["annual-actions", "逐年行動", "當年的重點與提醒"],
    ["months", "二十四節月", "選月份看每日分數與重點日"],
    ["medical", "四時生活", "節氣作息與家庭飲食"],
    ["alerts", "重要提醒", "先看實際約定，再安排日程"],
    ...(d.years[0].birthReading?.grid
      ? [["birth-grid", "生時九宮", "固定出生盤與運年落宮"]]
      : []),
  ];
  const cta = parent
    ? "由家長和孩子一起決定當天怎麼過。孩子的興趣與實際需要，比完成多少件事更重要。"
    : "把每天的建議當作可以選擇的小練習。遇到困難時，把具體問題帶給老師或家人。";
  const links = d.months
    .slice(0, 4)
    .map(m => row(link("m-" + m.id, m.start), prose(m.tag + "　" + m.action)))
    .join("");
  const index = page(
    "index",
    "閱讀次序　·　" + (parent ? "寫給家長" : "寫給同學"),
    lead(cta) +
      label(
        "本冊範圍",
        first.start + " 至 " + lastDay(d.months.at(-1)!.endExclusive)
      ) +
      contents.map(([id, k, v]) => row(link(id, k), v)).join("") +
      label("從這裡開始") +
      links,
    "Ⅰ"
  );
  const pattern = page(
    "pattern",
    "原局　·　四柱之間的關係",
    lead(
      "先找到日柱" +
        a.cards[2].pillar +
        "。上排看天干，下排看地支，同一個字落在不同柱位，分開看。"
    ) +
      relations(a) +
      label("四柱對照") +
      list(
        a.cards.map(c => [
          c.name + "柱　" + c.pillar,
          c.area +
            "　" +
            c.god +
            "。藏干　" +
            c.hidden.map(h => h.stem + "為" + h.god).join("、"),
        ])
      ) +
      label("本冊換段") +
      d.annualPeriods
        .map(y =>
          row(
            link("year-" + y.year, String(y.year)),
            y.phases
              .map(
                p =>
                  p.start +
                  "　" +
                  (p.active === p.luck
                    ? "月柱代運"
                    : p.early
                      ? "提前看"
                      : "看") +
                  glyphs(p.active)
              )
              .join("<br>")
          )
        )
        .join("")
  );
  const lines = a.careerLines
    .map(t => block(t.title, t.plan + " " + t.review))
    .join("");
  const practice = page(
    "workings",
    task + "　·　把一件事做完",
    lead(first.tendency) +
      label("本期可以這樣開始") +
      lines +
      label("從月曆找到實例", "按日期跳到當月") +
      links +
      label("五年對照") +
      matrix(d, ["work", "capacity", "home"])
  );
  const strength = page(
    "strength",
    "五行　·　原局分量與支援",
    lead(
      "色條展示各行分量，受牽制的部分另列。這些數字只用來讀原局，不能拿來評定能力。"
    ) +
      label("五行分量") +
      elements(a) +
      label("原局分布") +
      list(
        a.strengths.map(s => [
          s.element + "　" + s.weight,
          "可用 " +
            s.available +
            "　受牽制 " +
            s.constrained +
            "　" +
            (s.branches.join("、") || "地支未藏"),
        ])
      ) +
      label("可用的支援") +
      block("旺點", a.power.join("、") || "各支分看") +
      block("貴點", a.noble.join("、") || "沒有單列貴點") +
      label("回到本期") +
      block(first.tag, first.action + first.remedy)
  );
  const themes = page(
    "themes",
    parent ? "家裡的約定　·　陪伴和分工" : "學習和家庭　·　每週回看",
    lead(cta) +
      label("從日曆挑一件事") +
      d.months
        .slice(0, 6)
        .map(m => {
          const day =
            m.days.find(t => t.date === m.attention[0]?.start) ?? m.days[0];
          return row(
            link("day-" + day.date, day.date),
            prose(
              "宜做　" + day.plan.action + "。留意　" + day.plan.caution + "。"
            )
          );
        })
        .join("") +
      label("一起商量") +
      lines +
      block(
        "週末回看",
        parent
          ? "孩子在哪一件事上最願意多停一會？下週可以再留一段這樣的時間。"
          : "這週哪個問題已經能自己講清楚？把還不懂的地方寫在旁邊，下次從這裡開始。"
      )
  );
  const seasons = page(
    "medical",
    "四時生活　·　家庭日程",
    lead(
      parent
        ? "先看孩子現在的生活節奏。節氣用來記時，活動按所在地天氣和孩子的實際需要調整。"
        : "把休息排進課表。忙的時候先留出吃飯、休息和與家人說話的時間。"
    ) +
      label("四季各選一個節月", "點節月查看當期安排") +
      d.months
        .filter((_, i) => i % 3 === 0)
        .map((m, i) => {
          const t = m.terms[0],
            k = seasonKitchen(
              t.plan.name,
              i < 4 ? 0 : 1,
              d.kitchen,
              d.menuStyle,
              d.taste
            );
          return row(
            link("m-" + m.id, m.id + " " + t.plan.name),
            prose(m.tag + "。" + m.remedy) +
              (suppressed ? "" : "<br>" + e(k.dish))
          );
        })
        .join("") +
      label("家庭飲食") +
      block(
        "選材",
        suppressed
          ? "已收起食譜。家人請按已確認的限制安排。"
          : age === 0
            ? "輔食例子供家長預習。約六個月並已做好準備才可試，不能用節氣決定開始日期。"
            : "請家長確認食材適合，再按實際食量分取。刀火交給大人，食物煮熟再吃。"
      ) +
      block(
        "日常",
        seasonKitchen(
          first.terms[0].plan.name,
          0,
          d.kitchen,
          d.menuStyle,
          d.taste
        ).routine
      ) +
      block(
        "留意",
        "成長和飲食有疑問，請家長與兒科醫師核對。不要按日分改變照護。"
      ),
    "Ⅴ"
  );
  const alerts = page(
    "alerts",
    "重要提醒　·　把日期記在一起",
    lead(
      "流年交界看立春，節月從交節日讀起。交運當天按新運段列分。原有約定以實際通知為準。"
    ) +
      label("流年和運段") +
      d.annualPeriods
        .map(y =>
          row(
            link("year-" + y.year, String(y.year)),
            y.phases
              .map(
                p =>
                  p.start +
                  " 至 " +
                  lastDay(p.endExclusive) +
                  "　" +
                  glyphs(p.active)
              )
              .join("<br>")
          )
        )
        .join("") +
      label("近期重點日", "其餘日期見各節月紅框") +
      d.months
        .flatMap(m => m.attention)
        .slice(0, 7)
        .map(t =>
          row(
            link("day-" + t.start, t.start),
            prose(t.condition + "，" + t.action + "。")
          )
        )
        .join("") +
      label(task + "與" + kit) +
      block("再看一次", first.remedy),
    "Ⅴ"
  );
  return { index, pattern, practice, strength, themes, seasons, alerts };
}
