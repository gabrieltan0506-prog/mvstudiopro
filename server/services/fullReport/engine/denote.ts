import { toSimplifiedChinese } from "../../simplifiedChinese";
import type { EngineOutput } from "./index";
import { unique } from "./structure";

export type Denotation = { id: string; title: string; body: string };

// 補充說明只引用本次盤面、時間與行動，沒有個人補註時仍可循字核對。
export function denote(output: EngineOutput): Denotation[] {
  const { analysis: a, years, months } = output;
  const [elder, office, self, later] = a.cards;
  const simplified = later.name === "时";
  const dm = self.pillar[0];
  const lines: Denotation[] = [];
  const add = (id: string, title: string, body: string) =>
    lines.push({ id, title, body });
  type Card = typeof self;
  const at = (c: Card) => c.name + "支" + c.branch;
  const hid = (c: Card) =>
    c.hidden.map(h => h.stem + "（" + h.god + "）").join("、");
  const link = (c: Card) =>
    unique(
      a.links
        .filter(l =>
          l.positions.some((p, i) => p === c.name && l.chars[i] === c.branch)
        )
        .map(
          l =>
            l.chars.map((ch, i) => l.positions[i] + ch).join("與") +
            "見" +
            l.label
        )
    )
      .slice(0, 2)
      .join("，") || at(c) + "未見直接牽動";
  const origin = (key: (typeof a.sources)[number]["key"], name: string) => {
    const s = a.sources.find(x => x.key === key);
    if (!s?.char)
      return (
        "天干和地支本氣未見" + name + "，若只在藏干見到，要等具體條件出現再談"
      );
    const roots =
      s.originText === s.location + s.char ? "本字就在這一支" : s.originText;
    const supply = s.source
      ? "源頭為" +
        s.source +
        { 有: "", 藏: "（藏）", 弱: "（較遠）", 缺: "" }[s.sourceState]
      : "未見源頭";
    const guard = s.guard
      ? "護衛為" + s.guard + (s.guardState === "藏" ? "（藏）" : "")
      : "未見護衛";
    return (
      name +
      "取" +
      s.location +
      s.char +
      "，" +
      roots +
      "。" +
      supply +
      "，" +
      guard
    );
  };
  const clock = (c: Card, topic: "感情" | "家庭" | "出行") => {
    // 用与月份索引相同的主题。先排除流月、流年自身，才可认作原局同位。
    const direct = (t: string) =>
      t.includes("流月") &&
      t
        .replaceAll("流月", "")
        .replaceAll("流年", "")
        .includes(c.name + c.branch);
    const match = months.find(
      m => m.topics.includes(topic) && m.basis.some(direct)
    );
    if (!match) return at(c) + "的安排先依已知日程排定";
    return (
      match.start + " 起的" + match.pillar + "月，" + match.basis.find(direct)
    );
  };
  const path = (key: "wealth" | "officer") =>
    a.routes.filter(r => r.target === key);
  const [wealth, other] = path("wealth");
  const [role] = path("officer");
  const home = a.cards.slice(2).filter(c => c.root),
    outside = a.cards.slice(0, 2).filter(c => c.root);
  const rootContext = home.length
    ? "家裡的根在" + home.map(at).join("、")
    : "日、時兩支不見日主的根";
  const outerContext = outside.length
    ? "外面的根在" + outside.map(at).join("、")
    : "年、月兩支不見日主的根";
  const through = (p: typeof role | undefined, empty: string) =>
    p
      ? p.path +
        "。" +
        (p.result === "完整得到"
          ? "取法上路徑相連，現實還要看約定是否落實"
          : "取法上只能看一部分，尚需其餘條件接上")
      : empty;
  const periods = unique(
    output.annualPeriods.flatMap(m => m.phases.map(p => p.active))
  );
  const change = output.annualPeriods
    .flatMap(m => m.phases)
    .find(p => p.active !== periods[0]);
  const yearNote = (key: "work" | "money" | "home" | "capacity") => {
    const y =
      years.find(y => y[key].level < 0) ??
      years.find(y => y[key].level > 0) ??
      years[0];
    return y.year + " " + y.pillar + "年，" + y[key].label;
  };

  add(
    "natal",
    "年柱看來處",
    elder.pillar +
      "在年柱，" +
      elder.pillar[0] +
      "為" +
      elder.god +
      "，" +
      at(elder) +
      "藏" +
      hid(elder) +
      "。" +
      link(elder) +
      "。遇到長輩引薦或舊識牽線，分開記下誰提供消息、誰能作決定，免得把人情當成了定案。"
  );
  add(
    "natal",
    "月柱看外面怎樣定規矩",
    office.pillar +
      "在月柱，" +
      office.pillar[0] +
      "為" +
      office.god +
      "，" +
      at(office) +
      "藏" +
      hid(office) +
      "。" +
      link(office) +
      "。對外有兩種說法時，先找能改動期限或條件的人，由他說明現行約定。"
  );
  add(
    "natal",
    "日柱看自己的位置",
    "日干" +
      dm +
      "坐" +
      self.branch +
      "，" +
      at(self) +
      "藏" +
      hid(self) +
      "。" +
      link(self) +
      "。同一個日支還要看共同生活。若工作更換了地點或班次，把每天能相處的時間也放進考量。"
  );
  add(
    "natal",
    "時柱看事情如何收尾",
    later.pillar +
      "在時柱，" +
      later.pillar[0] +
      "為" +
      later.god +
      "，" +
      at(later) +
      "藏" +
      hid(later) +
      "。" +
      link(later) +
      "。一件事臨近完成時，除了看成果，也要問清後續誰保管原件、回覆疑問和安排下一次交接。"
  );

  add(
    "workings",
    "從外面到家裡",
    at(office) +
      "在外，" +
      at(self) +
      "在家裡。" +
      link(self) +
      "。把一件已辦成的事從頭倒過來想，找出誰最先開口，又在哪一步由你接手。若最後仍由別人決定，下一次先談清楚交到哪一步。"
  );
  add(
    "workings",
    "哪一步能接到財",
    through(wealth, "原局沒有足以單列的得財途徑，先查已完成的事情由誰核算") +
      "。若一件工作已交出但尚未收款，回去找最後一份對方已確認的成果，看看下一步卡在驗收還是結算。"
  );
  add(
    "workings",
    "責任怎樣落到自己身上",
    through(role, "尚無一條可以直接連到官殺的路徑，臨時代辦與正式任命要分列") +
      "。接手時問一句，原負責人回來後，這件事由誰簽字。答覆能幫你分清短期協助和長期責任。"
  );
  add(
    "workings",
    "運段有無換字",
    change
      ? "起段看" +
          periods[0] +
          "，至 " +
          change.start +
          " " +
          (change.early ? "提前見" : "轉看") +
          change.active +
          "。若兩段跨過同一份約定，前段已定的條件照原文核對，後段新增的責任另訂交接日，勿將兩段當作同一種情況。"
      : "書中這段時間均看" +
          periods[0] +
          "。若一年內有幾次調整，先核對當年與原局的作用，再找實際變更的日期。月份只幫助收窄範圍。"
  );

  add(
    "capacity",
    "日主的出處",
    origin("self", "日主") +
      "。出處回答這個字從哪裡來，源頭看誰能生它，護衛看受制時誰能相助。三者要分開讀，同一個人答應幫忙和真的有空是兩件事。"
  );
  add(
    "capacity",
    "先看自己能安排多少",
    rootContext +
      "。" +
      outerContext +
      "。" +
      (home.length
        ? "先從自己能安排的時段扣去固定責任，再看哪一部分能留給新事。"
        : "若主要靠別人配合，先取得日期和可用時數，尚未回覆的一律留空。")
  );
  add(
    "capacity",
    "印如何接應",
    origin("seal", "印") +
      "。若面前的事情要靠證明、工具或熟手協助，先試辦一件最小的事項。能在期限內拿到回覆，才把這份支援列進排程。"
  );
  add(
    "capacity",
    "祿和刃分開讀",
    (a.luRen.length
      ? a.luRen.slice(0, 3).join("，") +
        "。同一處若兼論祿和刃，只算一個支點，另看它在家裡還是外面。"
      : rootContext + "。四柱未見可直接對上的祿刃，仍須按原根和印看承接。") +
      "到了" +
      yearNote("capacity") +
      "。先為最費時間的一件事留出替手。"
  );

  const ordered = a.strengths.slice().sort((a, b) => b.available - a.available);
  const first = ordered.filter(s => s.available === ordered[0].available);
  const detail = (s: (typeof ordered)[number]) =>
    s.element +
    "見於" +
    s.branches.join("、") +
    "，本位合計" +
    s.weight +
    (s.constrained ? "，受牽" + s.constrained + "，可用" + s.available : "");
  const held = ordered.filter(s => s.constrained);
  add(
    "strength",
    "月與時放在一起讀",
    at(office) +
      "本位" +
      office.weight +
      "，藏" +
      hid(office) +
      "。" +
      at(later) +
      "本位" +
      later.weight +
      "，藏" +
      hid(later) +
      "。一邊看外面的要求，一邊看自己交得出的東西，兩處若見相同五行，當作同一條力量的兩處來路。"
  );
  add(
    "strength",
    "最重的力量從哪裡來",
    first.map(detail).join("。") +
      "。" +
      (first.length > 1
        ? "本位相同時，再看與日主是否相連，以及能否接到財官。"
        : "看這一項，要回到所在柱，確認是在外面的環境發力，還是自己能直接調動。") +
      "各項同時可見於一支，不能把數字當成五行百分比。"
  );
  add(
    "strength",
    "有字也要看受牽",
    held.length
      ? held.map(detail).join("。") +
          "。暗合中受制的一方須把受牽的位置另列。對照那一柱的事情，先問哪項資源已有別的用途，避免在兩邊重複安排。"
      : at(office) +
          "與" +
          at(later) +
          "所藏各按所在柱讀，沒有從暗合另扣本位。" +
          link(later) +
          "。若同一段時間答應兩件事，現實中仍須把重疊的時數扣掉。"
  );
  add(
    "strength",
    "年日兩處仍要看",
    at(elder) +
      "藏" +
      hid(elder) +
      "，" +
      at(self) +
      "藏" +
      hid(self) +
      "，各占本位一分。即使本位較小，若是某個透干僅有的出處，就要單獨保留。" +
      origin("self", "日主") +
      "。"
  );

  add(
    "wealth",
    "財的出處與護衛",
    origin("wealth", "財") +
      "。比起口頭說定的一筆總額，更值得核對的是付款人、可請款的條件和未結部分。若由第三人代付，先請雙方確認同一筆款的用途。"
  );
  add(
    "wealth",
    "從主路看實收",
    wealth
      ? wealth.path +
          "。" +
          (wealth.way === "生"
            ? "把已完成的成果和對方願意支付的項目逐一對上，能獨立驗收的部分可先談結算。"
            : wealth.way === "合"
              ? "若有共同約定，寫明雙方各自交付甚麼，哪一步完成時可以請款。"
              : "這一路要耗用自身時間或資源，先扣掉為了辦成這件事已付出的成本。")
      : "從" +
          office.pillar +
          "的對外安排查起，找到最早的約定和最近一張收據。原局未列明可直接取到的財路，不能把忙碌的程度換算成收入。"
  );
  add(
    "wealth",
    "收入有沒有算兩次",
    other
      ? other.path +
          "。" +
          (other.to === wealth.to
            ? "兩路同到一處，可能是同一筆收入由不同步驟完成。先對單號與付款人，重合的只算一次。"
            : "兩端分開看。若同一位委託人分批付款，把各批金額與驗收紀錄分列，再合計實收。")
      : at(self) +
          "和" +
          at(later) +
          "是回到家裡核對的兩處。原局未列第二條獨立財路，對同一件事收到的訂金和尾款，按原約合計一次，代墊退回另記。"
  );
  add(
    "wealth",
    "結算前後怎樣對帳",
    yearNote("money") +
      "。若這一年有跨期安排，把交付、到期與實收日期並列。已交而未到期的部分留在待辦，逾期的先和對方確認負責人，待收到回覆後再更新紀錄。"
  );

  add(
    "career",
    "從責任找決定權",
    origin("officer", "官殺") +
      "。" +
      (role ? role.path + "。" : "") +
      "若對外承擔一項任務，先找誰有權准許改動，再問誰會收下最後的成果。兩人若不同，最好先約一次三方確認。"
  );
  add(
    "career",
    "交付以哪一步為準",
    at(office) +
      "藏" +
      hid(office) +
      "，" +
      at(later) +
      "藏" +
      hid(later) +
      "。若外面只要試用，先給一份可驗證的結果，保留製作過程。等範圍確認後，再約完整交付的日期。"
  );
  add(
    "career",
    "怎樣確認有沒有結清",
    origin("wealth", "財") +
      "。若由別人代收，先約定用哪份憑據對帳。有更正或退款，保留原來的記錄，把更動的日期、金額和雙方回覆另列一行。"
  );
  add(
    "career",
    "換責任前先看授權",
    origin("officer", "官殺") +
      "。" +
      yearNote("work") +
      "。若職務改動，先把留在原處和一併帶走的事項各列一張，約定一個移交日，當天再核對未結的責任。"
  );

  add(
    "relationship",
    "從坐支看共同生活",
    at(self) +
      "藏" +
      hid(self) +
      "。" +
      link(self) +
      "。若兩人對一件事有不同打算，各自先說最不能改的一項，例如通勤時間或照顧責任。其餘部分再交換，不必一次談完所有問題。"
  );
  add(
    "relationship",
    "外面的事如何帶回家",
    at(office) +
      "在外，" +
      at(self) +
      "落在共同生活。" +
      link(office) +
      "。若臨時工作占用早已約好的時間，說清楚延至何時、能否換人處理，再由雙方選一個確實能見面的日期。"
  );
  add(
    "relationship",
    "相處的時間怎樣留",
    clock(self, "感情") +
      "。已有伴侶，可在月初先約好一個不排其他事情的時段。仍在認識彼此，可先約短而能如期赴約的活動。是否繼續，由兩人的意願決定。"
  );
  add(
    "relationship",
    "共同開支的界線",
    yearNote("home") +
      "。若要合辦一件事，先說明各自能負擔的部分。遇到一方暫時不能照原約支付，重新約定一個雙方都能做到的日期，避免把一時的困難解讀成心意改變。"
  );

  add(
    "family",
    "長輩需要哪一種協助",
    clock(elder, "家庭") +
      "。若長輩提到需要照應，先問要陪同、代辦，還是只要有人聽他把事說完。涉及本人意願的事情，先等本人確認，再通知其他家人。"
  );
  add(
    "family",
    "家中分工的先後",
    outerContext +
      "。" +
      rootContext +
      "。日常固定的事情先交給能長期配合的人，偶爾才有空的人可以接一次性的差事。若暫時無人可接，先確認哪些事能改日再辦。"
  );
  add(
    "family",
    "晚輩與後續責任",
    clock(later, "家庭") +
      "。若家裡這段時間有接送、代辦或共同使用物品的安排，把地址、交回時間和替手一起寫下。沒有晚輩照應責任時，可用來核對手上尚未移交的事情。"
  );
  add(
    "family",
    "兩代人都有安排時",
    elder.pillar +
      "在年，" +
      later.pillar +
      "在時。" +
      link(later) +
      "。若兩邊的約定碰在一起，先保留無法更改的日期，另一邊由當事人選擇替代方案。事情辦完再問一次，有沒有剩餘手續。"
  );

  add(
    "travel",
    "先分清哪一趟非去不可",
    clock(office, "出行") +
      "。若有出行邀約，先請對方說明哪一步一定要本人在場。只為核對資料或交換意見，可先把文件送達，待對方確認仍需到場，再敲定日期。"
  );
  add(
    "travel",
    "離開前的交接",
    rootContext +
      "。" +
      link(later) +
      "。如需離家過夜，把出門到回來之間必須完成的事情交給已答應接手的人。對方只接部分時，其餘項目先改期，避免途中兩邊奔波。"
  );
  add(
    "travel",
    "行程變動時找誰",
    at(office) +
      "是對外的聯絡位置，" +
      at(self) +
      "對照同行與家中安排。若車次或會面地點變動，先通知接待人，再確認同行者是否能跟上，最後同步家裡的接送時間。"
  );
  add(
    "travel",
    "回程再核一次",
    at(later) +
      "藏" +
      hid(later) +
      "。回程後先按出發前的清單核對代辦結果，再把現場新增的承諾交給相應的人。若有共同費用，保留原始憑據，待同行者都確認後再分攤。"
  );

  add(
    "remedy",
    "先找要保留的條件",
    rootContext +
      "。" +
      origin("seal", "印") +
      "。先想清楚最要保住的是哪個時間、哪項協助或哪份約定，再選一件自己做得到的事。民俗取象只作提醒。"
  );
  add(
    "remedy",
    "承載與貴點分開看",
    "月、時兩處看" +
      a.power.join("、") +
      "。" +
      (a.noble.length
        ? "另見" +
          a.noble.join("、") +
          "，在家裡單獨成一面。回看這一處有甚麼字來生它，有甚麼字能護住它。"
        : "此處沒有可以單獨指出的家內貴點，不從外面的字另補。") +
      "先保留已有安排，有變動再逐月核對。"
  );
  const firstMonth = months[0];
  add(
    "remedy",
    "從第一個月做起",
    firstMonth.start +
      " 起為" +
      firstMonth.pillar +
      "月。" +
      firstMonth.remedy +
      " 下個月要重新核對當時條件，勿把這段安排一路延到年底。"
  );
  add(
    "remedy",
    "換段時重查安排",
    (change
      ? change.start + " 起看" + change.active
      : "本段當令為" + periods[0]) +
      "。若交接時原有的支援已改變，先找能接替的人，重新核對日期和責任。佩戴與擺設涉及個人習慣，沒有明確更換依據時可以照舊。"
  );
  return simplified
    ? lines.map(l => ({
        ...l,
        title: toSimplifiedChinese(l.title),
        body: toSimplifiedChinese(l.body),
      }))
    : lines;
}
