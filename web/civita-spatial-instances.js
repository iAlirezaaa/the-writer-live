/* Static instance batches retain their exact meshes, transforms and colours.
 * Partitioning changes only the submission boundary: Three.js can reject a
 * distant cell against each real camera (including each shadow camera).
 */
export function partitionStaticInstances(THREE,source,{cellSize=200,nearBounds=null,nearCellSize=64}={}){
 if(!source?.isInstancedMesh||!Number.isFinite(cellSize)||cellSize<=0)throw new TypeError('Static instance mesh and positive cell size required');
 if(nearBounds!==null&&(!Array.isArray(nearBounds)||nearBounds.length!==4||!nearBounds.every(Number.isFinite)||nearBounds[0]>=nearBounds[2]||nearBounds[1]>=nearBounds[3]||!Number.isFinite(nearCellSize)||nearCellSize<=0||nearCellSize>cellSize))throw new TypeError('Invalid near-cell partition');
 const group=new THREE.Group();
 group.name=source.name;
 group.position.copy(source.position);group.quaternion.copy(source.quaternion);group.scale.copy(source.scale);
 group.matrix.copy(source.matrix);group.matrixAutoUpdate=source.matrixAutoUpdate;
 group.visible=source.visible;group.layers.mask=source.layers.mask;
 group.userData={...source.userData,spatialCells:true,cellSize,nearBounds:nearBounds?.slice()??null,nearCellSize:nearBounds?nearCellSize:null,instanceCount:source.count};
 const cells=new Map(),matrix=new THREE.Matrix4(),colour=new THREE.Color();
 for(let i=0;i<source.count;i++){
  source.getMatrixAt(i,matrix);
  const px=matrix.elements[12],pz=matrix.elements[14];
  const near=nearBounds&&px>=nearBounds[0]&&px<nearBounds[2]&&pz>=nearBounds[1]&&pz<nearBounds[3];
  const size=near?nearCellSize:cellSize,band=near?'near':'outer';
  const x=Math.floor(px/size),z=Math.floor(pz/size),key=band+':'+x+','+z;
  if(!cells.has(key))cells.set(key,{x,z,band,size,indices:[]});
  cells.get(key).indices.push(i);
 }
 for(const {x,z,band,size,indices} of cells.values()){
  const mesh=new THREE.InstancedMesh(source.geometry,source.material,indices.length);
  mesh.name=source.name+'-cell-'+(nearBounds?band+'-':'')+x+'-'+z;
  mesh.castShadow=source.castShadow;mesh.receiveShadow=source.receiveShadow;
  mesh.renderOrder=source.renderOrder;mesh.layers.mask=source.layers.mask;
  mesh.userData={sourceBatch:source.name,sourceIndices:indices,cell:[x,z],cellBand:band,cellSize:size};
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
