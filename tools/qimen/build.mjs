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
// 内部执法咨询案例不进入通用离线包。检查实际模块依赖，不能靠隐藏按钮隔离。
if (
  Object.keys(result.metafile.inputs).some(file =>
    /(?:^|[\\/])special[-_]?door(?:[.\\/?#]|$)/i.test(file)
  )
)
  throw Error("普通研习页不可包含内部专项取门模块");
const source = result.outputFiles[0].text;
const open = path => readFile(resolve(folder, path), "utf8");
const license = (await open("../../node_modules/lunar-typescript/LICENSE"))
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;");
if (/<\/script/i.test(source)) throw Error("非法脚本结束标记");
const html = (await open("shell.html"))
  .replace("LICENSE_HERE", () => license)
  .replace("APP_HERE", () => source);
// 模板不经过打包器，旧入口也可能直接出现在内联脚本中。写文件前检查合成结果。
if (/shiftPurpose|data-special-door/i.test(html))
  throw Error("普通研习页不可包含内部专项取门入口");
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
