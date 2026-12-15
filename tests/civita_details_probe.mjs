/* MAYOR-082: surveyed walls, trees, bridge and landmarks become real geometry.
 * Usage: node tests/civita_details_probe.mjs
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildCivitaDetails,bridgeEdges,wallProfile,wallOffset,wallGroundNode,boundaryWallTop,wallSideUV,doorPlanterSupport,arch,stairTerrainBacking,firstStairTop,planSanDonatoFront,planBellTower} from '../web/civita-details.js';
import {buildCivitaBuildings} from '../web/civita-buildings.js';
import {decodeDem,createHeightSampler,createTerrainSurfaceSampler,validateCivitaDbt} from '../web/civita-measured-terrain.js';
const src=readFileSync(new URL('../web/vendor/three.module.js',import.meta.url),'utf8');
const THREE=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const file=n=>new URL('../web/data/'+n,import.meta.url);
const data=validateCivitaDbt(JSON.parse(readFileSync(file('civita-dbt.json'),'utf8')));
const buf=g=>{const b=readFileSync(file(g.file));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);};
const heightAt=createHeightSampler(decodeDem(buf(data.dem.inner),data.dem.inner,data.dem.encoding),decodeDem(buf(data.dem.outer),data.dem.outer,data.dem.encoding));
const parent=new THREE.Group();
const b=buildCivitaBuildings(THREE,parent,data,heightAt);
const walks=JSON.parse(readFileSync(file('civita-walks.json'),'utf8'));
const surfaceHeightAt=createTerrainSurfaceSampler(decodeDem(buf(data.dem.inner),data.dem.inner,data.dem.encoding),decodeDem(buf(data.dem.outer),data.dem.outer,data.dem.encoding));
const d=buildCivitaDetails(THREE,parent,data,heightAt,{doors:b.doors,passages:walks.passages,surfaceHeightAt});
assert.ok(d.counts.sanDonato&&d.counts.bellTower&&d.counts.gate,'all three landmarks built');
assert.ok(d.counts.trees>1000);assert.ok(d.counts.lamps>10);
assert.ok(d.counts.columns>=30&&d.counts.columns<=44,'ENEA gives 44 columns: '+d.counts.columns);
const [L,R]=bridgeEdges(data);
assert.ok(L[0][0]>L.at(-1)[0]&&R[0][0]>R.at(-1)[0],'both edges run from the Civita end');
const width=Math.hypot(L[0][0]-R[0][0],L[0][1]-R[0][1]);assert.ok(width>1.5&&width<6,'deck width '+width);
assert.ok(L[0][2]>L.at(-1)[2],'the deck climbs toward Civita');
for(const e of [L,R]){const p=e[10];assert.ok(heightAt(p[0],p[1])<p[2]-1,'ground is below the deck at mid-span');}
const w=wallProfile([0,0,null],heightAt,'boundary');assert.ok(w.top>w.bottom);
d.layer.traverse(o=>{if(o.geometry?.attributes?.position)for(const v of o.geometry.attributes.position.array)assert.ok(Number.isFinite(v),o.name);});
console.log('CIVITA-DETAILS-OK',JSON.stringify(d.counts));

// MAYOR-098: actual solid bridge rail and terminal-post geometry.
const rail=d.layer.getObjectByName('civita-bridge-railings'),posts=d.layer.getObjectByName('civita-bridge-railing-posts');
assert.equal(rail.geometry.attributes.position.count,2*84*2*36);
assert.equal(posts.geometry.attributes.position.count,2*43*36);
const pa=posts.geometry.attributes.position;
for(const [side,edge] of [L,R].entries())for(const [j,p] of [edge[0],edge.at(-1)].entries()){
 const start=(side*43+j*42)*36,bb=new THREE.Box3();
 for(let i=start;i<start+36;i++)bb.expandByPoint(new THREE.Vector3().fromBufferAttribute(pa,i));
 assert.ok(bb.min.x<p[0]&&bb.max.x>p[0]&&bb.min.z<p[1]&&bb.max.z>p[1]);
 assert.ok(bb.min.y<p[2]&&Math.abs(bb.max.y-p[2]-1.1)<1e-4);
}
// Local lamp arm intersects the bulb, rather than hovering above it.
const bulbs=d.layer.getObjectByName('civita-lane-lanterns'),arms=d.layer.getObjectByName('civita-lane-lantern-posts');
const mat=new THREE.Matrix4(),bb=new THREE.Box3(),ab=new THREE.Box3();
bulbs.geometry.computeBoundingBox();arms.geometry.computeBoundingBox();
for(let i=0;i<bulbs.count;i++){bulbs.getMatrixAt(i,mat);bb.copy(bulbs.geometry.boundingBox).applyMatrix4(mat);arms.getMatrixAt(i,mat);ab.copy(arms.geometry.boundingBox).applyMatrix4(mat);assert.ok(bb.intersectsBox(ab),'lamp contact '+i);}
console.log('CIVITA-BRIDGE-SOLID-RAILS-AND-LAMPS-OK',posts.geometry.attributes.position.count/36,bulbs.count);

// MAYOR-187: actual pointed header spans the gate depth, not a front-only trim.
{
const gate=d.layer.getObjectByName('civita-porta-santa-maria'),passage=walks.passages[0];
assert.equal(gate.userData.openPassage,true);
assert.equal(gate.userData.passageCrownM,passage.arch_top_above_ground_m);
const header=gate.getObjectByName('gate-arched-header'),piers=gate.children.filter(o=>o.name==='gate-side-pier');
assert.ok(header);assert.equal(piers.length,2);
gate.updateWorldMatrix(true,true);
const ray=(x,y)=>new THREE.Raycaster(gate.localToWorld(new THREE.Vector3(x,y,4)),new THREE.Vector3(0,0,-1).transformDirection(gate.matrixWorld)).intersectObject(header,false).length;
const w=passage.width_m/2,crown=passage.arch_top_above_ground_m,spring=crown-w;
assert.equal(ray(0,crown-.08),0,'crown open');
assert.equal(ray(w*.9,spring-.08),0,'jamb opening clear');
assert.ok(ray(w*.9,spring+w*.65)>0,'pointed shoulder is solid through the depth');
assert.ok(ray(0,crown+.15)>0,'above crown is masonry');
assert.equal(gate.userData.archProfile,'ogival-interpretive');
assert.ok(gate.getObjectByName('gate-ogival-frame'));
// MAYOR-188: named, bounded facade studies must never obstruct the existing passage.
const arc=gate.getObjectByName('gate-upper-arcade-study'),win=gate.getObjectByName('gate-central-window-study'),eave=gate.getObjectByName('gate-terracotta-eave-study');
assert.ok(arc&&win&&eave);
assert.equal(arc.children.filter(o=>o.name==='gate-arcade-inset').length,3);
assert.equal(arc.children.filter(o=>o.name==='gate-arcade-pier').length,4);
assert.equal(eave.children.filter(o=>o.name==='gate-eave-tile').length,24);
assert.equal(win.position.x,0);
const reliefs=gate.children.filter(o=>o.name==='gate-lion-relief-study');
assert.equal(reliefs.length,2);
for(const r of reliefs){
 assert.ok(Math.abs(r.position.x)-.46>w,'relief stays outside usable opening');
 assert.ok(r.children.length>=9);
 assert.ok(r.children.every(o=>o.geometry&&o.geometry.attributes.position.count>0));
}
assert.ok(Math.abs(reliefs[0].position.x+reliefs[1].position.x)<1e-8);
console.log('CIVITA-GATE-FACADE-STUDIES-OK',3,4,2,24);

assert.ok(ray(w*.5,crown-w*.20)>0,'ogival shoulder differs from prior round opening');
assert.equal(ray(w*.5,crown-w*.40),0,'usable mid-width opening remains clear');
header.geometry.computeBoundingBox();assert.ok(Math.abs(header.geometry.boundingBox.max.z-header.geometry.boundingBox.min.z-3.2)<1e-6);
for(const pier of piers){
 assert.equal(pier.userData.terrainSamplesFinite,true);
 pier.geometry.computeBoundingBox();const bb=pier.geometry.boundingBox;
 for(let i=0;i<=8;i++)for(let j=0;j<=16;j++){
  const point=pier.localToWorld(new THREE.Vector3(bb.min.x+(bb.max.x-bb.min.x)*i/8,bb.min.y,bb.min.z+(bb.max.z-bb.min.z)*j/16));
  assert.ok(point.y<=heightAt(point.x,point.z)+1e-5,'gate pier reaches sampled terrain');
 }
}
console.log('CIVITA-GATE-ARCH-AND-PIERS-OK',piers.length,gate.userData.pierGroundSamples);

}

 // MAYOR-100: shared offsets and end-face winding.
 {
 const half=.25, close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9);
 for(let i=0;i<360;i++){
  const angle=i*Math.PI/180, v=[Math.cos(angle),Math.sin(angle)],next=[-v[1],v[0]];
  const o=wallOffset(v,next,half);
  close(o[0]*(-v[1])+o[1]*v[0],half);
  close(o[0]*(-next[1])+o[1]*next[0],half);
  assert.ok(Math.hypot(...wallOffset(v,[-v[0],-v[1]],half))<=2*half+1e-9);
 }
 const straight=wallOffset(null,[1,0],half);close(straight[0],0);close(straight[1],half);
 console.log('CIVITA-WALL-MITER-OK',360);
 }

// MAYOR-101: end closures on actual surveyed deck mesh, with outward normals.
{
 const g=d.layer.getObjectByName('civita-bridge-beams').geometry;
 const pos=g.attributes.position,norm=g.attributes.normal;
 assert.equal(pos.count,84*3*6+12);
 for(const [k,idx,adj] of [[0,0,1],[1,-1,-2]]){
  const a=L.at(idx),b=R.at(idx),u=L.at(adj),v=R.at(adj);
  const x=a[0]+b[0]-u[0]-v[0],z=a[1]+b[1]-u[1]-v[1];
  const offset=pos.count-12+k*6;
  const vertices=[];
  for(let i=offset;i<offset+6;i++){
   const p=new THREE.Vector3().fromBufferAttribute(pos,i);
   assert.ok([a,b].some(q=>Math.hypot(p.x-q[0],p.z-q[1])<1e-4&&(Math.abs(p.y-q[2])<1e-4||Math.abs(p.y-q[2]+.8)<1e-4)));
   vertices.push(p);
   assert.ok(norm.getX(i)*x+norm.getZ(i)*z>0,'end normal outward');
  }
  assert.ok(new Set(vertices.map(p=>p.toArray().join(','))).size===4,'four end corners');
 }
 console.log('CIVITA-BRIDGE-ENDCAPS-OK',2);
}

 // MAYOR-102: normals must follow the actual triangles of the surveyed deck, not a fourth corner.
 {
 const g=d.layer.getObjectByName('civita-bridge-deck').geometry;
 const p=g.attributes.position,n=g.attributes.normal;
 let checked=0;
 for(let i=0;i<p.count;i+=3){
  const a=new THREE.Vector3().fromBufferAttribute(p,i),b=new THREE.Vector3().fromBufferAttribute(p,i+1),c=new THREE.Vector3().fromBufferAttribute(p,i+2);
  const face=b.sub(a).cross(c.sub(a));
  if(face.length()<1e-8)continue;
  face.normalize();
  for(let k=0;k<3;k++)assert.ok(face.dot(new THREE.Vector3().fromBufferAttribute(n,i+k))>.99999,'deck triangle normal '+i);
  checked++;
 }
 assert.equal(checked,168);
 console.log('CIVITA-DECK-TRIANGLE-NORMALS-OK',checked);
 }

 // MAYOR-105: level stone support on the actual visible mesh, not the door sill.
 {
 const pots=d.layer.getObjectByName('civita-door-planters'),bases=d.layer.getObjectByName('civita-door-planter-plinths');
 assert.ok(pots.count>0&&pots.count===bases.count);
 assert.equal(doorPlanterSupport(()=>NaN,0,0),null);
 assert.equal(doorPlanterSupport(x=>2*x,0,0),null);
 const m=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
 for(let i=0;i<bases.count;i++){
  bases.getMatrixAt(i,m);m.decompose(p,q,s);
  const g=doorPlanterSupport(surfaceHeightAt,p.x,p.z);
  assert.ok(g&&Math.abs(p.y-s.y/2-g.bottom)<1e-4&&Math.abs(p.y+s.y/2-g.top)<1e-4);
  const top=p.y+s.y/2;
  pots.getMatrixAt(i,m);m.decompose(p,q,s);
  assert.ok(Math.abs(p.y-.21-top+.002)<1e-4);
 }
 console.log('CIVITA-DOOR-PLANTER-SURFACE-OK',pots.count,d.counts.plantersOmitted);
 }

// MAYOR-107: retain source wall tops while extending support to the rendered surface.
{
 const a=wallGroundNode(0,0,0,.2,-1,(x,z)=>z<0?-2:1);
 assert.ok(Math.abs(a.bottom+2.15)<1e-9);assert.equal(a.missing,0);
 const b=wallGroundNode(0,0,0,.2,-1,(x,z)=>z<0?NaN:1);
 assert.equal(b.bottom,-1);assert.equal(b.missing,1);
 const mesh=d.layer.getObjectByName('civita-survey-walls'),stats=mesh.userData.support;
 assert.ok(stats.nodes>stats.spans&&stats.spans>0&&stats.lowered>0);
 const pos=mesh.geometry.attributes.position;let checked=0;
 // First triangle of each vertical face has two bottom vertices; identify these from equal XZ of top/bottom across the quad.
 for(let j=0;j<pos.count;j+=6){
  if(Math.hypot(pos.getX(j+2)-pos.getX(j+1),pos.getZ(j+2)-pos.getZ(j+1))>1e-5||pos.getY(j+2)<=pos.getY(j+1))continue;
  for(const k of [j,j+1]){const h=surfaceHeightAt(pos.getX(k),pos.getZ(k));if(Number.isFinite(h)){assert.ok(pos.getY(k)<=h+.002,'wall support above rendered surface');checked++;}}
 }
 assert.ok(checked>0);
 console.log('CIVITA-WALL-RENDERED-SUPPORT-OK',JSON.stringify(stats),checked);
}

 // MAYOR-118: cage is supported in each rotated fixture's own coordinate frame.
 {
 const cage=d.layer.getObjectByName('civita-lane-lantern-frames');
 assert.equal(cage.count,bulbs.count*6);
 const bp=new THREE.Vector3(),bq=new THREE.Quaternion(),bs=new THREE.Vector3(),lp=new THREE.Vector3(),lq=new THREE.Quaternion(),ls=new THREE.Vector3(),inv=new THREE.Quaternion();
 for(let i=0;i<bulbs.count;i++){
  bulbs.getMatrixAt(i,mat);mat.decompose(bp,bq,bs);
  arms.getMatrixAt(i,mat);mat.decompose(lp,lq,ls);inv.copy(lq).invert();
  const armLocal=lp.clone().sub(bp).applyQuaternion(inv);
  const caps=[],postsLocal=[];
  for(let j=0;j<6;j++){
   cage.getMatrixAt(i*6+j,mat);mat.decompose(lp,lq,ls);
   const center=lp.clone().sub(bp).applyQuaternion(inv);
   const localBox=new THREE.Box3(center.clone().addScaledVector(ls,-.5),center.clone().addScaledVector(ls,.5));
   (j%3===0?caps:postsLocal).push(localBox);
  }
  assert.equal(caps.length,2);assert.equal(postsLocal.length,4);
  for(const post of postsLocal)for(const cap of caps){
   assert.ok(post.intersectsBox(cap),'cage post has both cap contacts');
  }
  const armBox=new THREE.Box3(armLocal.clone().sub(new THREE.Vector3(.025,.025,.25)),armLocal.clone().add(new THREE.Vector3(.025,.025,.25)));
  assert.ok(caps[1].intersectsBox(armBox),'upper cap reaches supporting arm');
 }
 console.log('CIVITA-LANE-LANTERN-CAGES-OK',bulbs.count,cage.count);
 }

// MAYOR-123: active measured bridge caps, not the hidden OSM fallback.
{
 const caps=d.layer.children.filter(o=>o.name.startsWith('civita-bridge-pier-cap-'));
 const columns=d.layer.getObjectByName('civita-bridge-columns'),under=d.layer.getObjectByName('civita-bridge-beams'),deck=d.layer.getObjectByName('civita-bridge-deck');
 assert.equal(caps.length,13);
 d.layer.updateMatrixWorld(true);
 let connected=0;
 const m=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
 for(const cap of caps){
  const {pier,columnStart,columnCount,shortDepthAssumed}=cap.userData;
  assert.equal(cap.geometry.parameters.width,2.8);
  assert.equal(cap.geometry.parameters.depth,pier<=9?3.25:1);
  assert.equal(shortDepthAssumed,pier>9);
  assert.equal(columnCount,pier<=9?4:2);
  const ray=new THREE.Raycaster(new THREE.Vector3(cap.position.x,cap.position.y+2,cap.position.z),new THREE.Vector3(0,-1,0));
  const dh=ray.intersectObject(deck,false)[0],uh=ray.intersectObject(under,false)[0];
  const top=cap.position.y+.325;
  assert.ok(dh&&uh&&top<uh.point.y&&top<dh.point.y-.5,'flat cap below deck '+pier);
  let finite=0,missing=0;
  for(let u=0;u<=8;u++)for(let v=0;v<=8;v++){
   const point=cap.localToWorld(new THREE.Vector3((u/8-.5)*2.8,.325,(v/8-.5)*cap.geometry.parameters.depth));
   const hit=new THREE.Raycaster(point.clone().add(new THREE.Vector3(0,3,0)),new THREE.Vector3(0,-1,0)).intersectObject(under,false)[0];
   if(hit){finite++;assert.ok(hit.point.y>=top+.014,'sampled cap clearance '+pier);}else missing++;
  }
  assert.equal(finite,cap.userData.undersideSamples);assert.equal(missing,cap.userData.undersideMissing);
  const seats=d.layer.children.filter(o=>o.name==='civita-bridge-bearing-seat-'+pier);
  assert.equal(seats.length,2);
  for(const seat of seats){
   assert.equal(seat.userData.interpretive,true);
   const a=seat.geometry.attributes.position;let high=0,low=0;
   for(let j=0;j<a.count;j++){
    const p=new THREE.Vector3().fromBufferAttribute(a,j);
    if(Math.abs(p.y-(top-.01))<1e-4){low++;continue;}
    const hit=new THREE.Raycaster(p.clone().add(new THREE.Vector3(0,2,0)),new THREE.Vector3(0,-1,0)).intersectObject(under,false)[0];
    assert.ok(hit&&Math.abs(p.y-hit.point.y-.01)<1e-4,'seat corner meets underside '+pier);high++;
   }
   assert.ok(high>0&&low>0);
  }
  for(let i=columnStart;i<columnStart+columnCount;i++){
   columns.getMatrixAt(i,m);m.decompose(p,q,s);
   const local=cap.worldToLocal(p.clone());
   assert.ok(Math.abs(local.x)+.25<1.4&&Math.abs(local.z)+.25<cap.geometry.parameters.depth/2);
   assert.ok(Math.abs(p.y+s.y/2-(cap.position.y-.325)-.02)<1e-4);
   connected++;
  }
 }
 assert.equal(connected,columns.count);
 console.log('CIVITA-MEASURED-PIER-CAPS-OK',caps.length,connected,caps.map(c=>c.userData.columnCount));
}

console.log('CIVITA-BRIDGE-BEARING-SEATS-OK',d.layer.children.filter(o=>o.name.startsWith('civita-bridge-bearing-seat-')).length);

// MAYOR-125: independent triangle-interior samples, not only corner contact.
{
 const under=d.layer.getObjectByName('civita-bridge-beams');
 const seats=d.layer.children.filter(o=>o.name.startsWith('civita-bridge-bearing-seat-'));
 let total=0,maxGap=0,maxOverlap=0;
 for(const seat of seats){
  const p=seat.geometry.attributes.position,cap=d.layer.getObjectByName('civita-bridge-pier-cap-'+seat.userData.pier);
  for(let i=0;i<p.count;i+=3){
   const a=new THREE.Vector3().fromBufferAttribute(p,i),b=new THREE.Vector3().fromBufferAttribute(p,i+1),c=new THREE.Vector3().fromBufferAttribute(p,i+2);
   if(Math.min(a.y,b.y,c.y)<=cap.position.y+.325)continue;
   for(const [u,v] of [[1/3,1/3],[.2,.2],[.6,.2],[.2,.6]]){
    const q=a.clone().multiplyScalar(1-u-v).addScaledVector(b,u).addScaledVector(c,v);
    const hit=new THREE.Raycaster(q.clone().add(new THREE.Vector3(0,2,0)),new THREE.Vector3(0,-1,0)).intersectObject(under,false)[0];
    assert.ok(hit,'interior sample has deck coverage');
    const overlap=q.y-hit.point.y;maxGap=Math.max(maxGap,-overlap);maxOverlap=Math.max(maxOverlap,overlap);
    assert.ok(overlap>=-.002&&overlap<=.035,'bearing face contact '+seat.name+' '+overlap);total++;
   }
  }
 }
 assert.equal(total,26*4*4*2*4);
 console.log('CIVITA-BEARING-FACE-SAMPLES-OK',total,maxGap,maxOverlap);
}

// MAYOR-131: actual open-bottom portal contour; no touching-hole triangulation.
{
 const g=new THREE.Group(),mat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
 for(const pointed of [false,true]){
  const f=arch(THREE,g,mat,null,1.8,3,0,0,0,pointed);g.updateMatrixWorld(true);
  const hit=(x,y)=>new THREE.Raycaster(new THREE.Vector3(x,y,1),new THREE.Vector3(0,0,-1)).intersectObject(f,false).length>0;
  for(const y of [.01,.15,.6,1.2]){
   assert.ok(hit(-1.05,y)&&hit(1.05,y),'portal jambs reach bottom');
   for(const x of [-.8,0,.8])assert.ok(!hit(x,y),'open portal clear');
  }
  assert.ok(hit(0,3.15),'crown solid');assert.ok(!hit(0,2.9),'crown opening clear');
  assert.ok(f.geometry.attributes.position.count>0);
 }
 console.log('CIVITA-LANDMARK-PORTAL-CONTOUR-OK');
}

// MAYOR-132: the installed San Donato stair has backing, not four unsupported slabs.
{
 const church=d.layer.getObjectByName('civita-san-donato-existing-steps');
 const steps=church.children.filter(o=>o.name==='san-donato-entrance-step');
 assert.equal(steps.length,4);
 for(let s=0;s<4;s++){
  const step=steps[s],h=step.geometry.parameters.height;
  assert.equal(step.userData.interpretive,true);
  const support=step.userData.terrainBacking;
  const nominal=.175+s*.17,initial=stairTerrainBacking(church,step.geometry.parameters.width,.5,step.position.z,nominal,surfaceHeightAt);
  const top=s===0?firstStairTop(initial):nominal;
  assert.deepEqual(support,stairTerrainBacking(church,step.geometry.parameters.width,.5,step.position.z,top,surfaceHeightAt));
  assert.equal(step.userData.nominalTop,nominal);
  assert.ok(Math.abs(step.userData.terrainTopAdjustment-(top-nominal))<1e-8);
  if(s===0){assert.equal(initial.occluded,2);assert.equal(support.occluded,0);assert.ok(Math.abs(top-support.max-.005)<1e-8);}
  assert.ok(Math.abs(step.position.y-h/2-support.bottom)<1e-8,'sampled local base');
  if(support.complete)assert.ok(support.bottom<=support.min-.005+1e-8,'sampled contact');
  assert.ok(Math.abs(step.position.y+h/2-top)<1e-8,'bounded first-tread clearance; others unchanged');
  assert.ok(Math.abs(step.position.z-(1.9-s*.46))<1e-8);
  assert.equal(step.geometry.parameters.depth,.5);
  if(s)assert.ok(Math.abs(steps[s-1].geometry.parameters.width-step.geometry.parameters.width-.3)<1e-8);
 }
 console.log('CIVITA-SAN-DONATO-STAIR-BACKING-OK',steps.length);
}

// MAYOR-133: rotated footprint, missing and occluded terrain.
{
 const frame={position:{x:10,y:3,z:20},rotation:{y:Math.PI/2}};
 const a=stairTerrainBacking(frame,2,.5,1,.175,(x,z)=>3-.2+(x-10)*.1);
 assert.ok(a.complete&&a.count===66);assert.ok(Math.abs(a.bottom+.13)<1e-8);
 const b=stairTerrainBacking(frame,2,.5,1,.175,()=>NaN);
 assert.equal(b.complete,false);assert.equal(b.bottom,.005);assert.equal(b.missing,b.count);assert.equal(b.min,null);
 const c=stairTerrainBacking(frame,2,.5,1,.175,()=>4);
 assert.equal(c.occluded,c.count);assert.equal(c.bottom,.005);
 console.log('CIVITA-SAN-DONATO-TERRAIN-BACKING-OK');
}

// MAYOR-134: incomplete/high terrain never drives speculative tread changes.
assert.equal(firstStairTop({complete:false,max:.181}),.175);
assert.equal(firstStairTop({complete:true,max:null}),.175);
assert.equal(firstStairTop({complete:true,max:.2}),.175);
assert.ok(Math.abs(firstStairTop({complete:true,max:.181})-.186)<1e-8);
console.log('CIVITA-SAN-DONATO-FIRST-TREAD-CLEARANCE-OK');

// MAYOR-135: a ridge or missing height on the inner ring must not be skipped.
{
 let n=0;assert.deepEqual(doorPlanterSupport(()=>{n++;return 0;},0,0),{bottom:-.04,top:.012});assert.equal(n,33);
 const inner=(x,z)=>Math.hypot(x-.12,z)<.005;
 assert.ok(Math.abs(doorPlanterSupport((x,z)=>inner(x,z)?.2:0,0,0).top-.212)<1e-9);
 assert.equal(doorPlanterSupport((x,z)=>inner(x,z)?NaN:0,0,0),null);
 assert.equal(doorPlanterSupport((x,z)=>inner(x,z)?.5:0,0,0),null);
 assert.equal(doorPlanterSupport(()=>0,0,0,0),null);
 console.log('CIVITA-PLANTER-INNER-RING-OK',33);
}

 // MAYOR-145: all three facade source volumes, 3D geometry, and route clearance.
 {
 const p=planSanDonatoFront(data),g=d.layer.getObjectByName('civita-san-donato-facade');
 assert.ok(p&&g&&p.width>18&&p.width<19&&p.centralWidth>8&&p.centralWidth<9);
 assert.equal(p.sourceVolumes.length,3);assert.ok(p.maxDeviation<.25);
 assert.equal(g.userData.heightMeasured,false);assert.equal(g.userData.surveyShellUnchanged,true);
 for(const [name,count] of [['san-donato-portal-frame',3],['san-donato-side-oculus',2],['san-donato-curved-shoulder',2],['san-donato-lower-pilaster',4],['san-donato-upper-pilaster',2],['san-donato-upper-window',1]])assert.equal(g.children.filter(o=>o.name===name).length,count,name);
 assert.equal(g.getObjectByName('san-donato-lower-front').geometry.parameters.width,p.width);
 assert.ok(g.children.filter(o=>o.name==='san-donato-side-oculus').every(o=>o.position.y+.75<p.lower));
 assert.equal(planSanDonatoFront({volumes:data.volumes.filter(v=>v.id!==p.sourceVolumes[0])}),null);
 let min=Infinity,n=0;const {wall}=p,mx=(wall.a[0]+wall.b[0])/2,mz=(wall.a[1]+wall.b[1])/2;
 for(const r of walks.routes)for(let i=1;i<r.points.length;i++){
  const a=r.points[i-1],b=r.points[i],steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.1));
  for(let j=0;j<=steps;j++){
   const x=a[0]+(b[0]-a[0])*j/steps-mx,z=a[1]+(b[1]-a[1])*j/steps-mz,u=x*wall.oz-z*wall.ox,v=x*wall.ox+z*wall.oz;
   if(u>=p.left-.05&&u<=p.right+.05&&v>=0){min=Math.min(min,v);n++;}
  }
 }
 assert.ok(n>0&&min>=p.maxFacadeProjection+.35,'front clearance '+min);
 console.log('CIVITA-SAN-DONATO-THREE-VOLUME-FRONT-OK',JSON.stringify({width:p.width,centralWidth:p.centralWidth,maxDeviation:p.maxDeviation,minRouteCenterline:min,samples:n}));
 }

 // MAYOR-146: actual surveyed tower, four elevations but only one clock.
 {
 const p=planBellTower(data),g=d.layer.getObjectByName('civita-san-donato-bell-tower');
 assert.ok(p&&g);assert.equal(p.sourceVolume,'VT334_0000034072-003');assert.equal(p.walls.length,4);
 assert.equal(p.clockEdge,2);assert.equal(g.userData.surveyShellUnchanged,true);assert.equal(g.userData.clockIsDecorative,true);
 assert.equal(planBellTower({volumes:[]}),null);
 const counts={};g.traverse(o=>{counts[o.name]=(counts[o.name]||0)+1;assert.ok(o.position.toArray().every(Number.isFinite));});
 for(const [name,count] of [['civita-bell-chamber',4],['bell-tower-upper-arch',4],['bell-tower-lower-slit',4],['bell-tower-eave-cornice',4],['bell-tower-clock-square',1],['bell-tower-clock-hand',2],['bell-tower-clock-marker',12]])assert.equal(counts[name],count,name);
 assert.equal(g.children.filter(o=>o.getObjectByName('bell-tower-clock-square')).length,1);
 const church=d.layer.getObjectByName('civita-san-donato-facade');
 for(const [name,count] of [['san-donato-door-leaf-panel',12],['san-donato-door-leaf-join',3],['san-donato-oculus-tracery',12],['san-donato-upper-window-pediment',2]])assert.equal(church.children.filter(o=>o.name===name).length,count,name);
 for(const o of church.children.filter(o=>/door-leaf|oculus-tracery|window-pediment|portal-cap|window-crown|window-sill/.test(o.name))){
   o.geometry.computeBoundingBox();assert.ok(o.position.z+o.geometry.boundingBox.max.z<=.80,'within existing facade envelope: '+o.name);
 }
 console.log('CIVITA-PIAZZA-LANDMARK-DETAIL-OK',JSON.stringify({tower:p.sourceVolume,clockEdge:p.clockEdge,majorFaces:p.walls.length,ornamentMeshes:29}));
 }

// MAYOR-162: actual installed profile geometry stays within the previously
// route-checked .80m frontage envelope; source description is not a survey.
{
 const g=d.layer.getObjectByName('civita-san-donato-facade');
 assert.equal(g.userData.ornamentStudy.interpretive,true);
 const counts=[['san-donato-profile-course',4],['san-donato-shoulder-volute',2],['san-donato-broken-portal-crown',2]];
 for(const [name,n] of counts){
  const items=g.children.filter(o=>o.name===name);assert.equal(items.length,n);
  for(const o of items){
   o.geometry.computeBoundingBox();
   assert.ok(o.geometry.attributes.position.count>0);
   assert.ok(o.position.z+o.geometry.boundingBox.max.z<=.8+1e-6,name+' stays inside checked projection');
   assert.ok(o.geometry.attributes.position.array.every(Number.isFinite));
  }
 }
 console.log('CIVITA-SAN-DONATO-ORNAMENT-STUDY-OK',8);
}

// MAYOR-164: original canopy surface, same instance population and topology.
{
 const {treeCanopyGeometry}=await import('../web/civita-details.js');
 const g=treeCanopyGeometry(THREE),base=new THREE.IcosahedronGeometry(1,1),p=g.attributes.position,n=g.attributes.normal;
 assert.equal(p.count,base.attributes.position.count);assert.equal(n.count,p.count);
 let min=Infinity,max=0;
 for(let i=0;i<p.count;i++){const r=new THREE.Vector3().fromBufferAttribute(p,i).length(),v=new THREE.Vector3().fromBufferAttribute(n,i);min=Math.min(min,r);max=Math.max(max,r);assert.ok(r<=1.001,'preserve original crown envelope');assert.ok(Math.abs(v.length()-1)<1e-5);}
 assert.ok(min>=.659&&max-min>.15,'connected lobes preserve directional surface variation');
 assert.equal(g.userData.crownLobes,4);assert.equal(g.userData.interpretive,true);
 assert.ok(g.boundingBox.min.x<-.6&&g.boundingBox.max.x>.6&&g.boundingBox.max.y>.65&&g.boundingBox.min.z<-.4&&g.boundingBox.max.z>.6,'broad three-dimensional lobe distribution');
 const colors=g.attributes.color;assert.equal(colors.count,p.count);assert.ok(colors.array.every(v=>Number.isFinite(v)&&v>=.5&&v<=1));
 assert.ok(Math.max(...colors.array)-Math.min(...colors.array)>.15,'foliage has internal colour variation');
 for(const name of ['civita-tree-crowns','civita-tree-side-crowns'])for(const m of d.layer.getObjectByName(name).children)assert.equal(m.material.vertexColors,true);
 for(const name of ['civita-tree-crowns','civita-tree-side-crowns']){const group=d.layer.getObjectByName(name);assert.equal(group.userData.instanceCount,d.counts.trees);assert.equal(group.children.reduce((s,m)=>s+m.count,0),d.counts.trees);for(const m of group.children){assert.equal(m.geometry.index?.count??m.geometry.attributes.position.count,p.count*(m.userData.cellBand==='near'?16:m.userData.crownReliefLevel===1?4:1));assert.equal(m.material.flatShading,false);assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));}}
 // MAYOR-235: weld positions for a closed single-shell topology check.
 const points=new Map(),edges=new Map(),adj=new Map();
 const id=i=>{const v=new THREE.Vector3().fromBufferAttribute(p,i),k=v.toArray().map(x=>Math.round(x*100000)).join(',');if(!points.has(k))points.set(k,points.size);return points.get(k);};
 for(let i=0;i<p.count;i+=3){const ids=[id(i),id(i+1),id(i+2)];assert.equal(new Set(ids).size,3);for(let j=0;j<3;j++){const a=ids[j],b=ids[(j+1)%3],k=[a,b].sort((a,b)=>a-b).join(',');edges.set(k,(edges.get(k)||0)+1);if(!adj.has(a))adj.set(a,[]);if(!adj.has(b))adj.set(b,[]);adj.get(a).push(b);adj.get(b).push(a);}}
 assert.ok([...edges.values()].every(v=>v===2),'closed crown, no holes or lobe seams');
 const seen=new Set([0]),queue=[0];while(queue.length){for(const k of adj.get(queue.pop())||[])if(!seen.has(k)){seen.add(k);queue.push(k);}}
 assert.equal(seen.size,points.size,'one connected crown');assert.equal(points.size-edges.size+p.count/3,2);assert.equal(g.userData.connectedCrown,true);
 assert.ok(p.array.every(Number.isFinite)&&n.array.every(Number.isFinite));
 const colors235=g.attributes.color;assert.equal(colors235.count,p.count);assert.ok(colors235.array.every(v=>Number.isFinite(v)&&v>=.5&&v<=1));
 assert.ok(Math.max(...colors235.array)-Math.min(...colors235.array)>.15);
 for(const name of ['civita-tree-crowns','civita-tree-side-crowns'])for(const m of d.layer.getObjectByName(name).children)assert.equal(m.material.vertexColors,true);
 console.log('CIVITA-TREE-CANOPY-STUDY-OK',{trees:d.counts.trees,min,max,trianglesPerCrown:p.count/3});
}

// MAYOR-173: independent original relief, no measured iconography claim.
{
 const g=d.layer.getObjectByName('civita-san-donato-facade'),r=g.getObjectByName('san-donato-ceramic-group-study');
 assert.ok(r&&r.userData.interpretive&&!r.userData.measured);assert.equal(r.children.length,3);
 assert.equal(r.children.filter(o=>o.name==='san-donato-central-devotional-study').length,1);
 for(const figure of r.children){assert.ok(figure.position.toArray().every(Number.isFinite));figure.traverse(m=>{if(!m.isMesh)return;m.geometry.computeBoundingBox();assert.ok(figure.position.z+m.position.z+m.geometry.boundingBox.max.z*m.scale.z<=.8);assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));});}
 console.log('CIVITA-SAN-DONATO-CERAMIC-STUDY-OK',r.children.length);
}

// MAYOR-177: original material function is deterministic, bounded and installed
// on the full church frontage without changing geometry or protected room.
{
 const {sanDonatoFinishTone}=await import('../web/civita-details.js');
 for(const kind of ['plaster','stone']){
  const samples=[];for(let i=0;i<=32;i++)for(let j=0;j<=32;j++){const t=sanDonatoFinishTone(i/32,j/32,kind);assert.ok(Number.isFinite(t)&&t>=.71&&t<=1.07);assert.equal(t,sanDonatoFinishTone(i/32,j/32,kind));samples.push(t);}
  assert.ok(Math.max(...samples)-Math.min(...samples)>.10);
 }
 const church=d.layer.getObjectByName('civita-san-donato-facade');
 for(const name of ['san-donato-lower-front','san-donato-central-upper','san-donato-stone-dado']){
  const m=church.getObjectByName(name);assert.ok(m?.material?.userData?.originalProceduralFinish);assert.ok(m.material.userData.interpretive);
 }
 console.log('CIVITA-SAN-DONATO-ORIGINAL-FINISH-OK');
}

// MAYOR-205: every rendered trunk is rooted on the actual surface at its existing horizontal position.
{
 const {treeRenderBase,treeRootSupport}=await import('../web/civita-details.js');
 assert.equal(treeRootSupport(0,0,0,.25,()=>0).depth,.08);
 assert.ok(Math.abs(treeRootSupport(0,0,0,.25,x=>2*x).depth-.54)<1e-9);
 assert.equal(treeRootSupport(0,0,0,.25,x=>20*x).status,'capped');
 assert.equal(treeRootSupport(0,0,0,.25,x=>x<0?NaN:0).status,'unavailable');
 assert.equal(treeRenderBase(1,2,3,()=>4),4);
 assert.equal(treeRenderBase(1,2,3,()=>NaN),3);
 const group=d.layer.getObjectByName('civita-tree-trunks'),positions=new Map();
 for(const [x,z,y] of [...data.trees_measured,...data.trees_scattered])positions.set(x.toFixed(2)+','+z.toFixed(2),[x,z,y]);
 const matrix=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();let roots=0,extended=0,capped=0,unavailable=0,baseline=0;
 group.traverse(o=>{if(!o.isInstancedMesh)return;for(let i=0;i<o.count;i++){
  o.getMatrixAt(i,matrix);matrix.decompose(p,q,s);
  const key=p.x.toFixed(2)+','+p.z.toFixed(2),row=positions.get(key);
  assert.ok(row,'trunk retains source root XZ');
  const ground=treeRenderBase(...row,surfaceHeightAt);
  const support=treeRootSupport(row[0],row[1],ground,.2*s.x,surfaceHeightAt);
  const bottom=p.y-s.y/2;
  assert.ok(Math.abs(bottom-ground+support.depth)<.035,'trunk root matches sampled footprint');
  if(support.status==='unavailable')unavailable++;
  else if(support.status==='capped')capped++;
  else if(support.status==='extended')extended++;
  else baseline++;
  if(support.requiredDepth!==null&&support.status!=='capped'){
   assert.ok(bottom<=ground-support.requiredDepth+.035,'sampled downhill ground support');
   roots++;
  }
 }});
 assert.ok(roots>1000,'actual rendered source trees checked');
 const stats=d.counts.treeRootSupport;
 assert.equal(stats.baseline+stats.extended+stats.capped+stats.unavailable,d.counts.trees);
 assert.ok(stats.extended>1000&&stats.measuredExtended>0&&stats.nearExtended>0);
 assert.ok(stats.over25cm>0&&stats.maxDepthM<=1.5);
 assert.ok(Math.abs(stats.extended-extended)<=2&&stats.capped===capped&&stats.unavailable===unavailable);
 console.log('CIVITA-TREE-ROOTS-OK',roots);
 console.log('CIVITA-SLOPE-ROOT-SUPPORT-OK',JSON.stringify(stats));
}

// MAYOR-208: source points and instance budget stay fixed; woodland crown profile is interpretive.
{
 const {treeCanopyProfile}=await import('../web/civita-details.js');
 const legacy=treeCanopyProfile({measured:true,village:false,cypress:false,h:6,r:3});
 const woods=treeCanopyProfile({measured:false,village:false,cypress:false,h:6,r:3});
 const town=treeCanopyProfile({measured:false,village:true,cypress:false,h:6,r:3});
 assert.deepEqual(town,legacy);assert.equal(woods.woodland,true);
 assert.ok(woods.mainY<legacy.mainY&&woods.mainHeight>legacy.mainHeight);
 assert.ok(woods.mainY+woods.mainHeight<=legacy.mainY+legacy.mainHeight+1e-8);
 assert.ok(woods.sideOffset+woods.sideRadius<=legacy.sideOffset+legacy.sideRadius+1e-8);
 assert.ok(woods.mainY-woods.mainHeight>=0&&woods.sideY-woods.sideHeight>=0);
 const sample=data.trees_scattered.find(([x,z])=>!(x>-135&&x<175&&z>-115&&z<75));
 assert.ok(sample);
 const findInstance=name=>{
  const group=d.layer.getObjectByName(name),m=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();let hit;
  group.traverse(o=>{if(!o.isInstancedMesh||hit)return;for(let i=0;i<o.count;i++){o.getMatrixAt(i,m);m.decompose(p,q,s);if(Math.abs(p.x-sample[0])<.003&&Math.abs(p.z-sample[1])<.003){hit={p:p.clone(),s:s.clone()};break;}}});
  assert.ok(hit,name);return hit;
 };
 const trunk=findInstance('civita-tree-trunks'),crown=findInstance('civita-tree-crowns');
 const {treeRootSupport,treeRenderBase}=await import('../web/civita-details.js');
 const base=treeRenderBase(...sample,surfaceHeightAt),support=treeRootSupport(sample[0],sample[1],base,.2*trunk.s.x,surfaceHeightAt);
 const h=(trunk.s.y-support.depth)/.41;
 assert.ok(Math.abs(trunk.p.y+trunk.s.y/2-base-h*.41)<.035);
 assert.ok(Math.abs(crown.p.y-base-h*.52)<.035);
 assert.ok(Math.abs(crown.s.y-h*.48)<.01);
 assert.ok(Math.abs(crown.s.x/crown.s.z-1.18/1.06)<.002,'rendered broad woodland aspect');
 console.log('CIVITA-WOODLAND-PROFILE-OK',{sourcePoint:sample.slice(0,2),measuredPreserved:true,instanceCount:d.counts.trees});
}

// MAYOR-209: actual source root conflicts, not a tree-count fidelity score.
{
 const {treeBuildingExclusions,treeCanopyProfile}=await import('../web/civita-details.js');
 const excluded=treeBuildingExclusions(data);
 assert.deepEqual(excluded.map(e=>e.index),[332,3617,5705,5706,5708,5710,5717,5720,5724]);
 const trunk=d.layer.getObjectByName('civita-tree-trunks'),actual=[];
 const m=new THREE.Matrix4(),v=new THREE.Vector3();
 trunk.traverse(o=>{if(o.isInstancedMesh)for(let i=0;i<o.count;i++){o.getMatrixAt(i,m);v.setFromMatrixPosition(m);actual.push([v.x,v.z]);}});
 const near=(x,z)=>actual.some(p=>Math.abs(p[0]-x)<.003&&Math.abs(p[1]-z)<.003);
 for(const [x,z] of data.trees_measured)assert.ok(near(x,z),'measured tree retained');
 for(const e of excluded)assert.ok(!near(e.x,e.z),'procedural building root omitted');
 assert.equal(actual.length,data.trees_measured.length+data.trees_scattered.length-excluded.length);
 assert.equal(trunk.userData.sourceTreeRows,data.trees_measured.length+data.trees_scattered.length);
 assert.equal(trunk.userData.excludedProceduralRoots,excluded.length);
 const p=treeCanopyProfile({measured:false,village:false,cypress:false,h:6,r:3});
 assert.ok(p.mainWidth>3&&p.mainDepth>3&&p.mainWidth<=p.sideOffset+p.sideRadius);
 console.log('CIVITA-WOODLAND-CLEARANCE-OK',{sourceRows:trunk.userData.sourceTreeRows,actual:actual.length,excluded:excluded.length,measuredPreserved:data.trees_measured.length});
}

// MAYOR-221: run the mapped garden geometry and real terrain support probe in the existing city data gate.
await import('./civita_gardens_probe.mjs');

// MAYOR-222: actual woody forks use admitted roots and finite, bounded geometry.
{
 const {treeBranchSegments}=await import('../web/civita-details.js');
 const sample=treeBranchSegments(10,-5,2,6,3,.4);
 assert.equal(sample.length,3);
 for(const s of sample){
  assert.equal(s.from[0],10);assert.equal(s.from[2],-5);
  assert.ok(s.from[1]>2&&s.from[1]<2+6*.4);
  assert.ok(s.to[1]>s.from[1]&&s.to[1]<2+6*.65);
  assert.ok(Math.hypot(s.to[0]-10,s.to[2]+5)<3*.6);
 }
 assert.deepEqual(treeBranchSegments(0,0,NaN,6,3,0),[]);
 const group=d.layer.getObjectByName('civita-surveyed-tree-branches');
 assert.ok(group?.userData?.interpretive);
 const matrix=new THREE.Matrix4(),base=new THREE.Vector3(),top=new THREE.Vector3();
 let branches=0;group.traverse(o=>{if(!o.isInstancedMesh)return;for(let i=0;i<o.count;i++){
  o.getMatrixAt(i,matrix);base.set(0,-.5,0).applyMatrix4(matrix);top.set(0,.5,0).applyMatrix4(matrix);
  assert.ok([...base.toArray(),...top.toArray()].every(Number.isFinite));
  assert.ok(top.y>base.y);
  assert.ok(data.trees_measured.some(([x,z])=>Math.hypot(x-base.x,z-base.z)<.005),'branch starts at a surveyed root XY');branches++;
 }});
 assert.ok(branches>0&&branches%3===0&&branches<=data.trees_measured.length*3);
 assert.equal(branches,group.userData.instanceCount);
 console.log('CIVITA-SURVEYED-WOODY-FORKS-OK',branches);
}

await import('./civita_outer_woodland_probe.mjs');

await import('./civita_writer_pot_probe.mjs');

await import('./civita_slope_woodland_probe.mjs');

// MAYOR-240: include the real survey frustum regression in the existing data QA entry point.
await import('./civita_spatial_instances_probe.mjs');

// MAYOR-246: test the two material hooks without claiming GLSL execution.
{
 const {finishCitySurface}=await import('../web/civita-surface-finish.js');
 const compile=kind=>{const m=finishCitySurface(new THREE.MeshStandardMaterial(),kind);const s={vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>'};m.onBeforeCompile(s);assert.ok(s.vertexShader.includes('varying vec3 vCityFinish'));assert.ok(s.fragmentShader.includes('cfNoise'));assert.ok(s.fragmentShader.includes('diffuseColor.rgb*='));return {m,s};};
 const roof=compile('roof'),canopy=compile('canopy');
 assert.ok(roof.s.vertexShader.includes('modelMatrix * vec4(transformed,1.0)'));
 assert.ok(canopy.s.vertexShader.includes('vCityFinish=position'));
 assert.notEqual(roof.m.customProgramCacheKey(),canopy.m.customProgramCacheKey());
 assert.throws(()=>finishCitySurface({},'unknown'),RangeError);
}

// MAYOR-249: real Three.js geometry, preserved source transforms/counts and bounded close crowns.
{
 const {crownEdgePoint,refineCrownGeometry,refineValleyCrownGeometry,selectValleyCrownCells,VALLEY_CROWN_POLICY}=await import('../web/civita-crown-relief.js');
 const {treeCanopyGeometry}=await import('../web/civita-details.js');
 const base=treeCanopyGeometry(THREE),fine=refineCrownGeometry(THREE,base);
 const bp=base.attributes.position,fp=fine.attributes.position;
 assert.equal(fp.count,bp.count*16);assert.equal(fine.userData.nearCrownReliefLevels,2);assert.equal(fine.userData.actualReliefNormals,true);
 assert.deepEqual(crownEdgePoint([.8,0,0],[0,.8,0]),crownEdgePoint([0,.8,0],[.8,0,0]));
 const key=(a,i)=>[a.getX(i),a.getY(i),a.getZ(i)].map(x=>x.toFixed(6)).join(',');
 const old=new Set(Array.from({length:bp.count},(_,i)=>key(bp,i)));
 const points=new Set(),edges=new Map();
 for(let i=0;i<fp.count;i+=3){
  const ids=[0,1,2].map(j=>key(fp,i+j));assert.equal(new Set(ids).size,3);
  for(let j=0;j<3;j++){points.add(ids[j]);const k=[ids[j],ids[(j+1)%3]].sort().join('|');edges.set(k,(edges.get(k)||0)+1);}
 }
 assert.ok([...old].every(k=>points.has(k)),'retain original crown vertices');
 assert.ok([...edges.values()].every(n=>n===2),'subdivision is closed at shared edges');
 const shared=new Map();let minDot=1;
 for(let i=0;i<fp.count;i++){const v=new THREE.Vector3().fromBufferAttribute(fp,i),n=new THREE.Vector3().fromBufferAttribute(fine.attributes.normal,i);assert.ok(v.length()<=1.001);assert.ok(Number.isFinite(v.length()));assert.ok(Math.abs(n.length()-1)<1e-5);const dot=n.dot(v.clone().normalize());assert.ok(dot>0,'outward relief normal');minDot=Math.min(minDot,dot);const k=key(fp,i),old=shared.get(k);if(old)assert.ok(old.distanceTo(n)<1e-5,'shared normals must match');else shared.set(k,n);}
 assert.ok(minDot<.99,'actual relief should have nonradial normals');
 const valley=refineValleyCrownGeometry(THREE,base),vp=valley.attributes.position;
 assert.equal(vp.count,bp.count*4);
 const vkeys=new Set(),vedges=new Map();
 for(let i=0;i<vp.count;i+=3){
  const ks=[0,1,2].map(j=>key(vp,i+j));
  for(const k of ks)vkeys.add(k);
  for(let j=0;j<3;j++){const k=[ks[j],ks[(j+1)%3]].sort().join('|');vedges.set(k,(vedges.get(k)||0)+1);}
 }
 assert.ok([...old].every(k=>vkeys.has(k)));
 assert.ok([...vedges.values()].every(n=>n===2));
 let near=0,far=0,middle=0,added=0;
 const exactGeometries=new Set();
 const verifyIndexed=(actual,original)=>{
  assert.ok(actual.index,'refined crown must actually be indexed');
  assert.equal(actual.index.count,original.attributes.position.count);
  if(exactGeometries.has(actual))return;exactGeometries.add(actual);
  const expanded=actual.toNonIndexed();
  for(const k of Object.keys(original.attributes)){
   const a=expanded.attributes[k].array,b=original.attributes[k].array;
   assert.deepEqual(new Uint32Array(a.buffer,a.byteOffset,a.length),new Uint32Array(b.buffer,b.byteOffset,b.length),'bit-exact '+k);
  }
  assert.deepEqual(actual.boundingBox,original.boundingBox);
  assert.ok(actual.boundingSphere.center.distanceTo(original.boundingSphere.center)<1e-9);
  assert.ok(Math.abs(actual.boundingSphere.radius-original.boundingSphere.radius)<1e-9);
  const u=actual.userData.crownExactIndex;assert.ok(u.newBytes<u.oldBytes&&u.vertices<u.corners);
  console.log('CIVITA-CROWN-EXACT-INDEX',JSON.stringify(u));expanded.dispose();
 };
 for(const name of ['civita-tree-crowns','civita-tree-side-crowns']){
  const g=d.layer.getObjectByName(name);
  assert.equal(g.userData.instanceCount,d.counts.trees);
  assert.equal(g.children.reduce((s,m)=>s+m.count,0),d.counts.trees);
  const chosen=new Set(selectValleyCrownCells(g));
  let local=0,mid=0;
  for(const cell of g.children){
   if(cell.userData.cellBand==='near'){verifyIndexed(cell.geometry,fine);assert.equal(cell.userData.crownReliefLevel,2);local+=cell.count;near+=cell.count;}
   else if(chosen.has(cell)){verifyIndexed(cell.geometry,valley);assert.equal(cell.userData.crownReliefLevel,1);mid+=cell.count;middle+=cell.count;}
   else{assert.equal(cell.geometry.attributes.position.count,bp.count);assert.equal(cell.userData.crownReliefLevel,0);far+=cell.count;}
  }
  assert.equal(local,g.userData.nearDetailedInstances);
  assert.equal(mid,g.userData.valleyDetailedInstances);
  assert.ok(mid<=VALLEY_CROWN_POLICY.maxInstances);
  assert.equal(g.userData.valleyAddedTriangles,mid*(vp.count-bp.count)/3);
  added+=g.userData.valleyAddedTriangles;
 }
 assert.ok(near>0&&far>0&&middle>0,'three actual crown detail bands');assert.equal(exactGeometries.size,4,'two indexed LOD meshes per crown batch');
 console.log('CIVITA-VALLEY-CROWN-DETAIL-OK',{near,middle,far,added,baseTriangles:bp.count/3,valleyTriangles:vp.count/3,nearTriangles:fp.count/3});
 valley.dispose();
 base.dispose();fine.dispose();
}

// Independent source-envelope regressions run in the existing data job.
await import('./civita_tree_clearance_probe.mjs');

 // MAYOR-254: verify source-root preservation and installed primary crown transforms, not only helper math.
 {
  const evidence=d.layer.userData.treeCrownClearance;
  assert.equal(evidence?.interpretive,true);
  assert.ok(Array.isArray(evidence.results));
  const primary=d.layer.getObjectByName('civita-tree-crowns'),trunks=d.layer.getObjectByName('civita-tree-trunks');
  const mat=new THREE.Matrix4(),pos=new THREE.Vector3(),rot=new THREE.Quaternion(),scale=new THREE.Vector3();
  function instances(group){
   const out=[];group.traverse(o=>{if(!o.isInstancedMesh)return;for(let i=0;i<o.count;i++){o.getMatrixAt(i,mat);mat.decompose(pos,rot,scale);out.push({x:pos.x,z:pos.z,rx:scale.x,rz:scale.z});}});return out;
  }
  const crowns=instances(primary),roots=instances(trunks);
  for(const row of evidence.results){
   assert.ok(roots.some(r=>Math.hypot(r.x-row.x,r.z-row.z)<.005),'existing source root retained');
   if(row.status!=='reduced'){assert.equal(row.scale,1);continue;}
   const crown=crowns.find(r=>Math.hypot(r.x-row.x,r.z-row.z)<.005);
   assert.ok(crown,'primary crown at retained root');
   assert.ok(1.001*Math.max(crown.rx,crown.rz)+.08<=row.distance+.005,'installed main crown fits conservative measured shell envelope');
  }
  console.log('CIVITA-CROWN-RUNTIME-ENVELOPE-OK',{reduced:evidence.results.filter(x=>x.status==='reduced').length,unresolved:evidence.results.filter(x=>x.status!=='reduced').length});
 }


 // MAYOR-257: real mesh/source checks; no arbitrary new elevations or moved grid vertices.
 {
  const {createScarpPlan,scarpHeightAt}=await import('../web/civita-scarp-refinement.mjs');
  const {terrainGeometry}=await import('../web/civita-measured-terrain.js');
  const inner=decodeDem(buf(data.dem.inner),data.dem.inner,data.dem.encoding),outer=decodeDem(buf(data.dem.outer),data.dem.outer,data.dem.encoding);
  assert.equal(createScarpPlan(inner,data,null),null,'no route evidence, no refinement');
  const plan=createScarpPlan(inner,data,walks);
  assert.ok(plan.selected.length>0&&plan.selected.length<=plan.controls.length);
  const base=terrainGeometry(THREE,inner),next=terrainGeometry(THREE,inner,null,plan);
  assert.equal(next.attributes.position.count,base.attributes.position.count+plan.selected.length);
  assert.equal(next.index.count,base.index.count+6*plan.selected.length);
  const original=base.attributes.position.array,actual=next.attributes.position.array;
  for(let i=0;i<original.length;i++)assert.equal(actual[i],original[i],'original grid vertices unchanged');
  const mesh=new THREE.Mesh(next,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));mesh.updateMatrixWorld(true);
  const sample=createTerrainSurfaceSampler(inner,outer,plan),ray=new THREE.Raycaster();
  for(const q of plan.selected){
   const [x,z,y]=q.p;assert.ok(Math.abs(scarpHeightAt(plan,inner,x,z)-y)<1e-7);
   assert.ok(Math.abs(sample(x,z)-y)<1e-5);
   ray.set(new THREE.Vector3(x,y+50,z),new THREE.Vector3(0,-1,0));
   const hit=ray.intersectObject(mesh)[0];assert.ok(hit&&Math.abs(hit.point.y-y)<.002,'actual triangle matches measured control');
  }
  for(const route of walks.routes)for(const p of route.points)assert.equal(scarpHeightAt(plan,inner,p[0],p[1]),null,'route outside refined triangles');
  for(const p of data.trees_measured)assert.equal(scarpHeightAt(plan,inner,p[0],p[1]),null,'measured roots untouched');
  console.log('CIVITA-SCARP-CONTROLS-OK',JSON.stringify({controls:plan.controls.length,selected:plan.selected.length,addedTriangles:2*plan.selected.length,rejected:plan.rejected}));
  base.dispose();next.dispose();mesh.material.dispose();
 }


// MAYOR-258: actual source and actual Three.js mesh; segment midpoints are derived, not independent survey points.
{
 const {createScarpPlan,scarpHeightAt}=await import('../web/civita-scarp-refinement.mjs');
 const {deriveScarpSegmentControls,createSegmentScarpPlan}=await import('../web/civita-scarp-segments.mjs');
 const {terrainGeometry}=await import('../web/civita-measured-terrain.js');
 const inner=decodeDem(buf(data.dem.inner),data.dem.inner,data.dem.encoding),outer=decodeDem(buf(data.dem.outer),data.dem.outer,data.dem.encoding);
 assert.equal(createSegmentScarpPlan(inner,data,null,createScarpPlan),null);
 const original=createScarpPlan(inner,data,walks),plan=createSegmentScarpPlan(inner,data,walks,createScarpPlan);
 const derived=deriveScarpSegmentControls(inner,data);
 assert.ok(plan.sourceBreaklines.selectedDerived>0,'additional source-derived controls');
 assert.equal(plan.sourceBreaklines.selectedMeasured,original.selected.length);
 assert.equal(new Set(plan.selected.map(q=>q.key)).size,plan.selected.length);
 for(const q of original.selected)assert.deepEqual(plan.lookup.get(q.key).p,q.p,'preserve every previously selected measured control');
 for(const q of derived){
  const a=data.scarps[q.line][q.segment],b=data.scarps[q.line][q.segment+1];
  assert.ok(q.t>0&&q.t<1&&q.spanM>0);
  for(let i=0;i<3;i++)assert.ok(Math.abs(q.p[i]-(a[i]+(b[i]-a[i])*q.t))<1e-8,'derived sample lies on existing survey segment');
 }
 const base=terrainGeometry(THREE,inner,null,original),next=terrainGeometry(THREE,inner,null,plan);
 assert.equal(next.attributes.position.count-base.attributes.position.count,plan.sourceBreaklines.selectedDerived);
 assert.equal(next.index.count-base.index.count,6*plan.sourceBreaklines.selectedDerived);
 const origGrid=inner.cols*inner.rows*3;
 for(let i=0;i<origGrid;i++)assert.equal(next.attributes.position.array[i],base.attributes.position.array[i],'original terrain grid unchanged');
 const sample=createTerrainSurfaceSampler(inner,outer,plan),mesh=new THREE.Mesh(next,new THREE.MeshBasicMaterial({side:THREE.DoubleSide})),ray=new THREE.Raycaster();mesh.updateMatrixWorld(true);
 for(const q of plan.selected){
  const [x,z,y]=q.p;
  assert.ok(Math.abs(scarpHeightAt(plan,inner,x,z)-y)<1e-7);
  assert.ok(Math.abs(sample(x,z)-y)<1e-5);
  ray.set(new THREE.Vector3(x,y+50,z),new THREE.Vector3(0,-1,0));
  const hit=ray.intersectObject(mesh)[0];assert.ok(hit&&Math.abs(hit.point.y-y)<.002,'actual triangle matches control');
 }
 for(const q of original.controls){
  const before=scarpHeightAt(original,inner,q.x,q.z),after=scarpHeightAt(plan,inner,q.x,q.z);
  if(before!==null)assert.equal(after,before,'previously refined measured cell unchanged');
  else if(after!==null)assert.ok(Math.abs(after-q.sourceY)<=Math.abs(q.error)+.200001,'newly refined cell must not worsen measured residual');
 }
 for(const route of walks.routes)for(const p of route.points)assert.equal(scarpHeightAt(plan,inner,p[0],p[1]),null,'route outside all refined triangles');
 for(const p of data.trees_measured)assert.equal(scarpHeightAt(plan,inner,p[0],p[1]),null,'measured roots untouched');
 console.log('CIVITA-SCARP-SEGMENTS-OK',JSON.stringify(plan.sourceBreaklines));
 base.dispose();next.dispose();mesh.material.dispose();
}

 // MAYOR-259: source mask, route/terrain constraints and actual Three.js mesh.
{
 const {coverWoodlandWeight,planContinuousWoodland,woodlandCoverBlocks,buildWoodlandCover}=await import('../web/civita-continuous-woodland.mjs');
 const extent=[-16,-16,16,16],source={volumes:[{ring:[[20,20],[22,20],[22,22],[20,22]],base_y:25}],trees_measured:[[8,8,0]],boundary_walls:[[[-14,-12],[-6,-12]]]},network={routes:[{points:[[0,-16,2],[0,16,2]]}]};
 const weight=(x,z)=>x>=0&&z>=-12&&!(x>=8&&x<=12&&z>=-6&&z<=-2)?1:0,flat=()=>0;
 assert.ok(coverWoodlandWeight(58,74,44)>.85);assert.equal(coverWoodlandWeight(58,74,44,0),0);assert.equal(coverWoodlandWeight(134,132,84),0);
 assert.equal(planContinuousWoodland(extent,weight,flat,source,null).cells.length,0);
 assert.equal(planContinuousWoodland(extent,()=>0,flat,source,network).cells.length,0);
 assert.equal(planContinuousWoodland(extent,weight,(x,z)=>x*2,source,network).cells.length,0);
 const plan=planContinuousWoodland(extent,weight,flat,source,network);assert.ok(plan.cells.length>0);assert.equal(plan.areaM2,plan.cells.length*4);assert.equal(Object.values(plan.bySector).reduce((a,b)=>a+b,0),plan.areaM2);
 for(const c of plan.cells){assert.ok(c.x+1>2+Math.SQRT2);assert.ok(c.samples.every(q=>q.w>=.85));assert.ok(Math.hypot(c.x+1-8,c.z+1-8)>=.55+Math.SQRT2);}
 const same=new Map();for(const block of woodlandCoverBlocks(plan).values())for(let i=0;i<block.positions.length;i+=3){const [x,y,z]=block.positions.slice(i,i+3),k=x+','+z;assert.ok(y>=.035-1e-8&&y<.67);if(same.has(k))assert.equal(same.get(k),y,'shared vertex elevation');same.set(k,y);}
 const parent=new THREE.Group(),group=buildWoodlandCover(THREE,parent,plan);assert.equal(group.userData.physicalCollider,false);let triangles=0;
 group.traverse(o=>{if(!o.isMesh)return;const p=o.geometry.attributes.position,n=o.geometry.attributes.normal;triangles+=p.count/3;for(let i=0;i<n.count;i++)assert.ok(n.getY(i)>0,'up-facing terrain cover');o.geometry.dispose();});
 assert.equal(triangles,plan.cells.length*8);console.log('CIVITA-CONTINUOUS-WOODLAND-OK',JSON.stringify({fixtureCells:plan.cells.length,fixtureAreaM2:plan.areaM2,triangles}));
}

// MAYOR-260/280: geographic drape UVs and neutral tapered shared boundary; revised intentional interior relief cap 1.15m. All other constraints unchanged.
{
 const {planContinuousWoodland,woodlandCoverBlocks,woodlandCoverUV,buildWoodlandCover}=await import('../web/civita-continuous-woodland.mjs');
 const extent=[-8,-8,8,8],src={volumes:[{ring:[[20,20],[22,20],[22,22],[20,22]],base_y:25}]},walks={routes:[{points:[[-8,-8,2],[-8,8,2]]}]};
 const plan=planContinuousWoodland(extent,()=>1,()=>0,src,walks);assert.ok(plan.cells.length>0);
 const shared=new Map();let boundary=0;
 for(const b of woodlandCoverBlocks(plan).values()){
  const uv=woodlandCoverUV(b.positions,extent);assert.equal(uv.length,b.positions.length/3*2);
  for(let i=0,j=0;i<b.positions.length;i+=3,j+=2){const [x,y,z]=b.positions.slice(i,i+3),rgb=b.colors.slice(i,i+3);assert.ok(y>=.035-1e-8&&y<=1.15+1e-8);assert.ok(Math.abs(uv[j]-(x+8)/16)<1e-6);assert.ok(Math.abs(uv[j+1]-(1-(z+8)/16))<1e-6);assert.ok(rgb.every(c=>c>=.90&&c<=1));if(y<=.035+1e-8){assert.deepEqual(rgb,[1,1,1]);boundary++;}const k=x+','+z,v=[y,...rgb,uv[j],uv[j+1]];if(shared.has(k))assert.deepEqual(shared.get(k),v);shared.set(k,v);}
 }
 assert.ok(boundary>0);assert.throws(()=>woodlandCoverUV([0,0,0],[0,0,0,1]));
 const texture=new THREE.Texture(),group=buildWoodlandCover(THREE,new THREE.Group(),plan,texture,extent);let triangles=0;group.traverse(o=>{if(o.isMesh){assert.equal(o.material.map,texture);assert.equal(o.geometry.attributes.uv.count,o.geometry.attributes.position.count);triangles+=o.geometry.attributes.position.count/3;o.geometry.dispose();}});assert.equal(triangles,plan.cells.length*8);texture.dispose();console.log('CIVITA-WOODLAND-DRAPE-OK',JSON.stringify({fixtureCells:plan.cells.length,boundaryVertices:boundary,triangles}));
}

// MAYOR-261: shared material and smooth shared normals across batch boundaries.
{
 const {planContinuousWoodland,buildWoodlandCover}=await import('../web/civita-continuous-woodland.mjs');
 const extent=[40,-8,56,8],src={volumes:[{ring:[[65,20],[67,20],[67,22],[65,22]],base_y:25}]},walks={routes:[{points:[[40,-8,2],[40,8,2]]}]};
 const plan=planContinuousWoodland(extent,()=>1,(x,z)=>.08*x+.03*z,src,walks);assert.ok(plan.cells.length>0);
 const texture=new THREE.Texture(),material=new THREE.MeshStandardMaterial({map:texture});const shaderHook=()=>{};material.onBeforeCompile=shaderHook;
 const group=buildWoodlandCover(THREE,new THREE.Group(),plan,texture,extent,material),normals=new Map();let shared=0,meshes=0;
 group.traverse(o=>{if(!o.isMesh)return;meshes++;assert.equal(o.material,material);assert.equal(o.material.onBeforeCompile,shaderHook);assert.equal(o.material.vertexColors,false);const p=o.geometry.attributes.position,n=o.geometry.attributes.normal;for(let i=0;i<p.count;i++){const k=[p.getX(i),p.getY(i),p.getZ(i)].join(','),v=[n.getX(i),n.getY(i),n.getZ(i)];assert.ok(v[1]>0&&Math.abs(Math.hypot(...v)-1)<1e-6);if(normals.has(k)){assert.deepEqual(normals.get(k),v);shared++;}normals.set(k,v);}o.geometry.dispose();});
 assert.ok(meshes>=2&&shared>0);assert.equal(material.map,texture);material.dispose();texture.dispose();console.log('CIVITA-WOODLAND-SHADER-PARITY-OK',JSON.stringify({meshes,shared}));
}
// MAYOR-265: real survey walls and explicit side UV, retaining the source centreline.
{
 const stats=d.layer.getObjectByName('civita-survey-walls').userData.support;
 assert.ok(stats.sideLengthM>1000);
 assert.ok(stats.boundaryAdjustedOverHalf>0&&stats.boundaryPreviouslyBuried>0);
 assert.ok(stats.boundaryMaxAdjustmentM>1);
 assert.equal(stats.boundaryAppliedAdjustments,0,'untested crest changes must not enter release geometry');
 assert.equal(stats.boundaryHeightMode,'legacy-crest-diagnostic-only');
 assert.equal(boundaryWallTop(2,3,5,()=>NaN),5);
 assert.equal(boundaryWallTop(2,3,5,(x,z)=>x+z),6.25);
 const a=[0,0,0],b=[3,0,4],c=[3,1,4],e=[0,1,0];
 const uv=wallSideUV(a,b,c,e,0,5),uv2=wallSideUV(b,[3,0,9],[3,1,9],c,5,10);
 assert.equal(uv[1][0],uv2[0][0]);assert.equal(uv[2][0],uv2[3][0]);
 assert.ok(Math.abs(uv[1][0]-5/3.6)<1e-12);
 assert.ok(Math.abs(uv[2][1]-1/3.6)<1e-12);
 const mesh=d.layer.getObjectByName('civita-survey-walls'),p=mesh.geometry.attributes.position,u=mesh.geometry.attributes.uv;
 let verticalSideQuads=0;
 for(let i=0;i<p.count;i+=6){
  const span=Math.hypot(p.getX(i+1)-p.getX(i),p.getZ(i+1)-p.getZ(i));
  const vertical=Math.hypot(p.getX(i+2)-p.getX(i+1),p.getZ(i+2)-p.getZ(i+1))<1e-5&&p.getY(i+2)>p.getY(i+1);
  if(!vertical||span<.03)continue;
  for(let j=0;j<6;j++)assert.ok(Math.abs(u.getY(i+j)-p.getY(i+j)/3.6)<1e-4,'vertical wall UV height');
  verticalSideQuads++;
 }
 assert.ok(verticalSideQuads>1000);
 console.log('CIVITA-WALL-CONTINUOUS-SIDE-UV-AND-BOUNDARY-TOP-OK',JSON.stringify(stats),verticalSideQuads);
}

// MAYOR-276: actual geometry colours and near-cell shadow admission.
{
 const {treeCanopyGeometry,canopySurfaceTint}=await import('../web/civita-details.js');
 const g=treeCanopyGeometry(THREE),colors=g.attributes.color;
 assert.equal(colors.count,g.attributes.position.count);
 assert.ok(colors.array.every(v=>Number.isFinite(v)&&v>=.5&&v<=1));
 assert.ok(Math.max(...colors.array)-Math.min(...colors.array)>.15);
 for(let i=0;i<=1000;i++){const y=1-2*i/1000,a=i*2.399963229728653,r=Math.sqrt(Math.max(0,1-y*y));assert.ok(canopySurfaceTint(r*Math.cos(a),y,r*Math.sin(a)).every(v=>Number.isFinite(v)&&v>=.5&&v<=1));}
 for(const name of ['civita-tree-trunks','civita-tree-crowns','civita-tree-side-crowns']){
  const cells=d.layer.getObjectByName(name).children;
  assert.ok(cells.some(m=>m.receiveShadow),'near shadow receivers installed');
  assert.ok(cells.some(m=>!m.receiveShadow),'far receivers remain disabled');
  for(const m of cells){assert.equal(m.receiveShadow,m.userData.cellBand==='near');}
 }
 g.dispose();console.log('CIVITA-CANOPY-LIGHT-OK');
}

// MAYOR-277: installed woody silhouette; former taper envelope and all roots retained.
 {
  const {treeTrunkGeometry}=await import('../web/civita-details.js');
  const g=treeTrunkGeometry(THREE),p=g.attributes.position,n=g.attributes.normal;
  assert.ok(p.count>new THREE.CylinderGeometry(.12,.2,1,5).attributes.position.count);
  assert.equal(n.count,p.count);
  for(let i=0;i<p.count;i++){const y=p.getY(i),r=Math.hypot(p.getX(i),p.getZ(i));assert.ok(Number.isFinite(r)&&r<=.2-.08*(y+.5)+1e-6);assert.ok(y>=-.500001&&y<=.500001);assert.ok(Number.isFinite(n.getX(i)+n.getY(i)+n.getZ(i)));}
  assert.ok(Math.abs(g.boundingBox.min.y+.5)<1e-6&&Math.abs(g.boundingBox.max.y-.5)<1e-6);
  const group=d.layer.getObjectByName('civita-tree-trunks');
  assert.equal(group.children.reduce((s,m)=>s+m.count,0),d.counts.trees);
  for(const m of group.children){assert.equal(m.geometry.userData.sourceRootUnchanged,true);assert.equal(m.geometry.attributes.position.count,p.count);}
  g.dispose();console.log('CIVITA-WOODLAND-WOODY-SILHOUETTE-OK');
 }

// MAYOR-283: source-gated western bridge-slope coverage on existing inner DEM.
// Synthetic fixture only; actual browser reports the real area and visual result.
{
 const {planContinuousWoodland}=await import('../web/civita-continuous-woodland.mjs');
 const extent=[-300,0,-140,100],edge=(z)=>Array.from({length:11},(_,i)=>[-290+i*10,z,30]);
 const network={routes:[{points:[[-290,42,3],[-190,42,3]]}]};
 const source={volumes:[{ring:[[-144,0],[-140,0],[-140,4],[-144,4]],base_y:30}],bridge_edges:[edge(40),edge(44)],trees_measured:[[-250,20,0]]};
 const plan=planContinuousWoodland(extent,()=>1,()=>0,source,network),extra=plan.cells.filter(c=>c.bridgeExtension);
 assert.ok(extra.length>100,'source-gated bridge slope adds a substantive patch');
 assert.equal(plan.diagnostics.bridgeExtensionCells,extra.length);
 assert.equal(plan.diagnostics.bridgeExtensionM2,extra.length*4);
 assert.ok(extra.every(c=>Math.hypot(c.x+1+250,c.z+1-20)>=.55+Math.SQRT2));
 assert.ok(extra.every(c=>Math.hypot(Math.max(-290-(c.x+1),0,c.x+1+190),c.z+1-42)>=4+Math.SQRT2));
 assert.equal(planContinuousWoodland(extent,()=>1,()=>0,{...source,bridge_edges:[]},network).diagnostics.bridgeExtensionCells,0);
 assert.equal(planContinuousWoodland(extent,()=>.90,()=>0,source,network).diagnostics.bridgeExtensionCells,0);
 assert.equal(planContinuousWoodland(extent,()=>1,()=>27,source,network).diagnostics.bridgeExtensionCells,0);
 console.log('CIVITA-BRIDGE-WOODLAND-COVER-OK',JSON.stringify({fixtureCells:extra.length,fixtureAreaM2:extra.length*4}));
}

// MAYOR-284: southern source-proxy band on existing DEM, no new root positions.
{
 const {planContinuousWoodland}=await import('../web/civita-continuous-woodland.mjs');
 const extent=[-20,70,40,150],network={routes:[{points:[[-20,100,3],[40,100,3]]}]};
 const source={volumes:[{ring:[[0,50],[4,50],[4,54],[0,54]],base_y:30}],scarps:[[[-15,55,10],[15,55,10]]],trees_measured:[[7.9,111,0]]};
 const plan=planContinuousWoodland(extent,()=>1,()=>0,source,network),extra=plan.cells.filter(c=>c.southExtension);
 assert.ok(extra.length>100,'source-gated southern patch');
 assert.equal(plan.diagnostics.southExtensionCells,extra.length);
 assert.equal(plan.diagnostics.southExtensionM2,extra.length*4);
 assert.ok(extra.every(c=>c.z>=90&&Math.hypot(c.x+1-7.9,c.z+1-111)>=.55+Math.SQRT2));
 assert.ok(extra.every(c=>Math.abs(c.z+1-100)>=3+Math.SQRT2));
 assert.equal(planContinuousWoodland(extent,()=>1,()=>0,{...source,scarps:[]},network).diagnostics.southExtensionCells,0);
 assert.equal(planContinuousWoodland(extent,()=>.90,()=>0,source,network).diagnostics.southExtensionCells,0);
 assert.equal(planContinuousWoodland(extent,()=>1,()=>19,source,network).diagnostics.southExtensionCells,0);
 console.log('CIVITA-SOUTH-WOODLAND-OK',JSON.stringify({fixtureCells:extra.length,fixtureAreaM2:extra.length*4}));
}

// MAYOR-285: outer coarse DEM north apron; synthetic geometry/admission only.
{
 const {planNorthApron,northApronVertices}=await import('../web/civita-outer-woodland.mjs');
 const e=[-150,-250,180,100],inner=[-100,-110,180,100],data={volumes:[{ring:[[-5,-100],[5,-100],[5,-90],[-5,-90]],base_y:30}],trees_measured:[[15,-175,0]]},walks={routes:[{points:[[-140,-165,3],[160,-165,3]]}]};
 const cells=planNorthApron(e,inner,()=>1,()=>0,data,walks);
 assert.ok(cells.length>0);assert.ok(cells.every(c=>c.z+10<=-112&&Math.abs(c.z+5+165)>=6+5*Math.SQRT2&&Math.hypot(c.x+5-15,c.z+5+175)>=.55+5*Math.SQRT2));
 assert.equal(northApronVertices(cells).length,cells.length*72);
 assert.equal(planNorthApron(e,inner,()=>.91,()=>0,data,walks).length,0);
 assert.equal(planNorthApron(e,inner,()=>1,()=>19,data,walks).length,0);
 assert.equal(planNorthApron(e,inner,()=>1,(x,z)=>x,data,walks).length,0);
 assert.equal(planNorthApron(e,inner,()=>1,()=>0,data,{}).length,0);
 console.log('CIVITA-NORTH-APRON-OK',JSON.stringify({fixtureCells:cells.length,fixtureM2:cells.length*100}));
}

// MAYOR-286: adaptive rendering on existing 10m source; no extra source resolution.
{
 const {planNorthApron,refineNorthApron,northApronVertices}=await import('../web/civita-outer-woodland.mjs');
 const e=[-150,-250,180,100],inner=[-100,-110,180,100],data={volumes:[{ring:[[-5,-100],[5,-100],[5,-90],[-5,-90]],base_y:30}],trees_measured:[[15,-175,0]],trees_scattered:[[22,-185,0]]},walks={routes:[{points:[[-140,-165,3],[160,-165,3]]}]};
 const coarse=planNorthApron(e,inner,()=>1,()=>0,data,walks),r=refineNorthApron(e,inner,()=>1,()=>0,data,walks);
 assert.equal(r.coarseCells,coarse.length);assert.ok(r.fineCells>0);assert.equal(r.areaM2,r.coarseCells*100+r.fineCells*25);
 assert.ok(r.cells.filter(c=>c.step===5).every(c=>!coarse.some(k=>c.x<k.x+10&&c.x+5>k.x&&c.z<k.z+10&&c.z+5>k.z)));
 assert.ok(r.cells.filter(c=>c.step===5).every(c=>Math.hypot(c.x+2.5-22,c.z+2.5+185)>=Math.SQRT2*2.5+.55));
 assert.equal(refineNorthApron(e,inner,()=>.91,()=>0,data,walks).areaM2,0);
 assert.equal(refineNorthApron(e,inner,()=>1,()=>19,data,walks).areaM2,0);
 assert.equal(northApronVertices(r.cells).length,r.cells.length*72);
 console.log('CIVITA-NORTH-APRON-REFINEMENT-OK',JSON.stringify({fixtureCoarse:r.coarseCells,fixtureFine:r.fineCells,fixtureM2:r.areaM2}));
}

// MAYOR-292: legacy narrow proxies become shorter without changing roots or seeded draws.
{
 const {neutralNarrowTreeHeight}=await import('../web/civita-details.js');
 assert.equal(neutralNarrowTreeHeight(8),4.8);
 assert.equal(neutralNarrowTreeHeight(13),7.8);
 for(let h=8;h<=13;h+=.25)assert.ok(neutralNarrowTreeHeight(h)<h);
 console.log('CIVITA-NEUTRAL-NARROW-HEIGHT-OK');
}

{
 const {treeCanopyProfile,neutralNarrowTreeHeight}=await import('../web/civita-details.js');
 for(const oldH of [8,10,13])for(const r of [.62,.92]){
  const h=neutralNarrowTreeHeight(oldH), p=treeCanopyProfile({measured:true,village:true,cypress:true,h,r});
  assert.ok(p.mainY+p.mainHeight<oldH*1.12);
  assert.ok(p.sideOffset+p.sideRadius<=r);
  assert.ok(p.sideHeight>0 && p.sideY+p.sideHeight>=p.mainY-p.mainHeight);
 }
}

// MAYOR-363: new source-backed runs are admitted only outside legacy coverage, with supported ground and no protected overlap.
{
 const {planRegionalRetainingWalls}=await import('../web/civita-regional-walls.mjs');
 const f={"retaining_walls":[[[-600,0,2],[-590,0,2]],[[-100,0,2],[-90,0,2]],[[-600,1,20],[-590,1,20]],[[-600,2,-1],[-590,2,-1]]],"volumes":[],"bridge_edges":[],"paths":[]};
 const w={"routes":[{"points":[[0,0],[1,0]]}]};
 const q=planRegionalRetainingWalls(f,()=>0,()=>0,w);
 assert.deepEqual(q.indices,[0]);assert.equal(q.stats.lengthM,10);assert.equal(q.stats.ground,1);assert.equal(q.stats.buried,1);
 assert.equal(planRegionalRetainingWalls(f,()=>0,()=>0,{routes:[]}).stats.accepted,0);
 assert.equal(planRegionalRetainingWalls(f,()=>0,()=>NaN,w).stats.accepted,0);
 assert.equal(planRegionalRetainingWalls({...f,volumes:[{ring:[[-601,-1],[-589,-1],[-589,1],[-601,1]]}]},()=>0,()=>0,w).stats.accepted,0);
 assert.equal(planRegionalRetainingWalls({...f,paths:[{points:[[-600,0],[-590,0]]}]},()=>0,()=>0,w).stats.accepted,0);
 const {readFileSync}=await import('node:fs');
 const {decodeDem,createHeightSampler,createTerrainSurfaceSampler}=await import('../web/civita-measured-terrain.js');
 const source=JSON.parse(readFileSync(new URL('../web/data/civita-dbt.json',import.meta.url),'utf8'));
 const walks=JSON.parse(readFileSync(new URL('../web/data/civita-walks.json',import.meta.url),'utf8'));
 const grids=['inner','outer'].map(k=>{const buf=readFileSync(new URL('../web/data/'+source.dem[k].file,import.meta.url));return decodeDem(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),source.dem[k],source.dem.encoding);});
 const sourceHeight=createHeightSampler(...grids),surfaceHeight=createTerrainSurfaceSampler(...grids);
 const r=planRegionalRetainingWalls(source,sourceHeight,surfaceHeight,walks);
 const previous=planRegionalRetainingWalls(source,sourceHeight,surfaceHeight,walks,undefined,[-700,-500,530,500]);
 assert.equal(previous.stats.accepted,14);assert.ok(Math.abs(previous.stats.lengthM-156.68212786734668)<.01);
 assert.ok(previous.indices.every(i=>r.indices.includes(i)));assert.equal(r.stats.accepted,79);assert.ok(Math.abs(r.stats.lengthM-962.8558147466142)<.01);assert.equal(r.lines.length,r.indices.length);assert.equal(r.stats.considered,r.stats.accepted+r.stats.invalid+r.stats.ground+r.stats.protected+r.stats.buried);
 r.indices.forEach((i,j)=>assert.equal(r.lines[j],source.retaining_walls[i]));
 console.log('CIVITA-REGIONAL-RETAINING-WALLS',JSON.stringify({stats:r.stats,indices:r.indices}));
}

// MAYOR-367: actual measured boundary line positions, not measured wall height.
{
 const {planRegionalBoundaryWalls}=await import('../web/civita-regional-walls.mjs');
 const f={boundary_walls:[[[-600,0,0],[-590,0,0]],[[-100,0,0],[-90,0,0]]],retaining_walls:[],trees_measured:[],volumes:[],bridge_edges:[],paths:[]};
 const w={routes:[{points:[[0,0],[1,0]]}]};
 const plan=(data=f,source=()=>0,surface=()=>0,walks=w)=>planRegionalBoundaryWalls(data,source,surface,walks);
 assert.deepEqual(plan().indices,[0]);
 assert.equal(plan().stats.lengthM,10);
 assert.equal(plan(f,()=>0,()=>2).stats.accepted,0);
 assert.equal(plan(f,()=>0,()=>-3).stats.accepted,0);
 assert.equal(plan(f,()=>0,()=>NaN).stats.accepted,0);
 assert.equal(plan({...f,trees_measured:[[-595,0,0]]}).stats.accepted,0);
 assert.equal(plan({...f,retaining_walls:[[[-595,-2,0],[-595,2,0]]]}).stats.accepted,0);
 assert.equal(plan({...f,paths:[{points:[[-595,-2],[-595,2]]}]}).stats.accepted,0);
 assert.equal(plan(f,()=>0,()=>0,{routes:[]}).stats.accepted,0);
 const {readFileSync}=await import('node:fs');
 const {decodeDem,createHeightSampler,createTerrainSurfaceSampler}=await import('../web/civita-measured-terrain.js');
 const source=JSON.parse(readFileSync(new URL('../web/data/civita-dbt.json',import.meta.url),'utf8'));
 const walks=JSON.parse(readFileSync(new URL('../web/data/civita-walks.json',import.meta.url),'utf8'));
 const grids=['inner','outer'].map(k=>{const buf=readFileSync(new URL('../web/data/'+source.dem[k].file,import.meta.url));return decodeDem(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),source.dem[k],source.dem.encoding);});
 const result=planRegionalBoundaryWalls(source,createHeightSampler(...grids),createTerrainSurfaceSampler(...grids),walks);
 assert.deepEqual(result.indices,[25,59,107,118,122]);
 assert.ok(Math.abs(result.stats.lengthM-98.92365652245003)<.01);
 result.indices.forEach((i,j)=>assert.equal(result.lines[j],source.boundary_walls[i]));
 assert.equal(result.stats.considered,14);
 assert.equal(result.stats.considered,result.stats.accepted+result.stats.invalid+result.stats.ground+result.stats.protected+result.stats.buried);
 console.log('CIVITA-REGIONAL-BOUNDARY-WALLS',JSON.stringify({stats:result.stats,indices:result.indices}));
}

// MAYOR-379: actual street planting instances; retain existing reserved envelopes and soil contact.
{
 const {streetPlanterGeometry,streetPlanterCrown}=await import('../web/civita-details.js');
 const pot=streetPlanterGeometry(THREE),crown=streetPlanterCrown(THREE);
 assert.ok(Math.abs(pot.boundingBox.max.y-.21)<1e-6&&Math.abs(pot.boundingBox.min.y+.21)<1e-6);
 const pp=pot.attributes.position;for(let i=0;i<pp.count;i++)assert.ok(Math.hypot(pp.getX(i),pp.getZ(i))<=.240001);
 const opening=new THREE.Mesh(pot,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));opening.updateMatrixWorld(true);
 const ray=new THREE.Raycaster(new THREE.Vector3(.03,.5,.02),new THREE.Vector3(0,-1,0));
 const hits=ray.intersectObject(opening);assert.ok(hits.length&&hits[0].point.y<-.13,'open mouth, not a solid cap');
 const cp=crown.attributes.position;for(let i=0;i<cp.count;i++)assert.ok(Math.hypot(cp.getX(i),cp.getY(i),cp.getZ(i))<=.420001);
 const names=['civita-door-planters','civita-door-plants','civita-door-planter-soil','civita-door-planter-stems','civita-door-planter-plinths'];
 const meshes=names.map(n=>d.layer.getObjectByName(n));assert.ok(meshes.every(m=>m&&m.count===meshes[0].count));
 const mat=new THREE.Matrix4(),pos=new THREE.Vector3();
 for(let i=0;i<meshes[0].count;i++){
  const pts=meshes.map(m=>{m.getMatrixAt(i,mat);return pos.setFromMatrixPosition(mat).clone();});
  assert.ok(pts.every(v=>Math.abs(v.x-pts[0].x)<1e-5&&Math.abs(v.z-pts[0].z)<1e-5));
  assert.ok(Math.abs(pts[2].y-pts[0].y-.14)<1e-4,'inset soil offset in Float32 instance transforms');
  assert.ok(pts[3].y-.195<=pts[2].y+.0175&&pts[3].y+.195>=pts[1].y-.00001);
 }
 console.log('CIVITA-STREET-PLANTER-VOLUME-OK',JSON.stringify({pots:meshes[0].count,crownTriangles:cp.count/3,soilAndStem:meshes[0].count*2}));
 pot.dispose();crown.dispose();opening.material.dispose();
}

await import('./civita_regional_wall_partial_probe.mjs');

// MAYOR-423: the whole coarse cell is charged to the same budget, but the
// actual installed centers determine eligibility, not the coarse cell center.
{
 const {selectValleyCrownCells}=await import('../web/civita-crown-relief.js');
 const cell=(x,z,points)=>{const a=new Float32Array(points.length*16);points.forEach(([px,pz],i)=>{a[i*16+12]=px;a[i*16+14]=pz;});return {count:points.length,userData:{cellBand:'outer',cell:[x,z],cellSize:200},instanceMatrix:{array:a}};};
 const a=cell(1,0,[[11,5],[12,5],[13,5]]),b=cell(0,0,[[600,600],[601,600]]),c=cell(2,0,[[14,5],[15,5],[900,900]]),e=cell(-1,0,[[-2,5],[-3,5]]);
 const group={userData:{nearBounds:[0,0,10,10]},children:[b,c,a,e]};
 assert.deepEqual(selectValleyCrownCells(group,{maxInstances:5,maxDistanceM:20}),[e,a]);
 assert.deepEqual(selectValleyCrownCells(group,{maxInstances:2,maxDistanceM:20}),[e]);
 assert.deepEqual(selectValleyCrownCells(group,{maxInstances:0,maxDistanceM:20}),[]);
}


// MAYOR-424: a cached parent module must not hide the released crown changes.
// Check the whole entrypoint chain; root and pinned copies exist on the public export only.
{
 const {existsSync}=await import('node:fs');
 const version='mayor441-independent-garden';
 for(const [path,target,count,expectedVersion=version] of [
  ['../web/index.html','world.js',1],
  ['../index.html','world.js',1],
  ['../web/world.js','town.js',1],
  ['../web/town.js','town-civita.js',1],
  ['../.github/citizens-assets/town.js','town-civita.js',1],
  ['../web/town-civita.js','civita-details.js',2,'mayor438-canopy-silhouette'],
  ['../web/civita-details.js','civita-surface-finish.js',1,'mayor436-canopy-finish'],
  ['../web/town-civita.js','civita-buildings.js',1,'mayor437-town-relief'],
  ['../web/town-civita.js','civita-gardens.js',1,'mayor438-canopy-silhouette'],
  ['../web/town-civita.js','civita-public-realm.js',1,'mayor439-realm-continuity'],
  ['../web/civita-details.js','civita-buildings.js',1,'mayor437-town-relief'],
  ['../web/town-civita.js','civita-aerial-court.mjs',1,'mayor429-east-cover'],
  ['../web/town-civita.js','civita-measured-terrain.js',1,'mayor436-canopy-finish'],
  ['../web/civita-measured-terrain.js','civita-continuous-woodland.mjs',1,'mayor435-cliff-relief']
 ]){
  const url=new URL(path,import.meta.url);
  if(!existsSync(url)){assert.ok(path==='../index.html'||path==='../.github/citizens-assets/town.js','missing required cache-chain file '+path);continue;}
  const source=readFileSync(url,'utf8');
  const versions=[...source.matchAll(new RegExp(target.replaceAll('.','\\.')+'\\?v=([a-zA-Z0-9_-]+)','g'))].map(m=>m[1]);
  assert.deepEqual(versions,Array(count).fill(expectedVersion),'stale module chain '+path);
 }
}

// MAYOR-436: shader uses existing per-instance centre, both frequency bands are filtered; roof unchanged.
{
 const {finishCitySurface}=await import('../web/civita-surface-finish.js');
 const compile=kind=>{const m=finishCitySurface(new THREE.MeshStandardMaterial(),kind);const s={vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>'};m.onBeforeCompile(s);return {m,s};};
 const {m,s}=compile('canopy'),roof=compile('roof');
 for(const marker of ['#ifdef USE_INSTANCING','instanceMatrix*cfCentre','modelMatrix*cfCentre','vCityFinish=position','vCityFinishPhase=fract'])assert.ok(s.vertexShader.includes(marker),marker);
 for(const marker of ['varying vec2 vCityFinishPhase','q*5.0+vCityFinishPhase','q*19.0+vCityFinishPhase*3.1','smoothstep(.10,.40,footprint)','smoothstep(.025,.12,footprint)'])assert.ok(s.fragmentShader.includes(marker),marker);
 assert.ok(!roof.s.vertexShader.includes('vCityFinishPhase')&&!roof.s.fragmentShader.includes('vCityFinishPhase'));
 assert.equal(roof.m.customProgramCacheKey(),'civita-finish-248-roof');assert.notEqual(m.customProgramCacheKey(),roof.m.customProgramCacheKey());m.dispose();roof.m.dispose();
 console.log('CIVITA-CANOPY-PHASE-FILTER-OK');
}

// MAYOR-437: relief has exactly the same stone outlines and tile footprint as the colour pass.
{
 const {drawStreetTufa,drawStreetTufaRelief,drawTiles,drawTileRelief}=await import('../web/civita-buildings.js');
 const record=draw=>{const moves=[],rects=[];const g={beginPath(){},closePath(){},fill(){},stroke(){},ellipse(){},moveTo(...p){moves.push(p)},lineTo(...p){moves.push(p)},fillRect(...p){rects.push(p)},createLinearGradient(){return {addColorStop(){}}}};draw(g,1024,1024);return {moves,rects};};
 const wall=record(drawStreetTufa),wallHeight=record(drawStreetTufaRelief),roof=record(drawTiles),roofHeight=record(drawTileRelief);
 assert.ok(wall.moves.length>1000);assert.deepEqual(wall.moves,wallHeight.moves);
 assert.ok(roof.rects.length>100);assert.deepEqual(roof.rects,roofHeight.rects);
 const text=readFileSync(new URL('../web/civita-buildings.js',import.meta.url),'utf8');
 assert.ok(text.includes('canvas.width=canvas.height=512')&&text.includes('t.colorSpace=THREE.NoColorSpace'));
 assert.ok(text.includes('const exteriorRoofMat=roofMat.clone()')&&text.includes('exteriorRoofMat.bumpMap=tileRelief'));
 assert.ok(!text.includes('roofMat.bumpMap=')&&!text.includes('wallMat.bumpMap='));
 console.log('CIVITA-TOWN-SURFACE-RELIEF-OK',wall.moves.length,roof.rects.length);
}

// MAYOR-438: no expanded canopy envelope; actual garden relief normals.
{
 const {treeCanopyRadius}=await import('../web/civita-details.js');
 const {gardenLobeNormal}=await import('../web/civita-gardens.js');
 let recessed=0,tilted=0;
 for(let j=0;j<4096;j++){
  const y=1-2*(j+.5)/4096,a=j*2.399963229728653,h=Math.sqrt(1-y*y),x=h*Math.cos(a),z=h*Math.sin(a);
  const axes=[[.10,.98,.10],[-.87,.22,.42],[.80,.36,-.46],[.30,-.22,.93]];
  let peak=0;for(const v of axes)peak=Math.max(peak,Math.max(0,(x*v[0]+y*v[1]+z*v[2])/Math.hypot(...v))**3);
  const prev=Math.max(.66,Math.min(.99,.69+.29*peak+.017*Math.sin(7*x+3*y)*Math.cos(5*z-2*y)+.022*Math.cos(5*x-6*z+2*y)));
  const r=treeCanopyRadius(x,y,z);assert.ok(r>=.66&&r<=prev+1e-9);if(prev-r>.01)recessed++;
  for(let i=0;i<6;i++){
   const n=gardenLobeNormal(x,y,z,i),dot=n[0]*x+n[1]*y+n[2]*z;
   assert.ok(n.every(Number.isFinite)&&Math.abs(Math.hypot(...n)-1)<1e-10&&dot>0);
   if(dot<.99)tilted++;
  }
 }
 assert.ok(recessed>100&&tilted>100);
 console.log('CIVITA-CANOPY-GARDEN-RELIEF-OK',{recessed,tilted});
}
