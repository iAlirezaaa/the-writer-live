/* Static instance batches retain their exact meshes, transforms and colours.
 * Partitioning changes only the submission boundary: Three.js can reject a
 * distant cell against each real camera (including each shadow camera).
 */
export function partitionStaticInstances(THREE,source,{cellSize=200}={}){
 if(!source?.isInstancedMesh||!Number.isFinite(cellSize)||cellSize<=0)throw new TypeError('Static instance mesh and positive cell size required');
 const group=new THREE.Group();
 group.name=source.name;
 group.position.copy(source.position);group.quaternion.copy(source.quaternion);group.scale.copy(source.scale);
 group.matrix.copy(source.matrix);group.matrixAutoUpdate=source.matrixAutoUpdate;
 group.visible=source.visible;group.layers.mask=source.layers.mask;
 group.userData={...source.userData,spatialCells:true,cellSize,instanceCount:source.count};
 const cells=new Map(),matrix=new THREE.Matrix4(),colour=new THREE.Color();
 for(let i=0;i<source.count;i++){
  source.getMatrixAt(i,matrix);
  const x=Math.floor(matrix.elements[12]/cellSize),z=Math.floor(matrix.elements[14]/cellSize),key=x+','+z;
  if(!cells.has(key))cells.set(key,{x,z,indices:[]});
  cells.get(key).indices.push(i);
 }
 for(const {x,z,indices} of cells.values()){
  const mesh=new THREE.InstancedMesh(source.geometry,source.material,indices.length);
  mesh.name=source.name+'-cell-'+x+'-'+z;
  mesh.castShadow=source.castShadow;mesh.receiveShadow=source.receiveShadow;
  mesh.renderOrder=source.renderOrder;mesh.layers.mask=source.layers.mask;
  mesh.userData={sourceBatch:source.name,sourceIndices:indices,cell:[x,z]};
  indices.forEach((index,i)=>{
   source.getMatrixAt(index,matrix);mesh.setMatrixAt(i,matrix);
   if(source.instanceColor){source.getColorAt(index,colour);mesh.setColorAt(i,colour);}
  });
  mesh.instanceMatrix.needsUpdate=true;
  if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  // Bounds include all transformed vertices, including crowns that cross a
  // cell edge. No distance cutoff, geometry simplification or density change.
  mesh.computeBoundingBox();mesh.computeBoundingSphere();mesh.frustumCulled=true;
  group.add(mesh);
 }
 return group;
}
