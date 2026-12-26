// 实务限方用于普通择吉的取用宫和现场试转的落点。东南休门原位布局另核。
export const allowedDirections = {
  休: [7, 6],
  生: [9, 7, 6],
  开: [1, 7, 8],
  景: [3, 4],
};

// 景门只在现场按事项复核，不进入择吉。
export function electionDirection(cell) {
  return (
    ["休", "生", "开"].includes(cell?.door) &&
    allowedDirections[cell.door].includes(cell.n)
  );
}
