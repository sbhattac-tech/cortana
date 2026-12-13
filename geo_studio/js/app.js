// ================================================================ shell: module switching, refresh, checks, loading, export, wiring

// ---------------------------------------------------------------- checks (each module shows its own)
function checksPane(scope){
  const root=h('div'); const cs=S.checks.filter(c=>c.sc===scope||c.sc==='all');
  const nfix=cs.filter(c=>c.fix&&c.fix.auto).length;
  root.append(h('div',{class:'form'},h('div',{class:'acts'},
    btn(nfix?`Auto-fix ${nfix} issue(s)`:'Auto-fix',()=>{ if(!nfix) return toast('Nothing to auto-fix'); checkpoint(); const n=runFixes(true,scope); S.dirty=true; edited({model:true}); toast(n+' fix(es) applied'); },nfix?'pri':'',nfix?'':'No auto-fixable issue'),
    scope==='geo'?btn('Purge unused geometry',removeIsolated):null),
    h('div',{class:'hint'},scope==='geo'?'Geometry checks. Profile and material checks are in modules 3 and 2.':'Profile checks: every Physical group needs a famille and vice versa, values in range, known materials, every surface with a profile.')));
  if(!cs.some(c=>c.lvl!=='ok')) root.append(h('div',{class:'chk ok'},h('b',{},'✓ No issues in this module')));
  cs.filter(c=>c.lvl!=='ok'||cs.length===1).forEach((c,i)=>{ const el=h('div',{class:'chk '+c.lvl},h('b',{},(c.lvl==='ok'?'✓ ':c.lvl==='err'?'✗ ':c.lvl==='warn'?'! ':'i ')+c.t),c.d?h('div',{},c.d):null);
    { if(c.fix) el.append(h('div',{class:'fixbtn'},btn(c.fix.label,ev=>{ev.stopPropagation();checkpoint();c.fix.fn();S.dirty=true;edited({model:true});},'sm'))); if(c.fix2) el.append(h('div',{class:'fixbtn'},btn(c.fix2.label,ev=>{ev.stopPropagation();checkpoint();c.fix2.fn();S.dirty=true;edited({model:true});},'sm dan'))); }
    if(c.inter&&edit()) el.append(h('div',{class:'fixbtn'},btn('Show where & how to fix →',ev=>{ ev.stopPropagation(); S.tab='inter'; S.tabOf.geo='inter'; const base=S.baseKeys||new Set(); const i=(S.confList||[]).findIndex(x=>base.has(x.key)===(c.lvl==='warn')); focusConflict(Math.max(0,i)); },'sm pri')));
    if(profMode()) el.onclick=()=>{ if(c.fam&&D.fam.has(c.fam)) selectProfile(c.fam); else if(c.set&&c.set.length) selectSurfaces(c.set,true); };
    else el.onclick=()=>{ if(c.lns&&edit()&&(c.lns.length||c.pts?.length)&&!c.fix){ S.selLines=new Set(c.lns); S.selPoints=new Set(c.pts||[]); S.selSurfs=new Set(c.set||[]); S.selSurf=(c.set||[])[0]??null; S.checkSet=null; renderInspector(); rebuild(); if(c.set&&c.set.length) fit(c.set); else fitPoints([...(c.pts||[]),...c.lns.flatMap(l=>D.geo.L.get(l)||[])]); return; } if(c.pts&&edit()){ S.selPoints=new Set(c.pts); S.filter='point'; syncFilter(); renderInspector(); rebuild(); return; } S.selSurf=null;S.selFam=null; S.checkSet=c.set||null; if(c.set){ S.selSurfs=new Set(c.set); fit(c.set); } else S.selSurfs=new Set(); renderInspector(); rebuild(); };
    root.append(el); });
  return root;
}

function updateLegend(){
  const el=$('#legend'); const cont=['albedo','emissivite','thick','R'].includes(S.colorMode)&&profMode(), mesh=edit()&&S.tab==='mesh';
  if(!cont&&!mesh){el.style.display='none';return;}
  const stops=[0,.25,.5,.75,1].map(t=>toCss(ramp(t))).join(',');
  if(mesh){ const [lo,hi]=S.clRange||[1,2]; el.replaceChildren(h('div',{},'Characteristic length (log)'),h('div',{class:'g',style:`background:linear-gradient(90deg,${stops})`}),h('div',{class:'r'},h('span',{},+lo.toPrecision(3)),h('span',{},+hi.toPrecision(3)))); }
  else { const [lo,hi]=S.range, unit={thick:' m',R:' m²K/W'}[S.colorMode]||'';
    el.replaceChildren(h('div',{},$('#mode').selectedOptions[0].text),h('div',{class:'g',style:`background:linear-gradient(90deg,${stops})`}),h('div',{class:'r'},h('span',{},(+lo.toPrecision(3))+unit),h('span',{},(+hi.toPrecision(3))+unit)),h('div',{class:'r'},h('span',{},'grey = no value'))); }
  el.style.display='block';
}

// ---------------------------------------------------------------- export
function exportFiles(){ return {geo:writeGeo(D.geo), fam:writeFamilles(D.fam,D.header.fam), mat:writeMats(D.mats,D.header.mat)}; }
// re-read what we are about to write and make sure the three files agree with each other
function verifyExport(f){
  const issues=[]; try{
    const g=parseGeo(f.geo), fm=parseFamilles(f.fam).fams, mt=parseMats(f.mat).mats, gn=g.groups.map(x=>x.name);
    for(const n of gn) if(!fm.has(n)) issues.push(`group "${n}" has no famille`);
    for(const n of fm.keys()) if(!gn.includes(n)) issues.push(`famille "${n}" has no group`);
    for(const fa of fm.values()) for(const l of fa.layers) if(!mt.has(l.materiau)) issues.push(`${fa.name}: material "${l.materiau}" missing`);
    if(g.P.size!==D.geo.P.size||g.L.size!==D.geo.L.size||g.S.size!==D.geo.S.size||g.V.size!==D.geo.V.size) issues.push('entity counts differ after re-reading the .geo');
  }catch(e){ issues.push('re-read failed: '+e.message); }
  return issues;
}
function modal(items){ $('#exportCard').replaceChildren(...items.filter(Boolean)); $('#exportDlg').style.display='flex'; }
function closeModal(){ $('#exportDlg').style.display='none'; }
function openExport(){
  if(!M){ if(D.mats.size) return downloadMaterials(); return toast('Nothing to export yet'); }
  const card=$('#exportCard'), dlg=$('#exportDlg'); dlg.style.display='flex';
  const draw=()=>{
    const cs=validate(), errs=cs.filter(c=>c.lvl==='err'), warns=cs.filter(c=>c.lvl==='warn'), nfix=cs.filter(c=>c.fix&&c.fix.auto).length;
    const files=exportFiles(), ver=verifyExport(files); const names=D.names;
    const force=h('input',{type:'checkbox',id:'force'});
    const dl=(k,ext)=>()=>{ if((errs.length||ver.length)&&!$('#force').checked) return alert('Resolve the errors first, or tick “export anyway”.'); download(names[k],files[k]); };
    const items=[h('h2',{},'Export'),h('p',{},'The three files are written together: the Physical Surfaces of the .geo (module 3), the familles of famille.xml (module 3) and the materials of materiau.xml (module 2) correspond 1:1.'),
      ...(errs.length?[h('h3',{},'Errors ('+errs.length+')'),...errs.map(c=>h('div',{class:'iss err'},h('span',{class:'badge '+({geo:'ed',mat:'mt',prof:'pr'}[c.sc]||'')},({geo:'GEO',mat:'MAT',prof:'PROFILE'}[c.sc]||'')),' ',c.t,c.d?h('div',{class:'num'},c.d):null))]:[]),
      ...(warns.length?[h('h3',{},'Warnings ('+warns.length+')'),...warns.map(c=>h('div',{class:'iss warn'},h('span',{class:'badge '+({geo:'ed',mat:'mt',prof:'pr'}[c.sc]||'')},({geo:'GEO',mat:'MAT',prof:'PROFILE'}[c.sc]||'')),' ',c.t,c.d?h('div',{class:'num'},c.d):null))]:[]),
      ver.length?h('div',{class:'iss err'},'Re-reading the generated files found: '+ver.join('; ')):h('div',{class:'iss info'},'✓ Generated files re-read and cross-checked: groups ↔ familles ↔ materials agree.'),
      nfix?h('div',{class:'acts'},btn(`Auto-fix ${nfix} consistency issue(s)`,()=>{ checkpoint(); runFixes(true); S.dirty=true; edited({model:true}); draw(); },'pri')):null,
      ...['geo','fam','mat'].map(k=>h('div',{class:'exrow'},h('span',{style:'width:92px;color:var(--mut)'},{geo:'.geo',fam:'famille.xml',mat:'materiau.xml'}[k]),inp(names[k],v=>{names[k]=v.trim()||names[k];}),btn('Download',dl(k),'sm'))),
      (errs.length||ver.length)?h('label',{style:'display:block;margin-top:6px'},force,' export anyway (files may be inconsistent)'):null,
      h('div',{class:'acts'},btn('Download all three',()=>{ if((errs.length||ver.length)&&!$('#force').checked) return alert('Resolve the errors first, or tick “export anyway”.'); ['geo','fam','mat'].forEach((k,i)=>setTimeout(()=>download(names[k],files[k]),i*350)); S.dirty=false; refreshStatus(); },'pri'),btn('Close',()=>{dlg.style.display='none';},'',null))];
    card.replaceChildren(...items.filter(Boolean));
  };
  draw();
}

// ---------------------------------------------------------------- loading
function updateSlots(){
  const hint={geo:'required — click or drop',fam:'recommended',mat:'optional — layer material properties'}, p=S.pending||{};
  for(const el of document.querySelectorAll('.slot')){ const k=el.dataset.k, n=p[k+'Name']; el.classList.toggle('ok',!!n); el.querySelector('span').textContent=n?'✓ '+n:hint[k]; }
  $('#go').disabled=!p.geo;
}
async function loadFiles(files){
  const shown=$('#welcome').style.display!=='none', got=[];
  for(const f of files){
    if(/\.med$/i.test(f.name)){ setModule('med'); medOpenMed(f); continue; }
    const t=(await f.text()).replace(/\r/g,'');
    if(/\.geo$/i.test(f.name)) got.push({k:'geo',t,n:f.name}); else if(/<materiaux/.test(t)) got.push({k:'mat',t,n:f.name}); else if(/<familles/.test(t)) got.push({k:'fam',t,n:f.name});
    else alert(f.name+': not recognised (expected .geo, famille.xml or materiau.xml)'); }
  if(!got.length) return;
  // XML only, while working: bring it into the current project (one undo step each) instead of reloading everything
  if(!shown&&!got.some(x=>x.k==='geo')){
    for(const x of got){
      if(x.k==='mat'){ try{ importMaterials(x.t,'replace'); D.names.mat=x.n; }catch(e){ alert(x.n+': '+e.message); } }
      else if(M){ try{ const {fams,header}=parseFamilles(x.t); checkpoint(); D.fam=fams; D.header.fam=header; D.names.fam=x.n; edited({model:true});
          toast(`${x.n}: ${fams.size} famille(s) loaded — see the Checks tab of Surface Profiles for groups without famille`); }catch(e){ alert(x.n+': '+e.message); } }
      else { S.pending=Object.assign({},S.pending,{fam:x.t,famName:x.n}); updateSlots(); toast('famille.xml kept — load a .geo to use it'); }
    }
    refreshStatus(); return;
  }
  if(!shown&&S.dirty&&!ask('You have unexported edits. Replace the model with the dropped files?')) return;
  const p=S.pending=Object.assign({},shown?S.pending:S.sources);
  for(const x of got){ p[x.k]=x.t; p[x.k+'Name']=x.n; }
  updateSlots(); if(!shown||(p.geo&&p.fam)) init(p);
}
function init(src){
  try{
    const geo=parseGeo(src.geo.replace(/\r/g,'')); if(!geo.P.size&&!src.allowEmpty) throw new Error('no Point(...) found in the .geo');
    const fm=src.fam?parseFamilles(src.fam.replace(/\r/g,'')):{fams:new Map(),header:''}, mt=src.mat?parseMats(src.mat.replace(/\r/g,'')):{mats:D.mats,header:D.header.mat};   // no materiau.xml given: keep the Material Listing
    D.geo=geo; D.orig=new Map([...geo.P].map(([id,p])=>[id,{x:p.x,y:p.y,z:p.z}])); D.fam=fm.fams; D.mats=mt.mats; D.header={fam:fm.header,mat:mt.header}; D.org=geoOrigin(geo);
    D.names={geo:(src.geoName||'model.geo').replace(/ \(example\)/,''),fam:(src.famName||'famille.xml').replace(/ \(example\)/,''),mat:(src.matName||D.names.mat||'materiau.xml').replace(/ \(example\)/,'')};
  }catch(err){ alert('Load error: '+err.message); return; }
  S.sources=src; $('#welcome').style.display='none'; M=buildModel(D.geo,D.org);
  S.confList=findConflicts(D.geo,D.org,M,null); S.baseKeys=new Set(S.confList.map(c=>c.key));
  Object.assign(S,{hidden:new Set(),selFam:null,selSurf:null,selSurfs:new Set(),selPoints:new Set(),selLines:new Set(),checkSet:null,undo:[],redo:[],dirty:false,activeGroup:null,editFam:null,editMat:null,tool:null,toolA:null});
  for(const f of D.fam.values()) if(/^sat_/.test(f.classe)&&D.geo.groups.some(g=>g.name===f.name&&g.kind==='Surface')) S.hidden.add(f.name);
  $('#clip').value=1000; S.clipZ=1e9; $('#clipv').textContent=''; S.checks=validate();
  setModule(S.module==='mat'?'geo':S.module); resize(); view('iso'); refreshStatus(); updateUndoBtns();
  if(S.baseKeys.size) toast(S.baseKeys.size+' intersection(s) already exist in this file — see GEO Editor › Intersections for where they are and how to fix them. New ones will be blocked.');
}

// ================================================================ new project from scratch
const TEMPLATES={
  empty:{label:'Empty — draw everything yourself',dims:[],def:[]},
  box:{label:'Building (closed box with a volume)',dims:['Width X','Depth Y','Height Z'],def:[10,8,3]},
  plate:{label:'Single flat surface',dims:['Width X','Depth Y'],def:[10,8]},
  lshape:{label:'L-shaped building (closed, with a volume)',dims:['Width X','Depth Y','Height Z'],def:[12,10,3]}
};
const fmtN=v=>String(+(+v).toFixed(6));
function templateGeo(kind,name,d){
  const pts=[],lines=[],loops=[],surfs=[],out=[];
  const P=(x,y,z)=>{ pts.push([x,y,z]); return pts.length; };
  const Ln=(a,b)=>{ lines.push([a,b]); return lines.length; };
  const Sf=ids=>{ loops.push(ids); surfs.push(loops.length); return surfs.length; };
  let groups=[],vol=null;
  // closed prism from a base polygon (x,y list, counter-clockwise) and height h
  const prism=(poly,h,wallName)=>{
    const n=poly.length, b=poly.map(p=>P(p[0],p[1],0)), t=poly.map(p=>P(p[0],p[1],h));
    const bl=b.map((_,i)=>Ln(b[i],b[(i+1)%n])), tl=t.map((_,i)=>Ln(t[i],t[(i+1)%n])), vl=b.map((_,i)=>Ln(b[i],t[i]));
    const floor=Sf(bl.map(l=>-l).reverse()), roof=Sf(tl);
    const walls=b.map((_,i)=>Sf([bl[i],vl[(i+1)%n],-tl[i],-vl[i]]));
    groups=[{k:'Surface',n:'walls',ids:walls},{k:'Surface',n:'roof',ids:[roof]},{k:'Surface',n:'floor',ids:[floor]}];
    vol={ids:[floor,roof,...walls]};
  };
  if(kind==='empty'){}
  else if(kind==='plate'){ const [w,dd]=d, a=P(0,0,0),b=P(w,0,0),c=P(w,dd,0),e=P(0,dd,0); const l=[Ln(a,b),Ln(b,c),Ln(c,e),Ln(e,a)]; groups=[{k:'Surface',n:'plate',ids:[Sf(l)]}]; }
  else if(kind==='lshape'){ const [w,dd,h]=d; prism([[0,0],[w,0],[w,dd/2],[w/2,dd/2],[w/2,dd],[0,dd]],h); }
  else { const [w,dd,h]=d; prism([[0,0],[w,0],[w,dd],[0,dd]],h); }
  out.push('// '+name+' — created from the "'+TEMPLATES[kind].label+'" template','lc = 1.0;','');
  pts.forEach((p,i)=>out.push(`Point(${i+1}) = {${fmtN(p[0])}, ${fmtN(p[1])}, ${fmtN(p[2])}, lc};`));
  lines.forEach((l,i)=>out.push(`Line(${i+1}) = {${l[0]}, ${l[1]}};`));
  loops.forEach((l,i)=>out.push(`Line Loop(${i+1}) = {${l.join(', ')}};`,`Plane Surface(${i+1}) = {${i+1}};`));
  if(vol) out.push(`Surface Loop(1) = {${vol.ids.join(', ')}};`,'Volume(1) = {1};');
  for(const g of groups) out.push(`Physical Surface('${g.n}') = {${g.ids.join(', ')}};`);
  if(vol) out.push("Physical Volume('room') = {1};");
  return out.join('\n')+'\n';
}
function startNewProject(o){
  const nm=(o.name||'new_project').trim().replace(/[^\w.-]+/g,'_')||'new_project', geo=templateGeo(o.kind,nm,o.dims);
  if(M&&S.dirty&&!ask('Discard unexported edits and start a new project?')) return false;
  init({geo,geoName:nm+'.geo',famName:'famille.xml',matName:'materiau.xml',allowEmpty:o.kind==='empty'});
  if(!M) return false;
  runFixes(true);                                   // a default famille for every physical group
  if(o.libMats&&EXAMPLE){ const {mats}=parseMats(EXAMPLE.mat); for(const [k,m] of mats) if(!D.mats.has(k)) D.mats.set(k,structuredClone(m)); }
  edited({model:true,fam:true,noGuard:true}); S.undo=[]; S.redo=[]; S.dirty=true; updateUndoBtns(); refreshStatus();
  setModule('geo'); S.tab='model'; renderSide();
  if(o.kind==='empty'){ S.cam.target=[0,0,0]; S.cam.dist=30; S.cam.pitch=.6; S.cam.yaw=-.8; S.filter='point'; syncFilter(); draw(); renderInspector(); }
  else view('iso');
  toast(o.kind==='empty'?'Empty project — add points, lines and surfaces from the Model tab (left) or the ＋ Point / ＋ Line tools.':'New project “'+nm+'” created — shape it here, then give the surfaces profiles in module 3.');
  return true;
}
function newProjectForm(){
  const card=$('#welcome .card'); let f=$('#newForm'); if(f){ f.style.display=f.style.display==='none'?'block':'none'; return; }
  f=h('div',{id:'newForm',style:'margin-top:14px;border-top:1px solid var(--line);padding-top:12px'});
  const st={name:'my_project',kind:'empty',dims:[],libMats:!!EXAMPLE};
  const dimsBox=h("div",{class:"exrow"}), drawDims=()=>{ dimsBox.replaceChildren(...TEMPLATES[st.kind].dims.map((l,i)=>h('label',{style:'flex:1'},l+' (m)',h('input',{type:'number',min:'0.1',step:'0.5',value:st.dims[i],style:'width:100%',onchange:e=>{ st.dims[i]=Math.max(.1,+e.target.value||1); }})))); };
  const kind=h('select',{onchange:e=>{ st.kind=e.target.value; st.dims=TEMPLATES[st.kind].def.slice(); drawDims(); }},...Object.entries(TEMPLATES).map(([k,t])=>h('option',{value:k,selected:k===st.kind},t.label)));
  f.append(h('h3',{style:'margin:0 0 6px'},'Start a new project'),
    h('p',{style:'margin:0 0 8px;color:var(--mut)'},'Begins with a small valid model that you then reshape: move, add and delete points, lines and surfaces, and create familles and materials.'),
    h('div',{class:'exrow'},h('span',{style:'width:92px;color:var(--mut)'},'Name'),h('input',{value:st.name,oninput:e=>{ st.name=e.target.value; }})),
    h('div',{class:'exrow'},h('span',{style:'width:92px;color:var(--mut)'},'Start from'),kind),dimsBox,
    EXAMPLE?h('label',{style:'display:block;margin:6px 0'},h('input',{type:'checkbox',checked:true,onchange:e=>{ st.libMats=e.target.checked; }}),' include the PDS material library (concrete, insulation, …)'):null,
    h('div',{class:'acts'},h('button',{class:'b pri',onclick:()=>startNewProject(st)},'Create project')));
  drawDims(); card.append(f);
}

// ---------------------------------------------------------------- central refresh after any edit (all modules)
function edited(o={}){
  if(M&&D.geo){
    if(o.model) M=buildModel(D.geo,D.org); else if(o.surfs) refreshSurfaces(o.surfs); else linkModel(M);
    if(!o.noGuard&&edit()&&S.undo.length&&S.undo[S.undo.length-1].geo){ const g=guardEdit(S.undo[S.undo.length-1].geo); if(!g.ok){ rejectEdit(g); return; } }
  }
  S.checks=validate();
  renderSide(); renderInspector(); refreshStatus(); if(M) rebuild(); updateUndoBtns();
  const np=S.checks.find(c=>c.lvl==='err'&&/non-planar/.test(c.t)); const nNP=np?(np.set||[]).length:0;
  if(nNP>(S.lastNP||0)) toast('⚠ '+nNP+' surface(s) are not planar — see GEO Editor › Checks'); S.lastNP=nNP;
}
function runFixes(auto,scope){ let n=0; for(const c of validate()){ if(c.fix&&(!auto||c.fix.auto)&&(!scope||c.sc===scope)){ c.fix.fn(); n++; } } return n; }
function refreshStatus(){
  const cnt=(sc,l)=>S.checks.filter(c=>c.lvl===l&&(!sc||c.sc===sc)).length;
  for(const b of document.querySelectorAll('#modules button')){ const e=cnt(b.dataset.m,'err'); let t=b.querySelector('.bad'); if(!t){ t=h('span',{class:'bad'}); b.append(t); } t.textContent=e?'✗'+e:''; t.title=e+' error(s) in this module'; }
  const e=cnt(null,'err'), w=cnt(null,'warn'), el=$('#status'); el.replaceChildren();
  if(M||D.mats.size) el.append(h('span',{style:'color:'+(e?'var(--err)':w?'var(--warn)':'var(--ok)')}, e||w? `${e} error${e===1?'':'s'}, ${w} warning${w===1?'':'s'}` : '✓ consistent'));
  const fl=$('#files'); fl.replaceChildren(...(M?[['geo',D.names.geo],['fam',D.names.fam],['mat',D.names.mat]]:[['mat',D.names.mat]]).map(([k,n])=>h('span',{class:'f'+(S.dirty?' dirty':''),title:S.dirty?'edited — not exported yet':''},n)));
  if(S.dirty) fl.append(h('span',{style:'color:var(--ed)'},'● unsaved'));
}
function updateUndoBtns(){ $('#undo').disabled=!S.undo.length; $('#redo').disabled=!S.redo.length; }

// ---------------------------------------------------------------- sidebar + inspector dispatch
function renderSide(){
  if(S.module==='med'){ renderMedPage(); return; }
  if(S.module==='mat'){ renderMatPage(); return; }
  if(!M) return;
  const geo=edit(), tabs=geo?GEO_TABS:PROF_TABS, scope=geo?'geo':'prof'; if(!tabs.some(t=>t[0]===S.tab)) S.tab=tabs[0][0];
  const nIss=S.checks.filter(c=>c.sc===scope&&(c.lvl==='err'||c.lvl==='warn')).length;
  $('#tabs').replaceChildren(...tabs.map(([k,l])=>h('button',{class:k===S.tab?'on':'',onclick:()=>{ S.tab=k; S.tabOf[S.module]=k; S.propNew=false; renderSide(); rebuild(); }},l+(k==='chk'&&nIss?' ('+nIss+')':'')+(k==='inter'&&S.confList&&S.confList.length?' ('+S.confList.length+')':''))));
  const list=$('#list'), top=list.scrollTop;
  list.replaceChildren(geo?geoSide(S.tab):profSide(S.tab)); list.scrollTop=top;
  const foot=$('#sidefoot'); foot.replaceChildren();
  if(!geo&&S.tab==='list') foot.append(btn('Show all',()=>{S.hidden.clear();renderSide();rebuild();}),btn('Hide all',()=>{for(const g of M.surfGroups)S.hidden.add(g.name);S.hidden.add('__none');renderSide();rebuild();}));
  else foot.append(h('span',{class:'num'},'Changes apply immediately · Ctrl+Z to undo'));
  $('#sideTitle').textContent=geo?'GEO Editor':'Surface Profiles';
  const nProf=D.geo.groups.length, un=[...M.surfaces.values()].filter(s=>!s.empty&&!s.groups.length).length;
  $('#stats').textContent=geo?`${M.surfaces.size} surf · ${D.geo.L.size} lines · ${D.geo.P.size} pts`:`${nProf} profiles · ${un} surf. without`;
}
function renderInspector(){ if(S.module==='med'||!M||S.module==='mat') return; if(edit()) geoInspector(); else profInspector(); }

// ---------------------------------------------------------------- module switch
function setModule(m){
  if(S.module!==m) S.tabOf[S.module]=S.tab;
  S.module=m; S.tab=S.tabOf[m]||S.tab;
  document.body.classList.remove('mod-geo','mod-mat','mod-prof','mod-med'); document.body.classList.add('mod-'+m);
  for(const b of document.querySelectorAll('#modules button')) b.classList.toggle('on',b.dataset.m===m);
  S.tool=null; S.toolA=null; S.hoverPoint=S.hoverLine=null; S.propNew=false; S.checkSet=null;
  if(m==='prof'){ S.selPoints.clear(); S.selLines.clear(); }   // the surface selection travels between modules 1 and 3
  $('#welcome').style.display=(!M&&m!=='mat'&&m!=='med')?'flex':'none'; $('#cancel').style.display=M?'':'none';
  updateToolHint(); S.checks=validate(); renderSide(); renderInspector(); refreshStatus(); updateUndoBtns();
  if(M&&m!=='mat'){ resize(); rebuild(); }
}

// ---------------------------------------------------------------- wiring
for(const b of document.querySelectorAll('#modules button')) b.onclick=()=>setModule(b.dataset.m);
for(const b of document.querySelectorAll('#filt button')) b.onclick=()=>{ S.filter=b.dataset.f; S.tool=null; S.toolA=null; syncFilter(); updateToolHint(); S.hoverPoint=S.hoverLine=null; rebuild(); };
$('#tPoint').onclick=()=>setTool('addPoint'); $('#tLine').onclick=()=>setTool('addLine');
$('#keepPlanar').onchange=e=>{ S.keepPlanar=e.target.checked; };
$('#blockInter').onchange=e=>{ S.blockInter=e.target.checked; };
$('#undo').onclick=undo; $('#redo').onclick=redo; $('#export').onclick=openExport;
$('#mode').onchange=e=>{S.colorMode=e.target.value;renderSide();rebuild();};
$('#grid').onchange=e=>{ S.showGrid=e.target.checked; draw(); };
$('#edges').onchange=e=>{S.showEdges=e.target.checked;rebuild();};
$('#clip').oninput=e=>{ if(!M) return; const t=e.target.value/1000;S.clipZ=t>=.999?1e9:t*M.zmax;$('#clipv').textContent=t>=.999?'':S.clipZ.toFixed(1)+' m';draw();};
for(const b of document.querySelectorAll('[data-v]')) b.onclick=()=>view(b.dataset.v);
for(const el of document.querySelectorAll('.slot')) el.onclick=()=>$('#filesIn').click();
$('#go').onclick=()=>init(S.pending); $('#newp').onclick=()=>newProjectForm();
$('#ex').onclick=()=>{ if(S.dirty&&!ask('Discard unexported edits and load the example?')) return; S.pending={geo:EXAMPLE.geo,fam:EXAMPLE.fam,mat:EXAMPLE.mat,geoName:'pds_model.geo (example)',famName:'famille.xml (example)',matName:'materiau.xml (example)'};updateSlots();init(S.pending);};
$('#cancel').onclick=()=>{ $('#welcome').style.display='none'; };
$('#toMat').onclick=()=>setModule('mat');
$('#load').onclick=()=>{ S.pending=Object.assign({},S.sources); updateSlots(); $('#cancel').style.display=M?'':'none'; $('#welcome').style.display='flex'; };
$('#filesIn').onchange=e=>{ loadFiles([...e.target.files]); e.target.value=''; };
$('#matIn').onchange=e=>{ if(e.target.files[0]) onMatFile(e.target.files[0]); e.target.value=''; };
$('#medIn').onchange=e=>{ if(e.target.files[0]){ setModule('med'); medOpenMed(e.target.files[0]); } e.target.value=''; };
$('#medGeoIn').onchange=e=>{ if(e.target.files[0]){ setModule('med'); medConvertGeo(e.target.files[0]); } e.target.value=''; };
addEventListener('dragover',e=>{e.preventDefault();$('#drop').style.display='flex';});
addEventListener('dragleave',e=>{if(!e.relatedTarget)$('#drop').style.display='none';});
addEventListener('drop',e=>{e.preventDefault();$('#drop').style.display='none';loadFiles([...e.dataTransfer.files]);});
addEventListener('beforeunload',e=>{ if(S.dirty){ e.preventDefault(); e.returnValue=''; } });
addEventListener('keyup',e=>{ if(e.key==='n'||e.key==='N') S.normalKey=false; });
addEventListener('blur',()=>{ S.normalKey=false; });
addEventListener('keydown',e=>{
  const t=e.target.tagName, typing=t==='INPUT'||t==='TEXTAREA'||t==='SELECT';
  if((e.ctrlKey||e.metaKey)&&!typing){ if(e.key==='z'){e.preventDefault();undo();} else if(e.key==='y'||(e.key==='Z'&&e.shiftKey)){e.preventDefault();redo();} }
  if(typing) return;
  if(e.key==='Escape'&&$('#exportDlg').style.display!=='none'){ closeModal(); return; }
  if(profMode()&&M){ if(e.key==='Escape') selectSurfaces([]); return; }
  if(!edit()||!M) return;
  { const k=e.key.toLowerCase(); if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&['x','y','z','n'].includes(k)){ if(k!=='n') S.ptAxis=k; setSurfAxis(k==='n'?'normal':k); toast('Movement locked to '+(k==='n'?'the surface normal':k.toUpperCase()+' axis')); } }
  if(e.key==='Escape'){ if(S.tool){ S.tool=null; S.toolA=null; updateToolHint(); draw(); } else { S.selPoints.clear();S.selLines.clear();S.selSurfs.clear();S.selSurf=null; renderInspector(); rebuild(); } }
  if(e.key==='Delete'||e.key==='Backspace'){ const set=S.filter==='point'?S.selPoints:S.filter==='line'?S.selLines:S.selSurfs; if(set.size) deleteEntities(S.filter,set); }
});
updateSlots(); if(!EXAMPLE) $('#ex').style.display='none';
setModule('geo');
