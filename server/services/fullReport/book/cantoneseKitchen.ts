import { regionalKitchen } from "./regionalKitchen";
import type { WeeklyAnswers } from "../../../../shared/fullReportWeekly";
import type { MenuProfile } from "../menuTaste";
import { seasonalPair } from "./seasonPairings";

// 每节月一道菜和一道汤。按当令蔬菜定刀工、汤底和下锅次序，鱼肉按读者选择配入。
type Course = [string, string, string, string, string];
const courses: Record<string, Course[]> = {
  大雪: [
    ["香菇", "芥藍", "牛", "芥藍梗切片，菇切片。", "芥藍脆，菇汁襯牛肉。"],
    [
      "白蘿蔔",
      "鮮黑木耳",
      "魚",
      "蘿蔔切絲，木耳撕小朵。",
      "蘿蔔絲吸魚汁，木耳添脆。",
    ],
  ],
  冬至: [
    [
      "熟黑豆",
      "豌豆苗",
      "魚",
      "黑豆煮五分鐘，壓碎幾粒。",
      "黑豆煲底，魚片吊鮮，豆苗留清甜。",
    ],
    [
      "豆腐",
      "香菇",
      "牛",
      "菇切片煮五分鐘，放豆腐丁煮透。",
      "菇香入豆腐，牛肉添鮮。",
    ],
  ],
  小寒: [
    [
      "鮮黑木耳",
      "萵筍",
      "牛",
      "木耳撕小朵，萵筍切斜片。",
      "木耳爽、筍片脆，配嫩牛肉。",
    ],
    ["蓮藕", "香菇", "魚", "藕切薄片，菇切絲。", "菇絲墊底，藕片吸魚汁。"],
  ],
  大寒: [
    [
      "香菇",
      "菠菜",
      "牛",
      "菇切片煮五分鐘，菠菜切段。",
      "菠菜清甜，襯出菇香。",
    ],
    [
      "娃娃菜",
      "鮮黑木耳",
      "魚",
      "菜梗切絲，木耳撕小朵，同煮至軟。",
      "菜梗煮出甜味，湯底清鮮。",
    ],
  ],
  立春: [
    ["菜心", "香菇", "牛", "菜心切段，菇切片。", "菇汁裹菜梗，少調味仍鮮。"],
    [
      "豌豆苗",
      "甜玉米粒",
      "魚",
      "豆苗切段，玉米略壓。",
      "玉米添甜，豆苗添清香。",
    ],
  ],
  雨水: [
    ["豌豆苗", "熟黑豆", "魚", "黑豆煮四分鐘。", "豆湯綿，嫩苗與魚片清鮮。"],
    [
      "菜心",
      "南瓜",
      "牛",
      "南瓜切丁煮軟，壓碎一半，菜心切段。",
      "南瓜蓉讓湯有稠度。",
    ],
  ],
  驚蟄: [
    [
      "蘆筍",
      "鮮黑木耳",
      "牛",
      "筍切斜片，木耳撕小朵。",
      "嫩筍配木耳，兩種脆口。",
    ],
    [
      "西蘭花",
      "黃甜椒",
      "牛",
      "花球切小朵，甜椒切片。",
      "椒甜襯牛肉，花球掛汁。",
    ],
  ],
  春分: [
    [
      "菠菜",
      "香菇",
      "魚",
      "菇切絲煮出鮮味，菠菜切段。",
      "菇絲提鮮，菠菜短煮留綠。",
    ],
    [
      "菠菜",
      "熟鷹嘴豆",
      "魚",
      "熟豆壓碎三分之一煮滾，菠菜切段。",
      "豆蓉讓清湯帶點綿滑。",
    ],
  ],
  清明: [
    [
      "青江菜",
      "熟黑豆",
      "牛",
      "青江菜分梗葉，熟豆略壓。",
      "豆汁裹菜梗，菜葉留嫩。",
    ],
    [
      "南瓜",
      "毛豆仁",
      "魚",
      "南瓜切薄片，毛豆仁先煮熟。",
      "南瓜墊魚，豆仁添口感。",
    ],
  ],
  穀雨: [
    [
      "豌豆仁",
      "香菇",
      "牛",
      "菇切丁，與豌豆煮至粉軟。",
      "菇丁和甜豆煮出清甜湯底。",
    ],
    [
      "甜玉米粒",
      "豌豆仁",
      "牛",
      "玉米、豌豆煮軟，各壓碎一匙。",
      "玉米和豌豆襯牛肉鮮味。",
    ],
  ],
  立夏: [
    [
      "絲瓜",
      "鮮黑木耳",
      "魚",
      "絲瓜切半月片，木耳撕小朵。",
      "絲瓜出汁，魚肉不易乾。",
    ],
    [
      "黃甜椒",
      "蘆筍",
      "牛",
      "甜椒切條，蘆筍切斜段。",
      "筍嫩椒甜，留牛肉原香。",
    ],
  ],
  小滿: [
    [
      "青梗菜",
      "熟黑豆",
      "牛",
      "熟豆煮五分鐘，菜梗切細先煮。",
      "豆底濃，菜梗添清甜。",
    ],
    [
      "熟鷹嘴豆",
      "絲瓜",
      "魚",
      "熟豆略壓，絲瓜切厚片，煮至透亮。",
      "絲瓜出汁，配豆蓉更滑。",
    ],
  ],
  芒種: [
    [
      "西蘭花",
      "香菇",
      "魚",
      "花球切小朵，菇切絲。",
      "菇絲襯魚鮮，花球接蒸汁。",
    ],
    [
      "豆腐",
      "毛豆仁",
      "魚",
      "豆腐切片鋪底，毛豆仁先煮熟。",
      "豆腐吸魚汁，青豆添甜。",
    ],
  ],
  夏至: [
    [
      "冬瓜",
      "香菇",
      "魚",
      "菇切片煮三分鐘，下冬瓜片煮至透明。",
      "菇湯配冬瓜，鮮而不膩。",
    ],
    [
      "冬瓜",
      "豌豆仁",
      "牛",
      "豌豆煮軟，放冬瓜丁煮透明。",
      "冬瓜淡，豆仁甜，牛肉添鮮。",
    ],
  ],
  小暑: [
    [
      "豆腐",
      "鮮黑木耳",
      "魚",
      "豆腐切厚片，木耳切絲。",
      "魚汁滲豆腐，木耳絲添脆。",
    ],
    [
      "白玉菇",
      "絲瓜",
      "魚",
      "菇切段，絲瓜切厚片。",
      "絲瓜與菇同蒸，兩樣都出汁。",
    ],
  ],
  大暑: [
    [
      "白玉菇",
      "熟黑豆",
      "牛",
      "白玉菇切段，和熟豆煮五分鐘。",
      "菇清鮮，黑豆使湯綿厚。",
    ],
    [
      "豆腐",
      "小白菜",
      "魚",
      "豆腐切丁煮滾，小白菜切段。",
      "小白菜清甜，配嫩豆腐。",
    ],
  ],
  立秋: [
    [
      "蓮藕",
      "鮮黑木耳",
      "牛",
      "藕切薄片，木耳撕小朵。",
      "脆藕與木耳配牛肉薄片。",
    ],
    [
      "南瓜",
      "蓮藕",
      "魚",
      "南瓜、藕切薄片交錯鋪盤。",
      "南瓜綿、蓮藕脆，接住魚汁。",
    ],
  ],
  處暑: [
    [
      "冬瓜",
      "熟黑豆",
      "魚",
      "熟豆煮五分鐘，加冬瓜丁煮至透明。",
      "冬瓜清甜，熟豆添厚味。",
    ],
    [
      "甜玉米粒",
      "冬瓜",
      "魚",
      "玉米略壓煮五分鐘，放冬瓜丁煮透。",
      "玉米吊甜，冬瓜吸魚鮮。",
    ],
  ],
  白露: [
    [
      "山藥",
      "香菇",
      "魚",
      "山藥去皮切薄片，菇切絲。",
      "菇絲和魚同蒸，山藥吸汁。",
    ],
    [
      "栗子仁",
      "白玉菇",
      "牛",
      "栗子切半先煮軟，菇切段。",
      "栗子粉糯，配菇和牛肉。",
    ],
  ],
  秋分: [
    [
      "蓮藕",
      "熟黑豆",
      "牛",
      "蓮藕切薄片，與熟豆煲十五分鐘。",
      "蓮藕和黑豆煲出甘甜底味。",
    ],
    [
      "黃肉番薯",
      "山藥",
      "魚",
      "番薯、山藥去皮切丁，同煮軟。",
      "番薯添甜，山藥令湯滑口。",
    ],
  ],
  寒露: [
    [
      "白花椰菜",
      "鮮黑木耳",
      "牛",
      "花球切小朵，木耳切絲。",
      "花球掛汁，木耳保留爽脆。",
    ],
    ["蓮藕", "黃甜椒", "牛", "藕切薄片，甜椒切條。", "藕脆椒甜，配嫩牛肉。"],
  ],
  霜降: [
    [
      "白蘿蔔",
      "香菇",
      "牛",
      "蘿蔔切滾刀塊，菇切半，煲至蘿蔔透亮。",
      "菇鮮滲入蘿蔔，湯清味足。",
    ],
    [
      "白蘿蔔",
      "栗子仁",
      "牛",
      "栗子切半煮軟，再下蘿蔔片煮透。",
      "栗子綿甜，蘿蔔帶清香。",
    ],
  ],
  立冬: [
    ["白菜", "香菇", "魚", "白菜梗切絲，菇切片。", "白菜墊底，吸收菇香魚汁。"],
    [
      "南瓜",
      "番茄",
      "牛",
      "南瓜切薄片，番茄切塊。",
      "番茄微酸，平衡南瓜甜味。",
    ],
  ],
  小雪: [
    [
      "山藥",
      "熟黑豆",
      "魚",
      "山藥去皮切丁，與熟豆煲十分鐘。",
      "山藥粉糯，黑豆煲底添甘。",
    ],
    [
      "熟鷹嘴豆",
      "紅蘿蔔",
      "牛",
      "紅蘿蔔切小丁煮軟，加入熟豆再煮。",
      "蘿蔔清甜，熟豆使湯濃。",
    ],
  ],
};
type Input = {
  term: string;
  year: number;
  main: number;
  partner: number;
  use: string;
  basis: string;
  profile: MenuProfile;
  style?: WeeklyAnswers["menuStyle"];
  mainFood?: string;
  sideFood?: string;
};
const soups = new Set(
  "雨水 春分 穀雨 小滿 夏至 大暑 處暑 秋分 霜降 小雪 冬至 大寒".split(" ")
);
const flavor = {
  清淡: ["薑絲", "2克"],
  薑香: ["薑絲", "5克"],
  蒜香: ["蒜末", "3克"],
  酸香: ["米醋", "3毫升"],
  微辣: ["辣椒碎", "1克"],
} as const;
const title = (s: string) => s.replace(/^[鮮熟]/, "").replace(/仁$/, "");
export function cantoneseKitchen(input: Input) {
  const {
    term,
    year,
    main,
    partner,
    use,
    basis,
    profile: p,
    style,
    mainFood,
    sideFood,
  } = input;
  const soup = soups.has(term);
  const fish = p.fish && style !== "plant",
    beef = p.beef && style !== "plant";
  const course = courses[term]?.[year];
  if (!course) return;
  const [x, y, fav, prep, texture] = course;
  const match = main >= 0 && seasonalPair(term, use, main, partner);
  const own =
    main < 0 ||
    (match && title(match[0]) === title(x) && title(match[1]) === title(y));
  const a = own ? x : mainFood,
    b = own ? y : sideFood;
  if (!a || !b) return;
  if (p.foods)
    return regionalKitchen(input, Object.keys(courses).indexOf(term), a, b);
  if (!fish && !beef && p.mushroom)
    return regionalKitchen(
      {
        ...input,
        profile: {
          ...p,
          foods: ["香菇"],
          soup: p.cantonese ? "粤式汤" : undefined,
        },
      },
      Object.keys(courses).indexOf(term),
      a,
      b
    );
  if (!fish && !beef && !(p.cantonese && soup)) return;
  const meat = fish && (!beef || fav === "魚") ? "魚片" : beef ? "牛肉片" : "";
  // 粤式慢火汤用牛腱，快手偏好保留滚汤；蔬菜入锅时间按质地分开。
  if (
    own &&
    p.cantonese &&
    beef &&
    meat === "牛肉片" &&
    style !== "quick" &&
    p.taste === "清淡" &&
    (term === "霜降" || (term === "秋分" && year === 0))
  ) {
    const root = title(a),
      side = title(b);
    const time =
      term === "秋分"
        ? "蓮藕切塊同煲一小時，放熟黑豆再煲二十分鐘。"
        : "小火煲一小時，放切塊蘿蔔和" + side + "再煲半小時至軟。";
    return {
      dish: root + side + "牛腱湯",
      ingredients:
        "1人份｜牛腱100克、" + a + "90克、" + b + "40克、薑2克、水700毫升",
      method: "牛腱切塊汆燙，換水加薑煮滾。" + time,
      reason:
        basis +
        (main < 0
          ? ""
          : root +
            "取" +
            "木火土金水"[main] +
            "，" +
            side +
            "取" +
            "木火土金水"[partner] +
            "。") +
        texture +
        "粵式慢煲，撇油留清湯。",
      alternative: "趕時間改用熟牛腱片80克，菜煮軟後加入煮透。",
    };
  }
  const mushroom = p.mushroom && !/香菇/.test(a + b);
  const add = mushroom && !meat ? "香菇" : meat;
  const steam =
    !soup && style !== "quick" && (style === "steam" || meat === "魚片");
  const [season, qty] = flavor[p.taste ?? "清淡"];
  const spice = season === "米醋" ? "" : season + "、";
  const finishing = season === "米醋" ? "起鍋點醋。" : "";
  const cut = own
    ? prep
    : a + "、" + b + (soup ? "切小塊，煮熟。" : "切小塊。");
  const extras =
    add === "魚片"
      ? "去刺鱸魚片90克"
      : add === "牛肉片"
        ? "瘦牛肉片80克"
        : add === "香菇"
          ? "鮮香菇片60克"
          : "";
  const protein = add === "魚片" ? "鱸魚片" : add;
  const first = title(a),
    second = title(b);
  if (!add && !soup) return;
  const dish =
    first +
    second +
    (soup ? add + (p.cantonese ? "滾湯" : "湯") : (steam ? "蒸" : "炒") + add);
  const late =
    own && /豌豆苗|菠菜|菜心|小白菜|青梗菜/.test(x + y)
      ? x === "青梗菜"
        ? "菜葉"
        : /菜|苗/.test(x)
          ? x
          : y
      : "";
  const last =
    late && !cut.includes(late + "煮") ? (protein ? "和" : "") + late : "";
  const liquid = /煲十五/.test(cut) ? "水550毫升" : "水400毫升";
  const ingredients =
    "1人份｜" +
    [
      a.replace(/^香菇/, "鮮香菇") + (a.startsWith("熟") ? "50" : "80") + "克",
      b.replace(/^香菇/, "鮮香菇") + "40克",
      extras,
      season + qty,
      soup ? liquid : steam ? "" : "油5毫升",
    ]
      .filter(Boolean)
      .join("、");
  const finish = protein;
  const steamBase =
    own && b === "毛豆仁"
      ? first + "先蒸熱，再鋪熟毛豆、"
      : own && a === "豌豆苗"
        ? "玉米先蒸熟，再鋪豆苗、"
        : own && a === "豆腐"
          ? "豆腐鋪底，撒木耳絲，放"
          : own && /山藥|蓮藕|南瓜/.test(a + b)
            ? "先蒸至筷子可穿透，再鋪"
            : "配菜先蒸至近熟，鋪";
  const stir = !own
    ? "炒熟配菜"
    : /菜心|青江菜|芥藍/.test(a + b)
      ? "先炒梗，後放餘料炒熟"
      : /花椰菜|西蘭花/.test(a + b)
        ? "花球汆熟，與配料快炒"
        : /番茄/.test(a + b)
          ? "炒番茄出汁，燜軟南瓜"
          : /木耳/.test(a + b)
            ? "先炒熟木耳，再下餘料炒透"
            : "炒熟配菜";
  const method = soup
    ? "水滾" +
      (spice ? "下" + season : "") +
      "。" +
      cut +
      (protein || last ? "下" + protein + last + "，" : "") +
      "再滾至少一分鐘至熟透。" +
      finishing
    : steam
      ? cut + steamBase + spice + finish + "，大火蒸透。" + finishing
      : cut +
        "熱油炒" +
        spice +
        finish +
        "至熟，盛起。" +
        stir +
        "，回鍋拌勻。" +
        finishing;
  const combine =
    main < 0
      ? ""
      : first +
        "取" +
        "木火土金水"[main] +
        "，" +
        second +
        "取" +
        "木火土金水"[partner] +
        "。";
  const why =
    own && (!meat || fav === meat[0]) && !(!meat && /牛|魚/.test(texture))
      ? texture
      : soup
        ? "配菜煮底，取其清甜。"
        : steam
          ? "隔水蒸，保留原汁。"
          : "分開炒，保留各自口感。";
  const taste =
    p.taste === "清淡"
      ? soup
        ? meat === "魚片"
          ? "不加濃醬，留魚鮮。"
          : meat
            ? "牛肉薄切，清滾提鮮。"
            : "少調味，留湯底清甜。"
        : steam
          ? "清蒸留原味。"
          : "薄薑提香。"
      : season + "添味。";
  const replacement =
    meat === "魚片"
      ? "可換去刺鯛魚片90克，做法相同。"
      : meat === "牛肉片"
        ? p.fish
          ? "可換去刺魚片90克，煮熟。"
          : "可換白玉菇80克，煮熟。"
        : first + "可換同量白菜，切段煮熟。";
  return {
    dish,
    ingredients,
    method,
    alternative: replacement,
    reason: basis + combine + why + taste,
  };
}
