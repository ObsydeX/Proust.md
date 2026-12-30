import assert from "node:assert/strict";
import test from "node:test";
import E from "../engine.js";

function preset(id,choice,branch=2) {
  const q=E.question(id);
  const entry={id,picks:[q.choices[choice]],answer:""};
  return E.makeRecord(entry,E.localReading(entry),branch===2?null:{index:branch});
}
const grant=(item,variant="base")=>{
  const d=E.choose(item,variant);
  d.keep=true;
  E.allowChoice(d,true);
  return d;
};

test("46 non-private choices have distinct meanings. Presets never become free text",()=>{
  const meanings=new Set();
  for(const q of E.questions)for(const choice of q.choices) {
    const entry={id:q.id,picks:[choice],answer:"   "};
    assert(!E.hasCustomText(entry));
    assert(!E.hasCustomText({...entry,picks:[],answer:choice}));
    const reading=E.localReading(entry);
    const record=E.makeRecord(entry,reading);
    assert.equal(E.analysisPrompt(record),"");
    if(q.sensitive){assert.equal(reading,null);continue;}
    assert.equal(reading.prompt.cue,choice);
    for(const index of [0,1])assert(E.validRule(E.makeRecord(entry,reading,{index}).rule));
    meanings.add(record.reflection);
  }
  assert.equal(meanings.size,46);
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
    assert.notEqual(item.highlight,item.contrast.highlight);
    assert.notEqual(item.action,item.contrast.action);
    assert.equal(item.sample.replace(item.highlight,""),item.contrast.sample.replace(item.contrast.highlight,""));
    assert(E.card(records,[grant(item,"contrast")]).includes(item.contrast.action));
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
    assert.notEqual(creative.highlight,creative.contrast.highlight);
    assert.notEqual(creative.action,creative.contrast.action);
    assert(E.card(records,[grant(creative,"contrast")]).includes(creative.contrast.action));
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
  assert.equal(item.refs,"〔1〕〔2〕");
  assert.match(item.sample,/估错/);
  assert.equal(E.card(rs),"");
  assert(!E.portrait(rs,"").includes(item.title));
  assert(E.portrait(rs,"",[{...E.choose(item,"base"),keep:true}]).includes(item.title));
  assert(!E.portrait(rs,"",[{...grant(item),keep:false}]).includes(item.title));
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
  assert(E.hasCustomText(mixed));
  const r=E.makeRecord(mixed,E.localReading(mixed));
  assert(!E.analysisPrompt(r).includes(mixed.picks[0]));
  assert(E.analysisPrompt(r).includes(mixed.answer));
  for(const excluded of [{...r,id:"now"},{...r,privateOnly:true},{...r,answer:"不要记录这句话"}]) {
    assert.equal(E.analysisPrompt(excluded),"");assert(!E.hasCustomText(excluded));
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

test("pair choices, alternatives and manual rules have separate, revocable consent",()=>{
  const rs=[preset("friend",1),preset("mistake",2),preset("afternoon",2)];
  const [item]=E.synthesize(rs);
  const blank=E.choose(item,null);
  assert.throws(()=>E.allowChoice(blank,true));
  const alt=grant(item,"contrast");
  assert(E.card(rs,[alt]).includes(item.contrast.action));
  assert(!E.card(rs,[alt]).includes(item.action));
  assert(E.portrait(rs,"",[alt]).includes(item.contrast.sample));
  assert(!E.portrait(rs,"",[alt]).includes(item.sample));
  alt.rule.action="未经重新确认的动作";
  assert.equal(E.card(rs,[alt]),"");
  const own=E.choose(item,"own");
  assert.throws(()=>E.allowChoice(own,true));
  own.rule.action="先问我是否接受延期";
  E.allowChoice(own,true);
  assert(E.card(rs,[own]).includes(own.rule.action));
  assert(!E.portrait(rs,"",[own]).includes(item.title));
  E.allowChoice(own,false);
  assert.equal(E.card(rs,[own]),"");
});

test("negative statements and attributed opinions are not positive cues",()=>{
  const read=answer=>E.localReading({id:"friend",answer})?.prompt;
  for(const text of ["我不喜欢朋友直接指出错误","大家都觉得一个人散步最好","我从不直说","说到做到并非我最看重的事"]){
    assert.equal(read(text),undefined,text);
  }
  const mixed=read("我不喜欢朋友直接指出错误，我更需要有人耐心听我说话。");
  assert.match(mixed.scope,/烦恼/);
  assert.match(read("朋友说我该早点交付，不过我更喜欢一个人散步。").scope,/空闲/);
  assert.match(read("以前我会选择安静，现在更喜欢把事情做完。").scope,/交付/);
});

test("each new pair changes the example and keeps the other half fixed across both versions",()=>{
  let count=0;
  for(const {ids:[left,right]} of E.groups.slice(1,4)){
    const samples=new Set(), actions=new Set();
    const cases=id=>E.question(id).choices.flatMap((_,i)=>[0,1,2].map(branch=>preset(id,i,branch)));
    for(const a of cases(left))for(const b of cases(right)){
      const records=[a,b], [item]=E.synthesize(records);
      assert(E.validRule(item.rule));
      assert.equal(item.refs,"〔1〕〔2〕");
      assert.equal(item.sample.replace(item.highlight,""),item.contrast.sample.replace(item.contrast.highlight,""));
      assert.notEqual(item.sample,item.contrast.sample);
      assert.notEqual(item.action,item.contrast.action);
      for(const variant of ["base","contrast"]){
        const decision=grant(item,variant), d=[decision];
        assert(E.card(records,d).includes(decision.rule.action));
        assert(E.portrait(records,"",d).includes(variant==="base"?item.sample:item.contrast.sample));
        assert.equal(E.card([{...a,privateOnly:true},b],d),"");
        assert.equal(E.card([a,{...b,revised:true}],d),"");
      }
      if(!a.follow&&!b.follow){samples.add(item.sample);actions.add(item.action);}
      count++;
    }
    const expected=E.question(left).choices.length*E.question(right).choices.length;
    assert.equal(samples.size,expected);
    assert.equal(actions.size,expected);
  }
  assert.equal(count,504);
});

test("the longest generated rules of the five scenes fit on one card with full exceptions",()=>{
  const rs=[],ds=[];
  for(const g of E.groups.slice(0,5)){
    let longest=0,best;
    function visit(records){
      if(records.length<g.ids.length){
        const id=g.ids[records.length];
        E.question(id).choices.forEach((_,i)=>[0,1,2].forEach(branch=>visit([...records,preset(id,i,branch)])));
        return;
      }
      const [item]=E.synthesize(records);
      for(const v of ["base","contrast"]){
        const d=grant(item,v), len=E.size(E.ruleLine(d.rule));
        if(len>longest){longest=len;best={records,d};}
      }
    }
    visit([]);
    rs.push(...best.records);ds.push(best.d);
  }
  const doc=E.card(rs,ds);
  assert.equal(doc.match(/^- /gm).length,5);
  assert(E.size(doc)<=E.limits.card);
  for(const d of ds) assert(doc.includes(d.rule.except));
});

test("written, multiple and linked choices shape the follow-up order without treating links as facts",()=>{
  const base=E.basics.map(id=>preset(id,0)),ids=rs=>E.followups(rs).map(f=>f.id);
  assert.deepEqual(ids(base),["friend","value"]);
  const linked=[...base];
  linked[0]=preset("afternoon",2);linked[4]=preset("change",3);
  assert.equal(ids(linked)[0],"change");
  assert.match(E.followups(linked)[0].why,/改天/);
  for(const patch of [{privateOnly:true},{answer:"其他补充"},{revised:true},{via:"external"}]){
    assert.deepEqual(ids([{...linked[0],...patch},...linked.slice(1)]),ids(base));
  }
  const multi={id:"learn",answer:"",picks:E.question("learn").choices.slice(0,2)};
  base[3]=E.makeRecord(multi,E.localReading(multi));
  assert.equal(ids(base)[0],"learn");
  const custom={id:"role",answer:"我想先试着搭书架。"};
  base[5]=E.makeRecord(custom,E.localReading(custom));
  assert.deepEqual(ids(base),["role","learn"]);
  assert.equal(E.followups(base,new Set(["role"])).length,1);
  assert.deepEqual(E.followups(base,new Set(["role","learn"])),[]);
  assert.deepEqual(ids(base.map(r=>({...r,privateOnly:true}))),[]);
  const duplicate=base.map(r=>({...r,prompt:{...r.prompt,scope:"重复场合"}}));
  assert.equal(ids(duplicate).length,1);
});

test("temporary state never enters inference, links, external prompts or cards, even when the UI flag is absent",()=>{
  const rs=E.basics.map(id=>preset(id,0));
  for(const id of ["load","restore","now"]){
    const entry={id,picks:[E.question(id).choices[0]],answer:"我喜欢真诚的朋友",privateOnly:false};
    assert(!E.hasCustomText(entry));
    const r=E.makeRecord(entry,E.localReading({id:"friend",answer:entry.answer}),{index:1});
    assert(r.privateOnly);
    assert(!r.prompt&&!r.reflection&&!r.rule);
    assert.equal(E.analysisPrompt(r),"");
    assert.throws(()=>E.approve(r,true));
    assert.deepEqual(E.synthesize([...rs,r]),E.synthesize(rs));
    assert.deepEqual(E.followups([...rs,r]),E.followups(rs));
    assert(E.portrait([r],"").includes("仅记录这次的近况"));
    if(id!=="now")assert(!E.validPicks(id,E.question(id).choices));
  }
});

test("free text uses the local question context and abstains on unsupported or competing cues",()=>{
  const learn=answer=>E.localReading({id:"learn",answer});
  assert.equal(learn("我爱喝咖啡"),null);
  assert.equal(learn("动手试和请教别人都行"),null);
  assert.equal(learn("我不喜欢看别人做一遍"),null);
  assert.equal(learn(E.question("learn").demo).prompt.scope,"演示新做法");
  assert.equal(E.localReading({id:"role",answer:"我在书店旁边的公园散步"}),null);
});
