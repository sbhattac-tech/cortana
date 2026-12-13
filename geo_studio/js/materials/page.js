// ================================================================ MODULE 2 — Material Listing (UI)
// Create a new materiau.xml or edit the provided one. Works with or without a geometry loaded.
// Renaming a material renames it in every profile layer that uses it; a material in use cannot be deleted.
const MAT_UNITS={conductivite:'W/m·K',capacite_thermique:'J/kg·K',masse_volumique:'kg/m³'};
const MAT_COLS=[
  {k:'nom',label:'Name'},
  {k:'conductivite',label:'λ conductivité',unit:'W/m·K'},
  {k:'capacite_thermique',label:'cp capacité thermique',unit:'J/kg·K'},
  {k:'masse_volumique',label:'ρ masse volumique',unit:'kg/m³'},
  {k:'_a',label:'α diffusivity',unit:'mm²/s',ro:true},
  {k:'_use',label:'Used by profiles',ro:true}];
S.matSort={k:null,dir:1};

function openMaterial(name){ S.editMat=name; setModule('mat'); }
function matInput(rowKey,field,value,onchange,cls){
  const e=inp(value,onchange,{num:field!=='nom'}); e.dataset.k=rowKey+':'+field; if(cls) e.classList.add(cls);
  e.onclick=ev=>ev.stopPropagation();
  e.addEventListener('keydown',ev=>{ if(ev.key!=='Tab') return;   // keep keyboard flow across the re-render that a change triggers
    const all=[...document.querySelectorAll('#matPage [data-k]')], i=all.indexOf(e), nx=all[i+(ev.shiftKey?-1:1)];
    if(nx){ S.matFocus=nx.dataset.k; setTimeout(()=>{ S.matFocus=null; },0); } });
  return e;
}
function renderMatPage(){
  const page=$('#matPage'); if(S.module!=='mat') return;
  const names=[...D.mats.keys()]; if(S.editMat&&!D.mats.has(S.editMat)) S.editMat=null; if(!S.editMat) S.editMat=names[0]||null;
  const errs=S.checks.filter(c=>c.sc==='mat'&&c.lvl==='err');
  // ---- toolbar
  const q=h('input',{class:'t',placeholder:'search name…',value:S.matQ}); q.oninput=()=>{ S.matQ=q.value; drawTable(); };
  const tools=h('div',{class:'tools'},
    btn('＋ New material',()=>addMaterial(null),'pri'),
    btn('Duplicate',()=>S.editMat&&addMaterial(S.editMat),'',S.editMat?'Copy the selected material':'Select a material first'),
    btn('Import materiau.xml…',()=>$('#matIn').click()),
    btn('Add PDS library',addExampleMaterials,'','Adds the materials of the PDS example library that are missing'),
    h('span',{style:'flex:1'}),q,
    btn('Download materiau.xml',downloadMaterials,'pri'));
  // ---- table
  const scroll=h('div',{class:'scroll'});
  const drawTable=()=>{
    const ql=S.matQ.trim().toLowerCase(); let rows=[...D.mats.values()].filter(m=>!ql||m.nom.toLowerCase().includes(ql));
    if(S.matSort.k){ const k=S.matSort.k, val=m=>k==='nom'?m.nom.toLowerCase():k==='_use'?matUsers(m.nom).length:k==='_a'?(matDerived(m)?.a??-1):(num(m[k])??-1);
      rows.sort((a,b)=>{ const x=val(a),y=val(b); return (x<y?-1:x>y?1:0)*S.matSort.dir; }); }
    const th=MAT_COLS.map(c=>h('th',{onclick:()=>{ S.matSort=S.matSort.k===c.k?{k:c.k,dir:-S.matSort.dir}:{k:c.k,dir:1}; drawTable(); }},c.label,c.unit?h('small',{},' '+c.unit):null,S.matSort.k===c.k?(S.matSort.dir>0?' ▲':' ▼'):''));
    const tb=h('tbody');
    rows.forEach((m,ri)=>{ const rk=m.nom, d=matDerived(m), u=matUsers(m.nom);
      const cell=k=>{ const i=matInput(rk,k,m[k]??'',v=>setMatField(m.nom,k,v)); if(!(num(m[k])>0)) i.classList.add('bad'); return h('td',{},i); };
      const tr=h('tr',{class:m.nom===S.editMat?'sel':''},
        h('td',{class:'nm'},h('span',{class:'swm',style:'background:'+toCss(hashCol(m.nom))}),matInput(rk,'nom',m.nom,v=>renameMaterial(m.nom,v))),
        cell('conductivite'),cell('capacite_thermique'),cell('masse_volumique'),
        h('td',{class:'num'},d?(d.a*1e6).toFixed(3):'—'),
        h('td',{class:'use',title:u.join(', ')},u.length?u.join(', '):h('span',{class:'num'},'—')));
      tr.onclick=()=>{ S.editMat=m.nom; renderMatPage(); }; tb.append(tr); });
    if(!rows.length) tb.append(h('tr',{},h('td',{colspan:MAT_COLS.length,style:'padding:18px;color:var(--mut)'},D.mats.size?'No material matches the search.':'No materials yet — create one, import a materiau.xml or add the PDS library.')));
    scroll.replaceChildren(h('table',{class:'mt'},h('thead',{},h('tr',{},th)),tb));
  };
  drawTable();
  const left=h('div',{class:'tbl'},h('h2',{},'Material Listing'),
    h('div',{class:'sub'},`${D.names.mat} · ${D.mats.size} material${D.mats.size===1?'':'s'}`+(D.fam.size?` · used by ${[...D.fam.values()].filter(f=>f.layers.length).length} profile(s) with layers`:''),
      errs.length?h('span',{style:'color:var(--err)'},` · ${errs.length} error${errs.length===1?'':'s'}`):null),
    tools,scroll);
  page.replaceChildren(left,matSide());
  if(S.matFocus){ const el=page.querySelector(`[data-k="${CSS.escape(S.matFocus)}"]`); S.matFocus=null; if(el){ el.focus(); el.select&&el.select(); } }
}
// detail panel: every field of the selected material (including custom ones), derived values, users
function matSide(){
  const side=h('div',{id:'matSide'}), root=h('div',{class:'form'}); side.append(root);
  const m=S.editMat&&D.mats.get(S.editMat);
  if(!m){ root.append(h('div',{class:'hint'},'Select a material in the list.')); return side; }
  root.append(h('h3',{style:'margin-top:0'},'Material'),rowf('nom',matInput('side','nom',m.nom,v=>renameMaterial(m.nom,v))));
  for(const k of Object.keys(m)){ if(k==='nom') continue; const i=matInput('side',k,m[k],nv=>setMatField(m.nom,k,nv)); if(MAT_UNITS[k]&&!(num(m[k])>0)) i.classList.add('bad');
    root.append(rowf(k,i,h('span',{class:'num',style:'flex:none;width:52px'},MAT_UNITS[k]||''),btn('×',()=>delMatField(m.nom,k),'sm dan','Remove field'))); }
  for(const k of Object.keys(MAT_UNITS)) if(!(k in m)) root.append(h('div',{class:'iss err'},`Missing standard field “${k}”. `,btn('Add',()=>setMatField(m.nom,k,''),'sm')));
  const nk=h('input',{class:'t',placeholder:'new field'}), nv=h('input',{class:'t',placeholder:'value'});
  root.append(h('div',{class:'r'},nk,nv,btn('+',()=>{ if(nk.value.trim()) addMatField(m.nom,nk.value,nv.value); },'sm')));
  const d=matDerived(m);
  root.append(h('h3',{},'Derived'),kvTable([['thermal diffusivity α = λ/(ρ·cp)',d?(d.a*1e6).toFixed(4)+' mm²/s':'—'],['thermal effusivity √(λρcp)',d?d.e.toFixed(0)+' J/m²·K·s½':'—'],['R of 10 cm',num(m.conductivite)>0?(0.1/num(m.conductivite)).toFixed(3)+' m²K/W':'—']]));
  const u=matUsers(m.nom);
  root.append(h('h3',{},'Used by'),u.length?h('div',{},u.map(n=>h('span',{class:'pill',title:M?'open in Surface Profiles':'',onclick:()=>{ if(M) openProfile(n); }},n))):h('div',{class:'hint'},'no profile (safe to delete)'));
  root.append(h('div',{class:'acts',style:'margin-top:12px'},btn('Duplicate',()=>addMaterial(m.nom)),btn('Delete material',()=>deleteMaterial(m.nom),'dan')),
    h('div',{class:'hint'},'Renaming a material updates every profile layer that references it.'));
  return side;
}
function downloadMaterials(){
  const errs=S.checks.filter(c=>c.sc==='mat'&&c.lvl==='err');
  if(errs.length&&!ask(`${errs.length} material error(s):\n• `+errs.slice(0,6).map(c=>c.t).join('\n• ')+'\n\nDownload anyway?')) return;
  download(D.names.mat,writeMats(D.mats,D.header.mat)); S.matSaved=true; refreshStatus();
}
async function onMatFile(file){
  const text=await file.text();
  try{ parseMats(text.replace(/\r/g,'')); }catch(e){ alert(file.name+': '+e.message); return; }
  if(!D.mats.size){ importMaterials(text,'replace'); D.names.mat=file.name; refreshStatus(); return; }
  modal([h('h2',{},'Import '+file.name),h('p',{},`You already have ${D.mats.size} material(s). How should the file be used?`),
    h('div',{class:'acts'},
      btn('Replace the list',()=>{ closeModal(); importMaterials(text,'replace'); D.names.mat=file.name; refreshStatus(); },'pri'),
      btn('Merge — add new only',()=>{ closeModal(); importMaterials(text,'merge',false); }),
      btn('Merge — also overwrite same names',()=>{ closeModal(); importMaterials(text,'merge',true); }),
      btn('Cancel',closeModal))]);
}
