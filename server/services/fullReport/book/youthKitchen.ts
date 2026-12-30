import type { MenuProfile } from "../menuTaste";
import type { WeeklyAnswers } from "../../../../shared/fullReportWeekly";

// 辅食准备与防噎参考，食材搭配为本书的家常示例。
// https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/when-what-and-how-to-introduce-solid-foods.html
// https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/choking-hazards.html
const vegetables: Record<string, [string, string]> = {
  立春: ["胡蘿蔔", "菠菜"],
  雨水: ["菜心", "馬鈴薯"],
  驚蟄: ["西蘭花", "南瓜"],
  春分: ["菠菜", "胡蘿蔔"],
  清明: ["馬鈴薯", "小白菜"],
  穀雨: ["青江菜", "山藥"],
  立夏: ["番茄", "青江菜"],
  小滿: ["絲瓜", "冬瓜"],
  芒種: ["西葫蘆", "番茄"],
  夏至: ["冬瓜", "絲瓜"],
  小暑: ["南瓜", "西葫蘆"],
  大暑: ["茄子", "菜心"],
  立秋: ["番薯", "茄子"],
  處暑: ["冬瓜", "南瓜"],
  白露: ["山藥", "菜心"],
  秋分: ["南瓜", "番薯"],
  寒露: ["小白菜", "胡蘿蔔"],
  霜降: ["白蘿蔔", "西蘭花"],
  立冬: ["大白菜", "白蘿蔔"],
  小雪: ["胡蘿蔔", "大白菜"],
  大雪: ["西蘭花", "山藥"],
  冬至: ["山藥", "小白菜"],
  小寒: ["白蘿蔔", "馬鈴薯"],
  大寒: ["馬鈴薯", "番薯"],
};
export function youthKitchen(
  name: string,
  occurrence: 0 | 1,
  age: number,
  tone: number,
  style: WeeklyAnswers["menuStyle"],
  likes?: MenuProfile
) {
  const index = Object.keys(vegetables).indexOf(name);
  if (index < 0) throw Error("節氣缺少家庭食譜");
  const routine =
    age < 6
      ? "每天留一段安靜相處的時間，順著孩子的作息安排。"
      : age < 12
        ? "和孩子一起看明天的課表，睡前留一段不用趕的時間。"
        : "按隔天的課表整理用品，睡前先放下螢幕。";
  const clothing = [
    "風大時備一層好穿脫的外衣，進屋再看是否需要。",
    "按所在地天氣選衣，出門遇雨可備一套乾衣物。",
    "看早晚溫差安排薄外套，進出室內時按需要增減。",
    "先看當地氣溫和風雨，戶外活動後及時更換濕衣物。",
  ][(index + occurrence) % 4];
  const v = vegetables[name][occurrence];
  if (age === 0 && occurrence === 1)
    return {
      routine,
      clothing,
      dish: "家庭餐預備 · " + v + "軟粥",
      ingredients: "已能接受的" + v + "、白米",
      method:
        "已能吃軟粥再試。大人把菜洗淨，去粗梗、硬皮和籽，蒸軟壓碎。白米加水煮爛，拌入菜泥再煮透，放至適溫。孩子坐穩，由家長全程看護。",
      alternative: "依進食能力調整質地，尚未準備好就沿用原餵養安排。",
      reason:
        "按" + name + "換一種熟悉的菜。只是一餐中的一部分，不代替完整膳食。",
    };
  if (age === 0)
    return {
      routine,
      clothing,
      dish: "輔食預備 · " + v + "泥",
      ingredients: "只用一種已能接受的食材 · " + v,
      method:
        "約滿六個月且能穩定控制頭頸、扶坐和吞嚥輔食後才可試。未準備好仍按原餵養方案。洗淨去皮去籽、去粗梗，蒸熟壓成細滑泥，放到適溫。由家長全程看護，坐穩進食。",
      alternative: "未到階段先收藏，不按節氣催進食。質地依實際能力調整。",
      reason: "按" + name + "列單一食材示例，不能代替乳類或完整膳食。",
    };
  const plant = style === "plant";
  const available = plant
    ? ["嫩豆腐"]
    : likes?.fish || likes?.beef
      ? [...(likes.fish ? ["去刺魚肉"] : []), ...(likes.beef ? ["牛肉末"] : [])]
      : ["雞肉末", "嫩豆腐", "去刺魚肉", "牛肉末"];
  const protein = available[(index + occurrence + tone) % available.length];
  const steam = style === "steam" || (style !== "quick" && index % 2 === 0);
  const soup = !steam && style !== "quick";
  const partner = vegetables[name][1 - occurrence];
  const pair = occurrence === 1;
  const dish =
    v +
    (pair ? "配" + partner : "") +
    protein +
    (steam ? "蒸盅" : soup ? "湯" : "軟飯");
  const prep =
    protein === "去刺魚肉" ? "魚肉逐片查清並去盡魚刺，蒸熟後再查一次。" : "";
  const method = steam
    ? "蔬菜先蒸軟切碎，與主料拌勻攤薄，隔水蒸至中心全熟。"
    : soup
      ? "蔬菜切細煮軟，放入弄碎的主料，攪散煮至全熟。"
      : "蔬菜切碎，與主料加水燜至熟透，拌入熱軟飯。";
  return {
    routine,
    clothing,
    dish,
    ingredients:
      v +
      (pair ? "、" + partner : "") +
      "、" +
      protein +
      (!steam && !soup ? "、軟飯" : ""),
    method:
      "由大人處理刀火。" +
      (pair ? "兩種菜分開洗淨、去硬皮粗梗。" : "") +
      prep +
      method +
      (age < 6
        ? "按咀嚼能力壓軟弄碎，坐穩後由家人看護進食。"
        : "放至適口再吃。"),
    alternative: "只選吃過且能接受的食材。可改用家中合適的熟軟蔬菜和熟主料。",
    reason:
      "按" +
      name +
      (pair ? "把上次的配菜和本期蔬菜搭配" : "輪換蔬菜") +
      (plant
        ? "，依蔬食偏好搭配豆腐。"
        : likes?.fish || likes?.beef
          ? "，優先搭配選過的主料。"
          : "，和家人一同準備。"),
  };
}
