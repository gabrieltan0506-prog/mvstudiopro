// 王氏七月课 W03 ¶167–174、247–254、280–283，署名书 W09 ¶5113。
// 移星换斗的事生人、用神限方采用实务补充。仅解释阴盘调理动作，不从生日推定现场物件或处置方位。
// 署名书 W09 ¶3718–3720 与 W24 ¶2941–2943 的置换是特例，不自动触发。
// 课堂个案 W05 ¶325–328、408–409 限于原局，W03 ¶167–174、282–283 区分撤物与另放。
// 正南辛刑的后续补合为实务个案，不把羊当成其他宫、其他干的通用补物。
const xinPractice = {
  check:
    "先核对改动前后哪里容易出错。从常用空间中心确认正南，查看有无小首饰、珠串等对应物。",
  remove: "拆　把核实的小首饰或珠串拿出正南范围，另行收好。不必拆散或丢弃。",
  absent: "找不到对应物就先不动，不能把没找到当作拆不干净。",
  clear: "已拿干净就停，不再补物。",
  add: "补　已经拆过，复查仍拆不干净时，才可考虑在正南放羊摆件，取午未相合之意。原盘仍标击刑。",
  move: "移　另按现场局试转宫。空亡和马星不动，转后重查四害。不是把原物搬到新方。",
} as const;
export function punishmentPractice(n: number, stem: string) {
  if (n === 9 && stem === "辛") return xinPractice;
  const where = directions[n];
  return {
    ...xinPractice,
    check:
      "从常用空间中心确认" +
      where +
      "，核对与" +
      stem +
      "对应的现有物件，先查它是否确实碍事。",
    remove:
      "拆　核实对应物确实碍事才考虑拆。把它拿出原方，另行收好，不必丢弃。",
    add:
      "补　已经拆过，复查仍拆不干净时，才可考虑在" +
      where +
      "按" +
      stem +
      "的刑位取合。合支和对应物未核实就先不放。原盘仍标击刑。",
  };
}

function punishmentAction(p: ReturnType<typeof punishmentPractice>) {
  return [p.check, p.remove, p.absent, p.clear, p.add].join("");
}

export const yinPractice = {
  "zh-Hans": [
    "生时原盘固定，不转宫、不自选局。住宅调理可到该住宅另起现场问事盘，不要求站在原盘所示的方位。以下移法仅用于另起的现场局。",
    "拆补移 · 从常用空间中心定方向，核实物件。通常只选一种。",
    "拆　王氏例中时干在东北击刑。把该处白色滴水观音拿出东北范围即可，不必丢弃，也不接着补。",
    "补　一般在原方有利或仅逢空时考虑。单空先核星、神、天地盘干和暗干，再核同一实物的形态与用途。对宫空亡只标不解。王氏曾在西北空亡处添一尊诸葛亮像。",
    "六仪击刑先拆，已拆净即停。拆过仍未净才考虑补合。以离九宫辛为例，" +
      punishmentAction(xinPractice),
    "置换特例　王氏另有一例，先移开东北的电脑，再在原位补一盏灯或一只水晶球，二选一以留丁象。不可照搬。",
    "移星换斗　须到现场起局。原格合事却受阻才试转。按现场局转前的日、时两宫核对实物，同宫只核一处。未核齐就不摆放。原物保留，在新方另放与原宫符号相符的新物。",
    "实务取法　移是转宫，门、星、神、天地盘干和暗干同向等步转，空亡和马星不动。转后两宫无碍，事情宫生本人宫。日时同宫只看一宫。",
    "用神限方　休取西、西北，生取南、西、西北，开取北、西、东北。景门中性，合事才取东、东南。伏吟、反吟均舍。",
    "远程只讨论拆或补。例中物件只用于原例，生时盘不能代替现场勘查。",
  ],
  "zh-Hant": [
    "生時原盤固定，不轉宮、不自選局。住宅調理可到該住宅另起現場問事盤，不要求站在原盤所示的方位。以下移法僅用於另起的現場局。",
    "拆補移 · 從常用空間中心定方向，核實物件。通常只選一種。",
    "拆　王氏例中時干在東北擊刑。把該處白色滴水觀音拿出東北範圍即可，不必丟棄，也不接著補。",
    "補　一般在原方有利或僅逢空時考慮。單空先核星、神、天地盤干和暗干，再核同一實物的形態與用途。對宮空亡只標不解。王氏曾在西北空亡處添一尊諸葛亮像。",
    "六儀擊刑先拆，已拆淨即停。拆過仍未淨才考慮補合。以離九宮辛為例，先核對正南的小首飾、珠串，拿出正南範圍收好。找不到就不動，已拿乾淨就停。拆過仍拆不乾淨時，才可考慮在正南放羊擺件，取午未相合之意。原盤仍標擊刑。",
    "置換特例　王氏另有一例，先移開東北的電腦，再在原位補一盞燈或一只水晶球，二選一以留丁象。不可照搬。",
    "移星換斗　須到現場起局。原格合事卻受阻才試轉。按現場局轉前的日、時兩宮核對實物，同宮只核一處。未核齊就不擺放。原物保留，在新方另放與原宮符號相符的新物。",
    "實務取法　移是轉宮，門、星、神、天地盤干和暗干同向等步轉，空亡和馬星不動。轉後兩宮無礙，事情宮生本人宮。日時同宮只看一宮。",
    "用神限方　休取西、西北，生取南、西、西北，開取北、西、東北。景門中性，合事才取東、東南。伏吟、反吟均捨。",
    "遠程只討論拆或補。例中物件只用於原例，生時盤不能代替現場勘查。",
  ],
} as const;

// W02 ¶315、317–319；W03 ¶247–254、269–275、280–283；W05 ¶325–328。
// 只列一种有条件的处理路径。生时落宫不能代替实际场所、对象和方位的复核。
type Point = {
  symbol: string;
  name: string;
  n: number;
  marks: readonly string[];
};
// W09 ¶516、917、1523。这里只标盘上的方位，不指定移星换斗的新方。
const directions = [
  "",
  "正北",
  "西南",
  "正东",
  "东南",
  "中宫",
  "西北",
  "正西",
  "东北",
  "正南",
];

export function projectedPractice(
  readings: readonly {
    luck: Point | null;
    yearStem: Point;
    yearBranch: Point;
  }[],
  early: boolean,
  monthAsLuck = false,
  hits: readonly { n: number; symbol: string }[] = []
) {
  if (!readings.length) throw Error("缺少生时岁运对照");
  const role = early
    ? "提前看"
    : monthAsLuck
      ? "月柱"
      : readings.length > 1
        ? "大运"
        : "当令";
  const points = [
    ...readings.flatMap(r => (r.luck ? [{ role, point: r.luck }] : [])),
    { role: "年干", point: readings[0].yearStem },
    { role: "年支", point: readings[0].yearBranch },
  ];
  const marks = Array.from(new Set(points.flatMap(p => p.point.marks)));
  // 首先核对本次用到的受刑字，再查同宫其他干。一次只核一处。
  const hit =
    points.find(p => p.point.marks.includes("击刑"))?.point ?? hits[0];
  if (hit && !marks.includes("击刑")) marks.push("击刑");
  let site: { n: number; symbol: string } | undefined;
  const guidance = practice(
    marks,
    mark => {
      if (
        mark === "击刑" &&
        hit &&
        !points.some(p => p.point.marks.includes(mark))
      ) {
        site = { n: hit.n, symbol: hit.symbol };
        return directions[hit.n] + hit.symbol + "击刑，";
      }
      const selected = points.find(p => p.point.marks.includes(mark));
      if (!selected) return "";
      const { symbol, name, n } = selected.point;
      // 核物只跟本次取用的原宫与原字，单论入墓只查资源。
      if (mark !== "入墓") site = { n, symbol };
      return (
        selected.role +
        symbol +
        "在" +
        name +
        "宫（" +
        directions[n] +
        "）" +
        mark +
        "，"
      );
    },
    hit
  );
  return { ...guidance, site };
}

export function periodPractice(marks: readonly string[]) {
  return practice(marks, () => "").action;
}

function practice(
  marks: readonly string[],
  label: (mark: string) => string,
  hit?: { n: number; symbol: string }
) {
  if (!marks.length) return { action: "", short: "" };
  // 同段只选一种现场处理。仅入墓或兼空时，在落宫之后交代资源核对步骤。
  const hasSite = marks.includes("击刑") || marks.includes("门迫");
  const steps = [
    marks.includes("空亡") && "口头约定等书面确认",
    marks.includes("门迫") && "先查清受限条件，再改做法",
    marks.includes("击刑") && "先试做一次，找出返工的环节",
    hasSite && marks.includes("入墓") && "查清谁能启用搁置的资源，另备替代方案",
  ]
    .filter(Boolean)
    .map(s => s + "。")
    .join("");
  const focus = (mark: string, detail: string, short: string) => {
    const where = label(mark);
    return { action: steps + where + detail, short: where + short };
  };
  if (marks.includes("击刑"))
    return focus(
      "击刑",
      hit
        ? punishmentAction(punishmentPractice(hit.n, hit.symbol))
        : "先核实对应物，再拆。已拆净就停，拆过仍拆不干净才考虑补合。",
      "核实对应物确实碍事才移出原方，拆过仍未净才考虑补合。"
    );
  if (marks.includes("门迫"))
    return focus(
      "门迫",
      "这是盘上受阻的位置。若要移星换斗，须到现场另起局。原局适合所问之事却受阻，才同向等步试转日、时两宫。两干同宫只核一处，转后任一宫受阻就停。核物以现场局转前的日、时两宫为准，不按生时盘选物。找不到对应物或未核齐就不摆放。复核通过后，原物不动，在新方另放与各自原宫符号相符的新物。",
      "现场试转通过且核齐实物才另放，原物不动。"
    );
  if (marks.length === 1 && marks.includes("空亡"))
    return focus(
      "空亡",
      "从常用空间中心核对该方。核实原方只逢空且无其他阻碍，才考虑补。先查对宫，刑迫墓先处理，空亡只标不解。再把原方的星、神、天地盘干及暗干与同一件现有实物的形态、用途逐一核对。线索单一或现场未核实就先不放。",
      "原方单空先核对宫，再核实物与暗干，未核齐不补。"
    );
  if (marks.includes("入墓"))
    return focus(
      "入墓",
      "向经办人确认搁置的资源何时能启用，未确认前不计入可用清单，另备替代方案。",
      "未确认可用前先备替代方案。"
    );
  return { action: steps, short: "" };
}
