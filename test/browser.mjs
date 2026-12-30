// Synthetic answers only. Browser captures stay in ignored .qa/.
import assert from "node:assert/strict";
import {mkdir, readFile, writeFile} from "node:fs/promises";
import {createServer} from "node:http";
import {chromium} from "playwright-core";
import {makeServer} from "../server.mjs";

await mkdir(".qa",{recursive:true});
const indexUrl=new URL("../index.html",import.meta.url).href;
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || "chrome", headless:true});
const issues=[], audits=[], calls=[], metrics=[];
const sizes=[[1440,900],[768,1024],[375,812]];
async function session(width,height,url=indexUrl) {
  const p=await browser.newPage({viewport:{width,height},reducedMotion:"reduce",acceptDownloads:true});
  p.setDefaultTimeout(4000);
  p.on("pageerror",e=>issues.push(e.message));
  if(url===indexUrl) {
    p.on("request",r=>{if(r.url().startsWith("http"))issues.push("network call in file mode");});
    p.on("console",m=>{if(m.type()==="error") issues.push(m.text().slice(0,120));});
  }
  await p.addInitScript(()=>{
    window.lab={lcp:0,cls:0,maxEvent:0};
    for (const type of ["largest-contentful-paint","layout-shift","event"]) {
      new PerformanceObserver(l=>{
        for(const e of l.getEntries()){
          if(type==="largest-contentful-paint")window.lab.lcp=e.startTime;
          if(type==="layout-shift"&&!e.hadRecentInput)window.lab.cls+=e.value;
          if(type==="event"&&e.interactionId)window.lab.maxEvent=Math.max(window.lab.maxEvent,e.duration);
        }
      }).observe({type,buffered:true,durationThreshold:16});
    }
  });
  await p.goto(url);
  await p.locator(".lake").evaluate(img=>img.decode());
  if(url===indexUrl) await p.addScriptTag({path:"node_modules/axe-core/axe.min.js"});
  return p;
}

async function shot(p,name,check=false) {
  const file=name+p.viewportSize().width;
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),file+" horizontal overflow");
  await p.screenshot({path:".qa/"+file+".png",fullPage:true});
  if(check) {
    const fail=await p.evaluate(async()=>{
      // file:// stylesheets cannot be fetched again via XHR. Audit their computed styles.
      const result=await window.axe.run(document,{preload:false,runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21aa","wcag22aa"]}});
      return result.violations.map(v=>[v.id,v.nodes.map(n=>n.target.join(" "))]);
    });
    audits.push({file,fail});
    if(fail.length) console.log(file,fail);
  }
}
async function download(p,name){
  const event=p.waitForEvent("download");
  await p.click("#download");
  const item=await event;
  assert.equal(item.suggestedFilename(),name);
  const file=await readFile(await item.path(),"utf8");
  assert.equal(file,await p.textContent("#preview"));
  return file;
}
async function checkHeader(p) {
  const {width}=p.viewportSize();
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"overflow at "+width);
  assert.equal(await p.getAttribute("#github","href"),"https://github.com/ObsydeX/Proust.md");
  assert(await p.isVisible("#github svg"));
  for (const selector of [".section-label",".steps"]) {
    const lines=await p.locator(selector).evaluate(e=>e.offsetHeight/parseFloat(getComputedStyle(e).lineHeight));
    assert(lines<1.5,selector+" should stay on one line at "+width);
  }
}
async function mainPath(width,height) {
  const p=await session(width,height);
  const click=s=>p.click(s);
  const read=s=>p.locator(s).innerText();
  await shot(p,"first",true);
  await checkHeader(p);
  await p.keyboard.press("Tab");
  assert.equal(await p.evaluate(()=>document.activeElement.id),"github");
  await p.keyboard.press("Tab");
  assert(await p.evaluate(()=>document.activeElement.id==="demo"&&document.activeElement.matches(":focus-visible")));
  await p.keyboard.press("Enter");
  assert(await p.isVisible("dialog"));
  const a=await read("#example");
  await click("[name=example][value='1']");
  assert.notEqual(await read("#example"),a);
  await p.keyboard.press("Escape");
  await click("#help"); await click("#ok");
  await click("#privacy"); assert.equal(await p.locator("#local").count(),0);await click("#ok");
  await p.fill("#answer","   ");await click("#continue");
  assert.equal(await p.locator("#answer").evaluate(e=>e.validity.valid),false);
  await p.fill("#answer","把拖了两周的小项目发布出去，哪怕只有一个人用。");
  await click("#swap");
  await shot(p,"topics",width===375);
  await click("[data-topic=friend]");
  await p.fill("#answer","我最欣赏坦率的朋友。");
  await p.keyboard.press("Control+Enter");
  assert.match(await read("#prompt"),/初稿/);
  await shot(p,"follow",true);
  await click("[name=reply][value='1']");
  await click("#follow-form .primary");
  assert.match(await p.inputValue("#answer"),/小项目/);
  await click("#continue");
  assert.match(await read("#prompt"),/时间/);
  await click("[name=reply][value='0']");await click("#follow-form .primary");
  assert.match(await read("#prompt"),/错误/);
  await p.fill("#answer","保密字串 </textarea><img onerror=alert(1)> 原谅主动承认错误的人。");
  await p.check("#private");await click("#continue");
  assert.equal(await p.locator(".entry").count(),3);
  assert.equal(await p.locator("#share2").count(),0);
  assert.equal(await p.locator("article img").count(),0);
  await p.check("#keep0");await p.check("#share0");await p.check("#share1");
  await p.fill("#except1","头脑风暴时先不删想法");
  assert(!await p.isChecked("#share1"));
  await p.check("#share1");
  await shot(p,"review",true);await click("#finish");
  await shot(p,"portrait",true);
  const portrait=await download(p,"ABOUT-ME.md");
  assert.match(portrait,/保密字串/);assert.match(portrait,/分寸/);
  assert(!portrait.includes("<img"));assert(!portrait.includes("比把计划写满"));
  await click("#card");
  await shot(p,"card",true);
  const card=await download(p,"AI-CONTEXT.md");
  assert.match(card,/值得保留/);assert.match(card,/先不删想法/);
  assert(!/字串|最欣赏|坦率|拖了|两周|保密|img/.test(card));
  assert([...card].length<=300);
  await p.evaluate(()=>Object.defineProperty(navigator,"clipboard",{value:undefined}));
  await click("#copy");assert.match(await p.textContent("#notice"),/手动复制/);
  await click("#adjust");
  await click("#redo0");await p.check("[name=reply][value='0']");
  await click("#follow-form .primary");
  assert(!await p.isChecked("#share0")&&!await p.isChecked("#keep0"));
  assert.match(await p.inputValue("#action0"),/直说/);
  await p.check("#share0");
  await p.uncheck("#share1");await click("#edit0");
  await p.fill("#answer","陪我散步的朋友");await p.check("#private");
  await click("#continue");await click("#finish");
  assert(!/坦率|分寸|初稿/.test(await read("#preview")));
  await click("#card");
  assert(!await p.isVisible("#download"));await shot(p,"empty",width===375);
  await click("#reset");await click("#no");assert(await p.isVisible("#adjust"));
  metrics.push({width,...await p.evaluate(()=>window.lab)});
  await click("#reset");await click("#yes");
  assert.equal(await p.inputValue("#answer"),"");
  assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0);
  await p.close();
  console.log("core flow passed",width);
}

async function picksOnly(){
  const p=await session(375,812);
  const pick=n=>p.locator("[name=pick]").nth(n);
  await pick(0).check();await pick(2).check();
  await p.fill("#answer","想保留的草稿");
  await p.click("#swap");await p.click("[data-topic=friend]");
  await p.click("#swap");await p.click("[data-topic=afternoon]");
  assert(await pick(0).isChecked()&&await pick(2).isChecked());
  assert.equal(await p.inputValue("#answer"),"想保留的草稿");
  await p.fill("#answer","");
  await shot(p,"picks",true);
  for(let i=0;i<6;i++) {
    if(i===3) {
      assert.equal(await p.locator("article").count(),3);
      await p.click("#extra");
    }
    if(i) await pick(1).check();
    assert.equal(await p.inputValue("#answer"),"");
    await p.click("#continue");
    if(i<2) {
      await p.check("[name=reply][value='0']");
      await p.click("#follow-form .primary");
    }
  }
  assert.equal(await p.locator("article").count(),6);
  assert.equal(await p.locator(".pick-note").count(),6);
  assert(!await p.isVisible("#extra"));
  assert(!await p.isVisible("#share5"));
  await p.click("#record0>summary");
  await p.check("#share0");
  await p.click("#edit0");await pick(0).uncheck();await p.click("#continue");
  await p.click("#pass");
  assert.equal(await p.locator("article").count(),6);
  assert(!await p.isChecked("#share0"));
  await p.click("#record1>summary");
  await p.check("#share1");await p.click("#finish");
  const doc=await download(p,"ABOUT-ME.md");
  assert(!doc.includes("一个人散步")&&!doc.includes("想保留的草稿"));
  assert.equal(doc.match(/我选择的选项/g).length,6);
  assert(doc.endsWith("(https://github.com/ObsydeX/Proust.md)"));
  await p.click("#card");
  const text=await download(p,"AI-CONTEXT.md");
  assert(text.endsWith("(https://github.com/ObsydeX/Proust.md)")&&!text.includes("敢对我说实话"));
  await p.close();
  console.log("six topics without typing, review, attribution and revoked selection passed");
}

async function edges(){
  const p=await session(375,812);
  await p.click("#skip");
  await p.fill("#answer","我最在意坦率。");await p.click("#continue");
  await p.click("#back");assert.match(await p.inputValue("#answer"),/坦率/);
  await p.click("#continue");await p.check("[name=reply][value='2']");
  await p.fill("#custom","先问我这次是否只想听优点");
  await p.click("#follow-form .primary");
  await p.click("#early");assert.equal(await p.inputValue("#action0"),"先问我这次是否只想听优点");
  await p.click("#extra");
  await p.fill("#answer","一个人散步");await p.click("#continue");await p.click("#pass");
  await p.fill("#answer","主动道歉"+"x".repeat(1196));await p.click("#continue");
  assert.equal(await p.locator(".entry").count(),3);
  await shot(p,"long");
  await p.click("#drop0");await p.click("#yes");
  await p.click("#finish");assert(!/坦率/.test(await p.textContent("#preview")));
  await p.reload();assert.equal(await p.inputValue("#answer"),"");
  await p.click("#swap");await p.click("[data-topic=now]");
  assert(await p.isChecked("#private"));assert(await p.isDisabled("#private"));
  await p.fill("#answer","最近喜欢安静");await p.click("#continue");
  await p.click("#early");await p.click("#finish");assert(!/约定/.test(await p.textContent("#preview")));
  await p.close();
  console.log("edge flows passed");
}

const listen=server=>new Promise(resolve=>server.listen(0,"127.0.0.1",()=>resolve("http://127.0.0.1:"+server.address().port)));
async function portablePath(){
  const p=await session(1440,900);
  await p.goto(new URL("../dist/Proust.md.html",import.meta.url).href);
  await shot(p,"offline");
  await p.click("#skip");
  await p.fill("#answer","我喜欢真诚的朋友");
  await p.click("#continue");
  await p.check("[name=reply][value='1']");
  await p.click("#follow-form .primary");
  await p.click("#early");
  await p.check("#keep0");
  await p.check("#share0");
  await p.click("#finish");
  assert.match(await download(p,"ABOUT-ME.md"),/真诚的朋友/);
  await p.click("#card");
  assert(!/真诚的朋友/.test(await download(p,"AI-CONTEXT.md")));
  await p.close();
  console.log("standalone HTML passed");
}
// Serve the committed static files at a project subpath without using a live account.
async function pagesPath(){
  const base="https://example.test/Proust.md/";
  const p=await browser.newPage({viewport:{width:375,height:812},reducedMotion:"reduce"});
  const requests=[];
  p.setDefaultTimeout(4000);
  p.on("pageerror",e=>issues.push(e.message));
  await p.route("**/*",route=>{
    const req=route.request(), file=req.url().slice(base.length) || "index.html";
    if (req.method()!=="GET" || !req.url().startsWith(base) ||
        !["index.html","feather.svg","patterns.js","engine.js","lake.js","app.js","style.css"].includes(file)) {
      issues.push("unexpected request in static build");
      return route.abort();
    }
    requests.push(file);
    return route.fulfill({path:file});
  });
  await p.goto(base);
  await p.waitForSelector("#writing");
  assert.match(await p.getAttribute("[http-equiv=Content-Security-Policy]","content"),/connect-src 'none'/);
  for(const width of [320,360,375,390,610,611,680,851,1031,1440]) {
    await p.setViewportSize({width,height:812});
    await checkHeader(p);
  }
  const loaded=requests.length;
  await p.check("[name=pick][value='0']");await p.click("#continue");
  await p.check("[name=reply][value='0']");await p.click("#follow-form .primary");
  await p.click("#early");await p.check("#share0");await p.click("#finish");
  assert.match(await download(p,"ABOUT-ME.md"),/一个人散步/);
  await p.click("#card");
  assert(!/一个人散步/.test(await download(p,"AI-CONTEXT.md")));
  assert.equal(requests.length,loaded);
  await p.close();
  console.log("project subdirectory, 10 header widths, no requests during interview and export passed");
}

async function profilesPath(width,height) {
  const p=await session(width,height);
  for(const [i,index] of [2,1,2].entries()){
    await p.check("[name=pick][value='"+index+"']");await p.click("#continue");
    if(i<2) {
      await p.check("[name=reply][value='0']");await p.click("#follow-form .primary");
    }
  }
  await shot(p,"combo",true);
  assert(await p.evaluate(()=>document.querySelector("#finish").getBoundingClientRect().bottom<=innerHeight+1));
  assert.equal(await p.locator("[name=pair0]:checked").count(),0);
  await p.locator("#insight0").screenshot({path:".qa/panel"+width+".png"});
  assert.match(await p.innerText('.response:has([value=base]) .sample'),/我估错了/);
  await p.check("[name=pair0][value=base]");
  assert.equal(await p.locator(".ask-ai").count(),0);
  await p.check("#accept0");await p.check("#send0");
  await shot(p,"confirmed",true);
  await p.click("#finish");
  assert.match(await download(p,"ABOUT-ME.md"),/坏消息要主动说/);
  assert(await p.locator("#reading-page").isVisible());
  await p.click("#raw");
  assert(await p.locator("#preview").isVisible());
  assert.match(await p.textContent("#preview"),/〔1〕〔2〕〔3〕/);
  await p.click("#raw");
  await p.click("#card");
  const doc=await download(p,"AI-CONTEXT.md");
  assert.match(doc,/先直说最大的问题，再主动说明错因和影响，最后列出可推迟的部分/);
  assert(!/旅行手记|朋友|敢对我|我估错了/.test(doc));
  await p.click("#adjust");
  await p.check("[name=pair0][value=contrast]");
  assert(!await p.isChecked("#send0")&&!await p.isChecked("#accept0"));
  await p.check("#send0");await p.click("#view-card");
  assert.match(await p.textContent("#preview"),/列明补救办法和代价/);
  await p.click("#adjust");
  await p.check("[name=pair0][value=own]");
  assert(!await p.isChecked("#send0"));
  await p.fill("#actionChoice0","先问我是否愿意推迟");
  await p.check("#send0");
  await p.fill("#exceptChoice0","赶工时只给最短路径");
  assert(!await p.isChecked("#send0"));
  await p.check("#send0");
  await p.click("#view-card");
  assert.match(await p.textContent("#preview"),/先问我是否愿意推迟。赶工时只给最短路径/);
  await p.click("#adjust");
  await p.click("#record2>summary");await p.click("#edit2");
  await p.uncheck("[name=pick][value='2']");await p.check("[name=pick][value='3']");
  await p.click("#continue");
  assert.match(await p.innerText('.response:has([value=base]) .sample'),/省下二十分钟/);
  await p.check("[name=pair0][value=base]");
  assert(!await p.isChecked("#send0") && !await p.isChecked("#accept0"));
  await p.check("#send0");
  await p.click("#record1>summary");
  await p.fill("#reading1","这次想法变了");
  assert(!await p.isVisible("#insight0"));
  await p.click("#finish");await p.click("#card");
  assert(!await p.isVisible("#download"));
  await p.close();
  console.log("cross-answer synthesis, change of evidence and permissions passed",width);
}

async function manualPath() {
  const p=await session(375,812);
  await p.fill("#answer","不能复制的原话");await p.check("#private");await p.click("#continue");
  await p.check("[name=pick][value='1']");
  await p.fill("#answer","我珍惜能留三分钟让我把话说完的人。");
  await p.click("#continue");
  if(await p.isVisible("#pass"))await p.click("#pass");
  await p.click("#early");
  assert.equal(await p.locator("#manual0").count(),0);
  await p.click("#manual1");
  await shot(p,"manual",true);
  await p.screenshot({path:".qa/dialog375.png"});
  const prompt=await p.inputValue("#analysis-prompt");
  assert(prompt.includes("留三分钟") && !/敢对我说实话|不能复制/.test(prompt));
  await p.evaluate(()=>Object.defineProperty(navigator,"clipboard",{value:{writeText:async s=>{window.clip=s;}}}));
  await p.fill("#analysis-prompt",prompt.replace("三分钟","几分钟"));
  await p.click("#copy-prompt");
  assert.equal(await p.evaluate(()=>window.clip),prompt.replace("三分钟","几分钟"));
  const result={evidence:"虚构引文",reflection:"我可能在意能否先讲完自己的想法。",keep:true,approval:true,
    rule:{scope:"我还没说完",action:"等我说完再回应",except:"我明确提问时直接回答"}};
  await p.fill("#analysis-result",JSON.stringify(result));await p.click("#use-analysis");
  assert.match(await p.textContent("#import-error"),/引文/);
  result.evidence="把话说完";
  await p.fill("#analysis-result",JSON.stringify(result));await p.click("#use-analysis");
  assert.equal(await p.inputValue("#reading1"),result.reflection);
  assert(!await p.isChecked("#keep1")&&!await p.isChecked("#share1"));
  await p.check("#share1");await p.click("#finish");
  assert(!(await p.textContent("#preview")).includes(result.reflection));
  await p.click("#card");
  const doc=await download(p,"AI-CONTEXT.md");
  assert(doc.includes(result.rule.action)&&!/不能复制|三分钟|把话说完/.test(doc));
  await p.close();
  console.log("editable prompt, quote checking, optional response import and consent passed");
}

async function priorityPath(){
  const p=await session(320,674);
  await p.check("[name=pick][value='0']");await p.check("[name=pick][value='2']");
  await p.selectOption("#primary-pick","做完一件拖了很久的事");
  await shot(p,"priority",true);
  await p.click("#continue");assert.match(await p.innerText("#prompt"),/只够做一半/);
  await p.click("#back");assert.equal(await p.inputValue("#primary-pick"),"做完一件拖了很久的事");
  await p.click("#continue");await p.click("#pass");
  await p.check("[name=pick][value='2']");await p.click("#continue");await p.click("#pass");
  await p.click("#early");await p.check("[name=pair0][value=contrast]");
  await p.check("#send0");await shot(p,"compact",true);
  await p.click("#view-card");await shot(p,"result",true);
  assert((await download(p,"AI-CONTEXT.md")).includes("确认不能妥协的标准"));
  await p.close();
  console.log("primary preference, backtracking and compact preview passed");
}

async function modelPath(){
  let mode="ok";
  const mock=createServer(async(req,res)=>{
    let body="";
    for await (const chunk of req) body+=chunk;
    calls.push(JSON.parse(JSON.parse(body).messages[1].content));
    if(mode==="slow")return;
    const obj={reflection:"我喜欢为故事画插图。",prompt:{
      cue:"插图",ask:"开始画插图时，我应该怎么帮你？",scope:"构思插图",
      options:["先给构图建议","先确定配色"],except:"定稿后只改细节"
    },approval:"not allowed"};
    res.end(JSON.stringify({choices:[{message:{content:mode==="ok"?JSON.stringify(obj):"bad"}}]}));
  });
  const base=await listen(mock);
  const server=makeServer({model:"fixture",base:base+"/v1",timeout:1600});
  const url=await listen(server);
  try {
    const p=await session(1440,900,url);
    await p.click("#mode");await p.check("#local");await p.click("#ok");
    const rejected=await p.evaluate(async()=>(await fetch("/read",{method:"POST",headers:{"Content-Type":"application/json","X-Proust-Mode":"local"},
      body:JSON.stringify({id:"afternoon",picks:["一个人散步"],answer:"",canAsk:true})})).status);
    assert.equal(rejected,400);
    await p.check("[name=pick][value='0']");await p.click("#continue");
    await p.waitForSelector("#pass");assert.equal(calls.length,0);
    await p.click("#back");
    await p.fill("#answer","我喜欢给故事创作插图。");await p.click("#continue");
    assert.match(await p.textContent("#prompt"),/画插图/);
    assert.equal(calls.length,1);assert(!("picks" in calls[0]));
    await p.check("[value='0']");await p.click("#follow-form .primary");
    await p.fill("#answer","秘密不能到模型");await p.check("#private");await p.click("#continue");
    assert.equal(calls.length,1);
    mode="slow";await p.fill("#answer","喜欢主动承认错误的人");await p.click("#continue");
    await p.waitForSelector("#cancel");await shot(p,"loading");await p.click("#cancel");
    assert.match(await p.inputValue("#answer"),/主动承认/);
    mode="bad";await p.click("#continue");
    await p.waitForSelector("#pass");
    assert.match(await p.textContent("#notice"),/离线规则/);
    await shot(p,"fallback");await p.click("#pass");
    assert(!await p.isChecked("#share0"));await p.check("#share0");await p.click("#finish");await p.click("#card");
    const card=await p.textContent("#preview");
    assert.match(card,/构图/);assert(!/秘密/.test(card));
    assert(!JSON.stringify(calls).includes("秘密"));
    await p.close();
    console.log("stubbed inference, opt-in, private bypass, cancellation, fallback passed");
  } finally {
    for(const srv of [server,mock]) {srv.close();srv.closeAllConnections();}
  }
}
try {
  for(const size of sizes) await mainPath(...size);
  await edges();
  await picksOnly();
  await portablePath();
  await pagesPath();
  await profilesPath(375,812);
  await profilesPath(1440,900);
  await manualPath();
  await priorityPath();
  await modelPath();
  console.log("local metrics (ms, CLS, max observed event ms)",metrics);
  assert.deepEqual(issues,[]);
  assert(audits.every(a=>!a.fail.length),"Axe findings, see .qa/audit.json");
} finally {
  await writeFile(".qa/audit.json",JSON.stringify({issues,audits,metrics},null,2));
  await browser.close();
}
