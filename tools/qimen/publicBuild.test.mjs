import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

// 独立目录与正式目录同级，复用现有依赖，测试不读任何内部规则。
const dir = await mkdtemp(
  fileURLToPath(new URL("../.qimen-public-", import.meta.url))
);
const write = (name, body) => writeFile(join(dir, name), body);
const dest = join(dir, "ordinary.html");
const run = () =>
  spawnSync(process.execPath, ["build.mjs", dest], {
    cwd: dir,
    encoding: "utf8",
  });
try {
  await copyFile(
    new URL("./build.mjs", import.meta.url),
    join(dir, "build.mjs")
  );
  const shell = "<html>LICENSE_HERE<script>APP_HERE</script></html>";
  const entry = 'document.title="ordinary-view";';
  await write("shell.html", shell);
  await write("ui.mjs", entry);
  const first = run();
  assert.equal(first.status, 0, first.stderr);
  const ordinary = await readFile(dest, "utf8");
  assert.match(ordinary, /ordinary-view/);
  async function rejected(expected) {
    const result = run();
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, expected);
    assert.equal(await readFile(dest, "utf8"), ordinary);
  }
  for (const name of [
    "specialDoor.mjs",
    "special-door.ts",
    "Special_Door.test.js",
  ]) {
    await write(name, "export const unused = 1;");
    await write("bridge.mjs", `import "./${name}";`);
    await write("ui.mjs", 'import "./bridge.mjs";' + entry);
    await rejected(/不可包含内部专项取门模块/);
  }
  await write("ui.mjs", entry);
  await write(
    "shell.html",
    shell.replace("<html>", '<html><select id="shiftPurpose" hidden></select>')
  );
  await rejected(/不可包含内部专项取门入口/);
  await write("shell.html", shell);
  await write(
    "ui.mjs",
    'document.querySelector("[data-special-door]")?.remove();'
  );
  await rejected(/不可包含内部专项取门入口/);
  console.log(
    "普通构建通过，三项间接依赖、隐藏控件及脚本入口均拒写，原文件保持不变。"
  );
} finally {
  await rm(dir, { recursive: true, force: true });
}
