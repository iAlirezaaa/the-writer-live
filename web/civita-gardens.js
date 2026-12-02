/* MAYOR-141: OSM garden outline + unmodified Lazio rendered terrain.
 * Cultivated ground cover, plant shapes, colours and spacing are interpretive.
 * No new path, terrace, pergola, fence, species or measured planting claim.
 */
import {geoToCivita} from './civita-geo.mjs?v=mayor139';
const CELL=.5,LIFT=.018;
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
export async function loadCivitaGardens(fetcher=globalThis.fetch){
 try{const response=await fetcher(new URL('./data/civita-gardens.json',import.meta.url));return response.ok?validateCivitaGardens(await response.json()):null;}catch{return null;}
}
export function gardenClearance(data,walks){
 const buckets=new Map(),seen=new Set(),key=(x,z)=>x+','+z;
 const add=(item,bounds)=>{for(let x=Math.floor(bounds[0]/8);x<=Math.floor(bounds[2]/8);x++)for(let z=Math.floor(bounds[1]/8);z<=Math.floor(bounds[3]/8);z++){const k=key(x,z);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(item);}};
 for(const {ring} of data.volumes){const xx=ring.map(p=>p[0]),zz=ring.map(p=>p[1]);add({ring},[Math.min(...xx)-.03,Math.min(...zz)-.03,Math.max(...xx)+.03,Math.max(...zz)+.03]);}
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
   else if(distance(x,z,item.a,item.b)<item.reserve+r)return false;
  }
  return true;
 };
}
export function gardenPlantSupport(x,z,r,ring,heightAt,clear){
 const samples=[];
 for(const f of [0,.5,1])for(let i=0;i<(f?12:1);i++){
  const a=i*Math.PI/6,px=x+Math.cos(a)*r*f,pz=z+Math.sin(a)*r*f;
  if(!inside(px,pz,ring)||!clear(px,pz,0))return null;
  const y=heightAt(px,pz);if(!Number.isFinite(y))return null;samples.push(y);
 }
 if(!clear(x,z,r))return null;
 const min=Math.min(...samples),max=Math.max(...samples);
 if(max-min>r*.9)return null; // Reject steep support; do not flatten the DEM.
 return {y:samples[0],min,max,samples:samples.length};
}
export function planCivitaGardens(source,data,walks,heightAt){
 if(!source)return null;validateCivitaGardens(source);
 const [dx,dz]=walks?.osm_offset||[0,0],ring=source.feature.coordinates.map(([lon,lat])=>{const p=geoToCivita(lat,lon);return [p.x+dx,p.z+dz];});
 const bounds=[Math.min(...ring.map(p=>p[0])),Math.min(...ring.map(p=>p[1])),Math.max(...ring.map(p=>p[0])),Math.max(...ring.map(p=>p[1]))],clear=gardenClearance(data,walks),ground=[],plants=[],tufts=[];
 let rejectedGround=0,rejectedPlants=0,seed=141;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let ix=Math.floor(bounds[0]/CELL);ix<Math.ceil(bounds[2]/CELL);ix++)for(let iz=Math.floor(bounds[1]/CELL);iz<Math.ceil(bounds[3]/CELL);iz++){
  const x=ix*CELL,z=iz*CELL,probes=[];
  for(const u of [0,.5,1])for(const v of [0,.5,1])probes.push([x+u*CELL,z+v*CELL]);
  if(probes.some(p=>!inside(...p,ring)||!clear(...p,0))){rejectedGround++;continue;}
  const heights=probes.map(p=>heightAt(...p));if(heights.some(h=>!Number.isFinite(h))){rejectedGround++;continue;}
  ground.push({x,z,heights:heights.map(y=>y+LIFT)});
 }
 for(let x=Math.ceil(bounds[0]/.8)*.8;x<bounds[2];x+=.8)for(let z=Math.ceil(bounds[1]/.8)*.8;z<bounds[3];z+=.8){
  const px=x+(rand()-.5)*.32,pz=z+(rand()-.5)*.32,r=.17+rand()*.11,h=.2+rand()*.21,tone=rand(),flower=rand()<.38,yaw=rand()*Math.PI*2;
  const support=gardenPlantSupport(px,pz,r,ring,heightAt,clear);
  if(!support){rejectedPlants++;continue;}
  plants.push({x:px,z:pz,y:support.y,r,h,tone,flower,yaw,support});
 }
 // Smaller rooted groundcover on sloped ground, not a new terrace or species.
 // The entire conservative .11m envelope must remain inside the source and
 // clear of buildings/routes; only the small root footprint bears on the DEM.
 for(let x=Math.ceil(bounds[0]/.48)*.48;x<bounds[2];x+=.48)for(let z=Math.ceil(bounds[1]/.48)*.48;z<bounds[3];z+=.48){
  const px=x+(rand()-.5)*.18,pz=z+(rand()-.5)*.18,h=.10+rand()*.10,tone=rand(),yaw=rand()*Math.PI*2;
  if(!clear(px,pz,.11)||plants.some(p=>Math.hypot(p.x-px,p.z-pz)<p.r+.13))continue;
  const edge=ring.slice(0,-1).some((a,i)=>distance(px,pz,a,ring[i+1])<.12);
  if(edge||!inside(px,pz,ring))continue;
  const ys=[heightAt(px,pz),...Array.from({length:8},(_,i)=>heightAt(px+.07*Math.cos(i*Math.PI/4),pz+.07*Math.sin(i*Math.PI/4)))];
  if(!ys.every(Number.isFinite)||Math.max(...ys)-Math.min(...ys)>.105)continue;
  const base=Math.min(...ys)-.012,top=Math.max(...ys)+h;
  tufts.push({x:px,z:pz,y:base,height:top-base,tone,yaw});
 }
 const center=[ring.slice(0,-1).reduce((n,p)=>n+p[0],0)/(ring.length-1),ring.slice(0,-1).reduce((n,p)=>n+p[1],0)/(ring.length-1)];
 return {ring,bounds,ground,plants,tufts,rejectedGround,rejectedPlants,areaM2:area(ring),center:{x:center[0],z:center[1],y:heightAt(...center)},sourceId:'way/'+source.feature.source_id,sourceVersion:source.feature.version,interpretivePlanting:true};
}
export function buildCivitaGardens(THREE,parent,source,data,walks,heightAt){
 const plan=planCivitaGardens(source,data,walks,heightAt);if(!plan)return null;
 const layer=new THREE.Group();layer.name='civita-giardino-del-poeta';
 layer.userData={sourceId:plan.sourceId,version:plan.sourceVersion,sourceURL:source.source.feature_url,license:'ODbL-1.0',terrainSource:'Regione Lazio DBGT 2014, CC BY 4.0',outlineMapped:true,plantingInterpretive:true,physicalCollider:false};
 const positions=[],colours=[];let groundAreaM2=0,omittedGroundTriangles=0;
 const emit=(a,b,c,depth=0)=>{
  const midpoint=(p,q)=>{const x=(p[0]+q[0])/2,z=(p[2]+q[2])/2;return [x,heightAt(x,z)+LIFT,z];};
  const ab=midpoint(a,b),bc=midpoint(b,c),ca=midpoint(c,a),x=(a[0]+b[0]+c[0])/3,z=(a[2]+b[2]+c[2])/3;
  const delta=Math.max(Math.abs(ab[1]-(a[1]+b[1])/2),Math.abs(bc[1]-(b[1]+c[1])/2),Math.abs(ca[1]-(c[1]+a[1])/2),Math.abs(heightAt(x,z)+LIFT-(a[1]+b[1]+c[1])/3));
  // The inner/outer DEM overlap can form a crease or a discontinuity. Resolve
  // it against the actual visible sampler; never bridge it with a flat patch.
  if(!Number.isFinite(delta)){omittedGroundTriangles++;return;}
  if(delta>.004){if(depth>=4){omittedGroundTriangles++;return;}emit(a,ab,ca,depth+1);emit(ab,b,bc,depth+1);emit(ca,bc,c,depth+1);emit(ab,bc,ca,depth+1);return;}
  groundAreaM2+=Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]))/2;
  for(const p of [a,b,c]){const [x,,z]=p,t=.5+.5*Math.sin(x*1.31+Math.sin(z*1.7))*Math.sin(z*1.11);positions.push(...p);colours.push(.075+t*.06,.105+t*.07,.035+t*.025);}
 };
 for(const cell of plan.ground)for(let i=0;i<2;i++)for(let j=0;j<2;j++){
  const a=i*3+j,b=(i+1)*3+j,c=i*3+j+1,d=(i+1)*3+j+1;
  const p=k=>[cell.x+Math.floor(k/3)*CELL/2,cell.heights[k],cell.z+(k%3)*CELL/2];
  emit(p(a),p(c),p(b));emit(p(b),p(c),p(d));
 }
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));geo.computeVertexNormals();
 const groundMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 // Continuous world-space micro-colour reduces the artificial flat green patch.
 // Does not smooth or modify the actual DEM geometry.
 groundMaterial.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vGardenXZ;').replace('#include <fog_vertex>','#include <fog_vertex>\nvGardenXZ=position.xz;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
 varying vec2 vGardenXZ;
 float gardenHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float gardenNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(gardenHash(i),gardenHash(i+vec2(1,0)),f.x),mix(gardenHash(i+vec2(0,1)),gardenHash(i+vec2(1,1)),f.x),f.y);}`)
  .replace('#include <color_fragment>',`#include <color_fragment>
 float patch=gardenNoise(vGardenXZ*2.7),grain=gardenNoise(vGardenXZ*28.0);
 diffuseColor.rgb*=.72+patch*.55+grain*.16;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.087,.048),smoothstep(.71,.88,patch)*.48);`);
 };
 const ground=new THREE.Mesh(geo,groundMaterial);ground.name='civita-garden-groundcover';ground.receiveShadow=true;layer.add(ground);
 const foliage=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,flatShading:true}),stemMaterial=new THREE.MeshStandardMaterial({color:0x53633b,roughness:1}),flowerMaterial=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,flatShading:true});
 const m=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3(),c=new THREE.Color();
 const batch=(name,geometry,material,items,place)=>{
  if(!items.length){geometry.dispose();return;}
  const mesh=new THREE.InstancedMesh(geometry,material,items.length);mesh.name=name;
  items.forEach((it,i)=>{place(it,i);m.compose(p,q,s);mesh.setMatrixAt(i,m);if(material!==stemMaterial)mesh.setColorAt(i,c);});
  mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  mesh.castShadow=true;mesh.receiveShadow=true;mesh.computeBoundingBox();mesh.computeBoundingSphere();mesh.frustumCulled=true;layer.add(mesh);
 };
 batch('civita-garden-low-plants',new THREE.IcosahedronGeometry(1,1),foliage,plan.plants,it=>{p.set(it.x,it.y+it.h*.45,it.z);q.setFromAxisAngle(new THREE.Vector3(0,1,0),it.yaw);s.set(it.r,it.h*.48,it.r*.83);c.setRGB(.15+it.tone*.1,.25+it.tone*.13,.09+it.tone*.06);});
 batch('civita-garden-stems',new THREE.CylinderGeometry(.012,.018,1,5),stemMaterial,plan.plants,it=>{p.set(it.x,it.y+it.h*.48,it.z);q.identity();s.set(1,it.h+.035,1);});
 const blooms=plan.plants.filter(it=>it.flower).flatMap(it=>[-1,0,1].map(side=>({...it,side})));
 batch('civita-garden-flowers',new THREE.IcosahedronGeometry(.045,0),flowerMaterial,blooms,it=>{p.set(it.x+Math.cos(it.yaw)*it.side*it.r*.35,it.y+it.h-.02+Math.abs(it.side)*.015,it.z+Math.sin(it.yaw)*it.side*it.r*.35);q.identity();s.set(1,.6,1);c.setHex(it.tone<.35?0xcfc4dc:it.tone<.7?0xe5d8b0:0xc68796);});
 const blades=plan.tufts.flatMap(it=>[-1,0,1].map(side=>({...it,side})));
 batch('civita-garden-rooted-groundcover',new THREE.ConeGeometry(.032,1,4),foliage,blades,it=>{
  const bladeHeight=it.height*(it.side===0?1:.78);
  p.set(it.x+Math.cos(it.yaw)*it.side*.035,it.y+bladeHeight*.5,it.z+Math.sin(it.yaw)*it.side*.035);
  q.setFromAxisAngle(new THREE.Vector3(0,1,0),it.yaw);s.set(1,bladeHeight,1);
  c.setRGB(.10+it.tone*.08,.19+it.tone*.12,.045+it.tone*.04);
 });
 parent.add(layer);
 const counts={gardenSources:1,gardenAreaM2:plan.areaM2,groundcoverM2:groundAreaM2,omittedGroundTriangles,lowPlants:plan.plants.length,flowerHeads:blooms.length,rootedTufts:plan.tufts.length,groundcoverBlades:blades.length,rejectedPlants:plan.rejectedPlants};
 return {layer,counts,plan,dispose(){parent.remove(layer);const geometries=new Set(),materials=new Set();layer.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.geometry)geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])if(m)materials.add(m);});for(const g of geometries)g.dispose();for(const m of materials)m.dispose();}};
}
