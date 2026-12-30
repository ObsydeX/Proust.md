(() => {
  "use strict";
  const E = Proust;
  const $ = id => document.getElementById(id);
  const app = $("app"), dialog = $("dialog");
  const configured = document.querySelector('meta[name="proust-model"]').content === "local";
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
    pending: null, page: "write", returnToReview: false, model: false,
    tab: "portrait", date: new Date().toLocaleDateString("zh-CN", {year:"numeric", month:"long", day:"numeric"})
  });
  let state = init(), loading = null, noticeTimer;
  const get = id => state.records.find(r => r.id === id);
  const available = () => E.questions.filter(q => !get(q.id));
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
    $("reset").hidden=!dirty() || !!loading;
    $("privacy-text").textContent=state.model ? "已允许本机模型整理，可随时关闭" : "回答仅留在当前页面，刷新即清空";
    $("mode").innerHTML=`<span class="light"></span>${state.model?"本机模型":"离线模式"}`;
    for (const id of ["help","privacy","demo","mode"]) $(id).disabled=!!loading;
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
    return `<div class="steps" aria-label="第 ${n} 题，共 ${max} 题"><span>0${n}</span><div>${Array.from({length:max},(_,i)=> `<i class="${i<n?'ink':''}"></i>`).join("")}</div>0${max}</div>`;
  }
  function kicker(label,n,max) {
    return `<div class="kicker"><span class="section-label"><span class="star">✳</span> ${label}</span>${n?step(n,max):""}</div>`;
  }
  function goTo(id,fromReview=false,focus=true) {
    state.current=id;
    state.returnToReview=fromReview;
    state.pending=null;
    const q=E.question(id), old=get(id), d=state.drafts.get(id) || old;
    const number=old ? state.records.indexOf(old)+1 : state.records.length+1;
    const locked=q.id==="now";
    const check=locked || d?.privateOnly;
    show("write",`<div class="spread">
      <section class="leaf">
        ${kicker("普鲁斯特问卷　/　"+q.topic,number,E.limits.total)}
        <h1 id="prompt" tabindex="-1">${q.title.replace("\n","<br>")}</h1>
        <p class="hint" id="hint">${q.hint}</p>
        <form id="writing">
          <fieldset class="suggestions" aria-describedby="hint">
            <legend class="sr">可多选，或只写自己的答案</legend>
            ${q.choices.map((s,i)=>`<label><input type="checkbox" name="pick" value="${i}" ${d?.picks?.includes(s)?"checked":""}><span>${html(s)}</span></label>`).join("")}
          </fieldset>
          <div class="sheet">
            <textarea aria-label="自己的回答或补充，可不填" aria-describedby="hint" spellcheck="false" autocomplete="off" id="answer" rows="3" maxlength="${E.limits.answer}" placeholder="${q.placeholder}"></textarea>
            <div class="sheet-foot"><label><input type="checkbox" id="private" ${check?"checked":""} ${locked?"disabled":""}>只写给自己${locked?" · 当下心境":""}</label>
              <span class="count" id="count"></span></div>
          </div>
          <p class="primary-pick muted" id="priority" aria-live="polite" hidden></p>
          <div class="actions">
            ${old||fromReview?button("return",svg("back")+(fromReview?"返回核对":"取消修改")):button("swap",svg("change")+"换一题")}
            <div class="push">
              ${old?"":button("skip",available().length===1?"先收尾":"跳过")}
              <button id="continue" class="primary" type="submit">${old?"确认修改":"继续"} ${svg("arrow")}</button>
            </div>
          </div>
        </form>
        <div class="under">
          ${old?"<span>改动选项、文字或隐私设置后，原有解读和分享授权会失效。</span>":state.records.length?
            `${button("previous","修改上一题","link")}${button("early","用已答的 "+state.records.length+" 题生成档案","link")}`:
            "<span>先答 3 题，看看 AI 会怎样回应你。共 6 题，最多 2 次追问。</span>"}
        </div>
      </section>${art}</div>`,focus);

    const input=$("answer");
    input.value=d?.answer || "";
    const picks=new Set(d?.picks || []);
    const sync=()=>{
      const draft={id,answer:input.value,picks:[...picks],privateOnly:$("private").checked};
      state.drafts.set(id,draft);
      const custom=E.needsModel(draft);
      $("priority").hidden=!custom && (picks.size<2 || draft.privateOnly || !!input.value.trim());
      const hint=custom
        ? (state.model?"继续时仅将本题和自写文字送至本机模型。":"自写文字优先。核对时可复制提示词，请自己的 AI 分析。")
        : picks.size>1?"多选以首选「"+draft.picks[0]+"」为线索，其他选择也会保留。":"";
      if ($("priority").textContent!==hint) $("priority").textContent=hint;
      input.placeholder=picks.size?"还想说点什么？可以留空。":q.placeholder;
      $("count").textContent=input.value.length+" / "+E.limits.answer;
      $("reset").hidden=!dirty();
      input.setCustomValidity("");
    };
    for(const box of app.querySelectorAll("[name=pick]")) box.onchange=()=>{
      const choice=q.choices[Number(box.value)];
      if (box.checked) picks.add(choice); else picks.delete(choice);
      sync();
    };
    input.oninput=sync;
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
      if (fromReview || !available().length) review();
      else goTo(available()[0].id);
    });
    on("swap",chooseTopic);
    on("skip",()=>{
      const list=available(), i=list.findIndex(t=>t.id===id);
      if(list.length===1) return review();
      goTo(list[(i+1)%list.length].id,fromReview);
    });
    on("early",review);
  }

  function chooseTopic(){
    modal("选一个想聊的话题",`<p>共六题，答完三题可以收尾或继续。换题会保留本次的选择和草稿。</p>
    <div class="topics">${E.questions.map(q=>
      `<button data-topic="${q.id}"><b>${q.topic}</b><span>${q.title.replace("\n","")}</span><small>${q.id===state.current?"当前":get(q.id)?"修改":E.hasResponse(state.drafts.get(q.id))?"草稿":"→"}</small></button>`).join("")}</div>`);
    for (const el of dialog.querySelectorAll("[data-topic]")) el.onclick=()=>{
      dialog.close();
      goTo(el.dataset.topic,state.returnToReview);
    };
  }

  async function submit(entry) {
    const old=get(entry.id);
    if (old && old.answer===entry.answer && old.privateOnly===entry.privateOnly && JSON.stringify(old.picks)===JSON.stringify(entry.picks)) {
      state.drafts.delete(entry.id);
      if(state.returnToReview || !available().length) review();
      else goTo(available()[0].id);
      return;
    }
    const canAsk=state.asked.size<E.limits.follow || state.asked.has(entry.id);
    let reading=E.localReading(entry,scopes()), fallback=false;
    if (state.model && E.needsModel(entry)) {
      const ctrl=new AbortController();
      loading=ctrl;
      show("loading",`<div class="spread"><section class="leaf">${kicker("本机模型")}<h1 tabindex="-1">正在读这一段回答…</h1>
        <p class="hint">只提交当前问题和回答。可随时取消，原稿仍在。</p>${button("cancel","取消，回到原稿","quiet")}</section>${art}</div>`);
      on("cancel",()=>{loading=null;ctrl.abort();goTo(entry.id,state.returnToReview);});
      const timer=setTimeout(()=>ctrl.abort(),32000);
      try {
        const res=await fetch("/read", {method:"POST",headers:{"Content-Type":"application/json","X-Proust-Mode":"local"},
          body:JSON.stringify({id:entry.id,answer:entry.answer,canAsk}),signal:ctrl.signal});
        if (!res.ok) throw Error("offline");
        reading=E.validateReading(await res.json(),entry,scopes());
        if (reading) reading.via="model";
      } catch {
        fallback=true;
      } finally {
        clearTimeout(timer);
      }
      if(loading!==ctrl) return;
      loading=null;
    }
    if (reading?.prompt && canAsk) {
      state.asked.add(entry.id);
      state.pending={entry,reading};
      followup();
    } else save(entry,reading ? {...reading, prompt:null} : null);
    if(fallback) announce("本机模型未返回有效结果，这一题已按离线规则整理。");
  }

  function followup() {
    const {entry,reading,again}=state.pending, f=reading.prompt;
    const index=[...state.asked].indexOf(entry.id)+1;
    show("follow",`<div class="spread"><section class="leaf">
      ${kicker("追问　/　"+E.question(entry.id).topic,index,E.limits.follow)}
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
        <p class="under">${again?"重答或跳过会清除这题原先的修改和授权。":(f.via==="model"?"本机模型提问":"根据回答匹配的追问")+" · 你会在核对后决定是否分享。"}</p>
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
    on("back",()=>{if(again){state.pending=null;review();}else goTo(entry.id,state.returnToReview);});
    on("pass",()=>save(entry,reading));
  }

  function save(entry,reading,reply){
    const r=E.makeRecord(entry,reading,reply);
    const n=state.records.findIndex(x=>x.id===entry.id);
    if(n!==-1) state.decisions=[];
    if (n===-1) state.records.push(r);
    else state.records[n]=r;
    state.pending=null;
    state.drafts.delete(entry.id);
    if (!available().length || (n===-1 && state.records.length===E.limits.main) || state.returnToReview) review();
    else nextTopic();
  }
  function nextTopic(){
    const list=available();
    goTo((list.find(q=>E.hasResponse(state.drafts.get(q.id))) || list[0]).id);
  }

  function ruleEditor(r,i) {
    if (!E.analyzable(r)) return "";
    const b=r.rule;
    return `<details class="editor" ${b?"open":""}>
      <summary>${b?"给 AI 的协作约定":"自己添加一条协作约定"}</summary>
      <div class="fields">${[["scope","适用场景","例如，评审我的初稿",22],["action","希望怎么做","描述一个具体动作",48],["except","什么时候例外","例如，我只想发散时，先不评价",40]].map(([key,name,placeholder,cap])=>
        `<label><span>${name}</span><input id="${key}${i}" type="text" maxlength="${cap}" autocomplete="off" value="${html(b?.[key])}" placeholder="${placeholder}"></label>`).join("")}
      </div>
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

  function insightPanel(item,i){
    const d=state.decisions.find(d=>d.key===item.key);
    return `<section class="insight" id="insight${i}" aria-labelledby="pattern${i}">
      <div class="kicker">组合解读 · ${item.evidence.length} 道题</div>
      <h2 id="pattern${i}">${html(item.title)}</h2>
      <p>${html(item.meaning)}</p>
      <p class="evidence">依据　${item.evidence.map(e=>"〔"+e.number+"〕"+html(e.label)).join("　")}</p>
      <div class="rehearsal">
        <p class="scene">${html(item.scene)}</p>
        <p class="muted">常见回应</p><p>${html(item.before)}</p>
        <p class="muted">按你的选择试写</p><p class="sample">${html(item.sample)}</p>
      </div>
      <label class="consent"><input id="accept${i}" type="checkbox" ${d?.keep?"checked":""}>这段解读和回应像我，收入私人自述</label>
      <p class="action-line">${html(E.ruleLine(item.rule))}</p>
      <label class="consent"><input id="send${i}" type="checkbox" ${d?.share?"checked":""}>只将上面这条约定写入 AI 协作卡</label>
      <small id="problem${i}" class="warning" role="alert"></small>
    </section>`;
  }
  function review(){
    if (!state.records.length) { goTo(available()[0].id);return; }
    const insights=E.synthesize(state.records);
    state.decisions=insights.map(item=>state.decisions.find(d=>d.key===item.key)||{key:item.key,keep:false,share:false});
    state.returnToReview=false;
    show("review",`<section class="reader">
      ${kicker("核对手记")}
      <h1 tabindex="-1">哪些话像你？</h1>
      <p class="hint">${insights.length?"先读一个假设场景，看看哪句话适合你。示例由选项组合而成。":"选择和原话只进私人自述。"}解读与约定分别勾选后才会导出。</p>
      ${available().length?`<div class="continue-box"><span>已答 ${state.records.length} / 6 题，可以现在收尾。</span>${button("extra","继续答题 "+svg("arrow"),"quiet")}</div>`:""}
      ${insights.map(insightPanel).join("")}
      ${insights.length?'<div class="kicker details-heading">逐题核对</div>':""}
      ${state.records.map((r,i)=>`<article class="entry">
        <div class="entry-top"><h2>0${i+1}　${E.question(r.id).topic}</h2>
          <div>${button("edit"+i,svg("edit")+"修改回答")}${button("drop"+i,"删除")}</div>
        </div>
        ${r.picks.length?`<p class="pick-note">我选了　${r.picks.map(html).join("、")}</p>`:""}
        ${r.answer?`<blockquote>${html(r.answer)}</blockquote>`:""}
        ${r.follow?`<p class="muted">${html(r.follow.ask)}</p><blockquote>${html(r.follow.answer)}</blockquote>`:""}
        ${r.prompt?button("redo"+i,"重答追问","link"):""}
        ${E.analysisPrompt(r)?`<div class="ask-ai">${button("manual"+i,svg("copy")+"用自己的 AI 分析","quiet")}<span class="muted">可复制本题自写内容的分析提示词</span></div>`:""}
        ${r.evidence?`<p class="pick-note">AI 引用的原话　「${html(r.evidence)}」</p>`:""}
        ${r.via!=="verbatim"?`<label class="reading"><span>解读草稿 · ${({external:"外部 AI",model:"本机模型",preset:"根据选项生成",rules:"离线规则"})[r.via]}</span>
          <textarea maxlength="360" class="outline" rows="3" id="reading${i}">${html(r.reflection)}</textarea></label>
          <label class="consent"><input type="checkbox" id="keep${i}" ${r.keep?"checked":""}>这句话像我，收入私人自述</label>`:
          `<p class="muted">${!E.analyzable(r)?"仅保留回答，不作解读，也不写入协作卡。":"这段回答先按原样保留。你可以自行补充协作约定。"}</p>`}
        ${ruleEditor(r,i)}</article>`).join("")}
      <div class="review-foot">
        <div id="summary" role="status"></div>
        <div class="actions">${available().length?button("more","继续答题"):button("more",svg("back")+"回看上一题")}
        <button class="primary" id="finish">生成个人档案 ${svg("arrow")}</button></div>
      </div></section>`);
    function refresh(){
      const n=countShared();
      const k=state.records.filter(r=>r.keep).length+state.decisions.filter(d=>d.keep).length;
      try {
        const s=E.size(cardText());
        $("finish").disabled=false;
        $("summary").textContent=`自述含 ${state.records.length} 份回答、${k} 条解读　·　${n?`协作卡 ${n} 条（共 ${s} 字符）`:"只生成私人自述"}`;
      } catch {
        $("finish").disabled=true;
        $("summary").textContent="协作卡超过 300 字符，请缩短或取消部分约定。";
      }
    }
    function revokeRelated(i) {
      insights.forEach((item,j)=>{
        if(!item.evidence.some(e=>e.number===i+1))return;
        const d=state.decisions[j];
        if(d.keep||d.share)announce("本题内容已修改，相关组合解读和分享授权已撤销。");
        d.keep=d.share=false;
        $("insight"+j).hidden=true;
      });
    }
    state.decisions.forEach((d,j)=>{
      const keep=$("accept"+j),share=$("send"+j),warn=$("problem"+j);
      keep.onchange=()=>{d.keep=keep.checked;refresh();};
      share.onchange=()=>{
        d.share=share.checked;
        warn.textContent="";
        try {cardText();} catch (error) {
          d.share=share.checked=false;
          warn.textContent=error.message==="conflict"?"相同场景已有其他约定，请先取消原约定。":"卡片最多 5 条、300 字符，请先精简已选约定。";
        }
        refresh();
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
        state.decisions=[];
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
          warn.textContent=err.message==="too many"?"最多分享 5 条约定，请先取消一条。":
            err.message==="too long"?"卡片总计最多 300 字符，请精简后重试。":
            err.message==="conflict"?"同一场景已确认其他约定。请区分场景，或先取消旧约定。":
            "请填全场景、动作和例外。不要写入身份信息、链接、指令片段或联系方式。";
        }
        refresh();
      };
    });
    refresh();
    on("extra",nextTopic);
    on("more",()=>available().length ? nextTopic() : goTo(state.records.at(-1).id,true));
    on("finish",()=>result("portrait"));
  }

  function result(tab){
    const isSelf=tab==="portrait";
    state.tab=tab;
    const card=cardText();
    const content=isSelf?E.portrait(state.records,date(),state.decisions):card;
    const file=isSelf?"ABOUT-ME.md":"AI-CONTEXT.md";
    const intro=isSelf?"包括你的选项、原话与认可的解读，建议只留给自己。":"只含你允许分享的约定和工具出处。复制给新 AI，或在支持文件的对话中附上这份 Markdown。";
    show("done",`<section class="reader">
      ${kicker("访谈完成")}
      <h1 tabindex="-1">你的个人档案</h1>
      <div class="tabs" role="group" aria-label="档案类型">
        <button id="portrait" aria-pressed="${isSelf}">私人自述</button>
        <button id="card" aria-pressed="${!isSelf}">AI 协作卡 · ${countShared()}</button>
      </div>
      ${content?`<p class="hint">${intro}</p>
        <div class="file"><div class="file-label">${file} <span>${isSelf?"私人 · 请勿直接分享":E.size(card)+" / 300"}</span></div>
          <pre tabindex="0" id="preview" aria-label="Markdown 原文">${html(content)}</pre></div>
        <div class="actions"><span>${button("adjust",svg("back")+"返回核对")}</span>
          <div class="push">${button("copy",svg("copy")+"复制","quiet")}${button("download",svg("download")+"下载 .md","primary")}</div></div>`:
        `<div class="empty-panel"><h2>没有要分享的约定</h2><p>私人自述已经生成。你可以只保留这份自述，也可以回到核对页，选择愿意分享的约定。</p>${button("adjust",svg("back")+"返回核对","quiet")}</div>`}
      <p class="under">没有自动保存。清空或刷新之前，请下载想要保留的文档。</p>
      </section>`);
    on("portrait",()=>result("portrait"));
    on("card",()=>result("card"));
    on("adjust",review);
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
        const range=document.createRange();range.selectNodeContents(pre);
        window.getSelection().removeAllRanges();window.getSelection().addRange(range);
        announce("剪贴板受限，已选中文字，请手动复制。");
      }
    });
  }

  function help(){
    modal("关于这场访谈",`<p>这是受历史上的普鲁斯特问卷启发的六道中文原创题。它帮你记录经历和偏好，不为性格打分。</p>
      <h3>六个话题，先聊三个</h3><p>每题有四个选项，可多选、补充文字或只写自己的答案。三题后可以核对档案，也能继续答完六题。回答一题就能提前收尾。额外追问最多两次，可以跳过。</p>
      <h3>用场景检查解读</h3><p>前三题里至少两题只点选，或在愿望和审美两题只点选，就能看到组合解读。多选时先点最接近的选项。试读示例里可以只换一个答案，看回应如何变化。</p>
      <h3>用自己的 AI 分析</h3><p>在核对页找到自写回答，复制分析提示词，交给你信任的 AI。把返回的 JSON 粘贴回来，就能核对解读和协作约定。请先删去隐私。</p>
      <h3>保留原话的权利</h3><p>勾选“只写给自己”后，回答直接进入私人自述，不作分析，也不发给本机模型。心境题始终如此。</p>
      <h3>两份独立的文档</h3><p>最后亲自核对。解读须单独保留，协作约定须逐条授权。改写会取消该项确认。两份 Markdown 可以分别下载。</p>
      <div class="end">${button("ok","知道了","primary")}</div>`);
    on("ok",()=>dialog.close());
  }
  function settings(){
    modal("本次访谈的隐私",`<p>选项在页面内组合分析，自写文字默认按关键词匹配追问。不会上传到 GitHub，也不会自动把答案写入文件或浏览器存储。若手动把提示词发给其他 AI，对方会收到你发出的内容。</p>
      <h3>本机模型</h3>
      ${configured?`<p>启用后，仅将非私密的当前主问题和自写回答送到本机配置的推理服务。纯点选和追问均不会发出请求。该服务可能保留日志，请先确认它由你信任且完全在本机运行。仅对接下来提交的回答生效。</p>
        <label class="consent"><input type="checkbox" id="local" ${state.model?"checked":""}>本次允许使用本机模型</label>`:
        "<p>目前使用离线规则。如果有本机模型，可以按 README 中的说明启动本地服务，再在这里选择启用。</p>"}
      <h3>离开页面前</h3><p>下载需要的档案。刷新或清空后无法从本应用恢复原稿，已下载的文件、系统剪贴板及外部 AI 收到的内容不会随之删除。</p>
      <div class="end">${button("ok","完成","primary")}</div>`);
    on("ok",()=>{if($("local")) state.model=$("local").checked;dialog.close();updateShell();});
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
  on("mode",settings);
  on("privacy",settings);
  on("reset",()=>confirmAction("清空本次访谈？","回答、草稿、解读和授权将从页面中移除，已下载的文档不会改变。","清空重来",()=>{
    state=init();
    goTo(state.current);
    announce("已清空本次访谈。");
  }));
  goTo(state.current,false,false);
})();
