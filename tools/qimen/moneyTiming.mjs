import { capitalAndSales } from "../../shared/bazi/yinBusiness.ts";

// W21 ¶560–573 与 W22 ¶948–961 为同文。材料没有给出分宫取期先后，
// 因此只在资金与生门指向同一原宫时对照冲填，不能倒推分宫就收不到款。
export function moneyTiming(c) {
  const skip = { eligible: false, n: null, analysis: [] };
  if (c?.purpose !== "question" || c.method !== "yinpan" || c.manual || !c.time)
    return skip;
  const n = c.locate("戊");
  const cash = c.cells[n];
  if (cash.door !== "生") return skip;

  const capital = cash.sky[0] === "戊" ? "天盘戊" : "天盘寄戊";
  const analysis = [
    `${capital}与生门同在${cash.name}宫。戊看周转资金，生门看交易机会。这里只按两者共用的原宫查填实与对宫${cash.void ? "冲实" : "冲动"}。`,
    "远事看流年、节月，近事看日、时辰。按所问事情的跨度选择，面测或遥测不决定远近（W21 ¶560–573、W22 ¶948–961，同文）。",
    "候选时段只提示资金可能有动静。对方答复、承诺付款和实际到账要分开核实，以收款记录为准。",
  ];
  const { limitation } = capitalAndSales(c);
  if (limitation) analysis.push(limitation + "仍按原宫查冲填。");
  if (cash.void)
    analysis.push(
      "资金宫逢空，先核对未结款项。即便遇到冲实，也不能认定款项已经到账。"
    );
  if (cash.horse && cash.void)
    analysis.push(
      "资金宫同时临马星和空亡。马星有快象，空亡有迟象，不能据此折算到账天数（W02 ¶42、W21 ¶84）。"
    );
  else if (cash.horse)
    analysis.push(
      "资金宫临马星，有消息来得快的意思。仍按所问跨度查冲填，不把它换算成到账天数（W02 ¶42）。"
    );
  else if (cash.void)
    analysis.push("空亡有迟象，转宫步数不能换算成逾期天数（W21 ¶84）。");
  // W21 ¶1591–1597、1645–1654 另有调理前提，未记录其后确切到账日。
  if (
    n === 2 &&
    cash.god === "值符" &&
    cash.sky[0] === "戊" &&
    cash.ground[0] === "丙"
  )
    analysis.push(
      "本宫临值符、戊加丙。原例谈的是处理环境后何时好转，未记录实际到账日期（W21 ¶1645–1654）。"
    );
  return { eligible: true, n, analysis };
}
