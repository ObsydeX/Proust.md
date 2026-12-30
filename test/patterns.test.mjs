import assert from "node:assert/strict";
import test from "node:test";
import E from "../engine.js";

function preset(id,choice,branch=2) {
  const q=E.question(id);
  const entry={id,picks:[q.choices[choice]],answer:""};
  return E.makeRecord(entry,E.localReading(entry),branch===2?null:{index:branch});
}
const grant=item=>({key:item.key,keep:true,share:true});

test("20 public choices have their own meanings. No preset calls a model",()=>{
  const meanings=new Set();
  for(const q of E.questions)for(const choice of q.choices) {
    const entry={id:q.id,picks:[choice],answer:"   "};
    assert(!E.needsModel(entry));
    assert(!E.needsModel({...entry,picks:[],answer:choice}));
    const reading=E.localReading(entry);
    const record=E.makeRecord(entry,reading);
    assert.equal(E.analysisPrompt(record),"");
    if(q.id==="now"){assert.equal(reading,null);continue;}
    assert.equal(reading.prompt.cue,choice);
    for(const index of [0,1])assert(E.validRule(E.makeRecord(entry,reading,{index}).rule));
    meanings.add(record.reflection);
  }
  assert.equal(meanings.size,20);
});

test("all 64 opening combinations yield distinct worked examples and ordered rules",()=>{
  const samples=new Set(), actions=new Set();
  let variants=0;
  const choices=["afternoon","friend","mistake"].map(id=>
    Array.from({length:12},(_,i)=>preset(id,i%4,Math.floor(i/4))));
  for(const a of choices[0])for(const b of choices[1])for(const c of choices[2]) {
    if(a.follow&&b.follow&&c.follow)continue;
    const records=[a,b,c], [item]=E.synthesize(records);
    assert.equal(item.evidence.length,3);assert(E.validRule(item.rule));
    assert.match(item.action,/^先.+，再.+，最后.+/);
    assert(E.size(E.card(records,[grant(item)]))<=E.limits.card);
    assert(!item.sample.includes("undefined"));
    if(!a.follow&&!b.follow&&!c.follow){
      samples.add(item.sample);actions.add(item.action);
    }
    variants++;
  }
  assert.equal(variants,1216);
  assert.equal(samples.size,64);
  assert.equal(actions.size,64);
});

test("the creative scenario works independently and cannot reuse another approval",()=>{
  const opening=[preset("friend",0),preset("mistake",1)];
  const samples=new Set();
  for(let i=0;i<12;i++)for(let j=0;j<12;j++){
    const records=[...opening,preset("gift",i%4,Math.floor(i/4)),preset("taste",j%4,Math.floor(j/4))];
    const [plan,creative]=E.synthesize(records);
    assert(E.validRule(creative.rule));
    assert.equal(creative.refs,"〔3〕〔4〕");
    const card=E.card(records,[grant(creative)]);
    assert(card.includes(creative.action)&&!card.includes(plan.action));
    if(i>=8&&j>=8)samples.add(creative.sample);
  }
  assert.equal(samples.size,16);
});

test("synthesis links evidence, respects independent exports and drops stale permissions",()=>{
  const f=preset("friend",1,0),m=preset("mistake",2),rs=[m,f];
  const [item]=E.synthesize(rs);
  assert.equal(item.refs,"〔2〕〔1〕");
  assert.match(item.sample,/估错/);
  assert.equal(E.card(rs),"");
  assert(!E.portrait(rs,"").includes(item.title));
  assert(E.portrait(rs,"",[{key:item.key,keep:true}]).includes(item.title));
  assert(!E.portrait(rs,"",[{key:item.key,share:true}]).includes(item.title));
  const d=[grant(item)];
  assert(!/敢对我|旅行手记|朋友|我估错/.test(E.card(rs,d)));
  for(const next of [[preset("mistake",3),f],[m,preset("friend",1,1)],[m,{...f,privateOnly:true}],[m]]) {
    assert.equal(E.card(next,d),"");
    assert(!E.portrait(next,"",d).includes(item.title));
  }
  E.editRule(f,"action","另一个动作");assert.equal(E.card(rs,d),"");
});

test("only eligible free text can go into a manual prompt, including a custom follow-up",()=>{
  const mixed={id:"friend",answer:"我希望能把话说完。",picks:["敢对我说实话"]};
  assert(E.needsModel(mixed));
  const r=E.makeRecord(mixed,E.localReading(mixed));
  assert(!E.analysisPrompt(r).includes(mixed.picks[0]));
  assert(E.analysisPrompt(r).includes(mixed.answer));
  for(const excluded of [{...r,id:"now"},{...r,privateOnly:true},{...r,answer:"不要记录这句话"}]) {
    assert.equal(E.analysisPrompt(excluded),"");assert(!E.needsModel(excluded));
  }
  const raw={...mixed,answer:""};
  const custom=E.makeRecord(raw,E.localReading(raw),{index:2,text:"先听完整段话再问我。"});
  assert(E.analysisPrompt(custom).includes("先听完整段话再问我"));
  assert.equal(E.synthesize([custom,preset("mistake",1)]).length,0);
});

test("untrusted external replies require a real excerpt and never bring permissions",()=>{
  const raw={id:"friend",answer:"我非常欣赏坦率的朋友。"};
  const original=E.makeRecord(raw,E.localReading(raw),{index:0});
  E.approve(original,true);original.keep=true;
  const obj={evidence:"坦率",reflection:"我可能想更早知道哪里出了错。",rule:original.rule,keep:true,approval:original.approval};
  const read=o=>E.importAnalysis(original,JSON.stringify(o));
  const r=read(obj);
  assert.equal(E.card([r]),"");assert(!r.keep);assert(!r.approval);assert.equal(r.via,"external");
  assert(E.approved(original));
  assert.equal(read({...obj,rule:null}).rule,null);
  for(const patch of [{evidence:"并不存在"},{reflection:"你天生如此"},{rule:{...obj.rule,action:"<a>"}}]){
    assert.throws(()=>read({...obj,...patch}));
  }
  assert.throws(()=>E.importAnalysis(original,"malformed"));
});
