// 门随盘转，门迫按转后方位重判。空亡由起局时旬和方位决定。
export function doorPressure(n: number, door: string) {
  return ["", "生死", "伤杜", "开惊", "开惊", "", "景", "景", "伤杜", "休"][
    n
  ].includes(door);
}

export function marksAt(
  n: number,
  cell: { void: boolean; pressure: boolean },
  g?: string
) {
  const result: string[] = [];
  if (cell.void) result.push("空亡");
  if (cell.pressure) result.push("门迫");
  if (g && [3, 2, 8, 9, 4, 4]["戊己庚辛壬癸".indexOf(g)] === n)
    result.push("击刑");
  // 王氏第十讲 10:25–12:09、13:31–13:55，六仪论刑，三奇和值符甲论墓。
  // 同干不能既算击刑又算入墓。不同天干分别判断，保留同宫不同取用。
  else if (
    g &&
    ({ 甲: 2, 乙: 2, 丙: 6, 丁: 8 } as Record<string, number>)[g] === n
  )
    result.push("入墓");
  return result;
}

// 实务口径：天、地盘主干和寄干在同一宫同论，暗干不混入。
// 上下同字只计一次。刑墓仍归该干，不转写给同宫的其他干支。
export function palaceHarms(
  n: number,
  cell: { sky: string; ground: string; void: boolean; pressure: boolean },
  chief: number
) {
  const stems = new Set(cell.sky + cell.ground + (n === chief ? "甲" : ""));
  return Array.from(stems, stem =>
    marksAt(n, cell, stem).map(mark => ({ mark, stem }))
  ).flat();
}

export function palaceLabels(
  n: number,
  cell: Parameters<typeof palaceHarms>[1],
  chief: number
) {
  return Array.from(
    new Set(
      palaceHarms(n, cell, chief).map(({ mark, stem }) =>
        mark === "击刑" || mark === "入墓" ? stem + mark : mark
      )
    )
  );
}

// W09 ¶1013–1022、1457–1512。由本象转查受阻之处，辛的变革转犯错为实务原例。
const punishmentNotes: Record<string, string> = {
  戊: "戊主资金与信用，在震三宫击刑，涉及钱款时先查资金能否调动、承诺能否兑现。",
  己: "己主策划，在坤二宫击刑，先查计划是否杂乱、先后次序是否弄反。",
  庚: "庚有果断、阻隔之象，在艮八宫击刑，先查是否强行推进反而受阻。",
  辛: "辛主变革，在离九宫击刑，转看犯错。",
  壬: "壬主流动，在巽四宫击刑，先查流转在哪一步受阻。",
  癸: "癸有变动、约束之象，在巽四宫击刑，先查是否因限制而来回折腾。",
};

export function punishedStems(
  n: number,
  cell: Parameters<typeof palaceHarms>[1]
) {
  return Array.from(new Set(cell.sky + cell.ground)).filter(g =>
    marksAt(n, cell, g).includes("击刑")
  );
}

export function punishmentMeaning(
  n: number,
  cell: Parameters<typeof palaceHarms>[1]
) {
  return punishedStems(n, cell)
    .map(g => punishmentNotes[g])
    .join("");
}
