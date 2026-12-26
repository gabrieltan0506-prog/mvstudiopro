import { describe, expect, it } from "vitest";
import { buildBaziChart } from "./chart";
import { getBirthQimenYears, periodGuidance } from "./qimenYears";
import { projectYinPeriod, questionChart } from "./yinBirth";
import { periodPractice, projectedPractice } from "../qimenPractice";

describe("生时投影按当令与流年分别对照本人", () => {
  const pan = questionChart("1991-08-19T10:00");
  const at = (annual: string, active: string, early = false) =>
    periodGuidance(pan, [projectYinPeriod(pan, annual, active)], early);
  it("相同流年换当令，保留空亡而增加刑的具体处理，不把两种操作并用", () => {
    const before = at("戊申", "亥"),
      after = at("戊申", "庚");
    expect(before.reason).toContain("当令亥落乾六宫");
    expect(before.verdict).toBe("偏凶，宜守");
    expect(before.reason).toContain("年支申落坤二宫");
    expect(pan.cells[2].ground).toBe("庚乙");
    expect(before.reason).toContain("坤二宫空亡、坤二宫乙入墓");
    expect(before.action).toContain("不能只按空亡处理");
    expect(before.action).not.toContain("才考虑补");
    expect(before).not.toHaveProperty("site");
    const clear = questionChart("1983-10-04T14:00");
    const onlyVoid = periodGuidance(clear, [
      projectYinPeriod(clear, "戊申", "亥"),
    ]);
    expect(onlyVoid.action).toMatch(
      /年支申在坤二宫.+才考虑补.+对宫.+空亡只标不解.+原方.+暗干.+同一件现有实物/
    );
    expect(onlyVoid.action).not.toMatch(/移星换斗|才考虑拆/);
    expect(before.action).not.toMatch(/移星换斗|才考虑拆/);
    expect(after.reason).toContain("艮八宫庚击刑");
    expect(after.reason).toContain("坤二宫空亡");
    expect(after.action).toContain("返工");
    expect(after.action).toContain("书面确认");
    expect(after.action).toMatch(/核实.+才考虑拆.+拿出原方.+不必丢弃/);
    expect(after.action).not.toMatch(/才考虑补|移星换斗/);
  });
  it("坤二门迫兼空，移须另核现场与日时两宫，不据出生盘补物或指定新方", () => {
    const real = questionChart("2026-01-02T02:00");
    const point = projectYinPeriod(real, "丁未", "申");
    expect(point.yearBranch.marks).toEqual(["空亡", "门迫"]);
    const { reason, action } = periodGuidance(real, [point]);
    expect(reason).toContain("坤二宫门迫");
    expect(action).toMatch(
      /现场另起局.+同向等步.+同宫只核一处.+转后任一宫受阻就停/
    );
    expect(action).toMatch(
      /现场局转前.+不按生时盘选物.+找不到对应物或未核齐就不摆放/
    );
    expect(action).toMatch(/原物不动.+新方另放.+相符的新物/);
    expect(action).toContain("当令申在坤二宫（西南）门迫，这是盘上受阻的位置");
    expect(action).not.toMatch(
      /才考虑补|诸葛亮|滴水观音|水晶球|在西南另放|东北/
    );
  });
  it("年干单独入墓只查资源，不凭方位置物；无害不推住宅", () => {
    const noon = questionChart("1991-08-19T12:00");
    const readings = [projectYinPeriod(noon, "丁未", "乙")];
    const { action } = periodGuidance(noon, readings);
    const { short } = projectedPractice(readings, false);
    for (const text of [action, short]) {
      expect(text).toContain("年干丁在艮八宫（东北）入墓");
      expect(text).toContain("替代方案");
      expect(text).not.toMatch(/物|住宅|原方|拆|补|试转/);
    }
    expect(at("乙巳", "甲").site).toEqual({ n: 8, symbol: "庚" });
    const clean = questionChart("1991-08-01T04:00");
    expect(
      periodGuidance(clean, [projectYinPeriod(clean, "乙巳", "甲")]).action
    ).not.toMatch(/原方|物件|常用空间/);
  });
  it("月柱的两个字按实际标记择取，不把位置提前套在交运前", () => {
    const readings = Array.from("癸酉", s => projectYinPeriod(pan, "乙巳", s));
    expect(projectedPractice(readings, false, true).short).toContain(
      "月柱癸在坤二宫（西南）空亡"
    );
    const blocked = at("乙巳", "癸", true);
    expect(blocked.reason).toContain("提前看癸落坤二宫");
    expect(blocked.action).toContain("不能只按空亡处理");
    expect(blocked.site).toEqual({ n: 8, symbol: "庚" });
    const clear = questionChart("1991-08-07T20:00");
    expect(
      periodGuidance(clear, [projectYinPeriod(clear, "乙巳", "癸")], true)
        .action
    ).toContain("提前看癸在坤二宫（西南）空亡");
  });
  it("整步大运与月柱代运均有两字，长短文按来源区分", () => {
    const readings = Array.from("癸酉", s => projectYinPeriod(pan, "乙巳", s));
    for (const month of [false, true]) {
      const blocked = periodGuidance(pan, readings, false, month);
      expect(blocked.reason).toContain("坤二宫乙入墓");
      expect(blocked.action).toContain("不能只按空亡处理");
      expect(blocked.site).toEqual({ n: 8, symbol: "庚" });
    }
    const clear = questionChart("1991-08-07T20:00");
    const points = Array.from("癸酉", s => projectYinPeriod(clear, "乙巳", s));
    const whole = periodGuidance(clear, points);
    const before = periodGuidance(clear, points, false, true);
    expect(whole.reason).toMatch(/大运癸落.+大运酉落/);
    expect(whole.action).toContain("大运癸在坤二宫");
    expect(projectedPractice(points, false).short).toContain("大运癸在坤二宫");
    expect(before.reason).toMatch(/月柱癸落.+月柱酉落/);
    expect(before.action).toContain("月柱癸在坤二宫");
    expect(whole.verdict).toBe(before.verdict);
  });
  it("同段重合不重复列害，年支对宫保留调整余地", () => {
    expect(at("庚戌", "庚").reason.match(/庚击刑/g)).toHaveLength(1);
    const original = at("壬子", "庚");
    expect(original.reason).toContain("与本人宫相对");
    expect(original.action).toContain("可调整的日期");
    expect(at("壬子", "庚", true).action).toContain("交运前");
    expect(original.action).not.toContain("交运前");
  });
  it("童限两字共用一组流年，时家不混入阴盘调理", () => {
    for (const method of ["yinpan", "zhirun", "chaibu"] as const) {
      const chart = questionChart("2021-08-19T10:00", method);
      const readings = Array.from("丙申", s =>
        projectYinPeriod(chart, "丙午", s)
      );
      const note = periodGuidance(chart, readings, false, true);
      expect(note.reason.match(/年干丙/g)).toHaveLength(1);
      expect(note.reason).toMatch(/月柱丙落.+月柱申落/);
      if (method !== "yinpan")
        expect(note.action + note.verdict).not.toMatch(/拆|补|移星|吉|凶/);
    }
    expect(periodPractice(["空亡", "门迫"])).toMatch(
      /书面确认.+受限条件.+现场/
    );
    expect(periodPractice(["入墓"])).toContain("搁置");
  });
});

it("年支定位不代替查宫，丙墓不安在亥上，也不牵连无害宫", () => {
  const pan = questionChart("1983-10-22T06:30");
  const reading = projectYinPeriod(pan, "癸亥", "戊");
  expect(reading.yearBranch.marks).toEqual([]);
  const note = periodGuidance(pan, [reading]);
  expect(note.verdict).toBe("偏凶，宜守");
  expect(pan.cells[2].ground).toBe("壬己");
  expect(note.reason).toContain("坤二宫己击刑");
  expect(note.reason).toContain("年支亥落乾六宫，原宫受限");
  expect(note.reason).toContain("乾六宫丙入墓");
  expect(note.reason).toContain("戊落坤二宫，原宫受限");
  expect(note.reason).not.toMatch(/戊击刑|生助本人/);
  const clear = questionChart("1991-08-07T02:00");
  const mixed = periodGuidance(clear, [projectYinPeriod(clear, "癸亥", "戊")]);
  expect(mixed.verdict).toBe("取用受阻，不以吉论");
  expect(mixed.reason).toContain("乾六宫丙入墓");
  expect(mixed.reason).toContain("年干癸落坎一宫，生助本人");
  expect(note.action).toContain("搁置的资源");
  expect(note.reason + note.action).not.toMatch(/亥入墓|才考虑补/);
});
it("只空亡也不作助力，同一宫的四害不重复", () => {
  const pan = questionChart("1982-03-03T04:30");
  const note = periodGuidance(pan, [projectYinPeriod(pan, "辛卯", "辛")]);
  expect(note.reason.match(/坤二宫空亡/g)).toHaveLength(1);
  expect(note.reason).not.toContain("生助本人");
  expect(note.verdict).not.toMatch(/偏吉|吉中|有助|宜进/);
});

it("本人宫独有寄干入墓，年支生本人宫仍不作助力，不据此替当令字拆补", () => {
  const pan = questionChart("1993-01-01T06:17");
  const reading = projectYinPeriod(pan, "辛丑", "卯");
  expect(reading.self).toBe(6);
  expect(reading.yearBranch.toSelf).toBe("生我");
  const note = periodGuidance(pan, [reading]);
  expect(note.reason).toContain("本人日干壬在乾六宫");
  expect(note.reason).toContain("乾六宫丙入墓");
  expect(note.reason).toContain("年支丑落艮八宫，生本人宫，不计助力");
  expect(note.verdict).toBe("本人宫受限，不以吉论");
  expect(note.reason + note.action).not.toMatch(
    /壬入墓|生助本人|才考虑拆|才考虑补|扩大/
  );
});

it("核物只跟当段采用的原宫原字，不混入其他受限宫", () => {
  const at = (hour: string, annual: string) => {
    const pan = questionChart("1992-01-18T" + hour + ":11");
    return periodGuidance(pan, [projectYinPeriod(pan, annual, "乙")]);
  };
  expect(at("01", "辛亥")).toMatchObject({ site: { n: 9, symbol: "辛" } });
  expect(at("05", "辛亥")).toMatchObject({ site: { n: 3, symbol: "乙" } });
  const tomb = at("01", "丁未");
  expect(tomb.action).toContain("搁置的资源");
  expect(tomb.reason).toContain("巽四宫壬击刑");
  expect(tomb.site).toEqual({ n: 4, symbol: "壬" });
});

it("当令和年干只标方位相对，不套年支触发或问事应期", () => {
  const annual = (
    year: number,
    month: number,
    day: number,
    hour: number,
    gender: "male" | "female",
    target: number
  ) => {
    const b = buildBaziChart({
      year,
      month,
      day,
      hour,
      gender,
      minute: 8,
      trueSolarTime: false,
      autoChinaDst: false,
      splitZiHour: true,
    });
    const { pan, years } = getBirthQimenYears(b, {
      fromYear: target,
      toYear: target,
    });
    return years[0].segments.map(s => periodGuidance(pan, s.readings));
  };
  const [before, after] = annual(1979, 10, 5, 9, "male", 2033);
  expect(before.reason).not.toContain("与本人宫相对");
  expect(after.reason).toMatch(/当令辰落巽四宫[^。]*与本人宫相对/);
  expect(after.reason + after.action).not.toMatch(/冲实|冲动|变动的日期/);
  const [stem] = annual(1978, 5, 18, 16, "female", 2036);
  expect(stem.reason).toMatch(/年干丙落震三宫[^。]*与本人宫相对/);
  expect(stem.reason).not.toMatch(/年支辰[^。]*与本人宫相对/);
  for (const limited of annual(1982, 5, 6, 4, "female", 2027)) {
    expect(limited.reason).toContain("坤二宫甲入墓");
    expect(limited.reason).toContain("乾六宫丙入墓");
    expect(limited.reason).not.toMatch(/戊入墓|未入墓|坤二宫丙入墓/);
    expect(limited.verdict).not.toMatch(/偏吉|宜进/);
  }
});

// W09 ¶4096、4624 同盘异时。子年冲本人离九，不是冲时干辛所在的震三。
it("同一对宫只标一次，年支与当令重合时保留年支", () => {
  for (const time of ["13:59", "14:39"]) {
    const pan = questionChart("2007-07-04T" + time);
    const p = projectYinPeriod(pan, "戊子", "子");
    expect([p.self, p.platform, p.yearBranch.n]).toEqual([9, 3, 1]);
    const note = periodGuidance(pan, [p]);
    expect(note.reason.match(/与本人宫相对/g)).toHaveLength(1);
    expect(note.reason).toMatch(/年支子落坎一宫[^。]*与本人宫相对/);
  }
});

it("同宫地盘辛击刑与地寄乙入墓均受限，不借给当令丁或年支午", () => {
  const b = buildBaziChart({
    year: 1982,
    month: 2,
    day: 2,
    hour: 22,
    minute: 0,
    gender: "male",
    timezoneOffsetMinutes: 480,
    trueSolarTime: false,
    autoChinaDst: false,
    splitZiHour: true,
  });
  const {
    pan,
    years: [year],
  } = getBirthQimenYears(b, { year: 2026 });
  expect(pan.cells[9]).toMatchObject({ sky: "丁", ground: "辛" });
  expect(pan.cells[2]).toMatchObject({ sky: "丙", ground: "癸乙" });
  const note = periodGuidance(pan, year.segments[0].readings);
  expect(note.verdict).toBe("偏凶，宜守");
  expect(note.reason.match(/离九宫辛击刑/g)).toHaveLength(1);
  expect(note.reason).toContain("坤二宫乙入墓");
  expect(note.reason).toMatch(/辛主变革.+犯错/);
  expect(note.reason).not.toMatch(/丁击刑|午击刑|丙入墓|生助本人/);
  expect(note.site).toEqual({ n: 9, symbol: "辛" });
});

describe("生时岁运只在受查原宫解释离九辛刑", () => {
  const chart = (month: number, day: number, hour: number) =>
    buildBaziChart({
      year: 1982,
      month,
      day,
      hour,
      minute: 0,
      gender: "male",
      timezoneOffsetMinutes: 480,
      trueSolarTime: false,
      autoChinaDst: false,
      splitZiHour: true,
    });
  const actions = /小首饰|珠串|羊摆件|先核对改动/;
  it.each([
    [2, 2, 22, 2026, "丁", "辛"],
    [1, 2, 10, 2026, "辛", "戊"],
    [1, 9, 8, 2026, "辛", "辛"],
    [1, 8, 2, 2025, "戊辛", "丙"],
    [1, 8, 2, 2026, "戊辛", "丙"],
  ] as const)(
    "%i月%i日%i时，%i年天%s地%s只说一次",
    (month, day, hour, year, sky, ground) => {
      const {
        pan,
        years: [y],
      } = getBirthQimenYears(chart(month, day, hour), { year });
      expect(pan.cells[9]).toMatchObject({ sky, ground });
      const readings = y.segments[0].readings;
      const first = readings[0];
      if (year === 2025) {
        expect(first.self).toBe(9);
        expect([
          first.yearStem.n,
          first.yearBranch.n,
          ...readings.map(r => r.luck?.n),
        ]).not.toContain(9);
      } else {
        expect(first.yearBranch.symbol).toBe("午");
        expect(first.yearBranch.n).toBe(9);
      }
      const note = periodGuidance(pan, readings);
      expect(note.reason.match(/转看犯错/g)).toHaveLength(1);
      expect(note.reason.match(/离九宫辛击刑/g)).toHaveLength(1);
      expect(note.reason).not.toMatch(actions);
      expect(note.reason + note.action).not.toMatch(/午击刑|午犯错/);
      // 本人原宫独有，不能替当年指定核物。次年午到同宫才触发。
      if (year === 2025) {
        expect(note.site).not.toEqual({ n: 9, symbol: "辛" });
        expect(note.action).not.toMatch(actions);
        return;
      }
      expect(note.site).toEqual({ n: 9, symbol: "辛" });
      expect(note.action).toMatch(/正南.*查看有无小首饰、珠串.*拆.*拿出正南/);
      expect(note.action).toMatch(
        /找不到对应物就先不动.*已拿干净就停.*拆不干净.*才可考虑.*羊摆件/
      );
      expect(note.action.match(/羊摆件/g)).toHaveLength(1);
    }
  );
  it("离九地辛未被本人或运年取到时不套用", () => {
    const {
      pan,
      years: [y],
    } = getBirthQimenYears(chart(1, 1, 6), { year: 2025 });
    expect(pan.cells[9].ground).toBe("辛");
    const note = periodGuidance(pan, y.segments[0].readings);
    expect(note.reason + note.action).not.toMatch(
      /转看犯错|小首饰|珠串|羊摆件/
    );
  });
  it.each(["chaibu", "zhirun"] as const)(
    "时家%s即使见天辛和年支午也不套用",
    method => {
      const {
        pan,
        years: [y],
      } = getBirthQimenYears(chart(1, 1, 18), { year: 2026 }, method);
      expect(pan.cells[9].sky).toBe("辛");
      const readings = y.segments[0].readings;
      expect(readings[0].yearBranch.n).toBe(9);
      const note = periodGuidance(pan, readings);
      expect(note.reason + note.action).not.toMatch(
        /转看犯错|小首饰|珠串|羊摆件/
      );
    }
  );
  it("首运前进气试算只展示依据，不能把动作写在依据里", () => {
    const {
      pan,
      years: [y],
    } = getBirthQimenYears(chart(1, 1, 6), { year: 1990 });
    const trial = y.segments.find(s => s.earlyEntry && s.luck?.step === 1);
    expect(trial).toBeDefined();
    const { reason } = periodGuidance(pan, trial!.readings, true);
    expect(reason.match(/转看犯错/g)).toHaveLength(1);
    expect(reason).not.toMatch(actions);
  });
});

it("巳定位巽宫，按同宫癸核物，不能误补同段坤二的空亡", () => {
  const pan = questionChart("1991-08-03T14:00");
  const note = periodGuidance(pan, [projectYinPeriod(pan, "乙巳", "癸")], true);
  expect(note.site).toEqual({ n: 4, symbol: "癸" });
  expect(note.action).toMatch(/东南癸击刑.+拆不干净.+按癸的刑位取合/);
  expect(note.action + note.reason).not.toMatch(/巳击刑|羊摆件|原方添/);
});
