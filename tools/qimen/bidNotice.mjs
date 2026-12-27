import { beijingTimeBasis } from "../../shared/bazi/yinBirth.ts";
import { yinpanDaySpan } from "./timing.mjs";
import { route } from "./read.mjs";
import { branchPalace } from "./chart.mjs";
import { checkedQuestionChart } from "./election.mjs";
import { reviewBoard } from "./reviewBoard.mjs";

// W06 ¶116、414，2026-12-27 裁定。遥测取来人的月干，竞标对手取日干。
// 两方原宫只用来对照标事远转所到之处。日支冲填仍查标事原宫。
export function bidNoticeMatch({ c: input, roles, data }) {
  if (
    data?.bidNotice !== true ||
    data.target !== "self" ||
    input?.method !== "yinpan" ||
    input.purpose !== "question" ||
    input.manual ||
    roles?.present !== false ||
    roles.client?.pillar !== "月干"
  )
    return null;
  const c = checkedQuestionChart(input);
  const [, month, day, hour] = c.pillars;
  const self = roles.client.n,
    rival = c.locate(day[0]),
    matter = c.locate(hour[0]);
  if (
    roles.client.stem !== month[0] ||
    self !== c.locate(month[0]) ||
    roles.client.base !== input.cells[self] ||
    roles.focus?.base !== input.cells[self] ||
    roles.focus.n !== self ||
    roles.focus.stem !== month[0] ||
    roles.focus.present !== false
  )
    throw Error("来问者与遥测问标原盘不符");
  const branch = branchPalace(day[1]);
  const clash = branch + matter === 10;
  const turn = route(c, matter, false);
  const dest = turn.dest;
  const same = self === rival;
  const contact =
    dest === self ? (same ? "双方" : "我方") : dest === rival ? "对手" : "";
  // W14 ¶986–988 只给“今天”，按问事阴盘日界取问后余段。局数和门不作取期条件。
  const related =
    day[1] === "申" &&
    hour[0] === "乙" &&
    matter === 8 &&
    clash &&
    turn.method === "远空" &&
    dest === 6 &&
    contact === "我方";
  const end = related
    ? yinpanDaySpan(beijingTimeBasis(c.time).utcMs).endExclusive
    : null;
  return {
    self,
    rival,
    matter,
    branch,
    clash,
    dest,
    move: turn.method,
    same,
    contact,
    candidate: end
      ? { after: c.time.replace("T", " "), endExclusive: end }
      : null,
  };
}

export function bidNoticePanel(r) {
  const { c } = r;
  const box = document.createElement("details");
  box.id = "bidNotice";
  const line = (tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    box.append(el);
  };
  line("summary", "本人电话问标 · 核对双方与获讯时间");
  box.ontoggle = () => {
    if (!box.open || box.childElementCount > 1) return;
    let info;
    try {
      info = bidNoticeMatch(r);
    } catch (error) {
      line("p", error.message);
      return;
    }
    if (!info) return;
    const {
      self,
      rival,
      matter,
      branch,
      clash,
      dest,
      move,
      same,
      contact,
      candidate,
    } = info;
    const [, month, day, hour] = c.pillars;
    const palace = n => c.cells[n].name + "宫";
    line(
      "p",
      "仅限投标一方本人来电。按遥测，我方取月干" +
        month[0] +
        "在" +
        palace(self) +
        "，对手取日干" +
        day[0] +
        "在" +
        palace(rival) +
        "。" +
        (same ? "双方原宫相同，不能单凭宫位分出哪一方。" : "")
    );
    const marks = [
      [self, "我方"],
      [rival, "对手"],
      [matter, "标事"],
      [branch, day[1] + "日"],
    ];
    if (dest !== matter) marks.push([dest, "转入"]);
    box.append(
      reviewBoard(
        c,
        c.time.replace("T", " ") +
          " · " +
          c.pillars.join(" ") +
          " · " +
          c.dun +
          c.ju +
          "局",
        marks
      )
    );
    line(
      "p",
      "标事取时干" +
        hour[0] +
        "在" +
        palace(matter) +
        "，" +
        (dest === matter
          ? "留在原宫"
          : (move === "远空" ? "远空转" : move + "到") + palace(dest)) +
        "，" +
        (contact ? "与" + contact + "同宫" : "与双方分宫") +
        "。"
    );
    line(
      "p",
      "日支" +
        day[1] +
        "在" +
        palace(branch) +
        "，" +
        (clash
          ? "与标事原宫相冲"
          : branch === matter
            ? "与标事原宫同宫"
            : "与标事原宫不同宫，也不相冲") +
        "。" +
        (candidate
          ? "申日冲艮，时乙远转到我方所在的乾宫。"
          : "此盘不符合原例的取期条件，不列获讯日期。")
    );
    if (candidate) {
      line(
        "strong",
        "获讯候选 · 北京时间 " +
          candidate.after +
          " 后至 " +
          candidate.endExclusive +
          " 前"
      );
      line(
        "p",
        "只取提问后本日剩余时段。22:55 是阴盘换日界线，原例未指定钟点，也不据此判断开标时间或中标结果。"
      );
    }
    line(
      "small",
      "W06 第 116、414 段按电话来问对调日月。原例对读 · 2006 年 2 月 12 日巳时。W14 第 986–988 段与《帝王之术》第 278 页同案，仍以日干为己，原图阳七局，乾临值符、伤门。书中据申日冲艮断当日有消息，只记当晚获讯。原例复排阳六局，时乙在震，申日未直接冲填标事原宫。"
    );
  };
  return box;
}
