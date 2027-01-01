import { branchPalace, chart } from "./chart.mjs";
import { checkedQuestionChart } from "./election.mjs";
import { lichunOfYear } from "../../shared/bazi/solarTerms.ts";
import { monthSpanOf } from "../../shared/bazi/timing.ts";
import { healthHour, healthSubjects, isPastQuestion, route } from "./read.mjs";
import { checkStudyMonth, checkStudyYear } from "./studyYear.mjs";
import { findPerson } from "./relatives.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import { compass } from "../../shared/qimenFace.ts";

const jieMonths = "寅卯辰巳午未申酉戌亥子丑";

// 月支和立春年都由来问者明确给出，不从宫位或公历月份猜测。
function knownJie(c, value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-.$/u.test(value) ||
    !jieMonths.includes(value.slice(5))
  )
    throw Error("请同时填写立春年和已知节月的月支。");
  const year = Number(value.slice(0, 4));
  const annual = checkStudyYear(c, { lichunYear: year });
  const m = monthSpanOf(year, jieMonths.indexOf(value.slice(5)) + 1);
  return {
    ...annual,
    start: m.start,
    end: m.end,
    month: { pillar: m.stem + m.branch, n: branchPalace(m.branch) },
    startJie: m.startJie,
    endJie: m.endJie,
  };
}

function earlierYear(c, years) {
  const y = Number(c.time.slice(0, 4));
  const year = y - Number(Date.parse(c.time + "+08:00") < lichunOfYear(y));
  if (year < 1901) throw Error("问时早于 1901 年立春，无法按相隔年数回溯。");
  if (checkStudyYear(c, { lichunYear: year }).pillar !== c.pillars[0])
    throw Error("请核对问时年柱");
  if (year - years < 1901)
    throw Error("回溯年份早于 1901 年立春，超出可核对范围。");
  return checkStudyYear(c, { lichunYear: year - years });
}

// 用户实务限定女性面问母亲。原问未单存性别，按同一取人函数核年干或合干，
// 不能只比宫位。母亲是否在场只影响转参，未、申对照始终看原宫。
function motherYearsAllowed(c, r) {
  const { focus, mode } = r.roles;
  if (
    r.data.target !== "mother" ||
    mode !== "面测" ||
    focus.pillar !== "年干" ||
    focus.n !== 8 ||
    healthHour(c, focus).n !== 8
  )
    return false;
  const mother = findPerson(c, {
    target: "mother",
    present: true,
    clientSex: "female",
  });
  return mother.stem === focus.stem;
}

// W09 ¶2687、2691、2693、5249。只核对已有年月，不从宫位反推日期。
// 借用查历函数，不读取学业判断、流月四害或转入宫。
export function pastCalendar(r, unit, value) {
  return pastReview(r, unit, value).parts;
}

function pastReview(r, unit, value) {
  const input = r?.c;
  const focus = r?.roles?.focus;
  const position = r?.positions?.[0];
  const household = r?.roles?.household;
  if (
    !r?.data?.pastCalendar ||
    input?.purpose !== "question" ||
    input.method !== "yinpan" ||
    r.method !== input.method ||
    input.manual ||
    !focus?.n ||
    // 同干同宫仍可能是另一个人。角色和位置必须来自本次原盘。
    focus.label !== (household?.subject ?? healthSubjects[r.data.target]) ||
    (household &&
      r.data.target !==
        (household.subject === household.principal ? "self" : "spouse")) ||
    focus.n !== position?.n ||
    focus.stem !== position.stem ||
    focus.present !== position.present ||
    position.base !== focus.base ||
    !input.time
  )
    throw Error("请核对问事原盘和所问的人");
  // 同一问时复排后核对天干落宫。无独立师位时保留原来的空值。
  const c = checkedQuestionChart(input);
  const onBoard = p =>
    p?.n && p.base === input.cells[p.n] && p.n === c.locate(p.stem);
  const { client, reader } = r.roles;
  const noReader =
    reader?.n === null &&
    reader.base === null &&
    reader.stem === null &&
    reader.pillar === null;
  if (
    !isPastQuestion(r) ||
    !onBoard(focus) ||
    !onBoard(client) ||
    (!noReader && !onBoard(reader))
  )
    throw Error("请核对问事原盘和所问的人");
  const cutoff = Math.min(Date.now(), Date.parse(c.time + "+08:00"));
  if (!Number.isFinite(cutoff)) throw Error("请核对问事时间");
  let records;
  if (unit === "year" && typeof value === "string" && /^\d{4}$/.test(value)) {
    records = [checkStudyYear(c, { lichunYear: Number(value) })];
  } else if (unit === "range") {
    if (!motherYearsAllowed(c, r))
      throw Error("仅限女性当面问母亲，母亲用神与时干同在艮宫。");
    if (typeof value !== "string" || !/^\d{4}-\d{4}$/.test(value))
      throw Error("请填写起止立春年，各四位数字。");
    const [from, to] = value.split("-").map(Number);
    if (from > to) throw Error("起始立春年不能晚于结束立春年。");
    records = [];
    for (let year = from; year <= to; year++)
      records.push(checkStudyYear(c, { lichunYear: year }));
  } else if (unit === "ago") {
    if (typeof value !== "string" || !/^[1-9]\d{0,2}$/.test(value))
      throw Error("请填相隔的立春年数，至少一年。");
    records = [earlierYear(c, Number(value))];
  } else if (unit === "month") {
    records = checkStudyMonth(c, value);
  } else if (unit === "jie") {
    records = [knownJie(c, value)];
  } else throw Error("请填写四位立春年份");
  if (records.some(v => v.end === null || v.end > cutoff))
    throw Error("只核对在问事前、且已经结束的完整年份或月份。");
  // 先核完整区间，未结束的年份不能因年支不符而被跳过。
  if (unit === "range")
    records = records.filter(v => "未申".includes(v.pillar[1]));
  const parts = records.map(record => {
    const { start, end, n, pillar, month, startJie, endJie } = record;
    const groups = new Map();
    for (const [at, label] of [
      [n, "年支" + pillar[1]],
      ...(month ? [[month.n, "月支" + month.pillar[1]]] : []),
    ]) {
      if (!groups.has(at)) groups.set(at, []);
      groups.get(at).push(label);
    }
    return {
      start,
      end,
      pillar,
      month: month?.pillar,
      ...(startJie ? { startJie, endJie } : {}),
      places: Array.from(groups, ([at, labels]) => ({
        n: at,
        labels,
        relation:
          at === focus.n
            ? "本宫填实"
            : at + focus.n === 10
              ? "对宫相冲"
              : "在别宫",
      })),
    };
  });
  return { c, focus, parts };
}

const stamp = ms =>
  new Date(Math.ceil(ms / 1000) * 1000 + 28800000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");

// W06 ¶129–140、W09 ¶2398–2399、2611。人和时干同宫只参看一次，年月不移。
function positionReference(c, focus, hour) {
  const paths = [];
  for (const n of new Set([focus.n, hour.n])) {
    const { reason, method, dest } = route(c, n, focus.present);
    if (!reason) continue;
    const cell = c.cells[dest];
    const person = n === focus.n;
    let path =
      (person ? "" : "时干从") +
      c.cells[n].name +
      "宫按" +
      method +
      "参看" +
      cell.name +
      "宫。";
    if (cell.void)
      path +=
        reason === "空亡"
          ? "转入宫也空，到此为止，不再论空。"
          : (person ? "所问人" : "时干") +
            "原宫不空，参看宫在原图标空，只转一次。";
    if (dest === focus.n || dest === hour.n)
      path +=
        "参看宫与" + (person ? "时干" : "所问人") + "原宫相同，不能算作两处。";
    paths.push(path);
  }
  if (!paths.length) return "";
  return (
    focus.label +
    (focus.present ? "在场，" : "不在场，") +
    paths.join("") +
    "年月仍按所问人原宫" +
    c.cells[focus.n].name +
    "宫核对（W06 ¶129–140，W09 ¶2079、2611）。"
  );
}

export function bindPastCalendar(root, r) {
  if (!r.data.pastCalendar) return;
  const box = document.createElement("details");
  box.id = "pastCalendar";
  box.innerHTML =
    "<summary>既往年月 · 回看原宫</summary><p>只查已有记录的年支、月支位置。无需填写个人病情，不推断疾病、病程或就医日期。</p>" +
    '<div class="when-pick"><label>记录精度<select id="pastUnit"><option value="year">已知立春年</option><option value="ago">已知相隔年数</option><option value="month">只知公历月份</option><option value="jie">已知立春年和节月</option></select></label>' +
    '<label>立春年<input type="text" autocomplete="off" inputmode="numeric" id="pastYear" placeholder="四位年份"></label>' +
    '<label hidden>距问时几个立春年<input type="text" inputmode="numeric" autocomplete="off" id="pastAgo" placeholder="请输入正整数"></label>' +
    '<label hidden>公历月份<input type="month" autocomplete="off" id="pastMonth" min="1901-01" max="2099-12" placeholder="年-月"></label>' +
    '<label hidden>节月所属立春年<input type="text" autocomplete="off" inputmode="numeric" id="pastJieYear" placeholder="四位年份"></label>' +
    '<label hidden>已知月支<select id="pastJie" autocomplete="off" disabled><option value="">请选择月支</option></select></label></div>' +
    '<small hidden id="pastJieNote">请按已有记录选择。子月跨公历年，丑月在下一公历年小寒起。仅知公历月份时请改用公历月。</small>' +
    '<div id="pastResult" aria-live="polite"></div>' +
    "<small>北京时间，按立春换年、交节换月。起点计入，终点不计。W09 ¶2395–2399、2687、2691、2693、5249。</small>";
  box.append(pastSource());
  root.querySelector("article .lead").after(box);
  const field = box.querySelector("#pastUnit"),
    output = box.querySelector("#pastResult");
  if (motherYearsAllowed(r.c, r)) {
    field.add(new Option("已知往事的立春年范围", "range"), 1);
    box
      .querySelector(".when-pick")
      .insertAdjacentHTML(
        "beforeend",
        '<label hidden>起始立春年<input type="text" autocomplete="off" inputmode="numeric" id="pastFrom" placeholder="四位年份"></label>' +
          '<label hidden>结束立春年<input type="text" autocomplete="off" inputmode="numeric" id="pastTo" placeholder="四位年份"></label>'
      );
    output.insertAdjacentHTML(
      "beforebegin",
      '<small id="pastRangeNote">只记得往事的大致年份？可选“已知往事的立春年范围”。首尾年都计入，须在问时和现在都已结束。</small>'
    );
  }
  const from = box.querySelector("#pastFrom"),
    to = box.querySelector("#pastTo");
  const inputs = {
    year: box.querySelector("#pastYear"),
    ago: box.querySelector("#pastAgo"),
    month: box.querySelector("#pastMonth"),
    jie: box.querySelector("#pastJieYear"),
  };
  const branch = box.querySelector("#pastJie");
  for (const b of jieMonths) branch.add(new Option(b + "月", b));
  const clear = () => {
    output.replaceChildren();
    for (const input of [from, to]) {
      if (!input) continue;
      input.value = "";
      input.parentElement.hidden = field.value !== "range";
    }
    branch.value = "";
    branch.disabled = true;
    branch.parentElement.hidden = box.querySelector("#pastJieNote").hidden =
      field.value !== "jie";
    for (const [unit, input] of Object.entries(inputs)) {
      input.value = "";
      input.parentElement.hidden = unit !== field.value;
    }
  };
  field.oninput = clear;
  box.ontoggle = () => {
    if (!box.open) clear();
  };
  const line = (tag, str) => {
    const el = document.createElement(tag);
    el.textContent = str;
    output.append(el);
  };
  if (from && to) {
    from.oninput = to.oninput = () => {
      output.replaceChildren();
      if (
        field.value !== "range" ||
        [from, to].some(input => /^\d{0,3}$/.test(input.value))
      )
        return;
      try {
        const { c, focus, parts } = pastReview(
          r,
          "range",
          from.value + "-" + to.value
        );
        const hour = healthHour(c, focus);
        line(
          "p",
          "母亲取" +
            focus.stem +
            (focus.stem === "甲" ? "随值符" : "") +
            "，原宫在艮八宫。" +
            hour.text
        );
        const reference = positionReference(c, focus, hour);
        if (reference) line("small", reference);
        if (parts.length) {
          const years = parts.map(
            part => stamp(part.start).slice(0, 4) + " " + part.pillar
          );
          line("p", "范围内可查的立春年为" + years.join("、") + "。");
          output.append(
            reviewBoard(c, "既往年支与原问盘", [
              [focus.n, "母亲原宫"],
              [hour.n, hour.label],
              [
                parts[0].places[0].n,
                [...new Set(parts.map(p => p.places[0].labels[0]))].join("、"),
              ],
            ])
          );
        } else line("p", "所填范围内没有未年或申年。");
        line(
          "small",
          "用户实务 · 只列所填范围内的未年和申年，供查阅既往记录。不选定某年，不推月份。"
        );
        line(
          "small",
          "原课依据 · W09 第 2687、2691 段，未、申落坤宫，与艮宫相冲。"
        );
      } catch (e) {
        output.textContent = e.message;
      }
    };
  }
  for (const input of Object.values(inputs))
    input.oninput = e => {
      output.replaceChildren();
      if (input === inputs.jie && e.target !== branch) {
        branch.value = "";
        branch.disabled = !/^\d{4}$/.test(input.value);
      }
      if (
        input !== inputs[field.value] ||
        !input.value ||
        input.validity.badInput
      )
        return;
      if (field.value === "year" && /^\d{1,3}$/.test(input.value)) return;
      try {
        if (input === inputs.jie && !branch.value) return;
        const value =
          input === inputs.jie ? input.value + "-" + branch.value : input.value;
        const { c, focus, parts } = pastReview(r, field.value, value);
        const hour = healthHour(c, focus);
        line(
          "p",
          focus.label +
            "取" +
            focus.stem +
            (focus.stem === "甲" ? "随值符" : "") +
            "，原宫在" +
            compass[focus.n] +
            "。" +
            hour.text +
            (parts.length === 2 ? "本月跨节，以下两段沿用同一问事原盘。" : "")
        );
        const reference = positionReference(c, focus, hour);
        if (reference) line("small", reference);
        for (const part of parts) {
          const title =
            part.pillar + "年" + (part.month ? " · " + part.month + "月" : "");
          const range = part.startJie
            ? part.startJie +
              " " +
              stamp(part.start) +
              " 至 " +
              part.endJie +
              " " +
              stamp(part.end) +
              " 前"
            : stamp(part.start) + " 至 " + stamp(part.end);
          line("small", range);
          // 同局两份笔记只在丁丑原例标明版本。地盘庚不替换母亲的天盘原宫。
          const groundCase =
            !part.month &&
            /^199[78]-/.test(stamp(part.start)) &&
            /^2005-12-28T19:(34|39)(:00)?$/.test(c.time) &&
            r.data.target === "mother" &&
            r.roles.mode === "面测" &&
            c.ju === 6 &&
            c.dun === "阳" &&
            c.pillars.join("") === "乙酉戊子丙戌戊戌" &&
            focus.stem === "庚" &&
            focus.n === 9 &&
            c.cells[8].ground === focus.stem &&
            part.places[0].n === 8;
          const recorded = groundCase && part.pillar === "丁丑";
          const source = !recorded
            ? ""
            : c.time.slice(11, 16) === "19:39"
              ? " · W14 19:39 记地盘取年"
              : " · W21 19:34 未记地盘取年步骤";
          const marks = [
            [focus.n, focus.label + "原宫"],
            [hour.n, hour.label],
            ...part.places.map(({ n, labels }) => [n, labels.join("、")]),
          ];
          if (recorded) marks.push([focus.n, "天盘庚"], [8, "地盘庚"]);
          output.append(reviewBoard(c, title + source, marks));
          for (const { n, labels, relation } of part.places)
            line(
              "p",
              labels.join("、") +
                "落" +
                compass[n] +
                "，" +
                relation +
                "。" +
                (labels.length > 1 ? "年月同宫，只计一处。" : "")
            );
          // 同宫的另一年只作位置对照，不把课文或回访归到那一年。
          if (
            !part.month &&
            /^200[34]-/.test(stamp(part.start)) &&
            /^2007-03-17T11:48(:00)?$/.test(c.time) &&
            r.data.target === "mother" &&
            r.roles.mode === "面测" &&
            r.roles.reader.pillar === "月干" &&
            c.dun === "阳" &&
            c.ju === 3 &&
            c.pillars.join("") === "丁亥癸卯庚戌壬午" &&
            focus.pillar === "年干" &&
            focus.stem === "壬" &&
            focus.n === 8 &&
            part.places[0].n === 2
          ) {
            const pair =
              "2003 癸未与 2004 甲申的年支同在坤宫，都与艮宫相冲，单凭宫位不能确定年份。";
            line(
              "small",
              part.pillar === "甲申"
                ? "原例对读 · W09 第 2687、2691–2694 段。" +
                    pair +
                    "讲者提到“04年”，家属回应“两年多”，未独立报出年月。2003 仅作同宫比照。第 2701–2702 段另记回访，不能据此补出当年的具体日期。"
                : "盘面比照 · " +
                    pair +
                    "本年仅作同宫比照，原文没有点出这一年。"
            );
          }
          if (groundCase) {
            const pair =
              "1997 丁丑与 1998 戊寅的年支同在艮宫。天盘庚在离，地盘庚在艮。";
            line(
              "small",
              part.pillar === "丁丑"
                ? "原例对读 · W14 第 7、60–61 段记 19:39，原文看地盘庚，问的是 1997 年。" +
                    pair +
                    "1998 仅作同宫比照。W21 第 1444、1495–1496 段记 19:34，未写地盘取年步骤。两处是同一段往事，不能据此选定年份。"
                : "盘面比照 · " +
                    pair +
                    "本年仅作同宫比照，原文没有点出这一年。"
            );
          }
          // 此盘年、月、时干皆丁。只按本人遥测取月干的身份对读，不因同干同宫借给他人。
          if (
            !part.month &&
            stamp(part.start).startsWith("2006-") &&
            /^2007-08-02T10:50(:00)?$/.test(c.time) &&
            r.data.target === "self" &&
            r.roles.mode === "遥测" &&
            focus.pillar === "月干" &&
            focus.stem === "丁" &&
            focus.n === 1 &&
            c.dun === "阴" &&
            c.ju === 8 &&
            c.pillars.join("") === "丁亥丁未戊辰丁巳" &&
            c.locate("丙") === 4
          )
            line(
              "small",
              "原例对读 · W09 第 2396、2710–2730 段。本人电话来问，按月干复排，丁在坎一，与时干同宫。正文另写丙在巽四，保留异文，不换原宫。第 2733 段只说“去年”，未注明历法。2006 立春年仅为本次录入的对照条件。"
            );
        }
      } catch (e) {
        output.textContent = e.message;
      }
    };
  branch.oninput = inputs.jie.oninput;
}

// W09 ¶5239–5250。教材只取原文时干，不能把当前问事的亲属换干套进课例。
function pastSource() {
  const box = document.createElement("details");
  box.id = "pastSource";
  box.innerHTML = "<summary>王氏原例 · 兔年和六年前是同一年吗？</summary>";
  box.ontoggle = () => {
    if (!box.open || !box.isConnected || box.childElementCount > 1) return;
    const add = text => {
      const p = document.createElement("p");
      p.textContent = text;
      box.append(p);
    };
    try {
      const c = chart("2006-05-14T14:08");
      const child = c.locate(c.pillars[3][0]);
      const rabbit = checkStudyYear(c, { lichunYear: 1999 });
      const six = earlierYear(c, 6);
      if (
        c.pillars.join("") !== "丙戌癸巳癸卯己未" ||
        c.dun !== "阳" ||
        c.ju !== 4 ||
        child !== 7 ||
        rabbit.n + child !== 10 ||
        rabbit.pillar !== "己卯" ||
        six.n !== 4 ||
        six.pillar !== "庚辰"
      )
        throw Error();
      box.append(
        reviewBoard(c, c.time.replace("T", " ") + " · 教材问事盘", [
          [child, "子女时干己"],
          [rabbit.n, rabbit.year + " " + rabbit.pillar],
          [six.n, six.year + " " + six.pillar],
        ])
      );
      add(
        "《实战技术揭秘》第382–385页盘头为下午，叙事写上午。按盘头复排，W09 第5240段取时干己看子女，落兑七宫。"
      );
      add(
        "第5249段另问既往，原文用卯冲兑。往前最近的兔年是1999己卯。按问时的立春年回推六年却是2000庚辰，辰落巽四宫，不能沿用卯冲兑。"
      );
      add(
        "第5250段没有明确确认年份。这里保留两种记法，不把前面的学业记录或当前问盘当作佐证。"
      );
    } catch {
      add("原例与复排未核合，暂不显示。");
    }
  };
  return box;
}
