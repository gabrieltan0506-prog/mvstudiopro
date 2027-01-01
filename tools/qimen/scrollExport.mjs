import { guideTable } from "./guideTimes.mjs";
import { electionScroll } from "./electionScroll.mjs";

const formatSuffix = format =>
  format === "paired"
    ? "-按格局配版"
    : format === "fan"
      ? "-青花折扇"
      : format === "red"
        ? "-朱联金门"
        : "";

// 同一时方从整月或临近出发时查，转向安排可能不同。只取图中已有的短时提示。
function routeSuffix(pages) {
  const notes = new Set();
  for (const svg of pages) {
    const route = svg.querySelector("[data-departure]").textContent.trim();
    const note = route.match(/^转向(?:须提前|请预留路程)/)?.[0];
    if (note) notes.add("-" + note);
  }
  return [...notes].join("");
}

// 导出直接使用屏幕上的当次图稿，避免按当前时间重排或复用上一次的结果。
async function savePicture(svg, name, current) {
  const source = new XMLSerializer().serializeToString(svg);
  const url = URL.createObjectURL(
    new Blob([source], { type: "image/svg+xml;charset=utf-8" })
  );
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!current()) return;
    const canvas = document.createElement("canvas");
    const portrait = svg.dataset.orientation === "portrait";
    canvas.width = portrait ? 2520 : 3564;
    canvas.height = portrait ? 3564 : 2520;
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve =>
      canvas.toBlob(resolve, "image/png")
    );
    if (!blob) throw Error("未生成图片");
    if (!current()) return;
    const a = document.createElement("a");
    a.download = name + ".png";
    a.href = URL.createObjectURL(blob);
    try {
      a.click();
    } catch (error) {
      URL.revokeObjectURL(a.href);
      throw error;
    }
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function bindScrollExport(
  detail,
  name,
  active = () => true,
  shortPurpose
) {
  const svg = detail.querySelector(".scroll-sheet svg");
  const current = () => svg.isConnected && active();
  const format = svg.dataset.format;
  // 工作与开店可能同时同方，单张题名沿用本张图的宜事。
  // 装修已在文件名前标明事项，另取问局日序，不把整段使用限制写进文件名。
  const purpose =
    shortPurpose || svg.querySelector("[data-purpose]").textContent.trim();
  const filename =
    [svg.dataset.scrollTitle, name, purpose].join("-") +
    routeSuffix([svg]) +
    formatSuffix(format);
  const status = detail.querySelector(".scroll-status");
  const save = detail.querySelector("[data-save-scroll]");
  save.onclick = async () => {
    if (!current() || save.disabled) return;
    save.disabled = true;
    status.textContent = "";
    try {
      await savePicture(svg, filename, current);
    } catch {
      status.textContent = "图片未能导出，请重试或改用打印保存。";
    } finally {
      save.disabled = false;
    }
  };
  detail.querySelector("[data-print-scroll]").onclick = () => {
    if (!current()) return;
    status.textContent = "";
    try {
      printSheets([svg.cloneNode(true)], filename);
    } catch {
      status.textContent = "单张未能打印，请重试或改用保存高清图。";
    }
  };
}

export function printSheets(pages, name) {
  if (!pages.length || document.getElementById("print-scroll")) return;
  const previous = document.title;
  const sheet = document.createElement("div");
  sheet.id = "print-scroll";
  sheet.append(...pages);
  document.body.append(sheet);
  try {
    document.title = name;
    window.print();
  } finally {
    document.title = previous;
    sheet.remove();
  }
}

// 先用所选时段逐张核验，任一项失效就不打印残缺的分册。
export function printScrollBook(entries, name, style, fromTime) {
  // 装修按单处、单次问局计算，不与其他用途或另一问时拼册。
  if (
    entries.some(e => e.item?.topic === "renovation") &&
    entries.some(
      e =>
        e.item?.topic !== "renovation" ||
        !fromTime ||
        e.item.askedAt !== fromTime
    )
  )
    throw Error("装修开工只能合印同一问局的时段");
  const pages = entries.map(({ row, period, item, sheetStyle }) => {
    const template = document.createElement("template");
    template.innerHTML = electionScroll(
      row,
      period,
      item,
      sheetStyle || style,
      fromTime
    );
    return template.content.firstElementChild;
  });
  // 按实际出图顺序区分同月同题的不同配版，跟随整册的页也要计入。
  const suffix = entries.some(e => e.sheetStyle)
    ? "-逐张配版-" +
      pages
        .map(({ dataset: { format } }) =>
          format === "red" ? "联" : format === "fan" ? "扇" : "横"
        )
        .join("")
    : formatSuffix(style);
  printSheets(pages, name + routeSuffix(pages) + suffix);
}

export function printGuideTimes(days) {
  const template = document.createElement("template");
  template.innerHTML = guideTable(days);
  const table = template.content.firstElementChild;
  if (!table) return;
  // 只取表内已复核的日时。首末段之间并非连续可用，不把问时写入文件名。
  const stamp = (day, i) =>
    day.date + "_" + day.times.at(i).replaceAll(":", "").replace("–", "-");
  const first = stamp(days[0], 0);
  const last = stamp(days.at(-1), -1);
  const label = first === last ? first : "首段" + first + "-末段" + last;
  printSheets([table], "吉日吉时-" + label);
}
