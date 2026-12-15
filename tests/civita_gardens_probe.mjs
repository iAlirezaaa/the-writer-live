import {buildOuterSeamPlan,stitchedOuterGeometry} from '../web/civita-dem-seam.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {validateCivitaGardens,loadCivitaGardens,planCivitaGardens,buildCivitaGardens,gardenPlantSupport,gardenClearance,gardenCrownGeometry,gardenHerbGeometry,gardenWoodyGeometry,planGardenInfill,crownSurfaceHeight,gardenCrownPlacement,gardenBladePlacement,gardenStemPlacement} from '../web/civita-gardens.js';
import {decodeDem,createTerrainSurfaceSampler,terrainGeometry,terrainInnerHole} from '../web/civita-measured-terrain.js';
const file=n=>new URL('../web/data/'+n,import.meta.url),data=JSON.parse(readFileSync(file('civita-dbt.json'))),source=JSON.parse(readFileSync(file('civita-gardens.json'))),walks=JSON.parse(readFileSync(file('civita-walks.json')));
const sourceText=readFileSync(file('civita-gardens.json'),'utf8');assert.ok(!/"(?:user|uid)"\s*:/.test(sourceText),'no contributor personal metadata');
assert.equal(validateCivitaGardens(source),source);
for(const corrupt of [s=>{s.source.license='unknown';},s=>{s.feature.coordinates[0][0]+=.0001;},s=>{s.feature.node_refs[0]=1;},s=>{s.feature.version=0;}]){const s=structuredClone(source);corrupt(s);assert.throws(()=>validateCivitaGardens(s));}
assert.equal(await loadCivitaGardens(async()=>{throw Error('offline');}),null);
assert.equal(await loadCivitaGardens(async()=>({ok:false})),null);
assert.equal(await loadCivitaGardens(async()=>({ok:true,json:async()=>({})})),null);
assert.deepEqual(await loadCivitaGardens(async()=>({ok:true,json:async()=>source})),source);

 // Transient failures may retry the exact same local URL, but invalid source data must fail closed.
 {
  let calls=0;const diagnostics=[],requests=[];
  const result=await loadCivitaGardens(async(url,opts)=>{requests.push([url.href,opts.cache]);if(++calls===1)throw new TypeError('transport');return {ok:true,json:async()=>source};},s=>diagnostics.push(s));
  assert.equal(result,source);assert.equal(calls,2);assert.equal(requests[0][0],requests[1][0]);assert.deepEqual(requests.map(r=>r[1]),['default','reload']);
  assert.deepEqual(diagnostics,[{attempt:1,reason:'transport',retrying:true},{attempt:2,reason:'ready',retrying:false}]);
 }
 for(const code of [408,429,503]){let calls=0;assert.equal(await loadCivitaGardens(async()=>++calls===1?{ok:false,status:code}:{ok:true,json:async()=>source}),source);assert.equal(calls,2);}
 for(const code of [400,403,404]){let calls=0;assert.equal(await loadCivitaGardens(async()=>{calls++;return {ok:false,status:code};}),null);assert.equal(calls,1);}
 {let calls=0;assert.equal(await loadCivitaGardens(async()=>{calls++;return {ok:true,json:async()=>({})};}),null);assert.equal(calls,1);}
 {let calls=0;assert.equal(await loadCivitaGardens(async()=>{calls++;return {ok:true,json:async()=>{throw new SyntaxError('bad JSON');}};}),null);assert.equal(calls,1);}
 {let calls=0;assert.equal(await loadCivitaGardens(async()=>{calls++;throw new Error('offline');}),null);assert.equal(calls,2);}

assert.equal(planCivitaGardens(null,data,walks,()=>0),null);
const grid=g=>{const b=readFileSync(file(g.file));return decodeDem(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),g,data.dem.encoding);};
const inner=grid(data.dem.inner),outer=grid(data.dem.outer),heightAt=createTerrainSurfaceSampler(inner,outer);
const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex'),before=hash([data,walks,source]);
const plan=planCivitaGardens(source,data,walks,heightAt);
assert.ok(plan.areaM2>100&&plan.areaM2<130);assert.ok(plan.plants.length>40&&plan.plants.length<150);
const clear=gardenClearance(data,walks);
assert.ok(plan.tufts.length>181&&plan.tufts.length<700,'denser rooted grass remains bounded');
for(const t of plan.tufts){
 assert.ok(clear(t.x,t.z,.11)&&Number.isFinite(t.height)&&t.height>.1&&t.height<.32);
 const h=[heightAt(t.x,t.z),...Array.from({length:8},(_,i)=>heightAt(t.x+.07*Math.cos(i*Math.PI/4),t.z+.07*Math.sin(i*Math.PI/4)))];
 assert.ok(h.every(Number.isFinite));assert.ok(Math.abs(t.y-(Math.min(...h)-.012))<1e-9);
 assert.ok([...plan.plants,...plan.infill].every(p=>Math.hypot(p.x-t.x,p.z-t.z)>=p.r+.13-1e-9),'tufts respect both shrub passes');
}
for(const p of plan.plants){assert.ok(gardenPlantSupport(p.x,p.z,p.r,plan.ring,heightAt,clear));assert.ok(p.support.max-p.support.min<=p.r*1.5+1e-9);assert.equal(p.y,heightAt(p.x,p.z));assert.ok(p.accent?p.h>=.95&&p.h<=1.20:p.h<.7,'bounded mixed-height shrubs');}
assert.ok(plan.infill.length>0&&plan.infill.length<=120,'new bounded understory is nonempty');
for(let i=0;i<plan.infill.length;i++){
 const p=plan.infill[i];
 assert.ok(gardenPlantSupport(p.x,p.z,p.r,plan.ring,heightAt,clear));
 assert.equal(p.y,heightAt(p.x,p.z));
 assert.ok([...plan.plants,...plan.infill.slice(0,i)].every(q=>Math.hypot(p.x-q.x,p.z-q.z)>=p.r+q.r+.09-1e-9));
}
const accents=plan.plants.filter(p=>p.accent);
assert.ok(accents.length>=8&&accents.length<=16,'distributed medium-height plants');
for(let i=0;i<accents.length;i++)for(let j=0;j<i;j++)assert.ok(Math.hypot(accents[i].x-accents[j].x,accents[i].z-accents[j].z)>=1.45-1e-9);
assert.deepEqual(planCivitaGardens(source,data,walks,heightAt),plan,'deterministic planting study');
const square=[[-2,-2],[2,-2],[2,2],[-2,2],[-2,-2]];
assert.ok(gardenPlantSupport(0,0,.2,square,(x,z)=>x*.2,()=>true));
assert.equal(gardenPlantSupport(0,0,.2,square,()=>NaN,()=>true),null);
assert.equal(gardenPlantSupport(0,0,.2,square,x=>x,()=>true),null);
assert.equal(gardenPlantSupport(0,0,.2,square,()=>0,()=>false),null);
assert.equal(gardenPlantSupport(1.9,0,.2,square,()=>0,()=>true),null);
assert.equal(gardenPlantSupport(0,0,.2,square,(x,z)=>Math.abs(x-.1)<.005&&Math.abs(z)<.005?1:0,()=>true),null,'inner footprint ridge rejected');
const flatBounds=[-2,-2,2,2],flatData={volumes:[],boundary_walls:[[[0,-2],[0,2]]],trees_measured:[[1,1,0]]};
const flatInfill=planGardenInfill(square,flatBounds,flatData,[],()=>0,()=>true);
assert.ok(flatInfill.length>0);assert.ok(flatInfill.every(p=>Math.abs(p.x)>=p.r+.28-1e-9&&Math.hypot(p.x-1,p.z-1)>=p.r+.6-1e-9));
assert.equal(planGardenInfill(square,flatBounds,flatData,[],()=>NaN,()=>true).length,0);
assert.equal(planGardenInfill(square,flatBounds,flatData,[],()=>0,()=>false).length,0);
const buildingClear=gardenClearance({volumes:[{ring:square}]},{routes:[]});assert.equal(buildingClear(0,0,.2),false);assert.equal(buildingClear(2.1,0,.2),false);assert.equal(buildingClear(2.5,0,.2),true);
const pathClear=gardenClearance({volumes:[]},{routes:[{points:[[-5,0,1],[5,0,1]]}]});assert.equal(pathClear(0,1.1,.2),false);assert.equal(pathClear(0,1.3,.2),true);
const text=readFileSync(new URL('../web/vendor/three.module.js',import.meta.url),'utf8'),THREE=await import('data:text/javascript;base64,'+Buffer.from(text).toString('base64'));
const wallClear=gardenClearance({volumes:[],boundary_walls:[[[0,-2],[0,2]]],retaining_walls:[[[4,-2],[4,2]]]},{routes:[]});
assert.equal(wallClear(.3,0,.15),false);assert.equal(wallClear(.5,0,.15),true);assert.equal(wallClear(3.65,0,.15),false);assert.equal(wallClear(3.5,0,.15),true);assert.equal(wallClear(0,2.1,.1),false);
// MAYOR-236: all four woody segments retain original root contact and stay in the existing crown footprint.
{
 const g=gardenWoodyGeometry(THREE),p=g.attributes.position,n=g.attributes.normal;
 assert.equal(g.userData.forks,3);assert.equal(p.count,n.count);assert.ok(p.count>60&&p.count<=240);
 assert.ok(p.array.every(Number.isFinite)&&n.array.every(Number.isFinite));
 assert.ok(Math.abs(g.boundingBox.min.y+.5)<1e-6&&g.boundingBox.max.y<.23);
 for(let i=0;i<p.count;i++)assert.ok(Math.hypot(p.getX(i),p.getZ(i))<.40);
 g.dispose();
}

const crown=gardenCrownGeometry(THREE);const cp=crown.attributes.position;
assert.equal(cp.count,crown.attributes.normal.count);assert.equal(cp.count,crown.attributes.color.count);
assert.ok(cp.count>240&&cp.count<=2400,'bounded multi-lobe shrub geometry');
for(let i=0;i<cp.count;i++)assert.ok(Math.hypot(cp.getX(i),cp.getZ(i))<=1.000001&&Math.abs(cp.getY(i))<=1.000001,'crown stays in existing support envelope');
const colours=crown.attributes.color.array;assert.ok(colours.every(v=>Number.isFinite(v)&&v>=.35&&v<=1));
assert.ok(Math.max(...colours)-Math.min(...colours)>.25,'varied garden foliage tones');
const distinct=new Set(Array.from({length:cp.count},(_,i)=>crown.attributes.color.getY(i).toFixed(3)));assert.ok(distinct.size>20,'not a single colour per lobe');
assert.equal(cp.count,2304,'6 subdivided lobes with 12 folded leaves each, bounded 768 triangles');
// Shared lobe vertices have the same normalized smooth normal (not flat face normals).
for(let l=0;l<6;l++){
 const seen=new Map(),n=crown.attributes.normal,start=l*384;
 for(let i=start;i<start+240;i++){
  const key=[cp.getX(i),cp.getY(i),cp.getZ(i)].map(v=>v.toFixed(6)).join(',');
  const normal=[n.getX(i),n.getY(i),n.getZ(i)];assert.ok(Math.abs(Math.hypot(...normal)-1)<1e-5);
  if(seen.has(key))assert.ok(normal.every((v,j)=>Math.abs(v-seen.get(key)[j])<1e-5));else seen.set(key,normal);
 }
 assert.ok(seen.size<240);
}
for(const x of [-.35,0,.35]){const y=crownSurfaceHeight(crown,x,0);assert.ok(Number.isFinite(y)&&y>0&&y<=1,'flower mount intersects a real crown triangle');}
assert.equal(crownSurfaceHeight(crown,2,0),null);
crown.dispose();
const herb=gardenHerbGeometry(THREE),hp=herb.attributes.position;
assert.ok(hp.count>144&&hp.count<200,'two-tier leaves with bounded vertex budget');
assert.ok(Math.max(...Array.from({length:hp.count},(_,i)=>Math.hypot(hp.getX(i),hp.getZ(i))))>.07,'broader existing herb silhouette');
assert.ok(hp.array.every(Number.isFinite)&&herb.attributes.normal.array.every(Number.isFinite));
for(let i=0;i<hp.count;i++)assert.ok(Math.hypot(hp.getX(i),hp.getZ(i))<=.074&&Math.abs(hp.getY(i))<=.500001,'leaf fits existing .11m clearance envelope after side offset');
herb.dispose();
const parent=new THREE.Group(),built=buildCivitaGardens(THREE,parent,source,data,walks,heightAt);assert.equal(buildCivitaGardens(THREE,parent,null,data,walks,heightAt),null);
assert.equal(built.layer.getObjectByName('civita-garden-groundcover'),undefined,'no opaque replacement terrain or fake terrace');
assert.equal(built.counts.mediumHeightPlants,accents.length);assert.equal(built.layer.userData.canopyHeightInterpretive,true);assert.equal(built.counts.crownLobes,6);assert.equal(built.counts.groundcoverSpacingM,.32);assert.equal(built.counts.groundcoverM2,0);assert.equal(built.layer.userData.groundcoverPolicy,'retain-source-terrain');
// Compare plant supports to the real indexed mesh triangles, independently of
// the height sampler used for placement. Use the exact stitched exterior and
// fine interior, not the obsolete overlapping mesh; filter distant triangles.
const terrain=[],seam=buildOuterSeamPlan(inner,outer);assert.ok(seam,'actual source grids admit the seam');
for(const [geometry,dy] of [[terrainGeometry(THREE,inner),0],[stitchedOuterGeometry(THREE,outer,seam),0]]){
 const pos=geometry.attributes.position,indices=[];
 const index=geometry.index.array,[minX,minZ,maxX,maxZ]=plan.bounds;
 for(let i=0;i<index.length;i+=3){
  const tri=[index[i],index[i+1],index[i+2]],xs=tri.map(k=>pos.getX(k)),zs=tri.map(k=>pos.getZ(k));
  if(Math.max(...xs)<minX||Math.min(...xs)>maxX||Math.max(...zs)<minZ||Math.min(...zs)>maxZ)continue;
  indices.push(...tri);
 }
 geometry.setIndex(indices);const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());mesh.position.y=dy;mesh.updateMatrixWorld(true);terrain.push(mesh);
}
const ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0);let supportRaycasts=0,worstSupportDifference=0;
const actualHeight=(x,z)=>{ray.set(new THREE.Vector3(x,100,z),down);const hit=ray.intersectObjects(terrain)[0];assert.ok(hit,'plant footprint has actual rendered terrain');supportRaycasts++;return hit.point.y;};
for(const p of plan.plants){
 for(const radius of [0,.5,1])for(let i=0;i<(radius?12:1);i++){
  const x=p.x+Math.cos(i*Math.PI/6)*p.r*radius,z=p.z+Math.sin(i*Math.PI/6)*p.r*radius,d=Math.abs(actualHeight(x,z)-heightAt(x,z));
  worstSupportDifference=Math.max(worstSupportDifference,d);assert.ok(d<1e-5,'support matches the actual stitched mesh');
 }
}
const stems=built.layer.getObjectByName('civita-garden-stems'),matrix=new THREE.Matrix4(),root=new THREE.Vector3();
for(let i=0;i<stems.count;i++){
 stems.getMatrixAt(i,matrix);root.set(0,-.5,0).applyMatrix4(matrix);const penetration=actualHeight(root.x,root.z)-root.y;
 assert.ok(penetration>0&&penetration<.05,'actual rendered stem is rooted in the original surface');
}
const infillStems=built.layer.getObjectByName('civita-garden-infill-stems');
assert.equal(infillStems.count,plan.infill.length);assert.equal(built.counts.infillPlants,plan.infill.length);
assert.ok(built.counts.infillCrownFootprintM2>0);
for(let i=0;i<infillStems.count;i++){
 infillStems.getMatrixAt(i,matrix);root.set(0,-.5,0).applyMatrix4(matrix);
 const penetration=actualHeight(root.x,root.z)-root.y;assert.ok(penetration>0&&penetration<.05);
}
const flowerMesh=built.layer.getObjectByName('civita-garden-flowers'),crownMesh=built.layer.getObjectByName('civita-garden-low-plants');
let flowerIndex=0;
for(const it of plan.plants.filter(p=>p.flower))for(const side of [-1,0,1]){
 const top=crownSurfaceHeight(crownMesh.geometry,side*.35,0);if(top===null)continue;
 flowerMesh.getMatrixAt(flowerIndex++,matrix);root.set(0,0,0).applyMatrix4(matrix);
 assert.ok(Math.abs(root.x-(it.x+Math.cos(it.yaw)*side*it.r*.35))<1e-4);
 assert.ok(Math.abs(root.z-(it.z-Math.sin(it.yaw)*side*it.r*.35))<1e-4);
 assert.ok(Math.abs(root.y-(gardenCrownPlacement(it).crownY+top*it.h*.48+.015))<1e-4);
}
assert.equal(flowerIndex,flowerMesh.count);
const blades=built.layer.getObjectByName('civita-garden-rooted-groundcover');
assert.equal(blades.count,plan.tufts.length*3);assert.equal(built.counts.groundcoverBlades,blades.count);assert.equal(built.counts.herbLeaves,blades.count*12);
let bladeRootContacts=0,maxBladePenetration=0;
const bp=blades.geometry.attributes.position;
for(let i=0;i<blades.count;i++){
 blades.getMatrixAt(i,matrix);
 for(let j=0;j<bp.count;j++)if(bp.getY(j)<-.49){
  root.fromBufferAttribute(bp,j).applyMatrix4(matrix);const penetration=actualHeight(root.x,root.z)-root.y;
  assert.ok(penetration>0&&penetration<.13,'every rendered blade base vertex enters the real terrain');
  assert.ok(clear(root.x,root.z,0),'blade root clears source buildings/routes');
  maxBladePenetration=Math.max(maxBladePenetration,penetration);bladeRootContacts++;
 }
 root.set(0,.5,0).applyMatrix4(matrix);
 assert.ok(root.y>actualHeight(root.x,root.z)+.01,'blade tip remains visible above the terrain');
}
const plantHeights=plan.plants.map(p=>p.y),terrainReliefM=Math.max(...plantHeights)-Math.min(...plantHeights);assert.ok(terrainReliefM>5,'planting retains the sloping terrain');
const quadrants=[0,0,0,0];for(const p of plan.plants)quadrants[(p.x>plan.center.x?1:0)+(p.z>plan.center.z?2:0)]++;
assert.ok(quadrants.every(n=>n>=5),'planting is distributed through the source polygon');
let instances=0,instanceDisposals=0,geometryDisposals=0,materialDisposals=0;const gs=new Set(),ms=new Set();
built.layer.traverse(o=>{if(o.isInstancedMesh){instances+=o.count;assert.ok(o.frustumCulled&&o.boundingSphere?.radius>0);o.addEventListener('dispose',()=>instanceDisposals++);}if(o.geometry)gs.add(o.geometry);if(o.material)ms.add(o.material);});
for(const g of gs)g.addEventListener('dispose',()=>geometryDisposals++);for(const m of ms)m.addEventListener('dispose',()=>materialDisposals++);
assert.ok(instances<2700);built.dispose();assert.equal(parent.children.length,0);assert.equal(instanceDisposals,6);assert.equal(geometryDisposals,gs.size);assert.equal(materialDisposals,ms.size);
assert.equal(hash([data,walks,source]),before,'source terrain/buildings/routes are immutable');
for(const mesh of terrain){mesh.geometry.dispose();mesh.material.dispose();}
console.log('CIVITA-GARDENS-OK',JSON.stringify({...built.counts,supportRaycasts,worstSupportDifference,bladeRootContacts,maxBladePenetration,instances,quadrants,center:plan.center,terrainReliefM,disposal:{instances:instanceDisposals,geometries:geometryDisposals,materials:materialDisposals}}));

// MAYOR-230: surveyed roots reserve a bounded visual buffer for every plant pass.
{
 const treeClear=gardenClearance({volumes:[],trees_measured:[[7.95,-.05,0],[NaN,0,0]]},{routes:[]});
 assert.equal(treeClear(7.95,-.05,0),false);
 assert.equal(treeClear(8.6,-.05,.1),false,'root reserve crosses spatial bucket edge');
 assert.equal(treeClear(8.8,-.05,.1),true);
 for(const p of [...plan.plants,...(plan.infill||[]),...plan.tufts.map(t=>({...t,r:.11}))])
  for(const t of data.trees_measured||[])assert.ok(Math.hypot(p.x-t[0],p.z-t[1])>=.60+p.r-1e-9,'all planting passes protect surveyed tree roots');
 console.log('CIVITA-GARDEN-MAPPED-ROOT-CLEARANCE-OK');
}

// MAYOR-278: actual flower mesh plus an adversarial concave source outline.
{
 const {gardenDiskInside,gardenFlowerGeometry}=await import('../web/civita-gardens.js');
 const square=[[0,0],[10,0],[10,10],[0,10],[0,0]];
 assert.equal(gardenDiskInside(5,5,2,square),true);
 assert.equal(gardenDiskInside(.5,5,1,square),false);
 const notch=[[0,0],[10,0],[10,10],[6.05,10],[6.05,5.3],[5.95,5.3],[5.95,10],[0,10],[0,0]];
 assert.equal(gardenDiskInside(5,5,1.1,notch),false);
 const flower=gardenFlowerGeometry(THREE),p=flower.attributes.position,n=flower.attributes.normal;
 assert.equal(p.count,60);assert.equal(p.count,n.count);
 for(let i=0;i<p.count;i++){
  assert.ok(Math.hypot(p.getX(i),p.getY(i),p.getZ(i))<=.045001);
  assert.ok(n.getY(i)>0,'all upward-facing petal triangles are visible');
 }
 flower.dispose();console.log('CIVITA-GARDEN-DISK-AND-PETALS-OK');
}

 // MAYOR-297: real slope-aware crown/stem and per-blade support, no root movement.
 {
  const plants=[...plan.plants,...plan.infill];
  assert.ok(built.counts.raisedCrowns>0 && built.counts.raisedCrowns<=plants.length);
  assert.ok(built.counts.maxCrownLiftM>0 && built.counts.maxCrownLiftM<=.25);
  assert.equal(built.counts.independentHerbSupports,blades.count);
  const synthetic={y:2,h:.5,support:{max:2.2}},at=gardenCrownPlacement(synthetic);
  assert.ok(Math.abs(at.lift-.165)<1e-9);
  assert.ok(Math.abs((at.stemY-.5*at.stemScale)-(2+.48*.5-.5*(.5+.035)))<1e-9,'stem root unchanged');
  assert.ok(Math.abs((at.stemY+.19*at.stemScale)-(2+.48*.5+.19*(.5+.035))-at.lift)<1e-9,'central stem tip follows raised crown');
  assert.equal(gardenCrownPlacement({y:2,h:.5,support:{max:2}}).lift,0);
  const herbAt=gardenBladePlacement({x:0,z:0,y:0,height:.2,yaw:0,side:1},x=>x*.3);
  assert.ok(herbAt && herbAt.x===.035 && Math.abs(herbAt.base-(.003*.3-.012))<1e-9);
  assert.equal(gardenBladePlacement({x:0,z:0,height:.2,yaw:0,side:0},()=>NaN),null);
  console.log('CIVITA-GARDEN-SLOPE-SUPPORT-OK',JSON.stringify({crowns:plants.length,raised:built.counts.raisedCrowns,maxLift:built.counts.maxCrownLiftM,herbs:blades.count}));
 }

 // MAYOR-330: scarp exclusion applies to primary shrubs, herbs and infill via shared clearance.
 {
  const clearScarp=gardenClearance({volumes:[],scarps:[[[7.9,-2],[7.9,2]],[[0,0],[0,0]],[[NaN,0],[1,0]]]},{routes:[]});
  assert.equal(clearScarp(8.05,0,0),false,'mapped scarp reserve crosses bucket boundary');
  assert.equal(clearScarp(8.25,0,.11),false,'groundcover envelope cannot cross cliff break');
  assert.equal(clearScarp(8.55,0,.22),true,'unrelated ground remains eligible');
  assert.equal(clearScarp(7.9,2.35,.11),false,'endpoint reserve');
  assert.equal(clearScarp(7.9,2.6,.11),true);
  console.log('CIVITA-GARDEN-SCARP-CLEARANCE-OK');
 }


// MAYOR-361: mapped land-cover proxy suppresses only unsupported interpretive
// roots. Missing or ambiguous pixels never remove plants; no outline/height changes.
{
 const {gardenMineralPixel,gardenMineralFootprint,gardenDrapeSampler}=await import('../web/civita-gardens.js');
 assert.equal(gardenMineralPixel(176,170,156),true);
 assert.equal(gardenMineralPixel(128,122,112),true);
 assert.equal(gardenMineralPixel(104,112,66),false);
 assert.equal(gardenMineralPixel(58,74,44),false);
 assert.equal(gardenMineralPixel(128,122,112,0),false);
 assert.equal(gardenMineralFootprint(x=>x>0,0,0,.5),false);
 const sample=gardenDrapeSampler(Uint8Array.from([128,122,112,255,58,74,44,255]),2,1,[0,0,2,1]);
 assert.equal(sample(.2,.5),true);assert.equal(sample(1.2,.5),false);assert.equal(sample(2,.5),null);
 assert.equal(gardenDrapeSampler([],2,1,[0,0,2,1]),null);
 const candidate=planCivitaGardens(source,data,walks,heightAt,(x,z)=>x>166);
 assert.deepEqual(candidate.ring,plan.ring);assert.equal(candidate.areaM2,plan.areaM2);
 for(const [key,count] of [['plants','excludedPlants'],['infill','excludedInfill'],['tufts','excludedTufts']]){
  assert.equal(candidate[key].length+candidate.coverScreen[count],plan[key].length);
  assert.ok(candidate[key].every(t=>plan[key].some(u=>u.x===t.x&&u.z===t.z)));
 }
 assert.ok(candidate.coverScreen.excludedPlants+candidate.coverScreen.excludedInfill+candidate.coverScreen.excludedTufts>0);
 assert.deepEqual(planCivitaGardens(source,data,walks,heightAt,null),plan);
 console.log('CIVITA-GARDEN-PROXY-SCREEN-FIXTURE',JSON.stringify(candidate.coverScreen));
}

// MAYOR-378: woody base supports follow the real terrain; upper support never moves.
{
 let extended=0;
 for(const it of [...plan.plants,...plan.infill]){
  const old=gardenCrownPlacement(it),next=gardenStemPlacement(it,heightAt);
  assert.equal(next.crownY,old.crownY);
  assert.ok(Math.abs(next.stemY+.19*next.stemScale-old.stemY-.19*old.stemScale)<1e-8);
  const bottom=next.stemY-.5*next.stemScale;
  for(let i=0;i<8;i++){const a=i*Math.PI/4,r=it.r*.055;assert.ok(bottom<=heightAt(it.x+r*Math.cos(a),it.z+r*Math.sin(a))-.012+1e-8);}
  if(next.stemScale>old.stemScale+1e-8)extended++;
 }
 const it={x:0,z:0,y:2,h:.5,r:.3,support:{max:2.1}};
 const a=gardenCrownPlacement(it),b=gardenStemPlacement(it,(x,z)=>2+8*x);
 assert.ok(b.stemScale>a.stemScale);assert.deepEqual(gardenStemPlacement(it,()=>NaN),a);
 console.log('CIVITA-GARDEN-CROWN-SUPPORT-OK',JSON.stringify({crownTriangles:768,shrubs:plan.plants.length+plan.infill.length,extended}));
}

 // MAYOR-394 — exact garden terrain geometry, not regular point count or claimed terrace survey.
 {
 const {auditGardenSurface,auditGardenSourceLines}=await import('../web/civita-garden-evidence.mjs');
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,0,0,2,2,2,0,2,2,2],3));g.setIndex([0,1,2,2,1,3]);
 const r=[[.5,.5],[1.5,.5],[1.5,1.5],[.5,1.5],[.5,.5]],a=auditGardenSurface(g,r);
 assert.equal(a.outlineAreaM2,1);assert.ok(Math.abs(a.coveredAreaM2-1)<1e-8);
 assert.equal(a.triangles,2);assert.equal(a.minY,.5);assert.equal(a.maxY,1.5);assert.equal(a.reliefM,1);
 assert.equal(a.slopeAreaM2.over45,1);assert.deepEqual(auditGardenSurface(g,[...r].reverse()),a);
 const no=auditGardenSurface(g,r.map(([x,z])=>[x+5,z]));assert.equal(no.coveredAreaM2,0);assert.equal(no.minY,null);
 const w=auditGardenSourceLines({retaining_walls:[[[0,1,0],[2,1,4]],[[0,3,0],[2,3,4]]]},r);
 assert.equal(w.lines.length,1);assert.equal(w.lines[0].sourceIndex,0);assert.equal(w.lines[0].lengthM,1);assert.equal(w.lines[0].minY,1);assert.equal(w.lines[0].maxY,3);
 g.dispose();
 const real=terrainGeometry(THREE,inner);
 const terrain=auditGardenSurface(real,plan.ring),lines=auditGardenSourceLines(data,plan.ring);
 assert.ok(Math.abs(terrain.coveredAreaM2-plan.areaM2)<.001);
 assert.ok(Math.abs(Object.values(terrain.slopeAreaM2).reduce((a,b)=>a+b,0)-terrain.coveredAreaM2)<.001);
 assert.ok(terrain.triangles>0&&terrain.reliefM>=0);
 console.log('CIVITA-GARDEN-SURFACE-EVIDENCE-BASE',JSON.stringify({terrain,lines}));
 real.dispose();
 }

{
 const {auditGardenWallContext}=await import('../web/civita-garden-evidence.mjs');
 const ring=[[1,1],[3,1],[3,3],[1,3],[1,1]];
 const fixture={retaining_walls:[[[0,0,2],[4,0,6]],[[0,4,0],[4,4,0]],[[NaN,0,0],[1,1,3]]]};
 const c=auditGardenWallContext(fixture,ring,1);
 assert.equal(c.rows.length,2);assert.equal(c.rows[0].lengthM,4);assert.equal(c.rows[0].insideLengthM,0);
 assert.equal(c.rows[0].minY,2);assert.equal(c.rows[0].maxY,6);
 assert.deepEqual(auditGardenWallContext(fixture,[...ring].reverse(),1),c);
 assert.throws(()=>auditGardenWallContext(fixture,ring,21),RangeError);
 const actual=auditGardenWallContext(data,plan.ring,12);
 assert.ok(actual.rows.some(x=>x.sourceLayer==='retaining_walls'&&x.sourceIndex===181));
 assert.ok(actual.rows.some(x=>x.sourceLayer==='retaining_walls'&&x.sourceIndex===182));
 assert.ok(actual.rows.every(x=>x.insideLengthM<1e-7));
 console.log('CIVITA-GARDEN-ADJACENT-WALL-CONTEXT',JSON.stringify(actual));
}

 // MAYOR-441: production coordination, including both source completion orders.
{
 const {coordinateSurveyLayers}=await import('../web/civita-layer-coordination.mjs');
 const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
 const garden=deferred(),events=[];
 const a=coordinateSurveyLayers(Promise.resolve('survey'),Promise.resolve('walks'),garden.promise,([t,w])=>events.push(t+'+'+w),s=>events.push(s),e=>{throw e;});
 await a.base;assert.deepEqual(events,['survey+walks']);
 garden.resolve('garden');await a.garden;assert.deepEqual(events,['survey+walks','garden']);
 const terrain=deferred(),early=[];
 const b=coordinateSurveyLayers(terrain.promise,Promise.resolve('walks'),Promise.resolve('garden'),([t])=>early.push(t),s=>early.push(s),e=>{throw e;});
 await Promise.resolve();assert.deepEqual(early,[]);terrain.resolve('survey');await b.garden;assert.deepEqual(early,['survey','garden']);
 const fallback=[];
 const c=coordinateSurveyLayers(Promise.reject(Error('survey outage')),Promise.resolve(null),Promise.resolve(null),()=>assert.fail('unexpected survey'),s=>fallback.push(s),e=>fallback.push(e.message));
 await c.garden;assert.deepEqual(fallback,['survey outage',null]);
 const optional=[];
 const d=coordinateSurveyLayers(Promise.resolve('survey'),Promise.resolve('walks'),Promise.reject(Error('garden outage')),()=>optional.push('base'),()=>optional.push('garden'),e=>{throw e;});
 const rejection=assert.rejects(d.garden,/garden outage/);await d.base;await rejection;assert.deepEqual(optional,['base']);
 console.log('CIVITA-INDEPENDENT-GARDEN-COORDINATION-OK');
}
