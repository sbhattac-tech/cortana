// ================================================================ Material Listing — operations on materiau.xml
function matUsers(m){ return [...D.fam.values()].filter(f=>f.layers.some(l=>l.materiau===m)).map(f=>f.name); }
function addMaterial(base){
  let n=1,name=base?base+'_copy':'material'; const b=name; while(D.mats.has(name)) name=b+(++n);
  famOp(()=>{ D.mats.set(name, base? Object.assign(structuredClone(D.mats.get(base)),{nom:name}) : {nom:name,conductivite:'1.0',capacite_thermique:'1000.0',masse_volumique:'1000.0'}); }); S.editMat=name; edited({fam:true});
}
function renameMaterial(old,nw){
  nw=nw.trim(); if(nw===old) return; if(!nw||/[<>&\s]/.test(nw)){ alert('Invalid material name'); return; } if(D.mats.has(nw)){ alert('Material already exists'); return; }
  famOp(()=>{ D.mats=new Map([...D.mats].map(([k,m])=>k===old?[nw,Object.assign(m,{nom:nw})]:[k,m])); for(const f of D.fam.values()) for(const l of f.layers) if(l.materiau===old) l.materiau=nw; }); S.editMat=nw; edited({fam:true});
}
function deleteMaterial(name){
  const u=matUsers(name); if(u.length){ alert(`"${name}" is used by layers of: ${u.join(', ')}.\nChange those layers first.`); return; }
  if(!ask(`Delete material "${name}"?`)) return; famOp(()=>D.mats.delete(name)); S.editMat=null; edited({fam:true});
}
function setMatField(name,k,v){ famOp(()=>{ D.mats.get(name)[k]=v; }); }
function addMatField(name,k,v){ k=k.trim(); if(!/^[A-Za-z_][\w.-]*$/.test(k)||k==='nom'){ alert('Invalid field name'); return; } if(k in D.mats.get(name)){ alert('Field exists'); return; } famOp(()=>{ D.mats.get(name)[k]=v; }); }
function delMatField(name,k){ if(['nom','conductivite','capacite_thermique','masse_volumique'].includes(k)&&!ask(`"${k}" is a standard field. Remove it?`)) return; famOp(()=>delete D.mats.get(name)[k]); }
// import a materiau.xml: 'replace' the list, or 'merge' (keep what exists, add new names, optionally overwrite same names)
function importMaterials(text, how, overwrite){
  const {mats,header}=parseMats(text.replace(/\r/g,''));
  checkpoint(); let added=0, updated=0;
  if(how==='replace'){ D.mats=new Map([...mats].map(([k,m])=>[k,structuredClone(m)])); D.header.mat=header; added=mats.size; }
  else for(const [k,m] of mats){ if(!D.mats.has(k)){ D.mats.set(k,structuredClone(m)); added++; } else if(overwrite){ D.mats.set(k,structuredClone(m)); updated++; } }
  if(!D.mats.has(S.editMat)) S.editMat=[...D.mats.keys()][0]||null;
  edited({fam:true});
  const missing=[...new Set([...D.fam.values()].flatMap(f=>f.layers.map(l=>l.materiau)))].filter(n=>!D.mats.has(n));
  toast(how==='replace'?`${added} material(s) loaded`:`${added} added, ${updated} updated`+(missing.length?` · ⚠ profiles still use missing: ${missing.join(', ')}`:''));
}
// thermal diffusivity (m²/s) and effusivity (J/m²·K·s½) — read-only helpers shown in the list
function matDerived(m){ const k=num(m.conductivite), c=num(m.capacite_thermique), r=num(m.masse_volumique);
  if(!(k>0&&c>0&&r>0)) return null; return {a:k/(r*c), e:Math.sqrt(k*r*c)}; }
