// 王氏七月课 W03 ¶167–174、247–254、280–283，署名书 W09 ¶5113。
// 移星换斗的事生人、用神限方采用实务补充。仅解释阴盘调理动作，不从生日推定现场物件或处置方位。
// 署名书 W09 ¶3718–3720 与 W24 ¶2941–2943 的置换是特例，不自动触发。
// 课堂个案 W05 ¶325–328、408–409 限于原局，W03 ¶167–174、282–283 区分撤物与另放。
export const yinPractice = {
  "zh-Hans": [
    "拆补移 · 从常用空间中心定方向，核实物件。通常只选一种。",
    "拆　王氏例中时干在东北击刑。把该处白色滴水观音拿出东北范围即可，不必丢弃，也不接着补。",
    "补　原方有利或仅逢空才考虑。按该宫符号选物，放在原方。王氏曾在西北空亡处添一尊诸葛亮像。",
    "置换特例　王氏另有一例，先移开东北的电脑，再在原位补一盏灯或一只水晶球，二选一以留丁象。不可照搬。",
    "移星换斗　须到现场起局。原格合事却受阻才试转。按现场局转前的日、时两宫核对实物，同宫只核一处。未核齐就不摆放。原物保留，在新方另放与原宫符号相符的新物。",
    "实务取法　门、星、神、天地盘干同向等步转。转后两宫无碍，事情宫生本人宫。日时同宫只看一宫。",
    "用神限方　休取西、西北，生取南、西、西北，开取北、西、东北。景门中性，合事才取东、东南。伏吟、反吟均舍。",
    "远程只讨论拆或补。例中物件只用于原例，生时盘不能代替现场勘查。",
  ],
  "zh-Hant": [
    "拆補移 · 從常用空間中心定方向，核實物件。通常只選一種。",
    "拆　王氏例中時干在東北擊刑。把該處白色滴水觀音拿出東北範圍即可，不必丟棄，也不接著補。",
    "補　原方有利或僅逢空才考慮。按該宮符號選物，放在原方。王氏曾在西北空亡處添一尊諸葛亮像。",
    "置換特例　王氏另有一例，先移開東北的電腦，再在原位補一盞燈或一只水晶球，二選一以留丁象。不可照搬。",
    "移星換斗　須到現場起局。原格合事卻受阻才試轉。按現場局轉前的日、時兩宮核對實物，同宮只核一處。未核齊就不擺放。原物保留，在新方另放與原宮符號相符的新物。",
    "實務取法　門、星、神、天地盤干同向等步轉。轉後兩宮無礙，事情宮生本人宮。日時同宮只看一宮。",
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
  monthAsLuck = false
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
  let site: { n: number; symbol: string } | undefined;
  const guidance = practice(marks, mark => {
    const hit = points.find(p => p.point.marks.includes(mark));
    if (!hit) return "";
    const { symbol, name, n } = hit.point;
    // 核物只跟本次取用的原宫与原字，单论入墓只查资源。
    if (mark !== "入墓") site = { n, symbol };
    return (
      hit.role +
      symbol +
      "在" +
      name +
      "宫（" +
      directions[n] +
      "）" +
      mark +
      "，"
    );
  });
  return { ...guidance, site };
}

export function periodPractice(marks: readonly string[]) {
  return practice(marks, () => "").action;
}

function practice(marks: readonly string[], label: (mark: string) => string) {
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
      "从常用空间中心核对该方。核实与本宫符号相应的旧物确实碍事，才考虑拆。把这件物品拿出原方即可，不必丢弃。找不到对应物就不动。",
      "核实对应物确实碍事才移出原方。"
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
      "从常用空间中心核对该方。核实原方只逢空且无其他阻碍，才考虑补。在原方添与本宫符号相符的新物，方位或物件未核实就先不放。",
      "核实仅逢空且无碍才在原方补。"
    );
  if (marks.includes("入墓"))
    return focus(
      "入墓",
      "向经办人确认搁置的资源何时能启用，未确认前不计入可用清单，另备替代方案。",
      "未确认可用前先备替代方案。"
    );
  return { action: steps, short: "" };
}
