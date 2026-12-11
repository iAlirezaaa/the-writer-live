// MAYOR-226: lower-slope cover study on existing licensed source proxy; not a measured vegetation survey.
export function slopeWoodlandWeight(r,g,b,a=255){
 if(a!==255||![r,g,b].every(v=>Number.isFinite(v)&&v>=0&&v<=255))return 0;
 const linear=v=>{const s=v/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;},smooth=(lo,hi,v)=>{const t=Math.max(0,Math.min(1,(v-lo)/(hi-lo)));return t*t*(3-2*t);};
 const x=linear(r),y=linear(g),z=linear(b);return smooth(.135,.21,(y-x)/Math.max(.0001,y+x))*smooth(.10,.22,(y-z)/Math.max(.0001,y+z));
}

// The earlier fixed horizontal ellipsoids cannot sit on the actual DBGT slopes.
// This is a conservative terrain-following low cover, not a tree or measured species.
export const MAX_LOBE_SLOPE=1.35;
export const MAX_SLOPE_PATCHES=360;
export const MAX_SLOPE_INFILL=120; // separate bounded geometry budget; no new source or measured root claim
// Baseline remains 360; infill is opt-in and never displaces admitted primary cover. // interpretive geometry budget; not a measured vegetation count // rise/run; exclude near-vertical rock
export function slopeLobeVertex(l,v,heightAt,weightAt,maxY=Infinity){
 const c=Math.cos(l.yaw),sn=Math.sin(l.yaw),dx=v[0]*l.sx,dz=v[2]*l.sz;
 const x=l.x+dx*c+dz*sn,z=l.z-dx*sn+dz*c;
 const ground=heightAt(x,z),w=weightAt(x,z);
 if(!Number.isFinite(ground)||ground>maxY||!Number.isFinite(w)||w<.85)return null;
 const offset=l.y-l.ground+v[1]*l.sy;
 return [x,ground+offset,z];
}
// Conservative indexed search: insert each segment into all cells touched by its padded bounding box.
// Exact point-to-segment distance still decides admission, including zero-length segments.
export function slopeRouteIndex(routes,maxRadius=2.8){
 const bins=new Map(),size=12,key=(i,j)=>i+','+j;
 for(const v of routes){const {a,b,pad}=v,m=pad+maxRadius;
  for(let i=Math.floor((Math.min(a[0],b[0])-m)/size);i<=Math.floor((Math.max(a[0],b[0])+m)/size);i++)for(let j=Math.floor((Math.min(a[1],b[1])-m)/size);j<=Math.floor((Math.max(a[1],b[1])+m)/size);j++){const k=key(i,j);if(!bins.has(k))bins.set(k,[]);bins.get(k).push(v);}
 }
 return (x,z,r)=>{const list=bins.get(key(Math.floor(x/size),Math.floor(z/size)))||[];return list.some(({a,b,pad})=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)<r+pad;});};
}
// A nonempty route array is not evidence of a usable surveyed segment.
export function hasRegisteredSlopeRoutes(walks){
 return Array.isArray(walks?.routes)&&walks.routes.some(r=>Array.isArray(r?.points)&&r.points.some((b,i)=>{
  const a=r.points[i-1];return Array.isArray(a)&&Array.isArray(b)&&[a[0],a[1],b[0],b[1]].every(Number.isFinite)&&Math.hypot(a[0]-b[0],a[1]-b[1])>1e-8;
 }));
}
export const MAX_SOUTH_SLOPE_PATCHES=160;
export const MAX_CORE_GAP_PATCHES=160;
export function planSlopeWoodland(extent,weightAt,heightAt,data={},limit=180,diagnostics={},acceptGeometry=()=>true,infillLimit=0,walks=null,study=null){
 const infillCap=Math.max(0,Math.min(MAX_SLOPE_INFILL,Math.floor(infillLimit)||0));
 if(!Array.isArray(extent)||extent.length!==4||!extent.every(Number.isFinite))return [];
 const maxRadius=2.8,spacing=3,cap=Math.max(0,Math.min(MAX_SLOPE_PATCHES,Math.floor(limit)||0));
 const core=[-140,-115,180,80],dist=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);};
 const region=study?.region||core, anchors=study?.anchors||[], excluded=study?.excluded||[];
 const phase=study?.coreGap===true?.5:0;
 const radii=study?.coreGap===true?[1.8,1.2]:[2.8,1.8,1.2];
 const volumes=(data.volumes||[]).filter(v=>Array.isArray(v.ring)&&v.ring.length>=3&&v.ring.every(p=>[p[0],p[1]].every(Number.isFinite))).map(v=>({id:v.id,base:v.base_y,ring:v.ring,box:[Math.min(...v.ring.map(p=>p[0])),Math.min(...v.ring.map(p=>p[1])),Math.max(...v.ring.map(p=>p[0])),Math.max(...v.ring.map(p=>p[1]))]})).filter(v=>v.box[0]<core[2]+100&&v.box[2]>core[0]-100&&v.box[1]<core[3]+100&&v.box[3]>core[1]-100);
 const coreVolumes=volumes.filter(v=>Number.isFinite(v.base)&&v.box[0]<core[2]&&v.box[2]>core[0]&&v.box[1]<core[3]&&v.box[3]>core[1]);
 Object.assign(diagnostics,{candidates:0,clearanceRejected:0,noNearbyVolume:0,sourceRejected:0,heightRejected:0,reliefRejected:0,lobeRejected:0,supported:0,overlapRejected:0,geometryRejected:0,accepted:0,nearbyVolumes:coreVolumes.length,byRadius:{},coverageEnvelopeM2:0,coverageBySector:{}});
 if(!coreVolumes.length||!cap)return [];
 const boxDist=(x,z,b)=>Math.hypot(Math.max(b[0]-x,0,x-b[2]),Math.max(b[1]-z,0,z-b[3]));
 const offset=Array.isArray(walks?.osm_offset)&&walks.osm_offset.length===2&&walks.osm_offset.every(Number.isFinite)?walks.osm_offset:[0,0];
 const lines=[...(data.paths||[]).map(p=>p.points?.map(q=>Array.isArray(q)?[q[0]+offset[0],q[1]+offset[1]]:null)),...(data.bridge_edges||[]),...(data.retaining_walls||[]),...(data.boundary_walls||[]),...(data.scarps||[])].filter(Array.isArray);
 const segments=lines.flatMap(line=>line.slice(1).map((b,i)=>[line[i],b])).filter(([a,b])=>a&&b&&[a[0],a[1],b[0],b[1]].every(Number.isFinite)).filter(([a,b])=>Math.max(a[0],b[0])>=region[0]-10&&Math.min(a[0],b[0])<=region[2]+10&&Math.max(a[1],b[1])>=region[1]-10&&Math.min(a[1],b[1])<=region[3]+10);
 // Registered free-space routes use the same bounded width as continuous woodland.
 const routes=(walks?.routes||[]).flatMap(r=>Array.isArray(r?.points)?r.points.slice(1).map((b,i)=>[r.points[i],b]):[]).filter(([a,b])=>a&&b&&[a[0],a[1],b[0],b[1]].every(Number.isFinite)).map(([a,b])=>({a,b,pad:Math.max(3,Math.min(6,Math.max(Number(a[2])||0,Number(b[2])||0)))}));
 diagnostics.registeredRouteSegments=routes.length;diagnostics.registeredRouteRejected=0;
 const routeBlocked=slopeRouteIndex(routes,maxRadius);
 const trees=[...(data.trees_measured||[]),...(data.trees_scattered||[])].filter(t=>[t[0],t[1]].every(Number.isFinite)&&t[0]>=region[0]-8&&t[0]<=region[2]+8&&t[1]>=region[1]-8&&t[1]<=region[3]+8);
 const result=[],alternatives=[];
 for(let i=Math.ceil((Math.max(extent[0],region[0])+1.2)/spacing-phase);(i+phase)*spacing<=Math.min(extent[2],region[2])-1.2;i++)for(let j=Math.ceil((Math.max(extent[1],region[1])+1.2)/spacing-phase);(j+phase)*spacing<=Math.min(extent[3],region[3])-1.2;j++){
  const x=(i+phase)*spacing,z=(j+phase)*spacing;diagnostics.candidates++;
  if(study&&!study.coreGap&&!anchors.some(([a,b])=>dist(x,z,a,b)<=45)){diagnostics.sourceRejected++;continue;}
  let nearest=null,nd=Infinity;for(const v of coreVolumes){const d=boxDist(x,z,v.box);if(d<nd){nearest=v;nd=d;}}
  if(!nearest||nd>90){diagnostics.noNearbyVolume++;continue;}
  const hash=(Math.imul(i,73856093)^Math.imul(j,19349663))>>>0,tone=(hash%997)/997;
  let primary=false;
  for(const radius of radii){
   if(x-radius<Math.max(extent[0],region[0])||z-radius<Math.max(extent[1],region[1])||x+radius>Math.min(extent[2],region[2])||z+radius>Math.min(extent[3],region[3])||excluded.some(p=>Math.hypot(x-p.x,z-p.z)<radius+p.radius+.1)||volumes.some(v=>boxDist(x,z,v.box)<radius+4)||trees.some(t=>Math.hypot(x-t[0],z-t[1])<radius+3)||segments.some(([a,b])=>dist(x,z,a,b)<radius+3)){diagnostics.clearanceRejected++;continue;}
   if(routeBlocked(x,z,radius)){diagnostics.registeredRouteRejected++;continue;}
   const heights=[];let reject=null;
   for(let dx=-2;dx<=2&&!reject;dx++)for(let dz=-2;dz<=2;dz++){
    const px=x+dx*radius/2,pz=z+dz*radius/2,w=weightAt(px,pz),h=heightAt(px,pz);
    if(!Number.isFinite(w)||w<.85){reject='sourceRejected';break;}
    if(!Number.isFinite(h)||h>nearest.base-12){reject='heightRejected';break;}
    heights.push(h);
   }
   if(reject){diagnostics[reject]++;continue;}
   // Instead of treating the entire ledge as one flat support plane, verify
   // local slope on every grid edge. Geometry will follow the sampled surface.
   let steep=false;for(let ix=0;ix<5;ix++)for(let iz=0;iz<5;iz++){
    const h=heights[ix*5+iz],step=radius/2;
    if(ix<4&&Math.abs(h-heights[(ix+1)*5+iz])>MAX_LOBE_SLOPE*step)steep=true;
    if(iz<4&&Math.abs(h-heights[ix*5+iz+1])>MAX_LOBE_SLOPE*step)steep=true;
    if(ix<4&&iz<4&&Math.abs(h-heights[(ix+1)*5+iz+1])>MAX_LOBE_SLOPE*step*Math.SQRT2)steep=true;
    if(ix<4&&iz>0&&Math.abs(h-heights[(ix+1)*5+iz-1])>MAX_LOBE_SLOPE*step*Math.SQRT2)steep=true;
   }
   if(steep){diagnostics.reliefRejected++;continue;}
   const scale=radius/maxRadius,lobes=[];
   for(let k=0;k<3;k++){const angle=tone*Math.PI*2+k*2*Math.PI/3,lx=x+Math.cos(angle)*.9*scale,lz=z+Math.sin(angle)*.9*scale,g=heightAt(lx,lz),w=weightAt(lx,lz);if(!Number.isFinite(g)||g>nearest.base-12||!Number.isFinite(w)||w<.85)break;lobes.push({x:lx,z:lz,y:g+.32*scale,ground:g,yaw:angle,sx:1.8*scale,sy:(.75+tone*.35)*scale,sz:1.55*scale});}
   if(lobes.length!==3){diagnostics.lobeRejected++;continue;}
   const patch={x,z,radius,tone,hash,nearVolume:nearest.id,maxY:nearest.base-12,lobes};
   if(!primary){result.push(patch);diagnostics.supported++;primary=true;}
   else alternatives.push(patch);
   if(!infillCap)break;
  }
 }
 const accepted=[];
 for(const p of result.sort((a,b)=>b.radius-a.radius||a.hash-b.hash||a.x-b.x||a.z-b.z)){
  if(accepted.length>=cap)break;
  if(accepted.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<p.radius+q.radius+.1)){diagnostics.overlapRejected++;continue;}
  // Validate actual mesh support before reserving a disjoint footprint or consuming budget.
  if(!acceptGeometry(p)){diagnostics.geometryRejected++;continue;}
  accepted.push(p);diagnostics.byRadius[p.radius]=(diagnostics.byRadius[p.radius]||0)+1;
  const area=Math.PI*p.radius*p.radius,sector=(p.z<0?'north':'south')+'-'+(p.x<0?'west':'east');
  diagnostics.coverageEnvelopeM2+=area;
  const s=diagnostics.coverageBySector[sector]??={patches:0,envelopeM2:0};s.patches++;s.envelopeM2+=area;
 }
 // Second pass: only smaller, independently admitted envelopes may fill gaps.
 diagnostics.primaryAccepted=accepted.length;diagnostics.infillAccepted=0;diagnostics.infillGeometryRejected=0;diagnostics.infillOverlapRejected=0;diagnostics.supportedAlternatives=alternatives.length;
 if(infillCap){
  const pool=[...result,...alternatives].filter(p=>p.radius<=1.8).sort((a,b)=>b.radius-a.radius||a.hash-b.hash||a.x-b.x||a.z-b.z);
  for(const p of pool){
   if(diagnostics.infillAccepted>=infillCap)break;
   if(accepted.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<p.radius+q.radius+.1)){diagnostics.infillOverlapRejected++;continue;}
   if(!acceptGeometry(p)){diagnostics.infillGeometryRejected++;continue;}
   accepted.push(p);diagnostics.infillAccepted++;diagnostics.byRadius[p.radius]=(diagnostics.byRadius[p.radius]||0)+1;
   const area=Math.PI*p.radius*p.radius,sector=(p.z<0?'north':'south')+'-'+(p.x<0?'west':'east');
   diagnostics.coverageEnvelopeM2+=area;const bucket=diagnostics.coverageBySector[sector]??={patches:0,envelopeM2:0};bucket.patches++;bucket.envelopeM2+=area;
  }
 }
 diagnostics.accepted=accepted.length;return accepted;
}


// MAYOR-322: separate southern apron, only near surveyed scarp segments and strong existing woodland drape.
// Do not displace core patches or infer vegetation on unsupported exposed rock.
export function planSouthSlopeWoodland(extent,weight,height,data,walks,baseline,diagnostics={},acceptGeometry=()=>true){
 const region=[-140,80,180,145];
 const anchors=(data.scarps||[]).flatMap(line=>Array.isArray(line)?line.slice(1).map((b,i)=>[line[i],b]):[]).filter(([a,b])=>a&&b&&[a[0],a[1],b[0],b[1]].every(Number.isFinite)&&Math.hypot(a[0]-b[0],a[1]-b[1])<=30&&Math.max(a[1],b[1])>=35&&Math.min(a[1],b[1])<=145&&Math.max(a[0],b[0])>=-140&&Math.min(a[0],b[0])<=180);
 if(!anchors.length||!hasRegisteredSlopeRoutes(walks)){diagnostics.reason='missing-source';return [];}
 return planSlopeWoodland(extent,(x,z)=>{const w=weight(x,z);return w>=.92?w:0;},height,data,MAX_SOUTH_SLOPE_PATCHES,diagnostics,acceptGeometry,0,walks,{region,anchors,excluded:baseline});
}

// MAYOR-346: a distinct half-cell lattice tests only gaps inside the existing
// core study. Preserve every admitted primary/infill/south patch. Require the
// registered routes and stronger source-color evidence; no new mapped trees.
export function planCoreGapWoodland(extent,weight,height,data,walks,baseline,diagnostics={},acceptGeometry=()=>true){
 if(!hasRegisteredSlopeRoutes(walks)||!Array.isArray(baseline)||!baseline.length){diagnostics.reason='missing-baseline-or-routes';return [];}
 return planSlopeWoodland(extent,(x,z)=>{const w=weight(x,z);return Number.isFinite(w)&&w>=.92?w:0;},height,data,MAX_CORE_GAP_PATCHES,diagnostics,acceptGeometry,0,walks,{coreGap:true,excluded:baseline});
}

// MAYOR-318: smooth shared vertices within each terrain-following lobe.
// Do not weld different lobes or move any vertex; source tests and triangle budget unchanged.
export function slopeLobeNormals(vertices){
 if(vertices.length%9!==0)throw new RangeError('Expected triangles');
 const sums=new Map(),keys=[],key=(i)=>vertices.slice(i,i+3).map(v=>Math.round(v*1e6)).join(',');
 for(let i=0;i<vertices.length;i+=9){
  const u=[0,1,2].map(k=>vertices[i+3+k]-vertices[i+k]),v=[0,1,2].map(k=>vertices[i+6+k]-vertices[i+k]);
  const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  for(const j of [i,i+3,i+6]){const k=key(j),s=sums.get(k)||[0,0,0];keys.push(k);for(let t=0;t<3;t++)s[t]+=n[t];sums.set(k,s);}
 }
 return keys.flatMap(k=>{const n=sums.get(k),l=Math.hypot(...n);return Number.isFinite(l)&&l>1e-12?n.map(v=>v/l):[0,1,0];});
}

// MAYOR-347: resolve more of the existing envelope, never relocate a patch.
// MAYOR-349: sculpt upper crown lobes inside their existing envelope.
// Original interpretive form, not botanical identity. Lower contact and rim remain unchanged.
export function sculptSlopeCrownUnit(unit,tone=0,lobeIndex=0){
 const [x,y,z]=unit;
 if(y<=0)return unit.slice();
 const phase=Number.isFinite(tone)?tone*Math.PI*2:0;
 const a=Math.atan2(z,x)+phase+lobeIndex*1.7;
 const valley=.5+.5*Math.cos(5*a+.8*y);
 const pinch=1-.24*Math.sin(Math.PI*Math.min(1,y))*(.25+.75*valley);
 return [x*pinch,y*(.88+.12*pinch),z*pinch];
}
export function supportedSlopeDetail(patch,coarse,fine,heightAt,weightAt){
 const build=(template,sculpt=false)=>{
  const verts=[],normals=[],colors=[];
  for(const [lobeIndex,lobe] of patch.lobes.entries()){
   const start=verts.length,cache=new Map();
   for(const unit of template){
    const key=unit.join(',');
    // Exact duplicate vertices in a non-indexed template share the same source sample.
    let v=cache.get(key);
    if(!cache.has(key)){
     v=slopeLobeVertex(lobe,sculpt?sculptSlopeCrownUnit(unit,patch.tone,lobeIndex):unit,heightAt,weightAt,patch.maxY);
     cache.set(key,v);
    }
    if(!v||Math.hypot(v[0]-patch.x,v[2]-patch.z)>patch.radius+1e-6)return null;
    verts.push(...v);
    // Bounded interpretive canopy shading: shaded base and brighter upper foliage.
    const tint=.80+.40*Math.max(0,Math.min(1,(unit[1]+1)/2));
    colors.push((.06+patch.tone*.045)*tint,(.13+patch.tone*.07)*tint,(.028+patch.tone*.022)*tint);
   }
   normals.push(...slopeLobeNormals(verts.slice(start)));
  }
  return {verts,normals,colors};
 };
 // Retain original accepted support if added samples fail; never admit from fine alone.
 const base=build(coarse);if(!base)return null;
 const detail=build(fine);if(!detail)return {...base,detailed:false,shaped:false};
 const shaped=build(fine,true);
 return shaped?{...shaped,detailed:true,shaped:true}:{...detail,detailed:true,shaped:false};
}

export function attachSlopeWoodland(THREE,layer,grid,texture,heightAt,data,walks){
 if(!hasRegisteredSlopeRoutes(walks)){layer.userData.slopeWoodlandStatus='missing-routes';return;}
 const image=texture?.image;
 if(!image?.width||!image?.height||typeof document==='undefined'){layer.userData.slopeWoodlandStatus='no-image';return;}
 const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d',{willReadFrequently:true});
 if(!ctx){layer.userData.slopeWoodlandStatus='no-sampler';return;}ctx.drawImage(image,0,0);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data,e=grid.extent;
 const sample=(x,z)=>{const u=(x-e[0])/(e[2]-e[0]),v=(z-e[1])/(e[3]-e[1]);if(!Number.isFinite(u+v)||u<0||u>1||v<0||v>1)return 0;const i=4*(Math.min(canvas.height-1,Math.floor(v*canvas.height))*canvas.width+Math.min(canvas.width-1,Math.floor(u*canvas.width)));return slopeWoodlandWeight(pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]);};
 const diagnostics={},template=new THREE.IcosahedronGeometry(1,0),fineTemplate=new THREE.IcosahedronGeometry(1,1),blocks=new Map(),prepared=new Map();
 const units=g=>Array.from({length:g.attributes.position.count},(_,i)=>[g.attributes.position.getX(i),g.attributes.position.getY(i),g.attributes.position.getZ(i)]);
 const coarse=units(template),fine=units(fineTemplate);
 // Warp every vertex before reserving a footprint; failed geometry leaves the location and budget available.
 const acceptGeometry=patch=>{
  const detail=supportedSlopeDetail(patch,coarse,fine,heightAt,sample);
  if(!detail)return false;
  prepared.set(patch,detail);return true;
 };
 const baseline=planSlopeWoodland(e,sample,heightAt,data,MAX_SLOPE_PATCHES,diagnostics,acceptGeometry,MAX_SLOPE_INFILL,walks);
 const southDiagnostics={},south=planSouthSlopeWoodland(e,sample,heightAt,data,walks,baseline,southDiagnostics,acceptGeometry);
 const gapDiagnostics={},gap=planCoreGapWoodland(e,sample,heightAt,data,walks,[...baseline,...south],gapDiagnostics,acceptGeometry);
 const planned=[...baseline,...south,...gap];
 diagnostics.southExtensionAccepted=south.length;diagnostics.southExtensionEnvelopeM2=southDiagnostics.coverageEnvelopeM2||0;diagnostics.southExtension=southDiagnostics;
 diagnostics.coreGapAccepted=gap.length;diagnostics.coreGapEnvelopeM2=gapDiagnostics.coverageEnvelopeM2||0;diagnostics.coreGap=gapDiagnostics;
 diagnostics.coverageEnvelopeM2+=diagnostics.southExtensionEnvelopeM2+diagnostics.coreGapEnvelopeM2;
 for(const d of [southDiagnostics,gapDiagnostics]){
  for(const [sector,v] of Object.entries(d.coverageBySector||{})){const b=diagnostics.coverageBySector[sector]??={patches:0,envelopeM2:0};b.patches+=v.patches;b.envelopeM2+=v.envelopeM2;}
  for(const [radius,count] of Object.entries(d.byRadius||{}))diagnostics.byRadius[radius]=(diagnostics.byRadius[radius]||0)+count;
 }
 diagnostics.accepted=planned.length;diagnostics.detailedPatches=0;diagnostics.retainedPatches=0;diagnostics.renderTriangles=0;diagnostics.shapedPatches=0;
 for(const patch of planned){
  const {verts,normals,colors,detailed,shaped}=prepared.get(patch);
  if(shaped)diagnostics.shapedPatches++;
  if(detailed)diagnostics.detailedPatches++;else diagnostics.retainedPatches++;
  diagnostics.renderTriangles+=verts.length/9;
  const key=Math.floor(patch.x/48)+','+Math.floor(patch.z/48);
  if(!blocks.has(key))blocks.set(key,{positions:[],colors:[],normals:[]});
  const block=blocks.get(key);block.positions.push(...verts);block.normals.push(...normals);block.colors.push(...colors);
 }
 template.dispose();fineTemplate.dispose();
 const actual=planned.length;
 diagnostics.planned=actual+diagnostics.geometryRejected+(diagnostics.infillGeometryRejected||0)+(southDiagnostics.geometryRejected||0)+(gapDiagnostics.geometryRejected||0);
 layer.userData.slopeWoodlandDiagnostics=diagnostics;layer.userData.slopeWoodlandStatus=actual?'ready':'empty';if(!actual)return;
 const group=new THREE.Group();group.name='civita-lower-slope-woodland';group.userData={interpretive:true,source:'Regione Lazio DBGT 2014 colour drape and measured lower terrain',patches:actual,diagnostics,triangles:diagnostics.renderTriangles,lobes:actual*3,physicalCollider:false};
 const material=new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:1,flatShading:false});
 for(const [key,block] of blocks){
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(block.positions,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(block.colors,3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(block.normals,3));geo.computeBoundingSphere();
  const mesh=new THREE.Mesh(geo,material);mesh.name='lower-slope-'+key;mesh.receiveShadow=true;group.add(mesh);
 }
 layer.add(group);
}
