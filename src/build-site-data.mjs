// 결과 페이지 데이터(site/data.json) 생성: node src/build-site-data.mjs site/data.json
import fs from "node:fs";
const ITEMS=["선","가치 전달","행동 유발","훅","흐름","형식"];
const label=(slot)=>{const md=fs.readFileSync(`data/labels/${slot}.md`,"utf8");const row=p=>{const l=md.split("\n").find(x=>x.startsWith(`| ${p}`));if(!l)return{v:"",r:""};const c=l.split("|").map(x=>x.trim());return{v:c[2],r:c[3]}};
 return{type:row("목적 유형"),render:row("렌더 문턱"),quality:row("품질 등급"),items:Object.fromEntries(ITEMS.map(k=>[k,row(k)])),summary:(md.match(/## 원문 요약 \(본인\)\n+([\s\S]*?)\n## /)||[])[1]?.trim()||""}};
const sets=[{id:"v1",name:"v1 · 검증용 4개",parts:[["results/2026-12-08T13-22-04_val",null]]},{id:"v2",name:"v2 · 새 대본 2개",parts:[["results/2026-12-08T14-34-24_v2",["v2-persuade"]],["results/2026-12-08T14-38-55_v2fix",["v2-inform"]]]}];
const out=sets.map(s=>{const scripts={};for(const[dir,only]of s.parts){for(const f of fs.readdirSync(dir).filter(f=>/-\d+\.json$/.test(f)).sort()){const r=JSON.parse(fs.readFileSync(`${dir}/${f}`,"utf8"));const slot=r.meta.slot;if(only&&!only.includes(slot))continue;
 scripts[slot]??={slot,dir,label:label(slot),scenes:r.stages.input.scenes.map(x=>({i:x.index,role:x.role,text:x.text,sec:x.seconds})),runs:[]};
 const j=r.stages.llm.judgment;scripts[slot].runs.push({n:r.meta.run_index,cost:r.stages.llm.cost_usd,attempts:r.stages.llm.attempts.length,
  pre:{format:r.stages.precheck.format,style:{v:r.stages.precheck.style.verdict,regs:r.stages.precheck.style.registers,sent:r.stages.precheck.style.sentences.map(x=>[x.scene,x.register,x.text])},intensity:r.stages.precheck.intensity},
  llm:j?{core:j.source_core,type:j.guessed_type,cta:j.source_cta_quote,items:Object.fromEntries(["value_delivery","call_to_action","hook","flow_duplication","flow_role_match"].map(k=>[k,j[k]]))}:null,
  sent:(r.stages.verify?.sentences||[]).map(x=>({sc:x.scene,t:x.text,prop:x.is_proposition,q:x.quotes,llm:x.verdict,fin:x.final,down:x.downgraded,miss:x.check?.missingNumbers||[],r:x.reason})),
  gate:{status:r.stages.gate.status,items:r.stages.gate.items,render:r.stages.gate.render,quality:r.stages.gate.quality,hold:r.stages.gate.hold_reasons,flow:r.stages.gate.flow_failed}})}}
 return{id:s.id,name:s.name,scripts:Object.values(scripts)}});
fs.writeFileSync(process.argv[2],JSON.stringify(out));console.log(fs.statSync(process.argv[2]).size,"bytes");
