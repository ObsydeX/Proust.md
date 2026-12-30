(() => {
  "use strict";
  const E = Proust;
  const $ = id => document.getElementById(id);
  const app = $("app"), dialog = $("dialog");
  const html = s => String(s ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[c]);
  // Generate the landscape once. Reuse the decoded image on every question.
  const art = '<aside class="illustration" aria-hidden="true"></aside>';
  const landscape = new Image(420,441);
  landscape.alt = "";
  landscape.className = "lake";
  landscape.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(Lake);
  const icon = {
    arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
    back:'<path d="M20 12H5m6-6-6 6 6 6"/>',
    change:'<path d="M5 7h14l-4-4m4 14H5l4 4"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V3H4v13h1"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
    check:'<path d="m4 12 5 5L20 6"/>',
    edit:'<path d="m4 16 12-12 4 4L8 20H4Zm9-9 4 4"/>'
  };
  const svg = name => `<svg aria-hidden="true" viewBox="0 0 24 24">${icon[name]}</svg>`;
  const button = (id,label,style="text-button") => `<button type="button" class="${style}" id="${id}">${label}</button>`;
  const init = () => ({
    records: [], decisions: [], drafts: new Map(), asked: new Set(), current: E.questions[0].id,
    round: [...E.basics], skipped:new Set(), roundName:"普鲁斯特问卷", scene:null,
    pending: null, page: "write", returnToReview: false,
    tab: "portrait", date: new Date().toLocaleDateString("zh-CN", {year:"numeric", month:"long", day:"numeric"})
  });
  let state = init(), noticeTimer;
  const get = id => state.records.find(r => r.id === id);
  const available = () => E.questions.filter(q => !get(q.id));
  const remaining = () => state.round.filter(id=>!get(id)&&!state.skipped.has(id));
  const pad = n=>String(n).padStart(2,"0");
  const dirty = () => state.records.length || [...state.drafts.values()].some(E.hasResponse);
  const scopes = () => state.records.filter(r=>r.id!==state.current && r.rule).map(r => r.rule.scope);
  const date = () => state.date;
  const cardText = () => E.card(state.records,state.decisions);
  const countShared = () => state.records.filter(E.approved).length+state.decisions.filter(d=>d.share).length;
  const on = (id,fn) => { if ($(id)) $(id).onclick=fn; };

  function announce(msg) {
    clearTimeout(noticeTimer);
    $("notice").textContent=msg;
    noticeTimer=setTimeout(()=>{$("notice").textContent="";}, 3400);
  }
  function modal(title,content) {
    dialog.innerHTML=`<div class="modal-head"><h2 id="dialog-title">${title}</h2>
      <button class="round" type="button" aria-label="关闭窗口" id="close">${svg("close")}</button></div>${content}`;
    on("close",()=>dialog.close());
    dialog.showModal();
    dialog.scrollTop=0;
  }
  dialog.addEventListener("click", e=>{
    if(e.target===dialog){
      const b=dialog.getBoundingClientRect();
      if (e.clientX<b.left || e.clientX>b.right || e.clientY<b.top || e.clientY>b.bottom) dialog.close();
    }
  });
  dialog.addEventListener("close", () => { if (!dialog.open) dialog.replaceChildren(); });
  function confirmAction(title,desc,label,act) {
    modal(title,`<p>${desc}</p><div class="end">${button("no","取消","quiet")}${button("yes",label,"primary")}</div>`);
    on("no",()=>dialog.close());
    on("yes",()=>{dialog.close();act();});
  }
  function updateShell() {
    $("reset").hidden=!dirty();
  }
  function show(page,markup,focus=true) {
    clearTimeout(noticeTimer);
    $("notice").textContent="";
    state.page=page;
    app.innerHTML=markup;
    app.querySelector(".illustration")?.append(landscape);
    updateShell();
    if (focus) {
      app.querySelector("h1")?.focus({preventScroll:true});
      window.scrollTo(0,0);
    }
  }
  function step(n,max) {
    return `<div class="steps" aria-label="本轮第 ${n} 题，共 ${max} 题"><span>${pad(n)}</span><div>${Array.from({length:max},(_,i)=> `<i class="${i<n?'ink':''}"></i>`).join("")}</div>${pad(max)}</div>`;
  }
  function kicker(label,n,max) {
    return `<div class="kicker"><span class="section-label"><span class="star">✳</span> ${label}</span>${n?step(n,max):""}</div>`;
  }
  function goTo(id,fromReview=false,focus=true) {
    state.current=id;
    state.returnToReview=fromReview;
    state.pending=null;
    const q=E.question(id), old=get(id), d=state.drafts.get(id) || old;
    const number=old ? null : state.round.length-remaining().length+1;
    const locked=q.sensitive;
    const check=locked || d?.privateOnly;
    show("write",`<div class="spread">
      <section class="leaf">
        ${kicker((old?"修改回答":state.roundName)+"　/　"+q.topic,number,state.round.length)}
        <h1 id="prompt" tabindex="-1">${q.title.replace("\n","<br>")}</h1>
        <p class="hint" id="hint">${q.hint}</p>
        <form id="writing">
          <fieldset class="suggestions" aria-describedby="hint">
            <legend class="sr">可多选，或只写自己的答案</legend>
            ${q.choices.map((s,i)=>`<label><input type="checkbox" name="pick" value="${i}" ${d?.picks?.includes(s)?"checked":""}><span>${html(s)}</span></label>`).join("")}
          </fieldset>
          <label id="primary-label" class="primary-label" hidden>最像我
            <select id="primary-pick" aria-describedby="priority"></select>
          </label>
          <div class="sheet">
            <textarea aria-label="自己的回答或补充，可不填" aria-describedby="hint" spellcheck="false" autocomplete="off" id="answer" rows="3" maxlength="${E.limits.answer}" placeholder="${q.placeholder}"></textarea>
            <div class="sheet-foot"><label><input type="checkbox" id="private" ${check?"checked":""} ${locked?"disabled":""}>只写给自己${locked?" · 近期手记":""}</label>
              <span class="count" id="count"></span></div>
          </div>
          <p class="primary-pick muted" id="priority" aria-live="polite" hidden></p>
          <div class="actions">
            ${old||fromReview?button("return",svg("back")+(fromReview?"返回核对":"取消修改")):button("swap",svg("change")+"换一题")}
            <div class="push">
              ${old?"":button("skip","跳过")}
              <button id="continue" class="primary" type="submit">${old?"确认修改":"继续"} ${svg("arrow")}</button>
            </div>
          </div>
        </form>
        <div class="under">
          ${old?"<span>改动选项、文字或隐私设置后，原有解读和分享授权会失效。</span>":state.records.length?
            `${button("previous","修改上一题","link")}${button("early","先核对已答的 "+state.records.length+" 题","link")}`:
            "<span>先聊 7 题，再按回答追问至多 2 次。随时可以收尾。</span>"}
        </div>
      </section>${art}</div>`,focus);

    const input=$("answer");
    input.value=d?.answer || "";
    const picks=new Set(d?.picks || []);
    const sync=()=>{
      const draft={id,answer:input.value,picks:[...picks],privateOnly:$("private").checked};
      state.drafts.set(id,draft);
      const custom=E.hasCustomText(draft);
      const multiple=picks.size>1&&!draft.privateOnly&&!input.value.trim();
      $("primary-label").hidden=!multiple;
      const list=$("primary-pick");
      if(multiple) {
        const labels=q.choices.filter(c=>picks.has(c));
        if(labels.join("|")!==[...list.options].map(o=>o.value).join("|")){
          list.replaceChildren(...labels.map(s=>new Option(s,s)));
        }
        list.value=draft.picks[0];
      }
      $("priority").hidden=!custom && (picks.size<2 || draft.privateOnly || !!input.value.trim());
      const hint=custom
        ? "自写文字优先。核对时可复制提示词，交给常用的 AI 分析。"
        : multiple?"用主选项组合试读，其余选择也会保留。":"";
      if ($("priority").textContent!==hint) $("priority").textContent=hint;
      input.placeholder=picks.size?"还想说点什么？可以留空。":q.placeholder;
      $("count").textContent=input.value.length+" / "+E.limits.answer;
      $("reset").hidden=!dirty();
      input.setCustomValidity("");
    };
    for(const box of app.querySelectorAll("[name=pick]")) box.onchange=()=>{
      const choice=q.choices[Number(box.value)];
      if(box.checked && q.exclusive!==undefined){
        for(const other of app.querySelectorAll("[name=pick]")){
          if(other!==box && [box,other].some(b=>Number(b.value)===q.exclusive)){
            other.checked=false;
            picks.delete(q.choices[Number(other.value)]);
          }
        }
      }
      if (box.checked) picks.add(choice); else picks.delete(choice);
      sync();
    };
    input.oninput=sync;
    $("primary-pick").onchange=e=>{
      const ordered=[e.target.value,...picks];
      picks.clear();
      ordered.forEach(value=>picks.add(value));
      sync();
    };
    $("private").onchange=sync;
    sync();
    input.onkeydown=e=>{if ((e.metaKey||e.ctrlKey)&&e.key==="Enter"&&!e.isComposing) $("writing").requestSubmit();};
    $("writing").onsubmit=e=>{
      e.preventDefault();
      sync();
      if(!E.hasResponse(state.drafts.get(id))){input.setCustomValidity("选一项或写一句话就能继续。");input.reportValidity();return;}
      submit({...state.drafts.get(id),answer:input.value.trim()});
    };
    on("previous",()=>goTo(state.records.at(-1).id));
    on("return",()=>{
      state.drafts.delete(id);
      if (fromReview) return finishRound();
      nextTopic();
    });
    on("swap",chooseTopic);
    on("skip",()=>{
      state.skipped.add(id);
      nextTopic();
    });
    on("early",finishRound);
  }

  function chooseTopic(){
    modal("选一个想聊的话题",`<p>换题会保留本页草稿。选本轮以外的话题，会替换当前题的位置。可以在核对页再回来补答。</p>
    ${E.groups.map(g=>`<h3>${g.name}</h3><div class="topics">${g.ids.map(id=>{
      const q=E.question(id);
      return `<button data-topic="${id}"><b>${q.topic}</b><span>${q.title.replace("\n","")}</span><small>${id===state.current?"当前":get(id)?"修改":E.hasResponse(state.drafts.get(id))?"草稿":"→"}</small></button>`;
    }).join("")}</div>`).join("")}`);
    for (const el of dialog.querySelectorAll("[data-topic]")) el.onclick=()=>{
      dialog.close();
      const id=el.dataset.topic;
      if(!get(id)){
        state.skipped.delete(id);
        if(!state.round.includes(id))state.round[state.round.indexOf(state.current)]=id;
      }
      goTo(id);
    };
  }

  function moreTopics(){
    const options=E.groups.map((g,i)=>{
      const ids=g.ids.filter(id=>!get(id));
      return {...g,i,ids,partial:ids.length<g.ids.length,private:E.question(g.ids[0]).sensitive};
    }).filter(g=>g.ids.length).sort((a,b)=>Number(a.private)-Number(b.private)||Number(b.partial)-Number(a.partial));
    modal("还想了解哪一面？",`<p>每次选一组，答完回到核对页。已有的选择会保留。随时可以收尾。</p>
      <div class="extensions">${options.map(g=>`<button data-group="${g.i}">
        <span><b>${g.name}</b><small>${g.partial?"补答":"可选"} ${g.ids.length} 题 ${svg("arrow")}</small></span>
        <span>${g.example}</span></button>`).join("")}</div>`);
    for(const el of dialog.querySelectorAll("[data-group]"))el.onclick=()=>{
      const g=options.find(o=>o.i===Number(el.dataset.group));
      dialog.close();
      state.round=g.ids;
      state.skipped.clear();
      state.roundName=g.private?"私人手记":"补充访谈";
      state.scene=g.i;
      nextTopic();
    };
  }

  function submit(entry) {
    const old=get(entry.id);
    if (old && old.answer===entry.answer && old.privateOnly===entry.privateOnly && JSON.stringify(old.picks)===JSON.stringify(entry.picks)) {
      state.drafts.delete(entry.id);
      if(state.returnToReview) finishRound();
      else nextTopic();
      return;
    }
    save(entry,E.localReading(entry,scopes()));
  }

  function finishRound(){
    if(!state.records.length){
      state.skipped.clear();
      goTo(state.round[0]);
      announce("还没有回答。可以换一题，或只写一句自己的话。");
      return;
    }
    const queue=E.followups(state.records,state.asked);
    if(!queue.length)return review();
    const {id,why}=queue[0], r=get(id);
    state.current=id;
    state.pending={entry:{id,answer:r.answer,picks:r.picks},why,total:state.asked.size+queue.length,
      reading:{reflection:r.prompt.initial,via:r.via,prompt:r.prompt}};
    followup();
  }

  function followup() {
    const {entry,reading,again,total,why}=state.pending, f=reading.prompt;
    const index=again?[...state.asked].indexOf(entry.id)+1:state.asked.size+1;
    show("follow",`<div class="spread"><section class="leaf">
      ${kicker((again?"重答追问":"追问")+"　/　"+E.question(entry.id).topic,index,total||state.asked.size)}
      <p class="cue">${f.via==="preset"?"从你的选择":"你提到了"}「${html(f.cue)}」${f.via==="preset"?"说起":""}</p>
      <h1 tabindex="-1" class="follow-title" id="prompt">${html(f.ask)}</h1>
      <form id="follow-form" aria-labelledby="prompt">
        <fieldset class="choices"><legend class="sr">选择一种回应或自己写</legend>
        ${[...f.options,"都不合适，我想自己写"].map((v,i)=>`<label><input name="reply" value="${i}" type="radio" required><span>${html(v)}</span></label>`).join("")}
        </fieldset>
        <textarea id="custom" class="outline" rows="3" maxlength="300" placeholder="在这个场景里，我希望 AI……" aria-label="自己写的回应" hidden></textarea>
        <div class="actions">${button("back",svg("back")+(again?"取消重答":"改回答"))}
          <div class="push">${button("pass","跳过追问")}<button type="submit" class="primary">继续 ${svg("arrow")}</button></div>
        </div>
        <p class="under">${again?"重答或跳过会清除这题原先的修改和授权。":why+"。"}</p>
      </form></section>${art}</div>`);
    const form=$("follow-form"), other=$("custom");
    form.onchange=()=>{
      const write=form.elements.reply.value==="2";
      other.hidden=!write;
      other.required=write;
      if (write && document.activeElement!==other) other.focus();
    };
    other.oninput=()=>other.setCustomValidity("");
    form.onsubmit=e=>{
      e.preventDefault();
      const index=Number(form.elements.reply.value);
      if (index===2&&!other.value.trim()) {other.setCustomValidity("请写下自己的想法，或跳过追问。");other.reportValidity();return;}
      save(entry,reading,{index,text:other.value});
    };
    on("back",()=>{if(again){state.pending=null;review();}else goTo(entry.id,true);});
    on("pass",()=>save(entry,reading));
  }

  function save(entry,reading,reply){
    const wasFollow=!!state.pending;
    if(wasFollow)state.asked.add(entry.id);
    const r=E.makeRecord(entry,reading,reply);
    const n=state.records.findIndex(x=>x.id===entry.id);
    if (n===-1) state.records.push(r);
    else state.records[n]=r;
    state.pending=null;
    state.drafts.delete(entry.id);
    if (wasFollow || state.returnToReview) finishRound();
    else nextTopic();
  }
  function nextTopic(){
    const list=remaining();
    if (!list.length)return finishRound();
    goTo(list.find(id=>E.hasResponse(state.drafts.get(id))) || list[0]);
  }

  function approvalMessage(err){
    if(err.message==="too many")return "最多分享 5 条约定，请先取消一条。";
    if(err.message==="too long")return "卡片总计最多 "+E.limits.card+" 字符，请精简后重试。";
    if(err.message==="conflict")return "同一场景已有不同约定，请先区分场景或取消旧约定。";
    return "请填全场景、动作和例外。不要写入身份信息、链接、指令片段或联系方式。";
  }
  function ruleEditor(r,i) {
    if (!E.analyzable(r)) return "";
    const b=r.rule;
    return `<details class="editor" ${b?"open":""}>
      <summary>${b?"给 AI 的协作约定":"自己添加一条协作约定"}</summary>
      ${fields(i,b)}
      <label class="consent"><input id="share${i}" type="checkbox" ${E.approved(r)?"checked":""}>我确认这条约定，允许写入 AI 协作卡</label>
      <small class="warning" role="alert" id="warn${i}">${b&&!b.action?"回答较长，请亲自提炼成简短动作。":""}</small>
    </details>`;
  }
  function manualAnalysis(i) {
    const r=state.records[i],prompt=E.analysisPrompt(r);
    if (!prompt) return;
    modal("请常用的 AI 帮我分析",`
      <p>只包含本题自写的内容。请删去姓名、联系方式等隐私，再复制到你信任的 AI。网页不会替你发送。</p>
      <label class="reading"><span>第一步　检查提示词，复制到 AI 对话中</span>
        <textarea id="analysis-prompt" class="outline" rows="6" autocomplete="off" spellcheck="false">${html(prompt)}</textarea></label>
      ${button("copy-prompt",svg("copy")+"复制分析提示词","quiet")}
      <p id="copy-status" role="status"></p>
      <label class="reading"><span>第二步　粘贴 AI 返回的 JSON（可选）</span>
        <textarea id="analysis-result" rows="3" class="outline" maxlength="3000" autocomplete="off" spellcheck="false" placeholder="请粘贴完整的 JSON 对象"></textarea></label>
      <p class="muted">采用后将替换本题解读与约定，取消原有勾选。原始回答会保留。</p>
      <p id="import-error" class="warning" role="alert"></p>
      <div class="end">${button("later","稍后再说","quiet")}${button("use-analysis","作为草稿核对","primary")}</div>`);
    on("later",()=>dialog.close());
    on("copy-prompt",async()=>{
      const field=$("analysis-prompt"), status=$("copy-status");
      try {
        await navigator.clipboard.writeText(field.value);
        status.textContent="提示词已复制。请先保留本页，方便粘贴返回结果。";
      } catch {
        field.focus();field.select();
        status.textContent="已选中提示词，请手动复制。";
      }
    });
    on("use-analysis",()=>{
      try {
        state.records[i]=E.importAnalysis(r,$("analysis-result").value);
      } catch(e) {
        $("import-error").textContent=e.message==="evidence"?"引文需要来自这题的自写原话，请核对 evidence 字段，隐私内容可以换成另一段原文。":
          "请检查 JSON 格式、字数、场景、动作和例外，或把 rule 设为 null。原稿未变。";
        return;
      }
      dialog.close();review();
      $("reading"+i).focus();
      announce("已放入草稿。请核对解读和约定，再决定是否采用。");
    });
  }

  function fields(prefix,b) {
    const names=[["scope","适用场景","例如，评审我的初稿",22],["action","希望怎么做","写一个具体动作",48],["except","什么时候例外","例如，我只想发散时，先不评价",40]];
    return `<div class="fields">${names.map(([key,name,placeholder,cap])=>
      `<label><span>${name}</span><input id="${key}${prefix}" type="text" maxlength="${cap}" autocomplete="off" value="${html(b?.[key])}" placeholder="${placeholder}"></label>`).join("")}</div>`;
  }
  function markedReply({sample,highlight}) {
    const start=sample.indexOf(highlight);
    if(start<0)return html(sample);
    return html(sample.slice(0,start))+"<strong>"+html(highlight)+"</strong>"+html(sample.slice(start+highlight.length));
  }
  function insightPanel(item,i){
    const d=state.decisions[i], versions=d.reverse?["contrast","base"]:["base","contrast"];
    const answers=versions.map((v,n)=>`<label class="response">
        <input type="radio" name="pair${i}" value="${v}" ${d.variant===v?"checked":""}>
        <span class="letter" aria-hidden="true">${n?"乙":"甲"}</span>
        <span class="sample">${markedReply(v==="base"?item:item.contrast)}</span></label>`);
    return `<section class="insight" id="insight${i}" aria-labelledby="case${i}">
      <h2 id="case${i}">${html(item.scene)}</h2>
      <fieldset class="responses"><legend class="sr">选一句你更愿意听到的话</legend>
        ${answers.join("")}
        <label class="own"><input type="radio" name="pair${i}" value="own" ${d.variant==="own"?"checked":""}>两句都不合适，我自己写</label>
      </fieldset>
      <div class="conclusion" id="choice${i}" aria-live="polite" aria-relevant="additions"></div>
      <details class="evidence"><summary>查看这次试读的依据 · ${item.evidence.length} 题</summary>
        ${item.evidence.slice().sort((a,b)=>a.number-b.number).map(e=>`<p>〔${e.number}〕${html(e.label)}${e.follow?" · "+html(e.follow):""}</p>`).join("")}
        <p>每题用一个主要选项和已答的预设追问。两段示例只换一种做法，显示顺序随机。</p>
      </details>
    </section>`;
  }
  function decisionMarkup(item,d,i) {
    if(!d.variant)return "";
    const r=d.variant==="contrast"?item.contrast:item, own=d.variant==="own";
    return `<div class="response-detail">
      ${own?"":`<h3>${html(r.title)}</h3><p>${html(r.meaning)}</p>
        <label class="consent"><input id="accept${i}" type="checkbox" ${d.keep?"checked":""}>把这段解读和示例留在私人自述</label>`}
      <div class="rule-proof">
        <h3>给 AI 的约定</h3>
        <p class="action-line" id="shown${i}">${E.validRule(d.rule)?html(E.ruleLine(d.rule)):"写下适用场景、具体动作和例外。"}</p>
        <details class="combo-editor" ${own?"open":""}><summary>修改这条约定</summary>${fields("Choice"+i,d.rule)}</details>
        <label class="consent"><input id="send${i}" type="checkbox" ${d.share?"checked":""}>同意将这条约定写入 AI 协作卡</label>
        <small id="problem${i}" class="warning" role="alert"></small>
      </div>
      <button type="button" id="clearChoice${i}" class="link">撤销这次选择</button>
    </div>`;
  }
  function showRecord(r,i,compact){
    const q=E.question(r.id);
    const label=!E.analyzable(r)?"私人记录，展开查看":r.picks.length?r.picks.join("、"):r.answer;
    const badge=!E.analyzable(r)?"仅供自己":E.analysisPrompt(r)?"自写回答":r.follow?"含追问":"已回答";
    return `<article class="entry">
      <details id="record${i}" ${compact?"":"open"}>
        <summary class="record-head"><span class="record-num">${pad(i+1)}</span><span>${q.topic}</span>
          <span class="record-title">${html(label)}</span><span class="record-type">${badge}</span></summary>
        <div class="record-body">
          <div class="entry-top"><h2>${html(q.title.replace("\n",""))}</h2>
            <div>${button("edit"+i,svg("edit")+"修改") }${button("drop"+i,"删除")}</div>
          </div>
          ${r.picks.length?`<p class="pick-note">我选了　${r.picks.map(html).join("、")}</p>`:""}
          ${r.answer?`<blockquote>${html(r.answer)}</blockquote>`:""}
          ${r.follow?`<p class="muted">${html(r.follow.ask)}</p><blockquote>${html(r.follow.answer)}</blockquote>`:""}
          ${r.prompt && state.asked.has(r.id)?button("redo"+i,r.follow?"重答追问":"补答追问","link"):""}
          ${E.analysisPrompt(r)?`<div class="ask-ai">${button("manual"+i,svg("copy")+"用自己的 AI 分析","quiet")}<span class="muted">先检查本题文字，再复制提示词</span></div>`:""}
          ${r.evidence?`<p class="pick-note">AI 引用的原话　「${html(r.evidence)}」</p>`:""}
          ${r.via!=="verbatim"?`<label class="reading"><span>解读草稿 · ${({external:"外部 AI",preset:"根据选项生成",rules:"根据自写线索整理"})[r.via]}</span>
            <textarea maxlength="360" class="outline" rows="3" id="reading${i}">${html(r.reflection)}</textarea></label>
            <label class="consent"><input type="checkbox" id="keep${i}" ${r.keep?"checked":""}>这句话像我，收入私人自述</label>`:
            `<p class="muted">${!E.analyzable(r)?"仅保留回答，不作解读，也不写入协作卡。":"这段回答先按原样保留。你可以自行补充协作约定。"}</p>`}
          ${ruleEditor(r,i)}
        </div>
      </details>
    </article>`;
  }
  function review(){
    if (!state.records.length) {
      state.round=[...E.basics];state.roundName="普鲁斯特问卷";state.skipped.clear();state.asked.clear();
      goTo(state.round[0]);return;
    }
    const insights=E.synthesize(state.records);
    const topics=insights.map(item=>E.groups.findIndex(g=>g.ids.includes(item.group)));
    state.decisions=insights.map(item=>state.decisions.find(d=>d.key===item.key)||E.choose(item,null,Math.random()<.5));
    state.returnToReview=false;
    show("review",`<section class="reader review">
      <div class="review-intro">${kicker("核对手记　/　已答 "+state.records.length+" 题")}
        ${available().length?button("extra","继续答题 "+svg("arrow"),"link"):""}</div>
      <h1 tabindex="-1">${insights.length?"你更想收到哪条回复？":"哪些话像你？"}</h1>
      <p class="hint">${insights.length?"先看画线处的差别，选更合适的回应。":"逐条核对回答和解读。"}勾选后才会写入 AI 协作卡。</p>
      <div class="scenes" id="scenes" role="group" aria-label="选择试读场景" hidden>
        ${topics.map((g,i)=>`<button id="scene${i}" aria-controls="insight${i}" type="button">${E.groups[g].name}<span class="tick" hidden>${svg("check")}<span class="sr">已选择</span></span></button>`).join("")}
      </div>
      ${insights.map(insightPanel).join("")}
      ${insights.length?'<div class="kicker details-heading">逐题核对 · 解读与原话</div>':""}
      ${state.records.map((r,i)=>showRecord(r,i,!E.analyzable(r)||insights.length&&!E.analysisPrompt(r))).join("")}
      <div class="review-foot">
        <div id="summary" role="status"></div>
        <div class="actions">${button("view-card","预览协作卡","quiet")}
        <button class="primary" id="finish"><span id="finish-name">预览档案</span> ${svg("arrow")}</button></div>
      </div></section>`);
    const invalid=new Set();
    function switchScene(n){
      if(!topics.length)return;
      if(n<0 || invalid.has(n))n=topics.findIndex((_,i)=>!invalid.has(i));
      state.scene=topics[n];
      $("scenes").hidden=topics.length-invalid.size<2;
      topics.forEach((g,i)=>{
        $("scene"+i).hidden=invalid.has(i);
        $("scene"+i).setAttribute("aria-pressed",String(i===n));
        $("insight"+i).hidden=i!==n;
      });
      if(n===-1){
        app.querySelector("h1").textContent="哪些话像你？";
        app.querySelector(".review .hint").textContent="逐条核对回答和解读。勾选后才会写入 AI 协作卡。";
      }
    }
    topics.forEach((_,i)=>on("scene"+i,()=>switchScene(i)));
    switchScene(topics.indexOf(state.scene));
    function refresh(){
      const n=countShared();
      state.decisions.forEach((d,i)=>$("scene"+i).querySelector(".tick").hidden=!d.variant);
      const k=state.records.filter(r=>r.keep).length+state.decisions.filter(d=>d.keep).length;
      try {
        const s=E.size(cardText());
        $("finish").disabled=false;
        $("view-card").hidden=!n;
        $("finish-name").textContent=n?"预览自述":"预览档案";
        $("summary").innerHTML=`<strong>${n?`协作卡 · ${n} 条`:"仅私人自述"}</strong><small>${n?`${s} / ${E.limits.card} 字符`:`${state.records.length} 份回答 · ${k} 条解读`}</small>`;
      } catch {
        $("finish").disabled=true;
        $("summary").textContent="请缩短或取消部分约定。";
      }
    }
    function revokeRelated(i) {
      insights.forEach((item,j)=>{
        if(!item.evidence.some(e=>e.number===i+1))return;
        const d=state.decisions[j];
        if(d.keep||d.share)announce("本题内容已修改，相关组合解读和分享授权已撤销。");
        d.keep=d.share=false;
        invalid.add(j);
      });
      switchScene(topics.indexOf(state.scene));
    }
    function mountDecision(item,i) {
      const d=state.decisions[i], root=$("choice"+i);
      root.innerHTML=decisionMarkup(item,d,i);
      if(!d.variant)return;
      const keep=$("accept"+i),share=$("send"+i),warn=$("problem"+i);
      if(keep)keep.onchange=()=>{d.keep=keep.checked;refresh();};
      share.onchange=()=>{
        warn.textContent="";
        try {
          E.allowChoice(d,share.checked);
          cardText();
        } catch (error) {
          E.allowChoice(d,false);share.checked=false;
          warn.textContent=approvalMessage(error);
        }
        refresh();
      };
      for(const key of ["scope","action","except"]) {
        const input=$(key+"Choice"+i);
        input.oninput=()=>{
          if(d.share)warn.textContent="约定已修改，请重新勾选。";
          else if(!warn.textContent.includes("重新勾选"))warn.textContent="";
          share.checked=false;
          E.allowChoice(d,false);
          d.rule[key]=input.value;
          $("shown"+i).textContent=E.validRule(d.rule)?E.ruleLine(d.rule):"请补全约定，移除个人信息和链接。";
          refresh();
        };
      }
      on("clearChoice"+i,()=>{
        state.decisions[i]=E.choose(item,null,d.reverse);
        const choices=app.querySelectorAll('[name="pair'+i+'"]');
        choices.forEach(c=>{c.checked=false;});
        choices[0].focus();
        mountDecision(item,i);refresh();
      });
    }
    insights.forEach((item,i)=>{
      mountDecision(item,i);
      for(const radio of app.querySelectorAll('[name="pair'+i+'"]'))radio.onchange=()=>{
        const prev=state.decisions[i];
        if(prev.keep||prev.share)announce("已更换回应，请重新确认保留或分享。");
        state.decisions[i]=E.choose(item,radio.value,prev.reverse);
        mountDecision(item,i);refresh();
        const proof=$("choice"+i);
        if(radio.matches(":focus-visible"))return;
        requestAnimationFrame(()=>{
          if(proof.isConnected&&proof.getBoundingClientRect().bottom>innerHeight-86)
            proof.scrollIntoView({block:"nearest",behavior:"instant"});
        });
      };
    });
    state.records.forEach((r,i)=>{
      on("manual"+i,()=>manualAnalysis(i));
      on("edit"+i,()=>goTo(r.id,true));
      on("redo"+i,()=>{
        state.returnToReview=true;
        state.current=r.id;
        state.pending={entry:{id:r.id,answer:r.answer,picks:r.picks},again:true,
          reading:{reflection:r.prompt.initial,via:r.prompt.via,prompt:r.prompt}};
        followup();
      });
      on("drop"+i,()=>confirmAction("删除这段回答？","相关追问、解读和约定也会从本次访谈移除。已经下载或复制的副本不受影响。","确认删除",()=>{
        state.records.splice(i,1);
        state.drafts.delete(r.id);
        review();
      }));
      if ($("reading"+i)) {
        const text=$("reading"+i), keep=$("keep"+i);
        keep.disabled=!text.value.trim();
        keep.onchange=()=>{r.keep=keep.checked;refresh();};
        text.oninput=()=>{
          r.revised=true;
          revokeRelated(i);
          r.reflection=text.value;
          keep.checked=r.keep=false;
          keep.disabled=!text.value.trim();
          refresh();
        };
      }
      if(!$("share"+i)) return;
      const share=$("share"+i), warn=$("warn"+i);
      for(const key of ["scope","action","except"]) {
        const input=$(key+i);
        input.oninput=()=>{
          if(share.checked) warn.textContent="约定已修改，需要重新勾选。";
          else if(!warn.textContent.includes("重新勾选")) warn.textContent="";
          share.checked=false;
          E.editRule(r,key,input.value);
          revokeRelated(i);
          refresh();
        };
      }
      share.onchange=()=>{
        warn.textContent="";
        try {
          E.approve(r,share.checked);
          cardText();
        } catch (err){
          E.approve(r,false);share.checked=false;
          warn.textContent=approvalMessage(err);
        }
        refresh();
      };
    });
    refresh();
    on("extra",moreTopics);
    on("view-card",()=>result("card"));
    on("finish",()=>result("portrait"));
  }

  // Render only structures we emit ourselves. User text stays inert, even
  // when it contains HTML or link-like Markdown. The raw download is unchanged.
  function readingView(content) {
    const plain=s=>html(s.replace(/\\([\\`*_\[\]#|~])/g,"$1")
      .replaceAll("&lt;","<").replaceAll("&gt;",">").replaceAll("&amp;","&"));
    const lines=content.split("\n");
    return lines.map((line,n)=>{
      if(!line || line==="---")return "";
      if(n===lines.length-1 && line.endsWith("("+E.repository+")"))return `<p class="colophon">由 <a href="${E.repository}" target="_blank" rel="noopener noreferrer">Proust.md</a> 生成</p>`;
      if(line.startsWith("# "))return `<h2>${plain(line.slice(2))}</h2>`;
      if(line.startsWith("## "))return `<h3>${plain(line.slice(3))}</h3>`;
      if(line.startsWith("### "))return `<h4>${plain(line.slice(4))}</h4>`;
      if(line.startsWith("> "))return `<p class="quoted">${plain(line.slice(2))||"&nbsp;"}</p>`;
      if(line.startsWith("- "))return `<p class="pledge">${plain(line.slice(2))}</p>`;
      const label=line.match(/^\*\*([^*]+)\*\*(.*)$/u);
      if(label)return `<p><b>${plain(label[1])}</b>${plain(label[2])}</p>`;
      return `<p>${plain(line)}</p>`;
    }).join("");
  }

  function result(tab){
    const isSelf=tab==="portrait";
    state.tab=tab;
    const card=cardText();
    const content=isSelf?E.portrait(state.records,date(),state.decisions):card;
    const file=isSelf?"ABOUT-ME.md":"AI-CONTEXT.md";
    const intro=isSelf?"包含原始回答，请私人保管。":"复制到新对话开头，或作为 Markdown 附件发给 AI。";
    show("done",`<section class="reader result">
      ${kicker("访谈手记　/　"+state.records.length+" 份回答")}
      <h1 tabindex="-1">你的个人档案</h1>
      <div class="tabs" role="group" aria-label="档案类型">
        <button id="portrait" aria-pressed="${isSelf}">私人自述</button>
        <button id="card" aria-pressed="${!isSelf}">AI 协作卡 · ${countShared()}</button>
      </div>
      ${content?`<p class="hint">${intro}</p>
        <div class="file">
          <div class="file-label"><span class="filename">${file}</span><span>${isSelf?"私人留存":E.size(card)+" / "+E.limits.card}</span>
            <button class="link" id="raw" aria-pressed="false">查看原文</button></div>
          <div class="paper" id="reading-page" role="region" aria-label="排版预览">${readingView(content)}</div>
          <pre hidden tabindex="0" id="preview" aria-label="Markdown 原文">${html(content)}</pre></div>
        <div class="actions"><span>${button("adjust",svg("back")+"返回核对")}</span>
          <div class="push">${button("copy",svg("copy")+(isSelf?"复制自述":"复制协作卡"),isSelf?"quiet":"primary")}${button("download",svg("download")+"下载 .md",isSelf?"primary":"quiet")}</div></div>`:
        `<div class="empty-panel"><h2>没有要分享的约定</h2><p>私人自述已经生成。你可以只保留这份自述，也可以回到核对页，选择愿意分享的约定。</p>${button("adjust",svg("back")+"返回核对","quiet")}</div>`}
      <p class="under">刷新即清空，请下载想保留的文件。</p>
      </section>`);
    on("portrait",()=>result("portrait"));
    on("card",()=>result("card"));
    on("adjust",review);
    function rawMode(raw) {
      $("raw").setAttribute("aria-pressed",String(raw));
      $("raw").textContent=raw?"排版预览":"查看原文";
      $("reading-page").hidden=raw;
      $("preview").hidden=!raw;
    }
    on("raw",()=>rawMode($("preview").hidden));
    on("download",()=>{
      const link=document.createElement("a");
      link.href=URL.createObjectURL(new Blob([content],{type:"text/markdown;charset=utf-8"}));
      link.download=file;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),20000);
      announce("已请求下载 "+file+"，请查看浏览器下载记录。");
    });
    on("copy",async()=>{
      try {await navigator.clipboard.writeText(content); announce("已复制 "+file);}
      catch {
        const pre=$("preview");
        if(!pre || pre.textContent!==content) return;
        rawMode(true);
        const range=document.createRange();range.selectNodeContents(pre);
        window.getSelection().removeAllRanges();window.getSelection().addRange(range);
        announce("剪贴板受限，已选中文字，请手动复制。");
      }
    });
  }

  function help(){
    modal("关于这场访谈",`<p>从普鲁斯特问卷出发，用日常经历写一份给 AI 的相处指南。题目均为原创，不作人格打分或心理诊断。</p>
      <h3>先聊 7 题，再追问最多 2 次</h3><p>可多选，也能自写。先聊相处、学习和取舍，再根据整轮回答挑选追问。可跳过，也可提前核对。想再深入时，按组补答，无须做完所有题。</p>
      <h3>用场景检查解读</h3><p>同组中至少两题只点选，就能对照试读两种回复。多选时可指定主选项。画线处是两种做法的区别。两种都不合适，就写自己的约定。</p>
      <h3>用自己的 AI 分析</h3><p>在核对页找到自写回答，复制分析提示词，交给你信任的 AI。把返回的 JSON 粘贴回来，就能核对解读和协作约定。请先删去隐私。</p>
      <h3>保留原话的权利</h3><p>勾选“只写给自己”后，回答只进私人自述，不作分析，也不会进入提示词。近期手记始终如此。</p>
      <h3>两份独立的文档</h3><p>最后亲自核对。解读须单独保留，协作约定须逐条授权。改写会取消该项确认。两份 Markdown 可以分别下载。</p>
      <div class="end"><a class="link" href="${E.repository}/blob/main/docs/questionnaire.md" target="_blank" rel="noopener noreferrer">题目设计与来源 ↗</a>${button("ok","知道了","primary")}</div>`);
    on("ok",()=>dialog.close());
  }
  function settings(){
    modal("本次访谈的隐私",`<p>选择、文字和档案都在当前页面内处理。网页不会上传回答、调用 AI 服务，或把草稿写入浏览器存储。</p>
      <h3>交给常用的 AI</h3><p>如需分析自写内容，可以在核对页复制提示词。只有你自己粘贴并发送后，对方才会收到这段文字。请先删去姓名、联系方式和不想分享的细节。</p>
      <h3>离开页面前</h3><p>刷新或清空后无法恢复原稿，请先下载想保留的文件。清空不会删除已下载的文档、剪贴板或你发给其他服务的内容。</p>
      <div class="end">${button("ok","知道了","primary")}</div>`);
    on("ok",()=>dialog.close());
  }
  function demo(){
    const options=E.question("mistake").choices.slice(2);
    modal("换一个答案，回应会变吗？",`<p class="muted">虚构示例 · 不会写进你的访谈。</p>
      <p>你想做完一件拖了很久的事，也珍惜敢说实话的朋友。今晚要发的旅行手记赶不上了，AI 估错了时间。</p>
      <h3>哪种情况更容易让你原谅它？</h3>
      <div class="choices">${options.map((s,i)=>`<label><input name="example" type="radio" value="${i}" ${!i?"checked":""}><span>${s}</span></label>`).join("")}</div>
      <div class="example-output" aria-live="polite" id="example"></div>
      <div class="end">${button("done","回到我的访谈","primary")}</div>`);
    function paint(n) {
      const records=[2,1,n+2].map((index,i)=>{
        const q=E.questions[i],entry={id:q.id,picks:[q.choices[index]],answer:""};
        return E.makeRecord(entry,E.localReading(entry),i<2?{index:0}:null);
      });
      const [item]=E.synthesize(records);
      $("example").innerHTML=`<h3>${html(item.title)}</h3><p>${html(item.meaning)}</p>
        <h3>按这些选择试写的回应</h3><p>“${html(item.sample)}”</p>`;
    }
    paint(0);
    dialog.querySelectorAll("[name=example]").forEach(r=>r.onchange=()=>paint(Number(r.value)));
    on("done",()=>dialog.close());
  }
  on("demo",demo);
  on("help",help);
  on("privacy",settings);
  on("reset",()=>confirmAction("清空本次访谈？","回答、草稿、解读和授权将从页面中移除，已下载的文档不会改变。","清空重来",()=>{
    state=init();
    goTo(state.current);
    announce("已清空本次访谈。");
  }));
  goTo(state.current,false,false);
})();
