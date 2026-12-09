import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CITY_TOURS,createStreetTour} from '../web/civita-street-tour.js';
import {decodeDem,createTerrainSurfaceSampler} from '../web/civita-measured-terrain.js';
const file=n=>new URL('../web/data/'+n,import.meta.url);
const data=JSON.parse(readFileSync(file('civita-dbt.json'),'utf8')),walks=JSON.parse(readFileSync(file('civita-walks.json'),'utf8'));
const grids=[data.dem.inner,data.dem.outer].map(g=>{const b=readFileSync(file(g.file));return decodeDem(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),g,data.dem.encoding);});
const height=createTerrainSurfaceSampler(...grids);let poses=0;
for(const spec of CITY_TOURS){const tour=createStreetTour(walks,spec.id,height);assert.ok(tour,spec.id);const n=Math.ceil(tour.total/.5);
for(let i=0;i<=n;i++){const p=tour.pose(tour.total*i/n);assert.ok(p&&[p.x,p.y,p.z,p.lookX,p.lookY,p.lookZ].every(Number.isFinite));assert.ok(Math.abs(Math.hypot(p.lookX-p.x,p.lookZ-p.z)-4)<1e-7);assert.ok(p.progress>=0&&p.progress<=1);assert.ok(Math.abs(p.y-p.groundY-1.65)<1e-7);assert.ok(Math.abs(p.aimGrade)<=.45);assert.ok(Math.abs(p.lookY-p.y-p.aimGrade*4)<1e-7);poses++;}}
assert.equal(createStreetTour(walks,'historic',()=>NaN),null);assert.equal(createStreetTour(walks,'unknown',height),null);
console.log('CIVITA-STREET-TOUR-OK',JSON.stringify({tours:CITY_TOURS.length,poses}));

const gradeNetwork={hubs:[{name:'Porta Santa Maria'},{name:'Piazza San Donato'}],routes:[{a:0,b:1,points:[[0,0,2],[10,0,2]]}]};
for(const [slope,expected] of [[0,0],[.25,.25],[-.25,-.25],[.5,.45],[-.5,-.45],[3,.45],[-3,-.45]]){
 const t=createStreetTour(gradeNetwork,'historic',(x,z)=>slope*x);assert.ok(t);
 const p=t.pose(1);assert.ok(Math.abs(p.y-(slope+1.65))<1e-7);assert.ok(Math.abs(p.aimGrade-expected)<1e-7);
 assert.ok(Math.abs(p.lookY-p.y-4*expected)<1e-7);assert.ok(Math.abs(t.pose(t.total).aimGrade-expected)<1e-7,'endpoint retains incoming grade');assert.equal(t.pose(NaN),null);assert.equal(t.pose(Infinity),null);assert.equal(t.pose(-Infinity),null);
}
console.log('CIVITA-STREET-TOUR-GRADE-OK');

const bend={hubs:gradeNetwork.hubs,routes:[{a:0,b:1,points:[[0,0,2],[2,0,2],[2,8,2]]}]};
const bp=createStreetTour(bend,'historic',()=>0).pose(1);assert.ok(bp.lookZ>3&&bp.lookX>bp.x);console.log('CIVITA-TOUR-FORWARD-CHORD-OK');

// MAYOR-294: grade/eye remain continuous at the final centimetre on all slopes.
for(const slope of [-.25,.25]) {
 const t=createStreetTour(gradeNetwork,'historic',x=>slope*x);
 const a=t.pose(t.total-.01),b=t.pose(t.total);
 assert.ok(Math.abs(a.aimGrade-b.aimGrade)<1e-7);
 assert.ok(Math.abs(b.lookY-a.lookY)<.01);
 assert.equal(t.pose(-100).progress,0);assert.equal(t.pose(t.total+100).progress,1);
}
console.log('CIVITA-TOUR-ENDPOINT-GRADE-OK');
