// 用项目已有的历法、八字引擎和本地依赖打成一个可离线打开的 HTML。
import { build } from "esbuild";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
const folder = fileURLToPath(new URL(".", import.meta.url));
const dest = resolve(process.argv[2] || "dist/qimen/index.html");
const result = await build({
  absWorkingDir: folder,
  entryPoints: ["ui.mjs"],
  write: false,
  platform: "browser",
  bundle: true,
  minify: true,
  legalComments: "inline",
  metafile: true,
});
const source = result.outputFiles[0].text;
const open = path => readFile(resolve(folder, path), "utf8");
const license = (await open("../../node_modules/lunar-typescript/LICENSE"))
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;");
if (/<\/script/i.test(source)) throw Error("非法脚本结束标记");
const html = (await open("shell.html"))
  .replace("LICENSE_HERE", () => license)
  .replace("APP_HERE", () => source);
await mkdir(dirname(dest), { recursive: true });
await writeFile(dest, html);
console.log(
  "离线页面",
  dest,
  Buffer.byteLength(html),
  "字节，输入",
  Object.keys(result.metafile.inputs).length,
  "个模块"
);
