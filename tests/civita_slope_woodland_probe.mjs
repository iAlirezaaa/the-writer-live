import assert from 'node:assert/strict';
import {slopeRouteIndex,planSouthSlopeWoodland,MAX_SOUTH_SLOPE_PATCHES} from '../web/civita-slope-woodland.mjs';
import {planSlopeWoodland,slopeWoodlandWeight,slopeLobeVertex,MAX_SLOPE_PATCHES} from '../web/civita-slope-woodland.mjs';
const ext=[-80,-70,80,70],volumes=[{id:'test',base_y:15,ring:[[-5,-5],[5,-5],[5,5],[-5,5]]}],flat=()=>-5;
const base=planSlopeWoodland(ext,()=>1,flat,{volumes});
const cleared=planSlopeWoodland(ext,()=>1,flat,{volumes,paths:[{points:[[-80,24],[80,24]]}],trees_measured:[[24,36,-5]]});
assert.ok(base.length>0&&base.length<=180);
assert.deepEqual(base,planSlopeWoodland(ext,()=>1,flat,{volumes}));
assert.ok(base.every(p=>p.lobes.length===3&&p.lobes.every(l=>l.y-l.sy<=l.ground)));
assert.ok(cleared.every(p=>Math.abs(p.z-24)>=p.radius+3&&Math.hypot(p.x-24,p.z-36)>=p.radius+3));
assert.equal(planSlopeWoodland(ext,()=>1,()=>10,{volumes}).length,0);
assert.equal(planSlopeWoodland(ext,()=>0,flat,{volumes}).length,0);
assert.equal(planSlopeWoodland(ext,()=>1,flat,{}).length,0);
assert.equal(planSlopeWoodland(ext,()=>1,()=>NaN,{volumes}).length,0);
assert.ok(slopeWoodlandWeight(58,74,44)>.85&&slopeWoodlandWeight(104,112,66)<.85);
assert.equal(slopeWoodlandWeight(58,74,44,0),0);
console.log('CIVITA-LOWER-SLOPE-PROXY-OK',{base:base.length,cleared:cleared.length});

// A 2.7m-wide source-confirmed ledge admits 1.2m radii but not 1.8m or 2.8m.
const diagnostics={},narrow=planSlopeWoodland(ext,(x,z)=>Math.abs(z-30)<=1.35?1:0,flat,{volumes},180,diagnostics);
assert.ok(narrow.length>0&&narrow.every(p=>p.radius===1.2));
assert.equal(diagnostics.accepted,narrow.length);assert.equal(diagnostics.byRadius[1.2],narrow.length);assert.ok(diagnostics.sourceRejected>0);
assert.ok(narrow.every((p,i)=>narrow.slice(i+1).every(q=>Math.hypot(p.x-q.x,p.z-q.z)>=p.radius+q.radius+.1)));
assert.equal(planSlopeWoodland(ext,()=>1,flat,{volumes},0).length,0);
console.log('CIVITA-ADAPTIVE-SLOPE-OK',{narrow:narrow.length,diagnostics});

// Real slopes are not horizontal; the mesh must follow each vertex's ground.
const sloped=(x,z)=>.9*x+.3*z, highVolumes=volumes.map(v=>({...v,base_y:100}));
const tilted=planSlopeWoodland(ext,()=>1,sloped,{volumes:highVolumes});
assert.ok(tilted.length>0);assert.equal(planSlopeWoodland(ext,()=>1,x=>2*x,{volumes:highVolumes}).length,0);
const l=tilted[0].lobes[0],v=slopeLobeVertex(l,[.3,-.8,.2],sloped,()=>1,tilted[0].maxY);
assert.ok(v&&Math.abs(v[1]-sloped(v[0],v[2])-(l.y-l.ground-.8*l.sy))<1e-8);
assert.equal(slopeLobeVertex(l,[0,0,0],sloped,()=>0),null);
console.log('CIVITA-TERRAIN-FOLLOWING-SLOPE-OK',{tilted:tilted.length});

// Coverage budget is technical, not a tree count or measured ground area.
const fullDiag={},full=planSlopeWoodland(ext,()=>1,flat,{volumes},MAX_SLOPE_PATCHES,fullDiag);
assert.ok(full.length>base.length&&full.length<=MAX_SLOPE_PATCHES);
assert.ok(full.every((p,i)=>full.slice(i+1).every(q=>Math.hypot(p.x-q.x,p.z-q.z)>=p.radius+q.radius+.1)));
assert.ok(Math.abs(Object.values(fullDiag.coverageBySector).reduce((s,v)=>s+v.envelopeM2,0)-fullDiag.coverageEnvelopeM2)<1e-6);
let attempted=0;const recovered={},filled=planSlopeWoodland(ext,()=>1,flat,{volumes},180,recovered,()=>++attempted>12);
assert.equal(filled.length,base.length);assert.equal(recovered.geometryRejected,12);assert.equal(recovered.accepted,filled.length);
assert.equal(planSlopeWoodland(ext,()=>1,flat,{volumes},180,{},()=>false).length,0);
console.log('CIVITA-SLOPE-COVERAGE-BACKFILL-OK',{full:full.length,areaEnvelope:fullDiag.coverageEnvelopeM2,geometryRejected:recovered.geometryRejected});

import {slopeLobeNormals} from '../web/civita-slope-woodland.mjs';
const tri=[0,0,0,0,0,1,1,0,0, 0,0,0,1,0,0,0,1,0];
const normals=slopeLobeNormals(tri);assert.equal(normals.length,tri.length);
assert.deepEqual(normals.slice(0,3),normals.slice(9,12));assert.deepEqual(normals.slice(6,9),normals.slice(12,15));
for(let i=0;i<normals.length;i+=3)assert.ok(Math.abs(Math.hypot(...normals.slice(i,i+3))-1)<1e-8);
assert.deepEqual(slopeLobeNormals(Array(9).fill(0)),[0,1,0,0,1,0,0,1,0]);
assert.throws(()=>slopeLobeNormals([1,2,3]),RangeError);console.log('CIVITA-SLOPE-SHARED-NORMALS-OK');

// MAYOR-319: preserve the full primary sequence and fill only independently supported, disjoint smaller envelopes.
import {MAX_SLOPE_INFILL} from '../web/civita-slope-woodland.mjs';
const d319={},expanded=planSlopeWoodland(ext,()=>1,flat,{volumes},180,d319,()=>true,MAX_SLOPE_INFILL);
assert.deepEqual(expanded.slice(0,base.length),base);
assert.equal(d319.primaryAccepted,base.length);assert.ok(d319.infillAccepted>0&&d319.infillAccepted<=MAX_SLOPE_INFILL);
assert.equal(expanded.length,base.length+d319.infillAccepted);
assert.ok(expanded.slice(base.length).every(p=>p.radius<=1.8));
assert.ok(expanded.every((p,i)=>expanded.slice(i+1).every(q=>Math.hypot(p.x-q.x,p.z-q.z)>=p.radius+q.radius+.1)));
assert.equal(planSlopeWoodland(ext,()=>0,flat,{volumes},180,{},()=>true,MAX_SLOPE_INFILL).length,0);
const masked=planSlopeWoodland(ext,(x,z)=>Math.abs(z-30)<=1.35?1:0,flat,{volumes,paths:[{points:[[-80,24],[80,24]]}]},180,{},()=>true,MAX_SLOPE_INFILL);
assert.ok(masked.every(p=>p.radius===1.2&&Math.abs(p.z-24)>=p.radius+3));
console.log('CIVITA-SLOPE-SOURCE-INFILL-OK',{primary:d319.primaryAccepted,infill:d319.infillAccepted,alternatives:d319.supportedAlternatives});

// MAYOR-321: translate OSM paths and reserve actual registered walk envelope.
const routeDiag={},registered={osm_offset:[0,8],routes:[{points:[[-80,0,5],[80,0,5]]}]};
const registeredCover=planSlopeWoodland(ext,()=>1,flat,{volumes,paths:[{points:[[-80,24],[80,24]]}]},180,routeDiag,()=>true,MAX_SLOPE_INFILL,registered);
assert.ok(registeredCover.length>0&&routeDiag.registeredRouteRejected>0);
assert.equal(routeDiag.registeredRouteSegments,1);
assert.ok(registeredCover.every(p=>Math.abs(p.z-32)>=p.radius+3&&Math.abs(p.z)>=p.radius+5));
console.log('CIVITA-SLOPE-REGISTERED-ROUTES-OK',{accepted:registeredCover.length,rejected:routeDiag.registeredRouteRejected});

// MAYOR-322: indexed queries match brute force across negative cell edges, endpoints and varying radii.
const routeFixture=[{a:[-17,-12],b:[34,14],pad:3},{a:[12,12],b:[12,12],pad:6},{a:[-45,16],b:[-12,16],pad:4}];
const indexed=slopeRouteIndex(routeFixture);for(let x=-55;x<=55;x+=.75)for(let z=-30;z<=40;z+=.75)for(const r of [1.2,1.8,2.8]){
 const expected=routeFixture.some(({a,b,pad})=>{const dx=b[0]-a[0],dz=b[1]-a[1],u=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-u*dx,z-a[1]-u*dz)<r+pad;});assert.equal(indexed(x,z,r),expected);
}
const apronExtent=[-80,-70,80,145],apronData={volumes:[{id:'south',base_y:20,ring:[[-5,55],[5,55],[5,65],[-5,65]]}],scarps:[[[-20,75],[0,75],[20,75]]]},apronWalks={osm_offset:[0,0],routes:[{points:[[-80,110,5],[80,110,5]]}]},apronDiag={};
const apron=planSouthSlopeWoodland(apronExtent,()=>1,flat,apronData,apronWalks,[],apronDiag);
assert.ok(apron.length>0&&apron.length<=MAX_SOUTH_SLOPE_PATCHES);assert.ok(apron.every(p=>p.z-p.radius>=80&&p.z+p.radius<=145&&Math.abs(p.z-110)>=p.radius+5));
assert.equal(planSouthSlopeWoodland(apronExtent,()=>.91,flat,apronData,apronWalks,[]).length,0);assert.equal(planSouthSlopeWoodland(apronExtent,()=>1,flat,{...apronData,scarps:[]},apronWalks,[]).length,0);
console.log('CIVITA-SOUTH-SLOPE-STUDY-OK',{patches:apron.length,envelope:apronDiag.coverageEnvelopeM2});

 // MAYOR-349: inward upper-crown sculpt, unchanged ground/rim and old source admission.
import {sculptSlopeCrownUnit,supportedSlopeDetail} from '../web/civita-slope-woodland.mjs';
 for(const u of [[0,-1,0],[1,0,0],[-.6,.8,0],[.3,.5,.4],[0,1,0]]){
  const p=sculptSlopeCrownUnit(u,.23,1);
  assert.deepEqual(p,sculptSlopeCrownUnit(u,.23,1));
  assert.ok(Math.hypot(...p)<=Math.hypot(...u)+1e-9);
  if(u[1]<=0)assert.deepEqual(p,u);
 }
 const crownPatch={x:0,z:0,radius:3,tone:.23,maxY:10,lobes:[{x:0,z:0,y:.4,ground:0,yaw:0,sx:1,sy:1,sz:1}]};
 const crownCoarse=[[1,0,0],[0,1,0],[0,0,1]],crownFine=[...crownCoarse,[.6,.8,0],[0,1,0],[0,0,1]];
 const okShape=supportedSlopeDetail(crownPatch,crownCoarse,crownFine,()=>0,()=>1);
 assert.ok(okShape.shaped&&okShape.detailed);
 const originalUpper=crownFine[3],shift=sculptSlopeCrownUnit(originalUpper,.23,0);
 const blocked=(x,z)=>Math.abs(x-shift[0])<1e-8&&Math.abs(z-shift[2])<1e-8?0:1;
 const oldShape=supportedSlopeDetail(crownPatch,crownCoarse,crownFine,()=>0,blocked);
 assert.ok(oldShape.detailed&&!oldShape.shaped);
 assert.equal(oldShape.verts[9],.6);
 assert.equal(supportedSlopeDetail(crownPatch,crownCoarse,crownFine,()=>0,()=>0),null);
 let sampleCalls=0;
 supportedSlopeDetail(crownPatch,crownCoarse,[...crownFine,...crownFine],()=>0,()=>{sampleCalls++;return 1;});
 assert.equal(sampleCalls,11);
 console.log('CIVITA-SLOPE-CROWN-FORM-OK');
