// 只展示原盘已有的寄宫记录，不能用寄后的宫号推定原宫。
export function hiddenOrigin(c) {
  if (c.chief !== 2 || c.gate !== 2) return "";
  const prefix = "值符、值使盘面同见坤二。";
  const raw = c.flags?.find(x => x.startsWith("寄坤前"));
  if (raw) {
    const pair = /^寄坤前值符在(中五|坤二)，值使在(中五|坤二)$/.exec(raw);
    if (pair)
      return (
        prefix + raw + (pair[1] === pair[2] ? "，原本同宫。" : "，寄后才同宫。")
      );
  } else if (Array.isArray(c.flags) && !c.flags.includes("中五按寄坤处理"))
    return prefix + "原位均在坤二。";
  return prefix + "寄前原宫待核。";
}
