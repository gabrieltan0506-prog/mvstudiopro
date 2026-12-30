import { shortBirthNote } from "../engine/birthReading";
import JSZip from "jszip";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { language } from "../dossier";
import type { Report } from "../report";
import {
  ratingColors,
  ratingLabels,
  ratingBand,
  ratingMean,
} from "../../../../shared/fullReportView";
import { lanes } from "./guardMap";
import { escapeText as esc } from "./page";
import { workingRows, type Working } from "./workingMap";

type Cell = string | number;
type View = {
  title: string;
  rows: string[];
  columns?: string[];
  value: string;
  color?: string;
  mark?: "Square" | "Bar";
};
type Data = { id: string; fields: string[]; rows: Cell[][]; views: View[] };
const uuid = () => '<simple-id uuid="{' + randomUUID().toUpperCase() + '}"/>';
const csv = (v: Cell) =>
  typeof v === "number"
    ? v.toFixed(1)
    : '"' + v.replace(/^(?=\s*[=+@-])/, "'").replaceAll('"', '""') + '"';

// 与印本共用截取后的月份、实际做功行和护卫计算。不写问卷、身份标识或订购资料。
function data(d: Report, custom?: Working): Data[] {
  const [resource, task] = d.kitchen.youth
    ? ["物品", d.kitchen.age! < 6 ? "陪伴" : "學習"]
    : ["財運", "事業"];
  const monthly: Cell[][] = [],
    daily: Cell[][] = [];
  for (const m of d.months) {
    const scores = m.days.map(y => y.score);
    monthly.push([
      m.start,
      m.days[m.days.length - 1].date,
      m.pillar,
      m.tag,
      ratingMean(scores),
      Math.min(...scores),
      Math.max(...scores),
    ]);
    m.days.forEach(({ date, score, signals, plan }, i) =>
      daily.push([
        date,
        m.id,
        m.pillar,
        String(i + 1).padStart(2, "0"),
        score,
        ratingLabels[ratingBand(score)],
        signals.join("、") || "常規",
        plan.action,
        plan.caution,
      ])
    );
  }
  const branch = (c: Report["analysis"]["cards"][number]) =>
    c.name + "支" + c.branch;
  return [
    {
      id: "pillars",
      fields: ["位置", "干支", "藏干", "分量"],
      rows: d.analysis.cards.map((c, i) => [
        i + 1 + " " + c.name + "柱",
        c.pillar,
        c.hidden.map(h => h.stem + h.god).join("、"),
        c.weight,
      ]),
      views: [
        {
          title: "四柱分量",
          rows: ["位置", "干支"],
          columns: ["分量"],
          value: "分量",
          mark: "Bar",
        },
      ],
    },
    {
      id: "routes",
      fields: ["序", "動作", "關係", "解讀"],
      rows: workingRows(d, custom).map((r, i) => [
        String(i + 1).padStart(2, "0"),
        ...r,
      ]),
      views: [{ title: "做功表", rows: ["序", "動作", "關係"], value: "解讀" }],
    },
    {
      id: "roots",
      fields: ["對象", "本字", "源頭", "護衛", "出處", "另見的根"],
      rows: lanes(d).map(r => [
        r.role,
        r.target.map(p => p.label).join("、") || "缺",
        r.source.names.join("、") || "缺",
        r.guard.names.join("、") || "缺",
        r.exact.map(branch).join("、") || "—",
        r.roots.map(branch).join("、") || "—",
      ]),
      views: [
        {
          title: "源頭與護衛",
          rows: ["對象", "本字", "源頭", "護衛", "出處"],
          value: "另見的根",
        },
      ],
    },
    {
      id: "years",
      fields: ["年份", "年柱", resource, task, "家庭", "重點"],
      rows: d.years.map(y => [
        String(y.year),
        y.pillar,
        y.money.label,
        y.work.label,
        y.home.label,
        y.summary + shortBirthNote(y.birthReading),
      ]),
      views: [
        {
          title: "逐年安排",
          rows: ["年份", "年柱", resource, task, "家庭"],
          value: "重點",
        },
      ],
    },
    {
      id: "monthly",
      fields: ["起日", "止日", "月柱", "主題", "月均", "最低", "最高"],
      rows: monthly,
      views: [
        {
          title: "節月趨勢",
          rows: ["起日", "止日", "主題"],
          columns: ["月均"],
          value: "月均",
          mark: "Bar",
        },
      ],
    },
    {
      id: "daily",
      fields: [
        "日期",
        "節月",
        "月柱",
        "月內序號",
        "分數",
        "色階",
        "事項",
        "做法",
        "留意",
      ],
      rows: daily,
      views: [
        {
          title: "逐日熱圖",
          rows: ["節月"],
          columns: ["月內序號"],
          value: "分數",
          mark: "Square",
          color: "色階",
        },
        {
          title: "每日安排",
          rows: ["日期", "月柱", "事項", "做法", "留意"],
          value: "分數",
        },
      ],
    },
  ];
}
export async function tableau(d: Report, custom?: Working) {
  const tr = language(d.locale),
    zip = new JSZip();
  const sources: string[] = [],
    sheets: string[] = [],
    windows: string[] = [];
  for (const { id, fields, rows, views } of data(d, custom)) {
    if (
      !rows.length ||
      rows.some(
        r =>
          r.length !== fields.length ||
          r.some(v => (typeof v === "number" ? !Number.isFinite(v) : !v.trim()))
      )
    )
      throw Error("工作表資料不全：" + id);
    const file = id + ".csv",
      name = "federated." + id,
      caption = tr(views[0].title);
    zip.file(
      "Data/" + file,
      "\uFEFF" +
        [fields, ...rows]
          .map(row =>
            row.map(v => csv(typeof v === "string" ? tr(v) : v)).join(",")
          )
          .join("\r\n") +
        "\r\n"
    );
    const table = "[" + id + "#csv]";
    const cols = fields.map((k, i) => {
      const f = tr(k),
        num = typeof rows[0][i] === "number",
        type = num ? "real" : "string";
      // 首个节月可能只收录一天。仅改视图标题，保留原 CSV 和工作簿字段引用。
      const label =
        id === "monthly" && k === "月均"
          ? ' caption="' + esc(tr("收錄期日均分")) + '"'
          : "";
      return {
        k,
        f,
        num,
        def:
          "<column" +
          label +
          ' datatype="' +
          type +
          '" name="[' +
          f +
          ']" role="' +
          (num
            ? 'measure" type="quantitative" default-format="n0.0'
            : 'dimension" type="nominal') +
          '"/>',
        connection:
          '<column datatype="' +
          type +
          '" name="' +
          f +
          '" ordinal="' +
          i +
          '"/>',
        meta:
          '<metadata-record class="column"><remote-name>' +
          f +
          "</remote-name><remote-type>" +
          (num ? 5 : 129) +
          "</remote-type><local-name>[" +
          f +
          "]</local-name><parent-name>" +
          table +
          "</parent-name><remote-alias>" +
          f +
          "</remote-alias><ordinal>" +
          i +
          "</ordinal><local-type>" +
          type +
          "</local-type><aggregation>" +
          (num ? "Sum" : "Count") +
          "</aggregation><contains-null>false</contains-null></metadata-record>",
        instance: num ? "[sum:" + f + ":qk]" : "[none:" + f + ":nk]",
      };
    });
    sources.push(
      '<datasource caption="' +
        caption +
        '" inline="true" name="' +
        name +
        '" version="18.1"><connection class="textscan" directory="Data" filename="' +
        file +
        '" server=""><relation name="' +
        id +
        '#csv" table="' +
        table +
        '" type="table"><columns character-set="UTF-8" header="yes" locale="zh_CN" separator=",">' +
        cols.map(c => c.connection).join("") +
        "</columns></relation><metadata-records>" +
        cols.map(c => c.meta).join("") +
        "</metadata-records></connection>" +
        cols.map(c => c.def).join("") +
        "</datasource>"
    );
    for (const v of views) {
      const title = esc(
        String(sheets.length + 1).padStart(2, "0") + " " + tr(v.title)
      );
      const ref = (key: string) => {
        const c = cols.find(c => c.k === key);
        if (!c) throw Error("圖表欄位不符");
        return "[" + name + "]." + c.instance;
      };
      const used = cols.filter(c =>
        [...v.rows, ...(v.columns ?? []), v.value, v.color].includes(c.k)
      );
      const deps = used
        .map(
          c =>
            c.def +
            '<column-instance column="[' +
            c.f +
            ']" derivation="' +
            (c.num ? "Sum" : "None") +
            '" name="' +
            c.instance +
            '" pivot="key" type="' +
            (c.num ? "quantitative" : "nominal") +
            '"/>'
        )
        .join("");
      const palette = v.color
        ? '<style-rule element="mark"><encoding attr="color" field="' +
          ref(v.color) +
          '" type="palette" palette="tableau10">' +
          ratingLabels
            .map(
              (label, i) =>
                '<map to="' +
                ratingColors[i] +
                '"><bucket>"' +
                tr(label) +
                '"</bucket></map>'
            )
            .join("") +
          "</encoding></style-rule>"
        : "";
      sheets.push(
        '<worksheet name="' +
          title +
          '"><table><view><datasources><datasource caption="' +
          caption +
          '" name="' +
          name +
          '"/></datasources><datasource-dependencies datasource="' +
          name +
          '">' +
          deps +
          '</datasource-dependencies><aggregation value="true"/></view><style>' +
          palette +
          '</style><panes><pane><view><breakdown value="auto"/></view><mark class="' +
          (v.mark ?? "Text") +
          '"/><encodings>' +
          (v.color ? '<color column="' + ref(v.color) + '"/>' : "") +
          '<text column="' +
          ref(v.value) +
          '"/></encodings></pane></panes><rows>' +
          v.rows.map(ref).join(" / ") +
          "</rows><cols>" +
          (v.columns ?? []).map(ref).join(" / ") +
          "</cols></table>" +
          uuid() +
          "</worksheet>"
      );
      windows.push(
        '<window class="worksheet" name="' +
          title +
          '"><cards/>' +
          uuid() +
          "</window>"
      );
    }
  }
  zip.file(
    "Guide.twb",
    '<?xml version="1.0" encoding="utf-8"?><workbook version="18.1" original-version="18.1" source-platform="mac" source-build="2026.1.0 (20261.26.0211.1127)"><datasources>' +
      sources.join("") +
      "</datasources><worksheets>" +
      sheets.join("") +
      "</worksheets><windows>" +
      windows.join("") +
      '</windows><thumbnails/><explain-data enabled-for-viewer="false" extreme-values-enabled-for-all="false"><explanation-types/></explain-data></workbook>'
  );
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

// Poppler 已在运行镜像内。私有临时目录每次独立，失败不能交付缺少附件的文件。
export async function attachWorkbook(pdf: Uint8Array, workbook: Buffer) {
  const cwd = await mkdtemp(join(tmpdir(), "guide-"));
  try {
    await writeFile(join(cwd, "pages.pdf"), pdf);
    await writeFile(join(cwd, "Guide.twbx"), workbook);
    const run = promisify(execFile);
    await run("pdfattach", ["pages.pdf", "Guide.twbx", "guide.pdf"], {
      cwd,
      timeout: 30000,
    });
    await run("pdfdetach", ["-save", "1", "-o", "verify.twbx", "guide.pdf"], {
      cwd,
      timeout: 30000,
    });
    if (!(await readFile(join(cwd, "verify.twbx"))).equals(workbook))
      throw Error("圖表附件校驗失敗");
    return new Uint8Array(await readFile(join(cwd, "guide.pdf")));
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
