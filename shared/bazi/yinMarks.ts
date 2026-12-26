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

// 宫位取用需查天盘主干、寄干与值符甲。地支仅定位，刑墓归在对应的干上。
export function palaceHarms(
  n: number,
  cell: { sky: string; void: boolean; pressure: boolean },
  chief: number
) {
  return Array.from(cell.sky + (n === chief ? "甲" : ""), stem =>
    marksAt(n, cell, stem).map(mark => ({ mark, stem }))
  ).flat();
}

export function palaceLabels(
  n: number,
  cell: Parameters<typeof palaceHarms>[1],
  chief: number
) {
  return [
    ...new Set(
      palaceHarms(n, cell, chief).map(({ mark, stem }) =>
        mark === "击刑" || mark === "入墓" ? stem + mark : mark
      )
    ),
  ];
}
