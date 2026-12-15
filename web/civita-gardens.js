/* MAYOR-141: OSM garden outline + unmodified Lazio rendered terrain.
 * Low plant shapes, colours and spacing are interpretive.
 * No new path, terrace, pergola, fence, species or measured planting claim.
 */
import {geoToCivita} from './civita-geo.mjs?v=mayor139';
const PLANT_SPACING=.95,GROUND_COVER_SPACING=.32,MAX_SUPPORT_RELIEF=1.5;

// MAYOR-361: suppress only interpretive planting on consistently mineral
// pixels of the existing locally rendered DBGT land-cover proxy. This is NOT
// an orthophoto, field survey, species map, or a correction to the garden outline.
const DRAPE_EXTENT=[-440,-110,180,170],COVER_EXTENT=[155,-104,177,-81];
const COVER_KEY=Symbol('garden-cover-screen');
export function gardenMineralPixel(r,g,b,a=255){
 if(![r,g,b,a].every(Number.isFinite)||Math.min(r,g,b)<0||Math.max(r,g,b)>255||a!==255)return false;
 const hi=Math.max(r,g,b),lo=Math.min(r,g,b);
 return hi>=30&&g<=r+2&&(hi-lo)/hi<=.22;
}
export function gardenMineralFootprint(sample,x,z,r){
 if(typeof sample!=='function'||![x,z,r].every(Number.isFinite)||r<0)return false;
 return [[0,0],[r,0],[-r,0],[0,r],[0,-r]].every(([dx,dz])=>sample(x+dx,z+dz)===true);
}
export function gardenDrapeSampler(pixels,width,height,extent){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||
 !pixels||pixels.length!==width*height*4||!Array.isArray(extent)||extent.length!==4||
 !extent.every(Number.isFinite)||extent[2]<=extent[0]||extent[3]<=extent[1])return null;
 return (x,z)=>{
  const u=(x-extent[0])/(extent[2]-extent[0]),v=(z-extent[1])/(extent[3]-extent[1]);
  if(![u,v].every(Number.isFinite)||u<0||v<0||u>=1||v>=1)return null;
  const k=4*(Math.floor(v*height)*width+Math.floor(u*width));
  return gardenMineralPixel(pixels[k],pixels[k+1],pixels[k+2],pixels[k+3]);
 };
}
async function loadGardenDrape(){
 if(typeof Image==='undefined'||typeof document==='undefined')return null;
 try{
  const image=new Image();
  const ok=await new Promise(resolve=>{
   let done=false;const finish=v=>{if(done)return;done=true;clearTimeout(timer);image.onload=image.onerror=null;resolve(v);};
   const timer=setTimeout(()=>finish(false),4000);
   image.onload=()=>finish(true);image.onerror=()=>finish(false);
   image.src=new URL('./data/civita-ground-inner.jpg',import.meta.url).href;
  });
  if(!ok||image.naturalWidth!==2480||image.naturalHeight!==1120)return null;
  const [x,z,X,Z]=COVER_EXTENT,scale=4,w=(X-x)*scale,h=(Z-z)*scale;
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return null;
  ctx.drawImage(image,(x-DRAPE_EXTENT[0])*scale,(z-DRAPE_EXTENT[1])*scale,w,h,0,0,w,h);
  return gardenDrapeSampler(ctx.getImageData(0,0,w,h).data,w,h,COVER_EXTENT);
 }catch{return null;}
}
function gardenSourceCover(source,data){
 const inner=data?.dem?.inner;
 return data?.source?.license==='CC-BY-4.0'&&inner?.texture==='civita-ground-inner.jpg'&&
 Array.isArray(inner.extent)&&inner.extent.length===4&&inner.extent.every((v,i)=>v===DRAPE_EXTENT[i])
 ?source?.[COVER_KEY]??null:null;
}

const inside=(x,z,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;};
const distance=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);};
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function area(r){let a=0;for(let i=1;i<r.length;i++)a+=r[i-1][0]*r[i][1]-r[i][0]*r[i-1][1];return Math.abs(a)/2;}
export function validateCivitaGardens(data){
 const f=data?.feature,s=data?.source,r=f?.coordinates;
 if(s?.license!=='ODbL-1.0'||s.crs!=='EPSG:4326'||!/^https:\/\/api\.openstreetmap\.org\//.test(s.url||'')||!/^[a-f0-9]{64}$/.test(s.raw_sha256||''))throw new TypeError('Garden source provenance missing');
 if(f?.source_type!=='way'||f.source_id!=='692742596'||!Number.isInteger(f.version)||f.version<1||f.tags?.leisure!=='garden'||!Array.isArray(r)||r.length<4||r.length>100)throw new TypeError('Invalid mapped garden');
 if(r.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||p[0]<12.11||p[0]>12.12||p[1]<42.625||p[1]>42.63)||r[0].some((v,i)=>v!==r.at(-1)[i]))throw new TypeError('Garden ring is not bounded and closed');
 const nodes=new Map((data.nodes||[]).map(n=>[n.id,n]));
 if(f.node_refs?.length!==r.length||f.node_refs[0]!==f.node_refs.at(-1)||new Set(f.node_refs.slice(0,-1)).size!==r.length-1)throw new TypeError('Garden node topology invalid');
 for(let i=0;i<r.length;i++){const n=nodes.get(f.node_refs[i]);if(!n||!Number.isInteger(n.version)||n.version<1||n.lon!==r[i][0]||n.lat!==r[i][1])throw new TypeError('Garden node provenance mismatch');}
 for(let i=0;i<r.length-1;i++)for(let j=i+2;j<r.length-1;j++){
  if(i===0&&j===r.length-2)continue;
  if(cross(r[i],r[i+1],r[j])*cross(r[i],r[i+1],r[j+1])<=0&&cross(r[j],r[j+1],r[i])*cross(r[j],r[j+1],r[i+1])<=0)throw new TypeError('Garden ring self-intersects');
 }
 const local=r.map(([lon,lat])=>{const p=geoToCivita(lat,lon);return [p.x,p.z];});
 if(area(local)<10||area(local)>3000)throw new TypeError('Garden outline area is implausible');
 return data;
}
// MAYOR-198: a transient local asset failure must not silently erase the mapped garden.
// One retry for transport/temporary HTTP errors only; never bypass source validation.
export async function loadCivitaGardens(fetcher=globalThis.fetch,onStatus=()=>{}){
 const url=new URL('./data/civita-gardens.json',import.meta.url);
 for(let attempt=1;attempt<=2;attempt++){
  const fail=reason=>onStatus({attempt,reason,retrying:attempt===1});
  let response;
  try{response=await fetcher(url,{cache:attempt===1?'default':'reload',signal:AbortSignal.timeout(10000)});}
  catch(error){fail(error?.name==='TimeoutError'?'timeout':'transport');if(attempt===1)continue;return null;}
  if(!response.ok){
   const status=response.status;
   if(status===408||status===429||status>=500&&status<=599){fail('HTTP '+status);if(attempt===1)continue;}
   else onStatus({attempt,reason:'HTTP '+(status??'unavailable'),retrying:false});
   return null;
  }
  let source;
  try{source=await response.json();}
  catch(error){
   if(error instanceof SyntaxError){onStatus({attempt,reason:'invalid JSON',retrying:false});return null;}
   fail('body transport');if(attempt===1)continue;return null;
  }
  try{validateCivitaGardens(source);}
  catch{onStatus({attempt,reason:'invalid source',retrying:false});return null;}
  const cover=await loadGardenDrape();if(cover)Object.defineProperty(source,COVER_KEY,{value:cover});
  onStatus({attempt,reason:'ready',retrying:false});return source;
 }
 return null;
}
export function gardenClearance(data,walks){
 const buckets=new Map(),seen=new Set(),key=(x,z)=>x+','+z;
 const add=(item,bounds)=>{for(let x=Math.floor(bounds[0]/8);x<=Math.floor(bounds[2]/8);x++)for(let z=Math.floor(bounds[1]/8);z<=Math.floor(bounds[3]/8);z++){const k=key(x,z);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(item);}};
 for(const {ring} of data.volumes){const xx=ring.map(p=>p[0]),zz=ring.map(p=>p[1]);add({ring},[Math.min(...xx)-.03,Math.min(...zz)-.03,Math.max(...xx)+.03,Math.max(...zz)+.03]);}
 // Retaining/boundary walls are real source lines and have rendered thickness.
 // Reserve their half-width plus a small safety margin for all garden roots.
 for(const [lines,reserve] of [[data.retaining_walls||[],.25],[data.boundary_walls||[],.20]])for(const line of lines)for(let i=1;i<line.length;i++){
  const a=line[i-1],b=line[i];if(![a[0],a[1],b[0],b[1]].every(Number.isFinite))continue;
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<.05||len>60)continue;
  add({a,b,reserve},[Math.min(a[0],b[0])-reserve,Math.min(a[1],b[1])-reserve,Math.max(a[0],b[0])+reserve,Math.max(a[1],b[1])+reserve]);
 }
 // MAYOR-230: protect individually surveyed tree roots in every planting pass.
 // This 0.60m reserve is a visual safety envelope, not a measured trunk or crown.
 for(const t of data.trees_measured||[]){
  if(!Array.isArray(t)||!Number.isFinite(t[0])||!Number.isFinite(t[1]))continue;
  const [x,z]=t,reserve=.60;add({tree:[x,z],reserve},[x-reserve,z-reserve,x+reserve,z+reserve]);
 }
 // MAYOR-330: keep all garden planting envelopes away from mapped cliff breaks.
 // The 0.28m reserve is interpretive safety, not a measured scarp width.
 for(const line of data.scarps||[])for(let i=1;i<line.length;i++){
  const a=line[i-1],b=line[i];if(!a||!b||![a[0],a[1],b[0],b[1]].every(Number.isFinite))continue;
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<.05)continue;
  const reserve=.28;add({a,b,reserve},[Math.min(a[0],b[0])-reserve,Math.min(a[1],b[1])-reserve,Math.max(a[0],b[0])+reserve,Math.max(a[1],b[1])+reserve]);
 }
 for(const route of walks?.routes||[])for(let i=1;i<route.points.length;i++){
  const a=route.points[i-1],b=route.points[i],p=a.slice(0,2).join(','),q=b.slice(0,2).join(','),id=p<q?p+'|'+q:q+'|'+p;
  if(seen.has(id))continue;seen.add(id);
  // Conservative visual reservation, not a measured path width.
  const reserve=Math.max(.6,Math.min(1.4,Math.min(a[2]??.6,b[2]??.6)));
  add({a,b,reserve},[Math.min(a[0],b[0])-reserve,Math.min(a[1],b[1])-reserve,Math.max(a[0],b[0])+reserve,Math.max(a[1],b[1])+reserve]);
 }
 return (x,z,r=0)=>{
  for(let ix=Math.floor((x-r)/8);ix<=Math.floor((x+r)/8);ix++)for(let iz=Math.floor((z-r)/8);iz<=Math.floor((z+r)/8);iz++)for(const item of buckets.get(key(ix,iz))||[]){
   if(item.ring){const ring=item.ring;if(inside(x,z,ring)||ring.some((p,i)=>distance(x,z,p,ring[(i+1)%ring.length])<r+.03))return false;}
   else if(item.tree){if(Math.hypot(x-item.tree[0],z-item.tree[1])<item.reserve+r)return false;}
   else if(distance(x,z,item.a,item.b)<item.reserve+r)return false;
  }
  return true;
 };
}
// MAYOR-278: a concave mapped ring can cross between the 12 sampled rays.
// Require the entire conservative crown disk to stay within the source outline.
export function gardenDiskInside(x,z,r,ring){
 if(![x,z,r].every(Number.isFinite)||r<0||!Array.isArray(ring)||ring.length<4||!inside(x,z,ring))return false;
 return ring.slice(0,-1).every((a,i)=>distance(x,z,a,ring[i+1])>=r);
}
// Original folded petal head, not a botanical identification. Retains the old
// 45 mm radius and all admitted flower/root positions.
export function gardenFlowerGeometry(THREE){
 const vertices=[],push=(a,b,c)=>vertices.push(...a,...b,...c);
 for(let i=0;i<5;i++){
  const t=i*Math.PI*2/5,u=[Math.cos(t),Math.sin(t)],v=[-u[1],u[0]];
  const point=(r,w,y)=>[u[0]*r+v[0]*w,y,u[1]*r+v[1]*w];
  const root=point(.004,0,0),left=point(.025,.015,.002),right=point(.025,-.015,.002);
  const ridge=point(.025,0,.010),tip=point(.042,0,.005);
  push(root,left,ridge);push(left,tip,ridge);push(root,ridge,right);push(ridge,tip,right);
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
 g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
 g.userData={interpretive:true,sourcePositionUnchanged:true};return g;
}
export function gardenPlantSupport(x,z,r,ring,heightAt,clear){
 if(!gardenDiskInside(x,z,r,ring))return null;
 const samples=[];
 for(const f of [0,.5,1])for(let i=0;i<(f?12:1);i++){
  const a=i*Math.PI/6,px=x+Math.cos(a)*r*f,pz=z+Math.sin(a)*r*f;
  if(!inside(px,pz,ring)||!clear(px,pz,0))return null;
  const y=heightAt(px,pz);if(!Number.isFinite(y))return null;samples.push(y);
 }
 if(!clear(x,z,r))return null;
 const min=Math.min(...samples),max=Math.max(...samples);
 // Small rooted shrubs can follow a sloping bed. Reject support with more
 // relief than a continuous ~37 degree slope across the crown's diameter;
 // the mesh remains upright and its stem enters the original ground.
 if(max-min>r*MAX_SUPPORT_RELIEF)return null;
 return {y:samples[0],min,max,samples:samples.length};
}
// MAYOR-199: bounded interpretive understory in the existing mapped polygon.
 // Do not move the surveyed terrain, trees, primary shrubs or path network.
export function planGardenInfill(ring,bounds,data,primary,heightAt,clear){
 const out=[],spacing=.48,wallSegments=[];
 for(const line of [...(data.boundary_walls||[]),...(data.retaining_walls||[]),...(data.scarps||[])])
  for(let i=1;i<line.length;i++){
   const a=line[i-1],b=line[i];
   if(Math.max(a[0],b[0])<bounds[0]-1||Math.min(a[0],b[0])>bounds[2]+1||Math.max(a[1],b[1])<bounds[1]-1||Math.min(a[1],b[1])>bounds[3]+1)continue;
   wallSegments.push([a,b]);
  }
 const trees=(data.trees_measured||[]).filter(t=>t[0]>bounds[0]-2&&t[0]<bounds[2]+2&&t[1]>bounds[1]-2&&t[1]<bounds[3]+2);
 for(let ix=Math.ceil(bounds[0]/spacing);ix*spacing<bounds[2];ix++){
  for(let iz=Math.ceil(bounds[1]/spacing);iz*spacing<bounds[3];iz++){
   const hash=(Math.imul(ix,73856093)^Math.imul(iz,19349663))>>>0,tone=(hash%997)/997;
   const x=ix*spacing+((hash%13)/12-.5)*.12,z=iz*spacing+((Math.floor(hash/13)%13)/12-.5)*.12;
   const r=.15+.075*tone;
   if([...primary,...out].some(p=>Math.hypot(x-p.x,z-p.z)<p.r+r+.09))continue;
   if(trees.some(t=>Math.hypot(x-t[0],z-t[1])<r+.6))continue;
   if(wallSegments.some(([a,b])=>distance(x,z,a,b)<r+.28))continue;
   const support=gardenPlantSupport(x,z,r,ring,heightAt,clear);
   if(!support)continue;
   const h=Math.max(.27+.15*tone,support.max-support.y+.22);
   out.push({x,z,y:support.y,r,h,tone,yaw:tone*Math.PI*2,support});
   if(out.length>=120)return out;
  }
 }
 return out;
}
export function planCivitaGardens(source,data,walks,heightAt,cover=gardenSourceCover(source,data)){
 if(!source)return null;validateCivitaGardens(source);
 const [dx,dz]=walks?.osm_offset||[0,0],ring=source.feature.coordinates.map(([lon,lat])=>{const p=geoToCivita(lat,lon);return [p.x+dx,p.z+dz];});
 const bounds=[Math.min(...ring.map(p=>p[0])),Math.min(...ring.map(p=>p[1])),Math.max(...ring.map(p=>p[0])),Math.max(...ring.map(p=>p[1]))],clear=gardenClearance(data,walks),plants=[],tufts=[];
 let rejectedPlants=0,seed=141;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let x=Math.ceil(bounds[0]/PLANT_SPACING)*PLANT_SPACING;x<bounds[2];x+=PLANT_SPACING)for(let z=Math.ceil(bounds[1]/PLANT_SPACING)*PLANT_SPACING;z<bounds[3];z+=PLANT_SPACING){
  const px=x+(rand()-.5)*.42,pz=z+(rand()-.5)*.42,r=.22+rand()*.14,h=.28+rand()*.25,tone=rand(),flower=rand()<.3,yaw=rand()*Math.PI*2;
  const support=gardenPlantSupport(px,pz,r,ring,heightAt,clear);
  if(!support){rejectedPlants++;continue;}
  plants.push({x:px,z:pz,y:support.y,r,h:Math.max(h,support.max-support.y+.23),tone,flower,yaw,support});
 }
 // MAYOR-142 reconciliation: retain the rooted tufts alongside the 85 shrubs.
 // Smaller rooted groundcover on sloped ground, not a new terrace or species.
 // The entire conservative .11m envelope must remain inside the source and
 // clear of buildings/routes; only the small root footprint bears on the DEM.
 for(let x=Math.ceil(bounds[0]/GROUND_COVER_SPACING)*GROUND_COVER_SPACING;x<bounds[2];x+=GROUND_COVER_SPACING)for(let z=Math.ceil(bounds[1]/GROUND_COVER_SPACING)*GROUND_COVER_SPACING;z<bounds[3];z+=GROUND_COVER_SPACING){
  const px=x+(rand()-.5)*.10,pz=z+(rand()-.5)*.10,h=.10+rand()*.10,tone=rand(),yaw=rand()*Math.PI*2;
  if(!clear(px,pz,.11)||plants.some(p=>Math.hypot(p.x-px,p.z-pz)<p.r+.13))continue;
  const edge=ring.slice(0,-1).some((a,i)=>distance(px,pz,a,ring[i+1])<.12);
  if(edge||!inside(px,pz,ring))continue;
  const ys=[heightAt(px,pz),...Array.from({length:8},(_,i)=>heightAt(px+.07*Math.cos(i*Math.PI/4),pz+.07*Math.sin(i*Math.PI/4)))];
  if(!ys.every(Number.isFinite)||Math.max(...ys)-Math.min(...ys)>.105)continue;
  const base=Math.min(...ys)-.012,top=Math.max(...ys)+h;
  tufts.push({x:px,z:pz,y:base,height:top-base,tone,yaw});
 }
 // MAYOR-183: mixed-height planting study on already admitted roots.
 // Mapped outline does not establish species or actual planting positions.
 const midX=(bounds[0]+bounds[2])/2,midZ=(bounds[1]+bounds[3])/2;
 const accents=[];
 for(let quadrant=0;quadrant<4;quadrant++){
  const candidates=plants.filter(p=>((p.x>=midX?1:0)+(p.z>=midZ?2:0))===quadrant)
    .sort((a,b)=>b.r-a.r||a.x-b.x||a.z-b.z);
  let count=0;
  for(const p of candidates){
   if(count>=4)break;
   if(accents.some(a=>Math.hypot(a.x-p.x,a.z-p.z)<1.45))continue;
   p.h=.95+.25*p.tone;p.accent=true;accents.push(p);count++;
  }
 }
 const center=[ring.slice(0,-1).reduce((n,p)=>n+p[0],0)/(ring.length-1),ring.slice(0,-1).reduce((n,p)=>n+p[1],0)/(ring.length-1)];
 const infill=planGardenInfill(ring,bounds,data,plants,heightAt,clear);
 // Infill was admitted after the original grass pass; remove intersecting
 // grass roots instead of allowing both meshes to occupy the same envelope.
 const clearTufts=tufts.filter(t=>infill.every(p=>Math.hypot(t.x-p.x,t.z-p.z)>=p.r+.13));
 const retainedPlants=plants.filter(p=>!gardenMineralFootprint(cover,p.x,p.z,p.r));
 const retainedInfill=infill.filter(p=>!gardenMineralFootprint(cover,p.x,p.z,p.r));
 const retainedTufts=clearTufts.filter(p=>!gardenMineralFootprint(cover,p.x,p.z,.11));
 const coverScreen={status:typeof cover==='function'?'proxy-screened':'unavailable',
  excludedPlants:plants.length-retainedPlants.length,excludedInfill:infill.length-retainedInfill.length,
  excludedTufts:clearTufts.length-retainedTufts.length,excludedMedium:accents.length-retainedPlants.filter(p=>p.accent).length};
 return {ring,bounds,plants:retainedPlants,tufts:retainedTufts,infill:retainedInfill,rejectedPlants,areaM2:area(ring),center:{x:center[0],z:center[1],y:heightAt(...center)},sourceId:'way/'+source.feature.source_id,sourceVersion:source.feature.version,interpretivePlanting:true,coverScreen};
}
// Multi-lobed interpretive foliage in the original support envelope; no species claim.
// The normal of r(d)*d is proportional to d - grad_tangent(r)/r.
export function gardenLobeNormal(x,y,z,i){
 const len=Math.hypot(x,y,z)||1;x/=len;y/=len;z/=len;
 const a=7*x+3*z+i,b=5*y-2*z,c=6*z+2*x+i;
 const r=.88+.07*Math.sin(a)*Math.cos(b)+.04*Math.cos(c);
 const gx=.49*Math.cos(a)*Math.cos(b)-.08*Math.sin(c);
 const gy=-.35*Math.sin(a)*Math.sin(b);
 const gz=.21*Math.cos(a)*Math.cos(b)+.14*Math.sin(a)*Math.sin(b)-.24*Math.sin(c);
 const dot=gx*x+gy*y+gz*z;
 const nx=x-(gx-dot*x)/r,ny=y-(gy-dot*y)/r,nz=z-(gz-dot*z)/r;
 const n=Math.hypot(nx,ny,nz)||1;return [nx/n,ny/n,nz/n];
}
export function gardenCrownGeometry(THREE){
 const positions=[],normals=[],colours=[];
 const lobes=[[0,.02,0,.58,.70,.58],[-.40,-.10,.05,.50,.51,.46],[.40,-.03,-.09,.50,.60,.48],[.03,.39,.05,.46,.55,.44],[-.05,-.16,.43,.48,.47,.48],[.10,.04,-.42,.47,.50,.48]];
 for(let i=0;i<lobes.length;i++){
  const [x,y,z,rx,ry,rz]=lobes[i],g=new THREE.IcosahedronGeometry(1,1);
  // Break the identical spherical lobes into irregular compact leaf clusters.
  // The original horizontal and vertical support envelopes stay unchanged.
  const unit=g.attributes.position,smooth=g.attributes.normal;
  for(let j=0;j<unit.count;j++){
   const a=unit.getX(j),b=unit.getY(j),c=unit.getZ(j);
   const k=.88+.07*Math.sin(7*a+3*c+i)*Math.cos(5*b-2*c)+.04*Math.cos(6*c+2*a+i);
   unit.setXYZ(j,a*k,b*k,c*k);
   // Shade the actual radial relief; folded leaves keep their own face normals.
   smooth.setXYZ(j,...gardenLobeNormal(a,b,c,i));
  }
  g.scale(rx,ry,rz);g.translate(x,y,z);
  const p=g.attributes.position,n=g.attributes.normal;
  for(let j=0;j<p.count;j++){
   positions.push(p.getX(j),p.getY(j),p.getZ(j));normals.push(n.getX(j),n.getY(j),n.getZ(j));
   const upper=Math.max(0,Math.min(1,(p.getY(j)+1)/2));
   const tone=.60+(i%3)*.065+upper*.22+.07*Math.sin(p.getX(j)*9+p.getZ(j)*6+i);
   colours.push(tone*.96,Math.min(1,tone+.045),tone*.86);
  }
  // Folded leaf surfaces break the smooth lobe silhouette without enlarging
  // the admitted crown footprint. Deterministic Fibonacci directions, no
  // species identification or new roots. 12 leaves x 4 triangles per lobe.
  const clampPoint=(v)=>{
   const radius=Math.hypot(v[0],v[2]);
   if(radius>.995){v[0]*=.995/radius;v[2]*=.995/radius;}
   v[1]=Math.max(-.995,Math.min(.995,v[1]));return v;
  };
  const leafTri=(a,b,c,tone)=>{
   const n=new THREE.Vector3().subVectors(new THREE.Vector3(...b),new THREE.Vector3(...a)).cross(new THREE.Vector3().subVectors(new THREE.Vector3(...c),new THREE.Vector3(...a))).normalize();
   for(const v of [a,b,c]){positions.push(...v);normals.push(n.x,n.y,n.z);colours.push(tone*.96,Math.min(1,tone+.045),tone*.86);}
  };
  for(let j=0;j<12;j++){
   const sy=1-2*(j+.5)/12,phi=j*2.399963229728653+i*.83,horiz=Math.sqrt(1-sy*sy);
   const sx=Math.cos(phi)*horiz,sz=Math.sin(phi)*horiz;
   const base=[x+sx*rx*.67,y+sy*ry*.67,z+sz*rz*.67];
   const tip=[x+sx*rx*.99,y+sy*ry*.99,z+sz*rz*.99];
   const mid=base.map((v,k)=>(v+tip[k])*.5);
   const w=.105+.018*Math.sin(j*2.1+i),tx=-Math.sin(phi),tz=Math.cos(phi);
   const left=clampPoint([mid[0]+tx*w,mid[1]-.015,mid[2]+tz*w]);
   const right=clampPoint([mid[0]-tx*w,mid[1]-.015,mid[2]-tz*w]);
   const ridge=clampPoint([mid[0]+sx*.045,mid[1]+sy*.045,mid[2]+sz*.045]);
   const tone=.57+.25*(sy+1)/2+.07*Math.sin(j*1.4+i);
   leafTri(clampPoint(base),left,ridge,tone);leafTri(left,clampPoint(tip),ridge,tone);
   leafTri(clampPoint(base),ridge,right,tone);leafTri(ridge,clampPoint(tip),right,tone);
  }
  g.dispose();
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
 g.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
 g.computeBoundingSphere();return g;
}
// Vertical intersection with the actual non-indexed crown triangle surface.
export function crownSurfaceHeight(geometry,x,z){
 const p=geometry.attributes.position;let highest=-Infinity;
 for(let i=0;i<p.count;i+=3){
  const ax=p.getX(i),az=p.getZ(i),bx=p.getX(i+1),bz=p.getZ(i+1),cx=p.getX(i+2),cz=p.getZ(i+2);
  const d=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);
  if(Math.abs(d)<1e-10)continue;
  const a=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/d,b=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/d,c=1-a-b;
  if(Math.min(a,b,c)>=-1e-8)highest=Math.max(highest,a*p.getY(i)+b*p.getY(i+1)+c*p.getY(i+2));
 }
 return Number.isFinite(highest)?highest:null;
}
// MAYOR-170: folded broad leaves on admitted root footprints, interpretive.
export function gardenHerbGeometry(THREE){
 const cone=new THREE.ConeGeometry(.032,1,4),pos=[],norm=[];
 const cp=cone.attributes.position,cn=cone.attributes.normal;
 for(let i=0;i<cone.index.count;i++){const j=cone.index.getX(i);pos.push(cp.getX(j),cp.getY(j),cp.getZ(j));norm.push(cn.getX(j),cn.getY(j),cn.getZ(j));}
 cone.dispose();
 const tri=(a,b,c)=>{const n=new THREE.Vector3().subVectors(new THREE.Vector3(...b),new THREE.Vector3(...a)).cross(new THREE.Vector3().subVectors(new THREE.Vector3(...c),new THREE.Vector3(...a))).normalize();pos.push(...a,...b,...c);for(let i=0;i<3;i++)norm.push(n.x,n.y,n.z);};
 // MAYOR-263: two tiers of folded foliage at the already admitted roots.
 // Original low-herb envelope: .11m including the .035m side offset.
 // Appearance only: no new positions, terrain, measured species or dimensions.
 for(let i=0;i<12;i++){
  const upper=i>=8,k=upper?i-8:i,angle=upper?(k+.5)*Math.PI/2:k*Math.PI/4;
  const ux=Math.cos(angle),uz=Math.sin(angle),vx=-uz,vz=ux;
  const at=(r,y,w=0)=>[ux*r+vx*w,y,uz*r+vz*w];
  const base=at(.006,upper?-.12:-.30);
  const left=at(upper?.029:.046,upper?.19:-.015,upper?.014:.025);
  const right=at(upper?.029:.046,upper?.19:-.015,upper?-.014:-.025);
  const ridge=at(upper?.031:.045,upper?.26:.07);
  const tip=at(upper?.052:.073,upper?.40:.12+.055*(k%2));
  tri(base,left,ridge);tri(left,tip,ridge);tri(base,ridge,right);tri(right,ridge,tip);
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(norm,3));g.computeBoundingSphere();return g;
}
// MAYOR-236: original branching shrub support, inside existing crown envelope.
// Unit root at y=-.5 (preserves the existing terrain-contact contract).
export function gardenWoodyGeometry(THREE){
 const positions=[],normals=[],up=new THREE.Vector3(0,1,0);
 const append=(from,to,r0,r1)=>{
  const a=new THREE.Vector3(...from),b=new THREE.Vector3(...to),v=b.clone().sub(a);
  const g=new THREE.CylinderGeometry(r1,r0,v.length(),5);
  const q=new THREE.Quaternion().setFromUnitVectors(up,v.normalize());
  g.applyQuaternion(q);g.translate(...a.clone().add(b).multiplyScalar(.5).toArray());
  const p=g.attributes.position,n=g.attributes.normal;
  for(let i=0;i<g.index.count;i++){const j=g.index.getX(i);positions.push(p.getX(j),p.getY(j),p.getZ(j));normals.push(n.getX(j),n.getY(j),n.getZ(j));}
  g.dispose();
 };
 append([0,-.5,0],[0,.19,0],.055,.035);
 for(let i=0;i<3;i++){
  const a=i*2*Math.PI/3;
  append([0,-.19,0],[.34*Math.cos(a),.13+.025*i,.34*Math.sin(a)],.035,.015);
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));g.computeBoundingBox();g.computeBoundingSphere();g.userData={interpretive:true,forks:3};return g;
}

// MAYOR-297: lift only existing modeled crowns on the actual sloping support.
 // Existing source root and horizontal envelope do not move. Height is interpretive.
 // Extend the existing woody support by a root-fixed amount, so its upper
 // endpoint (local y=.19) rises by the same amount as the crown.
export function gardenCrownPlacement(it){
 const relief=Number.isFinite(it.support?.max)?Math.max(0,it.support.max-it.y):0;
 const lift=Math.min(.25,Math.max(0,relief-.035));
 const stemExtra=lift/.69;
 return {lift,crownY:it.y+it.h*.45+lift,stemY:it.y+it.h*.48+stemExtra*.5,stemScale:it.h+.035+stemExtra};
}
// MAYOR-378: extend the existing woody support only below its original base.
// Sample the actual foot radius; keep the crown, central stem tip and x/z unchanged.
export function gardenStemPlacement(it,heightAt){
 const at=gardenCrownPlacement(it),oldBase=at.stemY-.5*at.stemScale;
 if(typeof heightAt!=='function'||!Number.isFinite(it.r)||it.r<=0)return at;
 const radius=it.r*.055,ys=[heightAt(it.x,it.z)];
 for(let i=0;i<8;i++){const a=i*Math.PI/4;ys.push(heightAt(it.x+radius*Math.cos(a),it.z+radius*Math.sin(a)));}
 if(!ys.every(Number.isFinite))return at;
 const bottom=Math.min(oldBase,Math.min(...ys)-.012),tip=at.stemY+.19*at.stemScale;
 const stemScale=(tip-bottom)/.69;
 return {...at,stemY:bottom+.5*stemScale,stemScale};
}
// Each of the three existing herb blades has its own root, not the same
// centre-sampled ground level. Keep the previous horizontal envelope.
export function gardenBladePlacement(it,heightAt){
 const x=it.x+Math.cos(it.yaw)*it.side*.035,z=it.z+Math.sin(it.yaw)*it.side*.035;
 const samples=[heightAt(x,z),...Array.from({length:8},(_,i)=>heightAt(x+.032*Math.cos(i*Math.PI/4),z+.032*Math.sin(i*Math.PI/4)))];
 if(!samples.every(Number.isFinite))return null;
 const base=Math.min(...samples)-.012,height=it.height*(it.side===0?1:.78);
 if(!Number.isFinite(height)||height<=0||Math.max(...samples)-base>=height-.01)return null;
 return {x,z,base,height};
}

export function buildCivitaGardens(THREE,parent,source,data,walks,heightAt){
 const plan=planCivitaGardens(source,data,walks,heightAt);if(!plan)return null;
 const layer=new THREE.Group();layer.name='civita-giardino-del-poeta';
 layer.userData={sourceId:plan.sourceId,version:plan.sourceVersion,sourceURL:source.source.feature_url,license:'ODbL-1.0',terrainSource:'Regione Lazio DBGT 2014, CC BY 4.0',outlineMapped:true,plantingInterpretive:true,canopyHeightInterpretive:true,groundcoverPolicy:'retain-source-terrain',physicalCollider:false};
 // Keep the original textured, smoothly shaded terrain visible. An opaque
 // patch with independent flat normals looked like a raised terrace even
 // though raycasts put it only 18–20 mm above the ground. The mapped outline
 // bounds the planting; it is not evidence for a new surface or terrace.
 const shrubMaterial=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,vertexColors:true,side:THREE.DoubleSide}),foliage=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,flatShading:true,side:THREE.DoubleSide}),stemMaterial=new THREE.MeshStandardMaterial({color:0x53633b,roughness:1}),flowerMaterial=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,flatShading:true});
 const m=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3(),c=new THREE.Color();
 const batch=(name,geometry,material,items,place)=>{
  if(!items.length){geometry.dispose();return;}
  const mesh=new THREE.InstancedMesh(geometry,material,items.length);mesh.name=name;
  items.forEach((it,i)=>{place(it,i);m.compose(p,q,s);mesh.setMatrixAt(i,m);if(material!==stemMaterial)mesh.setColorAt(i,c);});
  mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  mesh.castShadow=true;mesh.receiveShadow=true;mesh.computeBoundingBox();mesh.computeBoundingSphere();mesh.frustumCulled=true;layer.add(mesh);
 };
 const crownGeometry=gardenCrownGeometry(THREE);
 // Resolve each flower against the same crown mesh before batch can dispose it.
 const blooms=plan.plants.filter(it=>it.flower).flatMap(it=>[-1,0,1].flatMap(side=>{const localX=side*.35,top=crownSurfaceHeight(crownGeometry,localX,0);return top===null?[]:[{...it,side,top}];}));
 batch('civita-garden-low-plants',crownGeometry,shrubMaterial,plan.plants,it=>{p.set(it.x,gardenCrownPlacement(it).crownY,it.z);q.setFromAxisAngle(new THREE.Vector3(0,1,0),it.yaw);s.set(it.r,it.h*.48,it.r*.83);c.setRGB(.15+it.tone*.1,.25+it.tone*.13,.09+it.tone*.06);});
 batch('civita-garden-stems',gardenWoodyGeometry(THREE),stemMaterial,plan.plants,it=>{const at=gardenStemPlacement(it,heightAt);p.set(it.x,at.stemY,it.z);q.setFromAxisAngle(new THREE.Vector3(0,1,0),it.yaw);s.set(it.r,at.stemScale,it.r*.83);});
 // Additional low, individually supported crowns; original foliage remains unchanged.
 batch('civita-garden-infill-crowns',gardenCrownGeometry(THREE),shrubMaterial,plan.infill,it=>{p.set(it.x,gardenCrownPlacement(it).crownY,it.z);q.setFromAxisAngle(new THREE.Vector3(0,1,0),it.yaw);s.set(it.r,it.h*.48,it.r*.83);c.setRGB(.12+it.tone*.08,.23+it.tone*.12,.07+it.tone*.04);});
 batch('civita-garden-infill-stems',gardenWoodyGeometry(THREE),stemMaterial,plan.infill,it=>{const at=gardenStemPlacement(it,heightAt);p.set(it.x,at.stemY,it.z);q.setFromAxisAngle(new THREE.Vector3(0,1,0),it.yaw);s.set(it.r,at.stemScale,it.r*.83);});
 batch('civita-garden-flowers',gardenFlowerGeometry(THREE),flowerMaterial,blooms,it=>{p.set(it.x+Math.cos(it.yaw)*it.side*it.r*.35,gardenCrownPlacement(it).crownY+it.top*it.h*.48+.015,it.z-Math.sin(it.yaw)*it.side*it.r*.35);q.identity();s.set(1,.6,1);c.setHex(it.tone<.35?0xcfc4dc:it.tone<.7?0xe5d8b0:0xc68796);});
 const blades=plan.tufts.flatMap(it=>[-1,0,1].flatMap(side=>{const blade={...it,side},at=gardenBladePlacement(blade,heightAt);return at?[{...blade,at}]:[];}));
 batch('civita-garden-rooted-groundcover',gardenHerbGeometry(THREE),foliage,blades,it=>{
  const bladeHeight=it.at.height;
  p.set(it.at.x,it.at.base+bladeHeight*.5,it.at.z);
  q.setFromAxisAngle(new THREE.Vector3(0,1,0),it.yaw);s.set(1,bladeHeight,1);
  c.setRGB(.10+it.tone*.08,.19+it.tone*.12,.045+it.tone*.04);
 });
 parent.add(layer);
 const counts={gardenSources:1,gardenAreaM2:plan.areaM2,groundcoverM2:0,groundcoverPolicy:'retain-source-terrain',lowPlants:plan.plants.length,infillPlants:plan.infill.length,infillCrownFootprintM2:plan.infill.reduce((sum,p)=>sum+Math.PI*p.r*p.r*.83,0),mediumHeightPlants:plan.plants.filter(p=>p.accent).length,flowerHeads:blooms.length,rootedTufts:plan.tufts.length,groundcoverBlades:blades.length,herbLeaves:blades.length*12,rejectedPlants:plan.rejectedPlants,crownLobes:6,groundcoverSpacingM:GROUND_COVER_SPACING,raisedCrowns:[...plan.plants,...plan.infill].filter(it=>gardenCrownPlacement(it).lift>0).length,maxCrownLiftM:Math.max(0,...[...plan.plants,...plan.infill].map(it=>gardenCrownPlacement(it).lift)),independentHerbSupports:blades.length,coverScreen:plan.coverScreen};
 return {layer,counts,plan,dispose(){parent.remove(layer);const geometries=new Set(),materials=new Set();layer.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.geometry)geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])if(m)materials.add(m);});for(const g of geometries)g.dispose();for(const m of materials)m.dispose();}};
}
