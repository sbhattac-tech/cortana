// ================================================================ document state (shared by all three modules)
// D = the project files (geo + familles + materials). S = UI state. M = derived render model of D.geo.
const D = {geo:null, fam:new Map(), mats:new Map(), header:{fam:'',mat:''}, org:[0,0,0], names:{geo:'model.geo',fam:'famille.xml',mat:'materiau.xml'}};
let M = null;   // derived render model
const S = {
  module:'geo', tab:'model', tabOf:{geo:'model',prof:'list'}, filter:'surface', tool:null, toolA:null,
  hidden:new Set(), colorMode:'fam', selFam:null, selSurf:null, hoverFam:null, hoverSurf:null, hoverPoint:null, hoverLine:null,
  checkSet:null, clipZ:1e9, selPoints:new Set(), selLines:new Set(), selSurfs:new Set(),
  cam:{target:[0,0,0], dist:100, yaw:-0.8, pitch:0.6}, showEdges:true, undo:[], redo:[], dirty:false,
  keepPlanar:true, showGrid:true, surfAxis:'normal', ptAxis:'z', normalKey:false, blockInter:true, confList:[], baseKeys:new Set(), liveConf:null, activeGroup:null, editFam:null, editMat:null, sources:{}, checks:[], range:[0,1],
  propFilter:{q:'',mode:'all',page:0}, propNew:false, matQ:''
};
const CLASS_DEFAULTS = {
  sol:{fields:{albedo:'0.2',transmittance:'0',emissivite:'0.9'},layers:true},
  sol_veg:{fields:{albedo:'0.2',transmittance:'0',emissivite:'0.95',LAI:'3.1',epaisseur_feuillage:'0.5',coeff_extinction:'10',evaporation:'1'},layers:true},
  batiments:{fields:{albedo:'0.3',transmittance:'0',emissivite:'0.9'},layers:true},
  surface_arbre:{fields:{albedo:'0.25',transmittance:'0.75',emissivite:'0.9'}},
  volume_arbre:{fields:{LAD:'1'}}, volume_air:{fields:{}}, sat_sym:{fields:{}}, sat_inlet:{fields:{}}, sat_wall:{fields:{}}
};
const PLANAR_TOL = 0.001;   // metres: max distance of any vertex from the surface plane
const ask = msg => window.confirm(msg);
const edit = () => S.module==='geo';      // geometry editing (module 1)
const profMode = () => S.module==='prof'; // surface profiles (module 3)
const toast = msg => { const el=$('#toast'); el.textContent=msg; clearTimeout(toast.t); toast.t=setTimeout(()=>{ el.textContent=''; },4500); };

// ================================================================ undo / redo (whole-document snapshots)
const snap = () => structuredClone({geo:D.geo,fam:D.fam,mats:D.mats,conf:S.confList||[]});
function checkpoint(){ S.undo.push(snap()); if(S.undo.length>80) S.undo.shift(); S.redo.length=0; S.dirty=true; }
// ---- displacement of points relative to the file as loaded
const fmtM = v => (v>=0?'+':'−')+Math.abs(v).toFixed(3);
function disp(id){ const o=D.orig&&D.orig.get(id), p=D.geo.P.get(id); if(!o||!p) return null; const dx=p.x-o.x,dy=p.y-o.y,dz=p.z-o.z; return {dx,dy,dz,d:Math.hypot(dx,dy,dz),h:Math.hypot(dx,dy)}; }
function movedPoints(){ const r=[]; for(const id of D.geo.P.keys()){ const d=disp(id); if(d&&d.d>1e-6) r.push({id,...d}); } return r; }
function resetPoints(ids){
  ids=ids.filter(i=>D.orig.has(i)&&D.geo.P.has(i)); if(!ids.length) return;
  const sids=surfacesOfPoints(ids), planes=planesOf(sids); checkpoint();
  for(const id of ids){ const o=D.orig.get(id), p=D.geo.P.get(id); p.x=o.x; p.y=o.y; p.z=o.z; }
  refreshSurfaces(sids); const rep=autoSplit(sids,new Set(ids),planes); reportSplit(rep); edited(rep.length?{model:true}:{surfs:sids}); toast(ids.length+' point(s) reset to their loaded position');
}
function restore(s){
  D.geo=s.geo; D.fam=s.fam; D.mats=s.mats; S.confList=s.conf||[];
  if(S.editMat&&!D.mats.has(S.editMat)) S.editMat=null;
  if(!D.geo){ M=null; edited({noGuard:true}); return; }
  M=buildModel(D.geo,D.org);
  for(const k of ['selPoints','selLines']) S[k]=new Set([...S[k]].filter(i=>k==='selPoints'?D.geo.P.has(i):D.geo.L.has(i)));
  S.selSurfs=new Set([...S.selSurfs].filter(i=>M.surfaces.has(i)));
  if(S.selSurf!=null&&!M.surfaces.has(S.selSurf)) S.selSurf=null;
  if(S.selFam&&!famOrGroup(S.selFam)) S.selFam=null;
  if(S.editFam&&!D.fam.has(S.editFam)) S.editFam=null; if(S.editMat&&!D.mats.has(S.editMat)) S.editMat=null;
  edited({model:true,noGuard:true});
}
function undo(){ if(!S.undo.length) return; S.redo.push(snap()); restore(S.undo.pop()); }
function redo(){ if(!S.redo.length) return; S.undo.push(snap()); restore(S.redo.pop()); }
const famOrGroup = n => D.fam.has(n) || (D.geo&&D.geo.groups.some(g=>g.name===n));

// ================================================================ cascade deletes (operate on a geo object)
function loopsUsed(g){ const s=new Set(); for(const l of g.S.values()) for(const x of l) s.add(Math.abs(x)); return s; }
function delSurfaces(g, ids){
  ids=new Set(ids); const loops=[]; for(const sid of ids){ loops.push(...(g.S.get(sid)||[])); g.S.delete(sid); }
  const used=loopsUsed(g); for(const l of loops) if(!used.has(Math.abs(l))) g.LL.delete(Math.abs(l));
  for(const gr of g.groups) if(gr.kind==='Surface') gr.ids=gr.ids.filter(i=>!ids.has(i));
  const emptied=[]; for(const [k,a] of g.SL){ const n=a.filter(i=>!ids.has(Math.abs(i))); if(n.length!==a.length) g.SL.set(k,n); if(!n.length) emptied.push(k); }
  if(emptied.length){ const vs=[...g.V].filter(([v,ls])=>ls.some(l=>emptied.includes(Math.abs(l)))).map(([v])=>v); delVolumes(g,vs); for(const k of emptied) g.SL.delete(k); }
}
function delVolumes(g, ids){
  ids=new Set(ids); const sls=[]; for(const v of ids){ sls.push(...(g.V.get(v)||[])); g.V.delete(v); }
  for(const gr of g.groups) if(gr.kind==='Volume') gr.ids=gr.ids.filter(i=>!ids.has(i));
  const used=new Set([...g.V.values()].flat().map(Math.abs)); for(const s of sls) if(!used.has(Math.abs(s))) g.SL.delete(Math.abs(s));
}
function delLines(g, ids){
  ids=new Set(ids); const loops=new Set([...g.LL].filter(([k,a])=>a.some(x=>ids.has(Math.abs(x)))).map(([k])=>k));
  const surfs=[...g.S].filter(([s,ls])=>ls.some(l=>loops.has(Math.abs(l)))).map(([s])=>s);
  delSurfaces(g,surfs); for(const l of loops) g.LL.delete(l); for(const id of ids) g.L.delete(id);
}
function delPoints(g, ids){
  ids=new Set(ids); delLines(g,[...g.L].filter(([k,[a,b]])=>ids.has(a)||ids.has(b)).map(([k])=>k));
  for(const id of ids){ g.P.delete(id); g.cl.delete(id); }
}
const counts = g => ({points:g.P.size,lines:g.L.size,surfaces:g.S.size,volumes:g.V.size});
function previewDelete(fn){ const c=structuredClone(D.geo); const b=counts(c); fn(c); const a=counts(c); return {points:b.points-a.points,lines:b.lines-a.lines,surfaces:b.surfaces-a.surfaces,volumes:b.volumes-a.volumes}; }
const sumTxt = r => Object.entries(r).filter(([k,v])=>v).map(([k,v])=>v+' '+k).join(', ');
function removeDangling(g){
  let n=0; const keep=(a,fn)=>a.filter(x=>{ if(fn(x)) return true; n++; return false; });
  for(const gr of g.groups) gr.ids=keep(gr.ids, gr.kind==='Surface'? i=>g.S.has(i) : i=>g.V.has(i));
  for(const [k,a] of g.SL) g.SL.set(k, keep(a,i=>g.S.has(Math.abs(i))));
  for(const [k,a] of g.V) g.V.set(k, keep(a,i=>g.SL.has(Math.abs(i))));
  for(const id of [...g.cl.keys()]) if(!g.P.has(id)){ g.cl.delete(id); n++; }
  return n;
}
function purgeUnused(g){
  let n=0; const lu=new Set([...g.LL.values()].flat().map(Math.abs));
  for(const id of [...g.L.keys()]) if(!lu.has(id)){ g.L.delete(id); n++; }
  const pu=new Set([...g.L.values()].flat()); for(const id of [...g.P.keys()]) if(!pu.has(id)){ g.P.delete(id); g.cl.delete(id); n++; }
  const su=loopsUsed(g); for(const id of [...g.LL.keys()]) if(!su.has(id)){ g.LL.delete(id); n++; }
  const vu=new Set([...g.V.values()].flat().map(Math.abs)); for(const id of [...g.SL.keys()]) if(!vu.has(id)){ g.SL.delete(id); n++; }
  return n;
}
