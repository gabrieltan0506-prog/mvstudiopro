import { monthlyHandoff } from "../../../shared/fullReportView";
import type { Report } from "./report";
import { youthDays, youthReader } from "./engine/youthDays";
type Marker = { level: number; label: string };

export function learningNames(age: number) {
  return age < 6 ? ["陪伴", "用品"] : ["學習", "物品"];
}
const levels = {
  care: ["減少轉場", "跟隨興趣", "一起探索"],
  study: ["拆小目標", "穩住進度", "嘗試新題"],
  kit: ["先看現有", "整理歸位", "善用材料"],
  home: ["留出空檔", "商量時間", "共同安排"],
  support: ["主動求助", "留意節奏", "輪流分擔"],
};
const label = <T extends Marker>(p: T, key: keyof typeof levels) => ({
  ...p,
  label: levels[key][p.level + 1],
});
const guide = [
  [
    "一起看圖",
    "挑一本孩子感興趣的繪本，先說說畫面裡的顏色。",
    "孩子移開視線就停一停，改天從喜歡的那頁再看。",
  ],
  [
    "輪流說話",
    "孩子發出聲音時回應一下，再留一點安靜的時間。",
    "記下孩子對什麼聲音有反應，和家人分享。",
  ],
  [
    "熟悉環境",
    "沿著熟悉的路走一小段，指給孩子看沿途的變化。",
    "出門不便時，在窗邊一起看看天色也可以。",
  ],
  [
    "整理日常",
    "把每天常用的物件分開放，讓接手的家人知道在哪裡。",
    "下一位照顧者找不到的東西，換個位置再試。",
  ],
  [
    "留住故事",
    "挑一件家裡的小事，慢慢說給孩子聽。",
    "記下當天的一個小反應，不拿別人的進度作比較。",
  ],
];
const morePlay = [
  [
    "找找顏色",
    "在窗邊指一種顏色，說說家裡還有哪些同色的東西。",
    "觀察孩子在哪裡多看了一眼，改天再找一找。",
  ],
  [
    "交換聲音",
    "在安靜的房間模仿孩子發出的聲音，等一等再接話。",
    "看看孩子喜歡怎樣的回應，不必要求跟著學。",
  ],
  [
    "聽聽周圍",
    "選一個安靜的時段，陪孩子聽聽風聲和腳步聲。",
    "記下孩子覺得自在的地方，下次可以再去。",
  ],
  [
    "簡化外出",
    "出門前把要用的物品裝在一起，安排一段能歇腳的路。",
    "看哪個環節最匆忙，下次提前準備。",
  ],
  [
    "家人接力",
    "換人照顧前，說清楚孩子今天的作息和喜好。",
    "把最有用的一句提醒留給下次接手的人。",
  ],
];
const moreStudy = [
  [
    "比較兩種解法",
    "找一道熟悉的題，試試畫圖和列式兩種做法。",
    "哪個步驟最容易說清楚？把它記下來。",
  ],
  [
    "找出遺漏",
    "把自己的答案和題目逐句對一遍，圈出沒用到的條件。",
    "改完後再讀一遍，看看還有沒有少答的地方。",
  ],
  [
    "講給家人聽",
    "挑一件剛學會的事，換個例子講給家人聽。",
    "聽聽家人的提問，把說不清楚的地方記下來。",
  ],
  [
    "從例子開始",
    "先照例題試做第一步，再蓋住原解法做下一步。",
    "把最需要提示的那一步留給明天再試。",
  ],
  [
    "列出疑問",
    "在筆記邊上寫下還需要請教的問題。",
    "問完後把答案放回原處，標出下次要看的頁碼。",
  ],
];
const school = [
  [
    "把題目讀清",
    "圈出題目真正要問的事，再用自己的話說一次。",
    "做完回頭看看，每一問是不是都有回答。",
  ],
  [
    "從錯題找線索",
    "選一道上次沒弄懂的題，標出第一個卡住的步驟。",
    "隔幾天蓋住答案重新做一次。",
  ],
  [
    "練習表達",
    "從喜歡的文章選一段，試著用三句話講清楚。",
    "請聽的人說說哪一句最清楚，哪一句還聽不懂。",
  ],
  [
    "先做一小步",
    "把一個大任務拆開，今天先做能獨立完成的部分。",
    "看看實際花的時間，再排下一步。",
  ],
  [
    "整理材料",
    "把筆記、講義和自己的疑問放在一起。",
    "下次複習先試著回答上次留下的問題。",
  ],
];
function suggestions(age: number, alternate = false) {
  if (age < 6) return alternate ? morePlay : guide;
  const set = alternate ? moreStudy : school;
  if (age < 12)
    return set.map(([title, action, review]) => [
      title,
      "陪孩子" + action,
      "讓孩子自己試一試。" + review,
    ]);
  return set;
}

export function youthReport(d: Report): Report {
  const { age, youth } = d.kitchen;
  if (!youth) return d;
  if (d.scope !== "basic" || age === undefined || youthReader(age) !== youth)
    throw Error("请核对签发时的阅读版本");
  const family = youth === "parent",
    little = age < 6;
  const lessons = suggestions(age);
  // 只把原有分项的轻重转成阅读建议，不从干支另编学习规则。
  const alternative = suggestions(age, true);
  function sequence() {
    const used = [0, 0, 0, 0, 0];
    return (p: { work: Marker; money: Marker }) => {
      const i =
        p.work.level < 0
          ? 3
          : p.money.level < 0
            ? 4
            : p.work.level > 0
              ? 2
              : p.money.level > 0
                ? 0
                : 1;
      return (used[i]++ % 2 ? alternative : lessons)[i];
    };
  }
  const yearly = sequence(),
    monthly = sequence();
  const work = little ? "care" : "study";
  const support = family
    ? "和家人對好接手的時間。"
    : "有困難時，帶著具體問題找老師或家人。";
  const kit = family
    ? "出門前和家人查一遍隨身物品。"
    : "先查手邊的材料，缺什麼再和家人商量。";
  const intro = family ? "給家長的陪伴手記" : "給你的學習手記";
  const years = d.years.map(y => {
    const [, action, review] = yearly(y);
    const prefix =
      y.work.level < 0
        ? "先把安排減到一件。"
        : y.work.level > 0
          ? "有餘力時可以換個做法。"
          : "照熟悉的節奏來。";
    const remedy = review + (y.capacity.level < 0 ? support : kit);
    const birthReading = y.birthReading && {
      ...y.birthReading,
      rows: y.birthReading.rows.map(r => {
        const p = r.palaces;
        if (!p) throw Error("生時盤缺少運段落宮");
        const positions = p.luck
          .map((n, i) => r.active[i] + "落" + n + "宮")
          .join("、");
        const evidence =
          positions +
          "。流年" +
          y.pillar[0] +
          "落" +
          p.yearStem +
          "宮，" +
          y.pillar[1] +
          "落" +
          p.yearBranch +
          "宮。";
        const detail =
          (r.active === r.luck
            ? "首運前按月柱看。"
            : r.early
              ? "已進氣，仍按原表日期交運。"
              : "本段看" + r.active + "。") + prefix;
        return {
          ...r,
          evidence,
          detail,
          short: detail,
          theme: learningNames(age)[0],
        };
      }),
    };
    return {
      ...y,
      work: label(y.work, work),
      money: label(y.money, "kit"),
      home: label(y.home, "home"),
      capacity: label(y.capacity, "support"),
      summary: prefix + action,
      remedy,
      birthReading,
    };
  });
  const months = d.months.map(original => {
    const m = youthDays(original, age);
    const [tag, action, review] = monthly(m);
    const tendency =
      m.work.level < 0
        ? "安排太密時，先保留最需要的一件事。"
        : m.work.level > 0
          ? "留一段不受打擾的時間，試試不同的做法。"
          : "先照平時的節奏做，到月底再看哪些地方值得保留。";
    const reminder = m.money.level < 0 ? kit : support;
    return {
      ...m,
      work: label(m.work, work),
      money: label(m.money, "kit"),
      tag,
      tendency,
      action: action + monthlyHandoff(m.phases.slice(1)),
      remedy: review,
      events: [
        {
          theme: "家庭" as const,
          trigger: family ? "家裡臨時改變計劃" : "課程或活動臨時改期",
          prepare: reminder,
          act: reminder,
          review,
          basis: m.pillar,
        },
      ],
    };
  });
  const careerLines = [...lessons.slice(0, 3)].map(
    ([title, plan, review], i) => ({
      id: "practice-" + i,
      title,
      plan,
      review,
      basis: [d.analysis.cards[i].pillar],
      summary: plan,
    })
  );
  const chapters = d.analysis.chapters.map((c, i) => ({
    ...c,
    title: i === 0 ? intro : lessons[i % 5][0],
    body: lessons[i % 5][1] + lessons[i % 5][2],
  }));
  return {
    ...d,
    analysis: { ...d.analysis, chapters, careerLines },
    years,
    months,
  };
}
