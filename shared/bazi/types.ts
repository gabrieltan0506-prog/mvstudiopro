/**
 * 八字引擎公共类型（全部为可 JSON 序列化的纯数据）。
 */
import type { Branch, Element, HiddenStemRole, Stem, TenGod, YinYang } from "./constants";

/** 藏干详情 */
export interface HiddenStemDetail {
  stem: Stem;
  role: HiddenStemRole;
  element: Element;
  /** 相对日主的十神 */
  tenGod: TenGod;
}

/** 一柱的完整信息 */
export interface PillarDetail {
  stem: Stem;
  branch: Branch;
  /** 干支，如 “甲子” */
  ganzhi: string;
  /** 六十甲子序号（0 = 甲子） */
  index: number;
  /** 纳音 */
  nayin: string;
  stemElement: Element;
  stemYinYang: YinYang;
  /** 地支本气五行 */
  branchElement: Element;
  /** 天干十神；日柱为 “日主” */
  stemTenGod: TenGod | "日主";
  hiddenStems: HiddenStemDetail[];
}
