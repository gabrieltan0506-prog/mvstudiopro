// 导出直接使用屏幕上的当次横卷，避免按当前时间重排或复用上一次的结果。
async function savePicture(svg, name) {
  const source = new XMLSerializer().serializeToString(svg);
  const url = URL.createObjectURL(
    new Blob([source], { type: "image/svg+xml;charset=utf-8" })
  );
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!svg.isConnected) return;
    const canvas = document.createElement("canvas");
    canvas.width = 3564;
    canvas.height = 2520;
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve =>
      canvas.toBlob(resolve, "image/png")
    );
    if (!blob) throw Error("未生成横卷");
    if (!svg.isConnected) return;
    const a = document.createElement("a");
    a.download = "奇门开泰-万象呈祥-" + name + ".png";
    a.href = URL.createObjectURL(blob);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function bindScrollExport(detail, name) {
  const svg = detail.querySelector(".scroll-sheet svg");
  const status = detail.querySelector(".scroll-status");
  const save = detail.querySelector("[data-save-scroll]");
  save.onclick = async () => {
    save.disabled = true;
    status.textContent = "";
    try {
      await savePicture(svg, name);
    } catch {
      status.textContent = "图片未能导出，请重试或改用打印保存。";
    } finally {
      save.disabled = false;
    }
  };
  detail.querySelector("[data-print-scroll]").onclick = () => {
    const sheet = document.createElement("div");
    sheet.id = "print-scroll";
    sheet.append(svg.cloneNode(true));
    document.body.append(sheet);
    try {
      window.print();
    } finally {
      sheet.remove();
    }
  };
}
