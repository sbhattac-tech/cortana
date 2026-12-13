// ================================================================ geometry
function newell(P){
  let x=0,y=0,z=0;
  for(let i=0;i<P.length;i++){const a=P[i],b=P[(i+1)%P.length];
    x+=(a[1]-b[1])*(a[2]+b[2]); y+=(a[2]-b[2])*(a[0]+b[0]); z+=(a[0]-b[0])*(a[1]+b[1]);}
  return [x,y,z];
}
// ---- triangulation (polygon with holes): ear clipping with hole bridging, after the "earcut" algorithm
// (holes are joined to the outer ring by a bridge found by casting a ray from their leftmost vertex, then ears are
//  clipped; leftovers are cured of local self-intersections and split along valid diagonals). Robust for ground
//  surfaces with many building-footprint holes. Returns triangle vertex indices into P.
function triangulate(P, rings, outer, n){
  const ax = Math.abs(n[0])>Math.abs(n[1]) && Math.abs(n[0])>Math.abs(n[2]) ? 0 : (Math.abs(n[1])>Math.abs(n[2]) ? 1 : 2);
  const [u,v] = ax===0?[1,2]:ax===1?[2,0]:[0,1];
  const node=(i)=>({i,x:P[i][u],y:P[i][v],prev:null,next:null,steiner:false});
  const insert=(i,last)=>{ const p=node(i); if(!last){p.prev=p;p.next=p;} else {p.next=last.next;p.prev=last;last.next.prev=p;last.next=p;} return p; };
  const remove=p=>{ p.next.prev=p.prev; p.prev.next=p.next; };
  const area=(p,q,r)=>(q.y-p.y)*(r.x-q.x)-(q.x-p.x)*(r.y-q.y);
  const equals=(a,b)=>a.x===b.x&&a.y===b.y;
  const sign=x=>x>0?1:x<0?-1:0;
  const onSeg=(p,q,r)=>q.x<=Math.max(p.x,r.x)&&q.x>=Math.min(p.x,r.x)&&q.y<=Math.max(p.y,r.y)&&q.y>=Math.min(p.y,r.y);
  const intersects=(p1,q1,p2,q2)=>{ const o1=sign(area(p1,q1,p2)),o2=sign(area(p1,q1,q2)),o3=sign(area(p2,q2,p1)),o4=sign(area(p2,q2,q1));
    return (o1!==o2&&o3!==o4)||(o1===0&&onSeg(p1,p2,q1))||(o2===0&&onSeg(p1,q2,q1))||(o3===0&&onSeg(p2,p1,q2))||(o4===0&&onSeg(p2,q1,q2)); };
  const pit=(ax,ay,bx,by,cx,cy,px,py)=>(cx-px)*(ay-py)>=(ax-px)*(cy-py)&&(ax-px)*(by-py)>=(bx-px)*(ay-py)&&(bx-px)*(cy-py)>=(cx-px)*(by-py);
  const locallyInside=(a,b)=>area(a.prev,a,a.next)<0? area(a,b,a.next)>=0&&area(a,a.prev,b)>=0 : area(a,b,a.prev)<0||area(a,a.next,b)<0;
  const middleInside=(a,b)=>{ let p=a,ins=false; const px=(a.x+b.x)/2,py=(a.y+b.y)/2;
    do{ if(((p.y>py)!==(p.next.y>py))&&p.next.y!==p.y&&(px<(p.next.x-p.x)*(py-p.y)/(p.next.y-p.y)+p.x)) ins=!ins; p=p.next; }while(p!==a); return ins; };
  const intersectsPoly=(a,b)=>{ let p=a; do{ if(p.i!==a.i&&p.next.i!==a.i&&p.i!==b.i&&p.next.i!==b.i&&intersects(p,p.next,a,b)) return true; p=p.next; }while(p!==a); return false; };
  const validDiag=(a,b)=>a.next.i!==b.i&&a.prev.i!==b.i&&!intersectsPoly(a,b)&&
    ((locallyInside(a,b)&&locallyInside(b,a)&&middleInside(a,b)&&(area(a.prev,a,b.prev)||area(a,b.prev,b)))||
     (equals(a,b)&&area(a.prev,a,a.next)>0&&area(b.prev,b,b.next)>0));
  const split=(a,b)=>{ const a2=node(a.i),b2=node(b.i),an=a.next,bp=b.prev; a.next=b;b.prev=a; a2.next=an;an.prev=a2; b2.next=a2;a2.prev=b2; bp.next=b2;b2.prev=bp; return b2; };
  const filter=(start,end)=>{ if(!start) return start; if(!end) end=start; let p=start,again;
    do{ again=false; if(!p.steiner&&(equals(p,p.next)||area(p.prev,p,p.next)===0)){ remove(p); p=end=p.prev; if(p===p.next) break; again=true; } else p=p.next; }while(again||p!==end);
    return end; };
  const signedArea=r=>{ let s=0; for(let k=0,j=r.length-1;k<r.length;j=k++){ const a=P[r[j]],b=P[r[k]]; s+=(a[u]-b[u])*(b[v]+a[v]); } return s; };
  const list=(r,cw)=>{ let last=null; if(cw===(signedArea(r)>0)) for(const i of r) last=insert(i,last); else for(let k=r.length-1;k>=0;k--) last=insert(r[k],last);
    if(last&&equals(last,last.next)){ remove(last); last=last.next; } return last; };
  const tris=[];
  const isEar=e=>{ const a=e.prev,b=e,c=e.next; if(area(a,b,c)>=0) return false;
    const x0=Math.min(a.x,b.x,c.x),y0=Math.min(a.y,b.y,c.y),x1=Math.max(a.x,b.x,c.x),y1=Math.max(a.y,b.y,c.y);
    let p=c.next; while(p!==a){ if(p.x>=x0&&p.x<=x1&&p.y>=y0&&p.y<=y1&&pit(a.x,a.y,b.x,b.y,c.x,c.y,p.x,p.y)&&area(p.prev,p,p.next)>=0) return false; p=p.next; } return true; };
  const cure=start=>{ let p=start; do{ const a=p.prev,b=p.next.next;
      if(!equals(a,b)&&intersects(a,p,p.next,b)&&locallyInside(a,b)&&locallyInside(b,a)){ tris.push(a.i,p.i,b.i); remove(p); remove(p.next); p=start=b; }
      p=p.next; }while(p!==start); return filter(p); };
  let budget=200000;
  const splitEar=start=>{ let a=start; do{ let b=a.next.next; while(b!==a.prev){ if(a.i!==b.i&&validDiag(a,b)){ let c=split(a,b); a=filter(a,a.next); c=filter(c,c.next); run(a,0); run(c,0); return; } b=b.next; } a=a.next; }while(a!==start); };
  const run=(ear,pass)=>{ if(!ear) return; let stop=ear;
    while(ear.prev!==ear.next&&budget-->0){ const prev=ear.prev,next=ear.next;
      if(isEar(ear)){ tris.push(prev.i,ear.i,next.i); remove(ear); ear=next.next; stop=next.next; continue; }
      ear=next;
      if(ear===stop){ if(!pass) run(filter(ear),1); else if(pass===1) run(cure(filter(ear)),2); else if(pass===2) splitEar(ear); break; } } };
  // holes
  const bridge=(hole,outerNode)=>{ let p=outerNode; const hx=hole.x,hy=hole.y; let qx=-Infinity,m=null;
    do{ if(hy<=p.y&&hy>=p.next.y&&p.next.y!==p.y){ const x=p.x+(hy-p.y)*(p.next.x-p.x)/(p.next.y-p.y); if(x<=hx&&x>qx){ qx=x; m=p.x<p.next.x?p:p.next; if(x===hx) return m; } } p=p.next; }while(p!==outerNode);
    if(!m) return null; const stop=m,mx=m.x,my=m.y; let tanMin=Infinity; p=m;
    do{ if(hx>=p.x&&p.x>=mx&&hx!==p.x&&pit(hy<my?hx:qx,hy,mx,my,hy<my?qx:hx,hy,p.x,p.y)){ const tan=Math.abs(hy-p.y)/(hx-p.x);
        if(locallyInside(p,hole)&&(tan<tanMin||(tan===tanMin&&(p.x>m.x||(p.x===m.x&&area(m.prev,m,p.prev)<0&&area(p.next,m,m.next)<0))))){ m=p; tanMin=tan; } }
      p=p.next; }while(p!==stop); return m; };
  let outerNode=list(rings[outer],true); if(!outerNode||outerNode.next===outerNode.prev) return tris;
  const queue=[]; rings.forEach((r,k)=>{ if(k===outer||r.length<3) return; const l=list(r,false); if(!l) return; if(l===l.next) l.steiner=true;
    let p=l,left=l; do{ if(p.x<left.x||(p.x===left.x&&p.y<left.y)) left=p; p=p.next; }while(p!==l); queue.push(left); });
  queue.sort((a,b)=>a.x-b.x);
  for(const h of queue){ const b=bridge(h,outerNode); if(!b) continue; const br=split(b,h); filter(br,br.next); outerNode=filter(b,b.next); }
  run(outerNode,0);
  return tris;
}


function geoOrigin(geo){
  let mn=[1e300,1e300,1e300], mx=[-1e300,-1e300,-1e300];
  for(const p of geo.P.values()){ const a=[p.x,p.y,p.z]; for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],a[k]);mx[k]=Math.max(mx[k],a[k]);} }
  if(mn[0]>mx[0]) return [0,0,0];
  return [(mn[0]+mx[0])/2,(mn[1]+mx[1])/2,mn[2]];
}
// one plane surface -> render geometry. Flags: s.broken (rings not closed/chained), s.missing (dangling references)
function makeSurface(geo, org, sid){
  const loopIds = geo.S.get(sid); if(!loopIds) return null;
  const P=[], verts=[], rings=[], lines=[]; let broken=false, missing=false;
  const pt = id => { const p=geo.P.get(id); if(!p){missing=true;return [0,0,0];} return [p.x-org[0],p.y-org[1],p.z-org[2]]; };
  for(const lid of loopIds){
    const ll = geo.LL.get(Math.abs(lid)); if(!ll){ missing=true; continue; }
    let cur=[], start=null, prev=null;
    for(const sl of ll){
      const ln = geo.L.get(Math.abs(sl)); if(!ln){ missing=true; continue; }
      const a = sl>0?ln[0]:ln[1], b = sl>0?ln[1]:ln[0];
      if(prev!==null && a!==prev) broken=true;
      if(start===null) start=a;
      cur.push(P.length); P.push(pt(a)); verts.push(a); lines.push(Math.abs(sl)); prev=b;
      if(b===start){ rings.push(cur); cur=[]; start=null; prev=null; }
    }
    if(cur.length){ broken=true; if(cur.length>=3) rings.push(cur); }
  }
  if(!rings.length) return {id:sid,P:[],verts:[],rings:[],lines:[],tris:[],normal:[0,0,1],area:0,centroid:[0,0,0],zmin:0,zmax:0,nHoles:0,broken:true,missing,groups:[],vols:[],empty:true};
  const nws = rings.map(r=>newell(r.map(i=>P[i])));
  const mags = nws.map(w=>Math.hypot(...w));
  const outer = mags.indexOf(Math.max(...mags));
  const len = mags[outer] || 1, normal = mags[outer]? nws[outer].map(c=>c/len) : [0,0,1];
  let area = len/2;
  rings.forEach((r,i)=>{ if(i!==outer) area -= Math.abs(nws[i][0]*normal[0]+nws[i][1]*normal[1]+nws[i][2]*normal[2])/2; });
  let tris=[]; try{ tris = triangulate(P, rings, outer, normal); }catch(e){ broken=true; }
  const c=[0,0,0]; for(const i of rings[outer]) for(let k=0;k<3;k++) c[k]+=P[i][k]/rings[outer].length;
  // planarity: max distance of any vertex to the outer plane
  let dev=0; for(const p of P){ dev=Math.max(dev, Math.abs((p[0]-c[0])*normal[0]+(p[1]-c[1])*normal[1]+(p[2]-c[2])*normal[2])); }
  return {id:sid,P,rings,outer,tris,normal,area,centroid:c,nHoles:rings.length-1,dev,
    zmin:Math.min(...P.map(p=>p[2])), zmax:Math.max(...P.map(p=>p[2])), verts, lines, broken, missing, groups:[], vols:[]};
}
// derive group / volume / point links
function linkModel(M){
  const geo=M.geo;
  for(const s of M.surfaces.values()){ s.groups=[]; s.vols=[]; }
  M.surfGroups=[]; M.volGroups=[]; M.volSurfs=new Map(); M.pointSurfs=new Map();
  for(const [vid,ls] of geo.V){ const a=[]; for(const l of ls) a.push(...(geo.SL.get(Math.abs(l))||[]).map(Math.abs)); M.volSurfs.set(vid,a); }
  for(const g of geo.groups){
    if(g.kind==='Surface'){ M.surfGroups.push(g); for(const id of g.ids){ const s=M.surfaces.get(id); if(s&&!s.groups.includes(g.name)) s.groups.push(g.name); } }
    else { M.volGroups.push(g); g.surfs=new Set();
      for(const v of g.ids) for(const sid of (M.volSurfs.get(v)||[])){ g.surfs.add(sid); const s=M.surfaces.get(sid); if(s) s.vols.push({vol:v,group:g.name}); } }
  }
  for(const s of M.surfaces.values()) for(const v of new Set(s.verts)){ if(!M.pointSurfs.has(v)) M.pointSurfs.set(v,[]); M.pointSurfs.get(v).push(s.id); }
}
function finishModel(M){
  let mn=[1e300,1e300,1e300], mx=[-1e300,-1e300,-1e300];
  for(const p of M.geo.P.values()){ const a=[p.x-M.org[0],p.y-M.org[1],p.z-M.org[2]]; for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],a[k]);mx[k]=Math.max(mx[k],a[k]);} }
  if(mn[0]>mx[0]){mn=[0,0,0];mx=[1,1,1];}
  M.radius=Math.max(1,Math.hypot(mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2])/2); M.bbox={min:mn,max:mx}; M.zmax=Math.max(1,mx[2]);
}
function buildModel(geo, org){
  org = org || geoOrigin(geo);
  const M={geo,org,surfaces:new Map()};
  for(const sid of geo.S.keys()){ const s=makeSurface(geo,org,sid); if(s) M.surfaces.set(sid,s); }
  linkModel(M); finishModel(M); return M;
}

// ================================================================ intersection detection (lines / surfaces / volumes)
// A conflict is any contact between two entities that is NOT explained by them sharing the same points / lines:
//   line x line, point on line, line through surface, point on surface, surface x surface (crossing / overlap), volume inside volume
const INTER_TOL = 0.002;   // metres
const v3 = { sub:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]], add:(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]], mul:(a,k)=>[a[0]*k,a[1]*k,a[2]*k],
  dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2], cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]], len:a=>Math.hypot(a[0],a[1],a[2]) };
const bbOf = (pts,m=INTER_TOL) => { const b=[1e300,1e300,1e300,-1e300,-1e300,-1e300]; for(const p of pts) for(let k=0;k<3;k++){ if(p[k]<b[k]) b[k]=p[k]; if(p[k]>b[k+3]) b[k+3]=p[k]; } return [b[0]-m,b[1]-m,b[2]-m,b[3]+m,b[4]+m,b[5]+m]; };
const bbHit = (a,b) => a[0]<=b[3]&&b[0]<=a[3]&&a[1]<=b[4]&&b[1]<=a[4]&&a[2]<=b[5]&&b[2]<=a[5];
const clamp01 = x => x<0?0:x>1?1:x;

function segSeg(p1,q1,p2,q2){   // closest points of two segments
  const d1=v3.sub(q1,p1), d2=v3.sub(q2,p2), r=v3.sub(p1,p2), a=v3.dot(d1,d1), e=v3.dot(d2,d2), f=v3.dot(d2,r); let s,t;
  if(a<=1e-18&&e<=1e-18){s=0;t=0;} else if(a<=1e-18){s=0;t=clamp01(f/e);} else { const c=v3.dot(d1,r);
    if(e<=1e-18){t=0;s=clamp01(-c/a);} else { const b=v3.dot(d1,d2), den=a*e-b*b; s=den>1e-18?clamp01((b*f-c*e)/den):0; t=(b*s+f)/e;
      if(t<0){t=0;s=clamp01(-c/a);} else if(t>1){t=1;s=clamp01((b-c)/a);} } }
  const c1=v3.add(p1,v3.mul(d1,s)), c2=v3.add(p2,v3.mul(d2,t)); return {d:v3.len(v3.sub(c1,c2)),pt:c1};
}
function ptSeg(p,a,b){ const ab=v3.sub(b,a), L=v3.dot(ab,ab); const t=L>1e-18?clamp01(v3.dot(v3.sub(p,a),ab)/L):0; return v3.len(v3.sub(p,v3.add(a,v3.mul(ab,t)))); }
function triPlane(t){ const n=v3.cross(v3.sub(t[1],t[0]),v3.sub(t[2],t[0])), l=v3.len(n); if(l<1e-12) return null; const nn=v3.mul(n,1/l); return {n:nn,d:v3.dot(nn,t[0])}; }
function bary(p,t,n){ // is p (assumed on the plane) inside triangle t? returns min barycentric-like signed distance (>=0 inside) in metres
  let m=1e300; for(let i=0;i<3;i++){ const a=t[i], b=t[(i+1)%3], e=v3.sub(b,a), el=v3.len(e); if(el<1e-12) return -1e300; const inward=v3.cross(n,e); const d=v3.dot(v3.sub(p,a),inward)/el; if(d<m) m=d; } return m; }
function segTri(a,b,t,pl){   // returns {kind,pt} or null
  const da=v3.dot(pl.n,a)-pl.d, db=v3.dot(pl.n,b)-pl.d;
  if(Math.abs(da)<=INTER_TOL&&Math.abs(db)<=INTER_TOL){ // coplanar: any interior sample of the segment strictly inside the triangle?
    for(const s of [.15,.35,.5,.65,.85]){ const p=v3.add(a,v3.mul(v3.sub(b,a),s)); if(bary(p,t,pl.n)>INTER_TOL) return {kind:'in-plane',pt:p}; } return null; }
  if(da>INTER_TOL&&db>INTER_TOL||da<-INTER_TOL&&db<-INTER_TOL) return null;
  let H; if(Math.abs(da)<=INTER_TOL) H=a; else if(Math.abs(db)<=INTER_TOL) H=b; else H=v3.add(a,v3.mul(v3.sub(b,a),da/(da-db)));
  return bary(H,t,pl.n)>=-INTER_TOL ? {kind:'cross',pt:H} : null;
}
function triPoints(t,dv){   // intersection of a triangle with a plane (given signed distances of its vertices)
  const pts=[], add=p=>{ if(!pts.some(q=>v3.len(v3.sub(p,q))<1e-9)) pts.push(p); };
  for(let i=0;i<3;i++) if(Math.abs(dv[i])<=INTER_TOL) add(t[i]);
  for(let i=0;i<3;i++){ const j=(i+1)%3; if(Math.abs(dv[i])>INTER_TOL&&Math.abs(dv[j])>INTER_TOL&&dv[i]*dv[j]<0) add(v3.add(t[i],v3.mul(v3.sub(t[j],t[i]),dv[i]/(dv[i]-dv[j])))); }
  return pts;
}
function coplanarOverlap(t1,t2,n){   // positive-area overlap of two coplanar triangles (SAT with tolerance)
  const ax=Math.abs(n[0])>Math.abs(n[1])&&Math.abs(n[0])>Math.abs(n[2])?0:(Math.abs(n[1])>Math.abs(n[2])?1:2), [u,v]=ax===0?[1,2]:ax===1?[2,0]:[0,1];
  const A=t1.map(p=>[p[u],p[v]]), B=t2.map(p=>[p[u],p[v]]);
  for(const T of [A,B]) for(let i=0;i<3;i++){ const a=T[i], b=T[(i+1)%3], nx=-(b[1]-a[1]), ny=b[0]-a[0], l=Math.hypot(nx,ny); if(l<1e-12) continue;
    const pr=P=>P.map(p=>(p[0]*nx+p[1]*ny)/l), pa=pr(A), pb=pr(B);
    if(Math.max(...pb)-Math.min(...pa)<=INTER_TOL||Math.max(...pa)-Math.min(...pb)<=INTER_TOL) return false; }
  return true;
}
// two triangles of DIFFERENT surfaces. ctx gives the shared vertex ids / lines. Returns null or {kind,pt}
function triTri(T1,T2,ctx){
  const p1=T1.pl, p2=T2.pl; if(!p1||!p2) return null;
  const d1=T1.p.map(p=>v3.dot(p2.n,p)-p2.d), d2=T2.p.map(p=>v3.dot(p1.n,p)-p1.d);
  if(d1.every(x=>x>INTER_TOL)||d1.every(x=>x<-INTER_TOL)||d2.every(x=>x>INTER_TOL)||d2.every(x=>x<-INTER_TOL)) return null;
  if(d1.every(x=>Math.abs(x)<=INTER_TOL)&&d2.every(x=>Math.abs(x)<=INTER_TOL)) return coplanarOverlap(T1.p,T2.p,p1.n)?{kind:'overlap',pt:T1.p[0]}:null;
  const D=v3.cross(p1.n,p2.n), dl=v3.len(D); if(dl<1e-9) return null;   // parallel but not coplanar
  const Dn=v3.mul(D,1/dl), s1=triPoints(T1.p,d1), s2=triPoints(T2.p,d2); if(!s1.length||!s2.length) return null;
  const t1=s1.map(p=>v3.dot(p,Dn)), t2=s2.map(p=>v3.dot(p,Dn));
  const lo=Math.max(Math.min(...t1),Math.min(...t2)), hi=Math.min(Math.max(...t1),Math.max(...t2)); if(hi<lo-INTER_TOL) return null;
  // anchor on the true plane-plane line (a triangle vertex only lies within tolerance of it and could sit far off)
  const base=v3.mul(v3.add(v3.mul(v3.cross(p2.n,D),p1.d),v3.mul(v3.cross(D,p1.n),p2.d)),1/(dl*dl)), tb=v3.dot(base,Dn), at=t=>v3.add(base,v3.mul(Dn,t-tb)); const P0=at(Math.min(lo,hi)), P1=at(Math.max(lo,hi)), len=Math.max(0,hi-lo);
  if(len<=INTER_TOL){ // single point of contact: fine only at a vertex both surfaces own
    const m=v3.mul(v3.add(P0,P1),.5); for(const [vid,vp] of ctx.sharedVerts) if(v3.len(v3.sub(m,vp))<=INTER_TOL*2) return null; return {kind:'touch',pt:m}; }
  for(const [lid,a,b] of ctx.sharedLines) if(ptSeg(P0,a,b)<=INTER_TOL*2&&ptSeg(P1,a,b)<=INTER_TOL*2) return null;   // along a common boundary line: that is how neighbours meet
  return {kind:'cross',pt:v3.mul(v3.add(P0,P1),.5)};
}
function inVolume(p,tris){ // ray parity, slightly skewed ray to avoid grazing edges
  const dir=[1,0.000731,0.000417]; let c=0;
  for(const T of tris){ const [a,b,cc]=T.p, e1=v3.sub(b,a), e2=v3.sub(cc,a), h=v3.cross(dir,e2), det=v3.dot(e1,h); if(Math.abs(det)<1e-14) continue; const f=1/det, s=v3.sub(p,a), u=f*v3.dot(s,h); if(u<0||u>1) continue; const q=v3.cross(s,e1), w=f*v3.dot(dir,q); if(w<0||u+w>1) continue; if(f*v3.dot(e2,q)>1e-9) c++; }
  return c%2===1;
}

// ---- index of the current geometry
function buildIndex(geo,org,M){
  const pt=id=>{ const p=geo.P.get(id); return [p.x-org[0],p.y-org[1],p.z-org[2]]; };
  const segs=new Map(), used=new Set(), points=new Map();
  for(const [id,[a,b]] of geo.L){ if(!geo.P.has(a)||!geo.P.has(b)) continue; const A=pt(a),B=pt(b); segs.set(id,{id,a:A,b:B,ia:a,ib:b,bb:bbOf([A,B])}); used.add(a); used.add(b); }
  for(const id of used) points.set(id,pt(id));
  const surf=new Map(), tris=[];
  for(const s of M.surfaces.values()){ if(s.empty||s.broken) continue; const st=[], vs=new Set(s.verts), ls=new Set(s.lines);
    for(let i=0;i<s.tris.length;i+=3){ const p=[s.P[s.tris[i]],s.P[s.tris[i+1]],s.P[s.tris[i+2]]]; const T={sid:s.id,p,pl:triPlane(p),bb:bbOf(p)}; st.push(T); tris.push(T); }
    surf.set(s.id,{id:s.id,tris:st,verts:vs,lines:ls,bb:bbOf(s.P)}); }
  return {geo,segs,points,used,surf,tris,pt};
}
// scope = null (everything) or {lines:Set, surfs:Set, points:Set, vols:Set}; returns [{key,tokens,type,msg,pt}]
function findConflicts(geo,org,M,scope){
  const X=buildIndex(geo,org,M), out=new Map(), abs=p=>p?[p[0]+org[0],p[1]+org[1],p[2]+org[2]]:null;
  const add=(type,tokens,msg,pt)=>{ const key=type+':'+[...tokens].sort().join('-'); if(!out.has(key)) out.set(key,{key,type,tokens,msg,pt:abs(pt)}); };
  const AL=scope?scope.lines:new Set(X.segs.keys()), AS=scope?scope.surfs:new Set(X.surf.keys()), AP=new Set([...(scope?scope.points:X.points.keys())].filter(i=>X.used.has(i)));
  const segList=[...X.segs.values()], surfList=[...X.surf.values()];
  const shareEnd=(A,B)=>A.ia===B.ia||A.ia===B.ib||A.ib===B.ia||A.ib===B.ib;
  // 1) line x line
  for(const id of AL){ const A=X.segs.get(id); if(!A) continue;
    for(const B of segList){ if(B.id===id||(AL.has(B.id)&&B.id<id)||!bbHit(A.bb,B.bb)) continue;
      if(shareEnd(A,B)){ const sp=A.ia===B.ia?A.ia:A.ia===B.ib?A.ia:A.ib; const sh=(A.ia===B.ia||A.ia===B.ib)?A.ia:A.ib; const P=X.points.get(sh); const u=v3.sub(sh===A.ia?A.b:A.a,P), w=v3.sub(sh===B.ia?B.b:B.a,P);
        const lu=v3.len(u), lw=v3.len(w); if(lu>1e-9&&lw>1e-9&&v3.len(v3.cross(u,w))<=INTER_TOL*Math.min(lu,lw)&&v3.dot(u,w)>0) add('line-line',['L'+id,'L'+B.id],`line ${id} overlaps line ${B.id}`,P); continue; }
      const r=segSeg(A.a,A.b,B.a,B.b); if(r.d<=INTER_TOL) add('line-line',['L'+id,'L'+B.id],`line ${id} crosses/touches line ${B.id}`,r.pt); } }
  // 2) point on line (only points that are part of a line)
  const inBB=(P,b)=>P[0]>=b[0]&&P[0]<=b[3]&&P[1]>=b[1]&&P[1]<=b[4]&&P[2]>=b[2]&&P[2]<=b[5];
  const ptOnLine=(pid,A)=>{ if(A.ia===pid||A.ib===pid) return; const P=X.points.get(pid); if(!P||!inBB(P,A.bb)) return; if(ptSeg(P,A.a,A.b)<=INTER_TOL) add('point-line',['P'+pid,'L'+A.id],`point ${pid} lies on line ${A.id}`,P); };
  for(const id of AL){ const A=X.segs.get(id); if(A) for(const pid of X.points.keys()) ptOnLine(pid,A); }
  if(scope) for(const pid of AP) for(const A of segList) ptOnLine(pid,A);
  // 3) line through / lying in a surface
  const lineSurf=(A,S)=>{ if(S.lines.has(A.id)||!bbHit(A.bb,S.bb)) return; for(const T of S.tris){ if(!T.pl||!bbHit(A.bb,T.bb)) continue; const h=segTri(A.a,A.b,T.p,T.pl); if(!h) continue;
      if(h.kind==='cross'){ let skip=false; for(const vid of [A.ia,A.ib]) if(S.verts.has(vid)&&v3.len(v3.sub(h.pt,X.points.get(vid)))<=INTER_TOL*2) skip=true; if(skip) continue; }
      add('line-surface',['L'+A.id,'S'+S.id],h.kind==='in-plane'?`line ${A.id} lies inside surface ${S.id}`:`line ${A.id} passes through surface ${S.id}`,h.pt); return; } };
  for(const id of AL){ const A=X.segs.get(id); if(A) for(const S of surfList) lineSurf(A,S); }
  if(scope) for(const sid of AS){ const S=X.surf.get(sid); if(S) for(const A of segList) if(!AL.has(A.id)) lineSurf(A,S); }
  // 4) point on a surface (points that belong to lines)
  const ptSurf=(pid,S)=>{ if(S.verts.has(pid)) return; const P=X.points.get(pid); if(!P||!inBB(P,S.bb)) return;
    for(const T of S.tris){ if(!T.pl) continue; if(Math.abs(v3.dot(T.pl.n,P)-T.pl.d)<=INTER_TOL&&bary(P,T.p,T.pl.n)>=-INTER_TOL){ add('point-surface',['P'+pid,'S'+S.id],`point ${pid} lies on surface ${S.id}`,P); return; } } };
  for(const pid of AP) for(const S of surfList) ptSurf(pid,S);
  if(scope) for(const sid of AS){ const S=X.surf.get(sid); if(S) for(const pid of X.points.keys()) if(!AP.has(pid)) ptSurf(pid,S); }
  // 5) surface x surface
  for(const sid of AS){ const S1=X.surf.get(sid); if(!S1) continue;
    for(const S2 of surfList){ if(S2.id===sid||(AS.has(S2.id)&&S2.id<sid)||!bbHit(S1.bb,S2.bb)) continue;
      const ctx={sharedVerts:[...S1.verts].filter(v=>S2.verts.has(v)).map(v=>[v,X.points.get(v)||X.pt(v)]),sharedLines:[...S1.lines].filter(l=>S2.lines.has(l)).map(l=>{const sg=X.segs.get(l);return [l,sg.a,sg.b];})};
      let hit=null; for(const T1 of S1.tris){ if(!T1.pl) continue; for(const T2 of S2.tris){ if(!T2.pl||!bbHit(T1.bb,T2.bb)) continue; hit=triTri(T1,T2,ctx); if(hit) break; } if(hit) break; }
      if(hit) add('surface-surface',['S'+sid,'S'+S2.id],hit.kind==='overlap'?`surface ${sid} overlaps surface ${S2.id}`:`surface ${sid} intersects surface ${S2.id}`,hit.pt); } }
  // 6) a (non-Air) volume lying inside another volume without their surfaces touching
  const volTris=new Map(), volOf=v=>{ if(!volTris.has(v)){ const sids=M.volSurfs.get(v)||[]; const tr=[], ver=new Set(); for(const sid of sids){ const S=X.surf.get(sid); if(S){ tr.push(...S.tris); S.verts.forEach(x=>ver.add(x)); } } volTris.set(v,{tris:tr,verts:ver,bb:tr.length?bbOf(tr.flatMap(t=>t.p)):null,n:sids.length}); } return volTris.get(v); };
  const airVols=new Set(geo.groups.filter(g=>g.kind==='Volume'&&/^air$/i.test(g.name)).flatMap(g=>g.ids));
  const physVols=geo.groups.filter(g=>g.kind==='Volume').flatMap(g=>g.ids).filter(v=>!airVols.has(v));
  const AV=scope?scope.vols:new Set(physVols);
  for(const a of AV){ if(airVols.has(a)) continue; const VA=volOf(a); if(!VA.bb) continue;
    for(const b of physVols){ if(b===a||(AV.has(b)&&b<a)) continue; const VB=volOf(b); if(!VB.bb||!bbHit(VA.bb,VB.bb)) continue;
      for(const [P,Q,pa,qb] of [[VA,VB,a,b],[VB,VA,b,a]]){ const vid=[...P.verts].find(v=>!Q.verts.has(v)); if(vid===undefined) continue; const pp=X.points.get(vid)||X.pt(vid); if(inVolume(pp,Q.tris)){ add('volume-volume',['V'+pa,'V'+qb],`volume ${pa} lies inside volume ${qb}`,pp); break; } } } }
  return [...out.values()];
}
const tokenIds = (list,k) => [...new Set(list.flatMap(c=>c.tokens).filter(t=>t[0]===k).map(t=>+t.slice(1)))];
