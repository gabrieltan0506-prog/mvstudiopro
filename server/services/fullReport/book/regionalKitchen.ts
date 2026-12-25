import type {
  MealFood,
  MealCuisine,
  MealSoup,
} from "../../../../shared/fullReportMealOptions";
import type { MenuTaste } from "../menuTaste";
import type { cantoneseKitchen } from "./cantoneseKitchen";

// 按读者选择的食材给出一人份量、入锅顺序和替代。鲜肉水产按香港食安中心
// 《烹煮》中心温度75℃、蛋液完全凝固、汤羹复沸至少一分钟的原则处理。
type Food = [name: string, amount: string, cue: string, alternative: string];
const additions: Record<MealFood, Food> = {
  鱼: [
    "魚片",
    "去刺鱸魚片90克",
    "魚片薄切，較快熟透",
    "鱸魚可換去刺鯛魚片90克，同法做熟。",
  ],
  牛肉: [
    "牛肉片",
    "瘦牛肉片80克",
    "牛肉逆紋薄切，易入口",
    "可換豬里肌薄片80克，同法做熟。",
  ],
  鸡肉: [
    "雞肉片",
    "去皮雞腿肉片90克",
    "雞腿肉去皮，留住肉汁",
    "可換雞胸薄片90克，同法做熟。",
  ],
  猪肉: [
    "豬肉片",
    "豬里肌肉片80克",
    "里肌薄切，少油也嫩",
    "可換雞胸薄片80克，同法做熟。",
  ],
  羊肉: [
    "羊肉片",
    "去脂羊肉片80克",
    "羊肉切薄，香氣易散開",
    "可換瘦牛肉片80克，同法做熟。",
  ],
  虾仁: [
    "蝦仁",
    "去腸蝦仁80克",
    "蝦仁帶清甜，熟透即盛",
    "可換去刺魚片90克，同法做熟。",
  ],
  鸡蛋: ["雞蛋", "雞蛋1個", "蛋液打散，口感更滑", "可換嫩豆腐80克，切丁煮透。"],
  香菇: [
    "香菇",
    "鮮香菇片60克",
    "菇片添鮮，少用濃醬",
    "可換白玉菇60克，去根煮透。",
  ],
  豆腐: [
    "豆腐",
    "老豆腐丁90克",
    "豆腐吸汁，切丁易入味",
    "可換凍豆腐80克，解凍後切丁煮透。",
  ],
  毛豆: [
    "毛豆",
    "熟毛豆仁50克",
    "毛豆帶豆香與嚼勁",
    "可換熟豌豆仁50克，回鍋煮透。",
  ],
  鹰嘴豆: [
    "鷹嘴豆",
    "熟鷹嘴豆60克",
    "鷹嘴豆添粉糯口感",
    "可換熟白豆60克，煮透。",
  ],
  莲藕: [
    "蓮藕",
    "去皮蓮藕薄片70克",
    "薄藕片清脆帶甜",
    "可換荸薺片60克，煮透。",
  ],
  南瓜: [
    "南瓜",
    "去皮南瓜薄片80克",
    "南瓜添甜，煮軟便能掛汁",
    "可換番薯片80克，煮軟。",
  ],
  土豆: [
    "馬鈴薯",
    "去皮馬鈴薯薄片80克",
    "薯片帶粉質，易吸味",
    "可換南瓜片80克，煮軟。",
  ],
  玉米: [
    "玉米",
    "熟甜玉米粒60克",
    "玉米添甜，不必加糖",
    "可換熟豌豆仁60克，煮透。",
  ],
  西兰花: [
    "西蘭花",
    "西蘭花小朵80克",
    "花球切小朵，易沾汁",
    "可換花椰菜80克，切小朵煮透。",
  ],
  菠菜: [
    "菠菜",
    "菠菜段80克",
    "菠菜短煮，保留嫩綠",
    "可換小白菜80克，切段煮熟。",
  ],
  番茄: [
    "番茄",
    "番茄丁80克",
    "番茄出汁，帶自然酸甜",
    "可換櫻桃番茄80克，切半煮透。",
  ],
  胡萝卜: [
    "胡蘿蔔",
    "胡蘿蔔薄片60克",
    "胡蘿蔔煮軟添甜",
    "可換南瓜片60克，煮軟。",
  ],
  木耳: [
    "黑木耳",
    "鮮黑木耳絲50克",
    "木耳切絲，添脆口",
    "可換鮮香菇片50克，煮透。",
  ],
};
// 用各菜系常见的调香材料及做法配家常菜，不把创作的配方当作传统名菜。
type Aroma = [
  title: string,
  label: string,
  name: string,
  quantity: string,
  why: string,
  finish?: boolean,
];
const aromatics: Record<MealCuisine, Aroma> = {
  粤菜: ["粵菜", "陳皮", "陳皮絲", "1克", "陳皮添清香"],
  川菜: ["川菜", "椒香", "花椒粉", "1克", "花椒取香帶麻", true],
  湘菜: ["湘菜", "紫蘇", "紫蘇碎", "3克", "紫蘇提香", true],
  鲁菜: ["魯菜", "蔥香", "大蔥段", "10克", "蔥段添甜"],
  苏菜: ["蘇菜", "筍香", "熟筍絲", "25克", "筍絲添脆"],
  浙菜: ["浙菜", "醋香", "香醋", "3毫升", "香醋提鮮", true],
  闽菜: ["閩菜", "紅糟", "熟紅糟醬", "4克", "紅糟帶米香"],
  徽菜: ["徽菜", "筍乾", "熟筍乾絲", "20克", "筍乾吸汁"],
  日式: ["日式", "昆布", "熟昆布絲", "15克", "昆布添鮮"],
  地中海: ["地中海", "香草", "乾牛至", "1克", "牛至帶草本香"],
};
type Broth = [suffix: string, extra: string, step: string, why: string];
const broths: Record<MealSoup, Broth> = {
  粤式汤: ["滾湯", "水400毫升", "水煮滾", "粵式快滾留鮮"],
  清汤: ["清湯", "水350毫升", "水煮滾後轉小火", "撇沫留清湯"],
  浓汤: ["濃湯", "水300毫升、熟白飯30克", "熟飯加水打漿煮開", "米漿增稠"],
  酸汤: ["酸湯", "水350毫升、檸檬汁4毫升", "水煮滾", "檸檬提酸"],
  菌菇汤: ["菌菇湯", "水380毫升、鮮金針菇40克", "金針菇去根煮透", "金針菇提鮮"],
};
const accents: Record<MenuTaste, [string, string, string, boolean]> = {
  清淡: ["", "", "留原味", false],
  薑香: ["薑絲", "4克", "薑絲添辛香", false],
  蒜香: ["蒜末", "3克", "蒜末提香", false],
  酸香: ["米醋", "3毫升", "點醋提酸", true],
  微辣: ["辣椒碎", "1克", "椒碎添微辣", false],
};
const el = "木火土金水";
const short = (s: string) =>
  s
    .replace(/^[熟鮮]/, "")
    .replace(/仁$/, "")
    .replace("甜玉米粒", "玉米")
    .replace("白花椰菜", "花椰菜");
const overlap = (food: string, veg: string) =>
  short(veg).includes(food) ||
  food.includes(short(veg)) ||
  (/青花菜/.test(veg) && food === "西蘭花") ||
  (/紅蘿蔔/.test(veg) && food === "胡蘿蔔");
export function regionalKitchen(
  input: Parameters<typeof cantoneseKitchen>[0],
  slot: number,
  mainFood: string,
  sideFood: string
) {
  const { profile: p, year, main, partner, basis, style } = input;
  const soup = slot % 2 === 1;
  const selected = (p.foods ?? []).filter(
    f => style !== "plant" || !/鱼|肉|蛋|虾/.test(f)
  );
  // 同月菜和汤连续使用不同的自选食材，第二年错开，以节气为索引保证跨端一致。
  const pick = selected[(slot + 24 * year) % Math.max(1, selected.length)];
  const [food, portion, cue, replacement] = pick
    ? additions[pick]
    : ["", "", "", ""];
  const veg = [mainFood, sideFood].filter(v => !food || !overlap(food, v));
  const [region, label, aroma, qty, why, late] = p.cuisine
    ? aromatics[p.cuisine]
    : (["", "", "", "", "", false] as const);
  const [taste, amount, hint, finish] = accents[p.taste ?? "清淡"];
  const base = soup && p.soup ? broths[p.soup] : undefined;
  const sourSoup = soup && p.soup === "酸汤";
  const acidic = taste === "米醋" && (sourSoup || aroma === "香醋");
  const spices = [
    [aroma, qty, late] as const,
    [acidic ? "" : taste, amount, finish] as const,
    [sourSoup ? "檸檬汁" : "", "", true] as const,
  ].filter(([s]) => s);
  const early = spices
    .filter(([, , last]) => !last)
    .map(([s]) => s)
    .join("、");
  const garnish = spices
    .filter(([, , last]) => last)
    .map(([s]) => s)
    .join("、");
  const steam =
    !soup &&
    (style === "steam" ||
      (style !== "quick" &&
        (p.cuisine === "粤菜" || pick === "鱼" || pick === "鸡蛋")));
  const braise =
    !soup &&
    !steam &&
    style !== "quick" &&
    /鲁菜|徽菜|闽菜/.test(p.cuisine ?? "");
  const oil = p.cuisine === "地中海" ? "橄欖油" : "油";
  const vegetables = veg.map(
    (v, i) => v + (v.startsWith("熟") ? 50 : i ? 40 : 80) + "克"
  );
  const ingredients =
    "1人份｜" +
    [
      ...vegetables,
      portion,
      ...spices.filter(([, v]) => v).map(([s, v]) => s + v),
      soup ? (base?.[1] ?? "水350毫升") : steam ? "" : oil + "5毫升",
      braise ? "水70毫升" : "",
    ]
      .filter(Boolean)
      .join("、");
  const names = veg.map(short).join("");
  const kind = steam ? "蒸" : braise ? "燜" : "炒";
  const dish =
    label +
    (soup
      ? names + food + (base?.[0] ?? "湯")
      : food
        ? names + kind + food
        : kind + names);
  const raw = pick && /肉|鱼|虾/.test(pick),
    egg = pick === "鸡蛋";
  const end = raw ? "至中心75℃" : egg ? "至蛋液全凝固" : "至熟透";
  const cut = veg
    .map(v => {
      const t = short(v);
      if (v.startsWith("熟") || /豆仁|栗子仁|玉米/.test(v)) return "";
      const action = /花椰菜|西蘭花|青花菜/.test(v)
        ? "切小朵"
        : /木耳/.test(v)
          ? "撕小朵"
          : /菇/.test(v)
            ? "去蒂切片"
            : /瓜|藕|蘿蔔|藥|薯|菜頭/.test(v)
              ? "去皮切片"
              : /菜|苗|藍|筍|尖/.test(v)
                ? "切段"
                : "切塊";
      return t + action;
    })
    .filter(Boolean)
    .join("，");
  const add = egg ? "蛋液" : food;
  const mix = (...xs: string[]) => xs.filter(Boolean).join("、");
  const prep = egg ? "雞蛋打散。" : "";
  const slow = !!pick && /土豆|莲藕|南瓜|胡萝卜/.test(pick);
  const first = mix(early, slow ? add : "", "配菜");
  const method = soup
    ? (base?.[2] ?? "水煮滾") +
      "，放" +
      first +
      "煮軟，" +
      (add && !slow ? (egg ? "淋" : "下") + add + "，" : "") +
      (p.soup === "清汤" ? "撇沫，" : "") +
      "復滾至少一分鐘" +
      end +
      "。"
    : steam
      ? "配菜先蒸近熟，" +
        (add || early ? (egg ? "淋" : "鋪") + mix(early, add) + "，" : "") +
        "續蒸" +
        end +
        "。"
      : braise
        ? "熱油炒" +
          mix(early, "配菜") +
          "，加水" +
          (add ? (egg ? "淋" : "放") + add : "") +
          "，蓋鍋燜" +
          end +
          "。"
        : pick === "菠菜"
          ? "熱油炒" + mix(early, "配菜") + "至熟，下菠菜快炒至熟透。"
          : add
            ? "熱油炒" + mix(early, add) + end + "，盛起。炒熟配菜，回鍋拌勻。"
            : "熱油炒" + mix(early, "配菜") + "至熟透。";
  const flavor = region ? region + "用" + why : "";
  const whyCook = [flavor, base?.[3], cue, p.taste && !acidic ? hint : ""]
    .filter(Boolean)
    .join("，");
  const color =
    main >= 0
      ? short(mainFood) +
        "取" +
        el[main] +
        "，" +
        short(sideFood) +
        "取" +
        el[partner] +
        "。"
      : "";
  return {
    dish,
    ingredients,
    method:
      (cut ? cut + "。" : "") +
      prep +
      method +
      (garnish ? "起鍋拌" + garnish + "。" : ""),
    reason:
      basis + color + (whyCook ? whyCook + "。" : "按時令搭配，兩味同上桌。"),
    alternative: replacement || "配菜可換小白菜80克，切段後煮熟。",
  };
}
