import { oppositeReview } from "./opposite.mjs";
import { outerStems } from "../../shared/bazi/yinHidden.ts";
import { allowedDirections, restRestriction } from "./doorDirections.mjs";
import { doorPressure } from "../../shared/bazi/yinMarks.ts";
import { ring, relation } from "./chart.mjs";
import { boardEvidence, checkedQuestionChart, room } from "./election.mjs";

// 只在现场问事盘上试转。顺逆两条路径到达同一位置时只列一次。
// W03 ¶174、251–254、280–283，W05 ¶368–369。转后事生人及同宫例外按本次实务口径。
// 只取实务指定的十个门方。即使事生人或同宫，其余方位也不纳入。
// W02 ¶297、W39 ¶2517–2518。九天不限制普通择吉。
export const noSiteChoice =
  "不强行转宫。可另核拆法或补法，也可预选其他时间和局数。到现场开局后可另日布置，九天内跨遁仍用开局盘。";
const steps = [1, -1, 2, -2, 3, -3, 4];
// 外圈共八宫。保留内部有向偏移，用户侧统一读顺转宫数。
export const clockwise = delta => (delta + 8) % 8;
export const turnLabel = delta =>
  clockwise(delta) ? "顺转" + clockwise(delta) + "宫" : "原位";
function project(c, source, delta, focus) {
  const to = n => ring[(ring.indexOf(n) + delta + 8) % 8];
  const chief = to(c.chief);
  const cells = {};
  const rim = new Map(outerStems(c).map(({ n, text }) => [n, text]));
  for (const n of ring) {
    const dest = to(n);
    const place = c.cells[dest];
    const { door, star, god, sky, ground } = c.cells[n];
    // 宫名、方位、五行、旬空和驿马留在原方。天、地盘上的寄干各随所在宫。
    cells[dest] = room(
      {
        ...place,
        from: n,
        shiftedOuter: rim.get(n),
        door,
        star,
        god,
        sky,
        ground,
        pressure: doorPressure(dest, door),
      },
      { chief, head: c.head, pillars: c.pillars }
    );
  }
  const day = to(source.day),
    hour = to(source.hour);
  const affected = [...new Set([day, hour])];
  const concentrated = day === hour;
  // 坎一为天蓬、休门本位，离九为其对宫。星盘与门盘各自整圈同步。
  const patterns = [];
  for (const [field, symbol, label] of [
    ["star", "蓬", "星"],
    ["door", "休", "门"],
  ]) {
    if (cells[1][field] === symbol) patterns.push(label + "伏吟");
    if (cells[9][field] === symbol) patterns.push(label + "反吟");
  }
  const repeated = patterns.length > 0;
  const clear = affected.every(n => cells[n].harms.length === 0);
  const eligible = affected.every(n => !cells[n].blocks.length);
  const supports = concentrated || relation(day, hour) === "生我";
  const selected = focus === "day" ? day : hour;
  const inRange =
    allowedDirections[cells[selected].door]?.includes(selected) ?? false;
  return {
    delta,
    method: c.method,
    pillars: c.pillars,
    dun: c.dun,
    cells,
    chief,
    gate: to(c.gate),
    center: c.center,
    host: to(2),
    day,
    hour,
    affected,
    opposite: oppositeReview({ cells }, affected),
    clear,
    supports,
    inRange,
    patterns,
    repeated,
    pass: inRange && clear && eligible && supports && !repeated,
  };
}

// 《移星换斗法风水调理》例二。只复排这一次代问，不作为现场或自选局候选。
export function bidExampleBoards(c) {
  if (
    c?.time !== "2006-08-29T11:48" ||
    c.method !== "yinpan" ||
    c.manual ||
    c.purpose !== "question"
  )
    throw Error("仅核对竞标代问原例");
  c = checkedQuestionChart(c);
  const source = boardEvidence(c);
  if (c.dun !== "阴" || c.ju !== 4 || c.pillars.join("") !== "丙戌丙申庚寅壬午")
    throw Error("竞标代问原盘与教材不符");
  return [0, 6].map(delta => {
    const { cells, chief, gate, center, patterns } = project(
      c,
      source,
      delta,
      "day"
    );
    return { cells, chief, gate, center, patterns };
  });
}

// 确认项只针对本次盘和所问的事情，不能从格名表自动推定。
export function shiftReview(c, { onSite, favorable, focus = "hour" } = {}) {
  if (c?.method !== "yinpan") throw Error("移星换斗仅用于道家阴盘。");
  if (onSite !== true) throw Error("请先在实际使用的场所起问事盘。");
  // 现场问事盘和自选局都带起问时刻，生时盘不能靠勾选现场替代。
  if (c.purpose !== "question" || typeof c.time !== "string" || !c.time.trim())
    throw Error("请按现场起问时刻排局，不能直接用生时盘试转。");
  if (!["hour", "day"].includes(focus)) throw Error("请明确原用神宫。");
  // 现场原局和自选局均核本人及事情宫，不受普通择吉的单方规则与日期限制影响。
  c = checkedQuestionChart(c);
  const source = boardEvidence(c);
  const original = {
    ...source,
    host: 2,
    ...(c.manual === true && { manual: true }),
  };
  const n = source[focus],
    main = source.cells[n];
  const involved = [...new Set([source.day, source.hour])];
  const blockedRoom = involved
    .map(i => source.cells[i])
    .find(cell => cell.blocks.length);
  const blocked = source.exclusions.length
    ? "原局不符合取用条件。"
    : blockedRoom
      ? blockedRoom.direction +
        "见" +
        blockedRoom.blocks.join("、") +
        "，本次不取。"
      : involved.some(i =>
            ["腾蛇", "螣蛇", "騰蛇"].includes(source.cells[i].god)
          )
        ? "相关宫临腾蛇，本次不取。"
        : !Object.hasOwn(allowedDirections, main.door)
          ? "原用神宫未得休、生、开或可取的景门。"
          : main.sky.startsWith("庚")
            ? "用神宫天盘主干为庚，默认不荐。"
            : !main.harms.length
              ? "原用神宫未受阻，无须以此法转宫。"
              : "";
  const awaitingReview = !blocked && favorable !== true;
  const reason = awaitingReview
    ? "请先核实原用神宫的格局适合所问之事。"
    : blocked;
  const trials = reason ? [] : steps.map(d => project(c, source, d, focus));
  const choices = trials.filter(t => t.pass);
  return {
    original,
    focus,
    n,
    involved,
    awaitingReview,
    reason,
    trials,
    choices,
    // 七向均未通过，另按原位取回外圈暗干与对宫，只供核物，不计为第八个转向。
    unmoved:
      trials.length && !choices.length ? project(c, source, 0, focus) : null,
  };
}

// 日时同在休门的自选局，可按现场可放物的位置核对。只看空间，不改化解和择吉判定。
export function siteLayouts(c, { onSite, places = [], withLife = false } = {}) {
  if (onSite !== true) return null;
  return layoutOptions(c, { places, withLife });
}

// 预选和到场复核共用同一套方位条件。预选不代表已到场。
export function layoutOptions(c, { places, withLife }) {
  if (c?.method !== "yinpan" || c.purpose !== "question" || c.manual !== true)
    return null;
  // 生时复盘和已转出的布局图都不是现场起问的自选局。
  if (typeof c.time !== "string" || !c.time.trim()) return null;
  if (
    !Array.isArray(places) ||
    places.some(n => !ring.includes(n)) ||
    typeof withLife !== "boolean"
  )
    throw Error("请核对可摆放的方位和用门。");
  c = checkedQuestionChart(c);
  const source = boardEvidence(c);
  const home = source.cells[source.day];
  if (
    source.day !== source.hour ||
    source.exclusions.length ||
    home.door !== "休" ||
    !home.pass ||
    home.sky.startsWith("庚")
  )
    return null;
  const life = source.doors.find(cell => cell.door === "生");
  const options = [];
  for (const delta of [0, ...steps]) {
    // 东南休门可原位使用。转动以后仍按转后限方，不为凑齐两个位置而放宽。
    if (delta === 0 && home.n !== 4 && !allowedDirections.休.includes(home.n))
      continue;
    const board = delta === 0 ? source : project(c, source, delta, "hour");
    if (delta !== 0 && !board.pass) continue;
    const rest = board.cells[board.day];
    const second = withLife
      ? Object.values(board.cells).find(cell => cell.door === "生")
      : null;
    if (!places.includes(rest.n)) continue;
    if (
      second &&
      (!places.includes(second.n) ||
        !allowedDirections.生.includes(second.n) ||
        second.harms.length ||
        second.blocks.length ||
        second.sky.startsWith("庚"))
    )
      continue;
    // 位置符合与格局可用分开。辅助门保留原盘八神，不把腾蛇计为四害。
    const caution =
      second && !second.pass
        ? "生门临" + second.god + "，通常不取。现场另作取舍时，请记录依据。"
        : "";
    options.push({
      opposite: oppositeReview(board, second ? [rest.n, second.n] : [rest.n]),
      delta,
      rest,
      second,
      caution,
      // 仅传盘面，避免把单宫试转的通过标志当成两门取用结论。
      board: {
        manual: true,
        method: c.method,
        dun: c.dun,
        pillars: c.pillars,
        cells: board.cells,
        chief: board.chief,
        gate: board.gate,
        center: board.center,
        day: board.day,
        hour: board.hour,
      },
    });
  }
  return { home, life, options };
}

// 现场另看兑开、乾休原位。仅列对照，不把庚居首的个案变成自动放行。
function westPair(v, places) {
  const open = v.cells[7],
    rest = v.cells[6];
  if (
    open.door !== "开" ||
    rest.door !== "休" ||
    ![open, rest].every(
      cell =>
        (!places.length || places.includes(cell.n)) &&
        cell.pass &&
        !cell.labels.length &&
        !cell.blocks.length
    )
  )
    return null;
  const weak = [open, rest].every(cell => ["英", "辅"].includes(cell.star));
  const geng = [open, rest]
    .filter(cell => cell.sky.startsWith("庚"))
    .map(cell => cell.door + "门庚居首");
  return { open, rest, weak, geng };
}

// 仅日时同宫的休门原位另容东南。转动后仍按门的限方。
function trialDirection(board, n, delta) {
  const door = board.cells[n].door;
  return (
    !!allowedDirections[door]?.includes(n) ||
    (board.day === board.hour && !delta && door === "休" && n === 4)
  );
}

// 布局前先看日时干的组合，再核原位和七个转向。保留原位四害以供前后对照。
// 这里只验证位置和禁项，不代替格局及所办事项的人工审定。
export function pairedTrials(c, places = []) {
  if (!Array.isArray(places) || places.some(n => !ring.includes(n)))
    throw Error("请核对可摆放方位");
  if (
    c?.method !== "yinpan" ||
    c.purpose !== "question" ||
    c.manual !== true ||
    !c.time
  )
    throw Error("仅供问事阴盘自选布局复核");
  c = checkedQuestionChart(c);
  const source = boardEvidence(c);
  return [0, ...steps].map(delta => {
    const v = project(c, source, delta, "hour");
    const fits = !places.length || v.affected.every(n => places.includes(n));
    const whole = source.exclusions.map(name => "原局" + name);
    if (delta) whole.push(...v.patterns.map(name => "转后" + name));
    const issues = [...whole];
    if (!fits) issues.push("超出可摆放方位");
    const otherLimits = [...issues];
    for (const n of v.affected) {
      const cell = v.cells[n];
      const role = v.day === v.hour ? "日时" : n === v.day ? "日" : "时";
      const why = [...cell.blocks];
      if (["腾蛇", "螣蛇", "騰蛇"].includes(cell.god)) why.push("腾蛇");
      if (cell.sky.startsWith("庚")) why.push("庚居首");
      const dirs = allowedDirections[cell.door];
      if (!dirs) why.push(cell.door + "门不取");
      else if (!trialDirection(v, n, delta))
        why.push(restRestriction(cell) || cell.door + "门方位不合");
      if (why.length) otherLimits.push(role + "宫" + why.join("、"));
      why.unshift(...cell.labels);
      if (why.length) issues.push(role + "宫" + why.join("、"));
    }
    // 自选双宫允许双向相生、比合。移星换斗仍按事生人。
    const rel = relation(v.day, v.hour);
    const supports = ["同宫", "生我", "我生", "比和"].includes(rel);
    const dayPhase = v.cells[v.day].phase;
    const hourPhase = v.cells[v.hour].phase;
    const pairText =
      v.day === v.hour
        ? "日时同宫"
        : rel === "比和"
          ? "两宫比合"
          : rel === "生我"
            ? "时宫生日宫"
            : rel === "我生"
              ? "日宫生时宫"
              : rel === "我克"
                ? "日宫克时宫"
                : "时宫克日宫";
    // 口授仅对照离火克兑金时另加坤土，不推广到其他土宫，也不放行相克。
    const middle = ["金木", "木金"].includes(dayPhase + hourPhase)
      ? 1
      : v.day === 9 && v.hour === 7
        ? 2
        : null;
    const bridge = middle
      ? {
          cell: v.cells[middle],
          fits: !places.length || places.includes(middle),
        }
      : null;
    const originReview = delta === 0 && !supports && !issues.length;
    if (!supports) issues.unshift("两宫相克，不直接合布");
    const {
      cells,
      chief,
      gate,
      center,
      day,
      hour,
      pillars,
      dun,
      method,
      host,
    } = v;
    return {
      delta,
      issues,
      opposite: v.opposite,
      otherLimits: supports ? otherLimits : ["两宫相克", ...otherLimits],
      whole,
      board: {
        manual: true,
        cells,
        chief,
        gate,
        center,
        day,
        hour,
        pillars,
        dun,
        method,
        host,
      },
      fits,
      originReview,
      clear: v.clear,
      supports,
      pairText,
      westPair:
        !delta && !source.exclusions.length ? westPair(v, places) : null,
      bridge,
    };
  });
}
