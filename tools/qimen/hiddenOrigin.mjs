// 只用原盘已有记录。不从寄后的宫号猜原位，旧盘缺记录时保持待核。
export function beforeHost(c) {
  if (c.chief !== 2 || c.gate !== 2 || !Array.isArray(c.flags)) return null;
  const raw = c.flags.find(x => x.startsWith("寄坤前"));
  if (!raw)
    return c.flags.includes("中五按寄坤处理") ? null : { chief: 2, gate: 2 };
  const pair = /^寄坤前值符在(中五|坤二)，值使在(中五|坤二)$/.exec(raw);
  if (!pair) return null;
  return {
    chief: pair[1] === "中五" ? 5 : 2,
    gate: pair[2] === "中五" ? 5 : 2,
    raw,
  };
}
export function hiddenOrigin(c) {
  if (c.chief !== 2 || c.gate !== 2) return "";
  const prefix = "值符、值使盘面同见坤二。";
  const origin = beforeHost(c);
  if (!origin) return prefix + "寄前原宫待核。";
  if (!origin.raw) return prefix + "原位均在坤二。";
  return (
    prefix +
    origin.raw +
    (origin.chief === origin.gate ? "，原本同宫。" : "，寄后才同宫。")
  );
}
