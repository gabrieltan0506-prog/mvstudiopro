import {
  excludedEarthGod,
  excludedElectionGod,
  earthGodLabel,
} from "./electionGods.mjs";
import { electionDirection } from "./doorDirections.mjs";
import { electionPatternIssue } from "./combinations.mjs";
import {
  compareElectionGods,
  electionRoomLimit,
  periodEnd,
} from "./election.mjs";
import { activityLabel } from "./electionItems.mjs";

function verdict(item, selected, label = item.god) {
  if (!selected && item.pass)
    return label + " · 单盘见格（" + item.pattern + "），不入选";
  // 戊加丙两盘同格，核资提醒仍可能不同。只读本盘理由，不把提醒当作取舍条件。
  const note = item.pattern === "青龙回首" ? " · " + item.reason : "";
  return (
    label +
    " · " +
    (item.pass
      ? "合筛选条件（" + item.pattern + "）" + note
      : "不取（" + item.reason + "）")
  );
}

// 对照沿用查询时段，不读取所选卡片。这样只在地盘出现的事项也能查到。
export function electionComparison(model, topic) {
  const box = document.createElement("details");
  box.id = "electGods";
  box.className = "rank-term";
  const title = document.createElement("summary");
  title.textContent = "八神对照 · 比较天盘与地盘";
  box.append(title);
  box.ontoggle = () => {
    if (!box.open || !box.isConnected || box.childElementCount > 1) return;
    const content = document.createElement("div");
    const note = document.createElement("p");
    note.textContent =
      "实选按用户裁定，取用方天盘临腾蛇或任一盘临白虎即剔除，修造慎用仅作提醒，涉及八神的格一律按地盘。W22 第 661 段记择吉用地盘八神，W09 第 1967 段记地盘随六甲旬首，W27 第 638 段说现在与将来以天盘为主。这里列出至少一方符合条件、八神不同的事项。旬首入中时从坤二起地盘八神，依 W09 第 1211、1967 段合读推算。";
    if (topic === "business")
      note.textContent +=
        "经营规划只供复核。符合开门、天辅、丁奇与地盘判格要求的两种盘式，阳七局乙卯时天盘临腾蛇，开门所在坎一宫又逢空亡，阴一局庚寅时星伏吟、门反吟，均不入选。";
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
            const blocked =
              excludedElectionGod(item.sky.god) ||
              excludedEarthGod(item.earth.god);
            const selected = !blocked && item.earth.pass;
            const category =
              item.sky.pass !== item.earth.pass
                ? "取舍不同"
                : item.sky.pattern !== item.earth.pattern
                  ? "同取异格"
                  : "同取同格";
            entry.append(
              head,
              document.createElement("br"),
              "天盘" + verdict(item.sky, selected),
              document.createElement("br"),
              verdict(
                item.earth,
                selected,
                earthGodLabel(item.earth.god) || "地盘判格"
              ),
              document.createElement("br"),
              "旬首" +
                item.head +
                (item.center ? "入中寄坤（推算）" : "") +
                " · " +
                category +
                " · " +
                (selected
                  ? "实选取" + item.earth.pattern
                  : blocked
                    ? blocked === "腾蛇"
                      ? "天盘查蛇剔除"
                      : "双盘查" + blocked + "剔除"
                    : "未入选")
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

// 每个自然时段只有一条开店判定。复用实际查询的切段与原判，不把合并原因拆开重复计数。
export function launchReview(model, count) {
  let total = 0,
    fit = 0;
  const reasons = new Map();
  const details = [];
  for (const row of model.rows) {
    for (const period of row.periods) {
      total++;
      const item = period.board.cases.find(v => v.topic === "launch");
      if (!item.fit) continue;
      fit++;
      if (item.pass) continue;
      reasons.set(item.reason, (reasons.get(item.reason) || 0) + 1);

      // 整局不取时，原判可能只列整局原因。同一时段的宫内限制另作说明。
      const board = period.board;
      const cell = board.cells[item.n];
      if (!item.pattern || !electionDirection(cell)) continue;
      const limits = [
        ...board.exclusions,
        electionRoomLimit(cell),
        electionPatternIssue(cell, board.pillars),
      ].filter(Boolean);
      const line = document.createElement("p");
      line.textContent = `不取 · ${row.date} ${period.start} · ${board.dun}遁${board.ju}局 · ${period.hour}时 · ${item.direction}开门 · ${[earthGodLabel(cell.earthGod), item.pattern].filter(Boolean).join(" · ")}。原因是${limits.join("、") || item.reason}。`;
      details.push(line);
    }
  }
  const box = document.createElement("details");
  box.id = "electLaunchReview";
  box.className = "rank-term";
  const title = document.createElement("summary");
  title.textContent = total
    ? `开店筛选 · 共查 ${total} 段，时干临开门 ${fit} 段，入选 ${count} 段`
    : "开店筛选 · 本次范围内没有可查的普通时段";
  const note = document.createElement("p");
  note.textContent =
    "W24 第 3565 段讲开店问局。本工具借用时干临开门作初筛，再核整局、时神、门方及格局等条件。开业仪式另按 W27 第 1859–1860 段看本人和年命。";
  box.append(title, note);
  if (reasons.size) {
    const intro = document.createElement("p");
    intro.textContent = "时干临开门后仍未入选的原因，每段按原判计一次。";
    const list = document.createElement("ul");
    for (const [reason, n] of [...reasons].sort((a, b) => b[1] - a[1])) {
      const line = document.createElement("li");
      line.textContent = n + " 段 · " + reason;
      list.append(line);
    }
    box.append(intro, list);
    if (details.length) {
      const heading = document.createElement("strong");
      heading.textContent = "其中门方相合且见格，仍不取的时段";
      box.append(heading, ...details);
    }
  }
  return box;
}
