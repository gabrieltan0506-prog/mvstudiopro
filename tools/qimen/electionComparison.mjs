import { compareElectionGods, periodEnd } from "./election.mjs";
import { activityLabel } from "./electionItems.mjs";

function verdict(item) {
  if (!item) return "旬首入中，起法待核";
  return (
    item.god +
    " · " +
    (item.pass
      ? "合筛选条件（" + item.pattern + "）"
      : "不取（" + item.reason + "）")
  );
}

// 对照沿用查询时段，不读取所选卡片。这样只在地盘出现的事项也能查到。
export function electionComparison(model, topic) {
  const box = document.createElement("details");
  box.id = "electGods";
  box.className = "rank-term";
  const title = document.createElement("summary");
  title.textContent = "八神分源复核 · 比较天盘与地盘";
  box.append(title);
  box.ontoggle = () => {
    if (!box.open || !box.isConnected || box.childElementCount > 1) return;
    const content = document.createElement("div");
    const note = document.createElement("p");
    note.textContent =
      "当前列表按天盘八神。W22 第 661 段另记择吉用地盘八神，W09 第 1967 段记地盘随六甲旬首，W27 第 638 段说现在与将来以天盘为主。这里列出至少一方符合条件、八神不同或地盘待核的事项。仅供对照，不增删入选时段。";
    content.append(note);
    let count = 0;
    try {
      for (const row of model.rows)
        for (const period of row.periods) {
          const time = row.date + "T" + period.start;
          for (const item of compareElectionGods(time, topic)) {
            const entry = document.createElement("p");
            const head = document.createElement("b");
            head.textContent =
              row.date +
              " " +
              period.start +
              "–" +
              periodEnd(time) +
              " · " +
              item.direction +
              " · " +
              activityLabel(item);
            const category = !item.earth
              ? "地盘待核"
              : item.sky.pass !== item.earth.pass
                ? "取舍不同"
                : item.sky.pattern !== item.earth.pattern
                  ? "同取异格"
                  : "同取同格";
            entry.append(
              head,
              document.createElement("br"),
              "天盘" + verdict(item.sky),
              document.createElement("br"),
              "地盘" + verdict(item.earth),
              document.createElement("br"),
              "旬首" + item.head + " · " + category
            );
            content.append(entry);
            count++;
          }
        }
      if (!count) content.append("这段时间没有需要分列的事项。");
      title.textContent = "八神分源复核 · " + count + " 项对照";
      box.append(content);
    } catch (e) {
      note.textContent = "八神对照未列出，请重新查询。" + e.message;
      box.append(note);
    }
  };
  return box;
}
