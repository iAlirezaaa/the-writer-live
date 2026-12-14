import assert from 'node:assert/strict';
import {courtRegistration,COURT_TIES,aerialCourtRegions,planAerialCourts,aerialCourtVertices,aerialCourtNormals,aerialCourtReliefVertices,aerialCourtReliefRegions} from '../web/civita-aerial-court.mjs';
const fit=courtRegistration();assert.ok(fit&&fit.holdoutPx<2);assert.equal(courtRegistration([...COURT_TIES.slice(0,2),{...COURT_TIES[2],image:[535,40]}]),null);assert.equal(aerialCourtRegions().length,19);
const r=[{id:'fixture',ring:[[-30,-30],[-10,-30],[-10,-10],[-30,-10]],marginM:2}],data={volumes:[{ring:[[-36,-30],[-33,-30],[-33,-10],[-36,-10]],base_y:0}],trees_measured:[],trees_scattered:[]},walks={routes:[{points:[[-30,-20,1],[-10,-20,1]]}],hubs:[{kind:'square',x:99,z:99}]};
const p=planAerialCourts(data,walks,()=>0,r);assert.ok(p.areaM2>0);assert.equal(p.cells.length,p.areaM2);assert.ok(p.cells.every(c=>Math.abs(c.z+.5+20)>2));assert.equal(aerialCourtVertices(p.cells).length,p.cells.length*72);assert.equal(planAerialCourts(data,null,()=>0,r).areaM2,0);assert.equal(planAerialCourts(data,walks,()=>NaN,r).areaM2,0);assert.equal(planAerialCourts(data,walks,(x,z)=>x,r).areaM2,0);assert.ok(planAerialCourts({...data,trees_measured:[[-20,-15,0]]},walks,()=>0,r).areaM2<p.areaM2);assert.ok(planAerialCourts({...data,boundary_walls:[[[-30,-15],[-10,-15]]]},walks,()=>0,r).areaM2<p.areaM2);console.log('AERIAL-COURT-OK',JSON.stringify({fixtureAreaM2:p.areaM2,holdoutPx:fit.holdoutPx,regions:aerialCourtRegions().map(r=>r.id)}));

// Flat terrain must not acquire a raised one-metre mound pattern; shared normals are continuous.
const verts=aerialCourtVertices(p.cells),normals=aerialCourtNormals(verts);assert.equal(normals.length,verts.length);
for(let i=0;i<verts.length;i+=3){assert.equal(verts[i+1],.045);assert.deepEqual(normals.slice(i,i+3),[0,1,0]);}
const slope=p.cells.slice(0,2).map(c=>({...c,points:c.points.map(q=>[q[0],q[0]*.1+q[2]*.05,q[2]])}));
const sv=aerialCourtVertices(slope),sn=aerialCourtNormals(sv);for(let i=0;i<sn.length;i+=3){assert.ok(Math.abs(Math.hypot(...sn.slice(i,i+3))-1)<1e-10);assert.ok(sn[i+1]>.99);assert.ok(Math.abs(sn[i]+.1*sn[i+1])<1e-9);assert.ok(Math.abs(sn[i+2]+.05*sn[i+1])<1e-9);}
console.log('AERIAL-COURT-CONTINUOUS-NORMALS-OK');

// Southern coverage is explicit, not a blanket relaxation of the northern admission window.
const regions=aerialCourtRegions();assert.deepEqual(regions.map(r=>r.id),['NW-01','N-02','N-03','NW-04','S-01','S-02','N-04','C-01','S-03','W-05','N-05','S-04','S-05','N-06','N-07','W-06','S-06','E-01','E-02']);
for(const r of regions.filter(r=>r.id.startsWith('S-')||r.id==='W-05'))assert.ok(r.ring.every(q=>q[1]>15&&q[1]<65));
const southRegion={id:'S-01',ring:[[-10,25],[10,25],[10,45],[-10,45]],marginM:2};
const southData={volumes:[{ring:[[-16,25],[-13,25],[-13,45],[-16,45]],base_y:0}],trees_measured:[],trees_scattered:[]};
const southWalks={routes:[{points:[[-10,35,1],[10,35,1]]}],hubs:[{kind:'square',x:99,z:99}]};
const sp=planAerialCourts(southData,southWalks,()=>0,[southRegion]);assert.ok(sp.areaM2>0);assert.equal(planAerialCourts(southData,southWalks,()=>0,[{...southRegion,id:'unknown'}]).areaM2,0);assert.ok(sp.cells.every(c=>Math.abs(c.z+.5-35)>2));
assert.equal(planAerialCourts(southData,southWalks,()=>NaN,[southRegion]).areaM2,0);
console.log('AERIAL-COURT-SOUTH-BOUNDED-OK',JSON.stringify({fixtureAreaM2:sp.areaM2}));

// Report why each reviewed polygon is empty without weakening existing safety margins.
for(const key of Object.keys(p.rejected))assert.equal(Object.values(p.rejectedByRegion).reduce((sum,r)=>sum+r[key],0),p.rejected[key]);
assert.ok(p.rejectedByRegion.fixture.routeWall>0);
for(const id of ['S-03','W-05','S-04','S-05','S-06'])assert.equal(planAerialCourts(southData,southWalks,()=>0,[{...southRegion,id}]).areaM2,sp.areaM2);
console.log('AERIAL-COURT-DISTRICT-REJECTION-OK');

// Source-screened relief must preserve all accepted cells and clearance-hole borders.
const reliefCells=[];for(let x=0;x<5;x++)for(let z=0;z<5;z++)if(x!==2||z!==2)reliefCells.push({id:'fixture',x,z,points:[[0,0],[0,.5],[0,1],[.5,1],[1,1],[1,.5],[1,0],[.5,0],[.5,.5]].map(([u,v])=>[x+u,0,z+v])});
const rp={id:'p',region:'fixture',ring:[[-1,-1],[-1,6],[6,6],[6,-1]]};const rr=aerialCourtReliefVertices(reliefCells,[rp]);assert.equal(rr.vertices.length,reliefCells.length*72);assert.equal(rr.maxLiftM,.42);assert.ok(rr.raisedCells>0);assert.equal(aerialCourtReliefVertices(reliefCells,[{...rp,region:'other'}]).raisedCells,0);assert.equal(aerialCourtReliefRegions().length,4);const heights=new Map();for(let i=0;i<rr.vertices.length;i+=3){const [x,y,z]=rr.vertices.slice(i,i+3),k=x+','+z;if(heights.has(k))assert.equal(heights.get(k),y);heights.set(k,y);if(x===0||x===5||z===0||z===5||(x>=2&&x<=3&&z>=2&&z<=3))assert.ok(Math.abs(y-.045)<1e-9);}
console.log('AERIAL-COURT-RELIEF-OK',JSON.stringify({raisedCells:rr.raisedCells,maxLiftM:rr.maxLiftM}));

// MAYOR-316: added source outlines are unique, bounded and cannot override old coverage.
const allRegions=aerialCourtRegions();assert.equal(new Set(allRegions.map(x=>x.id)).size,19);assert.ok(allRegions.slice(10,17).every(r=>r.marginM===2&&r.ring.every(p=>p[0]>=-120&&p[0]<=100&&p[1]>=-110&&p[1]<=65)));const union=planAerialCourts(southData,southWalks,()=>0,[southRegion,{...southRegion,id:'S-04'}]);assert.equal(union.areaM2,sp.areaM2);assert.equal(union.byRegion['S-04'],undefined);console.log('AERIAL-COURT-MAYOR316-BOUNDED-OK');

// MAYOR-317: new candidates do not override admitted cover or bypass the slope/route guards.
const newRegions=allRegions.slice(13,17);assert.deepEqual(newRegions.map(r=>r.id),['N-06','N-07','W-06','S-06']);assert.ok(newRegions.every(r=>r.marginM===2&&r.ring.every(p=>p.every(Number.isFinite))));assert.ok(aerialCourtReliefRegions().some(p=>p.region==='N-05'&&p.id==='N05-low-pocket'));assert.equal(planAerialCourts(southData,southWalks,(x,z)=>x,[{...southRegion,id:'S-06'}]).areaM2,0);console.log('AERIAL-COURT-MAYOR317-SOURCE-BOUND-OK');

import {aerialCourtColour,aerialCourtColors,COURT_COLOUR_EVIDENCE} from '../web/civita-aerial-court.mjs';
assert.equal(COURT_COLOUR_EVIDENCE['N-05'].n,2);
assert.deepEqual(aerialCourtColour('N-05',0,0),aerialCourtColour('N-05',50,-30));
assert.notDeepEqual(aerialCourtColour('S-03',1,2),aerialCourtColour('NW-04',1,2));
assert.notDeepEqual(aerialCourtColour('N-03',1,2),aerialCourtColour('N-03',5,4));
const cv=aerialCourtReliefVertices(reliefCells.map(c=>({...c,id:'N-03'})),[]).vertices;
const cc=aerialCourtColors(reliefCells.map(c=>({...c,id:'N-03'})),cv);
assert.equal(cc.length,cv.length);assert.ok(cc.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
const cshared=new Map();for(let i=0;i<cv.length;i+=3){const k=cv.slice(i,i+3).join(',');const v=cc.slice(i,i+3);if(cshared.has(k))assert.deepEqual(v,cshared.get(k));cshared.set(k,v);}
assert.throws(()=>aerialCourtColors([],cv),RangeError);
console.log('AERIAL-COURT-SOURCE-COLOUR-OK');

// MAYOR-332: independent third anchor and explicitly bounded east extension.
assert.ok(fit.holdoutOffsetPx>=20);
const [a,b]=COURT_TIES;const midpoint=(p,q)=>p.map((v,i)=>(v+q[i])/2);
assert.equal(courtRegistration([a,b,{id:'collinear',survey:midpoint(a.survey,b.survey),image:midpoint(a.image,b.image)}]),null);
assert.equal(courtRegistration(null),null);assert.equal(courtRegistration([a,b,{id:'bad',survey:[1],image:[1,2]}]),null);
const eastRegions=allRegions.slice(17);assert.deepEqual(eastRegions.map(r=>r.id),['E-01','E-02']);
assert.ok(eastRegions.every(r=>r.ring.every(([x,z])=>x>=75&&x<=112&&z>=-32&&z<=15)));
const eastFixture={id:'E-01',ring:[[96,-25],[110,-25],[110,-10],[96,-10]],marginM:2};
const ed={volumes:[{ring:[[90,-25],[93,-25],[93,-10],[90,-10]],base_y:0}],trees_measured:[],trees_scattered:[]};
const ew={routes:[{points:[[96,-17,1],[110,-17,1]]}],hubs:[{kind:'square',x:0,z:0}]};
const ep=planAerialCourts(ed,ew,()=>0,[eastFixture]);assert.ok(ep.areaM2>0);assert.equal(planAerialCourts(ed,ew,()=>0,[{...eastFixture,id:'unknown'}]).areaM2,0);
assert.equal(planAerialCourts(ed,ew,(x,z)=>x,[eastFixture]).areaM2,0);assert.ok(ep.cells.every(c=>Math.abs(c.z+.5+17)>2));
assert.ok(COURT_COLOUR_EVIDENCE['E-01'].n===679&&COURT_COLOUR_EVIDENCE['E-02'].n===695);
console.log('AERIAL-COURT-MAYOR332-EAST-BOUND-OK',JSON.stringify({fixtureAreaM2:ep.areaM2,holdoutOffsetPx:fit.holdoutOffsetPx}));

// MAYOR-333: the flat court gate stays unchanged; opt-in support admits only east cells on a sampled planar slope.
import {eastSlopeSupport} from '../web/civita-aerial-court.mjs';
const sloped=(x,z)=>-9+.65*(x-96)+.1*(z+25);
const slopeCandidate=planAerialCourts(ed,ew,sloped,[eastFixture],{exactSurface:true});
assert.ok(slopeCandidate.slopeSupport.accepted>0);
assert.equal(slopeCandidate.slopeSupport.accepted,slopeCandidate.cells.filter(c=>c.surfaceMode==='east-slope').length);
assert.ok(slopeCandidate.cells.every(c=>Math.abs(c.z+.5+17)>2));
assert.equal(planAerialCourts(ed,ew,sloped,[eastFixture]).slopeSupport.accepted,0);
assert.equal(planAerialCourts(ed,ew,sloped,[{...eastFixture,id:'N-04'}],{exactSurface:true}).slopeSupport.accepted,0);
const supportPoints=[[0,0],[0,.5],[0,1],[.5,1],[1,1],[1,.5],[1,0],[.5,0],[.5,.5]].map(([x,z])=>[x,-9+.65*x+.1*z,z]);
assert.ok(eastSlopeSupport(supportPoints,(x,z)=>-9+.65*x+.1*z,0));
assert.equal(eastSlopeSupport(supportPoints,(x,z)=>-9+.65*x+.1*z+.07*Math.sin(2*Math.PI*x)**2,0),false);
assert.equal(eastSlopeSupport(supportPoints,()=>NaN,0),false);
assert.equal(eastSlopeSupport(supportPoints.map(([x,y,z])=>[x,-9+1.1*x,z]),(x,z)=>-9+1.1*x,0),false);
assert.equal(eastSlopeSupport(supportPoints.map(([x,y,z])=>[x,y-20,z]),(x,z)=>-29+.65*x+.1*z,0),false);
const rootsEast=planAerialCourts({...ed,trees_measured:[[102,-22,0]]},ew,sloped,[eastFixture],{exactSurface:true});assert.ok(rootsEast.areaM2<slopeCandidate.areaM2);
const wallEast=planAerialCourts({...ed,scarps:[[[101,-25],[101,-10]]]},ew,sloped,[eastFixture],{exactSurface:true});assert.ok(wallEast.areaM2<slopeCandidate.areaM2);
const slopeVertices=aerialCourtVertices(slopeCandidate.cells);assert.equal(slopeVertices.length,slopeCandidate.areaM2*72);assert.ok(slopeVertices.every(Number.isFinite));
console.log('AERIAL-EAST-SLOPE-SUPPORT-OK',JSON.stringify({fixtureArea:slopeCandidate.areaM2,slope:slopeCandidate.slopeSupport}));

// MAYOR-334: local ground datum only in occupancy-aware opt-in east mode.
const deepSlope=(x,z)=>-28+.65*(x-96)+.1*(z+25);
assert.equal(planAerialCourts(ed,ew,deepSlope,[eastFixture],{exactSurface:true}).areaM2,0);
const deepCandidate=planAerialCourts(ed,ew,deepSlope,[eastFixture],{exactSurface:true,eastOccupied:()=>false});
assert.ok(deepCandidate.areaM2>0);
assert.equal(deepCandidate.slopeSupport.groundRelative,deepCandidate.areaM2);
assert.equal(planAerialCourts(ed,ew,deepSlope,[eastFixture],{exactSurface:true,eastOccupied:()=>true}).areaM2,0);
assert.equal(planAerialCourts(ed,ew,deepSlope,[eastFixture],{exactSurface:true,eastOccupied:()=>undefined}).areaM2,0);
assert.equal(planAerialCourts(ed,ew,deepSlope,[eastFixture],{eastOccupied:()=>false}).areaM2,0);
assert.equal(planAerialCourts(ed,ew,(x,z)=>-30+1.1*(x-96),[eastFixture],{exactSurface:true,eastOccupied:()=>false}).areaM2,0);
const half=planAerialCourts(ed,ew,deepSlope,[eastFixture],{exactSurface:true,eastOccupied:x=>x<103});
assert.ok(half.areaM2>0&&half.areaM2<deepCandidate.areaM2&&half.cells.every(c=>c.x>=103));
console.log('AERIAL-EAST-GROUND-RELATIVE-OK',JSON.stringify({area:deepCandidate.areaM2,partialArea:half.areaM2,occupiedRejected:half.slopeSupport.occupiedRejected}));

// Real Three.js projection fixture: translated layer, indexed mesh, instance and unrelated terrain.
import {readFileSync} from 'node:fs';
import {eastCoverOccupancy} from '../web/civita-aerial-court.mjs';
const threeSource=readFileSync(new URL('../web/vendor/three.module.js',import.meta.url),'utf8');
const THREE=await import('data:text/javascript;base64,'+Buffer.from(threeSource).toString('base64'));
const world=new THREE.Group(),layer=new THREE.Group();world.position.set(22,3,40);layer.position.set(9,2,5);world.add(layer);
const geometry=new THREE.BufferGeometry();
geometry.setAttribute('position',new THREE.Float32BufferAttribute([100.2,0,-20.8,100.8,0,-20.2,100.2,0,-20.2],3));geometry.setIndex([0,1,2]);
const mat=new THREE.MeshBasicMaterial(),mesh=new THREE.Mesh(geometry,mat);mesh.name='woodland-cover-fixture';layer.add(mesh);
const instance=new THREE.InstancedMesh(new THREE.BoxGeometry(.4,.4,.4),mat,1);instance.name='civita-woodland-understory-study';instance.setMatrixAt(0,new THREE.Matrix4().makeTranslation(105.5,0,-15.5));layer.add(instance);
const ignored=new THREE.Mesh(new THREE.BoxGeometry(4,1,4),mat);ignored.name='civita-terrain-inner';ignored.position.set(110,0,-5);layer.add(ignored);
const index=eastCoverOccupancy(THREE,layer);
assert.ok(index&&index.meshes===2);
assert.equal(index.occupied(100,-21),true);assert.equal(index.occupied(105,-16),true);
assert.equal(index.occupied(109,-6),false);assert.equal(index.occupied(113,-6),true);
console.log('AERIAL-EAST-OCCUPANCY-OK',JSON.stringify({meshes:index.meshes,blockedCells:index.blockedCells}));


 // MAYOR-335: retain the exact baseline and feather exposed edges without enlarging it.
import {aerialCourtPreservesBaseline,aerialCourtEdgeRGBA} from '../web/civita-aerial-court.mjs';
{
const edgeCell=(x,z)=>({id:'edge',x,z,points:[[0,0],[0,.5],[0,1],[.5,1],[1,1],[1,.5],[1,0],[.5,0],[.5,.5]].map(([u,v])=>[x+u,0,z+v])});
const aa=edgeCell(0,0),bb=edgeCell(1,0),cc=edgeCell(0,1),dd=edgeCell(1,1);
const edgeCells=[aa,bb,cc,dd],edgeVerts=aerialCourtVertices(edgeCells),edgeColors=aerialCourtEdgeRGBA(edgeCells,edgeVerts,edgeVerts.map(()=>.5));
assert.equal(edgeColors.length,edgeVerts.length/3*4);
for(let i=0;i<edgeVerts.length;i+=3){const x=edgeVerts[i],z=edgeVerts[i+2],alpha=edgeColors[i/3*4+3];assert.equal(alpha,x===0||z===0||x===2||z===2?0:1);}
const hole=[aa,bb,cc],holeVerts=aerialCourtVertices(hole),holeColors=aerialCourtEdgeRGBA(hole,holeVerts,holeVerts.map(()=>.5));
for(let i=0;i<holeVerts.length;i+=3)if(holeVerts[i]===1&&holeVerts[i+2]===1)assert.equal(holeColors[i/3*4+3],0);
assert.ok(aerialCourtPreservesBaseline([aa,bb],edgeCells));
assert.equal(aerialCourtPreservesBaseline([aa,bb],[aa,cc]),false);
assert.equal(aerialCourtPreservesBaseline([aa],[aa,aa]),false);
assert.equal(aerialCourtPreservesBaseline([aa],[{...aa,points:aa.points.map(([x,y,z])=>[x,y+.01,z])}]),false);
assert.throws(()=>aerialCourtEdgeRGBA([aa],[],[]),RangeError);
console.log('AERIAL-COURT-EDGE-BASELINE-OK');
}


// MAYOR-336: bounded regional source screen, exact terrain, existing coverage retention.
import {REGIONAL_SLOPE_CELLS,regionalSlopeScreen,extendRegionalSlopePlan,regionalCoverOccupancy} from '../web/civita-aerial-court.mjs';
{
 const data={volumes:[{ring:[[58,17],[61,17],[61,30],[58,30]],base_y:0}],trees_measured:[],trees_scattered:[]};
 const walks={routes:[{points:[[50,10,1],[60,10,1]]}],hubs:[{kind:'square',x:0,z:0}]};
 const height=(x,z)=>-20+.2*x;
 const base=planAerialCourts(data,walks,height);
 const added=extendRegionalSlopePlan(base,data,walks,height,()=>false);
 assert.equal(Object.values(REGIONAL_SLOPE_CELLS).flat().length,22);
 assert.equal(added.slopeSupport.regional.accepted,18);
 assert.equal(added.byRegion['S-04'],2);assert.equal(added.byRegion['S-06'],16);
 assert.ok(aerialCourtPreservesBaseline(base.cells,added.cells));
 assert.ok(added.cells.slice(base.cells.length).every(c=>regionalSlopeScreen(c.id,c.x,c.z)));
 assert.equal(added.rejected.height,base.rejected.height-18);
 assert.equal(Object.values(added.rejectedByRegion).reduce((n,r)=>n+r.height,0),added.rejected.height);
 assert.equal(extendRegionalSlopePlan(base,data,walks,height,()=>true).areaM2,base.areaM2);
 assert.equal(extendRegionalSlopePlan(base,data,walks,height,()=>undefined).areaM2,base.areaM2);
 assert.equal(extendRegionalSlopePlan(base,data,walks,(x,z)=>-20+1.1*x,()=>false).areaM2,base.areaM2);
 assert.equal(regionalSlopeScreen('S-06',68,20),true);
 assert.equal(regionalSlopeScreen('S-06',68,19),false);
 assert.equal(regionalSlopeScreen('N-07',68,20),false);
 const root=new THREE.Group(),terrain=new THREE.Group();root.add(terrain);
 const garden=new THREE.Mesh(new THREE.BoxGeometry(.4,.4,.4),mat);garden.name='civita-garden-fixture';garden.position.set(68.5,0,20.5);root.add(garden);
 const regional=regionalCoverOccupancy(THREE,terrain);
 assert.ok(regional&&regional.meshes===1);
 assert.equal(regional.occupied(68,20),true);assert.equal(regional.occupied(69,20),false);assert.equal(regional.occupied(68,19),true);
 const partial=extendRegionalSlopePlan(base,data,walks,height,regional.occupied);
 assert.equal(partial.slopeSupport.regional.accepted,17);
 console.log('AERIAL-REGIONAL-SLOPE-OK',JSON.stringify({fixture:added.slopeSupport.regional,blockedGarden:1}));
}


// MAYOR-384 — bounded material response; geometry/alpha boundaries unchanged.
import {courtSurfaceTone,finishAerialCourtMaterial} from '../web/civita-aerial-court.mjs';
{
 let n=0;
 for(const b of [0,.25,.5,.75,1])for(const f of [0,.25,.5,.75,1])for(const p of [0,.08,.2,.35,.4,.7,1.5,2]){
  const k=courtSurfaceTone(b,f,p);assert.ok(k>=.86-1e-9&&k<=1.14+1e-9);if(p>=1.5)assert.equal(k,1);n++;
 }
 assert.equal(courtSurfaceTone(NaN,1,0),1);
 assert.equal(courtSurfaceTone(.5,.5,0),1);
 const material=finishAerialCourtMaterial({userData:{retained:true}});
 const shader={vertexShader:'#include <common>\n#include <worldpos_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>'};
 material.onBeforeCompile(shader);
 assert.ok(shader.vertexShader.includes('modelMatrix*vec4(transformed,1.0)'));
 assert.ok(shader.fragmentShader.includes('length(fwidth(vCourtWorldXZ))'));
 assert.ok(shader.fragmentShader.includes('diffuseColor.a=smoothstep(0.0,1.0,diffuseColor.a)'));
 assert.equal(material.userData.retained,true);
 assert.equal(material.customProgramCacheKey(),'civita-court-finish-mayor384');
 console.log('CIVITA-COURT-SURFACE-FINISH-OK',{toneChecks:n});
}

import {planAerialCourtHalfInfill} from '../web/civita-aerial-court.mjs';
const mayor392Half=planAerialCourtHalfInfill(p,data,walks,()=>0,r);
assert.ok(mayor392Half.cells.length>0);
assert.equal(mayor392Half.areaM2,mayor392Half.cells.length/4);
assert.equal(mayor392Half.triangles,mayor392Half.cells.length*8);
assert.equal(new Set(mayor392Half.cells.map(c=>c.x+','+c.z)).size,mayor392Half.cells.length);
for(const c of mayor392Half.cells){
 assert.ok(!p.cells.some(b=>c.x>=b.x&&c.x<b.x+1&&c.z>=b.z&&c.z<b.z+1));
 assert.ok(p.cells.some(b=>[[.5,0],[-.5,0],[0,.5],[0,-.5]].some(([u,v])=>c.x+u>=b.x&&c.x+u<b.x+1&&c.z+v>=b.z&&c.z+v<b.z+1)));
 assert.ok(c.points.every(v=>v[1]===0));
}
assert.equal(planAerialCourtHalfInfill(p,data,walks,()=>NaN,r).areaM2,0);
assert.equal(planAerialCourtHalfInfill({cells:[]},data,walks,()=>0,r).areaM2,0);
console.log('MAYOR-392-COURT-HALF-INFILL',JSON.stringify({areaM2:mayor392Half.areaM2,triangles:mayor392Half.triangles}));

// MAYOR-393 — mixed-resolution shared edge stays continuous, exterior stays feathered.
import {aerialCourtMixedEdgeRGBA} from '../web/civita-aerial-court.mjs';
{
 const make=(x,z,step)=>({id:'fixture',x,z,points:[[0,0],[0,.5],[0,1],[.5,1],[1,1],[1,.5],[1,0],[.5,0],[.5,.5]].map(([u,v])=>[x+u*step,0,z+v*step])});
 const coarse=[make(0,0,1)],fine=[make(1,0,.5),make(1,.5,.5)];
 const cv=aerialCourtVertices(coarse),fv=aerialCourtVertices(fine),rgb=v=>v.map(()=>.5);
 const ca=aerialCourtMixedEdgeRGBA(coarse,fine,cv,rgb(cv),1),fa=aerialCourtMixedEdgeRGBA(coarse,fine,fv,rgb(fv),.5);
 const alpha=(v,a,x,z)=>{const values=[];for(let i=0;i<v.length;i+=3)if(v[i]===x&&v[i+2]===z)values.push(a[i/3*4+3]);assert.ok(values.length);assert.ok(values.every(n=>n===values[0]));return values[0];};
 assert.equal(alpha(cv,ca,1,.5),1);assert.equal(alpha(fv,fa,1,.5),1);
 assert.equal(alpha(fv,fa,1,.25),.5);assert.equal(alpha(fv,fa,1,.75),.5);
 assert.equal(alpha(cv,ca,1,0),0);assert.equal(alpha(fv,fa,1,0),0);
 assert.equal(alpha(fv,fa,1.5,.5),0);assert.equal(alpha(cv,ca,0,.5),0);
 assert.deepEqual(aerialCourtMixedEdgeRGBA(coarse,[],cv,rgb(cv),1),aerialCourtEdgeRGBA(coarse,cv,rgb(cv)));
 const partial=[fine[0]],pv=aerialCourtVertices(partial);
 assert.equal(alpha(pv,aerialCourtMixedEdgeRGBA(coarse,partial,pv,rgb(pv),.5),1,.25),0);
 assert.throws(()=>aerialCourtMixedEdgeRGBA(coarse,fine,cv,rgb(cv),.25),RangeError);
 console.log('MAYOR-393-MIXED-COURT-SEAM-OK');
}

// MAYOR-409: triangle interior conformance, including both directions of relief.
import {conformCourtTriangleInteriors} from '../web/civita-aerial-court.mjs';
{
 const p=[0,.045,0,1,.045,0,0,.045,1,1,.045,0,1,.045,1,0,.045,1];
 const rgba=[.1,.2,.3,0,.2,.3,.4,1,.3,.4,.5,1,.2,.3,.4,1,.4,.5,.6,0,.3,.4,.5,1];
 const plane=conformCourtTriangleInteriors(p,rgba,()=>0);
 assert.deepEqual(plane.vertices,p);assert.deepEqual(plane.rgba,rgba);
 assert.equal(plane.stats.correctedTriangles,0);
 for(const sign of [-1,1]){
  const bump=(x,z)=>sign*.1*Math.sin(Math.PI*x)*Math.sin(Math.PI*z);
  const r=conformCourtTriangleInteriors(p,rgba,bump);
  assert.equal(r.stats.inputTriangles,2);assert.equal(r.stats.outputTriangles,6);
  assert.equal(r.stats.correctedTriangles,2);assert.equal(r.stats.correctedAreaM2,1);
  assert.ok(r.stats.maxCorrectionM>0&&r.stats.maxCorrectionM<=.25);
  for(let i=0;i<r.vertices.length;i+=3){
   const [x,y,z]=r.vertices.slice(i,i+3);
   assert.ok(Math.abs(y-bump(x,z)-.045)<1e-9);
   if(x===1/3&&z===1/3)assert.ok(Math.abs(r.rgba[i/3*4+3]-2/3)<1e-9);
  }
  for(let i=0;i<p.length;i+=3)assert.ok(r.vertices.some((_,j)=>j%3===0&&p.slice(i,i+3).every((v,k)=>r.vertices[j+k]===v)));
 }
 const invalid=conformCourtTriangleInteriors(p,rgba,()=>NaN);assert.deepEqual(invalid.vertices,p);assert.equal(invalid.stats.unsafeTriangles,2);
 const steep=conformCourtTriangleInteriors(p,rgba,(x,z)=>Math.sin(Math.PI*x)*Math.sin(Math.PI*z));assert.deepEqual(steep.vertices,p);
 assert.throws(()=>conformCourtTriangleInteriors(p,[],()=>0),RangeError);
 console.log('CIVITA-COURT-INTERIOR-CONFORMANCE-OK');
}
