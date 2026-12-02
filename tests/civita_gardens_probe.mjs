import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {validateCivitaGardens,loadCivitaGardens,planCivitaGardens,buildCivitaGardens,gardenPlantSupport,gardenClearance} from '../web/civita-gardens.js';
import {decodeDem,createTerrainSurfaceSampler} from '../web/civita-measured-terrain.js';
const file=n=>new URL('../web/data/'+n,import.meta.url),data=JSON.parse(readFileSync(file('civita-dbt.json'))),source=JSON.parse(readFileSync(file('civita-gardens.json'))),walks=JSON.parse(readFileSync(file('civita-walks.json')));
const sourceText=readFileSync(file('civita-gardens.json'),'utf8');assert.ok(!/"(?:user|uid)"\s*:/.test(sourceText),'no contributor personal metadata');
assert.equal(validateCivitaGardens(source),source);
for(const corrupt of [s=>{s.source.license='unknown';},s=>{s.feature.coordinates[0][0]+=.0001;},s=>{s.feature.node_refs[0]=1;},s=>{s.feature.version=0;}]){const s=structuredClone(source);corrupt(s);assert.throws(()=>validateCivitaGardens(s));}
assert.equal(await loadCivitaGardens(async()=>{throw Error('offline');}),null);
assert.equal(await loadCivitaGardens(async()=>({ok:false})),null);
assert.equal(await loadCivitaGardens(async()=>({ok:true,json:async()=>({})})),null);
assert.deepEqual(await loadCivitaGardens(async()=>({ok:true,json:async()=>source})),source);
assert.equal(planCivitaGardens(null,data,walks,()=>0),null);
const grid=g=>{const b=readFileSync(file(g.file));return decodeDem(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),g,data.dem.encoding);};
const heightAt=createTerrainSurfaceSampler(grid(data.dem.inner),grid(data.dem.outer));
const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex'),before=hash([data,walks,source]);
const plan=planCivitaGardens(source,data,walks,heightAt);
assert.ok(plan.areaM2>100&&plan.areaM2<130);assert.ok(plan.ground.length*.25>60);assert.ok(plan.plants.length>15&&plan.plants.length<200);
const clear=gardenClearance(data,walks);
assert.ok(plan.tufts.length>0&&plan.tufts.length<700,'bounded rooted groundcover');
for(const t of plan.tufts){
 assert.ok(clear(t.x,t.z,.11)&&Number.isFinite(t.height)&&t.height>.1&&t.height<.32);
 const h=[heightAt(t.x,t.z),...Array.from({length:8},(_,i)=>heightAt(t.x+.07*Math.cos(i*Math.PI/4),t.z+.07*Math.sin(i*Math.PI/4)))];
 assert.ok(h.every(Number.isFinite));assert.ok(Math.abs(t.y-(Math.min(...h)-.012))<1e-9);
 assert.ok(plan.plants.every(p=>Math.hypot(p.x-t.x,p.z-t.z)>=p.r+.13-1e-9));
}
for(const p of plan.plants){assert.ok(gardenPlantSupport(p.x,p.z,p.r,plan.ring,heightAt,clear));assert.ok(p.support.max-p.support.min<=p.r*.9+1e-9);assert.equal(p.y,heightAt(p.x,p.z));}
const square=[[-2,-2],[2,-2],[2,2],[-2,2],[-2,-2]];
assert.ok(gardenPlantSupport(0,0,.2,square,(x,z)=>x*.2,()=>true));
assert.equal(gardenPlantSupport(0,0,.2,square,()=>NaN,()=>true),null);
assert.equal(gardenPlantSupport(0,0,.2,square,x=>x,()=>true),null);
assert.equal(gardenPlantSupport(0,0,.2,square,()=>0,()=>false),null);
assert.equal(gardenPlantSupport(1.9,0,.2,square,()=>0,()=>true),null);
assert.equal(gardenPlantSupport(0,0,.2,square,(x,z)=>Math.abs(x-.1)<.005&&Math.abs(z)<.005?1:0,()=>true),null,'inner footprint ridge rejected');
const buildingClear=gardenClearance({volumes:[{ring:square}]},{routes:[]});assert.equal(buildingClear(0,0,.2),false);assert.equal(buildingClear(2.1,0,.2),false);assert.equal(buildingClear(2.5,0,.2),true);
const pathClear=gardenClearance({volumes:[]},{routes:[{points:[[-5,0,1],[5,0,1]]}]});assert.equal(pathClear(0,1.1,.2),false);assert.equal(pathClear(0,1.3,.2),true);
const text=readFileSync(new URL('../web/vendor/three.module.js',import.meta.url),'utf8'),THREE=await import('data:text/javascript;base64,'+Buffer.from(text).toString('base64'));
const parent=new THREE.Group(),built=buildCivitaGardens(THREE,parent,source,data,walks,heightAt);assert.equal(buildCivitaGardens(THREE,parent,null,data,walks,heightAt),null);
const ground=built.layer.getObjectByName('civita-garden-groundcover'),p=ground.geometry.attributes.position;
let groundTriangles=0,worstGroundDifference=0;
for(let i=0;i<p.count;i+=3){
 let x=0,y=0,z=0;for(let j=0;j<3;j++){x+=p.getX(i+j)/3;y+=p.getY(i+j)/3;z+=p.getZ(i+j)/3;}
 worstGroundDifference=Math.max(worstGroundDifference,Math.abs(y-heightAt(x,z)-.018));assert.ok(Math.abs(y-heightAt(x,z)-.018)<.0041,'groundcover follows actual rendered terrain within 4mm');groundTriangles++;
}
const groundHeights=Array.from(p.array).filter((_,i)=>i%3===1);assert.ok(Math.max(...groundHeights)-Math.min(...groundHeights)>5,'original terrain relief retained');
let instances=0,instanceDisposals=0,geometryDisposals=0,materialDisposals=0;const gs=new Set(),ms=new Set();
built.layer.traverse(o=>{if(o.isInstancedMesh){instances+=o.count;assert.ok(o.frustumCulled&&o.boundingSphere?.radius>0);o.addEventListener('dispose',()=>instanceDisposals++);}if(o.geometry)gs.add(o.geometry);if(o.material)ms.add(o.material);});
for(const g of gs)g.addEventListener('dispose',()=>geometryDisposals++);for(const m of ms)m.addEventListener('dispose',()=>materialDisposals++);
assert.equal(built.counts.groundcoverBlades,plan.tufts.length*3);
assert.ok(instances<2700);built.dispose();assert.equal(parent.children.length,0);assert.equal(instanceDisposals,4);assert.equal(geometryDisposals,gs.size);assert.equal(materialDisposals,ms.size);
assert.equal(hash([data,walks,source]),before,'source terrain/buildings/routes are immutable');
console.log('CIVITA-GARDENS-OK',JSON.stringify({...built.counts,groundTriangles,worstGroundDifference,instances,center:plan.center,terrainReliefM:Math.max(...groundHeights)-Math.min(...groundHeights),disposal:{instances:instanceDisposals,geometries:geometryDisposals,materials:materialDisposals}}));
