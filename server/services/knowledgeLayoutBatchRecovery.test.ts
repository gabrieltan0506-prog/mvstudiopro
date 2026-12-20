import {it,expect,vi} from 'vitest';
import {layoutFromSource} from '../../shared/editableLayout';
import {applyKnowledgeBookLayout} from '../../shared/knowledgeBookLayout';
import {reviewKnowledgeConversation} from './knowledgeConversationAdvisor';
import {knowledgeConversationRetryId} from './knowledgeConversationRetry';
function fixture(level:'full'|'concise'){
 const doc=layoutFromSource({kind:'knowledge-publication',owner:'7',sourceId:'new-epub',title:'饮食运动生活',body:'',pages:Array.from({length:9},(_,i)=>({pageIndex:i+1,headline:`知识${i}`,body:'原始详述。'.repeat(20)})),images:Object.fromEntries(Array.from({length:9},(_,i)=>[i+1,`gs://test/image-${i}.png`]))});
 const digest='d'.repeat(64),id='00000000-0000-4000-8000-000000000001';
 doc.publication!.source.detailLevel=level;
 doc.publication!.conversation=[{request:{id,action:'layout',layoutSourceDigest:digest,question:'按档位排版',imagePageIds:[],manuscript:doc.publication!.manuscript}}];
 const book={sourceDigest:digest,title:doc.title,detailLevel:level,pages:doc.pages.map(page=>({id:page.id,headline:page.headline,body:page.body,hasImage:true,imageStatus:'consistent' as const,imageDescription:'原图明确展示了本章主要知识。',facts:[{term:'知识',statement:'原有知识。'}],cautions:[]}))};
 const data=new Map<string,any>(),ctx={documentId:doc.id,purpose:'conversation' as const,batchIndex:0,attempt:0};
 const answer=(request:any)=>{const input=JSON.parse(request.contents[0].parts[0].text);return {kind:'knowledge_conversation_v1',requestId:input.conversation.requestId,answer:'按既有章节排版。',sources:[],supplementalImages:[],layoutPlan:{kind:'knowledge_book_layout_v1',sourceDigest:digest,chapters:input.bookLayout.pages.map((page:any)=>({pageId:page.id,presentation:{imageEvidencePageIds:level==='full'?[page.id]:[],reason:'原图承载主知识，保留条件。',reading:{version:1,subtitle:'',accent:'jade',blocks:[{type:'prose',title:page.headline,note:'',text:level==='full'?'简要读图提示。':'详细说明条件、因果与未由图片承载的知识。'.repeat(5)}]}}}))}};};
 const deps={load:async()=>doc as any,book:async()=>book,read:async(key:string)=>data.get(key),save:async(key:string,value:any)=>{data.set(key,structuredClone(value));}};
 return {doc,book,ctx,data,deps,answer};
}
it.each(['full','concise'] as const)('新%s JSON分批并发，失败保留在途成功结果，同请求恢复与后继恢复都不重购成功批次',async level=>{
 const f=fixture(level);let failed=false,active=0,peak=0;
 const post=vi.fn(async(request:any,scope:any)=>{expect(request.generationConfig.responseMimeType).toBe('application/json');active++;peak=Math.max(peak,active);try{
  if(scope.prefix.endsWith('/batch-1')&&!failed){failed=true;await new Promise(resolve=>setTimeout(resolve,1));throw Error('测试用明确派发前失败');}
  await new Promise(resolve=>setTimeout(resolve,10));return {status:200,text:JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(f.answer(request))}]}}]})};
 }finally{active--;}});
 await expect(reviewKnowledgeConversation(7,f.ctx,{...f.deps,post})).rejects.toThrow('明确派发前');expect(active).toBe(0);expect(peak).toBe(3);
 expect(Array.from(f.data.keys()).filter(key=>key.endsWith('/report.json'))).toHaveLength(2);
 const original=f.doc.publication!.conversation![0].request;
 const nextId=knowledgeConversationRetryId(7,f.doc.id,original.id);
 f.doc.publication!.conversation!.push({request:{...original,id:nextId,retryOf:original.id}});
 const context={...f.ctx,batchIndex:1};
 const answer=await reviewKnowledgeConversation(7,context,{...f.deps,post});expect(post).toHaveBeenCalledTimes(4);
 expect(answer.layoutPlan!.chapters.map(p=>p.pageId)).toEqual(f.doc.pages.map(p=>p.id));
 const before=JSON.stringify(f.doc.pages);
 const review:any={pages:f.doc.pages.map(page=>({...page,facts:[],cautions:[]}))};
 const view=applyKnowledgeBookLayout(f.doc,review,f.book,answer.layoutPlan);
 expect(view.doc.pages[0].body).toContain(level==='full'?'简要读图提示':'详细说明条件');expect(JSON.stringify(f.doc.pages)).toBe(before);
 await reviewKnowledgeConversation(7,context,{...f.deps,post});expect(post).toHaveBeenCalledTimes(4);
});
it('新任务不能只返回样式冒充正文编排完成',async()=>{
 const f=fixture('full');const post=vi.fn(async(request:any)=>{const answer=f.answer(request);answer.layoutPlan.chapters.forEach((p:any)=>delete p.presentation);return {status:200,text:JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(answer)}]}}]})};});
 await expect(reviewKnowledgeConversation(7,f.ctx,{...f.deps,post})).rejects.toThrow('实际展示正文');
 expect(Array.from(f.data.keys()).some(key=>key.endsWith('/report.json'))).toBe(false);
});
it('站长选排版模型：新批次按所选模型发送；恢复原请求时未完成组改用新模型，已完成组不重购',async()=>{
 const f=fixture('full');(f.doc.publication as any).parallel={channels:{},completed:[],family:'glm54'};
 let failOnce=true;const families:string[]=[];
 const post=vi.fn(async(request:any,scope:any)=>{families.push(`${scope.prefix.split('/').pop()}:${request.executionFamily}`);
  if(scope.prefix.endsWith('/batch-1')&&failOnce){failOnce=false;throw Error('测试用失败');}
  return {status:200,text:JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(f.answer(request))}]}}]})};});
 await expect(reviewKnowledgeConversation(7,f.ctx,{...f.deps,post})).rejects.toThrow('测试用失败');
 expect(families.every(x=>x.endsWith(':glm54'))).toBe(true);
 (f.doc.publication as any).layoutFamily='hydrogen';families.length=0;
 await reviewKnowledgeConversation(7,f.ctx,{...f.deps,post});
 expect(families).toEqual(['batch-1:hydrogen']);
 expect(f.data.get(Array.from(f.data.keys()).find(k=>k.endsWith('/batch-1/input.json'))!).layoutFamilyChangedFrom).toBe('glm54');
});
it('12-20 卓越稿排版不走 Opus：未单独选时按标准 glm54，计划路由没有任何 Opus 路由位；已存 Opus 序的原请求改发标准序',async()=>{
 const {knowledgePlannedRoutes}=await import('./knowledgePublicationRoutes');
 const f=fixture('full');(f.doc.publication as any).parallel={channels:{},completed:[],family:'opus55'};
 let failOnce=true;const sent:any[]=[];
 const post=vi.fn(async(request:any,scope:any)=>{sent.push({batch:scope.prefix.split('/').pop(),request});
  if(scope.prefix.endsWith('/batch-1')&&failOnce){failOnce=false;throw Error('测试用失败');}
  return {status:200,text:JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(f.answer(request))}]}}]})};});
 await expect(reviewKnowledgeConversation(7,f.ctx,{...f.deps,post})).rejects.toThrow('测试用失败');
 expect(sent.length).toBeGreaterThan(0);
 for(const {request} of sent){
  expect(request.executionFamily).toBe('glm54');
  expect(knowledgePlannedRoutes(request).some(route=>/opus|anthropic/.test(route.id)||route.channel==='anthropic')).toBe(false);
 }
 // 模拟旧版已存的 Opus 序原请求：恢复时改发标准序，不打 Opus。
 const key=Array.from(f.data.keys()).find(k=>k.endsWith('/batch-1/input.json'))!;
 const saved=f.data.get(key);f.data.set(key,{...saved,request:{...saved.request,executionFamily:'opus55'}});
 sent.length=0;
 await reviewKnowledgeConversation(7,f.ctx,{...f.deps,post});
 expect(sent.map(s=>`${s.batch}:${s.request.executionFamily}`)).toEqual(['batch-1:glm54']);
 expect(f.data.get(key).layoutFamilyChangedFrom).toBe('opus55');
 // 站长单独选优良：卓越稿排版按优良。
 (f.doc.publication as any).layoutFamily='hydrogen';
 const {knowledgeLayoutExecutionFamily}=await import('../../shared/knowledgePublicationParallel');
 expect(knowledgeLayoutExecutionFamily(f.doc.publication as any)).toBe('hydrogen');
});
