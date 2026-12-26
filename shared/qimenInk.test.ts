import { expect, it } from "vitest";
import { doorPhase, starPhase, symbolInk } from "./qimenInk";

function luminance(hex: string) {
  const linear = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}
it("门和星分别取五行，在浅色盘与选中宫上保持可读", () => {
  expect(Object.keys(doorPhase)).toHaveLength(8);
  expect(Object.keys(starPhase)).toHaveLength(9);
  const palette = new Set<string>();
  for (const [phase, names] of Object.entries({
    水: "休蓬",
    木: "伤杜冲辅",
    火: "景英",
    土: "生死任芮禽",
    金: "开惊柱心",
  })) {
    const colors = new Set<string>();
    for (const name of names) {
      expect(doorPhase[name] ?? starPhase[name]).toBe(phase);
      const ink = symbolInk(name);
      colors.add(ink);
      palette.add(ink);
      for (const paper of [
        "#fffdf6",
        "#faecc9",
        "#e5efeb",
        "#dbf3e9",
        "#f8eccb",
      ]) {
        expect(
          (luminance(paper) + 0.05) / (luminance(ink) + 0.05)
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(colors.size).toBe(1);
  }
  expect(palette.size).toBe(5);
  expect(() => symbolInk("")).toThrow(/星门五行/);
});
