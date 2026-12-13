// ================================================================ 3D viewer shared by the GEO Editor and Surface Profiles
// ---------------------------------------------------------------- colours
const KNOWN = {Air:'#9ec9ff44',VeinTop:'#6aa9ff',VeinLat:'#3f7fe0',VeinLow:'#2a55a8',
  greengd:'#6fbf5a',grrf1:'#8fd36e',grrf2:'#5aa84a',grrf3:'#3f8a3a',
  trlane:'#55585e',footpath1:'#b8b2a5',footpath2:'#cfc7b4',parking:'#7d8087',trcaro:'#9b6e5a',cycle:'#c0675a',
  woodrf:'#a9784a',wall1:'#d9a56b',wall2:'#c97c5d',wall3:'#6fd0e0',TreeS:'#2f7a3a',TreeV:'#1f5a2b'};
const CLASSCOL = {sol:'#8a8d94',sol_veg:'#6fbf5a',batiments:'#d9906b',surface_arbre:'#2f7a3a',volume_arbre:'#1f5a2b',volume_air:'#9ec9ff',sat_sym:'#6aa9ff',sat_inlet:'#3f7fe0',sat_wall:'#2a55a8'};
function hsl(h,s,l){h/=360;const f=n=>{const k=(n+h*12)%12,a=s*Math.min(l,1-l);return l-a*Math.max(-1,Math.min(k-3,9-k,1));};return [f(0),f(8),f(4)];}
function hex(c){ c=c.replace('#',''); return [0,2,4].map(i=>parseInt(c.substr(i,2),16)/255); }
function hashCol(s){ let h=0; for(const ch of s) h=(h*31+ch.charCodeAt(0))>>>0; return hsl(h%360,.55,.6); }
const famCol = n => KNOWN[n] ? hex(KNOWN[n]) : hashCol(n);
const classCol = c => CLASSCOL[c] ? hex(CLASSCOL[c]) : hashCol(c);
const toCss = c => 'rgb('+c.map(x=>Math.round(x*255)).join(',')+')';
const RAMP = [[0.27,0.0,0.33],[0.23,0.32,0.55],[0.13,0.57,0.55],[0.37,0.79,0.38],[0.99,0.91,0.15]];
function ramp(t){ t=Math.max(0,Math.min(1,t))*(RAMP.length-1); const i=Math.min(RAMP.length-2,Math.floor(t)), f=t-i; return RAMP[i].map((c,k)=>c+(RAMP[i+1][k]-c)*f); }
function famMetric(f, mode){
  if(!f) return null;
  if(mode==='albedo') return num(f.fields.albedo);
  if(mode==='emissivite') return num(f.fields.emissivite);
  if(!f.layers.length) return null;
  if(mode==='thick'){ let t=0; for(const l of f.layers){ const e=num(l.epaisseur); if(e===null) return null; t+=e; } return t; }
  if(mode==='R'){ let r=0; for(const l of f.layers){ const m=D.mats.get(l.materiau), k=m&&num(m.conductivite), e=num(l.epaisseur); if(!k||e===null) return null; r+=e/k; } return r; }
  return null;
}
function metricRange(mode){ let lo=Infinity,hi=-Infinity; for(const f of D.fam.values()){ const v=famMetric(f,mode); if(v!=null){lo=Math.min(lo,v);hi=Math.max(hi,v);} } return lo<=hi?[lo,hi]:[0,1]; }

// ================================================================ GL setup
const canvas=$('#gl'); const gl=canvas.getContext('webgl',{antialias:true});
const VS=`attribute vec3 aP,aN,aC,aI;uniform mat4 uM;uniform float uPS;varying vec3 vN,vC,vI;varying float vZ;void main(){vN=aN;vC=aC;vI=aI;vZ=aP.z;gl_PointSize=uPS;gl_Position=uM*vec4(aP,1.);}`;
const FS=`precision mediump float;varying vec3 vN,vC,vI;varying float vZ;uniform float uClip,uPick,uFlat,uRound;uniform vec3 uL;void main(){if(vZ>uClip)discard;if(uRound>.5&&length(gl_PointCoord-.5)>.5)discard;if(uPick>.5){gl_FragColor=vec4(vI,1.);return;}if(uFlat>.5){gl_FragColor=vec4(vC,1.);return;}float d=abs(dot(normalize(vN),uL)),e=abs(normalize(vN).z*.35+.4*abs(normalize(vN).x)+.25);gl_FragColor=vec4(vC*(.28+.45*d+.35*e*.9),1.);}`;
function mk(t,s){const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw gl.getShaderInfoLog(x);return x;}
const prog=gl.createProgram();gl.attachShader(prog,mk(gl.VERTEX_SHADER,VS));gl.attachShader(prog,mk(gl.FRAGMENT_SHADER,FS));gl.linkProgram(prog);gl.useProgram(prog);
const A={};for(const n of ['aP','aN','aC','aI'])A[n]=gl.getAttribLocation(prog,n);
const U={};for(const n of ['uM','uClip','uPick','uL','uPS','uFlat','uRound'])U[n]=gl.getUniformLocation(prog,n);
const triBuf=gl.createBuffer(), lineBuf=gl.createBuffer(), ovBuf=gl.createBuffer(); let nTri=0,nLine=0;
let fbo,fboTex,fboDepth,fboW=0,fboH=0;
function resize(){
  const r=devicePixelRatio||1,w=canvas.clientWidth*r|0,h=canvas.clientHeight*r|0; if(!w||!h) return;
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  if(fboW!==w||fboH!==h){
    fboW=w;fboH=h; if(!fbo){fbo=gl.createFramebuffer();fboTex=gl.createTexture();fboDepth=gl.createRenderbuffer();}
    gl.bindTexture(gl.TEXTURE_2D,fboTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    gl.bindRenderbuffer(gl.RENDERBUFFER,fboDepth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,fboTex,0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,fboDepth);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
}
// matrices (column-major)
function mul(a,b){const o=new Float32Array(16);for(let i=0;i<4;i++)for(let j=0;j<4;j++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+j]*b[i*4+k];o[i*4+j]=s;}return o;}
function persp(fov,asp,n,f){const t=1/Math.tan(fov/2),o=new Float32Array(16);o[0]=t/asp;o[5]=t;o[10]=(f+n)/(n-f);o[11]=-1;o[14]=2*f*n/(n-f);return o;}
function inv4(m){
  const inv=new Float64Array(16),a=m;
  inv[0]=a[5]*a[10]*a[15]-a[5]*a[11]*a[14]-a[9]*a[6]*a[15]+a[9]*a[7]*a[14]+a[13]*a[6]*a[11]-a[13]*a[7]*a[10];
  inv[4]=-a[4]*a[10]*a[15]+a[4]*a[11]*a[14]+a[8]*a[6]*a[15]-a[8]*a[7]*a[14]-a[12]*a[6]*a[11]+a[12]*a[7]*a[10];
  inv[8]=a[4]*a[9]*a[15]-a[4]*a[11]*a[13]-a[8]*a[5]*a[15]+a[8]*a[7]*a[13]+a[12]*a[5]*a[11]-a[12]*a[7]*a[9];
  inv[12]=-a[4]*a[9]*a[14]+a[4]*a[10]*a[13]+a[8]*a[5]*a[14]-a[8]*a[6]*a[13]-a[12]*a[5]*a[10]+a[12]*a[6]*a[9];
  inv[1]=-a[1]*a[10]*a[15]+a[1]*a[11]*a[14]+a[9]*a[2]*a[15]-a[9]*a[3]*a[14]-a[13]*a[2]*a[11]+a[13]*a[3]*a[10];
  inv[5]=a[0]*a[10]*a[15]-a[0]*a[11]*a[14]-a[8]*a[2]*a[15]+a[8]*a[3]*a[14]+a[12]*a[2]*a[11]-a[12]*a[3]*a[10];
  inv[9]=-a[0]*a[9]*a[15]+a[0]*a[11]*a[13]+a[8]*a[1]*a[15]-a[8]*a[3]*a[13]-a[12]*a[1]*a[11]+a[12]*a[3]*a[9];
  inv[13]=a[0]*a[9]*a[14]-a[0]*a[10]*a[13]-a[8]*a[1]*a[14]+a[8]*a[2]*a[13]+a[12]*a[1]*a[10]-a[12]*a[2]*a[9];
  inv[2]=a[1]*a[6]*a[15]-a[1]*a[7]*a[14]-a[5]*a[2]*a[15]+a[5]*a[3]*a[14]+a[13]*a[2]*a[7]-a[13]*a[3]*a[6];
  inv[6]=-a[0]*a[6]*a[15]+a[0]*a[7]*a[14]+a[4]*a[2]*a[15]-a[4]*a[3]*a[14]-a[12]*a[2]*a[7]+a[12]*a[3]*a[6];
  inv[10]=a[0]*a[5]*a[15]-a[0]*a[7]*a[13]-a[4]*a[1]*a[15]+a[4]*a[3]*a[13]+a[12]*a[1]*a[7]-a[12]*a[3]*a[5];
  inv[14]=-a[0]*a[5]*a[14]+a[0]*a[6]*a[13]+a[4]*a[1]*a[14]-a[4]*a[2]*a[13]-a[12]*a[1]*a[6]+a[12]*a[2]*a[5];
  inv[3]=-a[1]*a[6]*a[11]+a[1]*a[7]*a[10]+a[5]*a[2]*a[11]-a[5]*a[3]*a[10]-a[9]*a[2]*a[7]+a[9]*a[3]*a[6];
  inv[7]=a[0]*a[6]*a[11]-a[0]*a[7]*a[10]-a[4]*a[2]*a[11]+a[4]*a[3]*a[10]+a[8]*a[2]*a[7]-a[8]*a[3]*a[6];
  inv[11]=-a[0]*a[5]*a[11]+a[0]*a[7]*a[9]+a[4]*a[1]*a[11]-a[4]*a[3]*a[9]-a[8]*a[1]*a[7]+a[8]*a[3]*a[5];
  inv[15]=a[0]*a[5]*a[10]-a[0]*a[6]*a[9]-a[4]*a[1]*a[10]+a[4]*a[2]*a[9]+a[8]*a[1]*a[6]-a[8]*a[2]*a[5];
  let det=a[0]*inv[0]+a[1]*inv[4]+a[2]*inv[8]+a[3]*inv[12]; det=1/det; for(let i=0;i<16;i++) inv[i]*=det; return inv;
}
const norm3=v=>{const l=Math.hypot(...v)||1;return v.map(c=>c/l);};
const cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub3=(a,b)=>a.map((x,i)=>x-b[i]);
function eyeOf(){const c=S.cam;return [c.target[0]+c.dist*Math.cos(c.pitch)*Math.cos(c.yaw),c.target[1]+c.dist*Math.cos(c.pitch)*Math.sin(c.yaw),c.target[2]+c.dist*Math.sin(c.pitch)];}
function viewMat(){
  const c=S.cam,e=eyeOf(),f=norm3(c.target.map((t,i)=>t-e[i])),s=norm3(cross3(f,[0,0,1])),u=cross3(s,f);
  const o=new Float32Array(16);o[0]=s[0];o[4]=s[1];o[8]=s[2];o[1]=u[0];o[5]=u[1];o[9]=u[2];o[2]=-f[0];o[6]=-f[1];o[10]=-f[2];
  o[12]=-(s[0]*e[0]+s[1]*e[1]+s[2]*e[2]);o[13]=-(u[0]*e[0]+u[1]*e[1]+u[2]*e[2]);o[14]=(f[0]*e[0]+f[1]*e[1]+f[2]*e[2]);o[15]=1;return o;
}
function mvp(){const R=M?M.radius:100;return mul(persp(0.8,canvas.width/canvas.height,Math.max(.1,S.cam.dist/500),S.cam.dist+R*4),viewMat());}
const toLocal = p => [p.x-D.org[0],p.y-D.org[1],p.z-D.org[2]];

// ================================================================ scene buffers
function surfColor(s){
  const g=s.groups.find(n=>!S.hidden.has(n))||s.groups[0];
  if(!g) return [0.9,0.2,0.6];
  const f=D.fam.get(g);
  if(S.colorMode==='fam') return famCol(g);
  if(S.colorMode==='classe') return f?classCol(f.classe):[.5,.5,.5];
  const v=famMetric(f,S.colorMode); if(v==null) return [.35,.37,.4];
  const [lo,hi]=S.range; return ramp(hi>lo?(v-lo)/(hi-lo):.5);
}
function groupSurfaces(name){
  const g=M.geo.groups.find(x=>x.name===name); if(!g) return [];
  if(g.kind==='Surface') return g.ids.filter(i=>M.surfaces.has(i));
  return [...(g.surfs||[])].filter(i=>M.surfaces.has(i));
}
function groupArea(name){ return groupSurfaces(name).reduce((a,i)=>a+M.surfaces.get(i).area,0); }
function highlightSet(){
  if(S.checkSet) return new Set(S.checkSet);
  const f=S.hoverFam||S.selFam; return f? new Set(groupSurfaces(f)) : null;
}
const visible = s => s.groups.length? s.groups.some(g=>!S.hidden.has(g)) : !S.hidden.has('__none');
function rebuild(){
  if(!M) return;
  S.range=metricRange(S.colorMode);
  const hl=highlightSet(), tv=[], lv=[], seen=new Set(), pts=new Map(), lns=new Map(), g=D.geo;
  const liveSet=S.liveConf&&S.liveConf.length?conflictEntities(S.liveConf).surfs:new Set();
  for(const s of M.surfaces.values()){
    if(s.empty||!visible(s)) continue;
    let c=surfColor(s);
    const isSel=S.selSurfs.has(s.id), isHov=s.id===S.hoverSurf;
    if(hl){ c = hl.has(s.id)? c.map(x=>Math.min(1,x*1.15+.12)) : c.map(x=>x*.28+.06); }
    if(s.dev>PLANAR_TOL&&!isSel) c=[1,.2,.2];
    if(S.liveConf&&S.liveConf.length&&liveSet.has(s.id)&&!isSel) c=[1,.1,.55];
    if(isSel) c=[1,.85,.1]; else if(isHov) c=c.map(x=>Math.min(1,x*.6+.4));
    const idc=[((s.id+1)&255)/255,(((s.id+1)>>8)&255)/255,(((s.id+1)>>16)&255)/255];
    for(let i=0;i<s.tris.length;i++){ const p=s.P[s.tris[i]]; tv.push(p[0],p[1],p[2],...s.normal,...c,...idc); }
    s.verts.forEach((v,i)=>{ if(!pts.has(v)) pts.set(v,s.P[i]); });
    if(edit()) s.lines.forEach(l=>{ if(!lns.has(l)) lns.set(l,1); });
    if(S.showEdges){
      const ec = isSel? [1,1,1] : hl&&!hl.has(s.id)? [.1,.11,.13] : [.07,.08,.1];
      for(const ring of s.rings) for(let i=0;i<ring.length;i++){
        const ia=ring[i], ib=ring[(i+1)%ring.length], a=s.P[ia], b=s.P[ib];
        const k=Math.min(s.verts[ia],s.verts[ib])+'_'+Math.max(s.verts[ia],s.verts[ib]);
        if(!isSel){ if(seen.has(k)) continue; seen.add(k); }
        lv.push(...a,0,0,1,...ec,0,0,0, ...b,0,0,1,...ec,0,0,0); }
    }
  }
  S.visPts=[...pts].map(([id,p])=>({id,p}));
  S.visLines=[...lns.keys()].map(id=>{ const ln=g.L.get(id); if(!ln) return null; const a=g.P.get(ln[0]),b=g.P.get(ln[1]); return a&&b?{id,a:toLocal(a),b:toLocal(b)}:null; }).filter(Boolean);
  nTri=tv.length/12; nLine=lv.length/12;
  gl.bindBuffer(gl.ARRAY_BUFFER,triBuf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(tv),gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER,lineBuf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(lv),gl.DYNAMIC_DRAW);
  updateLegend(); draw();
}
function bindAttr(buf){gl.bindBuffer(gl.ARRAY_BUFFER,buf);let o=0;for(const n of ['aP','aN','aC','aI']){gl.enableVertexAttribArray(A[n]);gl.vertexAttribPointer(A[n],3,gl.FLOAT,false,48,o);o+=12;}}
// edit overlay: points (billboards via GL points) + selected/hovered lines (view-facing ribbons)
function clColor(id){ const v=effCL(id); if(v==null||v>=1e9) return [.55,.55,.6]; const [lo,hi]=S.clRange||[1,2]; return ramp(hi>lo?(Math.log(v)-Math.log(lo))/(Math.log(hi)-Math.log(lo)):.5); }
function drawOverlay(){
  const g=D.geo, eye=eyeOf(), pushPt=(arr,p,c)=>arr.push(p[0],p[1],p[2],0,0,1,c[0],c[1],c[2],0,0,0);
  const plain=[],sel=[],hov=[],rib=[];
  const meshTab=edit()&&S.tab==='mesh';
  if(meshTab){ let lo=Infinity,hi=-Infinity; for(const id of g.P.keys()){ const v=effCL(id); if(v!=null&&v<1e9){lo=Math.min(lo,v);hi=Math.max(hi,v);} } S.clRange=lo<=hi?[lo,hi]:[1,2]; }
  for(const {id,p} of S.visPts||[]){
    if(S.selPoints.has(id)) pushPt(sel,p,[1,.62,.26]); else if(id===S.hoverPoint) pushPt(hov,p,[1,1,1]);
    else if(S.filter==='point'||S.tool==='addLine'||meshTab||S.tool==='addPoint') pushPt(plain,p,meshTab?clColor(id):[.8,.85,.95]);
  }
  const w=S.cam.dist*0.0022;
  const addRib=(l,c)=>{ const d=norm3(sub3(l.b,l.a)); const mid=l.a.map((x,i)=>(x+l.b[i])/2); const v=norm3(sub3(eye,mid)); let sd=cross3(d,v); sd=norm3(sd).map(x=>x*w);
    const q=[l.a.map((x,i)=>x-sd[i]),l.a.map((x,i)=>x+sd[i]),l.b.map((x,i)=>x+sd[i]),l.b.map((x,i)=>x-sd[i])]; for(const k of [0,1,2,0,2,3]) pushPt(rib,q[k],c); };
  const lineById=new Map((S.visLines||[]).map(l=>[l.id,l]));
  { const ids=S.filter==='point'&&S.selPoints.size?[...S.selPoints]:S.filter==='line'&&S.selLines.size?pointsOfLines([...S.selLines]):null;
    if(ids&&ids.length&&ids.every(i=>g.P.has(i))){ const ax=S.ptAxis, u=ax==='x'?[1,0,0]:ax==='y'?[0,1,0]:[0,0,1], col=ax==='x'?[1,.3,.3]:ax==='y'?[.4,1,.4]:[.4,.6,1], Ln=Math.max(3,S.cam.dist*0.07), c=[0,1,2].map(k=>ids.reduce((a,p)=>a+lp(p)[k],0)/ids.length);
      const A=c.map((v,i)=>v-u[i]*Ln), B=c.map((v,i)=>v+u[i]*Ln); addRib({a:A,b:B},col); pushPt(hov,B,col); } }
  if(S.selSurfs.size>=1){ const s=M.surfaces.get([...S.selSurfs][0]); if(s&&!s.empty){ const ax=S.surfAxis, u=ax==='normal'?s.normal:ax==='x'?[1,0,0]:ax==='y'?[0,1,0]:[0,0,1], col=ax==='x'?[1,.3,.3]:ax==='y'?[.4,1,.4]:ax==='z'?[.4,.6,1]:[0.2,0.9,1], Ln=Math.max(3,S.cam.dist*0.07);
      const A=s.centroid.map((v,i)=>v-u[i]*Ln), B=s.centroid.map((v,i)=>v+u[i]*Ln); addRib({a:A,b:B},col); pushPt(hov,B,col); } }
  for(const id of S.selLines){ const l=lineById.get(id); if(l) addRib(l,[1,.62,.26]); }
  if(S.hoverLine!=null&&!S.selLines.has(S.hoverLine)){ const l=lineById.get(S.hoverLine); if(l) addRib(l,[1,1,1]); }
  const cm=conflictMarkers(); if(cm&&cm.curPt){ const Ln=Math.max(3,S.cam.dist*0.12); addRib({a:cm.curPt,b:[cm.curPt[0],cm.curPt[1],cm.curPt[2]+Ln]},cm.curCol); }
  gl.uniform1f(U.uFlat,1);
  gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2,-2);
  if(rib.length){ gl.bindBuffer(gl.ARRAY_BUFFER,ovBuf); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(rib),gl.DYNAMIC_DRAW); bindAttr(ovBuf); gl.drawArrays(gl.TRIANGLES,0,rib.length/12); }
  gl.disable(gl.POLYGON_OFFSET_FILL);
  gl.uniform1f(U.uRound,1);
  const dp=(arr,size)=>{ if(!arr.length) return; gl.uniform1f(U.uPS,size); gl.bindBuffer(gl.ARRAY_BUFFER,ovBuf); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(arr),gl.DYNAMIC_DRAW); bindAttr(ovBuf); gl.drawArrays(gl.POINTS,0,arr.length/12); };
  dp(plain,5); dp(sel,10); dp(hov,12);
  if(cm){ gl.disable(gl.DEPTH_TEST); dp(cm.pts,9); if(cm.curPt){ dp(cm.cur,22); const inner=[]; inner.push(...cm.curPt,0,0,1,...cm.curCol,0,0,0); dp(inner,14); } gl.enable(gl.DEPTH_TEST); }
  gl.uniform1f(U.uRound,0); gl.uniform1f(U.uFlat,0); gl.uniform1f(U.uPS,1);
}
function render(pick){
  gl.viewport(0,0,canvas.width,canvas.height);
  gl.clearColor(...(pick?[0,0,0,1]:[.078,.09,.11,1]));gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);gl.useProgram(prog);
  gl.uniformMatrix4fv(U.uM,false,mvp());gl.uniform1f(U.uClip,S.clipZ);gl.uniform1f(U.uPick,pick?1:0);gl.uniform1f(U.uPS,1);gl.uniform1f(U.uFlat,0);gl.uniform1f(U.uRound,0);
  const e=eyeOf(),L=norm3(e.map((x,i)=>x-S.cam.target[i]));gl.uniform3fv(U.uL,L);
  if(!pick&&S.showGrid&&M) drawGrid();
  gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1,1);bindAttr(triBuf);gl.drawArrays(gl.TRIANGLES,0,nTri);gl.disable(gl.POLYGON_OFFSET_FILL);
  if(!pick&&S.showEdges&&nLine){bindAttr(lineBuf);gl.drawArrays(gl.LINES,0,nLine);}
  if(!pick&&edit()) drawOverlay();
  if(!pick&&M){ setGridVisibility(S.showGrid); if(S.showGrid){ drawAxes(); drawGizmo(); updateAxisLabels(); } }
}
let raf=0;function draw(){ if(!M||raf) return; raf=requestAnimationFrame(()=>{raf=0;resize();gl.bindFramebuffer(gl.FRAMEBUFFER,null);render(false);}); }
function pickSurface(x,y){
  resize();gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);render(true);
  const r=devicePixelRatio||1,px=new Uint8Array(4);gl.readPixels(x*r|0,canvas.height-(y*r|0)-1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  const id=px[0]+(px[1]<<8)+(px[2]<<16)-1; return id>=0&&M.surfaces.has(id)?id:null;
}
function projector(mat){
  const m=mat||mvp(), W=canvas.clientWidth, H=canvas.clientHeight;
  return p=>{ const x=m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12], y=m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13], z=m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14], w=m[3]*p[0]+m[7]*p[1]+m[11]*p[2]+m[15];
    if(w<=1e-6) return null; return [(x/w*.5+.5)*W,(1-(y/w*.5+.5))*H,z/w]; };
}
function pickPoint(x,y){
  const pr=projector(); let best=null,bs=1e9;
  for(const {id,p} of S.visPts||[]){ if(p[2]>S.clipZ) continue; const q=pr(p); if(!q) continue; const d=Math.hypot(q[0]-x,q[1]-y); if(d>11) continue; const sc=d+(q[2]+1)*3; if(sc<bs){bs=sc;best=id;} }
  return best;
}
function pickLine(x,y){
  const pr=projector(); let best=null,bs=1e9;
  for(const l of S.visLines||[]){ if(l.a[2]>S.clipZ&&l.b[2]>S.clipZ) continue; const a=pr(l.a),b=pr(l.b); if(!a||!b) continue;
    const dx=b[0]-a[0],dy=b[1]-a[1],L2=dx*dx+dy*dy; let t=L2?((x-a[0])*dx+(y-a[1])*dy)/L2:0; t=Math.max(0,Math.min(1,t));
    const d=Math.hypot(a[0]+t*dx-x,a[1]+t*dy-y); if(d>7) continue; const sc=d+((a[2]+b[2])/2+1)*3; if(sc<bs){bs=sc;best=l.id;} }
  return best;
}
function rayAt(x,y){
  const iv=inv4(mvp()), W=canvas.clientWidth,H=canvas.clientHeight, nx=x/W*2-1, ny=1-y/H*2;
  const un=z=>{ const v=[nx,ny,z,1], o=[0,0,0,0]; for(let r=0;r<4;r++) o[r]=iv[r]*v[0]+iv[4+r]*v[1]+iv[8+r]*v[2]+iv[12+r]*v[3]; return [o[0]/o[3],o[1]/o[3],o[2]/o[3]]; };
  const a=un(-1), b=un(1); return {o:a,d:norm3(sub3(b,a))};
}
function rayPlane(ray,n,p0){ const dn=ray.d[0]*n[0]+ray.d[1]*n[1]+ray.d[2]*n[2]; if(Math.abs(dn)<1e-9) return null; const t=((p0[0]-ray.o[0])*n[0]+(p0[1]-ray.o[1])*n[1]+(p0[2]-ray.o[2])*n[2])/dn; if(t<0) return null; return ray.o.map((v,i)=>v+ray.d[i]*t); }

// ================================================================ camera + input
function fit(ids){
  if(!M) return; let mn=[1e300,1e300,1e300],mx=[-1e300,-1e300,-1e300];
  const list=ids&&ids.length?ids.map(i=>M.surfaces.get(i)).filter(Boolean):[...M.surfaces.values()].filter(s=>visible(s)&&!s.empty);
  if(!list.length) return;
  for(const s of list) for(const p of s.P) for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],p[k]);mx[k]=Math.max(mx[k],p[k]);}
  S.cam.target=mn.map((a,k)=>(a+mx[k])/2);
  S.cam.dist=Math.max(5,Math.hypot(mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2])*1.05);draw();
}
function view(v){ if(!M) return; if(v==='origin'){ const O=originLocal(); S.cam.target=O.slice(); S.cam.dist=500; S.cam.pitch=.6; S.cam.yaw=-.8; draw(); return; } if(v==='top'){S.cam.pitch=Math.PI/2-1e-3;S.cam.yaw=-Math.PI/2;fit();} else if(v==='iso'){S.cam.pitch=.6;S.cam.yaw=-.8;fit();} else fit(); }
let drag=null, hoverRaf=0;
function refreshSurfaces(sids){
  for(const sid of sids){ const ns=makeSurface(D.geo,D.org,sid); if(ns) M.surfaces.set(sid,ns); else M.surfaces.delete(sid); }
  linkModel(M);
}
function startPointDrag(id,x,y,ev){
  const ids = S.selPoints.has(id)? [...S.selPoints] : [id];
  if(!S.selPoints.has(id)){ S.selPoints=new Set([id]); }
  const start=new Map(ids.map(i=>[i,{...D.geo.P.get(i)}]));
  const p0=toLocal(D.geo.P.get(id)), ray=rayAt(x,y), hit=rayPlane(ray,[0,0,1],p0)||p0;
  const pd={kind:'point',ids,primary:id,start,hit,z0:p0[2],sy:y,started:false,moved:false,planes:capturePlanes(ids)};
  { const axis=S.ptAxis, u=axis==='x'?[1,0,0]:axis==='y'?[0,1,0]:[0,0,1]; pd.axis=axis; pd.u=u; pd.c0=p0.slice(); const t0=lineParam(ray,pd.c0,u); pd.t0=t0===null?0:t0; }
  return pd;
}
// plain-language description of a displacement (metres)
const humanDist = v => v<1 ? (v*100).toFixed(1)+' cm' : v.toFixed(2)+' m';
function humanMove(dx,dy,dz){
  const parts=[], f=v=>Math.abs(v)<1 ? (Math.abs(v)*100).toFixed(0)+' cm' : Math.abs(v).toFixed(2)+' m';
  if(Math.abs(dx)>=0.005) parts.push(f(dx)+' toward '+(dx>0?'+x':'−x'));
  if(Math.abs(dy)>=0.005) parts.push(f(dy)+' toward '+(dy>0?'+y':'−y'));
  parts.push(Math.abs(dz)<0.005 ? 'height unchanged' : (dz>0?'raised ':'lowered ')+f(dz));
  return parts.join(', ');
}
// drag a whole line (its two end points) or the selected surface(s) (all their corners)
// parameter t of the point on the line (c0 + t*n) that is closest to the mouse ray; null if the ray is parallel to n
function lineParam(ray,c0,n){
  const w=v3.sub(ray.o,c0), b=v3.dot(ray.d,n), d=v3.dot(ray.d,w), e=v3.dot(n,w), den=1-b*b; if(den<1e-6) return null;
  return (e-b*d)/den;
}
function startEntityDrag(kind,id,x,y){
  let ids, z0, label;
  if(kind==='line'){
    if(!S.selLines.has(id)) S.selLines=new Set([id]);
    const lines=[...S.selLines]; ids=pointsOfLines(lines);
    z0=ids.reduce((a,p)=>a+lp(p)[2],0)/ids.length; label=lines.length>1?lines.length+' lines ('+ids.length+' points)':'Line '+id+' (2 points)';
  } else {
    const sf=[...S.selSurfs]; ids=pointsOfSurfaces(sf); const s0=M.surfaces.get(id);
    z0=s0?s0.centroid[2]:0; label=sf.length>1?sf.length+' surfaces ('+ids.length+' points)':'Surface '+id+' ('+ids.length+' points)';
  }
  ids=ids.filter(i=>D.geo.P.has(i)); if(!ids.length) return null;
  const ray=rayAt(x,y), hit=rayPlane(ray,[0,0,1],[0,0,z0]); if(!hit) return null;
  const pd={kind,ids,primary:ids[0],label,start:new Map(ids.map(i=>[i,{...D.geo.P.get(i)}])),hit,z0,sy:y,started:false,moved:false,planes:capturePlanes(ids)};
  if(kind==='surface'){ const s0=M.surfaces.get(id); if(s0){ const axis=S.surfAxis; pd.axis=axis; pd.u=axis==='normal'?s0.normal.slice():axis==='x'?[1,0,0]:axis==='y'?[0,1,0]:[0,0,1]; pd.c0=s0.centroid.slice(); const t0=lineParam(ray,pd.c0,pd.u); pd.t0=t0===null?0:t0; } }
  if(kind==='line'){ const axis=S.ptAxis, u=axis==='x'?[1,0,0]:axis==='y'?[0,1,0]:[0,0,1]; pd.axis=axis; pd.u=u; pd.c0=[0,1,2].map(k=>ids.reduce((a,p)=>a+lp(p)[k],0)/ids.length); const t0=lineParam(ray,pd.c0,u); pd.t0=t0===null?0:t0; }
  return pd;
}
function applyPointDrag(d,x,y,alt){
  let dx=0,dy=0,dz=0;
  const per=2*S.cam.dist*Math.tan(.4)/canvas.clientHeight;
  if(d.u){   // a surface: movement is locked to ONE direction (x, y, z or its normal)
    const tt=lineParam(rayAt(x,y),d.c0,d.u), dist=tt===null?(d.sy-y)*per:tt-d.t0; dx=d.u[0]*dist; dy=d.u[1]*dist; dz=d.u[2]*dist; d.modeNow=d.axis;
  } else if(alt){ dz=(d.sy-y)*per; }
  else { const h=rayPlane(rayAt(x,y),[0,0,1],[0,0,d.z0]); if(!h) return; dx=h[0]-d.hit[0]; dy=h[1]-d.hit[1]; }
  if(!d.started){ checkpoint(); d.started=true; }
  for(const [id,s] of d.start){ const p=D.geo.P.get(id); p.x=s.x+dx; p.y=s.y+dy; p.z=s.z+dz; }
  const sids=new Set(); for(const id of d.ids) for(const s of (M.pointSurfs.get(id)||[])) sids.add(s);
  refreshSurfaces([...sids]); d.moved=true;
  if(S.blockInter&&performance.now()-(d.lastChk||0)>140){ d.lastChk=performance.now(); const ps=new Set(d.ids), ln=new Set([...D.geo.L].filter(([k,[a,b]])=>ps.has(a)||ps.has(b)).map(([k])=>k));
    const f=findConflicts(D.geo,D.org,M,{lines:ln,surfs:new Set(sids),points:ps,vols:new Set()}), old=confKeySet(); S.liveConf=f.filter(c=>!old.has(c.key)); }
  rebuild();
  // live readout: distance from where the drag started and from the loaded file
  const pr=D.geo.P.get(d.primary), st=d.start.get(d.primary), o=disp(d.primary);
  const ddx=pr.x-st.x, ddy=pr.y-st.y, ddz=pr.z-st.z, hud=$('#hud');
  const mv=Math.hypot(ddx,ddy,ddz), first=o&&Math.abs(o.d-mv)<0.001;
  hud.innerHTML='<b>'+(d.label||('Point '+d.primary+(d.ids.length>1?' (+'+(d.ids.length-1)+' more)':'')))+'</b>\n'+
    (first||!o? 'Moved <b>'+humanDist(mv)+'</b>'+(o?' from its original position':'')+'\n  '+humanMove(ddx,ddy,ddz)+(o?'':'\nNew point (not in the original file)')
    : 'Moved <b>'+humanDist(mv)+'</b> since you grabbed it\n  '+humanMove(ddx,ddy,ddz)+'\n'+(o.d<0.0005?'Back at its original position':'Now <b>'+humanDist(o.d)+'</b> from where it was in the file\n  '+humanMove(o.dx,o.dy,o.dz)));
  if(d.u) hud.innerHTML+=String.fromCharCode(10)+'<span class="num">locked to the '+({x:'x axis',y:'y axis',z:'z axis (vertical)',normal:'surface normal'})[d.modeNow]+'</span>';
  if(S.liveConf&&S.liveConf.length) hud.innerHTML+='\n<span class="warn">⚠ '+S.liveConf[0].msg+(S.liveConf.length>1?' (+'+(S.liveConf.length-1)+' more)':'')+' — will be undone on release</span>';
  hud.style.display='block'; hud.style.left=Math.min(x+18,canvas.clientWidth-360)+'px'; hud.style.top=(y+18)+'px';
}
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('pointerdown',e=>{
  if(!M) return; try{canvas.setPointerCapture(e.pointerId);}catch(_){}
  const r=canvas.getBoundingClientRect(), x=e.clientX-r.left, y=e.clientY-r.top;
  drag={x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,pan:e.button!==0,moved:false,pd:null,btn:e.button};
  if(edit()&&!S.tool&&e.button===0&&!e.shiftKey&&!e.ctrlKey){
    if(S.filter==='point'){ const id=pickPoint(x,y); if(id!=null) drag.pd=startPointDrag(id,x,y,e); }
    else if(S.filter==='line'){ const id=pickLine(x,y); if(id!=null) drag.pd=startEntityDrag('line',id,x,y); }
    else { const id=pickSurface(x,y); if(id!=null&&S.selSurfs.has(id)) drag.pd=startEntityDrag('surface',id,x,y); }   // surfaces: select first, then drag
  }
});
canvas.addEventListener('pointermove',e=>{
  if(!M) return;
  const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  if(drag){
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;
    if(Math.abs(e.clientX-drag.sx)+Math.abs(e.clientY-drag.sy)>4) drag.moved=true;
    $('#tip').style.display='none';
    if(drag.pd){ if(drag.moved) applyPointDrag(drag.pd,x,y,e.altKey); return; }
    const c=S.cam;
    if(drag.pan){
      const eye=eyeOf(),f=norm3(c.target.map((t,i)=>t-eye[i])),s=norm3(cross3(f,[0,0,1])),u=cross3(s,f),k=c.dist*.0012;
      for(let i=0;i<3;i++)c.target[i]+=(-s[i]*dx+u[i]*dy)*k;
    } else { c.yaw-=dx*.006; c.pitch=Math.max(-1.55,Math.min(1.55,c.pitch+dy*.006)); }
    draw(); return;
  }
  if(hoverRaf) return; hoverRaf=requestAnimationFrame(()=>{hoverRaf=0; hoverAt(x,y);});
});
function hoverAt(x,y){
  const tip=$('#tip'); let txt=null, changed=false;
  const wantSurf = !edit() || S.filter==='surface' && !S.tool;
  const hs = wantSurf? pickSurface(x,y) : null; if(hs!==S.hoverSurf){ S.hoverSurf=hs; changed=true; }
  if(wantSurf&&hs!=null){ const s=M.surfaces.get(hs); txt=`Surface #${hs} · ${s.groups.join(' + ')||'(no group)'} · ${s.area.toFixed(1)} m²`; }
  let hp=null,hl=null;
  if(edit()&&(S.filter==='point'||S.tool==='addLine')){ hp=pickPoint(x,y); if(hp!=null){ const p=D.geo.P.get(hp); const c=effCL(hp); txt=`Point #${hp} · (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})${c!=null?' · cl '+c:''}${(()=>{const q=disp(hp);return q&&q.d>1e-6?' · moved '+q.d.toFixed(3)+' m':'';})()}`; } }
  if(edit()&&S.filter==='line'&&!S.tool){ hl=pickLine(x,y); if(hl!=null){ const [a,b]=D.geo.L.get(hl); const pa=P3(a),pb=P3(b); txt=`Line #${hl} · ${a}→${b} · ${Math.hypot(...sub3(pa,pb)).toFixed(2)} m`; } }
  if(hp!==S.hoverPoint||hl!==S.hoverLine){ S.hoverPoint=hp; S.hoverLine=hl; if(!changed) draw(); }
  if(changed) rebuild();
  if(txt){ tip.textContent=txt; tip.style.left=(x+14)+'px'; tip.style.top=(y+14)+'px'; tip.style.display='block'; } else tip.style.display='none';
}
canvas.addEventListener('pointerup',e=>{
  const d=drag; drag=null; $('#hud').style.display='none'; S.liveConf=null; if(!d||!M) return;
  const r=canvas.getBoundingClientRect(), x=e.clientX-r.left, y=e.clientY-r.top;
  if(d.pd){ if(d.pd.moved){ const sids=surfacesOfPoints(d.pd.ids), rep=autoSplit(sids,new Set(d.pd.ids),d.pd.planes); reportSplit(rep); edited(rep.length?{model:true}:{}); } else { onPick(x,y,e); } return; }
  if(!d.moved&&d.btn===0) onPick(x,y,e);
});
canvas.addEventListener('dblclick',e=>{ if(S.selSurfs.size) fit([...S.selSurfs]); });
canvas.addEventListener('wheel',e=>{e.preventDefault();S.cam.dist=Math.max(1,S.cam.dist*Math.exp(e.deltaY*.0012));draw();},{passive:false});
canvas.addEventListener('pointerleave',()=>{ $('#tip').style.display='none'; if(S.hoverSurf!=null||S.hoverPoint!=null||S.hoverLine!=null){S.hoverSurf=S.hoverPoint=S.hoverLine=null;rebuild();}});
addEventListener('resize',draw);

function toggleSel(set,id,additive){ if(id==null){ if(!additive) set.clear(); return; } if(additive){ set.has(id)?set.delete(id):set.add(id); } else { set.clear(); set.add(id); } }
function onPick(x,y,e){
  const additive=e.ctrlKey||e.shiftKey||e.metaKey;
  if(profMode()){   // Surface Profiles: pick surfaces (Ctrl/Shift adds, Alt adds the connected coplanar patch)
    const id=pickSurface(x,y);
    if(e.altKey&&id!=null){ const grown=growCoplanar([id]); if(!additive) S.selSurfs.clear(); for(const i of grown) S.selSurfs.add(i); }
    else toggleSel(S.selSurfs,id,additive);
    S.selSurf=id!=null&&S.selSurfs.has(id)?id:(S.selSurfs.size?[...S.selSurfs].pop():null);
    S.selFam=S.selSurf!=null?(M.surfaces.get(S.selSurf).groups[0]||null):null; S.editFam=S.selFam||S.editFam;
    S.checkSet=null; S.propNew=false; renderSide(); renderInspector(); rebuild(); return;
  }
  if(!edit()) return;
  if(S.tool==='addPoint'){
    const sid=pickSurface(x,y), ray=rayAt(x,y); let hit=null;
    if(sid!=null){ const s=M.surfaces.get(sid); hit=rayPlane(ray,s.normal,s.centroid); }
    if(!hit) hit=rayPlane(ray,[0,0,1],[0,0,S.cam.target[2]]);
    if(!hit){ toast('Could not place a point there'); return; }
    checkpoint(); const id=addPoint(hit[0]+D.org[0],hit[1]+D.org[1],hit[2]+D.org[2]); S.selPoints=new Set([id]); edited({}); toast(`Point ${id} added`); return;
  }
  if(S.tool==='addLine'){
    const id=pickPoint(x,y); if(id==null) return;
    if(S.toolA==null){ S.toolA=id; S.selPoints=new Set([id]); }
    else if(S.toolA!==id){ const before=D.geo.L.size; checkpoint(); const lid=addLine(S.toolA,id); if(D.geo.L.size===before){ S.undo.pop(); toast(`Line ${lid} already exists`); } else toast(`Line ${lid} added`); S.toolA=id; S.selPoints=new Set([id]); S.selLines=new Set([lid]); edited({}); return; }
    updateToolHint(); draw(); renderInspector(); return;
  }
  if(S.filter==='surface'){ const id=pickSurface(x,y); toggleSel(S.selSurfs,id,additive); S.selSurf=id!=null?id:(S.selSurfs.size?[...S.selSurfs].pop():null); if(S.selSurf!=null){ const s=M.surfaces.get(S.selSurf); if(s&&s.groups[0]) S.selFam=s.groups[0]; } S.checkSet=null; }
  else if(S.filter==='line'){ toggleSel(S.selLines,pickLine(x,y),additive); }
  else toggleSel(S.selPoints,pickPoint(x,y),additive);
  renderInspector(); renderSide(); rebuild();
}

// ================================================================ background grid + X/Y/Z markers
const gridBuf=gl.createBuffer(), axBuf=gl.createBuffer();
const BG=[.078,.09,.11], AXC={x:[1,.33,.33],y:[.4,.9,.4],z:[.38,.58,1]};
function niceStep(v){ const p=Math.pow(10,Math.floor(Math.log10(v))), m=v/p; return Math.max(0.5,(m<1.5?1:m<3.5?2:m<7.5?5:10)*p); }
// horizontal grid on the ground plane. Lines sit on round ABSOLUTE coordinates (multiples of the step) and fade out with distance.
function drawGrid(){
  const step=niceStep(S.cam.dist/9), half=step*34, zc=-0.03, org=D.org, tx=S.cam.target[0]+org[0], ty=S.cam.target[1]+org[1], arr=[];
  const push=(x,y,f,major,axis)=>{ const base=axis==='x'?[.75,.28,.28]:axis==='y'?[.3,.62,.3]:major?[.36,.4,.48]:[.2,.23,.28], c=BG.map((b,i)=>b+(base[i]-b)*f); arr.push(x,y,zc,0,0,1,c[0],c[1],c[2],0,0,0); };
  const fade=(dx,dy)=>Math.max(0,1-Math.hypot(dx,dy)/(half*1.15));
  for(let k=Math.ceil((tx-half)/step);k<=Math.floor((tx+half)/step);k++){ const x=k*step-org[0], major=k%5===0, n=8, ax=k===0?'y':null;
    for(let i=0;i<n;i++){ const y0=S.cam.target[1]-half+2*half*i/n, y1=S.cam.target[1]-half+2*half*(i+1)/n; push(x,y0,fade(x-S.cam.target[0],y0-S.cam.target[1]),major,ax); push(x,y1,fade(x-S.cam.target[0],y1-S.cam.target[1]),major,ax); } }
  for(let k=Math.ceil((ty-half)/step);k<=Math.floor((ty+half)/step);k++){ const y=k*step-org[1], major=k%5===0, n=8, ax=k===0?'x':null;
    for(let i=0;i<n;i++){ const x0=S.cam.target[0]-half+2*half*i/n, x1=S.cam.target[0]-half+2*half*(i+1)/n; push(x0,y,fade(x0-S.cam.target[0],y-S.cam.target[1]),major,ax); push(x1,y,fade(x1-S.cam.target[0],y-S.cam.target[1]),major,ax); } }
  gl.uniform1f(U.uFlat,1); gl.bindBuffer(gl.ARRAY_BUFFER,gridBuf); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(arr),gl.DYNAMIC_DRAW); bindAttr(gridBuf); gl.drawArrays(gl.LINES,0,arr.length/12); gl.uniform1f(U.uFlat,0);
  const gi=$('#gridinfo'); const dist=Math.hypot(org[0],org[1],org[2]), far=dist>20000?(dist/1000).toFixed(0)+' km':dist.toFixed(0)+' m';
  gi.textContent='grid '+step+' m (bold every '+step*5+' m) · XYZ axes at the coordinate origin 0, 0, 0 — '+far+' from the model centre (press Origin to go there)';
}
// the true coordinate origin (0, 0, 0) expressed in the model's local frame
const originLocal = () => [-D.org[0],-D.org[1],-D.org[2]];
// own projection for the axes: the origin can be a thousand kilometres from the model, so it needs its own near/far planes
function axesFrame(){
  const O=originLocal(), e=eyeOf(), d=Math.max(1,Math.hypot(e[0]-O[0],e[1]-O[1],e[2]-O[2])), L=Math.max(5,d*0.035), w=d*0.0026;
  const f=norm3(S.cam.target.map((t,i)=>t-e[i])), ahead=(O[0]-e[0])*f[0]+(O[1]-e[1])*f[1]+(O[2]-e[2])*f[2]>0;
  const m=mul(persp(0.8,canvas.width/canvas.height,Math.max(.05,d/2000),d+L*6),viewMat());
  return {O,e,d,L,w,m,ahead};
}
// X / Y / Z axes at 0,0,0 (view-facing ribbons, constant thickness)
function drawAxes(){
  const F=axesFrame(); S.axF=F; if(!F.ahead) return;
  const arr=[], push=(p,c)=>arr.push(p[0],p[1],p[2],0,0,1,c[0],c[1],c[2],0,0,0);
  for(const [k,u] of [['x',[1,0,0]],['y',[0,1,0]],['z',[0,0,1]]]){ const A=F.O, B=A.map((v,i)=>v+u[i]*F.L), mid=A.map((v,i)=>v+u[i]*F.L/2), vv=norm3(sub3(F.e,mid)), sd=norm3(cross3(u,vv)).map(x=>x*F.w);
    const q=[A.map((x,i)=>x-sd[i]),A.map((x,i)=>x+sd[i]),B.map((x,i)=>x+sd[i]),B.map((x,i)=>x-sd[i])]; for(const i of [0,1,2,0,2,3]) push(q[i],AXC[k]); }
  gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(U.uM,false,F.m); gl.uniform1f(U.uClip,1e12); gl.uniform1f(U.uFlat,1);
  gl.bindBuffer(gl.ARRAY_BUFFER,axBuf); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(arr),gl.DYNAMIC_DRAW); bindAttr(axBuf); gl.drawArrays(gl.TRIANGLES,0,arr.length/12);
  gl.uniform1f(U.uFlat,0); gl.uniform1f(U.uClip,S.clipZ);
}
// letters X Y Z at the axis tips + "0, 0, 0" at the origin
function updateAxisLabels(){
  const F=S.axF||axesFrame(), pr=projector(F.m), hide=id=>{ $(id).style.display='none'; };
  const place=(id,p,dx,dy)=>{ const q=F.ahead&&pr(p); const el=$(id); if(!q||q[2]>1||q[0]<-30||q[0]>canvas.clientWidth+30||q[1]<-30||q[1]>canvas.clientHeight+30){ el.style.display='none'; return; } el.style.display='block'; el.style.left=(q[0]+dx)+'px'; el.style.top=(q[1]+dy)+'px'; };
  place('#axO',F.O,8,6);
  for(const [k,u] of [['x',[1,0,0]],['y',[0,1,0]],['z',[0,0,1]]]) place('#ax'+k.toUpperCase(),F.O.map((v,i)=>v+u[i]*F.L*1.1),4,-9);
}
function drawGizmo(){
  const c=$('#gizmo'), g=c.getContext('2d'), W=c.width, H=c.height, R=W*0.34, cx=W/2, cy=H/2, v=viewMat();
  g.clearRect(0,0,W,H); g.fillStyle='rgba(28,32,39,.82)'; g.strokeStyle='#2f3641'; g.beginPath(); g.arc(cx,cy,W/2-2,0,7); g.fill(); g.stroke();
  const ax=[['X',[1,0,0],'#ff5555'],['Y',[0,1,0],'#5fd35f'],['Z',[0,0,1],'#5b8cff']], items=[];
  for(const [l,a,col] of ax) for(const sgn of [1,-1]){ const sx=sgn*(a[0]*v[0]+a[1]*v[4]+a[2]*v[8]), sy=sgn*(a[0]*v[1]+a[1]*v[5]+a[2]*v[9]), dp=sgn*(a[0]*v[2]+a[1]*v[6]+a[2]*v[10]); items.push({l,col,sgn,x:cx+sx*R,y:cy-sy*R,dp}); }
  items.sort((p,q)=>p.dp-q.dp);
  g.font='bold 12px system-ui,sans-serif'; g.textAlign='center'; g.textBaseline='middle';
  for(const it of items){
    g.globalAlpha=it.sgn>0?1:.35; g.strokeStyle=it.col; g.lineWidth=it.sgn>0?2.5:1.5; g.beginPath(); g.moveTo(cx,cy); g.lineTo(it.x,it.y); g.stroke();
    if(it.sgn>0){ g.fillStyle=it.col; g.beginPath(); g.arc(it.x,it.y,8.5,0,7); g.fill(); g.fillStyle='#10141a'; g.fillText(it.l,it.x,it.y+.5); }
    else { g.fillStyle=it.col; g.beginPath(); g.arc(it.x,it.y,3,0,7); g.fill(); } }
  g.globalAlpha=1;
}
function setGridVisibility(on){ for(const id of ['#gizmo','#gridinfo','#axO','#axX','#axY','#axZ']) $(id).style.display=on?'block':'none'; }
