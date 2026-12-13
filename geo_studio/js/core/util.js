// ================================================================ shared helpers + tiny DOM builder
// ================================================================ helpers
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const nums = s => s.split(',').map(x => x.trim()).filter(Boolean).map(Number);
const isNum = s => s !== '' && s != null && !isNaN(Number(s));
const num = s => isNum(s) ? Number(s) : null;
const uniqSorted = a => [...new Set(a)].sort((x,y)=>x-y);
const nextId = m => { let k=0; for(const i of m.keys()) if(i>k) k=i; return k+1; };

// ================================================================ DOM helpers
// empty slots (null / false) must never be printed as text
{ const _ap=Element.prototype.append; Element.prototype.append=function(...k){ return _ap.apply(this,k.filter(x=>x!==null&&x!==undefined&&x!==false)); }; }

function h(tag, props, ...kids){
  const el=document.createElement(tag);
  for(const [k,v] of Object.entries(props||{})){
    if(v===undefined||v===null||v===false) continue;
    if(k==='class') el.className=v; else if(k==='style') el.style.cssText=v; else if(k.startsWith('on')) el[k]=v;
    else if(k==='value'||k==='checked'||k==='disabled'||k==='selected') el[k]=v; else el.setAttribute(k,v===true?'':v);
  }
  for(const c of kids.flat(2)){ if(c===null||c===undefined||c===false) continue; el.append(c.nodeType?c:document.createTextNode(String(c))); }
  return el;
}
const btn=(label,fn,cls,title)=>h('button',{class:'b '+(cls||''),onclick:fn,title},label);
function inp(value,onchange,o={}){ const e=h('input',{class:'t'+(o.num?' n':''),value:value??'',type:'text',placeholder:o.ph,list:o.list,disabled:o.disabled});
  e.onchange=()=>onchange(e.value); e.onkeydown=ev=>{ if(ev.key==='Enter') e.blur(); }; return e; }
const rowf=(label,...c)=>h('div',{class:'r'},label?h('label',{title:label},label):null,...c);
function sel(options,value,onchange,o={}){ const s=h('select',{disabled:o.disabled}); for(const op of options){ const [v,l]=Array.isArray(op)?op:[op,op]; s.append(h('option',{value:v,selected:v===value},l)); } s.onchange=()=>onchange(s.value); return s; }
function kvTable(rows){ return h('table',{},rows.map(([k,v])=>h('tr',{},h('td',{},k),h('td',{},v)))); }
function download(name,text){ const a=h('a',{href:URL.createObjectURL(new Blob([text],{type:'text/plain'})),download:name}); document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),2000); }
