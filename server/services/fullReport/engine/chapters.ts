import { tombReading } from "./tombReading";
import { sealTalent, selfNotes } from "./workingNotes";
import { unique, type Natal } from "./structure";

export type Chapter = {
  id: string;
  title: string;
  body: string;
  basis: string[];
};
const list = (a: string[], fallback = "無") => unique(a).join("、") || fallback;
export function chaptersOf({ details: d, dm, roleOf }: Natal): Chapter[] {
  const [family, office, self, later] = d.cards;
  const wealth = d.routes.filter(r => r.target === "wealth");
  const post = d.routes.filter(r => r.target === "officer");
  const home = d.cards.slice(2).filter(c => c.root);
  const seal = d.sources.find(s => s.key === "seal");
  const basis = d.cards.map(c => c.name + "柱" + c.pillar);
  const route = (r: (typeof d.routes)[number]) => r.path;
  const roads = wealth.map(route);
  const roles = post.map(route);
  const rootText = d.roots.length ? "根在" + list(d.roots) : "四支未見日主的根";
  const channels = (area: string) =>
    d.cards.filter(c => c.area === area).map(c => c.name + "柱" + c.pillar);
  const topics = d.links
    .map(
      l => l.chars.map((c, i) => l.positions[i] + c).join("、") + "相" + l.label
    )
    .map(s => s.replace(/相(暗合|自合|半合|三合|三刑)/, "$1"));
  // 年、日同支時也須按柱位區分，不把年柱自合寫入日支關係。
  const matches = (card: typeof self) =>
    topics.filter((_, i) =>
      d.links[i].positions.some(
        (p, k) => p === card.name && d.links[i].chars[k] === card.branch
      )
    );
  const relation = matches(self);
  const work = matches(office);
  const focus = d.strengths
    .filter(s => s.weight > 0)
    .sort((a, b) => b.weight - a.weight);
  const strongest = focus.filter(c => c.weight === focus[0].weight);
  const measure = d.strengths.map(
    s =>
      s.element +
      s.weight +
      (s.constrained ? "，其中" + s.constrained + "受牽" : "")
  );
  const source = d.sources
    .filter(r => r.char)
    .map(r => r.location + r.char + "，" + r.originText);
  const hasInside = home.length > 0;
  const target = d.noble.length ? list(d.noble) : list(d.power);
  const primary = wealth[0];
  const backup = wealth.find(x => x.by !== primary?.by);
  const career = post[0];
  const care = seal?.char
    ? seal.location +
      seal.char +
      (seal.originText.includes("虛透")
        ? "虛透，協助能否落實要再確認"
        : "有根可循")
    : "印未在明處，先確認誰能提供支援";
  const reading = tombReading(d);
  const shift = d.links
    .filter(l => ["沖", "穿", "穿（害）", "刑", "破", "三刑"].includes(l.label))
    .map(l =>
      l.label === "刑" ? l.chars.join("、") + "相刑" : l.chars.join(l.label)
    );
  return [
    {
      id: "natal",
      title: "四柱裡的家內與家外",
      basis,
      body:
        "日主為" +
        dm +
        "。" +
        list(channels("家外")) +
        "放在外部環境看，" +
        list(channels("家裡")) +
        "放在自己能安排的事情上看。月支" +
        office.branch +
        "談工作條件，時支" +
        later.branch +
        "看交到手裡的成果。",
    },
    {
      id: "workings",
      title: "做功從哪裡開始",
      basis: topics.length ? topics : basis,
      body:
        (primary
          ? route(primary) + "，這是財路的起點。"
          : "這四柱未見可直接指認的得財途徑，先分清工作和收入。") +
        (career
          ? route(career) + "，可從職責和名分再看。"
          : "名義和實際權責要另外核實。") +
        selfNotes(d)
          .map(n => n.title + "。" + n.detail + n.meaning)
          .join("") +
        (reading?.tip ?? "") +
        (reading?.harm ?? "") +
        (shift.length
          ? "原局另見" + list(shift) + "，相牽處先留替代安排。"
          : "先看已成立的連結，不把尚未出現的衝突寫成事件。"),
    },
    {
      id: "capacity",
      title: "承載要看根和靠山",
      basis: source.length ? source : basis,
      body:
        dm +
        "，" +
        rootText +
        "。" +
        (hasInside
          ? "家裡有" +
            list(home.map(c => c.name + "支" + c.branch)) +
            "可接應，先用自己能調動的時間和資源。"
          : "家裡未見根，先確認外部合作能否持續，再排長期責任。") +
        care +
        "。碰到新機會，把需要的工時、支援和回款時間放在同一張表。",
    },
    {
      id: "strength",
      title: "旺點與貴點",
      basis: measure,
      body:
        "月支" +
        office.branch +
        "與時支" +
        later.branch +
        "是兩個旺點。" +
        (d.noble.length
          ? "家裡另見孤字" + list(d.noble) + "，取作貴點。"
          : sealTalent(d) || "家裡未見單獨貴點。") +
        "從藏干看，" +
        list(strongest.map(s => s.element)) +
        "的底數最高。同一地支能藏幾個字，各行不能相加。",
    },
    {
      id: "wealth",
      title: "錢從哪裡來，怎樣留下",
      basis: roads.length ? roads : measure,
      body:
        "財屬" +
        roleOf(2) +
        "。" +
        (primary
          ? route(primary) + "。先核這一筆的交付、收款人與實收日期。"
          : "原局未確認直接財路，先按現實收入核對來源。") +
        (backup
          ? "另一條路是" + route(backup) + "，分開記錄兩邊成本。"
          : "未見第二條獨立途徑，共用同一筆來源的收入只記一次。") +
        "收到款後，再扣掉退款與未履行的成本。",
    },
    {
      id: "career",
      title: "工作拆成三條線",
      basis: roles.length ? roles : [...work, ...basis],
      body:
        "先看對外的名分。" +
        (career
          ? route(career) + "，職稱和授權要相符。"
          : "權責要靠任命或書面約定確認。") +
        "再看交付，月支" +
        office.branch +
        "與時支" +
        later.branch +
        "分別對照需求和驗收。最後看報酬，" +
        (primary ? primary.to + "這一端要落到結算日。" : "以實際結算單核對。"),
    },
    {
      id: "relationship",
      title: "相處與共同決定",
      basis: relation.length ? relation : [basis[2]],
      body:
        "日支" +
        self.branch +
        "是看相處的位置。" +
        (relation.length
          ? list(relation) + "，兩人相處要替這一頭留空間。"
          : "原局未見這一支直接受牽，不能由此判定目前感情狀態。") +
        "已有伴侶，可在忙季前商量相聚與共同開支。尚未交往，先約能如期赴約的時間。",
    },
    {
      id: "family",
      title: "家人的時間怎樣留",
      basis: [basis[0], basis[2], basis[3]],
      body:
        "年柱" +
        family.pillar +
        "對照長輩，日支" +
        self.branch +
        "看共同生活，時柱" +
        later.pillar +
        "對照晚輩和後續安排。遇到兩邊都需要時間，先問清日期、陪同人和可改期的部分。未提供的家庭狀況保留開放。",
    },
    {
      id: "travel",
      title: "出門先核對誰能接手",
      basis: work.length ? work : [basis[1], basis[3]],
      body:
        "外面的月支" +
        office.branch +
        "對應合作環境，家裡的時支" +
        later.branch +
        "對應回來後要接的工作。" +
        (work.length ? list(work) + "。" : "") +
        "出差前把現場聯絡人、可遠程完成的部分和改期條件寫在行程旁，回程預留交接時間。",
    },
    {
      id: "remedy",
      title: "先護住已經有的條件",
      basis: [rootText, care, "取象重點 " + target],
      body:
        "從" +
        target +
        "看要照顧的環節。" +
        (hasInside
          ? "先把現有資源分配好，外面的邀請分段答覆。"
          : "先備第二個可聯絡的合作窗口，避免把時程押在同一人身上。") +
        "佩戴與擺放只作民俗參考，當月沒有明確更換依據就保留原有安排。",
    },
  ];
}

export type CareerLine = {
  id: string;
  title: string;
  basis: string[];
  summary: string;
  plan: string;
  review: string;
};
export function careerLinesOf(
  chart: Natal,
  notes?: readonly CareerLine[]
): CareerLine[] {
  const { cards, routes, sources } = chart.details;
  const office = sources.find(s => s.key === "officer");
  const output = cards.flatMap(c =>
    c.hidden
      .filter(h => /食神|傷官/.test(h.god))
      .map(h => c.name + "支" + c.branch + "藏" + h.stem)
  );
  const wealth = routes.filter(r => r.target === "wealth").map(r => r.path);
  const lines: CareerLine[] = [
    {
      id: "role",
      title: "職責與授權",
      basis: office?.char
        ? [
            office.location + office.char,
            "出處 " + (office.roots.join("、") || "未見同字根"),
          ]
        : ["月柱" + cards[1].pillar],
      summary:
        (office?.char
          ? "以" + office.location + office.char + "看職責。"
          : "官殺未在明處，先看工作實際範圍。") +
        "從對外的月柱" +
        cards[1].pillar +
        "出發，把提出要求的人和有權作決定的人分開看。",
      plan: "遇到職務變更，先把可以決定的事、需上報的事和不能代辦的事寫好。定期確認期限與交接窗口。",
      review: "核對一項近期決定，看看簽字者與實際負責人是否知道彼此的責任。",
    },
    {
      id: "delivery",
      title: "技能與交付",
      basis: output.length ? output : ["時柱" + cards[3].pillar],
      summary:
        (output.length
          ? output.join("、") + "，可從具體作品看能力如何落地。"
          : "先從時柱" + cards[3].pillar + "對照手上已做完的成果。") +
        "工作重點是讓接手的人能核實結果。",
      plan: "把手上最花時間的一件事拆成樣本、試行和交接。每個階段先約好由誰確認，追加工作另排日期。",
      review: "完成後對照原要求與修改次數，保存下一次可以沿用的材料。",
    },
    {
      id: "receipt",
      title: "報酬與結算",
      basis: wealth.length
        ? wealth
        : ["日主" + chart.dm + "，財屬" + chart.roleOf(2)],
      summary:
        (wealth.length
          ? wealth[0] + "，先核對這一條線的實收與成本。"
          : "未見直接財路，不從職稱或忙碌程度估收入。") +
        "收入的確認點和完成工作的日期可能不同。",
      plan: "把固定報酬、按件收入和代墊款分列。若有共同投入，先說明由誰報支、由誰結算。",
      review: "每月核對一次未收款和已付成本，重複列帳的代墊款要剔除。",
    },
  ];
  if (!notes) return lines;
  if (notes.length !== lines.length) throw new Error("事業三線補註不完整");
  return lines.map(({ id }, i) => {
    const r = notes[i];
    if (
      !r ||
      id !== r.id ||
      !Array.isArray(r.basis) ||
      !r.basis.length ||
      ![...r.basis, r.title, r.summary, r.plan, r.review].every(
        s => typeof s === "string" && s.trim()
      )
    )
      throw new Error("事業三線內容不符");
    return {
      id,
      title: r.title,
      basis: [...r.basis],
      summary: r.summary,
      plan: r.plan,
      review: r.review,
    };
  });
}
