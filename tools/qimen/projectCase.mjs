import { branchPalace, chart, palace, ring } from "./chart.mjs";
import { route } from "./read.mjs";
import { reviewBoard } from "./reviewBoard.mjs";
import {
  findSurroundingJie,
  formatLocal,
} from "../../shared/bazi/solarTerms.ts";

// 《帝王之术·凤麟奇门风水学》纸页270–273，同一次面问的三件事。
// 书中只记丁亥时。复排只用于本例，不把书中日期用作当前项目或择吉的输入。
export function projectCase() {
  const board = chart("2006-03-17T22:00", "yinpan");
  const self = board.locate(board.pillars[2][0]);
  const monthPalace = branchPalace(board.pillars[1][1]);
  const contract = board.locate(board.pillars[3][0]);
  const gate = ring.find(n => board.cells[n].door === "开");
  const capital = board.locate("戊");
  const shift = route(board, gate, true);
  if (
    board.pillars.join("") !== "丙戌辛卯乙巳丁亥" ||
    board.dun !== "阳" ||
    board.ju !== 7 ||
    self !== 7 ||
    monthPalace + self !== 10 ||
    contract !== 3 ||
    gate !== 2 ||
    capital !== 2 ||
    shift.reason !== "空亡" ||
    shift.dest !== 4
  )
    throw Error("复排与书中用宫有别，暂不标注原案。");
  const term = month => {
    const { next } = findSurroundingJie(Date.UTC(2006, month - 1, 1));
    return (
      next.name + " " + formatLocal(Math.ceil(next.utcMs / 1000) * 1000, 480)
    );
  };
  return {
    board,
    marks: [
      [self, "本人乙"],
      [contract, "文书丁"],
      [gate, "开门"],
      [capital, "资金戊"],
      [shift.dest, "开门近转"],
    ],
    // 只回指书中实际取用的宫。资金与开门同宫，书中未说资金也转看巽宫。
    stageMarks: [
      [
        [self, "本人乙"],
        [contract, "文书丁"],
        [monthPalace, "月令卯"],
      ],
      [
        [gate, "开门空亡"],
        [shift.dest, "近转定时"],
      ],
      [[capital, "资金戊"]],
    ],
    stages: [
      [
        "签约",
        "时干丁在" +
          palace(contract) +
          "宫，原书以丁看文书，结合卯月冲日干所在的" +
          palace(self) +
          "宫，主张争取在辰月前签下。",
        "书中以4月5日为界。按北京时间，交节后首个整秒为" +
          term(4) +
          "。回访只记进入辰月时已经签约，未记签字日时。",
      ],
      [
        "开工",
        "开门在" +
          palace(gate) +
          "宫落空，面问近转" +
          palace(shift.dest) +
          "宫定时。书中判断6月5日前可以开工，七八月才走上正轨。",
        "按北京时间，交节后首个整秒为" +
          term(6) +
          "。6月5日仍在巳月，不能把书中的日期改作芒种交节日。未记实际开工日时。",
      ],
      [
        "资金到位",
        "天盘戊在" +
          palace(capital) +
          "宫。书中按戊的落宫另看资金，分为六月前和七八月两批。",
        "开门与戊虽同宫，开工期限和资金批次仍分开。这是原断，未记实际到账日时。",
      ],
    ],
  };
}

export function projectExample() {
  const box = document.createElement("details");
  box.id = "projectCase";
  const add = (parent, tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
  };
  add(box, "summary", "原书复核 · 同一项目的签约、开工与资金到位");
  box.ontoggle = () => {
    if (!box.open || box.childElementCount > 1) return;
    let data;
    try {
      data = projectCase();
    } catch (e) {
      add(box, "p", e.message);
      return;
    }
    add(
      box,
      "p",
      "《帝王之术·凤麟奇门风水学》第270–273页。原书只记亥时，取22:00复排。下列期限只属此案，不列入择吉，也不写入本次实收。"
    );
    const { board, marks, stageMarks, stages } = data;
    const choices = document.createElement("div");
    choices.className = "when-pick";
    const frame = document.createElement("div");
    frame.setAttribute("aria-live", "polite");
    box.append(choices, frame);
    for (const [i, label] of ["三项合看", ...stages.map(s => s[0])].entries()) {
      const pick = document.createElement("button");
      pick.type = "button";
      pick.textContent = label;
      pick.onclick = () => {
        for (const button of choices.children)
          button.setAttribute("aria-pressed", String(button === pick));
        frame.replaceChildren(
          reviewBoard(
            board,
            "2006-03-17 · " +
              board.pillars.join(" ") +
              " · 阳遁" +
              board.ju +
              "局",
            i ? stageMarks[i - 1] : marks
          )
        );
        box.querySelectorAll("section").forEach((section, index) => {
          section.hidden = i !== 0 && i !== index + 1;
        });
      };
      choices.append(pick);
    }
    for (const [title, reading, reply] of stages) {
      const item = document.createElement("section");
      add(item, "h4", title);
      add(item, "p", reading);
      add(item, "small", reply);
      box.append(item);
    }
    choices.firstElementChild.click();
  };
  return box;
}
