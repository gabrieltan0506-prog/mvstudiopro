import {describe,it,expect} from "vitest";
import {privateContext,language} from "./dossier";
const person={subjectId:"local-a",pillars:["甲子","丙寅","甲子","甲子"],startMonth:"2026-12"};
describe("每位命主使用同一份資料範圍",()=>{
  const a={subjectId:"local-a",role:"user" as const};
  const b={...a,role:"admin" as const};
  it("身分不改變選答解讀，補充文字按偏好擷取",()=>{
    const input={subjectId:a.subjectId,values:{nightShift:"no",supplement:"希望在下午活動"}};
    const user=privateContext(a,person,input);
    expect(user).toEqual(privateContext(b,person,input));
    expect(user.note).toContain("下午");
  });
  it("同盤也不允許讀取他人的問卷和原稿，管理員同樣適用",()=>{
    for(const actor of [a,b]){
      expect(()=>privateContext({...actor,subjectId:"local-b"},person)).toThrow();
      expect(()=>privateContext(actor,person,{subjectId:"local-b",values:{}})).toThrow();
      expect(()=>privateContext(actor,person,undefined,{subjectId:"local-b",pillars:person.pillars,windows:[]})).toThrow();
      expect(()=>privateContext(actor,person,undefined,{subjectId:a.subjectId,pillars:["乙丑",...person.pillars.slice(1)],windows:[]})).toThrow();
    }
  });
  it("報告語言取自偏好，預設簡體中文",()=>{
    expect(language()("流月與節氣")).toBe("流月与节气");
    expect(language("zh-Hant")("流月與節氣")).toBe("流月與節氣");
  });
});
