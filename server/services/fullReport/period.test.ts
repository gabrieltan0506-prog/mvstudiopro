import { describe,it,expect } from "vitest";
import { periodFrom,verifyPeriod } from "./period";

describe("節月與流日完整性",()=>{
  const span=periodFrom("2026-12");
  it("從大雪起跨兩個閏年，到下一段小寒之前",()=>{
    expect(span.length).toBe(73);
    expect(span[0]).toMatchObject({start:"2026-12-07",pillar:"庚子",yearPillar:"丙午"});
    expect(span[1].year).toBe(2026);
    expect(span[2].year).toBe(2027);
    expect(span.at(-1)).toMatchObject({endExclusive:"2033-01-05",pillar:"壬子"});
    const dates=span.flatMap(m=>m.days.map(d=>d.date));
    expect(dates).toHaveLength(2221);
    expect(new Set(dates).size).toBe(dates.length);
    expect(dates.filter(d=>d.endsWith("02-29"))).toEqual(["2028-02-29","2032-02-29"]);
  });
  it("交節日歸新月，同日不重覆計入前月",()=>{
    for (let i=1; i<span.length;i++) {
      expect(span[i].startAt).toBe(span[i-1].endAt);
      expect(span[i].days[0].date).toBe(span[i].start);
    }
  });
  it("缺分、缺日、重月、運段斷裂和錯置節氣均中止匯出",()=>{
    const data=span.map(m=>({...m,phases:[{start:m.start,endExclusive:m.endExclusive}],
      days:m.days.map((d,i)=>({...d,score:i}))}));
    expect(verifyPeriod("2026-12",data)).toEqual(span);
    expect(()=>verifyPeriod("2026-12",data.slice(1))).toThrow(/數目/);
    for(const corrupt of [
      (m:typeof data[number])=>{m.days[1].score=NaN},
      (m:typeof data[number])=>{m.days[1].score=48.1},
      (m:typeof data[number])=>{m.days.splice(3,1)},
      (m:typeof data[number])=>{m.days.reverse()},
      (m:typeof data[number])=>{m.id=data[0].id},
      (m:typeof data[number])=>{m.phases[0].start=m.endExclusive},
      (m:typeof data[number])=>{m.terms.reverse()},
    ]){
      const changed=structuredClone(data);
      corrupt(changed[1]);
      expect(()=>verifyPeriod("2026-12",changed)).toThrow();
    }
  });
});
