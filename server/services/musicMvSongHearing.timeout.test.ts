import { expect, it } from "vitest";
import { songHearingTimeoutMs } from "./musicMvSongHearing";

it("听歌时限按歌长动态算：120 秒 + 歌长两倍，下限 240 秒、上限 900 秒", () => {
  // 短歌与异常时长都不低于原固定值 240 秒
  expect(songHearingTimeoutMs(30)).toBe(240_000);
  expect(songHearingTimeoutMs(0)).toBe(240_000);
  expect(songHearingTimeoutMs(Number.NaN)).toBe(240_000);
  // 12-17 探针那首 209 秒的歌（实测用了 205 秒）：时限 538 秒
  expect(songHearingTimeoutMs(209)).toBe(538_000);
  expect(songHearingTimeoutMs(300)).toBe(720_000);
  // 很长的素材封顶 900 秒
  expect(songHearingTimeoutMs(600)).toBe(900_000);
});
