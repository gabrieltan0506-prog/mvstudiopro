import React, { useEffect, useRef, useState } from "react";
import type { PublicWeeklyPlan } from "@shared/fullReportWeekly";
import { comparison, labRows, readCheckup } from "./localCheckup";

function Review() {
  const [rows, setRows] = useState<string[]>([]),
    [status, setStatus] = useState(""),
    [fields, set] = useState(["", "", "", "", ""]);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const [name, unit, value, low, high] = fields,
    result = comparison(value, low, high);
  function clear() {
    active.current?.abort();
    setRows([]);
    setStatus("");
    set(["", "", "", "", ""]);
  }
  async function load(file: File) {
    clear();
    const controller = new AbortController();
    active.current = controller;
    setStatus("正在本机读取…");
    try {
      const lines = labRows(await readCheckup(file, controller.signal));
      if (controller.signal.aborted) return;
      setRows(lines);
      setStatus(
        lines.length
          ? "选取一行，核对单位，再按原件填写结果与参考范围。"
          : "没有识别到可用文字。扫描件请手动录入。"
      );
    } catch {
      if (!controller.signal.aborted)
        setStatus("无法读取，请用未加密的文字版报告或手动录入。");
    }
  }
  return (
    <div>
      <p>
        选填一项即可。报告只在本页读取，不发送给
        AI。关闭深度核对或离开本页即清除。
      </p>
      <label>
        选择本机报告（文字 PDF、TXT、CSV）
        <input
          type="file"
          accept=".pdf,.txt,.csv"
          onChange={e => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (file) void load(file);
          }}
        />
      </label>
      <p role="status">{status}</p>
      {rows.length > 0 && (
        <label>
          报告中的检验行
          <select
            defaultValue=""
            onChange={e => {
              set(["", "", "", "", ""]);
              setStatus(
                e.target.value === ""
                  ? "请选择检验行"
                  : rows[Number(e.target.value)]
              );
            }}
          >
            <option value="">请选择</option>
            {rows.map((v, i) => (
              <option key={i} value={i}>
                {v}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="wp-fields">
        {["检验项目", "单位", "检测结果", "参考下限", "参考上限"].map(
          (v, i) => (
            <label key={v}>
              {v}
              <input
                autoComplete="off"
                maxLength={40}
                inputMode={i >= 2 ? "decimal" : "text"}
                value={fields[i]}
                onChange={e => {
                  const next = [...fields];
                  next[i] = e.target.value;
                  set(next);
                }}
              />
            </label>
          )
        )}
      </div>
      <p>
        仅对照同一报告、同一单位的双侧数值区间。单侧限值、阳性或阴性结果请直接咨询医生。
      </p>
      <div aria-live="polite">
        {name.trim() && unit.trim() && result ? (
          <p>
            <b>
              {name}　{value} {unit} · {result}
            </b>
            <br />
            {result.includes("于本单")
              ? "请尽早联系开单医生，带上本次和上次结果，确认是否需要复查及复查时间。不要自行停药或改变医嘱饮食。"
              : result.startsWith("在")
                ? "区间内也不能排除疾病。若有不适，请尽早就医。"
                : ""}
          </p>
        ) : (
          fields.slice(2).every(Boolean) && (
            <p>请填写项目、单位及三个有效数值。</p>
          )
        )}
      </div>
      <button type="button" onClick={clear}>
        清除本次资料
      </button>
      <p>
        <a
          target="_blank"
          rel="noreferrer"
          href="https://medlineplus.gov/lab-tests/how-to-understand-your-lab-results/"
        >
          怎样理解检验参考区间 · MedlinePlus
        </a>
      </p>
    </div>
  );
}
export function PersonalCare({
  plan,
  open,
}: {
  plan: PublicWeeklyPlan;
  open: () => void;
}) {
  const [tier, select] = useState(0),
    [family, setFamily] = useState(""),
    [past, setPast] = useState(""),
    [last, setLast] = useState(""),
    [feeling, setFeeling] = useState("");
  return (
    <section aria-label="个人调养" className="wp-personal">
      <div className="wp-levels">
        {["基础提醒", "个性化调整", "深度核对"].map((t, i) => (
          <button
            type="button"
            aria-pressed={tier === i}
            key={t}
            onClick={() => select(i)}
          >
            {t}
          </button>
        ))}
      </div>
      {tier === 0 ? (
        <>
          <strong>
            {plan.ageAtIssue !== undefined
              ? "开通时 " + plan.ageAtIssue + " 岁 · "
              : ""}
            不体检也可以看
          </strong>
          <p>{plan.menuReason}</p>
          {plan.checks?.map((v, i) => (
            <p key={v}>
              {i === 0 && past === "bp"
                ? "已确诊高血压，请按医嘱随访。"
                : i === 1 && (family === "yes" || past === "colon")
                  ? "请按个人及家族病史，与医生单独确认肠道检查时间。"
                  : v}
            </p>
          ))}
          <small>
            参考美国 USPSTF{" "}
            <a
              href="https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/hypertension-in-adults-screening"
              target="_blank"
              rel="noreferrer"
            >
              血压
            </a>
            、
            <a
              href="https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/colorectal-cancer-screening"
              target="_blank"
              rel="noreferrer"
            >
              大肠癌筛查
            </a>
            建议。请按当地指引、个人病史与医嘱安排。命盘不判断疾病。
          </small>
        </>
      ) : tier === 1 ? (
        <>
          <p>
            以下选择仅供本次查看，可全部跳过。饮食偏好、作息与预约请在生活问卷里保存。
          </p>
          <div className="wp-fields">
            <label>
              近期身体不适
              <select
                value={feeling}
                onChange={e => setFeeling(e.target.value)}
              >
                <option value="">暂不回答</option>
                <option value="none">没有</option>
                <option value="some">偶尔出现</option>
                <option value="often">经常出现</option>
              </select>
            </label>
            <label>
              既往病史
              <select value={past} onChange={e => setPast(e.target.value)}>
                <option value="">暂不回答</option>
                <option value="bp">已确诊高血压</option>
                <option value="colon">肠息肉或肠病史</option>
                <option value="other">其他疾病或有医嘱</option>
                <option value="no">没有已知病史</option>
              </select>
            </label>
            <label>
              直系亲属有大肠癌病史吗？
              <select value={family} onChange={e => setFamily(e.target.value)}>
                <option value="">不清楚或跳过</option>
                <option value="yes">有</option>
                <option value="no">没有</option>
              </select>
            </label>
          </div>
          <label>
            上一次量血压
            <select value={last} onChange={e => setLast(e.target.value)}>
              <option value="">暂不回答</option>
              <option value="recent">一年以内</option>
              <option value="old">超过一年</option>
              <option value="unknown">未测过或记不清</option>
            </select>
          </label>
          {last && past !== "bp" && (plan.ageAtIssue ?? 0) >= 18 && (
            <p>
              {last === "recent"
                ? "保留日期和测量记录，下次就诊时带上。"
                : last === "unknown" || (plan.ageAtIssue ?? 0) >= 40
                  ? "下次就诊时可请医护量血压，记录日期与结果。"
                  : "核对上次结果和医生建议的下次测量时间。"}
            </p>
          )}
          {["some", "often"].includes(feeling) && (
            <p role="alert">
              请尽早就医，记录不适发生的时间、持续多久及伴随症状。若突发胸痛、呼吸困难，请立即联系当地急救。
            </p>
          )}
          {past === "bp" && (
            <p>
              用医生安排的随访代替普通筛查提醒，复诊时带血压记录和用药清单。
            </p>
          )}
          {past === "other" && (
            <p>请尽早向医生确认饮食和活动限制，优先遵从已有医嘱。</p>
          )}
          {(family === "yes" || past === "colon") && (
            <p>
              常规年龄表未必适用。{family === "yes" ? "记下亲属确诊年龄。" : ""}
              {past === "colon" ? "带上次肠镜和病理报告。" : ""}
              请向医生确认下一次检查的时间。
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              setLast("");
              setFamily("");
              setPast("");
              setFeeling("");
            }}
          >
            清除本次选择
          </button>{" "}
          <button type="button" onClick={open}>
            调整饮食与生活问卷
          </button>
        </>
      ) : (
        <Review />
      )}
    </section>
  );
}
