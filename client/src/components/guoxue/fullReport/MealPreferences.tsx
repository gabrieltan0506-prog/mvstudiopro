import React from "react";
import type { WeeklyAnswers } from "@shared/fullReportWeekly";
import {
  cuisines,
  flavors,
  foods,
  soups,
  type MealCuisine,
  type MealFood,
  type MealSoup,
} from "@shared/fullReportMealOptions";

type Answer = WeeklyAnswers["restrictFood"];
export type MealDraft = Pick<WeeklyAnswers, "menuStyle" | "restrictFood"> & {
  allergy?: Answer;
  avoidance?: Answer;
  flavor?: (typeof flavors)[number];
  foods?: MealFood[];
  cuisine?: MealCuisine;
  soup?: MealSoup;
  note?: string;
};

// 旧订单只保留合并后的限制，无法推断具体缘由。必须明确回答两项均无才能解除原限制。
function restriction(draft: MealDraft): Answer {
  const { allergy, avoidance, restrictFood } = draft;
  if (allergy === "yes" || avoidance === "yes") return "yes";
  if (allergy === "no" && avoidance === "no") return "no";
  if (restrictFood === "yes") return "yes";
  if (allergy || avoidance) return "skip";
  return restrictFood;
}

// 沿用服务端补充栏的逐行格式。空白表示保留原值，只有明确删除才发送空字符串。
export function mealAnswers(draft: MealDraft) {
  const { menuStyle, flavor, foods: favorites, soup, cuisine, note } = draft;
  const restrictFood = restriction(draft);
  const supplement = [
    flavor && "口味：" + flavor,
    favorites?.length && "喜爱食材：" + favorites.join("、"),
    cuisine && "喜爱菜系：" + cuisine,
    soup && "喜爱汤品：" + soup,
    note?.trim(),
  ]
    .filter(Boolean)
    .join("\n");
  return {
    ...(menuStyle ? { menuStyle } : {}),
    ...(restrictFood ? { restrictFood } : {}),
    ...(supplement ? { supplement } : {}),
  };
}

// 首购不收集补充原文。跳过偏好仍保留读者主动声明的限制。
export function purchaseMeal(draft: MealDraft, skip: boolean) {
  if (skip)
    return {
      restrictFood:
        restriction(draft) === "yes" ? ("yes" as const) : ("skip" as const),
    };
  if (!draft.allergy || !draft.avoidance) return undefined;
  return mealAnswers({ ...draft, note: undefined });
}

export function mealError(draft: MealDraft) {
  if ((mealAnswers(draft).supplement?.length ?? 0) > 2000)
    return "饮食偏好和补充合计不能超过 2000 字，请缩短补充内容。";
  if (
    /(?:^|[\n，,；;])\s*(?:我)?(?:喜欢|喜歡|偏好|偏爱|偏愛)\s*(?:清淡|姜香|薑香|蒜香|酸香|微辣)[。！!]?\s*(?=$|[\n，,；;])/.test(
      draft.note ?? ""
    ) ||
    /(?:^|[\n，,；;])\s*(?:口味(?:偏好)?|喜[爱愛](?:食材|菜系|[汤湯]品))\s*[：:]/.test(
      draft.note ?? ""
    )
  )
    return "口味、食材、菜系和汤品请用上面的选项填写。其他偏好可以直接描述，无需重复栏目名称。";
  return "";
}

export function MealPreferences({
  draft,
  onChange,
  removeNote = false,
  hasSupplement = false,
  purchase = false,
}: {
  draft: MealDraft;
  onChange: (draft: MealDraft) => void;
  removeNote?: boolean;
  hasSupplement?: boolean;
  purchase?: boolean;
}) {
  const patch = (change: Partial<MealDraft>) =>
    onChange({ ...draft, ...change });
  const limited = restriction(draft) === "yes";
  return (
    <fieldset className="mp-group">
      <legend>
        {purchase ? "生成命书前，了解你的饮食习惯" : "饮食偏好（选填）"}
      </legend>
      {purchase && (
        <small>
          可逐项选择，也可跳过。只记录是否需要避开菜谱，不记录过敏或忌口的具体原因。选择将用于本单命书和周方案。
        </small>
      )}
      <div className="mp-fields">
        {(["allergy", "avoidance"] as const).map(key => (
          <label key={key}>
            {key === "allergy" ? "有食物过敏吗？" : "有忌口或医嘱饮食限制吗？"}
            <select
              value={draft[key] ?? ""}
              onChange={e => patch({ [key]: e.target.value || undefined })}
            >
              <option value="">{purchase ? "请选择" : "不更改"}</option>
              <option value="yes">有，隐藏菜谱</option>
              <option value="no">没有</option>
              <option value="skip">跳过</option>
            </select>
          </label>
        ))}
      </div>
      {limited && (
        <p role="status">
          已记录饮食限制，菜谱将隐藏。
          {draft.restrictFood === "yes"
            ? "如需解除原限制，请明确选择两项都没有。"
            : "跳过其余偏好也会保留此限制。"}
        </p>
      )}
      <div className="mp-fields">
        <label>
          菜品偏好
          <select
            value={draft.menuStyle ?? ""}
            onChange={e =>
              patch({
                menuStyle: (e.target.value ||
                  undefined) as MealDraft["menuStyle"],
              })
            }
          >
            <option value="">按岁运和节气搭配</option>
            <option value="quick">少步骤，方便做</option>
            <option value="steam">偏爱蒸煮焖炖</option>
            <option value="plant">偏好蔬食（不选鱼虾、肉、蛋）</option>
            <option value="seasonal">只按时令</option>
          </select>
        </label>
        {(
          [
            ["flavor", "喜欢什么口味？", flavors],
            ["cuisine", "偏爱哪个菜系？", cuisines],
            ["soup", "喜欢哪类汤？", soups],
          ] as const
        ).map(([key, prompt, options]) => (
          <label key={key}>
            {prompt}
            <select
              disabled={removeNote}
              value={draft[key] ?? ""}
              onChange={e => patch({ [key]: e.target.value || undefined })}
            >
              <option value="">
                {hasSupplement && !draft.note?.trim() ? "不更改" : "不指定"}
              </option>
              {options.map(v => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <fieldset disabled={removeNote}>
        <legend>喜欢哪些食材？（可多选）</legend>
        {draft.menuStyle === "plant" && (
          <small role="status">
            将优先按蔬食搭配，选中的鱼虾、肉和蛋不会加入。若有过敏或忌口，请在上方单独注明。
          </small>
        )}
        <div className="mp-options">
          {foods.map(v => (
            <label key={v}>
              <input
                type="checkbox"
                checked={draft.foods?.includes(v) ?? false}
                onChange={e =>
                  patch({
                    foods: foods.filter(f =>
                      f === v ? e.target.checked : draft.foods?.includes(f)
                    ),
                  })
                }
              />
              {v}
            </label>
          ))}
        </div>
      </fieldset>
      {!purchase && (
        <>
          <label className="mp-note">
            其他偏好或方便的时段
            <textarea
              disabled={removeNote}
              value={draft.note ?? ""}
              onChange={e => patch({ note: e.target.value })}
              rows={2}
              maxLength={2000}
              placeholder="例如，我只方便午休。请勿填写病史、姓名或联系方式。"
            />
          </label>
          <small>
            其他偏好可写在补充里，目前仅上面的选项参与自动搭配。有过敏或忌口请在对应问题选择“有”。
          </small>
          {hasSupplement && !removeNote && (
            <small>
              已保存的补充内容不在此显示。只选偏好会更新对应项，未选项保留。食材按本次勾选的整组选项更新。填写新文字会替换全部补充，请重新核对饮食限制、偏好和时段。
            </small>
          )}
        </>
      )}
    </fieldset>
  );
}
