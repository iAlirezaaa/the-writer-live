// MAYOR-397: diagnostic only. Source row offsets are stable only within the input snapshot.
// Horizontal distance to derived non-deck route centre lines is not a swept pedestrian collision.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
export function auditTreeRouteClearance(data,walks,radius=.7){
 if(!Number.isFinite(radius)||radius<=0||radius>10)throw new RangeError('invalid audit radius');
 const rows=[['measured',data.trees_measured],['scattered',data.trees_scattered]];
 const finite=p=>Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
 if(!rows.every(([,r])=>Array.isArray(r)&&r.every(finite))||!Array.isArray(walks.routes))throw new TypeError('invalid input');
 const cell=8,bins=new Map(),key=(x,z)=>x+','+z;
 let segments=0,deckRoutes=0;
 for(const [routeIndex,r] of walks.routes.entries()){
  if(!Array.isArray(r.points)||!r.points.every(finite))throw new TypeError('invalid route');
  if(r.deck){deckRoutes++;continue;}
  for(let i=1;i<r.points.length;i++){
   const a=r.points[i-1],b=r.points[i],dx=b[0]-a[0],dz=b[1]-a[1],len2=dx*dx+dz*dz;
   if(!len2)continue;
   const s={a,b,dx,dz,len2,routeIndex,segmentIndex:i-1,from:r.a,to:r.b};
   segments++;
   for(let u=Math.floor((Math.min(a[0],b[0])-radius)/cell);u<=Math.floor((Math.max(a[0],b[0])+radius)/cell);u++)
    for(let v=Math.floor((Math.min(a[1],b[1])-radius)/cell);v<=Math.floor((Math.max(a[1],b[1])+radius)/cell);v++){
     const k=key(u,v);if(!bins.has(k))bins.set(k,[]);bins.get(k).push(s);
    }
  }
 }
 const hits=[];
 for(const [kind,list] of rows)for(const [index,p] of list.entries()){
  const [x,z]=p;let closest=null;const routes=new Set();
  for(const s of bins.get(key(Math.floor(x/cell),Math.floor(z/cell)))||[]){
   const t=Math.max(0,Math.min(1,((x-s.a[0])*s.dx+(z-s.a[1])*s.dz)/s.len2));
   const distance=Math.hypot(x-s.a[0]-t*s.dx,z-s.a[1]-t*s.dz);
   if(distance>=radius)continue;
   routes.add(s.routeIndex);
   if(!closest||distance<closest.distance)closest={distance,routeIndex:s.routeIndex,segmentIndex:s.segmentIndex,from:s.from,to:s.to,nearest:[s.a[0]+t*s.dx,s.a[1]+t*s.dz]};
  }
  if(closest)hits.push({kind,index,x,z,sourceY:p[2],...closest,routeIndices:[...routes].sort((a,b)=>a-b)});
 }
 return {radius,segments,deckRoutes,measured:rows[0][1].length,scattered:rows[1][1].length,hits};
}
const fixture={trees_measured:[[0,.1,1],[8.1,0,2]],trees_scattered:[[0,4,3],[2,0,4]]};
const walksFixture={routes:[{a:0,b:1,points:[[-2,0],[0,0],[0,0],[8,0]]},{deck:true,points:[[-1,4],[1,4]]}]};
const trial=auditTreeRouteClearance(fixture,walksFixture);
assert.equal(trial.segments,2);assert.equal(trial.deckRoutes,1);
assert.deepEqual(trial.hits.map(h=>[h.kind,h.index]),[['measured',0],['measured',1],['scattered',1]]);
assert.ok(Math.abs(trial.hits[0].distance-.1)<1e-12);
assert.ok(Math.abs(trial.hits[1].distance-.1)<1e-12);
assert.equal(trial.hits[2].distance,0);
assert.throws(()=>auditTreeRouteClearance(fixture,walksFixture,NaN),RangeError);
assert.throws(()=>auditTreeRouteClearance({...fixture,trees_measured:[[NaN,0]]},walksFixture),TypeError);
const read=name=>JSON.parse(readFileSync(new URL('../web/data/'+name,import.meta.url),'utf8'));
const actual=auditTreeRouteClearance(read('civita-dbt.json'),read('civita-walks.json'));
assert.ok(actual.segments>0);
assert.ok(actual.hits.every(h=>h.distance>=0&&h.distance<actual.radius&&h.routeIndices.includes(h.routeIndex)));
console.log('CIVITA-TREE-ROUTE-AUDIT',JSON.stringify(actual));
