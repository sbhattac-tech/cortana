// ================================================================ GEO Editor — geometry operations (points, lines, surfaces, volumes)
// ================================================================ geometry edits
const P3 = id => { const p=D.geo.P.get(id); return p?[p.x,p.y,p.z]:null; };
function addPoint(x,y,z){
  const g=D.geo, id=nextId(g.P), v=g.vars[0]; g.P.set(id,{x,y,z,cl:v?v.name:''}); return id;
}
function addLine(a,b){
  const g=D.geo; if(a===b) return null;
  for(const [k,[p,q]] of g.L) if((p===a&&q===b)||(p===b&&q===a)) return k;
  const id=nextId(g.L); g.L.set(id,[a,b]); return id;
}
// split selected lines into closed rings (outer first). Returns {loop:[signed ids]} or {error}
function ringsFromLines(lids){
  const g=D.geo; lids=[...new Set(lids)]; const adj=new Map();
  for(const id of lids){ const ln=g.L.get(id); if(!ln) return {error:'Line '+id+' does not exist'}; const [a,b]=ln;
    for(const [p,e] of [[a,{id,to:b,sign:1}],[b,{id,to:a,sign:-1}]]){ if(!adj.has(p)) adj.set(p,[]); adj.get(p).push(e); } }
  for(const [p,arr] of adj) if(arr.length!==2) return {error:`Point ${p} touches ${arr.length} of the selected lines — every point of a closed ring needs exactly 2`};
  const used=new Set(), rings=[];
  for(const id of lids){
    if(used.has(id)) continue; const [a,b]=g.L.get(id), ring=[]; let e={id,to:b,sign:1}; const start=a;
    for(let guard=0; guard<lids.length+2; guard++){ used.add(e.id); ring.push(e.sign*e.id); if(e.to===start) break;
      const nx=adj.get(e.to).find(x=>x.id!==e.id); if(!nx||used.has(nx.id)) break; e=nx; }
    rings.push(ring);
  }
  const ptsOf=ring=>ring.map(s=>{const [a,b]=g.L.get(Math.abs(s)); return P3(s>0?a:b);});
  for(const r of rings){ if(r.length<3) return {error:'A ring needs at least 3 lines'};
    const first=g.L.get(Math.abs(r[0])), last=g.L.get(Math.abs(r[r.length-1])); const s0=r[0]>0?first[0]:first[1], eN=r[r.length-1]>0?last[1]:last[0]; if(s0!==eN) return {error:'Selected lines do not close into a ring'}; }
  const nws=rings.map(r=>newell(ptsOf(r))), mags=nws.map(w=>Math.hypot(...w)); const oi=mags.indexOf(Math.max(...mags));
  if(!mags[oi]) return {error:'Degenerate ring (zero area)'};
  const n=nws[oi].map(c=>c/mags[oi]), o=ptsOf(rings[oi])[0]; let dev=0;
  for(const r of rings) for(const p of ptsOf(r)) dev=Math.max(dev,Math.abs((p[0]-o[0])*n[0]+(p[1]-o[1])*n[1]+(p[2]-o[2])*n[2]));
  const warn = dev>PLANAR_TOL? `These lines are not planar (max deviation ${(dev*100).toFixed(1)} cm). A Plane Surface must be flat — move the points onto one plane first.`:null;
  return {loop:[...rings[oi], ...rings.filter((_,i)=>i!==oi).flat()], nRings:rings.length, warn};
}
function makeSurfaceFromLines(lids){
  const r=ringsFromLines(lids); if(r.error){ alert(r.error); return; }
  if(r.warn){ alert(r.warn); return; }
  checkpoint(); const g=D.geo, lid=nextId(g.LL), sid=nextId(g.S); g.LL.set(lid,r.loop); g.S.set(sid,[lid]);
  const ag=S.activeGroup&&g.groups.find(x=>x.name===S.activeGroup&&x.kind==='Surface'); if(ag) ag.ids=uniqSorted([...ag.ids,sid]);
  S.selSurfs=new Set([sid]); S.selSurf=sid; S.selLines.clear(); edited({surfs:[sid]}); toast(`Surface ${sid} created`+(ag?` in ${ag.name}`:' (not in any group yet)'));
}
function setSurfaceBoundary(sid, lids){
  const r=ringsFromLines(lids); if(r.error){ alert(r.error); return; }
  if(r.warn){ alert(r.warn); return; }
  checkpoint(); const g=D.geo, old=g.S.get(sid)||[], lid=nextId(g.LL); g.LL.set(lid,r.loop); g.S.set(sid,[lid]);
  const used=loopsUsed(g); for(const l of old) if(!used.has(Math.abs(l))) g.LL.delete(Math.abs(l));
  edited({surfs:[sid]}); toast('Boundary of surface '+sid+' replaced');
}
function deleteEntities(kind, ids){
  ids=[...ids]; if(!ids.length) return;
  const fn = kind==='point'? g=>delPoints(g,ids) : kind==='line'? g=>delLines(g,ids) : kind==='surface'? g=>delSurfaces(g,ids) : g=>delVolumes(g,ids);
  const pv=previewDelete(fn), extra=Object.assign({},pv);
  if((kind!=='surface'||pv.surfaces>ids.length||pv.volumes)&&!ask(`Delete ${ids.length} ${kind}(s)?\nThis removes: ${sumTxt(pv)||'nothing else'}.`)) return;
  checkpoint(); fn(D.geo);
  S.selPoints=new Set([...S.selPoints].filter(i=>D.geo.P.has(i))); S.selLines=new Set([...S.selLines].filter(i=>D.geo.L.has(i)));
  S.selSurfs=new Set([...S.selSurfs].filter(i=>D.geo.S.has(i))); if(!D.geo.S.has(S.selSurf)) S.selSurf=null;
  M=buildModel(D.geo,D.org); edited({model:true}); toast('Deleted: '+sumTxt(pv));
}
function flattenSurfaces(sids){
  for(const sid of sids){ const s=M.surfaces.get(sid); if(!s) continue; const n=s.normal, c=s.centroid;
    for(const v of new Set(s.verts)){ const p=D.geo.P.get(v); if(!p) continue; const d=(p.x-D.org[0]-c[0])*n[0]+(p.y-D.org[1]-c[1])*n[1]+(p.z-D.org[2]-c[2])*n[2];
      p.x-=d*n[0]; p.y-=d*n[1]; p.z-=d*n[2]; } }
}
function flattenSelected(sids){
  sids=[...sids]; const pts=new Set(); for(const sid of sids){ const s=M.surfaces.get(sid); if(s) s.verts.forEach(v=>pts.add(v)); }
  const others=new Set(); for(const v of pts) for(const o of (M.pointSurfs.get(v)||[])) if(!sids.includes(o)) others.add(o);
  if(!ask(`Project ${pts.size} point(s) onto the best-fit plane of ${sids.length} surface(s)?`+(others.size?`\nThis also moves ${others.size} neighbouring surface(s) that share those points.`:''))) return;
  checkpoint(); flattenSurfaces(sids); edited({model:true});
}
function makeVolume(sids, groupName){
  sids=[...sids]; if(sids.length<4){ alert('A volume needs at least 4 bounding surfaces.'); return; }
  const g=D.geo; checkpoint(); const sl=nextId(g.SL), v=nextId(g.V); g.SL.set(sl,uniqSorted(sids)); g.V.set(v,[sl]);
  const vg=g.groups.find(x=>x.name===groupName&&x.kind==='Volume'); if(vg) vg.ids=uniqSorted([...vg.ids,v]);
  edited({}); toast(`Volume ${v} created`+(vg?` in ${vg.name}`:' (not in any physical volume yet)'));
}
function setVolumeSurfaces(v, sids){ const g=D.geo, ls=g.V.get(v); if(!ls) return; checkpoint(); const sl=Math.abs(ls[0]); g.SL.set(sl,uniqSorted(sids.filter(i=>g.S.has(i)))); edited({}); }
function removeIsolated(){ const c=structuredClone(D.geo), n=purgeUnused(c); if(!n){ toast('Nothing to purge'); return; }
  if(!ask(`Remove ${n} unused entities (lines/points/loops not used by any surface)?`)) return; checkpoint(); purgeUnused(D.geo); edited({model:true}); }

// ================================================================ characteristic length
function resolveCl(p){ if(!p||p.cl==='') return null; if(isNum(p.cl)) return Number(p.cl); const v=D.geo.vars.find(x=>x.name===p.cl); return v&&isNum(v.value)?Number(v.value):null; }
const effCL = id => { const g=D.geo; return g.cl.has(id)? g.cl.get(id) : resolveCl(g.P.get(id)); };
function setCL(pids,val){ const g=D.geo; if(!(val>0)){ alert('Characteristic length must be a positive number'); return; } checkpoint(); for(const id of pids) if(g.P.has(id)) g.cl.set(id,val); edited({}); toast(`Characteristic length ${val} set on ${pids.length} point(s)`); }
function clearCL(pids){ checkpoint(); for(const id of pids) D.geo.cl.delete(id); edited({}); }
function pointsOfSurfaces(sids){ const s=new Set(); for(const id of sids){ const sf=M.surfaces.get(id); if(sf) for(const v of sf.verts) s.add(v); } return [...s]; }
function setVar(name,val){ const v=D.geo.vars.find(x=>x.name===name); if(!v) return; checkpoint(); v.value=val.trim(); edited({}); }
function addVar(name,val){ if(!/^[A-Za-z_]\w*$/.test(name)){ alert('Invalid variable name'); return; } if(D.geo.vars.some(v=>v.name===name)){ alert('Variable exists'); return; } checkpoint(); D.geo.vars.push({name,value:val.trim()||'1'}); edited({}); }
function delVar(name){ const use=[...D.geo.P.values()].filter(p=>p.cl===name).length; if(use){ alert(`"${name}" is used by ${use} point(s) as their 4th argument. Re-assign them first.`); return; } checkpoint(); D.geo.vars=D.geo.vars.filter(v=>v.name!==name); edited({}); }
function setPointParam(pids,val){ checkpoint(); for(const id of pids){ const p=D.geo.P.get(id); if(p) p.cl=val; } edited({}); }

// ================================================================ keep every surface planar: split at the moved point(s)
const lp = id => { const p=D.geo.P.get(id); return [p.x-D.org[0],p.y-D.org[1],p.z-D.org[2]]; };
const startPt = sl => { const ln=D.geo.L.get(Math.abs(sl)); return sl>0?ln[0]:ln[1]; };
const dot3 = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const subv = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
// signed id for travelling a->b along an existing line, creating the line when needed
function lineSigned(a,b,created){
  const g=D.geo; for(const [k,[p,q]] of g.L){ if(p===a&&q===b) return k; if(p===b&&q===a) return -k; }
  const id=nextId(g.L); g.L.set(id,[a,b]); created.push(id); return id;
}
function basis2(n){ const ax=Math.abs(n[0])>Math.abs(n[1])&&Math.abs(n[0])>Math.abs(n[2])?0:(Math.abs(n[1])>Math.abs(n[2])?1:2); const [u,v]=ax===0?[1,2]:ax===1?[2,0]:[0,1]; return p=>[p[u],p[v]]; }
function fitPlane(P){ const nw=newell(P), l=Math.hypot(...nw)||1, n=nw.map(x=>x/l), c=P.reduce((a,p)=>a.map((x,i)=>x+p[i]/P.length),[0,0,0]); return {n,c}; }
function fitDev(P){ const {n,c}=fitPlane(P); return Math.max(...P.map(p=>Math.abs(dot3(subv(p,c),n)))); }
const crossQ=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const crossesQ=(a,b,c,d)=>{const o1=crossQ(a,b,c),o2=crossQ(a,b,d),o3=crossQ(c,d,a),o4=crossQ(c,d,b);return ((o1>0&&o2<0)||(o1<0&&o2>0))&&((o3>0&&o4<0)||(o3<0&&o4>0));};
const pipQ=(g,poly)=>{let ins=false;for(let k=0,l=poly.length-1;k<poly.length;l=k++){const s=poly[k],e=poly[l];if((s[1]>g[1])!==(e[1]>g[1])&&g[0]<(e[0]-s[0])*(g[1]-s[1])/(e[1]-s[1])+s[0]) ins=!ins;} return ins;};

// ring = signed line ids. Pushes planar rings to `out`; returns false when it cannot.
function splitRing(ring, dirty, ref, f2, holes, out, created){
  const n=ring.length, ids=ring.map(startPt), P=ids.map(lp);
  if(n<=3||fitDev(P)<=PLANAR_TOL){ out.push(ring); return true; }
  const q=P.map(f2); let a2=0; for(let i=0;i<n;i++){ const a=q[i],b=q[(i+1)%n]; a2+=a[0]*b[1]-b[0]*a[1]; } const sg=a2>=0?1:-1;
  // the vertex to isolate: the moved point that left the plane, else the outlier of the polygon
  let m=-1,best=PLANAR_TOL;
  if(ref) for(let i=0;i<n;i++){ if(!dirty.has(ids[i])) continue; const dv=Math.abs(dot3(subv(P[i],ref.c),ref.n)); if(dv>best){best=dv;m=i;} }
  if(m<0){ best=-1; for(let i=0;i<n;i++){ const f=fitPlane(P.filter((_,k)=>k!==i)); const dv=Math.abs(dot3(subv(P[i],f.c),f.n)); if(dv>best){best=dv;m=i;} } }
  const hq=holes.map(h=>h.map(e=>f2(lp(startPt(e)))));
  const ok=(i,j)=>{ const a=q[i],b=q[j];
    for(let k=0;k<n;k++){ const k2=(k+1)%n; if(k===i||k===j||k2===i||k2===j) continue; if(crossesQ(a,b,q[k],q[k2])) return false; }
    for(const h of hq) for(let k=0;k<h.length;k++) if(crossesQ(a,b,h[k],h[(k+1)%h.length])) return false;
    const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2]; if(!pipQ(mid,q)) return false; if(hq.some(h=>pipQ(mid,h))) return false; return true; };
  const pm=(m+n-1)%n, nm=(m+1)%n;
  // 1) cut the corner: triangle (prev, m, next) + the rest
  if(crossQ(q[pm],q[m],q[nm])*sg>0 && ok(pm,nm)){
    const T=[q[pm],q[m],q[nm]], inT=p=>crossQ(T[0],T[1],p)*sg>=0&&crossQ(T[1],T[2],p)*sg>=0&&crossQ(T[2],T[0],p)*sg>=0;
    if(!hq.some(h=>h.some(inT))){
      const c=lineSigned(ids[pm],ids[nm],created), rem=[]; for(let t=0;t<n-2;t++) rem.push(ring[(nm+t)%n]); rem.push(c);
      out.push([ring[pm],ring[m],-c]); return splitRing(rem,dirty,ref,f2,holes,out,created);
    } }
  // 2) chord from the moved vertex to the nearest visible vertex (hole-free polygons)
  {
    // nearest along the ring first: this peels the smallest triangles off the moved vertex until its corner can be cut
    const rd=j=>Math.min((j-m+n)%n,(m-j+n)%n), dist=j=>Math.hypot(q[m][0]-q[j][0],q[m][1]-q[j][1]);
    const cand=[...Array(n).keys()].filter(j=>j!==m&&j!==pm&&j!==nm).sort((x,y)=>rd(x)-rd(y)||dist(x)-dist(y));
    for(const j of cand) if(ok(m,j)){
      const A=[],B=[]; for(let t=m;t!==j;t=(t+1)%n) A.push(ring[t]); A.push(lineSigned(ids[j],ids[m],created));
      for(let t=j;t!==m;t=(t+1)%n) B.push(ring[t]); B.push(lineSigned(ids[m],ids[j],created));
      return splitRing(A,dirty,ref,f2,holes,out,created)&&splitRing(B,dirty,ref,f2,holes,out,created);
    } }
  return false;
}
// fallback (moved vertex on a hole ring, or no clean cut): triangulate, keep every triangle touching a moved vertex as its own
// surface and merge all the other triangles back into the largest possible planar regions
function fallbackSplit(s, dirty, f2, created){
  const V=s.verts, tris=[]; for(let i=0;i<s.tris.length;i+=3) tris.push([V[s.tris[i]],V[s.tris[i+1]],V[s.tris[i+2]]]);
  if(!tris.length) return null;
  const isDirty=t=>t.some(v=>dirty.has(v)), pieces=[];
  const clean=tris.filter(t=>!isDirty(t)), bad=tris.filter(isDirty);
  const allTriangles=()=>tris.map(([a,b,c])=>({ring:[lineSigned(a,b,created),lineSigned(b,c,created),lineSigned(c,a,created)],holes:[]}));
  if(!bad.length) return allTriangles();
  for(const [a,b,c] of bad) pieces.push({ring:[lineSigned(a,b,created),lineSigned(b,c,created),lineSigned(c,a,created)],holes:[]});
  // boundary of the clean region = directed edges whose reverse is not present
  const have=new Set(), out=new Map();
  for(const [a,b,c] of clean) for(const [x,y] of [[a,b],[b,c],[c,a]]) have.add(x+'>'+y);
  for(const [a,b,c] of clean) for(const [x,y] of [[a,b],[b,c],[c,a]]) if(!have.has(y+'>'+x)){ if(!out.has(x)) out.set(x,[]); out.get(x).push(y); }
  const rings=[];
  for(const [start] of out){
    while(out.get(start)&&out.get(start).length){
      const ring=[start]; let cur=start, guard=0;
      for(;;){ const nx=out.get(cur); if(!nx||!nx.length||guard++>100000) break; const to=nx.shift(); if(to===start){ break; } ring.push(to); cur=to; }
      if(ring.length>=3) rings.push(ring);
    }
  }
  const areaOf=ids=>{ const q=ids.map(i=>f2(lp(i))); let a=0; for(let i=0;i<q.length;i++){ const p=q[i],r=q[(i+1)%q.length]; a+=p[0]*r[1]-r[0]*p[1]; } return a/2; };
  const outers=rings.filter(r=>areaOf(r)>0), holes=rings.filter(r=>areaOf(r)<0);
  const toRing=ids=>ids.map((v,i)=>lineSigned(v,ids[(i+1)%ids.length],created));
  const reg=outers.map(r=>({ids:r,holes:[]}));
  for(const h of holes){ const p0=f2(lp(h[0])); let bi=-1; reg.forEach((g,i)=>{ if(pipQ(p0,g.ids.map(v=>f2(lp(v))))&&(bi<0||areaOf(g.ids)<areaOf(reg[bi].ids))) bi=i; }); if(bi>=0) reg[bi].holes.push(h); }
  for(const g of reg){ if(fitDev(g.ids.map(lp))>PLANAR_TOL) return allTriangles(); pieces.push({ring:toRing(g.ids),holes:g.holes.map(toRing)}); }
  return pieces;
}
// split one surface into planar ones. Returns ids of the NEW surfaces (the original id keeps the biggest piece) or null.
function splitOneSurface(sid, dirty, ref){
  const g=D.geo, s=M.surfaces.get(sid); if(!s||!g.S.has(sid)) return null;
  const entries=[]; for(const l of g.S.get(sid)) entries.push(...(g.LL.get(Math.abs(l))||[]));
  if(entries.length!==s.P.length||s.broken||s.missing) return null;
  const rings=s.rings.map(r=>r.map(i=>entries[i])), outer=s.outer, n0=ref?ref.n:s.normal, f2=basis2(n0), created=[];
  const holes=rings.filter((_,i)=>i!==outer);
  let list=[], flat=[];
  let good=splitRing(rings[outer],dirty,ref,f2,holes,flat,created);
  if(good){
    const pq=flat.map(r=>r.map(e=>f2(lp(startPt(e))))), area=flat.map(r=>Math.hypot(...newell(r.map(e=>lp(startPt(e)))))/2);
    list=flat.map(r=>({ring:r,holes:[]}));
    for(const h of holes){ const p0=f2(lp(startPt(h[0]))); let bi=-1; pq.forEach((poly,i)=>{ if(pipQ(p0,poly)&&(bi<0||area[i]<area[bi])) bi=i; }); if(bi<0) bi=area.indexOf(Math.max(...area)); list[bi].holes.push(h); }
    // every piece must be planar TOGETHER with the holes it carries (a moved vertex may sit on a hole ring)
    good=list.every(p=>fitDev([...p.ring,...p.holes.flat()].map(e=>lp(startPt(e))))<=PLANAR_TOL);
  }
  S.lastSplitFallback=!good;
  if(!good){
    for(const id of created) g.L.delete(id); created.length=0;
    const all=[...new Set(s.verts)], dset=new Set([...dirty].filter(v=>all.includes(v)));
    if(ref) for(const v of [...dset]) if(Math.abs(dot3(subv(lp(v),ref.c),ref.n))<=PLANAR_TOL) dset.delete(v);
    if(!dset.size){ // no known moved vertex: isolate the outlier of the surface
      let bv=all[0],bd=-1; for(const v of all){ const f=fitPlane(all.filter(x=>x!==v).map(lp)); const d=Math.abs(dot3(subv(lp(v),f.c),f.n)); if(d>bd){bd=d;bv=v;} } dset.add(bv); }
    list=fallbackSplit(s,dset,f2,created); if(!list) return null;
  }
  const area=list.map(p=>Math.hypot(...newell(p.ring.map(e=>lp(startPt(e)))))/2);
  const keep=area.indexOf(Math.max(...area)), loops0=g.S.get(sid).map(Math.abs);
  const sgroups=g.groups.filter(x=>x.kind==='Surface'&&x.ids.includes(sid)), sls=[...g.SL].filter(([k,a])=>a.some(x=>Math.abs(x)===sid));
  const newIds=[];
  list.forEach((p,i)=>{ const loop=[...p.ring,...p.holes.flat()];
    if(i===keep){ for(const extra of loops0.slice(1)) g.LL.delete(extra); g.LL.set(loops0[0],loop); g.S.set(sid,[loops0[0]]); }
    else { const lid=nextId(g.LL); g.LL.set(lid,loop); const nid=nextId(g.S); g.S.set(nid,[lid]); newIds.push(nid);
      for(const gr of sgroups) gr.ids=uniqSorted([...gr.ids,nid]); for(const [k] of sls) g.SL.set(k,[...g.SL.get(k),nid]); } });
  return newIds;
}
const planesOf = sids => { const m=new Map(); for(const sid of sids){ const s=M.surfaces.get(sid); if(s&&!s.empty&&!m.has(sid)) m.set(sid,{n:s.normal.slice(),c:s.centroid.slice()}); } return m; };
const surfacesOfPoints = pids => [...new Set([...pids].flatMap(p=>M.pointSurfs.get(p)||[]))];
const capturePlanes = pids => planesOf(surfacesOfPoints(pids));
function autoSplit(sids, dirty, planes, force){
  if(!force&&!S.keepPlanar) return [];
  const rep=[];
  for(const sid of new Set(sids)){ const s=M.surfaces.get(sid); if(!s||s.empty||s.dev<=PLANAR_TOL) continue;
    const nw=splitOneSurface(sid,dirty,planes&&planes.get(sid)); if(nw) rep.push({sid,newIds:nw}); }
  if(rep.length) M=buildModel(D.geo,D.org);
  return rep;
}
function reportSplit(rep){
  if(!rep.length) return; const all=rep.flatMap(r=>[r.sid,...r.newIds]); S.selSurfs=new Set(all); S.selSurf=all[0];
  toast(`Kept planar: ${rep.map(r=>`#${r.sid} → ${[r.sid,...r.newIds].map(i=>'#'+i).join(' + ')}`).slice(0,3).join(' ; ')}${rep.length>3?' …':''}`);
}
// generic: change coordinates of several points at once, keep surfaces planar, one undo step
function applyPointMoves(ids, mutate, msg){
  ids=ids.filter(i=>D.geo.P.has(i)); if(!ids.length) return;
  const sids=surfacesOfPoints(ids), planes=planesOf(sids); checkpoint(); mutate(ids);
  refreshSurfaces(sids); const rep=autoSplit(sids,new Set(ids),planes); reportSplit(rep); edited(rep.length?{model:true}:{surfs:sids});
  if(msg&&!rep.length) toast(msg);
}
const pointsOfLines = ids => [...new Set([...ids].flatMap(i=>D.geo.L.get(i)||[]))];
function movePointsBy(ids,dx,dy,dz){
  if(![dx,dy,dz].every(Number.isFinite)||(!dx&&!dy&&!dz)){ toast('Enter a non-zero offset in x, y and/or z'); return; }
  applyPointMoves(ids,list=>{ for(const id of list){ const p=D.geo.P.get(id); p.x+=dx; p.y+=dy; p.z+=dz; } },`Moved ${ids.length} point(s): ${humanMove(dx,dy,dz)}`);
}
function setPointsAxis(ids,axis,value){
  if(!Number.isFinite(value)){ toast('Enter a number'); return; }
  applyPointMoves(ids,list=>{ for(const id of list) D.geo.P.get(id)[axis]=value; },`${axis} set to ${value} on ${ids.length} point(s)`);
}
// edit one coordinate of a point (typed in the inspector) and keep surfaces planar
function movePointCoord(id,k,v){
  if(!isNum(v)){ toast('Not a number'); renderInspector(); return; }
  const sids=surfacesOfPoints([id]), planes=planesOf(sids); checkpoint(); D.geo.P.get(id)[k]=Number(v);
  refreshSurfaces(sids); const rep=autoSplit(sids,new Set([id]),planes); reportSplit(rep); edited(rep.length?{model:true}:{surfs:sids});
}

// ================================================================ no-intersection guard
// S.confList  = conflicts that exist in the current model;  S.baseKeys = those already in the file as loaded (they never block edits)
const confKeySet = () => new Set((S.confList||[]).map(c=>c.key));
function computeAllConflicts(){ S.confList=findConflicts(D.geo,D.org,M,null); }
// which entities differ between the state before an edit (prev) and now?
function geoDiff(prev,cur){
  const pts=new Set(), lines=new Set(), surfs=new Set(), vols=new Set(), rem=new Set();
  const same=(a,b)=>a&&b&&a.length===b.length&&a.every((x,i)=>x===b[i]);
  for(const [id,p] of cur.P){ const o=prev.P.get(id); if(!o||o.x!==p.x||o.y!==p.y||o.z!==p.z) pts.add(id); }
  for(const id of prev.P.keys()) if(!cur.P.has(id)) rem.add('P'+id);
  for(const [id,l] of cur.L){ const o=prev.L.get(id); if(!o||o[0]!==l[0]||o[1]!==l[1]||pts.has(l[0])||pts.has(l[1])) lines.add(id); }
  for(const id of prev.L.keys()) if(!cur.L.has(id)) rem.add('L'+id);
  for(const [id,ls] of cur.S){ const o=prev.S.get(id); let ch=!o||!same(o,ls); if(!ch) for(const l of ls) if(!same(prev.LL.get(Math.abs(l)),cur.LL.get(Math.abs(l)))){ ch=true; break; } if(ch) surfs.add(id); }
  for(const id of prev.S.keys()) if(!cur.S.has(id)) rem.add('S'+id);
  for(const s of M.surfaces.values()){ if(surfs.has(s.id)) continue; if(s.verts.some(v=>pts.has(v))||s.lines.some(l=>lines.has(l))) surfs.add(s.id); }
  for(const [id,ls] of cur.V){ const o=prev.V.get(id); if(!o||!same(o,ls)) vols.add(id); }
  for(const [id,a] of cur.SL){ const o=prev.SL.get(id); if(!o||!same(o,a)) for(const [v,ls] of cur.V) if(ls.some(x=>Math.abs(x)===id)) vols.add(v); }
  for(const sid of surfs){ const s=M.surfaces.get(sid); if(s) for(const v of s.vols) vols.add(v.vol); }
  for(const id of [...rem]) if(id[0]==='V') rem.add(id);
  return {pts,lines,surfs,vols,rem};
}
function guardEdit(prev){
  const d=geoDiff(prev,D.geo);
  if(!d.pts.size&&!d.lines.size&&!d.surfs.size&&!d.vols.size&&!d.rem.size) return {ok:true};
  const found=(d.pts.size||d.lines.size||d.surfs.size||d.vols.size)? findConflicts(D.geo,D.org,M,{lines:d.lines,surfs:d.surfs,points:d.pts,vols:d.vols}) : [];
  const old=confKeySet(), fresh=found.filter(c=>!old.has(c.key));
  if(fresh.length&&S.blockInter) return {ok:false,fresh};
  const aff=new Set([...[...d.pts].map(i=>'P'+i),...[...d.lines].map(i=>'L'+i),...[...d.surfs].map(i=>'S'+i),...[...d.vols].map(i=>'V'+i),...d.rem]);
  S.confList=[...(S.confList||[]).filter(c=>!c.tokens.some(t=>aff.has(t))),...found];
  return {ok:true};
}
// entities (existing in the current model) named by a list of conflicts
function conflictEntities(list){
  const surfs=new Set(), lines=new Set(), pts=new Set();
  for(const c of list) for(const t of c.tokens){ const id=+t.slice(1);
    if(t[0]==='S'&&M.surfaces.has(id)) surfs.add(id); else if(t[0]==='L'&&D.geo.L.has(id)) lines.add(id); else if(t[0]==='P'&&D.geo.P.has(id)) pts.add(id);
    else if(t[0]==='V') for(const s of (M.volSurfs.get(id)||[])) surfs.add(s); }
  return {surfs,lines,pts};
}
function showBanner(title,lines,hint){
  const el=$('#banner'); el.replaceChildren(h('b',{},title),...lines.slice(0,5).map(l=>h('div',{},'• '+l)),lines.length>5?h('div',{},'… and '+(lines.length-5)+' more'):null,hint?h('div',{class:'num',style:'margin-top:4px'},hint):null);
  el.style.display='block'; clearTimeout(showBanner.t); showBanner.t=setTimeout(()=>{ el.style.display='none'; },14000); el.onclick=()=>{ el.style.display='none'; };
}
function rejectEdit(g){
  const before=S.undo.pop(); const msgs=g.fresh.map(c=>c.msg), first=g.fresh[0];
  restore(before);       // back to exactly the state before the edit (restore() does not run the guard)
  const ent=conflictEntities(g.fresh);
  S.selSurfs=ent.surfs; S.selLines=ent.lines; S.selPoints=ent.pts; S.selSurf=[...ent.surfs][0]??null;
  renderInspector(); rebuild();
  showBanner('Edit undone — it would create an intersection',msgs,'Nothing was changed. Untick “block intersections” in the toolbar to allow it (it will then be reported as an error).');
  if(first&&first.pt){ /* keep the camera where it is; the entities that already exist are selected */ }
}
function fitPoints(ids){
  const P=[...ids].map(i=>D.geo.P.get(i)).filter(Boolean).map(p=>[p.x-D.org[0],p.y-D.org[1],p.z-D.org[2]]); if(!P.length) return;
  const mn=[0,1,2].map(k=>Math.min(...P.map(p=>p[k]))), mx=[0,1,2].map(k=>Math.max(...P.map(p=>p[k])));
  S.cam.target=mn.map((a,k)=>(a+mx[k])/2); S.cam.dist=Math.max(8,Math.hypot(mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2])*1.6); draw();
}

// ================================================================ drawing from scratch: points by coordinates, rectangles, extrusion
function addPointXYZ(x,y,z){
  if(![x,y,z].every(Number.isFinite)){ toast('Enter numbers for x, y and z'); return null; }
  checkpoint(); const id=addPoint(x,y,z); S.selPoints=new Set([id]); S.filter='point'; syncFilter(); edited({}); toast(`Point ${id} added at ${x}, ${y}, ${z}`); return id;
}
// rectangle with its corner at (x,y,z); plane: 'xy' horizontal, 'xz' wall along X, 'yz' wall along Y
function addRectangle(x,y,z,w,d,plane){
  if(![x,y,z,w,d].every(Number.isFinite)||w<=0||d<=0){ toast('Enter a positive width and depth'); return null; }
  const g=D.geo; checkpoint();
  const c=plane==='xz'?[[x,y,z],[x+w,y,z],[x+w,y,z+d],[x,y,z+d]]:plane==='yz'?[[x,y,z],[x,y+w,z],[x,y+w,z+d],[x,y,z+d]]:[[x,y,z],[x+w,y,z],[x+w,y+d,z],[x,y+d,z]];
  const ps=c.map(p=>addPoint(p[0],p[1],p[2])), ls=ps.map((p,i)=>addLine(p,ps[(i+1)%4])), r=ringsFromLines(ls);
  const lid=nextId(g.LL), sid=nextId(g.S); g.LL.set(lid,r.loop); g.S.set(sid,[lid]);
  const ag=S.activeGroup&&g.groups.find(q=>q.name===S.activeGroup&&q.kind==='Surface'); if(ag) ag.ids=uniqSorted([...ag.ids,sid]);
  S.selPoints.clear(); S.selLines.clear(); S.selSurfs=new Set([sid]); S.selSurf=sid; S.filter='surface'; syncFilter();
  edited({model:true}); fit([sid]); toast(`Rectangle added as surface ${sid}`); return sid;
}
// push a surface (no holes) along its normal by hgt metres: opposite face + side walls (+ a volume)
function extrudeSurface(sid,hgt,withVolume){
  const s=M.surfaces.get(sid), g=D.geo;
  if(!s||s.empty||s.broken){ toast('Surface has no clean boundary'); return null; }
  if(s.rings.length!==1){ toast('Extruding surfaces with holes is not supported'); return null; }
  if(!Number.isFinite(hgt)||!hgt){ toast('Enter a non-zero height'); return null; }
  const n=s.normal, vs=s.verts, ls=s.lines; checkpoint();
  const top=vs.map(v=>{ const p=g.P.get(v); return addPoint(p.x+n[0]*hgt,p.y+n[1]*hgt,p.z+n[2]*hgt); });
  const tl=top.map((t,i)=>addLine(t,top[(i+1)%top.length])), vl=vs.map((v,i)=>addLine(v,top[i]));
  const mk=lids=>{ const r=ringsFromLines(lids); if(r.error) throw new Error(r.error); const lid=nextId(g.LL), id=nextId(g.S); g.LL.set(lid,r.loop); g.S.set(id,[lid]); return id; };
  const made=[];
  try{ made.push(mk(tl)); for(let i=0;i<vs.length;i++) made.push(mk([ls[i],vl[(i+1)%vs.length],tl[i],vl[i]])); }
  catch(e){ restore(S.undo.pop()); alert('Extrude failed: '+e.message); return null; }
  const ag=S.activeGroup&&g.groups.find(q=>q.name===S.activeGroup&&q.kind==='Surface'); if(ag) ag.ids=uniqSorted([...ag.ids,...made]);
  if(withVolume){ const sl=nextId(g.SL), v=nextId(g.V); g.SL.set(sl,uniqSorted([sid,...made])); g.V.set(v,[sl]); }
  S.selPoints.clear(); S.selLines.clear(); S.selSurfs=new Set(made); S.selSurf=made[0];
  edited({model:true}); fit([sid,...made]); toast(`Extruded: ${made.length} new surfaces`+(withVolume?' and a volume':'')); return made;
}
