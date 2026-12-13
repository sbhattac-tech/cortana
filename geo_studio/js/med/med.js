// MED mesh conversion and 3D visualisation module
const MED_COLORS=[ '#5b8cff','#ff7fc8','#54d2c9','#ffc857','#ad8cff','#61c96f','#ff8a65','#83aef5','#db89ff','#55c2ff'];
let medData=null, medAz=-55, medEl=32, medZoom=2.6, medPan=[0,0], medLast=null;

function medDownload(name, base64){
  const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  download(name,new Blob([bytes],{type:'application/octet-stream'}));
}

function medCanvasSize(){
  const c=$('#medCanvas'); const r=c.getBoundingClientRect(); const d=devicePixelRatio||1;
  c.width=Math.max(1,Math.round(r.width*d)); c.height=Math.max(1,Math.round(r.height*d));
  return [c.width,c.height];
}

function medDraw(){
  const c=$('#medCanvas'); if(!c||!medData) return;
  const [W,H]=medCanvasSize(), ctx=c.getContext('2d'); ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,W,H);
  ctx.fillStyle='#10141b'; ctx.fillRect(0,0,W,H);
  const nodes=medData.nodes.map(p=>p.slice()); if(!nodes.length)return;
  let lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(const p of nodes)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k]);}
  const center=lo.map((v,k)=>(v+hi[k])/2), span=Math.max(...hi.map((v,k)=>v-lo[k]))||1;
  const az=medAz*Math.PI/180,el=medEl*Math.PI/180;
  const forward=[Math.sin(az)*Math.cos(el),-Math.cos(az)*Math.cos(el),Math.sin(el)];
  const right=[Math.cos(az),Math.sin(az),0], up=[-Math.sin(az)*Math.sin(el),Math.cos(az)*Math.sin(el),Math.cos(el)];
  const scale=Math.min(W,H)/(span*medZoom);
  function project(p){
    const q=[p[0]-center[0],p[1]-center[1],p[2]-center[2]];
    const x=q[0]*right[0]+q[1]*right[1]+q[2]*right[2]+medPan[0]*span;
    const y=q[0]*up[0]+q[1]*up[1]+q[2]*up[2]+medPan[1]*span;
    const z=q[0]*forward[0]+q[1]*forward[1]+q[2]*forward[2];
    return [W/2+x*scale,H*0.52-y*scale,z];
  }
  const names=Object.keys(medData.families); const tris=[];
  names.forEach((name,i)=>{const ti=medData.families[name];for(let j=0;j<ti.length;j++){const t=ti[j].map(i=>project(nodes[i]));tris.push({p:t,c:MED_COLORS[i%MED_COLORS.length],name});}});
  tris.sort((a,b)=>((a.p[0][2]+a.p[1][2]+a.p[2][2])-(b.p[0][2]+b.p[1][2]+b.p[2][2])));
  ctx.lineJoin='round';
  for(const tri of tris){ctx.beginPath();ctx.moveTo(tri.p[0][0],tri.p[0][1]);ctx.lineTo(tri.p[1][0],tri.p[1][1]);ctx.lineTo(tri.p[2][0],tri.p[2][1]);ctx.closePath();ctx.fillStyle=tri.c+'cc';ctx.fill();ctx.strokeStyle='#0a0d12b0';ctx.lineWidth=.5;ctx.stroke();}
  medDrawLegend(names);
}

function medDrawLegend(names){
  const el=$('#medLegend'); if(!el)return;
  el.replaceChildren(...names.map((name,i)=>h('div',{},h('span',{},h('i',{style:'background:'+MED_COLORS[i%MED_COLORS.length]}),name),h('b',{},medData.families[name].length+' tri'))));
}

async function medOpenMed(file){
  const fd=new FormData(); fd.append('med',file,file.name);
  medSetStatus('Reading '+file.name+'…');
  try{
    const r=await fetch('/api/open-med',{method:'POST',body:fd}); const d=await r.json(); if(!r.ok)throw new Error(d.error||'MED import failed'); medData=d; medRenderData(); medSetStatus('Loaded '+file.name);
  }catch(e){medSetStatus('MED error: '+e.message+' — run med_server.py for MED support');}
}

async function medConvertGeo(file){
  const fd=new FormData(); fd.append('geo',file,file.name); fd.append('size',$('#medSize').value||'0');
  medSetStatus('Converting '+file.name+' with Gmsh…');
  try{
    const r=await fetch('/api/convert',{method:'POST',body:fd}); const d=await r.json(); if(!r.ok)throw new Error(d.error||'Conversion failed'); medData=d; medRenderData(); medSetStatus('Created '+d.medName);
  }catch(e){medSetStatus('Conversion error: '+e.message+' — start med_server.py');}
}

function medRenderData(){
  if(!medData)return;
  medDraw();
  const st=$('#medStats'); st.textContent=`${medData.nodeCount} nodes · ${medData.triangleCount} triangles · ${medData.volumeCount} volume elements`;
  $('#medDownload').disabled=!medData.medBase64;
}

function medSetStatus(s){const el=$('#medStatus');if(el)el.textContent=s;}

function renderMedPage(){
  const root=$('#medPage');
  root.innerHTML=`<div class="med-layout"><aside class="med-sidebar"><h2>MED Mesh</h2><div class="sub">GEO → Gmsh 3D mesh → MED</div>
    <div class="field"><label>Characteristic length (0 = Gmsh default)</label><input class="t" id="medSize" type="number" min="0" step="0.1" value="10"></div>
    <div class="acts"><button class="b pri" id="medConvert">Convert .geo</button><button class="b" id="medOpen">Open .med</button></div>
    <div class="field"><button class="b" id="medDownload" disabled>Download .med</button></div>
    <div class="med-status" id="medStatus">Choose a .geo file to convert, or open an existing .med file. Conversion requires the local Cortana MED server.</div>
  </aside><main class="med-main"><canvas id="medCanvas"></canvas><div class="med-toolbar"><button class="b" id="medIso">Fit</button><button class="b" id="medTop">Top</button></div><div class="med-stats" id="medStats">No mesh loaded</div><div class="med-legend" id="medLegend"></div></main></div>`;
  $('#medConvert').onclick=()=>$('#medGeoIn').click(); $('#medOpen').onclick=()=>$('#medIn').click();
  $('#medDownload').onclick=()=>medData&&medData.medBase64&&medDownload(medData.medName||'model.med',medData.medBase64);
  $('#medIso').onclick=()=>{medAz=-55;medEl=32;medZoom=2.6;medPan=[0,0];medDraw();};
  $('#medTop').onclick=()=>{medAz=0;medEl=89;medDraw();};
  const c=$('#medCanvas');
  c.onpointerdown=e=>{medLast=[e.offsetX,e.offsetY];c.setPointerCapture(e.pointerId);};
  c.onpointermove=e=>{if(!medLast)return;medAz-= (e.offsetX-medLast[0])*.45;medEl=Math.max(-89,Math.min(89,medEl+(e.offsetY-medLast[1])*.45));medLast=[e.offsetX,e.offsetY];medDraw();};
  c.onpointerup=()=>{medLast=null;}; c.onpointercancel=()=>{medLast=null;};
  c.onwheel=e=>{e.preventDefault();medZoom*=e.deltaY>0?1.1:.9;medZoom=Math.max(.5,Math.min(12,medZoom));medDraw();};
  medData&&medRenderData();
}

window.medModuleReady=renderMedPage;
