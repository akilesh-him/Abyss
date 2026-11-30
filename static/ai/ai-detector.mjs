const $ = (id) => document.getElementById(id);
// Route /api/* calls through the remote backend in standalone mode (null
// origin) and force credentials:'omit' so CORS * responses succeed there.
const apiFetch = (path, opts) => {
  const E = window.AbyssEnv;
  return E && E.net && E.net.fetch ? E.net.fetch(path, opts) : fetch(path, opts);
};
const detector = $("ai-mode-detector"), chat = $("ai-mode-chat"), code = $("ai-mode-code");
const workspace = document.querySelector(".ai-workspace"), panel = $("ai-detector-panel");
// The AI Detector is behind a feature flag; hide it entirely when disabled so
// users never reach a non-working detector screen.
if (window.AbyssFeatures && window.AbyssFeatures.aiDetector === false) {
  if (detector) detector.hidden = true;
  if (panel) panel.hidden = true;
}
if (detector && workspace && panel) {
  const textTab=$("ai-detector-text-tab"), urlTab=$("ai-detector-url-tab");
  const textWrap=$("ai-detector-text-input"), urlWrap=$("ai-detector-url-input");
  const textInput=$("ai-detector-text"), urlInput=$("ai-detector-url");
  const status=$("ai-detector-status"), results=$("ai-detector-results"), runButton=$("ai-detector-run");
  const modelList=$("ai-detector-models"), providerStatus=$("ai-detector-provider-status");
  const selectAll=$("ai-detector-select-all");
  let mode="text", models=[];
  const aiView = () => document.getElementById("v-ai") || document.body;
  detector.addEventListener("click",()=>{const app=aiView();app.classList.remove("ai-code-mode");app.classList.add("ai-detector-mode");globalThis.window?.dispatchEvent(new Event("aicodemodechange"));workspace.hidden=true;const editor=$("ai-code-editor");if(editor)editor.hidden=true;panel.hidden=false;detector.setAttribute("aria-pressed","true");chat?.setAttribute("aria-pressed","false");code?.setAttribute("aria-pressed","false");});
  function returnToWorkspace(){panel.hidden=true;aiView().classList.remove("ai-detector-mode");detector.setAttribute("aria-pressed","false");}
  chat?.addEventListener("click",returnToWorkspace); code?.addEventListener("click",returnToWorkspace);
  function setMode(next){mode=next;const isText=mode==="text";textWrap.hidden=!isText;urlWrap.hidden=isText;textTab.classList.toggle("active",isText);urlTab.classList.toggle("active",!isText);textTab.setAttribute("aria-pressed",String(isText));urlTab.setAttribute("aria-pressed",String(!isText));status.textContent=isText?"Paste text to analyze.":"Enter a public webpage URL.";}
  textTab.addEventListener("click",()=>setMode("text"));urlTab.addEventListener("click",()=>setMode("url"));
  function updateCount(){const el=$("ai-detector-count");if(el)el.textContent=textInput.value.length.toLocaleString()+" characters";}
  textInput.addEventListener("input",updateCount);
  function selectedModels(){return [...modelList.querySelectorAll('input[type="checkbox"]:checked')].map(el=>({provider:el.dataset.provider,model:el.dataset.model}));}
  function renderModelPicker(){
    modelList.replaceChildren();
    if(!models.length){
      const empty=document.createElement("p");empty.className="ai-detector-model-loading";
      empty.textContent="No connected providers are available. Configure provider keys on the server and reload.";
      modelList.append(empty);return;
    }
    const providerNames={workers:"Cloudflare Workers AI",groq:"Groq",openrouter:"OpenRouter",requesty:"Requesty",vercel:"Vercel AI Gateway"};
    const groups=new Map();
    models.forEach(item=>{if(!groups.has(item.provider))groups.set(item.provider,[]);groups.get(item.provider).push(item);});
    const recommended=new Set();
    [...groups.entries()].slice(0,3).forEach(([,items])=>{if(items[0])recommended.add(items[0].provider+":"+items[0].id);});
    groups.forEach((items,provider)=>{
      const group=document.createElement("details");group.className="ai-detector-provider-group";
      const summary=document.createElement("summary");summary.className="ai-detector-provider-summary";
      const left=document.createElement("span");left.className="ai-detector-provider-name";
      const name=document.createElement("strong");name.textContent=providerNames[provider]||provider;
      const count=document.createElement("small");count.textContent=items.length+" models available";
      left.append(name,count);
      const right=document.createElement("span");right.className="ai-detector-provider-meta";
      const selectedCount=document.createElement("b");selectedCount.className="ai-detector-provider-selected";selectedCount.textContent="0 selected";
      const chevron=document.createElement("span");chevron.className="ai-detector-provider-chevron";chevron.textContent="⌄";
      right.append(selectedCount,chevron);summary.append(left,right);group.append(summary);
      const list=document.createElement("div");list.className="ai-detector-provider-model-list";
      items.forEach((item,index)=>{
        const label=document.createElement("label");label.className="ai-detector-model-option";
        const check=document.createElement("input");check.type="checkbox";check.dataset.provider=item.provider;check.dataset.model=item.id;
        check.checked=recommended.has(provider+":"+item.id);
        const copy=document.createElement("span");copy.className="ai-detector-model-copy";
        const modelName=document.createElement("strong");modelName.textContent=item.name||item.id;
        const modelId=document.createElement("small");modelId.textContent=item.id;
        copy.append(modelName,modelId);label.append(check,copy);list.append(label);
      });
      group.append(list);modelList.append(group);
    });
    updateProviderCounts();
    providerStatus.textContent=groups.size+" connected provider(s). Pick one or more models; the recommended setup selects one model from three providers.";
    selectAll.textContent="Use recommended";
  }
  function updateProviderCounts(){
    modelList.querySelectorAll(".ai-detector-provider-group").forEach(group=>{
      const count=group.querySelectorAll('input[type="checkbox"]:checked').length;
      const label=group.querySelector(".ai-detector-provider-selected");
      if(label)label.textContent=count?count+" selected":"Not selected";
    });
    const total=selectedModels().length;
    if(total>8)providerStatus.textContent="Choose up to 8 models at a time.";
    else if(total)providerStatus.textContent=total+" model(s) selected across "+new Set(selectedModels().map(item=>item.provider)).size+" provider(s).";
  }
  async function loadModels(){
    try{const response=await apiFetch("/api/ai/detector/models",{cache:"no-store"});const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load AI providers.");models=Array.isArray(data.models)?data.models:[];renderModelPicker();if(data.warnings?.length)providerStatus.textContent=data.warnings.join(" ");}
    catch(error){modelList.innerHTML='<p class="ai-detector-model-loading"></p>';modelList.firstChild.textContent=error.message;providerStatus.textContent="Provider discovery failed.";}
  }
  selectAll?.addEventListener("click",()=>{
    const boxes=[...modelList.querySelectorAll('input[type="checkbox"]')];
    const hasSelection=boxes.some(el=>el.checked);
    boxes.forEach(el=>el.checked=false);
    if(!hasSelection){
      const providers=new Set();
      for(const box of boxes){if(providers.size>=3)break;if(!providers.has(box.dataset.provider)){box.checked=true;providers.add(box.dataset.provider);}}
      selectAll.textContent="Clear selection";
    }else selectAll.textContent="Use recommended";
    updateProviderCounts();
  });
  modelList?.addEventListener("change",event=>{
    if(event.target?.type!=="checkbox")return;
    if(selectedModels().length>8){event.target.checked=false;providerStatus.textContent="You can compare up to 8 models at once.";}
    updateProviderCounts();
  });
  modelList?.addEventListener("change",event=>{if(event.target?.type!=="checkbox"||!event.target.checked)return;if(selectedModels().length>8){event.target.checked=false;providerStatus.textContent="You can compare up to 8 models at once.";}});
  function addText(parent,tag,className,value){const el=document.createElement(tag);if(className)el.className=className;el.textContent=value;parent.append(el);return el;}
  function render(data,originalText){
    results.replaceChildren();
    const combined=document.createElement("section");combined.className="ai-detector-combined";
    addText(combined,"strong","","Combined multi-model estimate");
    addText(combined,"b","",Math.round(Number(data.score||0)*100)+"%");
    addText(combined,"span","",data.verdict||"Combined assessment from selected models");
    addText(combined,"p","ai-detector-hint",data.successfulModels+" of "+data.totalModels+" models responded. This is an experimental estimate, not proof of authorship.");
    results.append(combined);
    const cards=document.createElement("div");cards.className="ai-detector-model-results";
    (data.providers||[]).forEach(item=>{
      const card=document.createElement("article");card.className="ai-detector-model-result";
      addText(card,"strong","",item.name+" · "+item.provider);
      if(typeof item.score==="number")addText(card,"b","",Math.round(item.score*100)+"%");
      else addText(card,"b","","—");
      addText(card,"small","",item.error||item.verdict||"No verdict returned");cards.append(card);
    });
    results.append(cards);
    if(data.low_confidence)addText(results,"p","ai-detector-warning","This sample may be too short for a useful estimate. Results can be unreliable.");
    results.hidden=false;
  }
  runButton.addEventListener("click",async()=>{
    const value=(mode==="text"?textInput.value:urlInput.value).trim();
    if(!value){status.textContent=mode==="text"?"Paste text first.":"Enter a URL first.";return;}
    const selected=selectedModels();if(!selected.length){status.textContent="Select at least one connected model.";return;}
    runButton.disabled=true;runButton.textContent="Analyzing with "+selected.length+" models…";status.textContent="Sending the same content to each selected model…";results.hidden=true;
    try{
      const response=await apiFetch("/api/ai/detect",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...((mode==="text")?{text:value}:{url:value}),models:selected})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||"Scan failed.");
      render(data,mode==="text"?value:data.text);status.textContent="Analysis complete · "+data.successfulModels+" model(s) responded.";
    }catch(error){status.textContent=error.message||"Could not complete the scan.";}
    finally{runButton.disabled=false;runButton.textContent="Analyze with selected models";}
  });
  loadModels();
}
