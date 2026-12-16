import {retrieve,docs,byId,version} from './search.mjs?v=2';
import {endpoint} from './endpoint.mjs?v=2';

const el=id=>document.getElementById(id);
const q=el('q'),ai=el('ai'),local=el('local'),send=el('send'),result=el('result');
const create=(tag,text,cls)=>{
  const elem=document.createElement(tag);
  if(text)elem.textContent=text;
  if(cls)elem.className=cls;
  return elem;
};
let useAI=false,active=null;
function mode(on){
  useAI=Boolean(on&&endpoint);
  ai.hidden=!endpoint;
  ai.setAttribute('aria-pressed',String(useAI));
  local.setAttribute('aria-pressed',String(!useAI));
  el('privacy').textContent=useAI?'提问会发送给 Cloudflare 生成回答。':'在浏览器内检索，不上传问题。';
  send.querySelector('span').textContent=useAI?'提问':'查询';
}
mode(true);
ai.onclick=()=>mode(true);
local.onclick=()=>mode(false);
const count=()=>el('counter').textContent=q.value.length+' / 200';
q.addEventListener('input',count);
q.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!send.disabled){
    e.preventDefault();el('ask').requestSubmit();
  }
});
for(const button of el('suggestions').querySelectorAll('button')){
  button.onclick=()=>{q.value=button.querySelector('b').textContent;count();q.focus();};
}

function renderSources(ids){
  const holder=el('sources');
  holder.replaceChildren();
  ids.forEach((id,i)=>{
    const item=byId.get(id),doc=docs[item.doc];
    const detail=create('details'),summary=create('summary'),body=create('div',null,'details');
    detail.id='source-'+(i+1);
    detail.open=i===0;
    summary.append(create('span',String(i+1),'ref'),create('span',doc.doc_no||doc.title));
    const meta=[doc.doc_no?doc.title:'',doc.issued_on,doc.effective_to?'适用至 '+doc.effective_to:''].filter(Boolean).join(' · ');
    const link=create('a','查看官网原文 ↗');
    link.href=doc.url;link.rel='noopener noreferrer';link.target='_blank';
    body.append(create('div',meta,'meta'),create('blockquote',item.text),link);
    detail.append(summary,body);
    holder.append(detail);
  });
}
function showText(text,ids){
  const holder=el('answer');holder.replaceChildren();
  for(const part of text.split(/(\[\d+\])/g)){
    if(!/^\[\d+\]$/.test(part)){holder.append(document.createTextNode(part));continue;}
    const n=Number(part.slice(1,-1));
    if(!ids[n-1])continue;
    const ref=create('button',String(n));
    ref.type='button';ref.setAttribute('aria-label','查看第 '+n+' 条原文');
    ref.onclick=()=>{
      const item=el('source-'+n);
      item.open=true;
      item.querySelector('summary').focus({preventScroll:true});
      item.scrollIntoView({block:'nearest'});
    };
    holder.append(ref);
  }
}
const messages={
  busy:'提问较频繁，已切到查原文。请稍后再试智能问答。',
  unavailable:'模型暂时不可用或免费额度已用完，已切到查原文。',
  offline:'问答服务暂时未连接，已切到查原文。',
  timedout:'等待模型超时，已切到查原文。',
  unverified:'生成内容未通过引用或数值检查，仅展示检索到的原文。',
  insufficient:'现有依据不足以给出结论。请核对下方资料，或补充适用条件。',
  invalid:'网站版本可能已更新，请刷新页面。当前仅展示原文。'
};
function show(question,label,answer,ids,trace){
  el('label').textContent=label;el('question').textContent=question;
  el('trace').textContent=trace;
  renderSources(ids);showText(answer,ids);
  result.hidden=false;el('examples').hidden=true;
  el('notice').textContent='';
}
function lock(locked){
  q.readOnly=locked;
  ai.disabled=local.disabled=locked;
  el('ask').setAttribute('aria-busy',String(locked));
  send.querySelector('span').textContent=locked?'停止':useAI?'提问':'查询';
}
el('reset').onclick=()=>{
  active?.abort();active=null;lock(false);
  q.value='';count();q.focus();
  el('examples').hidden=false;result.hidden=true;el('notice').textContent='';
  for(const key of ['sources','answer','trace','question'])el(key).replaceChildren();
};
el('ask').onsubmit=async event=>{
  event.preventDefault();
  if(active){active.abort();return;}
  const question=q.value.trim();
  if(!question){q.focus();el('notice').textContent='请先输入问题。';return;}
  const start=performance.now();
  const plan=retrieve(question);
  const elapsed=()=>Math.max(1,Math.round(performance.now()-start));
  const base=plan.ids.slice(0,5);
  if(!base.length){
    const privateInfo=plan.reason.includes('个人信息');
    if(privateInfo){q.value='';count();}
    show(privateInfo?'问题未发送':question,privateInfo?'隐私提醒':'未找到适用依据',plan.reason,[],'本次没有调用生成模型。');
    return;
  }
  const trace='浏览器检索 · '+base.length+' 条节选 · '+elapsed()+' ms';
  if(!useAI||!plan.generate){
    show(question,'原文检索',plan.reason||'展开条款，或前往税务机关官网核对全文。',base,trace);
    return;
  }
  const controller=new AbortController();
  active=controller;
  const timer=setTimeout(()=>controller.abort('timeout'),22000);
  lock(true);
  show(question,'已找到相关原文','可以先查看下方条款。生成完成后，引用会按回答中的编号排列。',base,trace);
  el('notice').textContent='正在重排并生成带引用的回答…';
  let response;
  try{
    const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({version,question}),signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
    response=await r.json();
    if(response.version!==version)response={type:'invalid'};
    if(!r.ok&&!['busy','unavailable','invalid'].includes(response.type))response={type:'offline'};
  }catch{
    response={type:controller.signal.reason==='timeout'?'timedout':controller.signal.aborted?'stopped':'offline'};
  }finally{
    clearTimeout(timer);
    if(active===controller){active=null;lock(false);}
    else response=null;
  }
  if(!response)return;
  const ids=Array.isArray(response.ids)&&response.ids.length>0&&response.ids.length<=5&&
    response.ids.every(id=>plan.ids.includes(id))?response.ids:null;
  if(response.type==='answer'&&ids&&typeof response.answer==='string'&&response.answer.length<=480&&
      response.answer.match(/\[\d+\]/g)?.every(m=>ids[Number(m.slice(1,-1))-1])){
    show(question,'AI 回答 · 请核对原文',response.answer,ids,
      'BGE 重排 · GLM-4.7-Flash · '+ids.length+' 条参考 · '+(elapsed()/1000).toFixed(1)+' 秒');
  }else{
    if(['busy','unavailable','offline','timedout','invalid'].includes(response.type))mode(false);
    const note=response.type==='stopped'?'已停止等待，以下为浏览器检索结果。':messages[response.type]||messages.unverified;
    show(question,'原文检索',note,ids||base,ids?'BGE 重排 · '+ids.length+' 条节选':trace);
  }
};
