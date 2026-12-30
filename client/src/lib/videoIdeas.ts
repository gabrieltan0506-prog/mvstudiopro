import { ideaCategories, videoIdeas } from "./videoIdeaCatalog";

const interests = {
  健康: /健康|睡眠|医生|医学|就医|咖啡因|压力|科室|医院|养生|体检|作息|熬夜/,
  科技: /科技|科普|软件|数字化|算法|编程|人工智能|智能体|\bai\b/i,
  人文: /人文|国风|文化|艺术|历史|国学|园林|节气|诗词|博物馆|非遗/,
  职场: /职场|创业|企业|工作|管理者|上班|打工|通勤|同事|办公室/,
  故事: /故事|家庭|亲子|父母|情感|陪伴|短剧|怀旧|回忆/,
  旅行: /旅行|旅游|风景|文旅|城市|户外|景区|家乡/,
  美食: /美食|烹饪|厨房|饮食|餐饮|咖啡|茶饮|食谱/,
  品牌: /品牌|带货|产品|商家|电商|门店|商品|广告|家居/,
  萌宠: /萌宠|宠物|动物|猫|狗|自然|植物|园艺/,
};
type Channel = keyof typeof interests;
export const ideaChannels = Object.keys(interests) as Channel[];
export type VideoIdea = {
  id: number;
  title: string;
  category: (typeof ideaCategories)[number];
  channels: Channel[];
  hook: string;
  action: string;
  reason: string;
};

export function suggestIdeas(
  profile: string,
  query = "",
  category = "",
  channel = ""
) {
  // 只在本页匹配用户填写的背景，排除已添加的创意，避免推荐被自己的文案带偏。
  const context = profile
    .split("\n")
    .filter(line => !line.startsWith("【视频创意 "))
    .join("\n");
  const matches = ideaChannels.filter(key => interests[key].test(context));
  const terms = query.toLowerCase().trim().split(/\s+/);
  return videoIdeas
    .filter(
      item =>
        (!category || item.category === category) &&
        (!channel || item.channels.some(c => c === channel))
    )
    .filter(item => {
      const text = [
        String(item.id).padStart(2, "0"),
        item.category,
        ...item.channels,
        item.title,
        item.hook,
        item.action,
        item.reason,
      ]
        .join(" ")
        .toLowerCase();
      return terms.every(term =>
        /^\d+$/.test(term) ? item.id === Number(term) : text.includes(term)
      );
    })
    .map(idea => ({
      idea,
      matched: idea.channels.filter(key => matches.includes(key)),
    }))
    .sort(
      (a, b) => b.matched.length - a.matched.length || a.idea.id - b.idea.id
    );
}

export function ideaBrief(idea: VideoIdea) {
  return `【视频创意 ${String(idea.id).padStart(2, "0")} · ${idea.title}】请围绕我的受众，借用“${idea.category}”设计选题。开场参考：${idea.hook}画面推进：${idea.action}改编建议：${idea.reason}`;
}

export function appendIdea(profile: string, idea: VideoIdea, limit: number) {
  const brief = ideaBrief(idea);
  const next = profile + (profile ? "\n\n" : "") + brief;
  if (profile.includes(brief))
    return { error: "已加入这条创意，可在上方编辑。" } as const;
  if (next.length > limit)
    return {
      error: `再精简 ${next.length - limit} 个字符即可加入。原内容已保留。`,
    } as const;
  return { value: next } as const;
}
