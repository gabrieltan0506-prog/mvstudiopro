import React, { useState } from "react";
import { healthAlert, healthNotice } from "@shared/fullReportChat";
import {
  weeklyTopics,
  weeklyTopicLabels,
  type WeeklyAnswers,
  type PublicWeeklyPlan,
} from "@shared/fullReportWeekly";
import type { WeeklySend } from "./WeeklyPlan";

const questions = {
  restrictFood: "有食物过敏或医嘱忌口吗？选是将隐藏菜谱",
  nightShift: "需要轮班吗？",
  away: "经常在外用餐吗？",
  limitedActivity: "活动有医嘱限制吗？",
};
const appointments = { checkup: "体检", visit: "复诊", vaccination: "接种" };
export function WeeklyQuestions({
  plan,
  send,
}: {
  plan: PublicWeeklyPlan;
  send: WeeklySend;
}) {
  const [values, setValues] = useState<WeeklyAnswers>(plan.answers);
  const [review, setReview] = useState<"save" | "clear" | null>(null);
  const [removeNote, setRemoveNote] = useState(false);
  const [date, setDate] = useState("");
  const [kind, setKind] = useState<keyof typeof appointments>("visit");
  const [issue, setIssue] = useState("");
  const note = healthNotice(healthAlert(values.supplement ?? ""));
  function patch(change: WeeklyAnswers) {
    setValues({ ...values, ...change });
    setReview(null);
    setIssue("");
  }
  function addDate() {
    if (!date || date < plan.start || date >= plan.endExclusive)
      return setIssue("请选择方案有效期内的日期。");
    if (
      values.appointments?.some(
        item => item.kind === kind && item.date === date
      )
    )
      return setIssue("这项预约已经添加。");
    patch({ appointments: [...(values.appointments ?? []), { date, kind }] });
    setDate("");
  }
  return (
    <div className="wp-questions">
      <p>
        <strong>按需要选填</strong>
        　留空时按时节安排。回答用于个人方案，补充内容不会原样发送给 AI。
      </p>
      <div className="wp-fields">
        <label>
          菜品偏好
          <select
            value={values.menuStyle ?? ""}
            onChange={e =>
              patch({
                menuStyle: (e.target.value ||
                  undefined) as WeeklyAnswers["menuStyle"],
              })
            }
          >
            <option value="">按岁运和节气搭配食材与衣色</option>
            <option value="quick">少步骤，方便做</option>
            <option value="steam">偏爱蒸煮焖炖</option>
            <option value="plant">偏好无蛋菜式（非过敏筛查）</option>
            <option value="seasonal">只按时令</option>
          </select>
        </label>
        <label>
          优先改善
          <select
            value={values.goal ?? ""}
            onChange={e =>
              patch({
                goal: (e.target.value || undefined) as WeeklyAnswers["goal"],
              })
            }
          >
            <option value="">随时节调整</option>
            {weeklyTopics.map(k => (
              <option value={k} key={k}>
                {weeklyTopicLabels[k]}
              </option>
            ))}
          </select>
        </label>
        <label>
          所在地的天气
          <select
            value={values.climate ?? ""}
            onChange={e =>
              patch({
                climate: (e.target.value ||
                  undefined) as WeeklyAnswers["climate"],
              })
            }
          >
            <option value="">暂不填写</option>
            <option value="hot">炎热</option>
            <option value="cold">寒冷</option>
            <option value="rain">多雨</option>
            <option value="mild">温和</option>
          </select>
        </label>
        {(Object.keys(questions) as (keyof typeof questions)[]).map(key => (
          <label key={key}>
            {questions[key]}
            <select
              value={values[key] ?? ""}
              onChange={e => patch({ [key]: e.target.value || undefined })}
            >
              <option value="">未填写</option>
              <option value="yes">是</option>
              <option value="no">否</option>
              <option value="skip">跳过</option>
            </select>
          </label>
        ))}
        <label>
          方便的时段
          <textarea
            value={values.supplement ?? ""}
            disabled={removeNote}
            onChange={e => patch({ supplement: e.target.value })}
            placeholder={
              plan.hasSupplement
                ? "留空保留已有补充，输入新内容可替换"
                : "例如，我只方便午休"
            }
            rows={2}
            maxLength={2000}
          />
        </label>
      </div>
      {plan.hasSupplement && (
        <label className="wp-check">
          <input
            type="checkbox"
            checked={removeNote}
            onChange={e => {
              setRemoveNote(e.target.checked);
              patch({ supplement: undefined });
            }}
          />
          删除已保存的时段补充
        </label>
      )}
      {note ? (
        <p role="alert" className="wp-warning">
          {note}
        </p>
      ) : null}
      <p>已确认的健康日程（选填）</p>
      <div className="wp-buttons">
        <select
          aria-label="预约类别"
          value={kind}
          onChange={e => {
            setKind(e.target.value as keyof typeof appointments);
            setReview(null);
          }}
        >
          {(Object.keys(appointments) as (keyof typeof appointments)[]).map(
            k => (
              <option key={k} value={k}>
                {appointments[k]}
              </option>
            )
          )}
        </select>
        <input
          type="date"
          aria-label="预约日期"
          value={date}
          min={plan.start}
          max={plan.weeks.at(-1)?.end}
          onChange={e => {
            setDate(e.target.value);
            setReview(null);
            setIssue("");
          }}
        />
        <button type="button" onClick={addDate}>
          添加预约
        </button>
      </div>
      {issue ? (
        <p role="alert" className="wp-warning">
          {issue}
        </p>
      ) : null}
      {values.appointments?.map((item, i) => (
        <div key={item.date + item.kind} className="wp-buttons">
          {item.date}　{appointments[item.kind]}
          <button
            type="button"
            aria-label={"移除" + item.date + appointments[item.kind]}
            onClick={() =>
              patch({
                appointments: values.appointments?.filter((_, j) => j !== i),
              })
            }
          >
            移除
          </button>
        </div>
      ))}
      {review ? (
        <>
          <p role="status">
            {review === "clear"
              ? "将清除本单的问卷、日程、回访、调整和全部问答记录，恢复全年默认安排。"
              : "将用当前回答替换原有问卷和日程，重新安排全年各周并清除原有调整记录。"}
            {review === "save" && removeNote
              ? "已保存的时段补充也会删除。"
              : ""}
            请确认后继续。
          </p>
          <div className="wp-buttons">
            <button
              type="button"
              className="wp-primary"
              onClick={() =>
                send(
                  review === "clear"
                    ? { type: "clear" }
                    : {
                        type: "preferences",
                        values: {
                          ...values,
                          supplement: removeNote
                            ? ""
                            : values.supplement?.trim() || undefined,
                        },
                      }
                )
              }
            >
              {review === "clear" ? "确认清除" : "确认保存"}
            </button>
            <button type="button" onClick={() => setReview(null)}>
              取消
            </button>
          </div>
        </>
      ) : (
        <div className="wp-buttons">
          <button
            type="button"
            className="wp-primary"
            onClick={() => {
              if (date)
                return setIssue("日期尚未添加，请先添加预约或清空日期。");
              setReview("save");
            }}
          >
            按回答重新安排
          </button>
          <button type="button" onClick={() => setReview("clear")}>
            清除周方案记录
          </button>
        </div>
      )}
    </div>
  );
}
