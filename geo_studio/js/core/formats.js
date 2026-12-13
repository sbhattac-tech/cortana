// ================================================================ .geo parse / write
function parseGeo(text){
  const body = text.replace(/\/\/[^\n]*/g,'').replace(/\/\*[\s\S]*?\*\//g,'');
  const g = {vars:[], P:new Map(), cl:new Map(), L:new Map(), LL:new Map(), S:new Map(), SL:new Map(), V:new Map(), groups:[], extras:[]};
  const gidx = new Map();
  for(let st of body.split(';')){
    st = st.trim(); if(!st) continue; let m;
    if((m = st.match(/^Point\s*\(\s*(\d+)\s*\)\s*=\s*\{([^}]*)\}$/))){ const a=m[2].split(',').map(s=>s.trim()); g.P.set(+m[1],{x:+a[0],y:+a[1],z:+a[2],cl:a[3]||''}); }
    else if((m = st.match(/^Line\s+Loop\s*\(\s*(\d+)\s*\)\s*=\s*\{([^}]*)\}$/))) g.LL.set(+m[1], nums(m[2]));
    else if((m = st.match(/^Line\s*\(\s*(\d+)\s*\)\s*=\s*\{([^}]*)\}$/))) g.L.set(+m[1], nums(m[2]));
    else if((m = st.match(/^(?:Plane\s+)?Surface\s*\(\s*(\d+)\s*\)\s*=\s*\{([^}]*)\}$/))) g.S.set(+m[1], nums(m[2]));
    else if((m = st.match(/^Surface\s+Loop\s*\(\s*(\d+)\s*\)\s*=\s*\{([^}]*)\}$/))) g.SL.set(+m[1], nums(m[2]));
    else if((m = st.match(/^Volume\s*\(\s*(\d+)\s*\)\s*=\s*\{([^}]*)\}$/))) g.V.set(+m[1], nums(m[2]));
    else if((m = st.match(/^Physical\s+(Surface|Volume)\s*\(\s*['"]?([^'")]+?)['"]?\s*\)\s*\+?=\s*\{([^}]*)\}$/))){
      const key=m[1]+':'+m[2]; if(!gidx.has(key)){ gidx.set(key,{kind:m[1],name:m[2],ids:[]}); g.groups.push(gidx.get(key)); }
      gidx.get(key).ids.push(...nums(m[3]));
    }
    else if((m = st.match(/^Characteristic\s+Length\s*\{([^}]*)\}\s*=\s*(.+)$/)) && isNum(m[2].trim())){ for(const id of nums(m[1])) g.cl.set(id, Number(m[2].trim())); }
    else if((m = st.match(/^([A-Za-z_]\w*)\s*=\s*([^=]+)$/))) g.vars.push({name:m[1], value:m[2].trim()});
    else g.extras.push(st);
  }
  for(const gr of g.groups) gr.ids = uniqSorted(gr.ids);
  return g;
}
function writeGeo(g){
  const out=[], list=a=>'{'+a.join(', ')+'}', sk=m=>[...m.keys()].sort((a,b)=>a-b);
  for(const v of g.vars) out.push(`${v.name} = ${v.value};`);
  for(const id of sk(g.P)){ const p=g.P.get(id); out.push(`Point(${id}) = {${p.x}, ${p.y}, ${p.z}${p.cl!==''&&p.cl!=null?', '+p.cl:''}};`); }
  const byVal=new Map(); for(const id of sk(g.cl)){ if(!g.P.has(id)) continue; const v=g.cl.get(id); if(!byVal.has(v)) byVal.set(v,[]); byVal.get(v).push(id); }
  for(const [v,ids] of byVal) out.push(`Characteristic Length ${list(ids)} = ${v};`);
  for(const id of sk(g.L)) out.push(`Line(${id}) = ${list(g.L.get(id))};`);
  for(const id of sk(g.LL)) out.push(`Line Loop(${id}) = ${list(g.LL.get(id))};`);
  for(const id of sk(g.S)) out.push(`Plane Surface(${id}) = ${list(g.S.get(id))};`);
  for(const id of sk(g.SL)) out.push(`Surface Loop(${id}) = ${list(g.SL.get(id))};`);
  for(const id of sk(g.V)) out.push(`Volume(${id}) = ${list(g.V.get(id))};`);
  for(const gr of g.groups) out.push(`Physical ${gr.kind}('${gr.name}') = ${list(uniqSorted(gr.ids))};`);
  for(const e of g.extras) out.push(e+';');
  return out.join('\n')+'\n';
}

// ================================================================ tiny XML reader / writers (no DOM needed)
function parseXMLText(t){
  t=t.split(String.fromCharCode(13)).join('');
  const re=/<!--([\s\S]*?)-->|<\?[\s\S]*?\?>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[^>]*?)?)(\/?)>|([^<]+)/g;
  const root={tag:'#doc',kids:[],text:''}, stack=[root], comments=[]; let m, started=false;
  const dec=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
  while((m=re.exec(t))){
    if(m[0].startsWith('<!--')){ if(!started) comments.push('<!--'+m[1]+'-->'); }
    else if(m[2]){ stack.pop(); }
    else if(m[3]){ started=true; const n={tag:m[3],kids:[],text:''}; stack[stack.length-1].kids.push(n); if(!m[5]) stack.push(n); }
    else if(m[6]!==undefined){ stack[stack.length-1].text+=dec(m[6]); }
  }
  if(!stack.length) throw new Error('XML: unbalanced tags');
  return {root:root.kids[0], header:comments.join('\n')};
}
const escX = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function parseFamilles(text){
  const {root,header}=parseXMLText(text); if(!root||root.tag!=='familles') throw new Error('not a famille.xml (no <familles> root)');
  const fams=new Map();
  for(const f of root.kids.filter(k=>k.tag==='famille')){
    const o={name:'',classe:'',fields:{},layers:[],layersIdx:null}; let n=0;
    for(const c of f.kids){
      if(c.tag==='name') o.name=c.text.trim();
      else if(c.tag==='classe') o.classe=c.text.trim();
      else if(c.tag==='layers'){ o.layersIdx=n; for(const l of c.kids.filter(k=>k.tag==='layer')){ const ly={}; for(const lc of l.kids) ly[lc.tag]=lc.text.trim(); o.layers.push(ly); } }
      else { o.fields[c.tag]=c.text.trim(); n++; }
    }
    fams.set(o.name,o);
  }
  return {fams,header};
}
function writeFamilles(fams, header){
  const o=['<?xml version="1.0"?>'];
  if(header) o.push('',header);
  o.push('','<familles>','');
  for(const f of fams.values()){
    o.push('  <famille>',`    <name>${escX(f.name)}</name>`,`    <classe>${escX(f.classe)}</classe>`);
    const keys=Object.keys(f.fields), at=f.layersIdx==null?keys.length:Math.min(f.layersIdx,keys.length);
    const lay=()=>{ if(!f.layers.length) return; o.push('    <layers>'); for(const l of f.layers){ o.push('      <layer>'); for(const k of Object.keys(l)) o.push(`        <${k}>${escX(l[k])}</${k}>`); o.push('      </layer>'); } o.push('    </layers>'); };
    keys.forEach((k,i)=>{ if(i===at) lay(); o.push(`    <${k}>${escX(f.fields[k])}</${k}>`); });
    if(at>=keys.length) lay();
    o.push('  </famille>','');
  }
  o.push('</familles>','');
  return o.join('\n');
}
function parseMats(text){
  const {root,header}=parseXMLText(text); if(!root||root.tag!=='materiaux') throw new Error('not a materiau.xml (no <materiaux> root)');
  const mats=new Map();
  for(const m of root.kids.filter(k=>k.tag==='materiau')){ const o={}; for(const c of m.kids) o[c.tag]=c.text.trim(); if(o.nom===undefined) o.nom=''; mats.set(o.nom,o); }
  return {mats,header};
}
function writeMats(mats, header){
  const o=['<?xml version="1.0"?>',''];
  if(header) o.push(header,'');
  o.push('<materiaux>','');
  for(const m of mats.values()){ o.push('  <materiau>'); const keys=Object.keys(m); keys.sort((a,b)=>(a==='nom'?-1:0)-(b==='nom'?-1:0));
    for(const k of keys) o.push(`    <${k}>${escX(m[k])}</${k}>`); o.push('  </materiau>',''); }
  o.push('</materiaux>','');
  return o.join('\n');
}
