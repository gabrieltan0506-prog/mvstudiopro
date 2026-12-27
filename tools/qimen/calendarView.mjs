import {
  isHiddenRepeat,
  normalHidden,
  outerStems,
} from "../../shared/bazi/yinHidden.ts";
import { bidNoticePanel } from "./bidNotice.mjs";
import { watchPartialInput } from "./partialInput.mjs";
import { peerExample } from "./peerHour.mjs";
import { examComparison } from "./studyStages.mjs";
import { bidCases } from "./bidCases.mjs";
import { bidPanel } from "./bidReview.mjs";
import { schoolReview } from "./studyChoice.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
import { compass } from "../../shared/qimenFace.ts";
import { ganzhiFromIndex } from "../../shared/bazi/constants.ts";
import {
  studyRecord,
  checkStudyMonth,
  checkStudyYear,
  studyYearContext,
  studyReading,
  studyTransition,
  studyHistory,
  studyPalaceLine,
} from "./studyYear.mjs";
import { bindSeatCases, friendReview } from "./seatCases.mjs";
import { meetingGods } from "./meetingGods.mjs";
import { caseBoard, reviewBoard } from "./reviewBoard.mjs";
import { coloredSymbol } from "./electionView.mjs";
import { chart, ring } from "./chart.mjs";
import { yinpanDaySpan } from "./timing.mjs";
import { route } from "./read.mjs";
import {
  checkMeetingDay,
  meetingCycle,
  studySpans,
  contestStage,
  contestRoles,
  contestLabels,
  contestPair,
} from "./calendarReview.mjs";

function dayLabel(date, clock) {
  const { start, endExclusive } = yinpanDaySpan(
    Date.parse(date + "T" + (clock || "12:00") + ":00+08:00")
  );
  return (
    (start || "起点超出历法范围") +
    " 至 " +
    (endExclusive || "终点超出历法范围")
  );
}

function meetingGodTable(title, source) {
  const rows = source.rows
    .map(
      ({ n, printed, sky, earth }) =>
        `<tr><th scope="row">${compass[n]}</th><td>${printed}</td><td>${sky}</td><td>${earth}</td></tr>`
    )
    .join("");
  return `<p><b>${title}</b><br>旬首${source.head}，天盘八神从${compass[source.skyStart]}起，地盘八神从${compass[source.earthStart]}起。</p>
    <table aria-label="${title}" style="width:100%;text-align:center">
    <thead><tr><th>方位</th><th>原图</th><th>天盘</th><th>地盘</th></tr></thead>
    <tbody>${rows}</tbody></table>`;
}

// W09 未记分钟。两书人物、会议及所载日期不同，不能用同一盘面合并两案。
function bindMeetingCase(box, text) {
  const c = chart("2007-04-24T19:10"),
    other = chart("2007-04-24T19:04");
  const options = [
    {
      date: "2007-05-12",
      target: 9,
      title: "明确目标",
      note: "九天取长远目标，地盘庚取语气坚定。",
    },
    {
      date: "2007-05-15",
      target: 7,
      title: "安抚沟通",
      note: "天辅取安抚，原例选了这天谈经济问题。图为丁加戊，正文为戊加戊。此宫临杜门、腾蛇，不取作普通择吉。",
    },
  ].map(v => ({ ...v, ...checkMeetingDay(c, v.date, v.target) }));
  if (
    [c, other].some(
      b =>
        b.pillars.join("") !== "丁亥甲辰戊子壬戌" ||
        b.dun !== "阳" ||
        b.ju !== 7 ||
        b.locate("壬") !== 1 ||
        b.center !== "丙" ||
        !isHiddenRepeat(b) ||
        normalHidden(b, 2, true) !== "壬丙" ||
        outerStems(b).find(edge => edge.n === 2)?.text !== "庚" ||
        b.cells[7].sky !== "丁" ||
        b.cells[7].ground !== "戊"
    ) ||
    c.cells[7].god !== "腾蛇" ||
    c.cells[7].door !== "杜" ||
    c.cells[7].star !== "辅" ||
    c.cells[9].god !== "九天" ||
    c.cells[9].ground !== "庚" ||
    options.some(v => !v.match)
  ) {
    box.insertAdjacentHTML("beforeend", "<p>会议原例盘面待复核。</p>");
    return;
  }
  const replay = document.createElement("details");
  replay.id = "meetingCase";
  replay.innerHTML =
    "<summary>王氏原例 · 两种会议目的与两书对照</summary><p>邢总的员工大会 · " +
    c.time.replace("T", " ") +
    " 问事<br>" +
    c.pillars.join("　") +
    '</p><div class="when-pick" role="group" aria-label="会议目的">' +
    options
      .map(
        v =>
          '<button type="button" data-purpose="' +
          v.target +
          '">' +
          v.title +
          " · 5月" +
          v.date.slice(-2) +
          "日</button>"
      )
      .join("") +
    "</div>" +
    caseBoard(c, text, () => "") +
    '<div aria-live="polite" data-meeting-note></div>' +
    "<small>W09 ¶5509–5511 未记问事分钟。《实战技术揭秘》第419–420页补记问时。上面两日只见于邢总一案，均距问时超过九天。北京时间按现用阴盘划分日界，含起点、不含终点。未记开会时刻或成效。</small>" +
    "<p>另案 · 苏总的中层扩大会议 · " +
    other.time.replace("T", " ") +
    " 问事</p>" +
    "<p>《实战案例精解》第369–371页只列午日与酉日，未给公历日期。苏总倾向强硬。书中以午日冲时干宫，另称时干平台在兑，复排时干壬在坎。此书写兑宫丁加戊，与图一致。</p>" +
    "<small>两案同属壬戌时、阳遁七局。两书图中格留白，坤宫外圈丙壬。上图为邢总问事复排，中格丙。坤宫外圈按 W09 常排为壬丙，值符、值使同宫，按 W26 旬首入中主判为庚。仅供复盘，不列入普通择吉。</small>";
  const gods = meetingGods(c);
  if (gods) {
    replay.insertAdjacentHTML(
      "beforeend",
      '<details id="meetingGods"><summary>两张择日原问图 · 八神逐宫对照</summary>' +
        "<p>按原图从上到下、从左到右读八宫。两图所标八神均与天盘一致。</p>" +
        meetingGodTable(
          "邢总员工大会 · 2007-04-24 19:10 · 阳七局",
          gods.meeting
        ) +
        "<small>《实战技术揭秘》第419–420页。原图用单字标八神。正文以兑宫腾蛇取斜纹衣饰，以离宫九天取长远目标。</small>" +
        meetingGodTable("第五期择吉课 · 2005-08-01 9时 · 阴四局", gods.fifth) +
        "<small>W22 第1382–1404段另记课堂问局，署名 flynn。只记九时，按整点复排。题头记值符天英星落五宫，图中值符标在坤二。时干乙入中，地盘旬首壬在离九。</small>" +
        "<p>W22 第661段记择吉用地盘八神，W27 第638段记现在和将来以天盘为主。两张原问图保留原注。另排普通择吉时，按实务裁定，天盘或地盘任一见腾蛇即剔除该时方，所有涉及八神的格均按地盘判断。</p></details>"
    );
  } else
    replay.insertAdjacentHTML(
      "beforeend",
      "<p data-meeting-gods>两张原问图的八神待复核。</p>"
    );
  const select = v => {
    for (const btn of replay.querySelectorAll("[data-purpose]"))
      btn.setAttribute(
        "aria-pressed",
        String(+btn.dataset.purpose === v.target)
      );
    for (const cell of replay.querySelectorAll("[data-slot]"))
      cell.toggleAttribute("data-playing", +cell.dataset.slot === v.target);
    const row = gods?.meeting.rows.find(r => r.n === v.target);
    replay.querySelector("[data-meeting-note]").innerHTML =
      "<b>" +
      v.pillar +
      "日 · " +
      v.pillar[1] +
      "填实" +
      compass[v.target] +
      "</b><br>" +
      dayLabel(v.date) +
      "<p>" +
      v.note +
      "</p>" +
      (row
        ? `<small data-meeting-gods>原问图在${compass[row.n]}标“${row.printed}”，天盘为${row.sky}，地盘为${row.earth}。</small>`
        : "");
  };
  for (const btn of replay.querySelectorAll("[data-purpose]"))
    btn.onclick = () =>
      select(options.find(v => v.target === +btn.dataset.purpose));
  select(options[0]);
  box.append(replay);
}

// W21 ¶1239–1261 是一场有明确盘头的比赛。原案保留日干原宫，
// 客方逢空远转，只在独立案盘标记，不能改掉当前盘的通用伏吟走法。
function sportCase(text) {
  const c = chart("2005-10-02T19:17");
  const { a, b, crowd, comparison } = contestRoles(c, true);
  const transfer = route(c, b.n, false);
  if (
    c.pillars.join("") !== "乙酉乙酉己未甲戌" ||
    a.n !== 3 ||
    crowd.n !== 3 ||
    b.n !== 2 ||
    transfer.reason !== "空亡" ||
    transfer.dest !== 1
  )
    return "<p>原例盘面待复核。</p>";
  const label = n =>
    n === a.n
      ? "主队 · 观众"
      : n === b.n
        ? "客队"
        : n === transfer.dest
          ? "客转入"
          : "";
  return (
    '<details id="sportCase"><summary>教材盘 · 2005 年 10 月 2 日 19:17 · 时间冲突</summary><p data-case-time><strong>不计入赛前应期验证。</strong>当天足协杯半决赛首回合，新浪体育在 17:31 已刊出全场战报，早于教材问时。下列时刻均为北京时间，战报发布时间不作开球或终场时间。</p><p>' +
    c.pillars.join("　") +
    "</p>" +
    caseBoard(c, text, label) +
    '<div class="case-legend"><span>主队与观众 · ' +
    compass[a.n] +
    '</span><span data-guest data-start="' +
    compass[b.n] +
    '" data-end="' +
    compass[transfer.dest] +
    '"></span></div><div class="when-pick" role="group" aria-label="复盘阶段"><button type="button" data-stage="open" aria-pressed="true">开局</button><button type="button" data-stage="late" aria-pressed="false">后段</button></div>' +
    '<div aria-live="polite"><p data-play="open">开局按原宫，' +
    text(comparison) +
    "。日干己为主队，月干乙为客队。时干甲随值符，观众与主队同宫。<br><strong>半场战报 · 16:22</strong>　北京现代 0 比 1 山东鲁能。教材说主队开局占优，不能解读为主队先得分。</p>" +
    '<p data-play="late" hidden>后段只将客队从空宫坤转至坎，主队仍取震。' +
    text(contestPair(c, a.n, transfer.dest)) +
    "。原文另论子卯相刑，记客队后来居上。<br><strong>全场战报 · 17:31</strong>　北京现代 1 比 3 山东鲁能。客队先入两球，主队随后追回一球。教材与战报的终场比分相符，比分没有发生逆转。</p></div>" +
    "<small>W21 ¶1239–1261 与 W12 ¶840–863 为同一案例，仅供复盘。原述的刑与通用干刑标记有别，此处不套用个人伏吟转宫。</small></details>"
  );
}
export function bindCalendarReview(r, root, text, show) {
  const { data, c, positions } = r;
  if (data.bidNotice) {
    root.querySelector("article .lead").after(bidNoticePanel(r));
    return;
  }
  if (!data.studyYears && !data.meeting && !data.contest && !data.spectator)
    return;
  const box = document.createElement("section");
  box.id = "calendarReview";
  root.querySelector("article .lead").after(box);
  const row = (n, label) => {
    const cell = c.cells[n];
    return (
      '<button type="button" class="review-row" data-review="' +
      n +
      '" aria-controls="palaceInfo"><span>' +
      text(label) +
      "</span><span>" +
      compass[n] +
      " · " +
      coloredSymbol(cell.door) +
      " · " +
      coloredSymbol(cell.star, true) +
      " · " +
      cell.god +
      "</span></button>"
    );
  };
  const clear = result => {
    result.replaceChildren();
    const old = root.querySelector("[data-palace].current");
    if (old) {
      old.classList.remove("current");
      old.setAttribute("aria-current", "false");
      root.querySelector("#palaceInfo").replaceChildren();
    }
  };
  if (data.studyYears) {
    const { years, family } = studyHistory(r);
    const spans = studySpans(years);
    const child = positions[0];
    const learner = data.target === "self" ? "考生" : "孩子";
    const stamp = ms =>
      new Date(Math.ceil(ms / 1000) * 1000 + 8 * 3600000)
        .toISOString()
        .slice(0, 19)
        .replace("T", " ");
    const label = v =>
      v.year +
      " " +
      v.pillar +
      (v.offset === 0 ? " · 当年" : v.offset === 1 ? " · 次年" : "");
    const limits = (label, spot) =>
      spot.marks.length
        ? "<small>" +
          text(label + spot.name + "宫见" + spot.marks.join("、") + "。") +
          "</small>"
        : "";
    const interval = ({ n, start, end, rows }) => {
      const view = studyYearContext(c, child, rows[0]);
      const shared = rows.length > 1;
      const name = shared
        ? rows.map(v => v.pillar[1]).join("、") + "连续两年同宫"
        : "";
      const match = n === child.n ? "与" + learner + "原宫相同" : "";
      const head = [name, match, n === data.studyFu ? "年支与天辅同宫" : ""]
        .filter(Boolean)
        .join("，");
      const range =
        stamp(start) +
        (end === null ? " 起，终点超出历法范围" : " 至 " + stamp(end));
      return (
        '<section class="study-span">' +
        (head ? "<b>" + text(head) + "</b>" : "") +
        rows.map(v => row(n, label(v))).join("") +
        "<small>" +
        range +
        "</small>" +
        (view.same ? "" : limits("年支所到的", view.annual)) +
        "</section>"
      );
    };
    // W09 女儿例与第十讲分列，只提示材料差异，不把异文写回四害。
    const first = studyYearContext(c, child, years[0]);
    const hasVariant = child.stem === "乙" && spans.some(v => v.n === 6);
    const variant =
      '<details class="study-variant"><summary>乙与西北方的两种说法</summary><p>王氏原书第 5297 段在这例中按乙入乾墓解读。第十讲 10:36–11:30 取乙入坤墓。本盘沿用第十讲，年支到西北不据此判学生入墓。</p></details>';
    box.innerHTML =
      "<h3>学业 · 逐年对照</h3><p>" +
      learner +
      "取" +
      text(child.stem) +
      "，原宫在" +
      compass[child.n] +
      "。每年另看年支落在这张问事盘的哪一宫。点一行查看原盘。</p>" +
      limits(learner + "原宫", first.student) +
      "<small>刑、墓只指所标天干。宫内有四害时，不凭吉格判好。</small><p>按立春分年，连续落在同一宫的年份合看一段。按北京时间列交节后首个整秒，含起点、不含终点。</p>" +
      (years[0].offset > 0
        ? "<p>逐年表从 1901 年立春开始。问时尚未交立春，表中只列次年。</p>"
        : "") +
      spans.map(interval).join("") +
      (hasVariant ? variant : "") +
      '<div class="when-pick"><label>核对记录<select id="studyModePick"><option value="time">已知准确时刻（省秒按零秒）</option><option value="minute">已知日期，只知时分</option><option value="date">只知公历日期</option><option value="month">只知公历月份</option><option value="year">已知立春年</option><option value="pillar">只知干支年</option></select></label>' +
      '<label>北京时间<input id="studyTime" type="datetime-local" step="1" min="1901-01-01T00:00" max="2099-12-31T23:59:59"></label>' +
      '<label hidden>北京时间（只知时分）<input id="studyMinute" type="datetime-local" step="60" min="1901-01-01T00:00" max="2099-12-31T23:59"></label>' +
      '<label hidden>公历日期<input id="studyDate" type="date" min="1901-01-01" max="2099-12-31"></label>' +
      '<label hidden>公历月份<input id="studyMonth" type="month" min="1901-01" max="2099-12" placeholder="例如 2027-06"></label>' +
      '<label hidden>立春年（1901–2099）<input id="studyYear" inputmode="numeric" placeholder="例如 2008"></label>' +
      '<label hidden>干支年<select id="studyPillar"><option value="">请选择</option></select></label></div>' +
      '<div id="studyResult" aria-live="polite"></div>' +
      "<small>可核对转学、学习节奏和考试记录，不由年支推断录取日期或分数。W09 ¶1523、5240、5297–5300、5367、5382。</small>";
    // W09 ¶5367 的四年回顾只使用已经走完的立春年。
    function historyButton(v) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.year = String(v.year);
      button.setAttribute("aria-controls", "studyResult palaceInfo");
      button.textContent = "核对 " + v.year + " " + v.pillar;
      button.onclick = () => {
        if (!box.isConnected) return;
        chooseYear(v.year);
        result.querySelector(".review-row")?.click();
      };
      return button;
    }
    const past = years.filter(r => r.offset < 0);
    const hasHistory = past.length >= 2;
    if (hasHistory) {
      const groups = studySpans(past);
      const history = document.createElement("details");
      history.id = "studyHistory";
      const summary = document.createElement("summary");
      summary.textContent =
        "回看 " +
        past[0].year +
        " 至 " +
        past.at(-1).year +
        " · " +
        past.length +
        " 年落入 " +
        groups.length +
        " 宫";
      const lines = document.createElement("div");
      lines.className = "history-lines";
      const marks = [[child.n, learner]];
      for (const group of groups) {
        const { n, rows } = group;

        marks.push([n, rows.map(v => v.pillar[1]).join("、")]);
        const line = document.createElement("p");
        line.textContent =
          rows.map(v => v.year + " " + v.pillar).join("、") +
          " · " +
          studyPalaceLine(c, n) +
          "。";
        lines.append(line);
        for (const v of rows) lines.append(historyButton(v));
      }
      const note = document.createElement("small");
      note.textContent =
        "按立春年对照历年学习记录。相邻两年同宫，宫内组合只看一次。年支落宫不能代替实际成绩。";
      // 同一盘头和子女取用下，分别用历年按钮核实原文与相对年份。
      if (
        data.target === "son" &&
        data.studyFu === 9 &&
        child.stem === "己" &&
        child.n === 7 &&
        c.time === "2006-05-14T14:08"
      )
        note.textContent +=
          "《实战技术揭秘》第 382–384 页盘头记 14:08，叙事写上午。W09 第 5240 段与纸本均把“三年前”写作 2002 壬午。按 2006 年回推三年是 2003 癸未。请分别核对两年，不能把午年离宫的组合移到未年坤宫。";
      history.append(
        summary,
        reviewBoard(c, "历年年支与学生原宫", marks),
        lines,
        note
      );
      box.append(history);
    }
    if (family) {
      const check = document.createElement("details");
      check.id = "studyFamily";
      const summary = document.createElement("summary");
      summary.textContent = "亲子与学业 · 上一立春年和当年";
      const note = document.createElement("p");
      note.textContent = family.text;
      const groups = studySpans(family.recent);
      check.append(
        summary,
        reviewBoard(c, "亲子原宫与近两年", [
          [family.child, "孩子"],
          [family.parent, "来问者"],
          ...groups.map(g => [g.n, g.rows.map(v => v.pillar[1]).join("、")]),
        ]),
        note
      );
      for (const group of groups) {
        const line = document.createElement("p");
        line.textContent =
          group.rows.map(v => v.year + " " + v.pillar).join("、") +
          " · " +
          studyPalaceLine(c, group.n);
        check.append(line, ...group.rows.map(historyButton));
      }
      const source = document.createElement("p");
      source.textContent =
        (hasHistory
          ? "此处含问事当年，与上方回顾有重叠。"
          : "此处只列上一立春年和问事当年。") +
        "年支同宫只看一次。王氏原例按未申酉戌回顾四年，另以戌亥看近两年。家长回述了学习分心的情况，未给出考试成绩或录取时间（W09 ¶5367–5383）。";
      check.append(source);
      box.append(check);
    }
    const mode = box.querySelector("#studyModePick"),
      result = box.querySelector("#studyResult");
    const roles = [];
    function option(person, id, tag, pillar, source) {
      if (!person) return;
      const label = document.createElement("label");
      const pick = document.createElement("input");
      pick.type = "checkbox";
      pick.id = id;
      pick.setAttribute("aria-controls", "studyResult");
      const key = pillar + person.stem;
      label.append(pick, tag + " · 问时" + key + "（W09 ¶" + source + "）");
      result.before(label);
      roles.push({ person, pick, key, tag, pillar });
    }
    option(data.classTeacher, "studyTeacher", "班主任", "年干", "5278");
    option(data.schoolPeer, "studyPeer", "同校竞争者", "月干", "5258");
    if (data.schoolPeer) result.after(peerExample());
    function showContext(section, title, match) {
      const chosen = roles.filter(x => x.pick.checked);
      const marks = [[child.n, learner]];
      if (match) marks.push([match.n, "年支" + match.pillar[1]]);
      if (match?.month)
        marks.push([match.month.n, "月支" + match.month.pillar[1]]);
      if (data.studyFu) marks.push([data.studyFu, "天辅参考"]);
      for (const { person, tag, key } of chosen)
        marks.push([person.n, tag + "·" + key]);
      section.append(reviewBoard(c, title, marks));
      if (match) {
        const reading = document.createElement("p");
        reading.className = "study-reading";
        reading.textContent = studyReading(c, child, match, data.studyFu);
        section.append(reading);
      }
      if (!match && !chosen.some(x => x.person.n === child.n))
        section.insertAdjacentHTML(
          "beforeend",
          limits(learner + "原宫", first.student)
        );
      const same =
        chosen.length === 2 && chosen[0].person.n === chosen[1].person.n;
      for (const { person, tag, pillar, pick } of chosen) {
        const note = document.createElement("p");
        note.className =
          pick.id === "studyPeer" ? "peer-reading" : "teacher-reading";
        if (same && pick.id === "studyPeer") {
          note.textContent =
            "班主任与同校竞争者同宫，问时月干" +
            person.stem +
            (person.stem === "甲" ? "随值符" : "") +
            "，不重复计算。" +
            person.observation;
          section.append(note);
          continue;
        }
        const overlap = [];
        if (match?.n === person.n) overlap.push("年支");
        if (match?.month?.n === person.n) overlap.push("月支");
        note.textContent =
          tag +
          "　" +
          person.text +
          (overlap.length
            ? "所查" +
              overlap.join("、") +
              "与问时" +
              pillar +
              "同宫，不重复计算。"
            : "");
        section.append(note);
      }
    }
    const fields = {
      time: box.querySelector("#studyTime"),
      minute: box.querySelector("#studyMinute"),
      date: box.querySelector("#studyDate"),
      month: box.querySelector("#studyMonth"),
      year: box.querySelector("#studyYear"),
      pillar: box.querySelector("#studyPillar"),
    };
    for (let i = 0; i < 60; i++) {
      const { stem, branch } = ganzhiFromIndex(i);
      fields.pillar.add(new Option(stem + branch, stem + branch));
    }
    const reset = () => {
      clear(result);
      for (const el of box.querySelectorAll(".study-span[data-selected]"))
        el.removeAttribute("data-selected");
      for (const el of box.querySelectorAll(".study-span [aria-pressed=true]"))
        el.setAttribute("aria-pressed", "false");
    };
    let activeStage;
    // 零秒的精确时刻与秒数不详的整分钟在浏览器内可能是同一个字符串。
    const sameRecord = (entry, field) =>
      entry.value === field.value &&
      Boolean(entry.minuteOnly) === (field === fields.minute);
    function editRecord(field) {
      if (field !== fields[mode.value]) return;
      activeStage = undefined;
      render(field);
    }
    const syncPartial = new Map();
    for (const field of [fields.time, fields.minute, fields.date, fields.month])
      syncPartial.set(
        field,
        watchPartialInput(field, () => editRecord(field))
      );
    function pickMode() {
      activeStage = undefined;
      for (const el of Object.values(fields)) {
        el.value = "";
        syncPartial.get(el)?.();
        el.parentElement.hidden = el !== fields[mode.value];
      }
    }
    const buttons = Array.from(box.querySelectorAll(".study-span .review-row"));
    result.onclick = e => {
      const current = e.target.closest(".review-row");
      if (!current) return;
      result.querySelector("[aria-current]")?.removeAttribute("aria-current");
      current.setAttribute("aria-current", "true");
    };
    function renderMatch(match, index, caption) {
      const { pillar, n, month } = match;
      const view = studyYearContext(c, child, match);
      if (index >= 0) {
        box.querySelectorAll(".study-span")[index].dataset.selected = "true";
        const i = years.findIndex(v => v.pillar === pillar);
        if (i >= 0) buttons[i].setAttribute("aria-pressed", "true");
      }
      const section = document.createElement("div");
      section.innerHTML =
        row(n, pillar + "年 · 与" + learner + (view.same ? "同宫" : "分宫")) +
        (caption ? "<small>" + text(caption) + "</small>" : "") +
        limits(
          view.same ? learner + "与年支同在" : learner + "原宫",
          view.student
        ) +
        (view.same ? "" : limits("年支所到的", view.annual)) +
        (view.variant && !hasVariant && !result.querySelector(".study-variant")
          ? variant
          : "");
      if (month) {
        const same = month.n === child.n;
        const note = same
          ? "与" + learner + "同宫"
          : month.n + child.n === 10
            ? "在" + learner + "对宫"
            : "与" + learner + "分宫";
        section.insertAdjacentHTML(
          "beforeend",
          row(month.n, month.pillar + "月 · " + note) +
            (same || n === month.n
              ? ""
              : limits("月支所到的", {
                  name: c.cells[month.n].name,
                  marks: month.marks,
                }))
        );
      }
      showContext(
        section,
        "学业原局 · " + pillar + "年" + (month ? month.pillar + "月" : ""),
        match
      );
      result.append(section);
    }
    function render(field) {
      reset();
      const value = field.value.trim();
      if (!value) {
        if (!field.validity.badInput && roles.some(x => x.pick.checked))
          showContext(result, "学业原局 · 问时对照");
        return;
      }
      const at = ms =>
        spans.findIndex(v => ms >= v.start && (v.end === null || ms < v.end));
      const outside = i =>
        i < 0 ? "记录在上表时段之外，仅核对年支落宫。" : "";
      // 立春前后即使同宫，也要按每段的实际起点判断是否在逐年表内。
      const renderPart = part => {
        const i = at(part.start);
        const range =
          field === fields.time
            ? ""
            : stamp(part.start) + " 至 " + stamp(part.end) + "。";
        renderMatch(
          part,
          i,
          range + (i < 0 ? "记录在上表时段之外，仅核对年支和月支落宫。" : "")
        );
      };
      try {
        if (activeStage?.limited && sameRecord(activeStage, field)) {
          const hint = document.createElement("p");
          hint.textContent =
            activeStage.label +
            " · 按同次考试先后缩小范围，以下为可能时段，终点不含在内。";
          result.append(hint);
          activeStage.parts.forEach(renderPart);
        } else if (field === fields.month) {
          const parts = checkStudyMonth(c, value);
          const hint = document.createElement("p");
          hint.textContent =
            "本月交" +
            parts[1].month.jie +
            "，按北京时间分两段。两图均沿用问事原盘，月支只标位置。同宫不重复计，不能据此断录取。";
          result.append(hint);
          parts.forEach(renderPart);
        } else if ([fields.date, fields.time, fields.minute].includes(field)) {
          const minuteOnly = field === fields.minute;
          const parts = studyRecord(c, value, minuteOnly);
          if (parts.length === 2) {
            const hint = document.createElement("p");
            hint.textContent =
              (minuteOnly ? "这一分钟交" : "当日交") +
              parts[1].month.jie +
              (parts[0].pillar === parts[1].pillar
                ? "，换月不换年。"
                : "，年柱与月柱同时更换。") +
              "时刻未定，分别核对交节前后。";
            result.append(hint);
          }
          parts.forEach(renderPart);
        } else if (field === fields.year) {
          if (!/^\d{4}$/.test(value)) throw Error("请填写四位立春年份");
          const match = checkStudyYear(c, { lichunYear: Number(value) });
          const i = at(match.start);
          renderMatch(
            match,
            i,
            stamp(match.start) +
              (match.end === null
                ? " 起，终点超出历法范围"
                : " 至 " + stamp(match.end)) +
              "。" +
              outside(i)
          );
        } else {
          renderMatch(
            checkStudyYear(c, { pillar: value }),
            -1,
            "同一干支每六十年重复一次，仅核对年支落宫，不指定年份。"
          );
        }
      } catch (e) {
        reset();
        result.textContent = e.message;
      }
    }
    if (data.studyMode === "exam") {
      result.before(
        examComparison(
          c,
          child,
          learner,
          () => {
            const value = fields[mode.value].value;
            if (mode.value === "minute" && value) return { minute: value };
            return ["time", "date", "month"].includes(mode.value) ? value : "";
          },
          entry => {
            const { value } = entry;
            mode.value = entry.minuteOnly
              ? "minute"
              : value.includes("T")
                ? "time"
                : value.length === 7
                  ? "month"
                  : "date";
            pickMode();
            const field = fields[mode.value];
            field.value = value;
            syncPartial.get(field)();
            activeStage = entry;
            render(field);
            result.scrollIntoView({ block: "nearest" });
          },
          (entries, saved) => {
            const key = saved ?? activeStage?.key;
            if (!key) return;
            activeStage = entries.find(e => e.key === key);
            const field = fields[mode.value];
            if (!activeStage || !sameRecord(activeStage, field)) {
              activeStage = undefined;
            }
            render(field);
          }
        )
      );
    }
    function chooseYear(year) {
      if (!box.isConnected) return;
      mode.value = "year";
      pickMode();
      fields.year.value = String(year);
      render(fields.year);
    }
    buttons.forEach((button, i) => {
      button.setAttribute("aria-controls", "studyResult palaceInfo");
      button.setAttribute("aria-pressed", "false");
      button.onclick = () => chooseYear(years[i].year);
    });
    const change = studyTransition(c, child);
    if (change) {
      const { span, next, before, after } = change;
      const review = document.createElement("details");
      review.id = "studyTransition";
      const line = (tag, str) => {
        const el = document.createElement(tag);
        el.textContent = str;
        review.append(el);
        return el;
      };
      line("summary", "学习节奏 · 从问时看下一次年支换宫");
      const marks = [
        [child.n, learner],
        [before.annual.n, span.map(v => v.pillar[1]).join("、")],
      ];
      if (next) marks.push([next.n, next.pillar[1]]);
      review.append(reviewBoard(c, "学生原宫与年支落点", marks));
      if (before.student.marks.length && !before.same && !after?.same)
        line(
          "p",
          learner +
            "原宫在" +
            before.student.name +
            "，见" +
            before.student.marks.join("、") +
            "，不以吉论。"
        );
      const describe = (years, context) => {
        const { annual, same } = context;
        const cell = c.cells[annual.n];
        const parts = [
          years.map(v => v.year + " " + v.pillar).join("、"),
          cell.name + "宫",
          cell.god + "、天" + cell.star + "、" + cell.door + "门",
        ];
        if (same) parts.push("与学生同宫");
        else if (annual.n + child.n === 10) parts.push("在学生对宫");
        if (annual.marks.length)
          parts.push(annual.marks.join("、") + "，不以吉论");
        line("p", parts.join(" · "));
      };
      describe(span, before);
      if (span.length > 1)
        line("small", "连续两个立春年落在同一宫，宫内组合只看一次。");
      if (next) {
        line(
          "p",
          "北京时间 " +
            stamp(next.start) +
            " 起，年支改入" +
            after.annual.name +
            "宫。"
        );
        describe([next], after);
        const pick = line(
          "button",
          "查看 " + next.year + " " + next.pillar + " 年原盘"
        );
        pick.type = "button";
        pick.setAttribute("aria-controls", "studyResult palaceInfo");
        pick.onclick = () => {
          if (!box.isConnected) return;
          chooseYear(next.year);
          result.querySelector(".review-row")?.click();
        };
      } else line("p", "下一次换宫超出历法范围。");
      line(
        "small",
        "这是年支位置的变化，可对照学习记录，不能据此确定转学或录取时间。"
      );
      if (child.stem === "乙" && before.annual.n === 6 && next?.n === 1)
        line(
          "small",
          "原例对照 · 《实战技术揭秘》第 393–396 页盘头为 2007 年 4 月 27 日 14:16。W09 ¶5297–5300 记戌亥同乾，亥年之后子入坎，原断 2008 年趋稳。第 5318 段是三个月后的回访，当时仍在办理转学，不能据此验证全年。原例年份不代入本盘。"
        );
      box.append(review);
    }
    if (data.studyMode === "exam" && ["son", "daughter"].includes(data.target))
      box.append(schoolReview(c, child, r.roles.client, data.target));
    box.oninput = event => {
      if (event.target === mode) {
        pickMode();
        render(fields[mode.value]);
        return;
      }
      if (roles.some(x => x.pick === event.target)) render(fields[mode.value]);
      else editRecord(event.target);
    };
  } else if (data.meeting) {
    box.innerHTML =
      '<h3>会议 · 日期与实方</h3><p>已知会议日期和实际方向时，可核对日支是否填实该方。座位不代入。</p><div class="when-pick"><label>会议日期<input type="date" min="1901-01-01" max="2099-12-31" id="meetingDate"></label><label>北京时间（选填）<input type="time" id="meetingClock"></label><label>实际方位<select id="meetingDirection"><option value="">请选择</option>' +
      ring
        .map(n => '<option value="' + n + '">' + compass[n] + "</option>")
        .join("") +
      '</select></label></div><div id="meetingResult" aria-live="polite"></div><small>未填时间按当日中午核对。22:55 起交次日。仅核对日支，不作吉日推荐。W09 ¶5510。</small>';
    bindMeetingCase(box, text);
    if (data.target === "self") box.append(friendReview(c));
    bindSeatCases(box);
    const date = box.querySelector("#meetingDate"),
      clock = box.querySelector("#meetingClock"),
      direction = box.querySelector("#meetingDirection"),
      result = box.querySelector("#meetingResult");
    box.oninput = event => {
      // 同栏的课例不重绘会议实方。时间残缺检查仍可无事件调用。
      if (event && ![date, clock, direction].includes(event.target)) return;
      clear(result);
      if (!date.value || !direction.value) return;
      try {
        if (clock.validity.badInput) throw Error("请填完整的会议时间");
        const {
          first: v,
          last,
          matches,
        } = meetingCycle(
          c,
          date.value,
          Number(direction.value),
          clock.value || undefined
        );
        result.innerHTML = row(
          v.n,
          (clock.value >= "22:55" ? "已换次日日柱 · " : "") +
            v.pillar +
            "日 · " +
            (v.match ? "填实" : "未填实") +
            compass[v.target]
        );
        const place = c.cells[v.target];
        const marks = palaceLabels(v.target, place, c.chief);
        if (marks.length) {
          const limit = document.createElement("small");
          limit.textContent =
            "填实只表示日支落在实方。" +
            place.name +
            "宫" +
            marks.join("、") +
            "，不以吉论。";
          result.append(limit);
        }
        const cycle = document.createElement("details");
        cycle.id = "meetingCycle";
        const summary = document.createElement("summary");
        summary.textContent =
          compass[v.target] + "填实日 · " + date.value + " 至 " + last;
        const note = document.createElement("p");
        note.textContent =
          "从所填日期起查最多十二天，每天按北京时间 " +
          (clock.value || "12:00") +
          (clock.value >= "22:55" ? " 取次日日柱。" : " 取当日日柱。") +
          "下列日界含起点、不含终点，仅对照原盘方位。";
        cycle.append(summary, note);
        if (!matches.length) cycle.append("已到历法上限，范围内没有填实日。");
        for (const m of matches)
          cycle.insertAdjacentHTML(
            "beforeend",
            row(v.target, m.date + " · " + m.pillar + "日") +
              "<small>" +
              dayLabel(m.date, clock.value) +
              "</small>"
          );
        result.append(
          reviewBoard(c, "会议 · 当前问事盘", [
            [v.target, "实方"],
            [v.n, "日支" + v.pillar[1]],
          ]),
          cycle
        );
      } catch (e) {
        result.textContent = e.message;
      }
    };
    watchPartialInput(clock, box.oninput);
  } else if (data.spectator) {
    box.innerHTML =
      "<h3>球迷提问原案</h3><p>只回看原案的开局和后段，不套用到当前问事盘。</p>" +
      sportCase(text);
  } else {
    const { a, b, crowd, comparison, solo } = data.contest;
    box.innerHTML =
      "<h3>竞赛 · 原宫对照</h3>" +
      (solo
        ? '<div class="when-pick"><label>哪一方离赛场较近？<select id="contestNear"><option value="unknown">场地或距离未核实</option><option value="first">第一方较近</option><option value="second">第二方较近</option><option value="equal">双方等距</option></select></label></div>'
        : "") +
      '<div id="contestRound" aria-live="polite"></div><small>W09 ¶5468。点一行回看问事原盘。不能据此判定胜负或转折时间。</small>' +
      sportCase(text);
    const result = box.querySelector("#contestRound");
    const select = box.querySelector("#contestNear");
    const update = () => {
      const labels = contestLabels(data.contest, select?.value);
      const audience = row(crowd.n, crowd.label + " · 时" + crowd.stem);
      if (!labels) {
        result.innerHTML =
          "<p>距离不明或相等，暂不分主客。近场一方取日干，远场一方取月干。</p>" +
          audience;
        result.append(
          reviewBoard(c, "竞赛 · 当前问事盘", [[crowd.n, crowd.label]])
        );
        return;
      }
      const shared = [a, b].filter(x => x.n === crowd.n);
      const note =
        shared.length === 2
          ? "赛场与双方同宫，仍保留三个角色。"
          : shared.length
            ? "赛场与" + (shared[0] === a ? "日" : "月") + "干同宫。"
            : "赛场另看。";
      result.innerHTML =
        row(a.n, labels[0] + " · 日" + a.stem) +
        row(b.n, labels[1] + " · 月" + b.stem) +
        audience +
        "<p>" +
        text(comparison) +
        "。" +
        note +
        "</p>" +
        (data.contest.limits.length
          ? "<small>" +
            text(data.contest.limits.join("，")) +
            "。原宫受限，不计助力。</small>"
          : "");
      result.append(
        reviewBoard(c, "竞赛 · 当前问事盘", [
          [a.n, labels[0]],
          [b.n, labels[1]],
          [crowd.n, crowd.label],
        ])
      );
    };
    if (select)
      select.oninput = () => {
        clear(result);
        update();
      };
    update();
  }
  if (data.contest || data.spectator) {
    box.insertAdjacentHTML(
      "beforeend",
      '<div id="contestClock"><h3>当前问事 · 赛程核对</h3><p>问时 ' +
        text(c.time.replace("T", " ")) +
        '（北京时间）。只填已发生的赛程，未终场请留空。勿填预告或报道时间。默认按准确时刻核对，省秒按零秒。秒数不详时请勾选对应项。</p><div class="when-pick"><label>实际开赛<input type="datetime-local" step="1" id="contestStart"></label><label>实际终场（选填）<input type="datetime-local" step="1" id="contestEnd"></label></div><div class="wrap"><label><input type="checkbox" id="startMinute">开赛只知时分</label><label><input type="checkbox" id="endMinute">终场只知时分</label></div><p id="contestPhase" aria-live="polite"></p></div>'
    );
    const start = box.querySelector("#contestStart");
    const end = box.querySelector("#contestEnd");
    const phase = box.querySelector("#contestPhase");
    const startMinute = box.querySelector("#startMinute");
    const endMinute = box.querySelector("#endMinute");
    const updatePhase = () => {
      try {
        if (end.validity.badInput || start.validity.badInput)
          throw Error("请填写完整的北京时间");
        phase.textContent = start.value
          ? contestStage(c, start.value, end.value, Date.now(), {
              startMinute: startMinute.checked,
              endMinute: endMinute.checked,
            })
          : end.value
            ? "请先核实开赛时间。"
            : "";
      } catch (error) {
        phase.textContent = error.message;
      }
    };
    for (const [input, minute] of [
      [start, startMinute],
      [end, endMinute],
    ]) {
      // 只切换精度时保留原秒数。一旦改填日期或时分，就不能把旧秒数带到新记录。
      let exact = "";
      input.oninput = () => {
        exact = "";
        updatePhase();
      };
      const sync = watchPartialInput(input, input.oninput);
      minute.onchange = () => {
        if (input.validity.badInput) {
          minute.checked = !minute.checked;
          updatePhase();
          return;
        }
        if (minute.checked) {
          exact = input.value;
          input.value = exact.slice(0, 16);
          input.step = "60";
        } else {
          input.step = "1";
          if (exact) input.value = exact;
        }
        sync();
        updatePhase();
      };
    }
    if (c.method === "yinpan" && c.purpose === "question" && !c.manual)
      box.append(bidCases());
    if (data.contest) box.append(bidPanel(c));
    const replay = box.querySelector("#sportCase");
    if (replay) {
      const stage = late => {
        const guest = replay.querySelector("[data-guest]");
        guest.textContent = late
          ? "客队转入 · " + guest.dataset.end
          : "客队 · " + guest.dataset.start;
        for (const btn of replay.querySelectorAll("[data-stage]"))
          btn.setAttribute(
            "aria-pressed",
            String((btn.dataset.stage === "late") === late)
          );
        for (const note of replay.querySelectorAll("[data-play]"))
          note.hidden = (note.dataset.play === "late") !== late;
        for (const cell of replay.querySelectorAll("[data-n]")) {
          const n = Number(cell.dataset.n);
          cell.toggleAttribute("data-playing", n === 3 || n === (late ? 1 : 2));
          if (n === 1)
            cell.querySelector(".qf-note").textContent = late ? "客转入" : "";
          if (n === 2)
            cell.querySelector(".qf-note").textContent = late
              ? "客原宫"
              : "客队";
        }
      };
      replay.onclick = e => {
        const button = e.target.closest("[data-stage]");
        if (button) stage(button.dataset.stage === "late");
      };
      stage(false);
    }
  }
  box.onclick = e => {
    const item = e.target.closest("[data-review]");
    if (item && box.isConnected) show(Number(item.dataset.review));
  };
}
