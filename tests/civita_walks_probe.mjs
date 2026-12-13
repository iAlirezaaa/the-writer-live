/* MAYOR-084: the walking network stays out of surveyed buildings, joins the bridge to the far belvedere through the gate,
 * and the crowd walks it without leaving it. Usage: node tests/civita_walks_probe.mjs
 */
import assert from 'node:assert/strict';
import {routeClearanceIndex,buildCivitaStreetFurnishing,isMappedWaterWell,cafeFootGround,planCafeTerrace,cafeCanopyRadius,cafeEaveRadius,fixtureGroundSpan,stoopGroundSupport,planStoopGrades,findStoopEntryStrip,ivyApertureIndex,sampleStoopApproach,sampleLateralStoopApproach,sampleStoopFreeSpace,sampleSteppedStoopApproach,sampleTurningStoopApproach} from '../web/civita-street-furnishing.js';
import {buildCivitaDetails} from '../web/civita-details.js';
import {buildCivitaBuildings} from '../web/civita-buildings.js';
import {readFileSync} from 'node:fs';
import {createCivitaCrowd,prepareNetwork,sampleRoute,routeAroundWriterStair,obstacleLateralRoom,createObstacleIndex} from '../web/civita-crowd.js';
import {anchorWriterHome,WRITER_STAIR_ENVELOPE} from '../web/civita-writer-home.js';
import {decodeDem,createHeightSampler,createTerrainSurfaceSampler} from '../web/civita-measured-terrain.js';
const src=readFileSync(new URL('../web/vendor/three.module.js',import.meta.url),'utf8');
const THREE=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const file=n=>new URL('../web/data/'+n,import.meta.url);
const data=JSON.parse(readFileSync(file('civita-dbt.json'),'utf8')),walks=JSON.parse(readFileSync(file('civita-walks.json'),'utf8'));
const buf=g=>{const b=readFileSync(file(g.file));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);};
const inner=decodeDem(buf(data.dem.inner),data.dem.inner,data.dem.encoding),outer=decodeDem(buf(data.dem.outer),data.dem.outer,data.dem.encoding);
const heightAt=createHeightSampler(inner,outer),surfaceHeightAt=createTerrainSurfaceSampler(inner,outer);
let missingSurface=false;const runtimeHeight=(x,z)=>missingSurface?NaN:surfaceHeightAt(x,z);
const inside=(x,z,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;};
const seg=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);};
const gate=walks.passages[0],inPassage=(x,z)=>gate.axis.slice(1).some((b,i)=>seg(x,z,gate.axis[i],b)<gate.width_m/2+.05);
const volumes=data.volumes.filter(v=>v.ring.some(p=>p[0]>-150&&p[0]<190&&p[1]>-125&&p[1]<85));
const solid=(x,z)=>volumes.some(v=>inside(x,z,v.ring))&&!inPassage(x,z);
assert.equal(gate.name,'Porta Santa Maria');assert.ok(gate.length_m>8,'the passage goes through the whole gate block');
let checked=0;
for(const r of walks.routes)if(!r.deck)for(const [x,z] of r.points){checked++;assert.ok(!solid(x,z),`route point inside a building: ${x},${z}`);}
const net=prepareNetwork(walks),far=net.index('Bridge far end'),head=net.index('Bridge head'),porta=net.index('Porta Santa Maria'),square=net.index('Piazza San Donato'),view=net.index('Belvedere');
for(const i of [far,head,porta,square,view])assert.ok(i>=0);
assert.ok(net.route(far,head)?.deck,'bridge deck route');assert.ok(net.route(head,porta)&&net.route(porta,square)&&net.route(square,view));
const through=net.route(porta,square);assert.ok(through.points.some(([x,z])=>inPassage(x,z)),'gate route uses the passage');
const home=anchorWriterHome(data,heightAt),env=WRITER_STAIR_ENVELOPE,cs=Math.cos(home.yawRadians),sn=Math.sin(home.yawRadians);
const stairDistance=(x,z)=>{const lx=(x-home.x)*cs-(z-home.z)*sn,lz=(x-home.x)*sn+(z-home.z)*cs;return Math.hypot(Math.max(env.x0-lx,0,lx-env.x1),Math.max(env.z0-lz,0,lz-env.z1));};
const {routeAroundMeasuredRoot}=await import('../web/civita-tree-route-detour.mjs');
const rootDetour=routeAroundMeasuredRoot(walks,data,surfaceHeightAt);
assert.equal(rootDetour.status,'derived-detour');
assert.equal(rootDetour.changedRoutes,8);
assert.deepEqual(rootDetour.changedIndices,[11,37,86,172,258,261,262,271]);
assert.ok(rootDetour.minRoot>=.9&&rootDetour.minSource>=.55&&rootDetour.maxGrade<=.9);
assert.equal(rootDetour.network.hubs,walks.hubs);
assert.equal(routeAroundMeasuredRoot(walks,data,()=>NaN).network,walks);
for(const [i,r] of walks.routes.entries()){
 const next=rootDetour.network.routes[i];
 if(!rootDetour.changedIndices.includes(i)){assert.equal(next,r);continue;}
 assert.deepEqual(next.points[0].slice(0,2),r.points[0].slice(0,2));assert.deepEqual(next.points.at(-1).slice(0,2),r.points.at(-1).slice(0,2));
 const route=prepareNetwork(rootDetour.network).route(r.a,r.b);
 for(let d=0;d<route.total;d+=.08){
  const q=sampleRoute(route,d),distance=Math.hypot(q.x+28.53,q.z-7.61);
  if(distance<2.5)assert.ok(distance-Math.max(0,q.clear-.8)>=.75-1e-7,'swept lateral clearance around modeled trunk');
 }
}
const {network:detourNetwork,...detourEvidence}=rootDetour;
console.log('CIVITA-MEASURED-ROOT-DETOUR-OK',JSON.stringify(detourEvidence));
const adjusted=routeAroundWriterStair(walks,home,data.volumes,env);
assert.ok(adjusted.shiftedRoutes>0,'baseline walking network needs stair correction');
assert.equal(adjusted.network.hubs,walks.hubs,'surveyed hub identities retained');
assert.equal(adjusted.network.routes.length,walks.routes.length,'all routes retained');
let oldCrossings=0,stairSamples=0,minStair=Infinity;
const scan=(r,fn)=>{for(let i=1;i<r.points.length;i++){const a=r.points[i-1],b=r.points[i],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.10));for(let j=0;j<=n;j++){const f=j/n;fn(a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f);}}};
for(let i=0;i<walks.routes.length;i++){
 const before=walks.routes[i],after=adjusted.network.routes[i];if(before.deck){assert.equal(before,after,'measured bridge untouched');continue;}
 if(before===after)continue;
 scan(before,(x,z)=>{if(stairDistance(x,z)<1e-8)oldCrossings++;});
 for(const p of after.points)assert.ok(!solid(p[0],p[1]),'adjusted point remains outside surveyed buildings');
 scan(after,(x,z)=>{const d=stairDistance(x,z);if(d<3){stairSamples++;minStair=Math.min(minStair,d);assert.ok(d>=.35,'route clears exterior stair and landing');assert.ok(!solid(x,z),'adjusted nearby segment does not cut through a surveyed wall');}});
}
assert.ok(oldCrossings>0&&stairSamples>0,'real stair overlap reproduced');
const crowd=createCivitaCrowd(THREE,new THREE.Group(),adjusted.network,{maxPeople:110,heightAt:runtimeHeight,seated:[],seed:5});
assert.equal(crowd.count,110);
crowd.update(1,0);
let t=0,moved=0,inWall=0,samples=0,onBridge=0,inTown=0,deckContacts=0,groundContacts=0;const before=crowd.people.map(p=>[p.x,p.z]);
for(let k=0;k<3000;k++){t+=.1;crowd.update(1,t);if(k%10)continue;for(const p of crowd.people){if(!p.visible||!p.moving)continue;samples++;assert.ok(Number.isFinite(p.x+p.y+p.z));const q=sampleRoute(p.party.route,p.party.at-p.back);const expected=q.y??surfaceHeightAt(p.x,p.z);assert.ok(Number.isFinite(expected)&&Math.abs(p.y-expected)<1e-8,'live ground or explicit deck contact');if(q.y!=null)deckContacts++;else groundContacts++;if(p.x>-140&&solid(p.x,p.z))inWall++;assert.ok(stairDistance(p.x,p.z)>=.25,'walker body clears added stair');if(p.x<-126)onBridge++;else inTown++;}}
crowd.people.forEach((p,i)=>{if(Math.hypot(p.x-before[i][0],p.z-before[i][1])>1)moved++;});
assert.ok(samples>5000);assert.equal(inWall,0,'nobody walks inside a building');assert.ok(onBridge>100&&inTown>1000);assert.ok(moved>30);
console.log('CIVITA-WALKS-OK',JSON.stringify({routes:walks.routes.length,hubs:walks.hubs.length,checked,samples,onBridge,inTown,moved,offset:walks.osm_offset,gate:gate.length_m,oldCrossings,stairSamples,minStair,shiftedRoutes:adjusted.shiftedRoutes,modifiedRoutes:adjusted.modifiedRoutes}));

assert.ok(deckContacts>0&&groundContacts>0,'both elevation branches exercised');
const grounded=crowd.people.filter(p=>p.visible&&p.moving&&sampleRoute(p.party.route,p.party.at-p.back).y==null);
assert.ok(grounded.length>0);missingSurface=true;crowd.update(1,t);assert.ok(grounded.every(p=>!p.visible&&!p.moving),'missing ground hides moving figures, not stale height');
missingSurface=false;crowd.update(1,t);assert.ok(grounded.every(p=>p.visible&&p.moving),'valid height recovers the same agents');
console.log('CIVITA-RUNTIME-SURFACE-WALK-OK',JSON.stringify({groundContacts,deckContacts,recovered:grounded.length}));

// The Pages gate runs this independent contact regression as well.
await import('./civita_furnishing_contact_probe.mjs');

const synthetic=routeClearanceIndex({routes:[{points:[[0,0,2],[8,8,2],[8,8,2]]}]});
assert.equal(synthetic(4,4,.1),false);assert.equal(synthetic(4,5,.6),true);
assert.equal(synthetic(8.3,8,.4),false);assert.equal(synthetic(-.2,0,.3),false);
assert.ok(Math.abs(obstacleLateralRoom(0,0,3,[{x:2,z:0,r:.5}])-1.15)<1e-9);
assert.equal(obstacleLateralRoom(0,0,3,[{x:.2,z:0,r:.5}]),0);
const furnitureModel=buildCivitaBuildings(THREE,new THREE.Group(),data,heightAt,{home,passages:walks.passages||[]});
const [odx,odz]=walks.osm_offset,aligned={...data,places:data.places.map(q=>({...q,x:q.x+odx,z:q.z+odz})),paths:data.paths.map(q=>({...q,points:q.points.map(v=>[v[0]+odx,v[1]+odz,...v.slice(2)])}))};
const actualSourceBefore=JSON.stringify(aligned);
const installed=buildCivitaStreetFurnishing(THREE,new THREE.Group(),aligned,heightAt,{doors:furnitureModel.doors,windows:furnitureModel.windows,passages:walks.passages||[],walkNetwork:adjusted.network,surfaceHeightAt,diagnoseFreeSpace:true});
// F-120: a restaurant's name cannot create a well. Keep real source checks
// separate from the synthetic geometry fixture used by the contact regressions.
const restaurant=aligned.places.find(p=>p.id==='node/10000656998');
assert.equal(restaurant.name,'il pozzo dei desideri');assert.equal(restaurant.kind,'restaurant');
assert.equal(isMappedWaterWell(restaurant),false);
assert.equal(isMappedWaterWell({name:'Pozzo antico'}),false);
assert.equal(isMappedWaterWell({name:'Well cafe',kind:'cafe'}),false);
assert.equal(isMappedWaterWell({tags:{amenity:'drinking_water'}}),false);
assert.equal(isMappedWaterWell({kind:'water_well'}),true);
assert.equal(isMappedWaterWell({tags:{man_made:'water_well'}}),true);
assert.equal(installed.counts.well,false);assert.equal(installed.layer.getObjectByName('civita-well'),undefined);
assert.ok(installed.terraces.some(t=>t.sourceId===restaurant.id),'the restaurant retains a supported cafe layout');
assert.equal(JSON.stringify(aligned),actualSourceBefore,'source places and measured data stay unchanged');
const syntheticWellHeight=(x,z)=>.12*x-.07*z;
const wellFixture=buildCivitaStreetFurnishing(THREE,new THREE.Group(),{volumes:[],paths:[],places:[{
 id:'fixture/explicit-water-well',name:'Synthetic geometry fixture',x:50,z:0,tags:{man_made:'water_well'}
}]},syntheticWellHeight,{surfaceHeightAt:syntheticWellHeight});
assert.equal(wellFixture.counts.well,true);
assert.equal(wellFixture.layer.getObjectByName('civita-well').userData.sourceId,'fixture/explicit-water-well');
console.log('CIVITA-WELL-SOURCE-GATE-OK',JSON.stringify({actualWell:installed.counts.well,restaurantSource:restaurant.id,syntheticWell:wellFixture.counts.well}));
const routeClear=routeClearanceIndex(adjusted.network);
const segments=adjusted.network.routes.flatMap(q=>q.points.slice(1).map((b,i)=>[q.points[i],b]));
assert.ok(installed.terraces.length>0);
for(const t of installed.terraces){const footprintRadius=cafeCanopyRadius(t.x,t.z,aligned.volumes);assert.equal(t.canopyRadius,cafeEaveRadius(t,aligned.volumes,footprintRadius));assert.ok(t.canopyRadius<=footprintRadius);}
assert.equal(installed.counts.parasols+installed.counts.unshadedTerraces,installed.terraces.length);
const parasolMesh=installed.layer.getObjectByName('civita-parasols'),parasolMatrix=new THREE.Matrix4();
assert.equal(parasolMesh.count,installed.counts.parasols);
for(let i=0;i<parasolMesh.count;i++){parasolMesh.getMatrixAt(i,parasolMatrix);assert.ok(Math.abs(parasolMatrix.elements[5]-1)<1e-7,'canopy height and pole contact retained when radius shrinks');}
assert.equal(installed.counts.routeConflictObjects,0,'installed furniture leaves 0.55m route shoulder');
for(const o of installed.obstacles){
 assert.ok(routeClear(o.x,o.z,o.r+.55),'object clears adjusted network');
 assert.ok(!segments.some(([a,b])=>seg(o.x,o.z,a,b)<o.r+.55-1e-9),'independent brute-force segment check');
}
console.log('CIVITA-INSTALLED-FURNITURE-CLEARANCE-OK',JSON.stringify({obstacles:installed.obstacles.length,counts:installed.counts}));


// MAYOR-091: compact/rotated layouts and real installed-object dynamic clearance.
const compact=planCafeTerrace(0,0,()=>0,()=>false,{yaw:Math.PI/2,compact:true});
assert.equal(compact.tables.length,1);assert.equal(compact.chairs.length,2);assert.equal(compact.chairLegs.length,8);
assert.ok(Math.abs(compact.tables[0].x)<1e-8&&Math.abs(compact.tables[0].z+.8)<1e-8);
const planterClear=(x,z,r)=>routeClear(x,z,r+.55)&&installed.obstacles.every(o=>Math.hypot(x-o.x,z-o.z)>=r+o.r+.08);
const details=buildCivitaDetails(THREE,new THREE.Group(),data,heightAt,{doors:furnitureModel.doors,passages:walks.passages,surfaceHeightAt,planterClear});
const planters=details.street.planterObstacles,plants=details.layer.getObjectByName('civita-door-plants');
assert.ok(planters.length>0);assert.equal(planters.length,plants.count);
const pm=new THREE.Matrix4(),pp=new THREE.Vector3(),pq=new THREE.Quaternion(),ps=new THREE.Vector3();
for(let i=0;i<planters.length;i++){
 const o=planters[i];plants.getMatrixAt(i,pm);pm.decompose(pp,pq,ps);
 assert.ok(Math.hypot(pp.x-o.x,pp.z-o.z)<1e-4&&o.r>=.42*ps.x-1e-6);
 assert.ok(planterClear(o.x,o.z,o.r));
 assert.ok(!segments.some(([a,b])=>seg(o.x,o.z,a,b)<o.r+.55-1e-9));
 assert.ok(planters.slice(0,i).every(q=>Math.hypot(q.x-o.x,q.z-o.z)>=q.r+o.r+.08));
}
const allObstacles=[...installed.obstacles,...planters];
console.log('CIVITA-DOOR-PLANTER-CLEARANCE-OK',planters.length,details.counts.plantersOmitted);
const index=createObstacleIndex(allObstacles);
let candidates=0,fullScans=0;
for(const route of adjusted.network.routes)for(const [x,z,clear] of route.points){
 const room=Math.max(0,clear-.8),local=index.query(x,z,room+.35);
 assert.ok(Math.abs(obstacleLateralRoom(x,z,room,local)-obstacleLateralRoom(x,z,room,allObstacles))<1e-8);
 candidates+=local.length;fullScans+=allObstacles.length;
}
assert.ok(candidates<fullScans/4,'spatial query materially reduces candidate checks');
const actual=createCivitaCrowd(THREE,new THREE.Group(),adjusted.network,{maxPeople:110,heightAt:surfaceHeightAt,obstacles:allObstacles,seated:installed.seats,seed:5});
let movingSamples=0,standingSamples=0,minClearance=Infinity;
for(let i=0;i<=1200;i++){
 actual.update(1,i*.1);
 if(i%10)continue;
 for(const p of actual.people)if(p.visible){
  if(p.moving)movingSamples++;else standingSamples++;
  let nearest=Infinity;
  for(const o of allObstacles)nearest=Math.min(nearest,Math.hypot(p.x-o.x,p.z-o.z)-o.r);
  minClearance=Math.min(minClearance,nearest);
  assert.ok(nearest>=.35-1e-7,'visible pedestrian clears modeled obstacle radius');
 }
}
assert.ok(movingSamples>1000&&standingSamples>0);
assert.ok(installed.terraces.length>=5,'do not regress the prior installed terrace count');
console.log('CIVITA-DYNAMIC-FURNITURE-OK',JSON.stringify({movingSamples,standingSamples,minClearance,candidates,fullScans,terraces:installed.terraces.map(t=>({name:t.name,compact:t.compact,yaw:t.yaw,displacementM:t.displacementM}))}));

console.log('CIVITA-EAVE-INSTALLED-OK',JSON.stringify(installed.terraces.map(t=>({name:t.name,footprintRadius:cafeCanopyRadius(t.x,t.z,aligned.volumes),eaveRadius:t.canopyRadius}))));

 // MAYOR-110: fixture base reaches all sampled rendered ground corners, top stays level.
{
 const synthetic=(x,z)=>.2*x-.1*z;
 const span=fixtureGroundSpan(synthetic,0,0,.2,1);
 assert.ok(Math.abs(span.bottom-(-.085))<1e-9);
 assert.ok(Math.abs(span.top-1.06)<1e-9);
 assert.equal(fixtureGroundSpan((x,z)=>x>0?NaN:0,0,0,.2,1),null);
 const matrix=new THREE.Matrix4(),position=new THREE.Vector3(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3();
 let contacts=0;
 for(const [name,r,h] of [['civita-piazza-bollards',.2,1],['civita-flag-poles',.05,8.4]]){
  const mesh=installed.layer.getObjectByName(name);assert.ok(mesh);
  for(let i=0;i<mesh.count;i++){
   mesh.getMatrixAt(i,matrix);matrix.decompose(position,rotation,scale);
   const s=fixtureGroundSpan(surfaceHeightAt,position.x,position.z,r,h);
   assert.ok(s);assert.ok(Math.abs(position.y-scale.y/2-s.bottom)<1e-4);
   assert.ok(Math.abs(position.y+scale.y/2-s.top)<1e-4);contacts++;
  }
 }
 assert.ok(contacts>0);
 console.log('CIVITA-RENDERED-FIXTURE-BASES-OK',contacts);
}

 // MAYOR-111: rotated footprint and actual instance support.
{
 const tread={x:0,z:0,y:1,yaw:Math.PI/2,sx:2,sy:.14,sz:.4};
 const a=stoopGroundSupport((x,z)=>.3*z,tread);
 assert.equal(a.covered,true);assert.equal(a.validSamples,15);
 assert.ok(Math.abs(a.top-1.07)<1e-9&&Math.abs(a.bottom+.325)<1e-9);
 assert.equal(a.buried,false);
 assert.equal(stoopGroundSupport(()=>2,tread).buried,true);
 assert.equal(stoopGroundSupport(()=>NaN,tread).covered,false);
 // A quarter-width low point is missed by the 10-division-only grid;
 // the union must retain it alongside the denser samples.
 const quarter=stoopGroundSupport((x,z)=>Math.abs(z-.5)<1e-7&&Math.abs(x)<1e-7?-.8:0,tread,true);
 assert.equal(quarter.validSamples,83);assert.ok(Math.abs(quarter.bottom+.825)<1e-9);
 const mesh=installed.layer.getObjectByName('civita-door-stoops'),matrix=new THREE.Matrix4();
 const pos=new THREE.Vector3(),rot=new THREE.Quaternion(),scale=new THREE.Vector3();
 assert.equal(mesh.count,installed.counts.stoops*3);
 assert.ok(mesh.count>0);let covered=0,buried=0,missing=0;
 for(let i=0;i<mesh.count;i++){
  mesh.getMatrixAt(i,matrix);matrix.decompose(pos,rot,scale);
  const yaw=new THREE.Euler().setFromQuaternion(rot,'YXZ').y;
  const top=pos.y+scale.y/2;
  const profile=installed.layer.userData.stoopGradeProfiles[Math.floor(i/3)];
  const dense=Boolean(profile?.installedNarrow);
  const expected=stoopGroundSupport(surfaceHeightAt,{x:pos.x,z:pos.z,y:top-.07,yaw,sx:scale.x,sy:.14,sz:scale.z},dense);
  assert.ok(Math.abs(pos.y-scale.y/2-expected.bottom)<2e-4,'actual instance reaches sampled rendered terrain');
  if(dense){
   assert.equal(expected.validSamples,83);
   assert.ok(expected.covered&&!expected.buried&&expected.maxGround<=top-.0115);
   assert.ok(Math.abs(top-profile.installedNarrow.tops[i%3])<2e-4);
   assert.ok(Math.abs(scale.x-profile.installedNarrow.width)<2e-4);
  }
  if(expected.covered)covered++;else missing++;
  if(expected.buried)buried++;
 }
 // Coverage classification can differ at exact DEM boundaries after float32 instance rounding.
 assert.equal(covered+missing,mesh.count);
 console.log('CIVITA-STOOP-SURFACE-OK',JSON.stringify({treads:mesh.count,covered,missing,buried,extended:installed.counts.stoopTreadsExtended}));
}

// MAYOR-112/F-120: actual tread interference, plus synthetic tagged well support.
{
 const tread={x:0,z:0,y:1,yaw:0,sx:2,sy:.14,sz:.4};
 assert.equal(stoopGroundSupport(()=>2,tread).interference,'fully-buried');
 assert.equal(stoopGroundSupport(x=>x+1,tread).interference,'partial');
 assert.equal(stoopGroundSupport(()=>0,tread).interference,'clear');
 assert.equal(stoopGroundSupport(x=>x>0?NaN:2,tread).interference,'incomplete');
 const categories=installed.counts.stoopInterference;
 assert.equal(Object.values(categories).reduce((a,b)=>a+b,0),installed.counts.stoops*3);
 assert.equal(categories.incomplete,installed.counts.stoopTreadsUnverified);
 const well=wellFixture.layer.getObjectByName('civita-well');assert.ok(well);
 const support=fixtureGroundSpan(syntheticWellHeight,well.position.x,well.position.z,.9,.9);
 assert.equal(well.userData.renderedSupportVerified,Boolean(support));
 if(support){
  wellFixture.layer.updateMatrixWorld(true);
  const wall=new THREE.Box3().setFromObject(well.getObjectByName('civita-well-masonry'));
  assert.ok(Math.abs(wall.min.y-support.bottom)<1e-6);
  assert.ok(Math.abs(wall.max.y-support.top)<1e-6);
 }
 console.log('CIVITA-WELL-AND-STOOP-CLASSIFICATION-OK',JSON.stringify({categories,wellSupported:!!support,wellSupport: support}));
}

// MAYOR-113: installed café legs and poles must reach the rendered ground, not just the DEM interpolator.
{
 const m=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
 let contacts=0,maxSourceDelta=0,footprintSamples=0,maxFootprintDrop=0;
 for(const name of ['civita-cafe-table-legs','civita-cafe-chair-legs','civita-parasol-poles']){
  const mesh=installed.layer.getObjectByName(name);assert.ok(mesh);
  for(let i=0;i<mesh.count;i++){
   mesh.getMatrixAt(i,m);m.decompose(p,q,s);
   const h=surfaceHeightAt(p.x,p.z);
   assert.ok(Number.isFinite(h));
   const r=name==='civita-cafe-table-legs'?.06:name==='civita-cafe-chair-legs'?.0225:.03;
   const span=cafeFootGround(surfaceHeightAt,p.x,p.z,r);
   assert.ok(span,name+' complete sampled footprint');
   assert.ok(Math.abs(p.y-s.y/2-(span.min-.015))<2e-4,name+' ground contact');
   for(const dx of [-r,0,r])for(const dz of [-r,0,r]){
    assert.ok(p.y-s.y/2<surfaceHeightAt(p.x+dx,p.z+dz)+2e-4);footprintSamples++;
   }
   maxFootprintDrop=Math.max(maxFootprintDrop,h-span.min);
   maxSourceDelta=Math.max(maxSourceDelta,Math.abs(h-heightAt(p.x,p.z)));contacts++;
  }
 }
 assert.ok(contacts>0);
 console.log('CIVITA-CAFE-RENDERED-CONTACT-OK',JSON.stringify({contacts,footprintSamples,maxFootprintDrop,maxSourceDelta,terraces:installed.terraces.length}));
}

// MAYOR-115: group grading, bounded by the existing interpretive door datum.
{
 const treads=[0,1,2].map(i=>({x:0,z:i*.32,y:.92-i*.13,yaw:0,sx:1,sy:.14,sz:.3}));
 const plan=planStoopGrades((x,z)=>.80,1,treads);
 assert.equal(plan.status,'raised');assert.ok(plan.treads.every(t=>t.covered&&!t.buried));
 for(let i=0;i<3;i++){const prev=i?plan.treads[i-1].top:1;assert.ok(prev-plan.treads[i].top>=-1e-8&&prev-plan.treads[i].top<=.19+1e-8);}
 // High middle tread requires outward propagation, not a false infeasible result.
 const propagated=planStoopGrades((x,z)=>z>.17&&z<.48?.98:.5,1,treads);
 assert.equal(propagated.status,'raised');
 assert.ok(Math.abs(propagated.treads[2].top-.80)<1e-8,'outer tread lifted to bound the drop');
 assert.ok(propagated.treads.every(t=>t.covered&&!t.buried));
 assert.equal(planStoopGrades(()=>1.1,1,treads).status,'infeasible');
 assert.equal(planStoopGrades(()=>NaN,1,treads).status,'incomplete');
 assert.equal(planStoopGrades(()=>.6,1,treads).status,'unchanged');
 const groups=installed.counts.stoopGradeGroups;
 assert.equal(Object.values(groups).reduce((a,b)=>a+b,0),installed.counts.stoops);
 const profiles=installed.layer.userData.stoopGradeProfiles;
 const mesh=installed.layer.getObjectByName('civita-door-stoops'),m=new THREE.Matrix4(),pos=new THREE.Vector3(),rot=new THREE.Quaternion(),scale=new THREE.Vector3();
 assert.equal(profiles.length,installed.counts.stoops);
 let raised=0;
 for(const profile of profiles){
  if(profile.status!=='raised')continue;raised++;
  for(let i=0;i<3;i++){
   mesh.getMatrixAt(profile.first+i,m);m.decompose(pos,rot,scale);
   const top=pos.y+scale.y/2,prev=i?profile.tops[i-1]:profile.thresholdY;
   assert.ok(Math.abs(top-profile.tops[i])<2e-4);
   assert.ok(prev-top>=-2e-4&&prev-top<=.1902);
   const yaw=new THREE.Euler().setFromQuaternion(rot,'YXZ').y;
   const support=stoopGroundSupport(surfaceHeightAt,{x:pos.x,z:pos.z,y:top-.07,yaw,sx:scale.x,sy:.14,sz:scale.z});
   assert.ok(support.covered&&support.maxGround<=top-.0095,'raised tread clears sampled terrain');
  }
 }
 assert.equal(raised,groups.raised);
 console.log('CIVITA-STOOP-GRADE-GROUPS-OK',JSON.stringify(groups),JSON.stringify(installed.counts.stoopInterference));
}

 // MAYOR-117: diagnose the unresolvable profiles without changing any surveyed datum.
 {
 const profiles=installed.layer.userData.stoopGradeProfiles;
 const bad=profiles.filter(p=>p.status==='infeasible');
 assert.equal(bad.length,installed.counts.stoopGradeGroups.infeasible);
 for(const p of profiles){
  assert.ok([p.doorX,p.doorY,p.doorZ,p.yaw,p.thresholdY].every(Number.isFinite));
  assert.ok(Math.abs(p.thresholdY-p.doorY-.13)<1e-9);
  assert.equal(p.groundMax.length,3);
  if(p.status==='incomplete'){assert.equal(p.aboveDoorM,null);continue;}
  assert.ok(p.groundMax.every(Number.isFinite));
  assert.ok(Math.abs(p.aboveDoorM-Math.max(0,...p.groundMax.map(y=>y+.01-p.thresholdY)))<1e-9);
 }
 assert.ok(bad.length>0&&bad.every(p=>p.aboveDoorM>0));
 console.log('CIVITA-STOOP-DOOR-EXCESS-OK',JSON.stringify({groups:bad.length,min:Math.min(...bad.map(p=>p.aboveDoorM)),max:Math.max(...bad.map(p=>p.aboveDoorM)),over19cm:bad.filter(p=>p.aboveDoorM>.19).length}));
 }
 // All side returns attach to the slab and front rail in the rotated world frame.
 {
 const layer=installed.layer,slabs=layer.getObjectByName('civita-balcony-slabs'),front=layer.getObjectByName('civita-balcony-rails'),sides=layer.getObjectByName('civita-balcony-side-rails');
 const n=installed.counts.balconies;assert.ok(n>0);assert.equal(slabs.count,n);assert.equal(sides.count,n*6);
 const m=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
 const read=(mesh,i)=>{mesh.getMatrixAt(i,m);m.decompose(p,q,s);return {p:p.clone(),q:q.clone(),s:s.clone()};};
 for(let i=0;i<n;i++){
  const slab=read(slabs,i),rail=read(front,n*7+i),inv=slab.q.clone().invert();
  for(let j=0;j<6;j++){
   const piece=read(sides,i*6+j),local=piece.p.clone().sub(slab.p).applyQuaternion(inv);
   assert.ok(Math.abs(local.x)+piece.s.x/2<=slab.s.x/2+1e-5);
   assert.ok(Math.abs(local.z)+piece.s.z/2<=slab.s.z/2+1e-5);
   if(j%3===0){
    const frontLocal=rail.p.clone().sub(piece.p).applyQuaternion(inv);
    assert.ok(Math.abs(frontLocal.z)<(piece.s.z+rail.s.z)/2);
    assert.ok(Math.abs(frontLocal.x)<(piece.s.x+rail.s.x)/2);
    assert.ok(Math.abs(frontLocal.y)<(piece.s.y+rail.s.y)/2);
   }else{
    assert.ok(piece.p.y-piece.s.y/2<=slab.p.y+slab.s.y/2+1e-5);
    assert.ok(piece.p.y+piece.s.y/2>=rail.p.y-rail.s.y/2-1e-5);
   }
  }
 }
 console.log('CIVITA-BALCONY-RETURNS-OK',n,sides.count);
 }

// MAYOR-119: every projecting window box has two bearings and masonry plates.
{
 const layer=installed.layer,boxes=layer.getObjectByName('civita-window-boxes'),brackets=layer.getObjectByName('civita-window-box-brackets');
 assert.ok(boxes.count>0);assert.equal(brackets.count,boxes.count*4);
 const m=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
 const read=(mesh,i)=>{mesh.getMatrixAt(i,m);m.decompose(p,q,s);return {p:p.clone(),q:q.clone(),s:s.clone()};};
 for(let i=0;i<boxes.count;i++){
  const box=read(boxes,i),inv=box.q.clone().invert();
  for(let j=0;j<4;j+=2){
   const bar=read(brackets,i*4+j),plate=read(brackets,i*4+j+1);
   const a=bar.p.clone().sub(box.p).applyQuaternion(inv),b=plate.p.clone().sub(box.p).applyQuaternion(inv);
   assert.ok(Math.abs(a.x)+bar.s.x/2<.525);
   assert.ok(a.y+bar.s.y/2>-.10-1e-5&&a.y-bar.s.y/2<-.10);
   assert.ok(a.z+bar.s.z/2>-.12&&a.z+bar.s.z/2<.12);
   assert.ok(a.z-bar.s.z/2<-.28&&b.z-plate.s.z/2<-.28);
   assert.ok(Math.abs(a.z-b.z)<(bar.s.z+plate.s.z)/2);
   assert.ok(Math.abs(a.y-b.y)<(bar.s.y+plate.s.y)/2);
  }
 }
 console.log('CIVITA-WINDOW-BOX-BEARINGS-OK',boxes.count,brackets.count);
}

 // MAYOR-120: sampled entry strip alternatives are diagnostics, never installed stairs.
 {
 const door={x:0,z:0,y:1,yaw:0};
 const old=[0,1,2].map(i=>({x:0,z:.5+i*.32,y:.92-i*.13,yaw:0,sx:1.5+i*.2,sy:.14,sz:.34}));
 const h=(x,z)=>x>.6?1.2:.60;
 assert.equal(planStoopGrades(h,door.y,old).status,'infeasible');
 assert.equal(findStoopEntryStrip(h,door,old).status,'sampled-candidate');
 assert.equal(findStoopEntryStrip(h,door,old,()=>true).status,'no-sampled-candidate');
 assert.equal(findStoopEntryStrip(()=>NaN,door,old).status,'no-sampled-candidate');
 assert.equal(findStoopEntryStrip(()=>0,door,old).status,'no-sampled-candidate');
 const profiles=installed.layer.userData.stoopGradeProfiles;
 const bad=profiles.filter(p=>p.status==='infeasible');
 let candidates=0;
 for(const p of bad){
  assert.ok(p.entryStrip);
  if(p.entryStrip.status==='sampled-candidate'){
   candidates++;assert.ok(p.entryStrip.width===.8&&Math.abs(p.entryStrip.offset)+.4<=.56);
   assert.ok(p.entryStrip.firstDrop<=.19+1e-9&&p.entryStrip.outerDropMin>=-1e-8&&p.entryStrip.outerDropMax<=.19+1e-8);
  }else assert.equal(p.entryStrip.status,'no-sampled-candidate');
 }
 assert.equal(candidates,installed.counts.stoopEntryStripCandidates);
 console.log('CIVITA-STOOP-ENTRY-STRIPS-OK',JSON.stringify({checked:bad.length,candidates}));
 const well=wellFixture.layer.getObjectByName('civita-well');
 well.updateMatrixWorld(true);
 const arch=well.getObjectByName('civita-well-iron-arch'),pulley=well.getObjectByName('civita-well-pulley'),hanger=well.getObjectByName('civita-well-pulley-hanger');
 assert.ok(arch&&pulley&&hanger);
 const bb=o=>new THREE.Box3().setFromObject(o),hb=bb(hanger),pb=bb(pulley);
 assert.ok(hb.min.y<pb.max.y&&hb.max.y>pb.max.y);
 const ray=new THREE.Raycaster(new THREE.Vector3(well.position.x,well.position.y+3.7,well.position.z),new THREE.Vector3(0,-1,0));
 const crown=ray.intersectObject(arch,false)[0];assert.ok(crown&&hb.max.y>crown.point.y-.065);
 assert.ok(hb.max.y<=bb(arch).max.y+1e-6);
 console.log('CIVITA-WELL-PULLEY-HANGER-OK');
 }

 // MAYOR-121: yaw-aware clearance; all installed ivy disks clear modeled openings.
 {
 const w={x:10,y:2,z:-4,yaw:Math.PI/2,w:.92,h:1.42};
 const d={x:-5,y:0,z:9,yaw:0};
 const hits=ivyApertureIndex([d],[w]);
 assert.equal(hits(10.12,2.7,-4,.15),true);
 assert.equal(hits(10.12,2.7,-4.8,.15),false);
 assert.equal(hits(10.12,3.7,-4,.15),false);
 assert.equal(hits(11,2.7,-4,.15),false);
 assert.equal(hits(-5,1,9.1,.15),true);
 assert.equal(hits(-5,1,9.8,.15),false);
 const ivy=installed.layer.getObjectByName('civita-ivy');
 const check=ivyApertureIndex(furnitureModel.doors,furnitureModel.windows);
 const m=new THREE.Matrix4(),v=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
 assert.equal(ivy.count,installed.counts.ivy);
 assert.ok(ivy.count>0&&installed.counts.ivyApertureExcluded>0);
 for(let i=0;i<ivy.count;i++){ivy.getMatrixAt(i,m);m.decompose(v,q,s);assert.ok(!check(v.x,v.y,v.z,.15*s.x-1e-6),'ivy disk clears the modeled aperture');}
 console.log('CIVITA-IVY-APERTURES-OK',JSON.stringify({retained:ivy.count,excluded:installed.counts.ivyApertureExcluded}));
 }

// MAYOR-141: opening the writer's existing cutaway hides only its own exterior
// ivy. Every matrix and colour must return exactly when the house closes.
{
 const ivy=installed.layer.getObjectByName('civita-ivy'),ids=ivy.userData.sourceVolumeIds;
 const sourceIds=new Set(data.volumes.map(v=>v.id));
 assert.equal(ids.length,ivy.count);assert.ok(ids.every(id=>sourceIds.has(id)));
 const own=ids.map((id,i)=>id===home.volumeId?i:-1).filter(i=>i>=0),ownSet=new Set(own);
 assert.ok(own.length>0&&own.length<ivy.count,'actual writer volume has exterior ivy among other buildings');
 const original=ivy.instanceMatrix.array.slice(),colours=ivy.instanceColor.array.slice(),count=ivy.count;
 const other=[];installed.layer.traverse(o=>{if(o.isInstancedMesh&&o!==ivy)other.push({mesh:o,matrix:o.instanceMatrix.array.slice(),colour:o.instanceColor?.array.slice()});});
 const unchangedOthers=()=>{for(const saved of other){assert.deepEqual(saved.mesh.instanceMatrix.array,saved.matrix);if(saved.colour)assert.deepEqual(saved.mesh.instanceColor.array,saved.colour);}assert.deepEqual(ivy.instanceColor.array,colours);assert.equal(ivy.count,count);assert.equal(installed.counts.ivy,count);};
 for(let cycle=0;cycle<3;cycle++){
  assert.equal(installed.setHomeCut(true,home),own.length);assert.equal(installed.counts.ivyHomeCutHidden,own.length);
  for(let i=0;i<ivy.count;i++)for(let j=0;j<16;j++)assert.equal(ivy.instanceMatrix.array[i*16+j],ownSet.has(i)&&j<12?0:original[i*16+j],'only exact home-owned leaf matrices change');
  const hidden=ivy.instanceMatrix.array.slice();assert.equal(installed.setHomeCut(true,home),own.length);assert.deepEqual(ivy.instanceMatrix.array,hidden,'repeated cut is idempotent');
  unchangedOthers();assert.equal(installed.setHomeCut(false,home),0);
  assert.deepEqual(new Uint8Array(ivy.instanceMatrix.array.buffer),new Uint8Array(original.buffer),'outdoor ivy restores byte-for-byte');unchangedOthers();
 }
 installed.setHomeCut(true,home);
 assert.equal(installed.setHomeCut(true,{...home,volumeId:'unmapped-volume'}),0,'nearby coordinates cannot select leaves without source identity');
 assert.deepEqual(ivy.instanceMatrix.array,original);assert.equal(installed.setHomeCut(true,{x:home.x,z:home.z}),0);
 installed.setHomeCut(false,home);assert.equal(installed.counts.ivyHomeCutHidden,0);unchangedOthers();
 console.log('CIVITA-HOME-IVY-CUTAWAY-OK',JSON.stringify({volumeId:home.volumeId,hidden:own.length,retained:count-own.length,repeatedCycles:3,otherInstanceBatches:other.length,restoredBytes:original.byteLength}));
}

 // MAYOR-122: sampled continuation evidence is separate from installed geometry.
 {
 const profile={doorX:0,doorZ:0,yaw:0,entryStrip:{status:'sampled-candidate',width:.8,offset:0,tops:[.8,.7,.6]}};
 const near=(x,z)=>z>=1.81-1e-9;
 assert.equal(sampleStoopApproach(()=>.6,profile,near).status,'sampled-route-contact');
 assert.equal(sampleStoopApproach(()=>NaN,profile,near).status,'missing-terrain');
 assert.equal(sampleStoopApproach(()=>.6,profile,near,(x,z)=>z>1.5).status,'blocked');
 assert.equal(sampleStoopApproach(x=>.6+x*.3,profile,near).status,'cross-grade');
 assert.equal(sampleStoopApproach((x,z)=>.6+(z-1.31)*.4,profile,near).status,'longitudinal-grade');
 assert.equal(sampleStoopApproach(()=>.6,profile,()=>false).status,'no-route-within-3m');
 assert.equal(sampleStoopApproach(()=>.2,profile,near).status,'outer-step');
 const candidates=installed.layer.userData.stoopGradeProfiles.filter(p=>p.entryStrip?.status==='sampled-candidate');
 assert.equal(candidates.length,Object.values(installed.counts.stoopApproaches).reduce((a,b)=>a+b,0));
 for(const p of candidates)assert.ok(p.approach?.status);
 console.log('CIVITA-STOOP-APPROACH-DIAGNOSTICS-OK',JSON.stringify(installed.counts.stoopApproaches));
 const bodies=installed.layer.getObjectByName('civita-cat-bodies'),m=new THREE.Matrix4(),v=new THREE.Vector3();
 assert.equal(bodies.count,installed.counts.cats);
 // Instance matrices quantize X/Z and Y to float32; compare with a 1mm tolerance.
 let maxError=0;
 for(let i=0;i<bodies.count;i++){bodies.getMatrixAt(i,m);v.setFromMatrixPosition(m);const error=Math.abs(v.y-.16-surfaceHeightAt(v.x,v.z));assert.ok(Number.isFinite(error)&&error<.001,'cat proxy centre follows rendered ground: '+error);maxError=Math.max(maxError,error);}
 console.log('CIVITA-CAT-SURFACE-CENTRES-OK',bodies.count,installed.counts.catGroundMissing,maxError);
 }

// MAYOR-126: full-width dogleg diagnostics, no installed routes.
{
 const p={doorX:0,doorZ:0,yaw:0,entryStrip:{status:'sampled-candidate',width:.8,offset:0,tops:[.8,.7,.65]}};
 const target=(x,z)=>x>.65&&z>2;
 assert.equal(sampleStoopApproach(()=>.6,p,target).status,'no-route-within-3m');
 const q=sampleLateralStoopApproach(()=>.6,p,target);
 assert.equal(q.status,'sampled-dogleg-contact');assert.ok(q.distance<=3&&q.angleDeg>0);
 assert.equal(sampleLateralStoopApproach(()=>.6,p,target,(x,z)=>x>.3).status,'no-sampled-dogleg');
 assert.equal(sampleLateralStoopApproach(()=>NaN,p,target).status,'no-sampled-dogleg');
 assert.equal(sampleLateralStoopApproach(()=>.6,p,()=>false).status,'no-sampled-dogleg');
 assert.equal(sampleLateralStoopApproach((x,z)=>.6+x*.4,p,target).status,'no-sampled-dogleg');
 assert.equal(sampleLateralStoopApproach(()=>.3,p,target).status,'no-sampled-dogleg');
 const profiles=installed.layer.userData.stoopGradeProfiles.filter(p=>p.entryStrip?.status==='sampled-candidate');
 assert.equal(Object.values(installed.counts.stoopLateralApproaches).reduce((a,b)=>a+b,0),profiles.length);
 for(const p of profiles){const q=p.lateralApproach;assert.ok(q);if(q.status==='sampled-dogleg-contact')assert.ok(q.distance<=3&&Number.isFinite(q.x)&&Number.isFinite(q.z));}
 console.log('CIVITA-STOOP-DOGLEG-DIAGNOSTICS-OK',JSON.stringify(installed.counts.stoopLateralApproaches));
}

// MAYOR-127: bounded grid diagnostics, no installed path.
{
 const p={doorX:0,doorZ:0,yaw:0,entryStrip:{status:'sampled-candidate',width:.8,offset:0,tops:[.65]}};
 const target=(x,z)=>z>3.2;
 const wall=(x,z)=>z>1.9&&z<2.3&&x<1.1;
 const q=sampleStoopFreeSpace(()=>.6,p,target,wall);
 assert.equal(q.status,'sampled-grid-contact');assert.ok(q.points.some(([x])=>x>1.4));assert.ok(q.distance<=6);
 assert.equal(sampleStoopFreeSpace(()=>.6,p,target,(x,z)=>z>1.9&&z<2.3).status,'no-sampled-grid-contact');
 assert.equal(sampleStoopFreeSpace(()=>NaN,p,target).status,'grid-start-rejected');
 assert.equal(sampleStoopFreeSpace(()=>.3,p,target).status,'grid-start-rejected');
 assert.equal(sampleStoopFreeSpace((x,z)=>.6+x*.4,p,target).status,'grid-start-rejected');
 assert.equal(sampleStoopFreeSpace(()=>.6,p,()=>false).status,'no-sampled-grid-contact');
 const profiles=installed.layer.userData.stoopGradeProfiles.filter(p=>p.entryStrip?.status==='sampled-candidate');
 assert.equal(Object.values(installed.counts.stoopFreeSpaceApproaches).reduce((a,b)=>a+b,0),profiles.length);
 for(const p of profiles){const q=p.freeSpaceApproach;assert.ok(q&&q.visited<=231);if(q.status==='sampled-grid-contact'){assert.ok(q.distance<=6&&q.points.every(pt=>pt.every(Number.isFinite)));}}
 console.log('CIVITA-STOOP-FREE-SPACE-DIAGNOSTICS-OK',JSON.stringify(installed.counts.stoopFreeSpaceApproaches));
}

// MAYOR-128: radial clearance is insufficient when neighbouring samples disagree.
{
 const p={doorX:0,doorZ:0,yaw:0,entryStrip:{status:'sampled-candidate',width:.8,offset:0,tops:[.65]}};
 const uneven=(x,z)=>Math.abs(x-.4)<1e-6&&Math.abs(z-1.31)<1e-6?.51:.6;
 assert.equal(sampleStoopFreeSpace(uneven,p,()=>true).status,'grid-start-rejected');
 assert.equal(sampleStoopFreeSpace((x,z)=>.6+.1*x,p,()=>true).status,'sampled-grid-contact');
 assert.equal(sampleStoopFreeSpace(()=>.6,{...p,entryStrip:{...p.entryStrip,tops:null}},()=>true).status,'invalid-strip');
 assert.equal(sampleStoopFreeSpace(()=>.6,{...p,doorX:NaN},()=>true).status,'invalid-strip');
 console.log('CIVITA-STOOP-PAIRWISE-GRADE-OK',4);
}


// MAYOR-129: independently level treads traverse a grade rejected by a flat strip.
{
 const p={doorX:0,doorZ:0,yaw:0,entryStrip:{status:'sampled-candidate',width:.8,offset:0,tops:[.65]}};
 const ramp=(x,z)=>.6+.35*(z-1.31),target=(x,z)=>z>2.7;
 assert.notEqual(sampleStoopFreeSpace(ramp,p,target).status,'sampled-grid-contact');
 const q=sampleSteppedStoopApproach(ramp,p,target);
 assert.equal(q.status,'sampled-stepped-contact');
 assert.equal(q.levels.length,q.visited);
 for(let k=0;k<q.levels.length;k++){
  const level=q.levels[k];assert.ok(Math.abs(level-(k?q.levels[k-1]:.65))<=.19+1e-8);
  for(let j=0;j<=4;j++)for(let i=0;i<=8;i++){
   const ground=ramp(.8*(i/8-.5),1.31+.4*k+j*.1);
   assert.ok(level>=ground+.01-1e-8&&level<=ground+.45+1e-8);
  }
 }
 assert.equal(sampleSteppedStoopApproach(()=>NaN,p,target).status,'stepped-footprint-rejected');
 assert.equal(sampleSteppedStoopApproach(ramp,p,target,(x,z)=>z>1.6).status,'stepped-footprint-rejected');
 assert.equal(sampleSteppedStoopApproach(()=>2,p,target).status,'stepped-level-infeasible');
 assert.equal(sampleSteppedStoopApproach(()=>.6,p,()=>false).status,'no-sampled-stepped-contact');
}
{
 const profiles=installed.layer.userData.stoopGradeProfiles.filter(p=>p.entryStrip?.status==='sampled-candidate');
 assert.equal(Object.values(installed.counts.stoopSteppedApproaches).reduce((a,b)=>a+b,0),profiles.length);
 for(const p of profiles)assert.ok(p.steppedApproach&&p.steppedApproach.visited<=8);
 console.log('CIVITA-STOOP-STEPPED-APPROACH-OK',JSON.stringify(installed.counts.stoopSteppedApproaches));
}

// MAYOR-130/F-120: inspect inner masonry and dark surface in the synthetic tagged well.
{
 const well=wellFixture.layer.getObjectByName('civita-well');well.updateMatrixWorld(true);
 const liner=well.getObjectByName('civita-well-inner-masonry'),water=well.getObjectByName('civita-well-dark-surface'),outer=well.getObjectByName('civita-well-masonry');
 assert.ok(liner&&water&&outer);assert.equal(liner.material.side,THREE.BackSide);
 const lb=new THREE.Box3().setFromObject(liner),wb=new THREE.Box3().setFromObject(water);
 assert.ok(lb.min.y<wb.min.y&&lb.max.y>wb.max.y);
 assert.ok(Math.abs(lb.max.y-well.position.y-.92)<1e-6);
 const p=liner.geometry.parameters,t=(water.position.y-(liner.position.y-p.height/2))/p.height;
 const inner=p.radiusBottom+(p.radiusTop-p.radiusBottom)*t;
 assert.ok(Math.abs(water.geometry.parameters.radius-inner-.005)<1e-8);
 assert.ok(water.geometry.parameters.radius<outer.geometry.parameters.radiusTop);
 for(let i=0;i<16;i++){
  const a=i*Math.PI/8,dir=new THREE.Vector3(Math.sin(a),0,Math.cos(a));
  const hit=new THREE.Raycaster(new THREE.Vector3(well.position.x,well.position.y+.65,well.position.z),dir).intersectObject(liner,false);
  assert.ok(hit.length>0,'inner well face is visible from inside');
 }
}
console.log('CIVITA-WELL-INWARD-LINING-OK');

// MAYOR-136: open window-box shell, unchanged instance transforms and recessed soil.
{
 const boxes=installed.layer.getObjectByName('civita-window-boxes'),soil=installed.layer.getObjectByName('civita-window-box-soil');
 assert.ok(boxes.count>0);assert.equal(soil.count,boxes.count);
 const shell=new THREE.Mesh(boxes.geometry,boxes.material);shell.updateMatrixWorld(true);
 const ray=(x,z)=>new THREE.Raycaster(new THREE.Vector3(x,.5,z),new THREE.Vector3(0,-1,0)).intersectObject(shell,false)[0];
 assert.ok(Math.abs(ray(0,0).point.y+.075)<1e-6,'window-box cavity floor');
 for(const [x,z] of [[.515,0],[-.515,0],[0,.11],[0,-.11]])assert.ok(Math.abs(ray(x,z).point.y-.1)<1e-6,'window-box rim');
 const bb=new THREE.Box3().setFromObject(shell);assert.ok(Math.abs(bb.max.x-.525)<1e-6&&Math.abs(bb.min.y+.1)<1e-6&&Math.abs(bb.max.z-.12)<1e-6);
 const a=new THREE.Matrix4(),b=new THREE.Matrix4(),pa=new THREE.Vector3(),pb=new THREE.Vector3();
 for(let i=0;i<boxes.count;i++){boxes.getMatrixAt(i,a);soil.getMatrixAt(i,b);pa.setFromMatrixPosition(a);pb.setFromMatrixPosition(b);const tol=Math.max(1e-5,2**(Math.floor(Math.log2(Math.max(1,Math.abs(pa.y),Math.abs(pb.y))))-22));assert.ok(Math.abs(pa.x-pb.x)<1e-6&&Math.abs(pa.z-pb.z)<1e-6&&Math.abs(pa.y-pb.y-.005)<tol,`soil centre offset ${pa.y-pb.y}, tolerance ${tol}`);}
 console.log('CIVITA-WINDOW-BOX-CAVITY-OK',boxes.count);
}

// MAYOR-137: one turn with level square platforms; no installation on inferred ground.
{
 const p={doorX:0,doorZ:0,yaw:0,entryStrip:{status:'sampled-candidate',width:.8,offset:0,tops:[.65]}};
 const near=(x,z)=>x>1.15&&z>1.5&&z<2.2;
 const q=sampleTurningStoopApproach(()=>.6,p,near);
 assert.equal(q.status,'sampled-turning-contact');assert.equal(q.turnIndex,0);assert.equal(q.platforms.length,2);
 for(let i=0;i<q.platforms.length;i++){const t=q.platforms[i];assert.ok(t.level>=.61-1e-8&&t.level<=1.05);assert.ok(Math.abs(t.level-(i?q.platforms[i-1].level:.65))<=.19+1e-8);}
 for(const [height,target,blocked] of [[()=>.6,near,(x,z)=>x>.35],[()=>NaN,near,()=>false],[()=>2,near,()=>false],[()=>.6,()=>false,()=>false]])assert.equal(sampleTurningStoopApproach(height,p,target,blocked).status,'no-sampled-turning-contact');
 assert.equal(sampleTurningStoopApproach(()=>.6,{...p,yaw:NaN},near).status,'invalid-strip');
 const profiles=installed.layer.userData.stoopGradeProfiles.filter(p=>p.entryStrip?.status==='sampled-candidate');
 assert.equal(Object.values(installed.counts.stoopTurningApproaches).reduce((a,b)=>a+b,0),profiles.length);
 for(const p of profiles){const t=p.turningApproach;assert.ok(t&&t.tested<=32);if(t.status==='sampled-turning-contact'){assert.ok(t.platforms.length<=8&&t.end.every(Number.isFinite));}}
 console.log('CIVITA-STOOP-TURNING-APPROACH-OK',JSON.stringify(installed.counts.stoopTurningApproaches));
}

// MAYOR-138: terrain above the old door datum but below the rendered step is not infeasible.
{
 const t=[{x:0,z:0,y:.92,yaw:0,sx:1,sy:.14,sz:.3}];
 assert.equal(planStoopGrades(()=>1.04,1,t).status,'infeasible');
 const corrected=planStoopGrades(()=>1.04,1.13,t);
 assert.equal(corrected.status,'raised');assert.ok(Math.abs(corrected.treads[0].top-1.05)<1e-9);
 assert.equal(planStoopGrades(()=>1.14,1.13,t).status,'infeasible');
 console.log('CIVITA-STOOP-THRESHOLD-DATUM-OK');
}

 // MAYOR-272 — actual shipped route JSON, transient/persistent transport and invalid payload.
 {
 const {validateWalkSource,loadCivitaWalkSource}=await import('../web/civita-walk-source.mjs');
 assert.ok(validateWalkSource(walks),'actual source passes structural gate');
 assert.equal(validateWalkSource({...walks,osm_offset:[NaN,0]}),false);
 assert.equal(validateWalkSource({...walks,routes:[{...walks.routes[0],a:-1}]}),false);
 assert.equal(validateWalkSource({...walks,passages:[]}),false);
 const ok={ok:true,json:async()=>walks};
 async function scenario(responses,expected,reason,count){
  let calls=0;const events=[];
  const value=await loadCivitaWalkSource(async(url,options)=>{
   assert.match(String(url),/civita-walks\.json$/);
   assert.equal(options.cache,calls?'reload':'default');
   const r=responses[calls++];if(r instanceof Error)throw r;return r;
  },e=>events.push(e),{allowRecovery:false});
  assert.equal(value,expected);assert.equal(calls,count);assert.equal(events.at(-1).reason,reason);
  assert.equal(events.at(-1).retrying,false);
 }
 await scenario([ok],walks,'ready',1);
 await scenario([new Error('transport'),ok],walks,'ready',2);
 await scenario([{ok:false,status:503},ok],walks,'ready',2);
 await scenario([{ok:false,status:404}],null,'HTTP 404',1);
 await scenario([{ok:false,status:503},{ok:false,status:503}],null,'HTTP 503',2);
 await scenario([{ok:true,json:async()=>{throw new SyntaxError('bad JSON')}}],null,'invalid JSON',1);
 await scenario([{ok:true,json:async()=>{throw new Error('body')}} ,ok],walks,'ready',2);
 await scenario([{ok:true,json:async()=>({...walks,routes:[]})}],null,'invalid source',1);
 console.log('CIVITA-WALK-SOURCE-RECOVERY-OK', {routes:walks.routes.length,hubs:walks.hubs.length,scenarios:8});
 }

 // MAYOR-273 — a static alternative URL must carry EXACTLY the same licensed source bytes.
 {
 const {loadCivitaWalkSource}=await import('../web/civita-walk-source.mjs');
 const primaryBytes=readFileSync(new URL('../web/data/civita-walks.json',import.meta.url));
 const backupBytes=readFileSync(new URL('../web/data/civita-walks-recovery.json',import.meta.url));
 assert.ok(primaryBytes.equals(backupBytes),'recovery asset must be updated atomically with primary');
 const ok={ok:true,json:async()=>JSON.parse(backupBytes.toString('utf8'))};
 async function fallback(primary,recovery,expected,callsExpected){
  const calls=[],events=[];
  const result=await loadCivitaWalkSource(async url=>{
   const alternate=String(url).endsWith('civita-walks-recovery.json');
   calls.push(alternate?'recovery':'primary');
   const value=alternate?recovery:primary;
   if(value instanceof Error)throw value;return value;
  },e=>events.push(e));
  assert.deepEqual(calls,callsExpected);
  assert.equal(events.at(-1).source,callsExpected.at(-1));
  assert.equal(events.at(-1).reason,expected);
  if(expected==='recovery-ready'||expected==='ready')assert.deepEqual(result,walks);else assert.equal(result,null);
 }
 await fallback(ok,null,'ready',['primary']);
 await fallback({ok:false,status:404},ok,'recovery-ready',['primary','recovery']);
 await fallback(new Error('offline'),ok,'recovery-ready',['primary','primary','recovery']);
 await fallback({ok:true,json:async()=>({})},ok,'recovery-ready',['primary','recovery']);
 await fallback({ok:false,status:404},{ok:false,status:404},'HTTP 404',['primary','recovery']);
 await fallback({ok:false,status:404},{ok:true,json:async()=>({})},'invalid source',['primary','recovery']);
 console.log('CIVITA-WALK-ALTERNATE-ASSET-OK',{bytes:primaryBytes.length,scenarios:6});
 }

// MAYOR-397 — measured root proximity audit, independent of rendered collision.
await import('./civita_tree_route_audit.mjs');
