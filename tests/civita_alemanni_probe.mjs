/* MAYOR-141: the photographed three-tier palace is a real, closed, recessed facade.
 * Raycast the built survey mesh, including the enlarged round portal; retain all
 * other openings and all roof vertices from the pre-landmark renderer. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {ALEMANNI_FACADE_REFERENCE,buildCivitaBuildings,planOpenings,planAlemanniFacade,planArcangeliFacade,ARCANGELI_FRONT_STUDY,planBellRoof,BELL_ROOF_ID} from '../web/civita-buildings.js';
import {decodeDem,createHeightSampler,createTerrainSurfaceSampler} from '../web/civita-measured-terrain.js';

const THREE=await import('data:text/javascript;base64,'+Buffer.from(readFileSync(new URL('../web/vendor/three.module.js',import.meta.url),'utf8')).toString('base64'));
const read=n=>readFileSync(new URL('../web/data/'+n,import.meta.url));
const data=JSON.parse(read('civita-dbt.json')),walks=JSON.parse(read('civita-walks.json'));
const grid=g=>{const b=read(g.file);return decodeDem(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),g,data.dem.encoding);};
const inner=grid(data.dem.inner),outer=grid(data.dem.outer),heightAt=createHeightSampler(inner,outer),surfaceHeightAt=createTerrainSurfaceSampler(inner,outer);
const hash=x=>createHash('sha256').update(x).digest('hex');
const volume=data.volumes.find(v=>v.id===ALEMANNI_FACADE_REFERENCE.volumeId),profile=planAlemanniFacade(volume,heightAt);
assert.ok(profile);
const {a,b,len,yaw}=profile,sx=Math.sin(yaw),sz=Math.cos(yaw);
const onFront=o=>Math.abs((o.x-a[0])*(b[1]-a[1])-(o.z-a[1])*(b[0]-a[0]))/len<1e-6&&Math.cos(o.yaw-yaw)>.999;

// This digest was captured before the palace change: neither a neighboring wing
// nor another wall may shift when the random front is replaced.
const unchangedOpenings=data.volumes.map(v=>[v.id,planOpenings(v,heightAt,{arcangeliStudy:false}).filter(o=>v.id!==volume.id||!onFront(o))]);
assert.equal(hash(JSON.stringify(unchangedOpenings)),'5aa2b4ae293f4a55a88e2e7399e0b81a75adeb4b1e820cf891f65a78754d3587','legacy full-city digest remains identical when only the explicitly scoped new wing trial is disabled');
assert.equal(planAlemanniFacade(data.volumes.find(v=>v.id==='VT334_0000036776-301'),heightAt),null,'the lower volume is not relabeled as the main palace');
assert.deepEqual(planOpenings(volume,heightAt),planOpenings(volume,heightAt),'facade is deterministic');
const measured=()=>JSON.stringify(data.volumes.map(v=>[v.id,v.ring,v.base_y,v.eave_y,v.height_m,v.roof,v.walls]));
const measuredBefore=measured();
const model=buildCivitaBuildings(THREE,new THREE.Group(),data,heightAt,{home:{volumeId:'VT334_0000036750-253',facade:{a:[0,0],ox:0,oz:1}},passages:walks.passages||[],surfaceHeightAt});
assert.equal(measured(),measuredBefore,'survey geometry and roof specification remain unchanged');
// MAYOR-194 intentionally replaced only the campanile's roof. The prior full-city
// hash was 417681a017edf70e0f8a3cf9fee897158a374178446aff55df8a8c613b3de1e1.
// Retain the strict digest, advancing it for this explicit one-volume geometry change.
assert.deepEqual(data.volumes.filter(v=>planBellRoof(v)).map(v=>v.id),[BELL_ROOF_ID]);
assert.equal(planBellRoof(volume),null,'Alemanni roof must not use the campanile override');
// MAYOR-203 candidate changes five explicitly scoped roof pitches; prior strict digest: 007405bc3f676e2e86a59cc254fa281ff014b4af375a180a22b51b1d46bdaea0.
// New digest observed in data job 145680964636; independent per-ID pitch and unchanged-survey assertions remain mandatory.
const roofPositions=model.layer.getObjectByName('civita-building-roofs').geometry.getAttribute('position').array;
// MAYOR-206: keep the original full-city digest test with only the new roof trial disabled.
const original=buildCivitaBuildings(THREE,new THREE.Group(),data,heightAt,{home:{volumeId:'VT334_0000036750-253',facade:{a:[0,0],ox:0,oz:1}},passages:walks.passages||[],surfaceHeightAt,detachedHipStudy:false});
const oldRoof=original.layer.getObjectByName('civita-building-roofs').geometry.getAttribute('position').array;
assert.equal(hash(new Uint8Array(oldRoof.buffer,oldRoof.byteOffset,oldRoof.byteLength)),'ce9acd0cf44c285a0f165a524d820febb4b0a0b837dce29f77dc8be6966b9b14','previous full-city geometry remains reproducible');
assert.equal(hash(new Uint8Array(roofPositions.buffer,roofPositions.byteOffset,roofPositions.byteLength)),'e436124ce25cf7d978d671f91b4df4b50f017c26ad10247c542c69b4995c1045','new candidate full-city roof digest observed in job 145732749799');


model.layer.updateMatrixWorld(true);
const openings=[...model.windows,...model.doors].filter(o=>o.facadeLandmark==='palazzo-alemanni');
const principal=openings.filter(o=>o.facadeTier==='principal'),attic=openings.filter(o=>o.facadeTier==='attic');
const doors=openings.filter(o=>o.kind==='door'),portal=doors.find(o=>o.arched);
assert.equal(principal.length,7);assert.equal(attic.length,7);
assert.equal(openings.filter(o=>o.facadeTier==='ground'&&o.kind==='window').length,6);
assert.equal(doors.length,2);assert.equal(openings.length,22);
assert.equal(portal.facadeAxis,4);assert.equal(doors.find(o=>!o.arched).facadeAxis,2);
assert.ok(Math.abs(portal.w/1.12-portal.h/2.2)<1e-12,'the enlarged arch and its leaf scale uniformly');
assert.ok(principal.every(o=>o.h>2*attic[0].h&&o.w>1.5*attic[0].w),'principal windows have a visibly larger hierarchy');
assert.equal(new Set(principal.map(o=>o.y)).size,1,'principal sill line is continuous across the elevation');
assert.deepEqual(principal.map(o=>o.facadeAxis),[1,2,3,4,5,6,7]);
assert.ok(openings.every(o=>onFront(o)&&o.recessDepth===.22&&o.facadeSourceVolumeId===volume.id),'all authored openings are real recesses on the measured north facade');

const walls=model.layer.getObjectByName('civita-building-walls'),reveals=model.layer.getObjectByName('civita-facade-reveals');
const leaves=['civita-window-panes','civita-window-panes-lit','civita-window-inner-shutters','civita-door-leaves','civita-door-arched-leaves'].map(n=>model.layer.children.find(o=>o.name===n));
const ray=new THREE.Raycaster(),inward=new THREE.Vector3(-sx,0,-sz);
const setRay=(o,side,y)=>{ray.set(new THREE.Vector3(o.x+sx*.65+sz*side,y,o.z+sz*.65-sx*side),inward);ray.near=0;ray.far=1.1;};
let apertureRays=0,leafRays=0,revealRays=0;
for(const o of openings){
 for(const level of [.15,.48,.77,.94]){
  const y=o.y+o.h*level,r=o.w/2,spring=o.y+o.h-r;
  const half=o.arched&&y>spring?Math.sqrt(Math.max(0,r*r-(y-spring)**2)):r;
  for(const side of [-.72,0,.72].map(f=>f*half)){
   setRay(o,side,y);
   assert.equal(ray.intersectObject(walls,false).filter(q=>Math.abs(q.distance-.65)<.003).length,0,'the aperture must cut the actual wall: '+JSON.stringify({axis:o.facadeAxis,tier:o.facadeTier,side,level}));apertureRays++;
   const leaf=ray.intersectObjects(leaves,false)[0],expected=.65+.22-(o.kind==='door'&&!o.arched?.06:.035);
   assert.ok(leaf&&Math.abs(leaf.distance-expected)<.003,'the complete opening, including arch shoulders, must be closed by its inset leaf');leafRays++;
  }
 }
 ray.set(new THREE.Vector3(o.x-sx*.11,o.y+o.h*.4,o.z-sz*.11),new THREE.Vector3(sz,0,-sx));ray.near=0;ray.far=o.w/2+.02;
 const reveal=ray.intersectObject(reveals,false)[0];
 assert.ok(reveal&&Math.abs(reveal.distance-o.w/2)<.003,'every opening has a stone jamb return');revealRays++;
}
// The arch has masonry over its curved shoulders, rather than a rectangular void.
for(const side of [-1,1]){
 setRay(portal,side*portal.w*.45,portal.y+portal.h-.04);
 assert.ok(ray.intersectObject(walls,false).some(q=>Math.abs(q.distance-.65)<.003),'masonry remains above the curved arch shoulder');
}
// A nonexistent fourth floor must not survive as a second row of random holes.
for(const o of principal){
 setRay(o,0,volume.base_y+4.55);
 assert.ok(ray.intersectObject(walls,false).some(q=>Math.abs(q.distance-.65)<.003),'solid wall separates the ground openings from the principal floor');
}

const stonework=model.layer.getObjectByName('civita-alemanni-stonework');
assert.ok(stonework&&stonework.isInstancedMesh&&stonework.count===11);
assert.equal(stonework.userData.metricDetailsInterpretive,true);
assert.equal(stonework.userData.sourceUrl,ALEMANNI_FACADE_REFERENCE.sourceUrl);
const atticCourse=profile.courses.find(c=>c.kind==='attic-sill');
assert.ok(atticCourse&&atticCourse.y+atticCourse.h<attic[0].y-attic[0].frameSill);
const museum=model.layer.getObjectByName('civita-alemanni-museum-front');
const jambs=[];museum.traverse(o=>{if(o.name==='museum-portal-jamb-block')jambs.push(o);});
assert.ok(jambs.length>=10&&jambs.length%2===0);
for(const j of jambs){const w=j.geometry.parameters.width;assert.ok(Math.abs(j.position.x)-w/2>portal.w/2,'rusticated blocks stay outside the actual portal');assert.ok(j.position.y-j.geometry.parameters.height/2>=0);assert.ok(j.position.y+j.geometry.parameters.height/2<=portal.h-portal.w/2);}
let courseRays=0;
for(const c of profile.courses)for(const t of [.06,.24,.43,.64,.87]){
 const x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;
 setRay({x,z},0,c.y+c.h/2);
 const hit=ray.intersectObject(stonework,false)[0];
 assert.ok(hit&&Math.abs(hit.distance-(.65-c.out))<.006,'the sill course and cornice project continuously along the frontage');courseRays++;
}
assert.equal(model.homeLayer.getObjectByName('civita-recessed-timber-frames').count,0,'protected writer-home facade keeps its separate contract');
console.log('CIVITA-ALEMANNI-OK',JSON.stringify({volumeId:volume.id,tiers:3,principalWindows:principal.length,atticWindows:attic.length,groundWindows:6,doors:doors.length,apertureRays,leafRays,revealRays,courseRays,unchangedOtherOpenings:true,roofBaseline:'MAYOR-194',campanileOverrideOnly:true}));

// MAYOR-416: retain the old full-city digest and prove the actual new delta is
// confined to the candidate east wing's north edge. No digest rebasing.
const wing=data.volumes.find(v=>v.id===ARCANGELI_FRONT_STUDY.volumeId),wingProfile=planArcangeliFacade(wing,heightAt);
assert.ok(wingProfile);
const onWing=o=>Math.abs((o.x-wingProfile.a[0])*(wingProfile.b[1]-wingProfile.a[1])-(o.z-wingProfile.a[1])*(wingProfile.b[0]-wingProfile.a[0]))/wingProfile.len<1e-6&&Math.cos(o.yaw-wingProfile.yaw)>.999;
for(const v of data.volumes){
 const previous=planOpenings(v,heightAt,{arcangeliStudy:false}),next=planOpenings(v,heightAt);
 assert.deepEqual(v.id===wing.id?next.filter(o=>!onWing(o)):next,v.id===wing.id?previous.filter(o=>!onWing(o)):previous,'only the registered candidate edge may change: '+v.id);
}
const wingOpenings=model.windows.filter(o=>o.facadeLandmark==='palazzo-arcangeli-candidate');
assert.equal(wingOpenings.length,4);
let wingRays=0;
for(const o of wingOpenings){
 assert.ok(onWing(o)&&o.recessDepth===.22);
 const nx=Math.sin(o.yaw),nz=Math.cos(o.yaw);
 for(const level of [.2,.5,.8])for(const side of [-.3,0,.3]){
  ray.set(new THREE.Vector3(o.x+nx*.65+nz*side*o.w,o.y+o.h*level,o.z+nz*.65-nx*side*o.w),new THREE.Vector3(-nx,0,-nz));ray.near=0;ray.far=1.1;
  assert.equal(ray.intersectObject(walls,false).filter(q=>Math.abs(q.distance-.65)<.003).length,0,'wing aperture must cut the installed wall');
  const leaf=ray.intersectObjects(leaves,false)[0];assert.ok(leaf&&Math.abs(leaf.distance-(.65+.22-.035))<.003,'wing inset pane must close the installed aperture');wingRays++;
 }
}
console.log('CIVITA-ARCANGELI-RAYS-OK',JSON.stringify({wingRays,legacyDigestRetained:true,identityVerified:false}));

// MAYOR-417: frame the whole candidate edge and test actual pane/wall visibility.
// Coordinates in this mesh probe are town-local (street offset 0).
const {arcangeliViewPose,arcangeliSceneMeshes}=await import('../web/civita-arcangeli-view.mjs');
const cityMeshes=arcangeliSceneMeshes(model.layer);
assert.equal(cityMeshes.walls,walls);
assert.equal(cityMeshes.panes,model.layer.children.find(o=>o.name==='civita-window-panes'));
const nestedHomePanes=model.homeLayer.getObjectByName('civita-window-panes');
assert.ok(nestedHomePanes&&nestedHomePanes!==cityMeshes.panes,'home and city have duplicate pane names but distinct batches');
assert.equal(arcangeliSceneMeshes(model.homeLayer),null,'home layer alone cannot masquerade as city architecture');
const clearUnlit=model.windows.filter(o=>!o.closed&&!o.lit);
model.layer.position.y=-3;model.layer.updateMatrixWorld(true);
let framed=0,clear=0;
for(const aspect of [16/10,1,390/844]){
 const pose=arcangeliViewPose(aspect,-3),cam=new THREE.PerspectiveCamera(pose.fov,aspect,.1,100);
 cam.position.fromArray(pose.pos);cam.lookAt(new THREE.Vector3(...pose.target));cam.updateMatrixWorld(true);
 for(const edge of [wingProfile.a,wingProfile.b])for(const y of [wing.base_y,wing.eave_y]){
  const p=new THREE.Vector3(edge[0],y-3,edge[1]).project(cam);
  assert.ok(Math.abs(p.x)<.91&&Math.abs(p.y)<.91&&Math.abs(p.z)<1,'entire surveyed edge inside frame');framed++;
 }
 for(const o of wingOpenings){
  const nx=Math.sin(o.yaw),nz=Math.cos(o.yaw);
  const p=new THREE.Vector3(o.x-nx*.205,o.y+o.h/2-3,o.z-nz*.205);
  const length=cam.position.distanceTo(p);ray.set(cam.position,p.clone().sub(cam.position).normalize());ray.near=0;ray.far=length+.1;
  const hit=ray.intersectObject(cityMeshes.panes,false)[0],wall=ray.intersectObject(cityMeshes.walls,false)[0];
  assert.ok(hit&&hit.instanceId===clearUnlit.indexOf(o)&&Math.abs(hit.distance-length)<.08&&(!wall||wall.distance>hit.distance-.005),'exact city pane instance must be visible in street-offset world frame');clear++;
 }
}
model.layer.position.y=0;model.layer.updateMatrixWorld(true);
// Independent projected pole estimate from the two real MAYOR-418 screenshots.
// The actual browser test raycasts installed fixtures; this probe checks the candidate pose only.
for(const aspect of [16/10,390/844]){
 const pose=arcangeliViewPose(aspect,-3),cam=new THREE.PerspectiveCamera(pose.fov,aspect,.1,100);
 cam.position.fromArray(pose.pos);cam.lookAt(new THREE.Vector3(...pose.target));cam.updateMatrixWorld(true);
 for(const [x,z] of [[2.8,-3],[3.55,-3.16]]){
  const p=new THREE.Vector3(x,2.44,z).project(cam);
  assert.ok(p.x< -1.1,'observed foreground pole and approximate flag end lie left of the frame');
 }
}
assert.throws(()=>arcangeliViewPose(0),RangeError);
console.log('CIVITA-ARCANGELI-FRAME-OK',JSON.stringify({framed,clear,identityVerified:false}));
