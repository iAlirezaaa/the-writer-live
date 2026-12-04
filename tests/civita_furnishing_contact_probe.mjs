/* MAYOR-089: unit/terrain regressions for interpretive furniture support and chimney roof contact. */
import assert from 'node:assert/strict';
import {cafeFootGround,planCafeTerrace,cafeParasolSupport,cafeCanopyRadius,cafeEaveRadius,flagAttachment,planNarrowStoop,planCafeTableDressing} from '../web/civita-street-furnishing.js';
import {chimneyStackSpan,anchorWriterHome} from '../web/civita-writer-home.js';
import {decodeDem,createHeightSampler} from '../web/civita-measured-terrain.js';
import {readFileSync} from 'node:fs';
export function checkFurnitureAndChimney(planCafeTerrace,chimneyStackSpan,assert){
 const plane=(x,z)=>.08*x+.04*z;
 const p=planCafeTerrace(0,0,plane);
 assert.ok(p);assert.equal(p.tables.length,2);assert.equal(p.chairs.length,4);assert.equal(p.chairLegs.length,16);
 assert.equal(p.seats.length,2);
 for(const l of [...p.tableLegs,...p.chairLegs]){
  const r=p.tableLegs.includes(l)?.06:.0225;
  assert.ok(l.sy>0);assert.ok(Math.abs(l.y-l.sy/2-(cafeFootGround(plane,l.x,l.z,r).min-.015))<1e-9);
 }
 for(let i=0;i<p.chairs.length;i++)for(const l of p.chairLegs.slice(i*4,i*4+4))
  assert.ok(Math.abs(l.y+l.sy/2-(p.chairs[i].y-.025))<1e-9);
 for(let i=0;i<p.tables.length;i++)assert.ok(Math.abs(p.tableLegs[i].y+p.tableLegs[i].sy/2-(p.tables[i].y-.02))<1e-9);
 for(const s of p.seats)assert.ok(p.chairs.some(c=>s.x===c.x&&s.z===c.z&&s.y===c.y+.025&&s.yaw===c.yaw));
 assert.equal(planCafeTerrace(0,0,()=>NaN),null);
 assert.equal(planCafeTerrace(0,0,(x)=>x),null);
 assert.equal(planCafeTerrace(0,0,()=>0,(x,z)=>x>.9),null);
 const roof=(x,z)=>3+2*(x+2.3)+3*(z+.2);
 const span=chimneyStackSpan(3,roof);
 for(const x of [-2.67,-2.3,-1.93])for(const z of [-.63,-.2,.23]){
  assert.ok(span.base<=roof(x,z)-.7+1e-9);
  assert.ok(span.top>=roof(x,z)+.95-1e-9);
 }
 assert.equal(chimneyStackSpan(3).base,1.9);
 assert.equal(chimneyStackSpan(3).top,4.25);
}
checkFurnitureAndChimney(planCafeTerrace,chimneyStackSpan,assert);
for(const terrain of [()=>0,(x,z)=>.08*x+.04*z]){
 const layout=planCafeTerrace(0,0,terrain);
 const support=cafeParasolSupport(layout);
 assert.ok(Math.abs(support.poleY-support.poleHeight/2-(layout.poleGround-.015))<1e-9);
 assert.ok(Math.abs(support.poleY+support.poleHeight/2-(support.canopyY+support.height/2+.015))<1e-9);
}
assert.equal(cafeFootGround((x,z)=>x>.02&&z>.02?NaN:0,0,0,.03),null);
assert.ok(Math.abs(cafeFootGround((x,z)=>x+2*z,0,0,.06).min+.18)<1e-9);
assert.equal(planCafeTerrace(0,0,(x,z)=>x>.02&&x<.04&&z>.02&&z<.04?NaN:0),null);
const file=n=>new URL('../web/data/'+n,import.meta.url);
const data=JSON.parse(readFileSync(file('civita-dbt.json'),'utf8'));
const buffer=g=>{const b=readFileSync(file(g.file));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);};
const heightAt=createHeightSampler(decodeDem(buffer(data.dem.inner),data.dem.inner,data.dem.encoding),decodeDem(buffer(data.dem.outer),data.dem.outer,data.dem.encoding));
const home=anchorWriterHome(data,heightAt),span=chimneyStackSpan(home.chimneyY,home.roofAt);
for(const x of [-2.67,-2.3,-1.93])for(const z of [-.63,-.2,.23]){
 const h=home.roofAt(x,z);assert.ok(Number.isFinite(h));assert.ok(span.base<=h-.7+1e-9);assert.ok(span.top>=h+.95-1e-9);
}
let actual=0;
for(const place of data.places.filter(p=>/Bar |Osteria|Arco del Gusto|Wine bar|Trattoria|Cantina|forno di Agnese|bottega/i.test(p.name))){
 for(let r=0;r<=9;r+=.8)for(let a=0;a<12;a++){
  const layout=planCafeTerrace(place.x+Math.cos(a*.5236)*r,place.z+Math.sin(a*.5236)*r,heightAt);
  if(!layout)continue;actual++;
  for(const l of [...layout.chairLegs,...layout.tableLegs])assert.ok(Math.abs(l.y-l.sy/2-(cafeFootGround(heightAt,l.x,l.z,layout.tableLegs.includes(l)?.06:.0225).min-.015))<1e-8);
 }
}
assert.ok(actual>0,'real terrain produces supported terrace candidates');
console.log('CIVITA-FURNISHING-CONTACT-OK',JSON.stringify({actual,chimney:span}));

const square=[{ring:[[0,0],[4,0],[4,4],[0,4]]}];
assert.equal(cafeCanopyRadius(2,2,square),0);
assert.equal(cafeCanopyRadius(-.5,2,square),0);
assert.ok(Math.abs(cafeCanopyRadius(-1,2,square)-.92)<1e-9);
assert.ok(Math.abs(cafeCanopyRadius(-1,-1,square)-(Math.SQRT2-.08))<1e-9);
assert.equal(cafeCanopyRadius(-3,-3,square),1.7);
assert.equal(cafeCanopyRadius(NaN,0,square),0);

// MAYOR-094: exact projected roof strip and attached flag edge.
const eaveFixture={"ring":[[0,0],[4,0],[4,4],[0,4]],"walls":[[0,-1,null],[1,0,null],[0,1,null],[-1,0,null]],"height_m":3,"base_y":0,"eave_y":2.5,"area_m2":16,"roof":{"ridge":[2,2,1,0],"dmax":2,"slope":0.2}};
assert.ok(Math.abs(cafeEaveRadius({x:2,z:-1.5,y:0},[eaveFixture],1.42)-1)<1e-9);
assert.equal(cafeEaveRadius({x:2,z:-1.5,y:-5},[eaveFixture],1.42),1.42);
assert.equal(cafeEaveRadius({x:2,z:-.7,y:0},[eaveFixture],1.42),0);
assert.equal(cafeEaveRadius({x:2,z:-1.5,y:0},[{...eaveFixture,walls:[[0,-1,3],...eaveFixture.walls.slice(1)]}],1.42),1.42);
for(let j=0;j<200;j++){const z=-.5-j*.015,r=cafeEaveRadius({x:2,z,y:0},[eaveFixture]),e=Math.min(1.7,Math.max(0,-z-.42-.08));assert.ok(Math.abs(r-(e>=.65?e:0))<1e-8);}
for(let j=0;j<360;j++){const yaw=j*Math.PI/180,flag=flagAttachment(12,7,yaw);assert.ok(Math.abs(Math.hypot(flag.x-.4*Math.cos(yaw)-12,flag.z+.4*Math.sin(yaw)-7)-.01)<1e-9);}
const gable={...eaveFixture,eave_y:1,roof:{ridge:[2,2,1,0],dmax:2,slope:.8}};
assert.ok(cafeEaveRadius({x:-1.5,z:2,y:0},[gable],1.42)<1.42);
assert.ok(cafeEaveRadius({x:2,z:-3,y:0},[eaveFixture],3)<3);
console.log('CIVITA-EAVE-AND-FLAG-OK');

// MAYOR-184: broad cross-grade fails but a contained narrower flight fits.
const door184={y:0,yaw:0},steps184=Array.from({length:3},(_,i)=>({x:0,z:.5+i*.32,y:-.08-i*.13,yaw:0,sx:1.5+i*.2,sy:.14,sz:.34}));
const grade184=(x,z)=>Math.abs(x)>.57?.3:-.35;
const narrow184=planNarrowStoop(grade184,door184,steps184);
assert.ok(narrow184);assert.ok(narrow184.width<=1.02);
let previous184=.13;
for(const t of narrow184.treads){assert.ok(t.top<=previous184+1e-9&&previous184-t.top<=.19+1e-9);assert.ok(t.covered&&!t.buried);previous184=t.top;}
assert.ok(narrow184.outerDropMax<=.19+1e-9);
assert.equal(planNarrowStoop(()=>.3,door184,steps184),null);
assert.equal(planNarrowStoop(()=>NaN,door184,steps184),null);
assert.equal(planNarrowStoop(grade184,door184,steps184,()=>true),null);
const table184={x:10,z:20,y:2};
for(const yaw of [0,.4,Math.PI/2]){
 const settings=planCafeTableDressing([table184],yaw);assert.equal(settings.length,2);
 for(const v of settings){assert.ok(Math.hypot(v.x-table184.x,v.z-table184.z)+.073<.36);assert.equal(v.y,table184.y+.02);}
 assert.ok(Math.hypot(settings[0].x-settings[1].x,settings[0].z-settings[1].z)>.146);
}
console.log('MAYOR-184 narrow-stoop and tabletop checks passed');
