// ================================================================ Surface Profiles — operations
// A profile = one <famille> in famille.xml + the Physical Surface (or Physical Volume) of the same name in the .geo.
// Every operation here changes BOTH files at once, so they can never drift apart. Each is one undo step.
const nameOk = n => /^[A-Za-z_][\w\-]*$/.test(n);
const nameTaken = n => D.geo.groups.some(g=>g.name===n) || D.fam.has(n);
function newFamille(name, classe){
  let src=[...D.fam.values()].find(f=>f.classe===classe); const f={name,classe,fields:{},layers:[],layersIdx:null};
  if(src){ f.fields=Object.fromEntries(Object.entries(src.fields).map(([k,v])=>[k,/ID$/.test(k)?'':v])); f.layers=structuredClone(src.layers); f.layersIdx=src.layersIdx; }
  else { const d=CLASS_DEFAULTS[classe]; if(d){ Object.assign(f.fields,d.fields); if(d.layers&&D.mats.size){ f.layers=[{position:'1',materiau:[...D.mats.keys()][0],epaisseur:'0.1'}]; f.layersIdx=Object.keys(f.fields).length; } } f.fields.soleneID=''; f.fields.saturneID=''; }
  return f;
}
function createGroup(kind, name, classe){
  name=name.trim(); if(!nameOk(name)){ alert('Name must start with a letter/underscore and contain only letters, digits, _ or -.'); return false; }
  if(nameTaken(name)){ alert(`"${name}" already exists (group names and famille names must be unique).`); return false; }
  checkpoint(); D.geo.groups.push({kind,name,ids:[]}); D.fam.set(name,newFamille(name,classe)); S.editFam=name; S.activeGroup=name; S.selFam=name; edited({}); return true;
}
function renameGroup(old, nw){
  nw=nw.trim(); if(nw===old) return true;
  if(!nameOk(nw)){ alert('Invalid name (letters, digits, _ and - only; must not start with a digit).'); return false; }
  if(nameTaken(nw)){ alert(`"${nw}" already exists.`); return false; }
  checkpoint(); for(const g of D.geo.groups) if(g.name===old) g.name=nw;
  if(D.fam.has(old)){ const e=[...D.fam]; D.fam=new Map(e.map(([k,f])=>{ if(k===old){ f.name=nw; return [nw,f]; } return [k,f]; })); }
  const rn=x=>x===old?nw:x; S.selFam=rn(S.selFam); S.editFam=rn(S.editFam); S.activeGroup=rn(S.activeGroup);
  if(S.hidden.delete(old)) S.hidden.add(nw);
  edited({}); return true;
}
function deleteGroup(name){
  const g=D.geo.groups.find(x=>x.name===name); if(!g) return;
  if(!ask(`Delete ${g.kind} group "${name}" AND its famille?\n${g.ids.length} ${g.kind.toLowerCase()}(s) become unassigned (the geometry itself is kept).`)) return;
  checkpoint(); D.geo.groups=D.geo.groups.filter(x=>x!==g); D.fam.delete(name);
  if(S.selFam===name) S.selFam=null; if(S.editFam===name) S.editFam=null; if(S.activeGroup===name) S.activeGroup=null; edited({});
}
function setGroupIds(name, ids){
  const g=D.geo.groups.find(x=>x.name===name); if(!g) return;
  const ok=g.kind==='Surface'? D.geo.S : D.geo.V, bad=ids.filter(i=>!ok.has(i)); ids=uniqSorted(ids.filter(i=>ok.has(i)));
  checkpoint(); g.ids=ids; edited({}); if(bad.length) toast('Ignored non-existing ids: '+bad.join(', '));
}
function assignSurfaces(sids, name, keepOthers){
  const g=D.geo.groups.find(x=>x.name===name&&x.kind==='Surface'); if(!g){ alert('Pick a Physical Surface group'); return; }
  checkpoint(); sids=[...sids].filter(i=>D.geo.S.has(i));
  if(!keepOthers) for(const o of D.geo.groups) if(o.kind==='Surface'&&o!==g) o.ids=o.ids.filter(i=>!sids.includes(i));
  g.ids=uniqSorted([...g.ids,...sids]); edited({}); toast(`${sids.length} surface(s) → ${name}`);
}
function unassignSurfaces(sids){ checkpoint(); for(const o of D.geo.groups) if(o.kind==='Surface') o.ids=o.ids.filter(i=>!sids.includes(i)); edited({}); }

// ---------------------------------------------------------------- profile fields / layers
function famOp(fn){ checkpoint(); fn(); edited({fam:true}); }
function setClasse(name,c){ famOp(()=>{ D.fam.get(name).classe=c; }); }
function setFamField(name,k,v){ famOp(()=>{ D.fam.get(name).fields[k]=v; }); }
function addFamField(name,k,v){ k=k.trim(); if(!/^[A-Za-z_][\w.-]*$/.test(k)||['name','classe','layers'].includes(k)){ alert('Invalid field name'); return; } if(k in D.fam.get(name).fields){ alert('Field already exists'); return; } famOp(()=>{ D.fam.get(name).fields[k]=v; }); }
function delFamField(name,k){ famOp(()=>{ const f=D.fam.get(name); const keys=Object.keys(f.fields); const i=keys.indexOf(k); delete f.fields[k]; if(f.layersIdx!=null&&i<f.layersIdx) f.layersIdx--; }); }
function applyClassTemplate(name){
  const f=D.fam.get(name), t=newFamille('__t',f.classe); let n=0;
  famOp(()=>{ for(const k of Object.keys(t.fields)) if(!(k in f.fields)){ f.fields[k]=t.fields[k]; n++; } if(!f.layers.length&&t.layers.length){ f.layers=t.layers; f.layersIdx=f.layersIdx??Object.keys(f.fields).length; n++; } });
  toast(n?`${n} field(s) added from class "${f.classe}"`:'Nothing missing for this class');
}
const renumber = f => f.layers.forEach((l,i)=>l.position=String(i+1));
function addLayer(name){ famOp(()=>{ const f=D.fam.get(name); if(f.layersIdx==null) f.layersIdx=Object.keys(f.fields).length; f.layers.push({position:'',materiau:[...D.mats.keys()][0]||'',epaisseur:'0.1'}); renumber(f); }); }
function delLayer(name,i){ famOp(()=>{ const f=D.fam.get(name); f.layers.splice(i,1); renumber(f); }); }
function moveLayer(name,i,d){ famOp(()=>{ const f=D.fam.get(name), j=i+d; if(j<0||j>=f.layers.length) return; [f.layers[i],f.layers[j]]=[f.layers[j],f.layers[i]]; renumber(f); }); }
function setLayer(name,i,k,v){ famOp(()=>{ D.fam.get(name).layers[i][k]=v; }); }

const surfFamilles = () => D.geo.groups.filter(g=>g.kind==='Surface').map(g=>g.name);
const PAGE_ROWS = 120;

// ---- mutations (each is ONE undo step; names stay 1:1 with the Physical Surface groups)
function mkFamille(name,classe,copyFrom,sids){
  const g=D.geo; g.groups.push({kind:'Surface',name,ids:[]});
  const src=copyFrom&&D.fam.get(copyFrom); let f;
  if(src){ f=structuredClone(src); f.name=name; if(classe) f.classe=classe; } else f=newFamille(name,classe||'sol');
  D.fam.set(name,f);
  for(const o of g.groups) if(o.kind==='Surface'&&o.name!==name) o.ids=o.ids.filter(i=>!sids.includes(i));
  g.groups.find(x=>x.name===name).ids=uniqSorted(sids);
}
function newFamilleForSurfaces(name,classe,copyFrom,sids){
  name=(name||'').trim(); if(!nameOk(name)){ alert('Name must start with a letter/underscore and contain only letters, digits, _ or -.'); return false; }
  if(nameTaken(name)){ alert(`"${name}" already exists.`); return false; }
  sids=sids.filter(i=>D.geo.S.has(i)); if(!sids.length) return false;
  checkpoint(); mkFamille(name,classe,copyFrom,sids); S.editFam=name; S.activeGroup=name; S.propNew=false; edited({}); toast(`Famille "${name}" created for ${sids.length} surface(s)`); return true;
}
function uniqueName(base){ let n=base,k=2; while(nameTaken(n)) n=base+'_'+(k++); return n; }
// every surface in the list gets its own famille (a copy of the one it has now), so each can be edited independently
function separateFamilles(sids){
  sids=sids.filter(i=>D.geo.S.has(i)); if(!sids.length) return;
  if(sids.length>40&&!ask(`Create ${sids.length} separate familles (one per surface)?`)) return;
  checkpoint(); let n=0;
  for(const sid of sids){ const s=M.surfaces.get(sid), cur=s&&s.groups[0]; const base=(cur||'surface')+'_s'+sid; mkFamille(uniqueName(base),cur?D.fam.get(cur)?.classe:'sol',cur,[sid]); n++; }
  edited({}); toast(n+' separate famille(s) created');
}
function newMaterialForLayer(fname,i){
  const f=D.fam.get(fname); if(!f||!f.layers[i]) return; checkpoint();
  const name=uniqueMatName('material'); D.mats.set(name,{nom:name,conductivite:'1.0',capacite_thermique:'1000.0',masse_volumique:'1000.0'}); f.layers[i].materiau=name; S.editMat=name; edited({fam:true}); toast(`Material "${name}" created and used in layer ${i+1} — set its values below`);
}
function uniqueMatName(base){ let n=base,k=2; while(D.mats.has(n)) n=base+(k++); return n; }
function addExampleMaterials(){
  if(!EXAMPLE||!EXAMPLE.mat){ toast('No example library available'); return; }
  const {mats}=parseMats(EXAMPLE.mat); let n=0; checkpoint(); for(const [k,m] of mats) if(!D.mats.has(k)){ D.mats.set(k,structuredClone(m)); n++; } edited({fam:true}); toast(n?n+' material(s) added from the PDS library':'All PDS materials are already present');
}

// Physical Volume profiles: a volume belongs to exactly one of them
function assignVolume(v, name){
  checkpoint(); for(const o of D.geo.groups) if(o.kind==='Volume') o.ids=o.ids.filter(i=>i!==v);
  const g=name&&D.geo.groups.find(x=>x.name===name&&x.kind==='Volume'); if(g) g.ids=uniqSorted([...g.ids,v]);
  edited({}); toast(g?`Volume ${v} → ${name}`:`Volume ${v} has no profile now`);
}
// grow a selection to every surface that shares a line with it AND lies in the same plane (a roof split in pieces, a wall …)
function growCoplanar(sids){
  const byLine=new Map(); for(const s of M.surfaces.values()) if(!s.empty) for(const l of s.lines){ if(!byLine.has(l)) byLine.set(l,[]); byLine.get(l).push(s.id); }
  const out=new Set(sids), todo=[...sids];
  while(todo.length){ const a=M.surfaces.get(todo.pop()); if(!a||a.empty) continue;
    for(const l of a.lines) for(const bid of byLine.get(l)||[]){ if(out.has(bid)) continue; const b=M.surfaces.get(bid);
      if(Math.abs(dot3(a.normal,b.normal))<0.9995) continue; if(Math.abs(dot3(subv(b.centroid,a.centroid),a.normal))>0.01) continue;
      out.add(bid); todo.push(bid); } }
  return [...out];
}
// all visible surfaces facing the same way as the given ones: 'roof' (up), 'wall' (vertical), 'down'
const orientationOf = s => s.normal[2]>0.95?'up':s.normal[2]<-0.95?'down':Math.abs(s.normal[2])<0.05?'vertical':'inclined';
// change the classe and add the fields / layers that class needs (existing values are kept)
function setClasseKeep(name,c){
  const f=D.fam.get(name); if(!f||f.classe===c) return; const t=newFamille('__t',c); let n=0;
  famOp(()=>{ f.classe=c; for(const k of Object.keys(t.fields)) if(!(k in f.fields)){ f.fields[k]=t.fields[k]; n++; }
    if(!f.layers.length&&t.layers.length){ f.layers=t.layers; f.layersIdx=f.layersIdx??Object.keys(f.fields).length; n++; } });
  toast(`Classe → ${c}`+(n?` (${n} field(s) added)`:''));
}
