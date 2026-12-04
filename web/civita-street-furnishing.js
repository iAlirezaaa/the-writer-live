import {resolveRoof,roofEdgeSegments} from './civita-buildings.js?v=mayor153-roof';
/* MAYOR-083: the small things in reference photographs of Civita.
 * OSM food-place classifications anchor interpretive cafe furniture nearby.
 * A well requires an explicit water-well classification; a place name is not evidence.
 * Furniture shapes and offsets are INTERPRETIVE, never recorded as surveyed.
 */
function rng(seed){let s=seed>>>0||1;return ()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
function pointIn(x,z,ring){let c=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;}
export function isMappedWaterWell(place){return place?.kind==='water_well'||place?.tags?.man_made==='water_well';}
const isFoodPlace=place=>['restaurant','cafe','bar','pub','fast_food','deli','wine'].includes(place?.tags?.amenity||place?.tags?.shop||place?.kind);

/* MAYOR-089: an interpretive terrace must have real support on the local terrain.
 * All seat positions are shared with the population; y is the top of the seat.
 */
// Conservative axis-aligned contact footprint: table cylinder base radius .06,
 // chair foot half-width .0225, pole base radius .03. Sample the enclosing square.
 // These are discrete probes, not proof of continuous terrain contact.
export function cafeFootGround(heightAt,x,z,r){
 const heights=[];
 for(const dx of [-r,0,r])for(const dz of [-r,0,r]){
  const h=heightAt(x+dx,z+dz);if(!Number.isFinite(h))return null;heights.push(h);
 }
 return {min:Math.min(...heights),max:Math.max(...heights)};
}
export function planCafeTerrace(x,z,heightAt,blocked=()=>false,{yaw=0,compact=false}={}){
 const cs=Math.cos(yaw),sn=Math.sin(yaw),offset=(dx,dz)=>[x+dx*cs+dz*sn,z-dx*sn+dz*cs];
 const chairs=[],tables=[],chairLegs=[],tableLegs=[],samples=[];
 const sample=(px,pz,m=.12)=>{
  const h=heightAt(px,pz);
  if(!Number.isFinite(h)||blocked(px,pz,m))return null;
  samples.push(h);return h;
 };
 const foot=(px,pz,r)=>{
  const span=cafeFootGround(heightAt,px,pz,r);
  if(!span)return null;samples.push(span.min,span.max);return span.min;
 };
 const center=sample(x,z,.22);if(center===null)return null;
 const poleGround=foot(x,z,.03);if(poleGround===null)return null;
 for(const [dx,dz] of (compact?[[.8,0]]:[[-.8,0],[.8,.2]])){
  const [tx,tz]=offset(dx,dz),g=sample(tx,tz,.36);if(g===null)return null;
  for(const [ax,az] of [[.36,0],[-.36,0],[0,.36],[0,-.36]])if(sample(tx+ax,tz+az)===null)return null;
  const base=foot(tx,tz,.06);if(base===null)return null;
  tables.push({x:tx,z:tz,ground:base});
  for(const facing of [0,Math.PI]){
   const [cx,cz]=offset(dx+Math.sin(facing)*.55+.02,dz+Math.cos(facing)*.55);
   if(sample(cx,cz,.22)===null)return null;
   const feet=[];
   for(const a of [-.145,.145])for(const b of [-.145,.145]){
    const px=cx+a*cs+b*sn,pz=cz-a*sn+b*cs,h=sample(px,pz,.055);
    if(h===null)return null;const base=foot(px,pz,.0225);if(base===null)return null;
    feet.push({x:px,z:pz,ground:base});
   }
   chairs.push({x:cx,z:cz,yaw:yaw+facing,feet});
  }
 }
 const y=Math.max(...samples);
 // Large cross-slope cannot support a coherent café layout without an authored platform.
 if(y-Math.min(...samples)>.35)return null;
 const leg=(x,z,ground,top)=>({x,z,y:(ground-.015+top)/2,sy:top-ground+.015});
 for(const t of tables){t.y=y+.74;tableLegs.push(leg(t.x,t.z,t.ground,t.y-.02));}
 for(const c of chairs){c.y=y+.45;for(const f of c.feet)chairLegs.push(leg(f.x,f.z,f.ground,c.y-.025));}
 return {x,z,y,yaw,compact,centerGround:center,poleGround,tables,tableLegs,chairs,chairLegs,
  seats:[chairs[0],chairs.at(-1)].map(c=>({x:c.x,y:c.y+.025,z:c.z,yaw:c.yaw}))};
}

/* MAYOR-090: reserve the exact walking centreline plus a pedestrian shoulder.
 * A spatial index bounds work even when hundreds of routes share the same streets.
 * Only interpretive street dressing is moved; route geometry and hubs are immutable.
 */
export function routeClearanceIndex(network){
 const cell=4,buckets=new Map(),seen=new Set();
 const key=(x,z)=>x+','+z;
 for(const route of network?.routes||[])for(let i=1;i<route.points.length;i++){
  const a=route.points[i-1],b=route.points[i];
  if(![a[0],a[1],b[0],b[1]].every(Number.isFinite))continue;
  const ka=key(a[0],a[1]),kb=key(b[0],b[1]),id=ka<kb?ka+'|'+kb:kb+'|'+ka;
  if(seen.has(id))continue;seen.add(id);
  for(let x=Math.floor(Math.min(a[0],b[0])/cell);x<=Math.floor(Math.max(a[0],b[0])/cell);x++)
   for(let z=Math.floor(Math.min(a[1],b[1])/cell);z<=Math.floor(Math.max(a[1],b[1])/cell);z++){
    const k=key(x,z);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push([a,b]);
   }
 }
 return (x,z,r=.55)=>{
  if(![x,z,r].every(Number.isFinite)||r<0)return false;
  for(let i=Math.floor((x-r)/cell);i<=Math.floor((x+r)/cell);i++)
   for(let j=Math.floor((z-r)/cell);j<=Math.floor((z+r)/cell);j++)
    for(const [a,b] of buckets.get(key(i,j))||[]){
     const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
     if(Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t)<r-1e-9)return false;
    }
  return true;
 };
}
/* The cone is open: at its centre the only fabric contact is the apex.
 * Keep the radius and route footprint; extend the pole to the apex with a tiny overlap.
 */
export function cafeParasolSupport(layout){
 const canopyY=layout.y+2.45,height=.6,top=canopyY+height/2+.015,bottom=(layout.poleGround??layout.centerGround)-.015;
 return {canopyY,height,poleY:(top+bottom)/2,poleHeight:top-bottom};
}
/* Conservative entire canopy disk vs surveyed footprint, including the closing edge.
 * Do not infer roof shape or vertical clearance. */
export function cafeCanopyRadius(x,z,volumes,maxRadius=1.7,margin=.08){
 if(![x,z,maxRadius,margin].every(Number.isFinite)||maxRadius<0||margin<0)return 0;
 let clearance=maxRadius+margin;
 for(const {ring} of volumes){
  if(!Array.isArray(ring)||ring.length<3)continue;
  if(pointIn(x,z,ring))return 0;
  for(let i=0;i<ring.length;i++){
   const a=ring[i],b=ring[(i+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1];
   const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
   clearance=Math.min(clearance,Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz));
  }
 }
 const radius=Math.max(0,Math.min(maxRadius,clearance-margin));
 // Keep tables and seats even when no useful shade fits.
 return radius>=.65?radius:0;
}
/* MAYOR-094: conservatively bound the generated roof/trim projection at canopy height.
 * This is model clearance, not surveyed roof geometry. */
export function cafeEaveRadius(layout,volumes,maxRadius=1.7,margin=.08){
 const {x,z,y}=layout;
 if(![x,z,y,maxRadius,margin].every(Number.isFinite)||maxRadius<0||margin<0)return 0;
 const low=y+2.15,high=y+2.75;
 let clearance=maxRadius+margin;
 const limit=(ring,minY,maxY)=>{
  if(maxY<low-margin||minY>high+margin)return;
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
   const a=ring[j],b=ring[i],dx=b[0]-a[0],dz=b[1]-a[1];
   if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
   const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
   clearance=Math.min(clearance,Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz));
  }
  if(inside)clearance=0;
 };
 for(const v of volumes){
  if(v.height_m<2.2||!v.roof?.ridge||!v.walls||!Array.isArray(v.ring))continue;
  const roof=resolveRoof(v);
  for(let i=0;i<v.ring.length;i++){
   const a=v.ring[i],b=v.ring[(i+1)%v.ring.length],wall=v.walls[i];
   if(!wall)continue;
   const [ox,oz,cover]=wall,len=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(len<.4||cover!=null)continue;
   // Match the rendered split edge; honor non-default canopy radius.
    const reach=maxRadius+margin+.42*Math.max(1,Math.abs(ox),Math.abs(oz));
    if(Math.min(a[0],b[0])-reach>x||Math.max(a[0],b[0])+reach<x||Math.min(a[1],b[1])-reach>z||Math.max(a[1],b[1])+reach<z)continue;
    const segments=roofEdgeSegments(roof,v.eave_y,a,b);
    const strip=(out,p=a,q=b)=>[p,q,[q[0]+ox*out,q[1]+oz*out],[p[0]+ox*out,p[1]+oz*out]];
    for(const {p,q,hp,hq} of segments)limit(strip(.42,p,q),Math.min(hp,hq)-.07,Math.max(hp,hq)+.05);
    const heights=segments.flatMap(({hp,hq})=>[hp,hq]);
    if(Math.max(...heights)-Math.min(...heights)<.05&&len>2){
    limit(strip(.14),v.eave_y-.34,v.eave_y-.04);
    if(v.height_m>=8&&v.area_m2>=110)for(let f=1;f*3.05<v.height_m-2;f++)limit(strip(.07),v.base_y+f*3.05+.08,v.base_y+f*3.05+.22);
   }
  }
 }
 const radius=Math.max(0,Math.min(maxRadius,clearance-margin));
 return radius>=.65?radius:0;
}
export function flagAttachment(x,z,yaw,width=.8){const offset=width/2-.01;return {x:x+Math.cos(yaw)*offset,z:z-Math.sin(yaw)*offset,yaw};}
export function terraceObstacles(layout){
 return [{x:layout.x,z:layout.z,r:.08},...layout.tables.map(t=>({x:t.x,z:t.z,r:.36})),...layout.chairs.map(t=>({x:t.x,z:t.z,r:.38}))];
}

/* Instances of one mesh from {x,y,z,yaw,sx,sy,sz}. */
function batch(THREE,geometry,material,items,name,{shadow=true,color=null}={}){
 const mesh=new THREE.InstancedMesh(geometry,material,Math.max(1,items.length));
 const m=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),p=new THREE.Vector3(),s=new THREE.Vector3(),c=new THREE.Color();
 items.forEach((it,i)=>{e.set(it.rx||0,it.yaw||0,it.rz||0);q.setFromEuler(e);p.set(it.x,it.y,it.z);s.set(it.sx??1,it.sy??it.sx??1,it.sz??it.sx??1);m.compose(p,q,s);mesh.setMatrixAt(i,m);if(color){c.setHex(color(it,i));mesh.setColorAt(i,c);}});
 mesh.count=items.length;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
 mesh.frustumCulled=false;mesh.castShadow=shadow;mesh.receiveShadow=true;mesh.name=name;return mesh;
}

// MAYOR-136: one closed, open-top terracotta shell, shared by all instances.
export function windowBoxGeometry(THREE){
 const ring=(x,y,z)=>[[-x,y,-z],[-x,y,z],[x,y,z],[x,y,-z]];
 const ob=ring(.525,-.1,.12),ot=ring(.525,.1,.12),ib=ring(.505,-.075,.10),it=ring(.505,.1,.10);
 const pos=[],uv=[];
 const quad=(a,b,c,d)=>{for(const v of [a,b,c,a,c,d])pos.push(...v);uv.push(0,0,1,0,1,1,0,0,1,1,0,1);};
 for(let i=0;i<4;i++){const j=(i+1)%4;quad(ob[i],ob[j],ot[j],ot[i]);quad(ib[j],ib[i],it[i],it[j]);quad(ot[i],ot[j],it[j],it[i]);}
 quad(ob[3],ob[2],ob[1],ob[0]);quad(...ib);
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.computeVertexNormals();g.computeBoundingBox();return g;
}

// Ground-contact fixtures keep their visible height above the highest sampled ground.
 // Extend downward across the footprint rather than balancing on its centre.
export function fixtureGroundSpan(surfaceHeightAt,x,z,r,visibleHeight){
 const samples=[];
 for(const dx of [-r,0,r])for(const dz of [-r,0,r]){
  const h=surfaceHeightAt(x+dx,z+dz);if(!Number.isFinite(h))return null;samples.push(h);
 }
 const bottom=Math.min(...samples)-.025,top=Math.max(...samples)+visibleHeight;
 return {bottom,top,y:(top+bottom)/2,sy:top-bottom};
}
// Keep the door-derived top and plan; only extend the support downward.
// Missing coverage and buried treads are explicitly not walkability evidence.
// The narrow flight uses the union of its dense fit grid and the legacy support grid.
// Include quarter-width samples rather than assuming the 10-division grid contains them.
export function stoopSampleOffsets(dense=false){
 const out=[];
 for(let i=0;i<=4;i++)for(let j=0;j<=2;j++)out.push([i/4-.5,j/2-.5]);
 if(dense)for(let i=0;i<=10;i++)for(let j=0;j<=6;j++){
  if(i%5===0&&j%3===0)continue;
  out.push([i/10-.5,j/6-.5]);
 }
 return out;
}
export function stoopGroundSupport(surfaceHeightAt,{x,z,y,yaw=0,sx,sy,sz},dense=false){
 const top=y+sy/2,originalBottom=y-sy/2,c=Math.cos(yaw),s=Math.sin(yaw);
 const samples=[];
 const offsets=stoopSampleOffsets(dense);
 for(const [u,v] of offsets){
  const dx=sx*u,dz=sz*v;
  const ground=surfaceHeightAt(x+c*dx+s*dz,z-s*dx+c*dz);
  if(Number.isFinite(ground))samples.push(ground);
 }
 const bottom=samples.length?Math.min(originalBottom,Math.min(...samples)-.025):originalBottom;
 return {y:(top+bottom)/2,sy:top-bottom,top,bottom,covered:samples.length===offsets.length,
  validSamples:samples.length,maxGround:samples.length?Math.max(...samples):null,buried:samples.some(g=>g>top+1e-8),
   interference:samples.length!==offsets.length?'incomplete':samples.every(g=>g>top+1e-8)?'fully-buried':samples.some(g=>g>top+1e-8)?'partial':'clear'};
}
// Raise only feasible complete groups; never move the door, DEM or reservations.
export function planStoopGrades(surfaceHeightAt,doorY,treads){
 const original=treads.map(t=>({...t,...stoopGroundSupport(surfaceHeightAt,t)}));
 if(!original.every(t=>t.covered))return {status:'incomplete',treads:original};
 if(!original.some(t=>t.buried))return {status:'unchanged',treads:original};
 const tops=original.map(t=>Math.max(t.top,t.maxGround+.01));
 for(let i=tops.length-2;i>=0;i--)tops[i]=Math.max(tops[i],tops[i+1]);
 // A raised inner tread can require a higher outer tread too. Propagate
 // the minimum permitted height outwards before declaring infeasibility.
 for(let i=0;i<tops.length;i++)tops[i]=Math.max(tops[i],(i?tops[i-1]:doorY)-.19);
 if(tops.some((top,i)=>{const prev=i?tops[i-1]:doorY;return top>prev+1e-8||prev-top>.19+1e-8;}))return {status:'infeasible',treads:original};
 const adjusted=treads.map((t,i)=>{const next={...t,y:tops[i]-t.sy/2};return {...next,...stoopGroundSupport(surfaceHeightAt,next)};});
 return {status:'raised',treads:adjusted};
}
// MAYOR-184: a narrower interpretive flight may replace an infeasible broad
// decorative flight, but only inside its reserved envelope. Keep the original
// diagnostic separately; a fitted flight is NOT a certified connected route.
export function planNarrowStoop(surfaceHeightAt,door,treads,blocked=()=>false){
 if(!treads.length||!Number.isFinite(door.y)||!Number.isFinite(door.yaw))return null;
 const c=Math.cos(door.yaw),s=Math.sin(door.yaw),threshold=door.y+.13;
 for(const width of [1.02,.9,.8])for(const offset of [0,-.06,.06,-.15,.15]){
  if(Math.abs(offset)+width/2>.56+1e-9||treads.some(t=>Math.abs(offset)+width/2>t.sx/2+1e-9))continue;
  const narrow=treads.map(t=>({...t,x:t.x+c*offset,z:t.z-s*offset,sx:width}));
  const rows=[];let valid=true;
  for(const t of narrow){
   const hs=[];
   const offsets=stoopSampleOffsets(true);
   for(const [u,v] of offsets){
    const dx=width*u,dz=t.sz*v,x=t.x+c*dx+s*dz,z=t.z-s*dx+c*dz,h=surfaceHeightAt(x,z);
    if(!Number.isFinite(h)||blocked(x,z)){valid=false;break;}hs.push(h);
   }
   if(!valid||hs.length!==offsets.length)break;
   rows.push({lo:Math.max(t.y+t.sy/2,Math.max(...hs)+.012),hi:threshold,min:Math.min(...hs),max:Math.max(...hs)});
  }
  if(!valid||rows.length!==narrow.length)continue;
  const last=narrow.at(-1),edge=[];
  for(let i=0;i<=10;i++){
   const dx=width*(i/10-.5),dz=last.sz/2,h=surfaceHeightAt(last.x+c*dx+s*dz,last.z-s*dx+c*dz);
   if(!Number.isFinite(h)){valid=false;break;}edge.push(h);
  }
  if(!valid)continue;
  rows.at(-1).hi=Math.min(threshold,Math.min(...edge)+.19);
  for(let i=rows.length-2;i>=0;i--){rows[i].lo=Math.max(rows[i].lo,rows[i+1].lo);rows[i].hi=Math.min(rows[i].hi,rows[i+1].hi+.19);}
  const fitted=[];let previous=threshold;
  for(let i=0;i<rows.length;i++){
   const r=rows[i],t=narrow[i],top=Math.max(r.lo,previous-.19);
   if(top>Math.min(r.hi,previous)+1e-9){valid=false;break;}
   const bottom=Math.min(r.min-.025,top-.14);
   fitted.push({...t,y:(top+bottom)/2,sy:top-bottom,top,bottom,covered:true,validSamples:stoopSampleOffsets(true).length,maxGround:r.max,buried:false,interference:'clear'});
   previous=top;
  }
  if(valid&&fitted.length===narrow.length&&edge.every(h=>previous-h>=.012-1e-9&&previous-h<=.19+1e-9))
   return {width,offset,treads:fitted,outerDropMin:previous-Math.max(...edge),outerDropMax:previous-Math.min(...edge)};
 }
 return null;
}

// Existing table disks only: an original illustrative café setting, not a
// claim about any particular venue's crockery or current operation.
export function planCafeTableDressing(tables,yaw=0){
 const c=Math.cos(yaw),s=Math.sin(yaw);
 return tables.flatMap(t=>[-1,1].map(side=>({x:t.x+c*side*.15,z:t.z-s*side*.15,y:t.y+.02,yaw})));
}

// Diagnostic only: keep the current geometry and reservations. A sampled
// 0.8m strip within the 1.12m doorway and existing tread rectangles can
// inform a future side approach; it does not establish a continuous route.
export function findStoopEntryStrip(surfaceHeightAt,door,treads,blocked=()=>false){
 const width=.8,c=Math.cos(door.yaw),s=Math.sin(door.yaw);
 for(const offset of [0,-.15,.15]){
  if(Math.abs(offset)+width/2>.56+1e-9||treads.some(t=>Math.abs(offset)+width/2>t.sx/2+1e-9))continue;
  const strip=treads.map(t=>({...t,x:t.x+c*offset,z:t.z-s*offset,sx:width}));
  const plan=planStoopGrades(surfaceHeightAt,door.y+.13,strip);
  if(!['raised','unchanged'].includes(plan.status)||plan.treads.some(t=>!t.covered||t.buried))continue;
  // The facade's existing step top is door.y+0.13, not door.y.
  const firstDrop=door.y+.13-plan.treads[0].top;
  if(firstDrop<0||firstDrop>.19+1e-9)continue;
  const last=plan.treads.at(-1),drops=[];
  for(let i=0;i<=8;i++){
   const dx=width*(i/8-.5),dz=last.sz/2;
   drops.push(last.top-surfaceHeightAt(last.x+c*dx+s*dz,last.z-s*dx+c*dz));
  }
  if(!drops.every(d=>Number.isFinite(d)&&d>=-1e-8&&d<=.19+1e-8))continue;
  if(plan.treads.some(t=>[-width/2,0,width/2].some(dx=>[-t.sz/2,0,t.sz/2].some(dz=>blocked(t.x+c*dx+s*dz,t.z-s*dx+c*dz)))))continue;
  return {status:'sampled-candidate',offset,width,firstDrop,outerDropMin:Math.min(...drops),outerDropMax:Math.max(...drops),tops:plan.treads.map(t=>t.top)};
 }
 return {status:'no-sampled-candidate'};
}
// Sample the outward continuation of a strip to a nearby non-deck route.
// This is a diagnostic only: no installed path, continuous mesh or accessibility claim.
export function sampleStoopApproach(surfaceHeightAt,profile,nearRoute,blocked=()=>false){
 const strip=profile.entryStrip;
 if(strip?.status!=='sampled-candidate')return {status:'not-candidate'};
 const c=Math.cos(profile.yaw),s=Math.sin(profile.yaw),width=strip.width;
 const origin=[profile.doorX+c*strip.offset+s*1.31,profile.doorZ-s*strip.offset+c*1.31];
 let previous=null;
 for(let j=0;j<=30;j++){
  const distance=j*.1,x=origin[0]+s*distance,z=origin[1]+c*distance,heights=[];
  for(let k=0;k<=8;k++){
   const lateral=width*(k/8-.5),px=x+c*lateral,pz=z-s*lateral;
   const h=surfaceHeightAt(px,pz);
   if(!Number.isFinite(h))return {status:'missing-terrain',distance};
   if(blocked(px,pz))return {status:'blocked',distance};
   heights.push(h);
  }
  if(Math.max(...heights)-Math.min(...heights)>width*.25+1e-8)return {status:'cross-grade',distance};
  if(previous&&heights.some((h,k)=>Math.abs(h-previous[k])>.025+1e-8))return {status:'longitudinal-grade',distance};
  if(!previous&&heights.some(h=>strip.tops.at(-1)-h< -1e-8||strip.tops.at(-1)-h>.19+1e-8))return {status:'outer-step',distance};
  if(nearRoute(x,z))return {status:'sampled-route-contact',distance,x,z};
  previous=heights;
 }
 return {status:'no-route-within-3m'};
}
// Diagnostic only: two full-width legs and a sampled swept turning disk.
export function sampleLateralStoopApproach(surfaceHeightAt,profile,nearRoute,blocked=()=>false){
 const strip=profile.entryStrip;
 if(strip?.status!=='sampled-candidate')return {status:'not-candidate'};
 const width=strip.width,yaw=profile.yaw,c=Math.cos(yaw),s=Math.sin(yaw);
 const origin=[profile.doorX+c*strip.offset+s*1.31,profile.doorZ-s*strip.offset+c*1.31],grade=.25,eps=1e-8;
 function cross(x,z,a){
  const hs=[];
  for(let k=0;k<=8;k++){
   const u=width*(k/8-.5),px=x+Math.cos(a)*u,pz=z-Math.sin(a)*u,h=surfaceHeightAt(px,pz);
   if(!Number.isFinite(h)||blocked(px,pz))return null;
   hs.push(h);
  }
  return Math.max(...hs)-Math.min(...hs)<=width*grade+eps?hs:null;
 }
 const start=cross(...origin,yaw);
 if(!start||start.some(h=>strip.tops.at(-1)-h< -eps||strip.tops.at(-1)-h>.19+eps))return {status:'no-sampled-dogleg',attempts:0};
 let attempts=0,best=null;
 for(const lead of [.4,.8]){
  const turn=[origin[0]+s*lead,origin[1]+c*lead];
  let prev=start,valid=true;
  for(let j=1;j<=Math.round(lead/.1);j++){
   const h=cross(origin[0]+s*j*.1,origin[1]+c*j*.1,yaw);
   if(!h||h.some((v,k)=>Math.abs(v-prev[k])>.1*grade+eps)){valid=false;break;}prev=h;
  }
  if(!valid)continue;
  const center=surfaceHeightAt(...turn);
  if(!Number.isFinite(center)||blocked(...turn))continue;
  for(let ring=1;ring<=4&&valid;ring++){
   const radius=width*ring/8;
   for(let i=0;i<32;i++){
    const a=i*Math.PI/16,x=turn[0]+radius*Math.cos(a),z=turn[1]+radius*Math.sin(a),h=surfaceHeightAt(x,z);
    if(!Number.isFinite(h)||blocked(x,z)||Math.abs(h-center)>radius*grade+eps){valid=false;break;}
   }
  }
  if(!valid)continue;
  for(const deg of [-60,-45,-30,30,45,60]){
   attempts++;
   const a=yaw+deg*Math.PI/180,dx=Math.sin(a),dz=Math.cos(a);
   let last=cross(...turn,a);
   if(!last)continue;
   for(let j=1;j<=Math.round((3-lead)/.1);j++){
    const distance=j*.1,x=turn[0]+dx*distance,z=turn[1]+dz*distance,h=cross(x,z,a);
    if(!h||h.some((v,k)=>Math.abs(v-last[k])>.1*grade+eps))break;
    if(nearRoute(x,z)){
     const result={status:'sampled-dogleg-contact',lead,turn,angleDeg:deg,distance:lead+distance,x,z};
     if(!best||result.distance<best.distance)best=result;
     break;
    }
    last=h;
   }
  }
 }
 return best?{...best,attempts}:{status:'no-sampled-dogleg',attempts};
}

// MAYOR-127: opt-in bounded diagnostic, never an installed or accessible path.
// Four-connected 0.4m grid; sample a swept full-width disk every 0.1m.
export function sampleStoopFreeSpace(surfaceHeightAt,profile,nearRoute,blocked=()=>false){
 const strip=profile?.entryStrip;
 if(strip?.status!=='sampled-candidate')return {status:'not-candidate',visited:0};
 const w=strip.width,top=Array.isArray(strip.tops)?strip.tops.at(-1):undefined,yaw=profile.yaw,c=Math.cos(yaw),s=Math.sin(yaw),step=.4,eps=1e-8,grade=.25;
 if(![w,top,yaw,strip.offset,profile.doorX,profile.doorZ].every(Number.isFinite)||w<=0)return {status:'invalid-strip',visited:0};
 const ox=profile.doorX+c*strip.offset+s*1.31,oz=profile.doorZ-s*strip.offset+c*1.31;
 const point=(i,j)=>[ox+c*i*step+s*j*step,oz-s*i*step+c*j*step];
 const offsets=[[0,0]];
 for(let ring=1;ring<=2;ring++)for(let k=0;k<8*ring;k++){
  const a=k*Math.PI/(4*ring),radius=w*ring/4; offsets.push([Math.cos(a)*radius,Math.sin(a)*radius]);
 }
 // A radial centre test alone misses steep steps between adjacent samples.
 const pairs=[];
 for(let i=0;i<offsets.length;i++)for(let j=i+1;j<offsets.length;j++){
  const dist=Math.hypot(offsets[i][0]-offsets[j][0],offsets[i][1]-offsets[j][1]);
  pairs.push([i,j,dist*grade+eps]);
 }
 const cache=new Map();
 function disk(x,z){
  const key=x.toFixed(6)+','+z.toFixed(6);if(cache.has(key))return cache.get(key);
  const hs=[];
  for(const [dx,dz] of offsets){const px=x+dx,pz=z+dz,h=surfaceHeightAt(px,pz);if(!Number.isFinite(h)||blocked(px,pz)){cache.set(key,null);return null;}hs.push(h);}
  const result=pairs.every(([i,j,limit])=>Math.abs(hs[i]-hs[j])<=limit)?hs:null;
  cache.set(key,result);return result;
 }
 const start=disk(ox,oz);
 if(!start||start.some(h=>top-h< -eps||top-h>.19+eps))return {status:'grid-start-rejected',visited:0};
 const nodes=[{i:0,j:0,x:ox,z:oz,depth:0,parent:-1}],seen=new Set(['0,0']);
 for(let head=0;head<nodes.length;head++){
  const n=nodes[head];
  if(nearRoute(n.x,n.z)){
   const points=[];for(let k=head;k>=0;k=nodes[k].parent){const q=nodes[k];points.push([q.x,q.z]);}
   return {status:'sampled-grid-contact',visited:head+1,distance:n.depth*step,points:points.reverse()};
  }
  if(n.depth>=15)continue;
  for(const [di,dj] of [[0,1],[1,0],[-1,0],[0,-1]]){
   const i=n.i+di,j=n.j+dj,key=i+','+j;
   if(Math.abs(i)>10||j<0||j>10||seen.has(key))continue;
   const [x,z]=point(i,j);let prev=disk(n.x,n.z),ok=Boolean(prev);
   for(let k=1;k<=4&&ok;k++){
    const hs=disk(n.x+(x-n.x)*k/4,n.z+(z-n.z)*k/4);
    if(!hs||hs.some((h,m)=>Math.abs(h-prev[m])>.1*grade+eps))ok=false;
    else prev=hs;
   }
   if(ok){seen.add(key);nodes.push({i,j,x,z,depth:n.depth+1,parent:head});}
  }
 }
 return {status:'no-sampled-grid-contact',visited:nodes.length};
}

// Diagnostic only: independent level platforms, not a regraded terrain strip.
// Each tread has a sampled full-width footprint and a bounded top interval.
export function sampleSteppedStoopApproach(surfaceHeightAt,profile,nearRoute,blocked=()=>false){
 const strip=profile?.entryStrip;
 if(strip?.status!=='sampled-candidate')return {status:'not-candidate',visited:0};
 const w=strip.width,top=Array.isArray(strip.tops)?strip.tops.at(-1):undefined,yaw=profile.yaw,eps=1e-8;
 if(![w,top,yaw,strip.offset,profile.doorX,profile.doorZ].every(Number.isFinite)||w<=0)return {status:'invalid-strip',visited:0};
 const c=Math.cos(yaw),s=Math.sin(yaw),ox=profile.doorX+c*strip.offset+s*1.31,oz=profile.doorZ-s*strip.offset+c*1.31;
 const rows=[],rise=.19,step=.4;
 let lo=top,hi=top;
 for(let k=0;k<8;k++){
  const samples=[],edge=[];
  for(let j=0;j<=4;j++)for(let i=0;i<=8;i++){
   const u=w*(i/8-.5),v=step*k+j*.1,x=ox+c*u+s*v,z=oz-s*u+c*v,h=surfaceHeightAt(x,z);
   if(!Number.isFinite(h)||blocked(x,z))return {status:'stepped-footprint-rejected',visited:k};
   samples.push(h);if(j===4)edge.push(h);
  }
  // At most 0.45m above any sampled ground; no sampled terrain clipping.
  lo=Math.max(Math.max(...samples)+.01,lo-rise);
  hi=Math.min(Math.min(...samples)+.45,hi+rise);
  if(lo>hi+eps)return {status:'stepped-level-infeasible',visited:k+1};
  rows.push({lo,hi});
  const distance=step*(k+1),x=ox+s*distance,z=oz+c*distance;
  const endHi=Math.min(hi,Math.min(...edge)+rise);
  if(!nearRoute(x,z)||lo>endHi+eps)continue;
  const levels=[lo];
  for(let j=k-1;j>=0;j--)levels.push(Math.max(rows[j].lo,levels.at(-1)-rise));
  levels.reverse();
  return {status:'sampled-stepped-contact',visited:k+1,distance,x,z,levels};
 }
 return {status:'no-sampled-stepped-contact',visited:rows.length};
}

// Diagnostic only: a bounded square-cell stepped route with one turning landing.
// The local footprint is sampled, not installed or certified as a real stair.
export function sampleTurningStoopApproach(surfaceHeightAt,profile,nearRoute,blocked=()=>false){
 const strip=profile?.entryStrip;
 if(strip?.status!=='sampled-candidate')return {status:'not-candidate',tested:0};
 const w=strip.width,top=strip.tops?.at(-1),yaw=profile.yaw;
 if(![w,top,yaw,strip.offset,profile.doorX,profile.doorZ].every(Number.isFinite)||w<.6||w>1.8)return {status:'invalid-strip',tested:0};
 const c=Math.cos(yaw),s=Math.sin(yaw),eps=1e-8,rise=.19;
 const ox=profile.doorX+c*strip.offset+s*1.31,oz=profile.doorZ-s*strip.offset+c*1.31;
 const point=(u,v)=>[ox+c*u+s*v,oz-s*u+c*v];
 const cache=new Map();
 const platform=(i,j)=>{
  const key=i+','+j;if(cache.has(key))return cache.get(key);
  const u=i*w,v=(j+.5)*w,n=Math.ceil(w/.1),heights=[];
  for(let k=0;k<=n;k++)for(let l=0;l<=n;l++){
   const [x,z]=point(u+w*(k/n-.5),v+w*(l/n-.5)),h=surfaceHeightAt(x,z);
   if(!Number.isFinite(h)||blocked(x,z)){cache.set(key,null);return null;}heights.push(h);
  }
  const lo=Math.max(...heights)+.01,hi=Math.min(...heights)+.45;
  const q=lo<=hi+eps?{i,j,lo,hi}:null;cache.set(key,q);return q;
 };
 let tested=0;
 // Square cells tile without area overlap; the corner cell is a level turning landing.
 for(let forward=1;forward<=4;forward++)for(const side of [-1,1])for(let lateral=1;lateral<=4;lateral++){
  tested++;
  const cells=[...Array.from({length:forward},(_,j)=>[0,j]),...Array.from({length:lateral},(_,i)=>[side*(i+1),forward-1])];
  const rows=[];let lo=top,hi=top;
  for(const [i,j] of cells){
   const q=platform(i,j);if(!q)break;
   lo=Math.max(q.lo,lo-rise);hi=Math.min(q.hi,hi+rise);
   if(lo>hi+eps)break;rows.push({...q,lo,hi});
  }
  if(rows.length!==cells.length)continue;
  const last=rows.at(-1),u=(last.i+side*.5)*w,v=(last.j+.5)*w,[x,z]=point(u,v);
  if(!nearRoute(x,z))continue;
  const edge=[],n=Math.ceil(w/.1);
  for(let k=0;k<=n;k++){const [ex,ez]=point(u,v+w*(k/n-.5));edge.push(surfaceHeightAt(ex,ez));}
  if(edge.some(h=>!Number.isFinite(h)))continue;
  const endLo=Math.max(last.lo,Math.max(...edge)),endHi=Math.min(last.hi,Math.min(...edge)+rise);
  if(endLo>endHi+eps)continue;
  const levels=[endLo];for(let k=rows.length-2;k>=0;k--)levels.push(Math.max(rows[k].lo,levels.at(-1)-rise));
  levels.reverse();
  return {status:'sampled-turning-contact',tested,width:w,turnIndex:forward-1,platforms:rows.map((r,k)=>({center:point(r.i*w,(r.j+.5)*w),level:levels[k]})),end:[x,z]};
 }
 return {status:'no-sampled-turning-contact',tested};
}

// Conservative modeled aperture clearance for the rotating ivy disks. Opening
// metadata is interpretive; protect the pane/leaf, not a claimed surveyed opening.
export function ivyApertureIndex(doors,windows){
 const cell=4,buckets=new Map();let reach=0;
 const key=(x,z)=>x+','+z;
 for(const o of [...doors.map(d=>({...d,w:1.12,h:2.2})),...windows]){
  if(![o.x,o.y,o.z,o.yaw,o.w,o.h].every(Number.isFinite)||o.w<=0||o.h<=0)continue;
  const k=key(Math.floor(o.x/cell),Math.floor(o.z/cell));
  if(!buckets.has(k))buckets.set(k,[]);
  buckets.get(k).push({...o,c:Math.cos(o.yaw),s:Math.sin(o.yaw)});
  reach=Math.max(reach,o.w/2+.20);
 }
 return (x,y,z,r)=>{
  if(![x,y,z,r].every(Number.isFinite)||r<0)return true;
  const d=reach+2*r;
  for(let i=Math.floor((x-d)/cell);i<=Math.floor((x+d)/cell);i++)for(let j=Math.floor((z-d)/cell);j<=Math.floor((z+d)/cell);j++)
   for(const o of buckets.get(key(i,j))||[]){
    if(y+r<o.y||y-r>o.y+o.h)continue;
    const dx=x-o.x,dz=z-o.z;
    if(Math.abs(dx*o.c-dz*o.s)<=o.w/2+r&&Math.abs(dx*o.s+dz*o.c)<=.20+r)return true;
   }
  return false;
 };
}
export function buildCivitaStreetFurnishing(THREE,parent,data,heightAt,{doors=[],windows=[],passages=[],walkNetwork=null,surfaceHeightAt=heightAt,diagnoseFreeSpace=false}={}){
 const layer=new THREE.Group();layer.name='civita-street-furnishing';
 layer.userData={interpretive:true,physicalCollider:false,namedPlacesSource:'OpenStreetMap ODbL'};
 const random=rng(7741);
 const village=data.volumes.filter(v=>{const [x,z]=v.ring[0];return x>-130&&x<200&&z>-120&&z<90;});
 const blocked=(x,z,m=.8)=>village.some(v=>[[0,0],[m,0],[-m,0],[0,m],[0,-m]].some(([dx,dz])=>pointIn(x+dx,z+dz,v.ring)));
 const open=(x,z,reach=10)=>{for(let r=0;r<=reach;r+=.8)for(let a=0;a<12;a++){const px=x+Math.cos(a*.5236)*r,pz=z+Math.sin(a*.5236)*r;if(!blocked(px,pz,1.3))return [px,pz];}return null;};
 const stone=new THREE.MeshStandardMaterial({color:0x9c958a,roughness:.95});
 const darkStone=new THREE.MeshStandardMaterial({color:0x7c766c,roughness:.97});
 const iron=new THREE.MeshStandardMaterial({color:0x24231f,roughness:.6,metalness:.45});
 const wood=new THREE.MeshStandardMaterial({color:0x5a4331,roughness:.86});
 const cream=new THREE.MeshStandardMaterial({color:0xe6dcc6,roughness:.9,side:THREE.DoubleSide});
 const terracotta=new THREE.MeshStandardMaterial({color:0xa25b3f,roughness:.9});
 const white=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,flatShading:true});
 const counts={well:false};
 const routeClear=routeClearanceIndex(walkNetwork),safe=(x,z,r)=>routeClear(x,z,r+.55);
 const reserved=[];
 const available=(x,z,r)=>safe(x,z,r)&&reserved.every(o=>Math.hypot(o.x-x,o.z-z)>=o.r+r+.08);
 const reserve=(x,z,r)=>reserved.push({x,z,r});

 // Stone bollards around the piazza and along the main lane.
 const bollards=[];
 for(const path of data.paths.filter(p=>p.kind==='pedestrian')){
  let run=2;
  for(let i=0;i<path.points.length-1;i++){
   const a=path.points[i],b=path.points[i+1],len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!len)continue;
   const nx=-(b[1]-a[1])/len,nz=(b[0]-a[0])/len;
   while(run<len){
    const t=run/len,side=bollards.length%2?1:-1,x=a[0]+(b[0]-a[0])*t+nx*side*3.2,z=a[1]+(b[1]-a[1])*t+nz*side*3.2,span=fixtureGroundSpan(surfaceHeightAt,x,z,.2,1);
    if(span&&x>-75&&x<170&&!blocked(x,z,.6)&&available(x,z,.3)){bollards.push({x,z,...span});reserve(x,z,.3);}
    run+=7.5;
   }
   run-=len;
  }
 }
 layer.add(batch(THREE,new THREE.CylinderGeometry(.17,.2,1,10),stone,bollards,'civita-piazza-bollards'),
  batch(THREE,new THREE.SphereGeometry(.17,10,6,0,Math.PI*2,0,Math.PI/2),stone,bollards.map(b=>({x:b.x,z:b.z,y:b.top})),'civita-piazza-bollard-caps'));
 counts.bollards=bollards.length;

 // Flag poles at the church end of the piazza, with the town's coloured banners.
 const flagBase=[[-5,-6.5],[2,-3]],flagColors=[0x2f8f4e,0xc4322b,0xe7c94c,0x2f6ea8];
 const poles=[],flags=[];
 flagBase.forEach(([x,z],i)=>{
  let spot=null;for(let r=0;r<=5&&!spot;r+=.8)for(let a=0;a<12&&!spot;a++){const px=x+Math.cos(a*.5236)*r,pz=z+Math.sin(a*.5236)*r;if(!blocked(px,pz,1.3)&&fixtureGroundSpan(surfaceHeightAt,px,pz,.05,8.4)&&available(px,pz,.2))spot=[px,pz];}
  if(!spot)return;const span=fixtureGroundSpan(surfaceHeightAt,...spot,.05,8.4);if(!span)return;reserve(...spot,.2);
  poles.push({x:spot[0],z:spot[1],...span});
  flags.push({...flagAttachment(spot[0],spot[1],.2),y:span.top-1,color:flagColors[i%4]});
 });
 const flagGeo=new THREE.PlaneGeometry(.8,1.9,8,6);{const p=flagGeo.attributes.position;for(let i=0;i<p.count;i++)p.setZ(i,Math.sin(p.getX(i)*4+p.getY(i)*1.5)*.09*Math.max(0,(p.getX(i)+.4)/.8));flagGeo.computeVertexNormals();}
 const cloth=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.85,side:THREE.DoubleSide});
 layer.add(batch(THREE,new THREE.CylinderGeometry(.035,.05,1,8),iron,poles,'civita-flag-poles'),
  batch(THREE,flagGeo,cloth,flags,'civita-flags',{color:it=>it.color}));
 counts.flags=flags.length;

 // Hanging banners on palace fronts, as at the gate and the piazza.
 const near=(o,x,z,r)=>Math.hypot(o.x-x,o.z-z)<r;
 const banners=doors.filter(d=>near(d,-3,6,34)&&d.y>-9).filter((_,i)=>i%4===0).slice(0,8).map((d,i)=>({x:d.x+Math.sin(d.yaw)*.1+Math.cos(d.yaw)*1.7,y:d.y+4.3,z:d.z+Math.cos(d.yaw)*.1-Math.sin(d.yaw)*1.7,yaw:d.yaw,color:[0x9c2a2a,0x2d6a42,0x9c2a2a,0xb08a3a][i%4]}));
 layer.add(batch(THREE,new THREE.PlaneGeometry(.75,1.8),cloth,banners,'civita-wall-banners',{color:it=>it.color}));
 counts.banners=banners.length;

 // Terraces of the named cafes and trattorias: parasol, tables, chairs.
 const terraces=[];
 for(const place of data.places){
  if(!isFoodPlace(place))continue;
  if(place.x<-130||place.x>200)continue;
  // Try the same bounded vicinity as before, but require the entire furniture footprint to be supported.
  let layout=null;
  // Prefer the original full arrangement. Then try rotations and one-table terraces,
  // without relaxing the route shoulder, terrain support or separation constraints.
  for(const compact of [false,true]){
   for(let r=0;r<=9&&!layout;r+=.8)for(let a=0;a<(r===0?1:12)&&!layout;a++){
    const x=place.x+Math.cos(a*.5236)*r,z=place.z+Math.sin(a*.5236)*r;
    if(terraces.some(t=>Math.hypot(t.x-x,t.z-z)<3.8))continue;
    for(const yaw of [0,Math.PI/2,Math.PI/4,-Math.PI/4,Math.PI]){
     // Support the installed furniture on the actual rendered triangles, not the source interpolator.
     const candidate=planCafeTerrace(x,z,surfaceHeightAt,blocked,{yaw,compact});
     if(candidate&&terraceObstacles(candidate).every(o=>available(o.x,o.z,o.r))){layout=candidate;break;}
    }
   }
   if(layout)break;
  }
  if(layout){terraces.push({name:place.name,sourceId:place.id??null,sourceX:place.x,sourceZ:place.z,displacementM:Math.hypot(layout.x-place.x,layout.z-place.z),canopyRadius:cafeEaveRadius(layout,data.volumes,cafeCanopyRadius(layout.x,layout.z,data.volumes)),...layout});reserved.push(...terraceObstacles(layout));}
 }
 const parasols=[],parasolPoles=[],tables=[],tableLegs=[],chairs=[],chairLegs=[],tableDressing=[];
 terraces.forEach((t,i)=>{
  const support=cafeParasolSupport(t);
  if(t.canopyRadius>0){
   parasols.push({x:t.x,y:support.canopyY,z:t.z,sx:t.canopyRadius/1.7,sy:1,sz:t.canopyRadius/1.7,color:[0xf4e5cd,0xd7b88f,0xc4bda2,0xe9d6b7][i%4]});
   parasolPoles.push({x:t.x,y:support.poleY,z:t.z,sy:support.poleHeight});
  }
  tables.push(...t.tables);tableLegs.push(...t.tableLegs);tableDressing.push(...planCafeTableDressing(t.tables,t.yaw));
  chairs.push(...t.chairs);chairLegs.push(...t.chairLegs);
 });
 layer.add(batch(THREE,new THREE.ConeGeometry(1.7,.6,8,1,true),cream,parasols,'civita-parasols',{color:it=>it.color}),
  batch(THREE,new THREE.CylinderGeometry(.03,.03,1,6),iron,parasolPoles,'civita-parasol-poles'),
  batch(THREE,new THREE.CylinderGeometry(.36,.36,.04,14),wood,tables,'civita-cafe-tables'),
  batch(THREE,new THREE.CylinderGeometry(.04,.06,1,6),iron,tableLegs,'civita-cafe-table-legs'),
  batch(THREE,new THREE.BoxGeometry(.045,1,.045),iron,chairLegs,'civita-cafe-chair-legs'),
  batch(THREE,new THREE.BoxGeometry(.38,.05,.38),wood,chairs,'civita-cafe-chair-seats'),
  batch(THREE,new THREE.BoxGeometry(.38,.42,.04),wood,chairs.map(c=>({...c,x:c.x+Math.sin(c.yaw)*.18,y:c.y+.22,z:c.z+Math.cos(c.yaw)*.18})),'civita-cafe-chair-backs'));
 // Low ceramic settings remain entirely above the existing tabletop disks.
 const ceramic=new THREE.MeshStandardMaterial({color:0xe8e0c8,roughness:.65});
 layer.add(batch(THREE,new THREE.CylinderGeometry(.073,.073,.012,12),ceramic,tableDressing.map(t=>({...t,y:t.y+.006})),'civita-cafe-saucers'),
  batch(THREE,new THREE.CylinderGeometry(.037,.029,.065,10),ceramic,tableDressing.map(t=>({...t,y:t.y+.0445})),'civita-cafe-cups'));
 counts.cafeTableSettings=tableDressing.length;
 counts.terraces=terraces.length;counts.parasols=parasols.length;counts.reducedParasols=terraces.filter(t=>t.canopyRadius>0&&t.canopyRadius<1.7-1e-8).length;counts.unshadedTerraces=terraces.filter(t=>t.canopyRadius===0).length;counts.compactTerraces=terraces.filter(t=>t.compact).length;counts.rotatedTerraces=terraces.filter(t=>t.yaw!==0).length;counts.cafeChairs=chairs.length;counts.cafeChairLegs=chairLegs.length;

 // Require explicit source classification. In the current dataset "il pozzo
 // dei desideri" is a restaurant, not a mapped well, so this branch is absent.
 const wellPlace=data.places.find(p=>isMappedWaterWell(p)&&Number.isFinite(p.x)&&Number.isFinite(p.z));
 if(wellPlace){
  // Existing interpretive geometry is retained for a future explicit well source.
  let spot=null;for(let r=0;r<=6&&!spot;r+=.8)for(let a=0;a<12&&!spot;a++){const x=wellPlace.x+Math.cos(a*.5236)*r,z=wellPlace.z+Math.sin(a*.5236)*r;if(!blocked(x,z,1.3)&&Number.isFinite(heightAt(x,z))&&available(x,z,1.1))spot=[x,z];}
  if(!spot)spot=open(wellPlace.x,wellPlace.z,6);
  if(spot&&Number.isFinite(heightAt(...spot))){const support=fixtureGroundSpan(surfaceHeightAt,...spot,.9,.9);
    const g=support?support.top-.9:heightAt(...spot),bottom=support?support.bottom-g:0,well=new THREE.Group();
    well.userData={renderedSupportVerified:Boolean(support),sourceId:wellPlace.id??null,sourceClassification:'water_well',shapeInterpretive:true,positionInterpretive:true};counts.wellRenderedSupport=Boolean(support);well.name='civita-well';well.position.set(spot[0],g,spot[1]);layer.add(well);reserve(...spot,1.1);counts.wellRouteConflict=!safe(...spot,1.1);
   const add=(geo,mat,x,y,z,rz=0)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.rotation.z=rz;m.castShadow=m.receiveShadow=true;well.add(m);return m;};
   add(new THREE.CylinderGeometry(.82,.9,.9-bottom,16,1,true),stone,0,(.9+bottom)/2,0).name='civita-well-masonry';add(new THREE.TorusGeometry(.82,.09,8,20),darkStone,0,.92,0).rotation.x=Math.PI/2;
   // The outer cylinder is front-sided; a viewer looking into it previously saw no inner masonry.
   // Interpretive 85mm lining, inward-facing, seated into the existing coping and dark surface.
   const linerBottom=.41,linerTop=.92,linerTopRadius=.735;
   const linerBottomRadius=.82+.08*(.9-linerBottom)/(.9-bottom)-.085;
   const linerMaterial=stone.clone();linerMaterial.side=THREE.BackSide;
   add(new THREE.CylinderGeometry(linerTopRadius,linerBottomRadius,linerTop-linerBottom,16,1,true),linerMaterial,0,(linerTop+linerBottom)/2,0).name='civita-well-inner-masonry';
   const waterY=.42,waterRadius=linerBottomRadius+(linerTopRadius-linerBottomRadius)*(waterY-linerBottom)/(linerTop-linerBottom)+.005;
   const water=add(new THREE.CircleGeometry(waterRadius,16),new THREE.MeshStandardMaterial({color:0x101412,roughness:.3}),0,waterY,0);
   water.rotation.x=-Math.PI/2;water.name='civita-well-dark-surface';
   for(const s of [-1,1])add(new THREE.BoxGeometry(.06,1.9,.06),iron,s*.78,1.8,0);
   add(new THREE.TorusGeometry(.78,.03,6,18,Math.PI),iron,0,2.74,0).name='civita-well-iron-arch';
   add(new THREE.CylinderGeometry(.09,.09,.22,10),iron,0,3.3,0).name='civita-well-pulley';
   // The pulley top was 80mm below the arch crown's inner surface.
   add(new THREE.CylinderGeometry(.035,.035,.125,10),iron,0,3.4575,0).name='civita-well-pulley-hanger';
   counts.well=true;}
 }

 // Stone stoops at some doors, and pots along them.
 const stoopReservations=new Map();
 const stoopDoors=doors.filter(d=>{const ox=d.x+Math.sin(d.yaw)*1.2,oz=d.z+Math.cos(d.yaw)*1.2;if(!(random()<.32&&!blocked(ox,oz,.3)))return false;
  const footprints=[0,1,2].map(i=>{const out=.5+i*.32;return {x:d.x+Math.sin(d.yaw)*out,z:d.z+Math.cos(d.yaw)*out,r:Math.hypot((1.5+i*.2)/2,.17)};});
  if(!footprints.every(o=>available(o.x,o.z,o.r)))return false;reserved.push(...footprints);stoopReservations.set(d,footprints);return true;
 });
 const treads=[];let extended=0,missing=0,buried=0;
  const interference={clear:0,partial:0,'fully-buried':0,incomplete:0};
 const gradeGroups={unchanged:0,raised:0,infeasible:0,incomplete:0};
 const gradeProfiles=[];let entryStripCandidates=0,narrowRebuilt=0;
 stoopDoors.forEach(d=>{
  const old=Array.from({length:3},(_,i)=>{const out=.5+i*.32;return {x:d.x+Math.sin(d.yaw)*out,y:d.y-.08-i*.13,z:d.z+Math.cos(d.yaw)*out,yaw:d.yaw,sx:1.5+i*.2,sy:.14,sz:.34};});
  // Match the rendered facade step (centre d.y+.05, thickness .16).
  const thresholdY=d.y+.13;
  const plan=planStoopGrades(surfaceHeightAt,thresholdY,old);gradeGroups[plan.status]++;
  const groundMax=plan.treads.map(t=>t.maxGround);
  const aboveDoorM=plan.treads.every(t=>t.covered)?Math.max(0,...groundMax.map(y=>y+.01-thresholdY)):null;
  const entryStrip=plan.status==='infeasible'?findStoopEntryStrip(surfaceHeightAt,d,old,(x,z)=>blocked(x,z,0)):null;
  if(entryStrip?.status==='sampled-candidate')entryStripCandidates++;
  const narrow=plan.status==='infeasible'?planNarrowStoop(surfaceHeightAt,d,old,(x,z)=>blocked(x,z,0)):null;
  if(narrow)narrowRebuilt++;
  gradeProfiles.push({first:treads.length,doorX:d.x,doorZ:d.z,yaw:d.yaw,doorY:d.y,thresholdY,status:plan.status,
   tops:plan.treads.map(t=>t.top),groundMax,aboveDoorM,entryStrip,installedNarrow:narrow?{width:narrow.width,offset:narrow.offset,tops:narrow.treads.map(t=>t.top),outerDropMin:narrow.outerDropMin,outerDropMax:narrow.outerDropMax,connectedRouteVerified:false}:null});
  for(const support of narrow?narrow.treads:plan.treads){
   if(support.sy>.14+1e-8)extended++;
   if(!support.covered)missing++;
   if(support.buried)buried++;
   interference[support.interference]++;
   treads.push(support);
  }
 });
 counts.stoopGradeGroups=gradeGroups;counts.stoopEntryStripCandidates=entryStripCandidates;counts.stoopNarrowRebuilt=narrowRebuilt;
 layer.userData.stoopGradeProfiles=gradeProfiles;
 counts.stoopTreadsExtended=extended;counts.stoopTreadsUnverified=missing;counts.stoopTreadsBuried=buried;counts.stoopInterference=interference;
 layer.add(batch(THREE,new THREE.BoxGeometry(1,1,1),darkStone,treads,'civita-door-stoops'));
 counts.stoops=stoopDoors.length;

 // Window boxes and small iron balconies on upper floors.
 const upper=windows.filter(w=>w.y-heightAt(w.x,w.z)>2.4);
 const boxes=upper.filter(()=>random()<.14),balconies=upper.filter(()=>random()<.05);
 const out=(w,d,dy=0)=>({x:w.x+Math.sin(w.yaw)*d,y:w.y+dy,z:w.z+Math.cos(w.yaw)*d,yaw:w.yaw});
 // Window boxes start 0.16m beyond the wall face. Two compact iron brackets
 // bridge that gap, with a wall plate and a horizontal bearing under each box.
 // Keep their outward extent inside the existing box projection.
 const boxBrackets=boxes.flatMap(w=>[-1,1].flatMap(side=>{
  const at=(depth,dy)=>{const p=out(w,depth,dy);return {...p,x:p.x+Math.cos(w.yaw)*side*.34,z:p.z-Math.sin(w.yaw)*side*.34};};
  return [{...at(.14,-.225),sx:.06,sy:.06,sz:.32},
   {...at(.015,-.26),sx:.065,sy:.28,sz:.07}];
 }));
 layer.add(batch(THREE,new THREE.BoxGeometry(1,1,1),iron,boxBrackets,'civita-window-box-brackets'));
 const flowers=boxes.flatMap(w=>[-.3,0,.3].map(k=>{const p=out(w,.3,.1);return {...p,x:p.x+Math.cos(w.yaw)*k,z:p.z-Math.sin(w.yaw)*k,sx:.9+random()*.5,kind:random()};}));
 layer.add(batch(THREE,windowBoxGeometry(THREE),terracotta,boxes.map(w=>out(w,.28,-.1)),'civita-window-boxes'),
  batch(THREE,new THREE.BoxGeometry(1.0102,.140,.2002),new THREE.MeshStandardMaterial({color:0x554335,roughness:1}),boxes.map(w=>out(w,.28,-.105)),'civita-window-box-soil'),
  batch(THREE,new THREE.IcosahedronGeometry(.17,0),white,flowers,'civita-window-flowers',{color:it=>it.kind<.55?0xb5332e:it.kind<.75?0xd86a8a:0x48683a}));
 const rails=balconies.flatMap(w=>{const base=out(w,.62,.0),items=[];for(let k=-3;k<=3;k++)items.push({x:base.x+Math.cos(w.yaw)*k*.2,y:base.y+.42,z:base.z-Math.sin(w.yaw)*k*.2,yaw:w.yaw,sx:.025,sy:.84,sz:.025});return items;});
 const slabs=balconies.map(w=>({...out(w,.36,-.04),sx:1.5,sy:.09,sz:.74}));
 const topRails=balconies.map(w=>({...out(w,.64,.84),sx:1.4,sy:.035,sz:.035}));
 // Return the rail along both open slab edges. All posts meet the slab,
 // and the return rails overlap the front rail; no extra projection.
 const returns=balconies.flatMap(w=>[-1,1].flatMap(side=>{
  const at=(depth,dy)=>{const p=out(w,depth,dy);return {...p,x:p.x+Math.cos(w.yaw)*side*.63,z:p.z-Math.sin(w.yaw)*side*.63};};
  return [{...at(.37,.84),sx:.035,sy:.035,sz:.56},
   ...[.12,.38].map(depth=>({...at(depth,.42),sx:.025,sy:.84,sz:.025}))];
 }));
 layer.add(batch(THREE,new THREE.BoxGeometry(1,1,1),stone,slabs,'civita-balcony-slabs'),
  batch(THREE,new THREE.BoxGeometry(1,1,1),iron,[...rails,...topRails],'civita-balcony-rails'),
  batch(THREE,new THREE.BoxGeometry(1,1,1),iron,returns,'civita-balcony-side-rails'));
 counts.windowBoxes=boxes.length;counts.balconies=balconies.length;

 // Virginia creeper and ivy in whole sheets over parts of a front, as in the photographs.
 const leaves=[],ivyHitsAperture=ivyApertureIndex(doors,windows);let ivyApertureExcluded=0;
 const leafColors=[0x4f7a2e,0x5f8a34,0x3f6a2a,0x6f9440,0x7c9c44];
 const candidates=[];
 for(const v of village){
  // A block with an open passage has no wall where the lane runs through it.
  if(v.height_m<4||passages.some(p=>p.volumes.some(c=>c.volume===v.id)))continue;
  v.ring.forEach((a,i)=>{const b=v.ring[(i+1)%v.ring.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]),[ox,oz,cover]=v.walls[i];if(len<4||cover!=null)return;const mx=(a[0]+b[0])/2+ox*1.6,mz=(a[1]+b[1])/2+oz*1.6;if(blocked(mx,mz,.2)||!Number.isFinite(heightAt(mx,mz)))return;candidates.push({v,a,b,len,ox,oz});});
 }
 const sheets=candidates.filter(()=>random()<.13);
 for(const {v,a,b,len,ox,oz} of sheets){
  const tx=(b[0]-a[0])/len,tz=(b[1]-a[1])/len,width=Math.min(len,3+random()*6),start=random()*(len-width),top=Math.min(v.height_m,3+random()*v.height_m),seed=random()*50,yaw=Math.atan2(ox,oz);
  const edge=u=>top*(.62+.38*Math.sin(u*1.3+seed)*Math.sin(u*.47+seed*2));
  const n=Math.round(width*top*30);
  for(let k=0;k<n;k++){
   const u=random()*width,h=random()*top;if(h>edge(u))continue;
   const along=start+u,x=a[0]+tx*along,z=a[1]+tz*along,g=heightAt(x+ox,z+oz);if(!Number.isFinite(g))continue;
   const out=.07+random()*.1;const leaf={volumeId:v.id,x:x+ox*out,y:Math.max(g,v.base_y)+h,z:z+oz*out,rx:(random()-.5)*.9,yaw:yaw+(random()-.5)*.9,rz:random()*6.3,sx:.8+random()*.8,tone:Math.floor(random()*leafColors.length)};
   // Consume all original random draws, even for rejected leaves.
   if(ivyHitsAperture(leaf.x,leaf.y,leaf.z,.15*leaf.sx)){ivyApertureExcluded++;continue;}
   leaves.push(leaf);
  }
 }
 const leafMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.75,side:THREE.DoubleSide});
 const ivy=batch(THREE,new THREE.CircleGeometry(.15,5),leafMat,leaves,'civita-ivy',{shadow:false,color:it=>leafColors[it.tone]});layer.add(ivy);
 counts.ivy=leaves.length;counts.ivySheets=sheets.length;counts.ivyApertureExcluded=ivyApertureExcluded;
 // The existing house cutaway must also reveal the room through its exterior
 // ivy. Ownership comes from the exact survey volume used to generate each
 // leaf, never a guessed spatial boundary. Keep an exact float32 snapshot so
 // returning outdoors restores every original matrix without recomposition.
 ivy.userData.sourceVolumeIds=leaves.map(leaf=>leaf.volumeId);
 const ivyByVolume=new Map();leaves.forEach((leaf,i)=>{if(!ivyByVolume.has(leaf.volumeId))ivyByVolume.set(leaf.volumeId,[]);ivyByVolume.get(leaf.volumeId).push(i);});
 const ivyOriginalMatrices=ivy.instanceMatrix.array.slice();let ivyCutVolume=null,ivyHidden=[];
 counts.ivyHomeCutHidden=0;
 const setHomeCut=(active,home)=>{
  const id=active&&home?.volumeId?home.volumeId:null;
  if(id===ivyCutVolume)return ivyHidden.length;
  const matrices=ivy.instanceMatrix.array,previouslyHidden=ivyHidden;
  for(const i of previouslyHidden)matrices.set(ivyOriginalMatrices.subarray(i*16,i*16+16),i*16);
  ivyHidden=ivyByVolume.get(id)||[];
  for(const i of ivyHidden)matrices.fill(0,i*16,i*16+12); // zero scale; retain translation and homogeneous coordinate
  if(previouslyHidden.length||ivyHidden.length)ivy.instanceMatrix.needsUpdate=true;
  ivyCutVolume=id;counts.ivyHomeCutHidden=ivyHidden.length;return ivyHidden.length;
 };

 // Civita's cats, on doorsteps and ledges.
 const cats=doors.filter(()=>random()<.03).map(d=>({x:d.x+Math.sin(d.yaw)*1.05+Math.cos(d.yaw)*.8,y:d.y,z:d.z+Math.cos(d.yaw)*1.05-Math.sin(d.yaw)*.8,yaw:random()*6.3,tone:random()})).filter(c=>!blocked(c.x,c.z,.1));
 let catGroundMissing=0;
 const groundedCats=cats.flatMap(c=>{const y=surfaceHeightAt(c.x,c.z);if(!Number.isFinite(y)){catGroundMissing++;return [];}return [{...c,y}];});
 const catColor=it=>it.tone<.33?0x2a2622:it.tone<.66?0xa8763e:0x8d8a84;
 const fwd=(c,k,dy)=>({...c,x:c.x+Math.sin(c.yaw)*k,y:c.y+dy,z:c.z+Math.cos(c.yaw)*k});
 layer.add(batch(THREE,new THREE.SphereGeometry(.14,10,8),white,groundedCats.map(c=>({...fwd(c,0,.16),sx:.9,sy:1.15,sz:1.3})),'civita-cat-bodies',{color:catColor}),
  batch(THREE,new THREE.SphereGeometry(.09,10,8),white,groundedCats.map(c=>fwd(c,.13,.36)),'civita-cat-heads',{color:catColor}),
  batch(THREE,new THREE.ConeGeometry(.035,.08,4),white,groundedCats.flatMap(c=>[-1,1].map(s=>{const h=fwd(c,.13,.45);return {...c,x:h.x+Math.cos(c.yaw)*s*.05,y:h.y,z:h.z-Math.sin(c.yaw)*s*.05,tone:c.tone};})),'civita-cat-ears',{color:catColor}));
 counts.cats=groundedCats.length;counts.catGroundMissing=catGroundMissing;

 parent.add(layer);
 // Evaluate candidate continuations only after every furnishing reservation is known.
 const groundRoutes=walkNetwork?routeClearanceIndex({routes:walkNetwork.routes.filter(r=>!r.deck)}):null;
 const approachCounts={},lateralCounts={},gridCounts={},steppedCounts={},turningCounts={};
 gradeProfiles.forEach((profile,i)=>{
  if(profile.entryStrip?.status!=='sampled-candidate')return;
  const own=new Set(stoopReservations.get(stoopDoors[i])||[]);
  const approach=groundRoutes?sampleStoopApproach(surfaceHeightAt,profile,(x,z)=>!groundRoutes(x,z,.15),
   (x,z)=>blocked(x,z,0)||reserved.some(o=>!own.has(o)&&Math.hypot(x-o.x,z-o.z)<o.r+.08)):{status:'no-network'};
  profile.approach=approach;approachCounts[approach.status]=(approachCounts[approach.status]||0)+1;
   const lateral=groundRoutes&&approach.status!=='sampled-route-contact'?sampleLateralStoopApproach(surfaceHeightAt,profile,(x,z)=>!groundRoutes(x,z,.15),
    (x,z)=>blocked(x,z,0)||reserved.some(o=>!own.has(o)&&Math.hypot(x-o.x,z-o.z)<o.r+.08)):{status:groundRoutes?'direct-contact':'no-network'};
   profile.lateralApproach=lateral;lateralCounts[lateral.status]=(lateralCounts[lateral.status]||0)+1;
   if(diagnoseFreeSpace){
    const grid=groundRoutes&&approach.status!=='sampled-route-contact'&&lateral.status!=='sampled-dogleg-contact'?sampleStoopFreeSpace(surfaceHeightAt,profile,(x,z)=>!groundRoutes(x,z,.15),(x,z)=>blocked(x,z,0)||reserved.some(o=>!own.has(o)&&Math.hypot(x-o.x,z-o.z)<o.r+.08)):{status:groundRoutes?'prior-contact':'no-network',visited:0};
    profile.freeSpaceApproach=grid;gridCounts[grid.status]=(gridCounts[grid.status]||0)+1;
    const stepped=groundRoutes&&!['prior-contact','sampled-grid-contact'].includes(grid.status)?sampleSteppedStoopApproach(surfaceHeightAt,profile,(x,z)=>!groundRoutes(x,z,.15),(x,z)=>blocked(x,z,0)||reserved.some(o=>!own.has(o)&&Math.hypot(x-o.x,z-o.z)<o.r+.08)):{status:groundRoutes?'prior-contact':'no-network',visited:0};
    profile.steppedApproach=stepped;steppedCounts[stepped.status]=(steppedCounts[stepped.status]||0)+1;
    const turning=groundRoutes&&!['prior-contact','sampled-stepped-contact'].includes(stepped.status)?sampleTurningStoopApproach(surfaceHeightAt,profile,(x,z)=>!groundRoutes(x,z,.15),(x,z)=>blocked(x,z,0)||reserved.some(o=>!own.has(o)&&Math.hypot(x-o.x,z-o.z)<o.r+.08)):{status:groundRoutes?'prior-contact':'no-network',tested:0};
    profile.turningApproach=turning;turningCounts[turning.status]=(turningCounts[turning.status]||0)+1;
   }
 });
 counts.stoopApproaches=approachCounts;counts.stoopLateralApproaches=lateralCounts;if(diagnoseFreeSpace){counts.stoopFreeSpaceApproaches=gridCounts;counts.stoopSteppedApproaches=steppedCounts;counts.stoopTurningApproaches=turningCounts;}
 // What a walker has to step around.
 const obstacles=reserved;
 counts.routeClearanceChecked=Boolean(walkNetwork);
 counts.routeConflictObjects=walkNetwork?obstacles.filter(o=>!safe(o.x,o.z,o.r)).length:null;
 const seats=terraces.flatMap((t,i)=>i%2?[]:t.seats);
 return {layer,counts,terraces,obstacles,seats,setHomeCut};
}
