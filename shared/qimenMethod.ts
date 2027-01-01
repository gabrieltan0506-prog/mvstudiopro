// 老订单不写默认值，保持原始订单指纹。新建时未指定才按阴盘计算。
export const qimenMethods = ["yinpan", "zhirun", "chaibu"] as const;
export type QimenMethod = (typeof qimenMethods)[number];
export const qimenLabels: Record<QimenMethod, string> = {
  yinpan: "道家阴盘奇门",
  zhirun: "置闰法",
  chaibu: "拆补法",
};
