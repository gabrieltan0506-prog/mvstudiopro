import { youthKitchen } from "./youthKitchen";
import { cantoneseKitchen } from "./cantoneseKitchen";
import type { MenuTaste, MenuProfile } from "../menuTaste";
import { seasonalPair } from "./seasonPairings";
import type {
  WeeklyPlan,
  WeeklyAnswers,
} from "../../../../shared/fullReportWeekly";
// 每一節月先菜後湯。食材為一人一道的示例用量，時間依切法和火力調整。
// 資料只供伺服器查核。以下來源支持日常原則，不代表機構測試或背書本表菜譜。
export const seasonKitchenSources = {
  checkedAt: "2026-12-23",
  diet: "https://www.who.int/zh/news-room/fact-sheets/detail/healthy-diet",
  sleep: "https://www.cdc.gov/sleep/about/index.html",
  cooking:
    "https://www.cfs.gov.hk/tc_chi/consumer_zone/safefood_all/five_keys_apply_cook.html",
  eggs: "https://www.cfs.gov.hk/tc_chi/whatsnew/whatsnew_fst/whatsnew_fst_Food_safety_of_eggs_and_eggs_products.html",
  heat: "https://www.info.gov.hk/gia/general/202408/28/P2024082800009.htm",
  cold: "https://www.info.gov.hk/gia/general/202612/09/P2026120900360p.htm",
} as const;
function menu(
  routine: string,
  clothing: string,
  dish: string,
  ingredients: string,
  method: string,
  alternative: string
) {
  return {
    routine,
    clothing,
    dish,
    ingredients: "1人份｜" + ingredients,
    method,
    alternative,
    reason: "按時令選" + dish + "，一人一份。",
  };
}
const meals = {
  立春: [
    menu(
      "起床後拉開窗簾。午休若有空，沿平路慢走十分鐘。",
      "早晚有風，長袖外加防風背心。午間轉暖就脫下。",
      "薑絲豆腐炒菜心",
      "菜心120克、硬豆腐80克、薑3克、油5毫升",
      "豆腐切片，用油煎至兩面微黃。下薑絲，先炒菜梗再下葉，炒熟。",
      "菜心可換小白菜120克，梗葉分開下鍋。"
    ),
    menu(
      "若節後要恢復早班，前晚先收好行李，按平日時間起床。",
      "清晨仍冷就穿針織衫配薄外套，候車時扣好領口。",
      "蘆筍炒雞蛋",
      "蘆筍100克、雞蛋1個、油5毫升、水15毫升",
      "蘆筍去老根切斜片，用油炒香。加水燜熟，倒入蛋液炒至全熟。",
      "蘆筍可換西蘭花100克，先切小朵煮熟。"
    ),
  ],
  雨水: [
    menu(
      "睡前查翌日雨勢。早上多留十五分鐘轉車，別省掉早餐。",
      "遇冷雨，穿有帽雨衣和防滑鞋，包裡放一雙乾襪。",
      "番茄馬鈴薯湯",
      "番茄120克、馬鈴薯80克、洋蔥20克、水350毫升",
      "馬鈴薯去皮切小丁，與洋蔥絲加水煮十分鐘。放番茄塊，煮至薯丁鬆軟。",
      "馬鈴薯可換南瓜80克，與番茄同煮至軟。"
    ),
    menu(
      "下雨不便外出，午飯後在室內活動一會。傍晚晾乾雨具。",
      "雨停後若仍濕冷，換掉潮濕內衣，套一件乾爽薄毛衣。",
      "鮮菇蛋花湯",
      "鮮香菇50克、小白菜80克、雞蛋1個、水300毫升",
      "香菇切薄片，加水煮熟。下菜段煮軟，淋入蛋液，煮至蛋花全熟。",
      "不吃蛋可換嫩豆腐70克，切丁放入煮透。"
    ),
  ],
  驚蟄: [
    menu(
      "選一個工作日和假日都方便的起床時間，連記七天。",
      "早出晚歸遇溫差，穿薄長袖配開襟外套，熱了方便脫。",
      "雙色蘿蔔煎餅",
      "白蘿蔔80克、胡蘿蔔30克、麵粉35克、雞蛋1個、油5毫升",
      "兩種蘿蔔刨細絲，拌蛋液和麵粉。油鍋攤成小薄餅，小火煎至兩面金黃、中心熟透。",
      "白蘿蔔可換西葫蘆80克，刨絲後擠掉多餘水分。"
    ),
    menu(
      "若工作拖到很晚，睡前半小時把手機留在書桌，明早再回訊息。",
      "午後若悶熱，內穿透氣短袖，外搭可收進包裡的輕便風衣。",
      "蒜香豌豆苗",
      "豌豆苗150克、蒜5克、油5毫升、水20毫升",
      "豆苗摘去老梗。油鍋炒香蒜末，放豆苗翻炒，加水燜至熟透。",
      "可改用菠菜150克，先焯熟再拌蒜油。"
    ),
  ],
  春分: [
    menu(
      "若要外拍，早餐後先選好遮蔭休息點，把午飯排進行程。",
      "日照強時，穿密織薄長袖、戴闊邊帽，選遮到頸後的帽簷。",
      "玉米胡蘿蔔湯",
      "甜玉米粒70克、胡蘿蔔60克、洋蔥20克、水320毫升",
      "胡蘿蔔切薄片，洋蔥切丁。與玉米加水煮滾，轉小火煮約十五分鐘至軟，壓碎少許玉米。",
      "胡蘿蔔可換南瓜60克，切丁後煮軟。"
    ),
    menu(
      "白天外出，午間在有遮蔭處歇一歇。晚上照平日時間關燈。",
      "晴天穿淺色長褲、薄長袖。風大時，帽子選有繫帶的。",
      "菠菜豆腐湯",
      "菠菜100克、嫩豆腐80克、薑2克、水300毫升",
      "菠菜切段。水滾後放薑絲和豆腐塊，煮透後加入菠菜，煮至梗軟。",
      "菠菜可換莧菜100克，先放梗再下葉。"
    ),
  ],
  清明: [
    menu(
      "若清早出門探親，前晚先備好隨身物品，留出吃早餐的時間。",
      "細雨走石階，穿抓地力好的包腳鞋，褲腳不要拖地。",
      "香菇燜豆腐",
      "鮮香菇60克、硬豆腐100克、蔥5克、油5毫升、水70毫升",
      "豆腐切方片煎黃。放香菇片炒香，加水燜至菇熟，撒蔥花再炒勻。",
      "可用平菇80克代替香菇，撕小朵後燜熟。"
    ),
    menu(
      "若有家人聚會，散席前約好回程。晚間留十分鐘安靜獨處。",
      "山路濕滑就穿防滑鞋和輕便長褲，遇大雨先避雨。",
      "彩椒炒蓮藕",
      "蓮藕100克、甜椒60克、蒜3克、油5毫升、水30毫升",
      "藕去皮切薄片。油鍋爆香蒜末，放藕片加水燜熟，再放甜椒絲炒熟。",
      "蓮藕可換去皮馬蹄80克，切片後徹底煮熟。"
    ),
  ],
  穀雨: [
    menu(
      "傍晚回家前才買要冷藏的食材。進門先放冰箱，再換衣服。",
      "雨天通勤帶薄雨披，鞋襪濕了就換乾的，別穿著濕鞋久坐。",
      "鮮筍白菜湯",
      "熟筍片60克、大白菜100克、鮮香菇30克、水320毫升",
      "水滾後放熟筍片、菇片和白菜梗。煮至菇熟，再下菜葉煮軟。",
      "沒有熟筍可換白蘿蔔60克，切薄片先煮軟。"
    ),
    menu(
      "午休前若雷雨將至，改在室內吃飯。收工後再按天氣決定行程。",
      "悶濕時穿快乾上衣，包裡另放一件乾衣，進冷氣房前換好。",
      "南瓜燕麥濃湯",
      "南瓜150克、快熟燕麥片15克、水280毫升",
      "南瓜去皮切丁，加水煮軟壓碎。拌入燕麥片，按包裝時間攪煮至熟稠。",
      "南瓜可換去皮番薯120克，切小丁煮軟再壓碎。"
    ),
  ],
  立夏: [
    menu(
      "若午間已熱，改在清早或傍晚散步。出門前先看高溫警告。",
      "悶熱時穿寬鬆淺色衣褲，日照強就加闊邊帽。",
      "番茄炒雞蛋",
      "番茄150克、雞蛋1個、蔥3克、油5毫升",
      "油鍋炒蛋至凝固盛起。下番茄塊炒出汁，放回雞蛋和蔥花，炒至全熟。",
      "雞蛋可換硬豆腐80克，先煎黃再與番茄燜透。"
    ),
    menu(
      "傍晚仍熱就留在涼爽室內。睡前半小時關螢幕，調暗燈光。",
      "室外熱、室內冷氣強，穿透氣上衣，隨身帶薄開襟衫。",
      "西葫蘆煎豆腐",
      "西葫蘆120克、硬豆腐90克、蒜3克、油5毫升、水20毫升",
      "油鍋煎香豆腐片，撥到一旁。放蒜末和瓜片炒勻，加水燜熟。",
      "西葫蘆可換絲瓜120克，削皮切塊後燜軟。"
    ),
  ],
  小滿: [
    menu(
      "帶午餐上班，出門前先拿保冷袋。到公司先把餐盒放入冰箱。",
      "濕熱天選快乾衣褲，背包壓濕後背時，進室內先換乾衣。",
      "絲瓜蛋花湯",
      "絲瓜150克、雞蛋1個、薑2克、水300毫升",
      "絲瓜去皮切塊，與薑絲放入滾水煮軟。淋入打散的蛋，煮至全熟。",
      "絲瓜可換冬瓜150克，去皮去籽切薄片，煮透再下蛋。"
    ),
    menu(
      "午飯後若陽光直曬，改到室內休息。傍晚核對翌日用餐地點。",
      "雷雨來得急時，備輕薄雨衣和防滑鞋，衣物淋濕後及時更換。",
      "番茄白豆湯",
      "番茄150克、無鹽罐裝白豆70克、洋蔥20克、水280毫升",
      "番茄切丁，與洋蔥絲加水煮軟。白豆瀝乾放入，煮透後壓碎一小部分。",
      "白豆可換熟鷹嘴豆70克，瀝乾後同樣煮透。"
    ),
  ],
  芒種: [
    menu(
      "若要連跑兩個現場，早上先留半小時午飯空檔，再約下一站。",
      "戶外炎熱時穿透氣長袖，備乾毛巾和替換上衣，盡量走陰涼處。",
      "甜椒炒鷹嘴豆",
      "甜椒100克、熟鷹嘴豆80克、洋蔥30克、油5毫升",
      "洋蔥、甜椒切小丁。油鍋先炒軟洋蔥，放甜椒和瀝乾的熟豆炒透。",
      "鷹嘴豆可換熟白豆80克，瀝乾後輕炒。"
    ),
    menu(
      "若午餐常被會議擠掉，早上先在日曆標出用餐時段，再排會議。",
      "午後又熱又潮，穿淺色薄衫，外出撐傘，在有遮蔭處等車。",
      "蒜香空心菜",
      "空心菜160克、蒜5克、油5毫升、水20毫升",
      "菜梗和葉分切。油鍋炒香蒜末，先放菜梗加水燜軟，再下葉炒熟。",
      "空心菜可換菜心160克，同樣先炒梗再放葉。"
    ),
  ],
  夏至: [
    menu(
      "天黑得晚也照平日時間收工。睡前半小時拉好窗簾，收起手機。",
      "陽光強時選密織長袖、長褲，配能遮住耳朵和頸後的闊邊帽。",
      "冬瓜玉米湯",
      "冬瓜150克、甜玉米粒60克、薑2克、水320毫升",
      "冬瓜去皮去籽切薄片。先煮玉米和薑片，再下冬瓜，煮至透明軟熟。",
      "冬瓜可換去皮節瓜150克，切片同煮。"
    ),
    menu(
      "若清晨光線太亮，前晚先拉遮光簾，按預定時間起床。",
      "烈日下穿寬鬆長袖，戴遮陽帽。出汗浸濕衣領時換件乾衣。",
      "豌豆薄荷濃湯",
      "豌豆仁100克、馬鈴薯60克、鮮薄荷葉2克、水300毫升",
      "馬鈴薯去皮切小丁，加水煮軟。放豌豆煮熟壓碎，加入薄荷碎再煮滾。",
      "不喜薄荷，可換蔥花3克，最後放入煮滾。"
    ),
  ],
  小暑: [
    menu(
      "若有高溫警告，午間外務改期。早上先確認哪裡可以乘涼。",
      "暑熱時穿薄而寬鬆的淺色上衣，戴通風闊邊帽，別穿厚背心。",
      "絲瓜燴鮮菇",
      "絲瓜150克、平菇60克、薑3克、油5毫升、水30毫升",
      "絲瓜去皮切塊，平菇撕小朵。油鍋炒香薑絲和菇，加瓜和水燜至熟透。",
      "平菇可換鮮香菇50克，切薄片後先炒後燜。"
    ),
    menu(
      "若白天要跑幾個地方，先把最遠一站排在早上，午間留在室內休息。",
      "室外炎熱時，穿透氣長褲和薄長袖，回程前換下汗濕上衣。",
      "玉米炒毛豆",
      "去殼毛豆80克、甜玉米粒60克、胡蘿蔔40克、油5毫升",
      "毛豆和玉米先用沸水煮熟瀝乾。油鍋炒熟胡蘿蔔小丁，加入豆和玉米炒透。",
      "毛豆可換熟豌豆仁80克，瀝乾同炒。"
    ),
  ],
  大暑: [
    menu(
      "遇熱浪就取消午間戶外運動。傍晚仍熱，留在涼爽室內。",
      "酷熱天選寬鬆透氣衣褲，少背厚重背包，外出帶遮陽傘。",
      "番茄豆腐湯",
      "番茄150克、嫩豆腐100克、蔥3克、水300毫升",
      "番茄切小塊加水煮出汁。放入豆腐丁，小火煮約五分鐘至熱透，撒蔥花再煮滾。",
      "番茄可換冬瓜150克，去皮切薄片，煮軟再放豆腐。"
    ),
    menu(
      "先查夜間氣溫，睡前讓臥室保持涼爽安靜。工作訊息留到明早。",
      "若夜裡仍熱，換寬鬆薄睡衣。白天外出穿淺色長袖、戴闊邊帽。",
      "節瓜薑絲湯",
      "節瓜150克、鮮香菇40克、薑3克、水300毫升",
      "節瓜削皮切片，香菇切薄片。水滾放薑絲和菇，煮熟後加入瓜片煮軟。",
      "節瓜可換去皮冬瓜150克，切薄片後放入煮透。"
    ),
  ],
  立秋: [
    menu(
      "若暑氣未退，採買放在清晨或傍晚，午間留在陰涼處。",
      "午後仍熱，穿透氣上衣配薄長褲，別急著換厚秋裝。",
      "香煎南瓜豆腐",
      "南瓜100克、硬豆腐90克、油5毫升、水40毫升",
      "南瓜去皮切薄片，豆腐切片。油鍋煎黃豆腐，放南瓜加水燜至軟熟。",
      "南瓜可換番薯100克，切薄片後燜至能用筷子穿透。"
    ),
    menu(
      "出門辦事前看午後天氣。若有雷雨，午飯後的會面改到室內。",
      "天熱又常進出冷氣房，穿短袖，另帶一件容易披脫的薄外套。",
      "甜椒炒杏鮑菇",
      "杏鮑菇100克、甜椒70克、蒜3克、油5毫升",
      "菇切薄片，甜椒切條。油鍋炒香蒜末，加菇片炒軟，再下甜椒翻炒至熟。",
      "甜椒可換西葫蘆80克，切片後與菇同炒至熟。"
    ),
  ],
  處暑: [
    menu(
      "下班前用五分鐘寫好明早第一件事。晚飯後關掉工作通知。",
      "若白天熱、夜裡涼，穿輕薄短袖，晚歸再加一件長袖襯衫。",
      "冬瓜鮮菇湯",
      "冬瓜150克、平菇60克、蔥3克、水320毫升",
      "冬瓜去皮去籽切薄片，平菇撕小朵。一同加水煮至菇熟瓜透，撒蔥再煮滾。",
      "冬瓜可換節瓜150克，去皮切片後同煮。"
    ),
    menu(
      "晚飯前若外面仍悶熱，在室內休息。睡前先檢查寢具是否乾爽。",
      "陣雨後若有涼風，先換掉濕上衣，再穿一件輕薄風衣。",
      "絲瓜玉米湯",
      "絲瓜130克、甜玉米粒60克、薑2克、水300毫升",
      "玉米和薑片加水煮熟。絲瓜去皮切滾刀塊，放入湯中煮至軟熟。",
      "玉米可換胡蘿蔔50克，切小丁先煮到軟。"
    ),
  ],
  白露: [
    menu(
      "睡前摸一摸床單是否乾爽。清晨覺得涼，就把散步移到早餐後。",
      "早上有涼意，短袖外搭薄針織衫。日頭出來後按體感減衣。",
      "蒜香西蘭花",
      "西蘭花140克、胡蘿蔔40克、蒜4克、油5毫升",
      "西蘭花切小朵，胡蘿蔔切薄片，兩者用沸水煮熟瀝乾。油鍋炒香蒜末，加入拌炒。",
      "西蘭花可換白花椰菜140克，煮熟再炒。"
    ),
    menu(
      "傍晚離開辦公桌前，先把明天的資料收好。晚上固定時間關燈。",
      "晨間草地濕，穿包腳防滑鞋。若襪子沾濕，到室內就換乾的。",
      "芝麻蒸茄子",
      "茄子170克、熟芝麻5克、醋5毫升、芝麻油3毫升",
      "茄子切長條，水滾後蒸約十二分鐘至軟。拌醋和芝麻油，撒上熟芝麻。",
      "不吃芝麻，改用橄欖油3毫升拌醋，省去芝麻粒。"
    ),
  ],
  秋分: [
    menu(
      "午飯後若天氣溫和，選有樹蔭的平路走一小圈，回來再開會。",
      "晴朗乾爽時選長袖棉衫，陽光強就戴遮陽帽，入夜再加薄外套。",
      "蓮藕花生湯",
      "蓮藕120克、無鹽熟花生仁30克、薑2克、水350毫升",
      "蓮藕去皮切薄片。放入薑片和熟花生，加水煮滾，蓋鍋小火煮約二十分鐘至藕片軟熟。",
      "不吃花生，可換甜玉米粒50克，一起煮熟。"
    ),
    menu(
      "早上先約好晚餐時間。晚歸時，把能延後的家務留到翌日。",
      "日夜溫差大時，穿長褲和薄長袖，出門帶件擋風外套。",
      "南瓜番茄湯",
      "南瓜120克、番茄100克、洋蔥20克、水300毫升",
      "南瓜去皮切丁，洋蔥切絲，加水煮至南瓜鬆軟。放入番茄塊煮出汁，壓碎少許南瓜。",
      "南瓜可換胡蘿蔔100克，切薄片先煮軟。"
    ),
  ],
  寒露: [
    menu(
      "早起先看氣溫。若風大，上午改在室內活動，午間轉暖再出門。",
      "清晨風涼，長袖外加防風夾克。走暖後先拉開拉鏈透氣。",
      "栗子燜南瓜",
      "去殼熟栗子50克、南瓜120克、薑3克、油5毫升、水80毫升",
      "南瓜去皮切塊。油鍋炒香薑片，下南瓜加水燜到半軟，再加熟栗子燜透。",
      "栗子可換熟鷹嘴豆50克，最後放入燜透。"
    ),
    menu(
      "若早上要搭車，前晚把紙巾和外套放在一起，起床後先吃早餐。",
      "陰冷天候車，穿保暖背心和長褲，若風大再加有領外套。",
      "薑絲炒白菜",
      "大白菜160克、鮮香菇50克、薑4克、油5毫升、水30毫升",
      "白菜梗葉分切。油鍋炒香薑絲和菇片，加梗和水燜熟，最後下菜葉炒軟。",
      "大白菜可換娃娃菜160克，梗軟後再放葉。"
    ),
  ],
  霜降: [
    menu(
      "若清早路面結霜，把散步移到午飯後。路仍滑就留在室內。",
      "有霜時穿鞋底防滑的短靴和保暖襪，外套選方便活動的長度。",
      "白蘿蔔豆腐湯",
      "白蘿蔔130克、硬豆腐80克、薑3克、水350毫升",
      "蘿蔔去皮切細絲，與薑片加水煮至透亮。放入豆腐塊，再煮到中心熱透。",
      "白蘿蔔可換大白菜130克，先煮軟菜梗，再放菜葉煮熟。"
    ),
    menu(
      "若日落時間提前，下午先辦完外務，晚飯後在家整理明天的行程。",
      "傍晚若氣溫驟降，穿保暖內層和防風外衣，圍巾收進領口。",
      "洋蔥馬鈴薯湯",
      "洋蔥60克、馬鈴薯100克、油5毫升、水300毫升",
      "油鍋小火炒軟洋蔥絲。放去皮馬鈴薯丁加水煮滾，小火煮約十五分鐘至軟，再壓碎一半。",
      "馬鈴薯可換去皮南瓜100克，切丁煮到能壓成泥。"
    ),
  ],
  立冬: [
    menu(
      "寒潮來前，上午先查車次。若要久候，提早找一處室內等候。",
      "乾冷有風時，貼身衣外穿抓絨衫，加防風外套，戴好手套。",
      "蒜苗炒豆乾",
      "蒜苗80克、原味豆乾90克、胡蘿蔔30克、油5毫升、水30毫升",
      "豆乾切條，胡蘿蔔切絲。油鍋先炒胡蘿蔔絲和豆乾，加蒜苗段和水燜炒至熟透。",
      "蒜苗可換芹菜80克，去筋切段炒熟。"
    ),
    menu(
      "早起先在室內活動幾分鐘。若有冷風，外出採買改到中午。",
      "氣溫低又潮濕，穿乾爽內層、保暖中層和能擋雨的外套。",
      "香菇蒸豆腐",
      "嫩豆腐130克、鮮香菇60克、薑3克、芝麻油3毫升",
      "豆腐切片鋪盤，蓋上薄菇片和薑絲。水滾後蒸約十五分鐘至熟透，淋芝麻油。",
      "香菇可換平菇60克，撕成小朵後同蒸至熟。"
    ),
  ],
  小雪: [
    menu(
      "天黑前買齊晚餐食材。若路面濕滑，晚飯後改在室內走動。",
      "遇雨夾雪，穿防水外衣和防滑鞋，回家先脫掉濕衣襪。",
      "白菜粉絲湯",
      "大白菜130克、乾粉絲25克、鮮香菇40克、水400毫升",
      "粉絲依包裝泡軟。水滾下菇片和菜梗煮熟，放菜葉和粉絲，煮到粉絲軟透。",
      "粉絲可換嫩豆腐80克，切小塊煮透。"
    ),
    menu(
      "睡前查看明早路況。若要改搭公共交通，預先留好轉車時間。",
      "下雪時戴保暖帽和手套，鞋選有深紋的防滑底，褲腳收好。",
      "番薯栗子湯",
      "番薯120克、去殼熟栗子40克、薑2克、水350毫升",
      "番薯去皮切小塊，與薑片加水煮到半軟。下熟栗子，小火煮約八分鐘至番薯鬆軟。",
      "熟栗子可換去籽紅棗2顆，剖半後同煮。"
    ),
  ],
  大雪: [
    menu(
      "每做完一段久坐的工作，若活動方便，就在室內平地慢走一會。",
      "若寒風強，穿防風外套、保暖長褲，戴能蓋住耳朵的帽子。",
      "菜心燴雙菇",
      "菜心100克、鮮香菇40克、平菇50克、油5毫升、水50毫升",
      "油鍋炒香菇片和撕小朵的平菇。加菜梗和水燜至菇熟，再放葉炒熟。",
      "平菇可換杏鮑菇50克，切薄片後一起燜透。"
    ),
    menu(
      "若降雪影響通勤，前晚備好早餐食材，起床後先看道路消息。",
      "風雪天穿防水外套和保暖靴，鞋襪若濕，進屋先換乾的。",
      "胡蘿蔔燜蓮藕",
      "胡蘿蔔80克、蓮藕100克、薑3克、油5毫升、水100毫升",
      "胡蘿蔔和藕去皮切薄片。油鍋炒香薑片，倒入兩種薄片拌勻，加水蓋鍋燜約八分鐘至軟熟。",
      "蓮藕可換白蘿蔔100克，切片後同燜。"
    ),
  ],
  冬至: [
    menu(
      "若晚上有聚餐，中午先分好備菜和收拾的人手，預先說好散席時間。",
      "晚歸若有寒風，穿有領防風外套，出門前先戴好圍巾和手套。",
      "玉米蓮藕湯",
      "蓮藕100克、甜玉米粒70克、胡蘿蔔50克、水400毫升",
      "藕和胡蘿蔔去皮切薄片，加水蓋鍋煮至軟。下玉米粒再煮熟，壓碎幾粒提味。",
      "蓮藕可換白蘿蔔100克，先煮至軟透。"
    ),
    menu(
      "若要赴家宴，下午先約好回程車。回家只做必要收拾，照常休息。",
      "天冷又常進出有暖氣的地方，穿開襟毛衣配大衣，進屋後先脫外層。",
      "番茄白菜蛋湯",
      "番茄100克、大白菜80克、雞蛋1個、水320毫升",
      "番茄切塊與菜梗加水煮軟。放菜葉煮熟，淋入打散的蛋，待湯再滾、蛋花全熟。",
      "雞蛋可換硬豆腐80克，切丁與菜梗一起煮透。"
    ),
  ],
  小寒: [
    menu(
      "清早若有凍雨，非必要外出改到路況穩定後，先在室內做家務。",
      "冷雨天套防水外衣，鞋內墊乾爽鞋墊，隨身備一雙厚襪。",
      "薑蔥煎豆腐",
      "硬豆腐140克、蔥10克、薑4克、油5毫升、水30毫升",
      "豆腐切厚片，用油煎至兩面金黃。加薑絲、蔥段和水，燜到中心熱透。",
      "可用原味豆乾100克切片代替，煎香後燜透。"
    ),
    menu(
      "若要清早出門，前晚把保暖衣物放在床邊，起床後留足更衣時間。",
      "風大又濕冷，穿防風防水外衣，內搭乾爽長袖和保暖背心。",
      "香蔥蒸蛋",
      "雞蛋1個、溫水75毫升、蔥3克、芝麻油2毫升",
      "雞蛋加溫水打勻，撒蔥花。碗上蓋碟，水滾後小火蒸約十二分鐘，中心完全凝固再淋油。",
      "不吃蛋可改蒸嫩豆腐120克，不加水，蒸至中心熱透。"
    ),
  ],
  大寒: [
    menu(
      "晚飯後把明早要辦的事列在紙上。睡前半小時關螢幕，明早照常起床。",
      "遇強冷空氣，保暖內衣外加毛衣和防風大衣，帽子護住耳朵。",
      "南瓜小米湯",
      "南瓜100克、小米20克、薑2克、水400毫升",
      "小米淘淨，與薑片加水煮滾，轉小火煮十五分鐘。放南瓜小丁，續煮至米爛瓜軟。",
      "南瓜可換番薯100克，去皮切小丁煮軟。"
    ),
    menu(
      "若正忙著年節前收尾，傍晚先定停工時間。睡前把明日採買清單寫好。",
      "嚴寒時戴帽、圍巾和手套。入暖房後按體感脫掉厚外套。",
      "白蘿蔔香菇湯",
      "白蘿蔔120克、鮮香菇50克、薑3克、水350毫升",
      "蘿蔔去皮切薄片，與薑片加水煮至透亮。放入香菇片，蓋鍋小火煮約八分鐘至熟透。",
      "白蘿蔔可換娃娃菜120克，菜梗先煮，菜葉最後下。"
    ),
  ],
} as const;
const aliases: Record<string, keyof typeof meals> = {
  惊蛰: "驚蟄",
  谷雨: "穀雨",
  小满: "小滿",
  芒种: "芒種",
  处暑: "處暑",
};
type Profile = WeeklyPlan["kitchen"];
type Style = WeeklyAnswers["menuStyle"];
const palettes = [
  /菜心|蘆筍|菠菜|豌豆|絲瓜|毛豆|菜苗|西蘭花|蒜苗|空心菜|西葫蘆/,
  /番茄|甜椒|彩椒|胡蘿蔔/,
  /南瓜|玉米|栗子|番薯|小米|馬鈴薯/,
  /豆腐|白菜|白蘿蔔|蓮藕|冬瓜|洋蔥|白豆/,
  /菇|木耳|芝麻|茄子/,
];
export function menuReason(profile: Profile, style: Style) {
  if (profile?.youth)
    return "由家長按年齡、實際進食能力和飲食限制核對食材。節氣只用來安排輪換。";
  const choice =
    style === "plant"
      ? "優先選蔬食，不選魚蝦、肉或蛋。"
      : style === "quick"
        ? "優先選步驟較少的菜式。"
        : style === "steam"
          ? "優先蒸煮燜燉。"
          : "";
  if (!profile || style === "seasonal") return choice + "按時令輪換菜湯。";
  if (profile.cycles?.length)
    return (
      choice +
      "按大運、流年和節氣選主料、搭配食材與衣色。補、洩、制只指傳統五行取象，不代表療效，忌口優先。"
    );
  const colors = ["青綠", "紅", "黃", "白", "深"];
  return (
    choice +
    "日干配" +
    colors[profile.tone] +
    "色食材，月令作輔。配色只取民俗意象，主菜與配菜都可以按喜好調整。"
  );
}
export function seasonKitchen(
  termName: string,
  occurrence: 0 | 1,
  profile?: Profile,
  style?: Style,
  preferences?: MenuTaste | MenuProfile
) {
  const taste =
    typeof preferences === "string" ? preferences : preferences?.taste;
  const likes =
    typeof preferences === "object" &&
    (preferences.foods ||
      preferences.fish ||
      preferences.beef ||
      preferences.mushroom ||
      preferences.cantonese)
      ? preferences
      : undefined;
  if (!Object.hasOwn(meals, termName) && !Object.hasOwn(aliases, termName))
    throw Error("找不到該節氣的生活安排");
  if (occurrence !== 0 && occurrence !== 1) throw Error("節氣年份超出本冊範圍");
  const name = aliases[termName] ?? (termName as keyof typeof meals);
  const pair = meals[name],
    base = pair[occurrence];
  const cycle = profile?.cycles?.find(
    c => (aliases[c.term] ?? c.term) === name && c.year === occurrence
  );
  if (profile?.cycles?.length && !cycle && style !== "seasonal")
    throw Error("缺少本節氣的食衣安排");
  if (profile?.youth) {
    if (profile.age === undefined || profile.age >= 18)
      throw Error("家庭食譜缺少簽發年齡");
    return youthKitchen(
      name,
      occurrence,
      profile.age,
      cycle?.main ?? profile.tone,
      style,
      likes || undefined
    );
  }
  if (cycle && profile && style !== "seasonal") {
    // 依交节顺序挑选，单独查询任一天和整册排印得到同一份菜谱。
    const seen = new Set<string>();
    for (const item of profile?.cycles ?? []) {
      const key = aliases[item.term] ?? (item.term as keyof typeof meals);
      const slot = Object.keys(meals).indexOf(key);
      if (slot < 0) throw Error("節氣名稱不符");
      let offset = 0;
      let meal = matchedMeal(
        meals[key][item.year],
        item,
        slot,
        style,
        offset,
        taste,
        profile.tone,
        profile.accent,
        likes
      );
      while (seen.has(meal.dish) && offset < 35) {
        meal = matchedMeal(
          meals[key][item.year],
          item,
          slot,
          style,
          ++offset,
          taste,
          profile.tone,
          profile.accent,
          likes
        );
      }
      if (item === cycle) return meal;
      seen.add(meal.dish);
    }
    throw Error("缺少本節氣的食衣安排");
  }
  // 未提供命盘、用户主动只看时令或旧订单没有岁运数据，沿用原有选择。
  const score = (k: typeof base) => {
    const color =
      profile && style !== "seasonal"
        ? 2 * Number(palettes[profile.tone].test(k.dish)) +
          Number(palettes[profile.accent].test(k.dish))
        : 0;
    if (style === "quick") return color - 4 * k.method.split(/[。；，]/).length;
    if (style === "steam")
      return (
        color +
        4 * Number(/蒸|燜|煮|燉/.test(k.method) && !/煎|炒/.test(k.method))
      );
    return color;
  };
  const first = score(pair[1]) > score(pair[0]) ? 1 : 0;
  let chosen = pair[occurrence ? 1 - first : first];
  if (style === "plant" && /蛋/.test(chosen.ingredients)) {
    const other = pair.find(k => !k.ingredients.includes("蛋"));
    if (!other) throw Error("没有符合偏好的食谱");
    chosen = other;
  }
  const selected = {
    ...chosen,
    clothing: base.clothing,
    routine: base.routine,
  };
  if (likes) {
    const dish = cantoneseKitchen({
      term: name,
      year: occurrence,
      main: -1,
      partner: -1,
      use: "平",
      basis: "按" + name + "時令選材。",
      profile: likes,
      style,
    });
    if (dish) return { ...selected, ...dish };
  }
  if (taste) {
    const extra = seasoning[taste];
    selected.reason = name + "選" + selected.dish + "，" + extra.note;
    if (
      !selected.ingredients.includes(extra.name) &&
      !selected.method.includes(extra.name)
    ) {
      selected.ingredients += "、" + extra.name + extra.qty;
      selected.method +=
        taste === "酸香" || taste === "清淡"
          ? "起鍋前拌入" + extra.name + "。"
          : "起鍋前放入" + extra.name + "加熱至熟。";
    }
  }
  // 旧订单保留原配菜；仅选时令或快手时不另加一道。
  if (!profile || style === "seasonal" || style === "quick") return selected;
  const slot = Object.keys(meals).indexOf(name);
  if (slot % 2 !== (profile.accent + occurrence) % 2) return selected;
  const vegetables = [
    [
      ["小白菜", "切段焯熟瀝乾"],
      ["豌豆苗", "焯熟瀝乾"],
      ["蘆筍", "去老根蒸熟"],
      ["菜心", "切段焯熟"],
      ["菠菜", "焯熟瀝乾"],
      ["胡蘿蔔", "切條蒸軟"],
    ],
    [
      ["番茄", "切塊燜熟"],
      ["絲瓜", "去皮切片蒸熟"],
      ["紅甜椒", "去籽切條蒸熟"],
      ["冬瓜", "去皮切片煮軟"],
      ["西葫蘆", "切片蒸熟"],
      ["空心菜", "切段焯熟"],
    ],
    [
      ["山藥", "去皮切片蒸熟"],
      ["蓮藕", "去皮切片煮熟"],
      ["鮮香菇", "去蒂切片蒸熟"],
      ["南瓜", "去皮切塊蒸軟"],
      ["西蘭花", "切朵焯熟"],
      ["茄子", "切條蒸熟"],
    ],
    [
      ["白蘿蔔", "去皮切片煮軟"],
      ["大白菜", "切段燜熟"],
      ["番薯", "去皮切片蒸熟"],
      ["芥藍", "去粗梗焯熟"],
      ["杏鮑菇", "切片蒸熟"],
      ["娃娃菜", "切段蒸熟"],
    ],
  ];
  const options = vegetables[Math.floor(slot / 6)];
  const [side, how] = options[(slot + profile.tone + profile.accent) % 6];
  if (chosen.ingredients.includes(side) || chosen.alternative.includes(side))
    return selected;
  return {
    ...selected,
    ingredients: selected.ingredients + "；另配" + side + "40克",
    method: selected.method + side + how + "，另碟佐餐。",
  };
}

// 食材按可见颜色分组，仅用于民俗取象。分量为一人一道，熟豆按煮熟沥干后的重量计。
type Cycle = NonNullable<NonNullable<Profile>["cycles"]>[number] & {
  basis?: string;
};
const wardrobe = ["松綠", "磚紅", "米黃", "象牙白", "墨黑"];
const vegetables = [
  [
    "菜心",
    "豌豆苗",
    "蘆筍",
    "青梗菜",
    "絲瓜",
    "西葫蘆",
    "西蘭花",
    "豌豆尖",
    "菠菜",
    "芥藍",
    "小白菜",
    "青江菜",
  ],
  [
    "番茄",
    "紅甜椒",
    "紅莧菜",
    "紅蘿蔔",
    "紅番茄",
    "紅椒",
    "番茄",
    "紅甜椒",
    "紅蘿蔔",
    "紅菜頭",
    "紅椒",
    "番茄",
  ],
  [
    "黃甜椒",
    "黃肉薯",
    "黃櫛瓜",
    "南瓜",
    "甜玉米粒",
    "黃櫛瓜",
    "南瓜",
    "黃肉番薯",
    "金瓜",
    "黃薯",
    "南瓜",
    "黃肉番薯",
  ],
  [
    "娃娃菜",
    "白蘿蔔",
    "白花椰菜",
    "山藥",
    "冬瓜",
    "白玉菇",
    "蓮藕",
    "白蘿蔔",
    "白菜",
    "白花椰菜",
    "娃娃菜",
    "山藥",
  ],
  [
    "鮮黑木耳",
    "鮮香菇",
    "鮮黑木耳",
    "紫茄",
    "鮮香菇",
    "紫茄",
    "鮮黑木耳",
    "鮮香菇",
    "紫茄",
    "鮮黑木耳",
    "鮮香菇",
    "鮮黑木耳",
  ],
];
const accents = [
  ["毛豆仁", "豌豆仁", "青椒", "萵筍", "青花菜", "青豆仁"],
  ["紅甜椒", "熟紅腰豆", "番茄", "紅蘿蔔", "紅椒", "紅菜頭"],
  ["甜玉米粒", "熟鷹嘴豆", "栗子仁", "黃甜椒", "南瓜", "黃肉番薯"],
  ["豆腐", "蓮藕", "白玉菇", "山藥", "熟白豆", "白蘿蔔"],
  ["熟黑豆", "鮮黑木耳", "鮮香菇", "紫茄", "鮮舞菇", "鮮鴻喜菇"],
];
const seasoning = {
  清淡: { name: "蔥花", qty: "2克", note: "少量蔥花，留住原味。" },
  薑香: { name: "薑絲", qty: "3克", note: "薑絲添辛香。" },
  蒜香: { name: "蒜末", qty: "3克", note: "蒜末提香。" },
  酸香: { name: "米醋", qty: "3毫升", note: "起鍋點醋取微酸。" },
  微辣: { name: "辣椒碎", qty: "1克", note: "少許椒碎帶微辣。" },
} as const;
function matchedMeal(
  base: ReturnType<typeof menu>,
  c: Cycle,
  slot: number,
  style: Style,
  offset: number,
  taste: MenuTaste | undefined,
  tone: number,
  accent: number,
  likes?: MenuProfile
) {
  const month = Math.floor(slot / 2),
    soup = slot % 2 === 1;
  const name = Object.keys(meals)[slot];
  const pairing =
    offset === 0 ? seasonalPair(name, c.use, c.main, c.partner) : undefined;
  const i = month + 3 * c.year + (soup ? 3 : 0);
  // 选菜要看当季质地、做法和取用；同一节气的单独查询不依赖上次访问。
  const mains = Array.from(new Set(vegetables[c.main]));
  const summer = slot >= 6 && slot < 12;
  const winter = slot >= 18;
  const rank = (v: string) => {
    const tender = /瓜|豆腐|菜心|菜苗|豌豆苗|小白菜|菠菜|青江菜|番茄/.test(v);
    const firm = /薯|南瓜|蘿蔔|蓮藕|山藥|金瓜/.test(v);
    const fragrant = /菇|芥藍|蘆筍|木耳/.test(v);
    return (
      Number(
        (summer && tender) ||
          (winter && firm) ||
          (slot < 6 && /菜心|蘆筍|豌豆苗/.test(v)) ||
          (slot >= 12 && slot < 18 && fragrant)
      ) *
        3 +
      Number(
        (soup && (fragrant || firm)) ||
          (style === "quick" && tender) ||
          (style === "steam" && firm)
      ) *
        2 +
      Number(
        (c.use === "制" && tender) ||
          (c.use === "補" && fragrant) ||
          (c.use === "洩" && firm)
      ) +
      Number(
        (taste === "清淡" && fragrant) ||
          (taste === "蒜香" && tender) ||
          (taste === "微辣" && firm) ||
          (taste === "酸香" && /藕|木耳|瓜/.test(v))
      )
    );
  };
  mains.sort((a, b) => rank(b) - rank(a));
  const main =
    pairing?.[0] ?? mains[(c.year + Math.floor(offset / 6)) % mains.length];
  const pool = accents[c.partner];
  const sameFood = (x: string, y: string) =>
    x.includes(y) ||
    y.includes(x) ||
    (/^黃(?:肉)?(?:番)?薯$/.test(x) && /^黃(?:肉)?(?:番)?薯$/.test(y)) ||
    (/茄$/.test(x) && /茄$/.test(y)) ||
    (/椒$/.test(x) && /椒$/.test(y)) ||
    (/花椰菜|青花菜|西蘭花/.test(x) && /花椰菜|青花菜|西蘭花/.test(y));
  const start = (i + offset) % pool.length;
  const side =
    pairing?.[1] ??
    pool
      .slice(start)
      .concat(pool.slice(0, start))
      .find(x => !sameFood(x, main))!;
  const preferred =
    taste ??
    (c.main === 0 && !soup
      ? "酸香"
      : winter
        ? "薑香"
        : summer || soup
          ? "清淡"
          : "蒜香");
  const { name: flavor, qty, note } = seasoning[preferred];
  const finishFlavor = preferred === "酸香" || preferred === "清淡";
  const cut = (x: string) =>
    /花椰菜|西蘭花|青花菜/.test(x)
      ? "切小朵"
      : /豆仁|熟.*豆|玉米|栗子|黑米/.test(x)
        ? ""
        : /蘆筍|萵筍/.test(x)
          ? "切斜片"
          : /菜$|菜心|苗|芥藍|尖|莧/.test(x)
            ? "切段"
            : /木耳/.test(x)
              ? "撕小朵"
              : /菇/.test(x)
                ? "去蒂切片"
                : /薯|瓜|蘿蔔|山藥|蓮藕|菜頭/.test(x)
                  ? "去皮切薄片"
                  : "切小塊";
  const prep = [main, side]
    .map(x => (cut(x) ? x + cut(x) : ""))
    .filter(Boolean)
    .join("，");
  const finish = prep ? prep + "。" : "";
  const soft = (x: string) =>
    /菜心|菠菜|青江菜|小白菜|豌豆苗|豌豆尖|紅莧菜|青梗菜/.test(x);
  const firm = (x: string) =>
    /栗子|薯|南瓜|金瓜|蘿蔔|蓮藕|山藥|菜頭|毛豆仁|豌豆仁/.test(x)
      ? 2
      : soft(x) || x.startsWith("熟")
        ? 0
        : 1;
  const first =
      firm(side) > firm(main) || (soft(main) && side.startsWith("熟"))
        ? side
        : main,
    last = first === main ? side : main;
  const steam =
    style === "steam" ||
    (style !== "quick" &&
      (pairing ? pairing[2] === "蒸" : i % 3 === 0 && !soft(main)));
  const quick = style === "quick";
  const kind = soup
    ? "湯"
    : steam
      ? "蒸"
      : quick
        ? "快炒"
        : (pairing?.[2] ?? (firm(main) === 2 ? "燜" : "炒"));
  const title = (s: string) =>
    s
      .replace(/^熟|^鮮/, "")
      .replace("仁", "")
      .replace("白花椰菜", "花椰菜");
  const dish = soup
    ? title(main) + title(side) + kind
    : kind === "蒸"
      ? title(side) + "蒸" + title(main)
      : title(main) + kind + title(side);
  const broth = soup ? 350 : steam ? 0 : kind === "燜" ? 80 : 30;
  const amount = c.main === 4 || /熟|豆仁|栗子/.test(main) ? 70 : 110;
  const ingredients =
    main +
    amount +
    "克、" +
    side +
    "50克、" +
    flavor +
    qty +
    (broth ? "、水" + broth + "毫升" : "") +
    (soup || steam ? "" : "、油5毫升");
  const firstStep = (finishFlavor ? "" : flavor + "和") + first;
  const method = soup
    ? "水滾下" +
      firstStep +
      (first.startsWith("熟") ? "，煮三分鐘，放" : "，煮至近熟，放") +
      last +
      "煮透。"
    : steam
      ? firstStep + "鋪盤，水滾蒸至近熟，加" + last + "蒸透。"
      : kind === "燜"
        ? "用油炒" + firstStep + "，加水燜至近熟，放" + last + "燜透。"
        : "油熱炒" + firstStep + "，加水炒至近熟，放" + last + "炒透。";
  const ending = finishFlavor ? "起鍋拌入" + flavor + "。" : "";
  const steps =
    pairing && kind === pairing[2]
      ? pairing[4].replace("＊", finishFlavor ? "" : flavor + "、")
      : finish + method;
  const replacement = pool
    .slice((i + 2) % 6)
    .concat(pool.slice(0, (i + 2) % 6))
    .find(x => !sameFood(side, x) && !sameFood(main, x))!;
  const clothes = ({ main, partner }: Pick<Cycle, "main" | "partner">) =>
    wardrobe[main] + (main === partner ? "" : "配" + wardrobe[partner]);
  const switchAt = c.change
    ? Number(c.change.date.slice(5, 7)) +
      "月" +
      Number(c.change.date.slice(-2)) +
      "日起"
    : "";
  const outfit = c.change
    ? clothes(c) + "，" + switchAt + "改" + clothes(c.change)
    : clothes(c);
  const garment = ["襯衫", "薄衫", "外套", "內搭"][Math.floor(slot / 6)];
  const cue = c.use === "平" ? "雙色搭配" : c.use + "木火土金水"[c.main];
  const color =
    c.use === "洩"
      ? "木火土金水"[c.main] + "洩" + "水木火土金"[c.main]
      : c.use === "制"
        ? "木火土金水"[c.main] + "制" + "土金水木火"[c.main]
        : cue;
  const change = c.change;
  const newMain = change && vegetables[change.main][month];
  const newSide =
    change && accents[change.partner].find(x => !sameFood(x, newMain!));
  const alt = change
    ? switchAt +
      "改用" +
      newMain +
      "100克配" +
      newSide +
      "50克，" +
      [newMain!, newSide!]
        .map(x => (cut(x) ? x + cut(x) + "，" : ""))
        .join("") +
      "加水300毫升煮透。"
    : side +
      "換" +
      replacement +
      "50克，" +
      (cut(replacement) ? cut(replacement) + "後" : "") +
      "煮熟。";
  const el = "木火土金水";
  const byUse =
    c.use === "平"
      ? name +
        "按月令取" +
        el[c.main] +
        (c.main === c.partner ? "，兩味同取一色" : "，配" + el[c.partner]) +
        (c.main === tone
          ? "，與日主同氣"
          : c.main === accent
            ? "，呼應出生月"
            : c.partner === (tone + 4) % 5
              ? "，取" + el[c.partner] + "生" + el[tone]
              : "")
      : c.use === "補"
        ? "此段扶" +
          el[c.main] +
          (c.partner === (c.main + 4) % 5
            ? "，取" + el[c.partner] + "生" + el[c.main]
            : "")
        : "此段取" + color;
  const why =
    pairing && style !== "steam" && style !== "quick"
      ? pairing[3]
      : soup
        ? "先煮較耐火的食材，讓湯底有味。"
        : steam
          ? "同盤蒸，留住原汁。"
          : quick
            ? "切小份，方便快炒。"
            : "先下較硬的食材，讓兩味同熟。";
  const basis =
    c.basis ||
    (c.use === "制" && tone === accent
      ? "日主與月令同屬" + el[tone] + "，"
      : "") +
      byUse +
      "。";
  const reason =
    basis +
    title(main) +
    "取" +
    el[c.main] +
    "，" +
    title(side) +
    "取" +
    el[c.partner] +
    "。" +
    why +
    note;
  const chosen =
    likes &&
    cantoneseKitchen({
      term: name,
      year: c.year,
      main: c.main,
      mainFood: main,
      sideFood: side,
      partner: c.partner,
      use: c.use,
      basis,
      profile: likes,
      style,
    });
  return {
    ...menu(
      base.routine,
      (c.use === "平" ? "" : color + " · ") +
        garment +
        "選" +
        outfit +
        "。" +
        base.clothing,
      dish,
      ingredients,
      steps + ending,
      alt
    ),
    reason,
    ...chosen,
    alternative: change ? alt : (chosen?.alternative ?? alt),
  };
}
