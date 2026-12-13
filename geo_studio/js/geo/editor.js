// ================================================================ MODULE 1 — GEO Editor (UI)
// Edits the geometry of the .geo: points, lines, plane surfaces, volumes, characteristic lengths.
// Physical Surfaces are NOT edited here: they are created by giving surfaces a profile in module 3.

const fmtA = a => a>=1e4? (a/1e4).toFixed(2)+' ha' : a.toFixed(0)+' m²';
function syncFilter(){ for(const b of document.querySelectorAll('#filt button')) b.classList.toggle('on',b.dataset.f===S.filter); }

// ---------------------------------------------------------------- Mesh tab (characteristic length)
function meshPane(){
  const root=h('div',{class:'form'}), g=D.geo;
  root.append(h('div',{class:'hint'},'Each point has a 4th argument (number or variable) and may be overridden by a “Characteristic Length {…} = v;” statement. Points are coloured by effective length while this tab is open.'));
  root.append(h('h3',{},'Variables'));
  for(const v of g.vars) root.append(rowf(v.name,inp(v.value,nv=>setVar(v.name,nv),{num:true}),btn('×',()=>delVar(v.name),'sm dan')));
  const vn=h('input',{class:'t',placeholder:'name'}), vv=h('input',{class:'t',placeholder:'value'});
  root.append(h('div',{class:'r'},vn,vv,btn('+',()=>{ if(vn.value.trim()) addVar(vn.value.trim(),vv.value); },'sm')));
  // distribution
  const dist=new Map(); for(const id of g.P.keys()){ const v=effCL(id); const k=v==null?'(unresolved)':String(v); if(!dist.has(k)) dist.set(k,[]); dist.get(k).push(id); }
  root.append(h('h3',{},'Effective lengths'));
  for(const [k,ids] of [...dist].sort((a,b)=>Number(a[0])-Number(b[0]))) root.append(h('div',{class:'row',style:'padding-left:0'},h('span',{class:'nm'},k),h('span',{class:'num'},ids.length+' pts'),btn('select',()=>{S.selPoints=new Set(ids);S.filter='point';syncFilter();renderInspector();rebuild();},'sm')));
  root.append(h('h3',{},'Set characteristic length'));
  const val=h('input',{class:'t n',placeholder:'e.g. 5'});
  const gs=g.groups.filter(x=>x.kind==='Surface').map(x=>x.name);
  const tgt=sel([['sel','selected points ('+S.selPoints.size+')'],['surf','points of selected surfaces ('+S.selSurfs.size+')'],['grp','points of group…'],['all','ALL points']],'sel',()=>{});
  const grp=sel(gs.length?gs:['—'],S.selFam&&gs.includes(S.selFam)?S.selFam:gs[0],()=>{});
  const targets=()=>tgt.value==='sel'?[...S.selPoints]:tgt.value==='surf'?pointsOfSurfaces([...S.selSurfs]):tgt.value==='grp'?pointsOfSurfaces(groupSurfaces(grp.value)):[...g.P.keys()];
  root.append(rowf('Apply to',tgt),rowf('Group',grp),rowf('Length',val),h('div',{class:'acts'},
    btn('Apply',()=>{ const ids=targets(); if(!ids.length) return alert('No target points'); if(tgt.value==='all'&&!ask('Override the characteristic length of ALL points?')) return; setCL(ids,Number(val.value)); },'pri'),
    btn('Remove overrides',()=>{ const ids=targets(); clearCL(ids); toast('Overrides removed from '+ids.length+' point(s)'); })));
  return root;
}

// ---------------------------------------------------------------- inspector (right panel)
function geoInspector(){
  const el=$('#info'); const g=D.geo;
  const nP=S.selPoints.size,nL=S.selLines.size,nS=S.selSurfs.size, root=h('div');
  root.append(h('h2',{},'Selection'),h('div',{class:'sub'},`${nS} surface(s) · ${nL} line(s) · ${nP} point(s) `,btn('clear',()=>{S.selPoints.clear();S.selLines.clear();S.selSurfs.clear();S.selSurf=null;S.toolA=null;renderInspector();rebuild();},'sm')));
  if(!nP&&!nL&&!nS) root.append(h('div',{class:'empty'},'Choose what to pick (Surface / Line / Point) in the toolbar and click in the model. Ctrl/Shift-click adds to the selection. Drag a point, a line or a selected surface to move it (Alt = vertical), or type an offset. Del removes the selection. Selections of different kinds are kept together, so you can e.g. select a surface, then lines, then press “Set boundary”.'));
  const form=h('div',{class:'form',style:'padding:0'});
  if(!nP&&!nL&&!nS) form.append(h('div',{class:'hint',style:'margin-top:10px'},'To build new geometry use the ',h('b',{},'Model'),' tab (left): points by coordinates, rectangles, extrusion.'));
  // ---- points
  if(nP){ const ids=[...S.selPoints]; form.append(h('h3',{},'Points'));
    if(nP===1){ const id=ids[0], p=g.P.get(id);
      form.append(rowf('Point',h('b',{},'#'+id)));
      form.append(h('div',{class:'hint'},'Type new coordinates (model units, metres) and press Enter:'));
      for(const k of ['x','y','z']) form.append(rowf(k+' (absolute)',inp(p[k],v=>movePointCoord(id,k,v),{num:true})));
      form.append(pointAxisBlock(ids));
      form.append(rowf('cl param',inp(p.cl,v=>setPointParam([id],v.trim()),{list:'clvars',ph:'variable or number'})), h('datalist',{id:'clvars'},g.vars.map(v=>h('option',{value:v.name}))),
        rowf('cl override',inp(g.cl.has(id)?g.cl.get(id):'',v=>{ if(v.trim()==='') clearCL([id]); else setCL([id],Number(v)); },{num:true,ph:'(none)'})),
        h('div',{class:'hint'},'effective characteristic length: '+(effCL(id)??'unresolved')));
      const q=disp(id), o=D.orig.get(id);
      form.append(h('h3',{},'Displacement from loaded file'),
        q&&q.d>1e-6? kvTable([['distance',h('b',{},q.d.toFixed(3)+' m')],['horizontal',q.h.toFixed(3)+' m'],['Δx / Δy / Δz',fmtM(q.dx)+' / '+fmtM(q.dy)+' / '+fmtM(q.dz)+' m'],['original',o.x.toFixed(3)+', '+o.y.toFixed(3)+', '+o.z.toFixed(3)]])
          : h('div',{class:'hint'},o?'not moved':'new point (not in the loaded file)'),
        q&&q.d>1e-6? h('div',{class:'acts'},btn('Reset to original position',()=>resetPoints([id]),'sm')):null); }
    else { form.append(pointAxisBlock(ids),setAxisBlock(ids)); const c=h('input',{class:'t n',placeholder:'char. length'}); form.append(rowf('Set cl',c,btn('Apply',()=>setCL(ids,Number(c.value)),'sm')));
      const ds=ids.map(disp).filter(x=>x&&x.d>1e-6);
      form.append(h('div',{class:'hint'},ds.length?`${ds.length} of ${nP} moved from the loaded file · max ${Math.max(...ds.map(x=>x.d)).toFixed(3)} m · mean ${(ds.reduce((a,x)=>a+x.d,0)/ds.length).toFixed(3)} m`:'none of these points has moved'),
        ds.length?h('div',{class:'acts'},btn('Reset selected to original',()=>resetPoints(ids),'sm')):null); }
    form.append(h('div',{class:'acts'},nP===2?btn('Create line between',()=>{ checkpoint(); const before=g.L.size, lid=addLine(ids[0],ids[1]); if(g.L.size===before){ S.undo.pop(); toast('Line '+lid+' already exists'); } else { S.selLines=new Set([lid]); edited({}); toast('Line '+lid+' added'); } },'pri'):null,
      btn('Delete point(s)',()=>deleteEntities('point',ids),'dan'))); }
  // ---- lines
  if(nL){ const ids=[...S.selLines]; form.append(h('h3',{},'Lines'));
    if(nL===1){ const id=ids[0], [a,b]=g.L.get(id)||[0,0];
      form.append(rowf('Line',h('b',{},'#'+id)),rowf('from point',inp(a,v=>setLineEnds(id,Number(v),b),{num:true})),rowf('to point',inp(b,v=>setLineEnds(id,a,Number(v)),{num:true})),
        h('div',{class:'hint'},'length '+(P3(a)&&P3(b)?Math.hypot(...sub3(P3(a),P3(b))).toFixed(3)+' m':'—'))); }
    { const pts=pointsOfLines(ids); form.append(pointAxisBlock(pts,`the ${nL} selected line${nL>1?'s':''} (${pts.length} end points)`),setAxisBlock(pts,'their end points')); }
    const one=nS===1?[...S.selSurfs][0]:null;
    form.append(h('div',{class:'acts'},nL>=3?btn(`Make surface from ${nL} lines`,()=>makeSurfaceFromLines(ids),'pri'):null,
      one!=null&&nL>=3?btn(`Set boundary of surface #${one}`,()=>setSurfaceBoundary(one,ids)):null,
      one!=null?btn(`Use surface #${one}'s lines`,()=>{ S.selLines=new Set(M.surfaces.get(one).lines); renderInspector(); rebuild(); },'sm'):null,
      btn('Delete line(s)',()=>deleteEntities('line',ids),'dan'))); }
  if(!nL&&nS===1){ form.append(h('div',{class:'acts'},btn('Select its boundary lines',()=>{ S.selLines=new Set(M.surfaces.get([...S.selSurfs][0]).lines); S.filter='line'; syncFilter(); renderInspector(); rebuild(); },'sm'))); }
  // ---- surfaces
  if(nS){ const ids=[...S.selSurfs]; form.append(h('h3',{},'Surfaces'));
    form.append(h('div',{class:'hint'},ids.slice(0,14).map(i=>'#'+i).join(' ')+(ids.length>14?' … +'+(ids.length-14):'')));
    if(nS===1){ const s=M.surfaces.get(ids[0]); if(s){ form.append(kvTable([['area',s.area.toFixed(2)+' m²'],['rings',s.rings.length+' ('+s.nHoles+' hole'+(s.nHoles===1?'':'s')+')'],['planarity',s.dev>PLANAR_TOL?h('span',{style:'color:var(--err)'},'⚠ '+(s.dev*100).toFixed(1)+' cm off-plane'):'✓ planar'],['profile',s.groups.length?s.groups.map(n=>h('span',{class:'pill',title:'open in Surface Profiles',onclick:()=>openProfile(n)},n)):h('span',{style:'color:var(--warn)'},'none')]]));
      if(s.dev>PLANAR_TOL) form.append(h('div',{class:'acts'},btn('Flatten (project onto plane)',()=>flattenSelected([s.id]),'dan')));
      if(s.broken||s.missing) form.append(h('div',{class:'hint',style:'color:var(--err)'},'⚠ boundary is not a clean closed loop')); } }
    form.append(surfaceNormalBlock(ids));
    if(nS===1) form.append(extrudeBlock(ids[0]));
    form.append(h('div',{class:'hint'},'Neighbouring surfaces that share the moved corners are stretched; any that stop being flat are split automatically.'));
    form.append(h('h3',{},'Volume'),h('div',{class:'acts'},btn(`Make volume from ${nS} surfaces`,()=>makeVolume(ids,null),'','The selected surfaces must close a volume. Give it a profile (Air, TreeV …) in Surface Profiles › Volumes.'),btn('Fit',()=>fit(ids)),btn('Delete surface(s)',()=>deleteEntities('surface',ids),'dan')));
    form.append(h('div',{class:'card2'},h('div',{class:'hint',style:'margin:0 0 6px'},'Name, classe, layers and the Physical Surface of these surfaces are set in module 3.'),
      btn(`Give ${nS===1?'this surface':'these '+nS+' surfaces'} a profile →`,()=>setModule('prof'),'pri'))); }
  root.append(form);
  const body=el.scrollTop; el.replaceChildren(root); el.scrollTop=body;
}
// "move by" / "set coordinate" controls for the points of the selection
function moveByBlock(ids,label){
  const mk=ph=>h('input',{class:'t n',placeholder:ph,type:'text',style:'flex:1;min-width:0'});
  const dx=mk('Δx'), dy=mk('Δy'), dz=mk('Δz');
  const go=()=>{ const v=e=>e.value.trim()===''?0:Number(e.value.replace(',','.')); movePointsBy(ids,v(dx),v(dy),v(dz)); };
  for(const e of [dx,dy,dz]) e.onkeydown=ev=>{ if(ev.key==='Enter') go(); };
  const what=label?`Move ${label} by`:(ids.length>1?`Move all ${ids.length} selected points by`:'…or move it by an offset');
  return h('div',{},h('div',{class:'hint'},what+' (metres, negative = other way):'),h('div',{class:'r'},dx,dy,dz,btn('Move',go,'sm pri')));
}
function setAxisBlock(ids,label){
  const ax=sel([['z','height z'],['x','x'],['y','y']],'z',()=>{}), val=h('input',{class:'t n',placeholder:'value',type:'text'});
  const go=()=>setPointsAxis(ids,ax.value,Number(val.value.replace(',','.')));
  val.onkeydown=ev=>{ if(ev.key==='Enter') go(); };
  return h('div',{},h('div',{class:'hint'},label?`Or give all ${label} the same coordinate (e.g. level them to one height):`:'Or give all of them the same coordinate (e.g. level them to one height):'),h('div',{class:'r'},ax,val,btn('Set',go,'sm')));
}
// surface movement: locked to ONE direction at a time (x, y, z or the surface normal)
function humanNormal(n){ return Math.abs(n[2])>0.9?(n[2]>0?'points up':'points down'):Math.abs(n[2])<0.1?'vertical surface (a wall): moves sideways':'tilted'; }
function setSurfAxis(a){ S.surfAxis=a; renderInspector(); draw(); }
function surfaceNormalBlock(ids){
  const wrap=h('div',{}), AX=[['x','X'],['y','Y'],['z','Z'],['normal','Normal']];
  wrap.append(h('div',{class:'hint'},'A surface moves along one direction at a time. Choose it here or press X / Y / Z / N:'),
    h('div',{class:'seg',style:'margin:4px 0'},AX.map(([k,l])=>h('button',{class:'b'+(S.surfAxis===k?' on':''),onclick:()=>setSurfAxis(k),title:k==='normal'?'perpendicular to the surface (N)':'along the '+k+' axis ('+k.toUpperCase()+')'},l))));
  const ax=S.surfAxis, single=ids.length===1, s=single?M.surfaces.get(ids[0]):null;
  const vec=ax==='normal'?(s?s.normal:null):ax==='x'?[1,0,0]:ax==='y'?[0,1,0]:[0,0,1];
  const dist=h('input',{class:'t n',placeholder:'distance (m)',type:'text'});
  const go=()=>{ const v=Number(dist.value.replace(',','.')); if(!Number.isFinite(v)||v===0){ toast('Enter a non-zero distance'); return; }
    if(ax==='normal'&&!single){ toast('Select a single surface to move it along its normal'); return; }
    const pts=pointsOfSurfaces(ids); movePointsBy(pts,vec[0]*v,vec[1]*v,vec[2]*v); };
  dist.onkeydown=ev=>{ if(ev.key==='Enter') go(); };
  wrap.append(h('div',{class:'hint'},ax==='normal'?(s?`Normal (arrow in the view): ${s.normal.map(v=>v.toFixed(3)).join(', ')} — ${humanNormal(s.normal)}. Positive = toward the arrow tip.`:'The normal needs a single selected surface.'):`Positive = toward +${ax}, negative = toward −${ax}. The coloured line in the view shows the direction.`),
    h('div',{class:'r'},dist,btn(ax==='normal'?'Move along normal':'Move along '+ax.toUpperCase(),go,'sm pri')),
    h('div',{class:'hint'},'Cursor: drag the selected surface — it can only move along the chosen direction.'));
  return wrap;
}
// points and lines: movement locked to ONE axis (x, y or z)
function setPtAxis(a){ S.ptAxis=a; renderInspector(); draw(); }
function pointAxisBlock(ids,label){
  const AX=[['x','X'],['y','Y'],['z','Z']], ax=S.ptAxis, vec=ax==='x'?[1,0,0]:ax==='y'?[0,1,0]:[0,0,1];
  const dist=h('input',{class:'t n',placeholder:'distance (m)',type:'text'});
  const go=()=>{ const v=Number(dist.value.replace(',','.')); if(!Number.isFinite(v)||v===0){ toast('Enter a non-zero distance'); return; } movePointsBy(ids,vec[0]*v,vec[1]*v,vec[2]*v); };
  dist.onkeydown=ev=>{ if(ev.key==='Enter') go(); };
  return h('div',{},
    h('div',{class:'hint'},(label?`Move ${label}`:ids.length>1?`Move all ${ids.length} selected points`:'Move it')+' along one axis at a time — choose it here or press X / Y / Z:'),
    h('div',{class:'seg',style:'margin:4px 0'},AX.map(([k,l])=>h('button',{class:'b'+(ax===k?' on':''),onclick:()=>setPtAxis(k),title:'along the '+k+' axis ('+k.toUpperCase()+')'},l))),
    h('div',{class:'hint'},`Positive = toward +${ax}, negative = toward −${ax}. The coloured line in the view shows the direction; dragging with the cursor is locked to it.`),
    h('div',{class:'r'},dist,btn('Move along '+ax.toUpperCase(),go,'sm pri')));
}
function setLineEnds(id,a,b){
  const g=D.geo; if(!g.P.has(a)||!g.P.has(b)||a===b){ toast('Both end points must exist and differ'); renderInspector(); return; }
  const sids=[...M.surfaces.values()].filter(s=>s.lines.includes(id)).map(s=>s.id), planes=planesOf(sids);
  checkpoint(); g.L.set(id,[a,b]); M=buildModel(g,D.org); const rep=autoSplit(sids,new Set([a,b]),planes); reportSplit(rep); edited({model:true});
}

function updateToolHint(){
  const t=$('#toolhint'); document.body.classList.toggle('tool',!!S.tool);
  $('#tPoint').classList.toggle('on',S.tool==='addPoint'); $('#tLine').classList.toggle('on',S.tool==='addLine');
  t.style.display=S.tool?'block':'none';
  t.textContent=S.tool==='addPoint'?'Click on the model to place points · Esc to finish':S.tool==='addLine'?(S.toolA==null?'Click the first point · Esc to finish':'Click the next point (chains lines) · Esc to finish'):'';
  $('#help').textContent=edit()?'drag: rotate · right-drag: pan · wheel: zoom · click: select · Ctrl/Shift: multi-select · Del: delete':'drag: rotate · right-drag: pan · wheel: zoom · click: select · Ctrl/Shift: add · Alt: flat patch · dbl-click: focus';
}
function setTool(t){ S.tool=S.tool===t?null:t; S.toolA=null; if(S.tool==='addLine'){ S.filter='point'; syncFilter(); } updateToolHint(); draw(); }

const numInput=(ph,val)=>h('input',{class:'t n',placeholder:ph,value:val==null?'':val,type:'text',style:'flex:1;min-width:0'});
const readNum=i=>Number(i.value.trim().replace(',','.'));
function createPanel(){   // shown in the Model tab
  const f=h('div',{class:'form',style:'padding:0'});
  const px=numInput('x',0),py=numInput('y',0),pz=numInput('z',0);
  f.append(h('h3',{},'Create'),h('div',{class:'hint'},'Build the model bottom-up: points → lines → surfaces → volume. Or add a ready-made rectangle and extrude it.'),
    h('div',{class:'hint',style:'margin-top:8px'},'Add a point at coordinates (m):'),h('div',{class:'r',style:'gap:4px'},px,py,pz,btn('Add',()=>addPointXYZ(readNum(px),readNum(py),readNum(pz)),'pri')));
  const rx=numInput('x',0),ry=numInput('y',0),rz=numInput('z',0),rw=numInput('width',10),rd=numInput('depth',8);
  const pl=sel([['xy','Floor / roof (horizontal)'],['xz','Wall along X'],['yz','Wall along Y']],'xy',()=>{});
  f.append(h('div',{class:'hint',style:'margin-top:8px'},'Add a rectangular surface — corner at x, y, z, then width and depth (or height for a wall):'),h('div',{class:'r',style:'gap:4px'},rx,ry,rz),h('div',{class:'r',style:'gap:4px'},rw,rd),rowf('Plane',pl),
    h('div',{class:'acts'},btn('Add rectangle',()=>addRectangle(readNum(rx),readNum(ry),readNum(rz),readNum(rw),readNum(rd),pl.value),'pri')),
    h('div',{class:'hint',style:'margin-top:8px'},'Lines: use the ＋ Line tool (click points) or select 2 points → “Create line between”. Select ≥3 closed lines → “Make surface from lines”. Select ≥4 closed surfaces → “Make volume”.'));
  return f;
}
function extrudeBlock(sid){
  const hh=numInput('height (m)',''), vol=h('input',{type:'checkbox',checked:true});
  return h('div',{},h('h3',{},'Extrude'),h('div',{class:'hint'},'Pushes this surface along its normal (negative = the other way) and builds the side walls, the opposite face and, if ticked, a volume.'),
    h('div',{class:'r',style:'gap:4px'},hh,btn('Extrude',()=>extrudeSurface(sid,readNum(hh),vol.checked),'pri')),h('label',{style:'display:block;margin:4px 0'},vol,' also create a volume'));
}

// ---------------------------------------------------------------- sidebar tabs of the GEO Editor
const GEO_TABS=[['model','Model'],['vol','Volumes'],['mesh','Mesh'],['inter','Intersections'],['chk','Checks']];
function geoSide(tab){ return {model:modelPane,vol:volumesPane,mesh:meshPane,inter:interPane,chk:()=>checksPane('geo')}[tab](); }
function modelPane(){
  const root=h('div',{class:'form'}), g=D.geo;
  root.append(kvTable([['points',g.P.size],['lines',g.L.size],['plane surfaces',g.S.size],['volumes',g.V.size],['variables',g.vars.map(v=>v.name+' = '+v.value).join(', ')||'—']]));
  const hid=[...S.hidden].filter(n=>n!=='__none'); if(hid.length) root.append(h('div',{class:'iss info'},`${hid.length} profile(s) hidden (${hid.slice(0,4).join(', ')}${hid.length>4?' …':''}) — their surfaces cannot be picked. `,btn('Show all',()=>{ S.hidden.clear(); renderSide(); rebuild(); },'sm')));
  // select by id
  root.append(h('h3',{},'Select by id'));
  const q=h('input',{class:'t',placeholder:'e.g. 12, 40-45'}), kind=sel([['surface','surfaces'],['line','lines'],['point','points']],S.filter,()=>{});
  const go=()=>{ const f=parseIdFilter(q.value.trim()); if(!f) return toast('Type ids like 12, 40-45'); const k=kind.value, src=k==='surface'?[...M.surfaces.keys()]:k==='line'?[...g.L.keys()]:[...g.P.keys()], ids=src.filter(f);
    if(!ids.length) return toast('No such '+k+'s'); if(k==='surface'){ S.selSurfs=new Set(ids); S.selSurf=ids[0]; } else if(k==='line') S.selLines=new Set(ids); else S.selPoints=new Set(ids);
    S.filter=k; syncFilter(); renderInspector(); rebuild(); if(k==='surface') fit(ids); else fitPoints(k==='point'?ids:pointsOfLines(ids)); };
  q.onkeydown=ev=>{ if(ev.key==='Enter') go(); };
  root.append(h('div',{class:'r'},kind,q,btn('Select',go,'sm')));
  // new surfaces may join a profile directly
  const sg=g.groups.filter(x=>x.kind==='Surface').map(x=>x.name);
  root.append(h('h3',{},'New surfaces'),rowf('Add them to',sel([['','— no profile (assign later) —'],...sg.map(n=>[n,'profile '+n])],S.activeGroup&&sg.includes(S.activeGroup)?S.activeGroup:'',v=>{ S.activeGroup=v||null; })),
    h('div',{class:'hint'},'Surfaces you draw, extrude or split are added to this profile; otherwise they stay unassigned (shown magenta) until you give them a profile in module 3.'));
  root.append(createPanel());
  return root;
}
function volumesPane(){
  const root=h('div',{class:'form'}), g=D.geo, n=S.selSurfs.size;
  root.append(h('div',{class:'hint'},'A volume is closed by a Surface Loop. Select its bounding surfaces in the view, then create it here. Its profile (Air, TreeV, …) is set in Surface Profiles › Volumes.'),
    h('div',{class:'acts'},btn(`New volume from ${n} selected surface${n===1?'':'s'}`,()=>makeVolume([...S.selSurfs],null),'pri',n>=4?'':'Select at least 4 surfaces first')));
  root.append(h('h3',{},g.V.size+' volume(s)'));
  const list=h('div',{style:'margin:0 -12px'});
  for(const v of [...g.V.keys()].sort((a,b)=>a-b)){ const ss=M.volSurfs.get(v)||[], grp=g.groups.find(x=>x.kind==='Volume'&&x.ids.includes(v));
    const row=h('div',{class:'row'},h('span',{class:'nm'},'Volume '+v,grp?h('span',{class:'num'},' · '+grp.name):h('span',{class:'tag'},' no profile')),h('span',{class:'num'},ss.length+' surf'),
      btn('select',ev=>{ ev.stopPropagation(); S.selSurfs=new Set(ss); S.selSurf=ss[0]??null; S.filter='surface'; syncFilter(); renderInspector(); rebuild(); fit(ss); },'sm'),
      btn('= selection',ev=>{ ev.stopPropagation(); if(!S.selSurfs.size) return alert('Select surfaces first'); setVolumeSurfaces(v,[...S.selSurfs]); },'sm','Replace its bounding surfaces with the selected ones'),
      btn('×',ev=>{ ev.stopPropagation(); deleteEntities('volume',[v]); },'sm dan'));
    list.append(row); }
  root.append(list); return root;
}
