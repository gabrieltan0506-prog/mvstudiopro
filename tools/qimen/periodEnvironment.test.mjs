import { voidPlan } from "./voidPractice.mjs";
import A from "node:assert/strict";
import { buildBaziChart } from "../../shared/bazi/chart.ts";
import {
  getBirthQimenYears,
  periodGuidance,
} from "../../shared/bazi/qimenYears.ts";
import { firstEntryTrial, sameBirthPillars } from "./sameBirthPillars.mjs";
import { environmentPlan, environmentView } from "./periodEnvironment.mjs";
import { palaceLabels } from "../../shared/bazi/yinMarks.ts";
let multiple = 0,
  mixed = 0;
const counts = new Map(),
  stems = new Set();
for (let i = 0; i < 84; i++) {
  const b = buildBaziChart({
    gender: i % 2 ? "female" : "male",
    year: 1979 + (i % 31),
    month: 1 + (i % 12),
    day: 1 + (i % 28),
    hour: i % 24,
    minute: 17,
    trueSolarTime: false,
    autoChinaDst: false,
    splitZiHour: true,
  });
  const start = i % 5 === 0 ? 1979 + (i % 31) : 2026;
  const { pan, years } = getBirthQimenYears(b, {
    fromYear: start,
    toYear: start + 7,
  });
  const original = JSON.stringify([pan, years]);
  for (const y of years)
    for (const z of y.segments) {
      const result = periodGuidance(
        pan,
        z.readings,
        !!z.earlyEntry,
        !!z.monthAsLuck
      );
      const same = sameBirthPillars(b, pan);
      const plan = environmentPlan(pan, z, same, result);
      A.equal(environmentPlan(pan, z, false, result), null);
      A.equal(
        environmentPlan({ ...pan, purpose: "question" }, z, true, result),
        null
      );
      A.equal(environmentPlan({ ...pan, manual: true }, z, true, result), null);
      A.equal(
        environmentPlan(pan, { ...z, approximate: true }, true, result),
        null
      );
      if (!same || firstEntryTrial(z) || z.approximate) {
        A.equal(plan, null);
        continue;
      }
      const ns = new Set(
        z.readings
          .flatMap(r => [r.luck?.n, r.yearStem.n, r.yearBranch.n])
          .filter(Boolean)
      );
      A.deepEqual(new Set(plan.places.map(p => p.n)), ns);
      A.equal(plan.places.length, ns.size);
      const view = environmentView(pan, z, same, result, x => x);
      A.match(view, /M-V17.*W03.*一百天内不动/);
      A.doesNotMatch(view, /undefined|NaN|保证见效/);
      A.equal(view.includes("data-void-example"), plan.kind === "空");
      const actual = plan.checks.map(s => s.n + s.symbol);
      const expected = plan.places.flatMap(p =>
        p.limits.filter(m => m.endsWith("击刑")).map(m => p.n + m[0])
      );
      A.deepEqual(actual.slice().sort(), expected.sort());
      if (actual.length > 1) {
        multiple++;
        A.equal((view.match(/data-check-stem=/g) ?? []).length, actual.length);
        A.equal((view.match(/aria-pressed="true"/g) ?? []).length, 1);
        A.deepEqual(plan.checks[0], result.site);
      }
      if (plan.places.some(p => p.limits.includes("门迫")))
        A.match(view, /环境取象/);
      if (plan.places.some(p => p.limits.some(m => m.endsWith("入墓"))))
        A.match(view, /出墓复核/);
      counts.set(plan.kind, (counts.get(plan.kind) || 0) + 1);
      if (plan.kind === "刑") {
        stems.add(plan.site.symbol);
        const current = plan.places.find(p => p.n === plan.site.n);
        const vacant = current.limits.includes("空亡");
        A.equal(view.includes("若要冲空亡"), vacant);
        if (vacant) {
          mixed++;
          A.ok(
            view.includes(
              "先化解" +
                current.limits.filter(v => v.endsWith("击刑")).join("、")
            )
          );
        }
        A.ok(
          palaceLabels(plan.site.n, pan.cells[plan.site.n], pan.chief).includes(
            plan.site.symbol + "击刑"
          )
        );
        A.match(view, /没有对应物.*固定设施.*已拆净.*拆后复核仍有残留/);
        A.equal(
          view.includes("羊摆件"),
          plan.site.symbol === "辛" && plan.site.n === 9
        );
      }
      if (plan.kind === "空") {
        A.doesNotMatch(view, /<select/);
        A.ok(voidPlan(pan, plan.site.n)?.hidden);
        A.deepEqual(
          palaceLabels(plan.site.n, pan.cells[plan.site.n], pan.chief),
          ["空亡"]
        );
      }
      if (plan.kind === "迫") A.doesNotMatch(view, /<select/);
    }
  A.equal(JSON.stringify([pan, years]), original);
}
A.equal(counts.size, 4);
A.equal(stems.size, 6);
A.ok(multiple && mixed);
console.log(Object.fromEntries(counts), [...stems], { multiple, mixed });
