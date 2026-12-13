import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createScarpPlan,scarpHeightAt} from '../web/civita-scarp-refinement.mjs';
import {createSegmentScarpPlan} from '../web/civita-scarp-segments.mjs';
import {buildOuterSeamPlan,extendOuterScarpPlan,sampleOuterSeam,stitchedOuterGeometry} from '../web/civita-dem-seam.mjs';
import {refineInnerScarpMultiPlan,refineOuterScarpMultiPlan,scarpFanIndices} from '../web/civita-scarp-multipoint.mjs';
import {decodeDem,terrainGeometry} from '../web/civita-measured-terrain.js';
const src=readFileSync(new URL('../web/vendor/three.module.js',import.meta.url),'utf8');
const THREE=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const dir=new URL('../web/data/',import.meta.url);
const data=JSON.parse(readFileSync(new URL('civita-dbt.json',dir))),walks=JSON.parse(readFileSync(new URL('civita-walks.json',dir)));
const decode=(name)=>{const meta=data.dem[name],buf=readFileSync(new URL(meta.file,dir));return decodeDem(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),meta,data.dem.encoding);};
const inner=decode('inner'),outer=decode('outer');
const base=createSegmentScarpPlan(inner,data,walks,createScarpPlan),old=extendOuterScarpPlan(outer,buildOuterSeamPlan(inner,outer),data,walks,createScarpPlan,createSegmentScarpPlan);
const a=refineInnerScarpMultiPlan(inner,base,data),b=refineOuterScarpMultiPlan(outer,old,data);
assert.ok(a.multiControl.selected>0);assert.ok(b.multiControl.selected>=50);
assert.equal(a.selected.length,base.selected.length);assert.deepEqual(b.outerScarpControls,old.outerScarpControls);
assert.deepEqual(b.positions.slice(0,old.positions.length),old.positions);
assert.equal(b.indices.length-old.indices.length,b.multiControl.selected*6);
assert.deepEqual(scarpFanIndices(0,1,2,3,4,1),[0,1,3,1,2,4,2,3,4,3,1,4,2,0,3]);
const ga=terrainGeometry(THREE,inner,null,base),gb=terrainGeometry(THREE,inner,null,a);
assert.equal(gb.index.count-ga.index.count,a.multiControl.selected*6);
assert.deepEqual(gb.attributes.position.array.slice(0,ga.attributes.position.array.length),ga.attributes.position.array);
const go=stitchedOuterGeometry(THREE,outer,b);
assert.equal(go.index.count,b.indices.length);
const ray=new THREE.Raycaster();
function hit(g,p){const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));ray.set(new THREE.Vector3(p[0],p[2]+20,p[1]),new THREE.Vector3(0,-1,0));const hits=ray.intersectObject(mesh);assert.ok(hits.length);assert.ok(Math.abs(hits[0].point.y-p[2])<.005);}
for(const q of a.selected){assert.ok(Math.abs(scarpHeightAt(a,inner,...q.p.slice(0,2))-q.p[2])<1e-6);if(q.secondary){const s=q.secondary;assert.deepEqual(s.p,data.scarps[s.line][s.index].slice(0,3));assert.ok(s.maxGuardIncreaseM<=.050001);assert.ok(Math.abs(scarpHeightAt(a,inner,...s.p.slice(0,2))-s.p[2])<1e-6);hit(gb,s.p);}}
for(const q of b.additionalControls){assert.deepEqual(q.p,data.scarps[q.line][q.index].slice(0,3));assert.ok(q.maxGuardIncreaseM<=.050001);assert.ok(Math.abs(sampleOuterSeam(outer,b,...q.p.slice(0,2))-q.p[2])<.005);hit(go,q.p);}
assert.equal(refineInnerScarpMultiPlan(inner,a,data),a);assert.equal(refineOuterScarpMultiPlan(outer,b,data),b);
console.log('CIVITA-SCARP-MULTIPOINT-OK',JSON.stringify({inner:a.multiControl,outer:b.multiControl}));
