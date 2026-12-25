import {readFileSync} from "node:fs";
import {describe,it,expect} from "vitest";
import {planFor,appointmentsFor,scheduleNote,preferences,eventsFor,themes} from "./plans";
import {periodFrom} from "./period";
const read=(file:string)=>JSON.parse(readFileSync(new URL(file,import.meta.url),"utf8"));
const {terms}=read("./seasons/seasons.json");
const {topics}=read("./prevention/prevention.json");
const p=periodFrom("2026-12");
const m={...p[0],tag:"交件",topics:["出行","合约"],action:"先核對附件",tendency:"行程待定",basis:["月支與流年相沖"]};
describe("生活安排與事件分流",()=>{
  it("一百四十六個節氣都有可跟進的安排",()=>{
    const list=p.flatMap(q=>q.terms.map(t=>{
      const s=terms.find((e:{longitude:number})=>e.longitude===t.longitude);
      expect(s.nameCN).toBe(t.name);
      const a=planFor({...m,...q},s,topics,{});
      for(const text of [a.habit,a.reason,a.frequency,a.week,a.alternative,a.exception]) expect(text.trim().length).toBeGreaterThan(2);
      return a.name;
    }));
    expect(list).toHaveLength(146);
    expect(new Set(list).size).toBe(24);
  });
  it("只按已知條件調整，不將個人補充直接印出",()=>{
    const spring=terms[0];
    const none=planFor(m,spring,topics,{});
    const no=planFor(m,spring,topics,{away:"no",nightShift:"no"});
    const restricted=planFor(m,spring,topics,{limitedActivity:"yes"});
    expect(no.context).not.toBe(none.context);
    expect(no.routine).not.toBe(none.routine);
    expect(restricted.habit).not.toMatch(/走一小圈/);
    expect(planFor(m,spring,topics,{nightShift:"yes"}).focus).toBe("sleep");
    expect(planFor(m,terms[22],topics,{climate:"hot"}).focus).toBe("heat");
    expect(scheduleNote("我希望在傍晚活動")).toContain("傍晚");
    expect(scheduleNote("不想在傍晚活動，私有文字")).not.toMatch(/私有文字|傍晚/);
    expect(preferences.safeParse({supplement:"a".repeat(2001)}).success).toBe(false);
    expect(preferences.safeParse({adminOnlyZh:[]}).success).toBe(false);
  });
  it("炎熱時以實況為準，按週安排活動，不以節令推測戶外溫度",()=>{
    for (const term of terms){
      const item=planFor(m,term,topics,{goal:"activity",climate:"hot"});
      expect(item.habit).toContain("清涼室內");
      expect(item.habit+item.alternative).not.toContain("快走");
      expect(item.frequency).not.toContain("每日安排一次");
    }
  });
  it("未填、無預約、有預約分開，交節當天只列一次",()=>{
    expect(appointmentsFor(m,{})).toBeUndefined();
    expect(appointmentsFor(m,{appointments:[]})).toEqual([]);
    const ap=preferences.parse({appointments:[{date:m.endExclusive,kind:"visit"}]});
    expect(appointmentsFor(m,ap)).toEqual([]);
    expect(appointmentsFor({...m,...p[1]},ap)).toEqual([{date:m.endExclusive,title:"已約覆診"}]);
    expect(()=>preferences.parse({appointments:[{date:"2030-02-29",kind:"visit"}]})).toThrow();
  });
  it("六類事件與當月依據相連，拒絕無依據提醒",()=>{
    expect(eventsFor(m).map(e=>e.theme)).toEqual(["出行","合約"]);
    expect(eventsFor({...m,topics:themes})).toHaveLength(6);
    expect(()=>eventsFor({...m,basis:[]})).toThrow();
  });
});
