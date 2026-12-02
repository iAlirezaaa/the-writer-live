/* MAYOR-141: prove the rendered wall really opens and the reveal/leaf sits behind it.
 * Uses actual survey geometry and Three.js raycasting, not opening metadata alone. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildCivitaBuildings,planFacadeRecesses} from '../web/civita-buildings.js';
import {decodeDem,createHeightSampler,createTerrainSurfaceSampler} from '../web/civita-measured-terrain.js';
const THREE=await import('data:text/javascript;base64,'+Buffer.from(readFileSync(new URL('../web/vendor/three.module.js',import.meta.url),'utf8')).toString('base64'));
const read=n=>readFileSync(new URL('../web/data/'+n,import.meta.url));
const data=JSON.parse(read('civita-dbt.json')),walks=JSON.parse(read('civita-walks.json'));
const grid=g=>{const b=read(g.file);return decodeDem(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),g,data.dem.encoding);};
const inner=grid(data.dem.inner),outer=grid(data.dem.outer),heightAt=createHeightSampler(inner,outer),surfaceHeightAt=createTerrainSurfaceSampler(inner,outer);
const volumeId=data.volumes.find(v=>v.id.endsWith('6750-253')).id;
const model=buildCivitaBuildings(THREE,new THREE.Group(),data,heightAt,{home:{volumeId,facade:{a:[0,0],ox:0,oz:1}},passages:walks.passages||[],surfaceHeightAt});
model.layer.updateMatrixWorld(true);
const walls=model.layer.getObjectByName('civita-building-walls'),reveals=model.layer.getObjectByName('civita-facade-reveals');
const openings=[...model.windows,...model.doors].filter(o=>o.recessDepth),ray=new THREE.Raycaster();
const leaves=['civita-window-panes','civita-window-panes-lit','civita-window-inner-shutters','civita-door-leaves','civita-door-arched-leaves'].map(n=>model.layer.children.find(o=>o.name===n));
assert.ok(openings.length>500,'hundreds of existing core openings should become real recesses');
let wallRays=0,revealRays=0,leafRays=0;
for(const o of openings){
 const sx=Math.sin(o.yaw),sz=Math.cos(o.yaw),w=o.w??1.12,h=o.h??2.2,atY=o.y+(o.kind==='door'?.78:h*.46);
 const direction=new THREE.Vector3(-sx,0,-sz),origin=new THREE.Vector3(o.x+sx*.6,atY,o.z+sz*.6);
 for(const [side,level] of [[0,(atY-o.y)/h],[-.38,.25],[.38,.75]]){
  ray.set(new THREE.Vector3(o.x+sx*.6+sz*w*side,o.y+h*level,o.z+sz*.6-sx*w*side),direction);ray.near=0;ray.far=.605;
  const atFacade=ray.intersectObject(walls,false).filter(hit=>Math.abs(hit.distance-.6)<.002);
  assert.equal(atFacade.length,0,'opening must be an actual wall hole: '+JSON.stringify({o,side,level,hits:atFacade.map(q=>({d:q.distance,face:q.faceIndex}))}));wallRays++;
 }
 ray.set(origin,direction);
 ray.far=1;
 const leaf=ray.intersectObjects(leaves,false)[0],expected=.6+o.recessDepth-(o.kind==='door'&&!o.arched?.06:.035);
 assert.ok(leaf&&Math.abs(leaf.distance-expected)<.002,'recessed leaf closes the hole at the intended depth: '+JSON.stringify({o,expected,leaf:leaf?{distance:leaf.distance,name:leaf.object.name}:null}));leafRays++;
 ray.set(new THREE.Vector3(o.x-sx*.11,atY,o.z-sz*.11),new THREE.Vector3(sz,0,-sx));ray.far=w/2+.01;
 const side=ray.intersectObject(reveals,false)[0];
 assert.ok(side&&Math.abs(side.distance-w/2)<.002,'stone reveal must bridge the front wall and recessed leaf');revealRays++;
}
// The home and passage geometry have their own cutaway/portal contracts.
assert.equal(model.homeLayer.getObjectByName('civita-recessed-timber-frames').count,0);
const sourceIds=new Set(data.volumes.map(v=>v.id));
assert.ok(openings.every(o=>sourceIds.has(o.facadeSourceVolumeId)),'every recessed opening retains its actual source volume identity');
const toy={base_y:0,eave_y:3,foot:-.6,ring:[[0,0],[4,0],[4,3],[0,3]],walls:[[0,-1],[1,0],[0,1],[-1,0]],roof:{ridge:[2,1.5,1,0],dmax:1.5,slope:.2}};
assert.equal(planFacadeRecesses(toy,toy.roof,[{kind:'window',x:.1,z:0,y:1,yaw:Math.PI,w:1,h:1}]).length,0,'corner-crossing hole is rejected');
assert.equal(planFacadeRecesses(toy,toy.roof,[{kind:'window',x:2,z:0,y:2.9,yaw:Math.PI,w:1,h:1}]).length,0,'hole above source roof is rejected');
const valid={kind:'window',x:2,z:0,y:1,yaw:Math.PI,w:1,h:1};
assert.equal(planFacadeRecesses(toy,toy.roof,[valid,{...valid}]).length,1,'overlapping holes are rejected');
console.log('CIVITA-FACADE-RECESS-OK',JSON.stringify({facades:model.counts.recessedFacades,windows:model.counts.recessedWindows,doors:model.counts.recessedDoors,wallRays,revealRays,leafRays,homeExcluded:true}));
