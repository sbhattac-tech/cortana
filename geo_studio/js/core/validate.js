// ================================================================ validation (geo <-> famille <-> materiau consistency)
// every check carries sc = the module it belongs to: 'geo' (GEO Editor), 'mat' (Material Listing), 'prof' (Surface Profiles)
function validate(){
  const out=[], g=D.geo; let sc='mat';
  const mk=(lvl,t,d,extra)=>out.push(Object.assign({lvl,t,d,sc},extra||{}));
  const matChecks=()=>{ sc='mat';
    const mnames=[...D.mats.values()].map(m=>m.nom);
    for(const m of D.mats.values()){ for(const k of ['conductivite','capacite_thermique','masse_volumique']){ const v=num(m[k]); if(v===null||v<=0) mk('err',`Material ${m.nom}: ${k} = "${m[k]??''}" must be a positive number`,'',{mat:m.nom}); } }
    if(mnames.some((n,i)=>mnames.indexOf(n)!==i)) mk('err','Duplicate material names','');
    const unusedMat=[...D.mats.keys()].filter(m=>!matUsers(m).length); if(unusedMat.length&&D.fam.size) mk('info','Materials not used by any profile',unusedMat.join(', '));
  };
  if(!g||!M){ matChecks(); if(!out.some(o=>o.lvl==='err'||o.lvl==='warn')) mk('ok','materiau.xml is consistent',''); return out; }
  sc='prof';
  const gnames=g.groups.map(x=>x.name), dup=gnames.filter((n,i)=>gnames.indexOf(n)!==i);
  const missingFam=gnames.filter(n=>!D.fam.has(n)), unusedFam=[...D.fam.keys()].filter(n=>!gnames.includes(n));
  if(dup.length) mk('err','Duplicate group names',[...new Set(dup)].join(', '));
  for(const n of missingFam){ const gr=g.groups.find(x=>x.name===n); mk('err',`Group "${n}" has no famille in famille.xml`,'',{fix:{label:`Create famille "${n}"`,auto:true,fn:()=>D.fam.set(n,newFamille(n,gr.kind==='Volume'?'volume_air':'sol'))}}); }
  for(const n of unusedFam){ const f=D.fam.get(n); const kind=/^volume/.test(f.classe)?'Volume':'Surface';
    mk('err',`Famille "${n}" has no physical group in the .geo`,'',{fix:{label:`Create empty ${kind} group "${n}"`,auto:true,fn:()=>g.groups.push({kind,name:n,ids:[]})},fix2:{label:'Delete famille',fn:()=>D.fam.delete(n)}}); }
  for(const f of D.fam.values()){
    if(!f.classe) mk('err',`Famille "${f.name}" has no classe`,'');
    for(const k of ['albedo','transmittance','emissivite']) if(k in f.fields){ const v=num(f.fields[k]); if(v===null||v<0||v>1) mk('err',`${f.name}: ${k} = "${f.fields[k]}" is not a number in [0,1]`,''); }
    const pos=new Set();
    f.layers.forEach((l,i)=>{ if(!D.mats.has(l.materiau)) mk('err',`${f.name}: layer ${i+1} uses unknown material "${l.materiau}"`,'',{fam:f.name});
      const e=num(l.epaisseur); if(e===null||e<=0) mk('err',`${f.name}: layer ${i+1} thickness "${l.epaisseur}" must be > 0`,'');
      if(pos.has(l.position)) mk('warn',`${f.name}: duplicate layer position ${l.position}`,''); pos.add(l.position); });
  }
  matChecks();
  // geometry references
  sc='geo';
  let bad=[]; for(const [k,[a,b]] of g.L) if(!g.P.has(a)||!g.P.has(b)||a===b) bad.push(k); if(bad.length) mk('err',bad.length+' line(s) with missing or identical end points',bad.slice(0,20).join(', '));
  const badS=[...M.surfaces.values()].filter(s=>s.broken||s.missing); if(badS.length) mk('err',badS.length+' surface(s) with an unclosed / unchained / dangling boundary',badS.slice(0,20).map(s=>s.id).join(', '),{set:badS.map(s=>s.id)});
  const ghost=[]; for(const gr of g.groups) for(const id of gr.ids) if(!(gr.kind==='Surface'?g.S:g.V).has(id)) ghost.push(gr.name+':'+id);
  for(const [k,a] of g.SL) for(const i of a) if(!g.S.has(Math.abs(i))) ghost.push('SurfaceLoop'+k+':'+i);
  for(const [k,a] of g.V) for(const i of a) if(!g.SL.has(Math.abs(i))) ghost.push('Volume'+k+':'+i);
  if(ghost.length) mk('err',ghost.length+' reference(s) to missing surfaces/volumes',ghost.slice(0,15).join(', '),{fix:{label:'Remove dangling references',auto:true,fn:()=>removeDangling(g)}});
  { const base=S.baseKeys||new Set(), fresh=(S.confList||[]).filter(c=>!base.has(c.key)), pre=(S.confList||[]).filter(c=>base.has(c.key));
    const pack=list=>{ const e=conflictEntities(list); return {set:[...e.surfs],lns:[...e.lines],pts:[...e.pts]}; };
    if(fresh.length) mk('err',`${fresh.length} intersection(s): lines / surfaces / volumes touch or cross where they should not`,fresh.slice(0,6).map(c=>c.msg).join(' · ')+(fresh.length>6?' …':'')+' — click to select them',{...pack(fresh),inter:true});
    if(pre.length) mk('warn',`${pre.length} intersection(s) already present in the loaded file`,pre.slice(0,5).map(c=>c.msg).join(' · ')+(pre.length>5?' …':'')+' — these never block your edits; click to select them',{...pack(pre),inter:true}); }
  const mv=movedPoints(); if(mv.length){ const mx=mv.reduce((a,b)=>b.d>a.d?b:a); mk('info',`${mv.length} point(s) moved from the loaded file`,`largest: point ${mx.id} by ${mx.d.toFixed(3)} m (Δx ${fmtM(mx.dx)}, Δy ${fmtM(mx.dy)}, Δz ${fmtM(mx.dz)}) — click to select them`,{pts:mv.map(m=>m.id)}); }
  sc='prof';
  const un=[...M.surfaces.values()].filter(s=>!s.groups.length&&!s.empty); if(un.length) mk('warn',un.length+' surface(s) have no profile (not in any Physical Surface)',un.slice(0,30).map(s=>s.id).join(', '),{set:un.map(s=>s.id)});
  const multi=[...M.surfaces.values()].filter(s=>s.groups.length>1); if(multi.length) mk('warn',multi.length+' surface(s) in several Physical Surfaces',multi.slice(0,8).map(s=>s.id+' ['+s.groups.join('+')+']').join(', '),{set:multi.map(s=>s.id)});
  sc='geo';
  const np=[...M.surfaces.values()].filter(s=>s.dev>PLANAR_TOL); if(np.length) mk('err',np.length+' non-planar surface(s) — every Plane Surface must be flat',np.slice(0,15).map(s=>s.id+' ('+(s.dev*100).toFixed(1)+' cm)').join(', '),{set:np.map(s=>s.id),fix:{label:`Split ${np.length} surface(s) into planar pieces`,auto:true,fn:()=>autoSplit(np.map(s=>s.id),new Set(),null,true)},fix2:{label:`Flatten instead (projects the points onto the best-fit plane; shared points also move neighbours)`,fn:()=>flattenSurfaces(np.map(s=>s.id))}});
  const orphan=structuredClone(g), nOrph=purgeUnused(orphan); if(nOrph) mk('info',nOrph+' unused point/line/loop entities',null,{fix:{label:'Purge them',fn:()=>purgeUnused(g)}});
  const undef=[...new Set([...g.P.values()].filter(p=>p.cl!==''&&!isNum(p.cl)&&!g.vars.some(v=>v.name===p.cl)).map(p=>p.cl))]; if(undef.length) mk('err','Points use undefined characteristic-length variables',undef.join(', '));
  if(g.extras.length) mk('info',g.extras.length+' statement(s) not understood by this tool are preserved verbatim',g.extras.slice(0,3).map(s=>s.slice(0,50)).join(' | '));
  sc='all';
  if(!out.some(o=>o.lvl==='err'||o.lvl==='warn')) mk('ok','geo, famille.xml and materiau.xml are consistent','');
  return out;
}
function runFixes(auto){ let n=0; for(const c of validate()){ if(c.fix&&(!auto||c.fix.auto)){ c.fix.fn(); n++; } } return n; }
