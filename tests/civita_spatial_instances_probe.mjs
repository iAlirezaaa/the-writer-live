/* Exact static-instance preservation and conservative camera culling, using
 * the production Three.js build and the actual surveyed forest. Not an FPS test.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {partitionStaticInstances} from '../web/civita-spatial-instances.js';
import {buildCivitaDetails,treeBuildingExclusions} from '../web/civita-details.js';
import {decodeDem,createTerrainSurfaceSampler} from '../web/civita-measured-terrain.js';
const source=readFileSync(new URL('../web/vendor/three.module.js',import.meta.url),'utf8');
const THREE=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const matrix=new THREE.Matrix4(),other=new THREE.Matrix4(),colour=new THREE.Color();

// Rotated/scaled instances and crowns straddling cell boundaries must survive
// exactly; the batch parent's own transform also remains unchanged.
const original=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2,1),new THREE.MeshStandardMaterial(),8);
original.name='preserved-fixture';original.position.set(9,-3,-5);original.rotation.y=.37;
original.castShadow=original.receiveShadow=true;original.renderOrder=4;
const places=[[-201,0,-200],[-.01,6,.01],[0,0,0],[199,4,201],[201,1,199],[450,2,0],[-300,0,500],[0,300,0]];
places.forEach(([x,y,z],i)=>{
 matrix.compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(.1*i,.2*i,.3*i)),new THREE.Vector3(1+i*.2,2+i*.3,.5+i*.1));
 original.setMatrixAt(i,matrix);original.setColorAt(i,new THREE.Color().setRGB(i/10,.4,1-i/10));
});
original.updateMatrixWorld(true);
const divided=partitionStaticInstances(THREE,original);divided.updateMatrixWorld(true);
const covered=new Set();
for(const cell of divided.children){
 assert.equal(cell.geometry,original.geometry);assert.equal(cell.material,original.material);
 assert.equal(cell.castShadow,true);assert.equal(cell.receiveShadow,true);assert.equal(cell.renderOrder,4);
 assert.equal(cell.frustumCulled,true);
 for(let j=0;j<cell.count;j++){
  const i=cell.userData.sourceIndices[j];assert.ok(!covered.has(i));covered.add(i);
  original.getMatrixAt(i,matrix);cell.getMatrixAt(j,other);
  assert.deepEqual(other.elements,matrix.elements,'instance transform '+i);
  original.getColorAt(i,colour);const expected=colour.toArray();cell.getColorAt(j,colour);assert.deepEqual(colour.toArray(),expected);
  const expectedWorld=new THREE.Matrix4().multiplyMatrices(original.matrixWorld,matrix),actualWorld=new THREE.Matrix4().multiplyMatrices(cell.matrixWorld,other);
  assert.deepEqual(actualWorld.elements,expectedWorld.elements,'parent transform '+i);
  const vertices=cell.geometry.attributes.position;
  for(let k=0;k<vertices.count;k++){
   const p=new THREE.Vector3().fromBufferAttribute(vertices,k).applyMatrix4(other);
   assert.ok(cell.boundingBox.containsPoint(p));
   assert.ok(p.distanceTo(cell.boundingSphere.center)<=cell.boundingSphere.radius+1e-6,'cell sphere includes geometry crossing the edge');
  }
 }
}
assert.equal(covered.size,places.length);
const adaptive=partitionStaticInstances(THREE,original,{nearBounds:[-100,-100,100,100],nearCellSize:64});
adaptive.updateMatrixWorld(true);
const adaptiveIndices=[];
for(const cell of adaptive.children){
 assert.equal(cell.userData.cellSize,cell.userData.cellBand==='near'?64:200);
 for(let j=0;j<cell.count;j++){const i=cell.userData.sourceIndices[j];adaptiveIndices.push(i);original.getMatrixAt(i,matrix);cell.getMatrixAt(j,other);assert.deepEqual(other.elements,matrix.elements);const p=places[i];assert.equal(cell.userData.cellBand,p[0]>=-100&&p[0]<100&&p[2]>=-100&&p[2]<100?'near':'outer');original.getColorAt(i,colour);const c=colour.toArray();cell.getColorAt(j,colour);assert.deepEqual(colour.toArray(),c);}
}
assert.deepEqual(adaptiveIndices.sort((a,b)=>a-b),places.map((_,i)=>i));
assert.throws(()=>partitionStaticInstances(THREE,original,{nearBounds:[0,0,0,1]}),/Invalid near-cell/);

const file=n=>new URL('../web/data/'+n,import.meta.url),data=JSON.parse(readFileSync(file('civita-dbt.json')));
const grid=g=>{const b=readFileSync(file(g.file));return decodeDem(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),g,data.dem.encoding);};
const heightAt=createTerrainSurfaceSampler(grid(data.dem.inner),grid(data.dem.outer));
const parent=new THREE.Group();parent.position.y=-3;
const built=buildCivitaDetails(THREE,parent,data,heightAt);parent.updateMatrixWorld(true);
const names=['civita-tree-trunks','civita-tree-crowns','civita-tree-side-crowns'];
const sourceTreeCount=data.trees_measured.length+data.trees_scattered.length;
const excluded=treeBuildingExclusions(data);
// MAYOR-209: source row count remains unchanged; only the audited procedural footprint conflicts are omitted.
assert.deepEqual(excluded.map(e=>e.index),[332,3617,5705,5706,5708,5710,5717,5720,5724]);
assert.equal(sourceTreeCount,7155);assert.equal(data.trees_measured.length,629);
const treeCount=sourceTreeCount-excluded.length,cells=[];
assert.equal(built.counts.trees,treeCount);
for(const name of names){
 const group=built.layer.getObjectByName(name),indices=new Set();assert.ok(group?.userData.spatialCells);assert.deepEqual(group.userData.nearBounds,[-160,-140,210,110]);assert.equal(group.userData.nearCellSize,64);
 for(const cell of group.children){
  assert.equal(cell.frustumCulled,true);assert.ok(cell.boundingSphere.radius>0);
  for(const index of cell.userData.sourceIndices){assert.ok(!indices.has(index));indices.add(index);}
  cells.push(cell);
 }
 assert.equal(indices.size,treeCount);assert.equal(Math.min(...indices),0);assert.equal(Math.max(...indices),treeCount-1);
}
const cameras={town:[[15,106,113],[8,1,-8]],civita:[[-155,300,185],[-150,-1,70]],piazza:[[-18,-.9,8],[16,3.2,-11]],gate:[[-99.5,-18,41.5],[-82,0,30.9]],bridge:[[-262,-31,126],[-126,-21,42]],east:[[119,15,-51],[146,-8,-77]]};
const tri=mesh=>(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3;
const allTriangles=cells.reduce((n,mesh)=>n+tri(mesh)*mesh.count,0),reports=[];
for(const [view,[pos,target]] of Object.entries(cameras))for(const [device,aspect] of [['desktop',1440/900],['mobile',390/844]]){
 const camera=new THREE.PerspectiveCamera(40,aspect,.1,2600);camera.position.fromArray(pos);camera.lookAt(new THREE.Vector3(...target));camera.updateMatrixWorld(true);
 const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
 let triangles=0,drawCalls=0;
 for(const cell of cells){
  const visible=frustum.intersectsObject(cell);
  if(visible){triangles+=tri(cell)*cell.count;drawCalls++;}
  // A rejected cell must not contain an individually visible instance sphere.
  if(!visible)for(let i=0;i<cell.count;i++){
   cell.getMatrixAt(i,matrix);other.multiplyMatrices(cell.matrixWorld,matrix);
   const sphere=cell.geometry.boundingSphere.clone().applyMatrix4(other);
   assert.equal(frustum.intersectsSphere(sphere),false,'visible instance incorrectly rejected '+view+'/'+device);
  }
 }
 assert.ok(triangles>0);assert.ok(triangles<allTriangles*.65,'offscreen forest is actually rejected '+view+'/'+device);
 reports.push({view,device,triangles,drawCalls});
}
console.log('CIVITA-SPATIAL-INSTANCES-OK',JSON.stringify({sourceTreeCount,excluded:excluded.length,trees:treeCount,instances:treeCount*3,cells:cells.length,unculledTriangles:allTriangles,cameras:reports}));
