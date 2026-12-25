// 首购与每周问卷共用。只收集读者自愿选择的口味，过敏和忌口在独立问题中优先处理。
export const flavors = ["清淡", "姜香", "蒜香", "酸香", "微辣"] as const;
export const foods = [
  "鱼",
  "牛肉",
  "香菇",
  "鸡肉",
  "猪肉",
  "羊肉",
  "虾仁",
  "鸡蛋",
  "豆腐",
  "毛豆",
  "鹰嘴豆",
  "莲藕",
  "南瓜",
  "土豆",
  "玉米",
  "西兰花",
  "菠菜",
  "番茄",
  "胡萝卜",
  "木耳",
] as const;
export const cuisines = [
  "粤菜",
  "川菜",
  "湘菜",
  "鲁菜",
  "苏菜",
  "浙菜",
  "闽菜",
  "徽菜",
  "日式",
  "地中海",
] as const;
export const soups = ["粤式汤", "清汤", "浓汤", "酸汤", "菌菇汤"] as const;
export type MealFood = (typeof foods)[number];
export type MealCuisine = (typeof cuisines)[number];
export type MealSoup = (typeof soups)[number];
