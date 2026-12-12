// MAYOR-338: source segment across a triangle with measured endpoints near the edges.
import assert from 'node:assert/strict';
import {deriveScarpSegmentControls,createSegmentScarpPlan} from '../web/civita-scarp-segments.mjs';
import {createScarpPlan,scarpHeightAt} from '../web/civita-scarp-refinement.mjs';
const grid={step:4,cols:5,rows:5,extent:[0,0,16,16],heights:new Float32Array(25)};
const walks={routes:[{points:[[14,14],[15,15]]}]};
const data={scarps:[[[4.2,5.8,2],[5.8,4.2,2]]],volumes:[],trees_measured:[],retaining_walls:[],boundary_walls:[],bridge_edges:[]};
assert.equal(deriveScarpSegmentControls(grid,data).length,0);
const extra=deriveScarpSegmentControls(grid,data,{allowMeasuredCells:true});
assert.equal(extra.length,1);
const plan=createSegmentScarpPlan(grid,data,walks,createScarpPlan);
assert.equal(plan.sourceBreaklines.addedRevisitedCells,1);
assert.equal(plan.selected.length,1);
assert.equal(scarpHeightAt(plan,grid,5,5),2);
assert.equal(scarpHeightAt(plan,grid,4,5),0);
for(const p of data.scarps[0])assert.ok(Math.abs(scarpHeightAt(plan,grid,p[0],p[1])-p[2])<2);
const blocked=createSegmentScarpPlan(grid,data,{routes:[{points:[[4,4],[6,6]]}]},createScarpPlan);
assert.equal(blocked.selected.length,0);
const measured={...data,scarps:[...data.scarps,[[5,5,2]]]};
const old=createScarpPlan(grid,measured,walks),preserved=createSegmentScarpPlan(grid,measured,walks,createScarpPlan);
assert.ok(old.selected.length>0);assert.deepEqual(preserved.selected.map(x=>x.p),old.selected.map(x=>x.p));
const ambiguous={...data,scarps:[...data.scarps,[[4.2,5.8,5]]]};
assert.equal(deriveScarpSegmentControls(grid,ambiguous,{allowMeasuredCells:true}).length,0);
assert.equal(createSegmentScarpPlan(grid,data,{routes:[]},createScarpPlan),null);
console.log('CIVITA-SCARP-MEASURED-ENDPOINT-CONTINUITY-OK');

// Actual licensed source: do not count the synthetic fixture as city coverage.
import {readFileSync} from 'node:fs';
const dir=new URL('../web/data/',import.meta.url);
const survey=JSON.parse(readFileSync(new URL('civita-dbt.json',dir),'utf8'));
const walking=JSON.parse(readFileSync(new URL('civita-walks.json',dir),'utf8'));
assert.equal(survey.source.license,'CC-BY-4.0');
const meta=survey.dem.inner,enc=survey.dem.encoding;
const raw=readFileSync(new URL(meta.file,dir));
assert.equal(raw.length,meta.cols*meta.rows*2);
const real={...meta,heights:Float32Array.from({length:meta.cols*meta.rows},(_,i)=>raw.readUInt16LE(i*2)/enc.scale+enc.offset)};
const original=deriveScarpSegmentControls(real,survey);
const baseline=createScarpPlan(real,{...survey,scarps:[...survey.scarps,...original.map(q=>[q.p])]},walking);
const improved=createSegmentScarpPlan(real,survey,walking,createScarpPlan);
assert.ok(baseline&&improved);
const all=new Map(improved.selected.map(q=>[q.key,q]));
for(const q of baseline.selected)assert.deepEqual(all.get(q.key)?.p,q.p,'prior source refinement must remain');
const prior=new Set(baseline.selected.map(q=>q.key));
const gains=improved.selected.filter(q=>!prior.has(q.key));
assert.equal(gains.length,improved.sourceBreaklines.addedRevisitedCells);
// Every earlier admitted cell remains exact; a previously unrefined measured
// cell may gain a surface only if its source residual does not regress.
for(const q of baseline.controls){
 const before=scarpHeightAt(baseline,real,q.x,q.z),after=scarpHeightAt(improved,real,q.x,q.z);
 if(before!==null)assert.equal(after,before,'previously refined control unchanged');
 else if(after!==null)assert.ok(Math.abs(after-q.sourceY)<=Math.abs(q.error)+.200001,'new refinement must not worsen measured control');
}
let span=0;
for(const q of gains){
 assert.equal(q.sourceKind,'segment-interpolated');
 assert.ok(Math.abs(scarpHeightAt(improved,real,q.p[0],q.p[1])-q.p[2])<1e-6);
 assert.ok(q.score>0);span+=q.sourceSpanM;
}
console.log('CIVITA-SCARP-REAL-SOURCE',JSON.stringify({prior:baseline.selected.length,added:gains.length,sourceSpanM:span,projectedTriangleAreaM2:gains.length*meta.step*meta.step/2,revisited:improved.sourceBreaklines.revisitedMeasuredCells}));

// MAYOR-362: compare the earlier town-only domain with the expanded measured inner DEM.
const oldBounds=[-150,-105,155,115];
const oldTown=createSegmentScarpPlan(real,survey,walking,createScarpPlan,{bounds:oldBounds});
assert.ok(oldTown&&improved);
const oldKeys=new Set(oldTown.selected.map(q=>q.key));
for(const q of oldTown.selected)assert.deepEqual(all.get(q.key)?.p,q.p,'existing town source controls must remain unchanged');
const western=improved.selected.filter(q=>!oldKeys.has(q.key));
assert.ok(western.length>=50,'real western and southern breakline coverage must increase materially');
for(const q of western){
 assert.ok(q.p[0]<oldBounds[0]||q.p[0]>oldBounds[2]||q.p[1]<oldBounds[1]||q.p[1]>oldBounds[3]);
 assert.ok(Math.abs(scarpHeightAt(improved,real,q.p[0],q.p[1])-q.p[2])<1e-6);
 assert.ok(q.score>0);
}
console.log('CIVITA-SCARP-WEST-SOUTH',JSON.stringify({previous:oldTown.selected.length,expanded:improved.selected.length,newControls:western.length,newMeasured:western.filter(q=>q.sourceKind!=='segment-interpolated').length,newInterpolated:western.filter(q=>q.sourceKind==='segment-interpolated').length,projectedTriangleAreaM2:western.length*meta.step*meta.step/2}));
