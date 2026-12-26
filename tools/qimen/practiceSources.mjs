import { relation } from "./chart.mjs";

// 只补充当前问事的核实方法。人物、原宫、转宫及应期均沿用问事结果。
export function practiceSources(r, key) {
  const { c, roles, data, method } = r;
  if (method !== "yinpan" || c.method !== "yinpan") return [];
  const notes = [];
  const add = (id, reference, text) =>
    notes.push({ id, source: id[0] + "氏", reference, text });
  const { focus } = roles;
  const cell = focus.base;
  const self = data.target === "self";
  if (!self)
    add(
      "马1",
      "M-V26 33:32–34:14，M-V27 28:54–29:18",
      `这次代问${focus.label}，取${cell.name}宫。先核实当事人的情况，来问者自己的感受另记。`
    );
  if (roles.mode === "遥测")
    add(
      "周1",
      "Z-V14 17:19–18:28、19:24–19:48",
      `先确认是求测人起好盘发来，还是请人代起。本盘仍按${roles.client.pillar}定位来问者。`
    );
  if (key === "health") return notes;
  if (cell.void && ["job", "rank", "goods"].includes(key)) {
    const target = r.positions[0].cell;
    const stop = target.void;
    add(
      "周2",
      "Z-V15 06:41–07:49，Z-V11 01:04–01:57" +
        (stop ? "，Z-V15 37:13至卷末，Z-V11 00:00–00:19" : ""),
      `${focus.label}${focus.present ? "在场" : "不在场"}，${cell.name}宫空亡。先用原宫核对现况，问后续发展时再参看转宫。` +
        (stop ? `转到${target.name}宫仍空，至此停止，不再转宫。` : "")
    );
  }
  if (key === "goods") {
    if (data.competition)
      add(
        "周5",
        "Z-V30 00:00–01:09、01:56–02:19、03:16–03:39、04:01–04:47",
        "先各写一项能区分两家产品的特征。像区分变电站和维护业务，要分清设备、工序与服务，不能只看共同的时干。"
      );
    else if (data.trade === "single")
      add(
        "周5",
        "Z-V30 35:27–35:51",
        "先说清产品处在哪个环节。比如种植看生长，加工看离土后的工序，不能把死门直接读作经营失败。"
      );
  }
  if (key === "rank" && (cell.star === "心" || cell.god === "值符"))
    add(
      "马6",
      "M-V25 28:35–28:57",
      `${cell.name}宫见${cell.god === "值符" && cell.star === "心" ? "值符与天心，分开看职务和实际分工" : cell.god === "值符" ? "值符，先核正式职务" : "天心，先核谁在协调工作"}。任命写给谁、同事遇事找谁，可以分别核实。`
    );
  if (key === "space") {
    if (cell.god === "玄武")
      add(
        "周6",
        "W-R09 20:37–21:58、28:10–28:33",
        `${cell.name}宫见玄武。先分室外与室内，室外可查河道，室内可查水墨画，都要看现场是否真有。`
      );
    // 三段讲的是同一事物的不同特征。按盘面分别列出，不推断窗户实况。
    const windowChecks = [];
    if (cell.door === "杜")
      windowChecks.push(["M-V19 27:25 起", "杜门看遮挡，先查窗帘和堆物。"]);
    if (cell.god === "六合")
      windowChecks.push([
        "M-V21 06:36 附近",
        "六合看开合，直接核对窗扇是否合拢。",
      ]);
    if (cell.sky.includes("丙"))
      windowChecks.push([
        "M-V18 22:00–22:21",
        "丙看采光，在同一时段比较窗边进光量。",
      ]);
    if (windowChecks.length)
      add(
        "马3",
        windowChecks.map(([ref]) => ref).join("，"),
        cell.name +
          "宫若问窗户，" +
          windowChecks.map(([, line]) => line).join("") +
          "遮光不等于关窗。"
      );
  }
  // 求助是另问的情形，时干在原财运题中仍表示市场。回避同宫和需转宫的情况。
  if (
    key === "money" &&
    !data.loanMode &&
    !data.investment &&
    !data.repayment &&
    self &&
    focus.pillar === "日干" &&
    !cell.void &&
    !c.patterns.length
  ) {
    const hour = c.cells[c.locate(c.pillars[3][0])];
    const hint = {
      生我: "时干宫生日干宫，先问对方是否已主动提出帮助",
      比和: "两宫比和，可以先开口说清需要什么帮助",
      我生: "日干宫生时干宫，先估算自己还要花多少精力",
    }[relation(cell.n, hour.n)];
    if (hint && !hour.void)
      add(
        "马2",
        "M-V26 37:14–37:35，M-V27 00:00–00:20",
        `若另问周转求助，${hint}。是否到账仍以实际记录为准。`
      );
  }
  // 补充说明属于整张问盘，不随当前选中的应期对象切换。
  const empty = new Map();
  for (const p of data.timing ?? []) {
    if (p.topic !== key || !c.cells[p.n].void) continue;
    const names = empty.get(p.palace) ?? [];
    names.push(p.role.split("（")[0]);
    empty.set(p.palace, names);
  }
  if (empty.size)
    add(
      "周3",
      "Z-V12 09:08–09:54，Z-V11 02:23–02:47",
      `本盘中，${[...empty].map(([name, roles]) => roles.join("、") + "在" + name + "宫落空").join("，")}。查空宫的冲填时，先记有没有新消息，再核对事情是否发生、结果是否落实。三者可能在不同时间。`
    );
  // 代问、遥测、取用和应期可能同时出现，不能按条数截去末尾的原宫提示。
  return notes;
}
