import { branchPalace, chart } from "./chart.mjs";
import { checkedQuestionChart } from "./election.mjs";
import { tracePalace } from "./relatives.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { monthSpanOf } from "../../shared/bazi/timing.ts";
import { lichunOfYear } from "../../shared/bazi/solarTerms.ts";
import { ganzhiFromIndex } from "../../shared/bazi/constants.ts";
import { yearGanzhiIndex } from "../../shared/bazi/pillars.ts";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { productOf } from "../../shared/bazi/yinBusiness.ts";
import { projectSource, route } from "./read.mjs";

// W09 ¶4096–4119、4624–4647。同一经营者的两家企业，不能移用到借款机构。
export function companyCase() {
  const board = chart("2007-07-04T14:39");
  const other = chart("2007-07-04T13:59");
  const day = board.locate(board.pillars[2][0]);
  const next = tracePalace(board, board.pillars[2][0]).paths.future[0]?.[0];
  const month = monthSpanOf(2007, 11);
  const year = ganzhiFromIndex(yearGanzhiIndex(2008));
  const opposite = branchPalace(month.branch);
  if (
    [board, other].some(
      c =>
        c.pillars.join("") !== "丁亥丙午己亥辛未" ||
        c.dun !== "阴" ||
        c.ju !== 9 ||
        c.chief !== 6 ||
        c.gate !== 2
    ) ||
    JSON.stringify(board.cells) !== JSON.stringify(other.cells) ||
    day !== 9 ||
    next?.stem !== "戊" ||
    next.n !== 6 ||
    !board.cells[next.n].void ||
    month.branch !== "子" ||
    year.branch !== month.branch ||
    opposite + day !== 10
  )
    throw Error("两处问时的盘面或月年冲宫与原例不符，请核对原书。");
  return {
    board,
    other,
    day,
    next,
    marks: palaceLabels(next.n, board.cells[next.n], board.chief),
    opposite,
    month,
    year: { ...year, start: lichunOfYear(2008), end: lichunOfYear(2009) },
  };
}

const stamp = ms =>
  new Date(ms + 28800000).toISOString().slice(0, -1).replace("T", " ");

// W09 ¶4509–4533。原文写符壬；按 W06 ¶414 取遥测月甲，二者同在离宫。
export function phoneCompanyCase() {
  const c = chart("2007-04-13T11:56");
  if (
    c.pillars.join("") !== "丁亥甲辰丁丑丙午" ||
    c.dun !== "阳" ||
    c.ju !== 2 ||
    c.chief !== 9 ||
    c.locate("壬") !== 9 ||
    c.locate("甲") !== 9 ||
    c.locate("丙") !== 8 ||
    !c.cells[8].void
  )
    throw Error("请核对电话问企业原例的值符与时干。");
  return c;
}

function ownerSource(r, relation) {
  const source = projectSource(r);
  if (
    !source ||
    relation !== "ordinary" ||
    r.data.target !== "self" ||
    r.roles?.household ||
    (source.present && !source.faceSelf)
  )
    return null;
  return source;
}

function owner(r, relation) {
  const source = ownerSource(r, relation);
  if (!source) throw Error("请核对本人经营周转的问事阴盘及面测、遥测身份。");
  // 身份比对保留原宫引用，定位和翻宫只使用按问时复核的新盘。
  const { board, present } = source;
  const c = checkedQuestionChart(board);
  const pillar = present ? "日干" : "月干";
  const stem = c.pillars[present ? 2 : 1][0];
  const origin = c.locate(stem);
  if (
    r.roles?.present !== present ||
    r.roles.focus?.present !== present ||
    [r.roles.focus, r.roles.client].some(
      p =>
        p?.pillar !== pillar ||
        p.stem !== stem ||
        p.base !== board.cells[origin] ||
        p.n !== origin
    )
  )
    throw Error("请核对经营者和本盘的面测、遥测取人。");
  return { c, present, pillar, stem, origin };
}

// 所选年只比对经营者原宫。空亡、全伏的转参不代替经营者，也不自动另选年份。
export function companyYear(r, year, relation) {
  const { c, present, pillar, stem, origin } = owner(r, relation);
  if (!Number.isInteger(year) || year < 1901 || year > 2099)
    throw Error("请填写 1901 至 2099 的四位立春年。");
  const gz = ganzhiFromIndex(yearGanzhiIndex(year));
  const n = branchPalace(gz.branch);
  const move = route(c, origin, present);
  const trigger =
    n === origin
      ? "填实"
      : n + origin === 10
        ? c.cells[origin].void
          ? "冲实"
          : "冲动"
        : null;
  return {
    origin,
    pillar,
    stem,
    move,
    trigger,
    n,
    gz: gz.stem + gz.branch,
    start: lichunOfYear(year),
    end: year === 2099 ? null : lichunOfYear(year + 1),
  };
}

function firstStep(c, stem) {
  const { n, paths } = tracePalace(c, stem);
  const byCell = new Map();
  for (const [first] of paths.future) {
    if (!byCell.has(first.n)) byCell.set(first.n, new Set());
    byCell.get(first.n).add(first.stem);
  }
  return {
    n,
    next: Array.from(byCell, ([n, stems]) => ({ n, stems: [...stems] })),
  };
}

// W09 ¶3913、3917、3925、4464。平台的下一步从时干原宫翻，不能从空转宫接着翻。
export function companyPlatform(r, relation) {
  const { c, present, origin } = owner(r, relation);
  const hour = c.pillars[3][0];
  const { n, next } = firstStep(c, hour);
  return {
    hour,
    n,
    same: n === origin,
    move: route(c, n, present),
    next,
  };
}

// W09 ¶4446–4452、4464，W06 ¶414。先分企业和食神，再从对手与市场各自的原宫翻。
export function competitionSteps(r, relation) {
  const { c, roles, data, positions } = r;
  const comp = data.competition;
  if (
    c.method !== "yinpan" ||
    c.manual ||
    c.purpose !== "question" ||
    relation !== "ordinary" ||
    data.target !== "self" ||
    roles.household ||
    data.trade !== "competition" ||
    !comp
  )
    throw Error("请用一般来问者本人问两家产品竞争的阴盘。");
  const here = roles.present;
  const own = c.pillars[here ? 2 : 1][0];
  const rival = c.pillars[here ? 1 : 2][0];
  const market = c.pillars[3][0];
  const same = (p, stem) =>
    p?.stem === stem && p.n === c.locate(stem) && p.base === c.cells[p.n];
  if (
    typeof here !== "boolean" ||
    roles.mode !== (here ? "面测" : "遥测") ||
    roles.focus.present !== here ||
    [roles.client, roles.focus].some(
      p => !same(p, own) || p.pillar !== (here ? "日干" : "月干")
    ) ||
    comp.own !== own ||
    comp.rival !== rival ||
    comp.market !== market ||
    comp.ours !== productOf(own) ||
    comp.theirs !== productOf(rival) ||
    ![own, comp.ours, comp.theirs, market].every((stem, i) =>
      same(positions[i], stem)
    )
  )
    throw Error("请重新核对两家企业、本盘产品和市场的对应。");
  const paths = [];
  for (const [role, stem] of [
    ["对手", rival],
    ["市场", market],
  ]) {
    const label = role + stem + (stem === "甲" ? "随值符" : "");
    const shared = paths.find(x => x.n === c.locate(stem));
    if (shared) shared.labels.push(label);
    else paths.push({ labels: [label], ...firstStep(c, stem) });
  }
  return paths;
}

function companyDetails(summary) {
  const box = document.createElement("details");
  box.id = "companyCase";
  const line = (tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    box.append(el);
    return el;
  };
  line("summary", summary);
  return { box, line };
}

export function competitionExample(r, relation) {
  const { box, line } = companyDetails("两家产品竞争 · 对手下一步与新市场");
  box.ontoggle = () => {
    if (!box.open || !box.isConnected || box.childElementCount > 1) return;
    try {
      const paths = competitionSteps(r, relation);
      const { own, rival, ours, theirs } = r.data.competition;
      const { c } = r;
      const marks = [];
      const [us, them] = r.roles.present
        ? ["面测取日干", "月干"]
        : ["遥测取月干", "日干"];
      line(
        "p",
        us +
          own +
          "为我方，" +
          them +
          rival +
          "为对手。按食神比较产品，我方取" +
          ours +
          "，对方取" +
          theirs +
          "。"
      );
      if (c.locate(own) === c.locate(rival))
        line("p", "两家企业同宫，不能据此区分双方动向。");
      for (const { n, labels, next } of paths) {
        const role = labels.join("、");
        const base = c.cells[n];
        marks.push([n, role]);
        line(
          "p",
          role +
            (labels.length > 1 ? "同在" : "在") +
            base.name +
            "宫" +
            (base.void ? "，原宫空亡" : "") +
            "。" +
            next
              .map(
                x =>
                  "地盘" +
                  x.stems.join("、") +
                  "翻至天盘" +
                  (x.n === n ? "仍在原宫，到此为止" : c.cells[x.n].name + "宫")
              )
              .join("，") +
            "。"
        );
        for (const step of next)
          marks.push([step.n, "翻" + step.stems.join("、")]);
      }
      box.append(reviewBoard(c, "本盘 · 对手与市场的原宫和首步翻宫", marks));
      line(
        "small",
        "W09 第 4446–4452、4464 段从对手原宫看其下一步，从时干原宫看新市场。两者均不从空亡转入宫接着翻。遥测依 W06 第 414 段电话问事互换日月。W09 第 4537 段另有电话个案以甲说我方产品，保留原说，不改本盘食神。不能据此推定销量、日期或胜负。"
      );
    } catch (error) {
      line("p", error.message);
    }
  };
  return box;
}

function moveText(c, move) {
  if (!move.reason) return "原宫不空，不转宫";
  const cell = c.cells[move.dest];
  return (
    move.method +
    "参看" +
    cell.name +
    "宫" +
    (cell.void ? "，参看宫为空，止于此宫，不另取期" : "")
  );
}

function platformCheck(r, relation, line) {
  const { c } = r;
  const section = line("details", "");
  section.id = "companyPlatform";
  const add = (tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    section.append(el);
  };
  add("summary", "本盘平台与新市场 · 分看转宫和翻宫");
  section.ontoggle = () => {
    if (!section.open || !section.isConnected || section.childElementCount > 1)
      return;
    try {
      const { hour, n, same, move, next } = companyPlatform(r, relation);
      const base = c.cells[n].name + "宫";
      add(
        "p",
        "平台取时干" +
          hour +
          (hour === "甲" ? "随值符" : "") +
          "，原在" +
          base +
          (same ? "，与经营者同宫" : "") +
          "。" +
          moveText(c, move) +
          "。"
      );
      for (const step of next) {
        const stems = step.stems.join("、");
        add(
          "p",
          "后续翻宫 · " +
            base +
            "地盘" +
            stems +
            " → 天盘" +
            stems +
            (step.n === n
              ? "仍在原宫，到此为止"
              : "在" + c.cells[step.n].name + "宫") +
            (step.stems.length > 1 ? "，两干同宫只列一次" : "") +
            "。"
        );
      }
      section.append(
        reviewBoard(c, "本盘 · 时干平台与后续翻宫", [
          [n, "时干" + hour],
          ...(move.reason ? [[move.dest, move.method]] : []),
          ...next.map(step => [step.n, "翻" + step.stems.join("、")]),
        ])
      );
      add(
        "small",
        "W09 第 3913、3917、3925 段的面测例，时辛在兑空，参看坎。另问平台下一步，书中看离，复排为兑宫地丁翻天丁。第 4464 段以时干地盘翻宫看新市场。翻宫不改变经营者原宫，也不据此选择年份或搬迁方位。"
      );
    } catch (error) {
      add("p", error.message);
    }
  };
}

function yearCheck(r, relation, line) {
  const c = r.c;
  const label = line("label", "核对本盘企业发展所选年（立春换年）");
  const input = document.createElement("input");
  input.id = "companyYear";
  input.inputMode = "numeric";
  input.autocomplete = "off";
  input.placeholder = "1901–2099";
  label.append(input);
  const out = line("p", "");
  out.setAttribute("aria-live", "polite");
  const palace = n => c.cells[n].name + "宫";
  input.oninput = () => {
    out.textContent = "";
    if (!input.value) return;
    try {
      const year = /^\d{4}$/.test(input.value) ? Number(input.value) : NaN;
      const { origin, pillar, stem, move, trigger, n, gz, start, end } =
        companyYear(r, year, relation);
      const limit = end
        ? " 至 " + stamp(end) + " 前"
        : " 起，次年立春超出历法范围";
      const effect = trigger ? trigger + "经营者原宫" : "未冲填经营者原宫";
      out.textContent =
        (move.present ? "面测" : "遥测") +
        "取" +
        pillar +
        stem +
        (stem === "甲" ? "随值符" : "") +
        "，原宫为" +
        palace(origin) +
        (c.cells[origin].void ? "，原宫空亡。" : "。") +
        moveText(c, move) +
        "。北京时间 " +
        stamp(start) +
        limit +
        "。" +
        gz +
        "年，年支" +
        gz[1] +
        "到" +
        palace(n) +
        "，" +
        effect +
        "。" +
        (gz[1] === "子" && origin === 9
          ? "与两例同为子冲离，仅对照位置。"
          : "与两例的子冲离条件不同。");
    } catch (error) {
      out.textContent = error.message;
    }
  };
  line("small", "只对照所选年与原宫，不据此选下一年，不判断重组、盈利或回款。");
}

export function companyExample(r, relation) {
  if (!ownerSource(r, relation)) return null;
  const { box, line } = companyDetails("企业发展 · 核对所选年与两则原例");
  box.ontoggle = () => {
    if (!box.open || !box.isConnected || box.childElementCount > 1) return;
    yearCheck(r, relation, line);
    platformCheck(r, relation, line);
    line(
      "p",
      "面测例 · W09 第 4115、4643 段，同一经营者以日己在离，原书用 2008 年子填坎冲离看企业发展。另问第二家公司和人事时，取月、取年分开。"
    );
    line(
      "p",
      "电话例 · W09 第 4509–4533 段，原文称符壬，以子年冲离谈企业发展。按 W06 第 414 段遥测取月甲，随值符也在离宫。时丙在艮空，另看平台。W16、W34 为同文，两例均未记该年的经营回访。"
    );
    if (!r.roles.present) {
      try {
        const phone = phoneCompanyCase();
        box.append(
          reviewBoard(
            phone,
            phone.time.replace("T", " ") +
              " · " +
              phone.pillars.join(" ") +
              " · 阳二局电话例复排",
            [
              [9, "月甲 · 符壬"],
              [8, "平台 · 时丙"],
              [1, "子冲离"],
            ]
          )
        );
      } catch (error) {
        line("p", error.message);
      }
      return;
    }
    let data;
    try {
      data = companyCase();
    } catch (error) {
      line("p", error.message);
      return;
    }
    const { board, other, day, next, marks, opposite, month, year } = data;
    line(
      "p",
      "同一经营者问北京和海南两家公司的发展。《实战技术揭秘》第 289 页、W09 第 4096 段记 " +
        board.time.slice(11) +
        "，第 4624 段另记 " +
        other.time.slice(11) +
        "。两处同属未时，复排相同。纸本中格留空，复排中格为" +
        board.center +
        "。"
    );
    box.append(
      reviewBoard(
        board,
        board.time.slice(0, 10) +
          " · " +
          board.pillars.join(" ") +
          " · 阴九局复排",
        [
          [day, "北京 · 日己"],
          [next.n, "海南 · 翻戊"],
          [opposite, "子冲原宫"],
        ]
      )
    );
    line(
      "p",
      "经营动向 · 北京看日己的离九宫。海南从离宫地盘戊翻到天盘戊所在的乾六宫。原文并提入墓和空亡，复排乾宫标记为" +
        marks.join("、") +
        "。原文说十二月份，所取的子月在坎一宫，冲日干原宫离九。"
    );
    line(
      "p",
      month.stem +
        month.branch +
        "月 · " +
        month.startJie +
        " " +
        stamp(month.start) +
        " 至" +
        month.endJie +
        " " +
        stamp(month.end) +
        " 前。"
    );
    line(
      "p",
      "人员调整 · 书中说等到次年。第 290 页写 2008 年子冲离，第 291 页谈人事又写流年亥在乾（W09 第 4119 段）。第 4647 段另记子年填坎冲离。两说分列，保留原文差异。"
    );
    line(
      "p",
      "按立春复排，问时为" +
        board.pillars[0] +
        "年，次年为" +
        year.stem +
        year.branch +
        "年 · " +
        stamp(year.start) +
        " 至 " +
        stamp(year.end) +
        " 前。"
    );
    line(
      "small",
      "以上均为北京时间。W09 第 4117、4645 段记同一经营问答，W16、W34 同文。未记子月经营结果或人员调整回访，不据此推断本次经营或款项到账。"
    );
  };
  return box;
}
