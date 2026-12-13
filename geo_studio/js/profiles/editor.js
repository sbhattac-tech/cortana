// ================================================================ MODULE 3 — Surface Profiles (UI)
// The 3D model from the GEO Editor is shown; click a surface (Ctrl/Shift = add, Alt = whole flat patch) and give it a
// profile: name, classe, optical/vegetation fields, layers of materials. Creating or assigning a profile writes the
// <famille> in famille.xml AND the Physical Surface('name') in the .geo at the same time (same name, kept 1:1).

const FIELD_HINT={albedo:'0–1',transmittance:'0–1',emissivite:'0–1',LAI:'leaf area index',epaisseur_feuillage:'m',coeff_extinction:'',evaporation:'',LAD:'leaf area density',soleneID:'integer or empty',saturneID:'integer or empty'};

function groupRows(){
  const rows=[]; const names=new Set();
  for(const g of D.geo.groups){ names.add(g.name); const f=D.fam.get(g.name); rows.push({name:g.name,kind:g.kind,fam:f,classe:f?f.classe:'— no famille —',n:g.kind==='Surface'?g.ids.filter(i=>M.surfaces.has(i)).length:(g.surfs?g.surfs.size:0),nIds:g.ids.length}); }
  for(const f of D.fam.values()) if(!names.has(f.name)) rows.push({name:f.name,kind:'XML only',fam:f,classe:f.classe,n:0});
  return rows;
}

// ---------------------------------------------------------------- fields + layers + materials of one profile
function famBlock(f){
  const root=h('div'), used=groupSurfaces(f.name).length;
  const kind=D.geo.groups.find(g=>g.name===f.name)?.kind||(/^volume/.test(f.classe)?'Volume':'Surface');
  root.append(rowf('classe',classeSelect(f.classe,kind,v=>setClasseKeep(f.name,v))));
  root.append(h('h3',{},'Properties'));
  for(const [k,v] of Object.entries(f.fields)){
    const bad=['albedo','transmittance','emissivite'].includes(k)&&!(num(v)!==null&&num(v)>=0&&num(v)<=1);
    const i=inp(v,nv=>setFamField(f.name,k,nv),{num:isNum(v)}); if(bad) i.classList.add('bad'); i.title=FIELD_HINT[k]||'';
    root.append(rowf(k,i,btn('×',()=>delFamField(f.name,k),'sm dan','Remove field')));
  }
  const nk=h('input',{class:'t',placeholder:'new field'}), nv=h('input',{class:'t',placeholder:'value'});
  root.append(h('div',{class:'r'},nk,nv,btn('+',()=>{ if(nk.value.trim()) addFamField(f.name,nk.value,nv.value); },'sm')));
  if(kind==='Volume'&&!f.layers.length) return root;   // volumes (air, tree crowns) have no wall layers
  root.append(h('h3',{},'Layers (outside → inside)'));
  const mats=[...D.mats.keys()]; let tot=0,R=0,okR=true;
  f.layers.forEach((l,i)=>{ const e=num(l.epaisseur), m=D.mats.get(l.materiau), k=m&&num(m.conductivite); if(e!==null) tot+=e; if(e!==null&&k) R+=e/k; else okR=false;
    const ms=sel(mats.includes(l.materiau)?mats:[l.materiau,...mats],l.materiau,v=>setLayer(f.name,i,'materiau',v)); if(!mats.includes(l.materiau)) ms.classList.add('bad');
    const ti=inp(l.epaisseur,v=>setLayer(f.name,i,'epaisseur',v),{num:true}); if(e===null||e<=0) ti.classList.add('bad'); ti.title='thickness (m)';
    root.append(h('div',{class:'lay'},h('span',{class:'num'},'#'+(i+1)),ms,ti,h('span',{style:'display:flex;gap:2px'},btn('▲',()=>moveLayer(f.name,i,-1),'sm'),btn('▼',()=>moveLayer(f.name,i,1),'sm'),btn('×',()=>delLayer(f.name,i),'sm dan'))));
    root.append(h('div',{style:'margin:-1px 0 4px 22px'},btn('＋ new material for this layer',()=>newMaterialForLayer(f.name,i),'sm'))); });
  root.append(h('div',{class:'hint'},f.layers.length?`Σ thickness ${tot.toFixed(3)} m · R ${okR?R.toFixed(3)+' m²K/W':'n/a'}`:'No layers yet'));
  root.append(h('div',{class:'acts'},btn('+ Layer',()=>addLayer(f.name)),btn('Add missing fields for class',()=>applyClassTemplate(f.name))));
  // materials of this famille, editable right here
  const used_m=[...new Set(f.layers.map(l=>l.materiau))].filter(n=>D.mats.has(n));
  if(used_m.length){ root.append(h('h3',{},'Materials of these layers'),h('div',{class:'hint'},'Shared with every profile that uses them — the full list is in module 2 (Material Listing).'));
    for(const mn of used_m){ const m=D.mats.get(mn), users=matUsers(mn).length;
      root.append(h('div',{class:'sec'},rowf('material',inp(m.nom,v=>renameMaterial(m.nom,v))),
        ...['conductivite','capacite_thermique','masse_volumique'].map(k=>{ const i=inp(m[k]??'',nv=>setMatField(mn,k,nv),{num:true}); if(!(num(m[k])>0)) i.classList.add('bad'); return rowf(k,i,h('span',{class:'num',style:'flex:none;width:58px'},MAT_UNITS[k])); }),
        h('div',{class:'hint'},`used by ${users} profile${users===1?'':'s'}`+(users>1?' — changing it changes all of them (use “＋ new material” on a layer for a separate one)':''),' · ',h('button',{class:'linkbtn',onclick:()=>openMaterial(mn)},'open in Material Listing')))); } }
  return root;
}

function parseIdFilter(q){ // "600-650, 700" -> predicate or null
  if(!/^[\d,\s\-]+$/.test(q)) return null; const rs=q.split(',').map(x=>x.trim()).filter(Boolean).map(x=>{ const m=x.match(/^(\d+)\s*-\s*(\d+)$/); return m?[+m[1],+m[2]]:[+x,+x]; }); return id=>rs.some(([a,b])=>id>=a&&id<=b);
}
function surfaceTable(){
  const F=S.propFilter, root=h('div'), fl=surfFamilles();
  const q=h('input',{class:'t',placeholder:'search: famille name, or ids like 600-650, 700',value:F.q}); q.onchange=()=>{ F.q=q.value.trim(); F.page=0; renderSide(); }; q.onkeydown=ev=>{ if(ev.key==='Enter') q.blur(); };
  const mode=sel([['all','all surfaces'],['none','without famille'],['has','with famille']],F.mode,v=>{ F.mode=v; F.page=0; renderSide(); });
  const idf=parseIdFilter(F.q), ql=F.q.toLowerCase();
  const rows=[...M.surfaces.values()].filter(s=>!s.empty).filter(s=>F.mode==='none'?!s.groups.length:F.mode==='has'?s.groups.length>0:true).filter(s=>!F.q?true:idf?idf(s.id):s.groups.some(g=>g.toLowerCase().includes(ql))).sort((a,b)=>a.id-b.id);
  const pages=Math.max(1,Math.ceil(rows.length/PAGE_ROWS)); F.page=Math.min(F.page,pages-1); const view=rows.slice(F.page*PAGE_ROWS,(F.page+1)*PAGE_ROWS);
  root.append(h('div',{class:'sec'}),h('h3',{},`All surfaces (${rows.length})`),rowf('',q),rowf('Show',mode),
    h('div',{class:'acts'},btn(`Select all ${Math.min(rows.length,5000)} shown`,()=>{ S.selSurfs=new Set(rows.slice(0,5000).map(s=>s.id)); S.selSurf=rows[0]?rows[0].id:null; renderInspector(); renderSide(); rebuild(); }),
      pages>1?btn('‹',()=>{ F.page=Math.max(0,F.page-1); renderSide(); },'sm'):null,pages>1?h('span',{class:'num'},`page ${F.page+1}/${pages}`):null,pages>1?btn('›',()=>{ F.page=Math.min(pages-1,F.page+1); renderSide(); },'sm'):null));
  const list=h('div',{style:'margin:0 -12px'});
  for(const s of view){ const cur=s.groups[0]||'', f=cur&&D.fam.get(cur), R=f?famMetric(f,'R'):null;
    const dd=sel([['','— no profile —'],...fl.map(n=>[n,n])],cur,v=>{ v?assignSurfaces([s.id],v,false):unassignSurfaces([s.id]); }); dd.onclick=ev=>ev.stopPropagation();
    const row=h('div',{class:'row srow'+(S.selSurfs.has(s.id)?' sel':''),title:R!=null?'R = '+R.toFixed(3)+' m²K/W':''},h('span',{class:'num'},'#'+s.id),dd,h('span',{class:'num'},s.area>=100?s.area.toFixed(0):s.area.toFixed(1)));
    row.onclick=ev=>{ if(ev.ctrlKey||ev.shiftKey){ S.selSurfs.has(s.id)?S.selSurfs.delete(s.id):S.selSurfs.add(s.id); } else S.selSurfs=new Set([s.id]); S.selSurf=s.id; S.selFam=cur||null; S.propNew=false; renderInspector(); renderSide(); rebuild(); };
    row.ondblclick=()=>fit([s.id]); list.append(row); }
  root.append(list); return root;
}

// ---------------------------------------------------------------- classes
const SURF_CLASSES=['sol','sol_veg','batiments','surface_arbre','sat_sym','sat_inlet','sat_wall'], VOL_CLASSES=['volume_air','volume_arbre'];
const CLASS_LABEL={sol:'ground / paving',sol_veg:'vegetated ground',batiments:'building wall / roof',surface_arbre:'tree surface',sat_sym:'domain top (symmetry)',sat_inlet:'domain side (inlet)',sat_wall:'domain bottom (wall)',volume_air:'air volume',volume_arbre:'tree crown volume'};
function classOptions(kind){ const base=kind==='Volume'?VOL_CLASSES:SURF_CLASSES, all=[...SURF_CLASSES,...VOL_CLASSES];
  return [...new Set([...base,...[...D.fam.values()].map(f=>f.classe).filter(c=>c&&!all.includes(c)&&(kind==='Volume')===/^volume/.test(c))])]; }
function classeSelect(value,kind,onchange){
  const opts=classOptions(kind); if(value&&!opts.includes(value)) opts.push(value);
  const s=sel([...opts.map(c=>[c,c+(CLASS_LABEL[c]?' — '+CLASS_LABEL[c]:'')]),['__other','other…']],value,v=>{ if(v==='__other'){ const c=(prompt('Classe name')||'').trim(); if(c) onchange(c); else renderInspector(); } else onchange(v); });
  return s;
}

// ---------------------------------------------------------------- navigation
function selectProfile(name){ S.selFam=name; S.editFam=name; S.selSurfs=new Set(); S.selSurf=null; S.checkSet=null; S.propNew=false; renderSide(); renderInspector(); rebuild(); }
function openProfile(name){ setModule('prof'); S.tab='list'; selectProfile(name); }
function selectSurfaces(ids,doFit){ ids=ids.filter(i=>M.surfaces.has(i)); S.selSurfs=new Set(ids); S.selSurf=ids[0]??null; S.selFam=null; S.checkSet=null; S.propNew=false; renderSide(); renderInspector(); rebuild(); if(doFit&&ids.length) fit(ids); }
const unassigned = () => [...M.surfaces.values()].filter(s=>!s.empty&&!s.groups.length).map(s=>s.id);

// ---------------------------------------------------------------- sidebar
const PROF_TABS=[['list','Profiles'],['surf','Surfaces'],['vol','Volumes'],['chk','Checks']];
function profSide(tab){ return {list:profilesPane,surf:()=>{ const r=h('div',{class:'form'}); r.append(surfaceTable()); return r; },vol:volumeProfilesPane,chk:()=>checksPane('prof')}[tab](); }
function profilesPane(){
  const root=h('div'), rows=groupRows(), un=unassigned();
  const top=h('div',{class:'form',style:'padding-bottom:4px'});
  top.append(h('div',{class:'acts',style:'margin:0'},btn('＋ New profile',()=>{ S.propNew=S.propNew==='side'?false:'side'; renderSide(); },'pri','Create an empty profile (famille + Physical Surface) and assign surfaces to it later')));
  if(S.propNew==='side'){ const nm=h('input',{class:'t',placeholder:'name, e.g. roof_tiles'}); let cls='batiments';
    top.append(h('div',{class:'card2'},rowf('Name',nm),rowf('Classe',classeSelect(cls,'Surface',v=>{ cls=v; })),
      h('div',{class:'acts'},btn('Create',()=>{ if(createGroup('Surface',nm.value,cls)){ S.propNew=false; S.selSurfs=new Set(); renderSide(); renderInspector(); } },'pri'),btn('Cancel',()=>{ S.propNew=false; renderSide(); })))); }
  root.append(top);
  const urow=h('div',{class:'row un'+(un.length?'':' off')},h('span',{class:'sw',style:'background:rgb(230,51,153)'}),h('span',{class:'nm'},'Surfaces without profile'),h('span',{class:'num'},un.length));
  urow.onclick=()=>{ if(un.length) selectSurfaces(un,false); }; urow.title='Select them all (they are magenta in the view)'; root.append(urow);
  const by=new Map(); for(const r of rows){ if(!by.has(r.classe)) by.set(r.classe,[]); by.get(r.classe).push(r); }
  for(const [c,rs] of [...by].sort((a,b)=>a[0].localeCompare(b[0]))){
    root.append(h('div',{class:'cls'},c+(CLASS_LABEL[c]?' · '+CLASS_LABEL[c]:''),h('span',{class:'cnt'},rs.length)));
    for(const r of rs){ const vol=r.kind==='Volume', col=toCss(S.colorMode==='classe'?classCol(r.classe):famCol(r.name));
      const row=h('div',{class:'row'+(S.selFam===r.name?' sel':'')+(S.hidden.has(r.name)?' off':''),title:vol?'Physical Volume':'Physical Surface'},
        h('input',{type:'checkbox',checked:!S.hidden.has(r.name),disabled:vol,title:'show / hide',onclick:ev=>{ev.stopPropagation(); ev.target.checked?S.hidden.delete(r.name):S.hidden.add(r.name); renderSide(); rebuild();}}),
        h('span',{class:'sw',style:'background:'+col}),
        h('span',{class:'nm'},r.name,vol?h('span',{class:'num'},' (volume)'):null,r.kind==='XML only'?h('span',{class:'tag'},' not in .geo'):null,!r.fam?h('span',{class:'tag'},' not in famille.xml'):null),
        vol?null:h('button',{class:'solo',onclick:ev=>{ev.stopPropagation(); for(const g of M.surfGroups) S.hidden.add(g.name); S.hidden.add('__none'); S.hidden.delete(r.name); renderSide(); rebuild();}},'solo'),
        h('span',{class:'num'},vol?r.nIds+' vol':r.n));
      row.onclick=()=>selectProfile(r.name); row.ondblclick=()=>fit(groupSurfaces(r.name));
      row.onmouseenter=()=>{S.hoverFam=r.name;rebuild();}; row.onmouseleave=()=>{S.hoverFam=null;rebuild();};
      root.append(row); }
  }
  return root;
}
function volumeProfilesPane(){
  const root=h('div',{class:'form'}), g=D.geo, vprof=g.groups.filter(x=>x.kind==='Volume').map(x=>x.name);
  root.append(h('div',{class:'hint'},'Volumes are built in the GEO Editor. Here each one gets a volume profile (Physical Volume + famille), e.g. Air or a tree crown.'));
  const nm=h('input',{class:'t',placeholder:'new volume profile name'}); let cls='volume_air';
  root.append(h('div',{class:'card2'},h('h3',{},'New volume profile'),rowf('Name',nm),rowf('Classe',classeSelect(cls,'Volume',v=>{ cls=v; })),h('div',{class:'acts'},btn('Create',()=>createGroup('Volume',nm.value,cls),'pri'))));
  root.append(h('h3',{},'Volume profiles'));
  for(const n of vprof){ const gr=g.groups.find(x=>x.name===n&&x.kind==='Volume'), f=D.fam.get(n);
    const row=h('div',{class:'row'+(S.selFam===n?' sel':''),style:'padding-left:0'},h('span',{class:'sw',style:'background:'+toCss(famCol(n))}),h('span',{class:'nm'},n,h('span',{class:'num'},' · '+(f?f.classe:'no famille'))),h('span',{class:'num'},gr.ids.length+' vol'));
    row.onclick=()=>selectProfile(n); root.append(row); }
  if(!vprof.length) root.append(h('div',{class:'hint'},'none yet'));
  root.append(h('h3',{},g.V.size+' volume(s) in the .geo'));
  for(const v of [...g.V.keys()].sort((a,b)=>a-b)){ const ss=M.volSurfs.get(v)||[], cur=g.groups.find(x=>x.kind==='Volume'&&x.ids.includes(v));
    const dd=sel([['','— no profile —'],...vprof.map(n=>[n,n])],cur?cur.name:'',val=>assignVolume(v,val));
    root.append(h('div',{class:'r'},h('label',{},'Volume '+v+' ('+ss.length+' surf)'),dd,btn('show',()=>selectSurfaces(ss,true),'sm'))); }
  return root;
}

// ---------------------------------------------------------------- inspector
function profInspector(){
  const el=$('#info'), root=h('div'), sids=[...S.selSurfs].filter(i=>M.surfaces.has(i));
  if(sids.length) root.append(selectionPanel(sids));
  else if(S.editFam&&famOrGroup(S.editFam)) root.append(profileEditor(S.editFam));
  else root.append(h('h2',{},'Surface Profiles'),h('div',{class:'empty'},
    h('p',{},h('b',{},'Click a surface'),' in the 3D view to select it. ',h('b',{},'Ctrl/Shift-click'),' adds more, ',h('b',{},'Alt-click'),' takes the whole flat patch (all connected surfaces in the same plane). You can also pick surfaces from the ',h('b',{},'Surfaces'),' tab or select every ',h('b',{},'surface without profile'),' at once.'),
    h('p',{},'Then give them a profile: an existing one, or a new one with its name, classe, properties and layers. The profile is written to ',h('b',{},'famille.xml'),' and, at the same moment, a ',h('b',{},"Physical Surface('name')"),' with those surfaces is written to the ',h('b',{},'.geo'),'.'),
    h('p',{},'Click a profile in the list on the left to edit it.')));
  const top=el.scrollTop; el.replaceChildren(root); el.scrollTop=top;
}
function selectionPanel(sids){
  const root=h('div'), area=sids.reduce((a,i)=>a+M.surfaces.get(i).area,0), counts=new Map();
  for(const id of sids){ const g=M.surfaces.get(id).groups[0]||''; counts.set(g,(counts.get(g)||0)+1); }
  const profs=[...counts.keys()].filter(Boolean), single=sids.length===1, s0=M.surfaces.get(sids[0]);
  root.append(h('h2',{},single?'Surface #'+sids[0]:sids.length+' surfaces'),
    h('div',{class:'sub'},fmtA(area)+(single?' · '+({up:'horizontal, facing up',down:'horizontal, facing down',vertical:'vertical (wall)',inclined:'inclined'})[orientationOf(s0)]:'')+' · ',
      ...[...counts].map(([g,c])=>g?h('span',{class:'pill',onclick:()=>selectProfile(g)},g+(sids.length>1?' ×'+c:'')):h('span',{class:'badge',style:'background:#7a2a55'},'no profile'+(sids.length>1?' ×'+c:'')))));
  root.append(h('div',{class:'acts'},
    btn('＋ flat patch',()=>selectSurfaces(growCoplanar(sids)),'sm','Add every connected surface lying in the same plane'),
    btn('＋ same profile',()=>selectSurfaces([...new Set([...sids,...profs.flatMap(groupSurfaces)])]),'sm','Add all surfaces that have the same profile(s)'),
    btn('Fit',()=>fit(sids),'sm'),btn('Clear',()=>selectSurfaces([]),'sm')));
  // assign an existing profile
  const fl=surfFamilles(), box=h('div',{class:'card2'});
  box.append(h('h3',{},'Assign a profile'));
  if(fl.length){ const pick=sel(fl,profs.length===1&&fl.includes(profs[0])?profs[0]:fl[0],()=>{});
    box.append(rowf('Profile',pick),h('div',{class:'acts'},btn('Assign',()=>assignSurfaces(sids,pick.value,false),'pri','The surfaces leave their current profile'),profs.length?btn('Remove profile',()=>unassignSurfaces(sids),'dan'):null)); }
  else box.append(h('div',{class:'hint'},'No profile exists yet — create the first one below.'));
  root.append(box);
  // new profile (= new famille + new Physical Surface)
  root.append(newProfileCard(sids,profs.length===1?profs[0]:null));
  // edit the profile they share
  if(profs.length===1&&counts.get('')===undefined){ const cur=profs[0], n=groupSurfaces(cur).length;
    root.append(h('div',{class:'sec'}),profileEditor(cur,n>sids.length?h('div',{class:'iss warn'},`This profile is used by ${n} surfaces (${sids.length} selected) — edits apply to all of them. `,btn('Private copy for the selection',()=>newFamilleForSurfaces(uniqueName(cur+'_copy'),D.fam.get(cur)?.classe,cur,sids),'sm')):null)); }
  else if(profs.length>1) root.append(h('div',{class:'hint'},'The selection mixes several profiles — assign one to edit them together.'));
  return root;
}
function newProfileCard(sids,copy){
  const st={name:'',classe:(copy&&D.fam.get(copy)?.classe)||'batiments',from:copy||''};
  const nm=h('input',{class:'t',placeholder:'name, e.g. wall_brick',value:st.name,oninput:e=>{ st.name=e.target.value; }});
  const fl=surfFamilles(), from=sel([['','class defaults'],...fl.map(n=>[n,'copy of '+n])],st.from,v=>{ st.from=v; });
  const card=h('div',{class:'card2'},h('h3',{},'New profile for '+(sids.length===1?'this surface':'these '+sids.length+' surfaces')),
    rowf('Name',nm),rowf('Classe',classeSelect(st.classe,'Surface',v=>{ st.classe=v; })),rowf('Start from',from),
    h('div',{class:'hint'},'Creates <famille> '+'in famille.xml and Physical Surface(name) in the .geo together. Layers and properties can be edited right after.'),
    h('div',{class:'acts'},btn('Create profile',()=>newFamilleForSurfaces(st.name,st.classe,st.from||null,sids),'pri'),
      sids.length>1?btn('One profile per surface',()=>separateFamilles(sids),'','Each selected surface gets its own copy of its current profile'):null));
  nm.onkeydown=ev=>{ if(ev.key==='Enter') newFamilleForSurfaces(nm.value,st.classe,st.from||null,sids); };
  return card;
}
function profileEditor(name,banner){
  const f=D.fam.get(name), g=D.geo.groups.find(x=>x.name===name), root=h('div');
  root.append(h('h2',{},name,' ',h('span',{class:'badge pr'},g?(g.kind==='Volume'?'volume profile':'surface profile'):'XML only')));
  if(g){ const n=g.kind==='Surface'?groupSurfaces(name).length:g.ids.length;
    root.append(h('div',{class:'sub'},g.kind==='Surface'?`Physical Surface('${name}') · ${n} surface${n===1?'':'s'} · ${fmtA(groupArea(name))}`:`Physical Volume('${name}') · ${n} volume${n===1?'':'s'}`)); }
  else root.append(h('div',{class:'iss err'},'Not in the .geo. ',btn('Create the Physical Surface',()=>famOp(()=>D.geo.groups.push({kind:/^volume/.test(f.classe)?'Volume':'Surface',name,ids:[]})),'sm'),' ',btn('Delete',()=>famOp(()=>D.fam.delete(name)),'sm dan')));
  if(banner) root.append(banner);
  if(!f){ root.append(h('div',{class:'iss err'},'No <famille> in famille.xml. ',btn('Create it',()=>famOp(()=>D.fam.set(name,newFamille(name,g.kind==='Volume'?'volume_air':'sol'))),'sm pri'))); return root; }
  const form=h('div',{class:'form',style:'padding:0'});
  form.append(rowf('name',inp(f.name,v=>renameGroup(f.name,v),{disabled:!g})),h('div',{class:'hint'},'Renaming renames the famille and the Physical group together.'));
  form.append(famBlock(f));
  form.append(h('div',{class:'acts',style:'margin-top:10px'},
    g&&g.kind==='Surface'?btn('Select its surfaces',()=>selectSurfaces(groupSurfaces(name),true)):null,
    g&&g.kind==='Surface'?btn('Fit',()=>fit(groupSurfaces(name))):null,
    btn('Delete profile',()=>deleteGroup(name),'dan','Removes the famille and the Physical group; the geometry is kept')));
  root.append(form); return root;
}
