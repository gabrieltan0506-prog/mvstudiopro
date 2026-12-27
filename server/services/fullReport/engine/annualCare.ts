import { careWindow } from "./careWindows";
import { natalOf } from "./structure";
import { careGuards } from "./careGuards";
import type { Report } from "../report";

// 《淵海子平》論疾病、《滴天髓輯要》疾病論：看時令、牽制和接應。
// 取象只標示值得回顧的時段。生活提醒以實際情境為條件，不計疾病分數。
export function annualCare(d: Report) {
  const natal = d.analysis.cards.map(c => c.pillar);
  const chart = natalOf(natal);
  const places = ["年", "月", "日", "時"];
  const used = new Set<string>();
  return d.years.map(y => {
    const period = d.annualPeriods.find(p => p.year === y.year);
    if (!period?.phases.length) throw Error("缺少流年運段");
    const [first, change] = period.phases;
    const guards = period.phases.map(p => careGuards(chart, y.pillar, p));
    const same = natal.indexOf(y.pillar);
    const branch = natal.findIndex(p => p[1] === y.pillar[1]);
    const echo = period.phases.some(p => p.luck === y.pillar);
    // 復用已判定有效的歲運關係，尤其酉戌不一概以穿論。
    const ties = y.basis.filter(
      t => t.includes("流年") && /沖|穿|刑|克|合/.test(t)
    );
    const conflict = ties.find(t => /沖|穿|刑/.test(t));
    const support = ties.find(t => t.includes("合"));
    const main =
      same >= 0
        ? "與" + places[same] + "柱" + y.pillar + "伏吟"
        : echo
          ? "歲運同為" + y.pillar
          : (conflict ??
            (branch >= 0
              ? y.pillar[1] + "與" + places[branch] + "支伏吟"
              : ties[0]));
    const relation = [main, main === conflict ? (support ?? ties[1]) : ties[0]]
      .filter((t, i, a) => t && a.indexOf(t) === i)
      .join("，")
      .replaceAll("流年", "")
      .replace("（害）", "");
    const phase = change
      ? change.start.slice(5).replace("-", "/") +
        (first.early &&
        !change.early &&
        first.luck === change.luck &&
        first.active === change.active
          ? " 正式交運，仍看" + change.active
          : " 起由" + first.active + "轉" + change.active)
      : first.early
        ? "交運前"
        : first.active === first.luck
          ? "月柱代運" + first.luck
          : first.luck + "運看" + first.active;
    const scene = y.summary;
    function advice(): [string, string] {
      const watch = guards.some(
        g =>
          g.branchReview ||
          (g.branch.routes.some(r => r.activated) && g.affected.length)
      );
      if (guards.some(g => g.review))
        return [
          "出行與反應",
          "若連日趕工，出門前先看自己是否清醒。犯睏時別開車，途中困倦就到安全處停車休息。",
        ];
      if (change)
        return [
          "消化與食慾",
          guards[0].affected.length && !guards[1].affected.length
            ? "換段前若為辦事趕路，先留用餐時間。換段後若臨時加單，留意晚飯推遲時，飯後是否脹滿。"
            : "換段前後若行程變密，先留午飯時間。留意延後用餐的日子，飯後是否更容易脹滿。",
        ];
      if (/外拍|駐場|出差|遠行/.test(scene))
        return [
          "體力恢復",
          "若要外出駐場，來回路程也算工時。返家後留一晚休息，隔早看體力是否恢復再排下一趟。",
        ];
      if (echo)
        return [
          "肩頸活動",
          watch
            ? "若被催著簽字，分段核對文件，避免長時間低頭。轉頭不舒服時先休息，別趕著開車赴約。"
            : "若要逐頁核對文件，把紙張墊高。每看完一段便換姿勢，留意轉頭時兩側是否同樣輕鬆。",
        ];
      if (conflict)
        return [
          "睡眠與精神",
          watch
            ? "若會談拖到晚上，睡前半小時關掉螢幕。記下翌日精神，若犯睏就改搭車，別勉強駕駛。"
            : "若會談拖到晚上，睡前半小時關掉螢幕。連記一週入睡和起床時間，比較翌日精神。",
        ];
      if (branch === 2 || /續訂|增購/.test(scene))
        return [
          "用眼舒適度",
          !/續訂|增購/.test(scene)
            ? "若需長時間看螢幕，每隔二十分鐘望向遠處。光線不足時先開燈，放大字體再細看。"
            : watch
              ? "核對續約條款時，每隔二十分鐘抬頭望遠。若休息後仍看不清楚，先別開車，安排眼科檢查。"
              : "若要反覆比對兩份合約，每讀完一段便望向遠處。留意休息後視線是否恢復清晰。",
        ];
      if (watch)
        return [
          "行程與休息",
          "若白天連跑幾個地點，預留轉程時間。返程前先休息，犯睏就改搭車。",
        ];
      if (same >= 0 || branch >= 0)
        return [
          "久坐與活動",
          "若接連幾天重複同一工序，每做完一輪便換個姿勢，留意休息後腰背能否放鬆。",
        ];
      if (support)
        return [
          "作息規律",
          "若要配合他人時間，先約定散會時刻。比較會面日和平日的睡眠時數，別讓晚睡成為習慣。",
        ];
      return [
        "日間精力",
        "若工作接連排滿，下午留一段不接電話的空檔，記下哪個時段最容易分心。",
      ];
    }
    const [focus, message] = advice();
    const action = used.has(message)
      ? "安排「" + y.work.label + "」時，" + message
      : message;
    used.add(message);
    const windows = period.phases.map((p, i) => ({
      ...careWindow(p, guards[i], y.work.label, [focus, action], scene),
      advance: p.early ? "提前看" + p.active : "",
    }));
    return {
      windows,
      guards,
      year: y.year,
      pillar: y.pillar,
      start: period.start,
      endExclusive: period.endExclusive,
      phase,
      relation: relation || "日主" + natal[2][0] + "生於" + natal[1][1] + "月",
      focus: windows[0].focus,
      action: windows[0].action,
      work: y.work.label,
    };
  });
}
