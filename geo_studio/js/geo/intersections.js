// ================================================================ MODULE 1 — GEO Editor › Intersections tab
// One row per intersection found in the model: what touches what, where, why Gmsh will not accept it and how to fix it.
// Click a row (or use ◀ ▶) to fly the camera there; every intersection is also marked in the 3D view (current one ringed).

const INTER_TYPES = {
  'line-line':    {title:'Edges cross or overlap',
    why:'Two lines touch or cross somewhere other than a common end point. Gmsh needs edges to meet only at shared points.',
    fix:'Move an end point (select it below and type new coordinates) so the lines no longer touch, or, if they really should meet, make both lines end at one shared point.'},
  'point-line':   {title:'Point lies on an edge (T-junction)',
    why:'A point of one line sits on another line, but that line does not stop there. The two surfaces then do not share the edge properly.',
    fix:'Move the point off the line, or split the line at this point so the line ends there (select the line, then Model › split).'},
  'line-in':      {title:'Edge lies inside a surface',
    why:'A line lies flat inside a surface without being part of its boundary, e.g. a building footprint drawn on the ground without cutting a hole for it.',
    fix:'Make the closed outline a hole of that surface (select the surface, then its lines → “Set boundary”), or lift/move the line off the surface.'},
  'line-through': {title:'Edge pierces a surface',
    why:'A line passes through a surface. Typically a wall or a roof edge goes through the ground or through a neighbouring face.',
    fix:'Move the end point of the line that is on the wrong side (usually its z) so the line stops at the surface.'},
  'point-surface':{title:'Point touches a surface',
    why:'A corner of one face touches the inside of another face, which does not have a vertex there.',
    fix:'Move the point (its z most often) so it is clear of the surface, or make it a corner of that surface.'},
  'surf-cross':   {title:'Faces cut through each other',
    why:'The two surfaces cross along a line instead of meeting along a common edge. Usually one corner has a wrong z (a roof dipping below a neighbour, a wall poking out).',
    fix:'Look at the nearest corners listed below: the one that is off is usually obvious from its z. Select it and type the right coordinate, or drag it (Alt = vertical).'},
  'surf-overlap': {title:'Faces overlap (duplicate)',
    why:'Two surfaces lie in the same plane and cover the same area, usually a duplicated face.',
    fix:'Delete one of them, or move a boundary so they only share an edge.'},
  'volume-volume':{title:'Volume inside another volume',
    why:'A volume sits inside another one, but its outer surfaces are not part of that volume\'s boundary. The mesh would overlap.',
    fix:'Add the inner volume\'s surface loop as a hole of the outer volume (Volumes tab), or remove the duplicate volume.'}
};
function interKind(c){
  if(c.type==='line-surface') return /lies inside/.test(c.msg)?'line-in':'line-through';
  if(c.type==='surface-surface') return /overlaps/.test(c.msg)?'surf-overlap':'surf-cross';
  return c.type;
}
const tokenName = t => ({S:'surface ',L:'line ',P:'point ',V:'volume '}[t[0]]||'')+t.slice(1);
const fmtXYZ = p => p.map(v=>v.toFixed(2)).join(', ');

// select one entity (and switch the pick filter so it can be dragged / edited right away)
function selectToken(t){
  const id=+t.slice(1); S.selPoints=new Set(); S.selLines=new Set(); S.selSurfs=new Set(); S.selSurf=null; S.checkSet=null;
  if(t[0]==='S'&&M.surfaces.has(id)){ S.selSurfs.add(id); S.selSurf=id; S.filter='surface'; }
  else if(t[0]==='L'&&D.geo.L.has(id)){ S.selLines.add(id); S.filter='line'; }
  else if(t[0]==='P'&&D.geo.P.has(id)){ S.selPoints.add(id); S.filter='point'; }
  else if(t[0]==='V'){ S.selSurfs=new Set(M.volSurfs.get(id)||[]); S.filter='surface'; }
  syncFilter(); renderInspector(); rebuild();
}
const tokChip = t => h('button',{class:'b sm',title:'select only this',onclick:ev=>{ ev.stopPropagation(); selectToken(t); }},tokenName(t));

// bounding box diagonal of the entities of a conflict (local coords), to choose a camera distance
function conflictSize(c){
  const P=[]; const e=conflictEntities([c]);
  for(const s of e.surfs){ const o=M.surfaces.get(s); if(o) P.push(...o.P); }
  for(const l of e.lines){ const ab=D.geo.L.get(l); if(ab) for(const i of ab) if(D.geo.P.has(i)) P.push(lp(i)); }
  for(const i of e.pts) P.push(lp(i));
  if(!P.length) return 10;
  const mn=[0,1,2].map(k=>Math.min(...P.map(p=>p[k]))), mx=[0,1,2].map(k=>Math.max(...P.map(p=>p[k])));
  return Math.hypot(mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2]);
}
function focusConflict(i,fly=true){
  const L=S.confList||[]; if(!L.length){ S.confIdx=null; renderSide(); return; }
  i=((i%L.length)+L.length)%L.length; S.confIdx=i; const c=L[i];
  const e=conflictEntities([c]); S.selSurfs=e.surfs; S.selLines=e.lines; S.selPoints=e.pts; S.selSurf=[...e.surfs][0]??null; S.checkSet=null;
  if(fly&&c.pt){ S.cam.target=c.pt.map((v,k)=>v-D.org[k]); S.cam.dist=Math.min(80,Math.max(6,conflictSize(c)*0.9)); }
  renderSide(); renderInspector(); rebuild(); draw();
  const row=document.querySelector('.inter.cur'); if(row) row.scrollIntoView({block:'nearest'});
}
function recheckIntersections(){
  computeAllConflicts(); S.checks=validate(); if(S.confIdx!=null&&S.confIdx>=S.confList.length) S.confIdx=S.confList.length?0:null;
  renderSide(); refreshStatus(); rebuild(); toast(S.confList.length?S.confList.length+' intersection(s) found':'No intersections');
}

// facts that help decide which entity is wrong
function interDetails(c){
  const rows=[], sids=c.tokens.filter(t=>t[0]==='S').map(t=>+t.slice(1)).filter(id=>M.surfaces.has(id));
  for(const id of sids){ const s=M.surfaces.get(id); const o=D.org;
    rows.push([tokenName('S'+id), `${s.groups.length?s.groups.join(', '):'no group'} · ${s.area.toFixed(1)} m² · z ${(s.zmin+o[2]).toFixed(2)} … ${(s.zmax+o[2]).toFixed(2)}`]); }
  if(sids.length===2){ const [a,b]=sids.map(id=>M.surfaces.get(id)); const ang=Math.acos(Math.min(1,Math.abs(v3.dot(a.normal,b.normal))))*180/Math.PI;
    const sv=[...new Set(a.verts.filter(v=>b.verts.includes(v)))], sl=a.lines.filter(l=>b.lines.includes(l));
    rows.push(['between them', `${ang.toFixed(1)}° apart · share ${sv.length} point(s)${sv.length?' ('+sv.join(', ')+')':''} and ${sl.length} line(s)`]); }
  for(const t of c.tokens.filter(t=>t[0]==='L')){ const ab=D.geo.L.get(+t.slice(1)); if(!ab) continue;
    rows.push([tokenName(t), ab.map(i=>{ const p=D.geo.P.get(i); return p?`P${i} (${fmtXYZ([p.x,p.y,p.z])})`:'P'+i; }).join(' → ')]); }
  for(const t of c.tokens.filter(t=>t[0]==='P')){ const p=D.geo.P.get(+t.slice(1)); if(p) rows.push([tokenName(t), fmtXYZ([p.x,p.y,p.z])]); }
  return rows;
}
// the corners of the involved surfaces / lines closest to the intersection: the usual suspects to move
function nearestCorners(c,n=4){
  if(!c.pt) return []; const ids=new Set(), e=conflictEntities([c]);
  for(const s of e.surfs) for(const v of (M.surfaces.get(s)?.verts||[])) ids.add(v);
  for(const l of e.lines) for(const v of (D.geo.L.get(l)||[])) ids.add(v);
  for(const p of e.pts) ids.add(p);
  return [...ids].filter(i=>D.geo.P.has(i)).map(i=>{ const p=D.geo.P.get(i); return {id:i,p,d:Math.hypot(p.x-c.pt[0],p.y-c.pt[1],p.z-c.pt[2])}; }).sort((a,b)=>a.d-b.d).slice(0,n);
}

function interPane(){
  const L=S.confList||[], base=S.baseKeys||new Set(), root=h('div');
  const form=h('div',{class:'form'}); root.append(form);
  if(!L.length){
    form.append(h('div',{class:'chk ok',style:'margin:0 -12px'},h('b',{},'✓ No intersections')),
      h('div',{class:'hint'},'Checked: edges crossing edges, points on edges, edges inside or through surfaces, points on surfaces, surfaces cutting each other and volumes inside volumes. Edits that would create one are undone automatically while “block intersections” is ticked.'),
      h('div',{class:'acts'},btn('Re-check all',recheckIntersections)));
    return root;
  }
  if(S.confIdx==null||S.confIdx>=L.length) S.confIdx=null;
  const nPre=L.filter(c=>base.has(c.key)).length, nNew=L.length-nPre;
  form.append(h('div',{class:'hint'},h('b',{},L.length+' intersection(s)'),
      ` — ${nNew} new, ${nPre} already in the loaded file. They are marked in the 3D view (red = new, orange = from file, ringed = current). Click one to fly there; its entities get selected so you can edit them in the right panel.`),
    h('div',{class:'acts'},
      btn('◀ Prev',()=>focusConflict(S.confIdx==null?L.length-1:S.confIdx-1)),
      h('span',{class:'num',style:'align-self:center;min-width:56px;text-align:center'},S.confIdx==null?'– / '+L.length:(S.confIdx+1)+' / '+L.length),
      btn('Next ▶',()=>focusConflict(S.confIdx==null?0:S.confIdx+1),'pri'),
      btn('Re-check all',recheckIntersections)),
    h('label',{class:'hint',style:'display:flex;gap:6px;align-items:center;cursor:pointer'},
      h('input',{type:'checkbox',checked:S.showConfMarks!==false,onchange:ev=>{ S.showConfMarks=ev.target.checked; draw(); }}),'show markers in 3D'));
  const max=S.interShow||200;
  L.slice(0,max).forEach((c,i)=>{
    const k=interKind(c), T=INTER_TYPES[k]||{title:c.type,why:'',fix:''}, pre=base.has(c.key), cur=i===S.confIdx;
    const el=h('div',{class:'chk inter '+(pre?'warn':'err')+(cur?' cur':'')},
      h('b',{},`${i+1}. ${T.title}`),h('span',{class:'tag'+(pre?'':' new')},pre?'in file':'new'),
      h('div',{class:'ents'},...c.tokens.map(tokChip)),
      c.pt?h('div',{},'at x, y, z = '+fmtXYZ(c.pt)):null);
    if(cur){
      el.append(h('div',{class:'why'},h('b',{},'Why it is a problem: '),T.why), h('div',{class:'why'},h('b',{},'How to fix: '),T.fix));
      const rows=interDetails(c); if(rows.length) el.append(h('div',{class:'det'},kvTable(rows)));
      const nc=nearestCorners(c);
      if(nc.length) el.append(h('div',{class:'ents'},h('span',{},'nearest corners: '),...nc.map(q=>h('button',{class:'b sm',title:`x ${q.p.x.toFixed(3)}, y ${q.p.y.toFixed(3)}, z ${q.p.z.toFixed(3)} — select to edit`,onclick:ev=>{ ev.stopPropagation(); selectToken('P'+q.id); }},`P${q.id} · z ${q.p.z.toFixed(2)} · ${q.d.toFixed(2)} m away`))));
    }
    el.onclick=()=>focusConflict(i);
    root.append(el);
  });
  if(L.length>max) root.append(h('div',{class:'form'},btn(`Show ${Math.min(200,L.length-max)} more (${L.length-max} hidden)`,()=>{ S.interShow=max+200; renderSide(); })));
  return root;
}

// 3D markers (called from drawOverlay). Drawn without depth test so they show through walls and roofs.
function conflictMarkers(){
  const L=S.confList||[]; if(!L.length||S.showConfMarks===false) return null;
  const base=S.baseKeys||new Set(), pts=[], cur=[];
  const push=(arr,p,c)=>arr.push(p[0],p[1],p[2],0,0,1,c[0],c[1],c[2],0,0,0);
  L.forEach((c,i)=>{ if(!c.pt) return; const p=c.pt.map((v,k)=>v-D.org[k]);
    if(i===S.confIdx){ push(cur,p,[1,1,1]); } else push(pts,p,base.has(c.key)?[1,.6,.1]:[1,.12,.45]); });
  const c=S.confIdx!=null&&L[S.confIdx]&&L[S.confIdx].pt?L[S.confIdx]:null;
  return {pts,cur,curCol:c?(base.has(c.key)?[1,.6,.1]:[1,.12,.45]):null,curPt:c?c.pt.map((v,k)=>v-D.org[k]):null};
}
