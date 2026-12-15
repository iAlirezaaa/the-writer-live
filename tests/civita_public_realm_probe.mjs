import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planOpenings} from '../web/civita-buildings.js';
import {decodeDem,createHeightSampler,createTerrainSurfaceSampler} from '../web/civita-measured-terrain.js';
import {buildCivitaPublicRealm,realmSolidIndex,realmPavingSolidIndex,venueSignLines,venueSignStyle,planVenuePlaques,planVenueBladeSigns,sanDonatoGravelTone,streetStoneTone} from '../web/civita-public-realm.js';
const src=readFileSync(new URL('../web/vendor/three.module.js',import.meta.url),'utf8');
const THREE=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const file=n=>new URL('../web/data/'+n,import.meta.url);
const data=JSON.parse(readFileSync(file('civita-dbt.json'),'utf8')),walks=JSON.parse(readFileSync(file('civita-walks.json'),'utf8'));
const buf=g=>{const b=readFileSync(file(g.file));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);};
const grids=[data.dem.inner,data.dem.outer].map(g=>decodeDem(buf(g),g,data.dem.encoding));
const height=createHeightSampler(...grids),surface=createTerrainSurfaceSampler(...grids);
const openings=data.volumes.flatMap(v=>planOpenings(v,height));
const result=buildCivitaPublicRealm(THREE,new THREE.Group(),data,walks,surface,{doors:openings.filter(o=>o.kind==='door'),windows:openings.filter(o=>o.kind==='window')});
assert.ok(result.counts.pavingCells>500);assert.ok(result.counts.squareSources>0);assert.ok(result.counts.venuePlaques>0);
const solid=realmSolidIndex(data.volumes),pavingSolid=realmPavingSolidIndex(data.volumes,walks.passages),seen=new Set();
for(const q of result.plan.cells){const key=q.x+','+q.z;assert.ok(!seen.has(key));seen.add(key);let i=0;for(const u of [0,.5,1])for(const v of [0,.5,1]){const x=q.x+u*.5,z=q.z+v*.5;assert.ok(!pavingSolid(x,z));if(solid(x,z))assert.equal(q.gatePassage,true);assert.ok(Math.abs(q.heights[i++]-surface(x,z)-.028)<1e-7);}}
for(const p of result.plaques){assert.ok(data.places.some(q=>q.id===p.sourceId&&q.name===p.name));assert.ok(p.offsetM<=7);}
const mesh=result.layer.getObjectByName('civita-paved-lanes-and-squares');
assert.equal(mesh.geometry.attributes.position.count,result.plan.cells.length*24);
assert.ok(mesh.geometry.attributes.normal.getY(0)>.6);
const gravelCells=result.plan.cells.filter(q=>q.finish==='san-donato-gravel');assert.ok(gravelCells.length>0);assert.ok(gravelCells.every(q=>q.kind==='square'));assert.equal(result.counts.sanDonatoGravelCells,gravelCells.length);
assert.equal(mesh.geometry.groups.reduce((sum,g)=>sum+g.count,0),mesh.geometry.attributes.position.count);assert.equal(mesh.geometry.groups.find(g=>g.materialIndex===1).count,gravelCells.length*24);assert.equal(mesh.material.length,2);
console.log('CIVITA-SAN-DONATO-GRAVEL-OK',gravelCells.length,gravelCells.length*.25);
console.log('CIVITA-PUBLIC-REALM-OK',JSON.stringify(result.counts));

// All actual source labels must fit without truncating the name.
for(const p of data.places){const layout=venueSignLines(p.name,(s,z)=>s.length*z*.58);assert.equal(layout.rows.join(' '),p.name.trim().replace(/\s+/g,' '));assert.ok(layout.rows.length<=4);assert.ok(venueSignStyle(p.kind).paper);}
assert.equal(venueSignStyle('perfumery').label,'PROFUMERIA');
const eligible=planVenuePlaques(data,openings.filter(o=>o.kind==='door'),openings.filter(o=>o.kind==='window'),walks,surface);assert.equal(new Set(eligible.map(p=>p.name.toLocaleLowerCase())).size,eligible.length);
const perfume=data.places.find(p=>p.kind==='perfumery');assert.ok(perfume&&perfume.id==='node/10000667551');assert.ok(eligible.some(p=>p.sourceId===perfume.id),'Acqua di Civita must have a viable illustrative plaque in the source planner');

// MAYOR-150: named-street finish only; one contiguous cell from original lane.
{
 const base=new Set(result.plan.cells.filter(q=>!q.extensionSourceId&&q.kind==='lane').map(q=>q.x+','+q.z));
 const extra=result.plan.cells.filter(q=>q.extensionSourceId);
 assert.equal(extra.length,result.counts.streetExtensionCells);
 assert.equal(result.counts.streetExtensionM2,extra.length*.25);
 for(const q of extra){
  assert.equal(q.kind,'lane');assert.equal(q.finish,'stone');
  assert.ok(data.paths.some(p=>p.id===q.extensionSourceId&&/^Via\s/i.test(p.name||'')));
  assert.ok([[-.5,0],[.5,0],[0,-.5],[0,.5]].some(([dx,dz])=>base.has((q.x+dx)+','+(q.z+dz))));
  assert.ok(Math.max(...q.heights)-Math.min(...q.heights)<=.300000001);
 }
 console.log('CIVITA-NAMED-STREET-FINISH-OK',JSON.stringify({cells:extra.length,m2:extra.length*.25,sources:result.plan.streetExtensionSources}));
}

// MAYOR-154: independent admission fixtures and actual installed source identity.
{
 const p={name:'Fixture cafe',kind:'cafe',sourceId:'node/test',x:0,z:.065,y:1.78,yaw:0};
 const v={id:'fixture',ring:[[-3,-4],[3,-4],[3,0],[-3,0]],eave_y:5.5};
 const d={places:[{id:p.sourceId,name:p.name}],volumes:[v]};
 assert.equal(planVenueBladeSigns(d,[p],[],[],()=>0).length,1);
 assert.equal(planVenueBladeSigns(d,[p],[],[],()=>.3).length,0);
 assert.equal(planVenueBladeSigns(d,[p],[],[{x:0,z:0,y:2.6,w:1,h:1}],()=>0).length,0);
 assert.equal(planVenueBladeSigns({...d,volumes:[{...v,id:'VT334_0000036750-253'}]},[p],[],[],()=>0).length,0);
 assert.equal(planVenueBladeSigns({...d,places:[]},[p],[],[],()=>0).length,0);
 assert.equal(planVenueBladeSigns({...d,volumes:[v,{id:'opposite',ring:[[-1,.45],[1,.45],[1,1.5],[-1,1.5]],eave_y:6}]},[p],[],[],()=>0).length,0);
 assert.ok(result.bladeSigns.length>0,'At least one mapped venue should admit a safe interpretive blade');
 assert.equal(result.counts.venueBladeSigns,result.bladeSigns.length);
 for(const s of result.bladeSigns){assert.ok(s.headroomMinM>=2.5);assert.ok(data.places.some(p=>p.id===s.sourceId&&p.name===s.name));assert.ok(result.layer.getObjectByName('civita-venue-blade-'+s.sourceId));}
 for(const q of gravelCells){const t=sanDonatoGravelTone(q.x,q.z);assert.ok(t>=.57&&t<=1.04);assert.equal(t,sanDonatoGravelTone(q.x,q.z));}
 console.log('CIVITA-VENUE-BLADES-OK',JSON.stringify(result.bladeSigns.map(s=>({source:s.sourceId,volume:s.volumeId,minHeadroom:s.headroomMinM}))));
}

// MAYOR-156: world-space finish is stable across cell boundaries and bounded.
for(const q of result.plan.cells){const t=streetStoneTone(q.x,q.z);assert.ok(t>=.859999&&t<=1.000001);assert.equal(t,streetStoneTone(q.x,q.z));}
assert.notEqual(streetStoneTone(0,0),streetStoneTone(9,11));
console.log('CIVITA-STREET-RELIEF-OK',JSON.stringify({stoneM2:(result.plan.cells.length-gravelCells.length)*.25,gravelM2:gravelCells.length*.25}));

// MAYOR-164: periodic stone pattern with real varied block sizes, no geometry change.
{
 const {streetPavingBlocks}=await import('../web/civita-public-realm.js');const blocks=streetPavingBlocks();assert.deepEqual(blocks,streetPavingBlocks());
 assert.equal(new Set(blocks.map(b=>b.w)).size,3);
 for(let row=0;row<8;row++){const items=blocks.filter(b=>b.row===row);assert.equal(items.reduce((s,b)=>s+b.w,0),512);assert.equal(items[0].x,row%2?32:0);for(let i=1;i<items.length;i++)assert.equal(items[i].x,items[i-1].x+items[i-1].w);assert.ok(items.every(b=>b.y===row*64&&b.h===64));}
 console.log('CIVITA-STREET-PAVING-PATTERN-OK',{blocks:blocks.length,rows:8,widths:[64,96,128]});
}

// MAYOR-166: exact gate cut, not a blanket exception for the building footprint.
{
 const passage=walks.passages.find(p=>p.name==='Porta Santa Maria'),cut=passage.volumes[0];
 const mid=r=>[r.reduce((s,p)=>s+p[0],0)/r.length,r.reduce((s,p)=>s+p[1],0)/r.length];
 const center=mid(cut.soffit[0]);assert.ok(solid(...center));assert.ok(!pavingSolid(...center));
 assert.ok(realmPavingSolidIndex(data.volumes,[])(...center));
 const retained=cut.pieces.flatMap(r=>r.map((p,i)=>[(p[0]+r[(i+1)%r.length][0])/2,(p[1]+r[(i+1)%r.length][1])/2]));
 assert.ok(retained.some(p=>pavingSolid(...p)));
 const overlap={id:'unrelated',ring:[[center[0]-1,center[1]-1],[center[0]+1,center[1]-1],[center[0]+1,center[1]+1],[center[0]-1,center[1]+1]]};
 assert.ok(realmPavingSolidIndex([...data.volumes,overlap],walks.passages)(...center));
 const admitted=result.plan.cells.filter(q=>q.gatePassage);assert.ok(admitted.length>0,'Gate must gain visible route paving');assert.equal(result.counts.gatePassageM2,admitted.length*.25);
 for(const q of admitted){assert.equal(q.kind,'lane');assert.ok(Math.max(...q.heights)-Math.min(...q.heights)<=.480000001);}
 console.log('CIVITA-GATE-PAVING-OK',JSON.stringify({cells:admitted.length,m2:admitted.length*.25}));
}

// MAYOR-168: actual square cells must retain broad, deterministic variation;
// verify generated UVs match the distinct interpretive physical tile scales.
{
 const {streetFinishUvScale}=await import('../web/civita-public-realm.js');
 const tones=gravelCells.map(q=>sanDonatoGravelTone(q.x,q.z));
 assert.ok(Math.max(...tones)-Math.min(...tones)>.18,'Square cannot have a nearly uniform vertex tint');
 const pos=mesh.geometry.attributes.position,uv=mesh.geometry.attributes.uv;
 assert.ok(streetFinishUvScale('stone')>streetFinishUvScale('san-donato-gravel'));
 for(const g of mesh.geometry.groups){const scale=streetFinishUvScale(g.materialIndex===0?'stone':'san-donato-gravel');for(let i=g.start;i<g.start+g.count;i+=13){assert.ok(Math.abs(uv.getX(i)-pos.getX(i)*scale)<.0001);assert.ok(Math.abs(uv.getY(i)-pos.getZ(i)*scale)<.0001);}}
 console.log('CIVITA-SURFACE-VISUAL-SCALE-OK',{gravelM2:gravelCells.length*.25,range:[Math.min(...tones),Math.max(...tones)],stoneRepeatM:1/streetFinishUvScale('stone')});
}

// MAYOR-179: local mapped lanes remain connected, bounded, and clear.
{
 const {planLocalLaneCoverage}=await import('../web/civita-public-realm.js');
 const seed={x:0,z:0,kind:'lane',finish:'stone',heights:Array(9).fill(.028)};
 const source={id:'way/fixture',name:null,kind:'service',points:[[-2,.25],[2,.25]]};
 const d={volumes:[],paths:[source],retaining_walls:[],boundary_walls:[],scarps:[]};
 const out=planLocalLaneCoverage(d,{},()=>0,[seed]);assert.ok(out.length>0);
 assert.deepEqual(out,planLocalLaneCoverage(d,{},()=>0,[seed]));
 assert.equal(planLocalLaneCoverage(d,{},()=>0,[]).length,0);
 assert.equal(planLocalLaneCoverage({...d,paths:[{...source,kind:'path'}]}, {},()=>0,[seed]).length,0);
 assert.equal(planLocalLaneCoverage({...d,paths:[{...source,name:'Via Fixture'}]}, {},()=>0,[seed]).length,0);
 assert.equal(planLocalLaneCoverage(d,{},(x,z)=>x+z,[seed]).length,0);
 const blocked=planLocalLaneCoverage({...d,boundary_walls:[[[.49,-2],[.49,2]]]}, {},()=>0,[seed]);
 assert.ok(!blocked.some(q=>q.x>=.5&&q.z===0));
 const base=new Set(result.plan.cells.filter(q=>!q.localLaneSourceId).map(q=>q.x+','+q.z));
 const local=result.plan.cells.filter(q=>q.localLaneSourceId);
 const byRing=new Map(local.map(q=>[q.x+','+q.z,q.localLaneRing]));
 assert.equal(result.counts.localLaneCells,local.length);
 assert.equal(result.counts.localLaneM2,local.length*.25);
 for(const q of local){
  assert.equal(q.kind,'lane');assert.equal(q.finish,'stone');
  assert.ok(data.paths.some(p=>p.id===q.localLaneSourceId&&!p.name&&['service','pedestrian','footway','residential'].includes(p.kind)));
  assert.ok(q.localLaneRing===1||q.localLaneRing===2);
  assert.ok([[-.5,0],[.5,0],[0,-.5],[0,.5]].some(([dx,dz])=>{const k=(q.x+dx)+','+(q.z+dz);return q.localLaneRing===1?base.has(k):byRing.get(k)===1;}));
  assert.ok(Math.max(...q.heights)-Math.min(...q.heights)<=.250000001);
 }
 console.log('CIVITA-LOCAL-LANE-COVERAGE-OK',JSON.stringify({cells:local.length,m2:local.length*.25,sources:result.plan.localLaneSources}));
}

// MAYOR-180: macro finish is world-continuous, bounded and deterministic.
{
 const samples=[];for(let x=-12;x<=12;x+=.25)for(let z=-12;z<=12;z+=.25){const a=sanDonatoGravelTone(x,z);samples.push(a);assert.ok(a>=.57&&a<=1.03);assert.ok(Math.abs(a-sanDonatoGravelTone(x+.001,z))<.002);}
 assert.ok(Math.max(...samples)-Math.min(...samples)>.22);
}

// MAYOR-181: test actual emitted triangles, not only the first normal.
{
 const p=mesh.geometry.attributes.position,n=mesh.geometry.attributes.normal;
 let area=0,quads=0;
 const at=i=>[p.getX(i),p.getZ(i)];
 const cross=(a,b,c)=>(b[1]-a[1])*(c[0]-a[0])-(b[0]-a[0])*(c[1]-a[1]);
 for(let i=0;i<p.count;i+=6){
  const A=at(i),C=at(i+1),B=at(i+2),B2=at(i+3),C2=at(i+4),D=at(i+5);
  assert.deepEqual(B,B2);assert.deepEqual(C,C2);
  assert.equal(C[0],A[0]);assert.equal(B[1],A[1]);
  assert.equal(D[0],B[0]);assert.equal(D[1],C[1]);
  assert.equal(B[0]-A[0],.25);assert.equal(C[1]-A[1],.25);
  const a1=cross(A,C,B),a2=cross(B,C,D);
  assert.equal(a1,.0625);assert.equal(a2,.0625);
  for(let j=i;j<i+6;j++)assert.ok(n.getY(j)>0,'Every paving face must be visible from above');
  area+=(a1+a2)/2;quads++;
 }
 assert.equal(quads,result.plan.cells.length*4);assert.equal(area,result.counts.pavingM2);
 console.log('CIVITA-PAVING-TOPOLOGY-OK',{quads,triangles:quads*2,projectedAreaM2:area});
}

// Actual source-ground clearance within each emitted triangle, including the
// interior where a DEM diagonal/grid seam can differ from the draped overlay.
{
 const p=mesh.geometry.attributes.position;
 const barycentric=[[1/3,1/3,1/3],[.5,.5,0],[0,.5,.5],[.5,0,.5]];
 let samples=0,below=0,min=Infinity,max=-Infinity,gravelBelow=0;
 const gravelStart=mesh.geometry.groups.find(g=>g.materialIndex===1).start;
 for(let i=0;i<p.count;i+=3)for(const weights of barycentric){
  const interp=get=>weights.reduce((s,w,j)=>s+w*get(i+j),0);
  const x=interp(j=>p.getX(j)),z=interp(j=>p.getZ(j)),y=interp(j=>p.getY(j));
  const ground=surface(x,z);assert.ok(Number.isFinite(ground));
  const d=y-ground;min=Math.min(min,d);max=Math.max(max,d);samples++;
  if(d<-.0001){below++;if(i>=gravelStart)gravelBelow++;}
 }
 console.log('CIVITA-PAVING-INTERIOR-CLEARANCE',{samples,below,min,max,gravelBelow});
 assert.equal(below,0,'No sampled paving triangle interior may be buried in the actual DEM');
 assert.equal(gravelBelow,0,'San Donato gravel must remain above terrain');
}


 // MAYOR-189: source-specific gate cells, positive and negative fixtures.
{
 const {planGateSurfaceCoverage}=await import('../web/civita-public-realm.js');
 const volume='VT334_0000036755-260';
 const v={id:volume,ring:[[-2,-2],[2,-2],[2,2],[-2,2]]};
 const cut={volume,soffit:[[[-2,-.9],[2,-.9],[2,.9],[-2,.9]]],pieces:[[[-2,-2],[2,-2],[2,-.9],[-2,-.9]],[[-2,.9],[2,.9],[2,2],[-2,2]]]};
 const d={volumes:[v]},w={passages:[{name:'Porta Santa Maria',width_m:1.8,axis:[[-3,0],[3,0]],volumes:[cut]}]};
 const seed=[{x:0,z:0,kind:'lane'}],flat=planGateSurfaceCoverage(d,w,()=>0,seed);
 assert.ok(flat.cells.length>0);assert.deepEqual(flat,planGateSurfaceCoverage(d,w,()=>0,seed));
 assert.equal(planGateSurfaceCoverage(d,w,()=>0,[]).cells.length,0);
 assert.equal(planGateSurfaceCoverage(d,w,x=>x*2,seed).cells.length,0);
 assert.equal(planGateSurfaceCoverage(d,{},()=>0,seed).cells.length,0);
 const closed={id:'unrelated',ring:[[-4,-4],[4,-4],[4,4],[-4,4]]};
 assert.equal(planGateSurfaceCoverage({volumes:[v,closed]},w,()=>0,seed).cells.length,0);
 const added=result.plan.cells.filter(q=>q.gateSurfaceCoverage);
 assert.equal(added.length,result.counts.gateSurfaceAddedCells);
 assert.equal(result.counts.gateSurfaceAddedM2,added.length*.25);
 const reached=new Set(result.plan.cells.filter(q=>!q.gateSurfaceCoverage&&q.kind==='lane').map(q=>q.x+','+q.z));
 for(const q of added){
  assert.equal(q.kind,'lane');assert.equal(q.finish,'stone');assert.ok(Math.max(...q.heights)-Math.min(...q.heights)<=.480000001);
  assert.ok([[-.5,0],[.5,0],[0,-.5],[0,.5]].some(([x,z])=>reached.has((q.x+x)+','+(q.z+z))));
  reached.add(q.x+','+q.z);
 }
 console.log('CIVITA-GATE-SURFACE-CONTINUITY',JSON.stringify({added:added.length,m2:added.length*.25,steep:result.plan.gateSurfaceSteep,blocked:result.plan.gateSurfaceBlocked,unconnected:result.plan.gateSurfaceUnconnected}));
}


// MAYOR-197 — actual bridge-head approach: steep finish is source-bounded,
// outside solid volumes, connected, and never a change of survey elevations.
{
 const {planBridgeApproachFinish}=await import('../web/civita-public-realm.js');
 const d={volumes:[]},w={hubs:[{name:'Bridge head'},{name:'Porta Santa Maria'}],routes:[{a:0,b:1,length:4,points:[[-2,0,2],[2,0,2]]}],passages:[{name:'Porta Santa Maria',width_m:3.2,axis:[[2,0],[3,0]]}]};
 const seed=[{x:0,z:0,kind:'lane',finish:'stone'}],slope=x=>1.2*x;
 const p=planBridgeApproachFinish(d,w,slope,seed);
 assert.ok(p.cells.length>0);assert.deepEqual(p,planBridgeApproachFinish(d,w,slope,seed));
 assert.equal(planBridgeApproachFinish(d,w,()=>0,[]).cells.length,0);
 assert.equal(planBridgeApproachFinish(d,{...w,routes:[]},()=>0,seed).cells.length,0);
 assert.equal(planBridgeApproachFinish(d,w,x=>4*x,seed).cells.length,0);
 assert.ok(!planBridgeApproachFinish({...d,boundary_walls:[[[.49,-4],[.49,4]]]},w,slope,seed).cells.some(q=>q.x>=.5));
 const added=result.plan.cells.filter(q=>q.approachAdded),finished=result.plan.cells.filter(q=>q.approachFinish);
 assert.equal(result.counts.approachAddedCells,added.length);assert.equal(result.counts.approachAddedM2,added.length*.25);
 assert.equal(result.counts.approachFinishCells,finished.length);assert.equal(result.counts.approachFinishM2,finished.length*.25);
 assert.ok(added.length>50,'Actual survey approach needs substantial additional finish');
 assert.ok(result.counts.approachLengthM>40&&result.counts.approachLengthM<50);
 const reached=new Set(finished.filter(q=>!q.approachAdded).map(q=>q.x+','+q.z));
 for(const q of added){
  assert.equal(q.kind,'lane');assert.equal(q.finish,'stone');assert.equal(q.gatePassage,undefined);
  assert.ok(Math.max(...q.heights)-Math.min(...q.heights)<=.850000001);
  assert.ok([[-.5,0],[.5,0],[0,-.5],[0,.5]].some(([x,z])=>reached.has((q.x+x)+','+(q.z+z))));
  reached.add(q.x+','+q.z);
 }
 console.log('CIVITA-BRIDGE-APPROACH-FINISH-OK',{added:added.length,addedM2:added.length*.25,finishedM2:finished.length*.25,lengthM:result.counts.approachLengthM,steep:result.counts.approachSteep,blocked:result.counts.approachBlocked,unconnected:result.counts.approachUnconnected});
}

// MAYOR-281: narrow polygons missed by all nine point samples.
{
 const {realmPavingFootprintIndex,realmSolidIndex}=await import('../web/civita-public-realm.js');
 for(const ring of [[[-.1,.10],[.6,.10],[.6,.12],[-.1,.12]],[[.09,.09],[.12,.09],[.12,.12],[.09,.12]]]){const v={id:'fixture',ring};const solid=realmSolidIndex([v]);for(const x of [0,.25,.5])for(const z of [0,.25,.5])assert.ok(!solid(x,z));assert.ok(realmPavingFootprintIndex([v])(0,0));}
 assert.ok(!realmPavingFootprintIndex([{id:'border',ring:[[-.1,-.2],[.6,-.2],[.6,0],[-.1,0]]}])(0,0));
 const cross=realmPavingFootprintIndex(data.volumes,walks.passages);for(const q of result.plan.cells)assert.ok(!cross(q.x,q.z));
 console.log('CIVITA-EXACT-PAVING-FOOTPRINT-OK',result.plan.cells.length);
}


// MAYOR-299: source retaining crest vs paving, not a surveyed finish claim.
{
 const {raisedRetainingPavingIndex}=await import('../web/civita-public-realm.js');
 const wall={retaining_walls:[[[.1,-1,1],[.1,1,1]]]},empty={routes:[]};
 assert.equal(raisedRetainingPavingIndex(wall,empty,()=>0)(0,0),true);
 assert.equal(raisedRetainingPavingIndex(wall,empty,()=>1)(0,0),false);
 assert.equal(raisedRetainingPavingIndex(wall,{routes:[{points:[[.25,-1,1],[.25,1,1]]}]},()=>0)(0,0),false);
 assert.equal(raisedRetainingPavingIndex(wall,empty,()=>NaN)(0,0),false);
 assert.equal(raisedRetainingPavingIndex({retaining_walls:[[[0,-1,1],[0,1,1]]]},empty,()=>0)(0,0),false);
 const blocked=raisedRetainingPavingIndex(data,walks,surface);
 assert.ok(result.plan.cells.filter(q=>!q.localLaneSourceId&&!q.gateSurfaceCoverage&&!q.approachAdded).every(q=>!blocked(q.x,q.z)));
 console.log('CIVITA-RAISED-RETAINING-PAVING-OK');
}

// MAYOR-368: actual source-mapped east path surface, independent of navigation/paving.
{
 const {planEasternGardenPath,realmPavingFootprintIndex}=await import('../web/civita-public-realm.js');
 const p=result.easternPath,m=result.layer.getObjectByName('civita-east-mapped-path-study');
 assert.ok(p.cells.length>0&&p.cells.length<300);assert.equal(p.cells.length,result.counts.easternMappedPathCells);
 assert.equal(m.geometry.attributes.position.count,p.cells.length*24);assert.ok(m.geometry.attributes.normal.getY(0)>0);
 assert.equal(m.userData.accessVerified,false);assert.equal(m.userData.physicalCollider,false);
 const old=new Set(result.plan.cells.map(q=>q.x+','+q.z)),cross=realmPavingFootprintIndex(data.volumes);
 for(const q of p.cells){assert.ok(!old.has(q.x+','+q.z)&&!cross(q.x,q.z));assert.ok(['way/343173741','way/343173745'].includes(q.sourceId));let i=0;for(const u of [0,.25,.5])for(const v of [0,.25,.5]){assert.ok(!solid(q.x+u,q.z+v));assert.ok(Math.abs(q.heights[i++]-surface(q.x+u,q.z+v)-.028)<1e-7);}}
 assert.deepEqual(planEasternGardenPath(data,walks,surface,result.plan.cells),p);
 assert.equal(planEasternGardenPath(data,{...walks,osm_offset:null},surface,result.plan.cells).cells.length,0);
 assert.equal(planEasternGardenPath({...data,paths:[]},walks,surface,result.plan.cells).cells.length,0);
 assert.equal(planEasternGardenPath(data,walks,()=>NaN,result.plan.cells).cells.length,0);
 console.log('CIVITA-EAST-MAPPED-PATH-STUDY-OK',JSON.stringify({...p,cells:p.cells.length}));
}

// MAYOR-369: distinct east service/path studies; no access or collider inference.
{
 const {planEasternServicePath,realmPavingFootprintIndex}=await import('../web/civita-public-realm.js');
 const p=result.easternService,m=result.layer.getObjectByName('civita-east-service-surface-study');
 assert.ok(p.cells.length>0,'No source-supported east service surface');
 assert.equal(m.geometry.attributes.position.count,p.cells.length*24);assert.equal(m.userData.accessVerified,false);assert.equal(m.userData.physicalCollider,false);
 const base=[...result.plan.cells,...result.easternPath.cells],used=new Set(base.map(q=>q.x+','+q.z)),cross=realmPavingFootprintIndex(data.volumes);
 const sourceIds=['way/93093021','way/993655126'];
 for(const q of p.cells){assert.ok(!used.has(q.x+','+q.z)&&!cross(q.x,q.z));assert.ok(sourceIds.includes(q.sourceId));let i=0;for(const u of [0,.25,.5])for(const v of [0,.25,.5]){assert.ok(!solid(q.x+u,q.z+v));assert.ok(Math.abs(q.heights[i++]-surface(q.x+u,q.z+v)-.028)<1e-7);}}
 assert.deepEqual(planEasternServicePath(data,walks,surface,base),p);
 assert.equal(planEasternServicePath({...data,paths:[]},walks,surface,base).cells.length,0);
 assert.equal(planEasternServicePath(data,walks,()=>NaN,base).cells.length,0);
 console.log('CIVITA-EAST-SERVICE-SURFACE-OK',JSON.stringify({...p,cells:p.cells.length}));
}


// MAYOR-381: four independent, source-ID-bounded district service surface studies.
{
 const {planDistrictServiceSurfaces,DISTRICT_SERVICE_STUDIES,realmPavingFootprintIndex}=await import('../web/civita-public-realm.js');
 const base=[...result.plan.cells,...result.easternPath.cells,...result.easternService.cells],p=result.districtService,m=result.layer.getObjectByName('civita-district-service-surface-study');
 assert.ok(p.cells.length>0&&p.cells.length<1200,'Actual mapped district study must add bounded area');
 assert.equal(p.districts.length,4);assert.equal(p.districts.reduce((n,d)=>n+d.cells,0),p.cells.length);
 assert.equal(result.counts.districtServiceM2,p.cells.length*.25);
 assert.equal(m.geometry.attributes.position.count,p.cells.length*24);
 assert.equal(m.userData.accessVerified,false);assert.equal(m.userData.physicalCollider,false);
 const used=new Set(base.map(q=>q.x+','+q.z)),cross=realmPavingFootprintIndex(data.volumes);
 const distance=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);};
 const [dx,dz]=walks.osm_offset;
 const rootPoints=[...data.trees_measured,...data.trees_scattered];
 const allBarriers=[...data.retaining_walls,...data.boundary_walls,...data.scarps].flatMap(l=>l.slice(1).map((b,i)=>[l[i],b]));
 for(const q of p.cells){
  const id=q.x+','+q.z,def=DISTRICT_SERVICE_STUDIES.find(d=>d.id===q.district);
  assert.ok(def&&def.ids.includes(q.sourceId)&&!used.has(id)&&!cross(q.x,q.z));used.add(id);
  const source=data.paths.find(s=>s.id===q.sourceId&&s.kind==='service');
  assert.ok(source&&source.points.slice(1).some((b,i)=>distance(q.x+.25,q.z+.25,[source.points[i][0]+dx,source.points[i][1]+dz],[b[0]+dx,b[1]+dz])<=.8+1e-9));
  assert.ok(rootPoints.every(t=>Math.hypot(t[0]-q.x-.25,t[1]-q.z-.25)>=1.35-1e-9));
  assert.ok(allBarriers.every(([a,b])=>distance(q.x+.25,q.z+.25,a,b)>=.85-1e-9));
  assert.ok(Math.max(...q.heights)-Math.min(...q.heights)<=.45+1e-9);
  assert.equal(typeof q.joinsPaving,'boolean');assert.ok(Number.isInteger(q.component)&&q.component>0);
  let i=0;for(const u of [0,.25,.5])for(const v of [0,.25,.5]){
   assert.ok(!solid(q.x+u,q.z+v));
   assert.ok(Math.abs(q.heights[i++]-surface(q.x+u,q.z+v)-.028)<1e-7);
  }
 }
 // MAYOR-390: preserve all previous admitted cells, heights and tags.
 const baseline=planDistrictServiceSurfaces(data,walks,surface,base,false,false);
 assert.deepEqual(p.cells.slice(0,baseline.cells.length),baseline.cells);
 const extra=p.cells.slice(baseline.cells.length);
 assert.ok(extra.length>0,'Actual extension must add nonzero source-supported geometry');
 assert.equal(p.extraCells,extra.length);assert.equal(result.counts.districtServiceExtraM2,extra.length*.25);
 assert.equal(p.districts.reduce((n,d)=>n+d.extraCells,0),extra.length);
 assert.ok(extra.every(q=>q.sourceExtension===true));
 assert.equal(baseline.extraCells,0);
 console.log('CIVITA-DISTRICT-SOURCE-EXTENSION-OK',JSON.stringify({baselineCells:baseline.cells.length,extraCells:extra.length,areaM2:extra.length*.25,sources:[...new Set(extra.map(q=>q.sourceId))],districts:p.districts.map(d=>({id:d.id,extraCells:d.extraCells}))}));
 assert.deepEqual(planDistrictServiceSurfaces(data,walks,surface,base),p);
 assert.equal(planDistrictServiceSurfaces({...data,paths:[]},walks,surface,base).cells.length,0);
 assert.equal(planDistrictServiceSurfaces(data,{...walks,osm_offset:null},surface,base).cells.length,0);
 assert.equal(planDistrictServiceSurfaces(data,walks,()=>NaN,base).cells.length,0);

 // MAYOR-412: retain the complete released coverage, not just pre-390 baseline.
 const released=planDistrictServiceSurfaces(data,walks,surface,base,false,true,false);
 const west=p.cells.slice(released.cells.length);
 assert.deepEqual(p.cells.slice(0,released.cells.length),released.cells,'Released district cells and order unchanged');
 assert.ok(west.length>0,'Require actual additional mapped west geometry');
 assert.equal(west.length,p.westRecoveryCells);
 assert.equal(result.counts.districtWestRecoveryCells,west.length);
 assert.equal(result.counts.districtWestRecoveryM2,west.length*.25);
 assert.ok(west.every(q=>q.westRecovery===true&&['way/464102252','way/1009889859'].includes(q.sourceId)));
 assert.equal(p.districts.reduce((sum,d)=>sum+d.westRecoveryCells,0),west.length);
 console.log('CIVITA-WEST-RECOVERY-ACTUAL',JSON.stringify({oldCells:released.cells.length,newCells:west.length,areaM2:west.length*.25,bySource:west.reduce((o,q)=>(o[q.sourceId]=(o[q.sourceId]||0)+1,o),{}),districts:p.districts.map(d=>({id:d.id,westRecoveryCells:d.westRecoveryCells}))}));
 console.log('CIVITA-DISTRICT-SERVICE-SURFACES-OK',JSON.stringify({...p,cells:p.cells.length}));
}

// MAYOR-382: actual-source parity with the previous exhaustive scan across all six studies.
{
 const {planEasternGardenPath,planEasternServicePath,planDistrictServiceSurfaces}=await import('../web/civita-public-realm.js');
 const base=result.plan.cells;
 const start=performance.now();
 const east=planEasternGardenPath(data,walks,surface,base,null,true);
 const service=planEasternServicePath(data,walks,surface,[...base,...east.cells],true);
 const district=planDistrictServiceSurfaces(data,walks,surface,[...base,...east.cells,...service.cells],true);
 const oracleMs=performance.now()-start;
 const begin=performance.now();
 const e=planEasternGardenPath(data,walks,surface,base),s=planEasternServicePath(data,walks,surface,[...base,...e.cells]),d=planDistrictServiceSurfaces(data,walks,surface,[...base,...e.cells,...s.cells]);
 const boundedMs=performance.now()-begin;
 assert.deepEqual(e,east);assert.deepEqual(s,service);assert.deepEqual(d,district);
 assert.deepEqual(d,result.districtService);
 console.log('CIVITA-SOURCE-BAND-PARITY-OK',JSON.stringify({eastCells:e.cells.length,eastServiceCells:s.cells.length,districtCells:d.cells.length,oracleMs,boundedMs}));
}

// MAYOR-439: citywide surface shading and periodic fine-gravel edges.
{
 const {realmSurfaceNormals,wrappedGravelMarks}=await import('../web/civita-public-realm.js');
 const near=new Float32Array([0,0,0,0,0,1,1,0,0, 1,0,0,0,0,1,1,.25,1]);
 const n=realmSurfaceNormals(near);
 assert.deepEqual([...n.slice(3,6)],[...n.slice(12,15)]);assert.ok(n[4]<1&&n[4]>.9);
 const separate=realmSurfaceNormals(near,[{start:0,count:3},{start:3,count:3}]);assert.equal(separate[4],1);assert.ok(separate[13]<1);
 const sharp=near.slice();sharp[16]=3;const crease=realmSurfaceNormals(sharp);assert.equal(crease[4],1);assert.ok(crease[13]<.6);
 const wrap=[];wrappedGravelMarks(510,511,4,3,(...a)=>wrap.push(a));assert.equal(wrap.length,4);assert.ok(wrap.some(a=>a[0]===-2&&a[1]===-1));
 const within=[];wrappedGravelMarks(20,20,2,3,(...a)=>within.push(a));assert.equal(within.length,1);
 const meshes=['civita-paved-lanes-and-squares','civita-east-mapped-path-study','civita-east-service-surface-study','civita-district-service-surface-study'].map(name=>result.layer.getObjectByName(name)).filter(Boolean);
 let changed=0,vertices=0;
 for(const {geometry:g} of meshes){
  const positions=g.attributes.position.array,actual=g.attributes.normal.array,expected=realmSurfaceNormals(positions,g.groups.length?g.groups:undefined);
  assert.deepEqual(actual,expected);const original=g.clone();original.computeVertexNormals();const flat=original.attributes.normal.array;
  for(let i=0;i<actual.length;i+=3){assert.ok(Number.isFinite(actual[i])&&Number.isFinite(actual[i+1])&&Number.isFinite(actual[i+2]));assert.ok(Math.abs(Math.hypot(actual[i],actual[i+1],actual[i+2])-1)<1e-5);if(Math.hypot(actual[i]-flat[i],actual[i+1]-flat[i+1],actual[i+2]-flat[i+2])>.01)changed++;vertices++;}
  original.dispose();
 }
 assert.ok(changed>0,'Actual source geometry must contain smoothed normals');console.log('CIVITA-REALM-NORMAL-CONTINUITY-OK',JSON.stringify({meshes:meshes.length,vertices,changed}));
}
