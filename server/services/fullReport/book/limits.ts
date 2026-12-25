import { hideMenu, movementRestricted, type Preferences } from "../plans";

// 排版只需要兩個判斷結果。補充文字不進入頁面、圖表或版面量測紀錄。
export function bookLimits(answers: Preferences = {}) {
  return {
    limited: movementRestricted(answers),
    suppressed: hideMenu(answers),
  };
}
export type BookLimits = ReturnType<typeof bookLimits>;
